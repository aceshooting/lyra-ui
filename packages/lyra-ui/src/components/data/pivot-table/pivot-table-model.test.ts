import { expect } from '@open-wc/testing';
import {
  aggregateValues,
  buildPivotGrid,
  buildPivotModel,
  pivotMatrix,
  sortPivotModel,
  type LyraPivotField,
  type LyraPivotMeasure,
  type PivotInput,
  type PivotModel,
  type PivotNode,
} from './pivot-table-model.js';

const fields: LyraPivotField[] = [
  { id: 'region', label: 'Region' },
  { id: 'city', label: 'City' },
  { id: 'year', label: 'Year', type: 'number' },
  { id: 'quarter', label: 'Quarter' },
  { id: 'revenue', label: 'Revenue', type: 'number' },
];
const sales = [
  { region: 'North', city: 'Oslo', year: 2024, quarter: 'Q1', revenue: 10 },
  { region: 'North', city: 'Oslo', year: 2025, quarter: 'Q2', revenue: 20 },
  { region: 'North', city: 'Bergen', year: 2024, quarter: 'Q1', revenue: 5 },
  { region: 'South', city: 'Rome', year: 2025, quarter: 'Q1', revenue: 40 },
  { region: 'South', city: 'Rome', year: 2025, quarter: 'Q2', revenue: null },
];
const sum: LyraPivotMeasure = { id: 'rev', field: 'revenue', aggregation: 'sum' };

function model(overrides: Partial<PivotInput> = {}): PivotModel {
  return buildPivotModel({
    data: sales,
    fields,
    rows: ['region', 'city'],
    columns: ['year'],
    measures: [sum],
    sort: null,
    locale: 'en',
    ...overrides,
  });
}
const labels = (nodes: readonly PivotNode[]): string[] => nodes.map((node) => (node.blank ? '(blank)' : String(node.value)));
const caps = { maxRows: 500, maxColumns: 100 };

