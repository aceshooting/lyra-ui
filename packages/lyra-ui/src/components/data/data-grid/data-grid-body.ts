import { stopChildEvent } from '../../../internal/child-event-containment.js';
import { css, html, isServer, noChange, nothing, type TemplateResult } from 'lit';
import { Directive, directive, type ChildPart } from 'lit/directive.js';
import { live } from 'lit/directives/live.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { styleMap } from '../../../internal/style-map.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { chevronIcon } from '../../../internal/icons.js';
import { finiteCount, finiteInteger } from '../../../internal/numbers.js';
import { columnValue } from './data-grid-processing.js';
import type { DataGridColumn } from './data-grid-types.js';
import {
  displayItemKey,
  ROW_CONTROL,
  arrayHasKey,
  checkableControl,
  safeText,
  isCellAlignment,
  normalizePinSide,
  normalizedGroupBy,
  valueControl,
  type DataDisplayRow,
  type DataDisplayGroup,
  type DisplayItem,
  type FastPoolViewportRange,
} from './data-grid-support.js';
import { callerFormatted, callerFormattedOptionalText } from '../../../internal/caller-format.js';
import { pageDetail, type GridHost, type DataGridProjection, type GridScroll, type GridServices, type GridFocus } from './data-grid-projection.js';
import { DataGridLazyPart } from './data-grid-lazy-part.js';
import type { DataGridViewport } from './data-grid-viewport.js';
import type { DataGridColumns } from './data-grid-columns.js';
import type { DataGridSelectionAccess } from './data-grid-io.js';
import type { DataGridCells } from './data-grid-cells.js';
import type { GroupRowPoolPosition, GroupRowUtils, renderGroupRow as renderGroupRowFn } from './data-grid-grouping.js';
import type { adoptErrorStateStyles as adoptErrorStateStylesFn, renderErrorRow as renderErrorRowFn } from './data-grid-error-state.js';
import { renderPager } from './data-grid-pager.js';
import { DataGridFastPool } from './data-grid-fast-pool.js';
import { DataGridLazySheet, GRID_CONTROL_SHEETS } from './data-grid-lazy-sheet.js';

