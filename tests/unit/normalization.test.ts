import { describe, it, expect } from 'vitest';
import { normalizeText, defaultNormalization } from '@/shared/normalization';
import type { NormalizationConfig } from '@/shared/models';

function cfg(over: Partial<NormalizationConfig> = {}): NormalizationConfig {
  return { ...defaultNormalization(), ...over };
}

describe('normalization', () => {
  it('collapses horizontal whitespace and trims lines', () => {
    expect(normalizeText('  a   b \t c  ', cfg()).text).toBe('a b c');
  });
  it('converts NBSP to normal space', () => {
    expect(normalizeText('a\u00a0b', cfg()).text).toBe('a b');
  });
  it('normalizes CRLF to LF and collapses blank lines', () => {
    expect(normalizeText('a\r\n\r\n\r\n\r\nb', cfg()).text).toBe('a\n\nb');
  });
  it('applies case folding only when enabled', () => {
    expect(normalizeText('Hello', cfg({ ignoreCase: false })).text).toBe('Hello');
    expect(normalizeText('Hello', cfg({ ignoreCase: true })).text).toBe('hello');
  });
  it('strips numbers when ignoreNumbers is set', () => {
    expect(normalizeText('Price 1,299 today', cfg({ ignoreNumbers: true })).text).toBe(
      'Price today',
    );
  });
  it('strips ISO dates when ignoreDates is set', () => {
    expect(normalizeText('Updated 2024-01-02 ok', cfg({ ignoreDates: true })).text).toBe(
      'Updated ok',
    );
  });
  it('applies user ignore patterns', () => {
    expect(normalizeText('id=abc keep', cfg({ ignorePatterns: ['id=\\w+'] })).text).toBe('keep');
  });
  it('truncates to the byte cap and flags it', () => {
    const big = 'x'.repeat(300);
    const r = normalizeText(big, cfg({ maxSnapshotBytes: 100 }));
    expect(r.truncated).toBe(true);
    expect(r.text.length).toBe(100);
  });
});
