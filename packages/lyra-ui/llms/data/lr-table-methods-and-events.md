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
`lr-selection-change` (frozen readonly `detail: { selectedRowKeys }`, not cancelable) when selection is
enabled — fired both from a row activation and from a `selectionMode` flip to `'single'` that coerces
an existing multi-row selection down to one key (skipped on the very first render, since an
already-inconsistent initial `selectionMode`/`selectedRowKeys` pairing is a starting state, not a
live transition), and from a `maxSelected` or `selectionMode` change trimming the selection to the
multiple-mode limit, `lr-filter-change`
(frozen readonly `detail: { query }`; `filterText` is a deprecated copy), and `lr-page-change` (frozen readonly `detail: { page, pageSize, offset }`) from the
filter/pagination surfaces, `lr-cell-input` (non-cancelable, `detail: { row, columnKey, rawValue,
value, valid, badInput, rangeUnderflow, rangeOverflow, stepMismatch }`) for live editor input and
rejected constrained numeric commits (including non-finite overflow), `lr-cell-edit` (`detail: {
row, columnKey, value }`) for editable columns, and `lr-column-resize` (`detail: { columnKey, width }`, `width` in CSS pixels) on every pointer or
keyboard resize step. These notifications are non-cancelable. A final pointer width or keyboard step
first proposes `lr-column-resize-request` with the same detail. Preventing the request preserves the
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
