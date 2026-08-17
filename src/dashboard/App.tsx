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
import { PRODUCT, RELEASE_VERSION } from '../config';
import { Wizard, type PendingPicker } from './Wizard';

type Section = 'jobs' | 'profiles' | 'history' | 'settings' | 'help' | 'about';

export function App() {
  const [section, setSection] = useState<Section>('jobs');
  const [pending, setPending] = useState<PendingPicker | null>(null);

  useEffect(() => {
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
        <h1>AutoRefreshPage</h1>
        <span class="local">● Local only · no account · no server</span>
      </div>

      {pending ? (
        <Wizard pending={pending} onDone={finishWizard} />
      ) : (
        <>
          <div class="nav">
            {(['jobs', 'profiles', 'history', 'settings', 'help', 'about'] as Section[]).map((s) => (
              <button class={section === s ? 'active' : ''} onClick={() => setSection(s)}>
                {s[0].toUpperCase() + s.slice(1)}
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
    const name = prompt('Profile name?');
    if (name) await saveProfile(name, id);
  };

  return (
    <div class="panel">
      <h2>Active jobs</h2>
      {active.length === 0 ? (
        <div class="empty">No active jobs. Open the popup on any page to start one.</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Page</th>
              <th>Status</th>
              <th>Schedule</th>
              <th>Refreshes</th>
              <th class="right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {active.map((j) => (
              <tr>
                <td>
                  <div>{j.name}</div>
                  <div class="sub">{hostOf(j.currentUrl ?? j.createdUrl)}</div>
                  {monitorSummary(j) && <div class="sub">Watching: {monitorSummary(j)}</div>}
                </td>
                <td><span class={`tag ${statusTone(j.status)}`}>{statusLabel(j.status)}</span></td>
                <td>{jobSummary(j)}</td>
                <td>
                  {j.counters.refreshCount}
                  {j.schedule.maxRefreshes ? ` / ${j.schedule.maxRefreshes}` : ''}
                  <div class="sub">last {formatClock(j.runtime.lastCompletedAt)}</div>
                </td>
                <td class="right">
                  <div class="btn-row" style="justify-content:flex-end">
                    <button class="btn sm" onClick={() => act(j.id, 'refresh_now')}>Refresh</button>
                    <button class="btn sm" onClick={() => act(j.id, j.status === 'paused' ? 'resume' : 'pause')}>
                      {j.status === 'paused' ? 'Resume' : 'Pause'}
                    </button>
                    <button class="btn sm" onClick={() => act(j.id, 'stop')}>Stop</button>
                    <button class="btn sm ghost" onClick={() => asProfile(j.id)}>Save</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {ended.length > 0 && (
        <>
          <h3>Ended</h3>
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
                    <button class="btn sm danger" onClick={() => remove(j.id)}>Delete</button>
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
    alert(res?.ok ? 'Applied to the current tab.' : res?.error ?? 'Could not apply here.');
  };
  const remove = async (id: string) => {
    await deleteProfile(id);
    await load();
  };

  return (
    <div class="panel">
      <h2>Saved profiles</h2>
      <p class="muted">Save a job's settings from the Jobs tab, then apply it to any tab in one click.</p>
      {profiles.length === 0 ? (
        <div class="empty">No profiles yet.</div>
      ) : (
        <table>
          <tbody>
            {profiles.map((p) => (
              <tr>
                <td>
                  <div>{p.name}</div>
                  <div class="sub">{p.monitorTemplate ? 'Refresh + monitor' : 'Refresh only'}</div>
                </td>
                <td class="right">
                  <button class="btn sm" onClick={() => apply(p.id)}>Apply to current tab</button>
                  <button class="btn sm danger" onClick={() => remove(p.id)}>Delete</button>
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
    if (confirm('Clear history? This cannot be undone.')) {
      await clearHistory(filterJob || undefined);
      await load();
    }
  };

  return (
    <div class="panel">
      <div class="row" style="margin-bottom:12px">
        <h2 style="margin:0">History</h2>
        <span class="spacer" />
        <select value={filterJob} onChange={(e) => setFilterJob((e.target as HTMLSelectElement).value)}>
          <option value="">All jobs</option>
          {jobs.map((j) => (
            <option value={j.id}>{j.name}</option>
          ))}
        </select>
        <button class="btn sm danger" onClick={clear}>Clear</button>
      </div>
      {events.length === 0 ? (
        <div class="empty">No events yet.</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>Event</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr>
                <td style="white-space:nowrap">{formatClock(e.at)}</td>
                <td>{e.type.replace(/_/g, ' ')}</td>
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
  if (!settings) return <div class="panel">Loading…</div>;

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
      alert(res?.ok ? 'Imported settings and profiles.' : res?.error ?? 'Import failed.');
      void getSettings().then(setSettings);
    };
    input.click();
  };

  const d = settings.defaults;

  return (
    <div class="panel">
      <div class="row"><h2 style="margin:0">Settings</h2><span class="spacer" />{saved && <span class="tone-ok">Saved</span>}</div>

      <h3>Defaults</h3>
      <div class="grid2">
        <label class="field">
          Default interval
          <select value={String(d.intervalMs)} onChange={(e) => patchDefaults({ intervalMs: Number((e.target as HTMLSelectElement).value) })}>
            <option value="30000">30 seconds</option>
            <option value="60000">1 minute</option>
            <option value="300000">5 minutes</option>
            <option value="900000">15 minutes</option>
          </select>
        </label>
        <label class="field">
          Navigation timeout (seconds)
          <input type="number" min={5} value={Math.round(d.navigationTimeoutMs / 1000)} onChange={(e) => patchDefaults({ navigationTimeoutMs: Number((e.target as HTMLInputElement).value) * 1000 })} />
        </label>
      </div>
      <label class="switch"><input type="checkbox" checked={d.bypassCache} onChange={(e) => patchDefaults({ bypassCache: (e.target as HTMLInputElement).checked })} /> Hard reload by default</label>
      <label class="switch"><input type="checkbox" checked={d.pauseWhileTyping} onChange={(e) => patchDefaults({ pauseWhileTyping: (e.target as HTMLInputElement).checked })} /> Pause while I'm typing (needs site access)</label>
      <label class="switch"><input type="checkbox" checked={d.protectModifiedForms} onChange={(e) => patchDefaults({ protectModifiedForms: (e.target as HTMLInputElement).checked })} /> Protect unsaved form edits</label>
      <label class="switch"><input type="checkbox" checked={d.stopOnOriginChange} onChange={(e) => patchDefaults({ stopOnOriginChange: (e.target as HTMLInputElement).checked })} /> Pause if the page changes to a different site</label>
      <label class="switch"><input type="checkbox" checked={d.stopOnCaptchaLogin} onChange={(e) => patchDefaults({ stopOnCaptchaLogin: (e.target as HTMLInputElement).checked })} /> Pause on login / CAPTCHA pages</label>
      <label class="switch"><input type="checkbox" checked={d.stopRefreshOnMatch} onChange={(e) => patchDefaults({ stopRefreshOnMatch: (e.target as HTMLInputElement).checked })} /> Stop refreshing when a change is detected</label>

      <h3>Alerts</h3>
      <label class="switch"><input type="checkbox" checked={d.desktopNotification} onChange={(e) => patchDefaults({ desktopNotification: (e.target as HTMLInputElement).checked })} /> Desktop notifications for monitors</label>
      <label class="switch"><input type="checkbox" checked={settings.globalMuteSound} onChange={(e) => patch({ globalMuteSound: (e.target as HTMLInputElement).checked })} /> Mute all sounds</label>

      <h3>Privacy</h3>
      <label class="switch"><input type="checkbox" checked={settings.privacy.redactQueryAndFragment} onChange={(e) => patch({ privacy: { redactQueryAndFragment: (e.target as HTMLInputElement).checked } })} /> Remove URL query &amp; fragment from history</label>

      <h3>Retention</h3>
      <div class="grid2">
        <label class="field">Max events kept<input type="number" min={10} max={5000} value={settings.retention.maxTotal} onChange={(e) => patch({ retention: { ...settings.retention, maxTotal: Number((e.target as HTMLInputElement).value) } })} /></label>
        <label class="field">Days to keep<input type="number" min={1} value={Math.round(settings.retention.maxAgeMs / 86400000)} onChange={(e) => patch({ retention: { ...settings.retention, maxAgeMs: Number((e.target as HTMLInputElement).value) * 86400000 } })} /></label>
      </div>

      <h3>Backup &amp; data</h3>
      <div class="btn-row">
        <button class="btn" onClick={() => doExport('all')}>Export everything (JSON)</button>
        <button class="btn" onClick={() => doExport('config')}>Export config</button>
        <button class="btn" onClick={() => doExport('history_csv')}>Export history (CSV)</button>
        <button class="btn" onClick={doImport}>Import…</button>
      </div>
      <div style="margin-top:12px">
        <button class="btn danger" onClick={async () => { if (confirm('Delete ALL AutoRefreshPage data on this device? Jobs, profiles, settings, and history will be removed.')) { await chrome.storage.local.clear(); location.reload(); } }}>
          Delete all local data
        </button>
      </div>
    </div>
  );
}

/* --------------------------------- help --------------------------------- */

function HelpSection() {
  return (
    <div class="panel">
      <h2>Help &amp; how it works</h2>
      <h3>Supported pages</h3>
      <p class="muted">Normal <code>http(s)</code> pages work. Chrome system pages, the Web Store, and other extension pages cannot be refreshed or read — that's a browser restriction.</p>
      <h3>Timer limits</h3>
      <p class="muted">Intervals of 30 seconds or more are reliable. Faster intervals (5–29s) are <b>best effort</b>: inactive tabs, sleep, and browser throttling can delay them.</p>
      <h3>Site access</h3>
      <p class="muted">Plain auto-refresh needs no page access. Monitoring, element highlighting, and interaction-aware pausing require access to the specific site you choose. Nothing is ever sent anywhere.</p>
      <h3>Privacy</h3>
      <p class="muted">Everything — settings, monitors, captured values, and history — stays in your browser's local storage. Remove the extension to erase it all.</p>
      <h3>Keyboard shortcuts</h3>
      <p class="muted">Set shortcuts for start/pause, stop, refresh now, and element picking at <code>chrome://extensions/shortcuts</code>.</p>
    </div>
  );
}

/* -------------------------------- about --------------------------------- */

function AboutSection() {
  return (
    <div class="panel">
      <div class="row between" style="align-items:center">
        <h2 style="margin-bottom:0">About {PRODUCT.shortName}</h2>
        <span class="tag tone-muted">v{RELEASE_VERSION}</span>
      </div>
      <p class="muted" style="margin-top:12px">
        {PRODUCT.shortName} is free and open source. Browse the code, report an issue, or contribute
        on GitHub.
      </p>
      <p class="muted">
        It's part of the{' '}
        <a href="https://onemillionlines.com" target="_blank" rel="noopener noreferrer">
          One Million Lines
        </a>{' '}
        project. Try all our tools — they're free and open source.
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
