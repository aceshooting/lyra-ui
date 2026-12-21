import type { LyraSplitPanel } from '../src/components/lr-split-panel.js';

export function divider(element: LyraSplitPanel): HTMLElement {
  return element.shadowRoot!.querySelector('[part~="divider"]') as HTMLElement;
}

export function base(element: LyraSplitPanel): HTMLElement {
  return element.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
}

export function keydown(element: LyraSplitPanel, key: string): void {
  divider(element).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

export function pointer(element: EventTarget, type: string, pointerId: number, x: number, y = 0): void {
  element.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      button: 0,
      clientX: x,
      clientY: y,
      pointerId,
    }),
  );
}

export function installResizeObserverStub(): {
  callbacks: ResizeObserverCallback[];
  observed: Element[];
  restore(): void;
} {
  const OriginalResizeObserver = window.ResizeObserver;
  const callbacks: ResizeObserverCallback[] = [];
  const observed: Element[] = [];
  class StubResizeObserver implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      callbacks.push(callback);
    }
    observe(target: Element): void {
      observed.push(target);
    }
    unobserve(): void {}
    disconnect(): void {}
  }
  window.ResizeObserver = StubResizeObserver;
  return {
    callbacks,
    observed,
    restore(): void {
      window.ResizeObserver = OriginalResizeObserver;
    },
  };
}