describe('pivot-table model', () => {
  it('aggregates sum, count, avg, min, max and distinct over finite numbers only', () => {
    const values = [3, null, undefined, Number.NaN, '7', Number.POSITIVE_INFINITY, -1, 3, 10n];
    expect(aggregateValues('sum', values, values.length)).to.equal(5);
    expect(aggregateValues('avg', values, values.length)).to.be.closeTo(5 / 3, 1e-12);
    expect(aggregateValues('min', values, values.length)).to.equal(-1);
    expect(aggregateValues('max', values, values.length)).to.equal(3);
    // Count with a field counts non-missing values: '7', Infinity, 10n, 3, -1, 3.
    expect(aggregateValues('count', values, values.length)).to.equal(6);
    expect(aggregateValues('distinct', values, values.length)).to.equal(5);
    // No qualifying number: an empty cell, never a fabricated zero.
    expect(aggregateValues('sum', [null, 'x'], 2)).to.equal(null);
    expect(aggregateValues('avg', [], 0)).to.equal(null);
    // A non-empty cell with nothing to count is a measured zero.
    expect(aggregateValues('count', [null], 1)).to.equal(0);
    // Sum saturates instead of overflowing; the mean never overflows.
    expect(aggregateValues('sum', [Number.MAX_VALUE, Number.MAX_VALUE], 2)).to.equal(Number.MAX_VALUE);
    expect(aggregateValues('avg', [Number.MAX_VALUE, Number.MAX_VALUE], 2)).to.equal(Number.MAX_VALUE);
    expect(aggregateValues('avg', [Number.MAX_VALUE, -Number.MAX_VALUE], 2)).to.equal(0);
  });

  it('builds ordered member trees with margins computed from the records, not child aggregates', () => {
    const m = model({ measures: [{ id: 'avg', field: 'revenue', aggregation: 'avg' }] });
    expect(labels(m.rowRoot.children)).to.deep.equal(['North', 'South']);
    expect(labels(m.rowRoot.children[0]!.children)).to.deep.equal(['Bergen', 'Oslo']);
    expect(labels(m.colRoot.children)).to.deep.equal(['2024', '2025']);
    const grid = buildPivotGrid(m, new Set(), caps);
    const total = grid.columns.at(-1)!;
    // North average over its three records (35 / 3), not the mean of the city means.
    expect(grid.value(m.rowRoot.children[0]!, total, 0)).to.be.closeTo(35 / 3, 1e-12);
    // Grand total: (10 + 20 + 5 + 40) / 4, the null revenue skipped.
    expect(grid.value(m.rowRoot, total, 0)).to.equal(18.75);
    const y2024 = grid.columns.find((column) => column.kind === 'member' && column.node.value === 2024)!;
    expect(grid.value(m.rowRoot.children[1]!, y2024, 0)).to.equal(null);
  });

  it('validates fields, layout ids and measures, and falls back to an implicit record count', () => {
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const m = buildPivotModel({
      data: [null, 7, revoked.proxy, { kind: 'a' }, { kind: 'a' }, { kind: 'b', toString: 1 }],
      fields: [null, { id: '' }, { id: 'kind' }, { id: 'kind', label: 'Duplicate' }, { id: 'boom', accessor: () => { throw new Error('x'); } }] as unknown as LyraPivotField[],
      rows: ['kind', 'missing', 'kind', 'boom'],
      columns: ['kind', 'boom'],
      measures: [{ id: 'bad', aggregation: 'median' }, { id: 's', aggregation: 'sum' }, { id: 'u', field: 'nope', aggregation: 'count' }] as unknown as LyraPivotMeasure[],
      sort: null,
      locale: 'en',
    });
    expect(m.rowFields.map((field) => field.id)).to.deep.equal(['kind', 'boom']);
    expect(m.columnFields.map((field) => field.id)).to.deep.equal([]);
    expect(m.measures.length).to.equal(1);
    expect(m.implicitCount).to.equal(true);
    // The revoked proxy is a record whose fields all read as missing.
    expect(labels(m.rowRoot.children)).to.deep.equal(['a', 'b', '(blank)']);
    // The throwing accessor yields one blank member per parent.
    expect(m.rowRoot.children[0]!.children.map((node) => node.blank)).to.deep.equal([true]);
    const grid = buildPivotGrid(m, new Set(), caps);
    expect(grid.value(m.rowRoot, grid.columns[0]!, 0)).to.equal(4);
  });

  it('keeps 1 and "1" apart, folds -0 into 0, groups missing values as one blank member ordered last', () => {
    const m = buildPivotModel({
      data: [{ k: 1 }, { k: '1' }, { k: -0 }, { k: 0 }, { k: null }, { k: '' }, { k: Number.NaN }, {}],
      fields: [{ id: 'k' }], rows: ['k'], columns: [], measures: [], sort: null, locale: 'en',
    });
    expect(m.rowRoot.children.map((node) => [node.blank, node.records])).to.deep.equal([
      [false, 2], [false, 1], [false, 1], [true, 4],
    ]);
    expect(new Set(m.rowRoot.children.map((node) => node.key)).size).to.equal(4);
  });

  it('orders date members by time and honours desc and source member order', () => {
    const data = [{ d: '2025-02-01', s: 'b' }, { d: new Date(Date.UTC(2024, 0, 1)), s: 'a' }, { d: 'not a date', s: 'c' }];
    const m = buildPivotModel({
      data,
      fields: [{ id: 'd', type: 'date' }, { id: 's', order: 'desc' }],
      rows: ['d'], columns: ['s'], measures: [], sort: null, locale: 'en',
    });
    expect(m.rowRoot.children.map((node) => node.blank ? null : (node.value as Date).toISOString().slice(0, 10)))
      .to.deep.equal(['2024-01-01', '2025-02-01', null]);
    expect(labels(m.colRoot.children)).to.deep.equal(['c', 'b', 'a']);
    const source = buildPivotModel({
      data, fields: [{ id: 's', order: 'source' }], rows: ['s'], columns: [], measures: [], sort: null, locale: 'en',
    });
    expect(labels(source.rowRoot.children)).to.deep.equal(['b', 'a', 'c']);
  });

  it('reads a value that only a proxy trap answers as missing', () => {
    const record = new Proxy({ region: 'North' } as Record<string, unknown>, {
      get: (target, key, receiver) => key === 'city' ? 'Invented' : Reflect.get(target, key, receiver) as unknown,
    });
    const tree = model({ data: [record] }).rowRoot;
    expect(labels(tree.children)).to.deep.equal(['North']);
    expect(labels(tree.children[0]!.children)).to.deep.equal(['(blank)']);
  });

  it('groups Date objects in a field without a date type by calendar day', () => {
    const at = (day: number, hour: number) => ({ region: new Date(Date.UTC(2024, 4, day, hour)) });
    const { children } = model({ data: [at(2, 3), at(1, 9), at(1, 20), { region: new Date(Number.NaN) }], rows: ['region'], columns: [] }).rowRoot;
    expect(children.map((node) => [node.blank ? null : (node.value as Date).toISOString().slice(0, 10), node.records]))
      .to.deep.equal([['2024-05-01', 2], ['2024-05-02', 1], [null, 1]]);
  });

  it('fills the columns that a higher column limit adds with the values of a fresh table', () => {
    const wide = (): PivotModel => model({ rows: ['region'], columns: ['year', 'quarter'] });
    const cells = (m: PivotModel): unknown[] => {
      const grid = buildPivotGrid(m, new Set(), caps);
      return grid.rows.map((row) => grid.columns.map((column) => grid.value(row, column, 0)));
    };
    const reused = wide();
    for (const maxColumns of [2, 3, 4]) {
      const grid = buildPivotGrid(reused, new Set(), { maxRows: 500, maxColumns });
      for (const row of grid.rows) for (const column of grid.columns) grid.value(row, column, 0);
    }
    expect(cells(reused)).to.deep.equal(cells(wide()));
  });

  it('sorts row members within each parent by a measure total, missing values last both ways', () => {
    const data = [
      { g: 'x', k: 'a', v: 1 }, { g: 'x', k: 'b', v: 5 }, { g: 'x', k: 'c', v: null },
      { g: 'y', k: 'd', v: 9 }, { g: 'y', k: 'e', v: 2 },
    ];
    const input = { data, fields: [{ id: 'g' }, { id: 'k' }, { id: 'v', type: 'number' as const }], rows: ['g', 'k'], columns: [],
      measures: [{ id: 'sv', field: 'v', aggregation: 'sum' as const }], locale: 'en' };
    const desc = buildPivotModel({ ...input, sort: { measure: 'sv', direction: 'desc' } });
    expect(labels(desc.rowRoot.children)).to.deep.equal(['y', 'x']);
    expect(labels(desc.rowRoot.children[1]!.children)).to.deep.equal(['b', 'a', 'c']);
    const asc = buildPivotModel({ ...input, sort: { measure: 'sv', direction: 'asc' } });
    expect(labels(asc.rowRoot.children[0]!.children)).to.deep.equal(['a', 'b', 'c']);
    const unknown = buildPivotModel({ ...input, sort: { measure: 'nope', direction: 'desc' } });
    expect(labels(unknown.rowRoot.children)).to.deep.equal(['x', 'y']);
  });

  it('lays out member, subtotal and grand-total columns and honours collapse with stable keys', () => {
    const m = model({ rows: ['region', 'city'], columns: ['year', 'quarter'] });
    const grid = buildPivotGrid(m, new Set(), caps);
    expect(grid.columns.map((column) => column.kind === 'total' ? 'total' : `${column.kind}:${column.node.depth}`)).to.deep.equal([
      'member:2', 'subtotal:1', 'member:2', 'member:2', 'subtotal:1', 'total',
    ]);
    expect(grid.rows.map((node) => node.depth)).to.deep.equal([1, 2, 2, 1, 2]);
    const north = m.rowRoot.children[0]!;
    const collapsed = buildPivotGrid(m, new Set([north.key]), caps);
    expect(collapsed.rows.map((node) => node.depth)).to.deep.equal([1, 1, 2]);
    // A rebuilt model keeps the same key for the same member path.
    expect(model({ data: [...sales] }).rowRoot.children[0]!.key).to.equal(north.key);
  });

  it('caps rendered rows and value columns while keeping the grand total, and reports the totals', () => {
    const data = Array.from({ length: 30 }, (_, i) => ({ r: `r${String(i).padStart(2, '0')}`, c: `c${i % 12}`, v: i }));
    const m = buildPivotModel({ data, fields: [{ id: 'r' }, { id: 'c' }, { id: 'v', type: 'number' }], rows: ['r'], columns: ['c'],
      measures: [{ id: 's', field: 'v', aggregation: 'sum' }, { id: 'n', aggregation: 'count' }], sort: null, locale: 'en' });
    const grid = buildPivotGrid(m, new Set(), { maxRows: 10, maxColumns: 7 });
    expect(grid.rows.length).to.equal(10);
    expect(grid.totalRows).to.equal(30);
    expect(grid.columns.length).to.equal(3);
    expect(grid.columns.at(-1)!.kind).to.equal('total');
    expect(grid.totalValueColumns).to.equal(26);
    expect(grid.shownValueColumns).to.equal(6);
    expect(grid.value(m.rowRoot, grid.columns.at(-1)!, 0)).to.equal(435);
  });

  it('aggregates at most the record cap and reports the source size', () => {
    const m = buildPivotModel({ data: [{}, {}, {}], fields: [], rows: [], columns: [], measures: [], sort: null, locale: 'en', recordLimit: 2 });
    expect(m.recordLimited).to.equal(true);
    expect(m.sourceCount).to.equal(3);
    expect(buildPivotGrid(m, new Set(), caps).value(m.rowRoot, buildPivotGrid(m, new Set(), caps).columns[0]!, 0)).to.equal(2);
  });

  it('serializes the rendered grid with raw numbers and labelled header rows', () => {
    const m = model({ rows: ['region'], columns: ['year'] });
    const grid = buildPivotGrid(m, new Set(), caps);
    const matrix = pivotMatrix(m, grid, {
      member: (node) => String(node.value),
      measure: () => 'Sum',
      field: (field) => field.label ?? field.id,
      grandTotal: 'Grand total',
      subtotal: (label) => `${label} total`,
    });
    expect(matrix).to.deep.equal([
      ['', '2024', '2025', 'Grand total'],
      ['Region', 'Sum', 'Sum', 'Sum'],
      ['North', 15, 20, 35],
      ['South', null, 40, 40],
      ['Grand total', 15, 60, 75],
    ]);
  });

  it('buckets date members into calendar days in the field time zone, UTC by default', () => {
    const data = [
      { d: '2025-02-01' },
      { d: '2025-02-01T23:30:00Z' },
      { d: '2025-02-01T03:00:00Z' },
      { d: Date.UTC(2025, 1, 2, 1) },
    ];
    const utc = buildPivotModel({ data, fields: [{ id: 'd', type: 'date' }], rows: ['d'], columns: [], measures: [], sort: null, locale: 'en' });
    expect(utc.rowRoot.children.map((node) => [(node.value as Date).toISOString(), node.records])).to.deep.equal([
      ['2025-02-01T00:00:00.000Z', 3], ['2025-02-02T00:00:00.000Z', 1],
    ]);
    const west = buildPivotModel({ data, fields: [{ id: 'd', type: 'date', timeZone: 'America/Los_Angeles' }], rows: ['d'],
      columns: [], measures: [], sort: null, locale: 'en' });
    // A date-only string is a calendar day, never shifted; instants fall on their Los Angeles day.
    expect(west.rowRoot.children.map((node) => [(node.value as Date).toISOString().slice(0, 10), node.records])).to.deep.equal([
      ['2025-01-31', 1], ['2025-02-01', 3],
    ]);
    // An offset-less date-time keeps the day it spells, whatever the viewer or field zone.
    const wall = buildPivotModel({ data: [{ d: '2025-02-01T00:30' }, { d: '2025-02-01 23:30:00' }, { d: '2025-02-30' }, { d: new Date(Number.NaN) }],
      fields: [{ id: 'd', timeZone: 'America/Los_Angeles', type: 'date' }], rows: ['d'], columns: [], measures: [], sort: null, locale: 'en' });
    expect(wall.rowRoot.children.map((node) => [node.blank ? null : (node.value as Date).toISOString().slice(0, 10), node.records]))
      .to.deep.equal([['2025-02-01', 2], [null, 2]]);
    const bad = buildPivotModel({ data, fields: [{ id: 'd', type: 'date', timeZone: 'Not/AZone' }], rows: ['d'], columns: [], measures: [], sort: null, locale: 'en' });
    expect(bad.rowRoot.children.length).to.equal(2);
  });

  it('groups and orders numeric strings of a number field as numbers', () => {
    const m = buildPivotModel({ data: [{ k: '10' }, { k: 9 }, { k: ' 2 ' }, { k: 10 }, { k: 'x' }], fields: [{ id: 'k', type: 'number' }],
      rows: ['k'], columns: [], measures: [], sort: null, locale: 'en' });
    expect(m.rowRoot.children.map((node) => [node.blank ? null : node.value, node.records])).to.deep.equal([[2, 1], [9, 1], [10, 2], ['x', 1]]);
  });

  it('treats an empty string as missing for count and distinct, as it is for grouping', () => {
    expect(aggregateValues('count', ['', 'a', 'a'], 3)).to.equal(2);
    expect(aggregateValues('distinct', ['', 'a', 'a'], 3)).to.equal(1);
  });

  it('saturates a sum independently of record order', () => {
    const max = Number.MAX_VALUE;
    expect(aggregateValues('sum', [max, max, -max, -max], 4)).to.equal(0);
    expect(aggregateValues('sum', [max, -max, max, -max], 4)).to.equal(0);
    expect(aggregateValues('sum', [max, max, 1, -max, -max], 5)).to.equal(1);
    expect(aggregateValues('avg', [max, max, -max, -max], 4)).to.equal(0);
    expect(aggregateValues('sum', [max, max, -max], 3)).to.equal(max);
    expect(aggregateValues('sum', [-max, -max, 1], 3)).to.equal(-max);
    expect(aggregateValues('sum', [0.1, 0.2, 0.3], 3)).to.equal(0.6);
  });

  it('keeps the blank member last under a measure sort in both directions', () => {
    const data = [{ g: 'a', v: 1 }, { g: null, v: 1000 }, { g: 'b', v: 5 }];
    const input = { data, fields: [{ id: 'g' }, { id: 'v', type: 'number' as const }], rows: ['g'], columns: [],
      measures: [{ id: 's', field: 'v', aggregation: 'sum' as const }], locale: 'en' };
    for (const direction of ['asc', 'desc'] as const) {
      const m = buildPivotModel({ ...input, sort: { measure: 's', direction } });
      expect(m.rowRoot.children.at(-1)!.blank).to.equal(true);
    }
  });
});

