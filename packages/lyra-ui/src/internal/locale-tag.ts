/**
 * Canonicalize BCP-47 tags while retaining one identity for the shipped Tagalog, Western
 * Punjabi, and Norwegian macro-language catalogs across browser ICU versions. Older engines
 * preserve tl/pnb where newer engines return their CLDR primary-language aliases fil/lah, and
 * macro-language `no` maps to the shipped Bokmål (`nb`) catalog (`nn` stays distinct). This never
 * adds another catalog.
 * @internal
 */
export function canonicalizeLocaleTag(locale: string): string {
  const canonical = Intl.getCanonicalLocales(locale)[0]!;
  const language = canonical.split('-', 1)[0]!;
  const replacement =
    language === 'tl' ? 'fil'
    : language === 'pnb' ? 'lah'
    : language === 'no' ? 'nb'
    : language;
  return replacement + canonical.slice(language.length);
}
