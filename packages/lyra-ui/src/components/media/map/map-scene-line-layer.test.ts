import { expect } from '@open-wc/testing';
import { createMapSceneLineLayer } from './map-scene-line-layer.js';
import type { MapLibreMapCapability } from './map-loader.js';
import type { SceneLineRequest } from './map-scene-line-layer.js';

function request(revision: number): SceneLineRequest {
  return { revision, objects: [], data: { type: 'FeatureCollection', features: [] } };
}
function lineLayerHarness() {
  const canvas = document.createElement('canvas');
  const sources = new Map<string, { data: unknown; setData(data: unknown): void }>();
  const layers = new Map<string, unknown>();
  const map: MapLibreMapCapability = {
    getCanvas: () => canvas, getCenter: () => ({ lng: 0, lat: 0 }), getZoom: () => 0,
    setCenter() {}, setZoom() {}, resize() {}, remove() {},
    on() { return this; }, off() { return this; }, once() { return this; }, setStyle() { return this; },
    getSource: id => sources.get(id), getLayer: id => layers.get(id),
    addSource(id, specification) {
      const data = specification && typeof specification === 'object' && 'data' in specification ? specification.data : undefined;
      sources.set(id, { data, setData(value) { this.data = value; } }); return this;
    },
    addLayer(value) {
      if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string') throw new TypeError('Invalid layer');
      layers.set(value.id, value); return this;
    },
    removeSource(id) { sources.delete(id); return this; }, removeLayer(id) { layers.delete(id); return this; },
    setPaintProperty() { return this; }, queryRenderedFeatures: () => [],
  };
  let current = true;
  const options = { map, isCurrent: () => current, styleLoaded: () => true, changed: () => {} };
  return { map, sources, layers, options, retire: () => { current = false; }, resume: () => { current = true; } };
}

it('bounds collision checks without overwriting foreign scene resources and can retry', () => {
  const test = lineLayerHarness(), original = test.map.getSource;
  let probes = 0;
  const foreign = { setData() {} };
  test.map.getSource = () => { probes++; return foreign; };
  const layer = createMapSceneLineLayer(test.options);
  try {
    layer.update(request(1));
    expect(layer.capture()).to.deep.equal({ revision: 1, outcome: { state: 'failed', code: 'engine' } });
    expect(probes).to.equal(512); expect(test.sources.size).to.equal(0); expect(test.layers.size).to.equal(0);
    test.map.getSource = original;
    layer.update(request(2));
    expect(layer.capture().outcome.state).to.equal('drawn');
    expect(test.sources.size).to.equal(1); expect(test.layers.size).to.equal(1);
  } finally { layer.dispose(); }
  expect(test.sources.size).to.equal(0); expect(test.layers.size).to.equal(0);
});

it('removes a source whose in-place update fails and recovers on the next request', () => {
  const test = lineLayerHarness(), layer = createMapSceneLineLayer(test.options);
  try {
    layer.update(request(1));
    expect(layer.capture().outcome.state).to.equal('drawn');
    test.sources.values().next().value!.setData = () => { throw new Error('Native source update failed'); };
    layer.update(request(2));
    expect(layer.capture()).to.deep.equal({ revision: 2, outcome: { state: 'failed', code: 'engine' } });
    expect(test.sources.size).to.equal(0); expect(test.layers.size).to.equal(0);
    layer.update(request(3)); expect(layer.capture().outcome.state).to.equal('drawn');
  } finally { layer.dispose(); }
});

for (const method of ['addSource', 'addLayer'] as const) {
  it(`releases a partial installation retired by ${method} and accepts a later request`, () => {
    const test = lineLayerHarness(), original = test.map[method].bind(test.map);
    if (method === 'addSource') {
      const add = test.map.addSource.bind(test.map);
      test.map.addSource = (id, data) => { add(id, data); test.retire(); return test.map; };
    } else {
      const add = test.map.addLayer.bind(test.map);
      test.map.addLayer = (value, before) => { add(value, before); test.retire(); return test.map; };
    }
    const layer = createMapSceneLineLayer(test.options);
    try {
      layer.update(request(1));
      expect(test.sources.size).to.equal(0); expect(test.layers.size).to.equal(0);
      expect(layer.capture().outcome.state).to.equal('pending');
      Reflect.set(test.map, method, original); test.resume();
      layer.update(request(2)); expect(layer.capture().outcome.state).to.equal('drawn');
    } finally { layer.dispose(); }
  });
}

