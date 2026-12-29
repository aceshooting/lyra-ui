import { INDEPENDENT_WATCH, autoloaderIntegrationsFor, type IndependentWatchOptions } from './internal/autoloader-integrations.js';
import { AUTOLOADER_MINIMUM_PEERS, AUTOLOADER_OPTIONAL_PEERS } from './internal/autoloader-manifest.js';
import { autoloaderDefinitionChildren, isAutoloadableTag, loadAutoloaderConstructor } from './internal/autoloader-loaders.js';
import type { AutoloadableTagName } from './internal/autoloader-tags.js';
import { registryForRoot } from './internal/definition-registry.js';
import { createLyraEvent } from './internal/lyra-event.js';
import {
  collectRenderedTree,
  isElement,
  nativeGetter,
  nativeElementLocalName,
  nativeNodeType,
  openShadowRoot,
  ownerDocumentFor,
  renderedTreeTraversalLimits,
  RenderedTreeTraversalError,
  type RenderedTreeTraversalLimit,
  type RenderedTreeTraversalLimits,
  type RenderedTreeTraversalOptions,
  type RenderedTreeTraversalState,
} from './internal/rendered-tree-traversal.js';
import type { LyraDefinitionRoot } from './utilities/defined.js';

export type { AutoloadableTagName } from './internal/autoloader-tags.js';
export type { LyraDefinitionRoot } from './utilities/defined.js';

export const AUTOLOADER_PENDING_ATTRIBUTE = 'data-lr-autoload-pending';

/**
 * A component that cannot work without an optional peer stays excluded unless every package it
 * requires is named, or the caller deliberately opts into all of them. A peer that only adds to a
 * component never excludes it: `lr-icon` always loads, and `lr-line-chart` needs `chart.js` but none
 * of its plugins. A component with interchangeable peers needs only one whole group:
 * `lr-spreadsheet-viewer` accepts `xlsx`, or `fflate` together with `saxes`.
 */
export type AutoloaderOptionalPeers = 'all' | readonly string[] | ReadonlySet<string>;

export interface AutoloaderOptions extends RenderedTreeTraversalOptions {
  /** Explicit package allowlist for optional-peer components, or `'all'` after installing them. */
  readonly optionalPeers?: AutoloaderOptionalPeers | undefined;
  /** Emit load and traversal lifecycle events on the caller root. */
  readonly events?: boolean | undefined;
  /** Maximum concurrent definition and first-update tasks. Default 16. */
  readonly maxConcurrency?: number | undefined;
}

export interface AutoloaderEventDetail {
  readonly tag: AutoloadableTagName;
  readonly optionalPeers: readonly string[];
}

export interface AutoloaderErrorEventDetail extends AutoloaderEventDetail {
  readonly error: unknown;
}

export interface AutoloaderTraversalErrorEventDetail {
  readonly limit: RenderedTreeTraversalLimit;
  readonly maximum: number;
  readonly error: Error;
}

export interface AutoloaderEventMap {
  'lr-autoload-preload': CustomEvent<AutoloaderEventDetail>;
  'lr-autoload-loaded': CustomEvent<AutoloaderEventDetail>;
  'lr-autoload-error': CustomEvent<AutoloaderErrorEventDetail>;
  'lr-autoload-traversal-error': CustomEvent<AutoloaderTraversalErrorEventDetail>;
}

interface NormalizedOptions {
  readonly optionalPeers: 'all' | ReadonlySet<string>;
  /** Whether the caller named a policy; one that did not leaves it to the document's integrations. */
  readonly namesPeers: boolean;
  readonly events: boolean;
  readonly traversal: RenderedTreeTraversalLimits;
  readonly maxConcurrency: number;
}

interface LoaderContext {
  active: boolean;
  readonly root: LyraDefinitionRoot;
  readonly options: NormalizedOptions;
  readonly markerClaims: Set<PendingMarkerClaim>;
  readonly definitionLoads: WeakMap<CustomElementRegistry, Map<AutoloadableTagName, Promise<void>>>;
  readonly loadedTags: Set<AutoloadableTagName>;
  observer?: MutationObserver;
  readonly observedRoots: Set<LyraDefinitionRoot>;
  discoveryTail: Promise<void>;
}

interface DiscoveryState extends RenderedTreeTraversalState {
  readonly elements: Set<Element>;
  readonly roots: Set<LyraDefinitionRoot>;
}

interface DiscoveryRoot {
  readonly root: LyraDefinitionRoot;
  readonly depth: number;
}

