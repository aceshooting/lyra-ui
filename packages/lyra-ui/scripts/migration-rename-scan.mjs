// What the Lyra rename profile reads out of a text: string literals, selectors, elements and template bindings.

import { VOID_HTML_TAGS, camelCase, findTagEnd, kebabCase, locationAt, openingTagBraceGroups, parseTagAttributes, regexEscape, scanCommentRanges } from './migration-analysis.mjs';
import { closingBracket, htmlCommentRanges, mergeRanges, quotedEnd, rangeTester, templateLiteralRanges } from './migration-lexer.mjs';
import { argumentRanges, objectKeys, staticStrings, unwrappedRange } from './migration-static-values.mjs';

const SELECTOR_LOOKBEHIND = 256;
const STYLESHEET_FILE = /\.(?:css|scss|sass|less|pcss|styl)$/i;
const MARKUP_FILE = /\.(?:html?|xhtml|md|markdown|vue|svelte)$/i;
export const LISTENER_CALL_BEFORE = /(?:\b(?:add|remove)EventListener|\bHostListener)\s*\(\s*$/;
export const TAG_API_CALL_BEFORE =
  /(?:\b(?:createElement|querySelector(?:All)?|closest|matches|unsafeStatic|literal)|\bcustomElements\s*\.\s*(?:get|whenDefined|define))\s*(?:<[^>\n]+>)?\(\s*$/;

/** [start, end] of every `tag`-tagged template literal body (Lit `html`, `svg` or `css`). */
export function taggedTemplateRanges(text, tags, inComment) {
  const ranges = [];
  for (const match of text.matchAll(new RegExp(`\\b(?:${tags.join('|')})\\s*\``, 'g'))) {
    if (inComment(match.index)) continue;
    const open = match.index + match[0].length - 1;
    ranges.push([open, quotedEnd(text, open)]);
  }
  return mergeRanges(ranges);
}

/**
 * Comment ranges for the rename profile: the shared scanner's, plus HTML comments it cannot see --
 * every `<!-- -->` in a markup file, and those inside template literals (Lit `html` templates,
 * inline Angular templates) in a script, and the CSS comments of its `css` templates and `<style>`
 * blocks. Names inside them are never rewritten, and they can carry acknowledgements.
 */
export function renameIgnoredRanges(text, file) {
  const base = mergeRanges(scanCommentRanges(text, file));
  const inBase = rangeTester(base);
  const extra = [];
  const addHtmlComments = (start, end) => {
    extra.push(...htmlCommentRanges(text, start, end).filter(([offset]) => !inBase(offset)));
  };
  if (MARKUP_FILE.test(file)) addHtmlComments(0, text.length);
  else if (!STYLESHEET_FILE.test(file)) {
    for (const [start, end] of templateLiteralRanges(text, inBase)) addHtmlComments(start, end);
    for (const [start, end] of stylesheetRanges(text, file, inBase)) {
      for (const match of text.slice(start, end).matchAll(/\/\*[\s\S]*?(?:\*\/|$)/g)) {
        if (!inBase(start + match.index)) extra.push([start + match.index, start + match.index + match[0].length]);
      }
    }
  }
  return mergeRanges([...base, ...extra]);
}

export function stylesheetRanges(text, file, inComment) {
  if (STYLESHEET_FILE.test(file)) return [[0, text.length]];
  const ranges = [];
  for (const match of text.matchAll(/<style(?:\s[^>]*)?>[\s\S]*?<\/style\s*>/gi)) {
    ranges.push([match.index, match.index + match[0].length]);
  }
  return mergeRanges([...ranges, ...taggedTemplateRanges(text, ['css'], inComment)]);
}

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
  // Svelte scopes a component selector as `:global(lr-x)::part(y)`; `:is()` and `:where()` can hold one type as well.
  return (/^:(?:global|is|where)\(\s*([A-Za-z][\w-]*)\s*\)/.exec(compound) ?? /^([A-Za-z][\w-]*)/.exec(compound))?.[1].toLowerCase() ?? null;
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
 * which binds a property when the element has one and an attribute otherwise). `twoWay` marks a
 * binding that also copies the value of the element back.
 */
export function markupMemberBinding(attribute) {
  const raw = attribute.rawName;
  let match;
  if (raw.startsWith('?')) return { form: 'attribute', offset: 1, name: raw.slice(1), dynamic: true };
  if ((match = /^\[attr\.([^\]]+)\]$/.exec(raw))) return { form: 'attribute', offset: 6, name: match[1], dynamic: true };
  if ((match = /^\[\(([A-Za-z_$][\w$]*)\)\]$/.exec(raw))) return { form: 'property', offset: 2, name: match[1], dynamic: true, twoWay: true };
  if ((match = /^\[([A-Za-z_$][\w$]*)\]$/.exec(raw))) return { form: 'property', offset: 1, name: match[1], dynamic: true };
  if (raw.startsWith('.')) return { form: 'property', offset: 1, name: raw.slice(1), dynamic: true };
  if (raw.startsWith('bind:')) return { form: 'property', offset: 5, name: raw.slice(5).split('|')[0], dynamic: true, twoWay: true };
  for (const prefix of ['v-bind:', 'v-model:', ':']) {
    if (raw.startsWith(prefix)) {
      return { form: 'member', offset: prefix.length, name: raw.slice(prefix.length).split('.')[0], dynamic: true, ...(prefix === 'v-model:' ? { twoWay: true } : {}) };
    }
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

export function attributeEnd(attribute) {
  return attribute.valueEnd === null ? attribute.nameEnd : attribute.valueEnd + attribute.quoteLength;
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

/**
 * The Lyra element that `receiver` holds, as its `tag` and, when an id names it, its opening `token`: a variable
 * that the file sets once, from a call that names the element or from the id of one element in the file.
 * `created` marks an element that a script makes, whose content no markup shows.
 */
export function receiverElement(text, receiver, openingTokens) {
  if (!receiver || !/^[A-Za-z_$][\w$]*[?!]?$/.test(receiver)) return null;
  const name = regexEscape(receiver.replace(/[?!]$/, ''));
  const assigned = [...text.matchAll(new RegExp(`(?<![\\w$.])${name}\\s*(?::[^=;\\n]+)?=(?![=>])\\s*`, 'g'))];
  // A parameter, a loop variable or a destructured name can be another element.
  const bound = new RegExp([
    `(?<!\\b(?:if|while|switch)\\s*)\\((?:[^()]*,)?\\s*${name}\\s*(?:[?:,=][^()]*)?\\)\\s*(?::[^={]+)?(?:=>|\\{)`,
    `(?<![\\w$.])${name}\\s*=>`,
    `(?<![\\w$.])${name}\\s+(?:of|in)\\b`,
    `[{[,]\\s*${name}\\s*[,}\\]][^;(){}]*=(?![=>])`,
  ].join('|'));
  if (assigned.length !== 1 || bound.test(text)) return null;
  if (!/\b(?:const|let|var)\s+$/.test(text.slice(Math.max(0, assigned[0].index - 12), assigned[0].index))) return null;
  const value = text.slice(assigned[0].index + assigned[0][0].length);
  const called = /^(?:document|this|[A-Za-z_$][\w$]*)(?:\s*\.\s*(?:shadowRoot|renderRoot)\s*[?!]?)?\s*\.\s*(?:querySelector|createElement|getElementById)\s*(?:<[^>\n]+>)?\(\s*(['"`])([^'"`\n]+)\1\s*\)\s*(?:!|as\s[^;\n]+)?\s*(?:;|\n|$)/.exec(value);
  if (!called) return null;
  const byId = /\.\s*getElementById\b/.test(called[0]) ? called[2] : /^#([\w-]+)$/.exec(called[2])?.[1];
  if (byId === undefined) {
    const tag = /^(lr-[a-z0-9-]+)(?:[#.[:][^\s,>+~]*)?$/.exec(called[2])?.[1];
    return tag ? { tag, token: null, created: /\.\s*createElement\b/.test(called[0]) } : null;
  }
  const owners = openingTokens.filter((token) => parseTagAttributes(text, token).some((attribute) => attribute.rawName === 'id' && attribute.value === byId));
  return owners.length === 1 && /^lr-/i.test(owners[0].tag) ? { tag: owners[0].tag.toLowerCase(), token: owners[0] } : null;
}

// All that may follow the call in the declaration of a proven variable: `!`, and `as` with one plain type.
const PLAIN_ASSERTION = /(?:[ \t]*!)?(?:[ \t]+as[ \t]+[A-Za-z_$][\w$]*(?:\.[\w$]+)*(?:<[\w$.]+>)?(?:[ \t]*\|[ \t]*(?:null|undefined)\b)*)?/y;

/** Whether an initializer is complete at `index`: at `;`, `}` or the end of the file, or on a line before a new statement. */
function initializerEnds(text, index, inComment) {
  PLAIN_ASSERTION.lastIndex = index;
  index += PLAIN_ASSERTION.exec(text)[0].length;
  const start = index;
  while (index < text.length && (/\s/.test(text[index]) || inComment(index))) index += 1;
  if (index === text.length || /[;}]/.test(text[index])) return true;
  return text.slice(start, index).includes('\n') && /^(?!(?:as|in|instanceof|satisfies)\b)[A-Za-z_$]/.test(text.slice(index, index + 12));
}

/**
 * The tag of the element whose member is named at `end`, for a rewrite; receiverElement() is only good for a review.
 * It is selected or created right there, or held by a variable that the file declares once from such a call. Every
 * other occurrence of the variable's name in the raw text, comments and strings included, must be a member access or
 * a plain `if (name)`, and `end` must follow the declaration inside its block. Nothing in a string literal counts.
 */
export function provenTag(text, end, inComment, inLiteral) {
  if (inComment(end) || inLiteral(end)) return null;
  const direct = /\b(?:querySelector|closest|createElement)\s*(?:<[^>\n]+>)?\(\s*(['"`])(lr-[a-z0-9-]+)\1\s*\)\s*!?\s*(?:\?\.|\.)\s*$/.exec(text.slice(Math.max(0, end - 300), end));
  if (direct) return direct[2];
  const name = /^([A-Za-z_$][\w$]*)!?$/.exec(receiverBefore(text, end) ?? '')?.[1];
  if (!name) return null;
  let declared = null;
  // `lr-chart` is not an occurrence of `chart`.
  for (const { index } of text.matchAll(new RegExp(`(?<![\\w$]|[\\w$]-)${regexEscape(name)}(?![\\w$]|-[\\w$])`, 'g'))) {
    const before = text.slice(Math.max(0, index - 40), index);
    const after = text.slice(index + name.length, index + name.length + 300);
    if (!/\.\s*$/.test(before) && /^\s*(?:!\s*)?(?:\?\.|\.)(?!\.)/.test(after)) continue;
    if (/(?<![\w$.])if\s*\(\s*!?\s*$/.test(before) && /^\s*\)/.test(after)) continue;
    const selected = /^\s*=\s*(?:document|this|[A-Za-z_$][\w$]*)(?:\s*\.\s*(?:shadowRoot|renderRoot)\s*[?!]?)?\s*\.\s*(?:querySelector|createElement)\s*(?:<[^>\n]+>)?\(\s*(['"`])(lr-[a-z0-9-]+)(?:[#.[:][^\s,>+~'"`]*)?\1\s*\)/.exec(after);
    if (declared || !selected || !initializerEnds(text, index + name.length + selected[0].length, inComment) || !/(?<!\bexport\s+)\b(?:const|let)\s+$/.test(before) || inComment(index) || inLiteral(index)) return null;
    declared = { index, tag: selected[2] };
  }
  if (!declared || declared.index > end) return null;
  let depth = 0;
  for (const [brace] of text.slice(declared.index, end).matchAll(/[{}]/g)) if ((depth += brace === '{' ? 1 : -1) < 0) return null;
  return declared.tag;
}

/** The tags of the elements between an opening tag and its closing tag. */
export function tagsInside(text, token, openingTokens, inComment) {
  const pair = token.selfClosing ? null : elementPairs(text, token.tag, inComment).find(({ opening }) => opening.start === token.start);
  return new Set(pair ? openingTokens.flatMap((inner) => (inner.start > token.end && inner.start < pair.closingStart ? [inner.tag.toLowerCase()] : [])) : []);
}

/** For each Lyra element in the markup of a file, the other `tags` inside any element of its kind. */
export function nestedTags(text, openingTokens, tags, inComment) {
  const nesting = new Map();
  for (const tag of new Set(openingTokens.map((token) => token.tag.toLowerCase()).filter((name) => name.startsWith('lr-')))) {
    // Pairs are in closing order. Walk them and the sorted tags together, including nested
    // occurrences of the same container without rescanning its whole list of descendants.
    const pairs = elementPairs(text, tag, inComment).sort((a, b) => a.opening.end - b.opening.end);
    const enclosed = new Set();
    let next = 0;
    let end = -1;
    for (const token of openingTokens) {
      while (next < pairs.length && pairs[next].opening.end < token.start) {
        end = Math.max(end, pairs[next++].closingStart);
      }
      const name = token.tag.toLowerCase();
      if (token.start < end && tags.has(name)) enclosed.add(name);
    }
    nesting.set(tag, enclosed);
  }
  return nesting;
}

const PASCAL_CASE = /^[A-Z]/;

/**
 * Reads and writes of the members `names` that do not use a dot: `table['rows']` and `const { rows } = table`, as
 * `{ name, start, write, tag }`, where `tag` is the element when the source shows it. The own properties of the
 * component around the code (`this`, `props`) are left out, and so is an indexed type.
 */
export function indirectAccess(text, names, openingTokens, inComment) {
  const sites = [];
  const tagOf = (expression) => SELECTED.exec(expression)?.[2].toLowerCase() ?? receiverElement(text, expression, openingTokens)?.tag ?? null;
  for (const match of text.matchAll(/(?<=[\w$)\]!])\s*(?:\?\.\s*)?\[\s*(['"`])([A-Za-z_$][\w$]*)\1\s*\]/g)) {
    if (!names.has(match[2]) || inComment(match.index)) continue;
    const receiver = RECEIVER_BEFORE.exec(text.slice(Math.max(0, match.index - 300), match.index))?.[1] ?? '';
    if (receiver === 'this' || PASCAL_CASE.test(receiver)) continue;
    const end = match.index + match[0].length;
    sites.push({ name: match[2], start: match.index + match[0].indexOf(match[1]) + 1, write: /^\s*=(?![=>])/.test(text.slice(end, end + 64)), tag: tagOf(receiver) });
  }
  for (const match of text.matchAll(/(?:\b(?:const|let|var)|[;(])\s*\{([^{}]*)\}\s*(?::[^=;]{0,200})?=(?![=>])\s*([^;\n]*)/g)) {
    if (inComment(match.index) || /^(?:\{|(?:this|(?:this\s*\.\s*)?props|\$props\s*\(\)|defineProps\b.*|\$\$props)\s*(?:[,)]|$))/.test(match[2])) continue;
    for (const key of match[1].matchAll(/(?<=^|,)\s*(['"]?)([A-Za-z_$][\w$]*)\1\s*(?=[,:=]|$)/g)) {
      if (!names.has(key[2])) continue;
      sites.push({ name: key[2], start: match.index + match[0].indexOf('{') + 1 + key.index + key[0].indexOf(key[2]), write: false, tag: tagOf(match[2].trim()) });
    }
  }
  return sites;
}

/**
 * Offsets where code uses `name`: a custom property, an element that it queries or styles inside another of
 * its kind, or a member of an element other than
 * the class around it. `shadowRoot.activeElement` only asks for the focus.
 */
function usesOf(text, name, inComment) {
  if (name.startsWith('lr-')) {
    const query = `\\b(?:querySelector(?:All)?|closest|getElementsByTagName)\\s*(?:<[^()\\n]*>)?\\(\\s*['"\`][^'"\`\\n]*?(?<![\\w-])`;
    const nested = `(?<![\\w<-])${name}(?![\\w-])[^,{}<;'"\`]*?[\\s>]`;
    return [...text.matchAll(new RegExp(`(?:${query}|${nested})(${name})(?![\\w-])`, 'g'))]
      .map((match) => match.index + match[0].length - name.length).filter((offset) => !inComment(offset));
  }
  const pattern = name.startsWith('--')
    ? new RegExp(`(?<![\\w-])${name}(?![\\w-])`, 'g')
    : new RegExp(`(?<=[\\w$)\\]!?]\\s*\\.\\s*)(?<!(?<![\\w$.])this\\s*[!?]?\\s*\\.\\s*)${name}(?![\\w$]|\\s*[?!]?\\s*\\.\\s*activeElement\\b)`, 'g');
  return [...text.matchAll(pattern)].map((match) => match.index).filter((offset) => !inComment(offset));
}

/** The receivers on which a script sets the attribute or property `name`, other than the class around it; null for one that is not a plain chain. */
function membersSetOn(text, name, inComment) {
  const property = camelCase(name);
  const chainBefore = (end) => RECEIVER_BEFORE.exec(text.slice(Math.max(0, end - 300), end))?.[1] ?? null;
  const pattern = new RegExp(
    `(?<=[\\w$)\\]])\\s*(?:!?\\s*(?:\\?\\.|\\.)\\s*(?:${property}\\s*=(?![=>])|(?:set|toggle)Attribute\\s*\\(\\s*(['"\`])${name}\\1)|!?\\[\\s*(['"\`])${property}\\2\\s*\\]\\s*=(?![=>]))`, 'g');
  const receivers = [...text.matchAll(pattern)].filter((match) => !inComment(match.index)).map((match) => chainBefore(match.index));
  for (const match of text.matchAll(/\bObject\s*\.\s*assign\s*\(/g)) {
    const [target, ...sources] = inComment(match.index) ? [] : argumentRanges(text, match.index + match[0].length - 1);
    if (sources.some((range) => objectKeys(text, ...range).includes(property))) receivers.push(text.slice(...target).trim());
  }
  return receivers.filter((receiver) => receiver !== 'this');
}

const classTag = (name) => `lr-${kebabCase(name.replace(/^Lyra/, '').replace(/^[A-Z]/, (letter) => letter.toLowerCase()))}`;

/** A local factory may forward a tag parameter. Count its literal arguments only when
 * every reference calls the function directly. Passing the factory elsewhere is ambiguous. */
function literalFactoryCalls(text, offset, argument, inComment) {
  const header = /(?:^|\n)(?:async\s+)?function\s+(\w+)(?:<[^>\n]+>)?\s*\(\s*(\w+)\b[^)\n]*\)[^{\n]*\{\s*(?:return\s+|const\s+\w+\s*=\s*)document\.$/d;
  const declaration = header.exec(text.slice(0, offset));
  if (!declaration || declaration[2] !== argument) return false;
  const reference = new RegExp(`\\b${declaration[1]}\\b(?:<[^>\\n]+>)?\\s*(\\()?`, 'g');
  let called = false;
  for (const match of text.matchAll(reference)) {
    if (match.index === declaration.indices[1][0] || inComment(match.index)) continue;
    if (!match[1]) return false;
    const [first] = argumentRanges(text, match.index + match[0].length - 1);
    if (!first || !staticStrings(text, ...first)) return false;
    called = true;
  }
  return called;
}

/** Include unchanged senders too. A listener for lr-input alone is not evidence of an input element. */
export function collectEventSources(text, inComment, sources) {
  if (sources.dynamic) return;
  const computed = /(?<![\w-])lr-[\w-]*(?:\$\{|['"`]\s*\+)|(?<!<)<\$\{|\/components\/\$\{|@aceshooting\/lyra-ui\/(?:ssr\/)?all\.js\b/gi;
  for (const match of text.matchAll(computed)) {
    if (!inComment(match.index)) {
      sources.dynamic = true;
      return;
    }
  }
  for (const match of text.matchAll(/\b(createElement|tag)\s*(?:<[^>\n]+>)?\s*\(/g)) {
    if (inComment(match.index)) continue;
    const [first] = argumentRanges(text, match.index + match[0].length - 1);
    if (!first) continue;
    const values = staticStrings(text, ...first);
    if (values) {
      if (match[1] !== 'tag') continue;
      for (const { value } of values) if (value) sources.tags.add(`lr-${value}`);
    } else {
      const argument = text.slice(...first).trim();
      if (!/^tag\s*\(/.test(argument) && !literalFactoryCalls(text, match.index, argument, inComment)) {
        sources.dynamic = true;
        return;
      }
    }
  }
  // Tag names cover markup, selectors, createElement and registration imports. Class modules
  // can be imported without a local Lyra class name, e.g. tree-select/tree-select.class.js.
  const names = /(?<![\w-])(lr-[a-z0-9-]+)(?![\w-])|\b(Lyra[A-Z]\w*)\b|\/([a-z0-9-]+)\.class\.js\b/gi;
  for (const match of text.matchAll(names)) {
    if (inComment(match.index)) continue;
    const tag = match[1]?.toLowerCase() ?? (match[2] ? classTag(match[2]) : `lr-${match[3]}`);
    if (match[1] && tag === 'lr-input') {
      const before = text.slice(Math.max(0, match.index - 120), match.index);
      if (/(?:@|on:|\s\(|\b(?:addEventListener|removeEventListener|HostListener|CustomEvent)\s*\(\s*['"`](?:\w+:)?)$/.test(before)) continue;
      // An unanchored literal could be either a tag or an event name. It can keep a
      // warning about the input but cannot rule out other senders of its events.
      if (/['"`]$/.test(before) && !TAG_API_CALL_BEFORE.test(before.slice(0, -1))) {
        sources.possible.add(tag);
        continue;
      }
    }
    sources.tags.add(tag);
  }
}

/** The elements that the declarations of `receiver` name, by a selector, a tag or a class such as `LyraTable`. */
function declaredTags(text, receiver, inComment) {
  const name = /#?([A-Za-z_$][\w$]*)$/.exec(receiver.replace(/[\s!?]+$/, ''))?.[1];
  const lines = name
    ? [...text.matchAll(new RegExp(`(?<![\\w$.])(?:this\\s*\\.\\s*)?#?${regexEscape(name)}\\s*[?!]?\\s*(?::|=(?![=>]))\\s*([^;\\n]*)`, 'g'))]
      .filter((match) => !inComment(match.index)).map((match) => match[1]) : [];
  return [receiver, ...lines].flatMap((line) => [...line.matchAll(/(?<![\w-])(?:(lr-[a-z0-9-]+)|(Lyra[A-Z]\w*))/g)].map((match) => match[1] ?? classTag(match[2])));
}

/** The sites that notice a change of an entry with `reliesOn`, in a file that uses its component. */
export function reliedOnSites(text, entries, mentioned, inComment) {
  const relied = entries.filter(({ reliesOn }) => reliesOn);
  return relied.flatMap((entry) => entry.reliesOn.flatMap((name) => {
    // A Lyra custom property names its component itself, and so does an element such as `lr-tree-item`
    // when the file uses no component that contains it.
    const named = name.startsWith('--lr-') || (name.startsWith(`${entry.tag}-`) &&
      !relied.some((other) => mentioned.has(other.tag) && other.reliesOn.includes(name)));
    return named || mentioned.has(entry.tag) ? usesOf(text, name, inComment).map((offset) => ({ entry, offset })) : [];
  }));
}

/**
 * The defaults with `when` whose attribute a script in `text` sets, as `tag attribute`: `here` for the elements of
 * this file, `elsewhere` for those of any scanned file. An element that the source does not name can be any of
 * them, except that a script in a page or a document sets it on the elements of that file when it has some.
 */
export function scriptedDefaults(text, file, defaults, openingTokens, inComment) {
  const here = new Set();
  const elsewhere = new Set();
  const markup = new Set(openingTokens.map((token) => token.tag.toLowerCase()));
  const page = /\.(?:html?|md|markdown)$/i.test(file);
  for (const when of new Set(defaults.flatMap((entry) => entry.when ?? []))) {
    const tags = defaults.filter((entry) => entry.when === when).map(({ tag }) => tag);
    const own = page ? tags.filter((tag) => markup.has(tag)) : [];
    for (const receiver of membersSetOn(text, when, inComment)) {
      const element = receiverElement(text, receiver, openingTokens);
      const named = element ? [element.tag] : declaredTags(text, receiver ?? '', inComment);
      const reached = named.length ? tags.filter((tag) => named.includes(tag)) : own.length ? own : tags;
      const local = element?.token || (page && reached.every((tag) => markup.has(tag)));
      for (const tag of reached) (local ? here : elsewhere).add(`${tag} ${when}`);
    }
  }
  return { here, elsewhere };
}

/** The classes that extend a component of `tags`, as `{ tag, start }`. */
export function subclassSites(text, tags, inComment) {
  return [...text.matchAll(/\bclass\b[^{};]*?\bextends\b[^{};]*?(?<![\w$])(Lyra[A-Z]\w*)/g)]
    .map((match) => ({ tag: classTag(match[1]), start: match.index + match[0].length - match[1].length }))
    .filter(({ tag, start }) => tags.has(tag) && !inComment(start));
}

/** A Vue object or computed binding, or a Lit element directive other than ref(). */
export const mayBindMember = (rawName) => /^(?:v-bind$|(?:v-bind:|:)\[|\$\{(?!\s*ref\s*\())/.test(rawName);

/** Whether the element binds the attribute or property `name`, or may do so through a spread or a computed name. */
export function maySet(text, token, bound, name) {
  return bound.has(name) || openingTagBraceGroups(text, token).some(({ body }) => !/^[A-Za-z_$][\w$]*$/.test(body)) ||
    parseTagAttributes(text, token).some(({ rawName }) => mayBindMember(rawName));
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

const REVIEW_ACKNOWLEDGEMENT = /lyra-migrate-reviewed:\s*([^\n]*)/g;
const ACKNOWLEDGEMENT_TOKEN = /^([A-Z][A-Z0-9_]*):(\S+)$/;
const DEFAULT_SLOT_LABEL = '#default';

export const ackName = (member) => (member === '' ? DEFAULT_SLOT_LABEL : String(member));

/**
 * Acknowledgement comments. A `lyra-migrate-reviewed: CODE:name` token covers the comment's own
 * lines; a comment alone on its line (a JSX `{/* ... *\/}` counts) also covers the next line; and a
 * comment followed only by whitespace and an opening tag covers every line of that tag, so a
 * reviewed element whose attributes wrap still takes a single comment.
 */
export function scanReviewAcknowledgements(text, ignoredRanges, starts, openingTokens) {
  const tokenAt = new Map(openingTokens.map((token) => [token.start, token]));
  const records = [];
  const byLine = new Map();
  const cover = (line, record) => {
    const list = byLine.get(line) ?? [];
    if (!list.includes(record)) list.push(record);
    byLine.set(line, list);
  };
  for (const [start, end] of ignoredRanges) {
    const body = text.slice(start, end);
    if (!body.includes('lyra-migrate-reviewed:')) continue;
    const firstLine = locationAt(starts, start).line;
    const lastLine = locationAt(starts, Math.max(start, end - 1)).line;
    let next = end;
    while (next < text.length && /[\s}]/.test(text[next])) next += 1;
    const followingTag = tokenAt.get(next);
    const standalone = /^\s*\{?\s*$/.test(text.slice(starts[firstLine - 1], start));
    for (const match of body.matchAll(REVIEW_ACKNOWLEDGEMENT)) {
      const tokens = match[1].replace(/(?:\*\/|--!?>)[\s\S]*$/, '').split(/[\s,]+/).filter(Boolean);
      const record = {
        offset: start + match.index,
        entries: tokens.map((token) => {
          const parsed = ACKNOWLEDGEMENT_TOKEN.exec(token);
          return { token, code: parsed?.[1] ?? null, name: parsed?.[2] ?? null, used: false };
        }),
      };
      records.push(record);
      for (let line = firstLine; line <= lastLine; line += 1) cover(line, record);
      if (standalone) cover(lastLine + 1, record);
      if (followingTag) {
        const tagLast = locationAt(starts, followingTag.end).line;
        for (let line = locationAt(starts, followingTag.start).line; line <= tagLast; line += 1) cover(line, record);
      }
    }
  }
  return {
    consume(line, code, member) {
      const name = ackName(member);
      for (const record of byLine.get(line) ?? []) {
        const entry = record.entries.find((candidate) => candidate.code === code && candidate.name === name);
        if (entry) {
          entry.used = true;
          return true;
        }
      }
      return false;
    },
    unused: () => records.flatMap((record) => record.entries.filter((entry) => !entry.used).map((entry) => ({ offset: record.offset, entry }))),
  };
}
