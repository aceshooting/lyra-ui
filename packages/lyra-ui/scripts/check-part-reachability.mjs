import { isMainModule } from './is-main-module.mjs';
import { isSuppressed, stripJsComments } from './lib/source-text.mjs';
import { maskHtmlComments } from './html-comments.mjs';
import { componentRuntimeModules } from './lib/component-runtime-modules.mjs';
import { walk } from './lib/fs-walk.mjs';

// Part-reachability checker: three static rules over src/components that catch `::part()`-related
// CSS which parses fine, ships fine, and never matches anything. All three bug classes are invisible
// to tsc, to the style policy, and to any test that inspects stylesheet *text* rather than the
// rendered result.
//   cross-root-part   A component whose template mounts `<lr-virtual-list>` and hands it a
//                     `renderItem`/`renderGroup` callback emits its row markup into
//                     *lr-virtual-list's own shadow root* (lit commits the callback's return value
//                     wherever virtual-list is rendering). A bare `[part='x']` selector in the
//                     composing component's stylesheet is scoped to that component's shadow root,
//                     so it can never match such a node. The reachable form is
//                     `lr-virtual-list::part(x)` (plus an `exportparts` entry so consumers can
//                     reach it too).
//   part-compound     Per Selectors L4 a pseudo-element may only be followed by pseudo-classes (and
//                     certain pseudo-elements). `::part(a)[attr]`, `::part(a).cls` and
//                     `::part(a) .descendant` therefore parse but never match --
//                     `CSS.supports('selector(x::part(a)[data-b])')` is false. `::part(a):hover`,
//                     `::part(a)::selection` and the part-list form `::part(a b)` are all fine.
//   recursive-part-forwarding
//                     A component that recursively renders its own custom-element tag inside its
//                     shadow template creates another shadow boundary per depth. When the class
//                     documents CSS parts, the recursive child edge needs `exportparts` or the
//                     outer instance's public `::part()` surface stops at depth zero.
// Deliberately conservative -- a false positive costs a contributor a noisy suppression, which is
// worse than slightly narrow coverage:
//   * cross-root-part only fires when the styles file has *no* `::part(<name>)` rule for that name
//     anywhere. Components that legitimately render the same part into both their own shadow root
//     (below a virtualization threshold, or for a directly-rendered header row) and into
//     lr-virtual-list's carry both selectors, and are silently correct by construction. See
//     `retrieval/ingestion-queue/ingestion-queue.styles.ts` for the canonical dual-path pairing and
//     `viewers/csv-viewer` for the header-row variant.
//   * Only *literal* part names are collected -- the static words of `part="..."` and the string
//     literals of a bound `part=${...}` -- so a name assembled at runtime is simply not known to
//     this check. It would rather miss one than invent a name a stylesheet coincidentally mentions.
//   * recursive-part-forwarding only examines the component's own literal opening tag in a real
//     markup template, and only when the class actually documents `@csspart` entries.
//   * part-compound scans `*.styles.ts` only -- the stylesheet corpus. It is exact and needs no
//     allowlist, because the pattern is never correct.
// Fixtures for all three rules, including the shapes that must NOT be flagged, live in
// scripts/check-part-reachability.test.mjs (run by the same chain).
// Suppression (cross-root-part and recursive-part-forwarding): a comment on the flagged line, or in
// the contiguous comment block immediately above it, using that rule's id, for example
//   policy-allow(recursive-part-forwarding): specific reason
// Run directly: `node scripts/check-part-reachability.mjs`. Wired into `pnpm run contract-policy`.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const componentsRoot = path.join(packageDir, 'src', 'components');
const internalRoot = path.join(packageDir, 'src', 'internal');

/** The virtualizing element whose shadow root swallows `renderItem` output. */
const HOST_TAG = 'lr-virtual-list';
/**
 * Bindings whose callback output is committed inside HOST_TAG's shadow root. `renderItem` and
 * `renderStickyGroup` are real properties today; `renderGroup` is listed so a future row-callback
 * of that name is covered from the moment it exists.
 */
