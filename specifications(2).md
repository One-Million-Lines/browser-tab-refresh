# AutoRefreshPage – Auto Refresh & Page Monitor

## Product and engineering specification

**Document status:** Build-ready specification  
**Target:** Google Chrome desktop  
**Platform:** Manifest V3 Chrome extension  
**Minimum supported Chrome version:** 120  
**Product model:** Fully local, no account, no backend, no analytics, no telemetry, no advertising, and no outbound API calls

---

## 1. Product identity

### Recommended Chrome Web Store name

**AutoRefreshPage – Auto Refresh & Page Monitor**

This combines a memorable, reasonably distinctive brand with the two strongest search-intent phrases for the product: **auto refresh** and **page monitor**. It describes the product naturally without turning the title into keyword spam.

### Alternative names

1. **AutoRefreshPage – Tab Reloader & Page Monitor**
2. **Page Refresh Monitor by AutoRefreshPage**
3. **ReloadWatch – Auto Refresh & Change Monitor**

Use the first recommendation unless trademark, domain, or Chrome Web Store checks reveal a conflict.

### Suggested short description

> Auto refresh tabs, monitor page changes, and get local alerts when text, numbers, prices, or elements change.

The short description must remain plain text and below the Chrome Web Store limit of 132 characters.

### Product promise

AutoRefreshPage automatically reloads selected browser tabs and can watch a page—or a specific element—for meaningful changes. It then alerts the user locally and can stop, focus, highlight, or optionally click a user-selected element.

### Primary use cases

- Refresh a page at a fixed or randomized interval.
- Refresh the current tab, selected tabs, same-domain tabs, or all tabs.
- Wait for appointment, ticket, product, job, dashboard, auction, or inventory changes.
- Alert when a phrase appears or disappears.
- Alert when a price or numeric value crosses a threshold.
- Track changes to one visually selected page element.
- Keep an authenticated dashboard or status page current.

---

## 2. Goals and non-goals

### Goals

1. Make simple auto-refresh usable within two clicks.
2. Include the major refresh controls users expect from established extensions.
3. Make page monitoring usable without requiring CSS selector knowledge.
4. Support precise text, presence, count, and numeric conditions.
5. Minimize false alerts by normalizing content and providing ignore rules.
6. Keep all configuration, captured values, and history on the user's device.
7. Recover jobs gracefully after service-worker suspension and browser restart.
8. Use permissions incrementally and explain why access is required.
9. Remain useful without an account, website, subscription, or external service.

### Non-goals

- No cloud monitoring while the computer or Chrome is off.
- No email, SMS, Telegram, Slack, Discord, push-server, or webhook delivery.
- No cross-device synchronization.
- No analytics, crash reporting, tracking pixels, remote logging, or usage telemetry.
- No remote configuration, remote code, CDN assets, or remotely loaded JavaScript.
- No arbitrary user-written JavaScript execution in version 1.
- No CAPTCHA solving, login automation, checkout automation, or anti-bot evasion.
- No network interception, request modification, cookie access, or credential storage.
- No full web-scraping workflow, pagination crawler, or data export product.
- No guaranteed millisecond-accurate scheduling.
- No monitoring of restricted Chrome pages such as `chrome://`, the Chrome Web Store, browser settings, or other extension pages.
- No reliable access to closed shadow roots or inaccessible cross-origin frames.

---

## 3. Platform constraints that must shape the implementation

### 3.1 Manifest V3 service workers are ephemeral

The background service worker may stop when idle. Never depend on global variables, an open popup, or an indefinite `setInterval()` for durable state. Persist jobs before acknowledging creation, and reconstruct runtime state from storage whenever the worker wakes.

### 3.2 Reliable background timing starts at 30 seconds

In production Chrome extensions, `chrome.alarms` does not reliably run more frequently than once every 30 seconds and may run later under load, sleep, battery saving, or tab throttling.

Implement two timing modes:

- **Standard mode:** 30 seconds or longer. Use one-shot `chrome.alarms` events and calculate the next interval after every execution. This is the default and the only mode described as reliable.
- **Fast mode:** 5–29 seconds. Use a content-script `setTimeout()` that messages the service worker, which then reloads the tab. Reinject and re-arm after each completed navigation. Label this mode **Best effort** and explain that inactive tabs, discarded tabs, sleeping computers, and browser throttling can delay or stop it.

Never claim that an interval is exact. Display the planned time and actual last-run time separately.

### 3.3 Page access must be explicit

Reloading a tab itself does not require host access. Reading page content, selecting an element, highlighting, detecting interaction, and auto-clicking do.

Use:

- `activeTab` for one-time interaction initiated from the extension action.
- `optional_host_permissions` for persistent monitoring on a site.
- Runtime permission requests triggered only from a user action.

The product should request persistent access to the current origin when the user enables monitoring or interaction-aware behavior. A refresh-only job should not require page-reading permission.

### 3.4 Local-only means local-only

The packaged extension must make no outbound requests. Do not use `fetch`, `XMLHttpRequest`, `sendBeacon`, WebSocket, EventSource, externally hosted fonts, remote images, third-party SDKs, or remote error reporting.

Page navigation and reloads requested by the user are normal browser behavior and are the only network activity caused by the extension.

### 3.5 Page-monitor limitations

- Version 1 monitors the top-level document by default.
- Same-origin iframe support may be added behind an advanced option.
- Cross-origin frame monitoring is excluded from version 1.
- Open shadow roots may be supported using a segmented selector path; closed shadow roots cannot be inspected.
- Content inside canvas, video, WebGL, browser PDF viewer, and cross-origin embedded documents cannot be semantically monitored.
- Chrome internal pages and the Chrome Web Store must show a clear unsupported-page message.

---

## 4. Feature scope

### Priority definitions

- **P0:** Required for the first public release.
- **P1:** Required before calling the product feature-complete.
- **P2:** Valuable follow-up that remains fully local.

### 4.1 Refresh controls

