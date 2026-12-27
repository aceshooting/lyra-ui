import { composedParentElement } from '../../../internal/active-element.js';
import { finiteAdd } from '../../../internal/numbers.js';
import { contentInlineSize, isWindowScroller, paddingSum, type VirtualListScroll } from './virtual-list-scroll.js';

export interface VirtualListViewportHost extends HTMLElement {
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly scrollContainer: HTMLElement | undefined;
}

export interface VirtualListViewportDeps {
  /** Returns a check that work started now still belongs to the same connection and document. */
  readonly currentWork: () => () => boolean;
  /** Whether the number of columns depends on the width. */
  readonly tracksWidth: () => boolean;
  readonly width: () => number;
  readonly onWidth: (width: number) => void;
  readonly height: () => number;
  readonly onHeight: (height: number) => void;
  readonly beginResizeDelivery: () => void;
  readonly syncMetrics: () => void;
  /** Runs before the listeners of the scroller that is left are removed. */
  readonly onDetach: () => void;
  readonly onScroll: (event: Event) => void;
  readonly onUserScrollIntent: (event: Event) => void;
  readonly onFocusIn: (event: Event) => void;
}

/** Watches the scroller of `<lr-virtual-list>`, its own or an outer one: size, position and input. */
export class VirtualListViewportWatch {
  #resizeObserver?: ResizeObserver | undefined;
  #styleObserver?: MutationObserver | undefined;
  #scrollTarget?: EventTarget | undefined;
  #windowTarget?: Window | undefined;
  /** A width that is applied together with the row heights measured at it. */
  #pendingWidth?: number | undefined;

  constructor(
    private readonly host: VirtualListViewportHost,
    private readonly geometry: VirtualListScroll,
    private readonly deps: VirtualListViewportDeps,
  ) {}

  #invalidateGeometry = (): void => {
    this.geometry.invalidateGeometry();
    if (this.host.isConnected) this.deps.syncMetrics();
  };

  get widthChanging(): boolean {
    return this.#pendingWidth !== undefined && this.#pendingWidth !== this.deps.width();
  }

  takePendingWidth(): number | undefined {
    const width = this.#pendingWidth;
    this.#pendingWidth = undefined;
    return width;
  }

  attach(): void {
    const base = this.host.scrollContainer;
    const ownerWindow = this.host.ownerDocument.defaultView;
    if (!base || !this.host.isConnected || !ownerWindow) return;
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = undefined;
    this.detach();
    const external = this.geometry.externalScroller;
    if (external && ownerWindow.MutationObserver) {
      const observer = new ownerWindow.MutationObserver(this.#invalidateGeometry);
      for (let ancestor: Element | null = this.host; ancestor; ancestor = composedParentElement(ancestor)) {
        observer.observe(ancestor, { attributes: true, attributeFilter: ['style', 'class'] });
      }
      this.#styleObserver = observer;
    }
    const scrollTarget: EventTarget = external ?? base;
    const isCurrent = this.deps.currentWork();
    const ResizeObserverCtor = ownerWindow.ResizeObserver;
    if (ResizeObserverCtor) {
      const observer = new ResizeObserverCtor((entries) => {
        if (
          this.#resizeObserver !== observer ||
          this.#scrollTarget !== scrollTarget ||
          !isCurrent()
        ) {
          return;
        }
        const baseEntry = entries.find((entry) => entry.target === base);
        const trackWidth = this.deps.tracksWidth();
        if (external) {
          this.deps.beginResizeDelivery();
          if (baseEntry && trackWidth) this.#pendingWidth = baseEntry.contentRect.width;
          this.geometry.invalidateGeometry();
          this.deps.syncMetrics();
          return;
        }
        if (!baseEntry) return;
        const height = finiteAdd(baseEntry.contentRect.height, paddingSum(base, 'block'));
        const widthChanged = trackWidth && this.deps.width() !== baseEntry.contentRect.width;
        if (widthChanged || this.deps.height() !== height) {
          this.deps.beginResizeDelivery();
          if (widthChanged) this.#pendingWidth = baseEntry.contentRect.width;
          if (this.deps.height() !== height) this.deps.onHeight(height);
        }
      });
      this.#resizeObserver = observer;
      observer.observe(base);
      if (external && !isWindowScroller(external)) observer.observe(external);
    }
    scrollTarget.addEventListener('scroll', this.deps.onScroll, { passive: true });
    scrollTarget.addEventListener('wheel', this.deps.onUserScrollIntent, { passive: true });
    scrollTarget.addEventListener('pointerdown', this.deps.onUserScrollIntent, { passive: true });
    scrollTarget.addEventListener('touchstart', this.deps.onUserScrollIntent, { passive: true });
    scrollTarget.addEventListener('keydown', this.deps.onUserScrollIntent);
    this.host.renderRoot.addEventListener('focusin', this.deps.onFocusIn);
    this.#scrollTarget = scrollTarget;
    if (external && isWindowScroller(external)) {
      external.addEventListener('resize', this.#invalidateGeometry, { passive: true });
      this.#windowTarget = external;
    }
    ownerWindow.queueMicrotask(() => {
      if (
        this.#scrollTarget !== scrollTarget ||
        this.host.scrollContainer !== base ||
        !isCurrent()
      ) {
        return;
      }
      if (this.deps.tracksWidth()) this.deps.onWidth(contentInlineSize(base));
      this.deps.syncMetrics();
    });
  }

  /** Removes the listeners. The resize observer stays until `reset()` or the next `attach()`. */
  detach(): void {
    this.deps.onDetach();
    this.geometry.clearRounding();
    this.#styleObserver?.disconnect();
    this.#styleObserver = undefined;
    this.geometry.invalidateGeometry();
    const viewportTarget = this.#windowTarget;
    if (viewportTarget) {
      viewportTarget.removeEventListener('resize', this.#invalidateGeometry);
      this.#windowTarget = undefined;
    }
    const target = this.#scrollTarget;
    if (!target) return;
    this.host.renderRoot.removeEventListener('focusin', this.deps.onFocusIn);
    target.removeEventListener('scroll', this.deps.onScroll);
    target.removeEventListener('wheel', this.deps.onUserScrollIntent);
    target.removeEventListener('pointerdown', this.deps.onUserScrollIntent);
    target.removeEventListener('touchstart', this.deps.onUserScrollIntent);
    target.removeEventListener('keydown', this.deps.onUserScrollIntent);
  }

  /** Stops watching and forgets the scroller, for a list that leaves its document. */
  reset(): void {
    this.#pendingWidth = undefined;
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = undefined;
    this.detach();
    this.#scrollTarget = undefined;
  }
}
