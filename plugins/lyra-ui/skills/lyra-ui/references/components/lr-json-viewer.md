<!-- GENERATED from llms/utility/lr-json-viewer.md -->

# `lr-json-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-json-viewer.js';` (stable alias, registers tag)
- **Class** `LyraJsonViewer`, unregistered from `@aceshooting/lyra-ui/components/utility/json-viewer/json-viewer.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 17 parts, 27 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-json-viewer-max-height`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-json-viewer`

Its composed icon-button controls read the shared `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color` and `--lr-icon-button-radius` tokens for their resting paint. Their hover and pressed paint follow `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-hover-color` and `--lr-icon-button-active-color`.

Local searches ignore case and accents in keys and values. Navigating a match scrolls the viewer within
its own bounds. An overflowing tree becomes a keyboard tab stop named by the host’s `aria-label` or the
localized `jsonViewerLabel`. `--lr-json-viewer-toggle-hover-bg`, `--lr-json-viewer-toggle-hover-color`,
`--lr-json-viewer-toggle-active-bg`, `--lr-json-viewer-toggle-active-color`,
`--lr-json-viewer-copy-hover-bg`, `--lr-json-viewer-copy-hover-color`,
`--lr-json-viewer-copy-active-bg` and `--lr-json-viewer-copy-active-color` set the action colors independently of the row.

A collapsible, copyable tree view for an arbitrary JSON-serializable value (object, array, string,
number, boolean, null, or `undefined`). Serves as a fallback renderer wherever a raw payload needs
inspecting without a bespoke view. Assignment creates one bounded, frozen graph from own enumerable
data descriptors. It never invokes getters or object-conversion hooks; accessor/reflection-failed
branches and function or symbol leaves are omitted, while bigint is retained as decimal text.
Rendering, searching, toolbar copy, and per-node copy all use that same owned graph, so later
mutation or revocation of the supplied object cannot change a displayed or copied value. Ordinary
aliases, cycles, and sparse-array holes are retained. Expand/collapse state is keyed by structural path (not object
identity), so it survives a `data` reassignment that keeps the same shape — e.g. a streaming result
reassigned as a fresh object per patch. A container value that self-references (directly or through a longer cycle)
renders as a leaf `Circular reference` marker (`data-type="circular"`) instead of recursing — no
stack overflow on cyclic `data`.

**Host sizing:** the host is a block with `container-type: inline-size` so automatic row layout
responds to its own allocation. Inline-size containment replaces content-based intrinsic sizing
with `contain-intrinsic-inline-size: var(--lr-size-20rem)` (20rem by default). This fallback prevents a shrink-to-fit
viewer from collapsing, but it is not a minimum width required by the JSON content. Shrink-to-fit
parents and automatic grid tracks can size from that fallback rather than the available column.
Changing `layout` controls key/value arrangement; it does not remove host containment.

Give a narrow panel an allocation from its surrounding layout, and use a zero-minimum grid track
instead of a content-sized `auto` track (or the automatic minimum of a bare `1fr`):

```js
import '@aceshooting/lyra-ui/components/lr-json-viewer.js';
```

```html
<div class="json-panel"><lr-json-viewer aria-label="Response"></lr-json-viewer></div>
```

```css
/* The surrounding layout supplies this panel's available inline size. */
.json-panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  inline-size: 100%;
  min-inline-size: 0;
}
.json-panel > lr-json-viewer { min-inline-size: 0; }
```

The parent track/allocation is the important constraint: `min-inline-size: 0` on the viewer alone
does not change a content-sized parent's sizing rule. In a shrink-to-fit composition, first give
the panel a definite or otherwise constrained available inline size. Preserve containment so the
`layout="auto"` container query can continue following the viewer's width.

Removing `query` clears matches; the property then reads `''`. Before any match is active,
`searchPrevious()` selects the final match; later next/previous navigation wraps. Navigation may
reopen the selected match’s ancestors while unrelated manual collapse remains intact.

**Complete provider hierarchy:** `treeSource: JsonViewerTreeSource | undefined`
(attribute: false) supplies a complete logical hierarchy without flattening it or copying it into
`data`. A defined provider takes display precedence; invalid defined input shows a localized source
error. Setting `undefined` restores the current `data`. A same-task DOM move keeps the loaded provider
rows, search and copy state; a genuine disconnect releases them a microtask later and reprojects on
reconnect. `maxNodes` and `expandDepth` govern only
the legacy `data` route; `maxHeight` also constrains the source scroller.

```ts
import type { JsonViewerTreeSource } from
  "@aceshooting/lyra-ui/components/utility/json-viewer/json-viewer.class.js";
