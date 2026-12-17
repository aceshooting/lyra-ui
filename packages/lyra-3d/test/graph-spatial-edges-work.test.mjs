import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { BufferGeometry, DataTexture, InstancedBufferGeometry, Material, Mesh, PerspectiveCamera, ShaderMaterial, Texture } from 'three';
import { createGraphSpatialEdges, createGraphSpatialEdgesWork, disposeGraphSpatialEdgeResources } from '../dist/graph/spatial-edges.js';
import { createGraphDataPreparationWork } from '../dist/graph/data-preparation.js';
import { DEFAULT_ORBIT_CAMERA } from '../dist/core/orbit.js';
import { resolveLyra3dStyle } from '../dist/core/style.js';

// Recorded expectations; data only, kept out of the test source.
const { ORACLES } = JSON.parse(
  readFileSync(new URL('./fixtures/graph-spatial-edges-work.json', import.meta.url), 'utf8'),
);

function input(world = false) {
  return {
    nodeCount: 3, source: new Uint32Array([0, 1, 2, 0]), target: new Uint32Array([1, 1, 2, 2]),
    positions: new Float32Array([-0, 2, -3, 80, -5, 6, 7, 8, -9]), directed: new Uint8Array([0, 1, 1, 1]),
    ...(world ? { sizes: new Float32Array([12, 10, 16]) } : {}),
    spatialAppearance: {
      sizeUnits: world ? 'world' : 'css', dimmedOpacity: 0.4,
      dangling: new Uint8Array([0, 0, 1, 0]), edgeCurvatures: new Float32Array([0, 0.9, 0.7, 0.3]),
      edgeWidths: new Float32Array([2, 0, 3, 1.5]),
      edgeColors: new Float32Array([0.2, 0.4, 0.6, 0.8, 0.8, 0.4, 0.2, 0.5, 0.1, 0.3, 0.5, 0, 0.3, 0.7, 0.9, 1]),
      edgeDashes: [[], [3, 1, 0], [99], [4, 4]],
    },
  };
}
const empty = () => ({ nodeCount: 0, source: new Uint32Array(), target: new Uint32Array(), spatialAppearance: {} });
const state = (extra = {}) => ({ selected: new Set(), dimmed: new Set(), hover: -1, focus: -1, ...extra });
function owned(raw) {
  const work = createGraphDataPreparationWork(raw);
  for (let calls = 0; calls < 10000; calls++) { const step = work.step(4096); if (step.done) return step.value.data; }
  assert.fail('data preparation did not finish');
}
function presentation(forcedColors = false) {
  return {
    width: 640, height: 480, orbit: DEFAULT_ORBIT_CAMERA,
    style: resolveLyra3dStyle({ foreground: '#8080ff', accent: 'rgba(255, 128, 0, 0.5)', muted: 'rgba(32, 64, 96, 0.75)',
      fontSize: 20, pointSize: 8, lineWidth: 2, forcedColors }),
    state: state({ selected: new Set([3]), dimmed: new Set([3, 5]), hover: 6, focus: 4 }),
  };
}
function facts(data) {
  let count = 0;
  for (let edge = 0; edge < data.source.length; edge++) {
    const expanded = !data.spatialAppearance.dangling?.[edge] && (data.source[edge] === data.target[edge] || data.spatialAppearance.edgeCurvatures?.[edge]);
    count += (expanded ? 16 : 1) + (data.directed?.[edge] ? 1 : 0);
  }
  return { spatialEdgePrimitiveCount: count };
}
function workFor(data, view = presentation(), guard) { return createGraphSpatialEdgesWork(data, facts(data), view, guard); }
function point(data) { return row => ({ x: data.positions[row * 3], y: data.positions[row * 3 + 1], z: data.positions[row * 3 + 2] }); }
function finish(work, budget = 7) {
  const totals = { operations: 0, allocatedBytes: 0, visitedEdges: 0, initializedPrimitives: 0, copiedDashValues: 0 };
  for (let calls = 0; calls < 1000000; calls++) {
    const step = work.step(budget);
    for (const key of Object.keys(totals)) { assert.ok(Number.isSafeInteger(step[key]) && step[key] >= 0, key); totals[key] += step[key]; }
    assert.ok(step.operations <= budget);
    if (step.done) { assert.ok(step.value); return { value: step.value, ...totals }; }
    assert.ok(step.operations > 0); assert.equal(step.value, undefined);
  }
  assert.fail('spatial edge preparation did not finish');
}
function bytes(view) { return Buffer.from(view.buffer, view.byteOffset, view.byteLength).toString('hex'); }
function uniform(value) {
  if (value?.isDataTexture) return { texture: 'dashAtlas' };
  return value && typeof value.toArray === 'function' ? value.toArray() : value;
}
function material(value) {
  return {
    transparent: value.transparent, depthWrite: value.depthWrite, toneMapped: value.toneMapped, side: value.side,
    forceSinglePass: value.forceSinglePass, blending: value.blending, version: value.version,
    uniforms: Object.fromEntries(Object.entries(value.uniforms).map(([key, entry]) => [key, uniform(entry.value)])),
  };
}
function snapshot(batch) {
  const geometry = batch.mesh.geometry, texture = batch.mesh.material.uniforms.dashAtlas.value;
  return {
    attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([name, attribute]) => [name, {
      arrayType: attribute.array.constructor.name, itemSize: attribute.itemSize, count: attribute.count, version: attribute.version,
      normalized: attribute.normalized, bytes: bytes(attribute.array), updateRanges: attribute.updateRanges.map(range => ({ ...range })),
    }])),
    index: { arrayType: geometry.index.array.constructor.name, itemSize: geometry.index.itemSize, bytes: bytes(geometry.index.array) },
    fixedGeometryBytes: ['position', 'normal', 'uv'].reduce((sum, name) => sum + geometry.attributes[name].array.byteLength, geometry.index.array.byteLength),
    anchors: { arrayType: batch.anchors.constructor.name, bytes: bytes(batch.anchors) },
    atlas: { arrayType: texture.image.data.constructor.name, bytes: bytes(texture.image.data), width: texture.image.width, height: texture.image.height,
      version: texture.version, minFilter: texture.minFilter, magFilter: texture.magFilter, generateMipmaps: texture.generateMipmaps, format: texture.format, type: texture.type },
    instanceCount: geometry.instanceCount, sameGeometry: batch.pick.geometry === geometry,
    frustumCulled: [batch.mesh.frustumCulled, batch.pick.frustumCulled], material: material(batch.mesh.material), pickMaterial: material(batch.pick.material),
    translucent: batch.translucent, revision: batch.revision, firstChanges: batch.takeChanges(), secondChanges: batch.takeChanges(),
  };
}
function disposals(action, failure) {
  const originalGeometry = BufferGeometry.prototype.dispose, originalMaterial = Material.prototype.dispose, originalTexture = Texture.prototype.dispose;
  const calls = [];
  const record = (value, kind, original) => {
    calls.push({ kind, id: value.id }); original.call(value);
    const error = failure?.(kind, value.id); if (error) throw error;
  };
  BufferGeometry.prototype.dispose = function () { record(this, this.type, originalGeometry); };
  Material.prototype.dispose = function () { record(this, this.type, originalMaterial); };
  Texture.prototype.dispose = function () { record(this, this.isDataTexture ? 'DataTexture' : 'Texture', originalTexture); };
  try { action(calls); }
  finally { BufferGeometry.prototype.dispose = originalGeometry; Material.prototype.dispose = originalMaterial; Texture.prototype.dispose = originalTexture; }
}
function withProperty(prototype, key, descriptor, action) {
  const previous = Object.getOwnPropertyDescriptor(prototype, key);
  Object.defineProperty(prototype, key, { configurable: true, ...descriptor });
  try { action(); }
  finally { if (previous) Object.defineProperty(prototype, key, previous); else delete prototype[key]; }
}
function withMethod(prototype, key, replace, action) {
  const original = prototype[key];
  return withProperty(prototype, key, { writable: true, value: replace(original) }, action);
}
const aborted = error => error?.name === 'AbortError';

