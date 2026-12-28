import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { clamp } from '../../../internal/numbers.js';
import { OwnedFrame, OwnedTimeout } from '../../../internal/owned-timer.js';
import type { RowWindow } from '../../../internal/row-window.js';
import { LogRowGeometry, type LogRowAnchor } from './log-viewer-geometry.js';
import type { NormalizedLogRecord } from './log-viewer-model.js';

const DEFAULT_VIEWPORT_HEIGHT_PX = 384;
const VIRTUAL_OVERSCAN = 8;
const NEAR_TAIL_PX = 48;
const SMOOTH_SCROLL_IDLE_FRAMES = 3;
/** How long the end waits after an input that may scroll, and at most while inputs follow each other. */
const HOLD_MS = 200;
const MAX_HOLD_MS = 300;
/** Measure-and-render passes before the next one waits for a frame, so layout can never spin. */
const MAX_PASSES_PER_FRAME = 8;
const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' ']);

interface LogScrollOptions {
  viewport(): HTMLElement | null;
  /** Whether the viewer sticks to its newest entry. */
  following(): boolean;
  prefersReducedMotion(): boolean;
  /** Whether a mounted row currently shows its details. */
  isExpanded(record: NormalizedLogRecord): boolean;
  /** The reader scrolled away from the newest entry while following it. */
  onLeaveTail(): void;
}

/**
 * Scroll position and measured row window of the log viewport. Rows are measured after each render
 * and before paint; a changed height, an appended or an evicted row then keeps the first visible row
 * in place, or the newest one while the viewport is pinned to it.
 */
