import { cacheBounded } from '../../../internal/bounded-cache.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { finiteRange } from '../../../internal/numbers.js';
import { forcedColorsActive } from './chart-forced-colors.js';
import { categoryBandLabelPrefix, categoryBandLabelX, hasCategoryLabelText } from './lite-chart-axis-layout.js';
import type { LiteChartHost, LiteChartPlotMetrics } from './lite-chart-host.js';
import { type LiteChartModel, MAX_SCROLL_CONTENT_WIDTH } from './lite-chart-model.js';
import { BAR_CORNER_RADIUS } from './lite-chart-model.js';

const DEFAULT_TICK_SIZE = 10;
const DEFAULT_TITLE_SIZE = 12;
const MAX_LABEL_CACHE_ENTRIES = 2_000;

/** Host style that `renderCartesianPlot()` sizes the plot with. */
const PLOT_STYLE = [
  '--lr-chart-tick-font-size', '--_lr-chart-tick-font-size', '--lr-font', '--lr-font-size-xs',
  '--lr-lite-chart-plot-padding-inline', '--lr-lite-chart-max-bar-width', 'font-family', 'font-size', 'direction',
];
/** Style that sets how wide a category label is. A resize observer already follows the other fitted labels. */
const LABEL_STYLE = ['font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'font-variant', 'font-kerning',
  'font-feature-settings', 'font-variation-settings', 'letter-spacing', 'word-spacing', 'text-transform'];

interface FitCacheEntry {
  readonly display: string;
  readonly width: number;
  readonly tooNarrow: boolean;
}

interface CanvasFontInfo {
  readonly context: CanvasRenderingContext2D;
  readonly font: string;
  readonly ellipsisWidth: number;
}

/** The widest an SVG label can be when canvas measures it as `estimated`. */
function widthCeiling(estimated: number): number {
  return estimated * 1.15 + 2;
}

function hasOwnTextLength(label: SVGTextElement): boolean {
  return Object.prototype.hasOwnProperty.call(label, 'getComputedTextLength');
}

const labelMeasureContexts = new WeakMap<Document, CanvasRenderingContext2D>();

function labelMeasureContext(ownerDocument: Document | undefined): CanvasRenderingContext2D | undefined {
  if (!ownerDocument) return undefined;
  const cached = labelMeasureContexts.get(ownerDocument);
  if (cached) return cached;
  try {
    const context = ownerDocument.createElement('canvas').getContext('2d');
    if (!context) return undefined;
    labelMeasureContexts.set(ownerDocument, context);
    return context;
  } catch {
    return undefined;
  }
}

function isSimpleSpacing(value: string): boolean {
  return value === '' || value === 'normal' || value === '0px' || value === '0';
}

function resolveCanvasFontInfo(
  tick: SVGTextElement,
  ownerDocument: Document | undefined,
  view: Window & typeof globalThis,
): CanvasFontInfo | null {
  const context = labelMeasureContext(ownerDocument);
  if (!context) return null;
  const style = view.getComputedStyle(tick);
  if (
    !isSimpleSpacing(style.letterSpacing) ||
    !isSimpleSpacing(style.wordSpacing) ||
    (style.textTransform && style.textTransform !== 'none') ||
    (style.fontFeatureSettings && style.fontFeatureSettings !== 'normal') ||
    (style.fontVariationSettings && style.fontVariationSettings !== 'normal') ||
    (style.fontVariant && style.fontVariant !== 'normal')
  ) {
    return null;
  }
  const font = `${style.fontStyle || 'normal'} ${style.fontWeight || '400'} ${style.fontSize || '10px'} ${style.fontFamily || 'sans-serif'}`;
  context.font = font;
  const ellipsisWidth = context.measureText('…').width;
  return Number.isFinite(ellipsisWidth) && ellipsisWidth > 0 ? { context, font, ellipsisWidth } : null;
}

function setAttrIfChanged(el: Element, name: string, value: string | null): void {
  if (value === null) {
    if (el.hasAttribute(name)) el.removeAttribute(name);
  } else if (el.getAttribute(name) !== value) {
    el.setAttribute(name, value);
  }
}

