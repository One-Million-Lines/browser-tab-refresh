import type { HistoryEvent, RefreshJob } from '../shared/models';
import { NOTIFICATION_PREFIX } from '../shared/constants';
import { t } from '../shared/i18n';

/**
 * Local desktop notifications for detected changes (spec 4.10). Repeated alerts
 * for the same monitor are collapsed while one is still on screen. Click and
 * button actions are delegated to handlers wired by the service worker, which
 * avoids a dependency cycle with the job controller.
 */

interface NotificationMeta {
  jobId: string;
  tabId: number;
  url?: string;
  monitorId?: string;
}

const active = new Map<string, NotificationMeta>();
const displayedMonitors = new Set<string>();

export interface NotificationHandlers {
  onOpenPage: (meta: NotificationMeta) => void;
  onStopMonitor: (meta: NotificationMeta) => void;
  onFocusHighlight: (meta: NotificationMeta) => void;
}

let handlers: NotificationHandlers | undefined;

export function configureNotificationHandlers(h: NotificationHandlers): void {
  handlers = h;
}

function iconUrl(): string {
  return chrome.runtime.getURL('icons/icon-128.png');
}

function shortValue(v: string | undefined, max = 80): string {
  if (!v) return '';
  const t = v.replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

/** Shows a change notification, deduplicating per monitor while displayed. */
export async function showMatchNotification(
  job: RefreshJob,
  event: HistoryEvent,
): Promise<void> {
  const monitorKey = `${job.id}:${event.monitorId ?? ''}`;
  if (displayedMonitors.has(monitorKey)) return; // collapse duplicates

  const id = NOTIFICATION_PREFIX + crypto.randomUUID();
  const domain = (() => {
    try {
      return new URL(job.currentUrl ?? job.createdUrl).hostname;
    } catch {
      return '';
    }
  })();

  const parts: string[] = [];
  if (event.oldValue !== undefined || event.newValue !== undefined) {
    parts.push(`${shortValue(event.oldValue) || '—'} → ${shortValue(event.newValue) || '—'}`);
  } else if (event.message) {
    parts.push(event.message);
  }
  parts.push(new Date(event.at).toLocaleTimeString());

  active.set(id, { jobId: job.id, tabId: job.tabId, url: job.currentUrl, monitorId: event.monitorId });
  displayedMonitors.add(monitorKey);

  try {
    await chrome.notifications.create(id, {
      type: 'basic',
      iconUrl: iconUrl(),
      title: t('notificationMatchTitle', [job.name || t('extShortName'), domain]),
      message: parts.join('\n'),
      contextMessage: job.pageTitle ? shortValue(job.pageTitle, 60) : undefined,
      buttons: [{ title: t('notificationOpenPage') }, { title: t('notificationStopMonitor') }],
      requireInteraction: false,
      silent: true,
    });
  } catch {
    displayedMonitors.delete(monitorKey);
  }
}

export function registerNotificationListeners(): void {
  chrome.notifications.onClicked.addListener((id) => {
    const meta = active.get(id);
    if (!meta) return;
    handlers?.onFocusHighlight(meta);
    chrome.notifications.clear(id);
  });

  chrome.notifications.onButtonClicked.addListener((id, buttonIndex) => {
    const meta = active.get(id);
    if (!meta) return;
    if (buttonIndex === 0) handlers?.onOpenPage(meta);
    else handlers?.onStopMonitor(meta);
    chrome.notifications.clear(id);
  });

  chrome.notifications.onClosed.addListener((id) => {
    const meta = active.get(id);
    if (meta) displayedMonitors.delete(`${meta.jobId}:${meta.monitorId ?? ''}`);
    active.delete(id);
  });
}

/** Clears the collapse latch when a condition clears so the next alert shows. */
export function clearNotificationLatch(jobId: string, monitorId?: string): void {
  displayedMonitors.delete(`${jobId}:${monitorId ?? ''}`);
}
