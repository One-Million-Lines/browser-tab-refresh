import type { ExtractedValue, MonitorConfig } from '../shared/models';
import { normalizeText } from '../shared/normalization';
import { parseNumber } from '../shared/number-parser';
import { resolveElement } from './selector-recovery';

/**
 * Reads and normalizes a monitored value from the page (spec 4.6). Existence and
 * count modes treat a missing element as a valid value (absent / 0); text,
 * number, attribute, and HTML modes report a selector error instead so a missing
 * element is never mistaken for a content change.
 */

export interface ExtractOutcome {
  value?: ExtractedValue;
  error?: string;
  matchCount: number;
  recoveredSelector?: string;
}

interface Resolved {
  element: Element | null;
  matchCount: number;
  recoveredSelector?: string;
  invalid?: boolean;
}

function resolveTarget(monitor: MonitorConfig): Resolved {
  const t = monitor.target;

  if (t.kind === 'page_text') {
    return { element: document.body ?? null, matchCount: document.body ? 1 : 0 };
  }

  if (t.kind === 'selector') {
    const sel = t.cssSelector ?? '';
    let els: Element[];
    try {
      els = Array.from(document.querySelectorAll(sel));
    } catch {
      return { element: null, matchCount: 0, invalid: true };
    }
    return { element: els[0] ?? null, matchCount: els.length };
  }

  // element kind (descriptor-based, with recovery)
  if (t.descriptor) {
    const r = resolveElement(t.descriptor);
    let matchCount = r.element ? 1 : 0;
    try {
      matchCount = document.querySelectorAll(r.selector ?? t.descriptor.cssSelector).length;
    } catch {
      /* keep */
    }
    return {
      element: r.element,
      matchCount,
      recoveredSelector: r.recovered ? r.selector : undefined,
    };
  }

  return { element: null, matchCount: 0 };
}

function readText(el: Element, useTextContent?: boolean): string {
  if (useTextContent) return el.textContent ?? '';
  return (el as HTMLElement).innerText ?? el.textContent ?? '';
}

function normalizedHtml(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll('script,style,noscript').forEach((n) => n.remove());
  return clone.innerHTML;
}

export function extractValue(monitor: MonitorConfig): ExtractOutcome {
  const resolved = resolveTarget(monitor);
  const now = Date.now();
  const mode = monitor.extraction.mode;

  // Existence / count never error on a missing element.
  if (mode === 'existence') {
    return {
      matchCount: resolved.matchCount,
      recoveredSelector: resolved.recoveredSelector,
      value: { kind: 'boolean', bool: resolved.matchCount > 0, matchCount: resolved.matchCount, capturedAt: now },
    };
  }
  if (mode === 'count') {
    return {
      matchCount: resolved.matchCount,
      recoveredSelector: resolved.recoveredSelector,
      value: { kind: 'count', count: resolved.matchCount, matchCount: resolved.matchCount, capturedAt: now },
    };
  }

  if (resolved.invalid) return { matchCount: 0, error: 'selector_invalid' };
  if (!resolved.element) return { matchCount: resolved.matchCount, error: 'selector_missing' };
  if (resolved.matchCount > 1 && monitor.target.kind === 'selector') {
    return { matchCount: resolved.matchCount, error: 'selector_ambiguous' };
  }

  const el = resolved.element;

  if (mode === 'attribute') {
    const attr = monitor.extraction.attributeName ?? '';
    const raw = el.getAttribute(attr) ?? '';
    const norm = normalizeText(raw, monitor.normalization);
    return {
      matchCount: resolved.matchCount,
      recoveredSelector: resolved.recoveredSelector,
      value: { kind: 'text', text: norm.text, raw, truncated: norm.truncated, matchCount: resolved.matchCount, capturedAt: now },
    };
  }

  if (mode === 'html') {
    const raw = normalizedHtml(el);
    const norm = normalizeText(raw, monitor.normalization);
    return {
      matchCount: resolved.matchCount,
      recoveredSelector: resolved.recoveredSelector,
      value: { kind: 'text', text: norm.text, truncated: norm.truncated, matchCount: resolved.matchCount, capturedAt: now },
    };
  }

  if (mode === 'number') {
    const raw = readText(el, monitor.extraction.useTextContent);
    const parsed = parseNumber(raw, monitor.extraction.number ?? {});
    if (parsed.value == null) {
      return { matchCount: resolved.matchCount, error: 'number_parse' };
    }
    return {
      matchCount: resolved.matchCount,
      recoveredSelector: resolved.recoveredSelector,
      value: { kind: 'number', number: parsed.value, raw: parsed.raw, matchCount: resolved.matchCount, capturedAt: now },
    };
  }

  // text (default)
  const raw = readText(el, monitor.extraction.useTextContent);
  const norm = normalizeText(raw, monitor.normalization);
  return {
    matchCount: resolved.matchCount,
    recoveredSelector: resolved.recoveredSelector,
    value: { kind: 'text', text: norm.text, truncated: norm.truncated, matchCount: resolved.matchCount, capturedAt: now },
  };
}

/** Waits briefly for the selector to appear on dynamic pages, then extracts. */
export async function extractWithRetry(
  monitor: MonitorConfig,
  retryMs = 0,
): Promise<ExtractOutcome> {
  const deadline = Date.now() + retryMs;
  let outcome = extractValue(monitor);
  while (
    (outcome.error === 'selector_missing' || outcome.error === 'selector_invalid') &&
    Date.now() < deadline
  ) {
    await new Promise((r) => setTimeout(r, 500));
    outcome = extractValue(monitor);
  }
  return outcome;
}
