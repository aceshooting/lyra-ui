import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog, dashboardCatalog, initialCatalog, liveDashboardCatalog, liveDashboardRoles } from '../catalog.js';
import { buildCatalogPrompt, describeCatalogRole, exportCatalogJsonSchema } from '../prompts.js';
import { validateView } from '../runtime.js';
import { dashboardRoleNames } from './dashboard.js';
import type { JsonObject, LyraGenCatalog, LyraGenNode } from '../types.js';

const view = (catalog: LyraGenCatalog, root: LyraGenNode) => ({ version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'dashboard-test', revision: 0, root });

test('the dashboard overlay adds reviewed roles without changing the base catalog', () => {
  const overlay = dashboardCatalog();
  assert.equal(overlay.id, `${initialCatalog.id}+dashboard`);
  assert.equal(overlay.version, initialCatalog.version);
  assert.ok(Object.isFrozen(overlay));
  for (const role of dashboardRoleNames) {
    assert.ok(Object.hasOwn(overlay.components, role), role);
    assert.equal(Object.hasOwn(initialCatalog.components, role), false, role);
    const component = overlay.components[role]!;
    assert.ok(component.useWhen && component.examples?.length, `${role}: reviewed usage and example`);
    for (const example of component.examples!) {
      const checked = validateView(view(overlay, example), overlay);
      assert.ok(checked.ok, `${role}: ${JSON.stringify(checked.diagnostics)}`);
    }
  }
  for (const [role, component] of Object.entries(initialCatalog.components)) assert.equal(overlay.components[role], component);
  const custom = createCatalog({ id: 'host', version: '2', components: { gauge: initialCatalog.components['text']! } });
  assert.throws(() => dashboardCatalog(custom), /already defines gauge/u);
});

test('dashboard roles bound generated data and refuse URL or callback members', () => {
  const overlay = dashboardCatalog();
  const rejects = (root: LyraGenNode): void => assert.equal(validateView(view(overlay, root), overlay).ok, false, JSON.stringify(root));
  rejects({ id: 'g', type: 'gauge', props: { value: 3 } });
  rejects({ id: 'g', type: 'gauge', props: { label: 'Load', value: 3, thresholds: Array.from({ length: 9 }, (_, at) => ({ at, variant: 'brand' })) } });
  rejects({ id: 's', type: 'sparkline', props: { label: 'Trend', values: [] } });
  rejects({ id: 's', type: 'sparkline', props: { label: 'Trend', values: Array.from({ length: 501 }, () => 1) } });
  rejects({ id: 'f', type: 'funnel', props: { label: 'Funnel', stages: [{ label: 'A', value: 1, color: 'red' }] } });
  rejects({ id: 'n', type: 'number-ticker', props: { value: 1, valueFormatter: 'x' } });
  rejects({ id: 'n', type: 'number-ticker', props: { value: 1, currency: 'EURO' } });
  rejects({ id: 'p', type: 'poll-status', props: { withRefresh: true } });
});

test('dashboard boards admit only panels and metric strips with bounded spans', () => {
  for (const catalog of [dashboardCatalog(), liveDashboardCatalog]) {
    const panel = (span: number | string): LyraGenNode => ({ id: 'panel', type: 'panel', props: { label: 'Results', span } });
    const check = (child: LyraGenNode) => validateView(view(catalog, { id: 'root', type: 'board', children: [child] }), catalog).ok;
    for (const span of [1, 2, 'full']) assert.equal(check(panel(span)), true);
    for (const span of [0, 3, 1.5, '2', 'calc(100%)']) assert.equal(check(panel(span)), false);
    assert.equal(check({ id: 'copy', type: 'text', text: 'Not a board panel' }), false);
    assert.equal(check({ id: 'strip', type: 'metric-row', children: [panel(1)] }), false);
    assert.equal(check({ id: 'strip', type: 'metric-row', children: [
      { id: 'metric', type: 'stat', props: { label: 'Total', value: '12' } },
    ] }), true);
    assert.equal(validateView(view(catalog, { id: 'root', type: 'board', props: { style: 'color:red' } }), catalog).ok, false);
    assert.equal(validateView(view(catalog, { id: 'root', type: 'board', props: { viewStyles: [] } }), catalog).ok, false);
  }
  const compact = createCatalog({ id: 'text-only', version: '1', components: { text: initialCatalog.components['text']! } });
  assert.doesNotThrow(() => dashboardCatalog(compact), 'the overlay still accepts custom bases without stats');
});

