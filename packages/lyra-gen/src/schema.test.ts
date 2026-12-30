import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_LIMITS, HARD_LIMITS, parseJson, resolveLimits, snapshotJson, validateSchema } from './schema.js';
import type { LyraGenLimits, LyraGenSchema } from './types.js';

test('owns and freezes admitted data without invoking getters or serialization hooks', () => {
  const input = { rows: [{ value: 3 }] };
  const result = snapshotJson(input);
  assert.equal(result.ok, true);
  input.rows[0]!.value = 7;
  if (result.ok) {
    assert.deepEqual(result.value, { rows: [{ value: 3 }] });
    assert.equal(Object.isFrozen(result.value), true);
  }
  let calls = 0;
  const accessor = Object.defineProperty({}, 'value', { enumerable: true, get() { calls++; return 1; } });
  assert.equal(snapshotJson(accessor).ok, false);
  assert.equal(snapshotJson({ toJSON() { calls++; return {}; } }).ok, false);
  assert.equal(calls, 0);
});

test('rejects dangerous keys, cycles, sparse arrays, symbols and non-JSON values', () => {
  const cycle: Record<string, unknown> = {};
  cycle['self'] = cycle;
  const symbol = { [Symbol('secret')]: 1 };
  for (const value of [cycle, symbol, new Date(), NaN, Infinity, undefined, 1n, new Array(2), { constructor: 1 }, JSON.parse('{"__proto__":1}')]) {
    assert.equal(snapshotJson(value).ok, false);
  }
  const hidden = Object.defineProperty({}, 'secret', { value: 1 });
  assert.equal(snapshotJson(hidden).ok, false);
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(snapshotJson(revoked.proxy).ok, false);
});

test('allows repeated plain references while rejecting circular ancestry', () => {
  const shared = { value: 1 };
  assert.equal(snapshotJson([shared, shared]).ok, true);
});

test('accounts exact serialized UTF-8 size including escaping and surrogate pairs', () => {
  for (const value of ['😀', '\ud800', '\n', 'é', { a: '😀' }, [true, false, null, -0, 1.2]]) {
    const bytes = new TextEncoder().encode(JSON.stringify(value)).byteLength;
    assert.equal(snapshotJson(value, { maxBytes: bytes }).ok, true);
    assert.equal(snapshotJson(value, { maxBytes: bytes - 1 }).ok, false);
  }
});

test('enforces every structural budget and immutable hard ceilings', () => {
  assert.equal(snapshotJson({ a: { b: 1 } }, { maxDepth: 1 }).ok, false);
  assert.equal(snapshotJson([1, 2], { maxNodes: 2 }).ok, false);
  assert.equal(snapshotJson('ab', { maxStringLength: 1 }).ok, false);
  assert.equal(snapshotJson([1, 2], { maxArrayLength: 1 }).ok, false);
  assert.equal(snapshotJson({ a: 1, b: 2 }, { maxObjectKeys: 1 }).ok, false);
  assert.equal(resolveLimits({ maxBytes: Number.MAX_SAFE_INTEGER }).maxBytes, HARD_LIMITS.maxBytes);
  assert.equal(resolveLimits({ maxBytes: Infinity }).maxBytes, DEFAULT_LIMITS.maxBytes);
  assert.equal(resolveLimits({ maxBytes: -1 }).maxBytes, DEFAULT_LIMITS.maxBytes);
  assert.equal(Object.isFrozen(resolveLimits()), true);
});

test('JSON parsing rejects duplicate decoded keys, malformed and excessively deep inputs', () => {
  for (const source of ['{"a":1,"a":2}', '{"a":1,"\\u0061":2}', '{"nested":{"a":1,"a":2}}', '{', '[1,]', '{"__proto__":{}}']) {
    assert.equal(parseJson(source).ok, false);
  }
  assert.equal(parseJson('{"a":{"x":1},"b":{"x":2},"string":"{ \\"x\\": ["}').ok, true);
  assert.equal(parseJson('[[[1]]]', { maxDepth: 1 }).ok, false);
  assert.equal(parseJson('"😀"', { maxBytes: 5 }).ok, false);
});

