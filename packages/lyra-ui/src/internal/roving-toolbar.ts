import { resolveListMove } from './list-navigation.js';
import { composedParentElement } from './active-element.js';
import { getRootNodeOf, localNameOf, parentElementOf } from './safe-dom-read.js';
import { leaseTabIndex, type TabIndexLease } from './tab-index-lease.js';

/** Resolves the next stop in a horizontal toolbar without owning its focus policy. */
export class RovingToolbarController {
  move(
    event: KeyboardEvent,
    count: number,
    current: number,
    direction: 'ltr' | 'rtl',
    isAvailable?: (index: number) => boolean,
  ): number | null {
    if (event.defaultPrevented) return null;
    return resolveListMove(event, { count, current, direction, orientation: 'horizontal', isAvailable });
  }
}

export { leaseTabIndex, type TabIndexLease };

/** The tabindex of the stops that a toolbar manages without a toolbar action of their own. */
export class ManagedToolbarStops {
  readonly #leases = new Map<HTMLElement, TabIndexLease>();

  /** Makes `stops[active]` the tab stop and gives back the elements that are no stops any more. */
  assign(stops: readonly HTMLElement[], active: number): void {
    const next = new Set(stops);
    for (const [stop, lease] of [...this.#leases]) {
      if (next.has(stop)) continue;
      lease.release();
      this.#leases.delete(stop);
    }
    stops.forEach((stop, index) => {
      let lease = this.#leases.get(stop);
      if (!lease) this.#leases.set(stop, lease = leaseTabIndex());
      lease.set(stop, index === active ? 0 : -1);
    });
  }

  release(): void {
    for (const lease of this.#leases.values()) lease.release();
    this.#leases.clear();
  }

  /** Whether the author gave `element` a tabindex, whatever a toolbar has written. */
  hasAuthored(element: HTMLElement): boolean {
    return this.#leases.get(element)?.hasAuthored(element) ?? element.hasAttribute('tabindex');
  }
}

/** The shadow roots between `host` and its `stops`, where a change can add or remove a stop too. */
export function stopRoots(host: HTMLElement, stops: Iterable<Element>): Set<Node> {
  const roots = new Set<Node>();
  for (const stop of stops) {
    for (let current: Element | null = stop; current && current !== host; current = composedParentElement(current)) {
      const root = getRootNodeOf(current);
      if (root.nodeType === 11 && 'host' in root) roots.add(root);
    }
  }
  return roots;
}

const STOP_CHANGES: MutationObserverInit = {
  attributes: true,
  attributeOldValue: true,
  attributeFilter: [
    'aria-disabled',
    'aria-hidden',
    'contenteditable',
    'controls',
    'disabled',
    'hidden',
    'href',
    'inert',
    'open',
    'role',
    'tabindex',
    'type',
  ],
  childList: true,
  subtree: true,
};

/** Observes every attribute and subtree change below `roots` that can add or remove a toolbar stop,
 *  and the fieldsets around them, which disable slotted controls without changing the controls. */
export function observeStopChanges(observer: MutationObserver, roots: Iterable<Node>): void {
  const observed = new Set(roots);
  for (const root of observed) observer.observe(root, STOP_CHANGES);
  for (const root of [...observed]) {
    for (let parent = parentElementOf(root); parent; parent = parentElementOf(parent)) {
      if (localNameOf(parent) !== 'fieldset' || observed.has(parent)) continue;
      observed.add(parent);
      observer.observe(parent, { attributes: true, attributeFilter: ['disabled'] });
    }
  }
}
