import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { staticModuleSpecifiers } from '../../lyra-ui/scripts/module-specifiers.mjs';
import { Lyra3dUnsupportedError } from '../dist/core/contract.js';
import { DEFAULT_LYRA_3D_STYLE, resolveLyra3dStyle } from '../dist/core/style.js';
import { backingStoreAxisLimit } from '../dist/core/viewport-sizing.js';
import * as graphGl2 from '../dist/graph-gl2/index.js';
import { EdgeDataTexture, GL2_ITEMS_PER_ROW, GL2_STATE_SELECTED, GL2_TEX_WIDTH, NodeDataTexture, packEdgeFlags, packRgb24 } from '../dist/graph-gl2/gl2-data-texture.js';
import { Gl2LabelOverlay, Gl2TextWidthCache } from '../dist/graph-gl2/gl2-labels.js';
import { Gl2Picker, decodeGl2PickPixel } from '../dist/graph-gl2/gl2-picking.js';
import { EDGE_LINE_FRAGMENT_SHADER, EDGE_LINE_VERTEX_SHADER, NODE_FRAGMENT_SHADER, NODE_VERTEX_SHADER, compileGl2Program, specializeGl2Shader } from '../dist/graph-gl2/gl2-shaders.js';
import { buildOrbitViewProj } from '../dist/graph-gl2/graph-gl2-engine.js';
import { LYRA_3D_FIELD_OF_VIEW, projectOrbitPoint } from '../dist/core/orbit.js';
import { createFakeGl, installFakeBrowser, pointerEvent, wheelEvent } from './fake-browser.mjs';

const { createEngine, createGraphGl2Engine } = graphGl2;
const packageRoot = fileURLToPath(new URL('../', import.meta.url));

test('the graph-gl2 entry exports the engine and none of its internals', () => {
  assert.deepEqual(Object.keys(graphGl2).sort(), ['createEngine', 'createGraphGl2Engine']);
});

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
  assert.equal(packEdgeFlags(false, true, 0), 2);
  assert.equal(packEdgeFlags(true, false, 8), 9);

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
  edges.setEdge(0, 0, 1, 2, packEdgeFlags(true, false, (4 << 3) | (2 << 11)), packRgb24(0, 0, 1), 1, 0.25, GL2_STATE_SELECTED);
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

