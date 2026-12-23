import { expect } from '@open-wc/testing';
import { aggregateValues } from './data-grid-grouping.js';
import { matchesFilter, searchRows } from './data-grid-processing.js';
import type { DataGridAggregation, DataGridColumn } from './data-grid-types.js';

it('computes non-median aggregates without sorting their numeric input', () => {
  const values = Object.freeze([8, -4, 4, 0]);
  const operations: DataGridAggregation<unknown>[] = ['sum', 'mean', 'min', 'max', 'extent'];
  const original = Array.prototype.sort;
  let sorts = 0;
  const results: unknown[] = [];
  try {
    Array.prototype.sort = function (compare) {
      sorts += 1;
      return original.call(this, compare);
    };
    for (const operation of operations) results.push(aggregateValues(operation, [], values));
  } finally {
    Array.prototype.sort = original;
  }
  expect(results).to.deep.equal([8, 2, -4, 8, [-4, 8]]);
  expect(sorts).to.equal(0);
  expect(aggregateValues('median', [], values)).to.equal(2);
  expect(values).to.deep.equal([8, -4, 4, 0]);
});

it('preserves first-minimum and last-maximum signed-zero ties and finite coercion', () => {
  for (const values of [[-0, 0], [0, -0]]) {
    expect(Object.is(aggregateValues('min', [], values), values[0])).to.equal(true);
    expect(Object.is(aggregateValues('max', [], values), values[1])).to.equal(true);
    const extent = aggregateValues('extent', [], values) as number[];
    expect(Object.is(extent[0], values[0])).to.equal(true);
    expect(Object.is(extent[1], values[1])).to.equal(true);
  }
  const values = [null, undefined, NaN, Infinity, -Infinity, '', '6', false, -2];
  expect(aggregateValues('min', [], values)).to.equal(-2);
  expect(aggregateValues('max', [], values)).to.equal(6);
  expect(aggregateValues('extent', [], values)).to.deep.equal([-2, 6]);
  expect(aggregateValues('sum', [], [Number.MAX_VALUE, -Number.MAX_VALUE, Number.MAX_VALUE])).to.equal(Number.MAX_VALUE);
  expect(aggregateValues('mean', [], [Number.MAX_VALUE, Number.MAX_VALUE])).to.equal(Number.MAX_VALUE);
  expect(aggregateValues('median', [], [-Number.MAX_VALUE, Number.MAX_VALUE])).to.equal(0);
  expect(aggregateValues('extent', [], [NaN, Infinity])).to.deep.equal([]);
  expect(aggregateValues('min', [], [NaN, Infinity])).to.equal(undefined);
});

it('normalizes the default search needle once while preserving locale and short circuiting', () => {
  const source = [{ id: 1, first: 'ı', second: 'unused' }, { id: 2, first: 'x', second: 'ı' }];
  const visits: string[] = [];
  const columns: DataGridColumn<(typeof source)[number]>[] = [
    { id: 'first', value: (row) => { visits.push(`${row.id}:first`); return row.first; } },
    { id: 'second', value: (row) => { visits.push(`${row.id}:second`); return row.second; } },
  ];
  const original = String.prototype.toLocaleLowerCase;
  let needleNormalizations = 0;
  let result: typeof source;
  try {
    String.prototype.toLocaleLowerCase = function (locale) {
      if (String(this) === 'I') needleNormalizations += 1;
      return original.call(this, locale);
    };
    result = searchRows(source, columns, ' I ', 'tr', null);
  } finally {
    String.prototype.toLocaleLowerCase = original;
  }
  expect(result.map((row) => row.id)).to.deep.equal([1, 2]);
  expect(visits).to.deep.equal(['1:first', '2:first', '2:second']);
  expect(needleNormalizations).to.equal(1);
});

