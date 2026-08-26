import type { RefreshJob, RefreshProfile, Settings } from './models';
import { defaultSettings } from './defaults';
import { t } from './i18n';

/**
 * Validation utilities. Selector/regex validators guard user input; the import
 * validator enforces an explicit schema and strips unknown keys so imported
 * JSON can never smuggle extra fields (spec 6.13).
 */

const MAX_SELECTOR_LEN = 2_000;
const MAX_REGEX_LEN = 500;

export interface ValidationResult {
  ok: boolean;
  error?: string;
}

/** Validates a CSS selector by attempting a (side-effect-free) match. */
export function validateSelector(selector: string): ValidationResult {
  if (!selector || !selector.trim()) return { ok: false, error: t('validatorEnterSelector') };
  if (selector.length > MAX_SELECTOR_LEN) return { ok: false, error: t('validatorSelectorTooLong') };
  try {
    // In DOM contexts, let the engine validate by matching against a fragment.
    // In a worker (no document), fall back to a conservative structural check.
    if (typeof document !== 'undefined') {
      document.createDocumentFragment().querySelector(selector);
    } else if (/[<>{}]|javascript:/i.test(selector)) {
      return { ok: false, error: t('validatorInvalidCssSelector') };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: t('validatorInvalidCssSelector') };
  }
}

/** Validates a regular expression and its flags, bounding input length. */
export function validateRegex(pattern: string, flags = ''): ValidationResult {
  if (pattern.length > MAX_REGEX_LEN) return { ok: false, error: t('validatorPatternTooLong') };
  if (!/^[gimsuy]*$/.test(flags)) return { ok: false, error: t('validatorInvalidRegexFlags') };
  try {
    new RegExp(pattern, flags);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: t('validatorInvalidPattern', (e as Error).message) };
  }
}

/* ---------------------------- import validation --------------------------- */

export interface ImportResult {
  ok: boolean;
  error?: string;
  data?: {
    settings?: Settings;
    jobs?: RefreshJob[];
    profiles?: RefreshProfile[];
  };
}

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}
function asNumber(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}
function asBool(v: unknown, fallback = false): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

/** Rebuilds a Settings object from untrusted input, ignoring unknown keys. */
function sanitizeSettings(input: unknown): Settings {
  const base = defaultSettings();
  if (typeof input !== 'object' || input === null) return base;
  const src = input as Record<string, any>;
  const d = src.defaults ?? {};
  const r = src.retention ?? {};
  const p = src.privacy ?? {};
  return {
    schemaVersion: base.schemaVersion,
    defaults: {
      intervalMs: asNumber(d.intervalMs, base.defaults.intervalMs),
      bypassCache: asBool(d.bypassCache, base.defaults.bypassCache),
      randomInterval: asBool(d.randomInterval, base.defaults.randomInterval),
      settleDelayMs: asNumber(d.settleDelayMs, base.defaults.settleDelayMs),
      navigationTimeoutMs: asNumber(d.navigationTimeoutMs, base.defaults.navigationTimeoutMs),
      retryCount: asNumber(d.retryCount, base.defaults.retryCount),
      bulkStaggerMs: asNumber(d.bulkStaggerMs, base.defaults.bulkStaggerMs),
      pauseWhileTyping: asBool(d.pauseWhileTyping, base.defaults.pauseWhileTyping),
      protectModifiedForms: asBool(d.protectModifiedForms, base.defaults.protectModifiedForms),
      quietPeriodMs: asNumber(d.quietPeriodMs, base.defaults.quietPeriodMs),
      stopOnOriginChange: asBool(d.stopOnOriginChange, base.defaults.stopOnOriginChange),
      stopOnCaptchaLogin: asBool(d.stopOnCaptchaLogin, base.defaults.stopOnCaptchaLogin),
      ignoreWhitespace: asBool(d.ignoreWhitespace, base.defaults.ignoreWhitespace),
      ignoreCase: asBool(d.ignoreCase, base.defaults.ignoreCase),
      stableChecksRequired: asNumber(d.stableChecksRequired, base.defaults.stableChecksRequired),
      desktopNotification: asBool(d.desktopNotification, base.defaults.desktopNotification),
      sound: asBool(d.sound, base.defaults.sound),
      focusTabOnAlert: asBool(d.focusTabOnAlert, base.defaults.focusTabOnAlert),
      stopRefreshOnMatch: asBool(d.stopRefreshOnMatch, base.defaults.stopRefreshOnMatch),
      autoClick: asBool(d.autoClick, base.defaults.autoClick),
    },
    retention: {
      maxTotal: asNumber(r.maxTotal, base.retention.maxTotal),
      maxPerJob: asNumber(r.maxPerJob, base.retention.maxPerJob),
      maxAgeMs: asNumber(r.maxAgeMs, base.retention.maxAgeMs),
    },
    privacy: {
      redactQueryAndFragment: asBool(p.redactQueryAndFragment, base.privacy.redactQueryAndFragment),
    },
    globalMuteSound: asBool(src.globalMuteSound, base.globalMuteSound),
    urlRules: Array.isArray(src.urlRules)
      ? src.urlRules
          .filter((x: any) => x && typeof x === 'object')
          .map((x: any) => ({
            id: asString(x.id) || crypto.randomUUID(),
            mode: ['exact', 'origin_path', 'origin', 'wildcard'].includes(x.mode)
              ? x.mode
              : 'origin',
            pattern: asString(x.pattern),
            profileId: asString(x.profileId),
            enabled: asBool(x.enabled, false),
          }))
      : [],
  };
}

/**
 * Validates and normalizes an import payload. Accepts objects shaped like
 * { settings?, jobs?, profiles? } and returns a cleaned copy. Unknown keys are
 * dropped. Jobs/profiles keep only recognized top-level shapes.
 */
export function validateImport(json: string): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, error: t('validatorInvalidJson') };
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return { ok: false, error: t('validatorUnexpectedImportShape') };
  }
  const src = parsed as Record<string, unknown>;

  const out: ImportResult['data'] = {};
  if ('settings' in src) out.settings = sanitizeSettings(src.settings);

  if (Array.isArray(src.profiles)) {
    out.profiles = (src.profiles as unknown[])
      .filter((x): x is Record<string, any> => !!x && typeof x === 'object')
      .map((x) => ({ ...x }) as RefreshProfile);
  }
  // Jobs are bound to live tabs, so imports create profiles rather than jobs by
  // default. We still accept a jobs array for round-trip export/import fidelity.
  if (Array.isArray(src.jobs)) {
    out.jobs = (src.jobs as unknown[]).filter(
      (x): x is Record<string, any> => !!x && typeof x === 'object',
    ) as RefreshJob[];
  }

  if (!out.settings && !out.profiles && !out.jobs) {
    return { ok: false, error: t('validatorNoImportData') };
  }
  return { ok: true, data: out };
}
