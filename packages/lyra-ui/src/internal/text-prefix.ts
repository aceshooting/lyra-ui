/**
 * Whether `text` begins with `prefix`, for the check "did this growing text only gain an end?".
 * `String.prototype.startsWith` compares character by character, which for a 100 kB answer repeated
 * at every chunk costs more than rendering it; a slice is compared as one block of memory.
 */
export function extendsText(text: string, prefix: string): boolean {
  return text.length >= prefix.length && text.slice(0, prefix.length) === prefix;
}
