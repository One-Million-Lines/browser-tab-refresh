import type { HistoryEvent } from '../shared/models';
import { RETENTION_MAX_TOTAL_LIMIT } from '../shared/constants';

/**
 * Pure history retention (spec 4.14). Given all events (chronological) and the
 * retention settings, returns the events to keep. Order of enforcement:
 *   1. Drop events older than maxAge.
 *   2. Enforce per-job cap (keep newest N per job).
 *   3. Enforce global total cap (keep newest N overall).
 */

export interface RetentionSettings {
  maxTotal: number;
  maxPerJob: number;
  maxAgeMs: number;
}

export function computeRetainedEvents(
  events: HistoryEvent[],
  settings: RetentionSettings,
  now: number = Date.now(),
): HistoryEvent[] {
  const maxTotal = Math.min(settings.maxTotal, RETENTION_MAX_TOTAL_LIMIT);
  const maxPerJob = settings.maxPerJob;
  const maxAge = settings.maxAgeMs;

  // 1. Age filter.
  let kept = maxAge > 0 ? events.filter((e) => now - e.at <= maxAge) : events.slice();

  // 2. Per-job cap: keep newest N per job (events without jobId are exempt).
  if (maxPerJob > 0) {
    const perJobCount = new Map<string, number>();
    const survive: boolean[] = new Array(kept.length).fill(true);
    for (let i = kept.length - 1; i >= 0; i--) {
      const jid = kept[i].jobId;
      if (!jid) continue;
      const c = (perJobCount.get(jid) ?? 0) + 1;
      perJobCount.set(jid, c);
      if (c > maxPerJob) survive[i] = false;
    }
    kept = kept.filter((_, i) => survive[i]);
  }

  // 3. Global cap: keep newest N.
  if (maxTotal > 0 && kept.length > maxTotal) {
    kept = kept.slice(kept.length - maxTotal);
  }

  return kept;
}
