import type { LyraStepper } from '../src/components/lr-stepper.js';

export const loopErrors: string[] = [];

export const steps = () => [
  { stepId: "basics", label: "Basics", state: "completed" as const },
  { stepId: "inputs", label: "Inputs", state: "current" as const },
  { stepId: "review", label: "Review", state: "pending" as const },
];

export function stepButtons(el: LyraStepper): HTMLButtonElement[] {
  return [
    ...el.shadowRoot!.querySelectorAll('[part="step"]'),
  ] as HTMLButtonElement[];
}

/** Spies on the real `ResizeObserver` constructor so a test can manually drive a component's
 *  effective-orientation callback with a synthetic width -- same technique split.test.ts's own
 *  collapse-state tests use for their identically-shaped `ResizeObserver`. Restore in a `finally`.
 *
 *  `inert` additionally makes `observe()` a no-op, so *only* synthetic widths ever reach the
 *  component. Needed by any test that mutates layout mid-test (e.g. the root font size): a real
 *  observation would otherwise deliver the fixture's actual width right after the synthetic one and
 *  overwrite the state under assertion -- and re-entrant real deliveries surface as the browser's
 *  "ResizeObserver loop completed with undelivered notifications" error. */
export function installResizeObserverSpy({
  inert = false,
}: { inert?: boolean } = {}): {
  callbacks: ResizeObserverCallback[];
  restore: () => void;
} {
  const callbacks: ResizeObserverCallback[] = [];
  const OriginalRO = window.ResizeObserver;
  class SpyResizeObserver extends OriginalRO {
    constructor(callback: ResizeObserverCallback) {
      super(callback);
      callbacks.push(callback);
    }
    override observe(target: Element, options?: ResizeObserverOptions): void {
      if (!inert) super.observe(target, options);
    }
  }
  (
    window as unknown as { ResizeObserver: typeof ResizeObserver }
  ).ResizeObserver = SpyResizeObserver;
  return {
    callbacks,
    restore: () => {
      (
        window as unknown as { ResizeObserver: typeof ResizeObserver }
      ).ResizeObserver = OriginalRO;
    },
  };
}
