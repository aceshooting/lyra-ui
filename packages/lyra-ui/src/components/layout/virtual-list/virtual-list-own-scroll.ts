import { composedParentElement } from '../../../internal/active-element.js';
import { withoutBox, type VirtualListScroll } from './virtual-list-scroll.js';

/** The most that Chromium adds in the next frame after an instant move has replaced a smooth scroll:
 *  one step of it, which grows with the distance. */
const LATE_STEP_PX = 150;
const LATE_STEP_SHARE = 0.05;
/** A smooth scroll covers less than this part of its whole distance in a millisecond. A late frame
 *  can add the way of one more. */
const SMOOTH_SPEED = 0.007;
const FRAME_MS = 17;

interface OwnMove {
  /** Where the scroller was sent, in its own pixels. */
  goal: number;
  /** The offset of the jump's row at that time. */
  offset: number;
  /** Where the list started in the scroller. */
  origin: number;
  smooth: boolean;
  /** The lowest end of the content seen during a smooth scroll: rows measured on the way can make the
   *  list shorter for a moment, which stops the scroll there. */
  cap: number;
  /** Signed distance that a replaced smooth scroll may still add. */
  slack: number;
  mark: { element: HTMLElement; row: string | undefined; place: number } | undefined;
  /** Where a smooth scroll started, until it has left that place. */
  start: number | undefined;
  /** Where it stood still at the last look. */
  last: number | undefined;
  /** The whole way of a smooth scroll, signed. */
  way: number;
  seen: { top: number; max: number; time: number };
  /** Whether the browser can stop a smooth scroll by itself: Firefox does when the content gets another
   *  height on the way, Chromium at times when it replaced another smooth scroll. */
  stoppable: boolean;
  /** Whether it moved back, or faster than a smooth scroll does. */
  leapt: boolean;
}

/**
 * Tells the list's own scroll position from one that the reader or the application has set.
 *
 * Browsers also change the position by themselves. Scroll anchoring leaves every row where it is on
 * the screen, and focus brings the focused element into view: neither is a move of somebody else. A
 * smooth scroll is judged only once it stands still, by whether that is where it was sent.
 */
export class OwnScrollWatch {
  #move: OwnMove | undefined;
  /** The goal of the last smooth scroll, while it may still run. */
  #running: number | undefined;
  /** The scroller when a jump began to wait for a hidden list, with an element after the list. */
  #waiting: { top: number; after: Element | undefined; place: number } | undefined;
  /** An element of the jump's own row that has just received the focus. */
  focused: HTMLElement | undefined;

  constructor(
    private readonly geometry: VirtualListScroll,
    private readonly rowFor: (index: number) => HTMLElement | undefined,
    private readonly offsetAt: (index: number) => number,
  ) {}

