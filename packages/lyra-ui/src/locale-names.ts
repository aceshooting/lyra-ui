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

function lookup(table: Readonly<Record<string, string>>, id: string): string | undefined {
  let tag: string;
  try {
    tag = canonicalizeLocaleTag(id);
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

/** The region the locale's language most likely belongs to, such as `CA` for `fr-CA` or `ID` for `jv`. */
export function localeDefaultRegion(id: string): string | undefined {
  return lookup(LOCALE_DEFAULT_REGIONS, id);
}
