import { getScratchCtx, resolveBoundedCanvasAllocation } from '../../../internal/canvas.js';
import { resolveCanvasColor } from '../../../internal/canvas-color.js';
import { forcedColorsActive } from '../../../internal/forced-color-chart.js';
import { sqrtStep } from './heatmap-scale.js';
import { resolveRgb, formatRgb, readToken } from './heatmap-colors.js';
import { normalizeBucketCount } from './heatmap-limits.js';
import { callerLabel, quartileBucket } from './calendar-grid.js';
import { getDateTimeFormat } from '../../../internal/intl-cache.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { finiteRange } from '../../../internal/numbers.js';
import { HeatmapLabelCache } from './heatmap-label-cache.js';
import {
  PAD_LEFT,
  PAD_TOP,
  ROW_LABEL_INSET,
  MAX_ROW_LABEL_FRACTION,
  MAX_COL_LABEL_HEIGHT,
  COL_LABEL_INSET,
  FALLBACK_NO_DATA_FILL,
  FALLBACK_STICKY_LABEL_BG,
  RAMP_STEPS,
  FALLBACK_SCALE_LO,
  FALLBACK_SCALE_HI,
  FALLBACK_LABEL_FONT,
  CAL_PAD_LEFT,
  CAL_WEEKDAY_LABEL_INSET,
  CAL_LABEL_H,
  RING_LINE_WIDTH,
  FALLBACK_FOCUS_RING_COLOR,
  FALLBACK_ANNOTATION_COLOR,
  FALLBACK_SELECTED_COLOR,
  SCOPED_COLOR,
  MAX_CANVAS_DIMENSION,
  MAX_CANVAS_PIXELS,
  MS_PER_DAY,
  CAL_MONTH_LABEL_GAP,
  mixRgb,
} from './heatmap-config.js';
import type { HeatmapScale, MatrixCellPos, CalendarCellPos, CellPos, LyraHeatmapMatrixGeometryChangeDetail, LyraHeatmapCalendarGeometry } from './heatmap-model.js';
import type { HeatmapCells } from './heatmap-cells.js';
import type { HeatmapLayout } from './heatmap-layout.js';
import type { HeatmapSelection } from './heatmap-selection.js';

// Match the full paint order. Controlled selection stays visible over annotations and under focus.
const RING_STATES = ['annotation', 'selected', 'focus'] as const;
type RingState = typeof RING_STATES[number];

type RgbaQuad = [number, number, number, number];

interface ForcedColorsCanvasPalette {
  readonly canvas: string;
  readonly canvasText: string;
  readonly highlight: string;
  readonly grayText: string;
  readonly stops: readonly [RgbaQuad, RgbaQuad, RgbaQuad, RgbaQuad];
  sample(t: number): string;
}

function mixQuad(a: RgbaQuad, b: RgbaQuad, t: number): RgbaQuad {
  const clamped = Math.min(1, Math.max(0, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * clamped),
    Math.round(a[1] + (b[1] - a[1]) * clamped),
    Math.round(a[2] + (b[2] - a[2]) * clamped),
    a[3] + (b[3] - a[3]) * clamped,
  ];
}

export function ringColor(cs: CSSStyleDeclaration, state: RingState, forced?: ForcedColorsCanvasPalette): string {
  if (forced) return state === 'selected' ? forced.canvasText : forced.highlight;
  if (state === 'annotation') return readToken(cs, 'annotation-color', FALLBACK_ANNOTATION_COLOR);
  if (state === 'selected') return readToken(cs, 'selected-color', FALLBACK_SELECTED_COLOR);
  return readToken(cs, 'focus-ring-color', FALLBACK_FOCUS_RING_COLOR);
}

function scaleEndpoints(cs: CSSStyleDeclaration): [string, string] {
  return [readToken(cs, 'scale-lo', FALLBACK_SCALE_LO), readToken(cs, 'scale-hi', FALLBACK_SCALE_HI)];
}

function labelColor(cs: CSSStyleDeclaration, forced?: ForcedColorsCanvasPalette): string {
  if (forced) return forced.canvasText;
  return cs.getPropertyValue('--lr-color-text-quiet').trim() || '#6b7280';
}

function focusRepaintBounds(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cellSize: number,
  cellHeight = cellSize
): { left: number; top: number; width: number; height: number; radius: number; rowRadius: number } {
  const padding = RING_LINE_WIDTH + 1;
  const dpr = ctx.getTransform().a;
  // Clear whole device pixels. Fractional clearing blends antialiased edge pixels twice.
  const left = Math.floor((x - padding) * dpr) / dpr;
  const top = Math.floor((y - padding) * dpr) / dpr;
  const right = Math.ceil((x + cellSize + padding) * dpr) / dpr;
  const bottom = Math.ceil((y + cellHeight + padding) * dpr) / dpr;
  return {
    left,
    top,
    width: right - left,
    height: bottom - top,
    radius: Math.ceil((2 * padding + 1 / dpr) / cellSize),
    rowRadius: Math.ceil((2 * padding + 1 / dpr) / cellHeight),
  };
}

function fillCell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  if (radius === 0) ctx.fillRect(x, y, width, height);
  else {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fill();
  }
}

interface PaintHost extends HTMLElement {
  readonly bucketCount: number;
  readonly scale: HeatmapScale;
  readonly cellColor?: (pos: CellPos, value: number) => string | undefined;
  readonly accessibleCells: boolean;
  readonly multiple: boolean;
  readonly rowLabelWidth?: number | 'auto';
  readonly colLabelHeight?: number | 'auto';
  requestUpdate(): void;
}

/** 2024-01-07, a Sunday: weekday `n` is named from this date plus `n` days. */
const WEEKDAY_NAME_ANCHOR = Date.UTC(2024, 0, 7);

interface PaintOptions {
  readonly canvas: HTMLCanvasElement | undefined;
  painted(): void;
  redraw(): void;
  focus(): CellPos | null;
  locale(): string;
  columnRotation(): number;
  columnInterval(): number;
  afterUpdate(callback: () => void, key: string): void;
  calendarGeometry(next: LyraHeatmapCalendarGeometry): void;
  matrixGeometry(next: LyraHeatmapMatrixGeometryChangeDetail): void;
}

/** Full and dirty-region paints share color, label and geometry caches. */
export class HeatmapPainter {
  constructor(
    private readonly host: PaintHost,
    private readonly cells: HeatmapCells,
    private readonly layout: HeatmapLayout,
    private readonly selection: HeatmapSelection,
    private readonly options: PaintOptions,
  ) {}

