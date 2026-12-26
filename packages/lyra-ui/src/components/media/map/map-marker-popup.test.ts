import { fixture, fixtureCleanup, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-map.js';
import { type LyraMapMarker, type LyraMapStyleSpecification } from '../../lr-map.js';
import { loadMapDataLayerRuntime } from './map-feature-loader.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { mapMarkerRuntimeStyles } from './map-marker-runtime.styles.js';
import { MapMarkerRuntime } from './map-marker-runtime.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../../translations/ar.js';
import '../../../translations/fr.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';
import { type LyraMap, LOCAL_STYLE, dataLayerResourceId, choroplethResourceId, waitUntilMapLoaded, choropleth } from '../../../../test/map-fixtures.js';
import { connectedMapWithoutMaplibre } from '../../../../test/map-fixtures.js';

// The private paint seams below run synchronously, so the on-demand projection runtime loads first.
before(() => loadMapDataLayerRuntime());

// MapLibre owns WebGL contexts and workers outside the fixture's DOM subtree. Clearing fixtures
// after every test exercises the component's disconnect cleanup before the next map is mounted.
afterEach(() => fixtureCleanup());

it('keeps popup anchor tip alignment tied to the physical MapLibre anchor class, not page direction', async () => {
  // maplibre-gl assigns maplibregl-popup-anchor-left/-right at runtime from physical viewport
  // collision detection (which side of the map has room for the popup relative to the marker's
  // screen position) -- it has nothing to do with page text direction. The same anchor class
  // must therefore produce the same flex-direction (tip alignment) under dir="ltr" and
  // dir="rtl" alike.
  const anchorFlexDirection = async (
    dir: 'ltr' | 'rtl',
    anchorClass: string,
  ): Promise<string> => {
    const wrapper = (await fixture(html`<div dir=${dir}></div>`)) as HTMLElement;
    const el = document.createElement('lr-map') as LyraMap;
    el.engine = 'maplibre';
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
      new Promise(() => {});
    wrapper.append(el);
    await el.updateComplete;
    adoptStyles(el.shadowRoot!, mapMarkerRuntimeStyles.cssText);
    const popup = document.createElement('div');
    popup.className = `maplibregl-popup ${anchorClass}`;
    el.shadowRoot!.append(popup);
    return getComputedStyle(popup).flexDirection;
  };

  const leftLtr = await anchorFlexDirection('ltr', 'maplibregl-popup-anchor-left');
  const leftRtl = await anchorFlexDirection('rtl', 'maplibregl-popup-anchor-left');
  expect(leftLtr).to.equal('row');
  expect(leftRtl).to.equal(leftLtr);

  const rightLtr = await anchorFlexDirection('ltr', 'maplibregl-popup-anchor-right');
  const rightRtl = await anchorFlexDirection('rtl', 'maplibregl-popup-anchor-right');
  expect(rightLtr).to.equal('row-reverse');
  expect(rightRtl).to.equal(rightLtr);
});

it('keeps choropleth and data-layer sources distinct when their public sourceId collides', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  el.choropleth = choropleth('shared', [[0, '#000000'], [1, '#ffffff']]);
  el.dataLayers = [{
    sourceId: 'shared',
    geojson: { type: 'FeatureCollection', features: [] },
  }];
  await el.updateComplete;
  await waitUntilMapLoaded(el);
  await waitUntil(
    () => {
      const choroplethSourceId = choroplethResourceId(el);
      const dataSourceId = dataLayerResourceId(el, 'shared');
      return Boolean(
        choroplethSourceId &&
        dataSourceId &&
        choroplethSourceId !== dataSourceId &&
        el.map!.getLayer(`${choroplethSourceId}-fill`) &&
        el.map!.getLayer(`${dataSourceId}-line`),
      );
    },
    'colliding layers never became distinct',
    { timeout: 2000 },
  );
  expect(el.map!.getSource(choroplethResourceId(el)) != null).to.be.true;
  expect(el.map!.getSource(dataLayerResourceId(el, 'shared')) != null).to.be.true;
});

