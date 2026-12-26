import type { LitElement } from 'lit';
import { activeElementIn } from './active-element.js';
import { requestContextUpdate } from './context-update.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from './dev-mode-attribute-warning.js';
import { resolveLyraServerLocale } from './localization-runtime-core.js';

/** Structural host contract for lazily-loaded SSR hydration recovery and mismatch abandonment. */
export interface HydrationHost extends HTMLElement {
  readonly hasUpdated: boolean;
  readonly isUpdatePending: boolean;
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly renderOptions: { renderBefore?: ChildNode | null };
  readonly updateComplete: Promise<boolean>;
  readonly constructor: typeof LitElement;
  hydratingServerShadow?: boolean;
  requestUpdate(): void;
}

/** Property assignment observed on a server-rendered host before hydration recovery loaded. */
export interface PendingServerDataWrite {
  readonly name: PropertyKey;
  readonly wasConnected: boolean;
  readonly hadDeferHydration: boolean;
  readonly hadHydratedAncestor: boolean;
}

interface HostHydrationState {
  /** Count of leading server shadow nodes an unpatched Lit would duplicate; removed on first update.
   *  Once set, even to 0, the root holds Lit's own nodes and is never cleared as server markup. */
  staleServerNodes?: number;
  /** An object property write arrived next to a `<!--lit-node-->` marker before any ancestor
   *  finished `hydrate()`, resolved at `update()` time once `hydrate()` has either run or not. */
  pendingLitNodeDataWrite: boolean;
  /** An object the server never saw was assigned before the hydrating update. */
  assignedServerlessData: boolean;
  /** Refocuses the counterpart of a focused server node that a client render replaced. */
  refocusReplacedNode?: () => void;
  /** Browser-only first-render reads coalesced behind one completed hydration update. */
  deferredFirstRenderSeeds?: Set<() => void>;
  /** Cancels a pending post-hydration release timer in the realm that scheduled it. */
  cancelHydrationTimer?: () => void;
  /** Whether a post-hydration drain/release has been queued for the current hydration cycle. */
  hydrationDrainScheduled: boolean;
  /** Monotonic token invalidating stale post-hydration callbacks across disconnect/reconnect. */
  hydrationDrainGeneration: number;
}

/** Depth of parent `LyraElement.update()` calls currently executing Lit shadow hydration. */
let hydratingParentDepth = 0;

/** A deferred seed with no state of its own: queuing it only requests the post-hydration render. */
const rerenderAfterHydration = (): void => {};

const hydrationStates = /* @__PURE__ */ new WeakMap<HydrationHost, HostHydrationState>();

let setSizeGetter: (() => number) | undefined;
let mapSizeGetter: (() => number) | undefined;
let sizeGettersResolved = false;

function getHydrationState(host: HydrationHost): HostHydrationState {
  let state = hydrationStates.get(host);
  if (!state) {
    state = {
      pendingLitNodeDataWrite: false,
      assignedServerlessData: false,
      hydrationDrainScheduled: false,
      hydrationDrainGeneration: 0,
    };
    hydrationStates.set(host, state);
  }
  return state;
}

/** Cross-realm emptiness check for `Set` and `Map` values without invoking user traps. */
export function isEmptySetOrMap(value: object): boolean {
  if (value instanceof Set) return value.size === 0;
  if (value instanceof Map) return value.size === 0;
  if (!sizeGettersResolved) {
    sizeGettersResolved = true;
    setSizeGetter = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get as (() => number) | undefined;
    mapSizeGetter = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get as (() => number) | undefined;
  }
  try {
    if (setSizeGetter?.call(value) === 0) return true;
  } catch { /* not a Set */ }
  try {
    if (mapSizeGetter?.call(value) === 0) return true;
  } catch { /* not a Map */ }
  return false;
}

/**
 * Reports whether `value` carries non-empty object/collection data that server HTML attributes
 * could not serialize. Returns `false` for primitives, DOM nodes, empty arrays/Sets/Maps, and
 * revoked proxies or hostile objects that throw on inspection.
 */
export function hasServerlessDataValue(readValue: () => unknown): boolean {
  try {
    const value = readValue();
    if (typeof value !== 'object' || value === null) return false;
    return (
      !('nodeType' in value) &&
      !(Array.isArray(value) && value.length === 0) &&
      !isEmptySetOrMap(value)
    );
  } catch {
    return false;
  }
}

