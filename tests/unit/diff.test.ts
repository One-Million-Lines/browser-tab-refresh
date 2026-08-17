import { describe, it, expect } from 'vitest';
import { computeDiff } from '@/shared/diff';

describe('diff', () => {
  it('reports no change for equal values', () => {
    const d = computeDiff('same', 'same');
    expect(d.added).toBe(0);
    expect(d.removed).toBe(0);
    expect(d.summary).toBe('No change');
  });
  it('counts added and removed characters', () => {
    const d = computeDiff('price 100', 'price 250');
    expect(d.added).toBeGreaterThan(0);
    expect(d.removed).toBeGreaterThan(0);
  });
  it('summarizes line changes', () => {
    const d = computeDiff('a\nb\nc', 'a\nb\nc\nd');
    expect(d.summary).toMatch(/line/);
  });
  it('caps very large inputs without throwing', () => {
    const big = 'x'.repeat(50_000);
    const d = computeDiff(big, big + 'y'.repeat(50_000));
    expect(typeof d.summary).toBe('string');
  });
});
