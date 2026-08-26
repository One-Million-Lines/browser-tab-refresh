import { useEffect, useState } from 'preact/hooks';
import type { HistoryEvent, RefreshJob, RefreshProfile, Settings } from '../shared/models';
import {
  applyProfile,
  clearHistory,
  controlJob,
  deleteJob,
  deleteProfile,
  downloadBlob,
  exportData,
  getAllJobs,
  getHistory,
  getProfiles,
  getSettings,
  importData,
  saveProfile,
  updateSettings,
} from '../ui/client';
import { formatClock, hostOf, jobSummary, monitorSummary, statusLabel, statusTone } from '../ui/format';
import { RELEASE_VERSION } from '../config';
import { Wizard, type PendingPicker } from './Wizard';
import { t } from '../shared/i18n';

type Section = 'jobs' | 'profiles' | 'history' | 'settings' | 'help' | 'about';

const SECTION_LABEL_KEYS: Record<Section, string> = {
  jobs: 'navJobs',
  profiles: 'navProfiles',
  history: 'navHistory',
  settings: 'navSettings',
  help: 'navHelp',
  about: 'navAbout',
};

export function App() {
  const [section, setSection] = useState<Section>('jobs');
  const [pending, setPending] = useState<PendingPicker | null>(null);

  useEffect(() => {
    document.title = t('dashboardPageTitle');
    void loadPending().then(setPending);
  }, []);

  const finishWizard = async () => {
    await clearPending();
    setPending(null);
    setSection('jobs');
  };

  return (
    <div class="wrap">
      <div class="topbar">
        <img src={chrome.runtime.getURL('icons/icon-48.png')} alt="" />
        <h1>{t('extShortName')}</h1>
        <span class="local">{t('localOnlyNoAccountNoServer')}</span>
      </div>

      {pending ? (
        <Wizard pending={pending} onDone={finishWizard} />
      ) : (
        <>
          <div class="nav">
            {(['jobs', 'profiles', 'history', 'settings', 'help', 'about'] as Section[]).map((s) => (
              <button class={section === s ? 'active' : ''} onClick={() => setSection(s)}>
                {t(SECTION_LABEL_KEYS[s])}
              </button>
            ))}
          </div>
          {section === 'jobs' && <JobsSection />}
          {section === 'profiles' && <ProfilesSection />}
          {section === 'history' && <HistorySection />}
          {section === 'settings' && <SettingsSection />}
          {section === 'help' && <HelpSection />}
          {section === 'about' && <AboutSection />}
        </>
      )}
    </div>
  );
}

/* -------------------------------- jobs ---------------------------------- */

