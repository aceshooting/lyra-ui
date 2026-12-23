import { stopChildEvent } from '../../../internal/child-event-containment.js';
import { html, noChange, nothing, type TemplateResult } from 'lit';
import { Directive, directive, type ChildPart } from 'lit/directive.js';
import { live } from 'lit/directives/live.js';
import { booleanProperty, liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { styleMap } from '../../../internal/style-map.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { chevronIcon } from '../../../internal/icons.js';
import { finiteCount, finiteInteger } from '../../../internal/numbers.js';
import { pageSizeChoices } from '../../../internal/page-size.js';
import { renderDataState } from '../../../internal/data-state-renderer.js';
import { columnValue } from './data-grid-processing.js';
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
  type DisplayItem,
} from './data-grid-support.js';
import { callerFormatted, callerFormattedOptionalText } from '../../../internal/caller-format.js';
import { pageDetail, type GridHost, type DataGridProjection, type GridScroll, type GridServices, type GridFocus } from './data-grid-projection.js';
import type { DataGridViewport } from './data-grid-viewport.js';
import type { DataGridColumns } from './data-grid-columns.js';
import type { DataGridSelection } from './data-grid-selection.js';
import type { DataGridCells } from './data-grid-cells.js';
import type { GroupRowPoolPosition, renderGroupRow as renderGroupRowFn } from './data-grid-grouping.js';

interface TrackedCellHandle {
  readonly node: Text;
  readonly cell: HTMLElement | null;
  set(value: string): void;
}

class TrackedCellTextDirective extends Directive {
  private node?: Text;
  private committed?: string;
  private registeredKey?: string;
  private registry?: Map<string, TrackedCellHandle>;
  private handle?: TrackedCellHandle;

  render(_registry: Map<string, TrackedCellHandle>, _key: string, value: string): string {
    return value;
  }

  override update(
    part: ChildPart,
    [registry, key, value]: [Map<string, TrackedCellHandle>, string, string],
  ): Text | typeof noChange {
    let returnNode: Text | typeof noChange = noChange;
    if (!this.node) {
      const sibling = part.startNode?.nextSibling;
      if (sibling && sibling !== part.endNode && sibling.nodeType === 3) {
        this.node = sibling as Text;
        if (this.node.data !== value) this.node.data = value;
      } else {
        const doc = part.parentNode?.ownerDocument ?? document;
        this.node = doc.createTextNode(value);
        returnNode = this.node;
      }
      this.committed = value;
      const cell = (part.parentNode as Element | null)?.closest?.<HTMLElement>('[data-column-id]') ?? null;
      this.handle = {
        node: this.node,
        cell,
        set: (next: string) => {
          if (this.node && this.committed !== next) {
            this.node.data = next;
            this.committed = next;
          }
        },
      };
    } else if (this.committed !== value) {
      this.node.data = value;
      this.committed = value;
    }
    if (this.registry !== registry || this.registeredKey !== key) {
      if (this.registry && this.registeredKey !== undefined && this.registry.get(this.registeredKey) === this.handle) {
        this.registry.delete(this.registeredKey);
      }
      this.registry = registry;
      this.registeredKey = key;
      if (this.handle) registry.set(key, this.handle);
    } else if (this.handle && registry.get(key) !== this.handle) {
      registry.set(key, this.handle);
    }
    return returnNode;
  }
}

const trackedCellText = directive(TrackedCellTextDirective);

/** Renders the visible row window, expanded details, empty states and footer. */
export class DataGridBody<Row> {
  constructor(
    private readonly host: GridHost<Row>,
    private readonly services: GridServices<Row>,
    private readonly scroll: GridScroll,
    private readonly cursor: GridFocus<Row>,
    private readonly model: DataGridProjection<Row>,
    private readonly viewport: DataGridViewport<Row>,
    private readonly tracks: DataGridColumns<Row>,
    private readonly selection: DataGridSelection<Row>,
    private readonly cells: DataGridCells<Row>,
  ) {}

