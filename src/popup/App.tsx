import { useEffect, useMemo, useState } from 'preact/hooks';
import type { CurrentTabState, ScheduleConfig, TimerMode } from '../shared/models';
import type { CreateJobInput } from '../shared/messages';
import {
  INTERVAL_PRESETS,
  STANDARD_MIN_INTERVAL_MS,
} from '../shared/constants';
import {
  controlJob,
  createJob,
  getCurrentTabState,
  openDashboard,
  requestHostPermission,
  startPicker,
} from '../ui/client';
import { formatDuration, formatClock, statusLabel, statusTone, jobSummary, monitorSummary } from '../ui/format';

type Unit = 'seconds' | 'minutes' | 'hours';
const UNIT_MS: Record<Unit, number> = { seconds: 1000, minutes: 60_000, hours: 3_600_000 };
const FEEDBACK_API_URL = 'https://api.onemillionlines.com/api/extension-feedback';
const FEEDBACK_EXTENSION = 'browser-tab-refresh';
const FEEDBACK_VERSION = '1.1.0';
type FeedbackType = 'bug' | 'suggestion' | 'praise' | 'other';

export function App() {
  const [state, setState] = useState<CurrentTabState | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    const s = await getCurrentTabState();
    setState(s);
    setLoading(false);
  };

  useEffect(() => {
    void refresh();
  }, []);

  if (loading) return <div class="notice">Loading…</div>;
  if (!state) return <div class="notice">No active tab.</div>;

  return (
    <div>
      <Header state={state} />
      {!state.supported ? (
        <div class="notice">{state.unsupportedReason}</div>
      ) : state.job ? (
        <ActiveView state={state} onChange={refresh} />
      ) : (
        <SetupView state={state} onStarted={refresh} />
      )}
      <Footer />
    </div>
  );
}

function Header({ state }: { state: CurrentTabState }) {
  return (
    <div class="header">
      {state.favIconUrl ? <img src={state.favIconUrl} alt="" /> : <span style="width:20px" />}
      <div style="min-width:0;flex:1">
        <div class="title">{state.title || 'Current tab'}</div>
        <div class="host">{hostname(state.url)}</div>
      </div>
    </div>
  );
}

/* ------------------------------- setup view ------------------------------ */