test('Gl2TextWidthCache and Gl2LabelOverlay cover LRU eviction, RTL mirroring, dark-mode halo, forcedColors, and clear', (t) => {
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

  // Exercise Gl2LabelOverlay with RTL mirroring, dark-mode halo, forcedColors, offscreen nodes, focus ring, and empty clear.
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
    style: resolveLyra3dStyle({ ...DEFAULT_LYRA_3D_STYLE, direction: 'rtl', background: 'rgba(0,0,0,0)', foreground: '#f8fafc', forcedColors: false }),
    state: { selected: new Set(), dimmed: new Set([0]), hover: -1, focus: 0 },
    dimmedOpacity: 0.35,
    labelLimit: 8,
  };
  overlay.draw(browser.container, {
    ...baseInput,
    state: { selected: new Set(), dimmed: new Set([0]), hover: -1, focus: -1 },
  });
  const labelCanvas = browser.container.children[0];
  assert.equal(labelCanvas.drawing.textAlign, 'right', 'RTL aligns labels right of the anchor');
  assert.equal(labelCanvas.drawing.strokeStyle, 'rgba(0, 0, 0, 0.85)', 'light foreground gets dark contrast halo on transparent canvas');
  const rtlFill = labelCanvas.drawing.calls.find((call) => call[0] === 'fillText' && call[1] === 'Center');
  assert.ok(rtlFill && rtlFill[2] < 200, `RTL label anchors left of node center (got x=${rtlFill?.[2]})`);
  overlay.draw(browser.container, baseInput);
  const focusArc = labelCanvas.drawing.calls.find((call) => call[0] === 'arc');
  assert.ok(focusArc && Number.isFinite(focusArc[3]) && focusArc[3] >= 6, 'focus ring draws with finite WCAG radius');

  // Light-mode dark foreground on transparent background gets light halo.
  overlay.draw(browser.container, {
    ...baseInput,
    style: resolveLyra3dStyle({ ...DEFAULT_LYRA_3D_STYLE, direction: 'ltr', background: 'rgba(0, 0, 0, 0)', foreground: '#111827', forcedColors: false }),
    state: { selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 },
  });
  assert.equal(labelCanvas.drawing.textAlign, 'left');
  assert.equal(labelCanvas.drawing.strokeStyle, 'rgba(255, 255, 255, 0.85)');

  // Same size redraw clears existing canvas; opaque background + forcedColors uses background halo; then none + no focus clears canvas.
  overlay.draw(browser.container, {
    ...baseInput,
    style: resolveLyra3dStyle({ ...DEFAULT_LYRA_3D_STYLE, background: '#112233', forcedColors: true }),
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
  // Seeded default positions + default palette + categories.
  engine.setData({
    nodeCount: 3,
    source: new Uint32Array([0, 1]),
    target: new Uint32Array([1, 2]),
    categories: new Uint16Array([0, 1, 2]),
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
  assert.equal(engine.pick(100, 100), null, 'the pixel ratio change cleared the backing store');
  browser.flushFrames();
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
  assert.throws(() => engine.setData({ nodeCount: 1, sizes: new Float32Array(2), source: new Uint32Array(), target: new Uint32Array() }, 3), /sizes/);
  assert.throws(() => engine.setData({ nodeCount: 1, sizes: new Float32Array([Number.NaN]), source: new Uint32Array(), target: new Uint32Array() }, 3), /sizes/);
  assert.throws(() => engine.setData({ nodeCount: 1, categories: new Uint16Array(2), source: new Uint32Array(), target: new Uint32Array() }, 3), /categories/);
  assert.throws(() => engine.setData({ nodeCount: 1, directed: new Uint8Array(2), source: new Uint32Array(), target: new Uint32Array() }, 3), /directed/);
  assert.throws(() => engine.setData({ nodeCount: 1, labels: ['a', 'b'], source: new Uint32Array(), target: new Uint32Array() }, 3), /label rows/);
  assert.throws(() => engine.setData({ nodeCount: 1, nodeLabels: 'bad', source: new Uint32Array(), target: new Uint32Array() }, 3), /label mode/);
  assert.throws(() => engine.setAppearance(null), /appearance/);
  assert.throws(() => engine.setPins(null), /pin transaction/);
  assert.throws(() => engine.setPins({ indices: new Uint32Array([0]), positions: new Float32Array([0]), pinned: new Uint8Array([1]) }), /pin transaction/);
  assert.throws(() => engine.setPins({ indices: new Uint32Array([0]), positions: new Float32Array([Number.POSITIVE_INFINITY, 0, 0]), pinned: new Uint8Array([1]) }), /world range/);
  assert.throws(() => engine.setPins({ indices: new Uint32Array([0]), positions: new Float32Array([0, 0, 0]), pinned: new Uint8Array([2]) }), /pin mask/);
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
  // A second event without a loss would replace live GPU objects and leak them.
  browser.canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(events.restored, 1);

  browser.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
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

test('a lost context draws no labels, is reported once and draws them again when restored', async (t) => {
  const browser = installFakeBrowser({ context2d: true });
  t.after(() => browser.restore());
  const lost = [];
  const engine = createEngine();
  await engine.mount(browser.container, { rendering() {}, camera() {}, hover() {}, pick() {}, restored() {}, lost: (reason) => lost.push(reason) });
  engine.resize(300, 150);
  const data = { nodeCount: 1, positions: new Float32Array(3), source: new Uint32Array(), target: new Uint32Array(), labels: ['Root'], nodeLabels: 'always' };
  engine.setData(data, 1);
  engine.fit(24);
  browser.flushFrames();
  const labels = browser.container.children.find((child) => child.drawing);
  const drawn = () => labels.drawing.calls.filter((call) => call[0] === 'fillText').length;
  const before = drawn();
  assert.ok(before > 0);
  engine.setData(data, 2);
  browser.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  browser.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  browser.flushFrames();
  engine.setData(data, 3);
  browser.flushFrames();
  assert.deepEqual([lost, drawn()], [['context-lost'], before]);
  browser.canvas.dispatchEvent(new Event('webglcontextrestored'));
  browser.flushFrames();
  assert.ok(drawn() > before);
  engine.dispose();
});

test('graph-gl2 mount fails cleanly when WebGL2 is unavailable or shader init throws', async (t) => {
  const noWebgl = installFakeBrowser({ noContext: true });
  t.after(() => noWebgl.restore());
  const refused = createEngine();
  await assert.rejects(() => refused.mount(noWebgl.container, {}), Lyra3dUnsupportedError);
  // The engine is not mounted, so a second try reports the real reason again.
  await assert.rejects(() => refused.mount(noWebgl.container, {}), Lyra3dUnsupportedError);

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
    style: resolveLyra3dStyle(DEFAULT_LYRA_3D_STYLE),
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

test('graph-gl2 passes resolved style to labels and focus rings even when pointSize and sizes are omitted or hostile', async (t) => {
  const browser = installFakeBrowser({ context2d: true });
  t.after(() => browser.restore());
  const engine = createGraphGl2Engine();
  await engine.mount(browser.container, { hover() {}, pick() {}, camera() {}, lost() {} });
  engine.resize(400, 300);
  // Mirror <lr-graph> column mode: omit pointSize and pass transparent background + light foreground.
  engine.setStyle({
    background: 'rgba(0,0,0,0)',
    foreground: '#f8fafc',
    muted: '#94a3b8',
    accent: '#38bdf8',
    focus: '#fbbf24',
    palette: ['#38bdf8'],
    fontFamily: 'x'.repeat(2000),
    fontSize: Number.NaN,
    devicePixelRatio: Number.NaN,
    reducedMotion: false,
    forcedColors: false,
    direction: 'ltr',
  });
  engine.setData({
    nodeCount: 2,
    positions: new Float32Array([0, 0, 0, 60, 0, 0]),
    source: new Uint32Array([0]),
    target: new Uint32Array([1]),
    labels: ['Root', 'Leaf'],
    nodeLabels: 'always',
  }, 1);
  engine.setState({ selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 });
  engine.fit(24);
  browser.flushFrames();

  const labelCanvas = browser.container.children.find((c) => c.drawing);
  assert.ok(labelCanvas && labelCanvas.width > 0 && labelCanvas.height > 0, 'NaN devicePixelRatio falls back cleanly');
  const fills = labelCanvas.drawing.calls.filter((call) => call[0] === 'fillText');
  assert.ok(fills.some((call) => call[1] === 'Root' && Number.isFinite(call[2]) && Number.isFinite(call[3])), 'label draws at finite coords without pointSize or sizes');
  assert.equal(labelCanvas.drawing.strokeStyle, 'rgba(0, 0, 0, 0.85)', 'dark-mode light foreground uses dark contrast halo');
  assert.ok(labelCanvas.drawing.font.length <= 1050, 'oversized fontFamily falls back to default');

  engine.setState({ selected: new Set(), dimmed: new Set(), hover: -1, focus: 0 });
  browser.flushFrames();
  const arcs = labelCanvas.drawing.calls.filter((call) => call[0] === 'arc');
  assert.ok(arcs.some((call) => Number.isFinite(call[1]) && Number.isFinite(call[2]) && Number.isFinite(call[3]) && call[3] >= 6), 'WCAG focus ring renders with finite radius');
  assert.equal(labelCanvas.drawing.strokeStyle, 'rgba(251, 191, 36, 1)', 'focus ring uses resolved focus color');
  engine.dispose();
});

test('graph-gl2 enforces admission on spatialAppearance, labels, atomic setPins, and extreme resize caps', async (t) => {
  const browser = installFakeBrowser({
    context2d: true,
    parameters: {
      MAX_VIEWPORT_DIMS: new Int32Array([16384, 16384]),
      MAX_RENDERBUFFER_SIZE: 16384,
      MAX_TEXTURE_SIZE: 16384,
    },
  });
  t.after(() => browser.restore());
  const engine = createGraphGl2Engine();
  await engine.mount(browser.container, { hover() {}, pick() {}, camera() {}, lost() {} });
  engine.resize(400, 300);

  // Hostile spatialAppearance inputs rejected on setData.
  assert.throws(() => engine.setData({
    nodeCount: 2,
    source: new Uint32Array([0]),
    target: new Uint32Array([1]),
    spatialAppearance: { nodeColors: new Float32Array([1, 0, 0, 1]) },
  }, 1), RangeError);
  assert.throws(() => engine.setData({
    nodeCount: 2,
    source: new Uint32Array([0]),
    target: new Uint32Array([1]),
    spatialAppearance: { dimmedOpacity: Number.NaN },
  }, 1), RangeError);
  assert.throws(() => engine.setData({
    nodeCount: 2,
    source: new Uint32Array([0]),
    target: new Uint32Array([1]),
    spatialAppearance: { labelLimit: Number.NaN },
  }, 1), RangeError);
  assert.throws(() => engine.setData({
    nodeCount: 2,
    source: new Uint32Array([0]),
    target: new Uint32Array([1]),
    spatialAppearance: { edgeCurvatures: new Float32Array([Number.NaN]) },
  }, 1), RangeError);
  assert.throws(() => engine.setData({
    nodeCount: 2,
    source: new Uint32Array([0]),
    target: new Uint32Array([1]),
    labels: ['ok', 42],
  }, 1), TypeError);
  assert.throws(() => engine.setData({
    nodeCount: 2,
    source: new Uint32Array([0]),
    target: new Uint32Array([1]),
    labels: ['a'.repeat(2_200_000), 'b'.repeat(2_200_000)],
  }, 1), /label text/u);

  // Admit valid graph and verify caller mutation of spatialAppearance arrays does not affect stored state.
  const nodeColors = new Float32Array([1, 0, 0, 1, 0, 1, 0, 1]);
  engine.setData({
    nodeCount: 2,
    positions: new Float32Array([-10, 0, 0, 10, 0, 0]),
    sizes: new Float32Array([12, 12]),
    source: new Uint32Array([0]),
    target: new Uint32Array([1]),
    labels: ['One', 'Two'],
    nodeLabels: 'always',
    spatialAppearance: { nodeColors, sizeUnits: 'css' },
  }, 1);
  nodeColors.fill(Number.NaN);
  // setAppearance rejects invalid directed mask, invalid spatialAppearance, and out-of-range sizes vs sizeUnits.
  assert.throws(() => engine.setAppearance({ directed: new Uint8Array([2]) }), RangeError);
  assert.throws(() => engine.setAppearance({ spatialAppearance: { edgeWidths: new Float32Array([Number.NaN]) } }), RangeError);

  // Non-atomic setPins attacks leave node 0 unchanged.
  assert.throws(() => engine.setPins({
    indices: new Uint32Array([0, 999999]),
    positions: new Float32Array([99, 99, 99, 0, 0, 0]),
    pinned: new Uint8Array([1, 1]),
  }), /pin index/u);
  assert.deepEqual(engine.positionOf(0), { x: -10, y: 0, z: 0 }, 'failed setPins rolls back atomically');
  assert.throws(() => engine.setPins({
    indices: new Uint32Array([0, 0]),
    positions: new Float32Array([99, 99, 99, 88, 88, 88]),
    pinned: new Uint8Array([1, 1]),
  }), /pin index/u);
  assert.deepEqual(engine.positionOf(0), { x: -10, y: 0, z: 0 }, 'duplicate pin indices roll back atomically');

  // Extreme resize caps WebGL canvas backing store, pick FBO, and label overlay canvas.
  assert.equal(backingStoreAxisLimit({ getParameter() { throw new Error('gl query fail'); } }), 4096);
  engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, devicePixelRatio: 3 });
  engine.resize(100_000, 100_000);
  engine.fit(24);
  browser.flushFrames();
  assert.ok(browser.canvas.width <= 8192 && browser.canvas.height <= 8192);
  assert.ok(browser.canvas.width * browser.canvas.height <= 33_554_432);
  const labelCanvas = browser.container.children.find((c) => c.drawing);
  assert.ok(labelCanvas.width <= 8192 && labelCanvas.width * labelCanvas.height <= 33_554_432, 'the label overlay obeys the graph canvas caps');
  // Elongated extreme viewport triggers iterative cell-grid clamping while keeping <= 4096 cells.
  engine.resize(1_000_000, 100);
  browser.flushFrames();
  assert.ok(labelCanvas.width <= 8192 && labelCanvas.height <= 8192);
  // A wide graph draws its labels with one canvas pixel per device pixel, like the graph itself.
  engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, devicePixelRatio: 2 });
  engine.resize(2560, 1000);
  engine.fit(24);
  browser.flushFrames();
  assert.deepEqual([labelCanvas.width, labelCanvas.height], [5120, 2000]);
  assert.deepEqual([browser.canvas.width, browser.canvas.height], [5120, 2000]);
  engine.dispose();
});

test('Gl2Picker enforces async hover invalidation, submission ordering on wrap-around, and stalled-fence timeout', async (t) => {
  const browser = installFakeBrowser({ pixel: [0, 0, 11, 255] });
  t.after(() => browser.restore());
  const gl = globalThis.document.createElement('canvas').getContext('webgl2');

  // Reversed slot wrap-around: slot 0 queued (seq 1) & retired, slot 1 queued (seq 2 -> hit 10), slot 0 queued (seq 3 -> hit 20).
  // When both complete on the same poll, newer seq 3 (hit 20) wins over older seq 2 (hit 10).
  const pboData = new Map();
  let currentBoundPbo = null;
  let readIdx = 0;
  const payloads = [[0, 0, 2, 255], [0, 0, 11, 255], [0, 0, 21, 255]];
  const fenceReady = new Map();
  let fenceId = 0;
  gl.bindBuffer = (target, buf) => { if (target === gl.PIXEL_PACK_BUFFER) currentBoundPbo = buf; };
  gl.readPixels = () => { if (currentBoundPbo) pboData.set(currentBoundPbo, payloads[readIdx++]); };
  gl.fenceSync = () => { const f = { id: ++fenceId }; fenceReady.set(f, false); return f; };
  gl.clientWaitSync = (f) => (fenceReady.get(f) ? gl.ALREADY_SIGNALED : gl.TIMEOUT_EXPIRED);
  gl.getBufferSubData = (_target, _offset, dst) => { dst.set(pboData.get(currentBoundPbo) ?? [0, 0, 0, 0]); };
  let deletedFences = 0;
  gl.deleteSync = (f) => { deletedFences += 1; fenceReady.delete(f); };

  const picker = new Gl2Picker();
  // Queue seq 1 into slot 0 and finish it so activeSlot becomes 1.
  picker.requestAsyncHover(gl, 10, 10, 200, 200, 1, () => {});
  const f1 = [...fenceReady.keys()][0];
  fenceReady.set(f1, true);
  assert.equal(picker.pollAsyncHover(gl), 1);

  // Queue seq 2 into slot 1, then seq 3 into slot 0 (wrap-around!).
  picker.requestAsyncHover(gl, 20, 20, 200, 200, 1, () => {});
  picker.requestAsyncHover(gl, 30, 30, 200, 200, 1, () => {});
  for (const f of fenceReady.keys()) fenceReady.set(f, true);
  assert.equal(picker.pollAsyncHover(gl), 20, 'newer seq 3 overrides older seq 2 despite slot 0 < slot 1');

  // Stalled fence retires after 30 polls with no infinite spin.
  picker.requestAsyncHover(gl, 10, 10, 200, 200, 1, () => {});
  assert.equal(picker.hasPendingHover(), true);
  const deletedBeforeStall = deletedFences;
  for (let frame = 0; frame < 30; frame++) {
    assert.equal(picker.pollAsyncHover(gl), undefined);
  }
  assert.equal(picker.hasPendingHover(), false, 'stalled fence retired after 30 polls');
  assert.equal(deletedFences, deletedBeforeStall + 1);
  picker.dispose(gl);

  // Engine-level invalidation: pointerleave and setData cancel in-flight async hover fences (no phantom or OOB hover).
  const engineBrowser = installFakeBrowser({ pixel: [0, 0, 43, 255] });
  t.after(() => engineBrowser.restore());
  const hovers = [];
  const engine = createGraphGl2Engine();
  await engine.mount(engineBrowser.container, { hover: (h) => hovers.push(h), pick() {}, camera() {}, lost() {} });
  engine.resize(200, 200);
  const rawGl = engineBrowser.canvas.contexts.at(-1);
  let ready = false;
  rawGl.clientWaitSync = () => (ready ? rawGl.ALREADY_SIGNALED : rawGl.TIMEOUT_EXPIRED);
  rawGl.getBufferSubData = (_target, _offset, dst) => { dst.set([0, 0, 43, 255]); };
  engine.setData({ nodeCount: 100, source: new Uint32Array(), target: new Uint32Array() }, 1);
  engineBrowser.flushFrames();

  engineBrowser.canvas.dispatchEvent(pointerEvent('pointermove', { clientX: 50, clientY: 50 }));
  engineBrowser.flushFrames(); // queues async hover
  engineBrowser.canvas.dispatchEvent(pointerEvent('pointerleave')); // cancels pending hover!
  ready = true;
  engineBrowser.flushFrames();
  assert.ok(!hovers.includes(42), 'cancelled hover never fires after pointerleave');

  // Repeat across setData shrinking graph to 2 nodes -> never fires OOB 42.
  ready = false;
  hovers.length = 0;
  engineBrowser.canvas.dispatchEvent(pointerEvent('pointermove', { clientX: 50, clientY: 50 }));
  engineBrowser.flushFrames();
  engine.setData({ nodeCount: 2, source: new Uint32Array(), target: new Uint32Array() }, 2);
  ready = true;
  engineBrowser.flushFrames();
  assert.deepEqual(hovers, [], 'stale async hover cancelled by setData cannot report OOB index');

  // A pointer that comes to rest while both readbacks are busy is still looked up.
  ready = false;
  engine.setData({ nodeCount: 100, source: new Uint32Array(), target: new Uint32Array() }, 3);
  let answer = [0, 0, 11, 255];
  let reads = 0;
  const { readPixels } = rawGl;
  rawGl.readPixels = (...args) => { reads += 1; return readPixels?.apply(rawGl, args); };
  rawGl.getBufferSubData = (_target, _offset, dst) => { dst.set(answer); };
  for (const x of [20, 30, 40]) {
    engineBrowser.canvas.dispatchEvent(pointerEvent('pointermove', { clientX: x, clientY: 50 }));
    engineBrowser.flushFrames(1);
  }
  assert.equal(reads, 2, 'both readbacks are busy');
  ready = true;
  answer = [0, 0, 43, 255];
  engineBrowser.flushFrames();
  assert.equal(reads, 3, 'the resting position is read once a readback is free');
  engine.dispose();
});

test('graph-gl2 rolls back failed mount, cleans up partial initGpu, traps lazy shader errors, and releases pointer capture', async (t) => {
  // 1. host.rendering throwing during mount rolls back context, canvas, and listeners cleanly.
  const b1 = installFakeBrowser();
  t.after(() => b1.restore());
  const e1 = createGraphGl2Engine();
  await assert.rejects(
    e1.mount(b1.container, { hover() {}, pick() {}, camera() {}, lost() {}, rendering() { throw new Error('host boom'); } }),
    /host boom/u,
  );
  assert.equal(b1.container.children.length, 0);
  assert.equal(b1.gl.loseContextCalls, 1);
  e1.dispose();

  // 2. Partial initGpu failure (null VAO or bufferData throwing) cleans up prior GPU handles.
  const b2 = installFakeBrowser();
  t.after(() => b2.restore());
  const origCreate = globalThis.document.createElement;
  let vaoCalls = 0;
  globalThis.document.createElement = (tag) => {
    const c = origCreate(tag);
    c.contextFactory = (canvas) => {
      const gl = createFakeGl(canvas);
      gl.createVertexArray = () => (++vaoCalls === 3 ? null : {});
      return gl;
    };
    return c;
  };
  await assert.rejects(createGraphGl2Engine().mount(b2.container, { hover() {}, pick() {}, camera() {}, lost() {} }), /mesh buffers/u);
  assert.equal(b2.container.children.length, 0);

  // 3. bufferData throwing inside createMeshVao cleans up VAO/VBO/IBO.
  const b3 = installFakeBrowser();
  t.after(() => b3.restore());
  const origCreate3 = globalThis.document.createElement;
  let canvasCount3 = 0;
  globalThis.document.createElement = (tag) => {
    const c = origCreate3(tag);
    c.contextFactory = (canvas) => {
      const gl = createFakeGl(canvas);
      if (++canvasCount3 === 1) gl.state.fail.set('bufferData', new Error('vbo oom'));
      return gl;
    };
    return c;
  };
  await assert.rejects(createGraphGl2Engine().mount(b3.container, { hover() {}, pick() {}, camera() {}, lost() {} }), /vbo oom/u);

  // 4. Mid-drag contextlost & dispose release pointer capture, and lazy shader compile throws trigger host.lost('error') once.
  const b4 = installFakeBrowser();
  t.after(() => b4.restore());
  const lost = [];
  let restored = 0;
  const e4 = createGraphGl2Engine();
  await e4.mount(b4.container, { hover() {}, pick() {}, camera() {}, lost: (r, d) => lost.push([r, d]), restored: () => { restored += 1; } });
  e4.setData({ nodeCount: 2, source: new Uint32Array([0]), target: new Uint32Array([1]) }, 1);
  b4.flushFrames();
  b4.canvas.dispatchEvent(pointerEvent('pointerdown', { pointerId: 7, clientX: 10, clientY: 10 }));
  assert.equal(b4.canvas.hasPointerCapture(7), true);
  b4.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  assert.equal(b4.canvas.hasPointerCapture(7), false, 'contextlost releases active pointer capture');
  b4.canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(restored, 1);

  // Trigger lazy forced-colors shader compile failure inside tickFrame -> caught & reported once!
  b4.gl.fail.set('createShader', new Error('lazy compile fail'));
  e4.setStyle({ ...DEFAULT_LYRA_3D_STYLE, forcedColors: true });
  b4.flushFrames();
  assert.equal(lost.filter(([r]) => r === 'error').length, 1);
  // Context restore after terminal render failure is ignored.
  b4.canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(restored, 1);

  // disposeAll ensures WEBGL_lose_context and canvas.remove() still run even when deleteProgram throws.
  b4.gl.fail.set('deleteProgram', new Error('deleteProgram boom'));
  assert.throws(() => e4.dispose(), /deleteProgram boom/u);
  assert.equal(b4.gl.loseContextCalls, 1);
  assert.equal(b4.container.children.length, 0);
});

test('graph-gl2 preserves page scroll by default, supports opt-in wheelZoom, CSS-scaled pan, and secondary-button pan', async (t) => {
  const browser = installFakeBrowser({ pixel: [0, 0, 1, 255] });
  t.after(() => browser.restore());

  // Default engine does NOT hijack wheel events.
  const passive = createGraphGl2Engine();
  const passiveCam = [];
  await passive.mount(browser.container, { hover() {}, pick() {}, camera: (c) => passiveCam.push(c), lost() {} });
  const w1 = wheelEvent(-120);
  browser.canvas.dispatchEvent(w1);
  browser.flushFrames();
  assert.equal(w1.defaultPrevented, false);
  assert.equal(passiveCam.length, 0);
  passive.dispose();

  // Opt-in wheelZoom calls preventDefault only when predicate matches.
  const opted = createGraphGl2Engine({ wheelZoom: (event) => event.ctrlKey });
  const optedCam = [];
  const picks = [];
  await opted.mount(browser.container, { hover() {}, pick: (h) => picks.push(h), camera: (c) => optedCam.push(c), lost() {} });
  opted.resize(400, 300);
  opted.setData({ nodeCount: 2, positions: new Float32Array([-10, 0, 0, 10, 0, 0]), source: new Uint32Array([0]), target: new Uint32Array([1]) }, 1);
  const wIgnored = wheelEvent(-120, { ctrlKey: false });
  browser.canvas.dispatchEvent(wIgnored);
  assert.equal(wIgnored.defaultPrevented, false);
  const wZoom = wheelEvent(-120, { ctrlKey: true });
  browser.canvas.dispatchEvent(wZoom);
  browser.flushFrames();
  assert.equal(wZoom.defaultPrevented, true);
  assert.equal(optedCam.length, 1);

  // The callback may dispose the engine; nothing may start afterwards.
  const { setTimeout: realSetTimeout } = globalThis;
  let timers = 0;
  const closing = createGraphGl2Engine({ wheelZoom: () => { closing.dispose(); return true; } });
  const closingBrowser = installFakeBrowser();
  await closing.mount(closingBrowser.container, { hover() {}, pick() {}, camera() {}, lost() {} });
  globalThis.setTimeout = (...args) => { timers += 1; return realSetTimeout(...args); };
  try { closingBrowser.canvas.dispatchEvent(wheelEvent(-120)); } finally { globalThis.setTimeout = realSetTimeout; }
  assert.equal(timers, 0, 'no label timer after dispose');
  closingBrowser.restore();

  // Secondary-button pan + contextmenu suppression + no primary pick on right-click.
  browser.canvas.dispatchEvent(pointerEvent('pointerdown', { button: 2, pointerId: 3, clientX: 50, clientY: 50 }));
  browser.canvas.dispatchEvent(pointerEvent('pointerup', { button: 2, pointerId: 3, clientX: 50, clientY: 50 }));
  const menu = new Event('contextmenu', { cancelable: true });
  browser.canvas.dispatchEvent(menu);
  assert.equal(menu.defaultPrevented, true, 'right-button suppresses contextmenu');
  assert.equal(picks.length, 0, 'right-click does not trigger primary pick');
  // Unsuppressed contextmenu is not prevented.
  const menu2 = new Event('contextmenu', { cancelable: true });
  browser.canvas.dispatchEvent(menu2);
  assert.equal(menu2.defaultPrevented, false);
  opted.dispose();

  // CSS-scaled canvas pan matches 1x pan identically.
  const panDelta = async (scaleX, scaleY) => {
    const b = installFakeBrowser();
    try {
      const e = createGraphGl2Engine();
      let latest;
      await e.mount(b.container, { hover() {}, pick() {}, camera: (c) => { latest = c; }, lost() {} });
      e.resize(400, 300);
      b.canvas.getBoundingClientRect = () => ({ left: 10, top: 20, width: 400 * scaleX, height: 300 * scaleY });
      b.canvas.dispatchEvent(pointerEvent('pointerdown', { button: 1, pointerId: 5, clientX: 10 + 100 * scaleX, clientY: 20 + 100 * scaleY }));
      b.canvas.dispatchEvent(pointerEvent('pointermove', { button: 1, pointerId: 5, clientX: 10 + 140 * scaleX, clientY: 20 + 130 * scaleY }));
      b.canvas.dispatchEvent(pointerEvent('pointerup', { button: 1, pointerId: 5, clientX: 10 + 140 * scaleX, clientY: 20 + 130 * scaleY }));
      b.flushFrames();
      e.dispose();
      return latest.target;
    } finally { b.restore(); }
  };
  const plain = await panDelta(1, 1);
  const scaled = await panDelta(0.5, 2);
  assert.ok(Math.abs(plain.x - scaled.x) < 1e-9 && Math.abs(plain.y - scaled.y) < 1e-9);
});

test('EDGE_LINE_VERTEX_SHADER clips behind-camera endpoints cleanly and reentrant disposal leaves no state', async (t) => {
  assert.match(EDGE_LINE_VERTEX_SHADER, /dA\s*<\s*0\.0\s*&&\s*dB\s*<\s*0\.0/u);
  assert.match(EDGE_LINE_VERTEX_SHADER, /mix\(clipA,\s*clipB,/u);
  assert.doesNotMatch(EDGE_LINE_VERTEX_SHADER, /clipEnd\.w\s*<=\s*0\.0/u);

  const browser = installFakeBrowser();
  t.after(() => browser.restore());
  const e1 = createGraphGl2Engine();
  await e1.mount(browser.container, { hover() {}, pick() {}, camera() {}, lost() {} });
  e1.setData({
    nodeCount: 2,
    get source() { e1.dispose(); return new Uint32Array([0]); },
    target: new Uint32Array([1]),
  }, 1);
  assert.equal(e1.positionOf(0), null);

  const e2 = createGraphGl2Engine();
  await e2.mount(browser.container, { hover() {}, pick() {}, camera() {}, lost() {} });
  e2.setData({ nodeCount: 2, source: new Uint32Array([0]), target: new Uint32Array([1]) }, 1);
  e2.setAppearance({
    get nodeLabels() { e2.dispose(); return 'always'; },
  });
  assert.equal(e2.positionOf(0), null);

  const e3 = createGraphGl2Engine();
  await e3.mount(browser.container, { hover() {}, pick() {}, camera() {}, lost() {} });
  e3.setData({ nodeCount: 2, source: new Uint32Array([0]), target: new Uint32Array([1]) }, 1);
  e3.setPins({
    get indices() { e3.dispose(); return new Uint32Array([0]); },
    positions: new Float32Array([1, 2, 3]),
    pinned: new Uint8Array([1]),
  });
  assert.equal(e3.positionOf(0), null);

  const e4 = createGraphGl2Engine();
  await e4.mount(browser.container, { hover() {}, pick() {}, camera() {}, lost() {} });
  e4.setData({ nodeCount: 2, source: new Uint32Array([0]), target: new Uint32Array([1]) }, 1);
  e4.setState({
    get selected() { e4.dispose(); return new Set([0]); },
    dimmed: new Set(),
    hover: -1,
    focus: -1,
  });
  assert.equal(e4.positionOf(0), null);
});

test('a pointer that rests while the scene changes is looked up in the new scene', async (t) => {
  const browser = installFakeBrowser({ pixel: [0, 0, 1, 255], context2d: true });
  t.after(() => browser.restore());
  const engine = createEngine(), hovers = [];
  await engine.mount(browser.container, { hover: (item) => hovers.push(item), pick() {}, camera() {}, lost() {} });
  engine.resize(640, 480);
  const data = { nodeCount: 3, positions: new Float32Array([0, 0, 0, 5, 0, 0, 9, 0, 0]), source: new Uint32Array(), target: new Uint32Array() };
  engine.setData(data, 1);
  browser.flushFrames();
  const gl = browser.canvas.contexts.at(-1);
  let item = 0, ready = true, revision = 1;
  gl.clientWaitSync = () => (ready ? gl.ALREADY_SIGNALED : gl.TIMEOUT_EXPIRED);
  gl.getBufferSubData = (_target, _offset, pixel) => { pixel.set([0, 0, item + 1, 255]); };
  const frames = () => { for (let frame = 0; frame < 4; frame++) browser.flushFrames(); };
  const move = (x) => browser.canvas.dispatchEvent(pointerEvent('pointermove', { clientX: x, clientY: 50 }));
  const changes = {
    style: () => engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, pointSize: 20 + item }),
    data: () => engine.setData(data, revision += 1),
    resize: () => engine.resize(600, 400),
    pins: () => engine.setPins({ indices: new Uint32Array([1]), positions: new Float32Array([5, 1, 0]), pinned: new Uint8Array([1]) }),
  };
  for (const [name, change] of Object.entries(changes)) for (const asked of [false, true]) {
    ready = true; item = 0; move(10); frames();
    assert.equal(hovers.at(-1), 0);
    // The answer for the new position is not asked for yet, or still on its way.
    ready = false; item = 1; move(60);
    if (asked) browser.flushFrames();
    change(); ready = true; frames();
    assert.equal(hovers.at(-1), 1, `${name}, ${asked ? 'on its way' : 'waiting'}`);
  }
  // The question has its answer already, and the pointer rests.
  let answer = 1;
  changes.appearance = () => engine.setAppearance({ spatialAppearance: { nodeShapes: new Uint8Array([1, 1, 1]) } });
  for (const [name, change] of Object.entries(changes)) {
    answer = 1 - answer; item = answer; change(); frames();
    assert.equal(hovers.at(-1), answer, `${name}, settled`);
  }
  // New data gives the index a new meaning, so the same index is reported again.
  hovers.length = 0; changes.data(); frames(); frames();
  assert.deepEqual(hovers, [answer]);
  item = -1; engine.setData({ nodeCount: 0, source: new Uint32Array(), target: new Uint32Array() }, revision += 1); frames();
  assert.equal(hovers.at(-1), null, 'an item that is gone is not hovered');
  engine.setData(data, revision += 1);
  // A new point size can uncover another item under a pointer at rest; a pointer that left asks nothing.
  item = 2; engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, pointSize: 50 }); frames();
  assert.equal(hovers.at(-1), 2);
  browser.canvas.dispatchEvent(pointerEvent('pointerleave'));
  const count = hovers.length;
  engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, pointSize: 60 }); frames();
  assert.equal(hovers.length, count);
  engine.dispose();
});

