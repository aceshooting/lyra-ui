

export function mockWidth(el: HTMLElement, width: number): void {
  Object.defineProperty(el, "clientWidth", {
    value: width,
    configurable: true,
  });
}

export function pointerDown(el: HTMLElement, pointerId: number, x: number) {
  el.dispatchEvent(
    new PointerEvent("pointerdown", { pointerId, clientX: x, bubbles: true })
  );
}

export function pointerMove(pointerId: number, x: number) {
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId, clientX: x })
  );
}

/** Supplies only the explicit measurements a test fires. A real observer would contradict a
 *  synthetic width or mocked geometry, racing state assertions and responsive layout changes.
 *  Native allocation and observer lifecycle contracts have separate rendered tests. Restore in
 *  a finally block so later native-observer fixtures retain the browser constructor. */
export function installStubResizeObserver(): {
  callbacks: ResizeObserverCallback[];
  restore: () => void;
} {
  const callbacks: ResizeObserverCallback[] = [];
  const OriginalRO = window.ResizeObserver;
  class StubResizeObserver implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      callbacks.push(callback);
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  (
    window as unknown as { ResizeObserver: typeof ResizeObserver }
  ).ResizeObserver = StubResizeObserver;
  return {
    callbacks,
    restore: () => {
      (
        window as unknown as { ResizeObserver: typeof ResizeObserver }
      ).ResizeObserver = OriginalRO;
    },
  };
}

export function fireCollapseResize(
  callback: ResizeObserverCallback,
  width: number
): void {
  callback(
    [
      {
        contentBoxSize: [{ inlineSize: width, blockSize: 0 }],
      } as unknown as ResizeObserverEntry,
    ],
    {} as ResizeObserver
  );
}

/** Spies on native observation for fixtures whose synthetic width matches their actual allocation.
 *  This preserves real delivery and reconnect behavior. Use installStubResizeObserver() when a
 *  test deliberately supplies a width or geometry that differs from the rendered fixture. */
export function installResizeObserverSpy(): {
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
