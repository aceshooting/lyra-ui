import type { LyraHeatmapMatrixSource } from './heatmap-matrix-source.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import { finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { axisOrigins } from './calendar-grid.js';
import { scrollRectIntoView } from './heatmap-scrollport.js';
import {
  accessibleMatrixCellRect,
  calendarCellRect,
  hitTestCalendar as hitTestCalendarGrid,
  hitTestMatrix as hitTestMatrixGrid,
  matrixCellRect,
  type CalendarNavigationGeometry,
  type MatrixNavigationGeometry,
} from './heatmap-grid-navigation.js';
import {
  PAD_LEFT,
  PAD_TOP,
  CAL_PAD_LEFT,
  CAL_LABEL_H,
  CAL_GAP,
  DEFAULT_ACCESSIBLE_TARGET_SIZE_PX,
  FIT_MIN_CELL,
  type CalendarSpacingProperty,
} from './heatmap-config.js';
import type {
  LyraHeatmapAxisSelection,
  LyraHeatmapStickyLabels,
  HeatmapCalendarData,
  MatrixCellPos,
  CalendarCellPos,
  CellPos,
  LyraHeatmapMatrixGeometryChangeDetail,
  LyraHeatmapCalendarGeometry,
} from './heatmap-model.js';
import type { HeatmapCells } from './heatmap-cells.js';

interface LayoutHost extends HTMLElement {
  readonly hasUpdated: boolean;
  readonly stickyLabels: LyraHeatmapStickyLabels;
  readonly axisSelection: LyraHeatmapAxisSelection;
  readonly matrixSource: LyraHeatmapMatrixSource | null;
  readonly accessibleCells: boolean;
  readonly multiple: boolean;
  readonly fitCalendarWindow: boolean;
  readonly fitToWidth: boolean;
  readonly fill: boolean;
  readonly fitBlock: boolean;
  readonly cellSize: number;
  readonly rowHeight?: number;
  readonly cellGapX?: number | undefined;
  readonly cellGapY?: number | undefined;
  readonly cellRadius?: number | undefined;
  readonly rowLabelWidth?: number | 'auto';
  readonly colLabelHeight?: number | 'auto';
}

interface LayoutOptions {
  fit(size: number): number;
  spacing(name: CalendarSpacingProperty): number | undefined;
  /** Whether the canvas still shows other cells than the present ones. */
  outdated(): boolean;
  customShape(): boolean;
}

/** Cell geometry shared by canvas, pointer navigation, frozen bands and accessibility. */
export class HeatmapLayout {
  constructor(
    private readonly host: LayoutHost,
    private readonly cells: HeatmapCells,
    private readonly options: LayoutOptions,
  ) {}

  /** `stickyLabels` restricted to the mode it applies to. One gate for render and paint alike, so
   *  switching `data` to a calendar can never leave a frozen band or a scrollport behind. */
  get sticky(): LyraHeatmapStickyLabels {
    return this.cells.mode === 'matrix' ? this.host.stickyLabels : 'none';
  }

  get freezesRowLabels(): boolean {
    const sticky = this.sticky;
    return sticky === 'rows' || sticky === 'both';
  }

  get freezesColLabels(): boolean {
    const sticky = this.sticky;
    return sticky === 'cols' || sticky === 'both';
  }

  /** Column band resolved during the last draw, mirroring `resolvedRowLabelWidth`. */
  resolvedColLabelHeight = PAD_TOP;

  /** Gutter resolved during the last draw, so hit-testing between draws agrees with what was
   *  painted. Only ever differs from the default while `rowLabelWidth="auto"`. */
  resolvedRowLabelWidth = PAD_LEFT;

  private axisTargetSize(axis: 'rows' | 'cols'): number {
    const selection = this.axes;
    return selection === axis || selection === 'both' ? this.accessibleTargetSizePx : 0;
  }

  private matrixLabelExtent(requested: number | 'auto' | undefined, measured: number, fallback: number, axis: 'rows' | 'cols'): number {
    const size = requested === 'auto' ? measured : finiteNumber(requested ?? fallback, fallback);
    return Math.max(size >= 0 ? size : fallback, this.axisTargetSize(axis));
  }