| Feature | Priority | Requirements |
| --- | --- | --- |
| Refresh current tab | P0 | Start from popup with preset or custom interval. |
| Fixed interval | P0 | Seconds, minutes, or hours; standard minimum 30 seconds. |
| Fast interval | P0 | 5–29 seconds, explicitly labeled best effort. |
| Random interval | P0 | User enters minimum and maximum; select a new uniform random delay after every refresh. |
| Presets | P0 | 5s, 10s, 30s, 1m, 5m, 15m, 30m, 1h. Fast presets show the best-effort label. |
| Pause/resume/stop | P0 | Available per job and globally. Resume schedules from the time of resumption. |
| Refresh count limit | P0 | Optional stop after N successful reload initiations. |
| Stop at time | P1 | Optional local date/time deadline. |
| Scheduled start | P1 | Start once at a local date/time, then follow job interval. |
| Hard reload | P0 | Use `chrome.tabs.reload(tabId, {bypassCache: true})`. |
| Normal reload | P0 | Default; use `bypassCache: false`. |
| Countdown | P0 | Popup badge and job UI show approximate next refresh. |
| Refresh on active/inactive condition | P1 | Options: always, only when active, only when inactive. |
| Auto-start URL rules | P1 | Start a saved profile when an opened/navigated URL matches exact URL, origin, or wildcard rule. |
| URL redirect policy | P0 | Stop, follow same origin, or follow any URL with already granted permission. Default: stop if origin changes. |
| Local file support | P2 | Only if the user enabled “Allow access to file URLs” in Chrome. |

### 4.2 Multi-tab controls

| Feature | Priority | Requirements |
| --- | --- | --- |
| Current tab | P0 | Default target. |
| Selected tabs | P0 | Dashboard supports checkboxes and bulk start/stop/profile application. |
| Same-domain tabs | P0 | Apply to tabs matching the active tab's origin. |
| Current window tabs | P0 | Exclude unsupported URLs. Confirm if more than 10 tabs. |
| All browser tabs | P1 | Exclude unsupported URLs; confirm target count. |
| Per-tab intervals | P0 | Each job owns its own schedule and options. |
| Stagger bulk refresh | P0 | Default 500 ms between tab reload commands to prevent a reload burst. Configurable 0–5 seconds. |
| Active jobs list | P0 | Show title, domain, status, next run, interval, monitoring condition, and error. |
| Restore jobs | P0 | Reconcile saved jobs against currently existing tabs after startup. |
| Tab closed handling | P0 | Mark job ended and retain its history; do not reopen tab automatically. |
| Duplicate tabs | P1 | A job is bound to tab ID plus URL identity; never silently attach to a different tab. |

### 4.3 Interaction protection

These features require page access and therefore must request permission for the target origin.

| Feature | Priority | Requirements |
| --- | --- | --- |
| Pause while typing | P0 | Detect focused `input`, `textarea`, `select`, or `contenteditable`. Postpone instead of reload. |
| Pause after click/keyboard | P1 | Postpone for a configurable quiet period, default 15 seconds. |
| Unsaved form protection | P0 | Track user-modified form controls since the last navigation. Default: postpone and show “User editing page.” |
| Resume after inactivity | P0 | Automatically resume when the quiet period ends. |
| Media protection | P2 | Optional pause while audible HTML media is playing. |
| Manual snooze | P1 | Snooze current job for 5m, 15m, 1h, or custom duration. |

### 4.4 Page-monitor targets

| Target | Priority | Stored value |
| --- | --- | --- |
| Visually selected element | P0 | Robust selector descriptor plus extraction configuration. |
| CSS selector | P0 | User-editable advanced field with live validation. |
| Whole page visible text | P1 | Normalized `document.body.innerText`, subject to size cap and ignore rules. |
| Element existence | P0 | Boolean. |
| Matching element count | P0 | Integer. |
| Element text | P0 | Normalized visible text. |
| Element attribute | P1 | Selected safe attribute such as `href`, `src`, `title`, `aria-label`, `value`, or `data-*`. |
| Element HTML | P2 | Sanitized/normalized `innerHTML`; warn that it is noisy. |
| Number/price | P0 | Parsed numeric value plus raw text. |

### 4.5 Visual element picker

The picker is a core differentiator and must feel polished.

#### Picker flow

1. User chooses **Select element on page**.
2. Popup closes and a packaged content script enters selection mode.
3. Hovering shows an outline and compact tooltip containing tag, semantic label, and shortened selector.
4. Click selects the element. `Esc` cancels. Arrow keys may move to parent/child/sibling candidates.
5. A confirmation panel shows a live preview of extracted text/number and selector match count.
6. User chooses what to monitor: text, number, existence, count, or attribute.
7. The monitor editor opens with the selection prefilled.

#### Selector descriptor

Do not store only a brittle `nth-child` selector. Store:

```ts
interface ElementDescriptor {
  cssSelector: string;
  fallbackSelectors: string[];
  tagName: string;
  stableId?: string;
  stableAttributes: Record<string, string>;
  textFingerprint?: string;
  ancestorFingerprint?: string;
  originalMatchCount: number;
  frame: "top";
  shadowPath?: string[];
}
```

#### Selector generation order

1. Unique, stable `id` that does not appear machine-generated.
2. Stable attributes: `data-testid`, `data-test`, `data-qa`, `aria-label`, `name`, `role`, item properties, and meaningful classes.
3. Short ancestor path anchored to a stable parent.
4. `:nth-of-type()` only where required to make the selector unique.
5. Store two or three alternate selectors.

Reject selectors containing extension overlay nodes. Remove the picker overlay completely before taking the baseline.

#### Selector recovery

If the primary selector returns no element:

1. Try fallback selectors.
2. Search same-tag elements using stable attributes.
3. Score candidates using attribute overlap, normalized text fingerprint, and ancestor fingerprint.
4. Auto-recover only at confidence >= 0.85 and when the top candidate exceeds the second candidate by >= 0.15.
5. Record a `selector_recovered` event and show the proposed new selector in history.
6. Below threshold, mark the monitor **Needs attention** and do not treat missing selection as a content change unless the user's condition is specifically “element disappears.”

### 4.6 Extraction and normalization

#### Text normalization pipeline

Apply in this order:

1. Read `innerText` for visible text mode or `textContent` only when explicitly selected.
2. Convert non-breaking spaces to regular spaces.
3. Normalize Unicode to NFC.
4. Normalize CRLF/CR to LF.
5. Collapse horizontal whitespace.
6. Remove leading/trailing whitespace on each line.
7. Collapse more than two consecutive blank lines.
8. Apply user ignore patterns.
9. Apply case folding only when “Ignore case” is enabled.
10. Enforce configured maximum snapshot size.

Default maximum normalized snapshot: **100 KB per monitor**. If truncated, store `truncated: true` and show a warning.

#### Number and price parsing