for (const [name, createInput, forcedColors] of [
  ['mixedCss', () => input(), false], ['mixedWorld', () => input(true), false], ['forcedWorld', () => input(true), true], ['empty', empty, false],
]) {
  test(`legacy edge factory preserves both frozen ${name} initialization states`, () => {
    for (const updated of [false, true]) {
      const data = owned(createInput()), view = presentation(forcedColors), batch = createGraphSpatialEdges(data);
      try {
        if (updated) batch.update(view, point(data), view.state);
        assert.deepEqual(snapshot(batch), ORACLES[name][updated ? 'after' : 'before']);
      } finally { batch.dispose(); }
    }
  });
  test(`detached edge work prepares frozen ${name} bytes and caches at every budget`, () => {
    for (const budget of [1, 7, 4096]) {
      const data = owned(createInput()), before = structuredClone(data), view = presentation(forcedColors), work = workFor(data, view);
      const result = finish(work, budget), { batch, resources } = result.value, isEmpty = name === 'empty';
      try {
        assert.equal(result.operations, isEmpty ? 27 : 79); assert.equal(result.visitedEdges, isEmpty ? 0 : 8);
        assert.equal(result.initializedPrimitives, isEmpty ? 0 : 37); assert.equal(result.copiedDashValues, isEmpty ? 0 : 5);
        assert.equal(result.allocatedBytes, isEmpty ? 8336 : 12076);
        assert.deepEqual(snapshot(batch), ORACLES[name].after); assert.deepEqual(data, before);
        assert.equal(batch.mesh.parent, null); assert.equal(batch.pick.parent, null);
        assert.equal(resources.mesh, batch.mesh); assert.equal(resources.pick, batch.pick); assert.equal(resources.geometry, batch.mesh.geometry);
        assert.equal(resources.material, batch.mesh.material); assert.equal(resources.pickMaterial, batch.pick.material);
        assert.equal(resources.texture, batch.mesh.material.uniforms.dashAtlas.value); assert.equal(resources.disposed, false);
        work.dispose(); assert.equal(resources.disposed, false); assert.equal(batch.revision, 1);
        assert.throws(() => work.step(1), { name: 'InvalidStateError' });
      } finally { batch.dispose(); }
    }
  });
}