it('preserves a replacement failure published by an in-place source update', () => {
  const test = lineLayerHarness(), layer = createMapSceneLineLayer(test.options);
  try {
    layer.update(request(1));
    test.sources.values().next().value!.setData = () => { layer.update({ revision: 3, failure: 'limit' }); };
    layer.update(request(2));
    expect(layer.capture()).to.deep.equal({ revision: 3, outcome: { state: 'failed', code: 'limit' } });
    expect(test.sources.size).to.equal(0); expect(test.layers.size).to.equal(0);
    layer.update(request(4)); expect(layer.capture().outcome.state).to.equal('drawn');
  } finally { layer.dispose(); }
});

it('contains native canvas, notification and resource cleanup failures', () => {
  const test = lineLayerHarness(); let notifications = 0;
  test.map.getCanvas = () => { throw new Error('Canvas unavailable'); };
  test.options.changed = () => { notifications++; throw new Error('Observer failed'); };
  const layer = createMapSceneLineLayer(test.options);
  layer.update(request(1));
  expect(layer.capture().outcome.state).to.equal('drawn');
  expect(notifications).to.equal(2);
  test.map.removeLayer = id => { test.layers.delete(id); throw new Error('Layer already removed'); };
  test.map.removeSource = id => { test.sources.delete(id); throw new Error('Source already removed'); };
  expect(() => layer.dispose()).not.to.throw();
  expect(() => layer.dispose()).not.to.throw();
  layer.update(request(2)); layer.invalidateStyle(); layer.styleReady();
  expect(layer.capture()).to.deep.equal({ revision: undefined, outcome: { state: 'none' } });
  expect(test.sources.size).to.equal(0); expect(test.layers.size).to.equal(0); expect(notifications).to.equal(2);
});

for (const missing of ['source', 'layer'] as const) {
  it(`rejects an installation whose native ${missing} is not retained`, () => {
    const test = lineLayerHarness();
    if (missing === 'source') test.map.addSource = () => test.map;
    else test.map.addLayer = () => test.map;
    const layer = createMapSceneLineLayer(test.options);
    try {
      layer.update(request(1));
      expect(layer.capture()).to.deep.equal({ revision: 1, outcome: { state: 'failed', code: 'engine' } });
      expect(test.sources.size).to.equal(0); expect(test.layers.size).to.equal(0);
    } finally { layer.dispose(); }
  });
}

it('installs beneath scene marker glyphs and reinstalls only after a replaced style is ready', () => {
  const test = lineLayerHarness(), beforeIds: (string | undefined)[] = [];
  test.map.getStyle = () => ({ version: 8, sources: {}, layers: [{ id: 'background' }, { id: 'scene-markers-3' }, { id: 'scene-markers-x' }] }) as never;
  const add = test.map.addLayer.bind(test.map);
  test.map.addLayer = (value, before) => { beforeIds.push(before); return add(value, before); };
  const layer = createMapSceneLineLayer(test.options);
  try {
    layer.update(request(1));
    expect(layer.capture().outcome.state).to.equal('drawn');
    expect(beforeIds).to.deep.equal(['scene-markers-3']);
    layer.invalidateStyle();
    expect(layer.capture().outcome.state).to.equal('pending');
    test.sources.clear(); test.layers.clear();
    layer.update(request(2));
    expect(layer.capture().outcome.state, 'an update during style replacement waits for the new style').to.equal('pending');
    expect(test.layers.size).to.equal(0);
    layer.styleReady();
    expect(layer.capture()).to.deep.equal({ revision: 2, outcome: { state: 'drawn', approximate: false } });
    expect(beforeIds).to.deep.equal(['scene-markers-3', 'scene-markers-3']);
  } finally { layer.dispose(); }
});

