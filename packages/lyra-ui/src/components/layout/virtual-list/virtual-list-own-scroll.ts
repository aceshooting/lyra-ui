import { activeFocusFromHost, composedParentElement, focusMovedFrom } from '../../../internal/active-element.js';
import { isWindowScroller, withoutBox, type VirtualListScroll } from './virtual-list-scroll.js';

/** The most that Chromium adds in the next frame after an instant move has replaced a smooth scroll:
 *  one step of it, which grows with the distance. */
const LATE_STEP_PX = 150;
const LATE_STEP_SHARE = 0.05;
/** A running smooth scroll moves within this many frames. */
const STILL_FRAMES = 3;
/** Rendered frames after a smooth jump replaces another during which leftover motion from the
 *  old scroll is ignored; only reader input marks the jump as foreign until those frames pass. */
const REPLACE_GRACE_FRAMES = 3;
/** A smooth scroll that Chromium drops after its first step stands closer to its start than this:
 *  measured 2 px of 3564, 3 px of 158 and 4 px of 38. */
const FIRST_STEP_PX = 5;
const FIRST_STEP_SHARE = 0.01;
/** The largest share of its way that a smooth scroll covers in a millisecond: 0.012 at
 *  the fastest point in WebKit, at any distance. */
const SMOOTH_SPEED = 0.013;

interface OwnMove {
  /** Where the scroller was sent, in its own pixels. */
  goal: number;
  /** Where the scroller was at that moment. */
  start: number;
  /** Where the list started in the scroller. */
  origin: number;
  smooth: boolean;
  /** Signed distance that a replaced smooth scroll may still add. */
  slack: number;
  mark: { element: HTMLElement; row: string | undefined; place: number } | undefined;
  /** Where a smooth scroll was at the last look, and in how many later frames it was still there. */
  last: number;
  still: number;
  time: number;
  /** When it last moved. The time of the frame can be the one before a scroll event in WebKit. */
  movedAt: number;
  /** How many times a smooth scroll has been seen to move. */
  steps: number;
  /** Whether it replaced another smooth scroll: Chromium then drops it at times, before or after its first step. */
  replaced: boolean;
  /** Remaining rendered frames during which a replaced smooth jump ignores leftover motion. */
  grace: number;
  /** The signed distance of a smooth scroll. */
  way: number;
  /** Whether somebody else has scrolled during a smooth scroll: with an input, back, or in a leap. */
  left: boolean;
}

/**
 * Tells the list's own scroll position from one that the reader or the application has set: only the
 * place where the list sent the scroller is its own. A smooth scroll is judged once it stands still.
 *
 * Browsers also change the position by themselves. Scroll anchoring leaves every row where it is on
 * the screen, and focus brings the focused element into view: neither is a move of somebody else.
 * Browsers can also stop a smooth scroll when the content gets another height, so the list keeps its
 * height until its own smooth scroll has ended.
 */
export class OwnScrollWatch {
  #move: OwnMove | undefined;
  /** The last smooth scroll and its scroller, while it may still run. */
  #running: { move: OwnMove; scroller: Element | Window | undefined } | undefined;
  /** Pending frame callback counting down `move.grace`. */
  #graceFrame: { view: Window; id: number } | undefined;
  /** Retry cancellation on reconnect in the same frame if the scroller had no range while the list was absent. */
  #left: { scroller: Element | Window; time: number } | undefined;
  /** The scroller when a jump began to wait for a hidden list, with an element after the list. */
  #waiting: { top: number; after: Element | undefined; place: number } | undefined;
  /** What had the focus when a late step became possible. */
  #focus: Element | null = null;
  /** An element of the jump's own row that has just received the focus. */
  focused: HTMLElement | undefined;

  constructor(
    private readonly geometry: VirtualListScroll,
    private readonly rowFor: (index: number) => HTMLElement | undefined,
  ) {}

  #height = 0;
  #heightHeld = false;

