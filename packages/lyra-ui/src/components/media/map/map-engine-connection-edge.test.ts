import { expect, fixture, fixtureCleanup, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { FeatureCollection } from 'geojson';
import { ControlMapEngine, FakeAttributionControl, FakeGeolocateControl } from '../../../../test/map-control-engine.js';
import { setMapFeatureImporter } from '../../../../test/map-feature-loader-fixtures.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { loadMapFeatureStateRuntime, type MapFeatureLoader } from './map-feature-loader.js';
import * as stateRuntime from './map-feature-state-routes.js';
import { loadHoverReadoutModule, loadLayersControlModule } from './map-presentation.js';
import '../../lr-map.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from './map.class.js';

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

class ConnectionEdgeMap extends ControlMapEngine {
  throwGetCanvas = false;
  throwCanvasFocus = false;
  beforeJumpTo?: () => void;
  beforeSetProjection?: () => void;

  constructor(options: Record<string, unknown>) {
    super(options);
    this.sourceDescriptors.set('base-vec', { type: 'vector', tiles: ['https://example.test/tiles/{z}/{x}/{y}.pbf'] });
    this.layers.set('base-places', { id: 'base-places', type: 'circle', source: 'base-vec', 'source-layer': 'places' });
    this.order.push('base-places');
  }

  override getCanvas(): HTMLCanvasElement {
    if (this.throwGetCanvas) throw new Error('canvas disposed');
    if (this.throwCanvasFocus) {
      this.canvas.focus = () => { throw new Error('focus blocked'); };
    }
    return super.getCanvas();
  }

  override jumpTo(options: Parameters<ControlMapEngine['jumpTo']>[0], data?: Record<string, unknown>): void {
    this.beforeJumpTo?.();
    super.jumpTo(options, data);
  }

  // Without these readers the scene configuration fails before its projection write.
  getProjection(): unknown { return undefined; }
  getTerrain(): unknown { return null; }
  setProjection(): void { this.beforeSetProjection?.(); }
  setLayerZoomRange(): void {}
  setLayoutProperty(): this { return this; }
  getPaintProperty(): unknown { return undefined; }
  getLayoutProperty(): unknown { return undefined; }
  setPadding(): void {}
  unproject(point: readonly [number, number]) { return { lng: point[0] / 10, lat: -point[1] / 10 }; }
}

class FakeMarker {
  static throwOnConstruct = false;
  readonly el = document.createElement('div');
  constructor() {
    if (FakeMarker.throwOnConstruct) throw new Error('marker init failed');
  }
  setLngLat(): this { return this; }
  setPopup(): this { return this; }
  getPopup(): undefined { return undefined; }
  addTo(): this { return this; }
  remove(): void {}
  getElement(): HTMLElement { return this.el; }
}

const observerDescriptor = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
const contextDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext');
const originalContext = HTMLCanvasElement.prototype.getContext;
let originalUrl: string;
let originalState: unknown;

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

function createMap(configure: (el: LyraMap) => void = () => undefined, style: unknown = GLYPH_STYLE): LyraMap {
  const element = document.createElement('lr-map') as LyraMap;
  element.style.inlineSize = '360px';
  element.style.blockSize = '260px';
  element.engine = 'maplibre';
  element.initialization = 'eager';
  element.mapStyle = style as typeof LYRA_MAP_EMPTY_STYLE;
  element.controls = { attribution: false };
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
    Map: ConnectionEdgeMap,
    Marker: FakeMarker,
    AttributionControl: FakeAttributionControl,
    GeolocateControl: FakeGeolocateControl,
  });
  configure(element);
  return element;
}

async function mountMap(configure: (el: LyraMap) => void = () => undefined, style: unknown = GLYPH_STYLE) {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  wrapper.style.inlineSize = '360px';
  wrapper.style.blockSize = '260px';
  const element = createMap(configure, style);
  wrapper.append(element);
  await waitUntil(() => element.map !== undefined);
  const peer = element.map as unknown as ConnectionEdgeMap;
  await element.updateComplete;
  peer.ready = true;
  peer.fire('load');
  await element.whenStyleReady();
  await element.updateComplete;
  return { wrapper, element, peer };
}

