import { categoryBandLabelPrefix, categoryBandLabelX } from './lite-chart-category-bands.js';
import { finiteRange } from '../../../internal/numbers.js';
import { forcedColorsActive } from './chart-forced-colors.js';
import { hasCategoryLabelText } from './lite-chart-axis-layout.js';
import type { LiteChartHost } from './lite-chart-host.js';
import { type LiteChartModel, MAX_SCROLL_CONTENT_WIDTH } from './lite-chart-model.js';
import { BAR_CORNER_RADIUS } from './lite-chart-plot.js';

/** Host style that `renderCartesianPlot()` sizes the plot with. */
const PLOT_STYLE = ['--lr-chart-tick-font-size', '--_lr-chart-tick-font-size', '--lr-font', '--lr-font-size-xs', 'font-family', 'font-size'];
/** Style that sets how wide a category label is. A resize observer already follows the other fitted labels. */
const LABEL_STYLE = ['font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'font-variant', 'font-kerning',
  'font-feature-settings', 'font-variation-settings', 'letter-spacing', 'word-spacing', 'text-transform'];

/** Measure and fit labels after layout, retaining title measurements until their text or extent changes. */
export class LiteChartLabelFit {
  constructor(
    private readonly host: LiteChartHost,
    private readonly view: Pick<LiteChartModel['view'], 'locale' | 'direction'>,
    private readonly svg: () => SVGSVGElement | undefined,
  ) {}

