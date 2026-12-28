<!-- GENERATED from llms/data/lr-document-library.md -->

# `lr-document-library`

- **Import** `import '@aceshooting/lyra-ui/components/lr-document-library.js';` (stable alias, registers tag)
- **Class** `LyraDocumentLibrary`, unregistered from `@aceshooting/lyra-ui/components/data/document-library/document-library.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `searchTerm` / `search-term` since `unreleased`; use property `query`; removal not before `41.0.0` — Searchable data components share the query property for the active filter string.
- **Optional peers** none
- **Themeable via** 30 parts, 0 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-document-library`

Controlled searchable and filterable document inventory with versions, tags, owners, freshness,
sorting, and bulk selection. It composes the table's bounded 100-row default, so a large document
collection stays reachable through pagination without mounting an unbounded grid. The default
entry registers the tag facet's `<lr-combobox>` the first time a document carries a tag;
`updateComplete` waits for that registration.

With both `dataSource` and `cursorSource` unset, the tag facet displays the first 500 locale-sorted distinct tags. A localized `[part="limit"]`
note reports the omitted count. Search and a controlled `tagFilter` continue to match all admitted
document tags, including tags outside the facet window. Matching rows, sorting, and folded search
fields are reused when their inputs are unchanged; loading and selection updates reuse the current
row projection. A custom `filter` that depends on mutable closure state can be refreshed with a
keyless `requestUpdate()`. Publish document edits with a new outer array as described below.

Own `tags: undefined` is treated like omitted tags; malformed tag arrays and entries remain invalid.
Removing the `query` attribute clears search filtering and the property reads `''`; an
explicitly empty query also clears filtering and a later query applies normally.

**9.0 migration:** `lr-filter-change.detail.text` is now `searchTerm`, backed by the public
`searchTerm`/`search-term` axis, itself a deprecated alias of `query` today. Replace `sortDirection: 'ascending'|'descending'` with
`sortDir: 'asc'|'desc'`; document sorting now uses the same cancelable `lr-sort-request` followed
by accepted `lr-sort` transaction and `{ phase, sortKey, sortDir }` vocabulary as `lr-table`.

**Properties:** clone-owned frozen `documents: readonly LibraryDocument[] = []` (at most the first
10,000 source positions by default and 10,000 tags per document are retained; document records, nested tags,
and dates are snapshotted on assignment; malformed records (including missing/non-string names or
non-string tag entries), blank ids, and later duplicate ids are omitted first-wins before filters,
counts, selection, rows, and events; reads return one stable detached snapshot per assignment, so
`Date` mutators cannot reach retained state; reassign a new array after changes; re-assigning the same
array, as a re-rendering parent does, is no change), `filter`, `label`, `loading`,
clone-owned frozen `selectedDocumentIds: readonly string[] = []` (at most 10,000 unique ids; reassign after
changes), public controlled `query: string = ''`
(`query`; `searchTerm: string = ''`, attribute `search-term`, is its deprecated alias), `sortKey: LibraryDocumentSortKey = 'name'` (`sort-key`), canonical
`sortDir: 'asc'|'desc' = 'asc'` (`sort-dir`), and clone-owned frozen
`tagFilter: readonly string[] = []` (at most 10,000 unique tags; reassign after changes).
`selectedDocumentIds` and `tagFilter` read an assigned array through its own data entries only
(accessor entries, holes and iterators are skipped, never invoked), and a write made while an
assignment is being read wins over the outer one. The search field, the selection checkboxes and
the tag picker stay in sync with these properties when a listener reverts or rejects an edit; the
search field's `lr-change-request` stays inside the library, so an ancestor cannot veto it.
`size?: LyraSize` (reflected) — opt-in density tier forwarded to BOTH composed toolbar controls, the
search `lr-input` and the tag-filter `lr-combobox`, on the library's one six-step ladder
(`2xs`/`xs`/`s`/`m`/`l`/`xl`, or `small`/`medium`/`large`). Forwarding is the only way to reach them:
each resolves its tier inside its own shadow root, so no custom property on this component would get
there. The two always stay on the same tier as each other, so the toolbar row never goes ragged.
With no `size` both keep their own `m` default; an unsupported value normalizes to the omitted state
and removes the attribute.
`error: boolean = false` (reflected) — reports a failed document-list load. Forwarded to the nested
`lr-table`, whose own built-in failed-load state (with retry button) replaces the document rows
while it's set; `error` beats the empty state, matching `lr-table`'s own precedence.
`errorHeading?: string` (`error-heading`) — failed-load heading override, forwarded to the nested
table. Omitted localizes the table's own `tableLoadFailed` default.
`errorDescription: string = ''` (`error-description`) — failed-load supporting copy, forwarded to
the nested table.

