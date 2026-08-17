import type { HistoryEvent, HistoryEventType, RefreshJob } from '../shared/models';
import { HISTORY_VALUE_CAP_BYTES } from '../shared/constants';
import { appendHistory, getSettings } from '../storage/repositories';
import { redactUrl } from '../shared/url-rules';

/**
 * Central history recorder. Applies the privacy URL-redaction setting and caps
 * stored values so a single event can never blow the storage budget.
 */

function capValue(v: string | undefined): string | undefined {
  if (v === undefined) return undefined;
  return v.length > HISTORY_VALUE_CAP_BYTES ? v.slice(0, HISTORY_VALUE_CAP_BYTES) : v;
}

export interface RecordInput {
  type: HistoryEventType;
  job?: RefreshJob;
  jobId?: string;
  monitorId?: string;
  url?: string;
  pageTitle?: string;
  oldValue?: string;
  newValue?: string;
  oldNumber?: number;
  newNumber?: number;
  diffSummary?: string;
  conditionResult?: boolean;
  message?: string;
  actionResults?: string[];
}

export async function recordEvent(input: RecordInput): Promise<HistoryEvent> {
  const settings = await getSettings();
  const redact = settings.privacy.redactQueryAndFragment;
  const rawUrl = input.url ?? input.job?.currentUrl ?? input.job?.createdUrl;
  const url = rawUrl ? (redact ? redactUrl(rawUrl) : rawUrl) : undefined;

  const event: HistoryEvent = {
    id: crypto.randomUUID(),
    type: input.type,
    jobId: input.jobId ?? input.job?.id,
    monitorId: input.monitorId ?? input.job?.monitor?.id,
    at: Date.now(),
    url,
    pageTitle: input.pageTitle ?? input.job?.pageTitle,
    oldValue: capValue(input.oldValue),
    newValue: capValue(input.newValue),
    oldNumber: input.oldNumber,
    newNumber: input.newNumber,
    diffSummary: input.diffSummary,
    conditionResult: input.conditionResult,
    message: input.message,
    actionResults: input.actionResults,
  };
  await appendHistory(event);
  return event;
}
