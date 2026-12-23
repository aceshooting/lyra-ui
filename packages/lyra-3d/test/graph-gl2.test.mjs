import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { staticModuleSpecifiers } from '../../lyra-ui/scripts/module-specifiers.mjs';
import {
  EdgeDataTexture,
  GL2_ITEMS_PER_ROW,
  GL2_STATE_SELECTED,
  GL2_TEX_WIDTH,
  Gl2LabelGrid,
  Gl2Picker,
  Gl2TextWidthCache,
  NodeDataTexture,
  buildOrbitViewProj,
  createEngine,
  decodeGl2PickPixel,
  packEdgeFlags,
  packRgb24,
} from '../dist/graph-gl2/index.js';
import { projectOrbitPoint } from '../dist/core/orbit.js';
import { installFakeBrowser, pointerEvent, wheelEvent } from './fake-browser.mjs';

const packageRoot = fileURLToPath(new URL('../', import.meta.url));

test('graph-gl2 has zero transitive imports of three in its entire dist graph', () => {
  const visited = new Set();
  const walk = (absPath) => {
    if (visited.has(absPath)) return;
    visited.add(absPath);
    const source = readFileSync(absPath, 'utf8');
    for (const specifier of staticModuleSpecifiers(absPath, source)) {
      assert.ok(specifier !== 'three' && !specifier.startsWith('three/'), `Unexpected three import in ${absPath}: ${specifier}`);
      if (specifier.startsWith('.')) {
        walk(path.resolve(path.dirname(absPath), specifier));
      }
    }
  };
  walk(path.join(packageRoot, 'dist/graph-gl2/index.js'));
  assert.ok(visited.size >= 6, 'visited all graph-gl2 modules');
});

test('NodeDataTexture and EdgeDataTexture use dirty-row texSubImage2D without full re-upload', (t) => {
  const browser = installFakeBrowser();
  t.after(() => browser.restore());
  const gl = browser.container.ownerDocument?.createElement('canvas').getContext('webgl2')
    ?? globalThis.document.createElement('canvas').getContext('webgl2');

  const nodes = new NodeDataTexture();
  nodes.resize(GL2_ITEMS_PER_ROW * 2 + 5);
  assert.equal(nodes.rows, 3);
  nodes.setNode(0, 10, 20, 30, 8, packRgb24(1, 0, 0), 1, 0, false, 0);
  nodes.sync(gl, 0);
  assert.equal(gl.state.callsOf('texImage2D').length, 1);
  assert.equal(gl.state.callsOf('texSubImage2D').length, 0);

  // Updating a node in row 1 uploads ONLY row 1 via texSubImage2D.
  nodes.setPosition(GL2_ITEMS_PER_ROW + 3, 50, 60, 70);
  assert.deepEqual(nodes.dirtyRowSpan(), { minRow: 1, maxRow: 1 });
  nodes.sync(gl, 0);
  const subCalls = gl.state.callsOf('texSubImage2D');
  assert.equal(subCalls.length, 1);
  assert.equal(subCalls[0][4], 1, 'yoffset is row 1');
  assert.equal(subCalls[0][5], GL2_TEX_WIDTH);
  assert.equal(subCalls[0][6], 1, 'only 1 row uploaded');

  // EdgeDataTexture stays clean when nodes move.
  const edges = new EdgeDataTexture();
  edges.resize(4);
  edges.setEdge(0, 0, 1, 2, packEdgeFlags(true, false, 4, 2), packRgb24(0, 0, 1), 1, 0.25, GL2_STATE_SELECTED);
  edges.sync(gl, 1);
  const beforeEdgeSub = gl.state.callsOf('texSubImage2D').length;
  nodes.setPosition(0, 99, 88, 77);
  nodes.sync(gl, 0);
  edges.sync(gl, 1);
  assert.equal(gl.state.callsOf('texSubImage2D').length, beforeEdgeSub + 1, 'only NodeDataTexture uploaded, zero edge rebuild');

  nodes.dispose(gl);
  edges.dispose(gl);
});

