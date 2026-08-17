import type {
  ActionConfig,
  InteractionConfig,
  MonitorConfig,
  RefreshConfig,
  ScheduleConfig,
  Settings,
  TargetPolicy,
} from './models';
import {
  DEFAULT_BULK_STAGGER_MS,
  DEFAULT_NAVIGATION_TIMEOUT_MS,
  DEFAULT_QUIET_PERIOD_MS,
  DEFAULT_RETRY_COUNT,
  DEFAULT_SETTLE_DELAY_MS,
  RETENTION_DEFAULTS,
  SCHEMA_VERSION,
} from './constants';
import { defaultNormalization } from './normalization';

/** Factory defaults so new jobs, settings, and configs stay consistent. */

export function defaultSettings(): Settings {
  return {
    schemaVersion: SCHEMA_VERSION,
    defaults: {
      intervalMs: 60_000,
      bypassCache: false,
      randomInterval: false,
      settleDelayMs: DEFAULT_SETTLE_DELAY_MS,
      navigationTimeoutMs: DEFAULT_NAVIGATION_TIMEOUT_MS,
      retryCount: DEFAULT_RETRY_COUNT,
      bulkStaggerMs: DEFAULT_BULK_STAGGER_MS,
      pauseWhileTyping: true,
      protectModifiedForms: true,
      quietPeriodMs: DEFAULT_QUIET_PERIOD_MS,
      stopOnOriginChange: true,
      stopOnCaptchaLogin: true,
      ignoreWhitespace: true,
      ignoreCase: false,
      stableChecksRequired: 1,
      desktopNotification: true,
      sound: false,
      focusTabOnAlert: false,
      stopRefreshOnMatch: true,
      autoClick: false,
    },
    retention: { ...RETENTION_DEFAULTS },
    privacy: { redactQueryAndFragment: true },
    globalMuteSound: false,
    urlRules: [],
  };
}

export function defaultSchedule(settings: Settings): ScheduleConfig {
  return {
    mode: settings.defaults.randomInterval ? 'random' : 'fixed',
    timerMode: 'standard',
    intervalMs: settings.defaults.intervalMs,
    minIntervalMs: Math.max(30_000, Math.round(settings.defaults.intervalMs / 2)),
    maxIntervalMs: settings.defaults.intervalMs,
    activityPolicy: 'always',
  };
}

export function defaultRefresh(settings: Settings): RefreshConfig {
  return {
    bypassCache: settings.defaults.bypassCache,
    settleDelayMs: settings.defaults.settleDelayMs,
    navigationTimeoutMs: settings.defaults.navigationTimeoutMs,
    retryCount: settings.defaults.retryCount,
    bulkStaggerMs: settings.defaults.bulkStaggerMs,
  };
}

export function defaultInteraction(settings: Settings): InteractionConfig {
  return {
    pauseWhileTyping: settings.defaults.pauseWhileTyping,
    protectModifiedForms: settings.defaults.protectModifiedForms,
    quietPeriodMs: settings.defaults.quietPeriodMs,
    pauseOnMedia: false,
  };
}

export function defaultActions(settings: Settings): ActionConfig {
  return {
    onMatch: settings.defaults.stopRefreshOnMatch ? 'notify_stop' : 'notify_continue',
    desktopNotification: settings.defaults.desktopNotification,
    sound: settings.defaults.sound,
    focusTab: settings.defaults.focusTabOnAlert,
    highlight: true,
    autoClick: false,
  };
}

export function defaultTargetPolicy(url: string, settings: Settings): TargetPolicy {
  return {
    urlPolicy: 'exact',
    originalUrlWithoutHash: url,
    stopOnOriginChange: settings.defaults.stopOnOriginChange,
  };
}

export function newMonitor(): MonitorConfig {
  return {
    id: crypto.randomUUID(),
    target: { kind: 'element' },
    extraction: { mode: 'text' },
    normalization: defaultNormalization(),
    conditions: [],
    conditionMode: 'all',
    baselineMode: 'rolling',
    stableChecksRequired: 1,
    consecutiveMatches: 0,
    alertLatched: false,
  };
}
