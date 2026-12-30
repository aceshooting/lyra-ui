import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';
import '../../lr-geojson-viewer.js';
import '../../lr-map.js';
import type { LyraMap } from '../../media/map/map.class.js';
import type { LyraGeoJsonViewer } from './geojson-viewer.class.js';

const FEATURES = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-122.42, 37.77] }, properties: { name: 'Depot' } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-122.5, 37.8] }, properties: null },
  ],
};
const FETCHED = { type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { name: 'Fetched' } };
const INVALID = 'This file is not valid GeoJSON.';
const TOO_LARGE = 'This document is too large to preview.';

const OriginalObserver = window.IntersectionObserver;
const originalFetch = window.fetch;
let fetches = 0;

beforeEach(() => {
  // Keep the nested map visibility-gated: these tests cover admission, not map construction.
  window.IntersectionObserver = class extends OriginalObserver { override observe(): void {} };
  fetches = 0;
  window.fetch = (() => {
    fetches++;
    return Promise.resolve(new Response(JSON.stringify(FETCHED)));
  }) as typeof window.fetch;
});

afterEach(() => {
  window.IntersectionObserver = OriginalObserver;
  window.fetch = originalFetch;
});

const part = (el: LyraGeoJsonViewer, name: string): Element | null => el.shadowRoot!.querySelector(`[part="${name}"]`);

async function settled(el: LyraGeoJsonViewer): Promise<void> {
  await waitUntil(() => part(el, 'status') !== null || part(el, 'error') !== null || part(el, 'missing-library') !== null, 'viewer never settled', { timeout: 4000 });
}

async function withData(data: unknown, src = ''): Promise<LyraGeoJsonViewer> {
  const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer src=${src} .data=${data}></lr-geojson-viewer>`);
  await settled(el);
  return el;
}

async function rejection(data: unknown): Promise<string | null | undefined> {
  const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer></lr-geojson-viewer>`);
  const failure = oneEvent(el, 'lr-render-error');
  el.data = data;
  await failure;
  await el.updateComplete;
  return part(el, 'error')?.textContent;
}

