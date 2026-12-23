import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { staticModuleSpecifiers } from '../../lyra-ui/scripts/module-specifiers.mjs';
import { Lyra3dUnsupportedError } from '../dist/core/contract.js';
import { DEFAULT_LYRA_3D_STYLE } from '../dist/core/style.js';
import {
  EDGE_LINE_FRAGMENT_SHADER,
  EDGE_LINE_VERTEX_SHADER,
  EdgeDataTexture,
  GL2_ITEMS_PER_ROW,
  GL2_STATE_SELECTED,
  GL2_TEX_WIDTH,
  Gl2LabelGrid,
  Gl2LabelOverlay,
  Gl2Picker,
  Gl2TextWidthCache,
  NODE_FRAGMENT_SHADER,
  NODE_VERTEX_SHADER,
  NodeDataTexture,
  buildOrbitViewProj,
  compileGl2Program,
  createEngine,
  decodeGl2PickPixel,
  packEdgeFlags,
  packRgb24,
  specializeGl2Shader,
} from '../dist/graph-gl2/index.js';
import { projectOrbitPoint } from '../dist/core/orbit.js';
import { createFakeGl, installFakeBrowser, pointerEvent, wheelEvent } from './fake-browser.mjs';

const packageRoot = fileURLToPath(new URL('../', import.meta.url));

test('graph-gl2 has zero transitive imports of three across source and dist module graphs', () => {
  const walkGraph = (entryPath, sourceMode) => {
    const visited = new Set();
    const walk = (absPath) => {
      if (visited.has(absPath)) return;
      visited.add(absPath);
      const source = readFileSync(absPath, 'utf8');
      for (const specifier of staticModuleSpecifiers(absPath, source)) {
        assert.ok(specifier !== 'three' && !specifier.startsWith('three/'), `Unexpected three import in ${absPath}: ${specifier}`);
        if (specifier.startsWith('.')) {
          const resolved = path.resolve(path.dirname(absPath), specifier);
          const target = sourceMode && resolved.endsWith('.js') && !existsSync(resolved)
            ? `${resolved.slice(0, -3)}.ts`
            : resolved;
          walk(target);
        }
      }
    };
    walk(entryPath);
    assert.ok(visited.size >= 6, `visited all graph-gl2 modules from ${entryPath}`);
  };
  walkGraph(path.join(packageRoot, 'src/graph-gl2/index.ts'), true);
  const distEntry = path.join(packageRoot, 'dist/graph-gl2/index.js');
  if (existsSync(distEntry)) walkGraph(distEntry, false);
});

test('NodeDataTexture and EdgeDataTexture handle dirty-row uploads, bounds, bulk setPositions, and context loss', (t) => {
  const browser = installFakeBrowser();
  t.after(() => browser.restore());
  const gl = globalThis.document.createElement('canvas').getContext('webgl2');

  assert.equal(packRgb24(Number.NaN, 2, -1), (0 << 16) | (255 << 8) | 0);
  assert.equal(packEdgeFlags(false, true, Number.NaN, 300), 2 | (0 << 2) | (255 << 10));

  const nodes = new NodeDataTexture();
  nodes.resize(GL2_ITEMS_PER_ROW * 2 + 5);
  assert.equal(nodes.rows, 3);
  assert.equal(nodes.hasDirtyRows(), true);
  nodes.setNode(-1, 0, 0, 0, 1, 0, 1, 0, false, 0);
  nodes.setNode(0, 10, 20, 30, 8, packRgb24(1, 0, 0), 1, 0, true, 0);
  nodes.sync(gl, 0);
  assert.equal(gl.state.callsOf('texImage2D').length, 1);
  assert.equal(gl.state.callsOf('texSubImage2D').length, 0);
  assert.equal(nodes.dirtyRowSpan(), null);
  assert.equal(nodes.hasDirtyRows(), false);

  // Updating a node in row 1 uploads ONLY row 1 via texSubImage2D.
  nodes.setPosition(-1, 1, 2, 3);
  nodes.setPosition(GL2_ITEMS_PER_ROW + 3, 50, 60, 70);
  assert.deepEqual(nodes.dirtyRowSpan(), { minRow: 1, maxRow: 1 });
  nodes.sync(gl, 0);
  const subCalls = gl.state.callsOf('texSubImage2D');
  assert.equal(subCalls.length, 1);
  assert.equal(subCalls[0][4], 1, 'yoffset is row 1');
  assert.equal(subCalls[0][5], GL2_TEX_WIDTH);
  assert.equal(subCalls[0][6], 1, 'only 1 row uploaded');

  // Bulk setPositions and state-flag dedup/bounds checks.
  nodes.setPositions(new Float32Array([1, 2, 3, 4, 5, 6]));
  assert.equal(nodes.hasDirtyRows(), true);
  nodes.sync(gl, 0);
  nodes.setStateFlags(-1, GL2_STATE_SELECTED);
  nodes.setStateFlags(0, GL2_STATE_SELECTED);
  nodes.setStateFlags(0, GL2_STATE_SELECTED);
  nodes.markRowDirty(-1);
  nodes.sync(gl, 0);

  // EdgeDataTexture stays clean when nodes move and handles same-row resize + bounds.
  const edges = new EdgeDataTexture();
  edges.resize(4);
  edges.resize(3);
  edges.setEdge(-1, 0, 1, 1, 0, 0, 1, 0, 0);
  edges.setEdge(0, 0, 1, 2, packEdgeFlags(true, false, 4, 2), packRgb24(0, 0, 1), 1, 0.25, GL2_STATE_SELECTED);
  edges.setStateFlags(-1, 0);
  edges.setStateFlags(0, GL2_STATE_SELECTED);
  edges.setStateFlags(0, 0);
  edges.sync(gl, 1);
  const beforeEdgeSub = gl.state.callsOf('texSubImage2D').length;
  nodes.setPosition(0, 99, 88, 77);
  nodes.sync(gl, 0);
  edges.sync(gl, 1);
  assert.equal(gl.state.callsOf('texSubImage2D').length, beforeEdgeSub + 1, 'only NodeDataTexture uploaded');

  // Context loss + null texture allocation path.
  nodes.resetContext();
  const nullTexGl = createFakeGl(browser.canvas);
  nullTexGl.createTexture = () => null;
  assert.equal(nodes.sync(nullTexGl, 0), null);
  gl.state.lose();
  assert.equal(nodes.sync(gl, 0), null);

  nodes.dispose(gl);
  edges.dispose(null);
});

