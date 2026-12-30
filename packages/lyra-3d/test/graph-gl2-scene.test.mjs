import assert from 'node:assert/strict';
import test from 'node:test';
import { LYRA_3D_MAX_BACKING_PIXELS } from '../dist/core/viewport-sizing.js';
import { createGraphEngine } from '../dist/graph/engine.js';
import { createEngine } from '../dist/graph-gl2/index.js';
import * as textures from '../dist/graph-gl2/gl2-data-texture.js';
import { triangleMesh } from './graph-node-mesh-fixtures.mjs';
import { installFakeBrowser, pointerEvent, recordBackingSizes, wheelEvent } from './fake-browser.mjs';

async function setup(t, options) {
  const parameters = { MAX_RENDERBUFFER_SIZE: 8192, MAX_TEXTURE_SIZE: 8192 };
  const browser = installFakeBrowser({ pixel: [0, 0, 0, 0], context2d: true, parameters });
  const engine = createEngine(options), cameras = [], lost = [], picks = [];
  t.after(() => { try { engine.dispose(); } finally { browser.restore(); } });
  await engine.mount(browser.container, { hover() {}, pick: (item, { double }) => picks.push(double), camera: (camera) => cameras.push(camera), lost: (reason) => lost.push(reason) });
  engine.resize(640, 480);
  return { browser, engine, cameras, lost, picks };
}
const pair = (extra) => ({ nodeCount: 2, positions: new Float32Array([0, 0, 0, 0, 0, 100]), source: new Uint32Array([0]), target: new Uint32Array([1]), ...extra });
const camera = { yaw: 0.3, pitch: 0.2, distance: 321, target: { x: 1, y: 2, z: 3 } };

test('a camera from the host is not reported back in place of a gesture', async (t) => {
  const { browser, engine, cameras } = await setup(t, { wheelZoom: () => true });
  engine.setData(pair(), 1);
  browser.flushFrames();
  const gestures = {
    drag: () => {
      browser.canvas.dispatchEvent(pointerEvent('pointerdown', { clientX: 50, clientY: 50 }));
      browser.canvas.dispatchEvent(pointerEvent('pointermove', { clientX: 90, clientY: 70 }));
      browser.canvas.dispatchEvent(pointerEvent('pointerup', { clientX: 90, clientY: 70 }));
    },
    wheel: () => browser.canvas.dispatchEvent(wheelEvent(120)),
  };
  const assignments = { setCamera: () => engine.setCamera(camera), fit: () => engine.fit(), focus: () => engine.focus(1) };
  for (const gesture of Object.values(gestures)) for (const [name, assign] of Object.entries(assignments)) {
    gesture(); browser.flushFrames();
    assert.equal(cameras.length, 1, 'a gesture alone is reported');
    gesture(); assign(); browser.flushFrames();
    assert.equal(cameras.length, 1, name);
    cameras.length = 0;
  }
});

test('a distant release without a pointer move does not activate the graph', async (t) => {
  const { browser, engine, picks } = await setup(t);
  engine.setData(pair(), 1);
  browser.flushFrames();
  for (const clientX of [70, 55]) {
    browser.canvas.dispatchEvent(pointerEvent('pointerdown', { clientX: 50, clientY: 50 }));
    browser.canvas.dispatchEvent(pointerEvent('pointerup', { clientX, clientY: 50 }));
    assert.deepEqual(picks, clientX === 70 ? [] : [false]);
  }
});

test('a click does nothing until the canvas shows the first graph', async (t) => {
  const { browser, engine, picks } = await setup(t);
  const press = () => { for (const type of ['pointerdown', 'pointerup', 'dblclick']) browser.canvas.dispatchEvent(pointerEvent(type, { clientX: 50, clientY: 50 })); };
  engine.setData(pair(), 1);
  press();
  assert.deepEqual(picks, []);
  browser.flushFrames();
  press();
  assert.deepEqual(picks, [false, true]);
});

