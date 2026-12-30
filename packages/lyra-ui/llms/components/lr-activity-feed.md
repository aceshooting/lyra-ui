<!-- GENERATED from llms/agent-tools/lr-activity-feed.md -->

# `lr-activity-feed`

- **Import** `import '@aceshooting/lyra-ui/components/lr-activity-feed.js';` (stable alias, registers tag)
- **Class** `LyraActivityFeed`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/activity-feed/activity-feed.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 34 parts, 12 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-activity-feed-bg`; `entry`: `--lr-activity-feed-compact-entry-padding`; `header`: `--lr-activity-feed-compact-header-padding`; `status-dot`: `--lr-activity-feed-live-status-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-activity-feed`

An append-only streaming log of granular agent actions ("Searching the web…", "Read the
application entry point"), collapsing to a localized "Completed N steps" summary once the run is over. Entries
stay in the order they were added; to change one, such as its `status`, assign a new list with a new
object for it — a list of steps that all change in place belongs to `<lr-task-list>` instead. Implements the shared follow (stick-to-bottom) contract. Focus is repaired rather than
silently dropped when the control holding it disappears: collapsing (`expanded` becoming `false`)
moves focus already inside the body to `[part="header"]` before the body is hidden, and removing
the specific `entries` row that held focus does the same once that render (and, while virtualized,
the internal `<lr-virtual-list>`'s own follow-up render) has settled. Focus that is elsewhere is
left alone — appending a live entry never steals focus from an unrelated, still-present control.
Above `virtualizeAt`
entries, the body renders through an internal `<lr-virtual-list>` instead of a plain keyed list.
The plain list's `[part="body"]` is a tab stop only while it overflows its cap, so a keyboard user
can scroll a long log while a short one adds no stop; the virtual list is its own keyboard target.

**Methods:** `focus(options?)` and `blur()` target the header button. A connected focus or click request
before the first render waits for the button. Host `click()` activates the rendered button and
honors cancellation of `lr-toggle-request`.

`--lr-activity-feed-header-hover-bg` and `--lr-activity-feed-header-active-bg`
set the header's pointer feedback, and that of the disclosure entries.

`entries` retains the newest 10,000 identities. The visible `limit` part discloses omitted entries
through `activityFeedInputLimit`, with `count` and `total` placeholders, and an `expandedEntryIds` list above its input limit. The existing follow and
tail controls reach the newest retained entry. After changing external state read by a stable
`renderText` or `formatTimestamp` callback, call `requestUpdate()` to refresh rendered rows. A
`formatTimestamp` that throws, or returns `null`/`undefined`, falls back to the default time.

**Properties:** `entries: ActivityEntry[] = []` (attribute: false) — `ActivityEntry { id: string;
text: string; icon?: string; timestamp?: Date | string; variant?: LyraVariant; kind?: ActivityEntryKind; status?:
ToolStatus; durationMs?: number; detail?: string; children?: readonly ActivityEntry[]; data?: unknown }`
(exported here). `icon` is a literal glyph hint (e.g. an emoji), the same convention
`lr-tool-call-chip.icon` uses; a small variant dot renders in its place when omitted. Empty/blank
ids and later duplicate ids are omitted before the summary, keyed render, or virtualization path is
chosen. `LyraVariant = 'neutral' | 'brand' | 'success'
| 'warning' | 'danger'` is the library-wide semantic vocabulary, so an entry is toned with the same
five values as every other `variant` in the library. An invalid `timestamp` string is treated as
unset. `data` is an opaque caller payload (e.g. the source record an entry summarizes) — never read
or rendered by this component. It is retained by reference, never deep-cloned, through the owned
`entries` snapshot, and handed back to `renderText` on every render, so a consumer needing richer
per-entry context does not have to re-derive it by re-scanning its own source array by id. `mode: 'live' | 'post-hoc' =
'live'` (reflected), `follow: boolean = true` (reflected), `expanded: boolean = false` (reflected),
`label?: string` — omission localizes `activityFeedLabel` (`'Activity'` in the built-in English
catalog), while any supplied string is a verbatim override, including `'Activity'` under a
non-English `.strings` catalog and `''`. A present host `aria-label` names the owned list in both
plain and virtualized rendering paths while `label` remains the visible header text. Host
`aria-labelledby` and `aria-describedby` likewise reach that semantic list in both rendering paths —
`withTimestamps: boolean = false` (attribute `with-timestamps`) — adds a trailing `<time>` per
entry,
`formatTimestamp?: (date: Date) => string` (attribute: false), `renderText?: (entry: ActivityEntry)
=> TemplateResult` (attribute: false) — overrides the default plain-text `entry-text` rendering with
arbitrary rich content (e.g. rendered markdown, or markdown plus a trailing tool-call chip list),
identically whether or not the feed is currently virtualized; replaces the plain text **inside**
the persistent `[part="entry-text"]` wrapper rather than removing that part, and `virtualizeAt: number = 199` (attribute
`virtualize-at`). `size: LyraSize = 'm'` (reflected) — density on the shared size scale: `s` (and
the smaller `xs`/`2xs`) tightens the header and entry-row padding and gap for dense transcript
contexts, the same density-only convention `<lr-confirm-bar>`'s and `<lr-thinking-panel>`'s own
`size` establish: the outer border and surface stay, so pair it with `frame="plain"` to remove card
chrome. Retune it through
`--lr-activity-feed-compact-header-padding`, `--lr-activity-feed-compact-header-gap`,
`--lr-activity-feed-compact-entry-padding`, and `--lr-activity-feed-compact-entry-gap`.
`frame: LyraFrame = 'card'` (reflected) — `'card' |
'plain'`, imported from the library's shared container-frame vocabulary and behaving exactly as
it does on `lr-confirm-bar`/`lr-thinking-panel`/`lr-agent-run`/etc.: `'plain'` removes the outer
border, background, and corner radius so a feed nested inside existing message chrome doesn't
double it. The header/body divider and entry-row padding are unaffected by `frame` — only the
outer card goes.

**Disclosure entries:** an entry with `detail` (plain text) or `children` (more entries) renders as a
button with a chevron that opens its body in place.

- `kind?: 'reasoning' | 'narration' | 'tool' | 'subagent'` — each kind
  brings its own glyph while `icon` is unset. An entry needs no `status` for it.
- `status?: ToolStatus` (`'pending' | 'running' | 'success' | 'error' | 'denied' | 'incomplete'`) — a
  glyph with a text equivalent. `incomplete` is a step that was stopped; its text is visible too.
  `durationMs` adds the formatted duration. Both also work on an entry
  without a disclosure.
- `renderDetail?: (entry: ActivityEntry) => TemplateResult` (property only) — rich content in place of
  the plain `detail` text. An entry still needs a `detail`; an empty string is enough. It is not
  called before the entry first opens.
- `children` show one level as a nested list; deeper levels are ignored, with a development warning.
  A child can have its own `detail`. Ids must be unique across the feed, children included.
- `expandedEntryIds: readonly string[] = []` (property only) — the open entries. A user toggle assigns
  a new list, then emits `lr-entry-toggle`; assign your own list to control it. A body is created when
  its entry first opens and is kept while closed until `entries` changes (a virtualized row that scrolls away is recreated).
- In a disclosure entry the `renderText` content sits inside a button, so keep it non-interactive and
  put links or controls in `renderDetail`.

**Events:** `lr-entry-toggle` (`detail: ActivityFeedEntryToggleDetail = { id: string; expanded:
boolean }`, the user opened or closed an entry), cancelable `lr-toggle-request` (`detail: { expanded }`, the requested state), `lr-toggle` (`detail: { expanded }`, the header was activated) and
`lr-follow-change` (`detail: { following }`, `follow` released or re-engaged).

**Toggle request, follow and threshold:** `lr-toggle-request` (`detail: { expanded }`) is a cancelable proposal dispatched before the header toggles. `follow` reflects like every `true`-defaulting boolean: absent while following, `follow="false"` once released. The body virtualizes when entries exceed (not equal) `virtualize-at`.

When the code of a part it uses cannot be loaded, the component shows and announces a notice
and retries on the next update.

**CSS parts:** `load-error` (notice when a dependency fails to load),
`base`, `header` (a `<button>`), `status-dot` (pulses while `mode="live"`), `label`,
`summary`, `toggle`, `limit` (input-loss notice), `body` (the scrollable region, or the internal virtual-list), `entry` (carries
`data-variant`), `entry-icon`, `variant-dot` (the dot rendered inside `entry-icon` when the entry
sets no literal `icon`), `variant-dot-neutral`/`variant-dot-brand`/`variant-dot-success`/
`variant-dot-warning`/`variant-dot-danger` (each also carries `variant-dot`), `entry-text`,
`entry-status` (also `entry-status-running`/`entry-status-success`/`entry-status-error`/
`entry-status-denied`), `entry-status-text` (visible only for `incomplete`), `entry-duration`, for a disclosure entry `entry-disclosure` (beside `entry`),
`entry-header`, `entry-toggle` (also `entry-toggle-expanded` while open), `entry-body`,
`entry-detail` (also `entry-detail-text` for plain text) and `entry-children`, and
`entry-timestamp` (only while `with-timestamps` and a valid `timestamp` is set). Every entry-level
part is reachable in both rendering paths, virtualized or not.

**Themeable custom properties:** `--lr-activity-feed-max-height` (default `16rem`) — cap on how
tall the expanded body grows before it scrolls internally; and
`--lr-activity-feed-live-status-color` (default `var(--lr-color-brand)`) — background color of
`status-dot` while `mode="live"`, independently retunable without changing other brand surfaces.
The dense `size` tier is retunable through four properties: `--lr-activity-feed-compact-header-padding`
(default `var(--lr-space-2xs) var(--lr-space-s)`) and `--lr-activity-feed-compact-header-gap`
(default `var(--lr-space-2xs)`) both scoped to `[part="header"]` while `size` is `s` or smaller, and
`--lr-activity-feed-compact-entry-padding` (default `var(--lr-space-2xs) var(--lr-space-s)`) and
`--lr-activity-feed-compact-entry-gap` (default `var(--lr-space-2xs)`) both scoped to
`[part="entry"]` at that size. All four are inline `var()` fallbacks at their point
of use, so any can be set on the element or on an ancestor, same as `lr-confirm-bar`'s and
`lr-thinking-panel`'s own dense-tier tokens. `renderText`'s returned content is otherwise unreachable
by selector from outside the shadow root it renders into (the plain or the internal
`<lr-virtual-list>`'s), so a returned anchor specifically is given
`--lr-activity-feed-entry-text-link-color` (default `var(--lr-color-brand)`), mirroring
`lr-table`'s identical `cell(row)`-anchor hook; for the
browser's own link colors, set `style="color: revert"` on the anchor itself.
The card chrome itself is retunable the same way:
`--lr-activity-feed-bg` (default `var(--lr-color-surface)`) fills `[part="base"]`,
`--lr-activity-feed-border-color` (default `var(--lr-color-border-subtle)`) colors both its border and the
header/body divider that `frame="plain"` keeps, and `--lr-activity-feed-radius` (default
`var(--lr-radius)`) sets its corner radius — so retuning a nested feed no longer needs a
`::part(base)` override. `frame="plain"` still removes the border, radius and fill outright; the
hooks tune the card presentation rather than reinstating chrome you asked to drop.

**Known gotchas:**

- The variant dot's color is selected by its _part name_, not by `[data-variant]`: `::part()` cannot
  be followed by an attribute selector, so
  `lr-activity-feed::part(variant-dot)[data-variant='success']` never matches. Target
  `lr-activity-feed::part(variant-dot-success)` instead. `data-variant` remains on both the entry
  and the dot for DOM queries.
- A `renderText`-returned anchor is the only descendant markup given a default styling hook
  (`--lr-activity-feed-entry-text-link-color`); other rich descendants (`<code>`, `<em>`, custom
  chips) stay reachable only through inheritance or an inline style on the callback's own return
  value, since `::part(entry-text)` cannot select past the wrapper.
- Focus repair after an `entries` change is asynchronous while virtualized (it waits on the
  internal `<lr-virtual-list>`'s own follow-up render before deciding whether the previously
  focused row actually disappeared), but synchronous when collapsing (`expanded` going `false`)
  — the header renders regardless of `expanded`, so there's nothing to wait for there.
