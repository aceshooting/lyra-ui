import { isMainModule } from './is-main-module.mjs';
import { lineAtOffset } from './lib/ast.mjs';

// Static check for the shared minimum icon-button hit-area convention (see
// src/internal/tokens.styles.ts's `--lr-icon-button-size`, 2.25rem/36px):
// every independently-interactive, icon-sized control (a literal `<button>`,
// or an element wearing `role="button"`/`tabindex="0"`) must resolve to at
// least that floor via `min-inline-size`/`min-block-size`, either directly or
// through the shared token. <lr-swatch-picker>'s `[part="swatch"]` (24px)
// and <lr-emoji-picker>'s `[part="emoji"]` (32px) shipped without that
// floor -- this script catches that class of gap in future components.
// Runtime-sensitive SVG/canvas geometry and the WCAG spacing exception
// cannot be inferred soundly from stylesheet text. targetHitAreaContract()
// therefore carries the exact state boundary for those targets, and
// check-hit-area.test.mjs exercises both its included and excluded fixtures.
// Component behavior tests remain responsible for measuring rendered boxes
// and camera/allocation-dependent pick geometry.
// This is a heuristic, text-based check (like check-manifest.mjs's own
// part="..." extraction, which it reuses the same balanced-scanning style
// from) -- it cannot resolve arbitrary `calc()`, run a real layout engine, or
// know a bare interpolated value's rendered length. See the header comment
// below the CLI entry point for the false-positive tuning notes and why this
// ships as a hard-fail rather than a warning.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { componentRuntimeModules } from './lib/component-runtime-modules.mjs';
import { parseProgram } from './lib/ast.mjs';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoots = [
  path.join(packageDir, 'src', 'components'),
  path.join(packageDir, 'src', 'internal'),
];

const FLOOR_PX = 36; // --lr-icon-button-size == 2.25rem == 36px at the default 16px root.
const REM_PX = 16;
const ICON_BUTTON_TOKEN = '--lr-icon-button-size';
const ESCAPE_HATCH = 'hit-area-exempt';

/**
 * Returns the physical-target contract for one rendered-state
 * fixture, or `null` when that state is deliberately outside this policy.
 *
 * This is intentionally an exact allowlist. The repository's 40px compact
 * control convention is not a blanket minimum for ordinary text, full-row,
 * or native controls. WCAG 2.5.8's 24px/spacing boundary likewise applies
 * here only to the component states whose physical geometry can
 * become too small.
 */
export function targetHitAreaContract(target) {
  const { component, part } = target;

  if (
    component === 'lr-avatar-group' &&
    part === 'overflow-badge' &&
    (target.size == null || target.size === '' || target.size === 'md' || target.size === 'sm')
  ) {
    return { minimumPx: 40, kind: 'compact' };
  }

  if (
    component === 'lr-rating' &&
    part === 'base' &&
    Number.isFinite(target.max) &&
    target.max <= 1
  ) {
    return { minimumPx: 40, kind: 'compact' };
  }

  if (component === 'lr-calendar' && part === 'event') {
    return { minimumPx: 24, kind: 'wcag' };
  }

  if (component === 'lr-segmented' && part === 'segment') {
    return { minimumPx: 24, kind: 'wcag' };
  }

  if (
    component === 'lr-embedding-explorer' &&
    part === 'point' &&
    Number.isFinite(target.allocationPx) &&
    target.allocationPx < 384
  ) {
    return { minimumPx: 24, kind: 'wcag' };
  }

  if (
    component === 'lr-graph' &&
    (target.renderer === 'svg' || target.renderer === 'canvas') &&
    (part === 'node' || part === 'link' || (part === 'hull' && target.needsExpandedHullPick === true))
  ) {
    return { minimumPx: 24, kind: 'wcag' };
  }

  // lr-media-card's whole-card [part="base"] is an ordinary composite/native control (an <img>,
  // or an icon+filename chip), not a compact icon-sized toggle -- see the class doc's rationale
  // for not reaching for the 40px --lr-icon-button-size floor here. But the image kind's rendered
  // box is driven entirely by the source image (object-fit: contain against a max-height only, no
  // minimum), so a small/thumbnail source can otherwise render well under 24px. Scoped to
  // mediaKind: 'image' specifically: the file-chip fallback's icon+filename+padding content
  // already clears 24px on its own, and video's separate [part="open-button"] already carries the
  // 40px compact floor.
  if (component === 'lr-media-card' && part === 'base' && target.mediaKind === 'image') {
    return { minimumPx: 24, kind: 'wcag' };
  }

  if (
    (component === 'lr-span-waterfall' && part === 'bar') ||
    (component === 'lr-radio-button' && part === 'base') ||
    (component === 'lr-breadcrumb-item' && part === 'base') ||
    (component === 'lr-map' && part === 'marker')
  ) {
    return { minimumPx: 24, kind: 'physical' };
  }

  return null;
}

/**
 * Checks measured fixture boxes against targetHitAreaContract(). A compact
 * target and an explicitly physical target must meet their floor in both axes. A WCAG target may instead use
 * the 2.5.8 spacing exception: an undersized target passes when the nearest
 * other target centre is at least 24px away.
 */
export function findMeasuredHitAreaViolations(targets) {
  const findings = [];
  for (const target of targets) {
    const contract = targetHitAreaContract(target);
    if (!contract) continue;

    const width = Number(target.widthPx);
    const height = Number(target.heightPx);
    const hasMinimumBox =
      Number.isFinite(width) &&
      Number.isFinite(height) &&
      width >= contract.minimumPx &&
      height >= contract.minimumPx;
    const hasWcagSpacing =
      contract.kind === 'wcag' &&
      (target.nearestTargetCenterDistancePx === Number.POSITIVE_INFINITY ||
        (Number.isFinite(target.nearestTargetCenterDistancePx) &&
          target.nearestTargetCenterDistancePx >= contract.minimumPx));
    if (hasMinimumBox || hasWcagSpacing) continue;

    const state = [
      target.size != null && `size=${String(target.size)}`,
      target.max != null && `max=${String(target.max)}`,
      target.renderer && `renderer=${String(target.renderer)}`,
      target.allocationPx != null && `allocation=${String(target.allocationPx)}px`,
      target.cameraScale != null && `cameraScale=${String(target.cameraScale)}`,
    ]
      .filter(Boolean)
      .join(', ');
    findings.push(
      `${target.component}::part(${target.part})${state ? ` (${state})` : ''} measures ` +
        `${Number.isFinite(width) ? width : 'invalid'}x${Number.isFinite(height) ? height : 'invalid'}px; ` +
        `the ${contract.kind === 'compact' ? 'compact-control' : 'WCAG 2.5.8'} floor is ` +
        `${contract.minimumPx}px${contract.kind === 'wcag' ? ' unless target spacing is sufficient' : ''}`,
    );
  }
  return findings;
}


