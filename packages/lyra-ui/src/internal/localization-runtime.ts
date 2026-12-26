import { browserRegistry } from './browser-registry.js';
import { canonicalizeLocaleTag } from './locale-tag.js';
import { warnLocaleFallback } from './dev-warning.js';
import { DEV_DIAGNOSTICS } from './dev-mode-attribute-warning.js';
import { domParentElement, flattenedParentElement, ownerView } from './composed-tree.js';
import { attributeOf, isConnectedOf, ownerDocumentOf } from './safe-dom-read.js';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  isPlainDataRecord,
  readOwnDataValue,
} from './data-descriptors.js';
import { getDefaultPluralRules, getMessageNumberFormat } from './intl-cache.js';
import type {
  LyraLocaleDirection,
  LyraLocaleMeta,
  LyraLocaleStrings,
  LyraMessage,
  LyraPluralCategory,
  LyraPluralMessage,
} from './localization-types.js';
import { requestContextUpdate } from './context-update.js';

type LocaleCatalog = Readonly<LyraLocaleStrings>;

interface LocaleIdentity {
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

interface HostLocaleTarget extends Element {
  requestUpdate(): unknown;
}

type HostLocaleSubscription = WeakRef<HostLocaleTarget>;

const MAX_LOCALE_CANDIDATES = 64;
const MAX_LOCALE_PARENT_DEPTH = 32;
const MAX_LOCALE_SUBTAGS = 32;
const MAX_LOCALE_TAG_LENGTH = 255;
const MAX_LOCALE_CACHE_ENTRIES = 128;
const MAX_CACHEABLE_LOCALE_LENGTH = 512;
const LEGACY_LOCALE_PATTERN = /^[a-z0-9]{1,32}(?:-[a-z0-9]{1,32})*$/;

function createLocaleRegistry() {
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
    hostContextCaches: new WeakMap<Element, HostContextCache>(),
    listeners: new Set<() => void>(),
    registryListeners: new Set<() => void>(),
    hostLocaleListeners,
    hostLocaleFinalizer: new FinalizationRegistry<HostLocaleSubscription>(subscription => {
      hostLocaleListeners.delete(subscription);
    }),
    ownerDocumentsWithBrowsingContext: new WeakSet<Document>(),
    activeLocale: '',
    catalogRevision: 0,
    expandLocaleCandidates: undefined as ((identity: LocaleIdentity) => readonly string[]) | undefined,
  };
}

const registryKey = Symbol.for('@aceshooting/lyra-ui.locale-registry.v1');
declare global {
  interface Window {
    [registryKey]?: ReturnType<typeof createLocaleRegistry>;
  }
}
const registry = browserRegistry(createLocaleRegistry, (view, create) => view[registryKey] ??= create());
const {
  locales, localePublicTags, localeMeta, localeParents, wellFormedLocales, exactOnlyLocales,
  localeCatalogRevisions, localeCandidateCache, hostContextCaches, listeners, registryListeners,
  hostLocaleListeners, hostLocaleFinalizer, ownerDocumentsWithBrowsingContext,
} = registry;

const localeIdentityCache = new Map<string, LocaleIdentity>();
const EMPTY_LOCALE_IDENTITY: LocaleIdentity = Object.freeze({
  publicTag: '',
  lookupKey: '',
  wellFormed: false,
  candidateBounded: true,
  storable: false,
});
const ENGLISH_ONLY_CANDIDATES: readonly string[] = Object.freeze(['en']);

