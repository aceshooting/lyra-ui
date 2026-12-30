import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { attributeOf, childrenOf, nodeTypeOf, parentNodeOf, shadowRootHostOf } from './safe-dom-read.js';
import {
  type AccessibleTextReferences,
  type AccessibleTextAncestors,
  releaseAccessibleTextAncestors,
  accessibleTextRecordsMatter,
  bindAccessibleTextObserver,
  composedAccessibilityText,
  onlyTextChanged,
  releaseAccessibleTextReferences,
} from './accessibility-visibility.js';
import { assignedSlotOf } from './composed-tree.js';
import { CustomElementUpgradeObserver } from './custom-element-upgrade-observer.js';
import { OwnedFrame, OwnedTimeout } from './owned-timer.js';

const slotName = (node: Node): string => (nodeTypeOf(node) === 1 ? attributeOf(node, 'slot') : null) ?? '';

/** Owns label observation in the host's current realm; the first bind is silent. */
export class AccessibleTextController implements ReactiveController {
  private observer?: MutationObserver;
  private readonly upgrades = new CustomElementUpgradeObserver(() => this.changed());
  private readonly visibilityFrame: OwnedFrame;
  private readonly visibilityTimer: OwnedTimeout;
  private active = false;
  private readonly references?: AccessibleTextReferences;
  private slotRoot?: ShadowRoot;
  /** Whether `slotRoot` has reported its first assignment, which can come without a mutation. */
  private slotAssigned = false;
  private ancestorChain: readonly Node[] = [];
  private preserveNextBinding = false;
  private boundOnConnect = false;
  private readonly ancestors: AccessibleTextAncestors;
  private drainedRecords = false;
  private drainingAncestors?: MutationRecord[];
  private readonly onSlotChange = (event: Event): void => {
    // Forwarded slotchange events retain the forwarding slot as their target. Its name
    // belongs to the outer host; the slot in our own root determines which content changed.
    const slot = event.composedPath().find((target): target is HTMLSlotElement =>
      (target as Element).localName === 'slot' && (target as Element).getRootNode() === this.slotRoot,
    );
    if (!slot || !this.slots.includes(slot.name)) return;
    // Later, only text can change without child elements, and the observer reports that itself.
    const first = !this.slotAssigned;
    this.slotAssigned = true;
    if (!first && event.target === slot && this.observer && !childrenOf(this.host).length && this.ancestorChainUnchanged()) return;
    this.changed();
  };

  constructor(
    private readonly host: HTMLElement & ReactiveControllerHost,
    private readonly slots: readonly string[],
    private readonly onChange: (records: readonly MutationRecord[]) => void,
    private readonly extraAttributes: readonly string[] = [],
    private enabled = true,
    trackReferences = false,
    observeAncestors: boolean | (() => boolean) = true,
    private readonly prune?: (child: Node) => boolean,
  ) {
    this.ancestors = {
      releases: [],
      get enabled() { return typeof observeAncestors === 'function' ? observeAncestors() : observeAncestors; },
      changed: records => {
        if (this.drainingAncestors) this.drainingAncestors.push(...records);
        else this.changed(records);
      },
    };
    if (trackReferences) this.references = { releases: [], changed: () => this.changed() };
    this.visibilityFrame = new OwnedFrame(host);
    this.visibilityTimer = new OwnedTimeout(host);
    host.addController(this);
  }

  hostConnected(): void {
    this.active = true;
    if (this.enabled) {
      this.bindSlotRoot();
      this.rebuild();
      this.boundOnConnect = true;
    }
  }

  hostUpdated(): void {
    const preserveBinding = this.preserveNextBinding;
    this.preserveNextBinding = false;
    const boundOnConnect = this.boundOnConnect;
    this.boundOnConnect = false;
    if (this.active && this.enabled) {
      const observer = this.observer;
      const pending = observer?.takeRecords() ?? [];
      const relevant = observer && pending.length > 0 && this.recordsMatter(pending) &&
        accessibleTextRecordsMatter(observer, pending);
      const previousRoot = this.slotRoot;
      this.bindSlotRoot();
      let records = relevant ? pending : [];
      const initialMount = boundOnConnect && (previousRoot === this.slotRoot || previousRoot === undefined);
      if (initialMount && pending.length === 0 && !this.drainedRecords) {
        const ancestorPending = this.takeAncestorRecords();
        if (ancestorPending.length > 0) {
          records = records.concat(ancestorPending, this.bindObserver());
        }
      } else if (!preserveBinding || pending.length > 0 || this.drainedRecords || previousRoot !== this.slotRoot) {
        records = records.concat(this.bindObserver());
      }
      // Rebinding can drain shared ancestor records too. Both sources notify after Lit has
      // finished its update; explicit bind() and takeRecords() keep synchronous delivery.
      if (records.length) queueMicrotask(() => {
        if (this.active && this.enabled && this.observer === observer && this.host.isConnected)
          this.notify(records);
      });
    }
  }