function firstTextNode(el: Node): Text | undefined {
  for (let node = el.firstChild; node; node = node.nextSibling) {
    if (node.nodeType === 3) return node as Text;
  }
  return undefined;
}

/** Measure and fit labels after layout, retaining title, style and label measurements across data-only updates. */
export class LiteChartLabelFit {
  constructor(
    private readonly host: LiteChartHost,
    private readonly view: Pick<LiteChartModel['view'], 'locale' | 'direction'>,
    private readonly svg: () => SVGSVGElement | undefined,
  ) {}

  get #svgEl(): SVGSVGElement | undefined { return this.svg(); }
  #axisTitleFits = new WeakMap<SVGTextElement, {
    source: string; extent: number; display: string; width: number; generation: number;
  }>();

  #fittedStyle?: string;
  #styleDirty = true;
  #lastForcedColors?: boolean;
  #measuredWithLayout = false;
  #measuredWithLabel = false;
  #hasLayout?: boolean;
  #styleGeneration = 0;
  #plotMetrics?: LiteChartPlotMetrics;
  #fitCache = new Map<string, FitCacheEntry>();
  #textWidthCache = new Map<string, number>();
  #ellipsisWidth?: number;
  #canvasFont?: CanvasFontInfo | null;
  #deferredFit = false;

  /** Clears cached computed styles and label measurements so the next update re-reads them. */
  invalidateStyle(): void {
    this.#styleDirty = true;
    this.#plotMetrics = undefined;
    this.#hasLayout = undefined;
    this.#deferredFit = false;
    this.#styleGeneration += 1;
    this.#fitCache.clear();
    this.#textWidthCache.clear();
    this.#ellipsisWidth = undefined;
    this.#canvasFont = undefined;
  }

  /** Consumes whether a label fit pass was skipped while the SVG lacked a layout box. */
  consumeDeferredFit(): boolean {
    const deferred = this.#deferredFit;
    this.#deferredFit = false;
    return deferred;
  }

  /** Marks whether the SVG has a measured positive layout box from ResizeObserver. */
  setObservedLayout(hasBox: boolean): void {
    if (hasBox) {
      this.#hasLayout = true;
      if (!this.#measuredWithLayout) this.#styleDirty = true;
    } else {
      this.#hasLayout = false;
    }
  }

  /** Resolves and caches plot typography and spacing tokens for the current style generation. */
  plotMetrics(): LiteChartPlotMetrics {
    if (this.#plotMetrics) return this.#plotMetrics;
    const { host } = this;
    const computed = host.ownerDocument?.defaultView?.getComputedStyle(host);
    const resolvedTickSize = resolveCssTokenLength(
      computed?.getPropertyValue('--lr-chart-tick-font-size').trim() ||
        computed?.getPropertyValue('--_lr-chart-tick-font-size'),
      { host },
    );
    const tickSize = resolvedTickSize !== undefined && resolvedTickSize > 0 ? resolvedTickSize : DEFAULT_TICK_SIZE;
    const tickFont = `${tickSize}px ${computed?.getPropertyValue('--lr-font').trim() || computed?.fontFamily || 'sans-serif'}`;
    const resolvedTitleSize = resolveCssTokenLength(computed?.getPropertyValue('--lr-font-size-xs'), { host });
    const titleSize = resolvedTitleSize !== undefined && resolvedTitleSize > 0 ? resolvedTitleSize : DEFAULT_TITLE_SIZE;
    const resolvedPlotPadInline = resolveCssTokenLength(
      computed?.getPropertyValue('--lr-lite-chart-plot-padding-inline').trim(),
      { host },
    );
    const plotPadInline = resolvedPlotPadInline !== undefined && resolvedPlotPadInline > 0
      ? finiteRange(resolvedPlotPadInline, 0, 0, MAX_SCROLL_CONTENT_WIDTH)
      : 0;
    const resolvedMaxBarWidth = resolveCssTokenLength(
      computed?.getPropertyValue('--lr-lite-chart-max-bar-width').trim(),
      { host },
    );
    const maxBarWidth = resolvedMaxBarWidth !== undefined && resolvedMaxBarWidth > 0
      ? finiteRange(resolvedMaxBarWidth, 0, 0, MAX_SCROLL_CONTENT_WIDTH)
      : undefined;
    const metrics: LiteChartPlotMetrics = { tickSize, tickFont, titleSize, plotPadInline, maxBarWidth };
    if (computed) this.#plotMetrics = metrics;
    return metrics;
  }

  /** Records the style the rendered plot and its fitted labels were measured with. */
  rememberStyle(forcedColors: boolean): void {
    this.#fittedStyle = this.#measuredStyle(forcedColors, false);
    this.#lastForcedColors = forcedColors;
    this.#styleDirty = false;
  }

  /** Skips style re-measurement on data-only updates while keeping initial and theme-triggered snapshots fresh. */
  syncStyleIfNeeded(forcedColors: boolean): void {
    const needsLabelSnapshot = !this.#measuredWithLabel && Boolean(this.#svgEl?.querySelector('[part="axis-label"][data-full-label]'));
    if (this.#fittedStyle === undefined || this.#styleDirty || this.#lastForcedColors !== forcedColors || needsLabelSnapshot) {
      this.rememberStyle(forcedColors);
    }
  }

  /** Whether a theme change altered anything the chart reads in script. Colors never do: the SVG
   *  takes them from custom properties, so the browser repaints them without an update. */
  styleChanged(): boolean {
    const forced = forcedColorsActive(this.host.ownerDocument?.defaultView);
    const next = this.#measuredStyle(forced);
    if (next === this.#fittedStyle) return false;
    this.invalidateStyle();
    return true;
  }

  #measuredStyle(forcedColors: boolean, readLiveRects = true): string {
    const { host } = this;
    const view = host.ownerDocument?.defaultView;
    if (!view) return '';
    const read = (element: Element | null | undefined, names: readonly string[]): string[] => {
      const style = element ? view.getComputedStyle(element) : undefined;
      return style ? names.map(name => style.getPropertyValue(name)) : [];
    };
    // Labels are not fitted while the chart is hidden, so showing it has to count as a change.
    const hasRects = readLiveRects ? Boolean(this.#svgEl?.getClientRects().length) : this.#ensureHasLayout();
    this.#measuredWithLayout = hasRects;
    this.#hasLayout = hasRects;
    const label = hasRects ? this.#svgEl!.querySelector('[part="axis-label"][data-full-label]') : null;
    this.#measuredWithLabel = Boolean(label);
    return JSON.stringify([forcedColors, read(host, PLOT_STYLE),
      read(host.ownerDocument.documentElement, ['font-size']), read(label, LABEL_STYLE)]);
  }

  #ensureHasLayout(): boolean {
    if (this.#hasLayout === true) return true;
    const hasRects = Boolean(this.#svgEl?.getClientRects().length);
    this.#hasLayout = hasRects;
    return hasRects;
  }

  #measureCanvas(info: CanvasFontInfo, text: string): number {
    info.context.font = info.font;
    return info.context.measureText(text).width;
  }

  #canvasFontFor(tick: SVGTextElement): CanvasFontInfo | null {
    const view = this.host.ownerDocument?.defaultView as (Window & typeof globalThis) | null | undefined;
    if (this.#canvasFont === undefined && view) this.#canvasFont = resolveCanvasFontInfo(tick, this.host.ownerDocument, view);
    return this.#canvasFont ?? null;
  }

  /** Whether the inner neighbor of a boundary label gets the same extent for every width the label can
   *  have. Only then is a canvas estimate enough, which leaves the layout of the plot alone. */
  #boundaryWidthMatters(tick: SVGTextElement, gap: number, neighborHalfGap: number): boolean {
    const font = hasOwnTextLength(tick) ? null : this.#canvasFontFor(tick);
    return !font || !(gap - widthCeiling(this.#measureCanvas(font, tick.getAttribute('data-full-label')!)) >= neighborHalfGap);
  }

  /** Fit using the rendered font after hydration, preserving Lit's text part anchors. */
  fitAxisTitles(): void {
    if (!this.host.xLabel && !this.host.yLabel) return;
    if (!this.host.ownerDocument?.defaultView || !this.host.isConnected || !this.#svgEl) return;
    const titles = this.#svgEl.querySelectorAll<SVGTextElement>('[part="axis-title"]');
    if (!titles.length) return;
    if (!this.#ensureHasLayout()) {
      this.#deferredFit = true;
      this.#styleDirty = true;
      return;
    }
    for (const title of titles) {
      const text = Array.from(title.childNodes).find((node) => node.nodeType === 3) as Text | undefined;
      if (!text) continue;
      // Both axis titles render their full text as aria-label.
      const source = title.getAttribute('aria-label')!;
      const extent = finiteRange(Number(title.getAttribute('data-title-extent')), 0, 0, MAX_SCROLL_CONTENT_WIDTH);
      const previous = this.#axisTitleFits.get(title);
      const patched = hasOwnTextLength(title);
      if (
        !patched &&
        previous?.source === source && previous.extent === extent &&
        previous.display === text.data && previous.generation === this.#styleGeneration
      ) continue;
      if (
        previous?.source === source && previous.extent === extent &&
        previous.display === text.data && previous.width === title.getComputedTextLength()
      ) continue;
      title.style.removeProperty('opacity');
      text.data = source;
      if (title.getComputedTextLength() > extent) {
        text.data = '…';
        // Keep measurable geometry when no glyph fits so inherited font changes can restore it.
        if (title.getComputedTextLength() > extent) title.style.opacity = '0';
        else {
          // Binary search bounds layout reads logarithmically even for a very long caller title.
          let lower = 0;
          let upper = source.length;
          while (lower < upper) {
            const middle = Math.ceil((lower + upper) / 2);
            text.data = `${source.slice(0, middle)}…`;
            if (title.getComputedTextLength() <= extent) lower = middle;
            else upper = middle - 1;
          }
          // Do not leave the first half of a surrogate pair immediately before the ellipsis.
          const last = source.charCodeAt(lower - 1);
          if (last >= 0xd800 && last <= 0xdbff) lower -= 1;
          text.data = `${source.slice(0, lower)}…`;
        }
      }
      this.#axisTitleFits.set(title, {
        source, extent, display: text.data, width: title.getComputedTextLength(), generation: this.#styleGeneration,
      });
    }
  }

  #applyFittedTick(
    tick: SVGTextElement,
    text: Text | undefined,
    source: string,
    display: string,
    tooNarrow: boolean,
    bandLabels: boolean,
  ): void {
    if (!text) return;
    if (bandLabels) {
      if (text.data !== display) text.data = display;
      setAttrIfChanged(tick, 'visibility', tooNarrow ? 'hidden' : null);
      return;
    }
    const finalText = tooNarrow ? '' : display;
    if (text.data !== finalText) text.data = finalText;
    // Empty SVG text needs a nameable role to expose its full category name.
    setAttrIfChanged(tick, 'role', finalText === '' && source.length > 0 ? 'img' : null);
    setAttrIfChanged(tick, 'aria-label', finalText === source ? null : source);
  }

  // Batch candidate writes before reads to avoid repeated layout.
  #fitBatch(
    items: { tick: SVGTextElement; extent: number }[],
    bandLabels = false,
    needExactWidth = false,
  ): number[] {
    if (items.length === 0) return [];
    const useCache = !items.some(({ tick }) => hasOwnTextLength(tick));
    const canvasFont = useCache && !bandLabels ? this.#canvasFontFor(items[0]!.tick) : null;

    const widths = new Array<number>(items.length).fill(0);
    interface PendingItem {
      readonly resultIndex: number;
      readonly tick: SVGTextElement;
      readonly text: Text | undefined;
      readonly source: string;
      readonly bounded: number;
      readonly cacheKey: string;
      lower: number;
      upper: number;
      middle: number;
      overflow: boolean;
    }
    const pending: PendingItem[] = [];

    for (let index = 0; index < items.length; index++) {
      const { tick, extent } = items[index]!;
      const text = firstTextNode(tick);
      const source = tick.getAttribute('data-full-label')!;
      const bounded = finiteRange(extent, 0, 0, MAX_SCROLL_CONTENT_WIDTH);
      if (!bandLabels) setAttrIfChanged(tick, 'data-label-extent', String(bounded));

      const cacheKey = useCache ? `${bandLabels ? 2 : needExactWidth ? 1 : 0}\u0000${source}\u0000${bounded.toFixed(2)}` : '';
      if (useCache) {
        // Fast path 1: zero or below-ellipsis room can never paint a glyph.
        if (
          bounded <= 0 ||
          (this.#ellipsisWidth !== undefined && bounded < this.#ellipsisWidth) ||
          (!needExactWidth && canvasFont !== null && bounded < canvasFont.ellipsisWidth * 0.85)
        ) {
          this.#applyFittedTick(tick, text, source, bandLabels ? '…' : '', true, bandLabels);
          widths[index] = 0;
          continue;
        }

        // Fast path 2: exact fit cache hit for this (mode, label, bounded-extent).
        const cachedFit = this.#fitCache.get(cacheKey);
        if (cachedFit) {
          this.#applyFittedTick(tick, text, source, cachedFit.display, cachedFit.tooNarrow, bandLabels);
          widths[index] = cachedFit.width;
          continue;
        }

        // Fast path 3: cached full SVG width fits within the extent.
        const cachedFull = !bandLabels ? this.#textWidthCache.get(source) : undefined;
        if (cachedFull !== undefined && cachedFull <= bounded) {
          this.#applyFittedTick(tick, text, source, source, false, bandLabels);
          widths[index] = cachedFull;
          cacheBounded(this.#fitCache, cacheKey, { display: source, width: cachedFull, tooNarrow: false }, MAX_LABEL_CACHE_ENTRIES);
          continue;
        }

        // Fast path 4: Canvas 2D proves an interior label fits with comfortable margin.
        if (!needExactWidth && canvasFont !== null) {
          const estimated = this.#measureCanvas(canvasFont, source);
          if (widthCeiling(estimated) <= bounded) {
            this.#applyFittedTick(tick, text, source, source, false, bandLabels);
            widths[index] = estimated;
            cacheBounded(this.#fitCache, cacheKey, { display: source, width: estimated, tooNarrow: false }, MAX_LABEL_CACHE_ENTRIES);
            continue;
          }
        }
      }

      if (text && text.data !== source) text.data = source;
      pending.push({
        resultIndex: index,
        tick,
        text,
        source,
        bounded,
        cacheKey,
        lower: 0,
        upper: source.length,
        middle: 0,
        overflow: false,
      });
    }

    if (pending.length === 0) return widths;

    const fullWidths = pending.map(item => item.tick.getComputedTextLength());
    if (
      useCache &&
      fullWidths.every((width, index) => width === 0 && pending[index]!.source.trim() !== '') &&
      !this.#svgEl?.getClientRects().length
    ) {
      this.#hasLayout = false;
      this.#deferredFit = true;
      this.#styleDirty = true;
      return widths;
    }
    pending.forEach((item, index) => {
      const fullWidth = fullWidths[index]!;
      if (useCache && !bandLabels) cacheBounded(this.#textWidthCache, item.source, fullWidth, MAX_LABEL_CACHE_ENTRIES);
      item.overflow = !!item.text && fullWidth > item.bounded;
      if (!item.overflow) {
        widths[item.resultIndex] = fullWidth;
        this.#applyFittedTick(item.tick, item.text, item.source, item.source, false, bandLabels);
        if (useCache) cacheBounded(this.#fitCache, item.cacheKey, { display: item.source, width: fullWidth, tooNarrow: false }, MAX_LABEL_CACHE_ENTRIES);
      }
    });

    const overflowing = pending.filter(item => item.overflow);
    if (overflowing.length === 0) return widths;

    let searching = overflowing.filter(item => item.source.length > 1);
    while (searching.length) {
      for (const item of searching) {
        item.middle = Math.ceil((item.lower + item.upper) / 2);
        item.text!.data = `${item.source.slice(0, item.middle)}…`;
      }
      const measured = searching.map(item => item.tick.getComputedTextLength());
      searching.forEach((item, index) => {
        if (measured[index]! <= item.bounded) item.lower = item.middle;
        else item.upper = item.middle - 1;
      });
      searching = searching.filter(item => item.lower < item.upper);
    }

    for (const item of overflowing) {
      const text = item.text!;
      const last = item.source.charCodeAt(item.lower - 1);
      if (last >= 0xd800 && last <= 0xdbff) item.lower--;
      const prefix = bandLabels
        ? categoryBandLabelPrefix(item.source, item.lower, this.view.locale())
        : item.source.slice(0, item.lower);
      const nextDisplay = item.source.length ? `${prefix}…` : '';
      if (text.data !== nextDisplay) text.data = nextDisplay;
    }

    const finalWidths = overflowing.map(item => item.tick.getComputedTextLength());
    overflowing.forEach((item, index) => {
      const text = item.text!;
      const measured = finalWidths[index]!;
      if (useCache && !bandLabels && text.data === '…') this.#ellipsisWidth = measured;
      const tooNarrow = measured > item.bounded;
      const display = text.data;
      this.#applyFittedTick(item.tick, text, item.source, display, tooNarrow, bandLabels);
      const finalWidth = tooNarrow && !bandLabels ? 0 : measured;
      widths[item.resultIndex] = finalWidth;
      if (useCache) {
        cacheBounded(this.#fitCache, item.cacheKey, { display: tooNarrow && !bandLabels ? '' : display, width: finalWidth, tooNarrow }, MAX_LABEL_CACHE_ENTRIES);
      }
    });

    return widths;
  }

  /**
   * Fit boundary labels first against their real neighbor gaps. A centered interior label can use at
   * most the smaller adjacent gap, reduced by the actual width painted at either boundary. Two boundary
   * labels with no interior neighbor split their gap evenly.
   */
  fitCategoryLabels(): void {
    if (!this.host.ownerDocument?.defaultView || !this.host.isConnected || !this.#svgEl) return;
    // Empty labels leave their slot available to neighboring ticks, just like null.
    const rawTicks = this.#svgEl.querySelectorAll<SVGTextElement>('[part="axis-label"][data-full-label]');
    if (rawTicks.length === 0) return;
    if (!this.#ensureHasLayout()) {
      this.#deferredFit = true;
      this.#styleDirty = true;
      return;
    }
    const ticks: SVGTextElement[] = [];
    for (const tick of rawTicks) {
      const hasText = hasCategoryLabelText(tick.getAttribute('data-full-label'));
      if (!hasText) {
        setAttrIfChanged(tick, 'role', null);
        setAttrIfChanged(tick, 'aria-label', null);
      } else {
        ticks.push(tick);
      }
    }
    const count = ticks.length;
    if (count === 0) return;
    ticks.sort((a, b) => Number(a.getAttribute('x')) - Number(b.getAttribute('x')));
    const MARGIN = BAR_CORNER_RADIUS;
    const positionOf = (tick: SVGTextElement): number => Number(tick.getAttribute('x')) || 0;
    // Every category tick renders an explicit text-anchor.
    const anchorOf = (tick: SVGTextElement): string => tick.getAttribute('text-anchor')!;
    const rtl = this.view.direction() === 'rtl';

    const first = ticks[0]!;
    const last = ticks[count - 1]!;
    const firstIsBoundary = count > 1 && anchorOf(first) !== 'middle';
    const lastIsBoundary = count > 1 && anchorOf(last) !== 'middle';
    let firstRightEdge = positionOf(first);
    let lastLeftEdge = positionOf(last);

    const boundaries: { tick: SVGTextElement; extent: number; side: 'first' | 'last' }[] = [];
    if (firstIsBoundary && lastIsBoundary && count === 2) {
      const half = Math.max(0, (positionOf(last) - positionOf(first)) / 2 - MARGIN);
      boundaries.push({ tick: first, extent: half, side: 'first' }, { tick: last, extent: half, side: 'last' });
    } else {
      if (firstIsBoundary) {
        boundaries.push({ tick: first, extent: positionOf(ticks[1]!) - positionOf(first) - MARGIN, side: 'first' });
      }
      if (lastIsBoundary) {
        boundaries.push({ tick: last, extent: positionOf(last) - positionOf(ticks[count - 2]!) - MARGIN, side: 'last' });
      }
    }
    if (boundaries.length) {
      const half = (a: number, b: number) => Math.abs(positionOf(ticks[a]!) - positionOf(ticks[b]!)) / 2;
      // Two labels have no neighbor, and the middle one of three lies between both boundaries.
      const exact = boundaries.filter(({ tick, extent, side }) => count === 3 || (count > 3 &&
        this.#boundaryWidthMatters(tick, extent + MARGIN, side === 'first' ? half(1, 2) : half(count - 2, count - 3))));
      const estimated = boundaries.filter(boundary => !exact.includes(boundary));
      const widths = [...this.#fitBatch(exact, false, true), ...this.#fitBatch(estimated)];
      [...exact, ...estimated].forEach((boundary, index) => {
        const width = widths[index]!;
        const x = positionOf(boundary.tick);
        const edge = anchorOf(boundary.tick) === (rtl ? 'end' : 'start') ? x + width : x - width;
        if (boundary.side === 'first') firstRightEdge = edge;
        else lastLeftEdge = edge;
      });
    }

    const svgWidth = this.#svgEl.viewBox.baseVal.width || this.#svgEl.getBoundingClientRect().width || MAX_SCROLL_CONTENT_WIDTH;
    const interiors: { tick: SVGTextElement; extent: number }[] = [];
    for (let index = 0; index < count; index++) {
      if ((index === 0 && firstIsBoundary) || (index === count - 1 && lastIsBoundary)) continue;
      const tick = ticks[index]!;
      const x = positionOf(tick);
      const leftAvailable = index === 0
        ? (x > 0 ? x : MAX_SCROLL_CONTENT_WIDTH)
        : index === 1 && firstIsBoundary
          ? x - firstRightEdge
          : (x - positionOf(ticks[index - 1]!)) / 2;
      const rightAvailable = index === count - 1
        ? (svgWidth > x ? svgWidth - x : MAX_SCROLL_CONTENT_WIDTH)
        : index === count - 2 && lastIsBoundary
          ? lastLeftEdge - x
          : (positionOf(ticks[index + 1]!) - x) / 2;
      const extent = 2 * Math.min(leftAvailable, rightAvailable) - MARGIN;
      interiors.push({ tick, extent });
    }
    this.#fitBatch(interiors, false, false);
  }

  fitPlotLabels(): void {
    if (!this.host.categoryBands.length && !this.host.annotations.length) return;
    if (!this.host.isConnected || !this.#svgEl) return;
    const elements = this.#svgEl.querySelectorAll<SVGTextElement>('text[data-label-center]');
    if (!elements.length) return;
    if (!this.#ensureHasLayout()) {
      this.#deferredFit = true;
      this.#styleDirty = true;
      return;
    }
    const labels = [...elements].map(tick => {
      const left = Number(tick.getAttribute('data-label-left'));
      const right = Number(tick.getAttribute('data-label-right'));
      return { tick, left, right, extent: right - left };
    });
    const widths = this.#fitBatch(labels, true, true);
    labels.forEach(({ tick, left, right }, index) => {
      const center = Number(tick.getAttribute('data-label-center'));
      setAttrIfChanged(tick, 'x', String(categoryBandLabelX(center, left, right, Math.min(widths[index]!, right - left))));
    });
  }
}
