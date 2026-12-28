<!-- GENERATED from llms/data/lr-data-grid.md -->

# `lr-data-grid`

- **Import** `import '@aceshooting/lyra-ui/components/lr-data-grid.js';` (stable alias, registers tag)
- **Class** `LyraDataGrid`, unregistered from `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `appearance` / `appearance` since `unreleased`; use property `frame="card" or frame="plain"`; removal not before `41.0.0` — Container treatments across components use the shared frame vocabulary ('card' | 'plain').
- **Deprecated property** `autoCorrect` since `unreleased`; use property `autocorrect`; removal not before `41.0.0` — The native autocorrect property is a boolean.
- **Deprecated property** `searchTerm` since `unreleased`; use property `query`; removal not before `41.0.0` — Searchable data components share the query property for the active filter string.
- **Optional peers** none
- **Themeable via** 69 parts, 31 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-data-grid`

Virtualized client/server data grid with multi-sort, column filters, global search, grouping,
trees, row details, paging, pinning, resizing, reordering, selection, copy, and CSV export. Import
the granular registration module when the root bundle is not already loaded:

```js
import "@aceshooting/lyra-ui/components/lr-data-grid.js";
```

Duplicate root-row references appear once in rows, paging, facets, and CSV; the first caller-owned
record is retained. Interactive descendants (including open-shadow native controls) run without
`lr-cell-click`; passive content activates the cell.

The default entry registers the `lr-pagination` pager the first time `paginate` renders it.

Give the grid an accessible name with `label` or a host `aria-label`; the host attribute wins.
Collection inputs are clone-owned readonly snapshots: reassign `data`, `columns`, `groupBy`, and controlled
arrays after changes. Same-array rebinding/in-place mutation is ignored; call `requestUpdate()` after
row edits. Column records copy/freeze synchronously; row identities remain caller-owned.
Column identity uses a nonblank `id`, then a nonblank `field`, then stable definition-object
occurrence; malformed, blank, and later-duplicate identities are omitted first-wins. When `rowKey`
is set, malformed, blank, and later-duplicate row identities are omitted first-wins before
rendering, focus, selection, expansion, or events. Without `rowKey`, stable row-object occurrence
replaces positional identity, so reordering the same records does not transfer DOM or controlled
state to another row.

Pagination exposes the same page-local ARIA row model in client and server modes. The header is row
one; current-page display rows and expanded detail rows begin at two; a footer row, when any
column declares `footer`, is the last row; and `aria-rowcount` covers only that page plus the
header and footer. In server mode, `total` still drives `pageCount` and the pager, but
does not inflate `aria-rowcount` while `aria-rowindex` restarts for each loaded page.

Row details remain virtualized as part of their owning row's measured block. `--max-height: none`
still opts out of row virtualization. Wide grids mount columns intersecting the inline viewport
plus overscan, pinned columns, and the focused column; ARIA column positions refer to the complete
visible column sequence. Above 50 columns, CSS-resolved widths stay stable while scrolling; newly
mounted content fits those widths. Column definitions/widths, row projection, allocation, font
changes and explicit refresh recalculate them. Header, body and footer share these tracks.
Search and text filters reuse folded cells, sorting is independent of query changes, and
footers/aggregates reuse results until their row/column inputs change. Call `requestUpdate()` after
changing borrowed row content or callback-dependent external state in place.

**Properties:**

- `frame: 'card' | 'plain' = 'card'` (`frame`, reflected) — bounded card or borderless container
  treatment.
- `appearance: 'outlined' | 'plain' = 'outlined'` (`appearance`, deprecated) — deprecated alias of
  `frame` (`'outlined'` maps to `'card'`, `'plain'` maps to `'plain'`).
- `childRows: string | ((row) => readonly Row[] | undefined) | null = null` (`child-rows`) — dot path or
  callback for nested rows. Tree sorting stays within each parent and paging keeps a subtree with
  its top-level parent. Projection is iterative, cycle-safe, and bounded to `maxRows` total rows and
  64 descendant levels; exceeding a budget renders the localized `tree-limit` notice.
- `cellRange: DataGridCellRange | null = null` (JS-only) — controlled-capable cell range
  `{ anchor, focus }`, each a `{ rowKey, columnId }` address resolved in display order; `null` means
  the active cell alone. Rendered only with `cellSelection`. Malformed ranges read back `null`.
- `cellSelection: boolean = false` (`cell-selection`, reflected) — enables cell-range selection and
  cell copy (see **Editing, cell ranges and clipboard**).
- `canUndo: boolean` and `canRedo: boolean` (read-only, JS-only) — whether `undo()`/`redo()` has a step.
- `columnOrder: readonly string[] = []` (JS-only) — empty preserves declaration order.
- `columns: readonly DataGridColumn<Row>[] = []` (JS-only).
- `data: readonly Row[] = []` (JS-only) — client rows, or the currently loaded server page.
  Flat input beyond `maxRows` rows shows the localized `row-limit` notice; nested input retains its
  `tree-limit` notice when the node or depth budget is reached.
- `maxRows: number = 10000` (`max-rows`) — client-row and tree-descendant admission limit,
  normalized to 1–100,000. Set it before assigning `data`; after raising it, reassign the source
  array to restore excluded rows. Admission reads at most `maxRows` source positions through own
  data descriptors while preserving row object identities. Column definitions
  retain at most 10,000 entries. Controlled selected
  and expanded keys remain independent of this row-admission cap.
- `dataSource: ((request) => Promise<{ rows, total }>) | null = null` (JS-only) — providing it
  enables server behavior.
- `error: boolean = false` (`error`, reflected) — replaces the body row with the failed-load
  `<lr-empty>` while keeping the header, toolbar, and pager mounted. `loading` takes precedence,
  then `error`, then empty/no-column/no-result states. It is host-controlled: `dataSource`
  rejections emit `lr-data-error` but retain prior rows. Set `error = true` in that listener if a
  rejection should replace them.
