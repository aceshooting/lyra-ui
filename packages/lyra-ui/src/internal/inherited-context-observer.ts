import {
  addAncestorSubscriber,
  removeAncestorSubscriber,
  subscribeInheritedAttributes,
  type InheritedAttributeRelease,
} from './inherited-attribute-hub.js';

/** Shared base helpers passed from `lyra-element.ts` on chunk load so only `inherited-attribute-hub.ts`
 *  remains statically imported by this lazy chunk. */
export type InheritedContextHelpers = readonly [
  invalidateLyraLocaleCache: (host: Element) => void,
  peekLyraLocale: (host: Element) => string | undefined,
  peekLyraDirection: (host: Element) => 'ltr' | 'rtl' | undefined,
  resolveLyraDirection: (host: Element) => 'ltr' | 'rtl',
  resolveLyraLocale: (host: Element) => string,
  resolveLyraLocaleWithHostOverride: (host: Element, localeOverride: string) => string,
  assignedSlotOf: (element: Node) => Element | null,
  domParentElement: (element: Element) => Element | null,
  flattenedParentElement: (element: Element) => Element | null,
  ownerView: (host: Element) => (Window & typeof globalThis) | null | undefined,
  nodeContainsSlot: (node: Node) => boolean,
  containsOf: (container: Node, other: Node | null) => boolean,
  attributeOf: (el: Element, name: string) => string | null,
  getRootNodeOf: (node: Node) => Node,
  isConnectedOf: (node: Node) => boolean,
  ownerDocumentOf: (node: Node) => Document | null,
  parentElementOf: (node: Node) => HTMLElement | null,
  safeNodeType: (value: unknown) => number | undefined,
  shadowRootOf: (el: Element) => ShadowRoot | null,
  requestContextUpdate: (host: Element & { requestUpdate(): unknown }) => void,
];

let invalidateLyraLocaleCache!: InheritedContextHelpers[0];
let peekLyraLocale!: InheritedContextHelpers[1];
let peekLyraDirection!: InheritedContextHelpers[2];
let resolveLyraDirection!: InheritedContextHelpers[3];
let resolveLyraLocale!: InheritedContextHelpers[4];
let resolveLyraLocaleWithHostOverride!: InheritedContextHelpers[5];
let assignedSlotOf!: InheritedContextHelpers[6];
let domParentElement!: InheritedContextHelpers[7];
let flattenedParentElement!: InheritedContextHelpers[8];
let ownerView!: InheritedContextHelpers[9];
let nodeContainsSlot!: InheritedContextHelpers[10];
let containsOf!: InheritedContextHelpers[11];
let attributeOf!: InheritedContextHelpers[12];
let getRootNodeOf!: InheritedContextHelpers[13];
let isConnectedOf!: InheritedContextHelpers[14];
let ownerDocumentOf!: InheritedContextHelpers[15];
let parentElementOf!: InheritedContextHelpers[16];
let safeNodeType!: InheritedContextHelpers[17];
let shadowRootOf!: InheritedContextHelpers[18];
let requestContextUpdate!: InheritedContextHelpers[19];

/** Binds the static base helpers passed from `lyra-element.ts` when this observer loads. @internal */
export function bindInheritedContextHelpers(helpers: InheritedContextHelpers): void {
  [
    invalidateLyraLocaleCache,
    peekLyraLocale,
    peekLyraDirection,
    resolveLyraDirection,
    resolveLyraLocale,
    resolveLyraLocaleWithHostOverride,
    assignedSlotOf,
    domParentElement,
    flattenedParentElement,
    ownerView,
    nodeContainsSlot,
    containsOf,
    attributeOf,
    getRootNodeOf,
    isConnectedOf,
    ownerDocumentOf,
    parentElementOf,
    safeNodeType,
    shadowRootOf,
    requestContextUpdate,
  ] = helpers;
}

function visitAncestorChain(
  first: Element | null,
  parent: (element: Element) => Element | null,
  visited: Set<Element>,
  visit: (element: Element) => void,
): void {
  for (let element = first; element && !visited.has(element); element = parent(element)) {
    visited.add(element);
    visit(element);
  }
}

function sameNodes(left: readonly Node[], right: readonly Node[]): boolean {
  return left.length === right.length && left.every((node, index) => node === right[index]);
}

