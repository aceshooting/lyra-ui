import { isRuntimeArray } from '../../../internal/object-guards.js';
import { readOwnArrayLength } from '../../../internal/data-descriptors.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { LyraPaginationFormat } from '../pagination/pagination.class.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { live } from 'lit/directives/live.js';
import { styleMap } from '../../../internal/style-map.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly, nextId } from '../../../internal/a11y.js';
import { finiteCount, finiteInteger } from '../../../internal/numbers.js';
import { trueDefaultBooleanConverter, blankNumberConverter } from '../../../internal/converters.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { CollectionSourceTracker } from '../../../internal/collection-source-tracker.js';
import { readPersistedState, writePersistedState } from '../../../internal/persisted-state.js';
import { definePersistedProperty, isPersistedPropertyExplicitlySet } from '../../../internal/persisted-restore.js';
import { styles } from './table.styles.js';
import { chevronIcon, closeIcon, sortIcon } from '../../../internal/icons.js';
import { pageSizeChoices } from '../../../internal/page-size.js';
import { literalSetConverter, trueDefaultSpellcheckConverter as spellcheckConverter } from '../../../internal/converters.js';
import { captureFocusContinuity } from '../../../internal/active-element.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { rowAttributes as applyRowAttributes } from './table-row-attributes.js';
import { optionalSizeConverter, type LyraLabelDisplay, type LyraSize } from '../../../internal/variants.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { renderDataState } from '../../../internal/data-state-renderer.js';
import {
  DEFAULT_SKELETON_ROWS, TABLE_OVERRIDE_MESSAGE_KEYS, MAX_SKELETON_ROWS, MAX_PAGE_SIZE,
  MAX_TABLE_COLLECTION_ENTRIES, MAX_TABLE_ROWS, MISSING_ACCESSIBLE_NAME_WARNING,
  INERT_PRIORITY_COLUMN_CONFIG_WARNING, REJECTED_ROW_ATTRIBUTE_WARNING, normalizeRowAttributes, admitSnapshot,
  keySet, storedKeySetFacade, isCompactEmptySize, TABLE_LAYOUT, TABLE_STACK, TABLE_STACK_LAYOUT,
  TABLE_STACK_HEADER, TABLE_CAPTION_DISPLAY, TABLE_PAGINATION_FORMAT, TABLE_SELECTION_MODE,
  TABLE_EXPANSION_MODE, TABLE_SORT_MODE, TABLE_SCROLL_MODE, TABLE_PAGINATION_MODE, TABLE_LOADING_APPEARANCE,
  TABLE_SORT_DIRECTION, stickyDirection, columnWrap, sanitizeCellStyle, normalizedEditTrigger, encodeKey,
  type TableLoadingAppearance, type OwnedAnimationFrame, type TableSelectionMode, type TableExpansionMode,
  type TableSortMode, type TableSortIndicators, type TableScrollMode, type TableSortDirection, type TableStackMode,
  type TableStackLayout, type TableStackHeader, type TableRowAttributes, type TableGroupFooter,
  type TableColumn, type LyraTableEventMap
} from './table-support.js';
import { TableView, sameGroupKey } from './table-view.js';
import { TableGeometry } from './table-geometry.js';
import { TableNavigation } from './table-navigation.js';
import { TableEditing } from './table-editing.js';
import { TableResize } from './table-resize.js';
import { readCellStyle, callbackLabel, renderBarCell, renderCellContent } from './table-cells.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_dataGridToggleRow, LYRA_DEFAULT_noColumns, LYRA_DEFAULT_resizeColumn, LYRA_DEFAULT_showAllColumns, LYRA_DEFAULT_showFewerColumns, LYRA_DEFAULT_tableAdditionalColumns, LYRA_DEFAULT_tableEditCell, LYRA_DEFAULT_tableEditCellInRow, LYRA_DEFAULT_tableFilterLabel, LYRA_DEFAULT_tableFilterPlaceholder, LYRA_DEFAULT_tableLoading, LYRA_DEFAULT_tableLoadingMore, LYRA_DEFAULT_tableRowLimit, LYRA_DEFAULT_tableRowTotal } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_details, LYRA_DEFAULT_loadMore, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_noMatches, LYRA_DEFAULT_resizeValuePixels, LYRA_DEFAULT_retry, LYRA_DEFAULT_tableLoadFailed, LYRA_DEFAULT_viewerSearchMatchCount } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type { TableLoadingAppearance, TableEdgeAlign, TableColumnEditTrigger, TableColumnEditOption, TableSelectionMode, TableExpansionMode, TableSortMode, TableSortIndicators, TableScrollMode, TableSortDirection, TableStackMode, TableStackLayout, TableStackHeader, TableRowAttributes, TableRowAttributeValue, TableGroupFooter, TableColumnWrap, TableSortRequestDetail, TableSortCommitDetail, TableSortDetail, TableColumn, LyraTableEventMap } from './table-support.js';
/** Bounded client projection used by a bare table. Pagination keeps every row reachable while
 * avoiding an unbounded row-by-column DOM allocation. */
const DEFAULT_PAGE_SIZE = 100;
/** One shared declaration map for every cell with no style of its own. */
const EMPTY_CELL_STYLE: Readonly<Record<string, string>> = Object.freeze({});

