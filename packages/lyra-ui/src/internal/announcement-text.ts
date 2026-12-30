/**
 * Compatibility entry for the shared bounded composed accessibility-text traversal.
 *
 * The implementation lives with the visibility predicates it consumes so label, announcement,
 * typeahead and semantic-owner paths cannot drift into separate recursive walkers.
 */
import {
  composedAccessibilityTextResult,
  continuesTextRun,
  onlyTextChanged,
  type ComposedAccessibilityTextOptions,
} from './accessibility-visibility.js';

import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { CustomElementUpgradeObserver } from './custom-element-upgrade-observer.js';
import { afterFrameOrHidden } from './owner-animation-frame.js';
import { childNodesOf, flattenedAssignedNodesOf, hasAttributeOf, localNameOf, parentNodeOf, shadowRootOf } from './safe-dom-read.js';

/** Collects announcement text and follows definitions that can introduce new shadow roots. */
class AnnouncementUpgradeObserver extends CustomElementUpgradeObserver {
  collect(
    node: Node | Iterable<Node>,
    roots: Set<ShadowRoot>,
    options: ComposedAccessibilityTextOptions = {},
  ): string {
    const result = composedAccessibilityTextResult(node, {
      ...options,
      shouldPrune: (element) => {
        if (options.shouldPrune?.(element)) return true;
        this.observeElement(element);
        return false;
      },
    });
    for (const root of result.traversedShadowRoots) roots.add(root);
    return result.text;
  }

}

const NON_SIMPLE_TEXT_TAGS = new Set([
  'area', 'details', 'img', 'input', 'map', 'meter', 'progress', 'script', 'select', 'slot', 'style', 'template', 'textarea',
]);
const STYLE_OR_A11Y_ATTRIBUTES = [
  'alt', 'aria-hidden', 'aria-label', 'aria-labelledby', 'class', 'hidden', 'inert', 'style',
];
const FAST_PLAIN_TEXT_MAX_NODES = 512;
/** The full extraction stops here; a longer text must come from it, or the two would differ. */
const FAST_PLAIN_TEXT_MAX_CHARACTERS = 4_096;
const FAST_PLAIN_TEXT_MAX_DEPTH = 16;

/**
 * Extracts normalized plain text from simple light-DOM nodes without calling `getComputedStyle()`.
 * Returns `undefined` when any node carries CSS/ARIA visibility attributes, a shadow root, a
 * custom-element tag, a slot, or a special replaced/control element so callers fall back to the
 * full `composedAccessibilityText()` traversal.
 * A rule of the page can still hide an element that has no such attribute.
 */
export function fastPlainAnnouncementText(nodes: Iterable<Node>): string | undefined {
  let visited = 0;
  let text = '';
  const walkList = (list: Iterable<Node>, depth: number): boolean => {
    let previous: Node | undefined;
    for (const node of list) {
      if (previous && !continuesTextRun(previous, node)) text += ' ';
      if (!walk(node, depth)) return false;
      previous = node;
    }
    return true;
  };
  const walk = (node: Node, depth: number): boolean => {
    if (depth > FAST_PLAIN_TEXT_MAX_DEPTH || ++visited > FAST_PLAIN_TEXT_MAX_NODES) return false;
    if (node.nodeType === 3) {
      text += node.textContent ?? '';
      return true;
    }
    if (node.nodeType === 8) return true;
    if (node.nodeType !== 1) return false;
    const element = node as Element;
    const name = localNameOf(element);
    if (shadowRootOf(element) || name.includes('-') || NON_SIMPLE_TEXT_TAGS.has(name)) return false;
    for (let index = 0; index < STYLE_OR_A11Y_ATTRIBUTES.length; index += 1) {
      if (hasAttributeOf(element, STYLE_OR_A11Y_ATTRIBUTES[index]!)) return false;
    }
    return walkList(childNodesOf(element), depth + 1);
  };
  return walkList(nodes, 0) && text.length <= FAST_PLAIN_TEXT_MAX_CHARACTERS ? text.replace(/\s+/g, ' ').trim() : undefined;
}

/** Attributes whose change can alter the announced text or its exposure. */
const ANNOUNCEMENT_ATTRIBUTES = [
  'alt', 'aria-hidden', 'aria-label', 'aria-labelledby', 'class', 'hidden', 'id', 'inert', 'open', 'slot', 'style',
];

export interface SlottedAnnouncementOptions {
  /** True for a top-level light child of the host that feeds the announcement (slot membership). */
  feeds: (top: Node) => boolean;
  /** Builds the announcement text; call `controller.collect(node)` for each fed child. */
  text: (controller: SlottedAnnouncementController) => string;
  /** Optional style-free baseline builder used once when arming on initial/reconnect mount. */
  seedText?: (controller: SlottedAnnouncementController) => string;
  /** Called with the changed text once the controller is armed (never for the first mount). */
  announce: (text: string) => void;
  /** Extra gate (for example `open`); announcements are skipped while false (the initial mount still seeds the baseline). */
  canAnnounce?: () => boolean;
  /** Further filter for mutation records whose target is inside the host. Defaults to relevant. */
  isRelevantMutation?: (record: MutationRecord) => boolean;
  /** Runs once after arming, so a host can force an opted-in initial announcement. */
  armed?: (controller: SlottedAnnouncementController) => void;
  /** Wait a paint before arming so first slot distribution is never mistaken for a change. */
  waitForFrame?: boolean;
}

