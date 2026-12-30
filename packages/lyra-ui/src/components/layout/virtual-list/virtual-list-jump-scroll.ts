import { OwnedFrame, OwnedTimeout } from '../../../internal/owned-timer.js';
import type { OwnScrollWatch } from './virtual-list-own-scroll.js';
import type { PendingJump } from './virtual-list-position.js';
import type { VirtualListScroll } from './virtual-list-scroll.js';
import type { JumpRows } from './virtual-list-way.js';

/** How long the scroller has to be quiet before a smooth scroll is judged. */
const QUIET_MS = 150;

interface JumpScrollDeps<T> {
  readonly pending: () => PendingJump<T> | undefined;
  readonly render: () => void;
  /** Moves the scroller so that this offset of the rows is at the top of the view, and notes it. */
  readonly moveTo: (top: number) => void;
  readonly syncMetrics: () => void;
  readonly applyMeasurements: () => void;
  readonly resumeMeasurements: () => void;
  readonly correct: () => void;
  readonly end: () => void;
  /** The browser adds nothing more of a replaced smooth scroll. */
  readonly lateStepDone: () => void;
  readonly endReplaced: () => void;
}

/**
 * Carries a jump of the list from its first scroll to its place: waits until a smooth scroll has ended,
 * keeps the height of the content and the rows in view until then, and holds measurements back
 * meanwhile. `OwnScrollWatch` tells whose scroll it is, and `JumpWay` which rows it shows.
 */
export class JumpScroll<T> {
  readonly #wait: OwnedTimeout;
  /** Firefox renders no frame while nothing on the page changes, so a wait for still frames asks for them. */
  readonly #stillFrame: OwnedFrame;
  readonly #defer: OwnedFrame;
  readonly #lateStep: OwnedFrame;
  /** A position still to be reached once the list is taller, and the scroller's position until then. */
  #capped?: { target: number; from: number | undefined } | undefined;

  constructor(
    host: Element,
    private readonly geometry: VirtualListScroll,
    private readonly own: OwnScrollWatch,
    private readonly deps: JumpScrollDeps<T>,
  ) {
    this.#wait = new OwnedTimeout(host);
    this.#stillFrame = new OwnedFrame(host);
    this.#defer = new OwnedFrame(host);
    this.#lateStep = new OwnedFrame(host);
  }

  /** Whether a scroll of the list may still run. */
  get waiting(): boolean {
    return this.#wait.pending || this.#stillFrame.pending;
  }

  /** Whether measured rows have to wait for the scroller before they move it. */
  get deferred(): boolean {
    return this.waiting || this.#defer.pending;
  }

  get measurementsDeferred(): boolean {
    return this.#defer.pending;
  }

  wait(): void {
    this.#stillFrame.cancel();
    this.#wait.schedule(QUIET_MS, this.#judge);
  }

  cancelWait(): void {
    this.#wait.cancel();
    this.#stillFrame.cancel();
  }

  /** The list has left its scroller. */
  detach(): void {
    this.cancelWait();
    this.#defer.cancel();
    this.own.detach();
    this.geometry.way = undefined;
  }

  /** The jump is over, wherever the scroller is. */
  end(): void {
    this.#cancelDefer();
    this.own.clear();
    this.#releaseHeight();
    // The same events end a position that waits for the list to get taller.
    this.#capped = undefined;
  }

  /** The reader takes over the scroller. Some browsers go on with a smooth scroll after a key, so one
   *  over estimated rows stops here, at the rows in view. */
  yield(): void {
    this.own.yield();
    if (this.geometry.way && !this.#leaveWay()) this.geometry.stopSmoothScroll();
  }

  /** The rows that a smooth scroll of the list goes to are gone: it stops at the place in view. */
  stop(): void {
    if (!this.own.onItsWay) return;
    if (!this.#leaveWay()) this.geometry.stopSmoothScroll();
    this.own.stop();
    this.cancelWait();
  }

  /** Records a move that the list has just made for row `index`. */
  sent(index: number, smooth: boolean, correction = false): void {
    this.own.sent(index, smooth, correction);
    // A correction moves the scroller right after a render, where a request for another one has to wait.
    if (!this.own.smooth && this.own.releaseHeight()) queueMicrotask(this.deps.render);
    this.#cancelDefer();
    if (this.own.smooth) this.wait();
    else if (!correction && this.geometry.smoothByDefault) {
      // A scrollTop assignment under CSS smooth scrolling only moves on a later frame.
      this.#deferCorrection(2);
    }
    // A correction leaves a waiting check in its place, in front of the application's own callbacks.
    if (this.own.hasSlack && !(correction && this.#lateStep.pending)) {
      this.#lateStep.schedule(() => {
        this.own.finishLateStep(this.deps.pending()?.index ?? index);
        this.deps.lateStepDone();
      });
    }
  }

  /** Shows the rows between `logical` and `target()` during the smooth scroll that has just started. */
  startWay(rows: JumpRows, logical: number, target: () => number): void {
    if (!this.own.onItsWay) return;
    this.geometry.startWay(rows, logical, target);
  }

  /** The scroller goes to where the rows in view are, if that is somewhere else. */
  #leaveWay(): boolean {
    const top = this.geometry.leaveWay();
    if (top === undefined || !this.geometry.container?.isConnected) return false;
    this.deps.moveTo(top);
    this.keepCapped(top);
    this.deps.render();
    return true;
  }

  /** Follows the scroller at each scroll event. */
  scrolled(): void {
    this.own.scrolled();
    // The page scrolls, in the pixels of the scroller.
    if (!this.own.onItsWay) this.geometry.way = undefined;
    if (this.waiting) this.wait();
  }

  /** The browser caps a move at the height before the next render, which matters near the end. */
  keepCapped(target: number): void {
    const reached = this.geometry.readScrollMetrics()?.rawScrollTop ?? target;
    this.#capped = reached < target - 1 ? { target, from: this.geometry.readNativePosition()?.top } : undefined;
  }

  forgetCapped(): void {
    this.#capped = undefined;
  }

  /** The position that the next render makes room for, unless somebody has scrolled meanwhile. */
  get reachable(): number | undefined {
    const capped = this.#capped;
    // A pending correction places its own row.
    return capped && !this.deps.pending() && capped.from === this.geometry.readNativePosition()?.top ? capped.target : undefined;
  }

  #cancelDefer(): void {
    if (!this.#defer.pending) return;
    this.#defer.cancel();
    this.deps.resumeMeasurements();
  }

  #deferCorrection(frames: number): void {
    this.#defer.schedule(() => {
      if (frames > 1) this.#deferCorrection(frames - 1);
      else this.deps.applyMeasurements();
    });
  }

  #releaseHeight(): boolean {
    const held = this.own.releaseHeight();
    if (held) this.deps.render();
    return held;
  }

  readonly #judge = (): void => {
    const pending = this.deps.pending();
    const state = this.own.settle(pending?.index);
    if (state === 'waiting') {
      this.#stillFrame.schedule(this.#judge);
      return;
    }
    if (state === 'foreign' && pending) {
      this.deps.endReplaced();
      // Rows above the view may have got their heights since the page scrolled.
      this.#leaveWay();
      this.deps.syncMetrics();
      return;
    }
    const moved = this.#leaveWay();
    if (state === 'cancelled' || (state === 'own' && pending?.recovery)) this.deps.end();
    else {
      const held = this.#releaseHeight();
      if (moved && pending) this.sent(pending.index, false, true);
      if ((moved || state === 'dropped') && pending) pending.lastMeasurementGeneration = -1;
      if (!held && !moved) this.deps.correct();
    }
  };
}
