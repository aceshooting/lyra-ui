import { isHtmlElement } from '../../../internal/dom-guards.js';
import type { SubmenuPanel } from '../../../internal/menu-shared.js';
import { tag } from '../../../internal/prefix.js';
import { localNameOf } from '../../../internal/safe-dom-read.js';
import { slotConsumerNodes } from '../../../internal/slot-content.js';

type SubmenuAssignment = { kind: 'panel'; panel: SubmenuPanel } | { kind: 'items' };

/** A request listener can change the assignment before slotchange, or insert a row that
 * hasn't rendered its slot yet. An authored panel takes precedence over direct items,
 * even while its custom element definition is pending. */
export function assignedSubmenu(
  item: HTMLElement,
  slot = item.shadowRoot?.querySelector<HTMLSlotElement>('slot[name="submenu"]'),
): SubmenuAssignment | undefined {
  const assigned = slot?.assignedElements({ flatten: true }) ?? slotConsumerNodes(item, 'submenu');
  let hasItems = false;
  for (const element of assigned) {
    if (!isHtmlElement(element)) continue;
    const name = localNameOf(element);
    if (name === tag('menu')) return { kind: 'panel', panel: element as SubmenuPanel };
    if (name === tag('menu-item') || name === tag('dropdown-item')) hasItems = true;
  }
  return hasItems ? { kind: 'items' } : undefined;
}
