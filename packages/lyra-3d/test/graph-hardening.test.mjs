import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { BufferGeometry, Color, Group, InstancedMesh, Mesh, MeshBasicMaterial, Scene, Texture } from 'three';
import { createGraphEngine } from '../dist/graph/engine.js';
import { admitGraphDecorations, createGraphDecorations } from '../dist/graph/decorations.js';
import { admitGraphSpatialAppearance } from '../dist/graph/spatial-appearance.js';
import { createGraphSpatialEdges, graphSpatialEdgeFragment } from '../dist/graph/spatial-edges.js';
import { accumulateSpatialCurveExtrema } from '../dist/graph/graph-fit.js';
import { graphSpatialEdgeVertexChunk, spatialCurvePoint } from '../dist/graph/spatial-paths.js';
import * as storage from '../dist/graph/node-mesh-storage.js';
import { DEFAULT_ORBIT_CAMERA, projectOrbitPoint } from '../dist/core/orbit.js';
import { resolveLyra3dStyle } from '../dist/core/style.js';
import { triangleMesh } from './graph-node-mesh-fixtures.mjs';
import { pointerEvent } from './fake-browser.mjs';

const emptyState = () => ({ selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 });
const data = (extra = {}) => ({ nodeCount: 2, positions: new Float32Array([-10, 0, 0, 10, 0, 0]), pinned: new Uint8Array(2),
  source: new Uint32Array([0]), target: new Uint32Array([1]), ...extra });
function fakeViewport(extra = {}) {
  const canvas = new EventTarget();
  Object.assign(canvas, { setPointerCapture() {}, hasPointerCapture() { return false; }, releasePointerCapture() {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) });
  return { canvas, world: new Group(), pickWorld: new Group(), scene: new Scene(), width: 640, height: 480,
    orbit: DEFAULT_ORBIT_CAMERA, style: resolveLyra3dStyle(), lost: false, disposed: false,
    setStyle(value) { this.style = resolveLyra3dStyle(value); }, setOrbit(value) { this.orbit = value; },
    project(point) { return projectOrbitPoint(point, this.orbit, this); },
    invalidate() {}, onFrame() { return () => {}; }, pickAt() { return null; },
    resize(w, h) { this.width = w; this.height = h; }, dispose() { this.disposed = true; }, ...extra };
}
function harness(viewport = fakeViewport(), services = {}) {
  const jobs = [], lost = [];
  let callbacks;
  const host = { hover() {}, pick() {}, camera() {}, lost: (reason, detail) => lost.push([reason, detail]), restored() {} };
  const engine = createGraphEngine({ ...services, viewport(_container, value) { callbacks = value; return viewport; }, task(options) {
    const job = { options, stopped: false, updates: [], mode: 'main-thread', stop() { this.stopped = true; }, update(value) { this.updates.push(value); } };
    jobs.push(job); return job;
  } });
  return { engine, viewport, jobs, host, lost, callbacks: () => callbacks };
}
/** Replaces every host callback with a recorder and returns the calls made from then on. */
function observed(host) {
  const reached = [];
  for (const name of ['hover', 'pick', 'camera', 'lost', 'restored']) host[name] = () => { reached.push(name); };
  return reached;
}
function notifyAll(callbacks) { callbacks.hover(0); callbacks.pick(0, {}); callbacks.camera(DEFAULT_ORBIT_CAMERA); callbacks.lost('error'); callbacks.restored(); }
const abortError = () => { const error = new Error('Glow setup was superseded'); error.name = 'AbortError'; return error; };

test('a superseded glow setup during mount keeps the engine mounted and starts layout', async () => {
  for (const error of [abortError(), vm.runInNewContext('Object.assign(new Error("superseded"), { name: "AbortError" })')]) {
    const viewport = fakeViewport({ setGlow: () => Promise.reject(error) });
    const { engine, jobs, host } = harness(viewport);
    engine.setData(data(), 0); await engine.setGlow(true);
    await engine.mount({}, host);
    assert.equal(viewport.disposed, false);
    assert.equal(jobs.length, 1);
    assert.deepEqual(engine.positionOf(1), { x: 10, y: 0, z: 0 });
    engine.dispose(); assert.equal(viewport.disposed, true);
  }
});