The numeric extractor must support examples such as:

- `$1,299.95`
- `1.299,95 €`
- `CHF 1’299.00`
- `12 500`
- `-3.5%`

Store the raw string and parsed number. The editor must show the parsed result before saving. Let the user override decimal separator, thousands separator, currency stripping, multiplier, and regex capture group.

If parsing fails, record an extraction error and do not emit a threshold alert.

### 4.7 Monitoring conditions

#### Text conditions

- Any normalized change
- Equals / does not equal
- Contains / does not contain
- Starts with / ends with
- Appears / disappears compared with baseline
- Matches regular expression
- Changes by at least N added/removed characters

Options: ignore case, ignore whitespace, whole-word match, regex flags, and minimum stable checks.

#### Presence/count conditions

- Element appears
- Element disappears
- Match count changes
- Match count increases/decreases
- Count equals, greater than, less than, or crosses a threshold

#### Numeric conditions

- Any numeric change
- Increases / decreases
- Equals / not equal
- Greater than / greater than or equal
- Less than / less than or equal
- Crosses above threshold
- Crosses below threshold
- Changes by absolute amount >= X
- Changes by percentage >= X

Floating-point equality must use a configurable tolerance, default `0.000001`.

#### Condition grouping

P1 supports up to five conditions for one extracted target, combined using **ALL** or **ANY**. Do not build a general automation-programming language.

#### Baseline semantics

- The first successful extraction establishes the baseline and never triggers an alert.
- By default, each successful check becomes the comparison baseline.
- Optional **Compare with original baseline** keeps the first value until manually reset.
- User can manually reset baseline from the monitor editor or history view.
- A transition condition such as “crosses below” fires only when the previous value was on the opposite side.

#### Stability and deduplication

- Default: require one matching check.
- User can require 2–5 consecutive matching checks.
- Do not repeat the same alert until the condition clears and becomes true again, unless repeat-alert mode is enabled.
- Optional cooldown: 1 minute to 24 hours.

### 4.8 Dynamic-page handling

After `tabs.onUpdated` reports `status: "complete"`:

1. Wait the configured settle delay, default 1,500 ms.
2. Inject the extraction script.
3. If selector is absent and retry is enabled, retry every 500 ms for up to 5 seconds.
4. Evaluate the monitor.
5. Schedule the next refresh only after the current cycle finishes.

P1 option: **Detect without reload**. A content script uses `MutationObserver` with a 500 ms debounce to re-evaluate the selected element while the tab is open. It must disconnect when the job stops. This mode remains local and is useful for single-page applications.

### 4.9 Ignore and noise controls

| Feature | Priority | Behavior |
| --- | --- | --- |
| Ignore whitespace | P0 | Enabled by default. |
| Ignore case | P0 | Disabled by default. |
| Ignore regex patterns | P1 | Up to 20 patterns; validate before saving. |
| Ignore numbers | P1 | Useful for timestamps/counters; disabled by default. |
| Ignore dates/times | P1 | Common ISO and locale-style date/time patterns. |
| Ignore selected child elements | P1 | Visual picker allows exclusion subregions. |
| Minimum text-change size | P1 | Alert only after N added/removed characters. |
| Stability checks | P0 | Require condition to remain true across N checks. |

### 4.10 Local alerts

| Alert | Priority | Requirements |
| --- | --- | --- |
| Chrome desktop notification | P0 | Show monitor name, page title/domain, concise old/new values, and timestamp. |
| Notification click | P0 | Focus window/tab, then highlight and scroll to selected element when possible. |
| Notification buttons | P1 | `Open page` and `Stop monitor`. |
| Extension badge | P0 | Countdown for active tab; alert count takes precedence. |
| In-page toast | P0 | Packaged content UI, no page-provided HTML; dismissible. |
| Element highlight | P0 | Brief outline animation; never permanently modify the page. |
| Sound | P1 | One or more packaged audio files played locally through an offscreen document. User gesture required during setup/test. |
| Repeat sound | P2 | Maximum duration and repeat count; always provide a global mute. |

Do not create notification spam. Collapse repeated alerts for the same monitor while one is still displayed.

### 4.11 Actions after a match

Each monitor can perform one or more actions in the following deterministic order:

1. Record history event.
2. Stop or continue refresh according to configuration.
3. Create local notification.
4. Play optional local sound.
5. Focus tab if enabled.
6. Highlight and scroll to selected element.
7. Optionally click a separately user-selected element.

Supported actions:

- Notify and continue.
- Notify and pause.
- Notify and permanently stop.
- Focus tab/window.
- Highlight and scroll.
- Auto-click selected element.

#### Auto-click safety rules

- P1, disabled by default.
- Requires a separate, explicit opt-in and persistent host permission.
- User must visually select the click target and see its preview.
- Never click password fields, file inputs, payment controls, browser permission prompts, CAPTCHA controls, checkout/order submission, destructive buttons, or elements inside unsupported frames.
- Reject targets whose text/accessible name contains high-risk phrases such as `pay`, `purchase`, `place order`, `delete`, `remove account`, `confirm transfer`, or equivalents in supported locales.
- Default to one click per condition transition.
- Apply a hard 30-second click cooldown.
- Maintain an audit record containing timestamp, page URL, selector, and result.
- If the target is ambiguous or selector matches more than one element, do not click.

### 4.12 Error and exception handling

Detect and surface:

- Unsupported/protected URL.
- Missing host permission.
- Tab closed.
- Tab discarded or unloaded.
- Navigation timeout.
- Page load error through `chrome.webNavigation.onErrorOccurred`.
- Redirect outside allowed scope.
- Login/session page heuristic.
- CAPTCHA heuristic.
- Selector missing.
- Selector ambiguous.
- Extraction error.
- Numeric parse error.
- Permission revoked.
- Notification permission disabled.
- Storage quota pressure.
- Schedule delayed by sleep/throttling.

Default recovery policy:

- Retry transient load/extraction errors twice with delays of 5 and 15 seconds.
- Then pause the job and show a local notification unless notifications are disabled.
- CAPTCHA/login heuristics always pause; never attempt to solve or bypass them.
- A missed alarm after computer sleep does not trigger a burst of catch-up refreshes. Execute at most once, then calculate the next future interval.

Captcha detection may inspect page title, visible text, common challenge elements, and URL terms. It must be labeled heuristic and allow per-site disablement because false positives are possible.

### 4.13 Profiles and URL rules

