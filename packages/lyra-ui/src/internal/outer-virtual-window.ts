import type { ReactiveElement } from 'lit';
import { composedParentElement } from './active-element.js';
import { isHtmlElement } from './dom-guards.js';
import { layoutAxisExtent } from './layout-scale.js';
import { MeasuredRows } from './measured-rows.js';
import { motionScrollBehavior } from './motion.js';
import { OwnedResizeObserver } from './owned-observer.js';
import { OwnedFrame, OwnedTimeout } from './owned-timer.js';
import type { RowWindow } from './row-window.js';

const DEFAULT_ROW_HEIGHT = 36;
const DEFAULT_VIEWPORT_HEIGHT = 600;
/** Updates that may follow a revealed row, for rows whose heights never settle. */
const MAX_REVEAL_UPDATES = 10;
/** How long the scroller has to be quiet before a smooth scroll counts as ended. */
const QUIET_MS = 150;
/** With these the reader takes over the scroller. */
const READER_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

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
  /** The row that a smooth scroll goes to, and its offset when the scroll began. */
  #goal: { readonly key: string; readonly offset: number } | null = null;
  readonly #goalQuiet: OwnedTimeout;
  /** A row in view, its place on the screen and the scroll position, while rows that mount before it get their heights. */
  #held: { readonly key: string; readonly place: number; scrolled: number } | null = null;

  constructor(private readonly host: ReactiveElement, private readonly options: OuterVirtualWindowOptions<T>) {
    this.#measured = new MeasuredRows(options.keyOf, DEFAULT_ROW_HEIGHT);
    this.#frame = new OwnedFrame(host);
    this.#goalQuiet = new OwnedTimeout(host);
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

  /** Scrolls to a mounted row or a part of it, smoothly unless the reader wants less motion. */
  scrollTo(part: HTMLElement): void {
    const behavior = this.host.ownerDocument.defaultView ? motionScrollBehavior(this.host) : 'instant';
    part.scrollIntoView({ block: 'nearest', behavior });
    this.#dropGoal();
    const key = part.closest<HTMLElement>(this.options.rowSelector)?.dataset[this.options.rowKey];
    if (behavior === 'instant' || !this.#target || key === undefined) return;
    this.#goal = { key, offset: this.offsetOf(this.#indexOf(key)) };
    for (const type of READER_EVENTS) this.#target.addEventListener(type, this.#dropGoal, { passive: true });
    this.#goalQuiet.schedule(QUIET_MS, this.#reachGoal);
  }

  /** The rows on the way got their heights only when the scroll passed them, which moves the row it went to. */
  readonly #reachGoal = (): void => {
    const goal = this.#goal;
    this.#dropGoal();
    // Far from there, somebody else has scrolled.
    if (!goal || Math.abs(Math.max(0, this.#viewport().position) - goal.offset) > this.#viewportHeight) return;
    if (!this.reveal(this.#indexOf(goal.key))) this.#show(goal.key);
  };

  readonly #dropGoal = (): void => {
    if (!this.#goal) return;
    this.#goal = null;
    this.#goalQuiet.cancel();
    for (const type of READER_EVENTS) this.#target?.removeEventListener(type, this.#dropGoal);
  };

  #indexOf(key: string): number {
    return this.options.rows().findIndex((row) => this.options.keyOf(row) === key);
  }

  #show(key: string): void {
    [...this.#mounted()].find((row) => row.dataset[this.options.rowKey] === key)?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    // A row that is in view already causes no scroll event, but the window may have been moved to it.
    this.#onScroll();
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
    this.#keepHeld();
    if (!stale) this.#held = null;
    this.#followRevealed(stale);
    if (stale) {
      void this.host.updateComplete.then(() => { this.host.requestUpdate('virtualWindow', null); });
    }
  }

  /** Notes the first row in view, before an update mounts others in front of it. */
  #hold(top: number, scrolled: number): void {
    this.#held = null;
    // A write would end the smooth scroll, which corrects its end itself.
    if (this.#goal || this.#revealing) return;
    for (const row of this.#mounted()) {
      const { top: place, bottom } = row.getBoundingClientRect();
      if (bottom <= top) continue;
      const key = row.dataset[this.options.rowKey];
      if (key !== undefined) this.#held = { key, place, scrolled };
      return;
    }
  }

  #keepHeld(): void {
    const held = this.#held;
    if (!held || this.#revealing) return;
    const { position, scale } = this.#viewport();
    if (Math.abs(position - held.scrolled) >= 1) {
      // Somebody has scrolled since.
      this.#held = null;
      return;
    }
    const rows = [...this.#mounted()].filter((row) => row.dataset[this.options.rowKey] === held.key);
    // Rows with the same key cannot be told apart.
    const moved = rows.length === 1 ? (rows[0]!.getBoundingClientRect().top - held.place) / scale : 0;
    if (Math.abs(moved) < 1) return;
    this.#target!.scrollBy({ top: moved, behavior: 'instant' });
    held.scrolled = this.#viewport().position;
    this.#top = Math.max(0, held.scrolled);
  }

  /** New heights move a revealed row away from the place that the window was moved to. */
  #followRevealed(stale: boolean): void {
    const revealing = this.#revealing;
    if (!revealing) return;
    const index = this.#indexOf(revealing.key);
    if (stale && index >= 0 && revealing.updates < MAX_REVEAL_UPDATES) {
      revealing.updates += 1;
      this.#centre(index);
      return;
    }
    this.#revealing = null;
    if (revealing.scroll) this.#show(revealing.key);
  }

  detach(): void {
    this.#revealing = null;
    this.#release();
    this.#top = 0;
  }

  #release(): void {
    this.#dropGoal();
    this.#held = null;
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
      const { position, height } = this.#viewport();
      this.#viewportHeight = height;
      // The list can start in the middle of something already scrolled, or `reveal()` came first.
      this.#top = Math.max(0, position) || this.#top;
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

  /** The window uses host layout pixels. Row rects use visual pixels and scrollBy uses the scroller's layout pixels. */
  #viewport(): { top: number; scale: number; position: number; height: number } {
    const { host } = this;
    const target = this.#target!;
    const bounds = host.getBoundingClientRect();
    const hostScale = layoutAxisExtent(host, 'height', bounds).scale;
    let top = 0;
    let scale = 1;
    let height: number;
    if (isHtmlElement(target)) {
      const box = target === host ? bounds : target.getBoundingClientRect();
      scale = target === host ? hostScale : layoutAxisExtent(target, 'height', box).scale;
      top = box.top + target.clientTop * scale;
      height = target.clientHeight;
    } else {
      // Firefox throws on innerHeight for the window of a frame that has been replaced.
      height = host.ownerDocument.scrollingElement?.clientHeight ?? 0;
    }
    return {
      top, scale,
      position: target === host ? host.scrollTop : (top - bounds.top) / hostScale,
      height: height * scale / hostScale || DEFAULT_VIEWPORT_HEIGHT,
    };
  }

  readonly #onScroll = (): void => {
    this.#scrolled = true;
    if (this.#goal) this.#goalQuiet.schedule(QUIET_MS, this.#reachGoal);
    this.#schedule();
  };

  readonly #schedule = (): void => {
    if (this.#frame.pending || !this.host.ownerDocument.defaultView?.requestAnimationFrame) return;
    this.#frame.schedule(() => {
      if (!this.#target || this.options.rows().length === 0) return;
      const { top, position, height } = this.#viewport();
      const stale = this.#settle(() => {
        this.#viewportHeight = height;
        // A resize alone leaves the window at the row that navigation has just moved it to.
        if (this.#scrolled) this.#top = Math.max(0, position);
        this.#scrolled = false;
      });
      if (!stale) return;
      this.#hold(top, position);
      this.host.requestUpdate('virtualWindow', null);
    });
  };
}
