// What the Lyra rename profile reads out of a text: string literals, selectors, elements and template bindings.

import { VOID_HTML_TAGS, camelCase, findTagEnd, kebabCase } from './migration-analysis.mjs';
import { quotedEnd } from './migration-lexer.mjs';

const SELECTOR_LOOKBEHIND = 256;

/** Single- and double-quoted string literals outside comments; template literals stay opaque. */
export function quotedStringRanges(text, inComment) {
  const ranges = [];
  let index = 0;
  while (index < text.length) {
    const quote = text[index];
    if (inComment(index) || (quote !== '"' && quote !== "'" && quote !== '`')) {
      index += 1;
      continue;
    }
    const start = index;
    if (quote === '`') {
      index = quotedEnd(text, start);
      continue;
    }
    index += 1;
    while (index < text.length && text[index] !== quote && text[index] !== '\n') {
      if (text[index] === '\\') index += 1;
      index += 1;
    }
    index += 1;
    ranges.push([start, index]);
  }
  return ranges;
}

/** The type selector of the compound selector that ends at `index`, lowercased, or null. */
export function compoundTypeBefore(text, index) {
  let start = index;
  let brackets = 0;
  let parens = 0;
  const limit = Math.max(0, index - SELECTOR_LOOKBEHIND);
  while (start > limit) {
    const character = text[start - 1];
    if (character === ']') brackets += 1;
    else if (character === '[') {
      if (brackets === 0) break;
      brackets -= 1;
    } else if (character === ')') parens += 1;
    else if (character === '(') {
      if (parens === 0) break;
      parens -= 1;
    } else if (brackets === 0 && parens === 0 && /[\s,>+~{};'"`]/.test(character)) break;
    start -= 1;
  }
  if (start === limit && limit > 0) return null;
  const compound = text.slice(start, index);
  // Svelte scopes a component selector as `:global(lr-x)::part(y)`.
  return (/^:global\(\s*([A-Za-z][\w-]*)\s*\)$/.exec(compound) ?? /^([A-Za-z][\w-]*)/.exec(compound))?.[1].toLowerCase() ?? null;
}

export function mentionedTags(text, tags, inComment) {
  const found = new Set();
  for (const tag of tags) {
    for (const match of text.matchAll(new RegExp(`(?<![\\w-])${tag}(?![\\w-])`, 'g'))) {
      if (!inComment(match.index)) {
        found.add(tag);
        break;
      }
    }
  }
  return found;
}

export function elementPairs(text, tag, inComment) {
  const pairs = [];
  const stack = [];
  for (const match of text.matchAll(new RegExp(`<(/)?${tag}(?=[\\s/>])`, 'g'))) {
    if (inComment(match.index)) continue;
    const end = findTagEnd(text, match.index + match[0].length);
    if (end < 0) continue;
    if (match[1]) {
      const opening = stack.pop();
      if (opening) pairs.push({ opening, closingStart: match.index });
    } else if (!/\/\s*>$/.test(text.slice(match.index, end + 1))) {
      stack.push({ start: match.index, end });
    }
  }
  return pairs;
}

export function directChildTokens(text, start, end, inComment) {
  const children = [];
  const stack = [];
  const pattern = /<(\/)?([A-Za-z][\w.:-]*)(?=[\s/>])/g;
  pattern.lastIndex = start;
  for (let match = pattern.exec(text); match && match.index < end; match = pattern.exec(text)) {
    if (inComment(match.index)) continue;
    const tokenEnd = findTagEnd(text, match.index + match[0].length);
    if (tokenEnd < 0 || tokenEnd >= end) break;
    const name = match[2].toLowerCase();
    if (match[1]) {
      const index = stack.lastIndexOf(name);
      if (index >= 0) stack.length = index;
    } else {
      const nameStart = match.index + 1;
      if (stack.length === 0) children.push({ tag: name, start: match.index, nameStart, nameEnd: nameStart + match[2].length, end: tokenEnd });
      const selfClosing = /\/\s*>$/.test(text.slice(match.index, tokenEnd + 1));
      if (!selfClosing && !VOID_HTML_TAGS.has(name)) stack.push(name);
    }
    pattern.lastIndex = tokenEnd + 1;
  }
  return children;
}

/** An event listener binding in any supported template syntax, or null. */
export function markupEventName(rawName) {
  if (/^\(lr-[a-z0-9-]+\)$/.test(rawName)) return { name: rawName.slice(1, -1), offset: 1 };
  if (rawName.startsWith('onlr-')) return { name: rawName.slice(2).replace(/Capture$/, ''), offset: 2 };
  for (const [prefix, separator] of [['@', '.'], ['v-on:', '.'], ['on:', '|']]) {
    if (rawName.startsWith(prefix)) return { name: rawName.slice(prefix.length).split(separator)[0], offset: prefix.length };
  }
  return null;
}

/**
 * An attribute or property binding: `form` is `attribute`, `property`, or `member` (Vue's `:x`,
 * which binds a property when the element has one and an attribute otherwise).
 */
export function markupMemberBinding(attribute) {
  const raw = attribute.rawName;
  let match;
  if (raw.startsWith('?')) return { form: 'attribute', offset: 1, name: raw.slice(1), dynamic: true };
  if ((match = /^\[attr\.([^\]]+)\]$/.exec(raw))) return { form: 'attribute', offset: 6, name: match[1], dynamic: true };
  if ((match = /^\[([A-Za-z_$][\w$]*)\]$/.exec(raw))) return { form: 'property', offset: 1, name: match[1], dynamic: true };
  if (raw.startsWith('.')) return { form: 'property', offset: 1, name: raw.slice(1), dynamic: true };
  if (raw.startsWith('bind:')) return { form: 'property', offset: 5, name: raw.slice(5).split('|')[0], dynamic: true };
  for (const prefix of ['v-bind:', ':']) {
    if (raw.startsWith(prefix)) return { form: 'member', offset: prefix.length, name: raw.slice(prefix.length).split('.')[0], dynamic: true };
  }
  if (!/^[A-Za-z][\w-]*$/.test(raw) || raw.startsWith('onlr-')) return null;
  const dynamic = attribute.valueKind === 'expression' || /\$\{|\{\{/.test(attribute.value ?? '');
  return { form: /[A-Z]/.test(raw) ? 'property' : 'attribute', offset: 0, name: raw, dynamic };
}

/**
 * The surface members a binding can reach, as [kind, name] pairs. JSX (and Svelte) `name={value}` sets
 * the property when the element has one and the attribute otherwise, like Vue's `:name`; in HTML and
 * in a Lit template the same spelling only ever sets the attribute.
 */
export function bindingForms(binding, attribute, assignsProperties) {
  if (binding.form === 'member') return [['property', camelCase(binding.name)], ['attribute', kebabCase(binding.name)]];
  const own = [binding.form, binding.name];
  return assignsProperties && binding.form === 'attribute' && binding.offset === 0 && attribute.value?.startsWith('{')
    ? [own, ['property', binding.name]]
    : [own];
}

export function attributeEnd(text, attribute) {
  if (attribute.valueEnd === null) return attribute.nameEnd;
  const quote = text[attribute.valueStart - 1];
  return (quote === '"' || quote === "'") && text[attribute.valueEnd] === quote ? attribute.valueEnd + 1 : attribute.valueEnd;
}

export function boundMemberNames(attributes) {
  const names = new Set();
  for (const attribute of attributes) {
    const binding = markupMemberBinding(attribute);
    if (binding) names.add(kebabCase(binding.name));
  }
  return names;
}