test('dashboard heatmaps accept measured gutters and bounded CSS pixels', () => {
  for (const catalog of [dashboardCatalog(), liveDashboardCatalog]) {
    const role = describeCatalogRole(catalog, 'heatmap') as { properties: Record<string, unknown> };
    assert.deepEqual(role.properties['rowLabelWidth'], {
      anyOf: [{ type: 'string', enum: ['auto'] }, { type: 'number', minimum: 0, maximum: 512 }],
    });
    assert.match(JSON.stringify(exportCatalogJsonSchema(catalog)), /"rowLabelWidth"/u);
    const sample = catalog.components['heatmap']!.examples![0]!;
    const accepts = (rowLabelWidth: number | string | null) => validateView(view(catalog, {
      ...sample, props: { ...sample.props, rowLabelWidth },
    }), catalog).ok;
    assert.ok(validateView(view(catalog, sample), catalog).ok);
    for (const width of ['auto', 0, 100.5, 512]) assert.equal(accepts(width), true, String(width));
    for (const width of ['100', '100px', -1, 512.1, null]) assert.equal(accepts(width), false, String(width));
  }
});

test('dashboard heatmaps validate optional fit, radius, and label-interval bounds', () => {
  for (const catalog of [dashboardCatalog(), liveDashboardCatalog]) {
    const sample = catalog.components['heatmap']!.examples![0]!;
    const accepts = (props: LyraGenNode['props']) => validateView(view(catalog, {
      ...sample, props: { ...sample.props, ...props },
    }), catalog).ok;
    assert.ok(accepts({ fitToWidth: true, minCellSize: 4, maxCellSize: 128, cellRadius: 12, colLabelInterval: 12 }));
    assert.ok(accepts({ fitToWidth: false, minCellSize: 16.5, maxCellSize: 32, cellRadius: 0, colLabelInterval: 1 }));
    const invalidOverrides: readonly JsonObject[] = [
      { fitToWidth: 'true' }, { minCellSize: 3 }, { minCellSize: 129 }, { maxCellSize: 2 },
      { maxCellSize: 128.1 }, { cellRadius: 12.1 }, { cellRadius: -1 }, { colLabelInterval: 0 },
      { colLabelInterval: 1.5 }, { colLabelInterval: 13 },
    ];
    for (const props of invalidOverrides) assert.equal(accepts(props), false, JSON.stringify(props));
  }
});

test('a slider drives a gauge through reads in the live dashboard preset', () => {
  const catalog = liveDashboardCatalog;
  assert.equal(catalog.id, `${initialCatalog.id}+dashboard/live`);
  assert.deepEqual(Object.keys(catalog.components), [...liveDashboardRoles]);
  assert.deepEqual(catalog.actions ?? {}, {});
  const root: LyraGenNode = { id: 'root', type: 'stack', children: [
    { id: 'limit', type: 'slider', props: { label: 'Limit', min: 0, max: 100, step: 1, value: 40 }, bindings: { value: '/limit' } },
    { id: 'gauge', type: 'gauge', props: { label: 'Limit preview', value: 40, max: 100 }, reads: { value: '/limit' } },
  ] };
  assert.ok(validateView(view(catalog, root), catalog).ok);
  // The full overlay is a pool; the preset must fit the default prompt budget with room to spare.
  assert.ok(buildCatalogPrompt(catalog).length < 60000);
});

