import { readScrollbarWidth } from '../../../../test/scrollbar-reporting.js';
import { fixture, fixtureCleanup, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-map.js';
import { loadMapDataLayerRuntime } from './map-feature-loader.js';
import '../../../translations/ar.js';
import '../../../translations/fr.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';
import { type LyraMap, LOCAL_STYLE, dataLayerResourceId } from '../../../../test/map-fixtures.js';
import { legendToggles, interactiveLegendMap } from '../../../../test/map-fixtures.js';

// The private paint seams below run synchronously, so the on-demand projection runtime loads first.
before(() => loadMapDataLayerRuntime());

// MapLibre owns WebGL contexts and workers outside the fixture's DOM subtree. Clearing fixtures
// after every test exercises the component's disconnect cleanup before the next map is mounted.
afterEach(() => fixtureCleanup());

it('renders declarative route metrics, restores them after style changes, and exports painted pixels', async function () {
  requireWebgl2.call(this);
  let loaded = false;
  const el = await fixture<LyraMap>(html`<lr-map engine="maplibre" .mapStyle=${LOCAL_STYLE} zoom="14"
    @lr-map-load=${() => { loaded = true; }}
    .legendGradient=${[[0, 'blue'], [100, 'red']]}
    legend-gradient-lo-label="0 km/h" legend-gradient-hi-label="100 km/h"></lr-map>`);
  // MapLibre can report its style ready before the component's load handler installs data layers.
  // Wait for the public readiness event before capturing the generated resource identifiers.
  await waitUntil(() => loaded, 'component map loaded', { timeout: 5000 });
  const map = el.map as unknown as import('maplibre-gl').Map;
  expect(map.getCanvas().getAttribute('aria-describedby')).to.equal('map-legend');
  // The container exists once the peer has settled, so the legend advertises it in that state.
  expect(
    el.shadowRoot!.querySelector('[part="legend"]')?.getAttribute('aria-controls'),
  ).to.equal('map-container');
  const errors: string[] = [];
  map.on('error', (event) => errors.push(String(event.error)));
  for (const [field, speed] of [['instant', 30], ['average', 50], ['maximum', 90]] as const) {
    el.dataLayers = [{ sourceId: 'route', geojson: { type: 'FeatureCollection', features: [{
      type: 'Feature', id: 'trip', properties: { [field]: speed },
      geometry: { type: 'LineString', coordinates: [[-0.01, 0], [0.01, 0]] },
    }] }, line: { field, stops: [[0, 'blue'], [100, 'red']], width: 8, opacity: 0.9 } }];
    await el.updateComplete;
    const id = `${dataLayerResourceId(el, 'route')}-line`;
    await waitUntil(() => map.queryRenderedFeatures({ layers: [id] }).length > 0, 'route visible', { timeout: 5000 });
    expect(map.getPaintProperty(id, 'line-width')).to.equal(8);
    expect(map.getPaintProperty(id, 'line-opacity')).to.equal(0.9);
    expect(JSON.stringify(map.getPaintProperty(id, 'line-color'))).to.include(field);
  }
  expect(el.shadowRoot!.querySelector('[part="legend-hi"]')!.textContent).to.equal('100 km/h');
  el.mapStyle = { version: 8, sources: {}, layers: [] };
  await el.updateComplete;
  await waitUntil(() => map.isStyleLoaded() && map.getLayer(`${dataLayerResourceId(el, 'route')}-line`) != null,
    'route restored after style reload', { timeout: 5000 });
  await waitUntil(() => map.loaded(), 'route tiles loaded', { timeout: 5000 });
  const capture = await new Promise<{ png: string; painted: boolean }>((resolve) => {
    map.once('render', () => {
      const canvas = document.createElement('canvas');
      canvas.width = map.getCanvas().width;
      canvas.height = map.getCanvas().height;
      const context = canvas.getContext('2d')!;
      context.drawImage(map.getCanvas(), 0, 0);
      const painted = context.getImageData(0, 0, canvas.width, canvas.height).data.some((value, index) => index % 4 === 3 && value > 0);
      resolve({ png: canvas.toDataURL('image/png'), painted });
    });
    map.triggerRepaint();
  });
  expect(capture.png.startsWith('data:image/png;base64,')).to.equal(true);
  expect(capture.painted).to.equal(true);
  el.dataLayers = [];
  await el.updateComplete;
  expect(errors).to.deep.equal([]);
  expect(map.queryRenderedFeatures().length).to.equal(0);
});

it('clusters sized categories, restores filled and stroked icons after a style reload and exports them', async function () {
  requireWebgl2.call(this);
  let loaded = false;
  const el = await fixture<LyraMap>(html`<lr-map engine="maplibre" label="Classified locations" .mapStyle=${LOCAL_STYLE} zoom="8"
    @lr-map-load=${() => { loaded = true; }}></lr-map>`);
  await waitUntil(() => loaded, 'component map loaded', { timeout: 5000 });
  const map = el.map as unknown as import('maplibre-gl').Map;
  const errors: string[] = [];
  map.on('error', event => errors.push(String(event.error)));
  const categories = ['home', 'work', 'shop'];
  el.dataLayers = [{ sourceId: 'places', cluster: {}, geojson: { type: 'FeatureCollection',
    features: categories.map((category, index) => ({ type: 'Feature', id: index,
      properties: { category, visits: [1, 20, 100][index] }, geometry: { type: 'Point', coordinates: [index * 0.00015, 0] } })),
  }, point: { field: 'category', colors: [['home', 'red'], ['work', 'blue'], ['shop', 'green']],
    radius: { field: 'visits', stops: [[0, 10], [10, 12], [50, 14], [100, 16]], fallback: 7 },
    iconColor: 'black', iconSize: 8,
    icons: categories.map((value, index) => index === 1
      ? { value, path: 'M4 12H20', mode: 'stroke', strokeWidth: 6 }
      : { value, path: 'M0 0H24V24H0Z' }),
  } }];
  await el.updateComplete;
  let sourceId = dataLayerResourceId(el, 'places');
  await waitUntil(() => map.queryRenderedFeatures({ layers: [`${sourceId}-cluster`] })
    .some(feature => feature.properties['point_count'] === 3), 'one mixed-category cluster', { timeout: 5000 });
  map.setZoom(18);
  await waitUntil(() => map.queryRenderedFeatures({ layers: [`${sourceId}-point-icon`] }).length === 3,
    'individual icons rendered', { timeout: 5000 });
  const radiusMatches = (index: number, radius: number) => {
    const position = map.project([index * 0.00015, 0]);
    const hits = (offset: number) => map.queryRenderedFeatures([position.x + offset, position.y],
      { layers: [`${sourceId}-circle`] }).some(feature => feature.id === index);
    return hits(radius - 1) && !hits(radius + 1);
  };
  await waitUntil(() => [10, 12, 16].every((radius, index) => radiusMatches(index, radius)),
    'inclusive visit bands control rendered circle radii', { timeout: 5000 });
  const clicked = oneEvent(el, 'lr-map-click');
  map.fire('click', { point: map.project([0, 0]), lngLat: { lng: 0, lat: 0 } });
  const detail = (await clicked).detail;
  expect(detail.sourceId).to.equal('places');
  expect(detail.origin).to.equal('data-layer');
  expect(detail.feature.id).to.equal(0);
  expect(detail.feature.properties.category).to.equal('home');
  el.mapStyle = { version: 8, sources: {}, layers: [] };
  await el.updateComplete;
  await waitUntil(() => {
    sourceId = dataLayerResourceId(el, 'places');
    return map.isStyleLoaded() && !!map.getLayer(`${sourceId}-point-icon`);
  }, 'icon layer restored', { timeout: 5000 });
  await waitUntil(() => map.queryRenderedFeatures({ layers: [`${sourceId}-point-icon`] }).length === 3 && map.loaded(),
    'all restored icons are queryable', { timeout: 5000 });
  const idle = map.once('idle');
  map.triggerRepaint();
  await idle;
  const snapshot = await new Promise<{ png: string; center: number[]; circle: number[]; stroke: number[] }>(resolve => {
    map.once('render', () => {
      const canvas = document.createElement('canvas');
      canvas.width = map.getCanvas().width;
      canvas.height = map.getCanvas().height;
      const context = canvas.getContext('2d')!;
      context.drawImage(map.getCanvas(), 0, 0);
      const position = map.project([0, 0]);
      const ratio = canvas.width / map.getCanvas().clientWidth;
      const sample = (offset: number) => [...context.getImageData(
        Math.floor((position.x + offset) * ratio), Math.floor(position.y * ratio), 1, 1,
      ).data];
      const outlinePosition = map.project([0.00015, 0]);
      const stroke = [...context.getImageData(Math.floor(outlinePosition.x * ratio),
        Math.floor(outlinePosition.y * ratio), 1, 1).data];
      resolve({ png: canvas.toDataURL('image/png'), center: sample(0), circle: sample(8), stroke });
    });
    map.triggerRepaint();
  });
  expect(snapshot.png).to.match(/^data:image\/png;base64,/u);
  expect(snapshot.center).to.deep.equal([0, 0, 0, 255]);
  expect(snapshot.circle).to.deep.equal([255, 0, 0, 255]);
  expect(snapshot.stroke).to.deep.equal([0, 0, 0, 255]);
  await waitUntil(() => [10, 12, 16].every((radius, index) => radiusMatches(index, radius)),
    'radius scale restored after style reload', { timeout: 5000 });
  const entry = el.dataLayers[0]!;
  if (!('geojson' in entry)) throw new Error('Expected the GeoJSON point fixture.');
  const geojson = { type: 'FeatureCollection' as const, features: categories.map((category, index) => ({
    type: 'Feature' as const, id: index, properties: { category, visits: [5, 'invalid', Infinity][index] },
    geometry: { type: 'Point' as const, coordinates: [index * 0.00015, 0] },
  })) };
  el.dataLayers = [{ ...entry, geojson, point: { ...entry.point,
    radius: { field: 'visits', interpolation: 'linear', stops: [[0, 10], [10, 20]], fallback: 7 } } }];
  await el.updateComplete;
  await waitUntil(() => [15, 7, 7].every((radius, index) => radiusMatches(index, radius)),
    'linear interpolation and invalid/non-finite fallbacks repaint the same source', { timeout: 5000 });
  expect(dataLayerResourceId(el, 'places')).to.equal(sourceId);
  expect(el.shadowRoot!.querySelectorAll('.maplibregl-marker').length).to.equal(0);
  expect(errors).to.deep.equal([]);
  await expect(el).to.be.accessible();
});

it('ignores a legend click if capture replaces its category before activation', async () => {
  const el = await interactiveLegendMap();
  const requested: string[] = [];
  el.addEventListener('lr-map-legend-toggle-request', (event) => requested.push(event.detail.value));
  el.addEventListener('click', () => {
    el.legend = [{ color: '#0a0', label: 'Replacement', pattern: 'solid', value: 'replacement' }];
  }, { capture: true, once: true });
  legendToggles(el)[0]!.click();
  expect(requested).to.deep.equal([]);
  expect([...el.hiddenCategories]).to.deep.equal([]);
  await el.updateComplete;
  legendToggles(el)[0]!.click();
  expect(requested).to.deep.equal(['replacement']);
  expect([...el.hiddenCategories]).to.deep.equal(['replacement']);
});

it('resolves a whitespace-only label to the localized map name but keeps an explicit empty label', async () => {
  const el = document.createElement('lr-map') as HTMLElement & { label?: string };
  const read = () => (el as unknown as { effectiveMapLabel: string }).effectiveMapLabel;
  el.label = '   ';
  expect(read().trim()).to.not.equal('');
  el.label = '';
  expect(read()).to.equal('');
});

it('lets the theme scrollbar tokens reach the scrolling legend', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre" style="--lr-theme-scrollbar-width: thin; --lr-theme-scrollbar-gutter: auto"></lr-map>`)) as LyraMap;
  el.legend = [{ color: '#00f', label: 'One' }];
  await el.updateComplete;
  const legend = el.shadowRoot!.querySelector<HTMLElement>('[part="legend"]')!;
  expect(readScrollbarWidth(legend, '[part="legend"]')).to.equal('thin');
  if (CSS.supports('scrollbar-gutter', 'auto')) expect(getComputedStyle(legend).scrollbarGutter).to.equal('auto');
});