for (const [name, prepare] of [
  ['without data', () => {}],
  ['after its context was restored', ({ browser, engine }) => {
    engine.setData(pair(), 1);
    browser.flushFrames();
    for (const type of ['webglcontextlost', 'webglcontextrestored']) browser.canvas.dispatchEvent(new Event(type));
  }],
  ['resized while a new graph waits', ({ browser, engine }) => {
    engine.setData(pair(), 1);
    browser.flushFrames();
    engine.setData(pair(), 2);
    engine.resize(320, 240);
  }],
]) {
  test(`a click on a blank canvas ${name} does nothing`, async (t) => {
    const context = await setup(t), { browser, picks } = context;
    const press = () => { for (const type of ['pointerdown', 'pointerup']) browser.canvas.dispatchEvent(pointerEvent(type, { clientX: 50, clientY: 50 })); };
    prepare(context);
    press();
    assert.deepEqual(picks, []);
    browser.flushFrames();
    press();
    assert.deepEqual(picks, [false]);
  });
}

test('resizing without new graph data clears clicks and lookups until the next picture', async (t) => {
  const { browser, engine, picks } = await setup(t);
  browser.gl.pixel = [0, 0, 1, 255];
  const click = () => {
    for (const type of ['pointerdown', 'pointerup', 'dblclick']) {
      browser.canvas.dispatchEvent(pointerEvent(type, { clientX: 50, clientY: 50 }));
    }
  };
  engine.setData(pair(), 1);
  browser.flushFrames();
  for (const sizes of [[[320, 240]], [[0, 0], [320, 240]]]) {
    for (const [width, height] of sizes) engine.resize(width, height);
    click();
    assert.deepEqual(picks, []);
    assert.equal(engine.pick(50, 50), null);
    browser.flushFrames();
    click();
    assert.deepEqual(picks.splice(0), [false, true]);
    assert.equal(engine.pick(50, 50), 0);
  }
});

test('a click counts while the graph is replaced on every frame, but only on the item that was shown', async (t) => {
  const { browser, engine, picks } = await setup(t);
  let revision = 1;
  const replace = () => engine.setData(pair(), revision++);
  const frame = () => { browser.flushFrames(); replace(); };
  const press = (between) => {
    for (const type of ['pointerdown', 'pointerup', 'dblclick']) { browser.canvas.dispatchEvent(pointerEvent(type, { clientX: 50, clientY: 50 })); between(); }
  };
  replace();
  browser.canvas.dispatchEvent(pointerEvent('pointermove', { clientX: 50, clientY: 50 }));
  frame();
  const { calls } = browser.gl;
  calls.length = 0;
  replace();
  assert.deepEqual(calls.filter(([name]) => name === 'readPixels'), [], 'new data alone reads nothing back');
  press(frame);
  assert.deepEqual(picks.splice(0), [false, true]);
  let reads = 0;
  Object.defineProperty(browser.gl, 'pixel', { get: () => [0, 0, ++reads === 1 ? 1 : 2, 0] });
  press(() => {});
  assert.deepEqual(picks, [], 'another item came to that place');
});

test('lookups between new data and its frame read the drawn graph, and the click after them still counts', async (t) => {
  const { browser, engine, picks } = await setup(t);
  const send = (...types) => { for (const type of types) browser.canvas.dispatchEvent(pointerEvent(type, { clientX: 50, clientY: 50 })); };
  const uploads = () => browser.gl.calls.filter(([name]) => name === 'texSubImage2D').length;
  engine.setData(pair(), 1);
  browser.flushFrames();
  send('pointerdown');
  engine.setData(pair(), 2);
  const before = uploads();
  engine.pick(50, 50);
  assert.equal(uploads(), before, 'the waiting graph is not uploaded');
  send('pointerup', 'dblclick');
  assert.deepEqual(picks, [false, true]);
});

test('a lookup before the next frame gives the row that the shown edge has in the new data', async (t) => {
  const { browser, engine } = await setup(t);
  Object.defineProperty(browser.gl, 'pixel', { get: () => [0, 0, 3, 255] });
  engine.setData(pair(), 1);
  browser.flushFrames();
  assert.equal(engine.pick(50, 50), 2);
  engine.setData(pair({ nodeCount: 3, positions: new Float32Array(9) }), 2);
  assert.equal(engine.pick(50, 50), 3);
  engine.setData(pair({ source: new Uint32Array(), target: new Uint32Array() }), 3);
  assert.equal(engine.pick(50, 50), null, 'the new data has no such edge');
});