function SetupView({ state, onStarted }: { state: CurrentTabState; onStarted: () => void }) {
  const [mode, setMode] = useState<'refresh' | 'monitor'>('refresh');
  const [presetMs, setPresetMs] = useState<number>(60_000);
  const [useCustom, setUseCustom] = useState(false);
  const [customVal, setCustomVal] = useState(1);
  const [customUnit, setCustomUnit] = useState<Unit>('minutes');
  const [random, setRandom] = useState(false);
  const [minVal, setMinVal] = useState(30);
  const [maxVal, setMaxVal] = useState(60);
  const [bypassCache, setBypassCache] = useState(false);
  const [target, setTarget] = useState<CreateJobInput['target']>('current');
  const [maxRefreshes, setMaxRefreshes] = useState<number | ''>('');
  const [activityPolicy, setActivityPolicy] = useState<'always' | 'active_only' | 'inactive_only'>('always');
  const [busy, setBusy] = useState(false);

  const intervalMs = useCustom ? customVal * UNIT_MS[customUnit] : presetMs;
  const isFast = !random && intervalMs < STANDARD_MIN_INTERVAL_MS;
  const randMin = minVal * 1000;
  const randMax = maxVal * 1000;
  const randFast = random && randMin < STANDARD_MIN_INTERVAL_MS;

  const start = async () => {
    setBusy(true);
    try {
      const timerMode: TimerMode = isFast || randFast ? 'fast_best_effort' : 'standard';
      const schedule: ScheduleConfig = random
        ? {
            mode: 'random',
            timerMode,
            minIntervalMs: randMin,
            maxIntervalMs: randMax,
            activityPolicy,
          }
        : {
            mode: 'fixed',
            timerMode,
            intervalMs,
            activityPolicy,
          };
      if (maxRefreshes) schedule.maxRefreshes = Number(maxRefreshes);
      const payload: CreateJobInput = {
        tabId: state.tabId,
        windowId: state.windowId,
        url: state.url!,
        title: state.title,
        favIconUrl: state.favIconUrl,
        schedule,
        refresh: { bypassCache },
        target,
      };
      await createJob(payload);
      if (target === 'current') {
        onStarted();
      } else {
        window.close();
      }
    } finally {
      setBusy(false);
    }
  };

  const startMonitor = async () => {
    if (!state.url) return;
    const granted = state.hasHostPermission || (await requestHostPermission(state.url));
    if (!granted) {
      alert('Site access was not granted. You can still use refresh-only mode.');
      return;
    }
    await startPicker(state.tabId);
    window.close();
  };

  return (
    <div>
      <div class="tabs">
        <button class={mode === 'refresh' ? 'active' : ''} onClick={() => setMode('refresh')}>
          Refresh
        </button>
        <button class={mode === 'monitor' ? 'active' : ''} onClick={() => setMode('monitor')}>
          Monitor
        </button>
      </div>

      {mode === 'monitor' ? (
        <div>
          <div class="notice" style="margin-bottom:12px">
            Watch a specific element for changes — a price, a status, a phrase, or a count. Nothing is
            sent anywhere.
          </div>
          <button class="btn primary" onClick={startMonitor}>
            Select element to monitor
          </button>
          <div class="hint">You'll be asked for access to this site so the page can be read locally.</div>
        </div>
      ) : (
        <div>
          {!random && (
            <div class="chips">
              {INTERVAL_PRESETS.map((p) => (
                <button
                  class={`chip ${!useCustom && presetMs === p.ms ? 'active' : ''}`}
                  onClick={() => {
                    setUseCustom(false);
                    setPresetMs(p.ms);
                  }}
                >
                  {p.label}
                  {p.fast && <span class="fast">fast</span>}
                </button>
              ))}
            </div>
          )}

          <div class="row">
            <label class="switch">
              <input type="checkbox" checked={random} onChange={(e) => setRandom((e.target as HTMLInputElement).checked)} />
              Random interval
            </label>
          </div>

          {random ? (
            <div class="row">
              <label class="field">
                Min (seconds)
                <input type="number" min={5} value={minVal} onInput={(e) => setMinVal(Number((e.target as HTMLInputElement).value))} />
              </label>
              <label class="field">
                Max (seconds)
                <input type="number" min={5} value={maxVal} onInput={(e) => setMaxVal(Number((e.target as HTMLInputElement).value))} />
              </label>
            </div>
          ) : (
            <div class="row">
              <label class="switch">
                <input type="checkbox" checked={useCustom} onChange={(e) => setUseCustom((e.target as HTMLInputElement).checked)} />
                Custom
              </label>
              {useCustom && (
                <>
                  <input type="number" min={1} value={customVal} onInput={(e) => setCustomVal(Number((e.target as HTMLInputElement).value))} />
                  <select value={customUnit} onChange={(e) => setCustomUnit((e.target as HTMLSelectElement).value as Unit)}>
                    <option value="seconds">seconds</option>
                    <option value="minutes">minutes</option>
                    <option value="hours">hours</option>
                  </select>
                </>
              )}
            </div>
          )}

          {(isFast || randFast) && (
            <div class="hint">
              Fast mode (under 30s) is best effort — inactive tabs, sleep, or throttling can delay it.
            </div>
          )}

          <label class="switch" style="margin-bottom:12px">
            <input type="checkbox" checked={bypassCache} onChange={(e) => setBypassCache((e.target as HTMLInputElement).checked)} />
            Hard reload (bypass cache)
          </label>

          <button class="btn primary" onClick={start} disabled={busy}>
            {busy ? 'Starting…' : 'Start auto refresh'}
          </button>

          <button class="btn block ghost" style="margin-top:8px" onClick={() => setMode('monitor')}>
            Monitor part of page…
          </button>

          <details class="disclosure">
            <summary>Advanced options</summary>
            <label class="field" style="margin-bottom:10px">
              Apply to
              <select value={target} onChange={(e) => setTarget((e.target as HTMLSelectElement).value as CreateJobInput['target'])}>
                <option value="current">This tab</option>
                <option value="same_domain">All tabs on this site</option>
                <option value="window">All tabs in this window</option>
                <option value="all">All browser tabs</option>
              </select>
            </label>
            <label class="field" style="margin-bottom:10px">
              Refresh only when tab is
              <select value={activityPolicy} onChange={(e) => setActivityPolicy((e.target as HTMLSelectElement).value as any)}>
                <option value="always">Always</option>
                <option value="active_only">Active (focused)</option>
                <option value="inactive_only">Inactive (background)</option>
              </select>
            </label>
            <label class="field">
              Stop after N refreshes (optional)
              <input
                type="number"
                min={1}
                value={maxRefreshes}
                placeholder="unlimited"
                onInput={(e) => {
                  const v = (e.target as HTMLInputElement).value;
                  setMaxRefreshes(v ? Number(v) : '');
                }}
              />
            </label>
          </details>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ active view ------------------------------ */

function ActiveView({ state, onChange }: { state: CurrentTabState; onChange: () => void }) {
  const job = state.job!;
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const remaining = useMemo(() => {
    if (job.runtime.scheduledAt) return Math.max(0, job.runtime.scheduledAt - now);
    return state.approxNextRunInMs ?? 0;
  }, [job, now, state]);

  const paused = job.status === 'paused';
  const monitor = monitorSummary(job);

  const act = async (action: 'pause' | 'resume' | 'stop' | 'refresh_now') => {
    await controlJob(job.id, action);
    onChange();
  };

  const snooze = async (ms: number) => {
    await controlJob(job.id, 'refresh_now', ms);
    onChange();
  };

  return (
    <div>
      <div class={`countdown ${statusTone(job.status)}`}>
        {paused ? 'Paused' : job.status === 'matched' ? '⚑' : formatDuration(remaining)}
      </div>
      <div class={`status ${statusTone(job.status)}`}>{statusLabel(job.status)}</div>

      <div class="meta">
        <div class="line"><span>Schedule</span><span>{jobSummary(job)}</span></div>
        <div class="line"><span>Last refresh</span><span>{formatClock(job.runtime.lastCompletedAt)}</span></div>
        <div class="line">
          <span>Refreshes</span>
          <span>
            {job.counters.refreshCount}
            {job.schedule.maxRefreshes ? ` / ${job.schedule.maxRefreshes}` : ''}
          </span>
        </div>
        {monitor && (
          <div class="line"><span>Watching</span><span style="max-width:200px;text-align:right">{monitor}</span></div>
        )}
      </div>

      <div class="btn-row">
        <button class="btn" onClick={() => act('refresh_now')}>Refresh now</button>
        <button class="btn" onClick={() => act(paused ? 'resume' : 'pause')}>{paused ? 'Resume' : 'Pause'}</button>
        <button class="btn danger" onClick={() => act('stop')}>Stop</button>
      </div>

      <div class="snooze">
        <button class="btn" onClick={() => snooze(5 * 60_000)}>Snooze 5m</button>
        <button class="btn" onClick={() => snooze(15 * 60_000)}>15m</button>
        <button class="btn" onClick={() => snooze(60 * 60_000)}>1h</button>
      </div>
    </div>
  );
}

function Footer() {
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  return (
    <>
      <div class="footer">
        <span class="badge-local">● Local only</span>
        <div class="footer-links">
          <a href="#" onClick={(e) => { e.preventDefault(); setFeedbackOpen(true); }}>
            Feedback
          </a>
          <a href="#" onClick={(e) => { e.preventDefault(); void openDashboard(); }}>
            Dashboard & history
          </a>
        </div>
      </div>
      {feedbackOpen && <FeedbackModal onClose={() => setFeedbackOpen(false)} />}
    </>
  );
}

function FeedbackModal({ onClose }: { onClose: () => void }) {
  const [type, setType] = useState<FeedbackType>('bug');
  const [description, setDescription] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const submit = async () => {
    const text = description.trim();
    if (!text) {
      setError('Please describe your feedback.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch(FEEDBACK_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          extension: FEEDBACK_EXTENSION,
          version: FEEDBACK_VERSION,
          type,
          description: text,
          honeypot,
          timestamp: new Date().toISOString(),
        }),
      });
      if (!response.ok) throw new Error('Request failed');
      setSuccess(true);
      setDescription('');
      setHoneypot('');
    } catch {
      setError('Could not send feedback. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div class="feedback-modal" onClick={(e) => { if (e.currentTarget === e.target) onClose(); }}>
      <div class="feedback-card">
        <div class="feedback-head">
          <div>
            <div class="title">Send feedback</div>
            <div class="host">Help improve AutoRefreshPage</div>
          </div>
          <button class="btn ghost" onClick={onClose}>Close</button>
        </div>
        {success ? (
          <div class="notice">
            Thanks — your feedback was sent.
          </div>
        ) : (
          <>
            <label class="field">
              Feedback type
              <select value={type} onChange={(e) => setType((e.target as HTMLSelectElement).value as FeedbackType)}>
                <option value="bug">Bug report</option>
                <option value="suggestion">Suggestion</option>
                <option value="praise">Praise</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label class="field">
              Description
              <textarea
                class="feedback-textarea"
                placeholder="Describe your feedback…"
                maxLength={2000}
                value={description}
                onInput={(e) => setDescription((e.target as HTMLTextAreaElement).value)}
              />
            </label>
            <label class="feedback-honeypot" aria-hidden="true">
              Leave this empty
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onInput={(e) => setHoneypot((e.target as HTMLInputElement).value)}
              />
            </label>
            {error && <div class="feedback-error">{error}</div>}
          </>
        )}
        <div class="feedback-actions">
          {success ? (
            <button class="btn primary" onClick={onClose}>Done</button>
          ) : (
            <>
              <button class="btn ghost" onClick={onClose} disabled={submitting}>Cancel</button>
              <button class="btn primary" onClick={submit} disabled={submitting}>
                {submitting ? 'Sending…' : 'Send feedback'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function hostname(url?: string): string {
  if (!url) return '';
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}