test('owned and borrowed edge backing inventories include the atlas and exclude semantic state', () => {
  const data = owned(input(true)), result = finish(workFor(data), 1), { batch, resources, ownedBuffers, borrowedBuffers } = result.value;
  try {
    const appearance = data.spatialAppearance;
    const expected = [data.source, data.target, data.positions, data.sizes, data.directed,
      appearance.edgeWidths, appearance.edgeColors, appearance.edgeCurvatures, appearance.dangling].map(array => array.buffer);
    assert.equal(borrowedBuffers.length, 9); assert.equal(new Set(borrowedBuffers).size, 9);
    for (const buffer of expected) assert.ok(borrowedBuffers.includes(buffer));
    assert.equal(ownedBuffers.length, 18); assert.equal(new Set(ownedBuffers).size, 18);
    assert.equal(ownedBuffers.reduce((sum, buffer) => sum + buffer.byteLength, 0), result.allocatedBytes);
    for (const attribute of Object.values(batch.mesh.geometry.attributes)) assert.ok(ownedBuffers.includes(attribute.array.buffer));
    assert.ok(ownedBuffers.includes(batch.mesh.geometry.index.array.buffer));
    assert.ok(ownedBuffers.includes(batch.anchors.buffer)); assert.ok(ownedBuffers.includes(resources.texture.image.data.buffer));
    const legacyInventory = batch.allocationBuffers(); assert.equal(legacyInventory.length, 6);
    for (const buffer of legacyInventory) assert.ok(ownedBuffers.includes(buffer));
    for (const buffer of borrowedBuffers) assert.equal(ownedBuffers.includes(buffer), false);
    assert.notEqual(batch.mesh.geometry.attributes.edgeStart.array.buffer, data.positions.buffer);
    assert.deepEqual(Object.keys(resources).sort(), ['disposed', 'geometry', 'material', 'mesh', 'pick', 'pickMaterial', 'texture']);
  } finally { disposeGraphSpatialEdgeResources(resources); }
});

test('creating and closing edge work reads no borrowed inputs or guard and creates no resources', () => {
  let reads = 0, guards = 0;
  const watch = value => new Proxy(value, { get(target, key, receiver) { reads++; return Reflect.get(target, key, receiver); } });
  disposals(calls => {
    const work = createGraphSpatialEdgesWork(watch(owned(input())), watch({ spatialEdgePrimitiveCount: 37 }), watch(presentation()), () => { guards++; return true; });
    assert.equal(reads, 0); assert.equal(guards, 0); work.dispose(); work.dispose();
    assert.equal(reads, 0); assert.equal(guards, 0); assert.equal(calls.length, 0);
    assert.throws(() => work.step(1), { name: 'InvalidStateError' });
  });
});

