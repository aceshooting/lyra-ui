<!-- GENERATED from llms/data/lr-table.md -->

# `lr-table`

- **Import** `import '@aceshooting/lyra-ui/components/lr-table.js';` (stable alias, registers tag)
- **Class** `LyraTable`, unregistered from `@aceshooting/lyra-ui/components/data/table/table.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `autoCorrect` since `unreleased`; use property `autocorrect`; removal not before `41.0.0` — The native autocorrect property is a boolean.
- **Deprecated property** `filterText` / `filter-text` since `unreleased`; use property `query`; removal not before `41.0.0` — Searchable data components share the query property for the active filter string.
- **Deprecated property** `groupHeaders` / `group-headers` since `unreleased`; use property `without-group-headers`; removal not before `41.0.0` — A boolean that defaults to true cannot be switched off by leaving its attribute out.
- **Optional peers** none
- **Themeable via** 67 parts, 99 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-table-max-height`, `--lr-theme-scrollbar-color`, `--lr-theme-scrollbar-gutter`, `--lr-theme-scrollbar-width`; `filter-label`: `--lr-table-filter-gap`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-table`

`--lr-table-header-cell-padding` controls header spacing and follows `--lr-table-cell-padding`
when unset. `--lr-table-header-white-space` accepts CSS white-space values. The default is
`nowrap` in the standard table and `normal` in stacked layout. Neither changes body or footer cells.

Sort/select-aware table with a bounded 100-row default page, filtering, pagination, and loading
states. Sort requests are cancelable; accepted client requests update `sortKey`/`sortDir` and order
rows, while server mode leaves that state controlled. `columns[].heatValue` opts into a shared heat
scale; `rowTotal`/`grandTotal` position caller-computed totals in a trailing column.

Numeric `lr-table` editors accept column options `editMin`, `editMax` and `editStep` (including `'any'`). Return a message from `editInvalid(row)` to mark the editor invalid (danger border) and associate the visible message, painted in the danger tone, with that field. Numeric editors display and accept the effective locale’s digits and decimal separator, and emit numeric values; a value that overflows to an infinity is refused like a malformed one, and the editor stays open. A localized persistent (`'always'`) numeric editor keeps a draft in progress across unrelated `rows` updates, commits once per Enter, and keeps its own request, validity and settle events inside the table.

The default entry registers `lr-pagination`, `lr-skeleton`, `lr-empty`, and `lr-spinner` lazily the first time the table pages, renders skeleton rows, enters an empty/error state, or shows the loading spinner.

Locale changes recollate and filter the view without activating a row. Header and body have
separate roving tab stops. After a controlled update, each restores its focused key or uses
the nearest surviving index. Nested editors retain their own focus behavior. Moving focus
outside the table takes precedence. A header or row hidden with CSS gets no tab stop, but one hidden
by CSS alone after the table was drawn keeps its stop until the table updates again.

**TypeScript:** In `LyraTable<T, K extends string | number = string | number>`, `K` types
the `rowKey` return, selected and expanded key sets, and event-detail keys.
For example, `LyraTable<Row, number>` exposes a numeric `event.detail.rowKey`. Set `rowKey` whenever
`K` is narrower than `number`: without it the keys are row indices, which are numbers.

**Properties:**

- `columns: readonly TableColumn<T>[] = []` (attribute: false; clone-owned frozen collection,
  bounded to the first 10,000 source positions; blank keys and later duplicates are omitted first-wins
  before header, cell, sort, focus, and event paths; reassign to update) — `{ key, label, ariaLabel?,
headerCell?, width?, minWidth?, maxWidth?,
resizable?, sortable?, rowHeader?: boolean, wrap?: 'wrap'|'nowrap', truncate?: boolean, sortValue?, defaultSortDir?: 'asc'|'desc', align?: 'start'|'end',
priority?: 'medium'|'low',
sticky?: 'start'|'end', editTrigger?: 'double-click'|'always', editValue?, editLabel?: (row) => string,
editType?: 'text'|'number'|'select',
editOptions?: { value: string; label: string }[], reserveEditWidth?: boolean, footer?, cellStyle?, cellPart?, heatValue?, barValue?,
href?: (row) => string | undefined, target?: string, rel?: string,
cell: (row) => unknown }` — `cell` is required for every `editTrigger` except `'always'`, whose
  persistent editor renders unconditionally so the table's render path never falls back to it.
  **`cell()` renders in the table's shadow root.** Inherited and custom properties
  cross that boundary; outer class rules do not. Use the table's
  `.lr-visually-hidden` class for screen-reader-only text, for example
  ``cell: () => html`<span aria-hidden="true">Acct.</span><span class="lr-visually-hidden">Account</span>``.
  Style cell content from outside with `::part()` instead —
  `cellPart(row) => string | undefined` wraps that column's resting content in a `display: block`
  `[part~='cell-content']` element that also carries every whitespace-separated name returned
  (non-string results are ignored; no wrapper renders when `cellPart` is omitted, and none inside
  an open inline editor), and a `part` attribute written inside a `cell()` template is equally a
  part of the table. Prefix those names (`cell-…`) so they never collide with the table's own parts.
  **Row action buttons:** render them as `<div part="cell-actions">…</div>` in `cell()`. The table
  docks them to the inline end in one row without wrapping; `--lr-table-cell-actions-gap` sets the
  gap. While the cell shows an inline confirmation, write `part="cell-actions cell-actions-confirm"`:
  the content wraps within `--lr-table-cell-actions-confirm-max-inline-size` (default 20rem), so a
  sticky column does not grow. Stacked rows always wrap. When the row of a focused button is removed,
  also by a reload with `loading`, focus goes to the same button of the next row, else of the row
  before, else to a row, the empty state or the table. Focus that the reader moves meanwhile stays.
  **Reserved part names:** names under Parts belong to the table. Reusing one still applies
  its `::part()` rules and warns once per colliding name in development. For text wrapping,
  clamping or overflow, use `cellPart` and `::part()` to style only the value. `cellStyle` styles
  the whole `<td>`, including its stacked `cell-label` caption:

  ```ts
  columns = [{ key: 'name', label: 'Name',
    cellPart: (row) => (row.archived ? 'cell-archived' : undefined),
    cell: (row) => html`${row.name}<span part="cell-secondary">${row.owner}</span>` }];
  // in the owner's stylesheet
  // lr-table::part(cell-archived) { opacity: 0.7; }
  // lr-table::part(cell-secondary) { display: block; color: var(--lr-color-text-quiet); }
  ```
  —
  `href(row) => string | undefined` makes that column's resting content a real link: a safe URL
  wraps it in `<a part="cell-link">`, so middle-click, open-in-new-tab, the link
  context menu and the link announcement work. Unsafe schemes, a non-string or empty result and a throwing callback render the plain
  content. `target` is forwarded and always adds `noopener noreferrer`; `rel` tokens merge with that
  guard and `opener` is dropped. Activating the link (click or Enter) navigates natively and does
  not emit `lr-row-activate`; clicks elsewhere in the row still do. The link takes the existing
  `--lr-table-cell-link-color`/`--lr-table-cell-link-hover-color` paint. For client-side routing,
  intercept only a plain primary click:

  ```ts
  table.addEventListener('click', (event) => {
    const link = event.composedPath().find((node) => node instanceof HTMLAnchorElement && node.part.contains('cell-link'));
    if (!(link instanceof HTMLAnchorElement) || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    router.navigate(link.href);
  });
  ```
  —
  `ariaLabel` overrides that column header's accessible name (applied as the `<th>`'s `aria-label`
  whenever set) — e.g. an icon-only `headerCell` with no plain-text `label` to fall back on; when
  `label` is blank and `ariaLabel` is also omitted, the header's accessible
  name falls back to `key` while the visible header itself stays blank, matching a deliberate
  icon-only column —
  `sortValue(row) => string | number | null | undefined` supplies the comparable value backing
  client-mode sorting for that column: a finite number sorts numerically, a string sorts through an
  `Intl.Collator` built from the component's effective locale with `numeric: true` (so `item2`
  precedes `item10`), and `null`/`undefined`/non-finite sorts **last in both directions** so
  flipping `sortDir` never floats a block of blanks to the top. Omit it and the column sorts by its
  stringified `cell()` output instead — meaningful only when `cell()` returns a string or number, so
  define `sortValue` whenever `cell()` returns a template or element. Ignored under
  `sortMode="server"` and on a column that is not `sortable`;
  `defaultSortDir` sets this column's own initial sort direction the first time header activation
  makes it the active `sortKey`, taking precedence over the element-level `defaultSortDir` (see
  below), which remains the fallback when this is omitted — useful for giving one column in an
  otherwise-ascending table (e.g. a "last updated" column) the opposite starting direction.
  Re-activating a column that is already `sortKey` still only toggles between `'asc'` and `'desc'`,
  exactly as the element-level `defaultSortDir` already does;
  `priority` hides a column when its `[part='base']` content overflows: `'low'` hides first,
  then `'medium'` if overflow remains. It uses the `ResizeObserver` check from
  `scroll-mode="auto"`, adapts to actual overflow rather than a fixed token threshold, and can be
  reversed with `[part='reveal-columns-button']`. Nothing is priority-hidden while the table is
  stacked, and replacing `columns` re-measures rather than reusing the old columns' widths; `sticky` pins headers/cells to the logical start
  or end while scrolling. Sticky columns stack in logical order using
  `--lr-table-sticky-offset` rather than overlap. Open overlays in a sticky cell stay on top. A sticky body cell's
  background always matches its own row's effective fill — striped, selected, hovered, or pressed —
  rather than painting a flat opaque surface over that state; a sticky header cell is unaffected
  (headers are never striped/selected) and keeps its plain surface fill, see
  `--lr-table-row-selected-bg`, `--lr-table-row-stripe-bg`, `--lr-table-row-hover-bg`,
  `--lr-table-row-activation-bg`, and `--lr-table-row-active-bg` below; `footer` renders a
  sticky-bottom footer cell for that column, computed from every currently-rendered row (post-sort,
  pre-pagination) — e.g. a column total — omit it for a column with no footer value, and a
  `[part='foot']` (`<tfoot>`) only renders at all when at least one column defines `footer` (a
  `sticky` column's footer and subtotal cells stay pinned with its header);
  `barValue(row) => number | null | undefined` adds a decorative `aria-hidden` inline data bar after the
  cell content, sized by the value's share of that column's own maximum across the matching rows (zero or
  negative draws an empty track; `null`/`undefined` draws no bar). The formatted text stays the cell's
  accessible value, sorting is unchanged, `align: 'end'` and RTL mirror it, and it composes with
  `heatValue`. Parts `bar-cell`, `bar-value`, `bar`, `bar-fill`; tokens `--lr-table-bar-color`,
  `--lr-table-bar-track-color`, `--lr-table-bar-thickness`, `--lr-table-bar-radius`,
  `--lr-table-bar-min-inline-size`; visible under forced colors;
  `heatValue(row) => number | null | undefined` opts a column into heat-tint mode: its presence on
  any column is the opt-in signal (no separate boolean), a `null`/`undefined` return excludes that
  cell from both the domain and the tint ("no data", not "zero"), and every `heatValue`-defining
  column shares one normalized `color-mix()` background scale (see `heatTintScale` below) painted
  via the retheme-able `--lr-table-heat-tint-lo`/`-hi` custom properties, matching `lr-heatmap`'s
  own ramp-token convention; `cellStyle` is applied directly to the generated `<td>` via `styleMap` — e.g. a computed heat-tint
  background a `cell()`-returned inner element can't paint into the cell's own padding — omit it for
  no per-cell style override (the default, unchanged output);
  `editTrigger: 'double-click'` opens a native editor on that cell's double-click, `F2`, or `Enter`
  (one cell at a time), while `'always'` renders a persistent editor in every body cell from first paint, for a
  settings/rate-style column meant to be typed straight into — while `editValue` supplies the editor
  value and `editType` selects `'text'`, `'number'`, or `'select'` (a native `<select>` populated
  from `editOptions: { value: string; label: string }[]`, one `<option>` per entry in order; a
  `'select'` column with no `editOptions` renders an empty, valueless `<select>` instead of
  throwing); `editLabel(row) => string`, read once per row exactly like `editValue`/`cellTitle`,
  overrides that editor's accessible name — omit it and each editor takes the localized
  `tableEditCellInRow` name (`Edit {column}, row {row}`) instead, or `tableEditCell` while only one
  row renders (see the accessibility note under `editTrigger` below)
  `rowHeader: true` renders that column's body cells as `<th scope="row" role="rowheader">` instead
  of `<td role="gridcell">`, so screen readers announce the cell as the row's name while moving
  across its other cells — usually the identifying column. The cell keeps `part="cell"`, gains
  `[data-row-header]`, and looks like its row (`--lr-table-row-header-font-weight`, default
  `inherit`, sets its weight); header clicks, sorting and header keyboard navigation never treat it
  as a column header;
  `wrap: 'wrap' | 'nowrap'` sets line wrapping for that column's body and footer cells (the header
  keeps its single line): `'nowrap'` keeps each value on one line and widens the column instead
  (ids, dates, amounts); `'wrap'` wraps and also breaks an unbroken token (a URL, a hash) inside a
  narrow or fixed-width column. Omitted, values wrap at spaces exactly as before. While stacked, a
  `'nowrap'` column wraps, since a card cannot scroll sideways. The cell carries `[data-wrap]`;
  unknown values are ignored;
  `truncate: true` enables single-line ellipsis truncation on resting body cells (`[data-truncate]`),
  honouring `--lr-table-cell-overflow` (default `hidden` when truncated, `visible` otherwise) and
  `--lr-table-cell-text-overflow` (default `ellipsis` when truncated, `clip` otherwise);
  `cellTitle(row) => string | undefined` is the `title` analogue of `cellStyle`, applied directly to
  the generated `<td>` — e.g. the untruncated text behind an ellipsized cell, or a formatted
  timestamp behind a relative one;
  `resizable` adds a focusable separator `[part='resize-handle']` and emits `lr-column-resize` with
  `{ columnKey, columnId, width, finished }` (`finished: false` for live pointer previews and
  `finished: true` for committed pointer/keyboard widths). Drag it, or use logical ArrowLeft/ArrowRight for 10px steps (mirrored
  under RTL), Shift+Arrow for 50px steps, Home for the minimum, End for an explicit pixel
  `maxWidth`; explicit pixel `minWidth`/`maxWidth` values (a single `px` length, any letter case)
  bound both input paths, and any other value falls back to the themed minimum. Only a primary
  button press starts a drag. The separator
  exposes its current/minimum/bounded-maximum pixel width through ARIA value attributes, its current
  value always clamped into that range. Only the
  _commit_ is vetoable — see `lr-column-resize-request` (`{ columnKey, columnId, width }`) under Events. A canceled or vetoed drag
  restores the separator's value with the width. Stacked tables hide the handle, since column
  widths do not apply to stacked cards.