describe('lr-geojson-viewer plain data', () => {
  it('renders a supplied FeatureCollection without fetching src and fires lr-load', async () => {
    const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer src="https://example.test/zones.geojson"></lr-geojson-viewer>`);
    await settled(el);
    expect(fetches).to.equal(1);
    const loaded = oneEvent(el, 'lr-load');
    el.data = FEATURES;
    await loaded;
    await waitUntil(() => part(el, 'metadata')?.textContent?.includes('Depot') === true);
    expect(part(el, 'status')!.textContent).to.include('2');
    expect(fetches).to.equal(1);
    const map = el.shadowRoot!.querySelector<LyraMap>('lr-map')!;
    expect(map.dataLayers[0]?.sourceId).to.equal('lr-geojson');
    const layer = map.dataLayers[0] as { geojson?: unknown } | undefined;
    expect(layer?.geojson === (FEATURES as unknown)).to.equal(false);
    el.src = 'https://example.test/other.geojson';
    await aTimeout(30);
    expect(fetches).to.equal(1);
    expect(part(el, 'metadata')!.textContent).to.include('Depot');
  });

  it('keeps the child data-layer identity stable on an unrelated viewer render', async () => {
    const features = Array.from({ length: 1000 }, (_, id) => ({
      type: 'Feature', id, geometry: { type: 'Point', coordinates: [0, 0] }, properties: {},
    }));
    const el = await withData({ type: 'FeatureCollection', features });
    expect(part(el, 'status') !== null).to.equal(true);
    const child = el.shadowRoot!.querySelector<LyraMap>('lr-map')!;
    await child.updateComplete;
    const before = child.dataLayers;
    expect(before[0]?.sourceId).to.equal('lr-geojson');
    el.name = 'Updated name';
    await el.updateComplete;
    expect(child.label).to.equal('Updated name');
    expect(el.shadowRoot!.querySelector('lr-map') === child).to.equal(true);
    expect(child.dataLayers === before).to.equal(true);
    expect(fetches).to.equal(0);
  });

  it('accepts a bare Feature and a bare geometry', async () => {
    const feature = await withData(FETCHED);
    expect(part(feature, 'metadata')!.textContent).to.include('Fetched');
    const geometry = await withData({ type: 'LineString', coordinates: [[0, 0], [1, 1]] });
    expect(part(geometry, 'metadata')!.textContent).to.include('LineString');
    expect(fetches).to.equal(0);
  });

  it('falls back to src once data is cleared, and supersedes an in-flight src load', async () => {
    let release!: (value: Response) => void;
    window.fetch = (() => {
      fetches++;
      return new Promise<Response>(resolve => { release = resolve; });
    }) as typeof window.fetch;
    const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer src="https://example.test/slow.geojson"></lr-geojson-viewer>`);
    await waitUntil(() => release !== undefined);
    el.data = FEATURES;
    await settled(el);
    release(new Response(JSON.stringify(FETCHED)));
    await aTimeout(30);
    expect(part(el, 'metadata')!.textContent).to.include('Depot');
    window.fetch = (() => {
      fetches++;
      return Promise.resolve(new Response(JSON.stringify(FETCHED)));
    }) as typeof window.fetch;
    el.data = null;
    await waitUntil(() => part(el, 'metadata')?.textContent?.includes('Fetched') === true, 'src did not resume', { timeout: 4000 });
    expect(fetches).to.equal(2);
  });

  it('rejects invalid shapes with the localized invalid-GeoJSON message', async () => {
    const cyclic: Record<string, unknown> = { type: 'Feature', geometry: null };
    cyclic['properties'] = { self: cyclic };
    const invalid: Array<[string, unknown]> = [
      ['non-GeoJSON object', { not: 'geojson' }],
      ['primitive', 'FeatureCollection'],
      ['array', [FETCHED]],
      ['unclosed ring', { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1]]] }],
      ['out-of-range position', { type: 'Point', coordinates: [200, 0] }],
      ['non-finite coordinate', { type: 'Point', coordinates: [Number.NaN, 0] }],
      ['undefined member', { type: 'Point', coordinates: [0, 0], extra: undefined }],
      ['function member', { type: 'Point', coordinates: [0, 0], extra: () => 1 }],
      ['cyclic graph', cyclic],
      ['shared object reference', (() => { const point = { type: 'Point', coordinates: [0, 0] }; return { type: 'GeometryCollection', geometries: [point, point] }; })()],
    ];
    for (const [description, value] of invalid) {
      expect(await rejection(value), description).to.equal(INVALID);
    }
  });

  it('resolves the data rejection message through a .strings override', async () => {
    const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer .strings=${{ geojsonViewInvalid: 'Fichier GeoJSON invalide.' }}></lr-geojson-viewer>`);
    const failure = oneEvent(el, 'lr-render-error');
    el.data = { not: 'geojson' };
    await failure;
    await el.updateComplete;
    expect(part(el, 'error')!.textContent).to.equal('Fichier GeoJSON invalide.');
  });

  it('applies the same position, node, and depth ceilings as fetched content', async () => {
    let nested: Record<string, unknown> = { type: 'Point', coordinates: [0, 0] };
    for (let depth = 0; depth < 66; depth++) nested = { type: 'GeometryCollection', geometries: [nested] };
    const oversized: Array<[string, unknown]> = [
      ['positions', { type: 'MultiPoint', coordinates: Array.from({ length: 10_001 }, (_, index) => [index % 180, 0]) }],
      ['nodes', { type: 'FeatureCollection', features: Array.from({ length: 50_001 }, () => ({ type: 'Feature', geometry: null, properties: null })) }],
      ['depth', nested],
      ['text', { type: 'Feature', geometry: null, properties: { note: 'x'.repeat(2 * 1024 * 1024 + 1) } }],
    ];
    for (const [description, value] of oversized) {
      expect(await rejection(value), description).to.equal(TOO_LARGE);
    }
  });

  it('snapshots the supplied object without mutating it', async () => {
    const data = structuredClone(FEATURES);
    const el = await withData(data);
    expect(Object.isFrozen(data)).to.equal(false);
    data.features[0]!.properties = { name: 'Mutated' };
    el.requestUpdate();
    await el.updateComplete;
    expect(part(el, 'metadata')!.textContent).to.include('Depot');
    expect(part(el, 'metadata')!.textContent).to.not.include('Mutated');
  });

  it('keeps supplied data across reconnection and is accessible', async () => {
    const el = await withData(FEATURES);
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await settled(el);
    expect(part(el, 'metadata')!.textContent).to.include('Depot');
    expect(fetches).to.equal(0);
    expect(part(el, 'status')).to.not.equal(null);
    await expect(el).to.be.accessible();
  });
});

describe('lr-geojson-viewer data admission and scroll bodies', () => {
  it('copies own members only and never serializes through an inherited toJSON()', async () => {
    const data = Object.assign(
      Object.create({ toJSON: () => ({ type: 'Point', coordinates: [3, 4] }) }) as Record<string, unknown>,
      { type: 'Point', coordinates: [1, 2] },
    );
    const el = await withData(data);
    const metadata = JSON.parse(part(el, 'metadata')!.textContent!) as { coordinates: number[] };
    expect(metadata.coordinates).to.deep.equal([1, 2]);
  });

  it('ignores a src write while data is set: no reload, no second lr-load, same map', async () => {
    const el = await withData(FEATURES);
    const map = el.shadowRoot!.querySelector('lr-map');
    let loads = 0;
    el.addEventListener('lr-load', () => loads++);
    el.src = 'https://example.test/ignored.geojson';
    await el.updateComplete;
    await aTimeout(30);
    expect([loads, fetches, el.shadowRoot!.querySelector('lr-map') === map]).to.deep.equal([0, 0, true]);
  });

  it('keeps viewer chrome out of search before a document has loaded', async () => {
    const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer></lr-geojson-viewer>`);
    const note = el.shadowRoot!.querySelector('.empty-note')!.textContent!.trim();
    expect(await el.search(note.split(' ')[0]!)).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="base"] [part="anchor-live-region"]') === null).to.equal(true);
  });

  it('draws the inset token ring on a keyboard-focused overflowing metadata body', async () => {
    const many = { type: 'FeatureCollection', features: Array.from({ length: 200 }, () => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: {} })) };
    const el = await withData(many);
    const metadata = part(el, 'metadata') as HTMLElement;
    await waitUntil(() => metadata.tabIndex === 0, 'metadata never became a scroll stop');
    await focusByKeyboard(metadata);
    const style = getComputedStyle(metadata);
    expect([el.shadowRoot!.activeElement === metadata, style.outlineStyle, parseFloat(style.outlineOffset) < 0]).to.deep.equal([true, 'solid', true]);
  });

  it('snapshots data synchronously on assignment and rejects own accessors without invoking them', async () => {
    const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer></lr-geojson-viewer>`);
    const live = structuredClone(FEATURES);
    el.data = live;
    // Mutate immediately before the next Lit update runs.
    live.features[0]!.properties = { name: 'AfterAssign' };
    await settled(el);
    expect(part(el, 'metadata')!.textContent).to.include('Depot');
    expect(part(el, 'metadata')!.textContent).to.not.include('AfterAssign');

    let objectGetterCalls = 0;
    const withObjectGetter: Record<string, unknown> = { type: 'Point' };
    Object.defineProperty(withObjectGetter, 'coordinates', {
      enumerable: true,
      get() { objectGetterCalls++; return [0, 0]; },
    });
    expect(await rejection(withObjectGetter)).to.equal(INVALID);
    expect(objectGetterCalls).to.equal(0);

    let arrayGetterCalls = 0;
    const coords: unknown[] = [0];
    Object.defineProperty(coords, '1', {
      enumerable: true,
      get() { arrayGetterCalls++; return 0; },
    });
    expect(await rejection({ type: 'Point', coordinates: coords })).to.equal(INVALID);
    expect(arrayGetterCalls).to.equal(0);
  });

  it('keeps pendingFitBounds null without MapLibre and clears fit state on disconnect', async () => {
    const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer></lr-geojson-viewer>`);
    el.forceMissingMaplibreForTesting = true;
    el.data = FEATURES;
    await settled(el);
    const internals = el as unknown as { pendingFitBounds: unknown; fitGeneration: number };
    expect(internals.pendingFitBounds).to.equal(null);

    const mapped = await withData(FEATURES);
    const mappedInternals = mapped as unknown as { pendingFitBounds: unknown; fitGeneration: number };
    mappedInternals.pendingFitBounds = { minLng: 0, maxLng: 1, minShiftedLng: 0, maxShiftedLng: 1, minLat: 0, maxLat: 1 };
    const beforeGen = mappedInternals.fitGeneration;
    mapped.remove();
    expect(mappedInternals.pendingFitBounds).to.equal(null);
    expect(mappedInternals.fitGeneration).to.equal(beforeGen + 1);
  });

  it('ends a jump asked of invalid data once src takes over again', async () => {
    const el = await withData(Number.NaN, 'https://example.test/zones.geojson');
    expect(part(el, 'error')?.textContent).to.equal(INVALID);
    const jump = el.scrollToAnchor({ kind: 'text-quote', quote: 'Fetched' });
    el.data = null;
    expect(await jump).to.equal(false);
    await waitUntil(() => part(el, 'metadata')?.textContent?.includes('Fetched') === true);
  });
});

