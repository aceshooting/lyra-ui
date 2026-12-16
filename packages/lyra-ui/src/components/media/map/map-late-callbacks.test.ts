import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import type { FeatureCollection } from 'geojson';
import { ControlMapEngine, FakeGeolocateControl, type FakeMapControl } from '../../../../test/map-control-engine.js';
import { captureConsoleWarnings, captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { setMapFeatureImporter } from '../../../../test/map-feature-loader-fixtures.js';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import { mapCameraSessionAttachment } from '../../../internal/map-camera-session.js';
import { mapCustomLayerAttachment } from '../../../internal/map-custom-layer-attachment.js';
import '../../lr-map.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from '../../lr-map.js';
import { loadMapAnchorRuntime, loadMapControlRuntime, loadMapDataLayerRuntime, loadMapOwnedFeatureRuntime } from './map-feature-loader.js';

type EngineEvent = Record<string, unknown>;

/** A loaded engine whose callbacks and capabilities each test scripts. */
class CallbackMap extends ControlMapEngine {
  static replayOnSubscribe = false;
  static onPadding?: () => void;
  static onCenter?: () => void;
  leaves?: unknown;
  styles = 0;
  resizes = 0;
  onResize?: () => void;
  onSource?: (id: string) => void;
  override on(type: string, listener: (event: EngineEvent) => void): this {
    super.on(type, listener);
    // The map publishes the engine once it has subscribed to `moveend`, the last of its own events.
    if (CallbackMap.replayOnSubscribe) {
      for (const known of [...this.listeners.keys()]) this.fire(known, { point: { x: 1, y: 2 }, lngLat: { lng: 3, lat: 4 } });
      if (type === 'moveend') CallbackMap.replayOnSubscribe = false;
    }
    return this;
  }
  override setStyle(): this { this.styles += 1; return super.setStyle(); }
  override resize(): void { this.resizes += 1; this.onResize?.(); }
  override addSource(id: string, source?: unknown): this {
    super.addSource(id, source);
    if (this.leaves) Object.assign(this.sources.get(id)!, { getClusterLeaves: this.leaves });
    this.onSource?.(id);
    return this;
  }
  getPaintProperty(): undefined { return undefined; }
  getLayoutProperty(): undefined { return undefined; }
  override getCenter() { CallbackMap.onCenter?.(); return super.getCenter(); }
  setPadding(): void { CallbackMap.onPadding?.(); }
  getBounds() { return { getWest: () => -10, getSouth: () => -10, getEast: () => 10, getNorth: () => 10 }; }
  unproject(point: readonly [number, number]) { return { lng: point[0] / 10, lat: -point[1] / 10 }; }
}

/** Markers whose engine may have no element for them, or may refuse to remove them. */
class CallbackMarker {
  static elements = true;
  static refuseRemoval = false;
  static removed = 0;
  private readonly element = document.createElement('div');
  setLngLat(): this { return this; }
  setPopup(): this { return this; }
  getPopup(): undefined { return undefined; }
  addTo(): this { return this; }
  getElement(): HTMLElement | undefined { return CallbackMarker.elements ? this.element : undefined; }
  remove(): void {
    CallbackMarker.removed += 1;
    if (CallbackMarker.refuseRemoval) throw new Error('marker unavailable');
  }
}
class CallbackPopup {
  setText(): this { return this; }
  setHTML(): this { return this; }
  on(): this { return this; }
  isOpen(): boolean { return false; }
  getElement(): undefined { return undefined; }
}

const POINTS: FeatureCollection = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', id: 'a', properties: { name: 'Alpha', pop: 4 }, geometry: { type: 'Point', coordinates: [2, 3] } }],
};
const observerDescriptor = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
const contextDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext');
const originalContext = HTMLCanvasElement.prototype.getContext;

