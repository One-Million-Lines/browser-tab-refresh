import type {
  CurrentTabState,
  HistoryEvent,
  MonitorConfig,
  RefreshJob,
  Settings,
} from '../shared/models';
import type { CreateJobInput, ExtractionResult, JobControlAction, JobPatch } from '../shared/messages';
import { sendMessage } from '../shared/messages';
import { originPattern } from '../shared/url-rules';

/** Typed convenience client used by the popup and dashboard. */

export async function getCurrentTabState(): Promise<CurrentTabState | null> {
  const res = (await sendMessage({ type: 'GET_CURRENT_TAB_STATE' })) as any;
  return res.ok ? (res.state as CurrentTabState) : null;
}

export async function getAllJobs(): Promise<RefreshJob[]> {
  const res = (await sendMessage({ type: 'GET_ALL_JOBS' })) as any;
  return res.ok ? (res.jobs as RefreshJob[]) : [];
}

export async function getSettings(): Promise<Settings | null> {
  const res = (await sendMessage({ type: 'GET_SETTINGS' })) as any;
  return res.ok ? (res.settings as Settings) : null;
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings | null> {
  const res = (await sendMessage({ type: 'UPDATE_SETTINGS', patch })) as any;
  return res.ok ? (res.settings as Settings) : null;
}

export async function getHistory(jobId?: string, limit?: number): Promise<HistoryEvent[]> {
  const res = (await sendMessage({ type: 'GET_HISTORY', jobId, limit })) as any;
  return res.ok ? (res.events as HistoryEvent[]) : [];
}

export async function clearHistory(jobId?: string): Promise<void> {
  await sendMessage({ type: 'CLEAR_HISTORY', jobId });
}

export async function createJob(payload: CreateJobInput): Promise<any> {
  return sendMessage({ type: 'CREATE_JOB', payload });
}

export async function controlJob(
  jobId: string,
  action: JobControlAction,
  snoozeMs?: number,
): Promise<void> {
  await sendMessage({ type: 'CONTROL_JOB', jobId, action, snoozeMs });
}

export async function updateJob(jobId: string, patch: JobPatch): Promise<void> {
  await sendMessage({ type: 'UPDATE_JOB', jobId, patch });
}

export async function deleteJob(jobId: string): Promise<void> {
  await sendMessage({ type: 'DELETE_JOB', jobId });
}

export async function startPicker(tabId: number): Promise<boolean> {
  const res = (await sendMessage({ type: 'START_PICKER', tabId })) as any;
  return !!res.ok;
}

export async function previewExtraction(
  tabId: number,
  monitor: MonitorConfig,
): Promise<ExtractionResult & { ok: boolean }> {
  return (await sendMessage({ type: 'PREVIEW_EXTRACTION', tabId, monitor })) as any;
}

export async function exportData(
  scope: 'config' | 'history' | 'all' | 'history_csv',
): Promise<{ ok: boolean; filename?: string; mime?: string; content?: string }> {
  return (await sendMessage({ type: 'EXPORT_DATA', scope })) as any;
}

export async function importData(json: string): Promise<any> {
  return sendMessage({ type: 'IMPORT_DATA', json });
}

export async function openDashboard(section?: string): Promise<void> {
  await sendMessage({ type: 'OPEN_DASHBOARD', section });
}

export async function getProfiles(): Promise<import('../shared/models').RefreshProfile[]> {
  const res = (await sendMessage({ type: 'GET_PROFILES' })) as any;
  return res.ok ? res.profiles : [];
}

export async function saveProfile(name: string, fromJobId?: string): Promise<void> {
  await sendMessage({ type: 'SAVE_PROFILE', name, fromJobId });
}

export async function deleteProfile(profileId: string): Promise<void> {
  await sendMessage({ type: 'DELETE_PROFILE', profileId });
}

export async function applyProfile(profileId: string): Promise<any> {
  return sendMessage({ type: 'APPLY_PROFILE', profileId });
}

/** Requests host access for a URL's origin. Must run in a user gesture. */
export async function requestHostPermission(url: string): Promise<boolean> {
  const pattern = originPattern(url);
  if (!pattern) return false;
  try {
    return await chrome.permissions.request({ origins: [pattern] });
  } catch {
    return false;
  }
}

/** Triggers a local file download from an export payload (no upload). */
export function downloadBlob(filename: string, mime: string, content: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