/**
 * Observes slotted live-region content in the host's owner realm and announces later changes.
 *
 * Owns the mutation observer, forwarding-slot walk, shadow-root and custom-element-upgrade
 * tracking, the arming baseline (the first mount is silent) and a generation guard against stale
 * callbacks after disconnect or reconnect. The host supplies the text and the announcement.
 */
export class SlottedAnnouncementController implements ReactiveController {
  /** True once the baseline is seeded; before then changes only refresh observation. */
  armed = false;
  readonly roots = new Set<ShadowRoot>();
  private observer?: MutationObserver;
  private lastText = '';
  private generation = 0;
  private connected = false;
  private readonly upgrades = new AnnouncementUpgradeObserver(() => this.refresh());
  private readonly onSlotChange = (event: Event): void => {
    const slot = event.target as HTMLSlotElement;
    if (!this.forwardingSlots().includes(slot)) return;
    this.refresh();
  };

  constructor(
    private readonly host: HTMLElement & ReactiveControllerHost,
    private readonly options: SlottedAnnouncementOptions,
  ) {
    host.addController(this);
  }

  hostConnected(): void {
    this.connected = true;
    this.host.addEventListener('slotchange', this.onSlotChange);
    this.armed = false;
    this.lastText = '';
    const Observer = this.host.ownerDocument.defaultView?.MutationObserver;
    if (Observer) {
      const observer: MutationObserver = new Observer((records) => {
        if (this.observer !== observer) return;
        if (this.hasRelevantMutation(records)) this.refresh(onlyTextChanged(records));
      });
      this.observer = observer;
      this.observe();
    }
    const generation = ++this.generation;
    const live = (): boolean => this.connected && this.host.isConnected && generation === this.generation;
    void this.host.updateComplete
      .then(() => {
        return this.options.waitForFrame && this.host.ownerDocument?.defaultView
          ? afterFrameOrHidden(this.host.ownerDocument)
          : undefined;
      })
      .then(() => this.host.updateComplete)
      .then(() => {
        if (!live()) return;
        this.lastText = (this.options.seedText ?? this.options.text)(this);
        // Rebind only when seeding discovered shadow roots or forwarding slots beyond the host.
        if (this.roots.size > 0 || this.forwardingSlots().length > 0) this.observe();
        this.armed = true;
        this.options.armed?.(this);
      })
      // A failed host update leaves the controller unarmed (silent) rather than unhandled.
      .catch(() => undefined);
  }

  hostDisconnected(): void {
    this.connected = false;
    this.generation++;
    this.armed = false;
    this.lastText = '';
    this.observer?.disconnect();
    this.observer = undefined;
    this.roots.clear();
    this.upgrades.disconnect();
    this.host.removeEventListener('slotchange', this.onSlotChange);
  }

  /** Extracts the text of fed children through the upgrade-aware traversal, recording shadow roots. */
  collect(node: Node | Iterable<Node>): string {
    return this.upgrades.collect(node, this.roots);
  }

  /** Clears the shadow roots recorded by the previous extraction; call at the start of `text()`. */
  resetRoots(): void {
    this.roots.clear();
  }

  /** Top-level light children that feed the announcement. */
  topLevel(node: Node): Node | undefined {
    let top: Node = node;
    let parent = parentNodeOf(top);
    while (parent && parent !== this.host) parent = parentNodeOf((top = parent));
    return parent === this.host ? top : undefined;
  }

  /** Slots forwarded from the host's light DOM into a fed child, whose assignment changes announce. */
  forwardingSlots(): HTMLSlotElement[] {
    return Array.from(this.host.querySelectorAll<HTMLSlotElement>('slot')).filter((slot) => {
      const top = this.topLevel(slot);
      return !!top && this.options.feeds(top);
    });
  }

  /** (Re)binds the observer to the host, assigned forwarded content and discovered shadow roots. */
  observe(): void {
    const observer = this.observer;
    if (!observer) return;
    observer.disconnect();
    const init: MutationObserverInit = {
      attributes: true,
      attributeFilter: ANNOUNCEMENT_ATTRIBUTES,
      characterData: true,
      childList: true,
      subtree: true,
    };
    observer.observe(this.host, init);
    for (const slot of this.forwardingSlots()) {
      for (const assigned of flattenedAssignedNodesOf(slot) ?? []) observer.observe(assigned, init);
    }
    for (const root of this.roots) observer.observe(root, init);
  }

  /** Drains queued mutations synchronously before a batched announcement checks currency. */
  flushPending(): void {
    if (!this.connected || !this.host.isConnected) return;
    const records = this.observer?.takeRecords();
    if (records?.length && this.hasRelevantMutation(records)) this.refresh(onlyTextChanged(records));
  }

  /** Clears a remembered text that was queued for delivery but never announced. */
  forgetLastText(text: string): void {
    if (this.lastText === text) this.lastText = '';
  }

  /** Announces the current text when armed, gated and different from the last (or when forced). */
  announceCurrent(force = false): void {
    if (!this.armed || !this.connected || !this.host.isConnected) return;
    if (this.options.canAnnounce && !this.options.canAnnounce()) return;
    const text = this.options.text(this);
    if (!force && text === this.lastText) return;
    this.lastText = text;
    this.options.announce(text);
  }

  private hasRelevantMutation(records: readonly MutationRecord[]): boolean {
    return records.some((record) =>
      !this.host.contains(record.target) || (this.options.isRelevantMutation?.(record) ?? true));
  }

  private refresh(textOnly = false): void {
    this.announceCurrent();
    // New text adds nothing to observe, except where a component could have attached its root late.
    if (!textOnly || this.roots.size > 0) this.observe();
  }
}
