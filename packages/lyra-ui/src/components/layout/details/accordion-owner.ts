import type {
  AccordionItemOwnerContext,
  AccordionItemOwnerHost,
  AccordionItemTransitionSource,
} from './accordion-types.js';

export type {
  AccordionItemOwnerContext,
  AccordionItemTransitionSource,
} from './accordion-types.js';

const owners = new WeakMap<object, unknown>();
type AccordionStateController = (expanded: boolean, announce: boolean, preflight?: () => boolean) => Promise<void>;
const stateControllers = new WeakMap<object, AccordionStateController>();

/** An item element that has not upgraded yet carries no `requestUpdate()`; it renders the bound
 *  context once it upgrades. */
function requestItemUpdate(item: AccordionItemOwnerHost): void {
  if (typeof (item as Partial<AccordionItemOwnerHost>).requestUpdate === 'function') item.requestUpdate();
}

function ownerContext<TItem extends AccordionItemOwnerHost, TOwner extends object>(
  item: TItem
): AccordionItemOwnerContext<TItem, TOwner> | undefined {
  return owners.get(item) as
    | AccordionItemOwnerContext<TItem, TOwner>
    | undefined;
}

export function registerAccordionItemStateController<
  TItem extends AccordionItemOwnerHost
>(
  item: TItem,
  controller: AccordionStateController
): void {
  stateControllers.set(item, controller);
  // An owner that bound this element before it upgraded reconciled it from markup alone; let it
  // reconcile again now that the item's own state exists.
  ownerContext<TItem, object>(item)?.stateChanged(item, true);
}

export function applyAccordionItemOwnerState<
  TItem extends AccordionItemOwnerHost
>(
  item: TItem,
  expanded: boolean,
  announce: boolean,
  preflight?: () => boolean
): Promise<void> {
  return stateControllers.get(item)?.(expanded, announce, preflight) ?? Promise.resolve();
}

export function bindAccordionItemOwner<
  TItem extends AccordionItemOwnerHost,
  TOwner extends object
>(
  item: TItem,
  context: AccordionItemOwnerContext<TItem, TOwner>
): void {
  owners.set(item, context);
  requestItemUpdate(item);
}

export function releaseAccordionItemOwner<
  TItem extends AccordionItemOwnerHost,
  TOwner extends object
>(
  item: TItem,
  owner: TOwner
): void {
  if (ownerContext<TItem, TOwner>(item)?.owner !== owner) return;
  owners.delete(item);
  requestItemUpdate(item);
}

export function accordionItemOwnerContext<TItem extends AccordionItemOwnerHost>(
  item: TItem
): AccordionItemOwnerContext<TItem> | undefined {
  return ownerContext<TItem, object>(item);
}

export function requestAccordionItemTransition<
  TItem extends AccordionItemOwnerHost
>(
  item: TItem,
  expanded: boolean,
  source: AccordionItemTransitionSource,
  superseded?: () => boolean
): boolean | undefined {
  return ownerContext<TItem, object>(item)?.requestTransition(
    item,
    expanded,
    source,
    superseded
  );
}

export function notifyAccordionItemTransitionSettled<
  TItem extends AccordionItemOwnerHost
>(
  item: TItem,
  expanded: boolean
): void {
  ownerContext<TItem, object>(item)?.transitionSettled(item, expanded);
}

export function notifyAccordionItemStateChanged<
  TItem extends AccordionItemOwnerHost
>(item: TItem): void {
  ownerContext<TItem, object>(item)?.stateChanged(item);
}
