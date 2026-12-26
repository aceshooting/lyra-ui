import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-warning.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { classifyOptionalPeerImportError, type OptionalPeerFailure } from '../../../internal/optional-peer-failure.js';
import type { EmojiPickerGroup, EmojiPickerItem } from './emoji-types.js';

/**
 * Remembers whether this runtime requires `{ with: { type: 'json' } }` first (Node's native ESM
 * loader or a raw `application/json` server) vs a plain module import first (browser dev servers
 * and bundlers such as Vite, WTR, esbuild, Rollup and webpack that serve `.json` as
 * `text/javascript`, where attempting `{ with: { type: 'json' } }` first logs a Chromium console
 * MIME error even when caught).
 */
let preferJsonAttributeImport = typeof document === 'undefined';

/**
 * Imports a JSON emoji dataset with `{ with: { type: 'json' } }` first (required by Node's native
 * ESM loader and standards-compliant JSON module serving), falling back to a dynamic import
 * without the JSON import attribute when a dev server transforms `.json` into a JavaScript module
 * (`Content-Type: text/javascript`), which Chromium rejects under `{ with: { type: 'json' } }`.
 *
 * @internal Exposed for unit tests exercising the fallback seam directly.
 */
export async function importJsonWithJsFallback(
  importJson: () => Promise<unknown>,
  importModule: () => Promise<unknown>,
): Promise<unknown> {
  try {
    return await importJson();
  } catch (error) {
    // Only retry without the JSON import attribute when the peer resolved but failed loading
    // (for example a MIME/TypeError rejection). A missing peer cannot succeed on retry.
    if (classifyOptionalPeerImportError(error) === 'missing') throw error;
    try {
      return await importModule();
    } catch {
      throw error;
    }
  }
}

/**
 * Picks the console-clean import order for the current runtime: in browsers, tries a plain module
 * import first (succeeding cleanly under Vite/WTR/bundlers without triggering Chromium's JSON-MIME
 * console error) and falls back to `{ with: { type: 'json' } }` for static `application/json`
 * servers; in Node, tries `{ with: { type: 'json' } }` first.
 *
 * @internal Exposed for unit tests exercising both orderings directly.
 */
export async function importLocaleJsonWithFallback(
  importJson: () => Promise<unknown>,
  importModule: () => Promise<unknown>,
  preferJson = preferJsonAttributeImport,
): Promise<unknown> {
  if (preferJson) return importJsonWithJsFallback(importJson, importModule);
  try {
    return await importModule();
  } catch (error) {
    if (classifyOptionalPeerImportError(error) === 'missing') throw error;
    try {
      const result = await importJson();
      preferJsonAttributeImport = true;
      return result;
    } catch {
      throw error;
    }
  }
}

// The locale directories `emoji-picker-element-data` actually ships -- verified against the
// installed `emoji-picker-element-data@1.8.0` package tree: only the directories that hold an
// `emojibase/data.json` (zh-hant, for example, ships CLDR data only). Not every BCP-47 tag has its own directory (e.g. no `fr-CA`), hence the
// base-language fallback in `resolveEmojiDataLocale()` below. Every specifier is a literal so
// consumer bundlers can resolve and split each locale's dataset; a template-literal specifier is
// not statically analyzable and fails to resolve in bundled builds.
// Both forms of each import are written out: a bundler (esbuild in particular) leaves an import alone
// when its second argument is a variable or an empty object, and a browser cannot resolve the rest.
interface LocaleDataImporter {
  readonly importModule: () => Promise<unknown>;
  readonly importJson: () => Promise<unknown>;
}

