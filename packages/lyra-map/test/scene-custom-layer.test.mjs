import assert from 'node:assert/strict';
import test from 'node:test';
import { createSceneLayer } from '../src/scene/custom-layer.mjs';

const flush = async () => { for (let index = 0; index < 12; index++) await Promise.resolve(); };

function fixture(options = {}) {
  const layers = new Map(), events = new Map(), canvasEvents = new Map(), calls = { repaint: 0, prepare: 0, removed: [] };
  const gl = { isContextLost: () => lostContext };
  let lostContext = false, styleLoaded = options.styleLoaded ?? true, terrain = null, elevation = 120, zoom = 4.5;
  const canvas = {
    width: 800, height: 600,
    addEventListener(name, listener) { canvasEvents.set(name, listener); },
    removeEventListener(name, listener) { if (canvasEvents.get(name) === listener) canvasEvents.delete(name); }
  };
  const map = {
    addLayer(layer, before) { layers.set(layer.id, { layer, before }); layer.onAdd(map, gl); },
    removeLayer(id) { calls.removed.push(id); const entry = layers.get(id); layers.delete(id); entry?.layer.onRemove?.(map, gl); },
    getLayer: id => layers.get(id)?.layer,
    getCanvas: () => canvas,
    isStyleLoaded: () => styleLoaded,
    triggerRepaint() { calls.repaint++; },
    getCenter: () => ({ lng: 6, lat: 49 }),
    getZoom: () => zoom,
    getTerrain: () => terrain,
    queryTerrainElevation: () => elevation,
    getPixelRatio: () => 2,
    on(name, listener) { if (options.events?.includes(name) === false) throw new Error('Unknown event'); const set = events.get(name) ?? new Set(); set.add(listener); events.set(name, set); },
    off(name, listener) { events.get(name)?.delete(listener); },
    ...(options.prepare === false ? {} : { prepareFeatures() { calls.prepare++; return Promise.resolve(); } })
  };
  const args = {
    shaderData: { variantName: 'mercator', define: '#define PROJECTION_MERCATOR', vertexShaderPrelude: 'vec4 projectTileFor3D(vec2 p, float z) { return vec4(p, z, 1.0); }' },
    getProjectionData({ tileID }) {
      const size = 2 ** tileID.canonical.z;
      return {
        mainMatrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
        fallbackMatrix: [1 / 4096, 0, 0, 0, 0, -1 / 4096, 0, 0, 0, 0, 1 / 1000, 0, -1, 1, 0, 1],
        tileMercatorCoords: [tileID.canonical.x / size, tileID.canonical.y / size, 1 / (8192 * size), 1 / (8192 * size)],
        clippingPlane: [0, 0, 1, -1 / 3], projectionTransition: 0
      };
    }
  };
  const controller = new AbortController(), states = [], instances = [];
  const layer = {
    id: 'cone', label: 'Coverage cone',
    create(context) {
      const instance = { context, frames: [], disposed: 0, contextLostAtDispose: undefined,
        render(frame) { instance.frames.push(frame); options.render?.(frame, instance); },
        dispose() { instance.disposed++; instance.contextLostAtDispose = context.gl.isContextLost(); },
        ...options.instance };
      instances.push(instance);
      return instance;
    },
    ...options.layer
  };
  const host = { signal: controller.signal, onState: (state, code) => states.push(code ? `${state}/${code}` : state),
    ...(options.reducedMotion ? { reducedMotion: options.reducedMotion } : {}) };
  const handle = createSceneLayer(map, layer, host);
  return {
    map, handle, layers, events, canvasEvents, calls, states, instances, controller, args, gl,
    native: () => [...layers.values()][0]?.layer,
    render(method = 'render') { const native = [...layers.values()][0]?.layer; native?.[method]?.(gl, args); },
    fire(name, event = {}) { for (const listener of [...events.get(name) ?? []]) listener(event); },
    canvas(name) { canvasEvents.get(name)?.(); },
    setTerrain(value) { terrain = value; },
    setElevation(value) { elevation = value; },
    setStyleLoaded(value) { styleLoaded = value; },
    setZoom(value) { zoom = value; },
    loseContext(value) { lostContext = value; }
  };
}

