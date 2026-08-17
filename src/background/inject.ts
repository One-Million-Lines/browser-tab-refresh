import type { ExtractionResult, ExtensionMessage } from '../shared/messages';
import type { ElementDescriptor, MonitorConfig } from '../shared/models';

/**
 * Helpers for injecting and messaging the on-demand content script. The script
 * is idempotent, so re-injection after each navigation is cheap. Injection
 * requires host permission for the tab (granted for monitored/protected sites)
 * or activeTab for one-shot picker use.
 */

export async function ensureContentScript(tabId: number): Promise<boolean> {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js'],
    });
    return true;
  } catch {
    return false;
  }
}

export async function sendToTab<T = unknown>(
  tabId: number,
  message: ExtensionMessage,
): Promise<T | undefined> {
  try {
    return (await chrome.tabs.sendMessage(tabId, message)) as T;
  } catch {
    return undefined;
  }
}

/** Injects if needed and asks the content script to extract a monitor value. */
export async function extractFromTab(
  tabId: number,
  jobId: string,
  generation: number,
  monitor: MonitorConfig,
): Promise<ExtractionResult> {
  const injected = await ensureContentScript(tabId);
  if (!injected) {
    return { jobId, ok: false, error: 'missing_permission' };
  }
  const res = await sendToTab<ExtractionResult>(tabId, {
    type: 'EXTRACT',
    payload: { jobId, generation, monitor },
  });
  return res ?? { jobId, ok: false, error: 'no_response' };
}

export async function highlightInTab(tabId: number, descriptor: ElementDescriptor): Promise<void> {
  await ensureContentScript(tabId);
  await sendToTab(tabId, { type: 'HIGHLIGHT_ELEMENT', tabId, descriptor });
}

export async function startPickerInTab(tabId: number): Promise<boolean> {
  const injected = await ensureContentScript(tabId);
  if (!injected) return false;
  await sendToTab(tabId, { type: 'START_PICKER', tabId });
  return true;
}
