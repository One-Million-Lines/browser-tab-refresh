import { useEffect, useState } from 'preact/hooks';
import type {
  ActionConfig,
  ConditionOperator,
  ExtractionMode,
  MonitorConfig,
} from '../shared/models';
import type { CreateJobInput } from '../shared/messages';
import { defaultNormalization } from '../shared/normalization';
import { INTERVAL_PRESETS } from '../shared/constants';
import { createJob, previewExtraction } from '../ui/client';

/** Pending picker payload stored by the service worker after an element pick. */
export interface PendingPicker {
  tabId: number;
  windowId: number;
  url: string;
  title?: string;
  favIconUrl?: string;
  descriptor: MonitorConfig['target']['descriptor'];
  sampleText: string;
  sampleNumber?: number;
  matchCount: number;
}

const OPS_BY_MODE: Record<ExtractionMode, { op: ConditionOperator; label: string; input: 'none' | 'text' | 'number' }[]> = {
  text: [
    { op: 'text_any_change', label: 'changes at all', input: 'none' },
    { op: 'text_contains', label: 'contains', input: 'text' },
    { op: 'text_not_contains', label: 'no longer contains', input: 'text' },
    { op: 'text_equals', label: 'equals', input: 'text' },
    { op: 'text_appears', label: 'a phrase appears', input: 'text' },
    { op: 'text_disappears', label: 'a phrase disappears', input: 'text' },
    { op: 'text_matches_regex', label: 'matches regex', input: 'text' },
  ],
  number: [
    { op: 'num_any_change', label: 'changes at all', input: 'none' },
    { op: 'num_increases', label: 'increases', input: 'none' },
    { op: 'num_decreases', label: 'decreases', input: 'none' },
    { op: 'num_greater_than', label: 'goes above', input: 'number' },
    { op: 'num_less_than', label: 'drops below', input: 'number' },
    { op: 'num_crosses_above', label: 'crosses above', input: 'number' },
    { op: 'num_crosses_below', label: 'crosses below', input: 'number' },
    { op: 'num_changes_by_pct', label: 'changes by at least (%)', input: 'number' },
  ],
  existence: [
    { op: 'element_appears', label: 'appears', input: 'none' },
    { op: 'element_disappears', label: 'disappears', input: 'none' },
  ],
  count: [
    { op: 'count_changes', label: 'changes', input: 'none' },
    { op: 'count_increases', label: 'increases', input: 'none' },
    { op: 'count_decreases', label: 'decreases', input: 'none' },
    { op: 'count_greater_than', label: 'is above', input: 'number' },
    { op: 'count_less_than', label: 'is below', input: 'number' },
  ],
  attribute: [
    { op: 'text_any_change', label: 'changes at all', input: 'none' },
    { op: 'text_equals', label: 'equals', input: 'text' },
    { op: 'text_contains', label: 'contains', input: 'text' },
  ],
  html: [{ op: 'text_any_change', label: 'changes at all', input: 'none' }],
};

const VALUE_LABELS: Record<ExtractionMode, string> = {
  text: 'Text',
  number: 'Number / price',
  existence: 'Whether it exists',
  count: 'How many match',
  attribute: 'An attribute',
  html: 'Inner HTML',
};

