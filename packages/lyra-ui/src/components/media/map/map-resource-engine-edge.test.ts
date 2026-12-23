import { expect, fixture, fixtureCleanup, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { FeatureCollection } from 'geojson';
import { ControlMapEngine, FakeAttributionControl, FakeGeolocateControl } from '../../../../test/map-control-engine.js';
import { setMapFeatureImporter } from '../../../../test/map-feature-loader-fixtures.js';
import {
  loadMapDataLayerRuntime,
  loadMapImageRuntime,
  loadMapOwnedFeatureRuntime,
  type MapFeatureLoader,
} from './map-feature-loader.js';
import * as dataLayerRuntime from './map-data-layer-runtime.js';
import * as imageRuntime from './map-images.js';
import * as ownedRuntime from './map-owned-features.js';
import '../../lr-map.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap, type LyraMapInteractionDetail } from './map.class.js';

const GLYPH_STYLE = {
  ...LYRA_MAP_EMPTY_STYLE,
  glyphs: 'https://example.test/glyphs/{fontstack}/{range}.pbf',
} as const;

const SAMPLE_POINTS: FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', id: 'p1', properties: { name: 'Alpha', pop: 10 }, geometry: { type: 'Point', coordinates: [1, 2] } },
    { type: 'Feature', id: 'p2', properties: { name: 'Beta', pop: 40 }, geometry: { type: 'Point', coordinates: [3, 4] } },
  ],
};

class ResourceEdgeMap extends ControlMapEngine {
  beforeRemoveLayer?: (id: string) => void;
  beforeGetLayer?: (id: string) => void;
  overrideGetStyle?: () => unknown;

  constructor(options: Record<string, unknown>) {
    super(options);
    this.sourceDescriptors.set('base-vec', { type: 'vector', tiles: ['https://example.test/tiles/{z}/{x}/{y}.pbf'] });
    this.layers.set('base-places', { id: 'base-places', type: 'circle', source: 'base-vec', 'source-layer': 'places' });
    this.layers.set('base-a', { id: 'base-a', type: 'line', source: 'base-vec', 'source-layer': 'a' });
    this.layers.set('base-b', { id: 'base-b', type: 'line', source: 'base-vec', 'source-layer': 'b' });
    this.order.push('base-places', 'base-a', 'base-b');
  }

  override getStyle() {
    if (this.overrideGetStyle) return this.overrideGetStyle() as ReturnType<ControlMapEngine['getStyle']>;
    return super.getStyle();
  }

  override getLayer(id: string): unknown {
    this.beforeGetLayer?.(id);
    return super.getLayer(id);
  }

  override removeLayer(id: string): this {
    this.beforeRemoveLayer?.(id);
    return super.removeLayer(id);
  }

  setLayerZoomRange(): void {}
  setLayoutProperty(): this { return this; }
  getPaintProperty(): unknown { return undefined; }
  getLayoutProperty(): unknown { return undefined; }
  setPadding(): void {}
  unproject(point: readonly [number, number]) { return { lng: point[0] / 10, lat: -point[1] / 10 }; }
}

const loaders: readonly MapFeatureLoader<unknown>[] = [
  loadMapDataLayerRuntime,
  loadMapImageRuntime,
  loadMapOwnedFeatureRuntime,
];

const observerDescriptor = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
const contextDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext');
const originalContext = HTMLCanvasElement.prototype.getContext;

function hold<T>(loader: MapFeatureLoader<T>, runtime: T) {
  let release!: () => void;
  let fail!: (error: Error) => void;
  let imports = 0;
  const settled = new Promise<void>((resolve, reject) => { release = resolve; fail = reject; });
  void settled.catch(() => undefined);
  setMapFeatureImporter(loader, async () => { imports += 1; await settled; return runtime; });
  return {
    release: () => release(),
    fail: () => fail(new Error('runtime unavailable')),
    get imports() { return imports; },
  };
}

async function mountMap(configure: (el: LyraMap) => void = () => undefined, style: unknown = GLYPH_STYLE) {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  wrapper.style.inlineSize = '360px';
  wrapper.style.blockSize = '260px';
  const element = document.createElement('lr-map') as LyraMap;
  element.style.inlineSize = '360px';
  element.style.blockSize = '260px';
  element.engine = 'maplibre';
  element.initialization = 'eager';
  element.mapStyle = style as typeof LYRA_MAP_EMPTY_STYLE;
  element.controls = { attribution: false };
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
    Map: ResourceEdgeMap,
    AttributionControl: FakeAttributionControl,
    GeolocateControl: FakeGeolocateControl,
  });
  configure(element);
  wrapper.append(element);
  await waitUntil(() => element.map !== undefined);
  const peer = element.map as unknown as ResourceEdgeMap;
  await element.updateComplete;
  peer.ready = true;
  peer.fire('load');
  await element.whenStyleReady();
  await element.updateComplete;
  return { wrapper, element, peer };
}

