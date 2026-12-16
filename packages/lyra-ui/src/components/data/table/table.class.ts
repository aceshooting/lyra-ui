import { needsLocalizedNumberField } from '../../../internal/native-number-locale.js';
import { tag } from '../../../internal/prefix.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { readOwnArrayLength } from '../../../internal/data-descriptors.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import { safeLinkHref } from '../../../internal/safe-url.js';
import { foldSearchText, prepareNeedle } from '../../../internal/search-haystack.js';
import { compareNullable } from '../../../internal/sort-compare.js';
import { createInputMemo } from '../../../internal/input-memo.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import type { LyraPaginationFormat } from '../pagination/pagination.class.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { live } from 'lit/directives/live.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { styleMap } from '../../../internal/style-map.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { isRtl } from '../../../internal/rtl.js';
import { srOnly, nextId } from '../../../internal/a11y.js';
import { finiteCount, finiteInteger, finiteRatio } from '../../../internal/numbers.js';
import { trueDefaultBooleanConverter, blankNumberConverter } from '../../../internal/converters.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { CollectionSourceTracker } from '../../../internal/collection-source-tracker.js';
import { readPersistedState, writePersistedState } from '../../../internal/persisted-state.js';
import {
  definePersistedProperty,
  isPersistedPropertyExplicitlySet,
} from '../../../internal/persisted-restore.js';
import { styles } from './table.styles.js';
import { chevronIcon, closeIcon, sortIcon } from '../../../internal/icons.js';
import { pageSizeChoices } from '../../../internal/page-size.js';
// Type-only: registration (and the code) of the composed `<lr-empty>` comes from `lr-table.ts`.
import type {} from '../../overlays/empty/empty.class.js';
import {
  literalSetConverter,
  trueDefaultSpellcheckConverter as spellcheckConverter,
} from '../../../internal/converters.js';
import { captureFocusContinuity, mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { rowAttributes as applyRowAttributes } from './table-row-attributes.js';
import { optionalSizeConverter, type LyraLabelDisplay, type LyraSize } from '../../../internal/variants.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { ColumnResizePointerSession, columnResizeAriaValues, columnResizeKeyboardWidth, columnResizePointerWidth, columnResizeWidth } from '../../../internal/column-resize.js';
import { isHandledOrComposingKey, isRepeatedActivationKey, isRovingTargetAvailable, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { renderDataState } from '../../../internal/data-state-renderer.js';
import { DEFAULT_SKELETON_ROWS, TABLE_OVERRIDE_MESSAGE_KEYS, MAX_SKELETON_ROWS, MAX_PAGE_SIZE, MAX_TABLE_COLLECTION_ENTRIES, MAX_TABLE_ROWS, TABLE_SCROLL_OVERFLOW_TOLERANCE_PX, DEFAULT_RESIZE_MIN_WIDTH_PX, MISSING_CELL_RENDERER_WARNING, MISSING_ACCESSIBLE_NAME_WARNING, INERT_PRIORITY_COLUMN_CONFIG_WARNING, RESERVED_CELL_PART_WARNING, REJECTED_ROW_ATTRIBUTE_WARNING, HEADER_CELL_SELECTOR, BODY_CELL_SELECTOR, reservedCellPartNames, normalizeRowAttributes, admitSnapshot, keySet, storedKeySetFacade, isCompactEmptySize, TABLE_LAYOUT, TABLE_STACK, TABLE_STACK_LAYOUT, TABLE_STACK_HEADER, TABLE_CAPTION_DISPLAY, TABLE_PAGINATION_FORMAT, TABLE_SELECTION_MODE, TABLE_EXPANSION_MODE, TABLE_SORT_MODE, TABLE_SCROLL_MODE, TABLE_PAGINATION_MODE, TABLE_LOADING_APPEARANCE, TABLE_SORT_DIRECTION, cellContentPartNames, stickyDirection, columnWrap, sanitizeCellStyle, normalizedEditTrigger, encodeKey, isImmutableSearchRow, createFilterStringifier, eventInteractiveTarget, type TableLoadingAppearance, type OwnedAnimationFrame, type TableResizeState, type TableRovingFocusSnapshot, type TableRowEntry, type TableSelectionMode, type TableExpansionMode, type TableSortMode, type TableSortIndicators, type TableScrollMode, type TableSortDirection, type TableStackMode, type TableStackLayout, type TableStackHeader, type TableRowAttributes, type TableGroupFooter, type TableColumn, type LyraTableEventMap } from './table-support.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_dataGridToggleRow, LYRA_DEFAULT_noColumns, LYRA_DEFAULT_resizeColumn, LYRA_DEFAULT_showAllColumns, LYRA_DEFAULT_showFewerColumns, LYRA_DEFAULT_tableAdditionalColumns, LYRA_DEFAULT_tableEditCell, LYRA_DEFAULT_tableEditCellInRow, LYRA_DEFAULT_tableFilterLabel, LYRA_DEFAULT_tableFilterPlaceholder, LYRA_DEFAULT_tableLoading, LYRA_DEFAULT_tableLoadingMore, LYRA_DEFAULT_tableRowLimit, LYRA_DEFAULT_tableRowTotal } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_details, LYRA_DEFAULT_loadMore, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_noMatches, LYRA_DEFAULT_resizeValuePixels, LYRA_DEFAULT_retry, LYRA_DEFAULT_tableLoadFailed, LYRA_DEFAULT_viewerSearchMatchCount } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { TableLoadingAppearance, TableEdgeAlign, TableColumnEditTrigger, TableColumnEditOption, TableSelectionMode, TableExpansionMode, TableSortMode, TableSortIndicators, TableScrollMode, TableSortDirection, TableStackMode, TableStackLayout, TableStackHeader, TableRowAttributes, TableRowAttributeValue, TableGroupFooter, TableColumnWrap, TableSortRequestDetail, TableSortCommitDetail, TableSortDetail, TableColumn, LyraTableEventMap } from './table-support.js';
/** Bounded client projection used by a bare table. Pagination keeps every row reachable while
 * avoiding an unbounded row-by-column DOM allocation. */
const DEFAULT_PAGE_SIZE = 100;
/** The share `barShare()` formats for an empty or non-positive bar. */
const EMPTY_BAR_SHARE = '0.00%';
/** One shared declaration map for every cell with no style of its own. */
const EMPTY_CELL_STYLE: Readonly<Record<string, string>> = Object.freeze({});

/** SameValueZero, the equality `Map` buckets group keys by, so consecutive `NaN` keys stay one
 *  group in the header and subtotal passes exactly as they do in the grouped sort. */
function sameGroupKey(left: unknown, right: unknown): boolean {
  return left === right || (left !== left && right !== right);
}

/**
 * `<lr-table>` — a sort/select-aware data table. Sorting is a cancelable request followed by a
 * committed `lr-sort` (client mode reorders rows; server mode leaves order to the caller);
 * selection and expansion are opt-in and self-managed; a failed load keeps the grid's context
 * through `error`, its slot and `lr-retry-request`. Behavior, precedence rules and examples:
 * `llms/data.md`.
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
 *   `selectionMode` flip to `'single'` coercing an existing multi-row selection down to one key.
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
 *   roving-focus stop -- see the keyboard paragraph above.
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

  /** The value each snapshotting collection setter last received. */
  private readonly assignedSources = new CollectionSourceTracker();

  /** Whether assigning `value` to `name` is a rebind rather than a change: the exact value that
   *  property last received, or its current snapshot read back. Declarative hosts re-commit
   *  object and array bindings on every render. */
  // A public setter bumps its assignment counter before asking `matches()`, and records the source
  // only once its snapshot published: a write made while another is being read always wins, even
  // one that rebinds the current value, and a superseded source can be assigned again.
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
    // Rebuilt here rather than in `willUpdate()`, so a synchronous `viewRows`, `pageRows` or
    // `editCell()` right after the assignment already resolves the new definitions.
    this.columnsByKey = byKey;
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
      // Without the original source, only the length recorded at admission can tell whether rows
      // beyond the retained snapshot existed.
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
  /** Truncation needs admission itself to have stopped at `maxRows`: a source that ended, or threw,
   *  before the limit supplied everything it could, whatever its `length` claims. Stopped at the
   *  limit, a plain array is complete when its `length` equals what was read (any other, or an
   *  unreadable, length means more rows exist, and nothing past the limit is read to find out),
   *  while an array with its own iterator is asked for one more value, since its `length` says
   *  nothing about what it yields.
   *  `retainedSourceLength` is the recorded length of a source that is no longer available. */
  private admitRows(value: readonly T[], assignment: number, retainedSourceLength?: number): void {
    if (assignment !== this.rowsAssignment) return;
    const previous = this._rows;
    const sourceLength = retainedSourceLength === undefined ? readOwnArrayLength(value) : undefined;
    const { rows, stoppedAtLimit, more } = admitSnapshot(value, this.maxRows);
    if (assignment !== this.rowsAssignment) return;
    const truncated = retainedSourceLength === undefined
      ? stoppedAtLimit && (more ?? sourceLength !== rows.length)
      : retainedSourceLength > rows.length;
    // What a later re-admission without the source (collected) compares against.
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
    // The internal store is the `string | number` union every code path here works in; `K` only
    // narrows what a parameterized element promises its consumer, so the facade is re-typed at
    // this boundary rather than threading the parameter through the private normalizers.
    return storedKeySetFacade(this._selectedKeys) as ReadonlySet<K>;
  }
  set selectedRowKeys(value: ReadonlySet<K>) {
    const assignment = ++this.selectedKeysAssignment;
    if (this.assignedSources.matches('selectedRowKeys', value, storedKeySetFacade(this._selectedKeys))) return;
    const next = keySet(value ?? [], this.maxRows);
    // A write made while the source was being read (from its own iterator) is the later one.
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
    // A write made while the source was being read (from an accessor) is the later one.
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
    // Re-typed at the public boundary for the same reason as `selectedRowKeys` above.
    return storedKeySetFacade(this._expandedKeys) as ReadonlySet<K>;
  }
  set expandedRowKeys(value: ReadonlySet<K>) {
    const assignment = ++this.expandedKeysAssignment;
    if (this.assignedSources.matches('expandedRowKeys', value, storedKeySetFacade(this._expandedKeys))) return;
    const next = keySet(value ?? [], this.maxRows);
    // A write made while the source was being read (from its own iterator) is the later one.
    if (assignment !== this.expandedKeysAssignment) return;
    this.assignedSources.record('expandedRowKeys', value);
    const previous = this._expandedKeys;
    this._expandedKeys = next;
    this.requestUpdate('expandedRowKeys', previous);
  }
  private expandedKeysAssignment = 0;

  /** Re-types an internally computed key set for a write to `selectedRowKeys`/`expandedRowKeys`.
   *  Every key this component derives is the `string | number` union `keyOf()` produces, while a
   *  parameterized element's public surface promises the narrower `K`; the two are only
   *  convertible through `unknown`, so the conversion lives in these two helpers rather than at
   *  each of the six call sites. Nothing is normalized away by going through it -- both setters
   *  re-run `keySet()` on whatever they receive. */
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

  /** Skips the very first `updated()` pass so mounting never writes to storage -- `willUpdate()`
   *  restored `priorityColumnsVisible` on that first pass, and Lit has already flipped `hasUpdated` to true
   *  by the time `updated()` runs, so a dedicated flag is needed. Mirrors `lr-app-rail`'s
   *  `persistReady`. */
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

  /** Roving-tabindex position among header cells; `null` until a header is
   *  clicked/navigated to, at which point `focusedColKey()` falls back to
   *  the first column. */
  private _activeColKey: string | null = null;
  private get activeColKey(): string | null { return this._activeColKey; }
  private set activeColKey(value: string | null) {
    this._activeColKey = value;
    this.patchRovingTabStop(HEADER_CELL_SELECTOR, 'data-col-key', value);
  }
  /** Roving-tabindex position among body rows; `null` until a row is
   *  clicked/navigated to, at which point `focusedRowKey()` falls back to
   *  the first surviving `selectedRowKeys` member (if it matches a row) or the first row. */
  private _activeRowKey: string | null = null;
  private get activeRowKey(): string | null { return this._activeRowKey; }
  private set activeRowKey(value: string | null) {
    this._activeRowKey = value;
    this.patchRovingTabStop('tbody tr[data-row-key]', 'data-row-key', value);
  }

  private patchRovingTabStop(selector: string, attribute: string, value: string | null): void {
    const next = value === null ? null : this.elementWithAttribute(selector, attribute, value);
    if (!next) return;
    const previous = this.renderRoot.querySelector<HTMLElement>(`${selector}[tabindex="0"]`);
    if (previous && previous !== next) previous.tabIndex = -1;
    next.tabIndex = 0;
  }
  @state() private editingCell: { rowKey: string; columnKey: string } | null = null;
  /** The persistent (`editTrigger: 'always'`) editor cell that most recently took focus, recorded by
   *  the delegated `focusin` handler. `repeat()` is keyed by row key, so a re-sort *moves* the
   *  `<input>` node (its typed value rides along) rather than recreating it -- but a DOM move drops
   *  focus, so `updated()` puts it back. Deliberately non-reactive: it tracks focus, and writing it
   *  must never schedule a render. */
  private focusedEditorCell: { rowKey: string; columnKey: string } | null = null;
  /** Whether `focusedEditorCell` still actually held focus when the in-flight update started.
   *  Captured in `willUpdate()`, i.e. before `render()` has had the chance to move the node out
   *  from under it. Without this, a record left behind by a user who has since clicked away
   *  entirely (no `focusin` reaches this component to clear it) would let any later, unrelated
   *  update yank focus back into the table. */
  private editorHadFocusBeforeUpdate = false;
  /** Rendered row index of a closing editor that held focus, captured in `willUpdate()`. */
  private closingEditorRowIndex = 0;
  /** Whether the double-click editor the in-flight update closes held focus when it closed. */
  private closingEditorHadFocus = false;
  /** Focused roving member captured before a controlled collection update removes or moves its
   * DOM node. `targetKey` is resolved from the new collection before render; `updated()` only has
   * to put focus on the already-correct `tabindex="0"` owner. */
  private rovingFocusSnapshot: TableRovingFocusSnapshot | null = null;
  /** Focus held inside the grid as a row update starts; it moves to the empty state if the grid goes. */
  private gridFocusBeforeUpdate: Element | null = null;
  private _resizedColumnWidths = new Map<string, number>();

  /** Opened immediately before each cancelable `lr-column-resize-request` proposal and read immediately
   *  after it. Both commit paths apply the new width optimistically and roll it back when the
   *  event is vetoed -- a write that lands *after* the synchronous dispatch, so without this it
   *  also overwrites a width a listener resolved for itself from inside that dispatch (it refuses
   *  the proposed step and drives the component's own resize affordance instead). Tracking that a
   *  write happened, rather than comparing before/after widths, is what keeps "the listener chose
   *  this width" distinguishable from "nothing touched it". */
  private readonly resizeWriteGuard = new VetoWriteGuard();

  /** Accessor-backed purely so every write marks `resizeWriteGuard`; the map itself is replaced,
   *  never mutated in place. */
  @state()
  private get resizedColumnWidths(): Map<string, number> {
    return this._resizedColumnWidths;
  }

  private set resizedColumnWidths(value: Map<string, number>) {
    const previous = this._resizedColumnWidths;
    this._resizedColumnWidths = value;
    markVetoGuardWrite(this.resizeWriteGuard);
    this.requestUpdate('resizedColumnWidths', previous);
  }

  private resizeState?: TableResizeState;
  /** Window that owns the active resize gesture's global pointer listeners. */
  private readonly resizePointer = new ColumnResizePointerSession(
    (event) => this.onResizePointerMove(event),
    (event) => this.onResizePointerEnd(event),
    (event) => this.onResizePointerEnd(event),
  );

  private rowsByKey = new Map<string, TableRowEntry<T>>();
  private rowsLocale?: string;
  private columnsByKey = new Map<string, TableColumn<T>>();

  /** Watches `[part='base']` and `[part='table']` for the size changes that
   *  `recomputeHiddenPriorityColumns()`'s measured-overflow check reacts to — so a
   *  `priority` column flipping hidden/visible from an *external* width
   *  change (a window resize, an ancestor flex-layout reflow, ...) is caught
   *  even though no Lit-tracked property changed. Mirrors
   *  lite-chart.class.ts's connectedCallback()/disconnectedCallback() ResizeObserver
   *  lifecycle. */
  private resizeObserver?: ResizeObserver;
  /** Owner-bound rAF for the coalesced `resizeObserver` callback below — an animated ancestor resize (a
   *  CSS transition/drag on a containing panel) can fire the observer once per animation frame,
   *  and each tick's full synchronous read+write pass (offsetParent over every priority header,
   *  a fresh `[data-col-key]` query per sticky column, an aria-valuenow write per resize handle)
   *  would otherwise run unbatched on every single one of them. Mirrors lite-chart.class.ts's/
   *  heatmap.class.ts's own `drawRafId` coalescing pattern. */
  private layoutFrame: OwnedAnimationFrame | null = null;
  /** The `[part='base']` element `resizeObserver` is currently observing —
   *  `render()`'s columns/rows-empty branches swap in the built-in
   *  (or `empty`-slotted) empty state instead,
   *  a different template shape that gives `[part='base']` a fresh DOM
   *  identity on the next non-empty render, so `updated()` re-observes
   *  whenever this no longer matches the live element. */
  private observedBase?: Element;
  /** The rendered `<table>` is observed separately because intrinsic content can grow its width
   *  without changing `[part='base']`'s own border box. */
  private observedTable?: Element;
  private readonly observedHeaders = new Set<Element>();

  /** Last-measured rendered width (border box, summed across every header sharing that tier) of
   *  each priority tier while it was actually visible -- `display: none` collapses an element's own
   *  box to nothing, so a hidden tier's contribution to the table's full (everything-visible) width
   *  has to come from here instead of a live measurement. Refreshed every layout pass in which that
   *  tier's headers are actually rendered (including while `priorityColumnsVisible` force-reveals
   *  them), which for a newly-hidden tier is every pass up to and including the one that first hides
   *  it -- so the cache is always populated before it is ever needed. Never reset on disconnect: a
   *  reconnect's first measurement pass re-hides from a stale-but-still-reasonable cached width
   *  sooner than it otherwise could, and a genuinely stale entry self-corrects the next time that
   *  tier is visible. */
  private readonly priorityTierNaturalWidth = new Map<'low' | 'medium', number>();

  /** Last-measured natural (unstretched) rendered width of every ALWAYS-visible (no `priority`)
   *  header combined, including expansion and row-total columns. Mirrors `priorityTierNaturalWidth`
   *  above for the one group that is never
   *  itself hidden. It exists for the same reason: once any tier is hidden, `[part='table']`'s own
   *  `inline-size: 100%` (table.styles.ts) makes the browser's auto table layout stretch every
   *  still-rendered column to fill whatever room the hidden ones vacated, so `[part='base']`'s own
   *  `scrollWidth` stops carrying the always-visible group's true content width and starts tracking
   *  `clientWidth` instead -- reconstructing "how wide would everything be" from that stretched
   *  number silently turns "would the full set fit" into "does the CURRENT container happen to have
   *  spare room", which never re-admits a hidden tier once the remainder alone fits any container.
   *  Refreshed only on a pass where `[part='base']` is genuinely too wide for its container
   *  (`scrollWidth - clientWidth` exceeds the tolerance, computed from whatever the previous pass
   *  left rendered) -- the one condition under which nothing on screen has spare room to stretch
   *  into, so every currently-rendered header's own rect reports its real content width. That
   *  condition necessarily holds on the pass that first decides to hide anything (the hide decision
   *  itself requires it), so this is always populated before `recomputeHiddenPriorityColumns()` ever
   *  needs it for a widening pass, and a stale entry only lingers while nothing overflows -- exactly
   *  when substituting it for a live, potentially-stretched reading is the correction, not a risk. */
  private alwaysVisibleNaturalWidth: number | undefined;

  /** `[part='base']`'s border-box inline size when each priority tier was hidden -- the allocation
   *  that tier demonstrably did not fit. A tier the table is itself hiding is re-admitted only once
   *  the allocation grows past this, never on a pass whose only change since the hide is the hide
   *  itself: the full set cannot fit an allocation it just overflowed. The reconstruction above is
   *  exact only while every cached header width is content-driven; under `table-layout: fixed` the
   *  headers carry allocation shares instead, which sum back to the container on the very pass that
   *  hid a spilling tier, and a re-admission there would re-overflow, re-hide, and loop without end
   *  (each flip's own update queues the next pass as a microtask, so the loop never yields). The
   *  border box, unlike `clientWidth`, does not shrink when the table's own scrollbar appears. */
  private readonly priorityTierHiddenAllocation = new Map<'low' | 'medium', number>();
  /** Allocation at which a hidden tier was just re-admitted, until the next measured pass either
   *  keeps it (the re-admission held) or hides it again. Hiding it again raises the tier's
   *  `priorityTierHiddenAllocation` to this width, because the re-admission itself shrank the
   *  allocation -- a page scrollbar that only appears while every column renders, or a
   *  shrink-to-fit ancestor -- so the tier cannot come back until the room genuinely grows. */
  private readonly priorityTierRevealAllocation = new Map<'low' | 'medium', number>();

  /** A single pixel length (`120px`, `120PX`, `1.5e2px`), else `undefined`; a list, another unit
   *  or trailing junk is not read as pixels. */
  private parsePixelLength(value: string | undefined): number | undefined {
    if (typeof value !== 'string') return undefined;
    const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)px$/i.exec(value.trim());
    if (!match) return undefined;
    const parsed = Number(match[1]);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  /** The themed resize minimum, resolved at most once per update and owner document instead of
   *  one `getComputedStyle()` per resizable column per render; cleared in `willUpdate()`. A `rem`
   *  token resolves against the owner document's root, so adoption into another document also
   *  re-resolves it. */
  private themedResizeMinWidth?: { readonly document: Document; readonly width: number };

  /** The themed floor a column may be dragged/keyed down to, in used pixels. `rem`/`em` resolve
   *  against the live root/own font size through the shared `resolveCssTokenLength()` -- a hardcoded
   *  `* 16` would pick the wrong floor on a page whose root font-size isn't the browser default.
   *  CSS math resolves in the host's theme scope. A token with no used pixel length here (a bare `%` with no
   *  base) falls back to DEFAULT_RESIZE_MIN_WIDTH_PX rather than being read as raw pixels. */
  private minimumResizeWidth(column: TableColumn<T>): number {
    const explicit = this.parsePixelLength(column.minWidth);
    if (explicit !== undefined) return Math.max(0, explicit);
    const cached = this.themedResizeMinWidth;
    if (cached && cached.document === this.ownerDocument) return cached.width;
    const width = this.resolveThemedResizeMinWidth();
    this.themedResizeMinWidth = { document: this.ownerDocument, width };
    return width;
  }

  private resolveThemedResizeMinWidth(): number {
    const ownerWindow = this.ownerDocument.defaultView;
    const hostStyle = ownerWindow?.getComputedStyle(this);
    const themed =
      hostStyle?.getPropertyValue('--lr-table-resize-min-width').trim() ||
      hostStyle?.getPropertyValue('--_lr-table-resize-min-width-default').trim() ||
      '';
    const resolved = resolveCssTokenLength(themed, { host: this });
    return resolved === undefined ? DEFAULT_RESIZE_MIN_WIDTH_PX : Math.max(0, resolved);
  }

  private maximumResizeWidth(column: TableColumn<T>, minWidth: number): number {
    const explicit = this.parsePixelLength(column.maxWidth);
    return explicit === undefined ? Number.POSITIVE_INFINITY : Math.max(minWidth, explicit);
  }

  /** The separator's current value, kept inside its own `[min, max]` range even when a declared
   *  `width` lies outside the column's `minWidth`/`maxWidth`. */
  private currentResizeWidth(column: TableColumn<T>, handle?: HTMLElement): number {
    const minWidth = this.minimumResizeWidth(column);
    const maxWidth = this.maximumResizeWidth(column, minWidth);
    const resized = this.resizedColumnWidths.get(column.key);
    const explicit = resized ?? this.parsePixelLength(column.width);
    const rendered = explicit ?? handle?.closest(HEADER_CELL_SELECTOR)?.getBoundingClientRect().width;
    const width = rendered !== undefined && rendered > 0 ? rendered : minWidth;
    return Math.min(maxWidth, Math.max(minWidth, width));
  }

  private resizeValueText(width: number): string {
    return this.localize('resizeValuePixels', undefined, {
      value: getNumberFormat(this.effectiveLocale).format(Math.round(width)),
    });
  }

  private resizeColumnTo(column: TableColumn<T>, requestedWidth: number): void {
    const minWidth = this.minimumResizeWidth(column);
    const maxWidth = this.maximumResizeWidth(column, minWidth);
    const width = columnResizeWidth(requestedWidth, minWidth, maxWidth);
    const previousWidth = this.resizedColumnWidths.get(column.key);
    if (previousWidth === width) return;
    requestThenCommit({
      requestDetail: Object.freeze({ columnKey: column.key, width }),
      emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-column-resize-request', detail, init),
      guard: this.resizeWriteGuard,
      commit: () => {
        // A request listener that detached the table or replaced its columns ends the gesture.
        if (!this.isConnected || this.columnsByKey.get(column.key) !== column) return;
        this.resizedColumnWidths = new Map(this.resizedColumnWidths).set(column.key, width);
        this.emit('lr-column-resize', Object.freeze({ columnKey: column.key, width }));
        markVetoGuardWrite(this.resizeWriteGuard);
      },
    });
  }

  private renderedColumnWidth(column: TableColumn<T>): string | undefined {
    const resized = this.resizedColumnWidths.get(column.key);
    // A resized width is our own clamped number; `column.width` is a free-form consumer string and
    // lands in a declaration list via styleMap, so it has to be validated as a CSS length first.
    return resized === undefined ? sanitizeCssLength(column.width, 'height') : `${resized}px`;
  }

  private onResizePointerDown = (event: PointerEvent): void => {
    // Only a primary press drags; a secondary or middle press keeps its native meaning.
    if (event.button !== 0 || !Number.isFinite(event.clientX)) return;
    const handle = event.currentTarget as HTMLElement;
    const key = handle.dataset['colKey'];
    const column = key ? this.columnsByKey.get(key) : undefined;
    const header = handle.closest(HEADER_CELL_SELECTOR) as HTMLElement | null;
    if (!key || !column?.resizable || !header || !this.ownerDocument.defaultView) return;
    const replacedStartWidth = this.resizeState?.key === key ? this.resizeState.startWidth : undefined;
    this.cancelResizeGesture();
    const minWidth = this.minimumResizeWidth(column);
    this.resizeState = {
      key,
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: replacedStartWidth ?? header.getBoundingClientRect().width,
      minWidth,
      maxWidth: this.maximumResizeWidth(column, minWidth),
      handle,
      rtl: isRtl(this),
      previousWidth: this.resizedColumnWidths.get(key),
    };
    // Firefox drops :active once pointer capture begins. Keep the rendered drag state explicit so
    // the pressed hook remains visible for the entire gesture in every supported engine.
    handle.toggleAttribute('data-resizing', true);
    event.preventDefault();
    event.stopPropagation();
    this.resizePointer.start(event, handle);
  };

  private onResizePointerMove = (event: PointerEvent): void => {
    const state = this.resizeState;
    if (!state || event.pointerId !== state.pointerId) return;
    // The columns can change before the update that removes this separator.
    if (!this.columnsByKey.get(state.key)?.resizable) {
      this.cancelResizeGesture();
      return;
    }
    const width = columnResizePointerWidth(state.startWidth, state.startX, event.clientX, state.rtl, state.minWidth, state.maxWidth);
    if (this.resizedColumnWidths.get(state.key) === width) return;
    this._resizedColumnWidths = new Map(this.resizedColumnWidths).set(state.key, width);
    markVetoGuardWrite(this.resizeWriteGuard);
    const column = this.elementWithAttribute('col[data-col-key]', 'data-col-key', state.key);
    column?.style.setProperty('inline-size', `${width}px`);
    const table = this.renderRoot.querySelector('table');
    table?.setAttribute('data-layout', 'fixed');
    table?.setAttribute('data-has-column-widths', '');
    state.handle.setAttribute('aria-valuenow', String(Math.round(width)));
    state.handle.setAttribute('aria-valuetext', this.resizeValueText(width));
    this.scheduleLayoutSync();
    this.emit('lr-column-resize', Object.freeze({ columnKey: state.key, width }));
  };

  private onResizeKeyDown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    const handle = event.currentTarget as HTMLElement;
    const key = handle.dataset['colKey'];
    const column = key ? this.columnsByKey.get(key) : undefined;
    if (!column?.resizable) return;

    const minWidth = this.minimumResizeWidth(column);
    const maxWidth = this.maximumResizeWidth(column, minWidth);
    const currentWidth = this.currentResizeWidth(column, handle);
    const requestedWidth = columnResizeKeyboardWidth(event, currentWidth, minWidth, maxWidth, isRtl(this));
    if (requestedWidth === undefined) return;

    event.preventDefault();
    event.stopPropagation();
    this.resizeColumnTo(column, requestedWidth);
  };

  private renderResizeHandle(column: TableColumn<T>) {
    if (!column.resizable) return nothing;
    const minWidth = this.minimumResizeWidth(column);
    const maxWidth = this.maximumResizeWidth(column, minWidth);
    const width = this.currentResizeWidth(column);
    const aria = columnResizeAriaValues(width, minWidth, maxWidth);
    return html`<span
      part="resize-handle"
      data-col-key=${column.key}
      role="separator"
      tabindex="0"
      aria-orientation="vertical"
      aria-label=${this.localize('resizeColumn', undefined, { label: this.columnName(column) })}
      aria-valuemin=${aria.min}
      aria-valuenow=${aria.now}
      aria-valuetext=${this.resizeValueText(width)}
      aria-valuemax=${aria.max}
      @pointerdown=${this.onResizePointerDown}
      @keydown=${this.onResizeKeyDown}
    ></span>`;
  }

  private syncResizeHandleValues(writes: (() => void)[]): void {
    const measurements: { handle: HTMLElement; width: number }[] = [];
    for (const handle of this.renderRoot.querySelectorAll<HTMLElement>('[part="resize-handle"]')) {
      const key = handle.dataset['colKey'];
      if (!key) continue;
      const column = this.columnsByKey.get(key);
      if (!column || this.resizedColumnWidths.has(key) || this.parsePixelLength(column.width) !== undefined) {
        continue;
      }
      const rendered = handle.closest(HEADER_CELL_SELECTOR)?.getBoundingClientRect().width;
      if (rendered && rendered > 0) {
        const minWidth = this.minimumResizeWidth(column);
        const width = Math.round(columnResizeWidth(rendered, minWidth, this.maximumResizeWidth(column, minWidth)));
        measurements.push({ handle, width });
      }
    }
    const apply = () => {
      for (const { handle, width } of measurements) {
        handle.setAttribute('aria-valuenow', String(width));
        handle.setAttribute('aria-valuetext', this.resizeValueText(width));
      }
    };
    writes.push(apply);
  }

  private onResizePointerEnd = (event: PointerEvent): void => {
    const state = this.resizeState;
    if (!state || event.pointerId !== state.pointerId) return;
    state.handle.removeAttribute('data-resizing');
    this.resizeState = undefined;
    this.resizePointer.stop();

    if (event.type !== 'pointerup' || !this.columnsByKey.get(state.key)?.resizable) {
      this.rollbackResizePreview(state);
      return;
    }

    // The drag's committed final width -- the one and only point in the gesture that's vetoable.
    // `onResizePointerMove` above fires a notification once per pixel purely as live drag
    // feedback. Those intermediate steps stay non-cancelable so the preview cannot be vetoed
    // frame by frame.
    this.requestUpdate('resizedColumnWidths');
    const committedWidth = this.resizedColumnWidths.get(state.key);
    if (committedWidth === undefined || committedWidth === state.previousWidth) return;
    const columns = this.columns;
    const mark = this.resizeWriteGuard.open();
    const request = this.emit('lr-column-resize-request', Object.freeze({ columnKey: state.key, width: committedWidth }), { cancelable: true });
    if (this.resizeWriteGuard.touchedSince(mark)) return;
    // A listener that vetoed, detached the table or replaced its columns leaves nothing to commit.
    if (request.defaultPrevented || !this.isConnected || this.columns !== columns) {
      this.rollbackResizePreview(state);
      return;
    }
    this.emit('lr-column-resize', Object.freeze({ columnKey: state.key, width: committedWidth }));
  };

  private rollbackResizePreview(state: TableResizeState): void {
    const reverted = new Map(this.resizedColumnWidths);
    if (state.previousWidth === undefined) reverted.delete(state.key);
    else reverted.set(state.key, state.previousWidth);
    this.resizedColumnWidths = reverted;
    const column = this.columnsByKey.get(state.key);
    const col = this.elementWithAttribute('col[data-col-key]', 'data-col-key', state.key);
    const width = column ? this.renderedColumnWidth(column) : undefined;
    if (width) col?.style.setProperty('inline-size', width);
    else col?.style.removeProperty('inline-size');
    const hasWidths = this.columns.some(column => column.width || this.resizedColumnWidths.has(column.key));
    const table = this.renderRoot.querySelector('table');
    table?.toggleAttribute('data-has-column-widths', hasWidths);
    table?.setAttribute('data-layout', this.layout === 'fixed' || hasWidths || this.resizeState ? 'fixed' : 'auto');
    // The preview wrote the separator's value imperatively, behind its template binding. The next
    // render computes the pre-drag value again, which equals the binding's last committed value, so
    // the binding alone would never write it back.
    const restored = column ? this.currentResizeWidth(column, state.handle) : state.startWidth;
    state.handle.setAttribute('aria-valuenow', String(Math.round(restored)));
    state.handle.setAttribute('aria-valuetext', this.resizeValueText(restored));
  }

  private cancelResizeGesture(): void {
    const state = this.resizeState;
    this.resizeState = undefined;
    this.resizePointer.stop();
    if (!state) return;
    state.handle.removeAttribute('data-resizing');
    this.rollbackResizePreview(state);
  }

  /** Coalesces however many `resizeObserver` callback ticks land in one animation frame (an
   *  animated/dragged ancestor resize can fire the observer once per frame) into a single
   *  read+write pass, instead of re-running `recomputeHiddenPriorityColumns()` / `applyStickyOffsets()` /
   *  `syncResizeHandleValues()` -- each its own DOM query plus per-element measurement -- on every
   *  tick. A second tick that lands while a frame is already pending is a no-op; the id resets once
   *  the scheduled frame runs, so the very next tick after that schedules a fresh one. */
  private syncLayoutGeometry(): void {
    // Reset before anything below measures, so every reading this pass sees the new columns fully
    // rendered (no paint happens in between, so a tier that must hide again never flickers).
    if (this.priorityMeasurementStale) this.resetPriorityMeasurement();
    const writes: (() => void)[] = [];
    this.syncAutoScrollMode(writes);
    this.applyStickyOffsets(writes);
    this.syncResizeHandleValues(writes);
    // Stacking is decided first, so a table about to show every field as a card hides none of them.
    // Cards turning back into a grid still measure as cards here; the update that renders the grid
    // schedules the pass that measures its columns.
    const wasStacked = this.stacked;
    this.syncAutoStack();
    if (!wasStacked || this.stacked) this.recomputeHiddenPriorityColumns(writes);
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
    // A grid with no accessible name is a real a11y defect but silently renders. The shared
    // development diagnostic is page-bounded and production-silent.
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
    // A reconnect re-creates the observer above but the shadow root content
    // survives across disconnect/reconnect (Lit doesn't tear down the shadow
    // root) — re-observe [part='base'] here if it already exists from before
    // the disconnect, and the sticky-column header cells along with it
    // (disconnectedCallback() cleared observedHeaders, and observeHeaders()
    // otherwise only runs from updated(), which a pure DOM move never
    // triggers — a header resize between reconnect and the next update would
    // go unnoticed). On the very first mount connectedCallback() fires
    // *before* Lit's first render, so [part='base'] doesn't exist yet and
    // this is a no-op; updated() below (which always runs after render, first
    // paint included) covers that case instead.
    const base = this.renderRoot?.querySelector('[part="base"]');
    if (base) {
      this.observeBase(base);
      this.observeTable(this.renderRoot.querySelector('[part="table"]') ?? undefined);
      this.observeHeaders();
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.cancelResizeGesture();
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

  /** Observes the rendered `[part='base']`, releasing a previous one even when the current render
   *  has none (the empty state), so a detached base is never retained. */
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

  /** Applies the opt-in responsive scroll policy from rendered geometry. A one-pixel tolerance
   *  absorbs CSSOM's integer rounding of fractional layouts, matching the library's other
   *  overflow-aware controls. The existing `'self'` mode never retains this internal
   *  measurement marker, so their established CSS remains authoritative. */
  private syncAutoScrollMode(writes: (() => void)[]): void {
    const base = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
    if (!base) return;
    const overflows =
      (this.scrollMode === 'auto' || this.scrollMode === 'page') &&
      base.scrollWidth - base.clientWidth > TABLE_SCROLL_OVERFLOW_TOLERANCE_PX;
    const apply = () => base.toggleAttribute('data-scroll-overflow', overflows);
    writes.push(apply);
  }

  private observeHeaders(): void {
    // The same cells that measure each column, so a `without-header-row` table's sticky offsets
    // and resize values still follow column size changes.
    const headers = new Set<Element>(
      this.columns.some((column) => column.sticky || column.resizable) ? this.columnMeasureCells() : []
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

  /** Every currently-rendered `<th>` sharing `tier` -- usually one, but `columns` may declare more
   *  than one column at the same tier, and they hide/reveal together. */
  private priorityTierHeaders(tier: 'low' | 'medium'): HTMLElement[] {
    return this.columnMeasureCells(`[data-priority="${tier}"]`);
  }

  /** The cells that measure each column: the header strip's, or -- while `without-header-row`
   *  omits it -- the first rendered body row's, which share the same column boxes. */
  private columnMeasureCells(qualifier = ''): HTMLElement[] {
    if (!this.withoutHeaderRow) {
      return [...this.renderRoot.querySelectorAll<HTMLElement>(`${HEADER_CELL_SELECTOR}${qualifier}`)];
    }
    const row = this.renderRoot.querySelector('tbody > tr:has(> [data-col-key])');
    return [...(row?.querySelectorAll<HTMLElement>(`:scope > [data-col-key]${qualifier}`) ?? [])];
  }

  /** Recomputes the measured-overflow priority-hide state from the live DOM: writes
   *  `data-hide-priority-low`/`-medium` on `[part='base']` (table.styles.ts's replacement for a
   *  fixed `@container` breakpoint), and separately tracks whether the reveal/hide toggle remains
   *  useful while force-visible. Shares its overflow signal -- `[part='base']`'s `scrollWidth` versus
   *  its `clientWidth` -- with `syncAutoScrollMode()`'s `scroll-mode="auto"` check, so the two
   *  responsive systems key off the same measurement instead of disagreeing about whether the table
   *  is actually too wide for its container. A tier hides only once hiding it would actually help:
   *  `'low'` first (reconstructing the fully-visible width from every group's cached natural width
   *  below), then `'medium'` on top of that if the table would still overflow with just `'low'` gone.
   *  Writing the same decision this function already reached is a no-op `toggleAttribute()` call,
   *  which keeps the `ResizeObserver` round-trip this triggers (hiding a column changes
   *  `[part='base']`'s/`[part='table']`'s own measured size) a fixed point rather than a layout
   *  thrash: the next pass reconstructs the same full width from the same cached natural widths,
   *  reaches the same decision, and writes nothing further -- in either direction, hiding or
   *  restoring. That reconstruction is only as good as its cached widths, which are allocation shares
   *  rather than content widths under `table-layout: fixed`, and the allocation can itself move when
   *  a tier returns; `settlePriorityTier()` therefore holds an actually-hidden tier until the allocation
   *  grows past the width it was hidden at, which keeps every pass a fixed point regardless of how the
   *  columns are sized. Called from `updated()` (covers a change driven by
   *  `columns`/`rows`/`priorityColumnsVisible` rather than a container resize) and
   *  from the `ResizeObserver` callback (covers a container resize with no
   *  Lit-tracked property change at all). */
  /** Widths cached for the previous `columns` describe columns that may no longer exist (or now
   *  render different content), so a `columns` change discards them and the tier decision is
   *  measured afresh from a fully rendered grid. */
  private priorityMeasurementStale = false;

  private resetPriorityMeasurement(): void {
    this.priorityMeasurementStale = false;
    this.priorityTierNaturalWidth.clear();
    this.alwaysVisibleNaturalWidth = undefined;
    this.priorityTierHiddenAllocation.clear();
    this.priorityTierRevealAllocation.clear();
    const base = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
    base?.removeAttribute('data-hide-priority-low');
    base?.removeAttribute('data-hide-priority-medium');
  }

  private recomputeHiddenPriorityColumns(writes: (() => void)[]): void {
    // A stacked card shows every field, so nothing is priority-hidden while stacked.
    const stacked = this.stacked;
    const hasLowColumn = !stacked && this.columns.some((col) => col.priority === 'low');
    const hasMediumColumn = !stacked && this.columns.some((col) => col.priority === 'medium');
    const base = this.renderRoot.querySelector<HTMLElement>('[part="base"]');

    if (!hasLowColumn && !hasMediumColumn) {
      this.priorityTierNaturalWidth.clear();
      this.alwaysVisibleNaturalWidth = undefined;
      this.priorityTierHiddenAllocation.clear();
      this.priorityTierRevealAllocation.clear();
      const visible = this.activeColKey === null ? [] : this.visibleHeaders();
      const apply = () => {
        base?.removeAttribute('data-hide-priority-low');
        base?.removeAttribute('data-hide-priority-medium');
        this.rehomeFocusedColumn(visible);
      };
      writes.push(apply);
      if (this.priorityToggleAvailable) this.priorityToggleAvailable = false;
      if (this.hasHiddenPriorityColumns) this.hasHiddenPriorityColumns = false;
      return;
    }

    // Not laid out at all (e.g. mid-render, or an ancestor currently hides the table) -- nothing
    // measured here carries a signal, so leave the previous decision (attributes, cached widths, the
    // two public properties) exactly as they were rather than guessing from it.
    if (!base || base.clientWidth <= 0) {
      this.rehomeFocusedColumn();
      return;
    }

    // Trustworthy only while nothing rendered has spare room to stretch into -- see
    // `alwaysVisibleNaturalWidth`'s doc comment. Computed from whatever the PREVIOUS pass left
    // rendered, before any of this pass's own attribute writes below take effect.
    const genuineOverflow = base.scrollWidth - base.clientWidth > TABLE_SCROLL_OVERFLOW_TOLERANCE_PX;

    const lowHeaders = hasLowColumn ? this.priorityTierHeaders('low') : [];
    const mediumHeaders = hasMediumColumn ? this.priorityTierHeaders('medium') : [];
    const refreshNaturalWidth = (tier: 'low' | 'medium', headers: HTMLElement[]): boolean => {
      if (headers.length === 0) return false;
      const currentlyHidden = headers.every((header) => header.offsetParent === null);
      // Gated on `genuineOverflow`, not just visibility: a visible tier sharing the table with an
      // already-hidden sibling can itself be stretched to fill the room that sibling vacated, so a
      // live reading is only trusted on a pass where nothing has spare room to stretch into.
      if (!currentlyHidden && genuineOverflow) {
        const width = headers.reduce((sum, header) => sum + header.getBoundingClientRect().width, 0);
        if (width > 0) this.priorityTierNaturalWidth.set(tier, width);
      }
      return currentlyHidden;
    };
    const lowActuallyHidden = refreshNaturalWidth('low', lowHeaders);
    const mediumActuallyHidden = refreshNaturalWidth('medium', mediumHeaders);

    if (genuineOverflow) {
      // Structural columns have no data-col-key, but still consume width after priority columns
      // hide. Omitting them underestimates the full grid and can alternate hide/reveal indefinitely.
      const alwaysHeaders = [...(this.withoutHeaderRow
        ? this.renderRoot.querySelector('tbody > tr:has(> [data-col-key])')?.querySelectorAll<HTMLElement>(':scope > *') ?? []
        : this.renderRoot.querySelectorAll<HTMLElement>('[part="head"] > tr > th'))].filter(
        (header) => !header.hasAttribute('data-priority')
      );
      const alwaysWidth = alwaysHeaders.reduce((sum, header) => sum + header.getBoundingClientRect().width, 0);
      if (alwaysWidth > 0) this.alwaysVisibleNaturalWidth = alwaysWidth;
    }

    const lowNaturalWidth = this.priorityTierNaturalWidth.get('low') ?? 0;
    const mediumNaturalWidth = this.priorityTierNaturalWidth.get('medium') ?? 0;
    const anyTierHidden = lowActuallyHidden || mediumActuallyHidden;
    // The table's fully-visible width. While nothing is hidden, `[part='base']`'s own live
    // `scrollWidth` already IS that width (every column renders together, so there's nothing to
    // reconstruct). Once a tier is hidden, `scrollWidth` reports only the remaining columns --
    // stretched by `[part='table']`'s `inline-size: 100%` to fill whatever room the hidden tier
    // vacated once the remainder no longer overflows -- so it tracks `clientWidth` rather than the
    // remaining content's real width. Reconstructing from that stretched number would make "would
    // everything fit" track the CURRENT container size instead of the actual content, which never
    // re-admits a hidden tier once the remainder alone fits any container -- the one-way lock this
    // measures around. Summing the three independently cached natural widths instead answers "what
    // does the FULL set need" regardless of how much of it is currently rendered or stretched.
    const fullWidth = anyTierHidden
      ? (this.alwaysVisibleNaturalWidth ?? 0) + lowNaturalWidth + mediumNaturalWidth
      : base.scrollWidth;
    const overflowAtFull = fullWidth - base.clientWidth;

    const measuredLow = hasLowColumn && overflowAtFull > TABLE_SCROLL_OVERFLOW_TOLERANCE_PX;
    const overflowAfterLow = measuredLow ? overflowAtFull - lowNaturalWidth : overflowAtFull;
    const measuredMedium = hasMediumColumn && overflowAfterLow > TABLE_SCROLL_OVERFLOW_TOLERANCE_PX;

    // `'medium'` settles first so that a medium tier held hidden below also keeps `'low'` hidden:
    // `'low'` always goes first, whichever rule is holding the higher tier back.
    const allocation = base.offsetWidth;
    const needsMedium = this.settlePriorityTier(base, 'medium', measuredMedium, mediumActuallyHidden, allocation, writes);
    const needsLow = this.settlePriorityTier(
      base,
      'low',
      hasLowColumn && (measuredLow || needsMedium),
      lowActuallyHidden,
      allocation,
      writes
    );
    if (this.activeColKey !== null) {
      const visible = this.visibleHeaders().filter(header => this.priorityColumnsVisible ||
        !(header.dataset['priority'] === 'low' && needsLow) &&
        !(header.dataset['priority'] === 'medium' && needsMedium));
      const apply = () => this.rehomeFocusedColumn(visible);
      writes.push(apply);
    }

    // The rendered state the two writes above produce: `[part='base'][data-force-visible]` (rendered
    // from `priorityColumnsVisible`) makes both hide rules inert regardless of which tiers are
    // marked, exactly like table.styles.ts's own `:not([data-force-visible])` guard.
    const toggleAvailable = needsLow || needsMedium;
    const anyPriorityHidden = toggleAvailable && !this.priorityColumnsVisible;
    if (this.priorityToggleAvailable !== toggleAvailable) {
      this.priorityToggleAvailable = toggleAvailable;
    }
    if (this.hasHiddenPriorityColumns !== anyPriorityHidden) {
      this.hasHiddenPriorityColumns = anyPriorityHidden;
    }
  }

  /** Writes one tier's hide decision to `[part='base']` and returns it. A measured need to hide
   *  always wins. Without one, a tier that is actually hidden stays hidden while the allocation is no
   *  wider than the width it was hidden at (`priorityTierHiddenAllocation`), so a pass the hide itself
   *  triggered cannot undo it; a force-visible tier renders anyway, so its live measurement decides
   *  alone. A re-admission is remembered until the next measured pass, which raises the tier's
   *  hidden-at width to the re-admission's own allocation if it has to hide the tier again. */
  private settlePriorityTier(
    base: HTMLElement,
    tier: 'low' | 'medium',
    measured: boolean,
    actuallyHidden: boolean,
    allocation: number,
    writes: (() => void)[]
  ): boolean {
    const attribute = tier === 'low' ? 'data-hide-priority-low' : 'data-hide-priority-medium';
    const wasMarked = base.hasAttribute(attribute);
    const revealedAt = this.priorityTierRevealAllocation.get(tier);
    this.priorityTierRevealAllocation.delete(tier);
    const hiddenAt = this.priorityTierHiddenAllocation.get(tier);
    const held =
      actuallyHidden && hiddenAt !== undefined && allocation <= hiddenAt + TABLE_SCROLL_OVERFLOW_TOLERANCE_PX;
    const hide = measured || held;
    if (hide) {
      if (!wasMarked || hiddenAt === undefined) {
        this.priorityTierHiddenAllocation.set(tier, Math.max(allocation, revealedAt ?? allocation));
      }
    } else {
      this.priorityTierHiddenAllocation.delete(tier);
      if (wasMarked && actuallyHidden) this.priorityTierRevealAllocation.set(tier, allocation);
    }
    const apply = () => base.toggleAttribute(attribute, hide);
    writes.push(apply);
    return hide;
  }

  private rehomeFocusedColumn(headers?: HTMLElement[]): void {
    if (this.activeColKey === null) return;
    const visible = headers ?? this.visibleHeaders();
    if (visible.length === 0) return;
    if (!visible.some((header) => header.dataset['colKey'] === this.activeColKey)) {
      // Safe: length === 0 returned above, and every visible header matches HEADER_CELL_SELECTOR,
      // which requires data-col-key.
      this.activeColKey = visible[0]!.dataset['colKey']!;
    }
  }

  private keyOf(row: T, index: number): string | number | undefined {
    try {
      const key: unknown = this.rowKey ? this.rowKey(row) : index;
      if (typeof key === 'string') return key.trim().length === 0 ? undefined : key;
      // NaN and the infinities are no stable identity: they collapse to null in JSON event details.
      return typeof key === 'number' && Number.isFinite(key) ? key : undefined;
    } catch {
      return undefined;
    }
  }

  /** The one identity projection shared by filtering, sorting, pagination, focus, actions, events,
   * totals, and rendering. Identity is resolved once per source occurrence and retained on the
   * entry, so a stateful `rowKey` callback cannot make those consumers disagree within one model. */
  private cachedCanonicalRowEntries: TableRowEntry<T>[] | null = null;
  private canonicalRowEntriesInputs: {
    rows: readonly T[];
    rowKey: ((row: T) => string | number) | undefined;
  } | null = null;
  private canonicalRowEntries(): TableRowEntry<T>[] {
    const inputs = this.canonicalRowEntriesInputs;
    if (
      this.cachedCanonicalRowEntries !== null &&
      inputs?.rows === this.rows &&
      inputs.rowKey === this.rowKey
    ) {
      return this.cachedCanonicalRowEntries;
    }
    const entries: TableRowEntry<T>[] = [];
    const seen = new Set<string>();
    this.rows.forEach((row, index) => {
      const key = this.keyOf(row, index);
      if (key === undefined) return;
      const encoded = encodeKey(key);
      if (seen.has(encoded)) return;
      seen.add(encoded);
      entries.push({ row, index, key, token: encoded });
    });
    this.canonicalRowEntriesInputs = { rows: this.rows, rowKey: this.rowKey };
    this.cachedCanonicalRowEntries = entries;
    return entries;
  }

  private readonly matchEntries = createInputMemo((
    entries: TableRowEntry<T>[], filter: LyraTable<T>['filter'], text: string, locale: string
  ): TableRowEntry<T>[] => {
    if (text === '') return entries;
    const stringify = createFilterStringifier();
    const normalized = prepareNeedle(text, locale);
    return entries.filter((entry) => {
      if (filter) return Reflect.apply(filter, this, [entry.row, text]);
      let haystack = entry.search?.locale === locale ? entry.search.text : undefined;
      if (haystack === undefined) {
        haystack = foldSearchText(stringify(entry.row), locale);
        if (isImmutableSearchRow(entry.row)) entry.search = { locale, text: haystack };
      }
      return haystack.includes(normalized);
    });
  });

  private matchingEntries(): TableRowEntry<T>[] {
    const text = (this.filterText ?? '').trim();
    const locale = text === '' ? '' : this.effectiveLocale;
    return this.matchEntries(this.sortedCanonicalEntries(), this.filter, text, locale);
  }

  /** Read-time-safe view of `pageSize` -- finite, truncated and bounded to 1..500.
   *  Mirrors `<lr-pagination>`'s own identically-named getter (this component composes that
   *  primitive for the actual pagination UI in `render()`, but slices `rows` itself for client-mode
   *  pagination, so it needs the same safe count independently). */
  private get normalizedPageSize(): number {
    return finiteInteger(this.pageSize, DEFAULT_PAGE_SIZE, 1, MAX_PAGE_SIZE);
  }

  /** Placeholder row count actually rendered by `loadingAppearance="skeleton"`. An explicit,
   *  positive `skeletonRows` wins after applying the shared bound; otherwise the count is derived
   *  from the normalized `pageSize` under the same bound. */
  private get effectiveSkeletonRows(): number {
    const explicit = finiteCount(this.skeletonRows, 0, MAX_SKELETON_ROWS);
    if (explicit > 0) return explicit;
    const pageSize = this.normalizedPageSize;
    return pageSize === DEFAULT_PAGE_SIZE ? DEFAULT_SKELETON_ROWS : Math.min(pageSize, MAX_SKELETON_ROWS);
  }

  /** `totalItems: -1` (the default) is a sentinel meaning "derive from filtered rows" -- normalize
   *  first so a non-finite/garbage `totalItems` degrades to that same derived-count fallback
   *  instead of propagating NaN, while a genuine non-negative value is still honored verbatim. */
  private get matchingTotalItems(): number {
    const totalItems = finiteInteger(this.totalItems, -1);
    return totalItems >= 0 ? totalItems : this.matchingEntries().length;
  }

  /** `unknownTotal`, gated to the one mode it applies to -- client mode always knows the exact row
   *  count it is slicing, so it never enters the nested `<lr-pagination>`'s indeterminate layout. */
  private get serverUnknownTotal(): boolean {
    return this.paginationMode === 'server' && this.unknownTotal;
  }

  private get pageCount(): number {
    const pageSize = this.normalizedPageSize;
    return pageSize > 0 ? Math.ceil(this.matchingTotalItems / pageSize) : 0;
  }

  /** Read-time-safe view of `page`, clamped to `[1, pageCount]` -- mirrors
   *  `<lr-pagination>`'s own `currentPage` getter and, like `<lr-av-player>`'s `currentTime`
   *  setter, clamps against a dynamic, just-computed upper bound rather than a fixed one. */
  private get appliedPage(): number {
    if (this.pageCount === 0) return 1;
    return finiteInteger(this.page, 1, 1, this.pageCount);
  }

  private sortedCanonicalEntries(): TableRowEntry<T>[] {
    const entries = this.canonicalRowEntries();
    if (this.sortMode !== 'client' || this.sortKey === '') return entries;
    const column = this.columnsByKey.get(this.sortKey);
    if (!column?.sortable) return entries;
    return this.sortEntries(entries, column, this.sortDir, this.effectiveLocale, this.groupBy);
  }

  private readonly sortEntries = createInputMemo((
    entries: TableRowEntry<T>[], column: TableColumn<T>, direction: TableSortDirection,
    locale: string, groupBy: LyraTable<T>['groupBy']
  ): TableRowEntry<T>[] => {
    const dir = direction === 'desc' ? -1 : 1;
    // Evaluate caller accessors once per row, outside the comparator.
    const decorated = entries.map((entry) => {
      const raw =
        typeof column.sortValue === 'function'
          ? column.sortValue(entry.row)
          : typeof column.cell === 'function'
            ? String(column.cell(entry.row) ?? '')
            : '';
      return { entry, value: typeof raw === 'number' && !Number.isFinite(raw) ? null : raw };
    });
    const compare = (
      a: { value: string | number | null | undefined },
      b: { value: string | number | null | undefined }
    ): number => compareNullable(a.value, b.value, dir, locale);
    if (groupBy === undefined) {
      decorated.sort(compare);
      return decorated.map((decoration) => decoration.entry);
    }

    const buckets = new Map<string | number, typeof decorated>();
    for (const decoration of decorated) {
      const groupKey = groupBy(decoration.entry.row);
      const bucket = buckets.get(groupKey);
      if (bucket === undefined) buckets.set(groupKey, [decoration]);
      else bucket.push(decoration);
    }
    const ordered = [...buckets.values()];
    // When each group has one sort value, sort the groups to keep even that sort meaningful.
    const constantWithinEveryGroup = ordered.every((bucket) =>
      bucket.every((decoration) => compare(decoration, bucket[0]!) === 0)
    );
    if (constantWithinEveryGroup) ordered.sort((a, b) => compare(a[0]!, b[0]!));
    const sorted: TableRowEntry<T>[] = [];
    for (const bucket of ordered) {
      if (!constantWithinEveryGroup) bucket.sort(compare);
      for (const decoration of bucket) sorted.push(decoration.entry);
    }
    return sorted;
  });

  /** One subtotal per contiguous group run, keyed by the run's last row key; see `groupFooter`. */
  private readonly groupFooterValues = createInputMemo((
    entries: TableRowEntry<T>[], groupBy: (row: T) => string | number, groupFooter: TableGroupFooter<T>,
    columns: readonly TableColumn<T>[], grandTotal: LyraTable<T>['grandTotal'], withRowTotal: boolean,
    _locale: string
  ): Map<string | number, { cells: unknown[]; total: unknown }> => {
    const footers = new Map<string | number, { cells: unknown[]; total: unknown }>();
    if (groupFooter === true && !columns.some((col) => col.footer)) return footers;
    const keys = entries.map((entry) => groupBy(entry.row));
    let start = 0;
    for (let index = 1; index <= entries.length; index++) {
      if (index < entries.length && sameGroupKey(keys[index], keys[start])) continue;
      const rows: readonly T[] = Object.freeze(entries.slice(start, index).map((entry) => entry.row));
      const groupKey = keys[start]!;
      const last = entries[index - 1]!;
      start = index;
      if (groupFooter === true) {
        footers.set(last.key, {
          cells: columns.map((col) => (col.footer ? col.footer.call(col, rows) : '')),
          total: withRowTotal && grandTotal ? grandTotal.call(this, rows) : '',
        });
        continue;
      }
      if (typeof groupFooter !== 'function') continue;
      const record = groupFooter(groupKey, rows);
      if (record === null || typeof record !== 'object') continue;
      footers.set(last.key, {
        cells: columns.map((col) => (Object.hasOwn(record, col.key) ? record[col.key] : '')),
        total: '',
      });
    }
    return footers;
  });

  private readonly pageEntries = createInputMemo((entries: TableRowEntry<T>[], start: number, size: number) =>
    entries.slice(start, start + size));

  private renderedEntries(): TableRowEntry<T>[] {
    const entries = this.matchingEntries();
    const size = this.normalizedPageSize;
    const start = this.paginationMode === 'server' ? 0 : (this.appliedPage - 1) * size;
    return this.pageEntries(entries, start, size);
  }

  private readonly publicRowsMemo = new WeakMap<TableRowEntry<T>[], readonly T[]>();
  private publicRows(entries: TableRowEntry<T>[]): readonly T[] {
    let rows = this.publicRowsMemo.get(entries);
    if (!rows) {
      rows = Object.freeze(entries.map(entry => entry.row));
      this.publicRowsMemo.set(entries, rows);
    }
    return rows;
  }

  private aggregateRows?: readonly T[];
  private aggregateColumns?: readonly TableColumn<T>[];
  private aggregateLocale?: string;
  private readonly aggregateValues = new Map<object, unknown>();
  private aggregate(callback: ((rows: readonly T[]) => unknown) | undefined, key: object = callback!, receiver: object = this): unknown {
    if (!callback) return '';
    const rows = this.viewRows;
    if (rows !== this.aggregateRows || this.columns !== this.aggregateColumns || this.effectiveLocale !== this.aggregateLocale) {
      this.aggregateRows = rows;
      this.aggregateColumns = this.columns;
      this.aggregateLocale = this.effectiveLocale;
      this.aggregateValues.clear();
    }
    if (!this.aggregateValues.has(key)) this.aggregateValues.set(key, callback.call(receiver, rows));
    return this.aggregateValues.get(key);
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
    return this.publicRows(this.matchingEntries());
  }

  /** `viewRows` sliced to the page currently rendered in `<tbody>` -- exactly the rows on screen
   *  right now. Same defensive-copy guarantee as `viewRows`. */
  get pageRows(): readonly T[] {
    return this.publicRows(this.renderedEntries());
  }

  private onFilterInput = (event: Event): void => {
    event.stopPropagation();
    const input = event.currentTarget as HTMLInputElement;
    this.filterText = input.value;
    this.emit('lr-filter-change', Object.freeze({ filterText: this.filterText }));
  };
  // The native `::-webkit-search-cancel-button` reset in table.styles.ts removes the browser's
  // own clear affordance with no replacement -- this button, firing the same `lr-filter-change`
  // the field already fires while typing, and the refocus afterward, restore a real one-click way
  // to reset the filter.
  private onClearFilter = (): void => {
    if (!this.filterText) return;
    this.filterText = '';
    const retainsFocus = captureFocusContinuity(this);
    this.emit('lr-filter-change', Object.freeze({ filterText: '' }));
    if (retainsFocus()) this.renderRoot.querySelector<HTMLInputElement>('[part="filter"]')?.focus();
  };
  private onEditorInput = (event: Event): void => {
    event.stopPropagation();
    const input = event.currentTarget as HTMLInputElement;
    if (input.type === 'text') {
      if (input.value) input.dir = 'auto';
      else input.removeAttribute('dir');
    }
  };
  /** One row's `cellStyle(row)` result; a throwing callback styles nothing rather than failing the
   *  whole render. */
  private readCellStyle(column: TableColumn<T>, row: T): unknown {
    try {
      return column.cellStyle?.(row);
    } catch {
      return undefined;
    }
  }
  private stopOwnedEvent = (event: Event): void => {
    event.stopPropagation();
  };
  private onNativeFocus = (event: FocusEvent): void => {
    event.stopPropagation();
    relayNativeEvent(this, event);
  };
  private onNativeBlur = (event: FocusEvent): void => {
    event.stopPropagation();
    relayNativeEvent(this, event);
  };

  /** Proposes `lr-before-page-change` for a nested-pager request and vetoes the pager's own event
   *  when a listener cancels it or changes the paging inputs in the meantime. */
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

  /** Whether the opt-in page-size selector must stay reachable: some listed size smaller than the
   *  matching row count would page the rows, even when the applied size fits them on one page. */
  private get pageSizeSelectorNeeded(): boolean {
    const smallest = this.pageSizeOptions[0];
    return smallest !== undefined && Math.min(smallest, this.normalizedPageSize) < this.matchingTotalItems;
  }

  private onPaginationChange = (event: Event): void => {
    event.stopPropagation();
    const { page } = (event as CustomEvent<{ page: number; pageSize?: number }>).detail;
    const size = this.normalizedPageSize;
    if (this.paginationMode === 'client') this.page = page;
    // Same `{ page, pageSize, offset }` shape as the nested pager and `lr-before-page-change`, so an
    // offset/limit back end reads `detail.offset` without converting page numbers by hand.
    this.emit('lr-page-change', Object.freeze({ page, pageSize: size, offset: (page - 1) * size }));
  };

  /** The header cell that currently owns `tabindex="0"`. */
  /** The header that owns the header row's `tabindex="0"`. Event handlers pass nothing and read
   *  live layout (`visibleHeaders()`); `render()` passes `displayedColumnKeys()`, which derives the
   *  same answer from this element's own priority-hide markers without forcing a layout. */
  private focusedColKey(displayed?: readonly string[]): string | null {
    const visibleKeys =
      displayed ??
      this.visibleHeaders()
        .map((el) => el.dataset['colKey'])
        .filter((key): key is string => key !== undefined && this.columnsByKey.has(key));
    if (this.activeColKey !== null && this.columnsByKey.has(this.activeColKey)) {
      if (visibleKeys.length === 0 || visibleKeys.includes(this.activeColKey)) return this.activeColKey;
    }
    return visibleKeys[0] ?? this.columns[0]?.key ?? null;
  }

  /** Column keys in header order, minus the priority tiers `[part='base']` currently hides (the
   *  markers `recomputeHiddenPriorityColumns()` writes; `priorityColumnsVisible` overrides them). */
  private displayedColumnKeys(): string[] {
    const base = this.renderRoot?.querySelector?.('[part="base"]');
    const hides = !this.priorityColumnsVisible && !this.stacked;
    const hideLow = hides && Boolean(base?.hasAttribute('data-hide-priority-low'));
    const hideMedium = hides && Boolean(base?.hasAttribute('data-hide-priority-medium'));
    return this.columns
      .filter((col) => !(hideLow && col.priority === 'low') && !(hideMedium && col.priority === 'medium'))
      .map((col) => col.key);
  }

  /** The body row that currently owns `tabindex="0"`. */
  private focusedRowKey(): string | null {
    if (this.activeRowKey !== null && this.rowsByKey.has(this.activeRowKey)) {
      return this.activeRowKey;
    }
    const selectedKey = this._selectedKeys.values().next().value as string | number | undefined;
    if (selectedKey !== undefined) {
      const selected = encodeKey(selectedKey);
      if (this.rowsByKey.has(selected)) return selected;
    }
    const first = this.renderedEntries()[0];
    return first ? encodeKey(first.key) : null;
  }

  private rowsAffectingRovingFocusChanged(changed: PropertyValues): boolean {
    return (
      changed.has('rows') ||
      changed.has('rowKey') ||
      changed.has('filterText') ||
      changed.has('filter') ||
      changed.has('page') ||
      changed.has('pageSize') ||
      changed.has('paginationMode') ||
      changed.has('totalItems') ||
      changed.has('columns') ||
      changed.has('sortKey') ||
      changed.has('sortDir') ||
      changed.has('sortMode') ||
      changed.has('groupBy') ||
      this.rowsLocale !== this.effectiveLocale
    );
  }

  /** Captures a direct header/row focus owner before `repeat()` moves or removes it. Nested
   * controls and persistent editors deliberately do not qualify: they own their own focus
   * contracts, and the editor restoration path below handles the one supported moved-node case. */
  private captureRovingFocus(changed: PropertyValues): void {
    this.rovingFocusSnapshot = null;
    const active = shadowFocusTarget(this);
    if (!isHtmlElement(active)) return;

    if (changed.has('columns') && active.matches(HEADER_CELL_SELECTOR)) {
      const headers = this.visibleHeaders();
      const key = active.dataset['colKey'];
      const index = headers.indexOf(active);
      if (key !== undefined && index >= 0) {
        this.rovingFocusSnapshot = { kind: 'header', key, index, targetKey: null, element: active };
      }
      return;
    }

    if (!this.rowsAffectingRovingFocusChanged(changed)) return;
    // A row, or one of its own focusable body cells (an editable cell's focus stop) -- never a
    // control nested inside a cell, which owns its own focus.
    const cell = active.matches(BODY_CELL_SELECTOR) ? active : null;
    const row = cell ? (cell.parentNode as Element | null) : active;
    if (!row?.matches?.('tbody tr[data-row-key]')) return;
    const renderedRows = [...this.renderRoot.querySelectorAll<HTMLElement>('tbody tr[data-row-key]')];
    const key = (row as HTMLElement).dataset['rowKey'];
    const index = renderedRows.indexOf(row as HTMLElement);
    if (key === undefined || index < 0) return;
    const columnKey = cell?.dataset['colKey'];
    this.rovingFocusSnapshot = cell && columnKey !== undefined
      ? { kind: 'cell', key, index, targetKey: null, element: active, columnKey }
      : { kind: 'row', key, index, targetKey: null, element: active };
  }

  /** Resolves the captured key against the new controlled collection before render, so the new
   * DOM immediately assigns `tabindex="0"` to the member `updated()` will focus. */
  private resolveRovingFocusTarget(): void {
    const snapshot = this.rovingFocusSnapshot;
    if (snapshot === null) return;
    // Header focus can only move among the headers that will actually render (priority-hidden
    // ones are `display: none` and cannot take focus).
    const keys = snapshot.kind === 'header' ? this.displayedColumnKeys() : [...this.rowsByKey.keys()];
    snapshot.targetKey = keys.includes(snapshot.key)
      ? snapshot.key
      : keys[Math.min(snapshot.index, keys.length - 1)] ?? null;
    if (snapshot.kind === 'header') this.activeColKey = snapshot.targetKey;
    else this.activeRowKey = snapshot.targetKey;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.themedResizeMinWidth = undefined;
    if ((changed.has('loading') || changed.has('loadingAppearance')) && this.retainsRowsDuringLoad &&
        shadowFocusTarget(this)?.closest('tbody')) {
      const grid = this.renderRoot.querySelector<HTMLElement>('[role="grid"]');
      // A header can be priority-hidden (`display: none`), and focusing it would silently drop focus
      // to the document; only a rendered header qualifies.
      const headers = this.visibleHeaders();
      const target = this.renderRoot.querySelector<HTMLElement>('[part="filter"]') ??
        headers.find((header) => header.tabIndex === 0) ?? headers[0] ?? grid;
      if (target === grid && grid) grid.tabIndex = -1;
      else if (target?.dataset['colKey']) this.activeColKey = target.dataset['colKey'];
      target?.focus({ preventScroll: true });
    }
    const gridFocus = shadowFocusTarget(this);
    this.gridFocusBeforeUpdate = this.rowsAffectingRovingFocusChanged(changed) && gridFocus?.closest('[role="grid"]')
      ? gridFocus : null;
    this.captureRovingFocus(changed);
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
      // A host mirroring "selected rows" purely from lr-selection-change must hear about this
      // coercion too -- it is the only other place selectedRowKeys mutates, alongside the
      // click/keyboard handler's two emit sites below. Non-cancelable: this is a consistency
      // fix-up, not a user action to veto. Skipped on the very first update -- an already
      // over-large selectedRowKeys combined with selectionMode="single" at mount is the starting
      // state, not a live transition, and `changed` lists every property on that first pass.
      if (this.hasUpdated) {
        const rowKeys = this.asKeyList(Object.freeze(first === undefined ? [] : [first]));
        this.emit('lr-selection-change', Object.freeze({ selectedRowKeys: rowKeys }));
      }
    }
    // The expansion mirror of the coercion above. It emits nothing: `lr-row-expand-toggle`
    // describes one row's activation, and there is no whole-set expansion event for a fix-up to
    // report through -- so a host that needs the coerced set reads `expandedRowKeys` back after
    // assigning `expansionMode`. Unlike the selection coercion this also runs on the first update:
    // `expansionMode="single"` with a pre-seeded multi-key set must not paint two panels even once.
    if (
      this.expansionMode === 'single' &&
      this._expandedKeys.size > 1 &&
      (changed.has('expansionMode') || changed.has('expandedRowKeys'))
    ) {
      const first = this._expandedKeys.values().next().value as string | number | undefined;
      this.expandedRowKeys = this.asKeySet(first === undefined ? new Set<string | number>() : new Set([first]));
    }
    // Restore a persisted `priorityColumnsVisible` preference once, before the first render, so the restored
    // value folds into the first paint with no follow-up update -- doing this in firstUpdated()
    // (after the first render) would schedule a second update and trip Lit's dev warning. Mirrors
    // lr-app-rail's loadPersisted() call in its own willUpdate(). The `persistReady` gate in
    // updated() keeps this restored value from being written straight back.
    // Never overwrites `priorityColumnsVisible` when the consumer already assigned it before this
    // point (an attribute present at parse time, or a `.priorityColumnsVisible=${...}` binding) --
    // a controlled declaration stays authoritative over stale `localStorage` state instead of being
    // silently clobbered by it. The guard is `isPersistedPropertyExplicitlySet()`, which reports
    // whether the property's setter ever ran. localStorage is browser-only, so a hydrating first
    // render (which must reproduce the server markup) restores right after that render instead.
    this.seedFirstRenderState(this.restorePriorityColumnsVisible);
    // `columnsByKey` is rebuilt by the `columns` setter itself, so client-mode sorting and
    // `editCell()` resolve the just-assigned definitions before this update, and the rowsByKey
    // rebuild below keys off the same sorted order render() paints.
    if (changed.has('columns') && this.resizeState) {
      // A drag whose column was removed or stopped being resizable cannot commit to it.
      const dragged = this.columnsByKey.get(this.resizeState.key);
      if (!dragged?.resizable) this.cancelResizeGesture();
    }
    // Effective locale can change through an ancestor without a named property update. Reuse
    // the same invalidation for the visible identity map and its pre-render focus snapshot.
    if (this.rowsAffectingRovingFocusChanged(changed)) {
      this.rowsByKey = new Map(
        this.renderedEntries().map((entry) => [entry.token, entry])
      );
      this.rowsLocale = this.effectiveLocale;
    }
    this.resolveRovingFocusTarget();
    if (this.editingCell !== null) {
      const column = this.columnsByKey.get(this.editingCell.columnKey);
      if (!this.rowsByKey.has(this.editingCell.rowKey) || normalizedEditTrigger(column?.editTrigger) !== 'double-click') {
        this.editingCell = null;
      }
    }
    // A closing double-click editor returns focus to its cell only while it still holds focus. A
    // blur-driven commit (the user clicked another control) or an `lr-cell-edit` listener that moved
    // focus has already chosen a destination, which the close must not take back.
    if (changed.has('editingCell') && this.editingCell === null) {
      const previous = changed.get('editingCell') as { rowKey: string; columnKey: string } | null | undefined;
      const editor = previous ? this.editorElementFor(previous.rowKey, previous.columnKey) : null;
      this.closingEditorHadFocus = editor !== null && shadowFocusTarget(this) === editor;
      const row = editor?.closest('tr[data-row-key]');
      this.closingEditorRowIndex = row
        ? [...this.renderRoot.querySelectorAll('tbody tr[data-row-key]')].indexOf(row)
        : 0;
    }
    // Read *before* render() gets to move the node out from under the focus it currently holds --
    // by the time updated() runs, "the editor was focused a moment ago" and "the user clicked away
    // a while ago" are indistinguishable from the DOM alone.
    this.editorHadFocusBeforeUpdate =
      this.focusedEditorCell !== null &&
      shadowFocusTarget(this) ===
        this.editorElementFor(this.focusedEditorCell.rowKey, this.focusedEditorCell.columnKey);
  }

  /** Each sticky column's cumulative inline-start offset — the sum of the *rendered
   *  width* of every earlier sticky column — so multiple sticky columns
   *  stack left-to-right instead of all pinning to inset-inline-start: 0 and
   *  overlapping. Table columns are intrinsically sized (not fixed-width), so
   *  this can't be computed in CSS alone; it requires measuring the actual
   *  laid-out `offsetWidth` of each earlier sticky column's header cell. */
  private stickyOffsets(): Map<string, number> {
    const offsets = new Map<string, number>();
    // One DOM query, indexed by column key — the width lookup below runs once
    // per sticky column, and re-querying every header cell for each lookup
    // would be quadratic in column count. First cell wins on a duplicate key,
    // matching a first-match linear scan over document order.
    const headerWidths = new Map<string, number>();
    for (const el of this.columnMeasureCells()) {
      const key = el.dataset['colKey'];
      if (key !== undefined && !headerWidths.has(key)) headerWidths.set(key, el.offsetWidth);
    }
    const headerWidth = (key: string): number => headerWidths.get(key) ?? 0;
    // 'start' columns stack left-to-right in array order (unchanged from
    // today); 'end' columns stack right-to-left (reverse array order) so a
    // trailing sticky column sits flush against the edge and an earlier
    // 'end' column stacks inward from it -- the mirror image of 'start'.
    // Both directions share the same --lr-table-sticky-offset custom
    // property: a column is exclusively 'start' XOR 'end', so there's no
    // collision, only the CSS rule matching that column's own data-sticky
    // value ever consumes the value this method wrote for it.
    let runningStart = 0;
    for (const col of this.columns) {
      if (stickyDirection(col.sticky) !== 'start') continue;
      offsets.set(col.key, runningStart);
      runningStart += headerWidth(col.key);
    }
    let runningEnd = 0;
    for (let i = this.columns.length - 1; i >= 0; i--) {
      // The forward loop above has already read every entry's `sticky`, so none is missing.
      const col = this.columns[i]!;
      if (stickyDirection(col.sticky) !== 'end') continue;
      offsets.set(col.key, runningEnd);
      runningEnd += headerWidth(col.key);
    }
    return offsets;
  }

  /** The heat domain of the last computed filtered rows, columns and scale, so a render that only
   *  moved focus or hover does not call every `heatValue` again. */
  private heatDomainCache?: {
    readonly entries: readonly TableRowEntry<T>[];
    readonly columns: readonly TableColumn<T>[];
    readonly min: number | undefined;
    readonly max: number | undefined;
    readonly domain: [number, number] | null;
  };

  private computeHeatDomain(hasHeatTint: boolean): [number, number] | null {
    if (!hasHeatTint) return null;
    const entries = this.matchingEntries();
    const min = this.heatTintScale?.min;
    const max = this.heatTintScale?.max;
    const cached = this.heatDomainCache;
    if (cached && cached.entries === entries && cached.columns === this.columns && Object.is(cached.min, min) && Object.is(cached.max, max)) {
      return cached.domain;
    }
    const domain = this.deriveHeatDomain(entries);
    this.heatDomainCache = { entries, columns: this.columns, min, max, domain };
    return domain;
  }

  /** `[lo, hi]` of every `heatValue` result across every matching row (post-sort, pre-pagination) and
   *  every `heatValue`-defining column, or `null` when heat-tint mode is off or there's no usable
   *  domain (no numeric values and no override). A finite `heatTintScale` bound overrides its side;
   *  with both bounds finite no `heatValue` is read at all. */
  private deriveHeatDomain(entries: readonly TableRowEntry<T>[]): [number, number] | null {
    const scaleMin = this.heatTintScale?.min;
    const scaleMax = this.heatTintScale?.max;
    const min = typeof scaleMin === 'number' && Number.isFinite(scaleMin) ? scaleMin : undefined;
    const max = typeof scaleMax === 'number' && Number.isFinite(scaleMax) ? scaleMax : undefined;
    if (min !== undefined && max !== undefined) return [min, max];
    const heatColumns = this.columns.filter((col) => col.heatValue !== undefined);
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (const entry of entries) {
      for (const col of heatColumns) {
        const v = this.readHeat(col, entry.row);
        if (v === null) continue;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    const resolvedLo = min ?? (lo <= hi ? lo : undefined);
    const resolvedHi = max ?? (lo <= hi ? hi : undefined);
    if (resolvedLo === undefined || resolvedHi === undefined) return null;
    return [resolvedLo, resolvedHi];
  }

  /** One finite `heatValue` result, or `null`; a throwing accessor means no tint, never a failed render. */
  private readHeat(col: TableColumn<T>, row: T): number | null {
    try {
      const v = col.heatValue?.(row);
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    } catch {
      return null;
    }
  }

  /** This cell's tint share as a CSS percentage string (e.g. `"42.00%"`), or `null` when the column
   *  has no `heatValue`, the domain is unavailable, or this row's value is missing/non-finite. */
  private heatShare(col: TableColumn<T>, row: T, domain: [number, number] | null): string | null {
    if (!col.heatValue || !domain) return null;
    const v = this.readHeat(col, row);
    if (v === null) return null;
    const [lo, hi] = domain;
    const t = finiteRatio(v, lo, hi);
    return `${(t * 100).toFixed(2)}%`;
  }

  private barMaxCache?: {
    readonly entries: readonly TableRowEntry<T>[];
    readonly columns: readonly TableColumn<T>[];
    readonly maxima: ReadonlyMap<string, number>;
  };

  private readBar(col: TableColumn<T>, row: T): number | null | undefined {
    try {
      const v = col.barValue?.(row);
      return typeof v === 'number' ? v : undefined;
    } catch {
      return undefined; // a throwing accessor means no bar, never a failed render
    }
  }

  /** Per-column maximum of every finite positive `barValue` across the matching rows. */
  private barMaxima(): ReadonlyMap<string, number> | null {
    if (!this.columns.some((col) => col.barValue !== undefined)) return null;
    const entries = this.matchingEntries();
    const cached = this.barMaxCache;
    if (cached && cached.entries === entries && cached.columns === this.columns) return cached.maxima;
    const maxima = new Map<string, number>();
    for (const col of this.columns) {
      if (!col.barValue) continue;
      let max = 0;
      for (const entry of entries) {
        const v = this.readBar(col, entry.row);
        if (v != null && Number.isFinite(v) && v > max) max = v;
      }
      maxima.set(col.key, max);
    }
    this.barMaxCache = { entries, columns: this.columns, maxima };
    return maxima;
  }

  /** The bar's fill share as a CSS percentage for this cell, or `null` for no bar. */
  private barShare(col: TableColumn<T>, row: T, maxima: ReadonlyMap<string, number> | null): string | null {
    if (!col.barValue || !maxima) return null;
    const v = this.readBar(col, row);
    if (v == null || !Number.isFinite(v)) return null;
    // barMaxima() keys every column of these same columns that has a barValue.
    const max = maxima.get(col.key)!;
    const t = max > 0 && v > 0 ? Math.min(1, v / max) : 0;
    return `${(t * 100).toFixed(2)}%`;
  }

  private renderBarCell(body: unknown, share: string | null): unknown {
    if (share === null) return body;
    // An empty share leaves the fill unmarked: the forced-colors data-fill edge would otherwise
    // paint a two-border stub on an empty track.
    return html`<span part="bar-cell"><span part="bar-value">${body}</span><span part="bar" aria-hidden="true"><span part="bar-fill" ?data-fill=${share !== EMPTY_BAR_SHARE} style=${styleMap({ '--_lr-table-bar-share': share })}></span></span></span>`;
  }

  /** Applies stickyOffsets()'s measured per-column offsets as an inline
   *  `--lr-table-sticky-offset` custom property on every header cell and
   *  body cell in that column (addressed by the shared `data-col-key`
   *  attribute). This is a post-render DOM measurement — column widths
   *  aren't known until after the browser has laid out this update's
   *  render() output — so it runs from `updated()`, not `willUpdate()`,
   *  intentionally kept as a separate pass from the rowsByKey/columnsByKey
   *  rebuild above: those two must stay in `willUpdate()` so `render()`'s
   *  own `focusedRowKey()` call sees the current update's identity maps
   *  (e.g. freshly-assigned `selectedRowKeys` resolving to the correct
   *  roving-tabindex row on the very first paint), whereas the sticky-offset
   *  measurement can only run after that same paint has happened. Only runs
   *  when `hasSticky` is true (opt-in) and simply recomputes on every
   *  update; column widths are measured per update so the current layout
   *  reflects the rendered columns. */
  private applyStickyOffsets(writes: (() => void)[]): void {
    if (!this.columns.some((c) => c.sticky)) return;
    const offsets = this.stickyOffsets();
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
      this.announcements.announcePolite(this.localize('viewerSearchMatchCount', undefined, { count: this.matchingEntries().length }));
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
    // Guarded the same way as the loading announcement above -- `error` defaulting to `false`
    // means a bare `changed.has('error')` would otherwise be true (and announce) on whatever the
    // very first update happens to be, not just a real post-mount transition. `announce` opts that
    // one mount pass back in for a table created to report a user-triggered failure, routed
    // through this same sink and this same text so the mount and transition paths cannot drift.
    const announcesErrorTransition =
      this.firstUpdateAnnouncementsReady && changed.has('error') && this.error;
    const announcesMountedError =
      !this.firstUpdateAnnouncementsReady && this.announce && this.error;
    if (announcesErrorTransition || announcesMountedError) {
      this.announcements.announceAssertive(this.localizedOverride('tableLoadFailed', this.errorHeading));
    }
    this.firstUpdateAnnouncementsReady = true;
    // Persist `priorityColumnsVisible` whenever it changes, but never on the initial update -- willUpdate()
    // restored it on that pass, so writing it back would be redundant, and with no `storage-key` set
    // `writePersistedState(undefined, ...)` is a silent no-op regardless.
    if (this.persistReady && changed.has('priorityColumnsVisible')) {
      writePersistedState(this.storageFullKey, { priorityColumnsVisible: this.priorityColumnsVisible }, this);
    }
    this.persistReady = true;
    // Every member of the priority-column family is inert without a `priority` column, not just the
    // two labels this diagnostic originally covered. `revealColumnsLabel`/`columnsHideLabel` only
    // reach the DOM on `[part='reveal-columns-button']`, which only renders while a priority column
    // is hideable (see `recomputeHiddenPriorityColumns()`); `priorityColumnsVisible` overrides
    // container hide rules that no column opted into; and `storageKey` persists nothing but
    // `priorityColumnsVisible`. Each is a real authoring mistake that otherwise renders silently,
    // exactly the shape the missing-accessible-name diagnostic above addresses. Reported as one
    // page-bounded warning naming every inert member, so a table configured with all three does not
    // teach the author to fix them one reload at a time.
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

    // Re-observe [part='base'] whenever this update's render() produced a
    // fresh one (first mount, or a swap to/from the <lr-empty> template
    // shape) — observeBase() itself no-ops when it's the same element as
    // already observed.
    this.observeBase(this.renderRoot.querySelector('[part="base"]') ?? undefined);
    this.observeTable(this.renderRoot.querySelector('[part="table"]') ?? undefined);
    if (geometryChanged) this.observeHeaders();
    if (changed.has('stack') && this._stack === 'auto') this.scheduleLayoutSync();
    this.restoreRovingFocus();
    this.rescueFocusIntoEmptyState();
    if (this.hasAlwaysOnEditors) this.restoreAlwaysOnEditorFocus();
    // Scoped to the cell that actually opened: an unqualified `[part="cell-editor"]` lookup would
    // steal focus to whichever editor happens to be first in the tree, which stopped being "the
    // one that just opened" as soon as a column could render persistent editors of its own.
    if (changed.has('editingCell')) {
      if (this.editingCell) {
        const { rowKey, columnKey } = this.editingCell;
        queueMicrotask(() => this.focusCellEditor(rowKey, columnKey));
      } else {
        // The reverse transition: a double-click/F2/Enter-opened editor just closed (commit or
        // cancel) while it held focus. `changed.get()` still holds the pre-update value -- the
        // cell that opened it -- so focus lands back there instead of falling out to `<body>` when
        // the editor's own node is removed from the DOM. A no-op, via optional chaining, when that
        // cell is no longer rendered (its row or column left in the same update that closed the
        // editor), or when focus has meanwhile moved to another control.
        const previous = changed.get('editingCell') as { rowKey: string; columnKey: string } | null | undefined;
        if (previous && this.closingEditorHadFocus) {
          const { rowKey, columnKey } = previous;
          const index = Math.max(0, this.closingEditorRowIndex);
          queueMicrotask(() => {
            if (!mayRestoreHostFocus(this, null)) return;
            // The edited cell when it survived; otherwise (a listener removed its row or column)
            // the nearest surviving row, so focus never falls out of the grid.
            // A surviving cell can refuse focus too: no longer editable, priority-hidden or inert.
            const cell = this.cellElementForToken(rowKey, columnKey);
            if (cell && cell.offsetParent !== null) {
              cell.focus();
              if (shadowFocusTarget(this) === cell) return;
            }
            this.focusRowNear(rowKey, index);
          });
        }
      }
      this.closingEditorHadFocus = false;
    }
    // Deferred to a microtask rather than called synchronously here: a real
    // priority-hidden transition mutates the reactive `hasHiddenPriorityColumns`
    // property, and doing that from inside this same updated() call stack
    // schedules a second update from within the first update's own lifecycle
    // callback -- Lit's dev-mode "scheduled an update ... after an update
    // completed" warning. Pushing the write out to a microtask lets this
    // update finish first, so the follow-up update is a normal externally
    // triggered one instead.
    // A host disconnected meanwhile measures every box as zero; reconnecting re-observes and resyncs.
    if (changed.has('columns')) this.priorityMeasurementStale = true;
    if (geometryChanged) queueMicrotask(() => { if (this.isConnected) this.syncLayoutGeometry(); });
  }

  /** Restores only focus that the current render displaced. If another internal control or an
   * outside element owns focus now, the snapshot is discarded instead of stealing it back. */
  private restoreRovingFocus(): void {
    const snapshot = this.rovingFocusSnapshot;
    this.rovingFocusSnapshot = null;
    if (snapshot === null) return;

    if (!mayRestoreHostFocus(this, snapshot.element)) return;

    if (snapshot.kind === 'header') {
      const headers = this.visibleHeaders();
      const exact = headers.find((candidate) => candidate.dataset['colKey'] === snapshot.targetKey);
      this.focusHeader(exact ?? headers[Math.min(snapshot.index, headers.length - 1)] ?? null);
      return;
    }
    // A focused cell returns to the same cell when its row survived, else to the nearest row.
    if (snapshot.kind === 'cell' && snapshot.targetKey === snapshot.key && snapshot.columnKey !== undefined) {
      const cell = this.cellElementForToken(snapshot.key, snapshot.columnKey);
      if (cell && cell.offsetParent !== null) {
        this.activeRowKey = snapshot.key;
        cell.focus();
        if (shadowFocusTarget(this) === cell) return;
      }
    }
    this.focusRowNear(snapshot.targetKey, snapshot.index);
  }

  /** Rows emptied under focus remove the whole grid (the no-rows state has no header to take it):
   *  focus moves to the empty state's heading, which becomes programmatically focusable. Focus the
   *  user moved anywhere else is left alone. */
  private rescueFocusIntoEmptyState(): void {
    const origin = this.gridFocusBeforeUpdate;
    this.gridFocusBeforeUpdate = null;
    if (!origin || this.canonicalRowEntries().length > 0 || this.renderRoot.querySelector('[role="grid"]')) return;
    const empty = this.renderRoot.querySelector<HTMLElementTagNameMap['lr-empty']>('[part="empty"]');
    if (!empty) return;
    void empty.updateComplete.then(() => {
      if (!this.isConnected || !empty.isConnected || this.renderRoot.querySelector('[role="grid"]') ||
        !mayRestoreHostFocus(this, origin) || typeof empty.focusHeading !== 'function') return;
      empty.focusHeading({ preventScroll: true });
    });
  }

  /** Focuses the row with `token`, else the rendered row nearest `index` (later rows first), else
   *  the first visible header, else the grid itself -- so focus displaced from the body always
   *  stays in the table. A row that cannot take focus (inert, hidden) is passed over. */
  private focusRowNear(token: string | null, index: number): void {
    const rows = [...this.renderRoot.querySelectorAll<HTMLElement>('tbody tr[data-row-key]')];
    const start = Math.min(index, rows.length - 1);
    const row = [
      rows.find((candidate) => candidate.dataset['rowKey'] === token),
      ...rows.slice(start),
      ...rows.slice(0, start).reverse(),
    ].find((candidate) => candidate !== undefined && isRovingTargetAvailable(candidate));
    if (row) {
      this.focusRow(row);
      return;
    }
    const header = this.visibleHeaders()[0];
    if (header) {
      this.focusHeader(header);
      return;
    }
    const grid = this.renderRoot.querySelector<HTMLElement>('[role="grid"]');
    if (grid) {
      grid.tabIndex = -1;
      grid.focus({ preventScroll: true });
    }
  }

  /** Header activation (click, Enter, Space) proposes one canonical sort transaction. Client mode
   * owns the accepted state; server mode leaves state controlled while reporting the same commit. */
  private activateColumn(key: string): void {
    this.activeColKey = key;
    const col = this.columnsByKey.get(key);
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
    this.activeRowKey = key;
    const entry = this.rowsByKey.get(key);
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

  /** Whether any column opts into persistent (`editTrigger: 'always'`) editors --
   *  the table-level flag inferred from the columns themselves, mirroring how
   *  `heatValue`/`width` opt their own modes in with no separate boolean. */
  private get hasAlwaysOnEditors(): boolean {
    return this.columns.some((col) => normalizedEditTrigger(col.editTrigger) === 'always');
  }

  private editorValue(row: T, column: TableColumn<T>): string {
    const value = column.editValue?.(row) ?? (row as Record<string, unknown>)[column.key] ?? '';
    return String(value);
  }

  /** Double-click only ever *opens* an editor, so an `'always'` column is
   *  deliberately excluded: its editor is already open, and setting
   *  `editingCell` for it would render a second, competing editor in the same
   *  cell. */
  private startEditing(rowKey: string, columnKey: string): void {
    const column = this.columnsByKey.get(columnKey);
    if (normalizedEditTrigger(column?.editTrigger) !== 'double-click' || !this.rowsByKey.has(rowKey)) return;
    this.editingCell = { rowKey, columnKey };
  }

  /** The value a localized number editor's own key handling just committed through `change`, so
   *  the table's Enter handler that runs next for the same keystroke does not commit it again. The
   *  editor's next keydown drops it (see `forgetLocalizedCommit`): an earlier keystroke's step, or
   *  a commit made without a key, never swallows a later Enter. */
  private readonly localizedEditorCommits = new WeakMap<EventTarget, string>();

  /** Registered as a one-time capture listener from inside the committing dispatch, whose own
   *  capture phase is already over at the editor, so it first runs on the following keydown. */
  private readonly forgetLocalizedCommit = (event: Event): void => {
    if (event.currentTarget) this.localizedEditorCommits.delete(event.currentTarget);
  };

  private commitEdit(event: Event, rowKey: string, columnKey: string): void {
    event.stopPropagation();
    const field = event.currentTarget as HTMLInputElement | HTMLSelectElement;
    const entry = this.rowsByKey.get(rowKey);
    const column = this.columnsByKey.get(columnKey);
    const editing = this.editingCell;
    const isTransient = editing?.rowKey === rowKey && editing.columnKey === columnKey;
    if (!entry || !column || normalizedEditTrigger(column.editTrigger) === undefined) {
      if (isTransient) this.editingCell = null;
      return;
    }
    if (column.editType === 'number') {
      const constrained = column.editMin != null || column.editMax != null || column.editStep != null;
      if (field.validity && (field.validity.badInput || (constrained && !field.validity.valid))) return;
    }
    const value = column.editType === 'number' && field.value !== '' ? Number(field.value) : field.value;
    // An overflowing literal (`1e309`) parses to an infinity, which is no editable number and would
    // serialize to `null`: refused like a bad input, leaving the editor open.
    if (typeof value === 'number' && !Number.isFinite(value)) return;
    if (event.type === 'change' && field.localName === tag('number-input')) {
      this.localizedEditorCommits.set(field, field.value);
      field.addEventListener('keydown', this.forgetLocalizedCommit, { capture: true, once: true });
    }
    this.emit('lr-cell-edit', Object.freeze({ row: entry.row, columnKey, value }));
    // Closes only the edit this commit belonged to: a listener that opened another editor keeps it.
    if (isTransient && this.editingCell === editing) this.editingCell = null;
  }

  /** Hidden, inert sizer that makes an auto-layout `editType: 'select'` column at least as wide as
   *  its widest `editOptions` label (plus the editor's own padding), so entering edit mode or a
   *  longer translation does not shift the layout. Overlaid in one grid cell: width is the max. */
  private renderEditSizer(col: TableColumn<T>) {
    if (col.editType !== 'select' || !col.editTrigger || col.reserveEditWidth === false) return nothing;
    const options = col.editOptions;
    if (!options || options.length === 0) return nothing;
    return html`<span data-edit-sizer aria-hidden="true" inert
      >${options.map((option) => html`<span>${option.label}</span>`)}</span
    >`;
  }

  /** The `[part='cell-editor']` rendered in one specific body cell, or `null` when that row/column
   *  is not currently rendered (paginated away, filtered out, column removed) or holds no editor.
   *  Matched by walking `data-row-key`/`data-col-key` rather than by interpolating them into a
   *  selector: both are consumer-supplied strings, and the row key additionally carries an encoding
   *  prefix (`string:a`), so neither is safe to splat into CSS unescaped. */
  private editorElementFor(rowKey: string, columnKey: string): HTMLInputElement | HTMLSelectElement | null {
    const cell = this.cellElementForToken(rowKey, columnKey);
    return (cell?.querySelector('[part="cell-editor"]') as HTMLInputElement | HTMLSelectElement | null) ?? null;
  }

  private focusCellEditor(rowKey: string, columnKey: string): void {
    const editor = this.editorElementFor(rowKey, columnKey);
    if (!editor) return;
    if (editor.matches(':defined')) {
      editor.focus();
      return;
    }
    // A localized editor can still be awaiting its first-use registration and native input.
    const retainsFocus = captureFocusContinuity(this);
    void this.updateComplete.then(() => {
      if (retainsFocus() && this.editorElementFor(rowKey, columnKey) === editor) editor.focus();
    });
  }

  /** Records which persistent editor holds focus, and drops the record as soon as focus lands on
   *  anything else inside the grid. Only `'always'` columns are tracked: a double-click editor is
   *  closed (and its node removed) by the very updates this would restore focus across. */
  private onTableFocusIn = (event: FocusEvent): void => {
    const target = event.target as HTMLElement | null;
    const cell = target?.closest?.(BODY_CELL_SELECTOR) as HTMLElement | null;
    const row = target?.closest?.('[data-row-key]') as HTMLElement | null;
    const columnKey = cell?.dataset['colKey'];
    const rowKey = row?.dataset['rowKey'];
    this.focusedEditorCell =
      target?.getAttribute('part') === 'cell-editor' &&
      columnKey !== undefined &&
      rowKey !== undefined &&
      normalizedEditTrigger(this.columnsByKey.get(columnKey)?.editTrigger) === 'always'
        ? { rowKey, columnKey }
        : null;
  };

  /** Puts focus back into the persistent editor this update moved it out of. Runs from `updated()`,
   *  after `render()`'s DOM moves have landed. A row that left the rendered set entirely
   *  (pagination, filtering) only clears the record: yanking focus to whichever unrelated row now
   *  occupies that position would be worse than losing it. */
  private restoreAlwaysOnEditorFocus(): void {
    const cell = this.focusedEditorCell;
    if (cell === null) return;
    const editor = this.editorElementFor(cell.rowKey, cell.columnKey);
    if (editor === null) {
      this.focusedEditorCell = null;
    } else if (this.editorHadFocusBeforeUpdate && shadowFocusTarget(this) !== editor) {
      editor.focus();
    }
    this.editorHadFocusBeforeUpdate = false;
  }

  /** The editor owns its own keys. `stopPropagation()` is unconditional and stays that way: inside
   *  a text field arrow keys are caret movement, not grid navigation.
   *
   *  Enter commits either flavor. For a double-click editor that also closes it (`commitEdit`
   *  clears `editingCell`); a persistent editor has no closed state to fall back to, so it stays
   *  open and keeps focus.
   *
   *  Escape cancels a double-click edit, which is a real action, so it is consumed. A persistent
   *  editor has nothing to cancel back to -- `editingCell` was never set for it -- so Escape is
   *  left uncancelled and an ancestor dialog/popover still closes on it. */
  private onEditorKeyDown = (event: KeyboardEvent, rowKey: string, columnKey: string): void => {
    event.stopPropagation();
    if (isHandledOrComposingKey(event)) return;
    const alwaysOn = normalizedEditTrigger(this.columnsByKey.get(columnKey)?.editTrigger) === 'always';
    if (event.key === 'Enter') {
      event.preventDefault();
      const field = event.currentTarget as HTMLInputElement;
      // The localized editor already committed this keystroke's value through its own `change`, which
      // closed the edit it belonged to; an editor open now was re-opened by a commit listener.
      if (this.localizedEditorCommits.get(field) === field.value) return;
      this.commitEdit(event, rowKey, columnKey);
    } else if (event.key === 'Escape' && !alwaysOn) {
      event.preventDefault();
      this.editingCell = null;
    }
  };

  private onTableDoubleClick = (event: MouseEvent): void => {
    const target = event.target as HTMLElement;
    const table = event.currentTarget as HTMLElement;
    if (eventInteractiveTarget(event, table)) return;
    const cell = target.closest('[part="cell"][data-col-key]') as HTMLElement | null;
    const row = target.closest('[data-row-key]') as HTMLElement | null;
    if (cell && row?.dataset['rowKey'] && cell.dataset['colKey']) {
      this.startEditing(row.dataset['rowKey'], cell.dataset['colKey']);
    }
  };

  /** Chevron activation. Under the default `expansionMode: 'none'` this reports the activation and
   *  nothing else, which is all it ever did. Under a self-managed mode it runs the library's one
   *  request/commit helper: the cancelable `lr-row-expand-request` carries the proposed state, and
   *  only an unvetoed proposal writes `expandedRowKeys` and then announces the applied change with
   *  `lr-row-expand-toggle`.
   *
   *  No `VetoWriteGuard` is passed, matching `<lr-thread-list>`'s group-collapse pair: a request
   *  listener's own `expandedRowKeys` assignment runs inside `emit()`, i.e. before `commit()`
   *  writes, so today it is overwritten and only `preventDefault()` stops the built-in write.
   *  Passing a guard would newly let that assignment suppress the commit — a behaviour change
   *  rather than the shared shape. A listener that wants to own one change vetoes it. */
  private activateExpandToggle(key: string | number): void {
    const entry = this.rowsByKey.get(encodeKey(key));
    if (entry === undefined) return;
    const expanded = !this._expandedKeys.has(key);
    const detail = Object.freeze({ row: entry.row, rowKey: key as K, expanded });
    // Tested for the two self-managing members rather than against `'none'`, so an unrecognized
    // attribute value falls back to the controlled behaviour instead of silently self-managing --
    // the same fail-closed shape `selectionMode`'s own two-member branch has.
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
        // A request listener that detached the table, switched it to controlled expansion, or
        // replaced the expansion content or the rows and callbacks that identify the proposed row
        // leaves this proposal nothing to apply to (as row activation and sorting treat theirs).
        if (!this.isConnected || this.expansionMode !== mode || this.expandedContent !== expandedContent ||
          this.rows !== rows || this.rowKey !== rowKey || this.canExpand !== canExpand) return;
        // `'single'` starts from an empty set rather than deleting the other keys one by one, so
        // the mode's invariant holds even for a set seeded larger than it before the mode changed.
        let next =
          this.expansionMode === 'single' ? new Set<string | number>() : new Set(this._expandedKeys);
        if (expanded) next.add(key);
        else next.delete(key);
        if (next.size > this.maxRows) next = keySet(next, this.maxRows);
        // Rows `'single'` closed to make room for this one. `lr-row-expand-toggle` is the only
        // per-row expansion event there is, so a host mirroring open rows from it alone would
        // otherwise believe a displaced row stayed open forever. Reported after the write lands,
        // so every listener -- displaced and accepted alike -- reads the settled set.
        const displaced = [...this._expandedKeys].filter(
          (other) => other !== key && !next.has(other)
        );
        const previous = this._expandedKeys;
        this.isRebind('expandedRowKeys', next, previous);
        this._expandedKeys = next;
        this.requestUpdate('expandedRowKeys', previous);
        for (const other of displaced) {
          // A displaced key whose row is filtered or paged out of the current render output has no
          // row object for the detail to carry, and `expandedRowKeys` stays its only report.
          const displacedEntry = this.rowsByKey.get(encodeKey(other));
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
    return this.rowElementForToken(encodeKey(rowKey));
  }

  /** The rendered `<td>` at one `(rowKey, columnKey)` pair, or `null` when either the row is not
   *  currently rendered or the column is not in `columns`. `columnKey` is the column's own `key`,
   *  which is exactly what the cell's public `data-col-key` attribute carries. Same
   *  `updateComplete` contract as {@link rowElement}. */
  cellElement(rowKey: K, columnKey: string): HTMLElement | null {
    return this.cellElementForToken(encodeKey(rowKey), columnKey);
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
    const trigger = normalizedEditTrigger(this.columnsByKey.get(columnKey)?.editTrigger);
    if (trigger === undefined || !this.rowsByKey.has(token)) return;
    if (trigger === 'always') {
      this.focusCellEditor(token, columnKey);
      return;
    }
    this.startEditing(token, columnKey);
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

  /** Row lookup by the already-encoded `data-row-key` token, shared by the public API above and
   *  the internal editor-focus bookkeeping, which only ever holds encoded tokens. Walks the rows
   *  rather than interpolating the token into a selector, for the escaping reason above. */
  private rowElementForToken(token: string): HTMLElement | null {
    return (
      [...this.renderRoot.querySelectorAll<HTMLElement>('tbody tr[data-row-key]')].find(
        (el) => el.dataset['rowKey'] === token
      ) ?? null
    );
  }

  private cellElementForToken(token: string, columnKey: string): HTMLElement | null {
    const row = this.rowElementForToken(token);
    return (
      [...(row?.querySelectorAll<HTMLElement>(BODY_CELL_SELECTOR) ?? [])].find(
        (el) => el.dataset['colKey'] === columnKey
      ) ?? null
    );
  }

  /** Header cells currently in the tab sequence — excludes columns hidden by
   *  a `priority`-driven measured-overflow rule (table.styles.ts/
   *  `recomputeHiddenPriorityColumns()`), so Left/Right/
   *  Home/End never strand the roving tab stop on a `display: none` cell
   *  that `.focus()` would silently no-op on. Scoped to `th` — body `<td>`s
   *  now carry the same `data-col-key` attribute (for the sticky-offset
   *  measurement pass) but must never be treated as header cells here. */
  private visibleHeaders(): HTMLElement[] {
    return [...(this.renderRoot?.querySelectorAll<HTMLElement>(HEADER_CELL_SELECTOR) ?? [])].filter(
      (el) => el.offsetParent !== null && isRovingTargetAvailable(el)
    );
  }

  private focusHeader(el: HTMLElement | null): void {
    if (!el?.dataset['colKey']) return;
    this.activeColKey = el.dataset['colKey'];
    el.focus();
  }

  private focusRow(el: HTMLElement | null): void {
    if (!el?.dataset['rowKey']) return;
    this.activeRowKey = el.dataset['rowKey'];
    el.focus();
  }


  /** One constant visible name (`tableAdditionalColumns`) in both states, with `aria-expanded`
   *  carrying the state; the state-specific action labels are the tooltip. */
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
    const entry = token === undefined ? undefined : this.rowsByKey.get(token);
    if (entry) this.activateExpandToggle(entry.key);
  };

  private onTableClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement;
    const table = e.currentTarget as HTMLElement;
    // A cell()-rendered native/semantic control owns its own click. Passive custom content does
    // not match the guard and deliberately remains part of the row activation surface.
    if (eventInteractiveTarget(e, table)) return;
    // Scoped to `th` — body `<td>`s also carry `data-col-key` now (for the
    // sticky-offset measurement pass), so an unscoped `[data-col-key]` would
    // match the clicked cell itself and misroute a plain cell click to
    // column-sort activation instead of falling through to the row check
    // below.
    const th = target.closest(HEADER_CELL_SELECTOR) as HTMLElement | null;
    if (th) return this.activateColumn(th.dataset['colKey']!);
    const tr = target.closest('[data-row-key]') as HTMLElement | null;
    if (tr) this.activateRow(tr.dataset['rowKey']!);
  };

  private onTableKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement;
    const table = e.currentTarget as HTMLElement;
    // Same guard as onTableClick — also skips the table's own
    // preventDefault(), so a focused nested control keeps its native/own
    // Enter or Space activation instead of having it swallowed.
    if (eventInteractiveTarget(e, table)) return;
    // Composition and Alt/Ctrl/Cmd shortcuts (history, zoom, copy) belong to the platform.
    if (shouldIgnoreNavigationKey(e)) return;
    // A held Enter/Space/F2 activates once; held arrows and paging keys keep moving focus.
    if (isRepeatedActivationKey(e) && (e.key === 'Enter' || e.key === ' ' || e.key === 'F2')) return;
    // Same th-scoping rationale as onTableClick above.
    const th = target.closest(HEADER_CELL_SELECTOR) as HTMLElement | null;
    if (th) return this.onHeaderKeyDown(e, th);
    const tr = target.closest('[data-row-key]') as HTMLElement | null;
    if (tr) this.onRowKeyDown(e, tr);
  };

  private onHeaderKeyDown(e: KeyboardEvent, th: HTMLElement): void {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.activateColumn(th.dataset['colKey']!);
      return;
    }
    const headers = this.visibleHeaders();
    const index = headers.indexOf(th);
    if (index < 0) return;
    // A native <table> already mirrors column visual order under RTL on its
    // own (no logical-property help needed, unlike flex/grid layouts), so
    // ArrowRight/ArrowLeft's *meaning* has to flip here to keep moving in the
    // visual direction the key name promises -- same contract as this repo's
    // other isRtl() callers (see internal/rtl.ts).
    const rtl = isRtl(this);
    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault();
        this.focusHeader(headers[rtl ? Math.min(headers.length - 1, index + 1) : Math.max(0, index - 1)]!);
        return;
      case 'ArrowRight':
        e.preventDefault();
        this.focusHeader(headers[rtl ? Math.max(0, index - 1) : Math.min(headers.length - 1, index + 1)]!);
        return;
      case 'Home':
        e.preventDefault();
        this.focusHeader(headers[0]!);
        return;
      case 'End':
        e.preventDefault();
        this.focusHeader(headers[headers.length - 1]!);
        return;
      case 'PageUp':
      case 'PageDown': {
        const rows = this.availableRows();
        e.preventDefault();
        this.focusRow(rows[e.key === 'PageUp' ? 0 : Math.min(rows.length - 1, this.normalizedPageSize - 1)] ?? null);
        return;
      }
      case 'ArrowDown': {
        e.preventDefault();
        const rows = this.availableRows();
        const key = this.focusedRowKey();
        this.focusRow(rows.find((r) => r.dataset['rowKey'] === key) ?? rows[0] ?? null);
        return;
      }
      default:
        return;
    }
  }

  private elementWithAttribute(selector: string, attribute: string, value: string): HTMLElement | undefined {
    const root = this.renderRoot;
    const css = this.ownerDocument.defaultView?.CSS;
    if (css?.escape) return root.querySelector<HTMLElement>(`${selector}[${attribute}="${css.escape(value)}"]`) ?? undefined;
    return [...root.querySelectorAll<HTMLElement>(selector)].find(element => element.getAttribute(attribute) === value);
  }

  private availableRows(): HTMLElement[] {
    return [...this.renderRoot.querySelectorAll<HTMLElement>('[data-row-key]')].filter((element) => isRovingTargetAvailable(element));
  }

  /** The editable (`editTrigger: 'double-click'`) `<td>` that owns `target`, if any -- i.e. `target`
   *  itself is that cell, since it is the only body-cell shape that ever carries a `tabindex` (see
   *  the render template). Used to tell "a row's own keydown" apart from "a keydown on the row's
   *  own cell-level focus stop" without a second piece of `@state`: the answer is recomputed from
   *  `e.target` on every keydown instead of tracked. */
  private editableCellFor(target: HTMLElement): { element: HTMLElement; columnKey: string } | null {
    const columnKey = target.dataset['colKey'];
    if (!target.matches(BODY_CELL_SELECTOR) || columnKey === undefined) return null;
    return normalizedEditTrigger(this.columnsByKey.get(columnKey)?.editTrigger) === 'double-click'
      ? { element: target, columnKey }
      : null;
  }

  /** This row's own editable cells, in DOM (visual, LTR) order, skipping one a priority-collapse
   *  hid (`offsetParent === null`, matching `visibleHeaders()`) or an inert ancestor would refuse
   *  `focus()` on silently (matching `lr-menu`'s `isNavigable()` shape) -- so ArrowLeft/ArrowRight
   *  below can never strand the cell-level focus stop on a target that cannot actually take it. */
  private editableCellsInRow(tr: HTMLElement): HTMLElement[] {
    return [...tr.querySelectorAll<HTMLElement>(':is(td, th[scope="row"])[data-editable]')].filter(
      (td) => td.offsetParent !== null && isRovingTargetAvailable(td)
    );
  }

  /** `tr` is always the row that owns the keydown -- resolved by the delegated caller via
   *  `closest('[data-row-key]')` -- regardless of whether `e.target` is the row itself or one of
   *  its own editable cells, so every branch below that reads `tr` (the roving ArrowUp/ArrowDown/
   *  Home/End switch) keeps working unchanged from a cell-focused keydown, with zero code of its
   *  own aware that cell-level focus exists. Only Enter/F2 (open an editor) and Space (still always
   *  row activation, on a cell exactly as on the row -- neither key is part of the conventional
   *  grid editing idiom) need to know which of the two actually has focus, via `editableCellFor`. */
  private onRowKeyDown(e: KeyboardEvent, tr: HTMLElement): void {
    const cell = this.editableCellFor(e.target as HTMLElement);
    if ((e.key === 'Enter' || e.key === 'F2') && cell) {
      e.preventDefault();
      this.startEditing(tr.dataset['rowKey']!, cell.columnKey);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.activateRow(tr.dataset['rowKey']!);
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      this.onRowLateralKeyDown(e, tr, cell);
      return;
    }
    const bodyRows = this.availableRows();
    const index = bodyRows.indexOf(tr);
    if (index < 0) return;
    switch (e.key) {
      case 'PageUp':
      case 'PageDown': {
        e.preventDefault();
        const step = this.normalizedPageSize;
        const next = finiteInteger(index + (e.key === 'PageDown' ? step : -step), index, 0, bodyRows.length - 1);
        this.focusRow(bodyRows[next]!);
        return;
      }
      case 'ArrowDown':
        e.preventDefault();
        this.focusRow(bodyRows[Math.min(bodyRows.length - 1, index + 1)]!);
        return;
      case 'ArrowUp':
        e.preventDefault();
        if (index === 0) {
          const headers = this.visibleHeaders();
          const key = this.focusedColKey();
          this.focusHeader(headers.find((h) => h.dataset['colKey'] === key) ?? headers[0] ?? null);
        } else {
          this.focusRow(bodyRows[index - 1]!);
        }
        return;
      case 'Home':
        e.preventDefault();
        this.focusRow(bodyRows[0]!);
        return;
      case 'End':
        e.preventDefault();
        this.focusRow(bodyRows[bodyRows.length - 1]!);
        return;
      default:
        return;
    }
  }

  /** ArrowLeft/ArrowRight roving between a row's own tab stop and its editable cells -- the
   *  smallest addition that keeps the row's existing ArrowUp/ArrowDown/Home/End roving (above)
   *  fully authoritative: this only ever moves focus sideways, within the current row, and a row with no editable cell leaves the key unhandled (`cells.length === 0` deliberately skips `preventDefault()`).
   *
   *  Direction is visual, not literal, matching `onHeaderKeyDown`'s own `isRtl()` mirroring: under
   *  RTL, ArrowLeft moves toward the visual end (forward) and ArrowRight toward the visual start
   *  (backward). From the row itself (`cell === null`), the forward key enters at the first
   *  editable cell and the backward key enters at the last, so a table with editable columns on
   *  both a left- and right-heavy layout is reachable from either direction. From a cell, the
   *  backward key at the first editable cell returns focus to the row (mirroring the header's own
   *  "ArrowUp from the first body row returns to the header" boundary); the forward key at the last
   *  editable cell simply stays put, matching the header's own clamped ends. */
  private onRowLateralKeyDown(
    e: KeyboardEvent,
    tr: HTMLElement,
    cell: { element: HTMLElement; columnKey: string } | null
  ): void {
    const cells = this.editableCellsInRow(tr);
    if (cells.length === 0) return;
    e.preventDefault();
    const forward = e.key === (isRtl(this) ? 'ArrowLeft' : 'ArrowRight');
    if (cell === null) {
      (forward ? cells[0] : cells[cells.length - 1])?.focus();
      return;
    }
    const index = cells.indexOf(cell.element);
    if (forward) {
      cells[index + 1]?.focus();
    } else if (index <= 0) {
      this.focusRow(tr);
    } else {
      cells[index - 1]?.focus();
    }
  }

  /** One body cell's inline editor.
   *
   *  For `editType: 'text'`/`'number'`, the persistent (`editTrigger: 'always'`) and double-click
   *  flavors differ in exactly one binding: the persistent editor binds `value` as a **content
   *  attribute**, the double-click one keeps the `.value` **property**. Native HTML sets an input's
   *  dirty-value flag on the user's first edit, after which content-attribute updates no longer
   *  overwrite what is displayed -- so an out-of-band `rows` update to a cell the user is already
   *  typing into leaves their draft alone, with no is-focused bookkeeping of the library's own. An
   *  untouched persistent editor has no dirty flag set, so it still picks up a new `rows` value
   *  normally. A double-click editor is short-lived and opens against the value it is editing, so the
   *  property binding's deliberate re-assert is right for it. Two templates rather than one because a
   *  lit template literal fixes each binding's kind at authoring time.
   *
   *  `editType: 'select'` renders a native `<select>` instead, populated from `editOptions`
   *  (`col.editOptions ?? []`, so a column with none renders an empty, valueless `<select>` rather
   *  than throwing). `<select>`/`<option>` carry no native dirty-value flag, so there is no
   *  content-attribute-vs-property distinction to make here -- both flavors set each option's
   *  `selected` the same way, and (unlike the text/number editors) a persistent select editor does
   *  not protect an in-progress, uncommitted selection from an out-of-band `rows` update to that
   *  cell.
   *
   *  No `tabindex` on any of them: a persistent editor is a plain tab stop, exactly like the
   *  row-expand toggle rendered a few lines above, and stays outside the header/row roving model. */
  /**
   * Renders one cell, tolerating a column that omits its required `cell` renderer.
   *
   * `TableColumn.cell` is typed and documented required, but columns arrive through a lit
   * `.columns=${[...]}` property binding, and lit-html property bindings are not type-checked by
   * `tsc` -- only by lit-analyzer, which many projects do not run. So required-ness is unenforced
   * where it is actually written. Calling it unguarded would make a malformed column interrupt the
   * table render.
   *
   * Degrade to an empty cell so the rest of the table stays usable, and emit one fixed
   * development-only diagnostic for the page without retaining or reporting caller data.
   */
  /** The resting cell content, wrapped in `[part~='cell-content']` when the column defines
   *  `cellPart` -- see that member's doc. Without `cellPart` the output is unchanged. */
  private renderCellContent(col: TableColumn<T>, row: T): unknown {
    const value = this.renderCellValue(col, row);
    let content = value;
    if (typeof col.cellPart === 'function') {
      const names = cellContentPartNames(col.cellPart(row));
      if (DEV_DIAGNOSTICS && names) this.warnReservedCellParts(names);
      content = html`<div part="cell-content ${names}">${value}</div>`;
    }
    return this.renderCellLink(col, row, content);
  }

  /** Development diagnostic, once per name per page: a `cellPart` name equal to one of the table's
   *  own parts (`TABLE_PART_NAMES`) is matched by every `::part()` rule for that part. */
  private warnReservedCellParts(names: string): void {
    for (const name of reservedCellPartNames(names)) {
      devWarnOnce(
        `${RESERVED_CELL_PART_WARNING}:${name}`,
        `<lr-table>: a column's \`cellPart\` returned "${name}", which is one of the table's own part names, so ` +
          `\`::part(${name})\` rules match both. Prefix your part names (for example "cell-${name}-value").`
      );
    }
  }

  /** The validated `rowAttributes(row, index)` result for one body row, or `undefined` when the
   *  callback is unset, throws, or returns nothing writable. */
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

  /** Wraps resting content in the guarded `[part='cell-link']` anchor while the column's `href`
   *  resolves to a safe URL for this row; anything else leaves the content as it was. */
  private renderCellLink(col: TableColumn<T>, row: T, content: unknown): unknown {
    if (typeof col.href !== 'function') return content;
    let href: string | null = null;
    try {
      href = safeLinkHref(col.href(row));
    } catch {
      // A throwing consumer callback degrades to the plain cell, like a missing URL.
    }
    if (!href) return content;
    const target = typeof col.target === 'string' && col.target ? col.target : undefined;
    const rel = resolveGuardedRel(typeof col.rel === 'string' ? col.rel : undefined, target);
    return html`<a part="cell-link" href=${href} target=${target ?? nothing} rel=${rel ?? nothing}>${content}</a>`;
  }

  private renderCellValue(col: TableColumn<T>, row: T): unknown {
    if (typeof col.cell === 'function') return col.cell(row);
    devWarnOnce(
      MISSING_CELL_RENDERER_WARNING,
      '<lr-table>: a column has no required `cell` renderer, so its cells render empty. Supply a `cell` callback for every column.',
    );
    return nothing;
  }

  /** The column's label, or its key when the label is blank, so a control never reads unnamed. */
  private columnName(col: TableColumn<T>): string {
    return normalizeLabel(col.ariaLabel) ?? normalizeLabel(col.label) ?? col.key;
  }

  /** A consumer label callback's result as usable text; a throw or a blank result is absent. */
  private callbackLabel(read: () => unknown): string | undefined {
    try {
      return normalizeLabel(read());
    } catch {
      return undefined;
    }
  }

  /** A row's identity for its per-row control names: the caller's `rowKey` value, else the row's
   *  1-based position among the rendered rows, formatted for the effective locale. */
  private rowIdentity(key: string | number, entryIndex: number): string {
    return this.rowKey ? String(key) : getNumberFormat(this.effectiveLocale).format(entryIndex + 1);
  }

  private renderCellEditor(row: T, col: TableColumn<T>, rowKey: string, alwaysOn: boolean, errorId: string, rowName?: string): TemplateResult {
    const type = col.editType ?? 'text';
    const value = this.editorValue(row, col);
    const column = this.columnName(col);
    const label = this.callbackLabel(() => col.editLabel?.(row)) ?? (rowName === undefined
      ? this.localize('tableEditCell', undefined, { column })
      : this.localize('tableEditCellInRow', undefined, { column, row: rowName }));
    const onChange = (event: Event): void => this.commitEdit(event, rowKey, col.key);
    const onKeyDown = (event: KeyboardEvent): void => this.onEditorKeyDown(event, rowKey, col.key);
    if (type === 'select') {
      const options = col.editOptions ?? [];
      // Not `.value` on the <select>: it would be assigned before the options render, and dropped.
      // Each option's selection is re-asserted on every render, so a choice the host did not
      // accept (its `rows` never changed) snaps back to the committed value.
      // The wrapper positions the themed chevron on the select itself (table.styles.ts).
      return html`<span class="cell-editor-select"><select
        part="cell-editor"
        aria-label=${label}
        @change=${onChange}
        @focus=${this.onNativeFocus}
        @blur=${this.onNativeBlur}
        @keydown=${onKeyDown}
      >${options.map(
          (option) => html`<option value=${option.value} .selected=${liveBooleanProperty(option.value === value)}>${option.label}</option>`
        )}</select></span>`;
    }
    const isText = type === 'text';
    const spellcheck = isText ? this.spellcheck : nothing;
    const autocapitalize = isText ? this.autocapitalize || nothing : nothing;
    const autocorrect = isText ? this.autoCorrect || nothing : nothing;
    const message = isText ? undefined : this.callbackLabel(() => col.editInvalid?.(row));
    if (!isText && needsLocalizedNumberField(this.effectiveLocale, this.ownerDocument)) {
      // A persistent editor binds its committed value as the default (`value` attribute), so an
      // unrelated `rows` update never overwrites a draft in progress -- exactly as the native
      // persistent editor does; a transient editor opens on the current value.
      const editor = alwaysOn
        ? html`<lr-number-input localized without-steppers part="cell-editor" aria-label=${label} inputmode="decimal"
            @lr-input=${this.stopOwnedEvent} @lr-change=${this.stopOwnedEvent} @lr-change-request=${this.stopOwnedEvent}
            @lr-input-settled=${this.stopOwnedEvent} @lr-clear=${this.stopOwnedEvent} @lr-invalid=${this.stopOwnedEvent}
            .strings=${this.strings} value=${value} min=${col.editMin ?? nothing} max=${col.editMax ?? nothing}
            step=${col.editStep ?? nothing} error-text=${message ?? nothing} aria-invalid=${message ? 'true' : 'false'}
            @input=${this.onEditorInput} @change=${onChange} @focus=${this.onNativeFocus}
            @blur=${this.onNativeBlur} @keydown=${onKeyDown}></lr-number-input>`
        : html`<lr-number-input localized without-steppers part="cell-editor" aria-label=${label} inputmode="decimal"
            @lr-input=${this.stopOwnedEvent} @lr-change=${this.stopOwnedEvent} @lr-change-request=${this.stopOwnedEvent}
            @lr-input-settled=${this.stopOwnedEvent} @lr-clear=${this.stopOwnedEvent} @lr-invalid=${this.stopOwnedEvent}
            .strings=${this.strings} .value=${value} min=${col.editMin ?? nothing} max=${col.editMax ?? nothing}
            step=${col.editStep ?? nothing} error-text=${message ?? nothing} aria-invalid=${message ? 'true' : 'false'}
            @input=${this.onEditorInput} @change=${onChange} @focus=${this.onNativeFocus}
            @blur=${this.onNativeBlur} @keydown=${onKeyDown}></lr-number-input>`;
      return editor;
    }
    const editor = alwaysOn
      ? html`<input
          part="cell-editor"
          type=${type}
          lang=${isText ? nothing : this.effectiveLocale}
          min=${isText ? nothing : col.editMin ?? nothing}
          max=${isText ? nothing : col.editMax ?? nothing}
          step=${isText ? nothing : col.editStep ?? nothing}
          aria-invalid=${message ? 'true' : 'false'}
          aria-describedby=${message ? errorId : nothing}
          dir=${isText && value ? 'auto' : nothing}
          value=${value}
          aria-label=${label}
          spellcheck=${spellcheck}
          autocapitalize=${autocapitalize}
          autocorrect=${autocorrect}
          @input=${this.onEditorInput}
          @change=${onChange}
          @focus=${this.onNativeFocus}
          @blur=${this.onNativeBlur}
          @keydown=${onKeyDown}
        />`
      : html`<input
          part="cell-editor"
          type=${type}
          lang=${isText ? nothing : this.effectiveLocale}
          min=${isText ? nothing : col.editMin ?? nothing}
          max=${isText ? nothing : col.editMax ?? nothing}
          step=${isText ? nothing : col.editStep ?? nothing}
          aria-invalid=${message ? 'true' : 'false'}
          aria-describedby=${message ? errorId : nothing}
          dir=${isText && value ? 'auto' : nothing}
          .value=${value}
          aria-label=${label}
          spellcheck=${spellcheck}
          autocapitalize=${autocapitalize}
          autocorrect=${autocorrect}
          @input=${this.onEditorInput}
          @change=${onChange}
          @focus=${this.onNativeFocus}
          @blur=${this.onNativeBlur}
          @keydown=${onKeyDown}
        />`;
    return html`${editor}${message ? html`<span class="cell-editor-error" id=${errorId}>${message}</span>` : nothing}`;
  }

  /** One rectangular placeholder, using `<lr-skeleton>`'s canonical `shape` axis. `announce` is
   *  switched off on every one of them: `<lr-skeleton>` defaults it
   *  to `true`, which would make each of the N x M cells its own `role="status"` live region and
   *  turn a single "Loading rows" announcement into a storm of them. The table's shared light-DOM
   *  announcement sink carries the post-mount state transition for the whole grid instead.
   *  A property binding (not `?announce=`) is required to assign `false` to a `true`-defaulting
   *  boolean property. */
  private renderSkeletonPlaceholder(): TemplateResult {
    return html`<lr-skeleton part="skeleton" shape="rect" effect="sheen" .announce=${false}></lr-skeleton>`;
  }

  /** `loadingAppearance="skeleton"`'s body rows. Deliberately built from the same per-column
   *  attributes (`data-col-key`/`data-align`/`data-priority`/`data-sticky`) and the same
   *  `cell`/`row` parts as a real row, so the measured-overflow priority-hide rules, the sticky-offset
   *  measurement pass and every cell style apply to them unchanged -- that, plus rendering inside
   *  the real `<colgroup>`/`<thead>`, is what keeps the grid's geometry stable across the load.
   *  They carry no `data-row-key` and no `tabindex`: they are not data rows, so the delegated
   *  click/keydown handlers and the roving tab stop ignore them. */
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

  /** Whether a built-in empty or error state renders compact: `emptySize` when set, otherwise the
   *  branch's own `branchDefault`. */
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
        // Optimistically clears `error` so the row body falls back to whatever it would otherwise
        // show (existing rows, or an empty state) -- exactly like `resizeColumnTo()`'s own
        // "propose, then react to the veto" shape for `lr-column-resize`, but checked before
        // committing since there is no drag-in-progress state to leave dangling. A listener that
        // wants to keep the error banner up until it has confirmed a fresh load actually started
        // (or failed again immediately) calls `preventDefault()`, which leaves `error` set.
        onRetry: () => {
          this.error = false;
        },
        emitRetryRequest: (detail, init: { cancelable: true }) => this.emit('lr-retry-request', detail, init),
      },
      'error',
      'lr-retry-request'
    );
  }

  /** The single full-width row rendered in `<tbody>` while `error` is true. Mirrors the `empty`
   *  slot/`<lr-empty>` shape (same exported-part naming scheme, `error`-prefixed) so the two states
   *  stay visually and structurally consistent, plus the built-in retry affordance -- but unlike
   *  either data-empty branch in `render()`, the caller keeps `<thead>`, the filter field, and
   *  pagination mounted around this row instead of replacing them too. */
  private renderErrorRow(colspan: number): TemplateResult {
    return html`<tr part="error-row" role="row"
      ><td part="error-cell" role="gridcell" colspan=${colspan}>${this.renderErrorContent(true)}</td></tr
    >`;
  }

  private get retainsRowsDuringLoad(): boolean {
    return this.loading && this.loadingAppearance === 'refresh' && this.columns.length > 0 && this.renderedEntries().length > 0;
  }

  private readonly blockRefreshingRowEvent = {
    capture: true,
    handleEvent(event: Event): void {
      event.preventDefault();
      event.stopImmediatePropagation();
    },
  };

  override render(): TemplateResult {
    // A skeleton needs a schema to sketch. Until columns arrive, both loading appearances use the
    // spinner rather than misreporting the unresolved schema as a configuration error.
    const skeletonLoading = this.loading && this.loadingAppearance === 'skeleton' && this.columns.length > 0;
    const refreshing = this.retainsRowsDuringLoad;
    if (this.loading && !skeletonLoading && !refreshing) {
      return html`<div part="base" aria-busy="true"><div part="loading" aria-hidden="true"><lr-spinner
            label-placement="after" aria-label=${this.loadingText()}>${this.loadingText()}</lr-spinner></div></div>`;
    }
    if (this.error && this.columns.length === 0) {
      // `error` beats every empty branch, including this one -- and the ordering only ever matters
      // here, in the commonest real failure: the load that would have supplied the columns is the
      // one that rejected, so `columns` is still empty. Falling through would report a network
      // failure as a *configuration* problem and, worse, hide the retry control that recovers from
      // it. Rendered standalone rather than as the in-grid error row because there is no schema to
      // keep mounted around it, mirroring how `loading` degrades to a bare spinner in this same
      // no-columns case.
      return html`${this.renderErrorContent(false)}`;
    }
    if (this.columns.length === 0) {
      // Deliberately not wrapped in the `empty` slot: this branch reports a *configuration*
      // problem, with its own `emptyColumnsHeading` copy, rather than "this data set is empty" --
      // one slot covering both would silently replace it with a no-results message.
      return html`<lr-empty
        part="empty"
        exportparts="base:empty-base, icon:empty-icon, heading:empty-heading, description:empty-description, actions:empty-actions"
        size=${this.emptyCompactFor(false) ? 's' : nothing}
        heading=${this.localizedOverride('noColumns', this.emptyColumnsHeading)}
        description=${this.emptyColumnsDescription}
      ></lr-empty>`;
    }
    // Skeleton mode deliberately falls through to the full grid render below instead of returning
    // its own shell here: its whole point is that the <colgroup>/<thead>/filter/pagination chrome
    // stays put, which is only achievable by rendering the real table.
    const gridAriaLabel = this.hostAccessibleLabel === '' ? '' : normalizeLabel(this.hostAccessibleLabel) ?? nothing;

    // A cold load is exactly the case where `rows` is still empty, so skeleton mode must not take
    // either empty-state branch -- "no data" is a *result*, and the load has not produced one yet.
    // `error` also skips this whole-component replacement: unlike the empty state it reports, it
    // must keep `<thead>`, the filter field, and pagination mounted, which this branch (and the
    // no-columns one above) deliberately drop.
    if (!skeletonLoading && !this.error && this.canonicalRowEntries().length === 0 && !this.filterable) {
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

    const focusedCol = this.focusedColKey(this.displayedColumnKeys());
    const focusedRow = this.focusedRowKey();
    const hasColumnWidths = this.columns.some((col) => col.width || this.resizedColumnWidths.has(col.key));
    // `layout` is a floor, never an override: a declared/resized column width still forces the
    // fixed algorithm, and so does an in-flight drag (`resizeState` is deliberately non-reactive,
    // but a *consumer*-triggered re-render mid-gesture -- before the first effective pointermove
    // has populated `resizedColumnWidths` -- would otherwise flip the table back to `auto` and
    // break the gesture, since resizing does not work under `table-layout: auto`).
    // Kept separate from `data-has-column-widths`, which additionally signals that `<colgroup>`
    // carries real widths.
    const effectiveLayout =
      this.layout === 'fixed' || hasColumnWidths || this.resizeState !== undefined ? 'fixed' : 'auto';
    const hasExpand = Boolean(this.expandedContent);
    const hasHeatTint = this.columns.some((col) => col.heatValue !== undefined);
    const heatDomain = this.computeHeatDomain(hasHeatTint);
    const barMaxima = this.barMaxima();
    const hasRowTotal = Boolean(this.rowTotal);
    // Computed once and reused at both full-width call sites below (the group-header row and the
    // expanded-row panel) rather than hand-duplicated -- a future new leading/trailing structural
    // column (the same way hasExpand/hasRowTotal were each added) only has to be added here once.
    const spanningColspan = this.columns.length + (hasExpand ? 1 : 0) + (hasRowTotal ? 1 : 0);
    const renderedEntries = this.renderedEntries();
    const stacked = this.stacked;
    const renderedGroupKeys = this.groupBy ? renderedEntries.map((entry) => this.groupBy!(entry.row)) : [];
    const groupFooters =
      this.groupBy && this.groupFooter
        ? this.groupFooterValues(this.matchingEntries(), this.groupBy, this.groupFooter, this.columns,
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
    // Indeterminate server pagination has no computable page count to gate on -- previous/next stay
    // relevant regardless, so the footer is always mounted for it, same as the loading skeleton.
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
              heading=${this.canonicalRowEntries().length > 0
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
            @click=${this.onTableClick}
            @keydown=${this.onTableKeyDown}
            @dblclick=${this.onTableDoubleClick}
            @focusin=${this.onTableFocusIn}
          >${this.caption ? html`<caption part="caption" id=${this.captionId}>${this.caption}</caption>` : nothing}<colgroup
              >${hasExpand ? html`<col style=${styleMap({ 'inline-size': 'var(--lr-icon-button-size)' })} />` : nothing}${this.columns.map(
                (col) =>
                  html`<col
                    data-col-key=${col.key}
                    data-priority=${col.priority ?? nothing}
                    style=${styleMap({
                      // Consumer-supplied CSS lengths: server rendering serializes styleMap as one
                      // declaration string, so an unsanitized value would inject extra declarations.
                      'inline-size': this.renderedColumnWidth(col),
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
                      : nothing}${effectiveLayout === 'auto' ? this.renderEditSizer(col) : nothing}${this.renderResizeHandle(col)}</th>`;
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
                                      aria-label=${this.callbackLabel(() => this.rowExpandLabel?.(row, rowExpanded)) ??
                                      this.localize('dataGridToggleRow', undefined, { row: rowName })}
                                      @click=${this.onExpandToggleClick}
                                    ><span part="row-expand-icon" aria-hidden="true">${chevronIcon()}</span></button>`
                                  : nothing}</td>`
                            : nothing}${this.columns.map((col, columnIndex) => {
                            const heatShare = this.heatShare(col, row, heatDomain);
                            const cellStyle = typeof col.cellStyle === 'function' ? sanitizeCellStyle(this.readCellStyle(col, row)) : undefined;
                            const tintedStyle = heatShare === null ? cellStyle : { ...cellStyle, '--lr-table-heat-t': heatShare };
                            // An `'always'` column renders its editor unconditionally, from first
                            // paint and with no interaction; `editingCell` (a single nullable object,
                            // one open editor at a time) only ever drives the double-click flavor.
                            const trigger = normalizedEditTrigger(col.editTrigger);
                            const alwaysOn = trigger === 'always';
                            // A `'double-click'` column's *resting* cell (not currently open for
                            // editing) is the one WCAG 2.1.1 gap this cell-level focus stop exists to
                            // close -- see the class-level keyboard doc. A constant `tabindex="-1"`
                            // (never a toggling `"0"`/`"-1"` pair) keeps the cell out of the native
                            // Tab order entirely: it is reached only by the row's own ArrowLeft/
                            // ArrowRight handling in `onRowKeyDown`, never by Tab, so a table with an
                            // editable column never gains a new Tab stop, only a new arrow-reachable
                            // one. A column with no `editTrigger` at all, or `'always'`, renders no
                            // `tabindex` here, so a table with no `'double-click'` column emits
                            // byte-identical markup to before this feature.
                            const doubleClickEditable = trigger === 'double-click';
                            const editing =
                              alwaysOn ||
                              (doubleClickEditable &&
                                this.editingCell?.rowKey === token &&
                                this.editingCell.columnKey === col.key);
                            // `|| nothing`, not `?? nothing`: an empty `title=""` is not "no tooltip",
                            // it actively suppresses an ancestor's tooltip, so an empty return omits
                            // the attribute the same way `undefined` does (mirroring `lr-stat`'s
                            // `exactValue`). Suppressed while editing so the tooltip can't shadow the
                            // open `[part='cell-editor']`.
                            const cellTitle = editing ? undefined : col.cellTitle?.(row);
                            // Bound flush to the cell: a cellStyle white-space that preserves breaks
                            // would otherwise paint the template's indentation as a blank line.
                            const label = stacked && col.stackLabel !== false ? html`<span part="cell-label" aria-hidden="true">${col.label}</span>` : nothing;
                            const rawBody = editing
                              ? this.renderCellEditor(row, col, token, alwaysOn, `cell-error-${entryIndex}-${columnIndex}`, renderedEntries.length > 1 ? rowName : undefined)
                              : this.renderCellContent(col, row);
                            const body = editing ? rawBody : this.renderBarCell(rawBody, this.barShare(col, row, barMaxima));
                            // A `rowHeader` column's cell is a real row header; every other attribute
                            // matches the gridcell template below.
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
                      (col) => html`<td part="footer-cell" role="gridcell" data-col-key=${col.key} data-priority=${col.priority ?? nothing} data-align=${col.align ?? 'start'} data-sticky=${stickyDirection(col.sticky) ?? nothing} data-wrap=${columnWrap(col.wrap) ?? nothing}>${this.aggregate(col.footer, col, col) ?? ''}</td>`
                    )}${hasRowTotal
                      ? html`<td part="footer-cell" role="gridcell" data-align="end">${this.aggregate(this.grandTotal) ?? ''}</td>`
                      : nothing}</tr
                ></tfoot>`
              : nothing}</table
          >`;

    // Bound flush throughout: a host `white-space` that preserves breaks is inherited by every
    // part below, and template indentation would otherwise render as blank lines.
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
                @change=${this.stopOwnedEvent}
                @focus=${this.onNativeFocus}
                @blur=${this.onNativeBlur}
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
              @lr-activate=${this.stopOwnedEvent}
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
