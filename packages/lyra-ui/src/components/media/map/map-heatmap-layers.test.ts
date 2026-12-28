import { fixture, fixtureCleanup, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-map.js';
import { type LyraMapStyleSpecification } from '../../lr-map.js';
import { loadMapDataLayerRuntime } from './map-feature-loader.js';
import '../../../translations/ar.js';
import '../../../translations/fr.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';
import {
  type TestMapInstance,
  type LyraMap,
  setCanvasGetContext,
  LOCAL_STYLE,
  dataLayerResourceId,
  waitUntilMapLoaded,
} from '../../../../test/map-fixtures.js';
import { connectedMapWithoutMaplibre, legendToggles, interactiveLegendMap } from '../../../../test/map-fixtures.js';

// The private paint seams below run synchronously, so the on-demand projection runtime loads first.
before(() => loadMapDataLayerRuntime());

// MapLibre owns WebGL contexts and workers outside the fixture's DOM subtree. Clearing fixtures
// after every test exercises the component's disconnect cleanup before the next map is mounted.
afterEach(() => fixtureCleanup());

describe('dataLayers clustering and heatmap: heatmap, cluster', () => {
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
    (el['session'] as unknown as { map: unknown }).map = map;
    el['session'].styleLoaded = true;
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

  const suffixes = (layers: Map<string, StubLayer>, sourceId: string): string[] =>
    [...layers.keys()].filter((id) => id.startsWith(sourceId)).map((id) => id.slice(sourceId.length)).sort();

  it('keeps geometry layers usable when point-icon raster readback throws and retries after re-adding the layer', async () => {
    const { el } = await connectedMapWithoutMaplibre();
    const { layers, images } = stubMaplibreMap(el);
    const originalGetImageData = CanvasRenderingContext2D.prototype.getImageData;
    const point = { field: 'category', icons: [{ value: 'home', path: 'M0 0H24V24H0Z' }] };
    let failures = 0;
    try {
      CanvasRenderingContext2D.prototype.getImageData = function (...args: Parameters<CanvasRenderingContext2D['getImageData']>): ImageData {
        if (this.canvas.width === 64 && this.canvas.height === 64) {
          failures += 1;
          throw new Error('atlas readback failed');
        }
        return originalGetImageData.apply(this, args);
      };
      el.dataLayers = entry({ point });
      await el.updateComplete;
      const sourceId = dataLayerResourceId(el, 'pins');
      expect(failures).to.be.greaterThan(0);
      expect(images.size).to.equal(0);
      expect(layers.has(`${sourceId}-circle`)).to.equal(true);
      expect(layers.has(`${sourceId}-point-icon`)).to.equal(false);
    } finally {
      CanvasRenderingContext2D.prototype.getImageData = originalGetImageData;
    }
    el.dataLayers = [];
    await el.updateComplete;
    el.dataLayers = entry({ point });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    expect(images.size).to.equal(1);
    expect(layers.has(`${sourceId}-point-icon`)).to.equal(true);
  });

  it('preserves the concrete theme fallback when explicit modern-color conversion throws', async () => {
    const { el } = await connectedMapWithoutMaplibre();
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ tone: 'success' });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const themeColor = layers.get(`${sourceId}-circle`)!.paint!['circle-color'];
    expect(typeof themeColor).to.equal('string');
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    let failures = 0;
    try {
      setCanvasGetContext(HTMLCanvasElement.prototype, function (contextId, ...rest) {
        if (contextId === '2d' && this.width === 1 && this.height === 1) {
          failures += 1;
          throw new Error('color conversion failed');
        }
        return originalGetContext.call(this, contextId as never, ...(rest as []));
      });
      el.dataLayers = entry({ tone: 'success', color: 'color(srgb 0.7 0.6 0.5)' });
      await el.updateComplete;
      expect(failures).to.be.greaterThan(0);
      expect(layers.get(`${sourceId}-fill`)!.paint!['fill-color']).to.equal(themeColor);
      expect(layers.get(`${sourceId}-circle`)!.paint!['circle-color']).to.equal(themeColor);
    } finally {
      HTMLCanvasElement.prototype.getContext = originalGetContext;
    }
  });

  it('omits the cluster count layer when the style provides no glyphs', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ cluster: {} });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(suffixes(layers, sourceId), 'no text layer without a glyph source').to.deep.equal([
      '-circle',
      '-cluster',
    ]);
  });

  it('emits a single heatmap layer, with weight, ramp and radius, when kind is heatmap', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el);
    el.dataLayers = entry({
      kind: 'heatmap',
      heatmap: {
        weightField: 'magnitude',
        weightRange: [0, 10],
        radius: 40,
        intensity: 2,
        opacity: 0.75,
        stops: [[0, 'rgba(0, 0, 0, 0)'], [1, '#ff0000']],
      },
    });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(sources.get(sourceId)!['cluster'], 'a density surface is never clustered').to.equal(undefined);
    expect(suffixes(layers, sourceId)).to.deep.equal(['-heatmap']);
    const heatmap = layers.get(`${sourceId}-heatmap`)!;
    expect(heatmap.type).to.equal('heatmap');
    expect(heatmap.paint!['heatmap-weight']).to.deep.equal([
      'interpolate',
      ['linear'],
      ['get', 'magnitude'],
      0,
      0,
      10,
      1,
    ]);
    expect(heatmap.paint!['heatmap-radius']).to.equal(40);
    expect(heatmap.paint!['heatmap-intensity']).to.equal(2);
    expect(heatmap.paint!['heatmap-opacity']).to.equal(0.75);
    expect(heatmap.paint!['heatmap-color']).to.deep.equal([
      'interpolate',
      ['linear'],
      ['heatmap-density'],
      0,
      'rgba(0, 0, 0, 0)',
      1,
      '#ff0000',
    ]);
  });

  it('defaults an unconfigured heatmap to a fully transparent density floor and the peer weight', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ kind: 'heatmap' });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    const paint = layers.get(`${sourceId}-heatmap`)!.paint!;
    const ramp = paint['heatmap-color'] as unknown[];
    expect(ramp[3], 'the ramp starts at density zero').to.equal(0);
    expect(ramp[4], 'and paints nothing there').to.equal('rgba(0, 0, 0, 0)');
    expect(ramp.length, 'a real multi-stop ramp').to.be.greaterThan(6);
    expect(paint['heatmap-weight'], 'no weight field means the peer default of 1').to.equal(undefined);
    expect(paint['heatmap-radius'], 'the existing scalar default remains').to.equal(30);
    expect(paint['heatmap-intensity'], 'the existing scalar default remains').to.equal(1);
    expect(
      Object.prototype.hasOwnProperty.call(paint, 'heatmap-opacity'),
      'unset opacity leaves MapLibre\'s established default untouched',
    ).to.be.false;
  });

  it('emits bounded zoom interpolation for heatmap radius and intensity', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({
      kind: 'heatmap',
      heatmap: {
        radius: [[13, 40], [7, 14]],
        intensity: [[13, 3], [7, 1]],
      },
    });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    const paint = layers.get(`${sourceId}-heatmap`)!.paint!;
    expect(paint['heatmap-radius']).to.deep.equal([
      'interpolate', ['linear'], ['zoom'], 7, 14, 13, 40,
    ]);
    expect(paint['heatmap-intensity']).to.deep.equal([
      'interpolate', ['linear'], ['zoom'], 7, 1, 13, 3,
    ]);
  });

  it('collapses one usable heatmap zoom stop to its bounded scalar value', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({
      kind: 'heatmap',
      heatmap: { radius: [[7, 250]], intensity: [[12, -1]] },
    });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    const paint = layers.get(`${sourceId}-heatmap`)!.paint!;
    expect(paint['heatmap-radius']).to.equal(200);
    expect(paint['heatmap-intensity']).to.equal(0);
  });

  it('normalizes hostile heatmap zoom stops and resets dropped opacity to the peer default', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({
      kind: 'heatmap',
      heatmap: {
        radius: [[Number.NaN, 20], [7, Number.POSITIVE_INFINITY]],
        intensity: [[25, 200], [-5, -4], [7, 2], [7, 5]],
        opacity: 9,
      },
    });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    const paint = layers.get(`${sourceId}-heatmap`)!.paint!;
    expect(paint['heatmap-radius'], 'no usable stops use the established scalar default').to.equal(30);
    expect(paint['heatmap-intensity']).to.deep.equal([
      'interpolate', ['linear'], ['zoom'], 0, 0, 7, 2, 24, 100,
    ]);
    expect(paint['heatmap-opacity']).to.equal(1);

    el.dataLayers = entry({ kind: 'heatmap' });
    await el.updateComplete;
    expect(
      layers.get(`${sourceId}-heatmap`)!.paint!['heatmap-opacity'],
      'dropping an authored value restores MapLibre\'s opacity default',
    ).to.equal(1);
  });

  it('ignores cluster on a heatmap entry rather than aggregating the density input', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({ kind: 'heatmap', cluster: {} });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(sources.get(sourceId)!['cluster']).to.equal(undefined);
    expect(suffixes(layers, sourceId)).to.deep.equal(['-heatmap']);
  });

  it('restores the uniform weight when an update drops the heatmap weight field', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ kind: 'heatmap', heatmap: { weightField: 'magnitude' } });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    expect(layers.get(`${sourceId}-heatmap`)!.paint!['heatmap-weight']).to.deep.equal([
      'get',
      'magnitude',
    ]);

    el.dataLayers = entry({ kind: 'heatmap' });
    await el.updateComplete;

    expect(
      layers.get(`${sourceId}-heatmap`)!.paint!['heatmap-weight'],
      'a dropped weight field must stop weighting by it',
    ).to.equal(1);
  });

  it('recreates the source when clustering is switched on, since MapLibre cannot re-cluster in place', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el);
    el.dataLayers = entry({});
    await el.updateComplete;
    const firstId = dataLayerResourceId(el, 'pins');

    el.dataLayers = entry({ cluster: { radius: 30 } });
    await el.updateComplete;
    const secondId = dataLayerResourceId(el, 'pins');

    expect(secondId === firstId, 'a fresh private id, not a reused one').to.be.false;
    expect(sources.has(firstId), 'the unclustered source is torn down').to.be.false;
    expect(suffixes(layers, firstId), 'nothing leaks from the previous shape').to.deep.equal([]);
    expect(sources.get(secondId)!['cluster']).to.equal(true);
    expect(sources.get(secondId)!['clusterRadius']).to.equal(30);
  });

  it('keeps compatible cluster updates stable and never reuses a removed row identity', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ cluster: { radius: 30 } });
    await el.updateComplete;
    const firstId = dataLayerResourceId(el, 'pins');
    el.dataLayers = entry({ cluster: { radius: 30 }, color: '#123456' });
    await el.updateComplete;
    expect(dataLayerResourceId(el, 'pins')).to.equal(firstId);
    el.dataLayers = entry({ cluster: { radius: 60 } });
    await el.updateComplete;
    const secondId = dataLayerResourceId(el, 'pins');
    expect(secondId === firstId).to.equal(false);
    expect(sources.has(firstId)).to.equal(false);
    expect(suffixes(layers, firstId)).to.deep.equal([]);
    expect(sources.get(secondId)!['clusterRadius']).to.equal(60);
    el.dataLayers = [];
    await el.updateComplete;
    expect(sources.has(secondId)).to.equal(false);
    el.dataLayers = entry({ cluster: { radius: 60 } });
    await el.updateComplete;
    const thirdId = dataLayerResourceId(el, 'pins');
    expect([firstId, secondId].includes(thirdId)).to.equal(false);
    expect(sources.get(thirdId)!['clusterRadius']).to.equal(60);
  });

  it('repaints heatmap and cluster layers on a theme change without touching layers they never created', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = [
      { sourceId: 'pins', geojson: POINTS, cluster: {} },
      { sourceId: 'density', geojson: POINTS, kind: 'heatmap' },
    ] as unknown as LyraMap['dataLayers'];
    await el.updateComplete;

    // The stub throws on a paint write to a layer that was never added, which is what the peer's
    // own error event reports; a repaint that assumed fill/line/circle would hit it here.
    el['session'].paint.refreshThemePaint();

    const clusterId = dataLayerResourceId(el, 'pins');
    const densityId = dataLayerResourceId(el, 'density');
    expect(layers.get(`${clusterId}-cluster`)!.paint!['circle-color'] !== undefined).to.be.true;
    expect(layers.get(`${densityId}-heatmap`)!.paint!['heatmap-color'] !== undefined).to.be.true;
  });

  it('re-applies clustered and heatmap data layers after a mapStyle change', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    el.dataLayers = [
      { sourceId: 'pins', geojson: POINTS, cluster: {} },
      { sourceId: 'density', geojson: POINTS, kind: 'heatmap' },
    ] as unknown as LyraMap['dataLayers'];
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(
      () => el.map!.getLayer(`${dataLayerResourceId(el, 'pins')}-cluster`) != null,
      'cluster layer never added',
      { timeout: 2000 },
    );

    const NEXT_STYLE = {
      ...LOCAL_STYLE,
      layers: [{ id: 'demo', type: 'fill', source: 'demo', paint: { 'fill-opacity': 0.9 } }],
    } satisfies LyraMapStyleSpecification;
    el.mapStyle = NEXT_STYLE;
    await el.updateComplete;

    await waitUntil(
      () => {
        const clusterId = dataLayerResourceId(el, 'pins');
        const densityId = dataLayerResourceId(el, 'density');
        return (
          Boolean(clusterId) &&
          Boolean(densityId) &&
          el.map!.getLayer(`${clusterId}-cluster`) != null &&
          el.map!.getLayer(`${densityId}-heatmap`) != null
        );
      },
      'clustered/heatmap layers never re-applied after the style swap',
      { timeout: 3000 },
    );
    expect(el.map!.getSource(dataLayerResourceId(el, 'pins')) != null).to.be.true;
  });

  it('hit-tests the cluster circle but never the heatmap layer MapLibre cannot query', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    el.dataLayers = [
      { sourceId: 'pins', geojson: POINTS, cluster: {} },
      { sourceId: 'density', geojson: POINTS, kind: 'heatmap' },
    ] as unknown as LyraMap['dataLayers'];
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(
      () => el.map!.getLayer(`${dataLayerResourceId(el, 'pins')}-cluster`) != null,
      'cluster layer never added',
      { timeout: 2000 },
    );
    const clusterId = dataLayerResourceId(el, 'pins');
    const densityId = dataLayerResourceId(el, 'density');

    let queried: string[] = [];
    const hit = {
      type: 'Feature',
      properties: { point_count: 12, point_count_abbreviated: '12' },
      geometry: { type: 'Point', coordinates: [0, 0] },
      layer: { id: `${clusterId}-cluster` },
    };
    el.map!.queryRenderedFeatures = ((_point: unknown, options?: { layers?: string[] }) => {
      queried = options?.layers ?? [];
      return [hit];
    }) as TestMapInstance['queryRenderedFeatures'];

    let detail: { origin?: string; sourceId?: string; feature?: unknown } | undefined;
    el.addEventListener('lr-map-click', (e) => (detail = (e as CustomEvent).detail));
    el.map!.fire('click', { lngLat: { lng: 0, lat: 0 }, point: { x: 5, y: 5 } });

    expect(queried, 'the cluster circle is clickable').to.include(`${clusterId}-cluster`);
    expect(queried, 'a heatmap returns no features, so it is never queried').to.not.include(
      `${densityId}-heatmap`,
    );
    expect(detail!.origin, 'a cluster hit is attributable').to.equal('cluster');
    expect(detail!.sourceId).to.equal('pins');
    expect((detail!.feature as { properties?: { point_count?: number } }).properties!.point_count).to.equal(12);
  });

  /**
   * Records each layer's paint AS ADDED, before the paint-only half of the same apply overwrites it
   * through `setPaintProperty`. Both halves build the cluster colour independently, so a fix applied
   * to only one of them would still leave the observable end state correct -- this is what makes the
   * add-time expression assertable at all.
   */
  function captureAddedLayerPaint(el: LyraMap): Map<string, Record<string, unknown>> {
    const added = new Map<string, Record<string, unknown>>();
    const map = (el['session'] as unknown as { map: { addLayer: (layer: StubLayer) => void } }).map;
    const addLayer = map.addLayer.bind(map);
    map.addLayer = (layer: StubLayer) => {
      added.set(layer.id, { ...(layer.paint ?? {}) });
      addLayer(layer);
    };
    return added;
  }

  it('resolves a var() colour in cluster.colorSteps against the host, on add and on repaint', async () => {
    const el = (await fixture(
      html`<lr-map engine="maplibre" data-lr-theme-scope style="--lr-color-brand: rgb(1, 2, 3); --lr-color-danger: rgb(4, 5, 6)"></lr-map>`,
    )) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    const added = captureAddedLayerPaint(el);
    el.dataLayers = entry({
      cluster: {
        colorSteps: [[0, 'var(--lr-color-brand)'], [25, 'var(--lr-color-danger)']],
      },
    });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    const resolved = [
      'step',
      ['get', 'point_count'],
      'rgb(1, 2, 3)',
      0,
      'rgb(1, 2, 3)',
      25,
      'rgb(4, 5, 6)',
    ];
    expect(
      added.get(`${sourceId}-cluster`)!['circle-color'],
      'maplibre paints to a WebGL canvas and cannot parse a raw var()',
    ).to.deep.equal(resolved);
    expect(
      layers.get(`${sourceId}-cluster`)!.paint!['circle-color'],
      'the paint-only half resolves the same way',
    ).to.deep.equal(resolved);

    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-color-brand', 'rgb(7, 8, 9)');
    el['session'].paint.refreshThemePaint();
    expect(
      (layers.get(`${sourceId}-cluster`)!.paint!['circle-color'] as unknown[])[2],
      'a retheme moves the cluster breaks with everything else',
    ).to.equal('rgb(7, 8, 9)');
  });

  it('uses a cluster-only outline override and restores the layer stroke when it is unset', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" style="--lr-test-cluster-ring: color(srgb 0.25 0.5 0.75)"></lr-map>`)) as LyraMap;
    const { layers, sources } = stubMaplibreMap(el);
    const added = captureAddedLayerPaint(el);
    el.dataLayers = entry({ strokeColor: '#102030', cluster: {
      strokeColor: 'var(--lr-test-cluster-ring)',
    } });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const source = sources.get(sourceId);
    const clusterPaint = () => layers.get(`${sourceId}-cluster`)!.paint!;
    const pinPaint = () => layers.get(`${sourceId}-circle`)!.paint!;
    expect(added.get(`${sourceId}-cluster`)!['circle-stroke-color']).to.equal('rgb(64, 128, 191)');
    expect(clusterPaint()['circle-stroke-color']).to.equal('rgb(64, 128, 191)');
    expect(pinPaint()['circle-color']).to.equal('#102030');

    el.style.setProperty('--lr-test-cluster-ring', 'color(srgb 0.5 0.25 0.75)');
    el['session'].paint.refreshThemePaint();
    expect(clusterPaint()['circle-stroke-color']).to.equal('rgb(128, 64, 191)');
    expect(pinPaint()['circle-color']).to.equal('#102030');

    el.dataLayers = entry({ strokeColor: '#102030', cluster: {} });
    await el.updateComplete;
    expect(sources.get(sourceId)).to.equal(source);
    expect(clusterPaint()['circle-stroke-color']).to.equal('#102030');
    expect(pinPaint()['circle-color']).to.equal('#102030');
  });

  it('ignores unsafe cluster outline descriptors and invalid values without changing pins', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    let getterCalls = 0;
    const cluster = {
      get strokeColor(): string {
        getterCalls++;
        return '#ffffff';
      },
    };
    el.dataLayers = entry({ color: '#123456', cluster });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const aggregate = () => layers.get(`${sourceId}-cluster`)!.paint!['circle-stroke-color'];
    const pin = () => layers.get(`${sourceId}-circle`)!.paint!['circle-color'];
    expect(getterCalls).to.equal(0);
    expect(aggregate()).to.equal('#123456');
    expect(pin()).to.equal('#123456');

    el.dataLayers = entry({ color: '#123456', cluster: { strokeColor: 'url(https://example.invalid/ring)' } });
    await el.updateComplete;
    expect(aggregate()).to.equal('#123456');
    expect(pin()).to.equal('#123456');
    el.dataLayers = entry({ color: '#123456', cluster: { strokeColor: 42 } });
    await el.updateComplete;
    expect(aggregate()).to.equal('#123456');
    expect(pin()).to.equal('#123456');
    el.dataLayers = entry({ color: '#123456', cluster: { strokeColor: 'var(--lr-missing-ring)' } });
    await el.updateComplete;
    expect(aggregate()).to.equal('#123456');
    expect(pin()).to.equal('#123456');
  });

  it('snapshots cluster outline input until dataLayers is assigned again', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers, sources } = stubMaplibreMap(el);
    const cluster = { strokeColor: '#123456' };
    el.dataLayers = entry({ cluster });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const source = sources.get(sourceId);
    const aggregate = () => layers.get(`${sourceId}-cluster`)!.paint!['circle-stroke-color'];
    expect(aggregate()).to.equal('#123456');
    cluster.strokeColor = '#abcdef';
    el['session'].paint.refreshThemePaint();
    expect(aggregate()).to.equal('#123456');
    el.dataLayers = entry({ cluster });
    await el.updateComplete;
    expect(sources.get(sourceId)).to.equal(source);
    expect(aggregate()).to.equal('#abcdef');
  });

  it('emits MapLibre-compatible paint for modern CSS colors in layer, point and cluster stops', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" style="--lr-test-map-paint: color(srgb 0.25 0.5 0.75)"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({
      strokeColor: 'var(--lr-test-map-paint)',
      cluster: { colorSteps: [[0, 'oklch(70% 0.1 200)'], [25, 'rgba(1, 2, 3, 0.5)']] },
      point: { field: 'category', colors: [
        ['home', 'color(srgb 0.25 0.5 0.75)'],
        ['work', 'color-mix(in srgb, red 50%, blue 50%)'],
        ['mixed', 'rgb(100% 0 0)'],
        ['clear', 'color(srgb 1 0 0 / 0)'],
      ] },
    });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    const circle = layers.get(`${sourceId}-circle`)!.paint!;
    const cluster = layers.get(`${sourceId}-cluster`)!.paint!;
    const pointColor = circle['circle-color'] as unknown[];
    const clusterColor = cluster['circle-color'] as unknown[];
    expect(pointColor[3]).to.equal('rgb(64, 128, 191)');
    expect(pointColor[5]).to.equal('rgb(128, 0, 128)');
    expect(pointColor[7]).to.equal('rgb(255, 0, 0)');
    expect(pointColor[9]).to.match(/^rgba\(\d+, \d+, \d+, 0\)$/);
    expect(circle['circle-stroke-color']).to.equal('rgb(64, 128, 191)');
    expect(clusterColor[4]).to.match(/^rgb\(\d+, \d+, \d+\)$/);
    expect(clusterColor[6]).to.equal('rgba(1, 2, 3, 0.5)');

    el.style.setProperty('--lr-test-map-paint', 'color(srgb 0.5 0.25 0.75)');
    el['session'].paint.refreshThemePaint();
    expect(layers.get(`${sourceId}-circle`)!.paint!['circle-stroke-color']).to.equal('rgb(128, 64, 191)');
  });

  it('falls back to a valid tone when a map paint color cannot be resolved', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ color: 'var(--lr-missing-map-color)', strokeColor: 'url(https://example.invalid/x)' });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const fill = layers.get(`${sourceId}-fill`)!.paint!['fill-color'];
    const line = layers.get(`${sourceId}-line`)!.paint!['line-color'];
    expect(fill).to.equal(getComputedStyle(el).getPropertyValue('--lr-color-brand').trim());
    expect(line).to.equal(fill);
  });

  it('resolves a browser system color before passing it to MapLibre paint', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    expect(CSS.supports('color', 'ButtonShadow')).to.be.true;
    el.dataLayers = entry({ strokeColor: 'ButtonShadow' });
    await el.updateComplete;
    const stroke = layers.get(`${dataLayerResourceId(el, 'pins')}-line`)!.paint!['line-color'];
    expect(stroke).to.match(/^rgba?\(/);
    expect(stroke).to.not.equal('ButtonShadow');
  });

  it('keeps map paint valid when modern-color sRGB readback has no canvas context', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    const descriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext');
    const original = HTMLCanvasElement.prototype.getContext;
    setCanvasGetContext(HTMLCanvasElement.prototype, function(contextId, ...args) {
      return contextId === '2d' ? null : Reflect.apply(original, this, [contextId, ...args]);
    });
    try {
      el.dataLayers = entry({ color: 'color(srgb 0.25 0.5 0.75)' });
      await el.updateComplete;
      const fill = layers.get(`${dataLayerResourceId(el, 'pins')}-fill`)!.paint!['fill-color'];
      expect(fill).to.equal(getComputedStyle(el).getPropertyValue('--lr-color-brand').trim());
    } finally {
      if (descriptor) Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', descriptor);
      else delete (HTMLCanvasElement.prototype as unknown as { getContext?: unknown }).getContext;
    }
  });

  it('honours a single-stop heatmap ramp above the auto-prepended transparent floor', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ kind: 'heatmap', heatmap: { stops: [[1, '#ff0000']] } });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(
      layers.get(`${sourceId}-heatmap`)!.paint!['heatmap-color'],
      'one stop plus the floor is already a valid two-stop ramp',
    ).to.deep.equal(['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0, 0, 0, 0)', 1, '#ff0000']);
  });

  it('resolves a var() colour in a single-stop heatmap ramp against the host', async () => {
    const el = (await fixture(
      html`<lr-map engine="maplibre" data-lr-theme-scope style="--lr-color-danger: rgb(4, 5, 6)"></lr-map>`,
    )) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ kind: 'heatmap', heatmap: { stops: [[0.5, 'var(--lr-color-danger)']] } });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(layers.get(`${sourceId}-heatmap`)!.paint!['heatmap-color']).to.deep.equal([
      'interpolate',
      ['linear'],
      ['heatmap-density'],
      0,
      'rgba(0, 0, 0, 0)',
      0.5,
      'rgb(4, 5, 6)',
    ]);
  });

  it('falls back to the token ramp for a lone heatmap stop at density zero', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ kind: 'heatmap', heatmap: { stops: [[0, '#ff0000']] } });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    const ramp = layers.get(`${sourceId}-heatmap`)!.paint!['heatmap-color'] as unknown[];
    expect(ramp.includes('#ff0000'), 'a lone floor stop describes no gradient at all').to.be.false;
    expect(ramp[3], 'the token ramp still starts at density zero').to.equal(0);
    expect(ramp[4]).to.equal('rgba(0, 0, 0, 0)');
    expect(ramp.length, 'a real multi-stop ramp').to.be.greaterThan(6);
  });

  // -------------------------------------------------------------------------
  // Muting a hidden legend category in the rendered MapLibre paint. `hiddenCategories` never
  // assigned must leave the paint object byte-identical -- no opacity key is written at all.
  // -------------------------------------------------------------------------

  const CATEGORY_POINT = {
    field: 'category',
    colors: [['home', 'red'], ['work', 'blue']],
  };

  it('mutes a hidden category through a circle-opacity match expression', async () => {
    const el = await interactiveLegendMap([]);
    const { layers } = stubMaplibreMap(el);
    el.hiddenCategories = ['work'];
    el.dataLayers = entry({ strokeColor: 'green', point: CATEGORY_POINT });
    await el.updateComplete;

    const paint = layers.get(`${dataLayerResourceId(el, 'pins')}-circle`)!.paint!;
    expect(paint['circle-opacity']).to.deep.equal(['match', ['get', 'category'], 'work', 0.15, 1]);
    expect(paint['circle-stroke-opacity']).to.deep.equal(paint['circle-opacity']);
    // Muting never touches color: the category expression is byte-identical to the unmuted one.
    expect(paint['circle-color']).to.deep.equal([
      'match', ['get', 'category'], 'home', 'red', 'work', 'blue', 'green',
    ]);
  });

  it('writes no opacity paint key at all while hiddenCategories is never assigned', async () => {
    const shapes = [
      { strokeColor: 'green', point: CATEGORY_POINT },
      { cluster: {}, strokeColor: 'green', point: CATEGORY_POINT },
      {
        point: {
          ...CATEGORY_POINT,
          icons: [{ value: 'home', path: 'M2 12L12 2L22 12V22H2Z' }],
        },
      },
    ];
    for (const shape of shapes) {
      const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
      const { layers } = stubMaplibreMap(el);
      el.dataLayers = entry(shape);
      await el.updateComplete;
      const sourceId = dataLayerResourceId(el, 'pins');
      const paint = layers.get(`${sourceId}-circle`)!.paint!;
      expect(Object.hasOwn(paint, 'circle-opacity'), JSON.stringify(shape)).to.be.false;
      expect(Object.hasOwn(paint, 'circle-stroke-opacity'), JSON.stringify(shape)).to.be.false;
      const icons = layers.get(`${sourceId}-point-icon`);
      if (icons) expect(Object.hasOwn(icons.paint ?? {}, 'icon-opacity')).to.be.false;
    }
  });

  it('restores opacity once on un-hide and writes nothing further afterwards', async () => {
    const el = await interactiveLegendMap([]);
    const { layers } = stubMaplibreMap(el);
    el.hiddenCategories = ['work'];
    el.dataLayers = entry({ point: CATEGORY_POINT });
    await el.updateComplete;
    const circleId = `${dataLayerResourceId(el, 'pins')}-circle`;

    const map = (el['session'] as unknown as { map: { setPaintProperty: (a: string, b: string, c: unknown) => void } }).map;
    const original = map.setPaintProperty.bind(map);
    const written: string[] = [];
    map.setPaintProperty = (layerId: string, name: string, value: unknown): void => {
      if (layerId === circleId) written.push(name);
      original(layerId, name, value);
    };

    el.hiddenCategories = [];
    await el.updateComplete;
    expect(layers.get(circleId)!.paint!['circle-opacity']).to.equal(1);
    expect(written).to.include('circle-opacity');
    expect(written).to.include('circle-stroke-opacity');

    written.length = 0;
    el.hiddenCategories = [];
    el.requestUpdate('hiddenCategories', ['stale']);
    await el.updateComplete;
    expect(written, 'an already-unmuted source is not rewritten').to.not.include('circle-opacity');
  });

  it('mutes a clustered entry unclustered points without touching its aggregate layers', async () => {
    const el = await interactiveLegendMap([]);
    const { layers } = stubMaplibreMap(el);
    el.hiddenCategories = ['work'];
    el.dataLayers = entry({ cluster: {}, point: CATEGORY_POINT });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(layers.get(`${sourceId}-circle`)!.paint!['circle-opacity']).to.deep.equal([
      'match', ['get', 'category'], 'work', 0.15, 1,
    ]);
    expect(Object.hasOwn(layers.get(`${sourceId}-cluster`)!.paint!, 'circle-opacity')).to.be.false;
    const count = layers.get(`${sourceId}-cluster-count`);
    if (count) expect(Object.hasOwn(count.paint ?? {}, 'icon-opacity')).to.be.false;
  });

  it('mutes point icons on their own iconField and rewrites them at an unchanged icon color', async () => {
    const el = await interactiveLegendMap([]);
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ point: { ...CATEGORY_POINT, iconField: 'symbol',
      icons: [{ value: 'home', path: 'M2 12L12 2L22 12V22H2Z' }] } });
    await el.updateComplete;
    const iconLayerId = `${dataLayerResourceId(el, 'pins')}-point-icon`;
    expect(Object.hasOwn(layers.get(iconLayerId)!.paint ?? {}, 'icon-opacity')).to.be.false;

    el.hiddenCategories = ['work'];
    await el.updateComplete;
    expect(layers.get(iconLayerId)!.paint!['icon-opacity']).to.deep.equal([
      'match', ['get', 'symbol'], 'work', 0.15, 1,
    ]);

    // The icon color is unchanged across this second toggle, which is exactly the state
    // paintPointIcons() early-returns on before it ever reaches the color comparison.
    el.hiddenCategories = ['home'];
    await el.updateComplete;
    expect(layers.get(iconLayerId)!.paint!['icon-opacity']).to.deep.equal([
      'match', ['get', 'symbol'], 'home', 0.15, 1,
    ]);
  });

  it('mutes the icons of a layer added while their category is already hidden', async () => {
    const el = await interactiveLegendMap([]);
    const { layers } = stubMaplibreMap(el);
    el.hiddenCategories = ['home'];
    await el.updateComplete;
    el.dataLayers = entry({ point: { ...CATEGORY_POINT, iconField: 'symbol',
      icons: [{ value: 'home', path: 'M2 12L12 2L22 12V22H2Z' }] } });
    await el.updateComplete;
    expect(layers.get(`${dataLayerResourceId(el, 'pins')}-point-icon`)!.paint!['icon-opacity']).to.deep.equal([
      'match', ['get', 'symbol'], 'home', 0.15, 1,
    ]);
  });

  it('reads the muted opacity from the cascade and falls back when it is unparseable', async () => {
    const { el } = await connectedMapWithoutMaplibre('--lr-map-hidden-category-opacity: 0.4');
    const { layers } = stubMaplibreMap(el);
    el.hiddenCategories = ['work'];
    el.dataLayers = entry({ point: CATEGORY_POINT });
    await el.updateComplete;
    const circleId = `${dataLayerResourceId(el, 'pins')}-circle`;
    expect(layers.get(circleId)!.paint!['circle-opacity']).to.deep.equal([
      'match', ['get', 'category'], 'work', 0.4, 1,
    ]);

    el.style.setProperty('--lr-map-hidden-category-opacity', 'not-a-number');
    el.hiddenCategories = ['home'];
    await el.updateComplete;
    expect(layers.get(circleId)!.paint!['circle-opacity']).to.deep.equal([
      'match', ['get', 'category'], 'home', 0.15, 1,
    ]);
  });

  it('preserves category muting across a live theme repaint', async () => {
    const { el } = await connectedMapWithoutMaplibre('--lr-theme-color-success-fill-loud: rgb(1, 2, 3)');
    const { layers } = stubMaplibreMap(el);
    el.hiddenCategories = ['work'];
    el.dataLayers = entry({ point: { field: 'category',
      colors: [['home', 'var(--lr-color-success)'], ['work', 'blue']] } });
    await el.updateComplete;
    const circle = layers.get(`${dataLayerResourceId(el, 'pins')}-circle`)!;

    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-theme-color-success-fill-loud', 'rgb(4, 5, 6)');
    await waitUntil(() => JSON.stringify(circle.paint!['circle-color']).includes('rgb(4, 5, 6)'));
    expect(circle.paint!['circle-opacity']).to.deep.equal([
      'match', ['get', 'category'], 'work', 0.15, 1,
    ]);
  });

  it('keeps a hidden key that matches no category harmless', async () => {
    const el = await interactiveLegendMap([]);
    const { layers } = stubMaplibreMap(el);
    el.hiddenCategories = ['nowhere'];
    el.dataLayers = entry({ point: CATEGORY_POINT });
    await el.updateComplete;

    const paint = layers.get(`${dataLayerResourceId(el, 'pins')}-circle`)!.paint!;
    expect(paint['circle-opacity']).to.deep.equal(['match', ['get', 'category'], 'nowhere', 0.15, 1]);
    expect((paint['circle-opacity'] as unknown[]).at(-1), 'every real feature keeps opacity 1').to.equal(1);
  });

  it('clears and re-establishes muting across a removeDataLayer and re-add', async () => {
    const el = await interactiveLegendMap([]);
    const { layers } = stubMaplibreMap(el);
    el.hiddenCategories = ['work'];
    el.dataLayers = entry({ point: CATEGORY_POINT });
    await el.updateComplete;
    expect(layers.get(`${dataLayerResourceId(el, 'pins')}-circle`)!.paint!['circle-opacity']).to.not.equal(undefined);

    el.dataLayers = [];
    await el.updateComplete;
    el.hiddenCategories = [];
    await el.updateComplete;
    el.dataLayers = entry({ point: CATEGORY_POINT });
    await el.updateComplete;

    const paint = layers.get(`${dataLayerResourceId(el, 'pins')}-circle`)!.paint!;
    expect(
      Object.hasOwn(paint, 'circle-opacity'),
      'no stale muting entry keeps a re-added source writing an opacity it does not need',
    ).to.be.false;
  });

  it('leaves the MapLibre paint untouched when a legend toggle is vetoed', async () => {
    const el = await interactiveLegendMap([
      { color: '#00f', label: 'Work', pattern: 'dots', value: 'work' },
    ]);
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ point: CATEGORY_POINT });
    await el.updateComplete;
    el.addEventListener('lr-map-legend-toggle-request', (event) => {
      event.preventDefault();
    });

    legendToggles(el)[0]!.click();
    await el.updateComplete;

    const paint = layers.get(`${dataLayerResourceId(el, 'pins')}-circle`)!.paint!;
    expect(Object.hasOwn(paint, 'circle-opacity')).to.be.false;
    expect(el.hiddenCategories).to.deep.equal([]);
  });
});