function someListedNode(nodes: ArrayLike<Node>, predicate: (node: Node) => boolean): boolean {
  for (let index = 0; index < nodes.length; index += 1) if (predicate(nodes[index]!)) return true;
  return false;
}

const LOCALE_CONTEXT_ATTRIBUTES = ['locale', 'lang'] as const;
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

/** What a host last did with one inherited value. */
interface ContextBaseline<T> {
  /** Value the last committed render consumed. */
  rendered?: T;
  /** Oldest value read outside an update (a validation message, say) since the last render that
   *  consumed one or the last delivered change. Separate from the rendered one, so such a read
   *  cannot hide output that still shows the previous value. */
  unrendered?: T;
  /** First value the active update read. */
  active?: T;
}

interface InheritedContextState {
  localeSensitive: boolean;
  directionSensitive: boolean;
  readonly locale: ContextBaseline<string>;
  readonly direction: ContextBaseline<'ltr' | 'rtl'>;
  updateActive: boolean;
  activeUpdateRendered: boolean;
}

interface RootObservation {
  readonly root: Node;
  readonly localeSubscribers: WeakMap<
    Element,
    Set<InheritedContextSubscription>
  >;
  readonly documentLocaleSubscriptions: Set<InheritedContextSubscription>;
  readonly directionSubscribers: WeakMap<
    Element,
    Set<InheritedContextSubscription>
  >;
  readonly styleSignatures: WeakMap<Element, string>;
  readonly directionSubscriptions: Set<InheritedContextSubscription>;
  localeRelease?: InheritedAttributeRelease;
  directionRelease?: InheritedAttributeRelease;
  slotchange?: EventListener;
  localeCount: number;
  directionCount: number;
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
  documentLocaleObservation?: RootObservation;
  documentLocaleAnchor?: Element;
  directionBindings: readonly RootBinding[];
  localeBound: boolean;
  directionBound: boolean;
  recheckLocale: boolean;
  recheckDirection: boolean;
  rebindDirection: boolean;
  ownerLifecycle?: OwnerDocumentLifecycle;
}

interface OwnerDocumentLifecycle {
  readonly document: Document;
  readonly view: Window;
  readonly subscriptions: Set<InheritedContextSubscription>;
  readonly pagehide: EventListener;
}

const rootObservations = /* @__PURE__ */ new WeakMap<Node, RootObservation>();
const ownerDocumentLifecycles = /* @__PURE__ */ new WeakMap<Document, OwnerDocumentLifecycle>();
const hostStates = /* @__PURE__ */ new WeakMap<Element, InheritedContextState>();
const hostSubscriptions = /* @__PURE__ */ new WeakMap<Element, InheritedContextSubscription>();
const pendingSubscriptions = /* @__PURE__ */ new Set<InheritedContextSubscription>();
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

function readStyleSignature(el: Element): string {
  return directionStyleSignature(attributeOf(el, 'style'));
}

function observationTarget(root: Node): Node | null {
  const type = safeNodeType(root);
  if (type === 9) return (root as Document).documentElement;
  return type === 11 ? root : null;
}

function queueSubscription(
  subscription: InheritedContextSubscription,
  locale: boolean,
  direction: boolean,
  rebind = false
): void {
  if (!subscription.active || !isConnectedOf(subscription.host)) return;
  if (locale && subscription.state.localeSensitive) {
    subscription.recheckLocale = true;
  }
  if ((direction || rebind) && subscription.state.directionSensitive) {
    if (direction) subscription.recheckDirection = true;
    if (rebind) subscription.rebindDirection = true;
  }
  if (!subscription.recheckLocale && !subscription.recheckDirection && !subscription.rebindDirection) return;
  pendingSubscriptions.add(subscription);
  if (flushQueued) return;
  flushQueued = true;
  queueMicrotask(flushInheritedContextChanges);
}

function createRootObservation(root: Node): RootObservation | undefined {
  if (!observationTarget(root)) return undefined;
  const observation: RootObservation = {
    root,
    localeSubscribers: new WeakMap(),
    documentLocaleSubscriptions: new Set(),
    directionSubscribers: new WeakMap(),
    styleSignatures: new WeakMap(),
    directionSubscriptions: new Set(),
    localeCount: 0,
    directionCount: 0,
    subscriberCount: 0,
  };
  rootObservations.set(root, observation);
  return observation;
}