test('the edge shader keeps exactly the parts of a curve in front of the camera, also with an end on the near plane', async (t) => {
  const browser = installFakeBrowser({ context2d: true });
  t.after(() => browser.restore());
  const engine = createEngine();
  await engine.mount(browser.container, { hover() {}, pick() {}, camera() {}, lost() {} });
  engine.resize(640, 480);
  engine.setData({ nodeCount: 2, source: new Uint32Array([0]), target: new Uint32Array([1]), spatialAppearance: { edgeCurvatures: new Float32Array([0.5]) } }, 1);
  browser.flushFrames();
  const shader = browser.gl.callsOf('shaderSource').flat(2).find((source) => typeof source === 'string' && source.includes('float frontParameter('));
  engine.dispose();
  const source = shader.slice(shader.indexOf('{', shader.indexOf('float frontParameter(')) + 1, shader.indexOf('\n}\n', shader.indexOf('float frontParameter(')));
  const body = source.replace(/\b(?:float|bool|vec2) (\w+) =/gu, 'let $1 =').replace(/\breturn ([^;]+);/gu, 'return { t: $1, range };');
  const clamp = (value, low, high) => typeof value === 'number' ? Math.min(Math.max(value, low), high) : { x: clamp(value.x, low, high), y: clamp(value.y, low, high) };
  const frontParameter = new Function('u', 'ga', 'gc', 'gb', 'vec2', 'clamp', 'mix', 'min', 'max', 'sqrt', 'floor', `let range;${body}`);
  const run = (u, ga, gc, gb) => frontParameter(u, ga, gc, gb, (x, y) => ({ x, y }), clamp, (a, b, f) => a + (b - a) * f, Math.min, Math.max, Math.sqrt, Math.floor);
  const values = [-3, -1, -0.25, 0, 0.25, 1, 3];
  for (const ga of values) for (const gc of values) for (const gb of values) {
    const at = (u) => ga * (1 - u) ** 2 + 2 * gc * u * (1 - u) + gb * u * u;
    const columns = Array.from({ length: 17 }, (_, column) => run(column / 16, ga, gc, gb).t);
    const split = columns.every((u) => u >= 0) && Array.from({ length: 99 }, (_, step) => columns[7] + (columns[8] - columns[7]) * (step + 1) / 100).some((u) => at(u) < -1e-9);
    const shown = (u) => columns.some((from, column) => column < 16 && !(split && column === 7) && from >= 0 && u >= from - 1e-9 && u <= columns[column + 1] + 1e-9);
    for (let step = 1; step < 200; step++) {
      const u = step / 200;
      if (Math.abs(at(u)) > 1e-9) assert.equal(shown(u), at(u) > 0, `${[ga, gc, gb]} at ${u}`);
    }
  }
  // A graphics card stores each step in 32 bits: an end far behind the camera must still be cut off.
  const f = Math.fround, exact = new Function('u', 'ga', 'gc', 'gb', 'vec2', 'clamp', 'mix', 'min', 'max', 'sqrt', 'floor', 'f',
    `let range;${source.replace(/\bfloat (\w+) = ([^;]+);/gu, 'let $1 = f($2);').replace(/\b(?:bool|vec2) (\w+) =/gu, 'let $1 =').replace(/\breturn ([^;]+);/gu, 'return { t: $1, range };')}`);
  for (const far of [-50, -5000, -1e6, -1e7]) for (const middle of [0, 1e-3, -1e-3, far / 2, far * 0.6, far * 2]) for (const near of [1e-6, 1e-4, 0.05, 1, 40]) for (const turned of [false, true]) {
    const ends = [f(far), f(middle), f(near)], [ga, gc, gb] = turned ? ends.reverse() : ends;
    const { t: u } = exact(turned ? 1 : 0, ga, gc, gb, (x, y) => ({ x, y }), clamp, (a, b, part) => a + (b - a) * part, Math.min, Math.max, Math.sqrt, Math.floor, f);
    const depth = ga * (1 - u) ** 2 + 2 * gc * u * (1 - u) + gb * u * u;
    assert.ok(Math.abs(depth) <= 1e-6 * Math.max(Math.abs(far), Math.abs(middle)) + near, `${[ga, gc, gb]} starts at ${u}, ${depth} from the plane`);
  }
});

