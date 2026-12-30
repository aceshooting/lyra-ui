import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-geojson-viewer.js';
import { LyraMap } from '../../media/map/map.class.js';
import type { LyraGeoJsonViewer } from './geojson-viewer.class.js';
import { Map as NativeMap, getWorkerUrl, setWorkerUrl } from 'maplibre-gl';
import { requireWebgl2 } from '../../../../test/webgl2.js';

const documentUrl = 'https://example.test/native-preview.geojson';
const geojson = { type: 'FeatureCollection', features: [
  { type: 'Feature', id: 7, geometry: { type: 'Point', coordinates: [0, 0] }, properties: { name: 'Place' } },
] };

it('uses the admitted native MapLibre peer for its nested map', async () => {
  expect(customElements.get('lr-map') === undefined).equal(true);
  const originalFetch = window.fetch;
  const OriginalObserver = window.IntersectionObserver;
  // Keep map construction visibility-gated while the public engine selection is inspected.
  window.IntersectionObserver = class extends OriginalObserver { override observe(): void {} };
  let fetches = 0;
  window.fetch = (input, options) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url === documentUrl) { fetches++; return Promise.resolve(new Response(JSON.stringify(geojson))); }
    return originalFetch.call(window, input, options);
  };
  let viewer: LyraGeoJsonViewer | undefined;
  try {
    viewer = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer name="Native GeoJSON preview" src=${documentUrl}></lr-geojson-viewer>`);
    await waitUntil(() => viewer!.shadowRoot!.querySelector('lr-map') !== null, 'native peer preflight did not admit the valid document', { timeout: 3_000 });
    const child = viewer.shadowRoot!.querySelector<LyraMap>('lr-map');
    if (!child) throw new Error('Missing admitted GeoJSON map');
    expect(customElements.get('lr-map')).equal(LyraMap);
    expect(await LyraMap.preload('maplibre')).equal(true);
    expect(fetches).equal(1);
    expect(viewer.shadowRoot!.querySelector('[part="metadata"]')?.textContent).contain('Place');
    expect(viewer.shadowRoot!.querySelectorAll('[part="missing-library"]').length).equal(0);
    expect(child.dataLayers.length).equal(1);
    expect(child.dataLayers[0]?.sourceId).equal('lr-geojson');
    expect(child.engine).equal('maplibre');
  } finally {
    viewer?.remove();
    window.fetch = originalFetch;
    window.IntersectionObserver = OriginalObserver;
  }
});

it('renders admitted GeoJSON through a real native MapLibre map and module worker', async function () {
  requireWebgl2.call(this);
  const originalFetch = window.fetch;
  const previousWorkerUrl = getWorkerUrl();
  // Source tests serve the installed peer's matching self-contained worker asset directly.
  setWorkerUrl(new URL('../../../../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href);
  let fetches = 0;
  window.fetch = (input, options) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url === documentUrl) { fetches++; return Promise.resolve(new Response(JSON.stringify(geojson))); }
    return originalFetch.call(window, input, options);
  };
  let viewer: LyraGeoJsonViewer | undefined;
  try {
    viewer = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer name="Native worker preview" src=${documentUrl}
      style="display:block;inline-size:640px"></lr-geojson-viewer>`);
    await waitUntil(() => viewer!.shadowRoot!.querySelector<LyraMap>('lr-map')?.map !== undefined,
      'the actual native map did not construct', { timeout: 5_000 });
    const child = viewer.shadowRoot!.querySelector<LyraMap>('lr-map');
    if (!child) throw new Error('Missing native preview map');
    const peer = child.map;
    if (!(peer instanceof NativeMap)) throw new Error('The viewer did not construct the actual native peer');
    await waitUntil(() => peer.loaded() && peer.queryRenderedFeatures().some(feature => feature.id === 7),
      'the native worker did not render the admitted GeoJSON feature', { timeout: 5_000 });
    const rendered = peer.queryRenderedFeatures().find(feature => feature.id === 7);
    expect(child.engine).equal('maplibre');
    expect(rendered?.properties['name']).equal('Place');
    expect(peer.getCanvas().getContext('webgl2') !== null).equal(true);
    expect(viewer.shadowRoot!.querySelectorAll('[part="missing-library"], [part="error"]').length).equal(0);
    expect(fetches).equal(1);
  } finally {
    viewer?.remove();
    window.fetch = originalFetch;
    setWorkerUrl(previousWorkerUrl);
  }
});

