import assert from 'node:assert/strict';
import test from 'node:test';
import { createSceneResourceLedger } from '../src/scene/resource-ledger.mjs';

const bytes = (key, byteLength, pool = 'cpu-buffer') => ({ kind: 'bytes', key, pool, byteLength });
const texture = (key, change = {}) => ({ kind: 'texture', key, pool: 'gpu-texture', width: 2, height: 2,
  layers: 1, faces: 1, bytesPerPixel: 4, mipLevels: 1, ...change });
const invalid = { name: 'TypeError', message: 'Invalid scene allocation.' };
function measure(resources, options) {
  const ledger = createSceneResourceLedger(options);
  const lease = ledger.reserve(resources);
  const usage = ledger.usage;
  lease.release();
  return usage;
}

test('allocation plans require a declaration list of plain records', () => {
  for (const resources of [undefined, null, 'cpu', { length: 1, 0: bytes('a', 1) }]) {
    assert.throws(() => measure(resources, { bytes: 10 }), invalid);
  }
  for (const entry of [null, 'bytes', 7]) assert.throws(() => measure([entry], { bytes: 10 }), invalid);
  class Declaration { constructor() { Object.assign(this, bytes('a', 1)); } }
  assert.throws(() => measure([new Declaration()], { bytes: 10 }), invalid);
  const bare = Object.assign(Object.create(null), bytes('bare', 4));
  assert.equal(measure([bare], { bytes: 10 }).knownBytes, 4);
  for (const options of [null, 10, Object.assign(Object.create({ inherited: 1 }), { bytes: 10 })]) {
    assert.throws(() => createSceneResourceLedger(options), invalid);
  }
});

test('declaration lists are bounded to 100000 entries', () => {
  const list = Array.from({ length: 100000 }, () => bytes('shared', 0));
  assert.equal(measure(list, { bytes: 0 }).knownBytes, 0);
  list.push(bytes('shared', 0));
  assert.throws(() => measure(list, { bytes: 0 }), invalid);
});

test('allocation keys are bounded non-blank strings', () => {
  for (const key of ['', '   ', 'k'.repeat(1025), 7]) assert.throws(() => measure([bytes(key, 1)], { bytes: 10 }), invalid);
  assert.equal(measure([bytes('k'.repeat(1024), 1)], { bytes: 10 }).knownBytes, 1);
});

test('byte declarations use buffer pools and texture declarations the texture pool', () => {
  assert.throws(() => measure([bytes('a', 1, 'gpu-texture')], { bytes: 10 }), invalid);
  assert.throws(() => measure([bytes('a', 1, 'disk')], { bytes: 10 }), invalid);
  for (const pool of ['cpu-buffer', 'worker-buffer', 'gpu-buffer']) {
    assert.equal(measure([texture('t'), bytes('b', 1, pool)], { bytes: 100 }).pools[pool], 1);
    assert.throws(() => measure([texture('t', { pool })], { bytes: 100 }), invalid);
  }
});

test('a ledger reservation is validated before any live reference changes', () => {
  const ledger = createSceneResourceLedger({ bytes: 100 });
  const held = ledger.reserve([bytes('held', 10)]);
  for (const resources of ['held', [null], [bytes('held', 10, 'gpu-texture')]]) assert.throws(() => ledger.reserve(resources), invalid);
  assert.equal(ledger.usage.knownBytes, 10);
  held.release();
  assert.equal(ledger.usage.knownBytes, 0);
});
