/**
 * Offscreen audio player (spec 6.3). Plays only packaged WAV files by id. It has
 * no network access and receives no page data — just a sound id.
 */

const ALLOWED = new Set(['chime', 'ding', 'alert']);

chrome.runtime.onMessage.addListener((msg: unknown) => {
  if (typeof msg !== 'object' || msg === null) return;
  const m = msg as { type?: string; soundId?: string };
  if (m.type !== 'PLAY_SOUND') return;
  const id = ALLOWED.has(m.soundId ?? '') ? m.soundId! : 'chime';
  try {
    const audio = new Audio(chrome.runtime.getURL(`sounds/${id}.wav`));
    audio.volume = 0.6;
    void audio.play().catch(() => {});
  } catch {
    // ignore playback failures
  }
});