export function Wizard({ pending, onDone }: { pending: PendingPicker; onDone: () => void }) {
  const [step, setStep] = useState(1);
  const [mode, setMode] = useState<ExtractionMode>(pending.sampleNumber != null ? 'number' : 'text');
  const [attributeName, setAttributeName] = useState('href');
  const [op, setOp] = useState<ConditionOperator>('text_any_change');
  const [condValue, setCondValue] = useState('');
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [intervalMs, setIntervalMs] = useState(120_000);
  const [liveMode, setLiveMode] = useState(false);
  const [onMatch, setOnMatch] = useState<ActionConfig['onMatch']>('notify_stop');
  const [notify, setNotify] = useState(true);
  const [sound, setSound] = useState(false);
  const [focus, setFocus] = useState(false);
  const [stableChecks, setStableChecks] = useState(1);
  const [baselineMode, setBaselineMode] = useState<'rolling' | 'original'>('rolling');
  const [preview, setPreview] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const ops = OPS_BY_MODE[mode];
  useEffect(() => {
    if (!ops.some((o) => o.op === op)) setOp(ops[0].op);
  }, [mode]);

  const buildMonitor = (): MonitorConfig => {
    const norm = defaultNormalization();
    norm.ignoreCase = ignoreCase;
    const opDef = ops.find((o) => o.op === op)!;
    const cond = {
      id: crypto.randomUUID(),
      operator: op,
      ...(opDef.input === 'number' ? { value: Number(condValue) || 0 } : {}),
      ...(opDef.input === 'text' ? { text: condValue } : {}),
    };
    return {
      id: crypto.randomUUID(),
      target: { kind: 'element', descriptor: pending.descriptor, cssSelector: pending.descriptor?.cssSelector },
      extraction: { mode, attributeName: mode === 'attribute' ? attributeName : undefined },
      normalization: norm,
      conditions: [cond],
      conditionMode: 'all',
      baselineMode,
      stableChecksRequired: stableChecks,
      consecutiveMatches: 0,
      alertLatched: false,
      liveMode,
    };
  };

  const runPreview = async () => {
    setBusy(true);
    try {
      const res = await previewExtraction(pending.tabId, buildMonitor());
      if (res?.ok && res.value) {
        const v = res.value;
        setPreview(
          v.kind === 'number'
            ? `Parsed number: ${v.number} (from “${v.raw}”)`
            : v.kind === 'boolean'
              ? v.bool
                ? 'Element is present'
                : 'Element is absent'
              : v.kind === 'count'
                ? `${v.count} matching element(s)`
                : `“${(v.text ?? '').slice(0, 200)}”`,
        );
      } else {
        setPreview(`Could not read a value (${res?.error ?? 'unknown'}).`);
      }
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    setBusy(true);
    try {
      const monitor = buildMonitor();
      const actions: Partial<ActionConfig> = {
        onMatch,
        desktopNotification: notify,
        sound,
        focusTab: focus,
        highlight: true,
      };
      const payload: CreateJobInput = {
        tabId: pending.tabId,
        windowId: pending.windowId,
        url: pending.url,
        title: pending.title,
        favIconUrl: pending.favIconUrl,
        schedule: liveMode
          ? { mode: 'fixed', timerMode: 'standard', intervalMs: 300_000, activityPolicy: 'always' }
          : { mode: 'fixed', timerMode: 'standard', intervalMs, activityPolicy: 'always' },
        monitor,
        actions,
        target: 'current',
      };
      await createJob(payload);
      onDone();
    } finally {
      setBusy(false);
    }
  };

  const opDef = ops.find((o) => o.op === op) ?? ops[0];
  const reviewSentence = buildReview({ mode, op, opLabel: opDef.label, condValue, intervalMs, liveMode, onMatch });

  return (
    <div class="panel">
      <div class="banner">
        Selected on <b>{host(pending.url)}</b>: <code>{pending.descriptor?.cssSelector}</code>{' '}
        {pending.matchCount > 1 && <span class="tone-alert">· matches {pending.matchCount} elements</span>}
      </div>

      <div class="wizard-steps">
        {['Value', 'Condition', 'Frequency', 'Alert', 'Review'].map((s, i) => (
          <span class={`step ${step === i + 1 ? 'active' : ''}`}>{i + 1}. {s}</span>
        ))}
      </div>

      {step === 1 && (
        <div>
          <h2>What should I watch on this element?</h2>
          <div class="chips" style="margin-bottom:12px">
            {(Object.keys(VALUE_LABELS) as ExtractionMode[])
              .filter((m) => m !== 'html')
              .map((m) => (
                <button class={`chip ${mode === m ? 'active' : ''}`} onClick={() => setMode(m)}>
                  {VALUE_LABELS[m]}
                </button>
              ))}
          </div>
          {mode === 'attribute' && (
            <label class="field">
              Attribute name
              <input value={attributeName} onInput={(e) => setAttributeName((e.target as HTMLInputElement).value)} />
            </label>
          )}
          <div class="preview">Sample: {pending.sampleText ? `“${pending.sampleText.slice(0, 160)}”` : '(empty)'}</div>
          <button class="btn" onClick={runPreview} disabled={busy}>Test on page</button>
          {preview && <div class="preview" style="margin-top:10px">{preview}</div>}
        </div>
      )}

      {step === 2 && (
        <div>
          <h2>Alert me when the value…</h2>
          <label class="field">
            Condition
            <select value={op} onChange={(e) => setOp((e.target as HTMLSelectElement).value as ConditionOperator)}>
              {ops.map((o) => (
                <option value={o.op}>{o.label}</option>
              ))}
            </select>
          </label>
          {opDef.input !== 'none' && (
            <label class="field">
              {opDef.input === 'number' ? 'Value' : 'Text'}
              <input
                type={opDef.input === 'number' ? 'number' : 'text'}
                value={condValue}
                onInput={(e) => setCondValue((e.target as HTMLInputElement).value)}
              />
            </label>
          )}
          {(mode === 'text' || mode === 'attribute') && (
            <label class="switch">
              <input type="checkbox" checked={ignoreCase} onChange={(e) => setIgnoreCase((e.target as HTMLInputElement).checked)} />
              Ignore capitalization
            </label>
          )}
          <label class="field">
            Baseline
            <select value={baselineMode} onChange={(e) => setBaselineMode((e.target as HTMLSelectElement).value as any)}>
              <option value="rolling">Compare with the previous check</option>
              <option value="original">Compare with the first value</option>
            </select>
          </label>
          <label class="field">
            Require the condition to hold for N checks
            <input type="number" min={1} max={5} value={stableChecks} onInput={(e) => setStableChecks(Number((e.target as HTMLInputElement).value))} />
          </label>
        </div>
      )}

      {step === 3 && (
        <div>
          <h2>How often should I check?</h2>
          <label class="switch">
            <input type="checkbox" checked={liveMode} onChange={(e) => setLiveMode((e.target as HTMLInputElement).checked)} />
            Watch live without reloading (best for single-page apps)
          </label>
          {!liveMode && (
            <div class="chips">
              {INTERVAL_PRESETS.filter((p) => !p.fast).map((p) => (
                <button class={`chip ${intervalMs === p.ms ? 'active' : ''}`} onClick={() => setIntervalMs(p.ms)}>
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {step === 4 && (
        <div>
          <h2>When a change is detected…</h2>
          <label class="field">
            Refresh behavior
            <select value={onMatch} onChange={(e) => setOnMatch((e.target as HTMLSelectElement).value as ActionConfig['onMatch'])}>
              <option value="notify_stop">Notify me and stop refreshing</option>
              <option value="notify_pause">Notify me and pause</option>
              <option value="notify_continue">Notify me and keep refreshing</option>
            </select>
          </label>
          <label class="switch">
            <input type="checkbox" checked={notify} onChange={(e) => setNotify((e.target as HTMLInputElement).checked)} />
            Show a desktop notification
          </label>
          <label class="switch">
            <input type="checkbox" checked={sound} onChange={(e) => setSound((e.target as HTMLInputElement).checked)} />
            Play a local sound
          </label>
          <label class="switch">
            <input type="checkbox" checked={focus} onChange={(e) => setFocus((e.target as HTMLInputElement).checked)} />
            Focus this tab
          </label>
        </div>
      )}

      {step === 5 && (
        <div>
          <h2>Review</h2>
          <div class="review">{reviewSentence}</div>
          <div class="muted" style="margin-bottom:12px">Everything stays on this device. The first value becomes the baseline and never alerts.</div>
        </div>
      )}

      <div class="btn-row" style="margin-top:16px">
        {step > 1 && <button class="btn" onClick={() => setStep(step - 1)}>Back</button>}
        <span class="spacer" />
        <button class="btn ghost" onClick={onDone}>Cancel</button>
        {step < 5 ? (
          <button class="btn primary" onClick={() => setStep(step + 1)}>Next</button>
        ) : (
          <button class="btn primary" onClick={create} disabled={busy}>
            {busy ? 'Creating…' : 'Start monitoring'}
          </button>
        )}
      </div>
    </div>
  );
}

function buildReview(o: {
  mode: ExtractionMode;
  op: ConditionOperator;
  opLabel: string;
  condValue: string;
  intervalMs: number;
  liveMode: boolean;
  onMatch: ActionConfig['onMatch'];
}): string {
  const freq = o.liveMode ? 'Watch this element live and' : `Every ${humanInterval(o.intervalMs)}, reload this page and`;
  const valueWord =
    o.mode === 'number' ? 'the number' : o.mode === 'count' ? 'the match count' : o.mode === 'existence' ? 'the element' : 'the text';
  const cond = `${o.opLabel}${o.condValue ? ` ${o.condValue}` : ''}`;
  const after =
    o.onMatch === 'notify_stop'
      ? 'Stop refreshing after the alert.'
      : o.onMatch === 'notify_pause'
        ? 'Pause after the alert.'
        : 'Keep refreshing after the alert.';
  return `${freq} notify me when ${valueWord} ${cond}. ${after}`;
}

function humanInterval(ms: number): string {
  if (ms % 3_600_000 === 0) return `${ms / 3_600_000} hour(s)`;
  if (ms % 60_000 === 0) return `${ms / 60_000} minute(s)`;
  return `${Math.round(ms / 1000)} seconds`;
}

function host(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