/** Removes a server render, keeping the leading `<style>` Lit emits for the component's styles. */
export function discardServerMarkup(root: ParentNode & Node): void {
  const styles =
    root.firstElementChild === root.firstChild && root.firstElementChild?.localName === 'style'
      ? root.firstChild
      : null;
  while (root.lastChild && root.lastChild !== styles) root.lastChild.remove();
}

/** Reports a deferred seed's failure like any task error, without stopping remaining seeds. */
export function reportSeedError(error: unknown): void {
  if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
  else setTimeout(() => { throw error; }, 0);
}

/** Schedules a zero-delay task in `host`'s owner realm and returns a cancellation callback. */
export function scheduleOwnerRealmTask(host: Element, run: () => void): () => void {
  const view = host.ownerDocument?.defaultView;
  const timers = view?.setTimeout ? view : globalThis;
  const timer = timers.setTimeout(run, 0);
  return () => timers.clearTimeout(timer);
}

/** Runs queued post-hydration seed callbacks, reporting any error without stranding siblings. */
export function drainHydrationSeeds(seeds: Iterable<() => void>): void {
  for (const deferred of seeds) {
    try {
      deferred();
    } catch (error) {
      reportSeedError(error);
    }
  }
}

/** Focuses the newly rendered counterpart of a focused server node after hydration abandonment. */
export function refocusReplacedServerNode(root: ShadowRoot, active: Element): void {
  if (activeElementIn(root)) return;
  const same = (node: Element): boolean =>
    ['id', 'part', 'name'].every((name) => node.getAttribute(name) === active.getAttribute(name));
  ([...root.querySelectorAll(active.localName)].find(same) as HTMLElement | undefined)?.focus({ preventScroll: true });
}

/**
 * True when an immediately preceding comment sibling is a Lit hydration node marker (`lit-node`).
 * Used alongside {@link hasHydratedLitAncestor} to separate real Lit `hydrate()` property writes
 * from standalone app property assignments on hosts that merely carry an unrelated event/attribute
 * `<!--lit-node-->` marker.
 */
export function hasPrecedingLitNodeMarker(host: Element): boolean {
  for (let node = host.previousSibling; node; node = node.previousSibling) {
    if (node.nodeType === 8 && (node as Comment).data.startsWith('lit-node')) return true;
    if (node.nodeType === 1) return false;
    if (node.nodeType === 3 && (node.nodeValue ?? '').trim() !== '') return false;
  }
  return false;
}

/** True once any ancestor container has completed Lit `hydrate()` (`_$litPart$` attached). */
export function hasHydratedLitAncestor(host: Element): boolean {
  let current: Node | null = host.parentNode;
  while (current) {
    if ('_$litPart$' in current && (current as { _$litPart$?: unknown })._$litPart$ !== undefined) {
      return true;
    }
    current = current.parentNode;
  }
  return false;
}

/** Records the leading server node count captured when Lit was not patched for hydration. */
export function recordStaleServerNodes(host: HydrationHost, count: number): void {
  getHydrationState(host).staleServerNodes = count;
}

/**
 * Records an object or a filled collection assigned to a property without an attribute. Markup
 * cannot carry it, so unless a Lit template bound it on the server, the server rendered without it.
 */
export function noteServerlessDataWrite(
  host: HydrationHost,
  name: PropertyKey | undefined,
  wasConnected = host.isConnected,
  hadDeferHydration = host.hasAttribute('defer-hydration'),
  hadHydratedAncestor?: boolean,
): void {
  const state = getHydrationState(host);
  if (state.assignedServerlessData || name === undefined || hydratingParentDepth > 0) return;
  const options = host.constructor.elementProperties.get(name);
  if (options?.attribute !== false || options.state) return;
  if (!hasServerlessDataValue(() => (host as unknown as Record<PropertyKey, unknown>)[name])) return;
  const hydratedAtWrite = hadHydratedAncestor ?? hasHydratedLitAncestor(host);
  if (wasConnected && !hadDeferHydration && hasPrecedingLitNodeMarker(host) && !hydratedAtWrite) {
    state.pendingLitNodeDataWrite = true;
  } else {
    state.assignedServerlessData = true;
  }
}

