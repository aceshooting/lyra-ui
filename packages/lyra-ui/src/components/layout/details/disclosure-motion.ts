import type { ReactiveElement } from 'lit';
import { setCustomState } from '../../../internal/custom-states.js';
import { afterFrameOrHidden } from '../../../internal/owner-animation-frame.js';

function isFiniteAnimation(animation: Animation): boolean {
  try {
    return animation.effect?.getComputedTiming().iterations !== Infinity;
  } catch {
    return true;
  }
}

/** Private rendered-motion coordinator shared by Details and Accordion Item. */
export class DisclosureMotionController {
  private generation = 0;

  constructor(
    private readonly host: ReactiveElement & HTMLElement,
    private readonly internals: ElementInternals,
    private readonly root: () => ParentNode,
    private readonly animatedPartSelector: string,
  ) {}

  cancelIfDetached(): void {
    const generation = this.generation;
    queueMicrotask(() => {
      if (this.host.isConnected || this.generation !== generation) return;
      this.generation += 1;
      setCustomState(this.internals, 'animating', false);
    });
  }

  async settle(afterRender?: () => void): Promise<boolean> {
    const generation = ++this.generation;
    setCustomState(this.internals, 'animating', true);
    try {
      await this.host.updateComplete;
      if (this.generation !== generation) return false;
      afterRender?.();
      let animations: Animation[] = [];
      if (this.host.isConnected) {
        if (this.host.ownerDocument.defaultView) await afterFrameOrHidden(this.host.ownerDocument);
        if (this.generation !== generation) return false;
        const base = this.root().querySelector(this.animatedPartSelector);
        // An infinite animation never finishes (a consumer can attach one through a public part),
        // and a DOM without the Web Animations API has nothing to wait for.
        animations = typeof base?.getAnimations === 'function'
          ? base.getAnimations({ subtree: true }).filter(isFiniteAnimation)
          : [];
      }
      // A toggle listener can queue a detach cancellation even when there are no animations.
      await Promise.all(animations.map((animation) => animation.finished.catch(() => undefined)));
      return this.generation === generation;
    } finally {
      if (this.generation === generation) setCustomState(this.internals, 'animating', false);
    }
  }
}
