import type { NormalizationConfig } from './models';
import { MAX_SNAPSHOT_BYTES } from './constants';

/**
 * Text normalization pipeline (spec 4.6). Applied in a fixed order so the same
 * page content always produces the same normalized snapshot and comparisons are
 * stable across checks.
 */

const NBSP = /\u00a0/g;
const HORIZONTAL_WS = /[^\S\n]+/g; // spaces/tabs but not newlines
const MULTI_BLANK = /\n{3,}/g;

/** Common date/time patterns used by "ignore dates" (ISO + a few locale forms). */
const DATE_TIME_PATTERNS: RegExp[] = [
  // ISO 8601 date/time
  /\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?\b/g,
  // 12/31/2024 or 31.12.2024 or 31-12-2024
  /\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g,
  // 12:34:56 or 12:34 (with optional am/pm)
  /\b\d{1,2}:\d{2}(?::\d{2})?\s?(?:[ap]\.?m\.?)?\b/gi,
];

/** Numbers, including grouped and decimal forms. */
const NUMBER_PATTERN = /-?\d[\d.,\s'’]*\d|-?\d/g;

export interface NormalizeResult {
  text: string;
  truncated: boolean;
}

function byteLength(s: string): number {
  // TextEncoder is available in workers, DOM, and jsdom.
  return new TextEncoder().encode(s).length;
}

/** Truncate to a byte cap without splitting surrogate pairs. */
function truncateToBytes(s: string, maxBytes: number): { text: string; truncated: boolean } {
  if (byteLength(s) <= maxBytes) return { text: s, truncated: false };
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const bytes = enc.encode(s).subarray(0, maxBytes);
  // Drop a trailing partial code point.
  let end = bytes.length;
  while (end > 0 && (bytes[end - 1] & 0xc0) === 0x80) end--;
  return { text: dec.decode(bytes.subarray(0, end)), truncated: true };
}

export function compileIgnorePatterns(patterns: string[]): RegExp[] {
  const out: RegExp[] = [];
  for (const p of patterns) {
    if (!p) continue;
    try {
      out.push(new RegExp(p, 'g'));
    } catch {
      // Skip invalid patterns; validation happens at save time.
    }
  }
  return out;
}

export function normalizeText(input: string, cfg: NormalizationConfig): NormalizeResult {
  let text = input ?? '';

  // 2. NBSP -> space.
  text = text.replace(NBSP, ' ');
  // 3. Unicode NFC.
  text = text.normalize('NFC');
  // 4. CRLF/CR -> LF.
  text = text.replace(/\r\n?/g, '\n');

  // 5/6. Collapse horizontal whitespace and trim each line.
  if (cfg.ignoreWhitespace) {
    text = text
      .split('\n')
      .map((line) => line.replace(HORIZONTAL_WS, ' ').trim())
      .join('\n');
    // 7. Collapse >2 blank lines.
    text = text.replace(MULTI_BLANK, '\n\n');
    text = text.trim();
  }

  // 8. Ignore rules.
  if (cfg.ignoreDates) {
    for (const re of DATE_TIME_PATTERNS) text = text.replace(re, '');
  }
  if (cfg.ignoreNumbers) {
    text = text.replace(NUMBER_PATTERN, '');
  }
  for (const re of compileIgnorePatterns(cfg.ignorePatterns)) {
    text = text.replace(re, '');
  }

  // Re-collapse whitespace introduced by removals.
  if (cfg.ignoreWhitespace && (cfg.ignoreDates || cfg.ignoreNumbers || cfg.ignorePatterns.length)) {
    text = text
      .split('\n')
      .map((line) => line.replace(HORIZONTAL_WS, ' ').trim())
      .join('\n')
      .replace(MULTI_BLANK, '\n\n')
      .trim();
  }

  // 9. Case folding.
  if (cfg.ignoreCase) text = text.toLowerCase();

  // 10. Enforce cap.
  const cap = cfg.maxSnapshotBytes || MAX_SNAPSHOT_BYTES;
  const { text: capped, truncated } = truncateToBytes(text, cap);
  return { text: capped, truncated };
}

export function defaultNormalization(): NormalizationConfig {
  return {
    ignoreWhitespace: true,
    ignoreCase: false,
    ignoreNumbers: false,
    ignoreDates: false,
    ignorePatterns: [],
    maxSnapshotBytes: MAX_SNAPSHOT_BYTES,
  };
}
