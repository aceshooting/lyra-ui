import type { PropertyValues } from 'lit';
import { containsNestedInteractive } from '../../../internal/nested-interactive.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { ColumnResizePointerSession, columnResizeKeyboardWidth, columnResizePointerWidth } from '../../../internal/column-resize.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { finiteInteger, finiteRange } from '../../../internal/numbers.js';
import { columnId } from './data-grid-processing.js';
import type { DataGridColumn, DataGridSortingState } from './data-grid-types.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import {
  DATA_GRID_DRAG_TYPE,
  freezeSnapshot,
  isElementValue,
  humanizeIdentifier,
  normalizePinSide,
  type ResizeSession,
  type ColumnDragSession,
} from './data-grid-support.js';
import type { GridHost, DataGridProjection, GridServices, GridScroll, GridFocus, GridColumnState } from './data-grid-projection.js';
import type { DataGridViewport } from './data-grid-viewport.js';

const HEADER_CONTROL_SELECTOR =
  '[part="filter-panel"], [part="column-menu"], [part="resize-handle"]';

/** Resolves the shared column tracks and owns drag and resize sessions. */
export class DataGridColumns<Row> {
  constructor(
    private readonly host: GridHost<Row>,
    private readonly services: GridServices<Row>,
    private readonly settings: GridColumnState,
    private readonly scroll: GridScroll,
    private readonly cursor: GridFocus<Row>,
    private readonly model: DataGridProjection<Row>,
    private readonly viewport: DataGridViewport<Row>,
  ) {}

