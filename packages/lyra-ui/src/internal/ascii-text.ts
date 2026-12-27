import { resolveIntlLocale } from './intl-cache.js';

/** Whether every character is ASCII, so plain lowercasing is a complete case fold for the text. */
export function isAsciiText(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) > 0x7f) return false;
  }
  return true;
}

/** Whether plain lowercasing of ASCII is right in the locale: Turkish and Azerbaijani fold `I` differently. */
export function isAsciiLowerSafeLocale(locale: string): boolean {
  const resolved = resolveIntlLocale(locale);
  const primary = resolved.slice(0, 2).toLowerCase();
  const third = resolved.charCodeAt(2);
  return !((primary === 'tr' || primary === 'az') && (Number.isNaN(third) || third === 45));
}
