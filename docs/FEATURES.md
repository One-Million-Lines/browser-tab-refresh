# Implemented features & deviations

Status of the specification's prioritized scope. **Done** = implemented and wired end-to-end.
**Partial** = core logic present; see the note. **Deferred** = intentionally out of this release.

## P0 — required for first release

| Area | Status | Notes |
| --- | --- | --- |
| Refresh current tab, presets, custom interval | Done | Popup + context menu + shortcut. |
| Fixed / random intervals | Done | Uniform random re-drawn each cycle. |
| Standard (≥30s) durable scheduling + recovery | Done | One-shot alarms; startup reconciliation; no catch-up bursts. |
| Fast (5–29s) best-effort mode | Done | Content-script timer; labeled best effort; falls back to 30s without access. |
| Pause / resume / stop / refresh now / count limit / hard reload | Done | Per job. Generation token guards stale callbacks. |
| Refresh-only needs no host permission | Done | Host access requested only for monitor/interaction. |
| Multi-tab targets + stagger | Done | Current / same-site / window / all; staggered, concurrency-limited. |
| Visual element picker + preview | Done | Hover/arrows/Esc; sample preview; wizard prefilled. |
| Text / number / presence / count extraction | Done | With locale-aware number parsing. |
| Core conditions + baseline semantics | Done | First value never alerts; rolling or original baseline. |
| Alert dedup until cleared | Done | Latch + optional cooldown. |
| Notification, badge, in-page highlight + scroll | Done | Shadow-root overlay; notification click focuses + highlights. |
| Pause while typing / modified-form protection | Done | When site access granted. |
| Safe stop/pause on tab close, origin change, login/CAPTCHA, repeated errors | Done | URL-level auth heuristic; retry-then-pause. |
| Dashboard: jobs + history | Done | Plus profiles, settings, help. |
| Survive worker suspension & restart | Done | State rebuilt from `storage.local`. |
| Import schema-validated; content rendered safely | Done | Unknown keys stripped; text nodes only. |
| No backend / tracking / remote code / outbound calls | Done | Bundle scanned in verification. |
| Permissions match functionality; broad host optional | Done | See `docs/PERMISSIONS.md`. |
| Keyboard-accessible core flows | Done | Focusable controls, labels, works at zoom. |

## P1 — feature-complete targets

| Area | Status | Notes |
| --- | --- | --- |
| Snooze | Done | 5m / 15m / 1h from popup. |
| Activity policy (active/inactive only) | Done | Advanced options. |
| Attribute / element-HTML extraction | Done | HTML flagged as noisy. |
| Selector fallbacks + confidence recovery | Done | Auto-recover ≥0.85 with margin ≥0.15. |
| Ignore numbers / dates / regex patterns, min-change size, stability checks | Done | In normalization + conditions. |
| Notification buttons (Open / Stop) | Done | Wired to controller. |
| Profiles (save / apply / delete) | Done | Save from a job; apply to active tab. |
| Live MutationObserver mode | Done | Debounced; disconnects on stop. |
| Local sound via offscreen | Done | Packaged WAVs; global mute. |
| JSON / CSV export, JSON import | Done | User-initiated Blob downloads. |
| Stop-at time / scheduled start | Partial | Engine honors `stopAt`/`startAt`; not yet exposed in the popup UI. |
| Auto-start URL rules | Partial | Matching + model implemented; auto-start-on-navigate wiring and rule UI deferred. |
| Condition grouping (up to 5, ALL/ANY) | Partial | Engine supports multi-condition ALL/ANY; wizard currently creates one condition. |
| Media protection | Partial | Guard detects audible media; toggle not surfaced in popup. |
| Pause after click/keyboard quiet period | Done | Quiet-period postpone in the interaction guard. |

## P2 — follow-ups

| Area | Status | Notes |
| --- | --- | --- |
| Conditional auto-click with safeguards | Done | Off by default; hard safety rails; 30s cooldown. |
| Repeat sound / max duration | Deferred | Single local sound per alert; global mute provided. |
| Same-origin iframe monitoring | Deferred | Top document only in this release. |
| Shadow-DOM segmented selector path | Partial | Descriptor carries `shadowPath`; picker traverses light DOM only. |
| Ignore selected child subregions | Deferred | Use ignore regex patterns instead. |
| Keep-system-awake (`power`) | Deferred | Omitted from v1 as the spec suggests. |
| Local-file support | Deferred | Depends on Chrome's manual file-access toggle. |

## Notes

The condition engine, storage model, retention, and URL-rule matching already support several
"Partial" items; completing them is primarily additional UI. Nothing in this list was replaced by a
backend, hosted page, external API, analytics, or remotely delivered code.
