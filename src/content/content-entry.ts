import type { ExtensionMessage, ExtractionResult } from '../shared/messages';
import { isExtensionMessage } from '../shared/messages';
import { SELECTOR_RETRY_MAX_MS } from '../shared/constants';
import { extractWithRetry } from './extractor';
import { resolveElement } from './selector-recovery';
import { createInteractionGuard } from './interaction-guard';
import { startLiveMonitor, type LiveMonitor } from './live-monitor';
import { armFastTimer, stopFastTimer } from './fast-timer';
import { startPicker, cancelPicker } from './picker';
import { flashElement } from './page-overlay';
import { performAutoClick } from './auto-click';

/**
 * Content-script hub. Injected on demand and idempotent: repeated injection
 * re-runs this file but the guard below ensures listeners are registered once.
 * Handles extraction, the picker, interaction reporting, live monitoring, the
 * fast timer, highlighting, and guarded auto-click for the owning tab.
 */

declare global {
  interface Window {
    __ARP_CONTENT__?: boolean;
  }
}

if (!window.__ARP_CONTENT__) {
  window.__ARP_CONTENT__ = true;

  const guard = createInteractionGuard();
  const liveMonitors = new Map<string, LiveMonitor>();

  chrome.runtime.onMessage.addListener((raw, _sender, sendResponse) => {
    if (!isExtensionMessage(raw)) return false;
    const msg = raw as ExtensionMessage;

    switch (msg.type) {
      case 'EXTRACT': {
        extractWithRetry(msg.payload.monitor, SELECTOR_RETRY_MAX_MS).then((outcome) => {
          const res: ExtractionResult = {
            jobId: msg.payload.jobId,
            ok: !outcome.error,
            value: outcome.value,
            error: outcome.error,
            matchCount: outcome.matchCount,
            recoveredSelector: outcome.recoveredSelector,
          };
          sendResponse(res);
        });
        return true; // async
      }

      case 'PREVIEW_EXTRACTION': {
        extractWithRetry(msg.monitor, 0).then((outcome) => {
          sendResponse({
            ok: !outcome.error,
            value: outcome.value,
            error: outcome.error,
            matchCount: outcome.matchCount,
          });
        });
        return true;
      }

      case 'GET_INTERACTION_STATE':
        sendResponse(guard.getState());
        return false;

      case 'START_PICKER':
        startPicker(msg.tabId);
        sendResponse({ ok: true });
        return false;

      case 'CANCEL_PICKER':
        cancelPicker();
        return false;

      case 'ARM_FAST_TIMER':
        armFastTimer(msg.jobId, msg.generation, msg.delayMs);
        sendResponse({ ok: true });
        return false;

      case 'STOP_FAST_TIMER':
        stopFastTimer();
        return false;

      case 'CONFIGURE_MONITOR': {
        const existing = liveMonitors.get(msg.jobId);
        if (existing) existing.stop();
        liveMonitors.delete(msg.jobId);
        if (msg.liveMode && msg.monitor) {
          liveMonitors.set(msg.jobId, startLiveMonitor(msg.jobId, msg.monitor));
        }
        if (msg.interaction) guard.reset();
        sendResponse({ ok: true });
        return false;
      }

      case 'STOP_MONITOR_CONTENT': {
        const lm = liveMonitors.get(msg.jobId);
        if (lm) lm.stop();
        liveMonitors.delete(msg.jobId);
        stopFastTimer();
        return false;
      }

      case 'HIGHLIGHT_ELEMENT': {
        const r = resolveElement(msg.descriptor);
        if (r.element) flashElement(r.element);
        sendResponse({ ok: !!r.element });
        return false;
      }

      case 'AUTO_CLICK': {
        sendResponse(performAutoClick(msg.descriptor));
        return false;
      }

      default:
        return false;
    }
  });
}
