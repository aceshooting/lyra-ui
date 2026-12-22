import { normalizeChartGrid } from './chart-axis-options.js';
import { planLiteChartAnnotationLabels, renderLiteChartAnnotations } from './lite-chart-annotations.js';
import { renderCategoryBands, resolveCategoryBands, sampledPosition } from './lite-chart-category-bands.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { svg, nothing } from 'lit';
import { callerFormatterResult } from '../../../internal/chart-number-format.js';
import { finiteRange } from '../../../internal/numbers.js';
import { categoryLabelGrowth, hasCategoryLabelText, sparseCategoryLabelExtent } from './lite-chart-axis-layout.js';
import { MAX_SCROLL_CONTENT_WIDTH } from './lite-chart-model.js';
import { renderBars, renderLines } from './lite-chart-marks.js';
import { type LiteChartPlot, BAR_CORNER_RADIUS, APPROX_LABEL_CHARACTER_WIDTH } from './lite-chart-plot.js';

const PAD_RIGHT = 8;
const PAD_TOP = 8;
const DEFAULT_TICK_SIZE = 10;
const DEFAULT_TITLE_SIZE = 12;
/** Rows reserved above the plot for labelled x-axis annotations before labels share a row. */
const MAX_ANNOTATION_LABEL_ROWS = 3;

