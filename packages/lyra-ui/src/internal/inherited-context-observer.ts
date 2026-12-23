import {
  invalidateLyraLocaleCache,
  peekLyraDirection,
  peekLyraLocale,
  resolveLyraDirection,
  resolveLyraLocale,
} from './localization-runtime.js';
import {
  assignedSlotOf,
  domParentElement,
  flattenedParentElement,
  ownerView,
  sameNodes,
  visitAncestorChain,
} from './composed-tree.js';
import { nodeContainsSlot, someListedNode } from './dom-guards.js';
import {
  addAncestorSubscriber,
  removeAncestorSubscriber,
  subscribeInheritedAttributes,
  type InheritedAttributeRelease,
} from './inherited-attribute-hub.js';
import { requestContextUpdate } from './context-update.js';

const INHERITED_CONTEXT_ATTRIBUTES = [
  'locale',
  'lang',
  'dir',
  'class',
  'style',
  'slot',
  'name',
] as const;

type InheritedContextKind = 'locale' | 'direction';

interface InheritedContextHost extends Element {
  readonly isConnected: boolean;
  requestUpdate(): unknown;
}

interface InheritedContextState {
  localeSensitive: boolean;
  directionSensitive: boolean;
  lastLocale?: string;
  lastDirection?: 'ltr' | 'rtl';
  localeMutationSequence: number;
  directionMutationSequence: number;
  lastLocaleReadSequence: number;
  lastDirectionReadSequence: number;
  updateActive: boolean;
  activeUpdateRendered: boolean;
  activeLocale?: string;
  activeDirection?: 'ltr' | 'rtl';
  activeLocaleReadSequence?: number;
  activeDirectionReadSequence?: number;
}

interface RootObservation {
  readonly root: Node;
  readonly releaseObserver: InheritedAttributeRelease;
  readonly localeSubscribers: WeakMap<
    Element,
    Set<InheritedContextSubscription>
  >;
  readonly directionSubscribers: WeakMap<
    Element,
    Set<InheritedContextSubscription>
  >;
  readonly styleSignatures: WeakMap<Element, string>;
  readonly directionSubscriptions: Set<InheritedContextSubscription>;
  readonly slotchange?: EventListener;
  subscriberCount: number;
}

interface RootBinding {
  readonly observation: RootObservation;
  readonly ancestors: readonly Element[];
}

interface InheritedContextSubscription {
  readonly host: InheritedContextHost;
  readonly state: InheritedContextState;
  active: boolean;
  localeBindings: readonly RootBinding[];
  directionBindings: readonly RootBinding[];
  localeBound: boolean;
  directionBound: boolean;
  recheckLocale: boolean;
  recheckDirection: boolean;
  rebindLocale: boolean;
  rebindDirection: boolean;
  pendingLocaleMutationSequence?: number;
  pendingDirectionMutationSequence?: number;
  ownerLifecycle?: OwnerDocumentLifecycle;
}

interface OwnerDocumentLifecycle {
  readonly document: Document;
  readonly view: Window;
  readonly subscriptions: Set<InheritedContextSubscription>;
  readonly pagehide: EventListener;
}

const rootObservations = new WeakMap<Node, RootObservation>();
const ownerDocumentLifecycles = new WeakMap<Document, OwnerDocumentLifecycle>();
const hostStates = new WeakMap<Element, InheritedContextState>();
const hostSubscriptions = new WeakMap<Element, InheritedContextSubscription>();
const pendingSubscriptions = new Set<InheritedContextSubscription>();
let flushQueued = false;

const DIRECTION_STYLE_HINT = /(?:^|[;\s])(?:direction|all)\s*:|--(?!lr-overlay-stack-index\s*:)/i;

/**
 * Returns `''` when an inline `style` contains no `direction`, `all`, or custom-property write
 * (other than `--lr-overlay-stack-index`), so unrelated mutations like scroll-lock `overflow: hidden`
 * skip `getComputedStyle()` completely.
 */
