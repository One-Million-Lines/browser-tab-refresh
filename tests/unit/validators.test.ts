import { describe, it, expect } from 'vitest';
import { validateImport, validateRegex, validateSelector } from '@/shared/validators';
import { isExtensionMessage } from '@/shared/messages';

describe('validateRegex', () => {
  it('accepts valid patterns and flags', () => {
    expect(validateRegex('\\d+', 'gi').ok).toBe(true);
  });
  it('rejects invalid flags', () => {
    expect(validateRegex('x', 'zz').ok).toBe(false);
  });
  it('rejects invalid patterns', () => {
    expect(validateRegex('(', '').ok).toBe(false);
  });
});

describe('validateSelector', () => {
  it('accepts valid selectors', () => {
    expect(validateSelector('div.card > a[href]').ok).toBe(true);
  });
  it('rejects malformed selectors', () => {
    expect(validateSelector('div..').ok).toBe(false);
  });
});

describe('validateImport', () => {
  it('rejects non-JSON', () => {
    expect(validateImport('not json').ok).toBe(false);
  });
  it('strips unknown keys from settings', () => {
    const json = JSON.stringify({ settings: { globalMuteSound: true, evil: 'x', defaults: { intervalMs: 5000, hacker: 1 } } });
    const res = validateImport(json);
    expect(res.ok).toBe(true);
    expect(res.data?.settings).toBeDefined();
    expect((res.data!.settings as any).evil).toBeUndefined();
    expect((res.data!.settings!.defaults as any).hacker).toBeUndefined();
    expect(res.data!.settings!.globalMuteSound).toBe(true);
  });
  it('imports profiles array', () => {
    const json = JSON.stringify({ profiles: [{ id: 'p1', name: 'x' }] });
    const res = validateImport(json);
    expect(res.data?.profiles?.length).toBe(1);
  });
  it('rejects empty payloads', () => {
    expect(validateImport('{}').ok).toBe(false);
  });
});

describe('message validation', () => {
  it('accepts known message shapes', () => {
    expect(isExtensionMessage({ type: 'GET_ALL_JOBS' })).toBe(true);
  });
  it('rejects unknown types and non-objects', () => {
    expect(isExtensionMessage({ type: 'HACK' })).toBe(false);
    expect(isExtensionMessage(null)).toBe(false);
    expect(isExtensionMessage('x')).toBe(false);
  });
});
