# Contributing

Thanks for your interest in AutoRefreshPage.

## Getting started

```bash
npm install
npm run verify   # type-check + unit tests + build
```

Load the built `dist/` folder as an unpacked extension (`chrome://extensions` → Developer mode → Load
unpacked) to try changes.

## Ground rules

- **Local only, forever.** Never add outbound network requests, remote code/assets, analytics, or
  telemetry. The extension must make **zero** extension-origin network calls. CI and reviewers scan the
  bundle for `fetch`/`XMLHttpRequest`/`WebSocket`/`EventSource`/`sendBeacon`.
- **No dynamic evaluation.** No `eval`, `new Function`, inline scripts, or remote imports.
- **Untrusted page content.** Render page-derived strings as text nodes only. Keep overlays in a shadow root.
- **Least privilege.** Don't add required host permissions or new permissions without a clear, documented
  need. Prefer per-origin runtime requests.
- **Manifests are generated.** Edit `src/config/*`, not a hand-written `manifest.json`.
- **Storage goes through the repository layer** (`src/storage/repositories.ts`). Don't touch
  `chrome.storage` elsewhere.

## Code style

- TypeScript strict mode. Keep content scripts framework-free; the popup and dashboard use Preact.
- Prefer small, pure, testable functions in `src/shared` — add unit tests in `tests/unit`.
- Run `npm run typecheck` and `npm test` before opening a PR.

## Tests

- Unit tests use Vitest (`npm test`).
- Local fixture pages for manual/monitor testing live in `tests/fixtures/`.

## Commit / PR

- Keep PRs focused and describe user-facing impact.
- Update `README.md`, `docs/`, and `PRIVACY.md` when behavior or permissions change.
