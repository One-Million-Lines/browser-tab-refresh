import type { NumberParseConfig } from './models';

/**
 * Locale-aware numeric/price parser. Handles grouped thousands and either
 * decimal separator, auto-detecting when not overridden. Supports:
 *   $1,299.95   1.299,95 €   CHF 1'299.00   12 500   -3.5%
 */

export interface NumberParseResult {
  value: number | null;
  raw: string;
  /** True when the source text carried a trailing percent sign. */
  percent: boolean;
}

/** Whitespace + apostrophe grouping characters (Swiss, thin-space, NBSP...). */
const GROUP_WS = /[\s\u00a0\u202f'\u2019\u2018`]/g;

/** A numeric token: optional sign, then digits with separators. */
const NUMERIC_TOKEN =
  /[-+]?\d[\d.,\s\u00a0\u202f'\u2019\u2018`]*\d|[-+]?\d/;

function extractToken(input: string): string | null {
  const m = NUMERIC_TOKEN.exec(input);
  return m ? m[0] : null;
}

function interpret(tokenRaw: string, cfg: NumberParseConfig): number | null {
  let token = tokenRaw.trim();
  let neg = false;
  if (token[0] === '-') {
    neg = true;
    token = token.slice(1);
  } else if (token[0] === '+') {
    token = token.slice(1);
  }

  // Canonicalize all grouping whitespace/apostrophes to a single space.
  token = token.replace(GROUP_WS, ' ');

  const hasDot = token.includes('.');
  const hasComma = token.includes(',');

  const forcedDecimal =
    cfg.decimalSeparator && cfg.decimalSeparator !== 'auto' ? cfg.decimalSeparator : null;
  const forcedThousands =
    cfg.thousandsSeparator && cfg.thousandsSeparator !== 'auto' ? cfg.thousandsSeparator : null;

  let decimalSep: string | null = null;

  if (forcedDecimal) {
    decimalSep = forcedDecimal;
  } else if (forcedThousands === 'none') {
    decimalSep = hasDot ? '.' : hasComma ? ',' : null;
  } else if (forcedThousands === '.' || forcedThousands === ',') {
    decimalSep = forcedThousands === '.' ? ',' : '.';
  } else if (hasDot && hasComma) {
    // The last-occurring of the two is the decimal separator.
    decimalSep = token.lastIndexOf('.') > token.lastIndexOf(',') ? '.' : ',';
  } else if (hasDot || hasComma) {
    const sep = hasDot ? '.' : ',';
    const parts = token.split(sep);
    const occurrences = parts.length - 1;
    const digitsAfter = parts[parts.length - 1].replace(/\D/g, '').length;
    // One separator with a non-3-digit tail => decimal; otherwise grouping.
    if (occurrences === 1 && digitsAfter !== 3) decimalSep = sep;
    else decimalSep = null;
  }

  let cleaned = '';
  for (const ch of token) {
    if (ch >= '0' && ch <= '9') cleaned += ch;
    else if (decimalSep && ch === decimalSep) cleaned += '.';
    // group separators are dropped
  }
  if (cleaned === '' || cleaned === '.') return null;

  const value = Number.parseFloat(cleaned);
  if (!Number.isFinite(value)) return null;
  return neg ? -value : value;
}

export function parseNumber(input: string, cfg: NumberParseConfig = {}): NumberParseResult {
  const raw = input ?? '';
  let source = raw;

  if (cfg.regexGroup) {
    try {
      const m = new RegExp(cfg.regexGroup).exec(raw);
      if (m) source = m[1] ?? m[0];
    } catch {
      // invalid regex: fall back to full string
    }
  }

  const percent = /%/.test(source);
  const token = extractToken(source);
  if (token == null) return { value: null, raw, percent };

  let value = interpret(token, cfg);
  if (value == null) return { value: null, raw, percent };

  if (typeof cfg.multiplier === 'number' && Number.isFinite(cfg.multiplier)) {
    value *= cfg.multiplier;
  }
  return { value, raw, percent };
}