async function construct(configure: (element: LyraMap) => void = () => undefined) {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="width:320px;height:240px"></div>`);
  const element = document.createElement('lr-map') as LyraMap;
  element.style.cssText = 'width:100%;height:100%';
  element.engine = 'maplibre';
  element.initialization = 'eager';
  element.mapStyle = LYRA_MAP_EMPTY_STYLE;
  element.controls = { attribution: false };
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: CallbackMap, Marker: CallbackMarker, Popup: CallbackPopup, GeolocateControl: FakeGeolocateControl });
  configure(element);
  wrapper.append(element);
  await waitUntil(() => element.map !== undefined);
  await element.updateComplete;
  return { wrapper, element, peer: element.map as unknown as CallbackMap };
}

async function idle(element: LyraMap): Promise<void> {
  await element.updateComplete;
  (element.map as unknown as CallbackMap).triggerRepaint();
  await element.whenIdle();
}

async function mount(configure?: (element: LyraMap) => void) {
  const mounted = await construct(configure);
  mounted.peer.ready = true;
  mounted.peer.fire('load');
  await mounted.element.whenStyleReady();
  await idle(mounted.element);
  return mounted;
}

function record(element: LyraMap, ...types: string[]): string[] {
  const seen: string[] = [];
  for (const type of types) element.addEventListener(type, () => { seen.push(type); });
  return seen;
}
const issue = (element: LyraMap): boolean => element.shadowRoot!.querySelector('[part="configuration-error"]') !== null;

describe('lr-map engine callbacks at unexpected times', () => {
  beforeEach(() => {
    CallbackMap.initialReady = false;
    CallbackMap.prepare = undefined;
    CallbackMap.replayOnSubscribe = false;
    CallbackMap.onPadding = undefined;
    CallbackMap.onCenter = undefined;
    CallbackMarker.elements = true;
    CallbackMarker.refuseRemoval = false;
    CallbackMarker.removed = 0;
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true, writable: true,
      value(this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
        return id === 'webgl2' ? {} : originalContext.call(this, id as never, ...(rest as []));
      },
    });
  });
  afterEach(() => {
    fixtureCleanup();
    if (observerDescriptor) Object.defineProperty(window, 'IntersectionObserver', observerDescriptor);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
    if (contextDescriptor) Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', contextDescriptor);
  });

  it('ignores events an engine repeats while the map still subscribes, then reports the same events', async () => {
    CallbackMap.replayOnSubscribe = true;
    let seen: string[] = [];
    const { element, peer } = await construct(value => { seen = record(value, 'lr-map-load', 'lr-map-move', 'lr-map-view-change', 'lr-map-pointer-move'); });
    expect(CallbackMap.replayOnSubscribe).to.equal(false);
    expect(seen).to.deep.equal([]);
    expect(issue(element)).to.equal(false);
    peer.ready = true;
    peer.fire('load');
    await element.whenStyleReady();
    await waitUntil(() => seen.includes('lr-map-load'));
    const originalEvent = new MouseEvent('mouseup');
    peer.fire('movestart', { originalEvent });
    peer.fire('boxzoomstart', { originalEvent });
    peer.fire('mousemove', { point: { x: 1, y: 2 }, lngLat: { lng: 3, lat: 4 } });
    peer.center = { lng: 5, lat: 6 };
    peer.fire('moveend', { originalEvent });
    expect(seen).to.include('lr-map-view-change');
    expect([...element.center]).to.deep.equal([5, 6]);
  });

  it('logs an error of a loaded engine, with or without an error object, and keeps the map', async () => {
    const { element, peer } = await mount();
    const logged: unknown[] = [];
    const original = console.error;
    const failure = new Error('tile unavailable');
    console.error = (...args: unknown[]) => { logged.push(args[1]); };
    try {
      peer.fire('error', { error: failure });
      peer.fire('error', { sourceId: 'tiles' });
    } finally { console.error = original; }
    expect(logged[0] === failure).to.equal(true);
    expect(logged[1]).to.include({ sourceId: 'tiles' });
    expect(element.map === (peer as unknown)).to.equal(true);
  });

  it('dispatches nothing for engine and control events in the task that removed the map', async () => {
    const { element, peer } = await mount(value => { value.controls = { attribution: false, geolocate: true }; });
    await element.whenControlsReady();
    const seen = record(element, 'lr-map-move', 'lr-map-view-change', 'lr-map-geolocate', 'lr-map-geolocate-error');
    const control = [...peer.controls][0] as FakeMapControl;
    const originalEvent = new MouseEvent('mouseup');
    control.fire('geolocate', { coords: { latitude: 1, longitude: 2, accuracy: 3 } });
    peer.fire('move', { originalEvent });
    peer.fire('moveend', { originalEvent });
    expect(seen).to.include.members(['lr-map-move', 'lr-map-geolocate']);
    seen.length = 0;
    peer.fire('move', { originalEvent });
    element.remove();
    peer.fire('moveend', { originalEvent });
    control.fire('geolocate', { coords: { latitude: 1, longitude: 2, accuracy: 3 } });
    control.fire('error', { code: 1 });
    expect(element.fitBounds([[0, 0], [1, 1]])).to.equal(false);
    expect(element.flyTo({ center: [1, 1] })).to.equal(false);
    expect(seen).to.deep.equal([]);
    await waitUntil(() => peer.removed);
  });

  it('fits with and without options and keeps the authored ceiling', async () => {
    const { element, peer } = await mount(value => { value.dataLayers = [{ sourceId: 'points', geojson: POINTS }]; });
    const fits: unknown[] = [];
    peer.fitBounds = ((...args: unknown[]) => { fits.push((args[1] as { maxZoom?: number }).maxZoom); }) as typeof peer.fitBounds;
    expect(element.fitToData(null as never)).to.equal(true);
    expect(element.fitToData({ maxZoom: 3 })).to.equal(true);
    expect(fits).to.have.length(2);
    expect(fits[1]).to.equal(3);
    expect(fits[0]).to.be.a('number').and.not.equal(3);
  });

  it('lets a camera assigned during construction win over the camera in the URL', async () => {
    const url = location.href;
    try {
      history.replaceState(null, '', '#late=4/10/20');
      const restored = await mount(value => { value.hash = 'late'; });
      expect(restored.element.zoom).to.equal(4);
      fixtureCleanup();
      history.replaceState(null, '', '#late=4/10/20');
      let target: LyraMap | undefined;
      CallbackMap.onPadding = () => { CallbackMap.onPadding = undefined; target!.zoom = 7; };
      const authored = await mount(value => { target = value; value.hash = 'late'; value.cameraPadding = { top: 1 }; });
      await authored.element.updateComplete;
      expect(authored.element.zoom).to.equal(7);
      expect(authored.peer.zoom).to.equal(7);
      fixtureCleanup();
      history.replaceState(null, '', '#late=4/10/20');
      let retired: CallbackMap | undefined;
      const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
      const removed = document.createElement('lr-map') as LyraMap;
      removed.engine = 'maplibre';
      removed.initialization = 'eager';
      removed.mapStyle = LYRA_MAP_EMPTY_STYLE;
      removed.hash = 'late';
      (removed as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: CallbackMap });
      CallbackMap.onCenter = () => { CallbackMap.onCenter = undefined; retired = removed.map as unknown as CallbackMap; removed.remove(); };
      wrapper.append(removed);
      await waitUntil(() => retired?.removed === true, 'a map removed while its camera is read is released');
      expect(removed.zoom, 'the URL camera is not published').to.equal(2);
    } finally { history.replaceState(null, '', url); }
  });

  it('finishes a style load with the rows assigned while the first rows were still preparing', async () => {
    let release: (() => void) | undefined;
    CallbackMap.prepare = () => new Promise(resolve => { release = resolve; });
    const { element, peer } = await construct(value => { value.dataLayers = [{ sourceId: 'first', geojson: POINTS }]; });
    peer.ready = true;
    peer.fire('load');
    await waitUntil(() => release !== undefined);
    const releaseFirst = release!;
    let ready = false;
    void element.whenStyleReady().then(() => { ready = true; });
    CallbackMap.prepare = undefined;
    element.dataLayers = [{ sourceId: 'second', geojson: POINTS, tone: 'danger' }];
    releaseFirst();
    await waitUntil(() => ready);
    expect(peer.sources.size).to.equal(1);
    const change = { update: [{ id: 'a', addOrUpdateProperties: [{ key: 'pop', value: 5 }] }] };
    expect(element.updateSourceData('first', change)).to.equal(false);
    expect(element.updateSourceData('second', change)).to.equal(true);
  });

  it('rejects controls requested after initialization failed, and settles them on a working map', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const failed = document.createElement('lr-map') as LyraMap;
    failed.engine = 'maplibre';
    failed.initialization = 'eager';
    (failed as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => { throw new Error('no engine'); };
    wrapper.append(failed);
    await waitUntil(() => failed.shadowRoot!.querySelector('[role="alert"], [part~="error"]') !== null);
    failed.controls = { geolocate: true };
    let rejected = false;
    await failed.whenControlsReady().catch(() => { rejected = true; });
    expect(rejected).to.equal(true);
    const { element } = await mount();
    element.controls = { attribution: false, geolocate: true };
    await element.whenControlsReady();
    expect(issue(element)).to.equal(false);
  });

  it('stops a style change when a custom layer removes the map before the style is replaced', async () => {
    const { element, peer } = await mount();
    const attachment = mapCustomLayerAttachment(element)!;
    let remove = false;
    attachment.acquire({ styleReady: () => undefined, mapRemoved: () => undefined, released: () => undefined,
      styleInvalidated: () => { if (remove) element.remove(); } });
    element.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, name: 'Second' };
    await element.updateComplete;
    await element.whenStyleReady();
    expect(peer.styles).to.equal(1);
    remove = true;
    element.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, name: 'Third' };
    await element.updateComplete;
    expect(peer.styles).to.equal(1);
    await waitUntil(() => peer.removed);
  });

  it('publishes no readiness when a custom layer removes the map as its style becomes ready', async () => {
    const { element, peer } = await construct();
    const seen = record(element, 'lr-map-load', 'lr-map-style-load');
    mapCustomLayerAttachment(element)!.acquire({ styleReady: () => { element.remove(); }, styleInvalidated: () => undefined, mapRemoved: () => undefined, released: () => undefined });
    peer.ready = true;
    peer.fire('load');
    await waitUntil(() => peer.removed);
    expect(seen).to.deep.equal([]);
  });

  it('keeps following its canvas target when an engine resize fails', async () => {
    const target = await fixture<HTMLElement>(html`<div style="position:relative;width:400px;height:300px"></div>`);
    const { element, peer } = await mount(value => { target.append(value); value.canvasTarget = target; });
    target.append(element);
    await element.updateComplete;
    await waitUntil(() => peer.resizes > 0);
    const before = peer.resizes;
    peer.onResize = () => { throw new Error('context lost'); };
    target.style.width = '360px';
    await waitUntil(() => peer.resizes > before);
    peer.onResize = undefined;
    const failed = peer.resizes;
    target.style.width = '280px';
    await waitUntil(() => peer.resizes > failed);
    expect(element.map === (peer as unknown)).to.equal(true);
  });

  it('avoids no obstacles from an unreadable list and stops observing while disconnected', async () => {
    const obstacle = await fixture<HTMLElement>(html`<div style="position:fixed;inset-block-start:0;inset-inline-start:0;width:60px;height:40px"></div>`);
    const { wrapper, element } = await mount(value => { value.controlsAvoid = [obstacle]; });
    element.remove();
    await Promise.resolve();
    element.controlsAvoid = [obstacle, obstacle];
    await element.updateComplete;
    wrapper.append(element);
    await waitUntil(() => element.map !== undefined);
    const unreadable = new Proxy([obstacle], { getOwnPropertyDescriptor(list, key) {
      if (key === 'length') throw new Error('length unavailable');
      return Reflect.getOwnPropertyDescriptor(list, key);
    } });
    element.controlsAvoid = unreadable;
    await element.updateComplete;
    element.controlsAvoid = undefined;
    await element.updateComplete;
    expect(element.map !== undefined).to.equal(true);
  });

  it('reads cluster members only from a source that can list them', async () => {
    const { element, peer } = await mount(value => { value.dataLayers = [{ sourceId: 'grouped', geojson: POINTS, cluster: {} }]; });
    expect(await element.getClusterLeaves('grouped', 1)).to.deep.equal([]);
    const source = [...peer.sources.values()][0]!;
    Object.assign(source, { getClusterLeaves: async () => POINTS.features });
    expect((await element.getClusterLeaves('grouped', 1)).map(leaf => leaf.id)).to.deep.equal(['a']);
  });

  it('eases to a clicked cluster only when the hit carries a numeric id and a point', async () => {
    const { element, peer } = await mount(value => { value.dataLayers = [{ sourceId: 'grouped', geojson: POINTS, cluster: { zoomOnClick: true } }]; });
    const [id, source] = [...peer.sources.entries()][0]!;
    Object.assign(source, { getClusterExpansionZoom: async () => 9 });
    const eased: unknown[] = [];
    (peer as unknown as { easeTo: (options: unknown) => void }).easeTo = options => { eased.push(options); };
    const clicked = record(element, 'lr-map-click');
    const hit = (properties: Record<string, unknown>, geometry: unknown): void => {
      peer.hits = [{ type: 'Feature', id: 1, source: id, layer: { id: `${id}-cluster` }, properties, geometry }];
      peer.fire('click', { point: { x: 1, y: 1 }, lngLat: { lng: 1, lat: 1 } });
    };
    hit({ cluster_id: 'one' }, { type: 'Point', coordinates: [1, 2] });
    hit({ cluster_id: 1 }, { type: 'LineString', coordinates: [[1, 2], [3, 4]] });
    await Promise.resolve();
    expect(clicked).to.have.length(2);
    expect(eased).to.deep.equal([]);
    hit({ cluster_id: 1 }, { type: 'Point', coordinates: [1, 2] });
    await waitUntil(() => eased.length === 1);
    expect(eased[0]).to.deep.include({ center: [1, 2], zoom: 9 });
    let answer!: (zoom: number) => void;
    Object.assign(source, { getClusterExpansionZoom: () => new Promise<number>(resolve => { answer = resolve; }) });
    hit({ cluster_id: 1 }, { type: 'Point', coordinates: [1, 2] });
    element.inert = true;
    answer(10);
    await element.updateComplete;
    await Promise.resolve();
    expect(eased, 'a map blocked meanwhile stays where it is').to.have.length(1);
  });

  it('detaches a hit geometry whose type is inherited and drops one that is not GeoJSON', async () => {
    const { element, peer } = await mount(value => { value.dataLayers = [{ sourceId: 'points', geojson: POINTS }]; });
    const id = [...peer.sources.keys()][0]!;
    const geometries: unknown[] = [];
    element.addEventListener('lr-map-contextmenu', event => { geometries.push(event.detail.feature?.geometry); });
    class NativePoint { get type(): string { return 'Point'; } readonly coordinates = [7, 8]; }
    for (const geometry of [new NativePoint(), null, { type: 'Point', coordinates: [1, 2, 3, 4, 5, 6] }, { type: 'Point', coordinates: [1, 2] }]) {
      peer.hits = [{ type: 'Feature', id: 'a', source: id, layer: { id: `${id}-circle` }, properties: {}, geometry }];
      peer.fire('contextmenu', { point: { x: 1, y: 1 }, lngLat: { lng: 1, lat: 1 } });
    }
    expect(geometries).to.deep.equal([{ type: 'Point', coordinates: [7, 8] }, null, null, { type: 'Point', coordinates: [1, 2] }]);
  });

  it('fails closed on malformed overlay rows merged with a group and recovers', async () => {
    const { element, peer } = await mount();
    const group = { sources: [{ id: 'grouped', source: { type: 'geojson', data: POINTS } }], layers: [{ layer: { id: 'grouped', type: 'circle', source: 'grouped' } }] };
    expect(element.setOverlayGroup('app', group as never)).to.equal(true);
    await element.updateComplete;
    await waitUntil(() => peer.layers.has('grouped'));
    class Rows extends Array<unknown> {}
    const foreign: unknown[] = [];
    Object.setPrototypeOf(foreign, null);
    for (const overlays of [{ sources: foreign }, { sources: new Rows() }, { sources: new Array(1025).fill(group.sources[0]) }]) {
      element.overlays = overlays as never;
      await waitUntil(() => issue(element), 'the malformed rows are reported');
      element.overlays = { sources: undefined, layers: undefined } as never;
      await waitUntil(() => !issue(element), 'an absent field recovers');
    }
    element.images = undefined as never;
    await waitUntil(() => issue(element));
    element.images = [];
    await waitUntil(() => !issue(element));
    expect(peer.layers.has('grouped')).to.equal(true);
  });

  it('keeps the interactive state a cancel or leave listener restored while the map was being blocked', async () => {
    const { element, peer } = await mount(value => {
      value.overlays = { sources: [{ id: 'shapes', source: { type: 'geojson', data: POINTS } }], layers: [{ layer: { id: 'shapes', type: 'circle', source: 'shapes' }, interactive: true }] };
    });
    peer.hits = [{ type: 'Feature', id: 'a', source: 'shapes', layer: { id: 'shapes' }, properties: {}, geometry: null }];
    const hover = (): void => { peer.fire('mousemove', { point: { x: 1, y: 1 }, lngLat: { lng: 1, lat: 1 } }); };
    const seen = record(element, 'lr-map-feature-enter', 'lr-map-feature-leave');
    hover();
    expect(seen).to.deep.equal(['lr-map-feature-enter']);
    element.addEventListener('lr-map-feature-leave', () => { element.inert = false; }, { once: true });
    element.inert = true;
    await waitUntil(() => seen.length === 2);
    expect(element.inert).to.equal(false);
    hover();
    expect(seen.at(-1)).to.equal('lr-map-feature-enter');
    element.inert = true;
    await waitUntil(() => seen.length === 4);
    hover();
    expect(seen, 'a blocked map reports no hover').to.have.length(4);
  });

  it('stays usable when a cancel listener re-enables a map that was blocked while drawing', async () => {
    const { element, peer } = await mount(value => { value.drawMode = 'line'; });
    const drawn = record(element, 'lr-map-draw-start', 'lr-map-draw-cancel');
    const draw = (): void => { peer.fire('click', { point: { x: 1, y: 1 }, lngLat: { lng: 1, lat: 1 } }); };
    await waitUntil(() => { draw(); return drawn.includes('lr-map-draw-start'); });
    element.addEventListener('lr-map-draw-cancel', () => { element.inert = false; }, { once: true });
    element.inert = true;
    await waitUntil(() => drawn.includes('lr-map-draw-cancel'));
    expect(element.inert).to.equal(false);
    drawn.length = 0;
    element.drawMode = 'line';
    await element.updateComplete;
    await waitUntil(() => { draw(); return drawn.includes('lr-map-draw-start'); });
    element.inert = true;
    await waitUntil(() => drawn.includes('lr-map-draw-cancel'));
    expect(element.drawMode).to.equal('none');
  });

  it('replays feature state into a new style, and reports an engine that can no longer hold it', async () => {
    const { element, peer } = await mount(value => { value.dataLayers = [{ sourceId: 'points', geojson: POINTS }]; });
    const target = { origin: 'data-layer', source: 'points', id: 'a' } as const;
    await waitUntil(() => element.setFeatureState(target, { selected: true }));
    const restyle = async (name: string): Promise<void> => {
      element.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, name };
      await element.updateComplete;
      await element.whenStyleReady().catch(() => undefined);
    };
    await restyle('With state');
    expect([...peer.nativeStates.values()]).to.deep.equal([{ selected: true }]);
    expect(issue(element)).to.equal(false);
    Object.defineProperty(peer, 'setFeatureState', { configurable: true, value: undefined });
    await restyle('Without state');
    expect(peer.nativeStates.size).to.equal(0);
    let reported = false;
    await element.whenIdle().catch(() => { reported = true; });
    expect(reported).to.equal(true);
  });

  it('hits choropleth regions by default and not when they are declared noninteractive', async () => {
    const regions = { sourceId: 'regions', geojson: POINTS, field: 'pop', stops: [[0, '#ffffff'], [9, '#ff0000']] as [number, string][] };
    const { element, peer } = await mount(value => { value.choropleth = regions; });
    const origins: unknown[] = [];
    element.addEventListener('lr-map-click', event => { origins.push(event.detail.origin); });
    const click = (): void => {
      const layer = ([...peer.layers.values()] as { id: string; type: string; source: string }[]).find(entry => entry.type === 'fill')!;
      peer.hits = [{ type: 'Feature', id: 'a', source: layer.source, layer: { id: layer.id }, properties: { pop: 4 }, geometry: null }];
      peer.fire('click', { point: { x: 1, y: 1 }, lngLat: { lng: 1, lat: 1 } });
    };
    click();
    element.choropleth = { ...regions, interactive: false, priority: 2 };
    await element.updateComplete;
    await idle(element);
    click();
    expect(origins).to.deep.equal(['choropleth', undefined]);
  });

  it('keeps basemap hits but no state identity for a source whose description cannot be read', async () => {
    const seed = (peer: CallbackMap, source: object): void => {
      peer.sourceDescriptors.set('tiles', source);
      peer.layers.set('places', { id: 'places', type: 'circle', source: 'tiles', 'source-layer': 'places' });
      peer.order.push('places');
    };
    const hidden = { type: 'vector' };
    Object.defineProperty(hidden, 'tiles', { enumerable: true, get() { throw new Error('tiles unavailable'); } });
    const results: boolean[] = [];
    for (const source of [{ type: 'vector', tiles: ['https://example.test/{z}/{x}/{y}.pbf'] }, hidden]) {
      const { element, peer } = await construct(value => { value.interactiveBasemapLayers = [{ layerId: 'places' }]; });
      seed(peer, source);
      peer.ready = true;
      peer.fire('load');
      await element.whenStyleReady();
      await idle(element);
      peer.hits = [{ type: 'Feature', id: 1, source: 'tiles', sourceLayer: 'places', layer: { id: 'places' }, properties: {}, geometry: null }];
      const details: { hit?: { target?: unknown } }[] = [];
      element.addEventListener('lr-map-contextmenu', event => { details.push(event.detail); });
      peer.fire('contextmenu', { point: { x: 1, y: 1 }, lngLat: { lng: 1, lat: 1 } });
      expect(details[0]!.hit !== undefined).to.equal(true);
      results.push(details[0]!.hit!.target !== undefined);
      fixtureCleanup();
    }
    expect(results).to.deep.equal([true, false]);
  });

  it('paints every form of categorical line and keeps the flat form flat', async () => {
    const lines: FeatureCollection = { type: 'FeatureCollection', features: [{ type: 'Feature', id: 'l', properties: { kind: 'a' }, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } }] };
    const { element, peer } = await mount();
    for (const [line, categorical] of [
      [{ width: 3 }, false],
      [{ field: 'kind', colors: [['a', '#ff0000']] }, true],
      [{ field: 'kind', dash: [['a', [2, 2]]] }, true],
      [{ field: 'kind', opacity: 0.5 }, false],
    ] as const) {
      element.hiddenCategories = ['a'];
      element.dataLayers = [{ sourceId: `lines-${JSON.stringify(line).length}`, geojson: lines, line: line as never }];
      await element.updateComplete;
      await idle(element);
      const paint = ([...peer.layers.values()] as { type: string; paint: Record<string, unknown> }[]).find(layer => layer.type === 'line')!.paint;
      expect(Array.isArray(paint['line-opacity']), JSON.stringify(line)).to.equal(categorical);
    }
  });

  it('interrupts an owned camera only for a camera that differs from the one shown', async () => {
    const { element } = await mount(value => { value.center = [1, 2]; value.zoom = 4; });
    const reasons: string[] = [];
    const lease = mapCameraSessionAttachment(element)!.acquire({ complete: () => undefined, motion: () => undefined, interrupt: reason => { reasons.push(reason); } });
    const cause = async (change: () => void): Promise<string[]> => {
      reasons.length = 0;
      expect(lease.start({})).to.equal(true);
      change();
      await element.updateComplete;
      return [...reasons];
    };
    expect(await cause(() => { element.center = [5, 6]; })).to.include('external');
    expect(await cause(() => { element.zoom = 7; })).to.include('external');
    expect(await cause(() => { element.center = [5, 6]; })).to.deep.equal([]);
    lease.release();
    expect(lease.current()).to.equal(false);
  });

  it('reports a region source whose every native name is taken and recovers when one is free', async () => {
    const { element, peer } = await mount();
    const getSource = peer.getSource.bind(peer);
    peer.getSource = (() => ({})) as never;
    element.choropleth = { sourceId: 'regions', geojson: POINTS, field: 'pop', stops: [[0, '#ffffff'], [9, '#ff0000']] };
    await waitUntil(() => element.map === undefined || issue(element));
    peer.getSource = getSource as never;
    element.choropleth = undefined;
    const again = await mount(value => { value.choropleth = { sourceId: 'regions', geojson: POINTS, field: 'pop', stops: [[0, '#ffffff'], [9, '#ff0000']] }; });
    expect([...again.peer.sources.keys()]).to.deep.equal(['regions']);
  });

  it('keeps the basemap order and reports it while the engine cannot move layers', async () => {
    const { element, peer } = await construct();
    for (const id of ['land', 'water', 'roads']) peer.addLayer({ id });
    peer.ready = true;
    peer.fire('load');
    await element.whenStyleReady();
    await idle(element);
    peer.moveLayer = undefined as never;
    element.styleOverrides = [{ layerId: 'roads', before: 'land' }];
    await waitUntil(() => issue(element), 'the unapplied order is reported');
    expect(peer.order).to.deep.equal(['land', 'water', 'roads']);
  });

  it('redraws an external canvas with and without a revision', async () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 8;
    const coordinates = [[-1, 1], [1, 1], [1, -1], [-1, -1]] as const;
    const { element, peer } = await mount(value => { value.dataLayers = [{ kind: 'canvas', sourceId: 'plain', canvas, coordinates }]; });
    const plain = peer.sources.size;
    expect(plain).to.be.greaterThan(0);
    element.dataLayers = [{ kind: 'canvas', sourceId: 'plain', canvas, coordinates }, { kind: 'canvas', sourceId: 'revised', canvas, coordinates, redrawRevision: 3 }];
    await waitUntil(() => peer.sources.size === plain * 2);
    expect(issue(element)).to.equal(false);
  });

  it('outlines regions without data in a usable color and ignores an unusable one', async () => {
    const colors: unknown[] = [];
    const { element, peer } = await mount();
    peer.setPaintProperty = ((_id: string, name: string, value: unknown) => { if (name === 'fill-outline-color') colors.push(value); return peer; }) as never;
    const regions = (strokeColor: string) => ({ sourceId: 'regions', geojson: POINTS, field: 'pop', stops: [[0, '#ffffff'], [9, '#ff0000']] as [number, string][], noData: { strokeColor } });
    element.choropleth = regions('#00ff00');
    await element.updateComplete;
    await idle(element);
    const fill = (): Record<string, unknown> => ([...peer.layers.values()] as { type: string; paint: Record<string, unknown> }[]).find(layer => layer.type === 'fill')!.paint;
    expect(JSON.stringify([fill(), colors])).to.include('#00ff00');
    colors.length = 0;
    element.choropleth = regions('var(--no-such-map-color)');
    await element.updateComplete;
    await idle(element);
    expect(JSON.stringify(colors)).not.to.include('no-such-map-color');
    expect(issue(element)).to.equal(false);
  });

  it('removes every marker of a map whose engine refuses one, and names those it exposes', async () => {
    const markers = [{ id: 'a', lngLat: [0, 0] as const, label: 'Depot', unsafeHtml: '<b>Depot</b>' }, { id: 'b', lngLat: [1, 1] as const, label: 'Shop' }];
    const { element, peer } = await mount(value => { value.markers = markers; });
    expect(element.focusMarker('a')).to.be.a('boolean');
    CallbackMarker.refuseRemoval = true;
    element.remove();
    await waitUntil(() => peer.removed);
    expect(CallbackMarker.removed).to.equal(2);
    CallbackMarker.refuseRemoval = false;
    CallbackMarker.elements = false;
    const bare = await mount(value => { value.markers = markers; });
    bare.element.selectedMarkerId = 'a';
    await bare.element.updateComplete;
    expect(bare.element.focusMarker('a')).to.equal(false);
    expect(issue(bare.element)).to.equal(false);
  });

  it('applies a property changed as the pending rows finish preparing before the style is ready', async () => {
    let finish: (() => void) | undefined;
    CallbackMap.prepare = () => new Promise(resolve => { finish = resolve; });
    const { element, peer } = await construct(value => { value.dataLayers = [{ sourceId: 'points', geojson: POINTS }]; });
    peer.ready = true;
    peer.fire('load');
    await waitUntil(() => finish !== undefined);
    const seen = record(element, 'lr-map-style-load');
    CallbackMap.prepare = undefined;
    finish!();
    for (let turn = 0; turn < 12 && seen.length === 0; turn += 1) {
      element.legend = [{ label: `Legend ${turn}`, color: '#000000' }];
      await Promise.resolve();
    }
    await element.whenStyleReady();
    await waitUntil(() => seen.length === 1);
    expect(element.shadowRoot!.querySelector('[part="legend"]')!.textContent).to.include(element.legend[0]!.label);
  });

  it('rejects the idle wait when the engine cannot report its loaded state, and recovers with a new style', async () => {
    const { element, peer } = await mount();
    let idleRejected = false;
    peer.loaded = () => { throw new Error('loaded state unavailable'); };
    element.dataLayers = [{ sourceId: 'points', geojson: POINTS }];
    await element.updateComplete;
    const waiting = element.whenIdle().catch(() => { idleRejected = true; });
    peer.fire('idle');
    await waiting;
    expect(idleRejected).to.equal(true);
    peer.loaded = () => true;
    element.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, name: 'Recovered' };
    await element.updateComplete;
    await element.whenStyleReady();
    await idle(element);
  });

  it('names an integer too large for the engine to tile only while library diagnostics are on', async () => {
    const huge: FeatureCollection = { type: 'FeatureCollection', features: [{ type: 'Feature', id: 'a', properties: { serial: 2 ** 60 }, geometry: { type: 'Point', coordinates: [0, 0] } }] };
    const load = () => mount(value => { value.dataLayers = [{ sourceId: 'serials', geojson: huge }]; });
    expect(await captureConsoleWarnings(load, { diagnostics: false })).to.deep.equal([]);
    const warnings = await captureConsoleWarnings(load);
    expect(warnings.flat().filter(text => String(text).includes('serial'))).to.have.length(1);
  });

  it('closes an open coordinate menu on a click but not on pointer movement', async () => {
    const { element, peer } = await mount(value => { value.coordinateMenu = true; });
    const at = { point: { x: 5, y: 5 }, lngLat: { lng: 1, lat: 1 } };
    const menu = (): boolean => element.shadowRoot!.querySelector('[data-coordinate-menu]') !== null;
    peer.fire('contextmenu', { ...at, originalEvent: new MouseEvent('contextmenu') });
    await element.updateComplete;
    expect(menu()).to.equal(true);
    peer.fire('mousemove', at);
    await element.updateComplete;
    expect(menu()).to.equal(true);
    peer.fire('click', at);
    await element.updateComplete;
    expect(menu()).to.equal(false);
    peer.fire('click', at);
    expect(menu()).to.equal(false);
  });

  it('activates the centre from the keyboard only while no other pointer mode owns the canvas', async () => {
    const { element, peer } = await mount(value => { value.keyboardActivation = true; });
    const clicks = record(element, 'lr-map-click');
    const enter = (): boolean => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      peer.canvas.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(enter()).to.equal(true);
    for (const [apply, undo] of [
      [() => { element.pickMode = true; }, () => { element.pickMode = false; }],
      [() => { element.drawMode = 'line'; }, () => { element.drawMode = 'none'; }],
      [() => { element.inert = true; }, () => { element.inert = false; }],
    ] as const) {
      apply();
      await element.updateComplete;
      enter();
      expect(clicks).to.have.length(1);
      undo();
      await element.updateComplete;
    }
    await waitUntil(() => element.editDrawing({ mode: 'line', phase: 'completed', vertices: [[0, 0], [5, 5]] } as never), 'the drawing runtime admits the shape');
    enter();
    expect(clicks, 'a vertex edit owns the canvas').to.have.length(1);
    element.cancelDrawing();
    await idle(element);
    const centre = peer.getCenter.bind(peer);
    peer.getCenter = () => { throw new Error('centre unavailable'); };
    expect(enter()).to.equal(true);
    peer.getCenter = centre;
    expect(clicks).to.have.length(1);
  });

  it('reads out the centre on keyboard focus only, and nothing while the centre is unavailable', async () => {
    const { element, peer } = await mount();
    element.shadowRoot!.querySelector('[part="container"]')!.append(peer.canvas);
    peer.canvas.tabIndex = 0;
    const read: (readonly number[])[] = [];
    const settled = async (): Promise<void> => { await element.updateComplete; await Promise.resolve(); await Promise.resolve(); };
    await focusByKeyboard(peer.canvas);
    await settled();
    peer.canvas.blur();
    element.hoverReadoutFormatter = detail => { read.push(detail.lngLat); return 'Centre'; };
    await element.updateComplete;
    await focusAfterPointer(peer.canvas);
    await settled();
    expect(read).to.have.length(0);
    peer.canvas.blur();
    const centre = peer.getCenter.bind(peer);
    peer.getCenter = () => { throw new Error('centre unavailable'); };
    await focusByKeyboard(peer.canvas);
    await settled();
    expect(read).to.have.length(0);
    peer.canvas.blur();
    peer.getCenter = centre;
    await focusByKeyboard(peer.canvas);
    await waitUntil(() => read.length > 0);
    expect([...read[0]!]).to.deep.equal([0, 0]);
  });

  it('names a missing anchor registration once and leaves other children alone', async () => {
    const warnings = await captureDevWarnings(async () => {
      const { element } = await mount(value => { value.append(document.createElement('span')); });
      const span = document.createElement('div');
      span.slot = 'anchors';
      const anchor = document.createElement('lr-map-anchor');
      anchor.slot = 'anchors';
      element.append(span, anchor);
      await waitUntil(() => element.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="anchors"]')?.assignedElements().length === 2);
      await new Promise(requestAnimationFrame);
    }, ['lyra-map-anchor-undefined']);
    if (customElements.get('lr-map-anchor')) return;
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.include('lr-map-anchor');
  });

  describe('when an optional runtime cannot be loaded at first', () => {
    const unavailable = async (): Promise<never> => { throw new Error('runtime unavailable'); };
    afterEach(() => {
      setMapFeatureImporter(loadMapAnchorRuntime);
      setMapFeatureImporter(loadMapControlRuntime);
      setMapFeatureImporter(loadMapDataLayerRuntime);
      setMapFeatureImporter(loadMapOwnedFeatureRuntime);
    });

    it('places the anchor when a new coordinate retries the runtime', async () => {
      setMapFeatureImporter(loadMapAnchorRuntime, unavailable);
      await captureDevWarnings(async () => {
        const { element } = await mount(value => {
          const panel = document.createElement('p');
          panel.slot = 'anchor';
          panel.textContent = 'Details';
          value.append(panel);
          value.anchorLngLat = [0, 0];
        });
        const anchor = (): HTMLElement => element.shadowRoot!.querySelector<HTMLElement>('[part="anchor"]')!;
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        expect(getComputedStyle(anchor()).visibility === 'hidden' || anchor().hidden || anchor().hasAttribute('inert')).to.equal(true);
        setMapFeatureImporter(loadMapAnchorRuntime);
        element.anchorLngLat = [0.5, 0.5];
        await waitUntil(() => !anchor().hidden && getComputedStyle(anchor()).visibility === 'visible' && !anchor().hasAttribute('inert'));
      }, ['lyra-map-anchor-runtime']);
    });

    it('reports an unavailable control runtime only for controls the application asked for', async () => {
      setMapFeatureImporter(loadMapControlRuntime, unavailable);
      const silent = await construct(value => { value.controls = undefined; });
      await silent.element.whenControlsReady().catch(() => undefined);
      await silent.element.updateComplete;
      expect(silent.element.shadowRoot!.textContent).not.to.include('could not be loaded');
      const before = issue(silent.element);
      setMapFeatureImporter(loadMapControlRuntime, unavailable);
      const asked = await construct(value => { value.controls = { attribution: false, geolocate: true }; });
      await asked.element.whenControlsReady().catch(() => undefined);
      await asked.element.updateComplete;
      expect([before, issue(asked.element)]).to.deep.equal([false, true]);
    });

    it('keeps reporting rows or regions it cannot project, and nothing for an empty or unreadable list', async () => {
      setMapFeatureImporter(loadMapDataLayerRuntime, unavailable);
      const { element } = await mount();
      element.dataLayers = [{ sourceId: 'points', geojson: POINTS }];
      await waitUntil(() => issue(element));
      const points = [{ sourceId: 'points', geojson: POINTS }];
      const unreadable = new Proxy(points, { getOwnPropertyDescriptor(list, key) {
        if (key === 'length') throw new Error('length unavailable');
        return Reflect.getOwnPropertyDescriptor(list, key);
      } });
      for (const empty of [[], 'points', unreadable]) {
        element.dataLayers = empty as never;
        await waitUntil(() => !issue(element));
        element.dataLayers = [...points];
        await waitUntil(() => issue(element));
      }
      element.dataLayers = [];
      await waitUntil(() => !issue(element));
      element.choropleth = { sourceId: 'regions', geojson: POINTS, field: 'pop', stops: [[0, '#ffffff'], [1, '#000000']] };
      await waitUntil(() => issue(element));
      element.choropleth = undefined;
      await waitUntil(() => !issue(element));
      const revoked = Proxy.revocable([{ sourceId: 'points', geojson: POINTS }], {});
      revoked.revoke();
      element.dataLayers = revoked.proxy;
      await element.updateComplete;
      expect(element.map !== undefined).to.equal(true);
    });

    it('forgets an image provider that is withdrawn before its runtime arrives', async () => {
      let arrive: (() => void) | undefined;
      setMapFeatureImporter(loadMapOwnedFeatureRuntime, () => new Promise(resolve => { arrive = () => resolve(import('./map-owned-features.js')); }));
      const asked: string[] = [];
      const { element, peer } = await construct(value => { value.imageProvider = id => { asked.push(id); return undefined; }; });
      peer.ready = true;
      peer.fire('load');
      await waitUntil(() => arrive !== undefined);
      element.imageProvider = undefined;
      await element.updateComplete;
      arrive!();
      await waitUntil(() => loadMapOwnedFeatureRuntime.loaded !== undefined);
      peer.fire('styleimagemissing', { id: 'pin' });
      await element.updateComplete;
      expect(asked).to.deep.equal([]);
    });

    it('loads resource ownership for the first external rows and reuses it afterwards', async () => {
      setMapFeatureImporter(loadMapOwnedFeatureRuntime);
      const canvas = document.createElement('canvas');
      const row = (sourceId: string) => ({ kind: 'canvas' as const, sourceId, canvas, coordinates: [[-1, 1], [1, 1], [1, -1], [-1, -1]] as const });
      const { element, peer } = await mount(value => { value.dataLayers = [row('first')]; });
      const first = peer.layers.size;
      expect(first).to.be.greaterThan(0);
      element.dataLayers = [row('first'), row('second')];
      await waitUntil(() => peer.layers.size === first * 2);
    });
  });
});
