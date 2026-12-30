// Quote, template-literal and comment boundaries shared by the migration scanners.

import { htmlCommentEnd } from './html-comments.mjs';

export function lineStarts(text) {
  const starts = [0];
  for (let index = 0; index < text.length; index += 1) if (text[index] === '\n') starts.push(index + 1);
  return starts;
}

export function locationAt(starts, offset) {
  let low = 0;
  let high = starts.length;
  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2);
    if (starts[middle] <= offset) low = middle;
    else high = middle;
  }
  return { line: low + 1, column: offset - starts[low] + 1 };
}

/** Index newlines at the first diagnostic, then share the index across all rules for this text. */
export function sourceLocator(text) {
  let starts;
  return (offset) => {
    starts ??= lineStarts(text);
    return locationAt(starts, offset);
  };
}

/** Index just past a same-line quoted string starting at `start`, or -1 when it never closes. */
function lineStringEnd(text, start) {
  for (let index = start + 1; index < text.length; index += 1) {
    if (text[index] === '\\') index += 1;
    else if (text[index] === text[start]) return index + 1;
    else if (text[index] === '\n' || text[index] === '\r') return -1;
  }
  return -1;
}

/** Index just past the next `quote` from `index`, without reading interpolations. */
function flatQuoteEnd(text, index, quote) {
  while (index < text.length) {
    if (text[index] === '\\') index += 2;
    else if (text[index] === quote) return index + 1;
    else index += 1;
  }
  return text.length;
}

/**
 * Index just past the template literal opening at `open`, with every `${…}` read as code (nested
 * templates, strings, comments and braces included). -1 when it does not close. Comments found
 * inside interpolations are appended to `comments`.
 */
function nestedTemplateEnd(text, open, comments) {
  // One frame per open construct: -1 for a template's text, otherwise the brace depth of a `${…}`.
  const frames = [-1];
  let index = open + 1;
  while (index < text.length) {
    const character = text[index];
    if (frames.at(-1) === -1) {
      if (character === '\\') index += 2;
      else if (character === '`') {
        index += 1;
        frames.pop();
        if (frames.length === 0) return index;
      } else if (text.startsWith('${', index)) {
        frames.push(1);
        index += 2;
      } else index += 1;
      continue;
    }
    const comment = codeCommentEnd(text, index);
    if (comment > 0) {
      comments.push([index, comment]);
      index = comment;
    } else if (character === '`') {
      frames.push(-1);
      index += 1;
    } else if (character === '"' || character === "'") {
      const end = lineStringEnd(text, index);
      index = end < 0 ? index + 1 : end;
    } else {
      if (character === '{') frames[frames.length - 1] += 1;
      else if (character === '}' && --frames[frames.length - 1] === 0) frames.pop();
      index += 1;
    }
  }
  return -1;
}

/** Index just past the JavaScript comment starting at `index`, or -1. `://` and `url(//` are URLs, not comments. */
export function codeCommentEnd(text, index) {
  if (text[index] !== '/') return -1;
  if (text[index + 1] === '*') {
    const end = text.indexOf('*/', index + 2);
    return end < 0 ? text.length : end + 2;
  }
  if (text[index + 1] === '/' && text[index - 1] !== ':' && text.slice(index - 4, index) !== 'url(') {
    const end = text.indexOf('\n', index + 2);
    return end < 0 ? text.length : end;
  }
  return -1;
}

/**
 * Index just past the string or template literal starting at `start`, or the end of the text when it
 * never closes. A template whose interpolations do not balance (prose in Markdown, say) falls back
 * to the next backtick.
 */
export function quotedEnd(text, start, comments = []) {
  if (text[start] !== '`') return flatQuoteEnd(text, start + 1, text[start]);
  const found = [];
  const end = nestedTemplateEnd(text, start, found);
  if (end < 0) return flatQuoteEnd(text, start + 1, '`');
  comments.push(...found);
  return end;
}

