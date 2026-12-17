import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Group, Scene, InstancedMesh, BufferAttribute, BufferGeometry, Material, Mesh } from 'three';
import { createGraphOrdinaryBatchWork, disposeGraphOrdinaryResources } from '../dist/graph/ordinary-batches.js';
import { createGraphEngine } from '../dist/graph/engine.js';
import { createGraphDataPreparationWork } from '../dist/graph/data-preparation.js';
import { DEFAULT_ORBIT_CAMERA, projectOrbitPoint } from '../dist/core/orbit.js';
import { resolveLyra3dStyle } from '../dist/core/style.js';
import { triangleMesh } from './graph-node-mesh-fixtures.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');

// Byte payloads are shared only where the captured native values are exactly identical.
// Recorded expectations; data only, kept out of the test source.
const { ARRAYS, GEOMETRIES, POLICIES, TRACES, ORACLES, LIFECYCLE } = JSON.parse(
  readFileSync(new URL('./fixtures/graph-ordinary-batches-work.json', import.meta.url), 'utf8'),
);

const MATERIALS = [
  {
    'type': 'MeshBasicMaterial',
    'transparent': false,
    'depthWrite': true,
    'depthTest': true,
    'toneMapped': true,
    'fog': true,
    'blending': 1,
    'side': 0,
    'visible': true,
    'version': 0,
    'vertexColors': false,
    'color': [
      1,
      1,
      1
    ]
  },
  {
    'type': 'MeshBasicMaterial',
    'transparent': false,
    'depthWrite': true,
    'depthTest': true,
    'toneMapped': false,
    'fog': false,
    'blending': 0,
    'side': 0,
    'visible': true,
    'version': 0,
    'vertexColors': false,
    'color': [
      1,
      1,
      1
    ]
  }
];

const BASE_BOUNDS = [
  {
    'center': [
      0,
      0,
      0
    ],
    'radius': 1.0000000272938254
  },
  {
    'center': [
      0,
      0,
      0
    ],
    'radius': 1.118033988749895
  }
];