  get running(): boolean { return this.#running !== undefined; }
  get smooth(): boolean { return this.#move?.smooth === true; }

  clear(): void {
    this.#move = undefined;
    this.#waiting = undefined;
    this.focused = undefined;
  }

  stop(): void {
    this.clear();
    this.#running = undefined;
  }

  /** Records the scroller for a jump that waits until its hidden list is shown. */
  wait(): void {
    this.stop();
    const native = this.geometry.readNativePosition();
    if (!native) return;
    const after = this.#elementAfter();
    this.#waiting = { top: native.top, after, place: after ? this.geometry.placeOf(after) : 0 };
  }

  /** Whether somebody else has moved the scroller since `wait()`. Scroll anchoring moves it when the
   *  list is shown, but keeps what follows the list in its place. */
  movedWhileWaiting(): boolean {
    const waiting = this.#waiting;
    const native = this.geometry.readNativePosition();
    if (!waiting || !native || Math.abs(native.top - waiting.top) <= 1.5) return false;
    const { after, place } = waiting;
    return !after?.isConnected || Math.abs(this.geometry.placeOf(after) - place) > 1.5;
  }

  #elementAfter(): Element | undefined {
    const { externalScroller } = this.geometry;
    let element: Element | null = this.geometry.container ?? null;
    for (; element && element !== externalScroller; element = composedParentElement(element)) {
      for (let next = element.nextElementSibling; next; next = next.nextElementSibling) {
        if (!withoutBox(next)) return next;
      }
    }
    return undefined;
  }

  /** Records a move that `applyScrollPosition()` has just made for row `index`. */
  sent(index: number, smooth: boolean, correction = false): void {
    const native = this.geometry.readNativePosition();
    const previous = this.#move;
    const running = this.#running;
    this.#move = undefined;
    this.#running = undefined;
    if (!native || !this.#viewport()) return;
    // The browser caps a move at the height of this moment, also when the content grows on the way.
    const goal = Math.min(this.geometry.sentTo ?? native.top, native.max);
    const move: OwnMove = {
      goal, offset: this.offsetAt(index), origin: this.#origin(native.top), smooth, cap: goal, slack: 0,
      mark: this.#mark(index), start: native.top, last: undefined,
      way: goal - native.top, seen: { ...native, time: performance.now() }, stoppable: running !== undefined, leapt: false,
    };
    // `scroll-behavior: smooth` in a style sheet also applies to a move that asked for nothing else.
    if (!smooth && this.#away(move, native)) move.smooth = true;
    if (move.smooth) this.#running = goal;
    else if (running !== undefined) {
      const rest = running - goal;
      move.slack = Math.sign(rest) * Math.max(LATE_STEP_PX, Math.abs(rest) * LATE_STEP_SHARE);
    }
    else if (previous && !correction) move.slack = previous.slack;
    this.#move = move;
  }

  /** Follows a smooth scroll at each scroll event, before anybody can scroll again. */
  scrolled(): void {
    const move = this.#move;
    if (!move?.smooth) return;
    const top = this.geometry.readNativeTop();
    if (top !== undefined) this.#watch(move, { top, max: move.seen.max });
  }

  /** Records that the list stays where it is for row `index`. */
  held(index: number): void {
    this.geometry.sentTo = undefined;
    this.sent(index, false);
  }

  /** Whether somebody else has moved the scroller since the last move of the list. */
  moved(index: number): boolean {
    const move = this.#move;
    const native = this.geometry.readNativePosition();
    if (!move || !native) return false;
    if (move.smooth) {
      this.#watch(move, native);
      return false;
    }
    if (this.#away(move, native) && !this.#sameMark(move) && !this.#focusScrolled()) return true;
    this.#adopt(move, index, native.top);
    return false;
  }

  /** The position after a render of the list itself is its own. */
  rendered(index: number): void {
    const move = this.#move;
    const native = this.geometry.readNativePosition();
    if (!move || !native) return;
    if (move.smooth) this.#watch(move, native);
    else this.#adopt(move, index, native.top);
  }

  /** Judges a smooth scroll after a quiet moment. */
  settle(index: number | undefined): 'own' | 'foreign' | 'stopped' | 'waiting' {
    const move = this.#move;
    const native = this.geometry.readNativePosition();
    if (!move?.smooth || !native) {
      this.#running = undefined;
      return 'own';
    }
    // Rows measured on the way move the goal, by at most as much as they move the row. A change of
    // the content before the list can stop the scroll.
    const shift = index === undefined ? 0 : this.offsetAt(index) - move.offset;
    const off = native.top - move.goal;
    const reached = off >= Math.min(0, shift, move.cap - move.goal) - 1.5 && off <= Math.max(0, shift) + 1.5;
    this.#watch(move, native);
    const short = !reached && this.#away(move, native) &&
      Math.abs(this.#origin(native.top) - move.origin) <= 1.5;
    // Nobody has moved a scroller that never left its start.
    const stopped = short && (move.start !== undefined || move.stoppable && !move.leapt);
    if (short && !stopped) {
      // A busy page can delay a step, so one more look decides.
      if (move.last !== native.top) {
        move.last = native.top;
        return 'waiting';
      }
      this.stop();
      return 'foreign';
    }
    this.#running = undefined;
    move.smooth = false;
    if (index !== undefined) this.#adopt(move, index, native.top);
    return stopped ? 'stopped' : 'own';
  }

  #watch(move: OwnMove, native: { top: number; max: number }): void {
    move.cap = Math.min(move.cap, native.max);
    if (move.start !== undefined && Math.abs(native.top - move.start) > 1) move.start = undefined;
    const time = performance.now();
    const step = (native.top - move.seen.top) * Math.sign(move.way);
    if (step < -1.5 || step > Math.abs(move.way) * SMOOTH_SPEED * (time - move.seen.time + FRAME_MS) + 1.5) move.leapt = true;
    if (Math.abs(native.max - move.seen.max) > 1) move.stoppable = true;
    // Several looks can fall into one frame, so the time counts from the last movement.
    move.seen = { ...native, time: Math.abs(step) > 0.5 ? time : move.seen.time };
  }

  #adopt(move: OwnMove, index: number, top: number): void {
    if (Math.abs(top - move.goal) > 1.5) {
      move.goal = top;
      move.slack = 0;
    }
    move.mark = this.#mark(index);
  }

  /** The end of the content caps a move, also when the content gets shorter later. */
  #away(move: OwnMove, native: { top: number; max: number }): boolean {
    const off = native.top - move.goal;
    if (Math.abs(off) <= 1.5 || (off < 0 && native.top >= native.max - 1)) return false;
    return off * move.slack <= 0 || Math.abs(off) > Math.abs(move.slack);
  }

  #origin(top: number): number {
    const list = this.geometry.externalScroller && this.geometry.container;
    return list ? top + this.geometry.placeOf(list) : 0;
  }

  #viewport(): number {
    return this.geometry.readScrollMetrics()?.viewportHeight ?? 0;
  }

  #mark(index: number): OwnMove['mark'] {
    const element = this.rowFor(index);
    return element && { element, row: element.dataset['rowIndex'], place: this.geometry.placeOf(element) };
  }

  #sameMark({ mark }: OwnMove): boolean {
    return mark !== undefined && mark.element.isConnected && mark.element.dataset['rowIndex'] === mark.row &&
      Math.abs(this.geometry.placeOf(mark.element) - mark.place) <= 1.5;
  }

  #focusScrolled(): boolean {
    const element = this.focused;
    this.focused = undefined;
    if (!element?.isConnected) return false;
    const top = this.geometry.placeOf(element);
    const bottom = top + element.getBoundingClientRect().height;
    const viewport = this.#viewport();
    return (top >= -1.5 && bottom <= viewport + 1.5) || (top <= 1.5 && bottom >= viewport - 1.5);
  }
}