test('installs a native 3D custom layer and serves a fresh instance a geographic frame', async () => {
  const item = fixture({ reducedMotion: () => true, layer: { before: 'labels' } });
  item.map.addLayer({ id: 'labels', type: 'background', onAdd() {} });
  await flush();
  const native = item.native();
  assert.equal(native.id === 'labels' ? [...item.layers.values()][1].layer.type : native.type, 'custom');
  const entry = [...item.layers.values()].find(value => value.layer.type === 'custom');
  assert.equal(entry.layer.renderingMode, '3d'); assert.equal(entry.before, 'labels');
  assert.match(entry.layer.id, /^scene-layer-\d+$/u); assert.equal(item.calls.prepare, 1);
  assert.deepEqual(item.states, ['loading']);
  entry.layer.render(item.gl, item.args); await flush();
  assert.equal(item.instances.length, 1);
  const [instance] = item.instances, frame = instance.frames[0];
  assert.equal(instance.context.gl, item.gl);
  assert.equal(frame.width, 400); assert.equal(frame.height, 300); assert.equal(frame.pixelRatio, 2);
  assert.equal(frame.reducedMotion, true); assert.equal(frame.projectionStamp.layout.tileZoom, 4);
  assert.deepEqual(item.states, ['loading', 'ready']);
  item.handle.dispose(); item.handle.dispose();
  assert.equal(instance.disposed, 1); assert.equal(item.layers.has(entry.layer.id), false);
  assert.equal(item.canvasEvents.size, 0);
  assert.equal([...item.events.values()].every(set => set.size === 0), true);
});

test('frames project sea-level and terrain-relative positions through engine projection data', async () => {
  const seen = [];
  const item = fixture({ render(frame, instance) {
    const sea = frame.geographic.resolve({ lngLat: [6, 49], altitude: 50 });
    const relative = frame.geographic.resolve({ lngLat: [6, 49], altitude: 10, altitudeReference: 'terrain' });
    const origin = instance.context.geographic.frameFor(sea);
    const shader = frame.geographic.shader(origin);
    seen.push({ sea, relative, key: shader.key, encoded: frame.geographic.encode(sea, origin) });
  } });
  await flush();
  item.render(); await flush();
  assert.equal(seen[0].sea.altitude, 50); assert.equal(seen[0].relative.status, 'terrain-unavailable');
  assert.match(seen[0].key, /mercator$/u); assert.equal(seen[0].encoded[2], 50);
  item.setTerrain({ source: 'dem' }); item.fire('terrain');
  item.render(); await flush();
  assert.deepEqual([seen[1].relative.status, seen[1].relative.altitude], ['resolved', 130]);
  item.setElevation(null); item.fire('move');
  item.render(); await flush();
  assert.equal(seen[2].relative.status, 'terrain-pending');
  item.handle.dispose();
});

test('a tile-relative vertical perspective frame keeps scene positions relative to the planet center', async () => {
  let snapshot;
  const item = fixture({ render(frame, instance) {
    const point = frame.geographic.resolve({ lngLat: [6, 49] });
    snapshot = frame.geographic.captureProjection(instance.context.geographic.frameFor(point));
  } });
  const tileProjection = item.args.getProjectionData;
  const planet = tileProjection({ tileID: { canonical: { z: 0, x: 0, y: 0 } } });
  item.args.defaultProjectionData = planet;
  item.args.getProjectionData = params => ({ ...tileProjection(params), tileOrigin: [0, 1, 1, 1],
    tileOriginPosition: [8192, 0], clippingPlane: [0, 0, 1, 1], mainMatrix: Array(16).fill(2), projectionTransition: 1 });
  await flush(); item.render(); await flush();
  assert.deepEqual(snapshot.mainMatrix, planet.mainMatrix);
  assert.deepEqual(snapshot.clippingPlane, planet.clippingPlane.map(Math.fround));
  assert.notDeepEqual(snapshot.tileMercatorCoords, planet.tileMercatorCoords);
  item.handle.dispose();
});

test('a terrain query without engine support reports unavailable terrain', async () => {
  const seen = [];
  const item = fixture({ render(frame) { seen.push(frame.geographic.resolve({ lngLat: [0, 0], altitudeReference: 'terrain' }).status); } });
  item.setTerrain({ source: 'dem' }); delete item.map.queryTerrainElevation;
  item.map.getTerrain = () => { throw new Error('removed'); };
  await flush(); item.render(); await flush();
  assert.deepEqual(seen, ['terrain-unavailable']);
  item.handle.dispose();
});