  private resizeSession?: ResizeSession;
  readonly #resizePointer = new ColumnResizePointerSession(
    (event) => this.onResizeMove(event),
    (event) => this.onResizeEnd(event),
    (event) => this.#onResizeCancel(event),
  );
  dragSession?: ColumnDragSession;
  #dragSequence = 0;

  renderedColumnElements(
    columnId: string,
    role?: 'columnheader'
  ): HTMLElement[] {
    const prefix = role ? `[role="${role}"]` : '';
    const ownerCss = this.host.ownerDocument.defaultView?.CSS;
    const escape = ownerCss?.escape;
    if (typeof escape === 'function') {
      try {
        return [
          ...this.host.renderRoot.querySelectorAll<HTMLElement>(
            `${prefix}[data-column-id="${escape.call(ownerCss, columnId)}"]`
          ),
        ];
      } catch {
        // If CSS.escape is missing or broken, scan for an exact match to keep caller IDs out of
        // selectors.
      }
    }
    return [
      ...this.host.renderRoot.querySelectorAll<HTMLElement>(
        `${prefix}[data-column-id]`
      ),
    ].filter((element) => element.getAttribute('data-column-id') === columnId);
  }

  setColumnWidth(
    columnIdValue: string,
    width: number,
    emit: boolean,
    finished = true
  ): void {
    const entry = this.model.columnIndex.get(columnIdValue);
    if (!entry) return;
    const { minimum, maximum } = this.boundsFor(entry.column);
    const safeWidth = finiteRange(width, minimum, minimum, maximum);
    const next = new Map(this.settings.widths);
    next.set(columnIdValue, safeWidth);
    this.settings.widths = next;
    if (emit)
      this.services.emit(
        'lr-column-resize',
        Object.freeze({
          columnId: columnIdValue,
          columnKey: columnIdValue,
          width: safeWidth,
          finished,
        })
      );
  }

  #naturalInputs?: readonly unknown[];

  #geometryInputs(): readonly unknown[] {
    return [this.model.visibleColumns, this.settings.widths, this.viewport.measuredBodyWidth,
      this.model.selectionEnabled, this.viewport.currentFont(), this.model.epoch,
      this.model.processedRows, this.estimatedColumnWidth({} as DataGridColumn<Row>, '')];
  }

  #sameGeometry(left: readonly unknown[] | undefined, right: readonly unknown[]): boolean {
    return left?.length === right.length && left.every((input, index) => Object.is(input, right[index]));
  }

  #needsResolvedTrackSync(): boolean {
    const columns = this.model.visibleColumns;
    return columns.length > 50 || columns.some(({ id }) => normalizePinSide(this.host.getColumnPin(id)) !== false);
  }

  get gridTemplate(): string {
    if (this.#needsResolvedTrackSync()) {
      const inputs = this.#geometryInputs();
      if (this.model.visibleColumns.length > 50 && this.#resolvedWidths &&
          this.#sameGeometry(this.#resolvedInputs, inputs)) {
        return this.model.memoize('resolvedGridTemplate', [this.#resolvedWidths, this.model.selectionEnabled], () => {
          const tracks = this.#resolvedWidths!.map(width => `${width}px`);
          if (this.model.selectionEnabled) tracks.unshift('var(--lr-icon-button-size)');
          return tracks.join(' ');
        });
      }
      this.#naturalInputs = inputs;
    }
    return this.model.memoize('gridTemplate', [this.model.visibleColumns, this.settings.widths, this.model.selectionEnabled], () => this.#computeGridTemplate());
  }

  #computeGridTemplate(): string {
    const columns = this.model.visibleColumns.map(({ column, id }) => {
      const bounds = this.boundsFor(column);
      const width = this.settings.widths.get(id) ?? column.width;
      if (width !== undefined && Number.isFinite(width) && width > 0)
        return `${finiteRange(
          width,
          bounds.minimum,
          bounds.minimum,
          bounds.maximum
        )}px`;
      const minimum =
        bounds.minimum > 0
          ? `${bounds.minimum}px`
          : Number.isFinite(column.maxWidth) && column.maxWidth! > 0
          ? '0px'
          : 'var(--lr-size-7rem)';
      const maximum =
        Number.isFinite(column.maxWidth) && column.maxWidth! > 0
          ? `${bounds.maximum}px`
          : `${finiteRange(column.flex ?? 1, 1, 0)}fr`;
      return `minmax(${minimum}, ${maximum})`;
    });
    if (this.model.selectionEnabled) columns.unshift('var(--lr-icon-button-size)');
    return columns.length > 0
      ? columns.join(' ')
      : 'minmax(var(--lr-size-7rem), 1fr)';
  }

  /** Row floor derived from the column definitions alone. Header and rows are separate grids, so a
   *  floor measured from one row's text would resize that row's flexible tracks only. */
  get gridMinInlineSize(): string {
    return this.model.memoize('gridMinInlineSize', [this.model.visibleColumns, this.settings.widths, this.model.selectionEnabled], () => {
      let pixels = 0;
      let fallbacks = this.model.visibleColumns.length === 0 ? 1 : 0;
      for (const { column, id } of this.model.visibleColumns) {
        const bounds = this.boundsFor(column);
        const width = this.settings.widths.get(id) ?? column.width;
        if (width !== undefined && Number.isFinite(width) && width > 0)
          pixels += finiteRange(width, bounds.minimum, bounds.minimum, bounds.maximum);
        else if (Number.isFinite(column.maxWidth) && column.maxWidth! > 0) pixels += bounds.maximum;
        else if (bounds.minimum > 0) pixels += bounds.minimum;
        else fallbacks += 1;
      }
      const selection = this.model.selectionEnabled ? ' + var(--lr-icon-button-size)' : '';
      return `calc(${pixels}px + ${fallbacks} * var(--lr-size-7rem)${selection})`;
    });
  }

  #resolvedWidths?: readonly number[];
  #resolvedInputs?: readonly unknown[];

  /** CSS resolves fractional, flexible and content-constrained tracks; offsets use that same layout. */
  syncWidths(): void {
    const columns = this.model.visibleColumns;
    if (
      columns.length <= 50 &&
      !columns.some(({ id }) => normalizePinSide(this.host.getColumnPin(id)) !== false)
    ) {
      this.#resolvedInputs = undefined;
      return;
    }
    const inputs = this.#geometryInputs();
    if (this.#sameGeometry(this.#resolvedInputs, inputs)) return;
    // Allocation can change after rendering; restore natural tracks before measuring again.
    if (!this.#sameGeometry(this.#naturalInputs, inputs)) {
      this.viewport.queueRemeasure();
      return;
    }
    const row = this.host.renderRoot.querySelector<HTMLElement>('[part~="row"]') ??
      this.host.renderRoot.querySelector<HTMLElement>('[part="header"]');
    const owner = this.host.ownerDocument.defaultView;
    if (!row || typeof owner?.getComputedStyle !== 'function') return;
    let tracks: number[];
    try {
      tracks = owner.getComputedStyle(row).gridTemplateColumns.split(/\s+/u).map(value => Number.parseFloat(value));
    } catch { return; }
    const widths = this.model.selectionEnabled ? tracks.slice(1) : tracks;
    if (widths.length !== columns.length || widths.some(width => !Number.isFinite(width) || width < 0)) return;
    this.#resolvedInputs = inputs;
    const unchanged = this.#resolvedWidths?.length === widths.length &&
      this.#resolvedWidths.every((width, index) => Math.abs(width - widths[index]!) < 0.01);
    if (!unchanged) this.#resolvedWidths = widths;
    // Recompute offsets on width changes. Windowed grids over 50 columns also switch to resolved
    // tracks once the measurements match current inputs.
    if (!unchanged || columns.length > 50) this.viewport.queueRemeasure();
  }

  get #columnLayout() {
    const columns = this.model.visibleColumns;
    const estimate = this.estimatedColumnWidth({} as DataGridColumn<Row>, '');
    return this.model.memoize('columnLayout', [columns, this.settings.widths, estimate, this.model.selectionEnabled, this.#resolvedWidths], () => {
      const offsets = [0];
      const positions = new Map<string, number>();
      const pins = new Map<string, number>();
      const pinned: number[] = [];
      let left = 0;
      let right = 0;
      columns.forEach(({ column, id }, position) => {
        positions.set(id, position);
        const width = this.#resolvedWidths?.[position] ?? this.estimatedColumnWidth(column, id);
        offsets.push(offsets[position]! + width);
        if (normalizePinSide(this.host.getColumnPin(id)) === 'left') {
          pins.set(id, left); left += width; pinned.push(position);
        }
      });
      for (let index = columns.length - 1; index >= 0; index -= 1) {
        const { column, id } = columns[index]!;
        if (normalizePinSide(this.host.getColumnPin(id)) === 'right') {
          pins.set(id, right); right += this.#resolvedWidths?.[index] ?? this.estimatedColumnWidth(column, id); pinned.push(index);
        }
      }
      return { offsets, positions, pins, pinned };
    });
  }

  /** Keep complete CSS tracks while mounting only cells intersecting the inline viewport. */
  get windowColumns() {
    const columns = this.model.visibleColumns;
    if (columns.length <= 50) {
      return this.model.memoize('windowColumnsAll', [columns], () =>
        columns.map((entry, position) => ({ ...entry, position }))
      );
    }
    const layout = this.#columnLayout;
    const at = (offset: number): number => {
      let low = 0; let high = columns.length - 1;
      while (low < high) {
        const middle = (low + high) >>> 1;
        if (layout.offsets[middle + 1]! <= offset) low = middle + 1;
        else high = middle;
      }
      return low;
    };
    const start = Math.max(0, at(this.scroll.inlineOffset) - 2);
    const end = Math.min(columns.length, at(this.scroll.inlineOffset + (this.viewport.measuredBodyWidth || 1120)) + 3);
    const positions = new Set(layout.pinned);
    positions.add(this.cursor.column);
    if (this.model.selectionEnabled || this.host.childRows || this.host.rowDetail) positions.add(0);
    for (const activeId of [this.settings.filterId, this.settings.menuId, this.settings.resizeId]) {
      const activePosition = activeId ? layout.positions.get(activeId) : undefined;
      if (activePosition !== undefined) positions.add(activePosition);
    }
    for (let index = start; index < end; index += 1) positions.add(index);
    return [...positions].sort((a, b) => a - b).flatMap(position => {
      const entry = columns[position];
      return entry ? [{ ...entry, position }] : [];
    });
  }

  /** Physical header/footer translation derived from the body's normalized logical inline offset. */
  get bodyScrollTranslation(): string {
    const logical = finiteRange(
      this.scroll.inlineOffset,
      0,
      0,
      Number.MAX_SAFE_INTEGER
    );
    if (logical === 0) return '0px';
    const physical = this.services.effectiveDirection === 'rtl' ? logical : -logical;
    return `${physical}px`;
  }

  columnStyle(
    column: DataGridColumn<Row>,
    id: string
  ): Record<string, string> {
    const cache = this.model.memoize('columnStyles', [this.#columnLayout, this.model.selectionEnabled], () => new Map<string, Record<string, string>>());
    const cached = cache.get(id);
    if (cached) return cached;
    const side = normalizePinSide(this.host.getColumnPin(id));
    const pinOffset = side ? this.pinOffset(id, side) : 0;
    const style = {
      'grid-column': String((this.#columnLayout.positions.get(id) ?? 0) + 1 + (this.model.selectionEnabled ? 1 : 0)),
      ...(side ? { '--pin-offset': `${pinOffset}px` } : {}),
      ...(Number.isFinite(column.width) &&
      column.width! > 0 &&
      !this.settings.widths.has(id)
        ? { '--column-authored-width': `${column.width}px` }
        : {}),
    };
    cache.set(id, style);
    return style;
  }

  estimatedColumnWidth(
    column: DataGridColumn<Row>,
    id: string
  ): number {
    const { minimum, maximum } = this.boundsFor(column);
    const explicit = this.settings.widths.get(id) ?? column.width;
    if (explicit !== undefined && Number.isFinite(explicit) && explicit > 0)
      return finiteRange(explicit, Math.max(112, minimum), minimum, maximum);
    if (!this.viewport.measuring) this.viewport.columnEstimate = undefined;
    this.viewport.columnEstimate ??= resolveCssTokenLength(this.viewport.computedToken('--lr-size-7rem'), { host: this.host }) ?? 112;
    return finiteRange(
      this.viewport.columnEstimate,
      Math.max(112, minimum),
      minimum,
      maximum
    );
  }

  boundsFor(column: DataGridColumn<Row>): {
    readonly minimum: number;
    readonly maximum: number;
  } {
    const minimum = finiteRange(column.minWidth ?? 0, 0, 0);
    const authoredMaximum = finiteRange(
      column.maxWidth ?? Number.MAX_SAFE_INTEGER,
      Number.MAX_SAFE_INTEGER,
      0
    );
    return Object.freeze({ minimum, maximum: Math.max(minimum, authoredMaximum) });
  }

  private pinOffset(id: string, _side: 'left' | 'right'): number {
    return this.#columnLayout.pins.get(id) ?? 0;
  }

  labelFor(column: DataGridColumn<Row>, id: string): string {
    // A blank label must not leave the keyboard-focusable columnheader unnamed.
    return column.label !== undefined && column.label.trim().length > 0
      ? column.label
      : humanizeIdentifier(column.field ?? id, this.services.effectiveLocale);
  }

  isSortable(column: DataGridColumn<Row>): boolean {
    return column.sortable !== false && Boolean(column.field || column.value);
  }

  sortFor(id: string): {
    state: DataGridSortingState[number] | undefined;
    index: number;
  } {
    const index = this.host.sort.findIndex((item) => item.id === id);
    return { state: index >= 0 ? this.host.sort[index] : undefined, index };
  }

  activateSort(id: string, additive: boolean): void {
    const entry = this.model.columnIndex.get(id);
    if (!entry || !this.isSortable(entry.column)) return;
    const currentSort = this.host.sort;
    const existing = this.sortFor(id).state;
    const descendingFirst = entry.column.sortDescFirst ?? this.host.sortDescFirst;
    let replacement: DataGridSortingState[number] | undefined;
    if (!existing) replacement = { id, desc: descendingFirst };
    else if (existing.desc === descendingFirst)
      replacement = { id, desc: !descendingFirst };
    else if (this.host.withoutSortRemoval)
      replacement = { id, desc: descendingFirst };

    // Additive sorting preserves existing priority and appends new columns.
    const kept = replacement;
    let next: DataGridSortingState[number][];
    if (additive && existing && kept) next = this.host.sort.map((item) => (item.id === id ? kept : item));
    else {
      next = additive ? this.host.sort.filter((item) => item.id !== id) : [];
      if (kept) next.push(kept);
    }
    const limit = this.services.sortLimit;
    if (limit > 0 && next.length > limit)
      next = next.slice(next.length - limit);
    const proposedSort = freezeSnapshot(
      next.map((item) => Object.freeze({ ...item }))
    );
    const requestEvent = this.services.emit(
      'lr-sort-request',
      Object.freeze({ sort: proposedSort }),
      { cancelable: true }
    );
    // Listener changes to connection, columns or sort invalidate this proposal.
    if (requestEvent.defaultPrevented || !this.host.isConnected || this.model.columnIndex.get(id) !== entry || this.host.sort !== currentSort) return;
    const previousPage = this.host.page;
    this.host.sort = next;
    this.host.page = 0;
    this.services.emit('lr-sort-change', Object.freeze({ sort: proposedSort }));
    this.model.emitPageReset(previousPage);
  }

  isHeaderControlEvent(event: Event): boolean {
    const header = event.currentTarget;
    if (containsNestedInteractive(event, header)) return true;
    for (const target of event.composedPath()) {
      if (target === header) return false;
      if (isElementValue(target) && target.matches(HEADER_CONTROL_SELECTOR)) return true;
    }
    return false;
  }

  moveColumn(id: string, delta: number, emitUserEvent: boolean): void {
    const order = this.model.orderedColumns.map((entry) => entry.id);
    const from = order.indexOf(id);
    if (from < 0) return;
    const to = finiteInteger(from + delta, from, 0, order.length - 1);
    if (from === to) return;
    order.splice(from, 1);
    order.splice(to, 0, id);
    this.host.columnOrder = order;
    if (emitUserEvent)
      this.services.emit(
        'lr-column-move',
        Object.freeze({
          columnOrder: freezeSnapshot(order),
          columnId: id,
          finished: true,
        })
      );
  }

  canMove(id: string): boolean {
    const entry = this.model.columnIndex.get(id);
    return Boolean(entry && (this.host.reorderable || entry.column.movable));
  }

  #canResize(id: string): boolean {
    const entry = this.model.columnIndex.get(id);
    return Boolean(entry && (this.host.resizable || entry.column.resizable));
  }

  onDragStart(event: DragEvent, id: string): void {
    if (this.isHeaderControlEvent(event)) {
      event.preventDefault();
      return;
    }
    const entry = this.model.columnIndex.get(id);
    if (!entry || !this.canMove(id) || !event.dataTransfer) {
      event.preventDefault();
      return;
    }
    const token = `${++this.#dragSequence}:${id}`;
    this.dragSession = Object.freeze({ sourceId: id, token });
    event.dataTransfer.setData(DATA_GRID_DRAG_TYPE, token);
    event.dataTransfer.setData('text/plain', id);
    event.dataTransfer.effectAllowed = 'move';
    this.settings.dragGhost = this.labelFor(entry.column, id);
    const { clientX, clientY } = event;
    void this.host.updateComplete.then(() => this.positionDragGhost(clientX, clientY));
  }

  /** Places the drag preview at the pointer, clamped inside the grid box so the grid's own
   *  clipping and any clipping ancestor never cut it off. */
  positionDragGhost(clientX: number, clientY: number): void {
    const ghost = this.host.renderRoot.querySelector<HTMLElement>('[part="drag-ghost"]');
    const box = ghost?.parentElement;
    if (!ghost || !box) return;
    const bounds = box.getBoundingClientRect();
    const maxX = Math.max(0, box.clientWidth - ghost.offsetWidth);
    const maxY = Math.max(0, box.clientHeight - ghost.offsetHeight);
    const x = finiteRange(clientX - bounds.left - box.clientLeft, 0, 0, maxX);
    const y = finiteRange(clientY - bounds.top - box.clientTop, 0, 0, maxY);
    ghost.style.translate = `${x}px ${y}px`;
  }

  onDrop(event: DragEvent, targetId: string): void {
    event.preventDefault();
    const session = this.dragSession;
    const token = event.dataTransfer?.getData(DATA_GRID_DRAG_TYPE);
    const sourceId = session?.sourceId;
    this.dragSession = undefined;
    this.settings.dragGhost = '';
    if (
      !session ||
      token !== session.token ||
      !sourceId ||
      sourceId === targetId ||
      !this.canMove(sourceId) ||
      !this.canMove(targetId)
    )
      return;
    const order = this.model.orderedColumns.map((entry) => entry.id);
    const source = order.indexOf(sourceId);
    const target = order.indexOf(targetId);
    if (source < 0 || target < 0) return;
    order.splice(source, 1);
    order.splice(target, 0, sourceId);
    this.host.columnOrder = order;
    this.services.emit(
      'lr-column-move',
      Object.freeze({
        columnOrder: freezeSnapshot(order),
        columnId: sourceId,
        finished: true,
      })
    );
  }

  onResizeStart(event: PointerEvent, id: string): void {
    if (event.button !== 0 || !Number.isFinite(event.clientX)) return;
    const entry = this.model.columnIndex.get(id);
    if (!entry || !this.#canResize(id)) return;
    this.#resizePointer.stop();
    if (this.resizeSession?.moved) this.#restoreResizeSession(this.resizeSession, true);
    const header = this.renderedColumnElements(id, 'columnheader')[0];
    this.resizeSession = {
      columnId: id,
      startClientX: event.clientX,
      startWidth:
        header?.getBoundingClientRect().width ??
        this.estimatedColumnWidth(entry.column, id),
      initialStateWidth: this.settings.widths.get(id),
      pointerId: event.pointerId,
      moved: false,
      direction: this.services.effectiveDirection,
    };
    this.settings.resizeId = id;
    this.#resizePointer.start(event, event.currentTarget as HTMLElement);
    event.preventDefault();
  }

  private onResizeMove(event: PointerEvent): void {
    const session = this.resizeSession;
    if (!session || event.pointerId !== session.pointerId) return;
    if (!this.#canResize(session.columnId)) {
      this.#resizePointer.stop();
      this.resizeSession = undefined;
      this.settings.resizeId = undefined;
      if (session.moved) this.#restoreResizeSession(session, true);
      return;
    }
    const { minimum, maximum } = this.boundsFor(this.model.columnIndex.get(session.columnId)!.column);
    this.setColumnWidth(
      session.columnId,
      columnResizePointerWidth(session.startWidth, session.startClientX, event.clientX, session.direction === 'rtl', minimum, maximum),
      true,
      false
    );
    session.moved = true;
  }

  #takeResizeSession(event: PointerEvent): ResizeSession | undefined {
    const session = this.resizeSession;
    if (!session || event.pointerId !== session.pointerId) return undefined;
    this.resizeSession = undefined;
    this.settings.resizeId = undefined;
    this.#resizePointer.stop();
    return session;
  }

  #restoreResizeSession(session: ResizeSession, emit: boolean): void {
    const next = new Map(this.settings.widths);
    if (session.initialStateWidth === undefined) next.delete(session.columnId);
    else next.set(session.columnId, session.initialStateWidth);
    this.settings.widths = next;
    if (emit) {
      this.services.emit(
        'lr-column-resize',
        Object.freeze({
          columnId: session.columnId,
          columnKey: session.columnId,
          width: session.startWidth,
          finished: false,
        })
      );
    }
  }

  private onResizeEnd(event: PointerEvent): void {
    const session = this.#takeResizeSession(event);
    if (!session || !session.moved) return;
    if (!this.#canResize(session.columnId)) {
      if (session.moved) this.#restoreResizeSession(session, true);
      return;
    }
    const width = this.settings.widths.get(session.columnId) ?? session.startWidth;
    const before = this.settings.widths;
    // A veto discards the preview. Listener-written widths take precedence. Detachment or revoked
    // resizing cancels the commit.
    let outcome: 'vetoed' | 'committed' | 'superseded' = 'vetoed';
    requestThenCommit({
      requestDetail: Object.freeze({ columnId: session.columnId, columnKey: session.columnId, width }),
      emitRequest: (detail, init: { cancelable: true }) => this.services.emit('lr-column-resize-request', detail, init),
      commit: () => {
        if (this.settings.widths !== before) {
          outcome = 'superseded';
          return;
        }
        if (!this.host.isConnected || !this.#canResize(session.columnId)) return;
        outcome = 'committed';
        this.services.emit('lr-column-resize', Object.freeze({ columnId: session.columnId, columnKey: session.columnId, width, finished: true }));
      },
    });
    if (outcome === 'vetoed') this.#restoreResizeSession(session, this.host.isConnected);
  }

  #onResizeCancel(event: PointerEvent): void {
    const session = this.#takeResizeSession(event);
    if (!session || !session.moved) return;
    this.#restoreResizeSession(session, true);
  }

  /**
   * Keyboard resize, with `<lr-table>`'s step model: Left/Right ±10px (±50px with Shift; swapped
   * under RTL), and on the focused separator itself Home/End jump to the column's minimum/maximum
   * and Enter fits the column to its content, the keyboard form of double-click.
   * Each step is proposed through the cancelable `lr-column-resize-request` before it commits.
   */
  onResizeKey(event: KeyboardEvent, id: string, fromHandle = false): void {
    const entry = this.model.columnIndex.get(id);
    if (!entry || !this.#canResize(id)) return;
    if (shouldIgnoreNavigationKey(event)) return;
    const arrow = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
    // End requires an explicit maximum.
    const jump =
      fromHandle &&
      (event.key === 'Home' || (event.key === 'End' && entry.column.maxWidth !== undefined));
    if (fromHandle && event.key === 'Enter') {
      event.preventDefault();
      if (!isRepeatedActivationKey(event)) this.host.autoSizeColumn(id);
      return;
    }
    if (!arrow && !jump) return;
    event.preventDefault();
    const { minimum, maximum } = this.boundsFor(entry.column);
    // Start from the rendered width because auto sizing can differ from the 7rem estimate.
    const current = this.settings.widths.get(id) ?? this.#renderedColumnWidth(id) ?? this.estimatedColumnWidth(entry.column, id);
    const width = columnResizeKeyboardWidth(event, current, minimum, maximum, this.services.effectiveDirection === 'rtl', fromHandle);
    if (width === undefined) return;
    const before = this.settings.widths;
    requestThenCommit({
      requestDetail: Object.freeze({ columnId: id, columnKey: id, width }),
      emitRequest: (detail, init: { cancelable: true }) => this.services.emit('lr-column-resize-request', detail, init),
      commit: () => {
        // Discard a stale step after listener writes, disconnection or revoked resizing.
        if (this.settings.widths !== before || !this.host.isConnected || !this.#canResize(id)) return;
        this.setColumnWidth(id, width, true, true);
      },
    });
  }

  #renderedColumnWidth(id: string): number | undefined {
    const width = this.renderedColumnElements(id, 'columnheader')[0]?.getBoundingClientRect().width;
    return width !== undefined && Number.isFinite(width) && width > 0 ? width : undefined;
  }

  /** The render binds a separator's value from the stored or declared width, or a 7rem estimate.
   *  For an auto-sized column, report the rendered width instead, as `<lr-table>` does. */
  syncResizeHandleValues(): void {
    // Batch reads before writes to avoid forced style recalculation.
    const updates: Array<readonly [HTMLElement, number]> = [];
    for (const handle of this.host.renderRoot.querySelectorAll<HTMLElement>('[part="resize-handle"]')) {
      const header = handle.closest<HTMLElement>('[role="columnheader"][data-column-id]');
      const id = header?.getAttribute('data-column-id');
      if (!header || !id || this.settings.widths.has(id)) continue;
      const entry = this.model.columnIndex.get(id);
      if (!entry || entry.column.width !== undefined) continue;
      const rendered = header.getBoundingClientRect().width;
      if (!Number.isFinite(rendered) || rendered <= 0) continue;
      updates.push([handle, Math.round(rendered)]);
    }
    for (const [handle, width] of updates) {
      if (handle.getAttribute('aria-valuenow') === String(width)) continue;
      handle.setAttribute('aria-valuenow', String(width));
      handle.setAttribute(
        'aria-valuetext',
        this.services.localize('resizeValuePixels', undefined, {
          value: getNumberFormat(this.services.effectiveLocale).format(width),
        })
      );
    }
  }

  cancelResize(): void {
    if (this.resizeSession?.moved)
      this.#restoreResizeSession(this.resizeSession, false);
    this.#resizePointer.stop();
    this.resizeSession = undefined;
    this.settings.resizeId = undefined;
  }

  reconcileGestures(changed: PropertyValues): void {
    if (
      this.resizeSession &&
      (changed.has('resizable') || changed.has('columns')) &&
      !this.#canResize(this.resizeSession.columnId)
    ) {
      const session = this.resizeSession;
      this.#resizePointer.stop();
      this.resizeSession = undefined;
      this.settings.resizeId = undefined;
      if (session.moved) this.#restoreResizeSession(session, true);
    }
    if (
      this.dragSession &&
      (changed.has('reorderable') || changed.has('columns')) &&
      !this.canMove(this.dragSession.sourceId)
    ) {
      this.dragSession = undefined;
      this.settings.dragGhost = '';
    }
  }

  /** Sizes one column to its rendered header and cell contents. */
  autoSizeColumn(columnIdValue: string): void {
    const cells = this.renderedColumnElements(columnIdValue);
    if (cells.length === 0) return;
    let width = 0;
    for (const cell of cells) width = Math.max(width, cell.scrollWidth);
    const entry = this.model.columnIndex.get(columnIdValue);
    if (!entry) return;
    const { minimum, maximum } = this.boundsFor(entry.column);
    this.setColumnWidth(
      columnIdValue,
      finiteRange(width, minimum, minimum, maximum),
      false,
    );
  }

  /** Sizes every visible column to its rendered contents. */
  autoSizeColumns(): void {
    const widths = new Map<string, number>();
    for (const cell of this.host.renderRoot.querySelectorAll<HTMLElement>('[data-column-id]')) {
      const id = cell.getAttribute('data-column-id');
      if (id === null) continue;
      const previous = widths.get(id);
      widths.set(id, previous === undefined ? cell.scrollWidth : Math.max(previous, cell.scrollWidth));
    }
    if (widths.size === 0) return;
    let next: Map<string, number> | undefined;
    for (const { column, id } of this.model.visibleColumns) {
      const width = widths.get(id);
      if (width === undefined) continue;
      const { minimum, maximum } = this.boundsFor(column);
      next ??= new Map(this.settings.widths);
      next.set(id, finiteRange(width, minimum, minimum, maximum));
    }
    if (next) this.settings.widths = next;
  }

  /** Reserves visible fixed columns and selection controls, then divides the remaining width
   *  proportionally across flexible columns, preserving each column's min/max bounds. */
  sizeColumnsToFit(): void {
    const body = this.scroll.body;
    if (!body || this.model.visibleColumns.length === 0) return;
    const selectionWidth = this.model.selectionEnabled
      ? resolveCssTokenLength(this.viewport.computedToken('--lr-icon-button-size'), {
          host: this.host,
        }) ?? 0
      : 0;
    const visible = this.model.visibleColumns;
    const flexible = visible.filter(
      ({ column }) => finiteRange(column.flex ?? 1, 1, 0) > 0,
    );
    if (flexible.length === 0) return;
    const measuredWidths = new Map(
      [...this.host.renderRoot.querySelectorAll<HTMLElement>('[role="columnheader"][data-column-id]')]
        .map((header) => [
          header.dataset['columnId'],
          resolveCssTokenLength(
            this.host.ownerDocument.defaultView?.getComputedStyle(header).width ?? '',
            { host: this.host },
          ) ?? 0,
        ] as const),
    );
    const fixedWidth = visible.reduce((total, { column, id }) => {
      if (finiteRange(column.flex ?? 1, 1, 0) > 0) return total;
      const bounds = this.boundsFor(column);
      const explicit = this.settings.widths.get(id) ?? column.width;
      const fallback = explicit !== undefined && explicit > 0
        ? this.estimatedColumnWidth(column, id)
        : Number.isFinite(column.maxWidth) && column.maxWidth! > 0
          ? bounds.maximum
          : bounds.minimum || this.estimatedColumnWidth(column, id);
      return total + finiteRange(measuredWidths.get(id) || fallback, fallback, 0);
    }, 0);
    const available = Math.max(0, body.clientWidth - selectionWidth - fixedWidth);
    const flexValues = flexible.map(({ column }) =>
      finiteRange(column.flex ?? 1, 1, 0),
    );
    const flexScale = flexValues.reduce(
      (largest, value) => Math.max(largest, value),
      0,
    );
    // Positive flex values guarantee a nonzero scale and total. scaledFlex follows flexible in order.
    const scaledFlex = flexValues.map((value) => value / flexScale);
    const totalFlex = scaledFlex.reduce((sum, value) => sum + value, 0);
    const next = new Map(this.settings.widths);
    for (const [index, { column, id }] of flexible.entries()) {
      const share = available * (scaledFlex[index]! / totalFlex);
      const { minimum, maximum } = this.boundsFor(column);
      next.set(id, finiteRange(share, minimum, minimum, maximum));
    }
    this.settings.widths = next;
  }

  /** Reconciles column order, widths, visibility, and pinning with the current definitions. */
  handleColumnsChange(): void {
    const valid = new Set(
      this.host.columns.map((column, index) => columnId(column, index)),
    );
    const natural = [...valid];
    const order = this.host.columnOrder.filter((id) => valid.has(id));
    const orderedIds = new Set(order);
    for (const id of natural) if (!orderedIds.has(id)) order.push(id);
    if (
      this.host.columnOrder.length > 0 &&
      order.join('\u0000') !== this.host.columnOrder.join('\u0000')
    ) {
      this.host.columnOrder = order;
    }
    const widths = [...this.settings.widths].filter(([id]) => valid.has(id));
    const visibility = [...this.settings.visibility].filter(([id]) =>
      valid.has(id),
    );
    const pinning = [...this.settings.pinning].filter(([id]) => valid.has(id));
    if (widths.length !== this.settings.widths.size)
      this.settings.widths = new Map(widths);
    if (visibility.length !== this.settings.visibility.size)
      this.settings.visibility = new Map(visibility);
    if (pinning.length !== this.settings.pinning.size)
      this.settings.pinning = new Map(pinning);
  }
}