const LOCALE_DATA_IMPORTERS: Readonly<Record<string, LocaleDataImporter>> = Object.freeze({
  'en': {
    importModule: () => import('emoji-picker-element-data/en/emojibase/data.json'),
    importJson: () => import('emoji-picker-element-data/en/emojibase/data.json', { with: { type: 'json' } }),
  },
  'en-gb': {
    importModule: () => import('emoji-picker-element-data/en-gb/emojibase/data.json'),
    importJson: () => import('emoji-picker-element-data/en-gb/emojibase/data.json', { with: { type: 'json' } }),
  },
  'fr': {
    importModule: () => import('emoji-picker-element-data/fr/emojibase/data.json'),
    importJson: () => import('emoji-picker-element-data/fr/emojibase/data.json', { with: { type: 'json' } }),
  },
  'ja': {
    importModule: () => import('emoji-picker-element-data/ja/emojibase/data.json'),
    importJson: () => import('emoji-picker-element-data/ja/emojibase/data.json', { with: { type: 'json' } }),
  },
  'ru': {
    importModule: () => import('emoji-picker-element-data/ru/emojibase/data.json'),
    importJson: () => import('emoji-picker-element-data/ru/emojibase/data.json', { with: { type: 'json' } }),
  },
  'sv': {
    importModule: () => import('emoji-picker-element-data/sv/emojibase/data.json'),
    importJson: () => import('emoji-picker-element-data/sv/emojibase/data.json', { with: { type: 'json' } }),
  },
  'zh': {
    importModule: () => import('emoji-picker-element-data/zh/emojibase/data.json'),
    importJson: () => import('emoji-picker-element-data/zh/emojibase/data.json', { with: { type: 'json' } }),
  },
});

/** Admission ceilings `<lr-emoji-picker>` applies to any group list, built-in or caller-supplied. */
const EMOJI_PICKER_MAX_GROUPS = 64;
const EMOJI_PICKER_MAX_EMOJIS = 20_000;
const EMOJI_PICKER_MAX_SHORTCODES = 64;

const SUPPORTED_LOCALE_DIRECTORIES: ReadonlySet<string> = new Set(Object.keys(LOCALE_DATA_IMPORTERS));

/**
 * Maps an effective locale tag (e.g. `'fr-CA'`, `'zh-Hant'`, `'pt-BR'`) to the closest
 * `emoji-picker-element-data` locale directory: an exact match (case-insensitive), then the bare
 * base language, else `'en'` -- the peer's own default and this loader's original, locale-blind
 * behavior for anything it doesn't recognize.
 * @internal
 */
export function resolveEmojiDataLocale(locale: string): string {
  const lower = locale.toLowerCase();
  if (SUPPORTED_LOCALE_DIRECTORIES.has(lower)) return lower;
  const base = lower.split('-')[0];
  return base && SUPPORTED_LOCALE_DIRECTORIES.has(base) ? base : 'en';
}

/** Why the built-in emoji set is unavailable: the peer is not installed, or it failed to load. */
export interface EmojiDataLoadFailure {
  readonly reason: OptionalPeerFailure;
}

const failureErrors = new WeakMap<EmojiDataLoadFailure, unknown>();

/** Underlying load error associated with an {@link EmojiDataLoadFailure}, when one was caught. */
export function emojiDataLoadError(failure: EmojiDataLoadFailure): unknown {
  return failureErrors.get(failure);
}

interface CachedLoad {
  readonly outcome: Promise<EmojiPickerGroup[] | EmojiDataLoadFailure>;
  readonly groups: Promise<EmojiPickerGroup[] | null>;
}

const cached = new Map<string, CachedLoad>();
/** A peer that is not installed cannot appear later in the same page: kept for every locale. */
let missingPeer: CachedLoad | undefined;

const MISSING_WARNING =
  '<lr-emoji-picker>: the optional peer dependency `emoji-picker-element-data` is not installed, so ' +
  'there is no default emoji set. Install it with `pnpm add emoji-picker-element-data`, or supply ' +
  '`groups` directly.';
const FAILED_WARNING =
  '<lr-emoji-picker>: the optional peer dependency `emoji-picker-element-data` was found but its emoji ' +
  'data could not be loaded or validated. Check the installed version and that your bundler supports ' +
  'JSON import attributes, or supply `groups` directly:';