it('groups inherited record getters and printable member objects without exposing inherited methods', () => {
  class Region {
    constructor(private readonly name: string) {}
    get area(): unknown { return { toString: () => this.name }; }
    description(): string { return this.name; }
  }
  const m = model({ data: [new Region('North'), new Region(''), { area: 'North' },
    { area: { toString: () => { throw new Error('No printable label'); } } }],
    fields: [{ id: 'area' }, { id: 'description' }], rows: ['area', 'description'], columns: [], measures: [] });
  expect(m.rowRoot.children.map(node => [node.value ?? null, node.records])).to.deep.equal([['North', 2], [null, 2]]);
  for (const node of m.rowRoot.children) {
    expect(node.children.map(child => [child.blank, child.records])).to.deep.equal([[true, 2]]);
  }
});

it('counts distinct instants separately from numeric epoch values and groups offset timestamps by UTC day', () => {
  const instant = Date.UTC(2025, 0, 1);
  const a = new Date(instant);
  const b = new Date(instant);
  expect(aggregateValues('distinct', [a, b, instant, new Date(instant + 1), new Date(NaN), null], 6)).to.equal(3);
  const m = model({ fields: [{ id: 'date', type: 'date' }], rows: ['date'], columns: [], measures: [],
    data: [{ date: '2024-12-31T23:15:00-02:00' }, { date: a }, { date: false }, { date: ' ' }] });
  expect(m.rowRoot.children.map(node => [node.blank ? null : (node.value as Date).toISOString(), node.records]))
    .to.deep.equal([['2025-01-01T00:00:00.000Z', 2], [null, 2]]);
});

