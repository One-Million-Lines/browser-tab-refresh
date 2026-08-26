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
import { t } from '../shared/i18n';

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

const OPS_BY_MODE: Record<ExtractionMode, { op: ConditionOperator; labelKey: string; input: 'none' | 'text' | 'number' }[]> = {
  text: [
    { op: 'text_any_change', labelKey: 'opChangesAtAll', input: 'none' },
    { op: 'text_contains', labelKey: 'opContains', input: 'text' },
    { op: 'text_not_contains', labelKey: 'opNoLongerContains', input: 'text' },
    { op: 'text_equals', labelKey: 'opEquals', input: 'text' },
    { op: 'text_appears', labelKey: 'opPhraseAppears', input: 'text' },
    { op: 'text_disappears', labelKey: 'opPhraseDisappears', input: 'text' },
    { op: 'text_matches_regex', labelKey: 'opMatchesRegex', input: 'text' },
  ],
  number: [
    { op: 'num_any_change', labelKey: 'opChangesAtAll', input: 'none' },
    { op: 'num_increases', labelKey: 'opIncreases', input: 'none' },
    { op: 'num_decreases', labelKey: 'opDecreases', input: 'none' },
    { op: 'num_greater_than', labelKey: 'opGoesAbove', input: 'number' },
    { op: 'num_less_than', labelKey: 'opDropsBelow', input: 'number' },
    { op: 'num_crosses_above', labelKey: 'opCrossesAbove', input: 'number' },
    { op: 'num_crosses_below', labelKey: 'opCrossesBelow', input: 'number' },
    { op: 'num_changes_by_pct', labelKey: 'opChangesByAtLeastPct', input: 'number' },
  ],
  existence: [
    { op: 'element_appears', labelKey: 'opAppears', input: 'none' },
    { op: 'element_disappears', labelKey: 'opDisappears', input: 'none' },
  ],
  count: [
    { op: 'count_changes', labelKey: 'opChanges', input: 'none' },
    { op: 'count_increases', labelKey: 'opIncreases', input: 'none' },
    { op: 'count_decreases', labelKey: 'opDecreases', input: 'none' },
    { op: 'count_greater_than', labelKey: 'opIsAbove', input: 'number' },
    { op: 'count_less_than', labelKey: 'opIsBelow', input: 'number' },
  ],
  attribute: [
    { op: 'text_any_change', labelKey: 'opChangesAtAll', input: 'none' },
    { op: 'text_equals', labelKey: 'opEquals', input: 'text' },
    { op: 'text_contains', labelKey: 'opContains', input: 'text' },
  ],
  html: [{ op: 'text_any_change', labelKey: 'opChangesAtAll', input: 'none' }],
};

