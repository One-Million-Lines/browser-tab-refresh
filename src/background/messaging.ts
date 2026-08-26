import type { ExtensionMessage, MessageResponse } from '../shared/messages';
import { isExtensionMessage } from '../shared/messages';
import {
  clearHistory,
  deleteJob,
  getHistory,
  getJob,
  getSettings,
  listJobs,
  mutateJob,
  updateSettings,
} from '../storage/repositories';
import {
  configureContentWatchers,
  controlJob,
  createJob,
  handleFastTimerDue,
  handleLiveChange,
  snoozeJob,
} from './job-controller';
import { createBulkJobs } from './bulk';
import { buildCurrentTabState } from './current-tab';
import { buildExport, applyImport } from './exporter';
import { startPickerInTab, highlightInTab, extractFromTab } from './inject';
import { sanitizeJobPatch } from './patch';
import { t } from '../shared/i18n';

/**
 * Central message router. Every inbound message is structurally validated, and
 * content-originated messages are additionally checked against the sender tab
 * and the job's generation token before they can affect state (spec 6.8).
 */

export function registerMessaging(): void {
  chrome.runtime.onMessage.addListener((raw, sender, sendResponse) => {
    if (!isExtensionMessage(raw)) {
      sendResponse({ ok: false, error: t('messageErrorInvalid') });
      return false;
    }
    handle(raw, sender)
      .then((res) => sendResponse(res))
      .catch((e) => sendResponse({ ok: false, error: (e as Error).message }));
    return true; // async
  });
}

async function handle(
  msg: ExtensionMessage,
  sender: chrome.runtime.MessageSender,
): Promise<MessageResponse> {
  switch (msg.type) {
    case 'GET_CURRENT_TAB_STATE': {
      const state = await buildCurrentTabState();
      if (!state) return { ok: false, error: t('messageErrorNoActiveTab') };
      return { ok: true, state };
    }

    case 'GET_ALL_JOBS':
      return { ok: true, jobs: await listJobs() };

    case 'GET_SETTINGS':
      return { ok: true, settings: await getSettings() } as MessageResponse;

    case 'UPDATE_SETTINGS':
      return { ok: true, settings: await updateSettings(msg.patch) } as MessageResponse;

    case 'GET_HISTORY':
      return { ok: true, events: await getHistory(msg.jobId, msg.limit ?? 500) };

    case 'CLEAR_HISTORY':
      await clearHistory(msg.jobId);
      return { ok: true };

    case 'CREATE_JOB': {
      const target = msg.payload.target ?? 'current';
      if (target === 'current') {
        const job = await createJob(msg.payload);
        return { ok: true, job } as MessageResponse;
      }
      const outcome = await createBulkJobs(msg.payload);
      return { ok: true, created: outcome.created.length, skipped: outcome.skipped } as MessageResponse;
    }

    case 'UPDATE_JOB': {
      const patch = sanitizeJobPatch(msg.patch);
      const job = await mutateJob(msg.jobId, (j) => {
        Object.assign(j, patch);
        j.generation += 1;
      });
      if (!job) return { ok: false, error: t('messageErrorJobNotFound') };
      // Reconfigure content watchers and reschedule.
      await configureContentWatchers(job);
      await controlJob(msg.jobId, 'resume');
      return { ok: true, job } as MessageResponse;
    }

    case 'CONTROL_JOB': {
      if (msg.action === 'refresh_now' && msg.snoozeMs) {
        await snoozeJob(msg.jobId, msg.snoozeMs);
        return { ok: true };
      }
      const job = await controlJob(msg.jobId, msg.action);
      return { ok: true, job } as MessageResponse;
    }

    case 'DELETE_JOB':
      await controlJob(msg.jobId, 'stop');
      await deleteJob(msg.jobId);
      return { ok: true };

    case 'START_PICKER': {
      const ok = await startPickerInTab(msg.tabId);
      return ok ? { ok: true } : { ok: false, error: t('messageErrorPickerStart') };
    }

    case 'CANCEL_PICKER':
      await chrome.tabs.sendMessage(msg.tabId, { type: 'CANCEL_PICKER', tabId: msg.tabId }).catch(() => {});
      return { ok: true };

    case 'PICKER_RESULT': {
      // From content script: verify sender tab.
      if (sender.tab?.id !== msg.payload.tabId) return { ok: false, error: t('messageErrorSenderMismatch') };
      await storePendingPicker({
        ...msg.payload,
        url: sender.tab.url,
        title: sender.tab.title,
        favIconUrl: sender.tab.favIconUrl,
        windowId: sender.tab.windowId,
      });
      await chrome.runtime.openOptionsPage();
      return { ok: true };
    }

    case 'PICKER_CANCELLED':
      return { ok: true };

    case 'HIGHLIGHT_ELEMENT':
      await highlightInTab(msg.tabId, msg.descriptor);
      return { ok: true };

    case 'PREVIEW_EXTRACTION': {
      const res = await extractFromTab(msg.tabId, 'preview', 0, msg.monitor);
      return {
        ok: res.ok,
        value: res.value,
        error: res.error,
        matchCount: res.matchCount,
      } as MessageResponse;
    }

    case 'FAST_TIMER_DUE': {
      const job = await getJob(msg.jobId);
      if (!job || sender.tab?.id !== job.tabId) return { ok: false, error: t('messageErrorSenderMismatch') };
      await handleFastTimerDue(msg.jobId, msg.generation);
      return { ok: true };
    }

    case 'LIVE_CHANGE': {
      const job = await getJob(msg.payload.jobId);
      if (!job || sender.tab?.id !== job.tabId) return { ok: false, error: t('messageErrorSenderMismatch') };
      if (msg.payload.value) await handleLiveChange(msg.payload.jobId, msg.payload.value);
      return { ok: true };
    }

    case 'EXPORT_DATA': {
      const payload = await buildExport(msg.scope);
      return { ok: true, ...payload } as MessageResponse;
    }

    case 'IMPORT_DATA': {
      const summary = await applyImport(msg.json);
      return { ...summary, ok: summary.ok } as MessageResponse;
    }

    case 'GET_PROFILES': {
      const { listProfiles } = await import('../storage/repositories');
      return { ok: true, profiles: await listProfiles() } as MessageResponse;
    }

    case 'SAVE_PROFILE': {
      const { saveProfileFromJob } = await import('./profiles');
      const profile = await saveProfileFromJob(msg.name, msg.fromJobId);
      return { ok: true, profile } as MessageResponse;
    }

    case 'DELETE_PROFILE': {
      const { deleteProfile } = await import('../storage/repositories');
      await deleteProfile(msg.profileId);
      return { ok: true };
    }

    case 'APPLY_PROFILE': {
      const { applyProfileToActiveTab } = await import('./profiles');
      const job = await applyProfileToActiveTab(msg.profileId);
      return job ? ({ ok: true, job } as MessageResponse) : { ok: false, error: t('messageErrorApplyProfile') };
    }

    case 'OPEN_DASHBOARD':
      await chrome.runtime.openOptionsPage();
      return { ok: true };

    case 'REQUEST_HOST_PERMISSION':
      // Requests must come from a user gesture in the popup/dashboard.
      return { ok: false, error: t('messageErrorRequestSiteAccess') };

    default:
      return { ok: true };
  }
}

async function storePendingPicker(payload: unknown): Promise<void> {
  try {
    const area = (chrome.storage as any).session ?? chrome.storage.local;
    await area.set({ pending_picker: payload });
  } catch {
    await chrome.storage.local.set({ pending_picker: payload });
  }
}