Users can save a job configuration as a reusable profile.

```ts
interface RefreshProfile {
  id: string;
  name: string;
  schedule: ScheduleConfig;
  refresh: RefreshConfig;
  interaction: InteractionConfig;
  monitorTemplate?: MonitorTemplate;
  createdAt: number;
  updatedAt: number;
}
```

URL matching modes:

- Exact URL without hash.
- Origin plus path prefix.
- Origin only.
- User-defined wildcard, converted safely to a regular expression.

Before an auto-start rule is enabled, show which pages it can match. Auto-start monitoring requires host permission for the matched origin. Do not support an invisible global `<all_urls>` rule by default.

### 4.14 History and local export

#### History event types

- Job created/started/paused/resumed/stopped.
- Refresh initiated/completed/failed/delayed.
- Baseline created/reset.
- Change detected.
- Condition matched/cleared.
- Notification shown/clicked.
- Selector recovered/failed.
- Auto-click attempted/succeeded/failed.
- Permission granted/revoked.

For each change event store:

- Timestamp.
- Job and monitor ID.
- URL and page title at check time.
- Old and new normalized values, each capped at 10 KB in history.
- Parsed numeric values when applicable.
- Compact text diff.
- Condition result.
- Action results.

Retention defaults:

- 500 events total.
- 100 events per job.
- 30 days.
- User-configurable downward or up to 5,000 events.

Provide:

- Clear one job's history.
- Clear all history with confirmation.
- Export configuration and/or history as local JSON.
- Export change events as CSV.
- Import configuration JSON after schema validation and user confirmation.

Exports must be initiated by the user and use the browser download API or a Blob/object URL. Never upload exported data.

### 4.15 Privacy controls

- A visible **Local only** status in onboarding and Settings.
- A privacy page that states exactly what is stored.
- One-click deletion of all configuration and history.
- Optional redaction of query parameters and URL fragments in history; enabled by default.
- Do not store page snapshots unless required for a configured monitor.
- Do not store cookies, form contents, passwords, or page source outside the selected extraction target.
- Restrict `chrome.storage.local` access to trusted extension contexts with `setAccessLevel` where supported.
- Do not use `chrome.storage.sync`.
- Do not request `cookies`, `webRequest`, `declarativeNetRequest`, `history`, or clipboard permissions.

---

## 5. User experience specification

### 5.1 Extension popup

Recommended width: 380 px. It must work at 100–200% browser zoom and support keyboard navigation.

#### State A: no active job for current tab

- Page title and hostname.
- Mode tabs: **Refresh** and **Monitor**.
- Interval preset chips.
- Custom interval value and unit.
- Fixed/random toggle; random shows min/max fields.
- Normal/hard reload option.
- Primary button: **Start auto refresh**.
- Secondary action: **Monitor part of page**.
- Target menu: current tab, same-domain tabs, selected tabs, window tabs.
- Link: **Advanced options**.

#### State B: active job

- Large approximate countdown.
- Status: running, waiting for load, postponed, paused, alert, or error.
- Last refresh and next planned refresh.
- Refresh count and configured limit.
- Monitor condition summary if present.
- Buttons: **Refresh now**, **Pause/Resume**, **Stop**.
- Snooze menu.
- Link to job details/history.

#### Popup closing behavior

All jobs continue without the popup. Persist configuration before changing the visible state to running.

### 5.2 Monitor creation wizard

1. **Choose target:** select an element, enter CSS selector, or whole-page text.
2. **Choose value:** text, number/price, existence, count, or attribute.
3. **Choose condition:** context-sensitive condition and expected value.
4. **Choose frequency:** refresh schedule or live MutationObserver mode.
5. **Choose alert/action:** notification, sound, stop/continue, focus, optional click.
6. **Review:** URL scope, granted access, extracted preview, baseline, and final plain-English sentence.

Example review sentence:

> Every 2–4 minutes, reload this page and notify me when “Price” drops below $100. Stop refreshing after the alert.

Do not allow saving until selector, extraction, number parsing, regex, and condition validation succeed.

### 5.3 Dashboard extension page

Open from popup, context menu, or extension options.

Sections:

1. **Active jobs** – searchable table/cards, bulk pause/resume/stop.
2. **Saved profiles** – create, rename, duplicate, apply, export, delete.
3. **History** – filter by job, domain, event, date, and alert status.
4. **Settings** – defaults, permission management, retention, privacy, import/export.
5. **Help** – supported pages, timer limitations, permission explanations, troubleshooting.

### 5.4 Context menus

- Refresh this tab every 30 seconds.
- Refresh this tab every 1 minute.
- Refresh this tab every 5 minutes.
- Monitor part of this page.
- Pause/resume this tab.
- Stop this tab.
- Open AutoRefreshPage dashboard.

Only show contextually valid commands.

### 5.5 Keyboard commands

- Start/pause current tab.
- Stop current tab.
- Refresh now.
- Select element to monitor.

Provide defaults only where they do not conflict commonly; expose Chrome's extension shortcuts page for customization.

### 5.6 Badge behavior

For the active tab:

- Running standard job: rounded remaining seconds/minutes (`29`, `2m`).
- Running fast job: `FAST` or short countdown when feasible.
- Paused: `Ⅱ`.
- Match/alert: `!` with red background.
- Error: `ERR` with dark red background.
- Multiple background alerts and no active-tab job: number of unread alerts.

Badge countdown updates are approximate and should not wake the worker every second in standard mode. Update when the popup is open, on important lifecycle events, and at coarse intervals.

### 5.7 Accessibility

- All controls keyboard operable.
- Visible focus states.
- Semantic labels and ARIA descriptions.
- Do not communicate state using color alone.
- Respect `prefers-reduced-motion`.
- Minimum contrast ratio 4.5:1 for normal text.
- Picker outline and tooltip must remain visible in light and dark pages.
- Support browser zoom up to 200% without clipping core actions.

---

## 6. Technical architecture

### 6.1 Recommended stack

- TypeScript with strict mode.
- Manifest V3.
- Vite or another bundler that produces fully local static bundles.
- React, Preact, Vue, or vanilla TypeScript for popup/dashboard; choose one and keep content scripts framework-free.
- Vitest for unit tests.
- Playwright with a loaded unpacked extension for integration tests where practical.
- ESLint and Prettier.

No runtime dependencies may load code or assets remotely. Prefer small, audited dependencies and lock versions.

