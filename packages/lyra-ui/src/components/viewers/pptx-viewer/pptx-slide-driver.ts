import type { NavigationRequest } from '../../../internal/navigation-intent.js';
import type { PptxViewerAdapter } from './pptx-loader.js';

interface SlideTarget {
  readonly viewer: PptxViewerAdapter;
  readonly request: NavigationRequest;
  readonly fail: (error: unknown) => void;
  readonly index: number;
  /** The slide to keep when this request is called off: the one that the target before it chose. */
  readonly back: number;
  /** The slide shown when the renderer was last asked. */
  from: number;
  /** Slides still to pass in the animated scroll that goes on after the renderer has answered. */
  travel: number;
  settled: boolean;
  /** Another request ended since, and may have left the renderer on its own slide. */
  disturbed: boolean;
  /** Set while the renderer is sent back to this slide. */
  repair?: Promise<void> | undefined;
}

/** Moves the renderer. Requests can overlap and end in any order; the newest one decides the slide. */
export class PptxSlideDriver {
  #target?: SlideTarget | undefined;
  readonly #running = new Set<SlideTarget>();

  constructor(
    private readonly isCurrent: (viewer: PptxViewerAdapter) => boolean,
    private readonly scrollOptions: () => ScrollIntoViewOptions,
  ) {}

  /** The slide `viewer` is still moving to. */
  pendingIndex(viewer: PptxViewerAdapter): number | undefined {
    const target = this.#target;
    return target?.viewer === viewer && this.#running.has(target) ? target.index : undefined;
  }

  /**
   * Whether the reader moved to `index`, rather than a request that ends there or passes it. Any
   * scrolling counts, also by assistive technology; with a scroll `input` even one along the way of
   * a request does.
   */
  isReaderScroll(viewer: PptxViewerAdapter, index: number, input: boolean): boolean {
    const between = ({ from, index: to }: SlideTarget): boolean =>
      index >= Math.min(from, to) && index <= Math.max(from, to);
    for (const target of this.#running) {
      if (target.viewer !== viewer) continue;
      if (target.index === index || (!input && between(target))) return false;
    }
    const target = this.#target;
    if (input || target?.viewer !== viewer || !target.travel || !between(target)) return true;
    const left = Math.abs(target.index - index);
    if (left > target.travel) return true; // away from the target
    target.travel = left;
    return false;
  }

  /** Shows a slide. Resolves whether this is still the newest request; `fail` runs only for that one. */
  async drive(
    viewer: PptxViewerAdapter,
    request: NavigationRequest,
    index: number,
    fail: (error: unknown) => void,
  ): Promise<boolean> {
    if (!request.claim()) return false;
    const last = this.#target;
    // A target that failed was never shown, so the slide on screen counts instead.
    const back = last?.viewer === viewer && (last.settled || this.#running.has(last)) ? last.index : viewer.currentSlideIndex;
    const target: SlideTarget = { viewer, request, index, back, fail, from: index, travel: 0, settled: false, disturbed: false };
    this.#target = target;
    await this.#go(target);
    let newest: SlideTarget | undefined;
    do {
      newest = this.#target;
      if (newest?.viewer !== viewer) return false; // another deck does not concern this request
      if (newest.repair || this.#needsRepair(newest)) await (newest.repair ??= this.#repair(newest));
    } while (newest !== this.#target);
    return this.#target === target && target.settled && request.current;
  }

  /** Keeps the slide that is shown now, for a jump or the reader's scrolling that needs no request. */
  hold(viewer: PptxViewerAdapter, request: NavigationRequest, index = viewer.currentSlideIndex): boolean {
    if (!request.claim()) return false;
    this.#target = { viewer, request, index, back: index, fail: () => {}, from: index, travel: 0, settled: true, disturbed: false };
    return true;
  }

  /** Keeps the slide from before `request` when that is called off while the renderer still moves for it. */
  stay(request: NavigationRequest | undefined): void {
    const target = this.#target;
    if (!target || target.request !== request || !this.#running.has(target) || !this.isCurrent(target.viewer)) return;
    this.hold(target.viewer, target.request, target.back);
  }

  /** Lets go of a replaced renderer. A request it still answers later finds nothing to do. */
  release(): void {
    this.#target = undefined;
    this.#running.clear();
  }

  #needsRepair(target: SlideTarget): boolean {
    const { viewer } = target;
    // A replaced renderer must not be read any more, so its slide comes last.
    return this.#target === target && target.settled && target.disturbed
      && target.request.current && this.isCurrent(viewer) && target.index !== viewer.currentSlideIndex;
  }

  /** Sends a renderer that was left on another request's slide back to `target`. */
  async #repair(target: SlideTarget): Promise<void> {
    while (this.#needsRepair(target)) {
      target.settled = target.disturbed = false;
      await this.#go(target);
    }
    target.repair = undefined;
  }

  async #go(target: SlideTarget): Promise<void> {
    target.from = target.viewer.currentSlideIndex;
    this.#running.add(target);
    try {
      const options = this.scrollOptions();
      await target.viewer.goToSlide(target.index, options);
      if (options.behavior === 'smooth') target.travel = Math.abs(target.index - target.from);
      target.settled = true;
    } catch (error) {
      // Only the newest request answers for the viewer; a late failure of an older one changes nothing.
      if (this.#target === target && target.request.current && this.isCurrent(target.viewer)) target.fail(error);
    } finally {
      this.#running.delete(target);
      const newest = this.#target;
      if (newest && newest !== target && newest.viewer === target.viewer) newest.disturbed = true;
    }
  }
}
