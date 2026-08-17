import { describe, it, expect } from 'vitest';
import { parseNumber } from '@/shared/number-parser';

describe('number-parser', () => {
  it('parses US grouped decimal', () => {
    expect(parseNumber('$1,299.95').value).toBeCloseTo(1299.95);
  });
  it('parses European decimal', () => {
    expect(parseNumber('1.299,95 €').value).toBeCloseTo(1299.95);
  });
  it('parses Swiss apostrophe grouping', () => {
    expect(parseNumber("CHF 1'299.00").value).toBeCloseTo(1299.0);
    expect(parseNumber('1\u2019299.00').value).toBeCloseTo(1299.0);
  });
  it('parses space-grouped integers', () => {
    expect(parseNumber('12 500').value).toBe(12500);
    expect(parseNumber('12\u00a0500').value).toBe(12500);
  });
  it('parses negative percentages', () => {
    const r = parseNumber('-3.5%');
    expect(r.value).toBeCloseTo(-3.5);
    expect(r.percent).toBe(true);
  });
  it('treats a single 3-digit group as thousands', () => {
    expect(parseNumber('1,299').value).toBe(1299);
    expect(parseNumber('1.299').value).toBe(1299);
  });
  it('treats a single non-3-digit group as decimal', () => {
    expect(parseNumber('1.5').value).toBeCloseTo(1.5);
    expect(parseNumber('3,50').value).toBeCloseTo(3.5);
  });
  it('honors explicit decimal override', () => {
    expect(parseNumber('1.299', { decimalSeparator: '.' }).value).toBeCloseTo(1.299);
  });
  it('applies a multiplier', () => {
    expect(parseNumber('2', { multiplier: 1000 }).value).toBe(2000);
  });
  it('returns null on non-numeric input', () => {
    expect(parseNumber('out of stock').value).toBeNull();
  });
  it('extracts from surrounding text', () => {
    expect(parseNumber('Only 4 left in stock').value).toBe(4);
  });
});