it('keeps the choropleth source distinct from every colliding public data source id', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  el.choropleth = choropleth('shared', [[0, '#000000'], [1, '#ffffff']]);
  el.dataLayers = [
    { sourceId: 'shared', geojson: { type: 'FeatureCollection', features: [] } },
    { sourceId: 'lr-choropleth-shared', geojson: { type: 'FeatureCollection', features: [] } },
  ];
  await el.updateComplete;
  await waitUntilMapLoaded(el);
  await waitUntil(
    () => {
      const first = dataLayerResourceId(el, 'shared');
      const second = dataLayerResourceId(el, 'lr-choropleth-shared');
      const choroplethSourceId = choroplethResourceId(el);
      return Boolean(
        first &&
        second &&
        choroplethSourceId &&
        first !== second &&
        choroplethSourceId !== first &&
        choroplethSourceId !== second &&
        el.map!.getSource(choroplethSourceId),
      );
    },
    'component-owned data source ids did not become distinct',
    { timeout: 2000 },
  );

  expect(el.map!.getSource(choroplethResourceId(el)) != null).to.be.true;
  expect(el.map!.getSource(dataLayerResourceId(el, 'shared')) != null).to.be.true;
  expect(el.map!.getSource(dataLayerResourceId(el, 'lr-choropleth-shared')) != null).to.be.true;
});

it('can replace a choropleth with a same-id data layer in one reactive update', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  el.choropleth = choropleth('shared', [[0, '#000000'], [1, '#ffffff']]);
  await el.updateComplete;
  await waitUntilMapLoaded(el);
  await waitUntil(() => Boolean(el.map!.getLayer('shared-fill')), 'choropleth never applied', {
    timeout: 2000,
  });

  el.choropleth = undefined;
  el.dataLayers = [{
    sourceId: 'shared',
    geojson: { type: 'FeatureCollection', features: [] },
  }];
  await el.updateComplete;

  const dataSourceId = dataLayerResourceId(el, 'shared');
  expect(el.map!.getSource('shared') == null).to.be.true;
  expect(el.map!.getSource(dataSourceId) != null).to.be.true;
  expect(el.map!.getLayer(`${dataSourceId}-fill`) != null).to.be.true;
  expect(el.map!.getLayer(`${dataSourceId}-line`) != null).to.be.true;
  expect(el.map!.getLayer(`${dataSourceId}-circle`) != null).to.be.true;
});

it('preserves colliding choropleth and data-layer namespaces across clear and style reload', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  el.choropleth = choropleth('shared', [[0, '#000000'], [1, '#ffffff']]);
  el.dataLayers = [{
    sourceId: 'shared',
    geojson: { type: 'FeatureCollection', features: [] },
  }];
  await el.updateComplete;
  await waitUntilMapLoaded(el);

  el.mapStyle = {
    ...LOCAL_STYLE,
    layers: [{ id: 'demo', type: 'fill', source: 'demo', paint: { 'fill-opacity': 0.8 } }],
  } satisfies LyraMapStyleSpecification;
  await el.updateComplete;
  await waitUntil(
    () => {
      const choroplethSourceId = choroplethResourceId(el);
      return Boolean(
        choroplethSourceId &&
        el.map!.getSource(choroplethSourceId) &&
        el.map!.getSource(dataLayerResourceId(el, 'shared')),
      );
    },
    'colliding sources were not restored after style reload',
    { timeout: 2000 },
  );

  const choroplethSourceId = choroplethResourceId(el);
  el.choropleth = undefined;
  await el.updateComplete;
  const dataSourceId = dataLayerResourceId(el, 'shared');
  expect(el.map!.getSource(choroplethSourceId) == null).to.be.true;
  expect(el.map!.getSource(dataSourceId) != null).to.be.true;
  expect(el.map!.getLayer(`${dataSourceId}-line`) != null).to.be.true;
});

it('removes markers no longer present and reuses markers that persist', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [
    { id: 'a', lngLat: [10, 20] },
    { id: 'b', lngLat: [11, 21] },
  ];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('.maplibregl-marker').length).to.equal(2);

  el.markers = [{ id: 'a', lngLat: [10, 20] }];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('.maplibregl-marker').length).to.equal(1);
});

it('updates the reused marker popup when label changes for a persisting id', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [{ id: 'a', lngLat: [10, 20], label: 'Station A' }];
  await el.updateComplete;

  el.markers = [{ id: 'a', lngLat: [10, 20], label: 'Station A renamed' }];
  await el.updateComplete;
  // Same id must reuse the marker instance, not remove/recreate it.
  expect(el.shadowRoot!.querySelectorAll('.maplibregl-marker').length).to.equal(1);

  const markerEl = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
  markerEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await waitUntil(
    () => el.shadowRoot!.querySelector('.maplibregl-popup-content') != null,
    'popup never opened',
  );
  expect(el.shadowRoot!.querySelector('.maplibregl-popup-content')!.textContent).to.contain(
    'Station A renamed',
  );
});

