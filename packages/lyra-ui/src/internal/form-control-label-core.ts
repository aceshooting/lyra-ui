import { registerFormControlLabelSupport } from './lyra-element.js';
import { visibleText } from './visible-text.js';
import { WeakList } from './weak-list.js';
import {
  attributeOf,
  closestOf,
  firstChildOf,
  hasAttributeOf,
  localNameOf,
  nextSiblingOf,
  nodeTypeOf,
  parentElementOf,
  parentNodeOf,
  querySelectorAllOf,
  querySelectorOf,
  safeNodeType,
} from './safe-dom-read.js';
import type { ExternalLabelDomReaders } from './external-label-association.js';

/**
 * The `ElementInternals` each form-associated control attached, keyed by the control.
 *
 * A `WeakMap` rather than a field on the shared base class: an instance field is inherited by all
 * components and would be published into `custom-elements.json` for every one of them, and this
 * is infrastructure state that belongs to the bridge, not public surface of every element in the
 * library. Weak keys mean a discarded control is still collectable.
 */
const attachedInternals = new WeakMap<HTMLElement, ElementInternals>();

/** Records the internals a control just attached. Called from the one place every attachment
 *  spelling bottoms out in. @internal */
export function captureFormInternals(host: HTMLElement, internals: ElementInternals): void {
  attachedInternals.set(host, internals);
}

/** The host surface external-label controllers read. Every member is optional because the same
 *  helpers serve controls built on `FormAssociated`, controls driving `ElementInternals` directly,
 *  and environments whose DOM stops short of `attachInternals()` altogether. */
export interface ExternalLabelHost extends HTMLElement {
  readonly renderRoot?: DocumentFragment | HTMLElement;
  readonly effectiveDisabled?: boolean;
  readonly disabled?: boolean;
}

/** One control's membership in its root's association observer. */
export interface AssociationRootSubscription {
  update(labels: readonly HTMLLabelElement[]): void;
  disconnect(): void;
}

/** Shared empty label list returned on zero-label fast paths (callers treat the result as read-only). */
const EMPTY_LABELS = /* @__PURE__ */ Object.freeze([]) as unknown as HTMLLabelElement[];

/** DOM-brand check for `<label>` elements across realms. @internal */
export function isLabelElement(node: EventTarget | null): node is HTMLLabelElement {
  return (
    node !== null &&
    'nodeType' in node &&
    safeNodeType(node) === 1 &&
    localNameOf(node as Node) === 'label'
  );
}

/** DOM-brand check for HTML elements across realms. @internal */
export function isHtmlElement(node: Node): node is HTMLElement {
  return nodeTypeOf(node) === 1 && 'focus' in node && 'style' in node;
}

/** Whether `label` names `host` in the DOM tree *right now*.
 *
 * Some engines update `ElementInternals.labels` only when mutation observers deliver. Label click
 * handling runs before that checkpoint, so relying on the otherwise-live list can activate the
 * control a `for` attribute named one mutation ago. Resolve the simple platform association rule
 * structurally here; `getElementById()` also preserves the first-match rule for duplicate IDs. */
export function isCurrentlyAssociatedLabel(label: HTMLLabelElement, host: HTMLElement): boolean {
  const root = host.getRootNode();
  if (label.getRootNode() !== root) return false;
  if (!label.hasAttribute('for')) {
    const control = label.control;
    return control === undefined || control === null ? label.contains(host) : control === host;
  }
  const id = label.htmlFor;
  if (id === '') return false;
  if ('getElementById' in root && typeof root.getElementById === 'function') {
    return root.getElementById(id) === host;
  }
  return [...(root as ParentNode).querySelectorAll('[id]')].find((candidate) => candidate.id === id) === host;
}

/** The `<label>` that is or contains `node`. */
function containingLabel(node: Node): HTMLLabelElement | null {
  if (isLabelElement(node)) return node;
  const element = nodeTypeOf(node) === 1 ? node : parentElementOf(node);
  const label = element && closestOf(element, 'label');
  return label && isLabelElement(label) ? label : null;
}

/** The surface of `external-label-association.ts` this module drives after loading it. */
interface IndexedLabelAssociation {
  bindExternalLabelDom?(readers: ExternalLabelDomReaders): void;
  observeIndexedLabelAssociations(host: HTMLElement, listener: () => void): AssociationRootSubscription;
  replayIndexedLabelAssociations(
    root: Node,
    records: readonly MutationRecord[],
    overflow: boolean,
    refreshHosts?: readonly HTMLElement[],
  ): void;
}

