// The quote that an attribute added to an opening tag can use where that tag stands.

import { htmlCommentEnd } from './html-comments.mjs';
import { closingBracket, codeCommentEnd, commentRanges, HEX_QUOTE_ESCAPE, isQuote } from './migration-lexer.mjs';

const CODE_FILE = /\.(?:[cm]?[jt]s|[jt]sx|json)$/i;
const JSX_FILE = /\.(?:[cm]?js|[jt]sx|astro)$/i;
const MARKUP_FILE = /\.(?:html?|vue|svelte|astro)$/i;
const BRACE_FILE = /\.(?:svelte|astro)$/i;

const TAG = /<(?:(\/)\s*)?(?:([A-Za-z][\w.:-]*)(?=[\s/><])|(?=>))/y;
const TYPE_CONSTRAINT = /\s+(?:extends\s+[^\s=/>]|=)/y;
/** A `<script>` with one of these types, or none, holds code; any other type holds text such as a template. */
const DATA_SCRIPT = /\stype\s*=\s*["']?(?!module|[\w/+-]*(?:script|json|babel|jsx))[\w/]/i;
/** Code after a string and its comments: an operator, a closer, a call or a statement. Attributes such as `:a=`, `?a=` and `(a)=` are not code. */
const AFTER_STRING = /(?:[+,;)\]}]|&&|\|\||\?(?![\w-]+\s*=)|:(?![\w-][\w.-]*\s*=)|\.[a-z]\w*\(|[\w$.]+\(|(?:const|let|var|return|if|for|while|switch|function|class|import|export|throw)\s+[\w$({[*'"`]|$)/yi;

/** A JavaScript expression can start after one of these. The `;` of a character reference is text. */
const EXPRESSION = /(?:^|[=(,:?&|[{]|(?<!\+)\+|(?<!&#?\w+);|(?<![\w$)\]])!|=>|@html|(?<![.$\w])(?:return|yield|case|default|else|throw|await|typeof|of|in)!?)$/;
/** After one of these, a slash can divide or open a regular expression: only a full parser could tell. */
const UNCERTAIN = /(?:[}<>]|\)!|&#?\w+;)$/;

/** The source up to and including the character at `before`, as far back as the patterns above look. */
const upTo = (text, before) => text.slice(Math.max(0, before - 39), before + 1);
const expressionStarts = (text, before) => EXPRESSION.test(upTo(text, before));

/** Whether the string that ends before `index` is followed by code. */
function codeFollows(text, index) {
  for (let comment = index; comment >= 0; comment = codeCommentEnd(text, index)) {
    index = comment;
    while (/\s/.test(text[index] ?? '')) index += 1;
  }
  AFTER_STRING.lastIndex = index;
  return AFTER_STRING.test(text);
}

const lineEnd = (text, from) => {
  const match = /[\r\n]/g;
  match.lastIndex = from;
  return match.exec(text)?.index ?? text.length;
};

/**
 * Finds the closing slash of the regular expression opening at an index, or -1. One pass from the end of the line
 * answers for every slash on it, so many slashes on a long line cost no more than one.
 */
function regexReader(text) {
  let first = 0;
  let end = -1;
  let outside;
  let inside;
  return (open) => {
    if (text[open + 1] === '/' || text[open + 1] === '*') return -1;
    if (open < first || open >= end) {
      first = open;
      end = lineEnd(text, open);
      // From each position, outside or inside a `[…]` class: the closing slash. Two more entries stand for the end.
      outside = new Int32Array(end - first + 2).fill(-1);
      inside = new Int32Array(end - first + 2).fill(-1);
      for (let at = end - first - 1; at >= 0; at -= 1) {
        const character = text[first + at];
        const next = character === '\\' ? at + 2 : at + 1;
        outside[at] = character === '/' ? first + at : character === '[' ? inside[next] : outside[next];
        inside[at] = character === ']' ? outside[next] : inside[next];
      }
    }
    return outside[open + 1 - first];
  };
}

/** Tells whether both strings around a tag close on its line. In prose that is what tells them from two loose quotes. */
function closingReader(text) {
  let end = -1;
  let last = {};
  return (from, nested, quote) => {
    if (from > end) {
      end = lineEnd(text, from);
      last = {};
    }
    const pair = nested + quote;
    // The last nested quote that still has a closing one after it.
    last[pair] ??= text.lastIndexOf(nested, Math.max(0, text.lastIndexOf(quote, end - 1) - 1));
    return last[pair] >= from;
  };
}

/**
 * Returns `[start, end)` comment ranges for `file`, reusing the same JSX/HTML/script/style
 * walker as `attributeQuoteReader` so `//` and `/*` in JSX or HTML text nodes stay live.
 * If the walker encounters an ambiguous `/` that only a full parser can resolve, the tail
 * falls back to `commentRanges(text)` so no later tag can be hidden by a guessed comment.
 */
export function scanCommentRanges(text, file = '') {
  if (!JSX_FILE.test(file) && !MARKUP_FILE.test(file)) return commentRanges(text);
  const state = { ranges: [], uncertainAt: -1 };
  attributeQuoteReader(text, null, file, state)({ start: text.length, end: -1 });
  if (state.uncertainAt < 0) return state.ranges;
  const at = state.uncertainAt;
  const tail = commentRanges(text.slice(at), { sameLineStrings: true }).map(([start, end]) => [at + start, at + end]);
  return [...state.ranges, ...tail];
}

/**
 * Returns a reader that takes the opening tags in source order and gives the quote for attributes added to each:
 * `"` or `'`, `''` for an unquoted value, or null where the tag is split across strings. Quotes open strings in code and
 * attribute values, never in the text of an element; only Markdown and unknown files are judged by the characters around them.
 * An unquoted value is given only inside a string within a string, so never to a tag that is JSX itself.
 *
 * Where only a full parser could tell what the code means, all later tags get null too: they are reported, never guessed.
 */
export function attributeQuoteReader(text, ignoredRanges, file = '', comments = null) {
  const root = CODE_FILE.test(file) ? 'code' : MARKUP_FILE.test(file) ? 'text' : 'prose';
  const markup = MARKUP_FILE.test(file);
  const newFrame = (kind, more) => ({ kind, depth: 0, parens: [], jsx: JSX_FILE.test(file), ...more });
  const frames = [newFrame(root)];
  const lastClosing = new Map();
  const regexEndFrom = regexReader(text);
  const bothClose = closingReader(text);
  let index = 0;
  let range = 0;
  // The last character that is neither space nor comment, and the start of the current string.
  let before = -1;
  let start = -1;
  let quote = '';
  let nested = '';
  // The quote is an attribute value: it can span lines and has no escapes.
  let value = false;
  // Prose only: a quote that is probably text, avoided until its line ends.
  let loose = '';
  let newLine = false;
  // The `/` that ended a regular expression, and the `)` of a condition such as `if (…)`.
  let regexEnd;
  let conditionEnd;
  let uncertain = false;

  const open = (character, isValue) => {
    quote = character;
    start = index;
    nested = loose = '';
    value = isValue;
  };
  const ignoredEnd = () => {
    if (!ignoredRanges) return -1;
    while (range < ignoredRanges.length && ignoredRanges[range][1] <= index) range += 1;
    return range < ignoredRanges.length && index >= ignoredRanges[range][0] ? ignoredRanges[range][1] : -1;
  };
  const commentEnd = (kind) => {
    if (kind === 'prose' || quote === '`') return ignoredEnd();
    if (quote || kind === 'tag') return -1;
    if (kind === 'style') {
      if (!text.startsWith('/*', index)) return -1;
      const close = text.indexOf('*/', index + 2);
      return close < 0 ? text.length : close + 2;
    }
    if (kind === 'code') {
      const codeEnd = codeCommentEnd(text, index);
      if (codeEnd > index) return codeEnd;
      return comments && text.startsWith('<!--', index) && (before < 0 || expressionStarts(text, before))
        ? htmlCommentEnd(text, index) : -1;
    }
    return text.startsWith('<!--', index) ? htmlCommentEnd(text, index) : -1;
  };
  /** `<T extends U>` holds type parameters. `<T>(` does when no such element is closed further on. */
  const isTypeParameter = (name, end) => {
    if (!name) return false;
    TYPE_CONSTRAINT.lastIndex = end;
    if (name === 'const' || TYPE_CONSTRAINT.test(text)) return true;
    if (!text.startsWith('>(', end)) return false;
    const closing = new RegExp(`</\\s*${name.replaceAll('.', '\\.')}(?![\\w.:-])`, 'g');
    if (!lastClosing.has(name)) lastClosing.set(name, [...text.matchAll(closing)].at(-1)?.index ?? -1);
    if (lastClosing.get(name) < end) return true;
    closing.lastIndex = end;
    uncertain = /\)\s*(?:=>|:)/.test(text.slice(end, closing.exec(text).index));
    return false;
  };
  const readTag = (frame) => {
    TAG.lastIndex = index;
    const match = TAG.exec(text);
    if (!match) return;
    const [, closing, name] = match;
    if (frame.kind === 'code') {
      if (closing && markup && frames.length > 1 && (!frame.jsx || (frame.script && name?.toLowerCase() === 'script'))) {
        // A brace in the text around this tag opened no expression, or a script ends here.
        if (!frame.script || name?.toLowerCase() === 'script') frames.pop();
        else return;
      } else if (closing || !frame.jsx || !expressionStarts(text, before) || isTypeParameter(name, TAG.lastIndex)) return;
    }
    frames.push(newFrame('tag', { closing: Boolean(closing), name, start: index, jsx: frame.jsx }));
    index = TAG.lastIndex - 1;
  };
  const endTag = () => {
    const tag = frames.pop();
    const parent = frames.at(-1);
    if (tag.closing) {
      if (parent.kind === 'text' && frames.length > 1) frames.pop();
    } else if (text[before] !== '/') {
      const lower = markup ? tag.name?.toLowerCase() : null;
      if (lower === 'script') {
        const attributes = text.slice(tag.start, index);
        if (!DATA_SCRIPT.test(attributes)) frames.push(newFrame('code', { script: true, jsx: /\slang\s*=\s*["']?[jt]sx/i.test(attributes) }));
      } else if (lower === 'style') {
        frames.push(newFrame('style', { jsx: false }));
      } else if (parent.kind === 'code' || frames.length > 1) frames.push(newFrame('text', { jsx: tag.jsx }));
    }
  };
  const openBrace = (frame) => {
    if (frame.kind === 'code' || frame.kind === 'prose') frame.depth += 1;
    else if (frame.kind === 'tag' || frame.jsx || BRACE_FILE.test(file) || text[index + 1] === '{') frames.push(newFrame('code', { jsx: frame.jsx }));
  };
  const closeBrace = (frame) => {
    // Text cannot hold a closing brace: an element without an end tag ends with the expression around it.
    while (frame.kind === 'text' && frames.length > 1) {
      frames.pop();
      frame = frames.at(-1);
    }
    if (frame.kind !== 'code' && frame.kind !== 'prose') return;
    if (frame.depth > 0) frame.depth -= 1;
    else if (frames.length > 1 && !frame.script) {
      frames.pop();
      if (frame.template) {
        ({ nested, start, value } = frame.template);
        quote = '`';
      }
    }
  };
  const readString = (character, escaped, charStart = index) => {
    if (character === quote && !escaped) quote = '';
    else if (quote === '`' && !escaped && text.startsWith('${', index)) {
      const { kind, jsx } = frames.at(-1);
      frames.push(newFrame(kind === 'prose' ? 'prose' : 'code', { jsx, template: { nested, start, value } }));
      quote = '';
      index += 1;
    } else if (character === nested && !escaped) nested = '';
    else if (!nested && character !== quote && (character === '"' || character === "'") && !/\w/.test(text[charStart - 1] ?? '') &&
      (before === start || expressionStarts(text, before))) nested = character;
  };
  const readProseQuote = (character) => {
    const afterWord = /\w/.test(text[index - 1] ?? '');
    if (character === '`' ? afterWord || newLine || expressionStarts(text, before) || /[)\]}]/.test(text[before])
      : !afterWord && (newLine || expressionStarts(text, before) || /[)\]]/.test(text[before]) || (text[before] === '}' && before < index - 1))) {
      open(character, false);
    } else if (character === loose) loose = '';
    else if (!afterWord) loose = character;
  };
  const readCharacter = (character) => {
    const frame = frames.at(-1);
    const { kind } = frame;
    if (kind === 'style') {
      if (character === '<' && /^<\/\s*style\b/i.test(text.slice(index))) {
        const end = text.indexOf('>', index);
        frames.pop();
        if (end >= 0) index = end;
      } else if (character === '"' || character === "'") open(character, false);
      return;
    }
    const script = kind === 'code' || kind === 'prose';
    if (isQuote(character)) {
      if (kind === 'code') open(character, false);
      else if (kind === 'prose') readProseQuote(character);
      else if (kind === 'tag' && character !== '`' && text[before] === '=') open(character, true);
    } else if (character === '{') openBrace(frame);
    else if (character === '}') closeBrace(frame);
    else if (character === '<' && kind === 'tag') frame.depth += 1;
    else if (character === '<' && kind !== 'prose') readTag(frame);
    else if (character === '>' && kind === 'tag') {
      if (frame.depth > 0) frame.depth -= text[index - 1] === '=' ? 0 : 1;
      else endTag();
    } else if (character === '(' && kind === 'code') {
      frame.parens.push(/(?:^|[^\w$.])(?:if|while|for|for\s+await|with)$/.test(upTo(text, before)));
    } else if (character === ')' && kind === 'code') {
      if (frame.parens.pop()) conditionEnd = index;
    } else if (character === '/' && script && before !== regexEnd) {
      const head = upTo(text, before);
      const regex = EXPRESSION.test(head) || (kind === 'code' &&
        (before === conditionEnd || /(?:[*/%~^]|(?<!-)-)$/.test(head) || (text[before] === '<' && before < index - 1)));
      if (!regex && (kind !== 'code' || !UNCERTAIN.test(head))) return;
      const end = regexEndFrom(index);
      if (end < 0) return;
      if (regex) regexEnd = index = end;
      // Without any of these in between, both meanings read the same.
      else uncertain = /["'`{}()<\\/]/.test(text.slice(index + 1, end));
    }
  };

  return (token) => {
    for (; index < token.start && !uncertain; index += 1) {
      const comment = commentEnd(frames.at(-1).kind);
      if (comment > index) {
        if (comments) comments.ranges.push([index, comment]);
        index = comment - 1;
        continue;
      }
      let character = text[index];
      let escaped = false;
      const charStart = index;
      if (quote && !value && character === '\\') {
        const from = index;
        while (text[index] === '\\') index += 1;
        const slashes = index - from;
        const hexQuote = slashes % 2 === 1 ? HEX_QUOTE_ESCAPE.exec(text.slice(index - 1, index + 24))?.[0] : null;
        if (hexQuote) {
          if (slashes > 1) {
            uncertain = true;
            continue;
          }
          index += hexQuote.length - 2;
          character = hexQuote.endsWith('2') || hexQuote.endsWith('2}') ? '"' : "'";
          escaped = character === quote;
        } else {
          // An even run is an escaped backslash here, and an escape only for the string inside this one.
          escaped = text[index] !== quote || (index - from) % 2 === 1;
          if (text.startsWith('\r\n', index)) index += 1;
          character = text[index] ?? '';
        }
      }
      if (/\s/.test(character)) {
        if (character === '\n' || character === '\r') {
          loose = '';
          newLine = true;
          if (!escaped && !value && quote !== '`' && !(root === 'prose' && text[start - 1] === '=')) quote = '';
        }
        continue;
      }
      if (quote) readString(character, escaped, charStart);
      else readCharacter(character);
      before = index;
      newLine = false;
    }
    if (comments && uncertain && comments.uncertainAt < 0) comments.uncertainAt = index;
    if (token.end < 0 || uncertain) return null;
    const around = quote || loose;
    if (!around) return '"';
    for (let at = token.nameEnd; at < token.end; at += 1) {
      if (text[at] === '\\' && !value) at += 1;
      else if (text[at] === around) {
        if (codeFollows(text, at + 1)) return null;
        quote = loose = '';
        return '"';
      } else if (around === '`' && text.startsWith('${', at)) {
        const end = closingBracket(text, at + 1);
        if (end > at) at = end;
      }
    }
    if (quote && nested && (root !== 'prose' || bothClose(token.end, nested, quote))) return '';
    return around === '"' ? "'" : '"';
  };
}
