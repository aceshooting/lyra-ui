import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { flattenedThemeParent, THEME_ATTRIBUTES } from './theme-observation.js';
import { assignedSlotOf, sameNodes, visitAncestorChain } from './composed-tree.js';
import { isShadowRootNode, nodeContainsSlot, someListedNode } from './dom-guards.js';
import { getRootNodeOf, localNameOf, nodeTypeOf, parentElementOf, querySelectorOf, shadowRootOf } from './safe-dom-read.js';
import { addAncestorSubscriber, removeAncestorSubscriber, subscribeInheritedAttributes } from './inherited-attribute-hub.js';

export type LyraThemeRoot = Document | ShadowRoot | Element;

type BrowserRealm = Window & typeof globalThis;
type ThemeSubscriber = (mutationSubject?: unknown) => void;
type ObservedRoot = Document | ShadowRoot;
type MatchMedia = (query: string) => MediaQueryList;

interface RealmPatch {
  target: object;
  key: PropertyKey;
  original: PropertyDescriptor;
  installedValue?: unknown;
  installedSetter?: ((this: unknown, value: unknown) => void) | undefined;
}

interface SharedThemeHub {
  schemaVersion: 1;
  subscribers: Set<ThemeSubscriber>;
  patches: RealmPatch[];
  installed: boolean;
  realm: BrowserRealm;
}

const THEME_HUB_KEY = Symbol.for('@aceshooting/lyra-ui.theme-invalidation.v1');
const fallbackHubs = new WeakMap<object, SharedThemeHub>();
const ELEMENT_NODE = 1;
const DOCUMENT_NODE = 9;
const BASE_MEDIA_QUERIES = [
  '(prefers-color-scheme: dark)',
  '(prefers-contrast: more)',
  '(forced-colors: active)',
];
const STYLE_CARRIER_ATTRIBUTES = ['media', 'href', 'rel', 'disabled'];
// `lang` drives `[data-lr-typography="automatic"]:is(:lang(...))` typography redraws on watched
// canvases without adding `lang` to `THEME_ATTRIBUTES` (which would churn unrelated theme hosts).
const OBSERVED_ATTRIBUTES = [...THEME_ATTRIBUTES, 'lang', ...STYLE_CARRIER_ATTRIBUTES];

function realmFor(root?: LyraThemeRoot): BrowserRealm | undefined {
  const fallbackDocument = typeof document === 'undefined' ? undefined : document;
  const ownerDocument = root
    ? root.nodeType === DOCUMENT_NODE
      ? (root as Document)
      : root.ownerDocument
    : fallbackDocument;
  return ownerDocument?.defaultView as BrowserRealm | undefined;
}

function createHub(realm: BrowserRealm): SharedThemeHub {
  return {
    schemaVersion: 1,
    subscribers: new Set(),
    patches: [],
    installed: false,
    realm,
  };
}

/** Structural, realm-neutral: another frame's copy may have created the hub with its own `Set`. */
function isSetLike(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<Set<unknown>>;
  return typeof candidate.add === 'function' && typeof candidate.delete === 'function' &&
    typeof candidate.has === 'function';
}

function hubFor(realm: BrowserRealm): SharedThemeHub {
  const scope = realm as unknown as Record<PropertyKey, unknown>;
  const existing = scope[THEME_HUB_KEY];
  if (
    existing &&
    typeof existing === 'object' &&
    (existing as Partial<SharedThemeHub>).schemaVersion === 1 &&
    isSetLike((existing as Partial<SharedThemeHub>).subscribers) &&
    Array.isArray((existing as Partial<SharedThemeHub>).patches) &&
    (existing as Partial<SharedThemeHub>).realm === realm
  ) {
    return existing as SharedThemeHub;
  }
  const hub = createHub(realm);
  try {
    Object.defineProperty(scope, THEME_HUB_KEY, {
      configurable: false,
      enumerable: false,
      writable: false,
      value: hub,
    });
    return hub;
  } catch {
    const fallback = fallbackHubs.get(realm);
    if (fallback) return fallback;
    fallbackHubs.set(realm, hub);
    return hub;
  }
}

function notifyHub(hub: SharedThemeHub, mutationSubject?: unknown): void {
  for (const subscriber of [...hub.subscribers]) subscriber(mutationSubject);
}

function findPropertyOwner(start: object | null, key: PropertyKey): object | undefined {
  let current = start;
  while (current) {
    if (Object.prototype.hasOwnProperty.call(current, key)) return current;
    current = Object.getPrototypeOf(current) as object | null;
  }
  return undefined;
}