test('compileGl2Program handles uniform caching and shader/program failure cleanup', (t) => {
  const browser = installFakeBrowser();
  t.after(() => browser.restore());
  const gl = globalThis.document.createElement('canvas').getContext('webgl2');

  const compiled = compileGl2Program(gl, NODE_VERTEX_SHADER, NODE_FRAGMENT_SHADER);
  const loc1 = compiled.uniform('uViewProj');
  const loc2 = compiled.uniform('uViewProj');
  assert.equal(loc1, loc2);
  compiled.dispose(gl);
  compiled.dispose(null);

  const noShaderGl = createFakeGl(browser.canvas);
  noShaderGl.createShader = () => null;
  assert.throws(() => compileGl2Program(noShaderGl, NODE_VERTEX_SHADER, NODE_FRAGMENT_SHADER), /allocate WebGL2 shader/);

  const badCompileGl = createFakeGl(browser.canvas);
  badCompileGl.getShaderParameter = () => false;
  badCompileGl.getShaderInfoLog = () => null;
  assert.throws(() => compileGl2Program(badCompileGl, NODE_VERTEX_SHADER, NODE_FRAGMENT_SHADER), /Shader compilation failed/);

  const noProgramGl = createFakeGl(browser.canvas);
  noProgramGl.createProgram = () => null;
  assert.throws(() => compileGl2Program(noProgramGl, NODE_VERTEX_SHADER, NODE_FRAGMENT_SHADER), /allocate WebGL2 program/);

  const badLinkGl = createFakeGl(browser.canvas);
  badLinkGl.getProgramParameter = () => false;
  badLinkGl.getProgramInfoLog = () => null;
  assert.throws(() => compileGl2Program(badLinkGl, NODE_VERTEX_SHADER, NODE_FRAGMENT_SHADER), /Program link failed/);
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

test('Gl2TextWidthCache, Gl2LabelGrid, and Gl2LabelOverlay cover LRU eviction, totalCap, RTL, forcedColors, and clear', (t) => {
  let measures = 0;
  const ctx = {
    measureText: (text) => {
      measures++;
      return text === 'nan' ? { width: Number.NaN } : { width: text.length * 7 };
    },
  };
  const cache = new Gl2TextWidthCache(3);
  assert.equal(cache.measure(ctx, '12px sans', 'a'), 7);
  assert.equal(cache.measure(ctx, '12px sans', 'ab'), 14);
  assert.equal(cache.measure(ctx, '12px sans', 'nan'), 21);
  assert.equal(cache.measure(ctx, '12px sans', 'a'), 7);
  assert.equal(measures, 3);
  assert.equal(cache.measure(ctx, '12px sans', 'abcd'), 28);
  assert.equal(cache.size, 3);
  cache.clear();
  assert.equal(cache.size, 0);

  const grid = new Gl2LabelGrid(16);
  grid.insert({ index: 0, x: 50, y: 50, radiusPx: 8, text: 'Low', priority: 10, dimmed: false });
  grid.insert({ index: 1, x: 55, y: 55, radiusPx: 8, text: 'Selected', priority: 1_000_000, dimmed: false });
  grid.insert({ index: 2, x: 200, y: 200, radiusPx: 8, text: 'Medium', priority: 500, dimmed: false });
  const winners = grid.collect(2, 2);
  assert.deepEqual(winners.map((w) => w.text), ['Selected', 'Medium']);
  grid.clear();
  assert.deepEqual(grid.collect(2, 2), []);

  // Exercise Gl2LabelOverlay with RTL, forcedColors, offscreen nodes, focus ring, resize, and empty clear.
  const browser = installFakeBrowser({ context2d: true });
  t.after(() => browser.restore());
  const overlay = new Gl2LabelOverlay();
  const baseInput = {
    nodeCount: 3,
    positions: new Float32Array([0, 0, 0, 50000, 0, 0, 10, 10, 0]),
    sizes: undefined,
    sizeUnits: 'css',
    labels: ['Center', 'Far', ''],
    nodeLabels: 'always',
    degrees: new Uint32Array([2, 1, 0]),
    camera: { yaw: 0, pitch: 0, distance: 200, target: { x: 0, y: 0, z: 0 } },
    fittedDistance: 200,
    viewport: { width: 400, height: 300 },
    style: { ...DEFAULT_LYRA_3D_STYLE, direction: 'rtl', background: 'rgba(0, 0, 0, 0)', forcedColors: false },
    state: { selected: new Set(), dimmed: new Set([0]), hover: -1, focus: 0 },
    dimmedOpacity: 0.35,
    labelLimit: 8,
  };
  overlay.draw(browser.container, baseInput);
  // Same size redraw clears existing canvas; then none + no focus clears canvas.
  overlay.draw(browser.container, {
    ...baseInput,
    style: { ...DEFAULT_LYRA_3D_STYLE, background: '#112233', forcedColors: true },
    state: { selected: new Set([0]), dimmed: new Set(), hover: 0, focus: -1 },
  });
  overlay.draw(browser.container, {
    ...baseInput,
    nodeLabels: 'none',
    state: { selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 },
  });
  overlay.dispose();

  // No 2D context gracefully no-ops.
  const no2d = installFakeBrowser({ context2d: false });
  t.after(() => no2d.restore());
  const overlay2 = new Gl2LabelOverlay();
  overlay2.draw(no2d.container, baseInput);
  overlay2.dispose();
});

test('Gl2Picker covers FBO errors, bounds, sync fallback, double-buffered async PBO, WAIT_FAILED, and disposal', (t) => {
  const browser = installFakeBrowser({ pixel: [0, 0, 5, 255] });
  t.after(() => browser.restore());
  const gl = globalThis.document.createElement('canvas').getContext('webgl2');
  let waitStatus = gl.ALREADY_SIGNALED;
  gl.clientWaitSync = () => waitStatus;
  gl.getBufferSubData = (_target, _offset, dst) => { dst.set([0, 0, 5, 255]); };

  const picker = new Gl2Picker();
  assert.equal(picker.isDirty, true);
  let passes = 0;
  const hit1 = picker.pickSync(gl, 100, 50, 400, 300, 2, () => { passes++; });
  assert.equal(hit1, 4, 'pick id 5 decodes to item index 4');
  assert.equal(picker.isDirty, false);
  assert.equal(picker.pickWidth, 400);
  assert.equal(picker.pickHeight, 300);
  assert.equal(passes, 1);

  // Cached FBO hit + out-of-bounds coordinates return null.
  assert.equal(picker.pickSync(gl, 120, 60, 400, 300, 2, () => { passes++; }), 4);
  assert.equal(passes, 1);
  assert.equal(picker.pickSync(gl, -1, 10, 400, 300, 2, () => { passes++; }), null);
  assert.equal(picker.pickSync(gl, Number.NaN, 10, 400, 300, 2, () => { passes++; }), null);

  // Async PBO hover: queue two slots, third while full returns queued:false, then poll WAIT_FAILED and ready.
  const req1 = picker.requestAsyncHover(gl, 120, 60, 400, 300, 2, () => { passes++; });
  assert.equal(req1.queued, true);
  const req2 = picker.requestAsyncHover(gl, 120, 60, 400, 300, 2, () => { passes++; });
  assert.equal(req2.queued, true);
  const req3 = picker.requestAsyncHover(gl, 120, 60, 400, 300, 2, () => { passes++; });
  assert.equal(req3.queued, false);
  assert.equal(picker.hasPendingHover(), true);

  waitStatus = gl.WAIT_FAILED;
  assert.equal(picker.pollAsyncHover(gl), undefined);
  assert.equal(picker.hasPendingHover(), false);

  // Re-queue into existing PBO buffer, then succeed.
  waitStatus = gl.CONDITION_SATISFIED;
  assert.equal(picker.requestAsyncHover(gl, 120, 60, 400, 300, 2, () => { passes++; }).queued, true);
  assert.equal(picker.pollAsyncHover(gl), 4);
  assert.equal(picker.requestAsyncHover(gl, -5, 10, 400, 300, 2, () => { passes++; }).immediate, null);

  // Disposing while a fence/buffer slot is active deletes both cleanly on a live context.
  const activeDisposePicker = new Gl2Picker();
  assert.equal(activeDisposePicker.requestAsyncHover(gl, 120, 60, 400, 300, 2, () => { passes++; }).queued, true);
  activeDisposePicker.dispose(gl);

  // Fallback when async PBO methods are absent.
  const noPboGl = createFakeGl(browser.canvas, { pixel: [0, 0, 2, 255] });
  noPboGl.fenceSync = undefined;
  const fallbackPicker = new Gl2Picker();
  assert.deepEqual(fallbackPicker.requestAsyncHover(noPboGl, 10, 10, 100, 100, 1, () => {}), { immediate: 1, queued: false });

  // Incomplete FBO and null handle allocations fail cleanly.
  const badFboGl = createFakeGl(browser.canvas);
  badFboGl.checkFramebufferStatus = () => badFboGl.FRAMEBUFFER_INCOMPLETE_ATTACHMENT;
  assert.equal(new Gl2Picker().pickSync(badFboGl, 10, 10, 100, 100, 1, () => {}), null);

  const noAllocGl = createFakeGl(browser.canvas);
  noAllocGl.createRenderbuffer = () => null;
  assert.equal(new Gl2Picker().pickSync(noAllocGl, 10, 10, 100, 100, 1, () => {}), null);

  const noBufGl = createFakeGl(browser.canvas);
  noBufGl.createBuffer = () => null;
  assert.deepEqual(new Gl2Picker().requestAsyncHover(noBufGl, 10, 10, 100, 100, 1, () => {}), { immediate: null, queued: false });

  const noFenceGl = createFakeGl(browser.canvas);
  noFenceGl.fenceSync = () => null;
  assert.deepEqual(new Gl2Picker().requestAsyncHover(noFenceGl, 10, 10, 100, 100, 1, () => {}), { immediate: null, queued: false });

  assert.equal(decodeGl2PickPixel(new Uint8Array([0, 0, 0, 0])), null);
  gl.state.lose();
  assert.equal(picker.pollAsyncHover(gl), undefined);
  picker.dispose(gl);
  fallbackPicker.dispose(noPboGl);
});

test('graph-gl2 engine renders in 2 instanced draw calls and handles full lifecycle, inputs, validation, and errors', async (t) => {
  const browser = installFakeBrowser({ pixel: [0, 0, 1, 255], context2d: true, unmasked: 'SwiftShader' });
  t.after(() => browser.restore());
  const engine = createEngine();
  const events = { hover: [], pick: [], camera: [], lost: [], restored: 0, rendering: [] };
  await engine.mount(browser.container, {
    hover: (item) => events.hover.push(item),
    pick: (item, mods) => events.pick.push({ item, mods }),
    camera: (cam) => events.camera.push(cam),
    lost: (reason) => events.lost.push(reason),
    restored: () => { events.restored += 1; },
    rendering: (info) => events.rendering.push(info),
  });
  await assert.rejects(() => engine.mount(browser.container, {}), /mounted twice/);
  assert.equal(events.rendering[0].software, true);

  engine.resize(400, 300);
  // Seeded default positions + default palette + categories + pinned mask + curved edges.
  engine.setData({
    nodeCount: 3,
    source: new Uint32Array([0, 1]),
    target: new Uint32Array([1, 2]),
    categories: new Uint16Array([0, 1, 2]),
    pinned: new Uint8Array([0, 1, 0]),
    options: { seed: 42 },
  }, 1);
  browser.flushFrames();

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
      expandable: new Uint8Array([1, 0, 0]),
      nodeColors: new Float32Array([1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1]),
      edgeColors: new Float32Array([0.5, 0.5, 0.5, 1, 0.5, 0.5, 0.5, 1]),
      edgeWidths: new Float32Array([2, 2]),
      edgeCurvatures: new Float32Array([0.2, 0]),
      edgeDashes: [[4, 2], [3]],
      dangling: new Uint8Array([0, 1]),
    },
  }, 2);
  engine.fit(24);
  browser.flushFrames();

  const drawCalls = browser.gl.callsOf('drawElementsInstanced');
  assert.ok(drawCalls.length >= 2);
  const lastTwo = drawCalls.slice(-2);
  assert.equal(lastTwo[0][5], 2, '2 edge instances');
  assert.equal(lastTwo[1][5], 3, '3 node instances');

  // setAppearance, setStyle, setCamera, focus, pick, positionOf, project.
  engine.setAppearance({
    labels: ['A1', 'B1', 'C1'],
    nodeLabels: 'zoom',
    directed: new Uint8Array([0, 1]),
    spatialAppearance: { sizeUnits: 'css', edgeCurvatures: new Float32Array([0, 0]) },
  });
  engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, devicePixelRatio: 2, forcedColors: true });
  engine.setCamera({ yaw: 0.2, pitch: 0.1, distance: 300, target: { x: 0, y: 0, z: 0 } });
  assert.ok(engine.focus(0, 1.5) !== null);
  assert.equal(engine.focus(99), null);
  assert.equal(engine.pick(100, 100), 0);
  assert.equal(engine.positionOf(-1), null);
  assert.equal(engine.project(-1), null);

  // setPins updates position without edge rebuild.
  engine.setPins({
    indices: new Uint32Array([0]),
    positions: new Float32Array([-90, 10, 0]),
    pinned: new Uint8Array([1]),
  });
  assert.deepEqual(engine.positionOf(0), { x: -90, y: 10, z: 0 });
  assert.ok(engine.project(0) !== null);

  // Orbit drag, Shift+pan drag, hover move (queue + poll async PBO), dblclick, pointerleave, wheel.
  const rawGl = browser.canvas.contexts.at(-1);
  rawGl.clientWaitSync = () => rawGl.ALREADY_SIGNALED;
  rawGl.getBufferSubData = (_target, _offset, dst) => { dst.set([0, 0, 1, 255]); };
  browser.canvas.dispatchEvent(pointerEvent('pointermove', { clientX: 80, clientY: 80 }));
  browser.flushFrames();
  browser.flushFrames();
  assert.deepEqual(events.hover, [0]);
  browser.canvas.dispatchEvent(pointerEvent('pointerleave'));
  assert.deepEqual(events.hover, [0, null]);
  browser.canvas.dispatchEvent(pointerEvent('pointerdown', { clientX: 50, clientY: 50 }));
  browser.canvas.dispatchEvent(pointerEvent('pointermove', { clientX: 52, clientY: 52 }));
  browser.canvas.dispatchEvent(pointerEvent('pointermove', { clientX: 90, clientY: 70 }));
  browser.canvas.dispatchEvent(pointerEvent('pointerup', { clientX: 90, clientY: 70 }));
  browser.canvas.dispatchEvent(pointerEvent('pointerdown', { clientX: 50, clientY: 50, shiftKey: true }));
  browser.canvas.dispatchEvent(pointerEvent('pointermove', { clientX: 80, clientY: 80, shiftKey: true }));
  browser.canvas.dispatchEvent(pointerEvent('pointercancel', { clientX: 80, clientY: 80 }));
  browser.canvas.dispatchEvent(pointerEvent('dblclick', { clientX: 100, clientY: 100 }));
  browser.canvas.dispatchEvent(wheelEvent(-120));
  browser.canvas.dispatchEvent(wheelEvent(120));
  browser.flushFrames();
  assert.ok(events.camera.length >= 1);

  browser.canvas.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }));
  browser.canvas.dispatchEvent(pointerEvent('pointerup', { clientX: 100, clientY: 100 }));
  assert.ok(events.pick.some((entry) => entry.item === 0 && !entry.mods.double));
  assert.ok(events.pick.some((entry) => entry.item === 0 && entry.mods.double));

  // State updates (incremental and full rebuild when all items change).
  engine.setState({ selected: new Set([0, 1, 2, 3, 4]), dimmed: new Set([0, 1, 2, 3, 4]), hover: 1, focus: 0 });
  engine.setState({ selected: new Set([0, 1, 2, 3, 4]), dimmed: new Set([0, 1, 2, 3, 4]), hover: 1, focus: 0 });
  engine.setState({ selected: new Set([0, 3]), dimmed: new Set([2]), hover: 1, focus: 0 });
  engine.setState({ selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 });
  browser.flushFrames();

  // Validation error branches.
  assert.throws(() => engine.setData({ nodeCount: 1, source: new Uint32Array(), target: new Uint32Array() }, 1), /revision/);
  assert.throws(() => engine.setData(null, 3), /Invalid graph data/);
  assert.throws(() => engine.setData({ nodeCount: -1, source: new Uint32Array(), target: new Uint32Array() }, 3), /node count/);
  assert.throws(() => engine.setData({ nodeCount: 1, source: new Uint32Array([0]), target: new Uint32Array() }, 3), /edge indices/);
  assert.throws(() => engine.setData({ nodeCount: 1, source: new Uint32Array([5]), target: new Uint32Array([0]) }, 3), /out of range/);
  assert.throws(() => engine.setData({ nodeCount: 1, positions: new Float32Array([0]), source: new Uint32Array(), target: new Uint32Array() }, 3), /positions/);
  assert.throws(() => engine.setData({ nodeCount: 1, positions: new Float32Array([Number.NaN, 0, 0]), source: new Uint32Array(), target: new Uint32Array() }, 3), /world range/);
  assert.throws(() => engine.setData({ nodeCount: 1, pinned: new Uint8Array(2), source: new Uint32Array(), target: new Uint32Array() }, 3), /pinned/);
  assert.throws(() => engine.setData({ nodeCount: 1, sizes: new Float32Array(2), source: new Uint32Array(), target: new Uint32Array() }, 3), /sizes/);
  assert.throws(() => engine.setData({ nodeCount: 1, categories: new Uint16Array(2), source: new Uint32Array(), target: new Uint32Array() }, 3), /categories/);
  assert.throws(() => engine.setData({ nodeCount: 1, directed: new Uint8Array(2), source: new Uint32Array(), target: new Uint32Array() }, 3), /directed/);
  assert.throws(() => engine.setAppearance(null), /appearance/);
  assert.throws(() => engine.setPins({ indices: new Uint32Array([0]), positions: new Float32Array([0]), pinned: new Uint8Array([1]) }), /pin transaction/);
  assert.throws(() => engine.setPins({ indices: new Uint32Array([0]), positions: new Float32Array([Number.POSITIVE_INFINITY, 0, 0]), pinned: new Uint8Array([1]) }), /world range/);
  assert.throws(() => engine.setPins({ indices: new Uint32Array([9]), positions: new Float32Array([0, 0, 0]), pinned: new Uint8Array([1]) }), /pin index/);

  // Empty graph fit + context loss & restore (success and shader-failure path).
  engine.setData({ nodeCount: 0, source: new Uint32Array(), target: new Uint32Array() }, 3);
  engine.fit();
  browser.flushFrames();

  const lostEvent = new Event('webglcontextlost', { cancelable: true });
  browser.canvas.dispatchEvent(lostEvent);
  assert.equal(lostEvent.defaultPrevented, true);
  assert.deepEqual(events.lost, ['context-lost']);
  assert.equal(engine.pick(10, 10), null);
  browser.canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(events.restored, 1);

  browser.gl.fail.set('createShader', new Error('shader fail'));
  browser.canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(events.lost.at(-1), 'error');

  engine.dispose();
  engine.dispose();
  // Post-dispose operations are safe no-ops.
  engine.setData({ nodeCount: 0, source: new Uint32Array(), target: new Uint32Array() }, 4);
  engine.setAppearance({});
  engine.setPins({ indices: new Uint32Array(), positions: new Float32Array(), pinned: new Uint8Array() });
  engine.setStyle(DEFAULT_LYRA_3D_STYLE);
  engine.setState({ selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 });
  engine.setCamera({ yaw: 0, pitch: 0, distance: 100, target: { x: 0, y: 0, z: 0 } });
  engine.resize(100, 100);
  assert.equal(engine.pick(0, 0), null);
  assert.equal(browser.container.children.length, 0);
});