test('style replacement retires the instance and the next style load remounts a fresh one', async () => {
  const item = fixture({ prepare: false });
  await flush(); item.render(); await flush();
  const first = item.native();
  item.handle.invalidateStyle();
  assert.equal(item.instances[0].disposed, 1); assert.equal(item.layers.size, 0);
  item.handle.requestFrame();
  item.fire('style.load'); await flush();
  assert.notEqual(item.native(), first); item.render(); await flush();
  assert.equal(item.instances.length, 2);
  item.handle.invalidateStyle(); item.handle.styleReady(); item.handle.styleReady(); await flush();
  item.render(); await flush();
  assert.equal(item.instances.length, 3); assert.equal(item.instances[1].disposed, 1);
  item.handle.dispose();
});

test('context loss disposes without GL work and restoration remounts', async () => {
  const item = fixture();
  await flush(); item.render(); await flush();
  item.loseContext(true); item.canvas('webglcontextlost'); item.canvas('webglcontextlost');
  assert.equal(item.instances[0].disposed, 1); assert.equal(item.instances[0].contextLostAtDispose, true);
  assert.equal(item.states.at(-1), 'unavailable/context-lost');
  assert.equal(await item.handle.pick([1, 2]), null);
  item.loseContext(false); item.canvas('webglcontextrestored'); item.canvas('webglcontextrestored'); await flush();
  item.render(); await flush();
  assert.equal(item.instances.length, 2); assert.equal(item.states.at(-1), 'ready');
  item.handle.dispose();
  item.canvas('webglcontextrestored');
});

test('picking asks the current instance and rejects stale or malformed results', async () => {
  let result = { id: 'beam', position: { lngLat: [6, 49], altitude: 30, altitudeReference: 'terrain' } }, gate;
  const item = fixture({ instance: {
    pick: async (point, revision) => { if (gate) await gate; return typeof result === 'function' ? result(point, revision) : result; },
    items: () => [{ id: 'beam', label: 'Beam', position: { lngLat: [6, 49] } }, { id: 'x', label: '', position: { lngLat: [0, 0] } }, null]
  } });
  assert.equal(await item.handle.pick([1, 2]), null, 'no instance before the first frame');
  await flush(); item.render(); await flush();
  assert.deepEqual(await item.handle.pick([1, 2]), { id: 'beam', position: { lngLat: [6, 49], altitude: 30, altitudeReference: 'terrain' } });
  assert.deepEqual(item.handle.items(), [{ id: 'beam', label: 'Beam', position: { lngLat: [6, 49] } }]);
  for (const [value, expected] of [
    [{ id: 'plain' }, { id: 'plain' }], [{ id: ' ' }, null], [null, null], [{ id: 'bad', position: { lngLat: [1] } }, { id: 'bad' }],
    [{ id: 'bad', position: { lngLat: [1, 2], altitudeReference: 'moon' } }, { id: 'bad' }],
    [Object.defineProperty({}, 'id', { get: () => 'x' }), null]
  ]) { result = value; assert.deepEqual(await item.handle.pick([1, 2]), expected); }
  result = () => { throw new Error('gpu'); };
  assert.equal(await item.handle.pick([1, 2]), null);
  for (const point of [[1], [1, Number.NaN], 'xy']) assert.equal(await item.handle.pick(point), null);
  let release; gate = new Promise(done => { release = done; }); result = { id: 'late' };
  const late = item.handle.pick([1, 2]); item.fire('move'); release();
  assert.equal(await late, null, 'a newer view makes the pick stale');
  item.instances[0].items = () => { throw new Error('items'); };
  assert.deepEqual(item.handle.items(), []);
  item.instances[0].items = () => 'nope';
  assert.deepEqual(item.handle.items(), []);
  item.handle.dispose();
  assert.deepEqual(item.handle.items(), []);
});

test('render failures report unavailable and remain retired until a remount', async () => {
  const item = fixture({ render() { throw new Error('shader'); } });
  await flush(); item.render(); await flush();
  assert.equal(item.states.at(-1), 'unavailable/render'); assert.equal(item.layers.size, 0);
  assert.deepEqual(item.handle.items(), []);
  item.handle.dispose();
});

