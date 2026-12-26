import { browserRegistry, sharedBrowserRegistry } from './browser-registry.js';
import { canonicalizeLocaleTag } from './locale-tag.js';
import { domParentElement, flattenedParentElement, ownerView } from './composed-tree.js';
import { attributeOf, isConnectedOf, ownerDocumentOf } from './safe-dom-read.js';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  isPlainDataRecord,
  readOwnDataValue,
} from './data-descriptors.js';
import type {
  LyraLocaleMeta,
  LyraLocaleStrings,
  LyraMessage,
  LyraPluralMessage,
} from './localization-types.js';

/** @internal */
export type LocaleCatalog = Readonly<LyraLocaleStrings>;

/** @internal */
export interface LocaleIdentity {
  /** Canonical public spelling (`pt-BR`) or the normalized lowercase legacy/custom spelling. */
  readonly publicTag: string;
  /** Case-insensitive registry/lookup identity. */
  readonly lookupKey: string;
  /** Whether `Intl` accepted the tag as structurally well-formed BCP-47. */
  readonly wellFormed: boolean;
  /** Whether the complete truncation chain fits the explicit work ceiling. */
  readonly candidateBounded: boolean;
  /** Whether a public storage API may retain this identity. */
  readonly storable: boolean;
}

/** @internal */
export interface HostLocaleTarget extends Element {
  requestUpdate(): unknown;
}

/** @internal */
export type HostLocaleSubscription = WeakRef<HostLocaleTarget>;

/**
 * Per-host memos for `resolveLyraLocale()`/`resolveLyraDirection()`. The
 * ancestor-chain walk (and `getComputedStyle` for direction) is a per-call
 * cost that per-row template loops multiply by hundreds within a single
 * render pass. Caching is strictly opt-in via `enableLyraLocaleCache()`
 * because a host must guarantee invalidation for the memo to stay honest —
 * arbitrary elements passed to the public resolvers get no caching.
 *
 * @internal
 */
export interface HostContextCache {
  attribute?: string | undefined;
  locale?: string | undefined;
  direction?: 'ltr' | 'rtl' | undefined;
}

/** @internal */
export interface LocaleRegistry {
  readonly locales: Map<string, LocaleCatalog>;
  readonly localePublicTags: Map<string, string>;
  readonly localeMeta: Map<string, LyraLocaleMeta>;
  readonly localeParents: Map<string, string>;
  readonly wellFormedLocales: Set<string>;
  readonly exactOnlyLocales: Set<string>;
  readonly localeCatalogRevisions: Map<string, number>;
  readonly localeCandidateCache: Map<string, readonly string[]>;
  readonly hostContextCaches: WeakMap<Element, HostContextCache>;
  readonly listeners: Set<() => void>;
  readonly registryListeners: Set<() => void>;
  readonly hostLocaleListeners: Set<HostLocaleSubscription>;
  readonly hostLocaleFinalizer: FinalizationRegistry<HostLocaleSubscription>;
  readonly ownerDocumentsWithBrowsingContext: WeakSet<Document>;
  activeLocale: string;
  catalogRevision: number;
  expandLocaleCandidates: ((identity: LocaleIdentity) => readonly string[]) | undefined;
}

export const MAX_LOCALE_CANDIDATES = 64;
export const MAX_LOCALE_PARENT_DEPTH = 32;
const MAX_LOCALE_SUBTAGS = 32;
const MAX_LOCALE_TAG_LENGTH = 255;
export const MAX_LOCALE_CACHE_ENTRIES = 256;
export const MAX_CACHEABLE_LOCALE_LENGTH = 512;
const LEGACY_LOCALE_PATTERN = /^[a-z0-9]{1,32}(?:-[a-z0-9]{1,32})*$/;

const registryKey = /* @__PURE__ */ Symbol.for('@aceshooting/lyra-ui.locale-registry.v1');
const hostContextCachesKey = /* @__PURE__ */ Symbol.for('@aceshooting/lyra-ui.host-locale-cache.v1');

type SharedLocaleWindow = Window & {
  [registryKey]?: LocaleRegistry;
  [hostContextCachesKey]?: WeakMap<Element, HostContextCache>;
};

let localHostContextCaches: WeakMap<Element, HostContextCache> | undefined;
let localRegistry: LocaleRegistry | undefined;