test('graph-gl2 mount fails cleanly when WebGL2 is unavailable or shader init throws', async (t) => {
  const noWebgl = installFakeBrowser({ noContext: true });
  t.after(() => noWebgl.restore());
  await assert.rejects(() => createEngine().mount(noWebgl.container, {}), Lyra3dUnsupportedError);

  const caveatBrowser = installFakeBrowser({ caveat: true });
  t.after(() => caveatBrowser.restore());
  const caveatEngine = createEngine();
  let softwareFlag = false;
  await caveatEngine.mount(caveatBrowser.container, { rendering: ({ software }) => { softwareFlag = software; } });
  assert.equal(softwareFlag, true);
  caveatEngine.dispose();

  // Probe canvas throwing inside isSoftwareGl falls through to plain RENDERER inspection.
  const probeThrow = installFakeBrowser({ renderer: 'SwiftShader Software' });
  t.after(() => probeThrow.restore());
  const origProbeCreate = globalThis.document.createElement;
  let probeCount = 0;
  globalThis.document.createElement = (tag) => {
    const c = origProbeCreate(tag);
    probeCount += 1;
    if (probeCount === 2) {
      c.getContext = () => { throw new Error('probe blocked'); };
    }
    return c;
  };
  let probeSoftware = false;
  const probeEngine = createEngine();
  await probeEngine.mount(probeThrow.container, { rendering: ({ software }) => { probeSoftware = software; } });
  assert.equal(probeSoftware, true);
  probeEngine.dispose();

  const shaderFail = installFakeBrowser();
  t.after(() => shaderFail.restore());
  const origCreate = globalThis.document.createElement;
  let count = 0;
  globalThis.document.createElement = (tag) => {
    const c = origCreate(tag);
    c.contextFactory = (canvas) => {
      const gl = createFakeGl(canvas);
      count += 1;
      if (count === 1) gl.state.fail.set('createProgram', new Error('link fail'));
      return gl;
    };
    return c;
  };
  await assert.rejects(() => createEngine().mount(shaderFail.container, {}), /link fail/);

  // Second shader program failure inside initGpu disposes the first program cleanly.
  const secondFail = installFakeBrowser();
  t.after(() => secondFail.restore());
  const origCreate2 = globalThis.document.createElement;
  let canvasIdx = 0;
  globalThis.document.createElement = (tag) => {
    const c = origCreate2(tag);
    c.contextFactory = (canvas) => {
      const gl = createFakeGl(canvas);
      canvasIdx += 1;
      if (canvasIdx === 1) {
        let programCalls = 0;
        gl.createProgram = () => {
          programCalls += 1;
          return programCalls === 2 ? null : {};
        };
      }
      return gl;
    };
    return c;
  };
  await assert.rejects(() => createEngine().mount(secondFail.container, {}), /allocate WebGL2 program/);
});

