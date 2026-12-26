import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { FakeControl, FakeMap, FakeMarker, FakePopup, createFakeLyraMapHost, createFakeMap } from '../src/testing.mjs';

test('map records style operations and produces independent serializable descriptions', async () => {
  const map = createFakeMap({ style: { sources: { points: { type: 'geojson', data: [] } }, layers: [{ id: 'top', type: 'circle' }] } });
  assert.equal(map instanceof FakeMap, true);
  await map.prepareFeatures({ sources: ['geojson'] });
  const input = { id: 'bottom', type: 'fill' };
  map.addLayer(input, 'top').setFilter('top', ['==', 1, 1]).setLayoutProperty('top', 'visibility', 'none')
    .setPaintProperty('top', 'circle-radius', 2).setPaintProperty('top', 'circle-color', 'red')
    .setLayoutProperty('top', 'visibility', 'visible');
  input.id = 'renamed';
  assert.deepEqual(map.getStyle().layers.map(layer => layer.id), ['bottom', 'top']);
  assert.deepEqual(map.getLayer('top').filter, ['==', 1, 1]);
  assert.equal(map.getLayer('top').paint['circle-radius'], 2);
  assert.equal(map.getLayer('top').layout.visibility, 'visible');
  map.getSource('points').setData([{ id: 1 }]);
  assert.deepEqual(map.getSource('points').serialize().data, [{ id: 1 }]);
  for (const action of [() => map.addSource('points', { type: 'geojson' }), () => map.addLayer(input, 'absent'),
    () => map.addLayer({ id: 'top' }), () => map.setFilter('absent', [])]) assert.throws(action);
  const description = JSON.parse(JSON.stringify(map.describe()));
  map.removeSource('points').removeLayer('top');
  assert.equal(map.getSource('points'), undefined);
  assert.equal(map.getLayer('top'), undefined);
  assert.equal(description.style.layers.length, 2);
  map.setStyle(null);
  assert.deepEqual(map.getStyle(), { version: 8, sources: {}, layers: [] });
});

test('headless map tracks camera, features and explicitly supplied images', async () => {
  const map = new FakeMap({ center: { lng: 1, lat: 2 }, zoom: 3, pitch: 4, bearing: 5, bounds: [[1, 2], [3, 4]] });
  assert.deepEqual(map.getCenter(), { lng: 1, lat: 2 });
  assert.deepEqual([map.getZoom(), map.getPitch(), map.getBearing()], [3, 4, 5]);
  map.flyTo({ center: [4, 8], zoom: 7 }).easeTo({ pitch: 2 }).jumpTo({ bearing: 12 })
    .fitBounds([[0, -4], [8, 8]], { padding: 3 });
  assert.deepEqual(map.getCenter(), { lng: 4, lat: 2 });
  assert.deepEqual([map.getZoom(), map.getPitch(), map.getBearing()], [7, 2, 12]);
  const bounds = map.getBounds();
  assert.deepEqual([bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()], [0, -4, 8, 8]);
  assert.deepEqual(map.describe().camera.map(c => c.method), ['flyTo', 'easeTo', 'jumpTo', 'fitBounds']);
  assert.deepEqual(map.project([2, 3]), { x: 2, y: 3 });
  assert.deepEqual(map.unproject({ x: 2, y: 3 }), map.unproject([2, 3]));
  assert.throws(() => map.jumpTo({ center: [Infinity, 0] }), /finite/);
  map.features = [{ layer: { id: 'top' } }];
  assert.deepEqual(map.queryRenderedFeatures(), map.features);
  const pixels = { width: 1, height: 1 };
  map.addImage('sample', pixels);
  assert.equal(map.hasImage('sample'), true);
  assert.deepEqual(await map.loadImage('sample'), { data: pixels });
  map.removeImage('sample');
  await assert.rejects(map.loadImage('sample'), /No image fixture/);
  assert.equal(map.getCanvas(), undefined);
  assert.equal(map.getCanvasContainer(), undefined);
  assert.equal(map.getContainer(), undefined);
  const marker = new FakeMarker().setLngLat({ lng: 7, lat: 9 }).addTo(map);
  const control = new FakeControl();
  map.addControl(control).addControl(control);
  assert.deepEqual(map.describe().controls, ['top-right']);
  assert.deepEqual(marker.getLngLat(), { lng: 7, lat: 9 });
  assert.equal(marker.isOpen(), true);
  assert.equal(map.isStyleLoaded(), true);
  map.remove();
  map.remove();
  assert.equal(map.loaded(), false);
  assert.equal(marker.isOpen(), false);
  assert.equal(map.describe().removed, true);
});

