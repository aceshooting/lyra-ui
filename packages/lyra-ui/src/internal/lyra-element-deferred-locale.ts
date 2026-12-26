import {
  getLyraLocale,
  peekLocaleRegistry,
  subscribeLyraLocale,
  subscribeLyraLocaleRegistry,
} from './localization-runtime-core.js';
import { domParentElement } from './composed-tree.js';
import { attributeOf, isConnectedOf } from './safe-dom-read.js';

/** Minimal contract for connected hosts enrolled in the deferred default-English locale fast path. */
export interface DeferredLocaleHost {
  upgradeDeferredLocaleSubscription(fromActiveLocale: boolean): void;
}

let deferredLocaleHosts: Set<DeferredLocaleHost> | undefined;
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
  const locales = peekLocaleRegistry()?.locales;
  const active =
    getLyraLocale() !== '' ||
    [...(locales?.keys() ?? [])].some((key) => key !== 'en') ||
    Object.keys(locales?.get('en') ?? {}).length > 0;
  if (active) localeRegistryHasActivity = true;
  return !active;
}

function onLocaleRegistryActivity(fromActiveLocale: boolean): void {
  localeRegistryHasActivity = true;
  if (!deferredLocaleHosts || deferredLocaleHosts.size === 0) return;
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
  (deferredLocaleHosts ??= new Set()).add(host);
}

/** Unregisters a host when it disconnects, is adopted, or upgrades to full locale observation. */
export function removeDeferredLocaleHost(host: DeferredLocaleHost): void {
  deferredLocaleHosts?.delete(host);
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