import type {
  LyraHierarchyProjection, LyraHierarchyRow, LyraInspectionNode,
  LyraSourceSearchRequest, LyraSourceSearchResult,
} from "@aceshooting/lyra-ui/data-sources.js";
```

`JsonViewerTreeSource` is `LyraHierarchySource<LyraInspectionNode, LyraHierarchyQuery>`.
Its immutable `revision` is a nonempty string or finite number identifying provider state. `project(request)` receives revision, locale,
abort signal, previous opaque `state` (initially `null`), `{ search: query, hiddenKinds: [] }`, and
an action such as `reset`, `toggle` or `reveal`. It returns `{ state, total, rows, focusIndex? }`:
`total` counts every logical node, including collapsed nodes; `rows.count` is the complete visible
preorder, with `rows.count <= total`. Counts are safe nonnegative integers. The nonempty opaque
state token is at most 65,536 UTF-16 units. `rows` supports indexed `itemAt`/`keyAt`/`indexOfKey`,
or asynchronous `read` with required `indexOfKey`; there is no full-tree lookup scan.

Each `LyraHierarchyRow<LyraInspectionNode>` supplies a globally unique nonblank `key`, `parentKey`,
one-based logical `level`/`position`, exact sibling `setSize`, `childCount`, `expanded`, `selected`,
and optional `disabled`/`selectionState`. Its closed own-data `value` supplies string `name`,
string `path` equal to the row key, optional string `value`, and a `kind` from
`'object' | 'array' | 'scalar' | 'element' | 'attribute' | 'text' | 'comment' | 'processing-instruction'`.
Keys and each inspection string are at most 65,536 UTF-16 units. The admitted row cache, staging,
one separately retained focused row and opaque state share a 2,000,000-unit payload budget;
oversized rows/pages fail visibly instead of clipping a result. The source view mounts at most
301 rows and caches four 100-row pages, plus at most one focused row. Range reads request at most
100 rows with at most two physical reads pending; projection calls serialize with only the latest
replacement queued. Global key uniqueness and immutable snapshot consistency remain provider-owned.

`revealSourceKey(key: string): Promise<boolean>` asks the provider to open ancestors and focus its
exact returned row. It resolves `false` for absent, failed, canceled or obsolete targets. Compact
keys support deeply nested sources without allocating a full ancestor path; logical ARIA depth
and sibling positions remain exact while visual indentation clamps at 32 levels. Provider
projections own expansion. Reassign even the same source object, or call a keyless
`requestUpdate()`, after changing its revision/state. Locale changes, reconnect and adoption refresh
the projection; named presentation updates reuse accepted data. Replacement, refresh, query changes
and lifecycle cancellation revoke older search, reveal and copy effects. Providers should honor
abort signals; ignored aborts retain their physical request permits until settlement.

Source `query`/`runSearch()` uses optional provider `search({ revision, locale, signal, query,
limit })`, which returns `{ hits: [{ key }], total, exhaustive }`. Search covers the complete
logical hierarchy, counts matching nodes rather than separate key/value occurrences, and retains
at most 10,000 hits regardless of `maxNodes`; query length is at most 4,096 UTF-16 units. Search-hit
keys share a separate 2,000,000-unit budget. `exhaustive` means every global hit was returned;
`total` is the known global total or `null`. `lr-search-change` retains
`{ query, matchCount, matchCountExact, activeIndex }`; unavailable, partial, invalid and over-budget
results never claim exactness. The initial cursor is `-1`. `searchNext()`/`searchPrevious()` reveal
retained hit keys without rerunning global search. `search-status` discloses unavailable/partial
search, and clearing the query clears its hits and cursor.

Source copy controls require both `copyable` and a callable provider `copy`. The request includes
revision, locale, abort signal, `key`, `scope` and `maxBytes`: scalar rows use `'node'`, containers
`'subtree'`, and the toolbar uses `'document'` with `key: null`. The provider must return complete
text within 25 MiB UTF-8; the component never serializes loaded rows as a substitute. Provider or
byte-budget failures show localized copy failure without clipboard events. A current platform
write retains the frozen `lr-copy`/`lr-copy-error` outcome.
Source-only parts are `source-list`, `source-row`, `source-toggle`, `source-label`, `source-status`,
`source-error`, and `search-status`; `base`, `tree`, `toolbar`, `key`, `value`, and `copy-button`
also apply. The flat source rows own logical treeitem semantics.

**Properties:**

- `data: unknown` (attribute `false` — property-only, not settable via an HTML attribute)
- `maxNodes: number = 5000` (attribute `max-nodes`) — the shared admission, search and render
  node budget for `data`; effective range 1–50,000. Finite fractions truncate and values clamp to that range;
  non-finite inputs use 5,000. Changing it re-admits the retained original `data`, so raising the
  budget does not require reassigning `data`. The depth ceiling remains 100, and the existing
  localized `limit` part discloses traversal truncation.
- `expandDepth?: number` (attribute `expand-depth`) — nodes at or beyond this nesting depth
  (root = `0`) start collapsed, so only the levels above it start expanded; omitted/`undefined`
  means nothing auto-collapses
- `maxHeight: string = ''` (attribute `max-height`) — a CSS length (e.g. `"20rem"`); once set, the
  viewer scrolls internally past this height instead of growing the page. Source mode otherwise
  uses `--lr-json-viewer-max-height`, then a `var(--lr-size-20rem)` height ceiling. Values that do not parse
  as CSS `max-height`, contain declaration breaks, or contain `url()` are ignored, leaving
  `--lr-json-viewer-max-height` in control. With more than 200 visible rows, only the rows near the
  visible area are mounted while the viewer has a bounded height or sits in a scrolling container.
  When the page itself scrolls, every row is mounted, so set a `max-height` or `with-windowing` for
  large data
- `withWindowing: boolean = false` (attribute `with-windowing`, reflected) — with more than 200 visible rows,
  mounts only those near the visible area also while the page scrolls. The browser's find-in-page and
  `querySelectorAll()` then see only the mounted rows. Printing mounts every row; this was checked in
  Chromium and Firefox, not in Safari
- `layout: 'auto' | 'inline' | 'stacked' = 'auto'` (type `LyraJsonViewerLayout`) — how a scalar row places
  its key and value. `'auto'` keeps them side by side while the viewer's own inline size is at
  least 30rem and stacks them below that, through a container query on the viewer's allocation
  (not the viewport), so a viewer in a phone-width tool-call panel stacks without configuration.
  `'stacked'` always puts the value on its own line under its key, aligned with the key, keeps
  the per-node copy button on the key's line, and tightens rows: leaf rows drop the
  icon-button-sized floor their hidden toggle spacer otherwise imposes and lines use the snug
  line height, while real expand/collapse toggles keep their full hit area. `'inline'` keeps the
  side-by-side row at every width. Unknown values fall back to `'auto'`. Applies to the `data`
  tree; `treeSource` rows keep their fixed virtualized layout. In every layout a key offers line
  breaks after `_`, `-`, `.`, `/`, `:` and `@` and between a lower-case and an upper-case letter,
  so `monthly_contribution_amount` wraps between its words; a single overlong segment still breaks
  anywhere as a last resort.

  ```html
  <lr-json-viewer layout="stacked"></lr-json-viewer>
  ```
- `copyable: boolean = false` (reflected) — shows copy-to-clipboard affordances (deliberately
  opt-in like `lr-diff-view`, `lr-document-compare`, `lr-xml-viewer` and `lr-tool-result-view`,
  contrasting with code/log components that default copy on and opt out via `without-copy`): one for the whole
  value, plus one per node
- `query: string = ''` — with `treeSource` unset, case- and accent-insensitive substring match against
  keys/values; matches are highlighted and their ancestors auto-expanded. Source matching is
  provider-owned as described above

**Search methods:** `runSearch(query)` sets the declarative `query` property and awaits the recompute,
resolving the match count. `searchNext()`/`searchPrevious()`
advance/step back a match cursor
(wrapping), reveal that selected match even when one of its ancestors was explicitly collapsed,
mark it as the active `aria-current` result, announce its position, and scroll it into view;
they resolve `false` when there are no matches. `clearSearch()` resets `query` to `''`, clearing all
matches and the cursor.

**Events:** With `treeSource` unset, `lr-copy` (`detail: LyraClipboardWriteSuccess`, `{ ok: true; text: string }`) — fired by
the top-level copy button or a per-node one only after the owning browsing context's clipboard write
fulfills. `lr-copy-error` (`detail: LyraClipboardWriteFailure`) fires when
serialization or clipboard writing fails; the detailed frozen outcome carries `ok: false`, the
attempted text, a reason of `'unsupported' | 'denied' | 'failed'`, and the original error. Failures
announce localized `copyFailed`; the raw platform error is never rendered. The activated button also
shows the localized `copied`/`copyFailed` text for 1.5 s. Copying a circular
`data` value serializes safely, substituting the same `Circular reference` marker the tree view
renders, instead of throwing. `lr-search-change`
(`detail: { query, matchCount, matchCountExact, activeIndex }`) —
fired whenever the search query, match count, or active-match cursor changes, from
`runSearch()`/`searchNext()`/`searchPrevious()`/`clearSearch()`, or a direct `query`/`data`
property write. `matchCountExact` is `false` when the bounded traversal only proves a lower bound;
the rendered count uses an “at least” prefix in the same case.

**Slots:** none — the tree is rendered from `data` or `treeSource`.

**CSS parts:** `base` (root scroll container, respects `max-height`), `toolbar` (wrapper around the
top-level copy button, only rendered when `copyable`), `tree` (wrapper around the rendered node
tree; a host `aria-label` is forwarded here), `row` (every structural opening/value and
closing-delimiter row), `key` (an object property key or array index label, `data-match` while it matches `query`,
`data-active` while it is the current `searchNext()`/`searchPrevious()` cursor position),
`value` (a primitive value's text — carries `data-type` of
`string`/`number`/`boolean`/`null`/`undefined`/`circular` for per-type coloring, `data-match`
while it matches `query`, and `data-active` while it is the current cursor position), `bracket` (a
`{`, `}`, `[`, or `]` delimiter), `toggle` (a container node's expand/collapse button; hidden but
present for row alignment on leaf/empty nodes),
`copy-button` (a copy-to-clipboard button — the top-level one in `toolbar` (aria-label "Copy JSON to
clipboard") or a per-node one (aria-label `Copy ${key/type}`, e.g. "Copy age"); only rendered when
`copyable`), `limit` (the localized notice rendered below the tree when the depth/node traversal
budget truncates rendering or search — absent entirely for any document within budget)

With `treeSource` set, additional CSS parts are `source-list` (bounded provider virtual viewport), `source-row` (flat
logical tree item and focus owner), `source-label` (row content), `source-toggle` (expand/collapse
or retry button), `source-status` (loading, full-source count or empty text), and `source-error`
(localized projection or row failure).
`search-status` discloses unavailable or partial global provider search.

Collapsed arrays retain their exact safe `.length` while admission keeps every element; an array
truncated by `max-nodes` or the inspection budget previews “at least” its retained length. A broad object whose key count itself exceeds
the traversal budget uses an “at least” preview rather than presenting the retained prefix as a
false total. Per-row copy actions remain visible by default on coarse-pointer/no-hover devices;
fine-pointer users retain the hover/focus reveal.

Active-match position changes are appended to Lyra's shared light-DOM polite announcement sink.
The shadow tree keeps only an `aria-hidden` text mirror, so the same result is not announced twice;
initial connection and reconnection—including a detached cursor update whose render settles during
reattachment—do not replay the current cursor. Search navigation while the viewer or a composed
ancestor is accessibility-hidden also stays silent. After cross-document adoption, smooth-scroll
motion preferences and best-effort clipboard writes use the viewer's current owner window.

**Themeable custom properties:** `--lr-json-viewer-max-height` (default `none` — grows with content
until `max-height` is set), `--lr-json-viewer-font` (default `var(--lr-font-mono)`),
`--lr-json-viewer-match-bg` (default `var(--lr-color-warning-quiet)`) — background, and surrounding
box-shadow, of a key/value that currently matches `query`. Component-scoped indirection over the
shared `--lr-color-warning-quiet` token, so a consumer can retheme just this search-match highlight
without repainting every other warning-toned surface that reads the same shared token;
`--lr-json-viewer-row-hover-bg` (default `var(--lr-color-brand-quiet)`) — structural-row hover
background;
`--lr-json-viewer-active-outline` (default `var(--lr-focus-ring-color)`) — outline color for the
current imperative search match; `--lr-json-viewer-string-color` (default
`var(--lr-color-success)`), `--lr-json-viewer-number-color` (default `var(--lr-color-brand)`),
`--lr-json-viewer-boolean-color` (default `var(--lr-color-warning)`), and
`--lr-json-viewer-null-color` (default `var(--lr-color-text-quiet)`) — per-value-type color hooks.
Plus shared
tokens `--lr-color-border-subtle`,
`--lr-color-surface/-text/-text-quiet/-brand/-brand-quiet/-success/-warning/-warning-quiet`,
`--lr-radius`, `--lr-space-xs/-s/-l`, `--lr-focus-ring-width/-color/-offset`,
`--lr-transition-fast`.

**Optional peer deps:** none.

```ts
import { html } from "lit";
import "@aceshooting/lyra-ui/components/lr-json-viewer.js";

