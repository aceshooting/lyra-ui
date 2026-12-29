import type { ReactiveElement } from 'lit';
import { composedParentElement } from './active-element.js';
import { isHtmlElement } from './dom-guards.js';
import { OwnedFrame } from './owned-timer.js';

const DEFAULT_VIEWPORT_HEIGHT = 600;

export interface OuterVirtualWindowOptions {
  /** The number of rows; 0 while the host does not render a window of them. */
  count(): number;
  /** The height of one row in pixels, above 0. */
  rowHeight(): number;
  /** Rows mounted beyond each edge of the viewport. */
  readonly overscan: number;
}

/** The mounted part of a long list of equally tall rows, scrolled by an ancestor, the host itself or
 *  the page. Scrolling moves the first row, and a resized viewport changes the number of rows. */
export class OuterVirtualWindow {
  #start = 0;
  #viewportHeight = DEFAULT_VIEWPORT_HEIGHT;
  #target: HTMLElement | Window | null = null;
  #resizes?: ResizeObserver;
  readonly #frame: OwnedFrame;

  constructor(private readonly host: ReactiveElement, private readonly options: OuterVirtualWindowOptions) {
    this.#frame = new OwnedFrame(host);
  }

  get start(): number {
    return this.#start;
  }

  set start(value: number) {
    if (value === this.#start) return;
    this.#start = value;
    this.host.requestUpdate('virtualWindow', null);
  }

  get visibleCount(): number {
    return Math.max(1, Math.ceil(this.#viewportHeight / this.options.rowHeight()));
  }

  range(): { start: number; end: number } {
    const count = this.options.count();
    const start = Math.max(0, Math.min(count - 1, this.#start));
    return { start, end: Math.min(count, start + this.visibleCount + this.options.overscan * 2) };
  }

  /** Follows the element that scrolls the host now. */
  attach(): void {
    const target = this.#resolveTarget();
    if (target === this.#target) return;
    this.detach();
    if (!target) return;
    this.#target = target;
    target.addEventListener('scroll', this.#onScroll, { passive: true });
    if (isHtmlElement(target)) {
      const ResizeObserverCtor = this.host.ownerDocument.defaultView?.ResizeObserver;
      this.#resizes = ResizeObserverCtor && new ResizeObserverCtor(this.#measure);
      this.#resizes?.observe(target);
    } else target.addEventListener('resize', this.#measure);
    void this.host.updateComplete.then(this.#measure);
  }

  detach(): void {
    this.#frame.cancel();
    this.#target?.removeEventListener('scroll', this.#onScroll);
    this.#target?.removeEventListener('resize', this.#measure);
    this.#target = null;
    this.#resizes?.disconnect();
    this.#resizes = undefined;
  }

  #resolveTarget(): HTMLElement | Window | null {
    const view = this.host.ownerDocument.defaultView;
    if (!view) return null;
    for (let node: Element | null = this.host; node !== null; node = composedParentElement(node)) {
      if (!isHtmlElement(node)) continue;
      const { overflowY } = view.getComputedStyle(node);
      if (overflowY === 'auto' || overflowY === 'scroll') return node;
    }
    return view;
  }

  readonly #measure = (): void => {
    const target = this.#target;
    if (!target || this.options.count() === 0) return;
    const visible = this.visibleCount;
    this.#viewportHeight = (isHtmlElement(target) ? target.clientHeight : target.innerHeight) || DEFAULT_VIEWPORT_HEIGHT;
    if (this.visibleCount !== visible) this.host.requestUpdate('virtualWindow', null);
  };

  readonly #onScroll = (): void => {
    if (this.#frame.pending) return;
    this.#frame.schedule(() => {
      const target = this.#target;
      const count = this.options.count();
      if (!target || count === 0) return;
      const { host } = this;
      const scrollTop = target === host
        ? host.scrollTop
        : Math.max(0, (isHtmlElement(target) ? target.getBoundingClientRect().top : 0) - host.getBoundingClientRect().top);
      this.#measure();
      this.start = Math.max(0, Math.min(count - 1, Math.floor(scrollTop / this.options.rowHeight()) - this.options.overscan));
    });
  };
}
