<!-- GENERATED from llms/retrieval/lr-retrieval-results.md -->

# `lr-retrieval-results`

- **Import** `import '@aceshooting/lyra-ui/components/lr-retrieval-results.js';` (stable alias, registers tag)
- **Class** `LyraRetrievalResults`, unregistered from `@aceshooting/lyra-ui/components/retrieval/retrieval-results/retrieval-results.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 36 parts, 2 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `row-body`: `--lr-retrieval-results-selected-border-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-retrieval-results`

Orchestration-level ranked-chunk surface: takes raw `RetrievalChunk[]` and adds identity
canonicalization, optional source grouping, multi-selection, pagination/infinite loading, and a
compact/expanded switch. Each row wraps exactly one chunk in an internal `lr-chunk-inspector` (fed
a single-element array), reusing its score bar, tier coloring, title+page rendering, and expandable
text verbatim. Large sets window through an internal `lr-virtual-list`.

The default entry registers that `lr-virtual-list` and the source pager the first time the list
virtualizes or pages a `dataSource`.

With `dataSource` unset, assignment retains the first 10,000 chunks in a bounded readonly outer snapshot. Admitted record
identities feed a descriptor-safe copy of the closed display schema, including source fields and
score breakdowns; `metadata` remains opaque and a locator receives its own bounded snapshot. This
avoids applying the shared 50,000-value deep-copy budget to arbitrary nested provider data. Replace
the collection to publish record changes. Canonical records, id/order indexes, and the sorted/grouped
projection are reused across selection and presentation changes. Replace a custom grouping callback
when its behavior changes, or issue a keyless `requestUpdate()` to refresh its projection.

A non-array `chunks`, `selectedChunkIds` or `groupOrder` reads as empty. `sort`, `grouping` and
`presentation` read as `'score'`, `'none'` and `'expanded'` when the attribute is removed or holds
an unsupported value; a removed `active-chunk-id` or `error-text` reads as `''`. Clearing or
replacing `dataSource` with an invalid provider drops the previous provider's selection resolution,
so no stale selection failure appears.

A localized `[part="limit"]` note reports retained and assigned-source counts above the input
ceiling, using the effective locale. Initial truncation is silent; a later transition into input
truncation is announced politely. Virtualization continues to window the admitted result set.

**Full-source paging:** `dataSource: RetrievalResultsSource | undefined`
(attribute: false) supplies the complete logical collection while retaining only bounded pages.
A defined source takes display precedence over `chunks`; an invalid defined source fails visibly.
Setting `undefined` restores the current legacy chunks. `sourcePageNumber: number = 1` (`source-page-number`)
is one-based; `sourcePageSize: number = 100` (`source-page-size`) normalizes to 1–500.
Readonly `sourceTotal: number | null` reports the exact current-query total after success, or
`null` before success and without a source. Query/page-size changes return to page 1. A total shrink
receives at most one corrective request for the last valid page.

```ts
import type { RetrievalResultsSource, RetrievalResultsSourceQuery } from
  "@aceshooting/lyra-ui/components/retrieval/retrieval-results/retrieval-results.class.js";
import type { LyraPageSource, LyraPageResult, LyraSourceRecord } from
  "@aceshooting/lyra-ui/data-sources.js";
