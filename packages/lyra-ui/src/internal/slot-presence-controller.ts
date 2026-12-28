import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { assignedConsumerNodes, isSlotElement, slotContentKindOf, type SlotContentKind } from './slot-content.js';
import { HostChildrenObserver, OwnedMutationObserver } from './owned-observer.js';
import { attributeOf, firstChildOf, nextSiblingOf, nodeTypeOf, textContentOf } from './safe-dom-read.js';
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
 * A text node that turns blank, or back, in place fires no `slotchange`: once a host has asked for its
 * default slot, the bare text there is observed. A host that asks {@link textless} about a slot also
 * hears when an element there gains or loses its text.
 */
export class SlotPresenceController implements ReactiveController {
  readonly #presence = new Map<string, SlotContentKind>();
  readonly #namedOnlyOption: boolean | (() => boolean);
  #readsDefault = false;
  #textlessNames?: Set<string>;
  #contentObserver?: OwnedMutationObserver;
  #listeningRoot?: EventTarget;
  #reconcileQueued = false;
  #connected = false;
  #seeded = false;
  #reconciled = false;
  #dirty = true;
  #sawForwardingSlot = false;
  #lastChildCount = -1;
  #lastFirstChild: ChildNode | null = null;
  #lastLastChild: ChildNode | null = null;

  constructor(
    private readonly host: SlotPresenceHost,
    options: { observeLightDom?: boolean; namedOnly?: boolean | (() => boolean) } = {},
  ) {
    this.#namedOnlyOption = options.namedOnly ?? false;
    host.addController(this);
    if (options.observeLightDom) {
      new HostChildrenObserver(host as ReactiveControllerHost & HTMLElement, {
        subtree: true,
        attributeFilter: ['slot'],
        onChange: () => {
          this.#dirty = true;
          this.#seedAvailablePresence(true);
        },
      });
    }
  }