function configuration(name) {
  const raw = { nodeCount: 4, positions: new Float32Array([-80, -20, 0, 80, 15, 10, 0, 70, -10, 0, 70, -10]),
    source: new Uint32Array([0, 1, 2, 3]), target: new Uint32Array([1, 2, 2, 2]),
    sizes: new Float32Array([12, 0, 20, 8]), categories: new Uint16Array([0, 1, 5, 65535]) };
  const options = { name, raw, width: 640, height: 480, legacyProjection: false,
    style: { foreground: '#8060c0', muted: '#204060', accent: '#d08030', focus: '#20b060', pointSize: 8, lineWidth: 2,
      palette: ['#c02040', '#40a0e0', 'rgba(128, 64, 32, 0.2)'] },
    orbit: { ...DEFAULT_ORBIT_CAMERA, target: { ...DEFAULT_ORBIT_CAMERA.target }, yaw: 0.3, pitch: -0.2, distance: 500 },
    state: { selected: new Set([0, 4, 5]), dimmed: new Set([0, 2, 5]), focus: 1, hover: 6 } };
  switch (name) {
    case 'ordinary': break;
    case 'empty':
      options.raw = { nodeCount: 0, positions: new Float32Array(), source: new Uint32Array(), target: new Uint32Array() };
      options.state = { selected: new Set(), dimmed: new Set(), focus: -1, hover: -1 }; break;
    case 'nodeOnly': raw.source = new Uint32Array(); raw.target = new Uint32Array(); break;
    case 'defaults': delete raw.sizes; delete raw.categories; options.style = {}; break;
    case 'defaultSizes': delete raw.sizes; break;
    case 'defaultCategories': delete raw.categories; break;
    case 'zeroSizes': raw.sizes.fill(0); break;
    case 'zeroWidth': options.style.lineWidth = 0; break;
    case 'forcedColors': options.style.forcedColors = true; break;
    case 'reducedMotion': options.style.reducedMotion = true; break;
    case 'noState': options.state = { selected: new Set(), dimmed: new Set(), focus: -1, hover: -1 }; break;
    case 'allSelected':
      options.state = { selected: new Set(Array.from({ length: 8 }, (_, row) => row)), dimmed: new Set([0, 2, 4, 6]), focus: 7, hover: 6 }; break;
    case 'axial':
      raw.positions = new Float32Array([0, 0, 0, 0, 80, 0, 0, -80, 0, 90, 80, 0]);
      raw.source = new Uint32Array([0, 0, 1, 3]); raw.target = new Uint32Array([1, 2, 1, 0]);
      options.orbit.yaw = 0; options.orbit.pitch = 0; break;
    case 'clipped':
      raw.positions = new Float32Array([10000, 0, 0, 0, 0, 500, 0, 0, 600, 0, 0, 0]);
      options.orbit.yaw = 0; options.orbit.pitch = 0; break;
    case 'resized': options.width = 1234; options.height = 321; options.orbit.distance = 750; break;
    case 'legacyProjection': options.legacyProjection = true; break;
    case 'pickBoundary':
      options.raw = { nodeCount: 257, positions: Float32Array.from({ length: 771 }, (_, index) => index % 3 === 0 ? index / 3 : 0),
        source: new Uint32Array([0, 255, 256]), target: new Uint32Array([256, 256, 0]) };
      options.state = { selected: new Set([255, 257]), dimmed: new Set([256, 259]), focus: 258, hover: -1 }; break;
    default: throw new Error(`Unknown fixture ${name}`);
  }
  return options;
}
function ordinaryName(mesh) {
  const type = mesh.geometry.type, parameters = mesh.geometry.parameters;
  const nodes = type === 'SphereGeometry' && parameters.widthSegments === 8 && parameters.heightSegments === 6;
  const edges = type === 'CylinderGeometry' && parameters.radialSegments === 6;
  if (!nodes && !edges) return undefined;
  return `${nodes ? 'nodes' : 'edges'}${mesh.material.blending === 0 ? 'Pick' : ''}`;
}
async function observeInstances(action) {
  const descriptor = Object.getOwnPropertyDescriptor(InstancedMesh.prototype, 'count');
  assert.equal(descriptor, undefined, 'Pinned Three assigns count as an ordinary instance property');
  const meshes = [], trace = [], geometries = new Set();
  let onAdded;
  Object.defineProperty(InstancedMesh.prototype, 'count', { configurable: true, set(value) {
    Object.defineProperty(this, 'count', { value, writable: true, enumerable: true, configurable: true });
    const name = ordinaryName(this); if (!name) return;
    meshes.push(this); trace.push(['base-count', name, value]);
    this.addEventListener('added', () => { trace.push(['added', name]); onAdded?.(name); });
    this.addEventListener('removed', () => trace.push(['removed', name]));
    this.addEventListener('dispose', () => trace.push(['dispose', name]));
    this.material.addEventListener('dispose', () => trace.push(['dispose-material', name]));
    if (!geometries.has(this.geometry)) {
      geometries.add(this.geometry);
      const geometryName = this.geometry.type;
      this.geometry.addEventListener('dispose', () => trace.push(['dispose-geometry', geometryName]));
    }
  } });
  try { return await action({ meshes, trace, setAdded(value) { onAdded = value; } }); }
  finally { delete InstancedMesh.prototype.count; if (descriptor) Object.defineProperty(InstancedMesh.prototype, 'count', descriptor); }
}
function harness(options) {
  const jobs = [], storage = [], notifications = [], canvas = new EventTarget(), captures = new Set();
  Object.assign(canvas, { setPointerCapture: id => captures.add(id), hasPointerCapture: id => captures.has(id),
    releasePointerCapture: id => captures.delete(id), getBoundingClientRect: () => ({ left: 0, top: 0 }) });
  const scene = new Scene(), pickScene = new Scene(), world = new Group(), pickWorld = new Group();
  scene.add(world); pickScene.add(pickWorld);
  const view = { canvas, world, pickWorld, scene, pickScene, width: options.width, height: options.height,
    orbit: DEFAULT_ORBIT_CAMERA, style: resolveLyra3dStyle(), lost: false, disposed: false,
    setStyle(value) { this.style = resolveLyra3dStyle(value); }, setOrbit(value) { this.orbit = value; },
    project(point) { return options.legacyProjection ? { x: this.width / 4 + point.x / 2, y: this.height / 4 + point.y / 2, depth: 200, scale: 2 }
      : projectOrbitPoint(point, this.orbit, this); },
    invalidate() {}, onFrame(callback) { this.tick = callback; return () => { this.tick = undefined; }; }, pickAt() { return null; },
    resize(width, height) { this.width = width; this.height = height; }, dispose() { this.disposed = true; },
  };
  const engine = createGraphEngine({ viewport: () => view, storage: value => storage.push(value), task(options) {
    const job = { options, stopped: false, mode: 'main-thread', stop() { this.stopped = true; }, update() {} }; jobs.push(job); return job;
  } });
  const host = { hover(value) { notifications.push(['hover', value]); }, pick() { notifications.push(['pick']); },
    camera() { notifications.push(['camera']); }, lost(reason) { notifications.push(['lost', reason]); } };
  engine.setStyle(options.style); engine.setCamera(options.orbit); engine.setState(options.state);
  return { engine, view, host, jobs, storage, notifications };
}

