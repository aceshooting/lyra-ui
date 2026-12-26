import { isShadowRootNode } from './dom-guards.js';
import { assignedSlotOf, getRootNodeOf, parentElementOf } from './safe-dom-read.js';

export type RenderedStateTarget = HTMLElement | (() => HTMLElement | null);

/** @internal Returns true when `element` is connected and generates at least one CSS layout box. */
export function hasRenderedLayoutBox(element: HTMLElement): boolean {
  if (!element.isConnected) return false;
  // `checkVisibility()` answers from current style; client rects need a layout. Only a `true` is
  // final: it is also `false` for a box whose content an ancestor skips.
  if (typeof element.checkVisibility === 'function' && element.checkVisibility()) return true;
  return element.getClientRects().length > 0;
}

interface RenderedStateMutationSubscription {
  affects(record: MutationRecord): boolean;
  /** Reads the new state and returns the step that reports it. */
  measure(): () => void;
}

/** Records and the subscribers that already read their state after those mutations. */
interface MutationBatch {
  readonly records: readonly MutationRecord[];
  readonly answered: Set<RenderedStateMutationSubscription>;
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
  readonly observerCtor: typeof MutationObserver;
  private documentObserved = false;
  private observedShadowRoots = new Set<ShadowRoot>();
  private idleCancel?: () => void;
  /** Records taken early by {@link answer}, waiting for one shared delivery. */
  private deferred: MutationBatch[] = [];

  constructor(
    private readonly document: Document,
    MutationObserverConstructor: typeof MutationObserver,
  ) {
    this.observerCtor = MutationObserverConstructor;
    this.observer = new MutationObserverConstructor((records) => {
      if (this.subscriptions.size === 0) return;
      this.deliver([...this.takeDeferred(), { records, answered: new Set() }]);
    });
  }

  get isIdle(): boolean {
    return this.subscriptions.size === 0;
  }

  get ownerDoc(): Document {
    return this.document;
  }

  private clearIdleTimer(): void {
    const cancel = this.idleCancel;
    this.idleCancel = undefined;
    cancel?.();
  }

  dispose(): void {
    this.clearIdleTimer();
    this.deferred = [];
    this.documentObserved = false;
    this.observedShadowRoots.clear();
    this.observer.disconnect();
    if (mutationHubs.get(this.document) === this) mutationHubs.delete(this.document);
  }

  private deliver(batches: readonly MutationBatch[]): void {
    const affected = new Set<RenderedStateMutationSubscription>();
    for (const subscription of this.subscriptions.keys()) {
      if (batches.some(({ records, answered }) =>
        !answered.has(subscription) && records.some((record) => subscription.affects(record)))) affected.add(subscription);
    }
    // Every reading comes before the first report: a report changes the page, and the next reading
    // would then force another layout.
    const reports = [...affected].map((subscription) => [subscription, subscription.measure()] as const);
    for (const [subscription, report] of reports) {
      if (this.subscriptions.has(subscription)) report();
    }
  }

  /**
   * Called when `reading` is about to read its state, or leaves. Every record queued so far describes
   * a change that reading already includes, so none of them may cost it a second one; a record
   * queued later still does. The other subscribers get these records after the current call, in one
   * delivery. Taking them also keeps a re-observing disconnect from discarding them.
   */
  answer(reading: RenderedStateMutationSubscription): void {
    for (const batch of this.deferred) batch.answered.add(reading);
    const records = this.observer.takeRecords();
    if (records.length === 0 || (this.subscriptions.size === 1 && this.subscriptions.has(reading))) return;
    this.deferred.push({ records, answered: new Set([reading]) });
    if (this.deferred.length === 1) queueMicrotask(() => {
      const batches = this.takeDeferred();
      if (batches.length > 0) this.deliver(batches);
    });
  }

  private takeDeferred(): MutationBatch[] {
    const batches = this.deferred;
    this.deferred = [];
    return batches;
  }

  set(subscription: RenderedStateMutationSubscription, roots: Set<ShadowRoot>): void {
    this.clearIdleTimer();
    const previous = this.subscriptions.get(subscription);
    if (
      previous &&
      previous.size === roots.size &&
      [...previous].every((root) => roots.has(root))
    ) {
      return;
    }
    this.answer(subscription);
    this.subscriptions.set(subscription, roots);
    // Adding observation targets keeps the others; only a root nobody observes any more needs the
    // observer rebuilt, since a MutationObserver cannot stop watching a single target.
    const added = this.count(roots, 1);
    if (previous) this.count(previous, -1);
    let hasStaleShadowRoot = false;
    for (const root of this.observedShadowRoots) {
      if (!this.rootCounts.has(root)) {
        hasStaleShadowRoot = true;
        break;
      }
    }
    if (!this.documentObserved || hasStaleShadowRoot) {
      this.rebuild();
    } else {
      for (const root of added) {
        if (!this.observedShadowRoots.has(root)) {
          this.observer.observe(root, OBSERVE_OPTIONS);
          this.observedShadowRoots.add(root);
        }
      }
    }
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
    this.answer(subscription);
    this.subscriptions.delete(subscription);
    const dropped = this.count(roots, -1);
    if (this.subscriptions.size === 0) {
      // Retain the observer across one macrotask turn so rapid overlay open/close churn reuses it
      // without disconnecting and reconstructing a document-wide MutationObserver per toggle.
      this.clearIdleTimer();
      const timerHost = this.document.defaultView ?? globalThis;
      const id = timerHost.setTimeout(() => {
        this.idleCancel = undefined;
        if (this.subscriptions.size === 0) this.dispose();
      }, 0);
      this.idleCancel = () => timerHost.clearTimeout(id);
      return;
    }
    if (dropped.length > 0) this.rebuild();
  }