function JobsSection() {
  const [jobs, setJobs] = useState<RefreshJob[]>([]);
  const load = async () => setJobs(await getAllJobs());
  useEffect(() => {
    void load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, []);

  const active = jobs.filter((j) => j.status !== 'stopped' && j.status !== 'orphaned');
  const ended = jobs.filter((j) => j.status === 'stopped' || j.status === 'orphaned');

  const act = async (id: string, action: 'pause' | 'resume' | 'stop' | 'refresh_now') => {
    await controlJob(id, action);
    await load();
  };
  const remove = async (id: string) => {
    await deleteJob(id);
    await load();
  };
  const asProfile = async (id: string) => {
    const name = prompt(t('promptProfileName'));
    if (name) await saveProfile(name, id);
  };

  return (
    <div class="panel">
      <h2>{t('activeJobs')}</h2>
      {active.length === 0 ? (
        <div class="empty">{t('noActiveJobs')}</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>{t('labelPage')}</th>
              <th>{t('labelStatus')}</th>
              <th>{t('labelSchedule')}</th>
              <th>{t('labelRefreshes')}</th>
              <th class="right">{t('labelActions')}</th>
            </tr>
          </thead>
          <tbody>
            {active.map((j) => (
              <tr>
                <td>
                  <div>{j.name}</div>
                  <div class="sub">{hostOf(j.currentUrl ?? j.createdUrl)}</div>
                  {monitorSummary(j) && <div class="sub">{t('watchingValue', monitorSummary(j) ?? '')}</div>}
                </td>
                <td><span class={`tag ${statusTone(j.status)}`}>{statusLabel(j.status)}</span></td>
                <td>{jobSummary(j)}</td>
                <td>
                  {j.counters.refreshCount}
                  {j.schedule.maxRefreshes ? ` / ${j.schedule.maxRefreshes}` : ''}
                  <div class="sub">{t('lastValue', formatClock(j.runtime.lastCompletedAt))}</div>
                </td>
                <td class="right">
                  <div class="btn-row" style="justify-content:flex-end">
                    <button class="btn sm" onClick={() => act(j.id, 'refresh_now')}>{t('refresh')}</button>
                    <button class="btn sm" onClick={() => act(j.id, j.status === 'paused' ? 'resume' : 'pause')}>
                      {j.status === 'paused' ? t('resume') : t('pause')}
                    </button>
                    <button class="btn sm" onClick={() => act(j.id, 'stop')}>{t('stop')}</button>
                    <button class="btn sm ghost" onClick={() => asProfile(j.id)}>{t('save')}</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {ended.length > 0 && (
        <>
          <h3>{t('ended')}</h3>
          <table>
            <tbody>
              {ended.map((j) => (
                <tr>
                  <td>
                    <div>{j.name}</div>
                    <div class="sub">{hostOf(j.currentUrl ?? j.createdUrl)}</div>
                  </td>
                  <td><span class={`tag ${statusTone(j.status)}`}>{statusLabel(j.status)}</span></td>
                  <td class="right">
                    <button class="btn sm danger" onClick={() => remove(j.id)}>{t('delete')}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

/* ------------------------------ profiles -------------------------------- */

function ProfilesSection() {
  const [profiles, setProfiles] = useState<RefreshProfile[]>([]);
  const load = async () => setProfiles(await getProfiles());
  useEffect(() => {
    void load();
  }, []);

  const apply = async (id: string) => {
    const res = await applyProfile(id);
    alert(res?.ok ? t('profileApplied') : res?.error ?? t('profileApplyFailed'));
  };
  const remove = async (id: string) => {
    await deleteProfile(id);
    await load();
  };

  return (
    <div class="panel">
      <h2>{t('savedProfiles')}</h2>
      <p class="muted">{t('profilesDescription')}</p>
      {profiles.length === 0 ? (
        <div class="empty">{t('noProfiles')}</div>
      ) : (
        <table>
          <tbody>
            {profiles.map((p) => (
              <tr>
                <td>
                  <div>{p.name}</div>
                  <div class="sub">{p.monitorTemplate ? t('refreshPlusMonitor') : t('refreshOnly')}</div>
                </td>
                <td class="right">
                  <button class="btn sm" onClick={() => apply(p.id)}>{t('applyCurrentTab')}</button>
                  <button class="btn sm danger" onClick={() => remove(p.id)}>{t('delete')}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/* ------------------------------- history -------------------------------- */

function HistorySection() {
  const [events, setEvents] = useState<HistoryEvent[]>([]);
  const [jobs, setJobs] = useState<RefreshJob[]>([]);
  const [filterJob, setFilterJob] = useState('');

  const load = async () => {
    setEvents(await getHistory(filterJob || undefined, 500));
    setJobs(await getAllJobs());
  };
  useEffect(() => {
    void load();
  }, [filterJob]);

  const clear = async () => {
    if (confirm(t('confirmClearHistory'))) {
      await clearHistory(filterJob || undefined);
      await load();
    }
  };

  return (
    <div class="panel">
      <div class="row" style="margin-bottom:12px">
        <h2 style="margin:0">{t('history')}</h2>
        <span class="spacer" />
        <select value={filterJob} onChange={(e) => setFilterJob((e.target as HTMLSelectElement).value)}>
          <option value="">{t('allJobs')}</option>
          {jobs.map((j) => (
            <option value={j.id}>{j.name}</option>
          ))}
        </select>
        <button class="btn sm danger" onClick={clear}>{t('clear')}</button>
      </div>
      {events.length === 0 ? (
        <div class="empty">{t('noEvents')}</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>{t('labelTime')}</th>
              <th>{t('labelEvent')}</th>
              <th>{t('labelDetails')}</th>
            </tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr>
                <td style="white-space:nowrap">{formatClock(e.at)}</td>
                <td>{eventLabel(e.type)}</td>
                <td>
                  {e.oldValue !== undefined || e.newValue !== undefined ? (
                    <span>
                      <span class="muted">{clip(e.oldValue)}</span> → <b>{clip(e.newValue)}</b>
                      {e.diffSummary ? <span class="sub"> · {e.diffSummary}</span> : null}
                    </span>
                  ) : (
                    <span class="sub">{e.message ?? ''}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/* ------------------------------- settings ------------------------------- */

function SettingsSection() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void getSettings().then(setSettings);
  }, []);
  if (!settings) return <div class="panel">{t('loading')}</div>;

  const patch = async (p: Partial<Settings>) => {
    const next = await updateSettings(p);
    if (next) setSettings(next);
    setSaved(true);
    setTimeout(() => setSaved(false), 1200);
  };
  const patchDefaults = (d: Partial<Settings['defaults']>) => patch({ defaults: { ...settings.defaults, ...d } });

  const doExport = async (scope: 'all' | 'config' | 'history' | 'history_csv') => {
    const res = await exportData(scope);
    if (res.ok && res.content) downloadBlob(res.filename!, res.mime!, res.content);
  };
  const doImport = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const text = await file.text();
      const res = await importData(text);
      alert(res?.ok ? t('importSuccess') : res?.error ?? t('importFailed'));
      void getSettings().then(setSettings);
    };
    input.click();
  };

  const d = settings.defaults;

  return (
    <div class="panel">
      <div class="row"><h2 style="margin:0">{t('settings')}</h2><span class="spacer" />{saved && <span class="tone-ok">{t('saved')}</span>}</div>

      <h3>{t('defaults')}</h3>
      <div class="grid2">
        <label class="field">
          {t('defaultInterval')}
          <select value={String(d.intervalMs)} onChange={(e) => patchDefaults({ intervalMs: Number((e.target as HTMLSelectElement).value) })}>
            <option value="30000">{t('duration30Seconds')}</option>
            <option value="60000">{t('duration1Minute')}</option>
            <option value="300000">{t('duration5Minutes')}</option>
            <option value="900000">{t('duration15Minutes')}</option>
          </select>
        </label>
        <label class="field">
          {t('navigationTimeoutSeconds')}
          <input type="number" min={5} value={Math.round(d.navigationTimeoutMs / 1000)} onChange={(e) => patchDefaults({ navigationTimeoutMs: Number((e.target as HTMLInputElement).value) * 1000 })} />
        </label>
      </div>
      <label class="switch"><input type="checkbox" checked={d.bypassCache} onChange={(e) => patchDefaults({ bypassCache: (e.target as HTMLInputElement).checked })} /> {t('hardReloadDefault')}</label>
      <label class="switch"><input type="checkbox" checked={d.pauseWhileTyping} onChange={(e) => patchDefaults({ pauseWhileTyping: (e.target as HTMLInputElement).checked })} /> {t('pauseWhileTyping')}</label>
      <label class="switch"><input type="checkbox" checked={d.protectModifiedForms} onChange={(e) => patchDefaults({ protectModifiedForms: (e.target as HTMLInputElement).checked })} /> {t('protectUnsavedForms')}</label>
      <label class="switch"><input type="checkbox" checked={d.stopOnOriginChange} onChange={(e) => patchDefaults({ stopOnOriginChange: (e.target as HTMLInputElement).checked })} /> {t('pauseDifferentSite')}</label>
      <label class="switch"><input type="checkbox" checked={d.stopOnCaptchaLogin} onChange={(e) => patchDefaults({ stopOnCaptchaLogin: (e.target as HTMLInputElement).checked })} /> {t('pauseLoginCaptcha')}</label>
      <label class="switch"><input type="checkbox" checked={d.stopRefreshOnMatch} onChange={(e) => patchDefaults({ stopRefreshOnMatch: (e.target as HTMLInputElement).checked })} /> {t('stopRefreshOnChange')}</label>

      <h3>{t('alerts')}</h3>
      <label class="switch"><input type="checkbox" checked={d.desktopNotification} onChange={(e) => patchDefaults({ desktopNotification: (e.target as HTMLInputElement).checked })} /> {t('desktopNotifications')}</label>
      <label class="switch"><input type="checkbox" checked={settings.globalMuteSound} onChange={(e) => patch({ globalMuteSound: (e.target as HTMLInputElement).checked })} /> {t('muteAllSounds')}</label>

      <h3>{t('privacy')}</h3>
      <label class="switch"><input type="checkbox" checked={settings.privacy.redactQueryAndFragment} onChange={(e) => patch({ privacy: { redactQueryAndFragment: (e.target as HTMLInputElement).checked } })} /> {t('removeUrlQuery')}</label>

      <h3>{t('retention')}</h3>
      <div class="grid2">
        <label class="field">{t('maxEventsKept')}<input type="number" min={10} max={5000} value={settings.retention.maxTotal} onChange={(e) => patch({ retention: { ...settings.retention, maxTotal: Number((e.target as HTMLInputElement).value) } })} /></label>
        <label class="field">{t('daysToKeep')}<input type="number" min={1} value={Math.round(settings.retention.maxAgeMs / 86400000)} onChange={(e) => patch({ retention: { ...settings.retention, maxAgeMs: Number((e.target as HTMLInputElement).value) * 86400000 } })} /></label>
      </div>

      <h3>{t('backupData')}</h3>
      <div class="btn-row">
        <button class="btn" onClick={() => doExport('all')}>{t('exportEverythingJson')}</button>
        <button class="btn" onClick={() => doExport('config')}>{t('exportConfig')}</button>
        <button class="btn" onClick={() => doExport('history_csv')}>{t('exportHistoryCsv')}</button>
        <button class="btn" onClick={doImport}>{t('import')}</button>
      </div>
      <div style="margin-top:12px">
        <button class="btn danger" onClick={async () => { if (confirm(t('confirmDeleteAllData'))) { await chrome.storage.local.clear(); location.reload(); } }}>
          {t('deleteAllLocalData')}
        </button>
      </div>
    </div>
  );
}

/* --------------------------------- help --------------------------------- */

function HelpSection() {
  return (
    <div class="panel">
      <h2>{t('helpTitle')}</h2>
      <h3>{t('supportedPages')}</h3>
      <p class="muted">
        {t('supportedPagesBodyBefore')} <code>http(s)</code> {t('supportedPagesBodyAfter')}
      </p>
      <h3>{t('timerLimits')}</h3>
      <p class="muted">
        {t('timerLimitsBodyBefore')} <b>{t('bestEffort')}</b>{t('timerLimitsBodyAfter')}
      </p>
      <h3>{t('siteAccess')}</h3>
      <p class="muted">{t('siteAccessBody')}</p>
      <h3>{t('privacy')}</h3>
      <p class="muted">{t('privacyBody')}</p>
      <h3>{t('keyboardShortcuts')}</h3>
      <p class="muted">
        {t('keyboardShortcutsBodyBefore')} <code>chrome://extensions/shortcuts</code>.
      </p>
    </div>
  );
}

/* -------------------------------- about --------------------------------- */

function AboutSection() {
  return (
    <div class="panel">
      <div class="row between" style="align-items:center">
        <h2 style="margin-bottom:0">{t('aboutTitle', t('extShortName'))}</h2>
        <span class="tag tone-muted">v{RELEASE_VERSION}</span>
      </div>
      <p class="muted" style="margin-top:12px">{t('aboutBody1', t('extShortName'))}</p>
      <p class="muted">
        {t('aboutBody2Before')}{' '}
        <a href="https://onemillionlines.com" target="_blank" rel="noopener noreferrer">
          One Million Lines
        </a>{' '}
        {t('aboutBody2After')}
      </p>
      <div class="btn-row" style="margin-top:12px">
        <a class="btn" href="https://github.com/One-Million-Lines" target="_blank" rel="noopener noreferrer">
          GitHub
        </a>
        <a class="btn" href="https://onemillionlines.com" target="_blank" rel="noopener noreferrer">
          One Million Lines
        </a>
      </div>
    </div>
  );
}

/* -------------------------------- utils --------------------------------- */

function clip(v?: string): string {
  if (!v) return '—';
  const t = v.replace(/\s+/g, ' ').trim();
  return t.length > 60 ? t.slice(0, 60) + '…' : t;
}

const HISTORY_EVENT_LABEL_KEYS: Record<HistoryEvent['type'], string> = {
  job_created: 'eventJobCreated',
  job_started: 'eventJobStarted',
  job_paused: 'eventJobPaused',
  job_resumed: 'eventJobResumed',
  job_stopped: 'eventJobStopped',
  refresh_initiated: 'eventRefreshInitiated',
  refresh_completed: 'eventRefreshCompleted',
  refresh_failed: 'eventRefreshFailed',
  refresh_delayed: 'eventRefreshDelayed',
  baseline_created: 'eventBaselineCreated',
  baseline_reset: 'eventBaselineReset',
  change_detected: 'eventChangeDetected',
  condition_matched: 'eventConditionMatched',
  condition_cleared: 'eventConditionCleared',
  notification_shown: 'eventNotificationShown',
  notification_clicked: 'eventNotificationClicked',
  selector_recovered: 'eventSelectorRecovered',
  selector_failed: 'eventSelectorFailed',
  autoclick_attempted: 'eventAutoclickAttempted',
  autoclick_succeeded: 'eventAutoclickSucceeded',
  autoclick_failed: 'eventAutoclickFailed',
  permission_granted: 'eventPermissionGranted',
  permission_revoked: 'eventPermissionRevoked',
  error: 'eventError',
};

function eventLabel(type: HistoryEvent['type']): string {
  return t(HISTORY_EVENT_LABEL_KEYS[type]);
}

async function loadPending(): Promise<PendingPicker | null> {
  try {
    const area = (chrome.storage as any).session ?? chrome.storage.local;
    const got = await area.get('pending_picker');
    return (got.pending_picker as PendingPicker) ?? null;
  } catch {
    const got = await chrome.storage.local.get('pending_picker');
    return (got.pending_picker as PendingPicker) ?? null;
  }
}

async function clearPending(): Promise<void> {
  try {
    const area = (chrome.storage as any).session ?? chrome.storage.local;
    await area.remove('pending_picker');
  } catch {
    await chrome.storage.local.remove('pending_picker');
  }
}
