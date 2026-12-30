import assert from 'node:assert/strict';
import test from 'node:test';
import { Group } from 'three';
import { createGraphEngine } from '../dist/graph/engine.js';
import { createGraphTaskKernel } from './graph-synchronous-fixture.mjs';
import { DEFAULT_ORBIT_CAMERA, projectOrbitPoint } from '../dist/core/orbit.js';
import { resolveLyra3dStyle } from '../dist/core/style.js';

const data = () => ({ nodeCount: 2, positions: new Float32Array([-10, 0, 0, 10, 0, 0]), pinned: new Uint8Array(2), source: new Uint32Array([0]), target: new Uint32Array([1]) });
function harness(services = {}) {
  const jobs = [];
  const events = [];
  const canvas = new EventTarget();
  const captures = new Set();
  Object.assign(canvas, { setPointerCapture: (id) => captures.add(id), hasPointerCapture: (id) => captures.has(id), releasePointerCapture: (id) => captures.delete(id), getBoundingClientRect: () => ({ left: 0, top: 0 }) });
  const viewport = {
    canvas, world: new Group(), pickWorld: new Group(), scene: new Group(), width: 640, height: 480,
    orbit: DEFAULT_ORBIT_CAMERA, style: resolveLyra3dStyle(), lost: false, disposed: false,
    setStyle(value) { this.style = resolveLyra3dStyle(value); },
    setOrbit(value) { this.orbit = value; },
    project(point) { return projectOrbitPoint(point, this.orbit, this); },
    invalidate() {}, onFrame(callback) { this.tick = callback; return () => { this.tick = undefined; }; }, pickAt() { return 0; },
    resize(w, h) { this.width = w; this.height = h; }, dispose() { this.disposed = true; },
  };
  const host = { hover() {}, pick() {}, camera(value) { events.push(value); }, lost() {} };
  const engine = createGraphEngine({ ...services, viewport: () => viewport, task(options) {
    const job = { options, stopped: false, updates: [], mode: 'main-thread', stop() { this.stopped = true; }, update(value) { this.updates.push(value); } };
    jobs.push(job); return job;
  } });
  return { engine, viewport, jobs, host, events };
}

test('graph replacement disposes retired resources and ignores late layout outputs', async () => {
  const { engine, viewport, jobs, host } = harness();
  engine.setData(data(), 0); await engine.mount({}, host);
  assert.equal(viewport.world.children.length, 2);
  assert.equal(viewport.pickWorld.children.length, 2);
  let disposed = 0;
  viewport.world.children[0].geometry.addEventListener('dispose', () => disposed++);
  const old = jobs[0];
  engine.setData(data(), 1);
  assert.equal(old.stopped, true); assert.equal(disposed, 1);
  old.options.onOutput({ positions: new Float32Array(6).fill(90), epoch: 0 }, false);
  assert.deepEqual(engine.positionOf(0), { x: -10, y: 0, z: 0 });
  jobs[1].options.onOutput({ positions: new Float32Array([1, 2, 3, 4, 5, 6]), epoch: 0 }, false);
  assert.deepEqual(engine.positionOf(0), { x: 1, y: 2, z: 3 });
  engine.dispose(); engine.dispose();
  assert.equal(jobs[1].stopped, true); assert.equal(viewport.disposed, true);
  assert.equal(viewport.world.children.length, 0);
  jobs[1].options.onOutput({ positions: new Float32Array(6), epoch: 0 }, false);
  assert.equal(engine.positionOf(0), null);
});

test('pin epochs discard queued pre-pin frames; invalid updates and revisions are atomic', async () => {
  const { engine, jobs, host } = harness();
  engine.setData(data(), 0); await engine.mount({}, host);
  const pin = { indices: new Uint32Array([0]), positions: new Float32Array([7, 8, 9]), pinned: new Uint8Array([1]) };
  engine.setPins(pin); pin.positions.fill(0);
  assert.equal(jobs[0].updates[0].update.positions[0], 7);
  jobs[0].options.onOutput({ positions: new Float32Array(6), epoch: 0 }, false);
  assert.deepEqual(engine.positionOf(0), { x: 7, y: 8, z: 9 });
  assert.throws(() => engine.setPins({ ...pin, indices: new Uint32Array([5]) }));
  assert.throws(() => engine.setPins({ indices: new Uint32Array([0, 0]), positions: new Float32Array(6), pinned: new Uint8Array(2) }));
  assert.throws(() => engine.setPins({ ...pin, positions: new Float32Array([NaN, 0, 0]) }));
  assert.throws(() => engine.setData(data(), 0));
  assert.equal(jobs.length, 1);
  assert.deepEqual(engine.positionOf(0), { x: 7, y: 8, z: 9 });
  engine.dispose();
});