export function renderCartesianPlot(plot: LiteChartPlot, measuredWidth: number, h: number, awaitingFitMeasurement: boolean) {
  const { model, host, controls } = plot;
  const zoom = model.zoomWindow();
  const totalCount = model.recordCount();
  // Plot geometry spans the zoomed window; `offset` maps an original index onto it.
  const offset = zoom?.start ?? 0;
  const n = zoom ? zoom.end - zoom.start + 1 : totalCount;
  const recordSample = model.recordSample();
  const scrollCount = recordSample.rowIndexes.length;
  const { lo, hi, ticks } = model.domain();
  const axes = normalizeChartGrid(host.axes);
  const gridAxes = normalizeChartGrid(host.grid, 'y');
  const showX = axes === 'x' || axes === 'both';
  const showY = axes === 'y' || axes === 'both';
  const showXGrid = showX && (gridAxes === 'x' || gridAxes === 'both') && model.prepared?.kind !== 'series';
  // Reuse each formatted tick for measurement and paint, even with stateful formatters.
  const formattedTicks = awaitingFitMeasurement || host.withoutValueAxis || !showY
    ? []
    : ticks.map((value) => ({ value, label: plot.formatValueAxisTick(value) }));
  const computed = host.ownerDocument?.defaultView?.getComputedStyle(host);
  const resolvedTickSize = resolveCssTokenLength(computed?.getPropertyValue('--lr-chart-tick-font-size').trim() ||
    computed?.getPropertyValue('--_lr-chart-tick-font-size'), { host });
  const tickSize = resolvedTickSize !== undefined && resolvedTickSize > 0 ? resolvedTickSize : DEFAULT_TICK_SIZE;
  // Explicit widths win. The default gutter expands only to avoid clipping, while auto uses bounded measurements.
  const tickFont = `${tickSize}px ${computed?.getPropertyValue('--lr-font').trim() || computed?.fontFamily || 'sans-serif'}`;
  const padLeft = controls.gutter(formattedTicks, measuredWidth, tickSize, tickFont);
  const resolvedTitleSize = resolveCssTokenLength(computed?.getPropertyValue('--lr-font-size-xs'), { host });
  const titleSize = resolvedTitleSize !== undefined && resolvedTitleSize > 0 ? resolvedTitleSize : DEFAULT_TITLE_SIZE;
  const tickOffset = Math.max(24, 2.4 * tickSize);
  const titleSpace = Math.max(14, titleSize * 1.6);
  const axisGutter = padLeft + (showY && host.yLabel ? titleSpace : 0);
  const rtl = model.view.direction() === 'rtl';
  const axisPlotX = rtl ? PAD_RIGHT : axisGutter;
  const resolvedPlotPadInline = resolveCssTokenLength(
    computed?.getPropertyValue('--lr-lite-chart-plot-padding-inline').trim(),
    { host },
  );
  const rawPlotPadInline = resolvedPlotPadInline !== undefined && resolvedPlotPadInline > 0
    ? finiteRange(resolvedPlotPadInline, 0, 0, MAX_SCROLL_CONTENT_WIDTH)
    : 0;
  const syncedCategories = typeof host.syncGroup === 'string' && host.syncGroup.trim() !== '';
  const barEdgeAligned = model.type === 'bar' && host.categoryAlignment === 'edge' &&
    host.layout !== 'scroll' && model.prepared?.kind !== 'series';
  const bandCentered = (model.type === 'bar' && !barEdgeAligned) || (model.prepared?.kind !== 'series' &&
    (host.categoryAlignment === 'band' || (host.categoryAlignment !== 'edge' && syncedCategories)));
  const bands = plot.bandRanges = model.prepared?.kind === 'series' ? [] : resolveCategoryBands(
    host.categoryBands, model.prepared?.categoryIds ?? model.labels, totalCount,
    zoom || ((bandCentered || barEdgeAligned) && (host.layout === 'scroll' || (model.type === 'bar' && host.barX))) ? recordSample.rowIndexes : undefined,
  );

  let w: number;
  let plotX: number;
  let plotW: number;
  let axisPlotW: number;
  let slot: number;
  let fixedSlot: number | undefined;
  if (host.layout === 'scroll') {
    // Cap scroll width before deriving slots to keep SVG coordinates finite.
    const maxSlot = scrollCount > 0 ? MAX_SCROLL_CONTENT_WIDTH / scrollCount : MAX_SCROLL_CONTENT_WIDTH;
    slot = controls.scrollWidth(maxSlot);
    plotW = scrollCount * slot;
    const padInline = Math.min(rawPlotPadInline, Math.max(0, (MAX_SCROLL_CONTENT_WIDTH - plotW) / 2));
    plotX = axisPlotX + padInline;
    axisPlotW = plotW + 2 * padInline;
    w = axisGutter + axisPlotW + PAD_RIGHT;
  } else {
    // Custom slots preserve the measured SVG width.
    w = measuredWidth;
    axisPlotW = Math.max(0, w - axisGutter - PAD_RIGHT);
    const padInline = Math.min(rawPlotPadInline, axisPlotW / 2);
    plotX = axisPlotX + padInline;
    plotW = Math.max(0, axisPlotW - 2 * padInline);
    // A fixed pitch aligns the whole category run with a sibling; a zoomed window spans the plot.
    fixedSlot = model.type === 'bar' && model.prepared?.kind !== 'series' && !zoom ? controls.slotWidth(n) : undefined;
    slot = fixedSlot ?? (barEdgeAligned
      ? (n > 1 ? plotW / (n - 1) : plotW)
      : (n > 0 ? plotW / n : 0));
  }
  const selectedIndices = new Set<number>();
  // Index only sampled rows to avoid scanning an unbounded selection per mark.
  const renderedRows = new Set(recordSample.rowIndexes);
  for (let index = 0; index < host.selectedIndices.length; index++) {
    const candidate = host.selectedIndices[index];
    if (
      typeof candidate === 'number' &&
      Number.isInteger(candidate) &&
      renderedRows.has(candidate)
    ) selectedIndices.add(candidate);
  }
  // Resolve barX once in source order so bars and labels share a finite origin even with stateful callbacks.
  const barOrigins = (bandCentered || barEdgeAligned) && !awaitingFitMeasurement
    ? new Map(recordSample.rowIndexes.map((index, ordinal) => {
        const fallback = barEdgeAligned && fixedSlot === undefined
          ? (n > 1 ? plotX + ((index - offset) / (n - 1)) * plotW - slot / 2 : plotX + plotW / 2 - slot / 2)
          : plotX + (host.layout === 'scroll' ? ordinal : index - offset) * slot;
        // barX positions the whole category run, so a zoomed window uses its own slots instead.
        const rawCandidate = model.type === 'bar' && model.prepared?.kind !== 'series' && !zoom
          ? callerFormatterResult(host.barX, index)
          : fallback;
        const candidate = typeof rawCandidate === 'number' ? rawCandidate : fallback;
        return [
          index,
          finiteRange(candidate, fallback, -MAX_SCROLL_CONTENT_WIDTH, MAX_SCROLL_CONTENT_WIDTH),
        ] as const;
      }))
    : new Map<number, number>();

  const categoryLabelX = (i: number): number =>
    (bandCentered || barEdgeAligned) && n > 0
      ? (barOrigins.get(i) ?? (barEdgeAligned
          ? (n > 1 ? plotX + ((i - offset) / (n - 1)) * plotW - slot / 2 : plotX + plotW / 2 - slot / 2)
          : plotX + (i - offset) * slot)) + slot / 2
      : plotX + (n > 1 ? ((i - offset) / (n - 1)) * plotW : plotW / 2);
  const categoryPitch = bandCentered || barEdgeAligned ? slot : n > 1 ? plotW / (n - 1) : plotW;
  // Scroll layout packs sampled slots. Interpolate unsampled annotations between their visible neighbors.
  const sampledRows = recordSample.rowIndexes;
  const annotationX = (index: number): number => {
    if (!(host.layout === 'scroll' && bandCentered) || barOrigins.has(index) || !sampledRows.length) return categoryLabelX(index);
    const after = sampledPosition(sampledRows, index);
    if (after <= 0) return categoryLabelX(sampledRows[0]!);
    if (after >= sampledRows.length) return categoryLabelX(sampledRows.at(-1)!);
    const lower = sampledRows[after - 1]!;
    const upper = sampledRows[after]!;
    const from = categoryLabelX(lower);
    return from + (categoryLabelX(upper) - from) * (index - lower) / (upper - lower);
  };
  const visibleLabelIndexes = plot.visibleLabelIndexes(
    n,
    // A fixed pitch spreads the category ticks over `n * slot`, not the whole plot width.
    fixedSlot === undefined || model.type !== 'bar' ? plotW : n * slot,
    recordSample.rowIndexes,
    categoryLabelX,
    offset,
  );
  // Call axisLabelText once per surviving category after max-labels thinning.
  const tickOverrides = new Map<number, string | null | undefined>();
  const renderedTickIndexes: number[] = [];
  for (const i of recordSample.rowIndexes) {
    if (visibleLabelIndexes && !visibleLabelIndexes.has(i)) continue;
    if (model.prepared?.kind === 'series') continue;
    const label = model.labels[i] ?? '';
    // Null suppresses a tick. Other non-string results keep the source label.
    const rawOverride = callerFormatterResult(host.axisLabelText, label, i);
    const override = rawOverride === null || typeof rawOverride === 'string' ? rawOverride : undefined;
    if (override === null) continue;
    tickOverrides.set(i, override);
    renderedTickIndexes.push(i);
  }
  const tickFullLabels = renderedTickIndexes.map((i) => {
    const override = tickOverrides.get(i);
    return typeof override === 'string' ? override : model.labels[i] ?? '';
  });
  // Release the category band when nothing would paint in it: hidden x axis, or every tick
  // suppressed with no title. Lines keep a stroke margin; bars reach the bottom edge.
  const edge = Math.max(6, tickSize * 0.6);
  const padBottom = showX && (host.xLabel || model.prepared?.kind === 'series' || !n || tickFullLabels.some(hasCategoryLabelText))
    ? tickOffset + edge + (host.xLabel ? titleSpace : 0)
    : model.type === 'bar' ? 0 : edge;
  const xAnnotationAxis = model.prepared?.kind === 'series' || n === 0 ? undefined : {
    min: offset, max: offset + n - 1,
    ...(bandCentered ? { band: slot / 2 } : {}),
    position: (value: number) => {
      const index = Math.floor(value);
      const start = annotationX(index);
      const end = annotationX(Math.ceil(value));
      return finiteRange(start + (end - start) * (value - index), plotX, plotX, plotX + plotW);
    },
  };
  const annotationsSource = awaitingFitMeasurement ? [] : model.resolvedAnnotations();
  // Give annotation labels separate rows above the marks and category strip.
  const annotationSize = titleSize;
  const labelRowHeight = Math.ceil(annotationSize * 1.25) + 4;
  const labelRowRoom = Math.max(0, h - padBottom - PAD_TOP) / 3;
  const labelPlan = planLiteChartAnnotationLabels(annotationsSource, {
    x: xAnnotationAxis, left: plotX, width: plotW, fontSize: annotationSize,
  }, Math.min(MAX_ANNOTATION_LABEL_ROWS, Math.floor(labelRowRoom / labelRowHeight)));
  const labelRowsHeight = labelPlan.rows * labelRowHeight;
  const stripHeight = bands.some(({ band }) => band.placement === 'strip')
    ? Math.min(tickSize * 2, Math.max(0, h - padBottom - PAD_TOP - labelRowsHeight) / 2) : 0;
  const plotY = PAD_TOP + labelRowsHeight + stripHeight;
  const plotH = Math.max(0, h - plotY - padBottom);
  plot.syncPlot = { y: plotY, height: plotH };
  const grid = plot.renderGrid(axisPlotX, plotY, axisPlotW, plotH, formattedTicks, lo, hi, gridAxes === 'y' || gridAxes === 'both');
  const xGrid = showXGrid && !awaitingFitMeasurement ? recordSample.rowIndexes.map(index => {
    const x = categoryLabelX(index);
    return x < plotX || x > plotX + plotW ? nothing
      : svg`<line part="grid-line" data-axis="x" x1=${x} x2=${x} y1=${plotY} y2=${plotY + plotH}></line>`;
  }) : nothing;
  const annotations = !awaitingFitMeasurement ? renderLiteChartAnnotations(annotationsSource, {
    left: plotX, top: plotY, width: plotW, height: plotH,
    fontSize: annotationSize, locale: model.view.locale(),
    labelRows: labelPlan.rows ? { top: PAD_TOP, height: labelRowHeight, plan: labelPlan } : undefined,
    x: xAnnotationAxis,
    y: {
      min: host.scale === 'logarithmic' ? model.logDomainFloor(lo, hi) : lo, max: hi,
      position: value => plotY + plotH - model.valueFraction(value, lo, hi) * plotH,
    },
  }) : nothing;
  const marks =
    awaitingFitMeasurement
      ? []
      : model.type === 'bar'
      ? renderBars(plot, plotX, plotY, plotH, plotW, slot, lo, hi, barOrigins, recordSample, selectedIndices)
      : renderLines(plot, plotX, plotY, plotW, plotH, lo, hi, recordSample, selectedIndices, categoryLabelX, categoryPitch);

  if (typeof host.syncGroup === 'string' && host.syncGroup.trim()) {
    for (const index of plot.syncCategoryPositions.keys()) {
      if (!renderedRows.has(index)) plot.syncCategoryPositions.delete(index);
    }
    for (const index of recordSample.rowIndexes) plot.syncCategoryPositions.set(index, categoryLabelX(index));
  } else plot.syncCategoryPositions.clear();
  // Estimate from stride, then measure surviving gaps after layout.
  const decimationStride = renderedTickIndexes.length ? n / renderedTickIndexes.length : 1;
  const categoryLabelPitch = decimationStride * categoryPitch;
  const categoryLabelWidth = Math.max(0, categoryLabelPitch - BAR_CORNER_RADIUS);
  const tickXs = renderedTickIndexes.map(categoryLabelX);
  const categoryLabels = awaitingFitMeasurement || !showX ? [] : renderedTickIndexes.map((i, position) => {
    const fullLabel = tickFullLabels[position]!;
    const x = tickXs[position]!;
    // In RTL, reverse SVG text anchors to keep edge labels inside the fixed category order.
    const rawGrowth = categoryLabelGrowth(i - offset, n);
    // Center band labels unless they would exceed the SVG edge.
    let growth = rawGrowth;
    if (bandCentered && rawGrowth !== 'middle') {
      const outerRoom = Math.max(0, (rawGrowth === 'right' ? x : w - x) - BAR_CORNER_RADIUS / 2);
      let neighborDistance = plotW;
      const step = rawGrowth === 'right' ? 1 : -1;
      for (let k = position + step; k >= 0 && k < tickXs.length; k += step) {
        if (hasCategoryLabelText(tickFullLabels[k])) {
          neighborDistance = Math.abs(tickXs[k]! - x);
          break;
        }
      }
      const halfNeeded = Math.min(
        (fullLabel.length * APPROX_LABEL_CHARACTER_WIDTH) / 2,
        Math.max(0, neighborDistance / 2 - BAR_CORNER_RADIUS / 2),
      );
      if (halfNeeded <= outerRoom) growth = 'middle';
    }
    const textAnchor = growth === 'middle'
      ? 'middle'
      : growth === 'right'
        ? (rtl ? 'end' : 'start')
        : (rtl ? 'start' : 'end');
    const labelExtent = sparseCategoryLabelExtent(
      tickFullLabels,
      tickXs,
      position,
      growth,
      categoryLabelPitch,
      categoryLabelWidth,
      BAR_CORNER_RADIUS,
      MAX_SCROLL_CONTENT_WIDTH,
    );
    const displayLabel = plot.displayCategoryLabel(fullLabel, labelExtent);
    return svg`<text
      part="axis-label"
      data-axis="x"
      x=${x}
      y=${plotY + plotH + tickOffset}
      text-anchor=${textAnchor}
      data-label-extent=${labelExtent}
      data-full-label=${fullLabel}
      aria-label=${displayLabel === fullLabel ? nothing : fullLabel}
    >${displayLabel}</text>`;
  });

  const categoryBounds = (start: number, end: number) => {
    const half = categoryPitch / 2;
    const a = categoryLabelX(start);
    const b = categoryLabelX(end);
    return [Math.max(plotX, Math.min(a, b) - half), Math.min(plotX + plotW, Math.max(a, b) + half)] as const;
  };
  const bandLayers = !bands.length || awaitingFitMeasurement ? nothing : renderCategoryBands(bands, categoryBounds,
    plot.descriptionId, plotX, plotW, plotY, plotH, stripHeight, tickSize, model.view.locale(),
    controls.sync.enabled ? (event, start, end) => plot.hoverBand(event, start, end) : undefined);
  const missingLayers = awaitingFitMeasurement ? nothing : [...recordSample.missing].map(index => {
    const [left, right] = categoryBounds(index, index);
    return plot.renderCategoryGap(index, left, right, plotY, plotH);
  });
  const zoomable = host.zoomable && !awaitingFitMeasurement && model.prepared?.kind !== 'series';
  plot.zoom.hitRows = zoomable ? recordSample.rowIndexes.map(index => [index, categoryLabelX(index)] as const) : [];
  plot.zoom.bounds = { x: plotX, y: plotY, width: plotW, height: plotH };
  const pending = zoomable ? plot.zoom.selection : null;
  const zoomSelection = pending ? (() => {
    const [left, right] = categoryBounds(Math.min(pending.anchor, pending.focus), Math.max(pending.anchor, pending.focus));
    return svg`<rect part="zoom-selection" aria-hidden="true" x=${left} y=${plotY}
      width=${Math.max(0, right - left)} height=${plotH}></rect>`;
  })() : nothing;
  return { width: w, content: svg`
        ${bandLayers}
        ${missingLayers}
        ${grid}
        ${xGrid}
        ${categoryLabels}
        ${!awaitingFitMeasurement && showX ? plot.renderCalendarTicks(plotX, plotW, plotY + plotH + tickOffset) : nothing}
        ${marks}
        ${annotations}
        ${zoomSelection}
        ${!awaitingFitMeasurement && showY && host.yLabel
          ? svg`<text
              part="axis-title"
              aria-label=${host.yLabel}
              data-title-extent=${plotH}
              x=${rtl ? w - 12 : 12}
              y=${plotY + plotH / 2}
              text-anchor="middle"
              transform="rotate(${rtl ? 90 : -90}, ${rtl ? w - 12 : 12}, ${plotY + plotH / 2})"
            >${host.yLabel}</text>`
          : nothing}
        ${!awaitingFitMeasurement && showX && host.xLabel
          ? svg`<text part="axis-title" aria-label=${host.xLabel} data-title-extent=${plotW} x=${plotX + plotW / 2} y=${plotY + plotH + padBottom - Math.max(2, titleSize * 0.35)} text-anchor="middle">${host.xLabel}</text>`
          : nothing}
  ` };
}
