import { isSvgElement } from '../../../internal/dom-guards.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { ChartSyncPresentation } from './chart-sync.js';
import type { LazyChartSyncController } from './chart-sync-lazy.js';
import type { resolveCategoryBands } from './lite-chart-category-bands.js';
import { nativeSvgTitle } from '../../../internal/svg-title.js';
import { svg, isServer, nothing, noChange } from 'lit';
import { Directive, directive, type ChildPart } from 'lit/directive.js';
import { styleMap } from '../../../internal/style-map.js';
import { nextId } from '../../../internal/a11y.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { formatFastPlainInteger } from '../../../internal/intl-number-fast.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import { callerFormatterText } from '../../../internal/caller-format.js';
import { finiteCount } from '../../../internal/numbers.js';
import { mapFeatureLoader } from '../../../internal/map-feature-loader-core.js';
import { renderForcedColorPattern } from './chart-forced-colors.js';
import { MAX_RENDERED_CHART_RECORDS } from './chart-table-sampling.js';
import { loadLiteChartStreamBuffer } from './lite-chart-inputs.js';
import { visibleCategoryLabelIndexes, type CategoryLabelSelectionBounds } from './lite-chart-axis-layout.js';
import { domainFraction } from './lite-chart-scale.js';
import { measureTickLabel } from './lite-chart-observer.js';
import type { LiteChartHost, LiteChartPlotMetrics } from './lite-chart-host.js';
import {
  BAR_CORNER_RADIUS,
  VALUE_AXIS_TICK_OFFSET,
  pointerSvgPosition,
  type FormattedValueAxisTick,
  type LineHitPoint,
  type LiteChartCategoryBandsModule,
  type LiteChartModel,
  type LiteChartPolarModule,
  MAX_SCROLL_CONTENT_WIDTH,
  type InteractiveMark,
} from './lite-chart-model.js';
export {
  BAR_CORNER_RADIUS,
  pointerSvgPosition,
  type FormattedValueAxisTick,
  type LineHitPoint,
  type LiteChartCategoryBandsModule,
  type LiteChartPolarModule,
};
import type { LiteChartZoom } from './lite-chart-zoom.js';
import type { LiteChartCanvasGeometry } from './lite-chart-canvas-fast.js';

export type LiteChartPreparedModule = typeof import('./lite-chart-prepared.js');
type LiteChartAnnotationsModule = typeof import('./lite-chart-annotations.js');

/** The code a chart type or feature fetches on first use. */
export const liteChartParts = {
  scatter: /* @__PURE__ */ mapFeatureLoader(() => import('./lite-chart-scatter.js')),
  annotations: /* @__PURE__ */ mapFeatureLoader(() => import('./lite-chart-annotations.js')),
  polar: /* @__PURE__ */ mapFeatureLoader(() => import('./lite-chart-polar.js')),
  categoryBands: /* @__PURE__ */ mapFeatureLoader(() => import('./lite-chart-category-bands.js')),
  zoom: /* @__PURE__ */ mapFeatureLoader(() => import('./lite-chart-zoom.js')),
  prepared: /* @__PURE__ */ mapFeatureLoader(() => import('./lite-chart-prepared.js')),
  // The ring buffer comes along: a canvas chart paints an appended point straight from it.
  canvas: /* @__PURE__ */ mapFeatureLoader(async () => {
    const [canvas] = await Promise.all([import('./lite-chart-canvas-fast.js'), loadLiteChartStreamBuffer()]);
    return canvas;
  }),
};
export type LiteChartPart = keyof typeof liteChartParts;

