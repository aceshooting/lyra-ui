// The strings a template or call expression can evaluate to, as far as its source proves them.

import { closingBracket, codeCommentEnd, isQuote, quotedEnd } from './migration-lexer.mjs';

const ABSENT = /^(?:undefined|null|false|void 0)$/;
const ASSERTION = /^(?:as|satisfies)(?![\w$])/;

/** The range without the whitespace, comments and non-null assertions around it. */
function trimmed(text, start, end) {
  let from = -1;
  let to = start;
  for (let index = start; index < end;) {
    const comment = codeCommentEnd(text, index);
    if (comment > 0) index = Math.min(comment, end);
    else if (/\s/.test(text[index])) index += 1;
    else {
      if (from < 0) from = index;
      index = isQuote(text[index]) ? Math.min(end, Math.max(index + 1, quotedEnd(text, index))) : index + 1;
      to = index;
    }
  }
  if (from < 0) return [start, start];
  while (to > from && text[to - 1] === '!') to -= 1;
  return [from, to];
}

/** Top-level operators of an expression as [index, operator]; null when its brackets or quotes are unbalanced. */
function operatorsOf(text, start, end) {
  const found = [];
  for (let index = start; index < end;) {
    const comment = codeCommentEnd(text, index);
    const character = text[index];
    if (comment > 0) index = comment;
    else if (isQuote(character)) {
      const next = quotedEnd(text, index);
      if (next <= index + 1 || next > end || text[next - 1] !== character) return null;
      index = next;
    } else if ('([{'.includes(character)) {
      const next = closingBracket(text, index);
      if (next <= index || next >= end) return null;
      index = next + 1;
    } else if (['??', '||', '&&'].includes(text.slice(index, index + 2))) {
      found.push([index, text.slice(index, index + 2)]);
      index += 2;
    } else if (character === '?' && text[index + 1] === '.') index += 2;
    else if ('?:,'.includes(character)) {
      found.push([index, character]);
      index += 1;
    } else if (/[\w$]/.test(character)) {
      if (index > start && ASSERTION.test(text.slice(index, end))) found.push([index, 'as']);
      index += /^[\w$]+/.exec(text.slice(index, end))[0].length;
    } else index += 1;
  }
  return found;
}

/**
 * Every string that the expression in `text` between `start` and `end` can be, as
 * `{ value, start, end, typed }`, or null when the source does not prove it. The value null stands for
 * no value (`undefined`, `null`, `false`). Reads parentheses, `as` and `satisfies`, `!`, templates without
 * parts, conditionals and the logical operators. `typed` marks a string whose assertion names a type.
 */
export function staticStrings(text, start = 0, end = text.length) {
  const [from, to] = trimmed(text, start, end);
  const operators = from < to ? operatorsOf(text, from, to) : null;
  if (!operators || operators.some(([, operator]) => operator === ',')) return null;
  const union = (...ranges) => {
    const parts = ranges.map((range) => staticStrings(text, ...range));
    return parts.includes(null) ? null : parts.flat();
  };
  const question = operators.findIndex(([, operator]) => operator === '?');
  if (question >= 0) {
    let depth = 0;
    const colon = operators.slice(question).find(([, operator]) => {
      if (operator === '?') depth += 1;
      else if (operator === ':') depth -= 1;
      return depth === 0;
    });
    return colon ? union([operators[question][0] + 1, colon[0]], [colon[0] + 1, to]) : null;
  }
  const either = operators.findLast(([, operator]) => operator === '||' || operator === '??');
  if (either) return union([from, either[0]], [either[0] + 2, to]);
  const both = operators.findLast(([, operator]) => operator === '&&');
  if (both) {
    const last = staticStrings(text, both[0] + 2, to);
    return last && [...last, { value: null, start: from, end: from, typed: false }];
  }
  const assertion = operators.find(([, operator]) => operator === 'as');
  if (assertion) {
    const constant = /^as\s+const\s*$/.test(text.slice(assertion[0], to));
    return staticStrings(text, from, assertion[0])?.map((entry) => (constant ? entry : { ...entry, typed: true })) ?? null;
  }
  if (text[from] === '(' && closingBracket(text, from) === to - 1) return staticStrings(text, from + 1, to - 1);
  if (ABSENT.test(text.slice(from, to))) return [{ value: null, start: from, end: to, typed: false }];
  if (!isQuote(text[from]) || quotedEnd(text, from) !== to) return null;
  const value = text.slice(from + 1, to - 1);
  return value.includes('\\') || (text[from] === '`' && value.includes('${')) ? null
    : [{ value, start: from + 1, end: to - 1, typed: false }];
}

/** The range of an expression without its parentheses, type assertions, comments and `!`. */
export function unwrappedRange(text, start, end) {
  const [from, to] = trimmed(text, start, end);
  const assertion = from < to ? operatorsOf(text, from, to)?.find(([, operator]) => operator === 'as') : null;
  if (assertion) return unwrappedRange(text, from, assertion[0]);
  return text[from] === '(' && closingBracket(text, from) === to - 1 ? unwrappedRange(text, from + 1, to - 1) : [from, to];
}

/** Whether an expression chooses between values or is a list, so that one name in it does not stand for its result. */
export function isCompound(text) {
  const [from, to] = unwrappedRange(text, 0, text.length);
  return operatorsOf(text, from, to)?.some(([, operator]) => operator !== 'as') ?? true;
}

/** Whether a type assertion other than `as const` follows a literal that ends at `end`. */
export const assertsType = (text, end) => /^\s*(?:as(?!\s+const\b)|satisfies)\s/.test(text.slice(end, end + 40));

/** The argument ranges of the call whose parenthesis opens at `open`. */
export function argumentRanges(text, open) {
  const close = closingBracket(text, open);
  const operators = close < 0 ? null : operatorsOf(text, open + 1, close);
  if (!operators) return [];
  const commas = operators.filter(([, operator]) => operator === ',').map(([index]) => index);
  return [open, ...commas].map((from, index) => [from + 1, commas[index] ?? close]);
}

/** The top-level keys of the object literal between `start` and `end`, with their source offsets. */
export function objectKeyOffsets(text, start, end) {
  const [from] = unwrappedRange(text, start, end);
  if (text[from] !== '{') return [];
  return argumentRanges(text, from).flatMap(([first, last]) => {
    const [keyStart, keyEnd] = trimmed(text, first, last);
    const match = /^(?:async\s+)?(['"]?)([\w$-]+)\1\s*(?:[:(,]|$)/.exec(text.slice(keyStart, keyEnd));
    if (!match) return [];
    const offset = keyStart + match[0].indexOf(match[2]);
    return [{ key: match[2], offset }];
  });
}

/** The keys of the object literal between `start` and `end`, without computed keys and spreads. */
export function objectKeys(text, start, end) {
  return objectKeyOffsets(text, start, end).map(({ key }) => key);
}
