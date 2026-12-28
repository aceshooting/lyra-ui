import assert from 'node:assert/strict';
import test from 'node:test';
import * as fc from 'fast-check';
import { checkAwaitedProperties, floatingProperties } from './check-awaited-properties.mjs';

const IMPORT = "import * as fc from 'fast-check';\n";
const lines = (source, head = IMPORT) => floatingProperties('sample.property.test.ts', head + source).map(({ line }) => line - 1);

test('fast-check reports a failing synchronous property through a promise, not a throw', async () => {
  await assert.rejects(fc.assert(fc.property(fc.nat(), () => false)), /Property failed/);
});

test('refuses a run that is neither awaited nor returned', () => {
  assert.deepEqual(lines("it('a', () => {\n  fc.assert(fc.property(fc.nat(), () => true));\n});"), [2]);
  assert.deepEqual(lines("it('a', async () => {\n  void fc.assert(p);\n  const run = fc.check(p);\n  fc.sample(a)[0];\n  if (await ready) fc.statistics(a, f);\n});"), [2, 3, 4, 5]);
});

test('accepts awaited, returned and combined runs', () => {
  assert.deepEqual(lines("it('a', async () => {\n  await fc.assert(p);\n  const [one] = await fc.sample(a);\n});"), []);
  assert.deepEqual(lines("it('a', () => fc.assert(p));\ntest.only('b', function () { return fc.assert(p).then(done); });"), []);
  assert.deepEqual(lines("it('a', async () => {\n  await Promise.all([fc.assert(p), ...sizes.map((size) => fc.assert(q(size)))]);\n  await assert.rejects(fc.assert(p), /failed/);\n});"), []);
  assert.deepEqual(lines("it('a', async () => {\n  for (const size of sizes) await fc.assert(q(size));\n});"), []);
});

test('follows aliased, named, destructured and required fast-check bindings', () => {
  const body = "test('a', () => { run(p); });";
  assert.deepEqual(lines(body, "import { assert as run } from 'fast-check';\n"), [1]);
  assert.deepEqual(lines("test('a', () => { check.assert(p); });", "import check from 'fast-check';\n"), [1]);
  assert.deepEqual(lines(`const { assert: run } = fc;\n${body}`), [2]);
  assert.deepEqual(lines("test('a', () => { fc.assert(p); });", "const fc = createRequire(url)('fast-check');\n"), [1]);
  assert.deepEqual(lines("test('a', () => { assert(value); });", "import assert from 'node:assert/strict'; import * as fc from 'fast-check';\n"), []);
});

test('makes the callers of a helper wait as well', () => {
  assert.deepEqual(lines("const holds = (p) => fc.assert(p);\nit('a', () => { holds(p); });\nit('b', () => holds(p));"), [2]);
  assert.deepEqual(lines("async function holds(p) { await fc.assert(p); }\nasync function both(p) { await holds(p); }\nit('a', async () => {\n  both(p);\n  await both(p);\n});"), [4]);
});

test('refuses callbacks whose promise the caller drops', () => {
  assert.deepEqual(lines("it('a', async () => {\n  sizes.forEach(async (size) => { await fc.assert(q(size)); });\n});"), [2]);
  assert.deepEqual(lines("describe('a', async () => {\n  await fc.assert(p);\n});"), [1]);
  assert.deepEqual(lines("it('a', async () => {\n  withLocale(async () => { await fc.assert(p); });\n  await withLocale(async () => { await fc.assert(p); });\n});"), [2]);
});

test('refuses to await or return an array of promises that nothing joins', () => {
  assert.deepEqual(lines("it('a', async () => {\n  await [fc.assert(p)];\n});\nit('b', () => {\n  return [fc.assert(p)];\n});"), [2, 5]);
  assert.deepEqual(lines("it('a', async () => {\n  await values.map((value) => fc.assert(q(value)));\n  await Promise.all(values.map((value) => fc.assert(q(value))));\n});"), [2]);
});

test('refuses an array of promises that a call only wraps', () => {
  assert.deepEqual(lines("it('a', async () => {\n  await Promise.resolve([fc.assert(p)]);\n  await Promise.resolve(values.map((value) => fc.assert(q(value))));\n  await Promise.allSettled([fc.assert(p)]);\n});"), [2, 3]);
});

test('follows a stored runner and a helper passed by name', () => {
  assert.deepEqual(lines("const check = fc.assert;\nit('a', async () => {\n  check(p);\n  await check(p);\n});"), [3]);
  const helper = 'function holds(p) { return fc.assert(p); }\n';
  assert.deepEqual(lines(`${helper}it('a', async () => {\n  values.forEach(holds);\n  await values.map(holds);\n  await Promise.all(values.map(holds));\n});\nit('b', holds);`), [3, 4]);
});

test('accepts a stored promise only when the same block awaits it', () => {
  assert.deepEqual(lines("it('a', async () => {\n  const run = fc.assert(p);\n  release();\n  await run;\n});"), []);
  assert.deepEqual(lines("it('a', async () => {\n  const run = fc.assert(p);\n  if (ready) await run;\n});"), [2]);
});

test('every property of the repository is awaited', () => {
  const { files, failures } = checkAwaitedProperties();
  assert.ok(files > 200);
  assert.deepEqual(failures, []);
});
