/** Reading direction of a run of text. */
export type TextDirection = 'ltr' | 'rtl';

/** PDF: closes the innermost embedding or override. */
export const POP_DIRECTIONAL_FORMATTING = '\u202c';
// LRE, RLE, LRO, RLO: each opens a run that a PDF closes.
export const EMBEDDING_INITIATORS = new Set(['\u202a', '\u202b', '\u202d', '\u202e']);

const LEFT_TO_RIGHT_MARK = '\u200e';
const RIGHT_TO_LEFT_MARK = '\u200f';
const ARABIC_LETTER_MARK = '\u061c';
const ISOLATE_INITIATORS = new Set(['\u2066', '\u2067', '\u2068']);
const POP_DIRECTIONAL_ISOLATE = '\u2069';

// Letters are the strong characters in practice. Letters of the right-to-left scripts -- Hebrew
// through Arabic Extended-A, their presentation forms, and the historic right-to-left blocks of the
// supplementary planes -- are strong RTL; every other letter is strong LTR. Digits, punctuation and
// symbols are weak or neutral and never decide a direction, exactly as in rule P2.
const LETTER = /\p{L}/u;
const RIGHT_TO_LEFT_SCRIPT_RANGE =
  /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;

/**
 * The direction of the first strong character in `text` (Unicode bidi rule P2), or `null` when
 * the text has none (a bare number, a date, punctuation). Characters inside an isolate are skipped,
 * as P2 requires, so a label that already carries its own isolated run is judged by what surrounds
 * that run. Characters inside an embedding are skipped too: canvas chart text embeds a formatted value
 * as its stand-in for an isolate, so a tooltip line such as
 * `<label>: <embedded value>` is judged by its label, not by the value it carries.
 */
export function firstStrongDirection(text: string): TextDirection | null {
  // Open isolates (`true`) and embeddings (`false`), innermost last.
  const open: boolean[] = [];
  for (const character of text) {
    if (ISOLATE_INITIATORS.has(character)) {
      open.push(true);
      continue;
    }
    if (character === POP_DIRECTIONAL_ISOLATE) {
      // A PDI closes the innermost open isolate and every embedding opened inside it (rule X6a);
      // with no isolate open it matches nothing.
      const isolate = open.lastIndexOf(true);
      if (isolate >= 0) open.length = isolate;
      continue;
    }
    if (EMBEDDING_INITIATORS.has(character)) {
      open.push(false);
      continue;
    }
    if (character === POP_DIRECTIONAL_FORMATTING) {
      // A PDF closes only an embedding opened inside the current isolate (rule X7).
      if (open.length > 0 && open[open.length - 1] === false) open.pop();
      continue;
    }
    if (open.length > 0) continue;
    if (character === LEFT_TO_RIGHT_MARK) return 'ltr';
    if (character === RIGHT_TO_LEFT_MARK || character === ARABIC_LETTER_MARK) return 'rtl';
    if (!LETTER.test(character)) continue;
    return RIGHT_TO_LEFT_SCRIPT_RANGE.test(character) ? 'rtl' : 'ltr';
  }
  return null;
}