The provider query type is `DocumentLibrarySourceQuery { readonly searchTerm: string;
readonly tagFilter: readonly string[]; readonly sortKey: LibraryDocumentSortKey;
readonly sortDir: 'asc' | 'desc';
readonly filter: ((document: LibraryDocument, query: string) => boolean) | undefined }`.
The component's `filter` property uses this same callback contract.

Set `maxDocuments` (`max-documents`, default 10,000, range 0–100,000) to bound the local inventory. Read `documentsTruncated` for the count of omitted source positions, including invalid or duplicate records. A `limit` note displays that count. Changing the cap re-admits the assigned collection.
The default local filter ignores case and accents. Local sorts treat a missing owner or version as empty text, a missing or invalid date as the Unix epoch, and missing freshness as the rank after stale. Ties retain input order. Provider row tags use the active locale's list formatting.

**Full-source paging:** Set property-only `dataSource: DocumentLibrarySource | undefined`
(default `undefined`) to browse a host-owned logical collection. `DocumentLibrarySource` is
`LyraPageSource<LibraryDocument, DocumentLibrarySourceQuery>`; both types are exported by the
component entry and package root. The query contains `searchTerm`, readonly `tagFilter`,
`sortKey`, `sortDir`, and the current `filter` callback. The provider applies AND-tag filtering
and ordering to the complete collection. A custom `filter` replaces the default text predicate;
they are not applied cumulatively. The `query` property reaches the provider verbatim as `searchTerm` (null becomes empty).
The provider supplies the callback's trimmed, request-locale-folded text argument and owns any
remote translation of that callback. It must not filter only the returned page. Source-mode
`tagFilter` accepts at most 500 keys; its legacy 10,000-key allowance applies only without a source.

`sourcePageNumber: number = 1` (`source-page-number`) is one-based; `sourcePageSize: number = 100`
(`source-page-size`) normalizes to 1–500. Readonly `sourceTotal: number | null` is the exact
accepted query total, or `null` before a current authoritative result. The nested table converts
to its one-based page convention, shows unknown-total/loading/error states, and delegates sorting
to the source. Query or page-size changes return to the first source page. An out-of-range page receives
one corrective last-page request. No complete array, row index or full-source search corpus is
built by the component.

The provider implements the shared `query`, global `lookup` and `locate` contract from
`@aceshooting/lyra-ui/data-sources.js`. Each accepted page must include `tags`, even when its
catalogue is empty: bounded `{ values, total, unavailableSelected }` facets describe the global
catalogue and supplied labels. Missing rows on the current page never prove a filter is absent;
only `unavailableSelected` removes a controlled tag. Facet values are bounded to 500 and source
rows to 500 tags and 65,536 display-text UTF-16 units each. Source-row tags render as complete text
lists rather than one chip per tag. Malformed or oversized replies show a localized error.

Bulk selection still contains up to 10,000 global IDs. A checkbox that would exceed the limit stays
unchecked, and a message says so; the selection and the loaded rows stay. The provider resolves them in sequential
batches of at most 500; only authoritative global lookup absence removes an ID. The header
checkbox selects or clears the loaded page while preserving off-page selections. Selection
changes wait for lookup to complete; failures expose `selection-status` and `selection-retry`.
User `lr-selection-change` carries the complete accepted ID list, and programmatic assignments
remain silent. Page/query changes and page retry reuse the independent selected-record cache.
`lr-filter-change.matchCount` reports the accepted global query total.

A defined `dataSource` takes display precedence over `documents`; it never overwrites that legacy
getter. Invalid defined sources fail visibly. Setting `dataSource = undefined` restores the
current legacy documents and their existing limits when `cursorSource` is also unset. The source remains host-owned by identity;
after changing its contents or revision, reassign it (including the same object) or call unnamed
`requestUpdate()`. Replacement, explicit refresh, locale change, disconnect and adoption revoke
obsolete work. Named presentation updates reuse accepted data. Both source and legacy routes
forward instance `strings` to the composed table.

