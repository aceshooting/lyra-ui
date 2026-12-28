import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dashboardCatalog, createCatalog } from './catalog.js';
import { snapshotJson, validateSchema } from './schema.js';
import { validateView } from './runtime.js';
import { createMockQueryProvider, mockLiveData, mockQueryResult } from './mock-data.js';
import type { JsonValue, LyraGenCatalog, LyraGenNode, LyraGenSchema, LyraGenView } from './types.js';

const base = dashboardCatalog();
const catalog: LyraGenCatalog = createCatalog({
  ...base,
  queries: {
    kpis: {
      params: { type: 'object', properties: { days: { type: 'integer', minimum: 1, maximum: 90 } }, additionalProperties: false },
      result: { type: 'object', properties: { label: { type: 'string', minLength: 3, maxLength: 12 }, count: { type: 'integer', minimum: 5, maximum: 9 }, tone: { type: 'string', enum: ['up', 'down'] }, rows: { type: 'array', minItems: 2, maxItems: 3, items: { type: 'object', properties: { n: { type: 'number', minimum: -2.5, maximum: -1 } }, required: ['n'], additionalProperties: false } } }, required: ['label', 'count'], additionalProperties: false },
    },
    shaped: { params: { type: 'object', properties: {}, additionalProperties: false } },
  },
});
const node = (n: Partial<LyraGenNode> & { id: string; type: string }): LyraGenNode => n as LyraGenNode;
const view = (children: LyraGenNode[]): LyraGenView => ({ version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'dash', revision: 0, root: { id: 'root', type: 'stack', children } });
const at = (data: JsonValue, pointer: string): JsonValue | undefined => pointer.split('/').slice(1).reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], data) as JsonValue | undefined;
const valid = (schema: LyraGenSchema | undefined, value: unknown): boolean => validateSchema(value, schema!).ok;

test('mockQueryResult is deterministic, seeded and satisfies every declared bound', () => {
  const a = mockQueryResult(catalog, 'kpis', {}, { seed: 7 });
  assert.deepEqual(a, mockQueryResult(catalog, 'kpis', {}, { seed: 7 }));
  assert.notDeepEqual(a, mockQueryResult(catalog, 'kpis', {}, { seed: 8 }));
  for (let seed = 0; seed < 50; seed++) {
    const result = mockQueryResult(catalog, 'kpis', { days: 7 }, { seed });
    const check = validateSchema(result, catalog.queries!['kpis']!.result!);
    assert.equal(check.ok, true, JSON.stringify(check));
  }
  assert.equal(mockQueryResult(catalog, 'missing'), undefined);
  assert.deepEqual(mockQueryResult(catalog, 'shaped'), {});
});

test('a query without a result schema takes its shape from the view nodes that display it', () => {
  const v = view([node({ id: 'k', type: 'stat', props: { label: 'Open' }, dataQuery: { name: 'shaped' }, liveReads: { value: '/summary/total' } })]);
  const result = mockQueryResult(catalog, 'shaped', {}, { seed: 3, view: v })!;
  assert.equal(typeof at(result, '/summary/total'), 'string');
});

