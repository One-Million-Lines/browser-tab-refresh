/**
 * Offscreen document lifecycle for local alert audio (spec 6.3). The document
 * exists only to play packaged WAV files and is closed after playback so the
 * extension returns to idle. It contains no network code.
 */

const OFFSCREEN_PATH = 'offscreen.html';
let closeTimer: ReturnType<typeof setTimeout> | undefined;

async function hasOffscreen(): Promise<boolean> {
  // getContexts is available on modern Chrome; fall back to false.
  try {
    const contexts = await (chrome.runtime as any).getContexts?.({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
    });
    return Array.isArray(contexts) && contexts.length > 0;
  } catch {
    return false;
  }
}

async function ensureOffscreen(): Promise<void> {
  if (await hasOffscreen()) return;
  try {
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_PATH,
      reasons: ['AUDIO_PLAYBACK' as chrome.offscreen.Reason],
      justification: 'Play a short local alert sound when a monitored change is detected.',
    });
  } catch {
    // A concurrent creation may already be in flight; ignore.
  }
}

/** Plays a packaged alert sound. No-op guard prevents overlapping documents. */
export async function playAlertSound(soundId: string): Promise<void> {
  await ensureOffscreen();
  try {
    await chrome.runtime.sendMessage({ type: 'PLAY_SOUND', soundId });
  } catch {
    // Offscreen may not be ready; a single missed sound is acceptable.
  }
  // Close shortly after the longest sound finishes to release resources.
  if (closeTimer) clearTimeout(closeTimer);
  closeTimer = setTimeout(() => void closeOffscreen(), 4_000);
}

export async function closeOffscreen(): Promise<void> {
  if (!(await hasOffscreen())) return;
  try {
    await chrome.offscreen.closeDocument();
  } catch {
    // ignore
  }
}
