import type { MonitorConfig } from '../shared/models';
import { LIVE_DEBOUNCE_MS } from '../shared/constants';
import { extractValue } from './extractor';
import { resolveElement } from './selector-recovery';

/**
 * Live MutationObserver monitoring (spec 4.8). Re-evaluates the selected element
 * while the tab is open, debounced, and reports changes to the service worker.
 * Disconnects fully when the job stops so no observer leaks.
 */

export interface LiveMonitor {
  stop(): void;
}

export function startLiveMonitor(jobId: string, monitor: MonitorConfig): LiveMonitor {
  let debounce: ReturnType<typeof setTimeout> | undefined;
  let lastText = '';

  const observeTarget: Node =
    (monitor.target.descriptor && resolveElement(monitor.target.descriptor).element) ||
    (monitor.target.cssSelector ? document.querySelector(monitor.target.cssSelector) : null) ||
    document.body;

  const evaluate = () => {
    const outcome = extractValue(monitor);
    if (!outcome.value) return;
    const signature = outcome.value.text ?? String(outcome.value.number ?? outcome.value.count ?? outcome.value.bool);
    if (signature === lastText) return;
    lastText = signature;
    chrome.runtime
      .sendMessage({ type: 'LIVE_CHANGE', payload: { jobId, ok: true, value: outcome.value } })
      .catch(() => {});
  };

  const observer = new MutationObserver(() => {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(evaluate, LIVE_DEBOUNCE_MS);
  });

  observer.observe(observeTarget, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
  });

  return {
    stop(): void {
      if (debounce) clearTimeout(debounce);
      observer.disconnect();
    },
  };
}
