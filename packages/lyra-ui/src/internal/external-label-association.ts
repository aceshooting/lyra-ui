/** DOM readers supplied by `form-control-label-core.ts` so this lazy chunk stays self-contained. */
export type ExternalLabelDomReaders = readonly [
  attributeOf: (el: Element, name: string) => string | null,
  closestOf: (el: Element, selector: string) => Element | null,
  firstChildOf: (node: Node) => ChildNode | null,
  hasAttributeOf: (el: Element, name: string) => boolean,
  localNameOf: (el: Element) => string,
  nextSiblingOf: (node: Node) => ChildNode | null,
  parentElementOf: (node: Node) => HTMLElement | null,
  parentNodeOf: (node: Node) => ParentNode | null,
  safeNodeType: (value: unknown) => number | undefined,
];

let attributeOf!: ExternalLabelDomReaders[0];
let closestOf!: ExternalLabelDomReaders[1];
let firstChildOf!: ExternalLabelDomReaders[2];
let hasAttributeOf!: ExternalLabelDomReaders[3];
let localNameOf!: ExternalLabelDomReaders[4];
let nextSiblingOf!: ExternalLabelDomReaders[5];
let parentElementOf!: ExternalLabelDomReaders[6];
let parentNodeOf!: ExternalLabelDomReaders[7];
let safeNodeType!: ExternalLabelDomReaders[8];

/** Binds the DOM helpers passed from `form-control-label-core.ts` on chunk load. @internal */
export function bindExternalLabelDom(readers: ExternalLabelDomReaders): void {
  [
    attributeOf,
    closestOf,
    firstChildOf,
    hasAttributeOf,
    localNameOf,
    nextSiblingOf,
    parentElementOf,
    parentNodeOf,
    safeNodeType,
  ] = readers;
}

/** Structural copy of `form-control-labels.ts`'s subscription contract: keeping this module free
 * of controller imports keeps it a self-contained lazy chunk. */
interface AssociationRootSubscription {
  update(labels: readonly HTMLLabelElement[]): void;
  disconnect(): void;
}

/*
 * The indexed external-label association observer. `form-control-labels.ts` loads this module the
 * first time a control in some root has, or may have just gained, an associated `<label>`; until
 * then a root is watched by its much smaller lean observer, which only decides whether a mutation
 * could create an association.
 */

const MAX_ASSOCIATION_CANDIDATES_PER_MUTATION = 2_048;
const MAX_ASSOCIATION_REFRESHES_PER_TASK = 256;
/** Attributes that change a label's text alternative without changing which control it names. */
const LABEL_CONTENT_ATTRIBUTES: string[] = ['hidden', 'inert', 'aria-hidden', 'aria-label', 'alt'];

function isLabelElement(node: EventTarget | null): node is HTMLLabelElement {
  return safeNodeType(node) === 1 && localNameOf(node as Element) === 'label';
}

function containingLabel(node: Node): HTMLLabelElement | null {
  const element = safeNodeType(node) === 1 ? (node as Element) : parentElementOf(node);
  const label = element ? closestOf(element, 'label') : null;
  return isLabelElement(label) ? label : null;
}

interface AssociationSubscription {
  readonly host: HTMLElement;
  readonly listener: () => void;
  id: string;
  implicitLabels: HTMLLabelElement[];
  associatedLabels: HTMLLabelElement[];
  fallbackGeneration: number;
  active: boolean;
}

interface LabelContentObservation {
  readonly subscriptions: Set<AssociationSubscription>;
  readonly observer?: MutationObserver;
}