const meshList = resources => [resources.nodes, resources.nodePick, resources.edges, resources.edgePick];
const sphere = value => value === null ? null : { center: value.center.toArray(), radius: value.radius };
function bytes(array) { return Buffer.from(array.buffer, array.byteOffset, array.byteLength); }
function assertPayload(array, key) {
  const actual = bytes(array), expected = ARRAYS[key];
  if (typeof expected === 'string') assert.equal(actual.toString('hex'), expected);
  else {
    assert.equal(hash(actual), expected.sha256);
    assert.equal(actual.subarray(0, 64).toString('hex'), expected.first64);
    assert.equal(actual.subarray(-64).toString('hex'), expected.last64);
  }
}
function attributeMetadata(value) {
  return { arrayType: value.array.constructor.name, byteOffset: value.array.byteOffset, byteLength: value.array.byteLength,
    itemSize: value.itemSize, count: value.count, normalized: value.normalized, usage: value.usage, version: value.version,
    updateRanges: value.updateRanges.map(range => ({ ...range })), defaultUploadCallback: value.onUploadCallback === BufferAttribute.prototype.onUploadCallback,
    sha256: hash(bytes(value.array)) };
}
function assertOutput(fixture, expected, counts, expectedBounds) {
  const meshes = fixture.observed?.meshes ?? meshList(fixture.resources), policies = POLICIES[expected.policy];
  assert.equal(meshes.length, 4);
  const buffers = new Set(), attributes = new Set(), geometries = [...new Set(meshes.map(mesh => mesh.geometry))];
  assert.equal(geometries.length, 2);
  for (const [index, geometry] of geometries.entries()) {
    assert.deepEqual({ type: geometry.type, attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([key, value]) => [key, attributeMetadata(value)])),
      index: attributeMetadata(geometry.index) }, GEOMETRIES[index]);
  }
  for (const [index, mesh] of meshes.entries()) {
    const count = counts[Math.floor(index / 2)], [matrixVersion, colorPolicy] = policies[index];
    assert.equal(mesh.count, count); assert.equal(mesh.type, 'Mesh');
    assert.equal(mesh.geometry, geometries[Math.floor(index / 2)]);
    assert.deepEqual(Object.fromEntries(Object.keys(MATERIALS[index % 2]).map(key => [key, key === 'color' ? mesh.material.color.toArray() : mesh.material[key]])), MATERIALS[index % 2]);
    assert.equal(mesh.frustumCulled, false); assert.equal(mesh.visible, true); assert.equal(mesh.renderOrder, 0);
    const matrix = mesh.instanceMatrix;
    assert.equal(matrix.array.constructor, Float32Array); assert.equal(matrix.array.byteOffset, 0); assert.equal(matrix.array.byteLength, count * 64);
    assert.equal(matrix.itemSize, 16); assert.equal(matrix.count, count); assert.equal(matrix.normalized, false); assert.equal(matrix.usage, 35044);
    assert.equal(matrix.version, matrixVersion); assert.deepEqual(matrix.updateRanges, []);
    assert.equal(matrix.onUploadCallback, BufferAttribute.prototype.onUploadCallback);
    assertPayload(matrix.array, expected.matrices[Math.floor(index / 2)]);
    const color = mesh.instanceColor;
    assert.equal(color === null, colorPolicy === null);
    if (color) {
      assert.equal(color.array.constructor, Float32Array); assert.equal(color.array.byteOffset, 0); assert.equal(color.array.byteLength, count * 12);
      assert.equal(color.itemSize, 3); assert.equal(color.count, count); assert.equal(color.normalized, false); assert.equal(color.usage, 35044);
      assert.equal(color.version, colorPolicy[0]); assert.deepEqual(color.updateRanges, colorPolicy[1]);
      assert.equal(color.onUploadCallback === BufferAttribute.prototype.onUploadCallback, colorPolicy[2]);
      assertPayload(color.array, expected.colors[index]);
    }
    for (const attribute of [...Object.values(mesh.geometry.attributes), mesh.geometry.index, matrix, color].filter(Boolean)) {
      buffers.add(attribute.array.buffer); attributes.add(attribute);
    }
    if (expectedBounds) assert.deepEqual(sphere(mesh.boundingSphere), expectedBounds[index]);
  }
  assert.notEqual(meshes[0].instanceMatrix.array.buffer, meshes[1].instanceMatrix.array.buffer);
  assert.notEqual(meshes[2].instanceMatrix.array.buffer, meshes[3].instanceMatrix.array.buffer);
  assert.equal(buffers.size, 12 + 2 * Number(counts[0] > 0) + 2 * Number(counts[1] > 0));
  assert.equal([...buffers].reduce((sum, buffer) => sum + buffer.byteLength, 0), 3920 + 152 * (counts[0] + counts[1]));
  assert.equal([...attributes].reduce((sum, value) => sum + value.array.byteLength, 0), 3920 + 152 * (counts[0] + counts[1]));
  assert.deepEqual(fixture.view.world.children.map(ordinaryName), ['nodes', 'edges']);
  assert.deepEqual(fixture.view.pickWorld.children.map(ordinaryName), ['nodesPick', 'edgesPick']);
}
async function withLegacy(name, route, action) {
  return observeInstances(async observed => {
    const options = configuration(name), fixture = { ...harness(options), options, observed };
    try {
      if (route === 'staged') {
        fixture.engine.setData({ nodeCount: 1, positions: new Float32Array(3), source: new Uint32Array(), target: new Uint32Array(),
          spatialAppearance: { nodeMeshes: [triangleMesh()] } }, 0);
        await fixture.engine.mount({}, fixture.host);
        assert.equal(observed.meshes.length, 0);
        fixture.engine.setData(options.raw, 1); assert.equal(fixture.storage.length, 2);
      } else { fixture.engine.setData(options.raw, 0); await fixture.engine.mount({}, fixture.host); }
      assert.deepEqual(observed.meshes.map(ordinaryName), ['nodes', 'nodesPick', 'edges', 'edgesPick']);
      assert.deepEqual(observed.trace, TRACES[route]);
      await action(fixture);
    } finally { fixture.engine.dispose(); }
    assert.deepEqual(observed.trace, TRACES[`${route}Retired`]);
    assert.equal(fixture.view.world.children.length, 0); assert.equal(fixture.view.pickWorld.children.length, 0);
    assert.equal(fixture.view.scene.children.filter(mesh => mesh !== fixture.view.world).length, 0);
    assert.equal(fixture.view.disposed, true); assert.equal(fixture.jobs.every(job => job.stopped), true); assert.deepEqual(fixture.notifications, []);
    fixture.engine.dispose(); assert.deepEqual(observed.trace, TRACES[`${route}Retired`]);
  });
}
function owned(raw) {
  const work = createGraphDataPreparationWork(raw);
  try {
    for (let calls = 0; calls < 100000; calls++) { const step = work.step(4096); if (step.done) return step.value.data; }
    assert.fail('Data preparation did not finish');
  } finally { work.dispose(); }
}
function prepared(name = 'ordinary', guard) {
  const options = configuration(name), data = owned(options.raw);
  const presentation = { width: options.width, height: options.height, orbit: options.orbit, style: resolveLyra3dStyle(options.style), state: options.state, revision: 7 };
  return { options, data, presentation, view: { ...presentation, world: new Group(), pickWorld: new Group() }, work: createGraphOrdinaryBatchWork(data, presentation, guard) };
}
function finish(work, budget = 4096) {
  for (let calls = 0; calls < 100000; calls++) {
    const step = work.step(budget);
    assert.ok(step.operations >= 0 && step.operations <= budget);
    if (step.done) { assert.ok(step.value); return step.value; }
    assert.ok(step.operations > 0); assert.equal(step.value, undefined);
  }
  assert.fail('Ordinary batch preparation did not finish');
}
function install(fixture, value) {
  fixture.resources = value.resources; fixture.batch = value.batch;
  for (const mesh of meshList(value.resources)) assert.equal(mesh.parent, null);
  fixture.view.world.add(value.resources.nodes, value.resources.edges);
  fixture.view.pickWorld.add(value.resources.nodePick, value.resources.edgePick);
}
function withMethod(prototype, key, replace, action) {
  const descriptor = Object.getOwnPropertyDescriptor(prototype, key), original = prototype[key];
  Object.defineProperty(prototype, key, { configurable: true, writable: true, value: replace(original) });
  try { return action(); }
  finally { if (descriptor) Object.defineProperty(prototype, key, descriptor); else delete prototype[key]; }
}
function disposalLog(action, failure) {
  const released = new Map();
  const wrap = original => function (...args) {
    released.set(this, (released.get(this) ?? 0) + 1); original.apply(this, args); if (failure) throw failure;
  };
  return withMethod(BufferGeometry.prototype, 'dispose', wrap, () => withMethod(Material.prototype, 'dispose', wrap,
    () => withMethod(InstancedMesh.prototype, 'dispose', wrap, () => action(released))));
}
async function acquiredOwners(action) {
  return observeInstances(observed => {
    const owners = new Set(), wrap = original => function (...args) { owners.add(this); return original.apply(this, args); };
    return withMethod(BufferGeometry.prototype, 'setAttribute', wrap, () => withMethod(Material.prototype, 'setValues', wrap,
      () => action(() => new Set([...owners, ...observed.meshes]))));
  });
}
const invalidState = error => error?.name === 'InvalidStateError';
const aborted = error => error?.name === 'AbortError' || error?.name === 'InvalidStateError';