it('passes original-case trimmed search text to custom callbacks without normalizing it', () => {
  const source = [{ value: 'one' }, { value: 'two' }];
  const calls: unknown[] = [];
  const original = String.prototype.toLocaleLowerCase;
  let normalizations = 0;
  let result: typeof source;
  try {
    String.prototype.toLocaleLowerCase = function (locale) {
      normalizations += 1;
      return original.call(this, locale);
    };
    result = searchRows(source, [{ field: 'value' }], ' MiXeD ', 'en', (value, term, row) => {
      calls.push([value, term, row === source[0]]);
      return row === source[0];
    });
  } finally {
    String.prototype.toLocaleLowerCase = original;
  }
  expect(result.map((row) => row.value)).to.deep.equal(['one']);
  expect(calls).to.deep.equal([['one', 'MiXeD', true], ['two', 'MiXeD', false]]);
  expect(normalizations).to.equal(0);
});

it('avoids collator option processing for numeric, date, text and identical set values', () => {
  const original = Object.getOwnPropertyDescriptor;
  let optionReads = 0;
  const results: boolean[] = [];
  try {
    Object.getOwnPropertyDescriptor = function (target, key) {
      if (key === 'sensitivity' && target?.sensitivity === 'base' && target?.numeric === true) optionReads += 1;
      return original(target, key);
    };
    results.push(matchesFilter({ v: 2 }, { field: 'v', filterType: 'number-range' }, [1, 3], 'en'));
    results.push(matchesFilter({ v: '2026-01-02' }, { field: 'v', filterType: 'date-range' }, ['2026-01-01', '2026-01-03'], 'en'));
    results.push(matchesFilter({ v: 'HELLO' }, { field: 'v' }, 'ell', 'en'));
    results.push(matchesFilter({ v: ['same'] }, { field: 'v', filterType: 'set' }, ['same'], 'en'));
  } finally {
    Object.getOwnPropertyDescriptor = original;
  }
  expect(results).to.deep.equal([true, true, true, true]);
  expect(optionReads).to.equal(0);
});

it('retains locale-aware numeric set equality and live value coercion order', () => {
  const calls: string[] = [];
  const candidate = { toJSON() { calls.push('candidate'); return 'item02'; } };
  const needle = { toJSON() { calls.push('needle'); return 'ITEM2'; } };
  expect(matchesFilter({ v: [candidate] }, { field: 'v', filterType: 'includes-all' }, [needle], 'en')).to.equal(true);
  expect(calls).to.deep.equal(['candidate', 'needle']);
  expect(matchesFilter({ v: 'É' }, { field: 'v', filterType: 'equals' }, 'e', 'en')).to.equal(true);
  expect(matchesFilter({ v: 'HELLO' }, { field: 'v' }, 'hello', 'malformed_locale!')).to.equal(true);
});

it('resolves one collator for a multi-candidate set comparison', () => {
  const original = Object.getOwnPropertyDescriptor;
  let optionReads = 0;
  let result: boolean;
  try {
    Object.getOwnPropertyDescriptor = function (target, key) {
      if (key === 'sensitivity' && target?.sensitivity === 'base' && target?.numeric === true) optionReads += 1;
      return original(target, key);
    };
    result = matchesFilter(
      { v: ['z', 'b', 'c', 'item02'] },
      { field: 'v', filterType: 'includes-all' },
      ['ITEM2', 'B'],
      'en',
    );
  } finally {
    Object.getOwnPropertyDescriptor = original;
  }
  expect(result).to.equal(true);
  expect(optionReads).to.equal(1);
});

it('prepares text needles once for ten thousand rows', async () => {
  const { filterRows } = await import('./data-grid-processing.js');
  const rows = Array.from({ length: 10_000 }, () => ({ value: 'MATCH' }));
  const originalLocaleLower = String.prototype.toLocaleLowerCase;
  const originalLower = String.prototype.toLowerCase;
  let needles = 0;
  try {
    String.prototype.toLocaleLowerCase = function (locale) {
      if (String(this) === 'needle') needles += 1;
      return originalLocaleLower.call(this, locale);
    };
    String.prototype.toLowerCase = function () {
      if (String(this) === 'needle') needles += 1;
      return originalLower.call(this);
    };
    filterRows(rows, [{ field: 'value', id: 'value' }], [{ id: 'value', value: 'needle' }], 'en');
  } finally {
    String.prototype.toLocaleLowerCase = originalLocaleLower;
    String.prototype.toLowerCase = originalLower;
  }
  expect(needles).equal(1);
});

