/** Reads the CSS of a picture far enough to know which elements can refer to which of its parts. */

const ANY_LOCAL_FRAGMENT_URL = /url[ \t\n\r\f]*\([ \t\n\r\f]*(?:\x27#([^\x27]+)|\x22#([^\x22]+)|#([^ \t\n\r\f()\x27\x22]+))/gi;

/**
 * The ids of every `url(#id)` written anywhere in `css`. Comments and strings are searched too: deciding
 * which text a browser ignores is what a hidden reference would exploit, and a surplus id only adds cost.
 */
export function extractSvgStyleFragmentIds(css: string): string[] {
  const plain = withoutComments(css);
  return plain === css ? fragmentUrlIds(css) : [...fragmentUrlIds(css), ...fragmentUrlIds(plain)];
}

/** `css` without its closed comments, which may stand between `url(` and the id. */
function withoutComments(css: string): string {
  const parts = css.split('*/');
  return parts.map((part, index) => {
    if (index === parts.length - 1) return part;
    const start = part.indexOf('/*');
    return start === -1 ? `${part}*/` : part.slice(0, start);
  }).join('');
}

function fragmentUrlIds(css: string): string[] {
  const ids: string[] = [];
  ANY_LOCAL_FRAGMENT_URL.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ANY_LOCAL_FRAGMENT_URL.exec(css)) !== null) {
    const id = match[1] ?? match[2] ?? match[3];
    if (id) ids.push(id);
    // An unfinished reference must not swallow the next one.
    ANY_LOCAL_FRAGMENT_URL.lastIndex = match.index + 3;
  }
  return ids;
}

const QUOTED_ARGUMENT = /[ \t\n\r\f]*[\x22\x27]/y;
const CLOSING_BRACKET: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };

function quotedAt(css: string, index: number): boolean {
  QUOTED_ARGUMENT.lastIndex = index;
  return QUOTED_ARGUMENT.test(css);
}

/**
 * Splits a `style` attribute into declarations as a browser does: strings, comments and `url()` hide the
 * semicolons inside them. Returns `null` for text whose parts browsers may delimit differently: braces,
 * unmatched brackets, a semicolon in brackets, or a string broken by a line end.
 */
export function styleDeclarations(style: string): readonly string[] | null {
  const declarations: string[] = [];
  const open: string[] = [];
  let current = '';
  let index = 0;
  while (index < style.length) {
    const char = style[index]!;
    if (char === '/' && style[index + 1] === '*') {
      const end = style.indexOf('*/', index + 2);
      current += ' ';
      index = end === -1 ? style.length : end + 2;
    } else if (char === '"' || char === '\'') {
      const end = style.indexOf(char, index + 1);
      const text = style.slice(index, end === -1 ? style.length : end + 1);
      if (/[\n\r\f]/.test(text)) return null;
      current += text;
      index += text.length;
    } else if (char === '(' && /(?:^|[^\w\u0080-\uffff-])url$/i.test(current.slice(-4)) && !quotedAt(style, index + 1)) {
      const end = style.indexOf(')', index);
      if (end === -1) return null;
      current += style.slice(index, end + 1);
      index = end + 1;
    } else {
      if (char === '{' || char === '}' || (char === ';' && open.length > 0)) return null;
      if (char === '(' || char === '[') open.push(CLOSING_BRACKET[char]!);
      else if ((char === ')' || char === ']') && open.pop() !== char) return null;
      if (char === ';') {
        declarations.push(current);
        current = '';
      } else current += char;
      index += 1;
    }
  }
  if (open.length > 0) return null;
  declarations.push(current);
  return declarations;
}

/** What a selector is compared with. */
interface StyledElement {
  readonly localName: string;
  readonly id: string | null;
  readonly classes: readonly string[];
}

/** One part of a selector between two combinators. What it does not know, such as `:hover` or `[href]`, always matches. */
interface Compound {
  name: string | null;
  root: boolean;
  readonly ids: string[];
  readonly classes: string[];
}

