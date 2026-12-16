import assert from 'node:assert/strict';
import test from 'node:test';
import { AvailabilityMemo } from './availability-memo.js';

test('answers are computed once per snapshot and recomputed after it changes', () => {
  const memo = new AvailabilityMemo<{ enabled: boolean; reason?: string }>();
  const first = {}, second = {};
  let calls = 0;
  const query = (owner: object) => memo.get(owner, 'bold', () => ({ enabled: ++calls > 0 }));
  assert.equal(query(first), query(first));
  assert.equal(calls, 1);
  query(second);
  assert.equal(calls, 2);
});

test('transient busy and composing answers are not remembered', () => {
  const memo = new AvailabilityMemo<{ enabled: boolean; reason?: string }>();
  const owner = {};
  let calls = 0;
  for (const reason of ['busy', 'composing']) {
    memo.get(owner, reason, () => { calls++; return { enabled: false, reason }; });
    memo.get(owner, reason, () => { calls++; return { enabled: false, reason }; });
  }
  assert.equal(calls, 4);
});

test('memoized answers evict the oldest entry once full', () => {
  const memo = new AvailabilityMemo<{ enabled: boolean; reason?: string }>();
  const owner = {};
  let calls = 0;
  for (let index = 0; index < 257; index++) {
    memo.get(owner, `k-${index}`, () => ({ enabled: ++calls > 0 }));
  }
  assert.equal(calls, 257);
  memo.get(owner, 'k-256', () => ({ enabled: ++calls > 0 }));
  assert.equal(calls, 257, 'newest entry stays cached');
  memo.get(owner, 'k-0', () => ({ enabled: ++calls > 0 }));
  assert.equal(calls, 258, 'oldest entry was evicted and recomputed');
});

test('a reentrant compute for a newer snapshot is not overwritten by the older answer', () => {
  const memo = new AvailabilityMemo<{ enabled: boolean; reason?: string }>();
  const older = {}, newer = {};
  const stale = { enabled: false }, fresh = { enabled: true };
  memo.get(older, 'bold', () => { memo.get(newer, 'bold', () => fresh); return stale; });
  assert.equal(memo.get(newer, 'bold', () => ({ enabled: false, reason: 'recomputed' })), fresh);
});