test('camera commands remain silent and instance colors reflect owned selection state', async () => {
  const { engine, viewport, host, events } = harness();
  engine.setData(data(), 0); await engine.mount({}, host);
  const before = viewport.world.children[0].instanceColor.array.slice();
  const selected = new Set([0]);
  engine.setState({ selected, dimmed: new Set(), hover: -1, focus: -1 }); selected.clear();
  assert.notDeepEqual(viewport.world.children[0].instanceColor.array, before);
  engine.setCamera({ ...DEFAULT_ORBIT_CAMERA, yaw: 1 }); engine.fit(); engine.focus(0);
  assert.equal(events.length, 0); assert.ok(engine.project(0));
  engine.dispose();
});

test('shared task adapter retains identical layout state across transferred output buffers and pin epochs', () => {
  const input = { type: 'start', data: { ...data(), pinned: new Uint8Array(2) } };
  const worker = createGraphTaskKernel(input);
  const fallback = createGraphTaskKernel(input);
  const first = worker.step();
  const received = structuredClone(first.output, { transfer: [first.output.positions.buffer] });
  assert.deepEqual(received, fallback.step().output);
  const update = { type: 'pins', update: { indices: new Uint32Array([0]), positions: new Float32Array([3, 4, 5]), pinned: new Uint8Array([1]) } };
  worker.update(update); fallback.update(update);
  const next = worker.step();
  assert.equal(next.output.epoch, 1); assert.deepEqual(next, fallback.step());
  assert.deepEqual([...next.output.positions.slice(0, 3)], [3, 4, 5]);
});

test('synchronous mount callbacks cannot resurrect a disposed engine', async () => {
  let released = 0;
  let engine;
  engine = createGraphEngine({ viewport(_container, host) {
    host.rendering({ software: false });
    return { dispose() { released++; } };
  } });
  await engine.mount({}, { hover() {}, pick() {}, camera() {}, lost() {}, rendering() { engine.dispose(); } });
  assert.equal(released, 1);
  assert.equal(engine.positionOf(0), null);
  await assert.rejects(engine.mount({}, {}));
});


test('drag moves at node depth, cancellation restores its original pin and replacement releases capture', async () => {
  const { engine, viewport, jobs, host } = harness();
  engine.setData({ ...data(), positions: new Float32Array([-10, 0, 100, 10, 0, 0]), pinned: new Uint8Array(2) }, 0);
  await engine.mount({}, host);
  const pointer = (type, x, y) => {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, { pointerId: 1, button: 0, isPrimary: true, clientX: x, clientY: y, shiftKey: false, ctrlKey: false, metaKey: false });
    viewport.canvas.dispatchEvent(event);
  };
  const before = engine.project(0);
  pointer('pointerdown', before.x, before.y);
  pointer('pointermove', before.x + 20, before.y + 10);
  const moved = engine.project(0);
  assert.ok(Math.abs(moved.x - before.x - 20) < 0.001);
  assert.ok(Math.abs(moved.y - before.y - 10) < 0.001);
  assert.equal(jobs[0].updates.at(-1).update.pinned[0], 1);
  pointer('pointercancel', before.x + 20, before.y + 10);
  assert.deepEqual(engine.positionOf(0), { x: -10, y: 0, z: 100 });
  assert.equal(jobs[0].updates.at(-1).update.pinned[0], 0);
  pointer('pointerdown', before.x, before.y);
  assert.equal(viewport.canvas.hasPointerCapture(1), true);
  engine.setData(data(), 1);
  assert.equal(viewport.canvas.hasPointerCapture(1), false);
  engine.dispose();
});


test('a press goes on when the graph is replaced before it ends, but no longer drags', async () => {
  const { engine, viewport, host } = harness();
  // Unlike browsers, the event target of Node 22 keeps a capture listener that is removed with `true`.
  const { canvas } = viewport, remove = canvas.removeEventListener;
  canvas.removeEventListener = (type, listener, capture) => remove.call(canvas, type, listener, { capture });
  const picks = []; host.pick = (item) => picks.push(item);
  let revision = 0, item = 0;
  const replace = () => engine.setData({ ...data(), pinned: new Uint8Array(2) }, revision++);
  viewport.pickAt = () => item;
  replace();
  await engine.mount({}, host);
  const start = engine.project(0);
  const pointer = (type, dx = 0) => {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, { pointerId: 1, button: 0, isPrimary: true, clientX: start.x + dx, clientY: start.y, shiftKey: false, ctrlKey: false, metaKey: false });
    viewport.canvas.dispatchEvent(event);
  };
  let reads = 0;
  canvas.getBoundingClientRect = () => { reads++; return { left: 0, top: 0 }; };
  pointer('pointerdown'); pointer('pointerup', 20);
  assert.deepEqual(picks, [], 'a distant release without a move is not a click');
  assert.equal(reads, 1, 'one measurement supplies both the pick and the drag scale');
  pointer('pointerdown'); replace(); pointer('pointerup', 20);
  assert.deepEqual(picks, [], 'the tolerance still applies after replacement');
  pointer('pointerdown'); replace(); pointer('lostpointercapture'); replace(); pointer('pointerup');
  assert.deepEqual(picks.splice(0), [0]);
  pointer('pointerdown'); replace(); item = 1; pointer('pointerup');
  assert.deepEqual(picks.splice(0), [1], 'the present item is meant');
  item = 0;
  const before = engine.positionOf(0);
  pointer('pointerdown'); replace(); pointer('pointermove', 20); pointer('pointerup', 20);
  assert.deepEqual([picks, engine.positionOf(0)], [[], before]);
  viewport.clickedItem = () => undefined;
  pointer('pointerdown'); pointer('pointerup');
  assert.deepEqual(picks, []);
  engine.dispose();
});

