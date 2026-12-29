<!-- GENERATED from llms/retrieval/lr-knowledge-base.md -->

# `lr-knowledge-base`

- **Import** `import '@aceshooting/lyra-ui/components/lr-knowledge-base.js';` (stable alias, registers tag)
- **Class** `LyraKnowledgeBase`, unregistered from `@aceshooting/lyra-ui/components/retrieval/knowledge-base/knowledge-base.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 32 parts, 10 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-knowledge-base`

Its icon actions honor the shared `--lr-icon-button-*` action hooks listed in the component reference.

Controlled source list for a retrieval knowledge base: sync status, indexing health, permissions, and
per-row create/sync/pause/delete requests. Composes `lr-table`, `lr-badge`, `lr-stat`, and a per-row
`lr-dropdown` containing `lr-menu`. Never syncs or indexes anything itself.

**Full-source inventory:** `dataSource: KnowledgeBaseSource | undefined`
(attribute: false) takes precedence over `sources`. Only `undefined` restores the current legacy
array; invalid defined providers, including untyped null, fail visibly. The provider stays
caller-owned by identity, with an immutable revision and records for that revision.
`sourcePageNumber: number = 1` (`source-page-number`) is one-based; `sourcePageSize: number = 100`
(`source-page-size`) normalizes to 1–500. Readonly `sourceTotal: number | null` is the accepted
global total, or null outside source mode and while the current provider page is pending or failed.
Page numbers truncate to integers and clamp to at least 1 and at most the last page with a safe
record offset. Nonfinite page numbers default to 1 and nonfinite page sizes default to 100.
Page-size and accepted sort changes return to page 1. An out-of-range page receives at most one
corrective last-page request; controlled page writes and correction emit no user page event.
The table's compact server pagination navigates global pages; its internal one-based page-change
event is consumed to update `sourcePageNumber`. Legacy `sources` longer than one 100-row page get the
table's client pagination, and switching between the two routes shows the incoming route's own
page. The per-row `lr-dropdown` lifecycle events (`lr-show`, `lr-after-show`, `lr-hide`,
`lr-after-hide`) stay inside the component; a menu whose row is no longer current does not open.

```ts
import "@aceshooting/lyra-ui/components/lr-knowledge-base.js";
import type { KnowledgeBaseSource, KnowledgeBaseSourceQuery, KnowledgeBaseSourceSummary,
  KnowledgeSource } from
  "@aceshooting/lyra-ui/components/retrieval/knowledge-base/knowledge-base.class.js";
import type { LyraPageSource, LyraPageResult, LyraSourceRecord } from
  "@aceshooting/lyra-ui/data-sources.js";

declare const provider: KnowledgeBaseSource;
const inventory = document.querySelector('lr-knowledge-base')!;
inventory.dataSource = provider;
```

**Exported source declarations:**

`KnowledgeBaseSource = LyraPageSource<KnowledgeSource, KnowledgeBaseSourceQuery, KnowledgeBaseSourceSummary>`.

`KnowledgeBaseSourceQuery {
  readonly sortKey: string | null;
  readonly sortDir: 'asc' | 'desc';
}`

`KnowledgeBaseSourceSummary {
  readonly total: number;
  readonly synced: number;
  readonly syncing: number;
  readonly attention: number;
}`

`query({ revision, locale, signal, pageNumber, pageSize, query })` returns a promise for
`{ rows, total, summary }`; each row is `{ key, order, value: KnowledgeSource }`.
The revision is a nonempty string or finite number. Counts/orders are safe nonnegative integers,
`key === value.id` is nonblank, and keys/orders are unique within a page. Rows must exactly fill
the requested in-bounds page, including its short final page; rejected or duplicate records fail
the response rather than being omitted. `order` is stable canonical source order, independent
of query sorting. The shared page-source contract also requires `lookup(keys, context)` and
`locate(key, query, context)`; this component uses only `query` and exposes no selection/lookup UI.
Query ordering describes the complete inventory; the component does not sort or filter an
accepted page locally.

The required summary describes the complete inventory on every page, even with `withoutSummary`.
`summary.total` must equal the response `total`; every count is at most total, and
`synced + syncing <= total`. Attention counts each source with sync status `'error'` or indexing
health `'degraded'`/`'failed'`, and may overlap synced or syncing. For example, total 10, synced 8,
syncing 2 and attention 4 is valid. Loaded-page category counts cannot exceed the corresponding
global counts, and the rest of `synced + syncing`, like the rest of attention, must fit into the
sources that the page does not contain. Empty total requires all counts zero. Missing, malformed or inconsistent summaries
fail visibly; page rows never supply a substitute global summary. These checks detect local
contradictions but cannot verify unseen provider records.