test('map subscriptions deliver global and matching layer events with deterministic removal', async () => {
  const map = createFakeMap();
  const events = [];
  const global = e => events.push(e.type);
  const scoped = e => events.push(e.features[0].layer.id);
  const subscription = map.on('click', global);
  map.on('click', 'points', scoped);
  const grouped = map.on('click', ['areas', 'lines'], scoped);
  assert.equal(map.listenerCount('click'), 3);
  map.fire('click').fire('click', { features: [{ layer: { id: 'areas' } }] })
    .fire('click', { features: [{ layer: { id: 'points' } }] });
  assert.deepEqual(events, ['click', 'click', 'areas', 'click', 'points']);
  subscription.unsubscribe();
  grouped.unsubscribe();
  map.off('click', 'points', scoped).off('missing', global);
  assert.equal(map.listenerCount('click'), 0);
  const ready = map.once('resize');
  assert.equal(map.resize(), map);
  assert.equal((await ready).target, map);
  map.once('render', () => events.push('paint'));
  map.triggerRepaint();
  assert.equal(events.at(-1), 'paint');
  assert.equal(map.listenerCount('render'), 0);
  map.on('remove', () => { throw new Error('removal listener'); });
  assert.throws(() => map.remove(), /removal listener/);
  assert.equal(map.listenerCount('remove'), 0);
});

test('DOM fixtures use the supplied realm and leave unrelated DOM intact on removal', () => {
  const dom = new JSDOM('<div id="map"><span>Keep</span></div>');
  try {
    const doc = dom.window.document;
    const container = doc.getElementById('map');
    const map = createFakeMap({ container });
    assert.equal(map.getCanvasContainer().parentNode, container);
    assert.equal(map.getCanvas().parentNode, map.getCanvasContainer());
    const control = new FakeControl({ compact: true });
    map.addControl(control, 'bottom-left');
    assert.equal(control.element.parentNode, container);
    map.removeControl(control).removeControl(control);
    assert.equal(control.element.parentNode, null);
    const markerEl = doc.createElement('button');
    const marker = new FakeMarker({ element: markerEl }).setLngLat([0, 0]).addTo(map);
    assert.equal(marker.getElement(), markerEl);
    const popup = new FakePopup().setDOMContent(doc.createElement('strong')).setMaxWidth('14rem');
    let closes = 0;
    popup.on('close', () => { closes++; });
    popup.addTo(map).addTo(map);
    assert.equal(popup.getElement().firstElementChild.localName, 'strong');
    assert.equal(popup.maxWidth, '14rem');
    const generated = new FakePopup().addTo(map);
    assert.equal(generated.getElement().ownerDocument, doc);
    const second = createFakeMap({ document: doc });
    marker.addTo(second);
    map.remove();
    assert.equal(closes, 1);
    assert.equal(popup.isOpen(), false);
    assert.equal(marker.isOpen(), true);
    assert.equal(container.innerHTML, '<span>Keep</span>');
    second.remove();
    assert.equal(marker.isOpen(), false);
  } finally { dom.window.close(); }
});