for (const [name, oracle] of Object.entries(ORACLES)) {
  for (const route of ['normal', 'staged']) test(`ordinary ${route} engine preserves frozen ${name} values and lifecycle`, async () => {
    await withLegacy(name, route, fixture => {
      assertOutput(fixture, oracle[`${route}_initial`], oracle.counts, [null, null, null, null]);
      for (const mesh of fixture.observed.meshes) assert.equal(mesh.geometry.boundingSphere, null);
      fixture.view.tick(0); assertOutput(fixture, oracle[`${route}_firstFrame`], oracle.counts, [null, null, null, null]);
      fixture.view.tick(0); assertOutput(fixture, oracle[`${route}_unchanged`], oracle.counts, [null, null, null, null]);
    });
  });
  if (name !== 'legacyProjection') test(`prepared ordinary ${name} matches frozen native output across budgets`, () => {
    for (const budget of [1, 7, 4096]) {
      const fixture = prepared(name), value = finish(fixture.work, budget); install(fixture, value);
      try {
        const bounds = [oracle.bounds[0], oracle.bounds[0], oracle.bounds[1], oracle.bounds[1]];
        assertOutput(fixture, oracle.normal_initial, oracle.counts, bounds);
        for (const [index, mesh] of meshList(value.resources).entries()) assert.deepEqual(sphere(mesh.geometry.boundingSphere), BASE_BOUNDS[Math.floor(index / 2)]);
        fixture.work.dispose(); assert.equal(value.resources.disposed, false); assert.throws(() => fixture.work.step(1), invalidState);
        value.batch.updateTransforms(fixture.view, fixture.data.positions, fixture.presentation.revision);
        assertOutput(fixture, oracle.normal_unchanged, oracle.counts, bounds);
      } finally { value.batch.dispose(); fixture.work.dispose(); }
    }
  });
}

