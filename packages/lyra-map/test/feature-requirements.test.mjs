import assert from 'node:assert/strict';
import test from 'node:test';
import { snapshotFeatureRequirements } from '../scripts/feature-requirements.mjs';

test('feature metadata rejects malformed records and containers while preserving explicit undefined fields', () => {
  for (const sources of [[{ type: 'geojson' }], 'invalid', 7]) {
    assert.throws(() => snapshotFeatureRequirements({ sources }), TypeError);
  }
  for (const layers of [{ 0: { id: 'dots', type: 'circle' }, length: 1 }, {}, false]) {
    assert.throws(() => snapshotFeatureRequirements({ layers }), TypeError);
  }
  for (const metadata of [null, true, 7, 'geojson', []]) {
    assert.throws(() => snapshotFeatureRequirements({ sources: { points: metadata } }), {
      name: 'TypeError',
      message: 'Invalid map feature requirements.',
    });
    assert.throws(() => snapshotFeatureRequirements({ layers: [metadata] }), TypeError);
    if (metadata !== null) assert.throws(() => snapshotFeatureRequirements({ projection: metadata }), TypeError);
  }
  for (const requirements of [
    { sources: { points: { type: 7 } } },
    { sources: { points: { type: ['geojson'] } } },
    { layers: [{ id: 7 }] },
    { layers: [{ ref: 7 }] },
    { layers: [{ type: 7 }] },
    { layers: [{ type: ['circle'] }] },
    { projection: { type: 7 } },
  ]) assert.throws(() => snapshotFeatureRequirements(requirements), TypeError);

  assert.deepEqual(snapshotFeatureRequirements({
    sources: { points: { type: undefined } },
    layers: [{ id: undefined, ref: undefined, type: undefined }],
    projection: { type: undefined },
  }), {
    version: 8,
    sources: { points: { type: undefined } },
    layers: [{ id: undefined, ref: undefined, type: undefined }],
    projection: { type: undefined },
  });
});

test('only own enumerable top-level fields and string source names participate in feature metadata', () => {
  let reads = 0;
  const discarded = () => { reads++; throw new Error('discarded metadata was read'); };
  const inherited = {};
  for (const name of ['sources', 'layers', 'projection', 'terrain']) {
    Object.defineProperty(inherited, name, { enumerable: true, get: discarded });
  }
  assert.deepEqual(snapshotFeatureRequirements(Object.create(inherited)), { version: 8, sources: {}, layers: [] });

  const sources = { points: { type: 'geojson' } };
  Object.defineProperty(sources, 'hidden', { get: discarded });
  Object.defineProperty(sources, Symbol('ignored source'), { enumerable: true, get: discarded });
  const requirements = { sources };
  Object.defineProperty(requirements, 'layers', { get: discarded });
  assert.deepEqual(snapshotFeatureRequirements(requirements), {
    version: 8, sources: { points: { type: 'geojson' } }, layers: [],
  });
  assert.equal(reads, 0);
});

test('sparse layer metadata compacts present entries without allocating holes or reading past length', () => {
  let reads = 0;
  const layers = new Array(3);
  layers[1] = { id: 'dots', type: 'circle', paint: { 'circle-radius': 4 } };
  Object.setPrototypeOf(layers, Object.create(Array.prototype, {
    3: { get() { reads++; throw new Error('out-of-bounds layer was read'); } },
  }));
  const projected = snapshotFeatureRequirements({ layers });
  assert.deepEqual(projected, { version: 8, sources: {}, layers: [{ id: 'dots', type: 'circle' }] });
  assert.equal(reads, 0);
});

test('projection expression and transition arrays are copied as bounded primitive trees', () => {
  const type = ['interpolate', ['linear'], ['zoom'], 10, 'vertical-perspective', 12, 'mercator'];
  const projected = snapshotFeatureRequirements({ projection: { type } });
  assert.deepEqual(projected.projection, { type });
  assert.notEqual(projected.projection.type, type); assert.notEqual(projected.projection.type[1], type[1]);
  const transition = snapshotFeatureRequirements({ projection: { type: ['vertical-perspective', 'mercator', 0.5] } });
  assert.deepEqual(transition.projection.type, ['vertical-perspective', 'mercator', 0.5]);
  let deep = 'mercator';
  for (let index = 0; index < 40; index++) deep = [deep];
  for (const bad of [[{}], deep, new Array(3), Array.from({ length: 5000 }, () => 1)]) {
    assert.throws(() => snapshotFeatureRequirements({ projection: { type: bad } }), TypeError);
  }
});

test('feature metadata snapshots allow replacing and deleting copied sources', () => {
  const sources = { points: { type: 'geojson' }, roads: { type: 'vector' } };
  const snapshot = snapshotFeatureRequirements({ sources });
  snapshot.sources.points = { type: 'canvas' };
  delete snapshot.sources.roads;
  assert.deepEqual(snapshot.sources, { points: { type: 'canvas' } });
  assert.deepEqual(sources, { points: { type: 'geojson' }, roads: { type: 'vector' } });
});