function patchMethod(hub: SharedThemeHub, target: object, key: PropertyKey, asyncResult = false, ruleDeclaration = false): void {
  const original = Object.getOwnPropertyDescriptor(target, key);
  if (!original || typeof original.value !== 'function') return;
  const originalMethod = original.value as (...args: unknown[]) => unknown;
  const installedValue = function (this: unknown, ...args: unknown[]): unknown {
    const mutationSubject = this;
    const result = Reflect.apply(originalMethod, this, args);
    if (ruleDeclaration && hub.realm.CSSStyleDeclaration && !(this as CSSStyleDeclaration).parentRule) return result;
    if (asyncResult && result && typeof (result as PromiseLike<unknown>).then === 'function') {
      void Promise.resolve(result).then(
        () => notifyHub(hub, mutationSubject),
        () => undefined,
      );
    } else {
      notifyHub(hub, mutationSubject);
    }
    return result;
  };
  try {
    Object.defineProperty(target, key, { ...original, value: installedValue });
    hub.patches.push({ target, key, original, installedValue });
  } catch {
    // A locked-down realm may make platform prototypes non-writable. DOM/style-node observation
    // and explicit invalidateLyraTheme() remain available in that environment.
  }
}

function patchAdoptedStyleSheets(hub: SharedThemeHub, prototype: object | undefined): void {
  if (!prototype) return;
  const target = findPropertyOwner(prototype, 'adoptedStyleSheets');
  if (!target) return;
  const original = Object.getOwnPropertyDescriptor(target, 'adoptedStyleSheets');
  if (!original?.set) return;
  const originalSetter = original.set;
  const installedSetter = function (this: unknown, value: unknown): void {
    Reflect.apply(originalSetter, this, [value]);
    notifyHub(hub, this);
  };
  try {
    Object.defineProperty(target, 'adoptedStyleSheets', { ...original, set: installedSetter });
    hub.patches.push({
      target,
      key: 'adoptedStyleSheets',
      original,
      installedSetter,
    });
  } catch {
    // See patchMethod(): the explicit API remains the fallback for sealed platform prototypes.
  }
}

function patchSetter(hub: SharedThemeHub, prototype: object | undefined, key: PropertyKey, ruleDeclaration = false): void {
  const target = prototype && findPropertyOwner(prototype, key);
  const original = target && Object.getOwnPropertyDescriptor(target, key);
  if (!target || !original?.set) return;
  const originalSetter = original.set;
  const installedSetter = function (this: unknown, value: unknown): void {
    Reflect.apply(originalSetter, this, [value]);
    if (!ruleDeclaration || !hub.realm.CSSStyleDeclaration || (this as CSSStyleDeclaration).parentRule) notifyHub(hub, this);
  };
  try {
    Object.defineProperty(target, key, { ...original, set: installedSetter });
    hub.patches.push({ target, key, original, installedSetter });
  } catch {
    // See patchMethod(): the explicit API remains the fallback for sealed platform prototypes.
  }
}

function installRealmInstrumentation(hub: SharedThemeHub): void {
  if (hub.installed) return;
  hub.installed = true;
  const sheetPrototype = hub.realm.CSSStyleSheet?.prototype;
  if (sheetPrototype) {
    for (const method of ['insertRule', 'deleteRule', 'replaceSync', 'addRule', 'removeRule']) {
      patchMethod(hub, sheetPrototype, method);
    }
    patchMethod(hub, sheetPrototype, 'replace', true);
    patchSetter(hub, sheetPrototype, 'disabled');
  }
  const groupingPrototype = (
    hub.realm as unknown as { CSSGroupingRule?: { prototype: object } }
  ).CSSGroupingRule?.prototype;
  if (groupingPrototype) {
    patchMethod(hub, groupingPrototype, 'insertRule');
    patchMethod(hub, groupingPrototype, 'deleteRule');
  }
  const declarationPrototype = hub.realm.CSSStyleDeclaration?.prototype;
  if (declarationPrototype) {
    patchMethod(hub, declarationPrototype, 'setProperty', false, true);
    patchMethod(hub, declarationPrototype, 'removeProperty', false, true);
    patchSetter(hub, declarationPrototype, 'cssText', true);
  }
  const mediaListPrototype = hub.realm.MediaList?.prototype;
  if (mediaListPrototype) {
    patchMethod(hub, mediaListPrototype, 'appendMedium');
    patchMethod(hub, mediaListPrototype, 'deleteMedium');
    patchSetter(hub, mediaListPrototype, 'mediaText');
  }
  patchAdoptedStyleSheets(hub, hub.realm.Document?.prototype);
  patchAdoptedStyleSheets(hub, hub.realm.ShadowRoot?.prototype);
}

