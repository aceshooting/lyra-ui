import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { assignedConsumerNodes, isSlotElement, slotContentKindOf, type SlotContentKind } from './slot-content.js';
import { HostChildrenObserver } from './owned-observer.js';
import { SEED_FIRST_RENDER_STATE, SLOT_PRESENCE_UNRESOLVED } from './lyra-element.js';
import { requestContextUpdate } from './context-update.js';

type SlotPresenceHost = ReactiveControllerHost &
  Element & {
    readonly renderRoot?: EventTarget & ParentNode;
    readonly hasUpdated?: boolean;
    [SEED_FIRST_RENDER_STATE]?: (seed: () => void) => void;
    [SLOT_PRESENCE_UNRESOLVED]?: () => boolean;
  };

/**
 * Tracks whether each light-DOM slot carries meaningful consumer content.
 *
 * Presence is seeded directly from the host's children during connection, before Lit's first
 * render, so declarative labels/adornments never flash through an empty state while waiting for
 * `slotchange`. After render, one delegated listener on the render root keeps every slot name in
 * sync. Reading light DOM also excludes a `<slot>` element's fallback children: fallback is
 * component chrome, not consumer-provided slot presence.
 *
 * The controller intentionally answers only the generic presence question. Components whose
 * default slot is an option/item collection keep their specialized assigned-element handler for
 * identity, ordering, and mutation semantics. Conditional passthrough slots may opt into
 * light-DOM observation so new content is discovered before their internal slot is mounted.
 */
export class SlotPresenceController implements ReactiveController {
  readonly #presence = new Map<string, SlotContentKind>();
  #listeningRoot?: EventTarget;
  #reconcileQueued = false;
  #connected = false;

  constructor(
    private readonly host: SlotPresenceHost,
    options: { observeLightDom?: boolean } = {},
  ) {
    host.addController(this);
    if (options.observeLightDom) {
      new HostChildrenObserver(host as ReactiveControllerHost & HTMLElement, {
        subtree: true,
        attributeFilter: ['slot'],
        onChange: () => this.#seedAvailablePresence(true),
      });
    }
  }

