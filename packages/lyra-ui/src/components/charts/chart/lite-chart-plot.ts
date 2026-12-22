import { calendarTicks, resolveChartTimeZone } from './lite-chart-calendar-ticks.js';
import { polarSector } from './lite-chart-polar.js';
import { categoryBandName, resolveCategoryBands } from './lite-chart-category-bands.js';
import { isSvgElement } from '../../../internal/dom-guards.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { LazyChartSyncController } from './chart-sync-lazy.js';
import { nativeSvgTitle } from '../../../internal/svg-title.js';
import { svg, nothing, noChange } from 'lit';
import { Directive, directive, type ChildPart } from 'lit/directive.js';
import { styleMap } from '../../../internal/style-map.js';
import { nextId } from '../../../internal/a11y.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { callerFormatterText, formatChartValue } from '../../../internal/chart-number-format.js';
import { finiteCount } from '../../../internal/numbers.js';
import { renderForcedColorPattern } from './chart-forced-colors.js';
import { MAX_RENDERED_CHART_RECORDS } from './chart-table-sampling.js';
import { visibleCategoryLabelIndexes, widestEstimatedCategoryLabel, type CategoryLabelSelectionBounds } from './lite-chart-axis-layout.js';
import { domainFraction } from './lite-chart-scale.js';
import type { LiteChartHost, LiteChartPlotMetrics } from './lite-chart-host.js';
import { type LiteChartModel, MAX_SCROLL_CONTENT_WIDTH, type InteractiveMark } from './lite-chart-model.js';
import type { LiteChartZoom } from './lite-chart-zoom.js';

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

export const BAR_CORNER_RADIUS = 4; // px, used only when roundedBars is true
export const APPROX_LABEL_CHARACTER_WIDTH = 7;
/** Breathing room included when automatic x-axis density estimates a label's required lane. */
const AUTO_CATEGORY_LABEL_INSET = 10;
/** A value tick sits six pixels off the plot; the remaining inset absorbs font-width variance. */
export const VALUE_AXIS_TICK_OFFSET = 6;
const CATEGORY_LABEL_SELECTION_BOUNDS: CategoryLabelSelectionBounds = Object.freeze({
  characterWidth: APPROX_LABEL_CHARACTER_WIDTH,
  laneInset: AUTO_CATEGORY_LABEL_INSET,
  maxContentWidth: MAX_SCROLL_CONTENT_WIDTH,
  maxRenderedRecords: MAX_RENDERED_CHART_RECORDS,
});

export interface FormattedValueAxisTick {
  value: number;
  label: string;
}

export interface LineHitPoint {
  datasetIndex: number;
  index: number;
  x: number;
  y: number;
}

function formatTick(v: number, locale: string): string {
  // Remove step rounding noise without imposing fixed precision.
  if (Number.isFinite(v) && v !== 0 && Math.abs(v) < 5e-7) {
    // A tiny nonzero tick would round to "0" at six fraction digits; keep its significant digits.
    return formatChartValue(v, locale, undefined, 6);
  }
  return getNumberFormat(locale, { maximumFractionDigits: 6 }).format(Number(v.toFixed(6)));
}