```

`RetrievalResultsSource` is `LyraPageSource<RetrievalChunk, RetrievalResultsSourceQuery>`.
The immutable provider `revision` is a nonempty string or finite number. `query({ revision,
locale, signal, pageNumber, pageSize, query })` returns `{ rows, total, groups? }`, where each row is
`{ key, order, value }`, `value` is a complete `RetrievalChunk`, and `order` is its stable canonical
source order. Counts/orders are safe nonnegative integers; page keys/orders are unique and the
returned row count must exactly fill the requested in-bounds page. `lookup(keys, context)` returns
canonical records for globally present requested IDs, omitting absent ones;
`locate(key, query, context)` returns an absolute current-query index or `null`.

The forwarded query is `{ sort, withoutDedupe, grouping, groupBy, groupLabel, groupOrder }`.
The provider applies sorting, deduplication and grouping to the complete collection before paging;
local callbacks never compute a global group from a partial page. Grouped responses require
`groups: [{ key, label, startIndex, itemCount }]` with globally positioned, nonoverlapping intervals
covering the page. At most 500 records and 500 intersecting groups are admitted. Each record's
required rendered strings share a 65,536 UTF-16-unit limit; locator paths have at most 500 segments.
Malformed or oversized pages fail without silently clipping full chunk text; an accessor-backed record
field, optional ones included, fails its page rather than reading as absent. Keys/group text are
bounded to 65,536 units each and share a 2,000,000-unit admission budget.

With `withoutDedupe: false`, page `key` must equal canonical `value.id`. With `withoutDedupe: true`,
distinct occurrence keys may show repeated canonical IDs, while selection still uses `value.id`.
Canonical `lookup` must always return `key === value.id`; page occurrence keys never become selected
IDs. Provider order is preserved in the visible page.

Selecting a row beyond the 10,000-id ceiling is refused and announced politely with the localized `retrievalResultsSelectionLimit` message; a refused toggle leaves the selection unchanged, emits nothing and returns its checkbox to unchecked. Up to 10,000 explicit `selectedChunkIds` resolve globally in sequential batches of at most 500;
blanks/duplicates normalize before lookup. Off-page IDs remain selected while unresolved, and only
a successful global absence proof removes an ID. Complete canonical records are ordered by
provider `order`, independently of page/query order. The selected-record cache and pending user
transaction survive paging, query changes and page retry. Selection failure exposes a separate
retry without emitting a partial selection. External assignment and reconnect/adoption
reconciliation are silent. A user toggle emits `lr-selection-change`
only after the current complete selection resolves.

Source selection event arrays and closed projected record fields are frozen; each record's
`metadata` remains an opaque reference to the provider-owned value. The component neither deeply
clones nor freezes that metadata graph. Legacy selection events retain their whole-detail detached,
deeply frozen snapshot and its existing bounded failure behavior, including `null` on exhaustion.
This source identity policy applies to `lr-selection-change`. `lr-chunk-open` retains its
existing detail. Source mode suppresses `lr-load-more` and ignores legacy `hasMore`.

The source remains host-owned by identity. Reassign even the same provider, or call a keyless
`requestUpdate()`, to refresh its revision/cache. Named presentation changes reuse accepted data.
Source replacement, refresh, disconnect and adoption revoke obsolete effects. Each page, selection
and locate lane allows one physically unsettled provider call and only the latest queued intent;
ignored aborts retain their permit until settlement. Only the current page/groups, explicit
selected-record cache and bounded in-progress results are retained, with no full-source corpus.
`activeChunkId` uses global `locate` once per active/query binding; subsequent manual paging wins
until that binding changes. Expansion is bounded to the current page. Source-only parts are
`source-status`, `source-retry`, `source-pagination`, `source-selection-status` and
`source-selection-retry`, alongside existing row/chunk/metadata parts.

The following array processing and sort/group fallback rules describe the legacy route;
presentation properties also apply to provider rows.

**Exported source query declaration:**

`RetrievalResultsSourceQuery {
  readonly sort: 'score' | 'none';
  readonly withoutDedupe: boolean;
  readonly grouping: RetrievalResultsGrouping;
  readonly groupBy: LyraRetrievalResults['groupBy'];
  readonly groupLabel: LyraRetrievalResults['groupLabel'];
  readonly groupOrder: LyraRetrievalResults['groupOrder'];
}`

**Properties:**

- `chunks: RetrievalChunk[] = []` (attribute: false) — **`RetrievalChunk`, imported from
  `@aceshooting/lyra-ui/ai`**: `{ id: string; text: string; score: number;
source: DocumentRef; metadata?: Record<string, unknown>; rank?: number; locator?: DocumentLocator;
queryId?: string; stage?: string; traceId?: string; scores?: RetrievalScoreBreakdown }`. The raw,
  unsorted/ungrouped result set; host-owned. Blank ids and later duplicate ids are omitted
  first-wins before sorting, grouping, selection, rendering, or events. Internally mapped to
  `lr-chunk-inspector`'s flatter `LyraChunk` via `source.id → sourceId`, `source.name → title`, and
  `locator → anchor`; a `page`-kind `locator` additionally supplies the inspector's visible `page`.
  Nothing is ever guessed from `metadata` — a chunk with no `locator` simply leaves `anchor`/`page`
  unset. Assign a new array to update; mutating an array and assigning it again does not.
- `selectedChunkIds: string[] = []` (attribute: false) — controlled selection by chunk `id`. Blank
  ids, duplicates, and ids absent from the canonical chunk model are pruned in the legacy route;
  source mode resolves presence globally as described above. The component updates
  its own copy on toggle _then_ emits `lr-selection-change`; reassign to control
- `withoutSelection: boolean = false` (attribute `without-selection`, reflected) — omits the per-row
  `lr-checkbox`.
- `withoutDedupe: boolean = false` (attribute `without-dedupe`, reflected) — retained for
  compatibility in the legacy route, where malformed, blank, and later duplicate chunk ids are
  always omitted first-wins. Source mode supports distinct occurrence keys as described above.
- `sort: 'score' | 'none' = 'score'` — `'score'` sorts descending; `'none'` preserves given order
- `grouping: 'source' | 'custom' | 'none' = 'none'` — `'source'` buckets rows under a header per
  `source.id` (the header text is that source's `name`, or a localized "untitled source" when it has
  none); `'custom'` buckets them under whatever key `groupBy` returns; `'none'` is a flat ranked
  list. Buckets appear in order of first appearance in the already-`sort`ed list, so with the default
  `sort="score"` that is best-scoring-chunk order, and with `sort="none"` it is the order the chunks
  arrived in. Grouping **always** virtualizes, regardless of `virtualizeAt`
- `groupBy?: (chunk: RetrievalChunk) => string` (attribute: false) — `grouping="custom"` only: the
  group id for each chunk (a date bucket, a relevance tier, a domain-specific bucket). Left unset,
  `'custom'` degrades to the same flat list `'none'` renders rather than inventing a key, so the
  built-in identity/sort/virtualization pipeline stays usable either way. The same escape hatch
  `lr-thread-list` already exposes
- `groupLabel?: (id: string, chunks: RetrievalChunk[]) => string` (attribute: false) —
  `grouping="custom"` only: the group's header text. Left unset, the group id is shown verbatim
- `groupOrder?: string[] | ((a: string, b: string) => number)` (attribute: false) —
  `grouping="custom"` only: explicit group-id order, or a comparator over the first-seen ids. Ids an
  array omits follow after the listed ones in their own first-seen order, never dropped
- `presentation: 'compact' | 'expanded' = 'expanded'` — `'expanded'` shows each chunk's full row
  (score bar, text preview with its own toggle) plus any `metadata`; `'compact'` shows title + score
  bar only and omits `metadata` entirely
- `thresholds: { high: number; medium: number } = { high: 0.75, medium: 0.5 }` (attribute: false) —
  forwarded to every per-row `lr-chunk-inspector`
- `virtualizeAt: number = 50` (attribute `virtualize-at`) — row count (after identity
  canonicalization, before grouping) above which rendering switches to the internal
  `lr-virtual-list`
- `activeChunkId: string = ''` (attribute `active-chunk-id`) — the chunk currently open in a viewer; forwarded
  to each row and to the virtual list (which scrolls the matching row into view)
- `loading: boolean = false` (reflected)
- `hasMore: boolean = false` (attribute `has-more`, reflected) — while virtualized, forwarded to the
  virtual list so scroll-near-bottom fires `lr-load-more`; otherwise shows the built-in footer button.
  Inactive with `dataSource` set
- `errorText: string = ''` (attribute `error-text`; spelled plain `error` before 9.0.0) — non-empty
  replaces the whole result view with a neutral visible message. Caller-supplied text is not
  localized (app/network data, not library copy). A new non-empty value is announced through a
  shared assertive light-DOM region; initial and reconnect content is not replayed
- `announce: boolean = false` (reflected) — opt-in: announce the state the panel is **already
  presenting** the first time it mounts, rather than only announcing later transitions into it.
  Urgency follows the state, exactly as the live path does and in the same branch order the panel
  renders: a non-empty `errorText` wins and is announced verbatim through the shared assertive
  light-DOM region, otherwise a panel that is neither `loading` nor holding any chunk announces the
  localized empty-result message through the shared polite region. A panel still `loading`, or one
  already showing chunks, announces nothing — rendered results are ordinary content read in
  document order. The announcement is deferred one frame past the first update so the shared region
  exists before its text lands, and any live transition arriving first retires the pending
  mount-time announcement so nothing is read twice. Set it where the panel is rendered in response
  to a retrieval the user just ran and nothing else reports the outcome; leave it unset for a panel
  that is part of the page a user is arriving on. Read once, when the panel first mounts: a later
  reconnection or adoption stages the existing state again rather than replaying it, and later
  transitions are announced either way. Remove any host `role="status"`/`role="alert"` hand-added
  once it is set — otherwise the initial state is announced twice,
  through the native role and again through the shared sink
- `label?: string` — fallback name for the populated result group; omission uses localized
  `chunkInspectorLabel`. A non-empty host `aria-label` makes the host the sole overall owner; an
  explicitly empty host label stays empty

When a later update enters the settled empty state — including a completed loading cycle that
found no results — the localized empty message is announced through the shared polite light-DOM
region. Initial empty content, loading intermediates, and reconnects are not replayed.

**Events:**

- `lr-selection-change` (`detail: { selectedChunkIds: string[]; chunks: RetrievalChunk[] }`) — the
  _complete_ updated selection, both as ids and as
  exactly one canonical record per id, so a host needn't re-look-up ids against its own copy on every
  toggle. This derived detail is always canonicalized nonblank/first-wins regardless of the legacy
  `without-dedupe` switch. It is the only host-level report of a row toggle: the row checkbox's
  `lr-change-request`, `lr-invalid`, native `input`/`change`/`focus`/`blur`, and `lr-input`/`lr-change` stay inside the
  component.
- `lr-load-more` (`detail: null`) — from the virtual list's scroll-near-bottom detection while
  virtualized, or the `[part="load-more"]` button otherwise. Only fires while `hasMore` is true and
  `loading` is false.
- `lr-chunk-open` (`detail: { chunkId, sourceId, anchor? }`) — forwarded verbatim from a row's
  `lr-chunk-inspector`; the event a host routes into `lr-document-viewer`. A row's
  `lr-toggle` and the virtual list's scroll events stay inside: the component keeps each
  row's "Show more" state itself, so it survives scrolling a virtualized row out and back and a
  re-sort.

**Slots:** none.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded), `base`, `error` (neutral visible message while `errorText` is non-empty), `spinner`
(initial-load `lr-spinner`, while `loading` and `chunks` is still empty; also replaces the
`load-more` button while `loading`), `empty` (when `chunks` is
empty and neither `errorText` nor `loading` is set), `row` (a plain element in this shadow root below the
virtualization threshold; exported from the internal `lr-virtual-list`'s own `row` part while
virtualized — `::part(row)` reaches it either way), `group-header` (exported from the virtual list's
`group` part; grouped/virtualized mode only), `select` (per-row `lr-checkbox`, omitted while
`without-selection` is set), `row-body` (carries `data-selected`), `row-body-selected` (additional part
on a selected `row-body`), `metadata` (a `<dl>`; omitted when the chunk has none or while
`presentation="compact"`; at most 32 entries, each value formatted within the same bounds as a
`lr-retrieval-search` filter value), `metadata-entry`, `metadata-term` (the `<dt>` carrying a metadata key),
`metadata-value` (the `<dd>` carrying its value), `load-more-row`, `load-more`, `limit` (the
input-retention notice).
Source-mode parts: `source-status` (page loading or failure text), `source-retry` (page retry),
`source-pagination` (provider page navigation), `source-selection-status` (canonical selected-record
lookup loading or failure), and `source-selection-retry` (retrying that lookup).

The per-row `lr-chunk-inspector`'s own parts are forwarded onward under a `chunk-` prefix —
`chunk`, `chunk-current`, `chunk-score`, `chunk-score-current`, `chunk-score-bar`,
`chunk-score-fill`, `chunk-score-fill-success`, `chunk-score-fill-warning`,
`chunk-score-fill-danger`, `chunk-open-button`,
`chunk-title`, `chunk-text`, `chunk-text-clamped`, `chunk-toggle`. Those elements sit two shadow
hops deep while virtualized, so this forwarding is the only way to reach them.

Selection state is exposed as the additional `row-body-selected` part name rather than through the
`data-selected` attribute, because Shadow Parts forbids an attribute selector after `::part()`:
`::part(row-body)[data-selected]` is invalid CSS, and while virtualized `::part()` is the only way
in. `data-selected` is unchanged. A state part is a second token in the same `part` attribute, so
a `[part~="…"]` (not `[part="…"]`) selector is the one that matches inside a tree. The `<dt>`/`<dd>`
carry their own part names for the same class of reason — `::part()` matches a single element and
cannot be followed by a descendant combinator, so `::part(metadata-entry) dt` reaches nothing.

**Themeable custom properties:** `--lr-retrieval-results-selected-border-color` (default
`var(--lr-color-brand)`) — the inline-start border color marking a selected row body
(`::part(row-body-selected)`). `--lr-retrieval-results-selected-width` (default `var(--lr-space-2xs)`)
sets that stripe's inline size, so a density retune of the spacing scale need not move it. A
border rather than a fill by design: the row's own text (the nested chunk inspector's quiet-toned
score line in particular) is sized and colored for the page's default surface, and a tinted
background can drop it below the required contrast ratio, while a border-only indicator carries no
such risk — so recoloring this hook is contrast-safe. It is an inline `var()` fallback at the point
of use rather than a `:host` declaration, so it can be set on the element _or on any ancestor_. Plus shared tokens otherwise.

**Optional peer deps:** none.

**Known gotchas:**

- While virtualized, each row's content lives inside `lr-virtual-list`'s shadow root, not this
  component's.
- Below the virtualization threshold, scroll-near-bottom isn't a meaningful gesture, so a
  `[part="load-more"]` button takes its place (replaced by a spinner while `loading`).
- Source-group fallback labels are re-evaluated when the effective locale or a `.strings`
  override changes; a cached grouping never leaves the previous localized “untitled source” text.

---