  /**
   * Bound rotated label height between the default band and the space available above the
   * matrix.
   */
  private measureColLabelHeight(cs: CSSStyleDeclaration): number {
    const labels = this.cells.matrix.colLabels;
    if (labels.length === 0) return PAD_TOP;
    const interval = this.options.columnInterval();
    let hasVisibleLabel = false;
    for (let index = 0; index < labels.length; index += interval) {
      if ((labels[index] ?? '').trim() !== '') {
        hasVisibleLabel = true;
        break;
      }
    }
    if (!hasVisibleLabel) return 0;
    const ctx = getScratchCtx(this.host.ownerDocument);
    if (!ctx) return PAD_TOP;
    ctx.font = readToken(cs, 'label-font', FALLBACK_LABEL_FONT);
    let widest = 0;
    for (let index = 0; index < labels.length; index += interval) {
      widest = Math.max(widest, this.labelWidth(ctx, labels[index] ?? ''));
    }
    // Horizontal labels fit the line box. Rotation projects label width onto the vertical axis.
    const radians = (this.options.columnRotation() * Math.PI) / 180;
    const projected = widest * Math.sin(radians);
    // Floor last, so the built-in band always wins over the ceiling rather than a small grid
    // resolving to something shorter than the default.
    return Math.max(
      PAD_TOP,
      Math.min(Math.ceil(projected) + COL_LABEL_INSET, MAX_COL_LABEL_HEIGHT),
    );
  }

  /** Measure in the paint font. Keep the default gutter floor and leave room for the matrix. */
  private measureRowLabelWidth(cs: CSSStyleDeclaration): number {
    const labels = this.cells.matrix.rowLabels;
    if (labels.length === 0) return PAD_LEFT;
    if (!labels.some((label) => (label ?? '').trim() !== '')) return 0;
    const ctx = getScratchCtx(this.host.ownerDocument);
    if (!ctx) return PAD_LEFT;
    ctx.font = readToken(cs, 'label-font', FALLBACK_LABEL_FONT);
    let widest = 0;
    for (const label of labels) widest = Math.max(widest, this.labelWidth(ctx, label ?? ''));
    const hostWidth = this.host.clientWidth;
    // The host-fraction ceiling never undercuts the built-in gutter on a narrow host.
    const cap = hostWidth > 0 ? Math.max(PAD_LEFT, hostWidth * MAX_ROW_LABEL_FRACTION) : Number.POSITIVE_INFINITY;
    return Math.min(Math.max(PAD_LEFT, Math.ceil(widest) + ROW_LABEL_INSET * 2), cap);
  }

  private labelCache?: HeatmapLabelCache;

  /** A paint never retains metrics across font loading, layout, theme or document changes. */
  withLabelCache(paint: () => void): void {
    const previous = this.labelCache;
    this.labelCache = new HeatmapLabelCache();
    try { paint(); } finally { this.labelCache = previous; }
  }

  private labelWidth(ctx: CanvasRenderingContext2D, label: string): number {
    return this.labelCache?.width(ctx, label) ?? ctx.measureText(label).width;
  }

  private ellipsize(ctx: CanvasRenderingContext2D, label: string, maxWidth: number): string {
    return this.labelCache?.clip(ctx, label, maxWidth, () => this.ellipsizeLabel(ctx, label, maxWidth)) ??
      this.ellipsizeLabel(ctx, label, maxWidth);
  }

  /** Omit the label if even one character plus the ellipsis would clip. */
  private ellipsizeLabel(ctx: CanvasRenderingContext2D, label: string, maxWidth: number): string {
    if (maxWidth <= 0) return '';
    if (this.labelWidth(ctx, label) <= maxWidth) return label;
    const characters = [...label];
    const shortened = (kept: number): string => `${characters.slice(0, kept).join('')}…`;
    let fits = 0;
    let most = characters.length - 1;
    while (fits < most) {
      const kept = (fits + most + 1) >> 1;
      if (this.labelWidth(ctx, shortened(kept)) <= maxWidth) fits = kept;
      else most = kept - 1;
    }
    return fits > 0 || this.labelWidth(ctx, '…') <= maxWidth ? shortened(fits) : '';
  }

  /** Widest rendered weekday label plus insets, with the same non-shrinking and host-fraction
   * safety bounds as the matrix row-label gutter. */
  private measureCalendarWeekdayLabelWidth(cs: CSSStyleDeclaration): number {
    const ctx = getScratchCtx(this.host.ownerDocument);
    if (!ctx) return CAL_PAD_LEFT;
    ctx.font = readToken(cs, 'label-font', FALLBACK_LABEL_FONT);
    let widest = 0;
    for (const label of this.weekdayLabels()) {
      if (label) widest = Math.max(widest, this.labelWidth(ctx, label));
    }
    const hostWidth = this.host.clientWidth || 0;
    const cap =
      hostWidth > 0
        ? Math.max(CAL_PAD_LEFT, hostWidth * MAX_ROW_LABEL_FRACTION)
        : Number.POSITIVE_INFINITY;
    return Math.min(
      Math.max(
        CAL_PAD_LEFT,
        Math.ceil(widest) + CAL_WEEKDAY_LABEL_INSET * 2
      ),
      cap
    );
  }
  private cachedRamp: {
    key: string;
    colors: string[];
    loRgb: [number, number, number, number];
    hiRgb: [number, number, number, number];
  } | null = null;

  /** The resolved theme tokens a draw reads, joined; unchanged means a theme signal repaints nothing. */
  paintedTheme?: string;

  resetTheme(): void {
    this.invalidateRamp();
    this.paintedTheme = undefined;
    this.canvasColorCache.clear();
  }

  /** The ramp key uses the authored expressions, including any CSS variables. */
  invalidateRamp(): void {
    this.resolvedStepsMemo = undefined;
    this.cachedRamp = null;
  }

  themeChanged(): boolean {
    this.resolvedStepsMemo = undefined;
    const signature = this.themeSignature();
    const resized = this.layout.refreshAccessibleTargetSize();
    // A cellColor callback may return var() colours this signature cannot see.
    if (!resized && signature === this.paintedTheme && !this.host.cellColor) return false;
    this.paintedTheme = signature;
    this.cachedRamp = null;
    return true;
  }

  private forcedColorsPalette(): ForcedColorsCanvasPalette | undefined {
    const view = this.host.ownerDocument.defaultView;
    if (!forcedColorsActive(view)) return undefined;
    const canvas = resolveCanvasColor(this.host, 'Canvas', FALLBACK_STICKY_LABEL_BG);
    const canvasText = resolveCanvasColor(this.host, 'CanvasText', '#000000');
    const highlight = resolveCanvasColor(this.host, 'Highlight', FALLBACK_SCALE_HI);
    const grayText = resolveCanvasColor(this.host, 'GrayText', FALLBACK_NO_DATA_FILL);
    const doc = this.host.ownerDocument;
    const canvasRgb = resolveRgb(canvas, FALLBACK_STICKY_LABEL_BG, doc);
    const grayTextRgb = resolveRgb(grayText, FALLBACK_NO_DATA_FILL, doc);
    const highlightRgb = resolveRgb(highlight, FALLBACK_SCALE_HI, doc);
    const canvasTextRgb = resolveRgb(canvasText, '#000000', doc);
    const lowStep = mixQuad(canvasRgb, grayTextRgb, 0.35);
    const stops: readonly [RgbaQuad, RgbaQuad, RgbaQuad, RgbaQuad] = [lowStep, grayTextRgb, highlightRgb, canvasTextRgb];
    return {
      canvas,
      canvasText,
      highlight,
      grayText,
      stops,
      sample: (t: number) => {
        const clamped = finiteRange(t, 0, 0, 1);
        const scaled = clamped * 3;
        const segment = Math.min(2, Math.floor(scaled));
        return mixRgb(stops[segment]!, stops[segment + 1]!, scaled - segment);
      },
    };
  }

