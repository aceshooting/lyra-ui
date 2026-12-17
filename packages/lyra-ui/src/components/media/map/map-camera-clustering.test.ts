import { fixture, fixtureCleanup, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-map.js';
import { loadMapDataLayerRuntime } from './map-feature-loader.js';
import '../../../translations/ar.js';
import '../../../translations/fr.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';
import { type LyraMap, LOCAL_STYLE, dataLayerResourceId } from '../../../../test/map-fixtures.js';
import { connectedMapWithoutMaplibre } from '../../../../test/map-fixtures.js';

// The private paint seams below run synchronously, so the on-demand projection runtime loads first.
before(() => loadMapDataLayerRuntime());

// MapLibre owns WebGL contexts and workers outside the fixture's DOM subtree. Clearing fixtures
// after every test exercises the component's disconnect cleanup before the next map is mounted.
afterEach(() => fixtureCleanup());

// `maxBounds` regression coverage. Both halves below shipped broken in 11.2.0 and were reported
// together because the first was the only thing hiding the second.
//
// 1. `maxBounds` is `attribute: false`, so a property binding is the only way to set it -- which
//    means its one and only appearance in `changed` is the FIRST update. <lr-map engine="maplibre"> builds its peer
//    asynchronously (a lazy `import('maplibre-gl')` plus WebGL init), so `this._map` is still
//    undefined then. `updated()`'s `&& this._map` guard short-circuited, the property never
//    changed again, and it was never retried: a documented property that read back as set and did
//    nothing, permanently, with no warning.
// 2. The guard reads the camera back AFTER `setMaxBounds()` to catch a non-finite zoom. At the
//    conditions its own warning text names (sub-1 fractional zooms in wide containers) maplibre-gl
//    6.x does not return a broken camera -- it THROWS, so the readback line is never reached and,
//    with no try/catch, the exception escapes `updated()` into the consumer's render cycle.
it('applies a declaratively-set maxBounds once the map exists, not only on a later change', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  // Set before the peer can possibly have loaded: this is the normal path for an `attribute:
  // false` property, not an edge case.
  el.maxBounds = [
    [-10, -10],
    [10, 10],
  ];
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });

  const applied = (el.map as unknown as { getMaxBounds?: () => unknown }).getMaxBounds?.();
  expect(applied, 'maxBounds never reached the peer').to.not.equal(null);
  expect(applied, 'maxBounds never reached the peer').to.not.equal(undefined);
});

async function captureMaxBoundsWarnings(run: () => Promise<void>): Promise<string[]> {
  const key = 'lyra-map-max-bounds-rejected';
  const store = (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
  const wasWarned = store?.has(key);
  store?.delete(key);
  const warnings: string[] = [];
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    if (typeof args[0] === 'string' && args[0].startsWith('<lr-map>: maxBounds left maplibre-gl')) {
      warnings.push(args[0]);
    } else originalWarn.apply(console, args);
  };
  try {
    await run();
  } finally {
    console.warn = originalWarn;
    if (wasWarned) store?.add(key);
    else store?.delete(key);
  }
  return warnings;
}

it('routes a throwing setMaxBounds into the same revert-and-warn path as a non-finite camera', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });

  const zoomBefore = el.map!.getZoom();
  const calls: unknown[] = [];
  (el.map as unknown as { setMaxBounds: (b: unknown) => unknown }).setMaxBounds = (bounds) => {
    calls.push(bounds);
    // Exactly what maplibre-gl 6.x does at a sub-1 fractional zoom in a wide container.
    if (bounds !== null) throw new TypeError("Cannot read properties of null (reading '0')");
    return el.map;
  };

  // Must not escape into the consumer's render cycle.
  const warnings = await captureMaxBoundsWarnings(async () => {
    el.maxBounds = [
      [-180, -85],
      [180, 85],
    ];
    await el.updateComplete;
  });
  expect(warnings.length, 'the reverted constraint emits its diagnostic').to.equal(1);

  expect(calls.length, 'the throw must be followed by a revert').to.be.at.least(2);
  expect(calls[calls.length - 1], 'the constraint must be dropped after a throw').to.equal(null);
  expect(Number.isFinite(el.map!.getZoom()), 'the camera must survive').to.be.true;
  expect(el.map!.getZoom()).to.be.closeTo(zoomBefore, 0.001);
});

it('restores the saved camera even when dropping rejected maxBounds also throws', async () => {
  const { el } = await connectedMapWithoutMaplibre();
  const boundsCalls: unknown[] = [];
  const centers: unknown[] = [];
  const zooms: number[] = [];
  const map = {
    getZoom: () => 3,
    getCenter: () => ({ lng: 1, lat: 2 }),
    setMaxBounds: (bounds: unknown): never => {
      boundsCalls.push(bounds);
      throw new Error('peer constraint mutation failed');
    },
    setZoom: (zoom: number) => { zooms.push(zoom); },
    setCenter: (center: unknown) => { centers.push(center); },
    remove(): void {},
  };
  (el as unknown as { _map: unknown })._map = map;
  const warnings = await captureMaxBoundsWarnings(async () => {
    el.maxBounds = [[-10, -10], [10, 10]];
    await el.updateComplete;
  });
  expect(boundsCalls).to.deep.equal([[[-10, -10], [10, 10]], null]);
  expect(zooms).to.deep.equal([3]);
  expect(centers).to.deep.equal([[1, 2]]);
  expect(warnings.length).to.equal(1);
  expect((el.map as unknown) === map).to.equal(true);
});

