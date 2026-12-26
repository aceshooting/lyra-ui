import { sharedBrowserRegistry } from './browser-registry.js';
import { tag } from './prefix.js';
import { DEV_DIAGNOSTICS, devWarn } from './dev-warning.js';

/** Registration imports keyed by unprefixed child tag name (`'select'`, `'date-input'`). */
export type LazyChildLoaders = Readonly<Record<string, () => Promise<unknown>>>;

interface LazyChildren {
  readonly remaining: Map<string, () => Promise<unknown>>;
  readonly pending: Map<string, Promise<boolean>>;
  readonly names: readonly string[];
  /** One selector matching any still-remaining child undefined; rebuilt when `remaining` changes. */
  selector: string | undefined;
}

const lazyChildrenRegistryKey = Symbol.for('@aceshooting/lyra-ui.lazy-children.v1');
interface LazyChildrenRegistryState {
  readonly owners: Map<string, LazyChildren>;
  readonly classOwned: WeakMap<LazyChildLoaders, LazyChildren>;
}
const { owners, classOwned } = sharedBrowserRegistry<LazyChildrenRegistryState>(
  lazyChildrenRegistryKey,
  () => ({
    owners: new Map<string, LazyChildren>(),
    classOwned: new WeakMap<LazyChildLoaders, LazyChildren>(),
  }),
);

const stateFor = (loaders: LazyChildLoaders): LazyChildren => ({
  remaining: new Map(Object.entries(loaders)),
  pending: new Map(),
  names: Object.keys(loaders),
  selector: undefined,
});

/**
 * Installs the optional child registrations a composite's default entry defers until first use.
 * The class module only names its `owner`; a lean entry that installs nothing leaves every child
 * to the consumer's own imports.
 */
export function defineLazyChildren(owner: string, loaders: LazyChildLoaders): void {
  owners.set(owner, stateFor(loaders));
}

/**
 * Starts the registration of every deferred child that `root` currently contains undefined and
 * returns a promise for those registrations and the upgraded children's first render, or
 * `undefined` when none is outstanding. `owner` is either a name installed by
 * `defineLazyChildren()` or a module-level loader record a class module owns itself (children it
 * must reach whichever entry registered it). Each child loads once per page; a failed import is
 * forgotten so the next call, from the host's next update, retries it. Nothing schedules that
 * update: a host that must recover without one awaits the result and requests it itself. The
 * returned promise never rejects, so a host's `updateComplete` stays settleable; it resolves
 * `false` when any of the awaited imports failed. A root that contains none of the remaining
 * children costs one selector query, so hosts that update often still gate the call on a cheap
 * condition for the state that renders those children.
 */
export function loadLazyChildren(
  owner: string | LazyChildLoaders,
  root: ParentNode | null | undefined,
): Promise<boolean> | undefined {
  if (!root || typeof root.querySelector !== 'function') return undefined;
  let children: LazyChildren | undefined;
  if (typeof owner === 'string') {
    children = owners.get(owner);
  } else {
    children = classOwned.get(owner);
    if (!children) classOwned.set(owner, children = stateFor(owner));
  }
  if (!children) return undefined;
  const state = children;
  // Only the children of this root: a slow import that another root waits for must not hold it up.
  const loads: Promise<boolean>[] = [];
  for (const [name, load] of state.pending) if (root.querySelector(tag(name))) loads.push(load);
  state.selector ??= Array.from(state.remaining.keys(), (name) => `${tag(name)}:not(:defined)`).join(',');
  const outstanding = state.selector !== '' && root.querySelector(state.selector) !== null;
  if (outstanding) for (const [name, load] of state.remaining) {
    if (!root.querySelector(`${tag(name)}:not(:defined)`)) continue;
    state.remaining.delete(name);
    state.selector = undefined;
    const attempt = Promise.resolve()
      .then(load)
      .then(() => true, (error: unknown) => {
        state.remaining.set(name, load);
        state.selector = undefined;
        if (DEV_DIAGNOSTICS) devWarn(`Lyra: <${tag(name)}> could not be registered; it is retried when its host next updates. ${String(error)}`);
        return false;
      })
      .finally(() => {
        state.pending.delete(name);
      });
    state.pending.set(name, attempt);
    loads.push(attempt);
  }
  if (loads.length === 0) return undefined;
  // A pending load may have been started by another root, so every caller settles its own children.
  return Promise.all(loads)
    .then((results) => Promise.all(state.names.flatMap((name) => Array.from(root.querySelectorAll(tag(name)),
      // A child whose own update failed reports that itself; its registration still succeeded.
      (child) => Promise.resolve((child as Element & { updateComplete?: Promise<unknown> }).updateComplete).catch(() => undefined))))
      .then(() => results.every(Boolean)));
}

