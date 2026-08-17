import type {
  HistoryEvent,
  Meta,
  RefreshJob,
  RefreshProfile,
  Settings,
} from '../shared/models';
import { HISTORY_CHUNK_SIZE, SCHEMA_VERSION, STORAGE_KEYS } from '../shared/constants';
import { defaultSettings } from '../shared/defaults';
import { computeRetainedEvents } from './retention';

/**
 * Repository layer — the ONLY module that touches chrome.storage.local. Writes
 * that change a job's state and schedule are serialized per job so concurrent
 * alarm handlers cannot interleave and corrupt state (spec 6.10).
 */

/* ------------------------------ low-level io ------------------------------ */

async function get<T>(key: string): Promise<T | undefined> {
  const obj = await chrome.storage.local.get(key);
  return obj[key] as T | undefined;
}

async function set(key: string, value: unknown): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}

async function remove(key: string | string[]): Promise<void> {
  await chrome.storage.local.remove(key);
}

/* ------------------------------- per-key lock ----------------------------- */

const locks = new Map<string, Promise<unknown>>();

/** Serializes async work by key so writes to the same job never interleave. */
export function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  locks.set(
    key,
    next.catch(() => undefined),
  );
  return next;
}

/* --------------------------------- meta ----------------------------------- */

export async function getMeta(): Promise<Meta> {
  const meta = await get<Meta>(STORAGE_KEYS.meta);
  if (meta) return meta;
  const fresh: Meta = { schemaVersion: SCHEMA_VERSION, installedAt: Date.now() };
  await set(STORAGE_KEYS.meta, fresh);
  return fresh;
}

export async function setMeta(meta: Meta): Promise<void> {
  await set(STORAGE_KEYS.meta, meta);
}

/* ------------------------------- settings --------------------------------- */

export async function getSettings(): Promise<Settings> {
  const s = await get<Settings>(STORAGE_KEYS.settings);
  if (s) return { ...defaultSettings(), ...s };
  const fresh = defaultSettings();
  await set(STORAGE_KEYS.settings, fresh);
  return fresh;
}

export async function setSettings(settings: Settings): Promise<void> {
  await withLock(STORAGE_KEYS.settings, async () => set(STORAGE_KEYS.settings, settings));
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  return withLock(STORAGE_KEYS.settings, async () => {
    const current = (await get<Settings>(STORAGE_KEYS.settings)) ?? defaultSettings();
    const merged: Settings = {
      ...current,
      ...patch,
      defaults: { ...current.defaults, ...(patch.defaults ?? {}) },
      retention: { ...current.retention, ...(patch.retention ?? {}) },
      privacy: { ...current.privacy, ...(patch.privacy ?? {}) },
    };
    await set(STORAGE_KEYS.settings, merged);
    return merged;
  });
}

/* --------------------------------- jobs ----------------------------------- */

async function getJobIndex(): Promise<string[]> {
  return (await get<string[]>(STORAGE_KEYS.jobsIndex)) ?? [];
}

async function setJobIndex(ids: string[]): Promise<void> {
  await set(STORAGE_KEYS.jobsIndex, ids);
}

export async function getJob(id: string): Promise<RefreshJob | undefined> {
  return get<RefreshJob>(STORAGE_KEYS.job(id));
}

export async function listJobs(): Promise<RefreshJob[]> {
  const ids = await getJobIndex();
  if (ids.length === 0) return [];
  const keys = ids.map((id) => STORAGE_KEYS.job(id));
  const obj = await chrome.storage.local.get(keys);
  return ids.map((id) => obj[STORAGE_KEYS.job(id)]).filter(Boolean) as RefreshJob[];
}

export async function putJob(job: RefreshJob): Promise<void> {
  await withLock(STORAGE_KEYS.job(job.id), async () => {
    job.updatedAt = Date.now();
    await set(STORAGE_KEYS.job(job.id), job);
    const ids = await getJobIndex();
    if (!ids.includes(job.id)) {
      ids.push(job.id);
      await setJobIndex(ids);
    }
  });
}

/**
 * Atomically load, mutate, and persist a job under its lock. Returns the saved
 * job, or undefined if it no longer exists.
 */
export async function mutateJob(
  id: string,
  mutator: (job: RefreshJob) => void | RefreshJob,
): Promise<RefreshJob | undefined> {
  return withLock(STORAGE_KEYS.job(id), async () => {
    const current = await get<RefreshJob>(STORAGE_KEYS.job(id));
    if (!current) return undefined;
    const result = mutator(current) ?? current;
    result.updatedAt = Date.now();
    await set(STORAGE_KEYS.job(id), result);
    return result;
  });
}

export async function deleteJob(id: string): Promise<void> {
  await withLock(STORAGE_KEYS.job(id), async () => {
    await remove(STORAGE_KEYS.job(id));
    const ids = await getJobIndex();
    await setJobIndex(ids.filter((x) => x !== id));
  });
}

/* ------------------------------- profiles --------------------------------- */

async function getProfileIndex(): Promise<string[]> {
  return (await get<string[]>(STORAGE_KEYS.profilesIndex)) ?? [];
}

export async function listProfiles(): Promise<RefreshProfile[]> {
  const ids = await getProfileIndex();
  if (ids.length === 0) return [];
  const keys = ids.map((id) => STORAGE_KEYS.profile(id));
  const obj = await chrome.storage.local.get(keys);
  return ids.map((id) => obj[STORAGE_KEYS.profile(id)]).filter(Boolean) as RefreshProfile[];
}

