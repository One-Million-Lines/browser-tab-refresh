// End-to-end smoke test: loads the built unpacked extension in real (new-headless)
// Chrome and verifies the service worker, message router, storage, a full refresh
// cycle against a local page, and that the popup + dashboard render error-free.
//
// Prereq: `npm run build` and `npx playwright install chromium`. Run: `npm run test:e2e`.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dist = resolve(__dirname, '../../dist');

const errors = [];
function check(name, cond) {
  console.log(`${cond ? '✓' : '✗'} ${name}`);
  if (!cond) errors.push(name);
}

const ctx = await chromium.launchPersistentContext('', {
  headless: false,
  args: [`--headless=new`, `--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
});

try {
  // 1. Service worker registers.
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  check('service worker registered', !!sw);
  const extId = sw.url().split('/')[2];
  console.log('  extension id:', extId);

  // 2. Dashboard page renders without console errors.
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push(String(e)));

  await page.goto(`chrome-extension://${extId}/dashboard/index.html`, { waitUntil: 'load' });
  await page.waitForSelector('h1', { timeout: 8000 });
  const h1 = await page.textContent('h1');
  check('dashboard renders heading', /AutoRefreshPage/.test(h1 || ''));
  check('dashboard has Jobs nav', (await page.locator('.nav button').count()) >= 4);

  // 3. Message router + storage: GET_SETTINGS returns defaults.
  const settings = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }));
  check('GET_SETTINGS ok', settings?.ok === true);
  check('settings defaults present', settings?.settings?.defaults?.intervalMs === 60000);

  // 4. GET_ALL_JOBS returns an empty list initially.
  const jobs = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'GET_ALL_JOBS' }));
  check('GET_ALL_JOBS ok + empty', jobs?.ok === true && Array.isArray(jobs.jobs) && jobs.jobs.length === 0);

  // 5. UPDATE_SETTINGS persists.
  const upd = await page.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', patch: { globalMuteSound: true } }),
  );
  check('UPDATE_SETTINGS persists', upd?.ok === true && upd?.settings?.globalMuteSound === true);

  // 6. EXPORT_DATA returns JSON content.
  const exp = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'EXPORT_DATA', scope: 'config' }));
  check('EXPORT_DATA returns content', exp?.ok === true && typeof exp.content === 'string' && exp.content.includes('AutoRefreshPage'));

  // 6b. Real refresh cycle against a local page (no host permission needed).
  let requestCount = 0;
  const server = createServer((req, res) => {
    if (req.url === '/') requestCount++;
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<!doctype html><title>fixture</title><h1 id="n">${requestCount}</h1>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const fixtureUrl = `http://127.0.0.1:${port}/`;

  const fixture = await ctx.newPage();
  await fixture.goto(fixtureUrl, { waitUntil: 'load' });
  const countAfterOpen = requestCount;

  // Resolve the fixture tab and create a refresh job on it.
  const tabInfo = await page.evaluate(async (url) => {
    const tabs = await chrome.tabs.query({});
    const t = tabs.find((x) => x.url && x.url.startsWith(url));
    return t ? { tabId: t.id, windowId: t.windowId, url: t.url } : null;
  }, fixtureUrl);
  check('fixture tab found', !!tabInfo);

  const created = await page.evaluate(
    (info) =>
      chrome.runtime.sendMessage({
        type: 'CREATE_JOB',
        payload: {
          tabId: info.tabId,
          windowId: info.windowId,
          url: info.url,
          schedule: { mode: 'fixed', timerMode: 'standard', intervalMs: 60000, activityPolicy: 'always' },
          target: 'current',
        },
      }),
    tabInfo,
  );
  check('CREATE_JOB ok', created?.ok === true && !!created.job?.id);
  const jobId = created.job.id;

  // Trigger an immediate refresh and wait for the reload to complete.
  const rnResp = await page.evaluate((id) => chrome.runtime.sendMessage({ type: 'CONTROL_JOB', jobId: id, action: 'refresh_now' }), jobId);
  console.log('  refresh_now response ok:', rnResp?.ok, 'status:', rnResp?.job?.status, 'success:', rnResp?.job?.counters?.successfulRefreshes);

  // Poll up to 8s for the cycle to complete.
  let theJob;
  for (let i = 0; i < 16; i++) {
    const jobsAfter = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'GET_ALL_JOBS' }));
    theJob = jobsAfter?.jobs?.find((j) => j.id === jobId);
    if ((theJob?.counters?.successfulRefreshes ?? 0) >= 1) break;
    await page.waitForTimeout(500);
  }
  console.log('  final job status:', theJob?.status, 'refreshCount:', theJob?.counters?.refreshCount, 'success:', theJob?.counters?.successfulRefreshes);

  check('page was actually reloaded', requestCount > countAfterOpen);
  check('job recorded a successful refresh', (theJob?.counters?.successfulRefreshes ?? 0) >= 1);
  check('job is scheduled again after cycle', theJob && ['scheduled', 'settling', 'checking'].includes(theJob.status));

  // Stop and delete the job to clean up.
  await page.evaluate((id) => chrome.runtime.sendMessage({ type: 'DELETE_JOB', jobId: id }), jobId);
  server.close();

  // 7. Popup page renders.
  const popup = await ctx.newPage();
  const popupErrors = [];
  popup.on('console', (m) => m.type() === 'error' && popupErrors.push(m.text()));
  popup.on('pageerror', (e) => popupErrors.push(String(e)));
  await popup.goto(`chrome-extension://${extId}/popup/index.html`, { waitUntil: 'load' });
  await popup.waitForTimeout(500);
  const popupText = await popup.textContent('body');
  check('popup renders', !!popupText && popupText.length > 0);

  check('no dashboard console errors', consoleErrors.length === 0);
  if (consoleErrors.length) console.log('  dashboard errors:', consoleErrors.slice(0, 5));
  check('no popup console errors', popupErrors.length === 0);
  if (popupErrors.length) console.log('  popup errors:', popupErrors.slice(0, 5));
} catch (e) {
  console.error('SMOKE TEST THREW:', e);
  errors.push('exception: ' + e.message);
} finally {
  await ctx.close();
}

if (errors.length) {
  console.log(`\n❌ ${errors.length} check(s) failed`);
  process.exit(1);
}
console.log('\n✅ Smoke test passed');