it('re-sorts an aggregated model via sortPivotModel without re-running field accessors or re-aggregating', () => {
  let reads = 0;
  const countedFields: LyraPivotField[] = [
    { id: 'region', accessor: (row: { region: string }) => { reads += 1; return row.region; } },
    { id: 'city' },
    { id: 'year', type: 'number' },
    { id: 'revenue', type: 'number' },
  ];
  const base = buildPivotModel({
    data: sales,
    fields: countedFields,
    rows: ['region', 'city'],
    columns: ['year'],
    measures: [sum],
    sort: null,
    locale: 'en',
  });
  expect(reads).to.equal(sales.length);
  const baseGrid = buildPivotGrid(base, new Set(), caps);
  const desc = sortPivotModel(base, { measure: 'rev', direction: 'desc' }, 'en');
  expect(reads, 'sortPivotModel never re-reads raw records').to.equal(sales.length);
  expect(labels(desc.rowRoot.children)).to.deep.equal(['South', 'North']);
  expect(desc.rowRoot.children[0]!.parent).to.equal(desc.rowRoot);
  const descGrid = buildPivotGrid(desc, new Set(), caps);
  expect(descGrid.value(desc.rowRoot.children[0]!, descGrid.columns.at(-1)!, 0)).to.equal(40);
  expect(descGrid.value(desc.rowRoot.children[1]!, descGrid.columns.at(-1)!, 0)).to.equal(35);
  // Base model stays untouched when cleared back to null sort.
  const cleared = sortPivotModel(base, null, 'en');
  expect(cleared).to.equal(base);
  expect(labels(baseGrid.rows)).to.deep.equal(['North', 'Bergen', 'Oslo', 'South', 'Rome']);
});

