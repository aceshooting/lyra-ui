import { aTimeout, expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import type { FeatureCollection } from 'geojson';
import { sceneMarker, scenePath } from '../../../../test/map-scene-admission-fixtures.js';
import { ControlMapEngine, FakeMapControl } from '../../../../test/map-control-engine.js';
import '../../lr-map.js';
import '../../lr-map-anchor.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from '../../lr-map.js';
import { MapDrawing } from './map-drawing.js';

// A native engine can call back into the application from any of its methods, and the application may
// remove the map there. These tests remove it at every distinct call the component makes and require
// that the engine is released and receives no content after its release. The rest of the task in which
// the map was removed may still reach the engine: the element could be re-inserted in that task.

const STYLE = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
const POINTS: FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', id: 'a', properties: { name: 'Alpha', pop: 10, kind: 'a' }, geometry: { type: 'Point', coordinates: [0, 0] } },
    { type: 'Feature', id: 'b', properties: { name: 'Beta', pop: 80, kind: 'b' }, geometry: { type: 'Point', coordinates: [1, 1] } },
  ],
};
const AREA: FeatureCollection = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', id: 'r', properties: { pop: 5 },
    geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } }],
};
/** Methods that put content on the engine; none may run once the engine has been released. */
const CONTENT_CALLS = new Set(['addSource', 'addLayer', 'addImage', 'addControl', 'moveLayer', 'setStyle', 'setFeatureState']);
/** Engine members that are not calls a component makes, or that the fixture itself uses. */
const UNTRACKED = new Set(['constructor', 'fire', 'loaded']);

type Observer = (name: string) => void;
let observe: Observer | undefined;

class RetiringMap extends ControlMapEngine {
  constructor(options: Record<string, unknown>) {
    super(options);
    this.seedBasemap();
    const wrapped = new Map<PropertyKey, unknown>();
    return new Proxy(this, {
      get(target, key, receiver) {
        const value: unknown = Reflect.get(target, key, receiver);
        if (typeof value !== 'function' || typeof key !== 'string' || UNTRACKED.has(key)) return value;
        if (!wrapped.has(key)) wrapped.set(key, (...args: unknown[]) => {
          const result: unknown = (value as (...input: unknown[]) => unknown).apply(target, args);
          observe?.(key);
          return result === target ? receiver : result;
        });
        return wrapped.get(key);
      },
    });
  }
  private seedBasemap(): void {
    this.sourceDescriptors.set('tiles', { type: 'vector', tiles: ['https://example.test/{z}/{x}/{y}.pbf'] });
    for (const id of ['places', 'roads', 'water']) {
      this.layers.set(id, { id, type: 'line', source: 'tiles', 'source-layer': id });
      this.order.push(id);
    }
  }
  override setStyle(): this {
    this.synchronousStyle = false;
    super.setStyle();
    this.seedBasemap();
    this.ready = true;
    this.fire('style.load');
    return this;
  }
  override setPaintProperty(): this { return this; }
  setLayoutProperty(): this { return this; }
  getPaintProperty(): undefined { return undefined; }
  getLayoutProperty(): undefined { return undefined; }
  setFilter(): this { return this; }
  setLayerZoomRange(id: string, minzoom: number, maxzoom: number): void {
    Object.assign(this.layers.get(id) as object, { minzoom, maxzoom });
  }
  setPadding(): void {}
  setMinZoom(): void {}
  setMaxZoom(): void {}
  getMaxZoom(): number { return 22; }
  getBounds() { return { getWest: () => -10, getSouth: () => -10, getEast: () => 10, getNorth: () => 10 }; }
  unproject(point: readonly [number, number]) { return { lng: point[0] / 10, lat: -point[1] / 10 }; }
}

class RetiringMarker {
  private readonly element = document.createElement('div');
  setLngLat(): this { observe?.('marker.setLngLat'); return this; }
  setPopup(): this { return this; }
  getPopup(): undefined { return undefined; }
  addTo(): this { observe?.('marker.addTo'); return this; }
  getElement(): HTMLElement { return this.element; }
  remove(): void {}
}

class RetiringPopup {
  setText(): this { return this; }
  setHTML(): this { return this; }
  isOpen(): boolean { return false; }
  on(): this { return this; }
  getElement(): undefined { return undefined; }
}

const icon = (id: string, size = 4) => ({ id, width: size, height: size, pixelRatio: 1, source: { kind: 'svg' as const,
  markup: `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}"/></svg>` } });