test('missing appearance and invalid scene facts fail before proportional backing allocation', () => {
  const spatial = owned(input()), ordinary = owned({ nodeCount: 0, source: new Uint32Array(), target: new Uint32Array() });
  const fixtures = [[ordinary, { spatialEdgePrimitiveCount: 0 }, 'TypeError'],
    ...[undefined, -1, 1.5, NaN, Infinity, 2000001].map(count => [spatial, { spatialEdgePrimitiveCount: count }, 'RangeError'])];
  for (const [data, captured, name] of fixtures) disposals(calls => {
    const work = createGraphSpatialEdgesWork(data, captured, presentation());
    assert.throws(() => work.step(1), { name }); assert.equal(calls.length, 0);
    assert.throws(() => work.step(1), { name: 'InvalidStateError' });
  });
});

test('mismatched otherwise valid scene facts close after metadata before primitive allocations', () => {
  for (const count of [0, 36, 38]) {
    const data = owned(input()), work = createGraphSpatialEdgesWork(data, { spatialEdgePrimitiveCount: count }, presentation());
    const OriginalFloat32Array = globalThis.Float32Array; let allocations = 0;
    disposals(calls => {
      try {
        globalThis.Float32Array = new Proxy(OriginalFloat32Array, { construct(target, args, newTarget) { allocations++; return Reflect.construct(target, args, newTarget); } });
        const metadata = work.step(7); assert.equal(metadata.done, false); assert.equal(metadata.allocatedBytes, 36); assert.equal(metadata.visitedEdges, 4);
        assert.throws(() => work.step(1), { name: 'RangeError' }); assert.equal(allocations, 0); assert.equal(calls.length, 0);
      } finally { globalThis.Float32Array = OriginalFloat32Array; }
      assert.throws(() => work.step(1), { name: 'InvalidStateError' });
    });
  }
});

test('edge preparation never calls whole-column admission or copies on owned inputs', () => {
  const data = owned(input(true)), arrays = [data.source, data.target, data.positions, data.sizes, data.directed,
    data.spatialAppearance.edgeWidths, data.spatialAppearance.edgeColors, data.spatialAppearance.edgeCurvatures, data.spatialAppearance.dangling];
  for (const array of arrays) for (const method of ['slice', 'every', 'some', 'map']) Object.defineProperty(array, method, {
    configurable: true, value() { assert.fail(`owned columns must not call ${method}`); },
  });
  const { batch } = finish(workFor(data), 1).value;
  try { assert.deepEqual(snapshot(batch), ORACLES.mixedWorld.after); } finally { batch.dispose(); }
});

test('large original edge identities survive primitive expansion without offset truncation', () => {
  const nodeCount = 65538;
  const data = owned({ nodeCount, source: new Uint32Array([0, 1]), target: new Uint32Array([1, 1]), positions: new Float32Array(nodeCount * 3),
    directed: new Uint8Array([1, 1]), spatialAppearance: {} });
  const { batch } = finish(workFor(data), 1).value;
  try {
    const picks = batch.mesh.geometry.attributes.pickColor.array;
    assert.equal(batch.mesh.geometry.instanceCount, 19);
    for (let primitive = 0; primitive < 19; primitive++) {
      const offset = primitive * 3, id = Math.round(picks[offset] * 255) + Math.round(picks[offset + 1] * 255) * 256 + Math.round(picks[offset + 2] * 255) * 65536;
      assert.equal(id - 1, nodeCount + (primitive < 2 ? 0 : 1));
    }
  } finally { batch.dispose(); }
});

test('camera-only uniforms and one-pixel picking preserve all prepared edge backing versions', () => {
  const { batch } = finish(workFor(owned(input())), 1).value;
  try {
    const versions = Object.values(batch.mesh.geometry.attributes).map(attribute => attribute.version), revision = batch.revision;
    batch.setView({ width: 320, height: 200, orbit: { ...DEFAULT_ORBIT_CAMERA, distance: 2000, pitch: 0.5 } });
    assert.deepEqual(Object.values(batch.mesh.geometry.attributes).map(attribute => attribute.version), versions); assert.equal(batch.revision, revision);
    assert.deepEqual(batch.mesh.material.uniforms.lyraView.value.toArray(), [320, 200, 2, 18000]);
    const camera = new PerspectiveCamera(); camera.setViewOffset(320, 200, 50, 60, 1, 1);
    batch.pick.onBeforeRender(null, null, camera);
    assert.deepEqual(batch.pick.material.uniforms.viewWindow.value.toArray(), [50, 60, 1, 1]);
    camera.clearViewOffset(); batch.pick.onBeforeRender(null, null, camera);
    assert.deepEqual(batch.pick.material.uniforms.viewWindow.value.toArray(), [0, 0, 320, 200]);
  } finally { batch.dispose(); }
});

