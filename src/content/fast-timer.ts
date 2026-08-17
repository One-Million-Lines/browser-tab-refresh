/**
 * Fast-mode (best-effort) timer (spec 6.5). A single content-script timeout
 * messages the service worker when due; the worker verifies job/generation/tab
 * before reloading and re-arms after the next load completes. Inactive or
 * throttled tabs may delay or stop this timer — hence "best effort".
 */

let timer: ReturnType<typeof setTimeout> | undefined;

export function armFastTimer(jobId: string, generation: number, delayMs: number): void {
  stopFastTimer();
  timer = setTimeout(() => {
    chrome.runtime.sendMessage({ type: 'FAST_TIMER_DUE', jobId, generation }).catch(() => {});
  }, delayMs);
}

export function stopFastTimer(): void {
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
}
