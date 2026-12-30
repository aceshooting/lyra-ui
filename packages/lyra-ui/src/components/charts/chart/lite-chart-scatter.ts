import { svg, nothing } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { formatFastPlainInteger } from '../../../internal/intl-number-fast.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import { callerFormatterText } from '../../../internal/caller-format.js';
import { finiteRange } from '../../../internal/numbers.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { normalizeChartGrid } from './chart-axis-options.js';
import { hasCategoryLabelText } from './lite-chart-axis-layout.js';
import { MAX_SCROLL_CONTENT_WIDTH, PAD_RIGHT, type LineHitPoint, type LiteChartModel } from './lite-chart-model.js';
import type { LiteChartCanvasGeometry } from './lite-chart-canvas-fast.js';
import type { LiteChartPlot } from './lite-chart-plot.js';
import { decadeBelow, domainFraction, logDomainFraction, logarithmicTicks, niceDomain } from './lite-chart-scale.js';

const PAD_TOP = 8;
const TICK_COUNT = 4;
const MAX_ANNOTATION_LABEL_ROWS = 3;

export interface ScatterDomain {
  readonly lo: number;
  readonly hi: number;
  readonly ticks: readonly number[];
  readonly isLog: boolean;
}

function formatScatterTick(value: number, locale: string): string {
  if (Number.isFinite(value) && value !== 0 && Math.abs(value) < 5e-7) {
    return formatChartValue(value, locale, undefined, 6);
  }
  const rounded = Number(value.toFixed(6));
  return formatFastPlainInteger(locale, rounded) ??
    getNumberFormat(locale, { maximumFractionDigits: 6 }).format(rounded);
}

/** Builds a clean linear or logarithmic numeric axis domain for scatter plots. */
function resolveScatterAxisDomain(
  min: number,
  max: number,
  minPositive: number,
  isLog: boolean,
  beginAtZero: boolean,
): ScatterDomain {
  if (isLog) {
    if (Number.isFinite(minPositive) && Number.isFinite(max) && max > 0) {
      let lo = 10 ** Math.floor(Math.log10(minPositive));
      let hi = 10 ** Math.ceil(Math.log10(max));
      if (!Number.isFinite(lo) || lo <= 0) lo = minPositive;
      // The next power of ten can be past the largest number.
      if (!Number.isFinite(hi)) hi = max;
      if (hi <= lo) {
        lo = decadeBelow(minPositive);
        hi = Number.isFinite(max * 10) ? max * 10 : max;
        if (hi <= lo) hi = lo * 10;
      }
      const ticks = logarithmicTicks(lo, hi, TICK_COUNT) ?? [lo, hi];
      return { lo, hi, ticks, isLog: true };
    }
    return { lo: 0.1, hi: 1, ticks: [0.1, 1], isLog: true };
  }
  const lo = Number.isFinite(min) ? min : 0;
  const hi = Number.isFinite(max) ? max : 1;
  const domain = niceDomain(lo, hi, beginAtZero, TICK_COUNT);
  return { lo: domain.lo, hi: domain.hi, ticks: domain.ticks, isLog: false };
}

function scatterAxisFraction(value: number, domain: ScatterDomain): number {
  return domain.isLog
    ? logDomainFraction(value, domain.lo, domain.hi)
    : domainFraction(value, domain.lo, domain.hi);
}

/** Computes numeric X and Y domains across visible scatter series and annotations. */
function scatterDomains(model: LiteChartModel): { x: ScatterDomain; y: ScatterDomain } {
  const visibility = model.seriesVisibility();
  const annotations = model.resolvedAnnotations();
  const xIsLog = model.effectiveXScale() === 'logarithmic';
  const yIsLog = model.effectiveYScale() === 'logarithmic';
  let xMin = Infinity;
  let xMax = -Infinity;
  let xMinPos = Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  let yMinPos = Infinity;
  for (const datasetIndex of visibility.indexes) {
    const length = model.seriesLength(datasetIndex);
    for (let index = 0; index < length; index++) {
      const point = model.scatterPointAt(datasetIndex, index);
      if (!point) continue;
      if (point.x < xMin) xMin = point.x;
      if (point.x > xMax) xMax = point.x;
      if (point.x > 0 && point.x < xMinPos) xMinPos = point.x;
      if (point.y < yMin) yMin = point.y;
      if (point.y > yMax) yMax = point.y;
      if (point.y > 0 && point.y < yMinPos) yMinPos = point.y;
    }
  }
  for (const annotation of annotations) {
    const isX = annotation.axis === 'x';
    for (const value of [annotation.value ?? annotation.from, annotation.value ?? annotation.to]) {
      if (value === undefined) continue;
      if (isX) {
        if (xIsLog && value <= 0) continue;
        if (value < xMin) xMin = value;
        if (value > xMax) xMax = value;
        if (value > 0 && value < xMinPos) xMinPos = value;
      } else {
        if (yIsLog && value <= 0) continue;
        if (value < yMin) yMin = value;
        if (value > yMax) yMax = value;
        if (value > 0 && value < yMinPos) yMinPos = value;
      }
    }
  }
  return {
    x: resolveScatterAxisDomain(xMin, xMax, xMinPos, xIsLog, false),
    y: resolveScatterAxisDomain(yMin, yMax, yMinPos, yIsLog, !model.withoutZeroBaseline && !yIsLog),
  };
}