it('updates the reused marker popup when unsafeHtml changes for a persisting id', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [{ id: 'a', lngLat: [10, 20], unsafeHtml: '<strong>Station A</strong>' }];
  await el.updateComplete;

  el.markers = [{ id: 'a', lngLat: [10, 20], unsafeHtml: '<strong>Station A2</strong>' }];
  await el.updateComplete;

  const markerEl = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
  markerEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await waitUntil(
    () => el.shadowRoot!.querySelector('.maplibregl-popup-content') != null,
    'popup never opened',
  );
  expect(el.shadowRoot!.querySelector('.maplibregl-popup-content')!.textContent).to.contain('Station A2');
});

it('leaves focus and an open popup alone when markers are re-assigned unchanged', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');
  const outside = document.createElement('input');
  outside.setAttribute('aria-label', 'Search');
  document.body.append(outside);
  try {
    const markers: LyraMapMarker[] = [
      { id: 'a', lngLat: [10, 20], label: 'Station A' },
      { id: 'b', lngLat: [11, 21], unsafeHtml: '<strong>Station B</strong>' },
    ];
    el.markers = markers;
    await el.updateComplete;
    const markerEl = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
    markerEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await waitUntil(
      () => el.shadowRoot!.querySelector('.maplibregl-popup-content') != null,
      'popup never opened',
    );
    const content = el.shadowRoot!.querySelector('.maplibregl-popup-content');
    const closeButton = el.shadowRoot!.querySelector('.maplibregl-popup-close-button');
    await focusByKeyboard(outside);

    // A parent template re-commits its unchanged array, then rebuilds an equal one.
    el.markers = markers;
    await el.updateComplete;
    el.markers = markers.map((marker) => ({ ...marker }));
    await el.updateComplete;

    expect(document.activeElement === outside, 'focus stays in the outside field').to.equal(true);
    expect(
      el.shadowRoot!.querySelector('.maplibregl-popup-content') === content &&
        el.shadowRoot!.querySelector('.maplibregl-popup-close-button') === closeButton,
      'the open popup keeps its content nodes',
    ).to.equal(true);
  } finally {
    outside.remove();
  }
});

it('updates an open popup without moving focus into it when its marker content changes', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');
  const outside = document.createElement('input');
  outside.setAttribute('aria-label', 'Search');
  document.body.append(outside);
  try {
    el.markers = [{ id: 'a', lngLat: [10, 20], label: 'Truck 1' }];
    await el.updateComplete;
    const markerEl = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
    markerEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await waitUntil(
      () => el.shadowRoot!.querySelector('.maplibregl-popup-content') != null,
      'popup never opened',
    );
    await focusByKeyboard(outside);

    el.markers = [{ id: 'a', lngLat: [10.5, 20.5], label: 'Truck 1 - arriving' }];
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('.maplibregl-popup-content')!.textContent).to.contain(
      'Truck 1 - arriving',
    );
    expect(document.activeElement === outside, 'a data update never moves focus').to.equal(true);
  } finally {
    outside.remove();
  }
});