- **`cellStyle` beats `heatValue`, always.** `styleMap` applies element-level declarations via CSSOM
  `style.setProperty()` on the client, and element-level styles outrank any stylesheet rule in the
  cascade regardless of specificity, while the heat tint is painted by a shadow-stylesheet rule. So
  a `cellStyle` returning `background`/`backgroundColor` on a column that also defines `heatValue`
  silently and completely erases that column's tint — no warning, and the cell still contributes to
  the shared domain, so the _other_ tinted columns' scale shifts around a cell that shows no tint at
  all. Define both on one column only when that override is the intent; to tint _and_ style, return
  only non-background declarations (`color`, `fontWeight`, `textAlign`, …) from `cellStyle`.
  A `cellStyle` that throws, returns a non-object or a record whose keys cannot be read styles that
  cell with nothing; camelCase vendor names (`webkitTextStroke`) gain their leading dash.
- `columns[].editTrigger: 'double-click' | 'always'` — `'double-click'` opens one transient editor:
  Enter commits/closes, Escape cancels/closes, and native `change` commits (including blur after
  a text edit). Closing returns focus to the cell only while the editor still held it, so a
  blur commit or an `lr-cell-edit` listener's own focus move keeps its destination. `'always'` renders
  persistent editors in every body cell of that column.
  - **Keyboard entry (`'double-click'`).** Resting editable cells carry `tabindex="-1"` and
    `[data-editable]`. From the focused row, ArrowRight enters the first editable cell and advances;
    ArrowLeft moves back, returning to the row from the first cell (directions reverse under RTL).
    These arrow-reachable cells add no page Tab stops. Without an `editTrigger` column, no editable
    cell `tabindex`/`[data-editable]` is rendered. `F2`/`Enter` on the cell or
    `editCell(rowKey, columnKey)` opens its editor; Enter on the row still activates the row.
    Commit/cancel restores focus to the opening cell.
  - **Focus (`'always'`).** Editors have no explicit `tabindex`: like row-expand toggles, they are
    ordinary Tab stops outside header/row/cell roving focus. Tab walks down the column; arrows
    navigate from the row stop but move the caret inside fields. Non-editable columns are unchanged.
  - **Value binding.** Text/number editors of both modes bind the `value` content attribute, not
    `.value`, preserving native dirty-value semantics: new `rows` values update untouched editors
    but cannot replace a typed draft. A double-click editor closes when its row is removed, or when a loading or error state replaces the rows. Selects have no equivalent protection;
    refreshed rows re-apply their selection even over an uncommitted choice. `lr-cell-edit` is
    the only mutation channel; the table never mutates `row`.
  - **Keys (`'always'`).** Enter emits `lr-cell-edit` and keeps field focus. `change` commits in
    both modes. Escape neither changes the persistent editor nor cancels
    the event, so ancestor dialogs/popovers can handle it.
  - **Re-sorts/pages.** Keyed rows move the existing input with its draft; focus is restored to the
    same logical cell after sorting. If filtering/pagination removes that row from the page, focus
    is lost rather than moved to an unrelated replacement row.
  - **Live input, validity and reset.** Inline editors emit non-cancelable `lr-cell-input` with
    `{ row, columnKey, rawValue, value, valid, badInput, rangeUnderflow, rangeOverflow, stepMismatch }`
    on live input and on rejected constrained numeric commits (including non-finite overflow). Read
    `hasInvalidEditors` or call `checkEditorValidity()` to inspect mounted editors, and call
    `resetEditors()` or `resetCellEditor(rowKey, columnKey)` to resync dirty `editTrigger: 'always'`
    editors back to their model values.
  - **Accessible names.** `editLabel(row)` overrides the default localized `tableEditCellInRow`
    (`Edit {column}, row {row}`), whose `{row}` is the `rowKey` value or else the row's 1-based
    rendered position; a single rendered row keeps `tableEditCell` (`Edit {column}`). Define
    `editLabel` when a row has a more meaningful name than its key or position.
- `hasHiddenPriorityColumns: boolean = false` (attribute `has-hidden-priority-columns`, reflected) —
  computed/read-only and true only while a priority column is actually hidden. It becomes false
  when `priorityColumnsVisible` reveals the columns. Measured via a `ResizeObserver` on
  `[part='base']` plus a post-render DOM check, so it settles one render cycle after a `columns`/
  `rows`/width change lands — poll for the settled value (e.g. `await el.updateComplete;` twice, or
  `waitUntil()`) rather than assuming a single `updateComplete` covers it. Setting it directly has no
  lasting effect; it is recomputed on the next render or resize. The toggle remains available while
  a narrow table is revealed, even though this property truthfully reports false
