<!-- GENERATED from llms/agent-tools/lr-span-waterfall.md -->

# `lr-span-waterfall`

- **Import** `import '@aceshooting/lyra-ui/components/lr-span-waterfall.js';` (stable alias, registers tag)
- **Class** `LyraSpanWaterfall`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/span-waterfall/span-waterfall.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 19 parts, 10 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-span-waterfall`

For `lr-span-waterfall`, `lr-trace-tree`, `lr-agent-trace`, `lr-tool-timeline`, `lr-activity-feed`,
and `lr-test-results` (and likewise `lr-task-list` and `lr-eval-dataset`), assigning a new array
refreshes the rendered projection. Item objects keep their identity, but assigning the same array
again, even after mutating an item or the array itself, is ignored: create a new array to publish
a change. Unrelated property updates reuse the current projection where possible.

Use `maxNodes` (attribute `max-nodes`) to set the array projection limit from 1 to 5000.
It defaults to 500. The default `frame="plain"` has no outer border. Use `frame="card"`
for a bordered timeline. Small sizes reduce row height from the default `size="m"`.

The horizontal-timeline projection of the same `LyraSpan[]` `<lr-trace-tree>` consumes: a time
axis, one row per legacy span in start order, status-toned bars (Langfuse timeline / Temporal
event-history style).

With `treeSource` unset, span views omit whitespace-only IDs and preserve every nonblank business ID exactly, including
surrounding whitespace. The first valid admitted duplicate continues to win.

**Complete provider timeline:** `treeSource: TraceTreeSource | undefined`
(attribute: false) takes precedence over `spans`; invalid defined providers show a localized failure.
Setting `undefined` restores current legacy spans. The exact alias is shared with `lr-trace-tree`:
`LyraHierarchySource<LyraSpan, LyraHierarchyQuery, LyraTraceSourceSummary>`. The provider controller, its view and `<lr-virtual-list>` load the first time a source is assigned; `updateComplete` waits for them, and array-mode hosts never load them.

```ts
import type { TraceTreeSource, LyraSpan } from
  "@aceshooting/lyra-ui/components/agent-tools/span-waterfall/span-waterfall.class.js";