test('host dispatches drawing snapshots, supports repeated editing and respects cancelable anchor closes', async () => {
  const host = createFakeLyraMapHost();
  await Promise.all([host.whenIdle(), host.whenStyleReady(), host.whenControlsReady()]);
  assert.equal(host.drawMode, 'none');
  assert.equal(host.completeDrawing(), false);
  assert.equal(host.editDrawing({ mode: 'unknown' }), false);
  assert.equal(host.editDrawing({ mode: 'line', phase: 'drawing' }), false);
  assert.equal(host.editDrawing({ mode: 'polygon', phase: 'completed', vertices: [[0, 0], [1, 1]] }), false);
  assert.equal(host.editDrawing({ mode: 'line', phase: 'completed', vertices: [[0, NaN], [1, 1]] }), false);
  assert.equal(host.cancelDrawing(), false);
  host.drawMode = 'polygon';
  host.drawingSticky = true;
  const cancels = [];
  host.addEventListener('lr-map-draw-cancel', e => cancels.push(e.detail));
  assert.equal(host.cancelDrawing(), true);
  assert.deepEqual(cancels[0], { mode: 'polygon', phase: 'cancelled', vertices: [], reason: 'cancel' });
  assert.equal(host.drawMode, 'polygon');
  host.drawingSticky = false;
  assert.equal(host.cancelDrawing(), true);
  assert.equal(host.drawMode, 'none');
  const snapshot = { mode: 'line', phase: 'completed', vertices: [[0, 0], [1, 1]] };
  assert.equal(host.editDrawing(snapshot), true);
  assert.equal(host.editDrawing(snapshot), false);
  const edits = [];
  host.addEventListener('lr-map-draw-complete', e => edits.push(e.detail));
  host.drawingFinishBehavior = 'keep';
  assert.equal(host.completeDrawing(), true);
  host.drawingFinishBehavior = 'clear';
  assert.equal(host.completeDrawing(), true);
  assert.deepEqual(edits, [snapshot, snapshot]);
  assert.equal(host.cancelDrawing(), false);
  assert.equal(host.editDrawing(snapshot), true);
  assert.equal(host.cancelDrawing(), true);
  assert.equal(host.closeAnchor(), false);

  const dom = new JSDOM('<main></main>');
  try {
    const doc = dom.window.document;
    const map = createFakeMap({ document: doc });
    const target = createFakeLyraMapHost({ map });
    doc.querySelector('main').append(target);
    const details = [];
    doc.addEventListener('lr-map-anchor-close', e => details.push(e.detail));
    target.anchorLngLat = [1, 2];
    target.addEventListener('lr-map-anchor-close-request', e => e.preventDefault(), { once: true });
    assert.equal(target.closeAnchor(), false);
    target.addEventListener('lr-map-anchor-close-request', () => {
      assert.equal(target.closeAnchor(), false);
      target.anchorLngLat = [3, 4];
    }, { once: true });
    assert.equal(target.closeAnchor(), false);
    assert.deepEqual(target.anchorLngLat, [3, 4]);
    assert.equal(target.closeAnchor(), true);
    assert.deepEqual(details, [{ reason: 'api' }]);
    assert.equal(target.anchorLngLat, null);
    assert.equal(target.map, map);
    assert.equal(createFakeLyraMapHost({ document: doc }).map.getContainer().ownerDocument, doc);
    map.remove();
  } finally { dom.window.close(); }
});

test('fake host merges keyed overlay groups in the real order', () => {
  const host = createFakeLyraMapHost();
  assert.deepEqual([host.overlays, host.images, host.styleOverrides], [{ sources: [], layers: [] }, [], []]);
  assert.equal(host.setOverlayGroup('', {}), false);
  assert.equal(host.setOverlayGroup('x', null), false);
  host.overlays = { layers: [{ id: 'own', type: 'fill' }] };
  host.images = [{ id: 'own-image' }];
  const late = { layers: [{ id: 'late' }], images: [{ id: 'late-image' }], styleOverrides: [{ id: 'late-override' }] };
  assert.equal(host.setOverlayGroup('late', late, { order: 5 }), true);
  assert.equal(host.setOverlayGroup('first', { layers: [{ id: 'first' }], sources: [{ id: 's' }] }), true);
  assert.equal(host.setOverlayGroup('second', { layers: [{ id: 'second' }] }, { order: Number.NaN }), true);
  assert.deepEqual(host.overlays.layers.map(layer => layer.id), ['own', 'first', 'second', 'late']);
  assert.deepEqual(host.overlays.sources, [{ id: 's' }]);
  assert.deepEqual(host.images.map(image => image.id), ['own-image', 'late-image']);
  assert.deepEqual(host.styleOverrides, [{ id: 'late-override' }]);
  const stable = host.overlays;
  assert.equal(host.overlays, stable);
  assert.equal(host.setOverlayGroup('late', late, { order: 5 }), true);
  assert.equal(host.overlays, stable);
  assert.equal(Object.isFrozen(stable), true);
  host.setOverlayGroup('late', late, { order: -1 });
  assert.deepEqual(host.overlays.layers.map(layer => layer.id), ['own', 'late', 'first', 'second']);
  assert.equal(host.removeOverlayGroup('first'), true);
  assert.equal(host.removeOverlayGroup('first'), false);
  assert.deepEqual(host.overlays.layers.map(layer => layer.id), ['own', 'late', 'second']);
  assert.notEqual(createFakeLyraMapHost().overlays, host.overlays);
  assert.deepEqual(createFakeLyraMapHost().overlays.layers, []);
});