- `rows: readonly T[] = []` (attribute: false; clone-owned frozen collection bounded to the first
  `maxRows` rows, 10,000 by default; reassign a new array to update — rebinding the array `rows`, `columns`,
  `selectedRowKeys` or `expandedRowKeys` last received is a no-op). Records are retained
  here; one canonical `rowKey` projection omits blank and later-duplicate identities first-wins
  before filtering, counts, pagination, focus, actions, and events
- `maxRows: number = 10000` (attribute `max-rows`) — row and controlled-key admission limit,
  normalized to 1–100,000; non-finite values use the default. Configure it before assigning `rows`.
  After changing it, assign a new row collection to deterministically supply rows excluded by the
  previous cap. A cap change can also reread the original collection while the caller retains it;
  recovery does not depend on keeping that source alive. Column inspection remains bounded to
  10,000 source positions. Pagination still renders 100 rows by default and at most 500 per page.
  Lowering the cap also trims retained selected and expanded key sets without emitting selection
  or expansion events. Reassign controlled key collections after raising it to restore excluded keys.
  At the key cap, existing keys retain priority over a newly toggled key; selection and expansion
  events report the actual retained state.
- `stackLayout: 'lines'|'wrap' = 'lines'` (reflected as `stack-layout`) controls stacked cell flow.
  In `wrap`, cells share lines in column order. Set `stackSpan: 'full'` for a whole line.
  `'inline'` is the default. Set `stackLabel: false` to hide the caption and retain the header's
  accessible name. Name action controls separately.
- `stack: 'never'|'auto'|'always' = 'never'` (reflected) — responsive cards.
  `'always'` stacks every row. Cells display a `cell-label` caption before the value by default,
  hidden from assistive technology because the column header names the cell. `'auto'` stacks when
  `base` is narrower than `--lr-table-stack-breakpoint` (default `var(--lr-size-36rem)`, resolved
  live in `em`, `rem` or `px`). Grid roles, sorting, selection, activation, editing, expansion and
  cell links still work. Sticky columns stop pinning. `--lr-table-stack-label-inline-size`
  (default `40%`; in `wrap`, the caption's own width except for `stackSpan: 'full'`) sets caption
  width. The table caption spans the cards. Invalid values use `'never'` and preserve the grid markup.
- `stackHeader: 'visible'|'sortable'|'hidden' = 'visible'` (`stack-header`, reflected) controls the
  header strip above stacked cards. `'visible'` shows every header. `'sortable'` shows only sortable
  headers and omits the strip when there are none. `'hidden'` hides all headers. Hidden headers name
  cells and become visible on keyboard focus. Grid mode is unaffected. Invalid values use `'visible'`.

  ```html
  <lr-table caption="Accounts" stack="auto" stack-header="sortable"></lr-table>
  ```
- `withoutHeaderRow: boolean = false` (`without-header-row`, reflected) — omits the `<thead>`
  entirely, for a table whose columns need no headings (a key/value summary, ideally with a
  `rowHeader` column). Header sorting, column resizing and header keyboard navigation have nothing
  to act on; rows, selection, editing, expansion, sticky columns, priority hiding and the footer
  keep working. Name the grid with `caption` or a host `aria-label`. Same spelling as
  `lr-csv-viewer`'s `without-header-row`.
- `captionDisplay: 'visible' | 'hidden' = 'visible'` (`caption-display`, reflected) — whether the
  `caption` renders on screen, with the form controls' `label-display` values. `'hidden'` keeps the
  `<caption>` in the accessibility tree, still naming the grid, but takes it out of the layout: use it
  when a surrounding container already shows the same title, instead of dropping `caption`. Blank,
  unsupported and removed values read as `'visible'`; no effect without a `caption`.

  ```html
  <lr-widget label="Quarterly revenue">
    <lr-table caption="Quarterly revenue" caption-display="hidden"></lr-table>
  </lr-widget>
  ```
- `rowAttributes?: (row, index) => Record<string, string | number | boolean | null | undefined> | undefined`
  (property only) — extra attributes for each body `<tr part="row">`; `index` is the row's 0-based
  position among the rows currently rendered (after sorting, filtering and pagination). Only
  lowercase `data-*` names — except the table's own `data-row-key`/`data-stripe` and the
  `data-lr-*` namespace — plus `aria-label`, `aria-description`, `aria-current` and `aria-rowindex`
  are written. Event handlers (`on*`), `style`, `class`, `id`, `role`, `tabindex` and every other
  name are dropped with a development-build warning. A string or finite number is written as text,
  `true` as an empty attribute, `false`/`null`/`undefined` leave it off, and a name returned on one
  render but not the next is removed. A throwing callback writes nothing for that row. Applied in
  the browser, not in server-rendered markup.

  ```ts
  table.rowAttributes = (row) => ({ 'data-testid': `account-${row.id}`, 'data-overdue': row.overdue });
  // A delegated listener reads them from the composed path:
  table.addEventListener('click', (event) => {
    const tr = event.composedPath().find((n) => n instanceof HTMLElement && n.localName === 'tr');
    if (tr instanceof HTMLElement && tr.hasAttribute('data-overdue')) openReminder(tr.dataset.testid);
  });
  ```
  Only pseudo-classes may follow `::part()`, so `lr-table::part(row)[data-overdue]` is not valid
  CSS; style a row state through `cellPart` instead.
- `layout: 'auto'|'fixed' = 'auto'` (reflected) — controls the `<table>`'s `table-layout`.
  `'fixed'` always uses `table-layout: fixed`, even when no column declares a `width`. The default
  `'auto'` keeps `table-layout: auto` when only a subset of columns declares `width` (or whenever
  `layout="auto"` is explicitly set), honouring per-column `width`/`minWidth` while letting the
  remaining columns auto-size; declaring `width` on every column without explicit `layout="auto"`,
  or resizing a column, still uses `table-layout: fixed` so resize gestures work.
- `sortKey: string = ''` (attribute `sort-key`)
- `sortDir: 'asc'|'desc' = 'asc'` (attribute `sort-dir`) — a removed or unsupported value reads
  as `'asc'`
- `sortIndicators: TableSortIndicators = 'active'` (attribute `sort-indicators`) — `'all'` adds a
  muted bidirectional indicator to each inactive sortable header, reserving the same space as the
  active chevron. The default retains only the active column's indicator. This presentation does
  not change keyboard interaction, client/server sorting, or `aria-sort="none"` on inactive columns.
- `sortMode: 'client'|'server' = 'client'` (attribute `sort-mode`, reflected) — mirrors
  `paginationMode`'s identical split. `'client'` (the default) orders `rows` in the browser from
  `sortKey`/`sortDir` and the active column's `sortValue`; `'server'` renders `rows` exactly as
  given, for a table whose ordering already happened server-side. Accepted header activation emits
  `lr-sort` under both modes, but only client mode mutates `sortKey`/`sortDir`. With no `sortKey` set
  (the default) `'client'` is a **no-op** — the
  input order is preserved verbatim — so a table that never sorts renders identically either way.
  Sorting applies to the whole filtered set _before_ client pagination slices the page, so page 1
  holds the globally-smallest rows rather than a re-sorted slice. Dates sort by time even when they
  come from another realm (an iframe). A removed or unsupported value reads as `'client'`
- `defaultSortDir: 'asc'|'desc' = 'asc'` (attribute `default-sort-dir`) — the direction applied
  whenever header activation switches sorting to a **different** column, including the first column
  ever sorted, for any column that does not declare its own `columns[].defaultSortDir` (that
  column-level value wins first when set — see `columns` above). Re-activating the column that is
  already `sortKey` toggles between `'asc'` and `'desc'` instead, so `defaultSortDir` never
  overrides a direction the user just chose for the column they are still on. Set `'desc'` for a
  most-recent-first or highest-first table. A removed or unsupported value, here or in a column's
  `defaultSortDir`, reads as `'asc'`
- `viewRows: readonly T[]` (readonly; computed, no attribute) — `rows` after filtering and
  (client-mode) sorting, ignoring pagination — the same set `columns[].footer(rows)`/
  `grandTotal(rows)`/the heat-tint domain already compute over. Read this instead of
  re-implementing filtering/sorting in a consumer that needs "what the grid currently shows" (e.g.
  to export it). The frozen projection retains its identity until row, sort or filter inputs change.
  Row objects retain their existing identity contract
- `pageRows: readonly T[]` (readonly; computed, no attribute) — `viewRows` sliced to the page
  currently rendered in `<tbody>`. This frozen projection retains its identity until its row,
  sort, filter or page inputs change
- `rowsTruncated: boolean` (readonly) — `true` when admission stopped at `maxRows` with at least
  one further row still to come (a source that throws part-way or misreports its `length` is
  judged by what admission actually read, and an array with its own iterator is asked for one value
  past the limit);
  excluded rows are not shown, counted, paged or exported. The localized `row-limit` part reports
  the number actually retained, and post-mount truncation changes are announced politely.
- `rowKey?: (row: T) => K` (attribute: false) — derives each row's stable identity for
  DOM-reconciliation and the delegated row click/keydown lookup; falls back to the row's array index
  when omitted, which is only safe while `rows` never reorders — set it whenever `rows` can be
  sorted/filtered/re-ordered across renders, or selection/click can silently attach to the wrong
  row. Empty string identities, non-finite numbers (`NaN`, `Infinity`) and later duplicates are
  omitted; the first valid occurrence wins. The element's second type parameter (`K`, default `string | number`) is this callback's return
  type
- `selectionMode: 'none'|'single'|'multiple' = 'none'` (attribute `selection-mode`, reflected) —
  opt-in self-managed row selection; the default remains presentational. A removed or unsupported
  value reads (and reflects) as `'none'`
- `maxSelected?: number` (attribute `max-selected`) — caps multiple selection at a nonnegative
  whole count. Adding a key at the cap replaces the oldest key. Bulk assignments keep the newest
  admitted keys in insertion order, including off-page keys. Zero allows no selection. Omission
  leaves the existing `maxRows` admission limit in place.
- `selectedRowKeys: readonly (string | number)[] = []` (attribute: false; `readonly K[]` on a
  parameterized element) — the single selection
  store in every mode, bounded to `maxRows` keys. Single mode enforces at most one key; multiple mode
  toggles membership. Programmatic updates to `selectionMode`, `maxSelected`, or `selectedRowKeys`
  clamp silently without emitting `lr-selection-change`. Malformed and whitespace-only string keys are omitted, while valid
  unmatched/off-page keys remain controlled state for server pagination. Reading the assigned
  iterable stops after a bounded number of entries even when they are all duplicates or invalid,
  and an assignment made while it is being read (from its own iterator) wins. Assign an array, a `Set` or any
  other iterable; reads return a frozen detached array without duplicates, the same type as
  `lr-selection-change` carries. Reassign to update
- `withoutRowReuse: boolean = false` (`without-row-reuse`) — creates new DOM for every row that enters the
  page. By default an entering row takes over the DOM of a row that leaves, so sorting, filtering and
  paging create far fewer elements and a `<tr>` can show another record later. Rows that stay keep their
  own DOM, and these are never handed over: a row the user clicked, focused, typed in or opened something
  in; a row returned by `rowElement()`, `cellElement()` or `expandedContentElement()`; a row in another
  selected state. Nothing is reused while the body contains a custom element, `<img>`, `<canvas>`,
  `<video>`, `<audio>`, `<iframe>`, `<object>` or `<embed>`, whose own state or picture could show on
  another row. Set it when code changes elements inside native cells directly, or keeps rows found
  with its own query.
- `recycleRows: boolean = false` (`recycle-rows`, reflected) — also reuses rows that contain such custom
  elements or media. Turn it on only when every `cell` template binds all of the state they show: a
  progress bar would animate from the previous row's value, and a component that announces changes would
  announce them. No effect with `withoutRowReuse`.
- `filterable: boolean = false` (attribute `filterable`, reflected) — renders a localized search
  field above the grid
- `query: string = ''` (attribute `query`) — controlled filter query. Removing the attribute clears
  the effective filter (and offers no clear control
  for it); a later supplied value filters normally. The field re-asserts this value on every render,
  so a listener that resets it during `lr-filter-change` is reflected.
- `filterText: string = ''` (attribute `filter-text`, deprecated) — deprecated alias of `query`.
- `filter?: (row: T, text: string) => boolean` (attribute: false) — typed predicate used by the
  filter field; when omitted, rows are matched against their JSON representation. Default search
  reuses locale-folded text for primitive and frozen scalar records. Mutable rows, nested containers,
  accessors and custom `toJSON` retain per-query reads; reassign collections after data changes to
  invalidate sorted and aggregate projections
- `filterLabel?: string` (attribute `filter-label`) and `filterPlaceholder?: string`
  (attribute `filter-placeholder`) — omission localizes `tableFilterLabel`/
  `tableFilterPlaceholder`; any supplied string, including the built-in English text or `''`, is
  an explicit verbatim override
- `spellcheck: boolean = true`, `autocapitalize: string = ''`, `autocorrect: boolean = true`
  (attribute `autocorrect`, `on` or `off`; unset by default, which leaves autocorrection to the browser and
  reads as `true`; assign `null` to unset it again) — forwarded to the filter input and, for a `'text'` (the default)
  `editType`, the inline cell editor; no effect on a `'number'` or `'select'` cell editor. `spellcheck="false"`
  is parsed as `false` via a string-aware converter (Lit's default presence-based boolean
  converter would otherwise treat any attribute value, including the literal string `"false"`, as
  `true`). The string property `autoCorrect` is deprecated.
- `loading: boolean = false` (attribute `loading`, reflected) and `loadingLabel?: string`
  (attribute `loading-label`) — controls the busy appearance while loading;
  omission localizes `tableLoading`, while a supplied string (including `''`) renders verbatim
- `loadingAppearance: 'spinner'|'skeleton'|'refresh' = 'spinner'` (attribute `loading-appearance`, reflected) —
  how `loading` renders (a removed or unsupported value reads as `'spinner'`). Skeleton placeholder
  rows take no hover, press or pointer cursor. `'refresh'` keeps visible rows dimmed and inert, marks the grid busy,
  and keeps the filter and header available. A refresh with no visible rows uses the spinner.
  `'spinner'` replaces the whole grid with an indeterminate spinner.
  `'skeleton'` instead renders the real table — the same `<colgroup>` (declared _and_ drag-resized
  widths included), the same `<thead>`, the filter field and the pagination footer — and fills
  `<tbody>` with placeholder rows, so a cold load sketches the grid's shape rather than collapsing to
  a spinner and reflowing when the rows land. Kept as a separate property rather than widening
  `loading` to a string union, so `?loading=${…}` bindings and `el.loading === true` checks keep
  working. Loading takes precedence over both empty branches. When `columns` is empty, a skeleton
  request temporarily falls back to the spinner because there is no schema to sketch; the table
  does not flash its no-columns empty state while `loading` remains true
- `skeletonRows: number = 0` (attribute `skeleton-rows`) — placeholder row count under
  `loadingAppearance="skeleton"`. `0` renders 3 placeholders for the ordinary bounded default, or
  derives a non-default explicit `pageSize` (capped at 20). Positive explicit values are also capped
  at 20. Ignored entirely under the default spinner appearance
- `pageSize: number = 100` (attribute `page-size`) — normalized to `1..500`; a bare table therefore
  never mounts an unbounded row-by-column projection
- `page: number = 1` (attribute `page`, reflected) — self-managed after accepted client pagination;
  controlled in server mode
- `totalItems: number = -1` (attribute `total-items`) — server-side total item count; `-1` derives
  the total from filtered rows
- `paginationMode: 'client'|'server' = 'client'` (attribute `pagination-mode`, reflected) — client
  mode slices rows and updates `page`; server mode leaves `page` controlled and bounds the supplied
  page to `pageSize`. A removed or unsupported value reads as `'client'`
- `unknownTotal: boolean = false` (attribute `unknown-total`, reflected) — server pagination with
  no total, only `hasNext`: the pager's indeterminate mode (previous/next around a page-number
  field; no numbered page list, `/ totalPages` readout or item-range summary). Ignored outside
  `paginationMode: 'server'`
