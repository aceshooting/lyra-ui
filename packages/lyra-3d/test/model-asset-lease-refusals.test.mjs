import assert from 'node:assert/strict';
import test from 'node:test';
import { snapshotModelLease } from '../dist/model/model-asset.js';

test('a refused storage lease is released once, and a failing release never hides the refusal', () => {
  let released = 0;
  const release = () => { released++; throw new Error('release failed'); };
  const unreadable = { release, get key() { throw new Error('key unavailable'); } };
  assert.throws(() => snapshotModelLease(unreadable), /key unavailable/);
  assert.equal(released, 1);
  for (const key of ['', 7, undefined]) {
    released = 0;
    assert.throws(() => snapshotModelLease({ key, release }), { code: 'invalid' });
    assert.equal(released, 1);
  }
  for (const value of [null, 'lease', {}, { key: 'a' }]) assert.throws(() => snapshotModelLease(value), { code: 'invalid' });
});

test('an accepted storage lease releases through its original owner', () => {
  const lease = { key: 'owned', released: false, release() { this.released = true; } };
  const snapshot = snapshotModelLease(lease);
  lease.key = 'changed';
  assert.equal(snapshot.key, 'owned');
  snapshot.release();
  assert.equal(lease.released, true);
});