- `errorHeading?: string` (`error-heading`) — failed-load heading override. Omitted localizes
  `<lr-table>`'s own `tableLoadFailed` default.
- `errorDescription: string = ''` (`error-description`) — failed-load supporting copy.
- `editable: boolean = false` (`editable`, reflected) — enables inline editing, paste, cut, clear and
  undo/redo of eligible cells.
- `editingCell: DataGridCellAddress | null` (read-only, JS-only) — the cell whose editor is open.
- `expandedRowKeys: readonly Array<string | number> = []` (JS-only).
  The mirrored `expandedKeys` spelling remains a compatibility alias for this same state.
- `filterDebounce: number = 250` (`filter-debounce`) — finite server search/filter delay.
- `filteredCount: number` (read-only, JS-only) — matching client rows before paging.
- `dataTruncated: boolean` (read-only, JS-only) — true when projection drops input over `maxRows` rows
  or 64 nesting levels; controlled `selectedRowKeys` remain because omitted keys may exist.
- `filterFromLeafRows: boolean = false` (`filter-from-leaf-rows`) — retains ancestors of matching
  tree descendants.
- `filters: readonly Array<{ readonly id: string; readonly value: unknown }> = []` (JS-only). An
  array or `Set` filter value is copied as a frozen array of at most its first 10,000 entries (an
  array without its own iterator is read by own data property, and holes stay holes so a range's
  `[start, end]` slots never shift).
- `groupBy: string | readonly string[] | null = null` (`group-by`) — a string accepts comma- or
  whitespace-separated column ids/fields.
- `label: string | null = null` (`label`).
- `loading: boolean = false` (`loading`, reflected).
- `maxMultiSort: number = 0` (`max-multi-sort`) — zero means unlimited; the oldest sort is dropped
  when a positive limit is reached.
- `page: number = 1` (`page`, reflected) — one-based.
- `pageCount: number` (read-only, JS-only).
- `paginationFormat: 'standard' | 'compact' = 'standard'` (`pagination-format`) selects the numbered pager or page field. Set `paginationWithSummary` (`pagination-with-summary`) to show the item range in `page-summary`. Grouped client pages count top-level groups.
- `unknownTotal: boolean = false` (`unknown-total`) enables an open-ended server pager: previous/next around a page-number field, with no page count or summary. Set `hasNext` (`has-next`, defaults to true; false reflects as `has-next="false"`) to false at the final page.
- `pageSize: number = 20` (`page-size`).
- `pageSizeOptions: readonly number[] = [10, 20, 50, 100]` (JS-only). A finite current `pageSize`
  absent from this list is still inserted into the selector, keeping visible and IDL state aligned.
  The selector lists the finite positive integers only, de-duplicated and sorted ascending.
- `paginate: boolean = false` (`paginate`, reflected).
- `pinnable: boolean = false` (`pinnable`, reflected).
- `reorderable: boolean = false` (`reorderable`, reflected).
- `resizable: boolean = false` (`resizable`, reflected).
- `rowClass: ((row) => string | null | undefined) | null = null` (JS-only).
- `rowDetail: ((row) => string | TemplateResult | Node) | null = null` (JS-only).
- `rowKey: string | ((row: Row) => DataGridKey | null | undefined) | null = null` (`row-key`) — dot
  path/callback for stable identity. Selection/expansion keys accept iterables and read back frozen.
- `searchFn: ((value, term, row) => boolean) | null = null` (JS-only).
- `query: string = ''` (`query`) — controlled global search query.
- `searchTerm: string = ''` (JS-only, deprecated) — deprecated alias of `query`.
- `selectable: '' | 'single' | 'multiple' | 'none' = 'none'` (`selectable`, reflected) — a bare
  `selectable` attribute means `multiple`.
- `selectableRows: ((row) => boolean) | null = null` (JS-only).
- `selectedRowKeys: readonly Array<string | number> = []` (JS-only).
  The mirrored `selectedKeys` spelling remains a compatibility alias for this same state.
- `selectedRows: readonly Row[]` (writable, JS-only) — assigning rows that belong to the current source
  maps them to `selectedRowKeys`; detached rows are ignored and single-selection mode keeps the first.
  At most the first 100,000 own positions are read; a revoked proxy or throwing element keeps the
  rows read before it.
- `selectionMode: 'none' | 'single' | 'multiple'` (`selection-mode`) — `<lr-table>` spelling
  for `selectable`; both names read and write the same state, so they cannot drift. `selectable`
  remains canonical to mirror `wa-data-grid`; its bare `''` value reads as `'multiple'` here. A
  removed or unrecognized `selection-mode` value reads as `'none'`.
- `server: boolean = false` (`server`, reflected).
- `size: 'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' | 'large' = 'm'` (`size`, reflected).
- `sort: readonly Array<{ readonly id: string; readonly desc: boolean }> = []` (JS-only). The first
  entry is the primary sort and the only header whose `aria-sort` is not `none`; later entries show
  their priority in `sort-number`. A Shift+click (or Shift+Enter) on a column already in the sort
  reverses or removes it in place, keeping its priority; a new column joins at the end.
- `sortDescFirst: boolean = false` (`sort-desc-first`). `null`, `undefined`, non-finite numbers
  and invalid `Date`s sort as missing values, placed by the column's `sortUndefined`.
- `striped: boolean = false` (`striped`, reflected).
- `total: number = -1` (`total`) — server total; `-1` derives from loaded/matching rows.
- `undoLimit: number = 100` (`undo-limit`) — undo history depth, 0–1,000; `0` disables history.
- `withColumnMenu: boolean = false` (`with-column-menu`, reflected).
- `withColumnsMenu: boolean = false` (`with-columns-menu`, reflected).
- `withoutSortRemoval: boolean = false` (`without-sort-removal`, reflected).
- `withSearch: boolean = false` (`with-search`, reflected).