export function directionStyleSignature(raw: string | null): string {
  return raw && (raw.includes('/*') || raw.includes('\\') || DIRECTION_STYLE_HINT.test(raw)) ? raw : '';
}

function readStyleSignature(el: Element): string | undefined {
  try {
    return directionStyleSignature(el.getAttribute('style'));
  } catch {
    return undefined;
  }
}

function observationTarget(root: Node): Node | null {
  if (root.nodeType === 9) return (root as Document).documentElement;
  return root.nodeType === 11 ? root : null;
}

function queueSubscription(
  subscription: InheritedContextSubscription,
  locale: boolean,
  direction: boolean,
  rebind = false
): void {
  if (!subscription.active || !subscription.host.isConnected) return;
  if (locale && subscription.state.localeSensitive) {
    subscription.state.localeMutationSequence += 1;
    subscription.pendingLocaleMutationSequence =
      subscription.state.localeMutationSequence;
    subscription.recheckLocale = true;
    subscription.rebindLocale ||= rebind;
  }
  if (direction && subscription.state.directionSensitive) {
    subscription.state.directionMutationSequence += 1;
    subscription.pendingDirectionMutationSequence =
      subscription.state.directionMutationSequence;
    subscription.recheckDirection = true;
    subscription.rebindDirection ||= rebind;
  }
  if (!subscription.recheckLocale && !subscription.recheckDirection) return;
  pendingSubscriptions.add(subscription);
  if (flushQueued) return;
  flushQueued = true;
  queueMicrotask(flushInheritedContextChanges);
}

function createRootObservation(
  root: Node,
  Observer: typeof MutationObserver
): RootObservation | undefined {
  const target = observationTarget(root);
  if (!target) return undefined;
  const localeSubscribers = new WeakMap<
    Element,
    Set<InheritedContextSubscription>
  >();
  const directionSubscribers = new WeakMap<
    Element,
    Set<InheritedContextSubscription>
  >();
  const styleSignatures = new WeakMap<Element, string>();
  const directionSubscriptions = new Set<InheritedContextSubscription>();
  const queueSlotChanges = (): void => {
    for (const subscription of [...directionSubscriptions]) queueSubscription(subscription, false, true, true);
  };
  let releaseObserver: InheritedAttributeRelease | undefined;
  let slotchange: EventListener | undefined;
  try {
    releaseObserver = subscribeInheritedAttributes(root, Observer, {
      attributes: INHERITED_CONTEXT_ATTRIBUTES,
      childList: root.nodeType === 11,
      changed: (records) => {
        let flattenedTreeMoved = false;
        for (const record of records) {
          if (record.type === 'childList') {
            // Only a slot can change a host's flattened ancestry without reconnecting it, and a
            // removed slot's own slotchange fires outside this root. Ordinary template commits
            // (rows inserted, moved, removed) re-derive nothing.
            flattenedTreeMoved ||=
              someListedNode(record.addedNodes, nodeContainsSlot) ||
              someListedNode(record.removedNodes, nodeContainsSlot);
            continue;
          }
          if (
            record.type !== 'attributes' ||
            (record.target as { nodeType?: number }).nodeType !== 1 ||
            typeof (record.target as Element).getAttribute !== 'function'
          )
            continue;
          const mutationTarget = record.target as Element;
          const attribute = record.attributeName;
          const localeChanged = attribute === 'locale' || attribute === 'lang';
          if (localeChanged) {
            for (const subscription of localeSubscribers.get(mutationTarget) ?? []) {
              queueSubscription(subscription, true, false);
            }
          }
          if (attribute === 'style') {
            const subs = directionSubscribers.get(mutationTarget);
            const next = subs?.size ? readStyleSignature(mutationTarget) : '';
            if (subs?.size && (next === undefined || styleSignatures.get(mutationTarget) !== next)) {
              if (next !== undefined) styleSignatures.set(mutationTarget, next);
              for (const subscription of subs) queueSubscription(subscription, false, true, false);
            }
            continue;
          }
          const directionRelevant =
            attribute === 'dir' ||
            attribute === 'class' ||
            localeChanged;
          const flattenedTreeChanged =
            attribute === 'slot' || attribute === 'name';
          if (directionRelevant || flattenedTreeChanged) {
            for (const subscription of directionSubscribers.get(mutationTarget) ?? []) {
              queueSubscription(subscription, false, true, flattenedTreeChanged);
            }
          }
        }
        if (flattenedTreeMoved) queueSlotChanges();
      },
    });
    // A live target and observer constructor were already validated above. A failed subscription
    // must abort the entire acquisition so earlier roots cannot remain partially bound.
    if (!releaseObserver) throw new Error('Unable to subscribe to inherited attributes.');
    if (root.nodeType === 11) {
      slotchange = queueSlotChanges;
      root.addEventListener('slotchange', slotchange);
    }
  } catch {
    try {
      releaseObserver?.();
    } catch {
      // Setup already failed; cleanup must not replace that failure or strand earlier roots.
    }
    if (slotchange) {
      try {
        root.removeEventListener('slotchange', slotchange);
      } catch {
        // A hostile root must not prevent transaction rollback.
      }
    }
    throw new Error('Unable to observe inherited context in the owner realm.');
  }
  const observation: RootObservation = {
    root,
    releaseObserver,
    localeSubscribers,
    directionSubscribers,
    styleSignatures,
    directionSubscriptions,
    slotchange,
    subscriberCount: 0,
  };
  rootObservations.set(root, observation);
  return observation;
}