function uninstallRealmInstrumentation(hub: SharedThemeHub): void {
  if (!hub.installed) return;
  for (const patch of hub.patches.reverse()) {
    const current = Object.getOwnPropertyDescriptor(patch.target, patch.key);
    const stillOurs = patch.installedValue
      ? current?.value === patch.installedValue
      : current?.set === patch.installedSetter;
    if (!stillOurs) continue;
    try {
      Object.defineProperty(patch.target, patch.key, patch.original);
    } catch {
      // If another runtime locked a descriptor after installation, leaving the shared wrapper in
      // place is safe: it only reads the now-empty subscriber set and retains no document/sheet.
    }
  }
  hub.patches = [];
  hub.installed = false;
}

function subscribeRealm(realm: BrowserRealm, subscriber: ThemeSubscriber): () => void {
  const hub = hubFor(realm);
  if (hub.subscribers.size === 0) installRealmInstrumentation(hub);
  hub.subscribers.add(subscriber);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    hub.subscribers.delete(subscriber);
    if (hub.subscribers.size === 0) uninstallRealmInstrumentation(hub);
  };
}

/**
 * Explicitly invalidates computed Lyra theme values in a document realm. This is useful after a
 * host application's theme system mutates styling through a mechanism the platform cannot
 * observe. It is a no-op during server rendering.
 */
export function invalidateLyraTheme(root?: LyraThemeRoot): void {
  const realm = realmFor(root);
  if (!realm) return;
  notifyHub(hubFor(realm));
}

function isStyleCarrier(node: Node): node is HTMLStyleElement | HTMLLinkElement {
  if (nodeTypeOf(node) !== ELEMENT_NODE) return false;
  const name = localNameOf(node);
  return name === 'style' || name === 'link';
}

function containsStyleCarrier(node: Node): boolean {
  if (isStyleCarrier(node)) return true;
  // A childless element (most added and removed nodes) cannot contain one: skip the query.
  return nodeTypeOf(node) === ELEMENT_NODE && (node as Element).firstElementChild !== null &&
    Boolean(querySelectorOf(node, 'style, link'));
}

/**
 * The host's flattened ancestry (the host first) and every root whose styles or theme attributes
 * can reach it: the document, the host's own shadow root (its `:host` rules and adopted sheets),
 * and each shadow root that contains an element of that ancestry.
 */
function flattenedPath(host: Element): [Set<Element>, Set<ObservedRoot>] {
  const chain = new Set<Element>();
  const roots = new Set<ObservedRoot>([host.ownerDocument]);
  if (host.shadowRoot) roots.add(host.shadowRoot);
  visitAncestorChain(host, flattenedThemeParent, chain, current => {
    const root = getRootNodeOf(current);
    if (isShadowRootNode(root)) roots.add(root);
    // An unassigned light child gains a slot when its parent next renders one; observing that
    // parent's open root lets the slotchange re-resolve the path.
    if (!assignedSlotOf(current)) {
      const parent = parentElementOf(current);
      const prospective = parent && shadowRootOf(parent);
      if (prospective) roots.add(prospective);
    }
  });
  return [chain, roots];
}

const MULTI_DEEP_ADDED = Symbol('multi-deep-added');

function rootContainsStyleCarrier(target: Node): boolean {
  if (nodeTypeOf(target) === ELEMENT_NODE) {
    return (target as Element).firstElementChild !== null && Boolean(querySelectorOf(target, 'style, link'));
  }
  return Boolean((target as Document | ShadowRoot).querySelector('style, link'));
}

function sheetsForRoot(root: ObservedRoot, observation?: RootObservation): CSSStyleSheet[] {
  const sheets = new Set<CSSStyleSheet>();
  if (root.nodeType === DOCUMENT_NODE) {
    for (const sheet of Array.from((root as Document).styleSheets)) sheets.add(sheet as CSSStyleSheet);
  } else {
    const carriers = (root as ShadowRoot).querySelectorAll('style, link');
    if (observation) {
      if (carriers.length > 0) observation.hasStyleCarrierNode = true;
      else if (observation.hasStyleCarrierNode === undefined) observation.hasStyleCarrierNode = false;
    }
    for (const node of Array.from(carriers)) {
      const sheet = (node as HTMLStyleElement | HTMLLinkElement).sheet;
      if (sheet) sheets.add(sheet as CSSStyleSheet);
    }
  }
  for (const sheet of root.adoptedStyleSheets ?? []) sheets.add(sheet);
  return [...sheets];
}

const MAX_IMPORT_DEPTH = 64;

