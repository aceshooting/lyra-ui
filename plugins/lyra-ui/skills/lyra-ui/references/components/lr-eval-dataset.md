<!-- GENERATED from llms/agent-tools/lr-eval-dataset.md -->

# `lr-eval-dataset`

- **Import** `import '@aceshooting/lyra-ui/components/lr-eval-dataset.js';` (stable alias, registers tag)
- **Class** `LyraEvalDataset`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/eval-dataset/eval-dataset.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `autoCorrect` since `unreleased`; use property `autocorrect`; removal not before `41.0.0` — The native autocorrect property is a boolean, and other controls use it.
- **Optional peers** none
- **Themeable via** 14 parts, 0 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-eval-dataset`

Its search field honors the shared `--lr-input-*` search hooks and `--lr-icon-button-*` action hooks listed in the component reference.

Filterable and taggable evaluation-example list with add, remove, import, and export affordances.
The default entry registers the search field's `lr-input` the first time `searchable` is set;
`updateComplete` waits for that registration and the child's first render.
With `dataSource` unset, if the public collection boundary truncates an oversized dataset, `[part="limit"]` names the
number of retained examples. Pagination within those examples remains available in the table.
After a search or tag-filter change, the matching count (`viewerSearchMatchCount`; the provider's
`sourceTotal` once it settles with `dataSource`) is announced politely, coalesced while typing.

**Properties:**

- `dataSource: EvalDatasetSource | undefined` (property only) — a host-owned full
  logical source; takes display precedence over `examples`. Invalid defined sources fail visibly;
  unsetting restores the current legacy examples without overwriting their getter.
- `sourcePageNumber: number = 1` (`source-page-number`) — one-based source page.
- `sourcePageSize: number = 100` (`source-page-size`) — source page size, normalized to 1–500.
- readonly `sourceTotal: number | null` — exact accepted query total, or `null` until a current
  authoritative result is available.

- `examples: readonly EvalExample[] = []` (attribute: false) — `EvalExample { id: string; input: string;
expectedOutput?: string; tags?: readonly string[]; metadata?: Record<string, unknown> }` (exported here).
  It is a dedicated dataset-row shape; no shared agent type models a labeled evaluation row.
  `input`/`expectedOutput` are plain
  strings (not structured payloads), rendered as plain text by every column's `cell()`. Fully
  controlled: add/remove/import/export are all _requests_; the host mutates and passes the array
  back. The bounded readonly outer snapshot retains at most the first 10,000 examples; records and
  opaque `metadata` retain identity. Assign a new `examples` array after editing records;
  assigning the same array again is ignored. A keyless `requestUpdate()` also refreshes the normalized rows and
  search corpus. Other clone-owned collections retain the 10,000-entry/50,000-node safety budgets.
  Empty/blank ids and later duplicate ids are omitted before selection, filtering, mutation requests, and the
  nested grid are derived. Distinct tag chips are ordered with the component's effective-locale
  collation; at most 500 distinct tags render. Active tags reserve places within that budget so
  their deselection controls remain visible; the remaining places show the earliest unselected
  tags. A localized `limit` note reports the omitted count. Search and tag filtering still use all
  admitted examples and tags, including tags
  outside the displayed facet window. Filtering and the tag corpus are reused across unrelated
  disabled or selection changes.
- `searchable: boolean = false` (reflected) — built-in free-text search over `input`,
  `expectedOutput`, and `tags` (case-insensitive substring)
- `autocomplete: string = ''`, `spellcheck: boolean = true`, `autocapitalize: string = ''`,
  `autocorrect: boolean = true` (`null` or no attribute leaves it to the browser and reads as `true`;
  the string property `autoCorrect` is deprecated), `inputMode: string = ''` (attribute
  `inputmode`), and `enterKeyHint: string = ''` (attribute `enterkeyhint`) — native
  editing-assistance and virtual-keyboard hints forwarded only to the internal search input while
  `searchable`; empty string leaves the corresponding browser default in effect
- `accept: string = ''` — forwarded to the internal `lr-file-input`'s `accept` (e.g. `'.json,.csv'`);
  empty accepts any type
- `exportFormats: readonly LyraExportFormatOption[] = ['csv', 'json']` (attribute: false) — forwarded to the
  internal `lr-export-button`
- `disabled: boolean = false` (reflected) — disables every add/remove/import/export affordance, e.g.
  while a host-side mutation is still in flight
- `label?: string` — purpose-specific accessible name for the nested grid; omission localizes
  `evalDatasetLabel`, and an explicit empty string leaves the grid unnamed. A host `aria-label` remains on the custom-element host as its
  overall name and is not cloned onto the independently interactive grid

The provider query type is `EvalDatasetSourceQuery { readonly search: string;
readonly tags: readonly string[]; readonly sortKey: string | null;
readonly sortDir: 'asc' | 'desc' }`.

**Full-source paging:** `EvalDatasetSource = LyraPageSource<EvalExample, EvalDatasetSourceQuery>`;
both types are exported from the component entry and package root. `EvalDatasetSourceQuery`
contains `search`, readonly `tags`, `sortKey: string | null`, and `sortDir: 'asc' | 'desc'`.
The provider owns complete-source text filtering, OR-tag filtering combined with that text query,
and ordering. The nested table uses server sorting and one-based paging, like `sourcePageNumber`. Query and page-size changes return to the first source page; an invalid page receives at most
one corrective last-page request. Loading, unknown totals and failures use the composed table's
localized states; stale rows cannot be activated.

The shared `LyraPageSource` contract comes from `@aceshooting/lyra-ui/data-sources.js`. Its page
must include explicit global `tags` metadata, even for an empty catalogue. Facets have
`{ values, total, unavailableSelected }`; at most 500 values retain global labels and counts.
Available active tags must reserve positions in that budget so they remain removable. Only
`unavailableSelected`, not absence from one page, removes an active filter. Source rows allow at
most 500 tags and 65,536 display-text UTF-16 units per row; opaque `metadata` is not traversed or
rendered. Invalid or oversized responses fail visibly rather than becoming a partial dataset.

Source page/query transitions clear the private selected example once, keeping Remove restricted
to a visible current row. Existing import/export/add events remain requests for the host; export
does not silently serialize just the loaded page. A source-mode sort both issues the provider
query and preserves the single existing `lr-sort` pass-through event. `disabled` also prevents
source sorting and mutations. Instance `strings` reach the composed table.

The source is retained by identity. Reassign it, including the same object, or call unnamed
`requestUpdate()` after source/revision mutation. Replacement, explicit refresh, locale change,
disconnect and adoption revoke obsolete responses; unrelated named presentation updates reuse
the current data. No million-row snapshot or whole-source filter/index is created by this route.

**Events:** cancelable `lr-example-select-request` (`detail: { exampleId, previousExampleId }`,
before a row activation selects it; `preventDefault()` keeps the selection; activating the
already-selected row emits neither event), `lr-example-select` (`detail: { exampleId: string | null }`),
`lr-example-add-request` (`detail: null` — no payload; `emit()`
normalizes an omitted detail to `null`, never `undefined`), `lr-example-remove-request` (`detail: { exampleId:
string }`), `lr-import-request` (`detail: { files: File[] }`), `lr-export-request` (`detail: {
format: string }`), and the deliberate nested-table pass-through `lr-sort` (`detail: { phase:
'commit'; sortKey: string; sortDir: 'asc' | 'desc' }`). `focus`/`blur` —
re-dispatched (no detail) when the internal search field (only rendered while `searchable`) gains or
loses focus, since native focus neither bubbles nor crosses the shadow boundary.
All three built-in columns are sortable; activating one of their headers produces that commit for
the host to apply to its controlled `examples` array, or for the source to order its query result.

When the code of a part it uses cannot be loaded, the component shows and announces a notice
and retries on the next update.

**CSS parts:** `load-error` (notice when a dependency fails to load),
`base`, `toolbar`, `search`, `search-input` (the composed `lr-input type="search"`),
`search-input-field` (its native `<input>`), `search-clear` (its clear button, rendered only while the field has text), `tag-filter`,
`grid`, `add-button`, `remove-button`, `limit` (shown for examples beyond the snapshot
cap or distinct tags beyond the 500-facet ceiling), `import` (the internal `compact` `lr-file-input`; its
dropzone text and accessible name are the localized `evalDatasetImportLabel`), `export`.

**Themeable custom properties:** the built-in search field is a composed `lr-input`, so it is themed through the shared `--lr-input-*` and `--lr-form-control-*` tokens.
The search field remains a filter toolbar, with the native editing hints listed above.

**Known gotchas:**

- With `dataSource` unset, shrinking `examples` out from under live UI state is handled: a `selectedId` that no longer matches
  any row resets to `null`, and an active tag filter that no longer matches any row's `tags` is
  dropped rather than silently matching zero rows forever.
- A search or tag filter that hides the selected row also clears that selection and emits
  `lr-example-select` with `{ exampleId: null }`, so the Remove control never acts on an invisible
  row.