for (const route of ['normal', 'staged']) test(`${route} ordinary upload and later sparse/style paint preserve captured versions`, async () => {
  await withLegacy('ordinary', route, fixture => {
    const expected = LIFECYCLE[route]; assertOutput(fixture, expected.initial, [4, 4]);
    for (const mesh of fixture.observed.meshes) mesh.instanceColor.onUploadCallback();
    assertOutput(fixture, expected.uploaded, [4, 4]);
    fixture.engine.setState({ selected: new Set([0, 5]), dimmed: new Set([2]), focus: 2, hover: -1 });
    assertOutput(fixture, expected.sparsePaint, [4, 4]);
    fixture.engine.setStyle({ ...fixture.options.style, palette: ['#103050', '#f0b070'], lineWidth: 3 });
    assertOutput(fixture, expected.stylePaint, [4, 4]);
  });
});

test('prepared ordinary sparse and style paint use existing upload and matrix policies', () => {
  const fixture = prepared(), value = finish(fixture.work); install(fixture, value);
  try {
    for (const mesh of meshList(value.resources)) mesh.instanceColor.onUploadCallback();
    assertOutput(fixture, LIFECYCLE.normal.uploaded, [4, 4]);
    const state = { selected: new Set([0, 5]), dimmed: new Set([2]), focus: 2, hover: -1 };
    value.batch.paint(fixture.view.style, state, [0, 1, 2, 4, 5, 6]);
    assertOutput(fixture, LIFECYCLE.normal.sparsePaint, [4, 4]);
    fixture.view.style = resolveLyra3dStyle({ ...fixture.options.style, palette: ['#103050', '#f0b070'], lineWidth: 3 });
    value.batch.updateTransforms(fixture.view, fixture.data.positions, fixture.presentation.revision);
    value.batch.paint(fixture.view.style, state);
    assertOutput(fixture, LIFECYCLE.normal.stylePaint, [4, 4]);
  } finally { value.batch.dispose(); fixture.work.dispose(); }
});

