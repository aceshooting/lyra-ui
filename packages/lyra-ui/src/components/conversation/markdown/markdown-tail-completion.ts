/** Longest unfinished construct that stays held back; anything longer shows as written. */
const HOLD_MAX = 2000;

const FENCE_LINE = /^(?:[ \t>]|[-*+][ \t]|\d{1,9}[.)][ \t])*(`{3,}|~{3,})([^\n]*)$/gm;
const BLOCK_PREFIX = /^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*(?:#{1,6}[ \t]+)?/;
/**
 * A last line that so far holds only block markup: a bullet, a number, a rule, a table edge. The
 * lookahead takes the leading markers once, so a long run of spaces is never split in two ways.
 * @internal
 */
export const MARKER_ONLY = /^(?=([ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*))\1(?:[-+*_=:|~`][-+*_=:|~` \t]*|(?:\d{1,9}[.)]?|#{1,6}|\[[ xX]?\]?)[ \t]*)?$/;
const TABLE_LINE = /^[ \t>]*\|/;
const TABLE_DELIMITER_START = /^[ \t>]*\|[|:\- \t]*$/;
const BARE_URL = /(?:https?:\/\/|www\.)/i;
const OPEN_TAG = /^<(?:[a-z/!?][^>]*)?$/i;
const MATH_SPAN = /\$(?![\s$])(?:\\\$|[^$])*?(?:\\\$|[^$\s\\])\$(?![$\d])/y;
const MATH_NOT_OPENED_AFTER_RE = /[\p{Lu}\p{Ll}\p{Lt}\p{N}]$/u;

/** The fence still open at the end of `source`, with the start of its opening line. */
function openFence(source: string): { run: string; start: number } | undefined {
  let open: { run: string; start: number } | undefined;
  for (const match of source.matchAll(FENCE_LINE)) {
    const run = match[1]!, info = match[2]!;
    if (!open) {
      if (run[0] !== '`' || !info.includes('`')) open = { run, start: match.index };
    } else if (run[0] === open.run[0] && run.length >= open.run.length && !info.trim()) open = undefined;
  }
  return open;
}

/** End of the bracketed span opening at `start`, or -1 while it is still open. */
function closing(text: string, start: number, end: number, open: string, close: string): number {
  let depth = 0;
  const limit = Math.min(end, start + HOLD_MAX);
  for (let index = start; index < limit; index++) {
    const character = text[index];
    if (character === '\\') index++;
    else if (character === open) depth++;
    else if (character === close && --depth === 0) return index;
  }
  return -1;
}

const isWord = (character: string | undefined): boolean => character !== undefined && /[\p{L}\p{N}]/u.test(character);
const isSpace = (character: string | undefined): boolean => character === undefined || /\s/.test(character);

/** Closes or holds back the inline markup that `text`, the end of one block, has not finished. */
function completeInline(text: string, gfm: boolean, math: boolean): string {
  let out = '';
  let literalFrom = 0;
  let closer = '';
  const open: { run: string; at: number }[] = [];
  let end = text.length;
  scan: for (let index = 0; index < end;) {
    const character = text[index]!;
    const rest = end - index;
    const keep = (until: number): void => { out += text.slice(index, until); index = until; };
    const atom = (until: number): void => { keep(until); literalFrom = out.length; };
    switch (character) {
      case '\\':
        if (rest === 1) break scan;
        keep(index + 2);
        continue;
      case '`': {
        let close = index;
        while (close < end && text[close] === '`') close++;
        const run = text.slice(index, close);
        for (;;) {
          close = text.indexOf(run, close);
          if (close < 0 || close >= end) { close = -1; break; }
          let after = close + run.length;
          if (text[after] !== '`') break;
          while (text[after] === '`') after++;
          close = after;
        }
        if (close >= 0) { atom(close + run.length); continue; }
        let codeEnd = end;
        while (codeEnd > index + run.length && text[codeEnd - 1] === '`') codeEnd--;
        const code = text.slice(index + run.length, codeEnd);
        if (code.trim()) { out += run + code; literalFrom = out.length; closer = run; }
        break scan;
      }
      case '$': {
        if (!math) break;
        if (rest >= 2 && text[index + 1] === '$') {
          const close = text.indexOf('$$', index + 2);
          if (close >= index + 2 && close + 2 <= end) {
            if (text.slice(index + 2, close).trim()) { atom(close + 2); continue; }
            break;
          }
          if (rest < HOLD_MAX) break scan;
          keep(index + 2);
          continue;
        }
        if (index > 0 && MATH_NOT_OPENED_AFTER_RE.test(text.slice(Math.max(0, index - 2), index))) break;
        const bounded = end === text.length ? text : text.slice(0, end);
        MATH_SPAN.lastIndex = index;
        const span = MATH_SPAN.exec(bounded);
        if (span) { atom(index + span[0].length); continue; }
        // A dollar before a digit or a space is a price or prose, not an unfinished formula.
        if (rest === 1 || (rest < HOLD_MAX / 10 && !/[\s\d$]/.test(text[index + 1]!))) break scan;
        break;
      }
      case '!':
      case '[': {
        const image = character === '!';
        if (image && rest === 1) break scan;
        if (image && text[index + 1] !== '[') break;
        const label = closing(text, image ? index + 1 : index, end, '[', ']');
        const next = label < 0 ? undefined : text[label + 1];
        const pair = label >= 0 && label + 1 < end && (next === '(' || next === '[');
        const target = pair ? closing(text, label + 1, end, next!, next === '(' ? ')' : ']') : -1;
        if (target >= 0) { atom(target + 1); continue; }
        if (rest >= HOLD_MAX) break;
        if (image && (label < 0 || pair || label + 1 === end)) break scan;
        if (label < 0 || pair) {
          // The words of an unfinished link read as text; its half-written address never shows.
          if (pair) end = label;
          index++;
          continue;
        }
        break;
      }
      case '<': {
        const tail = text.slice(index, Math.min(end, index + HOLD_MAX));
        if (rest < HOLD_MAX && OPEN_TAG.test(tail)) break scan;
        const tag = /^<[a-z/!?][^>]*>/i.exec(tail);
        if (tag) { atom(index + tag[0].length); continue; }
        break;
      }
      case '~':
      case '*':
      case '_': {
        if (character === '~' && !gfm) break;
        let after = index;
        while (after < end && text[after] === character) after++;
        let length = after - index;
        const before = text[index - 1], next = after < end ? text[after] : undefined;
        const word = character === '_';
        const top = (): { run: string; at: number } | undefined => open.at(-1)?.run[0] === character ? open.at(-1) : undefined;
        if (!isSpace(before) && !(word && isWord(next))) {
          for (let entry = top(); entry && length >= entry.run.length; entry = top()) {
            out += entry.run;
            length -= entry.run.length;
            open.pop();
          }
        }
        // What is left at the very end can still become either an opening or a closing run.
        if (after === end) break scan;
        if (length > 0 && !isSpace(next) && !(word && isWord(before)) && (character !== '~' || length <= 2)) {
          for (let left = length; left > 0; left -= 2) {
            const run = character.repeat(Math.min(left, 2));
            open.push({ run, at: out.length });
            out += run;
          }
        } else out += character.repeat(length);
        index = after;
        continue;
      }
    }
    keep(index + 1);
  }
  if (gfm && !closer) {
    // A bare address keeps growing: as a link it would point somewhere else after every chunk.
    let wordStart = out.length;
    while (wordStart > 0 && !/[\s<]/.test(out[wordStart - 1]!)) wordStart--;
    const word = out.slice(wordStart), url = word.search(BARE_URL);
    if (url >= 0 && wordStart + url >= literalFrom) {
      out = out.slice(0, wordStart + url) + word.slice(url).replace(/:\/\/|\./, (mark) => mark === '.' ? '\\.' : ':\\//');
    }
  }
  out += closer;
  for (;;) {
    const entry = open.pop();
    if (!entry) return out;
    const trimmed = out.trimEnd();
    // Nothing visible follows the opening run yet, so the run is held back too.
    out = entry.at + entry.run.length >= trimmed.length ? out.slice(0, entry.at)
      : trimmed + entry.run + out.slice(trimmed.length);
  }
}

