/**
 * Central constants for AutoRefreshPage. All timing, storage keys, defaults, and
 * limits live here so behavior stays consistent across contexts.
 */

/** Current storage schema version. Bump when adding a migration. */
export const SCHEMA_VERSION = 1;

/** Minimum reliable standard-mode interval (Chrome throttles alarms below this). */
export const STANDARD_MIN_INTERVAL_MS = 30_000;

/** Fast (best-effort) mode range. */
export const FAST_MIN_INTERVAL_MS = 5_000;
export const FAST_MAX_INTERVAL_MS = 29_000;

/** Absolute floor to guard against nonsense config. */
export const ABSOLUTE_MIN_INTERVAL_MS = 1_000;

/** Default per-monitor normalized snapshot cap (100 KB). */
export const MAX_SNAPSHOT_BYTES = 100 * 1024;

/** Cap each stored history value (10 KB). */
export const HISTORY_VALUE_CAP_BYTES = 10 * 1024;

/** Diff computation caps. */
export const DIFF_VALUE_CAP_BYTES = 10 * 1024;
export const DIFF_TIME_BUDGET_MS = 50;

/** Default floating-point comparison tolerance. */
export const DEFAULT_FLOAT_TOLERANCE = 0.000001;

/** Alarm name prefix; one one-shot alarm per standard job. */
export const ALARM_PREFIX = 'AutoRefreshPage:job:';

/** Housekeeping alarm (badge refresh / retention). */
export const HOUSEKEEPING_ALARM = 'AutoRefreshPage:housekeeping';

export const HOUSEKEEPING_PERIOD_MINUTES = 1;

/** Storage keys. */
export const STORAGE_KEYS = {
  meta: 'meta',
  settings: 'settings',
  jobsIndex: 'jobs:index',
  job: (id: string) => `job:${id}`,
  profilesIndex: 'profiles:index',
  profile: (id: string) => `profile:${id}`,
  historyIndex: 'history:index',
  historyChunk: (n: number) => `history:chunk:${n}`,
  permissionsOrigins: 'permissions:origins',
} as const;

/** Number of history events kept per storage chunk. */
export const HISTORY_CHUNK_SIZE = 100;

/** Interval preset chips shown in the popup (ms). Fast presets are flagged. */
export interface IntervalPreset {
  label: string;
  ms: number;
  fast: boolean;
}

export const INTERVAL_PRESETS: IntervalPreset[] = [
  { label: '5s', ms: 5_000, fast: true },
  { label: '10s', ms: 10_000, fast: true },
  { label: '30s', ms: 30_000, fast: false },
  { label: '1m', ms: 60_000, fast: false },
  { label: '5m', ms: 300_000, fast: false },
  { label: '15m', ms: 900_000, fast: false },
  { label: '30m', ms: 1_800_000, fast: false },
  { label: '1h', ms: 3_600_000, fast: false },
];

/** Default navigation timeout. */
export const DEFAULT_NAVIGATION_TIMEOUT_MS = 45_000;

/** Default settle delay after "complete" before extraction. */
export const DEFAULT_SETTLE_DELAY_MS = 1_500;

/** Default retry count for transient failures. */
export const DEFAULT_RETRY_COUNT = 2;

/** Retry backoff delays (ms) applied on transient errors. */
export const RETRY_BACKOFF_MS = [5_000, 15_000];

/** Default stagger between bulk reloads. */
export const DEFAULT_BULK_STAGGER_MS = 500;
export const MAX_BULK_STAGGER_MS = 5_000;

/** Confirm before applying bulk operations above this tab count. */
export const BULK_CONFIRM_THRESHOLD = 10;

/** Max concurrent job creations in a bulk operation. */
export const BULK_CONCURRENCY = 5;

/** Default interaction quiet period. */
export const DEFAULT_QUIET_PERIOD_MS = 15_000;

/** Selector-recovery confidence thresholds. */
export const RECOVERY_MIN_CONFIDENCE = 0.85;
export const RECOVERY_MIN_MARGIN = 0.15;

/** Auto-click safety. */
export const AUTO_CLICK_COOLDOWN_MS = 30_000;

/** Delay considered "late" => record schedule_delayed. */
export function lateThresholdMs(intervalMs: number): number {
  return Math.max(60_000, intervalMs * 0.25);
}

/** History retention defaults. */
export const RETENTION_DEFAULTS = {
  maxTotal: 500,
  maxPerJob: 100,
  maxAgeMs: 30 * 24 * 60 * 60 * 1000,
};

export const RETENTION_MAX_TOTAL_LIMIT = 5_000;

/** MutationObserver debounce for live mode. */
export const LIVE_DEBOUNCE_MS = 500;

/** Selector retry when absent (dynamic pages). */
export const SELECTOR_RETRY_INTERVAL_MS = 500;
export const SELECTOR_RETRY_MAX_MS = 5_000;

/** URL schemes we refuse to touch. */
export const BLOCKED_URL_SCHEMES = [
  'javascript:',
  'data:',
  'chrome:',
  'chrome-extension:',
  'edge:',
  'about:',
  'view-source:',
  'devtools:',
  'chrome-search:',
  'chrome-untrusted:',
];

/** Hostnames/paths that cannot be scripted (web stores, etc.). */
export const UNSUPPORTED_HOST_PATTERNS = [
  /^chrome\.google\.com$/i,
  /^chromewebstore\.google\.com$/i,
  /^microsoftedge\.microsoft\.com$/i,
  /^addons\.mozilla\.org$/i,
];

/** High-risk phrases that block auto-click targets (English + a few locales). */
export const AUTO_CLICK_BLOCK_PHRASES = [
  'pay',
  'purchase',
  'buy now',
  'place order',
  'checkout',
  'order now',
  'delete',
  'remove account',
  'confirm transfer',
  'submit payment',
  // German / French / Spanish / Italian
  'bezahlen',
  'kaufen',
  'löschen',
  'payer',
  'acheter',
  'supprimer',
  'pagar',
  'comprar',
  'eliminar',
  'pagare',
  'acquista',
];

/** Notification id prefix. */
export const NOTIFICATION_PREFIX = 'AutoRefreshPage:alert:';

/** Extension overlay host id — used to exclude our own nodes from selectors. */
export const OVERLAY_HOST_ID = '__autorefreshpage_overlay__';
export const PICKER_HOST_ID = '__autorefreshpage_picker__';