test('a style that is still loading defers installation until a later render', async () => {
  const item = fixture({ styleLoaded: false });
  await flush();
  assert.equal(item.layers.size, 0);
  item.fire('render'); await flush();
  assert.equal(item.layers.size, 0);
  item.setStyleLoaded(true); item.fire('render'); await flush();
  assert.equal(item.layers.size, 1);
  item.fire('render');
  item.handle.setVisible(false); item.handle.requestFrame(); assert.equal(item.calls.repaint, 0);
  item.handle.setVisible(true); item.handle.requestFrame(); assert.ok(item.calls.repaint >= 1);
  item.map.triggerRepaint = () => { throw new Error('removed'); };
  item.handle.requestFrame(); assert.equal(item.states.at(-1), 'unavailable/engine');
  item.handle.dispose();
});

test('invalid view, layer and host input is refused', async () => {
  const item = fixture();
  await flush();
  item.setZoom(Number.NaN); item.fire('move');
  assert.equal(item.states.at(-1), 'unavailable/engine');
  item.handle.invalidateStyle(); item.fire('style.load');
  assert.equal(item.states.at(-1), 'unavailable/engine');
  item.handle.dispose();
  const base = fixture();
  for (const [map, layer, host] of [
    [{}, {}, {}],
    [base.map, { id: '', label: 'x', create() {} }, { signal: base.controller.signal }],
    [base.map, { id: 'x', label: 'x', create() {}, before: '' }, { signal: base.controller.signal }],
    [base.map, { id: 'x', label: 'x', create() {} }, { signal: {} }],
    [base.map, { id: 'x', label: 'x', create() {} }, { signal: base.controller.signal, onState: 1 }],
    [base.map, Object.defineProperty({ label: 'x', create() {} }, 'id', { get: () => 'x' }), { signal: base.controller.signal }],
    [base.map, null, { signal: base.controller.signal }],
    [{ ...base.map, getCanvas: () => ({}) }, { id: 'x', label: 'x', create() {} }, { signal: base.controller.signal }]
  ]) assert.throws(() => createSceneLayer(map, layer, host), TypeError);
  base.handle.dispose();
});

test('aborting the host signal disposes, and an aborted signal never installs', async () => {
  const item = fixture({ render(_frame, instance) { void instance; } });
  await flush(); item.render(); await flush();
  item.map.off = () => { throw new Error('removed'); };
  item.controller.abort();
  assert.equal(item.instances[0].disposed, 1); assert.equal(item.layers.size, 0);
  item.handle.invalidateStyle(); item.fire('render');
  const controller = new AbortController(); controller.abort();
  const states = [];
  createSceneLayer(item.map, { id: 'x', label: 'x', create() {} }, { signal: controller.signal, onState: state => states.push(state) });
  await flush();
  assert.equal(item.layers.size, 0); assert.deepEqual(states, []);
});

test('host state callbacks that throw stay isolated', async () => {
  const controller = new AbortController(), layers = new Map();
  const item = fixture();
  const map = { ...item.map, addLayer(layer) { layers.set(layer.id, layer); layer.onAdd(map, item.gl); },
    getLayer: id => layers.get(id), removeLayer: id => layers.delete(id) };
  const handle = createSceneLayer(map, { id: 'x', label: 'x', create: () => ({ render() {}, dispose() {} }) },
    { signal: controller.signal, onState() { throw new Error('host'); } });
  await flush();
  [...layers.values()][0].render(item.gl, item.args); await flush();
  assert.equal(layers.size, 1);
  handle.dispose(); item.handle.dispose();
});

test('a missing before anchor waits without per-frame remounts and installs once the anchor exists', async () => {
  const item = fixture({ layer: { before: 'labels' } });
  await flush();
  assert.equal(item.calls.prepare, 1); assert.equal(item.layers.size, 0);
  for (let index = 0; index < 3; index++) { item.fire('render'); await flush(); }
  assert.equal(item.calls.prepare, 1, 'an absent anchor does not re-prepare on every frame');
  item.map.addLayer({ id: 'labels', type: 'background', onAdd() {} });
  item.fire('render'); await flush();
  assert.ok([...item.layers.values()].some(value => value.layer.type === 'custom'));
  item.handle.dispose();
});

test('a native removal outside the layer retires picking and items', async () => {
  const item = fixture({ instance: { pick: async () => ({ id: 'beam' }), items: () => [{ id: 'beam', label: 'Beam', position: { lngLat: [6, 49] } }] } });
  await flush(); item.render(); await flush();
  assert.deepEqual(await item.handle.pick([1, 2]), { id: 'beam' });
  item.map.removeLayer(item.native().id);
  assert.equal(item.instances[0].disposed, 1);
  assert.equal(await item.handle.pick([1, 2]), null); assert.deepEqual(item.handle.items(), []);
  item.handle.dispose();
});