function triangle() {
  const state = new MapDrawing('polygon');
  for (const point of [[0, 0], [5, 0], [0, 5]]) state.add(point);
  return state.complete().state;
}

const observerDescriptor = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
const contextDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext');
const originalContext = HTMLCanvasElement.prototype.getContext;

async function create(configure: (element: LyraMap) => void): Promise<LyraMap> {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="width:320px;height:240px"></div>`);
  const element = document.createElement('lr-map') as LyraMap;
  element.style.cssText = 'width:100%;height:100%';
  element.engine = 'maplibre';
  element.initialization = 'eager';
  element.mapStyle = STYLE;
  element.controls = { attribution: false };
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
    Map: RetiringMap, Marker: RetiringMarker, Popup: RetiringPopup, NavigationControl: FakeMapControl, ScaleControl: FakeMapControl,
  });
  for (const type of EVENTS) element.addEventListener(type, () => { observe?.(type); });
  configure(element);
  wrapper.append(element);
  return element;
}

async function settle(element: LyraMap): Promise<void> {
  if (!element.isConnected) return;
  await Promise.race([element.whenIdle().catch(() => undefined), waitUntil(() => !element.isConnected, undefined, { timeout: 1500 }).catch(() => undefined)]);
}

async function mountLoaded(configure: (element: LyraMap) => void = () => undefined): Promise<LyraMap> {
  const element = await create(configure);
  await waitUntil(() => element.map !== undefined || !element.isConnected);
  const peer = element.map as unknown as RetiringMap | undefined;
  await element.updateComplete;
  if (peer && element.isConnected) { peer.ready = true; peer.fire('load'); }
  await settle(element);
  return element;
}

/** Application callbacks: the component's own events are places where a map can be removed too. */
const EVENTS = ['lr-map-load', 'lr-map-move', 'lr-map-view-change', 'lr-map-style-load', 'lr-map-idle', 'lr-map-click', 'lr-map-contextmenu',
  'lr-map-feature-enter', 'lr-map-feature-leave', 'lr-map-pointer-move', 'lr-map-pointer-leave', 'lr-map-draw-start', 'lr-map-draw-change',
  'lr-map-draw-cancel', 'lr-map-playback-progress', 'lr-map-pick', 'lr-map-projection-change', 'lr-map-terrain-change'];

type Run = () => Promise<unknown>;

/** The distinct places the component calls the engine or the application from while `run` executes. */
async function callSites(run: Run): Promise<string[]> {
  const sites = new Set<string>();
  observe = name => { sites.add(site(name)); };
  // A change may load a module first, so its calls can come after the map reported itself idle.
  try { await run(); await waitUntil(() => sites.size > 2); } finally { observe = undefined; }
  return [...sites];
}

function site(name: string): string {
  const frames = (new Error().stack ?? '').split('\n').filter(line => line.includes('map') && !line.includes('map-retirement-sweep')).slice(0, 2);
  return `${name} ${frames.map(line => line.replace(/^.*\/([^/]+)$/, '$1')).join(' < ')}`;
}

interface Retirement { readonly at: string; readonly contentAfter: string[]; readonly released: boolean }

/** Replays `run` and removes the map the first time the component reaches the call site `at`. */
async function removeAt(at: string, target: () => LyraMap, run: Run): Promise<Retirement> {
  const contentAfter: string[] = [];
  let removed = false, peer: RetiringMap | undefined;
  const remove = (): void => {
    removed = true;
    const element = target();
    peer = element.map as unknown as RetiringMap | undefined;
    element.remove();
  };
  observe = name => {
    if (removed) { if (peer?.removed && CONTENT_CALLS.has(name)) contentAfter.push(name); }
    else if (at.startsWith(`${name} `) && site(name) === at) remove();
  };
  try {
    await run();
    await waitUntil(() => removed).catch(() => undefined);
    await aTimeout(0);
  } finally { observe = undefined; }
  return { at, contentAfter, released: !removed || target().map === undefined && (peer === undefined || peer.removed) };
}

describe('lr-map removal during native engine calls', () => {
  beforeEach(() => {
    RetiringMap.initialReady = false;
    RetiringMap.prepare = undefined;
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true, writable: true,
      value(this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
        return id === 'webgl2' ? {} : originalContext.call(this, id as never, ...(rest as []));
      },
    });
  });

  afterEach(() => {
    observe = undefined;
    fixtureCleanup();
    if (observerDescriptor) Object.defineProperty(window, 'IntersectionObserver', observerDescriptor);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
    if (contextDescriptor) Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', contextDescriptor);
  });

  const radar = document.createElement('canvas');
  const loaded = (element: LyraMap): void => {
    element.minZoom = 1;
    element.maxBounds = [[-50, -50], [50, 50]];
    element.controls = { attribution: false, navigation: true, scale: true };
    element.choropleth = { sourceId: 'regions', geojson: AREA, field: 'pop', stops: [[0, '#ffffff'], [9, '#ff0000']], noData: { strokeColor: '#00ff00', strokeWidth: 2 } };
    element.dataLayers = [
      { sourceId: 'points', geojson: POINTS, label: { field: 'name', minZoom: 3 }, minZoom: 2, before: 'shapes' },
      { sourceId: 'clusters', geojson: POINTS, cluster: { colorSteps: [[0, '#ffffff'], [10, '#000000']] } },
      { sourceId: 'heat', geojson: POINTS, kind: 'heatmap' },
      { kind: 'vector', sourceId: 'lines', sourceLayer: 'lines', render: 'line', source: { tiles: ['https://example.test/l/{z}/{x}/{y}.pbf'] } },
      { kind: 'canvas', sourceId: 'radar', canvas: radar, coordinates: [[-1, 1], [1, 1], [1, -1], [-1, -1]] },
    ];
    element.overlays = {
      sources: [{ id: 'shapes', source: { type: 'geojson', data: AREA } }],
      layers: [{ layer: { id: 'shapes', type: 'line', source: 'shapes' } }],
    };
    element.styleOverrides = [{ layerId: 'water', before: 'places' }];
    element.interactiveBasemapLayers = [{ layerId: 'roads' }];
    element.markers = [{ id: 'm', lngLat: [0, 0], label: 'Depot' }];
  };
  const following = (element: LyraMap): void => {
    loaded(element);
    element.playbackTrack = [{ time: 1_000, longitude: 0, latitude: 0 }, { time: 2_000, longitude: 1, latitude: 1 }];
    element.playbackFollow = true;
  };
  const pointer = { point: { x: 20, y: 20 }, lngLat: { lng: 1, lat: 2 } };
  const feature = (element: LyraMap, layer: string): unknown => ({ type: 'Feature', id: 'a', layer: { id: layer }, source: 'shapes',
    properties: { pop: 1 }, geometry: { type: 'Point', coordinates: [1, 2] }, element: element.localName });
  const native = (element: LyraMap): RetiringMap => element.map as unknown as RetiringMap;
  /** Each scenario starts from a map configured by `before` and then does what an application or user would. */
  const scenarios: Record<string, { before?: (element: LyraMap) => void; change: (element: LyraMap) => void }> = {
    'restyles a label, its filter and its zoom range': {
      before: loaded,
      change: element => {
        element.dataLayers = [{ sourceId: 'points', geojson: POINTS, label: { field: 'pop', minZoom: 5, color: '#ff0000' }, minZoom: 1, maxZoom: 9 }];
      },
    },
    'reorders native layers': {
      before: loaded,
      change: element => { element.styleOverrides = [{ layerId: 'roads', before: 'places' }, { layerId: 'water', before: 'roads' }]; },
    },
    'replaces the style while following a track': { before: following, change: element => { element.mapStyle = { ...STYLE, name: 'Next' }; } },
    'reports pointer interaction': {
      before: element => { loaded(element); element.coordinateMenu = true; element.hoverReadoutFormatter = () => 'Here'; },
      change: element => {
        const peer = native(element);
        peer.hits = [feature(element, 'shapes')];
        for (const type of ['mousemove', 'contextmenu', 'click']) peer.fire(type, pointer);
        peer.hits = [];
        peer.fire('mousemove', pointer);
        peer.fire('mouseout');
      },
    },
    'draws, undoes and completes a line': {
      before: element => { loaded(element); element.drawMode = 'line'; element.drawingSticky = true; },
      change: element => {
        const peer = native(element);
        for (const lng of [1, 2, 3]) peer.fire('click', { point: { x: 1, y: 2 }, lngLat: { lng, lat: 1 } });
        peer.fire('mousemove', { point: { x: 5, y: 5 }, lngLat: { lng: 4, lat: 2 } });
        element.undoDrawing();
        element.completeDrawing();
        element.cancelDrawing();
      },
    },
    'edits a completed shape and swaps the style': {
      before: element => {
        loaded(element);
        element.addEventListener('lr-map-load', () => { element.editDrawing(triangle()); }, { once: true });
      },
      change: element => {
        element.editDrawing(triangle());
        native(element).jumpTo({ center: [2, 2], zoom: 4 });
        element.mapStyle = { ...STYLE, name: 'Next' };
        element.cancelDrawing();
      },
    },
    'moves the camera with open anchors and markers': {
      before: element => {
        loaded(element);
        const anchor = document.createElement('lr-map-anchor') as HTMLElement & { lngLat: unknown; open: boolean };
        anchor.lngLat = [1, 1]; anchor.open = true; anchor.innerHTML = '<button>Open</button>';
        element.append(anchor);
      },
      change: element => {
        element.jumpTo({ center: [3, 3], zoom: 5 });
        element.flyTo({ center: [4, 4], zoom: 6 });
        element.fitToData();
        native(element).jumpTo({ center: [5, 5], zoom: 3 }, { originalEvent: new Event('wheel') });
        element.markers = [{ id: 'm', lngLat: [1, 0], label: 'Moved' }, { id: 'n', lngLat: [2, 0], label: 'New', unsafeHtml: '<b>Details</b>' }];
        element.selectedMarkerId = 'n';
      },
    },
    'replaces a scene of lines and markers': {
      before: element => { loaded(element); element.scene = { objects: [scenePath('route'), sceneMarker('stop')] }; },
      change: element => { element.scene = { objects: [{ ...scenePath('route'), color: 'rgb(1, 2, 3)' }, sceneMarker('stop', 4), sceneMarker('next', 5)] }; },
    },
    'replaces images, an image provider and the style that asks for them': {
      before: element => {
        loaded(element);
        element.images = [icon('pin')];
        element.imageProvider = id => icon(id);
        element.overlays = { sources: [{ id: 'shapes', source: { type: 'geojson', data: POINTS } }],
          layers: [{ layer: { id: 'shapes', type: 'symbol', source: 'shapes', layout: { 'icon-image': 'pin' } } }] };
      },
      change: element => {
        native(element).fire('styleimagemissing', { id: 'lazy' });
        element.images = [icon('pin', 8), icon('second')];
        element.overlays = { sources: [{ id: 'other', source: { type: 'geojson', data: AREA } }],
          layers: [{ layer: { id: 'other', type: 'line', source: 'other' } }] };
      },
    },
    'changes projection, terrain, basemap states and interactive layers': {
      before: element => { loaded(element); element.coordinateMenu = true; },
      change: element => {
        element.projection = 'globe';
        element.setFeatureState({ origin: 'overlay', source: 'shapes', id: 'r' }, { hover: true });
        element.interactiveBasemapLayers = [{ layerId: 'places' }];
        element.choropleth = { sourceId: 'regions', geojson: AREA, field: 'pop', stops: [[0, '#000000'], [9, '#ffffff']] };
        element.controls = { attribution: true, navigation: true, layers: { toggles: [{ id: 'shapes', label: 'Shapes', layerIds: ['shapes'] }] } } as never;
      },
    },
  };
  const sweep = async (remount: boolean, target: () => LyraMap, start: () => Promise<unknown>, run: Run): Promise<void> => {
    if (!remount) await start();
    const sites = await callSites(run);
    fixtureCleanup();
    const failures: Retirement[] = [];
    for (const at of sites) {
      if (!remount) await start();
      const result = await removeAt(at, target, run);
      if (!result.released || result.contentAfter.length) failures.push(result);
      fixtureCleanup();
    }
    expect(failures).to.deep.equal([]);
  };

  it('releases the engine when removed anywhere while constructing with a full configuration', async function () {
    this.timeout(90_000);
    let element!: LyraMap;
    const run = async () => { await mountLoaded(value => { element = value; loaded(value); }); };
    await sweep(true, () => element, run, run);
  });

  for (const [name, { before, change }] of Object.entries(scenarios)) {
    it(`releases the engine when removed anywhere while the map ${name}`, async function () {
      this.timeout(90_000);
      let element!: LyraMap;
      const start = async () => { element = await mountLoaded(before); };
      const run = async () => { change(element); await element.updateComplete; await settle(element); };
      await sweep(false, () => element, start, run);
    });
  }
});
