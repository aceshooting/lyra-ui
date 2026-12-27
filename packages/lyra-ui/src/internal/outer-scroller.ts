import { composedParentElement } from './active-element.js';

/** Keeps `scrollElement` of a list on the ancestor that scrolls it, or on the window. */
export class OuterScroller {
  private resizes?: ResizeObserver;
  private readonly observed = new Set<Element>();
  private list?: HTMLElement & { scrollElement?: Element | Window | null };
  private frame?: number;
  private frameView?: Window;

  follow(list: NonNullable<typeof this.list>): void {
    this.list = list;
    this.update();
  }

  disconnect(): void {
    this.cancelFrame();
    this.resizes?.disconnect();
    this.resizes = undefined;
    this.observed.clear();
    this.list = undefined;
  }

  private cancelFrame(): void {
    if (this.frame === undefined) return;
    this.frameView?.cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.frameView = undefined;
  }

  // Defer observer-driven updates to the next animation frame so observing a shallower ancestor
  // or updating `scrollElement` never triggers a same-frame ResizeObserver loop error.
  private readonly onResize = (): void => {
    if (this.frame !== undefined) return;
    const view = this.list?.ownerDocument?.defaultView;
    if (!view) return;
    if (typeof view.requestAnimationFrame !== 'function') {
      this.update();
      return;
    }
    this.frameView = view;
    this.frame = view.requestAnimationFrame(() => {
      this.frame = undefined;
      this.frameView = undefined;
      this.update();
    });
  };

  private readonly update = (): void => {
    this.cancelFrame();
    const { list } = this;
    const doc = list?.ownerDocument;
    const view = doc?.defaultView;
    if (!list?.isConnected || !doc || !view) return;
    // Keep the last bound scrollElement while the list has no layout box, and ensure the list is
    // observed so an initially hidden list binds once it becomes visible.
    if (list.getClientRects().length === 0) {
      if (view.ResizeObserver && !this.observed.has(list)) {
        this.resizes ??= new view.ResizeObserver(this.onResize);
        this.resizes.observe(list);
        this.observed.add(list);
      }
      return;
    }
    let scroller: Element | Window = view;
    const next = new Set<Element>([list]);
    for (let element = composedParentElement(list); element; element = composedParentElement(element)) {
      if (element === doc.body || element === doc.documentElement) break;
      const overflow = view.getComputedStyle(element).overflowY;
      if (overflow !== 'auto' && overflow !== 'scroll' && overflow !== 'overlay') continue;
      next.add(element);
      // An overflow box that grows with its content never scrolls; an ancestor of it does.
      if (element.scrollHeight - element.clientHeight > 1) { scroller = element; break; }
    }
    if (list.scrollElement !== scroller) list.scrollElement = scroller;
    if (!view.ResizeObserver) return;
    this.resizes ??= new view.ResizeObserver(this.onResize);
    for (const element of this.observed) {
      if (next.has(element)) continue;
      this.resizes.unobserve(element);
      this.observed.delete(element);
    }
    for (const element of next) {
      if (this.observed.has(element)) continue;
      this.resizes.observe(element);
      this.observed.add(element);
    }
  };
}