const VALUE_LABEL_KEYS: Record<ExtractionMode, string> = {
  text: 'valueText',
  number: 'valueNumberPrice',
  existence: 'valueExists',
  count: 'valueCount',
  attribute: 'valueAttribute',
  html: 'valueInnerHtml',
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
            ? t('previewParsedNumber', [String(v.number), v.raw ?? ''])
            : v.kind === 'boolean'
              ? v.bool
                ? t('previewElementPresent')
                : t('previewElementAbsent')
              : v.kind === 'count'
                ? t('previewMatchingElements', String(v.count))
                : t('quotedText', (v.text ?? '').slice(0, 200)),
        );
      } else {
        setPreview(t('previewReadFailed', res?.error ?? t('unknown')));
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
  const reviewSentence = buildReview({ mode, opLabel: t(opDef.labelKey), condValue, intervalMs, liveMode, onMatch });

  return (
    <div class="panel">
      <div class="banner">
        {t('selectedOn')} <b>{host(pending.url)}</b>: <code>{pending.descriptor?.cssSelector}</code>{' '}
        {pending.matchCount > 1 && <span class="tone-alert">{t('matchesElements', String(pending.matchCount))}</span>}
      </div>

      <div class="wizard-steps">
        {['wizardStepValue', 'wizardStepCondition', 'wizardStepFrequency', 'wizardStepAlert', 'wizardStepReview'].map((key, i) => (
          <span class={`step ${step === i + 1 ? 'active' : ''}`}>{i + 1}. {t(key)}</span>
        ))}
      </div>

      {step === 1 && (
        <div>
          <h2>{t('wizardWatchQuestion')}</h2>
          <div class="chips" style="margin-bottom:12px">
            {(Object.keys(VALUE_LABEL_KEYS) as ExtractionMode[])
              .filter((m) => m !== 'html')
              .map((m) => (
                <button class={`chip ${mode === m ? 'active' : ''}`} onClick={() => setMode(m)}>
                  {t(VALUE_LABEL_KEYS[m])}
                </button>
              ))}
          </div>
          {mode === 'attribute' && (
            <label class="field">
              {t('attributeName')}
              <input value={attributeName} onInput={(e) => setAttributeName((e.target as HTMLInputElement).value)} />
            </label>
          )}
          <div class="preview">{t('sampleValue', pending.sampleText ? `“${pending.sampleText.slice(0, 160)}”` : t('emptyValue'))}</div>
          <button class="btn" onClick={runPreview} disabled={busy}>{t('testOnPage')}</button>
          {preview && <div class="preview" style="margin-top:10px">{preview}</div>}
        </div>
      )}

      {step === 2 && (
        <div>
          <h2>{t('wizardAlertWhen')}</h2>
          <label class="field">
            {t('condition')}
            <select value={op} onChange={(e) => setOp((e.target as HTMLSelectElement).value as ConditionOperator)}>
              {ops.map((o) => (
                <option value={o.op}>{t(o.labelKey)}</option>
              ))}
            </select>
          </label>
          {opDef.input !== 'none' && (
            <label class="field">
              {opDef.input === 'number' ? t('value') : t('text')}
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
              {t('ignoreCapitalization')}
            </label>
          )}
          <label class="field">
            {t('baseline')}
            <select value={baselineMode} onChange={(e) => setBaselineMode((e.target as HTMLSelectElement).value as any)}>
              <option value="rolling">{t('baselinePrevious')}</option>
              <option value="original">{t('baselineFirst')}</option>
            </select>
          </label>
          <label class="field">
            {t('stableChecks')}
            <input type="number" min={1} max={5} value={stableChecks} onInput={(e) => setStableChecks(Number((e.target as HTMLInputElement).value))} />
          </label>
        </div>
      )}

      {step === 3 && (
        <div>
          <h2>{t('wizardFrequencyQuestion')}</h2>
          <label class="switch">
            <input type="checkbox" checked={liveMode} onChange={(e) => setLiveMode((e.target as HTMLInputElement).checked)} />
            {t('watchLive')}
          </label>
          {!liveMode && (
            <div class="chips">
              {INTERVAL_PRESETS.filter((p) => !p.fast).map((p) => (
                <button class={`chip ${intervalMs === p.ms ? 'active' : ''}`} onClick={() => setIntervalMs(p.ms)}>
                  {intervalPresetLabel(p.ms)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {step === 4 && (
        <div>
          <h2>{t('wizardOnChange')}</h2>
          <label class="field">
            {t('refreshBehavior')}
            <select value={onMatch} onChange={(e) => setOnMatch((e.target as HTMLSelectElement).value as ActionConfig['onMatch'])}>
              <option value="notify_stop">{t('notifyStop')}</option>
              <option value="notify_pause">{t('notifyPause')}</option>
              <option value="notify_continue">{t('notifyContinue')}</option>
            </select>
          </label>
          <label class="switch">
            <input type="checkbox" checked={notify} onChange={(e) => setNotify((e.target as HTMLInputElement).checked)} />
            {t('showDesktopNotification')}
          </label>
          <label class="switch">
            <input type="checkbox" checked={sound} onChange={(e) => setSound((e.target as HTMLInputElement).checked)} />
            {t('playLocalSound')}
          </label>
          <label class="switch">
            <input type="checkbox" checked={focus} onChange={(e) => setFocus((e.target as HTMLInputElement).checked)} />
            {t('focusThisTab')}
          </label>
        </div>
      )}

      {step === 5 && (
        <div>
          <h2>{t('review')}</h2>
          <div class="review">{reviewSentence}</div>
          <div class="muted" style="margin-bottom:12px">{t('reviewPrivacy')}</div>
        </div>
      )}

      <div class="btn-row" style="margin-top:16px">
        {step > 1 && <button class="btn" onClick={() => setStep(step - 1)}>{t('back')}</button>}
        <span class="spacer" />
        <button class="btn ghost" onClick={onDone}>{t('cancel')}</button>
        {step < 5 ? (
          <button class="btn primary" onClick={() => setStep(step + 1)}>{t('next')}</button>
        ) : (
          <button class="btn primary" onClick={create} disabled={busy}>
            {busy ? t('creating') : t('startMonitoring')}
          </button>
        )}
      </div>
    </div>
  );
}

function buildReview(o: {
  mode: ExtractionMode;
  opLabel: string;
  condValue: string;
  intervalMs: number;
  liveMode: boolean;
  onMatch: ActionConfig['onMatch'];
}): string {
  const freq = o.liveMode
    ? t('reviewFreqLive')
    : t('reviewFreqReload', humanInterval(o.intervalMs));
  const valueWord =
    o.mode === 'number'
      ? t('reviewValueNumber')
      : o.mode === 'count'
        ? t('reviewValueCount')
        : o.mode === 'existence'
          ? t('reviewValueElement')
          : t('reviewValueText');
  const cond = `${o.opLabel}${o.condValue ? ` ${o.condValue}` : ''}`;
  const after =
    o.onMatch === 'notify_stop'
      ? t('reviewAfterStop')
      : o.onMatch === 'notify_pause'
        ? t('reviewAfterPause')
        : t('reviewAfterContinue');
  return t('reviewSentence', [freq, valueWord, cond, after]);
}

function humanInterval(ms: number): string {
  if (ms % 3_600_000 === 0) return t('durationHoursLong', String(ms / 3_600_000));
  if (ms % 60_000 === 0) return t('durationMinutesLong', String(ms / 60_000));
  return t('durationSecondsLong', String(Math.round(ms / 1000)));
}

function intervalPresetLabel(ms: number): string {
  switch (ms) {
    case 30_000:
      return t('preset30s');
    case 60_000:
      return t('preset1m');
    case 300_000:
      return t('preset5m');
    case 900_000:
      return t('preset15m');
    case 1_800_000:
      return t('preset30m');
    case 3_600_000:
      return t('preset1h');
    default:
      return humanInterval(ms);
  }
}

function host(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