function openShadowRoot(element: Element | null): Node | null {
  const root = element?.shadowRoot;
  return typeof root === 'object' && root?.nodeType === 11 ? root : null;
}

function groupedAncestors(
  host: InheritedContextHost,
  kind: InheritedContextKind
): Map<Node, Element[]> {
  const byRoot = new Map<Node, Element[]>();
  const visited = new Set<Element>();
  const groupAncestor = (ancestor: Element): void => {
    const root = ancestor.getRootNode();
    const group = byRoot.get(root);
    if (group) group.push(ancestor);
    else byRoot.set(root, [ancestor]);
  };
  if (kind === 'direction') {
    visitAncestorChain(flattenedParentElement(host), flattenedParentElement, visited, groupAncestor);
  }
  // A slotted host inherits CSS through its slot, but `:lang()` still follows its DOM ancestry.
  visitAncestorChain(domParentElement(host), domParentElement, visited, groupAncestor);

  // An unassigned light child cannot yet expose its eventual slot in the flattened-parent walk.
  // When the parent has an open root, share one root-level slotchange listener so later slot
  // insertion/name changes can rebind it. Closed roots deliberately expose no equivalent handle.
  // Every unassigned element of the flattened chain counts, not only the host: a host inside a
  // light-DOM wrapper reaches its slot through that wrapper's own later assignment.
  if (kind === 'direction') {
    const prospective = (element: Element): void => {
      if (assignedSlotOf(element)) return;
      const prospectiveSlotRoot = openShadowRoot(element.parentElement);
      if (prospectiveSlotRoot && !byRoot.has(prospectiveSlotRoot))
        byRoot.set(prospectiveSlotRoot, []);
    };
    prospective(host);
    visitAncestorChain(flattenedParentElement(host), flattenedParentElement, new Set(), prospective);
  }
  return byRoot;
}

function releaseObservationReference(observation: RootObservation): void {
  observation.subscriberCount -= 1;
  if (observation.subscriberCount !== 0) return;
  if (rootObservations.get(observation.root) === observation) {
    rootObservations.delete(observation.root);
  }
  if (observation.slotchange) {
    try {
      observation.root.removeEventListener(
        'slotchange',
        observation.slotchange
      );
    } catch {
      // A hostile root must not prevent releasing the underlying observer.
    }
  }
  try {
    observation.releaseObserver();
  } catch {
    // The registry has already retired an unusable hostile observer.
  }
}

function releaseUnattachedBindings(bindings: readonly RootBinding[]): void {
  for (const { observation } of bindings)
    releaseObservationReference(observation);
}

