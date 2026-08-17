import { safeParseUrl } from '../shared/url-rules';

/**
 * Navigation correlation (spec 6.7). A refresh cycle registers a waiter for a
 * tab; tab-events resolves it when Chrome reports the load complete. Duplicate
 * or out-of-date completion events are ignored because only one waiter exists
 * per tab at a time and it is consumed on first resolution.
 */

export interface LoadResult {
  ok: boolean;
  timedOut: boolean;
  url?: string;
  error?: string;
}

interface Waiter {
  resolve: (r: LoadResult) => void;
  timer: ReturnType<typeof setTimeout>;
}

const waiters = new Map<number, Waiter>();

export function waitForLoad(tabId: number, timeoutMs: number): Promise<LoadResult> {
  // Replace any stale waiter for this tab.
  const existing = waiters.get(tabId);
  if (existing) {
    clearTimeout(existing.timer);
    existing.resolve({ ok: false, timedOut: false, error: 'superseded' });
    waiters.delete(tabId);
  }

  return new Promise<LoadResult>((resolve) => {
    const timer = setTimeout(() => {
      waiters.delete(tabId);
      resolve({ ok: false, timedOut: true });
    }, timeoutMs);
    waiters.set(tabId, { resolve, timer });
  });
}

export function notifyLoadComplete(tabId: number, url?: string): void {
  const w = waiters.get(tabId);
  if (!w) return;
  clearTimeout(w.timer);
  waiters.delete(tabId);
  w.resolve({ ok: true, timedOut: false, url });
}

export function notifyLoadError(tabId: number, error: string): void {
  const w = waiters.get(tabId);
  if (!w) return;
  clearTimeout(w.timer);
  waiters.delete(tabId);
  w.resolve({ ok: false, timedOut: false, error });
}

export function cancelWaiter(tabId: number): void {
  const w = waiters.get(tabId);
  if (!w) return;
  clearTimeout(w.timer);
  waiters.delete(tabId);
  w.resolve({ ok: false, timedOut: false, error: 'cancelled' });
}

/** True when a URL is a normal http(s)/file navigation target. */
export function isNavigableUrl(url?: string): boolean {
  const p = safeParseUrl(url);
  return !!p && (p.protocol === 'http:' || p.protocol === 'https:' || p.protocol === 'file:');
}