function hasSharedBrowserWindow(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined' && document.defaultView === window;
}

function peekHostContextCaches(): WeakMap<Element, HostContextCache> | undefined {
  if (localHostContextCaches) return localHostContextCaches;
  if (hasSharedBrowserWindow()) {
    const sharedWindow = window as SharedLocaleWindow;
    const existing = sharedWindow[hostContextCachesKey] ?? sharedWindow[registryKey]?.hostContextCaches;
    if (existing) return (localHostContextCaches = existing);
  }
  return undefined;
}

function ensureHostContextCaches(): WeakMap<Element, HostContextCache> {
  if (localHostContextCaches) return localHostContextCaches;
  if (hasSharedBrowserWindow()) {
    const sharedWindow = window as SharedLocaleWindow;
    if (sharedWindow[registryKey]?.hostContextCaches) {
      localHostContextCaches = sharedWindow[registryKey]!.hostContextCaches;
      sharedWindow[hostContextCachesKey] = localHostContextCaches;
      return localHostContextCaches;
    }
  }
  localHostContextCaches = sharedBrowserRegistry(hostContextCachesKey, () => new WeakMap<Element, HostContextCache>());
  return localHostContextCaches;
}

function createLocaleRegistry(): LocaleRegistry {
  const hostLocaleListeners = new Set<HostLocaleSubscription>();
  return {
    locales: new Map<string, LocaleCatalog>(),
    localePublicTags: new Map<string, string>(),
    localeMeta: new Map<string, LyraLocaleMeta>(),
    localeParents: new Map<string, string>(),
    wellFormedLocales: new Set<string>(),
    exactOnlyLocales: new Set<string>(),
    localeCatalogRevisions: new Map<string, number>(),
    localeCandidateCache: new Map<string, readonly string[]>(),
    hostContextCaches: ensureHostContextCaches(),
    listeners: new Set<() => void>(),
    registryListeners: new Set<() => void>(),
    hostLocaleListeners,
    hostLocaleFinalizer: new FinalizationRegistry<HostLocaleSubscription>(subscription => {
      hostLocaleListeners.delete(subscription);
    }),
    ownerDocumentsWithBrowsingContext: new WeakSet<Document>(),
    activeLocale: '',
    catalogRevision: 0,
    expandLocaleCandidates: undefined,
  };
}

/** Returns the shared locale registry when already initialized, without creating it on idle reads. */
export function peekLocaleRegistry(): LocaleRegistry | undefined {
  if (localRegistry) return localRegistry;
  if (hasSharedBrowserWindow()) {
    const existing = (window as SharedLocaleWindow)[registryKey];
    if (existing) {
      localHostContextCaches ??= existing.hostContextCaches;
      return (localRegistry = existing);
    }
  }
  return undefined;
}

/** Lazily initializes or acquires the shared locale registry on first registration, selection, or subscription. */
export function ensureLocaleRegistry(): LocaleRegistry {
  if (localRegistry) return localRegistry;
  localRegistry = browserRegistry(
    createLocaleRegistry,
    (view, create) => ((view as SharedLocaleWindow)[registryKey] ??= create()),
  );
  localHostContextCaches ??= localRegistry.hostContextCaches;
  return localRegistry;
}

/** Installs a catalog candidate-expansion runtime hook into the shared registry when present. */
export function registerLocaleCatalogRuntime(
  expandCandidates: (identity: LocaleIdentity) => readonly string[],
): LocaleRegistry {
  const registry = ensureLocaleRegistry();
  if (!registry.expandLocaleCandidates) {
    // The first catalog: every chain memoized so far was the unexpanded English-only form.
    registry.expandLocaleCandidates = expandCandidates;
    registry.localeCandidateCache.clear();
  }
  return registry;
}

const localeIdentityCache = /* @__PURE__ */ new Map<string, LocaleIdentity>();
const EMPTY_LOCALE_IDENTITY: LocaleIdentity = /* @__PURE__ */ Object.freeze({
  publicTag: '',
  lookupKey: '',
  wellFormed: false,
  candidateBounded: true,
  storable: false,
});
export const ENGLISH_ONLY_CANDIDATES: readonly string[] = /* @__PURE__ */ Object.freeze(['en']);

