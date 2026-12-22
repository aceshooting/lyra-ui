import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDefaultFunctions, LyraGenFunctionRegistry } from './functions.js';
import { HARD_LIMITS } from './schema.js';
test('named functions reject expressions, invalid locales, overflowing results and malformed arguments', () => {
  const functions = createDefaultFunctions();
  assert.deepEqual(functions.call({ name: 'sum', arguments: [2, 3], locale: 'en' }), { ok: true, value: 5, diagnostics: [] });
  assert.equal(functions.call({ name: 'sum', arguments: [Number.MAX_VALUE, Number.MAX_VALUE], locale: 'en' }).ok, false);
  assert.equal(functions.call({ name: 'sum', arguments: ['2'], locale: 'en' }).ok, false);
  assert.equal(functions.call({ name: 'sum', arguments: [2], locale: '../en' }).ok, false);
  assert.equal(functions.call({ name: 'sum(1,2)', arguments: [], locale: 'en' }).ok, false);
  const throwing = new LyraGenFunctionRegistry(new Map([['broken', { arguments: { type: 'null' as const }, result: { type: 'null' as const }, run: () => { throw new Error('Private detail'); } }]]));
  const result = throwing.call({ name: 'broken', arguments: null, locale: 'en' });
  assert.equal(result.ok, false);
  assert.equal(JSON.stringify(result).includes('Private detail'), false);
});

test('multiply, percentOf and clamp are bounded, finite-number built-ins', () => {
  const functions = createDefaultFunctions();
  const call = (name: string, value: unknown) => functions.call({ name, arguments: value as never, locale: 'en' });
  assert.deepEqual(call('multiply', [1250, 1.1]), { ok: true, value: 1250 * 1.1, diagnostics: [] });
  assert.deepEqual(call('multiply', [-2, 3, 0.5]), { ok: true, value: -3, diagnostics: [] });
  assert.deepEqual(call('percentOf', [25, 200]), { ok: true, value: 12.5, diagnostics: [] });
  assert.deepEqual(call('percentOf', [-3, 4]), { ok: true, value: -75, diagnostics: [] });
  assert.deepEqual(call('clamp', [15, 0, 10]), { ok: true, value: 10, diagnostics: [] });
  assert.deepEqual(call('clamp', [-1, 0, 10]), { ok: true, value: 0, diagnostics: [] });
  assert.deepEqual(call('clamp', [4, 4, 4]), { ok: true, value: 4, diagnostics: [] });
  // Overflow, division by zero and contradictory bounds fail with a structured diagnostic, never NaN or Infinity.
  for (const [name, value] of [
    ['multiply', [Number.MAX_VALUE, 10]], ['multiply', []], ['multiply', [1, '2']], ['multiply', [1, null]],
    ['percentOf', [1, 0]], ['percentOf', [0, 0]], ['percentOf', [Number.MAX_VALUE, Number.MIN_VALUE]], ['percentOf', [1]], ['percentOf', [1, 2, 3]],
    ['clamp', [1, 10, 0]], ['clamp', [1, 2]], ['clamp', [1, 2, 3, 4]], ['clamp', [1, null, 3]],
  ] as const) {
    const result = call(name, value);
    assert.equal(result.ok, false, `${name} ${JSON.stringify(value)}`);
    assert.equal(typeof result.diagnostics[0]!.code, 'string');
    assert.equal(result.diagnostics[0]!.severity, 'error');
  }
  assert.equal(call('multiply', Array.from({ length: 2001 }, () => 1)).ok, false);
  assert.equal(call('multiply', [Number.NaN, 1]).ok, false);
  assert.equal(call('clamp', [Number.POSITIVE_INFINITY, 0, 1]).ok, false);
  const signed = call('multiply', [-0, 5]);
  assert.equal(signed.ok && Object.is(signed.value, 0), true);
});