  get matrixPadLeft(): number {
    return this.matrixLabelExtent(this.host.rowLabelWidth, this.resolvedRowLabelWidth, PAD_LEFT, 'rows');
  }

  /** The geometry the last `drawCalendar()` pass painted with; `undefined` until that draw. */
  paintedCalendar?: Readonly<LyraHeatmapCalendarGeometry>;

  /** The geometry the last `drawMatrix()` pass painted with, frozen and shared with the
   *  `lr-matrix-geometry-change` detail. `undefined` until the first draw, which is what gates
   *  `matrixGeometry` returning a real value only once there is a draw to describe. Also backs the
   *  event's change detection, so a same-valued redraw (a color-only update, an unrelated data
   *  change) does not refire it. */
  paintedMatrix?: Readonly<LyraHeatmapMatrixGeometryChangeDetail>;

  get matrixPadTop(): number {
    return this.matrixLabelExtent(this.host.colLabelHeight, this.resolvedColLabelHeight, PAD_TOP, 'cols');
  }

  /** Calendar weekday gutter resolved by the last draw. Keeping the measured `'auto'` value as
   * painted state means resize/hit-test paths share one result instead of independently measuring. */
  resolvedCalendarWeekdayLabelWidth = CAL_PAD_LEFT;

  get calendarPadLeft(): number {
    const requested = this.cells.weekdayLabelWidth;
    if (requested === 'auto') return this.resolvedCalendarWeekdayLabelWidth;
    return requested ?? CAL_PAD_LEFT;
  }
  private cachedColumnGeometry?: {
    callback: HeatmapCalendarData['columnX'];
    padLeft: number;
    cellSize: number;
    gap: number;
    weekCount: number;
    positions: readonly number[];
  };
  private cachedRowGeometry?: {
    callback: HeatmapCalendarData['rowY'];
    cellSize: number;
    gap: number;
    positions: readonly number[];
  };
  private accessibleTargetSizePx = DEFAULT_ACCESSIBLE_TARGET_SIZE_PX;

  refreshAccessibleTargetSize(styles = this.host.ownerDocument.defaultView?.getComputedStyle(this.host)): boolean {
    const raw = styles?.getPropertyValue('--lr-icon-button-size').trim() ?? '';
    // Let CSS resolve other valid units, such as pt or ch, in the same font as the buttons.
    const resolved = resolveCssTokenLength(raw, { host: this.host }) ??
      resolveCssTokenLength(`calc(${raw})`, { host: this.host });
    const next =
      resolved !== undefined && Number.isFinite(resolved) && resolved > 0
        ? resolved
        : DEFAULT_ACCESSIBLE_TARGET_SIZE_PX;
    if (next === this.accessibleTargetSizePx) return false;
    this.accessibleTargetSizePx = next;
    return true;
  }

  get calendarWindowEnabled(): boolean {
    return this.cells.mode === 'calendar' && this.host.fitCalendarWindow && this.host.fitToWidth && !this.cells.columnX;
  }

  private calendarGap(raw: number | undefined, size: number): number {
    return raw === undefined ? CAL_GAP : finiteRange(raw, CAL_GAP, 0, Math.max(0, size - 1));
  }

  visibleCalendarWeeks(): number {
    const { weekCount } = this.cells.fullCalendar;
    // The first browser render adopts the same grid as SSR before the canvas measures its host.
    if (!this.host.hasUpdated || !this.calendarWindowEnabled || !weekCount || !this.host.clientWidth) return weekCount;
    const minSize = Math.max(this.options.fit(FIT_MIN_CELL), this.host.accessibleCells ? this.accessibleTargetSizePx : 0);
    const pitch = minSize + this.calendarGap(this.options.spacing('cellGapX'), minSize);
    return Math.max(1, Math.min(weekCount, Math.floor((this.host.clientWidth - this.calendarPadLeft) / pitch)));
  }