- `hasNext: boolean = true` (attribute `has-next`, reflected) — whether another page exists;
  read only with `unknownTotal`
- `paginationWithSummary: boolean = false` (attribute `pagination-with-summary`, reflected) —
  pager item-range summary at the inline start, controls at the inline end
- `paginationFormat: 'standard'|'compact' = 'compact'` (attribute `pagination-format`) — pager
  `format`; invalid values resolve to `compact`
- `pageSizeOptions: readonly number[] = []` (JS property only) — opts in to the nested pager's
  page-size selector (`[part="pagination-page-size"]`). Values that are not finite positive integers
  or exceed the 500-row page bound are dropped, duplicates collapse, the list sorts ascending, and
  the applied `pageSize` is always offered. While non-empty, the footer stays mounted whenever a
  smaller listed size would page the rows, so a one-page size can be changed back. A choice is
  proposed through the cancelable `lr-before-page-change` and committed through `lr-page-change`,
  both with the chosen `pageSize` and the `page` that keeps the current first row in view; client
  mode applies both, server mode leaves `pageSize` and `page` controlled. Empty, the default,
  renders no selector
- Editable columns emit `lr-cell-edit` (`{ row, rowKey, columnKey, columnId, value }`) on commit and never mutate the supplied row object.
- `groupBy?: (row: T) => string | number` (attribute: false) — inserts a non-focusable full-width
  group row wherever this key changes between consecutive rendered rows (compared as `Map` keys
  are, so consecutive `NaN` keys stay one group). Supply `rows` with each
  group already contiguous; the table renders the groups in their first-appearance order in `rows`
  and never reorders them. A client-mode sort is applied **within** each group, so sorting a
  grouped table on a column unrelated to the group key reorders rows inside their groups and
  leaves the grouping intact. The one exception: when the sorted column's value is constant inside
  every group — the group column itself, most obviously — there is nothing to reorder within a
  group, so the **groups** are ordered by that value instead. To force another group order,
  pre-sort `rows` or use `sort-mode="server"`.
- `groupLabel?: (key: string | number, rows: readonly T[]) => unknown` (attribute: false) — custom group
  header content; without it, the group key is rendered as text. Unused while `withoutGroupHeaders` is set
- `withoutGroupHeaders: boolean = false` (attribute `without-group-headers`) — leaves out the header row
  `groupBy` inserts before each group. Set, it renders no header rows (and never calls
  `groupLabel`) while rows keep their group order, client sorting still applies within each group,
  and each `groupFooter` row still renders after its group, with the `<tfoot>` after the last group.
  Groups never collapse, so no control is lost. The table sets no `aria-rowcount`/`aria-rowindex`,
  so the grid's rows are exactly those rendered; subtotal rows stay out of `viewRows`, `pageRows`,
  selection, pagination and roving focus. With no header naming a group, name it in its subtotal
  cells. Ignored without `groupBy`. `groupHeaders` (attribute `group-headers`, default `true`) is the
  deprecated opposite.

  ```js
  table.groupBy = (day) => day.week;
  table.withoutGroupHeaders = true;
  table.groupFooter = (week, days) => ({ date: `Week ${week} subtotal`, pay: fmt.format(sum(days)) });
  ```