/** Drops the table lines at the end of `source` until its delimiter row has arrived: before that
 *  they parse as a paragraph of pipes. */
function holdTableHead(source: string): string {
  let start = source.length, lines = 0, second = '';
  while (start > 0 && lines < 3) {
    const lineEnd = source[start - 1] === '\n' ? start - 1 : start;
    const lineStart = source.lastIndexOf('\n', lineEnd - 1) + 1;
    const line = source.slice(lineStart, lineEnd);
    if (lineEnd === 0 || !TABLE_LINE.test(line)) break;
    if (lines === 0) second = line;
    start = lineStart;
    lines++;
  }
  const pending = lines === 1 || (lines === 2 && !source.endsWith('\n') && TABLE_DELIMITER_START.test(second));
  return pending && source.length - start < HOLD_MAX ? source.slice(0, start) : source;
}

/**
 * Returns `source`, the still-arriving end of a Markdown stream, in the form that renders closest to
 * what the finished block will show. Unfinished emphasis and code spans are closed, an unfinished link
 * shows its text, and markup that shows nothing yet (a lone bullet, half a tag, an image or formula
 * still being written, a table without its delimiter row) waits for the next chunk. The result is only
 * a preview: the settled block is always rendered from the original source.
 */
export function completeStreamingMarkdown(source: string, options: { gfm: boolean; math: boolean }): string {
  const fence = openFence(source);
  if (fence) {
    const newline = source.indexOf('\n', fence.start);
    // The opening line is still arriving, so its language name can be cut short.
    if (newline < 0) return source.slice(0, fence.start);
    const last = source.lastIndexOf('\n') + 1;
    const line = source.slice(last).replace(/^[ \t>]+/, '');
    return last > newline && line && line.length < fence.run.length && line === fence.run[0]!.repeat(line.length)
      ? source.slice(0, last) : source;
  }
  const held = options.gfm ? holdTableHead(source) : source;
  // Emphasis never crosses a block, so only the last one can be unfinished.
  let start = held.length;
  while (start > 0) {
    const lineStart = held.lastIndexOf('\n', start - 2) + 1;
    const line = held.slice(lineStart, start);
    if (!line.trim()) break;
    start = lineStart;
    if (TABLE_LINE.test(line) || BLOCK_PREFIX.exec(line)![0].trim()) break;
  }
  const prefix = BLOCK_PREFIX.exec(held.slice(start))![0].length;
  let from = start + prefix;
  if (options.gfm && TABLE_LINE.test(held.slice(start))) {
    from = held.length;
    while (from > start && !(held[from - 1] === '|' && held[from - 2] !== '\\')) from--;
  }
  const completed = held.slice(0, from) + completeInline(held.slice(from), options.gfm, options.math);
  const last = completed.lastIndexOf('\n') + 1;
  // A finished line of markers is real content (a rule, an empty item): only an unfinished one waits.
  return last < completed.length && MARKER_ONLY.test(completed.slice(last)) ? completed.slice(0, last) : completed;
}