test('schemas enforce required fields, unknown-property rejection and escaped diagnostic paths', () => {
  const schema: LyraGenSchema = { type: 'object', properties: { 'a/b': { type: 'number', minimum: 0 }, optional: { type: 'boolean' } }, required: ['a/b'] };
  assert.equal(validateSchema({ 'a/b': 3 }, schema).ok, true);
  const result = validateSchema({ 'a/b': -1, extra: 1 }, schema);
  assert.equal(result.ok, false);
  assert.deepEqual(result.diagnostics.map(item => item.path), ['/a~1b', '/extra']);
  assert.equal(validateSchema({}, schema).ok, false);
  assert.equal(validateSchema({ 'a/b': '3' }, schema).ok, false);
});

test('schemas validate nested arrays, enum, unions, bounds, integers and null without coercion', () => {
  const schema: LyraGenSchema = { type: 'array', minItems: 1, maxItems: 3, items: { anyOf: [{ type: 'integer', minimum: 0, maximum: 5 }, { type: 'string', minLength: 1, maxLength: 4, enum: ['yes', 'no'] }, { type: 'null' }] } };
  assert.equal(validateSchema([2, 'yes', null], schema).ok, true);
  for (const value of [[], [1, 2, 3, 4], [1.5], ['YES'], [true], [6]]) assert.equal(validateSchema(value, schema).ok, false);
  const limited = validateSchema([false, false], schema, { maxDiagnostics: 1 });
  assert.equal(limited.ok, false);
  assert.equal(limited.diagnostics.length, 1);
});

test('unsupported or malformed schemas reject rather than weakening validation', () => {
  for (const schema of [{ type: 'unknown' }, { type: 'string', pattern: '(a+)+' }, { type: 'string', pattern: 7 }, { type: 'object', properties: {}, additionalProperties: true }, { anyOf: [] }, { type: 'number', minimum: 3, maximum: 2 }, { type: 'array' }, { type: 'object', properties: {}, required: ['missing'] }]) {
    const result = validateSchema(null, schema as unknown as LyraGenSchema);
    assert.equal(result.ok, false);
    assert.equal(result.diagnostics[0]?.code, 'schema.invalid');
  }
});

test('schema JSON value budgets preserve the exact admission failure at their boundary', () => {
  const schema: LyraGenSchema = { type: 'string', enum: ['first', 'second'] };
  const result = validateSchema('first', schema, { maxNodes: 4 });
  assert.equal(result.ok, false);
  assert.deepEqual(result.diagnostics, [{
    code: 'limit.nodes', path: '/enum/1', message: 'JSON exceeds the value count limit.', severity: 'error'
  }]);
  assert.equal('value' in result, false);
  assert.equal(validateSchema('first', schema, { maxNodes: 5 }).ok, true);
});

test('schema admission preserves every resource-limit diagnostic rather than schema.invalid', () => {
  const cases: readonly { input: unknown; schema: LyraGenSchema; limits: Partial<LyraGenLimits>; code: string }[] = [
    { input: null, schema: { type: 'null' }, limits: { maxBytes: 14 }, code: 'limit.bytes' },
    { input: [], schema: { type: 'array', items: { type: 'null' } }, limits: { maxDepth: 1 }, code: 'limit.depth' },
    { input: 'first', schema: { type: 'string', enum: ['first', 'second'] }, limits: { maxNodes: 4 }, code: 'limit.nodes' },
    { input: '', schema: { type: 'string' }, limits: { maxStringLength: 5 }, code: 'limit.string' },
    { input: null, schema: { type: 'null', enum: [null, false] }, limits: { maxArrayLength: 1 }, code: 'limit.array' },
    { input: null, schema: { type: 'null', description: 'value' }, limits: { maxObjectKeys: 1 }, code: 'limit.keys' }
  ];
  for (const entry of cases) {
    assert.equal(snapshotJson(entry.input, entry.limits).ok, true, `${entry.code}: input fits`);
    const expected = snapshotJson(entry.schema, entry.limits);
    assert.equal(expected.ok, false, entry.code);
    assert.equal(expected.diagnostics[0]?.code, entry.code);
    const result = validateSchema(entry.input, entry.schema, entry.limits);
    assert.equal(result.ok, false, entry.code);
    assert.equal('value' in result, false, entry.code);
    assert.deepEqual(result.diagnostics, expected.diagnostics, entry.code);
  }
});