interface AssociationRootObservation {
  readonly subscriptions: Set<AssociationSubscription>;
  readonly subscriptionsById: Map<string, Set<AssociationSubscription>>;
  readonly implicitSubscriptionsByLabel: WeakMap<HTMLLabelElement, Set<AssociationSubscription>>;
  readonly labelContentObservers: Map<HTMLLabelElement, LabelContentObservation>;
  readonly subscriptionsByHost: WeakMap<HTMLElement, AssociationSubscription>;
  readonly pending: Set<AssociationSubscription>;
  readonly observer?: MutationObserver;
  readonly ownerWindow: (Window & typeof globalThis) | null;
  cancelContinuation?: () => void;
  fallbackIterator?: SetIterator<AssociationSubscription>;
  fallbackGeneration: number;
}

/**
 * One association observer per document/shadow root, shared by every FACE control in that root.
 *
 * `ElementInternals.labels` is live but has no change event. Watching only the labels that are
 * associated *now* cannot discover the first label added later, and cannot see an associated label
 * being removed from its parent. A single root observer closes that platform gap without installing
 * one document-wide observer per control. It wakes subscribers only for mutations that can change
 * label membership or the text of a currently associated label.
 */
const associationRootObservations = new WeakMap<Node, AssociationRootObservation>();

function addSubscriptionById(observation: AssociationRootObservation, subscription: AssociationSubscription): void {
  if (!subscription.id) return;
  const subscribers = observation.subscriptionsById.get(subscription.id) ?? new Set<AssociationSubscription>();
  subscribers.add(subscription);
  observation.subscriptionsById.set(subscription.id, subscribers);
}

function removeSubscriptionById(
  observation: AssociationRootObservation,
  subscription: AssociationSubscription,
): void {
  if (!subscription.id) return;
  const subscribers = observation.subscriptionsById.get(subscription.id);
  subscribers?.delete(subscription);
  if (subscribers?.size === 0) observation.subscriptionsById.delete(subscription.id);
}

function updateSubscriptionId(
  observation: AssociationRootObservation,
  subscription: AssociationSubscription,
): void {
  const id = subscription.host.id;
  if (id === subscription.id) return;
  removeSubscriptionById(observation, subscription);
  subscription.id = id;
  addSubscriptionById(observation, subscription);
}

function addImplicitSubscription(
  observation: AssociationRootObservation,
  label: HTMLLabelElement,
  subscription: AssociationSubscription,
): void {
  const subscriptions = observation.implicitSubscriptionsByLabel.get(label) ?? new Set<AssociationSubscription>();
  subscriptions.add(subscription);
  observation.implicitSubscriptionsByLabel.set(label, subscriptions);
}

function removeImplicitSubscription(
  observation: AssociationRootObservation,
  label: HTMLLabelElement,
  subscription: AssociationSubscription,
): void {
  const subscriptions = observation.implicitSubscriptionsByLabel.get(label);
  subscriptions?.delete(subscription);
  if (subscriptions?.size === 0) observation.implicitSubscriptionsByLabel.delete(label);
}

function updateImplicitSubscriptions(
  observation: AssociationRootObservation,
  subscription: AssociationSubscription,
  labels: readonly HTMLLabelElement[],
): void {
  const next = labels.filter((label) => !label.hasAttribute('for'));
  for (const label of subscription.implicitLabels) {
    if (!next.includes(label)) removeImplicitSubscription(observation, label, subscription);
  }
  for (const label of next) {
    if (!subscription.implicitLabels.includes(label)) {
      addImplicitSubscription(observation, label, subscription);
    }
  }
  subscription.implicitLabels = next;
}

function addLabelContentSubscription(
  observation: AssociationRootObservation,
  label: HTMLLabelElement,
  subscription: AssociationSubscription,
): void {
  let entry = observation.labelContentObservers.get(label);
  if (!entry) {
    const Observer = observation.ownerWindow?.MutationObserver;
    const subscriptions = new Set<AssociationSubscription>();
    const observer = Observer === undefined
      ? undefined
      : new Observer((mutations) => {
          if (!mutations.some((mutation) => mutation.target !== label)) return;
          notifyAssociationSubscriptions(observation, subscriptions, false);
        });
    observer?.observe(label, {
      attributes: true,
      attributeFilter: LABEL_CONTENT_ATTRIBUTES,
      subtree: true,
    });
    entry = { subscriptions, observer };
    observation.labelContentObservers.set(label, entry);
  }
  entry.subscriptions.add(subscription);
}