  #poolSize = 0;
  readonly #cellHandles = new Map<string, TrackedCellHandle>();
  #renderGroupRowImpl?: typeof renderGroupRowFn;
  pendingGroupingLoad?: Promise<void>;

  detach(): void {
    this.#poolSize = 0;
    this.#cellHandles.clear();
  }

  /** Lazily loads the grouping & aggregation chunk only when `groupBy` is active. */
  ensureGrouping(): void {
    if (normalizedGroupBy(this.host.groupBy).length === 0) return;
    if (this.#renderGroupRowImpl || this.pendingGroupingLoad || !this.host.isConnected) return;
    const load: Promise<void> = import('./data-grid-grouping.js').then(
      ({ renderGroupRow }) => {
        this.#renderGroupRowImpl = renderGroupRow;
        if (this.host.isConnected && normalizedGroupBy(this.host.groupBy).length > 0) {
          this.services.requestRender();
        }
      },
      () => undefined,
    ).finally(() => {
      if (this.pendingGroupingLoad === load) this.pendingGroupingLoad = undefined;
    });
    this.pendingGroupingLoad = load;
  }

  /** Patches one mounted plain-text cell in O(1) without running a full body template diff. */
  patchCellText(rowPosition: number, columnId: string, text: string, title?: string): boolean {
    const key = `${rowPosition}:${columnId}`;
    const handle = this.#cellHandles.get(key);
    if (!handle || !handle.node.isConnected) {
      if (handle) this.#cellHandles.delete(key);
      return false;
    }
    handle.set(text);
    const cell = handle.cell ?? handle.node.parentElement?.closest<HTMLElement>('[data-column-id]') ?? null;
    if (cell && title !== undefined) {
      if (title) cell.setAttribute('title', title);
      else cell.removeAttribute('title');
    }
    return true;
  }

  /** Patches mounted row selection attributes and checkboxes in O(k) for flat selection toggles. */
  patchSelectionInPlace(): boolean {
    const body = this.scroll.body;
    if (!body) return false;
    const items = this.model.displayItems;
    const rows = body.querySelectorAll<HTMLElement>('[part~="row"][data-visible-index]');
    if (rows.length === 0 && items.length > 0) return false;
    const selectedKeys = this.host.selectedKeys;
    for (let index = 0; index < rows.length; index += 1) {
      const rowEl = rows[index]!;
      const pos = Number(rowEl.dataset['visibleIndex']);
      const item = items[pos];
      if (!item || item.kind !== 'row') return false;
      const checked = arrayHasKey(selectedKeys, item.key);
      rowEl.setAttribute('aria-selected', checked ? 'true' : 'false');
      const input = rowEl.firstElementChild?.querySelector<HTMLInputElement>('input');
      if (input) {
        input.checked = checked;
        input.indeterminate = false;
      }
    }
    if (this.host.selectionMode === 'multiple') {
      const selectAll = this.host.renderRoot.querySelector<HTMLInputElement>('[part="select-all-checkbox"]');
      if (selectAll) {
        const { total, selected } = this.selection.pageSelectAllState();
        selectAll.checked = total > 0 && selected === total;
        selectAll.indeterminate = selected > 0 && selected < total;
        selectAll.disabled = total === 0;
      }
    }
    return true;
  }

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

  #renderCellContent(column: DataGridColumn<Row>, row: Row, rowPosition: number, id: string): unknown {
    const rendered = this.#renderCellValue(column, row);
    return typeof rendered === 'string'
      ? trackedCellText(this.#cellHandles, `${rowPosition}:${id}`, rendered)
      : rendered;
  }

  #renderDataRow(
    item: DataDisplayRow<Row>,
    rowPosition: number,
    ariaRowIndex: number,
    pooled?: GroupRowPoolPosition,
  ): TemplateResult {
    const selection = this.selection.stateFor(item);
    const expandable =
      this.model.childrenFor(item.row).length > 0 || this.host.rowDetail !== null;
    const expanded = arrayHasKey(this.host.expandedKeys, item.key);
    const hasExpandedDetail = expanded && this.host.rowDetail !== null;
    const useDetailPair = pooled !== undefined && this.host.rowDetail !== null;
    const rowClass = callerFormattedOptionalText(this.host.rowClass, [item.row], () => undefined) ?? '';
    const selectionOffset = this.model.selectionEnabled ? 1 : 0;
    const isEditingRow = this.host.editingCell !== null && this.host.editingCell.rowKey === item.key;
    const fixedHeight = pooled !== undefined && !useDetailPair && !isEditingRow && this.viewport.isFixedRowHeight;
    const rowStyle = pooled && !useDetailPair
      ? { transform: `translate3d(0, ${pooled.visualY}px, 0)` }
      : {};
    const rowTemplate = html`
      <div
        part="row"
        class=${rowClass}
        role="row"
        aria-rowindex=${ariaRowIndex}
        aria-level=${this.isTreeGrid ? item.depth + 1 : nothing}
        aria-selected=${this.model.selectionEnabled
          ? live(selection.checked ? 'true' : 'false')
          : nothing}
        aria-expanded=${this.host.childRows && expandable
          ? expanded
            ? 'true'
            : 'false'
          : nothing}
        data-visible-index=${rowPosition}
        data-virtual-item-key=${displayItemKey(item)}
        ?data-virtual-pooled=${pooled !== undefined && !useDetailPair}
        ?data-in-detail-pair=${useDetailPair}
        ?data-fixed-height=${fixedHeight}
        ?data-stripe=${pooled !== undefined && rowPosition % 2 === 1}
        data-virtual-slot=${pooled && !useDetailPair ? pooled.slotIndex : nothing}
        style=${styleMap(rowStyle)}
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
                      >${this.#renderCellContent(column, item.row, rowPosition, id)}</span
                    >`
                  : this.#renderCellContent(column, item.row, rowPosition, id)}
              ${this.host.getColumnPin(id)
                ? html`<span part="pin-indicator" aria-hidden="true"></span>`
                : nothing}
            </div>
          `;
          }
        )}
      </div>
    `;
    if (pooled && !useDetailPair) return rowTemplate;
    const detailTemplate = hasExpandedDetail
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
      : nothing;
    if (useDetailPair) {
      return html`
        <div
          class="virtual-detail-pair"
          role="none"
          data-virtual-slot=${pooled.slotIndex}
          style=${styleMap({ transform: `translate3d(0, ${pooled.visualY}px, 0)` })}
        >
          ${rowTemplate}
          ${detailTemplate}
        </div>
      `;
    }
    return html`${rowTemplate}${detailTemplate}`;
  }

