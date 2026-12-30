import type { LyraHeatmapMatrixSource } from './heatmap-matrix-source.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import type { PropertyValues } from 'lit';
import { nextId } from '../../../internal/a11y.js';
import { armClickSuppression, capturePointer, consumeSuppressedClick, releasePointer } from '../../../internal/pointer-capture.js';
import { isHandledOrComposingKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { MAX_HEATMAP_CELLS } from './heatmap-limits.js';
import { parseIsoDate } from './calendar-grid.js';
import { MS_PER_DAY } from './heatmap-config.js';
import type { HeatmapData, HeatmapSelectedCell, CalendarCellPos, CellPos, HeatmapSelectionSource, HeatmapSelectionChangeDetail, LyraHeatmapCellClickDetail } from './heatmap-model.js';
import { cellKey, cellIdentity, samePos, type HeatmapCells } from './heatmap-cells.js';
import type { HeatmapLayout } from './heatmap-layout.js';

interface SelectionHost extends HTMLElement {
  readonly data: HeatmapData;
  readonly maxCells: number;
  readonly matrixSource: LyraHeatmapMatrixSource | null;
  readonly hasUpdated: boolean;
  readonly isUpdatePending: boolean;
  readonly updateComplete: Promise<boolean>;
  readonly accessibleCells: boolean;
  readonly multiple: boolean;
  readonly selectedCell: HeatmapSelectedCell | null;
  readonly selectedCells: readonly HeatmapSelectedCell[];
  readonly cellInteractive?: (pos: CellPos, value: number) => boolean;
  requestUpdate(): void;
}

interface SelectionActions {
  readonly canvas: HTMLCanvasElement | undefined;
  generation(): number;
  readonly focused: CellPos | null;
  focus(pos: CellPos): void;
  preview(): ReadonlyMap<string, CellPos> | undefined;
  setPreview(cells: ReadonlyMap<string, CellPos> | undefined): void;
  repaint(pos: CellPos): boolean;
  draw(): void;
  activate(detail: LyraHeatmapCellClickDetail): void;
  propose(detail: HeatmapSelectionChangeDetail): void;
}

/** Controlled selection, transient drag previews and activation of exact cells. */
export class HeatmapSelection {
  private positions = new Map<string, CellPos>();
  private hiddenCalendarSelection: readonly CalendarCellPos[] = [];
  private anchor: CellPos | null = null;
  private rangeBase?: ReadonlyMap<string, CellPos>;
  private proposedKeys?: ReadonlySet<string>;
  private context?: (allowSelectionChange?: boolean) => boolean;
  private gesture?: {
    current: (allowSelectionChange?: boolean) => boolean;
    pointerId: number;
    target: HTMLElement;
    start: CellPos;
    previous: CellPos;
    moved: boolean;
    selecting: boolean;
    cells: Map<string, CellPos>;
  };
  private canceledPointer?: number;
  private clickKey?: string;
  private releaseClick?: () => void;
  /** A removal drops the calls that wait for a render. */
  private connection = 0;

  pendingRepaint?: CellPos[];
  /** The single selection on the canvas, kept by value: a caller may reuse its object. */
  private paintedSingle?: CellPos;

  constructor(
    private readonly host: SelectionHost,
    private readonly cells: HeatmapCells,
    private readonly layout: HeatmapLayout,
    private readonly actions: SelectionActions,
  ) {}

  /** Single calendar selection follows the painted record. Only multiple selection includes gaps. */
  contains(pos: CellPos): boolean {
    if (this.host.multiple) return this.current.has(cellKey(pos));
    if (!this.host.selectedCell) return false;
    if ('week' in pos) {
      if (this.host.selectedCell.date == null) return false;
      const match = this.cells.byDate.get(this.host.selectedCell.date);
      return match?.week === pos.week && match.weekday === pos.weekday;
    }
    return (
      this.host.selectedCell.row === pos.row && this.host.selectedCell.col === pos.col
    );
  }

  emitCellClick(pos: CellPos, source: HeatmapSelectionSource = 'pointer', select = true, current?: () => boolean): void {
    // A keyboard activation can still point at a cell that changed since it acquired focus.
    if (!this.cells.interactive(pos) || current && !current()) return;
    if (this.host.multiple && select) {
      const generation = this.actions.generation();
      this.anchorAt(pos);
      this.toggle([pos], source);
      if (!this.host.isConnected || this.host.matrixSource || this.actions.generation() !== generation) return;
    }
    if ('week' in pos) {
      const { date, value } = this.cells.calendarCellAt(pos);
      this.actions.activate({ date, value });
    } else {
      const value = this.cells.matrix.values[pos.row]?.[pos.col] ?? -1;
      this.actions.activate({ row: pos.row, col: pos.col, value });
    }
  }

  anchorAt(pos: CellPos | null): void {
    this.anchor = pos;
    this.rangeBase = undefined;
  }

  get current(): ReadonlyMap<string, CellPos> {
    return this.actions.preview() ?? this.positions;
  }

  paintPositions(): readonly CellPos[] {
    if (this.host.multiple) return [...this.current.values()];
    const selected = this.host.selectedCell;
    if (!selected) return [];
    if (this.cells.mode === 'calendar') {
      const match = selected.date ? this.cells.byDate.get(selected.date) : undefined;
      return match ? [match] : [];
    }
    const position = this.cells.selectedMatrixPosition();
    return position ? [position] : [];
  }

  /** Records what the canvas shows now. */
  painted(): void {
    this.paintedSingle = this.host.multiple ? undefined : this.paintPositions()[0];
  }

  private rebuild(): void {
    const positions = new Map<string, CellPos>();
    const input = Array.isArray(this.host.selectedCells) ? this.host.selectedCells : [];
    const dates = input.length && this.cells.mode === 'calendar'
      ? new Map(this.cells.positions().map((pos) => [cellIdentity(pos), pos]))
      : undefined;
    const hidden = new Map<string, CalendarCellPos>();
    const hiddenStart = this.cells.fullCalendar.firstWeekStart.getTime();
    const visibleStart = this.cells.calendar.firstWeekStart.getTime();
    for (let index = 0; index < Math.min(input.length, MAX_HEATMAP_CELLS); index++) {
      const cell = input[index];
      if (!cell || typeof cell !== 'object') continue;
      const pos = dates
        ? (typeof cell.date === 'string' ? dates.get(cell.date) : undefined)
        : (Number.isInteger(cell.row) && Number.isInteger(cell.col)
          ? this.cells.atKey(`matrix-${cell.row}-${cell.col}`) : undefined);
      if (pos) positions.set(cellKey(pos), pos);
      else if (dates && hiddenStart < visibleStart && typeof cell.date === 'string') {
        const time = parseIsoDate(cell.date).getTime();
        if (time >= hiddenStart && time < visibleStart) {
          const day = (time - hiddenStart) / MS_PER_DAY;
          const week = Math.floor(day / 7) - (this.cells.fullCalendar.weekCount - this.cells.calendar.weekCount);
          hidden.set(cell.date, { date: cell.date, week, weekday: day % 7 });
        }
      }
    }
    this.positions = positions;
    this.hiddenCalendarSelection = [...hidden.values()];
  }

  coordinates(pos: CellPos): { row: number; col: number } {
    return 'week' in pos ? { row: pos.weekday, col: pos.week } : pos;
  }

  private propose(positions: ReadonlyMap<string, CellPos>, source: HeatmapSelectionSource): void {
    if (positions.size === this.positions.size &&
      [...positions.keys()].every((key) => this.positions.has(key))) return;
    this.proposedKeys = new Set(positions.keys());
    const selectedCells = [...this.hiddenCalendarSelection, ...positions.values()]
      .sort((a, b) => {
        const first = this.coordinates(a);
        const second = this.coordinates(b);
        return first.row - second.row || first.col - second.col;
      })
      .map((pos) => 'week' in pos ? { date: pos.date } : { row: pos.row, col: pos.col });
    this.actions.propose({ selectedCells, source });
  }

  private toggle(positions: readonly CellPos[], source: HeatmapSelectionSource): void {
    if (!this.host.multiple || positions.length === 0) return;
    const next = new Map(this.positions);
    const remove = positions.every((pos) => next.has(cellKey(pos)));
    for (const pos of positions) {
      const key = cellKey(pos);
      if (remove) next.delete(key);
      else next.set(key, pos);
    }
    this.propose(next, source);
  }

  /** The cells of new data exist once it has rendered, so a call before that waits. Every waiting call counts. */
  toggleAxisAfterRender(index: number, row: boolean): void {
    if (this.host.hasUpdated && !this.host.isUpdatePending) {
      this.toggleAxis(index, row);
      return;
    }
    if (this.host.matrixSource || !this.host.multiple) return;
    const { connection } = this;
    void this.host.updateComplete.then(() => {
      if (this.connection === connection) this.toggleAxisAfterRender(index, row);
    });
  }

  /** For the reader's own input, which means the cells on screen. */
  toggleAxis(index: number, row: boolean): void {
    // A matrix source has no row or column expansion; `cells` still holds the plain data before it.
    if (this.host.matrixSource || !this.host.multiple || !Number.isInteger(index) || index < 0) return;
    this.cancelGesture();
    this.rangeBase = undefined;
    this.toggle(this.cells.positions().filter((pos) => {
      const coordinates = this.coordinates(pos);
      return (row ? coordinates.row : coordinates.col) === index;
    }), row ? 'row' : 'column');
  }

  keyDown(event: KeyboardEvent, pos: CellPos | null): boolean {
    if (!this.host.multiple || isHandledOrComposingKey(event) || event.altKey) return false;
    if (event.key === 'Escape' && this.gesture && !shouldIgnoreNavigationKey(event)) {
      event.preventDefault();
      this.cancelGesture();
      return true;
    }
    if (event.key !== ' ' || !pos || !(event.shiftKey || event.ctrlKey || event.metaKey)) return false;
    event.preventDefault();
    const coordinates = this.coordinates(pos);
    if (event.ctrlKey || event.metaKey) this.toggleAxis(coordinates.col, false);
    else this.toggleAxis(coordinates.row, true);
    return true;
  }

  /** Returns the just-proposed selection's key set for a `multiple` + `range` extension, or
   *  `undefined` otherwise (non-`multiple`, or a plain non-shift move that leaves selection
   *  untouched) -- so a caller that needs to announce the outcome doesn't have to wait for
   *  `propose()`'s `lr-selection-change` proposal to round-trip back through the
   *  controlled `selectedCells` property before `contains()` would reflect it. */
  extend(
    previous: CellPos | null,
    next: CellPos,
    range: boolean
  ): ReadonlySet<string> | undefined {
    if (!this.host.multiple) return undefined;
    if (!range) {
      this.anchorAt(next);
      return undefined;
    }
    this.anchor ??= previous ?? next;
    this.rangeBase ??= new Map(this.positions);
    const from = this.coordinates(this.anchor);
    const to = this.coordinates(next);
    const selected = new Map(this.rangeBase);
    for (let row = Math.min(from.row, to.row); row <= Math.max(from.row, to.row); row++) {
      for (let col = Math.min(from.col, to.col); col <= Math.max(from.col, to.col); col++) {
        const key = this.cells.mode === 'calendar' ? `calendar-${col}-${row}` : `matrix-${row}-${col}`;
        const pos = this.cells.atKey(key);
        if (pos) selected.set(key, pos);
      }
    }
    this.propose(selected, 'keyboard');
    return new Set(selected.keys());
  }

  private pointerPosition(event: PointerEvent): CellPos | null {
    if (!this.actions.canvas || !this.layout.pointerOnVisibleCells(event)) return null;
    // hitTest works in the canvas's CSS (layout) pixels; divide out any ancestor scale or zoom.
    const rect = this.actions.canvas.getBoundingClientRect();
    const scale = layoutScale(this.actions.canvas);
    return this.layout.hitTest((event.clientX - rect.left) / scale.x, (event.clientY - rect.top) / scale.y);
  }

  /** A rendered grid owns its gestures until its inputs or controlled selection are replaced. */
  captureContext(): void {
    const data = this.host.data, maxCells = this.host.maxCells, interactive = this.host.cellInteractive;
    const selected = this.host.selectedCells, accessible = this.host.accessibleCells;
    const source = this.host.matrixSource, owner = this.host.ownerDocument;
    this.context = (allowSelectionChange = false) => this.host.isConnected && this.host.ownerDocument === owner &&
      this.host.multiple && this.host.data === data && Object.is(this.host.maxCells, maxCells) &&
      this.host.cellInteractive === interactive && this.host.accessibleCells === accessible &&
      this.host.matrixSource === source && (allowSelectionChange || this.host.selectedCells === selected);
  }

  onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || !event.isPrimary || this.gesture) return;
    this.canceledPointer = undefined;
    this.releaseClick?.();
    this.releaseClick = undefined;
    if (!this.host.multiple) return;
    // A frozen header can sit over a scrolled data cell. Its native click owns the selection.
    if (isElementNode(event.target) && event.target.classList.contains('axis-target')) return;
    const current = this.context;
    if (!current?.()) return;
    const pos = this.pointerPosition(event);
    if (!pos || !current()) return;
    event.preventDefault();
    this.anchorAt(pos);
    this.actions.focus(pos);
    if (!current()) {
      this.canceledPointer = event.pointerId;
      this.suppressClick();
      return;
    }
    const target = event.currentTarget as HTMLElement;
    this.gesture = {
      current,
      pointerId: event.pointerId, target, start: pos, previous: pos, moved: false,
      selecting: !this.positions.has(cellKey(pos)),
      cells: new Map(this.positions),
    };
    capturePointer(target, event.pointerId);
    this.paintTo(pos);
  };

  private paintTo(pos: CellPos): void {
    const gesture = this.gesture;
    if (!gesture) return;
    if (!samePos(pos, gesture.previous)) gesture.moved = true;
    const from = this.coordinates(gesture.previous);
    const to = this.coordinates(pos);
    // Fill skipped cells when a fast pointer crosses several columns between delivered events.
    const steps = Math.max(Math.abs(to.row - from.row), Math.abs(to.col - from.col), 1);
    const changed: CellPos[] = [];
    for (let step = 0; step <= steps; step++) {
      const row = Math.round(from.row + (to.row - from.row) * step / steps);
      const col = Math.round(from.col + (to.col - from.col) * step / steps);
      const key = this.cells.mode === 'calendar' ? `calendar-${col}-${row}` : `matrix-${row}-${col}`;
      const candidate = this.cells.atKey(key);
      if (!candidate) continue;
      if (gesture.cells.has(key) !== gesture.selecting) changed.push(candidate);
      if (gesture.selecting) gesture.cells.set(key, candidate);
      else gesture.cells.delete(key);
    }
    gesture.previous = pos;
    // After the first preview the map is edited in place and only changed cells are repainted.
    if (this.actions.preview() !== gesture.cells) {
      this.actions.setPreview(gesture.cells);
      return;
    }
    this.host.requestUpdate();
    if (changed.length > 16 || !changed.every((cell) => this.actions.repaint(cell))) this.actions.draw();
  }

  onPointerMove = (event: PointerEvent): void => {
    const gesture = this.gesture;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (!gesture.current()) { this.cancelGesture(); return; }
    const pos = this.pointerPosition(event);
    if (!gesture.current()) { this.cancelGesture(); return; }
    if (pos && !samePos(pos, gesture.previous)) this.paintTo(pos);
  };

  onPointerUp = (event: PointerEvent): void => {
    if (this.canceledPointer === event.pointerId) {
      this.canceledPointer = undefined;
      this.suppressClick();
      return;
    }
    const gesture = this.gesture;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (!gesture.current()) { this.cancelGesture(true); return; }
    const pos = this.pointerPosition(event);
    if (!gesture.current()) { this.cancelGesture(true); return; }
    if (pos) this.paintTo(pos);
    this.cancelGesture(true);
    if (!gesture.current()) return;
    this.propose(gesture.cells, 'pointer');
    if (!gesture.moved && gesture.current(true)) this.emitCellClick(gesture.start, 'pointer', false, () => gesture.current(true));
  };

  onPointerCancel = (event: PointerEvent): void => {
    if (this.gesture?.pointerId === event.pointerId) this.cancelGesture();
  };

  /** End any drag and forget the keyboard range when the grid changes. */
  clearInteraction(): void {
    this.cancelGesture();
    this.anchorAt(null);
    this.proposedKeys = undefined;
  }

  private cancelGesture(pointerEnded = false): void {
    const gesture = this.gesture;
    this.gesture = undefined;
    this.actions.setPreview(undefined);
    if (!gesture) return;
    // A canceled drag can still produce a click when the held pointer is released.
    if (!pointerEnded) this.canceledPointer = gesture.pointerId;
    this.suppressClick();
    releasePointer(gesture.target, gesture.pointerId);
  }

  private suppressClick(): void {
    const view = this.host.ownerDocument.defaultView;
    if (!view) return;
    this.releaseClick?.();
    this.clickKey ??= nextId('heatmap-selection');
    this.releaseClick = armClickSuppression(view, this.clickKey);
  }

  consumeClick(event: MouseEvent): boolean {
    return event.detail !== 0 && this.clickKey !== undefined &&
      consumeSuppressedClick(event, this.clickKey);
  }

  disconnect(): void {
    this.connection++;
    this.cancelGesture();
    this.canceledPointer = undefined;
    this.releaseClick?.();
    this.releaseClick = undefined;
    this.anchorAt(null);
  }

  reconcile(changed: PropertyValues, collectionChanged: boolean, accessibleModeChanged: boolean): void {
    if (collectionChanged || accessibleModeChanged || changed.has('multiple')) this.clearInteraction();
    if (collectionChanged || changed.has('selectedCells') || changed.has('multiple') || !this.host.hasUpdated) {
      const previous = this.positions;
      this.rebuild();
      this.pendingRepaint = undefined;
      if (!collectionChanged && changed.has('selectedCells')) {
        const cells = [...previous].filter(([key]) => !this.positions.has(key)).map(([, pos]) => pos);
        for (const [key, pos] of this.positions) if (!previous.has(key)) cells.push(pos);
        if (cells.length <= 16) this.pendingRepaint = cells;
      }
      if (changed.has('selectedCells') && this.gesture) this.cancelGesture();
      if (changed.has('selectedCells') && this.rangeBase &&
        (this.proposedKeys?.size !== this.positions.size ||
          [...this.positions.keys()].some((key) => !this.proposedKeys?.has(key)))) {
        this.anchorAt(this.actions.focused);
      }
    }
    if (changed.has('selectedCell') && !this.host.multiple) {
      const cells = [this.paintedSingle, this.paintPositions()[0]].filter(pos => pos !== undefined);
      this.pendingRepaint = !collectionChanged && cells.length ? cells : undefined;
    }
  }
}
