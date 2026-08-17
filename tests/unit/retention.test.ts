import { describe, it, expect } from 'vitest';
import { computeRetainedEvents } from '@/storage/retention';
import type { HistoryEvent } from '@/shared/models';

const now = 1_000_000_000_000;
const ev = (i: number, over: Partial<HistoryEvent> = {}): HistoryEvent => ({
  id: `e${i}`,
  type: 'change_detected',
  jobId: 'j1',
  at: now - i * 1000,
  ...over,
});

describe('retention', () => {
  it('keeps newest N under the global cap', () => {
    const events = Array.from({ length: 10 }, (_, i) => ev(9 - i)); // chronological
    const kept = computeRetainedEvents(events, { maxTotal: 3, maxPerJob: 100, maxAgeMs: 0 }, now);
    expect(kept.length).toBe(3);
    // Newest survive.
    expect(kept.map((e) => e.id)).toContain('e0');
  });

  it('enforces per-job cap independently', () => {
    const events = [
      ev(5, { id: 'a1', jobId: 'A' }),
      ev(4, { id: 'a2', jobId: 'A' }),
      ev(3, { id: 'a3', jobId: 'A' }),
      ev(2, { id: 'b1', jobId: 'B' }),
    ].reverse();
    const kept = computeRetainedEvents(events, { maxTotal: 100, maxPerJob: 2, maxAgeMs: 0 }, now);
    const aCount = kept.filter((e) => e.jobId === 'A').length;
    expect(aCount).toBe(2);
    expect(kept.some((e) => e.jobId === 'B')).toBe(true);
  });

  it('drops events older than maxAge', () => {
    const events = [ev(0, { id: 'fresh', at: now }), ev(0, { id: 'old', at: now - 40 * 86400000 })];
    const kept = computeRetainedEvents(events, { maxTotal: 100, maxPerJob: 100, maxAgeMs: 30 * 86400000 }, now);
    expect(kept.map((e) => e.id)).toEqual(['fresh']);
  });
});
