import { getDisplayNames } from '../../../internal/intl-cache.js';
import { LOCALE_ENDONYMS } from '../../../internal/locale-names.generated.js';
import { getRegisteredLyraLocales } from '../../../internal/localization-runtime.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { foldSearchText } from '../../../internal/search-haystack.js';
import { localeNativeName as intlNativeName } from '../../media/flag/language-map.js';

/** One offered locale row. `label` overrides the derived `localeNativeName(tag)` endonym when
 *  given -- e.g. offering a locale before its strings are registered ("Français (bientôt)"), or
 *  supplying names the host already has so the row never resolves one through `Intl`.
 *  `country` overrides the row's derived flag country when given -- e.g. showing Lebanon's flag
 *  for an `'ar'` row instead of the library's default Saudi Arabia mapping. */
export interface LyraLocaleEntry {
  /** BCP-47 locale tag, e.g. `'pt-BR'`. */
  readonly tag: string;
  /** Overrides `localeNativeName(tag)` when given. */
  readonly label?: string;
  /** ISO 3166-1 alpha-2 or alpha-3 country code (e.g. `'lb'` or `'lbn'`) overriding this row's `<lr-flag>` derivation
   *  -- when given, the row renders `<lr-flag country={country}>` instead of the default
   *  `<lr-flag language={tag}>`. Unset (the default) keeps the tag-derived flag. Ignored
   *  while `withoutFlags` is `true`. */
  readonly country?: string;
}

/** `locales` accepts either a plain array of BCP-47 tags (endonym label derived automatically,
 *  no per-row flag override available) or `{ tag, label, country }` rows for custom
 *  labels/ordering/subsets/flag overrides. */
export type LyraLocaleCatalog = readonly string[] | readonly LyraLocaleEntry[];

/** Visible content of the locale picker's trigger; option labels are always retained. */
export type LyraLocaleTriggerDisplay = 'flag' | 'label' | 'flag-label';

/** Visible content of each option row's label column; the trigger is unaffected. */
export type LyraLocaleOptionDisplay = 'label' | 'label-tag';

export interface NormalizedLocaleEntry {
  readonly tag: string;
  /** The caller's non-blank label, else the tag's endonym -- resolved on first read, then kept. */
  readonly label: string;
  readonly country?: string;
}

const MAX_LOCALE_ENTRIES = 512;

export function snapshotLocaleCatalog(source: unknown): { rows: LyraLocaleCatalog; limited: boolean } {
  const rows: Array<string | LyraLocaleEntry> = [];
  if (!isRuntimeArray(source)) return { rows: Object.freeze(rows) as LyraLocaleCatalog, limited: false };
  let length: number;
  try {
    length = Number(source.length);
  } catch {
    // A hostile length getter leaves no readable entry; the catalog admits nothing.
    return { rows: Object.freeze(rows) as LyraLocaleCatalog, limited: false };
  }
  const count = Number.isFinite(length) ? Math.min(length, MAX_LOCALE_ENTRIES) : 0;
  for (let index = 0; index < count; index += 1) {
    try {
      const raw = source[index];
      if (typeof raw === 'string') {
        if (raw.length > 0) rows.push(raw);
        continue;
      }
      if (raw === null || typeof raw !== 'object') continue;
      const candidate = raw as Record<string, unknown>;
      const tag = candidate['tag'];
      const label = candidate['label'];
      const country = candidate['country'];
      if (
        typeof tag !== 'string' || tag.length === 0 ||
        (label !== undefined && typeof label !== 'string') ||
        (country !== undefined && typeof country !== 'string')
      ) continue;
      rows.push(Object.freeze({
        tag,
        ...(label === undefined ? {} : { label }),
        ...(country === undefined ? {} : { country }),
      }));
    } catch {
      // A hostile getter invalidates only that row; later valid locales remain reachable.
    }
  }
  return { rows: Object.freeze(rows) as LyraLocaleCatalog, limited: length > MAX_LOCALE_ENTRIES };
}

/** The tag's endonym from the running Intl, falling back to the library's pinned table when that
 *  Intl has no display name (it then returns the bare tag). */
export function localeNativeName(tag: string): string {
  const name = intlNativeName(tag);
  // An own-key lookup: a caller tag such as `constructor` must never resolve an inherited member.
  return name === tag && Object.hasOwn(LOCALE_ENDONYMS, tag) ? LOCALE_ENDONYMS[tag]! : name;
}