const externalLabelDomReaders: ExternalLabelDomReaders = [
  attributeOf,
  closestOf,
  firstChildOf,
  hasAttributeOf,
  localNameOf,
  nextSiblingOf,
  parentElementOf,
  parentNodeOf,
  safeNodeType,
];

/** The indexed observer once loaded; every later subscription uses it directly. */
let indexedLabelAssociation: IndexedLabelAssociation | undefined;
let indexedLabelAssociationLoad: Promise<void> | undefined;
const importIndexedLabelAssociationChunk = (): Promise<IndexedLabelAssociation> =>
  import('./external-label-association.js');
let importIndexedLabelAssociation = importIndexedLabelAssociationChunk;

/** Records a lean root retains for replay while the indexed observer loads. */
const MAX_LEAN_ASSOCIATION_RECORDS = 2_048;
/** Descendant `id`s a lean root inspects per mutation batch before handing over to the indexed observer. */
const MAX_LEAN_ID_CANDIDATES_PER_BATCH = 2_048;

/** What a root's lean association observer watches. Text edits cannot create an association, so
 *  unlike the indexed observer it skips `characterData`: a page without labels pays nothing per
 *  text edit, and the hand-over refreshes every labelled control, which reads its text again. */
const ASSOCIATION_OBSERVER_OPTIONS: MutationObserverInit = {
  attributes: true,
  attributeFilter: ['for', 'id', 'type'],
  attributeOldValue: true,
  childList: true,
  subtree: true,
};

interface LeanAssociationSubscription {
  readonly host: HTMLElement;
  readonly listener: () => void;
  labels: readonly HTMLLabelElement[];
  indexed?: AssociationRootSubscription;
}

interface LeanAssociationRoot {
  readonly root: Node;
  readonly subscriptions: Set<LeanAssociationSubscription>;
  observer?: MutationObserver;
  /** Lazily initialized: whether `root` currently contains any `<label>` element. */
  hasAnyLabel?: boolean;
  /** Records kept for replay once an association may exist; unset while none can. */
  pending?: MutationRecord[];
  overflow: boolean;
}

const leanAssociationRoots = /* @__PURE__ */ new WeakMap<Node, LeanAssociationRoot>();
/** Every entry of `leanAssociationRoots`, which cannot be listed itself. */
const leanAssociationEntries = /* @__PURE__ */ new WeakList<LeanAssociationRoot>();