test('prepared translucency and dirty-row caches preserve sparse hide restore and full paint behavior', () => {
  const data = owned(input(true)), view = presentation(), prepared = finish(workFor(data, view), 1).value.batch;
  const legacy = createGraphSpatialEdges(data); legacy.update(view, point(data), view.state);
  try {
    assert.deepEqual(prepared.takeChanges(), legacy.takeChanges());
    for (const [nextView, nextState, rows] of [
      [view, state({ selected: new Set([4]), dimmed: new Set([3, 6]) }), [3, 4, 6]],
      [presentation(true), state({ dimmed: new Set([3, 4, 5, 6]) }), null],
      [view, state({ hover: 6 }), [3, 6]],
      [view, state(), null],
    ]) {
      prepared.updateState(nextView, nextState, rows); legacy.updateState(nextView, nextState, rows);
      assert.deepEqual(snapshot(prepared), snapshot(legacy));
    }
  } finally { prepared.dispose(); legacy.dispose(); }
});

test('paint opacity and source eligibility remain separate after initial and sparse edge updates', () => {
  const data = owned({ nodeCount: 2, source: new Uint32Array([0, 0]), target: new Uint32Array([1, 1]), positions: new Float32Array([0, 0, 0, 80, 0, 0]),
    spatialAppearance: { dimmedOpacity: 0, edgeColors: new Float32Array([1, 0, 0, 1, 1, 0, 0, 0]) } });
  const view = { ...presentation(), state: state({ selected: new Set([3]), dimmed: new Set([2]) }) }, { batch } = finish(workFor(data, view), 1).value;
  try {
    const strokes = batch.mesh.geometry.attributes.stroke;
    assert.deepEqual(Array.from(strokes.array), [0, 12, 0, 0, 0, 0]);
    batch.updateState(view, state(), [2]); assert.equal(strokes.getX(0), 2); assert.equal(strokes.getY(0), 12);
    batch.updateState({ ...presentation(true) }, state({ selected: new Set([3]) }), null);
    assert.equal(strokes.getX(1), 0); assert.equal(strokes.getY(1), 0);
    batch.updateState(view, state({ dimmed: new Set([2]) }), [2]); assert.equal(strokes.getX(0), 0); assert.equal(strokes.getY(0), 12);
  } finally { batch.dispose(); }
});

test('retained initial lookup and last state support style refresh and missing-target recovery', () => {
  const data = owned(input()), view = presentation(), prepared = finish(workFor(data, view), 1).value.batch;
  const legacy = createGraphSpatialEdges(data); legacy.update(view, point(data), view.state);
  let missing = true; const lookup = row => row === 2 && missing ? null : point(data)(row);
  try {
    prepared.takeChanges(); legacy.takeChanges();
    data.positions[3] = 120;
    prepared.updateStyle(view, view.state); legacy.updateStyle(view, view.state);
    assert.deepEqual(snapshot(prepared), snapshot(legacy)); assert.equal(prepared.mesh.geometry.attributes.edgeEnd.getX(0), 120);
    prepared.updatePositions(view, lookup); legacy.updatePositions(view, lookup);
    assert.deepEqual(snapshot(prepared), snapshot(legacy)); assert.equal(prepared.mesh.geometry.attributes.stroke.getY(20), 0);
    missing = false;
    prepared.updateStyle(view, view.state); legacy.updateStyle(view, view.state);
    assert.deepEqual(snapshot(prepared), snapshot(legacy)); assert.equal(prepared.mesh.geometry.attributes.stroke.getY(20), 12);
  } finally { prepared.dispose(); legacy.dispose(); }
});

test('positions-unchanged style refreshes default loop and arrow radii but leaves authored sizes alone', () => {
  for (const world of [false, true]) {
    const data = owned(input(world)), view = presentation(), { batch } = finish(workFor(data, view), 1).value;
    try {
      const path = batch.mesh.geometry.attributes.edgePath, start = batch.mesh.geometry.attributes.edgeStart, version = start.version;
      const next = { ...view, style: resolveLyra3dStyle({ pointSize: 20 }) };
      batch.updateStyle(next, view.state, true);
      assert.equal(start.version, version + (world ? 0 : 1));
      assert.equal(path.getZ(1), world ? 8 : 16); assert.equal(path.getW(36), world ? 8 : 10);
    } finally { batch.dispose(); }
  }
});