it('matches aggregateValues across leaf-only margin rollups, large sums, distinct dates, and partially cached grid slices', () => {
  const dayA = new Date(Date.UTC(2025, 4, 1));
  const dayB = new Date(Date.UTC(2025, 4, 2));
  const huge = 2 ** 910;
  const records = [
    { r1: 'A', r2: 'x', c1: 'P', c2: '1', num: 10, big: huge, tag: dayA, opt: 'yes' },
    { r1: 'A', r2: 'x', c1: 'P', c2: '1', num: 20, big: huge, tag: new Date(dayA.getTime()), opt: '' },
    { r1: 'A', r2: 'y', c1: 'P', c2: '2', num: -5, big: -huge, tag: dayB, opt: 'no' },
    { r1: 'A', r2: 'y', c1: 'Q', c2: '1', num: Number.NaN, big: 5, tag: 42, opt: null },
    { r1: 'B', r2: 'z', c1: 'Q', c2: '2', num: 100, big: huge, tag: 'label', opt: 'ok' },
    { r1: 'B', r2: 'z', c1: 'P', c2: '1', num: 0, big: -0, tag: dayA, opt: 'ok' },
  ];
  const m = buildPivotModel({
    data: records,
    fields: [
      { id: 'r1' }, { id: 'r2' }, { id: 'c1' }, { id: 'c2' },
      { id: 'num', type: 'number' }, { id: 'big', type: 'number' }, { id: 'tag' }, { id: 'opt' },
    ],
    rows: ['r1', 'r2'],
    columns: ['c1', 'c2'],
    measures: [
      { id: 's', field: 'num', aggregation: 'sum' },
      { id: 'a', field: 'num', aggregation: 'avg' },
      { id: 'mn', field: 'num', aggregation: 'min' },
      { id: 'mx', field: 'num', aggregation: 'max' },
      { id: 'c_all', aggregation: 'count' },
      { id: 'c_opt', field: 'opt', aggregation: 'count' },
      { id: 'd', field: 'tag', aggregation: 'distinct' },
      { id: 'big_s', field: 'big', aggregation: 'sum' },
    ],
    sort: null,
    locale: 'en',
  });
  // First build with a tight column cap (caching only the first column), then widen to exercise
  // partially-cached interior grid slices (`cellSkip`) and dense value cache lookup.
  const partialGrid = buildPivotGrid(m, new Set([m.rowRoot.children[0]!.key]), { maxRows: 500, maxColumns: 16 });
  const fullGrid = buildPivotGrid(m, new Set(), caps);
  const totalCol = fullGrid.columns.at(-1)!;
  const rowA = m.rowRoot.children[0]!;
  expect(fullGrid.value(rowA, totalCol, 0)).to.equal(25); // sum: 10 + 20 - 5
  expect(fullGrid.value(rowA, totalCol, 1)).to.equal(25 / 3); // avg
  expect(fullGrid.value(rowA, totalCol, 2)).to.equal(-5); // min
  expect(fullGrid.value(rowA, totalCol, 3)).to.equal(20); // max
  expect(fullGrid.value(rowA, totalCol, 4)).to.equal(4); // record count
  expect(fullGrid.value(rowA, totalCol, 5)).to.equal(2); // present count of opt
  expect(fullGrid.value(rowA, totalCol, 6)).to.equal(3); // distinct: dayA, dayB, 42
  expect(fullGrid.value(rowA, totalCol, 7)).to.equal(huge + 5); // scaled LARGE sum
  // Grand total across all rows rolls up A + B cleanly.
  expect(fullGrid.value(m.rowRoot, totalCol, 0)).to.equal(125);
  expect(fullGrid.value(m.rowRoot, totalCol, 6)).to.equal(4); // dayA, dayB, 42, 'label'
  // Cached cell from partialGrid matches expanded fullGrid identically.
  const colP1 = fullGrid.columns[0]!;
  expect(partialGrid.value(rowA, colP1, 0)).to.equal(30);
  expect(fullGrid.value(rowA, colP1, 0)).to.equal(30);
  expect(fullGrid.value(rowA, colP1, 6)).to.equal(1);

  // High-cardinality (> 64 members per axis and > 262,144 cell capacity) grows typed accumulator
  // banks and falls back to sparse interior caching cleanly across repeated partial/full slices.
  const wideRecords = Array.from({ length: 520 }, (_, i) => ({
    r: `R${i}`,
    c: `C${i}`,
    v: i + 1,
    d: i % 10,
  }));
  const wideModel = buildPivotModel({
    data: wideRecords,
    fields: [{ id: 'r' }, { id: 'c' }, { id: 'v', type: 'number' }, { id: 'd' }],
    rows: ['r'],
    columns: ['c'],
    measures: [
      { id: 's', field: 'v', aggregation: 'sum' },
      { id: 'mn', field: 'v', aggregation: 'min' },
      { id: 'mx', field: 'v', aggregation: 'max' },
      { id: 'cnt', field: 'd', aggregation: 'count' },
      { id: 'dist', field: 'd', aggregation: 'distinct' },
    ],
    sort: null,
    locale: 'en',
  });
  const slice1 = buildPivotGrid(wideModel, new Set(), { maxRows: 5, maxColumns: 10 });
  const slice2 = buildPivotGrid(wideModel, new Set(), { maxRows: 10, maxColumns: 25 });
  expect(slice1.value(slice1.rows[0]!, slice1.columns[0]!, 0)).to.equal(1);
  expect(slice2.value(slice2.rows[0]!, slice2.columns[0]!, 0)).to.equal(1);
  expect(slice2.value(slice2.rows[0]!, slice2.columns[1]!, 0)).to.equal(null);
  expect(slice2.value(slice2.rows[0]!, slice2.columns.at(-1)!, 4)).to.equal(1);
});

