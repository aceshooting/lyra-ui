/**
 * Returns a function to call once per line, in order, that says whether the line belongs to a fenced
 * code block (its delimiters included) and, when it does, the block's lowercased language tag.
 * Follows CommonMark: backtick or tilde fences of any length from three, indented up to three
 * spaces, closed only by the same character at least as many times.
 *
 * @returns {(line: string) => { fenced: boolean, delimiter: boolean, language: string }}
 */
export function createFenceTracker() {
  let open = null;
  return (line) => {
    const match = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)/u.exec(line);
    if (open) {
      const { language } = open;
      const closes = match && match[1][0] === open.character && match[1].length >= open.length && match[2].trim() === '';
      if (closes) open = null;
      return { fenced: true, delimiter: Boolean(closes), language };
    }
    // A backtick fence's info string cannot contain a backtick: that line is inline code.
    if (!match || (match[1][0] === '`' && match[2].includes('`'))) return { fenced: false, delimiter: false, language: '' };
    const language = (/^[\w+-]+/u.exec(match[2].trim())?.[0] ?? '').toLowerCase();
    open = { character: match[1][0], length: match[1].length, language };
    return { fenced: true, delimiter: true, language };
  };
}
