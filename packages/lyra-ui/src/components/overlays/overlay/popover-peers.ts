import { composedContains } from '../../../internal/composed-tree.js';
import { tag } from '../../../internal/prefix.js';

/** Monotonic connection order makes initial same-root ownership deterministic even when several
 * server-rendered popovers release their hydration guards in different tasks. */
let popoverConnectionSequence = 0;

/** Named document-wide groups, keyed by owner document, holding only currently open grouped peers. */
const groupedPopovers = new WeakMap<Document, Set<PopoverPeerController>>();

/** Root-scoped ungrouped open popovers (`Document | ShadowRoot -> Set`), avoiding full-root DOM
 * scans on every popover open or initial peer reconciliation. */
const ungroupedOpenPopovers = new WeakMap<Node, Set<PopoverPeerController>>();

export interface PopoverPeerHooks {
  readonly group: () => string;
  readonly open: () => boolean;
  readonly hasVirtualAnchor: () => boolean;
  readonly resolveInteractionTrigger: () => HTMLElement | undefined;
  readonly hide: (options?: { focusTrigger?: boolean }) => Promise<void>;
  readonly closeForInitialReconciliation: () => void;
}

/**
 * Coordinates open-peer exclusivity for `<lr-popover>` (and named-group `<lr-dropdown>` peers)
 * in O(open peers) without scanning the root with `querySelectorAll()`.
 */
export class PopoverPeerController {
  private groupMembers?: Set<PopoverPeerController>;
  private ungroupedMembers?: Set<PopoverPeerController>;
  private _connectionSequence = 0;

  constructor(
    readonly host: HTMLElement & { readonly hasUpdated: boolean },
    private readonly hooks: PopoverPeerHooks,
  ) {}

  get connectionSequence(): number {
    return this._connectionSequence;
  }

  onConnect(): void {
    this._connectionSequence = ++popoverConnectionSequence;
    this.syncMembership();
  }

  onDisconnect(): void {
    this._connectionSequence = 0;
    this.removeFromSets();
  }

  onAdopt(): void {
    this.removeFromSets();
  }

  syncMembership(): void {
    this.removeFromSets();
    const host = this.host;
    if (!host.isConnected || !this.hooks.open()) return;
    if (this.hooks.group()) {
      let members = groupedPopovers.get(host.ownerDocument);
      if (!members) {
        members = new Set();
        groupedPopovers.set(host.ownerDocument, members);
      }
      members.add(this);
      this.groupMembers = members;
      return;
    }
    if (this.hooks.hasVirtualAnchor() || host.localName !== tag('popover')) return;
    const root = host.getRootNode();
    let members = ungroupedOpenPopovers.get(root);
    if (!members) {
      members = new Set();
      ungroupedOpenPopovers.set(root, members);
    }
    members.add(this);
    this.ungroupedMembers = members;
  }

  hasPopoverAncestor(peer: Element): boolean {
    const trigger = this.hooks.resolveInteractionTrigger();
    return composedContains(peer, this.host) || (trigger !== undefined && composedContains(peer, trigger));
  }

  peers(): PopoverPeerController[] {
    const host = this.host;
    if (!host.isConnected) return [];
    const group = this.hooks.group();
    if (group) {
      return Array.from(groupedPopovers.get(host.ownerDocument) ?? [])
        .filter((peer) => peer.hooks.group() === group);
    }
    if (this.hooks.hasVirtualAnchor() || host.localName !== tag('popover')) return [];
    const root = host.getRootNode();
    return Array.from(ungroupedOpenPopovers.get(root) ?? [])
      .filter(
        (peer) =>
          !peer.hooks.group() &&
          !peer.hooks.hasVirtualAnchor() &&
          peer.host.isConnected &&
          peer.host.getRootNode() === root,
      );
  }

  /** A veto leaves the newcomer closed. Keep an enclosing peer open for nested surfaces. */
  closePeers(): boolean {
    const host = this.host;
    const owner = host.ownerDocument;
    const wasConnected = host.isConnected;
    const group = this.hooks.group();
    for (const peer of this.peers()) {
      if (
        peer === this ||
        !peer.hooks.open() ||
        peer.hooks.group() !== group ||
        peer.host.ownerDocument !== owner ||
        !peer.host.isConnected
      ) {
        continue;
      }
      if (this.hasPopoverAncestor(peer.host)) continue;
      void peer.hooks.hide({ focusTrigger: false });
      if (
        peer.hooks.open() ||
        (wasConnected && !host.isConnected) ||
        host.ownerDocument !== owner ||
        this.hooks.group() !== group
      ) {
        return false;
      }
    }
    // A listener of a closing peer may have opened another one, which was there first.
    return !this.peers().some((peer) => peer !== this && peer.hooks.open() && !this.hasPopoverAncestor(peer.host));
  }

  /** Reconciles initially open public popovers after connection without inventing a show/hide
   * lifecycle. The most recently connected peer owns the group or ungrouped root. */
  reconcileInitialPeers(): void {
    const host = this.host;
    if (!host.isConnected || !this.hooks.open()) return;
    const peers: PopoverPeerController[] = [];
    // An ungrouped dropdown or virtual anchor deliberately has no peer candidates.
    let winner: PopoverPeerController = this;
    for (const peer of this.peers()) {
      // A pending peer will reconcile its own group once Lit has restored its initial properties.
      if (peer !== this && !peer.host.hasUpdated) continue;
      if (!peer.host.isConnected || !peer.hooks.open() || !(peer.connectionSequence > 0)) continue;
      peers.push(peer);
      if (peer.connectionSequence > winner.connectionSequence) winner = peer;
    }
    if (winner !== this) {
      if (!winner.hasPopoverAncestor(host)) this.hooks.closeForInitialReconciliation();
      return;
    }
    for (const peer of peers) {
      if (peer !== this && !this.hasPopoverAncestor(peer.host)) {
        peer.hooks.closeForInitialReconciliation();
      }
    }
  }

  private removeFromSets(): void {
    this.groupMembers?.delete(this);
    this.groupMembers = undefined;
    this.ungroupedMembers?.delete(this);
    this.ungroupedMembers = undefined;
  }
}
