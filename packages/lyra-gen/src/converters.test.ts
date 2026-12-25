import assert from 'node:assert/strict';
import test from 'node:test';
import { chartToView, tableToView, viewToChart, viewToTable } from './converters.js';
import type { LyraGenStructuredTable } from './converters.js';

const table: LyraGenStructuredTable = {
  caption: 'Inventory', columns: [
    { key: 'item', label: 'Item', type: 'string' },
    { key: 'count', label: 'Count', type: 'number', nullable: true },
    { key: 'available', label: 'Available', type: 'boolean' },
  ], rows: [{ item: '<script>plain text</script>', count: 2.5, available: false }, { item: '', count: null, available: true }],
};

test('table conversion preserves numeric, boolean, empty string and null values across JSON transport', () => {
  const encoded = tableToView(table, { surfaceId: 'inventory', nodeId: 'inventory-table' });
  assert.ok(encoded.ok);
  assert.equal(encoded.value.view.root.type, 'table');
  assert.deepEqual(encoded.value.view.root.props?.['columns'], [{ key: 'c0', label: 'Item' }, { key: 'c1', label: 'Count' }, { key: 'c2', label: 'Available' }]);
  const decoded = viewToTable(JSON.parse(JSON.stringify(encoded.value)));
  assert.ok(decoded.ok);
  assert.deepEqual(decoded.value, table);
});

test('table conversion refuses coercion, dropped fields, duplicate columns and resource overflow', () => {
  assert.equal(tableToView({ ...table, rows: [{ item: 'A', count: '2', available: true }] }).ok, false);
  assert.equal(tableToView({ ...table, rows: [{ item: 'A', count: 2 }] }).ok, false);
  assert.equal(tableToView({ ...table, rows: [{ item: 'A', count: 2, available: true, extra: 'x' }] }).ok, false);
  assert.equal(tableToView({ ...table, columns: [table.columns[0], table.columns[0]] }).ok, false);
  assert.equal(tableToView({ ...table, rows: Array.from({ length: 201 }, () => table.rows[0]) }).ok, false);
  assert.equal(tableToView({ ...table, rows: [{ item: 'A', count: Infinity, available: true }] }).ok, false);
});

test('reverse table conversion rejects tampered cells and metadata', () => {
  const encoded = tableToView(table);
  assert.ok(encoded.ok);
  const artifact = JSON.parse(JSON.stringify(encoded.value));
  artifact.view.root.props.rows[0].c1 = '2';
  assert.equal(viewToTable(artifact).ok, false);
  artifact.view.root.props.rows[0].c1 = 2;
  artifact.columns[0].label = 'Changed';
  assert.equal(viewToTable(artifact).ok, false);
});

test('chart conversion produces real numeric datasets with aligned null observations', () => {
  const chart = { label: 'Orders', type: 'line', labels: ['Mon', 'Tue', 'Wed'], series: [{ label: 'Orders', values: [0, null, 4.5] }] };
  const encoded = chartToView(chart);
  assert.ok(encoded.ok);
  assert.deepEqual(encoded.value.root.props?.['datasets'], [{ label: 'Orders', data: [0, null, 4.5] }]);
  const decoded = viewToChart(JSON.parse(JSON.stringify(encoded.value)));
  assert.ok(decoded.ok);
  assert.deepEqual(decoded.value, chart);
  assert.equal(chartToView({ ...chart, series: [{ label: 'Bad', values: [1] }] }).ok, false);
  assert.equal(chartToView({ ...chart, type: 'pie' }).ok, false);
  assert.equal(chartToView({ ...chart, series: [{ label: 'Bad', values: [1, '2', 3] }] }).ok, false);
});

test('converter output always respects view identities and accessible names', () => {
  assert.equal(tableToView(table, { surfaceId: 'has spaces' }).ok, false);
  assert.equal(tableToView(table, { nodeId: 'has spaces' }).ok, false);
  assert.equal(tableToView({ ...table, caption: '   ' }).ok, false);
});

test('converters refuse accessors without evaluating them', () => {
  let calls = 0;
  const input = { get caption() { calls++; return 'Oops'; }, columns: [], rows: [] };
  assert.equal(tableToView(input).ok, false);
  assert.equal(calls, 0);
});

test('an artifact or view that is not what the converters wrote is refused by its code', () => {
  const encoded = tableToView(table);
  assert.ok(encoded.ok);
  const { value: artifact } = encoded;
  const withView = (change: object) => ({ ...artifact, view: { ...artifact.view, ...change } });
  const withProps = (change: object) => withView({ root: { ...artifact.view.root, props: { ...artifact.view.root.props, ...change } } });
  const codeOf = (result: { diagnostics: readonly { code: string }[] }) => result.diagnostics[0]?.code;
  for (const input of [null, [], { kind: 'other', view: {} }, { kind: 'lyra-gen-table', view: 'x' }]) assert.equal(codeOf(viewToTable(input)), 'convert.artifact', JSON.stringify(input));
  assert.equal(codeOf(viewToTable(withView({ root: { id: 'x', type: 'text', text: 'A' } }))), 'convert.view');
  assert.equal(codeOf(viewToTable(withProps({ columns: [{ key: 'c0', label: 'Other' }] }))), 'convert.columns');
  assert.equal(codeOf(viewToTable(withProps({ rows: [{ c0: 'A' }] }))), 'convert.rows');
  for (const input of [() => 1, { ...artifact, columns: [] }, { ...artifact, view: { version: '9' } }, withProps({ rows: [{ c0: 1, c1: 2, c2: true }] })]) assert.equal(viewToTable(input).ok, false);
  assert.equal(codeOf(tableToView('text')), 'convert.table');
  for (const input of [() => 1, { ...table, columns: [{ key: 'constructor', label: 'C', type: 'string' }], rows: [] }]) assert.equal(tableToView(input).ok, false);
  assert.equal(tableToView(table, { nodeId: '' }).ok, false);
  assert.equal(tableToView(table, { revision: -1 }).ok, false);
});

test('a chart view without a type reads as a bar chart, and a foreign view is refused', () => {
  const chart = { label: 'Sales', type: 'bar' as const, labels: ['a', 'b'], series: [{ label: 'x', values: [1, null] }] };
  const encoded = chartToView(chart);
  assert.ok(encoded.ok);
  const { type: _, ...props } = encoded.value.root.props!;
  assert.deepEqual(viewToChart({ ...encoded.value, root: { ...encoded.value.root, props } }), { ok: true, value: chart, diagnostics: [] });
  for (const input of [() => 1, { version: '9' }, { ...encoded.value, root: { ...encoded.value.root, props: { ...encoded.value.root.props, datasets: [{ label: 'x', data: [1] }] } } }]) assert.equal(viewToChart(input).ok, false);
  assert.equal(chartToView({ ...chart, labels: 'none' }).ok, false);
});
