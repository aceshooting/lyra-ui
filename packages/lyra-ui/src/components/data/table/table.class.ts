import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { installServerControlSupport } from '../../../internal/server-control-edits.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { readOwnArrayLength } from '../../../internal/data-descriptors.js';
import { awaitLazyChildren } from '../../../internal/lazy-children.js';
import type { LyraPaginationFormat } from '../pagination/pagination.class.js';
import type { TemplateResult, PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { AutocorrectHint } from '../../../internal/autocorrect-hint.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly, nextId } from '../../../internal/a11y.js';
import { finiteCount, finiteInteger } from '../../../internal/numbers.js';
import {
  trueDefaultBooleanConverter, blankNumberConverter, literalSetConverter,
  trueDefaultSpellcheckConverter as spellcheckConverter
} from '../../../internal/converters.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { CollectionSourceTracker } from '../../../internal/collection-source-tracker.js';
import { definePersistedProperty } from '../../../internal/persisted-restore.js';
import { styles } from './table.styles.js';
import { pageSizeChoices } from '../../../internal/page-size.js';
import { devWarnOnce, warnDeprecatedUsage } from '../../../internal/dev-mode-attribute-warning.js';
import { optionalSizeConverter, type LyraLabelDisplay, type LyraSize } from '../../../internal/variants.js';
import {
  DEFAULT_SKELETON_ROWS, TABLE_OVERRIDE_MESSAGE_KEYS, MAX_SKELETON_ROWS, MAX_PAGE_SIZE,
  MAX_TABLE_COLLECTION_ENTRIES, MAX_TABLE_ROWS, MISSING_ACCESSIBLE_NAME_WARNING,
  keySet, storedKeyList,
  TABLE_LAYOUT, TABLE_STACK, TABLE_STACK_LAYOUT, TABLE_STACK_HEADER, TABLE_CAPTION_DISPLAY,
  TABLE_PAGINATION_FORMAT, TABLE_SELECTION_MODE, TABLE_EXPANSION_MODE, TABLE_SORT_MODE,
  TABLE_SCROLL_MODE, TABLE_PAGINATION_MODE, TABLE_LOADING_APPEARANCE, TABLE_SORT_DIRECTION,
  normalizedEditTrigger, encodeKey, resolveEffectiveTableLayout,
  type TableLoadingAppearance, type TableSelectionMode, type TableExpansionMode,
  type TableSortMode, type TableSortIndicators, type TableScrollMode, type TableSortDirection,
  type TableStackMode, type TableStackLayout, type TableStackHeader, type TableRowAttributes,
  type TableGroupFooter, type TableColumn, type TableMoreFocusTarget, type LyraTableEventMap
} from './table-support.js';
import { hasStatefulContent, ROW_INTERACTIONS, TableRowSlots, TableView } from './table-view.js';
import { TableGeometry } from './table-geometry.js';
import { TableNavigation } from './table-navigation.js';
import { TableEditing } from './table-editing.js';
import { TableResize } from './table-resize.js';
import { normalizeTableColumns, admitTableRows, trimKeySetToLimit } from './table-collection.js';
import { TableActions } from './table-actions.js';
import { TableLifecycle } from './table-lifecycle.js';
import { renderTableHost } from './table-host-render.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_dataGridToggleRow, LYRA_DEFAULT_noColumns, LYRA_DEFAULT_resizeColumn, LYRA_DEFAULT_showAllColumns, LYRA_DEFAULT_showFewerColumns, LYRA_DEFAULT_tableAdditionalColumns, LYRA_DEFAULT_tableEditCell, LYRA_DEFAULT_tableEditCellInRow, LYRA_DEFAULT_tableFilterLabel, LYRA_DEFAULT_tableFilterPlaceholder, LYRA_DEFAULT_tableLoading, LYRA_DEFAULT_tableLoadingMore, LYRA_DEFAULT_tableRowLimit, LYRA_DEFAULT_tableRowTotal } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_details, LYRA_DEFAULT_loadMore, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_noMatches, LYRA_DEFAULT_resizeValuePixels, LYRA_DEFAULT_retry, LYRA_DEFAULT_tableLoadFailed, LYRA_DEFAULT_viewerSearchMatchCount } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  TableLoadingAppearance, TableEdgeAlign, TableColumnEditTrigger, TableColumnEditOption,
  TableSelectionMode, TableExpansionMode, TableSortMode, TableSortIndicators, TableScrollMode,
  TableSortDirection, TableStackMode, TableStackLayout, TableStackHeader, TableRowAttributes,
  TableRowAttributeValue, TableGroupFooter, TableColumnWrap, TableSortRequestDetail,
  TableSortCommitDetail, TableSortDetail, TableCellInputDetail, TableMoreFocusContext,
  TableMoreFocusTarget, TableColumn, LyraTableEventMap
} from './table-support.js';

/** Bounded client projection used by a bare table. */
const DEFAULT_PAGE_SIZE = 100;

