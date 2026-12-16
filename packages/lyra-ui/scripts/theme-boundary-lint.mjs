// RFC 0001/0002 invariant over the generated theme.css: a custom property declared ONLY on the
// document root may not reference, directly or through other root-only declarations, a name that
// some boundary or scope rule re-declares. var() is substituted where a property is declared, so
// such a value is frozen at :root and inherited into every boundary below it, where it disagrees
// with the name the boundary re-resolved (the default-look follower leak that shipped in 27).
// RFC 0001's single allowance is the mode-independent shadow colour inside shadow slots.
import { readDeclarations, splitTopLevel } from './css-declarations.mjs';

const ALLOWED = new Set(['--lr-theme-shadow-color']);
const references = (value) => [...value.matchAll(/var\(\s*(--[_a-zA-Z0-9-]+)/g)].map((match) => match[1]);

// Only the root prefix and successive restrictions may occur outside parentheses. Scan once
// rather than backtracking across nested functions; quoted and escaped parentheses are literal.
function isRootOnlySelector(selector) {
  let index = selector.startsWith(':where(:root)') ? 13 : selector.startsWith(':root') ? 5 : 0;
  if (!index) return false;
  while (index < selector.length) {
    if (selector.startsWith(':where(', index)) index += 7;
    else if (selector.startsWith(':not(', index)) index += 5;
    else return false;
    let depth = 1;
    let quote = '';
    while (index < selector.length && depth > 0) {
      const character = selector[index++];
      if (character === '\\') index += 1;
      else if (quote) {
        if (character === quote) quote = '';
      } else if (character === '"' || character === "'") quote = character;
      else if (character === '(') depth += 1;
      else if (character === ')') depth -= 1;
    }
    if (depth !== 0) return false;
  }
  return true;
}

/** Violations as `selector: --name -> --referenced` strings. */
export function rootResolvedReferenceViolations(css) {
  const rootOnly = new Map();
  const reDeclared = new Map();
  for (const declaration of readDeclarations(css)) {
    if (!declaration.property.startsWith('--') || !declaration.selector) continue;
    const selectors = splitTopLevel(declaration.selector, ',').map((selector) => selector.trim().replace(/\s+/g, ' '));
    if (selectors.every(isRootOnlySelector)) {
      if (!rootOnly.has(declaration.property)) rootOnly.set(declaration.property, { selector: declaration.selector.trim(), refs: new Set() });
      for (const name of references(declaration.value)) rootOnly.get(declaration.property).refs.add(name);
    } else {
      const boundaries = reDeclared.get(declaration.property) ?? new Set();
      for (const selector of selectors) boundaries.add(selector);
      reDeclared.set(declaration.property, boundaries);
    }
  }
  const violations = [];
  for (const [name, { selector, refs }] of rootOnly) {
    // A boundary that re-declares this name too substitutes its value again there.
    const own = reDeclared.get(name) ?? new Set();
    const seen = new Set();
    const stack = [...refs];
    while (stack.length) {
      const ref = stack.pop();
      if (seen.has(ref) || ALLOWED.has(ref)) continue;
      seen.add(ref);
      if ([...(reDeclared.get(ref) ?? [])].some((boundary) => !own.has(boundary))) violations.push(`${selector}: ${name} -> ${ref}`);
      else if (rootOnly.has(ref)) stack.push(...rootOnly.get(ref).refs);
    }
  }
  return violations;
}

/**
 * Custom properties theme.css declares on the document root (every element inherits them) and at a
 * bare `data-lr-theme-scope` marker (what one neutral scope re-evaluates), outside media and
 * feature conditions. These drive per-engine style cost; the budgets live in
 * document-token-layer.test.mjs.
 */
export function customPropertyCardinality(css) {
  const root = new Set();
  const marker = new Set();
  for (const declaration of readDeclarations(css)) {
    if (!declaration.property.startsWith('--') || !declaration.selector) continue;
    if (declaration.atRules.some((prelude) => /^@(?:media|supports)/.test(prelude))) continue;
    const selectors = splitTopLevel(declaration.selector, ',').map((selector) => selector.trim());
    if (selectors.some((selector) => /^(?::root|:where\(:root\))/.test(selector))) root.add(declaration.property);
    if (selectors.includes('[data-lr-theme-scope]')) marker.add(declaration.property);
  }
  return { root: root.size, marker: marker.size };
}
