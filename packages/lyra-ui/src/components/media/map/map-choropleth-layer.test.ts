import { aTimeout, fixture, fixtureCleanup, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-map.js';
import { type LyraMapMarkerActivationDetail, type LyraMapStyleSpecification } from '../../lr-map.js';
import { loadMaplibre } from './map-loader.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { mapMarkerRuntimeStyles } from './map-marker-runtime.styles.js';
import { loadMapDataLayerRuntime } from './map-feature-loader.js';
import { MapMarkerRuntime } from './map-marker-runtime.js';
import { setMapCanvasReadyCallback } from '../../../internal/map-canvas-ready.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../../translations/ar.js';
import '../../../translations/fr.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { type TestMapInstance, type LyraMap, LOCAL_STYLE, waitUntilMapLoaded, choropleth } from '../../../../test/map-fixtures.js';
import { connectedMapWithoutMaplibre } from '../../../../test/map-fixtures.js';

// The private paint seams below run synchronously, so the on-demand projection runtime loads first.
before(() => loadMapDataLayerRuntime());

// MapLibre owns WebGL contexts and workers outside the fixture's DOM subtree. Clearing fixtures
// after every test exercises the component's disconnect cleanup before the next map is mounted.
afterEach(() => fixtureCleanup());

it('paints a data layer fill and stroke from separate colors when both are given', async () => {
  // A fill and its outline want opposite things on a choropleth-plus-overlay map: the fill competes
  // for area and must sit quiet, while the 1px outline competes with nothing and is the only thing
  // keeping a no-data region's shape readable. Deriving one from the other measured 1.41:1 against
  // a light basemap -- under WCAG 1.4.11's 3:1 floor for graphical objects.
  const { wrapper, el } = await connectedMapWithoutMaplibre();
  try {
    const added: { id: string; paint: Record<string, unknown> }[] = [];
    const fakeMap = {
      getSource: (): undefined => undefined,
      addSource(): void {},
      getLayer: (): undefined => undefined,
      addLayer(spec: { id: string; paint?: Record<string, unknown> }): void {
        added.push({ id: spec.id, paint: spec.paint ?? {} });
      },
      setPaintProperty(): void {},
      remove(): void {},
    };
    const privateMap = el['session'] as unknown as { map?: unknown; layers: { applyDataLayers(): void }; };
    privateMap.map = fakeMap;
    el.dataLayers = [{
      sourceId: 'zones',
      geojson: { type: 'FeatureCollection', features: [] },
      color: 'rgb(1, 2, 3)',
      strokeColor: 'rgb(9, 8, 7)',
    }] as never;
    await el.updateComplete;
    privateMap.layers.applyDataLayers();

    const fill = added.find((layer) => layer.id.endsWith('-fill'));
    const line = added.find((layer) => layer.id.endsWith('-line'));
    const circle = added.find((layer) => layer.id.endsWith('-circle'));
    expect(fill?.paint['fill-color'], 'the fill takes color').to.equal('rgb(1, 2, 3)');
    expect(line?.paint['line-color'], 'the outline takes strokeColor').to.equal('rgb(9, 8, 7)');
    expect(circle?.paint['circle-color'], 'points follow the stroke too').to.equal('rgb(9, 8, 7)');
  } finally {
    wrapper.remove();
  }
});

it('falls back through strokeColor to color to tone', async () => {
  const { wrapper, el } = await connectedMapWithoutMaplibre();
  try {
    const added: { id: string; paint: Record<string, unknown> }[] = [];
    const fakeMap = {
      getSource: (): undefined => undefined,
      addSource(): void {},
      getLayer: (): undefined => undefined,
      addLayer(spec: { id: string; paint?: Record<string, unknown> }): void {
        added.push({ id: spec.id, paint: spec.paint ?? {} });
      },
      setPaintProperty(): void {},
      remove(): void {},
    };
    const privateMap = el['session'] as unknown as { map?: unknown; layers: { applyDataLayers(): void }; };
    privateMap.map = fakeMap;
    el.dataLayers = [{
      sourceId: 'zones',
      geojson: { type: 'FeatureCollection', features: [] },
      color: 'rgb(1, 2, 3)',
    }] as never;
    await el.updateComplete;
    privateMap.layers.applyDataLayers();

    const line = added.find((layer) => layer.id.endsWith('-line'));
    expect(line?.paint['line-color'], 'an unset strokeColor follows color').to.equal('rgb(1, 2, 3)');
  } finally {
    wrapper.remove();
  }
});

it('leaves a tone-only data layer painting exactly as before', async () => {
  const { wrapper, el } = await connectedMapWithoutMaplibre();
  try {
    const added: { id: string; paint: Record<string, unknown> }[] = [];
    const fakeMap = {
      getSource: (): undefined => undefined,
      addSource(): void {},
      getLayer: (): undefined => undefined,
      addLayer(spec: { id: string; paint?: Record<string, unknown> }): void {
        added.push({ id: spec.id, paint: spec.paint ?? {} });
      },
      setPaintProperty(): void {},
      remove(): void {},
    };
    const privateMap = el['session'] as unknown as { map?: unknown; layers: { applyDataLayers(): void }; };
    privateMap.map = fakeMap;
    el.dataLayers = [{
      sourceId: 'zones',
      tone: 'success',
      geojson: { type: 'FeatureCollection', features: [] },
    }];
    await el.updateComplete;
    privateMap.layers.applyDataLayers();

    const fill = added.find((layer) => layer.id.endsWith('-fill'));
    const line = added.find((layer) => layer.id.endsWith('-line'));
    expect(
      fill?.paint['fill-color'] === line?.paint['line-color'],
      'with no explicit colors, fill and stroke still share the tone',
    ).to.be.true;
    expect(String(fill?.paint['fill-color'] ?? ''), 'and it is a real color').to.not.equal('');
  } finally {
    wrapper.remove();
  }
});

it('repaints applied layers once after an ancestor theme mutation without touching map structure or data', async () => {
  const { wrapper, el } = await connectedMapWithoutMaplibre();
  try {
    // Let connection/render mutations drain before arming the fake map; the assertion below then
    // belongs solely to the one synchronous ancestor-theme change batch.
    await aTimeout(0);
    const paintCalls: Array<{ layerId: string; name: string; value: unknown }> = [];
    const nonPaintCalls: string[] = [];
    const fakeMap = {
      getSource(): undefined {
        nonPaintCalls.push('getSource');
        return undefined;
      },
      addSource(): void {
        nonPaintCalls.push('addSource');
      },
      removeSource(): void {
        nonPaintCalls.push('removeSource');
      },
      getLayer(): undefined {
        nonPaintCalls.push('getLayer');
        return undefined;
      },
      addLayer(): void {
        nonPaintCalls.push('addLayer');
      },
      removeLayer(): void {
        nonPaintCalls.push('removeLayer');
      },
      setStyle(): void {
        nonPaintCalls.push('setStyle');
      },
      setPaintProperty(layerId: string, name: string, value: unknown): void {
        paintCalls.push({ layerId, name, value });
      },
      remove(): void {},
    };
    const privateMap = el['session'] as unknown as {
      map?: unknown; styleLoaded: boolean;
      fill: { fillLayerId?: string; };
      layers: { sourceIds: Map<string, string>; };
    };
    el.dataLayers = [{
      sourceId: 'zones',
      tone: 'success',
      geojson: { type: 'FeatureCollection', features: [] },
    }];
    await el.updateComplete;
    privateMap.map = fakeMap;
    privateMap.styleLoaded = true;
    privateMap.fill.fillLayerId = 'regions-fill';
    privateMap.layers.sourceIds = new Map([['zones', 'lr-data-layer-0']]);

    wrapper.setAttribute('data-theme', 'dark');
    wrapper.style.setProperty('--lr-map-choropleth-fill-opacity', '0.42');
    wrapper.setAttribute('data-lr-theme-scope', '');
    wrapper.style.setProperty('--lr-theme-color-success-fill-loud', 'rgb(4, 5, 6)');
    await aTimeout(0);

    const successColor = getComputedStyle(el).getPropertyValue('--lr-color-success').trim();
    expect(getComputedStyle(el).getPropertyValue('--lr-map-choropleth-fill-opacity').trim()).to.equal('0.42');
    expect(paintCalls).to.deep.equal([
      { layerId: 'regions-fill', name: 'fill-opacity', value: 0.42 },
      { layerId: 'lr-data-layer-0-fill', name: 'fill-color', value: successColor },
      { layerId: 'lr-data-layer-0-fill', name: 'fill-opacity', value: 0.42 },
      { layerId: 'lr-data-layer-0-line', name: 'line-color', value: successColor },
      { layerId: 'lr-data-layer-0-circle', name: 'circle-color', value: successColor },
    ]);
    expect(nonPaintCalls).to.deep.equal([]);
  } finally {
    wrapper.remove();
  }
});

it('does not mark an empty-stops choropleth as applied, so a later non-empty update for the same sourceId still creates the fill layer', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  el.choropleth = choropleth('empty-stops', []);
  await el.updateComplete;

  // An empty `stops` array can't build a valid `interpolate` expression, so no
  // fill layer should be considered applied for it.
  expect(el.map!.getLayer('empty-stops-fill') == null).to.be.true;

  el.choropleth = choropleth('empty-stops', [
    [0, '#000000'],
    [10, '#ffffff'],
  ]);
  await el.updateComplete;
  await waitUntil(
    () => el.map!.getLayer('empty-stops-fill') != null,
    'layer never added once stops became non-empty',
    { timeout: 2000 },
  );

  expect(el.map!.getSource('empty-stops') != null).to.be.true;
  expect(el.map!.getPaintProperty('empty-stops-fill', 'fill-color')).to.deep.equal([
    'interpolate',
    ['linear'],
    ['get', 'value'],
    0,
    '#000000',
    10,
    '#ffffff',
  ]);
});

