import { isShadowRootNode } from './dom-guards.js';

export type RenderedStateTarget = HTMLElement | (() => HTMLElement | null);

/** Returns true when `element` is connected and generates at least one CSS layout box. */
export function hasRenderedLayoutBox(element: HTMLElement): boolean {
  return element.isConnected && element.getClientRects().length > 0;
}

interface RenderedStateMutationSubscription {
  affects(record: MutationRecord): boolean;
  notify(): void;
}

const mutationHubs = new WeakMap<Document, RenderedStateMutationHub>();

const OBSERVE_OPTIONS: MutationObserverInit = {
  attributeFilter: ['class', 'hidden', 'open', 'slot', 'style'],
  attributes: true,
  characterData: true,
  childList: true,
  subtree: true,
};

class RenderedStateMutationHub {
  private readonly subscriptions = new Map<RenderedStateMutationSubscription, Set<ShadowRoot>>();
  /** How many subscriptions observe each root; a root is observed while its count is positive. */
  private readonly rootCounts = new Map<ShadowRoot, number>();
  private readonly observer: MutationObserver;

  constructor(
    private readonly document: Document,
    MutationObserverConstructor: typeof MutationObserver,
  ) {
    this.observer = new MutationObserverConstructor((records) => this.deliver(records));
  }

  private deliver(
    records: readonly MutationRecord[],
    recipients: Iterable<RenderedStateMutationSubscription> = this.subscriptions.keys(),
  ): void {
    const affected = new Set<RenderedStateMutationSubscription>();
    for (const subscription of recipients) {
      if (!this.subscriptions.has(subscription)) continue;
      if (records.some((record) => subscription.affects(record))) affected.add(subscription);
    }
    for (const subscription of affected) {
      if (this.subscriptions.has(subscription)) subscription.notify();
    }
  }

  /** Takes the queued records before `changing` joins, leaves or re-roots, and delivers them after
   *  the current call to every other subscriber: they predate `changing`'s own synchronous check,
   *  and a re-observing disconnect would otherwise discard them. */
  private drainFor(changing: RenderedStateMutationSubscription): void {
    const pending = this.observer.takeRecords();
    if (pending.length === 0) return;
    const recipients = [...this.subscriptions.keys()].filter((subscription) => subscription !== changing);
    if (recipients.length > 0) queueMicrotask(() => this.deliver(pending, recipients));
  }

  set(subscription: RenderedStateMutationSubscription, roots: Set<ShadowRoot>): void {
    const previous = this.subscriptions.get(subscription);
    if (
      previous &&
      previous.size === roots.size &&
      [...previous].every((root) => roots.has(root))
    ) {
      return;
    }
    this.drainFor(subscription);
    this.subscriptions.set(subscription, roots);
    // Adding observation targets keeps the others; only a root nobody observes any more needs the
    // observer rebuilt, since a MutationObserver cannot stop watching a single target.
    const added = this.count(roots, 1);
    const dropped = previous ? this.count(previous, -1) : [];
    // The first subscription also starts the document observation.
    if (dropped.length > 0 || this.subscriptions.size === 1) this.rebuild();
    else for (const root of added) this.observer.observe(root, OBSERVE_OPTIONS);
  }

  /** Adjusts the observer counts of `roots`; returns the roots that started (+1) or stopped (-1). */
  private count(roots: Iterable<ShadowRoot>, delta: 1 | -1): ShadowRoot[] {
    const changed: ShadowRoot[] = [];
    for (const root of roots) {
      const next = (this.rootCounts.get(root) ?? 0) + delta;
      if (next > 0) this.rootCounts.set(root, next);
      else this.rootCounts.delete(root);
      if ((delta === 1 && next === 1) || (delta === -1 && next === 0)) changed.push(root);
    }
    return changed;
  }

  delete(subscription: RenderedStateMutationSubscription): void {
    const roots = this.subscriptions.get(subscription);
    if (!roots) return;
    this.drainFor(subscription);
    this.subscriptions.delete(subscription);
    const dropped = this.count(roots, -1);
    if (this.subscriptions.size === 0) {
      this.observer.disconnect();
      mutationHubs.delete(this.document);
      return;
    }
    if (dropped.length > 0) this.rebuild();
  }

  private rebuild(): void {
    // Re-observing discards queued records; the caller drained them for the other subscribers.
    this.observer.disconnect();
    if (this.document.documentElement) this.observer.observe(this.document.documentElement, OBSERVE_OPTIONS);
    for (const root of this.rootCounts.keys()) this.observer.observe(root, OBSERVE_OPTIONS);
  }
}