function ensureObservationChannel(
  observation: RootObservation,
  kind: InheritedContextKind,
  Observer: typeof MutationObserver,
): void {
  const isDirection = kind === 'direction';
  if (isDirection ? observation.directionRelease : observation.localeRelease) return;
  const queueSlotChanges = (): void => {
    for (const subscription of [...observation.directionSubscriptions]) {
      queueSubscription(subscription, false, false, true);
    }
  };
  let release: InheritedAttributeRelease | undefined;
  let slotchange: EventListener | undefined;
  try {
    release = subscribeInheritedAttributes(observation.root, Observer, {
      attributes: isDirection ? INHERITED_CONTEXT_ATTRIBUTES : LOCALE_CONTEXT_ATTRIBUTES,
      childList: isDirection && safeNodeType(observation.root) === 11,
      changed: (records) => {
        let flattenedTreeMoved = false;
        for (const record of records) {
          if (record.type === 'childList') {
            flattenedTreeMoved ||=
              someListedNode(record.addedNodes, nodeContainsSlot) ||
              someListedNode(record.removedNodes, nodeContainsSlot);
            continue;
          }
          if (
            record.type !== 'attributes' ||
            safeNodeType(record.target) !== 1
          ) {
            continue;
          }
          const mutationTarget = record.target as Element;
          if (!isDirection) {
            for (const subscription of observation.localeSubscribers.get(mutationTarget) ?? []) {
              queueSubscription(subscription, true, false);
            }
            if (observation.documentLocaleSubscriptions.size > 0) {
              let docElement: Element | null = null;
              let docElementFailed = false;
              try {
                docElement = (observation.root as Document).documentElement;
              } catch {
                docElementFailed = true;
              }
              const isDocElement = docElementFailed || mutationTarget === docElement;
              for (const subscription of observation.documentLocaleSubscriptions) {
                const anchor = subscription.documentLocaleAnchor ?? subscription.host;
                let affected = isDocElement || mutationTarget === anchor;
                if (!affected) {
                  try {
                    affected = containsOf(mutationTarget, anchor);
                  } catch {
                    affected = true;
                  }
                }
                if (affected) queueSubscription(subscription, true, false);
              }
            }
            continue;
          }
          const attribute = record.attributeName;
          if (attribute === 'style') {
            const subs = observation.directionSubscribers.get(mutationTarget);
            if (subs?.size) {
              const next = readStyleSignature(mutationTarget);
              if (observation.styleSignatures.get(mutationTarget) !== next) {
                observation.styleSignatures.set(mutationTarget, next);
                for (const subscription of subs) queueSubscription(subscription, false, true, false);
              }
            }
            continue;
          }
          const flattenedTreeChanged = attribute === 'slot' || attribute === 'name';
          if (
            flattenedTreeChanged ||
            attribute === 'dir' ||
            attribute === 'class' ||
            attribute === 'locale' ||
            attribute === 'lang'
          ) {
            for (const subscription of observation.directionSubscribers.get(mutationTarget) ?? []) {
              queueSubscription(subscription, false, true, flattenedTreeChanged);
            }
          }
        }
        if (flattenedTreeMoved) queueSlotChanges();
      },
    });
    if (!release) throw new Error('Unable to subscribe to inherited attributes.');
    if (isDirection && safeNodeType(observation.root) === 11) {
      slotchange = queueSlotChanges;
      observation.root.addEventListener('slotchange', slotchange);
    }
  } catch {
    try {
      release?.();
    } catch {
      // Setup already failed; cleanup must not replace that failure or strand earlier roots.
    }
    if (slotchange) {
      try {
        observation.root.removeEventListener('slotchange', slotchange);
      } catch {
        // A hostile root must not prevent transaction rollback.
      }
    }
    throw new Error('Unable to observe inherited context in the owner realm.');
  }
  if (isDirection) {
    observation.directionRelease = release;
    observation.slotchange = slotchange;
  } else {
    observation.localeRelease = release;
  }
}

function openShadowRoot(element: Element | null): Node | null {
  return element ? shadowRootOf(element) : null;
}