function recordsContainLabel(records: readonly MutationRecord[]): boolean {
  let lastTarget: Node | undefined;
  for (const record of records) {
    if (record.target !== lastTarget) {
      lastTarget = record.target;
      if (containingLabel(record.target)) return true;
    }
    if (record.type !== 'childList') continue;
    for (const node of record.addedNodes) {
      if (nodeTypeOf(node) !== 1) continue;
      const element = node as Element;
      if (isLabelElement(element) || (element.firstElementChild !== null && querySelectorOf(element, 'label') !== null)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Whether a lean root's mutation batch could give one of its controls a label. Until then no
 * control in the root has one, so only a label appearing, a mutation inside a label, or an `id`
 * that is (or duplicates) a control's own can matter: a superset of what the indexed observer
 * would refresh for the same batch.
 */
function mayAssociateLabel(entry: LeanAssociationRoot, records: readonly MutationRecord[]): boolean {
  let ids: Set<string> | undefined;
  const controlIds = (): Set<string> =>
    (ids ??= new Set([...entry.subscriptions].map(({ host }) => host.id).filter(Boolean)));
  const isControlId = (id: string | null | undefined): boolean => !!id && controlIds().has(id);
  // Bounded like the indexed observer: past the cap, escalate to it rather than keep scanning.
  let scanned = 0;
  let lastTarget: Node | undefined;
  for (const record of records) {
    if (record.target !== lastTarget) {
      lastTarget = record.target;
      if (containingLabel(record.target)) return true;
    }
    if (record.type === 'attributes') {
      // `for`, and `type` on an input, matter only on or inside a label, handled above.
      if (record.attributeName === 'id' &&
        (isControlId(record.oldValue) || isControlId(attributeOf(record.target, 'id')))) return true;
      continue;
    }
    for (const nodes of [record.addedNodes, record.removedNodes]) {
      for (const node of nodes) {
        if (nodeTypeOf(node) !== 1) continue;
        const element = node as Element;
        if (isLabelElement(element) || (element.firstElementChild !== null && querySelectorOf(element, 'label')) || isControlId(attributeOf(element, 'id'))) {
          return true;
        }
        // Without an identified control, no descendant `id` can be (or duplicate) one.
        if (controlIds().size === 0 || element.firstElementChild === null) continue;
        for (const identified of querySelectorAllOf(element, '[id]')) {
          if (++scanned > MAX_LEAN_ID_CANDIDATES_PER_BATCH || isControlId(attributeOf(identified, 'id'))) return true;
        }
      }
    }
  }
  return false;
}

function queueLeanAssociationRecords(entry: LeanAssociationRoot, records: readonly MutationRecord[]): void {
  const retry = !indexedLabelAssociationLoad && mayAssociateLabel(entry, records);
  if (!entry.pending) {
    if (!retry && !mayAssociateLabel(entry, records)) return;
    entry.hasAnyLabel = true;
    entry.pending = [];
  }
  const { pending } = entry;
  // The replay of an overflowed root refreshes every control, so its records are not needed.
  if (entry.overflow || pending.length + records.length > MAX_LEAN_ASSOCIATION_RECORDS) {
    entry.overflow = true;
    pending.length = 0;
  } else pending.push(...records);
  // After a failed load only a mutation that can matter asks again, not every one in the root.
  if (retry) void loadExternalLabelAssociation();
}

function migrateLeanAssociationRoot(entry: LeanAssociationRoot, indexed: IndexedLabelAssociation): void {
  leanAssociationRoots.delete(entry.root);
  leanAssociationEntries.delete(entry);
  const records = [...(entry.pending ?? []), ...(entry.observer?.takeRecords() ?? [])];
  entry.observer?.disconnect();
  const refreshHosts: HTMLElement[] = [];
  for (const subscription of entry.subscriptions) {
    subscription.indexed = indexed.observeIndexedLabelAssociations(subscription.host, subscription.listener);
    subscription.indexed.update(subscription.labels);
    if (subscription.labels.length > 0) refreshHosts.push(subscription.host);
    subscription.labels = [];
  }
  // A control that stays keeps this entry reachable; it must not keep the removed ones with it.
  entry.subscriptions.clear();
  entry.pending = undefined;
  indexed.replayIndexedLabelAssociations(entry.root, records, entry.overflow, refreshHosts);
}

/**
 * Loads the indexed association observer and hands every lean root to it. Requested only once a
 * control has a label or a mutation could give it one. Lean roots keep buffering while it loads,
 * so a failed load is retried by the next such mutation and still replays everything seen.
 *
 * @internal
 */
export function loadExternalLabelAssociation(): Promise<void> {
  return (indexedLabelAssociationLoad ??= importIndexedLabelAssociation().then(
    (indexed) => {
      indexed.bindExternalLabelDom?.(externalLabelDomReaders);
      indexedLabelAssociation = indexed;
      for (const entry of leanAssociationEntries.items()) migrateLeanAssociationRoot(entry, indexed);
    },
    () => {
      indexedLabelAssociationLoad = undefined;
    },
  ));
}

/** Whether the indexed association observer has replaced the lean one. @internal */
export function isExternalLabelAssociationIndexed(): boolean {
  return indexedLabelAssociation !== undefined;
}

/** Replaces (or, with no argument, restores) the indexed observer's loader. @internal */
export function __setExternalLabelAssociationLoaderForTesting(
  loader?: () => Promise<IndexedLabelAssociation>,
): void {
  importIndexedLabelAssociation = loader ?? importIndexedLabelAssociationChunk;
  indexedLabelAssociationLoad = undefined;
}

/**
 * Subscribes one control to its root's external-label association observer.
 *
 * A root starts with a lean observer that only recognizes mutations which could create a first
 * association. A control with a label, or such a mutation, loads the indexed observer, which then
 * replays the records seen meanwhile and refreshes exactly the controls they affect. A label that
 * is already associated when the control connects is applied by the control's own refresh, before
 * and independently of that load.
 */
export function observeExternalLabelAssociations(
  host: HTMLElement,
  listener: () => void,
): AssociationRootSubscription {
  if (indexedLabelAssociation) return indexedLabelAssociation.observeIndexedLabelAssociations(host, listener);
  const root = host.getRootNode();
  let entry = leanAssociationRoots.get(root);
  if (!entry) {
    const created: LeanAssociationRoot = { root, subscriptions: new Set(), overflow: false };
    const Observer = host.ownerDocument.defaultView?.MutationObserver;
    if (Observer) {
      created.observer = new Observer((records) => {
        if (leanAssociationRoots.get(root) === created) queueLeanAssociationRecords(created, records);
      });
      created.observer.observe(root, ASSOCIATION_OBSERVER_OPTIONS);
    }
    leanAssociationRoots.set(root, (entry = created));
    leanAssociationEntries.add(created);
  }
  const lean = entry;
  const subscription: LeanAssociationSubscription = { host, listener, labels: [] };
  lean.subscriptions.add(subscription);
  let active = true;
  return {
    update(labels) {
      if (!active) return;
      if (subscription.indexed) {
        subscription.indexed.update(labels);
        return;
      }
      subscription.labels = labels;
      if (labels.length === 0) return;
      lean.hasAnyLabel = true;
      lean.pending ??= [];
      void loadExternalLabelAssociation();
    },
    disconnect() {
      if (!active) return;
      active = false;
      if (subscription.indexed) {
        subscription.indexed.disconnect();
        return;
      }
      lean.subscriptions.delete(subscription);
      if (lean.subscriptions.size > 0 || leanAssociationRoots.get(root) !== lean) return;
      lean.observer?.disconnect();
      leanAssociationRoots.delete(root);
      leanAssociationEntries.delete(lean);
    },
  };
}

function rootMayHaveLabels(root: Node): boolean {
  const entry = leanAssociationRoots.get(root);
  if (!entry || !entry.observer || entry.pending) return true;
  if (entry.hasAnyLabel === undefined) {
    // Every root a host can have (document, shadow root, fragment, element) is queryable.
    entry.hasAnyLabel = (root as ParentNode).querySelector('label') !== null;
    if (!entry.hasAnyLabel) {
      // The live query above already observed every mutation queued so far; discard those records
      // instead of re-scanning a batch-mount queue for labels that are known to be absent.
      entry.observer.takeRecords();
      return false;
    }
  }
  if (entry.hasAnyLabel) return true;
  const records = entry.observer.takeRecords();
  if (records.length === 0) return false;
  if (recordsContainLabel(records)) {
    entry.hasAnyLabel = true;
    queueLeanAssociationRecords(entry, records);
    return true;
  }
  return false;
}

/**
 * The label elements associated with `host`.
 *
 * `ElementInternals.labels` is the platform's own answer for a form-associated custom element — it
 * already resolves both `<label for>` and an ancestor `<label>`, stays live as the document
 * changes, and needs no id at all for the implicit form. On roots tracked by the lean observer
 * that currently contain zero `<label>` elements, returns a shared empty list in O(1) without
 * materializing `ElementInternals.labels`.
 */
export function resolveExternalLabels(host: ExternalLabelHost): HTMLLabelElement[] {
  const root = host.getRootNode();
  if (!rootMayHaveLabels(root)) return EMPTY_LABELS;
  const native = attachedInternals.get(host)?.labels;
  if (native) {
    if (native.length === 0) return EMPTY_LABELS;
    const resolved: HTMLLabelElement[] = [];
    for (let index = 0; index < native.length; index += 1) {
      const label = native[index] ?? null;
      if (isLabelElement(label) && isCurrentlyAssociatedLabel(label, host)) resolved.push(label);
    }
    return resolved.length > 0 ? resolved : EMPTY_LABELS;
  }
  const labels: HTMLLabelElement[] = [];
  const ancestor = host.closest('label');
  if (ancestor && isCurrentlyAssociatedLabel(ancestor, host)) labels.push(ancestor);
  // This is intentionally a constant selector plus an exact property comparison, rather than an
  // interpolated selector that needs `CSS.escape()`: the fallback exists for partial DOMs that may
  // lack both `attachInternals()` and the global `CSS` namespace.
  if (host.id && 'querySelectorAll' in root) {
    for (const found of (root as Document | ShadowRoot).querySelectorAll('label[for]')) {
      if (
        isLabelElement(found) &&
        isCurrentlyAssociatedLabel(found, host) &&
        !labels.includes(found)
      ) {
        labels.push(found);
      }
    }
  }
  return labels.length > 0 ? labels : EMPTY_LABELS;
}

/**
 * The accessible name contributed by `labels`, joined the way multiple native labels are: each
 * label's own text, in document order, separated by a single space. Whitespace-only labels drop
 * out entirely so an empty `<label>` cannot blank a real one.
 */
export function resolveExternalLabelText(
  labels: readonly HTMLLabelElement[],
  host?: Node,
): string {
  if (labels.length === 0) return '';
  if (labels.length === 1) return visibleText(labels[0]!, host);
  const parts: string[] = [];
  for (let index = 0; index < labels.length; index += 1) {
    const text = visibleText(labels[index]!, host);
    if (text !== '') parts.push(text);
  }
  return parts.join(' ');
}

/** Shared per-host external-label state so co-located presence controllers reuse resolved labels. */
export type HostExternalLabelListener = (
  labels: readonly HTMLLabelElement[],
  text?: string,
) => void;

interface HostExternalLabelHub {
  publisherCount: number;
  published?: { readonly labels: readonly HTMLLabelElement[]; readonly text?: string };
  readonly listeners: Set<HostExternalLabelListener>;
}

// Store a bare publisher count while no subscriber is attached (the common case), allocating a hub
// object and listener Set only when `subscribeHostExternalLabels()` enrolls a co-located consumer.
const hostExternalLabelHubs = new WeakMap<HTMLElement, number | HostExternalLabelHub>();

function getOrCreateHostLabelHub(host: HTMLElement): HostExternalLabelHub {
  const entry = hostExternalLabelHubs.get(host);
  if (entry !== undefined && typeof entry !== 'number') return entry;
  const hub: HostExternalLabelHub = { publisherCount: entry ?? 0, listeners: new Set() };
  hostExternalLabelHubs.set(host, hub);
  return hub;
}

/** @internal */
export function registerHostExternalLabelPublisher(host: HTMLElement): void {
  const entry = hostExternalLabelHubs.get(host);
  if (entry === undefined) hostExternalLabelHubs.set(host, 1);
  else if (typeof entry === 'number') hostExternalLabelHubs.set(host, entry + 1);
  else entry.publisherCount += 1;
}

/** @internal */
export function unregisterHostExternalLabelPublisher(host: HTMLElement): void {
  const entry = hostExternalLabelHubs.get(host);
  if (entry === undefined) return;
  if (typeof entry === 'number') {
    if (entry <= 1) hostExternalLabelHubs.delete(host);
    else hostExternalLabelHubs.set(host, entry - 1);
    return;
  }
  entry.publisherCount = Math.max(0, entry.publisherCount - 1);
  if (entry.publisherCount === 0) entry.published = undefined;
}

/** @internal */
export function publishHostExternalLabels(
  host: HTMLElement,
  labels: readonly HTMLLabelElement[],
  text?: string,
): void {
  const entry = hostExternalLabelHubs.get(host);
  if (entry === undefined || typeof entry === 'number') return;
  entry.published = { labels, text };
  for (const listener of entry.listeners) listener(labels, text);
}

/** @internal */
export function subscribeHostExternalLabels(
  host: HTMLElement,
  listener: HostExternalLabelListener,
): {
  readonly hasPublisher: () => boolean;
  readonly current: () => { readonly labels: readonly HTMLLabelElement[]; readonly text?: string } | undefined;
  readonly unsubscribe: () => void;
} {
  const hub = getOrCreateHostLabelHub(host);
  hub.listeners.add(listener);
  return {
    hasPublisher: () => hub.publisherCount > 0,
    current: () => hub.published,
    unsubscribe: () => {
      hub.listeners.delete(listener);
      if (hub.listeners.size === 0 && hostExternalLabelHubs.get(host) === hub) {
        if (hub.publisherCount > 0) hostExternalLabelHubs.set(host, hub.publisherCount);
        else hostExternalLabelHubs.delete(host);
      }
    },
  };
}

/**
 * Installs only the shared `ElementInternals` capture hook.
 *
 * This is the lean half of form-label support for a form-associated component that declares its
 * own `FORM_CONTROL_LABEL_FACTORY`. It deliberately leaves the generic factory untouched: a full
 * installer imported before or after this call therefore keeps serving every other control.
 *
 * @internal
 */
export function installFormControlInternalsCapture(): void {
  registerFormControlLabelSupport(captureFormInternals);
}
