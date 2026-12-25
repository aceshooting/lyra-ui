import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addUsage } from './types.js';

test('addUsage sums counters and keeps optional counters only when reported', () => {
  assert.deepEqual(addUsage({ input: 1, output: 2 }, { input: 3, cacheRead: 4 }), { input: 4, output: 2, cacheRead: 4 });
  assert.deepEqual(addUsage({ input: 1, output: 2, cacheWrite: 5 }, { output: 1, cacheWrite: 2 }), { input: 1, output: 3, cacheWrite: 7 });
});

test('addUsage sums server tool counts per key', () => {
  assert.deepEqual(
    addUsage({ input: 0, output: 0, serverTools: { web_search: 2 } }, { serverTools: { web_search: 1, web_fetch: 3 } }),
    { input: 0, output: 0, serverTools: { web_search: 3, web_fetch: 3 } },
  );
});

test('addUsage keeps server tool counts the other side does not report', () => {
  assert.deepEqual(addUsage({ input: 0, output: 0, serverTools: { web_search: 2 } }, { input: 1 }), { input: 1, output: 0, serverTools: { web_search: 2 } });
});

test('addUsage keeps estimated sticky once any side is estimated', () => {
  assert.equal(addUsage({ input: 1, output: 1, estimated: true }, { input: 1 }).estimated, true);
  assert.equal(addUsage({ input: 1, output: 1 }, { input: 1, estimated: true }).estimated, true);
  assert.equal(addUsage({ input: 1, output: 1, estimated: true }, { estimated: false }).estimated, true);
  assert.equal('estimated' in addUsage({ input: 1, output: 1 }, { input: 1 }), false);
});

test('addUsage does not mutate its inputs', () => {
  const a = { input: 1, output: 1, serverTools: { web_search: 1 } };
  const b = { serverTools: { web_search: 2 } };
  addUsage(a, b);
  assert.deepEqual(a, { input: 1, output: 1, serverTools: { web_search: 1 } });
  assert.deepEqual(b, { serverTools: { web_search: 2 } });
});

test('addUsage handles prototype property names in serverTools without coercion or prototype mutation', () => {
  const parsed = JSON.parse('{"toString":2,"constructor":3,"__proto__":4}') as Record<string, number>;
  const summed = addUsage({ input: 0, output: 0 }, { serverTools: parsed });
  assert.equal(summed.serverTools?.['toString'], 2);
  assert.equal(summed.serverTools?.['constructor'], 3);
  assert.equal(Object.getOwnPropertyDescriptor(summed.serverTools, '__proto__')?.value, 4);
  assert.equal(Object.getPrototypeOf(summed.serverTools), Object.prototype);
});

test('addUsage reads a cache counter only one side reports', () => {
  assert.deepEqual(addUsage({ input: 0, output: 0, cacheWrite: 1 }, { cacheWrite1h: 2 }), { input: 0, output: 0, cacheWrite: 1, cacheWrite1h: 2 });
  assert.deepEqual(addUsage({ input: 0, output: 0, cacheWrite1h: 3 }, { cacheWrite: 4 }), { input: 0, output: 0, cacheWrite: 4, cacheWrite1h: 3 });
});