test('graph-gl2 hit shapes follow new point and line sizes, and other style changes keep them', async (t) => {
  const browser = installFakeBrowser({ pixel: [0, 0, 1, 255], context2d: true });
  t.after(() => browser.restore());
  const engine = createEngine();
  await engine.mount(browser.container, { hover() {}, pick() {}, camera() {}, lost() {} });
  engine.resize(640, 480);
  engine.setData({ nodeCount: 2, positions: new Float32Array([0, 0, 0, 5, 0, 0]), source: new Uint32Array([0]), target: new Uint32Array([1]) }, 1);
  browser.flushFrames();
  const pickDraws = () => {
    const before = browser.gl.callsOf('drawElementsInstanced').length;
    engine.pick(320, 240);
    return browser.gl.callsOf('drawElementsInstanced').length - before;
  };
  assert.ok(pickDraws() > 0);
  assert.equal(pickDraws(), 0, 'an unchanged scene reuses its hit shapes');
  engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, background: '#222222' });
  browser.flushFrames();
  assert.equal(pickDraws(), 0);
  engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, background: '#222222', pointSize: 30 });
  assert.ok(pickDraws() > 0, 'a new point size is hit before the next frame');
  engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, background: '#222222', pointSize: 30, lineWidth: 9 });
  browser.flushFrames();
  assert.ok(pickDraws() > 0);
  engine.dispose();
});