  private rebuild(): void {
    // Re-observing discards queued records; the caller took them for the other subscribers.
    this.observer.disconnect();
    this.observedShadowRoots.clear();
    if (this.document.documentElement) {
      this.observer.observe(this.document.documentElement, OBSERVE_OPTIONS);
      this.documentObserved = true;
    } else {
      this.documentObserved = false;
    }
    for (const root of this.rootCounts.keys()) {
      this.observer.observe(root, OBSERVE_OPTIONS);
      this.observedShadowRoots.add(root);
    }
  }
}

function mutationHubFor(document: Document): RenderedStateMutationHub | undefined {
  const MutationObserverConstructor =
    document.defaultView?.MutationObserver ??
    (typeof globalThis.MutationObserver === 'function' ? globalThis.MutationObserver : undefined);
  const existing = mutationHubs.get(document);
  if (existing) {
    if (!MutationObserverConstructor || existing.observerCtor !== MutationObserverConstructor) {
      if (existing.isIdle) existing.dispose();
      else return existing;
    } else {
      return existing;
    }
  }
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
    const assignedSlot: HTMLSlotElement | null = assignedSlotOf(current);
    if (assignedSlot) {
      current = assignedSlot;
      continue;
    }
    const parent: HTMLElement | null = parentElementOf(current);
    if (parent) {
      current = parent;
      continue;
    }
    const root: Node = getRootNodeOf(current);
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
  private resizeObserverDocument?: Document;
  private resizeObserverCtor?: typeof ResizeObserver;
  private mutationHub?: RenderedStateMutationHub;
  private lastMutationHub?: RenderedStateMutationHub;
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
    measure: () => this.measure(false),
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
    // Disconnect without discarding the ResizeObserver so repeated start/stop cycles in the same
    // document reuse it while leaving zero observed targets when stopped.
    this.resizeObserver?.disconnect();
    const hub = this.mutationHub;
    this.mutationHub = undefined;
    if (hub) {
      hub.delete(this.mutationSubscription);
      if (hub.isIdle && (!this.host.isConnected || this.host.ownerDocument !== hub.ownerDoc)) {
        hub.dispose();
        this.lastMutationHub = undefined;
      } else {
        this.lastMutationHub = hub;
      }
    }
    this.observedDocument = undefined;
    this.observedTarget = undefined;
    this.observedHostParent = null;
    this.observedHostSlot = null;
    this.ancestorsDirty = true;
    this.observedVisibilityElements.clear();
    this.cancelFrame();
  }

  /**
   * Re-reads the target immediately and returns its current state. The reading covers every change
   * made before this call, the owner's own style and attribute writes included, so the mutation
   * records already queued for them cause no further reading.
   */
  check(): boolean {
    // Records of a former document say nothing about this one; `measure()` moves the observation.
    if (this.observedDocument === this.host.ownerDocument) this.mutationHub?.answer(this.mutationSubscription);
    return this.evaluate(true);
  }

  private evaluate(forceAncestors: boolean): boolean {
    const report = this.measure(forceAncestors);
    report();
    return report.rendered;
  }

  /** Reads the state now; the returned step reports it, unless a newer reading replaced it. */
  private measure(forceAncestors: boolean): (() => void) & { readonly rendered: boolean } {
    const token = ++this.evaluation;
    const target = this.resolveTarget();
    if (this.started) this.refreshObservers(target, forceAncestors);
    const rendered = target !== null && hasRenderedLayoutBox(target);
    return Object.assign(() => {
      if (this.evaluation === token) this.report(token, target, rendered);
    }, { rendered });
  }

  private report(token: number, target: HTMLElement | null, rendered: boolean): void {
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
      if (this.lastMutationHub && this.lastMutationHub.ownerDoc !== doc && this.lastMutationHub.isIdle) {
        this.lastMutationHub.dispose();
        this.lastMutationHub = undefined;
      }
      const prevHub = this.mutationHub;
      this.mutationHub = undefined;
      if (prevHub) {
        prevHub.delete(this.mutationSubscription);
        if (prevHub.isIdle && prevHub.ownerDoc !== doc) prevHub.dispose();
      }
      this.observedTarget = undefined;
      this.observedDocument = doc;
      needsAncestors = true;

      const ResizeObserverConstructor =
        doc.defaultView?.ResizeObserver ??
        (typeof globalThis.ResizeObserver === 'function' ? globalThis.ResizeObserver : undefined);
      if (ResizeObserverConstructor) {
        if (!this.resizeObserver || this.resizeObserverDocument !== doc || this.resizeObserverCtor !== ResizeObserverConstructor) {
          this.resizeObserver = new ResizeObserverConstructor(() => this.evaluate(false));
          this.resizeObserverDocument = doc;
          this.resizeObserverCtor = ResizeObserverConstructor;
        }
      } else {
        this.resizeObserver = undefined;
        this.resizeObserverDocument = undefined;
        this.resizeObserverCtor = undefined;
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
