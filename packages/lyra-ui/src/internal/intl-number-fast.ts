/**
 * Fast paths for formatting plain non-negative integers below `1000` and whole English percentages
 * without constructing an `Intl.NumberFormat` on a cold page.
 *
 * Every fast-path result matches `new Intl.NumberFormat(resolveIntlLocale(locale), ...)`
 * identically across Chromium, Firefox, and WebKit. Anything outside the verified ranges or locale
 * allowlists returns `undefined` so the caller falls back to `intl-cache.ts`.
 */

/**
 * Verified Latin-digit BCP-47 primary languages (`0`-`9` across every CLDR region) with optional
 * region subtag and no script, variant, `-u-`, `-t-`, or `-x-` extension, plus `auto`/`und`.
 * Languages with non-Latin defaults or regional overrides (`ar`, `bn`, `fa`, `mr`, `my`, `ne`,
 * `pa`, `ps`, `sd`, `ur`, `uz`, etc.) are intentionally excluded.
 */
const FAST_LATIN_LOCALE =
  /^(?:auto|und|(?:af|bg|ca|cs|cy|da|de|el|en|es|et|eu|fi|fil|fr|ga|gl|he|hr|hu|id|is|it|ja|ko|lb|lt|lv|mk|ms|mt|nb|nl|nn|no|pl|pt|ro|ru|sk|sl|sq|sr|sv|sw|tl|tr|uk|vi|zh)(?:[-_](?:[a-z]{2}|\d{3}))?)$/u;

/**
 * Verified English locales where `{ style: 'percent', maximumFractionDigits: 0 }` formats
 * `n / 100` identically as `${n}%` across all engines (excluding European English regions such as
 * `en-DE`, `en-AT`, `en-FI`, `en-SE`, `en-DK`, and `en-NO` that insert a non-breaking space).
 */
const FAST_ENGLISH_PERCENT_LOCALE =
  /^(?:auto|und|en(?:[-_](?:us|gb|au|ca|nz|ie|in|sg|za|hk|ph|001))?)$/u;

function matchesFastLocale(locale: string | undefined, pattern: RegExp): boolean {
  if (locale === 'en' || locale === 'en-US' || locale === 'en-GB' || locale === '' || locale === undefined) {
    return true;
  }
  const trimmed = locale.trim();
  return trimmed === '' || pattern.test(trimmed.toLowerCase());
}

function isPlainFastInteger(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < 1000 && !Object.is(value, -0);
}

/**
 * Formats a non-negative integer below `1000` as ASCII digits when `locale` is in the verified
 * Latin-digit allowlist with no Unicode extensions; otherwise returns `undefined`.
 */
export function formatFastPlainInteger(locale: string | undefined, value: number): string | undefined {
  return isPlainFastInteger(value) && matchesFastLocale(locale, FAST_LATIN_LOCALE)
    ? String(value)
    : undefined;
}

/**
 * Formats a non-negative integer percentage below `1000` as `${percent}%` when `locale` is in the
 * verified English percent allowlist with no Unicode extensions; otherwise returns `undefined`.
 */
export function formatFastPercentInteger(locale: string | undefined, percent: number): string | undefined {
  return isPlainFastInteger(percent) && matchesFastLocale(locale, FAST_ENGLISH_PERCENT_LOCALE)
    ? `${percent}%`
    : undefined;
}
