import type { ScheduleConfig } from './models';
import {
  ABSOLUTE_MIN_INTERVAL_MS,
  FAST_MAX_INTERVAL_MS,
  FAST_MIN_INTERVAL_MS,
  STANDARD_MIN_INTERVAL_MS,
} from './constants';

/**
 * Pure scheduling math (spec 6.5). Kept free of chrome APIs so it can be unit
 * tested directly. The background scheduler wires these into chrome.alarms and
 * the fast-mode content timer.
 */

export type Rng = () => number;

/** Cryptographically-seeded uniform [0,1). */
export const cryptoRng: Rng = () => {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 2 ** 32;
};

/** Computes the next delay (ms) for a schedule. Random uses a uniform draw. */
export function computeDelayMs(schedule: ScheduleConfig, rng: Rng = cryptoRng): number {
  if (schedule.mode === 'random') {
    const min = schedule.minIntervalMs ?? FAST_MIN_INTERVAL_MS;
    const max = schedule.maxIntervalMs ?? min;
    if (max <= min) return min;
    return Math.round(min + rng() * (max - min));
  }
  return schedule.intervalMs ?? STANDARD_MIN_INTERVAL_MS;
}

export interface ScheduleValidation {
  ok: boolean;
  error?: string;
  /** Best-effort warning (e.g., below 30s in standard mode). */
  warning?: string;
}

export function validateSchedule(schedule: ScheduleConfig): ScheduleValidation {
  const isFast = schedule.timerMode === 'fast_best_effort';
  const floor = isFast ? FAST_MIN_INTERVAL_MS : STANDARD_MIN_INTERVAL_MS;

  if (schedule.mode === 'fixed') {
    const v = schedule.intervalMs;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < ABSOLUTE_MIN_INTERVAL_MS) {
      return { ok: false, error: 'Enter a valid interval.' };
    }
    if (isFast && v > FAST_MAX_INTERVAL_MS) {
      return { ok: false, error: 'Fast mode supports 5–29 seconds. Use standard mode for longer.' };
    }
    if (!isFast && v < STANDARD_MIN_INTERVAL_MS) {
      return {
        ok: false,
        error:
          'Chrome may delay background timers below 30 seconds. Use Fast mode as best effort, or choose 30 seconds or more.',
      };
    }
    if (v < floor) return { ok: false, error: 'Interval is too short.' };
    return { ok: true };
  }

  // random
  const min = schedule.minIntervalMs;
  const max = schedule.maxIntervalMs;
  if (
    typeof min !== 'number' ||
    typeof max !== 'number' ||
    !Number.isFinite(min) ||
    !Number.isFinite(max)
  ) {
    return { ok: false, error: 'Enter both a minimum and maximum.' };
  }
  if (max < min) return { ok: false, error: 'Maximum must be at least the minimum.' };
  if (isFast && (min < FAST_MIN_INTERVAL_MS || max > FAST_MAX_INTERVAL_MS)) {
    return { ok: false, error: 'Fast mode supports 5–29 seconds.' };
  }
  if (!isFast && min < STANDARD_MIN_INTERVAL_MS) {
    return {
      ok: false,
      error:
        'Chrome may delay background timers below 30 seconds. Use Fast mode, or choose 30 seconds or more.',
    };
  }
  return { ok: true };
}

/** Human-readable interval label, e.g. "2–4 minutes" or "30 seconds". */
export function describeSchedule(schedule: ScheduleConfig): string {
  const fmt = (ms: number) => {
    if (ms % 3_600_000 === 0) return `${ms / 3_600_000} hour${ms === 3_600_000 ? '' : 's'}`;
    if (ms % 60_000 === 0) return `${ms / 60_000} minute${ms === 60_000 ? '' : 's'}`;
    return `${Math.round(ms / 1000)} seconds`;
  };
  if (schedule.mode === 'random') {
    const min = schedule.minIntervalMs ?? 0;
    const max = schedule.maxIntervalMs ?? min;
    const unitMax = fmt(max);
    // Collapse shared unit: "2–4 minutes".
    const minVal = min % 60_000 === 0 ? String(min / 60_000) : `${Math.round(min / 1000)}s`;
    return `${minVal}–${unitMax}`.replace('s–', '–');
  }
  return `every ${fmt(schedule.intervalMs ?? STANDARD_MIN_INTERVAL_MS)}`;
}

export function isFastSchedule(schedule: ScheduleConfig): boolean {
  return schedule.timerMode === 'fast_best_effort';
}