test('buildOrbitViewProj matches projectOrbitPoint across yaw, pitch, target and distance', () => {
  const camera = { yaw: 0.45, pitch: -0.3, distance: 420, target: { x: 25, y: -15, z: 10 } };
  const width = 640;
  const height = 480;
  const m = buildOrbitViewProj(camera, width, height);
  for (const point of [
    { x: -70, y: 0, z: 0 },
    { x: 70, y: 40, z: -30 },
    { x: 25, y: -15, z: 10 },
    { x: 10, y: 80, z: 120 },
  ]) {
    const projected = projectOrbitPoint(point, camera, { width, height });
    assert.ok(projected);
    const clipX = m[0] * point.x + m[4] * point.y + m[8] * point.z + m[12];
    const clipY = m[1] * point.x + m[5] * point.y + m[9] * point.z + m[13];
    const clipW = m[3] * point.x + m[7] * point.y + m[11] * point.z + m[15];
    const screenX = ((clipX / clipW) * 0.5 + 0.5) * width;
    const screenY = (0.5 - (clipY / clipW) * 0.5) * height;
    assert.ok(Math.abs(screenX - projected.x) < 1e-3, `x mismatch ${screenX} vs ${projected.x}`);
    assert.ok(Math.abs(screenY - projected.y) < 1e-3, `y mismatch ${screenY} vs ${projected.y}`);
  }
});

test('Gl2TextWidthCache enforces bounded LRU eviction and Gl2LabelGrid prioritizes selected/focused', () => {
  let measures = 0;
  const ctx = { measureText: (text) => { measures++; return { width: text.length * 7 }; } };
  const cache = new Gl2TextWidthCache(3);
  assert.equal(cache.measure(ctx, '12px sans', 'a'), 7);
  assert.equal(cache.measure(ctx, '12px sans', 'ab'), 14);
  assert.equal(cache.measure(ctx, '12px sans', 'abc'), 21);
  // Touch 'a' so 'ab' becomes LRU.
  assert.equal(cache.measure(ctx, '12px sans', 'a'), 7);
  assert.equal(measures, 3);
  assert.equal(cache.measure(ctx, '12px sans', 'abcd'), 28);
  assert.equal(cache.size, 3);
  // 'a' should still hit, 'ab' was evicted.
  cache.measure(ctx, '12px sans', 'a');
  assert.equal(measures, 4);
  cache.measure(ctx, '12px sans', 'ab');
  assert.equal(measures, 5);

  const grid = new Gl2LabelGrid(128);
  grid.insert({ index: 0, x: 50, y: 50, radiusPx: 8, text: 'Low', priority: 10, dimmed: false });
  grid.insert({ index: 1, x: 60, y: 60, radiusPx: 8, text: 'Selected', priority: 1_000_000, dimmed: false });
  grid.insert({ index: 2, x: 70, y: 70, radiusPx: 8, text: 'Medium', priority: 500, dimmed: false });
  const winners = grid.collect(2, 10);
  assert.deepEqual(winners.map((w) => w.text), ['Selected', 'Medium']);
});

test('Gl2Picker uses downsized FBO, caches until dirty, and runs non-blocking async PBO/fenceSync hover', (t) => {
  const browser = installFakeBrowser({ pixel: [0, 0, 5, 255] });
  t.after(() => browser.restore());
  const gl = globalThis.document.createElement('canvas').getContext('webgl2');
  // Provide sync + PBO readback behavior on fake GL.
  gl.clientWaitSync = () => gl.ALREADY_SIGNALED;
  gl.getBufferSubData = (_target, _offset, dst) => { dst.set([0, 0, 5, 255]); };

  const picker = new Gl2Picker();
  let passes = 0;
  const hit1 = picker.pickSync(gl, 100, 50, 400, 300, 2, () => { passes++; });
  assert.equal(hit1, 4, 'pick id 5 decodes to item index 4');
  assert.equal(picker.pickWidth, 400, 'ceil(400 * 2 / 2) = 400');
  assert.equal(picker.pickHeight, 300, 'ceil(300 * 2 / 2) = 300');
  assert.equal(passes, 1);

  // Second pick with unchanged camera/topology reuses persistent FBO (0 extra render passes).
  const hit2 = picker.pickSync(gl, 120, 60, 400, 300, 2, () => { passes++; });
  assert.equal(hit2, 4);
  assert.equal(passes, 1);

  // Async PBO hover queues without blocking and resolves via pollAsyncHover.
  const req = picker.requestAsyncHover(gl, 120, 60, 400, 300, 2, () => { passes++; });
  assert.equal(req.queued, true);
  assert.equal(picker.hasPendingHover(), true);
  assert.equal(picker.pollAsyncHover(gl), 4);
  assert.equal(picker.hasPendingHover(), false);
  assert.equal(decodeGl2PickPixel(new Uint8Array([0, 0, 0, 0])), null);
  picker.dispose(gl);
});

