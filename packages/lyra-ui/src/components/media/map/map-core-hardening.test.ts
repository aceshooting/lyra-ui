import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import {
  ControlMapEngine,
  FakeAttributionControl,
  FakeGeolocateControl,
  installMapTestEnv,
  installWebgl2Stub,
} from '../../../../test/map-test-harness.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-map.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap, type LyraMapInteractionDetail } from './map.class.js';

/** Mirrors the peer popup closely enough for content and focus-option bookkeeping. */
class FakePopup {
  static throwOn?: string;
  readonly options: { focusAfterOpen?: boolean };
  private map?: HardeningMap;
  private container?: HTMLElement;
  constructor(options: Record<string, unknown> = {}) { this.options = { focusAfterOpen: true, ...options }; }
  setHTML(value: string): this { return this.setText(value); }
  setText(value: string): this { if (value === FakePopup.throwOn) throw new Error('Popup content rejected'); return this; }
  setLngLat(): this { return this; }
  on(): this { return this; }
  isOpen(): boolean { return this.map !== undefined; }
  getElement(): HTMLElement | undefined { return this.container; }
  addTo(map: HardeningMap): this {
    this.map = map; this.container = document.createElement('div'); this.container.className = 'maplibregl-popup';
    (map.options['container'] as HTMLElement).append(this.container); return this;
  }
  remove(): this { this.container?.remove(); this.container = undefined; this.map = undefined; return this; }
}

/** Mirrors the peer marker: the map container's click toggles the bound popup. */
class FakeMarker {
  readonly element = document.createElement('div');
  popup?: FakePopup;
  private map?: HardeningMap;
  constructor() { this.element.className = 'maplibregl-marker'; }
  setLngLat(): this { return this; }
  setPopup(popup?: FakePopup): this { this.popup = popup; return this; }
  getPopup(): FakePopup | undefined { return this.popup; }
  getElement(): HTMLElement { return this.element; }
  addTo(map: HardeningMap): this {
    this.map = map;
    const container = map.options['container'] as HTMLElement;
    container.append(this.element);
    container.addEventListener('click', event => { if (this.popup && this.element.contains(event.target as Node)) this.togglePopup(); });
    return this;
  }
  togglePopup(): this {
    if (!this.popup || !this.map) return this;
    if (this.popup.isOpen()) this.popup.remove(); else this.popup.addTo(this.map);
    return this;
  }
  remove(): void { this.popup?.remove(); this.element.remove(); }
}

class HardeningMap extends ControlMapEngine {
  commands: string[] = [];
  paddingError = false;
  constructor(options: Record<string, unknown>) {
    super(options);
    this.sourceDescriptors.set('tiles', { type: 'vector' });
    this.layers.set('places', { id: 'places', type: 'circle', source: 'tiles', 'source-layer': 'places' });
    this.order.push('places');
  }
  unproject() { return { lng: 1, lat: 2 }; }
  setPadding(): void { if (this.paddingError) throw new Error('Renderer padding unavailable'); }
  override jumpTo(options: Parameters<ControlMapEngine['jumpTo']>[0], data?: Record<string, unknown>): void {
    this.commands.push('jumpTo'); super.jumpTo(options, data);
  }
  easeTo(options: Parameters<ControlMapEngine['jumpTo']>[0], data?: Record<string, unknown>): void {
    this.commands.push('easeTo'); super.jumpTo(options, data);
  }
  override fitBounds(): void { this.commands.push('fitBounds'); super.fitBounds(); }
}

let restoreEnv: (() => void) | undefined;
const POINTS = { type: 'FeatureCollection' as const, features: [
  { type: 'Feature' as const, id: 1, properties: { name: 'A', value: 1 }, geometry: { type: 'Point' as const, coordinates: [1, 2] } },
] };

async function attach(configure: (element: LyraMap) => void = () => undefined, wrapperDir?: 'ltr' | 'rtl') {
  const wrapper = await fixture<HTMLDivElement>(html`<div dir=${wrapperDir ?? 'ltr'} style="width:320px;height:240px"></div>`);
  const element = document.createElement('lr-map') as LyraMap;
  element.engine = 'maplibre';
  element.mapStyle = LYRA_MAP_EMPTY_STYLE;
  element.controls = { attribution: false };
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
    Map: HardeningMap, GeolocateControl: FakeGeolocateControl, AttributionControl: FakeAttributionControl, Marker: FakeMarker, Popup: FakePopup,
  });
  configure(element);
  wrapper.append(element);
  await element.updateComplete;
  return { element, wrapper };
}

async function mount(configure: (element: LyraMap) => void = () => undefined, wrapperDir?: 'ltr' | 'rtl') {
  const { element, wrapper } = await attach(el => { el.initialization = 'eager'; configure(el); }, wrapperDir);
  await waitUntil(() => element.map !== undefined);
  const peer = element.map as unknown as HardeningMap;
  await element.updateComplete;
  peer.ready = true;
  peer.fire('load');
  await element.whenStyleReady();
  await element.updateComplete;
  return { element, peer, wrapper };
}