it('sorts 300+ finite numbers via stable Float64 radix sort preserving tie order in asc and desc', async () => {
  const { sortRows } = await import('./data-grid-processing.js');
  const rows = Array.from({ length: 320 }, (_, i) => ({
    id: i,
    intVal: ((i * 37) % 50) - 25,
    floatVal: i % 40 === 0 ? -0 : i % 40 === 1 ? 0 : (((i * 97) % 100) - 50) / 3.5,
  }));
  const cols: DataGridColumn<(typeof rows)[number]>[] = [
    { id: 'intVal', field: 'intVal' },
    { id: 'floatVal', field: 'floatVal' },
  ];

  for (const field of ['intVal', 'floatVal'] as const) {
    for (const desc of [false, true]) {
      const sorted = sortRows(rows, cols, [{ id: field, desc }], 'en');
      expect(sorted.length).to.equal(rows.length);
      for (let i = 1; i < sorted.length; i += 1) {
        const a = sorted[i - 1]!;
        const b = sorted[i]!;
        const av = a[field];
        const bv = b[field];
        if (av === bv) {
          expect(a.id, `${field} desc=${desc} preserves tie order`).to.be.lessThan(b.id);
        } else if (desc) {
          expect(av).to.be.greaterThan(bv);
        } else {
          expect(av).to.be.lessThan(bv);
        }
      }
    }
  }
});

it('sorts 300+ low- and high-cardinality strings accurately across ASCII, numeric, text and non-ASCII locales', async () => {
  const { sortRows } = await import('./data-grid-processing.js');
  const lowCardRows = Array.from({ length: 300 }, (_, i) => ({
    id: i,
    ascii: ['Gamma', 'alpha', 'Alpha', 'beta', 'item 10', 'item 2', 'item 02'][i % 7]!,
    accented: ['éclair', 'Ecole', 'école', 'zèbre', 'arbre'][i % 5]!,
  }));
  const lowCols: DataGridColumn<(typeof lowCardRows)[number]>[] = [
    { id: 'ascii', field: 'ascii', sortFn: 'alphanumeric' },
    { id: 'asciiText', field: 'ascii', sortFn: 'text' },
    { id: 'accented', field: 'accented', sortFn: 'alphanumeric' },
  ];
  const enAlnum = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  const enText = new Intl.Collator('en', { sensitivity: 'base', numeric: false });
  const frAlnum = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

  for (const [colId, field, locale, collator] of [
    ['ascii', 'ascii', 'en', enAlnum],
    ['asciiText', 'ascii', 'en', enText],
    ['accented', 'accented', 'fr', frAlnum],
  ] as const) {
    for (const desc of [false, true]) {
      const sorted = sortRows(lowCardRows, lowCols, [{ id: colId, desc }], locale);
      for (let i = 1; i < sorted.length; i += 1) {
        const prev = sorted[i - 1]!;
        const curr = sorted[i]!;
        const cmp = collator.compare(prev[field], curr[field]);
        if (cmp === 0) {
          expect(prev.id, `${colId} desc=${desc} preserves equivalence-class tie order`).to.be.lessThan(curr.id);
        } else {
          expect(desc ? cmp > 0 : cmp < 0).to.equal(true);
        }
      }
    }
  }

  // High-cardinality (> 25% unique) ASCII alphanumeric, text, and non-ASCII fallback.
  const highCardRows = Array.from({ length: 300 }, (_, i) => ({
    id: i,
    alnum: `Row ${300 - i} item ${i % 13 === 0 ? `0${i}` : i}`,
    mixed: i === 299 ? 'Row é' : `Row ${300 - i}`,
  }));
  const highCols: DataGridColumn<(typeof highCardRows)[number]>[] = [
    { id: 'alnum', field: 'alnum', sortFn: 'alphanumeric' },
    { id: 'text', field: 'alnum', sortFn: 'text' },
    { id: 'mixed', field: 'mixed', sortFn: 'alphanumeric' },
  ];
  for (const [colId, field, collator] of [
    ['alnum', 'alnum', enAlnum],
    ['text', 'alnum', enText],
    ['mixed', 'mixed', enAlnum],
  ] as const) {
    for (const desc of [false, true]) {
      const sorted = sortRows(highCardRows, highCols, [{ id: colId, desc }], 'en');
      for (let i = 1; i < sorted.length; i += 1) {
        const cmp = collator.compare(sorted[i - 1]![field], sorted[i]![field]);
        expect(desc ? cmp >= 0 : cmp <= 0).to.equal(true);
      }
    }
  }
});

