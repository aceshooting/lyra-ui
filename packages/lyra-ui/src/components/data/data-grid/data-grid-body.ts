import { stopChildEvent } from '../../../internal/child-event-containment.js';
import { html, nothing, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { booleanProperty, liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { repeat } from 'lit/directives/repeat.js';
import { styleMap } from '../../../internal/style-map.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { chevronIcon } from '../../../internal/icons.js';
import { finiteCount, finiteInteger } from '../../../internal/numbers.js';
import { pageSizeChoices } from '../../../internal/page-size.js';
import { renderDataState } from '../../../internal/data-state-renderer.js';
import { aggregateValues, columnValue } from './data-grid-processing.js';
import type { DataGridColumn } from './data-grid-types.js';
import {
  displayItemKey,
  arrayHasKey,
  checkableControl,
  safeText,
  normalizePinSide,
  normalizedGroupBy,
  valueControl,
  type DataDisplayRow,
  type DataDisplayGroup,
} from './data-grid-support.js';
import { callerFormatted, callerFormattedOptionalText } from '../../../internal/caller-format.js';
import { pageDetail, type GridHost, type DataGridProjection, type GridServices, type GridFocus } from './data-grid-projection.js';
import type { DataGridViewport } from './data-grid-viewport.js';
import type { DataGridColumns } from './data-grid-columns.js';
import type { DataGridSelection } from './data-grid-selection.js';
import type { DataGridCells } from './data-grid-cells.js';

/** Renders the visible row window, expanded details, empty states and footer. */
export class DataGridBody<Row> {
  constructor(
    private readonly host: GridHost<Row>,
    private readonly services: GridServices<Row>,
    private readonly cursor: GridFocus<Row>,
    private readonly model: DataGridProjection<Row>,
    private readonly viewport: DataGridViewport<Row>,
    private readonly tracks: DataGridColumns<Row>,
    private readonly selection: DataGridSelection<Row>,
    private readonly cells: DataGridCells<Row>,
  ) {}

  #renderCellValue(column: DataGridColumn<Row>, row: Row): unknown {
    const value = columnValue(column, row);
    return callerFormatted(column.formatter, [value, row], () => safeText(value));
  }

  #renderExpandButton(
    item: DataDisplayRow<Row>,
    column: DataGridColumn<Row>
  ): TemplateResult | typeof nothing {
    const expandable =
      this.model.childrenFor(item.row).length > 0 || this.host.rowDetail !== null;
    if (!expandable) return nothing;
    const expanded = arrayHasKey(this.host.expandedKeys, item.key);
    const row = safeText(columnValue(column, item.row)).trim() || String(item.key);
    return html`
      <button
        part="expand-button"
        type="button"
        style=${styleMap({ '--depth': String(item.depth) })}
        aria-label=${this.services.localize('dataGridToggleRow', undefined, { row })}
        aria-expanded=${this.host.childRows ? nothing : expanded ? 'true' : 'false'}
        tabindex="-1"
        @click=${() => this.selection.toggleRowExpanded(item, true)}
      >
        <span data-expanded=${expanded ? 'true' : 'false'}
          >${chevronIcon()}</span
        >
      </button>
    `;
  }

  /** Trees and groups render as a treegrid whose rows carry levels. */
  get isTreeGrid(): boolean {
    return this.model.memoize('isTreeGrid', [this.host.childRows, this.host.groupBy], () =>
      Boolean(this.host.childRows) || normalizedGroupBy(this.host.groupBy).length > 0);
  }

  #renderDataRow(
    item: DataDisplayRow<Row>,
    rowPosition: number,
    ariaRowIndex: number
  ): TemplateResult {
    const selection = this.selection.stateFor(item);
    const expandable =
      this.model.childrenFor(item.row).length > 0 || this.host.rowDetail !== null;
    const expanded = arrayHasKey(this.host.expandedKeys, item.key);
    const rowClass = callerFormattedOptionalText(this.host.rowClass, [item.row], () => undefined) ?? '';
    const selectionOffset = this.model.selectionEnabled ? 1 : 0;
    return html`
      <div
        part="row"
        class=${rowClass}
        role="row"
        aria-rowindex=${ariaRowIndex}
        aria-level=${this.isTreeGrid ? item.depth + 1 : nothing}
        aria-selected=${this.model.selectionEnabled
          ? selection.checked
            ? 'true'
            : 'false'
          : nothing}
        aria-expanded=${this.host.childRows && expandable
          ? expanded
            ? 'true'
            : 'false'
          : nothing}
        data-visible-index=${rowPosition}
        data-virtual-item-key=${displayItemKey(item)}
      >
        ${this.model.selectionEnabled
          // live-binding-exempt: liveBooleanProperty() provides live() semantics with SSR-safe bare-attribute serialization
          ? html`
              <div role="gridcell" aria-colindex="1" part="cell">
                <input
                  type=${this.host.selectionMode === 'single' ? 'radio' : 'checkbox'}
                  aria-labelledby=${`select-row-label row-${rowPosition}-label`}
                  tabindex="-1"
                  .checked=${liveBooleanProperty(selection.checked)}
                  .indeterminate=${live(selection.indeterminate)}
                  ?disabled=${!this.selection.canSelect(item.row)}
                  @input=${stopChildEvent}
                  @click=${(event: MouseEvent) => {
                    const control = checkableControl(event.currentTarget);
                    if (control)
                      this.selection.setRowSelected(item, control.checked, event);
                  }}
                />
              </div>
            `
          : nothing}
        ${this.tracks.windowColumns.map(
          ({ column, id, position: columnPosition }) => {
            const editing = this.cursor.editor?.cellState(item, column, id, rowPosition, columnPosition);
            return html`
            <div
              part=${editing?.part ?? 'cell'}
              role="gridcell"
              aria-colindex=${columnPosition + 1 + selectionOffset}
              aria-selected=${editing?.selected ?? nothing}
              aria-readonly=${editing?.readonly ? 'true' : nothing}
              tabindex=${this.cursor.row === rowPosition &&
              this.cursor.column === columnPosition
                ? '0'
                : '-1'}
              data-focus-cell
              data-row-position=${rowPosition}
              data-column-position=${columnPosition}
              data-column-id=${id}
              data-align=${column.align ?? 'start'}
              data-pin=${normalizePinSide(this.host.getColumnPin(id)) || nothing}
              title=${callerFormattedOptionalText(column.cellTitle, [item.row], () => undefined) || nothing}
              style=${styleMap(this.tracks.columnStyle(column, id))}

            >
              ${columnPosition === 0 ? this.#renderExpandButton(item, column) : nothing}
              ${editing?.editor
                ? editing.editor
                : columnPosition === 0 && this.model.selectionEnabled
                  ? html`<span class="row-label" id=${`row-${rowPosition}-label`}
                      >${this.#renderCellValue(column, item.row)}</span
                    >`
                  : this.#renderCellValue(column, item.row)}
              ${this.host.getColumnPin(id)
                ? html`<span part="pin-indicator" aria-hidden="true"></span>`
                : nothing}
            </div>
          `;
          }
        )}
      </div>
      ${expanded && this.host.rowDetail
        ? html`
            <div
              role="row"
              aria-rowindex=${ariaRowIndex + 1}
              data-virtual-item-detail-for=${displayItemKey(item)}
            >
              <div
                part="row-detail"
                role="gridcell"
                aria-colspan=${this.model.ariaColumnCount}
              >
                ${callerFormatted(this.host.rowDetail, [item.row], () => nothing)}
              </div>
            </div>
          `
        : nothing}
    `;
  }

  #renderGroupRow(
    item: DataDisplayGroup<Row>,
    rowPosition: number,
    ariaRowIndex: number
  ): TemplateResult {
    const expanded = arrayHasKey(this.host.expandedKeys, item.key);
    const eligible = this.model.memoize(`eligible:${item.key}`, [item.rows, this.host.selectable, this.host.selectableRows], () => item.rows.filter(row => this.selection.canSelect(row)));
    const selected = this.model.memoize(`groupSelected:${item.key}`, [eligible, this.host.selectedKeys], () => eligible.filter((row) =>
      arrayHasKey(this.host.selectedKeys, this.model.keyForRow(row))
    ).length);
    return html`
      <div
        part="group-row"
        role="row"
        aria-rowindex=${ariaRowIndex}
        aria-level=${item.depth + 1}
        aria-expanded=${expanded ? 'true' : 'false'}
        data-virtual-item-key=${displayItemKey(item)}
      >
        <div
          part="group-value"
          role="gridcell"
          aria-colspan=${this.model.ariaColumnCount}
          tabindex=${this.cursor.row === rowPosition ? '0' : '-1'}
          data-focus-cell
          data-row-position=${rowPosition}
          data-column-position="0"
          @focus=${() => {
            this.cursor.row = rowPosition;
            this.cursor.column = 0;
          }}
          @keydown=${(event: KeyboardEvent) =>
            this.cells.onGridKeyDown(event, rowPosition, 0)}
        >
          ${this.host.selectionMode === 'multiple'
            // live-binding-exempt: liveBooleanProperty() provides live() semantics with SSR-safe bare-attribute serialization
            ? html`
                <input
                  type="checkbox"
                  aria-labelledby=${`select-row-label group-${rowPosition}-label`}
                  tabindex="-1"
                  .checked=${liveBooleanProperty(eligible.length > 0 &&
                  selected === eligible.length)}
                  .indeterminate=${live(selected > 0 && selected < eligible.length)}
                  ?disabled=${eligible.length === 0}
                  @input=${stopChildEvent}
                  @change=${(event: Event) => {
                    const control = checkableControl(event.currentTarget);
                    if (control) this.selection.setGroupSelected(item, control.checked);
                  }}
                />
              `
            : nothing}
          <button
            part="expand-button"
            type="button"
            style=${styleMap({ '--depth': String(item.depth) })}
            aria-label=${this.services.localize('dataGridToggleRow', undefined, { row: safeText(item.value) })}
            tabindex="-1"
            @click=${() => this.selection.toggleGroupExpanded(item)}
          >
            <span data-expanded=${expanded ? 'true' : 'false'}
              >${chevronIcon()}</span
            >
          </button>
          <span id=${`group-${rowPosition}-label`}>${safeText(item.value)}</span>
          <span part="group-count"
            >${getNumberFormat(this.services.effectiveLocale).format(
              item.rows.length
            )}</span
          >
          ${this.model.visibleColumns.map(({ column, id }) => {
            if (!column.aggregation) return nothing;
            const aggregate = this.model.memoize(`aggregate:${item.key}:${id}`, [item.rows, column, this.model.epoch], () => aggregateValues(
              column.aggregation!,
              item.rows,
              item.rows.map((row) => columnValue(column, row))
            ));
            return html`<span
              >${callerFormatted(column.aggregatedFormatter, [aggregate, item.rows], () => safeText(aggregate))}</span
            >`;
          })}
        </div>
      </div>
    `;
  }

  /** Retry clears the host-controlled error unless vetoed. Only the consumer can reissue a data
   * request. */
  #onErrorRetry = (): void => {
    this.host.error = false;
  };

  renderBodyContent(): TemplateResult {
    // Keep rows under the loading overlay so a stale failure never flashes beneath the spinner.
    if (this.host.error && !this.host.loading) {
      return html`
        <div role="row" aria-rowindex="2" part="error-row">
          <div part="error-cell" role="gridcell" aria-colspan=${this.model.ariaColumnCount}>
            ${renderDataState(
              this.host,
              {
                loading: false,
                error: true,
                empty: false,
                errorHeading: this.host.errorHeading,
                errorDescription: this.host.errorDescription,
                onRetry: this.#onErrorRetry,
                emitRetryRequest: (detail, init: { cancelable: true }) => this.services.emit('lr-retry-request', detail, init),
              },
              'error',
              'lr-retry-request'
            )}
          </div>
        </div>
      `;
    }
    if (this.host.columns.length === 0 || this.model.visibleColumns.length === 0) {
      return html`
        <div role="row" aria-rowindex="2">
          <div part="empty" role="gridcell" aria-colindex="1">
            <slot name="empty">${this.services.localize('noColumns')}</slot>
          </div>
        </div>
      `;
    }
    if (this.model.canonicalRootRows.length === 0) {
      return html`
        <div role="row" aria-rowindex="2">
          <div
            part="empty"
            role="gridcell"
            aria-colspan=${this.model.ariaColumnCount}
          >
            <slot name="empty">${this.services.localize('noData')}</slot>
          </div>
        </div>
      `;
    }
    if (this.model.displayItems.length === 0) {
      return html`
        <div role="row" aria-rowindex="2">
          <div
            part="no-results"
            role="gridcell"
            aria-colspan=${this.model.ariaColumnCount}
          >
            <slot name="no-results">${this.services.localize('noMatches')}</slot>
          </div>
        </div>
      `;
    }
    const window = this.viewport.virtualWindow;
    const allItems = window.allItems;
    let ariaRowIndex = 2 + window.start + (this.viewport.detailRowOffsets(allItems)[window.start] ?? 0);
    return html`
      ${window.start > 0
        ? html`<div
            aria-hidden="true"
            style=${styleMap({
              height: `${this.viewport.displayItemOffset(window.start, allItems)}px`,
            })}
          ></div>`
        : nothing}
      ${repeat(
        window.items,
        (item) => displayItemKey(item),
        (item, localIndex) => {
          const rowPosition = window.start + localIndex;
          const currentAriaRowIndex = ariaRowIndex;
          ariaRowIndex +=
            1 +
            (item.kind === 'row' &&
            Boolean(this.host.rowDetail) &&
            arrayHasKey(this.host.expandedKeys, item.key)
              ? 1
              : 0);
          return item.kind === 'group'
            ? this.#renderGroupRow(item, rowPosition, currentAriaRowIndex)
            : this.#renderDataRow(item, rowPosition, currentAriaRowIndex);
        }
      )}
      ${window.end < allItems.length
        ? html`
            <div
              aria-hidden="true"
              style=${styleMap({
                height: `${Math.max(
                  0,
                  this.viewport.displayItemOffset(allItems.length, allItems) -
                    this.viewport.displayItemOffset(window.end, allItems)
                )}px`,
              })}
            ></div>
          `
        : nothing}
    `;
  }

  get hasFooter(): boolean {
    return this.model.memoize('hasFooter', [this.model.visibleColumns], () =>
      this.model.visibleColumns.some(({ column }) => column.footer !== undefined));
  }

  renderFooter(rowIndex: number): TemplateResult | typeof nothing {
    if (!this.hasFooter) return nothing;
    const rows = this.host.getProcessedRows();
    const selectionOffset = this.model.selectionEnabled ? 1 : 0;
    return html`
      <div part="footer" role="rowgroup">
        <div
          part="footer-row"
          role="row"
          aria-rowindex=${rowIndex}
          style=${styleMap({
              '--data-grid-scroll-translation': this.tracks.bodyScrollTranslation,
            '--data-grid-body-inline-end-gutter': `${this.viewport.scrollbarGutter}px`,
          })}
        >
          ${this.model.selectionEnabled
            ? html`<div part="footer-cell" role="gridcell" aria-colindex="1"></div>`
            : nothing}
          ${this.tracks.windowColumns.map(
            ({ column, id, position }) => html`
              <div
                part="footer-cell"
                role="gridcell"
                aria-colindex=${position + 1 + selectionOffset}
                data-column-id=${id}
                data-align=${column.align ?? 'start'}
                data-pin=${normalizePinSide(this.host.getColumnPin(id)) || nothing}
                style=${styleMap(this.tracks.columnStyle(column, id))}
              >
                ${typeof column.footer === 'function'
                  ? this.model.memoize(`footer:${id}`, [rows, column.footer, this.model.epoch, this.services.effectiveLocale], () =>
                      callerFormatted(column.footer as (rows: readonly Row[]) => unknown, [rows], () => nothing))
                  : column.footer ?? nothing}
                ${this.host.getColumnPin(id)
                  ? html`<span part="pin-indicator" aria-hidden="true"></span>`
                  : nothing}
              </div>
            `
          )}
        </div>
      </div>
    `;
  }

  applyPageChange(value: number | Event): void {
    const requested =
      typeof value === 'number'
        ? value
        : Number(valueControl(value?.currentTarget)?.value ?? this.model.safePage);
    const last = this.model.indeterminatePage
      ? Number.MAX_SAFE_INTEGER
      : Math.max(0, this.host.pageCount - 1);
    const next = finiteInteger(requested, this.model.safePage, 0, last);
    this.host.page = next;
    this.services.emit('lr-page-change', pageDetail(next, this.model.safePageSize));
  }

  onPageSizeChange = (event: Event): void => {
    const control = valueControl(event.currentTarget);
    if (!control) return;
    const { page, pageSize, paginate } = this.host;
    const requestedSize = finiteCount(Number(control.value));
    const detail = pageDetail(0, requestedSize);
    if (
      this.services.emit('lr-before-page-change', detail, { cancelable: true }).defaultPrevented ||
      !this.host.isConnected ||
      this.host.page !== page ||
      this.host.pageSize !== pageSize ||
      this.host.paginate !== paginate
    ) {
      control.value = String(this.model.safePageSize);
      return;
    }
    this.host.pageSize = requestedSize;
    this.host.page = 0;
    this.services.emit('lr-page-change', pageDetail(0, this.model.safePageSize));
  };

  #onPagerRequest = (event: CustomEvent<{ page: number }>): void => {
    event.stopPropagation();
    const { page, pageSize, paginate, hasNext, pageCount } = this.host;
    const { indeterminatePage } = this.model;
    const detail = pageDetail(event.detail.page - 1, this.model.safePageSize);
    if (
      this.services.emit('lr-before-page-change', detail, { cancelable: true }).defaultPrevented ||
      !this.host.isConnected ||
      this.host.page !== page ||
      this.host.pageSize !== pageSize ||
      this.host.pageCount !== pageCount ||
      this.host.paginate !== paginate ||
      this.host.hasNext !== hasNext ||
      this.model.indeterminatePage !== indeterminatePage
    ) {
      event.preventDefault();
    }
  };

  #onPagerChange = (event: CustomEvent<{ page: number }>): void => {
    event.stopPropagation();
    this.applyPageChange(event.detail.page - 1);
  };

  #onPagerActivate = (event: CustomEvent<{ value: number }>): void => {
    event.stopPropagation();
    this.services.emit('lr-activate', Object.freeze({ value: event.detail.value - 1 }));
  };

  renderPager(): TemplateResult | typeof nothing {
    if (!this.host.paginate) return nothing;
    const format = getNumberFormat(this.services.effectiveLocale, {
      maximumFractionDigits: 0,
    });
    const pageSizes = pageSizeChoices(this.host.pageSizeOptions, this.model.safePageSize);
    // Setting select.value before options render would lose the selection.
    return html`
      <div part="pager">
        <span class="page-size-wrapper">
          <select
            part="page-size"
            aria-label=${this.services.localize('dataGridRowsPerPage')}
            @input=${stopChildEvent}
            @change=${this.onPageSizeChange}
          >
            ${pageSizes.map(
              (value) =>
                html`<option value=${value} .selected=${booleanProperty(value === this.model.safePageSize)}>${format.format(value)}</option>`,
            )}
          </select>
          <span class="page-size-chevron" aria-hidden="true">${chevronIcon()}</span>
        </span>
        <lr-pagination
          exportparts="button:pager-button, first-button, previous-button, next-button, last-button, first-icon, previous-icon, next-icon, last-icon, page, page-current, ellipsis, page-input, summary:page-summary"
          with-edges .withSummary=${this.host.paginationWithSummary} .format=${this.host.paginationFormat} .page=${this.model.safePage + 1} .pageSize=${this.model.safePageSize}
          .total=${this.model.indeterminatePage ? -1 : this.model.pageItemCount} .hasNext=${this.host.hasNext}
          .strings=${this.host.strings} @lr-before-page-change=${this.#onPagerRequest}
          @lr-page-change=${this.#onPagerChange} @lr-activate=${this.#onPagerActivate}
        ></lr-pagination>
      </div>
    `;
  }
}