  themeSignature(): string {
    const cs = this.host.ownerDocument.defaultView?.getComputedStyle(this.host);
    if (!cs) return '';
    const forced = this.forcedColorsPalette();
    return [
      forced ? 'forced' : 'normal',
      ...(forced ? [forced.canvas, forced.canvasText, forced.highlight, forced.grayText] : []),
      ...scaleEndpoints(cs),
      readToken(cs, 'no-data-fill', FALLBACK_NO_DATA_FILL),
      labelColor(cs, forced),
      readToken(cs, 'label-font', FALLBACK_LABEL_FONT),
      ringColor(cs, 'focus', forced),
      ringColor(cs, 'annotation', forced),
      ringColor(cs, 'selected', forced),
      this.stickyLabelBg(cs, forced),
      ...this.resolvedColorSteps(),
      // currentColor and light-dark() tokens resolve against these, without their text changing.
      cs.color,
      cs.getPropertyValue('color-scheme'),
    ].join('\u0000');
  }

  private stickyLabelBg(cs: CSSStyleDeclaration, forced = this.forcedColorsPalette()): string {
    if (forced) return forced.canvas;
    const token = readToken(cs, 'sticky-label-bg', FALLBACK_STICKY_LABEL_BG);
    const color = SCOPED_COLOR.test(token) ? this.resolveScopedColor(token, FALLBACK_STICKY_LABEL_BG) : token;
    return formatRgb(resolveRgb(color, FALLBACK_STICKY_LABEL_BG, this.host.ownerDocument));
  }