- `groupFooter?: boolean | ((groupKey: string | number, rows: readonly T[]) => Record<string, unknown> | null | undefined)`
  (attribute: false; type `TableGroupFooter<T>`) — per-group subtotal rows, only with `groupBy`.
  Unset (the default) renders none. `true` reuses each column's `footer(rows)` — and, with
  `rowTotal`, `grandTotal(rows)` — with one group's rows (nothing renders when no column defines
  `footer`); a callback returns that group's cells keyed by column key (missing key → empty cell,
  row-total column empty) or `null`/`undefined` for no row. Content renders as returned, like
  `footer(rows)`. `rows` is the group's contiguous run after filtering and client sorting,
  ignoring pagination, so a split group is summarized whole and its row renders once after the
  group's last row (and its expanded panel) on the page that holds it; sorting keeps it at the
  group end. The row (`group-footer` / `group-footer-cell`) is `role="row"` with the localized
  `tableRowTotal` role description, never selectable, focusable or counted, and — like the
  `<tfoot>` — not in `viewRows`/`pageRows`, so not exported. Groups do not collapse. Pair with
  `withoutGroupHeaders` for subtotal rows with no group header row.

  ```js
  table.groupBy = (r) => r.region;
  table.groupFooter = (region, rows) => ({ amount: fmt.format(rows.reduce((s, r) => s + r.amount, 0)) });
  ```
- `expandedContent?: (row: T) => unknown` (attribute: false) — enables a leading expand toggle and
  renders a full-width detail row beneath expanded records. The visually empty toggle-column
  header has the localized accessible name `details` (overridable through `.strings`). The returned content renders inside
  the table’s shadow root. Style the wrapper with `::part(expanded-cell)` and return styled
  elements for descendants. Use `expandedContentElement(rowKey)` to access the wrapper.

- `canExpand?: (row: T) => boolean` (attribute: false) — optional per-row gate for expansion
- `rowExpandLabel?: (row: T, expanded: boolean) => string | undefined` (property only) supplies the name for a row's disclosure. The default is the constant `dataGridToggleRow` name (`Toggle row {row}`) in both states, where `{row}` is the `rowKey` value or else the row's 1-based rendered position; `aria-expanded` carries the state, so a callback should not encode it either. Supply a callback for a more descriptive row name.
- `expansionMode: 'none'|'single'|'multiple' = 'none'` (attribute `expansion-mode`, reflected) —
  mirrors `selectionMode` member for member, for expansion. The default `'none'` keeps
  `expandedRowKeys` fully consumer-controlled: an activation only reports `lr-row-expand-toggle`.
  `'single'` and `'multiple'` self-manage the set behind the cancelable `lr-row-expand-request`, so
  an expandable table needs no host handler at all; `'single'` keeps at most one row open and
  coerces an already-larger `expandedRowKeys` down to its first key when this property becomes
  `'single'` (no event for that fix-up — read `expandedRowKeys` back). Closing a row to make room
  for another is an ordinary expansion change, so `'single'` reports the displaced row with its own
  `lr-row-expand-toggle` (`expanded: false`) immediately **before** the accepted one — the one
  exception being a displaced row that is filtered or paged out of view, which has no `row` object
  for the detail to carry and is reported through `expandedRowKeys` alone. An unrecognized attribute
  value reads (and reflects) as `'none'`, the controlled behaviour. A request listener that removes
  the table, switches `expansionMode` or replaces `expandedContent`, `rows`, `rowKey` or
  `canExpand` cancels that activation
- `expandedRowKeys: readonly (string | number)[] = []` (attribute: false; `readonly K[]` on a
  parameterized element) — expanded state bounded to `maxRows` keys. Who writes it depends on
  `expansionMode`: under the default `'none'` the table never mutates it and consumers reassign it
  after `lr-row-expand-toggle`; under `'single'`/`'multiple'` the table writes it on each accepted
  activation, and a `preventDefault()` on `lr-row-expand-request` hands that one change back.
  Malformed and whitespace-only string keys are omitted while valid off-view keys remain controlled
  in every mode — filtering, sorting and pagination never clear them, so a row paged or filtered out
  of view comes back expanded and a key matching no current row simply renders nothing until one
  exists again (the same convention `selectedRowKeys` follows for server pagination). Assign any
  iterable; reads return a frozen detached array, so reassign to update
- `hasMore: boolean = false` (attribute `has-more`, reflected) — when `hasMore` transitions from
  `true` to `false` while `[part='more-button']` owns focus, focus relocates cleanly to
  `moreFocusTarget` (or defaults to the first newly appended row, the last rendered row, or the
  focusable `[part='base']` scroll region) rather than dropping to `document.body`
- `moreFocusTarget?: 'first-new-row' | 'scroll-region' | HTMLElement | string | ((context: { addedRowKeys: readonly K[]; addedRows: readonly T[]; table: HTMLElement }) => HTMLElement | null | undefined)`
  (attribute: false) — optional focus destination when `hasMore` hides a focused `[part='more-button']`
- `loadingMore: boolean = false` (attribute `loading-more`, reflected) — controlled busy state.
  With `hasMore`, retains rows and focusable `more-button`, sets `aria-busy`/`aria-disabled` true,
  and blocks pointer/keyboard requests. Set before awaiting data; clear when settled and reassign
  `rows`. It never fetches/appends. `hasMore` controls button presence; `loading` remains full-table.
- `loadingMoreLabel?: string` (attribute `loading-more-label`) — omission renders localized
  `tableLoadingMore` (`'Loading more rows'`); supplied strings including `''` are verbatim. After mount,
  transitions into loading announce through the shared polite light-DOM sink only while the
  continuation is visible and `loading` is false; initial busy state is silent.
- `moreLabel?: string` (attribute `more-label`) — omission renders localized `loadMore` (`'Load more'` in the built-in English catalog); a supplied string, including `''`, renders verbatim
- `error: boolean = false` (attribute `error`, reflected) — replaces `<tbody>`'s row content with
  a built-in failed-load state while keeping the surrounding `<thead>`, filter field, and
  pagination mounted — unlike either data-empty branch below, which this state overrides and which
  replace that chrome too. Precedence when more than one state could apply at once: `loading` beats
  `error` beats every empty branch, so a `loading` table never shows a stale `error`, and an
  `error` table never falls through to "no rows"/"no columns" copy underneath it.
- `errorHeading?: string` (attribute `error-heading`) — omission renders localized
  `tableLoadFailed` (`'Could not load data'` in the built-in English catalog); a supplied string,
  including `''`, renders verbatim. Has no effect once the `error` slot is filled.
- `errorDescription: string = ''` (attribute `error-description`) — never localized, the same
  contract as `emptyDescription`. Has no effect once the `error` slot is filled.
- `announce: boolean = false` (reflected) — opts the table into announcing a failed-load state it
  already carries when it first mounts, through the same shared assertive region and the same
  heading text the later `error` transition announces, so the two paths cannot drift. Leave unset
  for a table that is part of the page a user is arriving on: the built-in error state renders in
  document order and repeating it is noise. Set it when the table is created in response to a user
  action — a reload that rejects mounts a fresh `error` table whose failure would otherwise never
  be spoken. Read once, on the first update: a later reconnection or adoption stages the same
  state again rather than replaying the announcement, and later `error` transitions announce
  either way. Deliberately not forwarded to the composed `[part='error']` `<lr-empty>`, whose own
  `announce` stays unset so the failure is spoken once, not twice. Remove any host
  `role="status"`/`role="alert"` hand-added once it is set —
  otherwise the failure is announced a third time, through the native role as well.
- `emptyHeading?: string` (attribute `empty-heading`) — unset, localized `noData` (`'No data'`) when empty or `noMatches` (`'No matches'`) when filtering leaves none; supplied text including `''` is verbatim
- `emptyDescription: string = ''` (attribute `empty-description`)
- `emptyColumnsHeading?: string` (attribute `empty-columns-heading`) — heading of the built-in
  no-columns state; omission renders localized `noColumns` (`'No columns configured'` in the built-in English catalog); a supplied string,
  including `''`, renders verbatim.
- `emptyColumnsDescription: string = ''` (attribute `empty-columns-description`) — description of
  the built-in no-columns state.
- `emptySize?: LyraSize` (attribute `empty-size`) — size of the built-in `[part='empty']` state on
  the shared size ladder: `s` and the steps below it render it compact, `m` and above spacious.
  Leave it unset (the default) to keep each empty branch's own built-in default — the two
  shadow-root-level branches (no columns, no rows) render spacious, while the filtered-to-zero
  branch, which sits inside `[part='base']` alongside the filter field, renders compact. An
  unsupported value normalizes to unset. Has no effect once the `empty` slot is filled.
- `revealColumnsLabel` (`reveal-columns-label`) and `columnsHideLabel` (`columns-hide-label`) are the reveal button's action tooltip for showing or hiding additional columns (localizing `showAllColumns`/`showFewerColumns` when omitted; an explicit empty string omits the tooltip). The button's visible name is the constant `tableAdditionalColumns` string in both states; read `aria-expanded` for its state.

- `priorityColumnsVisible: boolean = false` (attribute `priority-columns-visible`, reflected) —
  forces responsive priority columns visible and is updated by the built-in reveal button.
  Priority-hidden columns hide their header, body, and footer cells together at the same measured
  overflow point in either direction; revealing columns restores all three bands.
- `storageKey?: string` (attribute `storage-key`) — when set, persists `priorityColumnsVisible` to
  `localStorage` (namespaced as `lr-table:${storageKey}`) and restores it on the next mount, without
  overwriting a `priorityColumnsVisible` the consumer declared on that same mount
  (`priority-columns-visible` present, or a `.priorityColumnsVisible=${…}` binding) — including a
  binding that pins it to `false`, its own default. Unset (the default) touches storage not at all.
  The same "explicit beats persisted" guarantee `lr-app-rail` gives each of its `persist`-selected
  fields and `lr-widget` gives `collapsed`; all three share one mechanism