Only the current page, at most 500 projected rows, is retained; historic pages and the complete
inventory are not cached. There is one physical page request plus the latest queued intent;
an aborted provider call keeps its permit until it settles, including when it ignores abort.
Providers should settle promptly after cancellation. The fixed display fields are `id`, `name`,
`type`, `syncStatus`, `indexingHealth`, `permission`, `documentCount`, `lastSyncedAt` and
`errorMessage`, read as own data properties without enumerating extra fields. Accessor-backed,
oversized or invalid required fields fail the page. Their text shares a 65,536 UTF-16-unit budget
per row; individual page metadata strings are at most 65,536 units and share a 2,000,000-unit
page metadata budget. Source enums must match the declared unions and optional `documentCount`
must be a safe nonnegative integer. Blank string names retain the untitled-source presentation;
invalid string dates retain “never synced”, while valid Date values are copied into owned dates.

The source-only sortable headers are `name`, `sync`, `health` and `permission`; `actions` stays
unsortable. Query sort state starts at `{ sortKey: null, sortDir: 'asc' }`, and again for each
newly assigned provider. The table's original
cancelable `lr-sort-request { phase: 'request', sortKey, sortDir }` and accepted
`lr-sort { phase: 'commit', sortKey, sortDir }` bubble once with their frozen readonly detail.
A veto prevents a query change. Only a current accepted commit updates the global server order
and returns to page 1; synchronous source/page replacement prevents an obsolete commit from
changing the replacement view. These headers remain unsortable in the legacy route.

Pending and failed pages clear accepted rows/counts and show localized `source-status`, including
with `withoutSummary`; they do not paint invented zeros, stale stats or successful-empty copy.
A successful empty result keeps the toolbar and existing empty state. Current page failures use
the nested table's error/retry surface; `error`, `errorHeading`, `errorDescription` and the `error`
slot keep their existing precedence. The canonical cancelable `lr-retry-request` is proposed once;
a veto prevents both refresh and error clearing. An accepted current provider-failure retry clears
the host error and retries that page; an external-error-only retry just clears the host error.
Retained old retry controls cannot refresh a replacement source. Initial failure is quiet;
later page failures have one localized light-DOM announcement owned by the table.

Open row menus belong to the particular admitted row and current page. Page/sort/revision/source
replacement, refresh, disconnect and adoption close/release them; retained callbacks cannot act
on a replacement record that happens to reuse the same ID. Existing sync/pause/delete requests
retain original source IDs and remain host-owned actions. Create remains independent of a loaded
row and available unless `withoutCreate` is set. Reassign even the same provider,
or call a keyless `requestUpdate()`, after revision/state changes. Ordinary named presentation
updates reuse admitted data unless revision or effective locale has changed. Reconnect requests
the current source anew; obsolete replies and controls cannot publish rows or actions.

The following array normalization and unknown-enum fallback rules apply with `dataSource` unset;
row presentation, action enablement and host error contracts apply to both routes.

**Properties:**

- `sources: readonly KnowledgeSource[] = []` (attribute: false) — `KnowledgeSource { id: string; name: string;
type?: string; syncStatus: KnowledgeSourceSyncStatus; indexingHealth?: KnowledgeSourceIndexingHealth;
permission?: KnowledgeSourcePermission; documentCount?: number; lastSyncedAt?: Date | string;
errorMessage?: string }` (all four types exported here), where
  `KnowledgeSourceSyncStatus = 'idle' | 'syncing' | 'paused' | 'synced' | 'error'`,
  `KnowledgeSourceIndexingHealth = 'healthy' | 'degraded' | 'failed' | 'unknown'` (absent is treated
  as `'unknown'`), and `KnowledgeSourcePermission = 'owner' | 'editor' | 'viewer' | 'restricted'`.
  `type` is a free-form connector kind (`'drive'`, `'notion'`, `'upload'`, `'url'`, …) rendered
  as-is. `lastSyncedAt` follows this library's `Date | string` timestamp convention (a `Date` or an
  ISO-8601 string); absent, unparseable or any other value (`null`, a number, a boolean)
  renders "never synced". With `dataSource` unset, a
  `syncStatus`, `indexingHealth` or `permission` outside these unions renders a neutral localized
  "Unknown" badge. An unknown `syncStatus` also disables "Sync now" and leaves the source out of the
  synced and syncing counts. `errorMessage` shows only while
  `syncStatus === 'error'`. `id`/`name` follow `DocumentRef`'s spirit, but a source is a _connector
  feeding_ documents, not a document, so the rest of the fields are its own
- `label?: string` — heading text and the table's accessible name; omission uses the localized
  knowledge-base label. An explicit empty string keeps the visible heading empty while the nested
  table still takes the localized default as its accessible name
- `headingLevel: LyraHeadingLevel = '3'` (attribute `heading-level`) — semantic level of the
  heading; `'none'` keeps the visible text without heading semantics.
- `withoutSummary: boolean = false` (attribute `without-summary`, reflected) — hides the aggregate
  total/synced/syncing/needs-attention row.
- `withoutCreate: boolean = false` (attribute `without-create`, reflected) — hides the "Add source"
  affordance, e.g. for a read-only or permission-gated view.