test('another layer with the same id does not revive a removed one', async () => {
  let answer, interactions = 0;
  const item = fixture({ instance: { pick: () => new Promise(resolve => { answer = resolve; }), setInteraction() { interactions++; },
    items: () => [{ id: 'beam', label: 'Beam', position: { lngLat: [6, 49] } }] } });
  await flush(); item.render(); await flush();
  const { id } = item.native(), picked = item.handle.pick([1, 2]);
  await flush();
  item.map.removeLayer(id); item.map.addLayer({ id, type: 'background', onAdd() {} });
  answer({ id: 'beam' });
  assert.equal(await picked, null); assert.deepEqual(item.handle.items(), []);
  item.handle.setInteraction({ hoveredId: 'beam' });
  assert.equal(interactions, 0);
  item.handle.dispose();
});

test('a hidden layer answers no pick', async () => {
  const item = fixture({ instance: { pick: async () => ({ id: 'beam' }) } });
  await flush(); item.render(); await flush();
  item.handle.setVisible(false);
  assert.equal(await item.handle.pick([1, 2]), null);
  item.handle.setVisible(true);
  assert.deepEqual(await item.handle.pick([1, 2]), { id: 'beam' });
  item.handle.dispose();
});

test('a style load during context loss still remounts after restoration', async () => {
  const item = fixture();
  await flush(); item.render(); await flush();
  item.handle.invalidateStyle();
  item.loseContext(true); item.canvas('webglcontextlost');
  item.fire('style.load'); await flush();
  item.loseContext(false); item.canvas('webglcontextrestored'); await flush();
  item.render(); await flush();
  assert.equal(item.instances.length, 2); assert.equal(item.states.at(-1), 'ready');
  item.handle.dispose();
});

test('a zero-size canvas skips frames without retiring the layer', async () => {
  const item = fixture();
  await flush(); item.render(); await flush();
  const canvas = item.map.getCanvas();
  canvas.width = 0; canvas.height = 0;
  item.render(); await flush();
  assert.equal(item.instances[0].disposed, 0); assert.equal(item.states.at(-1), 'ready'); assert.equal(item.layers.size, 1);
  canvas.width = 800; canvas.height = 600;
  item.render(); await flush();
  assert.equal(item.instances.length, 1); assert.equal(item.instances[0].frames.length, 2);
  item.handle.dispose();
});

test('a canvas clamped below the requested pixel ratio reports its CSS size and effective ratio', async () => {
  const item = fixture();
  Object.assign(item.map.getCanvas(), { width: 600, height: 450, clientWidth: 400, clientHeight: 300 });
  await flush(); item.render(); await flush();
  const [frame] = item.instances[0].frames;
  assert.equal(frame.width, 400); assert.equal(frame.height, 300); assert.equal(frame.pixelRatio, 1.5);
  item.handle.dispose();
});

test('a native subscription failure during construction releases earlier listeners', () => {
  const item = fixture(); item.handle.dispose();
  const registered = new Set(); let count = 0;
  const map = { ...item.map,
    on(name, listener) { if (++count === 3) throw new Error('native'); registered.add(listener); },
    off(_name, listener) { registered.delete(listener); } };
  assert.throws(() => createSceneLayer(map, { id: 'x', label: 'x', create() {} }, { signal: new AbortController().signal }));
  assert.equal(registered.size, 0); assert.equal(item.canvasEvents.size, 0);
});

test('setInteraction forwards hoveredId and focusedId, replays after remount, and isolates invalid or throwing calls', async () => {
  const received = [];
  let failOnce = false;
  const item = fixture({
    instance: {
      setInteraction(state) {
        if (failOnce) { failOnce = false; throw new Error('interaction failed'); }
        received.push(state);
      }
    }
  });
  // Before mount, setInteraction stores the state and replays it on first instance creation.
  item.handle.setInteraction({ hoveredId: 'a', focusedId: 'b' });
  await flush(); item.render(); await flush();
  assert.deepEqual(received, [{ hoveredId: 'a', focusedId: 'b' }]);
  // Subsequent updates forward immediately with defined interaction fields.
  item.handle.setInteraction({ hoveredId: 'c' });
  assert.deepEqual(received.at(-1), { hoveredId: 'c' });
  // Invalid inputs are ignored without clobbering stored state; throwing instance callbacks are isolated.
  assert.doesNotThrow(() => item.handle.setInteraction(null));
  assert.doesNotThrow(() => item.handle.setInteraction({ hoveredId: 42 }));
  failOnce = true;
  assert.doesNotThrow(() => item.handle.setInteraction({ focusedId: 'd' }));
  // Remount after style reload replays the last valid interaction state.
  item.handle.invalidateStyle(); item.fire('style.load'); await flush();
  item.render(); await flush();
  assert.equal(item.instances.length, 2);
  assert.deepEqual(received.at(-1), { focusedId: 'd' });
  item.handle.dispose();
  assert.doesNotThrow(() => item.handle.setInteraction({ hoveredId: 'after-dispose' }));
});