/** Index just past the closing `}` of a `${…}` expression starting at `open`, or -1 when unbalanced. */
function interpolationEnd(text, open, limit) {
  let depth = 1;
  for (let index = open + 1; index < limit; index += 1) {
    const character = text[index];
    const comment = codeCommentEnd(text, index);
    if (comment > 0) {
      index = Math.min(limit, comment) - 1;
      continue;
    }
    if (character === '`') {
      const end = quotedEnd(text, index);
      if (end <= index + 1 || end > limit || text[end - 1] !== '`') return -1;
      index = end - 1;
      continue;
    }
    if (character === '"' || character === "'") {
      const end = lineStringEnd(text, index);
      if (end < 0 || end > limit) return -1;
      index = end - 1;
      continue;
    }
    if (character === '{') depth += 1;
    else if (character === '}' && --depth === 0) return index + 1;
  }
  return -1;
}

/** Leading hex or Unicode escape representing `"` or `'` inside a JS/JSON string literal. */
export const HEX_QUOTE_ESCAPE = /^\\(?:x22|u0022|u\{0*22\}|x27|u0027|u\{0*27\})/i;

/**
 * Index just past the closing quote of an attribute value starting at `open` (`"`, `'`, or a
 * hex/Unicode quote escape such as `\x22` / `\u0022`), skipping balanced `${…}` interpolations
 * (and their inner quotes/templates), or -1 when unclosed.
 */
export function quotedAttributeEnd(text, open, limit = text.length) {
  // An attribute inside a JS or JSON string can use escaped delimiters. Match the
  // opening delimiter's escape depth so the string's own quote cannot close it.
  let delimiter;
  let index;
  if (text[open] === '\\') {
    const hex = HEX_QUOTE_ESCAPE.exec(text.slice(open, open + 25))?.[0];
    if (!hex) return -1;
    let start = open;
    while (text[start - 1] === '\\') start -= 1;
    delimiter = text.slice(start, open) + hex;
    index = open + hex.length;
  } else {
    let start = open;
    while (text[start - 1] === '\\') start -= 1;
    delimiter = text.slice(start, open + 1);
    index = open + 1;
  }
  while (index < limit) {
    const character = text[index];
    if (text.startsWith(delimiter, index)) return index + delimiter.length;
    if (character === '\\') {
      index += 2;
      continue;
    }
    if (character === '$' && text[index + 1] === '{') {
      const end = interpolationEnd(text, index + 1, limit);
      if (end > 0) {
        index = end;
        continue;
      }
    }
    index += 1;
  }
  return -1;
}

export function mergeRanges(ranges) {
  const merged = [];
  for (const [start, end] of [...ranges].sort((left, right) => left[0] - right[0])) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

/** A logarithmic membership test over merged, sorted ranges. */
export function rangeTester(merged) {
  return (offset) => {
    let low = 0;
    let high = merged.length - 1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (merged[middle][1] <= offset) low = middle + 1;
      else if (merged[middle][0] > offset) high = middle - 1;
      else return true;
    }
    return false;
  };
}

export const isQuote = (character) => character === '"' || character === "'" || character === '`';

const CLOSERS = { '(': ')', '{': '}', '[': ']' };

/** The index of the bracket closing the one at `open`, skipping quoted text and comments, or -1. */
export function closingBracket(text, open) {
  const stack = [CLOSERS[text[open]]];
  for (let index = open + 1; index < text.length; index += 1) {
    const character = text[index];
    const comment = codeCommentEnd(text, index);
    if (comment > 0) index = comment - 1;
    else if (isQuote(character)) {
      const end = quotedEnd(text, index);
      if (text[end - 1] !== character) return -1;
      index = end - 1;
    } else if (CLOSERS[character]) stack.push(CLOSERS[character]);
    else if (character === stack.at(-1)) {
      stack.pop();
      if (!stack.length) return index;
    }
  }
  return -1;
}

/**
 * `[start, end)` of every HTML, block and line comment outside string and template text, plus the
 * comments inside template interpolations. `sameLineStrings` reads a quote that does not close on
 * its line as prose (JSX text, Markdown), which is what a script file means by it.
 */