  /**
   * Use independent rings and distinct selection and focus dashes for forced colors or tiny
   * cells.
   */
  private strokeCellState(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    state: RingState,
    color: string,
    paintedShape?: ReturnType<HeatmapLayout['matrixCellShape']> | null
  ): void {
    // Matrix callers and full calendar passes hand over the shape they painted (null: square);
    // single-cell calendar repaints derive it here.
    const shape = paintedShape === undefined ? this.layout.calendarCellShape(size) : paintedShape;
    const width = shape?.custom ? shape.w : size;
    const height = shape?.custom ? shape.h : size;
    if (shape?.custom) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, shape.w, shape.h, shape.radius);
      ctx.clip();
    }
    this.strokeRing(ctx, x, y, width, height, state, color, shape?.custom ? shape.radius : 0);
    if (shape?.custom) ctx.restore();
  }

  /** One dashed ring inside the box. Each state has its own inset and dash, so rings stay apart. */
  strokeRing(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    state: RingState,
    color: string,
    radius = 0,
  ): void {
    const requestedInset =
      state === 'annotation' ? 0.5 : state === 'selected' ? 3.5 : 6.5;
    const inset = Math.min(
      requestedInset,
      Math.max(0.5, (Math.min(width, height) - RING_LINE_WIDTH - 1) / 2)
    );
    const w = Math.max(1, width - inset * 2);
    const h = Math.max(1, height - inset * 2);
    ctx.lineWidth = RING_LINE_WIDTH;
    ctx.strokeStyle = color;
    ctx.setLineDash?.(
      state === 'annotation' ? [] : state === 'selected' ? [4, 2] : [1, 2]
    );
    if (radius > 0) {
      ctx.beginPath();
      ctx.roundRect(x + inset, y + inset, w, h, Math.max(0, radius - inset));
      ctx.stroke();
    } else ctx.strokeRect(x + inset, y + inset, w, h);
    ctx.setLineDash?.([]);
  }

  /** Resolves a safe caller-supplied ramp color in this element's live token scope; canvas cannot read `var()`. */
  private resolveColorStep(color: string, fallback: string): string {
    const safe = sanitizeCssColor(color);
    if (!safe) return fallback;
    return this.resolveScopedColor(safe, fallback);
  }

  /**
   * Resolve scoped values such as var(), currentColor and light-dark() in the host theme. A
   * sentinel detects rejected keywords or system colors so the scratch context cannot leak its
   * previous fill.
   */
  private resolveScopedColor(color: string, fallback: string): string {
    const ctx = SCOPED_COLOR.test(color) ? null : getScratchCtx(this.host.ownerDocument);
    if (ctx) {
      ctx.fillStyle = 'rgb(1, 2, 3)';
      const rejected = ctx.fillStyle;
      ctx.fillStyle = color;
      if (ctx.fillStyle !== rejected) return ctx.fillStyle;
    }
    return resolveCanvasColor(this.host, color, fallback);
  }

  private resolvedStepsMemo?: { source: readonly string[]; document: Document; colors: readonly string[] };
  private resolvedColorSteps(): readonly string[] {
    const source = this.cells.colorSteps;
    if (this.resolvedStepsMemo?.source !== source || this.resolvedStepsMemo.document !== this.host.ownerDocument) {
      this.resolvedStepsMemo = { source, document: this.host.ownerDocument, colors: source.map(step => this.resolveColorStep(step, '')) };
    }
    return this.resolvedStepsMemo.colors;
  }

  colorRamp(
    bucketCount: number,
    cs: CSSStyleDeclaration,
    forced = this.forcedColorsPalette(),
  ): {
    colors: string[];
    loRgb: [number, number, number, number];
    hiRgb: [number, number, number, number];
  } {
    if (forced) {
      const normalizedBucketCount = normalizeBucketCount(bucketCount);
      const key = `forced\u0000${forced.canvas}\u0000${forced.grayText}\u0000${forced.highlight}\u0000${forced.canvasText}\u0000${normalizedBucketCount}`;
      if (this.cachedRamp?.key === key) return this.cachedRamp;
      const colors = Array.from({ length: normalizedBucketCount }, (_, i) =>
        forced.sample(normalizedBucketCount <= 1 ? 1 : i / (normalizedBucketCount - 1))
      );
      this.cachedRamp = { key, colors, loRgb: forced.stops[0], hiRgb: forced.stops[3] };
      return this.cachedRamp;
    }
    const steps = this.cells.colorSteps;
    if (steps && steps.length >= 2) {
      const key = `steps\u0000${steps.join('\u0000')}`;
      if (this.cachedRamp?.key === key) return this.cachedRamp;
      const resolved = this.resolvedColorSteps().map((color, index) => color ||
        (index === steps.length - 1 ? FALLBACK_SCALE_HI : FALLBACK_SCALE_LO));
      const colors = resolved.map((color) =>
        formatRgb(resolveRgb(color, FALLBACK_SCALE_LO, this.host.ownerDocument))
      );
      const loRgb = resolveRgb(
        resolved[0]!,
        FALLBACK_SCALE_LO,
        this.host.ownerDocument
      );
      const hiRgb = resolveRgb(
        resolved[resolved.length - 1]!,
        FALLBACK_SCALE_HI,
        this.host.ownerDocument
      );
      this.cachedRamp = { key, colors, loRgb, hiRgb };
      return this.cachedRamp;
    }
    // Scope-dependent tokens resolve in this element's own theme scope; the shared scratch canvas
    // used below has no `color` or `color-scheme` of its own.
    const scoped = (token: string, fallback: string): string =>
      SCOPED_COLOR.test(token) ? this.resolveScopedColor(token, fallback) : token;
    const [loToken, hiToken] = scaleEndpoints(cs);
    const scaleLo = scoped(loToken, FALLBACK_SCALE_LO), scaleHi = scoped(hiToken, FALLBACK_SCALE_HI);
    const normalizedBucketCount = normalizeBucketCount(bucketCount);
    const key = `${scaleLo}\u0000${scaleHi}\u0000${normalizedBucketCount}`;
    if (this.cachedRamp?.key === key) return this.cachedRamp;
    const loRgb = resolveRgb(scaleLo, FALLBACK_SCALE_LO, this.host.ownerDocument);
    const hiRgb = resolveRgb(scaleHi, FALLBACK_SCALE_HI, this.host.ownerDocument);
    const colors = Array.from({ length: normalizedBucketCount }, (_, i) =>
      mixRgb(loRgb, hiRgb, i / (normalizedBucketCount - 1))
    );
    this.cachedRamp = { key, colors, loRgb, hiRgb };
    return this.cachedRamp;
  }

  /** Label Monday, Wednesday and Friday at their rows relative to the configured week start. */
  private weekdayLabels(): string[] {
    const formatter = getDateTimeFormat(this.options.locale() || undefined, {
      weekday: 'short',
      timeZone: 'UTC',
    });
    const labels = ['', '', '', '', '', '', ''];
    const labelText = this.cells.weekdayLabelText;
    for (const weekday of [1, 3, 5]) {
      const row = (weekday - this.cells.weekStart + 7) % 7;
      // Named from a fixed Sunday-anchored week, never from the grid's own dates: an empty grid has
      // no real first week to count from.
      labels[row] =
        callerLabel(() => labelText?.(weekday)) ??
        formatter.format(new Date(WEEKDAY_NAME_ANCHOR + weekday * MS_PER_DAY));
    }
    return labels;
  }

  /** A focus repaint touching either calendar axis must reuse the full draw's label truncation. */
  private paintCalendarAxisLabels(
    ctx: CanvasRenderingContext2D,
    cellSize: number,
    cs: CSSStyleDeclaration,
    monthLabels: readonly { week: number; label: string }[],
    months = true,
    weekdays = true,
    forced = this.forcedColorsPalette(),
  ): void {
    ctx.fillStyle = labelColor(cs, forced);
    ctx.font = readToken(cs, 'label-font', FALLBACK_LABEL_FONT);
    if (months) {
      const canvasRight = this.layout.columnXFor(Math.max(1, this.cells.calendar.weekCount));
      const placed: { label: string; x: number; end: number; span: number }[] = [];
      monthLabels.forEach((month, index) => {
        const label = this.ellipsize(ctx, month.label, canvasRight);
        if (!label) return;
        const width = this.labelWidth(ctx, label);
        // Shift the last label inside the canvas. On collision prefer the month spanning more
        // weeks, then the earlier one.
        const x = Math.max(0, Math.min(this.layout.columnXFor(month.week), canvasRight - width));
        const nextWeek = monthLabels[index + 1]?.week ?? Math.max(month.week + 1, this.cells.calendar.weekCount);
        const entry = { label, x, end: x + width + CAL_MONTH_LABEL_GAP, span: nextWeek - month.week };
        let previous = placed[placed.length - 1];
        while (previous && entry.x < previous.end && entry.span > previous.span) {
          placed.pop();
          previous = placed[placed.length - 1];
        }
        if (previous && entry.x < previous.end) return;
        placed.push(entry);
      });
      for (const { label, x } of placed) ctx.fillText(label, x, CAL_LABEL_H - 4);
    }
    if (weekdays) {
      const available = this.layout.calendarPadLeft - CAL_WEEKDAY_LABEL_INSET * 2;
      this.weekdayLabels().forEach((label, weekday) => {
        const shown = label ? this.ellipsize(ctx, label, available) : '';
        if (shown) {
          ctx.fillText(
            shown,
            CAL_WEEKDAY_LABEL_INSET,
            this.layout.rowYFor(weekday) + cellSize - 1
          );
        }
      });
    }
  }

  paintCalendar(): void {
    if (!this.options.canvas) return;
    const { weekCount, monthLabels } = this.cells.calendar;
    // Resolve the auto gutter in the paint font first. It sets the origin for layout, hits and
    // overlays.
    const cs = this.host.ownerDocument.defaultView?.getComputedStyle(this.host);
    if (!cs) return;
    if (this.cells.weekdayLabelWidth === 'auto') {
      this.layout.resolvedCalendarWeekdayLabelWidth =
        this.measureCalendarWeekdayLabelWidth(cs);
    }
    if (this.layout.calendarWindowEnabled && weekCount !== this.layout.visibleCalendarWeeks()) {
      this.options.afterUpdate(() => this.host.requestUpdate(), 'heatmap-calendar-window-measure');
      return;
    }
    const spacing = this.layout.calendarSpacing();
    const cellSize = spacing.cellSize;
    this.layout.paintColumns = this.layout.weekOrigins(spacing);
    this.layout.paintRows = this.layout.dayOrigins(spacing);
    const w = this.layout.columnXFor(Math.max(1, weekCount));
    // Measure one row past the last weekday so custom row spacing cannot clip the canvas.
    const h = this.layout.rowYFor(7);
    const ctx = this.sizeCanvas(this.options.canvas, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);

    const fill = this.fillContext(normalizeBucketCount(this.host.bucketCount), cs, 'calendar');
    const forced = fill.forced;
    this.canvasColorCache.clear();
    for (let week = 0; week < weekCount; week++) {
      for (let weekday = 0; weekday < 7; weekday++) {
        this.paintCalendarCell(ctx, week, weekday, cellSize, spacing.radius, fill);
      }
    }

    // Reuse the measured ring clip across the pass. Null means square.
    const ringShape = spacing.radius > 0
      ? { w: cellSize, h: cellSize, radius: Math.min(spacing.radius, cellSize / 2), custom: true }
      : null;

    if (this.cells.annotations.length) {
      const annotationColor = ringColor(cs, 'annotation', forced);
      for (const ann of this.cells.annotations) {
        if (ann.date == null) continue;
        const match = this.cells.byDate.get(ann.date);
        if (!match) continue;
        const x = this.layout.columnXFor(match.week);
        const y = this.layout.rowYFor(match.weekday);
        this.strokeCellState(ctx, x, y, cellSize, 'annotation', annotationColor, ringShape);
      }
    }

    let selectedColor: string | undefined;
    for (const match of this.selection.paintPositions()) {
      if ('week' in match) {
        const x = this.layout.columnXFor(match.week);
        const y = this.layout.rowYFor(match.weekday);
        selectedColor ??= ringColor(cs, 'selected', forced);
        this.strokeCellState(ctx, x, y, cellSize, 'selected', selectedColor, ringShape);
      }
    }

    const ringed = this.options.focus();
    if (ringed && 'week' in ringed) {
      const { week, weekday } = ringed;
      if (week < weekCount && weekday < 7) {
        const x = this.layout.columnXFor(week);
        const y = this.layout.rowYFor(weekday);
        this.strokeCellState(
          ctx,
          x,
          y,
          cellSize,
          'focus',
          ringColor(cs, 'focus', forced),
          ringShape
        );
      }
    }

    this.paintCalendarAxisLabels(ctx, cellSize, cs, monthLabels, true, true, forced);
    this.options.painted();
    if (this.recordCalendarGeometry(spacing, weekCount) && this.host.accessibleCells) {
      this.options.afterUpdate(
        () => this.host.requestUpdate(),
        'heatmap-calendar-accessible-geometry'
      );
    }
  }

  fillContext(bucketCount: number, cs: CSSStyleDeclaration, mode: 'matrix' | 'calendar') {
    const [lo, hi] = this.cells.range ?? [0, 1];
    const forced = this.forcedColorsPalette();
    return {
      ramp: this.colorRamp(bucketCount, cs, forced),
      noData: forced ? forced.canvas : readToken(cs, 'no-data-fill', FALLBACK_NO_DATA_FILL),
      forced,
      lo,
      hi,
      mode,
      styles: cs,
    };
  }

  private cellFill(
    value: number,
    override: string | undefined,
    fill: ReturnType<HeatmapPainter['fillContext']>,
  ): string {
    const { ramp, noData, forced, lo, hi, mode, styles } = fill;
    if (override != null) return this.resolveCellColor(override, styles);
    if (this.cells.isNoData(value)) return noData;
    if (this.host.scale === 'sqrt') {
      const step = sqrtStep(value, hi, ramp.colors.length);
      return step < 0 ? noData : ramp.colors[step]!;
    }
    if (this.cells.colorSteps.length >= 2) {
      return ramp.colors[this.cells.rampBucket(value, lo, hi, ramp.colors.length)]!;
    }
    if (mode === 'calendar') {
      return ramp.colors[quartileBucket(value, this.cells.sortedValues, ramp.colors.length)]!;
    }
    if (forced) return forced.sample(this.cells.rampAlpha(value, lo, hi));
    return mixRgb(ramp.loRgb, ramp.hiRgb, this.cells.rampAlpha(value, lo, hi));
  }

  strokeForcedNoDataEdge(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number,
    forced: ForcedColorsCanvasPalette,
  ): void {
    if (w < 4 || h < 4) return;
    ctx.strokeStyle = forced.grayText;
    ctx.lineWidth = 1;
    if (radius > 0) {
      ctx.beginPath();
      ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, Math.max(0, radius - 0.5));
      ctx.stroke();
    } else {
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
  }

  private paintMatrixCell(
    ctx: CanvasRenderingContext2D,
    row: number,
    col: number,
    x: number,
    y: number,
    shape: ReturnType<HeatmapLayout['matrixCellShape']>,
    fill: ReturnType<HeatmapPainter['fillContext']>,
  ): void {
    const value = this.cells.matrix.values[row]?.[col] ?? Number.NaN;
    const override = this.host.cellColor?.({ row, col }, value);
    ctx.fillStyle = this.cellFill(value, override, fill);
    fillCell(ctx, x, y, shape.w, shape.h, shape.radius);
    if (fill.forced && override == null && this.cells.isNoData(value)) {
      this.strokeForcedNoDataEdge(ctx, x, y, shape.w, shape.h, shape.radius, fill.forced);
    }
  }

  private paintMatrixFocusOverlays(
    ctx: CanvasRenderingContext2D,
    row: number,
    col: number,
    cellSize: number,
    rowHeight: number,
    shape: ReturnType<HeatmapLayout['matrixCellShape']>,
    cs: CSSStyleDeclaration,
    state: RingState,
    forced?: ForcedColorsCanvasPalette,
  ): void {
    if (state === 'annotation') {
      if (!this.cells.annotatedPositions.has(`${row}:${col}`)) return;
    } else if (state === 'selected') {
      if (!this.selection.contains({ row, col })) return;
    } else {
      const focused = this.options.focus();
      if (!focused || !('row' in focused) || focused.row !== row || focused.col !== col) return;
    }
    const x = this.layout.matrixPadLeft + col * cellSize;
    const y = this.layout.matrixPadTop + row * rowHeight;
    this.strokeCellState(ctx, x, y, cellSize, state, ringColor(cs, state, forced), shape);
  }

  paintMatrixFocusCell(pos: MatrixCellPos | null): void {
    if (!pos || !this.options.canvas) return;
    const rows = this.cells.matrix.rowLabels.length;
    const cols = this.cells.matrix.colLabels.length;
    if (pos.row < 0 || pos.row >= rows || pos.col < 0 || pos.col >= cols)
      return;
    const cellSize = this.layout.matrixCellSize(cols);
    const rowHeight = this.layout.matrixRowHeight(cellSize);
    const shape = this.layout.matrixCellShape(cellSize, rowHeight);
    const padLeft = this.layout.matrixPadLeft;
    const padTop = this.layout.matrixPadTop;
    const x = padLeft + pos.col * cellSize;
    const y = padTop + pos.row * rowHeight;
    const ctx = this.options.canvas.getContext('2d');
    if (!ctx) return;
    const cs = this.host.ownerDocument.defaultView?.getComputedStyle(this.host);
    if (!cs) return;
    const { left, top, width, height, radius, rowRadius } =
      focusRepaintBounds(ctx, x, y, cellSize, rowHeight);
    // Include intersecting neighbors even at minimum cell size. Limit restoration to the dirty
    // rectangle regardless of matrix dimensions.
    const firstRow = Math.max(0, pos.row - rowRadius);
    const lastRow = Math.min(rows - 1, pos.row + rowRadius);
    const firstCol = Math.max(0, pos.col - radius);
    const lastCol = Math.min(cols - 1, pos.col + radius);
    const fill = this.fillContext(RAMP_STEPS, cs, 'matrix');
    // A second clip multiplies antialiased masks even on device-pixel boundaries. Rasterize
    // whole neighboring cells offscreen and copy only the dirty region.
    const scratch = rowHeight === cellSize ? undefined : this.host.ownerDocument.createElement('canvas');
    const dpr = ctx.getTransform().a;
    const scratchLeft = Math.floor((this.layout.matrixPadLeft + firstCol * cellSize - RING_LINE_WIDTH - 1) * dpr) / dpr;
    const scratchTop = Math.floor((this.layout.matrixPadTop + firstRow * rowHeight - RING_LINE_WIDTH - 1) * dpr) / dpr;
    if (scratch) {
      const right = Math.ceil((this.layout.matrixPadLeft + (lastCol + 1) * cellSize + RING_LINE_WIDTH + 1) * dpr);
      const bottom = Math.ceil((this.layout.matrixPadTop + (lastRow + 1) * rowHeight + RING_LINE_WIDTH + 1) * dpr);
      scratch.width = right - Math.round(scratchLeft * dpr);
      scratch.height = bottom - Math.round(scratchTop * dpr);
    }
    const paintCtx = scratch?.getContext('2d') ?? ctx;
    if (scratch && paintCtx === ctx) {
      this.options.redraw();
      return;
    }
    paintCtx.save();
    try {
      if (scratch) paintCtx.setTransform(dpr, 0, 0, dpr, -scratchLeft * dpr, -scratchTop * dpr);
      else {
        paintCtx.beginPath();
        paintCtx.rect(left, top, width, height);
        paintCtx.clip();
        paintCtx.clearRect(left, top, width, height);
      }
      for (let row = firstRow; row <= lastRow; row++) {
        for (let col = firstCol; col <= lastCol; col++) {
          this.paintMatrixCell(paintCtx, row, col, padLeft + col * cellSize, padTop + row * rowHeight, shape, fill);
        }
      }
      for (const state of RING_STATES) {
        for (let row = firstRow; row <= lastRow; row++) {
          for (let col = firstCol; col <= lastCol; col++) {
            this.paintMatrixFocusOverlays(paintCtx, row, col, cellSize, rowHeight, shape, cs, state, fill.forced);
          }
        }
      }
      if (left < this.layout.matrixPadLeft)
        this.paintMatrixRowLabels(paintCtx, this.layout.matrixPadLeft, this.layout.matrixPadTop, rowHeight, cs, { top, bottom: top + height }, fill.forced);
      if (top < this.layout.matrixPadTop)
        this.paintMatrixColLabels(paintCtx, this.layout.matrixPadLeft, this.layout.matrixPadTop, cellSize, cs, { first: firstCol, last: lastCol }, fill.forced);
    } finally {
      paintCtx.restore();
    }
    if (scratch) {
      ctx.save();
      try {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(left * dpr, top * dpr, width * dpr, height * dpr);
        ctx.drawImage(scratch,
          Math.round((left - scratchLeft) * dpr), Math.round((top - scratchTop) * dpr),
          Math.round(width * dpr), Math.round(height * dpr),
          Math.round(left * dpr), Math.round(top * dpr), Math.round(width * dpr), Math.round(height * dpr));
      } finally {
        ctx.restore();
      }
    }
  }

  private paintCalendarCell(
    ctx: CanvasRenderingContext2D,
    week: number,
    weekday: number,
    cellSize: number,
    radius: number,
    fill: ReturnType<HeatmapPainter['fillContext']>,
  ): void {
    const value = this.cells.calendarValueAt(week, weekday);
    const override = this.host.cellColor?.(this.cells.calendarPos(week, weekday), value);
    const x = this.layout.columnXFor(week);
    const y = this.layout.rowYFor(weekday);
    ctx.fillStyle = this.cellFill(value, override, fill);
    fillCell(ctx, x, y, cellSize, cellSize, radius);
    if (fill.forced && override == null && this.cells.isNoData(value)) {
      this.strokeForcedNoDataEdge(ctx, x, y, cellSize, cellSize, radius, fill.forced);
    }
  }

  /**
   * Reuse equal calendarGeometry snapshots. Emit lr-calendar-geometry-change only on
   * replacement.
   */
  private recordCalendarGeometry(
    spacing: ReturnType<HeatmapLayout['calendarSpacing']>,
    weekCount: number
  ): boolean {
    const next: LyraHeatmapCalendarGeometry = {
      padLeft: this.layout.calendarPadLeft,
      padTop: CAL_LABEL_H,
      cellSize: spacing.cellSize,
      cellWidth: spacing.cellSize,
      cellHeight: spacing.cellSize,
      cellGapX: spacing.gapX,
      cellGapY: spacing.gapY,
      cellRadius: spacing.radius,
      weekCount,
      firstDayOfWeek: this.cells.weekStart,
      ...(this.layout.calendarWindowEnabled && weekCount > 0 ? {
        visibleStart: this.cells.dates[0]!,
        visibleEnd: this.cells.dates[weekCount * 7 - 1]!,
      } : {}),
    };
    const previous = this.layout.paintedCalendar;
    if (
      previous &&
      previous.visibleStart === next.visibleStart &&
      (Object.keys(next) as (keyof LyraHeatmapCalendarGeometry)[]).every(
        (key) => previous[key] === next[key]
      )
    )
      return false;
    const frozen = Object.freeze(next);
    this.layout.paintedCalendar = frozen;
    this.options.calendarGeometry(frozen);
    return true;
  }

  private paintCalendarFocusOverlays(
    ctx: CanvasRenderingContext2D,
    week: number,
    weekday: number,
    cellSize: number,
    cs: CSSStyleDeclaration,
    state: RingState,
    forced?: ForcedColorsCanvasPalette,
  ): void {
    if (state === 'focus') {
      const focused = this.options.focus();
      if (!focused || !('week' in focused) || focused.week !== week || focused.weekday !== weekday) return;
    } else {
      const date = this.cells.calendarDateAt(week, weekday);
      if (state === 'annotation') {
        if (!this.cells.byDate.has(date) || !this.cells.annotatedDates.has(date)) return;
      } else if ((!this.host.multiple && !this.cells.byDate.has(date)) ||
        !this.selection.contains({ week, weekday, date })) return;
    }
    const x = this.layout.columnXFor(week);
    const y = this.layout.rowYFor(weekday);
    this.strokeCellState(ctx, x, y, cellSize, state, ringColor(cs, state, forced));
  }

  paintCalendarFocusCell(pos: CalendarCellPos | null): void {
    if (!pos || !this.options.canvas) return;
    const { weekCount } = this.cells.calendar;
    if (
      pos.week < 0 ||
      pos.week >= weekCount ||
      pos.weekday < 0 ||
      pos.weekday >= 7
    )
      return;
    const cellSize = this.layout.calendarSpacing().cellSize;
    const x = this.layout.columnXFor(pos.week);
    const y = this.layout.rowYFor(pos.weekday);
    const ctx = this.options.canvas.getContext('2d');
    if (!ctx) return;
    const cs = this.host.ownerDocument.defaultView?.getComputedStyle(this.host);
    if (!cs) return;
    const { left, top, width, height, radius } = focusRepaintBounds(ctx, x, y, cellSize);
    // Even custom calendar spacing advances by at least one cell, so this neighborhood covers
    // every affected ring.
    const firstWeek = Math.max(0, pos.week - radius);
    const lastWeek = Math.min(weekCount - 1, pos.week + radius);
    const firstDay = Math.max(0, pos.weekday - radius);
    const lastDay = Math.min(6, pos.weekday + radius);
    const fill = this.fillContext(normalizeBucketCount(this.host.bucketCount), cs, 'calendar');
    const cellRadius = this.layout.calendarSpacing().radius;
    ctx.save();
    try {
      ctx.beginPath();
      ctx.rect(left, top, width, height);
      ctx.clip();
      ctx.clearRect(left, top, width, height);
      for (let week = firstWeek; week <= lastWeek; week++) {
        for (let day = firstDay; day <= lastDay; day++) {
          this.paintCalendarCell(ctx, week, day, cellSize, cellRadius, fill);
        }
      }
      for (const state of RING_STATES) {
        for (let week = firstWeek; week <= lastWeek; week++) {
          for (let day = firstDay; day <= lastDay; day++) {
            this.paintCalendarFocusOverlays(ctx, week, day, cellSize, cs, state, fill.forced);
          }
        }
      }
      // Restore the axis pixels the dirty rectangle intersects: months above the first row, weekdays beside the first week.
      this.paintCalendarAxisLabels(ctx, cellSize, cs, this.cells.calendar.monthLabels,
        top < CAL_LABEL_H, left < this.layout.calendarPadLeft, fill.forced);
    } finally {
      ctx.restore();
    }
  }

  paintMatrix(): void {
    if (!this.options.canvas) return;
    const rows = this.cells.matrix.rowLabels.length;
    const cols = this.cells.matrix.colLabels.length;
    // One computed-style resolution per draw pass, threaded through every
    // token reader below.
    const cs = this.host.ownerDocument.defaultView?.getComputedStyle(this.host);
    if (!cs) return;
    // A matrix can connect in a hidden panel before its inherited target size resolves.
    if (this.layout.axes !== 'none') this.layout.refreshAccessibleTargetSize(cs);
    // Settle the gutter before deriving geometry for drawing and hit testing.
    if (this.host.rowLabelWidth === 'auto') {
      this.layout.resolvedRowLabelWidth = this.measureRowLabelWidth(cs);
    }
    if (this.host.colLabelHeight === 'auto') {
      this.layout.resolvedColLabelHeight = this.measureColLabelHeight(cs);
    }
    const padLeft = this.layout.matrixPadLeft;
    const padTop = this.layout.matrixPadTop;
    const cellSize = this.layout.matrixCellSize(cols);
    const rowHeight = this.layout.matrixRowHeight(cellSize);
    const shape = this.layout.matrixCellShape(cellSize, rowHeight);
    const dimensions = shape.custom
      ? { cellWidth: shape.w, cellHeight: shape.h, cellRadius: shape.radius }
      : {};
    const previous = this.layout.paintedMatrix;
    const geometry =
      previous &&
      previous.padLeft === padLeft &&
      previous.padTop === padTop &&
      previous.cellSize === cellSize &&
      previous.rowHeight === (rowHeight === cellSize ? undefined : rowHeight) &&
      previous.cellWidth === dimensions.cellWidth &&
      previous.cellHeight === dimensions.cellHeight &&
      previous.cellRadius === dimensions.cellRadius
        ? previous
        : Object.freeze({ padLeft, padTop, cellSize,
            ...(rowHeight === cellSize ? {} : { rowHeight }), ...dimensions });
    // Keep matrixGeometry identical to the last change event's detail until the geometry
    // changes.
    this.layout.paintedMatrix = geometry;
    const geometryChanged = geometry !== previous;
    if (geometryChanged) {
      this.options.matrixGeometry(geometry);
    }
    const w = padLeft + cols * cellSize;
    const h = padTop + rows * rowHeight;
    const ctx = this.sizeCanvas(this.options.canvas, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);

    const fill = this.fillContext(RAMP_STEPS, cs, 'matrix');
    const forced = fill.forced;
    this.canvasColorCache.clear();
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        this.paintMatrixCell(ctx, row, col, padLeft + col * cellSize, padTop + row * rowHeight, shape, fill);
      }
    }

    // Stroke annotations after the fill using their independent color so they remain visible
    // across the ramp.
    if (this.cells.annotations.length) {
      const annotationColor = ringColor(cs, 'annotation', forced);
      for (const ann of this.cells.annotations) {
        if (ann.row == null || ann.col == null) continue;
        if (ann.row < 0 || ann.row >= rows || ann.col < 0 || ann.col >= cols)
          continue;
        const x = padLeft + ann.col * cellSize;
        const y = padTop + ann.row * rowHeight;
        this.strokeCellState(ctx, x, y, cellSize, 'annotation', annotationColor, shape);
      }
    }

    let selectedColor: string | undefined;
    for (const selected of this.selection.paintPositions()) {
      if (!('row' in selected)) continue;
      const { row, col } = selected;
      if (row >= 0 && row < rows && col >= 0 && col < cols) {
        const x = padLeft + col * cellSize;
        const y = padTop + row * rowHeight;
        selectedColor ??= ringColor(cs, 'selected', forced);
        this.strokeCellState(ctx, x, y, cellSize, 'selected', selectedColor, shape);
      }
    }

    // Keyboard focus ring, redrawn on top of the fill pass (and any
    // annotation rings) on every draw — canvas has no persistent DOM focus
    // affordance of its own for an individual cell, only a `:focus-visible`
    // outline around the whole element (see heatmap.styles.ts).
    const ringedMatrix = this.options.focus();
    if (ringedMatrix && 'row' in ringedMatrix) {
      const { row, col } = ringedMatrix;
      if (row < rows && col < cols) {
        const x = padLeft + col * cellSize;
        const y = padTop + row * rowHeight;
        this.strokeCellState(
          ctx,
          x,
          y,
          cellSize,
          'focus',
          ringColor(cs, 'focus', forced),
          shape
        );
      }
    }

    this.paintMatrixRowLabels(ctx, padLeft, padTop, rowHeight, cs, undefined, forced);
    this.paintMatrixColLabels(ctx, padLeft, padTop, cellSize, cs, undefined, forced);
    this.paintFrozenLabelBands(padLeft, padTop, cellSize, rowHeight, w, h, ctx.getTransform().a, cs, forced);
    this.options.painted();
    // Keep the accessible overlay on the old geometry until the bitmap catches up. Sync once
    // after the update, before paint.
    if (geometryChanged && (this.host.accessibleCells || this.layout.axes !== 'none')) {
      this.options.afterUpdate(
        () => this.host.requestUpdate(),
        'heatmap-matrix-accessible-geometry'
      );
    }
  }

  /** Share row-label coordinates between the canvas and its frozen gutter. */
  private paintMatrixRowLabels(
    ctx: CanvasRenderingContext2D,
    padLeft: number,
    padTop: number,
    cellSize: number,
    cs: CSSStyleDeclaration,
    dirty?: { top: number; bottom: number },
    forced = this.forcedColorsPalette(),
  ): void {
    ctx.fillStyle = labelColor(cs, forced);
    ctx.font = readToken(cs, 'label-font', FALLBACK_LABEL_FONT);
    const rowLabelSpace = padLeft - ROW_LABEL_INSET * 2;
    let first = 0;
    let last = this.cells.matrix.rowLabels.length - 1;
    if (dirty) {
      // Only the labels whose glyphs (the font's ascent above, descent below the baseline) meet the dirty rectangle.
      const { fontBoundingBoxAscent, fontBoundingBoxDescent } = ctx.measureText('M');
      const baseline = padTop + cellSize / 2 + 3;
      first = Math.max(first, Math.floor((dirty.top - fontBoundingBoxDescent - baseline) / cellSize));
      last = Math.min(last, Math.ceil((dirty.bottom + fontBoundingBoxAscent - baseline) / cellSize));
    }
    for (let r = first; r <= last; r++) {
      // Skip missing labels and ellipsize long ones to avoid partial glyphs.
      const shown = this.ellipsize(ctx, this.cells.matrix.rowLabels[r] ?? '', rowLabelSpace);
      if (shown) ctx.fillText(shown, ROW_LABEL_INSET, padTop + r * cellSize + cellSize / 2 + 3);
    }
  }

  /** Share column placement and rotation with the frozen band. */
  private paintMatrixColLabels(
    ctx: CanvasRenderingContext2D,
    padLeft: number,
    padTop: number,
    cellSize: number,
    cs: CSSStyleDeclaration,
    columns?: { first: number; last: number },
    forced = this.forcedColorsPalette(),
  ): void {
    ctx.fillStyle = labelColor(cs, forced);
    ctx.font = readToken(cs, 'label-font', FALLBACK_LABEL_FONT);
    const colRotation = this.options.columnRotation();
    const interval = this.options.columnInterval();
    if (colRotation === 0) {
      const cols = this.cells.matrix.colLabels.length;
      this.cells.matrix.colLabels.forEach((label, c) => {
        // A label owns its `interval` columns, so a repaint redraws only the labels of columns it touches.
        if (c % interval !== 0 || (columns && (c < columns.first - interval + 1 || c > columns.last))) return;
        const shown = this.ellipsize(ctx, label, Math.min(interval, cols - c) * cellSize - 2);
        if (shown) ctx.fillText(shown, padLeft + c * cellSize + 2, padTop - COL_LABEL_INSET);
      });
      return;
    }
    // Anchor the label end at column center so the last label leans inward. Isolate each
    // rotation with save/restore.
    const radians = (colRotation * Math.PI) / 180;
    const previousAlign = ctx.textAlign;
    ctx.textAlign = 'right';
    this.cells.matrix.colLabels.forEach((label, c) => {
      if (c % interval !== 0) return;
      ctx.save();
      ctx.translate(padLeft + c * cellSize + cellSize / 2, padTop - COL_LABEL_INSET);
      ctx.rotate(radians);
      ctx.fillText(label, 0, 0);
      ctx.restore();
    });
    ctx.textAlign = previousAlign;
  }

  /**
   * Paint labels under the opaque frozen bands too, so removing them reveals an identical
   * bitmap.
   */
  private paintFrozenLabelBands(
    padLeft: number,
    padTop: number,
    cellSize: number,
    rowHeight: number,
    width: number,
    height: number,
    scale: number,
    cs: CSSStyleDeclaration,
    forced = this.forcedColorsPalette(),
  ): void {
    const sticky = this.layout.sticky;
    if (sticky === 'none') return;
    const backdrop = this.stickyLabelBg(cs, forced);
    const rowBand = this.frozenBandCanvas('row-labels');
    if (rowBand) {
      this.paintFrozenBand(rowBand, padLeft, height, scale, backdrop, (bandCtx) =>
        this.paintMatrixRowLabels(bandCtx, padLeft, padTop, rowHeight, cs, undefined, forced)
      );
    }
    const colBand = this.frozenBandCanvas('col-labels');
    if (colBand) {
      this.paintFrozenBand(colBand, width, padTop, scale, backdrop, (bandCtx) =>
        this.paintMatrixColLabels(bandCtx, padLeft, padTop, cellSize, cs, undefined, forced)
      );
    }
  }

  frozenBandCanvas(part: 'row-labels' | 'col-labels'): HTMLCanvasElement | null {
    return (
      this.host.shadowRoot?.querySelector<HTMLCanvasElement>(`[part="${part}"]`) ?? null
    );
  }

  /** Sizes `canvas` in CSS px at a uniform scale (the DPR, lowered to fit engine limits) and returns its scaled context. */
  sizeCanvas(
    canvas: HTMLCanvasElement,
    width: number,
    height: number,
    desiredScale = this.host.ownerDocument.defaultView?.devicePixelRatio
  ): CanvasRenderingContext2D | null {
    const { pixelWidth, pixelHeight, scale } = resolveBoundedCanvasAllocation({
      cssWidth: width,
      cssHeight: height,
      desiredScale,
      maxDimension: MAX_CANVAS_DIMENSION,
      maxPixels: MAX_CANVAS_PIXELS,
    });
    const ctx = canvas.getContext('2d');
    if (canvas.width === pixelWidth && canvas.height === pixelHeight && typeof ctx?.reset === 'function') {
      // Same blank bitmap and default state as a resize, without reallocating the backing store.
      ctx.reset();
    } else {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx?.scale(scale, scale);
    return ctx;
  }

  /** Match the cell canvas scale and CSS origin so band labels align to the same physical pixels. */
  private paintFrozenBand(
    canvas: HTMLCanvasElement,
    width: number,
    height: number,
    scale: number,
    backdrop: string,
    paint: (ctx: CanvasRenderingContext2D) => void
  ): void {
    const ctx = this.sizeCanvas(canvas, width, height, scale);
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, width, height);
    paint(ctx);
  }

  /** Resolve each distinct color once per pass. Clear on full redraw to pick up theme changes. */
  private readonly canvasColorCache = new Map<string, string>();

  /** A cellColor() result as a canvas colour (no-data fill if invalid); plain literals skip the DOM probe. */
  private resolveCellColor(value: string, cs: CSSStyleDeclaration): string {
    let color = this.canvasColorCache.get(value);
    if (color === undefined) {
      color = this.resolveScopedColor(value, readToken(cs, 'no-data-fill', FALLBACK_NO_DATA_FILL));
      this.canvasColorCache.set(value, color);
    }
    return color;
  }
}