export interface SvgStyleRule {
  /** The compounds from right to left. All but the first belong to ancestors. */
  readonly compounds: readonly Compound[];
  /** Whether each element that matches here certainly gets the declarations. */
  readonly exact: boolean;
  /** Null when browsers may delimit the block differently. */
  readonly declarations: readonly (readonly [property: string, value: string])[] | null;
  readonly ids: readonly string[];
}

/** How many comparisons of an element with a compound one picture may cost. */
const MATCH_STEPS = 1_000_000;
/** Conditions inside conditions that are read one by one. */
const MAX_CONDITIONS = 16;
const EVERY_ELEMENT: readonly Compound[] = [{ name: null, root: false, ids: [], classes: [] }];

/** The index after a comment, string or unquoted `url()` that starts at `index`; `index` when none does. */
function tokenEnd(css: string, index: number): number {
  const char = css[index]!;
  if (char === '/' && css[index + 1] === '*') {
    const end = css.indexOf('*/', index + 2);
    return end === -1 ? css.length : end + 2;
  }
  if (char === '"' || char === '\'') {
    for (let end = index + 1; end < css.length; end++) {
      if (css[end] === char) return end + 1;
      // A line end breaks the string, and what follows is read as a style sheet again.
      if (/[\n\r\f]/.test(css[end]!)) return end;
    }
    return css.length;
  }
  if (char === '(' && /(?:^|[^\w\u0080-\uffff-])url$/i.test(css.slice(Math.max(0, index - 4), index)) && !quotedAt(css, index + 1)) {
    const end = css.indexOf(')', index);
    return end === -1 ? css.length : end + 1;
  }
  return index;
}