describe('pivot-table model input edges', () => {
  type Node = ReturnType<typeof model>['rowRoot'];
  const walk = (node: Node): Node[] => [node, ...node.children.flatMap(walk)];

  it('reads own, inherited and prototype-named record values without following methods', () => {
    class Row {
      constructor(readonly region: string) {}
      get city(): string { throw new Error('unreadable'); }
      method(): string { return 'inherited'; }
    }
    const built = model({
      data: [new Row('North'), Object.assign(new Row('South'), { method: 'own' })],
      fields: [{ id: 'region' }, { id: 'city' }, { id: 'method' }],
      rows: ['region', 'method', 'city'], columns: [], measures: [],
    });
    expect(labels(walk(built.rowRoot))).to.deep.equal(['undefined', 'North', '(blank)', '(blank)', 'South', 'own', '(blank)']);

    const proto = model({
      data: [JSON.parse('{"__proto__":"own"}') as object, {}], fields: [{ id: '__proto__' }], rows: ['__proto__'], columns: [], measures: [],
    });
    expect(labels(walk(proto.rowRoot)).slice(1)).to.have.members(['own', '(blank)']);
  });

  it('treats a day outside the date range as blank and unreadable data as empty', () => {
    const built = model({
      data: [{ at: new Date(-8.64e15) }], fields: [{ id: 'at', type: 'date', timeZone: 'America/New_York' }],
      rows: ['at'], columns: [], measures: [],
    });
    expect(labels(walk(built.rowRoot)).slice(1)).to.deep.equal(['(blank)']);
    const unreadable = new Proxy([{ region: 'North' }], { getOwnPropertyDescriptor() { throw new Error('unreadable'); } });
    expect(model({ data: unreadable }).recordCount).to.equal(0);
  });

  it('counts distinct dates per group beyond the first allocation and leaves groups without values empty', () => {
    const rows = Array.from({ length: 200 }, (_, index) => ({ group: `g${index % 100}`, sub: `s${index}`, at: new Date(Date.UTC(2024, 0, 1 + index)) }));
    const built = model({
      data: [...rows, { group: 'empty', sub: 's', at: null }],
      fields: [{ id: 'group' }, { id: 'sub' }, { id: 'at', type: 'date' }],
      rows: ['group', 'sub'], columns: [], measures: [{ id: 'days', field: 'at', aggregation: 'distinct' }],
    });
    const cells = pivotMatrix(built, buildPivotGrid(built, new Set(), caps), {
      member: (node) => String(node.value), measure: () => 'days', field: (field) => field.id,
      grandTotal: 'Total', subtotal: (label) => label,
    });
    expect(JSON.stringify(cells)).to.contain('200');
    expect(walk(built.rowRoot).filter((node) => node.depth === 1).length).to.equal(101);
  });

  it('keeps equally collated members in source order and orders missing totals last from any position', () => {
    const composed = model({ data: [{ region: '\u00e9' }, { region: 'e\u0301' }], rows: ['region'], columns: [], measures: [] });
    expect(labels(walk(composed.rowRoot)).slice(1)).to.deep.equal(['\u00e9', 'e\u0301']);
    const mixed = model({
      data: ['a', 'b', 'c', 'd', 'e'].map((region, index) => ({ region, revenue: index % 2 ? null : index })),
      rows: ['region'], columns: [],
    });
    const sorted = sortPivotModel(mixed, { measure: 'rev', direction: 'desc' }, 'en');
    expect(labels(sorted.rowRoot.children)).to.deep.equal(['e', 'c', 'a', 'b', 'd']);
    const cleared = sortPivotModel(sorted, null, 'en');
    expect(cleared.sort).to.equal(null);
  });
});