function mutationHubFor(document: Document): RenderedStateMutationHub | undefined {
  const existing = mutationHubs.get(document);
  if (existing) return existing;
  const MutationObserverConstructor =
    document.defaultView?.MutationObserver ??
    (typeof globalThis.MutationObserver === 'function' ? globalThis.MutationObserver : undefined);
  if (!MutationObserverConstructor || !document.documentElement) return undefined;
  const hub = new RenderedStateMutationHub(document, MutationObserverConstructor);
  mutationHubs.set(document, hub);
  return hub;
}

function collectComposedAncestors(
  element: HTMLElement,
  elements: Set<Element>,
  roots: Set<ShadowRoot>,
): void {
  let current: Element | null = element;
  const seen = new Set<Element>();
  while (current && !seen.has(current)) {
    seen.add(current);
    elements.add(current);
    const assignedSlot: HTMLSlotElement | null = (current as HTMLElement).assignedSlot;
    if (assignedSlot) {
      current = assignedSlot;
      continue;
    }
    if (current.parentElement) {
      current = current.parentElement;
      continue;
    }
    const root: Node = current.getRootNode();
    if (!isShadowRootNode(root)) break;
    roots.add(root);
    current = root.host;
  }
}

function mutationNodeContains(node: Node, candidate: Node): boolean {
  return node === candidate || (typeof (node as ParentNode).contains === 'function' && (node as ParentNode).contains(candidate));
}

/**
 * Watches a live element (or lazily resolved element) for transitions between generating and not
 * generating a CSS layout box. Resize and DOM observers provide the normal event-driven path; an
 * animation-frame fallback keeps the contract working in browsers that do not expose either
 * observer constructor and while a lazy target has not rendered yet.
 */
export class RenderedStateController {
  private readonly host: HTMLElement;
  private readonly target: RenderedStateTarget;
  private readonly onChange: (rendered: boolean) => void;
  private started = false;
  private lastRendered?: boolean;
  private observedDocument?: Document;
  private observedTarget?: HTMLElement;
  private resizeObserver?: ResizeObserver;
  private mutationHub?: RenderedStateMutationHub;
  private observedVisibilityElements = new Set<Element>();
  private observedHostParent: Node | null = null;
  private observedHostSlot: HTMLSlotElement | null = null;
  private ancestorsDirty = true;
  private frame?: number;
  private frameView?: Window;
  private frameGeneration = 0;
  private evaluation = 0;
  private readonly mutationSubscription: RenderedStateMutationSubscription = {
    affects: (record) => this.mutationAffects(record),
    notify: () => this.evaluate(false),
  };

  constructor(
    host: HTMLElement,
    target: RenderedStateTarget,
    onChange: (rendered: boolean) => void,
  );
  constructor(
    host: HTMLElement,
    onChange: (rendered: boolean) => void,
  );
  constructor(
    host: HTMLElement,
    targetOrChange: RenderedStateTarget | ((rendered: boolean) => void),
    maybeOnChange?: (rendered: boolean) => void,
  ) {
    this.host = host;
    if (maybeOnChange) {
      this.target = targetOrChange as RenderedStateTarget;
      this.onChange = maybeOnChange;
    } else {
      this.target = host;
      this.onChange = targetOrChange as (rendered: boolean) => void;
    }
  }

  /** The most recently observed state, or a synchronous current reading before `start()`. */
  get rendered(): boolean {
    return this.lastRendered ?? this.readCurrent();
  }

  /** Starts watching and reports the current state synchronously. Idempotent. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.lastRendered = undefined;
    this.ancestorsDirty = true;
    this.evaluate(true);
  }

  /** Stops all observers and frame work. The controller can be started again. */
  stop(): void {
    if (!this.started) return;
    this.started = false;
    this.evaluation += 1;
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.mutationHub?.delete(this.mutationSubscription);
    this.mutationHub = undefined;
    this.observedDocument = undefined;
    this.observedTarget = undefined;
    this.observedHostParent = null;
    this.observedHostSlot = null;
    this.ancestorsDirty = true;
    this.observedVisibilityElements.clear();
    this.cancelFrame();
  }

  /** Re-reads the target immediately and returns its current state. */
  check(): boolean {
    return this.evaluate(true);
  }