it('adds popup semantics when persisted plain markers later gain label or unsafeHtml content', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [
    { id: 'text', lngLat: [10, 20] },
    { id: 'html', lngLat: [11, 21] },
  ];
  await el.updateComplete;
  const [initialTextMarker, initialHtmlMarker] = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('.maplibregl-marker'),
  ];
  expect(Boolean(initialTextMarker)).to.be.true;
  expect(Boolean(initialHtmlMarker)).to.be.true;

  el.markers = [
    { id: 'text', lngLat: [10, 20], label: 'Text marker' },
    { id: 'html', lngLat: [11, 21], label: 'HTML marker', unsafeHtml: '<strong>Trusted HTML</strong>' },
  ];
  await el.updateComplete;

  const markers = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.maplibregl-marker')];
  const textMarker = markers.find(marker => marker.getAttribute('aria-label') === 'Text marker');
  const htmlMarker = markers.find(marker => marker.getAttribute('aria-label') === 'HTML marker');
  expect(Boolean(textMarker)).to.be.true;
  expect(Boolean(htmlMarker)).to.be.true;
  expect(textMarker === initialTextMarker).to.be.true;
  expect(htmlMarker === initialHtmlMarker).to.be.true;
  expect(textMarker!.getAttribute('aria-controls')).to.be.a('string').and.not.equal('');
  expect(htmlMarker!.getAttribute('aria-controls')).to.be.a('string').and.not.equal('');
  expect(textMarker!.getAttribute('aria-haspopup')).to.equal('dialog');
  expect(htmlMarker!.getAttribute('aria-haspopup')).to.equal('dialog');
  expect(textMarker!.getAttribute('aria-expanded')).to.equal('false');
  expect(htmlMarker!.getAttribute('aria-expanded')).to.equal('false');

  textMarker!.click();
  await waitUntil(
    () => [...el.shadowRoot!.querySelectorAll('.maplibregl-popup-content')]
      .some(popup => popup.textContent?.includes('Text marker') === true),
    'text popup never opened after the persisted marker gained a label',
  );
  expect(textMarker!.getAttribute('aria-expanded')).to.equal('true');
  htmlMarker!.click();
  await waitUntil(
    () => [...el.shadowRoot!.querySelectorAll('.maplibregl-popup-content')]
      .some(popup => popup.querySelector('strong')?.textContent === 'Trusted HTML'),
    'HTML popup never opened after the persisted marker gained unsafeHtml',
  );
  expect(htmlMarker!.getAttribute('aria-expanded')).to.equal('true');

  el.markers = [
    { id: 'text', lngLat: [10, 20], label: 'Text marker' },
    { id: 'html', lngLat: [11, 21] },
  ];
  await el.updateComplete;
  expect(htmlMarker!.getAttribute('aria-controls')).to.equal(null);
  expect(htmlMarker!.getAttribute('aria-haspopup')).to.equal(null);
  expect(htmlMarker!.getAttribute('aria-expanded')).to.equal(null);
  expect(htmlMarker!.getAttribute('role')).to.equal('button');
  expect(htmlMarker!.getAttribute('tabindex')).to.equal('0');
});