`DataGridColumn<Row>` accepts `id`, dot-path `field`, `label`, `align`, `cellAlign(row)`, numeric `width` /
`minWidth` / `maxWidth`, `flex`, `formatter(value, row)`, `cellTitle(row)`, computed `value(row)`,
`sortable`, `sortFn`, `comparator`, `sortDescFirst`, `sortUndefined`, `searchable`, `filterable`,
`filterType`, `filterFn`, `hidden`, `hideable`, `resizable`, `movable`, `pinnable`, `pinned`,
`footer`, `aggregation`, `aggregatedFormatter`, and the editing fields `editable`, `editor`,
`editorOptions`, `parseValue`, `valueSetter`, and `validate`. A column with neither `field` nor `value` is an
action column: its formatter receives `undefined`, and it is not sorted or searched by default.
If a formatter reads other fields, declare `row` explicitly as the second parameter of
`formatter(value, row)` (no default value or rest syntax) so `updateCells()` refreshes the cell when those fields change.
An omitted or explicitly blank (or whitespace-only) `label` both render the same humanized
`field`/`id` fallback for the header cell — only a non-blank `label` overrides it.
`cellAlign(row)` aligns one body cell in a column that mixes texts and numbers; `undefined` keeps
`align`, which the header and footer always follow.
`cellTitle(row) => string | undefined` mirrors `<lr-table>`'s `columns[].cellTitle`, setting the
native `title` for ellipsized text or a timestamp behind relative text. Returning `undefined` or
`''` omits `title`, preserving an ancestor's tooltip.

Built-in sort algorithms are `alphanumeric` (the default), `alphanumericCaseSensitive`, `text`,
`textCaseSensitive`, `datetime`, and `basic`; `comparator` takes precedence. With the `alphanumeric`
algorithms and `basic`, numbers and bigints sort by value, so a numeric column needs no `sortFn`; a
text cell among them compares as text, and so does every value under `text` and `textCaseSensitive`.
Built-in filter types
are `text`, `equals`, `number-range`, `date-range`, `set`, `includes-any`, and `includes-all`;
`filterFn` takes precedence in client mode. A `date-range` `[start, end]` includes the end day;
`YYYY-MM-DD` bounds/values use local midnight through day end, not UTC. Group aggregations are
`sum`, `min`, `max`, `mean`,
`median`, `count`, `unique`, `uniqueCount`, `extent`, or a callback.

**Editing, cell ranges and clipboard:** all opt-in; a grid without `editable` or `cell-selection`
keeps its read-only DOM and keys and never loads the editing code. Setting either property renders
the grid read-only at once and loads that module (and its stylesheet) on demand; `updateComplete`
resolves after it has loaded and the grid re-rendered, so after `await grid.updateComplete` every
editing method and key works. Before then — or while neither property is set — the methods are
inert: `startEditing()`, `undo()` and `redo()` return `false`, `pasteText()` and
`copySelectedCells()` return `0`, `stopEditing()` returns `true`, and `canUndo`/`canRedo`/
`editingCell` read `false`/`null`. A failed load emits `lr-editing-error` (`detail: null`, no platform text)
once and leaves the grid read-only; clearing both properties and setting one again, or connecting the grid again, retries. A cell is editable when the grid sets `editable`, the row is a
root data row (nested tree rows, group, detail and footer rows stay read-only), the column has a
`field` or `valueSetter`, and `column.editable` is not `false` (or its `(row) => boolean` callback
returns `true`). With `editable`, other cells carry `aria-readonly="true"`.