function groupedAncestors(
  host: InheritedContextHost,
  kind: InheritedContextKind
): Map<Node, Element[]> {
  const byRoot = new Map<Node, Element[]>();
  const visited = new Set<Element>();
  const groupAncestor = (ancestor: Element): void => {
    const root = getRootNodeOf(ancestor);
    const group = byRoot.get(root);
    if (group) group.push(ancestor);
    else byRoot.set(root, [ancestor]);
  };
  let prospectiveRoots: Node[] | undefined;
  if (kind === 'direction') {
    const recordProspective = (element: Element): void => {
      if (assignedSlotOf(element)) return;
      const prospectiveSlotRoot = openShadowRoot(parentElementOf(element));
      if (prospectiveSlotRoot) (prospectiveRoots ??= []).push(prospectiveSlotRoot);
    };
    recordProspective(host);
    visitAncestorChain(flattenedParentElement(host), flattenedParentElement, visited, (ancestor) => {
      groupAncestor(ancestor);
      recordProspective(ancestor);
    });
  }
  // A slotted host inherits CSS through its slot, but `:lang()` still follows its DOM ancestry.
  visitAncestorChain(domParentElement(host), domParentElement, visited, groupAncestor);
  if (prospectiveRoots) {
    for (const root of prospectiveRoots) {
      if (!byRoot.has(root)) byRoot.set(root, []);
    }
  }
  return byRoot;
}

function releaseObservationReference(observation: RootObservation, kind: InheritedContextKind): void {
  const isDirection = kind === 'direction';
  observation.subscriberCount -= 1;
  const remaining = isDirection ? (observation.directionCount -= 1) : (observation.localeCount -= 1);
  if (observation.subscriberCount === 0 && rootObservations.get(observation.root) === observation) {
    rootObservations.delete(observation.root);
  }
  if (remaining !== 0) return;
  if (isDirection) {
    const slotchange = observation.slotchange;
    observation.slotchange = undefined;
    if (slotchange) {
      try { observation.root.removeEventListener('slotchange', slotchange); } catch { /* hostile root */ }
    }
  }
  const release = isDirection ? observation.directionRelease : observation.localeRelease;
  if (isDirection) observation.directionRelease = undefined;
  else observation.localeRelease = undefined;
  try { release?.(); } catch { /* hostile observer */ }
}

