import { css, html, nothing } from 'lit';
import { flattenedParentElement } from '../../../internal/composed-tree.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { styleMap } from '../../../internal/style-map.js';

export const mapHoverReadoutStyles = css`
  .hover-readout-bounds {
    position: absolute;
    /* policy-allow(physical-css): follows the canvas's physical DOM rectangle. */
    left: var(--_lr-map-canvas-left, 0);
    top: var(--_lr-map-canvas-top, 0);
    width: var(--_lr-map-canvas-width, 100%);
    height: var(--_lr-map-canvas-height, 100%);
    overflow: hidden;
    pointer-events: none;
    z-index: 4;
  }
  [part='hover-readout'] {
    box-sizing: border-box;
    position: absolute;
    margin: 0;
    overflow: hidden;
    overflow-wrap: anywhere;
    white-space: pre-line;
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    border-radius: var(--lr-radius-button);
    background-color: var(--lr-color-surface-raised);
    color: var(--lr-color-text);
    box-shadow: var(--lr-shadow-s);
    font-size: var(--lr-font-size-sm);
  }
  @media (forced-colors: active) {
    /* The raised surface and its shadow are flattened, so a system edge keeps the tooltip bounded. */
    [part='hover-readout'] {
      border: var(--lr-border-width-thin) solid CanvasText;
    }
  }
`;

function visible(container: HTMLElement): boolean {
  const view = container.ownerDocument.defaultView;
  return !!view && container.isConnected && !container.ownerDocument.hidden && container.clientWidth > 0 &&
    container.clientHeight > 0 && view.getComputedStyle(container).visibility === 'visible';
}

interface Readout {
  readonly point: readonly [number, number];
  readonly text: string;
  readonly keyboard: boolean;
}

interface ReadoutPoint { readonly point: readonly [number, number] }
type Formatter<Detail> = (detail: Detail) => string | null | undefined;

export class MapHoverReadout<Detail extends ReadoutPoint> {
  private reading?: Readout;
  private observerCleanup?: () => void;
  private observedContainer?: HTMLElement;
  private revision = 0;

  private readonly frame: OwnedFrame;

  constructor(host: HTMLElement, private readonly requestUpdate: () => void) {
    this.frame = new OwnedFrame(host);
  }

  get keyboardActive(): boolean { return this.reading?.keyboard === true; }

  clear = (): void => {
    this.revision++;
    this.frame.cancel();
    this.observerCleanup?.();
    this.observerCleanup = undefined; this.observedContainer = undefined;
    if (!this.reading) return;
    this.reading = undefined;
    this.requestUpdate();
  };

  queue(container: HTMLElement, formatter: Formatter<Detail>, detail: Detail,
    current: () => boolean): void {
    this.watch(container);
    this.frame.schedule(() => {
      if (current()) this.sample(container, formatter, detail, current);
      else this.clear();
    });
  }

  sample(container: HTMLElement, formatter: Formatter<Detail>, detail: Detail,
    current: () => boolean, keyboard = false): void {
    const revision = ++this.revision;
    const [x, y] = detail.point;
    // Negated so a NaN coordinate counts as outside the canvas.
    if (!visible(container) || !(x >= 0 && y >= 0 && x <= container.clientWidth && y <= container.clientHeight)) {
      this.clear();
      return;
    }
    let text: unknown;
    try { text = formatter(detail); } catch { /* An unavailable sample is equivalent to an empty one. */ }
    if (this.revision !== revision || !current()) return;
    if (typeof text !== 'string' || !text.trim() || !visible(container)) {
      this.clear();
      return;
    }
    this.reading = { point: detail.point, text: text.slice(0, 2048), keyboard };
    this.watch(container);
    this.requestUpdate();
  }

  /** Observes `container`, replacing the observers of a previous container. */
  private watch(container: HTMLElement): void {
    if (this.observerCleanup && this.observedContainer === container) return;
    this.observerCleanup?.();
    this.observedContainer = container;
    this.observerCleanup = this.observe(container);
  }

  private observe(container: HTMLElement): () => void {
    const doc = container.ownerDocument;
    const view = doc.defaultView;
    // A windowless document cannot paint the readout; its next visibility check clears it.
    if (!view) return () => {};
    const recheck = (): void => { if (!visible(container)) this.clear(); };
    let observer: MutationObserver | undefined, resize: ResizeObserver | undefined;
    // A restricted realm that refuses an observer leaves the remaining visibility checks in place.
    try {
      observer = new view.MutationObserver(recheck);
      for (let node: Element | null = container; node; node = flattenedParentElement(node)) {
        observer.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] });
      }
    } catch { observer?.disconnect(); observer = undefined; }
    try {
      resize = typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(recheck) : undefined;
      resize?.observe(container);
    } catch { resize?.disconnect(); resize = undefined; }
    view.addEventListener('blur', this.clear);
    doc.addEventListener('visibilitychange', recheck);
    return () => {
      observer?.disconnect();
      resize?.disconnect();
      view.removeEventListener('blur', this.clear);
      doc.removeEventListener('visibilitychange', recheck);
    };
  }

  render(container: HTMLElement | undefined, direction: 'ltr' | 'rtl' | (() => 'ltr' | 'rtl')) {
    if (!this.reading || !container) return nothing;
    const resolvedDirection = typeof direction === 'function' ? direction() : direction;
    const { point, text } = this.reading;
    const width = container.clientWidth, height = container.clientHeight;
    const [x, y] = point;
    const inline = resolvedDirection === 'rtl' ? width - x : x;
    const fromStart = inline <= width / 2;
    const fromTop = y <= height / 2;
    const inlineEdge = Math.max(0, fromStart ? inline : width - inline);
    const blockEdge = Math.max(0, fromTop ? y : height - y);
    const offset = (edge: number): string => `calc(${edge}px + var(--lr-space-s))`;
    const position = {
      [fromStart ? 'inset-inline-start' : 'inset-inline-end']: offset(inlineEdge),
      [fromTop ? 'inset-block-start' : 'inset-block-end']: offset(blockEdge),
      'max-inline-size': `max(0px, calc(100% - ${offset(inlineEdge)}))`,
      'max-block-size': `max(0px, calc(100% - ${offset(blockEdge)}))`,
    };
    return html`<div class="hover-readout-bounds"><div id="map-hover-readout" part="hover-readout" role="tooltip"
      style=${styleMap(position)}>${text}</div></div>`;
  }
}
