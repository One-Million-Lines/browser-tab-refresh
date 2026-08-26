import type {
  ConditionOperator,
  ExtractedValue,
  MonitorCondition,
  MonitorConfig,
} from './models';
import { DEFAULT_FLOAT_TOLERANCE } from './constants';
import { computeDiff } from './diff';
import { t } from './i18n';

/**
 * Condition evaluation engine. Pure functions: given a condition, the current
 * extracted value, a reference (baseline) value, and the immediately previous
 * value, decide whether the condition is currently true. Transition operators
 * ("crosses above/below") require the previous value to sit on the opposite
 * side. The engine never mutates its inputs.
 */

export interface EvalContext {
  reference?: ExtractedValue;
  previous?: ExtractedValue;
  current: ExtractedValue;
}

function approxEqual(a: number, b: number, tol: number): boolean {
  return Math.abs(a - b) <= tol;
}

function num(v: ExtractedValue | undefined): number | undefined {
  if (!v) return undefined;
  if (typeof v.number === 'number') return v.number;
  if (typeof v.count === 'number') return v.count;
  return undefined;
}

function count(v: ExtractedValue | undefined): number | undefined {
  if (!v) return undefined;
  if (typeof v.count === 'number') return v.count;
  if (typeof v.matchCount === 'number') return v.matchCount;
  return undefined;
}

function present(v: ExtractedValue | undefined): boolean {
  if (!v) return false;
  if (typeof v.bool === 'boolean') return v.bool;
  const c = count(v);
  return typeof c === 'number' ? c > 0 : false;
}

