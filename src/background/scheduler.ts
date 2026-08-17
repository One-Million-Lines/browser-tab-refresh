import {
  ALARM_PREFIX,
  HOUSEKEEPING_ALARM,
  HOUSEKEEPING_PERIOD_MINUTES,
} from '../shared/constants';

/**
 * Alarm scheduler (spec 6.5). One one-shot alarm per standard-mode job supports
 * random intervals and avoids the catch-up bursts a periodic alarm would cause.
 * Fast-mode jobs are driven by a content-script timer instead (see fast timer).
 */

export function alarmName(jobId: string): string {
  return ALARM_PREFIX + jobId;
}

export function jobIdFromAlarm(name: string): string | null {
  return name.startsWith(ALARM_PREFIX) ? name.slice(ALARM_PREFIX.length) : null;
}

/** Creates/replaces a one-shot alarm that fires after `delayMs`. */
export async function scheduleJobAlarm(jobId: string, delayMs: number): Promise<number> {
  const when = Date.now() + Math.max(0, delayMs);
  await chrome.alarms.create(alarmName(jobId), { when });
  return when;
}

export async function clearJobAlarm(jobId: string): Promise<void> {
  try {
    await chrome.alarms.clear(alarmName(jobId));
  } catch {
    // ignore
  }
}

/** Removes any extension alarms that no longer map to a live job id. */
export async function clearStaleAlarms(liveJobIds: Set<string>): Promise<void> {
  const all = await chrome.alarms.getAll();
  for (const a of all) {
    const jobId = jobIdFromAlarm(a.name);
    if (jobId && !liveJobIds.has(jobId)) {
      await chrome.alarms.clear(a.name);
    }
  }
}

export async function getJobAlarm(jobId: string): Promise<chrome.alarms.Alarm | undefined> {
  return chrome.alarms.get(alarmName(jobId));
}

export async function ensureHousekeepingAlarm(): Promise<void> {
  const existing = await chrome.alarms.get(HOUSEKEEPING_ALARM);
  if (!existing) {
    await chrome.alarms.create(HOUSEKEEPING_ALARM, {
      periodInMinutes: HOUSEKEEPING_PERIOD_MINUTES,
    });
  }
}