function removeLabelContentSubscription(
  observation: AssociationRootObservation,
  label: HTMLLabelElement,
  subscription: AssociationSubscription,
): void {
  const entry = observation.labelContentObservers.get(label)!;
  entry.subscriptions.delete(subscription);
  if (entry.subscriptions.size > 0) return;
  entry.observer?.disconnect();
  observation.labelContentObservers.delete(label);
}

function updateLabelContentSubscriptions(
  observation: AssociationRootObservation,
  subscription: AssociationSubscription,
  labels: readonly HTMLLabelElement[],
): void {
  const next: HTMLLabelElement[] = [];
  for (const label of labels) {
    if (!next.includes(label)) next.push(label);
  }
  for (const label of subscription.associatedLabels) {
    if (!next.includes(label)) removeLabelContentSubscription(observation, label, subscription);
  }
  for (const label of next) {
    if (!subscription.associatedLabels.includes(label)) {
      addLabelContentSubscription(observation, label, subscription);
    }
  }
  subscription.associatedLabels = next;
}

function hasAssociationRefreshes(observation: AssociationRootObservation): boolean {
  return observation.pending.size > 0 || observation.fallbackIterator !== undefined;
}

function cancelAssociationContinuation(observation: AssociationRootObservation): void {
  observation.cancelContinuation?.();
  observation.cancelContinuation = undefined;
}

function scheduleAssociationContinuation(observation: AssociationRootObservation): void {
  if (!hasAssociationRefreshes(observation) || observation.cancelContinuation !== undefined) return;
  const callback = () => {
    observation.cancelContinuation = undefined;
    drainAssociationRefreshes(observation);
  };
  if (observation.ownerWindow) {
    const handle = observation.ownerWindow.setTimeout(callback, 0);
    observation.cancelContinuation = () => observation.ownerWindow?.clearTimeout(handle);
  } else {
    const handle = globalThis.setTimeout(callback, 0);
    observation.cancelContinuation = () => globalThis.clearTimeout(handle);
  }
}

function refreshAssociationSubscription(
  observation: AssociationRootObservation,
  subscription: AssociationSubscription,
): void {
  if (!subscription.active) return;
  subscription.listener();
  if (observation.fallbackIterator) {
    subscription.fallbackGeneration = observation.fallbackGeneration;
  }
}

function drainTargetedAssociationRefreshes(observation: AssociationRootObservation): void {
  let remaining = MAX_ASSOCIATION_REFRESHES_PER_TASK;
  for (const subscription of observation.pending) {
    observation.pending.delete(subscription);
    refreshAssociationSubscription(observation, subscription);
    if (--remaining === 0) break;
  }
  scheduleAssociationContinuation(observation);
}

function drainAssociationRefreshes(observation: AssociationRootObservation): void {
  let remaining = MAX_ASSOCIATION_REFRESHES_PER_TASK;
  for (const subscription of observation.pending) {
    observation.pending.delete(subscription);
    refreshAssociationSubscription(observation, subscription);
    if (--remaining === 0) break;
  }
  while (remaining > 0 && observation.fallbackIterator) {
    const next = observation.fallbackIterator.next();
    if (next.done) {
      observation.fallbackIterator = undefined;
      break;
    }
    if (next.value.active && next.value.fallbackGeneration !== observation.fallbackGeneration) {
      next.value.listener();
      next.value.fallbackGeneration = observation.fallbackGeneration;
    }
    remaining--;
  }
  scheduleAssociationContinuation(observation);
}