function text(v: ExtractedValue | undefined): string {
  return v?.text ?? '';
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsPhrase(haystack: string, needle: string, wholeWord?: boolean): boolean {
  if (!needle) return false;
  if (!wholeWord) return haystack.includes(needle);
  try {
    return new RegExp(`(?:^|\\W)${escapeRegExp(needle)}(?:\\W|$)`).test(haystack);
  } catch {
    return haystack.includes(needle);
  }
}

export function evaluateCondition(cond: MonitorCondition, ctx: EvalContext): boolean {
  const op: ConditionOperator = cond.operator;
  const tol = cond.tolerance ?? DEFAULT_FLOAT_TOLERANCE;
  const cur = ctx.current;
  const ref = ctx.reference;
  const prev = ctx.previous ?? ref;

  switch (op) {
    /* ------------------------------- text ------------------------------- */
    case 'text_any_change':
      return ref != null && text(cur) !== text(ref);
    case 'text_equals':
      return text(cur) === (cond.text ?? '');
    case 'text_not_equals':
      return text(cur) !== (cond.text ?? '');
    case 'text_contains':
      return containsPhrase(text(cur), cond.text ?? '', cond.wholeWord);
    case 'text_not_contains':
      return !containsPhrase(text(cur), cond.text ?? '', cond.wholeWord);
    case 'text_starts_with':
      return text(cur).startsWith(cond.text ?? '');
    case 'text_ends_with':
      return text(cur).endsWith(cond.text ?? '');
    case 'text_appears':
      return (
        !containsPhrase(text(ref), cond.text ?? '', cond.wholeWord) &&
        containsPhrase(text(cur), cond.text ?? '', cond.wholeWord)
      );
    case 'text_disappears':
      return (
        containsPhrase(text(ref), cond.text ?? '', cond.wholeWord) &&
        !containsPhrase(text(cur), cond.text ?? '', cond.wholeWord)
      );
    case 'text_matches_regex':
      try {
        return new RegExp(cond.text ?? '', cond.regexFlags ?? '').test(text(cur));
      } catch {
        return false;
      }
    case 'text_changes_by_chars': {
      if (ref == null) return false;
      const d = computeDiff(text(ref), text(cur));
      return d.added + d.removed >= (cond.value ?? 1);
    }

    /* --------------------------- presence/count ------------------------- */
    case 'element_appears':
      return !present(ref) && present(cur);
    case 'element_disappears':
      return present(ref) && !present(cur);
    case 'count_changes': {
      const c = count(cur);
      const r = count(ref);
      return c != null && r != null && c !== r;
    }
    case 'count_increases': {
      const c = count(cur);
      const r = count(ref);
      return c != null && r != null && c > r;
    }
    case 'count_decreases': {
      const c = count(cur);
      const r = count(ref);
      return c != null && r != null && c < r;
    }
    case 'count_equals':
      return count(cur) === (cond.value ?? 0);
    case 'count_greater_than':
      return (count(cur) ?? -Infinity) > (cond.value ?? 0);
    case 'count_less_than':
      return (count(cur) ?? Infinity) < (cond.value ?? 0);
    case 'count_crosses_above': {
      const c = count(cur);
      const p = count(prev);
      const t = cond.value ?? 0;
      return c != null && p != null && p <= t && c > t;
    }
    case 'count_crosses_below': {
      const c = count(cur);
      const p = count(prev);
      const t = cond.value ?? 0;
      return c != null && p != null && p >= t && c < t;
    }

    /* ------------------------------ numeric ----------------------------- */
    case 'num_any_change': {
      const c = num(cur);
      const r = num(ref);
      return c != null && r != null && !approxEqual(c, r, tol);
    }
    case 'num_increases': {
      const c = num(cur);
      const r = num(ref);
      return c != null && r != null && c - r > tol;
    }
    case 'num_decreases': {
      const c = num(cur);
      const r = num(ref);
      return c != null && r != null && r - c > tol;
    }
    case 'num_equals': {
      const c = num(cur);
      return c != null && approxEqual(c, cond.value ?? 0, tol);
    }
    case 'num_not_equals': {
      const c = num(cur);
      return c != null && !approxEqual(c, cond.value ?? 0, tol);
    }
    case 'num_greater_than': {
      const c = num(cur);
      return c != null && c > (cond.value ?? 0);
    }
    case 'num_greater_equal': {
      const c = num(cur);
      return c != null && c >= (cond.value ?? 0) - tol;
    }
    case 'num_less_than': {
      const c = num(cur);
      return c != null && c < (cond.value ?? 0);
    }
    case 'num_less_equal': {
      const c = num(cur);
      return c != null && c <= (cond.value ?? 0) + tol;
    }
    case 'num_crosses_above': {
      const c = num(cur);
      const p = num(prev);
      const t = cond.value ?? 0;
      return c != null && p != null && p <= t && c > t;
    }
    case 'num_crosses_below': {
      const c = num(cur);
      const p = num(prev);
      const t = cond.value ?? 0;
      return c != null && p != null && p >= t && c < t;
    }
    case 'num_changes_by_abs': {
      const c = num(cur);
      const r = num(ref);
      return c != null && r != null && Math.abs(c - r) >= (cond.value ?? 0);
    }
    case 'num_changes_by_pct': {
      const c = num(cur);
      const r = num(ref);
      if (c == null || r == null || r === 0) return false;
      return (Math.abs(c - r) / Math.abs(r)) * 100 >= (cond.value ?? 0);
    }
    default:
      return false;
  }
}

export interface ConditionsResult {
  matched: boolean;
  perCondition: { id: string; matched: boolean }[];
}

/** Evaluates all conditions of a monitor against a new value. */
export function evaluateConditions(
  monitor: MonitorConfig,
  current: ExtractedValue,
): ConditionsResult {
  const reference = monitor.baseline;
  const previous = monitor.previous;
  const perCondition = monitor.conditions.map((cond) => ({
    id: cond.id,
    matched: evaluateCondition(cond, { reference, previous, current }),
  }));

  if (perCondition.length === 0) {
    return { matched: false, perCondition };
  }
  const matched =
    monitor.conditionMode === 'all'
      ? perCondition.every((c) => c.matched)
      : perCondition.some((c) => c.matched);
  return { matched, perCondition };
}

/* --------------------------- human descriptions -------------------------- */

const OP_LABEL_KEYS: Record<ConditionOperator, string> = {
  text_any_change: 'conditionTextAnyChange',
  text_equals: 'conditionTextEquals',
  text_not_equals: 'conditionTextNotEquals',
  text_contains: 'conditionTextContains',
  text_not_contains: 'conditionTextNotContains',
  text_starts_with: 'conditionTextStartsWith',
  text_ends_with: 'conditionTextEndsWith',
  text_appears: 'conditionTextAppears',
  text_disappears: 'conditionTextDisappears',
  text_matches_regex: 'conditionTextMatchesRegex',
  text_changes_by_chars: 'conditionTextChangesByChars',
  element_appears: 'conditionElementAppears',
  element_disappears: 'conditionElementDisappears',
  count_changes: 'conditionCountChanges',
  count_increases: 'conditionCountIncreases',
  count_decreases: 'conditionCountDecreases',
  count_equals: 'conditionCountEquals',
  count_greater_than: 'conditionCountGreaterThan',
  count_less_than: 'conditionCountLessThan',
  count_crosses_above: 'conditionCountCrossesAbove',
  count_crosses_below: 'conditionCountCrossesBelow',
  num_any_change: 'conditionNumAnyChange',
  num_increases: 'conditionNumIncreases',
  num_decreases: 'conditionNumDecreases',
  num_equals: 'conditionNumEquals',
  num_not_equals: 'conditionNumNotEquals',
  num_greater_than: 'conditionNumGreaterThan',
  num_greater_equal: 'conditionNumGreaterEqual',
  num_less_than: 'conditionNumLessThan',
  num_less_equal: 'conditionNumLessEqual',
  num_crosses_above: 'conditionNumCrossesAbove',
  num_crosses_below: 'conditionNumCrossesBelow',
  num_changes_by_abs: 'conditionNumChangesByAbs',
  num_changes_by_pct: 'conditionNumChangesByPct',
};

export function describeCondition(cond: MonitorCondition): string {
  const key = OP_LABEL_KEYS[cond.operator];
  return key ? t(key, [cond.text ?? '', String(cond.value ?? '')]) : cond.operator;
}

export function describeConditions(monitor: MonitorConfig): string {
  if (monitor.conditions.length === 0) return t('conditionAnyChange');
  const joined = monitor.conditions.map(describeCondition);
  if (joined.length === 1) return joined[0];
  const sep = monitor.conditionMode === 'all' ? t('conditionJoinAnd') : t('conditionJoinOr');
  return joined.join(sep);
}