test('graph-gl2 engine renders in 2 drawElementsInstanced calls, handles pins/state/camera/context-loss', async (t) => {
  const browser = installFakeBrowser({ pixel: [0, 0, 1, 255], context2d: true });
  t.after(() => browser.restore());
  const engine = createEngine();
  const events = { hover: [], pick: [], camera: [], lost: [], restored: 0 };
  await engine.mount(browser.container, {
    hover: (item) => events.hover.push(item),
    pick: (item, mods) => events.pick.push({ item, mods }),
    camera: (cam) => events.camera.push(cam),
    lost: (reason) => events.lost.push(reason),
    restored: () => { events.restored += 1; },
  });
  engine.resize(400, 300);
  engine.setData({
    nodeCount: 3,
    positions: new Float32Array([-50, 0, 0, 50, 0, 0, 0, 50, 0]),
    sizes: new Float32Array([20, 20, 20]),
    source: new Uint32Array([0, 1]),
    target: new Uint32Array([1, 2]),
    directed: new Uint8Array([1, 0]),
    labels: ['Alpha', 'Beta', 'Gamma'],
    nodeLabels: 'always',
    spatialAppearance: {
      sizeUnits: 'world',
      nodeShapes: new Uint8Array([0, 1, 2]),
      nodeColors: new Float32Array([1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1]),
      edgeColors: new Float32Array([0.5, 0.5, 0.5, 1, 0.5, 0.5, 0.5, 1]),
      edgeWidths: new Float32Array([2, 2]),
    },
  }, 1);
  engine.fit();
  browser.flushFrames();

  const drawCalls = browser.gl.callsOf('drawElementsInstanced');
  assert.equal(drawCalls.length, 2, 'exactly 2 instanced draw calls (1 edges + 1 nodes)');
  assert.equal(drawCalls[0][5], 2, '2 edge instances');
  assert.equal(drawCalls[1][5], 3, '3 node instances');

  // setPins updates position without edge rebuild and updates positionOf.
  engine.setPins({
    indices: new Uint32Array([0]),
    positions: new Float32Array([-90, 10, 0]),
    pinned: new Uint8Array([1]),
  });
  assert.deepEqual(engine.positionOf(0), { x: -90, y: 10, z: 0 });
  assert.ok(engine.project(0) !== null);

  // Pointer wheel + click pick + state update.
  browser.canvas.dispatchEvent(wheelEvent(-120));
  browser.flushFrames();
  assert.equal(events.camera.length, 1);

  browser.canvas.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }));
  browser.canvas.dispatchEvent(pointerEvent('pointerup', { clientX: 100, clientY: 100 }));
  assert.equal(events.pick.length, 1);
  assert.equal(events.pick[0].item, 0);

  engine.setState({ selected: new Set([0]), dimmed: new Set([2]), hover: 1, focus: 0 });
  browser.flushFrames();

  // Context loss & restore.
  const lostEvent = new Event('webglcontextlost', { cancelable: true });
  browser.canvas.dispatchEvent(lostEvent);
  assert.equal(lostEvent.defaultPrevented, true);
  assert.deepEqual(events.lost, ['context-lost']);
  browser.canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(events.restored, 1);

  engine.dispose();
  assert.equal(browser.container.children.length, 0);
});
