import { getPlainNumberFormat } from './intl-cache.js';

const signatures = new WeakMap<Intl.NumberFormat, string>();

function numberSignature(locale: string): string {
  const format = getPlainNumberFormat(locale);
  const known = signatures.get(format);
  if (known !== undefined) return known;
  const signature = format.format(-123456.7);
  signatures.set(format, signature);
  return signature;
}

/** The native number field follows the browser UI locale. Compose a localized spinbutton
 * when its digits or punctuation would disagree with the surrounding controls. */
export function needsLocalizedNumberField(locale: string, owner: Document | undefined): boolean {
  const browserLocale = owner?.defaultView?.navigator?.language ?? 'en';
  return numberSignature(locale) !== numberSignature(browserLocale);
}
