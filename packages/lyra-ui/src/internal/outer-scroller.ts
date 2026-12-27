import { composedParentElement } from './active-element.js';

/** Keeps `scrollElement` of a list on the ancestor that scrolls it, or on the window. */
export class OuterScroller {
  private resizes?: ResizeObserver;
  private readonly observed = new Set<Element>();
  private list?: HTMLElement & { scrollElement?: Element | Window | null };

  follow(list: NonNullable<typeof this.list>): void {
    this.list = list;
    this.update();
  }

  disconnect(): void {
    this.resizes?.disconnect();
    this.resizes = undefined;
    this.observed.clear();
    this.list = undefined;
  }

  private readonly update = (): void => {
    const { list } = this;
    const doc = list?.ownerDocument;
    const view = doc?.defaultView;
    if (!list?.isConnected || !doc || !view) return;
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
    list.scrollElement = scroller;
    if (!view.ResizeObserver) return;
    this.resizes ??= new view.ResizeObserver(this.update);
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