const SELECTOR_PART = /([#.]?)([\w\u{80}-\u{10ffff}-]+)|\*|([>+~|&])|([ \t\n\r\f]+)|:{1,2}[\w-]+|./gsu;

/** Reads a selector whose comments, strings and brackets are gone. */
function selector(text: string): { readonly compounds: readonly Compound[]; readonly exact: boolean } {
  const compounds: Compound[] = [];
  let compound: Compound = { name: null, root: false, ids: [], classes: [] };
  let exact = true, combinator: string | null = null;
  for (const [part, kind, word, sign, space] of text.replace(/^[ \t\n\r\f]+|[ \t\n\r\f]+$/g, '').matchAll(SELECTOR_PART)) {
    if (space !== undefined) { combinator ??= ' '; continue; }
    if (sign === '>' || sign === '+' || sign === '~') { combinator = sign; exact = false; continue; }
    if (combinator) {
      // The left side of `+` and `~` is a sibling, which is not looked up; its own ancestors are shared.
      if (combinator === ' ' || combinator === '>') compounds.unshift(compound);
      compound = { name: null, root: false, ids: [], classes: [] };
      combinator = null;
    }
    if (word !== undefined) (kind === '#' ? compound.ids : kind === '.' ? compound.classes : [compound.name = word.toLowerCase()]).push(word);
    else if (part.toLowerCase() === ':root') compound.root = true;
    else if (sign === '|') compound.name = null;
    else if (part !== '*') exact = false;
  }
  compounds.unshift(compound);
  return { compounds, exact };
}

/** Splits a selector list, without what stands in brackets, strings and comments; reports whether something was left out. */
function selectors(prelude: string): readonly { readonly text: string; readonly whole: boolean }[] {
  const list: { text: string; whole: boolean }[] = [{ text: '', whole: true }];
  let depth = 0;
  for (let index = 0; index < prelude.length;) {
    const end = tokenEnd(prelude, index), last = list.at(-1)!, char = prelude[index]!;
    if (end > index) { if (char !== '/') last.whole = false; index = end; continue; }
    if (char === '(' || char === '[') { depth++; last.whole = false; } else if (char === ')' || char === ']') depth = Math.max(0, depth - 1);
    else if (depth === 0) { if (char === ',') list.push({ text: '', whole: true }); else last.text += char; }
    index++;
  }
  return list;
}

/** The rules of a style sheet that can refer to a part of the picture or end such a reference. */
function parseRules(css: string, depth = 0): SvgStyleRule[] {
  const rules: SvgStyleRule[] = [], conditional = depth > 0;
  if (depth > MAX_CONDITIONS) return [{ compounds: EVERY_ELEMENT, exact: false, declarations: null, ids: extractSvgStyleFragmentIds(css) }];
  let start = 0;
  for (let index = 0; index < css.length;) {
    const end = tokenEnd(css, index), char = css[index]!;
    if (end > index) { index = end; continue; }
    if (char === ';' || char === '}') { start = ++index; continue; }
    if (char !== '{') { index++; continue; }
    // The marks of an HTML comment mean nothing between rules.
    const prelude = css.slice(start, index).replace(/<!--|-->/g, ' '), blockStart = index + 1;
    let open = 1;
    for (index = blockStart; index < css.length; index++) {
      const skipped = tokenEnd(css, index);
      if (skipped > index) { index = skipped - 1; continue; }
      if (css[index] === '{') open++;
      else if (css[index] === '}' && --open === 0) break;
    }
    const block = css.slice(blockStart, index);
    start = ++index;
    const list = selectors(prelude), at = list[0]!.text.trim();
    if (at.startsWith('@')) {
      // A condition can hold on some devices. Rules in `@keyframes` count for every element.
      if (/^@(?:-webkit-|-moz-)?keyframes/i.test(at)) for (const rule of parseRules(block, depth + 1)) rules.push({ ...rule, compounds: EVERY_ELEMENT });
      else rules.push(...parseRules(block, depth + 1));
      continue;
    }
    const ids = extractSvgStyleFragmentIds(block);
    const declarations = styleDeclarations(block)?.flatMap(declaration => {
      const colon = declaration.indexOf(':');
      return colon <= 0 ? [] : [[declaration.slice(0, colon).trim().toLowerCase(), declaration.slice(colon + 1)] as const];
    }) ?? null;
    if (!declarations) {
      if (ids.length) rules.push({ compounds: EVERY_ELEMENT, exact: false, declarations, ids });
      continue;
    }
    if (!declarations.some(([property]) => /^(?:fill|stroke|marker.*|d|all|(?:-webkit-)?(?:clip-path|filter|mask.*))$/.test(property)) && !ids.length) continue;
    for (const { text, whole } of list) {
      const read = selector(text);
      rules.push({ compounds: read.compounds, exact: read.exact && whole && !conditional, declarations, ids });
    }
  }
  return rules;
}

/**
 * Finds the rules that can apply to an element. It never misses one, and counts a rule that it cannot judge as one that
 * applies. The result is null when the comparison would take too long. Null instead of a function means there is no rule.
 */
export function createSvgStyleMatcher(sheets: readonly string[]):
  (<T extends StyledElement>(node: T, parents: ReadonlyMap<T, T>) => ReadonlySet<SvgStyleRule> | null) | null {
  const rules = sheets.flatMap(css => parseRules(css));
  if (!rules.length) return null;
  const index = new Map<string, SvgStyleRule[]>();
  for (const rule of rules) {
    const { ids, classes, name } = rule.compounds[0]!;
    const key = ids.length ? `#${ids[0]}` : classes.length ? `.${classes[0]}` : name ?? '*';
    const entry = index.get(key);
    if (entry) entry.push(rule); else index.set(key, [rule]);
  }
  let steps = 0;
  const matches = (compound: Compound, node: StyledElement, root: boolean): boolean => {
    steps += 1 + compound.classes.length;
    return (compound.name === null || compound.name === node.localName) && (!compound.root || root) &&
      compound.ids.every(id => id === node.id) && compound.classes.every(name => node.classes.includes(name));
  };
  return (node, parents) => {
    const found = new Set<SvgStyleRule>();
    for (const key of new Set(['*', node.localName, `#${node.id ?? ''}`, ...node.classes.map(name => `.${name}`)])) {
      for (const rule of index.get(key) ?? []) {
        if (steps > MATCH_STEPS) return null;
        const [own, ...ancestors] = rule.compounds;
        if (!matches(own!, node, !parents.has(node))) continue;
        let matched = 0;
        for (let parent = parents.get(node); parent && matched < ancestors.length; parent = parents.get(parent)) {
          if (matches(ancestors[matched]!, parent, !parents.has(parent))) matched++;
        }
        if (matched === ancestors.length) found.add(rule);
      }
    }
    return found;
  };
}