test('a pointer that cannot be captured still drags, releases and leaves later presses working', async () => {
  const { engine, viewport, host } = harness();
  const picks = []; host.pick = (item) => picks.push(item);
  viewport.canvas.setPointerCapture = () => { throw new DOMException('No such pointer', 'NotFoundError'); };
  engine.setData({ ...data(), pinned: new Uint8Array(2) }, 0);
  await engine.mount({}, host);
  const pointer = (type, x, y, pointerId = 1) => {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, { pointerId, button: 0, isPrimary: true, clientX: x, clientY: y, shiftKey: false, ctrlKey: false, metaKey: false });
    viewport.canvas.dispatchEvent(event);
  };
  const before = engine.project(0);
  pointer('pointerdown', before.x, before.y);
  pointer('pointermove', before.x + 20, before.y);
  assert.ok(Math.abs(engine.project(0).x - before.x - 20) < 0.001);
  pointer('pointerup', before.x + 20, before.y);
  pointer('pointerdown', before.x + 20, before.y, 2);
  pointer('pointerup', before.x + 20, before.y, 2);
  assert.deepEqual(picks, [0]);
  engine.dispose();
});

test('particle frames retain base matrices until layout, camera, size or style changes', async () => {
  const { engine, viewport, host } = harness();
  engine.setData({ ...data(), directed: new Uint8Array([1]), particlesPerEdge: 2 }, 0);
  await engine.mount({}, host);
  viewport.tick(0);
  const nodes = viewport.world.children[0];
  const arrows = viewport.world.children[2];
  const version = nodes.instanceMatrix.version;
  const arrowVersion = arrows.instanceMatrix.version;
  viewport.tick(100);
  assert.equal(nodes.instanceMatrix.version, version);
  assert.equal(arrows.instanceMatrix.version, arrowVersion);
  engine.setCamera({ ...DEFAULT_ORBIT_CAMERA, yaw: 0.5 }); viewport.tick(200);
  assert.ok(nodes.instanceMatrix.version > version);
  assert.ok(arrows.instanceMatrix.version > arrowVersion);
  const afterCamera = nodes.instanceMatrix.version;
  engine.resize(800, 600); viewport.tick(300);
  assert.ok(nodes.instanceMatrix.version > afterCamera);
  engine.dispose();
});


test('renderer coordinate admission and pin bounds are inclusive and atomic', async () => {
  const { engine, jobs, host } = harness();
  const limit = 10_000_000;
  engine.setData({ ...data(), positions: new Float32Array([-limit, 0, limit, limit, 0, -limit]) }, 0);
  await engine.mount({}, host);
  assert.deepEqual(engine.positionOf(0), { x: -limit, y: 0, z: limit });
  const before = engine.positionOf(0);
  assert.throws(() => engine.setData({ ...data(), positions: new Float32Array([limit + 1, 0, 0, 0, 0, 0]) }, 1), /world range/u);
  assert.equal(jobs.length, 1); assert.equal(jobs[0].stopped, false);
  assert.deepEqual(engine.positionOf(0), before);
  assert.throws(() => engine.setPins({ indices: new Uint32Array([0, 1]), positions: new Float32Array([1, 2, 3, -limit - 1, 0, 0]), pinned: new Uint8Array([0, 1]) }), /world range/u);
  assert.deepEqual(engine.positionOf(0), before); assert.equal(jobs[0].updates.length, 0);
  engine.setPins({ indices: new Uint32Array([0]), positions: new Float32Array([limit, -limit, limit]), pinned: new Uint8Array([1]) });
  assert.deepEqual(engine.positionOf(0), { x: limit, y: -limit, z: limit });
  engine.setData(data(), 1); assert.equal(jobs.length, 2);
  engine.dispose();
});

test('an out-of-range layout frame stops its task without exposing unrenderable positions', async () => {
  const { engine, jobs, host } = harness();
  const losses = []; host.lost = (...args) => losses.push(args);
  engine.setData(data(), 0); await engine.mount({}, host);
  jobs[0].options.onOutput({ positions: new Float32Array([10_000_001, 0, 0, 10, 0, 0]), epoch: 0 }, false);
  assert.equal(jobs[0].stopped, true); assert.equal(losses.length, 1); assert.equal(losses[0][0], 'error');
  assert.deepEqual(engine.positionOf(0), { x: -10, y: 0, z: 0 });
  jobs[0].options.onOutput({ positions: new Float32Array(6), epoch: 0 }, false);
  assert.deepEqual(engine.positionOf(0), { x: -10, y: 0, z: 0 });
  assert.equal(losses.length, 1);
  engine.setData(data(), 1); assert.equal(jobs.length, 2);
  engine.dispose();
});