export function commentRanges(text, { sameLineStrings = false } = {}) {
  const ranges = [];
  let index = 0;
  while (index < text.length) {
    if (text.startsWith('<!--', index)) {
      const finish = htmlCommentEnd(text, index);
      ranges.push([index, finish]);
      index = finish;
      continue;
    }
    const comment = codeCommentEnd(text, index);
    if (comment > 0) {
      ranges.push([index, comment]);
      index = comment;
    } else if (sameLineStrings && (text[index] === '"' || text[index] === "'")) {
      const end = lineStringEnd(text, index);
      index = end < 0 ? index + 1 : end;
    } else if (isQuote(text[index])) index = quotedEnd(text, index, ranges);
    else index += 1;
  }
  return ranges;
}

/** Top-level template literals in a script, skipping comments and quoted strings. */
export function templateLiteralRanges(text, inComment) {
  const ranges = [];
  let index = 0;
  while (index < text.length) {
    if (inComment(index)) index += 1;
    else if (text[index] === '`') {
      const end = quotedEnd(text, index);
      ranges.push([index, end]);
      index = end;
    } else if (text[index] === '"' || text[index] === "'") {
      const end = lineStringEnd(text, index);
      index = end < 0 ? index + 1 : end;
    } else index += 1;
  }
  return ranges;
}

/** Every `<!-- -->` comment that starts inside `[start, end)`. */
export function htmlCommentRanges(text, start = 0, end = text.length) {
  const ranges = [];
  // Allow the opener to straddle the boundary, but never scan the rest of the file.
  const region = text.slice(start, end + 3);
  for (let offset = region.indexOf('<!--'); offset >= 0; ) {
    const index = start + offset;
    const finish = htmlCommentEnd(text, index, end);
    ranges.push([index, finish]);
    offset = region.indexOf('<!--', finish - start);
  }
  return ranges;
}

const MARKUP_EXTENSIONS = new Set(['html', 'htm', 'vue', 'svelte', 'astro']);

/** The body of every closed `<script>` element. Each search moves forward only, so cost stays linear. */
function scriptBodyRanges(text) {
  const ranges = [];
  const open = /<script(?=[\t\n\f\r />])/gi;
  const close = /<\/script(?=[\t\n\f\r />])/gi;
  for (let match = open.exec(text); match; match = open.exec(text)) {
    const bodyStart = text.indexOf('>', open.lastIndex) + 1;
    if (bodyStart === 0) break;
    close.lastIndex = bodyStart;
    const end = close.exec(text);
    if (!end) break;
    const closeEnd = text.indexOf('>', close.lastIndex);
    if (closeEnd < 0) break;
    ranges.push([bodyStart, end.index]);
    open.lastIndex = closeEnd + 1;
  }
  return ranges;
}

/**
 * `text` with its comments blanked for a scan that only wants live code and markup: HTML comments
 * (also those in a template literal), and script comments where the file holds script.
 */
export function blankComments(text, extension) {
  const ranges = [];
  if (MARKUP_EXTENSIONS.has(extension)) {
    ranges.push(...htmlCommentRanges(text));
    const live = blankRanges(text, ranges);
    for (const [bodyStart, bodyEnd] of scriptBodyRanges(live)) {
      for (const [start, end] of commentRanges(live.slice(bodyStart, bodyEnd), { sameLineStrings: true })) ranges.push([bodyStart + start, bodyStart + end]);
    }
  } else {
    ranges.push(...commentRanges(text, { sameLineStrings: true }));
    const live = blankRanges(text, ranges);
    for (const [start, end] of templateLiteralRanges(live, () => false)) ranges.push(...htmlCommentRanges(live, start, end));
  }
  return blankRanges(text, ranges.sort((left, right) => left[0] - right[0]));
}

/** `text` with the given ranges blanked, keeping every offset and line break. */
export function blankRanges(text, ranges) {
  let output = '';
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start < cursor) continue;
    output += text.slice(cursor, start) + text.slice(start, end).replace(/[^\r\n]/g, ' ');
    cursor = end;
  }
  return output + text.slice(cursor);
}