it('adds the choropleth GeoJSON source without promoteId, so a top-level Feature.id is preserved instead of requiring a duplicate properties.id', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  let addSourceOptions: unknown;
  const originalAddSource = el.map!.addSource.bind(el.map);
  el.map!.addSource = ((id: string, options: unknown) => {
    addSourceOptions = options;
    return originalAddSource(id, options as never);
  }) as TestMapInstance['addSource'];

  el.choropleth = choropleth('promote-id-check', [
    [0, '#000000'],
    [10, '#ffffff'],
  ]);
  await el.updateComplete;
  await waitUntil(() => el.map!.getSource('promote-id-check') != null, 'source never added', {
    timeout: 2000,
  });

  expect(addSourceOptions).to.not.have.property('promoteId');
});

it('fires lr-map-click with the lngLat and no feature when there is no choropleth', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  // Pointer interaction starts once the style can be hit-tested.
  await el.whenStyleReady();

  let detail: { lngLat: [number, number]; feature?: unknown } | undefined;
  el.addEventListener('lr-map-click', (e) => (detail = (e as CustomEvent).detail));
  el.map!.fire('click', { lngLat: { lng: 1, lat: 2 }, point: { x: 0, y: 0 } });

  expect(detail).to.exist;
  expect(detail!.lngLat).to.deep.equal([1, 2]);
  expect(detail!.feature).to.be.undefined;
});