import type { LyraTraceSourceSummary } from "@aceshooting/lyra-ui/data-sources.js";
```

The immutable provider revision is a nonempty string or finite number. Its `project` receives
revision/locale/abort signal, prior opaque state, provider reset/toggle/reveal/item-select actions,
and `{ search: '', hiddenKinds: [] }`. Return `{ state, total, rows, summary, focusIndex? }` as in
the trace-tree contract. `total` counts all logical nodes including collapsed ones; `rows.count`
is the complete visible preorder. Counts are safe nonnegative integers with `rows.count <= total`.
Rows use indexed `itemAt`/`keyAt`/`indexOfKey`, or ranged `read` with required direct `indexOfKey`.
Provider preorder is displayed as supplied, without local start-time sorting or a full topology
scan. Each row's `key === value.id`, parent/depth/sibling/child metadata, expanded, selected and
disabled states are authoritative; span `parentId` does not rebuild source topology.

Required `summary: LyraTraceSourceSummary { startMs, endMs }` describes the complete trace,
independently of the loaded window. Endpoints are finite nonnegative trace-relative milliseconds,
end is at least start and their difference is finite. Missing/invalid summaries fail visibly;
current rows and stale legacy extents never substitute. Equal global endpoints remain valid.
Default axis/bar extent uses that global start/end, so an offscreen tail does not stretch visible
bars. `viewStartMs`/`viewEndMs` override the display window without reloading the provider: null
uses the corresponding global endpoint, nonfinite input falls back, finite explicit start/end
clamp to `0..Number.MAX_SAFE_INTEGER - 1` / `0..Number.MAX_SAFE_INTEGER`, and an end at/before start
uses `start + 1` for drawing. Source summary values remain unchanged by display overrides.

Closed source display records retain id/name/kind/status/start/end; start is finite/nonnegative
and an explicit end finite and at least start. Existing kind/status normalization applies.
Oversized strings/rows fail without clipping: keys/state/display strings are at most 65,536 UTF-16
units each, row text including key/parent accounting at most 65,536, and cache/staging/focused-row
plus projection state share 2,000,000 payload units. Four 100-row pages (400 rows) plus one focused
ready row are retained; at most 301 rows mount. Range reads request at most 100 rows with two
physical reads pending; projection calls serialize with only the latest intent queued. Global
uniqueness, immutable consistency and full trace summary truth remain provider obligations.

`revealSourceKey(key: string): Promise<boolean>` directly resolves a full-source key, opens its
ancestors and focuses its row. It returns false for missing, disabled, invalid, failed, revoked or
unset-source targets. Home/End reaches full visible-preorder endpoints; branch navigation is
RTL-aware and disabled-row traversal is bounded to 32 candidates. Controlled `activeSpanId` paints
current state and reveals once per binding/ID without changing on activation. Accepted item
activation emits only existing `lr-span-select { spanId }`. Expansion uses provider actions;
there is no new public toggle event. `source-row` owns the single treeitem/focus/activation target,
while its duration bar is decorative, unlike the legacy interactive bar below.

Reassign even the same provider, or call a keyless `requestUpdate()`, after revision/state changes.
Named display/selection/view-window paints reuse accepted data. Locale/lifecycle/source changes
revoke obsolete requests, controls, reveal effects and announcements; ignored aborts keep physical
permits until settlement. Localized loading/error/empty/retry and source counts do not turn newly
loaded historical spans into status-change announcements. Source-only parts are `source-list`,
`source-row`, `source-label`, `source-toggle`, `source-status` and `source-error`; existing axis,
name/bar/meta/status/duration parts remain applicable. The following array admission/sorting and
interactive-bar descriptions apply with `treeSource` unset.

**Properties:** `spans: LyraSpan[] = []` (attribute: false) — `LyraSpan { id: string; parentId?:
string; name: string; kind: 'agent' | 'llm' | 'tool' | 'retriever' | 'embedding' | 'other';
startMs: number; endMs?: number; status: 'pending' | 'running' | 'success' | 'error' | 'denied' | 'incomplete' | 'unknown';
tokensIn?: number; tokensOut?: number; costText?: string; detail?: string }`, exported from
`trace-tree/span.ts`. `startMs`/`endMs` are milliseconds **relative to the trace start**, not
wall-clock timestamps; `endMs` is absent while the span is still running. `costText` is preformatted
by the host (e.g. `"$0.0012"`) and rendered verbatim, never parsed or summed. One flat array powers
both this component (timeline projection via `startMs`/`endMs`) and `lr-trace-tree` (hierarchy
projection via `parentId`) — never two shapes. Foreign runtime `kind` values render as `'other'`;
explicitly unrecognized `status` values render the localized neutral `'unknown'` state, while an
absent status renders `'pending'`. Raw provider status text is never shown. Assignment retains the
first 10,000 source entries in a bounded readonly outer snapshot; admitted row identities feed a
descriptor-safe copy of the closed span display schema, so opaque provider fields do not consume
the shared deep-copy budget. Reassign the collection after record changes. By default, at most 500 unique valid
spans mount; when `activeSpanId` resolves beyond
the ordinary input-order budget, that span and its ancestor path reserve positions so the
controlled active state remains visible. A localized `[part="limit"]` note reports the actual
number shown and the assigned source count when either ceiling omits entries. Counts use the
effective locale; initial truncation stays silent and a later transition into truncation is
announced politely. The time axis scales to the full admitted trace, measured before the row
cap is applied, so spans omitted only by that render cap cannot shrink the axis and stretch the
surviving bars across the track. Active changes within the ordinary window reuse the existing
projection and sort; reserving an outside active path can change the projection.
`activeSpanId: string | null = null`
(attribute `active-span-id`), `viewStartMs: number | null = null` (attribute `view-start-ms`) and
`viewEndMs: number | null = null` (attribute `view-end-ms`) — override the auto-computed time
window, `withoutAxis: boolean = false` (attribute `without-axis`) — hides the time-ruler row, and
`label?: string` (omission localizes the default; `''` is used verbatim).

The granular `@aceshooting/lyra-ui/components/lr-trace-tree.js` entry also
type-exports `LyraSpanKind` and `LyraSpanStatus`, and exports
`normalizeLyraSpanKind(value)` / `normalizeLyraSpanStatus(value)` for normalizing provider data
before assigning `spans`. These helpers are intentionally granular-only rather than root-barrel
exports.

**Events:** `lr-span-select` — `detail: { spanId: string }`, a bar/row was activated (click, Enter,
Space).

**Accessible name, label and active colour:** each bar's accessible name includes its start offset. `label` is used verbatim including `''` (omission localizes the default, as in `lr-trace-tree`). `--lr-span-waterfall-row-active-color` (default `var(--lr-color-text)`) colours the active row's status and duration text.

**CSS parts:** `base`, `axis` (the time-ruler row, hidden when `without-axis` is set), `tick`, `tick-label`,
`row`, `name` (the row's name gutter), `bar-track`, `bar` (the interactive, focusable status-toned
bar), `meta` (secondary row info; status text and duration show at every width, beside the bar when wide and under it when narrow), `status-text`, `duration`, `empty` (shown
when `spans` is empty), `limit` (the actual shown/source count for projection or input truncation).
The painted bar follows the visible span duration, with a one-border-width floor. Its transparent
pointer target extends to the shared icon-button size inside the track (36px by default).

When the code of the `treeSource` view cannot be loaded, `source-error` shows the message with a
Retry button, and the failure is announced.

With `treeSource` set, additional CSS parts are `source-list` (bounded provider virtual viewport), `source-row` (flat
logical tree item and focus owner), `source-label` (row content), `source-toggle` (expand/collapse
or retry button), `source-status` (loading, full-source count or empty text), and `source-error`
(localized projection or row failure).

The terminal axis tick is end-aligned so its label remains inside the allocated chart width, and an
interior tick label that would overprint a neighbour is hidden (the terminal label is kept). Roving
keyboard focus is computed from the currently rendered/filtered span ids, so a hidden active span
cannot leave the component with no `tabindex="0"` stop.

**Themeable custom properties:** `--lr-span-waterfall-name-width` (default `8rem`),
`--lr-span-waterfall-stripe-speed` (a `running` span's striped-bar animation duration; defaults to
`--lr-duration-ambient` — the bare-duration token, not the `--lr-transition-ambient`
duration+easing shorthand, which is invalid in an `animation-duration` slot), and
`--lr-span-waterfall-row-active-bg` (default
`var(--lr-color-brand-quiet)`) — the background of the active (`activeSpanId`) row.
Status-scoped bar hooks are `--lr-span-waterfall-success-color` (default
`var(--lr-color-success)`), `--lr-span-waterfall-error-color` (default
`var(--lr-color-danger)`), `--lr-span-waterfall-denied-color` (default
`var(--lr-color-warning)`), `--lr-span-waterfall-running-color` (default
`var(--lr-color-brand)`) for the running stripe foreground,
`--lr-span-waterfall-running-stripe-color` (default `var(--lr-color-brand-quiet)`) for its
contrasting background, and `--lr-span-waterfall-pending-border-color` (default
`var(--lr-color-border-strong)`) for pending bars. In forced colors, running bars retain their
stripes and pending, incomplete and unknown spans retain a dashed outline with a transparent fill.

That last one follows the convention every **state-scoped** custom property in this family uses, and
it is worth reading once: it is an inline `var()` fallback at its point of use and is deliberately
**not** declared on `:host`, so it can be set on the element _or on any ancestor_ and still reach the
rule that consumes it. It exists because Shadow Parts forbids an attribute selector after `::part()`
— `::part(row)[data-active]` and every selector like it is invalid CSS — so before it, the only way
to restyle a state-dependent surface was to override a library-wide `--lr-color-*` token, which repaints
every other surface reading that token. Every `*-active-*`, `*-selected-*` and per-state color
property below works the same way.
