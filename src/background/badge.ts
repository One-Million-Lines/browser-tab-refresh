import type { RefreshJob } from '../shared/models';
import { isFastSchedule } from '../shared/schedule';
import { t } from '../shared/i18n';

/**
 * Badge management (spec 5.6). Badges are set per-tab for the tab that owns a
 * job; a global badge shows unread background alert counts. Countdown text is
 * coarse — we never wake the worker every second just to tick it down.
 */

const COLORS = {
  running: '#2563eb',
  paused: '#6b7280',
  alert: '#dc2626',
  error: '#7f1d1d',
  info: '#2563eb',
};

function formatCountdown(ms: number): string {
  if (ms <= 0) return '0';
  const s = Math.round(ms / 1000);
  if (s < 60) return String(s);
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return `${h}h`;
}

async function setBadge(tabId: number | undefined, text: string, color: string): Promise<void> {
  try {
    await chrome.action.setBadgeBackgroundColor(tabId != null ? { tabId, color } : { color });
    await chrome.action.setBadgeText(tabId != null ? { tabId, text } : { text });
  } catch {
    // Tab may have closed; ignore.
  }
}

export async function updateJobBadge(job: RefreshJob, approxNextMs?: number): Promise<void> {
  const tabId = job.tabId;
  switch (job.status) {
    case 'matched':
      await setBadge(tabId, '!', COLORS.alert);
      return;
    case 'error':
      await setBadge(tabId, t('badgeError'), COLORS.error);
      return;
    case 'paused':
    case 'postponed':
      await setBadge(tabId, 'II', COLORS.paused);
      return;
    case 'stopped':
    case 'orphaned':
      await clearBadge(tabId);
      return;
    default: {
      if (isFastSchedule(job.schedule)) {
        await setBadge(tabId, t('badgeFast'), COLORS.running);
      } else if (approxNextMs != null) {
        await setBadge(tabId, formatCountdown(approxNextMs), COLORS.running);
      } else {
        await setBadge(tabId, '•', COLORS.running);
      }
    }
  }
}

export async function clearBadge(tabId?: number): Promise<void> {
  try {
    await chrome.action.setBadgeText(tabId != null ? { tabId, text: '' } : { text: '' });
  } catch {
    // ignore
  }
}

/** Global unread-alert count shown when the active tab has no job. */
export async function setGlobalAlertBadge(count: number): Promise<void> {
  if (count <= 0) {
    await clearBadge();
    return;
  }
  await setBadge(undefined, String(count), COLORS.alert);
}
