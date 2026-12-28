/** Pure type-text normalization helpers shared by the API comparison implementation. */
const isQuote = (character) => character === '"' || character === "'" || character === '`';

/** Closing quote, skipping escaped delimiters and the types inside template holes. */
function literalEnd(text, start, visitHole) {
  const quote = text[start];
  for (let index = start + 1; index < text.length; index += 1) {
    if (text[index] === '\\') index += 1;
    else if (text[index] === quote) return index;
    else if (quote === '`' && text.startsWith('${', index)) {
      const close = matchingIndex(text, index + 1);
      if (close === -1) break;
      visitHole?.(index + 2, close);
      index = close;
    }
  }
  return text.length - 1;
}

export function normalizeWhitespace(value) {
  const text = String(value ?? '').trim();
  const collapse = (code) => code.replace(/\s+/g, ' ').replace(/\s*([{}()[\],;:?<>])\s*/g, '$1');
  let output = '';
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (!isQuote(text[index])) continue;
    output += collapse(text.slice(start, index));
    start = index;
    index = literalEnd(text, index, (from, to) => {
      output += text.slice(start, from) + normalizeWhitespace(text.slice(from, to));
      start = to;
    });
    output += text.slice(start, index + 1);
    start = index + 1;
  }
  return output + collapse(text.slice(start));
}

const PAIRS = Object.freeze({ '(': ')', '[': ']', '{': '}', '<': '>' });

/** Whether the character at `index` is the `>` of an arrow, which closes no type argument list. */
const isArrowHead = (text, index) => text[index] === '>' && text[index - 1] === '=';

export function matchingIndex(text, start) {
  const opening = text[start];
  const closing = PAIRS[opening];
  if (!closing) return -1;
  let depth = 0;
  for (let index = start; index < text.length; index += 1) {
    const character = text[index];
    if (isQuote(character)) {
      index = literalEnd(text, index);
      continue;
    }
    if (character === opening) depth += 1;
    else if (character === closing && !isArrowHead(text, index)) {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

export function splitTopLevel(text, delimiters) {
  const wanted = new Set(Array.isArray(delimiters) ? delimiters : [delimiters]);
  const parts = [];
  let start = 0;
  const stack = [];
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (isQuote(character)) {
      index = literalEnd(text, index);
      continue;
    }
    if (PAIRS[character]) stack.push(PAIRS[character]);
    else if (stack.at(-1) === character && !isArrowHead(text, index)) stack.pop();
    else if (stack.length === 0 && wanted.has(character)) {
      parts.push(text.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

export function findTopLevel(text, wanted, skipArrows = false) {
  const stack = [];
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (isQuote(character)) {
      index = literalEnd(text, index);
      continue;
    }
    if (stack.length === 0 && wanted.includes(character) && !(skipArrows && text.startsWith('=>', index))) return index;
    if (PAIRS[character]) stack.push(PAIRS[character]);
    else if (stack.at(-1) === character && !isArrowHead(text, index)) stack.pop();
  }
  return -1;
}

/** A top-level arrow owns the entire remaining return type, including unions. */
export function functionArrowIndex(text) {
  if (!text.includes('=>')) return -1;
  const index = findTopLevel(text, '=');
  return index >= 0 && text.startsWith('=>', index) ? index : -1;
}

export function stripOuterParens(text) {
  let value = text.trim();
  while (value.startsWith('(') && matchingIndex(value, 0) === value.length - 1) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

function normalizeBalancedChildren(text) {
  let output = '';
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (isQuote(character)) {
      const end = literalEnd(text, index);
      output += text.slice(index, end + 1);
      index = end;
      continue;
    }
    if (PAIRS[character]) {
      const end = matchingIndex(text, index);
      if (end > index) {
        const inner = text.slice(index + 1, end);
        if (character === '{') {
          // Object members nested inside a parameter list still own their respective unions.
          output += normalizeType(text.slice(index, end + 1));
        } else {
          // Generic arguments, tuple elements and parameters each own their unions.
          // Keep the label (including rest and optional markers) outside the sort.
          const normalizedInner = splitTopLevel(inner, ',').map((part) => {
            const label = character !== '<' && /^\s*(?:\.\.\.)?[\w$]+\s*\??\s*:/.exec(part)?.[0];
            return label ? normalizeWhitespace(label) + normalizeType(part.slice(label.length)) : normalizeType(part);
          }).join(',');
          output += `${character}${normalizedInner}${PAIRS[character]}`;
        }
        index = end;
        continue;
      }
    }
    output += character;
  }
  return output;
}

function normalizeObjectMember(member) {
  const value = member.trim();
  if (!value) return '';
  const colon = findTopLevel(value, ':');
  if (colon === -1) return normalizeWhitespace(normalizeBalancedChildren(value));
  return `${normalizeWhitespace(value.slice(0, colon))}:${normalizeType(value.slice(colon + 1))}`;
}

export function normalizeType(typeText) {
  let value = stripOuterParens(String(typeText ?? 'unknown'));
  // A leading `|` before the first member (this codebase's generated multi-line union style,
  // `| 'a'\n| 'b'`) carries no meaning of its own. Strip it up front, before counting members:
  // otherwise a union that CURRENTLY has exactly one member normalizes with the bar still
  // attached (splitTopLevel's leading empty segment gets filtered out, so the member count reads
  // as 1 and the code below never takes the union branch that would strip it). That stray "|"
  // then reappears as a bogus empty-string atom when typeAtoms() re-splits the result, so the
  // moment a second member is added the atom-count comparison desyncs and a purely additive
  // change (e.g. a component's event union gaining its second event) reads as breaking.
  value = value.replace(/^\s*\|\s*/, '');
  const arrow = functionArrowIndex(value);
  if (arrow >= 0) {
    const signature = normalizeWhitespace(normalizeBalancedChildren(value.slice(0, arrow)));
    return `${signature}=>${normalizeType(value.slice(arrow + 2))}`;
  }
  const union = splitTopLevel(value, '|').map((part) => part.trim()).filter(Boolean);
  const operand = (part, operator) => {
    const normalized = normalizeType(part);
    // Parentheses delimit a callback in an outer union, and a union operand in
    // an intersection. Dropping them moves undefined into the callback result
    // or changes which alternatives are subject to the intersection.
    const grouped = stripOuterParens(part) !== part;
    return grouped && (normalized.includes('=>') || (operator === '&' && splitTopLevel(normalized, '|').length > 1))
      ? `(${normalized})` : normalized;
  };
  if (union.length > 1) return [...new Set(union.map((part) => operand(part, '|')))].sort().join('|');
  const intersection = splitTopLevel(value, '&').map((part) => part.trim()).filter(Boolean);
  if (intersection.length > 1) {
    return [...new Set(intersection.map((part) => operand(part, '&')))].sort().join('&');
  }
  if (value.startsWith('{') && matchingIndex(value, 0) === value.length - 1) {
    const members = splitTopLevel(value.slice(1, -1), [';', ','])
      .map(normalizeObjectMember)
      .filter(Boolean)
      .sort();
    return `{${members.join(';')}}`;
  }
  value = normalizeBalancedChildren(value);
  return normalizeWhitespace(value);
}
