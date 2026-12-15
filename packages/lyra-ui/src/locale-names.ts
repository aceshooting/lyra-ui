/**
 * Fixed, tree-shakable display data for the built-in locale catalogs, from the pinned ICU the
 * catalog inventory is generated with: the language's own name, its English name and its
 * likely-subtags region. Unlike `Intl.DisplayNames` the answers do not vary with the running
 * browser. A tag is looked up in its canonical spelling (`tl` reads as `fil`, `pnb` as `lah`);
 * a tag that is not a shipped catalog, or is malformed, answers `undefined`. Importing this module
 * loads no catalog and changes no locale.
 */
import { LOCALE_DEFAULT_REGIONS, LOCALE_ENDONYMS, LOCALE_ENGLISH_NAMES } from './internal/locale-names.generated.js';
import { canonicalizeLocaleTag } from './internal/locale-tag.js';

const MAX_LOCALE_TAG_LENGTH = 255;

function lookup(table: Readonly<Record<string, string>>, id: string): string | undefined {
  if (typeof id !== 'string' || id.length === 0 || id.length > MAX_LOCALE_TAG_LENGTH) return undefined;
  const normalized = id.trim().replaceAll('_', '-');
  if (!normalized) return undefined;
  let tag: string;
  try {
    tag = canonicalizeLocaleTag(normalized);
  } catch {
    return undefined;
  }
  return Object.hasOwn(table, tag) ? table[tag] : undefined;
}

/** The locale's name in its own language, such as `français canadien` for `fr-CA`. */
export function localeNativeName(id: string): string | undefined {
  return lookup(LOCALE_ENDONYMS, id);
}

/** The locale's name in English, such as `Canadian French` for `fr-CA`. */
export function localeEnglishName(id: string): string | undefined {
  return lookup(LOCALE_ENGLISH_NAMES, id);
}

/**
 * The region the locale's language most likely belongs to, such as `CA` for `fr-CA` or `ID` for `jv`.
 * Usually an ISO 3166-1 alpha-2 code, but a locale tagged with a UN M.49 area answers that numeric
 * code: `419` (Latin America and the Caribbean) for `es-419`. Check for a two-letter answer before
 * using it as a country, for example to pick a flag.
 */
export function localeDefaultRegion(id: string): string | undefined {
  return lookup(LOCALE_DEFAULT_REGIONS, id);
}