test('the map overlay keeps the basemap host-owned and bounds generated geography', async () => {
  const { mapCatalog } = await import('../catalog.js');
  assert.throws(() => mapCatalog(initialCatalog, { mapStyle: '' }), /mapStyle/u);
  const style = { version: 8, sources: {}, layers: [] };
  const catalog = mapCatalog(liveDashboardCatalog, { mapStyle: style });
  assert.equal(catalog.id, `${initialCatalog.id}+dashboard/live+map`);
  assert.throws(() => mapCatalog(catalog, { mapStyle: style }), /already defines map/u);
  const map = catalog.components['map']!;
  assert.deepEqual(map.hostProperties, ['mapStyle']);
  assert.equal(Object.hasOwn(map.properties, 'mapStyle'), false);
  assert.equal(buildCatalogPrompt(catalog).includes('"version":8'), false);
  const prepared = map.prepareProperties!({ label: 'Sites' });
  assert.deepEqual(prepared['mapStyle'], style);
  const dark = { version: 8, sources: {}, layers: [{ id: 'night' }] };
  const themed = mapCatalog(initialCatalog, { mapStyle: style, mapStyleDark: dark });
  const themedMap = themed.components['map']!;
  const preparedDark = themedMap.prepareProperties!({ label: 'Sites' })['mapStyleDark'];
  dark.layers[0]!.id = 'changed';
  assert.deepEqual(preparedDark, { version: 8, sources: {}, layers: [{ id: 'night' }] });
  assert.equal(Object.isFrozen(preparedDark), true);
  assert.equal(Object.isFrozen((preparedDark as typeof dark).layers[0]), true);
  assert.deepEqual(themedMap.hostProperties, ['mapStyle', 'mapStyleDark']);
  assert.equal(validateView(view(themed, { id: 'm', type: 'map', props: { label: 'Sites', mapStyleDark: 'other' } }), themed).ok, false);
  assert.throws(() => mapCatalog(initialCatalog, { mapStyle: style, mapStyleDark: '' }), /mapStyleDark/u);
  const ok = (root: LyraGenNode): boolean => validateView(view(catalog, root), catalog).ok;
  assert.equal(ok(map.examples![0]!), true);
  assert.equal(ok({ id: 'm', type: 'map', props: { label: 'Sites', mapStyle: 'https://tiles.invalid/style.json' } }), false);
  assert.equal(ok({ id: 'm', type: 'map', props: { label: 'Sites', center: [200, 0] } }), false);
  assert.equal(ok({ id: 'm', type: 'map', props: { label: 'Sites', markers: [{ lngLat: [1, 2], label: 'A', unsafeHtml: '<b>x</b>' }] } }), false);
  assert.equal(ok({ id: 'm', type: 'map', props: { label: 'Sites', markers: Array.from({ length: 501 }, () => ({ lngLat: [1, 2], label: 'A' })) } }), false);
});

test('map choropleth colours only host-declared regions from generated values', async () => {
  const { mapCatalog } = await import('../catalog.js');
  const square = (id: string, x: number) => ({ type: 'Feature' as const, properties: { code: id }, geometry: { type: 'Polygon', coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] } });
  const regions = { geojson: { type: 'FeatureCollection' as const, features: [square('north', 0), square('south', 2)] }, idProperty: 'code', palette: ['#eef', '#33a'] };
  assert.throws(() => mapCatalog(initialCatalog, { mapStyle: 'https://tiles.example.com/style.json', regions: { ...regions, idProperty: 'missing' } }), /unique string id/u);
  const catalog = mapCatalog(initialCatalog, { mapStyle: 'https://tiles.example.com/style.json', regions });
  const map = catalog.components['map']!;
  assert.match(map.useWhen!, /north, south/u);
  const ok = (props: Record<string, unknown>): boolean => validateView(view(catalog, { id: 'm', type: 'map', props: { label: 'Sales', ...props } } as LyraGenNode), catalog).ok;
  assert.equal(ok({ choropleth: { values: { north: 4, south: 10 } } }), true);
  assert.equal(ok({ choropleth: { values: { north: 4, south: 10, west: 1 } } }), false);
  assert.equal(ok({ choropleth: { values: {}, geojson: {} } }), false);
  const prepared = map.prepareProperties!({ label: 'Sales', choropleth: { values: { north: 4, south: 10 } } });
  const layer = prepared['choropleth'] as { sourceId: string; field: string; stops: unknown; geojson: { features: { properties: Record<string, unknown> }[] } };
  assert.equal(layer.field, 'value');
  assert.deepEqual(layer.stops, [[4, '#eef'], [10, '#33a']]);
  assert.deepEqual(layer.geojson.features.map(feature => [feature.properties['code'], feature.properties['value']]), [['north', 4], ['south', 10]]);
  assert.throws(() => map.prepareProperties!({ label: 'Sales', choropleth: { values: { east: 1 } } }), /declared regions/u);
  assert.equal(Object.hasOwn(mapCatalog(initialCatalog, { mapStyle: 'https://tiles.example.com/style.json' }).components['map']!.properties, 'choropleth'), false);
});

