import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { assignedSlotOf, sameNodes } from './composed-tree.js';
import { OwnedMutationObserver } from './owned-observer.js';
import { tag } from './prefix.js';
import { isSlotElement } from './slot-content.js';
import { childrenOf, getRootNodeOf, localNameOf, parentElementOf, shadowRootOf } from './safe-dom-read.js';

type SlottedOverlayHost = ReactiveControllerHost & HTMLElement;

/** Lifecycle events every anchored Lyra overlay emits; all of them bubble and are composed. */
const OVERLAY_LIFECYCLE_EVENTS = ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide'] as const;

/**
 * The anchored surfaces whose public `open` reports their settled state and whose panel can open
 * into the top layer: the menu overlays and the pickers that emit the same lifecycle. Disclosures
 * and alerts also emit it, but their content stays inside the slot, so they are deliberately absent.
 */
const overlayTags = (): readonly string[] => [
  tag('dropdown'),
  tag('popover'),
  tag('context-menu'),
  tag('select'),
  tag('combobox'),
  tag('color-picker'),
  tag('date-input'),
  tag('time-input'),
  tag('export-button'),
  tag('locale-picker'),
  tag('model-select'),
  tag('voice-picker'),
];

const MAX_RECONCILE_NODES = 4_096;

function isAnchoredOverlay(node: EventTarget | undefined): node is Element {
  if (!node || (node as Partial<Node>).nodeType !== 1) return false;
  return overlayTags().includes((node as Element).localName);
}

const isOpenOverlay = (overlay: Element): boolean =>
  overlay.isConnected && (overlay as { open?: unknown }).open === true;

/** Whether `overlay` currently participates in `slot` along the composed flattened tree. */
function isAssignedToSlot(slot: HTMLSlotElement, overlay: Element): boolean {
  if (!slot.isConnected) return false;
  let current: Element | null = overlay;
  while (current) {
    if (current === slot) return true;
    const assigned = assignedSlotOf(current);
    if (assigned) {
      current = assigned;
      continue;
    }
    const parent: Element | null = parentElementOf(current);
    if (parent) {
      // Unslotted light-DOM child of a shadow host, or inactive fallback child of an assigned slot.
      if (shadowRootOf(parent)) return false;
      if (isSlotElement(parent) && parent.assignedNodes().length > 0) return false;
      current = parent;
      continue;
    }
    const root = getRootNodeOf(current);
    current = root.nodeType === 11 ? ((root as ShadowRoot).host ?? null) : null;
  }
  return false;
}

/**
 * Tracks whether an anchored overlay (`lr-dropdown`, `lr-popover`, `lr-context-menu`, or a picker
 * such as `lr-select` or `lr-color-picker`, including one composed inside another component's
 * shadow root) opened from content assigned to one of the host's slots is open, and requests a host
 * update whenever that answer changes.
 *
 * Such an overlay opens into the browser top layer, and Chromium and WebKit then stop matching
 * `:hover` and `:focus-within` on its DOM ancestors while the pointer or focus is inside the popup.
 * A row or card that reveals its actions on hover or focus would therefore hide the very trigger
 * whose menu the user is in -- and a `display`-based reveal would also conceal the menu, because a
 * positioned popup is hidden once its trigger stops being measurable. The host renders this answer
 * as a state so its reveal survives the whole time the overlay is open, however it was opened.
 *
 * The answer comes from the overlays' own lifecycle events, so an overlay nested in another
 * component's shadow root is tracked too. `lr-show` and `lr-hide` fire before a listener can still
 * veto the change, so the settled `open` value is read once the dispatch has finished.
 */
export class SlottedOverlayController implements ReactiveController {
  readonly #host: SlottedOverlayHost;
  readonly #slot: () => HTMLSlotElement | null | undefined;
  readonly #tracked = new Set<Element>();
  #observedSlot?: HTMLSlotElement;
  #open = false;
  #connected = false;
  #generation = 0;
  #reconcilePending = false;
  readonly #removalObserver: OwnedMutationObserver;
  #observedRoots: readonly Node[] = [];

