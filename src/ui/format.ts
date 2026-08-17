import type { JobStatus, RefreshJob } from '../shared/models';
import { describeSchedule } from '../shared/schedule';
import { describeConditions } from '../shared/conditions';

/** Shared presentation helpers for the popup and dashboard. */

export function formatDuration(ms: number): string {
  if (ms <= 0) return 'now';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return rem ? `${m}m ${rem}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return mm ? `${h}h ${mm}m` : `${h}h`;
}

export function formatClock(ts?: number): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

const STATUS_LABELS: Record<JobStatus, string> = {
  draft: 'Draft',
  scheduled: 'Running',
  running: 'Running',
  waiting_for_load: 'Reloading…',
  settling: 'Reloading…',
  checking: 'Checking…',
  postponed: 'Postponed',
  paused: 'Paused',
  matched: 'Change detected',
  error: 'Error',
  stopped: 'Stopped',
  orphaned: 'Tab closed',
};

export function statusLabel(status: JobStatus): string {
  return STATUS_LABELS[status] ?? status;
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
  const mode = job.schedule.timerMode === 'fast_best_effort' ? ' · fast (best effort)' : '';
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