  get #namedOnly(): boolean {
    return typeof this.#namedOnlyOption === 'function' ? this.#namedOnlyOption() : this.#namedOnlyOption;
  }

  /** The first question about the default slot queues the pass that observes its text. */
  #noteRead(name: string): void {
    if (name || this.#readsDefault) return;
    this.#readsDefault = true;
    this.#reconciled = false;
  }

  /** Whether the named slot has real content. Omit `name` for the default slot. */
  has(name = ''): boolean {
    this.#noteRead(name);
    return (this.#presence.get(name) ?? 0) > 0 ||
      (this.host[SLOT_PRESENCE_UNRESOLVED]?.() ?? false);
  }

  /** Makes the next host update read light DOM again. A host with its own child observer calls this
   *  for changes the cheap boundary check cannot see, such as a new `slot` on an existing child. */
  invalidate(): void {
    this.#dirty = true;
  }

  /** Presence without the server-render override of {@link has}: false until the browser has
   *  resolved the slot. Use it where absence renders fallback content, which must stay in the
   *  server markup rather than be hidden behind content that may not exist. */
  hasResolved(name = ''): boolean {
    this.#noteRead(name);
    return (this.#presence.get(name) ?? 0) > 0;
  }

  /**
   * Whether the named slot's content carries no text: absent, or only textless elements such as
   * icons and images. A start/end adornment like that keeps its size instead of shrinking with a
   * text one.
   */
  textless(name = ''): boolean {
    if (!this.#textlessNames?.has(name)) {
      (this.#textlessNames ??= new Set()).add(name);
      this.#reconciled = false;
    }
    return this.#presence.get(name) !== 1;
  }

  hostConnected(): void {
    this.#connected = true;
    this.#dirty = true;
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
    if (this.#isSteady()) return;
    const seed = (): void => this.#seedAvailablePresence(false);
    if (this.host[SEED_FIRST_RENDER_STATE]) this.host[SEED_FIRST_RENDER_STATE](seed);
    else seed();
  }

  hostUpdated(): void {
    this.#listen();
    // A host with no children and no recorded content has nothing to reconcile; a later child
    // fires `slotchange`, which queues the reconciliation itself.
    if (this.#childless() && !this.#anyPresent()) return;
    // Steady-state hosts without forwarding slots and unchanged light-DOM boundaries are kept in
    // sync by the delegated `slotchange` listener without re-scanning thousands of children.
    if (this.#reconciled && this.#isSteady() && this.#listeningRoot === this.host.renderRoot) return;
    this.#queueRenderedSlotReconciliation();
  }

  #isSteady(): boolean {
    if (!this.#seeded || this.#dirty || this.#sawForwardingSlot) return false;
    if (typeof Node === 'undefined' || !('childNodes' in this.host)) return false;
    return (
      this.host.childNodes.length === this.#lastChildCount &&
      this.host.firstChild === this.#lastFirstChild &&
      this.host.lastChild === this.#lastLastChild
    );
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
    this.#seeded = false;
    this.#reconciled = false;
    this.#dirty = true;
    this.#sawForwardingSlot = false;
    this.#lastChildCount = -1;
    this.#lastFirstChild = null;
    this.#lastLastChild = null;
    this.#contentObserver?.clear();
    this.#stopListening();
  }

  readonly #onSlotChange = (event: Event): void => {
    // Hosts that only query named slots ignore default-slot churn: moving a node out of a named
    // slot also fires `slotchange` on that named slot itself.
    if (
      this.#namedOnly &&
      !this.#sawForwardingSlot &&
      event.target &&
      isSlotElement(event.target as Node) &&
      (event.target as HTMLSlotElement).name === ''
    ) {
      return;
    }
    // Slot assignment can move one node between two names, so reseed every light-DOM group instead
    // of trusting only event.target.name.
    this.#reread();
  };

  readonly #reread = (): void => {
    this.#dirty = true;
    this.#queueRenderedSlotReconciliation();
  };

  #observeContent(nodes: readonly Node[]): void {
    this.#contentObserver?.clear();
    if (nodes.length === 0 || !this.#connected) return;
    this.#contentObserver ??= new OwnedMutationObserver(this.host, this.#reread);
    for (const node of nodes) this.#contentObserver.observe(node, { characterData: true, childList: true, subtree: true });
  }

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
      if (this.#reconciled && this.#isSteady()) return;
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
      this.#observeContent([]);
      for (const name of [...this.#presence.keys()]) this.#setPresence(name, 0, requestUpdate);
      this.#seeded = true;
      if (expandForwardingSlots || this.#namedOnly) this.#reconciled = true;
      this.#dirty = false;
      this.#sawForwardingSlot = false;
      this.#lastChildCount = 0;
      this.#lastFirstChild = null;
      this.#lastLastChild = null;
      return;
    }

    const kinds = new Map<string, SlotContentKind>();
    const watched: Node[] = [];
    let sawForwardingSlot = false;
    let childCount = 0;
    const namedOnly = this.#namedOnly;
    for (let node = this.host.firstChild; node; node = nextSiblingOf(node)) {
      childCount += 1;
      const nodeType = nodeTypeOf(node);
      if (namedOnly ? nodeType !== 1 : nodeType !== 1 && nodeType !== 3) continue;
      const name = nodeType === 1 ? (attributeOf(node as Element, 'slot') ?? '') : '';
      if (namedOnly && !name) continue;
      const current = kinds.get(name) ?? 0;
      if (current === 1) {
        if (!sawForwardingSlot && nodeType === 1 && isSlotElement(node)) sawForwardingSlot = true;
        continue;
      }
      if (nodeType === 1 && isSlotElement(node)) {
        sawForwardingSlot = true;
        if (expandForwardingSlots) {
          const assigned = assignedConsumerNodes(node);
          if (this.#textlessNames?.has(name)) watched.push(...assigned);
          else if (this.#readsDefault && !name) watched.push(...assigned.filter((entry) => nodeTypeOf(entry) === 3));
          const kind = slotContentKindOf(assigned);
          if (kind === 1 || (kind === 2 && current === 0)) kinds.set(name, kind);
          continue;
        }
      }
      if (nodeType === 3 ? this.#readsDefault : this.#textlessNames?.has(name)) watched.push(node);
      const text = nodeType === 3 ? node.nodeValue : firstChildOf(node) !== null ? textContentOf(node) : null;
      if (text && /\S/.test(text)) {
        kinds.set(name, 1);
      } else if (nodeType === 1 && current === 0) {
        kinds.set(name, 2);
      }
    }

    this.#observeContent(watched);

    // Retain old names in the pass so removing the final node from a slot flips it back to false.
    for (const name of [...this.#presence.keys()]) {
      if (!kinds.has(name)) this.#setPresence(name, 0, requestUpdate);
    }
    for (const [name, kind] of kinds) {
      this.#setPresence(name, kind, requestUpdate);
    }
    this.#seeded = true;
    // Named-only hosts without forwarding slots ignore default-slot slotchange events and do not
    // need a second microtask reconciliation pass when no named slots are present.
    if (expandForwardingSlots || (namedOnly && !sawForwardingSlot && kinds.size === 0)) {
      this.#reconciled = true;
    }
    this.#dirty = false;
    this.#sawForwardingSlot = sawForwardingSlot;
    this.#lastChildCount = childCount;
    this.#lastFirstChild = this.host.firstChild;
    this.#lastLastChild = this.host.lastChild;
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