export async function getProfile(id: string): Promise<RefreshProfile | undefined> {
  return get<RefreshProfile>(STORAGE_KEYS.profile(id));
}

export async function putProfile(profile: RefreshProfile): Promise<void> {
  await withLock(STORAGE_KEYS.profile(profile.id), async () => {
    profile.updatedAt = Date.now();
    await set(STORAGE_KEYS.profile(profile.id), profile);
    const ids = await getProfileIndex();
    if (!ids.includes(profile.id)) {
      ids.push(profile.id);
      await set(STORAGE_KEYS.profilesIndex, ids);
    }
  });
}

export async function deleteProfile(id: string): Promise<void> {
  await withLock(STORAGE_KEYS.profile(id), async () => {
    await remove(STORAGE_KEYS.profile(id));
    const ids = await getProfileIndex();
    await set(STORAGE_KEYS.profilesIndex, ids.filter((x) => x !== id));
  });
}

/* -------------------------------- history --------------------------------- */

interface HistoryIndex {
  chunkIds: number[];
  nextId: number;
  total: number;
}

async function getHistoryIndex(): Promise<HistoryIndex> {
  return (
    (await get<HistoryIndex>(STORAGE_KEYS.historyIndex)) ?? { chunkIds: [], nextId: 0, total: 0 }
  );
}

async function getChunk(n: number): Promise<HistoryEvent[]> {
  return (await get<HistoryEvent[]>(STORAGE_KEYS.historyChunk(n))) ?? [];
}

const HISTORY_LOCK = STORAGE_KEYS.historyIndex;

export async function appendHistory(event: HistoryEvent): Promise<void> {
  await withLock(HISTORY_LOCK, async () => {
    const index = await getHistoryIndex();
    let chunkId = index.chunkIds[index.chunkIds.length - 1];
    let chunk: HistoryEvent[] = chunkId === undefined ? [] : await getChunk(chunkId);
    if (chunkId === undefined || chunk.length >= HISTORY_CHUNK_SIZE) {
      chunkId = index.nextId++;
      index.chunkIds.push(chunkId);
      chunk = [];
    }
    chunk.push(event);
    index.total++;
    await set(STORAGE_KEYS.historyChunk(chunkId), chunk);
    await set(STORAGE_KEYS.historyIndex, index);
  });
  await applyRetention();
}

/** Returns events newest-first, optionally filtered by job, capped by limit. */
export async function getHistory(jobId?: string, limit = 500): Promise<HistoryEvent[]> {
  const index = await getHistoryIndex();
  const out: HistoryEvent[] = [];
  for (let i = index.chunkIds.length - 1; i >= 0 && out.length < limit; i--) {
    const chunk = await getChunk(index.chunkIds[i]);
    for (let j = chunk.length - 1; j >= 0 && out.length < limit; j--) {
      const e = chunk[j];
      if (!jobId || e.jobId === jobId) out.push(e);
    }
  }
  return out;
}

/** Loads every stored event (chronological). Used by retention and export. */
export async function getAllHistory(): Promise<HistoryEvent[]> {
  const index = await getHistoryIndex();
  const all: HistoryEvent[] = [];
  for (const id of index.chunkIds) all.push(...(await getChunk(id)));
  return all;
}

/** Replaces the entire history with a compacted chronological list. */
export async function rewriteHistory(events: HistoryEvent[]): Promise<void> {
  await withLock(HISTORY_LOCK, async () => {
    const oldIndex = await getHistoryIndex();
    await remove(oldIndex.chunkIds.map((n) => STORAGE_KEYS.historyChunk(n)));
    const chunkIds: number[] = [];
    let nextId = 0;
    for (let i = 0; i < events.length; i += HISTORY_CHUNK_SIZE) {
      const id = nextId++;
      chunkIds.push(id);
      await set(STORAGE_KEYS.historyChunk(id), events.slice(i, i + HISTORY_CHUNK_SIZE));
    }
    await set(STORAGE_KEYS.historyIndex, { chunkIds, nextId, total: events.length });
  });
}

export async function clearHistory(jobId?: string): Promise<void> {
  if (!jobId) {
    await rewriteHistory([]);
    return;
  }
  const all = await getAllHistory();
  await rewriteHistory(all.filter((e) => e.jobId !== jobId));
}

/** Enforces retention limits, rewriting history only when something is dropped. */
export async function applyRetention(): Promise<void> {
  const settings = await getSettings();
  const all = await getAllHistory();
  const kept = computeRetainedEvents(all, settings.retention);
  if (kept.length !== all.length) {
    await rewriteHistory(kept);
  }
}

/* ------------------------------- permissions ------------------------------ */

export async function getGrantedOrigins(): Promise<string[]> {
  return (await get<string[]>(STORAGE_KEYS.permissionsOrigins)) ?? [];
}

export async function setGrantedOrigins(origins: string[]): Promise<void> {
  await set(STORAGE_KEYS.permissionsOrigins, Array.from(new Set(origins)));
}

/* --------------------------------- misc ----------------------------------- */

export async function getBytesInUse(): Promise<number> {
  return chrome.storage.local.getBytesInUse(null);
}

export async function exportAll(): Promise<Record<string, unknown>> {
  const [settings, jobs, profiles, history] = await Promise.all([
    getSettings(),
    listJobs(),
    listProfiles(),
    getAllHistory(),
  ]);
  return {
    app: 'AutoRefreshPage',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: Date.now(),
    settings,
    jobs,
    profiles,
    history,
  };
}