it('detaches and freezes lr-map-click coordinates while retaining the feature identity', () => {
  type MapClickDetail = {
    readonly lngLat: readonly [number, number];
    readonly feature: object | undefined;
  };
  type MapClickEmitter = {
    emit(name: 'lr-map-click', detail: MapClickDetail): CustomEvent<MapClickDetail>;
  };

  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  const lngLat: [number, number] = [7, 8];
  const feature = { id: 'station' };
  const source = { lngLat, feature };
  const event = (el as unknown as MapClickEmitter).emit('lr-map-click', source);

  lngLat[0] = 99;
  expect(event.detail === source).to.equal(false);
  expect(event.detail.lngLat === lngLat).to.equal(false);
  expect(event.detail.lngLat).to.deep.equal([7, 8]);
  expect(event.detail.feature === feature).to.equal(true);
  expect(Object.isFrozen(event.detail)).to.equal(true);
  expect(Object.isFrozen(event.detail.lngLat)).to.equal(true);
});

it('attaches the clicked choropleth feature to lr-map-click when one exists at the point', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  el.choropleth = choropleth('click-choropleth', [
    [0, '#000000'],
    [10, '#ffffff'],
  ]);
  await el.updateComplete;
  await waitUntil(() => el.map!.getLayer('click-choropleth-fill') != null, 'layer never added', {
    timeout: 2000,
  });

  // queryRenderedFeatures requires the layer to actually be painted on screen,
  // which real raster/vector tiles aren't guaranteed to be in a headless test —
  // stub it to deterministically simulate a hit under the click point.
  const fakeFeature = {
    type: 'Feature',
    properties: { value: 5 },
    geometry: { type: 'Point', coordinates: [0, 0] },
    layer: { id: 'click-choropleth-fill' },
  };
  el.map!.queryRenderedFeatures = (() => [fakeFeature]) as TestMapInstance['queryRenderedFeatures'];

  let detail: { lngLat: [number, number]; feature?: unknown } | undefined;
  el.addEventListener('lr-map-click', (e) => (detail = (e as CustomEvent).detail));
  el.map!.fire('click', { lngLat: { lng: 3, lat: 4 }, point: { x: 10, y: 10 } });

  expect(detail).to.exist;
  expect(detail!.lngLat).to.deep.equal([3, 4]);
  expect(detail!.feature).to.equal(fakeFeature);
});