it('reports context loss while current, ignores retired context events and updates, and redraws on restore', () => {
  const test = lineLayerHarness(), canvas = test.map.getCanvas();
  let notifications = 0;
  test.options.changed = () => { notifications++; };
  const layer = createMapSceneLineLayer(test.options);
  try {
    layer.update(request(1));
    canvas.dispatchEvent(new Event('webglcontextlost'));
    expect(layer.capture()).to.deep.equal({ revision: 1, outcome: { state: 'failed', code: 'context-lost' } });
    test.retire();
    const before = notifications;
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    layer.update(request(2));
    expect(notifications, 'a retired owner publishes nothing').to.equal(before);
    expect(layer.capture().outcome).to.deep.equal({ state: 'failed', code: 'context-lost' });
    canvas.dispatchEvent(new Event('webglcontextlost'));
    test.resume();
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(layer.capture()).to.deep.equal({ revision: 2, outcome: { state: 'drawn', approximate: false } });
    expect(test.sources.size).to.equal(1);
  } finally { layer.dispose(); }
});

it('waits through WebGL context loss and reinstalls after the restored style loads', () => {
  const test = lineLayerHarness();
  const listeners = new Map<string, () => void>();
  test.map.on = ((type: string, listener: () => void) => { listeners.set(type, listener); return test.map; }) as typeof test.map.on;
  let styleLoaded = true, sourceWrites = 0;
  test.map.isStyleLoaded = () => styleLoaded;
  const add = test.map.addSource.bind(test.map);
  test.map.addSource = (id, specification) => {
    if (!styleLoaded) throw new Error('Style is not done loading');
    sourceWrites++; return add(id, specification);
  };
  const layer = createMapSceneLineLayer(test.options);
  try {
    layer.update(request(1));
    expect(layer.capture().outcome.state).to.equal('drawn');
    const canvas = test.map.getCanvas();
    // The engine destroys its style on loss and rebuilds it from a snapshot on restore.
    styleLoaded = false;
    canvas.dispatchEvent(new Event('webglcontextlost'));
    test.sources.clear(); test.layers.clear();
    const writes = sourceWrites;
    layer.update(request(2));
    expect(sourceWrites).to.equal(writes);
    expect(layer.capture().outcome).to.deep.equal({ state: 'failed', code: 'context-lost' });
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(layer.capture()).to.deep.equal({ revision: 2, outcome: { state: 'pending' } });
    styleLoaded = true;
    listeners.get('style.load')!();
    expect(layer.capture().outcome.state).to.equal('drawn');
    expect(test.sources.size).to.equal(1); expect(test.layers.size).to.equal(1);
  } finally { layer.dispose(); }
});

it('reports pending, not drawn, while a restored context rebuilds its style without an update', () => {
  const test = lineLayerHarness(), canvas = test.map.getCanvas();
  const listeners = new Map<string, () => void>();
  test.map.on = ((type: string, listener: () => void) => { listeners.set(type, listener); return test.map; }) as typeof test.map.on;
  let styleLoaded = true;
  test.map.isStyleLoaded = () => styleLoaded;
  const layer = createMapSceneLineLayer(test.options);
  try {
    layer.update(request(1));
    styleLoaded = false;
    canvas.dispatchEvent(new Event('webglcontextlost'));
    test.sources.clear(); test.layers.clear();
    expect(layer.capture().outcome).to.deep.equal({ state: 'failed', code: 'context-lost' });
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(layer.capture()).to.deep.equal({ revision: 1, outcome: { state: 'pending' } });
    styleLoaded = true;
    listeners.get('style.load')!();
    expect(layer.capture().outcome.state).to.equal('drawn');
    expect(test.sources.size).to.equal(1); expect(test.layers.size).to.equal(1);
  } finally { layer.dispose(); }
});

