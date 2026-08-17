# Chrome Web Store listing (draft)

Review and adjust before submission. Screenshots must show real, implemented UI.

## Name

**AutoRefreshPage – Tab Refresh & Page Monitor**

## Short description (≤ 132 chars)

> Auto refresh tabs, monitor page changes, and get local alerts when text, numbers, prices, or elements change.

## Category

Productivity

## Single purpose

> Automatically keep selected web pages current and locally alert the user when chosen page content changes.

## Detailed description

Keep pages current and never miss a change — all on your device.

AutoRefreshPage auto-refreshes the tabs you choose and can watch a page, or a single element you point
at, for meaningful changes: a price crossing a threshold, a status appearing, a phrase changing, a count
going up. When it detects a change it alerts you locally — a notification, an in-page highlight, and an
optional sound — and can stop, pause, or keep refreshing.

Simple by default, powerful when you need it:

• Two-click auto refresh with presets (5s–1h), custom, fixed, or random intervals
• Reliable timing at 30s+ and best-effort fast timing at 5–29s
• Normal or hard reload, pause/resume/stop, refresh now, snooze, and a refresh limit
• Apply to one tab, a whole site, a window, or every tab
• Point-and-click element picker — no CSS knowledge needed
• Text, number/price, existence, and count monitoring with clear conditions
• Locale-aware number parsing ($1,299.95 · 1.299,95 € · CHF 1'299.00 · 12 500 · -3.5%)
• Noise controls, stability checks, cooldowns, and a live mode for single-page apps
• Postpones reloads while you type or have unsaved edits; pauses on login/CAPTCHA pages
• A local dashboard with jobs, profiles, filterable history, and JSON/CSV export

100% local: no account, no server, no analytics, no ads, and no data ever leaves your device. Plain
auto-refresh needs no site access; page-reading features ask for access only to the sites you choose.

## Permission justification (store form)

See `docs/PERMISSIONS.md`. Summary: `alarms`/`tabs`/`scripting`/`activeTab`/`storage`/`notifications`/
`contextMenus`/`webNavigation`/`offscreen` are used for scheduling, targeting the right tab, on-demand
page reading, local alerts, menus, load-error handling, and local audio. Host access is optional and
per-site.

## Data usage disclosures

- Does the item collect user data? **No.**
- No data is sold or transferred; no analytics; no remote code.

## Screenshot plan (1280×800)

1. Quick refresh setup in the popup (preset chips + Start).
2. Visual element selection on a sample product page.
3. Numeric condition in the monitor wizard ("drops below $100") with the review sentence.
4. A local desktop notification + in-page highlight showing old → new.
5. The multi-job dashboard with history.