test('each visual and pick sphere follows its own first submission after camera and position changes', () => {
  const fixture = prepared(), value = finish(fixture.work, 1); install(fixture, value);
  const meshes = meshList(value.resources), flags = ['nodeSubmitted', 'nodePickSubmitted', 'edgeSubmitted', 'edgePickSubmitted'];
  try {
    for (let stage = 0; stage < 5; stage++) {
      fixture.view.orbit = { ...fixture.options.orbit, yaw: 0.4 + stage * 0.2, pitch: -0.1 + stage * 0.1, distance: 500 + stage * 40 };
      const positions = fixture.options.raw.positions.slice(); positions[0] -= 30 * (stage + 1); positions[3] += 20 * (stage + 1); positions[7] += 10 * (stage + 1);
      value.batch.updateTransforms(fixture.view, positions, fixture.presentation.revision + stage + 1);
      assertOutput(fixture, LIFECYCLE.bounds[stage], [4, 4]);
      for (let mesh = 0; mesh <= Math.min(3, stage); mesh++) assert.deepEqual(sphere(meshes[mesh].boundingSphere), LIFECYCLE.bounds[stage].bounds[mesh]);
      if (stage < 4) meshes[stage].onBeforeRender();
      for (let mesh = 0; mesh < 4; mesh++) assert.equal(value.resources[flags[mesh]], mesh <= stage);
    }
    assert.equal(new Set(meshes.map(mesh => mesh.boundingSphere)).size, 4);
  } finally { value.batch.dispose(); fixture.work.dispose(); }
});

test('normal engine exposes its partially initialized ordinary owner before the first live add callback', async () => {
  await observeInstances(async observed => {
    const options = configuration('ordinary'), fixture = harness(options);
    observed.setAdded(name => { if (name === 'nodes') fixture.engine.dispose(); });
    fixture.engine.setData(options.raw, 0);
    try { await fixture.engine.mount({}, fixture.host); }
    catch { /* A closed initialization may reject; native retirement must still be complete. */ }
    finally { fixture.engine.dispose(); }
    assert.equal(observed.meshes.length, 2);
    assert.equal(observed.trace.filter(row => row[0] === 'added' && row[1] === 'nodes').length, 1);
    for (const name of ['nodes', 'nodesPick']) {
      assert.equal(observed.trace.filter(row => row[0] === 'dispose' && row[1] === name).length, 1);
      assert.equal(observed.trace.filter(row => row[0] === 'dispose-material' && row[1] === name).length, 1);
    }
    assert.equal(observed.trace.filter(row => row[0] === 'dispose-geometry').length, 1);
    assert.equal(fixture.view.world.children.length, 0); assert.equal(fixture.view.pickWorld.children.length, 0);
    assert.equal(fixture.view.disposed, true); assert.equal(fixture.engine.positionOf(0), null); assert.equal(fixture.view.tick, undefined);
  });
});

test('prepared construction is inert and rejects invalid budgets, reentry and calls after transfer', () => {
  let reads = 0, guards = 0;
  const watch = new Proxy({}, { get() { reads++; assert.fail('construction read input'); } });
  const inert = createGraphOrdinaryBatchWork(watch, watch, () => { guards++; return true; });
  assert.equal(reads, 0); assert.equal(guards, 0); inert.dispose(); inert.dispose(); assert.throws(() => inert.step(1), invalidState);
  const fixture = prepared();
  try {
    for (const budget of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => fixture.work.step(budget), { name: 'RangeError' });
    const value = finish(fixture.work, 1); value.batch.dispose(); assert.throws(() => fixture.work.step(0), invalidState);
  } finally { fixture.work.dispose(); }
});

test('every cursor cancellation retires exactly all acquired native owners', async () => {
  const control = prepared(); let total = 0, value;
  try { while (!value) { const step = control.work.step(1); total++; if (step.done) value = step.value; } }
  finally { value?.batch.dispose(); control.work.dispose(); }
  for (let stop = 0; stop < total; stop++) {
    const fixture = prepared();
    await acquiredOwners(acquired => disposalLog(released => {
      for (let step = 0; step < stop; step++) assert.equal(fixture.work.step(1).done, false);
      const expected = acquired(); fixture.work.dispose(); assert.equal(released.size, expected.size);
      for (const owner of expected) assert.equal(released.get(owner), 1);
      fixture.work.dispose(); for (const count of released.values()) assert.equal(count, 1);
      assert.throws(() => fixture.work.step(1), invalidState);
    }));
  }
});

test('every stale guard including final transfer retires exactly acquired owners', async () => {
  let total = 0; const control = prepared('ordinary', () => { total++; return true; });
  try { finish(control.work, 1).batch.dispose(); } finally { control.work.dispose(); }
  for (let stop = 1; stop <= total; stop++) {
    let calls = 0; const fixture = prepared('ordinary', () => ++calls !== stop);
    await acquiredOwners(acquired => disposalLog(released => {
      assert.throws(() => finish(fixture.work, 1), { name: 'AbortError' }); assert.equal(calls, stop);
      const expected = acquired(); assert.equal(released.size, expected.size);
      for (const owner of expected) assert.equal(released.get(owner), 1);
      fixture.work.dispose(); assert.throws(() => fixture.work.step(1), invalidState);
    }));
  }
});

