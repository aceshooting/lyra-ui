import type { PropertyValues } from 'lit';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { containsNestedInteractive } from '../../../internal/nested-interactive.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { finiteInteger, finiteRange } from '../../../internal/numbers.js';
import { togglePointerGesture } from '../../../internal/pointer-capture.js';
import { columnId } from './data-grid-processing.js';
import type { DataGridColumn, DataGridSortingState } from './data-grid-types.js';
import type {
  ColumnGestureUtils,
  DataGridColumnGestures,
  columnResizeAriaValues as columnResizeAriaValuesFn,
} from './data-grid-column-gestures.js';
import {
  DATA_GRID_DRAG_TYPE,
  freezeSnapshot,
  isElementValue,
  humanizeIdentifier,
  normalizePinSide,
  type ColumnDragSession,
} from './data-grid-support.js';
import type { GridHost, DataGridProjection, GridServices, GridScroll, GridFocus, GridColumnState } from './data-grid-projection.js';
import { DataGridLazyPart } from './data-grid-lazy-part.js';
import type { DataGridViewport } from './data-grid-viewport.js';

const HEADER_CONTROL_SELECTOR =
  '[part="filter-panel"], [part="column-menu"], [part="resize-handle"]';

const GESTURE_UTILS: ColumnGestureUtils = Object.freeze({
  finiteRange,
  freezeSnapshot,
  formatInteger: (locale: string, value: number) => getNumberFormat(locale).format(value),
  isRepeatedActivationKey,
  shouldIgnoreNavigationKey,
  dragType: DATA_GRID_DRAG_TYPE,
});

const RESIZE_SYNC_KEYS = [
  'columns', 'columnWidths', 'columnOrder', 'columnVisibility',
  'columnPinning', 'resizable', 'size', 'selectable',
] as const;

/** The width a cell needs, with the part of a cut header label that its scroll width leaves out. */
function contentWidth(cell: HTMLElement): number {
  const label = cell.querySelector<HTMLElement>(':scope > .header-label');
  // The scroll width of content that fits leaves out the divider and fractions of a pixel.
  const fitted = Math.ceil(parseFloat(cell.ownerDocument.defaultView?.getComputedStyle(cell).width ?? '')) || 0;
  return Math.max(cell.scrollWidth, fitted) + (label ? label.scrollWidth - label.clientWidth : 0);
}

/** The width each column needs for these cells. A cell that is wider than its content shrinks to it
 *  while all are measured; none grows, so lines keep their breaks and rows their height. */
function contentWidths(cells: Iterable<HTMLElement>): Map<string, number> {
  const released = Array.from(cells, (cell) => {
    const { inlineSize, contain } = cell.style;
    cell.style.inlineSize = 'fit-content';
    // The size containment of fixed-height rows would leave the content out.
    cell.style.contain = 'content';
    return { cell, inlineSize, contain };
  });
  const widths = new Map<string, number>();
  for (const { cell } of released) {
    const id = cell.dataset['columnId']!;
    widths.set(id, Math.max(widths.get(id) ?? 0, contentWidth(cell)));
  }
  for (const { cell, inlineSize, contain } of released) {
    cell.style.inlineSize = inlineSize;
    cell.style.contain = contain;
  }
  return widths;
}

