/** Formatting callback that converts a canonical `<lr-input>` value into display text. */
export type LyraInputFormatValue = (value: string) => string;

/** Parsing callback that converts displayed `<lr-input>` text back into its canonical value. */
export type LyraInputParseValue = (formatted: string) => string;

function matchesMaskSlot(slot: string, ch: string): boolean {
  const digit = ch >= '0' && ch <= '9';
  const letter = (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z');
  if (slot === 'a') return letter;
  return slot === '*' ? digit || letter : digit;
}

function isMaskSlot(ch: string): boolean {
  return ch === '9' || ch === '#' || ch === 'a' || ch === '*';
}

function countCharacters(text: string, from: number, matches: (ch: string) => boolean): number {
  let count = 0;
  for (let index = from; index < text.length; index += 1) {
    if (matches(text[index]!)) count += 1;
  }
  return count;
}

const isAlphanumeric = (ch: string): boolean => matchesMaskSlot('*', ch);

/** Length of the literal text `mask` shows before its first slot. */
export function maskPrefixLength(mask: string): number {
  let length = 0;
  while (length < mask.length && !isMaskSlot(mask[length]!)) length += 1;
  return length;
}

/**
 * How much of `text` at `textIndex` is the literal run `mask[runStart..runEnd)`, tolerating
 * characters an edit removed from it. A letter or digit of the run can equally be a typed value
 * (the `1` of `+1 (999)`), so without the run's punctuation it counts as literal only when `text`
 * holds more characters than the slots left, or, in text that showed the mask, repeats all of a
 * longer run before more text.
 */
function consumedLiteralLength(
  text: string, textIndex: number, mask: string, runStart: number, runEnd: number, unmasked: boolean,
): number {
  let end = textIndex;
  let punctuation = false;
  let matched = 0;
  for (let index = runStart; index < runEnd; index += 1) {
    if (text[end] !== mask[index]) continue;
    end += 1;
    if (isAlphanumeric(mask[index]!)) matched += 1;
    else punctuation = true;
  }
  if (matched === 0 || punctuation) return end - textIndex;
  const run = mask.slice(runStart, runEnd);
  const literals = countCharacters(run, 0, isAlphanumeric);
  const repeated = !unmasked && matched === literals && end < text.length && (literals > 1 || run.length === 1);
  const overflows = countCharacters(text, textIndex, isAlphanumeric) > countCharacters(mask, runEnd, isMaskSlot);
  return repeated || overflows ? end - textIndex : 0;
}

/**
 * Extracts clean unmasked slot characters from `text` according to `mask`.
 * Literal separators present at their expected mask positions are consumed without entering the
 * canonical value; characters that do not satisfy the next mask slot are skipped. `unmasked` marks
 * text typed into a field that did not show the mask, whose first characters are no mask literals.
 */
export function parseMaskedValue(text: string, mask: string, unmasked = false): string {
  if (!mask || !text) return '';
  let raw = '';
  let textIndex = 0;
  for (let maskIndex = 0; maskIndex < mask.length && textIndex < text.length; maskIndex += 1) {
    const token = mask[maskIndex]!;
    if (!isMaskSlot(token)) {
      let runEnd = maskIndex + 1;
      while (runEnd < mask.length && !isMaskSlot(mask[runEnd]!)) runEnd += 1;
      textIndex += consumedLiteralLength(text, textIndex, mask, maskIndex, runEnd, unmasked);
      maskIndex = runEnd - 1;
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
 * preserving the number of logical (canonical) characters preceding the caret. `prefixLength` is
 * the literal text before the first editable character, where a caret after typed text never lands.
 * `editedToLogical` converts the edited text when that needs another rule than the formatted text.
 */
export function projectCaretAfterFormat(
  editedText: string,
  editedCaret: number,
  formattedText: string,
  toLogical: (text: string) => string,
  prefixLength = 0,
  editedToLogical = toLogical,
): number {
  const clampedCaret = Math.max(0, Math.min(editedCaret, editedText.length));
  if (clampedCaret === 0 || formattedText.length === 0) return 0;
  const targetLogicalLength = editedToLogical(editedText.slice(0, clampedCaret)).length;
  if (targetLogicalLength === 0) return 0;
  // Typing or pasting at the end is the common case: the caret is near the end of the result too.
  if (clampedCaret === editedText.length) {
    let end = formattedText.length;
    while (end > prefixLength + 1 && toLogical(formattedText.slice(0, end - 1)).length >= targetLogicalLength) end -= 1;
    return end;
  }
  for (let index = prefixLength + 1; index <= formattedText.length; index += 1) {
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