async function settleIdle(element: LyraMap, peer: ConnectionEdgeMap): Promise<void> {
  await element.updateComplete;
  peer.idle = true;
  peer.fire('idle');
  await element.whenIdle();
  await element.updateComplete;
}

describe('lr-map engine connection and presentation edge behavior', () => {
  beforeEach(() => {
    originalUrl = location.href;
    originalState = history.state;
    ConnectionEdgeMap.initialReady = false;
    ConnectionEdgeMap.prepare = undefined;
    FakeMarker.throwOnConstruct = false;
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
    history.replaceState(originalState, '', originalUrl);
    setMapFeatureImporter(loadMapFeatureStateRuntime);
    if (observerDescriptor) Object.defineProperty(window, 'IntersectionObserver', observerDescriptor);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
    if (contextDescriptor) Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', contextDescriptor);
  });

  it('reuses cached presentation helper modules across repeated loads', async () => {
    const hoverFirst = await loadHoverReadoutModule();
    const hoverSecond = await loadHoverReadoutModule();
    expect(hoverFirst !== undefined && hoverFirst === hoverSecond).to.equal(true);

    const layersFirst = await loadLayersControlModule();
    const layersSecond = await loadLayersControlModule();
    expect(layersFirst !== undefined && layersFirst === layersSecond).to.equal(true);
  });

  it('handles synchronous loadLibrary throws while connected and when disconnected mid-call', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const connectedMap = createMap(el => {
      el.strings = { mapMissingLibrary: 'Missing {package}' };
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => {
        throw new Error('sync loader failure');
      };
    });
    wrapper.append(connectedMap);
    const readyOutcome = connectedMap.whenStyleReady().then(() => 'ready', () => 'rejected');
    await waitUntil(() => connectedMap.shadowRoot!.querySelector('[part="error"]') !== null);
    expect(await readyOutcome).to.equal('rejected');
    expect(connectedMap.shadowRoot!.textContent).to.include('Missing maplibre-gl');

    const detachedMap = createMap(el => {
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => {
        el.remove();
        throw new Error('detached sync failure');
      };
    });
    wrapper.append(detachedMap);
    await detachedMap.updateComplete;
    expect(detachedMap.map).to.equal(undefined);
    expect(detachedMap.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  });

  it('tolerates canvas focus failures on interaction activation, refreshes legend avoidance across moves, and contains getCanvas throws on dispose', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    wrapper.style.inlineSize = '320px';
    wrapper.style.blockSize = '220px';
    const interMap = createMap(el => {
      el.initialization = 'interaction';
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
        Map: class FocusThrowMap extends ConnectionEdgeMap {
          constructor(options: Record<string, unknown>) {
            super(options);
            this.throwCanvasFocus = true;
          }
        },
        AttributionControl: FakeAttributionControl,
      });
    });
    wrapper.append(interMap);
    await waitUntil(() => interMap.shadowRoot!.querySelector('[part="initialization-activate"]') !== null);
    const activateButton = interMap.shadowRoot!.querySelector<HTMLButtonElement>('[part="initialization-activate"]')!;
    await focusByKeyboard(activateButton);
    activateButton.click();
    await waitUntil(() => interMap.map !== undefined);
    expect(interMap.map !== undefined).to.equal(true);

    const obstacle = await fixture<HTMLDivElement>(html`<div></div>`);
    obstacle.style.position = 'fixed';
    obstacle.style.inlineSize = '80px';
    obstacle.style.blockSize = '40px';
    const { element, peer } = await mountMap(el => {
      el.legend = [{ label: 'Row', color: '#336699' }];
      el.legendAvoidElements = [obstacle];
    });
    await nextFrame();
    const destination = await fixture<HTMLDivElement>(html`<div></div>`);
    destination.style.inlineSize = '360px';
    destination.style.blockSize = '260px';
    destination.append(element);
    await element.updateComplete;
    expect(element.map === (peer as unknown)).to.equal(true);

    peer.throwGetCanvas = true;
    element.remove();
    await Promise.resolve();
    await nextFrame();
    expect(element.map).to.equal(undefined);
    expect(peer.removed).to.equal(true);
  });

  it('resets failed feature-state runtime load on full disconnect so reconnect can retry', async () => {
    const gate = hold(loadMapFeatureStateRuntime, stateRuntime);
    const { wrapper, element, peer } = await mountMap(el => {
      el.dataLayers = [{ sourceId: 'points', geojson: SAMPLE_POINTS }];
      el.strings = { mapFeatureStateUnavailable: 'State unavailable' };
    });
    await settleIdle(element, peer);

    const target = { origin: 'data-layer' as const, source: 'points', id: 'p1' };
    expect(element.setFeatureState(target, { selected: true })).to.equal(false);
    await waitUntil(() => gate.imports === 1);
    gate.fail();
    await waitUntil(() => (element.shadowRoot!.textContent ?? '').includes('State unavailable'));

    element.remove();
    await Promise.resolve();
    await nextFrame();
    expect(peer.removed).to.equal(true);

    setMapFeatureImporter(loadMapFeatureStateRuntime, async () => stateRuntime);
    wrapper.append(element);
    await waitUntil(() => element.map !== undefined);
    const nextPeer = element.map as unknown as ConnectionEdgeMap;
    nextPeer.ready = true;
    nextPeer.fire('load');
    await element.whenStyleReady();
    await settleIdle(element, nextPeer);

    expect(element.setFeatureState(target, { selected: true })).to.equal(false);
    await settleIdle(element, nextPeer);
    expect(element.setFeatureState(target, { selected: true })).to.equal(true);
    expect(element.getFeatureState(target)).to.deep.equal({ selected: true });
  });

  it('clears active hover readout on movestart and aborts moveend if lr-map-move synchronously disposes the map', async () => {
    const { element, peer } = await mountMap(el => {
      el.hoverReadoutFormatter = ({ lngLat }) => `${lngLat[0].toFixed(1)}, ${lngLat[1].toFixed(1)}`;
    });
    await settleIdle(element, peer);

    peer.fire('mousemove', { point: { x: 20, y: 20 }, lngLat: { lng: 1.5, lat: 2.5 } });
    await waitUntil(() => (element.shadowRoot!.querySelector('[part="hover-readout"]')?.textContent ?? '').includes('1.5'));

    peer.fire('movestart');
    await element.updateComplete;
    const readout = element.shadowRoot!.querySelector<HTMLElement>('[part="hover-readout"]');
    expect(readout === null || readout.hidden).to.equal(true);

    const iframe = await fixture<HTMLIFrameElement>(html`<iframe title="Move adopt target"></iframe>`);
    let moveEvents = 0;
    let viewChanges = 0;
    element.addEventListener('lr-map-move', () => {
      moveEvents += 1;
      iframe.contentDocument!.adoptNode(element);
    });
    element.addEventListener('lr-map-view-change', () => { viewChanges += 1; });

    peer.fire('move');
    peer.fire('moveend', { originalEvent: {} });
    expect(moveEvents).to.equal(1);
    expect(element.map).to.equal(undefined);
    expect(viewChanges).to.equal(0);
  });

  it('skips initial hash reflection, pending fit, and pending command when the peer fails or disconnects before post-update execution', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    wrapper.style.inlineSize = '320px';
    wrapper.style.blockSize = '220px';

    // 1. Initial hash read whose getCenter() disconnects host exits before scheduling hash reflection.
    history.replaceState({}, '', '#map=8/15/25');
    const hashMap = createMap(el => {
      el.hash = true;
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
        Map: class HashDisconnectMap extends ConnectionEdgeMap {
          constructor(options: Record<string, unknown>) {
            super(options);
            this.beforeGetCenter = () => { el.remove(); };
          }
        },
        AttributionControl: FakeAttributionControl,
      });
    });
    wrapper.append(hashMap);
    await waitUntil(() => !hashMap.isConnected);
    await nextFrame();
    expect(hashMap.center).to.deep.equal([0, 0]);

    // 2. Pending fitBounds and jumpTo are skipped when readiness failure during construction
    //    disposes the peer before the deferred post-update camera callback runs.
    const warmMarker = await mountMap(el => { el.markers = [{ id: 'warm-pending', lngLat: [0, 0] }]; });
    await warmMarker.element.updateComplete;
    warmMarker.element.remove();
    await Promise.resolve();

    FakeMarker.throwOnConstruct = true;
    let constructedFitPeer: ConnectionEdgeMap | undefined;
    let releaseFitLibrary!: () => void;
    const fitLibraryGate = new Promise<void>(resolve => { releaseFitLibrary = resolve; });
    const fitMap = createMap(el => {
      el.cameraPadding = { top: 8 };
      el.markers = [{ id: 'fail-fit', lngLat: [0, 0] }];
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => {
        await fitLibraryGate;
        return {
          Map: class FitFailMap extends ConnectionEdgeMap {
            constructor(options: Record<string, unknown>) {
              super(options);
              constructedFitPeer = this;
            }
            override setPadding(): void {
              this.ready = true;
              this.fire('style.load');
            }
          },
          Marker: FakeMarker,
          AttributionControl: FakeAttributionControl,
        };
      };
    });
    wrapper.append(fitMap);
    await fitMap.updateComplete;
    expect(fitMap.fitBounds([[-5, -5], [5, 5]])).to.equal(true);
    releaseFitLibrary();
    await waitUntil(() => constructedFitPeer !== undefined && constructedFitPeer.removed);
    await nextFrame();
    expect(constructedFitPeer!.fits).to.equal(0);

    let constructedCmdPeer: ConnectionEdgeMap | undefined;
    let jumps = 0;
    let releaseCmdLibrary!: () => void;
    const cmdLibraryGate = new Promise<void>(resolve => { releaseCmdLibrary = resolve; });
    const cmdMap = createMap(el => {
      el.cameraPadding = { top: 8 };
      el.markers = [{ id: 'fail-cmd', lngLat: [0, 0] }];
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => {
        await cmdLibraryGate;
        return {
          Map: class CmdFailMap extends ConnectionEdgeMap {
            constructor(options: Record<string, unknown>) {
              super(options);
              constructedCmdPeer = this;
              this.beforeJumpTo = () => { jumps += 1; };
            }
            override setPadding(): void {
              this.ready = true;
              this.fire('style.load');
            }
          },
          Marker: FakeMarker,
          AttributionControl: FakeAttributionControl,
        };
      };
    });
    wrapper.append(cmdMap);
    await cmdMap.updateComplete;
    expect(cmdMap.jumpTo({ center: [10, 20], zoom: 6 })).to.equal(true);
    releaseCmdLibrary();
    await waitUntil(() => constructedCmdPeer !== undefined && constructedCmdPeer.removed);
    await nextFrame();
    expect(jumps).to.equal(0);
    FakeMarker.throwOnConstruct = false;
  });

  it('aborts style restoration cleanly on mid-restoration disconnects, catches restoration throws, and follows superseded feature work', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    wrapper.style.inlineSize = '320px';
    wrapper.style.blockSize = '220px';

    const followMap = createMap(el => {
      el.playbackTrack = [{ time: 1_000, longitude: 1, latitude: 2 }, { time: 2_000, longitude: 3, latitude: 4 }];
      el.playbackFollow = true;
    });
    wrapper.append(followMap);
    await waitUntil(() => followMap.map !== undefined);
    const followPeer = followMap.map as unknown as ConnectionEdgeMap;
    followPeer.beforeJumpTo = () => { followMap.remove(); };
    followPeer.ready = true;
    followPeer.fire('load');
    await Promise.resolve();
    await nextFrame();
    expect(followPeer.removed).to.equal(true);

    const projMap = createMap(el => {
      el.projection = 'globe';
      el.dataLayers = [{ sourceId: 'pts', geojson: SAMPLE_POINTS }];
    });
    wrapper.append(projMap);
    await waitUntil(() => projMap.map !== undefined);
    const projPeer = projMap.map as unknown as ConnectionEdgeMap;
    let sourcesAtDisconnect = -1;
    projPeer.beforeSetProjection = () => { sourcesAtDisconnect = projPeer.sources.size; projMap.remove(); };
    projPeer.ready = true;
    projPeer.fire('load');
    // The scene configuration loads on demand, so the first projection write can take more than one frame.
    await waitUntil(() => projPeer.removed, 'The map disconnected during its projection write');
    await nextFrame();
    expect(projPeer.sources.size, 'no source is added after the disconnect').to.equal(sourcesAtDisconnect);

    const warm = await mountMap(el => { el.markers = [{ id: 'warm', lngLat: [0, 0] }]; });
    await warm.element.updateComplete;
    warm.element.remove();
    await Promise.resolve();

    FakeMarker.throwOnConstruct = true;
    const throwMarkerMap = createMap(el => { el.markers = [{ id: 'boom', lngLat: [0, 0] }]; });
    wrapper.append(throwMarkerMap);
    await waitUntil(() => throwMarkerMap.map !== undefined);
    const throwPeer = throwMarkerMap.map as unknown as ConnectionEdgeMap;
    const failedReady = throwMarkerMap.whenStyleReady().then(() => 'ready', () => 'rejected');
    throwPeer.ready = true;
    throwPeer.fire('load');
    expect(await failedReady).to.equal('rejected');
    FakeMarker.throwOnConstruct = false;

    let releaseFirstPrepare!: () => void;
    let releaseSecondPrepare!: () => void;
    let prepareCount = 0;
    ConnectionEdgeMap.prepare = () => {
      prepareCount += 1;
      if (prepareCount === 1) return new Promise<void>(resolve => { releaseFirstPrepare = resolve; });
      if (prepareCount === 2) return new Promise<void>(resolve => { releaseSecondPrepare = resolve; });
      return Promise.resolve();
    };
    const superMap = createMap(el => {
      el.dataLayers = [{ sourceId: 'first', geojson: SAMPLE_POINTS }];
    });
    wrapper.append(superMap);
    await waitUntil(() => superMap.map !== undefined);
    const superPeer = superMap.map as unknown as ConnectionEdgeMap;
    await superMap.updateComplete;
    let styleReady = false;
    const readyPromise = superMap.whenStyleReady().then(() => { styleReady = true; });
    superPeer.ready = true;
    superPeer.fire('load');
    await waitUntil(() => prepareCount === 1);
    expect(styleReady).to.equal(false);

    superMap.dataLayers = [{ sourceId: 'second', kind: 'heatmap', geojson: SAMPLE_POINTS }];
    await superMap.updateComplete;
    await waitUntil(() => prepareCount === 2);
    releaseFirstPrepare();
    await nextFrame();
    expect(styleReady).to.equal(false);
    releaseSecondPrepare();
    await readyPromise;
    expect(styleReady).to.equal(true);

    let releaseThirdPrepare!: () => void;
    ConnectionEdgeMap.prepare = () => new Promise<void>(resolve => { releaseThirdPrepare = resolve; });
    const pendingUpdateMap = createMap(el => {
      el.dataLayers = [{ sourceId: 'p', geojson: SAMPLE_POINTS }];
    });
    wrapper.append(pendingUpdateMap);
    await waitUntil(() => pendingUpdateMap.map !== undefined);
    const pendingPeer = pendingUpdateMap.map as unknown as ConnectionEdgeMap;
    await pendingUpdateMap.updateComplete;
    const cancelledReady = pendingUpdateMap.whenStyleReady().then(() => 'ready', () => 'rejected');
    pendingPeer.ready = true;
    pendingPeer.fire('load');
    await waitUntil(() => releaseThirdPrepare !== undefined);
    pendingUpdateMap.label = 'Updated label';
    releaseThirdPrepare();
    await Promise.resolve();
    pendingUpdateMap.remove();
    expect(await cancelledReady).to.equal('rejected');
  });
});