test('mockLiveData fills liveReads and repeat items for stat, gauge, table and series-chart roles', () => {
  const v = view([
    node({ id: 's', type: 'stat', props: { label: 'Total', value: '0' }, liveReads: { value: '/stats/total', deltaPercent: '/stats/delta', variant: '/stats/tone' } }),
    node({ id: 'g', type: 'gauge', props: { label: 'Load', value: 0 }, liveReads: { value: '/load' } }),
    node({ id: 't', type: 'table', props: { caption: 'Rows', columns: [{ key: 'c0', label: 'A' }], rows: [] }, liveReads: { rows: '/table/rows', columns: '/table/columns' } }),
    node({ id: 'c', type: 'series-chart', props: { label: 'Trend', labels: [], datasets: [{ label: 'A', data: [] }] }, liveReads: { labels: '/chart/labels', datasets: '/chart/datasets' } }),
    node({ id: 'list', type: 'stack', repeat: { items: '/people', key: '/id', max: 3 }, children: [node({ id: 'row', type: 'stat', props: { label: 'x', value: '' }, itemReads: { value: '/name' } })] }),
    node({ id: 'q', type: 'stat', props: { label: 'Q', value: '0' }, dataQuery: { name: 'kpis' }, liveReads: { value: '/ignored' } }),
  ]);
  for (let seed = 0; seed < 25; seed++) {
    const data = mockLiveData(v, catalog, { seed });
    assert.deepEqual(data, mockLiveData(v, catalog, { seed }));
    const stat = catalog.components['stat']!.properties;
    assert.ok(valid(stat['value'], at(data, '/stats/total')));
    assert.ok(valid(stat['deltaPercent'], at(data, '/stats/delta')));
    assert.ok(valid(stat['variant'], at(data, '/stats/tone')));
    assert.ok(valid(catalog.components['gauge']!.properties['value'], at(data, '/load')));
    assert.ok(valid(catalog.components['table']!.properties['rows'], at(data, '/table/rows')));
    assert.ok(valid(catalog.components['table']!.properties['columns'], at(data, '/table/columns')));
    assert.ok(valid(catalog.components['series-chart']!.properties['datasets'], at(data, '/chart/datasets')));
    assert.ok(valid(catalog.components['series-chart']!.properties['labels'], at(data, '/chart/labels')));
    const people = at(data, '/people') as { id: string; name: string }[];
    assert.ok(people.length >= 1 && people.length <= 3);
    assert.equal(new Set(people.map(person => person.id)).size, people.length);
    assert.ok(people.every(person => valid(stat['value'], person.name)));
    assert.equal(at(data, '/ignored'), undefined);
  }
  const checked = validateView(v, catalog);
  assert.equal(checked.ok, true, JSON.stringify(checked.diagnostics));
});

test('the mock query provider answers declared queries and rejects unknown or aborted ones', async () => {
  const provider = createMockQueryProvider(catalog, { seed: 4 });
  const answer = await provider({ name: 'kpis', params: {} });
  assert.deepEqual(answer, mockQueryResult(catalog, 'kpis', {}, { seed: 4 }));
  await assert.rejects(provider({ name: 'nope', params: {} }));
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(provider({ name: 'kpis', params: {}, signal: controller.signal }));
  const slow = createMockQueryProvider(catalog, { latencyMs: 5000 });
  const late = new AbortController();
  const pending = slow({ name: 'kpis', params: {}, signal: late.signal });
  late.abort();
  await assert.rejects(pending);
});

test('mock live data never builds sparse or oversized arrays and ignores a NaN item count', () => {
  const catalog: LyraGenCatalog = { id: 'mock-arrays', version: '1', components: { stat: { tag: 'span', properties: { value: { type: 'number' } } }, stack: { tag: 'div', properties: {}, children: true } } };
  const view: LyraGenView = { version: '1', catalog: { id: 'mock-arrays', version: '1' }, surfaceId: 's', revision: 0, root: { id: 'root', type: 'stack', children: [
    { id: 'a', type: 'stat', liveReads: { value: '/huge/99999999/v' } },
    { id: 'b', type: 'stat', liveReads: { value: '/list/2/v' } },
  ] } as LyraGenNode };
  const data = mockLiveData(view, catalog) as Record<string, JsonValue>;
  assert.equal(snapshotJson(data).ok, true);
  const huge = data['huge'];
  assert.ok(!Array.isArray(huge) || huge.length <= 50);
  const list = data['list'] as JsonValue[];
  assert.equal(list.length, 3);
  assert.deepEqual(list.slice(0, 2), [null, null]);
  const repeat: LyraGenView = { ...view, root: { id: 'root', type: 'stack', repeat: { items: '/rows', key: '/id' }, children: [{ id: 'row', type: 'stat', itemReads: { value: '/v' } }] } as LyraGenNode };
  const rows = (mockLiveData(repeat, catalog, { itemCount: Number.NaN }) as Record<string, JsonValue[]>)['rows']!;
  assert.equal(rows.length, 4);
});