export class LogScrollController implements ReactiveController {
  readonly geometry = new LogRowGeometry();
  /** Whether the viewport shows the end of the log, within a small distance. */
  atTail = true;
  /** Whether a smooth scroll to the newest entry is running. */
  smooth = false;
  private scrollTop = 0;
  private height = DEFAULT_VIEWPORT_HEIGHT_PX;
  /** Holds the end of the log until the reader or a jump moves the viewport elsewhere. */
  private pinned = false;
  private pending: number | 'tail' | undefined;
  /** Offset this controller scrolled to last; a scroll event at it is not the reader's. */
  private expectedTop: number | undefined;
  /** Row a jump has to end up showing once the rows around it are measured. */
  private target: NormalizedLogRecord | undefined;
  private rendered: readonly NormalizedLogRecord[] = [];
  private start = 0;
  private end = 0;
  private passes = 0;
  private measureQueued = false;
  private rowsUnchangedOnly = false;
  private layoutDirtyThisUpdate = false;
  private smoothGoal = 0;
  private smoothPeak = 0;
  private smoothMoved = false;
  private smoothDetachedAt: number | undefined;
  private observer?: ResizeObserver;
  private observedViewport: HTMLElement | null = null;
  private observedList: Element | null = null;
  /** Pending while the end waits for a scroll that an input of the reader may start. */
  private readonly hold: OwnedTimeout;
  private holdEnds = 0;
  /** Offset of the end when the hold began: later entries or a smaller viewport are no way the reader went. */
  private heldTail = 0;
  private readonly layoutFrame: OwnedFrame;
  private readonly smoothFrame: OwnedFrame;

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement,
    private readonly options: LogScrollOptions,
  ) {
    this.hold = new OwnedTimeout(host);
    this.layoutFrame = new OwnedFrame(host);
    this.smoothFrame = new OwnedFrame(host);
    host.addController(this);
  }

  hostConnected(): void {
    this.observe();
    const detachedAt = this.smoothDetachedAt;
    this.smoothDetachedAt = undefined;
    const viewport = this.options.viewport();
    if (detachedAt !== undefined && viewport && detachedAt === this.frameTime()) {
      this.stopNativeSmooth(viewport);
      this.expectedTop = viewport.scrollTop;
    }
  }

  hostDisconnected(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    this.observedViewport = null;
    this.observedList = null;
    this.layoutFrame.cancel();
    this.hold.cancel();
    if (this.smooth) {
      this.smoothDetachedAt = this.frameTime();
      const viewport = this.options.viewport();
      if (viewport) this.stopNativeSmooth(viewport);
    }
    this.stopSmooth();
  }

  /** Marks the upcoming render as layout-affecting so row heights are measured after paint. */
  markLayoutDirty(): void {
    this.layoutDirtyThisUpdate = true;
    this.rowsUnchangedOnly = false;
  }

  /** Marks an update that only changed non-row chrome (e.g. toolbar counts) so row measurement is skipped. */
  markNonRowUpdate(): void {
    if (!this.layoutDirtyThisUpdate) this.rowsUnchangedOnly = true;
  }

  hostUpdated(): void {
    this.observe();
    const viewport = this.options.viewport();
    if (this.hold.pending && viewport?.clientHeight) this.heldTail = this.tailTop(viewport, viewport.clientHeight);
    this.applyPending();
    const skipMeasure = this.rowsUnchangedOnly && !this.layoutDirtyThisUpdate;
    this.rowsUnchangedOnly = false;
    this.layoutDirtyThisUpdate = false;
    if (skipMeasure) return;
    if (this.passes >= MAX_PASSES_PER_FRAME) {
      this.layoutFrame.schedule(this.onLayout);
      return;
    }
    if (this.measureQueued) return;
    this.measureQueued = true;
    // After the update cycle, so a new window is a separate update that still precedes the paint.
    queueMicrotask(() => {
      this.measureQueued = false;
      this.measure();
    });
  }

  /** The rows to mount; `focused` stays mounted wherever it is. */
  window(focused: number | undefined): RowWindow {
    const top = this.pending === 'tail' && this.options.following() && !this.hold.pending
      ? Math.max(0, this.geometry.total - this.height)
      : typeof this.pending === 'number'
        ? this.pending
        : this.scrollTop;
    const slice = this.geometry.window(top, this.height, VIRTUAL_OVERSCAN, focused);
    this.start = slice.start;
    this.end = slice.endExclusive;
    return slice;
  }

  /** Records the mounted rows in DOM order, for the measurement that follows the render. */
  setRendered(records: readonly NormalizedLogRecord[]): void {
    this.rendered = records;
  }

  /** The first visible row, taken before a change that moves rows. */
  capture(): LogRowAnchor | undefined {
    return this.geometry.anchorAt(this.currentTop());
  }

  /** Shows a captured row where it was, or the end while pinned to it. */
  restore(anchor: LogRowAnchor | undefined): void {
    if (this.smooth) return;
    if (this.pinned && this.options.following()) this.queueTail();
    else this.moveTo(this.geometry.topOf(anchor));
  }

  /** Scrolls to the end with the next render and holds it there. */
  pinToTail(): void {
    this.hold.cancel();
    this.queueTail();
  }

  private queueTail(): void {
    this.stopSmooth();
    this.pinned = true;
    this.atTail = true;
    this.target = undefined;
    const viewport = this.options.viewport();
    if (viewport && viewport.clientHeight > 0 && this.host.isConnected) {
      this.scrollTop = viewport.scrollTop;
    }
    this.pending = 'tail';
    this.host.requestUpdate();
  }

  /** Pins incoming entries to the end, unless the viewport already moved up ahead of its scroll event. */
  pinIncoming(): boolean {
    const viewport = this.options.viewport();
    if (viewport && viewport.clientHeight > 0 && this.host.isConnected) {
      const top = viewport.scrollTop;
      const height = viewport.clientHeight;
      const distance = this.tailTop(viewport, height) - top;
      const atTail = !Number.isFinite(distance) || distance <= NEAR_TAIL_PX;
      const lastTop = this.smooth ? Math.max(this.scrollTop, this.smoothPeak) : this.scrollTop;
      if (!atTail && top < lastTop - 2) {
        const wasSmooth = this.smooth;
        this.stopSmooth();
        if (wasSmooth) this.stopNativeSmooth(viewport);
        this.pinned = false;
        this.expectedTop = wasSmooth ? viewport.scrollTop : undefined;
        this.target = undefined;
        if (this.pending === 'tail') this.pending = undefined;
        this.atTail = false;
        this.height = height;
        this.scrollTop = top;
        this.options.onLeaveTail();
        this.host.requestUpdate();
        return false;
      }
    }
    this.queueTail();
    return true;
  }

  /** The offset that shows the end; during a hold it can only become smaller. */
  private tailTop(viewport: HTMLElement, height: number): number {
    const top = Math.max(0, viewport.scrollHeight - height);
    return this.hold.pending ? Math.min(this.heldTail, top) : top;
  }

  /** Keeps following from moving the rows until the next entry arrives. */
  release(): void {
    this.hold.cancel();
    const wasSmooth = this.smooth;
    this.stopSmooth();
    this.pinned = false;
    if (this.pending === 'tail') this.pending = undefined;
    const viewport = this.options.viewport();
    if (viewport && viewport.clientHeight > 0 && this.host.isConnected) {
      if (wasSmooth) {
        this.stopNativeSmooth(viewport);
        this.expectedTop = viewport.scrollTop;
      }
      const distance = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
      this.atTail = !Number.isFinite(distance) || distance <= NEAR_TAIL_PX;
    }
  }

  /** Scrolls to the newest entry, smoothly unless motion is reduced. */
  scrollToTail(): void {
    const viewport = this.options.viewport();
    const atEnd = !viewport || viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop < 1;
    if (atEnd || this.options.prefersReducedMotion() || typeof viewport.scrollTo !== 'function') {
      this.pinToTail();
      return;
    }
    this.hold.cancel();
    this.pinned = true;
    this.smooth = true;
    this.atTail = true;
    this.expectedTop = undefined;
    this.target = undefined;
    this.scrollTop = viewport.scrollTop;
    this.smoothPeak = viewport.scrollTop;
    this.smoothGoal = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
    this.smoothMoved = false;
    viewport.scrollTo({ top: viewport.scrollHeight, behavior: 'smooth' });
    this.watchSmooth(viewport, viewport.scrollTop, 0);
  }

  /** Moves the viewport as little as possible to show a row. */
  reveal(position: number, record: NormalizedLogRecord): void {
    this.stopSmooth();
    this.pinned = false;
    if (this.pending === 'tail') this.pending = undefined;
    this.target = record;
    this.moveTo(this.geometry.revealTop(position, this.currentTop(), this.height));
    this.host.requestUpdate();
  }

  /** The row one page away from `position`. */
  pageFrom(position: number, direction: 1 | -1): number {
    return this.geometry.pageFrom(position, direction, this.height);
  }

  reset(): void {
    this.hold.cancel();
    this.stopSmooth();
    this.pinned = false;
    this.atTail = true;
    this.target = undefined;
    this.pending = undefined;
    this.scrollTop = 0;
    this.moveTo(0);
    this.host.requestUpdate();
  }

  /** The reader took over: a running jump and the following end here, before the browser scrolls. */
  readonly onUserInterrupt = (): void => {
    const wasSmooth = this.smooth;
    this.stopSmooth();
    this.expectedTop = undefined;
    if (!wasSmooth) return;
    const viewport = this.options.viewport();
    if (viewport && viewport.clientHeight > 0) {
      this.stopNativeSmooth(viewport);
      this.scrollTop = viewport.scrollTop;
      this.expectedTop = viewport.scrollTop;
    }
    this.pinned = false;
    this.atTail = false;
    if (this.options.following()) this.options.onLeaveTail();
    this.host.requestUpdate();
  };

  readonly onKeyInterrupt = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event) || !SCROLL_KEYS.has(event.key)) return;
    this.onUserInterrupt();
    this.holdTail();
  };

  /** The browser scrolls some frames after the input, and a write of `scrollTop` before that cancels its scroll. */
  private holdTail(): void {
    const viewport = this.options.viewport();
    if (this.smooth || !this.options.following() || !viewport?.clientHeight) return;
    const now = performance.now();
    if (!this.hold.pending) {
      this.holdEnds = now + MAX_HOLD_MS;
      this.heldTail = this.tailTop(viewport, viewport.clientHeight);
    }
    this.hold.schedule(clamp(this.holdEnds - now, 0, HOLD_MS), () => this.host.requestUpdate());
  }

  /** Passive listener binding so wheel and touch interruption never blocks compositor scrolling. */
  readonly passiveUserInterrupt = {
    handleEvent: (event: Event): void => {
      // With Ctrl the wheel zooms the page.
      if (event.type === 'wheel' && (event as WheelEvent).ctrlKey) return;
      this.onUserInterrupt();
      if (event.type === 'wheel') this.holdTail();
    },
    passive: true,
  } as const;

  readonly onScroll = (event: Event): void => {
    const viewport = event.currentTarget as HTMLElement;
    const top = viewport.scrollTop;
    const height = viewport.clientHeight || this.height;
    const distance = this.tailTop(viewport, height) - top;
    const atTail = !Number.isFinite(distance) || distance <= NEAR_TAIL_PX;
    const own = this.expectedTop !== undefined && Math.abs(top - this.expectedTop) < 2;
    if (this.smooth && viewport.clientHeight > 0) {
      if (top < this.smoothPeak - 2) {
        this.stopSmooth();
        this.pinned = false;
      } else {
        if (top > this.smoothPeak + 1) this.smoothMoved = true;
        this.smoothPeak = Math.max(this.smoothPeak, top);
      }
    }
    if (!own) {
      this.expectedTop = undefined;
      this.target = undefined;
      if (!this.smooth) this.pinned = distance < 1 || (this.hold.pending && this.pending === 'tail');
    }
    if (atTail && this.smooth) {
      this.stopSmooth();
      if (distance >= 1) this.pinToTail();
    }
    if (!own && !this.smooth && !atTail && this.options.following()) this.options.onLeaveTail();

    const next = this.geometry.window(top, height, VIRTUAL_OVERSCAN);
    const changed = atTail !== this.atTail || height !== this.height ||
      next.start !== this.start || next.endExclusive !== this.end;
    this.atTail = atTail;
    this.height = height;
    this.scrollTop = top;
    if (changed) this.host.requestUpdate();
  };

  private frameTime(): number | undefined {
    const time = this.host.ownerDocument?.timeline?.currentTime;
    return typeof time === 'number' && Number.isFinite(time) ? time : undefined;
  }

  private stopNativeSmooth(viewport: HTMLElement): void {
    if (typeof viewport.scrollTo !== 'function') return;
    const maxTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
    const top = clamp(viewport.scrollTop, 0, maxTop);
    if (maxTop > 0) {
      viewport.scrollTo({ top: top >= 1 ? top - 1 : Math.min(maxTop, top + 1), behavior: 'instant' });
    }
    viewport.scrollTo({ top, behavior: 'instant' });
  }

  private stopSmooth(): void {
    this.smooth = false;
    this.smoothFrame.cancel();
  }

  private watchSmooth(viewport: HTMLElement, lastTop: number, idleFrames: number): void {
    this.smoothFrame.schedule(() => {
      if (!viewport.clientHeight) {
        this.stopSmooth();
        return;
      }
      const top = viewport.scrollTop;
      if (top < this.smoothPeak - 2) {
        this.stopSmooth();
        this.pinned = false;
        this.scrollTop = top;
        if (this.options.following()) this.options.onLeaveTail();
        this.measure();
        return;
      }
      if (top > this.smoothPeak + 1) this.smoothMoved = true;
      this.smoothPeak = Math.max(this.smoothPeak, top);
      const idle = Math.abs(top - lastTop) < 1 ? idleFrames + 1 : 0;
      if (idle < SMOOTH_SCROLL_IDLE_FRAMES) {
        this.watchSmooth(viewport, top, idle);
        return;
      }
      const stoppedShort = this.smoothMoved && top < this.smoothGoal - NEAR_TAIL_PX;
      this.stopSmooth();
      if (stoppedShort) {
        this.pinned = false;
        this.scrollTop = top;
        if (this.options.following()) this.options.onLeaveTail();
        this.measure();
        return;
      }
      // Rows measured on the way can have moved the end.
      if (this.options.following()) this.pinToTail();
      else this.measure();
    });
  }

  private currentTop(): number {
    if (typeof this.pending === 'number') return this.pending;
    return this.options.viewport()?.scrollTop ?? this.scrollTop;
  }

  private moveTo(top: number): void {
    const next = clamp(top, 0, Math.max(0, this.geometry.total - this.height));
    const moved = Math.abs(next - this.currentTop()) >= 1;
    if (!moved) return;
    this.pending = next;
    this.host.requestUpdate();
  }

  private applyPending(): boolean {
    const pending = this.pending;
    if (pending === 'tail' && !this.options.following()) {
      this.pending = undefined;
      this.pinned = false;
      return false;
    }
    const viewport = this.options.viewport();
    if (pending === undefined || !viewport || !viewport.clientHeight || !this.host.isConnected) return false;
    if (pending === 'tail' && this.hold.pending) return false;
    this.pending = undefined;
    viewport.scrollTop = pending === 'tail' ? viewport.scrollHeight : pending;
    this.expectedTop = viewport.scrollTop;
    this.scrollTop = viewport.scrollTop;
    return true;
  }

  private readHeights(viewport: HTMLElement): boolean {
    const entries = viewport.querySelectorAll('[part~="entry"]');
    if (entries.length !== this.rendered.length) return false;
    // Undo a transform on an ancestor: offsets are layout pixels.
    const scale = viewport.getBoundingClientRect().height / viewport.offsetHeight || 1;
    const singles: number[] = [];
    let changed = false;
    this.rendered.forEach((record, index) => {
      const height = entries[index]!.getBoundingClientRect().height / scale;
      if (height > 0 && !this.options.isExpanded(record)) singles.push(height);
      if (this.geometry.measure(record, height)) changed = true;
    });
    return this.geometry.calibrate(singles) || changed;
  }

  private measure(): void {
    const viewport = this.options.viewport();
    const height = viewport?.clientHeight;
    if (!viewport || !height || !this.host.isConnected || this.smooth) return;
    const anchor = this.capture();
    const resized = height !== this.height;
    this.height = height;
    const position = this.target ? this.geometry.positionOf(this.target) : -1;
    const currentTop = this.currentTop();
    const maxDomTop = Math.max(0, viewport.scrollHeight - height);
    const revealTop = position >= 0
      ? clamp(this.geometry.revealTop(position, currentTop, height), 0, maxDomTop)
      : undefined;
    const needsReveal = this.passes === 0 && revealTop !== undefined && Math.abs(revealTop - currentTop) >= 2;
    if (!this.readHeights(viewport) && !resized && !needsReveal) {
      this.passes = 0;
      this.target = undefined;
      return;
    }
    this.passes += 1;
    this.restore(anchor);
    if (position >= 0) this.moveTo(this.geometry.revealTop(position, this.currentTop(), height));
    this.host.requestUpdate();
  }

  /** Runs a frame after a size change, never inside the observer's delivery, which would loop. */
  private readonly onLayout = (): void => {
    this.passes = 0;
    const viewport = this.options.viewport();
    if (!viewport?.clientHeight) return;
    if (this.applyPending()) {
      this.host.requestUpdate();
      return;
    }
    this.measure();
    if (this.smooth || this.pending !== undefined) return;
    const top = viewport.scrollTop;
    const distance = viewport.scrollHeight - top - viewport.clientHeight;
    if (this.pinned && this.options.following()) {
      if (distance >= 2) this.queueTail();
      return;
    }
    const atTail = distance <= NEAR_TAIL_PX;
    // A reconnected or re-shown viewport can have lost its offset without a scroll event.
    if (atTail === this.atTail && Math.abs(top - this.scrollTop) < 1) return;
    this.atTail = atTail;
    this.scrollTop = top;
    this.host.requestUpdate();
  };

  private observe(): void {
    const viewport = this.options.viewport();
    const Observer = this.host.ownerDocument?.defaultView?.ResizeObserver;
    if (!viewport || !this.host.isConnected || typeof Observer !== 'function') return;
    const list = viewport.querySelector('[part="list"]');
    if (viewport === this.observedViewport && list === this.observedList) return;
    this.observer?.disconnect();
    this.observer = new Observer(() => this.layoutFrame.schedule(this.onLayout));
    this.observer.observe(viewport);
    // The list grows with any mounted row, whether its text wraps anew or a font arrives.
    if (list) this.observer.observe(list);
    this.observedViewport = viewport;
    this.observedList = list;
  }
}