- `editor: 'text' | 'number' | 'date' | 'select' | 'checkbox' = 'text'` picks the native control.
  `number` parses locale text with the grid's `effectiveLocale` (`1.234,5` under `de`; blank is
  `null`), also accepts exponent notation (`1e-7`, `1e21`, and `1,5e3` in comma-decimal locales) so an
  unmodified exponent value commits unchanged, and stores `-0` as `0`; `date` uses `YYYY-MM-DD` (a `Date` value stays a local-midnight `Date`; blank is `null`);
  `select` lists `editorOptions: readonly { value: string | number | boolean | null; label: string }[]`
  after an empty "no choice" option named by the localized `dataGridEditorNoValue` text ("No value";
  blank is `null`, never an unknown value). An option whose value is `''` or `null` replaces that
  generic choice (blank then commits that option's value); an option that only has an empty `label`
  does not. A current value missing from the options
  shows as a disabled, selected entry and commits unchanged, so "No value" stays a real choice. The
  column snapshot keeps at most 10,000 well-formed options, each copied and frozen. `checkbox` toggles on
  Enter, F2 or double-click without opening an editor and pastes `true/false/1/0/yes/no`. An editor closed
  on untouched text commits nothing: the cell keeps its exact value and type, or the value a refresh gave it.
- `parseValue(text, row)` replaces that conversion; `valueSetter(row, value) => Row` returns the
  replacement row (default: an immutable `field` dot-path write that copies each object on the path,
  keeps prototypes, and refuses `__proto__`/`constructor`/`prototype` segments).
- `validate(value, row)` returns `false` (rejects with the localized `valueInvalid` text), a string
  (rejects with that caller message), or anything else (valid). An invalid editor draft stays open
  with `aria-invalid="true"`, the message in `cell-editor-error` linked by `aria-describedby`, the
  `cell-invalid` part, and a polite announcement; `lr-cell-edit-invalid`
  (`{ source, rejected }`, each `{ rowKey, columnId, value, message }`) reports every rejection.
- Every change (`source`: `'editor' | 'paste' | 'cut' | 'clear' | 'undo' | 'redo'`) is proposed
  by cancelable `lr-cell-edit-request` (`{ source, changes }`, each
  `{ rowKey, columnId, columnKey, row, previousValue, value }`) before it replaces the rows in `data`, then
  `lr-cell-edit` (`{ source, changes, data }`, each change also carrying `nextRow`). Veto to persist
  or own the data yourself (controlled hosts keep their own history); a listener that replaces
  `data`, disconnects the grid or turns `editable` off retires the proposal. Setters run only after
  the request is accepted, each on a shallow, prototype-preserving copy of the row (a setter may
  write that copy's own properties and return it; nested objects are shared, so
  return new nested objects rather than mutating them), so a veto never touches caller rows. The commit splices the
  replacement rows into a copy of the whole `data` source — rows past `maxRows` stay — and
  `lr-cell-edit`'s `data` is that whole array. Without `rowKey` a replacement row keeps its original
  identity, so selection, expansion and focus survive. Server mode edits the loaded page only;
  persist from `lr-cell-edit`.
- Undo/redo re-applies a step only to cells that still hold the value the step left; a cell that a
  `data` refresh or another change has since altered is skipped, and a step with no matching cell is
  dropped (`undo()` then returns `false`).
- `startEditing(rowKey, columnId): boolean`, `stopEditing({ cancel? }): boolean` (returns `false`
  and keeps the editor open when the draft is invalid), `undo(): boolean`, `redo(): boolean`,
  `clearEditHistory()`, `pasteText(text): number` (TSV at the range or active cell; returns committed
  cells), `copySelectedCells(): number` (async clipboard write settling as `lr-copy` /
  `lr-copy-error`; returns the copied cell count), and `updateCells(patches: readonly DataGridCellPatch[]): number`
  (applies pointed in-place updates to rendered text cells in O(k) time without re-running full row projection, where each entry is
  `DataGridCellPatch { readonly rowKey: DataGridKey; readonly columnId: string; readonly value: unknown }`; other cells of the row
  that read the patched field follow, and a patch for a nested tree row is skipped and not counted).
- Keys on an editable cell: Enter or F2 (or double-click) opens the editor — Enter then no longer
  emits `lr-cell-click` — and a typed character (not Space) opens a text/number editor seeded with
  it. In the editor, Enter commits and moves down, Shift+Enter commits and moves up, Tab/Shift+Tab
  commit and move to the next/previous cell (at the row edge they commit and focus stays on the
  edited cell, from where the next Tab leaves the grid), Escape cancels (prevented, so an enclosing
  dialog stays open), and focus leaving the editor within the page commits (an invalid draft is
  then discarded and reported). An `lr-cell-edit-invalid` listener that ends editing (turns
  `editable` off, disconnects the grid, or opens another editor) keeps it closed, and an
  `lr-cell-edit` listener that moves focus elsewhere keeps that focus. The native `input` events of
  the editor and of the grid's own search, filter, selection, column-visibility and page-size
  controls stay inside the grid. Whenever editing ends while the editor holds focus — from a key,
  `stopEditing()`, or a data change that removes the cell — focus returns to the cell unless it was
  already moved elsewhere.
  Delete/Backspace clears the editable cells of the range; Ctrl/Cmd+Z undoes; Ctrl/Cmd+Y and
  Ctrl/Cmd+Shift+Z redo. Each is left to the page when there is nothing to clear, undo or redo.
- With `cell-selection`: Shift+Arrow (inline arrows mirror under RTL) and Shift+Home/End extend the
  range from its anchor while focus follows (Shift+ArrowUp/Down step over group rows); a `cellRange`
  whose anchor or focus no longer resolves (hidden column, filtered, collapsed or off-page row)
  selects nothing, and the next extension restarts from the active cell; Shift+click extends it; a primary-button mouse or pen
  drag from a data cell selects the cells it crosses (capturing the pointer only once it leaves the
  pressed cell, so plain clicks and double-clicks keep their cell; the click that ends a selecting
  drag is not a cell click and keeps the range, while the next click collapses it; auto-scrolling
  the body
  when held near or past its edge, and still extending to the cell nearest the edge of the
  scrollbar-free viewport, and focus moving to the last cell on release; `pointercancel` or
  lost capture ends it in place, and no drag starts while an editor is open). Touch is left to
  scroll the body: on touch, extend a range with Shift+Arrow, `cellRange` or the API; Ctrl/Cmd+A selects every cell of
  the rendered rows (instead of selecting rows); Escape or an unshifted move collapses it.
  `lr-cell-range-change` (`{ range }`) reports user changes only. Range cells render `aria-selected`
  and the `cell-selected` part, and the grid is `aria-multiselectable="true"` unless rows use single selection. Group and detail rows
  inside the rectangle are skipped. Header Shift+Arrow still reorders columns.
- Clipboard: with `cell-selection` or `editable`, Ctrl/Cmd+C/X on a data cell copies the range (or
  the active cell) as TSV through the asynchronous clipboard (`lr-copy`/`lr-copy-error`), unless
  rows are selected and there is no cell range, in which case Ctrl/Cmd+C keeps copying the selected
  rows; a cut clears the editable cells only after the clipboard write succeeds.
  The write is asynchronous, so code that copies and pastes in the same moment waits for `lr-copy` first;
  an earlier paste can still read the older clipboard. Native copy/cut
  events (a menu, or an engine's own shortcut handling) write `text/plain` TSV and a `text/html`
  table. Engines aim a clipboard command on a focused, non-editable cell at the page body or the grid
  element, so while `editable` or `cell-selection` is on the grid also listens on its document and
  claims a command only while one of its own data cells has focus; a command meant for another grid
  or control is never taken. A string returned by the column formatter is copied as supplied. Otherwise
  finite numbers use ASCII digits and signs without grouping, with a decimal comma in comma-decimal
  locales and a point elsewhere. Dates in date columns use `YYYY-MM-DD`. Number editors also accept
  the copied spreadsheet notation on paste, including exponents. When another select choice already
  uses the comma-decimal spelling as its value or label, a numeric choice copies its original value
  spelling to preserve the choice on paste. Formula-leading text gets one
  leading apostrophe, which paste strips again. A formatter whose text does not parse back (currency,
  relative dates) needs a matching `parseValue`. Paste (Ctrl/Cmd+V, with `editable`) reads `text/plain` TSV,
  else the first `text/html` table (parsed inert, text only), at most 1,000,000 characters and
  100,000 cells; one value fills the whole range, a block pastes from the range's top-left and clips
  at the grid edge (no rows are added). A paste over these limits is refused as a whole, with a
  localized `paste-limit` notice until the next accepted paste. Events inside an open editor stay native.
- The editing row scrolled out of the virtual window keeps its draft (the editor returns with it
  when scrolled back) and focus moves to the `body` viewport; a data, sort, filter or column change
  that removes the editing cell cancels the edit. With `cell-selection` and `selection-mode="single"`
  the grid keeps `aria-multiselectable="false"` for its single row selection.

**Methods:**

- `autoSizeColumn(columnId)` and `autoSizeColumns()` manage measured widths. `sizeColumnsToFit()`
  reserves visible effective zero-flex column widths and selection-control allocation before
  dividing the remaining width proportionally among flexible columns. Fixed widths are preserved;
  min/max clamps still apply, and an all-fixed grid is unchanged. Maximum clamps can leave unused
  space, while incompatible minimum widths can still overflow.
- `collapseAllRows()`, `collapseRow(key)`, `expandAllRows()`, and `expandRow(key)` update expansion
  without emitting the user-only row events.
- `copySelectedRows(options?: DataGridCopyOptions)` copies the loaded selected rows (or all processed
  rows when nothing is selected) as TSV by default and returns the copied row count. A selection held
  entirely on other server pages copies nothing and returns 0. Its options include
  `columnIds`, `includeHeaders`, `format: 'tsv' | 'csv'`, `escapeFormulas`, `delimiter`, and
  `decimal` (as for `getDataAsCsv`). A non-empty delimiter overrides the one selected by `format`. Clipboard settlement is
  asynchronous: `lr-copy` fires only after the owning context's write fulfills (including a
  successful legacy textarea fallback), while rejection emits `lr-copy-error` and
  announces the localized `copyFailed` string. Copy intent alone is never reported as success.
- `exportDataAsCsv(options?: DataGridExportOptions)` downloads formula-safe delimited data (CSV by
  default; a `fileName` without an extension gets `.csv`, and a download that cannot start fires
  `lr-export-error` with `{ format: 'csv', error }` and announces `exportFailed`);
  `getDataAsCsv(options?: DataGridCsvOptions)` returns it without downloading. Options include `delimiter`,
  `decimal`, `includeHeaders`, `columnIds`, `escapeFormulas`, and `fileName`. The Lyra-only `columns` and
  `filename` aliases were **removed in 9.0.0** — rename them to `columnIds` and `fileName` (the
  spellings `wa-data-grid` uses); an unrenamed call silently falls back to every visible column and
  `data.csv`. An empty delimiter uses the default separator. Formula escaping applies to text
  cells and to header labels (or ids) by default; `escapeFormulas: false` turns both off. Finite numbers retain numeric text and are quoted if they include the separator.
  `delimiter: 'auto'` picks `;` when the grid's effective locale writes a decimal comma, else `,`.
  `decimal: '.' | ',' | 'auto'` sets the decimal mark of finite numeric cells (`'auto'`: the
  effective locale's); it defaults to `'auto'` with the auto delimiter, else `'.'`. Numbers are never
  digit-grouped; formatter-supplied text is written as given; a comma decimal under a comma
  delimiter is quoted.
- `focus(options?)` focuses the current roving header/cell stop.
- `getColumnFacets(columnId)` returns `{ uniqueValues: Map, minMax? }`, computed after every other
  filter but before the named column's own filter. Server mode returns an empty map. `minMax`, the
  numeric aggregations and `number-range` filters count only finite numbers and non-blank numeric
  strings: `null`, booleans, empty strings, arrays and other objects are not numbers (so an open
  `[min, null]` range restored from `getState()` stays open).
- `getColumnPin(columnId)`, `pinColumn(columnId, side: 'left' | 'right' | 'start' | 'end' | false)`, and
  `toggleColumn(columnId, visible)` read or change column state without emitting the corresponding
  user-only events. `left`/`start` mean logical inline-start and `right`/`end` mean logical
  inline-end, so both pairs mirror under RTL; pass `false` to unpin.
- `getProcessedRows()` returns a frozen readonly snapshot of matching sorted rows before paging;
  `getVisibleRows()` returns a frozen readonly snapshot of the current effective page.
- `getState()`, `setState(state)`, `resetState()`, and `resetColumns()` serialize or restore view
  state. `getState()` is detached, frozen, and JSON-safe (Set filter values become arrays).
  Its `formatVersion` counts changes of the state format: 2 now, absent in a state saved by version 38 or
  earlier, where `page` counts from 0. `setState()` ignores it and converts nothing. The search text is
  `query`; `search` is a deprecated copy that `setState()` still accepts, and `query` wins. Unknown
  column ids are ignored. `setState()` ignores a field of the wrong shape (a non-array key list keeps
  the current selection or expansion) and reads `widths`/`visibility`/`pinning` only as own
  enumerable data properties named by known column ids. `resetState()` intentionally preserves
  selection, page, and page size.
- `handleColumnsChange()`, `handlePageChange()`, and `handleSearchTermChange()` are public handler
  seams used by the built-in controls.
- `reload()` forces the current server request.
- `scrollToIndex(index, options?: DataGridScrollOptions)` addresses a row of `getVisibleRows()` (the
  current page when `paginate` is set, otherwise every processed row), maps it through
  group/tree/detail display rows, and scrolls with `align: 'start' | 'center' | 'end'`. A row hidden
  in a collapsed branch is a no-op.

**Server mode:** `dataSource` receives `{ sort, filters, query, page, pageSize, offset, signal }`
(`search` is a deprecated copy of `query`). A new
query immediately aborts and supersedes the previous request, including while its replacement
waits for `filterDebounce`. Obsolete results and errors cannot update the grid even when a loader
ignores the signal. A rejected current request keeps prior rows and emits `lr-data-error`.
Request listeners can disconnect the grid, replace its source or query, or call `reload()`;
the superseded invocation stops before emitting further notifications or starting its loader.
Filter/search requests use `filterDebounce`; sorting and paging load immediately. A listener-driven
request still waiting for its debounce when the grid is moved or reattached is re-emitted on
reconnect.
For event-driven loading, set `server`, listen to the mirrored `request` event, and assign `data`,
`total`, and `loading` yourself. The redundant Lyra-only `lr-data-request` event was removed in
9.0.0; rename that listener to `request`. Each dispatch carries a fresh frozen detail that cannot
mutate the component or loader request.

**Keyboard:** headers/cells share one roving stop; scrollable `body` is focusable for panning.
Arrows traverse cells. At a row's first cell, ArrowRight expands a collapsed tree/detail/group row;
ArrowLeft collapses an expanded row or group, or focuses the parent row or group of a collapsed
nested tree row, grouped row or nested group. Otherwise they navigate. A `group-by` grid is a
`treegrid` whose group rows and grouped data rows carry `aria-level`. Row/group selection controls and group expand buttons are not Tab stops: Space on a row
cell toggles selection, and on group rows only in `multiple` mode. Header select-all, filter,
column-menu, and resize controls remain Tab stops. Selection controls are named by localized
"Select" plus the first visible cell; selection sets `aria-multiselectable`. Alt+Arrow/Cmd+Arrow
stay browser history. Separator ArrowLeft/ArrowRight resizes 10px (Shift: 50px); Home/End set min/
authored max; Enter fits the column to its content (as double-click does). Home/End reach a row's first/last cell; Ctrl+Home/End reach grid ends; PageUp/Down page; Enter
sorts/activates; Space selects (on a row that cannot be selected it stays the page's); Shift+Arrow
reorders headers, and focus stays on the moved header; Ctrl+A selects the current page; Ctrl+C
copies the selected rows (with no row selected, or with a live text selection, the native copy
runs); Ctrl+A/C with Shift or Alt are left to the page; Shift+F10 requests a cell context menu.
Inline arrows swap under RTL; formatter descendants that are interactive, including controls inside
their open shadow roots, keep their own keys, while a non-interactive `tabindex="-1"` descendant
does not block navigation. When the focused column or row disappears, focus moves to the nearest
surviving cell instead of the page. Events from a grid nested in a formatter or `rowDetail` belong to
that inner grid only.

**Events:** `lr-request` followed by `request` for a server-data request (each carries sort,
filters, query, its deprecated copy `search`, page, page size, offset, and an abort signal); `lr-cell-click` and cancelable `lr-cell-contextmenu` (canonical `rowKey`/
`columnId` plus row, column, value, and display index; vetoing the latter suppresses the native menu);
`lr-column-move`, `lr-column-pin`, `lr-column-visibility-change`; `lr-column-resize`
(`detail: { columnId, columnKey, width, finished }`; `columnKey` mirrors the table's name for the
same id; `finished` marks commit); cancelable `lr-column-resize-request`
(`{ columnId, columnKey, width }`)
proposes committed keyboard/drag-end widths; veto
keeps the previous width and discards preview. Only a primary-button drag resizes; a press or
double-click without movement emits neither event. `pointerup` commits; cancel/lost capture restores the
exact pre-gesture width, emits it with `finished: false` after live movement, never canceled
`finished: true`. `lr-data-error`, `lr-filter-change`, `lr-page-change`;
`lr-search-change` (`{ query }` plus deprecated `searchTerm` after user edits/clears `with-search`, not programmatic
writes); `lr-row-collapse`, `lr-row-expand`, `lr-group-collapse`, and `lr-group-expand` (`{ key, columnId, value, rows }` group snapshots); `lr-row-select` (canonical
`{ selectedRowKeys, selectedRows }`, plus `selectedKeys`);
row expand/collapse details use `rowKey` plus its deprecated copy `key`. Cancelable
`lr-sort-request` (readonly `{ phase: 'request', sort, sortKey, sortDir }`) precedes `lr-sort-change` (`{ phase: 'commit', sort, sortKey, sortDir }`); veto leaves sort unchanged
and suppresses `lr-sort-change`.
Cancelable `lr-row-select-request` proposes frozen `{ selectedRowKeys }` before `lr-row-select`; veto
keeps the selection and suppresses `lr-row-select`. Cancelable `lr-row-expand-request` proposes
`{ row, rowKey, expanded }` (plus the deprecated `key`) before `lr-row-expand` or `lr-row-collapse`; veto leaves the row
unchanged. Each user selection, sort or row expansion emits exactly one request and, when accepted,
one commit event; a user group expansion is not cancelable and emits only `lr-group-expand` or
`lr-group-collapse`.
`lr-before-page-change` proposes one-based `{ page, pageSize, offset }` for page navigation and page-size changes; `offset` is `(page - 1) * pageSize`, and `lr-page-change` and each `dataSource` request carry the same `offset`. An accepted pager activation also emits `lr-activate` with one-based `{ value }`, including activation of the current page.
`lr-cell-edit-request` (cancelable `{ source, changes }`), `lr-cell-edit` (`{ source, changes, data }`),
`lr-cell-edit-invalid` (`{ source, rejected }`) and `lr-cell-range-change` (`{ range }`) carry the
editing and cell-range contract described under **Editing, cell ranges and clipboard**.
`lr-copy` (`{ ok: true, text }` on fulfillment); `lr-copy-error` (`{ ok: false, text, reason, error }` on failure); `lr-export-error` (`{ format: 'csv', error }`) when `exportDataAsCsv()` cannot start its download; `lr-editing-error` (`detail: null`) when
the on-demand editing module cannot load. `lr-retry-request` (`detail: null`, cancelable) means the built-in retry
button was activated while `error` is set; its default clears `error`, and veto leaves it set.
All library events bubble and are composed. Cancelable events include `lr-before-page-change`, `lr-row-select-request`, `lr-row-expand-request`, `lr-cell-contextmenu`,
`lr-column-resize-request`, `lr-sort-request`, `lr-cell-edit-request`, and `lr-retry-request`. Details and owned collections
are frozen. Toolbar-search and column-filter inputs re-emit `focus`/`blur` once from the host as
bubbling, composed native `FocusEvent`s, preserving `relatedTarget`.

**Row context menus with `lr-context-menu`.** Wrap the grid in an `lr-context-menu` region and
leave `lr-cell-contextmenu` **un-prevented**: preventing it suppresses the native menu, and the
context menu ignores a native event that is already prevented (the opposite polarity from its own
`lr-show`, where preventing *allows* the platform menu). For a right-click and for Shift+F10 the
grid's `lr-cell-contextmenu` arrives **before** the context menu's `lr-show`, so store its `rowKey`
and read it in `lr-show`. For the ContextMenu key the grid only emits `lr-cell-contextmenu` from the
platform's follow-up `contextmenu`, which arrives **after** `lr-show` and not on every operating
system, so rows computed from it would be stale: update the rows again in `lr-cell-contextmenu`
when the menu is already open (rows changed while open are repaired by the menu), or fall back to
`selectedRowKeys`.

**Slots:** `empty`, `loading`, `no-results`, `error` (replaces the built-in failed-load state,
including its retry button, while `error` is set).

Grid search and column-filter inputs forward `spellcheck`, `autocapitalize`, and `autocorrect` (`autocorrect: boolean = true`, attribute `on` or `off`; unset by default, which leaves it to the browser and reads as `true`; the string property `autoCorrect` is deprecated). The default text search matches without case or accents and announces the filtered count. Selection and expansion inputs inspect at most 100,000 key entries per assignment.
The composed pager inherits the `--lr-pagination-*` tokens, including `--lr-pagination-current-bg`, `--lr-pagination-hover-bg` and `--lr-pagination-active-bg`. The grid exports its page field as `page-input`.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`body`, `cell`, `cell-selected`, `cell-editing` and `cell-invalid` (added to a data
cell's part list for the range, an open editor and an invalid draft), `cell-editor` (the native
`input`/`select`), `cell-editor-error`, `column-menu`, `column-menu-button`, `columns-menu`, `data-grid`,
`drag-ghost`, `ellipsis`, `empty`, `error-row` (the single full-width row that replaces the body
content while `error` is set), `error-cell`, `error` (the built-in `<lr-empty>` host), `error-base`,
`error-icon`, `error-heading`, `error-description`, `error-actions` (all four exported from the
built-in error `<lr-empty>`'s own parts), `retry-button` (the built-in retry control), `expand-button`
(the tree/detail/group disclosure, named `Toggle row {row}` in both states; the expanded state is
reported once, on the owning row in a tree grid and otherwise on the button),
`filter-button`, `filter-panel`,
`filter-panel-clear` (clears the active column filter editor, replacing the native search-cancel
glyph the component resets; rendered only while it has a value), `first-button`,
`first-icon`, `footer`, `footer-cell`, `footer-row`, `group-count`, `group-row`, `group-value`,
`header`, `header-cell`, `last-button`, `last-icon`, `live-region`, `loading-overlay`,
`next-button`, `next-icon`, `no-results`, `page`, `page-current`, `page-input`, `page-size`,
`page-summary`, `pager`,
`pager-button`, `pin-indicator`, `previous-button`, `previous-icon`,
`resize-handle`, `row`, `row-detail`, `search`, `search-wrapper` (the row wrapper around `search`
and `search-clear`), `search-clear` (clears the global row-search input, replacing the native
search-cancel glyph the component resets; rendered only while it has a value),
`select-all-checkbox`, `sort-indicator`,
`sort-number`, `table`, `toolbar`, `row-limit`, `tree-limit`, `paste-limit`.

The numbered pager marks the applied page with `page-current`, `aria-current="page"`, and a
solid brand fill that remains visible when focus moves elsewhere. Activating a numbered button
keeps focus with that page. If an endpoint action disables its focused button, focus moves to an
available pager control.

Each per-column disclosure opens an honestly named native-control `group`, not a false ARIA menu:
its buttons have localized pin-to-start, pin-to-end, and unpin names; its visibility toggle has one
native checkbox semantic owner; and, while it is open, `aria-controls` links trigger and group (the
column-filter trigger likewise names its open panel). The per-column group, column-filter panel, and
all-columns visibility menu (the composed `lr-dropdown` of `columns-menu`) are mutually exclusive and use the shared
topmost overlay router, so Escape closes only the active disclosure and returns focus to its own
trigger. A disclosure whose column is hidden or removed, whose filter is turned off, or whose
`with-column-menu` is cleared closes for good (showing the column again does not reopen it), and
focus inside it moves to the roving header cell. An open panel or an active resize keeps its column
mounted while a wide grid scrolls it out of view. The `columns-menu` dropdown uses
`positioning-strategy="fixed"`, so the grid frame never clips it. Clicks on non-button space inside
an open filter panel or column menu do not sort the column, and a drag that starts in a filter
input, menu or resize handle does not reorder columns. Clearing a filter returns focus to its input
only when focus has not moved elsewhere, and the search, filter and editor inputs' native `input`
events stay inside the grid (listen for `lr-search-change` and `lr-filter-change`). Resize separators are focusable and expose finite `aria-valuemin`, `aria-valuemax`, and
`aria-valuenow`; inverted bounds collapse to the minimum. Revoking resize/reorder capability during
a gesture rolls it back, and column drops require the current grid's owned drag token plus current
source/target capability.

The `first-icon`, `previous-icon`, `next-icon`, and `last-icon` parts contain RTL-mirroring
SVG chevrons, with two overlapping chevrons at each endpoint to match `lr-pagination`. Style
the buttons through `first-button`, `previous-button`, `next-button`, `last-button`, or the shared
`pager-button`.

`[part="live-region"]` is a visually hidden, `aria-hidden` mirror of the last polite announcement
for styling and inspection. Check delivery on the shared light-DOM region in `<body>`, marked
`data-lr-live-region="polite"`. Shadow-root live regions are unreliable in JAWS with Firefox.

Declarative `loading` is silent on mount. Each later `false` → `true` transition appends the
localized loading text to that shared polite sink, including repeated loading cycles. The visible
`loading-overlay` is ordinary non-live content, and the grid exposes the state with `aria-busy`.

**Themeable custom properties:** `--lr-data-grid-cell-range-bg` (range fill, layered over row state
and pinned cells; defaults to the accent's pressed tint), `--lr-data-grid-cell-invalid-color`
(default `var(--lr-color-danger)`), `--accent-color`, `--background-color`, `--border-color`,
`--border-radius`, `--border-width`, `--cell-padding`, `--focus-ring`, `--header-background`,
`--header-row-height`, `--header-text-color`, `--indent-size`, `--max-height`, `--row-height`,
`--row-hover-background`, `--selected-background`, `--stripe-background`, `--text-color`, and
`--transition-duration`. Defaults resolve through Lyra design tokens. The optional
`--lr-theme-table-row-height` supplies a minimum alongside the grid's existing size-specific
baseline. Density scales that baseline and minimum together; it never makes every size share one
fixed row height. `--row-height` and `--header-row-height` remain explicit component overrides,
subject to a 24px minimum and the active density's target floor. Virtual-row estimates read the
same resolved height as the CSS, and measured content may make individual rows taller.
`--lr-theme-border-radius-container` changes the outer frame while control corners keep their own
radius; `--border-radius` continues to override both. Set `--max-height: none` to
render every row instead of a virtual window. `--border-color` (default `var(--lr-color-border)`)
paints the control boundaries (search, buttons, page size) and, unless the separate grid-line hook
is set, the grid lines too. `--lr-data-grid-line-color` (default
`var(--border-color, var(--lr-color-border-subtle))`) paints only the decorative grid lines: the
outer edge, header, row, cell and footer separators, and the toolbar and pager rules. It defaults to
the subtle tier, so a theme such as the shadcn preset softens the grid while the controls keep a
3:1 boundary. Three grid-specific hooks reach formatter and row
detail content inside the shadow root: `--lr-data-grid-cell-color` (default `inherit`) controls
body-cell text, `--lr-data-grid-cell-link-color` (default `var(--lr-color-brand)`) controls nested
anchors, and `--lr-data-grid-cell-link-hover-color` (default
`var(--lr-data-grid-cell-link-color, var(--lr-color-brand))`) controls those anchors on hover,
focus-visible, and active interaction. Set the link color to `revert` to restore the user-agent
default. Six independent interaction-background hooks preserve those state boundaries:
`--lr-data-grid-control-hover-bg` and `--lr-data-grid-control-active-bg` theme
search, toolbar and resize controls; `--lr-data-grid-page-size-active-bg` themes
the page-size selector when pressed; `--lr-data-grid-row-active-bg` themes pressed data
rows; and `--lr-data-grid-sortable-header-hover-bg` and
`--lr-data-grid-sortable-header-active-bg` theme sortable header states. They default to
live `color-mix()` values of the effective grid accent and transparent, using the corresponding
`--lr-color-mix-hover` or `--lr-color-mix-active` token, so an accent override remains coherent while each surface can still be
overridden independently.

```html
<lr-data-grid
  label="Engineering roster"
  row-key="id"
  selectable
  with-search
  paginate
  page-size="20"
></lr-data-grid>
<script type="module">
  const grid = document.querySelector("lr-data-grid");
  grid.columns = [
    { field: "name", label: "Name", filterable: true },
    { field: "score", label: "Score", align: "end" },
  ];
  grid.data = [{ id: 1, name: "Ada", score: 97 }];
</script>
```

**Known gotchas:** selection and expansion are only stable across sort/filter/server page changes
when `rowKey` names a unique string/number field. CSV/copy uses a formatter only when it returns a
string; templates and Nodes fall back to the raw value. A `formatter` or `aggregatedFormatter` that
throws renders the raw value as text (and CSV/copy uses the raw value) instead of breaking the grid;
a throwing `footer(rows)`, `cellTitle`, `rowClass` or `rowDetail` likewise renders nothing for that
footer cell, title, class or detail panel.
Server export/copy includes currently loaded rows because the browser does not possess unloaded
pages.

Its inner text inputs honour `--lr-form-control-touch-font-size-min` under touch density.

---
