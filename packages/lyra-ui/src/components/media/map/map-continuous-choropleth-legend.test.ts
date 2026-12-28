import { aTimeout, fixture, fixtureCleanup, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-map.js';
import { type LyraMapStyleSpecification } from '../../lr-map.js';
import { CHOROPLETH_LOG_INTERPOLATION_BASE as BASE, choroplethLegendGradientImage } from './map-choropleth-legend.js';
import { loadMapDataLayerRuntime } from './map-feature-loader.js';
import '../../../translations/ar.js';
import '../../../translations/fr.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';
import { type TestMapInstance, type LyraMap, LOCAL_STYLE, dataLayerResourceId, waitUntilMapLoaded, choropleth } from '../../../../test/map-fixtures.js';

// The private paint seams below run synchronously, so the on-demand projection runtime loads first.
before(() => loadMapDataLayerRuntime());

// MapLibre owns WebGL contexts and workers outside the fixture's DOM subtree. Clearing fixtures
// after every test exercises the component's disconnect cleanup before the next map is mounted.
afterEach(() => fixtureCleanup());

describe('aria-label forwarding', () => {
  it('falls back to the localized default when neither label nor a host aria-label is set', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre" .mapStyle=${LOCAL_STYLE}></lr-map>`)) as LyraMap;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute('role')).to.equal(null);
    expect(base.getAttribute('aria-label')).to.equal(null);
    expect(el.map!.getCanvas().getAttribute('aria-label')).to.equal('Map');
  });

  it('reads back an omitted label as undefined, not the empty string', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    expect(el.label).to.equal(undefined);
  });

  it('uses a .strings override for the localized default when neither label nor a host aria-label is set', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`
      <lr-map engine="maplibre" .mapStyle=${LOCAL_STYLE} .strings=${{ map: 'Carte' }}></lr-map>
    `)) as LyraMap;
    await el.updateComplete;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    expect(el.map!.getCanvas().getAttribute('aria-label')).to.equal('Carte');
  });

  it('uses the label prop when set', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`
      <lr-map engine="maplibre" label="Delivery regions" .mapStyle=${LOCAL_STYLE}></lr-map>
    `)) as LyraMap;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    expect(el.map!.getCanvas().getAttribute('aria-label')).to.equal('Delivery regions');
  });

  it('suppresses the localized default label on the canvas when label is explicitly empty', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`
      <lr-map engine="maplibre" label="" .mapStyle=${LOCAL_STYLE}></lr-map>
    `)) as LyraMap;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    expect(el.map!.getCanvas().getAttribute('aria-label')).to.equal('');
  });

  it('forwards a nonempty host aria-label to the canvas', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`
      <lr-map engine="maplibre" aria-label="Forwarded label" .mapStyle=${LOCAL_STYLE}></lr-map>
    `)) as LyraMap;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    expect(el.map!.getCanvas().getAttribute('aria-label')).to.equal('Forwarded label');
  });

  it('lets a host aria-label win over the label prop', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(
      html`<lr-map engine="maplibre"
        label="Delivery regions"
        aria-label="Forwarded label"
        .mapStyle=${LOCAL_STYLE}
      ></lr-map>`,
    )) as LyraMap;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    expect(el.map!.getCanvas().getAttribute('aria-label')).to.equal('Forwarded label');
  });

  it('preserves an explicit empty host aria-label on the MapLibre canvas, updates it live, and restores the label fallback after removal', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(
      html`<lr-map engine="maplibre"
        label="Delivery regions"
        aria-label=""
        .mapStyle=${LOCAL_STYLE}
      ></lr-map>`,
    )) as LyraMap;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    const canvas = () => el.map?.getCanvas();

    expect(canvas()?.getAttribute('aria-label')).to.equal('');

    el.setAttribute('aria-label', 'Live delivery map');
    await el.updateComplete;
    expect(canvas()?.getAttribute('aria-label')).to.equal('Live delivery map');

    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(canvas()?.getAttribute('aria-label')).to.equal('Delivery regions');
  });
});