interface UpdateCompleteElement extends Element {
  readonly updateComplete?: Promise<unknown>;
}

interface PendingMarkerClaim {
  readonly context: LoaderContext;
  readonly element: Element;
}

const markerOwners = new Map<Element, Set<PendingMarkerClaim>>();
let activeContext: LoaderContext | undefined;

function defaultRoot(): LyraDefinitionRoot | undefined {
  return typeof document === 'undefined' ? undefined : document;
}

function isReadonlySet(value: unknown): value is ReadonlySet<string> {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { has?: unknown; [Symbol.iterator]?: unknown };
  return typeof candidate.has === 'function' && typeof candidate[Symbol.iterator] === 'function';
}

function normalizeConcurrency(value: number | undefined): number {
  const resolved = value ?? 16;
  if (!Number.isFinite(resolved) || !Number.isInteger(resolved) || resolved < 1) {
    throw new RangeError('Autoloader maxConcurrency must be an integer >= 1');
  }
  return resolved;
}

function normalizeOptions(options: AutoloaderOptions | undefined): NormalizedOptions {
  const traversal = renderedTreeTraversalLimits(options ?? {}, 'Autoloader');
  const maxConcurrency = normalizeConcurrency(options?.maxConcurrency);
  const common = {
    namesPeers: options?.optionalPeers !== undefined,
    events: options?.events === true,
    traversal,
    maxConcurrency,
  };
  const policy = options?.optionalPeers;
  if (policy === undefined) return { optionalPeers: new Set(), ...common };
  if (policy === 'all') return { optionalPeers: 'all', ...common };
  if (!Array.isArray(policy) && !isReadonlySet(policy)) {
    throw new TypeError("optionalPeers must be 'all', an array, or a ReadonlySet of package names");
  }
  const peers = [...policy];
  if (peers.some((peer) => typeof peer !== 'string' || peer.length === 0 || peer !== peer.trim())) {
    throw new TypeError('optionalPeers must contain non-empty package names');
  }
  return { optionalPeers: new Set(peers), ...common };
}

const NO_OPTIONAL_PEERS: readonly string[] = Object.freeze([]);

function optionalPeersFor(tag: AutoloadableTagName): readonly string[] {
  return AUTOLOADER_OPTIONAL_PEERS[tag] ?? NO_OPTIONAL_PEERS;
}

/** A tag is eligible once one whole group of the peers it needs is allowed; an empty group needs none. */
function isEligible(tag: AutoloadableTagName, options: NormalizedOptions): boolean {
  const peers = optionalPeersFor(tag);
  const allowedPeers = options.optionalPeers;
  if (peers.length === 0 || allowedPeers === 'all') return true;
  const groups = AUTOLOADER_MINIMUM_PEERS[tag] ?? [peers];
  return groups.some((group) => group.every((peer) => allowedPeers.has(peer)));
}

function eventConstructor(root: LyraDefinitionRoot): typeof CustomEvent | undefined {
  const ownerDocument = ownerDocumentFor(root);
  const fromWindow = ownerDocument?.defaultView?.CustomEvent;
  if (fromWindow) return fromWindow;
  return typeof CustomEvent === 'undefined' ? undefined : CustomEvent;
}

type AutoloaderEventDetailFor<Name extends keyof AutoloaderEventMap> = AutoloaderEventMap[Name] extends CustomEvent<
  infer Detail
>
  ? Detail
  : never;

function emit<Name extends keyof AutoloaderEventMap>(
  context: LoaderContext,
  name: Name,
  detail: AutoloaderEventDetailFor<Name>,
): void {
  if (!context.options.events || !context.active) return;
  const EventConstructor = eventConstructor(context.root);
  if (!EventConstructor) return;
  context.root.dispatchEvent(
    createLyraEvent(EventConstructor, name, detail),
  );
}

function markPending(context: LoaderContext, element: Element): PendingMarkerClaim | undefined {
  let owners = markerOwners.get(element);
  if (!owners) {
    // An untracked marker belongs to the caller. Never claim or remove it.
    if (element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)) return undefined;
    owners = new Set();
    markerOwners.set(element, owners);
  }
  const claim = { context, element } satisfies PendingMarkerClaim;
  owners.add(claim);
  context.markerClaims.add(claim);
  try {
    if (!element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)) {
      element.setAttribute(AUTOLOADER_PENDING_ATTRIBUTE, '');
    }
  } catch (error) {
    context.markerClaims.delete(claim);
    owners.delete(claim);
    if (owners.size === 0 && markerOwners.get(element) === owners) {
      markerOwners.delete(element);
    }
    throw error;
  }
  return claim;
}

