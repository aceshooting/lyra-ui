import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Points, PointsMaterial } from 'three';
import { createModelEngine } from '../dist/model/engine.js';
import { createLyra3dViewport } from '../dist/core/viewport.js';
import { installFakeBrowser } from './fake-browser.mjs';
import { pcdFixture } from './fixtures/model-prepared-binary.mjs';
import { waitUntil } from './wait-until.mjs';

const OBJ = new TextEncoder().encode('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n');
const geometryOf = positions => new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3));
const asParsed = object => ({ object, bounds: new Box3().setFromObject(object), vertices: 3, indices: 0, dispose() {} });
const quiet = { hover() {}, pick() {}, camera() {}, lost() {} };
function setup(t, services = {}) {
  const browser = installFakeBrowser(); const engine = createModelEngine(services);
  t.after(() => { try { engine.dispose(); } finally { browser.restore(); } });
  return { browser, engine };
}

test('point clouds with authored colors outside the displayable range still install', async t => {
  const geometry = geometryOf([1, 2, 3]).setAttribute('color', new Float32BufferAttribute([4, -1, 0.5], 3));
  const { browser, engine } = setup(t, { parse: async () => asParsed(new Points(geometry, new PointsMaterial({ vertexColors: true }))) });
  const lost = []; await engine.mount(browser.container, { ...quiet, lost: (...value) => lost.push(value) });
  engine.setData({ bytes: OBJ, format: 'obj' }, 1);
  await waitUntil(() => engine.positionOf(0) !== null || lost.length > 0, 'the cloud to settle');
  assert.deepEqual(lost, []); assert.deepEqual(engine.positionOf(0), { x: 1, y: 2, z: 3 });
});

test('empty drawables are not items and a parent item is centred on its own geometry', async t => {
  const root = new Group(), parent = new Mesh(geometryOf([0, 0, 0, 2, 0, 0, 0, 2, 0]), new MeshBasicMaterial());
  const child = new Mesh(geometryOf([0, 0, 0, 2, 0, 0, 0, 2, 0]), new MeshBasicMaterial()); child.position.x = 100;
  root.add(new Mesh(geometryOf([]), new MeshBasicMaterial()), parent); parent.add(child);
  const { browser, engine } = setup(t, { parse: async () => asParsed(root) });
  await engine.mount(browser.container, quiet); engine.setData({ bytes: OBJ, format: 'obj' }, 1);
  await waitUntil(() => engine.positionOf(0) !== null, 'the model to install');
  assert.deepEqual([0, 1, 2].map(item => engine.positionOf(item)), [{ x: 1, y: 1, z: 0 }, { x: 101, y: 1, z: 0 }, null]);
});

test('an empty PCD cloud replaces the previous model through both load paths', async t => {
  const { browser, engine } = setup(t); const lost = [], progress = [];
  await engine.mount(browser.container, { ...quiet, lost: (...value) => lost.push(value), progress: value => progress.push(value) });
  let revision = 0;
  for (const variant of ['ascii', 'binary']) for (const rgb of ['F', 'U']) {
    const bytes = pcdFixture({ variant, fields: [['x', 'F'], ['y', 'F'], ['z', 'F'], ['rgb', rgb]], points: [] }).input.input.bytes;
    await engine.setDataAsync({ bytes, format: 'pcd' }, ++revision);
    engine.setData({ bytes, format: 'pcd' }, ++revision);
    await waitUntil(() => progress.length === revision || lost.length > 0, 'the empty cloud to settle');
    assert.deepEqual(lost, []); assert.equal(engine.positionOf(0), null);
  }
});

test('caller data that disposes the engine or advances the revision cannot install stale work', async t => {
  let parses = 0; const { engine } = setup(t, { parse: async () => { parses++; return new Promise(() => {}); } });
  const outer = { format: 'obj', get bytes() { engine.setData({ bytes: OBJ, format: 'obj' }, 5); return OBJ; } };
  assert.throws(() => engine.setData(outer, 3), RangeError);
  assert.throws(() => engine.setData({ bytes: OBJ, format: 'obj' }, 5), RangeError); assert.equal(parses, 1);
  engine.setData({ format: 'obj', get bytes() { engine.dispose(); return OBJ; } }, 6); assert.equal(parses, 1);
});

test('a throwing progress listener reports no model failure, whether it runs at load or at mount', async t => {
  for (const early of [false, true]) {
    const { browser, engine } = setup(t); const lost = []; let notified = 0;
    const host = { ...quiet, lost: (...value) => lost.push(value), progress() { notified++; throw new Error('listener failed'); } };
    if (early) { engine.setData({ bytes: OBJ, format: 'obj' }, 1); await new Promise(resolve => setTimeout(resolve, 50)); await engine.mount(browser.container, host); }
    else { await engine.mount(browser.container, host); engine.setData({ bytes: OBJ, format: 'obj' }, 1); }
    await waitUntil(() => notified > 0, 'the notification'); await new Promise(resolve => setTimeout(resolve, 10));
    assert.deepEqual(lost, []); assert.notEqual(engine.positionOf(0), null);
    engine.dispose(); browser.restore();
  }
});

test('a failed mount can be retried', async t => {
  let attempts = 0;
  const { browser, engine } = setup(t, { viewport: (...args) => { if (++attempts === 1) throw new Error('no context'); return createLyra3dViewport(...args); } });
  await assert.rejects(engine.mount(browser.container, quiet), /no context/);
  await engine.mount(browser.container, quiet); assert.equal(attempts, 2);
  await assert.rejects(engine.mount(browser.container, quiet), /twice/);
});

test('style and state are copied, so later caller mutations do nothing', async t => {
  let viewport, invalidations = 0;
  const { browser, engine } = setup(t, { parse: async () => asParsed(new Mesh(geometryOf([0, 0, 0, 2, 0, 0, 0, 2, 0]), new MeshBasicMaterial())),
    viewport: (...args) => { viewport = createLyra3dViewport(...args); const invalidate = viewport.invalidate; viewport.invalidate = () => { invalidations++; invalidate(); }; return viewport; } });
  const style = { accent: '#ff0000', palette: ['#00ff00'] };
  engine.setStyle(style); style.accent = '#0000ff'; style.palette[0] = '#000000';
  await engine.mount(browser.container, quiet);
  assert.deepEqual([viewport.style.accent.r, viewport.style.accent.b, viewport.style.palette[0].g], [1, 0, 1]);
  engine.setData({ bytes: OBJ, format: 'obj' }, 1);
  await waitUntil(() => engine.positionOf(0) !== null, 'the model to install');
  let extra = 0;
  const state = { selected: new Set([0]), dimmed: new Set(), hover: -1, focus: -1, get unrelated() { extra++; return {}; } };
  engine.setState(state); const before = invalidations;
  engine.setState(state);
  assert.equal(extra, 0, 'only the four state fields are read'); assert.ok(invalidations > before, 'an equal state still draws a frame');
  let passed = 0; const apply = viewport.setStyle; viewport.setStyle = value => { passed++; return apply(value); };
  engine.setStyle(new Proxy({}, { getOwnPropertyDescriptor() { engine.dispose(); return undefined; } }));
  assert.equal(passed, 0);
});
