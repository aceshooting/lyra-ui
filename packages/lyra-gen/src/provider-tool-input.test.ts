import assert from 'node:assert/strict';
import test from 'node:test';
import { parseToolInput } from './provider-tools.js';

const board = { version: '1', root: { id: 'root', type: 'stack' } };

test('a JSON string where an object is expected is parsed with a warning', () => {
  const result = parseToolInput(`  ${JSON.stringify(board)}\n`);
  assert.deepEqual(result.ok && result.value, board);
  assert.deepEqual(result.diagnostics.map(d => [d.code, d.severity]), [['tool-input.stringified', 'warning']]);
});

test('stray trailing brackets are dropped up to a bound, nothing else is repaired', () => {
  const trimmed = parseToolInput(`${JSON.stringify(board)}}`);
  assert.deepEqual(trimmed.ok && trimmed.value, board);
  assert.equal(trimmed.diagnostics[0]!.code, 'tool-input.trimmed');
  assert.equal(parseToolInput(`${JSON.stringify(board)}}}}}}`).ok, false);
  assert.equal(parseToolInput(`${JSON.stringify(board).slice(0, -2)}`).ok, false);
  assert.equal(parseToolInput('{"a":1} trailing').ok, false);
});

test('only objects are accepted from a string and other input passes through untouched', () => {
  for (const text of ['[1]', '7', '"x"', 'null', 'not json', '']) {
    const result = parseToolInput(text);
    assert.equal(result.ok, false, text);
    assert.equal(result.diagnostics[0]!.code, 'tool-input.invalid', text);
  }
  assert.deepEqual(parseToolInput(board), { ok: true, value: board, diagnostics: [] });
  assert.deepEqual(parseToolInput(undefined), { ok: true, value: undefined, diagnostics: [] });
});

test('the size bound applies before parsing and a named member is unwrapped in place', () => {
  const long = parseToolInput(JSON.stringify(board), { maxLength: 10 });
  assert.equal(long.ok, false);
  assert.equal(long.diagnostics[0]!.code, 'tool-input.too-large');
  const wrapped = parseToolInput({ board: JSON.stringify(board), note: 'x' }, { member: 'board' });
  assert.deepEqual(wrapped.ok && wrapped.value, { board, note: 'x' });
  assert.equal(wrapped.diagnostics[0]!.path, '/board');
  assert.deepEqual(parseToolInput({ board }, { member: 'board' }), { ok: true, value: { board }, diagnostics: [] });
  const proto = parseToolInput({ board: '{"__proto__":{"x":1}}' }, { member: 'board' });
  assert.equal(proto.ok, false);
  assert.equal(proto.diagnostics[0]!.code, 'tool-input.invalid');
  assert.equal(proto.diagnostics[0]!.path, '/board');
  const duplicate = parseToolInput('{"a":1,"a":2}');
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.diagnostics[0]!.code, 'tool-input.invalid');
  const duplicateTrailing = parseToolInput('{"a":1,"a":2}}');
  assert.equal(duplicateTrailing.ok, false);
  assert.equal(duplicateTrailing.diagnostics[0]!.code, 'tool-input.invalid');
  const tooDeep = parseToolInput(`${'{"a":'.repeat(40)}1${'}'.repeat(40)}`);
  assert.equal(tooDeep.ok, false);
  assert.equal(tooDeep.diagnostics[0]!.code, 'tool-input.too-large');
});