function notifyAssociationSubscriptions(
  observation: AssociationRootObservation,
  subscriptions: Iterable<AssociationSubscription>,
  fallbackAll = false,
): void {
  if (fallbackAll) {
    const continuationPending = observation.cancelContinuation !== undefined;
    observation.pending.clear();
    observation.fallbackGeneration++;
    observation.fallbackIterator = observation.subscriptions.values();
    for (const subscription of subscriptions) {
      if (subscription.active) observation.pending.add(subscription);
    }
    if (continuationPending) drainTargetedAssociationRefreshes(observation);
    else drainAssociationRefreshes(observation);
    return;
  }
  for (const subscription of subscriptions) {
    if (subscription.active) observation.pending.add(subscription);
  }
  // Mutation observers registered later in the same root must see the refreshed accessible name.
  // A continuation may already be draining a conservative all-control fallback, but a small,
  // precisely indexed mutation remains synchronous and is marked so that fallback will not read
  // the same control twice.
  drainTargetedAssociationRefreshes(observation);
}

interface AssociationCandidates {
  readonly ids: Set<string>;
  readonly implicitLabels: Set<HTMLLabelElement>;
  truncated: boolean;
  work: number;
}

function isLabelableElement(element: Element): boolean {
  const name = localNameOf(element);
  if (name === 'input') return (element as HTMLInputElement).type !== 'hidden';
  if (
    name === 'button' ||
    name === 'meter' ||
    name === 'output' ||
    name === 'progress' ||
    name === 'select' ||
    name === 'textarea'
  ) {
    return true;
  }
  return (
    name.includes('-') && (element.constructor as { formAssociated?: boolean }).formAssociated === true
  );
}

function collectAssociationElement(element: Element, result: AssociationCandidates): boolean {
  const id = attributeOf(element, 'id');
  if (id) result.ids.add(id);
  if (isLabelElement(element) && hasAttributeOf(element, 'for')) {
    if (element.htmlFor) result.ids.add(element.htmlFor);
  }
  return isLabelableElement(element);
}

/** Returns the next node in a subtree without allocating a walker or a descendant array. */
function nextAssociationNode(root: Node, current: Node): Node | null {
  const firstChild = firstChildOf(current);
  if (firstChild) return firstChild;
  let cursor: Node | null = current;
  while (cursor && cursor !== root) {
    const sibling = nextSiblingOf(cursor);
    if (sibling) return sibling;
    cursor = parentNodeOf(cursor);
  }
  return null;
}

function collectAssociationCandidates(node: Node, result: AssociationCandidates): boolean {
  let containsLabelable = false;
  let current: Node | null = node;
  while (current) {
    if (result.work >= MAX_ASSOCIATION_CANDIDATES_PER_MUTATION) {
      result.truncated = true;
      break;
    }
    result.work++;
    if (safeNodeType(current) === 1) {
      containsLabelable = collectAssociationElement(current as Element, result) || containsLabelable;
    }
    current = nextAssociationNode(node, current);
  }
  return containsLabelable;
}

function containingImplicitLabel(node: Node): HTMLLabelElement | null {
  const label = containingLabel(node);
  return label && !hasAttributeOf(label, 'for') ? label : null;
}

function collectFirstImplicitSubscription(
  observation: AssociationRootObservation,
  label: HTMLLabelElement,
  candidates: AssociationCandidates,
  affected: Set<AssociationSubscription>,
): void {
  let current: Node | null = firstChildOf(label);
  while (current) {
    if (candidates.work >= MAX_ASSOCIATION_CANDIDATES_PER_MUTATION) {
      candidates.truncated = true;
      return;
    }
    candidates.work++;
    if (
      safeNodeType(current) === 1 &&
      (isLabelableElement(current as Element) ||
        observation.subscriptionsByHost.has(current as HTMLElement))
    ) {
      const subscription = observation.subscriptionsByHost.get(current as HTMLElement);
      if (subscription) affected.add(subscription);
      return;
    }
    current = nextAssociationNode(label, current);
  }
}

