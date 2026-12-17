import { fixture, fixtureCleanup, expect, html } from '@open-wc/testing';
import { render } from 'lit';
import '../../lr-map.js';
import { type LyraMapMarkerActivationDetail } from '../../lr-map.js';
import { buildGeoJsonPropertyDiff } from './map.class.js';
import { loadMapDataLayerRuntime } from './map-feature-loader.js';
import { projectGeoJson } from './map-geojson-diff.js';
import '../../../translations/ar.js';
import '../../../translations/fr.js';
import { type LyraMap, LOCAL_STYLE, dataLayerResourceId, choroplethResourceId } from '../../../../test/map-fixtures.js';

// The private paint seams below run synchronously, so the on-demand projection runtime loads first.
before(() => loadMapDataLayerRuntime());

// MapLibre owns WebGL contexts and workers outside the fixture's DOM subtree. Clearing fixtures
// after every test exercises the component's disconnect cleanup before the next map is mounted.
afterEach(() => fixtureCleanup());

// setData() unconditionally re-tiles a whole source. For an animated choropleth -- advancing a step
// every few hundred milliseconds -- that re-tiles every polygon each frame when only the values
// driving the colour ramp changed.
describe('incremental GeoJSON updates', () => {
  const geometry = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };
  const collection = (value: number, geom: unknown = geometry) => ({
    type: 'FeatureCollection',
    features: [{ type: 'Feature', id: 'a', geometry: geom, properties: { value } }],
  });

  it('emits a property-only diff when geometry is reused', () => {
    const diff = buildGeoJsonPropertyDiff(collection(1), collection(2));
    expect(diff).to.not.equal(null);
    expect(diff!.update).to.have.length(1);
    expect(diff!.update[0]!.id).to.equal('a');
    expect(diff!.update[0]!.addOrUpdateProperties).to.deep.equal([{ key: 'value', value: 2 }]);
  });

  it('reports no updates when nothing changed, so the caller can skip the call entirely', () => {
    const diff = buildGeoJsonPropertyDiff(collection(1), collection(1));
    expect(diff!.update).to.have.length(0);
  });

  it('accepts semantically unchanged geometry after the ownership boundary detached it', () => {
    const moved = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };
    const diff = buildGeoJsonPropertyDiff(collection(1), collection(2, moved));
    expect(diff).to.not.equal(null);
    expect(diff!.update[0]!.addOrUpdateProperties).to.deep.equal([{ key: 'value', value: 2 }]);
  });

  it('carries changed retained geometry as newGeometry and refuses the fast path for a changed bbox', () => {
    const changedGeometry = {
      type: 'Polygon',
      coordinates: [[[0, 0], [2, 0], [2, 2], [0, 0]]],
    };
    expect(buildGeoJsonPropertyDiff(collection(1), collection(2, changedGeometry))?.update).to.deep.equal([
      { id: 'a', newGeometry: changedGeometry, addOrUpdateProperties: [{ key: 'value', value: 2 }], removeProperties: [] },
    ]);

    const withBbox = (bbox: readonly number[]) => ({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', id: 'a', bbox, geometry, properties: { value: 1 } },
      ],
    });
    expect(buildGeoJsonPropertyDiff(withBbox([0, 0, 1, 1]), withBbox([0, 0, 2, 2]))).to.equal(
      null
    );
  });

  it('falls back when geometry only spoofs a plain-record constructor', () => {
    const forgedConstructor = function Object(): void {};
    Object.setPrototypeOf(forgedConstructor.prototype, null);
    const geometry = Object.create(forgedConstructor.prototype) as Record<string, unknown>;
    geometry['type'] = 'Point';
    geometry['coordinates'] = [0, 0];

    expect(buildGeoJsonPropertyDiff(collection(1, geometry), collection(2, geometry))).to.equal(null);
  });

  it('falls back when geometry has a cycle instead of admitting an in-progress projection', () => {
    const coordinates: unknown[] = [];
    coordinates.push(coordinates);
    const geometry = { type: 'Point', coordinates };

    expect(buildGeoJsonPropertyDiff(collection(1, geometry), collection(2, geometry))).to.equal(null);
  });

  it('retains completed repeated geometry aliases for the incremental path', () => {
    const beforePoint = [6.13, 49.61];
    const afterPoint = [6.13, 49.61];
    const before = { type: 'MultiPoint', coordinates: [beforePoint, beforePoint] };
    const after = { type: 'MultiPoint', coordinates: [afterPoint, afterPoint] };

    const diff = buildGeoJsonPropertyDiff(collection(1, before), collection(2, after));
    expect(diff).to.not.equal(null);
    expect(diff!.update[0]!.addOrUpdateProperties).to.deep.equal([{ key: 'value', value: 2 }]);
  });

  it('refuses the fast path when a feature has no addressable id', () => {
    const withoutId = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry, properties: { value: 1 } }],
    };
    expect(buildGeoJsonPropertyDiff(withoutId, withoutId)).to.equal(null);
  });

  it('adds and removes stable-id features without replacing the source', () => {
    const two = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', id: 'a', geometry, properties: { value: 1 } },
        { type: 'Feature', id: 'b', geometry, properties: { value: 2 } },
      ],
    };
    const added = buildGeoJsonPropertyDiff(collection(1), two);
    expect(added).to.not.equal(null);
    expect(added!.add?.map((feature) => feature.id)).to.deep.equal(['b']);
    expect(added!.remove ?? []).to.deep.equal([]);

    const removed = buildGeoJsonPropertyDiff(two, collection(1));
    expect(removed).to.not.equal(null);
    expect(removed!.remove).to.deep.equal(['b']);
    expect(removed!.add ?? []).to.deep.equal([]);
  });

  it('preserves observable feature order by minimally removing and re-adding the changed suffix', () => {
    const feature = (id: string) => ({
      type: 'Feature',
      id,
      geometry,
      properties: { value: id },
    });
    const before = {
      type: 'FeatureCollection',
      features: [feature('a'), feature('b'), feature('c')],
    };
    const after = {
      type: 'FeatureCollection',
      features: [feature('b'), feature('a'), feature('c')],
    };

    const diff = buildGeoJsonPropertyDiff(before, after);
    expect(diff).to.not.equal(null);
    expect(diff!.remove).to.deep.equal(['a', 'c']);
    expect(diff!.add?.map((entry) => entry.id)).to.deep.equal(['a', 'c']);
    expect(diff!.update).to.deep.equal([]);
  });

  it('refuses duplicate ids because MapLibre cannot address them without dropping a feature', () => {
    const duplicate = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', id: 'a', geometry, properties: { value: 1 } },
        { type: 'Feature', id: 'a', geometry, properties: { value: 2 } },
      ],
    };
    expect(buildGeoJsonPropertyDiff(collection(1), duplicate)).to.equal(null);
  });

  it('falls back once semantic geometry comparison exhausts its bounded work', () => {
    const geometryWith = (coordinates: readonly number[]) => ({
      type: 'LineString',
      coordinates,
    });
    const before = collection(1, geometryWith(Array.from({ length: 50_001 }, () => 0)));
    const after = collection(2, geometryWith(Array.from({ length: 50_001 }, () => 0)));
    expect(buildGeoJsonPropertyDiff(before, after)).to.equal(null);
  });

  it('reports removed properties so a stale key cannot survive the update', () => {
    const before = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', id: 'a', geometry, properties: { value: 1, stale: true } }],
    };
    const diff = buildGeoJsonPropertyDiff(before, collection(1));
    expect(diff!.update[0]!.removeProperties).to.deep.equal(['stale']);
  });

  it('refuses non-collections rather than guessing', () => {
    expect(buildGeoJsonPropertyDiff(null, collection(1))).to.equal(null);
    expect(buildGeoJsonPropertyDiff(collection(1), undefined)).to.equal(null);
  });

  it('routes add/remove-only diffs through updateData instead of setData', () => {
    const el = document.createElement('lr-map') as LyraMap;
    el.engine = 'maplibre';
    const two = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', id: 'a', geometry, properties: { value: 1 } },
        { type: 'Feature', id: 'b', geometry, properties: { value: 2 } },
      ],
    };
    const diffs: unknown[] = [];
    let replacements = 0;
    type PushGeoJsonSource = {
      setData(): void;
      updateData(diff: unknown): void;
    };
    const source: PushGeoJsonSource = {
      setData: () => {
        replacements += 1;
      },
      updateData: (diff: unknown) => {
        diffs.push(diff);
      },
    };
    const push = (el as unknown as {
      pushGeoJson: (source: PushGeoJsonSource, id: string, value: unknown, projection: unknown) => void;
    }).pushGeoJson.bind(el);
    const pushValue = (value: unknown): void => push(source, 'source', value, projectGeoJson(value));

    pushValue(collection(1));
    replacements = 0;
    diffs.length = 0;
    pushValue(two);
    pushValue(collection(1));

    expect(replacements).to.equal(0);
    expect(diffs).to.have.length(2);
    expect((diffs[0] as { add?: unknown[] }).add).to.have.length(1);
    expect((diffs[1] as { remove?: unknown[] }).remove).to.deep.equal(['b']);
  });

  it('keeps incremental data updates when Lit rebinds unchanged map collections by identity', async () => {
    const mapStyle = LOCAL_STYLE;
    const center = [6, 49] as const;
    let choropleth = {
      sourceId: 'timeline-regions',
      geojson: collection(1),
      field: 'value',
      stops: [[0, '#000000'], [10, '#ffffff']] as const,
    };
    let dataLayers = [{ sourceId: 'timeline-points', geojson: collection(1) }];
    const mount = document.createElement('div');
    const view = () => html`
      <lr-map engine="maplibre"
        .mapStyle=${mapStyle}
        .center=${center}
        .choropleth=${choropleth}
        .dataLayers=${dataLayers}
      ></lr-map>
    `;

    // Render while detached so the instance loader can be replaced before connectedCallback.
    // Re-rendering this same template below exercises Lit's real declarative property writes.
    render(view(), mount);
    const el = mount.querySelector('lr-map') as LyraMap;
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
      new Promise(() => {});
    document.body.append(mount);

    try {
      await el.updateComplete;
      let setStyleCalls = 0;
      let setDataCalls = 0;
      let updateDataCalls = 0;
      let setCenterCalls = 0;
      const sources = new Map<string, {
        data: unknown;
        setData(value: unknown): void;
        updateData(diff: unknown): void;
      }>();
      const layers = new Map<string, Record<string, unknown>>();
      const map = {
        once: () => map,
        setStyle: () => {
          setStyleCalls += 1;
          return map;
        },
        setCenter: () => {
          setCenterCalls += 1;
          return map;
        },
        getSource: (id: string) => sources.get(id),
        addSource: (id: string, spec: { data: unknown }) => {
          const source = {
            data: spec.data,
            setData(value: unknown) {
              setDataCalls += 1;
              this.data = value;
            },
            updateData(_diff: unknown) {
              updateDataCalls += 1;
            },
          };
          sources.set(id, source);
        },
        removeSource: (id: string) => sources.delete(id),
        getLayer: (id: string) => layers.get(id),
        addLayer: (layer: Record<string, unknown>) => layers.set(String(layer['id']), layer),
        removeLayer: (id: string) => layers.delete(id),
        setPaintProperty: () => map,
        getStyle: () => ({ layers: [] }),
        getCanvas: () => document.createElement('canvas'),
      };
      const privateMap = el as unknown as {
        _map: unknown;
        _styleLoaded: boolean;
        applyChoropleth(): void;
        applyDataLayers(): void;
      };
      privateMap._map = map;
      privateMap._styleLoaded = true;
      privateMap.applyDataLayers();
      privateMap.applyChoropleth();

      choropleth = { ...choropleth, geojson: collection(2) };
      dataLayers = [{ ...dataLayers[0]!, geojson: collection(2) }];
      render(view(), mount);
      await el.updateComplete;

      expect(setStyleCalls, 'the unchanged style must not win the update branch').to.equal(0);
      expect(setCenterCalls, 'the unchanged tuple must remain referentially stable').to.equal(0);
      expect(setDataCalls, 'neither source should be fully replaced').to.equal(0);
      expect(updateDataCalls, 'choropleth and dataLayers each update incrementally').to.equal(2);
    } finally {
      mount.remove();
    }
  });

  it('pushes no GeoJSON and repaints nothing when a parent re-renders unchanged configuration', async () => {
    const regions = collection(1);
    // Without feature ids every push of this source would be a full `setData()`.
    const points = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 1] }, properties: {} }],
    };
    const legend = [{ label: 'Low', color: '#000000', pattern: 'solid' as const, value: 'low' }];
    const hidden = ['low'];
    const mount = document.createElement('div');
    const view = () => html`
      <lr-map engine="maplibre"
        .mapStyle=${LOCAL_STYLE}
        .choropleth=${{ sourceId: 'regions', geojson: regions, field: 'value', stops: [[0, '#000000'], [10, '#ffffff']] }}
        .dataLayers=${[{ sourceId: 'points', geojson: points, tone: 'success' }]}
        .legend=${legend}
        .hiddenCategories=${hidden}
      ></lr-map>
    `;
    render(view(), mount);
    const el = mount.querySelector('lr-map') as LyraMap;
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
      new Promise(() => {});
    document.body.append(mount);

    try {
      await el.updateComplete;
      const calls = { setData: 0, updateData: 0, setPaintProperty: 0 };
      const sources = new Map<string, unknown>();
      const layers = new Map<string, Record<string, unknown>>();
      const map = {
        once: () => map,
        setStyle: () => map,
        setCenter: () => map,
        getSource: (id: string) => sources.get(id),
        addSource: (id: string) => {
          sources.set(id, {
            setData: () => { calls.setData += 1; },
            updateData: () => { calls.updateData += 1; },
          });
        },
        removeSource: (id: string) => sources.delete(id),
        getLayer: (id: string) => layers.get(id),
        addLayer: (layer: Record<string, unknown>) => layers.set(String(layer['id']), layer),
        removeLayer: (id: string) => layers.delete(id),
        setPaintProperty: () => {
          calls.setPaintProperty += 1;
          return map;
        },
        getStyle: () => ({ layers: [] }),
        getCanvas: () => document.createElement('canvas'),
      };
      const privateMap = el as unknown as {
        _map: unknown;
        _styleLoaded: boolean;
        applyChoropleth(): void;
        applyDataLayers(): void;
      };
      privateMap._map = map;
      privateMap._styleLoaded = true;
      privateMap.applyDataLayers();
      privateMap.applyChoropleth();
      calls.setData = 0;
      calls.updateData = 0;
      calls.setPaintProperty = 0;

      render(view(), mount);
      await el.updateComplete;
      render(view(), mount);
      await el.updateComplete;
      expect([calls.setData, calls.updateData]).to.deep.equal([0, 0]);

      calls.setPaintProperty = 0;
      el.hiddenCategories = hidden;
      el.legend = legend;
      await el.updateComplete;
      expect(calls.setPaintProperty).to.equal(0);
    } finally {
      mount.remove();
    }
  });
});