/** A row whose derived endonym is resolved only when something reads `label`. */
function normalizeLocaleEntry(tag: string, label?: string, country?: string): NormalizedLocaleEntry {
  if (label !== undefined && label.trim().length > 0) {
    return country === undefined ? { tag, label } : { tag, label, country };
  }
  let resolved: string | undefined;
  return {
    tag,
    get label(): string {
      return resolved ??= localeNativeName(tag);
    },
    ...(country === undefined ? {} : { country }),
  };
}

export function normalizeLocaleSearch(text: string, locale: string): string {
  return foldSearchText(text, locale).trim();
}

/** Caches normalized locale rows, tag lookup maps, and folded search haystacks. */
export class LocalePickerCatalogCache {
  private entriesCache?: { raw: unknown; tick: number; rows: NormalizedLocaleEntry[] };
  private entryIndex?: { rows: NormalizedLocaleEntry[]; byTag: Map<string, NormalizedLocaleEntry> };
  private searchKeys?: {
    rows: NormalizedLocaleEntry[];
    locale: string;
    values: { local: string[]; invariant: string[] }[];
  };
  private visibleCache?: {
    rows: NormalizedLocaleEntry[];
    query: string;
    locale: string;
    result: NormalizedLocaleEntry[];
  };

  normalizedEntries(raw: LyraLocaleCatalog | undefined, registryTick: number): NormalizedLocaleEntry[] {
    const cached = this.entriesCache;
    if (cached && cached.raw === raw && cached.tick === registryTick) return cached.rows;
    const rows = raw !== undefined
      ? raw.map((entry): NormalizedLocaleEntry =>
          typeof entry === 'string'
            ? normalizeLocaleEntry(entry)
            : normalizeLocaleEntry(entry.tag, entry.label, entry.country),
        )
      : getRegisteredLyraLocales().map((tag) => normalizeLocaleEntry(tag));
    this.entriesCache = { raw, tick: registryTick, rows };
    return rows;
  }

  entryFor(rows: NormalizedLocaleEntry[], tag: string): NormalizedLocaleEntry | undefined {
    if (this.entryIndex?.rows !== rows) {
      const byTag = new Map<string, NormalizedLocaleEntry>();
      for (const row of rows) if (!byTag.has(row.tag)) byTag.set(row.tag, row);
      this.entryIndex = { rows, byTag };
    }
    return this.entryIndex.byTag.get(tag);
  }

  visibleEntries(
    rows: NormalizedLocaleEntry[],
    searchable: boolean,
    searchQuery: string,
    locale: string,
    fold: (text: string, locale: string) => string = normalizeLocaleSearch,
  ): NormalizedLocaleEntry[] {
    if (!searchable) return rows;
    const query = fold(searchQuery, locale);
    if (!query) return rows;
    const cached = this.visibleCache;
    if (cached && cached.rows === rows && cached.query === searchQuery && cached.locale === locale) {
      return cached.result;
    }
    let keys = this.searchKeys;
    if (!keys || keys.rows !== rows || keys.locale !== locale) {
      let names: Intl.DisplayNames | undefined;
      let englishNames: Intl.DisplayNames | undefined;
      try { names = getDisplayNames(locale, { type: 'language' }); } catch { /* Optional aliases. */ }
      try { englishNames = getDisplayNames('en', { type: 'language' }); } catch { /* Optional aliases. */ }
      keys = {
        rows,
        locale,
        values: rows.map((row) => {
          let localizedName = '';
          let englishName = '';
          try { localizedName = names?.of(row.tag) ?? ''; } catch { /* Literal tag remains searchable. */ }
          try { englishName = englishNames?.of(row.tag) ?? ''; } catch { /* Literal tag remains searchable. */ }
          return {
            local: [row.label, localeNativeName(row.tag), localizedName].map((text) => fold(text, locale)),
            invariant: [row.tag, englishName].map((text) => fold(text, 'en')),
          };
        }),
      };
      this.searchKeys = keys;
    }
    const invariantQuery = fold(searchQuery, 'en');
    const result = rows.filter(
      (_, index) => keys.values[index]!.local.some((text) => text.includes(query))
        || keys.values[index]!.invariant.some((text) => text.includes(invariantQuery)),
    );
    this.visibleCache = { rows, query: searchQuery, locale, result };
    return result;
  }
}