test('omitted host.reducedMotion falls back to matchMedia prefers-reduced-motion', async () => {
  const original = globalThis.matchMedia;
  try {
    let matches = true;
    globalThis.matchMedia = query => ({ matches: query === '(prefers-reduced-motion: reduce)' && matches });
    const reduced = fixture();
    await flush(); reduced.render(); await flush();
    assert.equal(reduced.instances[0].frames[0].reducedMotion, true);
    matches = false;
    reduced.render(); await flush();
    assert.equal(reduced.instances[0].frames[1].reducedMotion, false);
    globalThis.matchMedia = () => { throw new Error('unavailable'); };
    reduced.render(); await flush();
    assert.equal(reduced.instances[0].frames[2].reducedMotion, false);
    reduced.handle.dispose();
  } finally {
    if (original === undefined) delete globalThis.matchMedia;
    else globalThis.matchMedia = original;
  }
});

async function renders(item, count = 4) { for (let index = 0; index < count; index++) { item.fire('render'); await flush(); } }

test('a failed installation is reported once and never retried by later renders', async () => {
  for (const arrange of [
    map => { map.prepareFeatures = () => Promise.reject(new Error('chunk')); },
    map => { map.addLayer = () => { throw new Error('refused'); }; }
  ]) {
    const item = fixture({ styleLoaded: false });
    arrange(item.map);
    let attempts = 0;
    const { prepareFeatures } = item.map;
    item.map.prepareFeatures = (...args) => { attempts++; return prepareFeatures(...args); };
    await flush(); item.setStyleLoaded(true); await renders(item);
    assert.equal(attempts, 1); assert.deepEqual(item.states.filter(state => state.startsWith('unavailable')), ['unavailable/engine']);
    // An explicit style epoch is the way back.
    item.handle.invalidateStyle(); item.fire('style.load'); await flush();
    assert.equal(attempts, 2); item.handle.dispose();
  }
});

test('a preparation that fails after its style became unready leaves no live attempt behind', async () => {
  const item = fixture({ styleLoaded: false }); let signal, refuse;
  item.map.prepareFeatures = (_requirements, options) => { signal = options.signal; return new Promise((_resolve, reject) => { refuse = reject; }); };
  await flush(); item.setStyleLoaded(true); item.fire('render'); await flush();
  item.setStyleLoaded(false); refuse(new Error('chunk')); await flush();
  assert.equal(signal.aborted, true); item.handle.dispose();
});

test('native lookups that throw stay isolated from render events and mount completion', async () => {
  const item = fixture({ styleLoaded: false, layer: { before: 'labels' } }), rejections = [];
  const record = error => rejections.push(error); process.on('unhandledRejection', record);
  try {
    await flush();
    const { isStyleLoaded, getLayer } = item.map;
    item.map.isStyleLoaded = () => { throw new Error('removed'); };
    assert.doesNotThrow(() => item.fire('render'));
    item.map.isStyleLoaded = isStyleLoaded; item.setStyleLoaded(true);
    let failing = true;
    item.map.getLayer = id => { if (failing && id === 'labels') throw new Error('removed'); return getLayer(id); };
    assert.doesNotThrow(() => item.fire('render')); await flush();
    assert.ok(item.states.at(-1) === 'unavailable/engine' || item.layers.size === 0);
    failing = false; item.map.getLayer = () => { throw new Error('removed'); };
    item.handle.invalidateStyle(); item.fire('style.load'); await flush();
    assert.doesNotThrow(() => item.fire('render'));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(rejections, []);
  } finally { process.off('unhandledRejection', record); item.handle.dispose(); }
});