### 6.2 Suggested source structure

```text
src/
  background/
    service-worker.ts
    scheduler.ts
    job-controller.ts
    tab-events.ts
    permissions.ts
    notifications.ts
    recovery.ts
  content/
    extractor.ts
    picker.ts
    selector-builder.ts
    selector-recovery.ts
    interaction-guard.ts
    live-monitor.ts
    page-overlay.ts
    fast-timer.ts
  offscreen/
    offscreen.html
    audio.ts
  popup/
    popup.html
    popup.tsx
  dashboard/
    dashboard.html
    dashboard.tsx
  shared/
    messages.ts
    models.ts
    validators.ts
    conditions.ts
    normalization.ts
    number-parser.ts
    diff.ts
    url-rules.ts
    constants.ts
  storage/
    repositories.ts
    migrations.ts
    retention.ts
  assets/
    icons/
    sounds/
tests/
  unit/
  fixtures/
  extension/
```

### 6.3 Extension contexts and responsibilities

#### Service worker

- Owns job lifecycle and durable scheduler decisions.
- Creates/clears alarms.
- Calls `chrome.tabs.reload`.
- Listens for navigation and tab events.
- Injects packaged content scripts.
- Evaluates returned snapshots or delegates pure evaluation to shared functions.
- Creates notifications and updates badge.
- Persists state and history.
- Reconciles state on startup.

#### Content scripts

- Select elements.
- Extract and normalize page values.
- Detect user interaction and unsaved form activity.
- Highlight/scroll/show in-page toast.
- Run MutationObserver live monitoring.
- Operate best-effort fast timer.
- Never receive the full stored job database; receive only configuration needed for the current tab/job.

#### Popup

- Fast current-tab setup and control.
- Reads state using messages; never becomes the scheduler.

#### Dashboard/options page

- Full job/profile/history management.
- Import/export.
- Permission and privacy controls.

#### Offscreen document

- Exists only to play packaged alert audio when necessary.
- Contains no network code and no page data.
- Created on demand and closed/released after playback.

### 6.4 Manifest permissions

Proposed manifest fields:

```json
{
  "manifest_version": 3,
  "minimum_chrome_version": "120",
  "name": "AutoRefreshPage – Auto Tab Refresh & Page Monitor",
  "description": "Auto refresh tabs, monitor page changes, and get local alerts when text, numbers, prices, or elements change.",
  "version": "1.0.0",
  "permissions": [
    "activeTab",
    "alarms",
    "contextMenus",
    "notifications",
    "offscreen",
    "scripting",
    "storage",
    "tabs",
    "webNavigation"
  ],
  "optional_permissions": ["power"],
  "optional_host_permissions": [
    "http://*/*",
    "https://*/*"
  ],
  "background": {
    "service_worker": "service-worker.js",
    "type": "module"
  },
  "action": {
    "default_popup": "popup.html"
  },
  "options_page": "dashboard.html",
  "commands": {},
  "icons": {}
}
```

Review whether `tabs` can be removed after implementation. It is needed only if querying sensitive tab properties such as URL/title beyond what granted host permissions expose. Prefer the smallest final permission set.

Do not declare broad required `host_permissions`. Request each origin at runtime. `file:///*` is not in the default optional request flow; explain Chrome's manual file-access switch if local-file support is added.

The optional `power` permission supports a user-enabled **Keep system awake while jobs run** feature. It is P2 and should be omitted entirely from version 1 if not implemented.

### 6.5 Scheduler design

Use one one-shot alarm per standard-mode job rather than a repeating alarm. This supports random intervals and prevents drift/catch-up surprises.

Alarm name format:

```text
AutoRefreshPage:job:<job-id>
```

#### Standard scheduling algorithm

```text
start job
  validate target tab
  persist job as running
  compute delay
  persist scheduledAt
  create one-shot alarm

alarm fires
  load job from storage
  verify running state and generation token
  verify deadline/count/tab/URL/interaction rules
  initiate one refresh cycle
  wait for navigation completion or timeout
  run monitor if configured
  persist result
  if still running, compute a fresh delay and create next one-shot alarm
```

Each job has a monotonically increasing `generation` number. Alarm handlers and async callbacks must verify the generation before changing state. This prevents an old callback from rescheduling a job after the user stopped or edited it.

#### Random delay

For uniform random timing:

```ts
delayMs = minMs + crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * (maxMs - minMs);
```

Round only for display, not internal scheduling. Require `max >= min` and standard-mode values >= 30 seconds.

#### Fast-mode scheduling

- Inject `fast-timer.js` after each completed load.
- Content script sets one timeout and sends `{type: "FAST_TIMER_DUE", jobId, generation}`.
- Service worker verifies job/generation/tab before calling reload.
- Re-arm only after navigation completes and monitor evaluation finishes.
- If injection or message delivery fails, mark fast mode delayed and offer conversion to 30-second standard mode.
- Never use an offscreen document merely to bypass alarm timing restrictions.

#### Refresh-now behavior

- Does not increment generation.
- Cancels/postpones the currently planned timer.
- Performs one cycle immediately.
- Reschedules the next cycle from completion time.
- Counts toward the refresh limit unless the user explicitly chooses a manual browser reload outside the extension.

### 6.6 Job state machine

States:

```text
draft
scheduled
running
waiting_for_load
settling
checking
postponed
paused
matched
error
stopped
orphaned
```

Important transitions:

- `scheduled -> waiting_for_load` when reload begins.
- `waiting_for_load -> settling` on completed navigation.
- `settling -> checking` after delay.
- `checking -> matched` when condition transitions true.
- `checking -> scheduled` when cycle finishes normally.
- Any active state -> `postponed` when interaction guard blocks refresh.
- Any active state -> `paused` on CAPTCHA/login/error policy.
- Tab removal -> `orphaned`, then terminal `stopped` after history record.
- User stop always increments generation, clears timers/alarms, disconnects live monitors, and ends in `stopped`.

Persist only stable states. Transient state can also be mirrored in `storage.session` for UI responsiveness, but durable recovery must depend on `storage.local`.

### 6.7 Navigation correlation

Maintain a cycle ID per refresh attempt. A `tabs.onUpdated` completion event must be correlated to the expected tab and current cycle. Ignore duplicate/out-of-date completion events.

Use a navigation timeout, default 45 seconds. On timeout, query the tab once, record the result, and apply retry policy. A redirect is evaluated against the job's URL policy before extraction.

