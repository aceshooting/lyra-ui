import { MAX_CACHEABLE_LOCALE_LENGTH, cacheBounded, getBounded } from './bounded-cache.js';
import { warnLocaleFallback } from './dev-warning.js';
import { DEV_DIAGNOSTICS } from './dev-mode-attribute-warning.js';
import { getDefaultPluralRules, getMessageNumberFormat } from './intl-cache.js';
import type {
  LyraLocaleDirection,
  LyraLocaleMeta,
  LyraLocaleStrings,
  LyraPluralCategory,
  LyraPluralMessage,
} from './localization-types.js';
import { requestContextUpdate } from './context-update.js';
import { readOwnDataValue } from './data-descriptors.js';
import {
  ENGLISH_ONLY_CANDIDATES,
  MAX_LOCALE_CANDIDATES,
  MAX_LOCALE_PARENT_DEPTH,
  deliverLocaleListeners,
  ensureLocaleRegistry,
  inheritedLocale,
  invalidateLyraLocaleCache,
  isPrefixOf,
  liveHostLocaleSubscriptions,
  localeIdentity,
  mergeCatalogs,
  peekLocaleRegistry,
  peekLyraLocale,
  registerLocaleCatalogRuntime,
  resolveLyraLocale,
  safeMessageAt,
  snapshotCatalog,
  snapshotLocaleMeta,
  storedLocaleIdentity,
  type HostLocaleTarget,
  type LocaleIdentity,
} from './localization-runtime-core.js';

export {
  enableLyraLocaleCache,
  getLyraLocale,
  invalidateLyraLocaleCache,
  peekLyraLocale,
  recordLyraOwnerDocumentConnection,
  resolveLyraDirection,
  resolveLyraLocale,
  resolveLyraLocaleWithHostOverride,
  resolveLyraServerLocale,
  snapshotLyraLocaleStrings,
  subscribeLyraLocale,
  subscribeLyraLocaleForHost,
  subscribeLyraLocaleRegistry,
  trustedLyraDefaultStrings,
} from './localization-runtime-core.js';

// Likely subtags are static per tag, so registration never invalidates this memo.
const likelySubtagsCache = /* @__PURE__ */ new Map<string, string[]>();

/** The lowercase CLDR likely `[script, region]` of a lookup key via `Intl.Locale#maximize()`;
 *  `''` when unknown (including the uncoded `Zzzz` script). A missing or throwing `Intl.Locale`
 *  yields unknowns and is not cached. */