function releaseUnattachedBindings(bindings: readonly RootBinding[], kind: InheritedContextKind): void {
  for (const { observation } of bindings)
    releaseObservationReference(observation, kind);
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
  const ownerDocument = ownerDocumentOf(subscription.host);
  if (!ownerDocument || subscription.ownerLifecycle?.document === ownerDocument) return;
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

function mutationObserverFor(
  host: InheritedContextHost,
): typeof MutationObserver | null | undefined {
  const view = ownerView(host);
  if (view === undefined || view === null) return view;
  try {
    return view.MutationObserver;
  } catch {
    return undefined;
  }
}

function acquireObservation(
  root: Node,
  kind: InheritedContextKind,
  Observer: typeof MutationObserver,
): RootObservation | null {
  const existing = rootObservations.get(root);
  const observation = existing ?? createRootObservation(root);
  if (!observation) return null;
  try {
    ensureObservationChannel(observation, kind, Observer);
  } catch (error) {
    if (!existing && observation.subscriberCount === 0 && rootObservations.get(root) === observation) {
      rootObservations.delete(root);
    }
    throw error;
  }
  observation.subscriberCount += 1;
  if (kind === 'locale') observation.localeCount += 1;
  else observation.directionCount += 1;
  return observation;
}

function acquireRootBindings(
  host: InheritedContextHost,
  kind: InheritedContextKind,
  grouped = groupedAncestors(host, kind),
): RootBinding[] | undefined {
  const Observer = mutationObserverFor(host);
  if (Observer === null) return [];
  if (!Observer) return undefined;
  const bindings: RootBinding[] = [];
  try {
    for (const [root, ancestors] of grouped) {
      const observation = acquireObservation(root, kind, Observer);
      if (observation) bindings.push({ observation, ancestors });
    }
    return bindings;
  } catch {
    releaseUnattachedBindings(bindings, kind);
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
        observation.styleSignatures.set(ancestor, readStyleSignature(ancestor));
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

const SCOPED_LYRA_DEFINITION_KEY = /* @__PURE__ */ Symbol.for('@aceshooting/lyra-ui.scoped-definition.v1');
const REGISTERED_LYRA_CTORS_KEY = /* @__PURE__ */ Symbol.for('@aceshooting/lyra-ui.registered-constructors.v1');

function isRegisteredLyraHost(element: Element): boolean {
  let ctor: unknown;
  try {
    ctor = element.constructor;
  } catch {
    return false;
  }
  if (typeof ctor !== 'function') return false;
  if (Object.hasOwn(ctor, SCOPED_LYRA_DEFINITION_KEY)) return true;
  const elementCtor = ctor as CustomElementConstructor;
  const hasIn = (scope: object | null | undefined): boolean => {
    if (!scope) return false;
    try {
      const set = (scope as Record<PropertyKey, unknown>)[REGISTERED_LYRA_CTORS_KEY] as
        | WeakSet<CustomElementConstructor>
        | undefined;
      return typeof set?.has === 'function' && set.has(elementCtor);
    } catch {
      return false;
    }
  };
  if (hasIn(globalThis)) return true;
  const view = ownerView(element);
  return view !== globalThis && hasIn(view);
}

/** Shares the document observer across one registered Lyra shadow boundary when no internal
 *  ancestor sets `lang` or `locale`. Assumes no Lyra template adds a language attribute to an
 *  internal wrapper around a Lyra child after its first render. */
function resolveDocumentLocaleTarget(
  host: InheritedContextHost,
): { root: Document; anchor: Element } | null {
  const root = getRootNodeOf(host);
  const type = safeNodeType(root);
  if (type === 9) return { root: root as Document, anchor: host };
  if (type !== 11 || !isRegisteredLyraHost(host)) return null;
  let current: Element = host;
  for (let parent = parentElementOf(current); parent; parent = parentElementOf(parent)) {
    if (attributeOf(parent, 'lang') !== null || attributeOf(parent, 'locale') !== null) {
      return null;
    }
    current = parent;
  }
  const shadowHost = domParentElement(current);
  if (!shadowHost || !isRegisteredLyraHost(shadowHost)) return null;
  const outerRoot = getRootNodeOf(shadowHost);
  if (safeNodeType(outerRoot) !== 9) return null;
  return { root: outerRoot as Document, anchor: shadowHost };
}

function acquireDocumentLocaleObservation(
  host: InheritedContextHost,
): { observation: RootObservation; anchor: Element } | null | undefined {
  const target = resolveDocumentLocaleTarget(host);
  if (!target) return null;
  const Observer = mutationObserverFor(host);
  if (Observer === null) return null;
  if (!Observer) return undefined;
  try {
    const observation = acquireObservation(target.root, 'locale', Observer);
    return observation ? { observation, anchor: target.anchor } : null;
  } catch {
    return undefined;
  }
}

function detachDocumentLocaleObservation(subscription: InheritedContextSubscription): void {
  const observation = subscription.documentLocaleObservation;
  if (!observation) return;
  subscription.documentLocaleObservation = undefined;
  subscription.documentLocaleAnchor = undefined;
  observation.documentLocaleSubscriptions.delete(subscription);
  releaseObservationReference(observation, 'locale');
}

function bind(
  subscription: InheritedContextSubscription,
  kind: InheritedContextKind
): boolean {
  ensureOwnerLifecycle(subscription);
  if (kind === 'locale') {
    const docObservation = acquireDocumentLocaleObservation(subscription.host);
    if (docObservation === undefined) return false;
    if (docObservation !== null) {
      docObservation.observation.documentLocaleSubscriptions.add(subscription);
      subscription.documentLocaleObservation = docObservation.observation;
      subscription.documentLocaleAnchor = docObservation.anchor;
      subscription.localeBindings = [];
      subscription.localeBound = true;
      return true;
    }
  }
  const bindings = acquireRootBindings(subscription.host, kind);
  if (!bindings) return false;
  attachBindings(subscription, kind, bindings);
  setCurrentBindings(subscription, kind, bindings);
  return true;
}

function sameGroupedAncestors(
  previous: readonly RootBinding[],
  grouped: Map<Node, Element[]>,
): boolean {
  if (previous.length !== grouped.size) return false;
  let index = 0;
  for (const [root, ancestors] of grouped) {
    const binding = previous[index++]!;
    if (binding.observation.root !== root || !sameNodes(binding.ancestors, ancestors)) {
      return false;
    }
  }
  return true;
}

function rebindDirection(subscription: InheritedContextSubscription): boolean {
  ensureOwnerLifecycle(subscription);
  const grouped = groupedAncestors(subscription.host, 'direction');
  const previous = subscription.directionBindings;
  if (sameGroupedAncestors(previous, grouped)) {
    // Unchanged ancestry (the common case after an unrelated slot change): keep the attached
    // maps without churning root observer references or forcing a computed-style read.
    return false;
  }
  const next = acquireRootBindings(subscription.host, 'direction', grouped);
  if (!next) return true;
  detachBindings(subscription, 'direction', previous);
  releaseUnattachedBindings(previous, 'direction');
  attachBindings(subscription, 'direction', next);
  setCurrentBindings(subscription, 'direction', next);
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

/** Compares with every value the host may still show: a render since the change can have used one
 *  memoized before it. */
function deliverContextValue<T>(baseline: ContextBaseline<T>, memoized: T | undefined, value: T): boolean {
  const { rendered, unrendered } = baseline;
  const previous = rendered ?? unrendered ?? memoized;
  if (unrendered !== undefined) baseline.unrendered = value;
  return (previous !== undefined && value !== previous) || (unrendered !== undefined && value !== unrendered);
}

function flushInheritedContextChanges(): void {
  flushQueued = false;
  const pending = [...pendingSubscriptions];
  pendingSubscriptions.clear();
  for (const subscription of pending) {
    const checkLocale = subscription.recheckLocale;
    const directDirection = subscription.recheckDirection;
    const shouldRebindDirection = subscription.rebindDirection;
    subscription.recheckLocale = false;
    subscription.recheckDirection = false;
    subscription.rebindDirection = false;
    if (!subscription.active || !isConnectedOf(subscription.host)) continue;

    const bindingsChanged = shouldRebindDirection ? rebindDirection(subscription) : false;
    const checkDirection = directDirection || bindingsChanged;
    if (!checkLocale && !checkDirection) continue;
    // The memoized values are the fallback baseline below, so read them before invalidating.
    const memoizedLocale = peekLyraLocale(subscription.host);
    const memoizedDirection = peekLyraDirection(subscription.host);
    invalidateLyraLocaleCache(subscription.host);
    let changed = false;
    if (checkLocale) {
      try {
        changed = deliverContextValue(subscription.state.locale, memoizedLocale, resolveLyraLocale(subscription.host));
      } catch {
        // A hostile owner document must not turn observer delivery into an uncaught microtask.
      }
    }
    if (checkDirection) {
      const direction = resolveLyraDirection(subscription.host);
      if (deliverContextValue(subscription.state.direction, memoizedDirection, direction)) changed = true;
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
    locale: {},
    direction: {},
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
  detachDocumentLocaleObservation(subscription);
  detachBindings(subscription, 'locale', subscription.localeBindings);
  releaseUnattachedBindings(subscription.localeBindings, 'locale');
  detachBindings(subscription, 'direction', subscription.directionBindings);
  releaseUnattachedBindings(subscription.directionBindings, 'direction');
  subscription.localeBindings = [];
  subscription.directionBindings = [];
  subscription.localeBound = false;
  subscription.directionBound = false;
  releaseOwnerLifecycle(subscription);
  if (hostSubscriptions.get(subscription.host) === subscription)
    hostSubscriptions.delete(subscription.host);
}

function recordContextRead<T>(state: InheritedContextState, baseline: ContextBaseline<T>, value: T): void {
  if (state.updateActive && (!state.activeUpdateRendered || baseline.active === undefined)) {
    baseline.active = value;
  } else {
    // This read may already see a change the observer has not delivered yet, so keep the oldest one.
    baseline.unrendered ??= value;
  }
}

/** The last locale committed to the DOM, before any reads made between renders. */
export function renderedInheritedLocale(host: Element): string | undefined {
  const state = hostStates.get(host);
  if (state?.activeUpdateRendered && state.locale.active !== undefined) return state.locale.active;
  return state?.locale.rendered;
}

/** Records that a connected host's rendered output consumed inherited locale. */
export function recordInheritedLocaleRead(
  host: Element,
  locale: string | undefined
): void {
  const subscription = hostSubscriptions.get(host);
  if (!subscription?.active || locale === undefined) return;
  activate(subscription, 'locale');
  recordContextRead(subscription.state, subscription.state.locale, locale);
}

/** Records that a connected host's rendered output consumed inherited CSS direction. */
export function recordInheritedDirectionRead(
  host: Element,
  direction: 'ltr' | 'rtl'
): void {
  const subscription = hostSubscriptions.get(host);
  if (!subscription?.active) return;
  activate(subscription, 'direction');
  recordContextRead(subscription.state, subscription.state.direction, direction);
}

function resetActiveUpdate(state: InheritedContextState, active: boolean): void {
  state.updateActive = active;
  state.activeUpdateRendered = false;
  state.locale.active = undefined;
  state.direction.active = undefined;
}

/** Begins one Lit update epoch so observer delivery can recognize context already rendered. */
export function beginInheritedContextUpdate(host: Element): void {
  const state = hostStates.get(host);
  if (!state || state.updateActive) return;
  resetActiveUpdate(state, true);
}

/** Records that the active update reached Lit's DOM commit rather than being skipped. */
export function markInheritedContextUpdateRendered(host: Element): void {
  const state = hostStates.get(host);
  if (state?.updateActive) state.activeUpdateRendered = true;
}

function commitContextRead<T>(baseline: ContextBaseline<T>): void {
  if (baseline.active === undefined) return;
  baseline.rendered = baseline.active;
  baseline.unrendered = undefined;
}

/** Commits or discards reads staged during one Lit update epoch. */
export function finishInheritedContextUpdate(host: Element): void {
  const state = hostStates.get(host);
  if (!state?.updateActive) return;
  if (state.activeUpdateRendered) {
    commitContextRead(state.locale);
    commitContextRead(state.direction);
  }
  resetActiveUpdate(state, false);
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
  subscription.documentLocaleObservation?.localeRelease?.flush();
  for (let i = 0; i < subscription.localeBindings.length; i += 1) {
    subscription.localeBindings[i]!.observation.localeRelease?.flush();
  }
  for (let i = 0; i < subscription.directionBindings.length; i += 1) {
    subscription.directionBindings[i]!.observation.directionRelease?.flush();
  }
  return (
    (subscription.localeBound && !subscription.recheckLocale ? 1 : 0) |
    (subscription.directionBound && !subscription.recheckDirection && !subscription.rebindDirection ? 2 : 0)
  );
}

/** Baseline context reads captured by `LyraElement` while this module was loading lazily. */
export interface DeferredInheritedBaseline {
  locale?: string;
  direction?: 'ltr' | 'rtl';
  hostDirChanged?: boolean;
}

/**
 * Enrolls a host that requested inherited-context observation before this module resolved,
 * seeds its rendered baseline, and schedules an update if live DOM mutated during chunk load.
 */
export function enrollDeferredInheritedHost(
  host: InheritedContextHost & { readonly hasUpdated?: boolean; readonly locale?: string },
  baseline: DeferredInheritedBaseline | undefined,
  inPerformUpdate: boolean,
  currentUpdateRendered: boolean,
  invalidateCache: boolean,
): () => void {
  const stop = observeInheritedContext(host);
  const hasReads = baseline !== undefined && (baseline.locale !== undefined || baseline.direction !== undefined);
  if (hasReads) {
    beginInheritedContextUpdate(host);
    if (baseline.locale !== undefined) recordInheritedLocaleRead(host, baseline.locale);
    if (baseline.direction !== undefined) recordInheritedDirectionRead(host, baseline.direction);
    if (host.hasUpdated) markInheritedContextUpdateRendered(host);
    finishInheritedContextUpdate(host);
  }
  if (inPerformUpdate) {
    beginInheritedContextUpdate(host);
    if (currentUpdateRendered) markInheritedContextUpdateRendered(host);
  }
  if (hasReads || baseline?.hostDirChanged) {
    if (invalidateCache) invalidateLyraLocaleCache(host);
    let changed = false;
    if (baseline!.locale !== undefined) {
      try {
        if (resolveLyraLocaleWithHostOverride(host, host.locale ?? '') !== baseline!.locale) changed = true;
      } catch { /* hostile owner */ }
    }
    if (baseline!.direction !== undefined && resolveLyraDirection(host) !== baseline!.direction) {
      changed = true;
    }
    if (changed) requestContextUpdate(host);
  }
  return stop;
}
