import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import {
  ControlMapEngine,
  FakeAttributionControl as Attribution,
  FakeGeolocateControl as Geolocate,
  installMapTestEnv,
} from '../../../../test/map-test-harness.js';
import { loadMapEngineChromeStyles, loadMapMarkerRuntimeStyles } from './map-engine-connection.js';
import * as anchorRuntime from './map-anchor-controller.js';
import * as controlRuntime from './map-controls-lifecycle.js';
import * as drawingRuntime from './map-drawing-controller.js';
import { MapDrawing, type LyraMapDrawingSnapshot } from './map-drawing.js';
import {
  loadMapAnchorRuntime, loadMapControlRuntime, loadMapDrawingRuntime, loadMapFeatureStateRuntime,
  loadMapHashRuntime, loadMapImageExportRuntime, loadMapImageRuntime, loadMapOwnedFeatureRuntime, loadMapStyleOverrideRuntime,
  loadMapDataLayerRuntime, type MapFeatureLoader,
} from './map-feature-loader.js';
import { setMapFeatureImporter } from '../../../../test/map-feature-loader-fixtures.js';
import * as stateRuntime from './map-feature-state-routes.js';
import * as hashRuntime from './map-hash-owner.js';
import * as exportRuntime from './map-image-export-controller.js';
import { LyraMapImageExportError } from './map-image-export.js';
import * as imageRuntime from './map-images.js';
import * as ownedRuntime from './map-owned-features.js';
import * as dataLayerRuntime from './map-data-layer-runtime.js';
import * as overrideRuntime from './map-style-overrides.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import '../../lr-map.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from '../../lr-map.js';

class LazyMap extends ControlMapEngine {
  readonly paint = new Map<string, unknown>();
  getPaintProperty(id: string, key: string): unknown { return this.paint.get(`${id}:${key}`); }
  getLayoutProperty(): unknown { return undefined; }
  setLayoutProperty(): this { return this; }
  override setPaintProperty(id?: string, key?: string, value?: unknown): this { if (id && key) this.paint.set(`${id}:${key}`, value); return this; }
}

const loaders: readonly MapFeatureLoader<unknown>[] = [loadMapAnchorRuntime, loadMapControlRuntime, loadMapDrawingRuntime, loadMapFeatureStateRuntime,
  loadMapHashRuntime, loadMapImageExportRuntime, loadMapImageRuntime, loadMapOwnedFeatureRuntime, loadMapStyleOverrideRuntime, loadMapDataLayerRuntime];

interface Gate { release(): void; fail(): void; readonly imports: number }
/** Holds one runtime's import until it is released or failed, counting the imports requested. */
function hold<T>(loader: MapFeatureLoader<T>, runtime: T): Gate {
  let release!: () => void, fail!: (error: Error) => void, imports = 0;
  const settled = new Promise<void>((resolve, reject) => { release = resolve; fail = reject; });
  settled.catch(() => undefined);
  setMapFeatureImporter(loader, async () => { imports += 1; await settled; return runtime; });
  return { release: () => release(), fail: () => fail(new Error('Runtime chunk unavailable')), get imports() { return imports; } };
}
/** Counts imports of a runtime that otherwise loads normally. */
function count<T>(loader: MapFeatureLoader<T>, runtime: T): { readonly imports: number } {
  let imports = 0;
  setMapFeatureImporter(loader, async () => { imports += 1; return runtime; });
  return { get imports() { return imports; } };
}

let restoreEnv: (() => void) | undefined;

function create(configure: (element: LyraMap) => void = () => undefined): LyraMap {
  const element = document.createElement('lr-map') as LyraMap;
  element.engine = 'maplibre'; element.mapStyle = LYRA_MAP_EMPTY_STYLE; element.style.inlineSize = '480px'; element.style.blockSize = '320px';
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: LazyMap, GeolocateControl: Geolocate, AttributionControl: Attribution });
  configure(element);
  return element;
}
async function mount(configure?: (element: LyraMap) => void) {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const element = create(configure); wrapper.append(element);
  await waitUntil(() => element.map !== undefined); await element.updateComplete;
  const peer = element.map as unknown as LazyMap;
  peer.fire('load'); await element.updateComplete;
  return { element, peer, wrapper };
}
/** Mounts a map whose basemap style has a `water` fill layer for style overrides to target. */
async function mountWithBasemap(configure: (element: LyraMap) => void, prepare: (peer: LazyMap) => void = () => undefined) {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const element = create(configure); wrapper.append(element);
  await waitUntil(() => element.map !== undefined); await element.updateComplete;
  const peer = element.map as unknown as LazyMap;
  peer.layers.set('water', { id: 'water', type: 'fill' }); peer.order.push('water'); prepare(peer);
  peer.fire('load'); await element.updateComplete;
  return { element, peer };
}
async function settle(element: LyraMap, peer: LazyMap): Promise<void> {
  await element.updateComplete; peer.idle = true; peer.fire('idle'); await element.whenIdle(); await element.updateComplete;
}
const tick = () => new Promise<void>(resolve => { setTimeout(resolve, 20); });
function capture(element: LyraMap, type: string): unknown[] {
  const values: unknown[] = []; element.addEventListener(type, event => { values.push((event as CustomEvent).detail); }); return values;
}
function completed(): LyraMapDrawingSnapshot {
  const drawing = new MapDrawing('line'); drawing.add([0, 0]); drawing.add([5, 0]); return drawing.complete().state;
}
const overlay = { sources: [{ id: 'local', source: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }],
  layers: [{ layer: { id: 'local-fill', type: 'fill', source: 'local' } }] };
