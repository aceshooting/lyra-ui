import { normalizeLabel } from '../../../internal/accessible-name.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { isRepeatedActivationKey } from '../../../internal/key-guards.js';
import { finiteAdd, finiteRange } from '../../../internal/numbers.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { forcedColorEncoding } from './chart-forced-colors.js';
import { isNumericTypedArray } from './chart-series-bounds.js';
import { ChartTokenCache } from './chart-token-cache.js';
import type { LiteChartHost, LyraLiteChartNumericData } from './lite-chart-host.js';
import { BAR_CORNER_RADIUS, type LiteChartModel, MAX_SCROLL_CONTENT_WIDTH } from './lite-chart-model.js';
import { domainFraction, logDomainFraction } from './lite-chart-scale.js';
import type { LiteChartStreamBuffer } from './lite-chart-stream-buffer.js';

const BAR_GAP = 0.08;

interface LiteChartCanvasScatterDomain {
  readonly lo: number;
  readonly hi: number;
  readonly isLog: boolean;
}

export interface LiteChartCanvasGeometry {
  readonly kind: 'line' | 'bar' | 'scatter';
  readonly width: number;
  readonly height: number;
  readonly plotX: number;
  readonly plotY: number;
  readonly plotW: number;
  readonly plotH: number;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly lo: number;
  readonly hi: number;
  readonly slot: number;
  readonly reversed: boolean;
  readonly bandCentered: boolean;
  readonly selectedIndices: ReadonlySet<number>;
  readonly xDomain?: LiteChartCanvasScatterDomain;
  readonly yDomain?: LiteChartCanvasScatterDomain;
}

export interface DecimateLinearOptions {
  readonly values: LyraLiteChartNumericData;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly plotX: number;
  readonly plotY: number;
  readonly plotW: number;
  readonly plotH: number;
  readonly dpr: number;
  readonly reversed: boolean;
  readonly bandCentered: boolean;
  readonly valueToY: (value: number) => number;
  readonly fillBaselineY?: number;
  /** Optional circular ring-buffer start index and capacity for zero-copy streaming decimation. */
  readonly ringHead?: number;
  readonly ringCapacity?: number;
  /** Optional linear Y-domain fast path avoiding per-column closure overhead. */
  readonly linearY?: { readonly lo: number; readonly hi: number };
}

export interface DecimatedPathResult {
  readonly stroke: Path2D;
  readonly fill?: Path2D;
  readonly vertexCount: number;
  readonly segments: number;
}

/** The value of a mark on the plot; nothing for a gap, a band bound or an omitted zero bar. */
function datumValue(geom: LiteChartCanvasGeometry, model: LiteChartModel, datasetIndex: number, index: number): number | undefined {
  if (geom.kind === 'scatter') return model.scatterPointAt(datasetIndex, index)?.y;
  if (model.boundOnly(datasetIndex)) return undefined;
  const value = model.seriesValueAt(datasetIndex, index);
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return geom.kind === 'bar' && value === 0 && model.skipsZeroBars ? undefined : value;
}

/** The first visible series with a mark at `index`, or -1. */
function firstDatumDataset(geom: LiteChartCanvasGeometry, model: LiteChartModel, index: number): number {
  for (const datasetIndex of model.seriesVisibility().indexes) {
    if (datumValue(geom, model, datasetIndex, index) !== undefined) return datasetIndex;
  }
  return -1;
}

export interface CanvasPaintOptions {
  readonly groupGap: number;
  readonly maxBarWidth: number | undefined;
  readonly minBarHeight: number | undefined;
  readonly pointRadius: number;
}

export interface CanvasHitResult {
  readonly datasetIndex: number;
  readonly index: number;
  readonly x: number;
}

/** O(log N) binary search over a sorted non-decreasing numeric array returning the nearest index. */
export function binarySearchNearestX(xs: ArrayLike<number>, targetX: number): number {
  const len = xs.length;
  if (len === 0) return -1;
  if (len === 1 || targetX <= xs[0]!) return 0;
  if (targetX >= xs[len - 1]!) return len - 1;
  let lo = 0;
  let hi = len - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    const value = xs[mid]!;
    if (value === targetX) return mid;
    if (value < targetX) lo = mid;
    else hi = mid;
  }
  return Math.abs(targetX - xs[lo]!) <= Math.abs(xs[hi]! - targetX) ? lo : hi;
}

/** Maps a category index inside `[startIndex, endIndex]` to its CSS-pixel X coordinate. */
export function categoryCenterX(
  index: number,
  startIndex: number,
  endIndex: number,
  plotX: number,
  plotW: number,
  reversed: boolean,
  bandCentered: boolean,
): number {
  const n = endIndex - startIndex + 1;
  if (n <= 0) return plotX;
  const rel = Math.max(0, Math.min(n - 1, index - startIndex));
  const pos = reversed ? n - 1 - rel : rel;
  if (bandCentered) return plotX + ((pos + 0.5) * plotW) / n;
  return n > 1 ? plotX + (pos / (n - 1)) * plotW : plotX + plotW * 0.5;
}

/** O(1) inverse mapping from a CSS-pixel X coordinate to the nearest category index in `[startIndex, endIndex]`. */
export function nearestCategoryIndex(
  x: number,
  plotX: number,
  plotW: number,
  startIndex: number,
  endIndex: number,
  reversed: boolean,
  bandCentered: boolean,
): number {
  const n = endIndex - startIndex + 1;
  if (n <= 0 || plotW <= 0) return -1;
  if (n === 1) return startIndex;
  const fraction = Math.max(0, Math.min(1, (x - plotX) / plotW));
  let pos: number;
  if (bandCentered) {
    pos = Math.min(n - 1, Math.floor(fraction * n));
  } else {
    pos = Math.round(fraction * (n - 1));
  }
  const rel = reversed ? n - 1 - pos : pos;
  return startIndex + rel;
}

function clampCoord(value: number, fallback: number): number {
  return finiteRange(value, fallback, -MAX_SCROLL_CONTENT_WIDTH, MAX_SCROLL_CONTENT_WIDTH);
}

interface CanvasPathSink {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  closePath(): void;
}

