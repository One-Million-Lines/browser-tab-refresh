import { computeDelayMs, isFastSchedule } from '../shared/schedule';
import { listJobs, mutateJob } from '../storage/repositories';
import { runMigrations } from '../storage/migrations';
import { clearStaleAlarms, ensureHousekeepingAlarm, scheduleJobAlarm } from './scheduler';
import { reconcileGrantedOrigins } from './permissions';
import { configureContentWatchers, orphanJob } from './job-controller';
import { updateJobBadge } from './badge';
import { recordEvent } from './history';
import { t } from '../shared/i18n';

/**
 * Startup recovery (spec 6.11). Reconciles saved jobs against live tabs, rebuilds
 * missing alarms with FUTURE times, and never fires a burst of missed intervals.
 * Persisted `scheduledAt` is authoritative but is not a reason to catch up.
 */

export async function runStartupRecovery(): Promise<void> {
  const migration = await runMigrations();
  if (!migration.ok) {
    // Preserve data; pause everything and surface via history.
    const jobs = await listJobs();
    for (const job of jobs) {
      await mutateJob(job.id, (j) => {
        j.status = 'paused';
        j.generation += 1;
      });
    }
    await recordEvent({
      type: 'error',
      message: t('historyMigrationFailed', migration.error ?? ''),
    });
    return;
  }

  await reconcileGrantedOrigins();

  const jobs = await listJobs();
  const tabs = await chrome.tabs.query({});
  const byId = new Map<number, chrome.tabs.Tab>();
  for (const t of tabs) if (t.id != null) byId.set(t.id, t);

  const liveJobIds = new Set<string>();

  for (const job of jobs) {
    const schedulable =
      job.status !== 'stopped' && job.status !== 'orphaned' && job.status !== 'paused';
    if (!schedulable) continue;

    const tab = byId.get(job.tabId);
    if (!tab) {
      await orphanJob(job.id);
      continue;
    }

    liveJobIds.add(job.id);

    // Recreate a future-dated timer. Standard: alarm. Fast: re-arm via content.
    const delay = computeDelayMs(job.schedule);
    await mutateJob(job.id, (j) => {
      j.status = 'scheduled';
      j.tabId = tab.id!;
      j.currentUrl = tab.url ?? j.currentUrl;
      j.pageTitle = tab.title ?? j.pageTitle;
      j.runtime.scheduledAt = Date.now() + delay;
    });

    if (!isFastSchedule(job.schedule)) {
      await scheduleJobAlarm(job.id, delay);
    }
    // Re-arm content watchers / fast timer / live monitor where permitted.
    const refreshed = await listJobs();
    const current = refreshed.find((j) => j.id === job.id);
    if (current) {
      await configureContentWatchers(current);
      await updateJobBadge(current, delay);
    }
  }

  await clearStaleAlarms(liveJobIds);
  await ensureHousekeepingAlarm();
}

/** Periodic housekeeping: refresh badges for active-tab jobs. */
export async function runHousekeeping(): Promise<void> {
  const jobs = await listJobs();
  for (const job of jobs) {
    if (job.status === 'scheduled' && job.runtime.scheduledAt) {
      await updateJobBadge(job, job.runtime.scheduledAt - Date.now());
    }
  }
}