test('graph-gl2 wheel zoom anchors on the pointer by default, handles CSS scale, limits without drift and supports zoomAnchor center', async (t) => {
  const start = { yaw: 0.25, pitch: -0.2, distance: 400, target: { x: 0, y: 0, z: 0 } };
  const units = (2 * start.distance * Math.tan(LYRA_3D_FIELD_OF_VIEW / 2)) / 300;
  const sy = Math.sin(start.yaw), cy = Math.cos(start.yaw), sp = Math.sin(start.pitch), cp = Math.cos(start.pitch);
  const pointer = { x: 320, y: 75 };
  const ox = pointer.x - 200, oy = pointer.y - 150;
  const anchor = {
    x: units * (cy * ox - sy * sp * oy),
    y: units * cp * oy,
    z: units * (-sy * ox - cy * sp * oy),
  };

  const runWheel = async (options, rect, clientX, clientY, deltas) => {
    const b = installFakeBrowser();
    try {
      const e = createGraphGl2Engine(options);
      const cams = [];
      await e.mount(b.container, { hover() {}, pick() {}, camera: (c) => cams.push(c), lost() {} });
      e.resize(400, 300);
      e.setData({ nodeCount: 1, positions: new Float32Array([anchor.x, anchor.y, anchor.z]), source: new Uint32Array(), target: new Uint32Array() }, 1);
      e.setCamera(start);
      b.canvas.getBoundingClientRect = () => rect;
      const before = e.project(0);
      for (const deltaY of deltas) {
        b.canvas.dispatchEvent(wheelEvent(deltaY, { clientX, clientY }));
        b.flushFrames();
      }
      const after = e.project(0);
      e.dispose();
      return { cams, before, after };
    } finally { b.restore(); }
  };

  // Default pointer anchor keeps the target-plane node fixed and roundtrips cleanly.
  const plain = await runWheel(
    { wheelZoom: () => true },
    { left: 10, top: 20, width: 400, height: 300 },
    10 + pointer.x,
    20 + pointer.y,
    [-120],
  );
  assert.ok(Math.hypot(plain.before.x - pointer.x, plain.before.y - pointer.y) < 1e-4);
  assert.ok(Math.hypot(plain.after.x - pointer.x, plain.after.y - pointer.y) < 0.5);
  assert.ok(plain.cams[0].distance < start.distance);
  assert.notDeepEqual(plain.cams[0].target, start.target);

  const roundtrip = await runWheel(
    { wheelZoom: () => true },
    { left: 10, top: 20, width: 400, height: 300 },
    10 + pointer.x,
    20 + pointer.y,
    [-120, 120],
  );
  assert.ok(Math.abs(roundtrip.cams.at(-1).distance - start.distance) < 1e-6);
  assert.ok(Math.abs(roundtrip.cams.at(-1).target.x - start.target.x) < 1e-6);
  assert.ok(Math.abs(roundtrip.cams.at(-1).target.y - start.target.y) < 1e-6);
  assert.ok(Math.abs(roundtrip.cams.at(-1).target.z - start.target.z) < 1e-6);

  // Scaled ancestor matches unscaled pointer zoom identically.
  const scaled = await runWheel(
    { wheelZoom: () => true },
    { left: 10, top: 20, width: 200, height: 600 },
    10 + pointer.x * 0.5,
    20 + pointer.y * 2,
    [-120],
  );
  assert.ok(Math.abs(scaled.cams[0].distance - plain.cams[0].distance) < 1e-9);
  assert.ok(Math.abs(scaled.cams[0].target.x - plain.cams[0].target.x) < 1e-9);
  assert.ok(Math.abs(scaled.cams[0].target.y - plain.cams[0].target.y) < 1e-9);
  assert.ok(Math.abs(scaled.cams[0].target.z - plain.cams[0].target.z) < 1e-9);

  // zoomAnchor: 'center' zooms without moving the target.
  const centered = await runWheel(
    { wheelZoom: () => true, zoomAnchor: 'center' },
    { left: 10, top: 20, width: 400, height: 300 },
    10 + pointer.x,
    20 + pointer.y,
    [-120],
  );
  assert.ok(Math.abs(centered.cams[0].distance - plain.cams[0].distance) < 1e-9);
  assert.deepEqual(centered.cams[0].target, start.target);

  // Built-in minimum distance (0.01) produces zero sideways drift across repeated turns.
  const b = installFakeBrowser();
  t.after(() => b.restore());
  const limited = createGraphGl2Engine({ wheelZoom: () => true });
  const limitCams = [];
  await limited.mount(b.container, { hover() {}, pick() {}, camera: (c) => limitCams.push(c), lost() {} });
  limited.resize(400, 300);
  limited.setCamera({ yaw: 0.2, pitch: 0.1, distance: 0.01, target: { x: 4, y: -6, z: 8 } });
  b.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300 });
  for (let i = 0; i < 5; i += 1) {
    b.canvas.dispatchEvent(wheelEvent(-200, { clientX: 350, clientY: 40 }));
    b.flushFrames();
  }
  assert.equal(limitCams.at(-1).distance, 0.01);
  assert.deepEqual(limitCams.at(-1).target, { x: 4, y: -6, z: 8 });
  limited.dispose();
});