/** Reads a bounded LRU cache entry and refreshes recency at capacity without churn below it. */
export function getBounded<K, V>(cache: Map<K, V>, key: K): V | undefined {
  const value = cache.get(key);
  if (value !== undefined && cache.size >= MAX_LOCALE_CACHE_ENTRIES) {
    cache.delete(key);
    cache.set(key, value);
  }
  return value;
}

/** Stores a bounded LRU cache entry, evicting only the single oldest key when at capacity. */
export function cacheBounded<K, V>(cache: Map<K, V>, key: K, value: V): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_LOCALE_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

function subtagCountWithinBounds(tag: string): boolean {
  return tag.length <= MAX_LOCALE_TAG_LENGTH && tag.split('-').length <= MAX_LOCALE_SUBTAGS;
}

/**
 * Produces the single identity used by public locale APIs and internal lookup.
 *
 * Underscores remain a supported input alias. Well-formed BCP-47 goes through the platform
 * canonicalizer (`PT_BR` -> `pt-BR`, deprecated aliases included). The library historically also
 * accepted private-use-only and short opaque application/test tags that `Intl` rejects; those stay
 * supported as lowercase hyphenated identities. Over-complex invalid inherited `lang` values
 * resolve to English and are never retained by registration/active-locale storage APIs.
 */
export function localeIdentity(locale: string): LocaleIdentity {
  // Hot path: most lookups repeat an already-seen spelling, so probe before normalizing.
  const known =
    typeof locale === 'string' && locale.length <= MAX_CACHEABLE_LOCALE_LENGTH
      ? getBounded(localeIdentityCache, locale)
      : undefined;
  if (known) return known;
  const normalized =
    typeof locale === 'string' ? locale.trim().replace(/_/g, '-') : '';
  if (!normalized) return EMPTY_LOCALE_IDENTITY;
  const cached =
    normalized.length <= MAX_CACHEABLE_LOCALE_LENGTH
      ? getBounded(localeIdentityCache, normalized)
      : undefined;
  if (cached) {
    rememberLocaleSpelling(locale, normalized, cached);
    return cached;
  }

  let publicTag = normalized.toLowerCase();
  let wellFormed = false;
  try {
    const canonical = canonicalizeLocaleTag(normalized);
    if (canonical) {
      publicTag = canonical;
      wellFormed = true;
    }
  } catch {
    // Preserve the documented lowercase legacy/private identity below.
  }
  const lookupKey = publicTag.toLowerCase();
  const candidateBounded = subtagCountWithinBounds(lookupKey);
  const identity: LocaleIdentity = {
    publicTag,
    lookupKey,
    wellFormed,
    candidateBounded,
    storable:
      wellFormed || (candidateBounded && LEGACY_LOCALE_PATTERN.test(lookupKey)),
  };
  if (normalized.length <= MAX_CACHEABLE_LOCALE_LENGTH) {
    cacheBounded(localeIdentityCache, normalized, identity);
  }
  rememberLocaleSpelling(locale, normalized, identity);
  return identity;
}

/** Caches an unnormalized spelling (`' fr_FR '`) too, so its next lookup skips normalization. */
function rememberLocaleSpelling(locale: string, normalized: string, identity: LocaleIdentity): void {
  if (locale !== normalized && locale.length <= MAX_CACHEABLE_LOCALE_LENGTH) {
    cacheBounded(localeIdentityCache, locale, identity);
  }
}

export function storedLocaleIdentity(
  locale: string,
  required: boolean,
): LocaleIdentity {
  if (typeof locale !== 'string')
    throw new TypeError('A locale must be a string.');
  const identity = localeIdentity(locale);
  if (!identity.publicTag) {
    if (!required) return identity;
    throw new TypeError('A locale is required.');
  }
  if (!identity.storable) {
    throw new TypeError(
      'The locale must be BCP-47 or a bounded alphanumeric custom tag.',
    );
  }
  return identity;
}

/**
 * Canonicalizes a component-owned locale value through the shared identity path. Invalid values
 * beyond the defensive storage bounds resolve to English instead of propagating an unbounded
 * opaque tag through component state.
 *
 * @internal
 */
export function canonicalizeLyraLocale(locale: string): string {
  const identity = localeIdentity(locale);
  return identity.storable ? identity.publicTag : 'en';
}