test('unsafe schemas remain invalid without invoking accessors or serialization hooks', () => {
  let calls = 0;
  const accessor = Object.defineProperty({}, 'type', { enumerable: true, get() { calls++; return 'null'; } });
  const cycle: Record<string, unknown> = { type: 'null' };
  cycle['default'] = cycle;
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  for (const schema of [accessor, cycle, revoked.proxy, new Date(), { type: 'null', constructor: 1 }, { type: 'null', toJSON() { calls++; return {}; } }]) {
    const result = validateSchema(null, schema as LyraGenSchema);
    assert.equal(result.ok, false);
    assert.equal('value' in result, false);
    assert.deepEqual(result.diagnostics, [{ code: 'schema.invalid', path: '', message: 'Schema must be bounded plain JSON.', severity: 'error' }]);
  }
  assert.equal(calls, 0);
});

test('input admission and value mismatch diagnostics retain their own classifications', () => {
  const schema: LyraGenSchema = { type: 'string' };
  const input = [1, 2];
  const limits = { maxNodes: 2 };
  assert.deepEqual(validateSchema(input, schema, limits), snapshotJson(input, limits));
  assert.equal(validateSchema(undefined, schema).diagnostics[0]?.code, 'json.type');
  assert.equal(validateSchema(1, schema).diagnostics[0]?.code, 'schema.type');
  assert.equal(validateSchema('other', { type: 'string', enum: ['allowed'] }).diagnostics[0]?.code, 'schema.enum');
});

test('later valid union branches discard failed-branch diagnostics', () => {
  const schema: LyraGenSchema = { anyOf: [{ type: 'string' }, { type: 'null' }] };
  const result = validateSchema(null, schema, { maxNodes: 10 });
  assert.equal(result.ok, true);
  assert.equal(result.diagnostics.length, 0);
  assert.equal(validateSchema('😀', { type: 'string', minLength: 1, maxLength: 1 }).ok, true);
});

test('union validation stops before a later valid branch when its work ceiling is exhausted', () => {
  const rejecting: LyraGenSchema = { type: 'array', items: { type: 'number', maximum: 0 } };
  const schema: LyraGenSchema = {
    anyOf: [...Array.from({ length: 15 }, () => rejecting), { type: 'array', items: { type: 'number' } }]
  };
  const result = validateSchema(Array.from({ length: 20 }, () => 1), schema, { maxNodes: 100 });
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics[0]?.code, 'limit.validation');
});

test('validates bounded open maps like arrays and refuses unbounded or malformed map schemas', () => {
  const map: LyraGenSchema = { type: 'object', properties: { total: { type: 'number' } }, additionalProperties: { type: 'integer', minimum: 0 }, maxProperties: 3, propertyNames: { maxLength: 8 } };
  const admitted = validateSchema({ total: 1.5, north: 2, south: 0 }, map);
  assert.equal(admitted.ok, true);
  assert.deepEqual(admitted.value, { total: 1.5, north: 2, south: 0 });
  const codes = (input: unknown, schema: LyraGenSchema = map) => validateSchema(input, schema).diagnostics.map(item => item.code);
  assert.deepEqual(codes({ north: -1 }), ['schema.range']);
  assert.deepEqual(codes({ total: 'x' }), ['schema.type']);
  assert.deepEqual(codes({ a: 1, b: 2, c: 3, d: 4 }), ['schema.length']);
  assert.deepEqual(codes({ 'much-too-long': 1 }), ['schema.property-name']);
  assert.deepEqual(codes({ '\u{1F600}\u{1F600}\u{1F600}\u{1F600}\u{1F600}\u{1F600}\u{1F600}\u{1F600}': 1 }), []);
  assert.equal(validateSchema(JSON.parse('{"__proto__":1}'), map).ok, false);
  assert.deepEqual(codes({ a: 1 }, { ...map, minProperties: 2 } as LyraGenSchema), ['schema.length']);
  const malformed: unknown[] = [
    { type: 'object', properties: {}, additionalProperties: { type: 'number' }, propertyNames: { maxLength: 8 } },
    { type: 'object', properties: {}, additionalProperties: { type: 'number' }, maxProperties: 4 },
    { type: 'object', properties: {}, additionalProperties: { type: 'number' }, maxProperties: 4, propertyNames: { maxLength: 8, pattern: '^a' } },
    { type: 'object', properties: {}, additionalProperties: { type: 'number' }, maxProperties: 4, propertyNames: { type: 'number', maxLength: 8 } },
    { type: 'object', properties: {}, additionalProperties: { type: 'number' }, maxProperties: 1.5, propertyNames: { maxLength: 8 } },
    { type: 'object', properties: {}, additionalProperties: { type: 'number' }, minProperties: 5, maxProperties: 4, propertyNames: { maxLength: 8 } },
    { type: 'object', properties: {}, additionalProperties: { type: 'nope' }, maxProperties: 4, propertyNames: { maxLength: 8 } },
    { type: 'object', properties: {}, additionalProperties: true, maxProperties: 4, propertyNames: { maxLength: 8 } },
    { type: 'object', properties: {}, additionalProperties: false, maxProperties: 4 },
  ];
  for (const schema of malformed) assert.deepEqual(codes({}, schema as LyraGenSchema), ['schema.invalid']);
});