function releaseOwnerLifecycle(
  subscription: InheritedContextSubscription
): void {
  const lifecycle = subscription.ownerLifecycle;
  if (!lifecycle) return;
  subscription.ownerLifecycle = undefined;
  lifecycle.subscriptions.delete(subscription);
  if (lifecycle.subscriptions.size !== 0) return;
  try {
    lifecycle.view.removeEventListener('pagehide', lifecycle.pagehide);
  } catch {
    // A discarded/hostile owner window must not strand the weak registry entry.
  }
  ownerDocumentLifecycles.delete(lifecycle.document);
}

function ensureOwnerLifecycle(
  subscription: InheritedContextSubscription
): void {
  const ownerDocument = subscription.host.ownerDocument;
  if (subscription.ownerLifecycle?.document === ownerDocument) return;
  releaseOwnerLifecycle(subscription);
  const view = ownerView(subscription.host);
  if (!view) return;
  let lifecycle = ownerDocumentLifecycles.get(ownerDocument);
  if (!lifecycle) {
    const subscriptions = new Set<InheritedContextSubscription>();
    const pagehide: EventListener = (event) => {
      // A persisted page remains live in the back-forward cache and must resume with its bindings.
      if ((event as Event & { persisted?: boolean }).persisted === true) return;
      for (const active of [...subscriptions])
        stopInheritedContextObservation(active);
    };
    lifecycle = { document: ownerDocument, view, subscriptions, pagehide };
    try {
      view.addEventListener('pagehide', pagehide);
    } catch {
      return;
    }
    ownerDocumentLifecycles.set(ownerDocument, lifecycle);
  }
  lifecycle.subscriptions.add(subscription);
  subscription.ownerLifecycle = lifecycle;
}

function acquireRootBindings(
  host: InheritedContextHost,
  kind: InheritedContextKind
): RootBinding[] | undefined {
  const view = ownerView(host);
  if (view === undefined) return undefined;
  if (view === null) return [];
  let Observer: typeof MutationObserver | undefined;
  try {
    Observer = view.MutationObserver;
  } catch {
    return undefined;
  }
  if (!Observer) return undefined;
  const bindings: RootBinding[] = [];
  try {
    for (const [root, ancestors] of groupedAncestors(host, kind)) {
      const observation =
        rootObservations.get(root) ?? createRootObservation(root, Observer);
      if (!observation) continue;
      observation.subscriberCount += 1;
      bindings.push({ observation, ancestors });
    }
    return bindings;
  } catch {
    releaseUnattachedBindings(bindings);
    return undefined;
  }
}

function attachBindings(
  subscription: InheritedContextSubscription,
  kind: InheritedContextKind,
  bindings: readonly RootBinding[]
): void {
  for (const { observation, ancestors } of bindings) {
    const map =
      kind === 'locale'
        ? observation.localeSubscribers
        : observation.directionSubscribers;
    for (const ancestor of ancestors) {
      if (kind === 'direction' && !map.has(ancestor)) {
        const sig = readStyleSignature(ancestor);
        if (sig !== undefined) observation.styleSignatures.set(ancestor, sig);
      }
      addAncestorSubscriber(map, ancestor, subscription);
    }
    if (kind === 'direction')
      observation.directionSubscriptions.add(subscription);
  }
}

function detachBindings(
  subscription: InheritedContextSubscription,
  kind: InheritedContextKind,
  bindings: readonly RootBinding[]
): void {
  for (const { observation, ancestors } of bindings) {
    const map =
      kind === 'locale'
        ? observation.localeSubscribers
        : observation.directionSubscribers;
    for (const ancestor of ancestors) {
      removeAncestorSubscriber(map, ancestor, subscription);
      if (kind === 'direction' && !map.has(ancestor)) {
        observation.styleSignatures.delete(ancestor);
      }
    }
    if (kind === 'direction')
      observation.directionSubscriptions.delete(subscription);
  }
}

function currentBindings(
  subscription: InheritedContextSubscription,
  kind: InheritedContextKind
): readonly RootBinding[] {
  return kind === 'locale'
    ? subscription.localeBindings
    : subscription.directionBindings;
}