function clearPending(claim: PendingMarkerClaim): void {
  if (!claim.context.markerClaims.delete(claim)) return;
  const owners = markerOwners.get(claim.element);
  if (!owners?.delete(claim)) return;
  if (owners.size > 0) return;
  // Removing the marker can synchronously claim it again in an attribute reaction.
  markerOwners.delete(claim.element);
  claim.element.removeAttribute(AUTOLOADER_PENDING_ATTRIBUTE);
}

function clearPendingClaims(claims: Iterable<PendingMarkerClaim | undefined>): void {
  let hasError = false;
  let firstError: unknown;
  for (const claim of claims) {
    if (!claim) continue;
    try {
      clearPending(claim);
    } catch (error) {
      if (!hasError) {
        hasError = true;
        firstError = error;
      }
    }
  }
  if (hasError) throw firstError;
}

function clearAllPending(context: LoaderContext): void {
  clearPendingClaims([...context.markerClaims]);
}

function definitionMap(
  context: LoaderContext,
  registry: CustomElementRegistry,
): Map<AutoloadableTagName, Promise<void>> {
  let definitions = context.definitionLoads.get(registry);
  if (!definitions) {
    definitions = new Map();
    context.definitionLoads.set(registry, definitions);
  }
  return definitions;
}

async function waitForUpdate(element: Element): Promise<void> {
  try {
    const updateComplete = (element as UpdateCompleteElement).updateComplete;
    if (updateComplete && typeof updateComplete.then === 'function') await updateComplete;
  } catch {
    // A consumer-owned accessor or thenable must not prevent valid sibling elements from loading.
  }
}

async function runBounded<Item>(
  items: readonly Item[],
  concurrency: number,
  task: (item: Item) => Promise<void>,
): Promise<void> {
  let next = 0;
  let failed = false;
  let failure: unknown;
  const worker = async (): Promise<void> => {
    while (!failed) {
      const index = next;
      if (index >= items.length) return;
      next += 1;
      try {
        await task(items[index]!);
      } catch (error) {
        if (!failed) {
          failed = true;
          failure = error;
        }
      }
    }
  };
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  if (failed) throw failure;
}

async function withWorkSlot<Result>(context: LoaderContext, task: () => Promise<Result>): Promise<Result | undefined> {
  if (!context.active) return undefined;
  return task();
}

/**
 * Constructors of the children a tag composes. A child that is registered already, or that the peer
 * policy leaves out, is not loaded, and one whose import fails is left to ordinary discovery, which reports and retries it once the host
 * renders it.
 */
async function loadDefinitionChildren(
  tag: AutoloadableTagName,
  { options, root }: LoaderContext,
  registry: CustomElementRegistry,
): Promise<ReadonlyArray<readonly [AutoloadableTagName, CustomElementConstructor]>> {
  const ownerDocument = ownerDocumentFor(root);
  const integrationFor = ownerDocument &&
    autoloaderIntegrationsFor(ownerDocument, options.namesPeers ? options.optionalPeers : undefined);
  const children = (await autoloaderDefinitionChildren(tag))
    .filter((child) => !registry.get(child) && (isEligible(child, options) || integrationFor?.(child) !== undefined));
  const loads = await Promise.allSettled(
    children.map(async (child) => [child, await loadAutoloaderConstructor(child)] as const),
  );
  return loads.flatMap((load) => (load.status === 'fulfilled' ? [load.value] : []));
}

/** Defines what a granular `lr-<tag>.js` entry would have registered before the tag itself. */
function defineChildren(
  registry: CustomElementRegistry,
  children: ReadonlyArray<readonly [AutoloadableTagName, CustomElementConstructor]>,
): void {
  for (const [child, constructor] of children) {
    if (registry.get(child)) continue;
    try {
      registry.define(child, constructor);
    } catch {
      // Already defined under another name in this registry; discovery reports any real failure.
    }
  }
}