  get #svgEl(): SVGSVGElement | undefined { return this.svg(); }
  #axisTitleFits = new WeakMap<SVGTextElement, {
    source: string; extent: number; display: string; width: number;
  }>();

  #fittedStyle?: string;

  /** Records the style the rendered plot and its fitted labels were measured with. */
  rememberStyle(forcedColors: boolean): void { this.#fittedStyle = this.#measuredStyle(forcedColors); }

  /** Whether a theme change altered anything the chart reads in script. Colors never do: the SVG
   *  takes them from custom properties, so the browser repaints them without an update. */
  styleChanged(): boolean {
    return this.#measuredStyle(forcedColorsActive(this.host.ownerDocument?.defaultView)) !== this.#fittedStyle;
  }

  #measuredStyle(forcedColors: boolean): string {
    const { host } = this;
    const view = host.ownerDocument?.defaultView;
    if (!view) return '';
    const read = (element: Element | null | undefined, names: readonly string[]): string[] => {
      const style = element ? view.getComputedStyle(element) : undefined;
      return style ? names.map(name => style.getPropertyValue(name)) : [];
    };
    // Labels are not fitted while the chart is hidden, so showing it has to count as a change.
    const label = this.#svgEl?.getClientRects().length ? this.#svgEl.querySelector('[part="axis-label"][data-full-label]') : null;
    return JSON.stringify([forcedColors, read(host, PLOT_STYLE),
      read(host.ownerDocument.documentElement, ['font-size']), read(label, LABEL_STYLE)]);
  }

  /** Fit using the rendered font after hydration, preserving Lit's text part anchors. */
  fitAxisTitles(): void {
    if (!this.host.ownerDocument?.defaultView || !this.host.isConnected || !this.#svgEl?.getClientRects().length) return;
    for (const title of this.#svgEl.querySelectorAll<SVGTextElement>('[part="axis-title"]')) {
      const text = Array.from(title.childNodes).find((node) => node.nodeType === 3) as Text | undefined;
      if (!text) continue;
      // Both axis titles render their full text as aria-label.
      const source = title.getAttribute('aria-label')!;
      const extent = finiteRange(Number(title.getAttribute('data-title-extent')), 0, 0, MAX_SCROLL_CONTENT_WIDTH);
      const previous = this.#axisTitleFits.get(title);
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
      this.#axisTitleFits.set(title, { source, extent, display: text.data, width: title.getComputedTextLength() });
    }
  }

  // Return the painted edge to bound the next tick.
  #fitLabel(tick: SVGTextElement, x: number, anchor: string, extent: number): number {
    const width = this.#fitBatch([{ tick, extent }])[0]!;
    const rtl = this.view.direction() === 'rtl';
    return anchor === (rtl ? 'end' : 'start') ? x + width : x - width;
  }

  // Batch candidate writes before reads to avoid repeated layout.
  #fitBatch(
    items: { tick: SVGTextElement; extent: number }[], bandLabels = false,
  ): number[] {
    const candidates = items.map(({ tick, extent }) => {
      const text = Array.from(tick.childNodes).find(node => node.nodeType === 3) as Text | undefined;
      // Category ticks are queried by, and band labels always render, data-full-label.
      const source = tick.getAttribute('data-full-label')!;
      const bounded = finiteRange(extent, 0, 0, MAX_SCROLL_CONTENT_WIDTH);
      if (!bandLabels) tick.setAttribute('data-label-extent', String(bounded));
      if (text) text.data = source;
      return { tick, text, source, bounded, lower: 0, upper: source.length, middle: 0, overflow: false };
    });
    const fullWidths = candidates.map(item => item.tick.getComputedTextLength());
    candidates.forEach((item, index) => { item.overflow = !!item.text && fullWidths[index]! > item.bounded; });
    let searching = candidates.filter(item => item.overflow && item.source.length > 1);
    while (searching.length) {
      for (const item of searching) {
        item.middle = Math.ceil((item.lower + item.upper) / 2);
        item.text!.data = `${item.source.slice(0, item.middle)}…`;
      }
      const widths = searching.map(item => item.tick.getComputedTextLength());
      searching.forEach((item, index) => {
        if (widths[index]! <= item.bounded) item.lower = item.middle;
        else item.upper = item.middle - 1;
      });
      searching = searching.filter(item => item.lower < item.upper);
    }
    for (const item of candidates) {
      if (!item.text) continue;
      if (item.overflow) {
        const last = item.source.charCodeAt(item.lower - 1);
        if (last >= 0xd800 && last <= 0xdbff) item.lower--;
        const prefix = bandLabels
          ? categoryBandLabelPrefix(item.source, item.lower, this.view.locale())
          : item.source.slice(0, item.lower);
        item.text.data = item.source.length ? `${prefix}…` : '';
      }
    }
    const widths = candidates.map(item => item.tick.getComputedTextLength());
    candidates.forEach((item, index) => {
      if (!item.text) return;
      // No glyph can be painted when even the ellipsis exceeds the available lane.
      const tooNarrow = item.overflow && widths[index]! > item.bounded;
      if (bandLabels) {
        // Keep hidden text measurable so a smaller font can restore the label.
        if (tooNarrow) item.tick.setAttribute('visibility', 'hidden');
        else item.tick.removeAttribute('visibility');
        return;
      }
      if (tooNarrow) {
        item.text.data = '';
        widths[index] = 0;
      }
      // Empty SVG text needs a nameable role to expose its full category name.
      if (item.text.data === '' && item.source.length > 0) item.tick.setAttribute('role', 'img');
      else item.tick.removeAttribute('role');
      if (item.text.data === item.source) item.tick.removeAttribute('aria-label');
      else item.tick.setAttribute('aria-label', item.source);
    });
    return widths;
  }

  /**
   * Fit boundary labels first against their real neighbor gaps. A centered interior label can use at
   * most the smaller adjacent gap, reduced by the actual width painted at either boundary. Two boundary
   * labels with no interior neighbor split their gap evenly.
   */
  fitCategoryLabels(): void {
    if (!this.host.ownerDocument?.defaultView || !this.host.isConnected || !this.#svgEl?.getClientRects().length) return;
    // Empty labels leave their slot available to neighboring ticks, just like null.
    const ticks = [...this.#svgEl.querySelectorAll<SVGTextElement>('[part="axis-label"][data-full-label]')]
      .filter((tick) => {
        const hasText = hasCategoryLabelText(tick.getAttribute('data-full-label'));
        if (!hasText) {
          tick.removeAttribute('role');
          tick.removeAttribute('aria-label');
        }
        return hasText;
      })
      .sort((a, b) => Number(a.getAttribute('x')) - Number(b.getAttribute('x')));
    const count = ticks.length;
    if (count === 0) return;
    const MARGIN = BAR_CORNER_RADIUS;
    const positionOf = (tick: SVGTextElement): number => Number(tick.getAttribute('x')) || 0;
    // Every category tick renders an explicit text-anchor.
    const anchorOf = (tick: SVGTextElement): string => tick.getAttribute('text-anchor')!;

    const first = ticks[0]!;
    const last = ticks[count - 1]!;
    const firstIsBoundary = count > 1 && anchorOf(first) !== 'middle';
    const lastIsBoundary = count > 1 && anchorOf(last) !== 'middle';
    let firstRightEdge = positionOf(first);
    let lastLeftEdge = positionOf(last);

    if (firstIsBoundary && lastIsBoundary && count === 2) {
      const half = Math.max(0, (positionOf(last) - positionOf(first)) / 2 - MARGIN);
      firstRightEdge = this.#fitLabel(first, positionOf(first), anchorOf(first), half);
      lastLeftEdge = this.#fitLabel(last, positionOf(last), anchorOf(last), half);
    } else {
      if (firstIsBoundary) {
        const gap = positionOf(ticks[1]!) - positionOf(first);
        firstRightEdge = this.#fitLabel(first, positionOf(first), anchorOf(first), gap - MARGIN);
      }
      if (lastIsBoundary) {
        const gap = positionOf(last) - positionOf(ticks[count - 2]!);
        lastLeftEdge = this.#fitLabel(last, positionOf(last), anchorOf(last), gap - MARGIN);
      }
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
    this.#fitBatch(interiors);
  }

  fitPlotLabels(): void {
    if (!this.host.isConnected || !this.#svgEl?.getClientRects().length) return;
    const labels = [...this.#svgEl.querySelectorAll<SVGTextElement>('text[data-label-center]')].map(tick => {
      const left = Number(tick.getAttribute('data-label-left'));
      const right = Number(tick.getAttribute('data-label-right'));
      return { tick, left, right, extent: right - left };
    });
    const widths = this.#fitBatch(labels, true);
    labels.forEach(({ tick, left, right }, index) => {
      const center = Number(tick.getAttribute('data-label-center'));
      tick.setAttribute('x', String(categoryBandLabelX(center, left, right, Math.min(widths[index]!, right - left))));
    });
  }
}