it('attaches an openable popup when label or html is provided', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [{ id: 'a', lngLat: [10, 20], label: 'Station A' }];
  await el.updateComplete;

  const markerEl = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
  const space = new KeyboardEvent('keydown', {
    key: ' ',
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  markerEl.dispatchEvent(space);
  expect(space.defaultPrevented, 'Space activation must not also scroll the page').to.be.true;
  await waitUntil(
    () => el.shadowRoot!.querySelector('.maplibregl-popup-content') != null,
    'popup never opened',
  );
  expect(el.shadowRoot!.querySelector('.maplibregl-popup-content')!.textContent).to.contain('Station A');
  markerEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await waitUntil(
    () => el.shadowRoot!.querySelector('.maplibregl-popup-content') == null,
    'pointer activation toggles the open popup closed',
  );
});

it('keeps one keyboard popup toggle while marker activation prevents Space scroll', async () => {
  const { el } = await connectedMapWithoutMaplibre();
  const markerElement = document.createElement('button');
  let hasPopup = true;
  let toggles = 0;
  markerElement.setAttribute('aria-expanded', 'false');
  const marker = {
    getPopup: (): object | undefined => hasPopup ? {} : undefined,
  };
  // Stand in for MapLibre's own target-phase keyboard activation. The component boundary handler
  // must suppress the browser Space scroll default without stopping this one peer-owned toggle.
  markerElement.addEventListener('keydown', (event) => {
    if ((event.key === ' ' || event.key === 'Enter') && marker.getPopup()) {
      toggles += 1;
      markerElement.setAttribute(
        'aria-expanded',
        markerElement.getAttribute('aria-expanded') === 'true' ? 'false' : 'true',
      );
    }
  });
  new MapMarkerRuntime(el['session'].markers, el['session'], el).configureMarkerInteraction(markerElement, {
    id: 'keyboard-marker',
    lngLat: [0, 0],
    marker: { id: 'keyboard-marker', lngLat: [0, 0], label: 'Keyboard marker' },
  });

  const space = new KeyboardEvent('keydown', {
    key: ' ',
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  markerElement.dispatchEvent(space);
  expect(space.defaultPrevented).to.be.true;
  expect(toggles).to.equal(1);
  expect(markerElement.getAttribute('aria-expanded')).to.equal('true');

  const enter = new KeyboardEvent('keydown', {
    key: 'Enter',
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  markerElement.dispatchEvent(enter);
  expect(enter.defaultPrevented, 'Enter is consumed like Space, so no peer keypress toggles again').to.be.true;
  expect(toggles).to.equal(2);
  expect(markerElement.getAttribute('aria-expanded')).to.equal('false');

  hasPopup = false;
  const plainSpace = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
  markerElement.dispatchEvent(plainSpace);
  expect(plainSpace.defaultPrevented).to.be.true;
  expect(toggles).to.equal(2);
});

it('removes all marker DOM on disconnect', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');
  el.markers = [{ id: 'a', lngLat: [10, 20] }];
  await el.updateComplete;
  const shadowRoot = el.shadowRoot!;
  expect(shadowRoot.querySelectorAll('.maplibregl-marker').length).to.equal(1);

  el.remove();
  await Promise.resolve();

  expect(shadowRoot.querySelectorAll('.maplibregl-marker').length).to.equal(0);
});

it('renders a colored marker and derives its accessible name from visible popup HTML', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [{
    id: 'a',
    lngLat: [10, 20],
    color: '#ff0000',
    unsafeHtml: '<strong>Station A</strong><script>hidden script name</script><span hidden>Hidden</span>',
  }];
  await el.updateComplete;

  const markerEl = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
  expect((markerEl) != null).to.equal(true);
  expect(markerEl.getAttribute('aria-label')).to.equal('Station A');
  markerEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await waitUntil(
    () => el.shadowRoot!.querySelector('.maplibregl-popup-content') != null,
    'popup never opened',
  );
  const popupContent = el.shadowRoot!.querySelector('.maplibregl-popup-content')!;
  expect((popupContent.querySelector('strong')) != null).to.equal(true);
  expect(popupContent.textContent).to.contain('Station A');
});

it('forwards the host name to the real MapLibre focus owner and follows its changes', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`
    <lr-map engine="maplibre"
      aria-label="Delivery map"
      lang="fr-FR"
      .strings=${{ map: 'Carte', close: 'Fermer' }}
    ></lr-map>
  `)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });

  const canvas = el.map!.getCanvas() as HTMLCanvasElement;
  const container = el.shadowRoot!.querySelector('[part="container"]') as HTMLElement;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(canvas.getAttribute('aria-label')).to.equal('Delivery map');
  expect(container.getAttribute('lang')).to.equal('fr-FR');
  expect(base.getAttribute('role')).to.equal(null);
  expect(base.getAttribute('aria-label')).to.equal(null);

  el.setAttribute('aria-label', 'Carte des livraisons');
  await el.updateComplete;
  expect(canvas.getAttribute('aria-label')).to.equal('Carte des livraisons');
  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(canvas.getAttribute('aria-label')).to.equal('Carte');
});

it('synchronizes popup-capable marker disclosure semantics and localized popup ownership', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`
    <lr-map engine="maplibre" lang="fr-FR" .strings=${{ close: 'Fermer' }}></lr-map>
  `)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');
  el.markers = [{ id: 'station', lngLat: [10, 20], label: 'Gare centrale' }];
  await el.updateComplete;

  const marker = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
  const popupId = marker.getAttribute('aria-controls');
  expect(marker.getAttribute('aria-expanded')).to.equal('false');
  expect(popupId).to.be.a('string').and.not.equal('');

  marker.click();
  await waitUntil(() => el.shadowRoot!.querySelector('.maplibregl-popup') != null, 'popup never opened');
  const popup = el.shadowRoot!.querySelector('.maplibregl-popup') as HTMLElement;
  expect(popup.id).to.equal(popupId);
  expect(popup.getAttribute('role')).to.equal('dialog');
  expect(popup.closest('[lang="fr-FR"]') != null).to.be.true;
  expect(marker.getAttribute('aria-expanded')).to.equal('true');
  const popupClose = popup.querySelector('.maplibregl-popup-close-button') as HTMLButtonElement;
  expect(popupClose.getAttribute('part')).to.equal('popup-close-button');
  expect(getComputedStyle(popupClose).minInlineSize).to.equal('36px');
  expect(getComputedStyle(popupClose).minBlockSize).to.equal('36px');
  expect(
    popupClose.getAttribute('aria-label'),
  ).to.equal('Fermer Gare centrale');

  marker.click();
  await waitUntil(() => marker.getAttribute('aria-expanded') === 'false', 'marker never collapsed');
});

