import { resolveIntlLocale } from './intl-cache.js';

const COMBINING_MARKS = /\p{M}/gu;
/** Lower-casing a capital sigma gives `ς` at the end of a word, so a part of a word would not match. */
const FINAL_SIGMA = /ς/g;

let lastRawLocale: string | undefined;
let lastAsciiLowerSafe = true;

function syncSearchLocale(locale: string): void {
  const resolved = resolveIntlLocale(locale);
  const primary = resolved.slice(0, 2).toLowerCase();
  const third = resolved.charCodeAt(2);
  // Only Turkish (tr) and Azerbaijani (az) map ASCII 'I' to dotless 'ı' in Unicode SpecialCasing.
  const turkic = (primary === 'tr' || primary === 'az') && (Number.isNaN(third) || third === 45);
  lastRawLocale = locale;
  lastAsciiLowerSafe = !turkic;
}

function isAscii(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) > 0x7f) return false;
  }
  return true;
}

/**
 * Case-insensitive text for searches without a locale, such as logs and code names. All four Turkish
 * letters (`I`, `ı`, `İ`, `i`) read as `i`, so `istanbul` finds `İstanbul` and `info` still finds
 * `INFO`. Both small Greek sigmas read as `σ`. The result keeps the length of `text`, so match offsets stay valid.
 */
export function foldCase(text: string): string {
  return text.replace(/[İı]/g, 'i').toLowerCase().replace(FINAL_SIGMA, 'σ');
}

/** Case-insensitive text in the casing of `locale` that keeps accents. Both small Greek sigmas read as `σ`. */
export function caseFold(text: string, locale?: string): string {
  const lowered = locale ? text.toLocaleLowerCase(resolveIntlLocale(locale)) : text.toLowerCase();
  return lowered.replace(FINAL_SIGMA, 'σ');
}

/** Locale-aware, accent-insensitive search text. */
export function foldSearchText(text: string, locale: string): string {
  if (text.length === 0) return '';
  if (locale !== lastRawLocale) syncSearchLocale(locale);
  const ascii = isAscii(text);
  if (ascii && lastAsciiLowerSafe) return text.toLowerCase();
  const intlLocale = resolveIntlLocale(locale);
  if (ascii) return text.toLocaleLowerCase(intlLocale);
  return text.toLocaleLowerCase(intlLocale).normalize('NFKD').replace(COMBINING_MARKS, '').replace(FINAL_SIGMA, 'σ');
}

/**
 * Search text of a row that also holds codes or foreign names. Turkish and Azerbaijani casing turns
 * the `I` of `INR` or `Europe/Istanbul` into a dotless `ı`, which a query typed with a plain `i`
 * never matches, so such text is followed by a copy in root casing.
 */
export function foldCodeSearchText(text: string, locale: string): string {
  const local = foldSearchText(text, locale);
  if (local === '' || lastAsciiLowerSafe || !text.includes('I')) return local;
  return `${local}\n${text.toLowerCase().normalize('NFKD').replace(COMBINING_MARKS, '').replace(FINAL_SIGMA, 'σ')}`;
}

/** Prepare the query once before scanning a folded corpus. */
export function prepareNeedle(text: string, locale: string): string {
  return foldSearchText(text.trim(), locale);
}

/** Memoizes a folded corpus for immutable entry arrays. Replace the array when entries change. */
export function createHaystackMemo<T>(fold: (entry: T, locale: string) => string):
(entries: readonly T[], locale: string) => readonly string[] {
  const cache = new WeakMap<readonly T[], { locale: string; values: readonly string[] }>();
  return (entries, locale) => {
    const previous = cache.get(entries);
    if (previous?.locale === locale) return previous.values;
    const values = entries.map(entry => fold(entry, locale));
    cache.set(entries, { locale, values });
    return values;
  };
}