function collectMediaQueries(
  rules: CSSRuleList,
  output: Set<string>,
  visited: Set<CSSStyleSheet> = new Set(),
  depth = 0,
): void {
  for (const rule of Array.from(rules)) {
    if ('media' in rule) {
      const mediaText = (rule as CSSMediaRule | CSSImportRule).media?.mediaText?.trim();
      if (mediaText) output.add(mediaText);
    }
    if ('cssRules' in rule) {
      try {
        collectMediaQueries((rule as CSSGroupingRule).cssRules, output, visited, depth);
      } catch {
        // Cross-origin imports expose the parent rule but not their nested rule list.
      }
    }
    if ('styleSheet' in rule && depth < MAX_IMPORT_DEPTH) {
      try {
        const imported = (rule as CSSImportRule).styleSheet;
        if (imported && !visited.has(imported)) {
          visited.add(imported);
          const mediaText = imported.media?.mediaText?.trim();
          if (mediaText) output.add(mediaText);
          collectMediaQueries(imported.cssRules, output, visited, depth + 1);
        }
      } catch {
        // Cross-origin imports expose the parent rule but not their imported stylesheet's rule list.
      }
    }
  }
}

function rulesContainMediaList(
  rules: CSSRuleList,
  target: MediaList,
  visited: Set<CSSStyleSheet> = new Set(),
  depth = 0,
): boolean {
  for (const rule of Array.from(rules)) {
    if ('media' in rule && (rule as CSSMediaRule | CSSImportRule).media === target) return true;
    if ('cssRules' in rule) {
      try {
        if (rulesContainMediaList((rule as CSSGroupingRule).cssRules, target, visited, depth)) return true;
      } catch {
        // Opaque nested rules cannot expose an identity to match. Explicit invalidation remains
        // the fallback for cross-origin CSSOM changes the browser does not surface.
      }
    }
    if ('styleSheet' in rule && depth < MAX_IMPORT_DEPTH) {
      try {
        const imported = (rule as CSSImportRule).styleSheet;
        if (imported && !visited.has(imported)) {
          visited.add(imported);
          if (imported.media === target) return true;
          if (rulesContainMediaList(imported.cssRules, target, visited, depth + 1)) return true;
        }
      } catch {
        // Opaque imported stylesheets cannot expose an identity to match. Explicit invalidation
        // remains the fallback for cross-origin CSSOM changes the browser does not surface.
      }
    }
  }
  return false;
}

/** One connected watcher: its flattened ancestry, observed roots and media-query subscriptions. */
interface ThemeBinding {
  readonly registry: ThemeRegistry;
  readonly host: Element;
  readonly onChange: () => void;
  readonly additionalMediaQueries: readonly string[];
  chain: Element[];
  /** The last ancestry the host rendered under: an unslotted child of a shadow host renders nothing. */
  rendered?: Element[];
  /** The host read its styles while it rendered nothing, so its first rendering re-reads the theme. */
  readUnrendered?: boolean;
  roots: ObservedRoot[];
  readonly media: Map<string, MediaSubscription>;
  queued: boolean;
  mediaQueriesDirty: boolean;
  active: boolean;
}

/** One MutationObserver, load and slotchange listener per root, shared by its watchers. */
interface RootObservation {
  readonly root: ObservedRoot;
  readonly bindings: Set<ThemeBinding>;
  releaseObserver?: () => void;
  /** Whether a watcher's ancestry runs through this root. A host's own shadow root holds none of
   *  its ancestry, so otherwise only stylesheet carriers' attributes can matter there. */
  ancestry?: boolean;
  /** Whether this shadow root currently holds a `<style>` or `<link>` element (`undefined` for
   *  documents or before the first sheet scan). */
  hasStyleCarrierNode?: boolean;
  /** Media queries this root's stylesheets declare; cleared whenever those stylesheets change. */
  mediaQueries?: ReadonlySet<string>;
  rebindQueued: boolean;
  readonly onLoad: (event: Event) => void;
  readonly onSlotChange: () => void;
}

/** One MediaQueryList and change listener per query text, shared by the watchers that need it. */
interface MediaSubscription {
  readonly text: string;
  readonly query: MediaQueryList;
  readonly bindings: Set<ThemeBinding>;
  readonly owner: Map<string, MediaSubscription>;
  readonly onChange: () => void;
}

/**
 * Per-realm observation state. Every platform signal is classified once here and delivered only
 * to the watchers it can reach, so the cost of a page mutation does not grow with the number of
 * theme-aware components.
 */
interface ThemeRegistry {
  readonly realm: BrowserRealm;
  readonly bindings: Set<ThemeBinding>;
  readonly roots: Map<ObservedRoot, RootObservation>;
  /** Flattened-tree ancestor (each host included) -> the watchers whose host it styles. */
  readonly ancestors: WeakMap<Element, Set<ThemeBinding>>;
  /** Keyed by the realm's `matchMedia` so a replaced implementation is never served stale lists. */
  readonly media: WeakMap<MatchMedia, Map<string, MediaSubscription>>;
  unsubscribeHub?: () => void;
}