### 6.8 Messaging protocol

Use a discriminated TypeScript union and runtime validation for every message.

```ts
type ExtensionMessage =
  | { type: "GET_CURRENT_TAB_STATE" }
  | { type: "CREATE_JOB"; payload: CreateJobInput }
  | { type: "UPDATE_JOB"; jobId: string; patch: JobPatch }
  | { type: "CONTROL_JOB"; jobId: string; action: "pause" | "resume" | "stop" | "refresh_now" }
  | { type: "START_PICKER"; tabId: number }
  | { type: "PICKER_RESULT"; payload: PickerResult }
  | { type: "EXTRACT"; payload: ExtractionRequest }
  | { type: "EXTRACTION_RESULT"; payload: ExtractionResult }
  | { type: "INTERACTION_STATE"; payload: InteractionState }
  | { type: "FAST_TIMER_DUE"; jobId: string; generation: number }
  | { type: "LIVE_CHANGE"; payload: ExtractionResult };
```

Never trust content-script messages blindly. Verify sender tab ID, job ownership, generation, and expected message shape.

### 6.9 Data model

```ts
type JobStatus =
  | "scheduled"
  | "running"
  | "waiting_for_load"
  | "settling"
  | "checking"
  | "postponed"
  | "paused"
  | "matched"
  | "error"
  | "stopped"
  | "orphaned";

interface RefreshJob {
  schemaVersion: number;
  id: string;
  generation: number;
  name: string;
  tabId: number;
  windowId: number;
  createdUrl: string;
  expectedOrigin: string;
  currentUrl?: string;
  pageTitle?: string;
  status: JobStatus;
  schedule: ScheduleConfig;
  refresh: RefreshConfig;
  targetPolicy: TargetPolicy;
  interaction: InteractionConfig;
  monitor?: MonitorConfig;
  actions: ActionConfig;
  counters: JobCounters;
  runtime: PersistedRuntime;
  createdAt: number;
  updatedAt: number;
}

interface ScheduleConfig {
  mode: "fixed" | "random";
  timerMode: "standard" | "fast_best_effort";
  intervalMs?: number;
  minIntervalMs?: number;
  maxIntervalMs?: number;
  startAt?: number;
  stopAt?: number;
  maxRefreshes?: number;
  activityPolicy: "always" | "active_only" | "inactive_only";
}

interface RefreshConfig {
  bypassCache: boolean;
  settleDelayMs: number;
  navigationTimeoutMs: number;
  retryCount: number;
  bulkStaggerMs: number;
}

interface TargetPolicy {
  urlPolicy: "exact" | "same_origin" | "follow_permitted";
  originalUrlWithoutHash: string;
  stopOnOriginChange: boolean;
}

interface InteractionConfig {
  pauseWhileTyping: boolean;
  protectModifiedForms: boolean;
  quietPeriodMs: number;
  pauseOnMedia: boolean;
}

interface MonitorConfig {
  id: string;
  target: MonitorTarget;
  extraction: ExtractionConfig;
  normalization: NormalizationConfig;
  conditions: MonitorCondition[];
  conditionMode: "all" | "any";
  baselineMode: "rolling" | "original";
  baseline?: ExtractedValue;
  previous?: ExtractedValue;
  stableChecksRequired: number;
  consecutiveMatches: number;
  alertLatched: boolean;
  cooldownMs?: number;
  lastAlertAt?: number;
}

interface PersistedRuntime {
  scheduledAt?: number;
  lastStartedAt?: number;
  lastCompletedAt?: number;
  postponedUntil?: number;
  cycleId?: string;
  lastError?: SerializedError;
}
```

Use `crypto.randomUUID()` for IDs.

### 6.10 Storage design

Use `chrome.storage.local` for jobs, profiles, settings, and compact history. Default Chrome local quota is 10 MB, so enforce retention and show bytes in use.

Suggested keys:

```text
meta                 -> schema version, install timestamp
settings             -> global settings
jobs:index           -> job IDs
job:<id>              -> one RefreshJob
profiles:index       -> profile IDs
profile:<id>          -> one RefreshProfile
history:index         -> ordered event IDs or compact chunks
history:chunk:<n>     -> bounded event arrays
permissions:origins   -> origins the app believes were granted; reconcile with Chrome
```

Requirements:

- Repository layer is the only code that accesses storage directly.
- Writes that change job state and next schedule must be serialized per job.
- Store a schema version and implement forward migrations.
- On migration failure, preserve data, pause jobs, and offer local JSON export.
- Run retention after appending history and during startup.
- Do not request `unlimitedStorage` for version 1.

### 6.11 Startup recovery

On `runtime.onStartup`, `runtime.onInstalled`, and first worker activation:

1. Load schema and migrate if required.
2. Load active jobs.
3. Fetch current tabs and map by tab ID.
4. Mark missing-tab jobs orphaned/stopped.
5. Verify tab URL against target policy.
6. Query all alarms and remove stale extension alarms.
7. Recreate missing standard alarms using a future time.
8. Reinject fast timer/live monitor/interaction guard where permitted.
9. Never execute multiple missed intervals.
10. Refresh badge and active-job UI state.

Alarms may not always survive browser restart, so persisted `scheduledAt` is authoritative for recovery but not a reason to execute a catch-up burst.

### 6.12 Diff implementation

P0 compact text diff:

- Use a bounded character or line diff algorithm.
- Cap each value at 10 KB for diff computation in history.
- Abort expensive computation after 50 ms and fall back to prefix/suffix summary.
- Produce added/removed character counts and a short highlighted excerpt.
- Escape all text before rendering; never inject captured page HTML.

P1 list-aware summary:

- If the normalized value contains repeated lines, calculate added/removed unique lines.
- Display summaries such as “3 lines added, 1 removed.”

### 6.13 Security requirements

- Use extension-isolated content-script world unless a feature strictly requires otherwise.
- Never use `eval`, `new Function`, inline event handlers, inline scripts, or dynamic remote imports.
- Configure extension-page CSP compatible with Manifest V3.
- Treat all page-derived strings as untrusted.
- Render page content using text nodes, never unsanitized `innerHTML`.
- Validate CSS selectors and regex safely; cap regex input length and execution surface.
- Do not execute scripts supplied by a webpage, imported profile, or user text.
- Validate imported JSON against an explicit schema and strip unknown properties.
- Block dangerous URL schemes: `javascript:`, `data:`, `chrome:`, `chrome-extension:`, `view-source:`, and others not explicitly supported.
- Content overlays must use a shadow root with isolated styles and a very high but bounded z-index.
- Do not expose stored job/history data to content scripts globally.
- Do not log captured values to the console in production builds.
- Auto-click must follow all safety constraints in section 4.11.

