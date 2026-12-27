/**
 * Reads the CSS of a picture far enough to know which elements can refer to which of its parts. What the reader does
 * not understand completely counts for every element, and never ends a reference.
 */

import { asciiLower, styleEffect, trimCss, UNKNOWN_EFFECT, type StyleDeclaration, type StyleEffect } from './svg-style-values.js';

const IDENT_RUN = /[\w\u0080-\uffff-]+/y;
const SPACE_RUN = /[ \t\n\r\f]+/y;
const URL_REST = /\([ \t\n\r\f]*(?:[^\x00-\x20()\x27\x22\\\x7f]+[ \t\n\r\f]*)?\)/y;
const QUOTED_URL = /\([ \t\n\r\f]*[\x27\x22]/y;
const CLOSING: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };
/** Stands for a comment, which separates two names without being a space. */
const COMMENT = '/**/';

/**
 * Splits CSS into names, strings, whole `url()` values, spaces and single characters. Returns null for text that
 * browsers may delimit differently: escapes, unclosed or unmatched parts, a semicolon or a brace in brackets.
 */
function tokenize(css: string): readonly string[] | null {
  if (/[\\\0]/.test(css)) return null;
  const tokens: string[] = [], open: string[] = [];
  const run = (pattern: RegExp, index: number): string | undefined => {
    pattern.lastIndex = index;
    return pattern.exec(css)?.[0];
  };
  for (let index = 0; index < css.length;) {
    const char = css[index]!;
    let token = char;
    if (char === '/' && css[index + 1] === '*') {
      const end = css.indexOf('*/', index + 2);
      if (end === -1) return null;
      tokens.push(COMMENT);
      index = end + 2;
      continue;
    }
    const name = run(IDENT_RUN, index);
    if (name) {
      token = name;
      if (css[index + name.length] === '(' && /url$/i.test(name) && !run(QUOTED_URL, index + name.length)) {
        // `#url(` and a name that some browsers split start no `url()` everywhere.
        if (/[\u0080-\uffff]/.test(name) || (name.length === 3 && /[#@]/.test(css[index - 1] ?? ''))) return null;
        if (name.length === 3) {
          const rest = run(URL_REST, index + 3);
          if (!rest) return null;
          token += rest;
        }
      }
    } else if (char === '"' || char === '\'') {
      const end = css.indexOf(char, index + 1);
      token = css.slice(index, end + 1);
      if (end === -1 || /[\n\r\f]/.test(token)) return null;
    } else if (CLOSING[char]) {
      if (char === '{' && open.length > 0 && open.at(-1) !== '}') return null;
      open.push(CLOSING[char]);
    } else if (char === ')' || char === ']' || char === '}') {
      if (open.pop() !== char) return null;
    } else if (char === ';') {
      if (open.length > 0 && open.at(-1) !== '}') return null;
    } else if (run(SPACE_RUN, index)) {
      index += run(SPACE_RUN, index)!.length;
      tokens.push(' ');
      continue;
    }
    tokens.push(token);
    index += token.length;
  }
  return open.length > 0 ? null : tokens;
}

/** The declarations of a block without braces. */
function readDeclarations(tokens: readonly string[]): readonly StyleDeclaration[] | null {
  const declarations: StyleDeclaration[] = [];
  let text: string[] = [];
  for (const token of [...tokens, ';']) {
    if (token === '{' || token === '}') return null;
    if (token !== ';') { text.push(token === COMMENT ? ' ' : token); continue; }
    const declaration = trimCss(text.join(''));
    text = [];
    if (!declaration) continue;
    const parts = /^(--[\w\u0080-\uffff-]*|-?[a-z_][\w-]*)[ \t\n\r\f]*:([^]*)$/i.exec(declaration);
    declarations.push(parts ? [asciiLower(parts[1]!), parts[2]!] : ['', declaration]);
  }
  return declarations;
}

/** The declarations of a `style` attribute, or null when they cannot be told apart with certainty. */
export function styleDeclarations(style: string): readonly StyleDeclaration[] | null {
  const tokens = tokenize(style);
  return tokens && readDeclarations(tokens);
}

/** Whether browsers certainly read `value` as one complete value. */
export function isCompleteValue(value: string): boolean {
  return tokenize(value)?.every(token => token !== ';' && token !== '{' && token !== COMMENT) ?? false;
}

/** What a selector is compared with. */
interface StyledElement {
  /** The name as written; names in a picture are case-sensitive. */
  readonly name: string;
  readonly localName: string;
  /** The value of the `id` attribute. */
  readonly id: string | null;
  /** Every name by which some browser may find the element. */
  readonly ids: readonly string[];
  readonly classes: readonly string[];
}

/** One part of a selector between two combinators. */
interface Compound {
  readonly name: string | null;
  readonly root: boolean;
  readonly ids: readonly string[];
  readonly classes: readonly string[];
}

export interface SvgStyleRule {
  /** The compounds from right to left. All but the first belong to ancestors. */
  readonly compounds: readonly Compound[];
  /** Whether each element that matches exactly certainly gets the declarations. */
  readonly exact: boolean;
  readonly effect: StyleEffect;
}

/** The text of a style element, and whether browsers certainly apply it. A plain string is certainly applied. */
export type SvgStyleSheet = string | {
  readonly css: string;
  /** `maybe`: only on some devices or not at all. `unknown`: the text itself is not certain. */
  readonly applies: 'always' | 'maybe' | 'unknown';
};

/** How many comparisons of an element with a compound, and references from matching rules, one picture may cost. */
const MATCH_STEPS = 1_000_000;
/** Media queries inside media queries that are read. */
const MAX_CONDITIONS = 16;
const EVERY_ELEMENT: readonly Compound[] = [{ name: null, root: false, ids: [], classes: [] }];
const UNKNOWN_SHEET: readonly SvgStyleRule[] = [{ compounds: EVERY_ELEMENT, exact: false, effect: UNKNOWN_EFFECT }];

// Names whose letters every version of CSS accepts.
const NAME = '-?[A-Za-z_\\u00c0-\\u00d6\\u00d8-\\u00f6\\u00f8-\\u037d][\\w\\u00c0-\\u00d6\\u00d8-\\u00f6\\u00f8-\\u037d-]*';
const COMPOUND = new RegExp(`^(?:\\*|${NAME})?(?:[.#]${NAME}|:root)*$`);
const COMPOUND_PART = new RegExp(`([.#]?)(${NAME})|:root|\\*`, 'g');

/** Reads types, classes, ids, `:root`, ` ` and `>`. Any other selector matches every element. */
function readSelector(text: string): { readonly compounds: readonly Compound[]; readonly exact: boolean } {
  const parts = text.split(/ ?> ?| /);
  if (!parts.every(part => part && COMPOUND.test(part))) return { compounds: EVERY_ELEMENT, exact: false };
  const compounds = parts.map(part => {
    let name: string | null = null, root = false;
    const ids: string[] = [], classes: string[] = [];
    for (const [whole, kind, word] of part.matchAll(COMPOUND_PART)) {
      if (whole === ':root') root = true;
      else if (word !== undefined) { if (kind === '#') ids.push(word); else if (kind === '.') classes.push(word); else name = word; }
    }
    return { name, root, ids, classes };
  });
  // The copies that a `<use>` draws have no ancestors outside of it.
  return { compounds: compounds.reverse(), exact: compounds.length === 1 && !compounds[0]!.root };
}

/** The selectors of a rule. A comment that joins two names stays, so that the selector is not understood. */
function readSelectors(tokens: readonly string[]): ReturnType<typeof readSelector>[] {
  const list: string[][] = [[]];
  for (const token of tokens) if (token === ',') list.push([]); else list.at(-1)!.push(token);
  return list.map(item => {
    const gaps: string[] = [];
    for (const token of item) {
      const gap = token === ' ' || token === COMMENT, last = gaps.at(-1);
      if (gap && (last === ' ' || last === COMMENT || last === undefined)) { if (token === ' ' && last) gaps[gaps.length - 1] = ' '; } else gaps.push(token);
    }
    if (gaps.at(-1) === ' ' || gaps.at(-1) === COMMENT) gaps.pop();
    return readSelector(gaps.join(''));
  });
}

/** The rules of a style sheet that can refer to a part of the picture or end such a reference. */
function readRules(sheet: SvgStyleSheet): readonly SvgStyleRule[] {
  const css = typeof sheet === 'string' ? sheet : sheet.css, applies = typeof sheet === 'string' ? 'always' : sheet.applies;
  const tokens = applies === 'unknown' ? null : tokenize(css);
  return tokens && readBlock(tokens, applies === 'always') || UNKNOWN_SHEET;
}

/** The rules between two braces or of a whole sheet; null when a part is not understood. */
function readBlock(tokens: readonly string[], always: boolean, depth = 0): SvgStyleRule[] | null {
  const rules: SvgStyleRule[] = [];
  let certain = always;
  for (let index = 0; index < tokens.length;) {
    const token = tokens[index]!;
    if (token === ' ' || token === COMMENT) { index++; continue; }
    // The marks of an HTML comment mean nothing between rules.
    const mark = token === '<' ? ['<', '!', '--'] : token === '--' ? ['--', '>'] : null;
    if (mark?.every((part, offset) => tokens[index + offset] === part)) { index += mark.length; continue; }
    const start = index;
    while (index < tokens.length && tokens[index] !== '{' && tokens[index] !== ';') index++;
    const prelude = tokens.slice(start, index), at = token === '@' ? asciiLower(prelude[1] ?? '') : null;
    if (tokens[index] !== '{') {
      if (depth > 0 || (at !== 'charset' && at !== 'namespace')) return null;
      // A type selector may then mean elements of another namespace.
      if (at === 'namespace') certain = false;
      index++;
      continue;
    }
    if (at === 'media') {
      // The device decides, so these rules can apply but end nothing.
      const start = ++index;
      for (let open = 1; open > 0; index++) open += tokens[index] === '{' ? 1 : tokens[index] === '}' ? -1 : 0;
      const inner = depth < MAX_CONDITIONS ? readBlock(tokens.slice(start, index - 1), false, depth + 1) : null;
      if (!inner) return null;
      for (const rule of inner) rules.push(rule);
      continue;
    }
    const end = tokens.indexOf('}', index), declarations = readDeclarations(tokens.slice(index + 1, end));
    // Rules in rules, other conditions and other blocks.
    if (!declarations || (at !== null && at !== 'font-face')) return null;
    index = end + 1;
    if (at !== null) continue;
    const effect = styleEffect(declarations);
    if (!effect.unknown && !effect.values.size && !effect.urls.length && !effect.vertices) continue;
    // Browsers drop the whole rule for one selector that they do not know.
    const selectors = readSelectors(prelude), exact = certain && selectors.every(({ compounds }) => compounds !== EVERY_ELEMENT);
    for (const selector of selectors) rules.push({ compounds: selector.compounds, exact: exact && selector.exact, effect });
  }
  return rules;
}

/**
 * Finds the rules that can apply to an element, with whether each certainly applies. It never misses one. The result is
 * null when the comparison would take too long. Null instead of a function means there is no rule.
 */
export function createSvgStyleMatcher(sheets: readonly SvgStyleSheet[]):
  (<T extends StyledElement>(node: T, parents: ReadonlyMap<T, T>) => ReadonlyMap<SvgStyleRule, boolean> | null) | null {
  const rules = sheets.flatMap(readRules);
  if (!rules.length) return null;
  const index = new Map<string, SvgStyleRule[]>();
  for (const rule of rules) {
    const { ids, classes, name } = rule.compounds[0]!;
    const key = ids.length ? `#${ids[0]}` : classes.length ? `.${classes[0]}` : name === null ? '*' : asciiLower(name);
    const entry = index.get(key);
    if (entry) entry.push(rule); else index.set(key, [rule]);
  }
  let steps = 0;
  const matches = (compound: Compound, node: StyledElement, root: boolean, exact: boolean): boolean => {
    steps += 1 + compound.classes.length;
    return (compound.name === null || (exact ? compound.name === node.name : asciiLower(compound.name) === node.localName)) && (!compound.root || root) &&
      compound.ids.every(id => exact ? id === node.id : node.ids.includes(id)) && compound.classes.every(name => node.classes.includes(name));
  };
  const applies = <T extends StyledElement>(compounds: readonly Compound[], node: T, parents: ReadonlyMap<T, T>, exact: boolean): boolean => {
    if (!matches(compounds[0]!, node, !parents.has(node), exact)) return false;
    let matched = 1;
    for (let parent = parents.get(node); parent && matched < compounds.length; parent = parents.get(parent)) {
      if (matches(compounds[matched]!, parent, !parents.has(parent), exact)) matched++;
    }
    return matched === compounds.length;
  };
  return (node, parents) => {
    const found = new Map<SvgStyleRule, boolean>();
    for (const key of new Set(['*', node.localName, ...node.ids.map(id => `#${id}`), ...node.classes.map(name => `.${name}`)])) {
      for (const rule of index.get(key) ?? []) {
        if (steps > MATCH_STEPS) return null;
        if (!applies(rule.compounds, node, parents, false)) continue;
        steps += rule.effect.urls.length;
        found.set(rule, rule.exact && applies(rule.compounds, node, parents, true));
      }
    }
    return found;
  };
}