const CALLBACK_PROPERTIES = ['renderItem', 'renderGroup', 'renderStickyGroup'];

// ---------------------------------------------------------------------------
// Shared scanning helpers
// ---------------------------------------------------------------------------

/**
 * Blanks `//` and block comments (preserving newlines and byte offsets) while leaving string and
 * template-literal contents intact, so `part="row"` in markup still counts but the same text in a
 * JSDoc `@example` does not. Template `${}` holes are tracked so a brace inside one does not end
 * the template early.
 */

/**
 * Same, plus the CSS comments *inside* the `css` template literal (which stripJsComments leaves
 * alone, being template content). Rules quoted in a prose comment must not be mistaken for rules,
 * and a `policy-allow` marker has to be recognizable as a comment line.
 */
function stripStyleComments(source) {
  return stripJsComments(source).replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
}

/**
 * Keeps only the literal markup inside real `html` / `staticHtml` tagged templates, preserving byte
 * offsets and newlines. JavaScript comments, ordinary strings, untagged templates, and `${...}`
 * expressions are blanked; nested markup templates inside an expression are scanned independently.
 * This avoids mistaking diagnostics such as `console.warn('<lr-x> ...')` or JSDoc examples for
 * rendered tags.
 */
function htmlTemplateSurface(source) {
  const out = [...source].map((char) => (char === '\n' ? '\n' : ' '));

  const skipQuoted = (start, quote) => {
    for (let i = start + 1; i < source.length; i++) {
      if (source[i] === '\\') i++;
      else if (source[i] === quote) return i + 1;
    }
    return source.length;
  };

  const precedingIdentifier = (index) => {
    let end = index;
    while (end > 0 && /\s/.test(source[end - 1])) end--;
    let start = end;
    while (start > 0 && /[A-Za-z0-9_$]/.test(source[start - 1])) start--;
    return source.slice(start, end);
  };

  let scanCode;
  const scanTemplate = (start, keep) => {
    const owned = [];
    const finish = (end) => {
      if (keep) {
        // Nested templates have their own comment scope; only mask this template's literals.
        const literal = Array(end - start - 1).fill(' ');
        for (const index of owned) literal[index - start - 1] = out[index];
        const masked = maskHtmlComments(literal.join(''));
        for (const index of owned) out[index] = masked[index - start - 1];
      }
      return end < source.length ? end + 1 : end;
    };
    for (let i = start + 1; i < source.length; i++) {
      const pair = source.slice(i, i + 2);
      if (source[i] === '\\') {
        if (keep) {
          out[i] = source[i];
          owned.push(i);
          if (i + 1 < source.length) {
            out[i + 1] = source[i + 1];
            owned.push(i + 1);
          }
        }
        i++;
      } else if (pair === '${') {
        i = scanCode(i + 2, true) - 1;
      } else if (source[i] === '`') {
        return finish(i);
      } else if (keep) {
        out[i] = source[i];
        owned.push(i);
      }
    }
    return finish(source.length);
  };

  scanCode = (start, stopAtBrace = false) => {
    let depth = stopAtBrace ? 1 : 0;
    for (let i = start; i < source.length; i++) {
      const char = source[i];
      const pair = source.slice(i, i + 2);
      if (pair === '//') {
        const end = source.indexOf('\n', i + 2);
        i = end < 0 ? source.length : end - 1;
      } else if (pair === '/*') {
        const end = source.indexOf('*/', i + 2);
        i = end < 0 ? source.length : end + 1;
      } else if (char === "'" || char === '"') {
        i = skipQuoted(i, char) - 1;
      } else if (char === '`') {
        i = scanTemplate(i, ['html', 'staticHtml'].includes(precedingIdentifier(i))) - 1;
      } else if (stopAtBrace && char === '{') {
        depth++;
      } else if (stopAtBrace && char === '}' && --depth === 0) {
        return i + 1;
      }
    }
    return source.length;
  };

  scanCode(0);
  return out.join('');
}

const lineOf = (source, index) => source.slice(0, index).split('\n').length;