/**
 * Loads the optional peer dependency `emoji-picker-element-data` and adapts its JSON export into
 * this component's own `EmojiPickerGroup[]` shape via `adaptEmojiPickerElementData()` below. Never
 * throws: a failure resolves `{ reason }` with one development-only `console.warn` that names the cause --
 * `'missing'` when the module cannot be resolved (not installed, see
 * `classifyOptionalPeerImportError()`), `'failed'` when the import otherwise rejects or the resolved
 * module matches neither the expected bare-array nor `{ default: [...] }` namespace shape (a broken
 * or spoofed peer). The shape case fails closed rather than silently folding into `[]`, which would
 * be indistinguishable from a well-formed peer that legitimately produced zero groups. Mirrors
 * `pdf-loader.ts`'s `loadPdfJsDeps()` exact shape.
 *
 * `locale` selects which of the peer's shipped locale directories to load, resolved through
 * `resolveEmojiDataLocale()` (falling back to English for any locale the peer doesn't ship).
 * `importData` is an injectable seam for tests (see `emoji-data-loader.test.ts`), receiving the
 * already-resolved locale directory name rather than the raw `locale` argument.
 */
export async function loadEmojiDataOutcome(
  locale = 'en',
  importData: (resolvedLocale: string) => Promise<unknown> = (resolvedLocale) => {
    const { importJson, importModule } = LOCALE_DATA_IMPORTERS[resolvedLocale]!;
    return importLocaleJsonWithFallback(importJson, importModule);
  },
): Promise<EmojiPickerGroup[] | EmojiDataLoadFailure> {
  let raw: unknown;
  try {
    raw = await importData(resolveEmojiDataLocale(locale));
  } catch (error) {
    const reason = classifyOptionalPeerImportError(error);
    if (DEV_DIAGNOSTICS) {
      if (reason === 'missing') devWarnOnce('lr-emoji-data:missing', MISSING_WARNING);
      else devWarnOnce('lr-emoji-data:failed', FAILED_WARNING, error);
    }
    const failure: EmojiDataLoadFailure = { reason };
    failureErrors.set(failure, error);
    return failure;
  }
  let adapted: EmojiPickerGroup[] | null;
  let adaptError: unknown;
  try {
    adapted = adaptEmojiPickerElementData(raw);
  } catch (error) {
    // A module whose namespace or entries throw on access is spoofed, not merely empty.
    adapted = null;
    adaptError = error;
  }
  if (adapted === null) {
    // Neither a bare array nor a `{ default: [...] }` namespace: a broken or spoofed peer, not a
    // legitimately-installed one with zero entries.
    const error = adaptError ?? new TypeError('The emoji-picker-element-data peer does not expose the expected array (or { default: array }) shape.');
    if (DEV_DIAGNOSTICS) devWarnOnce(
      'lr-emoji-data:failed',
      FAILED_WARNING,
      error,
    );
    const failure: EmojiDataLoadFailure = { reason: 'failed' };
    failureErrors.set(failure, error);
    return failure;
  }
  return adapted;
}

/** @internal {@link loadEmojiDataOutcome}, resolving `null` instead of the failure reason. */
export async function loadEmojiData(
  locale = 'en',
  importData?: Parameters<typeof loadEmojiDataOutcome>[1],
): Promise<EmojiPickerGroup[] | null> {
  const outcome = await loadEmojiDataOutcome(locale, importData);
  return Array.isArray(outcome) ? outcome : null;
}

/** Cached per page **and per resolved locale**, mirroring `pdf-loader.ts`'s `loadPdfJs()`
 *  single-flight shape: a concurrent or repeated call for the same resolved locale shares one
 *  in-flight/successful promise instead of re-fetching, while a different locale gets its own cache
 *  slot instead of reusing whichever locale happened to load first. A `'failed'` load is not kept,
 *  so a transient import failure can be retried. A `'missing'` peer is kept for the page and for
 *  every locale: a package that is not installed cannot appear later, so later pickers neither
 *  import nor warn again. */
