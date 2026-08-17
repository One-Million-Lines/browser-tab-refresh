import type {
  ActionConfig,
  CurrentTabState,
  ElementDescriptor,
  ExtractedValue,
  ExtractionConfig,
  HistoryEvent,
  InteractionConfig,
  MonitorConfig,
  NormalizationConfig,
  RefreshJob,
  ScheduleConfig,
  Settings,
} from './models';

/**
 * Discriminated-union messaging protocol. Every message crossing a context
 * boundary is validated with `isExtensionMessage` before use; content-script
 * messages are additionally checked against sender tab and job generation in
 * the service worker.
 */

export interface CreateJobInput {
  tabId: number;
  windowId: number;
  url: string;
  title?: string;
  favIconUrl?: string;
  name?: string;
  schedule: ScheduleConfig;
  refresh?: Partial<import('./models').RefreshConfig>;
  interaction?: Partial<InteractionConfig>;
  monitor?: MonitorConfig;
  actions?: Partial<ActionConfig>;
  target?: 'current' | 'same_domain' | 'selected' | 'window' | 'all';
  selectedTabIds?: number[];
}

export type JobPatch = Partial<
  Pick<RefreshJob, 'name' | 'schedule' | 'refresh' | 'interaction' | 'monitor' | 'actions' | 'targetPolicy'>
>;

export interface PickerResult {
  tabId: number;
  descriptor: ElementDescriptor;
  sampleText: string;
  sampleNumber?: number;
  matchCount: number;
}

export interface ExtractionRequest {
  jobId: string;
  generation: number;
  monitor: MonitorConfig;
}

export interface ExtractionResult {
  jobId: string;
  ok: boolean;
  value?: ExtractedValue;
  error?: string;
  matchCount?: number;
  recoveredSelector?: string;
}

export interface InteractionState {
  tabId: number;
  typing: boolean;
  modifiedForm: boolean;
  mediaPlaying: boolean;
  lastInteractionAt: number;
}

export type JobControlAction = 'pause' | 'resume' | 'stop' | 'refresh_now' | 'reset_baseline';

export type ExtensionMessage =
  | { type: 'GET_CURRENT_TAB_STATE' }
  | { type: 'GET_ALL_JOBS' }
  | { type: 'GET_SETTINGS' }
  | { type: 'UPDATE_SETTINGS'; patch: Partial<Settings> }
  | { type: 'GET_HISTORY'; jobId?: string; limit?: number }
  | { type: 'CLEAR_HISTORY'; jobId?: string }
  | { type: 'CREATE_JOB'; payload: CreateJobInput }
  | { type: 'UPDATE_JOB'; jobId: string; patch: JobPatch }
  | { type: 'CONTROL_JOB'; jobId: string; action: JobControlAction; snoozeMs?: number }
  | { type: 'DELETE_JOB'; jobId: string }
  | { type: 'START_PICKER'; tabId: number }
  | { type: 'CANCEL_PICKER'; tabId: number }
  | { type: 'PICKER_RESULT'; payload: PickerResult }
  | { type: 'PICKER_CANCELLED'; tabId: number }
  | { type: 'PREVIEW_EXTRACTION'; tabId: number; monitor: MonitorConfig }
  | { type: 'EXTRACT'; payload: ExtractionRequest }
  | { type: 'EXTRACTION_RESULT'; payload: ExtractionResult }
  | { type: 'INTERACTION_STATE'; payload: InteractionState }
  | { type: 'GET_INTERACTION_STATE' }
  | { type: 'FAST_TIMER_DUE'; jobId: string; generation: number }
  | { type: 'ARM_FAST_TIMER'; jobId: string; generation: number; delayMs: number }
  | { type: 'STOP_FAST_TIMER'; jobId: string }
  | {
      type: 'CONFIGURE_MONITOR';
      jobId: string;
      generation: number;
      monitor?: MonitorConfig;
      interaction?: InteractionConfig;
      liveMode?: boolean;
    }
  | { type: 'STOP_MONITOR_CONTENT'; jobId: string }
  | { type: 'AUTO_CLICK'; descriptor: ElementDescriptor }
  | { type: 'LIVE_CHANGE'; payload: ExtractionResult }
  | { type: 'REQUEST_HOST_PERMISSION'; origin: string }
  | { type: 'HIGHLIGHT_ELEMENT'; tabId: number; descriptor: ElementDescriptor }
  | { type: 'EXPORT_DATA'; scope: 'config' | 'history' | 'all' | 'history_csv' }
  | { type: 'IMPORT_DATA'; json: string }
  | { type: 'GET_PROFILES' }
  | { type: 'SAVE_PROFILE'; fromJobId?: string; name: string }
  | { type: 'DELETE_PROFILE'; profileId: string }
  | { type: 'APPLY_PROFILE'; profileId: string }
  | { type: 'OPEN_DASHBOARD'; section?: string }
  | { type: 'PLAY_SOUND'; soundId: string };

/* ---------------------------- response shapes ---------------------------- */

export interface CurrentTabStateResponse {
  ok: true;
  state: CurrentTabState;
}
export interface JobsResponse {
  ok: true;
  jobs: RefreshJob[];
}
export interface HistoryResponse {
  ok: true;
  events: HistoryEvent[];
}
export interface GenericOkResponse {
  ok: true;
  [k: string]: unknown;
}
export interface ErrorResponse {
  ok: false;
  error: string;
}

export type MessageResponse =
  | CurrentTabStateResponse
  | JobsResponse
  | HistoryResponse
  | GenericOkResponse
  | ErrorResponse;

const VALID_TYPES = new Set([
  'GET_CURRENT_TAB_STATE',
  'GET_ALL_JOBS',
  'GET_SETTINGS',
  'UPDATE_SETTINGS',
  'GET_HISTORY',
  'CLEAR_HISTORY',
  'CREATE_JOB',
  'UPDATE_JOB',
  'CONTROL_JOB',
  'DELETE_JOB',
  'START_PICKER',
  'CANCEL_PICKER',
  'PICKER_RESULT',
  'PICKER_CANCELLED',
  'PREVIEW_EXTRACTION',
  'EXTRACT',
  'EXTRACTION_RESULT',
  'INTERACTION_STATE',
  'GET_INTERACTION_STATE',
  'FAST_TIMER_DUE',
  'ARM_FAST_TIMER',
  'STOP_FAST_TIMER',
  'CONFIGURE_MONITOR',
  'STOP_MONITOR_CONTENT',
  'AUTO_CLICK',
  'LIVE_CHANGE',
  'REQUEST_HOST_PERMISSION',
  'HIGHLIGHT_ELEMENT',
  'EXPORT_DATA',
  'IMPORT_DATA',
  'GET_PROFILES',
  'SAVE_PROFILE',
  'DELETE_PROFILE',
  'APPLY_PROFILE',
  'OPEN_DASHBOARD',
  'PLAY_SOUND',
]);

/** Structural validation: message is an object with a known `type` string. */
export function isExtensionMessage(msg: unknown): msg is ExtensionMessage {
  if (typeof msg !== 'object' || msg === null) return false;
  const t = (msg as { type?: unknown }).type;
  return typeof t === 'string' && VALID_TYPES.has(t);
}

/** Convenience wrapper for popup/dashboard to talk to the service worker. */
export async function sendMessage<T = MessageResponse>(msg: ExtensionMessage): Promise<T> {
  return (await chrome.runtime.sendMessage(msg)) as T;
}

export type { ExtractionConfig, NormalizationConfig };