test('independent overlay owners can inspect and remove their contributions on a jsdom host', async () => {
  const dom = new JSDOM('<main></main>');
  try {
    const doc = dom.window.document;
    const host = createFakeLyraMapHost({ document: doc });
    doc.querySelector('main').append(host);
    const source = { id: 'selection', source: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } };
    const layer = { layer: { id: 'selection-outline', type: 'line', source: 'selection' }, interactive: false };
    host.setOverlayGroup('selection', { sources: [source], layers: [layer] });
    host.setOverlayGroup('labels', { layers: [{ layer: { id: 'labels', type: 'symbol' } }] });
    await host.whenIdle();
    assert.equal(host.overlays.sources[0].source.data, source.source.data);
    assert.deepEqual(host.overlays.layers.map(item => item.layer.id), ['selection-outline', 'labels']);
    assert.equal(host.overlays.layers[0].interactive, false);
    assert.equal(host.removeOverlayGroup('selection'), true);
    await host.whenIdle();
    assert.deepEqual(host.overlays.sources, []);
    assert.deepEqual(host.overlays.layers.map(item => item.layer.id), ['labels']);
  } finally { dom.window.close(); }
});

test('camera and bounds state refuses non-finite numbers', () => {
  for (const options of [{ zoom: Number.NaN }, { pitch: Infinity }, { bearing: '3' }, { bounds: [[0, 0], [Number.NaN, 1]] }]) {
    assert.throws(() => new FakeMap(options), TypeError);
  }
  const map = new FakeMap({ zoom: 2 });
  for (const options of [{ zoom: Number.NaN }, { pitch: -Infinity }, { bearing: '3' }]) {
    assert.throws(() => map.easeTo(options), TypeError);
  }
  assert.equal(map.getZoom(), 2); assert.equal(map.describe().camera.length, 0);
});

test('map removal tears down every control even when one control throws', () => {
  const map = new FakeMap(), removed = [];
  const failing = { onAdd() {}, onRemove() { removed.push('failing'); throw new Error('control'); } };
  const healthy = { onAdd() {}, onRemove() { removed.push('healthy'); } };
  map.addControl(failing).addControl(healthy);
  assert.throws(() => map.remove(), /control/);
  assert.deepEqual(removed, ['failing', 'healthy']); assert.equal(map.describe().controls.length, 0);
  assert.equal(map.loaded(), false);
});

