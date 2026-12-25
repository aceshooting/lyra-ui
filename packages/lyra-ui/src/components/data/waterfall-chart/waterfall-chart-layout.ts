import { finiteRange, finiteRatio } from '../../../internal/numbers.js';
import type {
  LyraWaterfallOrientation,
  ResolvedWaterfallStep,
  WaterfallModel,
} from './waterfall-chart-model.js';

/** Computed tick and gridline geometry along the value axis. */
interface WaterfallTickLayout {
  readonly value: number;
  readonly lineX1: number;
  readonly lineY1: number;
  readonly lineX2: number;
  readonly lineY2: number;
  readonly labelX: number;
  readonly labelY: number;
  readonly textAnchor: 'start' | 'middle' | 'end';
  readonly showLabel: boolean;
}

/** Computed SVG geometry for one waterfall step bar and its labels. */
export interface WaterfallBarLayout {
  readonly resolved: ResolvedWaterfallStep;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly categoryLabel: string;
  readonly categoryX: number;
  readonly categoryY: number;
  readonly categoryAnchor: 'start' | 'middle' | 'end';
  readonly showCategoryLabel: boolean;
  readonly valueX: number;
  readonly valueY: number;
  readonly valueAnchor: 'start' | 'middle' | 'end';
}

/** Computed dashed bridge connector linking consecutive waterfall steps. */
interface WaterfallConnectorLayout {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

/** Complete SVG layout projection for a waterfall chart. */
export interface WaterfallLayout {
  readonly width: number;
  readonly height: number;
  readonly plotLeft: number;
  readonly plotTop: number;
  readonly plotRight: number;
  readonly plotBottom: number;
  readonly baseline: {
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
  };
  readonly ticks: readonly WaterfallTickLayout[];
  readonly bars: readonly WaterfallBarLayout[];
  readonly connectors: readonly WaterfallConnectorLayout[];
}

export interface WaterfallLayoutOptions {
  readonly orientation: LyraWaterfallOrientation;
  readonly width: number;
  readonly height: number;
  readonly rtl: boolean;
  readonly showValues: boolean;
}

const MIN_BAR_THICKNESS = 2;
const COMPACT_WIDTH = 380;
const APPROX_CHAR_WIDTH = 6.5;

/** Truncates an axis label on code-point boundaries with an ellipsis when space is tight. */
function truncateLabel(text: string, maxChars: number): string {
  const limit = Math.max(2, Math.floor(maxChars));
  const points = Array.from(text.trim());
  if (points.length <= limit) return points.join('');
  return `${points.slice(0, Math.max(1, limit - 1)).join('').trimEnd()}…`;
}

function hasNegativeLabel(model: WaterfallModel): boolean {
  return (
    model.axisMin < 0 ||
    model.steps.some((step) => (step.kind === 'delta' ? step.delta < 0 : step.end < 0))
  );
}

function layoutVertical(
  model: WaterfallModel,
  width: number,
  height: number,
  rtl: boolean,
  showValues: boolean,
): WaterfallLayout {
  const compact = width < COMPACT_WIDTH;
  const hasNegative = hasNegativeLabel(model);
  const topPad = showValues ? 28 : 16;
  const bottomPad = hasNegative && showValues ? 54 : 38;
  const axisGutter = compact ? 52 : 68;
  const endPad = 14;

  const plotLeft = rtl ? endPad : axisGutter;
  const plotRight = width - (rtl ? axisGutter : endPad);
  const plotTop = topPad;
  const plotBottom = height - bottomPad;
  const plotWidth = Math.max(40, plotRight - plotLeft);
  const plotHeight = Math.max(80, plotBottom - plotTop);

  const valueToY = (value: number): number =>
    plotBottom - finiteRatio(value, model.axisMin, model.axisMax, 0) * plotHeight;

  const zeroY = valueToY(0);
  const baseline = { x1: plotLeft, y1: zeroY, x2: plotRight, y2: zeroY };

  const ticks: WaterfallTickLayout[] = [];
  let lastLabelY = Number.POSITIVE_INFINITY;
  for (const tickValue of model.ticks) {
    const y = valueToY(tickValue);
    const showLabel = Math.abs(lastLabelY - y) >= 18;
    if (showLabel) lastLabelY = y;
    ticks.push({
      value: tickValue,
      lineX1: plotLeft,
      lineY1: y,
      lineX2: plotRight,
      lineY2: y,
      labelX: rtl ? plotRight + 8 : plotLeft - 8,
      labelY: y + 4,
      textAnchor: rtl ? 'start' : 'end',
      showLabel,
    });
  }

  const count = model.steps.length;
  const slotWidth = plotWidth / Math.max(1, count);
  const barWidth = Math.max(4, Math.min(56, slotWidth * 0.64));
  const labelStride = slotWidth < 28 ? Math.ceil(30 / Math.max(1, slotWidth)) : 1;
  const maxChars = Math.max(3, Math.floor((slotWidth * labelStride - 4) / APPROX_CHAR_WIDTH));

  const bars: WaterfallBarLayout[] = model.steps.map((resolved, index) => {
    const cx = rtl
      ? plotRight - (index + 0.5) * slotWidth
      : plotLeft + (index + 0.5) * slotWidth;
    const x = cx - barWidth / 2;
    const yStart = valueToY(resolved.start);
    const yEnd = valueToY(resolved.end);
    const rawHeight = Math.abs(yEnd - yStart);
    const isTiny = rawHeight < MIN_BAR_THICKNESS;
    const barHeight = isTiny ? MIN_BAR_THICKNESS : rawHeight;
    const barY = isTiny
      ? Math.min(plotBottom - MIN_BAR_THICKNESS, Math.max(plotTop, yEnd - MIN_BAR_THICKNESS / 2))
      : Math.min(yStart, yEnd);

    const downward = resolved.kind === 'delta' ? resolved.delta < 0 : resolved.end < 0;
    const valueY = downward
      ? Math.min(plotBottom + 15, barY + barHeight + 13)
      : Math.max(13, barY - 6);

    const showCategoryLabel = index % labelStride === 0 || index === count - 1;
    return {
      resolved,
      x,
      y: barY,
      width: barWidth,
      height: barHeight,
      categoryLabel: truncateLabel(resolved.label, maxChars),
      categoryX: cx,
      categoryY: height - 10,
      categoryAnchor: 'middle',
      showCategoryLabel,
      valueX: cx,
      valueY,
      valueAnchor: 'middle',
    };
  });

  const connectors: WaterfallConnectorLayout[] = [];
  for (let index = 0; index < bars.length - 1; index += 1) {
    const current = bars[index]!;
    const next = bars[index + 1]!;
    const y = valueToY(current.resolved.end);
    connectors.push({
      x1: rtl ? current.x : current.x + current.width,
      y1: y,
      x2: rtl ? next.x + next.width : next.x,
      y2: y,
    });
  }

  return { width, height, plotLeft, plotTop, plotRight, plotBottom, baseline, ticks, bars, connectors };
}

function layoutHorizontal(
  model: WaterfallModel,
  width: number,
  rtl: boolean,
  showValues: boolean,
): WaterfallLayout {
  const compact = width < COMPACT_WIDTH;
  const hasNegative = hasNegativeLabel(model);
  const labelGutter = compact
    ? Math.round(width * 0.3)
    : Math.min(148, Math.round(width * 0.28));
  const valueEndPad = showValues ? (compact ? 48 : 66) : 14;
  const valueStartPad = hasNegative && showValues ? (compact ? 42 : 56) : 8;
  const topPad = 28;
  const bottomPad = 14;
  const rowHeight = compact ? 32 : 36;
  const count = model.steps.length;
  const height = Math.max(140, Math.min(1800, topPad + bottomPad + count * rowHeight));

  const plotLeft = rtl ? valueEndPad : labelGutter + valueStartPad;
  const plotRight = width - (rtl ? labelGutter + valueStartPad : valueEndPad);
  const plotTop = topPad;
  const plotBottom = height - bottomPad;
  const plotWidth = Math.max(60, plotRight - plotLeft);
  const plotHeight = Math.max(40, plotBottom - plotTop);

  const valueToX = (value: number): number => {
    const ratio = finiteRatio(value, model.axisMin, model.axisMax, 0);
    return rtl ? plotRight - ratio * plotWidth : plotLeft + ratio * plotWidth;
  };

  const zeroX = valueToX(0);
  const baseline = { x1: zeroX, y1: plotTop, x2: zeroX, y2: plotBottom };

  const ticks: WaterfallTickLayout[] = [];
  let lastLabelX = Number.NEGATIVE_INFINITY;
  for (const tickValue of model.ticks) {
    const x = valueToX(tickValue);
    const showLabel = Math.abs(x - lastLabelX) >= 38;
    if (showLabel) lastLabelX = x;
    ticks.push({
      value: tickValue,
      lineX1: x,
      lineY1: plotTop,
      lineX2: x,
      lineY2: plotBottom,
      labelX: x,
      labelY: topPad - 10,
      textAnchor: 'middle',
      showLabel,
    });
  }

  const slotHeight = plotHeight / Math.max(1, count);
  const barHeight = Math.max(6, Math.min(24, slotHeight * 0.64));
  const maxChars = Math.max(4, Math.floor((labelGutter - 14) / APPROX_CHAR_WIDTH));

  const bars: WaterfallBarLayout[] = model.steps.map((resolved, index) => {
    const cy = plotTop + (index + 0.5) * slotHeight;
    const barY = cy - barHeight / 2;
    const xStart = valueToX(resolved.start);
    const xEnd = valueToX(resolved.end);
    const rawWidth = Math.abs(xEnd - xStart);
    const isTiny = rawWidth < MIN_BAR_THICKNESS;
    const barWidth = isTiny ? MIN_BAR_THICKNESS : rawWidth;
    const barX = isTiny
      ? Math.min(plotRight - MIN_BAR_THICKNESS, Math.max(plotLeft, xEnd - MIN_BAR_THICKNESS / 2))
      : Math.min(xStart, xEnd);

    const negative = resolved.kind === 'delta' ? resolved.delta < 0 : resolved.end < 0;
    const placeOnRight = rtl ? negative : !negative;
    const valueX = placeOnRight
      ? Math.min(width - 4, barX + barWidth + 6)
      : Math.max(4, barX - 6);
    const valueAnchor = placeOnRight ? 'start' : 'end';

    return {
      resolved,
      x: barX,
      y: barY,
      width: barWidth,
      height: barHeight,
      categoryLabel: truncateLabel(resolved.label, maxChars),
      categoryX: rtl ? width - labelGutter + 8 : labelGutter - 8,
      categoryY: cy + 4,
      categoryAnchor: rtl ? 'start' : 'end',
      showCategoryLabel: true,
      valueX,
      valueY: cy + 4,
      valueAnchor,
    };
  });

  const connectors: WaterfallConnectorLayout[] = [];
  for (let index = 0; index < bars.length - 1; index += 1) {
    const current = bars[index]!;
    const next = bars[index + 1]!;
    const x = valueToX(current.resolved.end);
    connectors.push({
      x1: x,
      y1: current.y + current.height,
      x2: x,
      y2: next.y,
    });
  }

  return { width, height, plotLeft, plotTop, plotRight, plotBottom, baseline, ticks, bars, connectors };
}

/** Projects a normalized waterfall model into CSS-pixel SVG coordinates. */
export function layoutWaterfall(
  model: WaterfallModel,
  options: WaterfallLayoutOptions,
): WaterfallLayout {
  const width = finiteRange(options.width, 560, 220, 4096);
  const height = finiteRange(options.height, 320, 200, 720);
  return options.orientation === 'horizontal'
    ? layoutHorizontal(model, width, options.rtl, options.showValues)
    : layoutVertical(model, width, height, options.rtl, options.showValues);
}