test('mock live data ignores pointers that name a prototype and never changes a prototype', () => {
  const catalog: LyraGenCatalog = { id: 'mock-keys', version: '1', components: { stat: { tag: 'span', properties: { value: { type: 'number' } } }, stack: { tag: 'div', properties: {}, children: true } } };
  const pointers = ['/__proto__/polluted', '/constructor/prototype/polluted', '/safe/__proto__/polluted', '/safe/constructor', '/list/0/__proto__/polluted', '/prototype/polluted'];
  const view: LyraGenView = { version: '1', catalog: { id: 'mock-keys', version: '1' }, surfaceId: 's', revision: 0, root: { id: 'root', type: 'stack', children: [
    { id: 'first', type: 'stat', liveReads: { value: '/safe/value' } },
    ...pointers.map((pointer, index) => ({ id: `p${index}`, type: 'stat', liveReads: { value: pointer } })),
    // Names that Object.prototype also has are ordinary data.
    { id: 'last', type: 'stat', liveReads: { value: '/toString/value' } },
  ] } as LyraGenNode };
  const data = mockLiveData(view, catalog) as Record<string, Record<string, JsonValue>>;
  assert.equal(Object.hasOwn(Object.prototype, 'polluted'), false);
  assert.equal(Object.getPrototypeOf(data), Object.prototype);
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    assert.equal(Object.hasOwn(data, key), false, key);
    assert.equal(Object.hasOwn(data['safe']!, key), false, `safe/${key}`);
  }
  assert.equal(Object.getPrototypeOf(data['safe']), Object.prototype);
  assert.equal(typeof data['safe']!['value'], 'number');
  assert.equal(Object.hasOwn(data, 'toString'), true);
  assert.equal(typeof data['toString']!['value'], 'number');
});

test('a schema property named __proto__ is sampled as own data, not as a prototype', () => {
  const result = JSON.parse('{"type":"object","properties":{"__proto__":{"type":"object","properties":{"polluted":{"type":"boolean"}}},"constructor":{"type":"string"},"label":{"type":"string"}}}') as LyraGenSchema;
  const hostile: LyraGenCatalog = { ...catalog, queries: { raw: { params: { type: 'object', properties: {}, additionalProperties: false }, result } } };
  const sampled = mockQueryResult(hostile, 'raw', {}) as Record<string, JsonValue>;
  assert.equal(Object.getPrototypeOf(sampled), Object.prototype);
  assert.deepEqual(Object.keys(sampled), ['__proto__', 'constructor', 'label']);
  assert.equal((sampled as { polluted?: unknown }).polluted, undefined);
  assert.equal(Object.hasOwn(Object.prototype, 'polluted'), false);
});

test('createMockQueryProvider rejects immediately when given an already-aborted signal', async () => {
  const provider = createMockQueryProvider(catalog, { latencyMs: 5000 });
  const started = performance.now();
  await assert.rejects(
    provider({ name: 'revenue', params: {}, signal: AbortSignal.abort() }),
    (error: unknown) => error instanceof DOMException && error.name === 'AbortError',
  );
  assert.ok(performance.now() - started < 500, 'must not sleep for latencyMs when already aborted');
});