async function defineTag(
  context: LoaderContext,
  registry: CustomElementRegistry,
  tag: AutoloadableTagName,
): Promise<void> {
  if (registry.get(tag)) return;
  const definitions = definitionMap(context, registry);
  const existing = definitions.get(tag);
  if (existing) return existing;

  const optionalPeers = optionalPeersFor(tag);
  const ownerDocument = ownerDocumentFor(context.root);
  const inWindow = Boolean(ownerDocument?.defaultView);
  const pending = (async () => {
    emit(context, 'lr-autoload-preload', {
      tag,
      optionalPeers,
    });
    try {
      // A host may reach into its composed children during its first update; a granular entry
      // guarantees they exist by importing their registrations first, so define them first too.
      const [constructor, children] = await Promise.all([
        loadAutoloaderConstructor(tag),
        loadDefinitionChildren(tag, context, registry),
      ]);
      if (!context.active) return;
      // The frame was removed while the modules loaded: Chromium would never settle `whenDefined()`.
      if (inWindow && !ownerDocument?.defaultView) return;
      defineChildren(registry, children);
      if (!registry.get(tag)) registry.define(tag, constructor);
      await registry.whenDefined(tag);
      if (!context.active) return;
      context.loadedTags.add(tag);
      emit(context, 'lr-autoload-loaded', {
        tag,
        optionalPeers,
      });
    } catch (error) {
      emit(context, 'lr-autoload-error', {
        tag,
        optionalPeers,
        error,
      });
      throw error;
    }
  })();
  definitions.set(tag, pending);
  const clearDefinition = (): void => {
    if (definitions.get(tag) === pending) definitions.delete(tag);
  };
  void pending.then(clearDefinition, clearDefinition);
  return pending;
}

function newDiscoveryState(): DiscoveryState {
  return { work: 0, elements: new Set(), roots: new Set() };
}

function collectDiscoveryBatch(
  context: LoaderContext,
  requestedRoots: readonly DiscoveryRoot[],
  state: DiscoveryState,
): {
  readonly roots: readonly LyraDefinitionRoot[];
  readonly elements: readonly Element[];
  readonly elementDepths: ReadonlyMap<Element, number>;
} {
  const batchRoots: LyraDefinitionRoot[] = [];
  const batchElements: Element[] = [];
  const elementDepths = new Map<Element, number>();
  const seenRequests = new Set<LyraDefinitionRoot>();
  for (const request of requestedRoots) {
    if (seenRequests.has(request.root)) continue;
    seenRequests.add(request.root);
    const result = collectRenderedTree(
      request.root,
      context.options.traversal,
      state,
      'Autoloader discovery',
      request.depth,
    );
    for (const discoveredRoot of result.roots) {
      batchRoots.push(discoveredRoot);
    }
    for (const element of result.elements) {
      batchElements.push(element);
      // The traversal records a depth beside every element it returns.
      elementDepths.set(element, result.elementDepths.get(element)!);
    }
  }
  return {
    roots: batchRoots,
    elements: batchElements,
    elementDepths,
  };
}

function observerConstructor(root: LyraDefinitionRoot): typeof MutationObserver | undefined {
  const ownerDocument = ownerDocumentFor(root);
  const fromWindow = ownerDocument?.defaultView?.MutationObserver;
  if (fromWindow) return fromWindow;
  return typeof MutationObserver === 'undefined' ? undefined : MutationObserver;
}

function nativeParentNode(node: Node): Node | null {
  try {
    const ownerWindow = ownerDocumentFor(node)?.defaultView;
    const NodeConstructor = ownerWindow?.Node ?? (typeof Node === 'undefined' ? undefined : Node);
    const getter = NodeConstructor && nativeGetter(NodeConstructor.prototype, 'parentNode');
    return (getter?.call(node) as Node | null | undefined) ?? null;
  } catch {
    return null;
  }
}

function parentAcrossOpenShadowBoundary(node: Node): Node | null {
  const parent = nativeParentNode(node);
  if (parent) return parent;
  if (nativeNodeType(node) !== 11 || !('host' in node)) return null;
  try {
    const ownerWindow = ownerDocumentFor(node)?.defaultView;
    const ShadowRootConstructor =
      ownerWindow?.ShadowRoot ?? (typeof ShadowRoot === 'undefined' ? undefined : ShadowRoot);
    const getter =
      ShadowRootConstructor && nativeGetter(ShadowRootConstructor.prototype, 'host');
    const host = getter?.call(node) as Element | null | undefined;
    return host && isElement(host) ? host : null;
  } catch {
    return null;
  }
}

function spendAncestryWork(state: DiscoveryState, maximum: number): void {
  if (state.work >= maximum) {
    throw new RenderedTreeTraversalError('Autoloader discovery', 'maxWork', maximum);
  }
  state.work += 1;
}

