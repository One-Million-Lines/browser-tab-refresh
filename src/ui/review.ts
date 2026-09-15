/**
 * Local, privacy-preserving review prompt state.
 *
 * A usage counter is incremented locally each time the user starts a refresh
 * job. Once it reaches a threshold, the popup shows a one-time star rating.
 * 4–5 stars opens the Chrome Web Store review page; 1–3 stars posts a comment
 * to the same feedback endpoint as the Feedback form, tagged with the star
 * count. Everything is local except the optional low-rating comment submission.
 */
import { RELEASE_VERSION } from '../config';

export const REVIEW = {
  extensionId: 'browser-tab-refresh',
  /** Replace REPLACE_WITH_EXTENSION_ID with the published Chrome Web Store id. */
  chromeStoreReviewUrl: 'https://chromewebstore.google.com/detail/apnhgfepnncllfbgaeaeockhghfhmihh/reviews',
  promptAfterUses: 3,
  feedbackEndpoint: 'https://api.onemillionlines.com/api/extension-feedback',
} as const;

const USAGE_KEY = 'review:usageCount';
const STATE_KEY = 'review:state';

export type ReviewState = 'pending' | 'dismissed' | 'done';

async function get<T>(key: string): Promise<T | undefined> {
  try {
    const obj = await chrome.storage.local.get(key);
    return obj[key] as T | undefined;
  } catch {
    return undefined;
  }
}

async function set(key: string, value: unknown): Promise<void> {
  try {
    await chrome.storage.local.set({ [key]: value });
  } catch {
    /* best effort */
  }
}

/** Increment the local usage counter and return the new total. */
export async function recordUsage(): Promise<number> {
  const current = (await get<number>(USAGE_KEY)) ?? 0;
  const next = current + 1;
  await set(USAGE_KEY, next);
  return next;
}

export async function shouldPromptForReview(): Promise<boolean> {
  const state = (await get<ReviewState>(STATE_KEY)) ?? 'pending';
  if (state !== 'pending') return false;
  const uses = (await get<number>(USAGE_KEY)) ?? 0;
  return uses >= REVIEW.promptAfterUses;
}

export async function setReviewState(state: ReviewState): Promise<void> {
  await set(STATE_KEY, state);
}

/** POST a star rating (and optional comment) to the shared feedback endpoint. */
export async function submitReview(stars: number, comment: string): Promise<void> {
  await fetch(REVIEW.feedbackEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      extension: REVIEW.extensionId,
      version: RELEASE_VERSION,
      type: 'review',
      stars,
      description: comment,
      timestamp: new Date().toISOString(),
    }),
  });
}

export function openStoreReview(): void {
  window.open(REVIEW.chromeStoreReviewUrl, '_blank', 'noopener');
}
