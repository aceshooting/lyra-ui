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
  const loads: Promise<boolean>[] = [...state.pending.values()];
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
      (child) => Promise.resolve((child as Element & { updateComplete?: Promise<unknown> }).updateComplete))))
      .then(() => results.every(Boolean)));
}

const pendingLazyLoads = new WeakMap<object, Promise<unknown>>();

/** Records an active lazy-child load for `host`, to be awaited from its `getUpdateComplete()`. */
export function trackLazyChildLoad(host: object, work: Promise<unknown>): void {
  const existing = pendingLazyLoads.get(host);
  const combined = existing ? Promise.allSettled([existing, work]) : work;
  pendingLazyLoads.set(host, combined);
  void combined.finally(() => {
    if (pendingLazyLoads.get(host) === combined) pendingLazyLoads.delete(host);
  });
}

/** Triggers lazy child registration for `host`'s render root and records any active load. */
export function ensureLazyChildren(
  host: Element & { readonly renderRoot?: ParentNode | null },
  owner: string | LazyChildLoaders,
): void {
  const pending = loadLazyChildren(owner, host.renderRoot);
  if (pending) trackLazyChildLoad(host, pending);
}

const wrappedUpdatePromises = new WeakMap<Promise<boolean>, Promise<boolean>>();

/** Awaits `updateComplete` followed by any lazy child registrations started during that update.
 *  Caches the wrapper per underlying `updateComplete` promise so repeated reads of `.updateComplete`
 *  while idle preserve Promise identity. */
export function awaitLazyChildren(
  host: object,
  updateComplete: Promise<boolean>,
): Promise<boolean> {
  const existing = wrappedUpdatePromises.get(updateComplete);
  if (existing) return existing;
  const wrapped = (async () => {
    const result = await updateComplete;
    let pending = pendingLazyLoads.get(host);
    while (pending) {
      await pending;
      const next = pendingLazyLoads.get(host);
      if (next === pending) break;
      pending = next;
    }
    return result;
  })();
  wrappedUpdatePromises.set(updateComplete, wrapped);
  return wrapped;
}
