import type { RefreshJob, RefreshProfile } from '../shared/models';
import { SCHEMA_VERSION } from '../shared/constants';
import {
  getJob,
  getProfile,
  getSettings,
  listJobs,
  putProfile,
} from '../storage/repositories';
import { defaultActions, defaultInteraction, defaultRefresh, defaultSchedule } from '../shared/defaults';
import { isSupportedUrl } from '../shared/url-rules';
import { createJob } from './job-controller';
import { t } from '../shared/i18n';

/** Profile helpers (spec 4.13): save a job's config as a reusable profile and
 * apply a profile to the active tab. */

export async function saveProfileFromJob(name: string, jobId?: string): Promise<RefreshProfile> {
  const settings = await getSettings();
  const now = Date.now();
  let source: RefreshJob | undefined;
  if (jobId) source = await getJob(jobId);
  if (!source) {
    const jobs = await listJobs();
    source = jobs[0];
  }

  const profile: RefreshProfile = {
    schemaVersion: SCHEMA_VERSION,
    id: crypto.randomUUID(),
    name: name.trim() || t('defaultProfileName'),
    schedule: source?.schedule ?? defaultSchedule(settings),
    refresh: source?.refresh ?? defaultRefresh(settings),
    interaction: source?.interaction ?? defaultInteraction(settings),
    actions: source?.actions ?? defaultActions(settings),
    monitorTemplate: source?.monitor
      ? {
          extraction: source.monitor.extraction,
          normalization: source.monitor.normalization,
          conditions: source.monitor.conditions,
          conditionMode: source.monitor.conditionMode,
          baselineMode: source.monitor.baselineMode,
          stableChecksRequired: source.monitor.stableChecksRequired,
          cooldownMs: source.monitor.cooldownMs,
        }
      : undefined,
    createdAt: now,
    updatedAt: now,
  };
  await putProfile(profile);
  return profile;
}

export async function applyProfileToActiveTab(profileId: string): Promise<RefreshJob | undefined> {
  const profile = await getProfile(profileId);
  if (!profile) return undefined;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id == null || !tab.url || !isSupportedUrl(tab.url).supported) return undefined;

  return createJob({
    tabId: tab.id,
    windowId: tab.windowId,
    url: tab.url,
    title: tab.title,
    favIconUrl: tab.favIconUrl,
    name: profile.name,
    schedule: profile.schedule,
    refresh: profile.refresh,
    interaction: profile.interaction,
    actions: profile.actions,
    target: 'current',
  });
}
