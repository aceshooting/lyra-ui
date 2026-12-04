import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog, dashboardCatalog, initialCatalog, mapCatalog } from './catalog.js';
import { formatRepairMessage } from './repair-message.js';
import { validateView } from './runtime.js';
import type { JsonValue, LyraGenCatalog, LyraGenNode, LyraGenView } from './types.js';

const catalog = dashboardCatalog(initialCatalog);
const view = (source: LyraGenCatalog, children: LyraGenNode[]): LyraGenView => ({ version: '1', catalog: { id: source.id, version: source.version }, surfaceId: 'checks', revision: 0, root: { id: 'root', type: 'stack', children } });
const table = (id: string, format?: JsonValue): LyraGenNode => ({ id, type: 'table', props: { caption: 'Revenue', columns: [{ key: 'c0', label: 'Amount', ...(format === undefined ? {} : { format }) }], rows: [{ c0: 1200 }] } });
const bars = (id: string, format: JsonValue): LyraGenNode => ({ id, type: 'bar-list', props: { label: 'Top', items: [{ label: 'A', value: 1 }], format } });

test('schema-valid table formats whose members contradict are rejected at the node with a repair hint', () => {
  for (const format of [{ kind: 'number', style: 'currency' }, { kind: 'number', style: 'unit' }, { kind: 'number', style: 'currency', currency: 'E1R' }, { kind: 'number', currency: 'EUR' }] as JsonValue[]) {
    const result = validateView(view(catalog, [table('good'), table('bad', format)]), catalog);
    assert.equal(result.ok, false, JSON.stringify(format));
    assert.deepEqual(result.diagnostics.map(d => [d.code, d.path]), [['props.invalid', '/root/children/1/props/columns/0/format']]);
    assert.ok(result.diagnostics[0]!.hint);
    const isolated = validateView(view(catalog, [table('good'), table('bad', format)]), catalog, { recovery: 'isolate' });
    assert.equal(isolated.ok, true);
    assert.deepEqual(isolated.isolated?.map(entry => entry.nodeId), ['bad']);
  }
});

test('a lowercase table currency is accepted and displayed as its uppercase code', () => {
  const result = validateView(view(catalog, [table('t', { kind: 'number', style: 'currency', currency: 'eur' })]), catalog);
  assert.equal(result.ok, true);
  const prepared = catalog.components['table']!.prepareProperties!(table('t', { kind: 'number', style: 'currency', currency: 'eur' }).props!, { locale: 'en' });
  const column = (prepared['columns'] as readonly Record<string, unknown>[])[0]!;
  assert.equal((column['cell'] as (row: unknown) => string)({ c0: 12 }), new Intl.NumberFormat('en', { style: 'currency', currency: 'EUR' }).format(12));
});

test('shared number formats reject a missing currency or unit and malformed codes before rendering', () => {
  for (const format of [{ style: 'currency' }, { style: 'unit' }, { style: 'currency', currency: 'E1R' }, { style: 'decimal', currency: 'EUR' }, { style: 'decimal', unit: 'meter' }] as JsonValue[]) {
    const result = validateView(view(catalog, [bars('bars', format)]), catalog);
    assert.equal(result.ok, false, JSON.stringify(format));
    assert.equal(result.diagnostics[0]!.code, 'props.invalid');
    assert.match(result.diagnostics[0]!.path, /^\/root\/children\/0\/props\/format/u);
  }
  for (const format of [{ style: 'currency', currency: 'eur' }, { style: 'decimal', unitDisplay: 'long' }, { style: 'unit', unit: 'meter' }] as JsonValue[]) {
    assert.equal(validateView(view(catalog, [bars('bars', format)]), catalog).ok, true, JSON.stringify(format));
    assert.doesNotThrow(() => catalog.components['bar-list']!.prepareProperties!(bars('bars', format).props!, { locale: 'en' }));
  }
});

test('an undeclared choropleth region is rejected at its own value path and names the declared ids', () => {
  const square = (id: string, x: number) => ({ type: 'Feature' as const, properties: { code: id }, geometry: { type: 'Polygon', coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] } });
  const map = mapCatalog(initialCatalog, { mapStyle: 'https://tiles.example.com/style.json', regions: { geojson: { type: 'FeatureCollection', features: [square('north', 0), square('south', 2)] }, idProperty: 'code' } });
  const node: LyraGenNode = { id: 'sales', type: 'map', props: { label: 'Sales', choropleth: { values: { north: 1, east: 2 } } } };
  const result = validateView(view(map, [node]), map);
  assert.equal(result.ok, false);
  assert.deepEqual(result.diagnostics.map(d => [d.code, d.path]), [['props.invalid', '/root/children/0/props/choropleth/values/east']]);
  assert.match(result.diagnostics[0]!.hint ?? '', /north, south/u);
  const message = formatRepairMessage(result.diagnostics, { view: view(map, [node]) });
  assert.match(message, /Node "sales" \(\/root\/children\/0\):/u);
  assert.match(message, /props\.invalid at \/props\/choropleth\/values\/east/u);
});

test('a host validateProperties hook is contained: throws and malformed results become one bounded problem', () => {
  const host = createCatalog({ id: 'hook', version: '1', components: {
    stack: { tag: 'div', properties: {}, children: true },
    gauge: { tag: 'p', properties: { min: { type: 'number' }, max: { type: 'number' } }, validateProperties: props => (props['min'] as number) > (props['max'] as number) ? [{ path: '/min', message: 'min must not exceed max.', hint: 'Swap min and max.' }] : [] },
    broken: { tag: 'p', properties: { value: { type: 'number' } }, validateProperties: () => { throw new Error('host bug'); } },
    odd: { tag: 'p', properties: { value: { type: 'number' } }, validateProperties: () => [{ path: 'relative', message: '' }] as never },
  } });
  const bad = validateView(view(host, [{ id: 'g', type: 'gauge', props: { min: 5, max: 1 } }]), host);
  assert.deepEqual(bad.diagnostics.map(d => [d.code, d.path, d.hint]), [['props.invalid', '/root/children/0/props/min', 'Swap min and max.']]);
  assert.equal(validateView(view(host, [{ id: 'g', type: 'gauge', props: { min: 1, max: 5 } }]), host).ok, true);
  // A schema failure is reported alone; the cross-field check needs schema-valid properties.
  assert.deepEqual(validateView(view(host, [{ id: 'g', type: 'gauge', props: { min: 'x', max: 1 } }]), host).diagnostics.map(d => d.code), ['schema.type']);
  for (const type of ['broken', 'odd']) {
    const result = validateView(view(host, [{ id: 'n', type, props: { value: 1 } }]), host);
    assert.deepEqual(result.diagnostics.map(d => [d.code, d.path]), [['props.invalid', '/root/children/0/props']]);
  }
});