export function loadEmojiDataOutcomeCached(
  locale = 'en',
  importData?: Parameters<typeof loadEmojiDataOutcome>[1],
): Promise<EmojiPickerGroup[] | EmojiDataLoadFailure> {
  return cachedLoad(locale, importData).outcome;
}

/** {@link loadEmojiDataOutcomeCached}, resolving `null` instead of the failure reason (the same
 *  promise instance for every caller sharing the load).
 * @internal
 */
export function loadEmojiDataCached(
  locale = 'en',
  importData?: Parameters<typeof loadEmojiDataOutcome>[1],
): Promise<EmojiPickerGroup[] | null> {
  return cachedLoad(locale, importData).groups;
}

function cachedLoad(locale: string, importData?: Parameters<typeof loadEmojiDataOutcome>[1]): CachedLoad {
  if (missingPeer) return missingPeer;
  const key = resolveEmojiDataLocale(locale);
  let entry = cached.get(key);
  if (!entry) {
    const outcome = loadEmojiDataOutcome(key, importData);
    const load: CachedLoad = { outcome, groups: outcome.then((value) => (Array.isArray(value) ? value : null)) };
    entry = load;
    cached.set(key, load);
    void outcome.then((value) => {
      if (Array.isArray(value)) return;
      if (cached.get(key) === load) cached.delete(key);
      if (value.reason === 'missing') missingPeer ??= load;
    });
  }
  return entry;
}

/** @internal Test-only cache reset. */
export function clearEmojiDataCache(): void {
  cached.clear();
  missingPeer = undefined;
}

// Group id -> label, mirroring emojibase's own canonical grouping (verified 2026-07-17 against
// `emojibase-data`'s published `meta/groups.json` and `emoji-picker-element`'s own
// `src/picker/groups.js` + `src/picker/i18n/en.js`, since `emoji-picker-element-data`'s flat
// `data.json` entries carry only a numeric `group` id with no label of their own). Id 2
// ("component") covers skin-tone/hair-style modifier swatches, which are intentionally included
// here for completeness even though this component has no skin-tone UI of its own -- entries in that group are rare in practice and simply render under a
// "Component" heading like any other group if present in a consumer's raw payload.
const GROUP_LABELS: Record<number, string> = {
  0: 'Smileys & Emotion',
  1: 'People & Body',
  2: 'Component',
  3: 'Animals & Nature',
  4: 'Food & Drink',
  5: 'Travel & Places',
  6: 'Activities',
  7: 'Objects',
  8: 'Symbols',
  9: 'Flags',
};

/**
 * Adapts `emoji-picker-element-data`'s raw JSON export (e.g. `en/emojibase/data.json`) into
 * `EmojiPickerGroup[]`.
 *
 * VERIFIED SHAPE: a
 * flat array of entries, each carrying `emoji` (the glyph -- NOT `unicode`), `group` (a numeric
 * category id per emojibase's `meta/groups.json`), `annotation` (the human-readable name), and an
 * optional `shortcodes` array (plus other fields this adapter ignores: `tags`, `order`, `version`,
 * `emoticon`, `skins`). Entries are bucketed by `group`, and each bucket's label comes from the
 * `GROUP_LABELS` lookup above (the raw entries carry no label of their own). The picker keeps the
 * built-in provenance and localization-key mapping private, so this adapter does not leak internal
 * localization metadata into the consumer-authored `EmojiPickerGroup` contract.
 *
 * Returns `null` -- rather than `[]` -- when `raw` matches neither the bare-array nor the
 * `{ default: [...] }` namespace shape, so `loadEmojiData()` can fail closed (a broken or spoofed
 * peer) instead of that being indistinguishable from a well-formed peer that legitimately produced
 * zero groups.
 */
