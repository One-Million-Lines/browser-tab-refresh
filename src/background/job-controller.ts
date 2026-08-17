import type {
  ActionConfig,
  ExtractedValue,
  InteractionConfig,
  JobStatus,
  MonitorConfig,
  RefreshJob,
  ScheduleConfig,
} from '../shared/models';
import type { CreateJobInput, InteractionState, JobControlAction } from '../shared/messages';
import {
  RETRY_BACKOFF_MS,
  STANDARD_MIN_INTERVAL_MS,
  lateThresholdMs,
} from '../shared/constants';
import { computeDelayMs, isFastSchedule } from '../shared/schedule';
import { evaluateConditions } from '../shared/conditions';
import { computeDiff } from '../shared/diff';
import { evaluateRedirect, looksLikeAuthUrl, safeParseUrl, stripHash } from '../shared/url-rules';
import {
  defaultActions,
  defaultInteraction,
  defaultRefresh,
  defaultSchedule,
  defaultTargetPolicy,
} from '../shared/defaults';
import {
  getJob,
  getSettings,
  mutateJob,
  putJob,
} from '../storage/repositories';
import { clearJobAlarm, scheduleJobAlarm } from './scheduler';
import { waitForLoad, cancelWaiter } from './navigation';
import {
  ensureContentScript,
  extractFromTab,
  highlightInTab,
  sendToTab,
} from './inject';
import { hasHostPermission } from './permissions';
import { recordEvent } from './history';
import {
  clearNotificationLatch,
  showMatchNotification,
} from './notifications';
import { playAlertSound } from './offscreen';
import { updateJobBadge } from './badge';

/**
 * Job controller — owns the full lifecycle and the refresh+monitor cycle. Every
 * async callback re-loads the job and checks its generation token before acting
 * so a stale timer can never resurrect a stopped or edited job (spec 6.5, 6.6).
 */

const ACTIVE_STATES: Set<JobStatus> = new Set([
  'scheduled',
  'running',
  'waiting_for_load',
  'settling',
  'checking',
  'postponed',
  'matched',
]);

function isSchedulable(status: JobStatus): boolean {
  return ACTIVE_STATES.has(status);
}