test('same-cursor guard reentry is refused and original guard failures survive cleanup failures', () => {
  let work;
  const fixture = prepared('ordinary', () => { assert.throws(() => work.step(0), invalidState); return true; }); work = fixture.work;
  try { finish(work, 1).batch.dispose(); } finally { work.dispose(); }
  const failure = new Error('guard failed'), cleanup = new Error('cleanup failed'); let trigger = false;
  const second = prepared('ordinary', () => { if (trigger) throw failure; return true; });
  disposalLog(released => {
    for (let step = 0; step < 14; step++) assert.equal(second.work.step(1).done, false);
    trigger = true; assert.throws(() => second.work.step(1), error => error === failure);
    assert.ok(released.size > 0); for (const count of released.values()) assert.equal(count, 1);
    second.work.dispose(); assert.throws(() => second.work.step(1), invalidState);
  }, cleanup);
});

for (const [kind, prototype, key] of [['geometry', BufferGeometry.prototype, 'setAttribute'], ['material', Material.prototype, 'setValues'],
  ['instanced mesh', InstancedMesh.prototype, 'updateMorphTargets'], ['bounds', BufferGeometry.prototype, 'computeBoundingSphere']]) {
  test(`${kind} callback boundaries fence disposal, replacement and nested stepping`, async () => {
    let total = 0; const control = prepared();
    withMethod(prototype, key, original => function (...args) { total++; return original.apply(this, args); }, () => {
      try { finish(control.work, 1).batch.dispose(); } finally { control.work.dispose(); }
    });
    assert.ok(total > 0);
    for (let stop = 1; stop <= total; stop++) for (const mode of ['dispose', 'stale', 'reenter']) {
      let calls = 0, current = true; const fixture = prepared('ordinary', () => current);
      await acquiredOwners(acquired => disposalLog(released => withMethod(prototype, key, original => function (...args) {
        const result = original.apply(this, args);
        if (++calls === stop) {
          if (mode === 'dispose') fixture.work.dispose();
          else if (mode === 'stale') current = false;
          else assert.throws(() => fixture.work.step(1), invalidState);
        }
        return result;
      }, () => {
        try {
          if (mode === 'reenter') finish(fixture.work, 1).batch.dispose();
          else assert.throws(() => finish(fixture.work, 1), mode === 'stale' ? { name: 'AbortError' } : aborted);
          const expected = acquired(); assert.equal(released.size, expected.size);
          for (const owner of expected) assert.equal(released.get(owner), 1);
        } finally { fixture.work.dispose(); }
      })));
    }
  });
}

test('preparation never runs constructor identity rows, lazy color fills or full object bounds', () => {
  const fixture = prepared('pickBoundary'); let matrixWrites = 0, value;
  withMethod(InstancedMesh.prototype, 'setMatrixAt', original => function (...args) { matrixWrites++; return original.apply(this, args); }, () =>
    withMethod(InstancedMesh.prototype, 'setColorAt', original => function (...args) { assert.ok(this.instanceColor); return original.apply(this, args); }, () =>
      withMethod(InstancedMesh.prototype, 'computeBoundingSphere', () => function () { assert.fail('object bounds must use the row cursor'); }, () => {
        try {
          for (let calls = 0; calls < 10000; calls++) {
            matrixWrites = 0; const step = fixture.work.step(1);
            // Mesh's superclass count assignment is not the InstancedMesh capacity. Actual native
            // identity-loop writes would occur in a construction step, where initialized rows=0.
            assert.ok(matrixWrites <= 2 * (step.initializedNodes + step.initializedEdges));
            if (step.done) { value = step.value; break; }
          }
          assert.ok(value); for (const mesh of meshList(value.resources)) mesh.onBeforeRender();
        } finally { value?.batch.dispose(); fixture.work.dispose(); }
      })));
});

test('initial row paint uses direct palette lookup without copying or enumerating the palette', () => {
  const fixture = prepared(); fixture.work.dispose();
  const palette = new Proxy(fixture.presentation.style.palette, { get(target, key) {
    assert.ok(key === 'length' || typeof key === 'string' && /^\d+$/.test(key), 'initialization must only read palette rows');
    return Reflect.get(target, key);
  }, ownKeys() { assert.fail('initialization must not enumerate the palette'); } });
  const presentation = { ...fixture.presentation, style: { ...fixture.presentation.style, palette } };
  const work = createGraphOrdinaryBatchWork(fixture.data, presentation);
  try { finish(work, 1).batch.dispose(); } finally { work.dispose(); }
});