/** Whether `key` is one of the truncation steps of `requestedKey`. */
export function isPrefixOf(key: string, requestedKey: string): boolean {
  return key === requestedKey || requestedKey.startsWith(`${key}-`);
}

/** Subscribe to locale *registry membership* changes (a new locale registered) — distinct from
 *  subscribeLyraLocale(), which fires for active-locale selection and relevant active-catalog
 *  changes. Extending an already registered catalog does not change membership and does not fire.
 *  Only a consumer that enumerates the registry (lr-locale-picker) needs this; every other
 *  component's rendered strings are unaffected by a registration for a locale it isn't using, so
 *  registerLyraLocale() must not force a global requestUpdate() on every mounted component just
 *  to reach the one picker that cares.
 *
 * All listeners in the starting snapshot receive an eligible change. If one or more callbacks
 * throw, delivery finishes and the committing register call then throws one `AggregateError`.
 */
export function subscribeLyraLocaleRegistry(listener: () => void): () => void {
  const { registryListeners } = ensureLocaleRegistry();
  registryListeners.add(listener);
  return () => registryListeners.delete(listener);
}

const MAX_CATALOG_MESSAGES = 4_096;
// Keep descriptor work bounded while giving ignored symbols, non-enumerable properties, and
// accessors their own allowance rather than letting them reduce the retained-message ceiling.
const MAX_CATALOG_PROPERTY_READS = MAX_CATALOG_MESSAGES * 2;
const MAX_MESSAGE_KEY_LENGTH = 256;
const PLURAL_CATEGORIES = /* @__PURE__ */ new Set<string>([
  'zero',
  'one',
  'two',
  'few',
  'many',
  'other',
]);
const trustedMessageRecords = /* @__PURE__ */ new WeakSet<object>();

/** Freezes a snapshot this module built and marks it safe for direct property reads. */
function trusted<T extends object>(snapshot: object): T {
  trustedMessageRecords.add(Object.freeze(snapshot));
  return snapshot as T;
}

function snapshotPluralMessage(value: unknown): LyraPluralMessage | undefined {
  if (!isPlainDataRecord(value)) return undefined;
  const snapshot = Object.create(null) as Record<string, string>;
  let count = 0;
  try {
    for (const key in value) {
      if (++count > PLURAL_CATEGORIES.size || !PLURAL_CATEGORIES.has(key))
        return undefined;
      if (!Object.prototype.hasOwnProperty.call(value, key)) return undefined;
      const entry = readOwnDataValue(value, key);
      if (typeof entry !== 'string') return undefined;
      snapshot[key] = entry;
    }
  } catch {
    return undefined;
  }
  return typeof snapshot['other'] === 'string' ? trusted(snapshot) : undefined;
}

function snapshotMessage(value: unknown): LyraMessage | undefined {
  return typeof value === 'string' ? value : snapshotPluralMessage(value);
}

export function snapshotCatalog(strings: unknown): LocaleCatalog {
  const snapshot = Object.create(null) as Record<string, LyraMessage>;
  let keys: readonly PropertyKey[] = [];
  if (isPlainDataRecord(strings)) {
    try {
      keys = Reflect.ownKeys(strings).slice(0, MAX_CATALOG_PROPERTY_READS);
    } catch {
      // An unreadable key list yields an empty catalog.
    }
  }
  let count = 0;
  for (const key of keys) {
    if (count >= MAX_CATALOG_MESSAGES) break;
    if (typeof key !== 'string' || !key || key.length > MAX_MESSAGE_KEY_LENGTH)
      continue;
    const descriptor = getOwnDataDescriptor(strings as object, key);
    if (
      descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      !descriptor.enumerable
    ) {
      continue;
    }
    count += 1;
    const message = snapshotMessage(descriptor.value);
    if (message !== undefined) snapshot[key] = message;
  }
  return trusted(snapshot);
}

export function mergeCatalogs(
  current: LocaleCatalog | undefined,
  incoming: LocaleCatalog,
): LocaleCatalog {
  return trusted(Object.assign(Object.create(null), current, incoming));
}