function decimateLinearToSink(
  stroke: CanvasPathSink,
  fill: CanvasPathSink | undefined,
  options: DecimateLinearOptions,
): { readonly vertexCount: number; readonly segments: number } {
  const {
    values,
    startIndex,
    endIndex,
    plotX,
    plotY,
    plotW,
    plotH,
    dpr,
    reversed,
    bandCentered,
    valueToY,
    fillBaselineY,
    ringHead,
    ringCapacity,
    linearY,
  } = options;
  const n = endIndex - startIndex + 1;
  if (n <= 0 || plotW <= 0 || plotH <= 0 || values.length === 0) {
    return { vertexCount: 0, segments: 0 };
  }

  const useRing = ringHead !== undefined && ringCapacity !== undefined && ringCapacity > 0;
  const logicalLength = useRing ? ringCapacity : values.length;
  const clampedEnd = Math.min(endIndex, logicalLength - 1);
  if (clampedEnd < startIndex) {
    return { vertexCount: 0, segments: 0 };
  }

  const effectiveDpr = Math.max(1, Number.isFinite(dpr) ? dpr : 1);
  const colStep = 1 / effectiveDpr;
  const xStart = categoryCenterX(startIndex, startIndex, endIndex, plotX, plotW, reversed, bandCentered);
  const dx = n > 1
    ? (reversed ? -1 : 1) * (bandCentered ? plotW / n : plotW / (n - 1))
    : 0;
  const dir = dx >= 0 ? 1 : -1;
  const isTyped = isNumericTypedArray(values);
  const hasLinearY = linearY !== undefined;
  const linearLo = hasLinearY ? linearY.lo : 0;
  const linearSpan = hasLinearY ? linearY.hi - linearY.lo : 0;
  const linearBottom = plotY + plotH;
  const linearMidY = linearBottom - plotH * 0.5;
  const linearScale = linearSpan > 0 ? plotH / linearSpan : 0;

  let vertexCount = 0;
  let segments = 0;

  const closeFill = (runStartX: number, runEndX: number): void => {
    if (!fill || fillBaselineY === undefined) return;
    fill.lineTo(runEndX, fillBaselineY);
    fill.lineTo(runStartX, fillBaselineY);
    fill.closePath();
  };

  // Sparse path: fewer than one observation per physical pixel column — emit vertices directly.
  if (Math.abs(dx) >= colStep || n === 1) {
    let penDown = false;
    let segLen = 0;
    let lastX = 0;
    let lastY = 0;
    let fillStartX = 0;
    const finishSegment = (): void => {
      if (!penDown) return;
      if (segLen === 1) {
        // Keep an isolated single finite observation visible between gaps.
        stroke.lineTo(lastX + 0.5, lastY);
        vertexCount += 1;
      }
      if (fill) closeFill(fillStartX, lastX);
      penDown = false;
      segLen = 0;
    };

    for (let i = startIndex; i <= clampedEnd; i += 1) {
      const phys = useRing ? (ringHead + i) % ringCapacity : i;
      const raw = values[phys];
      if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        finishSegment();
        continue;
      }
      const x = xStart + (i - startIndex) * dx;
      const mapped = hasLinearY
        ? (linearSpan > 0 ? linearBottom - (raw - linearLo) * linearScale : linearMidY)
        : valueToY(raw);
      const y = mapped >= -MAX_SCROLL_CONTENT_WIDTH && mapped <= MAX_SCROLL_CONTENT_WIDTH
        ? mapped
        : clampCoord(mapped, plotY);
      if (!penDown) {
        stroke.moveTo(x, y);
        if (fill) {
          fill.moveTo(x, y);
          fillStartX = x;
        }
        penDown = true;
        segments += 1;
      } else {
        stroke.lineTo(x, y);
        if (fill) fill.lineTo(x, y);
      }
      vertexCount += 1;
      segLen += 1;
      lastX = x;
      lastY = y;
    }
    finishSegment();
    return { vertexCount, segments };
  }

  // Dense path: aggregate raw min/max/in/out per pixel column with inline Y conversion.
  let penDown = false;
  let hasCol = false;
  let colX = 0;
  let nextColBoundary = 0;
  let inRaw = 0;
  let minRaw = 0;
  let maxRaw = 0;
  let outRaw = 0;
  let colPoints = 0;
  let segCols = 0;
  let fillStartX = 0;
  let lastFlushedX = 0;
  let lastFlushedY = 0;

  const mapY = (raw: number): number => {
    const mapped = hasLinearY
      ? (linearSpan > 0 ? linearBottom - (raw - linearLo) * linearScale : linearMidY)
      : valueToY(raw);
    return mapped >= -MAX_SCROLL_CONTENT_WIDTH && mapped <= MAX_SCROLL_CONTENT_WIDTH
      ? mapped
      : clampCoord(mapped, plotY);
  };

  const flushCol = (): void => {
    if (!hasCol) return;
    const inY = mapY(inRaw);
    if (!penDown) {
      stroke.moveTo(colX, inY);
      if (fill) {
        fill.moveTo(colX, inY);
        fillStartX = colX;
      }
      penDown = true;
      segments += 1;
      vertexCount += 1;
    } else {
      stroke.lineTo(colX, inY);
      if (fill) fill.lineTo(colX, inY);
      vertexCount += 1;
    }
    let outY = inY;
    if (colPoints > 1) {
      const yA = mapY(minRaw);
      const yB = mapY(maxRaw);
      const minY = yA < yB ? yA : yB;
      const maxY = yA < yB ? yB : yA;
      outY = mapY(outRaw);
      if (minY !== inY && minY !== outY) {
        stroke.lineTo(colX, minY);
        if (fill) fill.lineTo(colX, minY);
        vertexCount += 1;
      }
      if (maxY !== inY && maxY !== outY && maxY !== minY) {
        stroke.lineTo(colX, maxY);
        if (fill) fill.lineTo(colX, maxY);
        vertexCount += 1;
      }
      if (outY !== inY) {
        stroke.lineTo(colX, outY);
        if (fill) fill.lineTo(colX, outY);
        vertexCount += 1;
      }
    }
    lastFlushedX = colX;
    lastFlushedY = outY;
    segCols += 1;
    hasCol = false;
  };

  const finishSegment = (): void => {
    flushCol();
    if (!penDown) return;
    if (segCols === 1 && colPoints === 1) {
      stroke.lineTo(lastFlushedX + 0.5, lastFlushedY);
      vertexCount += 1;
    }
    if (fill) closeFill(fillStartX, lastFlushedX);
    penDown = false;
    segCols = 0;
  };

  const beginCol = (x: number, raw: number): void => {
    const colIndex = Math.floor((x - plotX) / colStep);
    colX = plotX + (colIndex + 0.5) * colStep;
    nextColBoundary = plotX + (dir > 0 ? colIndex + 1 : colIndex) * colStep;
    inRaw = raw;
    minRaw = raw;
    maxRaw = raw;
    outRaw = raw;
    colPoints = 1;
    hasCol = true;
  };

  const feedSlice = (physStart: number, physEnd: number, logicalBase: number): void => {
    let x = xStart + (logicalBase - startIndex) * dx;
    if (isTyped) {
      const typed = values as Float64Array | Float32Array;
      for (let phys = physStart; phys < physEnd; phys += 1, x += dx) {
        const raw = typed[phys]!;
        if (!Number.isFinite(raw)) {
          finishSegment();
          continue;
        }
        if (!hasCol) {
          beginCol(x, raw);
        } else if (dir > 0 ? x >= nextColBoundary : x <= nextColBoundary) {
          flushCol();
          beginCol(x, raw);
        } else {
          // The rest of this pixel column, in locals: this loop sees every point of a dense series.
          const boundary = nextColBoundary;
          let min = minRaw;
          let max = maxRaw;
          let last = raw;
          let points = colPoints + 1;
          if (raw < min) min = raw;
          if (raw > max) max = raw;
          for (let next = phys + 1; next < physEnd; next += 1) {
            const nextX = x + dx;
            const value = typed[next]!;
            if ((dir > 0 ? nextX >= boundary : nextX <= boundary) || !Number.isFinite(value)) break;
            if (value < min) min = value;
            if (value > max) max = value;
            last = value;
            points += 1;
            phys = next;
            x = nextX;
          }
          minRaw = min;
          maxRaw = max;
          outRaw = last;
          colPoints = points;
        }
      }
    } else {
      for (let phys = physStart; phys < physEnd; phys += 1, x += dx) {
        const raw = values[phys];
        if (typeof raw !== 'number' || !Number.isFinite(raw)) {
          finishSegment();
          continue;
        }
        if (!hasCol) {
          beginCol(x, raw);
        } else if (dir > 0 ? x >= nextColBoundary : x <= nextColBoundary) {
          flushCol();
          beginCol(x, raw);
        } else {
          if (raw < minRaw) minRaw = raw;
          if (raw > maxRaw) maxRaw = raw;
          outRaw = raw;
          colPoints += 1;
        }
      }
    }
  };

  if (useRing) {
    const total = clampedEnd - startIndex + 1;
    const firstPhys = (ringHead + startIndex) % ringCapacity;
    const firstLen = Math.min(total, ringCapacity - firstPhys);
    feedSlice(firstPhys, firstPhys + firstLen, startIndex);
    const secondLen = total - firstLen;
    if (secondLen > 0) feedSlice(0, secondLen, startIndex + firstLen);
  } else {
    feedSlice(startIndex, clampedEnd + 1, startIndex);
  }
  finishSegment();
  return { vertexCount, segments };
}