- `priorityColumnsToggleAvailable: boolean` (readonly; computed, no attribute) — whether the
  reveal/hide control is currently offered at all, the public counterpart of the measurement
  `[part='reveal-columns-button']` itself renders from. True while at least one `priority` column is
  actually hidden at the current allocation, and it stays true once `priorityColumnsVisible` has
  revealed them (otherwise the control would remove itself the moment it was used). Always `false`
  with no `priority` column declared — the state the development-mode inert-configuration warning
  describes. Remeasured after every render and container resize, so read it after
  `await table.updateComplete`
- `heatTintScale?: { min?: number; max?: number }` (attribute: false) — overrides the auto-derived
  heat-tint domain (min/max of every `heatValue` result across every currently-rendered row —
  post-sort, pre-pagination, the same rows `footer(rows)` already sees). Unset (the default) computes
  the domain automatically from the data, spanning every `heatValue`-defining column together — a
  single shared scale across the whole grid, not one scale per column
- `rowTotal?: (row: T) => unknown` (attribute: false) — renders a trailing `<td>`
  (`[part='row-total-cell']`) on every body row holding this row's total. Same "consumer
  computes/renders, table only positions" contract as the existing per-column `footer(rows)` — does
  not assume addition, so a non-sum aggregate works identically. Omit for no trailing column at all
  (unchanged output). Its column header uses the localized `tableRowTotal` name.
- `grandTotal?: (rows: readonly T[]) => unknown` (attribute: false) — renders the bottom-right cell (row-total
  column × footer row). Only rendered when both `rowTotal` is set **and** at least one column defines
  `footer` — otherwise there is no footer row for it to occupy, and this renders nothing

Page Up and Page Down move focus by a page through available rows. When the rows become empty while focus is in the grid, focus moves to the empty state's heading (programmatically focusable, not a Tab stop); focus elsewhere on the page is left alone. The default text filter ignores case and accents and announces the filtered count. `--lr-table-filter-gap` controls spacing inside `[part='filter-label']`, `--lr-table-cell-overflow`/`--lr-table-cell-text-overflow` control cell truncation, `--lr-table-cell-white-space` (default `inherit`) sets default `white-space` on body cells (per-column `truncate` and `wrap` take precedence), `--lr-table-numeric-variant` (default `tabular-nums`) sets `font-variant-numeric` on end-aligned body, footer, group-footer and row-total cells, `--lr-table-numeric-font-family` (default `inherit`; for example `var(--lr-font-mono)`) sets their font family, `--lr-table-cell-editor-min-inline-size` (default `0`) sets a minimum inline size on inline cell editors, and `[part~='sort-icon']` renders `display: inline-flex; align-items: center`. `--lr-table-row-hover-bg`, `--lr-table-row-active-bg`, `--lr-table-sortable-header-hover-bg` and `--lr-table-sortable-header-active-bg` control their respective pointer states. `--lr-table-control-hover-bg` (default `var(--lr-color-brand-quiet)`) and `--lr-table-control-active-bg` do the same for the filter field, editable cells and cell editor, row-expand toggle, more button and reveal-columns button.

**Methods:**

- `rowElement(rowKey)` — the rendered `<tr>` for one row key, or `null` when that row is not in the
  current render output (filtered out, paged away, never present)
- `cellElement(rowKey, columnKey)` — the rendered `<td>` at a row/column pair, on the same terms;
  `columnKey` is the column's own `key`
- `expandedContentElement(rowKey)` — the rendered `[part='expanded-cell']` holding that row's
  `expandedContent(row)` output, or `null` when the row is not currently rendered, is not expanded,
  or the table sets no `expandedContent`
- `editCell(rowKey, columnKey)` — opens the inline editor at that row/column pair, exactly as a
  double-click, `F2`, or `Enter` on the cell's own focus stop would (see `columns[].editTrigger`
  below) — the entry point for a consumer's own key binding or menu action. A no-op for an unknown
  row key, an unknown column key, or a column with no `editTrigger`. For an `editTrigger: 'always'`
  column (already open from first paint) it moves focus into that editor instead of opening
  anything.

Await `table.updateComplete` before measuring or scrolling a rendered cell. The expanded
panel is a sibling of the data row. Stable DOM attributes identify the column
(`data-col-key`, the column key), data row (`data-row-key`), and expansion panel
(`data-expanded-row-key`). Row keys include the type prefix, such as `string:a` or
`number:1`. Only the data row has `data-row-key`. The accessor methods handle arbitrary
keys without interpolating them into CSS selectors.

The table emits a cancelable `lr-before-page-change` before applying a pager change, including a page-size selector choice. Preventing it preserves the current page (and size) and suppresses `lr-page-change`. The nested pager's own `lr-before-page-change` stays inside the shadow root, so a document listener hears one event per page action, targeted at the table.

**Events:** `lr-sort-request` (cancelable frozen readonly
`detail: { phase: 'request', sortKey, sortDir }`) precedes `lr-sort` (frozen readonly
`detail: { phase: 'commit', sortKey, sortDir }`) only when accepted. Client mode also updates its
sort properties; server mode leaves them controlled. `lr-before-page-change` is cancelable and proposes
frozen readonly `detail: { page, pageSize, offset }` before `lr-page-change`: `page` is one-based like
`<lr-pagination>`, and `offset` is `(page - 1) * pageSize`. Other events are `lr-row-activate`
(a row was activated by pointer or Enter/Space, `detail: { row }`), `lr-load-more`,
`lr-priority-columns-visibility-change` (frozen readonly `detail: { visible }`), and the expansion
pair `lr-row-expand-request` (**cancelable**, frozen readonly `detail: { row, rowKey, expanded }`,
emitted only while `expansionMode` is `'single'` or `'multiple'`; `preventDefault()` skips the
built-in `expandedRowKeys` write and suppresses the following toggle) and `lr-row-expand-toggle`
(frozen readonly `detail: { row, rowKey, expanded }`, where `expanded` is the state the activation
resolves to; under the default `expansionMode: 'none'` the table does not mutate `expandedRowKeys`,
while under a self-managed mode the write has already landed when it fires, and `'single'` fires it
once more — with `expanded: false`, immediately ahead of the accepted one — for the row it closed to
make room, unless that row is out of view), and
`lr-selection-change` (frozen readonly `detail: { selectedRowKeys }`, not cancelable) when a
row activation changes the selection (a `maxSelected` or `selectionMode` change that trims it is
silent), `lr-filter-change`
(frozen readonly `detail: { query }`; `filterText` is a deprecated copy), and `lr-page-change` (frozen readonly `detail: { page, pageSize, offset }`) from the
filter/pagination surfaces, `lr-cell-input` (non-cancelable, `detail: { row, columnKey, rawValue,
value, valid, badInput, rangeUnderflow, rangeOverflow, stepMismatch }`) for live editor input and
rejected constrained numeric commits (including non-finite overflow), `lr-cell-edit` (`detail: {
row, rowKey, columnKey, columnId, value }`) for editable columns, and `lr-column-resize` (`detail: { columnKey,
columnId, width, finished }`, `width` in CSS pixels, `finished: false` during a pointer drag) on every pointer or
keyboard resize step. These notifications are non-cancelable. A final pointer width or keyboard step
first proposes `lr-column-resize-request` (`detail: { columnKey, columnId, width }`). Preventing the request preserves the
previous accepted width; a pointer drag's live preview is discarded. A request listener that applies
its own width keeps that value. Existing code that prevented `lr-column-resize` must move its veto
handler to `lr-column-resize-request`.
- `focus` is re-dispatched from the host as a bubbling, composed event when the internal filter
  input or a cell editor gains focus.
- `blur` is re-dispatched from the host as a bubbling, composed event when the internal filter
  input or a cell editor loses focus.
- `lr-retry-request` fires with `detail: null` when the built-in retry button is activated.
  The button is rendered while `error` is set. The event is cancelable. The default action
  clears `error`. Call `preventDefault()` to keep it set while managing the retry yourself.

Inline text, number, and select editors use `--lr-table-cell-editor-border-color` at rest (default
`var(--lr-color-border)`). On `:focus-visible` they use `--lr-table-cell-editor-focus-border-color`
(default `var(--lr-color-brand)`) alongside the table’s focus ring. `--lr-table-cell-editor-radius`
(default `var(--lr-radius-xs)`) rounds them. An editor never exceeds its cell (`max-inline-size: 100%`;
a select ellipsizes its selected label), so a narrow column cannot spill it onto the next cell.

In auto layout, `columns[].minWidth` is honoured through the header cell, and an `editType: 'select'`
column reserves room for its widest `editOptions` label through a hidden, inert sizer in the header
cell, so entering edit mode or a longer translation does not shift the layout. Set
`reserveEditWidth: false` to size from the resting text only. Fixed layout ignores both; declare `width`.

The internal filter input's composed native `input`/`change` events are contained; only
`lr-filter-change` crosses the host boundary. Cell-editor `input`/`change` events are likewise
contained while live editor input publishes `lr-cell-input` and an accepted edit publishes
`lr-cell-edit`.

A sort-request listener can replace the columns or set a different sort to retire the pending
proposal. When a row-activation listener replaces the row model or assigns selection, the table
keeps the new state and skips the activation's automatic selection.

**Slots:** `empty` — replaces the built-in empty state on the two _data_-empty branches (no rows at
all, and filtered/paginated down to zero). Left unfilled, the built-in `[part='empty']` `<lr-empty>`
renders as this slot's fallback content. The no-columns branch is deliberately **not**
slot-replaceable: it reports a configuration problem (`emptyColumnsHeading`), not "this query returned
nothing", and one slot covering all three would collapse that distinction. Everything else comes
from `columns`/`rows`. `error` — replaces the built-in failed-load state, including its retry
button, while `error` is set. Left unfilled, the built-in `[part='error']` `<lr-empty>` renders as
this slot's fallback content.

When the code of a part it uses cannot be loaded, the component shows and announces a notice
(`load-error` part), and its next update tries again.