  /** The height of the content for a render: the one from before while the list's own smooth scroll runs,
   *  also when the rows have changed on its way. */
  holdHeight(measured: number): number {
    this.#heightHeld = (this.smooth || !!this.geometry.way) && measured !== this.#height;
    if (!this.#heightHeld) this.#height = measured;
    return this.#height;
  }

  /** Whether the height was held, so that another render has to apply the measured one. */
  releaseHeight(): boolean {
    const held = this.#heightHeld;
    this.#heightHeld = false;
    return held;
  }

  get running(): boolean { return this.#running !== undefined; }
  /** Whether the list's smooth scroll goes on and nobody else has scrolled meanwhile. */
  get onItsWay(): boolean { return this.#running?.move.left === false; }
  get smooth(): boolean { return this.#move?.smooth === true; }
  /** Whether the browser can drop the smooth scroll that has just started. */
  get droppable(): boolean { return this.smooth && this.#move!.replaced; }

  clear(): void {
    this.#move = undefined;
    this.#waiting = undefined;
    this.#focus = null;
    this.focused = undefined;
  }

  stop(): void {
    this.clear();
    this.#cancelGrace();
    this.#running = undefined;
  }

  /** The reader scrolls, so what still moves is no longer the list's jump. */
  yield(): void {
    if (this.#running) this.#running.move.left = true;
  }

  /** The list has left the document, or its scroller: its jump ends, a scroll of somebody else does not. */
  detach(): void {
    const { move, scroller } = this.#running ?? {};
    this.stop();
    if (!move || !scroller) return;
    const stays = isWindowScroller(scroller) || scroller.isConnected;
    if (stays) {
      const { top, max } = this.geometry.readNativePosition(scroller)!;
      // Without the list the scroller can be too short for the place where the jump was: the browser moved it.
      if (top < max - 1 || move.last <= max) this.#look(move, top);
      // At its goal or past it, the jump itself has ended.
      if (move.left || (move.grace > 0 ? Math.abs(move.last - move.goal) <= 1.5 : (move.last - move.goal) * Math.sign(move.way) > -1.5)) return;
      // It can also be too short to move at all.
      if (this.geometry.stopSmoothScroll(scroller)) return;
    }
    this.#left = { scroller, time: this.#frameTime() };
  }

  /** Firefox goes on with a smooth scroll when the list or its scroller is added again in the same task. */
  reconnect(): void {
    const left = this.#left;
    this.#left = undefined;
    if (!left || left.scroller !== (this.geometry.externalScroller ?? this.geometry.container)) return;
    if (left.time === this.#frameTime()) this.geometry.stopSmoothScroll();
  }

  #frameTime(): number {
    return Number(this.geometry.container?.ownerDocument.timeline.currentTime);
  }

  /** Records the scroller for a jump that waits until its hidden list is shown. */
  wait(innerTop: number): void {
    this.stop();
    const native = this.geometry.readNativePosition();
    if (!native) return;
    // An inner scroller without a box reports zero. Keep its last visible position.
    const top = this.geometry.externalScroller ? native.top
      : this.geometry.hidden ? innerTop : this.geometry.readScrollMetrics()?.scrollTop ?? innerTop;
    const after = this.geometry.externalScroller ? this.#elementAfter() : undefined;
    this.#waiting = { top, after, place: after ? this.geometry.placeOf(after) : 0 };
  }

  /** Whether somebody else has moved the scroller since `wait()`. Scroll anchoring moves it when the
   *  list is shown, but keeps what follows the list in its place. */
  movedWhileWaiting(): boolean {
    const waiting = this.#waiting;
    const native = this.geometry.readNativePosition();
    if (!waiting || !native) return false;
    const top = this.geometry.externalScroller ? waiting.top : waiting.top / this.geometry.scrollScale(this.#viewport());
    if (Math.abs(native.top - top) <= 1.5) return false;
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
    this.#cancelGrace();
    this.#move = undefined;
    this.#running = undefined;
    if (!native || !this.#viewport()) return;
    // The browser caps a move at the height of this moment, also when the content grows on the way.
    const goal = Math.min(this.geometry.sentTo ?? native.top, native.max);
    const move: OwnMove = {
      goal, start: native.top, origin: this.#origin(native.top), smooth, slack: 0, mark: this.#mark(index),
      last: native.top, still: 0, time: this.#frameTime(), movedAt: performance.now(), steps: 0, replaced: running !== undefined,
      grace: 0, way: goal - native.top, left: false,
    };
    // `scroll-behavior: smooth` in a style sheet also applies to a move that asked for nothing else.
    if (!smooth && this.#away(move, native)) move.smooth = true;
    if (move.smooth) {
      this.#running = { move, scroller: this.geometry.externalScroller ?? this.geometry.container };
      if (running !== undefined) {
        move.grace = REPLACE_GRACE_FRAMES;
        this.#scheduleGrace(move);
      }
    } else {
      if (running !== undefined) {
        const rest = running.move.goal - goal;
        // The step belongs to the replaced scroll and has its direction, wherever the new place is.
        const { way } = running.move;
        move.slack = Math.sign(way) *
          Math.max(LATE_STEP_PX, Math.abs(rest) * LATE_STEP_SHARE, Math.abs(way) * LATE_STEP_SHARE);
      } else if (previous) move.slack = previous.slack;
      // A correction still serves the jump before it.
      if (move.slack && (running !== undefined || !correction)) this.#focus = activeFocusFromHost(this.geometry.container!);
    }
    this.#move = move;
  }

  #cancelGrace(): void {
    if (!this.#graceFrame) return;
    this.#graceFrame.view.cancelAnimationFrame(this.#graceFrame.id);
    this.#graceFrame = undefined;
  }

  #scheduleGrace(move: OwnMove): void {
    const view = this.geometry.container?.ownerDocument.defaultView;
    if (!view) {
      move.grace = 0;
      return;
    }
    const tick = (): void => {
      this.#graceFrame = undefined;
      if (this.#running?.move !== move || move.grace <= 0) return;
      move.grace -= 1;
      if (move.grace > 0) {
        this.#graceFrame = { view, id: view.requestAnimationFrame(tick) };
        return;
      }
      const top = this.geometry.readNativeTop();
      if (top !== undefined) {
        this.#step(move, top);
        const remaining = move.goal - top;
        if (remaining * move.way < 0 || Math.abs(remaining) > Math.abs(move.way)) move.way = remaining;
        move.time = this.#frameTime();
      }
    };
    this.#graceFrame = { view, id: view.requestAnimationFrame(tick) };
  }

  get hasSlack(): boolean { return !!this.#move?.slack; }

  /** Takes the one late browser step back, before application callbacks in the new frame. */
  finishLateStep(index: number): void {
    const move = this.#move;
    const native = this.geometry.readNativePosition();
    if (!move?.slack || !native) return;
    this.#follow(move, native.top);
    // Scroll anchoring and a new focus also move the scroller, and the list stays there.
    if (Math.abs(native.top - move.goal) > 1.5 && !this.#away(move, native) &&
      !this.#sameMark(move) && !focusMovedFrom(this.geometry.container!, this.#focus)) {
      this.geometry.scrollNative(move.goal);
    }
    const foreign = this.moved(index);
    move.slack = 0;
    if (!foreign) this.rendered(index);
  }

  /** Follows a smooth scroll at each scroll event, before anybody can scroll again. */
  scrolled(): void {
    const move = this.#running?.move;
    if (!move) return;
    const top = this.geometry.readNativeTop();
    if (top === undefined) return;
    this.#look(move, top);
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
    if (move.smooth) return false;
    this.#follow(move, native.top);
    if (this.#away(move, native) && !this.#sameMark(move) && !this.#focusScrolled(move, native.top)) return true;
    this.#adopt(move, index, native);
    return false;
  }

  /** The position after a render of the list itself is its own. */
  rendered(index: number): void {
    const move = this.#move;
    const native = this.geometry.readNativePosition();
    if (move && native && !move.smooth) this.#adopt(move, index, native);
  }

  /** Judges a smooth scroll after a quiet moment. */
  settle(index: number | undefined): 'own' | 'foreign' | 'dropped' | 'cancelled' | 'waiting' {
    const move = this.#move;
    const native = this.geometry.readNativePosition();
    if (move?.smooth && native) {
      // Content that changed before the list moves the list, and the browser may move the scroller along.
      const drift = this.#origin(native.top) - move.origin;
      const off = native.top - move.goal;
      if (this.#away(move, native) && (off < Math.min(0, drift) - 1.5 || off > Math.max(0, drift) + 1.5)) {
        // A busy page can delay a step, so only rendered frames count.
        this.#look(move, native.top);
        if (move.still < STILL_FRAMES) return 'waiting';
        this.stop();
        if (!move.replaced) return move.steps ? 'foreign' : 'cancelled';
        const way = move.goal - move.start;
        const ahead = (native.top - move.start) * Math.sign(way);
        const dropped = !move.left && move.steps <= 1 && ahead >= 0 &&
          ahead < Math.max(FIRST_STEP_PX, Math.abs(way) * FIRST_STEP_SHARE);
        return dropped ? 'dropped' : 'foreign';
      }
      move.smooth = false;
      if (index !== undefined) this.#adopt(move, index, native);
    }
    this.#cancelGrace();
    this.#running = undefined;
    return 'own';
  }

  #look(move: OwnMove, top: number): void {
    const time = this.#frameTime();
    const step = (top - move.last) * Math.sign(move.way);
    // Safari and Firefox round the clock to whole milliseconds, so the first step can seem to take no time.
    const elapsed = performance.now() - move.movedAt + 1;
    if (move.grace === 0 && (step < -1.5 || step > Math.abs(move.way) * SMOOTH_SPEED * elapsed + 1.5)) {
      move.left = true;
    }
    if (this.#step(move, top)) move.still = 0;
    else if (time !== move.time) move.still += 1;
    move.time = time;
  }

  /** Records where a smooth scroll is, and whether it has moved. */
  #step(move: OwnMove, top: number): boolean {
    const distance = Math.abs(top - move.last);
    if (distance <= 0.01) return false;
    if (distance > 1) move.steps += 1;
    move.last = top;
    move.movedAt = performance.now();
    return true;
  }

  /** Content that changed before the list has moved the row, and the scroller along with it but for a late step. */
  #follow(move: OwnMove, top: number): void {
    const shift = this.#origin(top) - move.origin;
    const step = (top - move.goal - shift) * Math.sign(move.slack);
    if (!move.slack || Math.abs(top - move.goal) <= 1.5 || step < -1.5 || step > Math.abs(move.slack)) return;
    move.goal += shift;
    move.origin += shift;
  }

  /** Records a position as the list's own. One that only the slack allows stays open until `finishLateStep()`. */
  #adopt(move: OwnMove, index: number, native: { top: number; max: number }): void {
    if (Math.abs(native.top - move.goal) > 1.5) {
      if (move.slack && !this.#away(move, native)) return;
      move.goal = native.top;
      move.origin = this.#origin(native.top);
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

  #focusScrolled(move: OwnMove, top: number): boolean {
    const element = this.focused;
    if (!element?.isConnected) {
      this.focused = undefined;
      return false;
    }
    const place = this.geometry.placeOf(element);
    const bottom = place + element.getBoundingClientRect().height;
    const viewport = this.#viewport();
    if ((place >= -1.5 && bottom <= viewport + 1.5) || (place <= 1.5 && bottom >= viewport - 1.5)) {
      this.focused = undefined;
      return true;
    }
    // Under CSS `scroll-behavior: smooth`, focus() animates towards the focused element over several frames.
    const delta = top - move.goal;
    if (this.geometry.smoothByDefault && ((place < 0 && delta < 0) || (bottom > viewport && delta > 0))) return true;
    this.focused = undefined;
    return false;
  }
}
