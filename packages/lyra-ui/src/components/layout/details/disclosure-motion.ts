import type { ReactiveElement } from 'lit';
import { setCustomState } from '../../../internal/custom-states.js';
import { afterFrameOrHidden } from '../../../internal/owner-animation-frame.js';

/** Whether time alone brings the animation to its end: not when it repeats forever, is paused, stands
 *  still or follows a scroll position. */
function finishesByItself(animation: Animation): boolean {
  if (animation.playState === 'paused' || animation.playbackRate === 0) return false;
  if (animation.timeline && 'source' in animation.timeline) return false;
  try {
    return animation.effect?.getComputedTiming().iterations !== Infinity;
  } catch {
    return true;
  }
}

/** Private rendered-motion coordinator shared by Details and Accordion Item. */
export class DisclosureMotionController {
  private generation = 0;
  /** Ends the wait of the running transition. */
  private release?: () => void;

  private abandon(): void {
    this.generation += 1;
    this.release?.();
    setCustomState(this.internals, 'animating', false);
  }

  constructor(
    private readonly host: ReactiveElement & HTMLElement,
    private readonly internals: ElementInternals,
    private readonly root: () => ParentNode,
    private readonly animatedPartSelector: string,
  ) {}

  /** Call on disconnect. A transition is abandoned unless the host is connected again by the next
   *  microtask; a same-document move keeps it, and {@link cancel} on adoption covers the rest. */
  cancelIfDetached(): void {
    const generation = this.generation;
    queueMicrotask(() => {
      if (!this.host.isConnected && this.generation === generation) this.abandon();
    });
  }

  /** Call on adoption: the transition belonged to the previous document. The disconnect reaction
   *  already sees the new document, so it cannot tell this move from a same-document one. */
  cancel(): void {
    this.abandon();
  }

  async settle(afterRender?: () => void): Promise<boolean> {
    this.release?.();
    const generation = ++this.generation;
    const document = this.host.ownerDocument;
    // A removed frame takes its window with it: no frame or animation there settles again, so
    // every wait also ends when the window goes away.
    const view = document.defaultView;
    let windowGone = false;
    let onWindowGone = (): void => { windowGone = true; };
    const gone = new Promise<void>((resolve) => {
      onWindowGone = () => { windowGone = true; resolve(); };
      this.release = resolve;
    });
    view?.addEventListener('pagehide', onWindowGone);
    // Moving to another document abandons the transition, even before the disconnect is seen.
    const current = (): boolean =>
      !windowGone && this.generation === generation && this.host.ownerDocument === document;
    setCustomState(this.internals, 'animating', true);
    try {
      await this.host.updateComplete;
      if (!current()) return false;
      afterRender?.();
      if (!current()) return false;
      let animations: Animation[] = [];
      // A document without a window (a removed frame's, or one made by DOMImplementation) runs no
      // frames or animations to wait for.
      if (this.host.isConnected && view && this.host.ownerDocument.defaultView === view) {
        await Promise.race([afterFrameOrHidden(this.host.ownerDocument), gone]);
        if (!current()) return false;
        const base = this.root().querySelector(this.animatedPartSelector);
        // A consumer can attach an animation that never finishes through a public part, and a DOM
        // without the Web Animations API has nothing to wait for.
        animations = typeof base?.getAnimations === 'function'
          ? base.getAnimations({ subtree: true }).filter(finishesByItself)
          : [];
      }
      // A toggle listener can queue a detach cancellation even when there are no animations.
      await Promise.race([Promise.all(animations.map((animation) => animation.finished.catch(() => undefined))), gone]);
      return current();
    } finally {
      view?.removeEventListener('pagehide', onWindowGone);
      if (this.generation === generation) setCustomState(this.internals, 'animating', false);
    }
  }
}