  constructor(host: SlottedOverlayHost, slot: () => HTMLSlotElement | null | undefined) {
    this.#host = host;
    this.#slot = slot;
    this.#removalObserver = new OwnedMutationObserver(host, () => {
      if (this.#connected) this.#sync();
    });
    host.addController(this);
  }

  /** Whether an overlay opened from the slot's content is open right now. */
  get open(): boolean {
    return this.#open;
  }

  hostConnected(): void {
    this.#connected = true;
    for (const type of OVERLAY_LIFECYCLE_EVENTS) {
      this.#host.addEventListener(type, this.#onLifecycle);
    }
    // An overlay that stays open across a move (a keyed reorder, a virtualized row coming back)
    // emits no lifecycle event when it reconnects, so read the slot -- now on a reconnect, or after
    // the first render has created it.
    this.#bindSlot();
    if (this.#observedSlot) this.#reconcile();
    else this.#reconcilePending = true;
  }

  hostUpdated(): void {
    // An update pending at disconnect still flushes; reconnecting binds and reconciles afresh.
    if (!this.#connected) return;
    const slotChanged = this.#bindSlot();
    if (!this.#reconcilePending && !slotChanged) {
      // A tracked overlay can leave the slot without a slotchange or lifecycle event (an ancestor
      // inside the slotted content removed), so re-verify on every host update as well, deferred
      // so a changed answer schedules the next host update outside this one.
      if (this.#tracked.size > 0) {
        const generation = this.#generation;
        queueMicrotask(() => {
          if (this.#connected && generation === this.#generation) this.#sync();
        });
      }
      return;
    }
    this.#reconcilePending = false;
    const generation = this.#generation;
    queueMicrotask(() => {
      if (!this.#connected || generation !== this.#generation) return;
      this.#reconcile();
    });
  }

  hostDisconnected(): void {
    this.#connected = false;
    this.#generation++;
    this.#reconcilePending = false;
    this.#unbindSlot();
    for (const type of OVERLAY_LIFECYCLE_EVENTS) {
      this.#host.removeEventListener(type, this.#onLifecycle);
    }
    this.#tracked.clear();
    this.#sync();
  }

  #bindSlot(): boolean {
    const slot = this.#slot() ?? undefined;
    if (slot === this.#observedSlot) return false;
    this.#unbindSlot();
    if (slot) {
      slot.addEventListener('slotchange', this.#onSlotChange);
      this.#observedSlot = slot;
    }
    return true;
  }

  #unbindSlot(): void {
    this.#observedSlot?.removeEventListener('slotchange', this.#onSlotChange);
    this.#observedSlot = undefined;
  }

  #onSlotChange = (): void => {
    if (!this.#connected) return;
    this.#reconcile();
  };

  #onLifecycle = (event: Event): void => {
    const path = event.composedPath();
    const overlay = path[0];
    const slot = this.#slot();
    if (!isAnchoredOverlay(overlay) || !slot || !path.includes(slot)) return;
    // A disconnect (and reconnect) before the settled read starts a new mount whose own
    // reconcile owns the answer; a read queued by the previous mount must not add to it.
    const generation = this.#generation;
    queueMicrotask(() => {
      if (!this.#connected || generation !== this.#generation ||
        overlay.ownerDocument !== this.#host.ownerDocument) return;
      const currentSlot = this.#slot();
      if (currentSlot && isOpenOverlay(overlay) && isAssignedToSlot(currentSlot, overlay)) {
        this.#tracked.add(overlay);
      } else {
        this.#tracked.delete(overlay);
      }
      this.#sync();
    });
  };

  #reconcile(): void {
    const previous = [...this.#tracked];
    this.#tracked.clear();
    const slot = this.#slot();
    if (slot) {
      const tags = new Set(overlayTags());
      const pending: Element[] = [...slot.assignedElements({ flatten: true })];
      let visited = 0;
      while (pending.length > 0 && visited < MAX_RECONCILE_NODES) {
        const current = pending.pop()!;
        visited++;
        if (tags.has(localNameOf(current)) && isOpenOverlay(current)) {
          this.#tracked.add(current);
        }
        const children = childrenOf(current);
        for (let index = children.length - 1; index >= 0; index--) pending.push(children[index]!);
        const shadow = shadowRootOf(current);
        if (shadow) {
          for (let child = shadow.lastElementChild; child; child = child.previousElementSibling) {
            pending.push(child);
          }
        }
      }
      // The bounded scan stopped early: an overlay it never reached but tracked from its own
      // lifecycle event stays tracked while it is still open and assigned (#sync re-verifies).
      if (pending.length > 0) for (const overlay of previous) this.#tracked.add(overlay);
    }
    this.#sync();
  }

  /**
   * Watches the root of every tree between a tracked overlay and the document while anything is
   * tracked, because removing an ancestor of an open overlay inside slotted content changes no
   * slot assignment and the disconnected overlay emits nothing.
   */
  #watchTracked(): void {
    const roots = new Set<Node>();
    for (const overlay of this.#connected ? this.#tracked : []) {
      let root: Node = overlay.getRootNode();
      while (!roots.has(root)) {
        roots.add(root);
        const host = root.nodeType === 11 ? (root as ShadowRoot).host : null;
        if (!host) break;
        root = host.getRootNode();
      }
    }
    const next = [...roots];
    if (sameNodes(next, this.#observedRoots)) return;
    this.#observedRoots = next;
    this.#removalObserver.clear();
    for (const root of next) this.#removalObserver.observe(root, { childList: true, subtree: true });
  }

  #sync(): void {
    const slot = this.#connected ? this.#slot() : null;
    // An overlay removed or moved out of the slot while open emits nothing, so prune whenever the
    // answer is recomputed.
    for (const overlay of this.#tracked) {
      if (!slot || !isOpenOverlay(overlay) || !isAssignedToSlot(slot, overlay)) {
        this.#tracked.delete(overlay);
      }
    }
    this.#watchTracked();
    const next = this.#tracked.size > 0;
    if (next === this.#open) return;
    this.#open = next;
    this.#host.requestUpdate();
  }
}
