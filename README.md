# AutoRefreshPage — Auto Refresh & Page Monitor

Auto refresh browser tabs, watch a page — or a single element — for changes, and get **local** alerts
when text, numbers, prices, presence, or counts change. Built for Chrome and Edge (Manifest V3).

**100% local.** No account, no backend, no analytics, no telemetry, no ads, and **no outbound network
requests** from the extension. Your configuration, captured values, and history never leave your device.

> Part of the [One Million Lines](https://onemillionlines.com) project. MIT licensed.

---

## Features

**Refresh**

- One- or two-click auto refresh for the current tab, with presets (5s → 1h) or a custom interval.
- Fixed or random intervals (a fresh uniform delay after every refresh).
- Reliable **standard** timing (≥ 30s) and best-effort **fast** timing (5–29s).
- Normal or hard reload (bypass cache), pause / resume / stop, refresh now, snooze, and a refresh-count limit.
- Apply to the current tab, all tabs on a site, a window, or every tab — with staggered reloads.
- Countdown badge, keyboard shortcuts, and right-click menu commands.

**Monitor**

- Point-and-click **element picker** (hover to highlight, arrow keys to fine-tune, Esc to cancel).
- Watch text, a number/price, whether an element exists, or how many match — or a whole page's text.
- Rich conditions: contains / equals / appears / disappears / regex; increases / decreases / above /
  below / crosses / percent change; count changes; and more.
- Locale-aware number parsing (`$1,299.95`, `1.299,95 €`, `CHF 1'299.00`, `12 500`, `-3.5%`).
- Noise controls (ignore whitespace / case / numbers / dates / custom patterns), stability checks,
  cooldowns, and rolling-or-original baselines. The first value is always the baseline and never alerts.
- Local desktop notifications, in-page highlight + scroll, optional packaged sound, and a live
  MutationObserver mode for single-page apps.

**Stay out of your way**

- Postpones a reload while you're typing or have unsaved form edits (when you grant site access).
- Pauses on cross-origin redirects and on login / CAPTCHA pages instead of hammering them.

**Yours to keep**

- A local dashboard with jobs, saved profiles, filterable history, and settings.
- Export configuration/history as JSON or CSV; import validated JSON. One-click delete-all.

---

## Install (unpacked, for development)

```bash
npm ci --include=dev
npm run build
```

Then in Chrome or Edge:

1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and choose the generated `dist/` folder.

To try monitoring, open the local fixtures (`tests/fixtures/index.html`) — e.g. serve them with
`npx serve tests/fixtures` — and pick an element such as the price.

## Scripts

| Command | Description |
| --- | --- |
| `npm run build` | Generate assets and build the production bundle into `dist/`. |
| `npm run build:zip` | Build and produce a Web Store ZIP in `dist-zip/`. |
| `npm run dev` | Watch-mode build for development. |
| `npm run typecheck` | Strict TypeScript type-check (no emit). |
| `npm test` | Run the Vitest unit suite. |
| `npm run test:e2e` | Load the built extension in headless Chrome and smoke-test it (needs `npx playwright install chromium`). |
| `npm run verify` | Type-check, test, and build in one go. |
| `npm run assets` | Regenerate icons and alert sounds (pure Node, no deps). |

## Architecture

Manifest V3 with an ephemeral service worker. Nothing depends on a live popup or a global variable
surviving suspension — runtime state is always reconstructed from `chrome.storage.local`.

```
src/
  background/   service worker: scheduler, job controller, tab events, permissions,
                notifications, offscreen audio, recovery, badge, context menus, router
  content/      injected on demand: picker, selector builder/recovery, extractor,
                interaction guard, live monitor, fast timer, page overlay, auto-click
  offscreen/    tiny audio player for packaged alert sounds
  popup/        Preact popup (fast setup + controls)
  dashboard/    Preact dashboard (jobs, profiles, history, settings, monitor wizard)
  shared/       models, messages, conditions, normalization, number parser, diff,
                url rules, schedule math, validators, constants, defaults
  storage/      repositories (the only code touching storage), migrations, retention
  config/       typed Manifest V3 generation (manifests are never hand-edited)
scripts/        build.mjs (Vite + esbuild), gen-icons.mjs, gen-sounds.mjs
tests/          unit tests + local fixture pages
```

- **Scheduler:** one one-shot `chrome.alarms` per standard job (no drift, no catch-up bursts).
  Fast mode uses a content-script `setTimeout` that messages the worker. Every async callback verifies
  a monotonic **generation token** so a stale timer can never resurrect a stopped or edited job.
- **Storage:** repository layer with per-job write serialization, schema versioning + forward
  migrations, and enforced history retention.
- **Security:** page-derived strings are always rendered as text nodes; overlays live in a shadow root;
  no `eval`/`new Function`/inline scripts; MV3 CSP; imported JSON is schema-validated with unknown keys
  stripped; auto-click has hard safety rails.

## Permissions

Host access is **optional** and requested per-site at runtime — plain auto-refresh needs no page access.
See [`docs/PERMISSIONS.md`](docs/PERMISSIONS.md) for the rationale mapped to every manifest permission.

## Privacy

Everything stays on your device. See [`PRIVACY.md`](PRIVACY.md). There are **zero** extension-origin
network requests; the production bundle is scanned for `fetch`/`XMLHttpRequest`/`WebSocket`/
`EventSource`/`sendBeacon` as part of verification.

## License

[MIT](LICENSE) © One Million Lines.