test('invalid budgets leave pending work usable and transferred ownership survives work disposal', () => {
  const work = workFor(owned(input())); assert.equal(work.step(1).operations, 1);
  for (const budget of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => work.step(budget), { name: 'RangeError' });
  const result = finish(work, 1); assert.equal(result.operations, 78); assert.equal(result.allocatedBytes, 12076);
  work.dispose(); work.dispose(); assert.equal(result.value.resources.disposed, false);
  assert.throws(() => work.step(1), { name: 'InvalidStateError' }); result.value.batch.dispose();
});

test('every edge work boundary cancels without leaking or releasing an acquired native handle twice', () => {
  for (let completed = 0; completed < 79; completed++) disposals(calls => {
    let current = true;
    const work = workFor(owned(input()), presentation(), () => current);
    for (let index = 0; index < completed; index++) { const step = work.step(1); assert.equal(step.done, false); assert.equal(step.value, undefined); }
    current = false;
    assert.throws(() => work.step(1), aborted); assert.throws(() => work.step(1), { name: 'InvalidStateError' }); work.dispose();
    assert.equal(new Set(calls.map(call => `${call.kind}:${call.id}`)).size, calls.length);
    assert.equal(calls.filter(call => call.kind === 'DataTexture').length, completed >= 29 ? 1 : 0);
    assert.equal(calls.filter(call => call.kind === 'PlaneGeometry').length, completed >= 30 ? 1 : 0);
    assert.equal(calls.filter(call => call.kind === 'InstancedBufferGeometry').length, completed >= 31 ? 1 : 0);
    assert.equal(calls.filter(call => call.kind === 'ShaderMaterial').length, completed >= 34 ? 2 : completed >= 33 ? 1 : 0);
  });
});

test('a failing plane release is attempted once and still retires the attached geometry and atlas', () => {
  const failure = new Error('plane release failed');
  disposals(calls => {
    const work = workFor(owned(input()));
    assert.throws(() => finish(work, 4096), error => error === failure);
    for (const kind of ['PlaneGeometry', 'InstancedBufferGeometry', 'DataTexture']) assert.equal(calls.filter(call => call.kind === kind).length, 1);
    assert.equal(calls.filter(call => call.kind === 'ShaderMaterial').length, 0);
    assert.throws(() => work.step(1), { name: 'InvalidStateError' });
  }, kind => kind === 'PlaneGeometry' ? failure : undefined);
});

test('guard failure retains its identity through cleanup failures and reentrant disposal cannot publish', () => {
  const failure = new Error('guard failed'), cleanup = new Error('retirement failed');
  disposals(calls => {
    let trigger = false;
    const work = workFor(owned(input()), presentation(), () => { if (trigger) throw failure; return true; });
    const pending = work.step(39); assert.equal(pending.done, false); assert.equal(pending.initializedPrimitives, 1);
    trigger = true; assert.throws(() => work.step(1), error => error === failure);
    assert.equal(calls.filter(call => call.kind === 'ShaderMaterial').length, 2);
    assert.equal(calls.filter(call => call.kind === 'DataTexture').length, 1);
    assert.equal(calls.filter(call => call.kind === 'InstancedBufferGeometry').length, 1);
    assert.throws(() => work.step(1), { name: 'InvalidStateError' });
  }, kind => kind === 'ShaderMaterial' || kind === 'DataTexture' ? cleanup : undefined);
  let work, close = false;
  work = workFor(owned(input()), presentation(), () => { if (close) work.dispose(); return true; });
  assert.equal(work.step(39).done, false); close = true;
  assert.throws(() => work.step(1), aborted); assert.throws(() => work.step(1), { name: 'InvalidStateError' });
});

test('caught nested stepping rejects before budget validation and does not alter the outer edge cursor', () => {
  let work, nested = 0;
  work = workFor(owned(empty()), presentation(), () => {
    assert.throws(() => work.step(0), { name: 'InvalidStateError' }); nested++; return true;
  });
  const result = finish(work, 1); assert.equal(result.operations, 27); assert.ok(nested > 0); result.value.batch.dispose();
});

test('uncaught nested stepping preserves its exception and closes the outer edge cursor', () => {
  let work, failure;
  work = workFor(owned(input()), presentation(), () => {
    try { work.step(1); } catch (error) { failure = error; throw error; }
    return true;
  });
  assert.throws(() => work.step(1), error => error === failure && error.name === 'InvalidStateError');
  assert.throws(() => work.step(1), { name: 'InvalidStateError' });
});