describe('lr-geojson-viewer new data after data', () => {
  const place = (name: string, lng: number): unknown => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lng, 1] }, properties: { name } });

  it('keeps its map, frames the new data and reports each load', async function () {
    requireWebgl2.call(this); // a map that cannot start is replaced
    const el = await withData(place('One', 1));
    const map = el.shadowRoot!.querySelector<LyraMap>('lr-map')!;
    let loads = 0;
    let fits = 0;
    el.addEventListener('lr-load', () => { loads += 1; });
    map.fitBounds = () => { fits += 1; return true; };
    for (const [index, name] of ['Two', 'Three', 'Four'].entries()) {
      el.data = place(name, 10 * index);
      await waitUntil(() => part(el, 'metadata')?.textContent?.includes(name) === true, name);
      expect(el.shadowRoot!.querySelector('lr-map') === map, name).to.equal(true);
      expect(JSON.stringify(map.dataLayers), name).to.include(name);
      expect([loads, fits], name).to.deep.equal([index + 1, index + 1]);
    }
  });

  it('shows the error of invalid data instead of the map, then a new map', async () => {
    const el = await withData(place('One', 1));
    const map = el.shadowRoot!.querySelector('lr-map');
    el.data = { type: 'Point', coordinates: [200, 0] };
    await waitUntil(() => part(el, 'error')?.textContent === INVALID);
    expect(el.shadowRoot!.querySelectorAll('lr-map').length).to.equal(0);
    expect(part(el, 'base')!.getAttribute('role')).to.equal('region');
    el.data = place('Two', 2);
    await waitUntil(() => part(el, 'metadata')?.textContent?.includes('Two') === true);
    expect(el.shadowRoot!.querySelector('lr-map') === map).to.equal(false);
  });

  it('drops data that is replaced in the same task, and leaves the map for src', async () => {
    const el = await withData(place('One', 1));
    el.data = place('Two', 2);
    el.data = place('Three', 3);
    await waitUntil(() => part(el, 'metadata')?.textContent?.includes('Three') === true);
    el.data = place('Four', 4);
    el.data = null;
    el.src = 'https://example.test/zones.geojson';
    await waitUntil(() => part(el, 'metadata')?.textContent?.includes('Fetched') === true);
    expect(part(el, 'metadata')!.textContent).to.not.include('Four');
  });
});
