import type { ReactiveElement } from 'lit';
import { composedParentElement } from './active-element.js';
import { isHtmlElement } from './dom-guards.js';
import { MeasuredRows } from './measured-rows.js';
import { OwnedResizeObserver } from './owned-observer.js';
import { OwnedFrame } from './owned-timer.js';
import type { RowWindow } from './row-window.js';

const DEFAULT_ROW_HEIGHT = 36;
const DEFAULT_VIEWPORT_HEIGHT = 600;
/** Updates that may follow a revealed row, for rows whose heights never settle. */
const MAX_REVEAL_UPDATES = 10;

export interface OuterVirtualWindowOptions<T> {
  /** The rows; empty while the host does not render a window of them. */
  rows(): readonly T[];
  keyOf(row: T): string;
  /** Selects the mounted rows. */
  readonly rowSelector: string;
  /** The `dataset` name under which each of them has its key. */
  readonly rowKey: string;
  /** Rows mounted beyond each edge of the viewport. */
  readonly overscan: number;
}

/** The mounted part of a long list, scrolled by an ancestor, the host itself or the page. The rows
 *  can have any height. */
export class OuterVirtualWindow<T> {
  #top = 0;
  #viewportHeight = DEFAULT_VIEWPORT_HEIGHT;
  #target: HTMLElement | Window | null = null;
  #content: Element | null = null;
  #scrolled = false;
  #revealing: { readonly key: string; readonly scroll: boolean; updates: number } | null = null;
  readonly #measured: MeasuredRows<T>;
  readonly #resizes: OwnedResizeObserver;
  readonly #frame: OwnedFrame;

  constructor(private readonly host: ReactiveElement, private readonly options: OuterVirtualWindowOptions<T>) {
    this.#measured = new MeasuredRows(options.keyOf, DEFAULT_ROW_HEIGHT);
    this.#frame = new OwnedFrame(host);
    this.#resizes = new OwnedResizeObserver(host, () => this.#schedule());
  }

  range(pinned?: number): RowWindow {
    return this.#measured.sync(this.options.rows()).window(this.#top, this.#viewportHeight, this.options.overscan, pinned);
  }

  readonly offsetOf = (index: number): number => this.#measured.offsetOf(index);

  /** Moves the window to a row outside it, and scrolls to the row at once when the heights around it
   *  are known; without `scroll` the host does that after `revealing`. Returns whether it had to. */
  reveal(index: number, scroll = true): boolean {
    const { start, endExclusive } = this.range();
    const row = this.options.rows()[index];
    if (row === undefined || (index >= start && index < endExclusive)) return false;
    this.#revealing = { key: this.options.keyOf(row), scroll, updates: 0 };
    this.#centre(index);
    this.host.requestUpdate('virtualWindow', null);
    return true;
  }

  /** Whether the window still follows a revealed row to its place. */
  get revealing(): boolean {
    return this.#revealing !== null;
  }

  #centre(index: number): void {
    this.#top = Math.max(0, this.offsetOf(index) - this.#viewportHeight / 2);
  }

  /** Takes in the rows an update has mounted, and what scrolls them now. For the host's `updated()`. */
  updated(): void {
    if (this.options.rows().length === 0) {
      this.detach();
      return;
    }
    const stale = this.#settle(() => this.#attach());
    this.#followRevealed(stale);
    if (stale) {
      void this.host.updateComplete.then(() => { this.host.requestUpdate('virtualWindow', null); });
    }
  }

  /** New heights move a revealed row away from the place that the window was moved to. */
  #followRevealed(stale: boolean): void {
    const revealing = this.#revealing;
    if (!revealing) return;
    const index = this.options.rows().findIndex((row) => this.options.keyOf(row) === revealing.key);
    if (stale && index >= 0 && revealing.updates < MAX_REVEAL_UPDATES) {
      revealing.updates += 1;
      this.#centre(index);
      return;
    }
    this.#revealing = null;
    if (!revealing.scroll) return;
    [...this.#mounted()].find((row) => row.dataset[this.options.rowKey] === revealing.key)?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }

  detach(): void {
    this.#revealing = null;
    this.#release();
    this.#top = 0;
  }

  #release(): void {
    this.#frame.cancel();
    this.#target?.removeEventListener('scroll', this.#onScroll);
    this.#target?.removeEventListener('resize', this.#schedule);
    this.#target = null;
    this.#content = null;
    this.#resizes.clear();
    this.#scrolled = false;
  }

  #attach(): void {
    const target = this.#resolveTarget();
    if (target !== this.#target) {
      this.#release();
      if (!target) return;
      this.#target = target;
      target.addEventListener('scroll', this.#onScroll, { passive: true });
      if (isHtmlElement(target)) this.#resizes.observe(target);
      else target.addEventListener('resize', this.#schedule);
      this.#readViewport();
      // The list can start in the middle of something already scrolled, or `reveal()` came first.
      this.#top = this.#scrollTop() || this.#top;
    }
    const content = this.#mounted()[0]?.parentElement ?? null;
    if (content === this.#content) return;
    if (this.#content) this.#resizes.unobserve(this.#content);
    this.#content = content;
    // Its size changes with the width of the rows and with what is in them.
    if (content) this.#resizes.observe(content);
  }

  /** Runs `read` and measures the rows. Returns whether they have to be rendered again. */
  #settle(read: () => void): boolean {
    const before = this.range();
    read();
    const moved = this.#measured.measure(this.#mounted(), this.options.rowKey);
    const after = this.range();
    return moved || before.start !== after.start || before.endExclusive !== after.endExclusive;
  }

  #mounted(): NodeListOf<HTMLElement> {
    return this.host.renderRoot.querySelectorAll<HTMLElement>(this.options.rowSelector);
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

  #readViewport(): void {
    const target = this.#target!;
    // Not `innerHeight`: Firefox throws there for the window of a frame that has been replaced.
    const viewport = isHtmlElement(target) ? target : this.host.ownerDocument.scrollingElement;
    this.#viewportHeight = viewport?.clientHeight || DEFAULT_VIEWPORT_HEIGHT;
  }

  #scrollTop(): number {
    const { host } = this;
    const target = this.#target!;
    return target === host
      ? host.scrollTop
      : Math.max(0, (isHtmlElement(target) ? target.getBoundingClientRect().top : 0) - host.getBoundingClientRect().top);
  }

  readonly #onScroll = (): void => {
    this.#scrolled = true;
    this.#schedule();
  };

  readonly #schedule = (): void => {
    if (this.#frame.pending || !this.host.ownerDocument.defaultView?.requestAnimationFrame) return;
    this.#frame.schedule(() => {
      if (!this.#target || this.options.rows().length === 0) return;
      const stale = this.#settle(() => {
        this.#readViewport();
        // A resize alone leaves the window at the row that navigation has just moved it to.
        if (this.#scrolled) this.#top = this.#scrollTop();
        this.#scrolled = false;
      });
      if (stale) this.host.requestUpdate('virtualWindow', null);
    });
  };
}