test('an unusable native pixel ratio falls back to one', async () => {
  for (const ratio of [0, -2, Number.NaN, Infinity, undefined]) {
    const item = fixture(); item.map.getPixelRatio = () => ratio;
    await flush(); item.render(); await flush();
    const [frame] = item.instances[0].frames;
    assert.deepEqual([frame.width, frame.height, frame.pixelRatio], [800, 600, 1]); item.handle.dispose();
  }
});

test('invalid interaction input keeps the last accepted state, and an empty one clears it', async () => {
  const received = [], item = fixture({ instance: { setInteraction(state) { received.push(state); } } });
  await flush(); item.render(); await flush();
  item.handle.setInteraction({ hoveredId: 'c' });
  for (const value of [null, 7, { hoveredId: 42 }, { get focusedId() { throw new Error('read'); } }]) item.handle.setInteraction(value);
  assert.deepEqual(received, [{ hoveredId: 'c' }]);
  item.handle.invalidateStyle(); item.fire('style.load'); await flush(); item.render(); await flush();
  assert.deepEqual(received, [{ hoveredId: 'c' }, { hoveredId: 'c' }]);
  item.handle.setInteraction({}); assert.deepEqual(received.at(-1), {}); item.handle.dispose();
});

test('reduced motion follows the window that shows the canvas', async () => {
  const original = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches: false });
  try {
    const item = fixture();
    item.map.getCanvas().ownerDocument = { defaultView: { matchMedia(query) { assert.equal(this, item.map.getCanvas().ownerDocument.defaultView); return { matches: query.includes('reduce') }; } } };
    await flush(); item.render(); await flush();
    assert.equal(item.instances[0].frames[0].reducedMotion, true); item.handle.dispose();
  } finally { if (original === undefined) delete globalThis.matchMedia; else globalThis.matchMedia = original; }
});

test('a style replacement that starts during context loss delays the remount to its own load', async () => {
  const item = fixture(); await flush(); item.render(); await flush();
  item.loseContext(true); item.canvas('webglcontextlost'); item.handle.invalidateStyle();
  item.loseContext(false); item.canvas('webglcontextrestored'); await flush();
  assert.equal(item.calls.prepare, 1, 'the outgoing style gets no new layer');
  item.fire('style.load'); await flush(); item.render(); await flush();
  assert.equal(item.calls.prepare, 2); assert.equal(item.instances.length, 2); assert.equal(item.instances[0].disposed, 1);
  assert.equal(item.states.at(-1), 'ready'); item.handle.dispose();
});

test('context restoration waits for a pending style replacement', async () => {
  const item = fixture(); await flush(); item.render(); await flush();
  item.handle.invalidateStyle(); item.loseContext(true); item.canvas('webglcontextlost');
  item.loseContext(false); item.canvas('webglcontextrestored'); await flush();
  assert.equal(item.calls.prepare, 1);
  item.fire('style.load'); await flush(); assert.equal(item.calls.prepare, 2); item.handle.dispose();
});

test('pick and items reject sparse coordinates, coordinate accessors and non-own labels', async () => {
  let pickCalls = 0;
  let getterReads = 0;
  let nextPick = { id: 'beam', position: { lngLat: new Array(2) } };
  const inheritedLabel = Object.create({ label: 'Inherited' }, {
    id: { value: 'a', enumerable: true },
    position: { value: { lngLat: [6, 49] }, enumerable: true }
  });
  const getterLabel = { id: 'b', position: { lngLat: [6, 49] } };
  Object.defineProperty(getterLabel, 'label', { get() { getterReads++; return 'Getter'; }, enumerable: true });
  const sparsePosition = { id: 'c', label: 'Sparse', position: { lngLat: new Array(2) } };
  const validItem = { id: 'd', label: 'Valid', position: { lngLat: [6, 49] } };
  const item = fixture({
    instance: {
      async pick() { pickCalls++; return nextPick; },
      items: () => [inheritedLabel, getterLabel, sparsePosition, validItem]
    }
  });
  await flush(); item.render(); await flush();

  const accessorPoint = [0, 2];
  Object.defineProperty(accessorPoint, 0, { get() { getterReads++; return 1; }, enumerable: true });
  assert.equal(await item.handle.pick(new Array(2)), null);
  assert.equal(await item.handle.pick(accessorPoint), null);
  assert.equal(pickCalls, 0);

  assert.deepEqual(await item.handle.pick([1, 2]), { id: 'beam' });
  assert.equal(pickCalls, 1);

  assert.deepEqual(item.handle.items(), [{ id: 'd', label: 'Valid', position: { lngLat: [6, 49] } }]);
  assert.equal(getterReads, 0);
  item.handle.dispose();
});