---

## 7. Detailed functional rules

### 7.1 Starting a refresh-only job

1. Validate page URL and interval.
2. No host permission is requested.
3. Persist job.
4. Start timer.
5. Update badge and popup.
6. On timer, verify tab and policies, reload, record completion, reschedule.

### 7.2 Starting a monitor job

1. Verify supported URL.
2. Request optional host permission for current origin from a user gesture.
3. Let user select/configure target.
4. Perform preview extraction.
5. Save successful extraction as baseline.
6. Persist job and start schedule/live observer.
7. On each cycle, extract, normalize, compare, evaluate, record, and act.

If permission is denied, retain the unsaved draft in extension UI memory for the current session and offer refresh-only mode. Do not repeatedly prompt.

### 7.3 Pause semantics

- Pause clears the alarm or fast timer and disconnects live observers.
- Pause preserves baseline, counts, configuration, and history.
- Resume validates tab, URL, and permission; it schedules from now.
- Stop is terminal for that job instance but does not delete history.
- Restart creates a new generation and can retain or reset the baseline based on user choice.

### 7.4 Random intervals

- Choose a new random value after each completed cycle.
- Show the configured range and the next selected delay.
- Bulk jobs must independently randomize each tab.
- Never describe randomized timing as bypassing bot detection.

### 7.5 Redirects and URL changes

- Hash-only change: continue.
- Same-origin path/query change: follow only if policy permits; update current URL.
- Origin change: pause by default and request explicit user decision.
- Permission does not automatically expand to a new origin.
- If a redirect leads to login/CAPTCHA heuristic, pause.

### 7.6 Browser sleep and delayed jobs

If actual run time exceeds `scheduledAt` by more than max(60 seconds, 25% of interval):

- Record `schedule_delayed`.
- Execute only one current cycle if the tab still exists and job is eligible.
- Calculate the next run from completion time.
- Never loop over missed occurrences.

### 7.7 Bulk operations

- Display exact target count before starting.
- Skip unsupported tabs and list them after completion.
- Use configured stagger.
- Limit job creation concurrency to five.
- If a target needs monitoring permission, group requested origins clearly; prefer per-origin consent over `<all_urls>`.
- A failure for one tab must not roll back successful independent jobs.

---

## 8. Settings defaults

| Setting | Default |
| --- | --- |
| Refresh interval | 1 minute |
| Refresh method | Normal |
| Random interval | Off |
| Settle delay | 1.5 seconds |
| Navigation timeout | 45 seconds |
| Retry count | 2 |
| Bulk stagger | 500 ms |
| Pause while typing | On when site access is granted |
| Protect modified forms | On when site access is granted |
| Interaction quiet period | 15 seconds |
| Stop on origin change | On |
| Stop on CAPTCHA/login heuristic | On |
| Ignore whitespace | On |
| Ignore case | Off |
| Stability checks | 1 |
| Alert cooldown | Until condition clears |
| Desktop notification | On for monitors |
| Sound | Off |
| Focus tab on alert | Off |
| Stop refresh on match | On |
| Auto-click | Off |
| URL query/fragment redaction in history | On |
| History retention | 30 days / 500 total / 100 per job |

---

## 9. Validation and error copy

Use direct, non-technical language.

| Situation | User-facing copy |
| --- | --- |
| Standard interval below 30s | “Chrome may delay background timers below 30 seconds. Use Fast mode as best effort, or choose 30 seconds or more.” |
| Unsupported page | “Chrome does not allow extensions to refresh or inspect this page.” |
| Monitoring permission needed | “To read this page and detect changes, AutoRefreshPage needs access to this site. Nothing is sent anywhere.” |
| Permission denied | “Site access was not granted. You can still use refresh-only mode.” |
| Selector missing | “The selected element could not be found. The page layout may have changed.” |
| Selector ambiguous | “This selector now matches multiple elements. Choose the element again.” |
| Numeric parse failure | “AutoRefreshPage found the text, but could not read it as a number. Review the number format.” |
| User editing | “Refresh postponed while you edit this page.” |
| Login/CAPTCHA | “Refresh paused because the page may require your attention.” |
| Browser sleep delay | “This check ran late because Chrome or the computer was inactive.” |
| Tab closed | “The tab was closed, so this job stopped.” |

---

## 10. Testing strategy

### 10.1 Unit tests

Required coverage:

- Fixed and random delay calculation, including boundaries.
- Generation-token stale callback prevention.
- URL and wildcard matching.
- Redirect policy.
- Text normalization.
- Ignore regex validation and application.
- Locale-aware numeric parsing.
- Every condition operator and threshold crossing.
- Baseline modes.
- Stability checks, latching, cooldown, and repeat alerts.
- Selector construction scoring.
- Selector recovery confidence calculation.
- Diff caps and timeout fallback.
- Storage migrations.
- History retention.
- Message validation.
- Import schema validation and unknown-key stripping.

### 10.2 Local fixture pages

Create packaged/local test fixtures for:

- Static text and price changes.
- European/US/Swiss number formats.
- Element appears/disappears.
- Multiple selector matches.
- Dynamically changing React-like DOM.
- MutationObserver updates without navigation.
- Modified form protection.
- Media playing state.
- Slow content insertion after load.
- Same-origin redirect simulation.
- Page with changing timestamp noise.
- Open shadow root.
- CAPTCHA/login heuristic samples without connecting to real services.

### 10.3 Extension integration tests

- Create, pause, resume, stop, and restore a job.
- Reload active and inactive tabs.
- Normal vs bypass-cache invocation.
- 30-second alarm scheduling and recovery.
- Fast-mode re-arm after reload.
- Browser/service-worker restart recovery.
- Closing a monitored tab.
- Permission grant, denial, and revocation.
- Picker start/cancel/select.
- Notification click focuses correct tab.
- Sound is local and offscreen document lifecycle is bounded.
- Bulk jobs stagger correctly.
- No double scheduling after rapid edits.
- Stop during a navigation prevents rescheduling.
- Auto-click never runs on blocked targets.
- Import/export round trip.