function setCurrentBindings(
  subscription: InheritedContextSubscription,
  kind: InheritedContextKind,
  bindings: readonly RootBinding[]
): void {
  if (kind === 'locale') {
    subscription.localeBindings = bindings;
    subscription.localeBound = true;
  } else {
    subscription.directionBindings = bindings;
    subscription.directionBound = true;
  }
}

function bind(
  subscription: InheritedContextSubscription,
  kind: InheritedContextKind
): boolean {
  ensureOwnerLifecycle(subscription);
  const bindings = acquireRootBindings(subscription.host, kind);
  if (!bindings) return false;
  attachBindings(subscription, kind, bindings);
  setCurrentBindings(subscription, kind, bindings);
  return true;
}

function sameBindings(
  previous: readonly RootBinding[],
  next: readonly RootBinding[]
): boolean {
  return (
    previous.length === next.length &&
    previous.every((binding, index) => {
      const other = next[index]!;
      return (
        binding.observation === other.observation &&
        sameNodes(binding.ancestors, other.ancestors)
      );
    })
  );
}

function rebind(
  subscription: InheritedContextSubscription,
  kind: InheritedContextKind
): boolean {
  ensureOwnerLifecycle(subscription);
  const next = acquireRootBindings(subscription.host, kind);
  if (!next) return false;
  const previous = currentBindings(subscription, kind);
  if (sameBindings(previous, next)) {
    // Unchanged ancestry (the common case after an unrelated slot change): keep the attached
    // maps and just return the root references the probe acquired.
    releaseUnattachedBindings(next);
    return true;
  }
  detachBindings(subscription, kind, previous);
  releaseUnattachedBindings(previous);
  attachBindings(subscription, kind, next);
  setCurrentBindings(subscription, kind, next);
  return true;
}

function activate(
  subscription: InheritedContextSubscription,
  kind: InheritedContextKind
): void {
  if (kind === 'locale') {
    subscription.state.localeSensitive = true;
    if (!subscription.localeBound) bind(subscription, kind);
  } else {
    subscription.state.directionSensitive = true;
    if (!subscription.directionBound) bind(subscription, kind);
  }
}

function flushInheritedContextChanges(): void {
  flushQueued = false;
  const pending = [...pendingSubscriptions];
  pendingSubscriptions.clear();
  for (const subscription of pending) {
    const checkLocale = subscription.recheckLocale;
    const checkDirection = subscription.recheckDirection;
    const rebindLocale = subscription.rebindLocale;
    const rebindDirection = subscription.rebindDirection;
    const pendingLocaleMutationSequence =
      subscription.pendingLocaleMutationSequence;
    const pendingDirectionMutationSequence =
      subscription.pendingDirectionMutationSequence;
    subscription.recheckLocale = false;
    subscription.recheckDirection = false;
    subscription.rebindLocale = false;
    subscription.rebindDirection = false;
    subscription.pendingLocaleMutationSequence = undefined;
    subscription.pendingDirectionMutationSequence = undefined;
    if (!subscription.active || !subscription.host.isConnected) continue;

    if (rebindLocale) rebind(subscription, 'locale');
    if (rebindDirection) rebind(subscription, 'direction');
    // The memoized values are the fallback baseline below, so read them before invalidating.
    const memoizedLocale = peekLyraLocale(subscription.host);
    const memoizedDirection = peekLyraDirection(subscription.host);
    invalidateLyraLocaleCache(subscription.host);
    let changed = false;
    const localeAlreadyRendered =
      pendingLocaleMutationSequence !== undefined &&
      subscription.state.lastLocaleReadSequence >=
        pendingLocaleMutationSequence;
    const directionAlreadyRendered =
      pendingDirectionMutationSequence !== undefined &&
      subscription.state.lastDirectionReadSequence >=
        pendingDirectionMutationSequence;
    if (
      checkLocale &&
      pendingLocaleMutationSequence !== undefined &&
      !localeAlreadyRendered
    ) {
      try {
        const previousLocale =
          subscription.state.lastLocale ?? memoizedLocale;
        const locale = resolveLyraLocale(subscription.host);
        changed ||= previousLocale !== undefined && locale !== previousLocale;
      } catch {
        // A hostile owner document must not turn observer delivery into an uncaught microtask.
      }
    }
    if (
      checkDirection &&
      pendingDirectionMutationSequence !== undefined &&
      !directionAlreadyRendered
    ) {
      try {
        const previousDirection =
          subscription.state.lastDirection ?? memoizedDirection;
        const direction = resolveLyraDirection(subscription.host);
        changed ||=
          previousDirection !== undefined && direction !== previousDirection;
      } catch {
        // Keep the previous rendered baseline so a later mutation can retry.
      }
    }
    if (changed) requestContextUpdate(subscription.host);
  }
}

