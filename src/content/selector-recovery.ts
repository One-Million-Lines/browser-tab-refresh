import type { ElementDescriptor } from '../shared/models';
import { RECOVERY_MIN_CONFIDENCE, RECOVERY_MIN_MARGIN } from '../shared/constants';

/**
 * Selector recovery (spec 4.5). When the primary selector no longer matches, try
 * fallbacks, then score same-tag candidates by attribute overlap, text, and
 * ancestor fingerprint. Only auto-recover with high confidence and a clear
 * margin over the runner-up.
 */

export interface RecoveryResult {
  element: Element | null;
  selector?: string;
  recovered: boolean;
  confidence: number;
}

function query(selector: string): Element[] {
  try {
    return Array.from(document.querySelectorAll(selector));
  } catch {
    return [];
  }
}

function normalizeText(t: string | null | undefined): string {
  return (t ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
}

function ancestorFingerprint(el: Element): string {
  const parts: string[] = [];
  let node = el.parentElement;
  let depth = 0;
  while (node && depth < 3) {
    parts.push(node.tagName.toLowerCase() + (node.id ? `#${node.id}` : ''));
    node = node.parentElement;
    depth++;
  }
  return parts.join('>');
}

function scoreCandidate(el: Element, d: ElementDescriptor): number {
  let score = 0;
  let weight = 0;

  // Attribute overlap.
  const attrKeys = Object.keys(d.stableAttributes);
  if (attrKeys.length) {
    weight += 0.5;
    let hits = 0;
    for (const k of attrKeys) if (el.getAttribute(k) === d.stableAttributes[k]) hits++;
    score += 0.5 * (hits / attrKeys.length);
  }

  // Text fingerprint.
  if (d.textFingerprint) {
    weight += 0.3;
    const t = normalizeText(el.textContent);
    if (t === d.textFingerprint) score += 0.3;
    else if (t && (t.includes(d.textFingerprint) || d.textFingerprint.includes(t))) score += 0.15;
  }

  // Ancestor fingerprint.
  if (d.ancestorFingerprint) {
    weight += 0.2;
    if (ancestorFingerprint(el) === d.ancestorFingerprint) score += 0.2;
  }

  return weight > 0 ? score / weight : 0;
}

/** Resolves the descriptor to a live element, recovering if the primary fails. */
export function resolveElement(d: ElementDescriptor): RecoveryResult {
  // 1. Primary selector.
  const primary = query(d.cssSelector);
  if (primary.length === 1) {
    return { element: primary[0], selector: d.cssSelector, recovered: false, confidence: 1 };
  }

  // 2. Fallback selectors.
  for (const sel of d.fallbackSelectors) {
    const hit = query(sel);
    if (hit.length === 1) {
      return { element: hit[0], selector: sel, recovered: true, confidence: 0.9 };
    }
  }

  // 3. Score same-tag candidates.
  const candidates = Array.from(document.getElementsByTagName(d.tagName));
  if (candidates.length === 0) {
    return { element: null, recovered: false, confidence: 0 };
  }
  const scored = candidates
    .map((el) => ({ el, s: scoreCandidate(el, d) }))
    .sort((a, b) => b.s - a.s);

  const top = scored[0];
  const second = scored[1];
  const margin = top.s - (second?.s ?? 0);

  if (top.s >= RECOVERY_MIN_CONFIDENCE && margin >= RECOVERY_MIN_MARGIN) {
    return { element: top.el, recovered: true, confidence: top.s };
  }

  return { element: null, recovered: false, confidence: top.s };
}