/** Resolves the shared column tracks and coordinates lazily loaded drag and resize gestures. */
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

  #gestures?: DataGridColumnGestures<Row>;
  private readonly loadGestures = (): Promise<typeof import('./data-grid-column-gestures.js')> => import('./data-grid-column-gestures.js');
  #resizeAriaValues?: typeof columnResizeAriaValuesFn;
  /** The code of column resizing and dragging, needed only while one of them is on. */
  readonly #gesturesPart = new DataGridLazyPart({
    load: () => this.loadGestures(),
    connected: () => this.host.isConnected,
    features: () => [this.hasResizableColumns, this.hasMovableColumns],
    arrived: ({ DataGridColumnGestures, columnResizeAriaValues }) => {
      this.#resizeAriaValues = columnResizeAriaValues;
      const gestures = (this.#gestures ??= new DataGridColumnGestures<Row>(
        this.host, this.services, this.settings, this.model, this, GESTURE_UTILS,
      ));
      this.#earlyResize?.(this.host.isConnected);
      // One at a time: a listener of the first resize can take the grid out, which drops the rest.
      while (this.#earlyKeys.length > 0) this.#earlyKeys.shift()!(gestures);
      if (this.host.isConnected) this.services.requestRender();
    },
    missing: () => {
      this.#earlyResize?.(false);
      this.#earlyKeys.length = 0;
    },
  });
  /** A resize pressed before its code arrived; `true` applies it, `false` drops it. */
  #earlyResize?: (apply: boolean) => void;
  /** Resize keys pressed before the gestures arrive; a grid that leaves the document drops them. */
  readonly #earlyKeys: Array<(gestures: DataGridColumnGestures<Row>) => void> = [];

  /** Whether a column can be dragged now; a native drag cannot be started later. */
  get canDrag(): boolean {
    return this.#gestures !== undefined;
  }

  get dragSession(): ColumnDragSession | undefined {
    return this.#gestures?.dragSession;
  }
  set dragSession(value: ColumnDragSession | undefined) {
    if (this.#gestures) this.#gestures.dragSession = value;
  }

  get resizeSession() {
    return this.#gestures?.resizeSession;
  }
  set resizeSession(value) {
    if (this.#gestures) this.#gestures.resizeSession = value;
  }

  get hasResizableColumns(): boolean {
    if (this.host.resizable) return this.model.visibleColumns.length > 0;
    return this.model.memoize('hasResizableColumns', [this.model.visibleColumns], () =>
      this.model.visibleColumns.some(({ column }) => column.resizable === true),
    );
  }

  get hasMovableColumns(): boolean {
    if (this.host.reorderable) return this.model.visibleColumns.length > 0;
    return this.model.memoize('hasMovableColumns', [this.model.visibleColumns], () =>
      this.model.visibleColumns.some(({ column }) => column.movable === true),
    );
  }

  get pendingGesturesLoad(): Promise<void> | undefined {
    return this.#gesturesPart.pending;
  }

  /** Lazily loads column resize/drag gestures only when resizing or reordering is enabled. */
  ensureGestures(requested = false): void {
    this.#gesturesPart.ensure(requested);
  }

  resizeAriaValues(now: number, min: number, max: number): { readonly min: number; readonly max: number; readonly now: number } {
    if (this.#resizeAriaValues) return this.#resizeAriaValues(now, min, max);
    const safeMin = Math.round(min);
    const safeMax = Number.isFinite(max) && max < Number.MAX_SAFE_INTEGER ? Math.round(max) : Math.max(safeMin, Math.round(now));
    return { min: safeMin, max: safeMax, now: Math.round(now) };
  }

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
      this.model.displayVersion, this.estimatedColumnWidth({} as DataGridColumn<Row>, '')];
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
    } else {
      // Discard the old tracks before pooled rows choose their offsets for this render.
      // Small unpinned grids leave flexible widths to CSS and won't measure them again.
      this.#resolvedWidths = undefined;
      this.#resolvedInputs = undefined;
      this.#naturalInputs = undefined;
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
    if (!this.#needsResolvedTrackSync()) return;
    const columns = this.model.visibleColumns;
    const inputs = this.#geometryInputs();
    if (this.#sameGeometry(this.#resolvedInputs, inputs)) return;
    // Allocation can change after rendering; restore natural tracks before measuring again.
    if (!this.#sameGeometry(this.#naturalInputs, inputs)) {
      this.viewport.queueRemeasure();
      return;
    }
    const row = this.host.renderRoot.querySelector<HTMLElement>('[part~="row"]:not([data-pool-abs])') ??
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
    // A dragged header stays mounted, or its dragend never arrives.
    for (const activeId of [this.settings.filterId, this.settings.menuId, this.settings.resizeId, this.dragSession?.sourceId]) {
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

  /** Cumulative pixel offsets when every visible column has an explicit or resolved pixel width. */
  explicitColumnOffsets(): readonly number[] | undefined {
    const columns = this.model.visibleColumns;
    return this.model.memoize('explicitColOffsets', [columns, this.settings.widths, this.#resolvedWidths], () => {
      const offsets = new Array<number>(columns.length + 1);
      offsets[0] = 0;
      for (let index = 0; index < columns.length; index += 1) {
        const { column, id } = columns[index]!;
        const resolved = this.#resolvedWidths?.[index];
        let width: number | undefined = resolved;
        if (width === undefined) {
          const explicit = this.settings.widths.get(id) ?? column.width;
          if (explicit !== undefined && Number.isFinite(explicit) && explicit > 0) {
            const bounds = this.boundsFor(column);
            width = finiteRange(explicit, bounds.minimum, bounds.minimum, bounds.maximum);
          }
        }
        if (width === undefined) return undefined;
        offsets[index + 1] = offsets[index]! + width;
      }
      return offsets;
    });
  }

  /** Hook invoked after inline scroll translation updates so horizontally windowed fast pools sync. */
  onInlineFastPool?: () => void;

  /** Updates header and footer horizontal translation directly via CSSOM for non-windowed grids. */
  syncInlineScrollTranslation(): boolean {
    if (this.model.visibleColumns.length > 50) return false;
    const translation = this.bodyScrollTranslation;
    const root = this.host.renderRoot;
    const header = root.querySelector<HTMLElement>('[part="header"]');
    if (header) header.style.setProperty('--data-grid-scroll-translation', translation);
    const footer = root.querySelector<HTMLElement>('[part="footer-row"]');
    if (footer) footer.style.setProperty('--data-grid-scroll-translation', translation);
    this.onInlineFastPool?.();
    return true;
  }

  get columnStyleCache(): Map<string, Record<string, string>> {
    return this.model.memoize(
      'columnStyles',
      [this.#columnLayout, this.model.selectionEnabled, this.model.visibleColumns.length > 50],
      () => new Map<string, Record<string, string>>(),
    );
  }

  columnStyle(
    column: DataGridColumn<Row>,
    id: string
  ): Record<string, string> {
    const cache = this.columnStyleCache;
    const cached = cache.get(id);
    if (cached) return cached;
    const windowed = this.model.visibleColumns.length > 50;
    const side = normalizePinSide(this.host.getColumnPin(id));
    const pinOffset = side ? this.pinOffset(id, side) : 0;
    const style: Record<string, string> = {};
    if (windowed) {
      style['grid-column'] = String((this.#columnLayout.positions.get(id) ?? 0) + 1 + (this.model.selectionEnabled ? 1 : 0));
    }
    if (side) style['--pin-offset'] = `${pinOffset}px`;
    if (Number.isFinite(column.width) && column.width! > 0 && !this.settings.widths.has(id)) {
      style['--column-authored-width'] = `${column.width}px`;
    }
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
    const sortKey = proposedSort[0]?.id ?? '';
    const sortDir: 'asc' | 'desc' = proposedSort[0]?.desc ? 'desc' : 'asc';
    const requestEvent = this.services.emit(
      'lr-sort-request',
      Object.freeze({ phase: 'request' as const, sort: proposedSort, sortKey, sortDir }),
      { cancelable: true }
    );
    // Listener changes to connection, columns or sort invalidate this proposal.
    if (requestEvent.defaultPrevented || !this.host.isConnected || this.model.columnIndex.get(id) !== entry || this.host.sort !== currentSort) return;
    const previousPage = this.host.page;
    this.host.sort = next;
    this.host.page = 1;
    this.services.emit('lr-sort-change', Object.freeze({ phase: 'commit' as const, sort: proposedSort, sortKey, sortDir }));
    this.model.emitPageReset(previousPage);
  }

  isHeaderControlEvent(event: Event): boolean {
    const header = event.currentTarget;
    if (containsNestedInteractive(event, header)) return true;
    // The header is the listener's own element, so it is always on the path.
    const path = event.composedPath();
    return path.slice(0, path.indexOf(header!))
      .some((target) => isElementValue(target) && target.matches(HEADER_CONTROL_SELECTOR));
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

  canResize(id: string): boolean {
    const entry = this.model.columnIndex.get(id);
    return Boolean(entry && (this.host.resizable || entry.column.resizable));
  }

  onDragStart(event: DragEvent, id: string): void {
    if (!this.#gestures) {
      event.preventDefault();
      return;
    }
    this.#gestures.onDragStart(event, id);
  }

  positionDragGhost(clientX: number, clientY: number): void {
    this.#gestures?.positionDragGhost(clientX, clientY);
  }

  onDrop(event: DragEvent, targetId: string): void {
    this.#gestures?.onDrop(event, targetId);
  }

  onResizeStart(event: PointerEvent, id: string): void {
    if (this.#gestures) this.#gestures.onResizeStart(event, id);
    else this.#holdResize(event, id);
  }

  #holdResize(event: PointerEvent, id: string): void {
    const handle = event.currentTarget as HTMLElement;
    const owner = handle.ownerDocument.defaultView;
    if (event.button !== 0 || !owner) return;
    this.ensureGestures(true);
    if (!this.pendingGesturesLoad) return;
    this.#earlyResize?.(false);
    event.preventDefault();
    const { button, clientX, pointerId } = event;
    let moved: PointerEvent | undefined;
    let ended: PointerEvent | undefined;
    const own = (next: PointerEvent): boolean => next.pointerId === pointerId;
    const move = (next: PointerEvent): void => { if (own(next)) moved = next; };
    const end = (next: PointerEvent): void => { if (own(next)) { ended = next; stop(); } };
    const cancel = (next: PointerEvent): void => { if (own(next)) this.#earlyResize?.(false); };
    const stop = (): void => { togglePointerGesture(owner, false, move, end, cancel); };
    togglePointerGesture(owner, true, move, end, cancel);
    this.#earlyResize = (apply) => {
      stop();
      this.#earlyResize = undefined;
      const gestures = this.#gestures;
      if (!apply || !gestures) return;
      gestures.onResizeStart({ button, clientX, pointerId, currentTarget: handle, preventDefault: () => {} } as unknown as PointerEvent, id);
      if (moved) gestures.onResizeMove(moved);
      if (!ended) return;
      gestures.onResizeEnd(ended);
      gestures.cancelResize();
    };
  }

  onResizeMove(event: PointerEvent): void {
    this.#gestures?.onResizeMove(event);
  }

  onResizeEnd(event: PointerEvent): void {
    this.#gestures?.onResizeEnd(event);
  }

  onResizeKey(event: KeyboardEvent, id: string, fromHandle = false): void {
    if (this.#gestures) this.#gestures.onResizeKey(event, id, fromHandle);
    else this.#holdKey(event, id, fromHandle);
  }

  /** Claims a resize key at once, while its default can still be prevented. */
  #holdKey(event: KeyboardEvent, id: string, fromHandle: boolean): void {
    if (!this.canResize(id) || shouldIgnoreNavigationKey(event)) return;
    const { key } = event;
    const claims = key === 'ArrowLeft' || key === 'ArrowRight' || (fromHandle && (key === 'Enter' || key === 'Home' ||
      (key === 'End' && this.model.columnIndex.get(id)!.column.maxWidth !== undefined)));
    if (!claims) return;
    this.ensureGestures(true);
    if (!this.pendingGesturesLoad) return;
    event.preventDefault();
    this.#earlyKeys.push((gestures) => gestures.onResizeKey(event, id, fromHandle, true));
  }

  /** The render binds a separator's value from the stored or declared width, or a 7rem estimate.
   *  For an auto-sized column, report the rendered width instead, as `<lr-table>` does. */
  syncResizeHandleValues(changed?: PropertyValues, isMounting = true): void {
    if (!this.hasResizableColumns || !this.#gestures) return;
    if (changed && !isMounting && changed.size > 0 && !RESIZE_SYNC_KEYS.some((key) => changed.has(key))) return;
    this.#gestures.syncResizeHandleValues();
  }

  /** Drops what waits for the gestures. A reconnected grid asks for code that could not be loaded. */
  disconnect(): void {
    this.cancelResize();
    this.#gesturesPart.renew();
  }

  cancelResize(): void {
    this.#earlyResize?.(false);
    this.#earlyKeys.length = 0;
    this.#gestures?.cancelResize();
  }

  reconcileGestures(changed: PropertyValues): void {
    this.#gestures?.reconcileGestures(changed);
  }

  /** Sizes one column to its rendered header and cell contents. */
  autoSizeColumn(columnIdValue: string): void {
    const width = contentWidths(this.renderedColumnElements(columnIdValue)).get(columnIdValue);
    if (width === undefined) return;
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
    const widths = contentWidths(this.host.renderRoot.querySelectorAll<HTMLElement>('[data-column-id]'));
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