function adaptEmojiPickerElementData(raw: unknown): EmojiPickerGroup[] | null {
  // A JSON module import resolves to either the bare array directly or a namespace object
  // wrapping it as `.default`, depending on the bundler/interop configuration doing the
  // resolving -- confirmed against the real published package: Node's native JSON import
  // attributes resolve it as `{ default: [...] }`, not a bare array. Falling back to `.default`
  // when `raw` itself isn't an array (rather than assuming the bare-array shape and silently
  // substituting `[]` for the real data).
  // The bare array is checked first, so a module that is the array never has `.default` read.
  let entries: readonly unknown[] | null = null;
  if (Array.isArray(raw)) entries = raw;
  else {
    const candidate = (raw as { default?: unknown } | null)?.default;
    if (Array.isArray(candidate)) entries = candidate;
  }
  if (entries === null) return null;
  const length: unknown = entries.length;
  if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) return null;
  // Each ceiling admits one entry past the picker's own, so the picker still detects and discloses
  // the overflow while a hostile or corrupted module can no longer grow this result without bound.
  const groupCeiling = EMOJI_PICKER_MAX_GROUPS + 1;
  const emojiCeiling = EMOJI_PICKER_MAX_EMOJIS + 1;
  const shortcodeCeiling = EMOJI_PICKER_MAX_SHORTCODES + 1;
  // Holes, malformed entries and entries of surplus groups admit nothing, so the scan itself is
  // bounded too: a sparse `length` in the billions would otherwise block the main thread.
  const scanned = Math.min(length, emojiCeiling * 4);
  let admitted = 0;
  const byGroup = new Map<number, Omit<EmojiPickerGroup, 'emojis'> & { emojis: EmojiPickerItem[] }>();
  for (let index = 0; index < scanned && admitted < emojiCeiling; index += 1) {
    const value: unknown = entries[index];
    if (value === null || typeof value !== 'object') continue;
    const entry = value as Record<string, unknown>;
    const { emoji, annotation, group, shortcodes } = entry;
    if (
      typeof emoji !== 'string' || !emoji || typeof annotation !== 'string' || !annotation ||
      typeof group !== 'number' || !Number.isFinite(group)
    ) continue;
    let bucket = byGroup.get(group);
    if (!bucket) {
      if (byGroup.size >= groupCeiling) continue;
      bucket = {
        key: String(group),
        // A bare numeric fallback, deliberately NOT assembled English prose: this loader is a
        // plain module with no `localize()` in scope. `<lr-emoji-picker>`'s own `groupLabel()`
        // localizes any built-in group id it doesn't recognize (via the `emojiPickerGroupUnknown`
        // DEFAULT_STRINGS key) at render time instead of reading this field for that case; this
        // value only reaches a caller who consumes `loadEmojiData()` directly.
        label: GROUP_LABELS[group] ?? String(group),
        emojis: [],
      };
      byGroup.set(group, bucket);
    }
    let copied: string[] | undefined;
    if (Array.isArray(shortcodes)) {
      copied = [];
      const bound = Math.min(Number(shortcodes.length) || 0, shortcodeCeiling);
      for (let shortcodeIndex = 0; shortcodeIndex < bound; shortcodeIndex += 1) {
        const shortcode: unknown = shortcodes[shortcodeIndex];
        if (typeof shortcode === 'string') copied.push(shortcode);
      }
    }
    bucket.emojis.push({ emoji, name: annotation, shortcodes: copied });
    admitted += 1;
  }
  return [...byGroup.entries()].sort(([a], [b]) => a - b).map(([, group]) => group);
}

/** One read of a caller array's `length`, as a non-negative safe integer; `undefined` when a
 *  hostile proxy throws or reports something that is not a length. */
function readLength(source: readonly unknown[]): number | undefined {
  try {
    const length: unknown = source.length;
    return typeof length === 'number' && Number.isSafeInteger(length) && length >= 0 ? length : undefined;
  } catch {
    return undefined;
  }
}

export const groupSnapshotLimits = new WeakMap<object, boolean>();