/** A server render cannot wait for an import, so a server fetches the parts that render markup with this module. */
if (isServer) {
  for (const part of ['scatter', 'annotations', 'polar', 'categoryBands', 'prepared'] as const) void liteChartParts[part]().catch(() => undefined);
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Updates an SVG `<title>` element's text in place on client renders instead of reparsing
 * `unsafeSVG` markup per frame, while keeping literal `<title>` markup during SSR and adopting
 * the server-rendered `<title>` on hydration.
 */
class SvgTitleDirective extends Directive {
  #el?: SVGTitleElement;
  #textNode?: Text;
  #text?: string;

  render(text: string): ReturnType<typeof nativeSvgTitle> {
    return nativeSvgTitle(text);
  }

  override update(part: ChildPart, [text]: [string]): SVGTitleElement | typeof noChange {
    if (!this.#el) {
      // Adopt a server-hydrated `<title>` if present between the part's markers.
      for (let node = part.startNode?.nextSibling ?? null; node && node !== part.endNode; node = node.nextSibling) {
        if (node.nodeType === 1 && (node as Element).localName === 'title') {
          this.#el = node as SVGTitleElement;
          this.#textNode = this.#el.firstChild?.nodeType === 3 ? this.#el.firstChild as Text : undefined;
          if (this.#textNode) this.#textNode.data = text;
          else this.#el.textContent = text;
          this.#text = text;
          return noChange;
        }
      }
      const doc = part.parentNode?.ownerDocument;
      if (!doc) return nativeSvgTitle(text) as unknown as SVGTitleElement;
      this.#el = doc.createElementNS(SVG_NS, 'title') as SVGTitleElement;
      this.#textNode = doc.createTextNode(text);
      this.#el.appendChild(this.#textNode);
      this.#text = text;
      return this.#el;
    }
    if (this.#text !== text) {
      if (this.#textNode && this.#textNode.parentNode === this.#el) this.#textNode.data = text;
      else this.#el.textContent = text;
      this.#text = text;
    }
    return this.#el.parentNode === part.parentNode ? noChange : this.#el;
  }
}

const svgTitle = directive(SvgTitleDirective);

export const APPROX_LABEL_CHARACTER_WIDTH = 7;
/** Breathing room included when automatic x-axis density estimates a label's required lane. */
const AUTO_CATEGORY_LABEL_INSET = 10;
const CATEGORY_LABEL_SELECTION_BOUNDS: CategoryLabelSelectionBounds = Object.freeze({
  characterWidth: APPROX_LABEL_CHARACTER_WIDTH,
  laneInset: AUTO_CATEGORY_LABEL_INSET,
  maxContentWidth: MAX_SCROLL_CONTENT_WIDTH,
  maxRenderedRecords: MAX_RENDERED_CHART_RECORDS,
});

const NO_LABELS: readonly string[] = [];

function formatTick(v: number, locale: string): string {
  // Remove step rounding noise without imposing fixed precision.
  if (Number.isFinite(v) && v !== 0 && Math.abs(v) < 5e-7) {
    // A tiny nonzero tick would round to "0" at six fraction digits; keep its significant digits.
    return formatChartValue(v, locale, undefined, 6);
  }
  const rounded = Number(v.toFixed(6));
  return formatFastPlainInteger(locale, rounded) ??
    getNumberFormat(locale, { maximumFractionDigits: 6 }).format(rounded);
}

/** SVG plot geometry and hit testing, shared with the keyboard and sync surfaces. */
export class LiteChartPlot {
  constructor(
    readonly host: LiteChartHost,
    readonly model: LiteChartModel,
    readonly controls: {
      zoom(): LiteChartZoom | undefined;
      preparedModule(): LiteChartPreparedModule | undefined;
      selectedMark(): number;
      activate(dataset: number, index: number): void;
      activateCategory(mark: InteractiveMark): void;
      focus(index: number): void;
      keyDown(event: KeyboardEvent, dataset: number, index: number, ordinal: number, category?: InteractiveMark): void;
      svg(): SVGSVGElement | undefined;
      readonly sync: LazyChartSyncController;
      groupGap(): number;
      minHeight(): number | undefined;
      maxBarWidth(): number | undefined;
      slotWidth(count: number): number | undefined;
      scrollWidth(max: number): number;
      plotMetrics(): LiteChartPlotMetrics;
      gutter(ticks: FormattedValueAxisTick[], width: number, size: number, font: string, valueAxisHidden?: boolean): number;
    },
  ) {}

  get zoom(): LiteChartZoom | undefined {
    return this.controls.zoom();
  }

  preparedModule(): LiteChartPreparedModule | undefined {
    return this.controls.preparedModule();
  }

  get annotationsModule(): LiteChartAnnotationsModule | undefined {
    return liteChartParts.annotations.loaded;
  }

  get polarModule(): LiteChartPolarModule | undefined {
    return liteChartParts.polar.loaded;
  }

  get categoryBandsModule(): LiteChartCategoryBandsModule | undefined {
    return liteChartParts.categoryBands.loaded;
  }

  readonly #pendingParts = new Map<LiteChartPart, Promise<void>>();
  readonly #failedParts = new Set<LiteChartPart>();
  readonly #unshownFailures = new Set<LiteChartPart>();

  plotBounds = { x: 0, y: 0, width: 0, height: 0 };

  setZoomGeometry(
    hitRows: readonly (readonly [index: number, x: number])[],
    bounds: { x: number; y: number; width: number; height: number },
  ): void {
    this.plotBounds = bounds;
    this.controls.zoom()?.setGeometry(hitRows, bounds);
  }

  /** Whether the last attempt to fetch `part` failed. */
  partFailed(part: LiteChartPart): boolean {
    return this.#failedParts.has(part) && !liteChartParts[part].loaded;
  }

  /** The loads in progress, or `undefined` when there is none. */
  get pendingParts(): Promise<unknown> | undefined {
    return this.#pendingParts.size ? Promise.all(this.#pendingParts.values()) : undefined;
  }

  /**
   * Fetches `part` unless it is there. A failed fetch is repeated by the next host update. `onFirstLoad`
   * replaces the host update after a load that never failed.
   */
  ensurePart(part: LiteChartPart, onFirstLoad?: () => void): void {
    // The update that shows a failure does not ask again, or an offline page would never settle.
    if (this.#unshownFailures.delete(part)) return;
    const load = liteChartParts[part];
    if (load.loaded || this.#pendingParts.has(part)) return;
    const settle = (failed: boolean): void => {
      this.#pendingParts.delete(part);
      const recovered = this.#failedParts.has(part);
      if (failed) this.#failedParts.add(part);
      else this.#failedParts.delete(part);
      if (!this.host.isConnected) return;
      // The coming update shows every failure, so it asks for none of the failed parts again: with two of
      // them, each failure would otherwise fetch the other for ever.
      if (failed) for (const each of this.#failedParts) this.#unshownFailures.add(each);
      if (!failed && !recovered && onFirstLoad) onFirstLoad();
      else this.host.requestUpdate();
    };
    this.#pendingParts.set(part, load().then(() => settle(false), () => settle(true)));
  }

  renderScatterPlot(
    measuredWidth: number,
    h: number,
    awaitingFitMeasurement: boolean,
    suppressMarks = false,
  ): { width: number; canvasGeometry: LiteChartCanvasGeometry | undefined; content: unknown } {
    if (!liteChartParts.scatter.loaded) {
      return { width: measuredWidth, canvasGeometry: undefined, content: nothing };
    }
    return liteChartParts.scatter.loaded.renderScatterPlot(this, measuredWidth, h, awaitingFitMeasurement, suppressMarks);
  }

  comparisonBounds?: { left: number; width: number; min: number; max: number };
  comparisonOutputId = nextId('lite-chart-time-readout');
  lineHitPoints: readonly LineHitPoint[] = [];
  renderedPrepared: unknown = undefined;
  renderedType: string = 'bar';
  renderedPolarSeries: unknown = undefined;

  renderCalendarTicks(plotX: number, plotW: number, width: number, y: number) {
    const unit = this.host.timeAxis;
    const preparedMod = this.controls.preparedModule();
    if (!preparedMod || this.model.type !== 'line' || this.model.prepared?.kind !== 'series' || (unit !== 'hour' && unit !== 'day' && unit !== 'month')) return nothing;
    const domains = this.model.prepared.series.flatMap(series => series.xDomain ? [series.xDomain] : []);
    if (!domains.length) return nothing;
    const min = Math.min(...domains.map(domain => domain.min));
    const max = Math.max(...domains.map(domain => domain.max));
    const limit = Math.max(1, Math.min(20, Math.floor(plotW / 85), typeof this.host.maxLabels === 'number' ? finiteCount(this.host.maxLabels, 1) : 20));
    const { tickSize, tickFont } = this.controls.plotMetrics();
    const zone = preparedMod.resolveChartTimeZone(this.host.timeZone);
    const rtl = this.model.view.direction() === 'rtl';
    const place = (count: number) => preparedMod.calendarTicks(min, max, unit, count, this.model.view.locale(), zone).map(({ value, label }) => {
      const fraction = min === max ? 0.5 : domainFraction(value, min, max);
      const half = measureTickLabel(label, tickFont, tickSize, this.host.ownerDocument) / 2 + 1;
      const x = plotX + (rtl ? 1 - fraction : fraction) * plotW;
      // Only a label that would leave the chart moves, and no further than its edge. One that is wider than
      // the chart keeps its start.
      const at = 2 * half > width ? (rtl ? width - half : half) : Math.max(half, Math.min(width - half, x));
      return { label, half, x, shift: at - x };
    });
    let ticks = place(limit);
    const overlaps = () => ticks.some((tick, index) => {
      const next = ticks[index + 1];
      return next && Math.abs(next.x + next.shift - tick.x - tick.shift) < tick.half + next.half + 2;
    });
    for (let count = Math.min(limit, ticks.length) - 1; count > 0 && overlaps(); count--) ticks = place(count);
    return ticks.map(({ label, x, shift }) => svg`<text part="axis-label" data-axis="x" x=${x} dx=${shift || nothing} y=${y} text-anchor="middle">${label}</text>`);
  }

  /** Instance-unique prefix for the forced-colors `<pattern>` ids this chart's marks reference. */
  forcedColorPatternId = nextId('lite-chart-pattern');
  descriptionId = nextId('lite-chart-description');

  bandRanges: ReturnType<typeof resolveCategoryBands> = [];
  syncPlot = { y: 0, height: 0 };
  syncCategoryPositions = new Map<number, number>();
  /** The categories on the canvas, which has no mark elements to find them by. */
  canvasCategories?: { readonly start: number; readonly end: number; readonly x: (index: number) => number };

  /** Built-in accessible names of points, cleared when the locale or the strings change. */
  readonly pointTitles = new Map<string, string>();

  markTitle(text: string) {
    return this.host.withoutTooltip || this.controls.sync.enabled ? nothing : svgTitle(text);
  }

  /**
   * One `<pattern>` per series or slice, painted only while forced colors are active. Each tile lays the
   * series' own (system) color down first, then strokes the encoding's texture in the surface
   * color, mirroring `createForcedColorPattern()`'s canvas tiles shape for shape.
   */
  renderForcedColorPatterns() {
    const { model } = this;
    // Filled bars and sectors use a texture. Line and scatter series use strokes or point fills.
    if (model.type === 'line' || model.type === 'scatter' || !model.forcedColors()) return nothing;
    const polar = model.polar;
    const indexes = polar ? model.interactiveMarks().map(mark => mark.index) : model.recordSample().seriesIndexes;
    return svg`<defs>
      ${indexes.map(index => {
        const series = model.datasets[polar ? 0 : index]!;
        return renderForcedColorPattern(
          `${this.forcedColorPatternId}-${index}`, index,
          polar ? model.sliceColor(index, series) : model.colorFor(index, series),
          'var(--lr-color-surface)',
        );
      })}
    </defs>`;
  }

  normalizedMarkIndex(marks = this.model.navigationMarks()): number {
    return marks.length ? Math.min(Math.max(this.controls.selectedMark(), 0), marks.length - 1) : -1;
  }

  /**
   * Round only the top corners. Cap the radius at half the width and the full height so tiny bars never
   * self-intersect.
   */
  roundedBarPath(x: number, y: number, w: number, h: number): string {
    const r = Math.max(0, Math.min(BAR_CORNER_RADIUS, w / 2, h));
    if (r <= 0) return `M${x},${y} h${w} v${h} h${-w} Z`;
    return `M${x},${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} H${x} Z`;
  }

  emitNearestLinePoint(
    event: MouseEvent,
    points: readonly LineHitPoint[],
    fallbackDatasetIndex: number,
    fallbackIndex: number,
  ): void {
    let selected = points.find(
      (point) => point.datasetIndex === fallbackDatasetIndex && point.index === fallbackIndex,
    );
    const currentTarget = event.currentTarget;
    const svgElement =
      this.controls.svg() ?? (isSvgElement(currentTarget) ? currentTarget.ownerSVGElement : null);
    const screenMatrix = svgElement?.getScreenCTM();

    // Programmatic clicks lack coordinates and activate the addressed mark.
    if (event.detail > 0 && svgElement && screenMatrix && points.length) {
      const renderedPoint = svgElement.createSVGPoint();
      const squaredDistance = (point: LineHitPoint): number => {
        renderedPoint.x = point.x;
        renderedPoint.y = point.y;
        const screenPoint = renderedPoint.matrixTransform(screenMatrix);
        const dx = event.clientX - screenPoint.x;
        const dy = event.clientY - screenPoint.y;
        return dx * dx + dy * dy;
      };
      let bestDistance = selected
        ? squaredDistance(selected)
        : Number.POSITIVE_INFINITY;
      for (const point of points) {
        const distance = squaredDistance(point);
        if (distance < bestDistance) {
          selected = point;
          bestDistance = distance;
        }
      }
    }

    this.controls.activate(
      selected?.datasetIndex ?? fallbackDatasetIndex,
      selected?.index ?? fallbackIndex,
    );
  }

  bandContext(index: number): string[] {
    const mod = liteChartParts.categoryBands.loaded;
    if (!mod) return [];
    return this.bandRanges.filter(range => range.start <= index && index <= range.end)
      .map(range => mod.categoryBandName(range.band));
  }

  withBandContext(text: string, index: number): string {
    return this.bandRanges.length ? [text, ...this.bandContext(index)].join(this.model.view.localize('chartSummarySeparator')) : text;
  }

  renderGap(datasetIndex: number, index: number, x: number, y: number, width: number, height: number) {
    const text = this.withBandContext(this.model.gapLabel(datasetIndex, index), index);
    return svg`<rect part="gap-mark" x=${x} y=${y} width=${width} height=${height}
      role="img" aria-label=${text} data-dataset-index=${datasetIndex} data-index=${index}>${this.markTitle(text)}</rect>`;
  }

  renderCategoryGap(index: number, left: number, right: number, y: number, height: number) {
    const text = this.withBandContext(this.model.categoryGapText(index), index);
    const markIndex = this.model.categoryInteraction ? this.model.categoryMarkIndexes().get(index)! : this.model.markIndexMap().get(`-1:${index}`)!;
    return svg`<rect part="category-gap" x=${left} y=${y} width=${Math.max(0, right - left)} height=${height}
      role="img" aria-label=${text} data-mark-index=${markIndex} data-index=${index}
      tabindex=${markIndex === this.normalizedMarkIndex() ? '0' : '-1'}>${this.markTitle(text)}</rect>`;
  }

  /** Delegated click handler on the host `<svg>` for all bar, line, scatter, slice, and category marks. */
  handleSvgMarkClick(event: MouseEvent): void {
    const raw = event.target;
    if (!raw || typeof (raw as Node).nodeType !== 'number' || (raw as Node).nodeType !== 1) return;
    const el = raw as Element;
    const hitTarget = el.closest('[data-mark-hit-target]');
    const markEl = hitTarget
      ? (hitTarget.getAttribute('data-mark-hit-target') === 'category'
          ? hitTarget.closest('[part="category-target"]')
          : (hitTarget.parentNode as Element | null)?.querySelector?.('[data-mark-index]') ?? null)
      : el.closest('[data-mark-index]');
    if (!markEl) return;
    const part = markEl.getAttribute('part');
    if (part === 'category-target') {
      if (this.renderedPrepared !== this.model.prepared || markEl.getRootNode() !== this.host.renderRoot) return;
      const markIndex = Number(markEl.getAttribute('data-mark-index'));
      const mark = this.model.navigationMarks()[markIndex];
      if (mark) this.controls.activateCategory(mark);
      return;
    }
    const di = Number(markEl.getAttribute('data-dataset-index'));
    const index = Number(markEl.getAttribute('data-index'));
    if (!Number.isInteger(di) || !Number.isInteger(index)) return;
    if (part === 'bar') {
      if (this.renderedPrepared === this.model.prepared) this.controls.activate(di, index);
    } else if (part === 'point') {
      if (this.renderedPrepared === this.model.prepared) {
        this.emitNearestLinePoint(event, this.lineHitPoints, di, index);
      }
    } else if (part === 'slice') {
      if (
        this.renderedType === this.model.type &&
        this.renderedPolarSeries === this.model.datasets[0] &&
        this.renderedPrepared === this.model.prepared
      ) {
        this.controls.activate(0, index);
      }
    }
  }

  /** Delegated focusin handler on the host `<svg>` for SVG mark focus announcements. */
  handleSvgMarkFocusIn(event: FocusEvent): void {
    const raw = event.target;
    if (!raw || typeof (raw as Node).nodeType !== 'number' || (raw as Node).nodeType !== 1) return;
    const attr = (raw as Element).getAttribute('data-mark-index');
    if (attr === null) return;
    const markIndex = Number(attr);
    if (Number.isInteger(markIndex)) this.controls.focus(markIndex);
  }

  /** Delegated keydown handler on the host `<svg>` for SVG mark keyboard navigation and activation. */
  handleSvgMarkKeyDown(event: KeyboardEvent): void {
    const raw = event.target;
    if (!raw || typeof (raw as Node).nodeType !== 'number' || (raw as Node).nodeType !== 1) return;
    const markEl = (raw as Element).closest('[data-mark-index]');
    if (!markEl) return;
    const markIndex = Number(markEl.getAttribute('data-mark-index'));
    const index = Number(markEl.getAttribute('data-index'));
    if (!Number.isInteger(markIndex) || !Number.isInteger(index)) return;
    const part = markEl.getAttribute('part');
    if (part === 'category-target') {
      if (this.renderedPrepared !== this.model.prepared || markEl.getRootNode() !== this.host.renderRoot) return;
      const mark = this.model.navigationMarks()[markIndex];
      if (mark) this.controls.keyDown(event, mark.datasetIndex, index, markIndex, mark);
      return;
    }
    if (part === 'category-gap') {
      this.controls.keyDown(event, -1, index, markIndex);
      return;
    }
    const diAttr = markEl.getAttribute('data-dataset-index');
    const di = diAttr === null ? -1 : Number(diAttr);
    if (part === 'slice') {
      this.controls.keyDown(event, 0, index, markIndex);
    } else if (this.renderedPrepared === this.model.prepared) {
      this.controls.keyDown(event, di, index, markIndex);
    }
  }

  /** Delegated pointermove handler on the host `<svg>` for synchronized category crosshairs. */
  handleSvgMarkPointerMove(event: PointerEvent): void {
    if (!this.controls.sync.enabled) return;
    const raw = event.target;
    if (!raw || typeof (raw as Node).nodeType !== 'number' || (raw as Node).nodeType !== 1) return;
    const target = (raw as Element).closest(
      '[part="gap-mark"], [part="category-gap"], [part="slice"], [part="category-target"], .mark-hit-group',
    );
    if (!target) return;
    const part = target.getAttribute('part');
    if (part === 'gap-mark') {
      const di = Number(target.getAttribute('data-dataset-index'));
      const idx = Number(target.getAttribute('data-index'));
      if (Number.isInteger(di) && Number.isInteger(idx)) {
        this.controls.sync.publish(this.model.datumLabel(di, idx), idx);
      }
      return;
    }
    if (part === 'category-gap') {
      const idx = Number(target.getAttribute('data-index'));
      if (Number.isInteger(idx)) this.controls.sync.publish(this.model.labelText(idx), idx);
      return;
    }
    const markEl = target.hasAttribute('data-mark-index')
      ? target
      : target.querySelector('[data-mark-index]');
    if (!markEl) return;
    const markIndex = Number(markEl.getAttribute('data-mark-index'));
    const mark = this.model.navigationMarks()[markIndex];
    if (mark) this.publishSyncMark(mark);
  }

  hoverBand(event: PointerEvent, start: number, end: number): void {
    if (!this.controls.sync.enabled) return;
    const matrix = this.controls.svg()?.getScreenCTM();
    if (!matrix?.a) return;
    const x = (event.clientX - matrix.e) / matrix.a;
    let distance = Infinity;
    let nearest: number | undefined;
    for (const [index, position] of this.syncCategoryPositions) {
      if (index < start || index > end) continue;
      const delta = Math.abs(position - x);
      if (delta < distance) { distance = delta; nearest = index; }
    }
    if (nearest !== undefined) this.controls.sync.publish(this.model.labelText(nearest), nearest);
  }

  /** Publishes the category of a canvas mark, or clears it. Returns false outside a sync group. */
  publishCanvasIndex(index: number | undefined): boolean {
    const { sync } = this.controls;
    if (!sync.enabled || !this.canvasCategories) return false;
    if (index === undefined) sync.clear();
    else sync.publish(this.model.labelText(index), index);
    return true;
  }

  publishSyncMark(mark: InteractiveMark): void {
    this.controls.sync.publish(mark.label, mark.index);
  }

  formatValueAxisTick(value: number): string {
    // Pass the axis so formatters shared with dual-axis charts can select units.
    return callerFormatterText(this.host.formatter, { value, surface: 'tick', axis: 'y' }) ??
      callerFormatterText(this.host.tickFormat, value) ?? formatTick(value, this.model.view.locale());
  }

  renderGrid(
    plotX: number,
    plotY: number,
    plotW: number,
    plotH: number,
    ticks: readonly FormattedValueAxisTick[],
    lo: number,
    hi: number,
    showGrid: boolean,
  ) {
    const rtl = this.model.view.direction() === 'rtl';
    return ticks.map(({ value, label }) => {
      const y = plotY + plotH - this.model.valueFraction(value, lo, hi) * plotH;
      return svg`
        ${showGrid ? svg`<line part="grid-line" data-axis="y" x1=${plotX} y1=${y} x2=${plotX + plotW} y2=${y}></line>` : nothing}
        <text
          part="axis-label"
          data-axis="y"
          x=${rtl ? plotX + plotW + VALUE_AXIS_TICK_OFFSET : plotX - VALUE_AXIS_TICK_OFFSET}
          y=${y}
          text-anchor="end"
          dominant-baseline="middle"
        >${label}</text>
      `;
    });
  }

  /** The widest rendered category label under the deterministic per-character estimate. */
  private widestEstimatedCategoryLabel(renderedIndexes: readonly number[]): number {
    let characters = 0;
    for (const index of renderedIndexes) {
      const label = this.model.rawLabel(index);
      if (typeof label === 'string') characters = Math.max(characters, label.length);
    }
    return characters * APPROX_LABEL_CHARACTER_WIDTH;
  }

  /**
   * Select from the bounded mark sample so an independent sample cannot erase requested ticks. Auto mode
   * compares anchored neighbors. Undefined retains all sampled labels.
   */
  visibleLabelIndexes(
    n: number,
    plotW: number,
    renderedIndexes: readonly number[],
    tickX?: (index: number) => number,
    offset = 0,
    autoFallback = false,
  ): Set<number> | undefined {
    const maxLabels = this.host.maxLabels ?? (autoFallback ? 'auto' : undefined);
    if (maxLabels == null) return undefined;
    let estimatedWidth: number | undefined;
    let positions: number[] | undefined;
    if (maxLabels === 'auto' && n > 1) {
      estimatedWidth = this.widestEstimatedCategoryLabel(renderedIndexes);
      if (tickX && estimatedWidth > 0) positions = renderedIndexes.map(tickX);
    }
    return visibleCategoryLabelIndexes(
      n,
      plotW,
      renderedIndexes,
      NO_LABELS, // `estimatedWidth` already covers them.
      maxLabels,
      positions,
      CATEGORY_LABEL_SELECTION_BOUNDS,
      estimatedWidth,
      offset,
    );
  }

  displayCategoryLabel(label: string, availableWidth: number): string {
    const maxCharacters = Math.max(
      1,
      Math.floor(availableWidth / APPROX_LABEL_CHARACTER_WIDTH),
    );
    if (label.length <= maxCharacters) return label;
    if (maxCharacters === 1) return '…';
    return `${label.slice(0, maxCharacters - 1)}…`;
  }

  syncPresentation(label: string, sourceIndex?: number): ChartSyncPresentation | undefined {
    const { host, model } = this;
    const svgEl = this.controls.svg();
    const canvas = this.canvasCategories;
    const marks: InteractiveMark[] = canvas ? [] : model.interactiveMarks();
    let index = sourceIndex ?? undefined;
    if (canvas && index === undefined) {
      const found = model.labels.indexOf(label, canvas.start);
      if (found >= 0 && found <= canvas.end) index = found;
    }
    if (index === undefined) {
      for (const mark of marks) {
        if (mark.label === label && (index === undefined || mark.index < index)) index = mark.index;
      }
    }
    if (!svgEl) return undefined;
    const gapMarks = svgEl.querySelectorAll<SVGRectElement>('[part="gap-mark"]');
    if (sourceIndex === undefined) {
      for (const gap of gapMarks) {
        const candidate = Number(gap.dataset['index']);
        if (model.labels[candidate] === label && (index === undefined || candidate < index)) index = candidate;
      }
    }
    if (sourceIndex === undefined && this.bandRanges.length) {
      for (const candidate of this.syncCategoryPositions.keys()) {
        if ((index === undefined || candidate < index) && model.labels[candidate] === label &&
          this.bandRanges.some(range => range.start <= candidate && candidate <= range.end)) index = candidate;
      }
    }
    if (index === undefined || model.labels[index] !== label) return undefined;
    if (canvas) {
      for (const datasetIndex of model.recordSample().seriesIndexes) {
        const value = model.boundOnly(datasetIndex) ? undefined : model.seriesValueAt(datasetIndex, index);
        if (typeof value === 'number' && Number.isFinite(value) && !(value === 0 && model.skipsZeroBars)) {
          marks.push({ datasetIndex, index, label, value });
        }
      }
    }
    const matched = marks.filter((mark): mark is InteractiveMark & { value: number } =>
      mark.index === index && mark.value !== null);
    const context = this.bandContext(index);
    const categoryGap = svgEl.querySelector<SVGRectElement>(`[part="category-gap"][data-index="${index}"]`);
    const gaps = Array.from(gapMarks).filter(gap => Number(gap.dataset['index']) === index);
    const target = categoryGap ?? gaps[0] ?? (matched.length && canvas ? svgEl : matched.length ? svgEl.querySelector<SVGGraphicsElement>(
      `[data-dataset-index="${matched[0]!.datasetIndex}"][data-index="${index}"]`,
    ) : context.length && this.syncCategoryPositions.has(index) ? svgEl : undefined);
    const container = host.renderRoot.querySelector<HTMLElement>('[part="base"]');
    if (!target || !container || !target.getClientRects().length) return undefined;
    const bounds = container.getBoundingClientRect();
    const matrix = svgEl.getScreenCTM();
    if (!matrix) return undefined;
    const presentation = {
      container,
      x: matrix.a * (this.syncCategoryPositions.get(index) ?? canvas?.x(index) ?? 0) + matrix.e - bounds.left + container.scrollLeft,
      top: matrix.d * this.syncPlot.y + matrix.f - bounds.top + container.scrollTop,
      height: Math.abs(matrix.d * this.syncPlot.height),
    };
    if (host.withoutTooltip) return presentation;
    const rows = matched.map((mark) => {
      const series = model.datasets[mark.datasetIndex]?.label ?? '';
      return model.resolvePointText(mark.label, mark.value, mark.datasetIndex, mark.index) ??
        model.view.localize('liteChartBarLabel', undefined, {
          series, label: mark.label, value: formatChartValue(mark.value, model.view.locale()),
        });
    });
    for (const gap of gaps) rows.push(model.gapLabel(Number(gap.dataset['datasetIndex']), index));
    if (categoryGap) rows.push(model.view.localize('noData'));
    rows.push(...context);
    return { ...presentation, tooltip: { title: label, rows } };
  }

  renderPolarPlot(width: number, height: number) {
    const polarMod = liteChartParts.polar.loaded;
    if (!polarMod) return nothing;
    const { model } = this;
    const cx = width / 2, cy = height / 2;
    const outer = Math.min(cx, cy) * 0.96;
    const inner = model.type === 'doughnut' ? outer * 0.58 : 0;
    const marks = model.interactiveMarks();
    this.syncCategoryPositions.clear();
    this.canvasCategories = undefined;
    this.bandRanges = [];
    this.syncPlot = { y: cy - outer, height: 2 * outer };
    if (!marks.length) {
      return svg`<text part="axis-label" x=${cx} y=${cy} text-anchor="middle"
        dominant-baseline="central">${model.view.localize(model.datasets.length > 1 ? 'chartRenderUnavailable' : 'noData')}</text>`;
    }
    const series = model.datasets[0]!;
    const bounds = model.sliceBoundaries(series);
    this.renderedPrepared = model.prepared;
    this.renderedType = model.type;
    this.renderedPolarSeries = series;
    const active = this.normalizedMarkIndex(marks);
    const selected = new Set(this.host.selectedIndices);
    const halfCaption = (inner || outer / 2) / Math.SQRT2;
    return svg`${marks.map((mark, ordinal) => {
      const { index, label, value } = mark;
      const sector = polarMod.polarSector(bounds[index]!, bounds[index + 1]!, cx, cy, outer, inner);
      if (this.host.syncGroup) this.syncCategoryPositions.set(index, sector.x);
      const color = model.sliceColor(index, series);
      const text = model.resolvePointText(label, value!, 0, index) ?? model.view.localize('liteChartBarLabel', undefined, {
        series: normalizeLabel(series.label) ?? model.view.localize('chartSeriesLabel'),
        label, value: formatChartValue(value!, model.view.locale()),
      });
      return svg`<path part="slice" d=${sector.d} fill=${model.forcedColors() ? `url(#${this.forcedColorPatternId}-${index})` : color} style=${styleMap({ color })} role="button" aria-label=${text} aria-pressed=${String(selected.has(index))} ?data-selected=${selected.has(index)} tabindex=${ordinal === active ? '0' : '-1'} data-dataset-index="0" data-index=${index} data-mark-index=${ordinal}>${this.markTitle(text)}</path>`;
    })}<foreignObject x=${cx - halfCaption} y=${cy - halfCaption} width=${halfCaption * 2} height=${halfCaption * 2}><div part="center"><slot name="center"></slot></div></foreignObject>`;
  }

}