it('contains failures from both defensive camera snapshot reads', async () => {
  const failures: string[] = [];
  const revertCalls: Record<'getZoom' | 'getCenter', unknown[]> = {
    getZoom: [],
    getCenter: [],
  };

  const warnings = await captureMaxBoundsWarnings(async () => {
    for (const throwingRead of ['getZoom', 'getCenter'] as const) {
      const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
      el.maxBounds = [[-10, -10], [10, 10]];
      await el.updateComplete;
      const calls = revertCalls[throwingRead];
      const stub = {
        getZoom: () => {
          if (throwingRead === 'getZoom') throw new Error('getZoom snapshot failed');
          return 3;
        },
        getCenter: () => {
          if (throwingRead === 'getCenter') throw new Error('getCenter snapshot failed');
          return { lng: 1, lat: 2 };
        },
        setMaxBounds: (bounds: unknown) => calls.push(bounds),
        setZoom: () => {},
        setCenter: () => {},
      };
      const privateMap = el as unknown as { _map: unknown; applyMaxBounds(): void };
      privateMap._map = stub;
      try {
        privateMap.applyMaxBounds();
      } catch (error) {
        failures.push(`${throwingRead}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  });
  expect(warnings.length, 'the shared diagnostic is deduplicated across both reads').to.equal(1);

  expect(
    failures,
    'camera reads stay inside the same defensive boundary as setMaxBounds'
  ).to.deep.equal([]);
  expect(revertCalls.getZoom, 'a failed zoom snapshot drops the constraint').to.deep.equal([null]);
  expect(revertCalls.getCenter, 'a failed center snapshot drops the constraint').to.deep.equal([
    null,
  ]);
});

// ---------------------------------------------------------------------------
// Marker clustering and the heatmap layer kind. Both are strictly additive: an entry that sets
// neither `cluster` nor `kind` must still emit exactly today's unclustered fill/line/circle split,
// which the first test below pins.
// ---------------------------------------------------------------------------
describe('dataLayers clustering and heatmap', () => {
  interface StubLayer {
    id: string;
    type: string;
    source: string;
    filter?: unknown;
    paint?: Record<string, unknown>;
    layout?: Record<string, unknown>;
  }

  /**
   * Stands in for the maplibre instance, exactly as the choropleth interpolation suite above does:
   * applyDataLayers() only needs the handful of methods it calls, and this keeps the assertions on
   * the emitted source options and layer specs rather than on a real GL context (so these run on
   * every engine, WebGL2 or not). `setPaintProperty` deliberately throws for an unknown layer --
   * the real peer fires an error event there, which is exactly the regression a theme repaint that
   * assumes fill/line/circle would cause for a heatmap or cluster entry.
   */
  function stubMaplibreMap(el: LyraMap, options: { glyphs?: string } = {}) {
    const sources = new Map<string, Record<string, unknown>>();
    const layers = new Map<string, StubLayer>();
    const images = new Map<string, ImageData>();
    const map = {
      hasImage: (id: string) => images.has(id),
      addImage: (id: string, image: ImageData) => { images.set(id, image); },
      updateImage: (id: string, image: ImageData) => { images.set(id, image); },
      removeImage: (id: string) => { images.delete(id); },
      getSource: (id: string) =>
        sources.has(id)
          ? {
              setData: (data: unknown) => {
                sources.get(id)!['data'] = data;
              },
            }
          : undefined,
      addSource: (id: string, source: Record<string, unknown>) => {
        if (sources.has(id)) throw new Error('duplicate source id');
        sources.set(id, { ...source });
      },
      removeSource: (id: string) => {
        sources.delete(id);
      },
      getLayer: (id: string) => layers.get(id),
      addLayer: (layer: StubLayer) => {
        layers.set(layer.id, { ...layer });
      },
      removeLayer: (id: string) => {
        layers.delete(id);
      },
      setPaintProperty: (layerId: string, name: string, value: unknown) => {
        const layer = layers.get(layerId);
        if (!layer) throw new Error(`setPaintProperty on missing layer ${layerId}`);
        layer.paint = { ...(layer.paint ?? {}), [name]: value };
      },
      getStyle: () => ({ layers: [], ...(options.glyphs ? { glyphs: options.glyphs } : {}) }),
    };
    (el as unknown as { _map: unknown })._map = map;
    (el as unknown as { _styleLoaded: boolean })._styleLoaded = true;
    return { sources, layers, images };
  }

  const POINTS = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        id: 1,
        geometry: { type: 'Point', coordinates: [0, 0] },
        properties: { magnitude: 3 },
      },
      {
        type: 'Feature',
        id: 2,
        geometry: { type: 'Point', coordinates: [0.01, 0.01] },
        properties: { magnitude: 9 },
      },
    ],
  };

  const entry = (extra: Record<string, unknown>) =>
    [{ sourceId: 'pins', geojson: POINTS, ...extra }] as unknown as LyraMap['dataLayers'];

  it('skips color resolution for unused data-layer stops and fallbacks', async () => {
    const { el } = await connectedMapWithoutMaplibre();
    stubMaplibreMap(el);
    el.dataLayers = [
      { sourceId: 'plain', geojson: POINTS, strokeColor: 'red',
        line: { stops: [[0, 'var(--lr-color-success)'], [1, 'var(--lr-color-warning)']] },
        point: { colors: [['one', 'var(--lr-color-danger)']] } },
      { sourceId: 'cluster', geojson: POINTS, color: 'var(--lr-color-success)',
        cluster: { colorSteps: [[0, 'red']] } },
      { sourceId: 'heatmap', geojson: POINTS, kind: 'heatmap', heatmap: { stops: [[1, 'red']] } },
      { sourceId: 'default-ramp', geojson: POINTS, kind: 'heatmap', heatmap: { stops: [[0, 'red']] } },
    ] as unknown as LyraMap['dataLayers'];
    await el.updateComplete;

    const paint = el as unknown as {
      canonicalDataLayers: readonly { sourceId: string; cluster?: unknown }[];
      lineColor(layer: unknown): string | unknown[];
      paintPoints(sourceId: string, layer: unknown): void;
      clusterColorExpression(layer: unknown, cluster: unknown): string | unknown[];
      heatmapColorExpression(layer: unknown): unknown[];
    };
    const byId = (id: string) => paint.canonicalDataLayers.find((layer) => layer.sourceId === id)!;
    const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'getComputedStyle');
    const originalGetComputedStyle = window.getComputedStyle.bind(window);
    let colorResolutions = 0;
    Object.defineProperty(window, 'getComputedStyle', {
      configurable: true,
      value: (element: Element, pseudo?: string | null) => {
        if (element === el) colorResolutions += 1;
        return originalGetComputedStyle(element, pseudo);
      },
    });
    try {
      const plain = byId('plain');
      expect(paint.lineColor(plain)).to.equal('red');
      paint.paintPoints(dataLayerResourceId(el, 'plain'), plain);
      expect(colorResolutions, 'absent fields leave line and point stops unresolved').to.equal(0);

      const cluster = byId('cluster');
      expect(paint.clusterColorExpression(cluster, cluster.cluster)).to.deep.equal([
        'step', ['get', 'point_count'], 'red', 0, 'red',
      ]);
      expect(colorResolutions, 'cluster steps do not read the unused fallback').to.equal(0);

      expect(paint.heatmapColorExpression(byId('heatmap'))).to.deep.equal([
        'interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0, 0, 0, 0)', 1, 'red',
      ]);
      expect(colorResolutions, 'a usable authored heatmap ramp skips default tokens').to.equal(0);

      expect(paint.heatmapColorExpression(byId('default-ramp')).length).to.be.greaterThan(6);
      expect(colorResolutions, 'the previously resolved default ramp reuses its cached colors').to.equal(0);
    } finally {
      if (originalDescriptor) Object.defineProperty(window, 'getComputedStyle', originalDescriptor);
      else delete (window as unknown as { getComputedStyle?: typeof getComputedStyle }).getComputedStyle;
    }
  });

  const suffixes = (layers: Map<string, StubLayer>, sourceId: string): string[] =>
    [...layers.keys()].filter((id) => id.startsWith(sourceId)).map((id) => id.slice(sourceId.length)).sort();

  it('styles categories and registers path icons on one shared clustered source', async () => {
    const { el } = await connectedMapWithoutMaplibre();
    const { sources, layers, images } = stubMaplibreMap(el);
    const point = { field: 'category', colors: [['home', 'red'], ['work', 'blue']], radius: 12,
      strokeWidth: 2, strokeColor: 'white', iconColor: 'black', iconSize: 18,
      icons: [{ value: 'home', path: 'M2 12L12 2L22 12V22H2Z' }] };
    el.dataLayers = entry({ cluster: {}, strokeColor: 'green', point });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    expect(sources.size).to.equal(1);
    expect(sources.get(sourceId)!['cluster']).to.equal(true);
    const paint = layers.get(`${sourceId}-circle`)!.paint!;
    expect(paint['circle-color']).to.deep.equal(['match', ['get', 'category'], 'home', 'red', 'work', 'blue', 'green']);
    expect(paint['circle-radius']).to.equal(12);
    expect(paint['circle-stroke-width']).to.equal(2);
    expect(paint['circle-stroke-color']).to.equal('white');
    const symbols = layers.get(`${sourceId}-point-icon`)!;
    expect(symbols.source).to.equal(sourceId);
    expect(symbols.filter).to.deep.equal(['all', ['==', ['geometry-type'], 'Point'], ['!', ['has', 'point_count']]]);
    expect(symbols.layout!['icon-size']).to.equal(18 / 32);
    expect(images.size).to.equal(1);
    expect([...images.values()][0]!.data.some((value, index) => index % 4 === 3 && value > 0)).to.equal(true);
    const source = sources.get(sourceId);
    point.icons[0]!.path = 'M0 0H1V1Z';
    el.requestUpdate();
    await el.updateComplete;
    expect(sources.get(sourceId) === source).to.equal(true);
    el.dataLayers = entry({ cluster: {} });
    await el.updateComplete;
    expect(sources.get(sourceId) === source).to.equal(true);
    expect(images.size).to.equal(0);
    expect(layers.has(`${sourceId}-point-icon`)).to.equal(false);
    expect(layers.get(`${sourceId}-circle`)!.paint!['circle-radius']).to.equal(5);
    expect(layers.get(`${sourceId}-circle`)!.paint!['circle-stroke-width']).to.equal(0);
  });

  it('maps numeric point radius independently of categories and cluster-count radius', async () => {
    const { el } = await connectedMapWithoutMaplibre();
    const { sources, layers } = stubMaplibreMap(el);
    const radius = { field: 'visits', stops: [[50, 14], [0, 10], [10, 12], [100, 16], [10, 99]], fallback: 8 };
    el.dataLayers = entry({ cluster: {}, point: { field: 'category', colors: [['home', 'red']], radius } });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const circle = layers.get(`${sourceId}-circle`)!;
    const expression = circle.paint!['circle-radius'];
    expect(Array.isArray(expression)).to.equal(true);
    expect(JSON.stringify(expression)).to.include('visits');
    expect(JSON.stringify(expression)).to.include('["step",["number",["get","visits"],0],10,0,10,10,12,50,14,100,16]');
    expect((expression as unknown[]).at(-1)).to.equal(8);
    expect(JSON.stringify(layers.get(`${sourceId}-cluster`)!.paint!['circle-radius'])).to.include('point_count');
    expect(sources.size).to.equal(1);
    const source = sources.get(sourceId);
    radius.stops[0]![1] = 90;
    el.requestUpdate();
    await el.updateComplete;
    expect(circle.paint!['circle-radius']).to.deep.equal(expression);
    el.dataLayers = entry({ cluster: {}, point: { radius: 12 } });
    await el.updateComplete;
    expect(sources.get(sourceId) === source).to.equal(true);
    expect(circle.paint!['circle-radius']).to.equal(12);
    el.dataLayers = entry({ cluster: {} });
    await el.updateComplete;
    expect(circle.paint!['circle-radius']).to.equal(5);
  });

  it('normalizes linear radius scales and bounds descriptor reads and numeric outputs', async () => {
    const { el } = await connectedMapWithoutMaplibre();
    const { sources, layers } = stubMaplibreMap(el);
    const paint = () => layers.get(`${dataLayerResourceId(el, 'pins')}-circle`)!.paint!['circle-radius'];
    el.dataLayers = entry({ point: { radius: { field: ' visits ', interpolation: 'linear',
      stops: [[10, 300], [0, -1], [10, 6], [Infinity, 20], [20, NaN]], fallback: -2 } } });
    await el.updateComplete;
    expect((paint() as unknown[])[2]).to.deep.equal(['interpolate', ['linear'], ['number', ['get', 'visits'], 0], 0, 0, 10, 200]);
    expect((paint() as unknown[]).at(-1)).to.equal(0);
    expect(sources.size).to.equal(1);
    let reads = 0;
    const stops = [[0, 10], [10, 12]];
    Object.defineProperty(stops[1], '1', { get() { reads++; return 20; } });
    el.dataLayers = entry({ point: { radius: { field: 'visits', stops, fallback: Infinity } } });
    await el.updateComplete;
    expect(reads).to.equal(0);
    expect((paint() as unknown[])[2]).to.equal(10);
    expect((paint() as unknown[]).at(-1)).to.equal(5);
    el.dataLayers = entry({ point: { radius: { get field() { reads++; return 'visits'; }, stops, fallback: 9 } } });
    await el.updateComplete;
    expect(reads).to.equal(0);
    expect(paint()).to.equal(9);
    el.dataLayers = entry({ point: { radius: { field: 'visits', stops: [[0, Infinity]], fallback: 300 } } });
    await el.updateComplete;
    expect(paint()).to.equal(200);
    el.dataLayers = entry({ point: { radius: { field: 'visits', interpolation: 'unknown',
      stops: Array.from({ length: 100 }, (_, index) => [index, index]) } } });
    await el.updateComplete;
    expect(((paint() as unknown[])[2] as unknown[]).length).to.equal(3 + 32 * 2);
    el.dataLayers = entry({ point: { radius: { field: 'visits', interpolation: 'linear',
      stops: [[-Number.MAX_VALUE, 10], [Number.MAX_VALUE, 20]] } } });
    await el.updateComplete;
    expect((paint() as unknown[])[2]).to.deep.equal(['interpolate', ['linear'],
      ['/', ['number', ['get', 'visits'], 0], 2], -Number.MAX_VALUE / 2, 10, Number.MAX_VALUE / 2, 20]);
    el.dataLayers = entry({ point: { radius: { field: 'visits', interpolation: 'linear',
      stops: [[-Number.MAX_VALUE, 10], [0, 11], [Number.MIN_VALUE, 12], [Number.MAX_VALUE, 20]], fallback: 7 } } });
    await el.updateComplete;
    expect(paint()).to.equal(7);
  });

  it('rasterizes open stroke icons with viewBox-scaled ink and reactive theme colors', async () => {
    const { el } = await connectedMapWithoutMaplibre('--lr-theme-color-success-fill-loud: rgb(1, 2, 3)');
    const { sources, images } = stubMaplibreMap(el);
    el.dataLayers = entry({ point: { field: 'category', iconColor: 'var(--lr-color-success)', icons: [
      { value: 'outline', path: 'M4 12H20', mode: 'stroke', strokeWidth: 2 },
      { value: 'default', path: 'M4 12H20' },
      { value: 'filled', path: 'M0 0H24V24H0Z' },
    ] } });
    await el.updateComplete;
    const ids = [...images.keys()];
    const pixel = (id: string, x: number, y: number) => [...images.get(id)!.data.slice((y * 64 + x) * 4, (y * 64 + x) * 4 + 4)];
    expect(pixel(ids[0]!, 32, 32)).to.deep.equal([1, 2, 3, 255]);
    expect(pixel(ids[1]!, 32, 32)[3]).to.equal(0);
    expect(pixel(ids[2]!, 32, 32)).to.deep.equal([1, 2, 3, 255]);
    const source = sources.get(dataLayerResourceId(el, 'pins'));
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-theme-color-success-fill-loud', 'rgb(4, 5, 6)');
    await waitUntil(() => pixel(ids[0]!, 32, 32)[0] === 4);
    expect(pixel(ids[0]!, 32, 32)).to.deep.equal([4, 5, 6, 255]);
    expect(sources.get(dataLayerResourceId(el, 'pins')) === source).to.equal(true);
    expect([...images.keys()]).to.deep.equal(ids);
    el.dataLayers = [];
    await el.updateComplete;
    expect(images.size).to.equal(0);
  });

  it('falls back to the tone color instead of black when iconColor is an unresolvable literal', async () => {
    const { el } = await connectedMapWithoutMaplibre('--lr-theme-color-success-fill-loud: rgb(1, 2, 3)');
    const { images } = stubMaplibreMap(el);
    el.dataLayers = entry({ tone: 'success', point: { field: 'category', iconColor: 'not-a-color',
      icons: [{ value: 'home', path: 'M0 0H24V24H0Z' }] } });
    await el.updateComplete;
    const imageId = [...images.keys()][0]!;
    expect([...images.get(imageId)!.data.slice(0, 4)]).to.deep.equal([1, 2, 3, 255]);
  });

  it('honors stroke caps, joins, fill mode and viewBox scaling while owning icon options', async () => {
    const { el } = await connectedMapWithoutMaplibre();
    const { images } = stubMaplibreMap(el);
    const icons = [
      { value: 'butt', path: 'M6 12H18', mode: 'stroke', strokeWidth: 4, lineCap: 'butt' },
      { value: 'round', path: 'M6 12H18', mode: 'stroke', strokeWidth: 4, lineCap: 'round' },
      { value: 'square', path: 'M6 12H18', mode: 'stroke', strokeWidth: 4, lineCap: 'square' },
      { value: 'scaled', path: 'M12 24H36', viewBox: [0, 0, 48, 48], mode: 'stroke', strokeWidth: 8, lineCap: 'round' },
      ...['miter', 'round', 'bevel'].map(lineJoin => ({ value: lineJoin + '-join',
        path: 'M6 18L12 6L18 18', mode: 'stroke', strokeWidth: 4, lineJoin })),
      { value: 'both', path: 'M6 6H18V18H6Z', mode: 'fill-stroke', strokeWidth: 4 },
      { value: 'zero', path: 'M6 12H18', mode: 'stroke', strokeWidth: -1 },
    ];
    el.dataLayers = entry({ point: { field: 'category', iconColor: 'red', icons } });
    await el.updateComplete;
    const rasters = [...images.values()];
    const alpha = (index: number, x: number, y: number) => rasters[index]!.data[(y * 64 + x) * 4 + 3];
    expect(alpha(0, 12, 32)).to.equal(0);
    expect(alpha(1, 12, 32)).to.equal(255);
    expect(alpha(2, 12, 28)).to.equal(255);
    expect([...rasters[1]!.data]).to.deep.equal([...rasters[3]!.data]);
    expect([...rasters[4]!.data]).to.not.deep.equal([...rasters[5]!.data]);
    expect([...rasters[5]!.data]).to.not.deep.equal([...rasters[6]!.data]);
    expect(alpha(7, 32, 32)).to.equal(255);
    expect(alpha(7, 12, 32)).to.equal(255);
    expect(rasters[8]!.data.some((value, index) => index % 4 === 3 && value > 0)).to.equal(false);
    const ids = [...images.keys()];
    icons[0]!.mode = 'fill';
    el.requestUpdate();
    await el.updateComplete;
    expect([...images.keys()]).to.deep.equal(ids);
    el.dataLayers = entry({ point: { field: 'category', icons: [
      { value: 'invalid', path: 'M0 0H24V24H0Z', mode: 'unknown', strokeWidth: Infinity, lineCap: 'unknown', lineJoin: 'unknown' },
    ] } });
    await el.updateComplete;
    expect(images.size).to.equal(1);
    expect(ids.some(id => images.has(id))).to.equal(false);
    expect([...images.values()][0]!.data[3]).to.equal(255);
  });

  it('bounds category/icon descriptors and keeps unknown categories on the circle fallback', async () => {
    const { el } = await connectedMapWithoutMaplibre();
    const { layers, images } = stubMaplibreMap(el);
    let reads = 0;
    const point = { field: 'category', colors: [['home', 'red'], ['home', 'blue'], ['bad', 'url(https://example.invalid)']],
      radius: Infinity, strokeWidth: -1, icons: [
        { get value() { reads++; return 'bad'; }, path: 'M0 0H24V24H0Z' },
        { value: 'script', path: '<svg onload="alert(1)"></svg>' },
        { value: 'large', path: 'M0 0'.repeat(9000) },
        { value: 'zero', path: 'M0 0H24V24H0Z', viewBox: [0, 0, 0, 24] },
        { value: 'home', path: 'M0 0H24V24H0Z' },
      ] };
    el.dataLayers = entry({ point, strokeColor: 'green' });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const paint = layers.get(`${sourceId}-circle`)!.paint!;
    expect(reads).to.equal(0);
    expect(paint['circle-color']).to.deep.equal(['match', ['get', 'category'], 'home', 'red', 'green']);
    expect(paint['circle-radius']).to.equal(5);
    expect(paint['circle-stroke-width']).to.equal(0);
    expect(images.size).to.equal(1);
    expect((layers.get(`${sourceId}-point-icon`)!.layout!['icon-image'] as unknown[]).at(-1)).to.equal('');
    el.dataLayers = entry({ point: { icons: Array.from({ length: 100 }, (_, index) => ({
      value: String(index), path: 'M0 0H24V24H0Z',
    })), field: 'category' } });
    await el.updateComplete;
    expect(images.size).to.equal(32);
    el.dataLayers = [];
    await el.updateComplete;
    expect(images.size).to.equal(0);
  });

  it('rethemes category circles and icon pixels without rebuilding the source or layers', async () => {
    const { el } = await connectedMapWithoutMaplibre('--lr-theme-color-success-fill-loud: rgb(1, 2, 3)');
    const { sources, layers, images } = stubMaplibreMap(el);
    el.dataLayers = entry({ point: { field: 'category', colors: [['home', 'var(--lr-color-success)']],
      iconColor: 'var(--lr-color-success)', icons: [{ value: 'home', path: 'M0 0H24V24H0Z' }] } });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const source = sources.get(sourceId);
    const circle = layers.get(`${sourceId}-circle`)!;
    const symbols = layers.get(`${sourceId}-point-icon`)!;
    const imageId = [...images.keys()][0]!;
    expect([...images.get(imageId)!.data.slice(0, 4)]).to.deep.equal([1, 2, 3, 255]);
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-theme-color-success-fill-loud', 'rgb(4, 5, 6)');
    await waitUntil(() => JSON.stringify(circle.paint!['circle-color']).includes('rgb(4, 5, 6)'));
    expect([...images.get(imageId)!.data.slice(0, 4)]).to.deep.equal([4, 5, 6, 255]);
    expect(sources.get(sourceId) === source).to.equal(true);
    expect(layers.get(`${sourceId}-point-icon`) === symbols).to.equal(true);
  });

  it('paints a numeric line field with sorted continuous stops and a bounded width', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    const stops = [[100, '#ff0000'], [0, '#0000ff'], [100, '#ffffff']];
    el.dataLayers = entry({ strokeColor: '#008000', line: { field: 'speed', stops, width: 6 } });
    await el.updateComplete;
    const paint = layers.get(`${dataLayerResourceId(el, 'pins')}-line`)!.paint!;
    expect(paint['line-width']).to.equal(6);
    expect(paint['line-color']).to.deep.equal([
      'case', ['==', ['typeof', ['get', 'speed']], 'number'],
      ['interpolate', ['linear'], ['number', ['get', 'speed']],
        0, '#0000ff', 100, '#ff0000'],
      '#008000',
    ]);
    expect(layers.get(`${dataLayerResourceId(el, 'pins')}-circle`)!.paint!['circle-color'])
      .to.equal('#008000');
  });

  it('resolves modern line stops and a CSS variable fallback before MapLibre paint', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({
      strokeColor: 'var(--lr-missing-line, #102030)',
      line: { field: 'speed', stops: [
        [0, 'color(srgb 0.25 0.5 0.75)'],
        [10, 'color-mix(in srgb, red 50%, blue 50%)'],
      ] },
    });
    await el.updateComplete;
    const expression = layers.get(`${dataLayerResourceId(el, 'pins')}-line`)!.paint!['line-color'] as unknown[];
    expect((expression[2] as unknown[]).slice(-4)).to.deep.equal([
      0, 'rgb(64, 128, 191)', 10, 'rgb(128, 0, 128)',
    ]);
    expect(expression[3]).to.equal('rgb(16, 32, 48)');
  });

  it('updates and clears line paint in place without recreating resources', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ line: { field: 'speed', stops: [[0, 'blue'], [10, 'red']], width: 500 } });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const source = sources.get(sourceId);
    const layer = layers.get(`${sourceId}-line`)!;
    expect(layer.paint!['line-width']).to.equal(200);
    el.dataLayers = entry({ strokeColor: 'red' });
    await el.updateComplete;
    expect(sources.get(sourceId) === source).to.equal(true);
    expect(layers.get(`${sourceId}-line`) === layer).to.equal(true);
    expect(layer.paint!['line-width']).to.equal(2);
    expect(layer.paint!['line-color']).to.equal('red');
  });

  it('bounds and clone-owns line options without invoking accessor stops', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    let reads = 0;
    const hostile = { get field() { reads++; return 'speed'; }, width: Number.NaN };
    el.dataLayers = entry({ strokeColor: 'red', line: hostile });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    expect(reads).to.equal(0);
    expect(layers.get(`${sourceId}-line`)!.paint!['line-width']).to.equal(2);
    const line = { field: 'speed', stops: [[0, 'blue'], [10, 'red']], width: -1 };
    el.dataLayers = entry({ line });
    await el.updateComplete;
    line.stops[0]![1] = 'green';
    line.width = 9;
    await el.updateComplete;
    expect(layers.get(`${sourceId}-line`)!.paint!['line-width']).to.equal(0);
    expect(JSON.stringify(layers.get(`${sourceId}-line`)!.paint!['line-color'])).to.include('blue');
  });

  it('reconciles token-colored route paint and legend through theme changes without source churn', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" data-lr-theme-scope style="--lr-theme-color-success-fill-loud: rgb(1, 2, 3)"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el);
    const stops = [[0, 'var(--lr-color-success)'], [100, 'red']] as const;
    el.legendGradient = stops;
    el.dataLayers = entry({ line: { field: 'speed', stops, width: 4, opacity: 0.9 } });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const source = sources.get(sourceId);
    const layer = layers.get(`${sourceId}-line`)!;
    expect(JSON.stringify(layer.paint!['line-color'])).to.include('rgb(1, 2, 3)');
    expect(layer.paint!['line-opacity']).to.equal(0.9);
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-theme-color-success-fill-loud', 'rgb(4, 5, 6)');
    await waitUntil(() => JSON.stringify(layer.paint!['line-color']).includes('rgb(4, 5, 6)'));
    expect(sources.get(sourceId) === source).to.equal(true);
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="legend-gradient"]')!).backgroundImage).to.include('rgb(4, 5, 6)');
    el.dataLayers = entry({});
    await el.updateComplete;
    expect(layer.paint!['line-opacity']).to.equal(1);
  });

  it('rejects unusable line ramps and bounds hostile stop collections', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ strokeColor: 'red', line: { field: 'speed', stops: [[0, 'url(https://example.invalid)'], [1, 'blue']], opacity: -2 } });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    expect(layers.get(`${sourceId}-line`)!.paint!['line-color']).to.equal('red');
    expect(layers.get(`${sourceId}-line`)!.paint!['line-opacity']).to.equal(0);
    const stops = Array.from({ length: 100 }, (_, index) => [index, 'blue']);
    el.dataLayers = entry({ line: { field: 'speed', stops, width: Number.NaN, opacity: Infinity } });
    await el.updateComplete;
    const paint = layers.get(`${sourceId}-line`)!.paint!;
    const expression = paint['line-color'] as unknown[];
    expect((expression[2] as unknown[]).length).to.equal(3 + 64 * 2);
    expect(paint['line-width']).to.equal(2);
    expect(paint['line-opacity']).to.equal(1);
  });

  it('leaves a data layer unclustered and geometry-split when cluster and kind are unset', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({});
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(sources.get(sourceId)!['cluster'], 'no clustering unless asked for').to.equal(undefined);
    expect(suffixes(layers, sourceId), 'exactly the pre-existing three layers').to.deep.equal([
      '-circle',
      '-fill',
      '-line',
    ]);
    expect(layers.get(`${sourceId}-circle`)!.filter, 'the plain point filter').to.deep.equal([
      '==',
      ['geometry-type'],
      'Point',
    ]);
  });

  it('clusters the source and emits cluster, count and unclustered-point layers', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({ cluster: {} });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    const source = sources.get(sourceId)!;
    expect(source['cluster'], 'clustering is a source option').to.equal(true);
    expect(source['clusterRadius']).to.equal(50);
    expect(source['clusterMaxZoom']).to.equal(14);
    expect(suffixes(layers, sourceId)).to.deep.equal(['-circle', '-cluster', '-cluster-count']);
    expect(layers.get(`${sourceId}-cluster`)!.filter).to.deep.equal(['has', 'point_count']);
    expect(layers.get(`${sourceId}-circle`)!.filter, 'unclustered points only').to.deep.equal([
      'all',
      ['==', ['geometry-type'], 'Point'],
      ['!', ['has', 'point_count']],
    ]);
    expect(layers.get(`${sourceId}-cluster-count`)!.layout!['text-field']).to.deep.equal([
      'get',
      'point_count_abbreviated',
    ]);
  });

  it('pairs mixed cluster fill steps with a public count foreground and halo', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" data-lr-theme-scope style="--lr-color-danger: rgb(80, 20, 40); --lr-color-brand: rgb(250, 240, 210)"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({
      cluster: {
        colorSteps: [[0, '#f5f5dc'], [25, '#243344']],
        countColor: 'var(--lr-color-danger)',
        countHaloColor: 'var(--lr-color-brand)',
        countHaloWidth: 2,
      },
    });
    await el.updateComplete;

    const paint = layers.get(`${dataLayerResourceId(el, 'pins')}-cluster-count`)!.paint!;
    expect(paint['text-color']).to.equal('rgb(80, 20, 40)');
    expect(paint['text-halo-color']).to.equal('rgb(250, 240, 210)');
    expect(paint['text-halo-width']).to.equal(2);
  });

  it('derives a readable count foreground per caller cluster fill when countColor is unset', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" data-lr-theme-scope style="--lr-color-on-brand: rgb(255, 255, 255)"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({ cluster: { colorSteps: [[0, '#ffeb3b'], [25, '#1a237e']] } });
    await el.updateComplete;
    const id = `${dataLayerResourceId(el, 'pins')}-cluster-count`;
    expect(layers.get(id)!.paint!['text-color']).to.deep.equal(
      ['step', ['get', 'point_count'], 'rgb(0, 0, 0)', 0, 'rgb(0, 0, 0)', 25, 'rgb(255, 255, 255)']);
    el.dataLayers = entry({ color: '#ffeb3b', cluster: {} });
    await el.updateComplete;
    expect(layers.get(id)!.paint!['text-color']).to.equal('rgb(0, 0, 0)');
    el.dataLayers = entry({ color: '#ffeb3b', cluster: { countColor: '#123456' } });
    await el.updateComplete;
    expect(layers.get(id)!.paint!['text-color']).to.equal('rgb(18, 52, 86)');
  });

  it('scores a translucent on-tone count color as it looks over the cluster fill', async () => {
    const expected = { transparent: 'rgb(0, 0, 0)', 'rgba(0, 0, 0, 0.2)': 'rgb(0, 0, 0)', 'rgba(0, 0, 0, 0.8)': 'rgba(0, 0, 0, 0.8)' };
    for (const [onBrand, color] of Object.entries(expected)) {
      const el = (await fixture(html`<lr-map engine="maplibre" data-lr-theme-scope style=${`--lr-color-on-brand: ${onBrand}`}></lr-map>`)) as LyraMap;
      const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
      el.dataLayers = entry({ color: '#ffffff', cluster: {} });
      await el.updateComplete;
      expect(layers.get(`${dataLayerResourceId(el, 'pins')}-cluster-count`)!.paint!['text-color'], onBrand).to.equal(color);
    }
  });

  it('keeps the default on-tone count with no halo and clears overrides on a retained cluster', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers, sources } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({ cluster: {} });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const source = sources.get(sourceId);
    const paint = () => layers.get(`${sourceId}-cluster-count`)!.paint!;
    const defaultColor = paint()['text-color'];
    expect(paint()['text-halo-color']).to.equal(null);
    expect(paint()['text-halo-width']).to.equal(null);

    el.dataLayers = entry({ cluster: { countColor: '#123456', countHaloColor: '#abcdef' } });
    await el.updateComplete;
    expect(sources.get(sourceId)).to.equal(source);
    expect(paint()['text-color']).to.equal('rgb(18, 52, 86)');
    expect(paint()['text-halo-color']).to.equal('rgb(171, 205, 239)');
    expect(paint()['text-halo-width']).to.equal(1);

    el.dataLayers = entry({ cluster: {} });
    await el.updateComplete;
    expect(sources.get(sourceId)).to.equal(source);
    expect(paint()['text-color']).to.equal(defaultColor);
    expect(paint()['text-halo-color']).to.equal(null);
    expect(paint()['text-halo-width']).to.equal(null);
  });

  it('bounds count halo width and rejects unsafe or inaccessible count paint', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({ cluster: {} });
    await el.updateComplete;
    const paint = () => layers.get(`${dataLayerResourceId(el, 'pins')}-cluster-count`)!.paint!;
    const defaultColor = paint()['text-color'];
    el.dataLayers = entry({ cluster: {
      countColor: 'url(https://example.invalid/x)',
      countHaloColor: '#ffffff',
      countHaloWidth: 99,
    } });
    await el.updateComplete;
    expect(paint()['text-color']).to.equal(defaultColor);
    expect(paint()['text-halo-color']).to.equal('rgb(255, 255, 255)');
    expect(paint()['text-halo-width']).to.equal(3);

    el.dataLayers = entry({ cluster: { countHaloColor: '#ffffff', countHaloWidth: 0 } });
    await el.updateComplete;
    expect(paint()['text-halo-width']).to.equal(0);
    el.dataLayers = entry({ cluster: { countHaloColor: 'url(https://example.invalid/x)' } });
    await el.updateComplete;
    expect(paint()['text-halo-color']).to.equal(null);
    expect(paint()['text-halo-width']).to.equal(null);
  });

  it('resolves count foreground and halo tokens on add and theme repaint', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" data-lr-theme-scope style="--lr-color-danger: rgb(1, 2, 3); --lr-color-brand: rgb(4, 5, 6)"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    const added = captureAddedLayerPaint(el);
    el.dataLayers = entry({ cluster: {
      countColor: 'var(--lr-color-danger)',
      countHaloColor: 'var(--lr-color-brand)',
    } });
    await el.updateComplete;
    const id = `${dataLayerResourceId(el, 'pins')}-cluster-count`;
    expect(added.get(id)!['text-color']).to.equal('rgb(1, 2, 3)');
    expect(added.get(id)!['text-halo-color']).to.equal('rgb(4, 5, 6)');
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-color-danger', 'rgb(7, 8, 9)');
    el.style.setProperty('--lr-color-brand', 'rgb(10, 11, 12)');
    (el as unknown as { refreshThemePaint: () => void }).refreshThemePaint();
    expect(layers.get(id)!.paint!['text-color']).to.equal('rgb(7, 8, 9)');
    expect(layers.get(id)!.paint!['text-halo-color']).to.equal('rgb(10, 11, 12)');
  });

  it('trims count token whitespace and rejects invalid or missing token values on add and repaint', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" style="--lr-test-count: rgb(1, 2, 3); --lr-test-halo: rgb(4, 5, 6)"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    const added = captureAddedLayerPaint(el);
    el.dataLayers = entry({ cluster: {
      countColor: '  var(--lr-test-count)  ',
      countHaloColor: '  var(--lr-test-halo)  ',
    } });
    await el.updateComplete;
    const id = `${dataLayerResourceId(el, 'pins')}-cluster-count`;
    const paint = () => layers.get(id)!.paint!;
    expect(added.get(id)!['text-color']).to.equal('rgb(1, 2, 3)');
    expect(added.get(id)!['text-halo-color']).to.equal('rgb(4, 5, 6)');

    el.style.setProperty('--lr-test-count', 'url(https://example.invalid/paint)');
    el.style.setProperty('--lr-test-halo', 'not-a-color');
    (el as unknown as { refreshThemePaint: () => void }).refreshThemePaint();
    const invalidFallback = paint()['text-color'];
    expect(invalidFallback).to.equal(getComputedStyle(el).getPropertyValue('--lr-color-on-brand').trim());
    expect(paint()['text-halo-color']).to.equal(null);
    expect(paint()['text-halo-width']).to.equal(null);

    el.style.removeProperty('--lr-test-count');
    el.style.removeProperty('--lr-test-halo');
    (el as unknown as { refreshThemePaint: () => void }).refreshThemePaint();
    expect(paint()['text-color']).to.equal(invalidFallback);
    expect(paint()['text-halo-color']).to.equal(null);
    expect(paint()['text-halo-width']).to.equal(null);
  });

  it('resolves count currentColor and CSS token fallbacks before MapLibre paint', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" style="color: rgb(14, 15, 16)"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({ cluster: {
      countColor: 'currentColor',
      countHaloColor: 'var(--lr-missing-count-halo, #ffffff)',
    } });
    await el.updateComplete;
    const paint = layers.get(`${dataLayerResourceId(el, 'pins')}-cluster-count`)!.paint!;
    expect(paint['text-color']).to.equal('rgb(14, 15, 16)');
    expect(paint['text-halo-color']).to.equal('rgb(255, 255, 255)');
    expect(paint['text-halo-width']).to.equal(1);
  });

  it('converts modern CSS count colors to MapLibre-compatible sRGB paint', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" style="--lr-test-modern-halo: oklch(70% 0.1 200)"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({ cluster: {
      countColor: 'color-mix(in srgb, red, blue)',
      countHaloColor: 'var(--lr-test-modern-halo)',
    } });
    await el.updateComplete;
    const paint = layers.get(`${dataLayerResourceId(el, 'pins')}-cluster-count`)!.paint!;
    expect(paint['text-color']).to.match(/^rgba?\(\d+, \d+, \d+/);
    expect(paint['text-halo-color']).to.match(/^rgba?\(\d+, \d+, \d+/);
    expect(paint['text-color']).to.not.equal(paint['text-halo-color']);
  });

  it('filters malformed cluster font fallbacks while preserving the usable font order', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({
      cluster: {
        countFont: ['Inter', '', 42, 'Noto Sans'],
      },
    });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(layers.get(`${sourceId}-cluster-count`)!.layout!['text-font']).to.deep.equal([
      'Inter',
      'Noto Sans',
    ]);
  });

  it('omits a hostile data-layer record without aborting later valid layers', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources } = stubMaplibreMap(el);
    const hostile = new Proxy({}, {
      get(_target, property): never {
        throw new Error(`hostile ${String(property)} getter`);
      },
    });
    el.dataLayers = [hostile, ...entry({})] as unknown as LyraMap['dataLayers'];
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(sourceId).to.not.equal('');
    expect(sources.has(sourceId)).to.be.true;
  });

  it('emits step expressions for cluster radius and colour keyed on point_count', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el);
    el.dataLayers = entry({
      cluster: {
        radius: 80,
        maxZoom: 9,
        radiusSteps: [[0, 10], [25, 20]],
        colorSteps: [[0, '#111111'], [25, '#222222']],
      },
    });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(sources.get(sourceId)!['clusterRadius']).to.equal(80);
    expect(sources.get(sourceId)!['clusterMaxZoom']).to.equal(9);
    const paint = layers.get(`${sourceId}-cluster`)!.paint!;
    expect(paint['circle-radius']).to.deep.equal([
      'step',
      ['get', 'point_count'],
      10,
      0,
      10,
      25,
      20,
    ]);
    expect(paint['circle-color']).to.deep.equal([
      'step',
      ['get', 'point_count'],
      '#111111',
      0,
      '#111111',
      25,
      '#222222',
    ]);
  });

  it('uses declared glyphs when the peer cannot report its live style and omits counts when neither can', async () => {
    for (const declaredGlyphs of [undefined, 'https://example.invalid/{range}.pbf']) {
      const { el } = await connectedMapWithoutMaplibre();
      el.mapStyle = { ...LOCAL_STYLE, ...(declaredGlyphs ? { glyphs: declaredGlyphs } : {}) };
      await el.updateComplete;
      const { layers } = stubMaplibreMap(el);
      (el.map as unknown as { getStyle(): unknown }).getStyle = () => { throw new Error('live style is unavailable'); };
      el.dataLayers = entry({ cluster: {} });
      await el.updateComplete;
      const sourceId = dataLayerResourceId(el, 'pins');
      expect(layers.has(`${sourceId}-cluster`)).to.equal(true);
      expect(layers.has(`${sourceId}-cluster-count`)).to.equal(Boolean(declaredGlyphs));
    }
  });

  /**
   * Records each layer's paint AS ADDED, before the paint-only half of the same apply overwrites it
   * through `setPaintProperty`. Both halves build the cluster colour independently, so a fix applied
   * to only one of them would still leave the observable end state correct -- this is what makes the
   * add-time expression assertable at all.
   */
  function captureAddedLayerPaint(el: LyraMap): Map<string, Record<string, unknown>> {
    const added = new Map<string, Record<string, unknown>>();
    const map = (el as unknown as { _map: { addLayer: (layer: StubLayer) => void } })._map;
    const addLayer = map.addLayer.bind(map);
    map.addLayer = (layer: StubLayer) => {
      added.set(layer.id, { ...(layer.paint ?? {}) });
      addLayer(layer);
    };
    return added;
  }
});