/**
 * `<lr-table>` — a sort/select-aware data table. Sorting is a cancelable request followed by a
 * committed `lr-sort` (client mode reorders rows; server mode leaves order to the caller);
 * selection and expansion are opt-in and self-managed; a failed load keeps the grid's context
 * through `error`, its slot and `lr-retry-request`. Behavior, precedence rules and examples:
 * `llms/data/lr-table.md`.
 *
 * @customElement lr-table
 * @event lr-sort-request - Cancelable sort proposal (`detail: { phase: 'request', sortKey, sortDir }`).
 * @event lr-sort - Accepted sort transaction (`detail: { phase: 'commit', sortKey, sortDir }`).
 * @event lr-row-activate - A row was activated by pointer or Enter/Space (`detail: { row }`).
 * @event lr-load-more - The "load more" control was activated while `loadingMore` is false.
 * @event lr-retry-request - Cancelable retry proposal from `[part='retry-button']` (`detail: null`).
 * @event lr-priority-columns-visibility-change - `priorityColumnsVisible` toggled (`detail: { visible }`).
 * @event lr-row-expand-request - Cancelable self-managed expansion proposal (`detail: { row, rowKey, expanded }`).
 * @event lr-row-expand-toggle - Row-expand toggle activated or committed (`detail: { row, rowKey, expanded }`).
 * @event lr-selection-change - Opt-in row selection changed (`detail: { selectedRowKeys }`). Not cancelable.
 * @event lr-filter-change - Filter field changed (`detail: { query }`; `filterText` is a deprecated copy).
 * @event lr-before-page-change - Cancelable page or page-size proposal (`detail: { page, pageSize, offset }`).
 * @event lr-page-change - Accepted page or page-size navigation (`detail: { page, pageSize, offset }`).
 * @event lr-cell-input - Non-cancelable live editor input or rejected constrained numeric commit
 *   (`detail: { row, columnKey, rawValue, value, valid, badInput, rangeUnderflow, rangeOverflow, stepMismatch }`).
 * @event lr-cell-edit - Inline editor committed a value (`detail: { row, rowKey, columnKey, columnId, value }`).
 * @event lr-column-resize-request - Cancelable final drag or keyboard resize proposal (`detail: { columnKey, columnId, width }`).
 * @event lr-column-resize - Non-cancelable live pointer preview or accepted resize width in CSS pixels (`detail: { columnKey, columnId, width, finished }`).
 * @event {FocusEvent} focus - Re-dispatched from internal filter and cell-editor native inputs.
 * @event {FocusEvent} blur - Re-dispatched from internal filter and cell-editor native inputs.
 * @slot empty - Replaces the built-in empty state on data-empty branches.
 * @slot error - Replaces the built-in failed-load state while `error` is set.
 * @csspart bar-cell - Flex wrapper of a `barValue` cell's content and bar.
 * @csspart bar-value - The cell's own content inside a `barValue` cell.
 * @csspart bar - Decorative `aria-hidden` bar track of a `barValue` column.
 * @csspart bar-fill - Filled portion of a `barValue` bar.
 * @csspart base - Root wrapper around the `<table>` and footer controls.
 * @csspart table - The `<table role="grid">` element.
 * @csspart caption - The `<caption>` element; visually hidden under `caption-display="hidden"`.
 * @csspart head - The `<thead>` element; omitted while `without-header-row` is set.
 * @csspart header-cell - Each `<th>` column header cell.
 * @csspart resize-handle - Focusable vertical separator for resizing a `resizable` column.
 * @csspart row - Each body `<tr>`.
 * @csspart cell - Each body `<td>` (or `<th scope="row">` for a `rowHeader` column).
 * @csspart cell-label - Visible column caption rendered before a stacked cell's value.
 * @csspart cell-link - Anchor wrapping a cell's resting content when `columns[].href` returns a safe URL.
 * @csspart cell-content - Block wrapper rendered for columns that define `cellPart(row)`.
 * @csspart row-total-cell - Trailing body `<td>` holding `rowTotal(row)`.
 * @csspart foot - The `<tfoot>`, rendered when at least one column defines `footer`.
 * @csspart footer-row - The single footer row.
 * @csspart footer-cell - Each footer cell.
 * @csspart group-footer - Per-group subtotal row rendered when `groupBy` and `groupFooter` are set.
 * @csspart group-footer-cell - Each cell of a group subtotal row.
 * @csspart cell-editor - Inline text, numeric or select editor.
 * @csspart more-button - The "load more" button rendered when `hasMore` is true.
 * @csspart sort-icon - Sort direction indicator in a sortable header cell.
 * @csspart sort-icon-active - Active sort direction chevron; also carries `sort-icon`.
 * @csspart sort-icon-inactive - Inactive bidirectional sort indicator (`sortIndicators="all"`); also carries `sort-icon`.
 * @csspart reveal-columns-button - Toggle button revealing or hiding `priority` columns.
 * @csspart expand-toggle-cell - Leading chevron-toggle cell when `expandedContent` is set.
 * @csspart row-expand-toggle - Row expand/collapse `<button>`.
 * @csspart row-expand-icon - Chevron glyph inside `row-expand-toggle`.
 * @csspart expanded-row - Sibling detail panel `<tr>` beneath an expanded row.
 * @csspart expanded-cell - Full-width `<td>` inside `expanded-row` holding `expandedContent(row)`.
 * @csspart group-row - Non-focusable group header row.
 * @csspart group-cell - Full-width group header cell.
 * @csspart filter - Row-filter search input.
 * @csspart filter-label - `<label>` wrapping the filter input.
 * @csspart filter-clear - Button clearing the filter field when non-empty.
 * @csspart loading - Loading wrapper (`spinner` visible block or `skeleton` sr-only mirror).
 * @csspart skeleton - `<lr-skeleton>` placeholder inside a `loadingAppearance="skeleton"` cell.
 * @csspart pagination - Nested `<lr-pagination>` footer.
 * @csspart pagination-summary - Nested pager's item-range summary.
 * @csspart pagination-controls - Nested pager's navigation controls.
 * @csspart pagination-pages - Nested pager's numbered page list.
 * @csspart pagination-page - Nested pager's numbered page control.
 * @csspart pagination-page-current - Nested pager's active page control.
 * @csspart pagination-page-field - Nested pager's compact page input and count wrapper.
 * @csspart pagination-page-input - Nested pager's compact page-jump input.
 * @csspart pagination-page-count - Nested pager's compact total page count.
 * @csspart pagination-button - Nested pager's page and navigation controls.
 * @csspart pagination-page-size - Nested pager's page-size `<select>`.
 * @csspart row-limit - Localized notice when rows exceed `maxRows`.
 * @csspart empty - Built-in `<lr-empty>` host in empty states.
 * @csspart empty-base - Exported `base` part of the built-in empty state.
 * @csspart empty-icon - Exported `icon` part of the built-in empty state.
 * @csspart empty-heading - Exported `heading` part of the built-in empty state.
 * @csspart empty-description - Exported `description` part of the built-in empty state.
 * @csspart empty-actions - Exported `actions` part of the built-in empty state.
 * @csspart error-row - Full-width `<tr>` replacing rows while `error` is set.
 * @csspart error-cell - Spanning `<td>` inside `error-row`.
 * @csspart error - Built-in `<lr-empty>` host for the failed-load state.
 * @csspart error-base - Exported `base` part of the failed-load state.
 * @csspart error-icon - Exported `icon` part of the failed-load state.
 * @csspart error-heading - Exported `heading` part of the failed-load state.
 * @csspart error-description - Exported `description` part of the failed-load state.
 * @csspart error-actions - Exported `actions` part of the failed-load state.
 * @csspart retry-button - Retry button rendered inside the failed-load state.
 * @cssprop [--lr-table-bar-color=var(--lr-color-brand)] - Bar fill colour.
 * @cssprop [--lr-table-bar-track-color=var(--lr-color-surface-container)] - Bar track colour.
 * @cssprop [--lr-table-bar-thickness=var(--lr-space-s)] - Bar thickness.
 * @cssprop [--lr-table-bar-radius=var(--lr-radius-pill)] - Bar corner radius.
 * @cssprop [--lr-table-bar-min-inline-size=var(--lr-space-2xl)] - Minimum bar track length.
 * @cssprop [--lr-table-row-header-font-weight=inherit] - Font weight of a `rowHeader` column's body cells.
 * @cssprop [--lr-table-border=var(--lr-border-width-thin) solid var(--lr-color-border-subtle)] - Outer frame border shorthand.
 * @cssprop [--lr-table-cell-line-height=inherit] - Line height of body cells.
 * @cssprop [--lr-table-cell-overflow=visible] - `overflow` of body cells (defaults to `hidden` on `truncate: true` columns).
 * @cssprop [--lr-table-cell-text-overflow=clip] - `text-overflow` of body cells (defaults to `ellipsis` on `truncate: true` columns).
 * @cssprop [--lr-table-cell-white-space=inherit] - `white-space` of body cells (per-column `truncate` and `wrap` take precedence).
 * @cssprop [--lr-table-numeric-font-family=inherit] - Font family of end-aligned body, footer, group-footer, and row-total cells, for example `var(--lr-font-mono)`.
 * @cssprop [--lr-table-numeric-variant=tabular-nums] - `font-variant-numeric` applied to end-aligned body, footer, group-footer, and row-total cells.
 * @cssprop [--lr-table-header-text-transform=inherit] - Header label casing.
 * @cssprop [--lr-table-header-letter-spacing=inherit] - Header label tracking.
 * @cssprop --lr-table-sort-icon-color - Sort glyph color.
 * @cssprop [--lr-table-sort-icon-vertical-align=middle] - `vertical-align` of the header sort icon.
 * @cssprop --lr-form-control-touch-font-size-min - Minimum font size of inner text inputs under touch density.
 * @cssprop [--lr-table-stack-breakpoint=var(--lr-size-36rem)] - Allocation below which `stack="auto"` stacks rows.
 * @cssprop [--lr-table-stack-label-inline-size=40%] - Inline size of a stacked cell's caption.
 *   Cells sharing a line under `stack-layout="wrap"` default to the caption's own width.
 * @cssprop [--lr-table-cell-editor-border-color=var(--lr-color-border)] - Resting border color of inline cell editors.
 * @cssprop [--lr-table-cell-editor-focus-border-color=var(--lr-color-brand)] - Focus border color of inline cell editors.
 * @cssprop [--lr-table-cell-editor-radius=var(--lr-radius-xs)] - Corner radius of inline cell editors.
 * @cssprop [--lr-table-cell-editor-min-inline-size=0] - Minimum inline size of inline cell editors.
 * @cssprop --lr-table-row-hover-bg - Hover background of body rows.
 * @cssprop --lr-table-row-activation-bg - Hover and focus background when `row-activation` is set.
 * @cssprop --lr-table-row-active-bg - Pressed background of body rows.
 * @cssprop --lr-table-sortable-header-hover-bg - Hover background of sortable headers.
 * @cssprop --lr-table-sortable-header-active-bg - Pressed background of sortable headers.
 * @cssprop [--lr-table-control-hover-bg=var(--lr-color-brand-quiet)] - Hover background of built-in table controls.
 * @cssprop --lr-table-control-active-bg - Pressed background of built-in table controls.
 * @cssprop [--lr-table-resize-min-width=var(--lr-size-3rem)] - Default minimum resize width.
 * @cssprop [--lr-table-resize-handle-opacity=0.12] - Shared hover/focus opacity of resize handles.
 * @cssprop [--lr-table-resize-handle-hover-bg=var(--lr-color-brand)] - Resize-handle hover/focus background.
 * @cssprop [--lr-table-resize-handle-hover-opacity=var(--lr-table-resize-handle-opacity,0.12)] - Resize-handle hover/focus opacity.
 * @cssprop [--lr-table-resize-handle-active-bg=var(--lr-table-resize-handle-hover-bg,var(--lr-color-brand))] - Resize-handle pressed background.
 * @cssprop [--lr-table-resize-handle-active-opacity=calc(var(--lr-table-resize-handle-hover-opacity,var(--lr-table-resize-handle-opacity,0.12))*2)] - Resize-handle pressed opacity.
 * @cssprop [--lr-table-cell-color=inherit] - Text colour of body cells.
 * @cssprop [--lr-table-cell-link-color=var(--lr-color-brand)] - Colour of links rendered inside body cells.
 * @cssprop [--lr-table-cell-link-hover-color=var(--lr-table-cell-link-color,var(--lr-color-brand))] - Hover/focus/active colour of cell links.
 * @cssprop [--lr-table-cell-link-font-weight=inherit] - Font weight of cell links.
 * @cssprop [--lr-table-cell-link-text-decoration=revert] - Text decoration of cell links.
 * @cssprop [--lr-table-cell-link-hover-font-weight=var(--lr-table-cell-link-font-weight,inherit)] - Hover/focus/active font weight of cell links.
 * @cssprop [--lr-table-cell-link-hover-text-decoration=var(--lr-table-cell-link-text-decoration,revert)] - Hover/focus/active text decoration of cell links.
 * @cssprop [--lr-table-filter-height=var(--lr-input-control-min-height,auto)] - Minimum block size of the filter field.
 * @cssprop [--lr-table-filter-font-size=inherit] - Font size of the filter field.
 * @cssprop [--lr-table-filter-wrap=nowrap] - `flex-wrap` of the filter row.
 * @cssprop [--lr-table-filter-basis=0%] - Preferred inline size of the filter field.
 * @cssprop [--lr-table-filter-gap=var(--lr-space-s)] - Gap between label, input, and clear button in `[part='filter-label']`.
 * @cssprop [--lr-table-caption-text-transform=inherit] - Caption text transformation.
 * @cssprop [--lr-table-caption-letter-spacing=inherit] - Caption letter spacing.
 * @cssprop [--lr-table-caption-font-size=inherit] - Caption font size.
 * @cssprop [--lr-table-caption-font-weight=inherit] - Caption font weight.
 * @cssprop [--lr-table-caption-color=inherit] - Caption text colour.
 * @cssprop [--lr-table-caption-text-align=revert] - Caption alignment.
 * @cssprop [--lr-table-caption-padding=0] - Caption padding.
 * @cssprop [--lr-table-reveal-columns-min-size=0] - Minimum inline/block size of the reveal-columns button.
 * @cssprop [--lr-table-header-bg=var(--lr-table-surface,var(--lr-color-surface))] - Background of header cells.
 * @cssprop [--lr-table-header-border-color=var(--lr-table-cell-border-color,var(--lr-color-border-subtle))] - Bottom border colour of header cells.
 * @cssprop [--lr-table-group-footer-bg=transparent] - Background of group subtotal cells.
 * @cssprop --lr-table-group-footer-padding - Padding shorthand for group subtotal cells.
 * @cssprop [--lr-table-group-bg=var(--lr-color-surface-raised)] - Background of group-header cells.
 * @cssprop [--lr-table-more-button-bg=none] - Resting background of the "load more" button.
 * @cssprop [--lr-table-reveal-columns-bg=none] - Resting background of the reveal-columns button.
 * @cssprop [--lr-table-expanded-cell-bg=var(--lr-table-surface,var(--lr-color-surface))] - Background of expanded detail cells.
 * @cssprop [--lr-table-pagination-padding=0] - Padding shorthand of the pagination footer.
 * @cssprop [--lr-table-more-button-hover-bg=var(--lr-table-control-hover-bg,var(--lr-color-brand-quiet))] - Hover background of the "load more" button.
 * @cssprop [--lr-table-reveal-columns-hover-bg=var(--lr-table-control-hover-bg,var(--lr-color-brand-quiet))] - Hover background of the reveal-columns button.
 * @cssprop [--lr-table-more-button-border=var(--lr-border-width-thin) solid var(--lr-color-border)] - Top border shorthand of the "load more" button.
 * @cssprop [--lr-table-reveal-columns-border=var(--lr-border-width-thin) solid var(--lr-color-border)] - Top border shorthand of the reveal-columns button.
 * @cssprop [--lr-table-header-cell-padding=var(--lr-table-cell-padding, var(--lr-space-s))] - Padding of header cells.
 * @cssprop --lr-table-header-white-space - Header text wrapping (`nowrap` in grid, `normal` while stacked).
 * @cssprop [--lr-table-cell-padding=var(--lr-space-s)] - Padding of header, body, and row-total cells.
 * @cssprop [--lr-table-cell-padding-compact=var(--lr-space-xs) var(--lr-space-s)] - Padding of group-header and footer cells.
 * @cssprop --lr-table-row-height - Minimum header, body, and footer row height.
 * @cssprop --lr-table-row-min-height - Theme-supplied minimum row height.
 * @cssprop [--lr-table-font-size=inherit] - Font size of the `<table>` element.
 * @cssprop [--lr-table-surface=var(--lr-color-surface)] - Surface fill of frame, sticky cells, expanded rows, and footer.
 * @cssprop [--lr-table-radius=var(--lr-radius-container)] - Corner radius of the outer frame.
 * @cssprop [--lr-table-max-height=none] - Maximum block size of `[part='base']`.
 * @cssprop [--lr-table-heat-tint-lo=var(--lr-color-brand-quiet)] - Low endpoint of the `heatValue` ramp.
 * @cssprop [--lr-table-heat-tint-hi=var(--lr-color-brand)] - High endpoint of the `heatValue` ramp.
 * @cssprop [--lr-table-heat-t] - Per-cell heat-tint percentage set internally on `[data-heat]` cells.
 * @cssprop [--lr-table-row-selected-bg=var(--lr-color-brand-quiet)] - Background of selected rows and their sticky cells.
 * @cssprop [--lr-table-row-stripe-bg=transparent] - Background of alternating body rows and their sticky cells.
 * @cssprop [--lr-table-header-sorted-bg=var(--lr-table-header-bg, var(--lr-table-surface, var(--lr-color-surface)))] - Background of the sorted column header.
 * @cssprop [--lr-table-header-sorted-color=var(--lr-table-header-color, inherit)] - Text colour of the sorted column header.
 * @cssprop [--lr-table-header-color=inherit] - Resting text colour of header cells.
 * @cssprop [--lr-table-header-font-size=inherit] - Font size of header cells.
 * @cssprop [--lr-table-header-font-weight=var(--lr-font-weight-semibold)] - Font weight of header cells.
 * @cssprop [--lr-table-cell-border-color=var(--lr-color-border-subtle)] - Rule colour between rows and beside sticky columns.
 * @cssprop [--lr-table-sticky-offset=0] - Measured inline edge offset for stacked sticky columns.
 * @cssprop [--lr-table-sticky-header-offset=0] - Block-start inset for sticky headers under page scroll.
 * @cssprop [--lr-table-sticky-footer-offset=0] - Block-end inset for sticky footers under page scroll.
 * @cssprop [--lr-theme-scrollbar-width=auto] - Opt-in theme-level scrollbar width for `[part='base']`.
 * @cssprop [--lr-theme-scrollbar-gutter=auto] - Opt-in theme-level scrollbar gutter for `[part='base']`.
 * @cssprop [--lr-theme-scrollbar-color=auto] - Opt-in theme-level `scrollbar-color` for `[part='base']`.
 * @status stable
 * @since 4.0.0
 */