describe('new data in a map that has started', () => {
  const previousWorkerUrl = getWorkerUrl();
  before(function () {
    requireWebgl2.call(this);
    setWorkerUrl(new URL('../../../../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href);
  });
  after(() => setWorkerUrl(previousWorkerUrl));
  const empty = (): unknown => ({ type: 'FeatureCollection', features: [] });
  const place = (lng: number): unknown => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lng, 40] }, properties: {} });
  const open = (data: unknown): Promise<LyraGeoJsonViewer> =>
    fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer .data=${data} style="display:block;inline-size:640px"></lr-geojson-viewer>`);
  const mapOf = (viewer: LyraGeoJsonViewer): LyraMap | null => viewer.shadowRoot!.querySelector<LyraMap>('lr-map');
  const nativeOf = async (viewer: LyraGeoJsonViewer): Promise<NativeMap> => {
    await waitUntil(() => mapOf(viewer)?.map !== undefined, 'the map did not start', { timeout: 5_000 });
    return mapOf(viewer)!.map as unknown as NativeMap;
  };

  it('returns to the whole world for data without a place', async () => {
    const viewer = await open(empty());
    const native = await nativeOf(viewer);
    const lng = (): number => Math.round(native.getCenter().lng);
    const zoom = native.getZoom();
    viewer.data = place(100);
    await waitUntil(() => lng() === 100, 'the map did not move to the place', { timeout: 5_000 });
    expect(native.getZoom()).to.be.greaterThan(zoom);
    viewer.data = empty();
    await waitUntil(() => lng() === 0, 'the map kept the old view', { timeout: 5_000 });
    expect(native.getZoom()).to.be.closeTo(zoom, 0.01);
    expect(mapOf(viewer)?.map === (native as unknown)).to.equal(true);
  });

  const withoutWebgl = async (run: () => Promise<void>): Promise<void> => {
    const original = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')!;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      value(this: HTMLCanvasElement, type: string, ...rest: unknown[]): unknown {
        return type === 'webgl2' ? null : Reflect.apply(original.value as (...values: unknown[]) => unknown, this, [type, ...rest]);
      },
    });
    try {
      await run();
    } finally {
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', original);
    }
  };
  const errorOf = (viewer: LyraGeoJsonViewer): Element | null | undefined => mapOf(viewer)?.shadowRoot?.querySelector('[part="error"]');
  const openFailed = async (): Promise<LyraGeoJsonViewer> => {
    let viewer: LyraGeoJsonViewer;
    await withoutWebgl(async () => {
      viewer = await open(place(1));
      await waitUntil(() => Boolean(errorOf(viewer)), 'the map did not fail', { timeout: 5_000 });
    });
    return viewer!;
  };
  type Updating = { scheduleUpdate(): void | Promise<unknown> };
  /** Holds back each update of `target` for which `held` answers true, until the returned call. */
  const holdUpdates = <T extends object>(target: T, held: (host: T) => boolean): (() => void) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const original = (target as unknown as Updating).scheduleUpdate;
    Object.defineProperty(target, 'scheduleUpdate', {
      configurable: true,
      value(this: T): void | Promise<unknown> {
        return held(this) ? gate.then(() => original.call(this as unknown as Updating)) : original.call(this as unknown as Updating);
      },
    });
    return () => { Reflect.deleteProperty(target, 'scheduleUpdate'); release(); };
  };

  it('starts a new map when the former one could not start', async () => {
    const viewer = await openFailed();
    viewer.data = place(2);
    await nativeOf(viewer);
    expect(errorOf(viewer) === null).to.equal(true);
  });

  it('starts a new map for data that arrives before the failed map draws its error', async () => {
    const failed = (map: LyraMap | null): boolean =>
      (map as unknown as { session?: { engine: { initializationFailedControls: boolean } } } | null)?.session?.engine.initializationFailedControls === true;
    const release = holdUpdates(LyraMap.prototype, failed);
    try {
      let viewer: LyraGeoJsonViewer;
      await withoutWebgl(async () => {
        viewer = await open(place(1));
        await waitUntil(() => failed(mapOf(viewer)), 'the map did not fail', { timeout: 5_000 });
      });
      expect(Boolean(errorOf(viewer!))).to.equal(false);
      viewer!.data = place(2);
      await nativeOf(viewer!);
    } finally {
      release();
    }
  });

  it('starts a new map when the viewer draws no loading state in between', async () => {
    const viewer = await openFailed();
    const state = (): string => (viewer as unknown as { loadState: { kind: string } }).loadState.kind;
    let waiting = false;
    const release = holdUpdates(viewer, () => {
      if (state() !== 'loading') return false;
      waiting = true;
      return true;
    });
    try {
      viewer.data = place(2);
      await waitUntil(() => waiting && state() === 'loaded', 'the load did not end');
      expect(Boolean(errorOf(viewer)), 'the former map is still on the page').to.equal(true);
    } finally {
      release();
    }
    await nativeOf(viewer);
    expect(errorOf(viewer) === null).to.equal(true);
  });
});
