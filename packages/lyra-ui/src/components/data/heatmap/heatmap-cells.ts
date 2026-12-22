import { readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { finiteInteger, finiteNumber, minMax } from '../../../internal/numbers.js';
import { linearAlpha, linearBucket, midpointAlpha, midpointBucket } from './heatmap-scale.js';
import { MAX_HEATMAP_DECORATIONS } from './heatmap-limits.js';
import { buildCalendarGrid, recentCalendarWeeks, type CalendarCell, type CalendarDay } from './calendar-grid.js';
import { projectHeatmapMatrix } from './heatmap-matrix-projection.js';
import {
  calendarCellAt as readCalendarCell,
  calendarDateAt as readCalendarDate,
  isoDateAtOffset,
  calendarValueAt as readCalendarValue,
} from './heatmap-grid-navigation.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { CAL_PAD_LEFT } from './heatmap-config.js';
import type { HeatmapData, HeatmapSelectedCell, HeatmapMode, HeatmapCalendarData, MatrixCellPos, CalendarCellPos, CellPos, HeatmapAnnotation, HeatmapLegendStop } from './heatmap-model.js';

/** Compare coordinates so moving within a cell never schedules a redundant update. */
export function samePos(a: CellPos | null, b: CellPos | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if ('week' in a && 'week' in b)
    return a.week === b.week && a.weekday === b.weekday;
  if ('row' in a && 'row' in b) return a.row === b.row && a.col === b.col;
  return false;
}

export function cellKey(pos: CellPos): string {
  return 'week' in pos
    ? `calendar-${pos.week}-${pos.weekday}`
    : `matrix-${pos.row}-${pos.col}`;
}

export function cellIdentity(pos: CellPos): string {
  return 'week' in pos ? pos.date : cellKey(pos);
}

interface CellHost {
  readonly localName: string;
  readonly data: HeatmapData;
  readonly domain?: [number, number];
  readonly midpoint?: number;
  readonly annotations: readonly HeatmapAnnotation[];
  readonly legendStops?: readonly HeatmapLegendStop[];
  readonly colorSteps?: readonly string[];
  readonly selectedCell: HeatmapSelectedCell | null;
  readonly cellInteractive?: (pos: CellPos, value: number) => boolean;
}

/** Bounded projections and cell identities shared by paint, hit testing and the DOM grid. */
export class HeatmapCells {
  /** The scale shared by the legend and paint passes. */
  range: [number, number] | null = null;
  matrix: {
    rowLabels: readonly string[];
    colLabels: readonly string[];
    values: readonly (readonly number[])[];
    truncated: boolean;
  } = { rowLabels: [], colLabels: [], values: [], truncated: false };
  /** Parse and sort once per data, budget or locale change. Windowing keeps the full grid intact. */
  fullCalendar: ReturnType<typeof buildCalendarGrid>;
  calendar: ReturnType<typeof buildCalendarGrid>;
  sortedValues: number[] = [];
  private byPosition = new Map<string, CalendarCell>();
  byDate = new Map<string, CalendarCell>();
  annotations: readonly HeatmapAnnotation[] = [];
  legendStops: readonly HeatmapLegendStop[] = [];
  colorSteps: readonly string[] = [];
  annotatedDates = new Set<string>();
  annotatedPositions = new Set<string>();
  decorationProjectionTruncated = false;
  /** ISO dates include gaps. Index by week * 7 + weekday to avoid allocating Dates during paint. */
  dates: string[] = [];
  accessibleIndex?: { positions: readonly CellPos[]; byKey: ReadonlyMap<string, number> };

  constructor(private readonly host: CellHost) {
    this.fullCalendar = this.calendar = buildCalendarGrid(this.calendarDays);
  }

  get mode(): HeatmapMode {
    return this.dataField('kind') === 'calendar' ? 'calendar' : 'matrix';
  }

  /**
   * Identity-owned data can be null, revoked or guarded by throwing accessors. Treat unreadable
   * fields as absent.
   */
  private dataField(key: PropertyKey): unknown {
    const data: unknown = this.host.data;
    return data !== null && typeof data === 'object' ? readOwnDataValue(data, key) : undefined;
  }

  /** A calendar-mode callback from `data`, or `undefined` when absent or not a function. */
  private calendarCallback<T extends (...args: never[]) => unknown>(key: keyof HeatmapCalendarData): T | undefined {
    if (this.mode !== 'calendar') return undefined;
    const value = this.dataField(key);
    return typeof value === 'function' ? (value as T) : undefined;
  }

  private get calendarDays(): readonly CalendarDay[] {
    // buildCalendarGrid() reads the days through guarded own-data descriptors itself.
    return this.mode === 'calendar' ? ((this.dataField('days') ?? []) as readonly CalendarDay[]) : [];
  }

  /** Pinning a domain or midpoint makes negative values meaningful. Missing signed cells use NaN. */
  get signedDomain(): boolean {
    return this.resolvedDomain() !== null || this.effectiveMidpoint !== undefined;
  }

  /** Only a readable, finite, nondegenerate pair pins the ramp. Order the endpoints here. */
  resolvedDomain(): [number, number] | null {
    const pinned: unknown = this.host.domain;
    if (!isRuntimeArray(pinned) || readOwnArrayLength(pinned) !== 2) return null;
    const lo = readOwnDataValue(pinned, '0'), hi = readOwnDataValue(pinned, '1');
    if (typeof lo !== 'number' || typeof hi !== 'number' || !Number.isFinite(lo) || !Number.isFinite(hi) || lo === hi) return null;
    return lo < hi ? [lo, hi] : [hi, lo];
  }

  /** `midpoint` when it is a finite number; anything else leaves plain normalization. */
  private get effectiveMidpoint(): number | undefined {
    const anchor = this.host.midpoint;
    return typeof anchor === 'number' && Number.isFinite(anchor) ? anchor : undefined;
  }

  /** Ramp position in `[0, 1]` for `value`, midpoint-anchored when `midpoint` is set. Every fill
   *  path goes through this pair so the diverging anchor can never apply to some cells and not
   *  others. */
  rampAlpha(value: number, lo: number, hi: number): number {
    const anchor = this.effectiveMidpoint;
    return anchor === undefined
      ? linearAlpha(value, lo, hi)
      : midpointAlpha(value, lo, hi, anchor);
  }

  /** `rampAlpha`'s discrete twin, for a `colorSteps` ramp. */
  rampBucket(value: number, lo: number, hi: number, steps: number): number {
    const anchor = this.effectiveMidpoint;
    return anchor === undefined
      ? linearBucket(value, lo, hi, steps)
      : midpointBucket(value, lo, hi, anchor, steps);
  }

  /** Whether `value` paints as no-data, honoring the signed-domain contract above. */
  isNoData(value: number): boolean {
    if (!Number.isFinite(value)) return true;
    return value < 0 && !this.signedDomain;
  }

  /** Sunday is zero. Wrap weekdays modulo seven, including negative inputs. */
  get weekStart(): number {
    const day = this.mode === 'calendar' ? this.dataField('firstDayOfWeek') : 0;
    return ((finiteInteger(typeof day === 'number' ? day : 0, 0) % 7) + 7) % 7;
  }

  /** Overrides receive actual JS weekdays, regardless of the week start. */
  get weekdayLabelText(): HeatmapCalendarData['weekdayLabelText'] {
    return this.calendarCallback('weekdayLabelText');
  }

  /** Validate property-only data as strictly as the matrix gutter attribute. */
  get weekdayLabelWidth(): number | 'auto' | undefined {
    const value = this.mode === 'calendar' ? this.dataField('weekdayLabelWidth') : undefined;
    if (value === 'auto') return value;
    if (typeof value !== 'number') return undefined;
    const resolved = finiteNumber(value, CAL_PAD_LEFT);
    return resolved >= 0 ? resolved : undefined;
  }

  /** Overrides receive a zero-based month and the full year. */
  private get monthLabelText(): HeatmapCalendarData['monthLabelText'] {
    return this.calendarCallback('monthLabelText');
  }

  /** All calendar geometry uses the same optional canvas-local column and row origins.
   * Both callbacks also receive the index past the last cell to size the canvas. */
  get columnX(): HeatmapCalendarData['columnX'] {
    return this.calendarCallback('columnX');
  }

  get rowY(): HeatmapCalendarData['rowY'] {
    return this.calendarCallback('rowY');
  }

  /** A custom cellColor may need an independent key. Skip caption-only and out-of-ramp stops. */
  private warnOnLegendRampMismatch(): void {
    const rampColors = this.colorSteps.map((color) => sanitizeCssColor(color) ?? color);
    if (rampColors.length === 0) return;
    const legendColors = this.legendStops
      .filter((stop) => Boolean(stop.color) && stop.partOfRamp !== false)
      .map((stop) => sanitizeCssColor(stop.color ?? '') ?? stop.color ?? '');
    if (legendColors.length === 0) return;
    const sameLength = legendColors.length === rampColors.length;
    const sameOrder = sameLength && legendColors.every((color, index) => color === rampColors[index]);
    if (sameOrder) return;
    devWarnOnce(
      'lyra-heatmap-legend-ramp-mismatch',
      `<${this.host.localName}>: legendStops describes ${legendColors.length} colour(s) that do not ` +
        `match the ${rampColors.length} colorSteps the cells are painted from, so the legend may ` +
        'misdescribe the ramp. Supply legendStops built from the same array as colorSteps, or ' +
        'omit it to keep the built-in gradient key.'
    );
  }

  rebuildBoundedDecorations(): void {
    // Decorations are typed arrays, but a JS caller can assign anything: a non-array reads as empty.
    const list = <T>(value: unknown): readonly T[] => (Array.isArray(value) ? (value as T[]) : []);
    const annotations = list<HeatmapAnnotation>(this.host.annotations);
    const legendStops = list<HeatmapLegendStop>(this.host.legendStops);
    const colorSteps = list<unknown>(this.host.colorSteps);
    // Dense index loops skip sparse holes (which .slice().map() would preserve as undefined).
    const boundedAnnotations: HeatmapAnnotation[] = [];
    const annotationEnd = Math.min(annotations.length, MAX_HEATMAP_DECORATIONS);
    for (let index = 0; index < annotationEnd; index += 1) {
      if (!(index in annotations)) continue;
      const entry = annotations[index];
      boundedAnnotations.push(entry && typeof entry === 'object' ? entry : {});
    }
    this.annotations = boundedAnnotations;
    // A stop with neither a finite value nor its own label has nothing to print; drop it rather
    // than render "NaN".
    const boundedLegendStops: HeatmapLegendStop[] = [];
    const stopEnd = Math.min(legendStops.length, MAX_HEATMAP_DECORATIONS);
    for (let index = 0; index < stopEnd; index += 1) {
      if (!(index in legendStops)) continue;
      const entry = legendStops[index];
      if (
        entry != null &&
        (typeof entry.label === 'string' || (typeof entry.value === 'number' && Number.isFinite(entry.value)))
      ) {
        boundedLegendStops.push(entry);
      }
    }
    this.legendStops = boundedLegendStops;
    // A non-string step is no colour at all; it keeps its slot and paints the fallback colour.
    const boundedColorSteps: string[] = [];
    const stepEnd = Math.min(colorSteps.length, MAX_HEATMAP_DECORATIONS);
    for (let index = 0; index < stepEnd; index += 1) {
      if (!(index in colorSteps)) continue;
      const step = colorSteps[index];
      boundedColorSteps.push(typeof step === 'string' ? step : '');
    }
    this.colorSteps = boundedColorSteps;
    this.warnOnLegendRampMismatch();
    this.annotatedDates = new Set(
      this.annotations.flatMap((annotation) =>
        annotation.date == null ? [] : [annotation.date]
      )
    );
    this.annotatedPositions = new Set(
      this.annotations.flatMap((annotation) =>
        annotation.row == null || annotation.col == null
          ? []
          : [`${annotation.row}:${annotation.col}`]
      )
    );
    this.decorationProjectionTruncated =
      annotations.length > MAX_HEATMAP_DECORATIONS ||
      legendStops.length > MAX_HEATMAP_DECORATIONS ||
      colorSteps.length > MAX_HEATMAP_DECORATIONS;
  }

  get ownedInputTruncated(): boolean {
    return ['annotations', 'legendStops', 'colorSteps', 'selectedCells'].some(name => publicCollectionTruncation(this.host, name) !== undefined);
  }

  get projectionTruncated(): boolean {
    return this.decorationProjectionTruncated || this.ownedInputTruncated || this.cellProjectionTruncated;
  }

  get cellProjectionTruncated(): boolean {
    return this.mode === 'calendar'
      ? this.calendar.truncated
      : this.matrix.truncated;
  }

  projectedCellCount(): number {
    return this.mode === 'calendar'
      ? this.calendar.weekCount * 7
      : this.matrix.rowLabels.length * this.matrix.colLabels.length;
  }

  /** Refreshes the bounded matrix snapshot that paint, hit testing and the accessible cells all read. */
  rebuildCanonicalMatrixData(budget: number): void {
    this.matrix = this.dataField('kind') === 'matrix'
      ? projectHeatmapMatrix(this.host.data, budget, this.signedDomain ? Number.NaN : -1)
      : { rowLabels: [], colLabels: [], values: [], truncated: false };
  }

  /** `selectedCell` as a real matrix cell: integer coordinates inside the current grid, else null. */
  selectedMatrixPosition(): MatrixCellPos | null {
    const selected = this.host.selectedCell;
    if (!selected || typeof selected !== 'object') return null;
    const { row, col } = selected;
    return Number.isInteger(row) && Number.isInteger(col) &&
      row! >= 0 && row! < this.matrix.rowLabels.length && col! >= 0 && col! < this.matrix.colLabels.length
      ? { row: row!, col: col! }
      : null;
  }

  /** One scan per relevant update serves both legend and paint. The full calendar sets the scale. */
  computeValueRange(): [number, number] | null {
    // An explicit domain keeps separate heatmaps on a common scale.
    const pinned = this.resolvedDomain();
    if (pinned) return pinned;
    const source =
      this.mode === 'calendar'
        ? this.fullCalendar.cells.map((cell) => cell.value)
        : this.matrix.values.flat();
    return minMax(source.filter((v) => !this.isNoData(v)));
  }

  /** Sparse dates still have real coordinates. Missing days read as -1, or NaN for signed data. */
  calendarCellAt(pos: { week: number; weekday: number }): {
    date: string;
    value: number;
  } {
    return readCalendarCell(
      pos.week,
      pos.weekday,
      this.byPosition,
      this.dates,
      this.calendar.firstWeekStart,
      this.signedDomain,
    );
  }

  /** Resolves one calendar grid position's value while keeping a real signed `-1` distinct from
   * an absent day. Every calendar paint, text, predicate and event path uses this boundary. */
  calendarValueAt(week: number, weekday: number): number {
    return readCalendarValue(
      week,
      weekday,
      this.byPosition,
      this.signedDomain,
    );
  }

  /** For a stale cursor outside a shrunken grid, fall back to date arithmetic. */
  calendarDateAt(week: number, weekday: number): string {
    return readCalendarDate(
      week,
      weekday,
      this.dates,
      this.calendar.firstWeekStart,
    );
  }

  /** Builds the full calendar-mode cursor for a grid position, `date` included. Every calendar-mode
   *  `CalendarCellPos` in this component goes through here, so no call site can forget the date. */
  readonly calendarPos = (week: number, weekday: number): CalendarCellPos =>
    ({ week, weekday, date: this.calendarDateAt(week, weekday) });

  /** The raw numeric value at a cell position, in either mode — shared by `resolveCellText()`
   *  so a custom `cellText` formatter receives the same value the built-in template would use. */
  valueAt(pos: CellPos): number {
    if ('week' in pos) return this.calendarCellAt(pos).value;
    return this.matrix.values[pos.row]?.[pos.col] ?? -1;
  }

  /** Dispatches to the host-provided `cellInteractive` predicate when set, otherwise `true`
   *  (every cell interactive by default). */
  readonly interactive = (pos: CellPos): boolean => this.host.cellInteractive?.(pos, this.valueAt(pos)) ?? true;

  /** Positions represented by the optional DOM accessibility overlay. The
   * canvas paints empty calendar grid positions too, so those positions get a
   * real date and a no-data announcement just like pointer/keyboard hit tests. */
  index(): NonNullable<HeatmapCells['accessibleIndex']> {
    if (this.accessibleIndex) return this.accessibleIndex;
    const positions: CellPos[] = [];
    if (this.mode === 'calendar') {
      const { weekCount } = this.calendar;
      for (let week = 0; week < weekCount; week++) {
        for (let weekday = 0; weekday < 7; weekday++) {
          const pos = this.calendarPos(week, weekday);
          if (this.interactive(pos)) positions.push(pos);
        }
      }
    } else {
      for (let row = 0; row < this.matrix.rowLabels.length; row++) {
        for (let col = 0; col < this.matrix.colLabels.length; col++) {
          const pos = { row, col };
          if (this.interactive(pos)) positions.push(pos);
        }
      }
    }
    const byKey = new Map<string, number>();
    positions.forEach((position, index) => byKey.set(cellKey(position), index));
    return this.accessibleIndex = { positions, byKey };
  }

  positions(): readonly CellPos[] {
    return this.index().positions;
  }

  atKey(key: string): CellPos | null {
    const { positions, byKey } = this.index();
    const index = byKey.get(key);
    return index === undefined ? null : positions[index]!;
  }

  setCalendarWindow(visibleWeeks: number, locale: string): void {
    this.calendar = recentCalendarWeeks(
      this.fullCalendar,
      visibleWeeks,
      this.monthLabelText,
      locale,
    );
    this.byPosition = new Map(
      this.calendar.cells.map((cell) => [
        `${cell.week}:${cell.weekday}`,
        cell,
      ])
    );
    this.byDate = new Map(
      this.calendar.cells.map((cell) => [cell.date, cell])
    );
    const { firstWeekStart, weekCount } = this.calendar;
    this.dates = Array.from(
      { length: weekCount * 7 },
      (_, index) => isoDateAtOffset(firstWeekStart, index)
    );
  }

  rebuildCalendar(locale: string, budget: number, windowed: boolean): void {
    this.fullCalendar = buildCalendarGrid(this.calendarDays, this.weekStart, this.monthLabelText, locale, budget, windowed);
  }

  /** A change of domain or midpoint can change whether a negative day counts toward a quartile. */
  updateQuartiles(): void {
    this.sortedValues = this.fullCalendar.cells
      .map((cell) => cell.value)
      .filter((value) => !this.isNoData(value))
      .sort((a, b) => a - b);
  }
}