export function snapshotLocaleMeta(
  meta: unknown,
): Readonly<LyraLocaleMeta> | undefined {
  if (meta === undefined) return undefined;
  if (!isPlainDataRecord(meta)) return Object.freeze({});
  const snapshot: LyraLocaleMeta = {};
  const dir = readOwnDataValue(meta, 'dir');
  if (dir === 'ltr' || dir === 'rtl') snapshot.dir = dir;
  const name = readOwnDataValue(meta, 'name');
  if (typeof name === 'string') snapshot.name = name;
  return Object.freeze(snapshot);
}

/**
 * Creates the immutable, bounded per-instance `.strings` snapshot stored by {@link LyraElement}.
 * Invalid/accessor entries are omitted per key and cannot execute while rendering.
 *
 * @internal
 */
export function snapshotLyraLocaleStrings(strings: unknown): LyraLocaleStrings {
  return snapshotCatalog(strings) as LyraLocaleStrings;
}

let emptyLocaleStrings: LyraLocaleStrings | undefined;

/**
 * The one immutable empty `.strings` snapshot every element starts from; sharing it is safe because
 * it is frozen, and it spares each instance its own allocation and trusted-record entry.
 *
 * @internal
 */
export function emptyLyraLocaleStrings(): LyraLocaleStrings {
  return (emptyLocaleStrings ??= trusted<LyraLocaleStrings>(Object.create(null)));
}

const trustedDefaultCatalogs = /* @__PURE__ */ new WeakMap<object, Readonly<LyraLocaleStrings>>();

/**
 * A component class's `static readonly defaultStrings` never changes, so it is snapshotted (and so
 * trusted) once: each `localize()` then reads it directly instead of re-reading property
 * descriptors and re-freezing plural records on every lookup. A record larger than the snapshot
 * bound keeps the exact per-key reads.
 *
 * @internal Used by LyraElement for class defaults only; caller-owned defaults stay live.
 */
export function trustedLyraDefaultStrings(
  defaults: Readonly<LyraLocaleStrings>,
): Readonly<LyraLocaleStrings> {
  const known = trustedDefaultCatalogs.get(defaults);
  if (known) return known;
  let resolved = defaults;
  if (isPlainDataRecord(defaults) && !trustedMessageRecords.has(defaults)) {
    try {
      if (Reflect.ownKeys(defaults).length <= MAX_CATALOG_MESSAGES)
        resolved = snapshotCatalog(defaults) as Readonly<LyraLocaleStrings>;
    } catch {
      // A hostile record keeps the per-key reads, which contain their own failures.
    }
  }
  trustedDefaultCatalogs.set(defaults, resolved);
  return resolved;
}

export function safeMessageAt(source: unknown, key: string): LyraMessage | undefined {
  if (!isPlainDataRecord(source)) return undefined;
  if (trustedMessageRecords.has(source)) {
    return (source as Record<string, LyraMessage | undefined>)[key];
  }
  return snapshotMessage(readOwnDataValue(source, key));
}

export function deliverLocaleListeners(
  groups: readonly (readonly (() => void)[])[],
  operation: string,
): void {
  const errors: unknown[] = [];
  for (const group of groups) {
    // Each group arrives as a starting snapshot. Unsubscribing or subscribing during delivery does
    // not strand a listener that was eligible when the committed state change began.
    for (const listener of group) {
      try {
        listener();
      } catch (error) {
        errors.push(error);
      }
    }
  }
  if (errors.length > 0) {
    throw new AggregateError(
      errors,
      `${operation} committed, but ${errors.length} locale subscriber${
        errors.length === 1 ? '' : 's'
      } failed.`,
    );
  }
}

/** Remembers that a connected Lyra host's owner was once backed by a browsing context. */
export function recordLyraOwnerDocumentConnection(host: Element): void {
  const registry = peekLocaleRegistry();
  if (!registry) return;
  const doc = ownerDocumentOf(host);
  if (!doc || registry.ownerDocumentsWithBrowsingContext.has(doc)) return;
  if (ownerView(host)) registry.ownerDocumentsWithBrowsingContext.add(doc);
}

function forgetHostLocaleSubscription(
  registry: LocaleRegistry,
  subscription: HostLocaleSubscription,
): void {
  registry.hostLocaleListeners.delete(subscription);
  registry.hostLocaleFinalizer.unregister(subscription);
}

