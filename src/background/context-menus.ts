import { createJob, controlJob } from './job-controller';
import { startPickerInTab } from './inject';
import { listJobs } from '../storage/repositories';
import { isSupportedUrl } from '../shared/url-rules';
import type { ScheduleConfig } from '../shared/models';

/**
 * Context-menu commands (spec 5.4). Only contextually valid commands are shown;
 * pause/resume/stop appear once a job exists for the tab.
 */

const MENU = {
  refresh30: 'arp-refresh-30s',
  refresh1m: 'arp-refresh-1m',
  refresh5m: 'arp-refresh-5m',
  monitor: 'arp-monitor',
  pauseResume: 'arp-pause-resume',
  stop: 'arp-stop',
  dashboard: 'arp-dashboard',
};

function quickSchedule(intervalMs: number): ScheduleConfig {
  return {
    mode: 'fixed',
    timerMode: 'standard',
    intervalMs,
    activityPolicy: 'always',
  };
}

export async function createContextMenus(): Promise<void> {
  await chrome.contextMenus.removeAll();
  const parent = chrome.contextMenus.create({
    id: 'arp-root',
    title: 'AutoRefreshPage',
    contexts: ['page', 'action'],
  });
  chrome.contextMenus.create({
    id: MENU.refresh30,
    parentId: parent,
    title: 'Refresh this tab every 30 seconds',
    contexts: ['page', 'action'],
  });
  chrome.contextMenus.create({
    id: MENU.refresh1m,
    parentId: parent,
    title: 'Refresh this tab every 1 minute',
    contexts: ['page', 'action'],
  });
  chrome.contextMenus.create({
    id: MENU.refresh5m,
    parentId: parent,
    title: 'Refresh this tab every 5 minutes',
    contexts: ['page', 'action'],
  });
  chrome.contextMenus.create({
    id: 'arp-sep-1',
    parentId: parent,
    type: 'separator',
    contexts: ['page', 'action'],
  });
  chrome.contextMenus.create({
    id: MENU.monitor,
    parentId: parent,
    title: 'Monitor part of this page…',
    contexts: ['page', 'action'],
  });
  chrome.contextMenus.create({
    id: MENU.pauseResume,
    parentId: parent,
    title: 'Pause / resume this tab',
    contexts: ['page', 'action'],
  });
  chrome.contextMenus.create({
    id: MENU.stop,
    parentId: parent,
    title: 'Stop refreshing this tab',
    contexts: ['page', 'action'],
  });
  chrome.contextMenus.create({
    id: 'arp-sep-2',
    parentId: parent,
    type: 'separator',
    contexts: ['page', 'action'],
  });
  chrome.contextMenus.create({
    id: MENU.dashboard,
    parentId: parent,
    title: 'Open AutoRefreshPage dashboard',
    contexts: ['page', 'action'],
  });
}

export function registerContextMenuHandler(): void {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    void handleClick(info, tab);
  });
}

async function handleClick(
  info: chrome.contextMenus.OnClickData,
  tab?: chrome.tabs.Tab,
): Promise<void> {
  if (info.menuItemId === MENU.dashboard) {
    await chrome.runtime.openOptionsPage();
    return;
  }
  if (!tab || tab.id == null) return;

  const supported = isSupportedUrl(tab.url);
  const existing = (await listJobs()).find((j) => j.tabId === tab.id);

  switch (info.menuItemId) {
    case MENU.refresh30:
    case MENU.refresh1m:
    case MENU.refresh5m: {
      if (!supported.supported || !tab.url) return;
      const ms =
        info.menuItemId === MENU.refresh30 ? 30_000 : info.menuItemId === MENU.refresh1m ? 60_000 : 300_000;
      await createJob({
        tabId: tab.id,
        windowId: tab.windowId,
        url: tab.url,
        title: tab.title,
        favIconUrl: tab.favIconUrl,
        schedule: quickSchedule(ms),
      });
      break;
    }
    case MENU.monitor: {
      if (!supported.supported) return;
      await startPickerInTab(tab.id);
      break;
    }
    case MENU.pauseResume: {
      if (!existing) return;
      await controlJob(existing.id, existing.status === 'paused' ? 'resume' : 'pause');
      break;
    }
    case MENU.stop: {
      if (!existing) return;
      await controlJob(existing.id, 'stop');
      break;
    }
    default:
      break;
  }
}