function affectedAssociationSubscriptions(
  observation: AssociationRootObservation,
  mutations: readonly MutationRecord[],
): { readonly subscriptions: Set<AssociationSubscription>; readonly fallbackAll: boolean } {
  const affected = new Set<AssociationSubscription>();
  const candidates: AssociationCandidates = {
    ids: new Set<string>(),
    implicitLabels: new Set<HTMLLabelElement>(),
    truncated: false,
    work: 0,
  };

  const addIndexedCandidates = (): void => {
    for (const id of candidates.ids) {
      for (const subscription of observation.subscriptionsById.get(id) ?? []) affected.add(subscription);
    }
    for (const label of candidates.implicitLabels) {
      for (const subscription of observation.implicitSubscriptionsByLabel.get(label) ?? []) {
        affected.add(subscription);
      }
    }
  };

  for (const mutation of mutations) {
    if (candidates.work >= MAX_ASSOCIATION_CANDIDATES_PER_MUTATION) {
      candidates.truncated = true;
      break;
    }
    candidates.work++;
    const label = containingLabel(mutation.target);
    if (label) {
      if (label.hasAttribute('for')) {
        if (label.htmlFor) candidates.ids.add(label.htmlFor);
      } else {
        candidates.implicitLabels.add(label);
      }
    }
    if (mutation.type === 'characterData') continue;
    if (mutation.type === 'attributes') {
      if (safeNodeType(mutation.target) !== 1) continue;
      const target = mutation.target as Element;
      if (mutation.attributeName === 'id') {
        const oldId = mutation.oldValue ?? '';
        const id = attributeOf(target, 'id') ?? '';
        if (oldId) candidates.ids.add(oldId);
        if (id) candidates.ids.add(id);
        const hostSubscription = observation.subscriptionsByHost.get(target as HTMLElement);
        if (hostSubscription) {
          affected.add(hostSubscription);
          updateSubscriptionId(observation, hostSubscription);
        }
      } else if (mutation.attributeName === 'for' && isLabelElement(target)) {
        const oldFor = mutation.oldValue;
        if (oldFor) candidates.ids.add(oldFor);
        if (target.htmlFor) candidates.ids.add(target.htmlFor);
        for (const subscription of observation.implicitSubscriptionsByLabel.get(target) ?? []) {
          affected.add(subscription);
        }
        if (!hasAttributeOf(target, 'for')) candidates.implicitLabels.add(target);
      } else if (mutation.attributeName === 'type' && localNameOf(target) === 'input') {
        const label = containingImplicitLabel(target);
        if (label) candidates.implicitLabels.add(label);
      }
      continue;
    }
    let changedLabelableShape = false;
    for (const node of mutation.addedNodes) {
      changedLabelableShape = collectAssociationCandidates(node, candidates) || changedLabelableShape;
      if (candidates.truncated) break;
    }
    if (!candidates.truncated) {
      for (const node of mutation.removedNodes) {
        changedLabelableShape = collectAssociationCandidates(node, candidates) || changedLabelableShape;
        if (candidates.truncated) break;
      }
    }
    if (changedLabelableShape) {
      const label = containingImplicitLabel(mutation.target);
      if (label) candidates.implicitLabels.add(label);
    }
    if (candidates.truncated) break;
  }

  addIndexedCandidates();
  if (candidates.truncated) return { subscriptions: affected, fallbackAll: true };
  for (const label of candidates.implicitLabels) {
    collectFirstImplicitSubscription(observation, label, candidates, affected);
    if (candidates.truncated) return { subscriptions: affected, fallbackAll: true };
  }
  return { subscriptions: affected, fallbackAll: false };
}

