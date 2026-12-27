import {
  deliverLocaleListeners,
  getLyraLocale,
  peekLocaleRegistry,
  subscribeLyraLocale,
  subscribeLyraLocaleRegistry,
} from './localization-runtime-core.js';
import { domParentElement } from './composed-tree.js';
import { attributeOf, isConnectedOf } from './safe-dom-read.js';
import { WeakList } from './weak-list.js';

/** Minimal contract for connected hosts enrolled in the deferred default-English locale fast path. */
export interface DeferredLocaleHost {
  upgradeDeferredLocaleSubscription(fromActiveLocale: boolean): void;
}

let enrolledHosts = /* @__PURE__ */ new WeakList<DeferredLocaleHost>();
let sharedLocaleListenersInstalled = false;
let localeRegistryHasActivity = false;

/**
 * True while no global locale has been activated and no locale catalog, `'en'` included,
 * has been registered. While true, plain light-DOM English hosts can serve built-in
 * default strings without allocating per-host locale caches or `InheritedContextObserver` state.
 */
export function isDefaultLocaleRegistryIdle(): boolean {
  if (localeRegistryHasActivity) return false;
  if (sharedLocaleListenersInstalled) return true;
  // An `'en'` catalog without messages counts too: extending it later notifies subscribed hosts only.
  const active = getLyraLocale() !== '' || (peekLocaleRegistry()?.locales.size ?? 0) > 0;
  if (active) localeRegistryHasActivity = true;
  return !active;
}

function onLocaleRegistryActivity(fromActiveLocale: boolean): void {
  localeRegistryHasActivity = true;
  const hosts = enrolledHosts.items();
  enrolledHosts = new WeakList();
  deliverLocaleListeners(
    [hosts.map((host) => () => host.upgradeDeferredLocaleSubscription(fromActiveLocale))],
    'Locale change',
  );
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
  enrolledHosts.add(host);
}

/** Unregisters a host when it disconnects, is adopted, or upgrades to full locale observation. */
export function removeDeferredLocaleHost(host: DeferredLocaleHost): void {
  enrolledHosts.delete(host);
}

/**
 * True when `host` or an ancestor, across shadow roots, has a non-empty `locale` or a non-English
 * `lang`, and for a detached host, whose ancestors are not known yet. While no catalog is registered a regional English resolves to the same built-in strings.
 */
export function hasNonDefaultLocaleAncestor(host: Element): boolean {
  if (typeof Node === 'undefined') return false;
  try {
    if (!isConnectedOf(host)) return true;
    for (let current: Element | null = host; current; current = domParentElement(current)) {
      const explicitLocale = attributeOf(current, 'locale');
      if (explicitLocale && explicitLocale.trim() !== '') return true;
      const lang = attributeOf(current, 'lang');
      if (lang !== null) {
        const trimmed = lang.trim();
        if (trimmed === '') return false;
        if (!/^en(?:-|$)/i.test(trimmed)) return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

/** A `locale` override is set when it carries more than whitespace. */
export function hasLocaleOverride(locale: unknown): boolean {
  return typeof locale === 'string' && locale.trim() !== '';
}