/** Replays property writes buffered before the hydration-recovery chunk finished loading. */
export function flushPendingServerDataWrites(
  host: HydrationHost,
  writes: readonly PendingServerDataWrite[],
): void {
  for (const write of writes) {
    noteServerlessDataWrite(
      host,
      write.name,
      write.wasConnected,
      write.hadDeferHydration,
      write.hadHydratedAncestor,
    );
  }
}

/** Clears a server render that `error` proved unusable, so a client render can take its place. */
function abandonHydration(
  host: HydrationHost,
  state: HostHydrationState,
  error: unknown,
  active: Element | null,
): void {
  if (DEV_DIAGNOSTICS && !state.assignedServerlessData) {
    devWarnOnce(
      `lyra-hydration:mismatch:${host.localName}`,
      `<${host.localName}>: the first browser render does not match the server markup, so it was re-rendered, not hydrated. Give the server and the browser the same initial data. (${String(error)})`,
    );
  }
  state.staleServerNodes = 0;
  discardServerMarkup(host.renderRoot);
  if (active) {
    const root = host.renderRoot as ShadowRoot;
    state.refocusReplacedNode = () => refocusReplacedServerNode(root, active);
  }
}

/** Token returned by {@link beginHydratingUpdate} when Lit is actively hydrating server markup. */
export interface HydratingUpdateContext {
  readonly active: Element | null;
  holdingDepth: boolean;
}

/** Prepares a hydrating shadow root before `super.update()`, returning a context when hydrating. */
export function beginHydratingUpdate(
  host: HydrationHost,
  hydratingRender: boolean,
): HydratingUpdateContext | undefined {
  const state = hydrationStates.get(host);
  let stale = state?.staleServerNodes;
  if (stale) {
    // The server render an unpatched Lit cannot hydrate is replaced by this first client render.
    state!.staleServerNodes = 0;
    if (DEV_DIAGNOSTICS) {
      devWarnOnce(
        'lyra-hydration:unpatched',
        `<${host.localName}>: Lit loaded before @aceshooting/lyra-ui/hydration.js, so server markup was re-rendered, not hydrated.`,
      );
    }
    const root = host.renderRoot as ShadowRoot;
    const activeStale = activeElementIn(root);
    if (activeStale) state!.refocusReplacedNode = () => refocusReplacedServerNode(root, activeStale);
    // The server's nodes come first; LitElement pointed `renderBefore` at the first of them.
    while (stale--) root.firstChild?.remove();
    host.renderOptions.renderBefore = root.firstChild;
    // As the hydrate support does, drop the ARIA the server's ElementInternals shim reflected.
    for (const name of host.getAttributeNames()) {
      if (name.startsWith('hydrate-internals-')) {
        host.removeAttribute(name.slice(18));
        host.removeAttribute(name);
      }
    }
  }
  const hydrating = hydratingRender && state?.staleServerNodes === undefined;
  const active = hydrating ? activeElementIn(host.renderRoot as ShadowRoot) : null;
  if (hydrating && state?.pendingLitNodeDataWrite && !hasHydratedLitAncestor(host)) {
    state.assignedServerlessData = true;
  }
  if (state) state.pendingLitNodeDataWrite = false;
  if (hydrating && state?.assignedServerlessData) {
    // Data the server never had: an unmatched closing marker makes Lit's hydration give up before
    // it adopts anything. Adopting could silently keep stale text and attributes.
    discardServerMarkup(host.renderRoot);
    host.renderRoot.appendChild(host.ownerDocument.createComment('/lit-part'));
  }
  if (!hydrating) return undefined;
  hydratingParentDepth += 1;
  return { active, holdingDepth: true };
}

/** Releases the parent hydration depth token if still held. */
export function endHydratingUpdate(context: HydratingUpdateContext): void {
  if (!context.holdingDepth) return;
  context.holdingDepth = false;
  hydratingParentDepth -= 1;
}

/**
 * Handles an error thrown during a hydrating `super.update()`. Returns `true` when server markup
 * was abandoned and the caller should retry `super.update()` as a fresh client render.
 */
export function recoverHydratingUpdateError(
  host: HydrationHost,
  context: HydratingUpdateContext,
  error: unknown,
): boolean {
  endHydratingUpdate(context);
  // Lit clears the pending flag between `render()` and hydration, so a component's own
  // `render()` failure still surfaces unchanged.
  if (host.isUpdatePending) return false;
  abandonHydration(host, getHydrationState(host), error, context.active);
  return true;
}