it('does not query the choropleth fill layer on click before it has been added to the style', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  el.choropleth = choropleth('vanishing-choropleth', [
    [0, '#000000'],
    [10, '#ffffff'],
  ]);
  await el.updateComplete;
  await waitUntilMapLoaded(el);
  await waitUntil(() => el.map!.getLayer('vanishing-choropleth-fill') != null, 'layer never added', {
    timeout: 2000,
  });
  // Deterministically reproduces "the click handler's own fillLayerId bookkeeping still
  // names a layer, but that id no longer exists in the live style" -- previously this test tried
  // to observe that same state by reading el.map before its real async 'load' event (and
  // therefore applyChoropleth()) had fired, racing real browser/GL timing. That race was the
  // actual cause of two separate CI failures (a WebKit full-engine shard, then Safari's "Test All
  // Browsers" job): on a fast runner 'load' can win before any poll notices, so the layer already
  // existed by the time the old assertion ran. Removing the real maplibre-gl layer directly, once
  // it has genuinely been added, exercises the exact same click-handler branch
  // (candidate!.getLayer(fillLayerId) ? query : []) with no timing dependency at all.
  el.map!.removeLayer('vanishing-choropleth-fill');
  expect(el.map!.getLayer('vanishing-choropleth-fill') == null).to.be.true;

  let queried = false;
  const original = el.map!.queryRenderedFeatures.bind(el.map);
  el.map!.queryRenderedFeatures = ((...args: Parameters<typeof original>) => {
    queried = true;
    return original(...args);
  }) as TestMapInstance['queryRenderedFeatures'];

  let detail: { lngLat: [number, number]; feature?: unknown } | undefined;
  el.addEventListener('lr-map-click', (e) => (detail = (e as CustomEvent).detail));
  el.map!.fire('click', { lngLat: { lng: 5, lat: 6 }, point: { x: 0, y: 0 } });

  // Querying a layer id that doesn't exist yet in the style fires a maplibre-gl
  // error event; the click handler must check the layer exists first instead.
  expect(queried).to.be.false;
  expect(detail).to.exist;
  expect(detail!.feature).to.be.undefined;
});

it('removes the choropleth layer and source when choropleth is cleared', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  el.choropleth = choropleth('regions', [
    [0, '#fff'],
    [10, '#000'],
  ]);
  await el.updateComplete;
  await waitUntil(() => el.map!.getLayer('regions-fill') != null, 'layer never added', {
    timeout: 2000,
  });

  expect(el.map!.getLayer('regions-fill') != null).to.be.true;
  expect(el.map!.getSource('regions') != null).to.be.true;

  el.choropleth = undefined;
  await el.updateComplete;

  expect(el.map!.getLayer('regions-fill') == null).to.be.true;
  expect(el.map!.getSource('regions') == null).to.be.true;
});

it('removes the old choropleth layer/source when sourceId changes', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  el.choropleth = choropleth('regions-a', [
    [0, '#fff'],
    [10, '#000'],
  ]);
  await el.updateComplete;
  await waitUntil(() => el.map!.getLayer('regions-a-fill') != null, 'layer never added', {
    timeout: 2000,
  });

  el.choropleth = choropleth('regions-b', [
    [0, '#fff'],
    [10, '#000'],
  ]);
  await el.updateComplete;

  expect(el.map!.getLayer('regions-a-fill') == null).to.be.true;
  expect(el.map!.getSource('regions-a') == null).to.be.true;
  expect(el.map!.getLayer('regions-b-fill') != null).to.be.true;
  expect(el.map!.getSource('regions-b') != null).to.be.true;
});