const GROUP_ROW_UTILS: GroupRowUtils = Object.freeze({
  html,
  nothing,
  live,
  liveBooleanProperty,
  stopChildEvent,
  callerFormatted,
  chevronIcon,
  getNumberFormat,
  styleMap,
  columnValue,
  arrayHasKey,
  checkableControl,
  displayItemKey,
  safeText,
});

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
    readonly host: GridHost<Row>,
    readonly services: GridServices<Row>,
    private readonly scroll: GridScroll,
    private readonly cursor: GridFocus<Row>,
    readonly model: DataGridProjection<Row>,
    private readonly viewport: DataGridViewport<Row>,
    private readonly tracks: DataGridColumns<Row>,
    private readonly selection: DataGridSelectionAccess<Row>,
    private readonly cells: DataGridCells<Row>,
  ) {
    this.#pagerSheet = new DataGridLazySheet(host, GRID_CONTROL_SHEETS.pager, () => host.paginate, () => services.requestChromeRender());
  }

  #poolSize = 0;
  readonly #cellHandles = new Map<string, TrackedCellHandle>();
  #renderGroupRowImpl?: typeof renderGroupRowFn;
  private readonly loadGrouping = (): Promise<typeof import('./data-grid-grouping.js')> => import('./data-grid-grouping.js');
  /** The grouping and aggregation code, needed only while `groupBy` is active. */
  readonly #grouping = new DataGridLazyPart({
    load: () => this.loadGrouping(),
    connected: () => this.host.isConnected,
    features: () => [normalizedGroupBy(this.host.groupBy).length > 0],
    arrived: ({ renderGroupRow }) => {
      this.#renderGroupRowImpl = renderGroupRow;
      if (this.host.isConnected && normalizedGroupBy(this.host.groupBy).length > 0) this.services.requestRender();
    },
  });
  #renderErrorRowImpl?: typeof renderErrorRowFn;
  #adoptErrorStylesImpl?: typeof adoptErrorStateStylesFn;
  private readonly loadErrorState = (): Promise<typeof import('./data-grid-error-state.js')> => import('./data-grid-error-state.js');
  /** The full error row, needed only while `error` is set. */
  readonly #errorState = new DataGridLazyPart({
    load: () => this.loadErrorState(),
    connected: () => this.host.isConnected,
    features: () => [this.host.error],
    arrived: ({ adoptErrorStateStyles, renderErrorRow }) => {
      this.#renderErrorRowImpl = renderErrorRow;
      this.#adoptErrorStylesImpl = adoptErrorStateStyles;
      if (this.host.isConnected && this.host.error) this.services.requestRender();
    },
  });
  readonly #pagerSheet: DataGridLazySheet;
  #fastPool?: DataGridFastPool<Row>;
  #usingFastPool = false;
  #hold?: VoidFunction;

  get holdLit(): boolean {
    return this.#hold !== undefined;
  }

  #endHold(): void {
    this.#hold?.();
  }

  /** Keeps Lit rows mounted across a pointer press that blurs an open editor so the click target survives to click. */
  readonly onBodyPointerDown = (event: PointerEvent): void => {
    if (this.#usingFastPool || this.host.editingCell === null || event.button !== 0) return;
    const doc = this.host.ownerDocument;
    if (!doc) return;
    this.#endHold();
    let timer = 0;
    const view = doc.defaultView;
    const ac = new AbortController();
    const done = (): void => {
      ac.abort();
      if (timer) view?.clearTimeout(timer);
      timer = 0;
      this.#hold = undefined;
    };
    this.#hold = done;
    const opts = { capture: true, signal: ac.signal };
    doc.addEventListener('pointercancel', done, opts);
    doc.addEventListener('pointerup', () => {
      ac.abort();
      if (!view) {
        done();
        return;
      }
      // Keep Lit rows mounted through the trailing mouseup/click in the same task as pointerup.
      timer = view.setTimeout(() => {
        done();
        if (!this.#usingFastPool && this.host.editingCell === null && this.host.isConnected) {
          this.services.requestRender();
        }
      }, 0);
    }, opts);
  };

  /** Lazily loads grouping, pager styles, or error-row chunks when their features are active. */
  ensureChunks(): void {
    this.#grouping.ensure();
    this.#errorState.ensure();
    this.#pagerSheet.ensure();
  }

  get pendingLoads(): readonly Promise<void>[] {
    const loads: Promise<void>[] = [];
    if (this.#grouping.pending) loads.push(this.#grouping.pending);
    if (this.#errorState.pending) loads.push(this.#errorState.pending);
    if (this.#pagerSheet.pending) loads.push(this.#pagerSheet.pending);
    return loads;
  }

  adoptStyles(): void {
    if (this.host.error && this.#adoptErrorStylesImpl) {
      this.#adoptErrorStylesImpl(css, this.host);
    }
    this.#pagerSheet.adopt();
  }

  #getFastPool(): DataGridFastPool<Row> {
    return (this.#fastPool ??= new DataGridFastPool<Row>(
      this.host,
      this.services,
      this.scroll,
      this.cursor,
      this.model,
      this.viewport,
      this.tracks,
      this.selection,
    ));
  }

  detach(): void {
    this.#grouping.renew();
    this.#errorState.renew();
    this.#pagerSheet.disconnect();
    this.#poolSize = 0;
    this.#cellHandles.clear();
    this.#usingFastPool = false;
    this.#endHold();
    this.#fastPool?.detach();
  }

  /** Restores the imperative fast pool after reconnect or document adoption without a Lit update. */
  resume(): void {
    const layer = this.scroll.body?.querySelector<HTMLElement>('.virtual-pool-layer');
    if (!layer) return;
    const range = this.viewport.virtualRange();
    if (!this.#canUseFastPool(range)) return;
    this.#usingFastPool = true;
    this.#getFastPool().sync(layer, range, (index) => this.viewport.displayOffset(index), false);
  }

  #canUseFastPool(range: FastPoolViewportRange<Row>): boolean {
    return (
      !isServer &&
      typeof document !== 'undefined' &&
      range.virtualized &&
      !this.host.childRows &&
      !this.host.rowDetail &&
      !this.host.rowClass &&
      normalizedGroupBy(this.host.groupBy).length === 0 &&
      !this.host.cellSelection &&
      this.host.editingCell === null &&
      this.#hold === undefined &&
      (!this.host.error || this.host.loading) &&
      this.host.columns.length > 0 &&
      this.model.visibleColumns.length > 0 &&
      this.model.visibleColumns.length <= 50 &&
      this.model.canonicalRootRows.length > 0 &&
      this.viewport.isFixedRowHeight
    );
  }

  /** Synchronizes the imperative fast row pool after Lit commits a render. */
  syncFastPool(focusRow: number): void {
    if (!this.#usingFastPool) {
      this.#fastPool?.detach();
      return;
    }
    const layer = this.scroll.body?.querySelector<HTMLElement>('.virtual-pool-layer');
    if (!layer) return;
    this.#getFastPool().sync(layer, this.viewport.virtualRange(), (index) => this.viewport.displayOffset(index), false, focusRow);
  }

  /** Synchronizes the imperative fast row pool directly during native scroll without a Lit re-render. */
  syncFastPoolOnScroll(): boolean {
    if (!this.#usingFastPool) return false;
    const layer = this.scroll.body?.querySelector<HTMLElement>('.virtual-pool-layer');
    if (!layer) return false;
    const range = this.viewport.virtualRange();
    if (!this.#canUseFastPool(range)) return false;
    this.#getFastPool().sync(layer, range, (index) => this.viewport.displayOffset(index), true);
    return true;
  }

  /** Patches one mounted plain-text cell in O(1) without running a full body template diff. */
  patchCellText(rowPosition: number, columnId: string, text: string, title?: string, align?: string): boolean {
    if (this.#fastPool?.patchCellText(rowPosition, columnId, text, title, align)) return true;
    // Lit-managed cells cache data-align in their AttributePart, so let the caller schedule a render.
    if (align !== undefined) return false;
    const key = `${rowPosition}:${columnId}`;
    const handle = this.#cellHandles.get(key);
    if (!handle || !handle.node.isConnected) {
      this.#cellHandles.delete(key);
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
    let ok = this.#usingFastPool && Boolean(this.#fastPool?.patchSelectionInPlace());
    if (!ok) {
      const body = this.scroll.body;
      if (!body) return false;
      const count = this.model.displayCount;
      const rows = body.querySelectorAll<HTMLElement>('[part~="row"][data-visible-index]');
      if (rows.length === 0 && count > 0) return false;
      const selectedKeys = this.host.selectedKeys;
      for (let index = 0; index < rows.length; index += 1) {
        const rowEl = rows[index]!;
        const pos = Number(rowEl.dataset['visibleIndex']);
        const item = this.model.displayItemAt(pos);
        if (!item || item.kind !== 'row') return false;
        const checked = arrayHasKey(selectedKeys, item.key);
        rowEl.setAttribute('aria-selected', checked ? 'true' : 'false');
        const input = rowEl.firstElementChild?.querySelector<HTMLInputElement>('input');
        if (input) {
          input.checked = checked;
          input.indeterminate = false;
        }
      }
      ok = true;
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
    return ok;
  }

  #renderCellValue(column: DataGridColumn<Row>, row: Row): unknown {
    const value = columnValue(column, row);
    return callerFormatted(column.formatter, [value, row], () => safeText(value));
  }

  #cellAlignment(column: DataGridColumn<Row>, row: Row): NonNullable<DataGridColumn['align']> {
    const own = column.cellAlign ? callerFormatted(column.cellAlign, [row], () => undefined) : undefined;
    return isCellAlignment(own) ? own : column.align ?? 'start';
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
    const selection = this.model.selectionEnabled ? this.selection.stateFor(item) : undefined;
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
        aria-selected=${selection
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
        ${selection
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
            const pin = normalizePinSide(this.host.getColumnPin(id));
            const expand = columnPosition === 0 ? this.#renderExpandButton(item, column) : nothing;
            const content = editing?.editor
              ? editing.editor
              : columnPosition === 0 && this.model.selectionEnabled
                ? html`<span class="row-label" id=${`row-${rowPosition}-label`}>${this.#renderCellContent(column, item.row, rowPosition, id)}</span>`
                : this.#renderCellContent(column, item.row, rowPosition, id);
            const cellBody = expand === nothing && !pin
              ? content
              : html`${expand}${content}${pin ? html`<span part="pin-indicator" aria-hidden="true"></span>` : nothing}`;
            return html`<div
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
              data-align=${this.#cellAlignment(column, item.row)}
              data-pin=${pin || nothing}
              title=${callerFormattedOptionalText(column.cellTitle, [item.row], () => undefined) || nothing}
              style=${styleMap(this.tracks.columnStyle(column, id))}
            >${cellBody}</div>`;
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
      this.#grouping.ensure();
      // Also what a server render and a failed module load show.
      return html`<div part="group-row" role="row" aria-rowindex=${ariaRowIndex} aria-level=${item.depth + 1} ?data-virtual-pooled=${pooled !== undefined} style=${styleMap(pooled ? { transform: `translate3d(0, ${pooled.visualY}px, 0)` } : {})}><div part="group-value" role="gridcell" aria-colspan=${this.model.ariaColumnCount}>${safeText(item.value)}</div></div>`;
    }
    return this.#renderGroupRowImpl(
      {
        host: this.host,
        services: this.services,
        cursor: this.cursor,
        model: this.model,
        selection: this.selection,
        cells: this.cells,
        utils: GROUP_ROW_UTILS,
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

  renderBodyContent(): TemplateResult | typeof nothing {
    // Keep rows under the loading overlay so a stale failure never flashes beneath the spinner.
    if (this.host.error && !this.host.loading) {
      this.#usingFastPool = false;
      if (!this.#renderErrorRowImpl) {
        this.#errorState.ensure();
        // Also what a server render and a failed module load show.
        return html`<div role="row" aria-rowindex="2" part="error-row"><div part="error-cell" role="gridcell" aria-colspan=${this.model.ariaColumnCount}>${this.host.errorHeading ?? this.services.localize('tableLoadFailed')}</div></div>`;
      }
      return this.#renderErrorRowImpl(html, css, this.host, this.services, this.model.ariaColumnCount, this.#onErrorRetry);
    }
    if (this.host.columns.length === 0 || this.model.visibleColumns.length === 0) {
      this.#usingFastPool = false;
      return html`
        <div role="row" aria-rowindex="2">
          <div part="empty" role="gridcell" aria-colindex="1">
            <slot name="empty">${this.services.localize('noColumns')}</slot>
          </div>
        </div>
      `;
    }
    if (this.model.canonicalRootRows.length === 0) {
      this.#usingFastPool = false;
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
    if (this.model.displayCount === 0) {
      this.#usingFastPool = false;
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
    const window = this.viewport.virtualRange();
    if (this.#canUseFastPool(window)) {
      this.#usingFastPool = true;
      this.#poolSize = 0;
      if (this.#cellHandles.size > 0) this.#cellHandles.clear();
      return html`<div class="virtual-pool-layer" role="none"></div><div
        class="virtual-sizer"
        aria-hidden="true"
        style=${styleMap({ height: `${window.sizerHeight}px` })}
      ></div>`;
    }
    this.#usingFastPool = false;
    if (!window.virtualized) {
      const allItems = this.model.displayItems;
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

    // Only the mounted window materializes display rows; detail panels are the one feature whose
    // offsets depend on every row.
    const detailOffsets = this.host.rowDetail ? this.viewport.detailRowOffsets(this.model.displayItems) : undefined;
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
        const item = this.model.displayItemAt(rowPos);
        const allowPin = !activeIsEditor || (rowPos >= window.start && rowPos < window.end);
        if (
          allowPin &&
          Number.isInteger(slotIndex) &&
          slotIndex >= 0 &&
          Number.isInteger(rowPos) &&
          rowPos >= 0 &&
          item &&
          (this.cursor.row === rowPos || active.matches(ROW_CONTROL)) &&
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
      this.#poolSize = minEvenPool;
    } else if (this.#poolSize > minEvenPool + 12) {
      this.#poolSize = minEvenPool;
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
      const item = this.model.displayItemAt(rowPosition)!;
      const ariaRowIndex = 2 + rowPosition + (detailOffsets?.[rowPosition] ?? 0);
      const visualY = this.viewport.displayOffset(rowPosition) - window.renderOffset;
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
            ? html`<div part="footer-cell" role="gridcell" aria-colindex="1" data-selection-cell></div>`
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
      : Math.max(1, this.host.pageCount);
    const next = finiteInteger(requested, this.model.safePage, 1, last);
    this.host.page = next;
    this.services.emit('lr-page-change', pageDetail(next, this.model.safePageSize));
  }

  onPageSizeChange = (event: Event): void => {
    const control = valueControl(event.currentTarget);
    if (!control) return;
    const { page, pageSize, paginate } = this.host;
    const requestedSize = finiteCount(Number(control.value));
    const detail = pageDetail(1, requestedSize);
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
    this.host.page = 1;
    this.services.emit('lr-page-change', pageDetail(1, this.model.safePageSize));
  };

  renderPager(): TemplateResult | typeof nothing {
    if (!this.host.paginate) return nothing;
    return this.#pagerSheet.ready ? renderPager(this) : nothing;
  }
}
