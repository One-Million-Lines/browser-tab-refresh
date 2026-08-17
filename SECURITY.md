# Security Policy

## Reporting a vulnerability

Please **do not** open a public issue for security vulnerabilities. Report privately via a GitHub
security advisory on the repository, or the security contact for the One Million Lines organization.
Include the affected version/build, reproduction steps, and impact. We aim to acknowledge within a few days.

## Design

AutoRefreshPage runs entirely on-device with no backend, which removes most server-side risk. Areas of
particular interest:

- **No remote code or assets.** The packaged extension makes no outbound requests and loads no remote
  scripts, styles, fonts, or images. The production bundle is scanned for `fetch`, `XMLHttpRequest`,
  `WebSocket`, `EventSource`, and `sendBeacon` during verification.
- **Untrusted page content.** All page-derived strings are treated as untrusted and rendered only as
  text nodes — never via `innerHTML`. In-page overlays use a shadow root with isolated styles.
- **No dynamic evaluation.** No `eval`, `new Function`, inline event handlers, inline scripts, or remote
  imports. Extension pages use a Manifest V3 CSP (`script-src 'self'; object-src 'self'`).
- **Selector & regex safety.** User selectors and regular expressions are validated with bounded input
  length before use.
- **Import validation.** Imported JSON is validated against an explicit schema and unknown keys are
  stripped, so an import can never smuggle extra fields.
- **CSV export.** Cells beginning with `=`, `+`, `-`, or `@` are prefixed with `'` to neutralize
  spreadsheet formula injection.
- **URL scheme allow-list.** Only `http`, `https`, and (opt-in) `file` are actioned. `javascript:`,
  `data:`, `chrome:`, `chrome-extension:`, `view-source:`, and similar schemes are refused.
- **Least privilege.** Broad host access is never a required permission; each origin is requested at
  runtime from a user gesture and can be revoked.
- **Auto-click rails.** Auto-click is off by default, requires explicit opt-in and site access, refuses
  password/file/payment/destructive targets and high-risk labels, refuses ambiguous matches, and applies
  a 30-second cooldown. It never attempts to bypass CAPTCHAs or logins.

## Non-goals

- The extension only reads pages you can already view; it does not bypass site access controls.
- It does not solve CAPTCHAs, automate logins, or evade bot detection. Randomized timing is a
  convenience feature, not an anti-bot measure.