/** Renders a peer-free SVG scatter plot with linear or logarithmic X and Y axes. */
export function renderScatterPlot(
  plot: LiteChartPlot,
  measuredWidth: number,
  h: number,
  awaitingFitMeasurement: boolean,
  suppressMarks = false,
) {
  const { model, host, controls } = plot;
  const recordSample = model.recordSample();
  const { x: xDomain, y: yDomain } = scatterDomains(model);
  const axes = normalizeChartGrid(host.axes);
  const gridAxes = normalizeChartGrid(host.grid, 'y');
  const showX = axes === 'x' || axes === 'both';
  const showY = axes === 'y' || axes === 'both';
  const valueAxisHidden = host.withoutValueAxis || !showY;
  const showYGrid = !valueAxisHidden && (gridAxes === 'y' || gridAxes === 'both');
  const showXGrid = showX && (gridAxes === 'x' || gridAxes === 'both');
  const formattedYTicks = awaitingFitMeasurement || valueAxisHidden
    ? []
    : yDomain.ticks.map((value) => ({ value, label: plot.formatValueAxisTick(value) }));
  const metrics = controls.plotMetrics();
  const { tickSize, tickFont, titleSize, plotPadInline: rawPlotPadInline } = metrics;
  const padLeft = controls.gutter(formattedYTicks, measuredWidth, tickSize, tickFont, valueAxisHidden);
  const tickOffset = Math.max(24, 2.4 * tickSize);
  const titleSpace = Math.max(14, titleSize * 1.6);
  const yLabel = normalizeLabel(host.yLabel);
  const xLabel = normalizeLabel(host.xLabel);
  const axisGutter = padLeft + (showY && yLabel ? titleSpace : 0);
  const rtl = model.view.direction() === 'rtl';
  const axisPlotX = rtl ? PAD_RIGHT : axisGutter;
  const w = measuredWidth;
  const axisPlotW = Math.max(0, w - axisGutter - PAD_RIGHT);
  const padInline = Math.min(rawPlotPadInline, axisPlotW / 2);
  const plotX = axisPlotX + padInline;
  const plotW = Math.max(0, axisPlotW - 2 * padInline);
  const reversed = model.categoriesReversed;
  const xPos = (value: number): number => {
    const fraction = scatterAxisFraction(value, xDomain);
    return plotX + (reversed ? 1 - fraction : fraction) * plotW;
  };
  const formattedXTicks = awaitingFitMeasurement || !showX
    ? []
    : xDomain.ticks.map((value) => ({
        value,
        label: callerFormatterText(host.formatter, { value, surface: 'tick', axis: 'x' }) ??
          formatScatterTick(value, model.view.locale()),
      }));
  const edge = Math.max(6, tickSize * 0.6);
  const hasXTickLabels = showX && formattedXTicks.some((tick) => hasCategoryLabelText(tick.label));
  const padBottom = hasXTickLabels
    ? tickOffset + edge + (xLabel ? titleSpace : 0)
    : showX && xLabel
      ? edge + titleSpace
      : edge;
  const xAnnotationAxis = {
    min: xDomain.lo,
    max: xDomain.hi,
    position: (value: number) => finiteRange(xPos(value), plotX, plotX, plotX + plotW),
  };
  const annotationsSource = awaitingFitMeasurement ? [] : model.resolvedAnnotations();
  const annotationsMod = annotationsSource.length > 0 ? plot.annotationsModule : undefined;
  const annotationSize = titleSize;
  const labelRowHeight = Math.ceil(annotationSize * 1.25) + 4;
  const labelRowRoom = Math.max(0, h - padBottom - PAD_TOP) / 3;
  const labelPlan = annotationsMod
    ? annotationsMod.planLiteChartAnnotationLabels(annotationsSource, {
        x: xAnnotationAxis, left: plotX, width: plotW, fontSize: annotationSize,
      }, Math.min(MAX_ANNOTATION_LABEL_ROWS, Math.floor(labelRowRoom / labelRowHeight)))
    : { rows: 0, placements: new Map() };
  const labelRowsHeight = labelPlan.rows * labelRowHeight;
  const plotY = PAD_TOP + labelRowsHeight;
  const plotH = Math.max(0, h - plotY - padBottom);
  const yPos = (value: number): number => plotY + plotH - scatterAxisFraction(value, yDomain) * plotH;

  plot.syncPlot = { y: plotY, height: plotH };
  plot.bandRanges = [];
  plot.syncCategoryPositions.clear();
  plot.canvasCategories = undefined;
  plot.setZoomGeometry([], { x: plotX, y: plotY, width: plotW, height: plotH });

  const yGrid = formattedYTicks.map(({ value, label }) => {
    const y = yPos(value);
    return svg`
      ${showYGrid ? svg`<line part="grid-line" data-axis="y" x1=${axisPlotX} y1=${y} x2=${axisPlotX + axisPlotW} y2=${y}></line>` : nothing}
      <text
        part="axis-label"
        data-axis="y"
        x=${rtl ? axisPlotX + axisPlotW + 6 : axisPlotX - 6}
        y=${y}
        text-anchor="end"
        dominant-baseline="middle"
      >${label}</text>
    `;
  });
  const xGrid = showXGrid && !awaitingFitMeasurement
    ? formattedXTicks.map(({ value }) => {
        const x = xPos(value);
        return svg`<line part="grid-line" data-axis="x" x1=${x} x2=${x} y1=${plotY} y2=${plotY + plotH}></line>`;
      })
    : nothing;
  const xTickLabels = formattedXTicks.map(({ value, label }, index) => {
    const x = xPos(value);
    const isFirst = index === 0;
    const isLast = index === formattedXTicks.length - 1;
    const anchor = formattedXTicks.length <= 1
      ? 'middle'
      : isFirst
        ? (reversed ? (rtl ? 'start' : 'end') : (rtl ? 'end' : 'start'))
        : isLast
          ? (reversed ? (rtl ? 'end' : 'start') : (rtl ? 'start' : 'end'))
          : 'middle';
    const extent = formattedXTicks.length > 1
      ? Math.max(0, plotW / (formattedXTicks.length - 1) - 4)
      : plotW;
    return svg`<text
      part="axis-label"
      data-axis="x"
      x=${x}
      y=${plotY + plotH + tickOffset}
      text-anchor=${anchor}
      data-label-extent=${extent}
      data-full-label=${label}
    >${label}</text>`;
  });

  const annotations = annotationsMod ? annotationsMod.renderLiteChartAnnotations(annotationsSource, {
    left: plotX, top: plotY, width: plotW, height: plotH,
    fontSize: annotationSize, locale: model.view.locale(),
    labelRows: labelPlan.rows ? { top: PAD_TOP, height: labelRowHeight, plan: labelPlan } : undefined,
    x: xAnnotationAxis,
    y: { min: yDomain.lo, max: yDomain.hi, position: yPos },
  }) : nothing;

  const selectedIndices = new Set<number>();
  const renderedRows = new Set(recordSample.rowIndexes);
  for (let index = 0; index < host.selectedIndices.length; index++) {
    const candidate = host.selectedIndices[index];
    if (typeof candidate === 'number' && Number.isInteger(candidate) && renderedRows.has(candidate)) {
      selectedIndices.add(candidate);
    }
  }

  const markIndexes = suppressMarks ? undefined : model.markIndexMap();
  const activeMarkIndex = suppressMarks ? -1 : plot.normalizedMarkIndex();
  const locale = model.view.locale();
  let numberFormat: Intl.NumberFormat | undefined;
  const getScatterNumberFormat = () => (numberFormat ??= getNumberFormat(locale));
  const hitPoints: LineHitPoint[] = [];
  plot.renderedPrepared = model.prepared;
  plot.lineHitPoints = hitPoints;
  let hasAnyScatterPoint = false;
  if (!awaitingFitMeasurement) {
    if (suppressMarks) {
      for (const di of model.seriesVisibility().indexes) {
        const len = model.seriesLength(di);
        for (let i = 0; i < len; i += 1) {
          if (model.scatterPointAt(di, i)) { hasAnyScatterPoint = true; break; }
        }
        if (hasAnyScatterPoint) break;
      }
    } else {
      for (const di of recordSample.seriesIndexes) {
        for (const i of recordSample.rowIndexes) {
          const point = model.scatterPointAt(di, i);
          if (!point) continue;
          hitPoints.push({ datasetIndex: di, index: i, x: xPos(point.x), y: yPos(point.y) });
        }
      }
      hasAnyScatterPoint = hitPoints.length > 0;
    }
    if (!hasAnyScatterPoint) {
      return {
        width: w,
        canvasGeometry: undefined,
        content: svg`<text part="axis-label" data-empty x=${w / 2} y=${h / 2} text-anchor="middle" dominant-baseline="central">${model.view.localize('noData')}</text>`,
      };
    }
  }

  const marks = awaitingFitMeasurement || suppressMarks ? [] : recordSample.seriesIndexes.map((di) => {
    const series = model.datasets[di];
    if (!series) return nothing;
    const seriesColor = model.colorFor(di, series);
    const defaultStyle = { color: seriesColor };
    return recordSample.rowIndexes.map((i) => {
      const point = model.scatterPointAt(di, i);
      if (!point) return nothing;
      const cx = finiteRange(xPos(point.x), plotX, -MAX_SCROLL_CONTENT_WIDTH, MAX_SCROLL_CONTENT_WIDTH);
      const cy = finiteRange(yPos(point.y), plotY, -MAX_SCROLL_CONTENT_WIDTH, MAX_SCROLL_CONTENT_WIDTH);
      const color = sanitizeCssColor(point.color ?? series.colors?.[i]) ?? seriesColor;
      const radius = typeof point.r === 'number' && Number.isFinite(point.r) && point.r > 0
        ? finiteRange(point.r, 4, 1, 64)
        : undefined;
      const pointStyle = radius !== undefined
        ? { color, '--_lr-lite-chart-point-r': `${radius}px` }
        : color === seriesColor ? defaultStyle : { color };
      const label = model.datumLabel(di, i);
      const customText = model.resolvePointText(label, point.y, di, i);
      const titleText = customText ?? model.view.localize('liteChartBarLabel', undefined, {
        series: normalizeLabel(series.label) ?? model.view.localize('chartSeriesLabel'),
        label,
        value: formatChartValue(point.y, locale, getScatterNumberFormat),
      });
      const markIndex = markIndexes!.get(`${di}:${i}`)!;
      const selected = selectedIndices.has(i);
      return svg`<g class="mark-hit-group"><circle data-mark-hit-target="point" aria-hidden="true" cx=${cx} cy=${cy} r=${Math.max(12, radius ?? 12)}></circle><circle part="point" cx=${cx} cy=${cy} r=${radius ?? nothing} fill=${color} style=${styleMap(pointStyle)} tabindex=${activeMarkIndex === markIndex ? '0' : '-1'} role="button" aria-label=${titleText} aria-pressed=${selected ? 'true' : 'false'} ?data-selected=${selected} data-mark-index=${markIndex} data-dataset-index=${di} data-index=${i}>${plot.markTitle(titleText)}</circle></g>`;
    });
  });

  const canvasGeometry: LiteChartCanvasGeometry | undefined =
    suppressMarks && !awaitingFitMeasurement
      ? {
          kind: 'scatter',
          width: w,
          height: h,
          plotX,
          plotY,
          plotW,
          plotH,
          startIndex: 0,
          endIndex: Math.max(0, model.recordCount() - 1),
          lo: yDomain.lo,
          hi: yDomain.hi,
          slot: 0,
          reversed,
          bandCentered: false,
          selectedIndices,
          xDomain: { lo: xDomain.lo, hi: xDomain.hi, isLog: xDomain.isLog },
          yDomain: { lo: yDomain.lo, hi: yDomain.hi, isLog: yDomain.isLog },
        }
      : undefined;

  return {
    width: w,
    canvasGeometry,
    content: svg`
      ${yGrid}
      ${xGrid}
      ${xTickLabels}
      ${marks}
      ${annotations}
      ${!awaitingFitMeasurement && showY && yLabel
        ? svg`<text
            part="axis-title"
            aria-label=${yLabel}
            data-title-extent=${plotH}
            x=${rtl ? w - 12 : 12}
            y=${plotY + plotH / 2}
            text-anchor="middle"
            transform="rotate(${rtl ? 90 : -90}, ${rtl ? w - 12 : 12}, ${plotY + plotH / 2})"
          >${yLabel}</text>`
        : nothing}
      ${!awaitingFitMeasurement && showX && xLabel
        ? svg`<text part="axis-title" aria-label=${xLabel} data-title-extent=${plotW} x=${plotX + plotW / 2} y=${plotY + plotH + padBottom - Math.max(2, titleSize * 0.35)} text-anchor="middle">${xLabel}</text>`
        : nothing}
    `,
  };
}