export function liveHostLocaleSubscriptions(registry: LocaleRegistry): HostLocaleTarget[] {
  const live: HostLocaleTarget[] = [];
  for (const subscription of [...registry.hostLocaleListeners]) {
    const host = subscription.deref();
    // Removing an iframe does not disconnect descendants in its content document in every engine:
    // they can retain `isConnected === true` while the document has lost its window. Prune that
    // owner explicitly, as well as ordinary disconnected/dead hosts, before taking the delivery
    // snapshot.
    const doc = host ? ownerDocumentOf(host) : null;
    if (
      !host ||
      !isConnectedOf(host) ||
      (doc !== null &&
        registry.ownerDocumentsWithBrowsingContext.has(doc) &&
        ownerView(host) === null)
    ) {
      forgetHostLocaleSubscription(registry, subscription);
      continue;
    }
    live.push(host);
  }
  return live;
}

/** Return the current page-level locale. */
export function getLyraLocale(): string {
  return peekLocaleRegistry()?.activeLocale ?? '';
}

/**
 * Resolves a `locale` argument for a standalone, host-less locale-aware utility function --
 * `formatNumber()`/`formatDate()`/`formatRelativeTime()`/`formatBytes()` (`utilities/format.ts`)
 * and `binValues()` (`components/charts/chart/histogram-bin.ts`) are among its callers. These
 * have no component host to inherit a locale from the way {@link inheritedLocale} does, so an
 * omitted, empty/whitespace, or `'auto'` value means {@link setLyraLocale}'s active locale instead
 * -- the one piece of that inheritance chain a plain function call can still observe. A
 * non-empty, non-`'auto'` value is returned unchanged and stays authoritative over the active
 * locale, exactly like an explicit argument always has.
 */
export function resolveActiveOrExplicitLocale(locale: string | undefined): string | undefined {
  const trimmed = locale?.trim();
  if (trimmed && trimmed.toLowerCase() !== 'auto') return locale;
  return peekLocaleRegistry()?.activeLocale || undefined;
}

/**
 * Subscribe to active-locale selection changes and registrations that can alter the active
 * locale's messages or direction. Unrelated catalog registrations are registry-only and do not
 * fire this channel. The returned function is safe to call repeatedly.
 *
 * Listener failures are isolated until the eligible starting snapshot has run; the mutator then
 * throws one `AggregateError` containing every callback error.
 */
