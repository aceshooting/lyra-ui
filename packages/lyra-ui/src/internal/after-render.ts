import type { ReactiveController, ReactiveControllerHost } from 'lit';

interface RenderHost extends ReactiveControllerHost {
  readonly hasUpdated: boolean;
  readonly isUpdatePending: boolean;
}

/**
 * Carries out scroll, focus and fit calls on a view that shows the data set before the call: at once
 * when nothing waits to render, and otherwise right after that render. Only the newest call waits:
 * another `run()`, `cancel()` or the removal of the host drops it.
 */
export class AfterRender implements ReactiveController {
  #waiting?: { readonly action: () => void; readonly dropped: (() => void) | undefined } | undefined;

  constructor(private readonly host: RenderHost) {
    host.addController(this);
  }

  /** `dropped` runs instead of `action` when the call is dropped, for a caller that returns a promise. */
  run(action: () => void, dropped?: () => void): void {
    this.cancel();
    if (this.host.hasUpdated && !this.host.isUpdatePending) action();
    else this.#waiting = { action, dropped };
  }

  cancel(): void {
    const waiting = this.#waiting;
    this.#waiting = undefined;
    waiting?.dropped?.();
  }

  hostUpdated(): void {
    const waiting = this.#waiting;
    if (!waiting) return;
    // The host's own `updated()` comes first. It can set newer data, which has to render as well.
    queueMicrotask(() => {
      if (waiting !== this.#waiting || this.host.isUpdatePending) return;
      this.#waiting = undefined;
      waiting.action();
    });
  }

  hostDisconnected(): void {
    this.cancel();
  }
}
