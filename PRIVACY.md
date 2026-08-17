# Privacy Policy — AutoRefreshPage

**Effective:** 2026-08-05

AutoRefreshPage is built so that nothing you monitor ever leaves your device.

## What it does

- Reloads the browser tabs you choose, on a schedule you set.
- When you enable monitoring, reads the page (or a single element you select) **locally** to detect changes.
- Stores your jobs, saved profiles, settings, captured values, and a change history in your browser's
  local extension storage (`chrome.storage.local`).
- Shows local alerts: desktop notifications, an in-page highlight, the toolbar badge, and optional
  packaged sounds.

## What it does NOT do

- It does **not** send any page content, URL, title, captured value, or history to any server. There is
  no backend and there are **no outbound network requests** from the extension.
- It does **not** require an account.
- It does **not** collect analytics or telemetry. There is none in this version.
- It does **not** read your browsing history, cookies, credentials, or other tabs' content beyond the
  specific sites you choose to monitor or protect.
- It does **not** use `chrome.storage.sync`, `cookies`, `webRequest`, `declarativeNetRequest`,
  `history`, or clipboard permissions.
- It does **not** use your data for training, advertising, or profiling.

## Site access

Plain auto-refresh needs **no** page access. Reading a page, selecting an element, highlighting,
interaction-aware pausing, and optional auto-click require access to the **specific site** you choose.
Access is requested at the moment you enable those features and can be revoked at any time from
`chrome://extensions`.

## What is stored, and where

- Only in your browser's local extension storage. Optional URL query/fragment redaction for history is
  **on by default**. Page snapshots are stored only when a monitor you configured requires them, capped
  in size, and never include cookies, form contents, passwords, or page source outside your selected target.
- Exports are created by you and saved via the browser's download mechanism. They are never uploaded.

## Removal

Removing the extension deletes its local storage. You can also use **Settings → Delete all local data**
at any time.

## Contact

Open an issue on the project repository under the One Million Lines organization.