**Unknown-total cursor batches:** property-only `cursorSource: DocumentLibraryCursorSource | undefined`
(default `undefined`) accepts
`LyraCursorSource<LibraryDocument, DocumentLibrarySourceQuery>`. This is a separate route from
counted `dataSource`: setting both fails visibly without invoking either provider or falling back
to `documents`. With both unset, the legacy array route keeps its existing behavior.
`DocumentLibraryCursorSource = LyraCursorSource<LibraryDocument, DocumentLibrarySourceQuery>` and
`DocumentLibraryQueryChangeDetail { readonly query: string; readonly searchTerm: string;
readonly tags: readonly string[]; }` are exported by the component class entry. The generic cursor types
come from `@aceshooting/lyra-ui/data-sources.js`; see the [provider guide](../shared/events-and-types.md#large-collection-sources).

The provider supplies a nonempty identity `scope`, a `revision`, and
`query({ scope, revision, locale, signal, query, cursor, limit })`, returning
`{ rows: [{ key, value }], nextCursor }`. Each key must exactly equal its document's nonblank ID.
There is no required total, numeric order, lookup or locate. `cursor: null` starts the query;
`nextCursor: null` is the only end marker. Nonempty tokens are opaque: preserve them unchanged,
without parsing, displaying or persisting them. An empty or short batch can still have a next
token. The provider applies the complete search, AND tag filtering, optional custom filter and
sort **before** paging, with the same query/callback semantics as the counted route. It must
reject a query it cannot implement instead of silently ignoring it or filtering only loaded rows.

The nested table renders only the current batch. `sourcePageSize` supplies the request limit
(default 100, normalized to 1–500); `sourcePageNumber` is inactive, and assigning it does not refetch.
`sourceTotal` remains `null`, including at the end. No match count, facet catalogue or total is
inferred from visited batches. The built-in tag picker and omitted-facet count are absent;
document tags still render, and a host may bind `tagFilter` from an external control. Partial
batches never prune that filter. Clearing `cursorSource` prunes the selection and tag filter
against the local documents again and clears a rejected cursor selection or tag filter, and
reassigning a previously accepted array recovers from a rejected one. The cursor navigation region
shows the focus ring when it receives keyboard focus.

Readonly frozen `cursorNavigation: LyraCursorNavigationState` contains `status` (`'idle' |
'loading' | 'ready' | 'error'`), `canGoBack`, `canGoForward`, `atEnd`, and `historyTruncated` only:
no rows, tokens, absolute positions or counts. End is reported only for a ready terminal result,
never for a failure. `nextCursorPage(): Promise<boolean>`, `previousCursorPage(): Promise<boolean>`
and `restartCursorSource(): Promise<boolean>` resolve `true` only for their own accepted commits;
unavailable, externally blocked, failed or superseded actions resolve `false`.

Previous refetches a visited request cursor, retaining at most 32 visited cursors including the
current one. It discards the old forward branch; Next follows that newly accepted continuation.
Earlier history can be evicted, which sets `historyTruncated`; Start over discards history and
requests `null`. No previous batch rows or prefetch queue are retained. Retry repeats the exact
failed cursor request; Start over is the explicit way to discard an expired token. Known cycles
within retained history are rejected; global cycle detection across evicted history is not
promised. Empty continuation batches stay navigable without automatic fetch/skip loops.

Cursor selection is bounded **unverified selected-ID intent**, not proof of global membership.
Selecting the page preserves off-page IDs; hosts validate membership before mutations. IDs
survive query, revision, refresh, reconnect and same-scope provider replacement. A different
scope clears the old selection immediately, including after temporary source removal. Reusing
a scope asserts compatible document identity. When restoring selection for a new namespace,
assign the new source first, then the IDs:

```ts
import '@aceshooting/lyra-ui/components/lr-document-library.js';
import type { DocumentLibraryCursorSource } from '@aceshooting/lyra-ui/components/data/document-library/document-library.class.js';

declare const source: DocumentLibraryCursorSource; // Host-owned query implementation.
declare const restoredIds: readonly string[];
const library = document.querySelector('lr-document-library')!;
library.cursorSource = source;
library.selectedDocumentIds = restoredIds;
```

Cursor `tagFilter` and selected-ID assignments inspect at most 10,000 raw entries, deduplicate
stably, then admit at most 500 unique tags or 10,000 unique selected IDs. Each nonblank ID is at
most 65,536 UTF-16 units; owned unique text is at most 2,000,000 units per input. Query search is
at most 65,536 units and shares the query text allowance with tag IDs. Malformed, sparse or
oversized inputs fail atomically rather than truncating. Scope, nonnull token and string revision
are nonempty and at most 8,192 units each. Replies contain at most the requested number of rows;
duplicate/invalid keys or documents reject the whole batch. Documents retain the provider-row
500-tag/65,536-display-unit limit, and combined keys plus display text are bounded to 2,000,000
units per batch. None of these cursor admission rules changes the legacy array/counting limits.

Source reassignment (including the same object), keyless `requestUpdate()`, query/locale/limit
changes, explicit restart or reconnect starts at `null` and revokes old results. Named visual
updates reuse accepted data; observe revision changes by reassigning or explicitly refreshing.
Navigation/selection closures from an obsolete batch cannot act on a new same-ID row. A callback
must settle promptly on `signal` abort: ignoring cancellation holds the physical page permit, so
newer requests wait instead of overlapping it. The host owns callback cost and backend work.

**Events:**

- `lr-filter-change` — array/counted routes only; non-cancelable, with fresh frozen readonly
  `{ query, tags, matchCount }` and the exact admitted/global match count.
- `lr-query-change` — cursor route only; non-cancelable, with fresh frozen readonly
  `{ query, tags }` after a user search edit. It is an immediate input notification, not a
  result/total notification; programmatic assignments are silent and no `matchCount` is fabricated.
  In both events `searchTerm` is a deprecated copy of `query`.
- `lr-sort-request` — cancelable; proposes frozen readonly `{ phase: 'request', sortKey, sortDir }`.
- `lr-sort` — non-cancelable; an accepted sort commits the same fields with `phase: 'commit'`.
- `lr-selection-change` — non-cancelable; fresh frozen readonly `{ documentIds, selectedRowKeys }`, with both keys referencing the same array.
- `lr-open` — non-cancelable; frozen readonly `{ documentId }`.
- `lr-retry-request` — cancelable, `detail: null`; the nested table's built-in retry button was
  activated while a host or provider load error is shown. The library contains the child's request, then
  emits its own canonical request. Preventing it leaves both library and table errors set; otherwise
  the default clears the host error and retries the current provider page when a source is set.

**Slots:** `error` — replaces the nested table's built-in failed-load state, including its retry
button, while a host or provider load error is shown.

When the code of the tag filter cannot be loaded, the component shows and announces a notice
(`load-error` part), and its next update tries again.

**CSS parts:** `load-error`, `base`, `toolbar`, `search`, `tag-filter`, `selection-bar`, `selection-count`,
`clear-selection`, `table`, `row`, `cell`, `header-cell`, `document-name`, `error-row`, `error-cell`,
`error` (the nested table's built-in `lr-empty` host), `error-base`, `error-icon`, `error-heading`,
`error-description`, `error-actions`, `retry-button`, `limit` (a note counting what was left out:
the local documents omitted past `maxDocuments`, or the distinct tags omitted from the facet; each
renders as its own note), `selection-status` (counted-source selection loading/error), `selection-retry`,
`cursor-navigation` (the named navigation region), `cursor-previous`, `cursor-next`,
`cursor-restart`, and `cursor-status` (end/history-boundary text; each message is its own child
element).

`selection-bar` is visible ordinary content, not a shadow live region. `selectedDocumentIds`
assignments stay silent; each selection change the user makes (row or select-all checkbox, "Clear
selection") appends the localized selected count to the document's shared light-DOM polite sink.
Internal search, tag-filter, and checkbox native `input`/`change` plus prefixed `lr-input`/
`lr-change` aliases, the checkboxes' `lr-change-request` proposals, the tag combobox's
lifecycle/filter/clear/invalid events, table pagination and priority-column visibility events, and
the table's click-anywhere selection event stop at the component's translation boundary. The table is still in multiple-selection semantics so
`selectedDocumentIds` reaches row `aria-selected`; document selection itself remains checkbox-owned, while
row activation opens the document. Listen for the document-library events above; one interaction
emits one documented host contract without also leaking a composed child event.