function renderedDepthFromRoot(
  root: LyraDefinitionRoot,
  node: Node,
  state: DiscoveryState,
  maximumWork: number,
  memo: Map<Node, number | undefined>,
): number | undefined {
  if (memo.has(node)) return memo.get(node);
  let current: Node | null = node;
  let resolvedDepth: number | undefined;
  const seen = new Set<Node>();
  const trail: Array<{ readonly node: Node; readonly step: number }> = [];
  while (current && !seen.has(current)) {
    if (memo.has(current)) {
      resolvedDepth = memo.get(current);
      break;
    }
    spendAncestryWork(state, maximumWork);
    if (current === root) {
      memo.set(current, 0);
      resolvedDepth = 0;
      break;
    }
    seen.add(current);
    if (nativeNodeType(current) === 11 && 'host' in current) {
      const host = parentAcrossOpenShadowBoundary(current);
      if (!host) {
        trail.push({ node: current, step: 0 });
        break;
      }
      trail.push({ node: current, step: 1 });
      current = host;
      continue;
    }
    const parent = parentAcrossOpenShadowBoundary(current);
    if (!parent) {
      trail.push({ node: current, step: 0 });
      break;
    }
    trail.push({ node: current, step: isElement(parent) ? 1 : 0 });
    current = parent;
  }
  if (resolvedDepth === undefined) {
    for (const entry of trail) memo.set(entry.node, undefined);
    return undefined;
  }
  let depth = resolvedDepth;
  for (let index = trail.length - 1; index >= 0; index -= 1) {
    const entry = trail[index]!;
    depth += entry.step;
    memo.set(entry.node, depth);
  }
  return depth;
}

function isReachableFromRoot(
  root: LyraDefinitionRoot,
  node: Node,
  state: DiscoveryState,
  maximumWork: number,
  memo: Map<Node, number | undefined>,
): boolean {
  return renderedDepthFromRoot(root, node, state, maximumWork, memo) !== undefined;
}

function hasRemovedElement(records: readonly MutationRecord[]): boolean {
  for (const record of records) {
    for (const node of record.removedNodes) {
      if (nativeNodeType(node) === 1) return true;
    }
  }
  return false;
}

function observeRoot(context: LoaderContext, root: LyraDefinitionRoot): void {
  if (!context.observer || context.observedRoots.has(root)) return;
  context.observer.observe(root, { childList: true, subtree: true });
  context.observedRoots.add(root);
}

function pruneDetachedObservedRoots(
  context: LoaderContext,
  state: DiscoveryState,
  memo: Map<Node, number | undefined>,
): void {
  const observer = context.observer;
  if (!observer) return;
  const reachableRoots = [...context.observedRoots].filter((root) =>
    isReachableFromRoot(context.root, root, state, context.options.traversal.maxWork, memo),
  );
  if (reachableRoots.length === context.observedRoots.size) return;

  // MutationObserver has no per-target unobserve operation. Reconnect the shared observer to the
  // roots that still belong to the caller's tree so removed hosts and their shadow subtrees are
  // no longer retained or able to enqueue discovery work.
  observer.disconnect();
  context.observedRoots.clear();
  for (const root of reachableRoots) observeRoot(context, root);
}

async function finishDiscoveredElement(context: LoaderContext, element: Element): Promise<ShadowRoot | undefined> {
  await waitForUpdate(element);
  if (!context.active) return undefined;
  return openShadowRoot(element);
}

interface DefinitionWork {
  readonly registry: CustomElementRegistry;
  readonly tag: AutoloadableTagName;
}

interface ElementFinishWork {
  readonly element: Element;
  readonly depth: number;
  readonly markerClaim?: PendingMarkerClaim;
  readonly definition?: DefinitionWork;
  readonly integration?: () => Promise<void>;
}

interface PreparedDiscoveryBatch {
  readonly definitions: readonly DefinitionWork[];
  readonly elementsToFinish: readonly ElementFinishWork[];
  readonly state: DiscoveryState;
}