const registries = new WeakMap<BrowserRealm, ThemeRegistry>();

function registryFor(realm: BrowserRealm): ThemeRegistry {
  let registry = registries.get(realm);
  if (!registry) {
    registry = {
      realm,
      bindings: new Set(),
      roots: new Map(),
      ancestors: new WeakMap(),
      media: new WeakMap(),
    };
    registries.set(realm, registry);
  }
  return registry;
}

function queueChange(binding: ThemeBinding, refreshMedia: boolean): void {
  binding.mediaQueriesDirty ||= refreshMedia;
  if (binding.queued) return;
  binding.queued = true;
  queueMicrotask(() => {
    if (!binding.active) return;
    binding.queued = false;
    if (binding.mediaQueriesDirty) {
      binding.mediaQueriesDirty = false;
      refreshMediaQueries(binding);
    }
    if (binding.host.isConnected) binding.onChange();
  });
}

function invalidateRootStyles(observation: RootObservation): void {
  observation.mediaQueries = undefined;
  for (const binding of observation.bindings) queueChange(binding, true);
}

function invalidateAllRoots(registry: ThemeRegistry): void {
  for (const observation of registry.roots.values()) observation.mediaQueries = undefined;
  for (const binding of registry.bindings) queueChange(binding, true);
}

function onRootMutations(
  registry: ThemeRegistry,
  observation: RootObservation,
  records: MutationRecord[],
): void {
  let stylesheet = false;
  let slotRemoved = false;
  let targets: Node[] | undefined;
  let pendingAdded: Map<Node, Element | typeof MULTI_DEEP_ADDED> | undefined;
  const mayHaveCarrier = observation.hasStyleCarrierNode !== false;
  let sawAdded = false;
  for (const record of records) {
    if (record.type === 'attributes') {
      if (isStyleCarrier(record.target)) stylesheet = true;
      else (targets ??= []).push(record.target);
    } else if (record.type === 'characterData') {
      // Only a <style> element's own text children are stylesheet text.
      stylesheet ||= record.target.parentElement?.localName === 'style';
    } else {
      const hadEarlierAddition = sawAdded;
      const added = record.addedNodes;
      if (added.length > 0) sawAdded = true;
      if (!stylesheet) {
        if (isStyleCarrier(record.target)) {
          stylesheet = true;
        } else {
          for (let index = 0; index < added.length; index += 1) {
            const node = added[index]!;
            if (isStyleCarrier(node)) {
              stylesheet = true;
              break;
            }
            if (nodeTypeOf(node) === ELEMENT_NODE && (node as Element).firstElementChild !== null) {
              if (mayHaveCarrier || getRootNodeOf(node) !== observation.root) {
                if (querySelectorOf(node, 'style, link')) {
                  stylesheet = true;
                  break;
                }
              } else {
                const map = (pendingAdded ??= new Map());
                map.set(record.target, map.has(record.target) ? MULTI_DEEP_ADDED : (node as Element));
              }
            }
          }
          if (!stylesheet && (mayHaveCarrier || hadEarlierAddition)) {
            stylesheet = someListedNode(record.removedNodes, containsStyleCarrier);
          }
        }
      }
      // A removed slot reassigns its nodes, but its own slotchange fires outside this root.
      // Only a root traversed by a watched host's ancestry can carry a slot that styles it.
      if (observation.ancestry && !slotRemoved) {
        slotRemoved = someListedNode(record.removedNodes, nodeContainsSlot);
      }
    }
  }
  if (!stylesheet && pendingAdded) {
    for (const [target, candidate] of pendingAdded) {
      if (candidate === MULTI_DEEP_ADDED ? rootContainsStyleCarrier(target) : Boolean(querySelectorOf(candidate, 'style, link'))) {
        stylesheet = true;
        break;
      }
    }
  }
  if (slotRemoved) queueRootRebind(registry, observation);
  if (stylesheet) {
    invalidateRootStyles(observation);
    if (observation.root.nodeType !== DOCUMENT_NODE) {
      observation.hasStyleCarrierNode = rootContainsStyleCarrier(observation.root);
    }
  }
  for (const target of targets ?? []) {
    const bindings = registry.ancestors.get(target as Element);
    if (bindings) for (const binding of bindings) queueChange(binding, false);
  }
}