/**
 * Clean-room pixel-column min/max/in/out envelope decimation into a reusable `Path2D`.
 *
 * Emits at most 4 vertices (`inY`, `minY`, `maxY`, `outY`) per physical pixel column so spikes
 * are preserved with exact visual fidelity while eliminating sub-pixel overdraw on dense series.
 */
export function decimateLinearPath2D(options: DecimateLinearOptions): DecimatedPathResult {
  const stroke = new Path2D();
  const fill = options.fillBaselineY !== undefined ? new Path2D() : undefined;
  const { vertexCount, segments } = decimateLinearToSink(stroke, fill, options);
  return fill ? { stroke, fill, vertexCount, segments } : { stroke, vertexCount, segments };
}

interface CachedLinePath {
  readonly dataRef: LyraLiteChartNumericData;
  readonly key: string;
  readonly path: Path2D;
}

interface ScatterIndexCache {
  readonly datasetsRef: readonly unknown[];
  readonly hiddenRef: readonly number[] | undefined;
  readonly key: string;
  readonly sortedX: Float64Array;
  readonly sortedY: Float64Array;
  readonly sortedDataset: Int32Array;
  readonly sortedPoint: Int32Array;
  readonly count: number;
}

function parseDashPattern(pattern: string | undefined): number[] {
  if (!pattern || pattern === 'none') return [];
  const parts = pattern.split(/\s+/u).map(Number).filter((v) => Number.isFinite(v) && v >= 0);
  return parts.some((v) => v > 0) ? parts : [];
}

function scatterFraction(value: number, domain: LiteChartCanvasScatterDomain): number {
  return domain.isLog
    ? logDomainFraction(value, domain.lo, domain.hi)
    : domainFraction(value, domain.lo, domain.hi);
}

function roundedTopRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const r = Math.max(0, Math.min(BAR_CORNER_RADIUS, w / 2, h));
  if (r <= 0.5) {
    ctx.fillRect(x, y, w, h);
    return;
  }
  ctx.beginPath();
  ctx.moveTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fill();
}

/**
 * High-throughput Canvas 2D renderer for dense `<lr-lite-chart>` series.
 *
 * Keeps SVG axes/gridlines/annotations intact while painting decimated lines, bars, and scatter
 * marks onto a DPR-aware `<canvas part="plot-canvas">` and driving a zero-redraw CSSOM crosshair.
 */
interface CachedStreamPaintStyle {
  readonly metaRef: readonly unknown[];
  readonly hiddenRef: readonly number[] | undefined;
  readonly lineWidth: number;
  readonly colors: readonly string[];
  readonly dashes: readonly (readonly number[])[];
}

const EMPTY_DASH: readonly number[] = Object.freeze([]);
const NOOP_VALUE_TO_Y = (): number => 0;