function hover(peer: HardeningMap, geometry: unknown): void {
  peer.hits = [{ type: 'Feature', id: 7, source: 'tiles', layer: { id: 'places' }, properties: { name: 'Place' }, geometry }];
  peer.fire('mousemove', { point: { x: 10, y: 20 }, lngLat: { lng: 1, lat: 2 } });
}
function leave(peer: HardeningMap): void {
  peer.hits = [];
  peer.fire('mousemove', { point: { x: 30, y: 40 }, lngLat: { lng: 3, lat: 4 } });
}
const settled = <T,>(promise: Promise<T>, ms = 300): Promise<'resolved' | 'rejected' | 'pending'> =>
  Promise.race([promise.then(() => 'resolved' as const, () => 'rejected' as const),
    new Promise<'pending'>(resolve => setTimeout(() => resolve('pending'), ms))]);
/** Marks development diagnostics as already issued, so a deliberately rejected input stays quiet. */
async function quietly(keys: readonly string[], run: () => Promise<void>): Promise<void> {
  const issued = (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
  const added = keys.filter(key => issued && !issued.has(key));
  for (const key of added) issued!.add(key);
  try { await run(); } finally { for (const key of added) issued!.delete(key); }
}
const revoked = (): unknown[] => { const { proxy, revoke } = Proxy.revocable<unknown[]>([], {}); revoke(); return proxy; };
const gradientImage = (element: LyraMap) =>
  element.shadowRoot!.querySelector<HTMLElement>('[part="legend-gradient"]')?.style.backgroundImage ?? '';

describe('lr-map core hardening', () => {
  beforeEach(() => {
    HardeningMap.initialReady = false;
    HardeningMap.prepare = undefined;
    FakePopup.throwOn = undefined;
    restoreEnv = installMapTestEnv();
  });
  afterEach(() => {
    fixtureCleanup();
    restoreEnv?.();
    restoreEnv = undefined;
  });

  describe('derived choropleth legend', () => {
    const choropleth = (stops: unknown, interpolation?: string) =>
      ({ sourceId: 'regions', geojson: POINTS, field: 'value', stops, ...(interpolation ? { interpolation } : {}) }) as unknown as LyraMap['choropleth'];

    it('admits only CSS colors into the derived gradient image', async () => {
      const { element } = await attach(el => {
        el.choroplethLegend = true;
        el.choropleth = choropleth([[0, 'red'], [50, 'url(https://attacker.example/x)'], [70, 'red;}'], [100, 'blue']]);
      });
      await element.updateComplete;
      const image = gradientImage(element);
      expect(image).to.contain('linear-gradient');
      expect(image).not.to.contain('url(');
      expect(image).not.to.contain('attacker');
    });

    it('draws no derived bar when fewer than two stop colors survive', async () => {
      const { element } = await attach(el => {
        el.choroplethLegend = true;
        el.choropleth = choropleth([[0, 'red'], [100, 'expression(alert(1))']]);
      });
      await element.updateComplete;
      expect(element.shadowRoot!.querySelector('[part="legend-gradient"]') === null).to.equal(true);
    });

    it('keeps a logarithmic sample finite across a vanishing stop gap', async () => {
      const { element } = await attach(el => {
        el.choroplethLegend = true;
        el.choropleth = choropleth([[0, 'red'], [1e-17, 'blue'], [1, 'green']], 'logarithmic');
      });
      await element.updateComplete;
      const image = gradientImage(element);
      expect(image).to.contain('gradient');
      expect(image).not.to.contain('NaN');
    });
  });

  describe('overlay groups', () => {
    it('fails closed instead of throwing for a null base, hostile group fields and null options', async () => {
      const { element } = await mount();
      const owned = () => element['session'].model['ownedOverlayInput']();
      let getterCalls = 0;
      expect(element.setOverlayGroup('null-options', { layers: [] }, null as never)).to.equal(true);
      element.setOverlayGroup('accessor', Object.defineProperty({}, 'sources', {
        enumerable: true, get() { getterCalls++; throw new Error('hostile'); } }) as never);
      expect(() => owned()).not.to.throw();
      expect(getterCalls).to.equal(0);
      expect(Array.isArray((owned().overlays as { sources?: unknown }).sources)).to.equal(false);
      element.removeOverlayGroup('accessor');
      element.setOverlayGroup('wrong-shape', { sources: 'not rows' } as never);
      expect(Array.isArray((owned().overlays as { sources?: unknown }).sources)).to.equal(false);
      element.removeOverlayGroup('wrong-shape');
      element.overlays = null as never;
      expect(() => owned()).not.to.throw();
      let failure: unknown;
      try { await element.updateComplete; } catch (error) { failure = error; }
      expect(failure).to.equal(undefined);
      element.overlays = {};
      expect(Array.isArray((owned().overlays as { layers?: unknown }).layers)).to.equal(true);
      expect(element.setOverlayGroup('array', [] as never)).to.equal(false);
    });

    it('merges a sparse base list as malformed rather than dropping the hole', async () => {
      const { element } = await mount();
      const owned = () => element['session'].model['ownedOverlayInput']();
      const layers: unknown[] = [];
      layers[1] = { layer: { id: 'a', type: 'circle', source: 'tiles' } };
      element.overlays = { layers } as never;
      element.setOverlayGroup('g', { layers: [] });
      expect(Array.isArray((owned().overlays as { layers?: unknown }).layers)).to.equal(false);
    });
  });

  it('projects data layers without an owner document, as a server render has none', () => {
    const element = document.createElement('lr-map') as LyraMap;
    Object.defineProperty(element, 'ownerDocument', { configurable: true, value: undefined });
    expect(() => element['session'].model['canonicalDataLayers']).not.to.throw();
  });

  describe('deferred camera work', () => {
    const box = [[0, 0], [10, 10]] as const;

    it('lets a newer same-tick center or zoom write supersede a deferred fit', async () => {
      const { element, peer } = await mount();
      element.center = [20, 20];
      expect(element.fitBounds(box)).to.equal(true);
      element.zoom = 7;
      await element.updateComplete;
      await new Promise(resolve => setTimeout(resolve));
      expect(peer.commands).not.to.include('fitBounds');
      expect(peer.zoom).to.equal(7);
    });

    it('keeps a deferred fit made before the camera write that it follows', async () => {
      const { element, peer } = await mount();
      element.center = [20, 20];
      expect(element.fitBounds(box)).to.equal(true);
      await element.updateComplete;
      await new Promise(resolve => setTimeout(resolve));
      expect(peer.commands).to.include('fitBounds');
    });

    it('keeps the camera usable after an update that throws before applying the assigned camera', async () => {
      const { element, peer } = await mount();
      const ready = () => element['session'].lease['cameraSessionReady']();
      expect(ready()).to.equal(true);
      element.center = [20, 20];
      expect(element.fitBounds(box)).to.equal(true);
      const target = element as unknown as { willUpdate?: unknown; performUpdate(): void };
      target.willUpdate = () => { throw new Error('consumer hook'); };
      expect(() => { target.performUpdate(); }).to.throw('consumer hook');
      delete target.willUpdate;
      await new Promise(resolve => setTimeout(resolve));
      expect(peer.commands, 'the accepted fit still runs').to.include('fitBounds');
      expect(ready()).to.equal(true);
    });

    it('does not run a command before the update it waits for, after a listener completed an earlier one', async () => {
      const { element, peer } = await mount();
      const seen: unknown[] = [];
      let beforeLast: unknown;
      const { jumpTo } = peer;
      peer.jumpTo = function (this: typeof peer, ...args: Parameters<typeof jumpTo>) {
        seen.push(args[0].center);
        if (seen.length === 4) beforeLast = peer.getCenter();
        if (seen.length === 1) {
          element.center = [30, 30];
          // This callback runs before the drain registered by the next command.
          void element.updateComplete.then(() => {
            element.center = [40, 40];
            element.jumpTo({ center: [5, 5] });
          });
          element.jumpTo({ center: [3, 3] });
          (element as unknown as { performUpdate(): void }).performUpdate();
          element.jumpTo({ center: [4, 4] });
        }
        return jumpTo.apply(this, args);
      };
      element.center = [20, 20];
      element.jumpTo({ center: [1, 1] });
      await element.updateComplete;
      await new Promise(resolve => setTimeout(resolve));
      expect(seen).to.deep.equal([[1, 1], [3, 3], [4, 4], [5, 5]]);
      expect(beforeLast).to.deep.equal({ lng: 40, lat: 40 });
      expect(element.center).to.deep.equal([5, 5]);
    });

    it('keeps the order of the commands when a listener completes an update itself', async () => {
      const { element, peer } = await mount();
      const seen: unknown[] = [];
      const { jumpTo } = peer;
      peer.jumpTo = function (this: typeof peer, ...args: Parameters<typeof jumpTo>) {
        seen.push(args[0].center);
        if (seen.length === 1) {
          element.center = [30, 30];
          expect(element.jumpTo({ center: [3, 3] })).to.equal(true);
          (element as unknown as { performUpdate(): void }).performUpdate();
          expect(element.jumpTo({ center: [4, 4] })).to.equal(true);
        }
        return jumpTo.apply(this, args);
      };
      element.center = [20, 20];
      element.jumpTo({ center: [1, 1] });
      element.jumpTo({ center: [2, 2] });
      await element.updateComplete;
      await new Promise(resolve => setTimeout(resolve));
      expect(seen).to.deep.equal([[1, 1], [3, 3], [4, 4]]);
    });

    it('is not ready for a camera session while a later command waits', async () => {
      const { element, peer } = await mount();
      const ready: boolean[] = [];
      const note = () => { ready.push(element['session'].lease['cameraSessionReady']()); };
      const { jumpTo } = peer;
      peer.jumpTo = function (this: typeof peer, ...args: Parameters<typeof jumpTo>) { note(); return jumpTo.apply(this, args); };
      element.center = [20, 20];
      expect(element.jumpTo({ center: [1, 1] })).to.equal(true);
      expect(element.jumpTo({ center: [2, 2] })).to.equal(true);
      await element.updateComplete;
      await new Promise(resolve => setTimeout(resolve));
      expect(ready).to.deep.equal([false, true]);
    });

    it('queues a deferred fit for the next engine when the current one fails first', async () => {
      const { element, peer } = await mount();
      element.center = [20, 20];
      expect(element.fitBounds(box)).to.equal(true);
      element['session'].engine['failInitialization']('initialization-failed');
      await element.updateComplete;
      await new Promise(resolve => setTimeout(resolve));
      expect(peer.commands).not.to.include('fitBounds');
      element.mapStyle = { ...LYRA_MAP_EMPTY_STYLE } as typeof LYRA_MAP_EMPTY_STYLE;
      await waitUntil(() => element.map !== undefined && (element.map as unknown) !== peer, 'the engine is rebuilt');
      const next = element.map as unknown as HardeningMap;
      await waitUntil(() => next.commands.includes('fitBounds'), 'the accepted fit reaches the new engine');
    });

    it('drops deferred and new camera work once the element is removed', async () => {
      const { element, peer } = await mount();
      element.center = [20, 20];
      expect(element.fitBounds(box)).to.equal(true);
      element.remove();
      expect(element.jumpTo({ center: [5, 5] })).to.equal(false);
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(peer.commands).to.deep.equal([]);
    });
  });

  describe('hostile camera inputs', () => {
    it('rejects proxies, symbols and coerced nulls without throwing', () => quietly(['lyra-map-fit-bounds-rejected', 'lyra-map-max-bounds-rejected'], async () => {
      const { element } = await mount();
      expect(element.fitBounds(revoked() as never)).to.equal(false);
      expect(element.fitBounds([[Symbol('w'), 0], [1, 1]] as never)).to.equal(false);
      let reads = 0;
      const padding = Object.defineProperty({}, 'top', { enumerable: true, get() { reads++; return 10; } });
      expect(() => element.fitBounds([[0, 0], [1, 1]], { padding: padding as never, animate: false })).not.to.throw();
      expect(reads).to.equal(0);
      element.maxBounds = [[null, null], [10, 10]] as never;
      expect(element['session'].camera['safeMaxBounds']).to.equal(null);
      element.maxBounds = [[Symbol('w'), 0], [10, 10]] as never;
      expect(() => element['session'].camera['safeMaxBounds']).not.to.throw();
      element.center = [Symbol('lng'), 3] as never;
      expect(element['session'].camera['safeCenter']).to.deep.equal([0, 3]);
      element.center = revoked() as never;
      expect(element['session'].camera['safeCenter']).to.deep.equal([0, 0]);
      element.controlsAvoid = revoked() as never;
      element.anchorAvoid = revoked() as never;
      expect(() => element['session'].anchors['syncControlsAvoidance']()).not.to.throw();
      expect(() => element['session'].anchors['syncAnchorAvoidance']()).not.to.throw();
      element.maxBounds = null;
      element.center = [0, 0];
      element.controlsAvoid = undefined; element.anchorAvoid = undefined;
      await element.updateComplete;
    }));

    it('receives a center with a throwing getter as a plain snapshot, never running the getter', async () => {
      const { element } = await mount();
      let reads = 0;
      const accessor = Object.defineProperty([0, 4], '0', { configurable: true, enumerable: true, get() { reads++; throw new Error('hostile'); } });
      // The dropped entry is reported once in development; the warning itself is not the subject.
      await captureDevWarnings(async () => {
        expect(() => { element.center = accessor as never; }).not.to.throw();
        expect(() => element.jumpTo({ zoom: 3 })).not.to.throw();
        await element.updateComplete;
      });
      expect(reads).to.equal(0);
      expect((element.center as unknown) === accessor).to.equal(false);
    });

    it('reads fitToData() options and projected pairs as own data only', async () => {
      const { element, peer } = await mount(el => { el.markers = [{ id: 'a', lngLat: [1, 2], label: 'A' }]; });
      const options: Record<string, unknown>[] = [];
      peer.fitBounds = ((_box: unknown, value: Record<string, unknown>) => { options.push(value); }) as never;
      const { proxy, revoke } = Proxy.revocable({}, {}); revoke();
      let reads = 0;
      const accessor = Object.defineProperty({}, 'maxZoom', { enumerable: true, get() { reads++; return 4; } });
      expect(element.fitToData(proxy as never)).to.equal(true);
      expect(element.fitToData(accessor as never)).to.equal(true);
      expect(element.fitToData({ maxZoom: 9 })).to.equal(true);
      expect(element.fitToData({ maxZoom: undefined })).to.equal(true);
      expect(options.map(value => value['maxZoom'])).to.deep.equal([16, 16, 9, undefined]);
      (peer as unknown as { project: unknown }).project = ([x, y]: [number, number]) => ({ x, y });
      const pair = Object.defineProperty([1, 2], '0', { enumerable: true, get() { reads++; throw new Error('hostile'); } });
      for (const hostile of [revoked(), pair, null, 'ab', [1]]) {
        expect(element.project(hostile as never)).to.equal(undefined);
        expect(element.unproject(hostile as never)).to.equal(undefined);
      }
      expect(reads).to.equal(0);
      expect(element.project([7, 8])).to.deep.equal([7, 8]);
      expect(element.project([7, 8, 120] as never), 'a GeoJSON position may carry an altitude').to.deep.equal([7, 8]);
      expect(element.unproject([7, 8])).to.deep.equal([1, 2]);
    });

    it('contains a throwing restore after the peer rejects maxBounds', () => quietly(['lyra-map-max-bounds-rejected'], async () => {
      const { element, peer } = await mount();
      peer.setMaxBounds = () => { throw new Error('Renderer bounds unavailable'); };
      peer.setZoom = () => { throw new Error('Renderer zoom unavailable'); };
      peer.setCenter = () => { throw new Error('Renderer center unavailable'); };
      element.maxBounds = [[0, 0], [10, 10]];
      expect(() => element['session'].camera['applyMaxBounds']()).not.to.throw();
      element.maxBounds = null;
      await element.updateComplete.catch(() => undefined);
    }));
  });

  describe('legend and hidden-category admission', () => {
    it('fails a list with a forged length closed and never runs a row getter', () => {
      const element = document.createElement('lr-map') as LyraMap;
      element.legend = new Proxy([{ color: 'red', label: 'A' }], {
        get: (target, key) => key === 'length' ? Number.NaN : Reflect.get(target, key),
      }) as never;
      const projection = element['legendProjection'] as { inputCount: number; omittedCount: number };
      expect(projection.inputCount).to.equal(0);
      expect(projection.omittedCount).to.equal(0);
      expect(element.legend.length).to.equal(0);
      let reads = 0;
      element.legend = [Object.defineProperty({ label: 'B' }, 'color', { enumerable: true, get() { reads++; return 'red'; } }),
        Object.assign(Object.create({ color: 'red' }) as object, { label: 'C' })] as never;
      expect(reads).to.equal(0);
      expect(element.legend.length).to.equal(0);
      const keys = ['x'];
      Object.defineProperty(keys, '0', { enumerable: true, get() { reads++; return 'x'; } });
      element.hiddenCategories = keys;
      expect(reads).to.equal(0);
      expect(element.hiddenCategories).to.deep.equal([]);
    });
  });

  describe('detached feature geometry', () => {
    it('replaces sparse coordinates and unbounded empty containers with null', async () => {
      const { element, peer } = await mount(el => { el.interactiveBasemapLayers = [{ layerId: 'places' }]; });
      const enters: LyraMapInteractionDetail[] = [];
      element.addEventListener('lr-map-feature-enter', event => { enters.push((event as CustomEvent<LyraMapInteractionDetail>).detail); });
      const sparseLine: unknown[] = [[1, 2]];
      sparseLine[2] = [3, 4];
      const geometries: unknown[] = [
        { type: 'Point', coordinates: new Array(2) },
        { type: 'LineString', coordinates: sparseLine },
        { type: 'MultiPolygon', coordinates: Array.from({ length: 100_001 }, () => []) },
        { type: 'GeometryCollection', geometries: new Array(1) },
      ];
      for (const geometry of geometries) {
        hover(peer, geometry);
        expect(enters.at(-1)!.feature!.geometry).to.equal(null);
        leave(peer);
      }
      hover(peer, { type: 'LineString', coordinates: [[1, 2], [3, 4]] });
      expect(enters.at(-1)!.feature!.geometry).to.deep.equal({ type: 'LineString', coordinates: [[1, 2], [3, 4]] });
    });
  });

  it('applies playbackFollowMinZoom against the normalized zoom when zoom is not finite', async () => {
    const { element } = await attach(el => { el.initialization = 'interaction'; });
    element.zoom = Number.NaN;
    element.playbackFollowMinZoom = 10;
    await element.updateComplete;
    element['session'].playback['trackHead'] = [1, 2];
    element.playbackFollow = true;
    element['session'].playback.followTrackHead();
    const pending = element['session'].camera['pendingCommand'] as { target: { zoom?: number } } | undefined;
    expect(pending?.target.zoom).to.equal(10);
  });

  describe('markers', () => {
    async function withMarker(configure: (element: LyraMap) => void = () => undefined) {
      const mounted = await mount(configure);
      mounted.element.markers = [{ id: 'station', lngLat: [6, 49], label: 'Station' }];
      await mounted.element.updateComplete;
      const marker = await waitUntil(() => mounted.element.shadowRoot!.querySelector<HTMLElement>('.maplibregl-marker'))
        .then(() => mounted.element.shadowRoot!.querySelector<HTMLElement>('.maplibregl-marker')!);
      const popup = () => mounted.element.shadowRoot!.querySelector('.maplibregl-popup');
      return { ...mounted, marker, popup };
    }

    it('restores the popup focus option when content rejects', async () => {
      const { element } = await withMarker();
      const instance = element['session'].markers.instances.get([...element['session'].markers.instances.keys()][0]!) as unknown as FakeMarker;
      FakePopup.throwOn = 'Platform';
      element.markers = [{ id: 'station', lngLat: [6, 49], label: 'Platform' }];
      try { await element.updateComplete; } catch { /* the rejected content is the peer's own failure */ }
      expect(instance.popup!.options.focusAfterOpen).to.equal(true);
    });

    it('opens no popup for a disabled or inert map', async () => {
      const { element, marker, popup, wrapper } = await withMarker();
      element.setAttribute('disabled', '');
      marker.click();
      expect(popup() === null).to.equal(true);
      element.removeAttribute('disabled');
      wrapper.inert = true;
      marker.click();
      expect(popup() === null).to.equal(true);
      wrapper.inert = false;
      marker.click();
      expect(popup() === null).to.equal(false);
    });

    it('releases markers with the engine they were added to', async () => {
      const { element } = await withMarker();
      const instance = [...element['session'].markers.instances.values()][0] as unknown as FakeMarker;
      element['session'].engine['disposeMap'](false);
      expect(element['session'].markers.instances.size).to.equal(0);
      expect(instance.element.isConnected).to.equal(false);
    });
  });

  describe('readiness recovery', () => {
    it('reopens the controls barrier when a style recovers a style-required failure', async () => {
      const { element } = await attach(el => { el.initialization = 'eager'; el.mapStyle = undefined; });
      await waitUntil(() => element.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(await settled(element.whenControlsReady())).to.equal('rejected');
      element.mapStyle = LYRA_MAP_EMPTY_STYLE;
      await waitUntil(() => element.map !== undefined);
      expect(await settled(element.whenControlsReady(), 1000)).to.equal('resolved');
    });

    it('settles style readiness when a late style meets an engine without WebGL2', async () => {
      const { element } = await attach(el => { el.initialization = 'eager'; el.mapStyle = undefined; });
      await waitUntil(() => element.shadowRoot!.querySelector('[part="error"]') !== null);
      const restoreNoWebgl2 = installWebgl2Stub(null);
      try {
        element.mapStyle = LYRA_MAP_EMPTY_STYLE;
        await element.updateComplete;
        expect(await settled(element.whenStyleReady())).to.equal('rejected');
        expect(await settled(element.whenControlsReady())).to.equal('rejected');
      } finally {
        restoreNoWebgl2();
      }
    });

    it('forgets the loaded engine module on a genuine disconnect', async () => {
      const { element } = await mount();
      element.remove();
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(element['session']['library']).to.equal(undefined);
    });
  });

  describe('direction changes', () => {
    it('re-measures avoidance when the host or an ancestor changes direction', async () => {
      const obstacle = document.createElement('div');
      const { element, wrapper } = await mount(el => { el.controlsAvoid = [obstacle]; el.anchorAvoid = [obstacle]; });
      wrapper.append(obstacle);
      const refreshes: string[] = [];
      for (const key of ['controlsAvoidance', 'anchorAvoidance'] as const) {
        const avoidance = element['session'].anchors[key] as { refresh(): void };
        const refresh = avoidance.refresh.bind(avoidance);
        avoidance.refresh = () => { refreshes.push(key); refresh(); };
      }
      element.setAttribute('dir', 'rtl');
      await element.updateComplete;
      expect(refreshes).to.include.members(['controlsAvoidance', 'anchorAvoidance']);
      refreshes.length = 0;
      element.removeAttribute('dir');
      await element.updateComplete;
      refreshes.length = 0;
      wrapper.dir = 'rtl';
      await waitUntil(() => refreshes.includes('controlsAvoidance'), 'an inherited direction change re-measures');
    });
  });

  describe('coordinate menu', () => {
    const open = (peer: HardeningMap) =>
      peer.fire('contextmenu', { originalEvent: new MouseEvent('contextmenu', { cancelable: true }), point: { x: 2, y: 3 }, lngLat: { lng: 8, lat: 4 } });
    const menu = (element: LyraMap) => element.shadowRoot!.querySelector<HTMLElement & { open: boolean }>('[data-coordinate-menu]');

    it('keeps its private menu events inside the map and forwards strings', async () => {
      const { element, peer, wrapper } = await mount(el => {
        el.coordinateMenu = true;
        el.strings = { menuLabel: 'Coordinate actions' } as never;
      });
      const leaked: string[] = [];
      for (const type of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide', 'lr-select']) {
        wrapper.addEventListener(type, () => { leaked.push(type); });
      }
      open(peer);
      await waitUntil(() => !!menu(element)?.open, 'the coordinate menu opens', { timeout: 5000 });
      expect(leaked).to.deep.equal([]);
      const dropdown = menu(element)!.shadowRoot!.querySelector('lr-dropdown') as HTMLElement & { accessibleLabel?: string };
      expect(dropdown.accessibleLabel).to.equal('Coordinate actions');
      await (menu(element) as unknown as { hide(): Promise<void> }).hide();
      await waitUntil(() => menu(element) === null);
      expect(leaked).to.deep.equal([]);
    });

    it('dismisses a target whose menu could not open', async () => {
      const { element, peer } = await mount(el => { el.coordinateMenu = true; });
      open(peer);
      await waitUntil(() => !!menu(element)?.open, 'the coordinate menu opens', { timeout: 5000 });
      await (menu(element) as unknown as { hide(): Promise<void> }).hide();
      await waitUntil(() => menu(element) === null);
      const prototype = customElements.get('lr-context-menu')!.prototype as { showAt: (...args: unknown[]) => void };
      const showAt = Object.getOwnPropertyDescriptor(prototype, 'showAt')!;
      Object.defineProperty(prototype, 'showAt', { configurable: true, writable: true, value() { throw new Error('Menu unavailable'); } });
      try {
        open(peer);
        // wait-reason: asserting no menu stays mounted after a failed open, which emits no event
        await new Promise(resolve => setTimeout(resolve, 100));
        await element.updateComplete;
        expect(menu(element) === null).to.equal(true);
      } finally {
        Object.defineProperty(prototype, 'showAt', showAt);
      }
    });
  });

  it('keeps label paint caches in step with native label layer replacement', async () => {
    const data = [{ sourceId: 'pts', geojson: POINTS, label: { field: 'name' } }];
    const { element } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' } as never;
      el.dataLayers = data as never;
    });
    await waitUntil(() => (element['session'].layers['appliedGeoLabels'] as Map<string, string>).size > 0);
    const paint = element['session'].paint;
    paint.withMapPaintBatch(() => paint['refreshThemePaintBatch']());
    const cache = (element['session'].paint['mapPaintBatch'] as unknown as { values: Map<string, { id: string }> }).values;
    const labelEntries = () => [...cache.values()].filter(entry => entry.id.endsWith('-label'));
    expect(labelEntries().length).to.be.greaterThan(0);
    element.dataLayers = [{ sourceId: 'pts', geojson: POINTS }] as never;
    await element.updateComplete;
    await waitUntil(() => (element['session'].layers['appliedGeoLabels'] as Map<string, string>).size === 0);
    expect(labelEntries()).to.deep.equal([]);
  });

  it('clamps the choropleth fill opacity token into [0, 1] and reads percentages', async () => {
    const { element } = await attach();
    const sync = () => {
      element['session'].paint['paintThemeKey'] = undefined;
      element['session'].paint['syncPaintTheme']();
      return element['session'].paint['fillOpacity'];
    };
    element.style.setProperty('--lr-map-choropleth-fill-opacity', '1.5');
    expect(sync()).to.equal(1);
    element.style.setProperty('--lr-map-choropleth-fill-opacity', '-0.2');
    expect(sync()).to.equal(0);
    element.style.setProperty('--lr-map-choropleth-fill-opacity', '50%');
    expect(sync()).to.equal(0.5);
  });

  it('restores a URL camera without making it the assigned center', async () => {
    const originalUrl = location.href, originalState: unknown = history.state;
    try {
      history.replaceState(null, '', '#camera=5/2/1/0/0');
      const { element, peer } = await mount(el => { el.hash = 'camera'; el.center = [10, 20]; });
      await waitUntil(() => element.center[0] === 1 && element.center[1] === 2, 'the URL camera is reflected');
      element.center = [10, 20];
      await element.updateComplete;
      expect(peer.center).to.deep.equal({ lng: 1, lat: 2 });
    } finally {
      fixtureCleanup();
      history.replaceState(originalState, '', originalUrl);
    }
  });

  it('ignores a cluster expansion zoom that resolves after interaction is blocked', async () => {
    const { element, peer } = await mount(el => {
      el.dataLayers = [{ sourceId: 'pins', geojson: POINTS, cluster: { zoomOnClick: true } }] as never;
    });
    await waitUntil(() => element['session'].layers.sourceIds.has('pins'));
    const id = element['session'].layers.sourceIds.get('pins')!;
    let resolve!: (zoom: number) => void;
    (peer.getSource(id) as unknown as { getClusterExpansionZoom: () => Promise<number> }).getClusterExpansionZoom =
      () => new Promise<number>(done => { resolve = done; });
    element['session'].camera['zoomIntoCluster']('pins',
      { type: 'Feature', properties: { cluster_id: 3 }, geometry: { type: 'Point', coordinates: [1, 2] } });
    const before = peer.commands.length;
    element.setAttribute('disabled', '');
    resolve(9);
    await new Promise(done => setTimeout(done, 20));
    expect(peer.commands.length).to.equal(before);
  });

  describe('drawing lifecycle', () => {
    it('clears the drawing issue with the engine and cancels pending progress speech after a session', async () => {
      const { element } = await mount();
      element['session'].view.drawingIssue = 'inactive';
      element['session'].engine['disposeMap'](false);
      expect(element['session'].view.drawingIssue).to.equal(undefined);
      const cancelled: number[] = [];
      const announcers = element['session'].drawing['announcers'] as { cancel(): void }[];
      announcers.forEach((announcer, index) => { announcer.cancel = () => { cancelled.push(index); }; });
      element['session'].drawing['progressState'] = ['2', '[]'];
      element['session'].drawing['announceProgress']();
      expect(cancelled).to.deep.equal([0, 1]);
    });

    it('rebinds drawing announcer timers on adoption and releases them in a viewless document', async () => {
      const { element } = await mount();
      const [first] = element['session'].drawing.announcers;
      const frame = document.createElement('iframe');
      document.body.append(frame);
      try {
        const frameWindow = frame.contentWindow!;
        const frameDoc = frame.contentDocument!;
        let frameTimers = 0;
        const originalSetTimeout = frameWindow.setTimeout.bind(frameWindow);
        frameWindow.setTimeout = ((...args: Parameters<typeof window.setTimeout>) => {
          frameTimers += 1;
          return originalSetTimeout(...args);
        }) as typeof window.setTimeout;

        frameDoc.adoptNode(element);
        first!.announce('2 vertices');
        expect(frameTimers).to.equal(1);
        first!.cancel();

        const viewless = document.implementation.createHTMLDocument('viewless');
        viewless.adoptNode(element);
        first!.announce('3 vertices');
        expect(frameTimers).to.equal(1);
        first!.cancel();
      } finally {
        first!.cancel();
        frame.remove();
      }
    });
  });

  it('restores the recorded camera padding when the engine rejects it', async () => {
    const { element, peer } = await mount();
    peer.paddingError = true;
    element.cameraPadding = { top: 10, right: 0, bottom: 0, left: 0 };
    await element.updateComplete;
    expect(element['session'].camera['appliedPadding']).to.deep.equal({ top: 0, right: 0, bottom: 0, left: 0 });
  });

  describe('template whitespace', () => {
    const own = (element: LyraMap) => (text: Text) => text.getRootNode() !== element.shadowRoot;

    it('renders no formatting text under an inherited preserving white-space', async () => {
      const pending = await fixture<HTMLDivElement>(html`<div style="white-space:pre;width:320px;height:240px"></div>`);
      const loading = document.createElement('lr-map') as LyraMap;
      (loading as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => new Promise(() => {});
      pending.append(loading);
      await loading.updateComplete;
      expect(renderedTemplateWhitespace(loading.shadowRoot!, { allow: own(loading) })).to.deep.equal([]);

      const { element, wrapper } = await attach(el => { el.initialization = 'interaction'; });
      wrapper.style.whiteSpace = 'pre';
      await waitUntil(() => element.shadowRoot!.querySelector('[part="initialization-placeholder"]') !== null);
      expect(renderedTemplateWhitespace(element.shadowRoot!, { allow: own(element) })).to.deep.equal([]);

      const mounted = await mount(el => {
        el.legend = Array.from({ length: 101 }, (_, index) => ({ color: 'red', label: `Row ${index}` }));
      });
      mounted.wrapper.style.whiteSpace = 'pre';
      await mounted.element.updateComplete;
      expect(mounted.element.shadowRoot!.querySelector('[part="legend-limit"]') === null).to.equal(false);
      expect(renderedTemplateWhitespace(mounted.element.shadowRoot!, { allow: own(mounted.element) })).to.deep.equal([]);
    });

    it('renders no blank line around column-flow derived legend rows', async () => {
      const { element, wrapper } = await mount(el => {
        el.choroplethLegend = true;
        el.legendFlow = 'column';
        el.choropleth = { sourceId: 'regions', geojson: POINTS, field: 'value', stops: [[0, 'red'], [50, 'green'], [100, 'blue']],
          interpolation: 'step' } as unknown as LyraMap['choropleth'];
      });
      wrapper.style.whiteSpace = 'pre';
      await element.updateComplete;
      const list = element.shadowRoot!.querySelector<HTMLElement>('[part="legend-derived"]')!;
      expect([getComputedStyle(list).display, list.children.length > 1]).to.deep.equal(['block', true]);
      expect(renderedTemplateWhitespace(element.shadowRoot!, { allow: own(element) })).to.deep.equal([]);
    });
  });
});
