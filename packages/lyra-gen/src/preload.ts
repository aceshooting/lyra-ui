import type { LyraGenCatalog } from './types.js';

type ComponentLoader = () => Promise<unknown>;

/** Preloads still in flight, shared with any view that needs the same module meanwhile. */
const preloading = new WeakMap<ComponentLoader, Promise<unknown>>();
/** Loaders a preload completed; neither a later preload nor a view calls them again. */
const warmed = new WeakSet<ComponentLoader>();

/**
 * Loads a catalog component for `lr-gen-view`: shares in-flight loads across concurrent views and
 * `preloadCatalog()`, and reuses modules already warmed by `preloadCatalog()` or a connected view.
 * A rejected load is forgotten so the next caller retries; a synchronous throw becomes a rejection.
 */
export function loadCatalogComponent(load: ComponentLoader): Promise<unknown> {
  return startLoad(load, false);
}

/** Mark a loader warmed after a connected view verified its component registration. */
export function markCatalogComponentWarmed(load: ComponentLoader): void {
  warmed.add(load);
}

/** Runs one load, deduplicated while in flight; when `warmOnResolve` is true, successful loads stay warmed. */
function startLoad(load: ComponentLoader, warmOnResolve: boolean): Promise<unknown> {
  if (warmed.has(load)) return Promise.resolve();
  const existing = preloading.get(load);
  if (existing) {
    if (warmOnResolve) existing.then(() => { warmed.add(load); }, () => {});
    return existing;
  }
  const pending = Promise.resolve().then(load);
  preloading.set(load, pending);
  const settle = (): void => { if (preloading.get(load) === pending) preloading.delete(load); };
  pending.then(() => { if (warmOnResolve) warmed.add(load); settle(); }, settle);
  return pending;
}

/** Runs one preload, deduplicated; a rejected preload is forgotten so the next caller retries. */
function preload(load: ComponentLoader): Promise<unknown> {
  return startLoad(load, true);
}

/** A role whose module failed to load, with the loader's rejection reason. */
export interface LyraGenPreloadFailure {
  readonly role: string;
  readonly error: unknown;
}

/** Outcome of `preloadCatalog()`; roles appear in the order requested. */
export interface LyraGenPreloadResult {
  /** Selected roles whose module is now loaded, including roles that declare no loader. */
  readonly loaded: readonly string[];
  /** Selected roles whose loader rejected or threw. A later preload or render retries them. */
  readonly failed: readonly LyraGenPreloadFailure[];
  /** Requested role names the catalog does not define; they are ignored. */
  readonly unknown: readonly string[];
}

/**
 * Warms the lazy component modules a trusted catalog declares through each role's `load()`, for
 * every role or only `roles`, so they are fetched before (or while) the first generated view
 * arrives. A loader that succeeded is not called again, by a later preload or by `lr-gen-view`, and
 * a view that needs a module still preloading shares that load, so nothing loads twice; calling it
 * repeatedly, or before any view connects, is safe. The returned promise never rejects: failures
 * are reported in `failed` and are not remembered, so the next preload or render retries them.
 */
export async function preloadCatalog(catalog: LyraGenCatalog, roles?: readonly string[]): Promise<LyraGenPreloadResult> {
  const outcomes: { readonly role: string; error?: { readonly reason: unknown } }[] = [];
  const unknown: string[] = [];
  try {
    const components = catalog.components;
    const work: Promise<void>[] = [];
    for (const role of roles === undefined ? Object.keys(components) : new Set(roles)) {
      if (typeof role !== 'string' || !Object.hasOwn(components, role)) { unknown.push(String(role)); continue; }
      const outcome: (typeof outcomes)[number] = { role };
      outcomes.push(outcome);
      const load = components[role]!.load;
      if (typeof load === 'function') work.push(preload(load).then(() => undefined, (reason: unknown) => { outcome.error = { reason }; }));
    }
    await Promise.all(work);
  } catch (reason) {
    // A malformed catalog still settles; nothing more can be loaded from it.
    outcomes.push({ role: '', error: { reason } });
  }
  return {
    loaded: outcomes.filter(outcome => !outcome.error).map(outcome => outcome.role),
    failed: outcomes.flatMap(outcome => outcome.error ? [{ role: outcome.role, error: outcome.error.reason }] : []),
    unknown,
  };
}
