import { exportAll, getAllHistory, getSettings, listProfiles, putProfile, updateSettings } from '../storage/repositories';
import { validateImport } from '../shared/validators';
import type { HistoryEvent } from '../shared/models';
import { t } from '../shared/i18n';

/**
 * Local export/import (spec 4.14). Everything is produced in-extension and never
 * uploaded. The dashboard turns the returned string into a Blob download.
 */

export interface ExportPayload {
  filename: string;
  mime: string;
  content: string;
}

function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v);
  // Neutralize spreadsheet formula injection.
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  if (/[",\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function historyToCsv(events: HistoryEvent[]): string {
  const header = [
    t('csvTimestamp'),
    t('csvType'),
    t('csvJobId'),
    t('csvMonitorId'),
    t('csvUrl'),
    t('csvPageTitle'),
    t('csvOldValue'),
    t('csvNewValue'),
    t('csvOldNumber'),
    t('csvNewNumber'),
    t('csvDiffSummary'),
    t('csvConditionResult'),
    t('csvMessage'),
  ];
  const rows = events.map((e) =>
    [
      new Date(e.at).toISOString(),
      e.type,
      e.jobId ?? '',
      e.monitorId ?? '',
      e.url ?? '',
      e.pageTitle ?? '',
      e.oldValue ?? '',
      e.newValue ?? '',
      e.oldNumber ?? '',
      e.newNumber ?? '',
      e.diffSummary ?? '',
      e.conditionResult ?? '',
      e.message ?? '',
    ]
      .map(csvCell)
      .join(','),
  );
  return [header.join(','), ...rows].join('\n');
}

export async function buildExport(
  scope: 'config' | 'history' | 'all' | 'history_csv',
): Promise<ExportPayload> {
  const stamp = new Date().toISOString().slice(0, 10);
  if (scope === 'history_csv') {
    const events = await getAllHistory();
    return {
      filename: `autorefreshpage-history-${stamp}.csv`,
      mime: 'text/csv',
      content: historyToCsv(events),
    };
  }
  if (scope === 'history') {
    const events = await getAllHistory();
    return {
      filename: `autorefreshpage-history-${stamp}.json`,
      mime: 'application/json',
      content: JSON.stringify({ app: 'AutoRefreshPage', history: events }, null, 2),
    };
  }
  if (scope === 'config') {
    const [settings, profiles] = await Promise.all([getSettings(), listProfiles()]);
    return {
      filename: `autorefreshpage-config-${stamp}.json`,
      mime: 'application/json',
      content: JSON.stringify({ app: 'AutoRefreshPage', settings, profiles }, null, 2),
    };
  }
  const all = await exportAll();
  return {
    filename: `autorefreshpage-backup-${stamp}.json`,
    mime: 'application/json',
    content: JSON.stringify(all, null, 2),
  };
}

export interface ImportSummary {
  ok: boolean;
  error?: string;
  importedSettings: boolean;
  importedProfiles: number;
}

export async function applyImport(json: string): Promise<ImportSummary> {
  const result = validateImport(json);
  if (!result.ok || !result.data) {
    return { ok: false, error: result.error, importedSettings: false, importedProfiles: 0 };
  }
  let importedSettings = false;
  let importedProfiles = 0;

  if (result.data.settings) {
    await updateSettings(result.data.settings);
    importedSettings = true;
  }
  if (result.data.profiles) {
    for (const p of result.data.profiles) {
      if (!p.id) continue;
      await putProfile(p);
      importedProfiles++;
    }
  }
  return { ok: true, importedSettings, importedProfiles };
}