it('builds lazy search haystacks with NUL column boundaries, non-ASCII folding, and plain textFor filters', async () => {
  const { createSearchHaystackLookup, filterRows } = await import('./data-grid-processing.js');
  interface SearchRow {
    id: number;
    name: string | null;
    nested: { tag: string };
    score: number;
    extra?: unknown;
  }
  const rows: SearchRow[] = [
    { id: 1, name: 'Café', nested: { tag: 'ab' }, score: 42, extra: true },
    { id: 2, name: null, nested: { tag: 'cd' }, score: 99, extra: { toJSON: () => 'Obj' } },
  ];
  const cols: DataGridColumn<SearchRow>[] = [
    { id: 'name', field: 'name' },
    { id: 'tag', field: 'nested.tag' },
    { id: 'score', field: 'score' },
    { id: 'extra', field: 'extra' },
    { id: 'hidden', field: 'id', searchable: false },
  ];
  const lookup = createSearchHaystackLookup(cols, 'en');
  expect(lookup.get(rows[0]!)).to.equal('cafe\u0000ab\u000042\u0000true');
  expect(lookup.get(rows[0]!)).to.equal('cafe\u0000ab\u000042\u0000true');
  expect(lookup.get(rows[1]!)).to.equal('\u0000cd\u000099\u0000"obj"');

  // Empty searchable columns resolve to empty string cleanly.
  const emptyLookup = createSearchHaystackLookup([{ id: 'none', searchable: false }], 'en');
  expect(emptyLookup.get(rows[0]!)).to.equal('');

  // Plain textFor function without `.forColumn` works in filterRows.
  const filtered = filterRows(
    rows,
    cols,
    [{ id: 'tag', value: 'CD' }],
    'en',
    (_col, row) => row.nested.tag.toLowerCase(),
  );
  expect(filtered.map((r) => r.id)).to.deep.equal([2]);
});

