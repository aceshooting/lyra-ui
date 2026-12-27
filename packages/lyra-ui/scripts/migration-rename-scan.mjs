// What the Lyra rename profile reads out of a text: string literals, selectors, elements and template bindings.

import { VOID_HTML_TAGS, camelCase, findTagEnd, kebabCase, openingTagBraceGroups, parseTagAttributes } from './migration-analysis.mjs';
import { closingBracket, quotedEnd } from './migration-lexer.mjs';
import { argumentRanges, staticStrings, unwrappedRange } from './migration-static-values.mjs';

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

/** The tags that a file uses, by their name or by the class of the element, such as `LyraTable` for `lr-table`. */
export function mentionedTags(text, tags, inComment) {
  const found = new Set();
  for (const tag of tags) {
    const className = `Lyra${tag.slice(2).replace(/-([a-z0-9])/g, (_match, letter) => letter.toUpperCase())}`;
    for (const match of text.matchAll(new RegExp(`(?<![\\w-])(?:${tag}|${className})(?![\\w-])`, 'g'))) {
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

/**
 * The strings a template attribute can hold, like staticStrings(); null when it is computed. A Vue `:name`
 * or an Angular `[name]` holds an expression, also between quotes.
 */
export function attributeStrings(text, attribute, bound = false) {
  if (attribute.valueStart === null) return bound ? null : [{ value: '', start: attribute.nameStart, end: attribute.nameStart, typed: false }];
  const { valueStart, valueEnd } = attribute;
  const value = text.slice(valueStart, valueEnd);
  if (bound && !/^\$?\{/.test(value)) return staticStrings(text, valueStart, valueEnd);
  const lead = /^(?:\$\{|\{\{?)/.exec(value)?.[0];
  if (lead && closingBracket(text, valueStart + lead.indexOf('{')) === valueEnd - 1) {
    return staticStrings(text, valueStart + lead.length, valueEnd - (lead === '{{' ? 2 : 1));
  }
  return attribute.valueKind === 'expression' || /[{}]/.test(value) ? null : [{ value, start: valueStart, end: valueEnd, typed: false }];
}

/** The prefix of an attribute that binds an expression to `name`: Vue `:x`, `v-bind:x` and `.x`, with modifiers, or Angular `[x]`. */
export const expressionBinding = (rawName, names) =>
  new RegExp(`^(:|v-bind:|\\[(?:attr\\.)?|\\.)?(?:${names})(?:\\]|(?:\\.(?:prop|attr|camel))+)?$`).exec(rawName);

/**
 * The slots a child element can name: `names` as from staticStrings(), with '' for the default slot, and
 * `unknown` with the ranges that can set another one: a computed name or a later spread.
 */
export function childSlot(text, child) {
  let names = [{ value: '', start: child.nameStart, end: child.nameStart, typed: false }];
  let unknown = openingTagBraceGroups(text, child)
    .filter((group) => group.body.startsWith('...') || group.body === 'slot').map((group) => [group.start, group.end]);
  const take = (values, attribute) => {
    names = values?.map((entry) => (entry.value === null ? { ...entry, value: '' } : entry)) ?? [];
    // The last one wins, so a spread in front of the name cannot change it.
    unknown = values ? unknown.filter(([start]) => start > attribute.nameStart)
      : [[attribute.nameStart, attribute.valueEnd ?? attribute.nameEnd]];
  };
  for (const attribute of parseTagAttributes(text, child)) {
    const { rawName, nameStart, nameEnd } = attribute;
    const binding = expressionBinding(rawName, 'slot');
    const prefix = ['v-slot:', '#'].find((candidate) => rawName.startsWith(candidate));
    if (binding) take(attributeStrings(text, attribute, Boolean(binding[1])), attribute);
    else if (rawName === 'v-slot') take([{ value: '', start: nameStart, end: nameStart, typed: false }], attribute);
    else if (prefix) {
      const start = nameStart + prefix.length;
      const value = text.slice(start, nameEnd);
      take(value.startsWith('[') ? staticStrings(text, start + 1, nameEnd - 1)
        : [{ value: value === 'default' ? '' : value, start, end: nameEnd, typed: false }], attribute);
    } else if (rawName === 'v-bind' || (rawName.startsWith('${') && !/^\$\{\s*ref\s*\(/.test(rawName))) {
      unknown.push([nameStart, attribute.valueEnd ?? nameEnd]);
    }
  }
  return { child, names, unknown };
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

/**
 * An event listener binding in any supported template syntax, or null. An Angular `(name)` or React
 * `onname` counts for an `lr-` name, or for one of the `mirrors` that the element is known to dispatch.
 */
export function markupEventName(rawName, mirrors = []) {
  const known = (name) => /^lr-[a-z0-9-]+$/.test(name) || mirrors.includes(name);
  if (/^\(.+\)$/.test(rawName) && known(rawName.slice(1, -1))) return { name: rawName.slice(1, -1), offset: 1 };
  if (rawName.startsWith('onlr-') || (rawName.startsWith('on') && known(rawName.slice(2).replace(/Capture$/, '')))) {
    return { name: rawName.slice(2).replace(/Capture$/, ''), offset: 2 };
  }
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
  if ((match = /^\[\(([A-Za-z_$][\w$]*)\)\]$/.exec(raw))) return { form: 'property', offset: 2, name: match[1], dynamic: true };
  if ((match = /^\[([A-Za-z_$][\w$]*)\]$/.exec(raw))) return { form: 'property', offset: 1, name: match[1], dynamic: true };
  if (raw.startsWith('.')) return { form: 'property', offset: 1, name: raw.slice(1), dynamic: true };
  if (raw.startsWith('bind:')) return { form: 'property', offset: 5, name: raw.slice(5).split('|')[0], dynamic: true };
  for (const prefix of ['v-bind:', 'v-model:', ':']) {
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

export function boundMemberNames(attributes, shorthands = []) {
  const names = new Set(shorthands.map(kebabCase));
  for (const attribute of attributes) {
    const binding = markupMemberBinding(attribute);
    if (binding) names.add(kebabCase(binding.name));
  }
  return names;
}

const memberKey = (name) => name.replaceAll('-', '').toLowerCase();

/** Whether another attribute of the element, or a Svelte `{name}`, binds `name` as an attribute or as a property. */
export function bindsMember(attributes, shorthands, name, except) {
  return shorthands.some((shorthand) => memberKey(shorthand) === memberKey(name)) || attributes.some((attribute) => {
    const binding = attribute === except ? null : markupMemberBinding(attribute);
    return Boolean(binding) && memberKey(binding.name) === memberKey(name);
  });
}

// The receiver of a call: a member chain whose segments may be calls with flat arguments
// (`document.querySelector('lr-x')`, `this.#card!`).
const RECEIVER_BEFORE = /([A-Za-z_$][\w$]*(?:\s*(?:\?\.|\.)\s*#?[A-Za-z_$][\w$]*|\s*\([^()\n]*\)|\s*!(?!=))*)\s*$/;
// A handler argument that is a plain reference. A function expression creates a new function on
// every call, so only a reference can make two registrations the same listener.
const REFERENCE = /^[A-Za-z_$][\w$]*(?:\s*(?:\?\.|\.)\s*#?[A-Za-z_$][\w$]*)*$/;

/** The expression whose method or member is named at `end`; 'window' without one, null when it is not a plain chain. */
export function receiverBefore(text, end) {
  const before = text.slice(Math.max(0, end - 300), end);
  const access = /\s*(?:\?\.|\.)\s*$/.exec(before);
  // `addEventListener(…)` alone is the window's.
  if (!access) return 'window';
  const subject = before.slice(0, access.index).replace(/[\s!]+$/, '');
  if (subject.endsWith(')')) {
    for (let open = subject.lastIndexOf('('); open >= 0; open = open ? subject.lastIndexOf('(', open - 1) : -1) {
      if (closingBracket(subject, open) !== subject.length - 1) continue;
      if (!/[\w$\])]\s*$/.test(subject.slice(0, open))) return subject.slice(...unwrappedRange(subject, open, subject.length));
      break;
    }
  }
  return RECEIVER_BEFORE.exec(subject)?.[1] ?? null;
}

/**
 * The `addEventListener()` and `removeEventListener()` calls that name a receiver and a handler by reference:
 * `identity` is equal for calls with the same two, `names` is as from staticStrings().
 */
export function listenerCalls(text, inComment) {
  const calls = [];
  for (const match of text.matchAll(/(?<![\w$])(?:add|remove)EventListener\s*\(/g)) {
    if (inComment(match.index)) continue;
    const [name, listener] = argumentRanges(text, match.index + match[0].length - 1);
    if (!listener) continue;
    const handler = text.slice(...unwrappedRange(text, ...listener));
    const receiver = REFERENCE.test(handler) ? receiverBefore(text, match.index) : null;
    if (receiver) calls.push({ identity: `${receiver}\u0000${handler}`.replace(/[\s!?]/g, ''), names: staticStrings(text, ...name) });
  }
  return calls;
}

// A receiver that ends in a call which names its element: `document.querySelector('lr-x')`.
const SELECTED = /\b(?:querySelector|closest|createElement)\s*\(\s*(['"`])([A-Za-z][\w-]*)\1\s*\)!?$/;
const ASSIGNED_MEMBER =
  /\b(?:querySelector|closest|createElement)\s*(?:<[^>\n]+>)?\(\s*(['"`])(lr-[a-z0-9-]+)\1\s*\)\s*!?\s*(?:\?\.|\.)\s*([A-Za-z_$][\w$]*)\s*(?:\?\?|\|\||&&|[-+])?=(?![=>])/g;

/**
 * Whether scripts in `text` write a member of an element, as `(tag, from, to) => 'written' | 'computed' | false`:
 * by an attribute call on the tag or on an element that the source does not name, or by an assignment on the
 * tag. 'computed' is a call on the tag whose attribute name the source does not show.
 */
export function scriptWrites(text, inComment) {
  const writes = [];
  for (const match of text.matchAll(/(?<![\w$])(?:set|remove|toggle)Attribute\s*\(/g)) {
    if (inComment(match.index)) continue;
    const receiver = receiverBefore(text, match.index);
    // `this` and a call without a receiver are the class that contains them.
    if (receiver === 'this' || receiver === 'window') continue;
    const [name] = argumentRanges(text, match.index + match[0].length - 1);
    if (name) writes.push({ tag: SELECTED.exec(receiver ?? '')?.[2].toLowerCase() ?? null, names: staticStrings(text, ...name)?.map(({ value }) => value ?? '') });
  }
  for (const match of text.matchAll(ASSIGNED_MEMBER)) {
    if (!inComment(match.index)) writes.push({ tag: match[2], names: [match[3]] });
  }
  return (tag, from, to) => {
    // `readonly` and `readOnly` differ in case only, so there only the exact new name counts.
    const same = memberKey(from) === memberKey(to) ? (name) => name === to : (name) => memberKey(name) === memberKey(to);
    if (writes.some((write) => (write.tag ?? tag) === tag && write.names?.some(same))) return 'written';
    return writes.some((write) => write.tag === tag && !write.names) && 'computed';
  };
}

/** The `lr-` names of the events that the code constructs itself. */
export function constructedEventNames(text, inComment) {
  const names = new Set();
  for (const match of text.matchAll(/\bnew\s+(?:CustomEvent|Event)\s*(?:<[^()]{0,300}>\s*)?\(/g)) {
    const [name] = inComment(match.index) ? [] : argumentRanges(text, match.index + match[0].length - 1);
    for (const { value } of (name && staticStrings(text, ...name)) ?? []) if (/^lr-[a-z0-9-]+$/.test(value ?? '')) names.add(value);
  }
  return names;
}