test('spatial appearance preserves node/edge IDs and invalid replacements retain current resources', async () => {
  const { engine, viewport, host, jobs } = harness();
  const input = { ...data(), sizes: new Float32Array([30, 30]), directed: new Uint8Array([1]), spatialAppearance: { sizeUnits: 'world', nodeShapes: new Uint8Array([1, 2]), edgeWidths: new Float32Array([2]) } };
  engine.setData(input, 0); await engine.mount({}, host);
  const edge = viewport.pickWorld.children.find((mesh) => mesh.geometry.getAttribute('stroke'));
  const nodes = viewport.pickWorld.children.find((mesh) => mesh.geometry.getAttribute('nodeShape'));
  const composite = viewport.world.children.find((mesh) => mesh.geometry.getAttribute('payload0'));
  assert.ok(composite); assert.equal(viewport.world.children.some((mesh) => mesh.geometry.getAttribute('stroke') || mesh.geometry.getAttribute('nodeShape')), false);
  assert.ok(edge && nodes); assert.equal(edge.geometry.instanceCount, 2); assert.equal(nodes.geometry.getAttribute('nodeShape').getX(1), 2);
  const pick = viewport.pickWorld.children.find((mesh) => mesh.geometry === nodes.geometry); assert.equal(pick.renderOrder, 1);
  const old = jobs[0]; assert.throws(() => engine.setData({ ...input, spatialAppearance: { nodeShapes: new Uint8Array([4, 0]) } }, 1));
  assert.equal(old.stopped, false); assert.equal(viewport.world.children.includes(composite), true);
  engine.setState({ selected: new Set([0, 2]), dimmed: new Set(), hover: -1, focus: -1 });
  assert.equal(nodes.geometry.getAttribute('nodeFlags').getX(0), 1); assert.equal(edge.geometry.getAttribute('stroke').getX(0), 4);
  engine.setData(data(), 1); assert.equal(old.stopped, true); assert.equal(nodes.parent, null); engine.dispose();
});

test('spatial camera frames update uniforms only; positions and paint have separate invalidations', async () => {
  const { engine, viewport, host } = harness();
  engine.setData({ ...data(), directed: new Uint8Array([1]), spatialAppearance: { edgeColors: new Float32Array([1, 0, 0, 0.5]) } }, 0); await engine.mount({}, host);
  const edge = viewport.pickWorld.children.find((mesh) => mesh.geometry.getAttribute('stroke'));
  const nodes = viewport.pickWorld.children.find((mesh) => mesh.geometry.getAttribute('nodeShape'));
  const composite = viewport.world.children.find((mesh) => mesh.geometry.getAttribute('payload0'));
  const versions = () => [edge.geometry.getAttribute('edgeStart'), edge.geometry.getAttribute('stroke'), nodes.geometry.getAttribute('nodePosition'), nodes.geometry.getAttribute('nodeFill'), composite.geometry.getAttribute('payload0')].map((a) => a.version);
  viewport.tick(0); const before = versions();
  for (const camera of [{ ...DEFAULT_ORBIT_CAMERA, distance: 900 }, { ...DEFAULT_ORBIT_CAMERA, target: { x: 30, y: 0, z: 0 } }, { ...DEFAULT_ORBIT_CAMERA, yaw: 0.01 }]) {
    engine.setCamera(camera); viewport.tick(1); assert.deepEqual(versions(), before, JSON.stringify(camera));
  }
  assert.equal(composite.material.uniforms.lyraView.value.w, Math.max(0.5, 500 * 4 + 1e4));
  engine.resize(320, 200); viewport.tick(2); assert.deepEqual(versions(), before);
  assert.deepEqual(composite.material.uniforms.viewWindow.value.toArray(), [0, 0, 320, 200]);
  engine.setCamera({ ...DEFAULT_ORBIT_CAMERA, yaw: 1 }); viewport.tick(3);
  assert.deepEqual(versions().slice(0, 4), before.slice(0, 4)); assert.ok(versions()[4] > before[4], 'translucent strokes re-sort after a material turn');
  const turned = versions();
  const fill = nodes.geometry.getAttribute('nodeFill').array.slice();
  const stroke = edge.geometry.getAttribute('stroke').array.slice();
  engine.setPins({ indices: new Uint32Array([0]), positions: new Float32Array([7, 8, 9]), pinned: new Uint8Array([1]) }); viewport.tick(4);
  const moved = versions();
  for (const index of [0, 2, 4]) assert.ok(moved[index] > turned[index], 'pinning uploads endpoints, node positions and composite positions');
  for (const index of [1, 3]) assert.equal(moved[index], turned[index], 'position changes leave stroke and fill uploads intact');
  assert.deepEqual(Array.from(nodes.geometry.getAttribute('nodePosition').array), [7, 8, 9, 10, 0, 0]);
  assert.deepEqual(Array.from(edge.geometry.getAttribute('edgeStart').array), [7, 8, 9, 7, 8, 9]);
  assert.deepEqual(nodes.geometry.getAttribute('nodeFill').array, fill);
  assert.deepEqual(edge.geometry.getAttribute('stroke').array, stroke);
  const payload = composite.geometry.getAttribute('payload0'), kind = composite.geometry.getAttribute('payload4');
  const drawnNode = Array.from({ length: composite.geometry.instanceCount }, (_, row) => row)
    .find(row => kind.getW(row) >= 0 && payload.getX(row) === 7 && payload.getY(row) === 8 && payload.getZ(row) === 9);
  assert.notEqual(drawnNode, undefined, 'the final draw payload contains the pinned node');
  const flags = nodes.geometry.getAttribute('nodeFlags'), drawFlags = composite.geometry.getAttribute('payload1');
  const flagVersion = flags.version, drawFlagVersion = drawFlags.version;
  const pinned = versions(); engine.setState({ selected: new Set([0]), dimmed: new Set(), hover: -1, focus: -1 });
  assert.deepEqual(versions(), pinned, 'selection preserves geometry, endpoints, stroke and base fill');
  assert.ok(flags.version > flagVersion); assert.deepEqual([flags.getX(0), flags.getX(1)], [1, 0]);
  assert.ok(drawFlags.version > drawFlagVersion); assert.equal(drawFlags.getY(drawnNode), 1, 'the selected ring flag reaches the final draw payload');
  assert.deepEqual(nodes.geometry.getAttribute('nodeFill').array, fill);
  engine.dispose();
});