test('FakeMap.addPreparedFeatures validates atomically and honors AbortSignal alongside prepareFeatures', async () => {
  const map = createFakeMap({ style: { sources: {}, layers: [{ id: 'top', type: 'symbol' }] } });
  const aborted = new AbortController();
  aborted.abort(new Error('cancelled'));
  await assert.rejects(map.prepareFeatures({ sources: ['geojson'] }, { signal: aborted.signal }), /cancelled/);
  await assert.rejects(map.addPreparedFeatures({ sources: { s: { type: 'geojson' } } }, { signal: aborted.signal }), /cancelled/);
  await assert.rejects(map.addPreparedFeatures(null), TypeError);
  await assert.rejects(map.addPreparedFeatures({ layers: 'bad' }), TypeError);
  await assert.rejects(map.addPreparedFeatures({ layers: [{ layer: null }] }), TypeError);
  // Missing before anchor rejects without committing sources or earlier layers.
  await assert.rejects(map.addPreparedFeatures({
    sources: { points: { type: 'geojson', data: [] } },
    layers: [{ layer: { id: 'a', type: 'circle', source: 'points' } }, { layer: { id: 'b', type: 'circle' }, before: 'missing' }]
  }), /Unknown layer/);
  assert.equal(map.getSource('points'), undefined);
  assert.equal(map.getLayer('a'), undefined);
  // Duplicate source or layer rejects without partial mutation.
  await assert.rejects(map.addPreparedFeatures({
    sources: { points: { type: 'geojson', data: [] } },
    layers: [{ layer: { id: 'dup', type: 'circle' } }, { layer: { id: 'dup', type: 'circle' } }]
  }), /Duplicate layer/);
  assert.equal(map.getSource('points'), undefined);
  // Valid call installs sources and ordered layers atomically and returns the map.
  const returned = await map.addPreparedFeatures({
    sources: { points: { type: 'geojson', data: [] } },
    layers: [
      { layer: { id: 'base', type: 'fill' }, before: 'top' },
      { layer: { id: 'overlay', type: 'circle', source: 'points' }, before: 'base' }
    ]
  });
  assert.equal(returned, map);
  assert.ok(map.getSource('points'));
  assert.deepEqual(map.getStyle().layers.map(l => l.id), ['overlay', 'base', 'top']);
  await assert.rejects(map.addPreparedFeatures({ sources: { points: { type: 'geojson', data: [] } } }), /Duplicate source/);
});

test('fake host mirrors plain-object overlay groups and dense drawing vertex validation', () => {
  const host = createFakeLyraMapHost();
  for (const invalid of [[], new Date(), new Map(), new Set()]) {
    assert.equal(host.setOverlayGroup('bad', invalid), false);
  }
  assert.equal(host.setOverlayGroup('null-proto', Object.assign(Object.create(null), { layers: [{ id: 'ok' }] })), true);
  assert.deepEqual(host.overlays.layers, [{ id: 'ok' }]);

  const sparseVertices = new Array(2);
  const sparsePoints = [new Array(2), new Array(2)];
  const partialHole = [[0, 0], new Array(2)];
  for (const vertices of [sparseVertices, sparsePoints, partialHole]) {
    assert.equal(host.editDrawing({ mode: 'line', phase: 'completed', vertices }), false);
  }
});

test('FakeMap.addPreparedFeatures stays atomic on clone failure and preserves custom callbacks and canvas handles', async () => {
  const map = createFakeMap();
  // Non-cloneable layer rejects without leaving earlier sources installed.
  await assert.rejects(map.addPreparedFeatures({
    sources: { points: { type: 'geojson', data: [] } },
    layers: [{ layer: { id: 'bad', type: 'circle', onCustom() {} } }]
  }));
  assert.equal(map.getSource('points'), undefined);
  assert.equal(map.getLayer('bad'), undefined);

  // Non-cloneable second source rejects without leaving the first source installed.
  await assert.rejects(map.addPreparedFeatures({
    sources: { first: { type: 'geojson', data: [] }, second: { type: 'geojson', data: () => {} } }
  }));
  assert.equal(map.getSource('first'), undefined);

  // Custom-layer callbacks and canvas handles retain identity and remain inspectable via getStyle/describe.
  const callbacks = { render() {}, prerender() {}, onAdd() {}, onRemove() {} };
  const canvas = { width: 64, height: 64 };
  await map.addPreparedFeatures({
    sources: {
      screen: { type: 'canvas', canvas, coordinates: [[0, 0], [1, 0], [1, 1], [0, 1]] }
    },
    layers: [{ layer: { id: 'custom-3d', type: 'custom', ...callbacks, metadata: { tag: 'v1' } } }]
  });
  assert.equal(map.getSource('screen').serialize().canvas, canvas);
  const stored = map.getLayer('custom-3d');
  for (const [name, fn] of Object.entries(callbacks)) assert.equal(stored[name], fn);
  assert.equal(map.getStyle().layers[0].render, callbacks.render);
  assert.equal(map.describe().style.sources.screen.canvas, canvas);

  // Host fixture styleOverrides setter updates merged overrides.
  const host = createFakeLyraMapHost();
  host.styleOverrides = [{ layerId: 'bg', property: 'background-color', value: '#fff' }];
  assert.deepEqual(host.styleOverrides, [{ layerId: 'bg', property: 'background-color', value: '#fff' }]);
});