  #renderGroupRow(
    item: DataDisplayGroup<Row>,
    rowPosition: number,
    ariaRowIndex: number,
    pooled?: GroupRowPoolPosition,
  ): TemplateResult | typeof nothing {
    if (!this.#renderGroupRowImpl) {
      this.ensureGrouping();
      return nothing;
    }
    return this.#renderGroupRowImpl(
      {
        host: this.host,
        services: this.services,
        cursor: this.cursor,
        model: this.model,
        selection: this.selection,
        cells: this.cells,
      },
      item,
      rowPosition,
      ariaRowIndex,
      pooled,
    );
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
    const detailOffsets = this.viewport.detailRowOffsets(allItems);
    if (!window.virtualized) {
      this.#poolSize = 0;
      let ariaRowIndex = 2;
      return html`${allItems.map((item, rowPosition) => {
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
      })}`;
    }

    const visibleCount = window.end - window.start;
    // Pin whichever circular pool slot holds active DOM focus so keyboard focus never jumps on
    // recycle; an active cell editor that scrolled outside the window is still allowed to unmount
    // so editing focus repair transfers focus to the scroll viewport and preserves the draft.
    const active = shadowFocusTarget(this.host);
    const activeIsEditor =
      active?.getAttribute('part') === 'cell-editor' ||
      Boolean(active?.closest?.('[part="cell-editor"]'));
    let pinnedSlot = -1;
    let pinnedRowPos = -1;
    if (active && this.scroll.body?.contains(active)) {
      const slotHost = active.closest<HTMLElement>('[data-virtual-slot]');
      const rowEl = slotHost?.hasAttribute('data-visible-index')
        ? slotHost
        : slotHost?.querySelector<HTMLElement>('[data-visible-index]');
      if (slotHost && rowEl) {
        const slotIndex = Number(slotHost.dataset['virtualSlot']);
        const rowPos = Number(rowEl.dataset['visibleIndex']);
        const item = allItems[rowPos];
        const allowPin = !activeIsEditor || (rowPos >= window.start && rowPos < window.end);
        if (
          allowPin &&
          Number.isInteger(slotIndex) &&
          slotIndex >= 0 &&
          Number.isInteger(rowPos) &&
          rowPos >= 0 &&
          item &&
          this.cursor.row === rowPos &&
          rowEl.dataset['virtualItemKey'] === displayItemKey(item)
        ) {
          pinnedSlot = slotIndex;
          pinnedRowPos = rowPos;
        }
      }
    }
    const pinnedOutside =
      pinnedRowPos >= 0 && (pinnedRowPos < window.start || pinnedRowPos >= window.end);
    const needed = visibleCount + (pinnedOutside ? 1 : 0);
    const minEvenPool = needed + (needed % 2);
    if (this.#poolSize < minEvenPool) {
      this.#poolSize = minEvenPool + 2;
    } else if (this.#poolSize > minEvenPool + 16) {
      this.#poolSize = minEvenPool + 2;
    }
    const poolSize = this.#poolSize;
    if (pinnedSlot >= poolSize) {
      pinnedSlot = -1;
      pinnedRowPos = -1;
    }

    interface PoolSlotEntry {
      readonly item: DisplayItem<Row>;
      readonly rowPosition: number;
      readonly ariaRowIndex: number;
      readonly visualY: number;
    }

    const slots: Array<PoolSlotEntry | null> = new Array<PoolSlotEntry | null>(poolSize).fill(null);
    const makeEntry = (rowPosition: number): PoolSlotEntry => {
      const item = allItems[rowPosition]!;
      const ariaRowIndex = 2 + rowPosition + (detailOffsets[rowPosition] ?? 0);
      const visualY = this.viewport.displayItemOffset(rowPosition, allItems) - window.renderOffset;
      return { item, rowPosition, ariaRowIndex, visualY };
    };
    if (pinnedSlot >= 0 && pinnedRowPos >= 0) {
      slots[pinnedSlot] = makeEntry(pinnedRowPos);
    }
    const overflow: number[] = [];
    for (let rowPosition = window.start; rowPosition < window.end; rowPosition += 1) {
      if (rowPosition === pinnedRowPos) continue;
      const targetSlot = rowPosition % poolSize;
      if (slots[targetSlot] === null) slots[targetSlot] = makeEntry(rowPosition);
      else overflow.push(rowPosition);
    }
    if (overflow.length > 0) {
      let cursor = 0;
      for (let index = 0; index < overflow.length; index += 1) {
        while (cursor < poolSize && slots[cursor] !== null) cursor += 1;
        if (cursor < poolSize) slots[cursor++] = makeEntry(overflow[index]!);
      }
    }

    return html`
      ${slots.map((slot, slotIndex) => {
        if (!slot) return nothing;
        const pooled: GroupRowPoolPosition = { slotIndex, visualY: slot.visualY };
        return slot.item.kind === 'group'
          ? this.#renderGroupRow(slot.item, slot.rowPosition, slot.ariaRowIndex, pooled)
          : this.#renderDataRow(slot.item, slot.rowPosition, slot.ariaRowIndex, pooled);
      })}
      <div
        class="virtual-sizer"
        aria-hidden="true"
        style=${styleMap({ height: `${window.sizerHeight}px` })}
      ></div>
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