- `error: boolean = false` (reflected) — reports a failed source-list load. Forwarded to the nested
  `lr-table`, whose own built-in failed-load state (with retry button) replaces the source rows
  while it's set; `error` beats the empty state, matching `lr-table`'s own precedence
- `errorHeading?: string` (attribute `error-heading`) — failed-load heading override, forwarded to
  the nested table. Omitted localizes the table's own `tableLoadFailed` default
- `errorDescription: string = ''` (attribute `error-description`) — failed-load supporting copy,
  forwarded to the nested table

With `dataSource` unset, source ids must be nonblank and unique. Malformed rows and later duplicates
are omitted first-wins before summary totals, empty state, table rows, or source actions. A retained source whose `name` is
missing, blank, or nonstring uses the localized “untitled source” label in both the row and its action
names. Row action triggers stay mounted; their three menu items mount only while the dropdown is
open and clear after it closes.

**Events:** `lr-source-create` (`detail: null` — nothing exists yet to reference),
`lr-source-sync` (`detail: { sourceId: string }`), `lr-source-pause` (`detail: { sourceId: string }`),
`lr-source-delete` (`detail: { sourceId: string }`, no built-in confirmation, matching
`lr-thread-list`'s `lr-thread-delete`). These were spelled `lr-kb-create`/`-sync`/`-pause`/`-delete`
before 9.0.0 — the library's only abbreviated event prefix. `<lr-knowledge-base-admin>` already
re-emitted them under the `lr-source-*` names, so a host listening on the admin shell needs no
change; a host listening directly on `<lr-knowledge-base>` renames its four listeners.
`lr-retry-request` (`detail: null`, cancelable) proposes a retry when the nested table's built-in
retry button is activated. Preventing it keeps both the parent and table in the error state.
Without a veto, the default action clears `error` and, for a current provider failure, retries its
page. This component contains the nested table request and re-proposes its own canonical request,
so hosts receive the parent event once.
In source mode, `lr-sort-request` is the original cancelable table proposal with frozen
`TableSortRequestDetail { phase: 'request', sortKey, sortDir }`; `sortDir` is `'asc' | 'desc'`.
`lr-sort` is the accepted, noncancelable table commit with frozen
`TableSortCommitDetail { phase: 'commit', sortKey, sortDir }`. Preventing the request suppresses
the commit and leaves the current source sort unchanged. With no source provider, the table's
page and sort events stay inside `lr-knowledge-base`.

**Slots:** `error` — replaces the nested table's built-in failed-load state, including its retry
button, while the host error or a current provider failure is shown.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base`, `toolbar` (heading + "Add source" row), `heading` (the heading text),
`create-button` (omitted while `without-create` is set), `summary` (omitted while `without-summary`
is set or the accepted current collection is empty; provider pending/failure uses `source-status`),
`summary-stat`, `source-status` (localized provider loading/failed-summary status), `table`, `name-cell`, `source-name`, `source-type` (omitted when `type` is
unset), `sync-cell`, `sync-badge`, `sync-timestamp`, `sync-error`, `health-cell`, `health-badge`,
`document-count` (omitted when unset), `permission-badge` (omitted when `permission` is unset),
`actions-menu`, `actions-trigger` (the kebab `<button>`), `error-row`, `error-cell`, `error` (the
nested table's built-in `lr-empty` host), `error-base`, `error-icon`, `error-heading`,
`error-description`, `error-actions`, `retry-button`, `limit` (localized notice shown when `sources` exceeds the collection input limit).

The row and error-state parts — `name-cell`, `source-name`, `source-type`, `sync-cell`, `sync-badge`,
`sync-timestamp`, `sync-error`, `health-cell`, `health-badge`, `document-count`,
`permission-badge`, `actions-menu`, `actions-trigger`, `error-row`, `error-cell`, `error`,
`error-base`, `error-icon`, `error-heading`, `error-description`, `error-actions`, and
`retry-button` — are forwarded from the composed table through `[part="table"]`/`exportparts`, so
they are styleable as `lr-knowledge-base::part(actions-trigger)`. `actions-trigger` is the forwarded
kebab button: it inherits the row font, has the shared `--lr-icon-button-size` minimum hit area
(`2.25rem` by default), and keeps independent hover, pressed, and focus treatment.

**Themeable custom properties:** the row action trigger accepts
`--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`,
`--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`,
`--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color`, and
`--lr-icon-button-radius` for its resting, hover, and pressed paint; other styling uses shared
tokens.

**Optional peer deps:** none.

**Known gotchas:**

- `permission` is rendered informationally only — the per-row action menu is never gated by it.
  Authorization enforcement is the host's concern.
- "Sync now" is disabled while `syncStatus === 'syncing'` or unrecognized (not on `'error'` rows, so
  re-running a failed sync is one click); "Pause sync" is enabled only while `'syncing'`.
- The inner `lr-table`'s own `lr-row-activate` is deliberately stopped from propagating — this component
  exposes no row-click/selection semantics, only the per-row action menu.

---
