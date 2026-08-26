import type { JobStatus, RefreshJob } from '../shared/models';
import { describeSchedule } from '../shared/schedule';
import { describeConditions } from '../shared/conditions';
import { t } from '../shared/i18n';

/** Shared presentation helpers for the popup and dashboard. */

export function formatDuration(ms: number): string {
  if (ms <= 0) return t('durationNow');
  const s = Math.round(ms / 1000);
  if (s < 60) return t('durationSecondsShort', String(s));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return rem ? t('durationMinutesSecondsShort', [String(m), String(rem)]) : t('durationMinutesShort', String(m));
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return mm ? t('durationHoursMinutesShort', [String(h), String(mm)]) : t('durationHoursShort', String(h));
}

export function formatClock(ts?: number): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

const STATUS_LABEL_KEYS: Record<JobStatus, string> = {
  draft: 'statusDraft',
  scheduled: 'statusRunning',
  running: 'statusRunning',
  waiting_for_load: 'statusReloading',
  settling: 'statusReloading',
  checking: 'statusChecking',
  postponed: 'statusPostponed',
  paused: 'statusPaused',
  matched: 'statusMatched',
  error: 'statusError',
  stopped: 'statusStopped',
  orphaned: 'statusOrphaned',
};

export function statusLabel(status: JobStatus): string {
  const key = STATUS_LABEL_KEYS[status];
  return key ? t(key) : status;
}

export function statusTone(status: JobStatus): string {
  switch (status) {
    case 'matched':
      return 'tone-alert';
    case 'error':
    case 'orphaned':
      return 'tone-error';
    case 'paused':
    case 'postponed':
    case 'stopped':
      return 'tone-muted';
    default:
      return 'tone-ok';
  }
}

export function jobSummary(job: RefreshJob): string {
  const sched = describeSchedule(job.schedule);
  const mode = job.schedule.timerMode === 'fast_best_effort' ? t('scheduleFastSuffix') : '';
  return sched + mode;
}

export function monitorSummary(job: RefreshJob): string | null {
  if (!job.monitor) return null;
  return describeConditions(job.monitor);
}

export function hostOf(url?: string): string {
  if (!url) return '';
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}
