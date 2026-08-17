/**
 * Data model for AutoRefreshPage. These types are shared by every extension
 * context. Persisted objects carry a `schemaVersion` for forward migration.
 */

/* --------------------------------- Jobs --------------------------------- */

export type JobStatus =
  | 'draft'
  | 'scheduled'
  | 'running'
  | 'waiting_for_load'
  | 'settling'
  | 'checking'
  | 'postponed'
  | 'paused'
  | 'matched'
  | 'error'
  | 'stopped'
  | 'orphaned';

export type TimerMode = 'standard' | 'fast_best_effort';

export interface ScheduleConfig {
  mode: 'fixed' | 'random';
  timerMode: TimerMode;
  intervalMs?: number;
  minIntervalMs?: number;
  maxIntervalMs?: number;
  startAt?: number;
  stopAt?: number;
  maxRefreshes?: number;
  activityPolicy: 'always' | 'active_only' | 'inactive_only';
}

export interface RefreshConfig {
  bypassCache: boolean;
  settleDelayMs: number;
  navigationTimeoutMs: number;
  retryCount: number;
  bulkStaggerMs: number;
}

export interface TargetPolicy {
  urlPolicy: 'exact' | 'same_origin' | 'follow_permitted';
  originalUrlWithoutHash: string;
  stopOnOriginChange: boolean;
}

export interface InteractionConfig {
  pauseWhileTyping: boolean;
  protectModifiedForms: boolean;
  quietPeriodMs: number;
  pauseOnMedia: boolean;
}

/* ------------------------------ Monitoring ------------------------------ */

export interface ElementDescriptor {
  cssSelector: string;
  fallbackSelectors: string[];
  tagName: string;
  stableId?: string;
  stableAttributes: Record<string, string>;
  textFingerprint?: string;
  ancestorFingerprint?: string;
  originalMatchCount: number;
  frame: 'top';
  shadowPath?: string[];
}

export type MonitorTargetKind = 'element' | 'selector' | 'page_text';

export interface MonitorTarget {
  kind: MonitorTargetKind;
  descriptor?: ElementDescriptor;
  cssSelector?: string;
}

export type ExtractionMode =
  | 'text'
  | 'number'
  | 'existence'
  | 'count'
  | 'attribute'
  | 'html';

export interface NumberParseConfig {
  decimalSeparator?: '.' | ',' | 'auto';
  thousandsSeparator?: '.' | ',' | ' ' | "'" | 'auto' | 'none';
  stripCurrency?: boolean;
  multiplier?: number;
  regexGroup?: string;
}

export interface ExtractionConfig {
  mode: ExtractionMode;
  attributeName?: string;
  useTextContent?: boolean;
  number?: NumberParseConfig;
}

export interface NormalizationConfig {
  ignoreWhitespace: boolean;
  ignoreCase: boolean;
  ignoreNumbers: boolean;
  ignoreDates: boolean;
  ignorePatterns: string[];
  minChangeChars?: number;
  maxSnapshotBytes: number;
}

export type ConditionOperator =
  // text
  | 'text_any_change'
  | 'text_equals'
  | 'text_not_equals'
  | 'text_contains'
  | 'text_not_contains'
  | 'text_starts_with'
  | 'text_ends_with'
  | 'text_appears'
  | 'text_disappears'
  | 'text_matches_regex'
  | 'text_changes_by_chars'
  // presence / count
  | 'element_appears'
  | 'element_disappears'
  | 'count_changes'
  | 'count_increases'
  | 'count_decreases'
  | 'count_equals'
  | 'count_greater_than'
  | 'count_less_than'
  | 'count_crosses_above'
  | 'count_crosses_below'
  // numeric
  | 'num_any_change'
  | 'num_increases'
  | 'num_decreases'
  | 'num_equals'
  | 'num_not_equals'
  | 'num_greater_than'
  | 'num_greater_equal'
  | 'num_less_than'
  | 'num_less_equal'
  | 'num_crosses_above'
  | 'num_crosses_below'
  | 'num_changes_by_abs'
  | 'num_changes_by_pct';

export interface MonitorCondition {
  id: string;
  operator: ConditionOperator;
  /** Numeric or count threshold / delta. */
  value?: number;
  /** Text expected value / substring / pattern. */
  text?: string;
  /** Regex flags for regex operators. */
  regexFlags?: string;
  wholeWord?: boolean;
  /** Numeric equality tolerance. */
  tolerance?: number;
}

export type ExtractedValueKind = 'text' | 'number' | 'boolean' | 'count';

export interface ExtractedValue {
  kind: ExtractedValueKind;
  /** Normalized text (present for text/attribute/html). */
  text?: string;
  /** Parsed number (present for number mode). */
  number?: number;
  /** Raw text before number parse. */
  raw?: string;
  /** Boolean for existence. */
  bool?: boolean;
  /** Count for count mode. */
  count?: number;
  /** True if snapshot truncated to cap. */
  truncated?: boolean;
  /** Match count of the selector at capture time. */
  matchCount?: number;
  capturedAt: number;
}

export interface MonitorConfig {
  id: string;
  target: MonitorTarget;
  extraction: ExtractionConfig;
  normalization: NormalizationConfig;
  conditions: MonitorCondition[];
  conditionMode: 'all' | 'any';
  baselineMode: 'rolling' | 'original';
  baseline?: ExtractedValue;
  previous?: ExtractedValue;
  stableChecksRequired: number;
  consecutiveMatches: number;
  alertLatched: boolean;
  cooldownMs?: number;
  lastAlertAt?: number;
  /** Live MutationObserver mode instead of reload-based checks. */
  liveMode?: boolean;
  /** Selector state after a recovery attempt. */
  needsAttention?: boolean;
}

