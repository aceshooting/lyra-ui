import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readDeclarations, splitTopLevel, stripCssComments } from './css-declarations.mjs';
import { rootResolvedReferenceViolations } from './theme-boundary-lint.mjs';

test('reads declarations with their rule selector and enclosing at-rules', () => {
  const declarations = readDeclarations(`
    @layer a, b;
    :host { --a: 1; color: red !important }
    @media (forced-colors: active) { :host { --b: Canvas } }
    @layer lr-theme { :root, .x { --c: var(--d, 2px); } }
  `);
  assert.deepEqual(declarations.map(({ property, value, important, selector, atRules }) => [property, value, important, selector, atRules]), [
    ['--a', '1', false, ':host', []],
    ['color', 'red', true, ':host', []],
    ['--b', 'Canvas', false, ':host', ['@media (forced-colors: active)']],
    ['--c', 'var(--d, 2px)', false, ':root, .x', ['@layer lr-theme']],
  ]);
});

test('ignores comment prose and keeps strings, empty values and nested parentheses intact', () => {
  const declarations = readDeclarations(`
    /* :host { --lr-space-m: 1px } is prose, not a declaration */
    :host { --e: ; content: '/* not a comment */ ; {'; --f: calc((1px + 2px) * 3) }
  `);
  assert.deepEqual(declarations.map(({ property, value }) => [property, value]), [
    ['--e', ''],
    ['content', "'/* not a comment */ ; {'"],
    ['--f', 'calc((1px + 2px) * 3)'],
  ]);
});

test('splits selector lists only at the top level', () => {
  assert.deepEqual(splitTopLevel(":root, :where(.a, .b) .c, [x='1,2']", ',').map((part) => part.trim()), [
    ':root',
    ':where(.a, .b) .c',
    "[x='1,2']",
  ]);
});

test('reads declarations directly inside nested and descriptor at-rules, and skips at-statements', () => {
  const declarations = readDeclarations(`
    @import url("a.css") layer(x:y);
    :host { --a: 1; @media (width > 1px) { --b: 2; color: red } @apply --x:y; }
    @property --c { syntax: '<length>'; inherits: true; initial-value: 0px }
    @layer base { @layer inner:bad; .x { --d: 3 } }
  `);
  assert.deepEqual(declarations.map(({ property, value, selector, atRules }) => [property, value, selector, atRules]), [
    ['--a', '1', ':host', []],
    ['--b', '2', ':host', ['@media (width > 1px)']],
    ['color', 'red', ':host', ['@media (width > 1px)']],
    ['syntax', "'<length>'", '', ['@property --c']],
    ['inherits', 'true', '', ['@property --c']],
    ['initial-value', '0px', '', ['@property --c']],
    ['--d', '3', '.x', ['@layer base']],
  ]);
});

test('reports a root-only value that reads a re-declared name, not one the boundary re-declares too', () => {
  const css = (boundary) => `
    :root { --tone: red; --fill: var(--tone); }
    [data-lr-mode='dark'] { ${boundary} }
  `;
  assert.deepEqual(rootResolvedReferenceViolations(css('--tone: blue;')), [':root: --fill -> --tone']);
  assert.deepEqual(rootResolvedReferenceViolations(css('--tone: blue; --fill: var(--tone);')), []);
  // Re-declared by another boundary only, it is still frozen below this one.
  assert.deepEqual(
    rootResolvedReferenceViolations(`${css('--tone: blue;')} .other { --fill: var(--tone); }`),
    [':root: --fill -> --tone'],
  );
});

test('blanking comments keeps every offset and line break', () => {
  const css = '/* one\n two */ a {\r\n  /* x\r\n y */ --b: "/* text */"; }\n/* open\n';
  const stripped = stripCssComments(css);
  assert.equal(stripped.length, css.length);
  assert.equal(stripped, '      \n        a {\r\n      \r\n      --b: "/* text */"; }\n       \n');
});
