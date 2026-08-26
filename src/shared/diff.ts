import { DIFF_TIME_BUDGET_MS, DIFF_VALUE_CAP_BYTES } from './constants';
import { t } from './i18n';

/**
 * Bounded, safe text diff for history summaries (spec 6.12). Never renders page
 * HTML; callers escape output. Aborts expensive work after a time budget and
 * falls back to a prefix/suffix summary.
 */

export interface DiffResult {
  added: number;
  removed: number;
  summary: string;
  excerpt: string;
}

function cap(s: string): string {
  if (s.length <= DIFF_VALUE_CAP_BYTES) return s;
  return s.slice(0, DIFF_VALUE_CAP_BYTES);
}

/** Length of the shared prefix of a and b. */
function commonPrefix(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i++;
  return i;
}

/** Length of the shared suffix (not overlapping the prefix). */
function commonSuffix(a: string, b: string, prefix: number): number {
  const maxLen = Math.min(a.length, b.length) - prefix;
  let i = 0;
  while (i < maxLen && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
  return i;
}

/**
 * Line-aware added/removed counts using multiset difference. Bounded by a time
 * budget; on overrun, falls back to a character prefix/suffix summary.
 */
export function computeDiff(oldValue: string, newValue: string): DiffResult {
  const a = cap(oldValue ?? '');
  const b = cap(newValue ?? '');

  if (a === b) {
    return { added: 0, removed: 0, summary: t('diffNoChange'), excerpt: '' };
  }

  const start = Date.now();
  const prefix = commonPrefix(a, b);
  const suffix = commonSuffix(a, b, prefix);

  const aMid = a.slice(prefix, a.length - suffix);
  const bMid = b.slice(prefix, b.length - suffix);

  const addedChars = bMid.length;
  const removedChars = aMid.length;

  // Line-level summary when the changed region spans lines and we have budget.
  let lineSummary = '';
  if ((aMid.includes('\n') || bMid.includes('\n')) && Date.now() - start < DIFF_TIME_BUDGET_MS) {
    const aLines = aMid.split('\n').filter((l) => l.length > 0);
    const bLines = bMid.split('\n').filter((l) => l.length > 0);
    const counts = new Map<string, number>();
    for (const l of aLines) counts.set(l, (counts.get(l) ?? 0) - 1);
    for (const l of bLines) counts.set(l, (counts.get(l) ?? 0) + 1);
    let added = 0;
    let removed = 0;
    for (const v of counts.values()) {
      if (v > 0) added += v;
      else if (v < 0) removed += -v;
    }
    if (added || removed) lineSummary = t('diffLinesChanged', [String(added), String(removed)]);
  }

  const excerptSource = bMid || aMid;
  const excerpt = excerptSource.slice(0, 140).replace(/\s+/g, ' ').trim();

  const summary =
    lineSummary || t('diffCharactersChanged', [String(addedChars), String(removedChars)]);

  return { added: addedChars, removed: removedChars, summary, excerpt };
}