describe('descriptor-safe map data projections', () => {
  interface StubLayer {
    id: string;
    type: string;
    source: string;
    paint?: Record<string, unknown>;
    layout?: Record<string, unknown>;
    filter?: unknown;
  }

  function descriptorProxy<T extends object>(
    target: T,
    reads: Record<string, number>,
  ): T {
    return new Proxy(target, {
      get(): never {
        throw new Error('projected map records must not be read directly');
      },
      getOwnPropertyDescriptor(value, property): PropertyDescriptor | undefined {
        const key = String(property);
        reads[key] = (reads[key] ?? 0) + 1;
        return Reflect.getOwnPropertyDescriptor(value, property);
      },
    });
  }

  function assertReadOnce(reads: Record<string, number>, keys: readonly string[]): void {
    for (const key of keys) {
      expect(reads[key], `${key} is projected once`).to.equal(1);
    }
  }

  function installProjectionMap(el: LyraMap): {
    sources: Map<string, Record<string, unknown>>;
    layers: Map<string, StubLayer>;
  } {
    const sources = new Map<string, Record<string, unknown>>();
    const layers = new Map<string, StubLayer>();
    const map = {
      getSource: (id: string) =>
        sources.has(id)
          ? {
              setData: (data: unknown) => {
                sources.get(id)!['data'] = data;
              },
              updateData: (diff: unknown) => {
                sources.get(id)!['diff'] = diff;
              },
            }
          : undefined,
      addSource: (id: string, source: Record<string, unknown>) => {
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
        if (!layer) throw new Error(`missing layer ${layerId}`);
        layer.paint = { ...(layer.paint ?? {}), [name]: value };
      },
      getStyle: () => ({ glyphs: 'https://example.invalid/{range}.pbf', layers: [] }),
    };
    const privateMap = el as unknown as { _map: unknown; _styleLoaded: boolean };
    privateMap._map = map;
    privateMap._styleLoaded = true;
    return { sources, layers };
  }

  it('skips hostile gradient stops by descriptor while retaining later valid stops in bounded order', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const stops: unknown[] = [];
    Object.defineProperty(stops, '0', {
      enumerable: true,
      get(): never {
        throw new Error('hostile gradient stop getter');
      },
    });
    stops[1] = [50, '#6baed6'];
    stops[2] = [100, '#08306b'];

    el.legendGradient = stops as unknown as typeof el.legendGradient;
    await el.updateComplete;

    expect(el.legendGradient).to.deep.equal([
      [50, '#6baed6'],
      [100, '#08306b'],
    ]);
    expect(
      el.shadowRoot!.querySelectorAll('[part="legend-gradient"]').length,
    ).to.equal(1);
  });

  it('projects a choropleth once, retaining its opaque GeoJSON identity without direct source reads', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = installProjectionMap(el);
    const geojson = {
      type: 'FeatureCollection',
      features: [],
    } as const;
    const stopReads: Record<string, number> = {};
    const stops = descriptorProxy(
      [[0, '#000000'], [10, '#ffffff']] as unknown as { readonly [key: number]: unknown },
      stopReads,
    );
    const reads: Record<string, number> = {};
    const source = descriptorProxy(
      {
        sourceId: 'regions',
        geojson,
        field: 'score',
        stops,
        interpolation: 'step',
        stepBaseColor: '#101010',
      },
      reads,
    );

    el.choropleth = source as unknown as typeof el.choropleth;
    await el.updateComplete;

    const sourceId = choroplethResourceId(el);
    expect(sources.get(sourceId)!['data']).to.equal(geojson);
    expect(layers.get(`${sourceId}-fill`)!.paint!['fill-color']).to.deep.equal([
      'step',
      ['get', 'score'],
      '#101010',
      0,
      '#000000',
      10,
      '#ffffff',
    ]);
    assertReadOnce(reads, ['sourceId', 'geojson', 'field', 'stops', 'interpolation', 'stepBaseColor']);
    assertReadOnce(stopReads, ['length', '0', '1']);
  });

  it('keeps an admitted hostile GeoJSON payload opaque after its descriptor-safe projection', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources } = installProjectionMap(el);
    const geojsonReads: Record<string, number> = {};
    const geojson = descriptorProxy(
      {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            id: 'region',
            geometry: null,
            properties: { score: 1 },
          },
        ],
      },
      geojsonReads,
    );
    const reads: Record<string, number> = {};
    const source = descriptorProxy(
      {
        sourceId: 'opaque-regions',
        geojson,
        field: 'score',
        stops: [[0, '#000000'], [10, '#ffffff']],
      },
      reads,
    );

    el.choropleth = source as unknown as typeof el.choropleth;
    await el.updateComplete;

    expect(sources.get(choroplethResourceId(el))!['data']).to.equal(geojson);
    assertReadOnce(reads, ['sourceId', 'geojson', 'field', 'stops']);
    expect(geojsonReads['features'] ?? 0, 'the payload is never directly read').to.equal(1);
    expect(geojsonReads['type'] ?? 0, 'the payload type is copied once').to.equal(1);

    const nextGeojsonReads: Record<string, number> = {};
    const nextGeojson = descriptorProxy(
      {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            id: 'region',
            geometry: null,
            properties: { score: 2 },
          },
        ],
      },
      nextGeojsonReads,
    );
    const nextSource = descriptorProxy(
      {
        sourceId: 'opaque-regions',
        geojson: nextGeojson,
        field: 'score',
        stops: [[0, '#000000'], [10, '#ffffff']],
      },
      {},
    );

    el.choropleth = nextSource as unknown as typeof el.choropleth;
    await el.updateComplete;

    expect(sources.get(choroplethResourceId(el))!['diff']).to.deep.equal({
      update: [
        {
          id: 'region',
          addOrUpdateProperties: [{ key: 'score', value: 2 }],
          removeProperties: [],
        },
      ],
    });
    expect(nextGeojsonReads['features'] ?? 0, 'the update source is never directly read').to.equal(1);
    expect(nextGeojsonReads['type'] ?? 0, 'the update type is copied once').to.equal(1);
  });

  it('keeps the oversized-property diagnostic when a feature cannot use the id-based diff', async () => {
    const warningKey = 'lyra-map-untileable-property:choropleth:population';
    (globalThis as unknown as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.delete(warningKey);
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
    try {
      const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
      installProjectionMap(el);
      el.choropleth = {
        sourceId: 'unaddressable-diagnostic',
        geojson: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [0, 0] },
              properties: { population: Number.MAX_SAFE_INTEGER + 1 },
            },
          ],
        },
        field: 'population',
        stops: [[0, '#000000'], [1, '#ffffff']],
      };
      await el.updateComplete;
    } finally {
      console.warn = originalWarn;
    }
    expect(warnings.some((warning) => warning.includes('population'))).to.be.true;
  });

  it('contains hostile nested layer branches, retains later first-valid duplicates, and keeps cluster and heatmap GeoJSON opaque', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = installProjectionMap(el);
    const clusterGeojson = { type: 'FeatureCollection', features: [] } as const;
    const heatmapGeojson = { type: 'FeatureCollection', features: [] } as const;
    const invalid = {
      sourceId: 'pins',
      get geojson(): never {
        throw new Error('invalid duplicate must not reserve its source id');
      },
    };
    const clusterReads: Record<string, number> = {};
    const cluster = descriptorProxy(
      {
        radius: 36,
        maxZoom: 12,
        radiusSteps: [[0, 12], [10, 20]],
        colorSteps: [[0, '#111111'], [10, '#222222']],
        countFont: ['Inter'],
        countColor: '#123456',
        countHaloColor: '#ffffff',
        countHaloWidth: 2,
      },
      clusterReads,
    );
    const clusterReadsTopLevel: Record<string, number> = {};
    const clustered = descriptorProxy(
      {
        sourceId: 'pins',
        geojson: clusterGeojson,
        cluster,
      },
      clusterReadsTopLevel,
    );
    const heatmapReads: Record<string, number> = {};
    const heatmap = descriptorProxy(
      {
        weightField: 'magnitude',
        weightRange: [0, 10],
        stops: [[0, 'rgba(0, 0, 0, 0)'], [1, '#ff0000']],
        radius: [[4, 12], [8, 24]],
        intensity: 2,
        opacity: 0.5,
      },
      heatmapReads,
    );
    const heatmapReadsTopLevel: Record<string, number> = {};
    const heatmapped = descriptorProxy(
      {
        sourceId: 'density',
        geojson: heatmapGeojson,
        kind: 'heatmap',
        heatmap,
      },
      heatmapReadsTopLevel,
    );

    el.dataLayers = [invalid, clustered, heatmapped] as unknown as typeof el.dataLayers;
    await el.updateComplete;

    const pinsId = dataLayerResourceId(el, 'pins');
    const densityId = dataLayerResourceId(el, 'density');
    expect(sources.get(pinsId)!['data']).to.equal(clusterGeojson);
    expect(sources.get(pinsId)!['clusterRadius']).to.equal(36);
    expect(sources.get(densityId)!['data']).to.equal(heatmapGeojson);
    expect(layers.get(`${densityId}-heatmap`)!.paint!['heatmap-opacity']).to.equal(0.5);
    expect([...sources.values()].map((source) => source['data'])).to.deep.equal([
      clusterGeojson,
      heatmapGeojson,
    ]);
    assertReadOnce(clusterReadsTopLevel, ['sourceId', 'geojson', 'cluster']);
    assertReadOnce(clusterReads, [
      'radius', 'maxZoom', 'radiusSteps', 'colorSteps', 'countFont',
      'countColor', 'countHaloColor', 'countHaloWidth',
    ]);
    assertReadOnce(heatmapReadsTopLevel, ['sourceId', 'geojson', 'kind', 'heatmap']);
    assertReadOnce(heatmapReads, ['weightField', 'weightRange', 'stops', 'radius', 'intensity', 'opacity']);
  });

  it('retains a valid marker after a hostile duplicate and keeps unsafeHtml opaque for peer and activation paths', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const htmlValues: unknown[] = [];
    class FakePopup {
      setHTML(value: unknown): this {
        htmlValues.push(value);
        return this;
      }

      setText(): this {
        return this;
      }
    }
    class FakeMarker {
      private popup: FakePopup | undefined;
      readonly element = document.createElement('button');

      setLngLat(): this {
        return this;
      }

      setPopup(popup: FakePopup | undefined): this {
        this.popup = popup;
        return this;
      }

      getPopup(): FakePopup | undefined {
        return this.popup;
      }

      getElement(): HTMLElement {
        return this.element;
      }

      addTo(): this {
        return this;
      }

      remove(): void {}
    }
    const privateMap = el as unknown as {
      _map: unknown;
      _maplibreModule: unknown;
    };
    privateMap._map = {};
    privateMap._maplibreModule = { Marker: FakeMarker, Popup: FakePopup };
    const invalid = {
      id: 'station',
      lngLat: [0, 0],
      get label(): never {
        throw new Error('hostile marker must not reserve a duplicate id');
      },
    };
    let opaqueReflectionAttempts = 0;
    const unsafeHtml = new Proxy(Object.create(null), {
      ownKeys(): never {
        opaqueReflectionAttempts += 1;
        throw new Error('opaque unsafeHtml must not be reflected');
      },
    });
    const reads: Record<string, number> = {};
    const marker = descriptorProxy(
      {
        id: 'station',
        lngLat: [6.13, 49.61],
        label: 'Station',
        unsafeHtml,
      },
      reads,
    );

    el.markers = [invalid, marker] as unknown as typeof el.markers;
    await el.updateComplete;

    const instances = (el as unknown as { _markerInstances: Map<string, unknown> })._markerInstances;
    expect(instances.size).to.equal(1);
    expect(htmlValues.length).to.equal(1);
    expect(htmlValues[0]).to.equal(unsafeHtml);
    assertReadOnce(reads, ['id', 'lngLat', 'label', 'unsafeHtml']);

    const activationDetails: (LyraMapMarkerActivationDetail | null)[] = [];
    el.addEventListener('lr-map-marker-activate', (event) => {
      activationDetails.push(event.detail as LyraMapMarkerActivationDetail | null);
    });
    const markerInstance = [...instances.values()][0] as { getElement(): HTMLElement };
    markerInstance.getElement().click();

    expect(activationDetails).to.have.length(1);
    expect(activationDetails[0]).to.not.equal(null);
    expect(Object.isFrozen(activationDetails[0]!.marker)).to.be.true;
    expect(activationDetails[0]!.marker.unsafeHtml).to.equal(unsafeHtml);
    expect(opaqueReflectionAttempts).to.equal(0);
  });
});
