import { isServer, type ReactiveController, type ReactiveControllerHost } from 'lit';
import { sameNodes } from './composed-tree.js';
import { OwnedMutationObserver } from './owned-observer.js';
import { attributeOf, firstElementChildOf, localNameOf, nextElementSiblingOf } from './safe-dom-read.js';

const EMPTY_ELEMENTS: readonly Element[] = [];

/**
 * Whether an element carries its own heading semantics: a native `h1`-`h6`, or an explicit
 * `role="heading"` as the first (effective) role token.
 */
export function hasHeadingSemantics(element: Element): boolean {
  if (/^h[1-6]$/.test(localNameOf(element))) return true;
  return (attributeOf(element, 'role') ?? '').trim().split(/\s+/)[0]?.toLowerCase() === 'heading';
}

function readSlottedElements(host: HTMLElement, slotName: string): readonly Element[] {
  if (isServer) return EMPTY_ELEMENTS;
  let direct: Element[] | undefined;
  for (let child = firstElementChildOf(host); child; child = nextElementSiblingOf(child)) {
    if (attributeOf(child, 'slot') === slotName) (direct ??= []).push(child);
  }
  if (!direct) return EMPTY_ELEMENTS;
  const slot = host.shadowRoot?.querySelector<HTMLSlotElement>(`slot[name="${slotName}"]`);
  return slot ? slot.assignedElements({ flatten: true }) : direct;
}

/**
 * The elements assigned to the host's named slot, flattened through forwarding slots. Before the
 * first render the slot does not exist yet, so the host's own direct children carrying that `slot`
 * attribute stand in; a server render has no light DOM to read and reports none.
 */
export function slottedElements(host: HTMLElement, slotName: string): Element[] {
  const elements = readSlottedElements(host, slotName);
  return elements === EMPTY_ELEMENTS ? [] : [...elements];
}

/**
 * Whether the host's named slot holds an element with its own heading semantics. A component that
 * wraps that slot in a `role="heading"` element drops the wrapper's role and level while this is
 * true, so a slotted heading is never nested inside a second heading.
 */
export function slotHoldsHeading(host: HTMLElement, slotName: string): boolean {
  return readSlottedElements(host, slotName).some(hasHeadingSemantics);
}

/**
 * Calls `onChange` when a `role` changes in place on an element in the host's named slot, which fires
 * no `slotchange`, and once per reconnect. The host calls `sync()` from that slot's `slotchange`.
 */
export class SlottedRoleObserver implements ReactiveController {
  private readonly observer: OwnedMutationObserver;
  private observed: readonly Element[] = [];

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement & { readonly hasUpdated: boolean },
    private readonly slotName: string,
    private readonly onChange: () => void,
  ) {
    this.observer = new OwnedMutationObserver(host, () => this.onChange());
    host.addController(this);
  }

  sync(): void {
    if (!this.host.isConnected) return;
    const elements = readSlottedElements(this.host, this.slotName);
    if (sameNodes(elements, this.observed)) return;
    this.observed = elements;
    this.observer.clear();
    for (const element of elements) this.observer.observe(element, { attributes: true, attributeFilter: ['role'] });
  }

  hostConnected(): void {
    if (!this.host.hasUpdated) return;
    this.sync();
    this.onChange();
  }

  hostUpdated(): void {
    this.sync();
  }

  hostDisconnected(): void {
    this.observer.clear();
    this.observed = [];
  }
}