const rel = (file) => path.relative(packageDir, file).replaceAll('\\', '/');

const walkIfPresent = (directory) => (fs.existsSync(directory) ? walk(directory) : []);

/**
 * True when the flagged line, or the contiguous comment block right above it, carries a
 * `policy-allow(ruleId):` marker. Comment lines are recognized structurally: a line with content in
 * the raw source but nothing left after comment-stripping is a pure comment line, which covers `//`
 * runs, `/* ... *\/` blocks, and the CSS comments inside a `css` template alike.
 */

/**
 * Exclusive end offset of the `{ ... }` block opening at `openIndex`, tracking strings, template
 * literals and the `${}` holes inside them (a hole's closing brace must not close the block).
 */
function blockEnd(source, openIndex) {
  let depth = 0;
  let state = 'code';
  const holeDepths = [];
  for (let i = openIndex; i < source.length; i++) {
    const c = source[i];
    const pair = source.slice(i, i + 2);
    if (state === 'code') {
      if (c === "'") state = 'single';
      else if (c === '"') state = 'double';
      else if (c === '`') state = 'template';
      else if (c === '{') depth++;
      else if (c === '}') {
        if (holeDepths.length > 0 && depth === holeDepths[holeDepths.length - 1]) {
          holeDepths.pop();
          state = 'template';
        } else if (--depth === 0) return i + 1;
      }
    } else if (state === 'single' || state === 'double') {
      if (c === '\\') i++;
      else if ((state === 'single' && c === "'") || (state === 'double' && c === '"')) state = 'code';
    } else if (state === 'template') {
      if (c === '\\') i++;
      else if (pair === '${') {
        holeDepths.push(depth);
        state = 'code';
        i++;
      } else if (c === '`') state = 'code';
    }
  }
  return source.length;
}

/**
 * Walks `source` from `start` (just after a member's name), tracking bracket depth, strings and
 * template literals, and returns the exclusive end offset of that class member: the matching `}` of
 * its block body, or the top-level `;` of an expression-bodied arrow or plain field.
 */
function memberEnd(source, start) {
  let depth = 0;
  let state = 'code';
  const holeDepths = [];
  for (let i = start; i < source.length; i++) {
    const c = source[i];
    const pair = source.slice(i, i + 2);
    if (state === 'code') {
      if (c === "'") state = 'single';
      else if (c === '"') state = 'double';
      else if (c === '`') state = 'template';
      else if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth--;
      else if (c === '{') {
        // A brace at depth 0 outside any `${}` hole opens the member's block body.
        if (depth === 0 && holeDepths.length === 0) return blockEnd(source, i);
        depth++;
      } else if (c === '}') {
        if (holeDepths.length > 0 && depth === holeDepths[holeDepths.length - 1]) {
          holeDepths.pop();
          state = 'template';
        } else if (depth === 0) return i; // end of the enclosing class body
        else depth--;
      } else if (c === ';' && depth === 0 && holeDepths.length === 0) return i + 1;
    } else if (state === 'single' || state === 'double') {
      if (c === '\\') i++;
      else if ((state === 'single' && c === "'") || (state === 'double' && c === '"')) state = 'code';
    } else if (state === 'template') {
      if (c === '\\') i++;
      else if (pair === '${') {
        holeDepths.push(depth);
        state = 'code';
        i++;
      } else if (c === '`') state = 'code';
    }
  }
  return source.length;
}

/** Source text of the class member named `name`, or undefined when it cannot be located. */
function memberSource(stripped, name) {
  const declaration = new RegExp(
    String.raw`^[ \t]*(?:(?:private|protected|public|static|readonly|override|async|accessor|get|set)\s+)*` +
      name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
      String.raw`\s*(?:[(<]|=(?!=))`,
    'm',
  );
  const match = declaration.exec(stripped);
  if (!match) return undefined;
  const nameEnd = match.index + match[0].length - 1;
  return stripped.slice(match.index, memberEnd(stripped, nameEnd));
}