describe('dataLayers', () => {
  const POLY_LAYER = {
    sourceId: 'zones',
    geojson: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
          properties: {},
        },
      ],
    },
  } as unknown as import('../../lr-map.js').LyraMapGeoJsonDataLayer;

  it('defaults to an empty array with zero behavior change', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    expect(el.dataLayers).to.deep.equal([]);
  });

  it('retains the first unique nonempty data-layer sourceId before reconciliation', async function () {
    requireWebgl2.call(this);
    const el = await fixture<LyraMap>(html`<lr-map engine="maplibre"></lr-map>`);
    el.mapStyle = LOCAL_STYLE;
    el.dataLayers = [POLY_LAYER];
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(() => Boolean(dataLayerResourceId(el, 'zones')), 'source never added', { timeout: 2000 });

    const sourceId = dataLayerResourceId(el, 'zones');
    const source = el.map!.getSource(sourceId) as { setData: (geojson: unknown) => void };
    const updates: unknown[] = [];
    const originalSetData = source.setData.bind(source);
    source.setData = (geojson: unknown) => {
      updates.push(geojson);
      originalSetData(geojson);
    };
    const firstGeojson = { type: 'FeatureCollection', features: [] } as const;
    const duplicateGeojson = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: null, properties: { duplicate: true } }],
    } as const;

    el.dataLayers = [
      { sourceId: '', geojson: firstGeojson },
      { sourceId: ' zones ', geojson: firstGeojson },
      { sourceId: 'zones', geojson: duplicateGeojson },
    ] as unknown as typeof el.dataLayers;
    await el.updateComplete;

    expect(updates).to.deep.equal([firstGeojson]);
    const applied = el['session'].layers.sourceIds;
    expect([...applied.keys()]).to.deep.equal(['zones']);
  });

  it('keeps a colliding base-style source owned by its style across add and removal', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    el.dataLayers = [{ ...POLY_LAYER, sourceId: 'demo' }];
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(() => {
      const dataSourceId = dataLayerResourceId(el, 'demo');
      return Boolean(dataSourceId && el.map!.getSource(dataSourceId));
    }, 'component-owned source never became available', { timeout: 2000 });

    const dataSourceId = dataLayerResourceId(el, 'demo');
    expect(dataSourceId === 'demo').to.be.false;
    expect(el.map!.getSource('demo') != null).to.be.true;
    expect(el.map!.getSource(dataSourceId) != null).to.be.true;

    el.dataLayers = [];
    await el.updateComplete;

    expect(el.map!.getSource('demo') != null).to.be.true;
    expect(el.map!.getSource(dataSourceId) == null).to.be.true;
  });

  it('adds a source and fill/line/circle layers per entry once the style loads', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    el.dataLayers = [POLY_LAYER];
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(() => {
      const sourceId = dataLayerResourceId(el, 'zones');
      return el.map!.getLayer(`${sourceId}-fill`) != null;
    }, 'fill layer never added', {
      timeout: 2000,
    });

    const sourceId = dataLayerResourceId(el, 'zones');
    expect(el.map!.getSource(sourceId) != null).to.be.true;
    expect(el.map!.getLayer(`${sourceId}-fill`) != null).to.be.true;
    expect(el.map!.getLayer(`${sourceId}-line`) != null).to.be.true;
  });

  it('removing an entry (dataLayers reassigned without it) removes its source/layers, leaking nothing', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    el.dataLayers = [POLY_LAYER];
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(() => {
      const sourceId = dataLayerResourceId(el, 'zones');
      return el.map!.getLayer(`${sourceId}-fill`) != null;
    }, 'fill layer never added', {
      timeout: 2000,
    });
    const sourceId = dataLayerResourceId(el, 'zones');

    el.dataLayers = [];
    await el.updateComplete;

    expect(el.map!.getSource(sourceId) == null).to.be.true;
    expect(el.map!.getLayer(`${sourceId}-fill`) == null).to.be.true;
    expect(el.map!.getLayer(`${sourceId}-line`) == null).to.be.true;
    expect(el.map!.getLayer(`${sourceId}-circle`) == null).to.be.true;
  });

  it('updates existing source data in place when the same sourceId is reassigned with new geojson', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    el.dataLayers = [POLY_LAYER];
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(() => {
      const sourceId = dataLayerResourceId(el, 'zones');
      return el.map!.getSource(sourceId) != null;
    }, 'source never added', { timeout: 2000 });

    const sourceId = dataLayerResourceId(el, 'zones');
    const source = el.map!.getSource(sourceId) as { setData: (g: unknown) => void };
    let called = 0;
    const originalSetData = source.setData.bind(source);
    source.setData = (g: unknown) => {
      called++;
      originalSetData(g);
    };

    el.dataLayers = [{ ...POLY_LAYER, geojson: { type: 'FeatureCollection', features: [] } }];
    await el.updateComplete;

    expect(called).to.equal(1);
    expect(el.map!.getSource(sourceId) === source).to.be.true;
  });

  it('re-applies dataLayers after a mapStyle change (style.load handshake)', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    el.dataLayers = [POLY_LAYER];
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(() => {
      const sourceId = dataLayerResourceId(el, 'zones');
      return el.map!.getLayer(`${sourceId}-fill`) != null;
    }, 'fill layer never added', {
      timeout: 2000,
    });

    // Same "demo" source id as LOCAL_STYLE so the new style itself stays valid --
    // only the base layer's paint changes -- mirroring the sibling choropleth
    // "re-applies the choropleth once the new style finishes loading" test above.
    const NEXT_STYLE = {
      ...LOCAL_STYLE,
      layers: [{ id: 'demo', type: 'fill', source: 'demo', paint: { 'fill-opacity': 0.9 } }],
    } satisfies LyraMapStyleSpecification;
    el.mapStyle = NEXT_STYLE;
    await el.updateComplete;

    await waitUntil(() => {
      const sourceId = dataLayerResourceId(el, 'zones');
      return el.map!.getLayer(`${sourceId}-fill`) != null;
    }, 'dataLayers never re-applied', {
      timeout: 2000,
    });
    expect(el.map!.getSource(dataLayerResourceId(el, 'zones')) != null).to.be.true;
  });

  it('caps dataLayers at MAX_MAP_DATA_LAYERS, only applying the capped count of sources/layers', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    const CAP = 100; // mirrors map.class.ts's private MAX_MAP_DATA_LAYERS
    el.dataLayers = Array.from({ length: CAP * 2 }, (_, index) => ({
      ...POLY_LAYER,
      sourceId: `zone-${index}`,
    })) as unknown as typeof el.dataLayers;
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(
      () => Boolean(dataLayerResourceId(el, `zone-${CAP - 1}`)),
      'last within-cap data layer never applied',
      { timeout: 5000 },
    );

    const applied = el['session'].layers.sourceIds;
    expect(applied.size).to.equal(CAP);
    expect(dataLayerResourceId(el, `zone-${CAP}`)).to.equal('');
  });
});