test('appearance transactions preserve positions, pins, task, revision and selection', async () => {
  const { engine, viewport, host, jobs } = harness();
  engine.setData({ ...data(), spatialAppearance: { nodeShapes: new Uint8Array([0, 0]) } }, 0); await engine.mount({}, host);
  engine.setPins({ indices: new Uint32Array([0]), positions: new Float32Array([7, 8, 9]), pinned: new Uint8Array([1]) });
  engine.setState({ selected: new Set([0]), dimmed: new Set(), hover: -1, focus: -1 });
  const job = jobs[0], old = viewport.world.children[0]; let disposed = 0; old.geometry.addEventListener('dispose', () => disposed++);
  engine.setAppearance({ spatialAppearance: { nodeShapes: new Uint8Array([2, 1]) }, nodeLabels: 'none' });
  assert.deepEqual(engine.positionOf(0), { x: 7, y: 8, z: 9 }); assert.equal(jobs.length, 1); assert.equal(job.stopped, false); assert.equal(disposed, 1);
  const nodes = viewport.pickWorld.children.find((mesh) => mesh.geometry.hasAttribute('nodeShape'));
  assert.equal(nodes.geometry.getAttribute('nodeShape').getX(0), 2); assert.equal(nodes.geometry.getAttribute('nodeFlags').getX(0), 1);
  assert.throws(() => engine.setAppearance({ positions: new Float32Array(6) }), /appearance/);
  assert.throws(() => engine.setAppearance({ spatialAppearance: { nodeShapes: new Uint8Array([3, 0]) } }));
  assert.equal(viewport.pickWorld.children.includes(nodes), true); assert.equal(job.stopped, false);
  engine.setData(data(), 1); assert.equal(job.stopped, true); engine.dispose();
});

test('over-budget curved appearance is rejected before scene or revision replacement', () => {
  const { engine } = harness();
  const count = 117648;
  const input = { ...data(), source: new Uint32Array(count), target: new Uint32Array(count).fill(1), directed: new Uint8Array(count).fill(1), spatialAppearance: {} };
  engine.setData(input, 0);
  const curved = { edgeCurvatures: new Float32Array(count).fill(0.5) };
  assert.throws(() => engine.setAppearance({ spatialAppearance: curved }), /primitive limit/);
  assert.deepEqual(engine.positionOf(0), { x: -10, y: 0, z: 0 });
  assert.throws(() => engine.setData({ ...input, spatialAppearance: curved }, 1), /primitive limit/);
  engine.setData(data(), 1); engine.dispose();
});