it('chains Uint32Array index indirection through sortRowIndices, filterRowIndices, and searchRowIndices', async () => {
  const { filterRowIndices, searchRowIndices, sortRowIndices, textFilterCorpus } = await import(
    './data-grid-processing.js'
  );
  interface Row {
    id: number;
    score: number;
    dept: string;
    code: string;
    misc: string | number;
  }
  const depts = ['Eng', 'Design', 'Sales', 'Legal'];
  const rows: Row[] = Array.from({ length: 600 }, (_, i) => ({
    id: i,
    score: ((i * 197) % 600) - 300,
    dept: depts[i % depts.length]!,
    code: `Code ${600 - i} item ${i}`,
    misc: i % 5 === 0 ? i : `M${i}`,
  }));
  const cols: DataGridColumn<Row>[] = [
    { id: 'score', field: 'score' },
    { id: 'dept', field: 'dept' },
    { id: 'code', field: 'code' },
    { id: 'misc', field: 'misc' },
  ];

  // Empty / no-op cases return identity/cloned Uint32Array views.
  expect(Array.from(filterRowIndices(rows.slice(0, 3), undefined, cols, [], 'en'))).to.deep.equal([0, 1, 2]);
  expect(Array.from(filterRowIndices(rows.slice(0, 3), undefined, cols, [{ id: 'unknown', value: 'x' }], 'en'))).to.deep.equal([0, 1, 2]);
  expect(Array.from(searchRowIndices(rows.slice(0, 3), undefined, cols, '  ', 'en', null))).to.deep.equal([0, 1, 2]);
  expect(Array.from(sortRowIndices(rows.slice(0, 3), undefined, cols, [], 'en'))).to.deep.equal([0, 1, 2]);
  expect(Array.from(sortRowIndices(rows.slice(0, 3), undefined, cols, [{ id: 'unknown', desc: false }], 'en'))).to.deep.equal([0, 1, 2]);

  // Multi-predicate filterRowIndices + chained sortRowIndices over filtered Uint32Array.
  const corpus = textFilterCorpus<Row>('en');
  const filtered = filterRowIndices(
    rows,
    undefined,
    cols,
    [{ id: 'dept', value: 'e' }, { id: 'misc', value: 'M' }],
    'en',
    corpus,
  );
  expect(filtered.length).to.be.greaterThan(300);

  // Numeric radix sort over pre-filtered Uint32Array indices.
  const numSorted = sortRowIndices(rows, filtered, cols, [{ id: 'score', desc: true }], 'en');
  expect(numSorted.length).to.equal(filtered.length);
  for (let i = 1; i < numSorted.length; i += 1) {
    expect(rows[numSorted[i - 1]!]!.score).to.be.at.least(rows[numSorted[i]!]!.score);
  }

  // Low-cardinality string bucket sort & high-cardinality ASCII sort over pre-filtered Uint32Array.
  const deptSorted = sortRowIndices(rows, filtered, cols, [{ id: 'dept', desc: false }], 'en');
  expect(deptSorted.length).to.equal(filtered.length);
  const codeSorted = sortRowIndices(rows, filtered, cols, [{ id: 'code', desc: false }], 'en');
  expect(codeSorted.length).to.equal(filtered.length);
  // Mixed-type column falls back cleanly from speculative fast paths to decorated sort.
  const mixedSorted = sortRowIndices(rows, filtered, cols, [{ id: 'misc', desc: false }], 'en');
  expect(mixedSorted.length).to.equal(filtered.length);

  // Multi-column sort over pre-filtered Uint32Array.
  const multiSorted = sortRowIndices(
    rows,
    filtered,
    cols,
    [{ id: 'dept', desc: false }, { id: 'score', desc: true }],
    'en',
  );
  expect(multiSorted.length).to.equal(filtered.length);

  // Chained searchRowIndices with custom callback and high-cardinality direct-field corpus overflow (> 4096 unique strings).
  const searched = searchRowIndices(
    rows,
    multiSorted,
    cols,
    'Design',
    'en',
    (v, term) => String(v) === term,
  );
  expect(searched.every((idx) => rows[idx]!.dept === 'Design')).to.equal(true);

  const manyRows = Array.from({ length: 4200 }, (_, i) => ({
    id: i,
    score: i,
    dept: `Unique-${i}`,
    code: '',
    misc: i === 0 ? 123 : `U${i}`,
  }));
  const manyCorpus = textFilterCorpus<Row>('en');
  const readDept = manyCorpus.forColumn(cols[1]!);
  for (let i = 0; i < manyRows.length; i += 1) readDept(manyRows[i]!);
  expect(readDept(manyRows[4150]!)).to.equal('unique-4150');
  const readMisc = manyCorpus.forColumn(cols[3]!);
  expect(readMisc(manyRows[0]!)).to.equal('123');

  // Non-direct column readers (dotted path and value getter returning string & non-string values) in textFilterCorpus.
  interface NestedRow {
    id: number;
    meta: { tag: string };
    flag: boolean;
  }
  const nestedRows: NestedRow[] = [
    { id: 1, meta: { tag: 'Alpha' }, flag: true },
    { id: 2, meta: { tag: 'Alpha' }, flag: false },
    { id: 3, meta: { tag: 'Beta' }, flag: true },
  ];
  const nestedCols: DataGridColumn<NestedRow>[] = [
    { id: 'tag', field: 'meta.tag' },
    { id: 'flag', value: (r) => r.flag },
  ];
  const nestedCorpus = textFilterCorpus<NestedRow>('en');
  const nestedFiltered = filterRowIndices(
    nestedRows,
    undefined,
    nestedCols,
    [{ id: 'tag', value: 'alpha' }, { id: 'flag', value: 'true' }],
    'en',
    nestedCorpus,
  );
  expect(Array.from(nestedFiltered)).to.deep.equal([0]);
  // Re-reading the same row hits the per-row cache on non-direct columns.
  expect(nestedCorpus(nestedCols[0]!, nestedRows[0]!)).to.equal('alpha');
});
