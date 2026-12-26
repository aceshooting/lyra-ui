import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  childNodes,
  descendants,
  lineAtOffset,
  parseModule,
  parseProgram,
  statementsUnconditionallyReach,
  visitAst,
} from './ast.mjs';
import { compareCodeUnits } from './compare-code-units.mjs';
import { walk } from './fs-walk.mjs';
import { isSuppressed, stripJsComments } from './source-text.mjs';
import { inkBox } from './svg-ink-box.mjs';

test('shared AST visitor reaches nested TypeScript expressions and reports parse errors', () => {
  const program = parseProgram('sample.ts', "const value = input as string;\n");
  const seen = [];
  visitAst(program, (node) => seen.push(node.type));
  assert.ok(seen.includes('TSAsExpression'));
  assert.ok(seen.includes('Identifier'));
  assert.throws(() => parseProgram('broken.ts', 'const = ;'), /broken\.ts could not be parsed/);
});

test('shared AST helpers provide line offsets, subtree pruning, child traversal, and unconditional reachability', () => {
  assert.equal(lineAtOffset('a\nb\nc', 0), 1);
  assert.equal(lineAtOffset('a\nb\nc', 2), 2);
  assert.equal(lineAtOffset('a\nb\nc', 4), 3);

  const parsed = parseModule('prune.ts', 'function a() { const inside = 1; }\nconst outside = 2;\n');
  const seenIds = [];
  visitAst(parsed.program, (node) => {
    if (node.type === 'FunctionDeclaration') return false;
    if (node.type === 'Identifier') seenIds.push(node.name);
  });
  assert.deepEqual(seenIds, ['outside']);
  assert.ok(childNodes(parsed.program).length === 2);
  assert.ok(descendants(parsed.program).some((node) => node.type === 'FunctionDeclaration'));

  const isTarget = (node) => node.type === 'CallExpression' && node.callee?.name === 'hit';
  const bodyOf = (code) => parseProgram('reach.ts', `function f() { ${code} }`).body[0].body.body;
  assert.equal(statementsUnconditionallyReach(bodyOf('hit();'), isTarget), true);
  assert.equal(statementsUnconditionallyReach(bodyOf('try { other(); } finally { hit(); }'), isTarget), true);
  assert.equal(statementsUnconditionallyReach(bodyOf('if (ok) { hit(); }'), isTarget), false);
  assert.equal(statementsUnconditionallyReach(bodyOf('return; hit();'), isTarget), false);
  assert.equal(statementsUnconditionallyReach(bodyOf('const cb = () => hit();'), isTarget), false);
});

test('shared comment masking preserves offsets, templates, and suppression boundaries', () => {
  const source = "const literal = '// text'; // policy-allow(sample): reason\n" +
    "const template = `inside ${value /* hidden */}`;\n";
  const stripped = stripJsComments(source);
  assert.equal(stripped.length, source.length);
  assert.equal(stripped.split('\n').length, source.split('\n').length);
  assert.match(stripped, /'\/\/ text'/);
  assert.doesNotMatch(stripped, /hidden|policy-allow/);
  const rawLines = ['// policy-allow(sample): documented exception', '// explanation', 'const value = 1;'];
  const strippedLines = rawLines.map((line) => stripJsComments(line));
  assert.equal(isSuppressed(rawLines, strippedLines, 3, 'sample'), true);
  assert.equal(isSuppressed(rawLines, strippedLines, 3, 'other'), false);
  assert.equal(isSuppressed(['// policy-allow(sample): old', 'const break = 1;', 'const value = 1;'],
    ['', 'const break = 1;', 'const value = 1;'], 3, 'sample'), false);
});

test('shared file walk returns nested files without changing caller filter policy', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-script-walk-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'nested'));
  writeFileSync(join(root, 'root.ts'), '');
  writeFileSync(join(root, 'nested', 'item.mjs'), '');
  assert.deepEqual(walk(root).sort(), [join(root, 'root.ts'), join(root, 'nested', 'item.mjs')].sort());
});

test('comment masking closes /*/ correctly and leaves regular expressions alone', () => {
  assert.equal(stripJsComments('/*/ comment */ const x = 1;').trim(), 'const x = 1;');
  for (const code of [
    'const url = /https?:\\/\\//; const after = 1;',
    "const quote = /'/; const after = 1;",
    'const set = /[/*"]/gu.test(value);',
    'return /`/;',
    'const ratio = total / count / 2;',
    'const next = i++ / 2; const s = "/";',
    'const half = size! / 2; const other = list[0] / 2;',
  ]) assert.equal(stripJsComments(code), code);
  assert.equal(stripJsComments('const open = /\\/\\*/; // real comment').trimEnd(), 'const open = /\\/\\*/;');
  assert.equal(stripJsComments("const ratio = a / b; // it's").trimEnd(), 'const ratio = a / b;');
});

test('SVG ink boxes survive degenerate arcs, compact flags, smooth quadratics and loose markup', () => {
  const box = (d) => {
    const { minX, minY, maxX, maxY } = inkBox(`<path d="${d}"/>`);
    return [minX, minY, maxX, maxY].map((value) => Math.round(value * 100) / 100);
  };
  assert.deepEqual(box('M1 1a5 5 0 0 1 0 0L4 6'), [1, 1, 4, 6]);
  assert.deepEqual(box('M0 0a5 5 0 0110 0'), box('M0 0a5 5 0 0 1 10 0'));
  assert.deepEqual(box('M0 0a5 5 0 1010 0 5 5 0 01-10 0'), box('M0 0 a5 5 0 1 0 10 0 a5 5 0 0 1 -10 0'));
  assert.deepEqual(box('M0 0Q5 10 10 0T20 0'), [0, -5, 20, 5]);
  assert.deepEqual(box('M0 0q5 10 10 0t10 0'), [0, -5, 20, 5]);
  // Without a preceding quadratic the control point is the current point, so T is a straight line.
  assert.deepEqual(box('M0 0T10 4'), [0, 0, 10, 4]);
  assert.deepEqual(inkBox("<PATH d='M1 2L3 4'/>"), { minX: 1, minY: 2, maxX: 3, maxY: 4, cx: 2, cy: 3 });
});

test('generated output is ordered by code unit, never by the locale of the machine', () => {
  assert.deepEqual(['b', 'a', 'B', 'a-b', 'a_b', 'a'].sort(compareCodeUnits), ['B', 'a', 'a', 'a-b', 'a_b', 'b']);
  const scripts = new URL('../', import.meta.url);
  const generators = readdirSync(scripts).filter((name) => /^generate-.*\.mjs$/.test(name) && !name.endsWith('.test.mjs'));
  assert.ok(generators.length > 20);
  assert.deepEqual(generators.filter((name) => readFileSync(new URL(name, scripts), 'utf8').includes('.localeCompare(')), []);
});