test('NodeDataTexture and EdgeDataTexture coalesce disjoint dirty row runs and skip unchanged writes', (t) => {
  const browser = installFakeBrowser();
  t.after(() => browser.restore());
  const gl = globalThis.document.createElement('canvas').getContext('webgl2');

  const nodes = new NodeDataTexture();
  nodes.resize(GL2_ITEMS_PER_ROW * 18 + 4);
  nodes.sync(gl, 0);

  // Writing identical values does not mark any rows dirty.
  nodes.setNode(0, 0, 0, 0, 0, 0, 0, 0, false, 0);
  nodes.setPosition(0, 0, 0, 0);
  nodes.setPositions(new Float32Array([0, 0, 0]));
  assert.equal(nodes.dirtyRowSpan(), null);

  // Two disjoint rows (row 0 and row 3) upload as 2 targeted 1-row texSubImage2D calls, skipping rows 1-2.
  nodes.setPosition(1, 10, 20, 30);
  nodes.setPosition(GL2_ITEMS_PER_ROW * 3 + 2, 40, 50, 60);
  const beforeDisjoint = gl.state.callsOf('texSubImage2D').length;
  nodes.sync(gl, 0);
  const disjointCalls = gl.state.callsOf('texSubImage2D').slice(beforeDisjoint);
  assert.equal(disjointCalls.length, 2);
  assert.equal(disjointCalls[0][4], 0);
  assert.equal(disjointCalls[0][6], 1);
  assert.equal(disjointCalls[1][4], 3);
  assert.equal(disjointCalls[1][6], 1);

  // More than 8 disjoint runs fall back to 1 outer-span texSubImage2D upload.
  for (let r = 0; r < 18; r += 2) {
    nodes.setPosition(r * GL2_ITEMS_PER_ROW, r + 1, 0, 0);
  }
  const beforeMany = gl.state.callsOf('texSubImage2D').length;
  nodes.sync(gl, 0);
  const manyCalls = gl.state.callsOf('texSubImage2D').slice(beforeMany);
  assert.equal(manyCalls.length, 1);
  assert.equal(manyCalls[0][4], 0);
  assert.equal(manyCalls[0][6], 17);

  // Unchanged EdgeDataTexture write stays clean.
  const edges = new EdgeDataTexture();
  edges.resize(4);
  edges.setEdge(0, 0, 1, 2, 0, packRgb24(1, 0, 0), 1, 0, 0);
  edges.sync(gl, 1);
  edges.setEdge(0, 0, 1, 2, 0, packRgb24(1, 0, 0), 1, 0, 0);
  assert.equal(edges.dirtyRowSpan(), null);

  nodes.dispose(gl);
  edges.dispose(gl);
});