test('projection expressions accept the maximum node count and nesting depth', () => {
  const wide = Array.from({ length: 4095 }, () => null);
  let deep = true;
  for (let index = 0; index < 32; index++) deep = [deep];

  for (const type of [wide, deep]) {
    assert.deepEqual(snapshotFeatureRequirements({ projection: { type } }).projection, { type });
  }
});

test('projection expressions reject array-like records and missing own enumerable entries', () => {
  const inherited = new Array(1);
  Object.setPrototypeOf(inherited, Object.assign(Object.create(Array.prototype), { 0: 'mercator' }));
  const hidden = Object.defineProperty(['mercator'], '0', { enumerable: false });
  for (const type of [[{ 0: 'mercator', length: 1 }], inherited, hidden]) {
    assert.throws(() => snapshotFeatureRequirements({ projection: { type } }), {
      name: 'TypeError',
      message: 'Invalid map feature requirements.',
    });
  }
});

test('projection expressions reject arrays reporting a negative length', () => {
  const type = new Proxy([], {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === 'length') descriptor.value = -1;
      return descriptor;
    },
  });
  assert.throws(() => snapshotFeatureRequirements({ projection: { type } }), RangeError);
});

test('sparse layers compact present entries, enforce count caps and reject invalid layer lengths without coercing', () => {
  let holeLookups = 0;
  const sparse = new Array(10);
  sparse[5] = { id: 'dots', type: 'circle' };
  const tracked = new Proxy(sparse, {
    getOwnPropertyDescriptor(target, key) {
      if (key === '0') holeLookups++;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const projected = snapshotFeatureRequirements({ layers: tracked });
  assert.deepEqual(projected.layers, [{ id: 'dots', type: 'circle' }]);
  assert.equal(holeLookups, 0, 'sparse holes must not be probed one by one');

  // 50,000,000-length sparse array must compact to 1 entry without allocating a 50M-slot array.
  const sparseFiftyMillion = new Array(50_000_000);
  sparseFiftyMillion[49_999_999] = { id: 'fill', type: 'fill' };
  const compactFiftyMillion = snapshotFeatureRequirements({ layers: sparseFiftyMillion });
  assert.deepEqual(compactFiftyMillion.layers, [{ id: 'fill', type: 'fill' }]);

  const huge = new Array(2 ** 32 - 1);
  huge[1_000_000] = { id: 'dots', type: 'circle' };
  const hugeProjected = snapshotFeatureRequirements({ layers: huge });
  assert.deepEqual(hugeProjected.layers, [{ id: 'dots', type: 'circle' }]);

  const emptyHuge = snapshotFeatureRequirements({ layers: new Array(2 ** 32 - 1) });
  assert.deepEqual(emptyHuge.layers, []);

  // Source and layer counts are capped at 10,000.
  const tooManySources = Object.fromEntries(Array.from({ length: 10_001 }, (_, i) => [`s${i}`, { type: 'geojson' }]));
  assert.throws(() => snapshotFeatureRequirements({ sources: tooManySources }), TypeError);
  const tooManyLayers = Array.from({ length: 10_001 }, (_, i) => ({ id: `l${i}`, type: 'fill' }));
  assert.throws(() => snapshotFeatureRequirements({ layers: tooManyLayers }), TypeError);

  let cyclicLayers;
  cyclicLayers = new Proxy([], { getPrototypeOf() { return cyclicLayers; } });
  assert.throws(() => snapshotFeatureRequirements({ layers: cyclicLayers }), TypeError);

  let coercions = 0;
  for (const badLength of [-1, 2 ** 32, { valueOf() { coercions++; return 0; } }]) {
    const hostile = new Proxy([], {
      getOwnPropertyDescriptor(target, key) {
        const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
        return key === 'length' ? { ...descriptor, value: badLength } : descriptor;
      },
      ownKeys() { assert.fail('invalid layers length must reject before key enumeration'); },
    });
    assert.throws(() => snapshotFeatureRequirements({ layers: hostile }), TypeError);
  }
  assert.equal(coercions, 0);
});

test('projection expressions reject oversized or non-numeric lengths before allocating', () => {
  let coercions = 0;
  let indexReads = 0;
  for (const badLength of [100_000_000, Infinity, { valueOf() { coercions++; return 0; } }]) {
    const hostile = new Proxy([], {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') indexReads++;
        const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
        return key === 'length' ? { ...descriptor, value: badLength } : descriptor;
      },
    });
    assert.throws(() => snapshotFeatureRequirements({ projection: { type: hostile } }), TypeError);
  }
  assert.equal(coercions, 0);
  assert.equal(indexReads, 0);
});
