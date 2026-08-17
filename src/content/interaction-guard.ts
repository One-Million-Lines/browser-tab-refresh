import type { InteractionState } from '../shared/messages';

/**
 * Interaction guard (spec 4.3). Passively tracks typing, user-modified form
 * controls, audible media, and the last interaction time so the scheduler can
 * postpone a reload instead of interrupting the user. All listeners are passive
 * and capture-phase; nothing blocks the page.
 */

export interface InteractionGuard {
  getState(): InteractionState;
  reset(): void;
}

function isEditable(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return !(el as HTMLInputElement).disabled && !(el as HTMLInputElement).readOnly;
  }
  return (el as HTMLElement).isContentEditable === true;
}

function anyAudibleMedia(): boolean {
  const media = document.querySelectorAll('video,audio');
  for (const m of Array.from(media) as HTMLMediaElement[]) {
    if (!m.paused && !m.muted && m.currentTime > 0 && m.volume > 0) return true;
  }
  return false;
}

export function createInteractionGuard(): InteractionGuard {
  let lastInteractionAt = 0;
  let modifiedForm = false;

  const touch = () => {
    lastInteractionAt = Date.now();
  };
  const onEdit = () => {
    modifiedForm = true;
    touch();
  };

  document.addEventListener('input', onEdit, true);
  document.addEventListener('change', onEdit, true);
  for (const ev of ['mousedown', 'keydown', 'pointerdown', 'touchstart']) {
    document.addEventListener(ev, touch, { capture: true, passive: true });
  }

  return {
    getState(): InteractionState {
      return {
        tabId: -1,
        typing: isEditable(document.activeElement),
        modifiedForm,
        mediaPlaying: anyAudibleMedia(),
        lastInteractionAt,
      };
    },
    reset(): void {
      modifiedForm = false;
    },
  };
}