describe('continuous choropleth legend', () => {
  const STOPS = [
    [0, '#f7fbff'],
    [50, '#6baed6'],
    [100, '#08306b'],
  ] as const;

  it('renders no legend panel at all when nothing asks for one', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    await el.updateComplete;
    // Compared as a boolean, never as a node: a failing chai assertion carrying a DOM node as
    // actual/expected hangs the whole file until the per-file watchdog.
    expect(
      el.shadowRoot!.querySelector('[part="legend"]') === null,
      'unset default is unchanged'
    ).to.be.true;
  });

  it('renders a gradient bar with endpoint captions from the choropleth stops', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.legendGradient = STOPS;
    await el.updateComplete;

    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="legend-gradient"]');
    expect(bar, 'the ramp bar renders').to.exist;
    const image = bar!.style.backgroundImage;
    expect(image, 'every stop reaches the gradient').to.contain('linear-gradient');
    expect(image).to.contain('0%');
    expect(image).to.contain('100%');
    // 50 of a 0..100 span sits at its true proportion, not at an evenly-spaced third.
    expect(image, 'intermediate stops sit at their value proportion').to.contain('50%');

    expect(
      el.shadowRoot!.querySelector('[part="legend-lo"]')!.textContent!.trim(),
      'low caption defaults to the lowest stop value'
    ).to.equal('0');
    expect(
      el.shadowRoot!.querySelector('[part="legend-hi"]')!.textContent!.trim(),
      'high caption defaults to the highest stop value'
    ).to.equal('100');
  });

  it('lets the endpoint captions be overridden', async () => {
    const el = (await fixture(
      html`<lr-map engine="maplibre"
        legend-gradient-lo-label="none"
        legend-gradient-hi-label="≥ 100"
      ></lr-map>`
    )) as LyraMap;
    el.legendGradient = STOPS;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="legend-lo"]')!.textContent!.trim()).to.equal('none');
    expect(el.shadowRoot!.querySelector('[part="legend-hi"]')!.textContent!.trim()).to.equal('≥ 100');
  });

  it('sorts stops ascending and drops unusable ones', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.legendGradient = [
      null,
      [50],
      [75, 42],
      [100, '#08306b'],
      [Number.NaN, '#ff0000'],
      [0, '#f7fbff'],
      [25, 'not-a-color'],
    ] as unknown as readonly (readonly [number, string])[];
    await el.updateComplete;
    expect(
      el.legendGradient.map(([value]) => value),
      'sorted ascending, non-finite and unparsable-colour stops removed'
    ).to.deep.equal([0, 100]);

    el.legendGradient = null as never;
    await el.updateComplete;
    expect(el.legendGradient).to.deep.equal([]);
  });

  it('renders no bar for fewer than two usable stops, since a flat block describes nothing', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.legendGradient = [[5, '#08306b']] as unknown as readonly (readonly [number, string])[];
    await el.updateComplete;
    expect(el.legendGradient.length).to.equal(0);
    expect(
      el.shadowRoot!.querySelector('[part="legend-gradient"]') === null,
      'no bar rendered'
    ).to.be.true;
  });

  it('hides the ramp bar from assistive tech, leaving the captions to carry the meaning', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.legendGradient = STOPS;
    await el.updateComplete;
    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="legend-gradient"]')!;
    expect(bar.getAttribute('aria-hidden')).to.equal('true');
    expect(bar.hasAttribute('inert'), 'not a tab stop either').to.be.true;
  });

  it('renders a logarithmic choropleth key with the same non-linear colour progression as its layer', async () => {
    const linear = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    linear.choropleth = {
      ...choropleth(
        'linear-regions',
        STOPS.map(([value, color]) => [value, color]),
      ),
      interpolation: 'linear',
    };
    linear.legendGradient = STOPS;
    await linear.updateComplete;

    const logarithmic = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    logarithmic.choropleth = {
      ...choropleth(
        'log-regions',
        STOPS.map(([value, color]) => [value, color]),
      ),
      interpolation: 'logarithmic',
    };
    logarithmic.legendGradient = STOPS;
    await logarithmic.updateComplete;

    const linearImage = linear.shadowRoot!
      .querySelector<HTMLElement>('[part="legend-gradient"]')!
      .style.backgroundImage;
    const logarithmicImage = logarithmic.shadowRoot!
      .querySelector<HTMLElement>('[part="legend-gradient"]')!
      .style.backgroundImage;
    expect(logarithmicImage, 'the key must not retain a CSS-linear colour progression').to.not.equal(
      linearImage
    );
    expect(
      logarithmicImage.includes('color-mix'),
      'the rendered key carries sampled ramp colors'
    ).to.be.true;
  });

  it('shows the color of the layer all along a logarithmic key, however wide its interval is', () => {
    for (const top of [2, 100, 50_000]) {
      const image = choroplethLegendGradientImage([[0, '#000000'], [top, '#ffffff']], 'logarithmic');
      const samples = [[0, 0], ...[...image.matchAll(/#ffffff ([\d.]+)%\) ([\d.]+)%/g)].map(match => [Number(match[2]), Number(match[1])]), [100, 100]];
      expect(samples.length).to.equal(9);
      for (const value of [0.1, 0.25, 0.5, 1, 1.5, 2, 5, 12.5, 40].filter(entry => entry <= top)) {
        const at = value / top * 100, next = samples.findIndex(([position]) => position! >= at);
        const [from, to] = [samples[next - 1]!, samples[next]!];
        const shown = from[1]! + (to[1]! - from[1]!) * (at - from[0]!) / (to[0]! - from[0]!);
        expect(shown, `${value} of ${top}`).to.be.closeTo((1 - BASE ** value) / (1 - BASE ** top) * 100, 6);
      }
    }
  });

  it('warns in dev mode when legendGradient does not describe the choropleth stops', async () => {
    const key = 'lyra-map-legend-choropleth-mismatch';
    (globalThis as unknown as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.delete(key);
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
    try {
      const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
      el.choropleth = choropleth('regions', [[0, '#f7fbff'], [100, '#08306b']]);
      el.legendGradient = [[0, '#f7fbff'], [100, '#ff0000']];
      await el.updateComplete;
    } finally {
      console.warn = originalWarn;
    }
    expect(
      warnings.some((message) => message.includes('legendGradient')),
      'a visually false key is made audible'
    ).to.be.true;
  });

  it('does not warn when legendGradient is built from the choropleth stops', async () => {
    const key = 'lyra-map-legend-choropleth-mismatch';
    (globalThis as unknown as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.delete(key);
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
    try {
      const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
      const layer = choropleth('regions', [[0, '#f7fbff'], [100, '#08306b']]);
      el.choropleth = layer;
      el.legendGradient = layer.stops;
      await el.updateComplete;
    } finally {
      console.warn = originalWarn;
    }
    expect(
      warnings.some((message) => message.includes('legendGradient')),
      'an agreed key is not a defect'
    ).to.be.false;
  });

  it('opens the legend panel for slotted legend content alone', async () => {
    const el = (await fixture(
      html`<lr-map engine="maplibre"><div slot="legend" id="custom">Custom key</div></lr-map>`
    )) as LyraMap;
    await el.updateComplete;
    await aTimeout(0);
    expect(
      el.shadowRoot!.querySelector('[part="legend"]'),
      'the panel renders so slotted content sits inside the map layout'
    ).to.exist;
    const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="legend"]')!;
    expect(
      slot.assignedElements({ flatten: true }).map((node) => node.id),
      'the custom legend is assigned'
    ).to.deep.equal(['custom']);
  });
});

describe('choropleth interpolation', () => {
  const GEOJSON = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { population: 5 },
        geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
      },
    ],
  } as never;

  const paintExprFor = async (
    interpolation?: string,
    options: {
      stops?: readonly (readonly [number, string])[];
      stepBaseColor?: string;
      style?: string;
    } = {},
  ) => {
    const el = (await fixture(html`<lr-map engine="maplibre" style=${options.style ?? ''}></lr-map>`)) as LyraMap;
    const applied: unknown[] = [];
    // Stand in for the maplibre instance: applyChoropleth() only needs the handful of methods it
    // calls, and this keeps the assertion on the emitted expression rather than on a real GL context.
    (el['session'] as unknown as { map: unknown }).map = {
      getSource: () => undefined,
      addSource: () => {},
      getLayer: () => undefined,
      addLayer: (spec: { paint?: Record<string, unknown> }) => {
        applied.push(spec.paint?.['fill-color']);
      },
      setPaintProperty: () => {},
      getStyle: () => ({ layers: [] }),
    };
    el.choropleth = {
      sourceId: 'regions',
      geojson: GEOJSON,
      field: 'population',
      stops: options.stops ?? [[0, '#eee'], [100, '#036']],
      ...(options.stepBaseColor ? { stepBaseColor: options.stepBaseColor } : {}),
      ...(interpolation ? { interpolation } : {}),
    } as never;
    el['session'].fill.applyChoropleth();
    return applied[0] as unknown[];
  };

  it('interpolates linearly by default, unchanged', async () => {
    const expr = await paintExprFor();
    expect(expr[0]).to.equal('interpolate');
    expect(expr[1], 'the unset default stays linear').to.deep.equal(['linear']);
  });

  it('emits an exponential interpolation for logarithmic, compressing a heavy tail', async () => {
    // maplibre has no ['log'] interpolation; ['exponential', base<1] is the documented way to
    // weight the ramp toward the low end, which is the effect a log scale is wanted for.
    const expr = await paintExprFor('logarithmic');
    expect(expr[0]).to.equal('interpolate');
    expect((expr[1] as unknown[])[0]).to.equal('exponential');
    expect((expr[1] as unknown[])[1], 'a sub-1 base').to.be.lessThan(1);
  });

  it('emits a step expression for discrete bands rather than a ramp', async () => {
    // A continuous ramp puts colors on the map that appear nowhere in a banded legend, and renders
    // two regions in the same advertised band as visibly different colors.
    const expr = await paintExprFor('step' as never);
    expect(expr[0], 'discrete bands, not a ramp').to.equal('step');
    expect(expr[1]).to.deep.equal(['get', 'population']);
    expect(expr[2], 'the base output defaults to the first stop color').to.equal('#eee');
    expect(expr.slice(3), 'thresholds stay in the data own units').to.deep.equal([
      0,
      '#eee',
      100,
      '#036',
    ]);
  });

  it('keeps stops in the data own units under either interpolation', async () => {
    // The whole point: a consumer must not have to pre-transform to log10 and then hand-relabel
    // the legend back into real units.
    const linear = await paintExprFor();
    const log = await paintExprFor('logarithmic');
    expect(linear.slice(3), 'linear stop values').to.deep.equal([0, '#eee', 100, '#036']);
    expect(log.slice(3), 'identical stop values under log').to.deep.equal([0, '#eee', 100, '#036']);
  });

  it('resolves CSS token colors before emitting interpolate and step expressions', async () => {
    const options = {
      stops: [[0, 'var(--map-test-low)'], [100, 'var(--map-test-high)']] as const,
      stepBaseColor: 'var(--map-test-base)',
      style:
        '--map-test-low: rgb(1, 2, 3); --map-test-high: rgb(4, 5, 6); ' +
        '--map-test-base: rgb(7, 8, 9)',
    };
    const interpolate = await paintExprFor('linear', options);
    const step = await paintExprFor('step', options);

    expect(interpolate.slice(3), 'continuous ramp colors').to.deep.equal([
      0,
      'rgb(1, 2, 3)',
      100,
      'rgb(4, 5, 6)',
    ]);
    expect(step.slice(2), 'step base and band colors').to.deep.equal([
      'rgb(7, 8, 9)',
      0,
      'rgb(1, 2, 3)',
      100,
      'rgb(4, 5, 6)',
    ]);
  });

  it('resolves modern choropleth stop and base colors before building MapLibre expressions', async () => {
    const options = {
      stops: [[0, 'color(srgb 0.25 0.5 0.75)'], [100, 'color-mix(in srgb, red 50%, blue 50%)']] as const,
      stepBaseColor: 'oklch(70% 0.1 200)',
    };
    const interpolate = await paintExprFor('linear', options);
    const step = await paintExprFor('step', options);
    expect(interpolate.slice(3)).to.deep.equal([0, 'rgb(64, 128, 191)', 100, 'rgb(128, 0, 128)']);
    expect(step[2]).to.match(/^rgb\(\d+, \d+, \d+\)$/);
    expect(step.slice(3)).to.deep.equal([0, 'rgb(64, 128, 191)', 100, 'rgb(128, 0, 128)']);
  });
});