html`<lr-json-viewer
  .data=${apiResponse}
  copyable
  max-height="24rem"
  query=${query}
></lr-json-viewer>`;
```

```html
<lr-json-viewer copyable max-height="24rem"></lr-json-viewer>
<script type="module">
  document.querySelector("lr-json-viewer").data = {
    hello: "world",
    items: [1, 2, 3],
  };
</script>
```

**Known gotchas:**

- `data` is property-only (`attribute: false`) — it must be set via `.data = ...` or a lit-html `.data=${...}`
  binding, never as a plain HTML attribute.
- Search highlighting auto-expands only the _ancestors_ of a match, not the whole tree — a
  non-matching sibling subtree elsewhere stays collapsed (or expanded) exactly as it already was.
- An explicit per-node expand/collapse (from clicking a node's `toggle` button) overrides
  `expandDepth` and declarative search-driven auto-expansion for that path. Imperative
  `searchNext()`/`searchPrevious()` navigation may reopen the ancestors of the selected result so
  the active match is never hidden; otherwise the override persists until `data` is reassigned with
  a different shape.
- Per-node copy buttons call `stopPropagation()` on click so clicking one doesn't also toggle the
  row's expand/collapse state.
- Whole-value copy always produces text, including for a root `undefined`, `Symbol`, or function
  that native `JSON.stringify()` would otherwise return as no value.

---