test('layers without prerender read layout and reduced motion only once per rendered frame', async () => {
  const original = globalThis.matchMedia;
  let layoutReads = 0, mediaReads = 0;
  globalThis.matchMedia = () => { mediaReads++; return { matches: false }; };
  try {
    const item = fixture();
    Object.defineProperties(item.map.getCanvas(), {
      clientWidth: { get() { layoutReads++; return 400; }, configurable: true },
      clientHeight: { get() { return 300; }, configurable: true }
    });
    await flush();
    item.render('prerender');
    assert.equal(layoutReads, 0);
    assert.equal(mediaReads, 0);
    item.render('render');
    await flush();
    assert.equal(layoutReads, 1);
    assert.equal(mediaReads, 1);
    item.render('prerender');
    item.render('render');
    await flush();
    assert.equal(layoutReads, 2);
    assert.equal(mediaReads, 2);
    assert.equal(item.instances[0].frames.length, 2);
    item.handle.dispose();
  } finally {
    if (original === undefined) delete globalThis.matchMedia;
    else globalThis.matchMedia = original;
  }
});

test('a wrapped map without the context events recovers through the canvas', async () => {
  const item = fixture({ events: ['move', 'resize', 'terrain', 'projectiontransition', 'sourcedata', 'data', 'dataloading', 'styledata', 'style.load', 'render'] });
  await flush(); item.render(); await flush();
  item.loseContext(true); item.canvas('webglcontextlost');
  assert.equal(item.states.at(-1), 'unavailable/context-lost');
  item.loseContext(false); item.canvas('webglcontextrestored'); await flush(); item.render(); await flush();
  assert.equal(item.instances.length, 2); assert.equal(item.states.at(-1), 'ready');
  item.handle.dispose();
});

test('synthetic map context loss and restoration on worker restart disposes live GPU resources and remounts', async () => {
  const item = fixture();
  await flush(); item.render(); await flush();
  assert.equal(item.instances.length, 1);
  // WorkerPool.restart() fires synthetic events on the map while gl.isContextLost() remains false.
  item.fire('webglcontextlost');
  assert.equal(item.instances[0].disposed, 1);
  assert.equal(item.instances[0].contextLostAtDispose, false);
  assert.equal(item.states.at(-1), 'unavailable/context-lost');
  // Simulate MapLibre style rebuild dropping custom layers.
  item.layers.clear();
  item.fire('webglcontextrestored');
  await flush();
  item.render(); await flush();
  assert.equal(item.instances.length, 2);
  assert.equal(item.states.at(-1), 'ready');
  item.handle.dispose();
});

test('a DPR drop before resize reports the CSS box and effective backing ratio instead of doubling CSS size', async () => {
  const item = fixture();
  item.map.getPixelRatio = () => 1;
  Object.assign(item.map.getCanvas(), { width: 800, height: 600, clientWidth: 400, clientHeight: 300 });
  await flush(); item.render(); await flush();
  const [frame] = item.instances[0].frames;
  assert.deepEqual([frame.width, frame.height, frame.pixelRatio], [400, 300, 2]);
  item.handle.dispose();
});

test('sourcedata on the active terrain source advances frame.revision and requests a repaint', async () => {
  const item = fixture();
  item.setTerrain({ source: 'dem-source' });
  await flush(); item.render(); await flush();
  const initialRevision = item.instances[0].frames.at(-1).revision;
  const repaintsBefore = item.calls.repaint;
  // Unrelated source updates must not invalidate terrain heights.
  item.fire('sourcedata', { sourceId: 'other-source' });
  item.render(); await flush();
  assert.equal(item.instances[0].frames.at(-1).revision, initialRevision);
  assert.equal(item.calls.repaint, repaintsBefore);
  // Active terrain source update must advance frame.revision and trigger a repaint.
  item.fire('sourcedata', { sourceId: 'dem-source' });
  assert.equal(item.calls.repaint, repaintsBefore + 1);
  item.render(); await flush();
  assert.ok(item.instances[0].frames.at(-1).revision > initialRevision);
  item.handle.dispose();
});