it('calls setStyle when mapStyle changes after the map has mounted', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  let calledWith: unknown;
  el.map!.setStyle = ((style: unknown) => {
    calledWith = style;
    return el.map;
  }) as TestMapInstance['setStyle'];

  const NEXT_STYLE = {
    ...LOCAL_STYLE,
    sources: { demo2: LOCAL_STYLE.sources.demo },
  } satisfies LyraMapStyleSpecification;
  el.mapStyle = NEXT_STYLE;
  await el.updateComplete;

  expect(calledWith).to.deep.equal(NEXT_STYLE);
  expect(calledWith).not.to.equal(NEXT_STYLE);
  expect(Object.isFrozen(calledWith)).to.be.true;
  expect(
    Object.isFrozen((calledWith as typeof NEXT_STYLE).sources)
  ).to.be.true;
});

it('accepts the string style-URL form of mapStyle and passes it through to setStyle, not just the StyleSpecification object form', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  let calledWith: unknown;
  el.map!.setStyle = ((style: unknown) => {
    calledWith = style;
    return el.map;
  }) as TestMapInstance['setStyle'];

  el.mapStyle = 'https://example.test/lr-map-style.json';
  await el.updateComplete;

  expect(calledWith).to.equal('https://example.test/lr-map-style.json');
});

it('constructs the underlying maplibregl.Map with a string style-URL mapStyle set from initial mount, and maplibre-gl actually requests and loads it as a style', async function () {
  requireWebgl2.call(this);
  // Fully stubbed (never touches the real network, so this doesn't depend on
  // outbound network access being available in CI) -- proves the string
  // flowed all the way into maplibre-gl's own style-loading request and
  // successfully loaded, not merely that `new Map({ style })` accepted a
  // string without throwing synchronously.
  const requestedUrls: string[] = [];
  const originalFetch = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.includes('lr-map-style.json')) {
      requestedUrls.push(url);
      return Promise.resolve(
        new Response(JSON.stringify(LOCAL_STYLE), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }
    return originalFetch(input, init);
  }) as typeof window.fetch;

  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  el.mapStyle = 'https://example.test/lr-map-style.json';
  document.body.appendChild(el);
  try {
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    await waitUntil(
      () => requestedUrls.length > 0,
      'the string mapStyle was never requested as a style',
      { timeout: 2000 },
    );
    await waitUntil(
      () => el.map!.isStyleLoaded(),
      'the style loaded from the string mapStyle never finished loading',
      { timeout: 2000 },
    );
  } finally {
    el.remove();
    window.fetch = originalFetch;
  }
});

it('re-applies the choropleth once the new style finishes loading after a mapStyle change', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  el.choropleth = choropleth('style-reload', [
    [0, '#000000'],
    [10, '#ffffff'],
  ]);
  await el.updateComplete;
  await waitUntil(() => el.map!.getLayer('style-reload-fill') != null, 'layer never added', {
    timeout: 2000,
  });

  // A real setStyle() call wipes every layer/source maplibre-gl knows about;
  // once its own 'style.load' fires, the previously-applied choropleth must
  // be re-added rather than left missing. (Keeps the same "demo" source id
  // so the new style itself is valid — only the base layer's paint
  // changes — unlike the sibling "calls setStyle..." test above, which
  // stubs setStyle() out entirely and so never actually applies its
  // mismatched source/layer ids.)
  const NEXT_STYLE = {
    ...LOCAL_STYLE,
    layers: [{ id: 'demo', type: 'fill', source: 'demo', paint: { 'fill-opacity': 0.9 } }],
  } satisfies LyraMapStyleSpecification;
  el.mapStyle = NEXT_STYLE;
  await el.updateComplete;

  await waitUntil(() => el.map!.getLayer('style-reload-fill') != null, 'choropleth never re-applied', {
    timeout: 2000,
  });
  expect(el.map!.getSource('style-reload') != null).to.be.true;
});

