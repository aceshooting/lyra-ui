import { OwnedFrame } from '../../../internal/owned-timer.js';
import { finiteRange } from '../../../internal/numbers.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import type { LiteChartLabelFit } from './lite-chart-label-fit.js';
import { MAX_SCROLL_CONTENT_WIDTH, PAD_RIGHT, VALUE_AXIS_TICK_OFFSET, type FormattedValueAxisTick } from './lite-chart-model.js';
export { PAD_RIGHT };
import type { LyraLiteChartLayout } from './lite-chart-host.js';

const PAD_LEFT = 36;
const AUTO_VALUE_AXIS_SAFETY_INSET = 8;
const MAX_AUTO_VALUE_AXIS_GUTTER = 240;
const MAX_AUTO_VALUE_AXIS_GUTTER_FRACTION = 0.4;

/** One measuring context per owner document, whose fonts decide the widths. */
const tickMeasureContexts = new WeakMap<Document, CanvasRenderingContext2D>();

function tickMeasureContext(ownerDocument: Document | undefined): CanvasRenderingContext2D | undefined {
  if (!ownerDocument) return undefined;
  const cached = tickMeasureContexts.get(ownerDocument);
  if (cached) return cached;
  try {
    const context = ownerDocument.createElement('canvas').getContext('2d');
    if (!context) return undefined;
    tickMeasureContexts.set(ownerDocument, context);
    return context;
  } catch {
    return undefined;
  }
}

/** Measures a value-axis tick label width using the owner document's 2D canvas context. */
function measureTickLabel(label: string, font: string, fontSize: number, ownerDocument: Document | undefined): number {
  const context = tickMeasureContext(ownerDocument);
  if (context) {
    context.font = `${fontSize}px sans-serif`;
    context.font = font;
    const width = context.measureText(label).width;
    if (Number.isFinite(width)) return width;
  }
  let width = 0;
  for (const glyph of label) {
    width += (glyph.codePointAt(0)! >= 0x2e80 ? 1 : 0.6) * fontSize;
  }
  return width;
}

/** Computes the effective value-axis gutter for `<lr-lite-chart>`. */
export function resolvedValueAxisGutter(
  valueAxisGutter: number | 'auto' | undefined | null,
  layout: LyraLiteChartLayout,
  ownerDocument: Document | undefined,
  ticks: readonly FormattedValueAxisTick[],
  measuredWidth: number,
  tickSize: number,
  font: string,
  valueAxisHidden = false,
): number {
  const hasVisibleTicks = ticks.some((tick) => tick.label.trim() !== '');
  const defaultGutter = valueAxisHidden || (ticks.length > 0 && !hasVisibleTicks) ? PAD_RIGHT : PAD_LEFT;
  if (typeof valueAxisGutter === 'number') {
    return finiteRange(valueAxisGutter, defaultGutter, 0, MAX_SCROLL_CONTENT_WIDTH);
  }
  if (valueAxisHidden || ticks.length === 0 || !hasVisibleTicks) return defaultGutter;
  const auto = valueAxisGutter === 'auto';
  if (!auto && valueAxisGutter !== undefined && valueAxisGutter !== null) return PAD_LEFT;

  let widest = 0;
  for (const tick of ticks) {
    widest = Math.max(widest, measureTickLabel(tick.label, font, tickSize, ownerDocument));
  }
  const requested = Math.ceil(widest) + VALUE_AXIS_TICK_OFFSET + (auto ? AUTO_VALUE_AXIS_SAFETY_INSET : 0);
  if (!auto && requested <= PAD_LEFT) return PAD_LEFT;
  const maximum = layout === 'scroll'
    ? MAX_AUTO_VALUE_AXIS_GUTTER
    : Math.max(
        PAD_LEFT,
        Math.min(MAX_AUTO_VALUE_AXIS_GUTTER, measuredWidth * MAX_AUTO_VALUE_AXIS_GUTTER_FRACTION),
      );
  return finiteRange(requested, PAD_LEFT, PAD_LEFT, maximum);
}

/** Coordinates SVG size observation and measured SVG text refitting for `<lr-lite-chart>`. */
export class LiteChartObserver {
  resizeObserver?: ResizeObserver;
  #document?: Document;
  #target?: SVGSVGElement;
  #generation = 0;
  #measuredLabelTargets = new Set<SVGTextElement>();
  readonly #measuredLabelFrame: OwnedFrame;

  constructor(
    private readonly host: LyraElement,
    private readonly labelsFit: LiteChartLabelFit,
    private readonly controls: {
      svg(): SVGSVGElement | undefined;
      onPlotSize(width: number, height: number): void;
    },
  ) {
    this.#measuredLabelFrame = new OwnedFrame(host);
  }

  arm(): void {
    const target = this.controls.svg();
    const ownerDocument = this.host.ownerDocument;
    if (!this.host.isConnected || !target) return;
    if (this.resizeObserver && this.#document === ownerDocument && this.#target === target) {
      return;
    }
    this.reset();
    const ResizeObserverCtor = ownerDocument.defaultView?.ResizeObserver;
    if (!ResizeObserverCtor) return;
    const generation = this.#generation;
    const observer = new ResizeObserverCtor((entries) => {
      if (
        this.resizeObserver !== observer ||
        this.#generation !== generation ||
        !this.host.isConnected ||
        this.host.ownerDocument !== ownerDocument ||
        this.#target !== target
      ) {
        return;
      }
      let svgEntry: ResizeObserverEntry | undefined;
      for (let i = entries.length - 1; i >= 0; i--) {
        if (entries[i]!.target === target) { svgEntry = entries[i]; break; }
      }
      if (svgEntry) {
        const box = svgEntry.contentBoxSize?.[0];
        const { width, height } = box
          ? { width: box.inlineSize, height: box.blockSize }
          : target.getBoundingClientRect();
        this.controls.onPlotSize(width, height);
      }
      if (entries.some((entry) => this.#measuredLabelTargets.has(entry.target as SVGTextElement))) {
        this.#queueMeasuredLabelFit();
      }
    });
    this.resizeObserver = observer;
    this.#document = ownerDocument;
    this.#target = target;
    observer.observe(target);
    this.syncMeasuredLabelTargets();
  }

  reset(): void {
    this.#measuredLabelFrame.cancel();
    this.#measuredLabelTargets.clear();
    this.#generation += 1;
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.#document = undefined;
    this.#target = undefined;
  }

  get hasMeasuredTargets(): boolean {
    return this.#measuredLabelTargets.size > 0;
  }

  syncMeasuredLabelTargets(): void {
    const svgEl = this.controls.svg();
    if (!this.resizeObserver || !svgEl) return;
    const current = new Set(svgEl.querySelectorAll<SVGTextElement>('[part="axis-title"], text[data-label-center]'));
    for (const title of this.#measuredLabelTargets) {
      if (!current.has(title)) this.resizeObserver.unobserve(title);
    }
    for (const title of current) {
      if (!this.#measuredLabelTargets.has(title)) this.resizeObserver.observe(title);
    }
    this.#measuredLabelTargets = current;
  }

  #queueMeasuredLabelFit(): void {
    if (!this.#document || this.#measuredLabelFrame.pending) return;
    const generation = this.#generation;
    this.#measuredLabelFrame.schedule(() => {
      if (this.#generation !== generation) return;
      this.labelsFit.fitAxisTitles();
      this.labelsFit.fitPlotLabels();
    });
  }
}