test('mount does not clobber a concurrent setData layout started while awaiting setGlow', async () => {
  let resolveGlow;
  const viewport = fakeViewport({ setGlow: () => new Promise(resolve => { resolveGlow = resolve; }) });
  const { engine, jobs, host } = harness(viewport);
  engine.setData(data(), 0);
  await engine.setGlow(true);
  const mounting = engine.mount({}, host);
  assert.equal(typeof resolveGlow, 'function');
  assert.equal(jobs.length, 0);
  engine.setData(data({ positions: new Float32Array([-30, 0, 0, 30, 0, 0]) }), 1);
  assert.equal(jobs.length, 1);
  jobs[0].options.onOutput({ positions: new Float32Array([-35, 0, 0, 35, 0, 0]), epoch: 0 }, true);
  resolveGlow();
  await mounting;
  assert.equal(jobs.length, 1, 'mount must not restart a replacement graph layout');
  assert.equal(jobs[0].stopped, false);
  assert.deepEqual(engine.positionOf(0), { x: -35, y: 0, z: 0 });
  engine.dispose();
});

test('mount does not clobber a concurrent setPins layout started while awaiting setGlow', async () => {
  let resolveGlow;
  const viewport = fakeViewport({ setGlow: () => new Promise(resolve => { resolveGlow = resolve; }) });
  const { engine, jobs, host } = harness(viewport);
  engine.setData(data(), 0);
  await engine.setGlow(true);
  const mounting = engine.mount({}, host);
  engine.setPins({ indices: new Uint32Array([0]), positions: new Float32Array([4, 5, 6]), pinned: new Uint8Array([1]) });
  assert.equal(jobs.length, 1);
  resolveGlow();
  await mounting;
  assert.equal(jobs.length, 1, 'mount must not restart a layout started by setPins');
  assert.equal(jobs[0].stopped, false);
  assert.deepEqual(engine.positionOf(0), { x: 4, y: 5, z: 6 });
  engine.dispose();
});

test('a context loss during pending mount glow still resumes layout upon restoration', async () => {
  let rejectGlow;
  const viewport = fakeViewport({ setGlow: () => new Promise((_resolve, reject) => { rejectGlow = reject; }) });
  const { engine, jobs, host, callbacks } = harness(viewport);
  engine.setData(data(), 0);
  await engine.setGlow(true);
  const mounting = engine.mount({}, host);
  viewport.lost = true;
  callbacks().lost('context-lost');
  rejectGlow(abortError());
  await mounting;
  assert.equal(jobs.length, 0, 'layout waits while context is lost');
  viewport.lost = false;
  callbacks().restored();
  assert.equal(jobs.length, 1, 'layout starts once the lost context restores');
  engine.dispose();
});

test('a genuine glow failure still rejects mount and releases the host', async () => {
  const viewport = fakeViewport({ setGlow: () => Promise.reject(new Error('Glow module is unavailable')) });
  const { engine, host, callbacks } = harness(viewport);
  const reached = observed(host);
  engine.setData(data(), 0); await engine.setGlow(true);
  await assert.rejects(engine.mount({}, host), /unavailable/);
  assert.equal(viewport.disposed, true);
  notifyAll(callbacks());
  assert.deepEqual(reached, [], 'a failed mount keeps no reference to the host');
});

test('a viewport factory that throws releases the host', async () => {
  let callbacks;
  const engine = createGraphEngine({ viewport(_container, value) { callbacks = value; throw new Error('No viewport'); } });
  const { host } = harness(); const reached = observed(host);
  await assert.rejects(engine.mount({}, host), /No viewport/);
  notifyAll(callbacks);
  assert.deepEqual(reached, []);
  engine.dispose();
});

test('a mount retired by a synchronous label canvas disposal creates no observer and adopts no decorations', async () => {
  let created = 0, observed = 0, engine;
  class Observer { constructor() { created++; } observe() { observed++; } disconnect() {} }
  const viewport = fakeViewport();
  ({ engine } = harness(viewport, { labelCanvas() { engine.dispose(); return { width: 1, height: 1, getContext: () => null }; } }));
  engine.setData(data({ labels: ['a', 'b'], directed: new Uint8Array([1]) }), 0);
  await engine.mount({ ownerDocument: { defaultView: { IntersectionObserver: Observer } } }, harness().host);
  assert.deepEqual({ created, observed }, { created: 0, observed: 0 });
  assert.equal(viewport.world.children.length, 0, 'no decoration mesh outlives the disposed mount');
  assert.equal(viewport.pickWorld.children.length, 0);
});