function observeRoot(registry: ThemeRegistry, root: ObservedRoot, binding: ThemeBinding): void {
  let observation = registry.roots.get(root);
  if (!observation) {
    const created: RootObservation = {
      root,
      bindings: new Set(),
      rebindQueued: false,
      onLoad: (event) => {
        const target = event.target as Node | null;
        if (target && 'nodeType' in target && isStyleCarrier(target) && target.localName === 'link') {
          invalidateRootStyles(created);
        }
      },
      onSlotChange: () => queueRootRebind(registry, created),
    };
    observation = created;
    registry.roots.set(root, created);
    root.addEventListener('load', created.onLoad, true);
    root.addEventListener('slotchange', created.onSlotChange, true);
  }
  observation.bindings.add(binding);
  syncRootObserver(registry, observation);
}

function hasAncestryInRoot(observation: RootObservation): boolean {
  const { root } = observation;
  if (root.nodeType === DOCUMENT_NODE) return true;
  for (const { chain } of observation.bindings) {
    for (const element of chain) {
      if (getRootNodeOf(element) === root) return true;
    }
  }
  return false;
}

function syncRootObserver(registry: ThemeRegistry, observation: RootObservation): void {
  const { root } = observation;
  const ancestry = hasAncestryInRoot(observation);
  if (observation.releaseObserver && observation.ancestry === ancestry) return;
  if (observation.releaseObserver) {
    // Reconfiguring the shared observer drops any queued records on this root.
    observation.hasStyleCarrierNode = undefined;
    observation.releaseObserver();
  }
  observation.ancestry = ancestry;
  const Observer = registry.realm.MutationObserver;
  observation.releaseObserver = Observer && subscribeInheritedAttributes(root, Observer, {
    attributes: ancestry ? OBSERVED_ATTRIBUTES : STYLE_CARRIER_ATTRIBUTES,
    childList: true,
    characterData: true,
    changed: (records) => onRootMutations(registry, observation, records),
  });
}

function releaseRoot(registry: ThemeRegistry, root: ObservedRoot, binding: ThemeBinding): void {
  const observation = registry.roots.get(root)!;
  observation.bindings.delete(binding);
  if (observation.bindings.size > 0) return syncRootObserver(registry, observation);
  observation.releaseObserver?.();
  root.removeEventListener('load', observation.onLoad, true);
  root.removeEventListener('slotchange', observation.onSlotChange, true);
  registry.roots.delete(root);
}

/** False for a light child its shadow host slots nowhere. */
function isDistributed(element: Element): boolean {
  if (assignedSlotOf(element)) return true;
  const parent = parentElementOf(element);
  return !parent || !shadowRootOf(parent);
}

/** Records that the host just read its styles, which are all empty while it renders nothing. */
function noteStyleRead(binding: ThemeBinding): void {
  if (binding.chain === binding.rendered) return;
  // The recorded chain trails a slot that appeared in this task, so look at the live one.
  let element: Element | null = binding.host;
  while (element && isDistributed(element)) element = flattenedThemeParent(element);
  if (element) binding.readUnrendered = true;
}

/** Re-resolves a watcher's ancestry and roots; returns whether either changed. */
function rebind(binding: ThemeBinding): boolean {
  const { registry } = binding;
  const [nextChain, nextRoots] = flattenedPath(binding.host);
  const chain = [...nextChain];
  const roots = [...nextRoots];
  if (sameNodes(chain, binding.chain) && sameNodes(roots, binding.roots)) return false;
  for (const element of binding.chain) {
    if (!nextChain.has(element)) removeAncestorSubscriber(registry.ancestors, element, binding);
  }
  for (const element of chain) addAncestorSubscriber(registry.ancestors, element, binding);
  for (const root of binding.roots) if (!nextRoots.has(root)) releaseRoot(registry, root, binding);
  binding.chain = chain;
  binding.roots = roots;
  for (const root of roots) observeRoot(registry, root, binding);
  if (chain.every(isDistributed)) binding.rendered = chain;
  return true;
}

/**
 * Slot (re)assignment changes what a host inherits without reconnecting it, so watchers whose
 * path crosses a root re-resolve after its slotchange or slot removal. They re-read the theme only
 * when the host now renders under a different ancestry than before, or renders after it read its
 * styles without rendering.
 */
function queueRootRebind(registry: ThemeRegistry, observation: RootObservation): void {
  if (observation.rebindQueued) return;
  observation.rebindQueued = true;
  queueMicrotask(() => {
    observation.rebindQueued = false;
    if (registry.roots.get(observation.root) !== observation) return;
    for (const binding of [...observation.bindings]) {
      const { rendered } = binding;
      if (!binding.active || !rebind(binding)) continue;
      refreshMediaQueries(binding);
      if (binding.rendered !== binding.chain) continue;
      if (binding.readUnrendered || (rendered && !sameNodes(rendered, binding.rendered))) queueChange(binding, false);
      binding.readUnrendered = false;
    }
  });
}

