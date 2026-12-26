const DECIMAL_DIGIT = /^\p{Nd}$/u;
const NON_ASCII_DIGITS = /(?![0-9])\p{Nd}/gu;

/** The value of one decimal digit of any script (`٣`, `۳`, `3`), or `undefined` for other text. */
export function unicodeDigitValue(character: string): number | undefined {
  const codePoint = character.codePointAt(0);
  if (codePoint === undefined || !DECIMAL_DIGIT.test(character)) return undefined;
  if (codePoint >= 0x30 && codePoint <= 0x39) return codePoint - 0x30;
  // Every script encodes its ten digits in one ascending run; neighbouring runs follow each other.
  let rangeStart = codePoint;
  while (rangeStart > 0 && DECIMAL_DIGIT.test(String.fromCodePoint(rangeStart - 1))) rangeStart--;
  return (codePoint - rangeStart) % 10;
}

/**
 * Rewrites the decimal digits of every script as ASCII digits and keeps all other text. A keyboard
 * can type the digits of its script on any page, whatever numbering system `Intl` picks for the
 * page language: plain `ar` formats with ASCII digits.
 */
export function toAsciiDigits(text: string): string {
  return text.replace(NON_ASCII_DIGITS, (digit) => String(unicodeDigitValue(digit)));
}