test('pin transactions read fields once and ignore reentrant disposal or replacement', async () => {
  const { engine, jobs, host } = harness();
  engine.setData(data(), 0); await engine.mount({}, host);
  const update = { positions: new Float32Array([1, 2, 3]), pinned: new Uint8Array([1]) };
  Object.defineProperty(update, 'indices', { get() { engine.dispose(); return new Uint32Array([0]); } });
  assert.doesNotThrow(() => engine.setPins(update));
  assert.equal(engine.positionOf(0), null);

  const second = harness();
  second.engine.setData(data(), 0); await second.engine.mount({}, second.host);
  const replacement = { positions: new Float32Array([4, 5, 6]), pinned: new Uint8Array([1]) };
  Object.defineProperty(replacement, 'indices', { get() { second.engine.setData(data({ positions: new Float32Array([-20, 0, 0, 20, 0, 0]) }), 1); return new Uint32Array([0]); } });
  second.engine.setPins(replacement);
  assert.deepEqual(second.engine.positionOf(0), { x: -20, y: 0, z: 0 }, 'the replacement graph keeps its own coordinates');
  assert.equal(second.jobs.at(-1).updates.length, 0);
  assert.throws(() => second.engine.setPins(null), TypeError);
  second.engine.dispose(); assert.equal(jobs[0].stopped, true);
});

test('a pin transaction inside a presentation replacement is refused and cancels that replacement', async () => {
  for (const spatial of [false, true]) {
    let engine, refusal, armed = false;
    const harnessed = harness(fakeViewport(), { labelCanvas() {
      if (armed) try { engine.setPins({ indices: new Uint32Array([0]), positions: new Float32Array([1, 2, 3]), pinned: new Uint8Array([1]) }); } catch (error) { refusal = error; }
      return { width: 1, height: 1, getContext: () => null };
    } });
    ({ engine } = harnessed);
    const extra = { labels: ['a', 'b'], ...(spatial ? { spatialAppearance: {} } : {}) };
    engine.setData(data(extra), 0); await engine.mount({}, harnessed.host);
    armed = true;
    if (spatial) engine.setAppearance({ labels: ['c', 'd'] });
    else engine.setData(data({ ...extra, positions: new Float32Array([-20, 0, 0, 20, 0, 0]) }), 1);
    assert.equal(refusal?.name, 'AbortError');
    assert.deepEqual(engine.positionOf(0), { x: -10, y: 0, z: 0 }, 'neither the pin nor the cancelled replacement applies');
    armed = false;
    // The cancelled revision was not consumed.
    engine.setData(data({ ...extra, positions: new Float32Array([-30, 0, 0, 30, 0, 0]) }), 1);
    assert.deepEqual(engine.positionOf(0), { x: -30, y: 0, z: 0 });
    engine.dispose();
  }
});

test('a pin transaction reads each of its fields exactly once', async () => {
  const { engine, host } = harness();
  engine.setData(data(), 0); await engine.mount({}, host);
  const reads = { indices: 0, positions: 0, pinned: 0 }, values = { indices: new Uint32Array([0]), positions: new Float32Array([1, 2, 3]), pinned: new Uint8Array([1]) };
  const update = {};
  for (const name of Object.keys(reads)) Object.defineProperty(update, name, { get() { return ++reads[name] === 1 ? values[name] : undefined; } });
  engine.setPins(update);
  assert.deepEqual(reads, { indices: 1, positions: 1, pinned: 1 });
  assert.deepEqual(engine.positionOf(0), { x: 1, y: 2, z: 3 });
  engine.dispose();
});

test('node drags map a transformed canvas into layout pixels', async () => {
  const dragged = async (scaleX, scaleY) => {
    const picks = [], viewport = fakeViewport({ pickScene: new Scene(), pickAt(x, y) { picks.push([x, y]); return 0; } });
    viewport.canvas.getBoundingClientRect = () => ({ left: 100, top: 50, width: 640 * scaleX, height: 480 * scaleY });
    const { engine, host } = harness(viewport);
    engine.setData(data(), 0); await engine.mount({}, host);
    const send = (type, x, y) => viewport.canvas.dispatchEvent(pointerEvent(type, { clientX: 100 + x * scaleX, clientY: 50 + y * scaleY, button: 0, isPrimary: true, pointerId: 1 }));
    send('pointerdown', 300, 240); send('pointermove', 340, 220); send('pointerup', 340, 220);
    const position = engine.positionOf(0); engine.dispose();
    return { picks, position };
  };
  const plain = await dragged(1, 1), scaled = await dragged(0.5, 2);
  assert.deepEqual(plain.picks, [[300, 240]]);
  assert.notEqual(plain.position.x, -10);
  assert.deepEqual(scaled, plain);
});