it('adds a maplibregl.Marker per entry in markers', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [
    { id: 'a', lngLat: [10, 20], label: 'Station A' },
    { id: 'b', lngLat: [11, 21], label: 'Station B' },
  ];
  await el.updateComplete;

  expect(el.shadowRoot!.querySelectorAll('.maplibregl-marker').length).to.equal(2);
  const labels = [...el.shadowRoot!.querySelectorAll('.maplibregl-marker')].map(
    (marker) => marker.getAttribute('aria-label'),
  );
  expect(labels).to.deep.equal(['Station A', 'Station B']);
  await expect(el).to.be.accessible();
});

it('exposes every declarative marker as a named button and emits one immutable activation per pointer, Enter, or Space action', async () => {
  const { el } = await connectedMapWithoutMaplibre();
  const markerElement = document.createElement('div');
  const authoredMarker = Object.freeze({
    id: ' station-a ',
    lngLat: Object.freeze([6.13, 49.61] as const),
    label: 'Station A',
    color: '#123456',
  });
  const details: LyraMapMarkerActivationDetail[] = [];
  const events: CustomEvent<LyraMapMarkerActivationDetail>[] = [];
  el.addEventListener('lr-map-marker-activate', (event) => {
    events.push(event);
    details.push(event.detail);
  });
  const privateMap = new MapMarkerRuntime(el['session'].markers, el['session'], el);
  privateMap.configureMarkerInteraction(markerElement, {
    id: 'station-a',
    lngLat: [6.13, 49.61],
    marker: authoredMarker,
  });

  expect(markerElement.getAttribute('role')).to.equal('button');
  expect(markerElement.getAttribute('tabindex')).to.equal('0');
  expect(markerElement.getAttribute('aria-label')).to.equal('Station A');

  for (const init of [{ key: ' ', ctrlKey: true }, { key: 'Enter', isComposing: true },
    { key: 'Enter', keyCode: 229 }]) {
    const key = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
    markerElement.dispatchEvent(key);
    expect(key.defaultPrevented).to.equal(false);
  }
  expect(details).to.have.length(0);

  markerElement.click();
  markerElement.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Enter', bubbles: true, composed: true, cancelable: true,
  }));
  const space = new KeyboardEvent('keydown', {
    key: ' ', bubbles: true, composed: true, cancelable: true,
  });
  markerElement.dispatchEvent(space);

  expect(space.defaultPrevented, 'Space activates without scrolling the page').to.be.true;
  expect(details.map((detail) => detail.source)).to.deep.equal([
    'pointer',
    'keyboard',
    'keyboard',
  ]);
  expect(details.every((detail) => detail.id === 'station-a')).to.be.true;
  expect(details[0]!.lngLat).to.deep.equal([6.13, 49.61]);
  expect(details[0]!.marker.label).to.equal('Station A');
  expect(Object.isFrozen(details[0])).to.be.true;
  expect(Object.isFrozen(details[0]!.lngLat)).to.be.true;
  expect(Object.isFrozen(details[0]!.marker)).to.be.true;
  expect(events.every((event) => event.bubbles && event.composed)).to.be.true;
  expect(events.every((event) => event.cancelable)).to.be.true;

  const repeated = new KeyboardEvent('keydown', {
    key: 'Enter', repeat: true, bubbles: true, cancelable: true,
  });
  markerElement.dispatchEvent(repeated);
  const vetoed = new KeyboardEvent('keydown', {
    key: ' ', bubbles: true, cancelable: true,
  });
  vetoed.preventDefault();
  markerElement.dispatchEvent(vetoed);
  const canceledClick = new MouseEvent('click', { bubbles: true, cancelable: true });
  canceledClick.preventDefault();
  markerElement.dispatchEvent(canceledClick);
  markerElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(
    details.length,
    'repeat, already-consumed, canceled pointer, and unrelated keys do not activate',
  ).to.equal(3);

  privateMap.configureMarkerInteraction(markerElement, {
    id: undefined,
    lngLat: [2.35, 48.86],
    marker: { lngLat: [2.35, 48.86], label: 'Updated marker' },
  });
  markerElement.click();
  expect(details[3]!['id']).to.equal(undefined);
  expect(details[3]!['lngLat']).to.deep.equal([2.35, 48.86]);
  expect((details[3]!['marker'] as { label?: string }).label).to.equal('Updated marker');
});