/* -------------------------------- Actions ------------------------------- */

export interface ActionConfig {
  onMatch: 'notify_continue' | 'notify_pause' | 'notify_stop';
  desktopNotification: boolean;
  sound: boolean;
  soundId?: string;
  focusTab: boolean;
  highlight: boolean;
  autoClick: boolean;
  autoClickTarget?: ElementDescriptor;
}

/* ------------------------------- Counters ------------------------------- */

export interface JobCounters {
  refreshCount: number;
  successfulRefreshes: number;
  failedRefreshes: number;
  alertCount: number;
  errorCount: number;
}

export interface SerializedError {
  code: string;
  message: string;
  at: number;
}

export interface PersistedRuntime {
  scheduledAt?: number;
  lastStartedAt?: number;
  lastCompletedAt?: number;
  postponedUntil?: number;
  snoozeUntil?: number;
  cycleId?: string;
  retryAttempt?: number;
  lastError?: SerializedError;
}

export interface RefreshJob {
  schemaVersion: number;
  id: string;
  generation: number;
  name: string;
  tabId: number;
  windowId: number;
  createdUrl: string;
  expectedOrigin: string;
  currentUrl?: string;
  pageTitle?: string;
  favIconUrl?: string;
  status: JobStatus;
  schedule: ScheduleConfig;
  refresh: RefreshConfig;
  targetPolicy: TargetPolicy;
  interaction: InteractionConfig;
  monitor?: MonitorConfig;
  actions: ActionConfig;
  counters: JobCounters;
  runtime: PersistedRuntime;
  createdAt: number;
  updatedAt: number;
}

/* ------------------------------- Profiles ------------------------------- */

export interface MonitorTemplate {
  extraction: ExtractionConfig;
  normalization: NormalizationConfig;
  conditions: MonitorCondition[];
  conditionMode: 'all' | 'any';
  baselineMode: 'rolling' | 'original';
  stableChecksRequired: number;
  cooldownMs?: number;
}

export interface RefreshProfile {
  schemaVersion: number;
  id: string;
  name: string;
  schedule: ScheduleConfig;
  refresh: RefreshConfig;
  interaction: InteractionConfig;
  actions: ActionConfig;
  monitorTemplate?: MonitorTemplate;
  createdAt: number;
  updatedAt: number;
}

/* ------------------------------ URL rules ------------------------------- */

export type UrlMatchMode = 'exact' | 'origin_path' | 'origin' | 'wildcard';

export interface UrlRule {
  id: string;
  mode: UrlMatchMode;
  pattern: string;
  profileId: string;
  enabled: boolean;
}

/* -------------------------------- History ------------------------------- */

export type HistoryEventType =
  | 'job_created'
  | 'job_started'
  | 'job_paused'
  | 'job_resumed'
  | 'job_stopped'
  | 'refresh_initiated'
  | 'refresh_completed'
  | 'refresh_failed'
  | 'refresh_delayed'
  | 'baseline_created'
  | 'baseline_reset'
  | 'change_detected'
  | 'condition_matched'
  | 'condition_cleared'
  | 'notification_shown'
  | 'notification_clicked'
  | 'selector_recovered'
  | 'selector_failed'
  | 'autoclick_attempted'
  | 'autoclick_succeeded'
  | 'autoclick_failed'
  | 'permission_granted'
  | 'permission_revoked'
  | 'error';

export interface HistoryEvent {
  id: string;
  type: HistoryEventType;
  jobId?: string;
  monitorId?: string;
  at: number;
  url?: string;
  pageTitle?: string;
  oldValue?: string;
  newValue?: string;
  oldNumber?: number;
  newNumber?: number;
  diffSummary?: string;
  conditionResult?: boolean;
  message?: string;
  actionResults?: string[];
}

/* ------------------------------- Settings ------------------------------- */

export interface Settings {
  schemaVersion: number;
  defaults: {
    intervalMs: number;
    bypassCache: boolean;
    randomInterval: boolean;
    settleDelayMs: number;
    navigationTimeoutMs: number;
    retryCount: number;
    bulkStaggerMs: number;
    pauseWhileTyping: boolean;
    protectModifiedForms: boolean;
    quietPeriodMs: number;
    stopOnOriginChange: boolean;
    stopOnCaptchaLogin: boolean;
    ignoreWhitespace: boolean;
    ignoreCase: boolean;
    stableChecksRequired: number;
    desktopNotification: boolean;
    sound: boolean;
    focusTabOnAlert: boolean;
    stopRefreshOnMatch: boolean;
    autoClick: boolean;
  };
  retention: {
    maxTotal: number;
    maxPerJob: number;
    maxAgeMs: number;
  };
  privacy: {
    redactQueryAndFragment: boolean;
  };
  globalMuteSound: boolean;
  urlRules: UrlRule[];
}

export interface Meta {
  schemaVersion: number;
  installedAt: number;
  lastMigratedAt?: number;
}

/* ---------------------------- Runtime views ----------------------------- */

/** Compact state the popup renders for the active tab. */
export interface CurrentTabState {
  tabId: number;
  windowId: number;
  url?: string;
  title?: string;
  favIconUrl?: string;
  supported: boolean;
  unsupportedReason?: string;
  hasHostPermission: boolean;
  job?: RefreshJob;
  approxNextRunInMs?: number;
}