/** A top-level sheet's live media list, or its owner element's attribute when that is unreadable. */
function sheetMediaText(sheet: CSSStyleSheet): string | undefined {
  try {
    const text: string | undefined = sheet.media?.mediaText;
    if (text !== undefined) return text.trim();
  } catch {
    // Fall through to the attribute.
  }
  const owner = sheet.ownerNode;
  return owner?.nodeType === ELEMENT_NODE ? (owner as Element).getAttribute('media')?.trim() : undefined;
}

function rootMediaQueries(observation: RootObservation): ReadonlySet<string> {
  if (observation.mediaQueries) return observation.mediaQueries;
  const queries = new Set<string>();
  const visited = new Set<CSSStyleSheet>();
  for (const sheet of sheetsForRoot(observation.root, observation)) {
    const media = sheetMediaText(sheet);
    if (media) queries.add(media);
    if (visited.has(sheet)) continue;
    visited.add(sheet);
    try {
      collectMediaQueries(sheet.cssRules, queries, visited);
    } catch {
      // A cross-origin sheet can affect tokens but cannot expose its rule list. Its own
      // media list and its owner element's load event remain observable.
    }
  }
  observation.mediaQueries = queries;
  return queries;
}

function subscribeMedia(registry: ThemeRegistry, matchMedia: MatchMedia, text: string): MediaSubscription {
  let byText = registry.media.get(matchMedia);
  if (!byText) registry.media.set(matchMedia, (byText = new Map()));
  let subscription = byText.get(text);
  if (!subscription) {
    const bindings = new Set<ThemeBinding>();
    const onChange = (): void => {
      for (const binding of bindings) queueChange(binding, false);
    };
    const query = matchMedia.call(registry.realm, text);
    query.addEventListener('change', onChange);
    subscription = { text, query, bindings, owner: byText, onChange };
    byText.set(text, subscription);
  }
  return subscription;
}

function releaseMedia(subscription: MediaSubscription, binding: ThemeBinding): void {
  subscription.bindings.delete(binding);
  if (subscription.bindings.size > 0) return;
  subscription.query.removeEventListener('change', subscription.onChange);
  subscription.owner.delete(subscription.text);
}

function refreshMediaQueries(binding: ThemeBinding): void {
  const { registry } = binding;
  const matchMedia = registry.realm.matchMedia as MatchMedia | undefined;
  if (!matchMedia) return;
  const queries = new Set<string>([...BASE_MEDIA_QUERIES, ...binding.additionalMediaQueries]);
  for (const root of binding.roots) {
    const observation = registry.roots.get(root);
    if (observation) for (const text of rootMediaQueries(observation)) queries.add(text);
  }
  for (const [text, subscription] of binding.media) {
    if (queries.has(text)) continue;
    releaseMedia(subscription, binding);
    binding.media.delete(text);
  }
  for (const text of queries) {
    if (binding.media.has(text)) continue;
    const subscription = subscribeMedia(registry, matchMedia, text);
    subscription.bindings.add(binding);
    binding.media.set(text, subscription);
  }
}

function sheetChanged(registry: ThemeRegistry, changed: CSSStyleSheet | null | undefined): void {
  let sheet = changed;
  // An @import-ed sheet styles the roots of the top-level sheet that imports it.
  for (let depth = 0; sheet?.ownerRule?.parentStyleSheet && depth < 64; depth += 1) {
    sheet = sheet.ownerRule.parentStyleSheet;
  }
  if (!sheet) return;
  const owner = sheet.ownerNode;
  if (owner) {
    const observation = registry.roots.get(owner.getRootNode() as ObservedRoot);
    if (observation) invalidateRootStyles(observation);
    return;
  }
  for (const observation of registry.roots.values()) {
    if (observation.root.adoptedStyleSheets?.includes(sheet)) invalidateRootStyles(observation);
  }
}

function mediaListChanged(registry: ThemeRegistry, list: MediaList): void {
  for (const observation of registry.roots.values()) {
    const visited = new Set<CSSStyleSheet>();
    for (const sheet of sheetsForRoot(observation.root)) {
      let found = false;
      try {
        found = sheet.media === list;
        if (!found && !visited.has(sheet)) {
          visited.add(sheet);
          found = rulesContainMediaList(sheet.cssRules, list, visited);
        }
      } catch {
        // A relevant cross-origin sheet is intentionally treated as opaque. Its DOM load/media
        // signals and invalidateLyraTheme() remain the conservative invalidation paths.
      }
      if (found) {
        invalidateRootStyles(observation);
        break;
      }
    }
  }
}