export function subscribeLyraLocale(listener: () => void): () => void {
  const { listeners } = ensureLocaleRegistry();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Subscribes one component host to active changes that alter its effective locale and catalog
 * registrations reachable through that host's own document/ancestor/host candidate chain.
 *
 * @internal
 */
export function subscribeLyraLocaleForHost(host: HostLocaleTarget): () => void {
  const registry = ensureLocaleRegistry();
  recordLyraOwnerDocumentConnection(host);
  const subscription: HostLocaleSubscription = new WeakRef(host);
  registry.hostLocaleListeners.add(subscription);
  registry.hostLocaleFinalizer.register(host, subscription, subscription);
  return () => forgetHostLocaleSubscription(registry, subscription);
}

/** The locale a component host inherits (host `locale`/`lang` -> ancestors -> active -> `<html lang>` -> `'en'`). */
export function inheritedLocale(host: Element, localeAttribute = attributeOf(host, 'locale')): string {
  const activeLocale = peekLocaleRegistry()?.activeLocale ?? '';
  const lang = attributeOf(host, 'lang');
  const explicit = localeAttribute?.trim() || lang?.trim();
  if (explicit) return canonicalizeLyraLocale(explicit);
  if (lang !== null && lang.trim() === '') return activeLocale || 'en';
  const documentElement = ownerDocumentOf(host)?.documentElement;
  let parent = domParentElement(host);
  while (parent) {
    const isDocumentElement = parent === documentElement;
    const parentLang = isDocumentElement ? null : attributeOf(parent, 'lang');
    const locale = attributeOf(parent, 'locale')?.trim() || parentLang?.trim();
    if (locale) return canonicalizeLyraLocale(locale);
    if (parentLang !== null && parentLang.trim() === '') return activeLocale || 'en';
    parent = domParentElement(parent);
  }
  if (activeLocale) return activeLocale;
  const documentLocale = documentElement ? attributeOf(documentElement, 'lang')?.trim() : undefined;
  return documentLocale ? canonicalizeLyraLocale(documentLocale) : 'en';
}

/**
 * Opts a host into memoized locale/direction resolution. The host must call
 * `invalidateLyraLocaleCache()` whenever a new update cycle is scheduled and
 * on (re)connection, so a memo never outlives the render pass that produced
 * it. An ancestor `lang`/`dir` change mid-cycle is only reflected in rendered
 * output on the next update anyway, so per-cycle reuse changes nothing
 * observable.
 */
export function enableLyraLocaleCache(host: Element): void {
  const caches = ensureHostContextCaches();
  if (!caches.has(host)) caches.set(host, {});
}

/** Drops a host's memoized locale and/or direction so the next read re-resolves. */
export function invalidateLyraLocaleCache(
  host: Element,
  locale = true,
  direction = true,
): void {
  const cache = peekHostContextCaches()?.get(host);
  if (!cache) return;
  if (locale) {
    cache.attribute = undefined;
    cache.locale = undefined;
  }
  if (direction) {
    cache.direction = undefined;
  }
}

/** Resolve the locale inherited by a component host. */
export function resolveLyraLocale(host: Element): string {
  return cachedLocale(host, attributeOf(host, 'locale')?.trim() || '');
}

function cachedLocale(host: Element, localeAttribute: string): string {
  const cache = peekHostContextCaches()?.get(host);
  if (!cache) return inheritedLocale(host, localeAttribute);
  let locale = cache.locale;
  if (locale === undefined || cache.attribute !== localeAttribute) {
    locale = inheritedLocale(host, localeAttribute);
    cache.attribute = localeAttribute;
    cache.locale = locale;
  }
  return locale;
}

/**
 * The locale a server render resolves for `host`. Lit's server DOM gives an element neither
 * ancestors nor a document, so only the host's own `locale`/`lang` and the active locale reach it.
 */
export function resolveLyraServerLocale(host: Element): string {
  const explicit = host.getAttribute('locale')?.trim() || host.getAttribute('lang')?.trim();
  return explicit ? canonicalizeLyraLocale(explicit) : (peekLocaleRegistry()?.activeLocale || 'en');
}

/** Resolve a LyraElement's property-backed locale before its reflected attribute catches up. */
export function resolveLyraLocaleWithHostOverride(
  host: Element,
  localeOverride: string,
): string {
  const override = typeof localeOverride === 'string' ? localeOverride.trim() : '';
  if (override) return canonicalizeLyraLocale(override);
  return cachedLocale(host, override);
}

function inheritedDirection(host: Element): 'ltr' | 'rtl' {
  const explicit = attributeOf(host, 'dir')?.toLowerCase();
  if (explicit === 'rtl' || explicit === 'ltr') return explicit;
  const view = ownerView(host);
  if (view && isConnectedOf(host)) {
    try {
      const getComputedStyle = view.getComputedStyle;
      if (typeof getComputedStyle === 'function') {
        const computed = getComputedStyle.call(view, host).direction;
        if (computed === 'rtl' || computed === 'ltr') return computed;
      }
    } catch {
      // An incomplete/hostile owner realm still gets the explicit-attribute fallback below.
    }
  }
  let parent = flattenedParentElement(host);
  while (parent) {
    const inherited = attributeOf(parent, 'dir')?.toLowerCase();
    if (inherited === 'rtl' || inherited === 'ltr') return inherited;
    parent = flattenedParentElement(parent);
  }
  return 'ltr';
}

/** Resolve the direction inherited by a component host. */
export function resolveLyraDirection(host: Element): 'ltr' | 'rtl' {
  const cache = peekHostContextCaches()?.get(host);
  if (!cache) return inheritedDirection(host);
  let direction = cache.direction;
  if (direction === undefined) {
    direction = inheritedDirection(host);
    cache.direction = direction;
  }
  return direction;
}

/**
 * Reads a host's already-memoized locale/direction without resolving anything -- in particular,
 * without `resolveLyraDirection()`'s `getComputedStyle()` call.
 */
export function peekLyraLocale(host: Element): string | undefined {
  return peekHostContextCaches()?.get(host)?.locale;
}

/** @see peekLyraLocale */
export function peekLyraDirection(host: Element): 'ltr' | 'rtl' | undefined {
  return peekHostContextCaches()?.get(host)?.direction;
}
