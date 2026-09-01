import { useEffect, useMemo, useState } from 'preact/hooks';
import type { CurrentTabState, ScheduleConfig, TimerMode } from '../shared/models';
import type { CreateJobInput } from '../shared/messages';
import {
  INTERVAL_PRESETS,
  STANDARD_MIN_INTERVAL_MS,
} from '../shared/constants';
import {
  controlJob,
  createJob,
  getCurrentTabState,
  openDashboard,
  requestHostPermission,
  startPicker,
} from '../ui/client';
import { formatDuration, formatClock, statusLabel, statusTone, jobSummary, monitorSummary } from '../ui/format';
import { t } from '../shared/i18n';
import { RELEASE_VERSION } from '../config';
import { recordUsage, shouldPromptForReview } from '../ui/review';
import { ReviewPrompt } from './ReviewPrompt';

type Unit = 'seconds' | 'minutes' | 'hours';
const UNIT_MS: Record<Unit, number> = { seconds: 1000, minutes: 60_000, hours: 3_600_000 };
const FEEDBACK_API_URL = 'https://api.onemillionlines.com/api/extension-feedback';
const FEEDBACK_EXTENSION = 'browser-tab-refresh';
const FEEDBACK_VERSION = RELEASE_VERSION;
type FeedbackType = 'bug' | 'suggestion' | 'praise' | 'other';

export function App() {
  const [state, setState] = useState<CurrentTabState | null>(null);
  const [loading, setLoading] = useState(true);
  const [showReview, setShowReview] = useState(false);

  const refresh = async () => {
    const s = await getCurrentTabState();
    setState(s);
    setLoading(false);
    setShowReview(await shouldPromptForReview());
  };

  useEffect(() => {
    document.title = t('popupPageTitle');
    void refresh();
  }, []);

  if (loading) return <div class="notice">{t('loading')}</div>;
  if (!state) return <div class="notice">{t('noActiveTab')}</div>;

  return (
    <div>
      <Header state={state} />
      {!state.supported ? (
        <div class="notice">{state.unsupportedReason}</div>
      ) : state.job ? (
        <ActiveView state={state} onChange={refresh} />
      ) : (
        <SetupView state={state} onStarted={refresh} />
      )}
      <Footer />
      {showReview && <ReviewPrompt onClose={() => setShowReview(false)} />}
    </div>
  );
}

function Header({ state }: { state: CurrentTabState }) {
  return (
    <div class="header">
      {state.favIconUrl ? <img src={state.favIconUrl} alt="" /> : <span style="width:20px" />}
      <div style="min-width:0;flex:1">
        <div class="title">{state.title || t('currentTab')}</div>
        <div class="host">{hostname(state.url)}</div>
      </div>
    </div>
  );
}

/* ------------------------------- setup view ------------------------------ */