/** Subscribes one control to the shared, root-indexed external-label association observer. */
export function observeIndexedLabelAssociations(
  host: HTMLElement,
  listener: () => void,
): AssociationRootSubscription {
  const root = host.getRootNode();
  let observation = associationRootObservations.get(root);
  if (!observation) {
    const Observer = host.ownerDocument.defaultView?.MutationObserver;
    const subscriptions = new Set<AssociationSubscription>();
    const subscriptionsById = new Map<string, Set<AssociationSubscription>>();
    const implicitSubscriptionsByLabel = new WeakMap<HTMLLabelElement, Set<AssociationSubscription>>();
    const subscriptionsByHost = new WeakMap<HTMLElement, AssociationSubscription>();
    const pending = new Set<AssociationSubscription>();
    const holder: { observation?: AssociationRootObservation } = {};
    const observer = Observer === undefined
      ? undefined
      : new Observer((mutations) => {
          const current = holder.observation!;
          const affected = affectedAssociationSubscriptions(current, mutations);
          notifyAssociationSubscriptions(current, affected.subscriptions, affected.fallbackAll);
        });
    observer?.observe(root, {
      attributes: true,
      attributeFilter: ['for', 'id', 'type'],
      attributeOldValue: true,
      childList: true,
      characterData: true,
      subtree: true,
    });
    observation = {
      subscriptions,
      subscriptionsById,
      implicitSubscriptionsByLabel,
      labelContentObservers: new Map(),
      subscriptionsByHost,
      pending,
      observer,
      ownerWindow: host.ownerDocument.defaultView,
      fallbackGeneration: 0,
    };
    holder.observation = observation;
    associationRootObservations.set(root, observation);
  }
  const subscription: AssociationSubscription = {
    host,
    listener,
    id: host.id,
    implicitLabels: [],
    associatedLabels: [],
    fallbackGeneration: -1,
    active: true,
  };
  observation.subscriptions.add(subscription);
  observation.subscriptionsByHost.set(host, subscription);
  addSubscriptionById(observation, subscription);
  return {
    update(labels) {
      if (!subscription.active) return;
      updateSubscriptionId(observation!, subscription);
      updateImplicitSubscriptions(observation!, subscription, labels);
      updateLabelContentSubscriptions(observation!, subscription, labels);
    },
    disconnect() {
      if (!subscription.active) return;
      subscription.active = false;
      observation!.pending.delete(subscription);
      observation!.subscriptions.delete(subscription);
      observation!.subscriptionsByHost.delete(host);
      for (const label of subscription.implicitLabels) {
        removeImplicitSubscription(observation!, label, subscription);
      }
      subscription.implicitLabels = [];
      for (const label of subscription.associatedLabels) {
        removeLabelContentSubscription(observation!, label, subscription);
      }
      subscription.associatedLabels = [];
      removeSubscriptionById(observation!, subscription);
      const current = associationRootObservations.get(root);
      if (!current || current.subscriptions.size > 0) return;
      current.observer?.disconnect();
      cancelAssociationContinuation(current);
      current.pending.clear();
      current.fallbackIterator = undefined;
      associationRootObservations.delete(root);
    },
  };
}

/**
 * Replays the records a root's lean observer collected while this module loaded, through the same
 * targeted refresh an indexed root performs for a live mutation batch. `overflow` means records
 * were dropped beyond the lean buffer bound, so every control in the root is refreshed instead.
 * `refreshHosts` refreshes controls that already had associated labels while loading so attribute
 * edits inside those labels during the async chunk load are never missed.
 */
export function replayIndexedLabelAssociations(
  root: Node,
  records: readonly MutationRecord[],
  overflow: boolean,
  refreshHosts?: readonly HTMLElement[],
): void {
  const observation = associationRootObservations.get(root);
  if (!observation || (records.length === 0 && !overflow && !refreshHosts?.length)) return;
  const affected = affectedAssociationSubscriptions(observation, records);
  if (refreshHosts) {
    for (const host of refreshHosts) {
      const subscription = observation.subscriptionsByHost.get(host);
      if (subscription) affected.subscriptions.add(subscription);
    }
  }
  notifyAssociationSubscriptions(observation, affected.subscriptions, affected.fallbackAll || overflow);
}
