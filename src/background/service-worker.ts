import { registerMessaging } from './messaging';
import { registerTabEvents } from './tab-events';
import { createContextMenus, registerContextMenuHandler } from './context-menus';
import {
  configureNotificationHandlers,
  registerNotificationListeners,
} from './notifications';
import { registerPermissionListeners } from './permissions';
import { runHousekeeping, runStartupRecovery } from './recovery';
import {
  controlJob,
  createJob,
  runCycle,
} from './job-controller';
import { jobIdFromAlarm } from './scheduler';
import { highlightInTab, startPickerInTab } from './inject';
import { getJob, listJobs } from '../storage/repositories';
import { HOUSEKEEPING_ALARM } from '../shared/constants';
import { isSupportedUrl } from '../shared/url-rules';

/**
 * Service worker entry (spec 6.3). Owns durable job lifecycle and scheduling.
 * All runtime state is reconstructed from storage on wake — nothing depends on
 * a live popup or a global variable surviving suspension.
 */

registerMessaging();
registerTabEvents();
registerContextMenuHandler();
registerNotificationListeners();
registerPermissionListeners();

configureNotificationHandlers({
  onOpenPage: (meta) => {
    void focusTab(meta.tabId);
  },
  onStopMonitor: (meta) => {
    void controlJob(meta.jobId, 'stop');
  },
  onFocusHighlight: async (meta) => {
    await focusTab(meta.tabId);
    const job = await getJob(meta.jobId);
    if (job?.monitor?.target.descriptor) {
      await highlightInTab(meta.tabId, job.monitor.target.descriptor);
    }
    await recordNotificationClick(meta.jobId);
  },
});

chrome.runtime.onInstalled.addListener(() => {
  void createContextMenus();
  void runStartupRecovery();
});

chrome.runtime.onStartup.addListener(() => {
  void createContextMenus();
  void runStartupRecovery();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === HOUSEKEEPING_ALARM) {
    void runHousekeeping();
    return;
  }
  const jobId = jobIdFromAlarm(alarm.name);
  if (jobId) void runCycle(jobId);
});

chrome.commands?.onCommand.addListener((command) => {
  void handleCommand(command);
});

/* -------------------------------- helpers ------------------------------- */

async function focusTab(tabId: number): Promise<void> {
  try {
    const tab = await chrome.tabs.get(tabId);
    await chrome.tabs.update(tabId, { active: true });
    if (tab.windowId != null) await chrome.windows.update(tab.windowId, { focused: true });
  } catch {
    // tab gone
  }
}

async function recordNotificationClick(jobId: string): Promise<void> {
  const { recordEvent } = await import('./history');
  const job = await getJob(jobId);
  await recordEvent({ type: 'notification_clicked', job });
}

async function handleCommand(command: string): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id == null) return;

  if (command === 'pick-element') {
    if (isSupportedUrl(tab.url).supported) await startPickerInTab(tab.id);
    return;
  }

  const job = (await listJobs()).find((j) => j.tabId === tab.id && j.status !== 'stopped');

  switch (command) {
    case 'toggle-current':
      if (job) {
        await controlJob(job.id, job.status === 'paused' ? 'resume' : 'pause');
      } else if (tab.url && isSupportedUrl(tab.url).supported) {
        await createJob({
          tabId: tab.id,
          windowId: tab.windowId,
          url: tab.url,
          title: tab.title,
          favIconUrl: tab.favIconUrl,
          schedule: { mode: 'fixed', timerMode: 'standard', intervalMs: 60_000, activityPolicy: 'always' },
        });
      }
      break;
    case 'stop-current':
      if (job) await controlJob(job.id, 'stop');
      break;
    case 'refresh-now':
      if (job) await controlJob(job.id, 'refresh_now');
      break;
    default:
      break;
  }
}

// Recovery runs on browser start and install (above). Alarms persist across
// service-worker suspension, so no full recovery is needed on every wake — each
// handler reconstructs the job it needs from storage.