const text = (element: LyraMap) => element.shadowRoot!.textContent ?? '';

describe('lr-map on-demand runtimes', () => {
  beforeEach(() => {
    LazyMap.initialReady = true; LazyMap.prepare = undefined;
    restoreEnv = installMapTestEnv({ preserveHistory: true });
  });
  afterEach(() => {
    fixtureCleanup();
    for (const loader of loaders) setMapFeatureImporter(loader);
    setMapFeatureImporter(loadMapEngineChromeStyles); setMapFeatureImporter(loadMapMarkerRuntimeStyles);
    restoreEnv?.(); restoreEnv = undefined;
  });

  it('imports no optional runtime for a data map that uses none of those features', async () => {
    const counters = [count(loadMapAnchorRuntime, anchorRuntime), count(loadMapControlRuntime, controlRuntime), count(loadMapDrawingRuntime, drawingRuntime),
      count(loadMapFeatureStateRuntime, stateRuntime),
      count(loadMapHashRuntime, hashRuntime), count(loadMapImageExportRuntime, exportRuntime), count(loadMapImageRuntime, imageRuntime),
      count(loadMapOwnedFeatureRuntime, ownedRuntime), count(loadMapStyleOverrideRuntime, overrideRuntime)];
    const { element, peer } = await mount(el => {
      el.controls = { attribution: false }; el.anchorLngLat = null; el.hash = false;
      el.dataLayers = [{ sourceId: 'points', geojson: { type: 'FeatureCollection', features: [{ type: 'Feature', id: 1, properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } }] } }];
    });
    await element.whenStyleReady(); await settle(element, peer);
    peer.fire('click', { point: { x: 1, y: 2 }, lngLat: { lng: 1, lat: 2 } });
    expect(element.undoDrawing()).to.equal(false); expect(element.completeDrawing()).to.equal(false); expect(element.cancelDrawing()).to.equal(false);
    expect(element.closeAnchor()).to.equal(false); expect(element.focusAnchor()).to.equal(false);
    expect(element.getFeatureState({ source: 'points', id: 1 })).to.equal(undefined);
    expect(peer.sources.size).to.equal(1); await tick();
    expect(counters.map(counter => counter.imports)).to.deep.equal([0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('builds the map when the style arrives after the stylesheets', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const chrome = await import('./map-engine-chrome.styles.js');
    const gate = hold(loadMapEngineChromeStyles, chrome);
    const element = create(el => { el.mapStyle = '' as never; });
    wrapper.append(element);
    await waitUntil(() => element.shadowRoot!.querySelector('[part="error"]') !== null, 'the missing style is reported');
    gate.release(); await tick();
    element.mapStyle = LYRA_MAP_EMPTY_STYLE;
    await waitUntil(() => element.map !== undefined, 'the late style builds the map');
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  });

  it('fails visibly without the engine stylesheet and recovers with a new style', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    setMapFeatureImporter(loadMapEngineChromeStyles, async () => { throw new Error('offline'); });
    const element = create(); wrapper.append(element);
    let failed = false;
    void element.whenControlsReady().catch(() => { failed = true; });
    await waitUntil(() => element.shadowRoot!.querySelector('[part="error"]') !== null, 'the failure is shown');
    await tick();
    expect(failed, 'controls never count as ready').to.equal(true);
    expect(element.map === undefined).to.equal(true);
    setMapFeatureImporter(loadMapEngineChromeStyles);
    element.mapStyle = { ...LYRA_MAP_EMPTY_STYLE };
    await waitUntil(() => element.map !== undefined, 'a new style loads the stylesheet again');
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  });

  it('never imports the data-layer runtime for a map without data layers or a choropleth', async () => {
    const counter = count(loadMapDataLayerRuntime, dataLayerRuntime);
    const { element, peer } = await mount(el => { el.controls = { attribution: false }; });
    await settle(element, peer); await tick();
    expect(counter.imports).to.equal(0);
  });

  it('holds construction until the data-layer runtime arrives, then builds the rows on first load', async () => {
    const gate = hold(loadMapDataLayerRuntime, dataLayerRuntime);
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const element = create(el => {
      el.controls = { attribution: false };
      el.dataLayers = [{ sourceId: 'points', geojson: { type: 'FeatureCollection', features: [{ type: 'Feature', id: 1, properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } }] } }];
    });
    wrapper.append(element);
    await waitUntil(() => gate.imports === 1); await tick();
    expect(element.map === undefined).to.equal(true);
    let settled = false; void element.updateComplete.then(() => { settled = true; });
    await tick(); expect(settled).to.equal(false);
    gate.release();
    await waitUntil(() => element.map !== undefined); await element.updateComplete;
    const peer = element.map as unknown as LazyMap;
    peer.fire('load'); await element.whenStyleReady(); await settle(element, peer);
    expect([...peer.sources.keys()].length).to.equal(1);
    expect(settled).to.equal(true); expect(gate.imports).to.equal(1);
  });

  it('assigns rows to a live map once the data-layer runtime loads, and reports a runtime that cannot load', async () => {
    const gate = hold(loadMapDataLayerRuntime, dataLayerRuntime);
    const { element, peer } = await mount(el => { el.controls = { attribution: false }; });
    await settle(element, peer);
    element.dataLayers = [{ sourceId: 'points', geojson: { type: 'FeatureCollection', features: [] } }];
    await waitUntil(() => gate.imports === 1);
    expect(peer.sources.size).to.equal(0);
    gate.fail(); await element.updateComplete; await tick(); await element.updateComplete;
    expect(text(element)).to.contain('The map could not be initialized.');
    expect(peer.sources.size).to.equal(0);
  });

  it('does not import projection for a revoked row array, and loads when a readable replacement arrives', async () => {
    const gate = hold(loadMapDataLayerRuntime, dataLayerRuntime);
    const row = { sourceId: 'live', geojson: { type: 'FeatureCollection' as const, features: [] } };
    const input = Proxy.revocable([row], {});
    input.revoke();
    const { element, peer } = await mount(el => { el.controls = { attribution: false }; el.dataLayers = input.proxy; });
    await settle(element, peer);
    expect(gate.imports).to.equal(0);
    element.dataLayers = [row];
    await waitUntil(() => gate.imports === 1);
    expect(peer.sources.size).to.equal(0);
    gate.release();
    await settle(element, peer);
    expect(peer.sources.size).to.equal(1);
    expect(gate.imports).to.equal(1);
    expect(element.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  });

  it('renders armed drawing controls at once and starts the session once its runtime loads, with whenIdle covering the load', async () => {
    const gate = hold(loadMapDrawingRuntime, drawingRuntime);
    const { element, peer } = await mount(el => { el.drawMode = 'line'; });
    await waitUntil(() => gate.imports === 1);
    const add = () => element.shadowRoot!.querySelector<HTMLButtonElement>('[part="drawing-add"]');
    expect(add()?.disabled).to.equal(true);
    expect(element.undoDrawing()).to.equal(false); expect(element.completeDrawing()).to.equal(false);
    let idle = false; void element.whenIdle().then(() => { idle = true; }, () => undefined);
    peer.idle = true; peer.fire('idle'); await tick(); expect(idle).to.equal(false);
    gate.release(); await waitUntil(() => idle); await element.updateComplete;
    expect(add()?.disabled).to.equal(false); expect(gate.imports).to.equal(1);
    const starts = capture(element, 'lr-map-draw-start');
    peer.fire('click', { point: { x: 1, y: 2 }, lngLat: { lng: 1, lat: 2 } });
    expect(starts.length).to.equal(1);
  });

  it('keeps a sticky armed mode across a cancel while its runtime loads', async () => {
    const gate = hold(loadMapDrawingRuntime, drawingRuntime);
    const { element, peer } = await mount(el => { el.drawMode = 'line'; el.drawingSticky = true; });
    await waitUntil(() => gate.imports === 1); const cancels = capture(element, 'lr-map-draw-cancel');
    expect(element.cancelDrawing()).to.equal(true); expect([element.drawMode, cancels.length]).to.deep.equal(['line', 1]);
    gate.release(); await settle(element, peer);
    expect(element.shadowRoot!.querySelector('[part="drawing-controls"]') === null).to.equal(false);
  });
  it('cancels an armed mode synchronously while its runtime loads, with the same frozen detail and no session afterwards', async () => {
    const gate = hold(loadMapDrawingRuntime, drawingRuntime);
    const { element, peer } = await mount(el => { el.drawMode = 'polygon'; });
    await waitUntil(() => gate.imports === 1); const cancels = capture(element, 'lr-map-draw-cancel');
    expect(element.cancelDrawing()).to.equal(true); expect(element.cancelDrawing()).to.equal(false);
    expect(element.drawMode).to.equal('none'); expect(cancels).to.deep.equal([{ mode: 'polygon', phase: 'cancelled', vertices: [], reason: 'cancel' }]);
    expect(Object.isFrozen(cancels[0]) && Object.isFrozen((cancels[0] as LyraMapDrawingSnapshot).vertices)).to.equal(true);
    gate.release(); await settle(element, peer);
    expect(element.shadowRoot!.querySelector('[part="drawing-controls"]') === null).to.equal(true); expect(peer.gestureCalls.length).to.equal(0);
  });

  it('returns false from editDrawing while its runtime loads, shares one import, then admits the snapshot after whenIdle', async () => {
    const gate = hold(loadMapDrawingRuntime, drawingRuntime);
    const { element, peer } = await mount(); await element.whenStyleReady(); const input = completed();
    expect(element.editDrawing(input)).to.equal(false); expect(element.editDrawing(input)).to.equal(false);
    expect(gate.imports).to.equal(1); expect(peer.sources.size).to.equal(0); expect(peer.gestureCalls.length).to.equal(0);
    gate.release(); await settle(element, peer);
    expect(element.editDrawing(input)).to.equal(true); await settle(element, peer);
    expect(peer.sources.size).to.equal(1); expect(element.cancelDrawing()).to.equal(true);
  });

  it('fails closed with localized drawing feedback when its runtime cannot load, and retries when drawing is requested again', async () => {
    const gate = hold(loadMapDrawingRuntime, drawingRuntime);
    const { element } = await mount(el => { el.drawMode = 'line'; el.strings = { mapDrawingUnavailable: 'Drawing tools unavailable' }; });
    await waitUntil(() => gate.imports === 1); gate.fail();
    await waitUntil(() => text(element).includes('Drawing tools unavailable'));
    expect(element.drawMode).to.equal('line'); await element.updateComplete; await tick(); expect(gate.imports).to.equal(1);
    setMapFeatureImporter(loadMapDrawingRuntime, async () => drawingRuntime);
    element.drawMode = 'none'; await element.updateComplete; element.drawMode = 'line'; await element.updateComplete;
    await waitUntil(() => element.shadowRoot!.querySelector<HTMLButtonElement>('[part="drawing-add"]')?.disabled === false);
    expect(text(element)).not.to.include('Drawing tools unavailable');
  });

  it('returns false from setFeatureState while its runtime loads, then admits the write after whenIdle', async () => {
    const gate = hold(loadMapFeatureStateRuntime, stateRuntime);
    const geojson = { type: 'FeatureCollection' as const, features: [] };
    const { element, peer } = await mount(el => { el.dataLayers = [{ sourceId: 'points', geojson }]; });
    await element.whenStyleReady(); await settle(element, peer);
    const target = { origin: 'data-layer' as const, source: 'points', id: 1 };
    expect(element.setFeatureState(target, { selected: true })).to.equal(false); expect(element.removeFeatureState(target)).to.equal(false);
    expect(gate.imports).to.equal(1); expect(element.getFeatureState(target)).to.equal(undefined);
    let idle = false; void element.whenIdle().then(() => { idle = true; }, () => undefined); await tick(); expect(idle).to.equal(false);
    gate.release(); await waitUntil(() => idle);
    expect(element.setFeatureState(target, { selected: true })).to.equal(true); expect(element.getFeatureState(target)).to.deep.equal({ selected: true });
    await settle(element, peer); expect(peer.stateCalls.length).to.equal(1);
  });

  it('shows localized feature-state feedback when its runtime cannot load and retries after a new style', async () => {
    const gate = hold(loadMapFeatureStateRuntime, stateRuntime);
    const { element, peer } = await mount(el => {
      el.dataLayers = [{ sourceId: 'points', geojson: { type: 'FeatureCollection', features: [] } }];
      el.strings = { mapFeatureStateUnavailable: 'Highlighting unavailable' };
    });
    await element.whenStyleReady(); await settle(element, peer);
    const target = { origin: 'data-layer' as const, source: 'points', id: 1 };
    expect(element.setFeatureState(target, { selected: true })).to.equal(false); gate.fail();
    await waitUntil(() => text(element).includes('Highlighting unavailable'));
    expect(element.setFeatureState(target, { selected: true })).to.equal(false); expect(gate.imports).to.equal(1);
    setMapFeatureImporter(loadMapFeatureStateRuntime, async () => stateRuntime);
    element.mapStyle = { ...LYRA_MAP_EMPTY_STYLE }; await element.updateComplete; await element.whenStyleReady(); await settle(element, peer);
    expect(element.setFeatureState(target, { selected: true })).to.equal(false); await element.whenIdle();
    expect(element.setFeatureState(target, { selected: true })).to.equal(true);
  });

  it('rejects an export with capture-failed and localized feedback when its runtime cannot load', async () => {
    const gate = hold(loadMapImageExportRuntime, exportRuntime);
    const { element } = await mount(el => { el.strings = { mapExportUnavailable: 'Export unavailable' }; });
    const errors = capture(element, 'lr-map-export-error');
    const pending = element.exportImage({ attribution: false }); gate.fail();
    let failure: unknown; try { await pending; } catch (error) { failure = error; }
    expect(failure instanceof LyraMapImageExportError && failure.code).to.equal('capture-failed');
    expect(errors).to.deep.equal([{ code: 'capture-failed' }]); await element.updateComplete;
    expect(text(element)).to.include('Export unavailable');
  });

  it('admits export options when called, before its runtime loads', async () => {
    const gate = hold(loadMapImageExportRuntime, exportRuntime);
    const { element } = await mount(); const errors = capture(element, 'lr-map-export-error');
    const options: { type: string } = { type: 'image/gif' };
    const pending = element.exportImage(options as never); options.type = 'image/png'; gate.release();
    let failure: unknown; try { await pending; } catch (error) { failure = error; }
    expect(failure instanceof LyraMapImageExportError && failure.code).to.equal('invalid-options'); expect(errors).to.deep.equal([{ code: 'invalid-options' }]);
  });

  it('cancels quietly when the style changes while the export runtime loads', async () => {
    const gate = hold(loadMapImageExportRuntime, exportRuntime);
    const { element } = await mount(); const errors = capture(element, 'lr-map-export-error');
    const pending = element.exportImage({ attribution: false });
    element.mapStyle = { ...LYRA_MAP_EMPTY_STYLE }; await element.updateComplete; gate.release();
    let failure: unknown; try { await pending; } catch (error) { failure = error; }
    expect(failure instanceof LyraMapImageExportError && failure.code).to.equal('cancelled'); expect(errors.length).to.equal(0);
  });

  it('waits for URL ownership before constructing, so a valid initial hash still sets the first camera', async () => {
    const gate = hold(loadMapHashRuntime, hashRuntime);
    history.replaceState({}, '', '#map=9/40/20');
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`); const element = create(el => { el.hash = true; }); wrapper.append(element);
    await waitUntil(() => gate.imports === 1); await element.updateComplete; await tick();
    expect(element.map === undefined).to.equal(true);
    const placeholder = () => element.shadowRoot!.querySelector('[part="initialization-placeholder"]') !== null;
    await waitUntil(placeholder, 'the placeholder stands in for the waiting map');
    gate.release(); await waitUntil(() => element.map !== undefined);
    await waitUntil(() => !placeholder(), 'the map replaces the placeholder');
    const peer = element.map as unknown as LazyMap;
    expect(peer.zoom).to.equal(9); expect(peer.center).to.deep.equal({ lng: 20, lat: 40 });
  });

  it('constructs without touching the URL and reports localized control feedback when URL ownership cannot load', async () => {
    const gate = hold(loadMapHashRuntime, hashRuntime);
    history.replaceState({}, '', '#map=9/40/20');
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const element = create(el => { el.hash = true; el.strings = { mapControlUnavailable: 'URL sync unavailable' }; }); wrapper.append(element);
    await waitUntil(() => gate.imports === 1); gate.fail(); await waitUntil(() => element.map !== undefined);
    const peer = element.map as unknown as LazyMap;
    expect(peer.zoom).to.equal(element.zoom); await waitUntil(() => text(element).includes('URL sync unavailable'));
    peer.zoom = 5; peer.fire('moveend', { originalEvent: {} }); expect(location.hash).to.equal('#map=9/40/20');
  });

  for (const fails of [false, true]) it(`leaves a disconnected map inert when its URL runtime ${fails ? 'rejects' : 'loads'} and retries on reconnect`, async () => {
    const gate = hold(loadMapHashRuntime, hashRuntime);
    history.replaceState({}, '', '#map=9/40/20');
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const element = create(el => { el.hash = true; }); wrapper.append(element);
    await waitUntil(() => gate.imports === 1);
    const loading = loadMapHashRuntime().then(() => 'loaded', () => 'failed');
    element.remove();
    if (fails) gate.fail(); else gate.release();
    expect(await loading).to.equal(fails ? 'failed' : 'loaded');
    await tick(); await element.updateComplete;
    expect(element.map === undefined).to.equal(true);
    expect(location.hash).to.equal('#map=9/40/20');
    if (fails) setMapFeatureImporter(loadMapHashRuntime, async () => hashRuntime);
    history.replaceState({}, '', '#map=7/30/10');
    wrapper.append(element);
    await waitUntil(() => element.map !== undefined);
    const peer = element.map as unknown as LazyMap;
    expect(peer.zoom).to.equal(7);
    expect(peer.center).to.deep.equal({ lng: 10, lat: 30 });
    expect(location.hash).to.equal('#map=7/30/10');
  });

  it('loads layer ordering before GeoJSON placement mutates native resources', async () => {
    const gate = hold(loadMapOwnedFeatureRuntime, ownedRuntime);
    const { element, peer } = await mountWithBasemap(el => {
      el.dataLayers = [{ sourceId: 'points', before: 'water', geojson: { type: 'FeatureCollection', features: [] } }];
    }, peer => {
      Object.assign(peer, { setLayerZoomRange: (id: string, minzoom: number, maxzoom: number) => {
        const layer = peer.layers.get(id); if (layer) Object.assign(layer, { minzoom, maxzoom });
      } });
    });
    let ready = false; void element.whenStyleReady().then(() => { ready = true; }, () => undefined);
    await waitUntil(() => gate.imports === 1); await tick();
    expect(ready).to.equal(false); expect(peer.sources.size).to.equal(0);
    gate.release(); await waitUntil(() => ready);
    expect(peer.sources.size).to.equal(1);
    expect(peer.order.indexOf('water')).to.equal(peer.order.length - 1);
    expect(gate.imports).to.equal(1);
  });

  it('restores overlays through the on-demand ownership runtime before style readiness settles', async () => {
    const gate = hold(loadMapOwnedFeatureRuntime, ownedRuntime);
    const { element, peer } = await mount(el => { el.overlays = overlay; });
    let ready = false; void element.whenStyleReady().then(() => { ready = true; }, () => undefined);
    await waitUntil(() => gate.imports === 1); await tick();
    expect(ready).to.equal(false); expect(peer.sources.has('local')).to.equal(false);
    gate.release(); await waitUntil(() => ready);
    expect(peer.sources.has('local') && peer.layers.has('local-fill')).to.equal(true);
  });

  it('fails closed with the localized initialization fallback when resource ownership cannot load', async () => {
    const gate = hold(loadMapOwnedFeatureRuntime, ownedRuntime);
    const { element } = await mount(el => { el.overlays = overlay; el.strings = { mapInitializationFailed: 'Map resources unavailable' }; });
    const ready = element.whenStyleReady().then(() => 'ready', () => 'rejected');
    await waitUntil(() => gate.imports === 1); gate.fail();
    expect(await ready).to.equal('rejected');
    await waitUntil(() => element.shadowRoot!.querySelector('[part="error"]')?.textContent?.includes('Map resources unavailable') === true);
    expect(element.map === undefined).to.equal(true);
  });

  it('admits invalid resources once their runtime loads and keeps the same localized fallback', async () => {
    const gate = hold(loadMapOwnedFeatureRuntime, ownedRuntime);
    const { element } = await mount(el => {
      el.overlays = { sources: [{ id: 'invalid', source: { type: 'geojson', data: () => undefined } }] } as never;
      el.strings = { mapInitializationFailed: 'Map resources unavailable' };
    });
    await waitUntil(() => gate.imports === 1); gate.release();
    await waitUntil(() => element.shadowRoot!.querySelector('[part="error"]')?.textContent?.includes('Map resources unavailable') === true);
    expect(element.map === undefined).to.equal(true);
  });

  it('loads image preparation only for registered images and override ownership only for overrides', async () => {
    const images = count(loadMapImageRuntime, imageRuntime), overrides = count(loadMapStyleOverrideRuntime, overrideRuntime);
    const { element, peer } = await mount(el => { el.overlays = overlay; });
    await element.whenStyleReady(); await settle(element, peer);
    expect([images.imports, overrides.imports]).to.deep.equal([0, 0]);
    element.images = [{ id: 'pin', source: { kind: 'svg', markup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4" fill="red"/></svg>' }, width: 4, height: 4, pixelRatio: 1 }];
    await element.updateComplete; await element.whenStyleReady(); await settle(element, peer);
    expect([images.imports, overrides.imports]).to.deep.equal([1, 0]); expect(peer.images.has('pin')).to.equal(true);
    peer.layers.set('water', { id: 'water', type: 'fill' }); peer.order.push('water');
    element.styleOverrides = [{ layerId: 'water', paint: { 'fill-color': '#336699' } }];
    await element.updateComplete; await settle(element, peer);
    expect([images.imports, overrides.imports]).to.deep.equal([1, 1]); expect(peer.paint.get('water:fill-color')).to.equal('#336699');
  });

  it('reports a provider image limit until the map is disposed or the provider is cleared', async () => {
    const { element, peer, wrapper } = await mount(el => {
      el.strings = { imageViewerFailedToLoad: 'Sprite unavailable' };
      el.imageProvider = id => ({ id, width: 2049, height: 1, pixelRatio: 1,
        source: { kind: 'url', url: '/sprite.png' } });
    });
    await settle(element, peer);
    const notice = () => element.shadowRoot!.querySelector('[part="configuration-error"]')?.textContent;
    const exceed = (map: LazyMap) => captureDevWarnings(async () => {
      map.fire('styleimagemissing', { id: 'oversized' });
      await waitUntil(() => notice() === 'Sprite unavailable');
    }, ['lyra-map-image-provider:']);
    await exceed(peer);
    expect(peer.images.size).to.equal(0);
    expect(element.map === peer).to.equal(true);
    element.remove();
    await waitUntil(() => peer.removed);
    wrapper.append(element);
    await waitUntil(() => element.map !== undefined && element.map !== peer);
    const replacement = element.map as unknown as LazyMap;
    replacement.fire('load');
    await settle(element, replacement);
    expect(notice()).to.equal(undefined);
    await exceed(replacement);
    element.imageProvider = undefined;
    await element.updateComplete;
    expect(notice()).to.equal(undefined);
  });

  for (const warm of [false, true]) it(`applies images and a provider together after idle with the ownership runtime ${warm ? 'loaded' : 'unloaded'}`, async () => {
    const gate = hold(loadMapOwnedFeatureRuntime, ownedRuntime);
    if (warm) { gate.release(); await loadMapOwnedFeatureRuntime(); }
    const { element, peer } = await mount(); await settle(element, peer);
    const asked: string[] = [];
    const descriptor = (id: string): imageRuntime.LyraMapImage => ({ id, width: 4, height: 4, pixelRatio: 1,
      source: { kind: 'svg', markup: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4" fill="red"/></svg>' } });
    element.images = [descriptor('declared')];
    element.imageProvider = id => { asked.push(id); return descriptor(id); };
    element.overlays = overlay;
    await element.updateComplete;
    if (!warm) {
      let idle = false; void element.whenIdle().then(() => { idle = true; }, () => undefined);
      await tick(); expect(idle).to.equal(false); expect(peer.images.size).to.equal(0);
      gate.release();
    }
    await settle(element, peer);
    expect(peer.images.has('declared')).to.equal(true);
    expect(peer.layers.has('local-fill')).to.equal(true);
    peer.fire('styleimagemissing', { id: 'provided' });
    await waitUntil(() => peer.images.has('provided'));
    expect(asked).to.deep.equal(['provided']); expect(gate.imports).to.equal(1);
    expect(element.map === peer).to.equal(true);
  });

  for (const remove of [false, true]) it(`restarts pending image preparation when its provider is ${remove ? 'removed' : 'replaced'}`, async () => {
    const gate = hold(loadMapImageRuntime, imageRuntime);
    const asked: string[] = [], retired: string[] = [];
    const descriptor = (id: string): imageRuntime.LyraMapImage => ({ id, width: 4, height: 4, pixelRatio: 1,
      source: { kind: 'svg', markup: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4" fill="red"/></svg>' } });
    const { element, peer } = await mount(el => {
      el.imageProvider = id => { retired.push(id); return descriptor(id); };
    });
    await settle(element, peer);
    element.images = [descriptor('declared')]; element.overlays = overlay;
    await element.updateComplete; await waitUntil(() => gate.imports === 1);
    const pending = element.whenIdle().then(() => 'idle', () => 'rejected');
    element.imageProvider = remove ? undefined : id => { asked.push(id); return descriptor(id); };
    await element.updateComplete; gate.release();
    expect(await pending).to.equal('idle'); await settle(element, peer);
    expect(peer.images.has('declared')).to.equal(true); expect(peer.layers.has('local-fill')).to.equal(true);
    expect(element.map === peer).to.equal(true);
    peer.fire('styleimagemissing', { id: 'provided' });
    if (!remove) await waitUntil(() => peer.images.has('provided'));
    else { await tick(); expect(peer.images.has('provided')).to.equal(false); }
    expect(retired).to.deep.equal([]); expect(asked).to.deep.equal(remove ? [] : ['provided']);
  });

  it('loads override ownership before any native resource change, so overlays and overrides apply together', async () => {
    const gate = hold(loadMapStyleOverrideRuntime, overrideRuntime);
    const { element, peer } = await mountWithBasemap(el => { el.overlays = overlay; el.styleOverrides = [{ layerId: 'water', paint: { 'fill-color': '#336699' } }]; });
    await waitUntil(() => gate.imports === 1); await tick();
    expect(peer.sources.has('local')).to.equal(false);
    gate.release(); await element.whenStyleReady(); await settle(element, peer);
    expect(peer.sources.has('local') && peer.paint.get('water:fill-color') === '#336699').to.equal(true);
  });

  it('fails closed before any native resource change when override ownership cannot load', async () => {
    const gate = hold(loadMapStyleOverrideRuntime, overrideRuntime);
    let added = 0;
    const { element } = await mountWithBasemap(el => {
      el.overlays = overlay; el.styleOverrides = [{ layerId: 'water', paint: { 'fill-color': '#336699' } }];
      el.strings = { mapInitializationFailed: 'Map resources unavailable' };
    }, peer => { peer.afterAddSource = () => { added += 1; }; });
    await waitUntil(() => gate.imports === 1); gate.fail();
    await waitUntil(() => element.shadowRoot!.querySelector('[part="error"]')?.textContent?.includes('Map resources unavailable') === true);
    expect(added).to.equal(0);
  });

  it('keeps an anchor hidden until its runtime loads, then places it', async () => {
    const gate = hold(loadMapAnchorRuntime, anchorRuntime);
    const slot = document.createElement('section'); slot.slot = 'anchor'; slot.append(Object.assign(document.createElement('button'), { textContent: 'Anchor action' }));
    const { element } = await mount(el => { el.append(slot); el.anchorLngLat = [0, 0]; });
    await waitUntil(() => gate.imports === 1); await tick();
    const panel = () => element.shadowRoot!.querySelector<HTMLElement>('[part="anchor"]')!;
    expect(panel().hidden).to.equal(true); expect(element.focusAnchor()).to.equal(false); expect(element.closeAnchor()).to.equal(false);
    gate.release();
    await waitUntil(() => !panel().hidden && panel().style.left !== '' && getComputedStyle(panel()).visibility !== 'hidden', 'anchor was not placed');
    expect(element.focusAnchor()).to.equal(true);
  });

  it('adds requested controls once their runtime loads and reports localized feedback when it cannot', async () => {
    const gate = hold(loadMapControlRuntime, controlRuntime);
    const { element, peer } = await mount(el => { el.controls = { geolocate: true, attribution: false }; el.strings = { mapControlUnavailable: 'Controls unavailable' }; });
    await waitUntil(() => gate.imports === 1); expect(peer.controls.size).to.equal(0);
    gate.fail(); await waitUntil(() => text(element).includes('Controls unavailable')); expect(peer.controls.size).to.equal(0);
    setMapFeatureImporter(loadMapControlRuntime, async () => controlRuntime);
    element.controls = { geolocate: true }; await element.updateComplete;
    await waitUntil(() => peer.controls.size === 2); expect(text(element)).not.to.include('Controls unavailable');
  });

  for (const change of ['style', 'disconnect'] as const) {
    it(`cancels a failed export import quietly after ${change}`, async () => {
      const gate = hold(loadMapImageExportRuntime, exportRuntime);
      const { element } = await mount(el => { el.strings = { mapExportUnavailable: 'Export unavailable' }; });
      const errors = capture(element, 'lr-map-export-error');
      const pending = element.exportImage({ attribution: false }).then(() => 'exported', error => {
        expect(error instanceof LyraMapImageExportError).to.equal(true);
        return (error as LyraMapImageExportError).code;
      });
      if (change === 'style') element.mapStyle = { ...LYRA_MAP_EMPTY_STYLE };
      else element.remove();
      await element.updateComplete;
      gate.fail();
      expect(await pending).to.equal('cancelled');
      await element.updateComplete;
      expect(errors).to.deep.equal([]);
      expect(text(element)).not.to.include('Export unavailable');
    });
  }

  for (const fails of [false, true]) {
    it(`keeps controls detached when their pending import ${fails ? 'fails' : 'loads'} after disconnect`, async () => {
      const gate = hold(loadMapControlRuntime, controlRuntime);
      const { element, peer, wrapper } = await mount(el => {
        el.controls = { geolocate: true, attribution: false };
        el.strings = { mapControlUnavailable: 'Controls unavailable' };
      });
      await waitUntil(() => gate.imports === 1);
      const pending = loadMapControlRuntime().then(() => 'loaded', () => 'failed');
      element.remove();
      if (fails) gate.fail(); else gate.release();
      expect(await pending).to.equal(fails ? 'failed' : 'loaded');
      await element.updateComplete;
      expect(peer.controls.size).to.equal(0);
      expect(peer.removed).to.equal(true);
      expect(text(element)).not.to.include('Controls unavailable');
      if (fails) setMapFeatureImporter(loadMapControlRuntime, async () => controlRuntime);
      wrapper.append(element);
      await waitUntil(() => element.map !== undefined && element.map !== peer);
      const replacement = element.map as unknown as LazyMap;
      await waitUntil(() => replacement.controls.size === 1);
      expect(peer.controls.size).to.equal(0);
      expect(text(element)).not.to.include('Controls unavailable');
    });
  }

  it('does not load feature-state ownership for writes before connection or after disconnect', async () => {
    const requests = count(loadMapFeatureStateRuntime, stateRuntime);
    const element = create(el => { el.controls = { attribution: false }; });
    const target = { origin: 'data-layer' as const, source: 'points', id: 1 };
    const declined = () => {
      expect(element.setFeatureState(target, { selected: true })).to.equal(false);
      expect(element.removeFeatureState(target)).to.equal(false);
      expect(element.getFeatureState(target)).to.equal(undefined);
    };
    declined();
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    wrapper.append(element);
    await waitUntil(() => element.map !== undefined);
    await element.updateComplete;
    element.remove();
    declined();
    expect(requests.imports).to.equal(0);
  });

  for (const change of ['replace', 'remove', 'disconnect'] as const) {
    it(`retires an image provider on ${change} while its ownership runtime loads`, async () => {
      const gate = hold(loadMapOwnedFeatureRuntime, ownedRuntime);
      const calls: string[] = [];
      const descriptor = (id: string): imageRuntime.LyraMapImage => ({ id, width: 4, height: 4, pixelRatio: 1,
        source: { kind: 'svg', markup: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4" fill="red"/></svg>' } });
      const { element, peer } = await mount(el => {
        el.controls = { attribution: false };
        el.imageProvider = id => { calls.push(`old:${id}`); return descriptor(id); };
      });
      await waitUntil(() => gate.imports === 1);
      if (change === 'disconnect') element.remove();
      else element.imageProvider = change === 'remove' ? undefined : id => { calls.push(`new:${id}`); return descriptor(id); };
      await element.updateComplete;
      gate.release();
      await loadMapOwnedFeatureRuntime();
      if (change !== 'disconnect') await settle(element, peer);
      peer.fire('styleimagemissing', { id: 'pin' });
      if (change === 'replace') await waitUntil(() => peer.images.has('pin'));
      expect(calls).to.deep.equal(change === 'replace' ? ['new:pin'] : []);
      expect(peer.images.size).to.equal(change === 'replace' ? 1 : 0);
      expect(peer.removed).to.equal(change === 'disconnect');
    });
  }

  it('retries a failed drawing import when editing a saved drawing', async () => {
    const gate = hold(loadMapDrawingRuntime, drawingRuntime);
    const { element, peer } = await mount(el => { el.strings = { mapDrawingUnavailable: 'Drawing tools unavailable' }; });
    const input = completed();
    expect(element.editDrawing(input)).to.equal(false);
    gate.fail();
    await waitUntil(() => text(element).includes('Drawing tools unavailable'));
    const requests = count(loadMapDrawingRuntime, drawingRuntime);
    expect(element.editDrawing(input)).to.equal(false);
    await settle(element, peer);
    expect(element.editDrawing(input)).to.equal(true);
    await settle(element, peer);
    expect(requests.imports).to.equal(1);
    expect(peer.sources.size).to.equal(1);
    expect(text(element)).not.to.include('Drawing tools unavailable');
    expect(element.cancelDrawing()).to.equal(true);
  });

  it('warns once and leaves missing images missing when the image provider runtime cannot load', async () => {
    const gate = hold(loadMapOwnedFeatureRuntime, ownedRuntime);
    const calls: string[] = [];
    let element!: LyraMap, peer!: LazyMap;
    const warnings = await captureDevWarnings(async () => {
      ({ element, peer } = await mount(el => {
        el.controls = { attribution: false };
        el.imageProvider = id => { calls.push(id); return undefined; };
      }));
      await waitUntil(() => gate.imports === 1);
      gate.fail();
      await tick(); await element.updateComplete;
    }, ['lyra-map-image-provider-runtime']);
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.include('imageProvider runtime could not be loaded');
    peer.fire('styleimagemissing', { id: 'pin' }); await tick();
    expect(calls).to.deep.equal([]);
    expect(peer.images.size).to.equal(0);
    expect(peer.removed).to.equal(false);
    expect(element.map === (peer as unknown)).to.equal(true);
  });

  it('loads resource ownership for an overlays record whose keys cannot be listed, then reports it unusable', async () => {
    const gate = hold(loadMapOwnedFeatureRuntime, ownedRuntime);
    const { element, peer } = await mount(el => {
      el.controls = { attribution: false };
      el.strings = { mapInitializationFailed: 'Overlay unavailable' };
      el.overlays = new Proxy({}, { ownKeys() { throw new TypeError('unlistable keys'); } }) as never;
    });
    await waitUntil(() => gate.imports === 1, 'an unlistable overlays record must not pass as the empty default');
    gate.release();
    await waitUntil(() => text(element).includes('Overlay unavailable'));
    expect(peer.sources.size).to.equal(0);
    expect(peer.layers.size).to.equal(0);
  });
});
