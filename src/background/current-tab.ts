import type { CurrentTabState } from '../shared/models';
import { listJobs } from '../storage/repositories';
import { computeDelayMs } from '../shared/schedule';
import { isSupportedUrl } from '../shared/url-rules';
import { hasHostPermission } from './permissions';

/** Builds the compact state the popup renders for the active tab. */
export async function buildCurrentTabState(): Promise<CurrentTabState | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id == null) return null;

  const support = isSupportedUrl(tab.url);
  const jobs = await listJobs();
  const job = jobs.find((j) => j.tabId === tab.id && j.status !== 'stopped' && j.status !== 'orphaned');
  const hasPerm = await hasHostPermission(tab.url);

  let approxNextRunInMs: number | undefined;
  if (job?.runtime.scheduledAt) {
    approxNextRunInMs = Math.max(0, job.runtime.scheduledAt - Date.now());
  } else if (job) {
    approxNextRunInMs = computeDelayMs(job.schedule);
  }

  return {
    tabId: tab.id,
    windowId: tab.windowId,
    url: tab.url,
    title: tab.title,
    favIconUrl: tab.favIconUrl,
    supported: support.supported,
    unsupportedReason: support.reason,
    hasHostPermission: hasPerm,
    job,
    approxNextRunInMs,
  };
}
