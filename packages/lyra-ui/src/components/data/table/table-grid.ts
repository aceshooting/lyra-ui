import { html, nothing, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { live } from 'lit/directives/live.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { nextId } from '../../../internal/a11y.js';
import { styleMap } from '../../../internal/style-map.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { chevronIcon, sortIcon } from '../../../internal/icons.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { rowAttributes as applyRowAttributes } from './table-row-attributes.js';
import {
  REJECTED_ROW_ATTRIBUTE_WARNING, normalizeRowAttributes, stickyDirection, columnWrap, sanitizeCellStyle,
  normalizedEditTrigger, type TableRowEntry, type TableSelectionMode, type TableSortDirection,
  type TableSortIndicators, type TableStackLayout, type TableRowAttributes, type TableGroupFooter
} from './table-support.js';
import { sameGroupKey, type TableSurface, type TableView } from './table-view.js';
import type { TableNavigation } from './table-navigation.js';
import type { TableEditing } from './table-editing.js';
import type { TableResize } from './table-resize.js';
import type { TablePagination } from './table-pagination.js';
import { readCellStyle, callbackLabel, renderBarCell, renderCellContent } from './table-cells.js';

/** One shared declaration map for every cell with no style of its own. */
const EMPTY_CELL_STYLE: Readonly<Record<string, string>> = Object.freeze({});

const blockRefreshingRowEvent = {
  capture: true,
  handleEvent(event: Event): void {
    event.preventDefault();
    event.stopImmediatePropagation();
  },
};

/** The table's per-render state that lives behind private members of the element. */
export interface TableGridFrame<T> {
  readonly skeletonLoading: boolean;
  readonly refreshing: boolean;
  /** Whether the body shows the failed-load row instead of data rows. */
  readonly error: boolean;
  readonly gridAriaLabel: string | typeof nothing;
  readonly stacked: boolean;
  readonly selectedKeys: ReadonlySet<string | number>;
  readonly expandedKeys: ReadonlySet<string | number>;
  readonly editingCell: { rowKey: string; columnKey: string } | null;
  readonly resizedWidths: ReadonlyMap<string, number>;
  readonly renderedEntries: readonly TableRowEntry<T>[];
}

type TableGridHost<T> = TableSurface<T> & {
  readonly layout: 'auto' | 'fixed';
  readonly caption: string;
  readonly sortKey: string;
  readonly sortDir: TableSortDirection;
  readonly sortIndicators: TableSortIndicators;
  readonly withoutHeaderRow: boolean;
  readonly stackLayout: TableStackLayout;
  readonly selectionMode: TableSelectionMode;
  readonly rowActivation: boolean;
  readonly rowKey?: ((row: T) => string | number) | undefined;
  readonly rowAttributes?: ((row: T, index: number) => TableRowAttributes | undefined) | undefined;
  readonly expandedContent?: ((row: T) => unknown) | undefined;
  readonly canExpand?: ((row: T) => boolean) | undefined;
  readonly rowExpandLabel?: ((row: T, expanded: boolean) => string) | undefined;
  readonly rowTotal?: ((row: T) => unknown) | undefined;
  readonly grandTotal?: ((rows: readonly T[]) => unknown) | undefined;
  readonly groupBy?: ((row: T) => string | number) | undefined;
  readonly groupLabel?: ((key: string | number, rows: readonly T[]) => unknown) | undefined;
  readonly groupHeaders: boolean;
  readonly groupFooter?: TableGroupFooter<T> | undefined;
};

interface TableGridActions {
  locale(): string;
  localize(key: string, values?: Record<string, string | number>): string;
  errorContent(): unknown;
  onExpandToggleClick(event: Event): void;
}

/** Renders the `<table>` element: caption, column group, header, body rows and footer. */
export class TableGrid<T> {
  readonly #host: TableGridHost<T>;
  readonly #view: TableView<T>;
  readonly #navigation: TableNavigation<T>;
  readonly #editing: TableEditing<T>;
  readonly #resize: TableResize<T>;
  readonly #pagination: Pick<TablePagination<T>, 'skeletonRows'>;
  readonly #actions: TableGridActions;

  constructor(
    host: TableGridHost<T>,
    view: TableView<T>,
    navigation: TableNavigation<T>,
    editing: TableEditing<T>,
    resize: TableResize<T>,
    pagination: Pick<TablePagination<T>, 'skeletonRows'>,
    actions: TableGridActions,
  ) {
    this.#host = host;
    this.#view = view;
    this.#navigation = navigation;
    this.#editing = editing;
    this.#resize = resize;
    this.#pagination = pagination;
    this.#actions = actions;
  }

  /** Stable id for the `<caption>`, so `aria-labelledby` can point at it. */
  readonly #captionId = nextId('lr-table-caption');

  #renderGroupFooter(
    footer: { cells: unknown[]; total: unknown } | undefined, hasExpand: boolean, hasRowTotal: boolean
  ): TemplateResult | typeof nothing {
    if (!footer) return nothing;
    return html`<tr part="group-footer" role="row" aria-roledescription=${this.#actions.localize('tableRowTotal')}
      >${hasExpand ? html`<td part="group-footer-cell" role="gridcell" aria-hidden="true"></td>` : nothing}${this.#host.columns.map(
        (col, index) => html`<td part="group-footer-cell" role="gridcell" data-col-key=${col.key} data-priority=${col.priority ?? nothing} data-align=${col.align ?? 'start'} data-sticky=${stickyDirection(col.sticky) ?? nothing} data-wrap=${columnWrap(col.wrap) ?? nothing}>${footer.cells[index] ?? ''}</td>`
      )}${hasRowTotal ? html`<td part="group-footer-cell" role="gridcell" data-align="end">${footer.total ?? ''}</td>` : nothing}</tr>`;
  }

  /** Ignore absent, throwing or unwritable row attribute results. */
  #rowAttributeMap(row: T, index: number): ReadonlyMap<string, string> | undefined {
    if (typeof this.#host.rowAttributes !== 'function') return undefined;
    let value: unknown;
    try {
      value = this.#host.rowAttributes(row, index);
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
  #rowIdentity(key: string | number, entryIndex: number): string {
    return this.#host.rowKey ? String(key) : getNumberFormat(this.#actions.locale()).format(entryIndex + 1);
  }

  /** Announce loading once through the table sink. Each skeleton defaults to announcing, so disable it
   * with a property binding. */
  #renderSkeletonPlaceholder(): TemplateResult {
    return html`<lr-skeleton part="skeleton" shape="rect" effect="sheen" .announce=${false}></lr-skeleton>`;
  }

  /** Match real column attributes and parts to preserve widths, sticky offsets and priority hiding.
   * Omit row keys and tabindex to exclude placeholders from activation and roving focus. */
  #renderSkeletonRows(hasExpand: boolean, hasRowTotal: boolean): TemplateResult[] {
    return Array.from(
      { length: this.#pagination.skeletonRows },
      () => html`<tr part="row" role="row" data-skeleton-row
        >${hasExpand ? html`<td part="expand-toggle-cell" role="gridcell"></td>` : nothing}${this.#host.columns.map(
          (col) => html`<td
            part="cell"
            role="gridcell"
            data-col-key=${col.key}
            data-align=${col.align ?? 'start'}
            data-priority=${col.priority ?? nothing}
            data-sticky=${stickyDirection(col.sticky) ?? nothing}
          >${this.#renderSkeletonPlaceholder()}</td>`
        )}${hasRowTotal ? html`<td part="row-total-cell" role="gridcell">${this.#renderSkeletonPlaceholder()}</td>` : nothing}</tr>`
    );
  }

  /** Keep the header, filter and pagination mounted around one full-width error row with retry. */
  #renderErrorRow(colspan: number): TemplateResult {
    return html`<tr part="error-row" role="row"
      ><td part="error-cell" role="gridcell" colspan=${colspan}>${this.#actions.errorContent()}</td></tr
    >`;
  }

  render(frame: TableGridFrame<T>): TemplateResult {
    const host = this.#host;
    const { skeletonLoading, refreshing, gridAriaLabel, stacked, selectedKeys, expandedKeys, editingCell, resizedWidths, renderedEntries } = frame;
    const focusedCol = this.#navigation.focusedColKey(this.#navigation.displayedColumnKeys());
    const focusedRow = this.#navigation.focusedRowKey();
    const hasColumnWidths = host.columns.some((col) => col.width || resizedWidths.has(col.key));
    // Declared or resized widths require fixed layout. Preserve it across external renders during a
    // drag, even before the first pointer move creates a width. Only actual colgroup widths set
    // data-has-column-widths.
    const effectiveLayout =
      host.layout === 'fixed' || hasColumnWidths || this.#resize.resizeState !== undefined ? 'fixed' : 'auto';
    const hasExpand = Boolean(host.expandedContent);
    const hasHeatTint = host.columns.some((col) => col.heatValue !== undefined);
    const heatDomain = this.#view.computeHeatDomain(hasHeatTint);
    const barMaxima = this.#view.barMaxima();
    const hasRowTotal = Boolean(host.rowTotal);
    const spanningColspan = host.columns.length + (hasExpand ? 1 : 0) + (hasRowTotal ? 1 : 0);
    const stackFull = stacked && host.stackLayout === 'wrap';
    const renderedGroupKeys = host.groupBy ? renderedEntries.map((entry) => host.groupBy!(entry.row)) : [];
    const groupFooters =
      host.groupBy && host.groupFooter
        ? this.#view.groupFooterValues(this.#view.matchingEntries(), host.groupBy, host.groupFooter, host.columns,
            host.grandTotal, hasRowTotal, this.#actions.locale())
        : undefined;
    const renderedGroupRows = new Map<string | number, T[]>();
    if (host.groupLabel && host.groupHeaders) {
      renderedEntries.forEach((entry, index) => {
        const groupKey = renderedGroupKeys[index];
        if (groupKey === undefined) return;
        const rows = renderedGroupRows.get(groupKey);
        if (rows) rows.push(entry.row);
        else renderedGroupRows.set(groupKey, [entry.row]);
      });
    }
    return html`<table
            part="table"
            role="grid"
            aria-label=${gridAriaLabel}
            aria-labelledby=${gridAriaLabel === nothing && host.caption
              ? this.#captionId
              : nothing}
            tabindex=${refreshing ? '-1' : nothing}
            aria-busy=${refreshing ? 'true' : 'false'}
            aria-multiselectable=${String(host.selectionMode === 'multiple')}
            ?data-has-column-widths=${hasColumnWidths}
            data-layout=${effectiveLayout}
            @click=${this.#navigation.onClick}
            @keydown=${this.#navigation.onKeyDown}
            @dblclick=${this.#editing.onTableDoubleClick}
            @focusin=${this.#editing.onFocusIn}
          >${host.caption ? html`<caption part="caption" id=${this.#captionId}>${host.caption}</caption>` : nothing}<colgroup
              >${hasExpand ? html`<col style=${styleMap({ 'inline-size': 'var(--lr-icon-button-size)' })} />` : nothing}${host.columns.map(
                (col) =>
                  html`<col
                    data-col-key=${col.key}
                    data-priority=${col.priority ?? nothing}
                    style=${styleMap({
                      // Sanitize CSS lengths because SSR serializes styleMap into a single declaration
                      // string.
                      'inline-size': this.#resize.renderedColumnWidth(col),
                      'min-inline-size': sanitizeCssLength(col.minWidth, 'height'),
                      'max-inline-size': sanitizeCssLength(col.maxWidth, 'height'),
                    })}
                  />`
              )}${hasRowTotal ? html`<col />` : nothing}</colgroup
            >${host.withoutHeaderRow ? nothing : html`<thead part="head"
              ><tr role="row"
                >${hasExpand ? html`<th part="header-cell" role="columnheader" data-row-expand-toggle scope="col"><span class="sr-only">${this.#actions.localize('details')}</span></th>` : nothing}${host.columns.map((col) => {
                  const active = Boolean(col.sortable) && host.sortKey === col.key;
                  const ariaSort = active ? (host.sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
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
                  >${typeof col.headerCell === 'function' ? col.headerCell(col) : col.label}${active || (col.sortable && host.sortIndicators === 'all')
                      ? html` <span part=${active ? 'sort-icon sort-icon-active' : 'sort-icon sort-icon-inactive'}
                          data-dir=${active ? host.sortDir : nothing} aria-hidden="true">${active ? chevronIcon() : sortIcon()}</span>`
                      : nothing}${effectiveLayout === 'auto' ? this.#editing.renderSizer(col) : nothing}${this.#resize.renderHandle(col)}</th>`;
                })}${hasRowTotal ? html`<th part="header-cell" role="columnheader" data-row-total scope="col" aria-label=${this.#actions.localize('tableRowTotal')}></th>` : nothing}</tr
            ></thead>`}<tbody ?inert=${refreshing}
              @click=${refreshing ? blockRefreshingRowEvent : nothing}
              @dblclick=${refreshing ? blockRefreshingRowEvent : nothing}
              @keydown=${refreshing ? blockRefreshingRowEvent : nothing}
              @change=${refreshing ? blockRefreshingRowEvent : nothing}
              >${skeletonLoading
                ? this.#renderSkeletonRows(hasExpand, hasRowTotal)
                : frame.error
                ? this.#renderErrorRow(spanningColspan)
                : repeat(
                    renderedEntries,
                    (entry) => entry.key,
                    (entry, entryIndex) => {
                      const { row, key, token } = entry;
                      const rowName = this.#rowIdentity(key, entryIndex);
                      const selected = selectedKeys.has(key);
                      const canExpandRow = hasExpand && (host.canExpand ? host.canExpand(row) : true);
                      const rowExpanded = canExpandRow && expandedKeys.has(key);
                      const groupKey = renderedGroupKeys[entryIndex];
                      const previousGroupKey = entryIndex > 0 ? renderedGroupKeys[entryIndex - 1] : undefined;
                      const isNewGroup =
                        host.groupBy !== undefined && host.groupHeaders &&
                        (entryIndex === 0 || !sameGroupKey(groupKey, previousGroupKey));
                      return [
                        isNewGroup
                          ? html`<tr part="group-row" role="row"
                              ><td part="group-cell" role="gridcell" colspan=${spanningColspan}>${host.groupLabel
                                  ? host.groupLabel(groupKey!, renderedGroupRows.get(groupKey!) ?? [])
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
                          tabindex=${live(token === focusedRow ? '0' : '-1')}
                          ${applyRowAttributes(this.#rowAttributeMap(row, entryIndex))}
                        >${hasExpand
                            ? html`<td part="expand-toggle-cell" role="gridcell">${canExpandRow
                                  ? html`<button
                                      type="button"
                                      part="row-expand-toggle"
                                      aria-expanded=${String(rowExpanded)}
                                      aria-label=${callbackLabel(() => host.rowExpandLabel?.(row, rowExpanded)) ??
                                      this.#actions.localize('dataGridToggleRow', { row: rowName })}
                                      @click=${this.#actions.onExpandToggleClick}
                                    ><span part="row-expand-icon" aria-hidden="true">${chevronIcon()}</span></button>`
                                  : nothing}</td>`
                            : nothing}${host.columns.map((col, columnIndex) => {
                            const heatShare = this.#view.heatShare(col, row, heatDomain);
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
                                editingCell?.rowKey === token &&
                                editingCell.columnKey === col.key);
                            // Empty titles suppress ancestor tooltips, so omit them. Hide tooltips
                            // while editing.
                            const cellTitle = editing ? undefined : col.cellTitle?.(row);
                            // Bind flush because cellStyle may preserve whitespace.
                            const label = stacked && col.stackLabel !== false ? html`<span part="cell-label" aria-hidden="true">${col.label}</span>` : nothing;
                            const rawBody = editing
                              ? this.#editing.renderEditor(row, col, token, alwaysOn, `cell-error-${entryIndex}-${columnIndex}`, renderedEntries.length > 1 ? rowName : undefined)
                              : renderCellContent(col, row);
                            const body = editing ? rawBody : renderBarCell(rawBody, this.#view.barShare(col, row, barMaxima));
                            // Keep row headers and ordinary cells aligned except for their native
                            // semantics.
                            if (col.rowHeader === true) {
                              return html`<th
                              part="cell"
                              role="rowheader"
                              scope="row"
                              data-row-header
                              data-col-key=${col.key}
                              ?data-stack-full=${stackFull && col.stackSpan === 'full'}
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
                              ?data-stack-full=${stackFull && col.stackSpan === 'full'}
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
                          })}${hasRowTotal ? html`<td part="row-total-cell" role="gridcell">${host.rowTotal?.(row)}</td>` : nothing}</tr
                        >`,
                        rowExpanded
                          ? html`<tr part="expanded-row" role="row" data-expanded-row-key=${token}
                              ><td part="expanded-cell" role="gridcell" colspan=${spanningColspan}>${host.expandedContent?.(row)}</td></tr
                            >`
                          : nothing,
                        this.#renderGroupFooter(groupFooters?.get(key), hasExpand, hasRowTotal),
                      ];
                    }
                  )}</tbody
            >${host.columns.some((c) => c.footer)
              ? html`<tfoot part="foot"
                  ><tr part="footer-row" role="row"
                    >${hasExpand ? html`<td part="footer-cell" role="gridcell" aria-hidden="true"></td>` : nothing}${host.columns.map(
                      (col) => html`<td part="footer-cell" role="gridcell" data-col-key=${col.key} data-priority=${col.priority ?? nothing} data-align=${col.align ?? 'start'} data-sticky=${stickyDirection(col.sticky) ?? nothing} data-wrap=${columnWrap(col.wrap) ?? nothing}>${this.#view.aggregate(col.footer, col, col) ?? ''}</td>`
                    )}${hasRowTotal
                      ? html`<td part="footer-cell" role="gridcell" data-align="end">${this.#view.aggregate(host.grandTotal) ?? ''}</td>`
                      : nothing}</tr
                ></tfoot>`
              : nothing}</table
          >`;
  }
}