function cacheBounded<K, V>(cache: Map<K, V>, key: K, value: V): void {
  if (cache.size >= MAX_LOCALE_CACHE_ENTRIES) cache.clear();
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
function localeIdentity(locale: string): LocaleIdentity {
  // Hot path: most lookups repeat an already-seen spelling, so probe before normalizing.
  const known =
    typeof locale === 'string' && locale.length <= MAX_CACHEABLE_LOCALE_LENGTH
      ? localeIdentityCache.get(locale)
      : undefined;
  if (known) return known;
  const normalized =
    typeof locale === 'string' ? locale.trim().replace(/_/g, '-') : '';
  if (!normalized) return EMPTY_LOCALE_IDENTITY;
  const cached =
    normalized.length <= MAX_CACHEABLE_LOCALE_LENGTH
      ? localeIdentityCache.get(normalized)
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

function storedLocaleIdentity(
  locale: string,
  required: boolean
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
      'The locale must be BCP-47 or a bounded alphanumeric custom tag.'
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

// Likely subtags are static per tag, so registration never invalidates this memo.
const likelySubtagsCache = new Map<string, string[]>();

/** The lowercase CLDR likely `[script, region]` of a lookup key via `Intl.Locale#maximize()`;
 *  `''` when unknown (including the uncoded `Zzzz` script). A missing or throwing `Intl.Locale`
 *  yields unknowns and is not cached. */
function likelySubtags(key: string): string[] {
  let likely = likelySubtagsCache.get(key);
  if (!likely) {
    try {
      const { script = '', region = '' } = new Intl.Locale(key).maximize();
      likely = [script === 'Zzzz' ? '' : script.toLowerCase(), region.toLowerCase()];
    } catch {
      return ['', ''];
    }
    if (key.length <= MAX_CACHEABLE_LOCALE_LENGTH) cacheBounded(likelySubtagsCache, key, likely);
  }
  return likely;
}

/**
 * Every registered catalog whose *base language* matches `subtags[0]` but which is not itself a
 * step of the requested tag's truncation chain — the reverse direction of BCP-47 lookup, and the
 * only way `lang="zh"` can reach a `zh-CN`-only catalog.
 *
 * Ordering is deterministic and independent of registration order:
 *
 *   1. **Same likely script** (explicit subtag, else `Intl.Locale#maximize()`): `zh-HK`, `zh-MO`
 *      and `zh-Hant-CN` reach `zh-TW`; `zh`, `zh-SG` and `zh-Hans-HK` reach `zh-CN`. An unknown
 *      script on either side never matches.
 *   2. **Same likely region**, so a region-less tag reaches its CLDR default: bare `pt` -> `pt-BR`.
 *   3. **Most shared subtags**, counting each occurrence (`pt-AO` -> `pt-PT`, `qaa-Hant-TW` ->
 *      `qaa-TW`).
 *   4. **Alphabetical**, as a stable tie-break.
 */
function regionalFallbacks(
  requestedKey: string,
  subtags: readonly string[],
  limit: number
): string[] {
  if (limit <= 0) return [];
  const language = subtags[0]!;
  const siblings = [...locales.keys()].filter(
    (key) =>
      wellFormedLocales.has(key) &&
      !exactOnlyLocales.has(key) &&
      isPrefixOf(language, key) &&
      !isPrefixOf(key, requestedKey)
  );
  if (siblings.length < 2) return siblings;
  const requestedSubtags = new Set(subtags);
  const [script, region] = likelySubtags(requestedKey);
  const rank = (key: string): number => {
    const [keyScript, keyRegion] = likelySubtags(key);
    return (
      (script && keyScript === script ? 1e4 : 0) +
      (region && keyRegion === region ? 1e3 : 0) +
      key.split('-').filter((subtag) => requestedSubtags.has(subtag)).length
    );
  };
  return siblings
    .map((key) => [rank(key), key] as const)
    .sort(([a, x], [b, y]) => b - a || (x < y ? -1 : x > y ? 1 : 0))
    .slice(0, limit)
    .map(([, key]) => key);
}

/**
 * The `language-script` step a script-less request implies, when CLDR likely subtags give the
 * request a different script than its bare language: `sr-ME` (`sr-Latn-ME`) implies `sr-latn`,
 * because bare `sr` is Cyrillic. Inserted ahead of the bare language in the truncation walk, so a
 * registered script catalog wins over the base catalog written in the other script. `undefined`
 * when the request names its own script, when the scripts agree (`sr-RS`, `zh-SG`), or when the
 * likely-subtags data is unavailable.
 */
function impliedScriptStep(requestedKey: string, subtags: readonly string[]): string | undefined {
  const language = subtags[0]!;
  // An explicit script subtag (four letters, directly after the language) is never second-guessed.
  if (subtags.length < 2 || /^[a-z]{4}$/.test(subtags[1]!)) return undefined;
  const [script] = likelySubtags(requestedKey);
  const [languageScript] = likelySubtags(language);
  return script && languageScript && script !== languageScript ? `${language}-${script}` : undefined;
}

/** Whether `key` is one of the truncation steps of `requestedKey`. */
function isPrefixOf(key: string, requestedKey: string): boolean {
  return key === requestedKey || requestedKey.startsWith(`${key}-`);
}

/**
 * The ordered lookup chain for a locale tag, terminating at `'en'` (the built-in catalog, always
 * available through the caller-provided default catalog).
 *
 * The chain is the full BCP-47 truncation walk, most specific first —
 * `zh-Hans-CN` → `zh-Hans` → `zh` — followed by {@link regionalFallbacks}. Truncation comes first
 * so an exactly-matching catalog always wins over a sibling region: with both `zh` and `zh-CN`
 * registered, `zh-Hans-CN` resolves to `zh`. A script-less tag whose likely script differs from its
 * bare language's walks its implied script first ({@link impliedScriptStep}): `sr-ME` → `sr-Latn`
 * → `sr`, so Montenegrin Serbian reaches the Latin catalog while `sr-RS` reaches Cyrillic `sr`.
 *
 * Both halves matter in practice, because the shipped catalogs are a mix: `fa` and `he` are base
 * tags reached from `fa-IR`/`he-IL` by truncation, while the Portuguese (`pt-BR`, `pt-PT`) and
 * Chinese (`zh-CN`, `zh-TW`) catalogs are regional-only and reachable from `pt`/`zh` only through
 * the fallback half.
 *
 * The expansion is installed by the first registration. Until a catalog exists every message
 * resolves through the caller-supplied English defaults, so only the primary tag matters (message
 * number formats read it; the English text takes English plural rules); an application that never
 * registers a locale ships neither the likely-subtags ranking nor the parent walk.
 */
function localeCandidates(locale: string): readonly string[] {
  const identity = localeIdentity(locale);
  const normalized = identity.lookupKey;
  if (!normalized) return ENGLISH_ONLY_CANDIDATES;
  const cacheable = normalized.length <= MAX_CACHEABLE_LOCALE_LENGTH;
  const cached = cacheable ? localeCandidateCache.get(normalized) : undefined;
  if (cached) return cached;
  const candidates = registry.expandLocaleCandidates
    ? registry.expandLocaleCandidates(identity)
    : normalized === 'en' || !(identity.wellFormed || identity.candidateBounded)
    ? ENGLISH_ONLY_CANDIDATES
    : Object.freeze([normalized, 'en']);
  if (cacheable) cacheBounded(localeCandidateCache, normalized, candidates);
  return candidates;
}

/** The complete candidate chain once at least one catalog has been registered. */
function expandedLocaleCandidates(identity: LocaleIdentity): readonly string[] {
  const normalized = identity.lookupKey;
  const candidates: string[] = [];
  if (identity.wellFormed || identity.candidateBounded)
    candidates.push(normalized);
  if (identity.candidateBounded) {
    // Boundary indexes avoid rebuilding each prefix through `slice(...).join('-')`. The number and
    // aggregate size of retained prefixes are bounded before this walk begins.
    for (let index = normalized.length - 1; index > 0; index -= 1) {
      if (normalized.charCodeAt(index) === 45)
        candidates.push(normalized.slice(0, index));
    }
    if (identity.wellFormed) {
      const subtags = normalized.split('-');
      const scriptStep = impliedScriptStep(normalized, subtags);
      // The bare language is always the last truncation step; its implied script goes just before it.
      if (scriptStep) candidates.splice(candidates.length - 1, 0, scriptStep);
      candidates.push(...regionalFallbacks(normalized, subtags, MAX_LOCALE_CANDIDATES - candidates.length - 1));
    }
  } else if (identity.wellFormed) {
    // Valid tags are never rejected for exceeding the defensive malformed-input ceiling. Retain
    // their exact identity and base-language fallback without materializing an unbounded ladder.
    const separator = normalized.indexOf('-');
    if (separator > 0) candidates.push(normalized.slice(0, separator));
  }
  const expanded = new Set<string>();
  for (const candidate of candidates) {
    let current: string | undefined = candidate;
    while (current && !expanded.has(current) && expanded.size < MAX_LOCALE_CANDIDATES - 1) {
      expanded.add(current);
      current = localeParents.get(current);
    }
  }
  expanded.add('en');
  return Object.freeze([...expanded]);
}

/**
 * A bounded signature of every catalog currently reachable from `locale`. Registration revisions
 * are globally unique, so the signature also detects candidate insertion, removal, and reordering
 * without making an unrelated locale registration dirty every localized host.
 *
 * @internal
 */
export function lyraLocaleCatalogVersion(locale: string): string {
  // Unregistered candidates contribute nothing to resolved messages, so only registered revisions
  // are listed; the signature is therefore independent of whether the chain has been expanded yet.
  let version = '';
  for (const candidate of localeCandidates(locale)) {
    const revision = localeCatalogRevisions.get(candidate);
    if (revision) version += `${revision},`;
  }
  return version;
}

/** Every locale with registered strings, plus 'en' (always available via DEFAULT_STRINGS even
 *  with no explicit registerLyraLocale('en', ...) call), in canonical public BCP-47 spelling,
 *  sorted and deduped by case-insensitive lookup identity. */
export function getRegisteredLyraLocales(): readonly string[] {
  const keys = new Set(['en', ...localePublicTags.values()]);
  return Object.freeze([...keys].sort());
}

const NO_REGISTERED_LOCALE_KEYS: readonly string[] = Object.freeze([]);

/**
 * A frozen snapshot of exactly the keys `locale`'s own registered catalog carries — no BCP-47
 * fallback-chain widening and no merge with the built-in English defaults. This answers "what has
 * this locale actually been given", distinct from {@link getRegisteredLyraLocales}, which reports
 * registry *membership* (which tags exist) rather than catalog *content* (what keys a tag's own
 * catalog holds). Lets a consumer measure a locale's own translation coverage — for example diffing
 * the result's length against `Object.keys(LYRA_DEFAULT_STRINGS).length` — without a silent
 * English-fallback merge making a partial catalog look complete.
 *
 * An unregistered locale, including `'en'` when it was never itself passed to
 * {@link registerLyraLocale}, returns an empty snapshot: `'en'` is implicitly available through the
 * caller-supplied English defaults rather than through an entry in the registry this reads.
 */
export function getRegisteredLyraLocaleKeys(locale: string): readonly string[] {
  const identity = localeIdentity(locale);
  if (!identity.lookupKey) return NO_REGISTERED_LOCALE_KEYS;
  const catalog = locales.get(identity.lookupKey);
  return catalog ? Object.freeze(Object.keys(catalog)) : NO_REGISTERED_LOCALE_KEYS;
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
  registryListeners.add(listener);
  return () => registryListeners.delete(listener);
}

const MAX_CATALOG_MESSAGES = 4_096;
// Keep descriptor work bounded while giving ignored symbols, non-enumerable properties, and
// accessors their own allowance rather than letting them reduce the retained-message ceiling.
const MAX_CATALOG_PROPERTY_READS = MAX_CATALOG_MESSAGES * 2;
const MAX_MESSAGE_KEY_LENGTH = 256;
const PLURAL_CATEGORIES = new Set<string>([
  'zero',
  'one',
  'two',
  'few',
  'many',
  'other',
]);
const trustedMessageRecords = new WeakSet<object>();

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

function snapshotCatalog(strings: unknown): LocaleCatalog {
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

function mergeCatalogs(
  current: LocaleCatalog | undefined,
  incoming: LocaleCatalog
): LocaleCatalog {
  return trusted(Object.assign(Object.create(null), current, incoming));
}

function snapshotLocaleMeta(
  meta: unknown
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
  return (emptyLocaleStrings ??= snapshotLyraLocaleStrings({}));
}

const trustedDefaultCatalogs = new WeakMap<object, Readonly<LyraLocaleStrings>>();

/**
 * A component class's `static readonly defaultStrings` never changes, so it is snapshotted (and so
 * trusted) once: each `localize()` then reads it directly instead of re-reading property
 * descriptors and re-freezing plural records on every lookup. A record larger than the snapshot
 * bound keeps the exact per-key reads.
 *
 * @internal Used by LyraElement for class defaults only; caller-owned defaults stay live.
 */
export function trustedLyraDefaultStrings(
  defaults: Readonly<LyraLocaleStrings>
): Readonly<LyraLocaleStrings> {
  const known = trustedDefaultCatalogs.get(defaults);
  if (known) return known;
  let trusted = defaults;
  if (isPlainDataRecord(defaults) && !trustedMessageRecords.has(defaults)) {
    try {
      if (Reflect.ownKeys(defaults).length <= MAX_CATALOG_MESSAGES)
        trusted = snapshotCatalog(defaults) as Readonly<LyraLocaleStrings>;
    } catch {
      // A hostile record keeps the per-key reads, which contain their own failures.
    }
  }
  trustedDefaultCatalogs.set(defaults, trusted);
  return trusted;
}

function safeMessageAt(source: unknown, key: string): LyraMessage | undefined {
  if (!isPlainDataRecord(source)) return undefined;
  if (trustedMessageRecords.has(source)) {
    return (source as Record<string, LyraMessage | undefined>)[key];
  }
  return snapshotMessage(readOwnDataValue(source, key));
}

function deliverLocaleListeners(
  groups: readonly (readonly (() => void)[])[],
  operation: string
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
      } failed.`
    );
  }
}

function localeUsesCatalog(locale: string, lookupKey: string): boolean {
  return localeCandidates(locale).includes(lookupKey);
}

/** Remembers that a connected Lyra host's owner was once backed by a browsing context. */
export function recordLyraOwnerDocumentConnection(host: Element): void {
  const doc = ownerDocumentOf(host);
  if (!doc || ownerDocumentsWithBrowsingContext.has(doc)) return;
  if (ownerView(host)) ownerDocumentsWithBrowsingContext.add(doc);
}

function forgetHostLocaleSubscription(
  subscription: HostLocaleSubscription
): void {
  hostLocaleListeners.delete(subscription);
  hostLocaleFinalizer.unregister(subscription);
}

function liveHostLocaleSubscriptions(): HostLocaleTarget[] {
  const live: HostLocaleTarget[] = [];
  for (const subscription of [...hostLocaleListeners]) {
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
        ownerDocumentsWithBrowsingContext.has(doc) &&
        ownerView(host) === null)
    ) {
      forgetHostLocaleSubscription(subscription);
      continue;
    }
    live.push(host);
  }
  return live;
}

/**
 * Register or extend messages for a locale.
 *
 * Well-formed tags use their canonical BCP-47 spelling publicly while lookup remains
 * case-insensitive; `_` is accepted as an input separator. Bounded legacy/private application tags
 * remain accepted in normalized lowercase. Structurally invalid over-complex storage tags throw.
 *
 * `strings` is read as a bounded snapshot of at most 4,096 own enumerable data properties. Plain
 * strings and plain CLDR plural records with a data-string `other` are cloned and frozen. Invalid
 * or accessor-backed entries are ignored per key, so they neither execute nor replace that key's
 * last valid value; valid siblings still merge.
 *
 * `meta` is optional and merged the same way `strings` is, so a later two-argument call adding
 * messages never drops metadata a previous call declared (and vice versa). Passing it is the only
 * way the library can answer {@link getLyraLocaleDirection} for a locale whose direction the
 * runtime's `Intl` cannot report. Subscriber failures are reported as an `AggregateError` only
 * after the catalog and every eligible listener delivery have completed.
 */
function registerLocale(
  locale: string,
  strings: LyraLocaleStrings,
  meta: LyraLocaleMeta | undefined,
  exactOnly: boolean,
  parentKey?: string
): void {
  const identity = storedLocaleIdentity(locale, true);
  const key = identity.lookupKey;
  const incomingStrings = snapshotCatalog(strings);
  const incomingMeta = snapshotLocaleMeta(meta);
  // Snapshot proxy traps may reenter registration, so validate against the final graph only
  // after all caller-owned values have been read and immediately before the first mutation.
  if (parentKey !== undefined) validateLocaleParent(key, parentKey);
  if (!registry.expandLocaleCandidates) {
    // The first catalog: every chain memoized so far was the unexpanded English-only form.
    registry.expandLocaleCandidates = expandedLocaleCandidates;
    localeCandidateCache.clear();
  }
  const isNewLocale = !locales.has(key);
  const candidateTopologyChanged =
    isNewLocale ||
    (parentKey !== undefined && localeParents.get(key) !== parentKey) ||
    (exactOnly && !exactOnlyLocales.has(key)) ||
    (identity.wellFormed && !wellFormedLocales.has(key));
  const previouslyAffectedActive = candidateTopologyChanged && registry.activeLocale !== '' &&
    localeUsesCatalog(registry.activeLocale, key);
  const previouslyAffectedHosts = new Set(candidateTopologyChanged
    ? liveHostLocaleSubscriptions().filter((host) => localeUsesCatalog(inheritedLocale(host), key))
    : []);
  // Exact-only is an identity of the registered locale tag, not of one catalog write. A later
  // public registration may extend a pseudo catalog, but must never turn that tag into a reverse
  // fallback for its ordinary base language.
  if (exactOnly) exactOnlyLocales.add(key);
  if (parentKey !== undefined) localeParents.set(key, parentKey);
  if (identity.wellFormed) wellFormedLocales.add(key);
  locales.set(key, mergeCatalogs(locales.get(key), incomingStrings));
  localePublicTags.set(key, identity.publicTag);
  if (incomingMeta) {
    localeMeta.set(
      key,
      Object.freeze({ ...(localeMeta.get(key) ?? {}), ...incomingMeta })
    );
  }
  localeCatalogRevisions.set(key, ++registry.catalogRevision);
  // New membership or a changed exact-only identity can alter a regional fallback chain. Extending
  // an existing catalog changes messages/metadata but not candidate topology, so keep those hot
  // memoized chains intact.
  if (candidateTopologyChanged) {
    localeCandidateCache.clear();
  }

  const activeSnapshot =
    previouslyAffectedActive || (registry.activeLocale && localeUsesCatalog(registry.activeLocale, key)) ? [...listeners] : [];
  const hostSnapshot = liveHostLocaleSubscriptions()
    .filter((host) => previouslyAffectedHosts.has(host) || localeUsesCatalog(inheritedLocale(host), key))
    .map(
      (host) =>
        () =>
          requestContextUpdate(host)
    );
  const registrySnapshot = isNewLocale ? [...registryListeners] : [];
  deliverLocaleListeners(
    [activeSnapshot, hostSnapshot, registrySnapshot],
    `registerLyraLocale(${JSON.stringify(identity.publicTag)})`
  );
}

export function registerLyraLocale(
  locale: string,
  strings: LyraLocaleStrings,
  meta?: LyraLocaleMeta
): void {
  registerLocale(locale, strings, meta, false);
}

function validateLocaleParent(childKey: string, parentKey: string): void {
  for (const origin of new Set([childKey, ...localeParents.keys()])) {
    const visited = new Set<string>();
    let current: string | undefined = origin;
    let depth = 0;
    while (current) {
      if (visited.has(current)) throw new TypeError('Locale parent relationships must not contain cycles.');
      visited.add(current);
      current = current === childKey ? parentKey : localeParents.get(current);
      if (current && ++depth > MAX_LOCALE_PARENT_DEPTH)
        throw new TypeError('Locale parent chains must not exceed 32 edges.');
    }
  }
}

/**
 * Register only a regional catalog's authored differences and its explicit parent locale.
 * Parent messages and direction are resolved live, including parents registered later. Ordinary
 * registerLyraLocale() calls may extend this catalog without discarding its parent relationship.
 * Delta catalogs never become reverse regional fallbacks for a different locale. Invalid parent
 * cycles or chains deeper than 32 edges throw before any catalog or relationship is changed.
 */
export function registerLyraLocaleDelta(
  locale: string,
  parent: string,
  strings: LyraLocaleStrings,
  meta?: LyraLocaleMeta
): void {
  const parentKey = storedLocaleIdentity(parent, true).lookupKey;
  registerLocale(locale, strings, meta, true, parentKey);
}

/**
 * Registers a catalog that is reachable only through its exact/truncation lookup chain, never as
 * a reverse regional fallback for another tag sharing its base language.
 *
 * @internal
 */
export function registerLyraExactLocale(
  locale: string,
  strings: LyraLocaleStrings,
  meta?: LyraLocaleMeta
): void {
  registerLocale(locale, strings, meta, true);
}

/**
 * The writing direction to use for `locale`, as an application would put in `dir`.
 *
 * Resolution order, stopping at the first answer:
 *
 *   1. A `dir` declared by {@link registerLyraLocale}'s `meta` argument, walked through the same
 *      candidate chain messages use — so `ar-EG` inherits the `ar` catalog's declaration.
 *   2. `Intl.Locale`'s text-info surface, which is feature-detected rather than assumed: it is
 *      spelled as a `textInfo` accessor in some engines, a `getTextInfo()` method in others, and
 *      is absent in older ones. A structurally invalid tag throws here and is caught.
 *   3. `'ltr'`, the platform default.
 *
 * This never *applies* a direction. Components read the inherited `dir` cascade and no component
 * forces one from `lang`; this is the lookup an application needs to set `dir` itself.
 */
export function getLyraLocaleDirection(locale: string): LyraLocaleDirection {
  const identity = localeIdentity(locale);
  if (!identity.publicTag) return 'ltr';
  const key = identity.lookupKey;
  const candidates = localeCandidates(identity.publicTag);
  // English terminates every chain as the message fallback; its declared direction belongs only to
  // English itself and to a locale registered with English as an explicit parent.
  let englishReached = isPrefixOf('en', key);
  for (const candidate of candidates) {
    if (candidate === 'en' && !englishReached) continue;
    const declared = localeMeta.get(candidate)?.dir;
    if (declared) return declared;
    if (localeParents.get(candidate) === 'en') englishReached = true;
  }
  const intlCandidate = firstIntlCandidate(candidates, key);
  if (!intlCandidate) return 'ltr';
  try {
    const resolved = new Intl.Locale(intlCandidate) as LocaleWithTextInfo;
    const direction =
      resolved.textInfo?.direction ?? resolved.getTextInfo?.().direction;
    return direction === 'rtl' ? 'rtl' : 'ltr';
  } catch {
    return 'ltr';
  }
}

/**
 * `Intl.Locale`'s text-info surface, still shifting between runtimes — the same accessor-vs-method
 * split `calendar-core.ts` documents for week info. Intentionally an intersection rather than an
 * `extends`, so an ambient lib.dom that types either member as required is not illegally narrowed.
 */
type LocaleWithTextInfo = Intl.Locale & {
  textInfo?: { direction?: string };
  getTextInfo?: () => { direction?: string };
};

/**
 * Set the page-level locale used by Lyra components without an explicit locale.
 *
 * This beats `<html lang>`. A per-subtree `locale`/`lang`
 * attribute on the component or any ancestor still wins over both, because that is a deliberate
 * scoped override rather than a page default.
 *
 * The stored/returned value follows the same canonical public tag path as registration. Equivalent
 * spellings are a no-op. Listener failures cannot interrupt delivery: the new locale commits, all
 * eligible starting-snapshot listeners run, then one `AggregateError` is thrown if any failed.
 */
export function setLyraLocale(locale: string): void {
  const next = storedLocaleIdentity(locale, false).publicTag;
  if (registry.activeLocale === next) return;
  const hostSnapshot = liveHostLocaleSubscriptions();
  const previousHostLocales = hostSnapshot.map((host) =>
    inheritedLocale(host)
  );
  registry.activeLocale = next;
  const affectedHosts: HostLocaleTarget[] = [];
  for (let index = 0; index < hostSnapshot.length; index += 1) {
    const host = hostSnapshot[index]!;
    const nextLocale = inheritedLocale(host);
    const cached = peekLyraLocale(host);
    if (
      nextLocale !== previousHostLocales[index] ||
      (cached !== undefined && cached !== nextLocale)
    ) {
      invalidateLyraLocaleCache(host, true, false);
      affectedHosts.push(host);
    }
  }
  const affectedHostListeners = affectedHosts.map(
    (host) =>
      () =>
        requestContextUpdate(host)
  );
  deliverLocaleListeners(
    [[...listeners], affectedHostListeners],
    `setLyraLocale(${JSON.stringify(next)})`
  );
}

/** Return the current page-level locale. */
export function getLyraLocale(): string {
  return registry.activeLocale;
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
 *
 * This deliberately stops at the active locale and does NOT fall through to `<html lang>` (let
 * alone `navigator.language`, which no part of this library's resolution chain reads) the way
 * {@link inheritedLocale} does for a component host with no closer signal: a document's `lang`
 * attribute is metadata a *host element* inherits by walking the DOM, and a bare function call
 * has no host to walk from. Silently reading the document here would also break the one
 * compatibility guarantee this function exists to preserve -- see the next paragraph.
 *
 * `registry.activeLocale` is `''` before any `setLyraLocale()` call, and `''` is returned as-is (never
 * coerced to `'en'` here): every `Intl` cache getter's own `resolveIntlLocale()` step
 * (`internal/intl-cache.ts`) already normalizes an empty/undefined locale to `'en'`, so an app
 * that never calls `setLyraLocale()` gets exactly the deterministic English output it always has
 * -- this function changes nothing for that app.
 */
export function resolveActiveOrExplicitLocale(locale: string | undefined): string | undefined {
  const trimmed = locale?.trim();
  if (trimmed && trimmed.toLowerCase() !== 'auto') return locale;
  return registry.activeLocale || undefined;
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
  recordLyraOwnerDocumentConnection(host);
  const subscription: HostLocaleSubscription = new WeakRef(host);
  hostLocaleListeners.add(subscription);
  hostLocaleFinalizer.register(host, subscription, subscription);
  return () => forgetHostLocaleSubscription(subscription);
}

/**
 * The locale a component host inherits, resolved in this order:
 *
 *   1. The host's own `locale`, then its own `lang`.
 *   2. The nearest composed ancestor declaring `locale`/`lang` -- EXCEPT that `<html lang>` is
 *      skipped here (see 4). A `locale` attribute on `<html>` is not skipped: `lang` there is
 *      generic page metadata every well-formed document carries, while `locale` is this library's
 *      own attribute and can only be a deliberate opt-in.
 *   3. The active locale from {@link setLyraLocale}, when one has been set.
 *   4. `<html lang>`, the document default.
 *   5. `'en'`.
 *
 * Steps 3 and 4 were the other way round before 9.0.0, which made `setLyraLocale()` inert on every
 * page declaring `<html lang>`; skipping the document element in step 2 is the other half of that
 * fix, since the ancestor walk passes through `<html>` on its way up and would otherwise read the
 * same attribute one step earlier.
 *
 * An EMPTY `lang` is a value, not an absence. HTML's language-of-a-node algorithm stops at the
 * nearest ancestor carrying `lang` "regardless of its value", and defines `lang=""` as "the primary
 * language is unknown" -- so it deliberately withdraws its subtree from language inheritance rather
 * than deferring to a further ancestor. Reading it truthily inverted that: steps 1 and 2 walked
 * straight past it and adopted the very ancestor locale the author asked not to inherit. The
 * browser agrees and can be asked -- `:lang()` matches off the same computation, which is how
 * localization-runtime.test.ts pins this. Steps 3 and 5 still apply: `setLyraLocale()` is an
 * app-level setting rather than something inherited from an ancestor, and some concrete tag has to
 * reach `Intl` either way. Step 4 does not, since `<html lang>` is exactly the ancestor
 * inheritance being refused.
 *
 * `locale=""` gets no such meaning: it is this library's own attribute, HTML's empty-string
 * semantics do not extend to it, and an empty one simply declares nothing.
 */
function inheritedLocale(host: Element, localeAttribute = attributeOf(host, 'locale')): string {
  const lang = attributeOf(host, 'lang');
  const explicit = localeAttribute?.trim() || lang?.trim();
  if (explicit) return canonicalizeLyraLocale(explicit);
  if (lang !== null && lang.trim() === '') return registry.activeLocale || 'en';
  const documentElement = ownerDocumentOf(host)?.documentElement;
  let parent = domParentElement(host);
  while (parent) {
    const isDocumentElement = parent === documentElement;
    const parentLang = isDocumentElement ? null : attributeOf(parent, 'lang');
    const locale = attributeOf(parent, 'locale')?.trim() || parentLang?.trim();
    if (locale) return canonicalizeLyraLocale(locale);
    if (parentLang !== null && parentLang.trim() === '') return registry.activeLocale || 'en';
    parent = domParentElement(parent);
  }
  if (registry.activeLocale) return registry.activeLocale;
  const documentLocale = documentElement ? attributeOf(documentElement, 'lang')?.trim() : undefined;
  return documentLocale ? canonicalizeLyraLocale(documentLocale) : 'en';
}

/**
 * Per-host memos for `resolveLyraLocale()`/`resolveLyraDirection()`. The
 * ancestor-chain walk (and `getComputedStyle` for direction) is a per-call
 * cost that per-row template loops multiply by hundreds within a single
 * render pass. Caching is strictly opt-in via `enableLyraLocaleCache()`
 * because a host must guarantee invalidation for the memo to stay honest —
 * arbitrary elements passed to the public resolvers get no caching.
 */
interface HostContextCache {
  attribute?: string | undefined;
  locale?: string | undefined;
  direction?: 'ltr' | 'rtl' | undefined;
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
  if (!hostContextCaches.has(host)) hostContextCaches.set(host, {});
}

/** Drops a host's memoized locale and/or direction so the next read re-resolves. */
export function invalidateLyraLocaleCache(
  host: Element,
  locale = true,
  direction = true
): void {
  const cache = hostContextCaches.get(host);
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
  const cache = hostContextCaches.get(host);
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
  return explicit ? canonicalizeLyraLocale(explicit) : registry.activeLocale || 'en';
}

/** Resolve a LyraElement's property-backed locale before its reflected attribute catches up. */
export function resolveLyraLocaleWithHostOverride(
  host: Element,
  localeOverride: string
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
  const cache = hostContextCaches.get(host);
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
 * without `resolveLyraDirection()`'s `getComputedStyle()` call. `undefined` when the host was
 * never opted into caching, or opted in but never actually read `effectiveLocale`/
 * `effectiveDirection` (so its own render never populated the memo). Lets a caller establish a
 * "what's currently rendered" baseline for free, piggybacking on whatever the host's own last
 * render already computed, instead of forcing a fresh (potentially expensive or, for
 * `getComputedStyle()` specifically, disruptive -- see `observeInheritedContext()`) resolution
 * purely to seed a comparison.
 */
export function peekLyraLocale(host: Element): string | undefined {
  return hostContextCaches.get(host)?.locale;
}

/** @see peekLyraLocale */
export function peekLyraDirection(host: Element): 'ltr' | 'rtl' | undefined {
  return hostContextCaches.get(host)?.direction;
}

/**
 * Where each plural category looks when a catalog does not author it, always
 * terminating at the mandatory `other`.
 *
 * The widening steps are grammatical neighbours, not arbitrary: `two` is a
 * special case carved out of the small-number bucket that `few` covers
 * (Arabic, Slovenian, Welsh), and `few`/`many` are the adjacent
 * larger-magnitude buckets in the Slavic languages that have both. A catalog
 * that authors only `few` therefore reads better for `many` than the fully
 * generic `other` (which in Russian is reserved for fractional counts).
 */
const PLURAL_CATEGORY_FALLBACKS: Record<
  LyraPluralCategory,
  readonly LyraPluralCategory[]
> = {
  zero: ['zero', 'other'],
  one: ['one', 'other'],
  two: ['two', 'few', 'many', 'other'],
  few: ['few', 'many', 'other'],
  many: ['many', 'few', 'other'],
  other: ['other'],
};

/**
 * The number that drives plural selection. `count` is the documented spelling
 * and the one every built-in message interpolates; `pluralCount` exists for
 * the call sites that must show a locale-grouped, pre-formatted `{count}`
 * (`Intl.NumberFormat` output is a string, and `'1,024'` cannot select a
 * category). A non-finite or absent value selects `other`.
 */
function pluralSelector(
  values: Record<string, string | number>
): number | undefined {
  let raw: unknown;
  try {
    raw = values['pluralCount'] ?? values['count'];
  } catch {
    return undefined;
  }
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : undefined;
}

/**
 * The first tag in `candidates` that `Intl` accepts. Supplying the requested key skips the
 * implicit `'en'` fallback unless English itself or an explicit `'en'` parent was reached.
 */
function firstIntlCandidate(
  candidates: readonly string[],
  key?: string
): string | undefined {
  let englishReached = key === undefined || isPrefixOf('en', key);
  for (const candidate of candidates) {
    if (candidate === 'en' && !englishReached) continue;
    if (candidate === 'en' || localeIdentity(candidate).wellFormed) return candidate;
    if (localeParents.get(candidate) === 'en') englishReached = true;
  }
  return undefined;
}

/**
 * The first tag of `locale`'s candidate chain that `Intl` accepts, so a custom or private-use locale
 * registered over a parent (`x-ru` over `ru`, `x-ar` over `ar-EG-u-nu-arab`) resolves plural
 * categories and numeric interpolation through that parent's rules, matching its messages.
 */
function intlCandidateLocale(locale: string): string {
  return firstIntlCandidate(localeCandidates(locale)) ?? 'en';
}

/** The language subtag of an `Intl`-accepted tag, lowercased (`pt` for `pt-PT`). */
function primaryLanguage(locale: string): string {
  return locale.split('-', 1)[0]!.toLowerCase();
}

/**
 * The tag whose plural rules fit a message found in the `source` catalog while the page asks for
 * `locale`. Both are resolved to real languages first, so a private-use catalog counts as the
 * language of its parent. A shared language keeps the page's own rules (`pt-PT` over `pt`); another
 * one brings its own. A private-use catalog with no parent names no language and keeps the page's.
 */
function pluralRulesLocale(locale: string, source: string | undefined): string {
  const page = intlCandidateLocale(locale);
  if (source === undefined) return page;
  const written = firstIntlCandidate(localeCandidates(source), source) ?? page;
  return primaryLanguage(written) === primaryLanguage(page) ? page : written;
}

/**
 * Picks one category's string out of a pluralized message. A catalog in the page's own language or a
 * per-component override is selected by the host's effective locale, so a regional page pluralizes
 * its base language's strings by its own rules. A message reached in another language (a
 * registered `en` catalog, or the built-in English text) is selected by that language's rules, so
 * English text on a French or Japanese page still reads "0 items" and "1 item". A category the
 * message does not author widens through {@link PLURAL_CATEGORY_FALLBACKS}.
 */
function selectPluralMessage(
  message: LyraPluralMessage,
  locale: string,
  source: string | undefined,
  count: number | undefined
): string {
  if (count === undefined) return message.other;
  const category = getDefaultPluralRules(pluralRulesLocale(locale, source)).select(count) as LyraPluralCategory;
  const candidates = PLURAL_CATEGORY_FALLBACKS[category] ?? PLURAL_CATEGORY_FALLBACKS.other;
  // Every fallback list ends in the required `other`.
  return message[candidates.find((candidate) => message[candidate] !== undefined)!]!;
}

/**
 * Resolve a message for a component. An explicit per-component override wins,
 * followed by a non-empty component property fallback, registered locale
 * messages, and finally the built-in English message.
 *
 * A resolved message may be a plain string (unchanged behaviour) or a
 * {@link LyraPluralMessage}; the latter is reduced to one string by
 * `Intl.PluralRules` before interpolation, so the return type stays `string`
 * and every caller's contract is untouched.
 *
 * In dev mode, a non-English resolved locale that reaches this point with no registered catalog
 * message warns once per (locale, key) via `warnLocaleFallback()` -- production and non-dev-mode
 * builds stay silent and ship neither the message nor its construction.
 */
export function resolveLyraString(
  host: Element,
  key: string,
  overrides?: LyraLocaleStrings,
  fallback?: string,
  values?: Record<string, string | number>,
  defaults?: Readonly<LyraLocaleStrings>
): string {
  return resolveLyraStringWithLocale(
    () => resolveLyraLocale(host),
    key,
    overrides,
    fallback,
    values,
    defaults
  );
}

/**
 * Resolves a component message using its effective locale property, including before Lit reflects
 * that property to the host attribute during the current update.
 *
 * @internal Used by LyraElement; consumers should use {@link resolveLyraString}.
 */
export function resolveLyraStringWithLocale(
  resolveLocale: () => string,
  key: string,
  overrides?: LyraLocaleStrings,
  fallback?: string,
  values?: Record<string, string | number>,
  defaults?: Readonly<LyraLocaleStrings>
): string {
  const validKey = typeof key === 'string';
  let message = validKey ? safeMessageAt(overrides, key) : undefined;
  if (message === undefined && typeof fallback === 'string') message = fallback;
  let locale: string | undefined;
  // The catalog the message came from, `en` for the built-in text; unset for overrides.
  let sourceCandidate: string | undefined;
  if (message === undefined && validKey) {
    locale = resolveLocale();
    if (locales.size) for (const candidate of localeCandidates(locale)) {
      const registered = safeMessageAt(locales.get(candidate), key);
      if (registered !== undefined) {
        message = registered;
        sourceCandidate = candidate;
        break;
      }
    }
    if (DEV_DIAGNOSTICS && message === undefined) warnLocaleFallback(locale, key);
    if (message === undefined) sourceCandidate = 'en';
  }
  message ??= validKey ? safeMessageAt(defaults, key) ?? key : '';
  let text: string;
  if (typeof message === 'string') {
    text = message;
  } else if (message !== null && typeof message === 'object' && typeof message.other === 'string') {
    locale ??= resolveLocale();
    text = selectPluralMessage(
      message,
      locale,
      sourceCandidate,
      values ? pluralSelector(values) : undefined
    );
  } else {
    text = '';
  }
  if (!values) return text;
  let numberFormat: Intl.NumberFormat | undefined;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    try {
      const value = values[name];
      if (typeof value === 'string') return value;
      if (typeof value !== 'number') return match;
      if (!Number.isFinite(value)) return String(value);
      locale ??= resolveLocale();
      numberFormat ??= getMessageNumberFormat(intlCandidateLocale(locale));
      return numberFormat.format(value + 0);
    } catch {
      return match;
    }
  });
}

/**
 * Returns the text around one rich localized interpolation. `interpolate` must resolve the
 * message through the normal localization values argument with its supplied marker as the rich
 * value. The marker is selected outside the translated template so repeated and omitted
 * placeholders remain well-defined without parsing a localization token by hand. Sentinel
 * selection is linear in the template with fixed auxiliary bounds; the marker is at most two
 * UTF-16 code units even for an adversarial template containing every one-unit candidate.
 */
export function resolveLocalizedParts(
  template: string,
  interpolate: (marker: string) => string
): string[] {
  const marker = selectAbsentMarker(template);
  return interpolate(marker).split(marker);
}

/** One rich slot in {@link resolveLocalizedSlots} output. */
export interface LocalizedSlot {
  readonly slot: string;
}

/**
 * Like {@link resolveLocalizedParts} for several rich values: `interpolate` receives one distinct
 * marker per name and returns the localized message. The result is the message's text runs and
 * `{ slot }` entries in translated order; empty text runs are dropped, and a placeholder the
 * translation repeats or omits appears that many times.
 */
export function resolveLocalizedSlots(
  template: string,
  names: readonly string[],
  interpolate: (markers: Readonly<Record<string, string>>) => string
): Array<string | LocalizedSlot> {
  const markers: Record<string, string> = Object.create(null) as Record<string, string>;
  const byMarker = new Map<string, string>();
  let seen = template;
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(markers, name)) continue;
    const marker = selectAbsentMarker(seen);
    markers[name] = marker;
    byMarker.set(marker, name);
    seen += marker;
  }
  const text = interpolate(markers);
  const out: Array<string | LocalizedSlot> = [];
  let start = 0;
  for (;;) {
    let at = -1;
    let found = '';
    for (const marker of byMarker.keys()) {
      const index = text.indexOf(marker, start);
      if (index !== -1 && (at === -1 || index < at)) {
        at = index;
        found = marker;
      }
    }
    if (at === -1) break;
    if (at > start) out.push(text.slice(start, at));
    out.push({ slot: byMarker.get(found)! });
    start = at + found.length;
  }
  if (start < text.length) out.push(text.slice(start));
  return out;
}

function selectAbsentMarker(template: string): string {
  const privateUse = new Set<number>();
  for (let index = 0; index < template.length; index += 1) {
    const code = template.charCodeAt(index);
    if (code >= 0xe000 && code <= 0xf8ff) privateUse.add(code);
  }
  let marker = '';
  for (let code = 0xe000; code <= 0xf8ff; code += 1) {
    if (!privateUse.has(code)) {
      marker = String.fromCharCode(code);
      break;
    }
  }
  if (!marker) {
    // An input containing every BMP private-use code point is already at least 6,400 code units.
    // Find any absent code unit in one bounded table; if the input contains all 65,536, choose a
    // missing adjacent pair from the least-frequent first unit. Browser string-size ceilings make
    // a missing follower inevitable, while keeping the sentinel at one or two code units.
    const counts = new Uint32Array(65_536);
    for (let index = 0; index < template.length; index += 1) {
      const code = template.charCodeAt(index);
      counts[code] = counts[code]! + 1;
    }
    let leastCode = 0;
    let leastCount = Number.POSITIVE_INFINITY;
    for (let code = 0; code < counts.length; code += 1) {
      const count = counts[code]!;
      if (count === 0) {
        marker = String.fromCharCode(code);
        break;
      }
      if (count < leastCount) {
        leastCode = code;
        leastCount = count;
      }
    }
    if (!marker) {
      const followers = new Uint8Array(65_536);
      for (let index = 0; index + 1 < template.length; index += 1) {
        if (template.charCodeAt(index) === leastCode) {
          followers[template.charCodeAt(index + 1)] = 1;
        }
      }
      let follower = 0;
      while (follower < followers.length && followers[follower] !== 0)
        follower += 1;
      // A JavaScript string cannot contain all 2^32 ordered UTF-16 pairs in supported engines.
      marker = String.fromCharCode(
        leastCode,
        follower < followers.length ? follower : leastCode
      );
    }
  }
  return marker;
}