  /** Whether the named slot has real content. Omit `name` for the default slot. */
  has(name = ''): boolean {
    return (this.#presence.get(name) ?? 0) > 0 ||
      (this.host[SLOT_PRESENCE_UNRESOLVED]?.() ?? false);
  }

  /** Presence without the server-render override of {@link has}: false until the browser has
   *  resolved the slot. Use it where absence renders fallback content, which must stay in the
   *  server markup rather than be hidden behind content that may not exist. */
  hasResolved(name = ''): boolean {
    return (this.#presence.get(name) ?? 0) > 0;
  }

  /**
   * Whether the named slot's content carries no text: absent, or only textless elements such as
   * icons and images. A start/end adornment like that keeps its size instead of shrinking with a
   * text one.
   */
  textless(name = ''): boolean {
    return this.#presence.get(name) !== 1;
  }

  hostConnected(): void {
    this.#connected = true;
    const seed = (): void => this.#seedAvailablePresence(true);
    if (this.host[SEED_FIRST_RENDER_STATE]) this.host[SEED_FIRST_RENDER_STATE](seed);
    else seed();
    this.#listen();
  }

  hostUpdate(): void {
    // Covers children appended while disconnected before the first/reconnect update, and any SSR
    // adapter that renders without delivering a browser `slotchange` event.
    // This runs before render, so the new map participates in the update already in progress and
    // must not schedule a redundant Lit update from inside the current cycle.
    const seed = (): void => this.#seedAvailablePresence(false);
    if (this.host[SEED_FIRST_RENDER_STATE]) this.host[SEED_FIRST_RENDER_STATE](seed);
    else seed();
  }

  hostUpdated(): void {
    this.#listen();
    // A host with no children and no recorded content has nothing to reconcile; a later child
    // fires `slotchange`, which queues the reconciliation itself.
    if (this.#childless() && !this.#anyPresent()) return;
    this.#queueRenderedSlotReconciliation();
  }

  #childless(): boolean {
    return typeof Node !== 'undefined' && 'firstChild' in this.host && this.host.firstChild === null;
  }

  #anyPresent(): boolean {
    for (const kind of this.#presence.values()) if (kind !== 0) return true;
    return false;
  }

  hostDisconnected(): void {
    this.#connected = false;
    this.#stopListening();
  }

  readonly #onSlotChange = (): void => {
    // Slot assignment can move one node between two names, so reseed every light-DOM group instead
    // of trusting only event.target.name. The number of direct children on presence-driven
    // controls is small, and this keeps both sides of a reassignment correct after one event.
    this.#queueRenderedSlotReconciliation();
  };

  #queueRenderedSlotReconciliation(): void {
    if (this.#reconcileQueued) return;
    this.#reconcileQueued = true;
    // ReactiveElement invokes controller hostUpdated callbacks before its change-in-update check.
    // A synchronous requestUpdate here therefore warns even though native slot assignment can only
    // be sampled after render. The next microtask is past that check, and for a slotchange listener
    // it runs before the waiting test/consumer continuation observes the corrective update promise.
    queueMicrotask(() => {
      this.#reconcileQueued = false;
      if (!this.#connected) return;
      const seed = (): void => this.#seedRenderedSlots(true);
      if (this.host[SEED_FIRST_RENDER_STATE]) this.host[SEED_FIRST_RENDER_STATE](seed);
      else seed();
    });
  }

  #listen(): void {
    const root = this.host.renderRoot;
    if (!root || typeof root.addEventListener !== 'function' || root === this.#listeningRoot) return;
    this.#stopListening();
    root.addEventListener('slotchange', this.#onSlotChange, true);
    this.#listeningRoot = root;
  }

  #stopListening(): void {
    this.#listeningRoot?.removeEventListener('slotchange', this.#onSlotChange, true);
    this.#listeningRoot = undefined;
  }

  #seedLightDom(requestUpdate: boolean): void {
    this.#seedHostChildren(false, requestUpdate);
  }

  #seedRenderedSlots(requestUpdate: boolean): void {
    this.#seedHostChildren(true, requestUpdate);
  }

  #seedHostChildren(expandForwardingSlots: boolean, requestUpdate: boolean): void {
    // `Node` and even `childNodes` can be absent in server-only adapters. In that environment the
    // safe pre-hydration answer is false; a browser reconnect seeds the real light DOM later.
    if (typeof Node === 'undefined' || !('childNodes' in this.host)) return;
    if (this.#childless()) {
      for (const name of [...this.#presence.keys()]) this.#setPresence(name, 0, requestUpdate);
      return;
    }

    const groups = new Map<string, Node[]>();
    for (const node of Array.from(this.host.childNodes)) {
      const name =
        node.nodeType === Node.ELEMENT_NODE ? ((node as Element).getAttribute('slot') ?? '') : '';
      let nodes = groups.get(name);
      if (!nodes) {
        nodes = [];
        groups.set(name, nodes);
      }
      if (expandForwardingSlots && isSlotElement(node)) {
        nodes.push(...assignedConsumerNodes(node));
      } else {
        nodes.push(node);
      }
    }

    // Retain old names in the pass so removing the final node from a slot flips it back to false.
    const names = new Set([...this.#presence.keys(), ...groups.keys()]);
    for (const name of names) {
      this.#setPresence(name, slotContentKindOf(groups.get(name) ?? []), requestUpdate);
    }
  }

  #seedAvailablePresence(requestUpdate: boolean): void {
    // Before the first render there are no component-owned slots to resolve. Once a render root
    // exists, its native assignment is authoritative, including forwarding slots whose direct
    // light-DOM node is merely plumbing rather than real consumer content.
    if (this.host.hasUpdated) this.#seedRenderedSlots(requestUpdate);
    else this.#seedLightDom(requestUpdate);
  }

  #setPresence(name: string, present: SlotContentKind, requestUpdate: boolean): void {
    if (present === (this.#presence.get(name) ?? 0)) return;
    this.#presence.set(name, present);
    if (requestUpdate) requestContextUpdate(this.host);
  }
}