test('specializeGl2Shader, EDGE_LINE shaders, and Gl2LabelOverlay top-2 cell grid handle crowding and clear idempotency', (t) => {
  assert.equal(specializeGl2Shader(NODE_VERTEX_SHADER, []), NODE_VERTEX_SHADER);
  const specialized = specializeGl2Shader(NODE_VERTEX_SHADER, ['PICKING_MODE', 'POINT_MODE']);
  assert.ok(specialized.includes('#define PICKING_MODE 1'));
  assert.ok(specialized.includes('#define POINT_MODE 1'));

  const browser = installFakeBrowser({ context2d: true });
  t.after(() => browser.restore());
  const gl = globalThis.document.createElement('canvas').getContext('webgl2');
  const lineProg = compileGl2Program(gl, EDGE_LINE_VERTEX_SHADER, EDGE_LINE_FRAGMENT_SHADER);
  lineProg.dispose(gl);

  const overlay = new Gl2LabelOverlay();
  // 4 overlapping nodes in the same cell + 2 in other cells with labelLimit=2 tests slot0/slot1/reject and cap sort.
  const positions = new Float32Array([
    0, 0, 0,
    1, 1, 0,
    2, 2, 0,
    3, 3, 0,
    -120, -80, 0,
    120, 80, 0,
  ]);
  overlay.draw(browser.container, {
    nodeCount: 6,
    positions,
    sizes: new Float32Array([10, 10, 10, 10, 10, 10]),
    sizeUnits: 'css',
    labels: ['Low', 'High', 'Mid', 'Lowest', 'Left', 'Right'],
    nodeLabels: 'always',
    degrees: new Uint32Array([1, 10, 5, 0, 8, 9]),
    camera: { yaw: 0, pitch: 0, distance: 200, target: { x: 0, y: 0, z: 0 } },
    fittedDistance: 200,
    viewport: { width: 400, height: 300 },
    style: DEFAULT_LYRA_3D_STYLE,
    state: { selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 },
    dimmedOpacity: 0.35,
    labelLimit: 2,
  });
  const labelCanvas = browser.container.children[0];
  const clearBefore = labelCanvas.drawing.calls.filter((c) => c[0] === 'clearRect').length;
  // First clear() clears once; second clear() is a no-op because overlay is already clean.
  overlay.clear();
  overlay.clear();
  const clearAfter = labelCanvas.drawing.calls.filter((c) => c[0] === 'clearRect').length;
  assert.equal(clearAfter, clearBefore + 1);
  overlay.dispose();
});

