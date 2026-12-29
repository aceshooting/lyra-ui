import { resolveListMove } from './list-navigation.js';
import { localNameOf, parentElementOf } from './safe-dom-read.js';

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

export { leaseTabIndex, type TabIndexLease } from './tab-index-lease.js';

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