test('resource-only edge retirement closes the controller and attempts every native resource despite errors', () => {
  const data = owned(input()), view = presentation(), { batch, resources } = finish(workFor(data, view), 1).value;
  let geometry = 0, materials = 0, textures = 0, removed = 0;
  const failure = new Error('retirement listener failed');
  resources.mesh.removeFromParent = () => { removed++; disposeGraphSpatialEdgeResources(resources); throw failure; };
  resources.pick.removeFromParent = () => { removed++; return resources.pick; };
  resources.geometry.addEventListener('dispose', () => geometry++);
  resources.material.addEventListener('dispose', () => { materials++; batch.dispose(); throw failure; });
  resources.pickMaterial.addEventListener('dispose', () => materials++);
  resources.texture.addEventListener('dispose', () => { textures++; throw failure; });
  assert.throws(() => disposeGraphSpatialEdgeResources(resources), error => error === failure);
  assert.equal(resources.disposed, true); assert.equal(removed, 2); assert.equal(geometry, 1); assert.equal(materials, 2); assert.equal(textures, 1);
  batch.takeChanges(); const before = snapshot(batch);
  batch.update(presentation(true), () => ({ x: 90, y: 90, z: 90 }), view.state);
  batch.updateStyle(view, state()); batch.updatePositions(view, () => null); batch.updateState(view, state(), null); batch.setView({ ...view, width: 20 });
  assert.deepEqual(snapshot(batch), before);
  batch.dispose(); disposeGraphSpatialEdgeResources(resources);
  assert.equal(removed, 2); assert.equal(geometry, 1); assert.equal(materials, 2); assert.equal(textures, 1);
});

test('each of fourteen proportional backing allocation failures closes before native wrapper construction', () => {
  for (let failureAt = 1; failureAt <= 14; failureAt++) {
    const data = owned(input()), view = presentation(), captured = facts(data), failure = new Error('backing allocation failed');
    const OriginalFloat32Array = globalThis.Float32Array, OriginalUint8Array = globalThis.Uint8Array, OriginalUint32Array = globalThis.Uint32Array;
    let allocations = 0;
    const trap = { construct(target, args, newTarget) {
      if (typeof args[0] === 'number' && ++allocations === failureAt) throw failure;
      return Reflect.construct(target, args, newTarget);
    } };
    disposals(calls => {
      const work = createGraphSpatialEdgesWork(data, captured, view);
      try {
        globalThis.Float32Array = new Proxy(OriginalFloat32Array, trap); globalThis.Uint8Array = new Proxy(OriginalUint8Array, trap); globalThis.Uint32Array = new Proxy(OriginalUint32Array, trap);
        assert.throws(() => finish(work, 4096), error => error === failure);
        assert.equal(allocations, failureAt); assert.equal(calls.length, 0);
        assert.throws(() => work.step(1), { name: 'InvalidStateError' }); work.dispose();
      } finally { globalThis.Float32Array = OriginalFloat32Array; globalThis.Uint8Array = OriginalUint8Array; globalThis.Uint32Array = OriginalUint32Array; }
    });
  }
});

test('texture plane and instanced geometry constructor failures retire only previously acquired handles', () => {
  for (const kind of ['texture', 'plane', 'geometry']) {
    const data = owned(input()), view = presentation(), failure = new Error(`${kind} construction failed`);
    const action = () => disposals(released => {
      const work = workFor(data, view);
      assert.throws(() => finish(work, 4096), error => error === failure);
      assert.equal(released.filter(entry => entry.kind === 'DataTexture').length, kind === 'texture' ? 0 : 1);
      assert.equal(released.filter(entry => entry.kind === 'PlaneGeometry').length, kind === 'geometry' ? 1 : 0);
      assert.equal(released.filter(entry => entry.kind === 'InstancedBufferGeometry').length, 0);
      assert.equal(released.filter(entry => entry.kind === 'ShaderMaterial').length, 0);
      assert.throws(() => work.step(1), { name: 'InvalidStateError' }); work.dispose();
    });
    if (kind === 'texture') {
      const image = Object.getOwnPropertyDescriptor(Texture.prototype, 'image');
      withProperty(DataTexture.prototype, 'image', { get: image.get, set(value) { if (value?.data) throw failure; image.set.call(this, value); } }, action);
    } else if (kind === 'plane') {
      withMethod(BufferGeometry.prototype, 'setAttribute', original => function (...args) {
        if (this.type === 'PlaneGeometry') throw failure;
        return original.apply(this, args);
      }, action);
    } else {
      withProperty(InstancedBufferGeometry.prototype, 'isInstancedBufferGeometry', { set() { throw failure; } }, action);
    }
  }
});