test('curvature replacement reserves strokes and preserves the active transaction state', async () => {
  const { engine, viewport, host, jobs, events } = harness();
  const edgeMesh = () => viewport.pickWorld.children.find(mesh => mesh.geometry.hasAttribute('edgePath'));
  engine.setData({ ...data(), directed: new Uint8Array([1]), spatialAppearance: {} }, 0); await engine.mount({}, host);
  engine.setPins({ indices: new Uint32Array([0]), positions: new Float32Array([7, 8, 9]), pinned: new Uint8Array([1]) });
  engine.setState({ selected: new Set([2]), dimmed: new Set(), hover: -1, focus: -1 });
  const job = jobs[0], camera = viewport.orbit, eventCount = events.length;
  assert.equal(edgeMesh().geometry.instanceCount, 2);
  const curvature = new Float32Array([0.5]);
  engine.setAppearance({ spatialAppearance: { edgeCurvatures: curvature } }); curvature[0] = 0;
  assert.equal(edgeMesh().geometry.instanceCount, 17);
  assert.equal(edgeMesh().geometry.getAttribute('edgeCurvature').getX(0), 0.5);
  engine.setAppearance({ nodeLabels: 'none' });
  assert.equal(edgeMesh().geometry.instanceCount, 17, 'omitting the appearance object retains curvature');
  assert.deepEqual(engine.positionOf(0), { x: 7, y: 8, z: 9 });
  assert.equal(jobs.length, 1); assert.equal(job.stopped, false); assert.equal(viewport.orbit, camera); assert.equal(events.length, eventCount);
  assert.equal(edgeMesh().geometry.getAttribute('stroke').getX(0), viewport.style.lineWidth + 2);
  const accepted = edgeMesh();
  assert.throws(() => engine.setData({ ...data(), spatialAppearance: { edgeCurvatures: new Float32Array([NaN]) } }, 1));
  assert.throws(() => engine.setAppearance({ spatialAppearance: { edgeCurvatures: new Float32Array([Infinity]) } }));
  assert.equal(edgeMesh(), accepted); assert.equal(job.stopped, false);
  engine.setAppearance({ spatialAppearance: {} });
  assert.equal(edgeMesh().geometry.instanceCount, 2, 'replacing the whole appearance clears curvature');
  engine.setData(data(), 1); assert.equal(job.stopped, true); engine.dispose();
});

test('appearance resource failure retains the prior scene and accepts a later retry', async () => {
  const canvas = new EventTarget(); const view = { canvas, world: new Group(), pickWorld: new Group(), scene: new Group(), width: 640, height: 480, orbit: DEFAULT_ORBIT_CAMERA, style: resolveLyra3dStyle(),
    setStyle(v) { this.style = resolveLyra3dStyle(v); }, setOrbit(v) { this.orbit = v; }, project(p) { return projectOrbitPoint(p, this.orbit, this); }, invalidate() {}, onFrame() { return () => {}; }, dispose() {} };
  const engine = createGraphEngine({ viewport: () => view, task: () => ({ stop() {}, update() {}, mode: 'main-thread' }), labelCanvas() { throw new Error('label resource failed'); } });
  engine.setData({ ...data(), spatialAppearance: {} }, 0); await engine.mount({}, { hover() {}, pick() {}, camera() {}, lost() {} });
  const original = view.world.children[0]; let disposed = 0; original.geometry.addEventListener('dispose', () => disposed++);
  assert.throws(() => engine.setAppearance({ labels: ['a', 'b'] }), /label resource failed/);
  assert.equal(view.world.children[0], original); assert.equal(disposed, 0); assert.deepEqual(engine.positionOf(0), { x: -10, y: 0, z: 0 });
  engine.setAppearance({ nodeLabels: 'none', spatialAppearance: { nodeShapes: new Uint8Array([1, 1]) } });
  assert.equal(disposed, 1); engine.dispose();
});

test('appearance replacement retains an active drag and its cancel pin restoration', async () => {
  const { engine, viewport, jobs, host } = harness();
  engine.setData({ ...data(), pinned: new Uint8Array(2), spatialAppearance: {} }, 0); await engine.mount({}, host);
  const pointer = (type, x, y) => { const event = new Event(type, { cancelable: true }); Object.assign(event, { pointerId: 1, button: 0, isPrimary: true, clientX: x, clientY: y, shiftKey: false }); viewport.canvas.dispatchEvent(event); };
  const start = engine.project(0); pointer('pointerdown', start.x, start.y); pointer('pointermove', start.x + 20, start.y);
  const moved = engine.positionOf(0); engine.setAppearance({ spatialAppearance: { nodeShapes: new Uint8Array([1, 2]) } });
  assert.deepEqual(engine.positionOf(0), moved); assert.equal(viewport.canvas.hasPointerCapture(1), true); assert.equal(jobs.length, 1);
  pointer('pointermove', start.x + 40, start.y); assert.ok(engine.positionOf(0).x > moved.x);
  pointer('pointercancel', start.x + 40, start.y); assert.deepEqual(engine.positionOf(0), { x: -10, y: 0, z: 0 });
  assert.equal(jobs[0].updates.at(-1).update.pinned[0], 0); engine.dispose();
});