test('a schema with a malformed or unbounded member is refused and nothing is checked against it', () => {
  const map = { type: 'object', properties: {}, additionalProperties: { type: 'null' }, propertyNames: { maxLength: 4 }, maxProperties: 2 };
  const text = { type: 'string' };
  const cases: unknown[] = [
    null, [], { type: 'date' }, { type: 'string', description: 7 }, { type: 'string', enum: [] }, { type: 'string', enum: 'a' }, { type: 'string', enum: [{}] }, { type: 'string', maximum: 1 },
    { type: 'string', minLength: 3, maxLength: 2 }, { type: 'string', minLength: -1 }, { type: 'string', maxLength: 1.5 }, { type: 'string', pattern: '(' }, { type: 'number', minimum: 2, maximum: 1 }, { type: 'number', maximum: '1' },
    { anyOf: [] }, { anyOf: [text], type: 'string' }, { anyOf: [{ type: 'date' }] }, { type: 'array' }, { type: 'array', items: { type: 'date' } }, { type: 'array', items: text, minItems: 2, maxItems: 1 },
    { type: 'object' }, { type: 'object', properties: [] }, { type: 'object', properties: { a: 7 } }, { type: 'object', properties: { a: text }, required: ['b'] }, { type: 'object', properties: { a: text }, required: ['a', 'a'] },
    { ...map, additionalProperties: true }, { ...map, propertyNames: [] }, { ...map, propertyNames: { pattern: 'a' } }, { ...map, propertyNames: { type: 'number', maxLength: 4 } }, { ...map, maxProperties: '2' }, { ...map, minProperties: 3 }, { ...map, minProperties: -1 },
    { ...map, propertyNames: {} }, { ...map, propertyNames: { maxLength: 4, minLength: 5 } }, { ...map, propertyNames: { maxLength: 4, minLength: '1' } },
  ];
  for (const schema of cases) assert.equal(validateSchema({}, schema as LyraGenSchema).diagnostics[0]?.code, 'schema.invalid', JSON.stringify(schema));
  assert.equal(validateSchema({ a: null }, map as LyraGenSchema).ok, true);
});

test('validation work is bounded and an array with another prototype is refused', () => {
  const choices = { type: 'array', items: { anyOf: Array.from({ length: 16 }, () => ({ type: 'string' })) } } as unknown as LyraGenSchema;
  assert.equal(validateSchema(Array.from({ length: 40 }, () => 1), choices, { maxNodes: 100 }).diagnostics.some(({ code }) => code === 'limit.validation'), true);
  assert.equal(snapshotJson(Object.setPrototypeOf([1], null)).diagnostics[0]?.code, 'json.prototype');
  assert.equal(validateSchema('\u{1f600}', { type: 'string', maxLength: 1 }).ok, true);
});

test('map name bounds apply to declared and additional keys before checking their values', () => {
  const map: LyraGenSchema = {
    type: 'object', properties: { x: { type: 'string' }, 'a/b~': { type: 'string' }, 'a😀': { type: 'string' } },
    additionalProperties: { type: 'number' }, maxProperties: 4, propertyNames: { minLength: 2, maxLength: 2 },
  };
  assert.equal(validateSchema({ 'a😀': 'ok', ab: 3 }, map).ok, true);
  const result = validateSchema({ x: 'ok', 'a/b~': 'ok', abc: 1, 'a😀': 1 }, map);
  assert.deepEqual(result.diagnostics.map(({ code, path }) => [code, path]), [
    ['schema.property-name', '/x'], ['schema.property-name', '/a~1b~0'],
    ['schema.property-name', '/abc'], ['schema.type', '/a😀'],
  ]);
});