test('the engine keeps its own style copy and never re-reads the caller object at mount', async () => {
  const { engine, viewport, host } = harness();
  let passed; const setStyle = viewport.setStyle; viewport.setStyle = function (value) { passed = value; return setStyle.call(this, value); };
  engine.setData(data(), 0);
  const palette = ['#00ff00'], target = { accent: '#ff0000', palette };
  let armed = false;
  engine.setStyle(new Proxy(target, { getOwnPropertyDescriptor(source, key) { if (armed) engine.dispose(); return Reflect.getOwnPropertyDescriptor(source, key); } }));
  armed = true; target.accent = '#0000ff'; palette[0] = '#000000';
  await engine.mount({}, host);
  assert.equal(viewport.disposed, false);
  assert.ok(Object.isFrozen(passed));
  assert.deepEqual([viewport.style.accent.r, viewport.style.accent.b, viewport.style.palette[0].g], [1, 0, 1]);
  // A style whose inspection disposes the engine is not applied.
  passed = undefined;
  engine.setStyle(new Proxy({}, { getOwnPropertyDescriptor() { engine.dispose(); return undefined; } }));
  assert.equal(passed, undefined); assert.equal(viewport.disposed, true);
});

test('layout frames of the wrong shape stop layout and keep the rendered positions', async () => {
  const { engine, jobs, host, lost } = harness();
  engine.setData(data(), 0); await engine.mount({}, host);
  jobs[0].options.onOutput({ positions: new Float32Array(0), epoch: 0 }, false);
  assert.deepEqual(engine.positionOf(0), { x: -10, y: 0, z: 0 });
  assert.equal(jobs[0].stopped, true); assert.deepEqual(lost.map(([reason]) => reason), ['error']);
  engine.dispose();
});

test('storage budget refusals carry an own data reason of budget', () => {
  const error = storage.graphStorageBudgetError('Graph custom replacement storage exceeds its budget');
  assert.ok(error instanceof RangeError);
  assert.deepEqual(Object.getOwnPropertyDescriptor(error, 'reason'), { value: 'budget', writable: true, enumerable: true, configurable: true });
});

test('a scene texture beyond countable storage refuses a custom replacement with a budget reason', async () => {
  const viewport = fakeViewport({ pickScene: new Scene() });
  const { engine, host } = harness(viewport);
  engine.setData(data({ spatialAppearance: {} }), 0); await engine.mount({}, host);
  const texture = new Texture(); texture.image = { width: 1e9, height: 1e9 };
  viewport.scene.add(new Mesh(new BufferGeometry(), new MeshBasicMaterial({ map: texture })));
  assert.throws(() => engine.setNodeMeshes([triangleMesh(), null]), error => {
    assert.ok(error instanceof RangeError); assert.match(error.message, /supported range/);
    assert.deepEqual(Object.getOwnPropertyDescriptor(error, 'reason'), { value: 'budget', writable: true, enumerable: true, configurable: true });
    return true;
  });
  assert.deepEqual(engine.positionOf(0), { x: -10, y: 0, z: 0 });
  engine.dispose();
});

test('a restored context resumes only a layout the loss interrupted', async () => {
  const settled = harness();
  settled.engine.setData(data(), 0); await settled.engine.mount({}, settled.host);
  settled.jobs[0].options.onOutput({ positions: new Float32Array([-11, 0, 0, 11, 0, 0]), epoch: 0 }, true);
  settled.viewport.lost = true; settled.callbacks().lost('context-lost');
  settled.viewport.lost = false; settled.callbacks().restored();
  assert.equal(settled.jobs.length, 1, 'a converged layout stays where it settled');
  assert.deepEqual(settled.engine.positionOf(0), { x: -11, y: 0, z: 0 });
  settled.engine.dispose();

  const running = harness();
  running.engine.setData(data(), 0); await running.engine.mount({}, running.host);
  running.jobs[0].options.onOutput({ positions: new Float32Array([-11, 0, 0, 11, 0, 0]), epoch: 0 }, false);
  running.viewport.lost = true; running.callbacks().lost('context-lost');
  running.viewport.lost = false; running.callbacks().restored();
  assert.equal(running.jobs.length, 2, 'an interrupted layout resumes');
  running.engine.dispose();
});