function SetupView({ state, onStarted }: { state: CurrentTabState; onStarted: () => void }) {
  const [mode, setMode] = useState<'refresh' | 'monitor'>('refresh');
  const [presetMs, setPresetMs] = useState<number>(60_000);
  const [useCustom, setUseCustom] = useState(false);
  const [customVal, setCustomVal] = useState(1);
  const [customUnit, setCustomUnit] = useState<Unit>('minutes');
  const [random, setRandom] = useState(false);
  const [minVal, setMinVal] = useState(30);
  const [maxVal, setMaxVal] = useState(60);
  const [bypassCache, setBypassCache] = useState(false);
  const [target, setTarget] = useState<CreateJobInput['target']>('current');
  const [maxRefreshes, setMaxRefreshes] = useState<number | ''>('');
  const [activityPolicy, setActivityPolicy] = useState<'always' | 'active_only' | 'inactive_only'>('always');
  const [busy, setBusy] = useState(false);

  const intervalMs = useCustom ? customVal * UNIT_MS[customUnit] : presetMs;
  const isFast = !random && intervalMs < STANDARD_MIN_INTERVAL_MS;
  const randMin = minVal * 1000;
  const randMax = maxVal * 1000;
  const randFast = random && randMin < STANDARD_MIN_INTERVAL_MS;

  const start = async () => {
    setBusy(true);
    try {
      const timerMode: TimerMode = isFast || randFast ? 'fast_best_effort' : 'standard';
      const schedule: ScheduleConfig = random
        ? {
            mode: 'random',
            timerMode,
            minIntervalMs: randMin,
            maxIntervalMs: randMax,
            activityPolicy,
          }
        : {
            mode: 'fixed',
            timerMode,
            intervalMs,
            activityPolicy,
          };
      if (maxRefreshes) schedule.maxRefreshes = Number(maxRefreshes);
      const payload: CreateJobInput = {
        tabId: state.tabId,
        windowId: state.windowId,
        url: state.url!,
        title: state.title,
        favIconUrl: state.favIconUrl,
        schedule,
        refresh: { bypassCache },
        target,
      };
      await createJob(payload);
      void recordUsage();
      if (target === 'current') {
        onStarted();
      } else {
        window.close();
      }
    } finally {
      setBusy(false);
    }
  };

  const startMonitor = async () => {
    if (!state.url) return;
    const granted = state.hasHostPermission || (await requestHostPermission(state.url));
    if (!granted) {
      alert(t('siteAccessDenied'));
      return;
    }
    await startPicker(state.tabId);
    window.close();
  };

  return (
    <div>
      <div class="tabs">
        <button class={mode === 'refresh' ? 'active' : ''} onClick={() => setMode('refresh')}>
          {t('tabRefresh')}
        </button>
        <button class={mode === 'monitor' ? 'active' : ''} onClick={() => setMode('monitor')}>
          {t('tabMonitor')}
        </button>
      </div>

      {mode === 'monitor' ? (
        <div>
          <div class="notice" style="margin-bottom:12px">
            {t('monitorIntro')}
          </div>
          <button class="btn primary" onClick={startMonitor}>
            {t('selectElementToMonitor')}
          </button>
          <div class="hint">{t('siteAccessHint')}</div>
        </div>
      ) : (
        <div>
          {!random && (
            <div class="chips">
              {INTERVAL_PRESETS.map((p) => (
                <button
                  class={`chip ${!useCustom && presetMs === p.ms ? 'active' : ''}`}
                  onClick={() => {
                    setUseCustom(false);
                    setPresetMs(p.ms);
                  }}
                >
                  {intervalPresetLabel(p.ms)}
                  {p.fast && <span class="fast">{t('fastBadge')}</span>}
                </button>
              ))}
            </div>
          )}

          <div class="row">
            <label class="switch">
              <input type="checkbox" checked={random} onChange={(e) => setRandom((e.target as HTMLInputElement).checked)} />
              {t('randomInterval')}
            </label>
          </div>

          {random ? (
            <div class="row">
              <label class="field">
                {t('minSeconds')}
                <input type="number" min={5} value={minVal} onInput={(e) => setMinVal(Number((e.target as HTMLInputElement).value))} />
              </label>
              <label class="field">
                {t('maxSeconds')}
                <input type="number" min={5} value={maxVal} onInput={(e) => setMaxVal(Number((e.target as HTMLInputElement).value))} />
              </label>
            </div>
          ) : (
            <div class="row">
              <label class="switch">
                <input type="checkbox" checked={useCustom} onChange={(e) => setUseCustom((e.target as HTMLInputElement).checked)} />
                {t('custom')}
              </label>
              {useCustom && (
                <>
                  <input type="number" min={1} value={customVal} onInput={(e) => setCustomVal(Number((e.target as HTMLInputElement).value))} />
                  <select value={customUnit} onChange={(e) => setCustomUnit((e.target as HTMLSelectElement).value as Unit)}>
                    <option value="seconds">{t('unitSeconds')}</option>
                    <option value="minutes">{t('unitMinutes')}</option>
                    <option value="hours">{t('unitHours')}</option>
                  </select>
                </>
              )}
            </div>
          )}

          {(isFast || randFast) && (
            <div class="hint">
              {t('fastModeHint')}
            </div>
          )}

          <label class="switch" style="margin-bottom:12px">
            <input type="checkbox" checked={bypassCache} onChange={(e) => setBypassCache((e.target as HTMLInputElement).checked)} />
            {t('hardReloadBypassCache')}
          </label>

          <button class="btn primary" onClick={start} disabled={busy}>
            {busy ? t('starting') : t('startAutoRefresh')}
          </button>

          <button class="btn block ghost" style="margin-top:8px" onClick={() => setMode('monitor')}>
            {t('monitorPartPage')}
          </button>

          <details class="disclosure">
            <summary>{t('advancedOptions')}</summary>
            <label class="field" style="margin-bottom:10px">
              {t('applyTo')}
              <select value={target} onChange={(e) => setTarget((e.target as HTMLSelectElement).value as CreateJobInput['target'])}>
                <option value="current">{t('targetThisTab')}</option>
                <option value="same_domain">{t('targetSameDomain')}</option>
                <option value="window">{t('targetWindow')}</option>
                <option value="all">{t('targetAll')}</option>
              </select>
            </label>
            <label class="field" style="margin-bottom:10px">
              {t('refreshWhen')}
              <select value={activityPolicy} onChange={(e) => setActivityPolicy((e.target as HTMLSelectElement).value as any)}>
                <option value="always">{t('policyAlways')}</option>
                <option value="active_only">{t('policyActive')}</option>
                <option value="inactive_only">{t('policyInactive')}</option>
              </select>
            </label>
            <label class="field">
              {t('stopAfterN')}
              <input
                type="number"
                min={1}
                value={maxRefreshes}
                placeholder={t('placeholderUnlimited')}
                onInput={(e) => {
                  const v = (e.target as HTMLInputElement).value;
                  setMaxRefreshes(v ? Number(v) : '');
                }}
              />
            </label>
          </details>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ active view ------------------------------ */

function ActiveView({ state, onChange }: { state: CurrentTabState; onChange: () => void }) {
  const job = state.job!;
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const remaining = useMemo(() => {
    if (job.runtime.scheduledAt) return Math.max(0, job.runtime.scheduledAt - now);
    return state.approxNextRunInMs ?? 0;
  }, [job, now, state]);

  const paused = job.status === 'paused';
  const monitor = monitorSummary(job);

  const act = async (action: 'pause' | 'resume' | 'stop' | 'refresh_now') => {
    await controlJob(job.id, action);
    onChange();
  };

  const snooze = async (ms: number) => {
    await controlJob(job.id, 'refresh_now', ms);
    onChange();
  };

  return (
    <div>
      <div class={`countdown ${statusTone(job.status)}`}>
        {paused ? t('statusPaused') : job.status === 'matched' ? '⚑' : formatDuration(remaining)}
      </div>
      <div class={`status ${statusTone(job.status)}`}>{statusLabel(job.status)}</div>

      <div class="meta">
        <div class="line"><span>{t('labelSchedule')}</span><span>{jobSummary(job)}</span></div>
        <div class="line"><span>{t('lastRefresh')}</span><span>{formatClock(job.runtime.lastCompletedAt)}</span></div>
        <div class="line">
          <span>{t('labelRefreshes')}</span>
          <span>
            {job.counters.refreshCount}
            {job.schedule.maxRefreshes ? ` / ${job.schedule.maxRefreshes}` : ''}
          </span>
        </div>
        {monitor && (
          <div class="line"><span>{t('labelWatching')}</span><span style="max-width:200px;text-align:right">{monitor}</span></div>
        )}
      </div>

      <div class="btn-row">
        <button class="btn" onClick={() => act('refresh_now')}>{t('refreshNow')}</button>
        <button class="btn" onClick={() => act(paused ? 'resume' : 'pause')}>{paused ? t('resume') : t('pause')}</button>
        <button class="btn danger" onClick={() => act('stop')}>{t('stop')}</button>
      </div>

      <div class="snooze">
        <button class="btn" onClick={() => snooze(5 * 60_000)}>{t('snooze5m')}</button>
        <button class="btn" onClick={() => snooze(15 * 60_000)}>{t('snooze15m')}</button>
        <button class="btn" onClick={() => snooze(60 * 60_000)}>{t('snooze1h')}</button>
      </div>
    </div>
  );
}

function Footer() {
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  return (
    <>
      <div class="footer">
        <span class="badge-local">{t('localOnly')}</span>
        <div class="footer-links">
          <a href="#" onClick={(e) => { e.preventDefault(); setFeedbackOpen(true); }}>
            {t('feedback')}
          </a>
          <a href="#" onClick={(e) => { e.preventDefault(); void openDashboard(); }}>
            {t('dashboardHistory')}
          </a>
        </div>
      </div>
      {feedbackOpen && <FeedbackModal onClose={() => setFeedbackOpen(false)} />}
    </>
  );
}

function FeedbackModal({ onClose }: { onClose: () => void }) {
  const [type, setType] = useState<FeedbackType>('bug');
  const [description, setDescription] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const submit = async () => {
    const text = description.trim();
    if (!text) {
      setError(t('feedbackErrorDescribe'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch(FEEDBACK_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          extension: FEEDBACK_EXTENSION,
          version: FEEDBACK_VERSION,
          type,
          description: text,
          honeypot,
          timestamp: new Date().toISOString(),
        }),
      });
      if (!response.ok) throw new Error('Request failed');
      setSuccess(true);
      setDescription('');
      setHoneypot('');
    } catch {
      setError(t('feedbackErrorSend'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div class="feedback-modal" onClick={(e) => { if (e.currentTarget === e.target) onClose(); }}>
      <div class="feedback-card">
        <div class="feedback-head">
          <div>
            <div class="title">{t('sendFeedbackTitle')}</div>
            <div class="host">{t('sendFeedbackSubtitle')}</div>
          </div>
          <button type="button" class="btn ghost" onClick={onClose}>{t('close')}</button>
        </div>
        {success ? (
          <div class="notice">
            {t('feedbackThanks')}
          </div>
        ) : (
          <>
            <label class="field">
              {t('feedbackType')}
              <select value={type} onChange={(e) => setType((e.target as HTMLSelectElement).value as FeedbackType)}>
                <option value="bug">{t('feedbackBug')}</option>
                <option value="suggestion">{t('feedbackSuggestion')}</option>
                <option value="praise">{t('feedbackPraise')}</option>
                <option value="other">{t('feedbackOther')}</option>
              </select>
            </label>
            <label class="field">
              {t('description')}
              <textarea
                class="feedback-textarea"
                placeholder={t('feedbackPlaceholder')}
                maxLength={2000}
                value={description}
                onInput={(e) => setDescription((e.target as HTMLTextAreaElement).value)}
              />
            </label>
            <label class="feedback-honeypot" aria-hidden="true">
              {t('leaveEmpty')}
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onInput={(e) => setHoneypot((e.target as HTMLInputElement).value)}
              />
            </label>
            {error && <div class="feedback-error">{error}</div>}
          </>
        )}
        <div class="feedback-actions">
          {success ? (
            <button type="button" class="btn primary" onClick={onClose}>{t('done')}</button>
          ) : (
            <>
              <button type="button" class="btn ghost" onClick={onClose} disabled={submitting}>{t('cancel')}</button>
              <button type="button" class="btn primary" onClick={submit} disabled={submitting}>
                {submitting ? t('sending') : t('sendFeedback')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function intervalPresetLabel(ms: number): string {
  switch (ms) {
    case 5_000:
      return t('preset5s');
    case 10_000:
      return t('preset10s');
    case 30_000:
      return t('preset30s');
    case 60_000:
      return t('preset1m');
    case 300_000:
      return t('preset5m');
    case 900_000:
      return t('preset15m');
    case 1_800_000:
      return t('preset30m');
    case 3_600_000:
      return t('preset1h');
    default:
      return formatDuration(ms);
  }
}

function hostname(url?: string): string {
  if (!url) return '';
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}