const pendingLazyLoads = new WeakMap<object, Promise<unknown>>();

/** Records an active lazy-child load for `host`, to be awaited from its `getUpdateComplete()`. */
export function trackLazyChildLoad(host: object, work: Promise<unknown>): void {
  const existing = pendingLazyLoads.get(host);
  const combined = existing ? Promise.allSettled([existing, work]) : work;
  pendingLazyLoads.set(host, combined);
  const settled = (): void => {
    if (pendingLazyLoads.get(host) === combined) pendingLazyLoads.delete(host);
  };
  combined.then(settled, settled);
}

type LazyChildHost = Element & { readonly renderRoot?: ParentNode | null };

/** Owners whose missing child was announced; one failed import concerns every host of the page. */
const announcedFailures = new Set<string | LazyChildLoaders>();
/** A live region needs this long between mounting and its first text, or a reader can miss it. */
const LIVE_REGION_SETTLE_MS = 100;

/**
 * Says that a part is missing, for hosts without a notice of their own (`LazyPartFailures`). The
 * undefined child is the source, so one inside closed content stays silent until it is wanted.
 */
async function announceMissingChild(host: LazyChildHost, owner: string | LazyChildLoaders): Promise<void> {
  const missing = (): Element | null => {
    const names = typeof owner === 'string' ? owners.get(owner)?.names : Object.keys(owner);
    return (host.isConnected && names?.length && host.renderRoot?.querySelector(names.map((name) => `${tag(name)}:not(:defined)`).join(','))) || null;
  };
  // On demand: most hosts carry the announcer already, and the others keep their size.
  const { acquireAnnouncementSink } = await import('./announcer.js');
  const source = missing();
  if (!source || announcedFailures.has(owner)) return;
  const sink = acquireAnnouncementSink('assertive', { document: host.ownerDocument, source });
  setTimeout(() => {
    const text = (host as unknown as { localize?(key: string): string }).localize?.('agentQuestionFormLoadFailed') ?? '';
    if (missing() === source && !announcedFailures.has(owner) && sink.announce(text)) announcedFailures.add(owner);
    // The message stays readable for its own lifetime.
    setTimeout(() => { sink.release(); }, sink.messageTtlMs);
  }, LIVE_REGION_SETTLE_MS);
}

/**
 * Triggers lazy child registration for `host`'s render root and records any active load. A child
 * that cannot be loaded is announced once, until it loads.
 */
export function ensureLazyChildren(
  host: LazyChildHost,
  owner: string | LazyChildLoaders,
): void {
  const pending = loadLazyChildren(owner, host.renderRoot);
  if (!pending) return;
  trackLazyChildLoad(host, pending);
  void pending.then((loaded) => {
    if (loaded) announcedFailures.delete(owner);
    else if (!announcedFailures.has(owner)) return announceMissingChild(host, owner);
    return undefined;
  }).catch(() => { /* The announcer is missing as well. */ });
}

const wrappedUpdatePromises = new WeakMap<Promise<boolean>, { promise: Promise<boolean>; settled: boolean }>();

/** Awaits `updateComplete` followed by any lazy child registrations started during that update.
 *  Caches the wrapper per underlying `updateComplete` promise so repeated reads of `.updateComplete`
 *  while idle preserve Promise identity; a load tracked after the wrapper settled replaces it. */
export function awaitLazyChildren(
  host: object,
  updateComplete: Promise<boolean>,
): Promise<boolean> {
  const existing = wrappedUpdatePromises.get(updateComplete);
  if (existing && !(existing.settled && pendingLazyLoads.has(host))) return existing.promise;
  const entry = { settled: false } as { promise: Promise<boolean>; settled: boolean };
  entry.promise = (async () => {
    const result = await updateComplete;
    let pending = pendingLazyLoads.get(host);
    while (pending) {
      // The code that started the load handles its failure; `updateComplete` only waits for it.
      await pending.catch(() => undefined);
      const next = pendingLazyLoads.get(host);
      if (next === pending) break;
      pending = next;
    }
    entry.settled = true;
    return result;
  })();
  wrappedUpdatePromises.set(updateComplete, entry);
  return entry.promise;
}