  /** Unset gaps keep the calendar default. Explicit gaps leave at least one pixel per cell. */
  calendarSpacing(): {
    cellSize: number;
    gapX: number;
    gapY: number;
    radius: number;
  } {
    const { weekCount } = this.cells.calendar;
    const rawGapX = this.options.spacing('cellGapX');
    const rawGapY = this.options.spacing('cellGapY');
    const rawRadius = this.options.spacing('cellRadius');
    let size: number;
    if (this.host.fitToWidth && weekCount > 0) {
      // Subtract the gap from calendar stride or the grid exceeds hostWidth by one gap per week.
      const fitGap = this.calendarGap(rawGapX, this.host.cellSize);
      const hostWidth =
        this.host.clientWidth ||
        this.calendarPadLeft + weekCount * (this.host.cellSize + fitGap);
      const pitch = (hostWidth - this.calendarPadLeft) / weekCount;
      // Invert gap = min(raw, size - 1) because an explicit gap can grow with the fitted cell.
      const fittedSize = rawGapX !== undefined
        ? Math.max(pitch - finiteRange(rawGapX, CAL_GAP, 0), (pitch + 1) / 2)
        : pitch - fitGap;
      size = this.options.fit(fittedSize);
    } else {
      size = this.host.cellSize;
    }
    if (this.host.accessibleCells) size = Math.max(size, this.accessibleTargetSizePx);
    return {
      cellSize: size,
      gapX: this.calendarGap(rawGapX, size),
      gapY: this.calendarGap(rawGapY, size),
      radius: rawRadius === undefined ? 0 : finiteRange(rawRadius, 0, 0, size / 2),
    };
  }

  paintColumns?: readonly number[];
  paintRows?: readonly number[];

  /** Use the paint pass’s resolved origins in the inner loop. Hit tests use the same cached positions. */
  columnXFor(week: number): number {
    return (this.paintColumns ?? this.weekOrigins())[week] ?? this.calendarPadLeft;
  }

  rowYFor(weekday: number): number {
    return (this.paintRows ?? this.dayOrigins())[weekday] ?? CAL_LABEL_H;
  }

  weekOrigins(spacing: { cellSize: number; gapX: number } = this.calendarSpacing()): readonly number[] {
    const { cellSize, gapX: gap } = spacing;
    const weekCount = this.cells.calendar.weekCount;
    const callback = this.cells.columnX;
    const padLeft = this.calendarPadLeft;
    const cached = this.cachedColumnGeometry;
    if (
      cached !== undefined &&
      cached.callback === callback &&
      cached.padLeft === padLeft &&
      cached.cellSize === cellSize &&
      cached.gap === gap &&
      cached.weekCount === weekCount
    ) {
      return cached.positions;
    }
    const positions = axisOrigins(weekCount, padLeft, cellSize, gap, callback);
    this.cachedColumnGeometry = { callback, padLeft, cellSize, gap, weekCount, positions };
    return positions;
  }

  dayOrigins(spacing: { cellSize: number; gapY: number } = this.calendarSpacing()): readonly number[] {
    const { cellSize, gapY: gap } = spacing;
    const callback = this.cells.rowY;
    const cached = this.cachedRowGeometry;
    if (
      cached !== undefined &&
      cached.callback === callback &&
      cached.cellSize === cellSize &&
      cached.gap === gap
    ) {
      return cached.positions;
    }
    const positions = axisOrigins(7, CAL_LABEL_H, cellSize, gap, callback);
    this.cachedRowGeometry = { callback, cellSize, gap, positions };
    return positions;
  }

  /** The width fit and the accessible target floor must agree across paint and hit tests. */
  matrixCellSize(cols: number): number {
    let size: number;
    if (this.host.fitToWidth && cols > 0) {
      const padLeft = this.matrixPadLeft;
      const hostWidth = this.host.clientWidth || padLeft + cols * this.host.cellSize;
      size = this.options.fit((hostWidth - padLeft) / cols);
    } else {
      size = this.host.cellSize;
    }
    size = Math.max(size, this.axisTargetSize('cols'));
    if (!this.host.accessibleCells) return size;
    const target = this.accessibleTargetSizePx;
    const custom = this.options.customShape();
    const gap = this.host.rowHeight !== undefined
      ? finiteRange(this.host.cellGapX ?? 1, 1, 0, target)
      : custom ? Math.max(
          finiteRange(this.host.cellGapX ?? 1, 1, 0, target),
          finiteRange(this.host.cellGapY ?? 1, 1, 0, target)
        ) : 0;
    return Math.max(size, target + gap);
  }