function prepareDiscoveryBatch(
  context: LoaderContext,
  requestedRoots: readonly DiscoveryRoot[],
  state: DiscoveryState,
): PreparedDiscoveryBatch | undefined {
  if (!context.active || requestedRoots.length === 0) return undefined;
  // A queued root can have left the tree of this loader, even for another document.
  const depths = new Map<Node, number | undefined>();
  const ancestry = newDiscoveryState();
  const reachable = requestedRoots.filter(({ root }) =>
    isReachableFromRoot(context.root, root, ancestry, context.options.traversal.maxWork, depths));
  const { roots, elements, elementDepths } = collectDiscoveryBatch(context, reachable, state);
  for (const discoveredRoot of roots) observeRoot(context, discoveredRoot);

  const grouped = new Map<CustomElementRegistry, Map<AutoloadableTagName, Element[]>>();
  const definedElements: ElementFinishWork[] = [];
  const markerClaims = new Map<Element, PendingMarkerClaim | undefined>();
  const batchClaims: PendingMarkerClaim[] = [];
  const claimElement = (element: Element): PendingMarkerClaim | undefined => {
    const claim = markPending(context, element);
    if (claim) batchClaims.push(claim);
    return claim;
  };
  const document = ownerDocumentFor(context.root);
  const integrationFor = document &&
    autoloaderIntegrationsFor(document, context.options.namesPeers ? context.options.optionalPeers : undefined);
  const globalRegistry = document?.defaultView?.customElements;
  try {
    for (const element of elements) {
      const tag = nativeElementLocalName(element);
      if (!tag) continue;
      const integration = integrationFor?.(tag);
      if (!isAutoloadableTag(tag)) {
        if (integration && globalRegistry && registryForRoot(element) === globalRegistry) {
          definedElements.push({
            element,
            depth: elementDepths.get(element)!,
            markerClaim: claimElement(element),
            integration,
          });
        }
        continue;
      }
      const typedTag = tag as AutoloadableTagName;
      const registry = registryForRoot(element);
      if (!registry) {
        continue;
      }
      const allowedIntegration = registry === globalRegistry ? integration : undefined;
      let alreadyDefined = false;
      try {
        alreadyDefined = typeof registry.get === 'function' && registry.get(typedTag) !== undefined;
      } catch {
        continue;
      }
      if (alreadyDefined) {
        const markerClaim = claimElement(element);
        definedElements.push({
          element,
          depth: elementDepths.get(element)!,
          markerClaim,
          integration: allowedIntegration,
        });
        continue;
      }
      if (!isEligible(typedTag, context.options)) continue;
      markerClaims.set(element, claimElement(element));
      let tags = grouped.get(registry);
      if (!tags) {
        tags = new Map();
        grouped.set(registry, tags);
      }
      const matches = tags.get(typedTag) ?? [];
      matches.push(element);
      tags.set(typedTag, matches);
    }
  } catch (error) {
    try {
      clearPendingClaims(batchClaims);
    } catch {
      // Preserve the marking failure while still draining earlier claims in this batch.
    }
    throw error;
  }

  const definitions: DefinitionWork[] = [];
  const elementsToFinish = [...definedElements];
  for (const [registry, tags] of grouped) {
    for (const [tag, matches] of tags) {
      const definition = { registry, tag } satisfies DefinitionWork;
      const integration = registry === globalRegistry ? integrationFor?.(tag) : undefined;
      definitions.push(definition);
      elementsToFinish.push(
        ...matches.map((element) => ({
          element,
          depth: elementDepths.get(element)!,
          markerClaim: markerClaims.get(element),
          definition,
          integration,
        })),
      );
    }
  }

  return { definitions, elementsToFinish, state };
}

async function executeDiscoveryBatch(context: LoaderContext, prepared: PreparedDiscoveryBatch): Promise<void> {
  const { definitions, elementsToFinish, state } = prepared;
  let batchFailed = false;
  try {
    let hasDefinitionFailure = false;
    let firstDefinitionFailure: unknown;
    const failedDefinitions = new Set<DefinitionWork>();
    await runBounded(definitions, context.options.maxConcurrency, async (definition) => {
      try {
        await withWorkSlot(context, () => defineTag(context, definition.registry, definition.tag));
      } catch (error) {
        failedDefinitions.add(definition);
        if (!hasDefinitionFailure) {
          hasDefinitionFailure = true;
          firstDefinitionFailure = error;
        }
      }
    });
    if (!context.active) return;

    const postUpdateRoots = new Map<ShadowRoot, number>();
    let hasFinishFailure = false;
    let firstFinishFailure: unknown;
    await runBounded(elementsToFinish, context.options.maxConcurrency, async (work) => {
      try {
        if (work.definition && failedDefinitions.has(work.definition)) return;
        const shadowRoot = await withWorkSlot(context, async () => {
          if (work.integration) await work.integration();
          return finishDiscoveredElement(context, work.element);
        });
        if (shadowRoot) postUpdateRoots.set(shadowRoot, work.depth + 1);
      } catch (error) {
        // Like a failed definition: healthy siblings still finish and their roots are discovered.
        if (!hasFinishFailure) {
          hasFinishFailure = true;
          firstFinishFailure = error;
        }
      } finally {
        if (work.markerClaim) clearPending(work.markerClaim);
      }
    });
    if (context.active && postUpdateRoots.size > 0) {
      await processDiscoveryBatch(
        context,
        [...postUpdateRoots].map(([root, depth]) => ({ root, depth })),
        state,
      );
    }
    if (hasDefinitionFailure) throw firstDefinitionFailure;
    if (hasFinishFailure) throw firstFinishFailure;
  } catch (error) {
    batchFailed = true;
    throw error;
  } finally {
    // Definition/update failures and stop() paths still clear every loader-owned marker.
    const claims = elementsToFinish.map((work) => work.markerClaim);
    if (batchFailed) {
      try {
        clearPendingClaims(claims);
      } catch {
        // Preserve the batch failure while still draining every remaining marker claim.
      }
    } else {
      clearPendingClaims(claims);
    }
  }
}