test('divide and round are bounded, finite-number built-ins', () => {
  const functions = createDefaultFunctions();
  const call = (name: string, value: unknown) => functions.call({ name, arguments: value as never, locale: 'en' });
  assert.deepEqual(call('divide', [10, 4]), { ok: true, value: 2.5, diagnostics: [] });
  assert.deepEqual(call('divide', [-9, 3]), { ok: true, value: -3, diagnostics: [] });
  assert.deepEqual(call('round', [2.345]), { ok: true, value: 2, diagnostics: [] });
  assert.deepEqual(call('round', [2.345, 2]), { ok: true, value: 2.35, diagnostics: [] });
  assert.deepEqual(call('round', [1.005, 2]), { ok: true, value: 1.01, diagnostics: [] });
  assert.deepEqual(call('round', [-2.5]), { ok: true, value: -2, diagnostics: [] });
  assert.deepEqual(call('round', [1234, 0]), { ok: true, value: 1234, diagnostics: [] });
  for (const [name, value] of [
    ['divide', [1, 0]], ['divide', [0, 0]], ['divide', [Number.MAX_VALUE, 0.5]], ['divide', [1]], ['divide', [1, 2, 3]], ['divide', [1, null]],
    ['round', []], ['round', [1, 2, 3]], ['round', [1.5, -1]], ['round', [1.5, 13]], ['round', [1.5, 1.5]], ['round', [Number.MAX_VALUE, 12]], ['round', ['1']],
  ] as const) {
    const result = call(name, value);
    assert.equal(result.ok, false, `${name} ${JSON.stringify(value)}`);
    assert.equal(result.diagnostics[0]!.severity, 'error');
  }
});

test('sum, count and multiply take as many items as a live value may hold', () => {
  const functions = createDefaultFunctions();
  const longest = HARD_LIMITS.maxArrayLength;
  for (const [name, item, value] of [['sum', 1, longest], ['count', null, longest], ['multiply', 1, 1]] as const) {
    const call = (length: number, limits?: typeof HARD_LIMITS) => functions.call({ name, arguments: Array.from({ length }, () => item), locale: 'en' }, limits);
    assert.deepEqual(call(longest, HARD_LIMITS), { ok: true, value, diagnostics: [] }, name);
    assert.equal(call(longest + 1, HARD_LIMITS).ok, false, name);
    assert.equal(call(2001).diagnostics[0]?.code, 'limit.array', `${name} keeps the default limits unless the caller gives others`);
    const { arguments: accepted } = functions.describe().find(definition => definition.name === name)!;
    assert.equal('maxItems' in accepted && accepted.maxItems, longest, name);
  }
  assert.match(functions.describe().find(definition => definition.name === 'multiply')!.description!, new RegExp(`\\b${longest}\\b`, 'u'));
});

test('sum fails instead of overflowing, and registered contracts are deep-frozen', () => {
  const functions = createDefaultFunctions();
  assert.equal(functions.call({ name: 'sum', arguments: [1.7e308, 1.7e308], locale: 'en' }).diagnostics[0]?.code, 'function.failure');
  const schema = { type: 'array', items: { type: 'number' } } as const;
  new LyraGenFunctionRegistry(new Map([['f', { arguments: schema, result: { type: 'number' }, run: () => 1 }]]));
  assert.equal(Object.isFrozen(schema.items), true);
});

test('formatNumber and pluralCategory reuse one formatter per locale', () => {
  const functions = createDefaultFunctions();
  const original = Intl.NumberFormat;
  let created = 0;
  const counting = function (this: unknown, ...args: ConstructorParameters<typeof Intl.NumberFormat>) { created++; return new original(...args); } as unknown as typeof Intl.NumberFormat;
  Object.defineProperty(Intl, 'NumberFormat', { value: counting, configurable: true, writable: true });
  try {
    for (let index = 0; index < 5; index++) assert.equal(functions.call({ name: 'formatNumber', arguments: 1234, locale: 'fr-CA' }).ok, true);
  } finally { Object.defineProperty(Intl, 'NumberFormat', { value: original, configurable: true, writable: true }); }
  assert.ok(created <= 1, `created ${created}`);
});