test('fit before mounting uses the pending style point size for world-unit glyphs', () => {
  const fitted = (pointSize) => {
    const engine = createGraphEngine();
    engine.setData(data({ positions: new Float32Array([-1, 0, 0, 1, 0, 0]), pinned: new Uint8Array([1, 1]), spatialAppearance: { sizeUnits: 'world' } }), 0);
    if (pointSize !== undefined) engine.setStyle({ pointSize });
    const camera = engine.fit(0); engine.dispose(); return camera.distance;
  };
  assert.ok(fitted(400) > fitted() * 10, 'a 400-unit glyph frames wider than the default point size');
});

test('decoration admission reads each field once and never follows label iterators', () => {
  const labels = ['a', 'b'];
  labels[Symbol.iterator] = function* () { for (;;) yield ''; };
  const admitted = admitGraphDecorations({ labels }, 2, 0);
  assert.deepEqual(admitted.labels, ['a', 'b']);
  let reads = 0;
  const input = {};
  Object.defineProperty(input, 'withEdgeLabels', { get() { reads++; return reads === 1 ? true : 'yes'; } });
  assert.equal(admitGraphDecorations(input, 0, 0).withEdgeLabels, true);
  assert.equal(reads, 1);
});

test('dash admission copies each pattern by index once and ignores custom iterators', () => {
  const rows = [[4, 4]];
  rows[Symbol.iterator] = function* () { for (;;) yield [1]; };
  let reads = 0;
  const pattern = [2, 2];
  Object.defineProperty(pattern, 0, { get() { reads++; return reads === 1 ? 3 : Number.NaN; } });
  const admitted = admitGraphSpatialAppearance({ edgeDashes: [rows[0], pattern] }, 2, 2);
  assert.deepEqual(admitted.edgeDashes, [[4, 4], [3, 2]]);
  assert.equal(reads, 1);
  assert.ok(Object.isFrozen(admitted.edgeDashes[1]));
  const looping = [[4, 4]];
  looping[Symbol.iterator] = function* () { for (;;) yield [1]; };
  assert.deepEqual(admitGraphSpatialAppearance({ edgeDashes: looping }, 2, 1).edgeDashes, [[4, 4]]);
});

test('decoration construction failure detaches and releases every native owner', () => {
  const viewport = { world: new Group(), pickWorld: new Group(), scene: new Scene(), width: 640, height: 480,
    orbit: DEFAULT_ORBIT_CAMERA, style: resolveLyra3dStyle(), project(point) { return projectOrbitPoint(point, this.orbit, this); } };
  const canvas = { width: 300, height: 150, getContext() { return { setTransform() {}, clearRect() {}, fillText() {} }; } };
  const graph = { nodeCount: 2, source: new Uint32Array([0]), target: new Uint32Array([1]),
    ...admitGraphDecorations({ labels: ['a', 'b'], directed: new Uint8Array([1]), particlesPerEdge: 1 }, 2, 1) };
  // A failing scene attachment happens after every mesh, texture and canvas exists.
  viewport.scene.add = () => { throw new Error('synthetic attachment failure'); };
  assert.throws(() => createGraphDecorations(viewport, graph, () => canvas), /synthetic attachment failure/);
  assert.equal(viewport.world.children.length, 0); assert.equal(viewport.pickWorld.children.length, 0);
  assert.deepEqual([canvas.width, canvas.height], [1, 1], 'the label canvas backing is released');
});

test('decoration labels draw only enabled label classes', () => {
  const viewport = { world: new Group(), pickWorld: new Group(), scene: new Scene(), width: 640, height: 480,
    orbit: DEFAULT_ORBIT_CAMERA, style: resolveLyra3dStyle(), project(point) { return projectOrbitPoint(point, this.orbit, this); } };
  const drawn = [];
  const context = { setTransform() {}, clearRect() {}, fillText(text) { drawn.push(text); }, strokeText() {}, measureText: () => ({ width: 20 }) };
  const canvas = { width: 1, height: 1, getContext: () => context };
  const nodes = 8, edges = 3;
  const graph = {
    nodeCount: nodes,
    source: new Uint32Array([0, 1, 2]),
    target: new Uint32Array([1, 2, 3]),
    ...admitGraphDecorations({
      labels: Array.from({ length: nodes }, (_, i) => `n${i}`),
      edgeLabels: Array.from({ length: edges }, (_, i) => `e${i}`),
      nodeLabels: 'none',
      withEdgeLabels: true,
    }, nodes, edges),
  };
  const decorations = createGraphDecorations(viewport, graph, () => canvas);
  try {
    const positions = new Float32Array(nodes * 3);
    for (let i = 0; i < nodes; i++) positions[i * 3] = (i - 4) * 20;
    const positionOf = (row) => ({ x: positions[row * 3], y: positions[row * 3 + 1], z: positions[row * 3 + 2] });
    decorations.update({ positionOf, state: emptyState(), fittedDistance: 500, time: 0, revision: 0 });
    assert.deepEqual(drawn, ['e0', 'e1', 'e2']);
  } finally {
    decorations.dispose();
  }
});