export function snapshotEmojiGroups(
  source: unknown,
  itemSnapshots: WeakMap<object, EmojiPickerItem>,
  replacements: Map<EmojiPickerItem, EmojiPickerItem>,
): readonly EmojiPickerGroup[] {
  if (!isRuntimeArray(source)) return Object.freeze([]);
  const groups: EmojiPickerGroup[] = [];
  const sourceLength = readLength(source);
  if (sourceLength === undefined) {
    groupSnapshotLimits.set(groups, false);
    return Object.freeze(groups);
  }
  let remaining = EMOJI_PICKER_MAX_EMOJIS;
  let limited = sourceLength > EMOJI_PICKER_MAX_GROUPS;
  const groupBound = Math.min(sourceLength, EMOJI_PICKER_MAX_GROUPS);
  let groupIndex = 0;
  for (; groupIndex < groupBound && remaining > 0; groupIndex += 1) {
    try {
      const rawGroup = source[groupIndex];
      if (rawGroup === null || typeof rawGroup !== 'object') continue;
      const group = rawGroup as Record<string, unknown>;
      const key = group['key'];
      const label = group['label'];
      const rawEmojis = group['emojis'];
      if (typeof key !== 'string' || typeof label !== 'string' || !Array.isArray(rawEmojis)) continue;
      const emojiCount = readLength(rawEmojis);
      if (emojiCount === undefined) continue;
      if (emojiCount > remaining) limited = true;
      const emojis: EmojiPickerItem[] = [];
      const length = Math.min(emojiCount, remaining);
      for (let itemIndex = 0; itemIndex < length; itemIndex += 1) {
        try {
          const rawItem = rawEmojis[itemIndex];
          if (rawItem === null || typeof rawItem !== 'object') continue;
          const item = rawItem as Record<string, unknown>;
          const emoji = item['emoji'];
          const name = item['name'];
          const rawShortcodes = item['shortcodes'];
          if (
            typeof emoji !== 'string' || typeof name !== 'string' ||
            (rawShortcodes !== undefined && !Array.isArray(rawShortcodes))
          ) continue;
          let shortcodes: readonly string[] | undefined;
          if (rawShortcodes !== undefined) {
            const shortcodeCount = readLength(rawShortcodes);
            if (shortcodeCount === undefined) continue;
            if (shortcodeCount > EMOJI_PICKER_MAX_SHORTCODES) limited = true;
            // Indexed reads into a plain array: `slice()`/`filter()` would run a subclass's species constructor.
            const copied: string[] = [];
            const shortcodeBound = Math.min(shortcodeCount, EMOJI_PICKER_MAX_SHORTCODES);
            for (let shortcodeIndex = 0; shortcodeIndex < shortcodeBound; shortcodeIndex += 1) {
              const entry: unknown = rawShortcodes[shortcodeIndex];
              if (typeof entry === 'string') copied.push(entry);
            }
            shortcodes = Object.freeze(copied);
          }
          const cached = itemSnapshots.get(rawItem);
          // Reuse identity only while the explicitly reassigned source still has the same content.
          const unchanged = cached?.emoji === emoji && cached.name === name &&
            (shortcodes === undefined ? cached.shortcodes === undefined :
              cached.shortcodes !== undefined && cached.shortcodes.length === shortcodes.length &&
              shortcodes.every((shortcode, index) => shortcode === cached.shortcodes?.[index]));
          const snapshot = unchanged ? cached :
            Object.freeze({ emoji, name, ...(shortcodes === undefined ? {} : { shortcodes }) });
          if (cached && cached !== snapshot) replacements.set(cached, snapshot);
          itemSnapshots.set(rawItem, snapshot);
          emojis.push(snapshot);
        } catch {
          // A hostile getter invalidates only its own emoji; later valid items remain reachable.
        }
      }
      remaining -= emojis.length;
      groups.push(Object.freeze({ key, label, emojis: Object.freeze(emojis) }));
    } catch {
      // A hostile getter invalidates only its own group; later valid groups remain reachable.
    }
  }
  // The cursor, not the admitted count: a skipped malformed group is not unexamined input.
  if (remaining === 0 && groupIndex < groupBound) limited = true;
  groupSnapshotLimits.set(groups, limited);
  return Object.freeze(groups);
}
