/** Formatting callback that converts a canonical `<lr-input>` value into display text. */
export type LyraInputFormatValue = (value: string) => string;

/** Parsing callback that converts displayed `<lr-input>` text back into its canonical value. */
export type LyraInputParseValue = (formatted: string) => string;

function matchesMaskSlot(slot: string, ch: string): boolean {
  if (slot === '9' || slot === '#') return ch >= '0' && ch <= '9';
  if (slot === 'a') return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z');
  if (slot === '*') {
    return (ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z');
  }
  return false;
}

function isMaskSlot(ch: string): boolean {
  return ch === '9' || ch === '#' || ch === 'a' || ch === '*';
}

/**
 * Extracts clean unmasked slot characters from `text` according to `mask`.
 * Literal separators present at their expected mask positions are consumed without entering the
 * canonical value; characters that do not satisfy the next mask slot are skipped.
 */
export function parseMaskedValue(text: string, mask: string): string {
  if (!mask || !text) return '';
  let raw = '';
  let textIndex = 0;
  for (let maskIndex = 0; maskIndex < mask.length && textIndex < text.length; maskIndex += 1) {
    const token = mask[maskIndex]!;
    if (!isMaskSlot(token)) {
      if (text[textIndex] === token) textIndex += 1;
      continue;
    }
    while (textIndex < text.length && !matchesMaskSlot(token, text[textIndex]!)) {
      textIndex += 1;
    }
    if (textIndex < text.length) {
      raw += text[textIndex]!;
      textIndex += 1;
    }
  }
  return raw;
}

/**
 * Formats a canonical (or raw) string into display text following `mask`.
 * Leading and intermediate literal separators are inserted only once a matching slot character
 * follows them, so Backspace never traps the caret behind an auto-inserted trailing separator.
 */
export function formatMaskedValue(raw: string, mask: string): string {
  if (!mask || !raw) return '';
  let out = '';
  let pendingLiterals = '';
  let rawIndex = 0;
  for (let maskIndex = 0; maskIndex < mask.length && rawIndex < raw.length; maskIndex += 1) {
    const token = mask[maskIndex]!;
    if (!isMaskSlot(token)) {
      pendingLiterals += token;
      continue;
    }
    while (rawIndex < raw.length && !matchesMaskSlot(token, raw[rawIndex]!)) {
      rawIndex += 1;
    }
    if (rawIndex >= raw.length) break;
    out += pendingLiterals + raw[rawIndex]!;
    pendingLiterals = '';
    rawIndex += 1;
  }
  return out;
}

/**
 * Computes the caret offset in `formattedText` that corresponds to `editedCaret` in `editedText`,
 * preserving the number of logical (canonical) characters preceding the caret.
 */
export function projectCaretAfterFormat(
  editedText: string,
  editedCaret: number,
  formattedText: string,
  toLogical: (text: string) => string,
): number {
  const clampedCaret = Math.max(0, Math.min(editedCaret, editedText.length));
  if (clampedCaret === 0 || formattedText.length === 0) return 0;
  const targetLogicalLength = toLogical(editedText.slice(0, clampedCaret)).length;
  if (targetLogicalLength === 0) return 0;
  for (let index = 1; index <= formattedText.length; index += 1) {
    if (toLogical(formattedText.slice(0, index)).length >= targetLogicalLength) {
      return index;
    }
  }
  return formattedText.length;
}

/** Safely invokes a consumer-supplied formatting or parsing callback, falling back on error. */
export function invokeInputAdapter(
  fn: ((input: string) => string) | undefined,
  input: string,
  fallback: string,
): string {
  if (typeof fn !== 'function') return fallback;
  try {
    const result = fn(input);
    return typeof result === 'string' ? result : fallback;
  } catch {
    return fallback;
  }
}