async function processDiscoveryBatch(
  context: LoaderContext,
  requestedRoots: readonly DiscoveryRoot[],
  state: DiscoveryState,
  queuedClaims: readonly PendingMarkerClaim[] = [],
): Promise<void> {
  let prepared: PreparedDiscoveryBatch | undefined;
  try {
    prepared = prepareDiscoveryBatch(context, requestedRoots, state);
  } catch (error) {
    try {
      clearPendingClaims(queuedClaims);
    } catch {
      // Preserve the batch preparation failure while still draining queued claims.
    }
    throw error;
  }
  // Batch claims are established before queued claims are released, so the marker never flickers
  // between a serialized insertion and its actual definition/first-update work.
  try {
    clearPendingClaims(queuedClaims);
  } catch (error) {
    if (prepared) {
      try {
        clearPendingClaims(prepared.elementsToFinish.map((work) => work.markerClaim));
      } catch {
        // Preserve the queued-claim cleanup failure while still releasing batch claims.
      }
    }
    throw error;
  }
  if (prepared) await executeDiscoveryBatch(context, prepared);
}

async function discoverRootsWithContext(
  context: LoaderContext,
  roots: readonly LyraDefinitionRoot[],
): Promise<readonly AutoloadableTagName[]> {
  if (!context.active) return [];
  const before = new Set(context.loadedTags);
  await processDiscoveryBatch(
    context,
    roots.map((root) => ({ root, depth: 0 })),
    newDiscoveryState(),
  );
  return [...context.loadedTags].filter((tag) => !before.has(tag));
}

function queueObservedDiscovery(
  context: LoaderContext,
  roots: readonly DiscoveryRoot[],
  state: DiscoveryState,
): Promise<void> {
  const queuedClaims: PendingMarkerClaim[] = [];
  try {
    for (const { root } of roots) {
      if (!isElement(root)) continue;
      const localName = nativeElementLocalName(root);
      if (!localName || !isAutoloadableTag(localName)) continue;
      const tag = localName as AutoloadableTagName;
      const registry = registryForRoot(root);
      if (!registry) continue;
      let alreadyDefined = false;
      try {
        alreadyDefined = typeof registry.get === 'function' && registry.get(tag) !== undefined;
      } catch {
        continue;
      }
      if (!alreadyDefined && !isEligible(tag, context.options)) continue;
      const claim = markPending(context, root);
      if (claim) queuedClaims.push(claim);
    }
  } catch (error) {
    try {
      clearPendingClaims(queuedClaims);
    } catch {
      // Preserve the queueing failure while still draining earlier claims.
    }
    return Promise.reject(error);
  }
  const queued = context.discoveryTail.then(() => processDiscoveryBatch(context, roots, state, queuedClaims));
  context.discoveryTail = queued.then(
    () => undefined,
    () => undefined,
  );
  return queued.finally(() => {
    clearPendingClaims(queuedClaims);
  });
}

function createContext(root: LyraDefinitionRoot, options: AutoloaderOptions | undefined): LoaderContext {
  return {
    active: true,
    root,
    options: normalizeOptions(options),
    markerClaims: new Set(),
    definitionLoads: new WeakMap(),
    loadedTags: new Set(),
    observedRoots: new Set(),
    discoveryTail: Promise.resolve(),
  };
}

