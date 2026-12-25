import { html, nothing, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { live } from 'lit/directives/live.js';
import { styleMap } from '../../../internal/style-map.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { chevronIcon, closeIcon, sortIcon } from '../../../internal/icons.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import type { LyraPaginationFormat } from '../pagination/pagination.class.js';
import { rowAttributes as applyRowAttributes } from './table-row-attributes.js';
import {
  stickyDirection, columnWrap, sanitizeCellStyle, normalizedEditTrigger,
  type TableColumn, type TableGroupFooter, type TableRowAttributes, type TableRowEntry,
  type TableSelectionMode, type TableSortDirection, type TableSortIndicators,
  type TableStackHeader, type TableStackLayout, type TableStackMode
} from './table-support.js';
import { sameGroupKey, type TableView } from './table-view.js';
import { readCellStyle, callbackLabel, renderBarCell, renderCellContent } from './table-cells.js';
import { collectRenderedGroupRows, readTableRowAttributeMap } from './table-collection.js';

/** One shared declaration map for every cell with no style of its own. */
const EMPTY_CELL_STYLE: Readonly<Record<string, string>> = Object.freeze({});

export interface TableRenderHost<T> {
  readonly columns: readonly TableColumn<T>[];
  readonly strings: LyraLocaleStrings;
  readonly rowKey?: ((row: T) => string | number) | undefined;
  readonly caption: string;
  readonly withoutHeaderRow: boolean;
  readonly sortKey: string;
  readonly sortDir: TableSortDirection;
  readonly sortIndicators: TableSortIndicators;
  readonly selectionMode: TableSelectionMode;
  readonly rowActivation: boolean;
  readonly stackLayout: TableStackLayout;
  readonly error: boolean;
  readonly groupBy?: ((row: T) => string | number) | undefined;
  readonly withoutGroupHeaders: boolean;
  readonly groupLabel?: (key: string | number, rows: readonly T[]) => unknown;
  readonly groupFooter?: TableGroupFooter<T>;
  readonly canExpand?: (row: T) => boolean;
  readonly rowExpandLabel?: (row: T, expanded: boolean) => string;
  readonly expandedContent?: (row: T) => unknown;
  readonly rowTotal?: (row: T) => unknown;
  readonly grandTotal?: (rows: readonly T[]) => unknown;
  readonly rowAttributes?: (row: T, index: number) => TableRowAttributes | undefined;
}

export interface TableRenderState<T> {
  readonly view: TableView<T>;
  readonly locale: string;
  readonly localize: (key: string, fallback?: string, values?: Record<string, string | number>) => string;
  readonly captionId: string;
  readonly gridAriaLabel: string | typeof nothing;
  readonly selectedKeys: ReadonlySet<string | number>;
  readonly expandedKeys: ReadonlySet<string | number>;
  readonly stacked: boolean;
  readonly effectiveLayout: 'auto' | 'fixed';
  readonly hasColumnWidths: boolean;
  readonly skeletonLoading: boolean;
  readonly effectiveSkeletonRows: number;
  readonly refreshing: boolean;
  readonly focusedCol: string | null;
  readonly focusedRow: string | null;
  readonly editingCell: { rowKey: string; columnKey: string } | null;
  readonly renderedEntries: readonly TableRowEntry<T>[];
  /** DOM identity per row key when leaving rows hand over their DOM; the row key itself otherwise. */
  readonly rowSlots: ReadonlyMap<string | number, number> | undefined;
  readonly blockRefreshingRowEvent: EventListenerObject;
  readonly onTableClick: (e: MouseEvent) => void;
  readonly onTableKeyDown: (e: KeyboardEvent) => void;
  readonly onTableDoubleClick: (e: MouseEvent) => void;
  readonly onTableFocusIn: (e: FocusEvent) => void;
  readonly onExpandToggleClick: (e: Event) => void;
  readonly renderedColumnWidth: (col: TableColumn<T>) => string | undefined;
  readonly renderEditSizer: (col: TableColumn<T>) => unknown;
  readonly renderResizeHandle: (col: TableColumn<T>) => unknown;
  readonly renderEditor: (
    row: T, col: TableColumn<T>, rowKey: string, alwaysOn: boolean, errorId: string, rowName?: string
  ) => TemplateResult;
  readonly renderErrorRow: (colspan: number) => TemplateResult;
}

interface TableGridDerived<T> {
  readonly hasExpand: boolean;
  readonly hasRowTotal: boolean;
  readonly spanningColspan: number;
  readonly heatDomain: [number, number] | null;
  readonly barMaxima: ReadonlyMap<string, number> | null;
  readonly renderedGroupKeys: readonly (string | number)[];
  readonly renderedGroupRows: ReadonlyMap<string | number, T[]>;
  readonly groupFooters?: ReadonlyMap<string | number, { cells: unknown[]; total: unknown }>;
}

export function renderTableSpinner(loadingText: string, strings: LyraLocaleStrings): TemplateResult {
  return html`<div part="base" aria-busy="true"><div part="loading" aria-hidden="true"><lr-spinner
        .strings=${strings} label-placement="after" aria-label=${loadingText}>${loadingText}</lr-spinner></div></div>`;
}

export function renderTableEmptyState(
  compact: boolean,
  heading: string,
  description: string,
  slotted: boolean,
): TemplateResult {
  const empty = html`<lr-empty
    part="empty"
    exportparts="base:empty-base, icon:empty-icon, heading:empty-heading, description:empty-description, actions:empty-actions"
    size=${compact ? 's' : nothing}
    heading=${heading}
    description=${description}
  ></lr-empty>`;
  return slotted ? html`<slot name="empty">${empty}</slot>` : empty;
}

/** Announce loading once through the table sink. Each skeleton defaults to announcing, so disable it
 *  with a property binding. */
function renderSkeletonPlaceholder(strings: LyraLocaleStrings): TemplateResult {
  return html`<lr-skeleton part="skeleton" shape="rect" effect="sheen" .announce=${false} .strings=${strings}></lr-skeleton>`;
}

/** Match real column attributes and parts to preserve widths, sticky offsets and priority hiding.
 *  Omit row keys and tabindex to exclude placeholders from activation and roving focus. */
function renderTableSkeletonRows<T>(
  columns: readonly TableColumn<T>[],
  rowCount: number,
  hasExpand: boolean,
  hasRowTotal: boolean,
  strings: LyraLocaleStrings,
): TemplateResult[] {
  return Array.from(
    { length: rowCount },
    () => html`<tr part="row" role="row" data-skeleton-row
      >${hasExpand ? html`<td part="expand-toggle-cell" role="gridcell"></td>` : nothing}${columns.map(
        (col) => html`<td
          part="cell"
          role="gridcell"
          data-col-key=${col.key}
          data-align=${col.align ?? 'start'}
          data-priority=${col.priority ?? nothing}
          data-sticky=${stickyDirection(col.sticky) ?? nothing}
        >${renderSkeletonPlaceholder(strings)}</td>`
      )}${hasRowTotal ? html`<td part="row-total-cell" role="gridcell">${renderSkeletonPlaceholder(strings)}</td>` : nothing}</tr>`
  );
}

function renderGroupFooter<T>(
  columns: readonly TableColumn<T>[],
  footer: { cells: unknown[]; total: unknown } | undefined,
  hasExpand: boolean,
  hasRowTotal: boolean,
  roleDescription: () => string,
): TemplateResult | typeof nothing {
  if (!footer) return nothing;
  return html`<tr part="group-footer" role="row" aria-roledescription=${roleDescription()}
    >${hasExpand ? html`<td part="group-footer-cell" role="gridcell" aria-hidden="true"></td>` : nothing}${columns.map(
      (col, index) => html`<td part="group-footer-cell" role="gridcell" data-col-key=${col.key} data-priority=${col.priority ?? nothing} data-align=${col.align ?? 'start'} data-sticky=${stickyDirection(col.sticky) ?? nothing} data-wrap=${columnWrap(col.wrap) ?? nothing}>${footer.cells[index] ?? ''}</td>`
    )}${hasRowTotal ? html`<td part="group-footer-cell" role="gridcell" data-align="end">${footer.total ?? ''}</td>` : nothing}</tr>`;
}

function renderTableBodyRows<T>(host: TableRenderHost<T>, state: TableRenderState<T>, derived: TableGridDerived<T>) {
  // Hoist the locale number formatter and invariant per-column metadata once outside repeat() so
  // large pages avoid repeating regex/attribute validation on every cell.
  const hasRowKey = Boolean(host.rowKey);
  const rowNumberFormat = !hasRowKey ? getNumberFormat(state.locale) : undefined;
  const multipleRows = state.renderedEntries.length > 1;
  const hasHeat = derived.heatDomain !== null;
  const hasBar = derived.barMaxima !== null;
  const columnMeta = host.columns.map((col) => {
    const trigger = normalizedEditTrigger(col.editTrigger);
    const truncateBase = Boolean(col.truncate);
    return {
      col,
      alwaysOn: trigger === 'always',
      doubleClickEditable: trigger === 'double-click',
      truncateBase,
      truncateLimit: truncateBase ? sanitizeCssLength(col.maxWidth ?? col.width, 'height') : undefined,
      hasCellStyle: typeof col.cellStyle === 'function',
      hasCellTitle: typeof col.cellTitle === 'function',
      sticky: stickyDirection(col.sticky) ?? nothing,
      wrap: columnWrap(col.wrap) ?? nothing,
      align: col.align ?? 'start',
      priority: col.priority ?? nothing,
      stackFull: state.stacked && host.stackLayout === 'wrap' && col.stackSpan === 'full',
      stackLabel: state.stacked && col.stackLabel !== false,
    };
  });
  let cachedGroupFooterRoleDescription: string | undefined;
  const groupFooterRoleDescription = (): string =>
    (cachedGroupFooterRoleDescription ??= state.localize('tableRowTotal'));

  return repeat(
    state.renderedEntries,
    (entry) => state.rowSlots?.get(entry.key) ?? entry.key,
    (entry, entryIndex) => {
      const { row, key, token } = entry;
      let cachedRowName: string | undefined;
      const getRowName = (): string =>
        (cachedRowName ??= hasRowKey ? String(key) : rowNumberFormat!.format(entryIndex + 1));
      const selected = state.selectedKeys.has(key);
      const canExpandRow = derived.hasExpand && (host.canExpand ? host.canExpand(row) : true);
      const rowExpanded = canExpandRow && state.expandedKeys.has(key);
      const groupKey = derived.renderedGroupKeys[entryIndex];
      const previousGroupKey = entryIndex > 0 ? derived.renderedGroupKeys[entryIndex - 1] : undefined;
      const isNewGroup =
        host.groupBy !== undefined && !host.withoutGroupHeaders &&
        (entryIndex === 0 || !sameGroupKey(groupKey, previousGroupKey));
      return [
        isNewGroup
          ? html`<tr part="group-row" role="row"
              ><td part="group-cell" role="gridcell" colspan=${derived.spanningColspan}>${host.groupLabel
                  ? host.groupLabel(groupKey!, derived.renderedGroupRows.get(groupKey!) ?? [])
                  : String(groupKey)}</td></tr
            >`
          : nothing,
        html`<tr
          part="row"
          role="row"
          data-row-key=${token}
          ?data-stripe=${entryIndex % 2 === 0}
          aria-selected=${host.selectionMode === 'none' ? nothing : selected ? 'true' : 'false'}
          aria-keyshortcuts=${host.rowActivation ? 'Enter Space' : nothing}
          tabindex=${live(token === state.focusedRow ? '0' : '-1')}
          ${applyRowAttributes(readTableRowAttributeMap(host.rowAttributes, row, entryIndex))}
        >${derived.hasExpand
            ? html`<td part="expand-toggle-cell" role="gridcell">${canExpandRow
                  ? html`<button
                      type="button"
                      part="row-expand-toggle"
                      aria-expanded=${String(rowExpanded)}
                      aria-label=${callbackLabel(() => host.rowExpandLabel?.(row, rowExpanded)) ??
                      state.localize('dataGridToggleRow', undefined, { row: getRowName() })}
                      @click=${state.onExpandToggleClick}
                    ><span part="row-expand-icon" aria-hidden="true">${chevronIcon()}</span></button>`
                  : nothing}</td>`
            : nothing}${columnMeta.map((meta, columnIndex) => {
            const { col, alwaysOn, doubleClickEditable } = meta;
            const heatShare = hasHeat ? state.view.heatShare(col, row, derived.heatDomain) : null;
            const cellStyle = meta.hasCellStyle ? sanitizeCellStyle(readCellStyle(col, row)) : undefined;
            const editing =
              alwaysOn ||
              (doubleClickEditable &&
                state.editingCell?.rowKey === token &&
                state.editingCell.columnKey === col.key);
            const truncate = meta.truncateBase && !editing;
            const truncateLimit = truncate ? meta.truncateLimit : undefined;
            let resolvedStyle: Readonly<Record<string, string>> = EMPTY_CELL_STYLE;
            if (cellStyle !== undefined || heatShare !== null || truncateLimit !== undefined) {
              const merged: Record<string, string> = cellStyle ? { ...cellStyle } : {};
              if (heatShare !== null) merged['--lr-table-heat-t'] = heatShare;
              if (truncateLimit !== undefined && !('max-inline-size' in merged)) {
                merged['max-inline-size'] = truncateLimit;
              }
              resolvedStyle = merged;
            }
            const cellTitle = editing || !meta.hasCellTitle ? undefined : col.cellTitle!(row);
            // Bind flush because cellStyle may preserve whitespace.
            const label = meta.stackLabel ? html`<span part="cell-label" aria-hidden="true">${col.label}</span>` : nothing;
            const rawBody = editing
              ? state.renderEditor(row, col, token, alwaysOn, `cell-error-${entryIndex}-${columnIndex}`, multipleRows ? getRowName() : undefined)
              : renderCellContent(col, row);
            const body = editing || !hasBar ? rawBody : renderBarCell(rawBody, state.view.barShare(col, row, derived.barMaxima));
            if (col.rowHeader === true) {
              return html`<th
              part="cell"
              role="rowheader"
              scope="row"
              data-row-header
              data-col-key=${col.key}
              ?data-stack-full=${meta.stackFull}
              data-align=${meta.align}
              data-priority=${meta.priority}
              data-sticky=${meta.sticky}
              data-wrap=${meta.wrap}
              ?data-truncate=${truncate}
              ?data-heat=${heatShare !== null}
              ?data-editable=${doubleClickEditable}
              tabindex=${doubleClickEditable ? '-1' : nothing}
              title=${cellTitle || nothing}
              style=${styleMap(resolvedStyle)}
              >${label}${body}</th
            >`;
            }
            return html`<td
              part="cell"
              role="gridcell"
              data-col-key=${col.key}
              ?data-stack-full=${meta.stackFull}
              data-align=${meta.align}
              data-priority=${meta.priority}
              data-sticky=${meta.sticky}
              data-wrap=${meta.wrap}
              ?data-truncate=${truncate}
              ?data-heat=${heatShare !== null}
              ?data-editable=${doubleClickEditable}
              tabindex=${doubleClickEditable ? '-1' : nothing}
              title=${cellTitle || nothing}
              style=${styleMap(resolvedStyle)}
              >${label}${body}</td
            >`;
          })}${derived.hasRowTotal ? html`<td part="row-total-cell" role="gridcell">${host.rowTotal?.(row)}</td>` : nothing}</tr
        >`,
        rowExpanded
          ? html`<tr part="expanded-row" role="row" data-expanded-row-key=${token}
              ><td part="expanded-cell" role="gridcell" colspan=${derived.spanningColspan}>${host.expandedContent?.(row)}</td></tr
            >`
          : nothing,
        renderGroupFooter(host.columns, derived.groupFooters?.get(key), derived.hasExpand, derived.hasRowTotal, groupFooterRoleDescription),
      ];
    }
  );
}

export function renderTableGrid<T>(host: TableRenderHost<T>, state: TableRenderState<T>): TemplateResult {
  const autoLayout = state.effectiveLayout === 'auto';
  const hasExpand = Boolean(host.expandedContent);
  const hasRowTotal = Boolean(host.rowTotal);
  const spanningColspan = host.columns.length + (hasExpand ? 1 : 0) + (hasRowTotal ? 1 : 0);
  const hasHeatTint = host.columns.some((col) => col.heatValue !== undefined);
  const heatDomain = state.view.computeHeatDomain(hasHeatTint);
  const barMaxima = state.view.barMaxima();
  const renderedGroupKeys = host.groupBy ? state.renderedEntries.map((entry) => host.groupBy!(entry.row)) : [];
  const groupFooters =
    host.groupBy && host.groupFooter
      ? state.view.groupFooterValues(state.view.matchingEntries(), host.groupBy, host.groupFooter, host.columns,
          host.grandTotal, hasRowTotal, state.locale)
      : undefined;
  const renderedGroupRows = host.groupLabel && !host.withoutGroupHeaders
    ? collectRenderedGroupRows(state.renderedEntries, renderedGroupKeys)
    : new Map<string | number, T[]>();
  const derived: TableGridDerived<T> = {
    hasExpand,
    hasRowTotal,
    spanningColspan,
    heatDomain,
    barMaxima,
    renderedGroupKeys,
    renderedGroupRows,
    groupFooters,
  };
  return html`<table
    part="table"
    role="grid"
    aria-label=${state.gridAriaLabel}
    aria-labelledby=${state.gridAriaLabel === nothing && host.caption
      ? state.captionId
      : nothing}
    tabindex=${state.refreshing ? '-1' : nothing}
    aria-busy=${state.refreshing ? 'true' : 'false'}
    aria-multiselectable=${String(host.selectionMode === 'multiple')}
    ?data-has-column-widths=${state.hasColumnWidths}
    data-layout=${state.effectiveLayout}
    @click=${state.onTableClick}
    @keydown=${state.onTableKeyDown}
    @dblclick=${state.onTableDoubleClick}
    @focusin=${state.onTableFocusIn}
  >${host.caption ? html`<caption part="caption" id=${state.captionId}>${host.caption}</caption>` : nothing}<colgroup
      >${hasExpand ? html`<col style=${styleMap({ 'inline-size': 'var(--lr-icon-button-size)' })} />` : nothing}${host.columns.map(
        (col) =>
          html`<col
            data-col-key=${col.key}
            data-priority=${col.priority ?? nothing}
            style=${styleMap({
              'inline-size': state.renderedColumnWidth(col),
              'min-inline-size': sanitizeCssLength(col.minWidth, 'height'),
              'max-inline-size': sanitizeCssLength(col.maxWidth, 'height'),
            })}
          />`
      )}${hasRowTotal ? html`<col />` : nothing}</colgroup
    >${host.withoutHeaderRow ? nothing : html`<thead part="head"
      ><tr role="row"
        >${hasExpand ? html`<th part="header-cell" role="columnheader" data-row-expand-toggle scope="col"><span class="sr-only">${state.localize('details')}</span></th>` : nothing}${host.columns.map((col) => {
          const active = Boolean(col.sortable) && host.sortKey === col.key;
          const ariaSort = active ? (host.sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
          const headerAriaLabel = normalizeLabel(col.ariaLabel) ?? (normalizeLabel(col.label) ? undefined : col.key);
          const autoWidth = autoLayout ? state.renderedColumnWidth(col) : undefined;
          const autoMinWidth = autoLayout ? sanitizeCssLength(col.minWidth, 'height') : undefined;
          const autoMaxWidth = autoLayout ? sanitizeCssLength(col.maxWidth, 'height') : undefined;
          const headerStyle =
            autoWidth !== undefined || autoMinWidth !== undefined || autoMaxWidth !== undefined
              ? {
                  'inline-size': autoWidth,
                  'min-inline-size': autoMinWidth,
                  'max-inline-size': autoMaxWidth,
                }
              : EMPTY_CELL_STYLE;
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
            tabindex=${live(col.key === state.focusedCol ? '0' : '-1')}
            style=${styleMap(headerStyle)}
          >${typeof col.headerCell === 'function' ? col.headerCell(col) : col.label}${active || (col.sortable && host.sortIndicators === 'all')
              ? html` <span part=${active ? 'sort-icon sort-icon-active' : 'sort-icon sort-icon-inactive'}
                  data-dir=${active ? host.sortDir : nothing} aria-hidden="true">${active ? chevronIcon() : sortIcon()}</span>`
              : nothing}${autoLayout ? state.renderEditSizer(col) : nothing}${state.renderResizeHandle(col)}</th>`;
        })}${hasRowTotal ? html`<th part="header-cell" role="columnheader" data-row-total scope="col" aria-label=${state.localize('tableRowTotal')}></th>` : nothing}</tr
    ></thead>`}<tbody ?inert=${state.refreshing}
      @click=${state.refreshing ? state.blockRefreshingRowEvent : nothing}
      @dblclick=${state.refreshing ? state.blockRefreshingRowEvent : nothing}
      @keydown=${state.refreshing ? state.blockRefreshingRowEvent : nothing}
      @change=${state.refreshing ? state.blockRefreshingRowEvent : nothing}
      >${state.skeletonLoading
        ? renderTableSkeletonRows(host.columns, state.effectiveSkeletonRows, hasExpand, hasRowTotal, host.strings)
        : host.error && !state.refreshing
        ? state.renderErrorRow(spanningColspan)
        : renderTableBodyRows(host, state, derived)}</tbody
    >${host.columns.some((c) => c.footer)
      ? html`<tfoot part="foot"
          ><tr part="footer-row" role="row"
            >${hasExpand ? html`<td part="footer-cell" role="gridcell" aria-hidden="true"></td>` : nothing}${host.columns.map(
              (col) => html`<td part="footer-cell" role="gridcell" data-col-key=${col.key} data-priority=${col.priority ?? nothing} data-align=${col.align ?? 'start'} data-sticky=${stickyDirection(col.sticky) ?? nothing} data-wrap=${columnWrap(col.wrap) ?? nothing}>${state.view.aggregate(col.footer, col, col) ?? ''}</td>`
            )}${hasRowTotal
              ? html`<td part="footer-cell" role="gridcell" data-align="end">${state.view.aggregate(host.grandTotal) ?? ''}</td>`
              : nothing}</tr
        ></tfoot>`
      : nothing}</table
  >`;
}

interface TableFilterBarOptions {
  readonly filterLabel: string;
  readonly filterPlaceholder: string;
  readonly filterText: string;
  readonly spellcheck: boolean;
  readonly autocapitalize: string;
  readonly autoCorrect: string;
  readonly clearLabel: () => string;
  readonly onFilterInput: (e: Event) => void;
  readonly onClearFilter: () => void;
  readonly stopOwnedEvent: (e: Event) => void;
  readonly relayEditorFocusEvent: (e: FocusEvent) => void;
}

function renderTableFilterBar(options: TableFilterBarOptions): TemplateResult {
  return html`<label part="filter-label">${options.filterLabel}<input
      part="filter"
      type="search"
      dir=${options.filterText ? 'auto' : nothing}
      .value=${live(options.filterText ?? '')}
      placeholder=${options.filterPlaceholder}
      aria-label=${options.filterLabel}
      spellcheck=${options.spellcheck}
      autocapitalize=${options.autocapitalize || nothing}
      autocorrect=${options.autoCorrect || nothing}
      @input=${options.onFilterInput}
      @change=${options.stopOwnedEvent}
      @focus=${options.relayEditorFocusEvent}
      @blur=${options.relayEditorFocusEvent}
    />${options.filterText
      ? html`<button
          part="filter-clear"
          type="button"
          aria-label=${options.clearLabel()}
          @click=${options.onClearFilter}
        ><span aria-hidden="true" inert>${closeIcon()}</span></button>`
      : nothing}</label>`;
}

interface TablePaginationOptions {
  readonly format: LyraPaginationFormat;
  readonly withSummary: boolean;
  readonly page: number;
  readonly pageSize: number;
  readonly pageSizeOptions: readonly number[];
  readonly total: number;
  readonly hasNext: boolean;
  readonly strings: LyraLocaleStrings;
  readonly onPaginationRequest: (e: CustomEvent<{ page: number }>) => void;
  readonly stopOwnedEvent: (e: Event) => void;
  readonly onPaginationChange: (e: Event) => void;
  readonly onPageSizeRequest: (e: CustomEvent<{ page: number; pageSize: number }>) => void;
  readonly onPageSizeChange: (e: CustomEvent<{ page: number; pageSize: number }>) => void;
}

function renderTablePagination(options: TablePaginationOptions): TemplateResult {
  return html`<lr-pagination
    part="pagination"
    exportparts="summary:pagination-summary, controls:pagination-controls, pages:pagination-pages, page:pagination-page, page-current:pagination-page-current, page-field:pagination-page-field, page-input:pagination-page-input, page-count:pagination-page-count, button:pagination-button, page-size:pagination-page-size"
    .format=${options.format}
    .withSummary=${options.withSummary}
    .page=${options.page}
    .pageSize=${options.pageSize}
    .pageSizeOptions=${options.pageSizeOptions}
    .total=${options.total}
    .hasNext=${options.hasNext}
    .strings=${options.strings}
    @lr-before-page-change=${options.onPaginationRequest}
    @lr-activate=${options.stopOwnedEvent}
    @lr-page-change=${options.onPaginationChange}
    @lr-before-page-size-change=${options.onPageSizeRequest}
    @lr-page-size-change=${options.onPageSizeChange}
  ></lr-pagination>`;
}

export interface TableShellHost {
  readonly stack: TableStackMode;
  readonly priorityColumnsVisible: boolean;
  readonly stackHeader: TableStackHeader;
  readonly filterable: boolean;
  readonly filterText: string;
  readonly spellcheck: boolean;
  readonly autocapitalize: string;
  readonly autoCorrect: string;
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  readonly paginationFormat: LyraPaginationFormat;
  readonly paginationWithSummary: boolean;
  readonly page: number;
  readonly pageSizeOptions: readonly number[];
  readonly hasNext: boolean;
  readonly strings: LyraLocaleStrings;
}

export interface TableShellState {
  readonly stacked: boolean;
  readonly skeletonLoading: boolean;
  readonly refreshing: boolean;
  readonly loadingText: () => string;
  readonly filterLabel: () => string;
  readonly filterPlaceholder: () => string;
  readonly clearLabel: () => string;
  readonly tableContent: TemplateResult;
  readonly rowLimitText?: string;
  readonly showRevealColumns: boolean;
  readonly revealTitle: () => string;
  readonly revealLabel: () => string;
  readonly moreLabel: () => string;
  readonly hasPagination: boolean;
  readonly pageSize: number;
  readonly paginationTotal: number;
  readonly onFilterInput: (e: Event) => void;
  readonly onClearFilter: () => void;
  readonly stopOwnedEvent: (e: Event) => void;
  readonly relayEditorFocusEvent: (e: FocusEvent) => void;
  readonly onToggleColumns: () => void;
  readonly onLoadMore: () => void;
  readonly onPaginationRequest: (e: CustomEvent<{ page: number }>) => void;
  readonly onPaginationChange: (e: Event) => void;
  readonly onPageSizeRequest: (e: CustomEvent<{ page: number; pageSize: number }>) => void;
  readonly onPageSizeChange: (e: CustomEvent<{ page: number; pageSize: number }>) => void;
}

export function renderTableShell(host: TableShellHost, state: TableShellState): TemplateResult {
  // Bind flush throughout because inherited white-space can expose template indentation.
  return html`${host.stack === 'auto' ? html`<div class="stack-probe" aria-hidden="true"></div>` : nothing}<div
      part="base" ?data-force-visible=${host.priorityColumnsVisible} ?data-stacked=${state.stacked}
      data-stack-header=${state.stacked && host.stackHeader !== 'visible' ? host.stackHeader : nothing} aria-busy=${state.skeletonLoading || state.refreshing ? 'true' : 'false'}
      >${state.skeletonLoading
        ? html`<div part="loading" class="sr-only" aria-hidden="true">${state.loadingText()}</div>`
        : nothing}${host.filterable
        ? renderTableFilterBar({
            filterLabel: state.filterLabel(),
            filterPlaceholder: state.filterPlaceholder(),
            filterText: host.filterText ?? '',
            spellcheck: host.spellcheck,
            autocapitalize: host.autocapitalize,
            autoCorrect: host.autoCorrect,
            clearLabel: state.clearLabel,
            onFilterInput: state.onFilterInput,
            onClearFilter: state.onClearFilter,
            stopOwnedEvent: state.stopOwnedEvent,
            relayEditorFocusEvent: state.relayEditorFocusEvent,
          })
        : nothing}${state.tableContent}${state.rowLimitText
        ? html`<div part="row-limit">${state.rowLimitText}</div>`
        : nothing}${state.showRevealColumns
        ? html`<button
            part="reveal-columns-button"
            type="button"
            aria-expanded=${host.priorityColumnsVisible ? 'true' : 'false'}
            title=${state.revealTitle() || nothing}
            @click=${state.onToggleColumns}
          >${state.revealLabel()}</button>`
        : nothing}${host.hasMore
        ? html`<button part="more-button" type="button"
            aria-disabled=${host.loadingMore ? 'true' : 'false'}
            aria-busy=${host.loadingMore ? 'true' : 'false'}
            @click=${state.onLoadMore}
          >${state.moreLabel()}</button>`
        : nothing}${state.hasPagination
        ? renderTablePagination({
            format: host.paginationFormat,
            withSummary: host.paginationWithSummary,
            page: host.page,
            pageSize: state.pageSize,
            pageSizeOptions: host.pageSizeOptions,
            total: state.paginationTotal,
            hasNext: host.hasNext,
            strings: host.strings,
            onPaginationRequest: state.onPaginationRequest,
            stopOwnedEvent: state.stopOwnedEvent,
            onPaginationChange: state.onPaginationChange,
            onPageSizeRequest: state.onPageSizeRequest,
            onPageSizeChange: state.onPageSizeChange,
          })
        : nothing}</div>`;
}