  hostDisconnected(): void {
    this.active = false;
    this.preserveNextBinding = false;
    this.boundOnConnect = false;
    this.cancelVisibilityRefresh();
    this.slotRoot?.removeEventListener('slotchange', this.onSlotChange);
    this.slotRoot = undefined;
    this.observer?.disconnect();
    this.observer = undefined;
    this.upgrades.disconnect();
    this.ancestorChain = [];
    releaseAccessibleTextAncestors(this.ancestors);
    if (this.references) releaseAccessibleTextReferences(this.references);
  }

  /** A host's adoptedCallback calls this to replace the old realm's observer. */
  adopted(): void {
    if (this.active && this.enabled) this.rebuild();
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!this.active) return;
    if (enabled) {
      this.bindSlotRoot();
      this.rebuild();
    } else {
      this.boundOnConnect = false;
      this.cancelVisibilityRefresh();
      this.slotRoot?.removeEventListener('slotchange', this.onSlotChange);
      this.slotRoot = undefined;
      this.observer?.disconnect();
      this.observer = undefined;
      this.upgrades.disconnect();
      releaseAccessibleTextAncestors(this.ancestors);
      if (this.references) releaseAccessibleTextReferences(this.references);
    }
  }

  /** Rebind after a render path or assigned content changes. */
  bind(): void {
    const pending = this.bindObserver();
    if (pending.length && this.active && this.enabled && this.host.isConnected) this.notify(pending);
  }

  private bindObserver(): MutationRecord[] {
    const pending = this.takeAncestorRecords();
    bindAccessibleTextObserver(this.observer, this.host, this.extraAttributes, this.upgrades, this.references, this.ancestors, this.prune);
    this.captureAncestorChain();
    this.drainedRecords = false;
    return pending;
  }

  private captureAncestorChain(): void {
    if (!this.ancestors.enabled) {
      this.ancestorChain = [];
      return;
    }
    const chain: Node[] = [];
    const visited = new Set<Node>();
    let node: Node | null = assignedSlotOf(this.host) ?? parentNodeOf(this.host) ?? shadowRootHostOf(this.host);
    while (node && !visited.has(node)) {
      visited.add(node);
      chain.push(node);
      node = assignedSlotOf(node) ?? parentNodeOf(node) ?? shadowRootHostOf(node);
    }
    this.ancestorChain = chain;
  }

  private ancestorChainUnchanged(): boolean {
    if (!this.ancestors.enabled) return true;
    const chain = this.ancestorChain;
    let index = 0;
    let node: Node | null = assignedSlotOf(this.host) ?? parentNodeOf(this.host) ?? shadowRootHostOf(this.host);
    while (node) {
      if (index >= chain.length || chain[index] !== node) return false;
      index += 1;
      node = assignedSlotOf(node) ?? parentNodeOf(node) ?? shadowRootHostOf(node);
    }
    return index === chain.length;
  }

  /** Preserve observation for one render known not to change content or its exposure. Pending
   * mutations and a newly attached shadow root still require a fresh binding. */
  preserveBindingForNextUpdate(): void { this.preserveNextBinding = true; }

  private takeAncestorRecords(): MutationRecord[] {
    if (this.drainingAncestors || !this.active || !this.enabled) return [];
    const records: MutationRecord[] = [];
    this.drainingAncestors = records;
    try { for (const release of [...this.ancestors.releases]) release.flush(); }
    finally { this.drainingAncestors = undefined; }
    return records;
  }

  /** Drains pending records for synchronous label getters. */
  takeRecords(): MutationRecord[] {
    const ancestorRecords = this.takeAncestorRecords();
    const records = [...(this.observer?.takeRecords() ?? []), ...ancestorRecords];
    if (ancestorRecords.length) this.notify(ancestorRecords);
    if (records.length > 0) this.drainedRecords = true;
    return records;
  }

  /** A synchronous text read drained records that the next host update must rebind. */
  hasDrainedRecords(): boolean { return this.drainedRecords; }

  text(): string {
    const root = this.host.shadowRoot;
    const slots = root
      ? [...root.querySelectorAll<HTMLSlotElement>('slot')]
        .filter((slot) => this.slots.includes(slot.name))
      : [];
    const nodes = slots.length
      ? slots.flatMap((slot) => slot.assignedNodes())
      : [...this.host.childNodes].filter((node) =>
        nodeTypeOf(node) === 1
          ? this.slots.includes(attributeOf(node, 'slot') ?? '')
          // Unslotted text feeds the default slot only (every slot when none are named).
          : this.slots.length === 0 || this.slots.includes(''),
      );
    return composedAccessibilityText(nodes);
  }

  hasContent(): boolean { return this.text().trim().length > 0; }

  private rebuild(): void {
    this.cancelVisibilityRefresh();
    this.observer?.disconnect();
    this.upgrades.disconnect();
    this.ancestorChain = [];
    releaseAccessibleTextAncestors(this.ancestors);
    if (this.references) releaseAccessibleTextReferences(this.references);
    const Observer = this.host.ownerDocument.defaultView?.MutationObserver;
    this.observer = Observer
      ? new Observer((records, observer) => {
        if (this.observer !== observer) return;
        if (this.recordsMatter(records) && accessibleTextRecordsMatter(observer, records)) this.changed(records);
      })
      : undefined;
    this.bind();
  }

  private bindSlotRoot(): void {
    const root = this.host.shadowRoot ?? undefined;
    if (this.slotRoot === root) return;
    this.slotRoot?.removeEventListener('slotchange', this.onSlotChange);
    this.slotRoot = root;
    this.slotAssigned = false;
    root?.addEventListener('slotchange', this.onSlotChange);
  }

  private recordsMatter(records: readonly MutationRecord[]): boolean {
    if (this.slots.length === 0) return true;
    const feedsSlot = (start: Node): boolean => {
      const visited = new Set<Node>();
      let node: Node | null = start;
      while (node && node !== this.host && !visited.has(node)) {
        visited.add(node);
        // A label can point at content of the host that feeds another slot, or none.
        if (this.references?.elements?.has(node as Element)) return true;
        const parent = parentNodeOf(node);
        if (parent === this.host) return this.slots.includes(slotName(node));
        node = assignedSlotOf(node) ?? parent ?? shadowRootHostOf(node);
      }
      // Ancestor visibility changes and detached removed content still invalidate the label.
      return true;
    };
    return records.some((record) => {
      if (record.type === 'attributes' && record.attributeName === 'slot') return true;
      if (record.target === this.host && record.type === 'childList') {
        return [...record.addedNodes, ...record.removedNodes].some((node) => this.slots.includes(slotName(node)));
      }
      return feedsSlot(record.target);
    });
  }

  private changed(records: MutationRecord[] = []): void {
    if (!this.active || !this.enabled || !this.host.isConnected) return;
    // New text in a host without child elements leaves everything that is observed in place,
    // provided the composed ancestor chain did not change (for example via a late shadow root).
    if (this.drainedRecords || childrenOf(this.host).length || !onlyTextChanged(records) || !this.ancestorChainUnchanged()) this.bind();
    if (!this.active || !this.enabled || !this.host.isConnected) return;
    this.notify(records);
  }

  private notify(records: readonly MutationRecord[]): void {
    this.onChange(records);
    if (!this.active || !this.enabled || !this.host.isConnected) return;
    if (!records.some((record) => record.type === 'attributes' &&
      ['class', 'style', 'hidden'].includes(record.attributeName!))) return;
    // Slot inheritance can settle after mutation delivery, particularly when a visible descendant
    // overrides a newly hidden parent. Recheck once after the owner realm has applied its cascade.
    if (this.visibilityFrame.pending || this.visibilityTimer.pending) return;
    this.visibilityFrame.schedule(() => {
      this.visibilityTimer.schedule(0, () => {
        if (this.active && this.enabled && this.host.isConnected) this.onChange([]);
      });
    });
  }

  private cancelVisibilityRefresh(): void {
    this.visibilityFrame.cancel();
    this.visibilityTimer.cancel();
  }
}
