import { finiteAdd, finiteRange } from '../../../internal/numbers.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { forcedColorEncoding } from './chart-forced-colors.js';
import { ChartTokenCache } from './chart-token-cache.js';
import type { LiteChartHost, LyraLiteChartNumericData } from './lite-chart-host.js';
import { type LiteChartModel, MAX_SCROLL_CONTENT_WIDTH } from './lite-chart-model.js';
import { BAR_CORNER_RADIUS } from './lite-chart-plot.js';
import { domainFraction, logDomainFraction } from './lite-chart-scale.js';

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
}

export interface DecimatedPathResult {
  readonly stroke: Path2D;
  readonly fill?: Path2D;
  readonly vertexCount: number;
  readonly segments: number;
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

/**
 * Clean-room pixel-column min/max/in/out envelope decimation into a reusable `Path2D`.
 *
 * Emits at most 4 vertices (`inY`, `minY`, `maxY`, `outY`) per physical pixel column so spikes
 * are preserved with exact visual fidelity while eliminating sub-pixel overdraw on dense series.
 */
export function decimateLinearPath2D(options: DecimateLinearOptions): DecimatedPathResult {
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
  } = options;
  const stroke = new Path2D();
  const fill = fillBaselineY !== undefined ? new Path2D() : undefined;
  const n = endIndex - startIndex + 1;
  if (n <= 0 || plotW <= 0 || plotH <= 0 || values.length === 0) {
    return fill ? { stroke, fill, vertexCount: 0, segments: 0 } : { stroke, vertexCount: 0, segments: 0 };
  }

  const clampedEnd = Math.min(endIndex, values.length - 1);
  if (clampedEnd < startIndex) {
    return fill ? { stroke, fill, vertexCount: 0, segments: 0 } : { stroke, vertexCount: 0, segments: 0 };
  }