test('prepared initialization uses scalar writes without bulk typed-array copies or fills', () => {
  const fixture = prepared('pickBoundary');
  const forbidden = () => function () { assert.fail('prepared rows must not use bulk typed-array writes'); };
  withMethod(Float32Array.prototype, 'set', forbidden, () => withMethod(Float32Array.prototype, 'fill', forbidden, () => {
    try { finish(fixture.work, 1).batch.dispose(); } finally { fixture.work.dispose(); }
  }));
});

test('native submission markers and retirement survive revoked semantic inputs', () => {
  const fixture = prepared(); fixture.work.dispose();
  const semantic = [Proxy.revocable(fixture.data, {}), Proxy.revocable(fixture.presentation.style, {}), Proxy.revocable(fixture.presentation.state, {})];
  const presentation = Proxy.revocable({ ...fixture.presentation, style: semantic[1].proxy, state: semantic[2].proxy }, {});
  semantic.push(presentation);
  const work = createGraphOrdinaryBatchWork(semantic[0].proxy, presentation.proxy);
  let value;
  try {
    value = finish(work, 1);
    const meshes = meshList(value.resources);
    const flags = ['nodeSubmitted', 'nodePickSubmitted', 'edgeSubmitted', 'edgePickSubmitted'];
    assert.deepEqual(Object.keys(value.resources).sort(), ['nodes', 'nodePick', 'edges', 'edgePick', ...flags, 'disposed'].sort());
    const before = meshes.map(mesh => [bytes(mesh.instanceMatrix.array).toString('hex'), bytes(mesh.instanceColor.array).toString('hex'), sphere(mesh.boundingSphere)]);
    value.batch.quiesce(); work.dispose(); for (const proxy of semantic) proxy.revoke();
    for (const [index, mesh] of meshes.entries()) {
      mesh.onBeforeRender();
      for (let flag = 0; flag < 4; flag++) assert.equal(value.resources[flags[flag]], flag <= index);
    }
    assert.deepEqual(meshes.map(mesh => [bytes(mesh.instanceMatrix.array).toString('hex'), bytes(mesh.instanceColor.array).toString('hex'), sphere(mesh.boundingSphere)]), before);
    disposeGraphOrdinaryResources(value.resources); assert.equal(value.resources.disposed, true);
  } finally { value?.batch.dispose(); work.dispose(); }
});

test('resource-only retirement attempts every owner despite failures and quiesce prevents updates', () => {
  const fixture = prepared(), value = finish(fixture.work); install(fixture, value);
  const meshes = meshList(value.resources), owners = [...meshes, ...meshes.map(mesh => mesh.material), meshes[0].geometry, meshes[2].geometry];
  value.batch.quiesce();
  const versions = meshes.map(mesh => [mesh.instanceMatrix.version, mesh.instanceColor.version]);
  const payloads = meshes.map(mesh => [bytes(mesh.instanceMatrix.array).toString('hex'), bytes(mesh.instanceColor.array).toString('hex'), sphere(mesh.boundingSphere)]);
  value.batch.updateTransforms({ ...fixture.view, width: 900 }, fixture.data.positions, 99); value.batch.paint(fixture.view.style, fixture.presentation.state);
  assert.deepEqual(meshes.map(mesh => [mesh.instanceMatrix.version, mesh.instanceColor.version]), versions);
  assert.deepEqual(meshes.map(mesh => [bytes(mesh.instanceMatrix.array).toString('hex'), bytes(mesh.instanceColor.array).toString('hex'), sphere(mesh.boundingSphere)]), payloads);
  const failure = new Error('retirement failed');
  disposalLog(released => {
    assert.throws(() => disposeGraphOrdinaryResources(value.resources), error => error === failure);
    assert.equal(value.resources.disposed, true); assert.equal(released.size, owners.length);
    for (const owner of owners) assert.equal(released.get(owner), 1);
    assert.equal(fixture.view.world.children.length + fixture.view.pickWorld.children.length, 0);
    disposeGraphOrdinaryResources(value.resources); value.batch.dispose(); fixture.work.dispose();
    for (const owner of owners) assert.equal(released.get(owner), 1);
  }, failure);
});

test('parent-removal failures do not skip any ordinary native release', () => {
  const fixture = prepared(), value = finish(fixture.work); install(fixture, value);
  const failure = new Error('parent removal failed');
  try {
    withMethod(Mesh.prototype, 'removeFromParent', original => function () { original.call(this); throw failure; }, () => disposalLog(released => {
      assert.throws(() => disposeGraphOrdinaryResources(value.resources), error => error === failure);
      assert.equal(released.size, 10); for (const count of released.values()) assert.equal(count, 1);
      assert.equal(fixture.view.world.children.length + fixture.view.pickWorld.children.length, 0);
    }));
  } finally { value.batch.dispose(); fixture.work.dispose(); }
});