test('panel cards keep their maximize and collapse controls under host policy', () => {
  const overlay = dashboardCatalog();
  const panel = overlay.components['panel']!;
  assert.equal(panel.tag, 'lr-widget');
  assert.deepEqual(Object.keys(panel.properties).sort(), ['label', 'span']);
  assert.deepEqual(panel.prepareProperties!({ label: 'Revenue' }), { label: 'Revenue', expandable: true, collapsible: false });
  const checked = (catalog: LyraGenCatalog, props: Record<string, unknown>) => validateView(view(catalog, { id: 'p', type: 'panel', props, children: [{ id: 't', type: 'text', text: 'Body' }] } as LyraGenNode), catalog).ok;
  assert.equal(checked(overlay, { label: 'Revenue' }), true);
  assert.equal(checked(overlay, {}), false, 'a panel needs its title');
  assert.equal(checked(overlay, { label: 'Revenue', sublabel: 'Last 30 days' }), false, 'a panel header is one title line');
  assert.equal(checked(overlay, { label: 'Revenue', expandable: false }), false, 'generated content cannot remove maximize');
  assert.equal(checked(overlay, { label: 'Revenue', collapsible: true }), false, 'generated content cannot add collapse');
  const custom = dashboardCatalog(initialCatalog, { panel: { expandable: false, collapsible: true } }).components['panel']!;
  assert.deepEqual(custom.prepareProperties!({ label: 'Revenue', expandable: true }), { label: 'Revenue', expandable: false, collapsible: true });
  assert.equal(dashboardCatalog().components['panel'], panel, 'the default overlay shares one reviewed definition');
  assert.ok(liveDashboardRoles.includes('panel'));
  const only = createCatalog({ id: 'panel-only', version: '1', components: { panel, text: initialCatalog.components['text']! } });
  const prompt = buildCatalogPrompt(only);
  assert.ok(prompt.includes('panel'));
  assert.equal(/expandable|collapsible/u.test(prompt), false, 'host controls stay out of the prompt');
});

test('ranking and treemap roles prepare bounded numeric formats in the supplied locale', () => {
  const catalog = dashboardCatalog();
  for (const type of ['bar-list', 'treemap']) {
    const role = catalog.components[type]!;
    const sample = role.examples![0]!;
    const formats: JsonObject[] = [
      { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 },
      { style: 'percent', maximumFractionDigits: 1 },
      { style: 'unit', unit: 'hour', unitDisplay: 'long' },
      { style: 'decimal', notation: 'compact' },
    ];
    for (const format of formats) {
      const props = { ...sample.props, format };
      assert.equal(validateView(view(catalog, { ...sample, props }), catalog).ok, true);
      for (const locale of ['en-US', 'de-DE']) {
        const prepared = role.prepareProperties!(props, { locale });
        assert.equal(Object.hasOwn(prepared, 'format'), false);
        const formatter = prepared['valueFormatter'] as (value: number) => string;
        assert.equal(formatter(1234.5), new Intl.NumberFormat(locale, format as Intl.NumberFormatOptions).format(1234.5));
      }
    }
    assert.equal(Object.hasOwn(role.prepareProperties!(sample.props!), 'valueFormatter'), false);
    const invalidFormats: JsonObject[] = [{ style: 'decimal', notation: 'arbitrary' }, { style: 'unit', unit: 'invalid' }];
    for (const invalid of invalidFormats) {
      assert.equal(validateView(view(catalog, { ...sample, props: { ...sample.props, format: invalid } }), catalog).ok, false);
    }
    assert.equal(validateView(view(catalog, { ...sample, props: { ...sample.props, valueFormatter: 'x' } }), catalog).ok, false);
    assert.throws(() => role.prepareProperties!({ ...sample.props, format: { style: 'currency' } }));
  }
});