function likelySubtags(key: string): string[] {
  let likely = getBounded(likelySubtagsCache, key);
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
 */
function regionalFallbacks(
  requestedKey: string,
  subtags: readonly string[],
  limit: number,
): string[] {
  if (limit <= 0) return [];
  const registry = peekLocaleRegistry();
  if (!registry) return [];
  const { locales, wellFormedLocales, exactOnlyLocales } = registry;
  const language = subtags[0]!;
  const siblings = [...locales.keys()].filter(
    (key) =>
      wellFormedLocales.has(key) &&
      !exactOnlyLocales.has(key) &&
      isPrefixOf(language, key) &&
      !isPrefixOf(key, requestedKey),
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
 * registered script catalog wins over the base catalog written in the other script.
 */
function impliedScriptStep(requestedKey: string, subtags: readonly string[]): string | undefined {
  const language = subtags[0]!;
  // An explicit script subtag (four letters, directly after the language) is never second-guessed.
  if (subtags.length < 2 || /^[a-z]{4}$/.test(subtags[1]!)) return undefined;
  const [script] = likelySubtags(requestedKey);
  const [languageScript] = likelySubtags(language);
  return script && languageScript && script !== languageScript ? `${language}-${script}` : undefined;
}

/**
 * The ordered lookup chain for a locale tag, terminating at `'en'` (the built-in catalog, always
 * available through the caller-provided default catalog).
 *
 * The expansion is installed by the first registration. Until a catalog exists every message
 * resolves through the caller-supplied English defaults, so only the primary tag matters; an
 * application that never registers a locale ships neither the likely-subtags ranking nor the
 * parent walk.
 */
function localeCandidates(locale: string): readonly string[] {
  const identity = localeIdentity(locale);
  const normalized = identity.lookupKey;
  if (!normalized) return ENGLISH_ONLY_CANDIDATES;
  const registry = peekLocaleRegistry();
  const cacheable = normalized.length <= MAX_CACHEABLE_LOCALE_LENGTH;
  const cached = registry && cacheable ? getBounded(registry.localeCandidateCache, normalized) : undefined;
  if (cached) return cached;
  const candidates = registry?.expandLocaleCandidates
    ? registry.expandLocaleCandidates(identity)
    : normalized === 'en' || !(identity.wellFormed || identity.candidateBounded)
    ? ENGLISH_ONLY_CANDIDATES
    : Object.freeze([normalized, 'en']);
  if (registry && cacheable) cacheBounded(registry.localeCandidateCache, normalized, candidates);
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
  const localeParents = peekLocaleRegistry()?.localeParents;
  const expanded = new Set<string>();
  for (const candidate of candidates) {
    let current: string | undefined = candidate;
    while (current && !expanded.has(current) && expanded.size < MAX_LOCALE_CANDIDATES - 1) {
      expanded.add(current);
      current = localeParents?.get(current);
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
  const registry = peekLocaleRegistry();
  if (!registry || registry.localeCatalogRevisions.size === 0) return '';
  let version = '';
  for (const candidate of localeCandidates(locale)) {
    const revision = registry.localeCatalogRevisions.get(candidate);
    if (revision) version += `${revision},`;
  }
  return version;
}

/** Every locale with registered strings, plus 'en' (always available via DEFAULT_STRINGS even
 *  with no explicit registerLyraLocale('en', ...) call), in canonical public BCP-47 spelling,
 *  sorted and deduped by case-insensitive lookup identity. */
export function getRegisteredLyraLocales(): readonly string[] {
  const registry = peekLocaleRegistry();
  if (!registry || registry.localePublicTags.size === 0) return ENGLISH_ONLY_CANDIDATES;
  const keys = new Set(['en', ...registry.localePublicTags.values()]);
  return Object.freeze([...keys].sort());
}

const NO_REGISTERED_LOCALE_KEYS: readonly string[] = /* @__PURE__ */ Object.freeze([]);

/**
 * A frozen snapshot of exactly the keys `locale`'s own registered catalog carries — no BCP-47
 * fallback-chain widening and no merge with the built-in English defaults.
 */
export function getRegisteredLyraLocaleKeys(locale: string): readonly string[] {
  const registry = peekLocaleRegistry();
  if (!registry || registry.locales.size === 0) return NO_REGISTERED_LOCALE_KEYS;
  const identity = localeIdentity(locale);
  if (!identity.lookupKey) return NO_REGISTERED_LOCALE_KEYS;
  const catalog = registry.locales.get(identity.lookupKey);
  return catalog ? Object.freeze(Object.keys(catalog)) : NO_REGISTERED_LOCALE_KEYS;
}

function localeUsesCatalog(locale: string, lookupKey: string): boolean {
  return localeCandidates(locale).includes(lookupKey);
}

/**
 * Register or extend messages for a locale.
 *
 * Well-formed tags use their canonical BCP-47 spelling publicly while lookup remains
 * case-insensitive; `_` is accepted as an input separator. Bounded legacy/private application tags
 * remain accepted in normalized lowercase. Structurally invalid over-complex storage tags throw.
 */
function registerLocale(
  locale: string,
  strings: LyraLocaleStrings,
  meta: LyraLocaleMeta | undefined,
  exactOnly: boolean,
  parentKey?: string,
): void {
  const identity = storedLocaleIdentity(locale, true);
  const key = identity.lookupKey;
  const incomingStrings = snapshotCatalog(strings);
  const incomingMeta = snapshotLocaleMeta(meta);
  const registry = registerLocaleCatalogRuntime(expandedLocaleCandidates);
  const {
    locales, localePublicTags, localeMeta, localeParents, wellFormedLocales, exactOnlyLocales,
    localeCatalogRevisions, localeCandidateCache, listeners, registryListeners,
  } = registry;
  // Snapshot proxy traps may reenter registration, so validate against the final graph only
  // after all caller-owned values have been read and immediately before the first mutation.
  if (parentKey !== undefined) validateLocaleParent(localeParents, key, parentKey);
  const isNewLocale = !locales.has(key);
  const candidateTopologyChanged =
    isNewLocale ||
    (parentKey !== undefined && localeParents.get(key) !== parentKey) ||
    (exactOnly && !exactOnlyLocales.has(key)) ||
    (identity.wellFormed && !wellFormedLocales.has(key));
  const previouslyAffectedActive = candidateTopologyChanged && registry.activeLocale !== '' &&
    localeUsesCatalog(registry.activeLocale, key);
  const previouslyAffectedHosts = new Set(candidateTopologyChanged
    ? liveHostLocaleSubscriptions(registry).filter((host) => localeUsesCatalog(inheritedLocale(host), key))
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
      Object.freeze({ ...(localeMeta.get(key) ?? {}), ...incomingMeta }),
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
  const hostSnapshot = liveHostLocaleSubscriptions(registry)
    .filter((host) => previouslyAffectedHosts.has(host) || localeUsesCatalog(inheritedLocale(host), key))
    .map(
      (host) =>
        () =>
          requestContextUpdate(host),
    );
  const registrySnapshot = isNewLocale ? [...registryListeners] : [];
  deliverLocaleListeners(
    [activeSnapshot, hostSnapshot, registrySnapshot],
    `registerLyraLocale(${JSON.stringify(identity.publicTag)})`,
  );
}

export function registerLyraLocale(
  locale: string,
  strings: LyraLocaleStrings,
  meta?: LyraLocaleMeta,
): void {
  registerLocale(locale, strings, meta, false);
}

function validateLocaleParent(
  localeParents: ReadonlyMap<string, string>,
  childKey: string,
  parentKey: string,
): void {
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
  meta?: LyraLocaleMeta,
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
  meta?: LyraLocaleMeta,
): void {
  registerLocale(locale, strings, meta, true);
}

/**
 * The writing direction to use for `locale`, as an application would put in `dir`.
 *
 * Resolution order, stopping at the first answer:
 *   1. A `dir` declared by {@link registerLyraLocale}'s `meta` argument, walked through the same
 *      candidate chain messages use.
 *   2. `Intl.Locale`'s text-info surface (`textInfo` accessor or `getTextInfo()` method).
 *   3. `'ltr'`, the platform default.
 */
export function getLyraLocaleDirection(locale: string): LyraLocaleDirection {
  const identity = localeIdentity(locale);
  if (!identity.publicTag) return 'ltr';
  const key = identity.lookupKey;
  const candidates = localeCandidates(identity.publicTag);
  const registry = peekLocaleRegistry();
  // English terminates every chain as the message fallback; its declared direction belongs only to
  // English itself and to a locale registered with English as an explicit parent.
  let englishReached = isPrefixOf('en', key);
  if (registry) {
    for (const candidate of candidates) {
      if (candidate === 'en' && !englishReached) continue;
      const declared = registry.localeMeta.get(candidate)?.dir;
      if (declared) return declared;
      if (registry.localeParents.get(candidate) === 'en') englishReached = true;
    }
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

type LocaleWithTextInfo = Intl.Locale & {
  textInfo?: { direction?: string };
  getTextInfo?: () => { direction?: string };
};

/**
 * Set the page-level locale used by Lyra components without an explicit locale.
 *
 * This beats `<html lang>`. A per-subtree `locale`/`lang` attribute on the component or any
 * ancestor still wins over both. Invalidates memoized host context caches before delivering
 * subscriber callbacks so synchronous listeners observe the updated locale immediately.
 */
export function setLyraLocale(locale: string): void {
  const next = storedLocaleIdentity(locale, false).publicTag;
  const currentActive = peekLocaleRegistry()?.activeLocale ?? '';
  if (currentActive === next) return;
  const registry = ensureLocaleRegistry();
  const hostSnapshot = liveHostLocaleSubscriptions(registry);
  const previousHostLocales = hostSnapshot.map((host) =>
    inheritedLocale(host),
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
        requestContextUpdate(host),
  );
  deliverLocaleListeners(
    [[...registry.listeners], affectedHostListeners],
    `setLyraLocale(${JSON.stringify(next)})`,
  );
}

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

function pluralSelector(
  values: Record<string, string | number>,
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
  key?: string,
): string | undefined {
  const localeParents = peekLocaleRegistry()?.localeParents;
  let englishReached = key === undefined || isPrefixOf('en', key);
  for (const candidate of candidates) {
    if (candidate === 'en' && !englishReached) continue;
    if (candidate === 'en' || localeIdentity(candidate).wellFormed) return candidate;
    if (localeParents?.get(candidate) === 'en') englishReached = true;
  }
  return undefined;
}

function intlCandidateLocale(locale: string): string {
  return firstIntlCandidate(localeCandidates(locale)) ?? 'en';
}

function primaryLanguage(locale: string): string {
  return locale.split('-', 1)[0]!.toLowerCase();
}

function pluralRulesLocale(locale: string, source: string | undefined): string {
  const page = intlCandidateLocale(locale);
  if (source === undefined) return page;
  const written = firstIntlCandidate(localeCandidates(source), source) ?? page;
  return primaryLanguage(written) === primaryLanguage(page) ? page : written;
}

function selectPluralMessage(
  message: LyraPluralMessage,
  locale: string,
  source: string | undefined,
  count: number | undefined,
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
 */
export function resolveLyraString(
  host: Element,
  key: string,
  overrides?: LyraLocaleStrings,
  fallback?: string,
  values?: Record<string, string | number>,
  defaults?: Readonly<LyraLocaleStrings>,
): string {
  return resolveLyraStringWithLocale(
    () => resolveLyraLocale(host),
    key,
    overrides,
    fallback,
    values,
    defaults,
  );
}

const placeholder = /\{(\w+)\}/g;

/** Only text substitutions can defer locale observation. Never read a getter twice. */
export function textOnlyDefault(
  defaults: Readonly<LyraLocaleStrings>,
  key: string,
  values: Record<string, string | number>,
): string | undefined {
  const text = typeof key === 'string' ? safeMessageAt(defaults, key) : undefined;
  if (typeof text !== 'string') return undefined;
  for (const [, name] of text.matchAll(placeholder)) {
    if (typeof readOwnDataValue(values, name!) !== 'string') return undefined;
  }
  return text;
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
  defaults?: Readonly<LyraLocaleStrings>,
): string {
  const validKey = typeof key === 'string';
  let message = validKey ? safeMessageAt(overrides, key) : undefined;
  if (message === undefined && typeof fallback === 'string') message = fallback;
  let locale: string | undefined;
  // The catalog the message came from, `en` for the built-in text; unset for overrides.
  let sourceCandidate: string | undefined;
  if (message === undefined && validKey) {
    locale = resolveLocale();
    const registry = peekLocaleRegistry();
    if (registry && registry.locales.size > 0) {
      for (const candidate of localeCandidates(locale)) {
        const registered = safeMessageAt(registry.locales.get(candidate), key);
        if (registered !== undefined) {
          message = registered;
          sourceCandidate = candidate;
          break;
        }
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
      values ? pluralSelector(values) : undefined,
    );
  } else {
    text = '';
  }
  if (!values) return text;
  let numberFormat: Intl.NumberFormat | undefined;
  return text.replace(placeholder, (match, name: string) => {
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