/**
 * `<lr-table>` — a sort/select-aware data table. Sorting is a cancelable request followed by a
 * committed `lr-sort` (client mode reorders rows; server mode leaves order to the caller);
 * selection and expansion are opt-in and self-managed; a failed load keeps the grid's context
 * through `error`, its slot and `lr-retry-request`. Behavior, precedence rules and examples:
 * `llms/data/lr-table.md`.
 *
 * @customElement lr-table
 * @event lr-sort-request - Cancelable sort proposal. Frozen readonly
 *   `detail: { phase: 'request', sortKey, sortDir }`. Vetoing it leaves sort state and rows
 *   unchanged and suppresses `lr-sort`. A listener that replaces the columns or sets a different
 *   sort also retires the proposal.
 * @event lr-sort - Accepted sort transaction. Frozen readonly
 *   `detail: { phase: 'commit', sortKey, sortDir }`. Client mode also updates `sortKey`/`sortDir`;
 *   server mode leaves them controlled while reporting the accepted proposal.
 * @event lr-row-activate - A row was activated by pointer or Enter/Space. `detail: { row }`.
 *   If a listener replaces the row model or selection, the activation leaves that selection in place.
 * @event lr-load-more - The "load more" control was activated while `loadingMore` is false.
 * @event lr-retry-request - Cancelable retry proposal before the default retry action. `detail: null`.
 *   The built-in `[part='retry-button']` was activated, only rendered while
 *   `error` is set. Cancelable: the default action clears `error`; `preventDefault()` leaves it
 *   set instead.
 * @event lr-priority-columns-visibility-change - `priorityColumnsVisible` was toggled by
 *   `[part='reveal-columns-button']`. Frozen readonly `detail: { visible: boolean }`.
 * @event lr-row-expand-request - Cancelable proposal before a self-managed expansion change.
 *   Frozen readonly `detail: { row, rowKey, expanded }`, where `expanded` is the state being
 *   proposed. Emitted only while `expansionMode` is `'single'` or `'multiple'`; vetoing it skips
 *   the built-in `expandedRowKeys` write and suppresses the following `lr-row-expand-toggle`,
 *   leaving the row's expansion fully controlled.
 * @event lr-row-expand-toggle - The row-expand chevron was activated.
 *   Frozen readonly `detail: { row, rowKey, expanded }`, where `expanded` is the state the
 *   activation resolves to. Fired only when `expandedContent` is set and the row passes
 *   `canExpand`. Under the default `expansionMode: 'none'` it does not itself mutate
 *   `expandedRowKeys` — the consumer updates it and passes the new value back in. Under a
 *   self-managed mode it follows an unvetoed `lr-row-expand-request` and the write has already
 *   landed, so a listener reading `expandedRowKeys` sees the new state. `'single'` additionally
 *   fires it once with `expanded: false` for the row it just closed to make room, immediately
 *   before the accepted one, so a host mirroring open rows from this event alone stays correct —
 *   with one boundary: a displaced row that is filtered or paged out of view has no `row` object
 *   to describe, so that case is reported only through `expandedRowKeys`. The `'single'` coercion
 *   that runs when `expansionMode` itself becomes `'single'` reports through `expandedRowKeys`
 *   alone for the same reason — a key that matches no rendered row cannot carry a `row`.
 * @event lr-selection-change - Opt-in row selection changed, from a row activation or from a
 *   `selectionMode` flip to `'single'` coercing an existing multi-row selection down to one key,
 *   or from a `maxSelected` or `selectionMode` change trimming it to the multiple-mode limit.
 *   Frozen readonly `detail: { selectedRowKeys: readonly K[] }` — `readonly (string | number)[]` on an
 *   unparameterized table, the default `K`. Not cancelable in either case: it announces a
 *   selection that has already changed rather than proposing one.
 * @event lr-filter-change - The filter field changed. Frozen readonly `detail: { filterText }`.
 * @event lr-before-page-change - Cancelable page proposal from the nested pager, fired on the host
 *   before `lr-page-change`. Frozen readonly `detail: { page, pageSize, offset }`: `page` is
 *   one-based, like `page` itself and `<lr-pagination>`, and `offset` is `(page - 1) * pageSize`,
 *   the zero-based index of the page's first row. The nested pager's own event of this name stops
 *   inside the shadow root, so one page action reaches a document listener once, targeted at the
 *   table. Vetoing it keeps `page` and suppresses `lr-page-change`. A page-size selector choice
 *   (`pageSizeOptions`) is proposed through this same event, with the chosen `pageSize` and the
 *   `page` that keeps the current first row in view; vetoing it keeps both and restores the selector.
 * @event lr-page-change - A pagination control requested a page. Frozen readonly `detail: { page, pageSize, offset }`,
 *   all three always present (the same shape as `lr-before-page-change` and `<lr-pagination>`);
 *   `page` is one-based and `offset` is `(page - 1) * pageSize`. Also fired for an accepted
 *   page-size selector choice, carrying the new `pageSize` and its remapped `page`.
 * @event lr-cell-edit - An inline editor committed a value. `detail: { row, columnKey, value }`.
 * @event lr-column-resize-request - Cancelable proposal before accepting a keyboard resize or
 *   final pointer drag width. `detail: { columnKey, width }`. Vetoing discards the proposal or drag preview.
 * @event lr-column-resize - Non-cancelable live pointer preview or accepted resize notification.
 *   `detail: { columnKey, width }`, with width in CSS pixels. Use `lr-column-resize-request` to veto.
 * @event {FocusEvent} focus - Re-dispatched from the internal filter/cell-editor native inputs' own `focus` —
 *   bubbling and composed (unlike the native event, which is neither).
 * @event {FocusEvent} blur - Re-dispatched from the internal filter/cell-editor native inputs' own `blur`, for
 *   the same reason as `focus`.
 * @csspart bar-cell - Flex wrapper of a `barValue` cell's content and bar.
 * @csspart bar-value - The cell's own content inside a `barValue` cell.
 * @csspart bar - The decorative `aria-hidden` bar track of a `barValue` column.
 * @csspart bar-fill - The bar's filled portion, sized by the value's share of the column maximum.
 * @cssprop [--lr-table-bar-color=var(--lr-color-brand)] - Bar fill colour.
 * @cssprop [--lr-table-bar-track-color=var(--lr-color-surface-container)] - Bar track colour.
 * @cssprop [--lr-table-bar-thickness=var(--lr-space-s)] - Bar thickness.
 * @cssprop [--lr-table-bar-radius=var(--lr-radius-pill)] - Bar corner radius.
 * @cssprop [--lr-table-bar-min-inline-size=var(--lr-space-2xl)] - Minimum bar track length.
 * @csspart base - The root wrapper around the `<table>` and its footer controls.
 * @csspart table - The `<table role="grid">` element.
 * @csspart caption - The `<caption>` element, rendered only when `caption` is set; visually hidden under `caption-display="hidden"`.
 * @csspart head - The `<thead>` element; not rendered while `without-header-row` is set.
 * @csspart header-cell - Each `<th>` header cell.
 * @csspart resize-handle - The focusable separator used to resize a `resizable` column. Its
 *   numeric ARIA range remains in CSS pixels while `aria-valuetext` reports the current value
 *   through the effective locale. Not displayed while the table is stacked, where column widths do
 *   not apply.
 * @csspart row - Each body `<tr>`.
 * @csspart cell - Each body `<td>`, or `<th scope="row">` for a `rowHeader` column (which also
 *   carries `[data-row-header]`). An `editTrigger: 'double-click'` column's resting (not
 *   currently editing) cell additionally carries `[data-editable]` and its own `tabindex="-1"`
 *   roving-focus stop.
 * @csspart cell-label - The visible column caption a stacked body cell shows before its value
 *   (`stack` is `always`, or `auto` below the breakpoint); hidden from assistive technology, which
 *   already reads the column header.
 *
 * Reserved part names: every `@csspart` listed here is the table's own, so a `cellPart(row)` result
 * must not reuse one (`cell-label` included) -- a development build warns once per colliding name.
 * Prefix your own names (`cell-archived`, `cell-muted`).
 * @cssprop [--lr-table-row-header-font-weight=inherit] - Font weight of a `rowHeader` column's body cells.
 * @cssprop [--lr-table-border=var(--lr-border-width-thin) solid var(--lr-color-border-subtle)] - Border
 *   shorthand of the outer frame (`[part='base']`); `none` drops it. Row and header rules keep
 *   their own colour tokens.
 * @cssprop [--lr-table-cell-line-height=inherit] - Line height of body cells; header and footer cells
 *   keep the inherited value.
 * @cssprop [--lr-table-header-text-transform=inherit] - Header label casing.
 * @cssprop [--lr-table-header-letter-spacing=inherit] - Header label tracking.
 * @cssprop --lr-table-sort-icon-color - Sort glyph color. Unset, the active glyph inherits the header color and the inactive glyph is muted.
 * @cssprop [--lr-table-sort-icon-vertical-align=middle] - `vertical-align` of the header sort icon
 *   against the label text, e.g. `text-bottom` or a length such as `-0.125em`.
 * @cssprop --lr-form-control-touch-font-size-min - Minimum font size of the inner text inputs under touch density.
 * @cssprop [--lr-table-stack-breakpoint=var(--lr-size-36rem)] - Allocation below which `stack="auto"` stacks rows.
 * @cssprop [--lr-table-stack-label-inline-size=40%] - Inline size of a stacked cell's caption; the value flows after it.
 * @csspart cell-link - The real anchor wrapping a body cell's resting content while the column's
 *   `href(row)` returns a safe URL. It carries the column's `target` and a guarded `rel`.
 * @csspart cell-content - The `display: block` wrapper around a body cell's resting content,
 *   rendered only for a column that defines `cellPart(row)`; it also carries every part name that
 *   callback returns, for per-row styling of `cell()` output from outside the shadow root.
 *   Cell templates can use `.lr-visually-hidden` for screen-reader-only text with or without a wrapper.
 * @csspart row-total-cell - Each body row's trailing `<td>` holding `rowTotal(row)`, rendered only
 *   when `rowTotal` is set. The corresponding footer-row cell (holding `grandTotal`) is a
 *   `footer-cell` instead, matching every other footer cell.
 * @csspart foot - The `<tfoot>`, only rendered when at least one column defines `footer`.
 * @csspart footer-row - The single footer row.
 * @csspart footer-cell - A single footer cell.
 * @csspart group-footer - A group's subtotal row, rendered after the group's last row only when
 *   `groupBy` and `groupFooter` are both set.
 * @csspart group-footer-cell - A single cell of a group's subtotal row.
 * @csspart cell-editor - Inline text, numeric or select editor. Numeric editors compose a localized
 *   spinbutton when browser and component number formats differ. Shown after a double-click on an
 *   `editTrigger: 'double-click'` cell, and rendered persistently in every body cell of an
 *   `editTrigger: 'always'`
 *   column.
 * @csspart more-button - The "load more" control, shown when `hasMore` is true. Remains mounted
 *   and focusable while `loadingMore` exposes its busy, unavailable state.
 * @csspart sort-icon - The direction indicator in a sortable header cell.
 * @csspart sort-icon-active - The active direction chevron; also carries sort-icon.
 * @csspart sort-icon-inactive - The muted bidirectional indicator when sortIndicators is all; also carries sort-icon.
 * @csspart reveal-columns-button - The button that toggles `priority`-hidden columns back into view.
 *   Its visible name is the constant `tableAdditionalColumns` string; `aria-expanded` carries the
 *   state and the state-specific action label is its tooltip.
 * @csspart expand-toggle-cell - Each body row's leading chevron-toggle cell, rendered only
 *   when `expandedContent` is set. Its column header uses `header-cell` and a localized name.
 * @csspart row-expand-toggle - The `<button>` inside `expand-toggle-cell`,
 *   absent for a row that fails `canExpand`; it inherits the table's typography.
 * @csspart row-expand-icon - The 1em chevron icon inside `row-expand-toggle`.
 * @csspart expanded-row - The full-width panel `<tr>` rendered beneath a
 *   row whose key is in `expandedRowKeys`. Carries `data-expanded-row-key`, not `data-row-key`:
 *   it is a sibling of the data row, so repeating that attribute would make every
 *   `[data-row-key]` query resolve two elements per open row.
 * @csspart expanded-cell - The single `colspan`-spanning `<td>` inside
 *   `expanded-row`, containing `expandedContent(row)`. Resolved from script by
 *   `expandedContentElement(rowKey)`.
 * @csspart group-row - A non-focusable group header row, omitted while `groupHeaders` is `false`.
 * @csspart group-cell - The full-width group header cell.
 * @csspart filter - The optional row-filter input.
 * @csspart filter-label - The `<label>` wrapping the filter input.
 * @csspart filter-clear - The button that clears the filter field, replacing the native
 *   search-cancel glyph suppressed by this field's own reset; rendered only while it has a value.
 * @csspart loading - The loading-state wrapper. Under `loadingAppearance="spinner"` (the default)
 *   it is the visible block holding the spinner; under `"skeleton"` it is the visually-hidden
 *   aria-hidden announcement mirror, since the placeholder rows are the visible affordance. It is
 *   never itself live; post-mount loading announcements use the shared light-DOM polite sink.
 * @csspart skeleton - Each `<lr-skeleton>` placeholder inside a `loadingAppearance="skeleton"`
 *   body cell. Its rows and cells reuse the ordinary `row`/`cell`/`row-total-cell` parts (that
 *   is what keeps them geometrically identical to real rows), so this is the part to target for
 *   the placeholder's own look — e.g. `::part(skeleton) { --lr-skeleton-h: 2em; }`.
 * @csspart pagination - The optional pagination component.
 * @csspart pagination-summary - The nested pager's item-range summary (`pagination-with-summary`).
 * @csspart pagination-controls - The nested pager's previous/pages/next control group.
 * @csspart pagination-pages - The nested pager's numbered page list (`pagination-format="standard"`).
 * @csspart pagination-page - One numbered page control (`pagination-format="standard"`).
 * @csspart pagination-page-current - Also carried by the applied page control.
 * @csspart pagination-page-field - The compact page input and page-count wrapper.
 * @csspart pagination-page-input - The compact page-jump input.
 * @csspart pagination-page-count - The compact total page count after the input.
 * @csspart pagination-button - Every page, ellipsis and navigation control of the nested pager.
 * @csspart pagination-page-size - The nested pager's page-size `<select>`, rendered only while
 *   `pageSizeOptions` is non-empty.
 * @csspart row-limit - Localized notice when the assigned row collection exceeds `maxRows`.
 * @csspart empty - The built-in `<lr-empty>` host, in all three empty states (no columns
 *   configured, no rows at all, and filtered/paginated down to zero rows). The two data-empty
 *   states render it as the `empty` slot's fallback, so it disappears once that slot is filled.
 *   Note that the no-columns and no-rows states return the empty element as the shadow root's own
 *   root, with no `[part='base']` wrapper around it — `::part(base)` does not apply in those two
 *   states, only in the filtered-to-zero one.
 * @csspart empty-base - Exported from the built-in `<lr-empty>`'s own `base` part.
 * @csspart empty-icon - Exported from the built-in `<lr-empty>`'s `icon` part.
 * @csspart empty-heading - Exported from the built-in `<lr-empty>`'s `heading` part.
 * @csspart empty-description - Exported from the built-in `<lr-empty>`'s `description` part.
 * @csspart empty-actions - Exported from the built-in `<lr-empty>`'s `actions` part.
 * @csspart error-row - The single full-width `<tr>` that replaces the row content while `error` is
 *   set. Present only in the in-grid branch: when `columns` is empty there is no grid to keep
 *   mounted, so the failed-load content renders standalone and neither this part nor `error-cell`
 *   exists.
 * @csspart error-cell - The `<td>` inside `[part='error-row']`, spanning every column, that holds
 *   the failed-load content.
 * @csspart error - The built-in `<lr-empty>` host rendered in the row body while `error` is set.
 *   Unlike `[part='empty']`'s no-rows branches, its surrounding `<thead>`, filter, and pagination
 *   stay mounted rather than being replaced along with it.
 * @csspart error-base - Exported from the built-in error `<lr-empty>`'s own `base` part.
 * @csspart error-icon - Exported from the built-in error `<lr-empty>`'s `icon` part.
 * @csspart error-heading - Exported from the built-in error `<lr-empty>`'s `heading` part.
 * @csspart error-description - Exported from the built-in error `<lr-empty>`'s `description` part.
 * @csspart error-actions - Exported from the built-in error `<lr-empty>`'s `actions` part; wraps
 *   `retry-button`.
 * @csspart retry-button - The built-in retry control rendered into the error state's `actions`.
 * @slot empty - Replaces the built-in empty state on the two *data*-empty branches (no rows at
 *   all, and filtered/paginated down to zero). Left unfilled, the built-in `[part='empty']`
 *   `<lr-empty>` renders as this slot's fallback content. The no-columns branch renders its own
 *   `emptyColumnsHeading` state and is not slot-replaceable.
 * @slot error - Replaces the built-in failed-load state, including its retry button, while `error`
 *   is set. Left unfilled, the built-in `[part='error']` `<lr-empty>` renders as this slot's
 *   fallback content.
 * @cssprop [--lr-table-cell-editor-border-color=var(--lr-color-border)] - Resting border color of inline cell editors.
 * @cssprop [--lr-table-cell-editor-focus-border-color=var(--lr-color-brand)] - Border color of an inline editor with visible focus.
 * @cssprop [--lr-table-cell-editor-radius=var(--lr-radius-xs)] - Corner radius of inline cell editors.
 * @cssprop --lr-table-row-hover-bg - Hover background of the row.
 * @cssprop --lr-table-row-activation-bg - Hover and keyboard-focus background when row-activation is enabled. Falls back to the row hover background.
 * @cssprop --lr-table-row-active-bg - Active background of the row.
 * @cssprop --lr-table-sortable-header-hover-bg - Hover background of the sortable header.
 * @cssprop --lr-table-sortable-header-active-bg - Active background of the sortable header.
 * @cssprop [--lr-table-control-hover-bg=var(--lr-color-brand-quiet)] - Hover background of the
 *   filter field, editable cells and cell editor, row-expand toggle, more button and
 *   reveal-columns button.
 * @cssprop --lr-table-control-active-bg - Pressed background of the same controls. Defaults to the
 *   hover background mixed by the press step.
 * @cssprop [--lr-table-resize-min-width=var(--lr-size-3rem)] - Default minimum width for a
 *   resizable column without an explicit pixel `minWidth`. Inherits from theme ancestors.
 * @cssprop [--lr-table-resize-handle-opacity=0.12] - Hover/focus opacity of the resize handle.
 *   Legacy shared-state hook; inherits from theme ancestors.
 * @cssprop [--lr-table-resize-handle-hover-bg=var(--lr-color-brand)] - Resize-handle hover/focus background.
 * @cssprop [--lr-table-resize-handle-hover-opacity=var(--lr-table-resize-handle-opacity,0.12)] - Resize-handle hover/focus opacity.
 * @cssprop [--lr-table-resize-handle-active-bg=var(--lr-table-resize-handle-hover-bg,var(--lr-color-brand))] - Resize-handle pressed background.
 * @cssprop [--lr-table-resize-handle-active-opacity=calc(var(--lr-table-resize-handle-hover-opacity,var(--lr-table-resize-handle-opacity,0.12))*2)] - Resize-handle pressed opacity.
 * @cssprop [--lr-table-cell-color=inherit] - Text colour of body cells; inherits the host's own
 *   colour by default.
 * @cssprop [--lr-table-cell-link-color=var(--lr-color-brand)] - Colour of an anchor returned from a
 *   column's `cell(row)`. Such an anchor renders inside this component's shadow root, so page CSS
 *   cannot reach it and `::part()` cannot select past the first compound selector to reach it
 *   either; without this hook it computes to the UA default link blue. Set `revert` for the UA
 *   default.
 * @cssprop [--lr-table-cell-link-hover-color=var(--lr-table-cell-link-color,var(--lr-color-brand))] -
 *   Colour of that anchor on hover and `:focus-visible`, which also thicken its underline.
 * @cssprop [--lr-table-cell-link-font-weight=inherit] - Font weight of that anchor.
 * @cssprop [--lr-table-cell-link-text-decoration=revert] - `text-decoration` of that anchor; `revert`
 *   keeps the UA underline, `none` removes it.
 * @cssprop [--lr-table-cell-link-hover-font-weight=var(--lr-table-cell-link-font-weight,inherit)] - Font
 *   weight of that anchor on hover, `:focus-visible` and press.
 * @cssprop [--lr-table-cell-link-hover-text-decoration=var(--lr-table-cell-link-text-decoration,revert)] -
 *   `text-decoration` of that anchor on hover, `:focus-visible` and press (the underline still thickens).
 * @cssprop [--lr-table-filter-height=var(--lr-input-control-min-height,auto)] - Minimum block size of the
 *   built-in `filterable` field; honours `--lr-input-control-min-height` so it lines up with `lr-input`.
 * @cssprop [--lr-table-filter-font-size=inherit] - Font size of the built-in filter field.
 * @cssprop [--lr-table-filter-wrap=nowrap] - `flex-wrap` of the filter row. Set `wrap` with
 *   `--lr-table-filter-basis` to stack the field under its label text at narrow widths.
 * @cssprop [--lr-table-filter-basis=0%] - Preferred inline size of the filter field (its flex basis);
 *   the point at which a `wrap` row drops the field onto its own line.
 * @cssprop [--lr-table-caption-text-transform=inherit] - Text transformation of the caption.
 * @cssprop [--lr-table-caption-letter-spacing=inherit] - Letter spacing of the caption.
 * @cssprop [--lr-table-caption-font-size=inherit] - Font size of the `caption`.
 * @cssprop [--lr-table-caption-font-weight=inherit] - Font weight of the `caption`.
 * @cssprop [--lr-table-caption-color=inherit] - Text colour of the `caption`.
 * @cssprop [--lr-table-caption-text-align=revert] - Alignment of the `caption`; `revert` keeps the UA
 *   centring, `start` aligns it with the first column.
 * @cssprop [--lr-table-caption-padding=0] - Padding of the `caption`.
 * @cssprop [--lr-table-reveal-columns-min-size=0] - Minimum inline and block size of the
 *   reveal-columns button, for a larger touch target.
 * @cssprop [--lr-table-header-bg=var(--lr-table-surface,var(--lr-color-surface))] - Background of a header
 *   cell, including a sticky one. The sorted header's own `--lr-table-header-sorted-bg` still wins.
 * @cssprop [--lr-table-header-border-color=var(--lr-table-cell-border-color,var(--lr-color-border-subtle))] -
 *   Colour of the rule under a header cell, distinct from the body-row rules.
 * @cssprop [--lr-table-group-footer-bg=transparent] - Background of group subtotal cells. A `sticky`
 *   column's subtotal cell falls back to `--lr-table-surface` instead, so cells scrolled under it stay hidden.
 * @cssprop --lr-table-group-footer-padding - Padding shorthand for group subtotal cells. Defaults to
 *   compact cell padding with a tighter block inset in stacked mode.
 * @cssprop [--lr-table-group-bg=var(--lr-color-surface-raised)] - Background of a group-header cell.
 * @cssprop [--lr-table-more-button-bg=none] - Resting fill of the "load more" button; hover and press
 *   keep their own fills.
 * @cssprop [--lr-table-reveal-columns-bg=none] - Resting fill of the reveal-columns button.
 * @cssprop [--lr-table-expanded-cell-bg=var(--lr-table-surface,var(--lr-color-surface))] - Fill of an expanded detail cell.
 * @cssprop [--lr-table-pagination-padding=0] - Padding shorthand of the optional pagination footer.
 * @cssprop [--lr-table-more-button-hover-bg=var(--lr-table-control-hover-bg,var(--lr-color-brand-quiet))] -
 *   Hover fill of the "load more" button and basis for its derived press fill.
 * @cssprop [--lr-table-reveal-columns-hover-bg=var(--lr-table-control-hover-bg,var(--lr-color-brand-quiet))] -
 *   Hover fill of the reveal-columns button and basis for its derived press fill.
 * @cssprop [--lr-table-more-button-border=var(--lr-border-width-thin) solid var(--lr-color-border)] - Shorthand for the "load more" button's block-start rule.
 * @cssprop [--lr-table-reveal-columns-border=var(--lr-border-width-thin) solid var(--lr-color-border)] - Shorthand for the reveal-columns button's block-start rule.
 * @cssprop [--lr-table-header-cell-padding=var(--lr-table-cell-padding, var(--lr-space-s))] - Padding of header cells.
 * @cssprop --lr-table-header-white-space - Header text wrapping. Defaults to nowrap in a table and normal in stacked layout.
 * @cssprop [--lr-table-cell-padding=var(--lr-space-s)] - Padding of a header cell, a body cell, and
 *   the row-total cell.
 * @cssprop [--lr-table-cell-padding-compact=var(--lr-space-xs) var(--lr-space-s)] - Padding of a
 *   group-header cell and a footer cell, which default to a tighter block/inline shorthand than
 *   `--lr-table-cell-padding` rather than sharing it outright.
 * @cssprop --lr-table-row-height - Minimum header, body and footer row height. Overrides the optional
 *   --lr-theme-table-row-height minimum; 24px and density target floors still apply. Unset rows remain content-driven.
 * @cssprop --lr-table-row-min-height - Shared minimum row height supplied by the theme. The
 *   component's --lr-table-row-height override takes precedence.
 * @cssprop [--lr-table-font-size=inherit] - Font size of the `<table>` element and, through normal
 *   inheritance, every cell inside it. The rest of the font shorthand (family, weight, etc.) keeps
 *   inheriting from the host regardless of this override.
 * @cssprop [--lr-table-surface=var(--lr-color-surface)] - Surface of the frame, resting and striped rows,
 *   sticky header and columns, expanded rows and footer. One declaration recolours the table in every
 *   row state; the selected and hovered fills stay their own tokens.
 * @cssprop [--lr-table-radius=var(--lr-radius-container)] - Corner radius of the frame. The frame clips
 *   its painted content to it in `self` mode and in `auto` mode while content fits.
 * @cssprop [--lr-table-max-height=none] - Cap on the scroll container's block size, past which the
 *   table body scrolls.
 * @cssprop [--lr-table-heat-tint-lo=var(--lr-color-brand-quiet)] - Low endpoint of the heat-tint
 *   ramp used by `heatValue` columns. Inherits from theme ancestors.
 * @cssprop [--lr-table-heat-tint-hi=var(--lr-color-brand)] - High endpoint of the heat-tint ramp
 *   used by `heatValue` columns. Each tinted cell chooses black or white text from the mixed
 *   background luminance. Explicit cellStyle foregrounds take precedence. Inherits from theme ancestors.
 * @cssprop [--lr-table-heat-t] - This cell's position on the heat-tint ramp, as a percentage
 *   string. Set inline by the component on each `[data-heat]` cell; not consumer-settable.
 * @cssprop [--lr-table-row-selected-bg=var(--lr-color-brand-quiet)] - Background of a row whose
 *   `aria-selected` is `true`, including that row's own `sticky` column cell -- a sticky cell
 *   otherwise paints its own opaque surface and would hide the selected fill. Shadow Parts forbids
 *   an attribute selector after `::part()`, so `::part(row)[aria-selected]` is invalid CSS and the
 *   selected row could otherwise only be restyled by hijacking the library-wide
 *   `--lr-color-brand-quiet` token.
 * @cssprop [--lr-table-row-stripe-bg=transparent] - Background of alternating body rows, including
 *   each row's own `sticky` column cell. The token is read only on rows carrying the internal
 *   stripe marker, so it can be set on the table or an ancestor without affecting group, expanded,
 *   hover, or selected rows.
 * @cssprop [--lr-table-header-sorted-bg=var(--lr-table-header-bg, var(--lr-table-surface, var(--lr-color-surface)))] - Background of the currently-sorted column's
 *   header cell (`[aria-sort]` other than `none`), including a `sticky` column's own header cell.
 *   Same rationale as `--lr-table-row-selected-bg`: `::part(header-cell)[aria-sort]` is invalid CSS,
 *   so this token is the supported way to recolor the sorted header without hijacking a
 *   library-wide token.
 * @cssprop [--lr-table-header-sorted-color=var(--lr-table-header-color, inherit)] - Text color of the
 *   currently-sorted column's header cell; falls back to the resting header color.
 * @cssprop [--lr-table-header-color=inherit] - Text color of every header cell at rest.
 * @cssprop [--lr-table-header-font-size=inherit] - Font size of every header cell.
 * @cssprop [--lr-table-header-font-weight=var(--lr-font-weight-semibold)] - Font weight of every header cell.
 * @cssprop [--lr-table-cell-border-color=var(--lr-color-border-subtle)] - Color of the rules between
 *   rows: the header cell's bottom rule, every body, group, total, expansion and footer cell rule,
 *   and the seam beside a `sticky` column. The outer frame keeps its own edge.
 * @cssprop [--lr-table-sticky-offset=0] - Distance a `sticky` column pins from the inline edge.
 *   Measured and set inline per column by the component so multiple sticky columns stack instead
 *   of overlapping; falls back to `0` for the first one, or before the first measurement pass.
 * @cssprop [--lr-table-sticky-header-offset=0] - Distance the sticky header row pins below the top
 *   (block-start) edge of the page or outer scroller, such as the height of an app shell's own
 *   sticky top bar. Applies under `scroll-mode="page"`, and under `"auto"` while the table keeps
 *   page flow; a table that scrolls itself (`"self"`, or `"auto"` containing overflow) pins its
 *   header at its own scrollport's edge, which no outer bar can cover, so the offset is ignored.
 * @cssprop [--lr-table-sticky-footer-offset=0] - The same inset at the bottom (block-end) edge for
 *   the sticky footer row of `columns[].footer`, in the same scroll modes.
 * @cssprop [--lr-theme-scrollbar-width=auto] - Opt-in theme-level scrollbar width honored by the
 *   `base` scroll container; unset, renders identically to before. Set on `:root` or any ancestor
 *   to retune every internal scroll container in the library at once.
 * @cssprop [--lr-theme-scrollbar-gutter=auto] - Opt-in theme-level scrollbar gutter honored by the
 *   `base` scroll container; see `--lr-theme-scrollbar-width`.
 * @cssprop [--lr-theme-scrollbar-color=auto] - Opt-in theme-level `scrollbar-color` (thumb then
 *   track) honored by the `base` scroll container; see `--lr-theme-scrollbar-width`.
 * @status stable
 * @since 4.0.0
 */
export class LyraTable<T = unknown, K extends string | number = string | number> extends LyraElement<
  LyraTableEventMap<T, K>
> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    clear: LYRA_DEFAULT_clear,
    dataGridToggleRow: LYRA_DEFAULT_dataGridToggleRow,
    details: LYRA_DEFAULT_details,
    loadMore: LYRA_DEFAULT_loadMore,
    loading: LYRA_DEFAULT_loading,
    noColumns: LYRA_DEFAULT_noColumns,
    noData: LYRA_DEFAULT_noData,
    noMatches: LYRA_DEFAULT_noMatches,
    resizeColumn: LYRA_DEFAULT_resizeColumn,
    resizeValuePixels: LYRA_DEFAULT_resizeValuePixels,
    retry: LYRA_DEFAULT_retry,
    showAllColumns: LYRA_DEFAULT_showAllColumns,
    showFewerColumns: LYRA_DEFAULT_showFewerColumns,
    tableAdditionalColumns: LYRA_DEFAULT_tableAdditionalColumns,
    tableEditCell: LYRA_DEFAULT_tableEditCell,
    tableEditCellInRow: LYRA_DEFAULT_tableEditCellInRow,
    tableFilterLabel: LYRA_DEFAULT_tableFilterLabel,
    tableFilterPlaceholder: LYRA_DEFAULT_tableFilterPlaceholder,
    tableLoadFailed: LYRA_DEFAULT_tableLoadFailed,
    tableLoading: LYRA_DEFAULT_tableLoading,
    tableLoadingMore: LYRA_DEFAULT_tableLoadingMore,
    tableRowLimit: LYRA_DEFAULT_tableRowLimit,
    tableRowTotal: LYRA_DEFAULT_tableRowTotal,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, srOnly];

  private readonly view = new TableView<T>(
    this, () => this.effectiveLocale, () => this.normalizedPageSize, () => this.appliedPage,
  );
  readonly #navigation = new TableNavigation<T>(this, this.view, {
    stacked: () => this.stacked,
    firstSelectedKey: () => this._selectedKeys.values().next().value,
    retainsRowsDuringLoad: () => this.retainsRowsDuringLoad,
    activateColumn: (key) => this.activateColumn(key),
    activateRow: (key) => this.activateRow(key),
    startEditing: (rowKey, columnKey) => this.#editing.startEditing(rowKey, columnKey),
  });
  readonly #geometry = new TableGeometry<T>(this, this.#navigation, (available) => {
    if (this.priorityToggleAvailable !== available) this.priorityToggleAvailable = available;
  });

  // @renderController TableEditing
  readonly #editing = new TableEditing<T>(this, this.view, this.#navigation, {
    locale: () => this.effectiveLocale,
    editorLabel: (column, rowName) => rowName === undefined
      ? this.localize('tableEditCell', undefined, { column })
      : this.localize('tableEditCellInRow', undefined, { column, row: rowName }),
    editingCell: () => this.editingCell,
    edit: (cell) => { this.editingCell = cell; },
    commit: (detail) => { this.emit('lr-cell-edit', detail); },
  });

  // @renderController TableResize
  private readonly resize = new TableResize<T>(this, this.view, {
    scheduleLayoutSync: () => this.scheduleLayoutSync(),
    resizeValueText: (width) => this.localize('resizeValuePixels', undefined, {
      value: getNumberFormat(this.effectiveLocale).format(Math.round(width)),
    }),
    resizeLabel: (label) => this.localize('resizeColumn', undefined, { label }),
    request: (detail, init) => this.emit('lr-column-resize-request', detail, init),
    notify: (detail) => { this.emit('lr-column-resize', detail); },
  });

  /** Commit schedules an update. Drag previews write directly to the DOM. */
  @state()
  private get resizedColumnWidths(): Map<string, number> {
    return this.resize.widths;
  }

  /** The value each snapshotting collection setter last received. */
  private readonly assignedSources = new CollectionSourceTracker();

  /** Whether assigning `value` to `name` is a rebind rather than a change: the exact value that
   *  property last received, or its current snapshot read back. Declarative hosts re-commit
   *  object and array bindings on every render. */
  // Increment before checking for rebinds and record the source only after publication. A reentrant
  // write wins even when it rebinds the current value.
  private isRebind(name: string, value: unknown, current: unknown): boolean {
    return this.assignedSources.isRebind(name, value, current);
  }

  private _columns: readonly TableColumn<T>[] = Object.freeze([]);
  private columnsAssignment = 0;
  /** Clone-owned readonly column-definition sequence, bounded to the first 10,000 source
   * positions. Blank keys and later duplicate keys are omitted (first valid occurrence wins)
   * before any header, cell, sort, focus, or event path. Column objects and callbacks retain their
   * identities; reassign the collection to update. */
  @property({ attribute: false })
  get columns(): readonly TableColumn<T>[] {
    return this._columns;
  }
  set columns(value: readonly TableColumn<T>[]) {
    const assignment = ++this.columnsAssignment;
    if (this.assignedSources.matches('columns', value, this._columns)) return;
    const previous = this._columns;
    const columns: TableColumn<T>[] = [];
    const byKey = new Map<string, TableColumn<T>>();
    let length = 0;
    try {
      if (Array.isArray(value)) {
        length = Math.min(readOwnArrayLength(value) ?? 0, MAX_TABLE_COLLECTION_ENTRIES);
      }
    } catch {
      length = 0;
    }
    for (let index = 0; index < length; index += 1) {
      let descriptor: PropertyDescriptor | undefined;
      try {
        descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      } catch {
        continue;
      }
      if (!descriptor || !('value' in descriptor)) continue;
      const column = descriptor.value as TableColumn<T>;
      try {
        const key = column?.key;
        if (typeof key !== 'string' || key.trim().length === 0 || byKey.has(key)) continue;
        byKey.set(key, column);
        columns.push(column);
      } catch {
        // A malformed definition cannot reserve its key or suppress a later valid definition.
      }
    }
    if (assignment !== this.columnsAssignment) return;
    this.assignedSources.record('columns', value);
    this._columns = Object.freeze(columns);
    // Immediate viewRows, pageRows and editCell calls need the new index before willUpdate.
    this.view.columnsByKey = byKey;
    this.requestUpdate('columns', previous);
  }

  private _maxRows = MAX_TABLE_COLLECTION_ENTRIES;
  /** Maximum admitted rows and controlled keys. Defaults to 10,000; bounded to 1..100,000.
   * Set before assigning rows. Raising after admission recovers the original input only while
   * its caller still retains it; otherwise assign a new collection to supply additional rows.
   * @default 10000
   */
  @property({ attribute: 'max-rows', converter: blankNumberConverter(MAX_TABLE_COLLECTION_ENTRIES) })
  get maxRows(): number { return this._maxRows; }
  set maxRows(value: number) {
    const limit = Math.max(1, finiteCount(value, MAX_TABLE_COLLECTION_ENTRIES, MAX_TABLE_ROWS));
    const previous = this._maxRows;
    if (previous === limit) return;
    this._maxRows = limit;
    if (this._rows) {
      // A source revoked or reshaped since admission cannot be re-read; keep the admitted rows.
      const assignment = ++this.rowsAssignment;
      const source = this.rowSource?.deref();
      // After collection, only the recorded length can reveal additional rows.
      if (source && readOwnArrayLength(source) !== undefined) this.admitRows(source, assignment);
      else this.admitRows(this._rows, assignment, this.rowSourceLength);
    }
    if (limit !== this._maxRows) return;
    if (this._selectedKeys?.size > limit) this.commitSelectedKeys(keySet(this._selectedKeys, limit));
    if (this._expandedKeys?.size > limit) {
      const previousKeys = this._expandedKeys;
      const next = keySet(previousKeys, limit);
      this.isRebind('expandedRowKeys', next, previousKeys);
      this._expandedKeys = next;
      this.requestUpdate('expandedRowKeys', previousKeys);
    }
    this.requestUpdate('maxRows', previous);
  }

  private rowSource?: WeakRef<readonly T[]> | undefined;
  /** The source whose rows are published; `rowSource` runs ahead of it during an admission. */
  private admittedRowSource?: WeakRef<readonly T[]> | undefined;
  private rowSourceLength = 0;
  private rowsAssignment = 0;
  private _rows: readonly T[] = Object.freeze([]);
  /** Clone-owned readonly row sequence, bounded to the first `maxRows` rows (10,000 by default). Row objects are retained
   * here; the rendered model applies `rowKey` as one unique nonempty first-wins identity
   * projection before filtering, counts, pagination, focus, actions, and events. Reassign the
   * collection to update. */
  @property({ attribute: false })
  get rows(): readonly T[] {
    return this._rows;
  }
  set rows(value: readonly T[]) {
    const assignment = ++this.rowsAssignment;
    if (this.assignedSources.matches('rows', value, this._rows)) {
      // This write supersedes any admission in progress, whose source must not be re-admitted later.
      this.rowSource = this.admittedRowSource;
      return;
    }
    const source = isRuntimeArray(value) ? value : undefined;
    // A reentrant maxRows update must re-admit the incoming source, even before its first snapshot.
    const reference = source ? new WeakRef(source) : undefined;
    this.rowSource = reference;
    this.admitRows(source ?? [], assignment);
    if (this.admittedRowSource === reference) this.assignedSources.record('rows', value);
  }
  /** Only hitting maxRows can truncate admission. Early exhaustion or a throw counts as complete
   * regardless of length. At the limit compare plain array length without probing past it. Treat an
   * unreadable or unequal length as truncated. An own iterator needs one extra read because length
   * cannot predict its yield. Use retainedSourceLength when the original source is unavailable. */
  private admitRows(value: readonly T[], assignment: number, retainedSourceLength?: number): void {
    if (assignment !== this.rowsAssignment) return;
    const previous = this._rows;
    const sourceLength = retainedSourceLength === undefined ? readOwnArrayLength(value) : undefined;
    const { rows, stoppedAtLimit, more } = admitSnapshot(value, this.maxRows);
    if (assignment !== this.rowsAssignment) return;
    const truncated = retainedSourceLength === undefined
      ? stoppedAtLimit && (more ?? sourceLength !== rows.length)
      : retainedSourceLength > rows.length;
    this.rowSourceLength = truncated
      ? Math.max(retainedSourceLength ?? sourceLength ?? 0, rows.length + 1)
      : rows.length;
    this._rows = rows;
    this.admittedRowSource = this.rowSource;
    this._rowsTruncated = truncated;
    this.requestUpdate('rows', previous);
  }
  private _rowsTruncated = false;
  /** Whether row admission omitted source rows; the rest are not shown,
   *  counted, paged or exported. */
  get rowsTruncated(): boolean {
    return this._rowsTruncated;
  }
  private _layout: 'auto' | 'fixed' = 'auto';

  /** Floor for the `<table>`'s `table-layout`. `'fixed'` forces the fixed algorithm even when no
   *  column declares a `width`, so every column shares the available width evenly and long cell
   *  content is clipped/wrapped instead of stretching its column. The default `'auto'` is only a
   *  floor: it still resolves to `fixed` whenever a column declares a `width`, a column has been
   *  drag-resized, or a resize gesture is in flight — resizing does not work under
   *  `table-layout: auto`.
   *
   *  Two consequences of the fixed algorithm are worth knowing before opting in: with no declared
   *  widths the *first* row (header row included) determines every column's width, so revealing a
   *  `priority`-hidden column via `[part='reveal-columns-button']` re-measures and changes all of
   *  them; and `columns[].minWidth`/`maxWidth` are applied to the `<col>`, which
   *  `table-layout: fixed` ignores (declare `width` instead when you need a specific column sized).
   *  Under `auto`, `minWidth` is honoured through the header cell. */
  @property({ reflect: true, converter: TABLE_LAYOUT })
  get layout(): 'auto' | 'fixed' {
    return this._layout;
  }
  set layout(next: 'auto' | 'fixed') {
    const normalized = TABLE_LAYOUT.normalizeReflected(this, 'layout', next);
    const old = this._layout;
    if (old === normalized) return;
    this._layout = normalized;
    this.requestUpdate('layout', old);
  }
  private _stack: TableStackMode = 'never';
  /** Responsive card layout. `'never'` (the default) keeps the grid. `'always'` renders every body
   *  row as a stacked block whose cells each show their column label as a visible caption beside
   *  the value; `'auto'` does so only while `[part='base']` is narrower than
   *  `--lr-table-stack-breakpoint` (default `36rem`, resolved live, so `em`/`rem`/`px` all work).
   *  The grid, row and cell roles, the sortable header buttons, selection, activation, editing,
   *  expansion and links keep working; only the layout changes. Unsupported values normalize to
   *  `'never'`. */
  @property({ reflect: true, converter: TABLE_STACK })
  get stack(): TableStackMode {
    return this._stack;
  }
  set stack(next: TableStackMode) {
    const normalized = TABLE_STACK.normalizeReflected(this, 'stack', next);
    const old = this._stack;
    if (old === normalized) return;
    this._stack = normalized;
    this.requestUpdate('stack', old);
  }
  private _stackLayout: TableStackLayout = 'lines';
  /** How cells flow while stacked. The default `lines` gives each cell a line. With `wrap`,
   *  adjacent cells share available space unless the column sets `stackSpan: 'full'`. */
  @property({ attribute: 'stack-layout', reflect: true, converter: TABLE_STACK_LAYOUT })
  get stackLayout(): TableStackLayout {
    return this._stackLayout;
  }
  set stackLayout(next: TableStackLayout) {
    const normalized = TABLE_STACK_LAYOUT.normalizeReflected(this, 'stackLayout', next);
    const old = this._stackLayout;
    if (normalized === old) return;
    this._stackLayout = normalized;
    this.requestUpdate('stackLayout', old);
  }
  private _stackHeader: TableStackHeader = 'visible';
  /** What the column header strip shows while rows are stacked (`stack` is `'always'`, or `'auto'`
   *  below its breakpoint); it has no effect on the grid. `'visible'` (the default) keeps every
   *  header wrapped into a strip above the cards. `'sortable'` keeps only the sortable headers, as a
   *  compact sort strip, and `'hidden'` keeps none -- each card's `cell-label` captions already name
   *  its values. A header left out of the strip is visually hidden rather than removed, so the
   *  grid's column headers still name every cell for assistive technology, and it is shown again
   *  while it holds keyboard focus. Unsupported values normalize to `'visible'`. */
  @property({ attribute: 'stack-header', reflect: true, converter: TABLE_STACK_HEADER })
  get stackHeader(): TableStackHeader {
    return this._stackHeader;
  }
  set stackHeader(next: TableStackHeader) {
    const normalized = TABLE_STACK_HEADER.normalizeReflected(this, 'stackHeader', next);
    const old = this._stackHeader;
    if (old === normalized) return;
    this._stackHeader = normalized;
    this.requestUpdate('stackHeader', old);
  }
  /** Omits the column header row (`<thead>`) entirely, for a table whose columns need no headings
   *  -- a key/value summary, say, ideally with a `rowHeader` column. Sorting from a header, column
   *  resizing and header keyboard navigation have nothing to act on while it is set; rows,
   *  selection, editing, expansion and the footer keep working. Name the grid with `caption` or a
   *  host `aria-label` (the development build warns when neither is set). Same spelling as
   *  `<lr-csv-viewer>`'s `without-header-row`. */
  @property({ type: Boolean, attribute: 'without-header-row', reflect: true }) withoutHeaderRow = false;
  /** Whether `stack='auto'` currently measures below its breakpoint. */
  @state() private autoStacked = false;
  private get stacked(): boolean {
    return this._stack === 'always' || (this._stack === 'auto' && this.autoStacked);
  }
  /** Column key identifying the active sort. */
  @property({ attribute: 'sort-key' }) sortKey = '';
  private _sortDir: TableSortDirection = 'asc';
  /** Direction of the active sort. A removed or unsupported value normalizes to `'asc'`. */
  @property({ attribute: 'sort-dir', converter: TABLE_SORT_DIRECTION })
  get sortDir(): TableSortDirection {
    return this._sortDir;
  }
  set sortDir(next: TableSortDirection) {
    const normalized = TABLE_SORT_DIRECTION.normalize(next);
    const old = this._sortDir;
    if (old === normalized) return;
    this._sortDir = normalized;
    this.requestUpdate('sortDir', old);
  }
  /** `'active'` preserves the active-column chevron alone. `'all'` also reserves the same icon
   *  space with a muted bidirectional indicator in inactive sortable headers, including on touch
   *  screens. This presentation choice does not change sorting, focus or aria-sort semantics. */
  @property({ attribute: 'sort-indicators', converter: literalSetConverter<TableSortIndicators>(['active', 'all'], 'active') })
  sortIndicators: TableSortIndicators = 'active';
  private _sortMode: TableSortMode = 'client';
  /** `'client'` (the default) orders `rows` itself, in the browser, from `sortKey`/`sortDir` and
   *  the active column's `sortValue`. `'server'` renders `rows` in exactly the order given,
   *  assuming the caller has already sorted them — mirroring `paginationMode`'s identical
   *  client/server split. Header activation first emits cancelable `lr-sort-request`; an accepted
   *  activation emits `lr-sort` either way, but only client mode mutates these properties.
   *
   *  With no `sortKey` set (the default) `'client'` is a no-op: the input order is preserved
   *  verbatim, so an existing consumer that only listens for `lr-sort` sees unchanged rendering
   *  until a header is actually activated. A removed or unsupported value normalizes to `'client'`. */
  @property({ reflect: true, attribute: 'sort-mode', converter: TABLE_SORT_MODE })
  get sortMode(): TableSortMode {
    return this._sortMode;
  }
  set sortMode(next: TableSortMode) {
    const normalized = TABLE_SORT_MODE.normalizeReflected(this, 'sort-mode', next);
    const old = this._sortMode;
    if (old === normalized) return;
    this._sortMode = normalized;
    this.requestUpdate('sortMode', old);
  }
  private _defaultSortDir: TableSortDirection = 'asc';
  /** The direction applied whenever header activation switches sorting to a *different* column —
   *  including the first column ever sorted — for any column that does not declare its own
   *  `columns[].defaultSortDir` (that column-level value wins first when set). Re-activating the
   *  column that is already `sortKey` toggles between `'asc'` and `'desc'` instead, so this never
   *  overrides a direction the user just chose for the column they are still on. Defaults to
   *  `'asc'`; set `'desc'` for a most-recent-first or highest-first table. A removed or
   *  unsupported value, here or in `columns[].defaultSortDir`, normalizes to `'asc'`. */
  @property({ attribute: 'default-sort-dir', converter: TABLE_SORT_DIRECTION })
  get defaultSortDir(): TableSortDirection {
    return this._defaultSortDir;
  }
  set defaultSortDir(next: TableSortDirection) {
    const normalized = TABLE_SORT_DIRECTION.normalize(next);
    const old = this._defaultSortDir;
    if (old === normalized) return;
    this._defaultSortDir = normalized;
    this.requestUpdate('defaultSortDir', old);
  }
  /** The canonical host accessible name. Presence wins, including an explicitly empty string. */
  @property({ attribute: 'aria-label' }) private hostAccessibleLabel: string | null = null;

  /** Optional caption rendered as the table's `<caption>`. Also names the grid (via
   *  `aria-labelledby`) when no host `aria-label` is set. Shown on screen unless `captionDisplay`
   *  is `'hidden'`. Consumer-supplied text, not localized. */
  @property() caption = '';

  private _captionDisplay: LyraLabelDisplay = 'visible';
  /** Whether the `caption` renders on screen, with the same values as the form controls'
   *  `label-display`. `'hidden'` keeps the `<caption>` in the accessibility tree, still naming the
   *  grid, but takes it out of the layout -- for a table inside a container whose own header already
   *  shows the same title. Blank, unsupported and removed values read as `'visible'`. Has no effect
   *  without a `caption`.
   *  @attr caption-display */
  @property({ attribute: 'caption-display', reflect: true, converter: TABLE_CAPTION_DISPLAY })
  get captionDisplay(): LyraLabelDisplay {
    return this._captionDisplay;
  }
  set captionDisplay(next: LyraLabelDisplay) {
    const normalized = TABLE_CAPTION_DISPLAY.normalizeReflected(this, 'caption-display', next);
    const old = this._captionDisplay;
    if (old === normalized) return;
    this._captionDisplay = normalized;
    this.requestUpdate('captionDisplay', old);
  }

  /** Stable id for the `<caption>`, so `aria-labelledby` can point at it. */
  private readonly captionId = nextId('lr-table-caption');
  /** Derives each row's stable identity for `repeat()`'s DOM-reconciliation
   *  key and the delegated click/keydown row lookup (`rowsByKey`,
   *  `data-row-key`). When omitted, `keyOf()` falls back to the row's index
   *  in `rows`, which is only a safe identity while `rows` never reorders —
   *  provide `rowKey` whenever `rows` can be sorted, filtered, or otherwise
   *  re-ordered across renders, or row identity (selection, focus, click
   *  targets) can silently attach to the wrong row. Empty string identities, non-finite numbers
   *  (`NaN`, `Infinity`) and later duplicates are omitted before every rendered/count/focus/action/
   *  event path; the first valid occurrence wins. */
  @property({ attribute: false }) rowKey?: ((row: T) => K) | undefined;
  private _selectionMode: TableSelectionMode = 'none';
  /** Allows no selection, one selected row or multiple selected rows. A removed or unsupported
   *  value normalizes to `'none'`. */
  @property({ reflect: true, attribute: 'selection-mode', converter: TABLE_SELECTION_MODE })
  get selectionMode(): TableSelectionMode {
    return this._selectionMode;
  }
  set selectionMode(next: TableSelectionMode) {
    const normalized = TABLE_SELECTION_MODE.normalizeReflected(this, 'selection-mode', next);
    const old = this._selectionMode;
    if (old === normalized) return;
    this._selectionMode = normalized;
    this.requestUpdate('selectionMode', old);
  }
  /** Maximum number of selected keys in multiple mode. The newest keys in insertion order are
   * retained, including off-page keys. Zero allows no selection. Absent or negative means unbounded
   * within the table's overall admission limit. */
  @property({ attribute: 'max-selected', converter: blankNumberConverter(undefined) }) maxSelected?: number;

  private get multipleSelectionLimit(): number {
    return this.selectionMode === 'multiple' && typeof this.maxSelected === 'number' && Number.isFinite(this.maxSelected) && this.maxSelected >= 0
      ? finiteCount(this.maxSelected, this.maxRows, this.maxRows) : Infinity;
  }

  private trimSelectedKeys(keys: Set<string | number>): Set<string | number> {
    const limit = this.multipleSelectionLimit;
    if (keys.size <= limit) return keys;
    for (const key of keys) {
      if (keys.size <= limit) break;
      keys.delete(key);
    }
    return keys;
  }

  /** Give rows a pointer cursor, hover and keyboard-focus feedback, and advertised Enter/Space
   * shortcuts when the application uses `lr-row-activate` to open or act on a record. */
  @property({ type: Boolean, attribute: 'row-activation', reflect: true }) rowActivation = false;
  private _expansionMode: TableExpansionMode = 'none';
  /** Who owns `expandedRowKeys`, mirroring `selectionMode`'s three members. `'none'` (the default,
   *  and the behaviour this component shipped with) leaves the set entirely consumer-controlled:
   *  activation only reports `lr-row-expand-toggle`. `'single'` and `'multiple'` self-manage the
   *  set behind the cancelable `lr-row-expand-request`, with `'single'` keeping at most one row
   *  open and coercing an already-larger set down to its first key when this property becomes
   *  `'single'`. Closing a row to make room for another is an expansion change like any other, so
   *  `'single'` reports the displaced row with its own `lr-row-expand-toggle` (`expanded: false`)
   *  ahead of the accepted one -- unless that row is filtered or paged out of view, which leaves
   *  it no `row` to describe. The property-driven coercion above reports through
   *  `expandedRowKeys` alone for the same reason. No mode ever clears keys because the visible
   *  rows changed -- see `expandedRowKeys` on off-view keys, which follows
   *  `selectedRowKeys`' convention. A removed or unsupported value normalizes to `'none'`. */
  @property({ reflect: true, attribute: 'expansion-mode', converter: TABLE_EXPANSION_MODE })
  get expansionMode(): TableExpansionMode {
    return this._expansionMode;
  }
  set expansionMode(next: TableExpansionMode) {
    const normalized = TABLE_EXPANSION_MODE.normalizeReflected(this, 'expansion-mode', next);
    const old = this._expansionMode;
    if (old === normalized) return;
    this._expansionMode = normalized;
    this.requestUpdate('expansionMode', old);
  }
  private _scrollMode: TableScrollMode = 'self';
  /** Which element scrolls when the table overflows; see `TableScrollMode`. `'auto'` keeps page
   *  flow while content fits and contains horizontal overflow only when needed. Defaults to
   *  `'self'`, which is the pre-10.0 behaviour. A removed or unsupported value normalizes to
   *  `'self'`. */
  @property({ reflect: true, attribute: 'scroll-mode', converter: TABLE_SCROLL_MODE })
  get scrollMode(): TableScrollMode {
    return this._scrollMode;
  }
  set scrollMode(next: TableScrollMode) {
    const normalized = TABLE_SCROLL_MODE.normalizeReflected(this, 'scroll-mode', next);
    const old = this._scrollMode;
    if (old === normalized) return;
    this._scrollMode = normalized;
    this.requestUpdate('scrollMode', old);
  }
  private _selectedKeys = new Set<string | number>();
  /** Selected raw row keys in every selection mode, bounded to 10,000 keys. Single mode replaces
   * this set with exactly one key per row activation; multiple mode toggles membership. Reads
   * return immutable detached `ReadonlySet` facades; malformed and whitespace-only string keys are
   * omitted while valid off-page keys are retained for server pagination. Reassign a new set to
   * update. */
  @property({ attribute: false })
  get selectedRowKeys(): ReadonlySet<K> {
    // Internal keys are strings or numbers. Narrow the facade to K at the public boundary.
    return storedKeySetFacade(this._selectedKeys) as ReadonlySet<K>;
  }
  set selectedRowKeys(value: ReadonlySet<K>) {
    const assignment = ++this.selectedKeysAssignment;
    if (this.assignedSources.matches('selectedRowKeys', value, storedKeySetFacade(this._selectedKeys))) return;
    const next = keySet(value ?? [], this.maxRows);
    // A reentrant iterator write wins.
    if (assignment !== this.selectedKeysAssignment) return;
    this.assignedSources.record('selectedRowKeys', value);
    const previous = this._selectedKeys;
    this._selectedKeys = this.trimSelectedKeys(next);
    this.requestUpdate('selectedRowKeys', previous);
  }
  private selectedKeysAssignment = 0;
  /** Shows the row filter field. */
  @property({ type: Boolean, reflect: true }) filterable = false;
  /** Current row filter query. Removing the `filter-text` attribute clears the filter (the
   *  property reads back the native `null`), and no clear control is offered for it. */
  @property({ attribute: 'filter-text' }) filterText = '';
  /** A custom predicate for matching a row against the active query. */
  @property({ attribute: false }) filter?: (row: T, text: string) => boolean;
  /** Optional filter-copy overrides. Omission localizes the matching message key; supplied
   * strings, including the built-in English text or an empty string, render verbatim. */
  @property({ attribute: 'filter-label' }) filterLabel?: string;
  /** Placeholder in the row filter field. */
  @property({ attribute: 'filter-placeholder' }) filterPlaceholder?: string;
  /** Forwarded to the filter input's, and (when the active column's `editType` is `'text'`, the
   *  default) the inline cell-editor input's, native `spellcheck`. Defaults to `true`, matching
   *  the native element's own default. `spellcheck="false"` is parsed as `false` (see
   *  `spellcheckConverter` above). No effect on a `'number'` or `'select'` cell editor. */
  @property({ converter: spellcheckConverter }) override spellcheck = true;
  /** Forwarded to the same inputs' native `autocapitalize`. Empty string omits the attribute
   *  (browser default). */
  @property() override autocapitalize = '';
  /** Forwarded to the same inputs' native `autocorrect` (Safari/WebKit-specific). Empty string
   *  omits the attribute (browser default). Named `autoCorrect` (capital `C`), not `autocorrect`,
   *  to dodge a TS `lib.dom.d.ts` collision -- same fix as `<lr-textarea>`/`<lr-model-select>`. */
  @property({ attribute: 'autocorrect' }) autoCorrect = '';
  /** Indicates that the table is waiting for rows. */
  @property({ type: Boolean, reflect: true }) loading = false;
  /** Optional loading-copy override. Omission localizes `tableLoading`; a supplied string renders verbatim. */
  @property({ attribute: 'loading-label' }) loadingLabel?: string;
  private _loadingAppearance: TableLoadingAppearance = 'spinner';
  /** The `'refresh'` appearance keeps existing rows painted, dimmed and inert while the grid
   * reports busy. Without visible rows or columns it falls back to the spinner.
   * How `loading` renders. `'spinner'` (the default, unchanged output) replaces the whole grid
   *  with an indeterminate spinner. `'skeleton'` instead renders the real table — the same
   *  `<colgroup>` (declared *and* drag-resized widths included), the same `<thead>`, the filter
   *  field and the pagination footer — and fills `<tbody>` with placeholder rows, so a cold load
   *  sketches the grid's shape rather than collapsing to a spinner and reflowing when the rows
   *  land. Kept separate from `loading` rather than widening it to a string union, so
   *  `?loading=${…}` bindings and `el.loading === true` checks keep working.
   *  When `columns` is empty, a skeleton request temporarily renders the spinner: loading still
   *  takes precedence over the no-columns empty state, but there is no schema to sketch yet.
   *
   *  Column *widths* only stay pixel-identical across the load if the browser isn't sizing them
   *  from cell content: declare `columns[].width`, or set `layout="fixed"`. Under the default
   *  `table-layout: auto`, placeholder cells have no intrinsic width, so the columns re-measure
   *  when real content arrives — exactly as they do between any two different data sets.
   *  A removed or unsupported value normalizes to `'spinner'`. */
  @property({ reflect: true, attribute: 'loading-appearance', converter: TABLE_LOADING_APPEARANCE })
  get loadingAppearance(): TableLoadingAppearance {
    return this._loadingAppearance;
  }
  set loadingAppearance(next: TableLoadingAppearance) {
    const normalized = TABLE_LOADING_APPEARANCE.normalizeReflected(this, 'loading-appearance', next);
    const old = this._loadingAppearance;
    if (old === normalized) return;
    this._loadingAppearance = normalized;
    this.requestUpdate('loadingAppearance', old);
  }
  /** Number of placeholder rows rendered by `loadingAppearance="skeleton"`. `0` (the default)
   *  renders 3 placeholders for the ordinary bounded default, or derives a non-default explicit
   *  `pageSize` (capped at 20). Positive explicit values are also capped at 20. Ignored entirely
   *  under the default spinner appearance. */
  @property({ converter: blankNumberConverter(0), attribute: 'skeleton-rows' }) skeletonRows = 0;
  /** Inserts a non-focusable group header row wherever this key changes between consecutive
   *  rendered rows. Supply `rows` with each group already contiguous — the table does not
   *  re-order them to make them so, and the group order it renders is their first-appearance
   *  order in `rows`. A client-mode sort (`sortMode: 'client'`) is applied *within* each group
   *  rather than across the whole set, so sorting a grouped table on a column unrelated to the
   *  group key reorders rows inside their groups and leaves the grouping itself intact. Sorting on
   *  a column whose value is constant inside every group — the group column itself, most obviously
   *  — reorders the *groups* by that value instead, since there is nothing to reorder within
   *  them. */
  @property({ attribute: false }) groupBy?: ((row: T) => string | number) | undefined;
  /** Renders the label for a group of rows. Unused while `groupHeaders` is `false`. */
  @property({ attribute: false }) groupLabel?: (key: string | number, rows: readonly T[]) => unknown;
  /** Whether `groupBy` inserts a group header row before each group. `true` (the default) keeps the
   *  header rows. `false` (attribute `group-headers="false"`) renders no header rows -- and never
   *  calls `groupLabel` -- while every other grouping behavior stays: rows keep their group order,
   *  a client sort still applies within each group, and each `groupFooter` subtotal row still
   *  renders after its group's last row, so a ledger can show subtotal rows after each group with
   *  no row before it. Groups never collapse in this table, so dropping the header removes no
   *  control. The table adds no `aria-rowcount` or `aria-rowindex` of its own, so the grid's row
   *  count and positions are simply the rendered rows; subtotal rows stay out of `viewRows`,
   *  `pageRows`, selection, pagination and roving focus either way. Without a header row a group
   *  has no rendered name, so put one in the subtotal row's own cells (for example a
   *  `groupFooter` callback returning `{ day: 'Week 1 subtotal' }`). Ignored without `groupBy`. */
  @property({ attribute: 'group-headers', converter: trueDefaultBooleanConverter }) groupHeaders = true;
  /** Per-group subtotal rows, rendered only alongside `groupBy` (ignored without it). Unset (the
   *  default) renders no subtotal rows, unchanged output. `true` reuses the table-wide footer
   *  callbacks per group: each column's `footer(rows)` -- and, with `rowTotal` set, `grandTotal(rows)`
   *  for the trailing total column -- is called with one group's rows, and renders nothing when no
   *  column defines `footer`, exactly like the `<tfoot>`. A callback `(groupKey, rows)` instead
   *  returns that group's cells keyed by column key (a missing key renders an empty cell, and the
   *  `rowTotal` column stays empty), or `null`/`undefined` for no subtotal row under that group.
   *  Cell content renders as returned, like `footer(rows)`: format it in the callback.
   *
   *  `rows` is the group's contiguous run of rows after filtering and client sorting, ignoring
   *  pagination -- the same set `footer(rows)` sees, narrowed to the group -- so a group split
   *  across pages is still summarized whole, and its subtotal row renders once, after the group's
   *  last row (and that row's expanded panel), on the page that holds it. Sorting reorders rows
   *  inside their groups, so the subtotal row always stays at its group's end. The row is
   *  `part="group-footer"` with `part="group-footer-cell"` cells: a `role="row"` announced as the
   *  localized `tableRowTotal` role description, never selectable, focusable or sortable, and not
   *  part of `viewRows`, `pageRows`, the row counts or pagination -- so, like the `<tfoot>`, it is
   *  not exported through `viewRows`. Groups cannot collapse in this table, so every group with a
   *  subtotal shows it. Set `groupHeaders` to `false` for subtotal rows with no group header row. */
  @property({ attribute: false }) groupFooter?: TableGroupFooter<T>;
  /** Maximum rows mounted per page. Defaults to 100 and normalizes into 1..500 so a bare table
   * never creates an unbounded row-by-column DOM projection. */
  @property({ converter: blankNumberConverter(DEFAULT_PAGE_SIZE), attribute: 'page-size' }) pageSize = DEFAULT_PAGE_SIZE;
  private _pageSizeOptions: readonly number[] = Object.freeze([]);
  private pageSizeOptionsAssignment = 0;
  /** Page sizes offered by an opt-in page-size selector in the nested `<lr-pagination>` footer
   *  (its `[part="page-size"]`, re-exported as `pagination-page-size`). JS property only. Values
   *  that are not finite positive integers, or exceed the 500-row page bound, are dropped;
   *  duplicates collapse and the list sorts ascending; the applied `pageSize` is always offered.
   *  While non-empty, the footer stays mounted whenever a smaller listed size would page the rows,
   *  so a size that fits everything on one page can still be changed back. A choice is proposed
   *  through `lr-before-page-change` and committed through `lr-page-change`, both carrying the new
   *  `pageSize` and the `page` that keeps the current first row in view; client mode applies both,
   *  server mode leaves `pageSize` and `page` controlled. Empty (the default) renders no selector.
   * @default [] */
  @property({ attribute: false })
  get pageSizeOptions(): readonly number[] {
    return this._pageSizeOptions;
  }
  set pageSizeOptions(value: readonly number[]) {
    const assignment = ++this.pageSizeOptionsAssignment;
    const choices = pageSizeChoices(value, 0);
    // A reentrant accessor write wins.
    if (assignment !== this.pageSizeOptionsAssignment) return;
    const previous = this._pageSizeOptions;
    const next = Object.freeze(choices.filter((size) => size <= MAX_PAGE_SIZE));
    if (next.length === previous.length && next.every((size, index) => size === previous[index])) return;
    this._pageSizeOptions = next;
    this.requestUpdate('pageSizeOptions', previous);
  }
  /** Current page. Client pagination updates it on accepted navigation; server pagination leaves it
   * controlled and only emits `lr-page-change`. */
  @property({ converter: blankNumberConverter(1), reflect: true }) page = 1;
  /** Total item count for server pagination; `-1` derives it from filtered rows. */
  @property({ converter: blankNumberConverter(-1), attribute: 'total-items' }) totalItems = -1;
  private _paginationMode: 'client' | 'server' = 'client';
  /** Client mode slices rows locally. Server mode expects one supplied page. A removed or
   *  unsupported value normalizes to `'client'`. */
  @property({ reflect: true, attribute: 'pagination-mode', converter: TABLE_PAGINATION_MODE })
  get paginationMode(): 'client' | 'server' {
    return this._paginationMode;
  }
  set paginationMode(next: 'client' | 'server') {
    const normalized = TABLE_PAGINATION_MODE.normalizeReflected(this, 'pagination-mode', next);
    const old = this._paginationMode;
    if (old === normalized) return;
    this._paginationMode = normalized;
    this.requestUpdate('paginationMode', old);
  }
  /** Marks server pagination as indeterminate -- the caller has no total item count, only whether
   *  one more page exists (`hasNext`). Forwarded to the nested `<lr-pagination>` as its own
   *  indeterminate mode (a `total="-1"` sentinel; see that component's docs), which then renders
   *  previous/next around a page-number field, with no numbered page list, no `/ totalPages`
   *  readout and no item-range summary. A dedicated boolean
   *  rather than a second magic `totalItems` value: `totalItems="-1"` already means "derive from
   *  the currently matching rows", and stacking a different meaning onto another negative number
   *  would be exactly the kind of easy-to-mistake sentinel this library avoids elsewhere. Ignored
   *  outside `paginationMode: 'server'` -- client mode always knows the exact row count it slices,
   *  so it never needs the indeterminate layout. */
  @property({ type: Boolean, attribute: 'unknown-total', reflect: true }) unknownTotal = false;
  /** Shows the nested `<lr-pagination>`'s item-range summary (its `with-summary`, e.g. "1-10 of
   *  95") at the inline start of the pagination footer, with the controls at the inline end. An
   *  indeterminate server pager (`unknownTotal`) has no summary to show. */
  @property({ type: Boolean, attribute: 'pagination-with-summary', reflect: true }) paginationWithSummary = false;
  /** The nested `<lr-pagination>`'s `format`: `compact` (default; previous/next around a page-jump
   *  input and page count) or `standard` (a numbered page list). Unsupported values resolve to
   *  `compact`. */
  @property({ attribute: 'pagination-format', converter: TABLE_PAGINATION_FORMAT })
  paginationFormat: LyraPaginationFormat = 'compact';
  /** Whether at least one more page exists past the current one. Consulted only alongside
   *  `unknownTotal`; forwarded verbatim to the nested `<lr-pagination>`'s own `hasNext`. Defaults to
   *  `true` so an indeterminate server pager stays navigable until the caller's API reports
   *  otherwise. */
  @property({ type: Boolean, attribute: 'has-next', reflect: true, converter: trueDefaultBooleanConverter })
  hasNext = true;
  /** Renders a full-width panel beneath a row when that row's key is in
   *  `expandedRowKeys`. Table-level (not per-column) since the panel spans
   *  every column via `colspan`. Setting this makes every row render a
   *  leading chevron-toggle cell before all data columns; omit for no
   *  leading cell at all (unchanged output). The returned content renders inside this
   *  component's shadow root, behind the `expanded-cell` part -- page-level CSS selectors cannot
   *  reach it, and `::part(expanded-cell)` only reaches that wrapping `<td>`, not the descendants
   *  this callback returns (`::part()` is a pseudo-element; only pseudo-classes may follow it, so
   *  `::part(expanded-cell) .child` never matches, the same limitation `cell(row)`'s returned
   *  anchors run into). Style such content by returning already-styled elements -- inline
   *  `style`, or elements that reference this table's own `--lr-*` design tokens, which inherit
   *  across the shadow boundary like any custom property -- rather than depending on a
   *  page-level selector to find it. When script has to reach the rendered panel anyway (to
   *  measure it or scroll it into view), `expandedContentElement(rowKey)` resolves that `<td>`;
   *  `rowElement()` does not, since the panel is a sibling `<tr>` rather than part of the row. */
  @property({ attribute: false }) expandedContent?: (row: T) => unknown;
  /** Gates whether a given row gets an interactive chevron/toggle at all,
   *  when `expandedContent` is set. Omit to make every row expandable. A
   *  row that fails this check still gets a leading cell (for column
   *  alignment) but it renders empty — no button, no `aria-expanded`, no
   *  click handler. */
  @property({ attribute: false }) canExpand?: (row: T) => boolean;
  /** Accessible name for one row's expand/collapse chevron, read once per render for that row,
   *  exactly like a column's `editLabel`/`cellTitle`. Consumer-owned text: it is used verbatim and
   *  never passed through the localization runtime.
   *
   *  The default is the constant localized `dataGridToggleRow` name (`Toggle row {row}`), where
   *  `{row}` is the `rowKey` value or else the row's 1-based rendered position; `aria-expanded`
   *  carries the state, so a callback should not encode it in the name either. */
  @property({ attribute: false }) rowExpandLabel?: (row: T, expanded: boolean) => string;
  private _expandedKeys = new Set<string | number>();

  /** Open/closed state, bounded to 10,000 keys and keyed the same way as `rowKey`/
   *  `selectedRowKeys`. Under the default `expansionMode: 'none'` the table never mutates this
   *  itself — it only reads it to decide which rows currently render `expandedContent`, and the
   *  consumer toggles it in response to `lr-row-expand-toggle`. Under `expansionMode: 'single'`
   *  or `'multiple'` the table writes it on each accepted activation, exactly as `selectionMode`
   *  does for `selectedRowKeys`, and a `preventDefault()` on `lr-row-expand-request` hands one
   *  change back to the consumer. Reads return immutable detached `ReadonlySet`
   *  facades; malformed and whitespace-only string keys are omitted and valid off-page keys remain
   *  controlled in every mode — filtering, sorting and pagination never clear them. Reassign a new
   *  set to update. */
  @property({ attribute: false })
  get expandedRowKeys(): ReadonlySet<K> {
    return storedKeySetFacade(this._expandedKeys) as ReadonlySet<K>;
  }
  set expandedRowKeys(value: ReadonlySet<K>) {
    const assignment = ++this.expandedKeysAssignment;
    if (this.assignedSources.matches('expandedRowKeys', value, storedKeySetFacade(this._expandedKeys))) return;
    const next = keySet(value ?? [], this.maxRows);
    // A reentrant iterator write wins.
    if (assignment !== this.expandedKeysAssignment) return;
    this.assignedSources.record('expandedRowKeys', value);
    const previous = this._expandedKeys;
    this._expandedKeys = next;
    this.requestUpdate('expandedRowKeys', previous);
  }
  private expandedKeysAssignment = 0;

  /** Narrow internally derived string or number keys to the consumer's K at the boundary. Both public
   * setters still normalize the set with keySet(). */
  private asKeySet(keys: Set<string | number>): ReadonlySet<K> {
    return keys as unknown as ReadonlySet<K>;
  }

  /** The {@link asKeySet} counterpart for a `K`-typed event detail's key list. */
  private asKeyList(keys: readonly (string | number)[]): readonly K[] {
    return keys as unknown as readonly K[];
  }
  /** Overrides the auto-derived heat-tint domain (min/max of every `heatValue` result across every
   *  currently-rendered row — post-sort, pre-pagination, the same rows `footer(rows)` already sees).
   *  Unset computes the domain automatically from the data, spanning every `heatValue`-defining
   *  column together (a single shared scale across the whole grid, not one scale per column). */
  @property({ attribute: false }) heatTintScale?: { min?: number; max?: number };
  /** Renders a trailing `<td>` on every body row holding this row's total. Same
   *  "consumer computes/renders, table only positions" contract as the existing per-column
   *  `footer(rows)` — does not assume addition, so a non-sum aggregate works identically. Omit for
   *  no trailing column at all (unchanged output). */
  @property({ attribute: false }) rowTotal?: (row: T) => unknown;
  /** Extra attributes for each body row's `<tr part="row">`, from `row` and its 0-based position
   *  among the rows currently rendered (after sorting, filtering and pagination) -- e.g. a
   *  `data-*` hook a delegated listener reads, or a test id (`::part(row)` cannot be qualified by
   *  an attribute; style a row state through `cellPart`). Only lowercase `data-*` names
   *  (except the table's own `data-row-key`/`data-stripe` markers and the `data-lr-*` namespace)
   *  and `aria-label`, `aria-description`, `aria-current` and `aria-rowindex` are written; event
   *  handlers, `style`, `class`, `id`, `role`, `tabindex` and every other name are dropped, with a
   *  development-build warning. A string or finite number is written as text, `true` as an empty
   *  attribute, and `false`/`null`/`undefined` leave it off; a name returned on one render and not
   *  the next is removed. A throwing callback writes nothing for that row. Applied in the browser,
   *  not in server-rendered markup. */
  @property({ attribute: false }) rowAttributes?: (row: T, index: number) => TableRowAttributes | undefined;
  /** Renders the bottom-right cell (row-total column × footer row). Only rendered when both
   *  `rowTotal` is set **and** at least one column defines `footer` — otherwise there is no footer
   *  row for it to occupy, and this renders nothing. */
  @property({ attribute: false }) grandTotal?: (rows: readonly T[]) => unknown;
  /** Shows the control for requesting more rows. */
  @property({ type: Boolean, attribute: 'has-more', reflect: true }) hasMore = false;
  /** Controlled incremental-load state for the built-in continuation action. Keeps existing rows
   *  and the same focusable button mounted, marks the action busy with `aria-busy` and unavailable
   *  with `aria-disabled`, and suppresses `lr-load-more` until the consumer clears it. Set this
   *  synchronously in the event handler before awaiting a page, then clear it when that request
   *  settles. Does not start a request or replace rows; `loading` remains the initial-load state.
   *  `hasMore` still controls whether the action is present. Left unset, output is unchanged. */
  @property({ type: Boolean, attribute: 'loading-more', reflect: true }) loadingMore = false;
  /** Optional incremental-loading copy override. Omission localizes `tableLoadingMore`; supplied
   *  strings, including an empty string, render verbatim. */
  @property({ attribute: 'loading-more-label' }) loadingMoreLabel?: string | undefined;
  /** Optional copy overrides. Omission localizes the matching message key; supplied strings,
   * including the built-in English text or an empty string, render verbatim. */
  @property({ attribute: 'more-label' }) moreLabel?: string;
  /** Non-`false` replaces `<tbody>`'s row content with a built-in failed-load state, while the
   *  surrounding `<thead>`, filter field, and pagination stay mounted — unlike either data-empty
   *  branch below, which this state overrides and which replace that chrome too. Precedence when
   *  more than one applies at once: `loading` beats `error` beats every empty branch, so a
   *  `loading` table never shows a stale `error`, and an `error` table never falls through to
   *  "no rows"/"no columns" copy underneath it. Reflected so `[error]` is selectable from
   *  page-level CSS the same way `[loading]` already is. */
  @property({ type: Boolean, reflect: true }) error = false;
  /** Optional failed-load heading override. Omission localizes `tableLoadFailed`; a supplied
   *  string, including the built-in English text or an empty string, renders verbatim. Has no
   *  effect once the `error` slot is filled. */
  @property({ attribute: 'error-heading' }) errorHeading?: string;
  /** Optional failed-load description. Empty by default (no description line); a supplied string,
   *  including the built-in English value, renders verbatim — never localized, the same contract
   *  as `emptyDescription`. Has no effect once the `error` slot is filled. */
  @property({ attribute: 'error-description' }) errorDescription = '';
  /** Opts this table into announcing a failed-load state it already carries when it first mounts,
   *  through the same shared assertive region and the same heading text the later `error`
   *  transition announces, so the two paths cannot drift. Leave unset for a table that is part of
   *  the page a user is arriving on: the built-in error state renders in document order and
   *  repeating it is noise. Set it when the table is created in response to a user action — a
   *  reload that rejects mounts a fresh `error` table whose failure would otherwise never be
   *  spoken. Read once, on the first update: a later reconnection or adoption stages the same
   *  state again rather than replaying the announcement, and later `error` transitions announce
   *  either way. Deliberately not forwarded to the composed `[part='error']` `<lr-empty>`, whose
   *  own `announce` stays unset so the failure is spoken once, not twice. Remove any hand-added host `role="status"`/`role="alert"` once it is set --
   *  otherwise the failure is announced a third time, through the native role as well. */
  @property({ type: Boolean, reflect: true }) announce = false;
  /** Empty-state heading override. Omitted, it localizes `noData` for a table with no rows and
   *  `noMatches` when rows exist but the filter excludes them all. */
  @property({ attribute: 'empty-heading' }) emptyHeading?: string;
  /** Supporting text shown when the table has no rows. */
  @property({ attribute: 'empty-description' }) emptyDescription = '';
  private _emptySize?: LyraSize;
  /** Size of the built-in `[part='empty']` state on the shared size ladder: `s` and the steps
   *  below it render it compact, `m` and the steps above it spacious. Leave it unset (the default)
   *  to keep each branch's own built-in behavior: the whole-table states (no columns, no rows)
   *  render spacious, while the in-table filtered/paginated-to-zero state — which sits below the
   *  filter field inside `[part='base']` — renders compact. Unsupported values normalize to unset.
   *  Has no effect once the `empty` slot is filled. */
  @property({ attribute: 'empty-size', converter: optionalSizeConverter })
  get emptySize(): LyraSize | undefined {
    return this._emptySize;
  }
  set emptySize(value: LyraSize | undefined) {
    const previous = this._emptySize;
    const next = optionalSizeConverter.normalize(value);
    if (next === previous) return;
    this._emptySize = next;
    this.requestUpdate('emptySize', previous);
  }
  /** Heading of the built-in no-columns state. Omission localizes `noColumns`; any supplied
   *  string, including `''`, renders verbatim. */
  @property({ attribute: 'empty-columns-heading' }) emptyColumnsHeading?: string;
  /** Description of the built-in no-columns state, rendered verbatim. */
  @property({ attribute: 'empty-columns-description' }) emptyColumnsDescription = '';
  /** Tooltip for revealing lower-priority columns. */
  @property({ attribute: 'reveal-columns-label' }) revealColumnsLabel?: string;
  /** Tooltip for hiding lower-priority columns after they are revealed. Omission
   *  localizes `showFewerColumns`. */
  @property({ attribute: 'columns-hide-label' }) columnsHideLabel?: string;

  /** Whether the current rendered allocation actually hides at least one `priority` column. This
   * read-only state becomes false once `priorityColumnsVisible` reveals them; the toggle remains
   * available at narrow allocations through an internal capability measurement. */
  @property({ type: Boolean, attribute: 'has-hidden-priority-columns', reflect: true })
  hasHiddenPriorityColumns = false;

  @state() private priorityToggleAvailable = false;

  /** Whether the reveal/hide control is currently offered at all -- the public, read-only
   *  counterpart of the measurement `[part='reveal-columns-button']` itself renders from. True
   *  while at least one `priority` column is actually hidden at the current allocation, and it
   *  stays true once `priorityColumnsVisible` has revealed those columns (otherwise the control
   *  would remove itself the moment it was used, stranding the columns visible). Always false with
   *  no `priority` column declared, which is the state the inert-configuration development
   *  warning describes. Remeasured from the live DOM after every render and on every container
   *  resize, so read it after `await table.updateComplete`. */
  get priorityColumnsToggleAvailable(): boolean {
    return this.priorityToggleAvailable;
  }

  /** Forces `priority`-hidden columns back into view, overriding the
   *  measured-overflow hide rules in table.styles.ts. Toggles itself on
   *  `[part='reveal-columns-button']` activation by default — no external
   *  wiring is required for the button to work. Also settable from outside
   *  (property or the reflected `priority-columns-visible` attribute) to restore a
   *  previously-persisted preference. The single
   *  `lr-priority-columns-visibility-change` event reports button-driven changes.
   *  @default false */
  // Installed by `definePersistedProperty()` (static block below) rather than carrying a class
  // field, so `willUpdate()`'s restore can tell "the consumer set this" from "this is still the
  // declared default" -- including for a binding that assigns the default value itself. The
  // decorator keeps the public attribute/type/reflection contract here (and is what the manifest
  // generator reads); `noAccessor: true` stops Lit replacing the write-tracking accessor.
  @property({ type: Boolean, attribute: 'priority-columns-visible', reflect: true, noAccessor: true })
  priorityColumnsVisible!: boolean;

  static {
    definePersistedProperty(this.prototype, 'priorityColumnsVisible', {
      initial: false,
      attribute: 'priority-columns-visible',
      type: Boolean,
      reflect: true,
    });
  }

  /** Persists `priorityColumnsVisible` to `localStorage` across reloads when set. Namespaced as
   *  `lr-table:${storageKey}`. Restoration never overwrites a `priorityColumnsVisible` the consumer
   *  declared on the same mount (`priority-columns-visible` present, or a
   *  `.priorityColumnsVisible=${...}` binding) -- including a binding that pins it to `false`, its
   *  own default. The same "explicit beats persisted" guarantee as `lr-app-rail`'s and
   *  `lr-widget`'s `storage-key` restores, which share this one's write-tracking mechanism. */
  @property({ attribute: 'storage-key' }) storageKey?: string;

  private get storageFullKey(): string | undefined {
    return this.storageKey ? `lr-table:${this.storageKey}` : undefined;
  }

  /** Lit sets hasUpdated before the first updated call. Keep mount-time restoration out of storage
   * writes. */
  private persistReady = false;

  private readonly restorePriorityColumnsVisible = (): void => {
    const parsed = readPersistedState(
      this.storageFullKey,
      (v): v is { priorityColumnsVisible?: unknown } => typeof v === 'object' && v !== null,
      this
    );
    if (
      parsed &&
      typeof parsed.priorityColumnsVisible === 'boolean' &&
      !isPersistedPropertyExplicitlySet(this, 'priorityColumnsVisible') &&
      parsed.priorityColumnsVisible !== this.priorityColumnsVisible
    ) {
      this.priorityColumnsVisible = parsed.priorityColumnsVisible;
      // A restore deferred past hydration lands in a later update; it is not a change to persist.
      if (this.hasUpdated) this.persistReady = false;
    }
  };
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });
  private firstUpdateAnnouncementsReady = false;

  @state() private editingCell: { rowKey: string; columnKey: string } | null = null;

  /** External resizing can change column priorities without a Lit update. */
  private resizeObserver?: ResizeObserver;
  /** Owner-bound rAF for the coalesced `resizeObserver` callback below. */
  private layoutFrame: OwnedAnimationFrame | null = null;
  /** Empty-state transitions replace the base node. Track its identity to rebind observation. */
  private observedBase?: Element;
  /** The rendered `<table>` is observed separately because intrinsic content can grow its width
   *  without changing `[part='base']`'s own border box. */
  private observedTable?: Element;
  private readonly observedHeaders = new Set<Element>();

  private syncLayoutGeometry(): void {
    // Measure all new columns before reapplying hidden tiers in the same frame.
    if (this.#geometry.prioritiesStale) this.#geometry.resetPriorities();
    const writes: (() => void)[] = [];
    this.#geometry.syncAutoScrollMode(writes);
    this.applyStickyOffsets(writes);
    this.resize.syncResizeHandleValues(writes);
    // Cards show every field. When switching back to a grid, wait for the grid render before measuring
    // columns.
    const wasStacked = this.stacked;
    this.syncAutoStack();
    if (!wasStacked || this.stacked) this.#geometry.measurePriorities(writes, this.stacked);
    for (const apply of writes) apply();
  }

  /** Compares the base's allocation with the probe that resolves `--lr-table-stack-breakpoint`. */
  private syncAutoStack(): void {
    if (this._stack !== 'auto') return;
    const base = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
    const probe = this.renderRoot.querySelector<HTMLElement>('.stack-probe');
    if (!base || !probe || base.clientWidth <= 0) return;
    const stacked = base.clientWidth < probe.offsetWidth;
    if (stacked !== this.autoStacked) this.autoStacked = stacked;
  }

  /** Coalesce observer notifications into one layout pass per animation frame. */
  private scheduleLayoutSync = (): void => {
    if (this.layoutFrame) return;
    const owner = this.ownerDocument.defaultView;
    if (!owner) return;
    const frame: OwnedAnimationFrame = { owner, handle: 0 };
    frame.handle = owner.requestAnimationFrame(() => {
      if (this.layoutFrame !== frame) return;
      this.layoutFrame = null;
      if (!this.isConnected || this.ownerDocument.defaultView !== owner) return;
      this.syncLayoutGeometry();
    });
    this.layoutFrame = frame;
  };

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    if (!this.hasAttribute('aria-label') && !this.caption) {
      devWarnOnce(
        MISSING_ACCESSIBLE_NAME_WARNING,
        '<lr-table> has no accessible name: set a host `aria-label` or ' +
          '`caption` so assistive technology can identify the grid.'
      );
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const owner = this.ownerDocument.defaultView;
    const ResizeObserverCtor = owner?.ResizeObserver;
    let observer: ResizeObserver | undefined;
    if (ResizeObserverCtor) {
      observer = new ResizeObserverCtor(() => {
        if (!this.isConnected || this.ownerDocument.defaultView !== owner || this.resizeObserver !== observer) {
          return;
        }
        this.scheduleLayoutSync();
      });
    }
    this.resizeObserver = observer;
    // A DOM move can reconnect without rendering. Reobserve the surviving base, table and headers now.
    // On first mount updated handles them after render.
    const base = this.renderRoot?.querySelector('[part="base"]');
    if (base) {
      this.observeBase(base);
      this.observeTable(this.renderRoot.querySelector('[part="table"]') ?? undefined);
      this.observeHeaders();
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.resize.cancel();
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    const frame = this.layoutFrame;
    if (frame) frame.owner.cancelAnimationFrame(frame.handle);
    this.layoutFrame = null;
    this.observedBase = undefined;
    this.observedTable = undefined;
    this.observedHeaders.clear();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
  }

  private localizedOverride(key: keyof typeof TABLE_OVERRIDE_MESSAGE_KEYS, override: string | undefined): string {
    return override == null ? this.localize(TABLE_OVERRIDE_MESSAGE_KEYS[key]) : override;
  }

  private loadingText(): string {
    return this.localizedOverride('tableLoading', this.loadingLabel);
  }

  private loadingMoreText(): string {
    return this.localizedOverride('tableLoadingMore', this.loadingMoreLabel);
  }

  private onLoadMore(): void {
    if (!this.loadingMore) this.emit('lr-load-more');
  }

  /** Release the previous base even when the empty state provides no replacement. */
  private observeBase(base: Element | undefined): void {
    if (this.observedBase === base) return;
    if (this.observedBase) this.resizeObserver?.unobserve(this.observedBase);
    if (base) this.resizeObserver?.observe(base);
    this.observedBase = base;
  }

  private observeTable(table: Element | undefined): void {
    if (this.observedTable === table) return;
    if (this.observedTable) this.resizeObserver?.unobserve(this.observedTable);
    if (table) this.resizeObserver?.observe(table);
    this.observedTable = table;
  }

  private observeHeaders(): void {
    // Without a header row, observe the same body cells used for sticky and resize measurements.
    const headers = new Set<Element>(
      this.columns.some((column) => column.sticky || column.resizable) ? this.#geometry.columnMeasureCells() : []
    );
    for (const header of this.observedHeaders) {
      if (!headers.has(header)) {
        this.resizeObserver?.unobserve(header);
        this.observedHeaders.delete(header);
      }
    }
    for (const header of headers) {
      if (!this.observedHeaders.has(header)) {
        this.observedHeaders.add(header);
        this.resizeObserver?.observe(header);
      }
    }
  }

  private get normalizedPageSize(): number {
    return finiteInteger(this.pageSize, DEFAULT_PAGE_SIZE, 1, MAX_PAGE_SIZE);
  }

  /** Cap explicit positive skeletonRows or derive a bounded count from pageSize. */
  private get effectiveSkeletonRows(): number {
    const explicit = finiteCount(this.skeletonRows, 0, MAX_SKELETON_ROWS);
    if (explicit > 0) return explicit;
    const pageSize = this.normalizedPageSize;
    return pageSize === DEFAULT_PAGE_SIZE ? DEFAULT_SKELETON_ROWS : Math.min(pageSize, MAX_SKELETON_ROWS);
  }

  /** Negative and non-finite totals fall back to the filtered row count. */
  private get matchingTotalItems(): number {
    const totalItems = finiteInteger(this.totalItems, -1);
    return totalItems >= 0 ? totalItems : this.view.matchingEntries().length;
  }

  /** Only server pagination can have an unknown total. */
  private get serverUnknownTotal(): boolean {
    return this.paginationMode === 'server' && this.unknownTotal;
  }

  private get pageCount(): number {
    const pageSize = this.normalizedPageSize;
    return pageSize > 0 ? Math.ceil(this.matchingTotalItems / pageSize) : 0;
  }

  private get appliedPage(): number {
    if (this.pageCount === 0) return 1;
    return finiteInteger(this.page, 1, 1, this.pageCount);
  }

  private renderGroupFooter(
    footer: { cells: unknown[]; total: unknown } | undefined, hasExpand: boolean, hasRowTotal: boolean
  ): TemplateResult | typeof nothing {
    if (!footer) return nothing;
    return html`<tr part="group-footer" role="row" aria-roledescription=${this.localize('tableRowTotal')}
      >${hasExpand ? html`<td part="group-footer-cell" role="gridcell" aria-hidden="true"></td>` : nothing}${this.columns.map(
        (col, index) => html`<td part="group-footer-cell" role="gridcell" data-col-key=${col.key} data-priority=${col.priority ?? nothing} data-align=${col.align ?? 'start'} data-sticky=${stickyDirection(col.sticky) ?? nothing} data-wrap=${columnWrap(col.wrap) ?? nothing}>${footer.cells[index] ?? ''}</td>`
      )}${hasRowTotal ? html`<td part="group-footer-cell" role="gridcell" data-align="end">${footer.total ?? ''}</td>` : nothing}</tr>`;
  }

  /** `rows` after filtering and (client-mode) sorting, ignoring pagination -- the same set
   *  `columns[].footer(rows)`/`grandTotal(rows)` and the heat-tint domain already compute over.
   *  Lets a consumer that needs "what the grid currently shows" (e.g. exporting the visible rows)
   *  read this instead of re-implementing filtering/sorting itself. Reads `matchingEntries()`'s
   *  existing memoized cache, so an unrelated update (a roving-tabindex move, an inline-editor
   *  open, ...) costs nothing extra here. Returns the same frozen array until its inputs change: mutating what this returns
   *  cannot reach or corrupt the table's own internal state. */
  get viewRows(): readonly T[] {
    return this.view.publicRows(this.view.matchingEntries());
  }

  /** `viewRows` sliced to the page currently rendered in `<tbody>` -- exactly the rows on screen
   *  right now. Same defensive-copy guarantee as `viewRows`. */
  get pageRows(): readonly T[] {
    return this.view.publicRows(this.view.renderedEntries());
  }

  private onFilterInput = (event: Event): void => {
    event.stopPropagation();
    const input = event.currentTarget as HTMLInputElement;
    this.filterText = input.value;
    this.emit('lr-filter-change', Object.freeze({ filterText: this.filterText }));
  };
  // The stylesheet hides the native search cancel button. Restore one-click clearing, the filter event
  // and input focus.
  private onClearFilter = (): void => {
    if (!this.filterText) return;
    this.filterText = '';
    const retainsFocus = captureFocusContinuity(this);
    this.emit('lr-filter-change', Object.freeze({ filterText: '' }));
    if (retainsFocus()) this.renderRoot.querySelector<HTMLInputElement>('[part="filter"]')?.focus();
  };
  /** Veto the nested request if a listener cancels lr-before-page-change or changes paging inputs. */
  private proposePageChange(event: CustomEvent<unknown>, requested: number, size: number): void {
    event.stopPropagation();
    const { page, pageSize, rows, totalItems, paginationMode, filterText, unknownTotal, hasNext } = this;
    const detail = Object.freeze({ page: requested, pageSize: size, offset: (requested - 1) * size });
    if (this.emit('lr-before-page-change', detail, { cancelable: true }).defaultPrevented ||
      !this.isConnected || this.page !== page || this.pageSize !== pageSize || this.rows !== rows ||
      this.totalItems !== totalItems || this.paginationMode !== paginationMode || this.filterText !== filterText ||
      this.unknownTotal !== unknownTotal || this.hasNext !== hasNext) event.preventDefault();
  }

  private onPaginationRequest = (event: CustomEvent<{ page: number }>): void => {
    this.proposePageChange(event, event.detail.page, this.normalizedPageSize);
  };

  private onPageSizeRequest = (event: CustomEvent<{ page: number; pageSize: number }>): void => {
    this.proposePageChange(event, event.detail.page, event.detail.pageSize);
  };

  private onPageSizeChange = (event: CustomEvent<{ page: number; pageSize: number }>): void => {
    event.stopPropagation();
    const { page, pageSize } = event.detail;
    if (this.paginationMode === 'client') {
      this.pageSize = pageSize;
      this.page = page;
    }
    this.emit('lr-page-change', Object.freeze({ page, pageSize, offset: (page - 1) * pageSize }));
  };

  /** Keep smaller page sizes reachable even when all rows fit on the current page. */
  private get pageSizeSelectorNeeded(): boolean {
    const smallest = this.pageSizeOptions[0];
    return smallest !== undefined && Math.min(smallest, this.normalizedPageSize) < this.matchingTotalItems;
  }

  private onPaginationChange = (event: Event): void => {
    event.stopPropagation();
    const { page } = (event as CustomEvent<{ page: number; pageSize?: number }>).detail;
    const size = this.normalizedPageSize;
    if (this.paginationMode === 'client') this.page = page;
    this.emit('lr-page-change', Object.freeze({ page, pageSize: size, offset: (page - 1) * size }));
  };

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.resize.themedMinimum = undefined;
    this.#navigation.beforeUpdate(changed);
    if ((changed.has('maxSelected') || changed.has('selectionMode')) && this._selectedKeys.size > this.multipleSelectionLimit) {
      this.commitSelectedKeys(this.trimSelectedKeys(new Set(this._selectedKeys)));
      if (this.hasUpdated) this.emit('lr-selection-change', Object.freeze({
        selectedRowKeys: this.asKeyList(Object.freeze([...this._selectedKeys])),
      }));
    }
    if (
      this.selectionMode === 'single' &&
      this._selectedKeys.size > 1 &&
      (changed.has('selectionMode') || changed.has('selectedRowKeys'))
    ) {
      const first = this._selectedKeys.values().next().value as string | number | undefined;
      this.selectedRowKeys = this.asKeySet(first === undefined ? new Set<string | number>() : new Set([first]));
      // Initial coercion sets the starting selection silently.
      if (this.hasUpdated) {
        const rowKeys = this.asKeyList(Object.freeze(first === undefined ? [] : [first]));
        this.emit('lr-selection-change', Object.freeze({ selectedRowKeys: rowKeys }));
      }
    }
    // Enforce single expansion before first paint, even for multiple seeded keys.
    if (
      this.expansionMode === 'single' &&
      this._expandedKeys.size > 1 &&
      (changed.has('expansionMode') || changed.has('expandedRowKeys'))
    ) {
      const first = this._expandedKeys.values().next().value as string | number | undefined;
      this.expandedRowKeys = this.asKeySet(first === undefined ? new Set<string | number>() : new Set([first]));
    }
    // Restore before first paint to avoid a second Lit update. Hydration must match server markup
    // first, so defer browser storage reads until after that render.
    this.seedFirstRenderState(this.restorePriorityColumnsVisible);
    this.resize.checkColumns(changed);
    this.view.refreshRows(changed);
    this.#navigation.resolveTarget();
    this.#editing.beforeUpdate(changed);
  }

  /** Apply measured sticky offsets to header and body cells after layout. */
  private applyStickyOffsets(writes: (() => void)[]): void {
    if (!this.columns.some((c) => c.sticky)) return;
    const offsets = this.#geometry.stickyOffsets();
    const cells = this.renderRoot.querySelectorAll<HTMLElement>('th[data-col-key], td[data-col-key]');
    const apply = () => cells.forEach(el => {
      const key = el.dataset['colKey'];
      if (key !== undefined && offsets.has(key))
        el.style.setProperty('--lr-table-sticky-offset', `${offsets.get(key)}px`);
    });
    writes.push(apply);
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    ensureLazyChildren(this, 'table');
    if (this.firstUpdateAnnouncementsReady && changed.has('filterText') && this.filterable) {
      this.announcements.announcePolite(this.localize('viewerSearchMatchCount', undefined, { count: this.view.matchingEntries().length }));
    }
    if (this.firstUpdateAnnouncementsReady && this.rowsTruncated &&
      (changed.has('rows') || changed.has('maxRows'))) {
      this.announcements.announcePolite(this.localize('tableRowLimit', undefined, {
        count: this.formatLocaleNumber(this.rows.length), pluralCount: this.rows.length,
      }));
    }
    if (this.firstUpdateAnnouncementsReady && changed.has('loading') && this.loading && !this.retainsRowsDuringLoad) {
      this.announcements.announcePolite(this.loadingText());
    }
    if (
      this.firstUpdateAnnouncementsReady && changed.has('loadingMore') && this.loadingMore &&
      !this.loading && this.shadowRoot?.querySelector('[part="more-button"]')
    ) {
      this.announcements.announcePolite(this.loadingMoreText());
    }
    // Lit marks error changed on mount. Only announce an initial failure when explicitly requested,
    // using the same sink and text as later transitions.
    const announcesErrorTransition =
      this.firstUpdateAnnouncementsReady && changed.has('error') && this.error;
    const announcesMountedError =
      !this.firstUpdateAnnouncementsReady && this.announce && this.error;
    if (announcesErrorTransition || announcesMountedError) {
      this.announcements.announceAssertive(this.localizedOverride('tableLoadFailed', this.errorHeading));
    }
    this.firstUpdateAnnouncementsReady = true;
    if (this.persistReady && changed.has('priorityColumnsVisible')) {
      writePersistedState(this.storageFullKey, { priorityColumnsVisible: this.priorityColumnsVisible }, this);
    }
    this.persistReady = true;
    // Combine all inactive settings into one warning per page.
    if (
      changed.has('columns') ||
      changed.has('revealColumnsLabel') ||
      changed.has('columnsHideLabel') ||
      changed.has('priorityColumnsVisible') ||
      changed.has('storageKey')
    ) {
      const inertMembers: string[] = [];
      const labelsInert = this.revealColumnsLabel !== undefined || this.columnsHideLabel !== undefined;
      if (labelsInert) inertMembers.push('`revealColumnsLabel`/`columnsHideLabel`');
      if (isPersistedPropertyExplicitlySet(this, 'priorityColumnsVisible')) {
        inertMembers.push('`priorityColumnsVisible`');
      }
      if (this.storageKey) inertMembers.push('`storageKey`');
      // Declarative tables can receive their columns after connecting.
      if (inertMembers.length > 0 && this.columns.length > 0 && !this.columns.some((col) => col.priority)) {
        devWarnOnce(
          INERT_PRIORITY_COLUMN_CONFIG_WARNING,
          `<lr-table>: ${inertMembers.join(', ')} ` +
            // The label entry names two members at once, so it reads plural on its own.
            (inertMembers.length > 1 || labelsInert ? 'have' : 'has') +
            ' no effect unless at least one column declares `priority`.'
        );
      }
    }
    const geometryChanged = changed.size === 0 || [...changed.keys()].some(key =>
      key !== 'selectedRowKeys' && key !== 'selectionMode' && key !== 'activeRowKey' && key !== 'activeColKey');

    // Empty-state transitions can replace the observed base.
    this.observeBase(this.renderRoot.querySelector('[part="base"]') ?? undefined);
    this.observeTable(this.renderRoot.querySelector('[part="table"]') ?? undefined);
    if (geometryChanged) this.observeHeaders();
    if (changed.has('stack') && this._stack === 'auto') this.scheduleLayoutSync();
    this.#navigation.restoreFocus();
    this.#navigation.focusEmptyState();
    this.#editing.afterUpdate(changed);
    // Changing hasHiddenPriorityColumns inside updated would schedule a nested Lit update. Defer until
    // the next microtask and skip disconnected hosts, whose boxes measure zero. Reconnect
    // resynchronizes layout.
    if (changed.has('columns')) this.#geometry.prioritiesStale = true;
    if (geometryChanged) queueMicrotask(() => { if (this.isConnected) this.syncLayoutGeometry(); });
  }

  /** Report accepted sorts in both modes. Only client mode applies them locally. */
  private activateColumn(key: string): void {
    this.#navigation.activeColKey = key;
    const col = this.view.columnsByKey.get(key);
    if (!col?.sortable) return;
    const { columns, sortKey, sortDir: previousDir, sortMode } = this;
    const sortDir =
      sortKey === key
        ? (previousDir === 'asc' ? 'desc' : 'asc')
        : col.defaultSortDir === 'asc' || col.defaultSortDir === 'desc' ? col.defaultSortDir : this.defaultSortDir;
    const request = Object.freeze({ phase: 'request', sortKey: col.key, sortDir } as const);
    if (this.emit('lr-sort-request', request, { cancelable: true }).defaultPrevented ||
      !this.isConnected || this.columns !== columns || this.sortKey !== sortKey ||
      this.sortDir !== previousDir || this.sortMode !== sortMode) return;
    if (sortMode === 'client') {
      this.sortKey = col.key;
      this.sortDir = sortDir;
    }
    this.emit('lr-sort', Object.freeze({ phase: 'commit', sortKey: col.key, sortDir } as const));
  }

  private commitSelectedKeys(next: Set<string | number>): void {
    if (next.size > this.maxRows) next = keySet(next, this.maxRows);
    const previous = this._selectedKeys;
    this.isRebind('selectedRowKeys', next, previous);
    this._selectedKeys = next;
    this.requestUpdate('selectedRowKeys', previous);
  }

  private activateRow(key: string): void {
    this.#navigation.activeRowKey = key;
    const entry = this.view.rowsByKey.get(key);
    if (entry === undefined) return;
    const { row, key: selectedKey } = entry;
    const { rows, rowKey, selectionMode, _selectedKeys } = this;
    this.emit('lr-row-activate', Object.freeze({ row }));
    if (!this.isConnected || this.rows !== rows || this.rowKey !== rowKey ||
      this.selectionMode !== selectionMode || this._selectedKeys !== _selectedKeys) return;
    if (selectionMode === 'single') {
      if (_selectedKeys.size === 1 && _selectedKeys.has(selectedKey)) return;
      this.commitSelectedKeys(new Set([selectedKey]));
      const rowKeys = this.asKeyList(Object.freeze([selectedKey]));
      this.emit('lr-selection-change', Object.freeze({ selectedRowKeys: rowKeys }));
    } else if (selectionMode === 'multiple') {
      const rawKey = selectedKey;
      const next = new Set(this._selectedKeys);
      if (next.has(rawKey)) next.delete(rawKey);
      else {
        if (this.multipleSelectionLimit === 0) return;
        next.add(rawKey);
      }
      this.commitSelectedKeys(this.trimSelectedKeys(next));
      const rowKeys = this.asKeyList(Object.freeze([...this._selectedKeys]));
      this.emit('lr-selection-change', Object.freeze({ selectedRowKeys: rowKeys }));
    }
  }

  /** Controlled expansion reports activation only. Self-managed expansion commits after
   * lr-row-expand-request and reports the applied toggle. Omit VetoWriteGuard because a listener must
   * call preventDefault to own the change. Writing expandedRowKeys alone still allows the commit. */
  private activateExpandToggle(key: string | number): void {
    const entry = this.view.rowsByKey.get(encodeKey(key));
    if (entry === undefined) return;
    const expanded = !this._expandedKeys.has(key);
    const detail = Object.freeze({ row: entry.row, rowKey: key as K, expanded });
    // Unknown modes fall back to controlled expansion.
    if (this.expansionMode !== 'single' && this.expansionMode !== 'multiple') {
      this.emit('lr-row-expand-toggle', detail);
      return;
    }
    const { expansionMode: mode, expandedContent, rows, rowKey, canExpand } = this;
    requestThenCommit({
      requestDetail: detail,
      emitRequest: (requestDetail, init: { cancelable: true }) =>
        this.emit('lr-row-expand-request', requestDetail, init),
      commit: () => {
        // Discard a proposal if the listener detached the table or changed expansion ownership,
        // content or row identity inputs.
        if (!this.isConnected || this.expansionMode !== mode || this.expandedContent !== expandedContent ||
          this.rows !== rows || this.rowKey !== rowKey || this.canExpand !== canExpand) return;
        // Start fresh in single mode to discard all previously seeded keys.
        let next =
          this.expansionMode === 'single' ? new Set<string | number>() : new Set(this._expandedKeys);
        if (expanded) next.add(key);
        else next.delete(key);
        if (next.size > this.maxRows) next = keySet(next, this.maxRows);
        // Report displaced rows after commit so listeners mirroring lr-row-expand-toggle see each
        // closure and the settled set.
        const displaced = [...this._expandedKeys].filter(
          (other) => other !== key && !next.has(other)
        );
        const previous = this._expandedKeys;
        this.isRebind('expandedRowKeys', next, previous);
        this._expandedKeys = next;
        this.requestUpdate('expandedRowKeys', previous);
        for (const other of displaced) {
          // A filtered or paged-out key has no row for event detail. Only expandedRowKeys reports its
          // removal.
          const displacedEntry = this.view.rowsByKey.get(encodeKey(other));
          if (displacedEntry === undefined) continue;
          this.emit(
            'lr-row-expand-toggle',
            Object.freeze({ row: displacedEntry.row, rowKey: other as K, expanded: false })
          );
        }
        this.emit('lr-row-expand-toggle', Object.freeze({ ...detail, expanded: next.has(key) }));
      },
    });
  }

  /** The rendered `<tr>` for one row key, or `null` when that row is not in the current render
   *  output (filtered out, paginated away, or never present). Public counterpart of the
   *  `data-row-key` attribute the row carries: the attribute's value is a type-tagged encoding
   *  (`string:a` vs `number:1`), and a consumer-supplied key is not safe to interpolate into a CSS
   *  selector unescaped, so resolve it through here instead of building one. Reads the DOM as it
   *  stands — `await table.updateComplete` before calling it after changing any input. */
  rowElement(rowKey: K): HTMLElement | null {
    return this.#navigation.rowElementForToken(encodeKey(rowKey));
  }

  /** The rendered `<td>` at one `(rowKey, columnKey)` pair, or `null` when either the row is not
   *  currently rendered or the column is not in `columns`. `columnKey` is the column's own `key`,
   *  which is exactly what the cell's public `data-col-key` attribute carries. Same
   *  `updateComplete` contract as {@link rowElement}. */
  cellElement(rowKey: K, columnKey: string): HTMLElement | null {
    return this.#navigation.cellElementForToken(encodeKey(rowKey), columnKey);
  }

  /** Opens the inline editor at one `(rowKey, columnKey)` pair -- the imperative entry point behind
   *  the `F2`/`Enter` keyboard shortcuts (`onRowKeyDown`) and the double-click pointer path
   *  (`onTableDoubleClick`), for a consumer that wants to bind its own key, menu action, or other
   *  trigger to the same effect. A no-op, not a throw, for an unknown row key, an unknown column
   *  key, or a column with no `editTrigger` at all -- exactly `startEditing`'s own guard, so this
   *  never opens a second, competing editor and never targets a column that has no editor to open.
   *
   *  An `editTrigger: 'always'` column's editor is already open from first paint, so there is
   *  nothing to *start*; this instead moves focus into that column's already-rendered editor,
   *  mirroring what `F2`/`Enter`/double-click do for a `'double-click'` column. Fire-and-forget --
   *  await `table.updateComplete` first if the newly-opened editor needs to be read back
   *  synchronously afterward (e.g. via {@link cellElement}). */
  editCell(rowKey: K, columnKey: string): void {
    const token = encodeKey(rowKey);
    const trigger = normalizedEditTrigger(this.view.columnsByKey.get(columnKey)?.editTrigger);
    if (trigger === undefined || !this.view.rowsByKey.has(token)) return;
    if (trigger === 'always') {
      this.#editing.focusCellEditor(token, columnKey);
      return;
    }
    this.#editing.startEditing(token, columnKey);
  }

  /** The rendered `[part='expanded-cell']` holding one row's `expandedContent(row)` output, or
   *  `null` when that row is not currently rendered, is not expanded, or renders no panel at all.
   *  {@link rowElement} deliberately cannot reach this: the panel is a *sibling* `<tr>` of the data
   *  row, not a descendant of it, so it carries its own `data-expanded-row-key` attribute (encoded
   *  exactly like `data-row-key`, and left off the data-row attribute so every existing
   *  `[data-row-key]` row query keeps resolving one element per row). Same `updateComplete`
   *  contract as {@link rowElement}. */
  expandedContentElement(rowKey: K): HTMLElement | null {
    const token = encodeKey(rowKey);
    const panel = [
      ...this.renderRoot.querySelectorAll<HTMLElement>('tbody tr[data-expanded-row-key]'),
    ].find((el) => el.dataset['expandedRowKey'] === token);
    return (panel?.querySelector('[part="expanded-cell"]') as HTMLElement | null) ?? null;
  }

  /** Keep the visible name stable. Use aria-expanded for state and the tooltip for the action. */
  private renderRevealColumnsButton(): TemplateResult {
    const actionLabel = this.priorityColumnsVisible
      ? this.localizedOverride('showFewerColumns', this.columnsHideLabel)
      : this.localizedOverride('showAllColumns', this.revealColumnsLabel);
    return html`<button
      part="reveal-columns-button"
      type="button"
      aria-expanded=${this.priorityColumnsVisible ? 'true' : 'false'}
      title=${actionLabel || nothing}
      @click=${this.toggleColumns}
    >${this.localize('tableAdditionalColumns')}</button>`;
  }
  private toggleColumns = (): void => {
    this.priorityColumnsVisible = !this.priorityColumnsVisible;
    this.emit(
      'lr-priority-columns-visibility-change',
      Object.freeze({ visible: this.priorityColumnsVisible })
    );
  };

  private onExpandToggleClick = (event: Event): void => {
    const row = (event.currentTarget as HTMLElement).closest<HTMLElement>('tr[data-row-key]');
    const token = row?.dataset['rowKey'];
    const entry = token === undefined ? undefined : this.view.rowsByKey.get(token);
    if (entry) this.activateExpandToggle(entry.key);
  };

  /** Ignore absent, throwing or unwritable row attribute results. */
  private rowAttributeMap(row: T, index: number): ReadonlyMap<string, string> | undefined {
    if (typeof this.rowAttributes !== 'function') return undefined;
    let value: unknown;
    try {
      value = this.rowAttributes(row, index);
    } catch {
      return undefined;
    }
    const { attributes, rejected } = normalizeRowAttributes(value);
    if (DEV_DIAGNOSTICS && rejected) {
      devWarnOnce(
        REJECTED_ROW_ATTRIBUTE_WARNING,
        '<lr-table>: `rowAttributes` returned an attribute that is not written. Only lowercase `data-*` names ' +
          '(not `data-row-key`, `data-stripe` or `data-lr-*`) and `aria-label`, `aria-description`, `aria-current` ' +
          'and `aria-rowindex` are allowed, with string, finite number or boolean values.'
      );
    }
    return attributes.size > 0 ? attributes : undefined;
  }

  /** Name row controls by key or by localized one-based display position. */
  private rowIdentity(key: string | number, entryIndex: number): string {
    return this.rowKey ? String(key) : getNumberFormat(this.effectiveLocale).format(entryIndex + 1);
  }

  /** Announce loading once through the table sink. Each skeleton defaults to announcing, so disable it
   * with a property binding. */
  private renderSkeletonPlaceholder(): TemplateResult {
    return html`<lr-skeleton part="skeleton" shape="rect" effect="sheen" .announce=${false}></lr-skeleton>`;
  }

  /** Match real column attributes and parts to preserve widths, sticky offsets and priority hiding.
   * Omit row keys and tabindex to exclude placeholders from activation and roving focus. */
  private renderSkeletonRows(hasExpand: boolean, hasRowTotal: boolean): TemplateResult[] {
    return Array.from(
      { length: this.effectiveSkeletonRows },
      () => html`<tr part="row" role="row" data-skeleton-row
        >${hasExpand ? html`<td part="expand-toggle-cell" role="gridcell"></td>` : nothing}${this.columns.map(
          (col) => html`<td
            part="cell"
            role="gridcell"
            data-col-key=${col.key}
            data-align=${col.align ?? 'start'}
            data-priority=${col.priority ?? nothing}
            data-sticky=${stickyDirection(col.sticky) ?? nothing}
          >${this.renderSkeletonPlaceholder()}</td>`
        )}${hasRowTotal ? html`<td part="row-total-cell" role="gridcell">${this.renderSkeletonPlaceholder()}</td>` : nothing}</tr>`
    );
  }

  private emptyCompactFor(branchDefault: boolean): boolean {
    const size = this.emptySize;
    return size === undefined ? branchDefault : isCompactEmptySize(size);
  }

  /** The failed-load content itself, shared by the in-grid error row and the standalone no-columns
   *  error branch in `render()` so the two cannot drift in copy, parts, or slot name -- both go
   *  through the shared {@link renderDataState} ladder renderer (`internal/data-state-renderer.ts`),
   *  which owns the `error`-prefixed part naming, the `error` slot wrapping, and the cancelable
   *  `lr-retry-request` request/commit pair. `compactDefault` differs between callers: the row sits inside
   *  an existing grid and defaults to compact, while the standalone branch owns the whole component
   *  box and matches the other full-area empty states. */
  private renderErrorContent(compactDefault: boolean): unknown {
    return renderDataState(
      this,
      {
        loading: false,
        error: true,
        empty: false,
        errorHeading: this.localizedOverride('tableLoadFailed', this.errorHeading),
        errorDescription: this.errorDescription,
        compact: this.emptyCompactFor(compactDefault),
        onRetry: () => {
          this.error = false;
        },
        emitRetryRequest: (detail, init: { cancelable: true }) => this.emit('lr-retry-request', detail, init),
      },
      'error',
      'lr-retry-request'
    );
  }

  /** Keep the header, filter and pagination mounted around one full-width error row with retry. */
  private renderErrorRow(colspan: number): TemplateResult {
    return html`<tr part="error-row" role="row"
      ><td part="error-cell" role="gridcell" colspan=${colspan}>${this.renderErrorContent(true)}</td></tr
    >`;
  }

  private get retainsRowsDuringLoad(): boolean {
    return this.loading && this.loadingAppearance === 'refresh' && this.columns.length > 0 && this.view.renderedEntries().length > 0;
  }

  private readonly blockRefreshingRowEvent = {
    capture: true,
    handleEvent(event: Event): void {
      event.preventDefault();
      event.stopImmediatePropagation();
    },
  };

  override render(): TemplateResult {
    // A skeleton needs a schema. Use the spinner until columns arrive.
    const skeletonLoading = this.loading && this.loadingAppearance === 'skeleton' && this.columns.length > 0;
    const refreshing = this.retainsRowsDuringLoad;
    if (this.loading && !skeletonLoading && !refreshing) {
      return html`<div part="base" aria-busy="true"><div part="loading" aria-hidden="true"><lr-spinner
            label-placement="after" aria-label=${this.loadingText()}>${this.loadingText()}</lr-spinner></div></div>`;
    }
    if (this.error && this.columns.length === 0) {
      // A failed schema load must show the error and retry control before the missing-columns message.
      // Without columns there is no grid to keep mounted.
      return html`${this.renderErrorContent(false)}`;
    }
    if (this.columns.length === 0) {
      // Reserve the empty slot for data results so it cannot hide a missing schema.
      return html`<lr-empty
        part="empty"
        exportparts="base:empty-base, icon:empty-icon, heading:empty-heading, description:empty-description, actions:empty-actions"
        size=${this.emptyCompactFor(false) ? 's' : nothing}
        heading=${this.localizedOverride('noColumns', this.emptyColumnsHeading)}
        description=${this.emptyColumnsDescription}
      ></lr-empty>`;
    }
    const gridAriaLabel = this.hostAccessibleLabel === '' ? '' : normalizeLabel(this.hostAccessibleLabel) ?? nothing;

    // Skip the empty result during loading and failure. Both skeletons and errors keep the surrounding
    // grid mounted.
    if (!skeletonLoading && !this.error && this.view.canonicalRowEntries().length === 0 && !this.filterable) {
      return html`<slot name="empty"
        ><lr-empty
          part="empty"
          exportparts="base:empty-base, icon:empty-icon, heading:empty-heading, description:empty-description, actions:empty-actions"
          size=${this.emptyCompactFor(false) ? 's' : nothing}
          heading=${this.localizedOverride('noData', this.emptyHeading)}
          description=${this.emptyDescription}
        ></lr-empty
      ></slot>`;
    }

    const focusedCol = this.#navigation.focusedColKey(this.#navigation.displayedColumnKeys());
    const focusedRow = this.#navigation.focusedRowKey();
    const hasColumnWidths = this.columns.some((col) => col.width || this.resizedColumnWidths.has(col.key));
    // Declared or resized widths require fixed layout. Preserve it across external renders during a
    // drag, even before the first pointer move creates a width. Only actual colgroup widths set
    // data-has-column-widths.
    const effectiveLayout =
      this.layout === 'fixed' || hasColumnWidths || this.resize.resizeState !== undefined ? 'fixed' : 'auto';
    const hasExpand = Boolean(this.expandedContent);
    const hasHeatTint = this.columns.some((col) => col.heatValue !== undefined);
    const heatDomain = this.view.computeHeatDomain(hasHeatTint);
    const barMaxima = this.view.barMaxima();
    const hasRowTotal = Boolean(this.rowTotal);
    const spanningColspan = this.columns.length + (hasExpand ? 1 : 0) + (hasRowTotal ? 1 : 0);
    const renderedEntries = this.view.renderedEntries();
    const stacked = this.stacked;
    const renderedGroupKeys = this.groupBy ? renderedEntries.map((entry) => this.groupBy!(entry.row)) : [];
    const groupFooters =
      this.groupBy && this.groupFooter
        ? this.view.groupFooterValues(this.view.matchingEntries(), this.groupBy, this.groupFooter, this.columns,
            this.grandTotal, hasRowTotal, this.effectiveLocale)
        : undefined;
    const renderedGroupRows = new Map<string | number, T[]>();
    if (this.groupLabel && this.groupHeaders) {
      renderedEntries.forEach((entry, index) => {
        const groupKey = renderedGroupKeys[index];
        if (groupKey === undefined) return;
        const rows = renderedGroupRows.get(groupKey);
        if (rows) rows.push(entry.row);
        else renderedGroupRows.set(groupKey, [entry.row]);
      });
    }
    // Keep previous and next controls available for unknown server totals.
    const hasPagination = skeletonLoading || this.pageCount > 1 || this.serverUnknownTotal || this.pageSizeSelectorNeeded;
    const filterLabel = this.localizedOverride('tableFilterLabel', this.filterLabel);
    const filterPlaceholder = this.localizedOverride('tableFilterPlaceholder', this.filterPlaceholder);
    const tableContent =
      renderedEntries.length === 0 && !skeletonLoading && !this.error
        ? html`<slot name="empty"
            ><lr-empty
              part="empty"
              exportparts="base:empty-base, icon:empty-icon, heading:empty-heading, description:empty-description, actions:empty-actions"
              size=${this.emptyCompactFor(true) ? 's' : nothing}
              heading=${this.view.canonicalRowEntries().length > 0
                ? this.localizedOverride('noMatches', this.emptyHeading)
                : this.localizedOverride('noData', this.emptyHeading)}
              description=${this.emptyDescription}
            ></lr-empty
          ></slot>`
        : html`<table
            part="table"
            role="grid"
            aria-label=${gridAriaLabel}
            aria-labelledby=${gridAriaLabel === nothing && this.caption
              ? this.captionId
              : nothing}
            tabindex=${refreshing ? '-1' : nothing}
            aria-busy=${refreshing ? 'true' : 'false'}
            aria-multiselectable=${String(this.selectionMode === 'multiple')}
            ?data-has-column-widths=${hasColumnWidths}
            data-layout=${effectiveLayout}
            @click=${this.#navigation.onClick}
            @keydown=${this.#navigation.onKeyDown}
            @dblclick=${this.#editing.onTableDoubleClick}
            @focusin=${this.#editing.onFocusIn}
          >${this.caption ? html`<caption part="caption" id=${this.captionId}>${this.caption}</caption>` : nothing}<colgroup
              >${hasExpand ? html`<col style=${styleMap({ 'inline-size': 'var(--lr-icon-button-size)' })} />` : nothing}${this.columns.map(
                (col) =>
                  html`<col
                    data-col-key=${col.key}
                    data-priority=${col.priority ?? nothing}
                    style=${styleMap({
                      // Sanitize CSS lengths because SSR serializes styleMap into a single declaration
                      // string.
                      'inline-size': this.resize.renderedColumnWidth(col),
                      'min-inline-size': sanitizeCssLength(col.minWidth, 'height'),
                      'max-inline-size': sanitizeCssLength(col.maxWidth, 'height'),
                    })}
                  />`
              )}${hasRowTotal ? html`<col />` : nothing}</colgroup
            >${this.withoutHeaderRow ? nothing : html`<thead part="head"
              ><tr role="row"
                >${hasExpand ? html`<th part="header-cell" role="columnheader" data-row-expand-toggle scope="col"><span class="sr-only">${this.localize('details')}</span></th>` : nothing}${this.columns.map((col) => {
                  const active = Boolean(col.sortable) && this.sortKey === col.key;
                  const ariaSort = active ? (this.sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
                  const headerAriaLabel = normalizeLabel(col.ariaLabel) ?? (normalizeLabel(col.label) ? undefined : col.key);
                  return html`<th
                    part="header-cell"
                    role="columnheader"
                    scope="col"
                    data-col-key=${col.key}
                    data-align=${col.align ?? 'start'}
                    data-priority=${col.priority ?? nothing}
                    data-sticky=${stickyDirection(col.sticky) ?? nothing}
                    data-resizable=${col.resizable ? '' : nothing}
                    ?data-sortable=${col.sortable}
                    aria-sort=${col.sortable ? ariaSort : nothing}
                    aria-label=${headerAriaLabel ?? nothing}
                    tabindex=${live(col.key === focusedCol ? '0' : '-1')}
                    style=${styleMap({
                      // Auto layout ignores <col> min sizes; a header cell's own min-inline-size is honoured.
                      'min-inline-size': effectiveLayout === 'auto' ? sanitizeCssLength(col.minWidth, 'height') : undefined,
                    })}
                  >${typeof col.headerCell === 'function' ? col.headerCell(col) : col.label}${active || (col.sortable && this.sortIndicators === 'all')
                      ? html` <span part=${active ? 'sort-icon sort-icon-active' : 'sort-icon sort-icon-inactive'}
                          data-dir=${active ? this.sortDir : nothing} aria-hidden="true">${active ? chevronIcon() : sortIcon()}</span>`
                      : nothing}${effectiveLayout === 'auto' ? this.#editing.renderSizer(col) : nothing}${this.resize.renderHandle(col)}</th>`;
                })}${hasRowTotal ? html`<th part="header-cell" role="columnheader" data-row-total scope="col" aria-label=${this.localize('tableRowTotal')}></th>` : nothing}</tr
            ></thead>`}<tbody ?inert=${refreshing}
              @click=${refreshing ? this.blockRefreshingRowEvent : nothing}
              @dblclick=${refreshing ? this.blockRefreshingRowEvent : nothing}
              @keydown=${refreshing ? this.blockRefreshingRowEvent : nothing}
              @change=${refreshing ? this.blockRefreshingRowEvent : nothing}
              >${skeletonLoading
                ? this.renderSkeletonRows(hasExpand, hasRowTotal)
                : this.error && !refreshing
                ? this.renderErrorRow(spanningColspan)
                : repeat(
                    renderedEntries,
                    (entry) => entry.key,
                    (entry, entryIndex) => {
                      const { row, key, token } = entry;
                      const rowName = this.rowIdentity(key, entryIndex);
                      const selected = this._selectedKeys.has(key);
                      const canExpandRow = hasExpand && (this.canExpand ? this.canExpand(row) : true);
                      const rowExpanded = canExpandRow && this._expandedKeys.has(key);
                      const groupKey = renderedGroupKeys[entryIndex];
                      const previousGroupKey = entryIndex > 0 ? renderedGroupKeys[entryIndex - 1] : undefined;
                      const isNewGroup =
                        this.groupBy !== undefined && this.groupHeaders &&
                        (entryIndex === 0 || !sameGroupKey(groupKey, previousGroupKey));
                      return [
                        isNewGroup
                          ? html`<tr part="group-row" role="row"
                              ><td part="group-cell" role="gridcell" colspan=${spanningColspan}>${this.groupLabel
                                  ? this.groupLabel(groupKey!, renderedGroupRows.get(groupKey!) ?? [])
                                  : String(groupKey)}</td></tr
                            >`
                          : nothing,
                        html`<tr
                          part="row"
                          role="row"
                          data-row-key=${token}
                          ?data-stripe=${entryIndex % 2 === 0}
                          aria-selected=${this.selectionMode === 'none' ? nothing : selected ? 'true' : 'false'}
                          aria-keyshortcuts=${this.rowActivation ? 'Enter Space' : nothing}
                          tabindex=${live(token === focusedRow ? '0' : '-1')}
                          ${applyRowAttributes(this.rowAttributeMap(row, entryIndex))}
                        >${hasExpand
                            ? html`<td part="expand-toggle-cell" role="gridcell">${canExpandRow
                                  ? html`<button
                                      type="button"
                                      part="row-expand-toggle"
                                      aria-expanded=${String(rowExpanded)}
                                      aria-label=${callbackLabel(() => this.rowExpandLabel?.(row, rowExpanded)) ??
                                      this.localize('dataGridToggleRow', undefined, { row: rowName })}
                                      @click=${this.onExpandToggleClick}
                                    ><span part="row-expand-icon" aria-hidden="true">${chevronIcon()}</span></button>`
                                  : nothing}</td>`
                            : nothing}${this.columns.map((col, columnIndex) => {
                            const heatShare = this.view.heatShare(col, row, heatDomain);
                            const cellStyle = typeof col.cellStyle === 'function' ? sanitizeCellStyle(readCellStyle(col, row)) : undefined;
                            const tintedStyle = heatShare === null ? cellStyle : { ...cellStyle, '--lr-table-heat-t': heatShare };
                            // Only transient editors use editingCell. Persistent editors render from
                            // first paint.
                            const trigger = normalizedEditTrigger(col.editTrigger);
                            const alwaysOn = trigger === 'always';
                            // Keep closed double-click cells arrow-reachable with tabindex=-1 without
                            // adding tab stops.
                            const doubleClickEditable = trigger === 'double-click';
                            const editing =
                              alwaysOn ||
                              (doubleClickEditable &&
                                this.editingCell?.rowKey === token &&
                                this.editingCell.columnKey === col.key);
                            // Empty titles suppress ancestor tooltips, so omit them. Hide tooltips
                            // while editing.
                            const cellTitle = editing ? undefined : col.cellTitle?.(row);
                            // Bind flush because cellStyle may preserve whitespace.
                            const label = stacked && col.stackLabel !== false ? html`<span part="cell-label" aria-hidden="true">${col.label}</span>` : nothing;
                            const rawBody = editing
                              ? this.#editing.renderEditor(row, col, token, alwaysOn, `cell-error-${entryIndex}-${columnIndex}`, renderedEntries.length > 1 ? rowName : undefined)
                              : renderCellContent(col, row);
                            const body = editing ? rawBody : renderBarCell(rawBody, this.view.barShare(col, row, barMaxima));
                            // Keep row headers and ordinary cells aligned except for their native
                            // semantics.
                            if (col.rowHeader === true) {
                              return html`<th
                              part="cell"
                              role="rowheader"
                              scope="row"
                              data-row-header
                              data-col-key=${col.key}
                              ?data-stack-full=${stacked && this._stackLayout === 'wrap' && col.stackSpan === 'full'}
                              data-align=${col.align ?? 'start'}
                              data-priority=${col.priority ?? nothing}
                              data-sticky=${stickyDirection(col.sticky) ?? nothing}
                              data-wrap=${columnWrap(col.wrap) ?? nothing}
                              ?data-heat=${heatShare !== null}
                              ?data-editable=${doubleClickEditable}
                              tabindex=${doubleClickEditable ? '-1' : nothing}
                              title=${cellTitle || nothing}
                              style=${styleMap(tintedStyle ?? EMPTY_CELL_STYLE)}
                              >${label}${body}</th
                            >`;
                            }
                            return html`<td
                              part="cell"
                              role="gridcell"
                              data-col-key=${col.key}
                              ?data-stack-full=${stacked && this._stackLayout === 'wrap' && col.stackSpan === 'full'}
                              data-align=${col.align ?? 'start'}
                              data-priority=${col.priority ?? nothing}
                              data-sticky=${stickyDirection(col.sticky) ?? nothing}
                              data-wrap=${columnWrap(col.wrap) ?? nothing}
                              ?data-heat=${heatShare !== null}
                              ?data-editable=${doubleClickEditable}
                              tabindex=${doubleClickEditable ? '-1' : nothing}
                              title=${cellTitle || nothing}
                              style=${styleMap(tintedStyle ?? EMPTY_CELL_STYLE)}
                              >${label}${body}</td
                            >`;
                          })}${hasRowTotal ? html`<td part="row-total-cell" role="gridcell">${this.rowTotal?.(row)}</td>` : nothing}</tr
                        >`,
                        rowExpanded
                          ? html`<tr part="expanded-row" role="row" data-expanded-row-key=${token}
                              ><td part="expanded-cell" role="gridcell" colspan=${spanningColspan}>${this.expandedContent?.(row)}</td></tr
                            >`
                          : nothing,
                        this.renderGroupFooter(groupFooters?.get(key), hasExpand, hasRowTotal),
                      ];
                    }
                  )}</tbody
            >${this.columns.some((c) => c.footer)
              ? html`<tfoot part="foot"
                  ><tr part="footer-row" role="row"
                    >${hasExpand ? html`<td part="footer-cell" role="gridcell" aria-hidden="true"></td>` : nothing}${this.columns.map(
                      (col) => html`<td part="footer-cell" role="gridcell" data-col-key=${col.key} data-priority=${col.priority ?? nothing} data-align=${col.align ?? 'start'} data-sticky=${stickyDirection(col.sticky) ?? nothing} data-wrap=${columnWrap(col.wrap) ?? nothing}>${this.view.aggregate(col.footer, col, col) ?? ''}</td>`
                    )}${hasRowTotal
                      ? html`<td part="footer-cell" role="gridcell" data-align="end">${this.view.aggregate(this.grandTotal) ?? ''}</td>`
                      : nothing}</tr
                ></tfoot>`
              : nothing}</table
          >`;

    // Bind flush throughout because inherited white-space can expose template indentation.
    return html`${this._stack === 'auto' ? html`<div class="stack-probe" aria-hidden="true"></div>` : nothing}<div
        part="base" ?data-force-visible=${this.priorityColumnsVisible} ?data-stacked=${this.stacked}
        data-stack-header=${this.stacked && this._stackHeader !== 'visible' ? this._stackHeader : nothing} aria-busy=${skeletonLoading || refreshing ? 'true' : 'false'}
        >${skeletonLoading
          ? html`<div part="loading" class="sr-only" aria-hidden="true">${this.loadingText()}</div>`
          : nothing}${this.filterable
          ? html`<label part="filter-label">${filterLabel}<input
                part="filter"
                type="search"
                dir=${this.filterText ? 'auto' : nothing}
                .value=${live(this.filterText ?? '')}
                placeholder=${filterPlaceholder}
                aria-label=${filterLabel}
                spellcheck=${this.spellcheck}
                autocapitalize=${this.autocapitalize || nothing}
                autocorrect=${this.autoCorrect || nothing}
                @input=${this.onFilterInput}
                @change=${this.#editing.stopOwnedEvent}
                @focus=${this.#editing.relayEditorFocusEvent}
                @blur=${this.#editing.relayEditorFocusEvent}
              />${this.filterText
                ? html`<button
                    part="filter-clear"
                    type="button"
                    aria-label=${this.localize('clear')}
                    @click=${this.onClearFilter}
                  ><span aria-hidden="true" inert>${closeIcon()}</span></button>`
                : nothing}</label>`
          : nothing}${tableContent}${this.rowsTruncated
          ? html`<div part="row-limit">${this.localize('tableRowLimit', undefined, {
              count: this.formatLocaleNumber(this.rows.length), pluralCount: this.rows.length,
            })}</div>`
          : nothing}${this.priorityToggleAvailable ? this.renderRevealColumnsButton() : nothing}${this.hasMore
          ? html`<button part="more-button" type="button"
              aria-disabled=${this.loadingMore ? 'true' : 'false'}
              aria-busy=${this.loadingMore ? 'true' : 'false'}
              @click=${this.onLoadMore}
            >${this.loadingMore ? this.loadingMoreText() : this.localizedOverride('loadMore', this.moreLabel)}</button>`
          : nothing}${hasPagination
          ? html`<lr-pagination
              part="pagination"
              exportparts="summary:pagination-summary, controls:pagination-controls, pages:pagination-pages, page:pagination-page, page-current:pagination-page-current, page-field:pagination-page-field, page-input:pagination-page-input, page-count:pagination-page-count, button:pagination-button, page-size:pagination-page-size"
              .format=${this.paginationFormat}
              .withSummary=${this.paginationWithSummary}
              .page=${this.page}
              .pageSize=${this.normalizedPageSize}
              .pageSizeOptions=${this.pageSizeOptions}
              .total=${this.serverUnknownTotal ? -1 : this.matchingTotalItems}
              .hasNext=${this.hasNext}
              .strings=${this.strings}
              @lr-before-page-change=${this.onPaginationRequest}
              @lr-activate=${this.#editing.stopOwnedEvent}
              @lr-page-change=${this.onPaginationChange}
              @lr-before-page-size-change=${this.onPageSizeRequest}
              @lr-page-size-change=${this.onPageSizeChange}
            ></lr-pagination>`
          : nothing}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-table': LyraTable;
  }
}
