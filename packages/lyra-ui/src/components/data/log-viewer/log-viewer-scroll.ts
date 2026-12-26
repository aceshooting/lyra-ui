import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { clamp } from '../../../internal/numbers.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import type { RowWindow } from '../../../internal/row-window.js';
import { LogRowGeometry, type LogRowAnchor } from './log-viewer-geometry.js';
import type { NormalizedLogRecord } from './log-viewer-model.js';

const DEFAULT_VIEWPORT_HEIGHT_PX = 384;
const VIRTUAL_OVERSCAN = 8;
const NEAR_TAIL_PX = 48;
const SMOOTH_SCROLL_IDLE_FRAMES = 3;
/** Measure-and-render passes before the next one waits for a frame, so layout can never spin. */
const MAX_PASSES_PER_FRAME = 8;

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
  private observer?: ResizeObserver;
  private observedViewport: HTMLElement | null = null;
  private observedList: Element | null = null;
  private readonly layoutFrame: OwnedFrame;
  private readonly smoothFrame: OwnedFrame;

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement,
    private readonly options: LogScrollOptions,
  ) {
    this.layoutFrame = new OwnedFrame(host);
    this.smoothFrame = new OwnedFrame(host);
    host.addController(this);
  }

  hostConnected(): void {
    this.observe();
  }

  hostDisconnected(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    this.observedViewport = null;
    this.observedList = null;
    this.layoutFrame.cancel();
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
    const slice = this.geometry.window(this.scrollTop, this.height, VIRTUAL_OVERSCAN, focused);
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
    if (this.pinned && this.options.following()) this.pinToTail();
    else this.moveTo(this.geometry.topOf(anchor));
  }

  /** Scrolls to the end with the next render and holds it there. */
  pinToTail(): void {
    this.stopSmooth();
    this.pinned = true;
    this.atTail = true;
    this.target = undefined;
    this.scrollTop = Math.max(0, this.geometry.total - this.height);
    this.pending = 'tail';
    this.host.requestUpdate();
  }

  /** Keeps following from moving the rows until the next entry arrives. */
  release(): void {
    this.pinned = false;
  }

  /** Scrolls to the newest entry, smoothly unless motion is reduced. */
  scrollToTail(): void {
    const viewport = this.options.viewport();
    if (!viewport || this.options.prefersReducedMotion() || typeof viewport.scrollTo !== 'function') {
      this.pinToTail();
      return;
    }
    this.smooth = true;
    this.atTail = true;
    this.expectedTop = undefined;
    this.target = undefined;
    viewport.scrollTo({ top: viewport.scrollHeight, behavior: 'smooth' });
    this.watchSmooth(viewport, viewport.scrollTop, 0);
  }

  /** Moves the viewport as little as possible to show a row. */
  reveal(position: number, record: NormalizedLogRecord): void {
    this.stopSmooth();
    this.pinned = false;
    this.target = record;
    this.moveTo(this.geometry.revealTop(position, this.currentTop(), this.height));
    this.host.requestUpdate();
  }

  /** The row one page away from `position`. */
  pageFrom(position: number, direction: 1 | -1): number {
    return this.geometry.pageFrom(position, direction, this.height);
  }

  reset(): void {
    this.stopSmooth();
    this.pinned = false;
    this.atTail = true;
    this.target = undefined;
    this.moveTo(0);
    this.host.requestUpdate();
  }

  /** The reader took over: a running jump must not pull the viewport back. */
  readonly onUserInterrupt = (): void => {
    this.stopSmooth();
    this.expectedTop = undefined;
  };

  /** Passive listener binding so wheel and touch interruption never blocks compositor scrolling. */
  readonly passiveUserInterrupt = {
    handleEvent: (): void => this.onUserInterrupt(),
    passive: true,
  } as const;

  readonly onScroll = (event: Event): void => {
    const viewport = event.currentTarget as HTMLElement;
    const top = viewport.scrollTop;
    const height = viewport.clientHeight || this.height;
    const distance = viewport.scrollHeight - top - height;
    const atTail = !Number.isFinite(distance) || distance <= NEAR_TAIL_PX;
    const own = this.expectedTop !== undefined && Math.abs(top - this.expectedTop) < 2;
    if (!own) {
      this.expectedTop = undefined;
      this.target = undefined;
      this.pinned = distance < 1;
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

  private stopSmooth(): void {
    this.smooth = false;
    this.smoothFrame.cancel();
  }

  private watchSmooth(viewport: HTMLElement, lastTop: number, idleFrames: number): void {
    this.smoothFrame.schedule(() => {
      const top = viewport.scrollTop;
      const idle = Math.abs(top - lastTop) < 1 ? idleFrames + 1 : 0;
      if (idle < SMOOTH_SCROLL_IDLE_FRAMES) {
        this.watchSmooth(viewport, top, idle);
        return;
      }
      this.stopSmooth();
      // Rows measured on the way can have moved the end.
      if (this.options.following()) this.pinToTail();
    });
  }

  private currentTop(): number {
    if (typeof this.pending === 'number') return this.pending;
    return this.options.viewport()?.scrollTop ?? this.scrollTop;
  }

  private moveTo(top: number): void {
    const next = clamp(top, 0, Math.max(0, this.geometry.total - this.height));
    const moved = Math.abs(next - this.currentTop()) >= 1;
    this.scrollTop = next;
    if (!moved) return;
    this.pending = next;
    this.host.requestUpdate();
  }

  private applyPending(): void {
    const pending = this.pending;
    this.pending = undefined;
    const viewport = this.options.viewport();
    if (pending === undefined || !viewport) return;
    viewport.scrollTop = pending === 'tail' ? viewport.scrollHeight : pending;
    this.expectedTop = viewport.scrollTop;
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
    if (!viewport || !height || !this.host.isConnected) return;
    const anchor = this.capture();
    const resized = height !== this.height;
    this.height = height;
    if (!this.readHeights(viewport) && !resized) {
      this.passes = 0;
      this.target = undefined;
      return;
    }
    this.passes += 1;
    this.restore(anchor);
    const position = this.target ? this.geometry.positionOf(this.target) : -1;
    if (position >= 0) this.moveTo(this.geometry.revealTop(position, this.currentTop(), height));
    this.host.requestUpdate();
  }

  /** Runs a frame after a size change, never inside the observer's delivery, which would loop. */
  private readonly onLayout = (): void => {
    this.passes = 0;
    this.measure();
    const viewport = this.options.viewport();
    if (!viewport?.clientHeight || this.smooth || this.pending !== undefined) return;
    const top = viewport.scrollTop;
    const distance = viewport.scrollHeight - top - viewport.clientHeight;
    if (this.pinned && this.options.following()) {
      if (distance >= 2) this.pinToTail();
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