/**
 * Enrolls one connected Lyra host in shared owner-realm observers. Roots are acquired lazily only
 * after the host consumes locale or direction. Sensitivity and the last rendered baselines live
 * in a weak per-host state so disconnect/reconnect, reparenting and adoption can compare the new
 * tree without keeping a detached host alive.
 */
export function observeInheritedContext(
  host: InheritedContextHost
): () => void {
  const previous = hostSubscriptions.get(host);
  if (previous?.active) stopInheritedContextObservation(previous);
  const state = hostStates.get(host) ?? {
    localeSensitive: false,
    directionSensitive: false,
    localeMutationSequence: 0,
    directionMutationSequence: 0,
    lastLocaleReadSequence: 0,
    lastDirectionReadSequence: 0,
    updateActive: false,
    activeUpdateRendered: false,
  };
  hostStates.set(host, state);
  const subscription: InheritedContextSubscription = {
    host,
    state,
    active: true,
    localeBindings: [],
    directionBindings: [],
    localeBound: false,
    directionBound: false,
    recheckLocale: false,
    recheckDirection: false,
    rebindLocale: false,
    rebindDirection: false,
  };
  hostSubscriptions.set(host, subscription);
  if (state.localeSensitive) {
    activate(subscription, 'locale');
    queueSubscription(subscription, true, false);
  }
  if (state.directionSensitive) {
    activate(subscription, 'direction');
    queueSubscription(subscription, false, true);
  }
  return () => stopInheritedContextObservation(subscription);
}

function stopInheritedContextObservation(
  subscription: InheritedContextSubscription
): void {
  if (!subscription.active) return;
  subscription.active = false;
  pendingSubscriptions.delete(subscription);
  detachBindings(subscription, 'locale', subscription.localeBindings);
  releaseUnattachedBindings(subscription.localeBindings);
  detachBindings(subscription, 'direction', subscription.directionBindings);
  releaseUnattachedBindings(subscription.directionBindings);
  subscription.localeBindings = [];
  subscription.directionBindings = [];
  subscription.localeBound = false;
  subscription.directionBound = false;
  releaseOwnerLifecycle(subscription);
  if (hostSubscriptions.get(subscription.host) === subscription)
    hostSubscriptions.delete(subscription.host);
}

/** Records that a connected host's rendered output consumed inherited locale. */
export function recordInheritedLocaleRead(
  host: Element,
  locale: string | undefined
): void {
  const subscription = hostSubscriptions.get(host);
  if (!subscription?.active || locale === undefined) return;
  activate(subscription, 'locale');
  if (
    subscription.state.updateActive &&
    (!subscription.state.activeUpdateRendered ||
      subscription.state.activeLocale === undefined)
  ) {
    subscription.state.activeLocale = locale;
    subscription.state.activeLocaleReadSequence =
      subscription.state.localeMutationSequence;
  } else if (subscription.pendingLocaleMutationSequence === undefined) {
    // A read outside an update is the newest baseline when no change awaits delivery; keeping the
    // first one forever would let a later switch back to it go unnoticed.
    subscription.state.lastLocale = locale;
    subscription.state.lastLocaleReadSequence = subscription.state.localeMutationSequence;
  } else {
    // A change is pending: this read may already see it, so it must not hide it from delivery.
    subscription.state.lastLocale ??= locale;
  }
}