test('appearance admission cannot overwrite reentrant disposal or newer topology before mount', () => {
  const first = harness(); first.engine.setData({ ...data(), spatialAppearance: {} }, 0);
  first.engine.setAppearance(new Proxy({}, { ownKeys() { first.engine.dispose(); return []; } }));
  assert.equal(first.engine.positionOf(0), null);
  const second = harness(); second.engine.setData({ ...data(), spatialAppearance: {} }, 0);
  const appearance = Object.defineProperty({}, 'nodeShapes', { get() { second.engine.setData({ ...data(), positions: new Float32Array([99, 0, 0, 10, 0, 0]), spatialAppearance: {} }, 1); return new Uint8Array([2, 2]); } });
  second.engine.setAppearance({ spatialAppearance: appearance });
  assert.equal(second.engine.positionOf(0).x, 99);
  second.engine.setData({ ...data(), spatialAppearance: {} }, 2); assert.equal(second.engine.positionOf(0).x, -10); second.engine.dispose();
});


test('appearance resource callbacks cannot resurrect a disposed engine', async () => {
  let engine;
  const fixture = harness({ labelCanvas() { engine.dispose(); return { getContext() { return null; } }; } }); engine = fixture.engine;
  engine.setData({ ...data(), spatialAppearance: {} }, 0); await engine.mount({}, fixture.host);
  engine.setAppearance({ labels: ['a', 'b'] });
  assert.equal(engine.positionOf(0), null); assert.equal(fixture.viewport.world.children.length, 0); assert.equal(fixture.viewport.pickWorld.children.length, 0);
  assert.equal(fixture.jobs[0].stopped, true);
});


test('appearance replacement without label objects does not add an undefined scene child', async (t) => {
  const errors = [];
  t.mock.method(console, 'error', (...args) => { errors.push(args.map(String).join(' ')); });
  const { engine, viewport, host, jobs } = harness();
  try {
    engine.setData({ ...data(), spatialAppearance: {} }, 0); await engine.mount({}, host);
    const before = engine.positionOf(0), task = jobs[0];
    assert.equal(viewport.scene.children.length, 0);
    for (const nodeLabels of ['none', 'always', 'none']) {
      engine.setAppearance({ nodeLabels, spatialAppearance: { nodeShapes: new Uint8Array([1, 2]) } });
      assert.equal(viewport.scene.children.length, 0);
      assert.deepEqual(engine.positionOf(0), before);
      assert.equal(jobs.length, 1); assert.equal(jobs[0], task); assert.equal(task.stopped, false);
      assert.equal(viewport.world.children.length > 0, true);
    }
    assert.deepEqual(errors, []);
  } finally { engine.dispose(); }
});

test('graph admission copies once, supports cross-realm arrays, rejects resizable buffers and rolls back ordinary build failures', async () => {
  const vm = await import('node:vm');
  let failLabel = false;
  const { engine, viewport, host, jobs } = harness({
    labelCanvas() {
      if (failLabel) throw new Error('ordinary label failure');
      return { width: 0, height: 0, getContext: () => null };
    },
  });
  const foreignSource = vm.runInNewContext('new Uint32Array([0])');
  const foreignTarget = vm.runInNewContext('new Uint32Array([1])');
  const foreignPos = vm.runInNewContext('new Float32Array([-10, 0, 0, 10, 0, 0])');
  const foreignPins = vm.runInNewContext('new Uint8Array([0, 0])');
  const foreignSizes = vm.runInNewContext('new Float32Array([6, 8])');
  const foreignCats = vm.runInNewContext('new Uint16Array([0, 1])');
  let sizeReads = 0, catReads = 0;
  engine.setData({
    nodeCount: 2, source: foreignSource, target: foreignTarget, positions: foreignPos, pinned: foreignPins,
    get sizes() { sizeReads += 1; return sizeReads === 1 ? foreignSizes : new Float32Array([-1, -1]); },
    get categories() { catReads += 1; return catReads === 1 ? foreignCats : new Uint16Array([0]); },
  }, 0);
  assert.equal(sizeReads, 1); assert.equal(catReads, 1);
  await engine.mount({}, host);
  const originalMesh = viewport.world.children[0];
  const resizable = new ArrayBuffer(32, { maxByteLength: 64 });
  assert.throws(() => engine.setData({ ...data(), source: new Uint32Array(resizable, 0, 1) }, 1), RangeError);
  assert.throws(() => engine.setData({ ...data(), positions: new Float32Array(resizable, 0, 6) }, 1), TypeError);
  assert.throws(() => engine.setData({ ...data(), sizes: new Float32Array(resizable, 0, 2) }, 1), RangeError);
  assert.throws(() => engine.setData({ ...data(), categories: new Uint16Array(resizable, 0, 2) }, 1), RangeError);
  assert.throws(() => engine.setPins({ indices: new Uint32Array(resizable, 0, 1), positions: new Float32Array([0, 0, 0]), pinned: new Uint8Array([1]) }), RangeError);
  failLabel = true;
  assert.throws(() => engine.setData({ ...data(), positions: new Float32Array([50, 0, 0, 60, 0, 0]), labels: ['A', 'B'] }, 1), /ordinary label failure/);
  assert.equal(viewport.world.children[0], originalMesh);
  assert.deepEqual(engine.positionOf(0), { x: -10, y: 0, z: 0 });
  assert.equal(jobs[0].stopped, false);
  failLabel = false;
  engine.setData({ ...data(), positions: new Float32Array([50, 0, 0, 60, 0, 0]), labels: ['A', 'B'] }, 1);
  assert.deepEqual(engine.positionOf(0), { x: 50, y: 0, z: 0 });
  engine.dispose();
});