// `lr-map-click` used to query only the choropleth fill layer, so clicking a `dataLayers` polygon
// produced `feature: undefined` -- indistinguishable from clicking empty ocean. That broke the
// pattern the two properties invite: choropleth for features that have a value, a data layer for
// features that exist but have none.
describe('lr-map-click across choropleth and dataLayers', () => {
  const ZONES = {
    sourceId: 'zones',
    geojson: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
          properties: {},
        },
      ],
    },
  } as unknown as import('../../lr-map.js').LyraMapGeoJsonDataLayer;

  async function readyMap(): Promise<LyraMap> {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    await el.updateComplete;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });
    return el;
  }

  /** Data layers get generated internal ids (`lr-data-layer-N`), so a test must resolve the
   *  authored `sourceId` through the component rather than assuming the public name. */
  const resolvedSourceId = (el: LyraMap, publicSourceId: string): string =>
    el['session'].layers.sourceIds.get(
      publicSourceId
    ) ?? '';

  async function withZones(): Promise<{ el: LyraMap; zones: string }> {
    const el = await readyMap();
    el.dataLayers = [ZONES];
    await el.updateComplete;
    await waitUntil(() => resolvedSourceId(el, 'zones') !== '', 'data layer never applied', {
      timeout: 2000,
    });
    const zones = resolvedSourceId(el, 'zones');
    await waitUntil(() => el.map!.getLayer(`${zones}-fill`) != null, 'fill layer never added', {
      timeout: 2000,
    });
    return { el, zones };
  }

  it('queries every applied dataLayers layer, not only the choropleth fill', async function () {
    requireWebgl2.call(this);
    const { el, zones } = await withZones();
    el.choropleth = choropleth('both-choropleth', [
      [0, '#000000'],
      [10, '#ffffff'],
    ]);
    await el.updateComplete;
    await waitUntil(() => el.map!.getLayer('both-choropleth-fill') != null, 'choropleth layer', {
      timeout: 2000,
    });

    let queried: string[] = [];
    el.map!.queryRenderedFeatures = ((_point: unknown, options?: { layers?: string[] }) => {
      queried = options?.layers ?? [];
      return [];
    }) as TestMapInstance['queryRenderedFeatures'];
    el.map!.fire('click', { lngLat: { lng: 1, lat: 2 }, point: { x: 5, y: 5 } });

    expect(queried, 'choropleth fill still queried').to.include('both-choropleth-fill');
    expect(queried, 'data layer fill queried').to.include(`${zones}-fill`);
    expect(queried, 'data layer line queried').to.include(`${zones}-line`);
    expect(queried, 'data layer circle queried').to.include(`${zones}-circle`);
  });

  it('attributes a data-layer hit to its authored sourceId', async function () {
    requireWebgl2.call(this);
    const { el, zones } = await withZones();
    const hit = {
      type: 'Feature',
      properties: { name: 'no data' },
      geometry: { type: 'Point', coordinates: [0, 0] },
      layer: { id: `${zones}-fill` },
    };
    el.map!.queryRenderedFeatures = (() => [hit]) as TestMapInstance['queryRenderedFeatures'];

    let detail: { feature?: unknown; origin?: string; sourceId?: string } | undefined;
    el.addEventListener('lr-map-click', (e) => (detail = (e as CustomEvent).detail));
    el.map!.fire('click', { lngLat: { lng: 0, lat: 0 }, point: { x: 5, y: 5 } });

    expect(detail!.feature, 'the data-layer polygon is now identifiable').to.equal(hit);
    expect(detail!.origin).to.equal('data-layer');
    expect(detail!.sourceId).to.equal('zones');
  });

  it('attributes a choropleth hit to the choropleth, with no sourceId', async function () {
    requireWebgl2.call(this);
    const el = await readyMap();
    el.choropleth = choropleth('attributed-choropleth', [
      [0, '#000000'],
      [10, '#ffffff'],
    ]);
    await el.updateComplete;
    await waitUntil(
      () => el.map!.getLayer('attributed-choropleth-fill') != null,
      'layer never added',
      { timeout: 2000 }
    );

    const hit = {
      type: 'Feature',
      properties: { value: 5 },
      geometry: { type: 'Point', coordinates: [0, 0] },
      layer: { id: 'attributed-choropleth-fill' },
    };
    el.map!.queryRenderedFeatures = (() => [hit]) as TestMapInstance['queryRenderedFeatures'];

    let detail: { origin?: string; sourceId?: string } | undefined;
    el.addEventListener('lr-map-click', (e) => (detail = (e as CustomEvent).detail));
    el.map!.fire('click', { lngLat: { lng: 0, lat: 0 }, point: { x: 5, y: 5 } });

    expect(detail!.origin).to.equal('choropleth');
    expect(detail!.sourceId).to.equal(undefined);
  });

  it('leaves origin and sourceId undefined when nothing was hit', async function () {
    requireWebgl2.call(this);
    const { el } = await withZones();
    el.map!.queryRenderedFeatures = (() => []) as TestMapInstance['queryRenderedFeatures'];

    let detail: { feature?: unknown; origin?: string; sourceId?: string } | undefined;
    el.addEventListener('lr-map-click', (e) => (detail = (e as CustomEvent).detail));
    el.map!.fire('click', { lngLat: { lng: 0, lat: 0 }, point: { x: 5, y: 5 } });

    expect(detail!.feature).to.equal(undefined);
    expect(detail!.origin).to.equal(undefined);
    expect(detail!.sourceId).to.equal(undefined);
  });
});