/** Restores focus onto the client-rendered counterpart after a hydrating render abandoned server DOM. */
export function runPostUpdateRefocus(host: HydrationHost): void {
  const state = hydrationStates.get(host);
  if (!state?.refocusReplacedNode) return;
  const refocus = state.refocusReplacedNode;
  state.refocusReplacedNode = undefined;
  if (host.hasUpdated) refocus();
}

/** Cancels any pending post-hydration drain timer and invalidates in-flight callbacks. */
export function cancelHydrationDrain(host: HydrationHost): void {
  const state = hydrationStates.get(host);
  if (!state) return;
  state.hydrationDrainGeneration += 1;
  state.hydrationDrainScheduled = false;
  state.cancelHydrationTimer?.();
  state.cancelHydrationTimer = undefined;
}

/** Handles host disconnect for a hydrating or post-hydration host. */
export function handleHydratedDisconnect(host: HydrationHost): void {
  const state = hydrationStates.get(host);
  cancelHydrationDrain(host);
  // Seeds still queued after the hydrating update survive a move (a disconnect and reconnect in
  // one task): the reconnect reschedules their drain and the corrective render. With nothing
  // queued, a hydrated element has nothing left to correct.
  if (host.hasUpdated && !state?.deferredFirstRenderSeeds) host.hydratingServerShadow = false;
}

/** Schedules the one-shot post-hydration seed drain and flag release. */
export function scheduleHydrationDrain(host: HydrationHost): void {
  const state = getHydrationState(host);
  if (state.hydrationDrainScheduled) return;
  state.hydrationDrainScheduled = true;
  const generation = state.hydrationDrainGeneration;
  void host.updateComplete.then(
    () => {
      if (generation !== state.hydrationDrainGeneration) return;
      if (!host.isConnected) {
        state.hydrationDrainScheduled = false;
        return;
      }
      state.cancelHydrationTimer = scheduleOwnerRealmTask(host, () => {
        state.cancelHydrationTimer = undefined;
        if (generation !== state.hydrationDrainGeneration || !host.isConnected) return;
        state.hydrationDrainScheduled = false;
        host.hydratingServerShadow = false;
        const seeds = state.deferredFirstRenderSeeds;
        state.deferredFirstRenderSeeds = undefined;
        if (!seeds) return;
        drainHydrationSeeds(seeds);
        requestContextUpdate(host);
      });
    },
    () => {
      if (generation !== state.hydrationDrainGeneration) return;
      state.hydrationDrainScheduled = false;
      host.hydratingServerShadow = false;
      state.deferredFirstRenderSeeds = undefined;
    },
  );
}

/** Queues a browser-derived first-render seed behind the hydrating update. */
export function queueHydrationSeed(host: HydrationHost, seed: () => void): void {
  const state = getHydrationState(host);
  (state.deferredFirstRenderSeeds ??= new Set()).add(seed);
  scheduleHydrationDrain(host);
}

/** Ensures `hydratingServerShadow` releases after `firstUpdated()` even when no seed was queued. */
export function handleFirstUpdatedHydration(host: HydrationHost): void {
  const state = hydrationStates.get(host);
  if (host.hydratingServerShadow === true && !state?.hydrationDrainScheduled && host.isConnected) {
    scheduleHydrationDrain(host);
  }
}

/** Applies any buffered stale-node count, pre-load server writes, and hydration seeds. */
export function applyBufferedHydrationState(
  host: HydrationHost,
  stale: number | undefined,
  writes: readonly PendingServerDataWrite[] | undefined,
  seeds: Iterable<() => void> | undefined,
): void {
  if (stale !== undefined) recordStaleServerNodes(host, stale);
  if (writes) flushPendingServerDataWrites(host, writes);
  if (seeds) {
    for (const seed of seeds) queueHydrationSeed(host, seed);
  }
}

/**
 * Hydration adopts server text and attributes without re-checking them, so a hydrating first
 * render resolves messages and formats in the locale the server resolved. The server never sees
 * an ancestor `lang`, only the host's own `locale`/`lang` and its active locale; when the
 * inherited locale differs, the post-hydration render commits it instead of leaving the server
 * text stale.
 */
export function resolveHydratingRenderLocale(host: HydrationHost, locale: string): string {
  const server = resolveLyraServerLocale(host);
  if (server !== locale) queueHydrationSeed(host, rerenderAfterHydration);
  return server;
}