test('an atlas configuration failure after construction still retires its acquired texture', () => {
  const data = owned(input()), view = presentation(), failure = new Error('texture configuration failed');
  const needsUpdate = Object.getOwnPropertyDescriptor(Texture.prototype, 'needsUpdate');
  withProperty(DataTexture.prototype, 'needsUpdate', { set(value) { if (value) throw failure; needsUpdate.set.call(this, value); } }, () => disposals(released => {
    const work = workFor(data, view);
    assert.throws(() => finish(work, 4096), error => error === failure);
    assert.equal(released.filter(entry => entry.kind === 'DataTexture').length, 1);
    assert.equal(released.filter(entry => entry.kind === 'PlaneGeometry').length, 0);
    assert.throws(() => work.step(1), { name: 'InvalidStateError' });
  }));
});

test('attribute attachment failure retires both shared geometry and atlas after the plane release', () => {
  const data = owned(input()), view = presentation(), failure = new Error('attribute attachment failed');
  withMethod(BufferGeometry.prototype, 'setAttribute', original => function (...args) {
    if (this.isInstancedBufferGeometry && args[0] === 'edgeStart') throw failure;
    return original.apply(this, args);
  }, () => disposals(released => {
    const work = workFor(data, view);
    assert.throws(() => finish(work, 4096), error => error === failure);
    for (const kind of ['PlaneGeometry', 'InstancedBufferGeometry', 'DataTexture']) assert.equal(released.filter(entry => entry.kind === kind).length, 1);
    assert.equal(released.filter(entry => entry.kind === 'ShaderMaterial').length, 0);
    assert.throws(() => work.step(1), { name: 'InvalidStateError' });
  }));
});

test('material and mesh constructor failures release all earlier acquired geometry materials and texture', () => {
  for (const kind of ['material', 'mesh']) for (const failureAt of [1, 2]) {
    const data = owned(input()), view = presentation(), failure = new Error(`${kind} construction failed`), cleanup = new Error('atlas retirement failed');
    let calls = 0;
    const prototype = kind === 'material' ? ShaderMaterial.prototype : Mesh.prototype, key = kind === 'material' ? 'setValues' : 'updateMorphTargets';
    withMethod(prototype, key, original => function (...args) {
      if (++calls === failureAt) throw failure;
      return original.apply(this, args);
    }, () => disposals(released => {
      const work = workFor(data, view);
      assert.throws(() => finish(work, 4096), error => error === failure); assert.equal(calls, failureAt);
      for (const nativeKind of ['PlaneGeometry', 'InstancedBufferGeometry', 'DataTexture']) assert.equal(released.filter(entry => entry.kind === nativeKind).length, 1);
      assert.equal(released.filter(entry => entry.kind === 'ShaderMaterial').length, kind === 'material' ? failureAt - 1 : 2);
      assert.equal(new Set(released.map(entry => `${entry.kind}:${entry.id}`)).size, released.length);
      assert.throws(() => work.step(1), { name: 'InvalidStateError' }); work.dispose();
    }, nativeKind => nativeKind === 'DataTexture' ? cleanup : undefined));
  }
});

test('post-acquisition guards can dispose reentrantly after texture or material construction', () => {
  for (const kind of ['texture', 'material']) {
    const data = owned(input()), view = presentation(); let acquired = false, work;
    const action = () => disposals(released => {
      work = workFor(data, view, () => { if (acquired) work.dispose(); return true; });
      assert.throws(() => finish(work, 4096), aborted); assert.equal(acquired, true);
      assert.equal(released.filter(entry => entry.kind === 'DataTexture').length, 1);
      assert.equal(released.filter(entry => entry.kind === 'PlaneGeometry').length, kind === 'material' ? 1 : 0);
      assert.equal(released.filter(entry => entry.kind === 'InstancedBufferGeometry').length, kind === 'material' ? 1 : 0);
      assert.equal(released.filter(entry => entry.kind === 'ShaderMaterial').length, kind === 'material' ? 1 : 0);
      assert.throws(() => work.step(1), { name: 'InvalidStateError' }); work.dispose();
    });
    if (kind === 'material') withMethod(ShaderMaterial.prototype, 'setValues', original => function (...args) {
      const result = original.apply(this, args); acquired = true; return result;
    }, action);
    else {
      const needsUpdate = Object.getOwnPropertyDescriptor(Texture.prototype, 'needsUpdate');
      withProperty(DataTexture.prototype, 'needsUpdate', { set(value) { needsUpdate.set.call(this, value); if (value) acquired = true; } }, action);
    }
  }
});