test('samples follow unusual but legal schemas: empty text, reversed bounds, nulls, patterns and open maps', () => {
  const result = (schema: unknown): JsonValue | undefined => mockQueryResult({ id: 'c', version: '1', components: {}, queries: { q: { params: { type: 'object', properties: {} }, result: schema as LyraGenSchema } } }, 'q', {}, { seed: Number.NaN });
  assert.equal(result({ type: 'string', maxLength: 0 }), '');
  assert.equal(result({ type: 'integer', minimum: 0.4, maximum: 0.6 }), 1);
  assert.equal(result({ type: 'null' }), null);
  assert.equal(result({ anyOf: [{ type: 'null' }] }), null);
  assert.equal(result({ type: 'string', pattern: '^A-', default: 'A-1' }), 'A-1');
  assert.match(String(result({ type: 'string', pattern: 'a' })), /^[a-z ]+$/u);
  assert.equal(result({ type: 'date' }), null);
  assert.deepEqual(result({ type: 'object', additionalProperties: { type: 'null' }, propertyNames: { maxLength: 2 }, minProperties: 2, maxProperties: 4 }), { k0: null, k1: null });
  for (const [minLength, maxLength, count] of [[0, 0, 1], [1, 1, 12], [1, 1, 63], [6, 8, 12], [2, 2, 20]] as const) {
    const schema = { type: 'object', properties: {}, additionalProperties: { type: 'null' }, propertyNames: { minLength, maxLength }, minProperties: count, maxProperties: count } as LyraGenSchema;
    const map = result(schema)!;
    assert.ok(valid(schema, map), `names of ${minLength} to ${maxLength}`);
    const keys = Object.keys(map);
    assert.equal(keys.length, count);
    assert.ok(keys.every(key => key.length >= minLength && key.length <= maxLength), keys.join());
  }
  assert.deepEqual(result({ type: 'object', properties: {}, additionalProperties: { type: 'null' }, maxProperties: 4 }), {});
  assert.equal(JSON.stringify(Array.from({ length: 20 }).reduce<unknown>(items => ({ type: 'array', minItems: 1, maxItems: 1, items }), { type: 'number' })).length > 0 && JSON.stringify(result(Array.from({ length: 20 }).reduce<unknown>(items => ({ type: 'array', minItems: 1, maxItems: 1, items }), { type: 'number' }))), '[[[[[[[[[null]]]]]]]]]');
});

test('live data is built at the root, in lists and for unknown roles without losing what is already there', () => {
  const reads = (...pointers: string[]) => mockLiveData(view(pointers.map((pointer, index) => node({ id: `n${index}`, type: 'gone', liveReads: { value: pointer } }))), catalog);
  assert.deepEqual(reads(''), {});
  assert.deepEqual(reads('/list/0/a', '/list/0/b', '/list/-', '/list/1/c', '/list/x'), { list: [{ a: null, b: null }, { c: null }] });
  const items = mockLiveData(view([node({ id: 'r', type: 'stack', repeat: { items: '/rows', key: '' }, children: [node({ id: 't', type: 'stack' })] })]), catalog, { itemCount: 2 });
  assert.deepEqual(items, { rows: [0, 1] });
  assert.deepEqual(mockLiveData(view([]), catalog), {});
});

test('list keys fit the properties that show them and stay distinct', () => {
  const own = createCatalog({ id: 'keys', version: '1', components: {
    stack: { tag: 'div', properties: {}, children: true },
    row: { tag: 'span', properties: { rank: { type: 'integer', minimum: 5, maximum: 6 }, code: { type: 'string', maxLength: 3 }, share: { type: 'integer', minimum: 0, maximum: 500 }, band: { type: 'integer', minimum: 100, maximum: 103 }, step: { anyOf: [{ type: 'integer' }], enum: [100, 101, 102, 103] }, tone: { type: 'string', enum: ['up', 'down'] } } },
  } });
  const keys = (...properties: string[]): unknown[] => {
    const root = { id: 'root', type: 'stack', repeat: { items: '/rows', key: '/id', max: 4 }, children: [{ id: 'row', type: 'row', itemReads: Object.fromEntries(properties.map(property => [property, '/id'])) }] } as LyraGenNode;
    const data = mockLiveData({ version: '1', catalog: { id: 'keys', version: '1' }, surfaceId: 's', revision: 0, root }, own, { itemCount: 4 }) as { rows: { id: JsonValue }[] };
    for (const { id } of data.rows) for (const property of properties) assert.ok(valid(own.components['row']!.properties[property], id), `${property} ${JSON.stringify(id)}`);
    return data.rows.map(row => row.id);
  };
  for (const property of ['rank', 'code', 'tone']) { const found = keys(property); assert.equal(new Set(found).size, found.length); assert.ok(found.length >= 2, property); }
  assert.deepEqual(new Set(keys('rank')), new Set([5, 6]));
  for (const second of ['band', 'step']) assert.deepEqual(keys('share', second), [100, 101, 102, 103], 'the range that both properties accept');
});