test('focused spatial edges paint the focus color with the emphasized stroke width', () => {
  const style = resolveLyra3dStyle({ accent: '#ff8000', focus: '#00c0ff' });
  const view = { width: 640, height: 480, orbit: DEFAULT_ORBIT_CAMERA, style, project(point) { return projectOrbitPoint(point, this.orbit, this); } };
  const positions = new Float32Array([0, 0, 0, 80, 0, 0]);
  const point = (row) => ({ x: positions[row * 3], y: positions[row * 3 + 1], z: positions[row * 3 + 2] });
  const graph = { nodeCount: 2, source: new Uint32Array([0]), target: new Uint32Array([1]), spatialAppearance: { edgeWidths: new Float32Array([2]) } };
  const paint = (state) => {
    const batch = createGraphSpatialEdges(graph); batch.update(view, point, state);
    const geometry = batch.mesh.geometry, color = geometry.getAttribute('edgeColor');
    const result = { width: geometry.getAttribute('stroke').getX(0), color: [color.getX(0), color.getY(0), color.getZ(0)] };
    batch.dispose(); return result;
  };
  const resting = paint(emptyState()), focused = paint({ ...emptyState(), focus: 2 }), selected = paint({ ...emptyState(), selected: new Set([2]) });
  assert.equal(focused.width, resting.width + 2);
  assert.notDeepEqual(focused.color, resting.color);
  assert.notDeepEqual(focused.color, selected.color, 'focus paint is distinct from selection paint');
});

test('the dash atlas row reaches the fragment stage as a rounded flat value', () => {
  assert.match(graphSpatialEdgeVertexChunk, /flat varying float patternRow;/);
  assert.match(graphSpatialEdgeFragment, /flat varying float patternRow;/);
  assert.match(graphSpatialEdgeFragment, /floor\(patternRow\+0\.5\)\*64\.0/);
  assert.doesNotMatch(graphSpatialEdgeFragment, /pattern\.x/);

  // Exercise the Z-smallest curve axis branch in both spatialCurvePoint and accumulateSpatialCurveExtrema.
  const mid = spatialCurvePoint({ x: 0, y: 0, z: 0 }, { x: 10, y: 10, z: 1 }, 0.5, 0.5);
  assert.ok(Number.isFinite(mid.x) && Number.isFinite(mid.y) && Number.isFinite(mid.z));
  const extent = new Float64Array([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
  accumulateSpatialCurveExtrema(0, 0, 0, 10, 10, 1, 0.5, extent);
  assert.ok(extent[0] <= extent[3] && extent[1] <= extent[4]);
});

test('scene storage accounting includes InstancedMesh instance attributes', async () => {
  const instanced = new InstancedMesh(new BufferGeometry(), new MeshBasicMaterial(), 1);
  instanced.setColorAt(0, new Color(1, 0, 0));
  const recorded = [];
  for (const extra of [[], [instanced]]) {
    const viewport = fakeViewport({ pickScene: new Scene() });
    const { engine, host } = harness(viewport, { storage: entry => recorded.push(entry) });
    engine.setData(data({ spatialAppearance: {} }), 0); await engine.mount({}, host);
    if (extra.length) viewport.scene.add(...extra);
    engine.setNodeMeshes([triangleMesh(), null]);
    engine.dispose();
  }
  assert.equal(recorded.length, 2);
  const [without, withMesh] = recorded, bytes = instanced.instanceMatrix.array.byteLength + instanced.instanceColor.array.byteLength;
  assert.deepEqual(['previousGpuAttributeBytes', 'previousCpuBytes'].map(key => withMesh[key] - without[key]), [bytes, bytes]);
  instanced.geometry.dispose(); instanced.material.dispose(); instanced.dispose();
});