/** Records that a connected host's rendered output consumed inherited CSS direction. */
export function recordInheritedDirectionRead(
  host: Element,
  direction: 'ltr' | 'rtl'
): void {
  const subscription = hostSubscriptions.get(host);
  if (!subscription?.active) return;
  activate(subscription, 'direction');
  if (
    subscription.state.updateActive &&
    (!subscription.state.activeUpdateRendered ||
      subscription.state.activeDirection === undefined)
  ) {
    subscription.state.activeDirection = direction;
    subscription.state.activeDirectionReadSequence =
      subscription.state.directionMutationSequence;
  } else if (subscription.pendingDirectionMutationSequence === undefined) {
    subscription.state.lastDirection = direction;
    subscription.state.lastDirectionReadSequence = subscription.state.directionMutationSequence;
  } else {
    subscription.state.lastDirection ??= direction;
  }
}

/** Begins one Lit update epoch so observer delivery can recognize context already rendered. */
export function beginInheritedContextUpdate(host: Element): void {
  const state = hostStates.get(host);
  if (!state || state.updateActive) return;
  state.updateActive = true;
  state.activeUpdateRendered = false;
  state.activeLocale = undefined;
  state.activeDirection = undefined;
  state.activeLocaleReadSequence = undefined;
  state.activeDirectionReadSequence = undefined;
}

/** Records that the active update reached Lit's DOM commit rather than being skipped. */
export function markInheritedContextUpdateRendered(host: Element): void {
  const state = hostStates.get(host);
  if (state?.updateActive) state.activeUpdateRendered = true;
}

/** Commits or discards reads staged during one Lit update epoch. */
export function finishInheritedContextUpdate(host: Element): void {
  const state = hostStates.get(host);
  if (!state?.updateActive) return;
  if (state.activeUpdateRendered) {
    if (
      state.activeLocale !== undefined &&
      state.activeLocaleReadSequence !== undefined
    ) {
      state.lastLocale = state.activeLocale;
      state.lastLocaleReadSequence = state.activeLocaleReadSequence;
    }
    if (
      state.activeDirection !== undefined &&
      state.activeDirectionReadSequence !== undefined
    ) {
      state.lastDirection = state.activeDirection;
      state.lastDirectionReadSequence = state.activeDirectionReadSequence;
    }
  }
  state.updateActive = false;
  state.activeUpdateRendered = false;
  state.activeLocale = undefined;
  state.activeDirection = undefined;
  state.activeLocaleReadSequence = undefined;
  state.activeDirectionReadSequence = undefined;
}

/**
 * Captures a direction-sensitive host's rendered baseline before a synchronous host attribute
 * callback invalidates its cache. `slot` additionally changes the flattened ancestor chain.
 */
export function queueInheritedDirectionChange(
  host: Element,
  flattenedTreeChanged = false
): void {
  const subscription = hostSubscriptions.get(host);
  if (!subscription?.active) return;
  queueSubscription(subscription, false, true, flattenedTreeChanged);
}

/**
 * Bitmask of inherited channels actively observed for `host` with no pending same-task mutations:
 * bit 1 for locale, bit 2 for direction. Flushes bound root hubs so a synchronous ancestor mutation
 * followed by a property write in the same task invalidates the affected channel immediately.
 */
export function observedInheritedChannels(host: Element): number {
  const subscription = hostSubscriptions.get(host);
  if (!subscription?.active) return 0;
  for (let i = 0; i < subscription.localeBindings.length; i += 1) {
    subscription.localeBindings[i]!.observation.releaseObserver.flush();
  }
  for (let i = 0; i < subscription.directionBindings.length; i += 1) {
    subscription.directionBindings[i]!.observation.releaseObserver.flush();
  }
  return (
    (subscription.localeBound && !subscription.recheckLocale ? 1 : 0) |
    (subscription.directionBound && !subscription.recheckDirection ? 2 : 0)
  );
}