test('graph reducedMotion skips intermediate layout frames, Shift-pan bypasses drag, world bounds clamp drag, and context loss cancels drag', async () => {
  const { engine, viewport, host, jobs } = harness();
  engine.resize(800, 600);
  engine.setStyle({ reducedMotion: true });
  engine.setData({ ...data(), positions: new Float32Array([-10, 0, 0, 10, 0, 0]) }, 0);
  let observerCallback;
  let disconnected = 0;
  class FakeObserver {
    constructor(cb) { observerCallback = cb; }
    observe() {}
    disconnect() { disconnected += 1; }
  }
  const container = { ownerDocument: { defaultView: { IntersectionObserver: FakeObserver } } };
  await engine.mount(container, host);
  assert.equal(viewport.width, 800); assert.equal(viewport.height, 600);
  // Intermediate frame skipped under reducedMotion; settled frame applied.
  jobs[0].options.onOutput({ positions: new Float32Array([1, 2, 3, 4, 5, 6]), epoch: 0 }, false);
  assert.deepEqual(engine.positionOf(0), { x: -10, y: 0, z: 0 });
  jobs[0].options.onOutput({ positions: new Float32Array([1, 2, 3, 4, 5, 6]), epoch: 0 }, true);
  assert.deepEqual(engine.positionOf(0), { x: 1, y: 2, z: 3 });

  // Shift+pointerdown passes through to viewport pan without starting a node drag.
  const pointer = (type, x, y, extra = {}) => {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, { pointerId: 1, button: 0, isPrimary: true, clientX: x, clientY: y, shiftKey: false, ctrlKey: false, metaKey: false, ...extra });
    viewport.canvas.dispatchEvent(event);
  };
  const projected = engine.project(0);
  pointer('pointerdown', projected.x, projected.y, { shiftKey: true });
  assert.equal(viewport.canvas.hasPointerCapture(1), false);

  // Mid-drag context loss cancels drag, restores original position & pin, and releases capture.
  pointer('pointerdown', projected.x, projected.y);
  pointer('pointermove', projected.x + 25, projected.y + 15);
  assert.notDeepEqual(engine.positionOf(0), { x: 1, y: 2, z: 3 });
  assert.equal(viewport.canvas.hasPointerCapture(1), true);
  viewport.canvas.dispatchEvent(new Event('webglcontextlost'));
  assert.deepEqual(engine.positionOf(0), { x: 1, y: 2, z: 3 });
  assert.equal(viewport.canvas.hasPointerCapture(1), false);
  assert.equal(jobs[0].updates.at(-1).update.pinned[0], 0);

  // Dragging past the world limit preserves the last accepted position without throwing.
  engine.setPins({ indices: new Uint32Array([0]), positions: new Float32Array([9_999_999, 0, 0]), pinned: new Uint8Array([0]) });
  viewport.setOrbit({ ...DEFAULT_ORBIT_CAMERA, distance: 5000, target: { x: 9_999_000, y: 0, z: 0 } });
  const nearEdge = engine.project(0);
  pointer('pointerdown', nearEdge.x, nearEdge.y);
  assert.doesNotThrow(() => pointer('pointermove', nearEdge.x + 200, nearEdge.y));
  assert.equal(engine.positionOf(0).x, 9_999_999);
  pointer('pointerup', nearEdge.x + 200, nearEdge.y);

  // Off-screen visibility pauses particle invalidation and resumes on re-entry.
  let invalidations = 0;
  viewport.invalidate = () => { invalidations += 1; };
  engine.setData({ ...data(), particlesPerEdge: 2 }, 1);
  engine.setStyle({ reducedMotion: false });
  invalidations = 0;
  observerCallback([{ isIntersecting: false }]);
  viewport.tick(100);
  assert.equal(invalidations, 0);
  observerCallback([]);
  observerCallback([{ isIntersecting: true }]);
  assert.ok(invalidations >= 1);
  engine.dispose();
  assert.equal(disconnected, 1);
});

test('graph mount cleans up viewport and observers if setup throws after viewport creation', async () => {
  const { viewport, host } = harness();
  let unframed = 0, disconnected = 0;
  viewport.onFrame = () => () => { unframed += 1; };
  class ThrowingObserver {
    observe() { throw new Error('graph observer failed'); }
    disconnect() { disconnected += 1; }
  }
  const container = { ownerDocument: { defaultView: { IntersectionObserver: ThrowingObserver } } };
  const engine = createGraphEngine({ viewport: () => viewport });
  engine.setData(data(), 0);
  await assert.rejects(() => engine.mount(container, host), /graph observer failed/);
  assert.equal(viewport.disposed, true);
  assert.equal(unframed, 1);
  assert.equal(disconnected, 1);
  engine.dispose();
});