it('caps markers at MAX_MAP_MARKERS, creating only the capped count of marker DOM elements', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  const CAP = 2_000; // mirrors map.class.ts's private MAX_MAP_MARKERS
  el.markers = Array.from({ length: CAP * 2 }, (_, index) => ({
    id: `marker-${index}`,
    lngLat: [0, 0] as [number, number],
  }));
  await el.updateComplete;

  expect(el.shadowRoot!.querySelectorAll('.maplibregl-marker').length).to.equal(CAP);
});

it('provides shadow-local layout for MapLibre canvas, markers, and popups without document CSS', async function () {
  requireWebgl2.call(this);
  const module = await loadMaplibre();
  if (!module) throw new Error('maplibre-gl test peer is unavailable');
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary: () => Promise<typeof module> }).loadLibrary = () =>
    Promise.resolve(module);
  el.style.cssText = 'inline-size: 20rem; block-size: 12rem';
  el.mapStyle = LOCAL_STYLE;
  let resolveCanvas!: (canvas: HTMLCanvasElement) => void;
  const canvasReady = new Promise<HTMLCanvasElement>((resolve) => {
    resolveCanvas = resolve;
  });
  setMapCanvasReadyCallback(el, resolveCanvas);
  document.body.append(el);
  (el['session'].engine as unknown as { visible: boolean }).visible = true;

  try {
    const canvas = await canvasReady;
    expect(el.map != null).to.be.true;
    el.map!.fire('load');
    el.markers = [{ id: 'station', lngLat: [10, 20], label: 'Station A' }];
    await el.updateComplete;

    const container = el.shadowRoot!.querySelector('[part="container"]') as HTMLElement;
    const marker = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
    const controlCorner = el.shadowRoot!.querySelector(
      '.maplibregl-ctrl-bottom-right',
    ) as HTMLElement;

    expect(container.clientWidth).to.be.greaterThan(0);
    expect(container.clientHeight).to.be.greaterThan(0);
    expect(canvas.clientWidth).to.equal(container.clientWidth);
    expect(canvas.clientHeight).to.equal(container.clientHeight);
    expect(getComputedStyle(canvas).position).to.equal('absolute');
    expect(getComputedStyle(marker).position).to.equal('absolute');
    expect(controlCorner.parentElement?.part.contains('controls-bottom')).to.equal(true);
    expect(controlCorner.getBoundingClientRect().bottom).to.be.closeTo(container.getBoundingClientRect().bottom, 1);
    expect(controlCorner.getBoundingClientRect().right).to.be.closeTo(container.getBoundingClientRect().right, 1);
    expect(getComputedStyle(controlCorner).pointerEvents).to.equal('none');

    marker.click();
    await waitUntil(
      () => el.shadowRoot!.querySelector('.maplibregl-popup') != null,
      'popup never opened',
    );
    const popup = el.shadowRoot!.querySelector('.maplibregl-popup') as HTMLElement;
    const popupContent = el.shadowRoot!.querySelector('.maplibregl-popup-content') as HTMLElement;
    const popupClose = el.shadowRoot!.querySelector('.maplibregl-popup-close-button') as HTMLElement;
    expect(marker.getAttribute('part')?.split(/\s+/).includes('marker')).to.be.true;
    expect(popup.getAttribute('part')?.split(/\s+/).includes('popup')).to.be.true;
    expect(popupContent.getAttribute('part')?.split(/\s+/).includes('popup-content')).to.be.true;
    expect(popupClose.getAttribute('part')?.split(/\s+/).includes('popup-close-button')).to.be.true;
    expect(popupClose.getAttribute('aria-label')).to.equal('Close Station A');
    expect(getComputedStyle(popup).position).to.equal('absolute');
    expect(getComputedStyle(popup).display).to.equal('flex');
    expect(getComputedStyle(popup).pointerEvents).to.equal('none');
    expect(getComputedStyle(popupContent).pointerEvents).to.equal('auto');
    expect(getComputedStyle(popupClose).position).to.equal('absolute');
    for (const direction of ['rtl', 'ltr']) {
      el.dir = direction;
      await el.updateComplete;
      await aTimeout(0);
      const origin = container.getBoundingClientRect();
      for (const overlay of [marker, popup]) {
        const style = getComputedStyle(overlay);
        expect(style.transform).to.not.equal('none');
        const transform = new DOMMatrix(style.transform);
        const rect = overlay.getBoundingClientRect();
        expect(rect.left - origin.left, `${direction} peer overlay origin`).to.be.closeTo(transform.e, 1);
        expect(rect.top - origin.top, `${direction} peer overlay origin`).to.be.closeTo(transform.f, 1);
      }
    }
  } finally {
    setMapCanvasReadyCallback(el, null);
    el.remove();
  }
});