export class LyraTable<T = unknown, K extends string | number = string | number> extends LyraElement<
  LyraTableEventMap<T, K>
> {
  static {
    installServerControlSupport();
  }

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

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    groupHeaders: ['withoutGroupHeaders', (value) => !value, (value) => !value],
    filterText: 'query',
  };

  private readonly view = new TableView<T>(
    this, () => this.effectiveLocale, () => this.normalizedPageSize, () => this.appliedPage,
  );
  readonly #rowSlots = new TableRowSlots(this);
  readonly #navigation = new TableNavigation<T>(
    this as unknown as TableNavigation<T> extends never ? never : this & { readonly moreFocusTarget?: TableMoreFocusTarget<T, string | number> },
    this.view,
    {
      stacked: () => this.stacked,
      firstSelectedKey: () => this._selectedKeys.values().next().value,
      retainsRowsDuringLoad: () => this.retainsRowsDuringLoad,
      activateColumn: (key) => this.#actions.activateColumn(key),
      activateRow: (key) => this.#actions.activateRow(key),
      startEditing: (rowKey, columnKey) => this.#editing.startEditing(rowKey, columnKey),
    },
  );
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
    input: (detail) => { this.emit('lr-cell-input', detail); },
    commit: (detail) => { this.emit('lr-cell-edit', detail as LyraTableEventMap<T, K>['lr-cell-edit']['detail']); },
    keepRow: (rowKey) => this.#rowSlots.keep(rowKey),
  });

  // @renderController TableResize
  private readonly resize = new TableResize<T>(this, this.view, {
    scheduleLayoutSync: () => this.scheduleLayoutSync(),
    effectiveLayout: () => this.effectiveLayout(),
    resizeValueText: (width) => this.localize('resizeValuePixels', undefined, {
      value: getNumberFormat(this.effectiveLocale).format(Math.round(width)),
    }),
    resizeLabel: (label) => this.localize('resizeColumn', undefined, { label }),
    request: (detail, init) => this.emit('lr-column-resize-request', detail, init),
    notify: (detail) => { this.emit('lr-column-resize', detail); },
  });

  readonly #actions = new TableActions<T, K>(this, this.view, this.#navigation, {
    emit: this.emit.bind(this),
    normalizedPageSize: () => this.normalizedPageSize,
    multipleSelectionLimit: () => this.multipleSelectionLimit,
    getSelectedKeys: () => this._selectedKeys,
    setSelectedKeys: (next) => { this._selectedKeys = next; },
    getExpandedKeys: () => this._expandedKeys,
    setExpandedKeys: (next) => { this._expandedKeys = next; },
    asKeyList: (keys) => this.asKeyList(keys),
    markCollectionRebind: (name, next, previous) => { this.isRebind(name, next, previous); },
  });

  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });
  readonly #lifecycle = new TableLifecycle<T, K>(
    this, this.announcements, this.view, this.#navigation, this.#geometry, this.#editing, this.resize,
    {
      localize: this.localize.bind(this),
      formatLocaleNumber: (value) => this.formatLocaleNumber(value),
      isStacked: () => this.stacked,
      isAutoStacked: () => this.autoStacked,
      setAutoStacked: (value) => { this.autoStacked = value; },
      retainsRowsDuringLoad: () => this.retainsRowsDuringLoad,
      loadingText: () => this.loadingText(),
      loadingMoreText: () => this.loadingMoreText(),
      errorHeadingText: () => this.localizedOverride('tableLoadFailed', this.errorHeading),
      multipleSelectionLimit: () => this.multipleSelectionLimit,
      getSelectedKeys: () => this._selectedKeys,
      commitSelectedKeys: (next) => this.#actions.commitSelectedKeys(next),
      getExpandedKeys: () => this._expandedKeys,
      asKeyList: (keys) => this.asKeyList(keys),
      seedFirstRenderState: (callback) => { this.seedFirstRenderState(callback); },
      hasEditingCell: () => this.editingCell !== null,
      hasPriorityToggle: () => this.priorityToggleAvailable,
    },
  );

  private scheduleLayoutSync = (): void => {
    this.#lifecycle.scheduleLayoutSync();
  };

  /** Commit schedules an update. Drag previews write directly to the DOM. */
  @state()
  private get resizedColumnWidths(): Map<string, number> {
    return this.resize.widths;
  }

  /** Tracks the value each snapshotting collection setter last received. */
  private readonly assignedSources = new CollectionSourceTracker();

  private isRebind(name: string, value: unknown, current: unknown): boolean {
    return this.assignedSources.isRebind(name, value, current);
  }

  private _columns: readonly TableColumn<T>[] = Object.freeze([]);
  private columnsAssignment = 0;
  /** Clone-owned readonly column-definition sequence, bounded to the first 10,000 source positions.
   *  Blank keys and later duplicate keys are omitted first-wins; reassign to update. */
  @property({ attribute: false })
  get columns(): readonly TableColumn<T>[] {
    return this._columns;
  }
  set columns(value: readonly TableColumn<T>[]) {
    const assignment = ++this.columnsAssignment;
    if (this.assignedSources.matches('columns', value, this._columns)) return;
    const previous = this._columns;
    const { columns, byKey } = normalizeTableColumns(value);
    if (assignment !== this.columnsAssignment) return;
    this.assignedSources.record('columns', value);
    this._columns = columns;
    // Immediate viewRows, pageRows and editCell calls need the new index before willUpdate.
    this.view.columnsByKey = byKey;
    this.requestUpdate('columns', previous);
  }

  private _maxRows = MAX_TABLE_COLLECTION_ENTRIES;
  /** Maximum admitted rows and controlled keys (1..100,000).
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
      const assignment = ++this.rowsAssignment;
      const source = this.rowSource?.deref();
      if (source && readOwnArrayLength(source) !== undefined) this.admitRows(source, assignment);
      else this.admitRows(this._rows, assignment, this.rowSourceLength);
    }
    if (limit !== this._maxRows) return;
    if (this._selectedKeys?.size > limit) this.#actions.commitSelectedKeys(keySet(this._selectedKeys, limit));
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
  private admittedRowSource?: WeakRef<readonly T[]> | undefined;
  private rowSourceLength = 0;
  private rowsAssignment = 0;
  private _rows: readonly T[] = Object.freeze([]);
  /** Clone-owned readonly row sequence, bounded to `maxRows`. Reassign to update. */
  @property({ attribute: false })
  get rows(): readonly T[] {
    return this._rows;
  }
  set rows(value: readonly T[]) {
    const assignment = ++this.rowsAssignment;
    if (this.assignedSources.matches('rows', value, this._rows)) {
      this.rowSource = this.admittedRowSource;
      return;
    }
    const source = isRuntimeArray(value) ? value : undefined;
    const reference = source ? new WeakRef(source) : undefined;
    this.rowSource = reference;
    this.admitRows(source ?? [], assignment);
    if (this.admittedRowSource === reference) this.assignedSources.record('rows', value);
  }

  private admitRows(value: readonly T[], assignment: number, retainedSourceLength?: number): void {
    if (assignment !== this.rowsAssignment) return;
    const previous = this._rows;
    const { rows, truncated, rowSourceLength } = admitTableRows(value, this.maxRows, retainedSourceLength);
    if (assignment !== this.rowsAssignment) return;
    this.rowSourceLength = rowSourceLength;
    this._rows = rows;
    this.admittedRowSource = this.rowSource;
    this._rowsTruncated = truncated;
    this.requestUpdate('rows', previous);
  }
  private _rowsTruncated = false;
  /** Whether row admission omitted source rows past `maxRows`. */
  get rowsTruncated(): boolean {
    return this._rowsTruncated;
  }

  private _layout: 'auto' | 'fixed' = 'auto';
  private explicitAutoLayout = false;
  private clearingLayoutAttribute = false;

  override attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    const nonExplicitLayout = name === 'layout' && value !== 'auto' && value !== 'fixed';
    if (nonExplicitLayout) this.clearingLayoutAttribute = true;
    try {
      super.attributeChangedCallback(name, old, value);
    } finally {
      this.clearingLayoutAttribute = false;
    }
  }

  /** Table layout algorithm. `'fixed'` always uses `table-layout: fixed`. `'auto'` keeps
   *  `table-layout: auto` when only a subset of columns declares `width` or when explicitly set,
   *  honouring per-column `width`/`minWidth` while still switching to `'fixed'` during or after
   *  column resizing. */
  @property({ reflect: true, converter: TABLE_LAYOUT })
  get layout(): 'auto' | 'fixed' {
    return this._layout;
  }
  set layout(next: 'auto' | 'fixed') {
    const normalized = TABLE_LAYOUT.normalizeReflected(this, 'layout', next);
    const nextExplicitAuto = normalized === 'auto' && !this.clearingLayoutAttribute && next === 'auto';
    const old = this._layout;
    const oldExplicitAuto = this.explicitAutoLayout;
    this.explicitAutoLayout = nextExplicitAuto;
    if (old === normalized) {
      if (oldExplicitAuto !== nextExplicitAuto) this.requestUpdate('layout', old);
      return;
    }
    this._layout = normalized;
    this.requestUpdate('layout', old);
  }

  private effectiveLayout(): 'auto' | 'fixed' {
    return resolveEffectiveTableLayout(
      this._layout,
      this.explicitAutoLayout,
      this.columns,
      this.resizedColumnWidths,
      this.resize.resizeState !== undefined,
    );
  }

  private _stack: TableStackMode = 'never';
  /** Responsive card layout mode (`'never'`, `'auto'`, `'always'`). */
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
  /** Cell flow while stacked (`'lines'` or `'wrap'`). */
  @property({ attribute: 'stack-layout', reflect: true, converter: TABLE_STACK_LAYOUT })
  get stackLayout(): TableStackLayout {
    return this._stackLayout;
  }
  set stackLayout(next: TableStackLayout) {
    const normalized = TABLE_STACK_LAYOUT.normalizeReflected(this, 'stack-layout', next);
    const old = this._stackLayout;
    if (normalized === old) return;
    this._stackLayout = normalized;
    this.requestUpdate('stackLayout', old);
  }

  private _stackHeader: TableStackHeader = 'visible';
  /** Header strip visibility while stacked (`'visible'`, `'sortable'`, `'hidden'`). */
  @property({ attribute: 'stack-header', reflect: true, converter: TABLE_STACK_HEADER })
  get stackHeader(): TableStackHeader {
    return this._stackHeader;
  }
  set stackHeader(next: TableStackHeader) {
    const normalized = TABLE_STACK_HEADER.normalizeReflected(this, 'stack-header', next);
    const old = this._stackHeader;
    if (old === normalized) return;
    this._stackHeader = normalized;
    this.requestUpdate('stackHeader', old);
  }

  /** Omits the `<thead>` column header row entirely. */
  @property({ type: Boolean, attribute: 'without-header-row', reflect: true }) withoutHeaderRow = false;

  @state() private autoStacked = false;
  private get stacked(): boolean {
    return this._stack === 'always' || (this._stack === 'auto' && this.autoStacked);
  }

  /** Column key identifying the active sort. */
  @property({ attribute: 'sort-key' }) sortKey = '';

  private _sortDir: TableSortDirection = 'asc';
  /** Direction of the active sort (`'asc'` or `'desc'`). */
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

  /** `'active'` renders a glyph on the active column only; `'all'` adds a muted indicator to inactive sortable headers. */
  @property({ attribute: 'sort-indicators', converter: literalSetConverter<TableSortIndicators>(['active', 'all'], 'active') })
  sortIndicators: TableSortIndicators = 'active';

  private _sortMode: TableSortMode = 'client';
  /** `'client'` orders rows locally; `'server'` preserves caller ordering. */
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
  /** Default sort direction applied when activating a different column without its own `defaultSortDir`. */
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

  /** Canonical host accessible name; presence wins over `caption`. */
  @property({ attribute: 'aria-label' }) private hostAccessibleLabel: string | null = null;

  /** Optional visible or visually hidden `<caption>` naming the grid. Consumer-supplied text, not localized. */
  @property() caption = '';

  private _captionDisplay: LyraLabelDisplay = 'visible';
  /** Whether the `caption` renders on screen (`'visible'` or `'hidden'`).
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

  private readonly captionId = nextId('lr-table-caption');

  /** Stable row identity callback used for DOM reconciliation, selection, expansion, focus, and events. */
  @property({ attribute: false }) rowKey?: ((row: T) => K) | undefined;

  private _selectionMode: TableSelectionMode = 'none';
  /** Row selection mode (`'none'`, `'single'`, `'multiple'`). */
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

  /** Maximum number of selected keys in multiple mode (nonnegative integer; zero allows no selection). */
  @property({ attribute: 'max-selected', converter: blankNumberConverter(undefined) }) maxSelected?: number;

  private get multipleSelectionLimit(): number {
    return this.selectionMode === 'multiple' && typeof this.maxSelected === 'number' && Number.isFinite(this.maxSelected) && this.maxSelected >= 0
      ? finiteCount(this.maxSelected, this.maxRows, this.maxRows) : Infinity;
  }

  /** Enables pointer cursor, hover/focus styling, and `aria-keyshortcuts` when rows handle `lr-row-activate`. */
  @property({ type: Boolean, attribute: 'row-activation', reflect: true }) rowActivation = false;

  private _expansionMode: TableExpansionMode = 'none';
  /** Row expansion ownership (`'none'` controlled, `'single'`, or `'multiple'`). */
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
  /** Which container scrolls on overflow (`'self'`, `'page'`, `'auto'`). */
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
  private selectedKeysAssignment = 0;
  private selectedKeysLimit = 0;
  /** Selected row keys, bounded to `maxRows`. Accepts any iterable and reads back as a frozen detached array. */
  @property({ attribute: false })
  get selectedRowKeys(): readonly K[] {
    return this.asKeyList(storedKeyList(this._selectedKeys));
  }
  set selectedRowKeys(value: Iterable<K>) {
    const assignment = ++this.selectedKeysAssignment;
    const current = storedKeyList(this._selectedKeys);
    const limit = Math.min(this.maxRows, this.multipleSelectionLimit);
    if (value === current || (limit === this.selectedKeysLimit && this.assignedSources.matches('selectedRowKeys', value, current))) return;
    const next = keySet(value ?? [], this.maxRows);
    if (assignment !== this.selectedKeysAssignment) return;
    this.assignedSources.record('selectedRowKeys', value);
    this.selectedKeysLimit = limit;
    const previous = this._selectedKeys;
    this._selectedKeys = trimKeySetToLimit(next, this.multipleSelectionLimit);
    this.requestUpdate('selectedRowKeys', previous);
  }

  /** Creates new DOM for every row entering the page. By default such a row takes over the DOM of a row
   *  leaving it, which makes sorting, filtering and paging faster, unless the body contains custom
   *  elements or media, or the user interacted with the leaving row. */
  @property({ type: Boolean, attribute: 'without-row-reuse' }) withoutRowReuse = false;

  /** Also reuses row DOM that contains custom elements or media. Cell templates must then bind all of
   *  the state those elements show. No effect with `withoutRowReuse`. */
  @property({ type: Boolean, attribute: 'recycle-rows', reflect: true }) recycleRows = false;

  /** Shows the built-in row filter field. */
  @property({ type: Boolean, reflect: true }) filterable = false;
  /** Controlled row filter query. */
  @property() query = '';
  /** Controlled row filter text.
   * @deprecated Use `query`. */
  @property({ attribute: 'filter-text' }) filterText = '';
  /** Custom row-matching predicate used by the filter field. */
  @property({ attribute: false }) filter?: (row: T, text: string) => boolean;
  /** Optional filter label override (verbatim when supplied). */
  @property({ attribute: 'filter-label' }) filterLabel?: string;
  /** Optional filter placeholder override (verbatim when supplied). */
  @property({ attribute: 'filter-placeholder' }) filterPlaceholder?: string;
  /** Forwarded to the filter field and text cell editors. */
  @property({ converter: spellcheckConverter }) override spellcheck = true;
  /** Forwarded to the filter field and text cell editors. */
  @property() override autocapitalize = '';
  private readonly autocorrectHint = new AutocorrectHint(this, '');
  /** Native autocorrection of the filter field and text cell editors. Unset (`null`) by default,
   *  which leaves it to the browser and reads back as `true`.
   * @default true */
  @property()
  override get autocorrect(): boolean { return this.autocorrectHint.enabled; }
  override set autocorrect(next: boolean | 'on' | 'off' | null) { this.autocorrectHint.set(next); }
  /** @deprecated Use the boolean `autocorrect` property. The `autocorrect` attribute is unchanged.
   * @default '' */
  @property({ attribute: false })
  get autoCorrect(): string { return this.autocorrectHint.text; }
  set autoCorrect(next: string) {
    warnDeprecatedUsage(this, 'property', 'autoCorrect', 'autocorrect');
    this.autocorrectHint.set(next);
  }

  /** Indicates that the table is waiting for rows. */
  @property({ type: Boolean, reflect: true }) loading = false;
  /** Optional loading text override (verbatim when supplied). */
  @property({ attribute: 'loading-label' }) loadingLabel?: string;

  private _loadingAppearance: TableLoadingAppearance = 'spinner';
  /** How `loading` renders (`'spinner'`, `'skeleton'`, or `'refresh'`). */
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

  /** Placeholder row count under `loadingAppearance="skeleton"` (`0` derives a bounded default; capped at 20). */
  @property({ converter: blankNumberConverter(0), attribute: 'skeleton-rows' }) skeletonRows = 0;
  /** Groups consecutive rows by returned key. */
  @property({ attribute: false }) groupBy?: ((row: T) => string | number) | undefined;
  /** Renders custom content for a group header row. */
  @property({ attribute: false }) groupLabel?: (key: string | number, rows: readonly T[]) => unknown;
  /** Omits the header rows `groupBy` inserts before each group. */
  @property({ type: Boolean, attribute: 'without-group-headers' }) withoutGroupHeaders = false;
  /** Whether `groupBy` inserts header rows before each group.
   * @deprecated Use `without-group-headers` (`withoutGroupHeaders`), which has the opposite meaning. */
  @property({ attribute: 'group-headers', converter: trueDefaultBooleanConverter }) groupHeaders = true;
  /** Per-group subtotal rows (`true` reuses column `footer` callbacks; function returns column-keyed cells). */
  @property({ attribute: false }) groupFooter?: TableGroupFooter<T>;

  /** Maximum rows mounted per page (normalized into 1..500). */
  @property({ converter: blankNumberConverter(DEFAULT_PAGE_SIZE), attribute: 'page-size' }) pageSize = DEFAULT_PAGE_SIZE;

  private _pageSizeOptions: readonly number[] = Object.freeze([]);
  private pageSizeOptionsAssignment = 0;
  /** Opt-in page sizes offered by the nested `<lr-pagination>` page-size selector.
   * @default [] */
  @property({ attribute: false })
  get pageSizeOptions(): readonly number[] {
    return this._pageSizeOptions;
  }
  set pageSizeOptions(value: readonly number[]) {
    const assignment = ++this.pageSizeOptionsAssignment;
    const choices = pageSizeChoices(value, 0);
    if (assignment !== this.pageSizeOptionsAssignment) return;
    const previous = this._pageSizeOptions;
    const next = Object.freeze(choices.filter((size) => size <= MAX_PAGE_SIZE));
    if (next.length === previous.length && next.every((size, index) => size === previous[index])) return;
    this._pageSizeOptions = next;
    this.requestUpdate('pageSizeOptions', previous);
  }

  /** Current one-based page number. */
  @property({ converter: blankNumberConverter(1), reflect: true }) page = 1;
  /** Server-side total item count; `-1` derives it from filtered rows. */
  @property({ converter: blankNumberConverter(-1), attribute: 'total-items' }) totalItems = -1;

  private _paginationMode: 'client' | 'server' = 'client';
  /** Client mode slices rows locally; server mode renders one supplied page. */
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

  /** Enables indeterminate server pagination when only `hasNext` is known. */
  @property({ type: Boolean, attribute: 'unknown-total', reflect: true }) unknownTotal = false;
  /** Shows the nested pager's item-range summary. */
  @property({ type: Boolean, attribute: 'pagination-with-summary', reflect: true }) paginationWithSummary = false;
  /** Nested pager format (`'compact'` or `'standard'`). */
  @property({ attribute: 'pagination-format', converter: TABLE_PAGINATION_FORMAT })
  paginationFormat: LyraPaginationFormat = 'compact';
  /** Whether another page exists past the current one under `unknownTotal`. */
  @property({ type: Boolean, attribute: 'has-next', reflect: true, converter: trueDefaultBooleanConverter })
  hasNext = true;

  /** Renders a full-width detail panel beneath expanded rows. */
  @property({ attribute: false }) expandedContent?: (row: T) => unknown;
  /** Optional per-row expansion gate when `expandedContent` is set. */
  @property({ attribute: false }) canExpand?: (row: T) => boolean;
  /** Optional accessible name callback for a row's expand toggle. */
  @property({ attribute: false }) rowExpandLabel?: (row: T, expanded: boolean) => string;

  private _expandedKeys = new Set<string | number>();
  private expandedKeysAssignment = 0;
  private expandedKeysLimit = 0;
  /** Expanded row keys, bounded to `maxRows`. Accepts any iterable and reads back as a frozen detached array. */
  @property({ attribute: false })
  get expandedRowKeys(): readonly K[] {
    return this.asKeyList(storedKeyList(this._expandedKeys));
  }
  set expandedRowKeys(value: Iterable<K>) {
    const assignment = ++this.expandedKeysAssignment;
    const current = storedKeyList(this._expandedKeys);
    const limit = this.maxRows;
    if (value === current || (limit === this.expandedKeysLimit && this.assignedSources.matches('expandedRowKeys', value, current))) return;
    const next = keySet(value ?? [], limit);
    if (assignment !== this.expandedKeysAssignment) return;
    this.assignedSources.record('expandedRowKeys', value);
    this.expandedKeysLimit = limit;
    const previous = this._expandedKeys;
    this._expandedKeys = next;
    this.requestUpdate('expandedRowKeys', previous);
  }

  private asKeyList(keys: readonly (string | number)[]): readonly K[] {
    return keys as unknown as readonly K[];
  }

  /** Overrides the auto-derived shared heat-tint domain across all `heatValue` columns. */
  @property({ attribute: false }) heatTintScale?: { min?: number; max?: number };
  /** Renders a trailing row-total cell on each body row. */
  @property({ attribute: false }) rowTotal?: (row: T) => unknown;
  /** Returns allowed extra `data-*`/`aria-*` attributes for each rendered body row. */
  @property({ attribute: false }) rowAttributes?: (row: T, index: number) => TableRowAttributes | undefined;
  /** Renders the bottom-right footer cell when both `rowTotal` and at least one column `footer` are set. */
  @property({ attribute: false }) grandTotal?: (rows: readonly T[]) => unknown;

  /** Shows the "load more" continuation button. */
  @property({ type: Boolean, attribute: 'has-more', reflect: true }) hasMore = false;
  /** Focus destination when `hasMore` hides `[part='more-button']` while it holds focus. */
  @property({ attribute: false }) moreFocusTarget?: TableMoreFocusTarget<T, K>;
  /** Controlled busy state for `[part='more-button']` while loading additional rows. */
  @property({ type: Boolean, attribute: 'loading-more', reflect: true }) loadingMore = false;
  /** Optional busy copy override for `[part='more-button']` (verbatim when supplied). */
  @property({ attribute: 'loading-more-label' }) loadingMoreLabel?: string | undefined;
  /** Optional label override for `[part='more-button']` (verbatim when supplied). */
  @property({ attribute: 'more-label' }) moreLabel?: string;

  /** Displays the failed-load state inside `<tbody>` while keeping header, filter, and pagination mounted. */
  @property({ type: Boolean, reflect: true }) error = false;
  /** Optional failed-load heading override (verbatim when supplied). */
  @property({ attribute: 'error-heading' }) errorHeading?: string;
  /** Optional failed-load description (rendered verbatim). */
  @property({ attribute: 'error-description' }) errorDescription = '';
  /** Announces a failed-load state already set at first mount through the shared assertive sink. */
  @property({ type: Boolean, reflect: true }) announce = false;
  /** Empty-state heading override (verbatim when supplied). */
  @property({ attribute: 'empty-heading' }) emptyHeading?: string;
  /** Empty-state supporting description. */
  @property({ attribute: 'empty-description' }) emptyDescription = '';

  private _emptySize?: LyraSize;
  /** Size of the built-in `[part='empty']` state on the shared size ladder. */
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

  /** Heading override for the built-in no-columns state (verbatim when supplied). */
  @property({ attribute: 'empty-columns-heading' }) emptyColumnsHeading?: string;
  /** Supporting description for the built-in no-columns state. */
  @property({ attribute: 'empty-columns-description' }) emptyColumnsDescription = '';
  /** Tooltip override for revealing lower-priority columns. */
  @property({ attribute: 'reveal-columns-label' }) revealColumnsLabel?: string;
  /** Tooltip override for hiding revealed lower-priority columns. */
  @property({ attribute: 'columns-hide-label' }) columnsHideLabel?: string;

  /** Read-only reflected indicator that at least one `priority` column is currently hidden. */
  @property({ type: Boolean, attribute: 'has-hidden-priority-columns', reflect: true })
  hasHiddenPriorityColumns = false;

  @state() private priorityToggleAvailable = false;

  /** Read-only indicator that the reveal/hide priority-columns control is currently offered. */
  get priorityColumnsToggleAvailable(): boolean {
    return this.priorityToggleAvailable;
  }

  /** Forces `priority`-hidden columns visible, overriding measured-overflow hide rules.
   * @default false */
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

  /** Persists `priorityColumnsVisible` in `localStorage` under `lr-table:${storageKey}`. */
  @property({ attribute: 'storage-key' }) storageKey?: string;

  @state() private editingCell: { rowKey: string; columnKey: string } | null = null;

  private readonly rowDomReusable = (): boolean =>
    !this.withoutRowReuse && (this.recycleRows || !hasStatefulContent(this.renderRoot));

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    for (const type of ROW_INTERACTIONS) this.renderRoot.addEventListener(type, this.#rowSlots, { capture: true });
    if (!this.hasAttribute('aria-label') && !this.caption) {
      devWarnOnce(
        MISSING_ACCESSIBLE_NAME_WARNING,
        '<lr-table> has no accessible name: set a host `aria-label` or ' +
          '`caption` so assistive technology can identify the grid.'
      );
    }
  }

  /** @internal */
  protected get observedBase(): Element | undefined { return this.#geometry.observedBase; }
  /** @internal */
  protected get observedHeaders(): Set<Element> { return this.#geometry.observedHeaders; }

  override connectedCallback(): void {
    super.connectedCallback();
    this.#geometry.connectObserver(() => this.scheduleLayoutSync());
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.resize.cancel();
    this.#geometry.disconnectObserver();
    this.#lifecycle.cancelLayoutFrame();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.#lifecycle.adopted();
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

  private get normalizedPageSize(): number {
    return finiteInteger(this.pageSize, DEFAULT_PAGE_SIZE, 1, MAX_PAGE_SIZE);
  }

  private get effectiveSkeletonRows(): number {
    const explicit = finiteCount(this.skeletonRows, 0, MAX_SKELETON_ROWS);
    if (explicit > 0) return explicit;
    const pageSize = this.normalizedPageSize;
    return pageSize === DEFAULT_PAGE_SIZE ? DEFAULT_SKELETON_ROWS : Math.min(pageSize, MAX_SKELETON_ROWS);
  }

  private get matchingTotalItems(): number {
    const totalItems = finiteInteger(this.totalItems, -1);
    return totalItems >= 0 ? totalItems : this.view.matchingEntries().length;
  }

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

  /** Filtered and (in client mode) sorted rows, ignoring pagination, returned as a frozen projection. */
  get viewRows(): readonly T[] {
    return this.view.publicRows(this.view.matchingEntries());
  }

  /** `viewRows` sliced to the currently rendered page, returned as a frozen projection. */
  get pageRows(): readonly T[] {
    return this.view.publicRows(this.view.renderedEntries());
  }

  /** Whether any mounted inline cell editor currently reports invalid state. */
  get hasInvalidEditors(): boolean {
    return this.#editing.hasInvalidEditors;
  }

  /** Returns `true` when every mounted inline cell editor is valid, or `false` if any is invalid. */
  checkEditorValidity(): boolean {
    return this.#editing.checkEditorValidity();
  }

  /** Resyncs every mounted inline cell editor (such as dirty `editTrigger="always"` fields) to its model value. */
  resetEditors(): void {
    this.#editing.resetEditors();
  }

  /** Resyncs one mounted inline cell editor back to its current model value. */
  resetCellEditor(rowKey: K, columnKey: string): void {
    this.#editing.resetCellEditor(encodeKey(rowKey), columnKey);
  }

  private get pageSizeSelectorNeeded(): boolean {
    const smallest = this.pageSizeOptions[0];
    return smallest !== undefined && Math.min(smallest, this.normalizedPageSize) < this.matchingTotalItems;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.#lifecycle.reconcileWillUpdate(changed);
  }

  protected override async getUpdateComplete(): Promise<boolean> {
    let result = await awaitLazyChildren(this, super.getUpdateComplete());
    while (this.#lifecycle.hasPendingFeatureLoads) {
      await this.#lifecycle.awaitFeatureStyles();
      result = await awaitLazyChildren(this, super.getUpdateComplete());
    }
    return result;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.#lifecycle.runUpdatedEffects(changed);
  }

  /** Returns the rendered `<tr>` for `rowKey`, or `null` when that row is not currently rendered.
   *  The element never shows another row: once asked for, its DOM is not reused. */
  rowElement(rowKey: K): HTMLElement | null {
    const token = encodeKey(rowKey);
    const row = this.#navigation.rowElementForToken(token);
    if (row) this.#rowSlots.keep(token);
    return row;
  }

  /** Returns the rendered body cell at `(rowKey, columnKey)`, or `null` when not rendered. */
  cellElement(rowKey: K, columnKey: string): HTMLElement | null {
    return this.rowElement(rowKey) && this.#navigation.cellElementForToken(encodeKey(rowKey), columnKey);
  }

  /** Opens a `'double-click'` cell editor or focuses an `'always'` cell editor at `(rowKey, columnKey)`. */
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

  /** Returns the rendered `[part='expanded-cell']` for `rowKey`, or `null` when not expanded/rendered. */
  expandedContentElement(rowKey: K): HTMLElement | null {
    const token = encodeKey(rowKey);
    this.rowElement(rowKey);
    const panel = [
      ...this.renderRoot.querySelectorAll<HTMLElement>('tbody tr[data-expanded-row-key]'),
    ].find((el) => el.dataset['expandedRowKey'] === token);
    return (panel?.querySelector('[part="expanded-cell"]') as HTMLElement | null) ?? null;
  }

  private get retainsRowsDuringLoad(): boolean {
    return this.loading && this.loadingAppearance === 'refresh' && this.columns.length > 0 && this.view.renderedEntries().length > 0;
  }

  override render(): TemplateResult {
    return renderTableHost(this, {
      view: this.view,
      rowSlots: this.#rowSlots,
      navigation: this.#navigation,
      editing: this.#editing,
      resize: this.resize,
      actions: this.#actions,
      captionId: this.captionId,
      hostAccessibleLabel: this.hostAccessibleLabel,
      selectedKeys: this._selectedKeys,
      expandedKeys: this._expandedKeys,
      editingCell: this.editingCell,
      stacked: this.stacked,
      effectiveLayout: this.effectiveLayout(),
      effectiveSkeletonRows: this.effectiveSkeletonRows,
      retainsRowsDuringLoad: this.retainsRowsDuringLoad,
      rowDomReusable: this.rowDomReusable,
      priorityToggleAvailable: this.priorityToggleAvailable,
      pageCount: this.pageCount,
      serverUnknownTotal: this.serverUnknownTotal,
      pageSizeSelectorNeeded: this.pageSizeSelectorNeeded,
      normalizedPageSize: this.normalizedPageSize,
      matchingTotalItems: this.matchingTotalItems,
      localizedOverride: (key, override) => this.localizedOverride(key, override),
      emit: this.emit.bind(this),
      localize: this.localize.bind(this),
      effectiveLocale: this.effectiveLocale,
      formatLocaleNumber: (value) => this.formatLocaleNumber(value),
      loadingText: () => this.loadingText(),
      loadingMoreText: () => this.loadingMoreText(),
      renderFilterBar: this.#lifecycle.filterModule?.renderTableFilterBar,
      controlsReady: this.#lifecycle.hasControlsStyles,
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-table': LyraTable;
  }
}
