import { activeElementIn } from './active-element.js';
import {
  getLyraLocale,
  getRegisteredLyraLocaleKeys,
  getRegisteredLyraLocales,
  subscribeLyraLocale,
  subscribeLyraLocaleRegistry,
} from './localization-runtime.js';

const setSizeGetter = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const mapSizeGetter = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;

/** Cross-realm emptiness check for `Set` and `Map` values without invoking user traps. */
export function isEmptySetOrMap(value: object): boolean {
  if (value instanceof Set) return value.size === 0;
  if (value instanceof Map) return value.size === 0;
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

/** Minimal contract for connected hosts enrolled in the deferred default-English locale fast path. */
export interface DeferredLocaleHost {
  upgradeDeferredLocaleSubscription(fromActiveLocale: boolean): void;
}

const deferredLocaleHosts = new Set<DeferredLocaleHost>();
let sharedLocaleListenersInstalled = false;
let localeRegistryHasActivity = false;

/**
 * True while no global locale has been activated and no non-default locale catalog or `'en'`
 * override has been registered. While true, plain light-DOM English hosts can serve built-in
 * default strings without allocating per-host locale caches or `InheritedContextObserver` state.
 */
export function isDefaultLocaleRegistryIdle(): boolean {
  if (localeRegistryHasActivity) return false;
  if (sharedLocaleListenersInstalled) return true;
  const active =
    getLyraLocale() !== '' ||
    getRegisteredLyraLocales().length > 1 ||
    getRegisteredLyraLocaleKeys('en').length > 0;
  if (active) localeRegistryHasActivity = true;
  return !active;
}

function onLocaleRegistryActivity(fromActiveLocale: boolean): void {
  localeRegistryHasActivity = true;
  if (deferredLocaleHosts.size === 0) return;
  const snapshot = [...deferredLocaleHosts];
  deferredLocaleHosts.clear();
  for (const host of snapshot) {
    host.upgradeDeferredLocaleSubscription(fromActiveLocale);
  }
}

function ensureSharedLocaleListeners(): void {
  if (sharedLocaleListenersInstalled) return;
  sharedLocaleListenersInstalled = true;
  subscribeLyraLocale(() => onLocaleRegistryActivity(true));
  subscribeLyraLocaleRegistry(() => onLocaleRegistryActivity(false));
}

/** Registers a connected host on the shared default-English locale-activity listeners. */
export function enrollDeferredLocaleHost(host: DeferredLocaleHost): void {
  ensureSharedLocaleListeners();
  deferredLocaleHosts.add(host);
}

/** Unregisters a host when it disconnects, is adopted, or upgrades to full locale observation. */
export function removeDeferredLocaleHost(host: DeferredLocaleHost): void {
  deferredLocaleHosts.delete(host);
}

/**
 * True when `host` sits inside a shadow tree (where an outer host may carry `locale`/`lang`) or
 * has any ancestor with a non-empty `locale` or non-English `lang` attribute.
 */
export function hasNonDefaultLocaleAncestor(host: Element): boolean {
  if (typeof Node === 'undefined') return false;
  try {
    if (host.getRootNode() !== host.ownerDocument) return true;
    for (let current: Element | null = host; current; current = current.parentElement) {
      const explicitLocale = current.getAttribute('locale');
      if (explicitLocale && explicitLocale.trim() !== '') return true;
      const lang = current.getAttribute('lang');
      if (lang !== null) {
        const trimmed = lang.trim();
        if (trimmed === '') return false;
        if (trimmed.toLowerCase() !== 'en') return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}
