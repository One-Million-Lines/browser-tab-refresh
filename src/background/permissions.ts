import { getGrantedOrigins, setGrantedOrigins } from '../storage/repositories';
import { originPattern, safeParseUrl } from '../shared/url-rules';

/**
 * Host-permission helpers. Runtime permission REQUESTS must originate from a
 * user gesture, so the popup/dashboard call chrome.permissions.request directly.
 * The service worker only inspects, removes, and reconciles granted origins, and
 * mirrors them into storage for the UI (spec 3.3, 7.2).
 */

export async function hasHostPermission(url: string | undefined): Promise<boolean> {
  const pattern = url ? originPattern(url) : null;
  if (!pattern) return false;
  try {
    return await chrome.permissions.contains({ origins: [pattern] });
  } catch {
    return false;
  }
}

export async function removeHostPermission(url: string): Promise<boolean> {
  const pattern = originPattern(url);
  if (!pattern) return false;
  try {
    const removed = await chrome.permissions.remove({ origins: [pattern] });
    if (removed) await reconcileGrantedOrigins();
    return removed;
  } catch {
    return false;
  }
}

/** Reads Chrome's current granted origins and mirrors them to storage. */
export async function reconcileGrantedOrigins(): Promise<string[]> {
  try {
    const all = await chrome.permissions.getAll();
    const origins = (all.origins ?? []).filter(
      (o) => o.startsWith('http://') || o.startsWith('https://'),
    );
    await setGrantedOrigins(origins);
    return origins;
  } catch {
    return getGrantedOrigins();
  }
}

/** Registers listeners that keep the stored origin mirror in sync with Chrome. */
export function registerPermissionListeners(): void {
  chrome.permissions.onAdded.addListener(() => void reconcileGrantedOrigins());
  chrome.permissions.onRemoved.addListener(() => void reconcileGrantedOrigins());
}

export function originOf(url: string | undefined): string | null {
  const p = safeParseUrl(url);
  return p ? p.origin : null;
}