/** Balanced `${ ... }` expression text starting at the `${` located at `open`. */
function bindingExpression(source, open) {
  let depth = 0;
  for (let i = open + 1; i < source.length; i++) {
    const c = source[i];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return source.slice(open + 2, i);
    }
  }
  return source.slice(open + 2);
}

// ---------------------------------------------------------------------------
// Rule 1: cross-root-part
// ---------------------------------------------------------------------------

// Written as an escape, not a literal NUL byte: a raw NUL makes grep and other tooling
// treat this whole source file as binary.
const HOLE = '\u0000';

/** Adds each whitespace-separated word of `value`, skipping any that a `${}` hole bled into. */
function addWords(value, names) {
  for (const word of value.split(/\s+/)) if (word && !word.includes(HOLE)) names.add(word);
}

/** Adds the words of every string literal in an expression (`cond ? 'a b' : 'a'` -> a, b). */
function addLiteralWords(expression, names) {
  for (const literal of expression.matchAll(/(['"])((?:[^'"\\]|\\.)*)\1/g)) addWords(literal[2], names);
}

/**
 * Literal part names in a chunk of template source. Both attribute forms are read:
 * `part="entry-name ${isDir ? 'entry-name-dir' : ''}"` (static words plus the literals in its holes)
 * and `part=${isCurrent ? 'page page-current' : 'page'}` (the literals of the bound expression).
 * A name assembled at runtime out of non-literal pieces contributes nothing, by design -- this
 * check would rather miss one than invent a name a stylesheet might coincidentally mention.
 */
function literalPartNames(text) {
  const names = new Set();
  for (const match of text.matchAll(/(?<![\w-])part="((?:[^"\\]|\\.)*)"/g)) {
    const value = match[1];
    for (const hole of value.matchAll(/\$\{([\s\S]*?)\}/g)) addLiteralWords(hole[1], names);
    addWords(value.replace(/\$\{[\s\S]*?\}/g, HOLE), names);
  }
  for (const match of text.matchAll(/(?<![\w-])part=\$\{/g)) {
    addLiteralWords(bindingExpression(text, match.index + match[0].length - 2), names);
  }
  return names;
}

/** `this.<name>` references in a chunk of source (seed bindings), and `this.<name>(` calls. */
function thisReferences(text, callsOnly) {
  const pattern = callsOnly ? /this\.([A-Za-z_$][\w$]*)\s*\(/g : /this\.([A-Za-z_$][\w$]*)/g;
  return new Set([...text.matchAll(pattern)].map((match) => match[1]));
}

/**
 * Every part name a component renders *through* HOST_TAG: the literal `part="..."` names inside the
 * `renderItem`/`renderGroup` binding expressions, plus those in the class members those bindings
 * reach (transitively, through `this.x(` calls).
 */
export function virtualizedPartNames(classSource) {
  const stripped = stripJsComments(classSource);
  if (!stripped.includes(`<${HOST_TAG}`)) return new Set();

  const names = new Set();
  const pending = [];
  for (const property of CALLBACK_PROPERTIES) {
    const binding = new RegExp(String.raw`\.${property}\s*=\s*\$\{`, 'g');
    for (const match of stripped.matchAll(binding)) {
      const expression = bindingExpression(stripped, match.index + match[0].length - 2);
      for (const name of literalPartNames(expression)) names.add(name);
      for (const reference of thisReferences(expression, false)) pending.push(reference);
    }
  }

  const visited = new Set();
  while (pending.length > 0) {
    const member = pending.pop();
    if (visited.has(member)) continue;
    visited.add(member);
    const body = memberSource(stripped, member);
    if (!body) continue;
    for (const name of literalPartNames(body)) names.add(name);
    for (const reference of thisReferences(body, true)) if (!visited.has(reference)) pending.push(reference);
  }
  return names;
}

/** Bare `[part='x']` / `[part~="x"]` attribute selectors in a stylesheet, with 1-based line numbers. */
export function barePartSelectors(styleSource) {
  const stripped = stripStyleComments(styleSource);
  return [...stripped.matchAll(/\[\s*part\s*[~^*$|]?=\s*['"]([^'"]+)['"]\s*\]/g)].map((match) => ({
    name: match[1].trim(),
    line: lineOf(stripped, match.index),
  }));
}

/** Every part name mentioned inside a `::part( ... )` argument list in a stylesheet. */
export function reachablePartNames(styleSource) {
  const stripped = stripStyleComments(styleSource);
  const names = new Set();
  for (const match of stripped.matchAll(/::part\(([^)]*)\)/g)) {
    for (const word of match[1].trim().split(/\s+/)) if (word) names.add(word);
  }
  return names;
}

/**
 * Findings for one component: part names rendered through HOST_TAG that the component's own
 * stylesheet only reaches with a bare `[part]` selector.
 */
export function checkCrossRootParts(classFile, classSource, styleFile, styleSource) {
  const rendered = virtualizedPartNames(classSource);
  if (rendered.size === 0) return [];
  const reachable = reachablePartNames(styleSource);
  const rawLines = styleSource.split('\n');
  const strippedLines = stripStyleComments(styleSource).split('\n');
  const findings = [];
  // Reported per occurrence, not per part name: each dead rule needs rewriting, and a suppression
  // must only ever cover the one selector it sits above.
  for (const { name, line } of barePartSelectors(styleSource)) {
    if (!rendered.has(name) || reachable.has(name)) continue;
    if (isSuppressed(rawLines, strippedLines, line, 'cross-root-part')) continue;
    findings.push(
      `${rel(styleFile)}:${line} [cross-root-part] part '${name}' is rendered through <${HOST_TAG}> ` +
        `(${path.basename(classFile)}), so it lives in that element's shadow root and this bare ` +
        `[part='${name}'] selector can never match -- use ${HOST_TAG}::part(${name}) (and export the ` +
        `part), keep the bare selector too only if a non-virtualized path renders it, or add a ` +
        `policy-allow(cross-root-part) suppression`,
    );
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Rule 2: recursive-part-forwarding
// ---------------------------------------------------------------------------

/** Finds the end of one literal custom-element opening tag. Lit binding expressions are skipped as
 * balanced JavaScript blocks so a comparison operator inside `${...}` cannot masquerade as the
 * markup's closing `>`. */
function openingTagEnd(source, start) {
  let quote = '';
  for (let i = start; i < source.length; i++) {
    const char = source[i];
    const pair = source.slice(i, i + 2);
    if (pair === '${') {
      i = blockEnd(source, i + 1) - 1;
      continue;
    }
    if (quote) {
      if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === '>') return i + 1;
  }
  return source.length;
}

/**
 * Findings for a component that renders its own public-part-bearing tag recursively without an
 * `exportparts` edge. JSDoc examples and prose comments are blanked before scanning.
 */
export function checkRecursivePartForwarding(classFile, classSource, context = {}) {
  const hasCssParts = context.hasCssParts ?? /@csspart\s+[A-Za-z0-9_-]+/.test(classSource);
  if (!hasCssParts) return [];
  const tag = context.tag ?? /@customElement\s+(lr-[a-z0-9-]+)/.exec(classSource)?.[1];
  if (!tag) return [];

  const stripped = htmlTemplateSurface(classSource);
  const rawLines = classSource.split('\n');
  const strippedLines = stripped.split('\n');
  const escapedTag = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const openings = new RegExp(`<${escapedTag}\\b`, 'g');
  const findings = [];
  for (const match of stripped.matchAll(openings)) {
    const line = lineOf(stripped, match.index);
    const opening = stripped.slice(match.index, openingTagEnd(stripped, match.index));
    if (/\bexportparts\s*=/.test(opening)) continue;
    if (isSuppressed(rawLines, strippedLines, line, 'recursive-part-forwarding')) continue;
    findings.push(
      `${rel(classFile)}:${line} [recursive-part-forwarding] <${tag}> recursively renders its own ` +
        `documented CSS-part surface without exportparts, so an outer <${tag}>::part(...) selector ` +
        `cannot reach descendants -- forward the public parts on this child edge or add a ` +
        `policy-allow(recursive-part-forwarding) suppression`,
    );
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Rule 3: part-compound
// ---------------------------------------------------------------------------

/** Offset just past the pseudo-classes and pseudo-elements chained directly at `start`. */
function pseudoChainEnd(css, start) {
  let end = start;
  for (;;) {
    const pseudo = /^::?[A-Za-z-][\w-]*/.exec(css.slice(end, end + 64));
    if (!pseudo) return end;
    end += pseudo[0].length;
    if (css[end] !== '(') continue;
    let depth = 0;
    do {
      if (css[end] === '(') depth += 1;
      else if (css[end] === ')') depth -= 1;
      end += 1;
    } while (depth > 0 && end < css.length);
  }
}

/**
 * Findings for `::part(x)` followed by anything a pseudo-element may not be followed by: an
 * attribute selector, a class or id, or any combinator (descendant, `>`, `+`, `~`). Pseudo-classes
 * and pseudo-elements attached directly to the `)` are valid and pass; what follows them is held to
 * the same rule.
 */
export function checkPartCompounds(file, styleSource) {
  const stripped = stripStyleComments(styleSource);
  const findings = [];
  for (const match of stripped.matchAll(/::part\([^)]*\)/g)) {
    const partEnd = match.index + match[0].length;
    const compoundEnd = pseudoChainEnd(stripped, partEnd);
    const after = stripped.slice(compoundEnd);
    const line = lineOf(stripped, match.index);
    const gap = /^\s*/.exec(after)[0];
    const next = after.slice(gap.length)[0];
    let reason;
    if (gap.length === 0 && after[0] === '[')
      reason =
        'an attribute selector -- encode the state in the part name (part="x x-state") and select ' +
        '::part(x-state), or pass the state in as an inline custom property';
    else if (gap.length === 0 && after[0] === '.')
      reason = 'a class selector -- a class inside another shadow root is not selectable; give the element its own part name';
    else if (gap.length === 0 && after[0] === '#')
      reason = 'an id selector -- an id inside another shadow root is not selectable; give the element its own part name';
    else if (next !== undefined && '>+~'.includes(next))
      reason = 'a combinator -- ::part() matches a single element and cannot reach its subtree or siblings; give the target its own part name';
    // A gap followed by the start of another compound selector is a descendant combinator. Anything
    // that ends or continues the *same* selector (`{`, `,`, `)`, a closing template backtick, a `$`
    // interpolation whose content is unknown) is fine, as is a pseudo attached with no gap at all.
    else if (gap.length > 0 && next !== undefined && !'{,)`$;'.includes(next))
      reason = 'a descendant selector -- ::part() matches a single element and cannot reach into its subtree; give the descendant its own part name';
    if (!reason) continue;
    findings.push(
      `${rel(file)}:${line} [part-compound] '${stripped.slice(match.index, compoundEnd)}' is followed by ${reason}. Per Selectors L4 a ` +
        `pseudo-element may only be followed by pseudo-classes, so this rule parses but never matches`,
    );
  }
  return findings;
}

// ---------------------------------------------------------------------------

function importedSiblingRuntimeModules(entryFile, sourceCache, allowedSiblings) {
  const dir = path.dirname(entryFile);
  const visited = new Set([entryFile]);
  const queue = [entryFile];
  const helpers = [];
  while (queue.length > 0) {
    const current = queue.pop();
    const stripped = stripJsComments(sourceCache.get(current) ?? '');
    for (const match of stripped.matchAll(/(?:from|import)\s*\(?\s*['"](\.\/[^'"]+)\.js['"]/g)) {
      const target = path.resolve(dir, `${match[1]}.ts`);
      if (visited.has(target) || !allowedSiblings.has(target)) continue;
      visited.add(target);
      queue.push(target);
      if (!target.endsWith('.class.ts')) helpers.push(target);
    }
  }
  return helpers.sort();
}

function run() {
  const files = walkIfPresent(componentsRoot);
  const styleFiles = [...files, ...walkIfPresent(internalRoot)].filter((file) => file.endsWith('.styles.ts')).sort();
  const runtimeFiles = componentRuntimeModules(componentsRoot, { recursive: true });
  const classFiles = runtimeFiles.filter((file) => file.endsWith('.class.ts'));
  const sourceCache = new Map(runtimeFiles.map((file) => [file, fs.readFileSync(file, 'utf8')]));
  const runtimeByDir = new Map();
  for (const file of runtimeFiles) {
    const dir = path.dirname(file);
    let set = runtimeByDir.get(dir);
    if (!set) runtimeByDir.set(dir, (set = new Set()));
    set.add(file);
  }

  const findings = [];
  let consumers = 0;
  let recursivePartComponents = 0;

  for (const classFile of classFiles) {
    const classSource = sourceCache.get(classFile);
    const dir = path.dirname(classFile);
    const siblingHelpers = importedSiblingRuntimeModules(classFile, sourceCache, runtimeByDir.get(dir) ?? new Set());
    const hasCssParts = /@csspart\s+[A-Za-z0-9_-]+/.test(classSource);
    const ownTag = /@customElement\s+(lr-[a-z0-9-]+)/.exec(classSource)?.[1];
    const recursiveFindings = checkRecursivePartForwarding(classFile, classSource, { tag: ownTag, hasCssParts });
    let isRecursive = false;
    if (hasCssParts && ownTag) {
      const templateSurface = htmlTemplateSurface(classSource);
      if (templateSurface.includes(`<${ownTag}`)) isRecursive = true;
      for (const helperFile of siblingHelpers) {
        const helperSource = sourceCache.get(helperFile);
        if (htmlTemplateSurface(helperSource).includes(`<${ownTag}`)) isRecursive = true;
        recursiveFindings.push(...checkRecursivePartForwarding(helperFile, helperSource, { tag: ownTag, hasCssParts }));
      }
    }
    if (isRecursive) recursivePartComponents++;
    findings.push(...recursiveFindings);

    const styleFile = classFile.replace(/\.class\.ts$/, '.styles.ts');
    if (!fs.existsSync(styleFile)) continue;
    const styleSource = fs.readFileSync(styleFile, 'utf8');
    const candidateSources = [
      { file: classFile, source: classSource },
      ...siblingHelpers.map((helperFile) => ({ file: helperFile, source: sourceCache.get(helperFile) })),
    ];
    let matchedConsumer = false;
    for (const candidate of candidateSources) {
      // Comment-stripped, so a `<lr-virtual-list>` in a JSDoc example does not count as a mount.
      if (!stripJsComments(candidate.source).includes(`<${HOST_TAG}`)) continue;
      matchedConsumer = true;
      findings.push(...checkCrossRootParts(candidate.file, candidate.source, styleFile, styleSource));
    }
    if (matchedConsumer) consumers++;
  }

  for (const helperFile of runtimeFiles.filter((file) => !file.endsWith('.class.ts'))) {
    const styleFile = helperFile.replace(/\.ts$/, '.styles.ts');
    if (!fs.existsSync(styleFile)) continue;
    const helperSource = sourceCache.get(helperFile);
    if (!stripJsComments(helperSource).includes(`<${HOST_TAG}`)) continue;
    consumers++;
    findings.push(...checkCrossRootParts(helperFile, helperSource, styleFile, fs.readFileSync(styleFile, 'utf8')));
  }

  for (const styleFile of styleFiles) {
    findings.push(...checkPartCompounds(styleFile, fs.readFileSync(styleFile, 'utf8')));
  }

  if (findings.length > 0) {
    console.error(`Part reachability failed with ${findings.length} finding(s):`);
    for (const finding of findings.sort()) console.error(`- ${finding}`);
    process.exitCode = 1;
  } else {
    console.log(
      `Part reachability passed: ${consumers} <${HOST_TAG}> consumer(s), ${recursivePartComponents} recursive public-part component(s), and ${styleFiles.length} style file(s) checked.`,
    );
  }
}

if (isMainModule(import.meta.url)) run();

export { run, stripJsComments };