test('graph-gl2 skips edges in pick pass above 1024 edges, uses batched line/point/forced shaders, and throttles labels during pan/zoom', async (t) => {
  const browser = installFakeBrowser({ pixel: [0, 0, 1, 255], context2d: true });
  t.after(() => browser.restore());
  const engine = createEngine();
  await engine.mount(browser.container, { hover() {}, pick() {}, camera() {}, lost() {} });
  engine.resize(640, 480);

  // Medium graph (>64 nodes/edges, <=1024 edges): batched straight ribbons + batched edge picking + batched point picking.
  const medNodes = 80;
  const medEdges = 100;
  const medPos = new Float32Array(medNodes * 3);
  const medSrc = new Uint32Array(medEdges);
  const medTgt = new Uint32Array(medEdges);
  const medCurv = new Float32Array(medEdges);
  const medColors = new Float32Array(medEdges * 4);
  for (let i = 0; i < medNodes; i++) { medPos[i * 3] = (i - 40) * 4; }
  for (let i = 0; i < medEdges; i++) {
    medSrc[i] = i % medNodes;
    medTgt[i] = (i + 1) % medNodes;
    medColors[i * 4 + 3] = 0.5;
  }
  engine.setData({
    nodeCount: medNodes,
    positions: medPos,
    source: medSrc,
    target: medTgt,
    labels: Array.from({ length: medNodes }, (_, i) => `N${i}`),
    nodeLabels: 'always',
    spatialAppearance: { edgeColors: medColors, edgeWidths: new Float32Array(medEdges).fill(3) },
  }, 1);
  engine.fit(24);
  browser.flushFrames();
  // Pick on <=1024 edges draws both edges and nodes (2 instanced draw calls).
  const beforeMedPick = browser.gl.callsOf('drawElementsInstanced').length;
  assert.equal(engine.pick(320, 240), 0);
  const medPickCalls = browser.gl.callsOf('drawElementsInstanced').slice(beforeMedPick);
  assert.equal(medPickCalls.length, 2);

  // Curved batched edges + forced colors variant.
  medCurv[0] = 0.25;
  engine.setAppearance({ spatialAppearance: { edgeCurvatures: medCurv, edgeColors: medColors } });
  engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, forcedColors: true });
  browser.flushFrames();
  // Changing style with palette/pointSize/lineWidth/muted updates textures; changing only background/accent does not.
  const beforeStyleNoop = browser.gl.callsOf('texSubImage2D').length;
  engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, forcedColors: false, background: '#222222' });
  browser.flushFrames();
  assert.equal(browser.gl.callsOf('texSubImage2D').length, beforeStyleNoop);
  engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, pointSize: 14, palette: ['#ff0000', '#00ff00'] });
  browser.flushFrames();

  // Dense graph (>1024 edges, straight unstyled opaque edges with all-zero directed mask):
  // uses gl.LINES fast path and SKIPS edges in pick pass!
  const denseNodes = 128;
  const denseEdges = 1100;
  const densePos = new Float32Array(denseNodes * 3);
  const denseSrc = new Uint32Array(denseEdges);
  const denseTgt = new Uint32Array(denseEdges);
  for (let i = 0; i < denseNodes; i++) { densePos[i * 3] = (i - 64) * 3; densePos[i * 3 + 1] = (i % 16) * 5; }
  for (let i = 0; i < denseEdges; i++) { denseSrc[i] = i % denseNodes; denseTgt[i] = (i * 7 + 1) % denseNodes; }
  engine.setData({
    nodeCount: denseNodes,
    positions: densePos,
    source: denseSrc,
    target: denseTgt,
    directed: new Uint8Array(denseEdges),
    labels: Array.from({ length: denseNodes }, (_, i) => `D${i}`),
    nodeLabels: 'always',
  }, 2);
  engine.fit(24);
  browser.flushFrames();

  // Pick pass on >1024 edges skips edges completely -> ONLY 1 drawElementsInstanced call (nodes only)!
  const beforeDensePick = browser.gl.callsOf('drawElementsInstanced').length;
  assert.equal(engine.pick(320, 240), 0);
  const densePickCalls = browser.gl.callsOf('drawElementsInstanced').slice(beforeDensePick);
  assert.equal(densePickCalls.length, 1);

  // Forced-colors fast gl.LINES + gl.POINTS path.
  engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, forcedColors: true });
  browser.flushFrames();
  engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, forcedColors: false });
  browser.flushFrames();

  // Label-only setAppearance does NOT trigger texture re-upload.
  const beforeLabelOnly = browser.gl.callsOf('texSubImage2D').length;
  engine.setAppearance({ nodeLabels: 'none' });
  browser.flushFrames();
  assert.equal(browser.gl.callsOf('texSubImage2D').length, beforeLabelOnly);
  engine.setAppearance({ nodeLabels: 'always' });
  browser.flushFrames();

  // Rapid consecutive setCamera calls defer labels during motion, then settle timer redraws labels.
  const labelCanvas = browser.container.children.find((c) => c.drawing);
  const cam = engine.fit(24);
  browser.flushFrames();
  const strokesBeforePan = labelCanvas.drawing.calls.filter((c) => c[0] === 'strokeText').length;
  engine.setCamera({ ...cam, yaw: 0.1 });
  engine.setCamera({ ...cam, yaw: 0.2 });
  engine.setCamera({ ...cam, yaw: 0.3 });
  browser.flushFrames();
  const strokesDuringPan = labelCanvas.drawing.calls.filter((c) => c[0] === 'strokeText').length;
  assert.equal(strokesDuringPan, strokesBeforePan, 'rapid camera pan skips label strokeText draws');
  await new Promise((resolve) => setTimeout(resolve, 160));
  browser.flushFrames();
  const strokesAfterSettle = labelCanvas.drawing.calls.filter((c) => c[0] === 'strokeText').length;
  assert.ok(strokesAfterSettle > strokesDuringPan, 'trailing settle redraws crisp labels');

  engine.dispose();
});
