# Permission rationale

Every permission maps to implemented functionality. Broad host access is **never** required — it is
requested per-site at runtime and can be revoked.

## Required permissions

| Permission | Why it is needed |
| --- | --- |
| `alarms` | Durable standard-mode scheduling (one one-shot alarm per job) that survives service-worker suspension. |
| `tabs` | Read the active tab's URL/title to set up jobs, reconcile jobs to tabs on startup, and reload the right tab. |
| `scripting` | Inject the on-demand content script (picker, extractor, interaction guard, live monitor, fast timer) into sites you grant access to. |
| `activeTab` | One-time interaction (e.g. starting the picker) on the current tab from a user action, without persistent host access. |
| `storage` | Store jobs, profiles, settings, captured values, and history locally in `chrome.storage.local`. |
| `notifications` | Show local desktop alerts when a monitored change is detected. |
| `contextMenus` | Right-click commands to refresh, monitor, pause/resume, stop, and open the dashboard. |
| `webNavigation` | Detect page-load errors so a failed reload is retried/paused instead of silently looping. |
| `offscreen` | Play packaged alert sounds locally via a short-lived offscreen document (service workers can't play audio). |

## Optional host permissions

| Permission | Why it is needed |
| --- | --- |
| `http://*/*`, `https://*/*` (optional) | Requested **per origin, at runtime** only when you enable monitoring, element highlighting, interaction-aware pausing, or auto-click for a specific site. Plain auto-refresh does not request any host access. |

## Deliberately NOT requested

`cookies`, `webRequest`, `declarativeNetRequest`, `history`, clipboard, `storage.sync`,
`unlimitedStorage`, `debugger`, and required (non-optional) `host_permissions` / `<all_urls>`.

## Notes

- `file:///*` is not in the optional request flow. Local-file support depends on Chrome's manual
  "Allow access to file URLs" toggle for the extension.
- Reloading a tab does not itself require host access; only reading and in-page features do.