/** SVG plot geometry and hit testing, shared with the keyboard and sync surfaces. */
export class LiteChartPlot {
  constructor(
    readonly host: LiteChartHost,
    readonly model: LiteChartModel,
    readonly zoom: LiteChartZoom,
    readonly controls: {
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

  comparisonBounds?: { left: number; width: number; min: number; max: number };
  comparisonOutputId = nextId('lite-chart-time-readout');

  renderCalendarTicks(plotX: number, plotW: number, y: number) {
    const unit = this.host.timeAxis;
    if (this.model.type !== 'line' || this.model.prepared?.kind !== 'series' || (unit !== 'hour' && unit !== 'day' && unit !== 'month')) return nothing;
    const domains = this.model.prepared.series.flatMap(series => series.xDomain ? [series.xDomain] : []);
    if (!domains.length) return nothing;
    const min = Math.min(...domains.map(domain => domain.min));
    const max = Math.max(...domains.map(domain => domain.max));
    const limit = Math.max(1, Math.min(20, Math.floor(plotW / 85), typeof this.host.maxLabels === 'number' ? finiteCount(this.host.maxLabels, 1) : 20));
    return calendarTicks(min, max, unit, limit, this.model.view.locale(), resolveChartTimeZone(this.host.timeZone)).map(({ value, label }) => {
      const fraction = min === max ? 0.5 : domainFraction(value, min, max);
      const x = plotX + (this.model.view.direction() === 'rtl' ? 1 - fraction : fraction) * plotW;
      const anchor = fraction < 0.1 ? 'start' : fraction > 0.9 ? 'end' : 'middle';
      return svg`<text part="axis-label" data-axis="x" x=${x} y=${y} text-anchor=${anchor}>${label}</text>`;
    });
  }

  /** Instance-unique prefix for the forced-colors `<pattern>` ids this chart's marks reference. */
  forcedColorPatternId = nextId('lite-chart-pattern');
  descriptionId = nextId('lite-chart-description');

  bandRanges: ReturnType<typeof resolveCategoryBands> = [];
  syncPlot = { y: 0, height: 0 };
  syncCategoryPositions = new Map<number, number>();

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
      isSvgElement(currentTarget) ? currentTarget.ownerSVGElement : null;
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
    return this.bandRanges.filter(range => range.start <= index && index <= range.end)
      .map(range => categoryBandName(range.band));
  }

  withBandContext(text: string, index: number): string {
    return this.bandRanges.length ? [text, ...this.bandContext(index)].join(this.model.view.localize('chartSummarySeparator')) : text;
  }

  renderGap(datasetIndex: number, index: number, x: number, y: number, width: number, height: number) {
    const text = this.withBandContext(this.model.gapLabel(datasetIndex, index), index);
    return svg`<rect part="gap-mark" x=${x} y=${y} width=${width} height=${height}
      role="img" aria-label=${text} data-dataset-index=${datasetIndex} data-index=${index}
      @pointermove=${() => this.controls.sync.publish(this.model.datumLabel(datasetIndex, index), index)}
      >${this.markTitle(text)}</rect>`;
  }

  renderCategoryGap(index: number, left: number, right: number, y: number, height: number) {
    const text = this.withBandContext(this.model.categoryGapText(index), index);
    const markIndex = this.model.categoryInteraction ? this.model.categoryMarkIndexes().get(index)! : this.model.markIndexMap().get(`-1:${index}`)!;
    return svg`<rect part="category-gap" x=${left} y=${y} width=${Math.max(0, right - left)} height=${height}
      role="img" aria-label=${text} data-mark-index=${markIndex} data-index=${index}
      tabindex=${markIndex === this.normalizedMarkIndex() ? '0' : '-1'}
      @pointermove=${() => this.controls.sync.publish(this.model.labelText(index), index)}
      @focus=${() => this.controls.focus(markIndex)}
      @keydown=${(event: KeyboardEvent) => this.controls.keyDown(event, -1, index, markIndex)}
      >${this.markTitle(text)}</rect>`;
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
    return widestEstimatedCategoryLabel(this.model.labels, renderedIndexes, APPROX_LABEL_CHARACTER_WIDTH);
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
  ): Set<number> | undefined {
    if (this.host.maxLabels == null) return undefined;
    let estimatedWidth: number | undefined;
    let positions: number[] | undefined;
    if (this.host.maxLabels === 'auto' && tickX && n > 1) {
      estimatedWidth = this.widestEstimatedCategoryLabel(renderedIndexes);
      if (estimatedWidth > 0) positions = renderedIndexes.map(tickX);
    }
    return visibleCategoryLabelIndexes(
      n,
      plotW,
      renderedIndexes,
      this.model.labels,
      this.host.maxLabels,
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

  renderPolarPlot(width: number, height: number) {
    const { model } = this;
    const cx = width / 2, cy = height / 2;
    const outer = Math.min(cx, cy) * 0.96;
    const inner = model.type === 'doughnut' ? outer * 0.58 : 0;
    const marks = model.interactiveMarks();
    this.syncCategoryPositions.clear();
    this.bandRanges = [];
    this.syncPlot = { y: cy - outer, height: 2 * outer };
    if (!marks.length) {
      return svg`<text part="axis-label" x=${cx} y=${cy} text-anchor="middle"
        dominant-baseline="central">${model.view.localize(model.datasets.length > 1 ? 'chartRenderUnavailable' : 'noData')}</text>`;
    }
    const series = model.datasets[0]!;
    const bounds = model.sliceBoundaries(series);
    const prepared = model.prepared;
    const type = model.type;
    const current = () => model.type === type && series === model.datasets[0] && prepared === model.prepared;
    const active = this.normalizedMarkIndex(marks);
    const selected = new Set(this.host.selectedIndices);
    const halfCaption = (inner || outer / 2) / Math.SQRT2;
    return svg`${marks.map((mark, ordinal) => {
      const { index, label, value } = mark;
      const sector = polarSector(bounds[index]!, bounds[index + 1]!, cx, cy, outer, inner);
      if (this.host.syncGroup) this.syncCategoryPositions.set(index, sector.x);
      const color = model.sliceColor(index, series);
      const text = model.resolvePointText(label, value!, 0, index) ?? model.view.localize('liteChartBarLabel', undefined, {
        series: normalizeLabel(series.label) ?? model.view.localize('chartSeriesLabel'),
        label, value: formatChartValue(value!, model.view.locale()),
      });
      return svg`<path part="slice" d=${sector.d}
        fill=${model.forcedColors() ? `url(#${this.forcedColorPatternId}-${index})` : color}
        style=${styleMap({ color })} role="button" aria-label=${text} aria-pressed=${String(selected.has(index))}
        ?data-selected=${selected.has(index)} tabindex=${ordinal === active ? '0' : '-1'}
        data-dataset-index="0" data-index=${index} data-mark-index=${ordinal}
        @click=${() => { if (current()) this.controls.activate(0, index); }}
        @pointermove=${() => this.publishSyncMark(mark)} @focus=${() => this.controls.focus(ordinal)}
        @keydown=${(event: KeyboardEvent) => { if (current()) this.controls.keyDown(event, 0, index, ordinal); }}
      >${this.markTitle(text)}</path>`;
    })}
    <foreignObject x=${cx - halfCaption} y=${cy - halfCaption} width=${halfCaption * 2} height=${halfCaption * 2}>
      <div part="center"><slot name="center"></slot></div>
    </foreignObject>`;
  }

}
