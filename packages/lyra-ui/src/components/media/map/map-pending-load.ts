/**
 * Detachable subscriptions to shared or long-lived promises (optional peer and on-demand runtime
 * loaders). Only one native `.then()` reaction is attached per pending promise across all map
 * instances; cancelling removes the caller's slot and clears its callbacks immediately so a
 * disconnected `<lr-map>` and its shadow DOM can be garbage-collected before a slow or stalled
 * import settles.
 */
interface PromiseObserverSlot<T> {
  onFulfilled?: ((value: T) => void) | undefined;
  onRejected?: ((reason: unknown) => void) | undefined;
}

const pendingObservers = new WeakMap<object, Set<PromiseObserverSlot<unknown>>>();

function reportSubscriberError(error: unknown): void {
  if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
}

function subscribePromise<T>(
  promise: PromiseLike<T>,
  slot: PromiseObserverSlot<T>,
): Set<PromiseObserverSlot<unknown>> {
  const key = promise as unknown as object;
  let slots = pendingObservers.get(key);
  if (!slots) {
    slots = new Set();
    pendingObservers.set(key, slots);
    const active = slots;
    const dispatch = (rejected: boolean, value: unknown): void => {
      if (pendingObservers.get(key) === active) pendingObservers.delete(key);
      const snapshot = [...active];
      active.clear();
      for (const entry of snapshot) {
        const callback = rejected ? entry.onRejected : entry.onFulfilled;
        entry.onFulfilled = undefined;
        entry.onRejected = undefined;
        if (!callback) continue;
        try {
          callback(value);
        } catch (error) {
          reportSubscriberError(error);
        }
      }
    };
    void Promise.resolve(promise).then(
      (value) => dispatch(false, value),
      (reason: unknown) => dispatch(true, reason),
    );
  }
  slots.add(slot as PromiseObserverSlot<unknown>);
  return slots;
}

/**
 * Observes `promise` through a detachable slot. Calling the returned cancel function clears both
 * callbacks and removes the slot from the shared pending set immediately.
 * @internal
 */
export function observePromise<T>(
  promise: PromiseLike<T>,
  onFulfilled: (value: T) => void,
  onRejected?: (reason: unknown) => void,
): () => void {
  const slot: PromiseObserverSlot<T> = { onFulfilled, onRejected };
  const slots = subscribePromise(promise, slot);
  return () => {
    slots.delete(slot as PromiseObserverSlot<unknown>);
    slot.onFulfilled = undefined;
    slot.onRejected = undefined;
  };
}

/** Returns the number of currently active detachable subscribers on `promise`. @internal */
export function pendingPromiseObserverCount(promise: PromiseLike<unknown>): number {
  return pendingObservers.get(promise as unknown as object)?.size ?? 0;
}

/**
 * Per-map tracker of in-flight shared promise observations. `cancelAll()` detaches every pending
 * callback on disconnect so no disconnected map remains reachable from module-level loader caches.
 */
export class PendingLoadTracker {
  readonly #cancels = new Set<() => void>();

  /** Number of currently active pending observations owned by this tracker. */
  get pendingCount(): number {
    return this.#cancels.size;
  }

  /** Subscribes to `promise` until it settles or this tracker cancels it. */
  observe<T>(
    promise: PromiseLike<T>,
    onFulfilled: (value: T) => void,
    onRejected?: (reason: unknown) => void,
    onCancel?: () => void,
  ): () => void {
    let active = true;
    let release: (() => void) | undefined;
    const cancel = (): void => {
      if (!active) return;
      active = false;
      this.#cancels.delete(cancel);
      release?.();
      release = undefined;
      onCancel?.();
    };
    this.#cancels.add(cancel);
    release = observePromise(
      promise,
      (value) => {
        active = false;
        this.#cancels.delete(cancel);
        release = undefined;
        onFulfilled(value);
      },
      (reason) => {
        active = false;
        this.#cancels.delete(cancel);
        release = undefined;
        onRejected?.(reason);
      },
    );
    return cancel;
  }

  /**
   * Like `observe()`, returning a promise that resolves once the callback runs OR when cancelled
   * (for readiness barriers and `trackFeatureLoad()`).
   */
  observeSettled<T>(
    promise: PromiseLike<T>,
    onFulfilled: (value: T) => void,
    onRejected?: (reason: unknown) => void,
    onCancel?: () => void,
  ): Promise<void> {
    return new Promise<void>((resolve) => {
      this.observe(
        promise,
        (value) => {
          try { onFulfilled(value); } finally { resolve(); }
        },
        (reason) => {
          try { onRejected?.(reason); } finally { resolve(); }
        },
        () => {
          try { onCancel?.(); } finally { resolve(); }
        },
      );
    });
  }

  /** Detaches every pending observation and runs any registered cancel cleanup. */
  cancelAll(): void {
    for (const cancel of [...this.#cancels]) cancel();
    this.#cancels.clear();
  }
}
