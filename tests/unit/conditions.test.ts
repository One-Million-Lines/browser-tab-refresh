import { describe, it, expect } from 'vitest';
import { evaluateCondition, evaluateConditions, describeConditions } from '@/shared/conditions';
import type { ExtractedValue, MonitorCondition, MonitorConfig } from '@/shared/models';

const numVal = (n: number): ExtractedValue => ({ kind: 'number', number: n, capturedAt: 0 });
const textVal = (t: string): ExtractedValue => ({ kind: 'text', text: t, capturedAt: 0 });
const countVal = (c: number): ExtractedValue => ({ kind: 'count', count: c, capturedAt: 0 });
const boolVal = (b: boolean): ExtractedValue => ({ kind: 'boolean', bool: b, capturedAt: 0 });

const cond = (over: Partial<MonitorCondition>): MonitorCondition => ({
  id: 'c',
  operator: 'num_any_change',
  ...over,
});

describe('numeric conditions', () => {
  it('greater than / less than', () => {
    expect(evaluateCondition(cond({ operator: 'num_greater_than', value: 100 }), { current: numVal(150) })).toBe(true);
    expect(evaluateCondition(cond({ operator: 'num_less_than', value: 100 }), { current: numVal(150) })).toBe(false);
  });

  it('increases relative to reference', () => {
    expect(
      evaluateCondition(cond({ operator: 'num_increases' }), { reference: numVal(100), current: numVal(120) }),
    ).toBe(true);
    expect(
      evaluateCondition(cond({ operator: 'num_increases' }), { reference: numVal(100), current: numVal(90) }),
    ).toBe(false);
  });

  it('crosses below only when previous was above', () => {
    const c = cond({ operator: 'num_crosses_below', value: 100 });
    expect(evaluateCondition(c, { previous: numVal(120), current: numVal(90) })).toBe(true);
    expect(evaluateCondition(c, { previous: numVal(90), current: numVal(80) })).toBe(false);
  });

  it('respects tolerance for equality', () => {
    const c = cond({ operator: 'num_equals', value: 1, tolerance: 0.01 });
    expect(evaluateCondition(c, { current: numVal(1.005) })).toBe(true);
    expect(evaluateCondition(c, { current: numVal(1.5) })).toBe(false);
  });

  it('changes by percent', () => {
    const c = cond({ operator: 'num_changes_by_pct', value: 10 });
    expect(evaluateCondition(c, { reference: numVal(100), current: numVal(115) })).toBe(true);
    expect(evaluateCondition(c, { reference: numVal(100), current: numVal(105) })).toBe(false);
  });
});

describe('text conditions', () => {
  it('contains and whole-word', () => {
    expect(evaluateCondition(cond({ operator: 'text_contains', text: 'cat' }), { current: textVal('the cat sat') })).toBe(true);
    expect(evaluateCondition(cond({ operator: 'text_contains', text: 'cat', wholeWord: true }), { current: textVal('category') })).toBe(false);
  });
  it('appears vs baseline', () => {
    const c = cond({ operator: 'text_appears', text: 'In stock' });
    expect(evaluateCondition(c, { reference: textVal('Sold out'), current: textVal('In stock now') })).toBe(true);
    expect(evaluateCondition(c, { reference: textVal('In stock'), current: textVal('In stock') })).toBe(false);
  });
  it('regex matching', () => {
    expect(evaluateCondition(cond({ operator: 'text_matches_regex', text: '\\d{3}' }), { current: textVal('abc123') })).toBe(true);
  });
});

describe('presence / count', () => {
  it('element appears / disappears', () => {
    expect(evaluateCondition(cond({ operator: 'element_appears' }), { reference: boolVal(false), current: boolVal(true) })).toBe(true);
    expect(evaluateCondition(cond({ operator: 'element_disappears' }), { reference: boolVal(true), current: boolVal(false) })).toBe(true);
  });
  it('count increases', () => {
    expect(evaluateCondition(cond({ operator: 'count_increases' }), { reference: countVal(2), current: countVal(5) })).toBe(true);
  });
});

describe('combination + description', () => {
  const monitor = (conditions: MonitorCondition[], mode: 'all' | 'any'): MonitorConfig => ({
    id: 'm',
    target: { kind: 'element' },
    extraction: { mode: 'number' },
    normalization: { ignoreWhitespace: true, ignoreCase: false, ignoreNumbers: false, ignoreDates: false, ignorePatterns: [], maxSnapshotBytes: 1000 },
    conditions,
    conditionMode: mode,
    baselineMode: 'rolling',
    baseline: numVal(100),
    previous: numVal(100),
    stableChecksRequired: 1,
    consecutiveMatches: 0,
    alertLatched: false,
  });

  it('ALL requires every condition', () => {
    const m = monitor(
      [cond({ operator: 'num_greater_than', value: 50 }), cond({ operator: 'num_less_than', value: 200 })],
      'all',
    );
    expect(evaluateConditions(m, numVal(120)).matched).toBe(true);
    expect(evaluateConditions(m, numVal(220)).matched).toBe(false);
  });

  it('ANY requires one condition', () => {
    const m = monitor(
      [cond({ operator: 'num_greater_than', value: 500 }), cond({ operator: 'num_less_than', value: 200 })],
      'any',
    );
    expect(evaluateConditions(m, numVal(120)).matched).toBe(true);
  });

  it('produces a human description', () => {
    const m = monitor([cond({ operator: 'num_less_than', value: 100 })], 'all');
    expect(describeConditions(m)).toContain('below 100');
  });
});