**CSS parts:** `load-error`, `base`, `table`, `caption`, `head`, `header-cell`, `row`, `bar-cell` (flex wrapper of a
`barValue` cell's content and bar), `bar-value` (the cell's own content), `bar` (the decorative
`aria-hidden` bar track), `bar-fill` (the filled portion, sized by the value's share of the column
maximum), `row-limit` (localized
notice when the assigned row collection exceeds admission capacity), `cell`, `more-button`, `sort-icon`
(each sort indicator), `sort-icon-active` (the active chevron, rotated per `sortDir`),
`sort-icon-inactive` (the muted bidirectional indicator under `sort-indicators="all"`), `reveal-columns-button`
(shown when priority columns are hidden or when a narrow allocation is currently force-visible),
`foot` (the `<tfoot>`, only rendered when at least one
column defines `footer`), `footer-row`, `footer-cell`, `row-total-cell` (each body row's trailing
`<td>` holding `rowTotal(row)`, rendered only when `rowTotal` is set — the corresponding footer-row
cell, holding `grandTotal`, is a `footer-cell` instead, matching every other footer cell),
`group-footer` and `group-footer-cell` (a group's subtotal row and its cells, only with `groupFooter`),
`expand-toggle-cell`, `row-expand-toggle`,
`row-expand-icon`, `expanded-row`, `expanded-cell`, `filter-label`, `filter`, `filter-clear`
(clears the filter field, replacing the native search-cancel glyph the component resets; rendered
only while it has a value), `loading` (visible spinner wrapper in spinner mode; visually hidden
`aria-hidden` announcement mirror in skeleton mode, with no live role in either mode),
`skeleton` (each `<lr-skeleton shape="rect">` placeholder; rows reuse the ordinary
`row`/`cell`/`row-total-cell` parts and geometry. Example: `::part(skeleton) { --lr-skeleton-h: 2em; }`),
`pagination` (the pager host; re-exported as `pagination-summary`,
`pagination-controls`, `pagination-pages`, `pagination-page`, `pagination-page-current`,
`pagination-page-field`, `pagination-page-input`, `pagination-page-count`, `pagination-button`,
`pagination-page-size` while `pageSizeOptions` is non-empty), `cell-editor`,
`cell-content` (the block wrapper around a body cell's resting content, rendered only for a column
defining `cellPart(row)`, which also carries every name that callback returns), `cell-link` (the
real anchor around a body cell's resting content while the column's `href(row)` returns a safe URL), `cell-label` (the
visible column caption before a stacked cell's value while `stack` stacks rows), `group-row`, `group-cell`, and `resize-handle` (the focusable column
separator with an explicit finite ARIA maximum even without a CSS `maxWidth`). The built-in
`empty` `<lr-empty>` host exports `empty-base`, `empty-icon`, `empty-heading`, `empty-description`,
and `empty-actions`. The no-columns and no-rows branches place it directly in the shadow root;
`::part(base)` applies only to the filtered-empty branch. Filling the `empty` slot removes those
parts. While `error` is set, the built-in failed-load `error` host exports `error-base`,
`error-icon`, `error-heading`, `error-description`, and `error-actions`, which contains the
`retry-button`. With columns present, `error-row` and `error-cell` are the full-width body
`<tr>` and its spanning `<td>`, and the header, filter, and pager stay mounted. Without columns,
the error host and its inner parts render standalone.

- `scrollMode: 'self' | 'page' | 'auto' = 'self'` (attribute `scroll-mode`, reflected) — which element
  scrolls when the table overflows (a removed or unsupported value reads as `'self'`). `'self'` makes `[part="base"]` the scroll container, which is
  what pairs with `--lr-table-max-height` and makes the sticky header pin inside the table's own
  viewport. `'page'` hands scrolling back to the document. Needed because a scroll container clips
  **both** axes — CSS offers no way to scroll one and not the other — so an *uncapped* table that is
  still `overflow: auto` becomes a sticky containing block that never scrolls, and its header
  scrolls away with the page. With `'page'` the header's nearest scrollport is the page, so it pins
  there; the cost is that a table wider than its host overflows the page instead of scrolling
  inside itself. The opt-in `'auto'` mode resolves between those two behaviors from the rendered
  allocation: while content fits it uses page flow, and only while content actually overflows
  horizontally does `[part="base"]` become the contained scrollport. It re-evaluates when either
  the allocated width or the rendered table's intrinsic width changes, so the same table can flow
  with a desktop page and contain itself in a 320px panel. The default remains `'self'`. Named
  `scrollMode` rather than `scroll` because a `scroll` property would shadow `Element.prototype.scroll()`

**Themeable custom properties:** `--lr-table-row-height` is an optional minimum for header, body
and footer rows. It wins over `--lr-theme-table-row-height`, whose value follows density; the
24px and active density target floors still apply. Both are unset by default, so content and padding
continue to determine row height. Cell content can always grow a row beyond the minimum.
`--lr-table-row-min-height` is the shared theme-supplied minimum used when
`--lr-table-row-height` is unset; an explicit table-level `--lr-table-row-height` takes precedence.
`--lr-table-cell-color` (default `inherit`),
`--lr-table-cell-link-color` (default `var(--lr-color-brand)`) and
`--lr-table-cell-link-hover-color` — an anchor returned from a column's `cell(row)` renders inside
the component's shadow root, where page CSS cannot reach it and `::part()` cannot select past the
first compound selector to reach it either, so without these it computes to the UA default link
blue; set `revert` for the UA default. `--lr-table-cell-link-font-weight` (default `inherit`) and
`--lr-table-cell-link-text-decoration` (default `revert`, the UA underline; `none` removes it) restyle
that anchor at rest, and `--lr-table-cell-link-hover-font-weight` /
`--lr-table-cell-link-hover-text-decoration` (each falling back to its resting twin) restyle it on hover,
`:focus-visible` and press. The built-in `filterable` field takes `--lr-table-filter-height` (default
`var(--lr-input-control-min-height, auto)`, so it lines up with `lr-input`) and
`--lr-table-filter-font-size` (default `inherit`); `--lr-table-filter-wrap: wrap` with a
`--lr-table-filter-basis` (for example `12rem`) stacks the field under its label text once the row is too
narrow for both. The `caption` takes `--lr-table-caption-font-size`, `--lr-table-caption-font-weight`, `--lr-table-caption-color`,
`--lr-table-caption-text-align` (default `revert`: the UA centring; `start` aligns with the first column) and `--lr-table-caption-padding`. Set `--lr-table-caption-text-transform` and `--lr-table-caption-letter-spacing` for caption typography. Both default to `inherit`.
`--lr-table-reveal-columns-min-size` (default `0`) sets the minimum inline and block size of the
reveal-columns button for a larger touch target. `--lr-table-header-bg` fills header cells (the sorted header's `--lr-table-header-sorted-bg` still wins),
`--lr-table-header-border-color` colours the rule under the header apart from the body rules
(default `--lr-table-cell-border-color`), `--lr-table-group-bg` fills group headers, and
`--lr-table-group-footer-bg` fills subtotal cells (default transparent; a `sticky` column's
subtotal cell falls back to `--lr-table-surface` so cells scrolled under it stay hidden).
`--lr-table-group-footer-padding` overrides their padding shorthand in both tabular and stacked
layouts. Unset, subtotals follow `--lr-table-cell-padding-compact` with a tighter block inset when stacked.

`--lr-table-more-button-bg` / `--lr-table-reveal-columns-bg` set the resting fill of those two buttons
(default none). `--lr-table-more-button-hover-bg` and `--lr-table-reveal-columns-hover-bg` set their
individual hover fills, falling back to `--lr-table-control-hover-bg`. The chosen hover fill also
serves as the basis for the pressed fill unless `--lr-table-control-active-bg` is set. Use
`--lr-table-more-button-border` and `--lr-table-reveal-columns-border` for their
block-start rules (default `var(--lr-border-width-thin) solid var(--lr-color-border)`). `--lr-table-expanded-cell-bg` sets the detail
cell fill (default table surface), and `--lr-table-pagination-padding` pads the pagination footer
(default `0`). `--lr-table-cell-padding` (default `var(--lr-space-s)`) sets
the padding of a header cell, a body cell, and the row-total cell; `--lr-table-cell-padding-compact`
(default `var(--lr-space-xs) var(--lr-space-s)`) is the same hook for the group-header cell and the
footer cell, which default to a tighter block/inline shorthand rather than sharing the first token
outright — two hooks instead of one preserve that distinction. `--lr-table-font-size` (default
`inherit`) sets the `<table>` element's font size; the rest of the font shorthand (family,
weight, etc.) keeps inheriting from the host regardless of this override. `--lr-table-surface` (default `var(--lr-color-surface)`) is the one surface the frame, resting/striped rows, sticky header and sticky columns, expanded rows and footer all paint, so recolouring a raised panel needs one declaration; `--lr-table-radius` (default `var(--lr-radius-container)`) is the frame radius, and the frame clips painted content to it (`overflow: clip` while `scroll-mode="auto"` content fits, so no scroll container appears and the sticky header still pins to the page; `page` mode clips the same way while content fits and falls back to `overflow: visible` only when the table is wider than its host, so it still overflows the page). `--lr-table-max-height` (default `none`; controls the scrollable
body's `max-block-size`). `--lr-table-heat-tint-lo` (default `var(--lr-color-brand-quiet)`) and
`--lr-table-heat-tint-hi` (default `var(--lr-color-brand)`) — the `color-mix()` ramp endpoints
for heat-tint mode's per-cell background. Each heat cell chooses black or white text from the
relative luminance of its mixed tint. An explicit `cellStyle` color takes precedence.

`--lr-table-resize-min-width` (default `var(--lr-size-3rem)`) and
`--lr-table-resize-handle-opacity` (default `0.12`) control resizable-column behavior.
`--lr-table-resize-handle-hover-bg` (default
`var(--lr-color-brand)`), `--lr-table-resize-handle-hover-opacity` (defaulting to that
opacity), `--lr-table-resize-handle-active-bg` (defaulting to the hover background), and
`--lr-table-resize-handle-active-opacity` (defaulting to twice the hover opacity) independently
retune the rendered interaction states. These heat-tint/resize hooks are not redeclared on the component host: set them on
`lr-table` or on a theme ancestor, and a table-level value wins through the normal cascade.
State-scoped hooks below use inline `var()` fallbacks, so values on `lr-table` or an ancestor remain
effective. Shadow Parts cannot select an attribute after `::part()`.
`--lr-table-row-selected-bg` (default `var(--lr-color-brand-quiet)`) paints a selected row and its
own `sticky` cell when `aria-selected="true"`.
`--lr-table-row-stripe-bg` (default `transparent`) — the background of alternating body rows,
including each row's own `sticky` column cell. The
component marks the alternating rows itself; this does not affect group, expanded, hover, or selected rows. A
row's hover and pressed fills are themed through the public `--lr-table-row-hover-bg` (plus
`--lr-table-row-activation-bg` when `row-activation` is set) and `--lr-table-row-active-bg`
tokens; internally, the table propagates each row's resolved fill down to its `sticky` column
cells via a private custom property so sticky cells match every row state without needing a
separate sticky-cell token.
`--lr-table-header-sorted-bg` (default `var(--lr-table-header-bg, var(--lr-table-surface, var(--lr-color-surface)))`) and `--lr-table-header-sorted-color` (default
`var(--lr-table-header-color, inherit)`) restyle the **currently-sorted** column's header cell (`[aria-sort]` other than `none`),
including a `sticky` column's own header cell. The opaque surface default prevents body rows from
showing through the sticky header while it scrolls.
Every header cell at rest reads `--lr-table-header-color` (default `inherit`),
`--lr-table-header-font-size` (default `inherit`) and `--lr-table-header-font-weight` (default
`var(--lr-font-weight-semibold)`). `--lr-table-cell-border-color` (default
`var(--lr-color-border-subtle)`) colors the rules between rows: the header cell's bottom rule, every
body, group, total, expansion and footer cell rule, and the seam beside a `sticky` column; the outer
frame keeps its own edge, drawn from `--lr-table-border` (a border shorthand, default
`var(--lr-border-width-thin) solid var(--lr-color-border-subtle)`; `none` drops the frame).
`--lr-table-cell-line-height` (default `inherit`) sets the line height of body cells only.
`--lr-table-header-text-transform` and `--lr-table-header-letter-spacing` control header casing and
tracking, both defaulting to `inherit`. `--lr-table-sort-icon-color` recolors both active and inactive
glyphs. Unset, the active glyph follows the header color and the inactive glyph is muted.
The `sort-icon` part styles only the indicator. Use `::part(sort-icon-inactive)` and
`::part(sort-icon-active)` to style the two indicator states without private selectors.
`--lr-table-sort-icon-vertical-align` (default `middle`) moves the icon against the label text, for
example `text-bottom` or `-0.125em`. Changing the icon's `display` (to `inline-flex`, say) does not
change its alignment; this token does.
`--lr-table-sticky-offset` (default `0`) is measured and written inline per column by the component
so multiple `sticky` columns stack instead of overlapping; it is a read-out, not a knob you set.
`--lr-table-sticky-header-offset` (default `0`) is the knob for the header row: the distance it pins
below the top edge of the page or outer scroller, such as an app shell's own sticky top bar
(`lr-table { --lr-table-sticky-header-offset: 53px; }` keeps the header clear of a 53px bar).
`--lr-table-sticky-footer-offset` (default `0`) is the same inset at the bottom edge for the sticky
`columns[].footer` row. Both apply under `scroll-mode="page"`, and under `"auto"` while the table
keeps page flow; a table that scrolls itself (`"self"`, or `"auto"` containing overflow) pins at its
own scrollport's edge, which nothing outside can cover, so both are ignored there.
The pinned header row and footer row stack above body content that scrolls underneath them, including
sticky columns and positioned cell content at `--lr-layer-content`, so neither paints over the header
nor takes its clicks. They stay in the content tier, below an `lr-page`'s sticky bars
(`--lr-layer-sticky`) and every overlay layer.
`--lr-table-heat-t` is likewise component-written (each `[data-heat]` cell's position on the ramp).
`[part="base"]`, the table's own scroll container, also honors the opt-in theme-level
`--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color` hooks (defaults `auto`/`auto`/`auto`) — set any of them on `:root` or any ancestor for one
declaration to retheme every internal scroll container in the library, including
`lr-virtual-list`, `lr-scroller`, `lr-carousel`, `lr-code-block`, and `lr-code-editor`.

**Optional peer deps:** none.

```html
<lr-table
  id="t"
  sort-key="name"
  sort-dir="asc"
  aria-label="Items"
></lr-table>
<script type="module">
  const t = document.getElementById("t");
  t.columns = [
    { key: "name", label: "Name", sortable: true, cell: (r) => r.name },
    // sortValue keeps the numeric column comparing as numbers, not as strings.
    {
      key: "value",
      label: "Value",
      align: "end",
      sortable: true,
      sortValue: (r) => r.value,
      cell: (r) => r.value,
    },
  ];
  t.rows = [
    { name: "Alpha", value: 1 },
    { name: "Beta", value: 2 },
  ];
  t.rowKey = (r) => r.name;
  t.addEventListener("lr-sort-request", (e) => {
    console.log("sort proposed", e.detail.sortKey, e.detail.sortDir);
    // Call e.preventDefault() here to veto the transaction.
  });
  t.addEventListener("lr-sort", (e) =>
    console.log("sort committed", e.detail.sortKey, e.detail.sortDir)
  );
  t.addEventListener("lr-row-activate", (e) =>
    console.log("activated", e.detail.row)
  );
</script>
```

**Known gotchas:**

- Sorting toggles `asc`/`desc`; consumers own any third, unsorted state. Veto `lr-sort-request`
  to prevent state change and commit.
- `sortValue`/`cell` use column identity. In-place mutation (`t.columns[0].sortValue = …`)
  neither renders nor re-sorts; assign a new `columns` array.
- Single/multiple selection both use `selectedRowKeys`. No checkbox column is synthesized;
  implement bulk selection through `headerCell()`/`cell()`.
- Host `aria-label` (or native `ariaLabel`) names the internal `<table role="grid">`. An explicitly empty string suppresses the name. Whitespace-only values fall back to the caption. `caption: string = ''` supplies an
  optional `<caption>` (`caption` part), visible unless `caption-display="hidden"`; without a host
  label it also names the grid through `aria-labelledby`.
  Without either name, first render issues one development-only `console.warn`; production and
  unknown/unbundled runtimes stay silent.
- `revealColumnsLabel`/`columnsHideLabel` only label `[part='reveal-columns-button']`, which
  requires a `priority` column. Setting either without one is inert and issues the same one-time,
  development-only warning; production and unknown/unbundled runtimes stay silent.
- Headers and body rows each have one roving `tabindex="0"`. Left/Right/Home/End navigate headers;
  Up/Down/Home/End navigate rows. Down enters the body from a header; Up from the first row
  returns to the header. Enter/Space sort or activate. Priority-hidden columns are skipped.
- Set `row-activation` (`rowActivation: boolean = false`, reflected) when the application handles
  `lr-row-activate` to open or act on a record. Data rows gain a pointer cursor, advertise Enter
  and Space through `aria-keyshortcuts`, and keep their row semantics in the grid. Set
  `--lr-table-row-activation-bg` to theme the hover and keyboard-focus fill, which falls back
  to `--lr-table-row-hover-bg`. The option adds these affordances to the existing activation
  and selection behavior.
- `cell()` controls retain their actions. Delegated clicks/Enter/Space inspect the composed path
  for buttons, links, inputs, selects, textareas, summaries, media with controls, editable content,
  non-negative `tabindex`, or roles `button`, `checkbox`, `combobox`, `listbox`, `menu`, `menuitem`,
  `option`, `radio`, `separator`, `slider`, `spinbutton`, `switch`, `tab`, `textbox`.
  Open-shadow controls expose these semantics. Passive custom elements (formatters/badges) remain
  row activation surfaces; a hyphenated tag alone is not an exemption. Closed-shadow controls can
  opt out with `data-table-interactive` on their visible host.
- Fixed layout (explicit or resolved from `'auto'`) uses the first row, including headers, to
  determine widths when none are declared. Revealing priority columns through
  `[part='reveal-columns-button']` can therefore resize every column. Fixed layout ignores
  `columns[].minWidth`/`maxWidth` (auto layout honours `minWidth` via the header cell); declare `width` for a specific size.
- Skeletons cannot stabilize content-sized columns: default `table-layout: auto` placeholders
  lack intrinsic width, so arriving data re-measures columns as any data change can. Declare
  `columns[].width` or `layout="fixed"` for identical loading/loaded widths. Initial declarative
  loading is silent; each later transition into either loading appearance, including repeated
  cycles, appends localized loading text to the shared light-DOM polite sink. `base` exposes
  `aria-busy`; `loading` is an `aria-hidden` mirror, not a live region. Placeholders disable their
  own `<lr-skeleton>` announcements to avoid one announcement per row.
- `cellTitle` returning `''`/`undefined` omits `title`, preserving ancestor tooltips; inline editing
  also suppresses it. Some screen readers replace the cell's accessible name with `<td title>`
  rather than supplementing its content (also a caveat of `lr-stat`'s `exactValue`). Use it only
  to expand visible information, never as the sole source of information.
- To replace a persistent editor with an externally authoritative value, re-key its row (`rowKey`)
  or use transient `editTrigger: 'double-click'`. Otherwise text/number editors retain dirty
  drafts, while persistent selects re-apply refreshed selections (see `editTrigger`).

Its inner text inputs honour `--lr-form-control-touch-font-size-min` under touch density.

---