### 10.4 Privacy/network test

Run the extension through all major flows while monitoring extension-origin network requests. Acceptance criterion: **zero outbound requests from extension contexts**. Normal navigations/reloads by the browser are expected.

Search the production bundle for:

- `fetch(`
- `XMLHttpRequest`
- `WebSocket`
- `EventSource`
- `sendBeacon`
- `http://`
- `https://`
- known analytics SDK strings

Any match must be reviewed. Documentation strings are allowed only if not executable and preferably omitted from the production package.

### 10.5 Performance targets

- Popup first meaningful render: under 150 ms on a typical desktop after warm load.
- Content script idle overhead: no polling except configured fast/live modes.
- Normal extraction: under 50 ms for a selected element.
- Whole-page normalization: under 100 ms for pages up to configured cap.
- Service worker must return to idle after work completes.
- No more than one active picker, interaction guard, fast timer, or live observer per job/tab.
- No unbounded arrays, history, logs, mutation queues, or retry loops.

---

## 11. Acceptance criteria

The first public release is acceptable when all P0 items below pass:

1. User can start fixed or random refresh for the current tab.
2. User can apply refresh to selected, same-domain, or current-window tabs.
3. Standard jobs use durable 30-second-or-longer scheduling and recover after worker restart.
4. Fast 5–29-second jobs work on supported pages and are clearly labeled best effort.
5. User can pause, resume, stop, refresh now, limit count, and hard reload.
6. Refresh-only mode works without page-reading host permission.
7. User can visually select a page element and preview its extracted value.
8. Text, number, presence, and count monitoring work.
9. Core text and numeric conditions work with correct baseline semantics.
10. First extraction never causes an alert.
11. Alerts are deduplicated until the condition clears.
12. Desktop notification, badge, in-page highlight, and scroll-to-change work locally.
13. Pause-while-typing and modified-form protection work when permission is granted.
14. Jobs stop or pause safely on tab closure, origin change, login/CAPTCHA heuristic, and repeated errors.
15. Dashboard lists and controls all jobs and displays local history.
16. Settings, jobs, baselines, and histories survive service-worker suspension and browser restart where their tabs survive.
17. Imported configuration is schema-validated; captured content is rendered safely.
18. No backend, tracking, remote code, remote assets, or extension-origin outbound requests exist.
19. Required permissions match implemented functionality and broad host access is optional.
20. Core flows are keyboard accessible and understandable at 200% zoom.

---

## 12. Recommended implementation phases

### Phase 1: refresh foundation

- Manifest, build, popup, storage repositories.
- Current-tab fixed/random scheduling.
- Standard and fast modes.
- Pause/resume/stop/refresh now/count limit.
- Tab event correlation, generation token, startup recovery.
- Badge, basic dashboard, context menus.

### Phase 2: monitoring foundation

- Runtime host-permission flow.
- Element picker and selector builder.
- Text, number, presence, and count extraction.
- Normalization, baseline, core conditions.
- Notification, highlight, scroll, local history.

### Phase 3: robustness and multi-tab

- Bulk targets and staggering.
- Interaction/form protection.
- Redirect/error/CAPTCHA/login handling.
- Selector fallbacks/recovery.
- Noise rules, stability checks, cooldown.
- Profiles and URL rules.

### Phase 4: advanced local features

- Live MutationObserver mode.
- Packaged alert sounds via offscreen document.
- Conditional auto-click with safeguards.
- Scheduled start/stop, active/inactive policy, snooze.
- JSON/CSV import/export.
- List-aware diffs and advanced history filters.

Do not begin Phase 4 until the scheduler recovery, permission lifecycle, and monitor false-alert tests are stable.

---

## 13. Chrome Web Store readiness

### Single purpose

Describe the extension's single purpose as:

> Automatically keep selected web pages current and locally alert the user when chosen page content changes.

Refresh, monitoring, local alerts, highlighting, and the restricted post-match actions all support this purpose.

### Privacy disclosure

The privacy policy and store disclosures must accurately state:

- Page access is requested only for sites the user chooses to monitor or protect from interaction-time reloads.
- Selected page content and monitor history are processed and stored locally.
- No personal data, browsing data, or page content is transmitted.
- The extension has no analytics, tracking, advertising, or external service integration.
- Removing the extension removes its local Chrome extension storage.

### Listing guidance

- Keep the recommended product name concise and unique.
- Use “auto refresh,” “page monitor,” “tab reloader,” and “change alerts” naturally in the listing, without repetitive keyword lists.
- Do not mention competitor names.
- Do not market random timing as anti-bot evasion.
- Screenshots should show: quick refresh setup, visual element selection, numeric condition, local notification/diff, and multi-job dashboard.
- Store screenshots must represent actual UI and implemented features.

---

## 14. Definition of done for the coding agent

The coding agent must deliver:

1. Complete source code and reproducible local build.
2. Manifest V3 production package with no remote dependencies at runtime.
3. README with setup, unpacked installation, build, test, and packaging instructions.
4. Permission rationale mapped to every manifest permission.
5. Unit and extension integration tests described above.
6. Local fixture pages for monitor testing.
7. A privacy policy matching actual behavior.
8. Chrome Web Store title, short description, detailed description draft, and screenshot plan.
9. A documented list of implemented P0/P1/P2 features and any deviations.
10. Evidence from the privacy/network test showing no extension-origin outbound calls.
11. A ZIP suitable for Chrome Web Store submission after manual asset and policy review.

The agent must not silently replace constrained functionality with a backend, hosted page, external API, analytics product, or remotely delivered code.

---

## 15. Authoritative platform references

- Chrome alarms API: <https://developer.chrome.com/docs/extensions/reference/api/alarms>
- Chrome tabs API: <https://developer.chrome.com/docs/extensions/reference/api/tabs>
- Chrome scripting API: <https://developer.chrome.com/docs/extensions/reference/api/scripting>
- Chrome storage API: <https://developer.chrome.com/docs/extensions/reference/api/storage>
- Chrome notifications API: <https://developer.chrome.com/docs/extensions/reference/api/notifications>
- Permission declarations: <https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions>
- Chrome Web Store listing guidance: <https://developer.chrome.com/docs/webstore/best-listing>
- Chrome Web Store listing requirements: <https://developer.chrome.com/docs/webstore/program-policies/listing-requirements>

These references should be rechecked immediately before final implementation and store submission because Chrome extension behavior and policies can change.
