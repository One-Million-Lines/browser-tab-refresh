import type { CreateJobInput } from '../shared/messages';
import type { RefreshJob } from '../shared/models';
import { BULK_CONCURRENCY } from '../shared/constants';
import { isSupportedUrl, safeParseUrl } from '../shared/url-rules';
import { createJob } from './job-controller';
import { t } from '../shared/i18n';

/**
 * Bulk targeting (spec 4.2, 7.7). Expands a target mode to a concrete tab list,
 * skips unsupported tabs, staggers reloads, and limits job-creation concurrency
 * so a burst never hammers the browser. Failures for one tab do not roll back
 * successful jobs.
 */

export interface BulkOutcome {
  created: RefreshJob[];
  skipped: { tabId: number; reason: string }[];
}

async function resolveTabs(input: CreateJobInput): Promise<chrome.tabs.Tab[]> {
  const target = input.target ?? 'current';
  switch (target) {
    case 'selected': {
      const ids = input.selectedTabIds ?? [];
      const tabs = await Promise.all(ids.map((id) => chrome.tabs.get(id).catch(() => undefined)));
      return tabs.filter((t): t is chrome.tabs.Tab => !!t);
    }
    case 'same_domain': {
      const origin = safeParseUrl(input.url)?.origin;
      const all = await chrome.tabs.query({});
      return all.filter((t) => safeParseUrl(t.url)?.origin === origin);
    }
    case 'window':
      return chrome.tabs.query({ windowId: input.windowId });
    case 'all':
      return chrome.tabs.query({});
    case 'current':
    default: {
      const t = await chrome.tabs.get(input.tabId).catch(() => undefined);
      return t ? [t] : [];
    }
  }
}

export async function createBulkJobs(input: CreateJobInput): Promise<BulkOutcome> {
  const tabs = await resolveTabs(input);
  const outcome: BulkOutcome = { created: [], skipped: [] };

  const eligible: chrome.tabs.Tab[] = [];
  for (const tab of tabs) {
    if (tab.id == null) continue;
    const support = isSupportedUrl(tab.url);
    if (!support.supported) {
      outcome.skipped.push({ tabId: tab.id, reason: support.reason ?? t('unsupportedPage') });
      continue;
    }
    eligible.push(tab);
  }

  const stagger = input.refresh?.bulkStaggerMs ?? 500;

  // Create jobs with a small concurrency limit; stagger by index.
  let index = 0;
  const queue = [...eligible];
  async function worker(): Promise<void> {
    while (queue.length) {
      const tab = queue.shift()!;
      const myIndex = index++;
      if (stagger > 0 && myIndex > 0) {
        await new Promise((r) => setTimeout(r, Math.min(myIndex, 10) * stagger));
      }
      try {
        const job = await createJob({
          ...input,
          target: 'current',
          tabId: tab.id!,
          windowId: tab.windowId,
          url: tab.url!,
          title: tab.title,
          favIconUrl: tab.favIconUrl,
        });
        outcome.created.push(job);
      } catch (e) {
        outcome.skipped.push({ tabId: tab.id!, reason: (e as Error).message });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(BULK_CONCURRENCY, eligible.length || 1) }, worker));

  return outcome;
}