// Block comments are blanked char-for-char (not removed) so every later byte
// offset -- and therefore every line number computed from it -- still lines
// up with the original source. Whole-line `//` comments are blanked the same
// way; a trailing same-line `// ...` is deliberately left alone since
// distinguishing it from a `//` inside a string/template without a real
// tokenizer isn't worth the complexity here (see check-style-policy.mjs's
// own stripComments(), which only handles block comments for the same
// reason).
export function stripComments(source) {
  let out = source.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
  out = out
    .split('\n')
    .map((line) => (/^\s*\/\//.test(line) ? line.replace(/./g, ' ') : line))
    .join('\n');
  return out;
}

export const lineAt = lineAtOffset;

// Scans forward from `startIndex` (the character right after an opening
// delimiter already consumed by the caller) for the matching `closeChar`,
// tracking nested `openChar`/`closeChar` pairs. Used for both `${...}` and
// `(...)` so a `>`, `,`, or `)` inside a nested expression never terminates
// the enclosing construct early.
export function extractBalanced(text, startIndex, openChar, closeChar) {
  let depth = 1;
  let i = startIndex;
  while (i < text.length) {
    const ch = text[i];
    if (ch === openChar) depth++;
    else if (ch === closeChar) {
      depth--;
      if (depth === 0) return { content: text.slice(startIndex, i), end: i };
    }
    i++;
  }
  return null;
}

// Scans forward from `startIndex` (right after a template literal's opening
// backtick) for the matching closing backtick, skipping over every nested
// `${...}` expression (which may itself contain quotes, parens, or even a
// nested template literal) so a `` ` `` inside one never ends the outer
// template early. Used to pull the full body out of a `const x = html\`...\`
// declared elsewhere in the file, when a candidate's content is just a bare
// `${x}` reference to it (see contentLooksLikeText()'s wholeSource param).
function extractBalancedBacktick(text, startIndex) {
  let i = startIndex;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') { i += 2; continue; }
    if (ch === '`') return text.slice(startIndex, i);
    if (ch === '$' && text[i + 1] === '{') {
      const balanced = extractBalanced(text, i + 2, '{', '}');
      if (!balanced) return null;
      i = balanced.end + 1;
      continue;
    }
    i++;
  }
  return null;
}

// Walks `source` for HTML-shaped opening tags (`<name ...>`), respecting
// quoted attribute values and `${...}` template expressions so a bare `>`
// inside either (a comparison operator, a nested arrow function, whatever)
// never closes the tag early. This deliberately does not special-case
// TypeScript generics (`Set<string>`, `Array<Map<string, number>>`, ...) --
// they parse as tags with no attributes of interest (their "tag name" is a
// type name, never `button`, and they carry no `part=`/`role=`/`tabindex=`),
// so they fall out of every later filter for free.
export function* openTags(source) {
  const n = source.length;
  let i = 0;
  while (i < n) {
    if (source[i] === '<' && source[i + 1] !== '/' && /[a-zA-Z]/.test(source[i + 1] ?? '')) {
      let j = i + 1;
      while (j < n && /[a-zA-Z0-9-]/.test(source[j])) j++;
      const tagName = source.slice(i + 1, j);
      let k = j;
      let quote = null;
      let braceDepth = 0;
      let closed = false;
      while (k < n) {
        const ch = source[k];
        if (quote) {
          if (ch === '\\') { k += 2; continue; }
          if (ch === quote) quote = null;
          k++;
          continue;
        }
        if (ch === '"' || ch === "'" || ch === '`') { quote = ch; k++; continue; }
        if (ch === '$' && source[k + 1] === '{') { braceDepth++; k += 2; continue; }
        if (braceDepth > 0) {
          if (ch === '{') braceDepth++;
          else if (ch === '}') braceDepth--;
          k++;
          continue;
        }
        if (ch === '<') break; // an unclosed '<...' before the next '>' -- not a real tag, bail
        if (ch === '>') { closed = true; break; }
        k++;
      }
      if (closed) {
        yield { tagName, attrText: source.slice(j, k), tagStart: i, contentStart: k + 1 };
        i = k + 1;
        continue;
      }
    }
    i++;
  }
}

// Approximate same-tag-name depth counting to find the closing tag matching
// an opening tag that ended at `contentStart`. Good enough for this
// codebase's Lit templates (no self-closing `<button/>`-style shorthand for
// the tag names this check cares about); a parse failure returns null and
// the caller treats the candidate conservatively (see findCandidates()).
export function findMatchingClose(source, tagName, contentStart) {
  const openRe = new RegExp(`<${tagName}\\b`, 'i');
  const closeRe = new RegExp(`<\\/${tagName}\\s*>`, 'i');
  let depth = 1;
  let i = contentStart;
  while (i < source.length) {
    const rest = source.slice(i);
    const openIdx = rest.search(openRe);
    const closeMatch = rest.match(closeRe);
    const closeIdx = closeMatch ? rest.indexOf(closeMatch[0]) : -1;
    if (closeIdx === -1) return null;
    if (openIdx !== -1 && openIdx < closeIdx) {
      depth++;
      i += openIdx + 1;
    } else {
      depth--;
      if (depth === 0) return { start: i + closeIdx, end: i + closeIdx + closeMatch[0].length };
      i += closeIdx + closeMatch[0].length;
    }
  }
  return null;
}

// Reads one attribute's value out of a tag's raw attribute text. Returns
// `{ kind: 'static', value }` for `name="literal"` / `name='literal'`,
// `{ kind: 'dynamic', expr }` for `name=${...}` (expr is the balanced inner
// text), or null if the attribute isn't present at all.
export function getAttr(attrText, name) {
  const re = new RegExp(`(?:^|[\\s"'\`}])${name}\\s*=\\s*`, 'g');
  let m;
  while ((m = re.exec(attrText))) {
    const after = attrText.slice(m.index + m[0].length);
    if (after[0] === '"' || after[0] === "'") {
      const quote = after[0];
      const end = after.indexOf(quote, 1);
      if (end === -1) continue;
      return { kind: 'static', value: after.slice(1, end) };
    }
    if (after.startsWith('${')) {
      const balanced = extractBalanced(after, 2, '{', '}');
      if (!balanced) continue;
      return { kind: 'dynamic', expr: balanced.content };
    }
  }
  return null;
}

export function isRoleButton(attrText) {
  const role = getAttr(attrText, 'role');
  if (!role) return false;
  if (role.kind === 'static') return role.value === 'button';
  return /['"]button['"]/.test(role.expr);
}

export function isTabindexZero(attrText) {
  const tabindex = getAttr(attrText, 'tabindex');
  if (!tabindex) return false;
  if (tabindex.kind === 'static') return tabindex.value === '0';
  // A dynamic roving-tabindex ternary (e.g. `cond ? 0 : -1}` / `cond ? '0' :
  // '-1'`) -- a standalone `0` token (not part of a longer number like `10`
  // or `0.5`) in either branch means this element is focusable in at least
  // one rendered state.
  return /(?<![\w.'"-])0(?!['"]?[\w.-])/.test(tabindex.expr);
}

// Narrows a conditional expression down to just its ternary branch(es),
// dropping the condition itself -- e.g. `direction === 'up' ? 'up-button' :
// 'down-button'` must not let the condition's own `'up'` string literal leak
// in as a spurious extra "part name". Finds the first paren/bracket/brace-
// depth-0 `?` that isn't `?.` (optional chaining) or `??` (nullish
// coalescing) and returns everything after it; a chained/nested ternary in
// the false branch (`a ? b : c ? d : e`) is still covered in full since
// everything from the first top-level `?` onward is kept. Returns null (use
// the whole expression) when there's no top-level ternary at all.
function ternaryBranches(expr) {
  let depth = 0;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    else if (depth === 0 && ch === '?' && expr[i + 1] !== '.' && expr[i + 1] !== '?' && expr[i - 1] !== '?') {
      return expr.slice(i + 1);
    }
  }
  return null;
}

/**
 * Every expression a conditional could evaluate TO, with the conditions themselves discarded.
 *
 * Stripping only the first condition is not enough once the alternate is itself a conditional --
 * `a === 'success' ? 'base ok' : b === 'error' ? 'base bad' : 'base'` left `=== 'error'` in the
 * text, so `error` was read as a part name and demanded a `[part='error']` rule that should never
 * exist. Recursing on both arms of each top-level `:` keeps only real value positions.
 */
function conditionalValueExpressions(expr) {
  const rest = ternaryBranches(expr);
  if (rest === null) return [expr];
  let depth = 0;
  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i];
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    else if (depth === 0 && ch === '?') {
      // A nested conditional inside the consequent; hand the whole tail to the recursion.
      break;
    } else if (depth === 0 && ch === ':') {
      return [
        ...conditionalValueExpressions(rest.slice(0, i)),
        ...conditionalValueExpressions(rest.slice(i + 1)),
      ];
    }
  }
  return conditionalValueExpressions(rest);
}

/**
 * The token GROUPS a `part=` attribute can render as: one group per possible attribute value, each
 * holding that value's whitespace-separated tokens.
 *
 * Grouping matters because a multi-token `part="base base-error"` is still ONE element and ONE box.
 * Flattening it demanded a separate sized rule per token, so encoding state in the part name -- the
 * pattern this repo mandates, since `::part(base)[state]` never matches -- was penalised for doing
 * the right thing.
 */
function literalGroups(text) {
  const groups = [];
  for (const m of text.matchAll(/["']([^"']+)["']/g)) {
    const tokens = m[1].trim().split(/\s+/).filter(Boolean);
    if (tokens.length) groups.push(tokens);
  }
  return groups;
}

function collectLiterals(text) {
  const names = new Set();
  for (const m of text.matchAll(/["']([^"']+)["']/g)) {
    for (const token of m[1].trim().split(/\s+/)) if (token) names.add(token);
  }
  return names;
}

// Resolves every literal part name a `part=` attribute could statically
// render as. Mirrors check-manifest.mjs's namesFromTemplates() resolution
// order (ternary-of-literals, a referenced `const/let part = ...`, a typed
// `part: 'a' | 'b'` parameter) but scoped to a single attribute occurrence
// rather than the whole file, since a guard-rule lookup needs to know
// specifically which part name(s) apply to *this* element.
export function resolvePartNames(attrText, wholeSource) {
  const part = getAttr(attrText, 'part');
  if (!part) return [];
  const fromExpression = (expr) =>
    conditionalValueExpressions(expr).flatMap((value) => literalGroups(value));
  if (part.kind === 'static') {
    const tokens = part.value.trim().split(/\s+/).filter(Boolean);
    return tokens.length ? [tokens] : [];
  }
  const expr = part.expr.trim();
  // `part=${'a b'}` / `part=${cond ? 'a b' : 'a'}` -- one group per value position.
  const groups = fromExpression(expr);
  if (groups.length > 0) return groups;
  // `part=${identifier}` -- resolve via a `const/let identifier = ...` assignment
  // (conditional-of-literals or a single literal) declared anywhere earlier in the file.
  const identifierMatch = expr.match(/^\s*([A-Za-z_$][\w$]*)\s*$/);
  if (identifierMatch) {
    const identifier = identifierMatch[1];
    const assign = wholeSource.match(new RegExp(`\\b(?:const|let)\\s+${identifier}\\s*=([^;]+);`));
    if (assign) return fromExpression(assign[1].trim());
  }
  return [];
}

// A call to a `*Icon(...)` helper (this codebase's internal/icons.ts naming
// convention -- chevronIcon(), closeIcon(), playIcon(), ...) or `.localize(`
// (this codebase's i18n convention, see localize()'s own gotcha in project
// memory) are the two statically-recognizable "this renders as text/a
// translated label, not a compact glyph" signals. Everything else bare
// (`${item.emoji}`, `${option.icon}`, a plain property/variable reference)
// is deliberately left ambiguous and treated as NOT meaningful text -- see
// the false-positive-rate notes below for why: <lr-emoji-picker>'s own
// `${item.emoji}` is exactly this shape, and it's the shape this check
// exists to catch.
const ICON_CALL_RE = /\$\{[^{}]*\b\w*Icon\([^)]*\)[^{}]*\}/g;
const TEXT_CALL_RE = /\.localize\(/;

// Determines whether the rendered content of a candidate element (the
// template text strictly between its opening and closing tag) looks like a
// normal-sized, textual/slotted/composite control rather than a compact icon
// toggle. `wholeSource` lets a bare `${identifier}` content expression (no
// markup of its own at the call site) follow that reference back to a
// `const identifier = html\`...\`` declared elsewhere in the same file --
// e.g. <lr-app-rail-item>'s `[part="base"]`, whose actual composite icon
// + label + tooltip markup lives in a `content` variable built once and
// reused across its `<a>`/`<button>` branches, not inlined at either call
// site.
function contentLooksLikeText(content, wholeSource, depth = 0) {
  if (/<slot\b/.test(content)) return { excluded: true, reason: 'contains a <slot>' };

  const bareIdentifier = content.trim().match(/^\$\{\s*([A-Za-z_$][\w$]*)\s*\}$/);
  if (bareIdentifier && depth < 4 && wholeSource) {
    const identifier = bareIdentifier[1];
    const declMatch = wholeSource.match(new RegExp(`\\b(?:const|let)\\s+${identifier}\\s*=\\s*(?:html|svg)?\\s*\``));
    if (declMatch) {
      const backtickIndex = declMatch.index + declMatch[0].length;
      const balanced = extractBalancedBacktick(wholeSource, backtickIndex);
      if (balanced) return contentLooksLikeText(balanced, wholeSource, depth + 1);
    }
  }

  let working = content;
  // Strip decorative wrappers: elements marked aria-hidden="true" (this
  // codebase's consistent convention for icon-only wrapper spans, e.g.
  // code-block/json-viewer's `<span class="chevron" aria-hidden="true">`)
  // are removed whole (tag + content) before judging what's left.
  for (;;) {
    let strippedAny = false;
    for (const tag of openTags(working)) {
      if (!/aria-hidden\s*=\s*["']true["']/.test(tag.attrText)) continue;
      const close = findMatchingClose(working, tag.tagName, tag.contentStart);
      if (!close) continue;
      working = working.slice(0, tag.tagStart) + working.slice(close.end);
      strippedAny = true;
      break; // indices shifted -- restart the scan over the shrunk string
    }
    if (!strippedAny) break;
  }

  // Any element still standing after decorative stripping means this button
  // wraps a sibling/nested region beyond a single glyph -- a composite row
  // (e.g. <lr-activity-feed>'s `[part="header"]`, which also carries its
  // own `[part="label"]`/`[part="summary"]` text spans) or a genuinely
  // nested real control (<lr-table>'s sortable `<th>` wrapping its own
  // `<button>`). Both are "regular-sized", not a bare icon toggle, no matter
  // what text each nested part actually renders.
  for (const _tag of openTags(working)) {
    return { excluded: true, reason: 'contains a non-decorative nested element' };
  }

  // No nested markup left -- content is now plain text and/or bare
  // interpolations. Strip icon-helper calls that were used directly (no
  // wrapping span at all, e.g. <lr-date-picker>'s `[part="previous"]`).
  working = working.replace(ICON_CALL_RE, '');
  if (TEXT_CALL_RE.test(working)) return { excluded: true, reason: 'renders a this.localize(...) label' };
  // A bare interpolation whose expression reads an obviously text/label-
  // shaped property (`${this.titleText}`, `${test.name}`, ...) is the last
  // static signal available for the genuinely ambiguous "bare interpolation,
  // no wrapping tag" case (see ICON_CALL_RE's doc comment) -- e.g.
  // <lr-source-card>'s `[part="title"]` button, an auto-width hyperlink-
  // styled heading with neither a flex-grow nor a 100%-width tell. This is
  // a narrower, lower-confidence heuristic than the two calls above, so it
  // only runs after both of them have already come up empty.
  if (/\$\{[^{}]*(?:title|label|name|headline|summary|caption)[^{}]*\}/i.test(working)) {
    return { excluded: true, reason: 'renders a title/label/name-shaped bare interpolation' };
  }
  // A literal text node (not inside any `${...}`) is always meaningful
  // (e.g. <lr-callout>'s `[part="close-button"]`'s literal "×"). A bare
  // expression body left over after all of the above (`${item.emoji}`,
  // `${line}`, ...) is deliberately left ambiguous -- see the doc comment
  // above ICON_CALL_RE for why it stays a candidate instead.
  const outsideInterpolation = working.replace(/\$\{[^{}]*\}/g, ' ');
  if (/[A-Za-z0-9]/.test(outsideInterpolation)) return { excluded: true, reason: 'literal text content' };
  return { excluded: false };
}

// ---- CSS-side guard lookup -------------------------------------------------

export function parseRuleBlocks(css) {
  const blocks = [];
  function parseLevel(from, to) {
    let headerStart = from;
    let j = from;
    while (j < to) {
      if (css[j] === '{') {
        const header = css.slice(headerStart, j).trim();
        let depth = 1;
        let k = j + 1;
        while (k < to && depth > 0) {
          if (css[k] === '{') depth++;
          else if (css[k] === '}') depth--;
          k++;
        }
        const bodyStart = j + 1;
        const bodyEnd = k - 1;
        const body = css.slice(bodyStart, bodyEnd);
        if (/^@(?:media|supports|container)\b/.test(header) || /\bcss`/.test(body)) {
          parseLevel(bodyStart, bodyEnd);
        } else if (!header.startsWith('@') && header) {
          blocks.push({ selector: header, body });
        }
        j = k;
        headerStart = k;
        continue;
      }
      j++;
    }
  }
  parseLevel(0, css.length);
  return blocks;
}

export function splitTopLevel(text, separatorRe) {
  const parts = [];
  let depth = 0;
  let last = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (depth === 0) {
      separatorRe.lastIndex = i;
      const m = separatorRe.exec(text);
      if (m && m.index === i) {
        parts.push(text.slice(last, i));
        i += Math.max(m[0].length - 1, 0);
        last = i + 1;
      }
    }
  }
  parts.push(text.slice(last));
  return parts;
}

export function lastCompound(selector) {
  // Split on combinators (descendant-space, `>`, `+`, `~`) at paren-depth 0,
  // so `:host(:disabled) [part='trigger']` splits into [":host(:disabled)",
  // "[part='trigger']"] rather than being confused by the space inside
  // `:host(...)`. The sibling-combinator `~` must NOT match when it's really
  // the attribute "contains token" operator `~=` (e.g. `[part~='item']`) --
  // otherwise this splits that attribute selector in half and returns just
  // `="item']"` as the "compound", silently failing to match ever again.
  const compounds = splitTopLevel(selector.trim(), /[ \t\n]+|>|\+|~(?!=)/g).map((s) => s.trim()).filter(Boolean);
  return compounds.at(-1) ?? '';
}

/** `value` is the element's whole `part` attribute, which `[part='x']` has to equal. */
export function partSelectorMatches(compound, partName, value = partName) {
  // A selector can guard a local part (`[part="x"]`) or an exposed part on a
  // composed child (`lr-virtual-list::part(x)`). The latter still styles the
  // interactive box represented by this component's public part contract; it
  // must not be treated like an unrelated pseudo-element such as `::before`.
  const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escaped = escape(partName);
  if (compound.includes('::')) {
    // `::part(x)::before` sizes generated content, not the part's own box.
    return new RegExp(`::part\\(\\s*${escaped}\\s*\\)(?!.*(?:::|:(?:before|after|first-line|first-letter)\\b))`, 's').test(compound);
  }
  const re = new RegExp(`\\[part(?:~=(['"])${escaped}\\1|=(['"])${escape(value)}\\2)\\]`);
  return re.test(compound);
}

function resolveLength(raw, localVars, depth = 0) {
  const value = raw.trim();
  const varMatch = value.match(/^var\(/);
  if (varMatch) {
    const balanced = extractBalanced(value, 4, '(', ')');
    if (!balanced) return { kind: 'unresolved', px: null };
    const commaIdx = splitTopLevel(balanced.content, /,/g);
    const varName = commaIdx[0].trim();
    const fallback = commaIdx.length > 1 ? commaIdx.slice(1).join(',').trim() : null;
    if (varName === ICON_BUTTON_TOKEN) return { kind: 'token', px: FLOOR_PX };
    const sizeToken = varName.match(/^--lr-size-(neg-)?([0-9]+(?:-[0-9]+)?)(rem|px|em|ch)$/);
    if (sizeToken) {
      const [, neg, digits, unit] = sizeToken;
      if (neg) return { kind: 'literal', px: -1 };
      if (unit !== 'rem' && unit !== 'px') return { kind: 'unresolved', px: null };
      const num = Number(digits.replace('-', '.'));
      return { kind: 'literal', px: unit === 'rem' ? num * REM_PX : num };
    }
    if (depth < 4 && localVars.has(varName)) return resolveLength(localVars.get(varName), localVars, depth + 1);
    if (fallback && depth < 4) return resolveLength(fallback, localVars, depth + 1);
    return { kind: 'unresolved', px: null };
  }
  const fnMatch = value.match(/^(min|max)\(/);
  if (fnMatch) {
    const balanced = extractBalanced(value, fnMatch[0].length, '(', ')');
    if (!balanced) return { kind: 'unresolved', px: null };
    const args = splitTopLevel(balanced.content, /,/g).map((arg) => resolveLength(arg, localVars, depth + 1));
    if (args.some((arg) => arg.kind === 'unresolved')) return { kind: 'unresolved', px: null };
    const pxValues = args.map((arg) => arg.px);
    const px = fnMatch[1] === 'min' ? Math.min(...pxValues) : Math.max(...pxValues);
    return { kind: 'literal', px };
  }
  const literal = value.match(/^([-+]?(?:\d+(?:\.\d+)?|\.\d+))(rem|px)$/);
  if (literal) {
    const num = Number(literal[1]);
    return { kind: 'literal', px: literal[2] === 'rem' ? num * REM_PX : num };
  }
  return { kind: 'unresolved', px: null };
}

function isCompliant(resolved) {
  return resolved.kind === 'token' || (resolved.kind === 'literal' && resolved.px >= FLOOR_PX);
}

function collectLocalVars(css) {
  const vars = new Map();
  for (const m of css.matchAll(/(--[A-Za-z][\w-]*)\s*:\s*([^;]+);/g)) {
    if (!vars.has(m[1])) vars.set(m[1], m[2]);
  }
  return vars;
}

// A rule that sets `flex-grow`/shorthand `flex` to a positive value
// deliberately grows the element to consume its row's remaining space (e.g.
// <lr-test-results>'s `[part="test-name"]`, `flex: 1 1 auto` with
// `min-inline-size: 6ch` only as an anti-collapse floor, not its real
// rendered width). That's the opposite of "compact icon toggle" -- every
// actual icon-button reference shape in this codebase (code-block/
// json-viewer's own `[part="toggle"]`) instead pins `flex: 0 0 auto`. A
// bare interpolation with no wrapping tag (this check's ambiguous case, see
// ICON_CALL_RE's doc comment) is exactly what a "grows to fill the row" text
// button looks like structurally, so this is checked as a dedicated escape
// alongside the class-based full-width one above.
function hasPositiveFlexGrow(body) {
  const flexGrowMatch = body.match(/(?:^|;)\s*flex-grow\s*:\s*([^;]+);/);
  if (flexGrowMatch && Number.parseFloat(flexGrowMatch[1]) > 0) return true;
  const flexMatch = body.match(/(?:^|;)\s*flex\s*:\s*([^;]+);/);
  if (flexMatch) {
    const first = Number.parseFloat(flexMatch[1].trim().split(/\s+/)[0]);
    if (!Number.isNaN(first) && first > 0) return true;
  }
  return false;
}

// For a given part name, finds every rule block whose selector's rightmost
// compound targets `[part='name']`/`[part~='name']` directly (not as an
// ancestor of some other descendant -- see lastCompound()) and reports on
// its min-inline-size/min-block-size declarations. A part can legitimately
// be guarded by more than one block (e.g. a base rule plus a `:host([x])`
// contextual override); every matching block's declared sizes are checked,
// so a later, more specific rule that shrinks the box below the floor is
// still caught even when an earlier base rule is compliant.
const iconHitTargetDeclarations = fs.readFileSync(
  path.join(packageDir, 'src/internal/interactive-control.styles.ts'), 'utf8',
).match(/export const iconHitTarget = css`([\s\S]*?)`;/)?.[1];

function expandHitTarget(source) {
  if (!iconHitTargetDeclarations || !/\b(?:iconHitTarget|iconActionStyles|outlinedActionStyles)\b/.test(source)) return source;
  let program;
  try {
    program = parseProgram('styles.ts', source);
  } catch {
    // Plain CSS fixtures cannot import a declaration fragment.
    return source;
  }
  const fragments = new Set();
  const recipes = new Set();
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration' || statement.importKind === 'type') continue;
    const module = statement.source.value.match(/^(?:(?:\.\.\/)+internal\/|\.\/)(interactive-control|icon-action)\.styles\.js$/)?.[1];
    if (!module) continue;
    for (const specifier of statement.specifiers) {
      if (specifier.type !== 'ImportSpecifier' || specifier.importKind === 'type') continue;
      if (module === 'interactive-control' && specifier.imported.name === 'iconHitTarget') {
        fragments.add(specifier.local.name);
      }
      if (module === 'icon-action' && (specifier.imported.name === 'iconActionStyles' || specifier.imported.name === 'outlinedActionStyles')) {
        recipes.add(specifier.local.name);
      }
    }
  }
  const replacements = [];
  const bindingNames = (pattern, names = new Set()) => {
    if (!pattern || typeof pattern !== 'object') return names;
    if (pattern.type === 'Identifier') names.add(pattern.name);
    else if (pattern.type === 'AssignmentPattern') bindingNames(pattern.left, names);
    else if (pattern.type === 'RestElement') bindingNames(pattern.argument, names);
    else if (pattern.type === 'ArrayPattern') pattern.elements.forEach((el) => bindingNames(el, names));
    else if (pattern.type === 'ObjectPattern') pattern.properties.forEach((prop) => bindingNames(prop.value ?? prop.argument, names));
    return names;
  };
  const expandTemplate = (template, shadowed) => {
    if (template?.type !== 'TaggedTemplateExpression' || template.tag?.type !== 'Identifier' || template.tag.name !== 'css') return;
    for (const expression of template.quasi.expressions) {
      let css;
      if (expression.type === 'Identifier' && fragments.has(expression.name) && !shadowed.has(expression.name)) {
        css = iconHitTargetDeclarations;
      } else if (expression.type === 'CallExpression' && expression.callee.type === 'Identifier' &&
          recipes.has(expression.callee.name) && !shadowed.has(expression.callee.name)) {
        // The shared recipe puts the same floor in the supplied selector's base rule.
        const selector = expression.arguments[0];
        if (selector?.type === 'Literal' && typeof selector.value === 'string') {
          css = `${selector.value} { ${iconHitTargetDeclarations} }`;
        }
      }
      if (css === undefined) continue;
      let start = expression.start;
      let end = expression.end;
      while (/\s/.test(source[start - 1] ?? '') && start > 0) start--;
      while (/\s/.test(source[end] ?? '') && end < source.length) end++;
      if (source.slice(start - 2, start) === '${' && source[end] === '}') {
        replacements.push({ start: start - 2, end: end + 1, css });
      }
    }
  };
  const visitNode = (node, shadowed) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'TaggedTemplateExpression') {
      expandTemplate(node, shadowed);
      return;
    }
    if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') {
      const nextShadowed = new Set(shadowed);
      for (const param of node.params ?? []) bindingNames(param, nextShadowed);
      if (node.body?.type === 'BlockStatement') {
        for (const stmt of node.body.body) {
          if (stmt.type === 'VariableDeclaration') {
            for (const decl of stmt.declarations) bindingNames(decl.id, nextShadowed);
          }
        }
      }
      visitNode(node.body, nextShadowed);
      return;
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach((item) => visitNode(item, shadowed));
      else if (value && typeof value === 'object') visitNode(value, shadowed);
    }
  };
  visitNode(program, new Set());
  for (const replacement of replacements.sort((a, b) => b.start - a.start)) {
    source = source.slice(0, replacement.start) + replacement.css + source.slice(replacement.end);
  }
  return source;
}

function attributeSelectorMatches(compound, candidate) {
  // The first rule in a raw TypeScript sheet includes its declaration prefix.
  compound = compound.replace(/^[\s\S]*\bcss`/, '').trim();
  // Shared action sheets address the same button through its static data attribute.
  // Only an exact target compound is evidence: descendants, pseudo-elements and
  // attributes on another element cannot authorize the target floor. State-qualified
  // overrides are checked conservatively in every state they could affect.
  if (compound.includes('::') || lastCompound(compound) !== compound) return false;
  const match = compound.match(/^([a-z][a-z0-9-]*)?((?:\[data-[a-z0-9-]+(?:=['"][^'"]*['"])?\])+)((?::[a-z-]+(?:\((?:[^()]|\([^()]*\))*\))?)*)$/);
  if (!match || (match[1] && match[1] !== candidate.tagName)) return false;
  for (const attribute of match[2].matchAll(/\[(data-[a-z0-9-]+)(?:=(['"])(.*?)\2)?\]/g)) {
    const actual = getAttr(candidate.attrText, attribute[1]);
    if (!actual || actual.kind !== 'static' || (attribute[3] !== undefined && actual.value !== attribute[3])) return false;
  }
  return { unconditional: match[3] === '' };
}

function guardResultForPart(styleSources, partName, candidate, value) {
  const blocks = [];
  for (const css of styleSources) {
    for (const block of parseRuleBlocks(css)) {
      const selectors = splitTopLevel(block.selector, /,/g);
      const partMatch = selectors.some((selector) => partSelectorMatches(lastCompound(selector), partName, value));
      const attributeMatches = selectors.map((selector) => attributeSelectorMatches(selector.trim(), candidate)).filter(Boolean);
      if (partMatch || attributeMatches.length) {
        // State-only attribute rules can invalidate a floor, but cannot establish
        // the minimum size of the resting target. Preserve the existing part path.
        blocks.push({ ...block, establishesFloor: partMatch || attributeMatches.some((match) => match.unconditional) });
      }
    }
  }
  if (blocks.length === 0) return { found: false, offending: [] };
  if (blocks.some((block) => block.establishesFloor && hasPositiveFlexGrow(block.body))) return { found: true, offending: [], sawInline: true, sawBlock: true };

  const localVars = collectLocalVars(styleSources.join('\n'));
  const offending = [];
  let sawInline = false;
  let sawBlock = false;
  for (const block of blocks) {
    for (const match of block.body.matchAll(/(?:^|;)\s*(min-inline-size|min-block-size)\s*:\s*([^;]+)(?=;|$)/g)) {
      const property = match[1];
      if (block.establishesFloor) {
        if (property === 'min-inline-size') sawInline = true;
        else sawBlock = true;
      }
      const resolved = resolveLength(match[2], localVars);
      if (!isCompliant(resolved)) offending.push({ selector: block.selector.trim(), property, raw: match[2].trim(), resolved });
    }
  }
  return { found: true, offending, sawInline, sawBlock };
}

// ---- Candidate detection ---------------------------------------------------

// SVG geometry marks (chart bars/points, graph nodes/edges/hulls, minimap
// viewport rects, ...) are frequently `role="button" tabindex="0"` with
// their own `part=` for keyboard-accessible data marks, but their rendered
// "hit area" is their data-driven geometry (a bar's width/height, a point's
// radius) -- not a decorative icon-glyph box a CSS min-inline-size/
// min-block-size floor was ever meant to govern. Forcing every chart mark to
// a 40px minimum would fight the very thing they're drawn to represent, so
// this check scopes itself to HTML boxes and excludes the SVG shape
// elements entirely.
export const SVG_GEOMETRY_TAGS = new Set(['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line', 'g']);

function resolveClassNames(attrText) {
  const cls = getAttr(attrText, 'class');
  if (!cls) return [];
  if (cls.kind === 'static') return cls.value.trim().split(/\s+/).filter(Boolean);
  const expr = cls.expr.trim();
  return [...collectLiterals(ternaryBranches(expr) ?? expr)];
}

// A narrow, principled escape from the part-based guard search: an element
// whose CLASS (not part) selector explicitly sets `inline-size`/`width:
// 100%` is a deliberately full-width control (e.g. <lr-code-block>'s
// `button.line` -- an interactive source-code line, sized via its `.line`
// class rather than its `part="line-button"` shadow-part, which exists
// purely for external consumer styling). That is definitionally not the
// "compact icon toggle" shape this check exists to police, regardless of
// what its `part=` guard search finds (or fails to find).
function hasFullWidthClassOverride(styleSources, classNames) {
  for (const className of classNames) {
    for (const css of styleSources) {
      for (const block of parseRuleBlocks(css)) {
        const selectors = splitTopLevel(block.selector, /,/g);
        const matches = selectors.some((selector) => {
          const compound = lastCompound(selector);
          return !compound.includes('::') && new RegExp(`\\.${className}\\b`).test(compound);
        });
        if (matches && /(?:^|;)\s*(?:inline-size|width)\s*:\s*100%\s*(?:;|$)/.test(block.body)) return true;
      }
    }
  }
  return false;
}

// Matches an `inline-size`/`block-size`/`width`/`height` declaration as a
// property name specifically (CSS-string syntax `inline-size:`/`width:` or a
// `styleMap({...})` JS object's `inlineSize:`/`width:` key) -- the
// look-behind character class deliberately excludes a preceding `-`/word
// char so `min-width:`/`border-width:` (a different, unrelated property)
// never false-matches just because they end in the same word.
const INLINE_SIZE_STYLE_RE = /(?:^|[;{,\s'"])(?:inline-size|inlineSize|block-size|blockSize|width|height)\s*:/;

// A candidate whose SAME opening tag sets its own inline-size/block-size (or
// physical width/height) via a `style=` attribute is sized from runtime data
// (a heatmap cell's grid rect, a waterfall span's duration-proportional
// width, ...), not this component's stylesheet -- the same "data
// visualization mark" category the SVG-geometry exclusion above covers, just
// authored as an HTML element with an inline style instead of an SVG shape.
// The 40px floor doesn't apply to a heatmap cell that's deliberately smaller
// because the grid is dense; there's nothing this check can verify here
// regardless (the box size isn't in the stylesheet this check reads at
// all), so it's excluded rather than misreported as either compliant or a
// violation. A swatch/color custom-property assignment (e.g.
// <lr-swatch-picker>'s `style=${styleMap({'--lr-swatch-color': ...})}`)
// does NOT match, since that sets no sizing property at all.
function hasInlineSizeStyle(attrText) {
  const style = getAttr(attrText, 'style');
  if (!style) return false;
  return INLINE_SIZE_STYLE_RE.test(style.kind === 'static' ? style.value : style.expr);
}

function findCandidates(strippedSource, styleSources) {
  const candidates = [];
  for (const tag of openTags(strippedSource)) {
    if (SVG_GEOMETRY_TAGS.has(tag.tagName.toLowerCase())) continue;
    const isButton = tag.tagName.toLowerCase() === 'button';
    if (!isButton && !isRoleButton(tag.attrText) && !isTabindexZero(tag.attrText)) continue;
    const partNames = resolvePartNames(tag.attrText, strippedSource);
    if (partNames.length === 0) continue; // no part= on this same opening tag -- nothing to guard-check

    const close = findMatchingClose(strippedSource, tag.tagName, tag.contentStart);
    const content = close ? strippedSource.slice(tag.contentStart, close.start) : '';
    const textCheck = close ? contentLooksLikeText(content, strippedSource) : { excluded: false };
    if (textCheck.excluded) continue;
    if (hasFullWidthClassOverride(styleSources, resolveClassNames(tag.attrText))) continue;
    if (hasInlineSizeStyle(tag.attrText)) continue;

    candidates.push({ tagName: tag.tagName, tagStart: tag.tagStart, attrText: tag.attrText, partNames });
  }
  return candidates;
}

export function resolveStylesSources(classFilePath, classSource, readSource = (file) => fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined) {
  const dir = path.dirname(classFilePath);
  const program = parseProgram(classFilePath, classSource);
  const imports = new Map();
  const adopted = new Set();
  let hasExplicitStyles = false;
  const collectNames = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'Identifier') adopted.add(node.name);
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(collectNames);
      else if (value && typeof value === 'object') collectNames(value);
    }
  };
  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration' && /^\..*\.styles\.js$/.test(statement.source.value)) {
      for (const specifier of statement.specifiers) imports.set(specifier.local.name, {
        file: path.resolve(dir, statement.source.value).replace(/\.js$/, '.ts'),
        binding: specifier.type === 'ImportDefaultSpecifier' ? 'default' : specifier.imported?.name,
      });
    }
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type === 'ClassDeclaration') {
      for (const member of declaration.body.body) if (member.static && member.key?.name === 'styles') {
        hasExplicitStyles = true;
        collectNames(member.value);
      }
    }
  }
  const sources = [];
  const resolved = new Set();
  const resolveBinding = (imported) => {
    const key = `${imported.file}#${imported.binding}`;
    if (resolved.has(key)) return;
    resolved.add(key);
    const source = readSource(imported.file);
    if (source === undefined) throw new Error(`Cannot read adopted stylesheet ${imported.file}`);
    const statements = parseProgram(imported.file, source).body;
    const importText = statements.filter((item) => item.type === 'ImportDeclaration').map((item) => source.slice(item.start, item.end)).join('\n');
    let found = false;
    for (const statement of statements) {
      if (statement.type === 'ExportNamedDeclaration' && statement.source) {
        for (const specifier of statement.specifiers) if (specifier.exported.name === imported.binding) {
          resolveBinding({ file: path.resolve(path.dirname(imported.file), statement.source.value).replace(/\.js$/, '.ts'), binding: specifier.local.name });
          found = true;
        }
      }
      const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
      if (declaration?.type === 'VariableDeclaration') {
        for (const variable of declaration.declarations) if (variable.id.name === imported.binding) {
          sources.push(`${importText}\nconst ${source.slice(variable.start, variable.end)};`);
          found = true;
        }
      } else if (statement.type === 'ExportDefaultDeclaration' && imported.binding === 'default') {
        sources.push(`${importText}\nconst styles = ${source.slice(statement.declaration.start, statement.declaration.end)};`);
        found = true;
      }
    }
    if (!found) throw new Error(`Cannot resolve adopted stylesheet ${imported.binding} in ${imported.file}`);
  };
  for (const name of adopted) {
    const imported = imports.get(name);
    if (imported) resolveBinding(imported);
  }
  if (sources.length === 0 && !hasExplicitStyles) {
    const fallback = path.join(dir, path.basename(classFilePath).replace(/(?:\.class)?\.ts$/, '.styles.ts'));
    const source = readSource(fallback);
    if (source !== undefined) sources.push(source);
    else if (!classFilePath.endsWith('.class.ts') && fs.existsSync(dir)) {
      const siblingClasses = fs.readdirSync(dir)
        .filter((name) => name.endsWith('.class.ts'))
        .sort()
        .map((name) => path.join(dir, name));
      for (const sibling of siblingClasses) {
        const siblingSource = readSource(sibling);
        if (siblingSource !== undefined) {
          sources.push(...resolveStylesSources(sibling, siblingSource, readSource));
        }
      }
      if (sources.length === 0) {
        for (const name of fs.readdirSync(dir).filter((entry) => entry.endsWith('.styles.ts')).sort()) {
          const siblingStyle = readSource(path.join(dir, name));
          if (siblingStyle !== undefined) sources.push(siblingStyle);
        }
      }
    }
  }
  if (/\bcss`/.test(classSource)) sources.push(classSource);
  return sources;
}

function hasEscapeHatch(rawLines, tagLineNumber) {
  const from = Math.max(0, tagLineNumber - 6);
  for (let i = from; i < tagLineNumber; i++) {
    if (rawLines[i]?.includes(ESCAPE_HATCH)) return true;
  }
  return false;
}

/**
 * Runs the stylesheet-backed 40px icon-button heuristic against one class
 * source and its styles. Exported so the blocking companion can exercise the
 * same parser and diagnostics as the repository scan.
 */
export function checkStaticHitAreaFixture(
  rawSource,
  rawStyleSources,
  relPath = 'fixture.class.ts',
) {
  const strippedSource = stripComments(rawSource);
  const rawLines = rawSource.split('\n');
  const styleSources = rawStyleSources.map((source) => stripComments(expandHitTarget(source)));
  const candidates = findCandidates(strippedSource, styleSources);
  const errors = [];
  let exemptCount = 0;

  for (const candidate of candidates) {
    const tagLine = lineAt(strippedSource, candidate.tagStart);
    if (hasEscapeHatch(rawLines, tagLine)) {
      exemptCount++;
      continue;
    }

    // One group per possible `part=` value; each group is ONE element, so the floor only has to be
    // met by one of its tokens. `part="base base-error"` satisfying it through `[part~='base']` is
    // correct, not a miss -- state belongs in the part name precisely because `::part(x)[attr]`
    // never matches, and demanding a sized rule per state token would penalise that.
    for (const group of candidate.partNames) {
      const shown = group.join(' ');
      const guards = group.map((partName) => ({ partName, guard: guardResultForPart(styleSources, partName, candidate, shown) }));
      const satisfied = guards.find(({ guard }) => guard.found && guard.sawInline && guard.sawBlock);
      if (satisfied) {
        // The tokens share one element, so a rule on any of them can undercut the floor another set.
        const offenses = new Map(guards.flatMap(({ guard }) => guard.offending)
          .map((offense) => [`${offense.selector}\0${offense.property}\0${offense.raw}`, offense]));
        for (const offense of offenses.values()) {
          errors.push(
            `${relPath}:${tagLine}: <${candidate.tagName} part="${shown}"> -- selector "${offense.selector}" sets ` +
              `${offense.property}: ${offense.raw} (${offense.resolved.kind === 'unresolved' ? 'unresolved, cannot confirm it meets the floor' : `resolves to ${offense.resolved.px}px`}), below the ${FLOOR_PX}px floor (${ICON_BUTTON_TOKEN})`,
          );
        }
        continue;
      }
      const anyFound = guards.find(({ guard }) => guard.found);
      if (!anyFound) {
        errors.push(
          `${relPath}:${tagLine}: <${candidate.tagName} part="${shown}"> has no rule at all for any of its part ` +
            `tokens in its styles file -- no min-inline-size/min-block-size guard, floor is ${FLOOR_PX}px (${ICON_BUTTON_TOKEN})`,
        );
        continue;
      }
      const missing = [
        !guards.some(({ guard }) => guard.sawInline) && 'min-inline-size',
        !guards.some(({ guard }) => guard.sawBlock) && 'min-block-size',
      ]
        .filter(Boolean)
        .join(' and ');
      errors.push(
        `${relPath}:${tagLine}: <${candidate.tagName} part="${shown}"> is missing ${missing} across all of its ` +
          `part tokens -- floor is ${FLOOR_PX}px (${ICON_BUTTON_TOKEN})`,
      );
      for (const { partName, guard } of guards) {
        for (const offense of guard.offending) {
          errors.push(
            `${relPath}:${tagLine}: <${candidate.tagName} part="${shown}"> -- [part='${partName}'] selector ` +
              `"${offense.selector}" sets ${offense.property}: ${offense.raw} (${offense.resolved.kind === 'unresolved' ? 'unresolved, cannot confirm it meets the floor' : `resolves to ${offense.resolved.px}px`}), below the ${FLOOR_PX}px floor (${ICON_BUTTON_TOKEN})`,
          );
        }
      }
    }
  }

  return { errors, candidateCount: candidates.length, exemptCount };
}

// ---- main -------------------------------------------------------------

function main() {
  const [componentsRoot, internalRoot] = sourceRoots;
  const sourceFiles = [
    ...componentRuntimeModules(componentsRoot, { recursive: true }),
    ...componentRuntimeModules(internalRoot, { recursive: true }),
  ].sort();

  const errors = [];
  let candidateCount = 0;
  let exemptCount = 0;

  for (const sourceFile of sourceFiles) {
    const rawSource = fs.readFileSync(sourceFile, 'utf8');
    const relPath = path.relative(packageDir, sourceFile).replaceAll(path.sep, '/');
    const result = checkStaticHitAreaFixture(
      rawSource,
      resolveStylesSources(sourceFile, rawSource),
      relPath,
    );
    errors.push(...result.errors);
    candidateCount += result.candidateCount;
    exemptCount += result.exemptCount;
  }

  if (errors.length) {
    console.error(
      `Hit-area contract failed with ${errors.length} finding(s) (${candidateCount} candidate(s) checked, ${exemptCount} exempted):`,
    );
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
  } else {
    console.log(
      `Hit-area contract passed: ${candidateCount} icon-button candidate(s) checked across ${sourceFiles.length} component/internal source files (${exemptCount} exempted).`,
    );
  }
}

if (isMainModule(import.meta.url)) {
  main();
}