async function getTab(tabId: number): Promise<chrome.tabs.Tab | undefined> {
  try {
    return await chrome.tabs.get(tabId);
  } catch {
    return undefined;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/* ------------------------------- creation ------------------------------- */

export async function createJob(input: CreateJobInput): Promise<RefreshJob> {
  const settings = await getSettings();
  const now = Date.now();
  const url = input.url;
  const hostname = safeParseUrl(url)?.hostname ?? 'page';

  const schedule: ScheduleConfig = { ...defaultSchedule(settings), ...input.schedule };
  const job: RefreshJob = {
    schemaVersion: settings.schemaVersion,
    id: crypto.randomUUID(),
    generation: 1,
    name: input.name?.trim() || input.title?.slice(0, 60) || hostname,
    tabId: input.tabId,
    windowId: input.windowId,
    createdUrl: url,
    expectedOrigin: safeParseUrl(url)?.origin ?? '',
    currentUrl: url,
    pageTitle: input.title,
    favIconUrl: input.favIconUrl,
    status: 'draft',
    schedule,
    refresh: { ...defaultRefresh(settings), ...(input.refresh ?? {}) },
    targetPolicy: defaultTargetPolicy(stripHash(url), settings),
    interaction: { ...defaultInteraction(settings), ...(input.interaction ?? {}) },
    monitor: input.monitor,
    actions: { ...defaultActions(settings), ...(input.actions ?? {}) },
    counters: {
      refreshCount: 0,
      successfulRefreshes: 0,
      failedRefreshes: 0,
      alertCount: 0,
      errorCount: 0,
    },
    runtime: {},
    createdAt: now,
    updatedAt: now,
  };

  await putJob(job);
  await recordEvent({ type: 'job_created', job });
  await startJob(job.id);
  return (await getJob(job.id)) ?? job;
}

/* ------------------------------- lifecycle ------------------------------ */

export async function startJob(jobId: string): Promise<void> {
  const job = await getJob(jobId);
  if (!job) return;

  await recordEvent({ type: 'job_started', job });

  if (job.monitor && !job.monitor.baseline) {
    // Establish the baseline immediately so the first change is detectable.
    await establishBaseline(jobId, job.generation);
  }

  // Transition draft -> scheduled so the scheduler will accept the job.
  await mutateJob(jobId, (j) => {
    if (j.status === 'draft') j.status = 'scheduled';
  });

  // Start live-monitor / interaction watchers up front (needs site access).
  const started = await getJob(jobId);
  if (started) await configureContentWatchers(started);

  const startAt = job.schedule.startAt;
  const delay = startAt && startAt > Date.now() ? startAt - Date.now() : computeDelayMs(job.schedule);
  await scheduleNext(jobId, delay);
}

/** States from which a job may (re)schedule its next cycle. */
function canSchedule(status: JobStatus): boolean {
  return isSchedulable(status) || status === 'draft';
}

/** Sets the next timer for a job: an alarm (standard) or content timer (fast). */
async function scheduleNext(jobId: string, delayMs?: number): Promise<void> {
  const job = await getJob(jobId);
  if (!job || !canSchedule(job.status)) return;
  const delay = delayMs ?? computeDelayMs(job.schedule);
  const scheduledAt = Date.now() + delay;

  await mutateJob(jobId, (j) => {
    j.status = 'scheduled';
    j.runtime.scheduledAt = scheduledAt;
  });

  if (isFastSchedule(job.schedule)) {
    await armFastTimer(job, delay);
  } else {
    await scheduleJobAlarm(jobId, delay);
  }
  const updated = await getJob(jobId);
  if (updated) await updateJobBadge(updated, delay);
}

async function armFastTimer(job: RefreshJob, delayMs: number): Promise<void> {
  const injected = await ensureContentScript(job.tabId);
  if (!injected) {
    // Cannot run a page timer without access; fall back to standard 30s.
    await scheduleJobAlarm(job.id, Math.max(delayMs, STANDARD_MIN_INTERVAL_MS));
    return;
  }
  await sendToTab(job.tabId, {
    type: 'ARM_FAST_TIMER',
    jobId: job.id,
    generation: job.generation,
    delayMs,
  });
}

export async function controlJob(
  jobId: string,
  action: JobControlAction,
): Promise<RefreshJob | undefined> {
  switch (action) {
    case 'pause':
      return pauseJob(jobId);
    case 'resume':
      return resumeJob(jobId);
    case 'stop':
      return stopJob(jobId, 'user');
    case 'refresh_now':
      await refreshNow(jobId);
      return getJob(jobId);
    case 'reset_baseline':
      await resetBaseline(jobId);
      return getJob(jobId);
    default:
      return getJob(jobId);
  }
}

export async function pauseJob(jobId: string, reason = 'user'): Promise<RefreshJob | undefined> {
  const job = await mutateJob(jobId, (j) => {
    j.generation += 1;
    j.status = 'paused';
    j.runtime.postponedUntil = undefined;
  });
  if (!job) return undefined;
  await clearJobAlarm(jobId);
  await sendToTab(job.tabId, { type: 'STOP_FAST_TIMER', jobId });
  await sendToTab(job.tabId, { type: 'STOP_MONITOR_CONTENT', jobId });
  await recordEvent({
    type: 'job_paused',
    job,
    message: reason === 'user' ? undefined : `Paused: ${reason}`,
  });
  await updateJobBadge(job);
  return job;
}

export async function resumeJob(jobId: string): Promise<RefreshJob | undefined> {
  const job = await mutateJob(jobId, (j) => {
    j.generation += 1;
    j.status = 'scheduled';
    j.runtime.lastError = undefined;
  });
  if (!job) return undefined;
  await recordEvent({ type: 'job_resumed', job });
  // Re-arm live/interaction watchers if configured.
  await configureContentWatchers(job);
  await scheduleNext(jobId, computeDelayMs(job.schedule));
  return getJob(jobId);
}

export async function stopJob(jobId: string, reason = 'user'): Promise<RefreshJob | undefined> {
  const job = await mutateJob(jobId, (j) => {
    j.generation += 1;
    j.status = 'stopped';
  });
  if (!job) return undefined;
  await clearJobAlarm(jobId);
  await sendToTab(job.tabId, { type: 'STOP_FAST_TIMER', jobId });
  await sendToTab(job.tabId, { type: 'STOP_MONITOR_CONTENT', jobId });
  await recordEvent({
    type: 'job_stopped',
    job,
    message: reason === 'user' ? undefined : `Stopped: ${reason}`,
  });
  await updateJobBadge(job);
  return job;
}

export async function orphanJob(jobId: string): Promise<void> {
  const job = await mutateJob(jobId, (j) => {
    j.generation += 1;
    j.status = 'stopped';
  });
  if (!job) return;
  await clearJobAlarm(jobId);
  await recordEvent({ type: 'job_stopped', job, message: 'The tab was closed, so this job stopped.' });
}

/* ------------------------------- refresh -------------------------------- */

/** Manual "Refresh now": does not change generation; runs one immediate cycle. */
export async function refreshNow(jobId: string): Promise<void> {
  const job = await getJob(jobId);
  if (!job) return;
  await clearJobAlarm(jobId);
  await runCycle(jobId, { manual: true });
}

/** Entry point for alarm-fired and fast-timer-due cycles. */
export async function runCycle(
  jobId: string,
  opts: { manual?: boolean; fromGeneration?: number } = {},
): Promise<void> {
  const job = await getJob(jobId);
  if (!job) return;
  if (opts.fromGeneration != null && opts.fromGeneration !== job.generation) return;
  if (!isSchedulable(job.status)) return;

  const gen = job.generation;
  const now = Date.now();
  const settings = await getSettings();

  // Snooze.
  if (job.runtime.snoozeUntil && now < job.runtime.snoozeUntil) {
    await scheduleNext(jobId, job.runtime.snoozeUntil - now);
    return;
  }

  // Late-run detection (sleep/throttle): record once, never burst catch-up.
  if (
    !opts.manual &&
    job.runtime.scheduledAt &&
    now - job.runtime.scheduledAt > lateThresholdMs(computeDelayMs(job.schedule))
  ) {
    await recordEvent({
      type: 'refresh_delayed',
      job,
      message: 'This check ran late because Chrome or the computer was inactive.',
    });
  }

  // Deadline / count limits.
  if (job.schedule.stopAt && now >= job.schedule.stopAt) {
    await stopJob(jobId, 'reached stop time');
    return;
  }
  if (job.schedule.maxRefreshes && job.counters.refreshCount >= job.schedule.maxRefreshes) {
    await stopJob(jobId, 'reached refresh limit');
    return;
  }

  const tab = await getTab(job.tabId);
  if (!tab || tab.id == null) {
    await orphanJob(jobId);
    return;
  }

  // Activity policy.
  if (!activityPolicyOk(job.schedule, tab)) {
    await scheduleNext(jobId, computeDelayMs(job.schedule));
    return;
  }

  // Interaction guard.
  const postpone = await interactionPostponeMs(job, tab);
  if (postpone > 0) {
    await mutateJob(jobId, (j) => {
      j.status = 'postponed';
      j.runtime.postponedUntil = now + postpone;
    });
    const updated = await getJob(jobId);
    if (updated) await updateJobBadge(updated);
    await scheduleNext(jobId, postpone);
    return;
  }

  await performCycle(jobId, gen, settings);
}

async function performCycle(
  jobId: string,
  gen: number,
  settings: Awaited<ReturnType<typeof getSettings>>,
): Promise<void> {
  let job = await getJob(jobId);
  if (!job || job.generation !== gen) return;

  const cycleId = crypto.randomUUID();
  await mutateJob(jobId, (j) => {
    j.status = 'waiting_for_load';
    j.runtime.cycleId = cycleId;
    j.runtime.lastStartedAt = Date.now();
    j.counters.refreshCount += 1;
  });
  await recordEvent({ type: 'refresh_initiated', job });

  // Register the load waiter BEFORE reloading so a fast "complete" can't be missed.
  const loadPromise = waitForLoad(job.tabId, job.refresh.navigationTimeoutMs);
  try {
    await chrome.tabs.reload(job.tabId, { bypassCache: job.refresh.bypassCache });
  } catch {
    cancelWaiter(job.tabId);
    await handleCycleFailure(jobId, gen, 'The tab could not be reloaded.');
    return;
  }

  const load = await loadPromise;

  job = await getJob(jobId);
  if (!job || job.generation !== gen || !isSchedulable(job.status)) return;

  if (load.error === 'superseded' || load.error === 'cancelled') return;

  if (load.timedOut || !load.ok) {
    await handleCycleFailure(jobId, gen, 'The page took too long to load.');
    return;
  }

  const freshTab = await getTab(job.tabId);
  const newUrl = freshTab?.url ?? load.url ?? job.currentUrl ?? job.createdUrl;

  // Redirect policy.
  const decision = evaluateRedirect(job.targetPolicy, newUrl);
  if (decision === 'pause') {
    await pauseJob(jobId, 'the page changed to a different address');
    return;
  }

  await mutateJob(jobId, (j) => {
    j.currentUrl = newUrl;
    j.pageTitle = freshTab?.title ?? j.pageTitle;
    j.favIconUrl = freshTab?.favIconUrl ?? j.favIconUrl;
    j.counters.successfulRefreshes += 1;
    j.runtime.lastCompletedAt = Date.now();
    j.runtime.retryAttempt = 0;
    j.runtime.lastError = undefined;
    if (decision === 'follow') {
      j.targetPolicy.originalUrlWithoutHash = stripHash(newUrl);
      j.expectedOrigin = safeParseUrl(newUrl)?.origin ?? j.expectedOrigin;
    }
    j.status = 'settling';
  });
  job = (await getJob(jobId))!;
  await recordEvent({ type: 'refresh_completed', job });

  // Login/CAPTCHA heuristic (URL-level).
  if (settings.defaults.stopOnCaptchaLogin && looksLikeAuthUrl(newUrl)) {
    await pauseJob(jobId, 'the page may require your attention');
    return;
  }

  // Monitor evaluation (reload-based).
  let outcome: 'continue' | 'pause' | 'stop' = 'continue';
  if (job.monitor && !job.monitor.liveMode) {
    await sleep(job.refresh.settleDelayMs);
    outcome = await evaluateMonitorCycle(jobId, gen);
  } else if (job.monitor && job.monitor.liveMode) {
    await configureContentWatchers(job);
  }

  if (outcome === 'stop') {
    return; // job already stopped by action
  }
  if (outcome === 'pause') {
    return;
  }

  // Fast mode re-arm happens inside scheduleNext.
  await scheduleNext(jobId, computeDelayMs(job.schedule));
}

async function handleCycleFailure(jobId: string, gen: number, message: string): Promise<void> {
  const job = await mutateJob(jobId, (j) => {
    if (j.generation !== gen) return;
    j.counters.failedRefreshes += 1;
    j.counters.errorCount += 1;
    const attempt = (j.runtime.retryAttempt ?? 0) + 1;
    j.runtime.retryAttempt = attempt;
    j.runtime.lastError = { code: 'cycle_failure', message, at: Date.now() };
  });
  if (!job || job.generation !== gen) return;

  await recordEvent({ type: 'refresh_failed', job, message });

  const attempt = job.runtime.retryAttempt ?? 1;
  if (attempt <= job.refresh.retryCount) {
    const backoff = RETRY_BACKOFF_MS[Math.min(attempt - 1, RETRY_BACKOFF_MS.length - 1)];
    await scheduleNext(jobId, backoff);
  } else {
    // Give up: pause and surface the error.
    await mutateJob(jobId, (j) => {
      j.status = 'error';
      j.generation += 1;
    });
    await clearJobAlarm(jobId);
    const errored = await getJob(jobId);
    if (errored) {
      await updateJobBadge(errored);
      await maybeNotifyError(errored, message);
    }
  }
}

/* ------------------------------- monitoring ----------------------------- */

async function establishBaseline(jobId: string, gen: number): Promise<void> {
  const job = await getJob(jobId);
  if (!job || !job.monitor || job.generation !== gen) return;
  const has = await hasHostPermission(job.currentUrl ?? job.createdUrl);
  if (!has) return;
  const res = await extractFromTab(job.tabId, jobId, gen, job.monitor);
  if (res.ok && res.value) {
    await mutateJob(jobId, (j) => {
      if (!j.monitor) return;
      j.monitor.baseline = res.value;
      j.monitor.previous = res.value;
    });
    await recordEvent({
      type: 'baseline_created',
      job,
      newValue: describeValue(res.value),
    });
  }
}

export async function resetBaseline(jobId: string): Promise<void> {
  const job = await mutateJob(jobId, (j) => {
    if (!j.monitor) return;
    j.monitor.baseline = undefined;
    j.monitor.previous = undefined;
    j.monitor.consecutiveMatches = 0;
    j.monitor.alertLatched = false;
  });
  if (!job) return;
  clearNotificationLatch(jobId, job.monitor?.id);
  await recordEvent({ type: 'baseline_reset', job });
  await establishBaseline(jobId, job.generation);
}

/** Extracts, compares, and acts. Returns the refresh outcome. */
async function evaluateMonitorCycle(
  jobId: string,
  gen: number,
): Promise<'continue' | 'pause' | 'stop'> {
  let job = await getJob(jobId);
  if (!job || !job.monitor || job.generation !== gen) return 'continue';

  await mutateJob(jobId, (j) => {
    j.status = 'checking';
  });

  const res = await extractFromTab(job.tabId, jobId, gen, job.monitor);

  job = await getJob(jobId);
  if (!job || !job.monitor || job.generation !== gen) return 'continue';

  // Selector recovery result.
  if (res.recoveredSelector) {
    await mutateJob(jobId, (j) => {
      if (!j.monitor) return;
      j.monitor.needsAttention = false;
      if (j.monitor.target.descriptor) j.monitor.target.descriptor.cssSelector = res.recoveredSelector!;
      j.monitor.target.cssSelector = res.recoveredSelector!;
    });
    await recordEvent({
      type: 'selector_recovered',
      job,
      message: `Recovered selector: ${res.recoveredSelector}`,
    });
  }

  if (!res.ok || !res.value) {
    // Missing selector or extraction error: mark and do not treat as change.
    await mutateJob(jobId, (j) => {
      if (!j.monitor) return;
      j.monitor.needsAttention = true;
    });
    await recordEvent({
      type: res.error === 'selector_missing' ? 'selector_failed' : 'error',
      job,
      message: extractionErrorCopy(res.error),
    });
    return 'continue';
  }

  const value = res.value;
  const monitor = job.monitor;

  // First value becomes the baseline and never alerts.
  if (!monitor.baseline) {
    await mutateJob(jobId, (j) => {
      if (!j.monitor) return;
      j.monitor.baseline = value;
      j.monitor.previous = value;
      j.monitor.needsAttention = false;
    });
    await recordEvent({ type: 'baseline_created', job, newValue: describeValue(value) });
    return 'continue';
  }

  const result = evaluateConditions(monitor, value);
  const now = Date.now();

  let outcome: 'continue' | 'pause' | 'stop' = 'continue';

  if (result.matched) {
    const consecutive = monitor.consecutiveMatches + 1;
    const stableEnough = consecutive >= Math.max(1, monitor.stableChecksRequired);
    const cooldownOk =
      !monitor.cooldownMs || !monitor.lastAlertAt || now - monitor.lastAlertAt >= monitor.cooldownMs;

    if (stableEnough && !monitor.alertLatched && cooldownOk) {
      outcome = await fireMatch(job, value);
    }
    await mutateJob(jobId, (j) => {
      if (!j.monitor) return;
      j.monitor.consecutiveMatches = consecutive;
      if (stableEnough && cooldownOk) {
        j.monitor.alertLatched = true;
        j.monitor.lastAlertAt = now;
      }
      advanceBaseline(j.monitor, value);
    });
  } else {
    if (monitor.alertLatched) {
      await recordEvent({ type: 'condition_cleared', job });
      clearNotificationLatch(jobId, monitor.id);
    }
    await mutateJob(jobId, (j) => {
      if (!j.monitor) return;
      j.monitor.consecutiveMatches = 0;
      j.monitor.alertLatched = false;
      advanceBaseline(j.monitor, value);
    });
  }

  return outcome;
}

function advanceBaseline(monitor: MonitorConfig, value: ExtractedValue): void {
  monitor.previous = value;
  if (monitor.baselineMode === 'rolling') monitor.baseline = value;
}

/** Runs the deterministic action sequence for a matched condition. */
async function fireMatch(
  job: RefreshJob,
  value: ExtractedValue,
): Promise<'continue' | 'pause' | 'stop'> {
  const monitor = job.monitor!;
  const actions = job.actions;
  const oldVal = describeValue(monitor.baseline);
  const newVal = describeValue(value);
  const diff = computeDiff(oldVal, newVal);

  const event = await recordEvent({
    type: 'change_detected',
    job,
    oldValue: oldVal,
    newValue: newVal,
    oldNumber: monitor.baseline?.number,
    newNumber: value.number,
    diffSummary: diff.summary,
    conditionResult: true,
  });
  await recordEvent({ type: 'condition_matched', job, conditionResult: true });

  await mutateJob(job.id, (j) => {
    j.counters.alertCount += 1;
    j.status = 'matched';
  });
  const matchedJob = (await getJob(job.id)) ?? job;
  await updateJobBadge(matchedJob);

  const settings = await getSettings();

  // 3. Notification.
  if (actions.desktopNotification) {
    await showMatchNotification(matchedJob, event);
  }
  // 4. Sound.
  if (actions.sound && !settings.globalMuteSound) {
    await playAlertSound(actions.soundId ?? 'chime');
  }
  // 5. Focus tab.
  if (actions.focusTab) {
    await focusTab(matchedJob);
  }
  // 6. Highlight + scroll.
  if (actions.highlight && monitor.target.descriptor) {
    await highlightInTab(matchedJob.tabId, monitor.target.descriptor);
  }
  // 7. Auto-click.
  if (actions.autoClick && actions.autoClickTarget) {
    await attemptAutoClick(matchedJob);
  }

  // 2. Stop / continue refresh.
  if (actions.onMatch === 'notify_stop') {
    await stopJob(job.id, 'match');
    return 'stop';
  }
  if (actions.onMatch === 'notify_pause') {
    await pauseJob(job.id, 'match');
    return 'pause';
  }
  return 'continue';
}

async function attemptAutoClick(job: RefreshJob): Promise<void> {
  const monitor = job.monitor;
  const target = job.actions.autoClickTarget;
  if (!target || !monitor) return;
  await recordEvent({ type: 'autoclick_attempted', job });
  const res = await sendToTab<{ ok: boolean; reason?: string }>(job.tabId, {
    type: 'AUTO_CLICK',
    descriptor: target,
  });
  await recordEvent({
    type: res?.ok ? 'autoclick_succeeded' : 'autoclick_failed',
    job,
    message: res?.reason,
  });
}

/* ---------------------------- content watchers -------------------------- */

/** (Re)configures live-mode and interaction watchers in the tab. */
export async function configureContentWatchers(job: RefreshJob): Promise<void> {
  const needsContent =
    job.monitor?.liveMode ||
    job.interaction.pauseWhileTyping ||
    job.interaction.protectModifiedForms ||
    job.interaction.pauseOnMedia;
  if (!needsContent) return;
  const has = await hasHostPermission(job.currentUrl ?? job.createdUrl);
  if (!has) return;
  const injected = await ensureContentScript(job.tabId);
  if (!injected) return;
  await sendToTab(job.tabId, {
    type: 'CONFIGURE_MONITOR',
    jobId: job.id,
    generation: job.generation,
    monitor: job.monitor,
    interaction: job.interaction,
    liveMode: job.monitor?.liveMode,
  });
}

/** Handles a LIVE_CHANGE message from the content MutationObserver. */
export async function handleLiveChange(jobId: string, value: ExtractedValue): Promise<void> {
  const job = await getJob(jobId);
  if (!job || !job.monitor || !job.monitor.liveMode) return;
  // Reuse the standard evaluation path with the provided value.
  await evaluateProvidedValue(jobId, job.generation, value);
}

async function evaluateProvidedValue(
  jobId: string,
  gen: number,
  value: ExtractedValue,
): Promise<void> {
  const job = await getJob(jobId);
  if (!job || !job.monitor || job.generation !== gen) return;
  const monitor = job.monitor;
  if (!monitor.baseline) {
    await mutateJob(jobId, (j) => {
      if (!j.monitor) return;
      j.monitor.baseline = value;
      j.monitor.previous = value;
    });
    return;
  }
  const result = evaluateConditions(monitor, value);
  const now = Date.now();
  if (result.matched) {
    const consecutive = monitor.consecutiveMatches + 1;
    const stableEnough = consecutive >= Math.max(1, monitor.stableChecksRequired);
    const cooldownOk =
      !monitor.cooldownMs || !monitor.lastAlertAt || now - monitor.lastAlertAt >= monitor.cooldownMs;
    if (stableEnough && !monitor.alertLatched && cooldownOk) {
      await fireMatch(job, value);
    }
    await mutateJob(jobId, (j) => {
      if (!j.monitor) return;
      j.monitor.consecutiveMatches = consecutive;
      if (stableEnough && cooldownOk) {
        j.monitor.alertLatched = true;
        j.monitor.lastAlertAt = now;
      }
      advanceBaseline(j.monitor, value);
    });
  } else {
    if (monitor.alertLatched) clearNotificationLatch(jobId, monitor.id);
    await mutateJob(jobId, (j) => {
      if (!j.monitor) return;
      j.monitor.consecutiveMatches = 0;
      j.monitor.alertLatched = false;
      advanceBaseline(j.monitor, value);
    });
  }
}

/* ------------------------------- fast timer ----------------------------- */

export async function handleFastTimerDue(jobId: string, generation: number): Promise<void> {
  const job = await getJob(jobId);
  if (!job || job.generation !== generation) return;
  if (!isFastSchedule(job.schedule)) return;
  await runCycle(jobId, { fromGeneration: generation });
}

/* -------------------------------- helpers ------------------------------- */

function activityPolicyOk(schedule: ScheduleConfig, tab: chrome.tabs.Tab): boolean {
  if (schedule.activityPolicy === 'active_only') return !!tab.active;
  if (schedule.activityPolicy === 'inactive_only') return !tab.active;
  return true;
}

async function interactionPostponeMs(job: RefreshJob, tab: chrome.tabs.Tab): Promise<number> {
  const i: InteractionConfig = job.interaction;
  if (!i.pauseWhileTyping && !i.protectModifiedForms && !i.pauseOnMedia) return 0;
  const has = await hasHostPermission(tab.url);
  if (!has) return 0;
  const injected = await ensureContentScript(tab.id!);
  if (!injected) return 0;
  const state = await sendToTab<InteractionState>(tab.id!, { type: 'GET_INTERACTION_STATE' });
  if (!state) return 0;
  const now = Date.now();
  if (i.pauseWhileTyping && state.typing) return i.quietPeriodMs;
  if (i.protectModifiedForms && state.modifiedForm) return i.quietPeriodMs;
  if (i.pauseOnMedia && state.mediaPlaying) return i.quietPeriodMs;
  const since = now - state.lastInteractionAt;
  if (since < i.quietPeriodMs) return i.quietPeriodMs - since;
  return 0;
}

async function focusTab(job: RefreshJob): Promise<void> {
  try {
    await chrome.tabs.update(job.tabId, { active: true });
    await chrome.windows.update(job.windowId, { focused: true });
  } catch {
    // ignore
  }
}

async function maybeNotifyError(job: RefreshJob, message: string): Promise<void> {
  const settings = await getSettings();
  if (!settings.defaults.desktopNotification) return;
  try {
    await chrome.notifications.create(`AutoRefreshPage:err:${job.id}:${Date.now()}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
      title: `${job.name} — paused`,
      message,
      silent: true,
    });
  } catch {
    // ignore
  }
}

function describeValue(v: ExtractedValue | undefined): string {
  if (!v) return '';
  if (v.kind === 'number') return v.raw ?? String(v.number ?? '');
  if (v.kind === 'boolean') return v.bool ? 'present' : 'absent';
  if (v.kind === 'count') return String(v.count ?? 0);
  return v.text ?? '';
}

function extractionErrorCopy(error?: string): string {
  switch (error) {
    case 'selector_missing':
      return 'The selected element could not be found. The page layout may have changed.';
    case 'selector_ambiguous':
      return 'This selector now matches multiple elements. Choose the element again.';
    case 'number_parse':
      return 'AutoRefreshPage found the text, but could not read it as a number.';
    case 'missing_permission':
      return 'Site access is needed to read this page.';
    default:
      return 'The page content could not be read.';
  }
}

/* ------------------------------ tab lifecycle --------------------------- */

export async function handleTabRemoved(tabId: number): Promise<void> {
  const { listJobs } = await import('../storage/repositories');
  const jobs = await listJobs();
  for (const job of jobs) {
    if (job.tabId === tabId && isSchedulable(job.status)) {
      await orphanJob(job.id);
    }
  }
}

export async function snoozeJob(jobId: string, ms: number): Promise<void> {
  const job = await mutateJob(jobId, (j) => {
    j.generation += 1;
    j.runtime.snoozeUntil = Date.now() + ms;
    j.status = 'scheduled';
  });
  if (!job) return;
  await clearJobAlarm(jobId);
  await scheduleNext(jobId, ms);
}

export { defaultActions };
export type { ActionConfig };