  /** Vertical pitch shares the square default, but independently preserves accessible targets
   * when an explicit rowHeight is supplied. Keep the existing square accessibility path intact. */
  matrixRowHeight(cellSize: number): number {
    const requested = this.host.rowHeight;
    const height = Math.max(finiteRange(requested ?? cellSize, cellSize, 1), this.axisTargetSize('rows'));
    if (!this.host.accessibleCells || requested === undefined) return height;
    const target = this.accessibleTargetSizePx;
    return Math.max(height, target + finiteRange(this.host.cellGapY ?? 1, 1, 0, target));
  }

  matrixCellShape(size: number, height = this.matrixRowHeight(size)): { w: number; h: number; radius: number; custom: boolean } {
    if (height === size && !this.options.customShape()) {
      return { w: size - 1, h: size - 1, radius: 0, custom: false };
    }
    const target = this.host.accessibleCells ? this.accessibleTargetSizePx : 1;
    const w = size - finiteRange(this.host.cellGapX ?? 1, 1, 0, Math.max(0, size - Math.min(size, target)));
    const h = height - finiteRange(this.host.cellGapY ?? 1, 1, 0, Math.max(0, height - Math.min(height, target)));
    const radius = finiteRange(this.host.cellRadius ?? 0, 0, 0, Math.min(w, h) / 2);
    return { w, h, radius, custom: height !== size || w !== size - 1 || h !== size - 1 || radius !== 0 };
  }

  /** Calendar ring clip shape: `undefined` (square, the original path) unless an explicit
   *  `cellRadius` resolved above zero. */
  calendarCellShape(size: number): { w: number; h: number; radius: number; custom: boolean } | undefined {
    const radius = this.calendarSpacing().radius;
    return radius > 0 ? { w: size, h: size, radius: Math.min(radius, size / 2), custom: true } : undefined;
  }

  /** Hit test canvas-local CSS pixels; nothing is hit while the picture shows other cells. */
  hitTest(x: number, y: number): CellPos | null {
    if (this.options.outdated()) return null;
    return this.cells.mode === 'calendar'
      ? this.hitTestCalendar(x, y)
      : this.hitTestMatrix(x, y);
  }

  private matrixGeometry(rows: number, cols: number): MatrixNavigationGeometry {
    const painted = this.paintedMatrix;
    if (painted) {
      return {
        rows,
        cols,
        padLeft: painted.padLeft,
        padTop: painted.padTop,
        cellSize: painted.cellSize,
        rowHeight: painted.rowHeight ?? painted.cellSize,
        cellWidth: painted.cellWidth ?? painted.cellSize - 1,
        cellHeight: painted.cellHeight ?? painted.cellSize - 1,
        customShape: painted.cellWidth !== undefined,
      };
    }
    const cellSize = this.matrixCellSize(cols);
    const rowHeight = this.matrixRowHeight(cellSize);
    const shape = this.matrixCellShape(cellSize, rowHeight);
    return {
      rows,
      cols,
      padLeft: this.matrixPadLeft,
      padTop: this.matrixPadTop,
      cellSize,
      rowHeight,
      cellWidth: shape.w,
      cellHeight: shape.h,
      customShape: shape.custom,
    };
  }

  calendarGeometry(): CalendarNavigationGeometry {
    // Keep the pre-extraction getter order: cell size is resolved before the cached positions.
    const spacing = this.calendarSpacing();
    const cellSize = spacing.cellSize;
    const columnPositions = this.weekOrigins(spacing);
    const rowPositions = this.dayOrigins(spacing);
    return {
      weekCount: this.cells.calendar.weekCount,
      cellSize,
      columnPositions,
      rowPositions,
      padLeft: this.calendarPadLeft,
      padTop: CAL_LABEL_H,
    };
  }

  private hitTestMatrix(x: number, y: number): MatrixCellPos | null {
    const rows = this.cells.matrix.rowLabels.length;
    const cols = this.cells.matrix.colLabels.length;
    if (rows === 0 || cols === 0) return null;
    return hitTestMatrixGrid(
      x,
      y,
      this.matrixGeometry(rows, cols),
      this.cells.interactive,
    );
  }