it('skips malformed/non-finite markers without aborting valid marker reconciliation', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [
    null,
    { id: 'missing', lngLat: undefined },
    { id: 'infinite', lngLat: [Number.POSITIVE_INFINITY, 20] },
    { id: 'bad-latitude', lngLat: [10, 91] },
    { id: 'bad-label', lngLat: [10, 20], label: 42 },
    { id: 'valid', lngLat: [11, 21], label: 'Valid' },
  ] as unknown as typeof el.markers;
  await el.updateComplete;

  const markers = [...el.shadowRoot!.querySelectorAll('.maplibregl-marker')];
  expect(markers.length).to.equal(1);
  expect(markers[0]!.getAttribute('aria-label')).to.equal('Valid');
});

it('clears stale markers without throwing when a non-array runtime value is assigned', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [{ id: 'valid', lngLat: [10, 20], label: 'Valid marker' }];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('.maplibregl-marker').length).to.equal(1);

  el.markers = { entries: 'not an array' } as unknown as typeof el.markers;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('.maplibregl-marker').length).to.equal(0);
});

it('keeps explicit marker ids separate from synthesized idless-coordinate identities', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [
    { id: '0,0#0', lngLat: [10, 20], label: 'Explicit' },
    { lngLat: [0, 0], label: 'Idless' },
  ];
  await el.updateComplete;

  const labels = [...el.shadowRoot!.querySelectorAll('.maplibregl-marker')].map(
    (marker) => marker.getAttribute('aria-label'),
  );
  expect(labels).to.have.members(['Explicit', 'Idless']);
  expect(labels.length).to.equal(2);
});

it('contains long legend labels in paired 320px LTR and RTL allocations', async () => {
  const pair = (await fixture(html`
    <div style="display: grid; gap: var(--lr-space-l)">
      <div dir="ltr" style="inline-size: 320px; max-inline-size: 100%">
        <lr-map engine="maplibre"
          style="block-size: var(--lr-size-12rem)"
          .legend=${[{ color: '#f00', label: 'LongestUnbrokenLegendLabel'.repeat(80), pattern: 'solid' }]}
        ></lr-map>
      </div>
      <div dir="rtl" lang="ar" style="inline-size: 320px; max-inline-size: 100%">
        <lr-map engine="maplibre"
          style="block-size: var(--lr-size-12rem)"
          .legend=${[{ color: '#00f', label: 'أطولتسميةوسيلةإيضاحمتصلة'.repeat(80), pattern: 'dots' }]}
        ></lr-map>
      </div>
    </div>
  `)) as HTMLElement;
  const wrappers = [...pair.querySelectorAll<HTMLElement>('div[dir]')];
  expect(wrappers.length).to.equal(2);
  for (const wrapper of wrappers) {
    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
  }
});

it('does not throw or leave a dangling marker when the element disconnects while applyMarkers is running', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [{ id: 'a', lngLat: [10, 20] }];

  // Invoke the internal marker-sync routine directly -- the same routine
  // `updated()` and the map's 'load' handler call fire-and-forget -- and
  // disconnect the element immediately after, in the same synchronous tick.
  // Before the fix, this routine re-awaited `loadMaplibre()` internally, which
  // always yields at least one microtask even once the module is cached;
  // resuming from that await after a disconnect had cleared `this.map`
  // threw (`marker.addTo(undefined)` dereferences the map), rejecting the
  // promise this call returned. Now the routine is fully synchronous, so no
  // such window -- or rejection -- exists; awaiting its (non-)result here
  // must not throw.
  const pending = el['session'].markers.apply();
  el.remove();

  await pending;
});

it("updates an existing marker's color when it changes", async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [{ id: 'a', lngLat: [0, 0], color: '#ff0000' }];
  await el.updateComplete;
  const marker = el.shadowRoot!.querySelector<HTMLElement>('.maplibregl-marker')!;
  const pin = marker.querySelector<SVGElement>('[fill="currentColor"]')!;
  expect(getComputedStyle(pin).fill).to.equal('rgb(255, 0, 0)');

  el.markers = [{ id: 'a', lngLat: [0, 0], color: '#00ff00' }];
  await el.updateComplete;
  expect(marker.isConnected).to.equal(true);
  expect(getComputedStyle(pin).fill).to.equal('rgb(0, 255, 0)');
});

