import type { UrlMatchMode, TargetPolicy } from './models';
import { BLOCKED_URL_SCHEMES, UNSUPPORTED_HOST_PATTERNS } from './constants';

/**
 * URL helpers: support detection, wildcard matching, redirect policy, and
 * privacy redaction. All parsing is defensive because URLs come from tabs and
 * imported config.
 */

export function safeParseUrl(url: string | undefined): URL | null {
  if (!url) return null;
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

export interface SupportResult {
  supported: boolean;
  reason?: string;
}

/** Whether AutoRefreshPage may script/monitor a URL. Reloads are less strict. */
export function isSupportedUrl(url: string | undefined): SupportResult {
  const parsed = safeParseUrl(url);
  if (!parsed) return { supported: false, reason: 'This page has no valid web address.' };

  const scheme = parsed.protocol.toLowerCase();
  if (BLOCKED_URL_SCHEMES.includes(scheme)) {
    return {
      supported: false,
      reason: 'Chrome does not allow extensions to refresh or inspect this page.',
    };
  }
  if (scheme !== 'http:' && scheme !== 'https:' && scheme !== 'file:') {
    return {
      supported: false,
      reason: 'Chrome does not allow extensions to refresh or inspect this page.',
    };
  }
  for (const re of UNSUPPORTED_HOST_PATTERNS) {
    if (re.test(parsed.hostname)) {
      return {
        supported: false,
        reason: 'Chrome does not allow extensions to run on this page.',
      };
    }
  }
  return { supported: true };
}

/** Origin match pattern usable for optional host permission requests. */
export function originPattern(url: string): string | null {
  const parsed = safeParseUrl(url);
  if (!parsed) return null;
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  return `${parsed.protocol}//${parsed.hostname}/*`;
}

export function sameOrigin(a: string | undefined, b: string | undefined): boolean {
  const pa = safeParseUrl(a);
  const pb = safeParseUrl(b);
  if (!pa || !pb) return false;
  return pa.origin === pb.origin;
}

export function stripHash(url: string): string {
  const parsed = safeParseUrl(url);
  if (!parsed) return url;
  parsed.hash = '';
  return parsed.toString();
}

/** Converts a user wildcard (using `*`) into an anchored, safe RegExp. */
export function wildcardToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, (ch) => (ch === '*' ? '\u0000' : '\\' + ch));
  const withWildcards = escaped.replace(/\u0000/g, '.*');
  return new RegExp('^' + withWildcards + '$', 'i');
}

export function matchesUrlRule(url: string, mode: UrlMatchMode, pattern: string): boolean {
  const parsed = safeParseUrl(url);
  if (!parsed) return false;
  switch (mode) {
    case 'exact':
      return stripHash(url) === stripHash(pattern);
    case 'origin':
      return safeParseUrl(pattern)?.origin === parsed.origin;
    case 'origin_path': {
      const base = safeParseUrl(pattern);
      if (!base) return false;
      return parsed.origin === base.origin && parsed.pathname.startsWith(base.pathname);
    }
    case 'wildcard':
      try {
        return wildcardToRegExp(pattern).test(url);
      } catch {
        return false;
      }
    default:
      return false;
  }
}

export type RedirectDecision = 'continue' | 'follow' | 'pause';

/**
 * Evaluates a navigation URL against a job's redirect policy (spec 7.5).
 *   - hash-only change: continue
 *   - same-origin path/query change: follow if policy allows, else pause
 *   - origin change: pause unless follow_permitted
 */
export function evaluateRedirect(policy: TargetPolicy, newUrl: string): RedirectDecision {
  const original = policy.originalUrlWithoutHash;
  const oldParsed = safeParseUrl(original);
  const newParsed = safeParseUrl(newUrl);
  if (!oldParsed || !newParsed) return 'pause';

  const newNoHash = stripHash(newUrl);
  if (newNoHash === original) return 'continue';

  if (oldParsed.origin === newParsed.origin) {
    // Same origin, different path/query.
    if (policy.urlPolicy === 'exact') return 'pause';
    return 'follow';
  }

  // Origin changed.
  if (policy.urlPolicy === 'follow_permitted' && !policy.stopOnOriginChange) return 'follow';
  return 'pause';
}

/** Redacts query and fragment for privacy-preserving history storage. */
export function redactUrl(url: string): string {
  const parsed = safeParseUrl(url);
  if (!parsed) return '';
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
}

/** Login/CAPTCHA heuristic based on URL only (title/text checked in content). */
export function looksLikeAuthUrl(url: string): boolean {
  const parsed = safeParseUrl(url);
  if (!parsed) return false;
  const s = (parsed.pathname + parsed.search).toLowerCase();
  return /(?:\b|\/)(login|signin|sign-in|auth|sso|captcha|challenge|verify|account\/login)(?:\b|\/|$)/.test(
    s,
  );
}