for (const rebuilding of [false, true]) {
  it(`recovers a restored context when the engine cannot report its style state (${rebuilding ? 'rebuilding' : 'ready'})`, () => {
    const test = lineLayerHarness(), canvas = test.map.getCanvas();
    const listeners = new Map<string, () => void>();
    test.map.on = ((type: string, listener: () => void) => { listeners.set(type, listener); return test.map; }) as typeof test.map.on;
    let accepting = true;
    const add = test.map.addSource.bind(test.map);
    test.map.addSource = (id, specification) => {
      if (!accepting) throw new Error('Style is not done loading');
      return add(id, specification);
    };
    const layer = createMapSceneLineLayer(test.options);
    try {
      layer.update(request(1));
      canvas.dispatchEvent(new Event('webglcontextlost'));
      test.sources.clear(); test.layers.clear(); accepting = !rebuilding;
      layer.update(request(2));
      canvas.dispatchEvent(new Event('webglcontextrestored'));
      if (rebuilding) { accepting = true; listeners.get('style.load')!(); }
      expect(layer.capture()).to.deep.equal({ revision: 2, outcome: { state: 'drawn', approximate: false } });
      expect(test.sources.size).to.equal(1);
      layer.update(request(3));
      expect(layer.capture()).to.deep.equal({ revision: 3, outcome: { state: 'drawn', approximate: false } });
    } finally { layer.dispose(); }
  });
}

it('redraws an installed layer without a second failure when the failing update disposed it', () => {
  const test = lineLayerHarness(), layer = createMapSceneLineLayer(test.options);
  let notifications = 0;
  test.options.changed = () => { notifications++; };
  layer.update(request(1));
  test.sources.values().next().value!.setData = () => { layer.dispose(); throw new Error('Source update failed'); };
  const before = notifications;
  layer.update(request(2));
  expect(notifications).to.equal(before);
  expect(layer.capture()).to.deep.equal({ revision: undefined, outcome: { state: 'none' } });
  expect(test.sources.size).to.equal(0); expect(test.layers.size).to.equal(0);
});

it('draws, waits for the style after a restored context, and disposes while native events throw', () => {
  const test = lineLayerHarness();
  test.map.on = () => { throw new Error('Events unavailable'); };
  test.map.off = () => { throw new Error('Events unavailable'); };
  test.map.isStyleLoaded = () => { throw new Error('Style unavailable'); };
  const layer = createMapSceneLineLayer(test.options);
  layer.update(request(1));
  expect(layer.capture().outcome.state).to.equal('drawn');
  const canvas = test.map.getCanvas();
  canvas.dispatchEvent(new Event('webglcontextlost'));
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  expect(layer.capture()).to.deep.equal({ revision: 1, outcome: { state: 'pending' } });
  layer.styleReady();
  expect(layer.capture().outcome.state).to.equal('drawn');
  layer.dispose();
  expect(test.sources.size).to.equal(0); expect(test.layers.size).to.equal(0);
});

it('recovers from synthetic map webglcontextlost and webglcontextrestored on worker restart', () => {
  const test = lineLayerHarness();
  const listeners = new Map<string, Set<() => void>>();
  test.map.on = ((type: string, listener: () => void) => {
    const set = listeners.get(type) ?? new Set();
    set.add(listener);
    listeners.set(type, set);
    return test.map;
  }) as typeof test.map.on;
  test.map.off = ((type: string, listener: () => void) => {
    listeners.get(type)?.delete(listener);
    return test.map;
  }) as typeof test.map.off;
  const emit = (type: string) => { for (const fn of [...listeners.get(type) ?? []]) fn(); };
  let styleLoaded = true;
  test.map.isStyleLoaded = () => styleLoaded;
  const layer = createMapSceneLineLayer(test.options);
  try {
    layer.update(request(1));
    expect(layer.capture().outcome.state).to.equal('drawn');
    styleLoaded = false;
    emit('webglcontextlost');
    test.sources.clear(); test.layers.clear();
    expect(layer.capture().outcome).to.deep.equal({ state: 'failed', code: 'context-lost' });
    emit('webglcontextrestored');
    expect(layer.capture().outcome).to.deep.equal({ state: 'pending' });
    styleLoaded = true;
    emit('style.load');
    expect(layer.capture().outcome.state).to.equal('drawn');
    expect(test.sources.size).to.equal(1);
    expect(test.layers.size).to.equal(1);
  } finally { layer.dispose(); }
  expect([...listeners.values()].every(set => set.size === 0)).to.equal(true);
});