it('rejects url paint servers from marker colors', async function () {
  requireWebgl2.call(this);
  const el = await fixture<LyraMap>(html`<lr-map engine="maplibre"></lr-map>`);
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');
  el.markers = [
    {
      id: 'unsafe',
      lngLat: [0, 0],
      color: 'url("data:image/svg+xml,<svg/>")',
    },
  ];
  await el.updateComplete;
  const marker = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
  expect(marker.innerHTML.toLowerCase()).to.not.contain('url(');
});

function stubMarkerConstruction(el: LyraMap): Array<{ color?: string } | undefined> {
  const constructedOptions: Array<{ color?: string } | undefined> = [];
  class FakeMarker {
    private element = document.createElement('button');
    constructor(options?: { color?: string }) {
      constructedOptions.push(options);
      this.element.className = 'maplibregl-marker';
    }

    setLngLat(): this {
      return this;
    }

    setPopup(): this {
      return this;
    }

    getPopup(): undefined {
      return undefined;
    }

    getElement(): HTMLElement {
      return this.element;
    }

    addTo(): this {
      el.shadowRoot!.append(this.element);
      return this;
    }

    remove(): void {}
  }
  const privateMap = el['session'] as unknown as { map: unknown; library: unknown };
  privateMap.map = {};
  privateMap.library = { Marker: FakeMarker, Popup: class {} };
  return constructedOptions;
}

it('defaults an omitted marker color to the themed brand token instead of the unthemed maplibre-gl default', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" data-lr-theme-scope style="--lr-color-brand: rgb(9, 8, 7)"></lr-map>`,
  )) as LyraMap;
  const constructedOptions = stubMarkerConstruction(el);

  el.markers = [{ id: 'unstyled', lngLat: [0, 0] }];
  await el.updateComplete;

  expect(constructedOptions).to.have.lengthOf(1);
  expect(constructedOptions[0]?.color).to.equal('currentColor');
  expect(getComputedStyle(el.shadowRoot!.querySelector('.maplibregl-marker')!).color).to.equal('rgb(9, 8, 7)');
});

it('retains default-coloured markers while CSS follows the brand token', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" data-lr-theme-scope style="--lr-color-brand: rgb(9, 8, 7)"></lr-map>`,
  )) as LyraMap;
  const constructedOptions = stubMarkerConstruction(el);
  el.markers = [
    { id: 'unstyled', lngLat: [0, 0] },
    { id: 'styled', lngLat: [1, 1], color: 'rgb(4, 5, 6)' },
  ];
  await el.updateComplete;
  expect(constructedOptions.map((options) => options?.color)).to.deep.equal([
    'currentColor',
    'currentColor',
  ]);

  el.setAttribute('data-lr-theme-scope', '');
  el.style.setProperty('--lr-color-brand', 'rgb(1, 2, 3)');
  const marker = el.shadowRoot!.querySelector('.maplibregl-marker')!;
  await waitUntil(() => getComputedStyle(marker).color === 'rgb(1, 2, 3)');
  expect(constructedOptions.length).to.equal(2);
});

it('does not collide two id-less markers placed at the same coordinates', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [
    { lngLat: [1, 1], label: 'first' },
    { lngLat: [1, 1], label: 'second' },
  ];
  await el.updateComplete;
  const instances = (el['session'].markers as unknown as { instances: Map<string, unknown> }).instances;
  expect(instances.size).to.equal(2);
});

it('retains the first unique nonempty explicit marker id while preserving idless occurrences', async function () {
  requireWebgl2.call(this);
  const el = await fixture<LyraMap>(html`<lr-map engine="maplibre"></lr-map>`);
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [
    { id: '', lngLat: [0, 0], label: 'Empty explicit id' },
    { id: ' station ', lngLat: [1, 1], label: 'First explicit id' },
    { id: 'station', lngLat: [2, 2], label: 'Duplicate explicit id' },
    { lngLat: [3, 3], label: 'First idless' },
    { lngLat: [3, 3], label: 'Second idless' },
  ];
  await el.updateComplete;

  const labels = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.maplibregl-marker')]
    .map((marker) => marker.getAttribute('aria-label'));
  expect(labels).to.have.members(['First explicit id', 'First idless', 'Second idless']);
  expect(labels).to.have.length(3);
});
