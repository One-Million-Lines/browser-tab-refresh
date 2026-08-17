import { notifyLoadComplete, notifyLoadError } from './navigation';
import { handleTabRemoved } from './job-controller';
import { listJobs, mutateJob } from '../storage/repositories';

/**
 * Tab and navigation event wiring (spec 6.7). Completion events are forwarded to
 * the navigation correlator, which matches them to the waiting refresh cycle.
 * Out-of-date events are naturally ignored because only one waiter exists per
 * tab at a time.
 */

export function registerTabEvents(): void {
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === 'complete') {
      notifyLoadComplete(tabId, tab.url);
    }
    // Keep job metadata fresh for the UI without waking cycles.
    if (changeInfo.url || changeInfo.title || changeInfo.status === 'complete') {
      void syncJobTabMeta(tabId, tab);
    }
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    void handleTabRemoved(tabId);
  });

  chrome.tabs.onReplaced.addListener((addedTabId, removedTabId) => {
    void handleTabRemoved(removedTabId);
    void addedTabId;
  });

  if (chrome.webNavigation?.onErrorOccurred) {
    chrome.webNavigation.onErrorOccurred.addListener((details) => {
      if (details.frameId === 0) {
        notifyLoadError(details.tabId, details.error);
      }
    });
  }
}

async function syncJobTabMeta(tabId: number, tab: chrome.tabs.Tab): Promise<void> {
  const jobs = await listJobs();
  const owning = jobs.find((j) => j.tabId === tabId);
  if (!owning) return;
  await mutateJob(owning.id, (j) => {
    if (tab.url) j.currentUrl = tab.url;
    if (tab.title) j.pageTitle = tab.title;
    if (tab.favIconUrl) j.favIconUrl = tab.favIconUrl;
  });
}