test('a click on a canvas restored after another click does not count while new data waits', async (t) => {
  const { browser, engine, picks } = await setup(t);
  const click = () => { for (const type of ['pointerdown', 'pointerup']) browser.canvas.dispatchEvent(pointerEvent(type, { clientX: 50, clientY: 50 })); };
  engine.setData(pair(), 1);
  browser.flushFrames();
  engine.setData(pair(), 2);
  click();
  assert.deepEqual(picks, [false]);
  for (const type of ['webglcontextlost', 'webglcontextrestored']) browser.canvas.dispatchEvent(new Event(type));
  click();
  assert.deepEqual(picks, [false]);
});

for (const [name, nodeCount, item, expected] of [['another kind of item with the same number', 3, 2, []], ['the same edge with another number', 3, 3, [false]]]) {
  test(`a click on an edge ${expected.length ? 'counts for' : 'is not taken for'} ${name}`, async (t) => {
    const { browser, engine, picks } = await setup(t);
    const items = [2, item];
    engine.setData(pair(), 1);
    browser.flushFrames();
    engine.setData(pair({ nodeCount, positions: new Float32Array(nodeCount * 3) }), 2);
    Object.defineProperty(browser.gl, 'pixel', { get: () => [0, 0, items.shift() + 1, 255] });
    for (const type of ['pointerdown', 'pointerup']) browser.canvas.dispatchEvent(pointerEvent(type, { clientX: 50, clientY: 50 }));
    assert.deepEqual(picks, expected);
    assert.equal(items.length, 0);
  });
}

test('no step of a resize requests a graph or label canvas over the limits', async (t) => {
  const { browser, engine } = await setup(t);
  engine.setData(pair({ labels: ['a', 'b'], nodeLabels: 'always' }), 1);
  browser.flushFrames();
  const canvases = browser.container.children.map(recordBackingSizes);
  assert.equal(canvases.length, 2);
  for (const [width, height] of [[4096, 8192], [8192, 4096], [4096, 8192], [300, 200]]) { engine.resize(width, height); browser.flushFrames(); }
  for (const requests of canvases) {
    assert.deepEqual(requests.at(-1), [300, 200]);
    for (const [width, height] of requests) assert.ok(width * height <= LYRA_3D_MAX_BACKING_PIXELS, `${width}x${height}`);
  }
});

test('custom node meshes are refused before anything changes, and an empty list is not', async (t) => {
  const { engine } = await setup(t);
  engine.setData(pair(), 1);
  const mesh = triangleMesh();
  const moved = { positions: new Float32Array([7, 0, 0, 9, 0, 0]) };
  assert.throws(() => engine.setData(pair({ ...moved, spatialAppearance: { nodeMeshes: [null, mesh] } }), 2), /nodeMeshes; use @aceshooting\/lyra-3d\/graph/);
  assert.throws(() => engine.setAppearance({ spatialAppearance: { nodeMeshes: [mesh, null] } }), /nodeMeshes; use @aceshooting\/lyra-3d\/graph/);
  assert.deepEqual(engine.positionOf(0), { x: 0, y: 0, z: 0 });
  engine.setData(pair({ ...moved, spatialAppearance: { nodeMeshes: [null, null] } }), 2);
  assert.deepEqual(engine.positionOf(0), { x: 7, y: 0, z: 0 });
});

test('fit frames curves as the /graph engine does', async (t) => {
  const { engine } = await setup(t);
  for (const [revision, spatialAppearance] of [{ edgeCurvatures: new Float32Array([1]) }, { sizeUnits: 'world', edgeCurvatures: new Float32Array([-0.3]) },
    { edgeCurvatures: new Float32Array([1]), dangling: new Uint8Array([1]) }, { edgeCurvatures: new Float32Array([0]) }].entries()) {
    const graph = createGraphEngine(), data = pair({ sizes: new Float32Array([4, 30]), spatialAppearance });
    if (spatialAppearance.dangling) data.target = new Uint32Array([0]);
    graph.setData(data, 1); graph.resize(640, 480);
    engine.setData(data, revision + 1);
    assert.deepEqual(engine.fit(20), graph.fit(20));
    graph.dispose();
  }
});