it('lets inherited CSS properties theme popup-close-button hover and active states without changing their defaults', async () => {
  const { wrapper, el } = await connectedMapWithoutMaplibre();
  adoptStyles(el.shadowRoot!, mapMarkerRuntimeStyles.cssText);
  const popup = document.createElement('div');
  const close = document.createElement('button');
  popup.className = 'maplibregl-popup-content';
  popup.style.inlineSize = '10rem';
  popup.style.blockSize = '8rem';
  close.className = 'maplibregl-popup-close-button';
  close.type = 'button';
  close.textContent = 'Close';
  popup.append(close);
  el.shadowRoot!.append(popup);

  const rect = close.getBoundingClientRect();
  expect(rect.width, 'the close button has real geometry to point at').to.be.greaterThan(0);
  try {
    await hoverUntilMatched(close, 'the popup close button never reported :hover');
    const expectedHoverBackground = resolvedInShadow(el, 'background: var(--lr-color-brand-quiet)', 'background-color');
    const expectedHoverColor = resolvedInShadow(el, 'color: var(--lr-color-brand)', 'color');
    // The hover rule retints background-color AND color, and both ease independently over
    // --lr-transition-fast. Polling only the background can therefore return on a frame whose
    // rounded color is still a step short of the brand token, so wait for the pair.
    await waitUntil(
      () =>
        getComputedStyle(close).backgroundColor === expectedHoverBackground &&
        getComputedStyle(close).color === expectedHoverColor,
      'close background color and text color never reached their hover values',
    );
    expect(getComputedStyle(close).color).to.equal(expectedHoverColor);
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(close).backgroundColor === resolvedInShadow(el, 'background: color-mix(in oklab, var(--lr-color-brand-quiet), var(--lr-color-mix-partner) var(--lr-color-mix-active))', 'background-color', ), 'close background color never reached its pressed value');
    expect(getComputedStyle(close).color).to.equal(
      resolvedInShadow(el, 'color: var(--lr-color-brand)', 'color'),
    );
    await sendMouse({ type: 'up' });

    // The button is still hovered here, so this is a live value change on an already-rendered,
    // transition-eligible property (background-color/color both ease over --lr-transition-fast) --
    // poll for the retinted value rather than reading synchronously.
    wrapper.style.setProperty('--lr-map-popup-close-button-hover-bg', 'rgb(1, 2, 3)');
    wrapper.style.setProperty('--lr-map-popup-close-button-hover-color', 'rgb(4, 5, 6)');
    wrapper.style.setProperty('--lr-map-popup-close-button-active-bg', 'rgb(7, 8, 9)');
    wrapper.style.setProperty('--lr-map-popup-close-button-active-color', 'rgb(10, 11, 12)');
    await waitUntil(
      () =>
        getComputedStyle(close).backgroundColor === 'rgb(1, 2, 3)' &&
        getComputedStyle(close).color === 'rgb(4, 5, 6)',
      'close background color and text color never retinted to rgb(1, 2, 3) / rgb(4, 5, 6)',
    );
    expect(getComputedStyle(close).color).to.equal('rgb(4, 5, 6)');

    await sendMouse({ type: 'down' });
    await waitUntil(
      () =>
        getComputedStyle(close).backgroundColor === 'rgb(7, 8, 9)' &&
        getComputedStyle(close).color === 'rgb(10, 11, 12)',
      'close background color and text color never reached rgb(7, 8, 9) / rgb(10, 11, 12)',
    );
    expect(getComputedStyle(close).color).to.equal('rgb(10, 11, 12)');
    await sendMouse({ type: 'up' });
  } finally {
    await resetMouse();
    wrapper.remove();
  }
});
