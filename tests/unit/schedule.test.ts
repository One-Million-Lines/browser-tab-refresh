import { describe, it, expect } from 'vitest';
import { computeDelayMs, validateSchedule, describeSchedule } from '@/shared/schedule';
import type { ScheduleConfig } from '@/shared/models';

const fixed = (over: Partial<ScheduleConfig> = {}): ScheduleConfig => ({
  mode: 'fixed',
  timerMode: 'standard',
  intervalMs: 60_000,
  activityPolicy: 'always',
  ...over,
});

describe('schedule math', () => {
  it('returns the fixed interval', () => {
    expect(computeDelayMs(fixed({ intervalMs: 45_000 }))).toBe(45_000);
  });

  it('computes random delays within [min,max] using the rng', () => {
    const sched = fixed({ mode: 'random', minIntervalMs: 30_000, maxIntervalMs: 60_000 });
    expect(computeDelayMs(sched, () => 0)).toBe(30_000);
    expect(computeDelayMs(sched, () => 0.5)).toBe(45_000);
    expect(computeDelayMs(sched, () => 0.9)).toBe(57_000);
    expect(computeDelayMs(sched, () => 0.999999)).toBeLessThanOrEqual(60_000);
  });

  it('clamps random when max <= min', () => {
    const sched = fixed({ mode: 'random', minIntervalMs: 40_000, maxIntervalMs: 40_000 });
    expect(computeDelayMs(sched, () => 0.9)).toBe(40_000);
  });

  it('rejects standard intervals below 30s', () => {
    expect(validateSchedule(fixed({ intervalMs: 10_000 })).ok).toBe(false);
  });

  it('accepts fast intervals 5-29s only in fast mode', () => {
    expect(validateSchedule(fixed({ timerMode: 'fast_best_effort', intervalMs: 10_000 })).ok).toBe(true);
    expect(validateSchedule(fixed({ timerMode: 'fast_best_effort', intervalMs: 40_000 })).ok).toBe(false);
  });

  it('rejects random ranges with max < min', () => {
    const sched = fixed({ mode: 'random', minIntervalMs: 60_000, maxIntervalMs: 30_000 });
    expect(validateSchedule(sched).ok).toBe(false);
  });

  it('describes intervals for humans', () => {
    expect(describeSchedule(fixed({ intervalMs: 60_000 }))).toContain('minute');
  });
});