  private evaluate(forceAncestors: boolean): boolean {
    const token = ++this.evaluation;
    const target = this.resolveTarget();
    if (this.started) this.refreshObservers(target, forceAncestors);
    const rendered = target !== null && hasRenderedLayoutBox(target);
    if (this.started && rendered !== this.lastRendered) {
      this.lastRendered = rendered;
      this.onChange(rendered);
    }
    if (this.started && this.evaluation === token) {
      // A missing lazy target needs polling until there is a real node to observe. Without
      // ResizeObserver, polling is also the fallback for stylesheet/CSSOM-only changes that do
      // not create MutationObserver records. A resolved hidden target remains observed without
      // burning a frame on every refresh interval until it becomes rendered again.
      if (!this.resizeObserver || !target) this.scheduleFrame();
      else this.cancelFrame();
    }
    return rendered;
  }

  private resolveTarget(): HTMLElement | null {
    return typeof this.target === 'function' ? this.target() : this.target;
  }

  private readCurrent(): boolean {
    const target = this.resolveTarget();
    return target !== null && hasRenderedLayoutBox(target);
  }

  private refreshObservers(target: HTMLElement | null, forceAncestors: boolean): void {
    const doc = this.host.ownerDocument;
    let needsAncestors = forceAncestors || this.ancestorsDirty;
    if (doc !== this.observedDocument) {
      this.cancelFrame();
      this.resizeObserver?.disconnect();
      this.mutationHub?.delete(this.mutationSubscription);
      this.resizeObserver = undefined;
      this.mutationHub = undefined;
      this.observedTarget = undefined;
      this.observedDocument = doc;
      needsAncestors = true;

      const ResizeObserverConstructor =
        doc.defaultView?.ResizeObserver ??
        (typeof globalThis.ResizeObserver === 'function' ? globalThis.ResizeObserver : undefined);
      if (ResizeObserverConstructor) {
        this.resizeObserver = new ResizeObserverConstructor(() => this.evaluate(false));
      }
      this.mutationHub = mutationHubFor(doc);
    }

    const targetChanged = target !== (this.observedTarget ?? null);
    const hostParent = this.host.parentNode;
    const hostSlot = this.host.assignedSlot;
    if (targetChanged || hostParent !== this.observedHostParent || hostSlot !== this.observedHostSlot) {
      needsAncestors = true;
    }

    if (needsAncestors) {
      const visibilityElements = new Set<Element>();
      const mutationRoots = new Set<ShadowRoot>();
      collectComposedAncestors(this.host, visibilityElements, mutationRoots);
      if (target && target !== this.host) {
        collectComposedAncestors(target, visibilityElements, mutationRoots);
      }
      this.observedVisibilityElements = visibilityElements;
      this.observedHostParent = hostParent;
      this.observedHostSlot = hostSlot;
      this.ancestorsDirty = false;
      this.mutationHub?.set(this.mutationSubscription, mutationRoots);
    }

    if (!targetChanged) return;
    if (this.observedTarget) this.resizeObserver?.unobserve(this.observedTarget);
    this.observedTarget = target ?? undefined;
    if (target) this.resizeObserver?.observe(target);
  }

  private mutationAffects(record: MutationRecord): boolean {
    if (record.type === 'attributes') {
      if (!this.observedVisibilityElements.has(record.target as Element)) return false;
      if (record.attributeName === 'slot') this.ancestorsDirty = true;
      return true;
    }

    const target = this.observedTarget;
    if (record.type === 'characterData') {
      return Boolean(target?.contains(record.target));
    }
    if (record.type !== 'childList') return false;
    if (target && (record.target === target || target.contains(record.target))) return true;
    for (const list of [record.addedNodes, record.removedNodes]) {
      for (const node of list) {
        if (mutationNodeContains(node, this.host) || (target && mutationNodeContains(node, target))) {
          this.ancestorsDirty = true;
          return true;
        }
      }
    }
    return false;
  }

  private scheduleFrame(): void {
    const view = this.host.ownerDocument.defaultView;
    if (!view) {
      this.cancelFrame();
      return;
    }
    if (this.frame !== undefined && this.frameView === view) return;
    this.cancelFrame();
    const generation = this.frameGeneration;
    this.frameView = view;
    this.frame = view.requestAnimationFrame(() => {
      if (this.frameGeneration !== generation) return;
      this.frame = undefined;
      this.frameView = undefined;
      if (this.started) this.evaluate(false);
    });
  }

  private cancelFrame(): void {
    this.frameGeneration += 1;
    if (this.frame === undefined) return;
    this.frameView?.cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.frameView = undefined;
  }
}