  const effectiveDpr = Math.max(1, Number.isFinite(dpr) ? dpr : 1);
  const colStep = 1 / effectiveDpr;
  const xStart = categoryCenterX(startIndex, startIndex, endIndex, plotX, plotW, reversed, bandCentered);
  const dx = n > 1
    ? (reversed ? -1 : 1) * (bandCentered ? plotW / n : plotW / (n - 1))
    : 0;
  const dir = dx >= 0 ? 1 : -1;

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
      const raw = values[i];
      if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        finishSegment();
        continue;
      }
      const x = xStart + (i - startIndex) * dx;
      const y = clampCoord(valueToY(raw), plotY);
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
    return fill ? { stroke, fill, vertexCount, segments } : { stroke, vertexCount, segments };
  }

  // Dense path: multiple observations per physical pixel column — single float threshold check per sample.
  let penDown = false;
  let hasCol = false;
  let colX = 0;
  let nextColBoundary = 0;
  let inY = 0;
  let minY = 0;
  let maxY = 0;
  let outY = 0;
  let colPoints = 0;
  let segCols = 0;
  let fillStartX = 0;
  let lastFlushedX = 0;
  let lastFlushedY = 0;

  const flushCol = (): void => {
    if (!hasCol) return;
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
    if (colPoints > 1) {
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

  const beginCol = (x: number, y: number): void => {
    const colIndex = Math.floor((x - plotX) / colStep);
    colX = plotX + (colIndex + 0.5) * colStep;
    nextColBoundary = plotX + (dir > 0 ? colIndex + 1 : colIndex) * colStep;
    inY = y;
    minY = y;
    maxY = y;
    outY = y;
    colPoints = 1;
    hasCol = true;
  };

  for (let i = startIndex; i <= clampedEnd; i += 1) {
    const raw = values[i];
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      finishSegment();
      continue;
    }
    const x = xStart + (i - startIndex) * dx;
    const y = clampCoord(valueToY(raw), plotY);
    if (!hasCol) {
      beginCol(x, y);
    } else if (dir > 0 ? x >= nextColBoundary : x <= nextColBoundary) {
      flushCol();
      beginCol(x, y);
    } else {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      outY = y;
      colPoints += 1;
    }
  }
  finishSegment();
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
export class LiteChartCanvasFast {
  readonly #tokens: ChartTokenCache;
  readonly #pathCache = new Map<number, CachedLinePath>();
  #scatterIndex?: ScatterIndexCache;
  paintCount = 0;

  constructor(host: HTMLElement) {
    this.#tokens = new ChartTokenCache(host);
  }

  clearThemeCache(): void {
    this.#tokens.clear();
  }

  clearPathCache(): void {
    this.#pathCache.clear();
    this.#scatterIndex = undefined;
  }

  dispose(): void {
    this.#pathCache.clear();
    this.#scatterIndex = undefined;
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
    const keyBase = `${geom.startIndex}:${geom.endIndex}:${geom.plotX}:${geom.plotY}:${geom.plotW}:${geom.plotH}:${dpr}:${geom.lo}:${geom.hi}:${scale}:${geom.reversed ? 1 : 0}:${geom.bandCentered ? 1 : 0}`;
    const valueToY = (value: number): number =>
      geom.plotY + geom.plotH - model.valueFraction(value, geom.lo, geom.hi) * geom.plotH;

    // Retire cached entries for series indexes no longer present.
    if (this.#pathCache.size > model.datasets.length) {
      for (const cachedKey of this.#pathCache.keys()) {
        if (cachedKey >= model.datasets.length) this.#pathCache.delete(cachedKey);
      }
    }

    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (const di of visibility.indexes) {
      const series = model.datasets[di];
      if (!series || model.boundOnly(di)) continue;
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
        });
        cached = { dataRef: series.data, key: keyBase, path: result.stroke };
        this.#pathCache.set(di, cached);
      }
      const color = this.#tokens.resolve(model.colorFor(di, series), 'currentColor');
      const dash = forced
        ? [...forcedColorEncoding(di).dash]
        : parseDashPattern(model.seriesDashPattern(di));
      ctx.strokeStyle = color;
      ctx.setLineDash(dash);
      ctx.stroke(cached.path);
    }
    ctx.setLineDash([]);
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
    const resolvedColors = seriesIndexes.map((di) =>
      this.#tokens.resolve(model.colorFor(di, model.datasets[di]!), 'currentColor'),
    );

    const maxCols = Math.max(1, Math.ceil(geom.plotW * dpr));
    // Ultra-dense bar fast path: aggregate min/max pixel spans per physical pixel column in O(N).
    if (n > maxCols && !stacked) {
      const colStep = 1 / dpr;
      const colCount = maxCols;
      const minYCol = new Float64Array(colCount);
      const maxYCol = new Float64Array(colCount);
      const hasCol = new Uint8Array(colCount);
      const zeroClamped = Math.min(geom.hi, Math.max(geom.lo, 0));
      for (let s = 0; s < seriesIndexes.length; s += 1) {
        const di = seriesIndexes[s]!;
        const series = model.datasets[di]!;
        hasCol.fill(0);
        const end = Math.min(geom.endIndex, series.data.length - 1);
        for (let i = geom.startIndex; i <= end; i += 1) {
          const v = series.data[i];
          if (typeof v !== 'number' || !Number.isFinite(v)) continue;
          if (host.skipZero && v === 0) continue;
          const rel = i - geom.startIndex;
          const pos = geom.reversed ? n - 1 - rel : rel;
          const col = Math.min(colCount - 1, Math.max(0, Math.floor((pos / n) * colCount)));
          const y1 = model.barValueToY(Math.max(zeroClamped, v), geom.plotY, geom.plotH, geom.lo, geom.hi);
          const y2 = model.barValueToY(Math.min(zeroClamped, v), geom.plotY, geom.plotH, geom.lo, geom.hi);
          if (!hasCol[col]) {
            minYCol[col] = y1;
            maxYCol[col] = y2;
            hasCol[col] = 1;
          } else {
            if (y1 < minYCol[col]!) minYCol[col] = y1;
            if (y2 > maxYCol[col]!) maxYCol[col] = y2;
          }
        }
        ctx.fillStyle = resolvedColors[s]!;
        for (let col = 0; col < colCount; col += 1) {
          if (!hasCol[col]) continue;
          const x = geom.plotX + col * colStep;
          const y1 = minYCol[col]!;
          const y2 = maxYCol[col]!;
          const h = Math.max(options.minBarHeight ?? 0, y2 - y1);
          ctx.fillRect(x, y1, Math.max(colStep, 1 / dpr), h);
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
          const v = model.datasets[di]!.data[i];
          if (typeof v !== 'number' || !Number.isFinite(v) || (host.skipZero && v === 0)) continue;
          if (v >= 0) posTotal = finiteAdd(posTotal, v);
          else negTotal = finiteAdd(negTotal, v);
        }
        const absNeg = -negTotal;
        if (posTotal > 0 || (stackedSqrt && absNeg > 0)) {
          for (const di of seriesIndexes) {
            const v = model.datasets[di]!.data[i];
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
        const series = model.datasets[di]!;
        const v = series.data[i];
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
        ctx.fillStyle = customColor
          ? this.#tokens.resolve(customColor, resolvedColors[s]!)
          : resolvedColors[s]!;
        if (host.roundedBars && w >= 4) {
          roundedTopRectPath(ctx, rectX, y1, w, h);
        } else {
          ctx.fillRect(rectX, y1, w, h);
        }
        if (geom.selectedIndices.has(i) && selectedWidth > 0) {
          ctx.strokeStyle = selectedColor;
          ctx.lineWidth = selectedWidth;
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

    for (const di of visibility.indexes) {
      const series = model.datasets[di];
      if (!series) continue;
      const baseColor = this.#tokens.resolve(model.colorFor(di, series), 'currentColor');
      const length = model.seriesLength(di);
      const hasPerPointStyle =
        (Array.isArray(series.colors) && series.colors.length > 0) ||
        (Array.isArray(series.points) && series.points.some((pt) => pt?.color !== undefined || pt?.r !== undefined));

      if (!hasPerPointStyle) {
        ctx.fillStyle = baseColor;
        if (useSquareFastPath) {
          const size = defaultRadius * 2;
          for (let i = 0; i < length; i += 1) {
            const pt = model.scatterPointAt(di, i);
            if (!pt) continue;
            const xf = scatterFraction(pt.x, xDomain);
            const yf = scatterFraction(pt.y, yDomain);
            const cx = geom.plotX + (geom.reversed ? 1 - xf : xf) * geom.plotW;
            const cy = geom.plotY + geom.plotH - yf * geom.plotH;
            ctx.fillRect(cx - defaultRadius, cy - defaultRadius, size, size);
          }
        } else {
          ctx.beginPath();
          for (let i = 0; i < length; i += 1) {
            const pt = model.scatterPointAt(di, i);
            if (!pt) continue;
            const xf = scatterFraction(pt.x, xDomain);
            const yf = scatterFraction(pt.y, yDomain);
            const cx = geom.plotX + (geom.reversed ? 1 - xf : xf) * geom.plotW;
            const cy = geom.plotY + geom.plotH - yf * geom.plotH;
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
        const xf = scatterFraction(pt.x, xDomain);
        const yf = scatterFraction(pt.y, yDomain);
        const cx = geom.plotX + (geom.reversed ? 1 - xf : xf) * geom.plotW;
        const cy = geom.plotY + geom.plotH - yf * geom.plotH;
        const custom = sanitizeCssColor(pt.color ?? series.colors?.[i]);
        const r = typeof pt.r === 'number' && Number.isFinite(pt.r) && pt.r > 0
          ? finiteRange(pt.r, defaultRadius, 1, 64)
          : defaultRadius;
        ctx.fillStyle = custom ? this.#tokens.resolve(custom, baseColor) : baseColor;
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
   * Resolves the nearest datum under `(svgX, svgY)` in O(1) for categorical series or O(log N)
   * binary search for scatter series, moving only the crosshair overlay (zero canvas redraw).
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
    let bestDataset = visibility.indexes[0] ?? 0;
    let bestYDist = Number.POSITIVE_INFINITY;
    for (const di of visibility.indexes) {
      const series = model.datasets[di];
      if (!series || model.boundOnly(di)) continue;
      const v = series.data[index];
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      const py = geom.kind === 'bar'
        ? model.barValueToY(v, geom.plotY, geom.plotH, geom.lo, geom.hi)
        : geom.plotY + geom.plotH - model.valueFraction(v, geom.lo, geom.hi) * geom.plotH;
      const dist = Math.abs(py - svgY);
      if (dist < bestYDist) {
        bestYDist = dist;
        bestDataset = di;
      }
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
}