  private hitTestCalendar(x: number, y: number): CalendarCellPos | null {
    const weekCount = this.cells.calendar.weekCount;
    if (weekCount === 0) return null;
    // After a resize the old picture stays for a frame, so its sizes count and not the new width.
    const painted = this.paintedCalendar;
    const spacing = painted
      ? { cellSize: painted.cellWidth, gapX: painted.cellGapX, gapY: painted.cellGapY }
      : this.calendarSpacing();
    const columnPositions = this.weekOrigins(spacing);
    return hitTestCalendarGrid(
      x,
      y,
      weekCount,
      columnPositions,
      () => spacing.cellSize,
      () => this.dayOrigins(spacing),
      this.cells.calendarPos,
      this.cells.interactive,
    );
  }

  /** Canvas-local CSS pixels shared by tooltip positioning and scrolling. */
  cellRect(pos: CellPos): {
    x: number;
    y: number;
    w: number;
    h: number;
  } {
    if ('week' in pos) {
      return calendarCellRect(pos.week, pos.weekday, this.calendarGeometry());
    }
    return matrixCellRect(
      pos,
      this.matrixGeometry(this.cells.matrix.rowLabels.length, this.cells.matrix.colLabels.length),
    );
  }

  /** Geometry for the semantic cell overlay. Matrix buttons describe the bitmap that exists now,
   * not geometry a future draw might use: while redraws are paused offscreen, live getters can
   * move ahead of the last-painted canvas indefinitely. */
  accessibleCellRect(pos: CellPos): {
    x: number;
    y: number;
    w: number;
    h: number;
  } {
    if ('week' in pos || !this.paintedMatrix) {
      return this.cellRect(pos);
    }
    return accessibleMatrixCellRect(pos, this.paintedMatrix);
  }

  /** The scrollport contains interactive label floors, anchors sticky bands and bounds fill layouts. */
  get hasScrollport(): boolean {
    return this.sticky !== 'none' || this.axes !== 'none' ||
      ((this.host.fill || this.host.fitBlock) && this.cells.mode === 'matrix');
  }

  /** Current matrix scrollport, when rendered. */
  get scrollport(): HTMLElement | null {
    return this.host.shadowRoot?.querySelector<HTMLElement>('[part="grid"]') ?? null;
  }

  scrollCellIntoView(pos: CellPos): void {
    const port = this.scrollport;
    if (port) scrollRectIntoView(port, this.cellRect(pos), this.frozenBands());
  }

  frozenBands(): { inline: number; block: number } {
    return {
      inline: this.freezesRowLabels ? this.matrixPadLeft : 0,
      block: this.freezesColLabels ? this.matrixPadTop : 0,
    };
  }

  /**
   * Whether a pointer lands on cells the grid actually shows. Inside the `[part="grid"]`
   * scrollport that excludes its scrollbars and, once scrolled, the frozen label bands: the bands
   * do not take the pointer (hit-testing reads the cell canvas), so without this a press on a
   * frozen header or a scrollbar would act on a data cell hidden underneath it.
   */
  pointerOnVisibleCells(event: MouseEvent): boolean {
    const port = this.hasScrollport ? this.scrollport : null;
    if (!port) return true;
    const rect = port.getBoundingClientRect();
    const scale = layoutScale(port);
    const x = (event.clientX - rect.left) / scale.x - port.clientLeft;
    const y = (event.clientY - rect.top) / scale.y - port.clientTop;
    if (!(x >= 0 && y >= 0 && x < port.clientWidth && y < port.clientHeight)) return false;
    const geometry = this.paintedMatrix;
    if (!geometry) return true;
    return !(this.freezesRowLabels && x < geometry.padLeft) && !(this.freezesColLabels && y < geometry.padTop);
  }

  /** `axisSelection` restricted to where it applies: matrix mode with `multiple` selection. */
  get axes(): LyraHeatmapAxisSelection {
    return this.host.multiple && this.cells.mode === 'matrix' && !this.host.matrixSource ? this.host.axisSelection : 'none';
  }
}