test('self-loops are drawn from a list of their rows, which is replaced only when they change', async (t) => {
  const { browser, engine } = await setup(t);
  const draws = (action) => {
    const before = browser.gl.callsOf('drawElementsInstanced').length;
    action(); browser.flushFrames();
    return browser.gl.callsOf('drawElementsInstanced').slice(before).map((call) => [call[2], call[5]]);
  };
  const graph = (rows, extra) => ({ nodeCount: 80, source: Uint32Array.from({ length: 100 }, (_, row) => row % 80), target: Uint32Array.from({ length: 100 }, (_, row) => (row + (rows.includes(row) ? 0 : 1)) % 80), ...extra });
  // Lines, or one batch of ribbons, then the loops, then the nodes.
  assert.deepEqual(draws(() => engine.setData(graph([]), 1)).length, 2);
  assert.deepEqual(draws(() => engine.setData(graph([3, 60]), 2)), [[1024, 1], [96, 2], [512, 1]]);
  const uploads = browser.gl.callsOf('bufferData').length;
  assert.equal(draws(() => engine.setCamera(camera)).length, 3);
  assert.equal(browser.gl.callsOf('bufferData').length, uploads);
  const focus = (item) => engine.setState({ selected: new Set(), dimmed: new Set(), hover: -1, focus: item });
  assert.deepEqual(draws(() => focus(80 + 7)), [[1024, 1], [96, 3], [512, 1]], 'a focused line gets a ribbon');
  assert.deepEqual(draws(() => focus(7))[1], [96, 2], 'a node adds none');
  // Edges 1, 2 and 5 stand out; edge 3 is a loop and drawn already.
  assert.deepEqual(draws(() => engine.setState({ selected: new Set([4, 81, 82, 83]), dimmed: new Set(), hover: 85, focus: 82 }))[1], [96, 5]);
  focus(-1); browser.flushFrames();
  const hidden = new Float32Array(100).fill(3); hidden[60] = 0;
  assert.deepEqual(draws(() => engine.setAppearance({ spatialAppearance: { edgeWidths: hidden } }))[1], [96, 1]);
  assert.deepEqual(draws(() => engine.pick(5, 5))[1], [96, 1], 'and they are hit');
  browser.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  assert.deepEqual(draws(() => browser.canvas.dispatchEvent(new Event('webglcontextrestored')))[1], [96, 1]);
});

test('a loop list that cannot be allocated ends the engine once and leaves no half of it', async (t) => {
  for (const name of ['createVertexArray', 'createBuffer']) {
    const { browser, engine, lost } = await setup(t), gl = browser.canvas.contexts.at(-1);
    gl[name] = () => null;
    engine.setData({ nodeCount: 1, source: new Uint32Array([0]), target: new Uint32Array([0]) }, 1);
    browser.flushFrames();
    assert.deepEqual(lost, ['error']);
    engine.dispose(); browser.restore();
  }
});

test('whole pairs of dashes stay in the flags and other patterns share a table', () => {
  const pack = (...dashes) => { const { bits, table } = textures.packEdgeDashes(dashes); return [[...bits], [...table]]; };
  assert.deepEqual(pack([], [0, 0], [8, 4], [9], [255, 1]), [[0, 0, (8 << 3) | (4 << 11), (9 << 3) | (9 << 11), (255 << 3) | (1 << 11)], []]);
  assert.deepEqual(pack([0, 0, 0]), [[0], []], 'no length at all is a solid line');
  assert.deepEqual(pack([8, 4, 1, 4], [1, 2], [256, 1], [8, 4, 1, 4]), [[4, (1 << 3) | (2 << 11), 4 | (1 << 3), 4], [17, 4, 0, 0, 8, 12, 13, 17, 257, 2, 0, 0, 256, 257, 0, 0]]);
  assert.deepEqual(pack([1.5]), [[4], [3, 2, 0, 0, 1.5, 3, 0, 0]], 'one length is the stroke and the gap');
  // The third round of three lengths starts with a stroke again.
  assert.deepEqual(pack([3, 2, 1]), [[4], [12, 6, 0, 0, 3, 5, 6, 9, 11, 12, 0, 0, 0, 0, 0, 0]]);
});

test('a frame is requested from and cancelled in the window of the container', async (t) => {
  const { browser, engine } = await setup(t);
  browser.flushFrames();
  const frames = new Set();
  const view = {
    requestAnimationFrame() { assert.equal(this, view); frames.add(7); return 7; },
    cancelAnimationFrame(id) { assert.equal(this, view); frames.delete(id); },
  };
  browser.container.ownerDocument = { defaultView: view };
  let foreign = 0;
  globalThis.cancelAnimationFrame = () => { foreign += 1; };
  engine.setData(pair(), 1);
  assert.equal(frames.size, 1);
  engine.dispose();
  assert.deepEqual([frames.size, foreign], [0, 0]);
});