function dashEquals(a: readonly number[], b: readonly number[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export class LiteChartCanvasFast {
  readonly #tokens: ChartTokenCache;
  readonly #pathCache = new Map<number, CachedLinePath>();
  #scatterIndex?: ScatterIndexCache;
  #streamStyle?: CachedStreamPaintStyle;
  #barMinY?: Float64Array;
  #barMaxY?: Float64Array;
  #barHas?: Uint8Array;
  paintCount = 0;

  constructor(host: HTMLElement) {
    this.#tokens = new ChartTokenCache(host);
  }

  clearThemeCache(): void {
    this.#tokens.clear();
    this.#streamStyle = undefined;
  }

  clearPathCache(): void {
    this.#pathCache.clear();
    this.#scatterIndex = undefined;
  }

  dispose(): void {
    this.#pathCache.clear();
    this.#scatterIndex = undefined;
    this.#streamStyle = undefined;
    this.#barMinY = undefined;
    this.#barMaxY = undefined;
    this.#barHas = undefined;
    this.#tokens.clear();
  }

  hasThemeChanged(): boolean {
    return this.#tokens.hasThemeChanged();
  }

  /** Renders all visible series marks onto `canvas`, reusing cached `Path2D` instances. */
  paint(
    canvas: HTMLCanvasElement,
    geom: LiteChartCanvasGeometry,
    model: LiteChartModel,
    host: LiteChartHost,
    options: CanvasPaintOptions,
  ): boolean {
    const view = host.ownerDocument?.defaultView;
    const dpr = Math.max(1, Math.min(4, Number.isFinite(view?.devicePixelRatio) ? view!.devicePixelRatio : 1));
    const pixelW = Math.max(1, Math.round(geom.width * dpr));
    const pixelH = Math.max(1, Math.round(geom.height * dpr));
    if (canvas.width !== pixelW) canvas.width = pixelW;
    if (canvas.height !== pixelH) canvas.height = pixelH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    this.#tokens.beginThemeDraw();
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, geom.width, geom.height);
    if (geom.plotW > 0 && geom.plotH > 0) {
      ctx.beginPath();
      ctx.rect(geom.plotX - 2, geom.plotY - 2, geom.plotW + 4, geom.plotH + 4);
      ctx.clip();
      if (geom.kind === 'line') {
        this.#paintLines(ctx, geom, model, dpr);
      } else if (geom.kind === 'bar') {
        this.#paintBars(ctx, geom, model, host, options, dpr);
      } else {
        this.#paintScatter(ctx, geom, model, options);
      }
    }
    ctx.restore();
    this.#tokens.rememberTheme();
    this.paintCount += 1;
    return true;
  }

  /**
   * Zero-layout streaming repaint reading directly from `LiteChartStreamBuffer` ring columns while
   * reusing cached resolved theme paint tokens between theme changes.
   */
  paintStream(
    canvas: HTMLCanvasElement,
    geom: LiteChartCanvasGeometry,
    buffer: LiteChartStreamBuffer,
    model: LiteChartModel,
    host: LiteChartHost,
    options: CanvasPaintOptions,
  ): boolean {
    const view = host.ownerDocument?.defaultView;
    const dpr = Math.max(1, Math.min(4, Number.isFinite(view?.devicePixelRatio) ? view!.devicePixelRatio : 1));
    const pixelW = Math.max(1, Math.round(geom.width * dpr));
    const pixelH = Math.max(1, Math.round(geom.height * dpr));
    if (canvas.width !== pixelW) canvas.width = pixelW;
    if (canvas.height !== pixelH) canvas.height = pixelH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    const visibility = model.seriesVisibility();
    const metaList = buffer.seriesMetaList();
    let style = this.#streamStyle;
    if (!style || style.metaRef !== metaList || style.hiddenRef !== visibility.source) {
      const forced = model.forcedColors();
      const lineWidth = this.#tokens.styleNumber('--lr-border-width-medium', undefined, 2);
      const colors = visibility.indexes.map((di) =>
        this.#tokens.resolve(model.colorFor(di, metaList[di]!), 'currentColor'),
      );
      const dashes = visibility.indexes.map((di) =>
        forced ? [...forcedColorEncoding(di).dash] : parseDashPattern(model.seriesDashPattern(di)),
      );
      style = { metaRef: metaList, hiddenRef: visibility.source, lineWidth, colors, dashes };
      this.#streamStyle = style;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, geom.width, geom.height);
    if (geom.plotW > 0 && geom.plotH > 0) {
      ctx.beginPath();
      ctx.rect(geom.plotX - 2, geom.plotY - 2, geom.plotW + 4, geom.plotH + 4);
      ctx.clip();
      if (geom.kind === 'line') {
        const linearY = { lo: geom.lo, hi: geom.hi };
        ctx.lineWidth = style.lineWidth;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        let lastStroke = '';
        let lastDash: readonly number[] = EMPTY_DASH;
        for (let s = 0; s < visibility.indexes.length; s += 1) {
          const di = visibility.indexes[s]!;
          if (model.boundOnly(di)) continue;
          const color = style.colors[s]!;
          const dash = style.dashes[s]!;
          if (color !== lastStroke) {
            ctx.strokeStyle = color;
            lastStroke = color;
          }
          if (!dashEquals(dash, lastDash)) {
            ctx.setLineDash(dash as number[]);
            lastDash = dash;
          }
          ctx.beginPath();
          const { vertexCount } = decimateLinearToSink(ctx, undefined, {
            values: buffer.rawColumn(di),
            startIndex: geom.startIndex,
            endIndex: geom.endIndex,
            plotX: geom.plotX,
            plotY: geom.plotY,
            plotW: geom.plotW,
            plotH: geom.plotH,
            dpr,
            reversed: geom.reversed,
            bandCentered: geom.bandCentered,
            valueToY: NOOP_VALUE_TO_Y,
            ringHead: buffer.head,
            ringCapacity: buffer.capacity,
            linearY,
          });
          if (vertexCount > 0) ctx.stroke();
        }
        if (lastDash.length > 0) ctx.setLineDash([]);
      } else {
        this.#paintBars(ctx, geom, model, host, options, dpr);
      }
    }
    ctx.restore();
    this.paintCount += 1;
    return true;
  }

  #paintLines(
    ctx: CanvasRenderingContext2D,
    geom: LiteChartCanvasGeometry,
    model: LiteChartModel,
    dpr: number,
  ): void {
    const visibility = model.seriesVisibility();
    const forced = model.forcedColors();
    const scale = model.effectiveYScale();
    const lineWidth = this.#tokens.styleNumber('--lr-border-width-medium', undefined, 2);
    const stream = model.activeStream();
    const keyBase = `${geom.startIndex}:${geom.endIndex}:${geom.plotX}:${geom.plotY}:${geom.plotW}:${geom.plotH}:${dpr}:${geom.lo}:${geom.hi}:${scale}:${geom.reversed ? 1 : 0}:${geom.bandCentered ? 1 : 0}`;
    const linearY = scale === 'linear' ? { lo: geom.lo, hi: geom.hi } : undefined;
    const valueToY = linearY
      ? NOOP_VALUE_TO_Y
      : (value: number): number =>
          geom.plotY + geom.plotH - model.valueFraction(value, geom.lo, geom.hi) * geom.plotH;

    const seriesCount = stream ? stream.seriesCount : model.datasets.length;
    // Retire cached entries for series indexes no longer present.
    if (this.#pathCache.size > seriesCount) {
      for (const cachedKey of this.#pathCache.keys()) {
        if (cachedKey >= seriesCount) this.#pathCache.delete(cachedKey);
      }
    }

    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    let lastStroke = '';
    let lastDash: readonly number[] = EMPTY_DASH;

    for (const di of visibility.indexes) {
      const series = stream ? stream.seriesMetaList()[di] : model.datasets[di];
      if (!series || model.boundOnly(di)) continue;
      const color = this.#tokens.resolve(model.colorFor(di, series), 'currentColor');
      const dash = forced
        ? [...forcedColorEncoding(di).dash]
        : parseDashPattern(model.seriesDashPattern(di));
      if (color !== lastStroke) {
        ctx.strokeStyle = color;
        lastStroke = color;
      }
      if (!dashEquals(dash, lastDash)) {
        ctx.setLineDash(dash);
        lastDash = dash;
      }
      if (stream) {
        ctx.beginPath();
        const { vertexCount } = decimateLinearToSink(ctx, undefined, {
          values: stream.rawColumn(di),
          startIndex: geom.startIndex,
          endIndex: geom.endIndex,
          plotX: geom.plotX,
          plotY: geom.plotY,
          plotW: geom.plotW,
          plotH: geom.plotH,
          dpr,
          reversed: geom.reversed,
          bandCentered: geom.bandCentered,
          valueToY,
          ringHead: stream.head,
          ringCapacity: stream.capacity,
          ...(linearY ? { linearY } : {}),
        });
        if (vertexCount > 0) ctx.stroke();
      } else {
        let cached = this.#pathCache.get(di);
        if (!cached || cached.dataRef !== series.data || cached.key !== keyBase) {
          const result = decimateLinearPath2D({
            values: series.data,
            startIndex: geom.startIndex,
            endIndex: geom.endIndex,
            plotX: geom.plotX,
            plotY: geom.plotY,
            plotW: geom.plotW,
            plotH: geom.plotH,
            dpr,
            reversed: geom.reversed,
            bandCentered: geom.bandCentered,
            valueToY,
            ...(linearY ? { linearY } : {}),
          });
          cached = { dataRef: series.data, key: keyBase, path: result.stroke };
          this.#pathCache.set(di, cached);
        }
        ctx.stroke(cached.path);
      }
    }
    if (lastDash.length > 0) ctx.setLineDash([]);
  }

  #paintBars(
    ctx: CanvasRenderingContext2D,
    geom: LiteChartCanvasGeometry,
    model: LiteChartModel,
    host: LiteChartHost,
    options: CanvasPaintOptions,
    dpr: number,
  ): void {
    const visibility = model.seriesVisibility();
    const seriesIndexes = visibility.indexes;
    const n = geom.endIndex - geom.startIndex + 1;
    if (n <= 0 || seriesIndexes.length === 0) return;

    const effectiveScale = model.effectiveYScale();
    const stacked = host.stacked;
    const stackedSqrt = stacked && effectiveScale === 'sqrt';
    const stackedLog = stacked && effectiveScale === 'logarithmic';
    const zeroY = geom.plotY + geom.plotH - (stackedLog ? 0 : domainFraction(0, geom.lo, geom.hi)) * geom.plotH;
    const stream = model.activeStream();
    const resolvedColors = seriesIndexes.map((di) => {
      const meta = stream ? stream.seriesMetaList()[di]! : model.datasets[di]!;
      return this.#tokens.resolve(model.colorFor(di, meta), 'currentColor');
    });

    const maxCols = Math.max(1, Math.ceil(geom.plotW * dpr));
    // Ultra-dense bar fast path: aggregate min/max pixel spans per physical pixel column in O(N).
    if (n > maxCols && !stacked) {
      const colStep = 1 / dpr;
      const colCount = maxCols;
      if (!this.#barMinY || this.#barMinY.length < colCount) {
        this.#barMinY = new Float64Array(colCount);
        this.#barMaxY = new Float64Array(colCount);
        this.#barHas = new Uint8Array(colCount);
      }
      const minYCol = this.#barMinY;
      const maxYCol = this.#barMaxY!;
      const hasCol = this.#barHas!;
      const zeroClamped = Math.min(geom.hi, Math.max(geom.lo, 0));
      const isLinear = effectiveScale === 'linear';
      const linLo = geom.lo;
      const linSpan = geom.hi - geom.lo;
      const linBottom = geom.plotY + geom.plotH;
      const linScale = linSpan > 0 ? geom.plotH / linSpan : 0;
      const linMidY = linBottom - geom.plotH * 0.5;
      const zeroPixY = isLinear
        ? (linSpan > 0 ? linBottom - (zeroClamped - linLo) * linScale : linMidY)
        : model.barValueToY(zeroClamped, geom.plotY, geom.plotH, geom.lo, geom.hi);
      const colFactor = colCount / n;
      const barColW = Math.max(colStep, 1 / dpr);
      const minBarH = options.minBarHeight ?? 0;
      let lastFill = '';
      for (let s = 0; s < seriesIndexes.length; s += 1) {
        const di = seriesIndexes[s]!;
        const streamCol = stream ? stream.rawColumn(di) : undefined;
        const streamHead = stream ? stream.head : 0;
        const streamCap = stream ? stream.capacity : 1;
        const seriesData = streamCol ? undefined : model.datasets[di]!.data;
        hasCol.fill(0, 0, colCount);
        const end = Math.min(geom.endIndex, (stream ? stream.count : seriesData!.length) - 1);
        for (let i = geom.startIndex; i <= end; i += 1) {
          const v = streamCol ? streamCol[(streamHead + i) % streamCap]! : seriesData![i];
          if (typeof v !== 'number' || !Number.isFinite(v)) continue;
          if (host.skipZero && v === 0) continue;
          const rel = i - geom.startIndex;
          const pos = geom.reversed ? n - 1 - rel : rel;
          const rawCol = Math.floor(pos * colFactor);
          const col = rawCol >= colCount ? colCount - 1 : rawCol < 0 ? 0 : rawCol;
          let y1: number;
          let y2: number;
          if (isLinear) {
            const vy = linSpan > 0 ? linBottom - (v - linLo) * linScale : linMidY;
            if (vy < zeroPixY) {
              y1 = vy;
              y2 = zeroPixY;
            } else {
              y1 = zeroPixY;
              y2 = vy;
            }
          } else {
            y1 = model.barValueToY(Math.max(zeroClamped, v), geom.plotY, geom.plotH, geom.lo, geom.hi);
            y2 = model.barValueToY(Math.min(zeroClamped, v), geom.plotY, geom.plotH, geom.lo, geom.hi);
          }
          if (!hasCol[col]) {
            minYCol[col] = y1;
            maxYCol[col] = y2;
            hasCol[col] = 1;
          } else {
            if (y1 < minYCol[col]!) minYCol[col] = y1;
            if (y2 > maxYCol[col]!) maxYCol[col] = y2;
          }
        }
        const fill = resolvedColors[s]!;
        if (fill !== lastFill) {
          ctx.fillStyle = fill;
          lastFill = fill;
        }
        for (let col = 0; col < colCount; col += 1) {
          if (!hasCol[col]) continue;
          const x = geom.plotX + col * colStep;
          const y1 = minYCol[col]!;
          const y2 = maxYCol[col]!;
          const h = y2 - y1;
          ctx.fillRect(x, y1, barColW, h > minBarH ? h : minBarH);
        }
      }
      return;
    }

    const groupCount = stacked ? 1 : Math.max(1, seriesIndexes.length);
    const groupW = geom.slot * (1 - options.groupGap);
    const barGap = groupCount > 1 ? Math.min(BAR_GAP * geom.slot, groupW / (2 * (groupCount - 1))) : 0;
    const rawBarW = (groupW - barGap * (groupCount - 1)) / groupCount;
    const barW = options.maxBarWidth !== undefined ? Math.min(rawBarW, options.maxBarWidth) : rawBarW;
    const actualGroupW = barW * groupCount + barGap * (groupCount - 1);
    const domainMax = geom.hi > 0 ? geom.hi : 1;
    const negDomainMax = geom.lo < 0 ? -geom.lo : 1;
    const posAvailH = zeroY - geom.plotY;
    const negAvailH = geom.plotY + geom.plotH - zeroY;
    const zeroClamped = Math.min(geom.hi, Math.max(geom.lo, 0));
    const selectedColor = geom.selectedIndices.size > 0
      ? this.#tokens.styleColor('--lr-lite-chart-selected-outline-color', this.#tokens.styleColor('--lr-color-brand', 'currentColor'))
      : '';
    const selectedWidth = geom.selectedIndices.size > 0
      ? this.#tokens.styleNumber('--lr-lite-chart-selected-outline-width', '--lr-border-width-medium', 2)
      : 0;

    let lastFill = '';
    let selectedStrokeApplied = false;
    for (let i = geom.startIndex; i <= geom.endIndex; i += 1) {
      const center = categoryCenterX(i, geom.startIndex, geom.endIndex, geom.plotX, geom.plotW, geom.reversed, geom.bandCentered);
      const origin = center - geom.slot / 2;
      const slotStart = origin + (geom.slot - actualGroupW) / 2;
      let posTop = zeroY;
      let negBottom = zeroY;
      let posTotal = 0;
      let negTotal = 0;
      let posShareTotal = 0;
      let negShareTotal = 0;
      if (stackedSqrt || stackedLog) {
        for (const di of seriesIndexes) {
          const v = model.seriesValueAt(di, i);
          if (typeof v !== 'number' || !Number.isFinite(v) || (host.skipZero && v === 0)) continue;
          if (v >= 0) posTotal = finiteAdd(posTotal, v);
          else negTotal = finiteAdd(negTotal, v);
        }
        const absNeg = -negTotal;
        if (posTotal > 0 || (stackedSqrt && absNeg > 0)) {
          for (const di of seriesIndexes) {
            const v = model.seriesValueAt(di, i);
            if (typeof v !== 'number' || !Number.isFinite(v)) continue;
            if (v > 0 && posTotal > 0) posShareTotal += v / posTotal;
            else if (stackedSqrt && v < 0 && absNeg > 0) negShareTotal += -v / absNeg;
          }
        }
      }
      const posCompressedH = stackedSqrt ? Math.sqrt(Math.min(domainMax, posTotal) / domainMax) * posAvailH : 0;
      const negCompressedH = stackedSqrt ? Math.sqrt(Math.min(negDomainMax, -negTotal) / negDomainMax) * negAvailH : 0;
      const logStackH = stackedLog ? model.valueFraction(posTotal, geom.lo, geom.hi) * geom.plotH : 0;

      for (let s = 0; s < seriesIndexes.length; s += 1) {
        const di = seriesIndexes[s]!;
        const series = model.seriesMeta(di)!;
        const v = model.seriesValueAt(di, i);
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        if (host.skipZero && v === 0) continue;

        let rectX: number;
        let y1: number;
        let y2: number;
        if (stacked) {
          rectX = slotStart;
          let naturalH: number;
          if (stackedSqrt) {
            naturalH = v > 0 && posShareTotal > 0
              ? (v / posTotal / posShareTotal) * posCompressedH
              : v < 0 && negShareTotal > 0
                ? (-v / -negTotal / negShareTotal) * negCompressedH
                : 0;
          } else if (stackedLog) {
            naturalH = v > 0 && posShareTotal > 0 ? (v / posTotal / posShareTotal) * logStackH : 0;
          } else if (v >= 0) {
            naturalH = Math.max(0, zeroY - model.barValueToY(v, geom.plotY, geom.plotH, geom.lo, geom.hi));
          } else {
            naturalH = Math.max(0, model.barValueToY(v, geom.plotY, geom.plotH, geom.lo, geom.hi) - zeroY);
          }
          const segH = options.minBarHeight != null && v !== 0 && naturalH < options.minBarHeight
            ? options.minBarHeight
            : naturalH;
          if (v >= 0) {
            y2 = posTop;
            y1 = posTop - segH;
            posTop = y1;
          } else {
            y1 = negBottom;
            y2 = negBottom + segH;
            negBottom = y2;
          }
        } else {
          rectX = slotStart + s * (barW + barGap);
          y1 = model.barValueToY(Math.max(zeroClamped, v), geom.plotY, geom.plotH, geom.lo, geom.hi);
          y2 = model.barValueToY(Math.min(zeroClamped, v), geom.plotY, geom.plotH, geom.lo, geom.hi);
          if (options.minBarHeight != null && v !== 0 && y2 - y1 < options.minBarHeight) {
            const extra = options.minBarHeight - (y2 - y1);
            if (v < 0 && effectiveScale !== 'logarithmic') y2 += extra;
            else y1 -= extra;
          }
        }
        const h = Math.max(0, y2 - y1);
        const w = Math.max(0, barW);
        const customColor = sanitizeCssColor(series.colors?.[i]);
        const fill = customColor
          ? this.#tokens.resolve(customColor, resolvedColors[s]!)
          : resolvedColors[s]!;
        if (fill !== lastFill) {
          ctx.fillStyle = fill;
          lastFill = fill;
        }
        if (host.roundedBars && w >= 4) {
          roundedTopRectPath(ctx, rectX, y1, w, h);
        } else {
          ctx.fillRect(rectX, y1, w, h);
        }
        if (geom.selectedIndices.has(i) && selectedWidth > 0) {
          if (!selectedStrokeApplied) {
            ctx.strokeStyle = selectedColor;
            ctx.lineWidth = selectedWidth;
            selectedStrokeApplied = true;
          }
          ctx.strokeRect(rectX, y1, w, h);
        }
      }
    }
  }

  #ensureScatterIndex(geom: LiteChartCanvasGeometry, model: LiteChartModel): ScatterIndexCache {
    const xDomain = geom.xDomain!;
    const yDomain = geom.yDomain!;
    const key = `${geom.plotX}:${geom.plotY}:${geom.plotW}:${geom.plotH}:${geom.reversed ? 1 : 0}:${xDomain.lo}:${xDomain.hi}:${xDomain.isLog ? 1 : 0}:${yDomain.lo}:${yDomain.hi}:${yDomain.isLog ? 1 : 0}`;
    const visibility = model.seriesVisibility();
    if (
      this.#scatterIndex &&
      this.#scatterIndex.datasetsRef === model.datasets &&
      this.#scatterIndex.hiddenRef === visibility.source &&
      this.#scatterIndex.key === key
    ) {
      return this.#scatterIndex;
    }

    let capacity = 0;
    for (const di of visibility.indexes) capacity += model.seriesLength(di);
    const rawX = new Float64Array(capacity);
    const rawY = new Float64Array(capacity);
    const rawDi = new Int32Array(capacity);
    const rawPi = new Int32Array(capacity);
    let count = 0;

    for (const di of visibility.indexes) {
      const length = model.seriesLength(di);
      for (let i = 0; i < length; i += 1) {
        const pt = model.scatterPointAt(di, i);
        if (!pt) continue;
        const xf = scatterFraction(pt.x, xDomain);
        const yf = scatterFraction(pt.y, yDomain);
        rawX[count] = geom.plotX + (geom.reversed ? 1 - xf : xf) * geom.plotW;
        rawY[count] = geom.plotY + geom.plotH - yf * geom.plotH;
        rawDi[count] = di;
        rawPi[count] = i;
        count += 1;
      }
    }

    const order = new Int32Array(count);
    for (let i = 0; i < count; i += 1) order[i] = i;
    order.sort((a, b) => rawX[a]! - rawX[b]!);

    const sortedX = new Float64Array(count);
    const sortedY = new Float64Array(count);
    const sortedDataset = new Int32Array(count);
    const sortedPoint = new Int32Array(count);
    for (let i = 0; i < count; i += 1) {
      const src = order[i]!;
      sortedX[i] = rawX[src]!;
      sortedY[i] = rawY[src]!;
      sortedDataset[i] = rawDi[src]!;
      sortedPoint[i] = rawPi[src]!;
    }
    return (this.#scatterIndex = {
      datasetsRef: model.datasets,
      hiddenRef: visibility.source,
      key,
      sortedX,
      sortedY,
      sortedDataset,
      sortedPoint,
      count,
    });
  }

  #paintScatter(
    ctx: CanvasRenderingContext2D,
    geom: LiteChartCanvasGeometry,
    model: LiteChartModel,
    options: CanvasPaintOptions,
  ): void {
    const xDomain = geom.xDomain;
    const yDomain = geom.yDomain;
    if (!xDomain || !yDomain) return;
    const visibility = model.seriesVisibility();
    const defaultRadius = Math.max(
      1,
      finiteRange(
        this.#tokens.styleNumber('--lr-lite-chart-point-radius', undefined, options.pointRadius),
        4,
        1,
        32,
      ),
    );
    const twoPi = Math.PI * 2;

    let totalEstimate = 0;
    for (const di of visibility.indexes) totalEstimate += model.seriesLength(di);
    const useSquareFastPath = totalEstimate > 5_000 && defaultRadius <= 3;

    const linearX = !xDomain.isLog;
    const linearY = !yDomain.isLog;
    const xLo = xDomain.lo;
    const xSpan = xDomain.hi - xDomain.lo;
    const xScale = xSpan > 0 ? geom.plotW / xSpan : 0;
    const xMid = geom.plotX + geom.plotW * 0.5;
    const xRight = geom.plotX + geom.plotW;
    const yLo = yDomain.lo;
    const ySpan = yDomain.hi - yDomain.lo;
    const yScale = ySpan > 0 ? geom.plotH / ySpan : 0;
    const yBottom = geom.plotY + geom.plotH;
    const yMid = yBottom - geom.plotH * 0.5;
    let lastFill = '';

    for (const di of visibility.indexes) {
      const series = model.datasets[di];
      if (!series) continue;
      const baseColor = this.#tokens.resolve(model.colorFor(di, series), 'currentColor');
      const length = model.seriesLength(di);
      const hasPerPointStyle =
        (Array.isArray(series.colors) && series.colors.length > 0) ||
        (Array.isArray(series.points) && series.points.some((pt) => pt?.color !== undefined || pt?.r !== undefined));

      if (!hasPerPointStyle) {
        if (baseColor !== lastFill) {
          ctx.fillStyle = baseColor;
          lastFill = baseColor;
        }
        if (useSquareFastPath) {
          const size = defaultRadius * 2;
          for (let i = 0; i < length; i += 1) {
            const pt = model.scatterPointAt(di, i);
            if (!pt) continue;
            const cx = linearX
              ? (xSpan > 0 ? (geom.reversed ? xRight - (pt.x - xLo) * xScale : geom.plotX + (pt.x - xLo) * xScale) : xMid)
              : geom.plotX + (geom.reversed ? 1 - scatterFraction(pt.x, xDomain) : scatterFraction(pt.x, xDomain)) * geom.plotW;
            const cy = linearY
              ? (ySpan > 0 ? yBottom - (pt.y - yLo) * yScale : yMid)
              : yBottom - scatterFraction(pt.y, yDomain) * geom.plotH;
            ctx.fillRect(cx - defaultRadius, cy - defaultRadius, size, size);
          }
        } else {
          ctx.beginPath();
          for (let i = 0; i < length; i += 1) {
            const pt = model.scatterPointAt(di, i);
            if (!pt) continue;
            const cx = linearX
              ? (xSpan > 0 ? (geom.reversed ? xRight - (pt.x - xLo) * xScale : geom.plotX + (pt.x - xLo) * xScale) : xMid)
              : geom.plotX + (geom.reversed ? 1 - scatterFraction(pt.x, xDomain) : scatterFraction(pt.x, xDomain)) * geom.plotW;
            const cy = linearY
              ? (ySpan > 0 ? yBottom - (pt.y - yLo) * yScale : yMid)
              : yBottom - scatterFraction(pt.y, yDomain) * geom.plotH;
            ctx.moveTo(cx + defaultRadius, cy);
            ctx.arc(cx, cy, defaultRadius, 0, twoPi);
          }
          ctx.fill();
        }
        continue;
      }

      for (let i = 0; i < length; i += 1) {
        const pt = model.scatterPointAt(di, i);
        if (!pt) continue;
        const cx = linearX
          ? (xSpan > 0 ? (geom.reversed ? xRight - (pt.x - xLo) * xScale : geom.plotX + (pt.x - xLo) * xScale) : xMid)
          : geom.plotX + (geom.reversed ? 1 - scatterFraction(pt.x, xDomain) : scatterFraction(pt.x, xDomain)) * geom.plotW;
        const cy = linearY
          ? (ySpan > 0 ? yBottom - (pt.y - yLo) * yScale : yMid)
          : yBottom - scatterFraction(pt.y, yDomain) * geom.plotH;
        const custom = sanitizeCssColor(pt.color ?? series.colors?.[i]);
        const r = typeof pt.r === 'number' && Number.isFinite(pt.r) && pt.r > 0
          ? finiteRange(pt.r, defaultRadius, 1, 64)
          : defaultRadius;
        const fill = custom ? this.#tokens.resolve(custom, baseColor) : baseColor;
        if (fill !== lastFill) {
          ctx.fillStyle = fill;
          lastFill = fill;
        }
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, twoPi);
        ctx.fill();
      }
    }
  }

  /** Updates the crosshair overlay purely via CSSOM transform with zero canvas redraw. */
  positionCrosshair(x: number, geom: LiteChartCanvasGeometry, crosshairEl: HTMLElement | undefined): void {
    if (!crosshairEl) return;
    const clampedX = Math.max(geom.plotX, Math.min(geom.plotX + geom.plotW, x));
    crosshairEl.hidden = false;
    crosshairEl.style.transform = `translate3d(${clampedX}px, ${geom.plotY}px, 0)`;
    crosshairEl.style.blockSize = `${Math.max(0, geom.plotH)}px`;
  }

  hideCrosshair(crosshairEl: HTMLElement | undefined): void {
    if (crosshairEl && !crosshairEl.hidden) crosshairEl.hidden = true;
  }

  /**
   * Resolves the nearest visible datum at `(svgX, svgY)`: one category for categorical series, or a
   * binary search plus the points not farther in x than the best hit for scatter series (all points
   * when they share one x or the pointer is far from all of them). Moves only the crosshair overlay (zero canvas redraw).
   */
  hoverAt(
    svgX: number,
    svgY: number,
    geom: LiteChartCanvasGeometry,
    model: LiteChartModel,
    crosshairEl: HTMLElement | undefined,
  ): CanvasHitResult | undefined {
    if (
      svgX < geom.plotX ||
      svgX > geom.plotX + geom.plotW ||
      svgY < geom.plotY ||
      svgY > geom.plotY + geom.plotH
    ) {
      this.hideCrosshair(crosshairEl);
      return undefined;
    }

    if (geom.kind === 'scatter' && geom.xDomain && geom.yDomain) {
      const idx = this.#ensureScatterIndex(geom, model);
      if (idx.count === 0) {
        this.hideCrosshair(crosshairEl);
        return undefined;
      }
      const seed = binarySearchNearestX(idx.sortedX, svgX);
      let bestPos = seed;
      let bestDistSq =
        (idx.sortedX[seed]! - svgX) ** 2 + (idx.sortedY[seed]! - svgY) ** 2;
      let bestDist = Math.sqrt(bestDistSq);

      for (let left = seed - 1; left >= 0; left -= 1) {
        const dx = svgX - idx.sortedX[left]!;
        if (dx > bestDist) break;
        const dy = idx.sortedY[left]! - svgY;
        const distSq = dx * dx + dy * dy;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestDist = Math.sqrt(distSq);
          bestPos = left;
        }
      }
      for (let right = seed + 1; right < idx.count; right += 1) {
        const dx = idx.sortedX[right]! - svgX;
        if (dx > bestDist) break;
        const dy = idx.sortedY[right]! - svgY;
        const distSq = dx * dx + dy * dy;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestDist = Math.sqrt(distSq);
          bestPos = right;
        }
      }

      const hitX = idx.sortedX[bestPos]!;
      this.positionCrosshair(hitX, geom, crosshairEl);
      return {
        datasetIndex: idx.sortedDataset[bestPos]!,
        index: idx.sortedPoint[bestPos]!,
        x: hitX,
      };
    }

    const index = nearestCategoryIndex(
      svgX,
      geom.plotX,
      geom.plotW,
      geom.startIndex,
      geom.endIndex,
      geom.reversed,
      geom.bandCentered,
    );
    if (index < 0) {
      this.hideCrosshair(crosshairEl);
      return undefined;
    }

    const visibility = model.seriesVisibility();
    let bestDataset = -1;
    let bestYDist = Number.POSITIVE_INFINITY;
    for (const di of visibility.indexes) {
      const v = datumValue(geom, model, di, index);
      if (v === undefined) continue;
      const py = geom.kind === 'bar'
        ? model.barValueToY(v, geom.plotY, geom.plotH, geom.lo, geom.hi)
        : geom.plotY + geom.plotH - model.valueFraction(v, geom.lo, geom.hi) * geom.plotH;
      const dist = Math.abs(py - svgY);
      if (dist < bestYDist) {
        bestYDist = dist;
        bestDataset = di;
      }
    }
    if (bestDataset < 0) {
      this.hideCrosshair(crosshairEl);
      return undefined;
    }
    const hitX = categoryCenterX(
      index,
      geom.startIndex,
      geom.endIndex,
      geom.plotX,
      geom.plotW,
      geom.reversed,
      geom.bandCentered,
    );
    this.positionCrosshair(hitX, geom, crosshairEl);
    return { datasetIndex: bestDataset, index, x: hitX };
  }

  /** Handles keyboard crosshair navigation and activation on the Canvas 2D mark layer. */
  handleKeyDown(
    event: KeyboardEvent,
    geom: LiteChartCanvasGeometry,
    model: LiteChartModel,
    crosshairEl: HTMLElement | undefined,
    state: {
      cursorIndex: number;
      lastHit: CanvasHitResult | undefined;
      locale: string;
      emitPoint(datasetIndex: number, index: number): void;
      announce(text: string): void;
      /** The caller's own text for a datum, or `undefined` without a formatter. */
      spokenText?(datasetIndex: number, index: number, label: string, seriesLabel: string, value: number): string | undefined;
      localize(key: 'chartSeriesLabel' | 'liteChartBarLabel' | 'liteChartCustomMarkSummary' | 'noData', fallback?: string, values?: Record<string, string | number>): string;
    },
  ): { readonly cursorIndex: number; readonly lastHit: CanvasHitResult | undefined } | undefined {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return undefined;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return undefined;
    if (event.key === 'Escape') {
      this.hideCrosshair(crosshairEl);
      return { cursorIndex: state.cursorIndex, lastHit: undefined };
    }
    const count = geom.endIndex - geom.startIndex + 1;
    if (count <= 0) return undefined;
    // The plot keeps left-to-right order under RTL, so the arrows follow the visible axis.
    const mirrored = model.categoriesReversed;
    // policy-allow(rtl-arrow-keys): the plot never mirrors under RTL; only a reversed category axis swaps the arrows.
    const forwardKey = mirrored ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = mirrored ? 'ArrowRight' : 'ArrowLeft';
    const current = Math.max(geom.startIndex, Math.min(geom.endIndex, state.cursorIndex));
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (isRepeatedActivationKey(event)) return undefined;
      // The last hit may have been hidden or emptied since; only a mark on the plot can be activated.
      const last = state.lastHit?.datasetIndex;
      const datasetIndex = last !== undefined && !model.seriesVisibility().hidden.has(last) && datumValue(geom, model, last, current) !== undefined
        ? last
        : firstDatumDataset(geom, model, current);
      if (datasetIndex >= 0) state.emitPoint(datasetIndex, current);
      return undefined;
    }
    let next = current;
    if (event.key === forwardKey || event.key === 'ArrowDown') next = Math.min(geom.endIndex, current + 1);
    else if (event.key === backwardKey || event.key === 'ArrowUp') next = Math.max(geom.startIndex, current - 1);
    else if (event.key === 'Home') next = geom.startIndex;
    else if (event.key === 'End') next = geom.endIndex;
    else return undefined;
    event.preventDefault();
    const found = firstDatumDataset(geom, model, next);
    // A gap is announced without a value and cannot be activated.
    const datasetIndex = found < 0 ? model.seriesVisibility().indexes[0] : found;
    if (datasetIndex === undefined) return undefined;
    const scatterPt = geom.kind === 'scatter' ? model.scatterPointAt(datasetIndex, next) : undefined;
    const x = geom.kind === 'scatter' && geom.xDomain && scatterPt
      ? geom.plotX + (geom.reversed ? 1 - scatterFraction(scatterPt.x, geom.xDomain) : scatterFraction(scatterPt.x, geom.xDomain)) * geom.plotW
      : categoryCenterX(next, geom.startIndex, geom.endIndex, geom.plotX, geom.plotW, geom.reversed, geom.bandCentered);
    const lastHit: CanvasHitResult | undefined = found < 0 ? undefined : { datasetIndex, index: next, x };
    this.positionCrosshair(x, geom, crosshairEl);
    const label = model.datumLabel(datasetIndex, next);
    const value = datumValue(geom, model, datasetIndex, next);
    const seriesLabel = normalizeLabel(model.seriesMeta(datasetIndex)?.label) ?? state.localize('chartSeriesLabel');
    const custom = value === undefined ? undefined : state.spokenText?.(datasetIndex, next, label, seriesLabel, value);
    const integer = getNumberFormat(state.locale);
    state.announce(custom
      ? state.localize('liteChartCustomMarkSummary', undefined, {
          content: custom,
          index: integer.format(next - geom.startIndex + 1),
          total: integer.format(count),
        })
      : state.localize('liteChartBarLabel', undefined, {
          series: seriesLabel,
          label,
          value: value === undefined ? state.localize('noData') : formatChartValue(value, state.locale),
        }));
    return { cursorIndex: next, lastHit };
  }
}