function onStylesheetMutation(registry: ThemeRegistry, subject?: unknown): void {
  if (subject === undefined) {
    invalidateAllRoots(registry);
    return;
  }
  const { realm } = registry;
  if (realm.CSSStyleDeclaration && subject instanceof realm.CSSStyleDeclaration) {
    // An inline declaration rewrites its element's `style` attribute, which the root observers
    // deliver to exactly the watchers that element styles; a rule declaration names its sheet.
    if (subject.parentRule) sheetChanged(registry, subject.parentRule.parentStyleSheet);
    return;
  }
  if (
    (realm.Document && subject instanceof realm.Document) ||
    (realm.ShadowRoot && subject instanceof realm.ShadowRoot)
  ) {
    const observation = registry.roots.get(subject as ObservedRoot);
    if (observation) invalidateRootStyles(observation);
    return;
  }
  if (realm.CSSStyleSheet && subject instanceof realm.CSSStyleSheet) {
    sheetChanged(registry, subject);
    return;
  }
  const CSSRuleCtor = (realm as unknown as { CSSRule?: typeof CSSRule }).CSSRule;
  if (CSSRuleCtor && subject instanceof CSSRuleCtor) {
    sheetChanged(registry, subject.parentStyleSheet);
    return;
  }
  if (realm.MediaList && subject instanceof realm.MediaList) {
    mediaListChanged(registry, subject);
    return;
  }
  // Unknown platform objects are rare and cannot be scoped safely. Preserve the conservative
  // behavior for those opaque cases; known declarations, sheets and roots above are filtered.
  invalidateAllRoots(registry);
}

function bindWatcher(
  host: Element,
  onChange: () => void,
  additionalMediaQueries: readonly string[],
): ThemeBinding | undefined {
  const realm = host.ownerDocument.defaultView as BrowserRealm | null;
  if (!realm) return undefined;
  const registry = registryFor(realm);
  const binding: ThemeBinding = {
    registry,
    host,
    onChange,
    additionalMediaQueries,
    chain: [],
    roots: [],
    media: new Map(),
    queued: false,
    mediaQueriesDirty: false,
    active: true,
  };
  if (registry.bindings.size === 0) {
    registry.unsubscribeHub = subscribeRealm(registry.realm, (subject) => onStylesheetMutation(registry, subject));
  }
  registry.bindings.add(binding);
  rebind(binding);
  refreshMediaQueries(binding);
  return binding;
}

function releaseWatcher(binding: ThemeBinding): void {
  if (!binding.active) return;
  const { registry } = binding;
  binding.active = false;
  for (const element of binding.chain) removeAncestorSubscriber(registry.ancestors, element, binding);
  for (const root of binding.roots) releaseRoot(registry, root, binding);
  for (const subscription of binding.media.values()) releaseMedia(subscription, binding);
  binding.media.clear();
  binding.chain = [];
  binding.roots = [];
  registry.bindings.delete(binding);
  if (registry.bindings.size === 0) {
    registry.unsubscribeHub?.();
    registry.unsubscribeHub = undefined;
  }
}

/**
 * The {@link ThemeWatcher} subscription without a controller host: watches `host` until the
 * returned disposer runs. `onChange` runs at most once per microtask.
 */
export function watchThemeChanges(
  host: Element,
  onChange: () => void,
  additionalMediaQueries: readonly string[] = [],
): () => void {
  const binding = bindWatcher(host, onChange, additionalMediaQueries);
  return () => {
    if (binding) releaseWatcher(binding);
  };
}

/**
 * Watches every platform signal that can change token values without a Lit property update:
 * theme attributes, stylesheet DOM/CSSOM/adoption changes, slot reassignment, and media-query
 * result changes. Canvas consumers opt in so DOM/SVG components keep relying on the CSS cascade
 * directly. All watchers of a realm share one observer per root, one listener per media query
 * and one stylesheet scan per root change.
 */
export class ThemeWatcher implements ReactiveController {
  #binding?: ThemeBinding;

  constructor(
    private readonly host: ReactiveControllerHost & Element,
    /** Invoked once per microtask when the effective theme may have changed. */
    private readonly onChange: () => void,
    /** Non-CSS producers can enroll media queries their own rendering depends on. */
    private readonly additionalMediaQueries: readonly string[] = [],
  ) {
    host.addController(this);
  }

  hostConnected(): void {
    this.hostDisconnected();
    this.#binding = bindWatcher(this.host, () => this.onChange(), this.additionalMediaQueries);
    // A moved host may read its styles while connecting, without another update.
    if ((this.host as { hasUpdated?: boolean }).hasUpdated) this.hostUpdated();
  }

  hostUpdated(): void {
    if (this.#binding) noteStyleRead(this.#binding);
  }

  hostDisconnected(): void {
    if (this.#binding) releaseWatcher(this.#binding);
    this.#binding = undefined;
  }
}
