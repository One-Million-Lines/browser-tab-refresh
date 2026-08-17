import { describe, it, expect } from 'vitest';
import {
  wildcardToRegExp,
  matchesUrlRule,
  evaluateRedirect,
  isSupportedUrl,
  redactUrl,
  looksLikeAuthUrl,
  originPattern,
} from '@/shared/url-rules';
import type { TargetPolicy } from '@/shared/models';

describe('url support', () => {
  it('accepts http/https', () => {
    expect(isSupportedUrl('https://example.com/a').supported).toBe(true);
  });
  it('rejects chrome and web store pages', () => {
    expect(isSupportedUrl('chrome://settings').supported).toBe(false);
    expect(isSupportedUrl('https://chromewebstore.google.com/x').supported).toBe(false);
  });
  it('builds an origin pattern', () => {
    expect(originPattern('https://a.com/x?y')).toBe('https://a.com/*');
  });
});

describe('wildcard matching', () => {
  it('matches with * across segments', () => {
    const re = wildcardToRegExp('https://*.example.com/*');
    expect(re.test('https://shop.example.com/item')).toBe(true);
    expect(re.test('https://example.org/')).toBe(false);
  });
  it('escapes regex metacharacters', () => {
    const re = wildcardToRegExp('https://a.com/x+y');
    expect(re.test('https://a.com/x+y')).toBe(true);
    expect(re.test('https://a.com/xy')).toBe(false);
  });
  it('matches url rule modes', () => {
    expect(matchesUrlRule('https://a.com/p?q', 'origin', 'https://a.com/other')).toBe(true);
    expect(matchesUrlRule('https://a.com/p/x', 'origin_path', 'https://a.com/p')).toBe(true);
    expect(matchesUrlRule('https://a.com/p', 'exact', 'https://a.com/p#h')).toBe(true);
  });
});

describe('redirect policy', () => {
  const policy = (over: Partial<TargetPolicy> = {}): TargetPolicy => ({
    urlPolicy: 'same_origin',
    originalUrlWithoutHash: 'https://a.com/page',
    stopOnOriginChange: true,
    ...over,
  });

  it('continues on hash-only change', () => {
    expect(evaluateRedirect(policy(), 'https://a.com/page#section')).toBe('continue');
  });
  it('follows same-origin path change when allowed', () => {
    expect(evaluateRedirect(policy(), 'https://a.com/other')).toBe('follow');
  });
  it('pauses on same-origin change when policy is exact', () => {
    expect(evaluateRedirect(policy({ urlPolicy: 'exact' }), 'https://a.com/other')).toBe('pause');
  });
  it('pauses on origin change by default', () => {
    expect(evaluateRedirect(policy(), 'https://b.com/page')).toBe('pause');
  });
  it('follows cross-origin only with follow_permitted and no stop flag', () => {
    expect(
      evaluateRedirect(policy({ urlPolicy: 'follow_permitted', stopOnOriginChange: false }), 'https://b.com/x'),
    ).toBe('follow');
  });
});

describe('privacy + heuristics', () => {
  it('redacts query and fragment', () => {
    expect(redactUrl('https://a.com/p?token=secret#x')).toBe('https://a.com/p');
  });
  it('flags login/captcha urls', () => {
    expect(looksLikeAuthUrl('https://a.com/account/login')).toBe(true);
    expect(looksLikeAuthUrl('https://a.com/products')).toBe(false);
  });
});