/** Loads and defines the known Lyra tags currently rendered below `root`. */
export async function discover(
  root: LyraDefinitionRoot | undefined = defaultRoot(),
  options?: AutoloaderOptions,
): Promise<readonly AutoloadableTagName[]> {
  if (!root || typeof root.querySelectorAll !== 'function') return [];
  const context = createContext(root, options);
  let failed = false;
  try {
    return await discoverRootsWithContext(context, [root]);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    context.active = false;
    if (failed) {
      try {
        clearAllPending(context);
      } catch {
        // Preserve the discovery failure while still draining any remaining claims.
      }
    } else {
      clearAllPending(context);
    }
  }
}

/**
 * Discovers the existing tree and watches additions below the caller-provided document or open
 * root. Calling `start()` again first stops the previous observer and invalidates its pending work.
 */
export async function start(
  root: LyraDefinitionRoot | undefined = defaultRoot(),
  options?: AutoloaderOptions,
): Promise<readonly AutoloadableTagName[]> {
  const signal = (options as IndependentWatchOptions | undefined)?.[INDEPENDENT_WATCH];
  if (signal?.aborted) return [];
  if (!signal) {
    stop();
    // A newer start() from a marker-removal reaction already owns the observer.
    if (activeContext) return [];
  }
  if (!root || typeof root.querySelectorAll !== 'function') return [];
  const context = createContext(root, options);
  if (signal) signal.addEventListener('abort', () => endContext(context), { once: true });
  else activeContext = context;
  const Observer = observerConstructor(root);
  if (Observer) {
    context.observer = new Observer((records) => {
      if (!context.active) return;
      const state = newDiscoveryState();
      const depthMemo = new Map<Node, number | undefined>();
      const addedRoots = new Map<LyraDefinitionRoot, number>();
      try {
        if (context.observedRoots.size > 1 && hasRemovedElement(records)) {
          pruneDetachedObservedRoots(context, state, depthMemo);
        }
        for (const record of records) {
          if (record.addedNodes.length === 0) continue;
          if (!isReachableFromRoot(context.root, record.target, state, context.options.traversal.maxWork, depthMemo)) {
            continue;
          }
          for (const node of record.addedNodes) {
            const nodeType = nativeNodeType(node);
            if (nodeType !== 1 && nodeType !== 11) continue;
            const depth = renderedDepthFromRoot(
              context.root,
              node,
              state,
              context.options.traversal.maxWork,
              depthMemo,
            );
            if (depth !== undefined) addedRoots.set(node as LyraDefinitionRoot, depth);
          }
        }
      } catch (error) {
        if (error instanceof RenderedTreeTraversalError) {
          emit(context, 'lr-autoload-traversal-error', {
            limit: error.limit,
            maximum: error.maximum,
            error,
          });
        }
        return;
      }
      if (addedRoots.size === 0) return;
      void queueObservedDiscovery(
        context,
        [...addedRoots].map(([discoveredRoot, depth]) => ({
          root: discoveredRoot,
          depth,
        })),
        state,
      ).catch((error: unknown) => {
        if (error instanceof RenderedTreeTraversalError) {
          emit(context, 'lr-autoload-traversal-error', {
            limit: error.limit,
            maximum: error.maximum,
            error,
          });
        }
        // Import failures already emit lr-autoload-error. A later DOM insertion or explicit
        // discover() call is allowed to retry rejected imports or a bounded traversal.
      });
    });
  }
  try {
    const initialDiscovery = discoverRootsWithContext(context, [root]);
    context.discoveryTail = initialDiscovery.then(
      () => undefined,
      () => undefined,
    );
    return await initialDiscovery;
  } catch (error) {
    if (context.active) {
      try {
        if (activeContext === context) stop();
        else endContext(context);
      } catch {
        // Preserve the initial discovery failure while still stopping the observer.
      }
    }
    throw error;
  }
}

/** Disconnects every active observer, invalidates pending work, and removes loader-owned markers. */
export function stop(): void {
  const context = activeContext;
  if (!context) return;
  activeContext = undefined;
  endContext(context);
}

function endContext(context: LoaderContext): void {
  context.active = false;
  context.observer?.disconnect();
  context.observedRoots.clear();
  clearAllPending(context);
}

/**
 * Alias of {@link start}, for code migrating from another library's `startLoader()`.
 * @alias
 */
export const startLoader: typeof start = start;

/**
 * Alias of {@link stop}, for code migrating from another library's `stopLoader()`.
 * @alias
 */
export const stopLoader: typeof stop = stop;
