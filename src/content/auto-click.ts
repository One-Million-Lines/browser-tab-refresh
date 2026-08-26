import type { ElementDescriptor } from '../shared/models';
import { AUTO_CLICK_BLOCK_PHRASES, AUTO_CLICK_COOLDOWN_MS } from '../shared/constants';
import { resolveElement } from './selector-recovery';
import { t } from '../shared/i18n';

/**
 * Auto-click with hard safety rails (spec 4.11). Refuses risky targets, ambiguous
 * matches, and rapid repeats. This never bypasses CAPTCHAs, payment, or
 * destructive actions.
 */

let lastClickAt = 0;

const BLOCKED_INPUT_TYPES = new Set(['password', 'file', 'submit', 'image']);

function accessibleName(el: Element): string {
  const aria = el.getAttribute('aria-label');
  const value = (el as HTMLInputElement).value;
  const text = (el.textContent ?? '').trim();
  return `${aria ?? ''} ${value ?? ''} ${text}`.toLowerCase();
}

function isRisky(el: Element): string | null {
  const tag = el.tagName.toLowerCase();
  if (tag === 'input') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    if (BLOCKED_INPUT_TYPES.has(type)) return t('autoClickBlockedInputType');
  }
  // Payment / autofill hints.
  const autocomplete = (el.getAttribute('autocomplete') || '').toLowerCase();
  if (/cc-|card|cvc|payment/.test(autocomplete)) return t('autoClickPaymentField');
  // High-risk phrases in the accessible name.
  const name = accessibleName(el);
  for (const phrase of AUTO_CLICK_BLOCK_PHRASES) {
    if (name.includes(phrase)) return t('autoClickHighRiskLabel', phrase);
  }
  return null;
}

export interface ClickResult {
  ok: boolean;
  reason?: string;
}

export function performAutoClick(descriptor: ElementDescriptor): ClickResult {
  const now = Date.now();
  if (now - lastClickAt < AUTO_CLICK_COOLDOWN_MS) {
    return { ok: false, reason: t('autoClickCooldown') };
  }
  const resolved = resolveElement(descriptor);
  if (!resolved.element) return { ok: false, reason: t('autoClickTargetNotFound') };

  // Ambiguity: refuse if the selector matches multiple elements.
  let count = 1;
  try {
    count = document.querySelectorAll(resolved.selector ?? descriptor.cssSelector).length;
  } catch {
    /* keep */
  }
  if (count > 1) return { ok: false, reason: t('autoClickAmbiguousTarget') };

  const risky = isRisky(resolved.element);
  if (risky) return { ok: false, reason: risky };

  try {
    (resolved.element as HTMLElement).click();
    lastClickAt = now;
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: (e as Error).message };
  }
}