async function settleIdle(element: LyraMap, peer: ResourceEdgeMap): Promise<void> {
  await element.updateComplete;
  peer.idle = true;
  peer.fire('idle');
  await element.whenIdle();
  await element.updateComplete;
}

describe('lr-map resource engine edge behavior', () => {
  beforeEach(() => {
    ResourceEdgeMap.initialReady = false;
    ResourceEdgeMap.prepare = undefined;
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      writable: true,
      value(this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
        return id === 'webgl2' ? {} : originalContext.call(this, id as never, ...(rest as []));
      },
    });
  });

  afterEach(() => {
    fixtureCleanup();
    for (const loader of loaders) setMapFeatureImporter(loader);
    if (observerDescriptor) Object.defineProperty(window, 'IntersectionObserver', observerDescriptor);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
    if (contextDescriptor) Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', contextDescriptor);
  });

  it('detaches hostile geometry length proxies as null and tolerates invalid interactiveBasemapLayers alongside dataLayers', async () => {
    const { element, peer } = await mountMap(el => {
      el.dataLayers = [{ sourceId: 'pts', geojson: SAMPLE_POINTS }];
      el.interactiveBasemapLayers = [{ layerId: 'base-places' }];
    });
    await settleIdle(element, peer);

    const brokenLengthCoords = new Proxy([[1, 2]], {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') throw new Error('length descriptor blocked');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const enters: LyraMapInteractionDetail[] = [];
    element.addEventListener('lr-map-feature-enter', event => { enters.push((event as CustomEvent<LyraMapInteractionDetail>).detail); });
    peer.hits = [{
      type: 'Feature',
      id: 9,
      source: 'base-vec',
      layer: { id: 'base-places' },
      properties: { name: 'Bad' },
      geometry: { type: 'MultiPoint', coordinates: brokenLengthCoords },
    }];
    peer.fire('mousemove', { point: { x: 10, y: 10 }, lngLat: { lng: 1, lat: 2 } });
    expect(enters.length).to.equal(1);
    expect(enters[0]!.feature).to.deep.equal({ type: 'Feature', id: 9, properties: { name: 'Bad' }, geometry: null });

    element.interactiveBasemapLayers = [{}] as unknown as LyraMap['interactiveBasemapLayers'];
    await settleIdle(element, peer);
    expect(element.map === (peer as unknown)).to.equal(true);
    expect(peer.sources.size).to.be.greaterThan(0);
  });

  it('handles feature-state routing overflow, preserves featureStateIssue on route rejection, and handles mid-inspection disconnects', async () => {
    // 1. Serialized external vector source identity exceeding 1 MiB stops overlay route admission cleanly.
    const mediumTile = `https://example.test/${'a'.repeat(950)}/{z}/{x}/{y}.pbf`;
    const expandedAttribution = '\u0007'.repeat(4000);
    const bigExternalLayers = Array.from({ length: 32 }, (_, index) => ({
      kind: 'vector' as const,
      sourceId: `vec-${index}`,
      sourceLayer: 'roads',
      render: 'line' as const,
      source: {
        tiles: Array.from({ length: 16 }, () => mediumTile),
        attribution: expandedAttribution,
      },
    }));
    const { element, peer } = await mountMap(el => {
      el.dataLayers = bigExternalLayers;
      el.overlays = {
        sources: [{ id: 'ov-geo', source: { type: 'geojson', data: SAMPLE_POINTS } }],
        layers: [{ layer: { id: 'ov-circle', type: 'circle', source: 'ov-geo' } }],
      };
    });
    await settleIdle(element, peer);
    expect(peer.layers.has('ov-circle')).to.equal(true);

    // 2. Overlong sourceId (> 128 chars) fails route admission silently before feature state is requested,
    //    and retains localized featureStateIssue once feature state has been requested.
    const longId = 's'.repeat(130);
    element.dataLayers = [{ sourceId: longId, geojson: SAMPLE_POINTS }];
    element.overlays = { sources: [], layers: [] };
    await settleIdle(element, peer);
    expect(element.shadowRoot!.querySelector('[part="configuration-error"]') === null).to.equal(true);

    element.dataLayers = [{ sourceId: 'short-id', geojson: SAMPLE_POINTS }];
    await settleIdle(element, peer);
    await waitUntil(() => element.setFeatureState({ origin: 'data-layer', source: 'short-id', id: 'p1' }, { active: true }));
    await settleIdle(element, peer);

    element.strings = { mapFeatureStateUnavailable: 'State routing rejected' };
    element.dataLayers = [
      { sourceId: 'short-id', geojson: SAMPLE_POINTS },
      { sourceId: longId, geojson: SAMPLE_POINTS },
    ];
    await element.updateComplete;
    await waitUntil(() => (element.shadowRoot!.textContent ?? '').includes('State routing rejected'));
    expect(element.map === (peer as unknown)).to.equal(true);

    // Removing the offending layer recovers feature-state routing cleanly.
    element.dataLayers = [{ sourceId: 'short-id', geojson: SAMPLE_POINTS }];
    await element.updateComplete;
    await waitUntil(() => !(element.shadowRoot!.textContent ?? '').includes('State routing rejected'));

    // 3. Basemap source Proxy disconnecting the map both when throwing and when returning a valid source.
    for (const shouldThrow of [true, false]) {
      const mounted = await mountMap(el => {
        el.interactiveBasemapLayers = [{ layerId: 'base-places' }];
      });
      await settleIdle(mounted.element, mounted.peer);
      let tripped = false;
      const hostileSource = new Proxy({ type: 'vector', tiles: ['https://example.test/t/{z}/{x}/{y}.pbf'] }, {
        getOwnPropertyDescriptor(target, key) {
          if (!tripped) {
            tripped = true;
            mounted.element.remove();
            if (shouldThrow) throw new Error('basemap source boom');
          }
          return Reflect.getOwnPropertyDescriptor(target, key);
        },
      });
      mounted.peer.overrideGetStyle = () => ({
        sources: { 'base-vec': hostileSource },
        layers: mounted.peer.order.map(id => mounted.peer.layers.get(id)),
      });
      mounted.element.dataLayers = [{ sourceId: 'trigger', geojson: SAMPLE_POINTS }];
      await mounted.element.updateComplete;
      await Promise.resolve();
      expect(tripped).to.equal(true);
      expect(mounted.element.isConnected).to.equal(false);
    }

    // 4. prepareStateRetirement sees pointer.generation advance when getLayer triggers a data update.
    const genMounted = await mountMap(el => {
      el.interactiveBasemapLayers = [{ layerId: 'base-places' }];
    });
    await settleIdle(genMounted.element, genMounted.peer);
    let bumped = false;
    genMounted.peer.beforeGetLayer = (id) => {
      if (!bumped && id === 'base-places') {
        bumped = true;
        genMounted.element.dataLayers = [{ sourceId: 'newer', geojson: SAMPLE_POINTS }];
      }
    };
    genMounted.element.dataLayers = [{ sourceId: 'initial', geojson: SAMPLE_POINTS }];
    await settleIdle(genMounted.element, genMounted.peer);
    expect(bumped).to.equal(true);
  });

  it('aborts reconciliation on feature-leave disconnect, overlay ID conflict, active drawing basemap reorder, and preflight disconnect', async () => {
    const leaveMounted = await mountMap(el => {
      el.interactiveBasemapLayers = [{ layerId: 'base-places' }];
      el.dataLayers = [{ sourceId: 'pts', geojson: SAMPLE_POINTS }];
    });
    await settleIdle(leaveMounted.element, leaveMounted.peer);
    leaveMounted.peer.hits = [{ type: 'Feature', id: 1, source: 'base-vec', layer: { id: 'base-places' }, properties: { name: 'A' } }];
    leaveMounted.peer.fire('mousemove', { point: { x: 10, y: 10 }, lngLat: { lng: 1, lat: 2 } });
    let left = false;
    leaveMounted.element.addEventListener('lr-map-feature-leave', () => {
      left = true;
      leaveMounted.element.remove();
    });
    leaveMounted.element.dataLayers = [{ sourceId: 'pts-2', geojson: SAMPLE_POINTS }];
    await leaveMounted.element.updateComplete;
    expect(left).to.equal(true);
    expect(leaveMounted.element.isConnected).to.equal(false);

    for (const conflictId of ['lr-data-layer-0', 'lr-data-layer-0-circle']) {
      const conflictMounted = await mountMap(el => {
        el.strings = { mapInitializationFailed: 'Resource conflict' };
      });
      await settleIdle(conflictMounted.element, conflictMounted.peer);
      conflictMounted.element.dataLayers = [{ sourceId: 'pts', geojson: SAMPLE_POINTS }];
      conflictMounted.element.overlays = {
        sources: [{ id: 'ov-src', source: { type: 'geojson', data: SAMPLE_POINTS } }],
        layers: [{ layer: { id: conflictId, type: 'circle', source: 'ov-src' } }],
      };
      await conflictMounted.element.updateComplete;
      await waitUntil(() => (conflictMounted.element.shadowRoot!.textContent ?? '').includes('Resource conflict'));
      expect(conflictMounted.peer.layers.has(conflictId)).to.equal(false);
    }

    const drawMounted = await mountMap(el => {
      el.drawMode = 'line';
    });
    await settleIdle(drawMounted.element, drawMounted.peer);
    drawMounted.peer.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng: 0, lat: 0 } });
    drawMounted.peer.fire('click', { point: { x: 40, y: 40 }, lngLat: { lng: 2, lat: 2 } });
    await settleIdle(drawMounted.element, drawMounted.peer);
    drawMounted.element.styleOverrides = [{ layerId: 'base-b', before: 'base-a' }];
    await settleIdle(drawMounted.element, drawMounted.peer);
    expect(drawMounted.peer.order.indexOf('base-b')).to.be.lessThan(drawMounted.peer.order.indexOf('base-a'));

    const mutableOverlaySource = { type: 'geojson', data: SAMPLE_POINTS };
    const mutableOverlays = {
      sources: [{ id: 'ov-keep', source: mutableOverlaySource }],
      layers: [{ layer: { id: 'ov-keep-circle', type: 'circle', source: 'ov-keep' } }],
    };
    const preflightMounted = await mountMap(el => {
      el.overlays = mutableOverlays;
    });
    await settleIdle(preflightMounted.element, preflightMounted.peer);
    let disconnectedInPreflight = false;
    preflightMounted.peer.beforeGetSource = () => {
      if (!disconnectedInPreflight) {
        disconnectedInPreflight = true;
        preflightMounted.element.remove();
      }
    };
    mutableOverlaySource.data = { ...SAMPLE_POINTS, features: [SAMPLE_POINTS.features[0]!] };
    preflightMounted.element.requestUpdate();
    await preflightMounted.element.updateComplete;
    expect(disconnectedInPreflight).to.equal(true);
    expect(preflightMounted.element.isConnected).to.equal(false);
  });

  it('refreshes feature state on external vector source updates, cancels in-flight external/owned chains, and handles synchronous apply errors and pending runtimes', async () => {
    const { element, peer } = await mountMap(el => {
      el.dataLayers = [{
        kind: 'vector',
        sourceId: 'roads',
        sourceLayer: 'streets',
        render: 'line',
        source: { tiles: ['https://example.test/v1/{z}/{x}/{y}.pbf'] },
      }];
    });
    await settleIdle(element, peer);
    const target = { origin: 'data-layer' as const, source: 'roads', sourceLayer: 'streets', id: 7 };
    await waitUntil(() => element.setFeatureState(target, { selected: true }));
    await settleIdle(element, peer);
    expect(element.getFeatureState(target)).to.deep.equal({ selected: true });
    element.dataLayers = [{
      kind: 'vector',
      sourceId: 'roads',
      sourceLayer: 'streets',
      render: 'line',
      source: { tiles: ['https://example.test/v2/{z}/{x}/{y}.pbf'] },
    }];
    await settleIdle(element, peer);
    const updatedTileSource = [...peer.sourceDescriptors.values()].find(
      descriptor => (descriptor as { tiles?: readonly string[] } | undefined)?.tiles?.[0] === 'https://example.test/v2/{z}/{x}/{y}.pbf',
    );
    expect(updatedTileSource !== undefined).to.equal(true);
    expect(element.getFeatureState(target)).to.equal(undefined);

    const imageGate = hold(loadMapImageRuntime, imageRuntime);
    element.images = [{
      id: 'pin-icon',
      width: 4,
      height: 4,
      pixelRatio: 1,
      source: { kind: 'svg', markup: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4" fill="red"/></svg>' },
    }];
    element.dataLayers = [{
      kind: 'vector',
      sourceId: 'pins',
      sourceLayer: 'pois',
      render: 'symbol',
      layout: { 'icon-image': 'pin-icon' },
      source: { tiles: ['https://example.test/pois/{z}/{x}/{y}.pbf'] },
    }];
    await element.updateComplete;
    await waitUntil(() => imageGate.imports === 1);
    element.dataLayers = [{ sourceId: 'plain', geojson: SAMPLE_POINTS }];
    await element.updateComplete;
    imageGate.release();
    await settleIdle(element, peer);
    expect(peer.images.has('pin-icon')).to.equal(true);
    setMapFeatureImporter(loadMapImageRuntime);

    const cancelExt = await mountMap();
    await settleIdle(cancelExt.element, cancelExt.peer);
    cancelExt.element.dataLayers = [{
      kind: 'vector',
      sourceId: 'ext-cancel',
      sourceLayer: 'roads',
      render: 'line',
      source: { tiles: ['https://example.test/ext/{z}/{x}/{y}.pbf'] },
    }];
    cancelExt.element.overlays = {
      sources: [{ id: 'ov-after', source: { type: 'geojson', data: SAMPLE_POINTS } }],
      layers: [{ layer: { id: 'ov-after-circle', type: 'circle', source: 'ov-after' } }],
    };
    await cancelExt.element.updateComplete;
    cancelExt.element.remove();
    await Promise.resolve();
    await nextFrame();
    expect(cancelExt.peer.removed).to.equal(true);

    const throwApply = await mountMap(el => {
      el.choropleth = { sourceId: 'ch-old', geojson: SAMPLE_POINTS, field: 'pop', stops: [[0, '#000000'], [100, '#ffffff']] };
      el.strings = { mapInitializationFailed: 'External apply failed' };
    });
    await settleIdle(throwApply.element, throwApply.peer);
    throwApply.peer.beforeRemoveLayer = () => { throw new Error('removeLayer failed'); };
    throwApply.element.choropleth = undefined;
    throwApply.element.dataLayers = [{
      kind: 'vector',
      sourceId: 'ext-fail',
      sourceLayer: 'roads',
      render: 'line',
      source: { tiles: ['https://example.test/ext/{z}/{x}/{y}.pbf'] },
    }];
    await throwApply.element.updateComplete;
    await waitUntil(() => (throwApply.element.shadowRoot!.textContent ?? '').includes('External apply failed'));
    expect(throwApply.element.map).to.equal(undefined);

    const chDisc = await mountMap(el => {
      el.choropleth = { sourceId: 'ch-disc', geojson: SAMPLE_POINTS, field: 'pop', stops: [[0, '#000000'], [100, '#ffffff']] };
      el.overlays = {
        sources: [{ id: 'ov-disc', source: { type: 'geojson', data: SAMPLE_POINTS } }],
        layers: [{ layer: { id: 'ov-disc-circle', type: 'circle', source: 'ov-disc' } }],
      };
    });
    await settleIdle(chDisc.element, chDisc.peer);
    chDisc.peer.beforeRemoveLayer = () => { chDisc.element.remove(); };
    chDisc.element.choropleth = undefined;
    await chDisc.element.updateComplete;
    expect(chDisc.element.isConnected).to.equal(false);

    const ownedGate = hold(loadMapOwnedFeatureRuntime, ownedRuntime);
    const dataGate = hold(loadMapDataLayerRuntime, dataLayerRuntime);
    const race = await mountMap();
    await settleIdle(race.element, race.peer);
    race.element.overlays = {
      sources: [{ id: 'ov-race', source: { type: 'geojson', data: SAMPLE_POINTS } }],
      layers: [{ layer: { id: 'ov-race-circle', type: 'circle', source: 'ov-race' } }],
    };
    await race.element.updateComplete;
    await waitUntil(() => ownedGate.imports === 1);
    race.element.dataLayers = [{ sourceId: 'race-pts', geojson: SAMPLE_POINTS }];
    await waitUntil(() => dataGate.imports === 1);
    ownedGate.release();
    await nextFrame();
    expect(race.peer.layers.has('ov-race-circle')).to.equal(false);
    dataGate.release();
    await settleIdle(race.element, race.peer);
    expect(race.peer.layers.has('ov-race-circle')).to.equal(true);
    expect(race.peer.sources.size).to.be.greaterThan(1);

    const clusterMounted = await mountMap(el => {
      el.dataLayers = [{
        sourceId: 'clusters',
        geojson: SAMPLE_POINTS,
        cluster: { zoomOnClick: true },
      }];
    });
    await settleIdle(clusterMounted.element, clusterMounted.peer);
    let eased = 0;
    clusterMounted.element.easeTo = () => { eased += 1; return true; };
    clusterMounted.element['session'].layers.sourceIds.delete('clusters');
    clusterMounted.element['session'].camera.zoomIntoCluster('clusters', {
      type: 'Feature',
      properties: { cluster_id: 1 },
      geometry: { type: 'Point', coordinates: [1, 2] },
    });
    expect(eased).to.equal(0);
  });
});