it('reads own values and class getters, and never a plain value or a second try', () => {
  class Row { get amount(): number { return 7; } }
  const flaky = (): (() => number) => {
    let reads = 0;
    return () => { reads += 1; if (reads === 1) throw new Error('first read'); return 42; };
  };
  const cases: [string, unknown, (() => number) | undefined, number | null][] = [
    ['own value', { amount: 3 }, undefined, 3],
    ['class getter', new Row(), undefined, 7],
    ['plain value on a prototype', Object.create({ amount: 90 }), undefined, null],
    ['accessor that fails once', {}, flaky(), null],
  ];
  for (const [name, record, accessor, expected] of cases) {
    const built = model({ data: [record], fields: [{ id: 'amount', accessor }], rows: [], columns: [],
      measures: [{ id: 's', field: 'amount', aggregation: 'sum' }] });
    const grid = buildPivotGrid(built, new Set(), caps);
    expect(grid.value(built.rowRoot, grid.columns[0]!, 0), name).to.equal(expected);
  }
});

it('leaves out whole trailing measures past the value limit and keeps every other total exact', () => {
  const data = Array.from({ length: 200 }, (_, index) => ({ id: `r${index}`, group: 'g', v: 1 }));
  const measures: LyraPivotMeasure[] = [{ id: 's', field: 'v', aggregation: 'sum' },
    ...Array.from({ length: 9 }, (_, index): LyraPivotMeasure => ({ id: `n${index}`, aggregation: 'count' }))];
  // 200 records alone allow 10, 5 and 1 measures; the 401 members of the last axis allow fewer.
  for (const [valueLimit, rows, kept] of [
    [2 ** 24, ['group'], 10], [2_000, ['group'], 10], [1_000, ['group'], 5], [2_304, ['id', 'group'], 4], [1, ['id', 'group'], 1],
  ] as const) {
    const built = model({ data, fields: [{ id: 'id' }, { id: 'group' }, { id: 'v' }], rows, columns: [], measures, valueLimit });
    expect(built.measures.length, `${valueLimit}`).to.equal(kept);
    expect(built.configuredMeasures.length).to.equal(10);
    const grid = buildPivotGrid(built, new Set(), caps);
    expect([grid.shownValueColumns, grid.totalValueColumns]).to.deep.equal([kept, 10]);
    for (let m = 0; m < kept; m += 1) expect(grid.value(built.rowRoot, grid.columns[0]!, m)).to.equal(200);
  }
});
