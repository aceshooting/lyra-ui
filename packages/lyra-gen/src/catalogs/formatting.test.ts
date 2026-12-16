import assert from 'node:assert/strict';
import test from 'node:test';
import { formatTableValue } from './formatting.js';

test('explicit numeric columns localize without parsing numeric strings or null', () => {
  for (const locale of ['en', 'fr', 'ar']) {
    for (const value of [-123456789.125, 0, 42.5]) assert.equal(formatTableValue(value, { kind: 'number' }, locale), new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(value));
    assert.equal(formatTableValue('1234.5', { kind: 'number' }, locale), '1234.5');
    assert.equal(formatTableValue(null, { kind: 'number' }, locale), '');
    assert.equal(formatTableValue(1234.5, undefined, locale), new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(1234.5));
    assert.equal(formatTableValue(0.1 + 0.2, undefined, locale), new Intl.NumberFormat(locale).format(0.3));
    assert.equal(formatTableValue('1234.5', undefined, locale), '1234.5');
  }
});
test('ISO calendar and offset datetime columns have explicit UTC semantics and refuse normalized invalid dates', () => {
  for (const locale of ['en', 'fr', 'ar']) {
    assert.equal(formatTableValue('2024-02-29', { kind: 'date', timeZone: 'UTC' }, locale), new Intl.DateTimeFormat(locale, { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date('2024-02-29T00:00:00Z')));
    assert.equal(formatTableValue('2026-01-01T00:30:00+02:00', { kind: 'datetime', timeZone: 'UTC' }, locale), new Intl.DateTimeFormat(locale, { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date('2025-12-31T22:30:00Z')));
    assert.equal(formatTableValue('2025-02-29', { kind: 'date', timeZone: 'UTC' }, locale), '2025-02-29');
    for (const value of ['2025-02-29', '2026-13-01', 'Jan 1 2026', '2026-01-01T24:00:00Z', '2026-01-01T12:00:00']) assert.equal(formatTableValue(value, { kind: 'datetime', timeZone: 'UTC' }, locale), value);
  }
});

test('the trusted table adapter removes format metadata and adds locale-aware callbacks without changing rows', async () => {
  const { dataComponents } = await import('./data.js');
  const prepare = dataComponents['table']?.prepareProperties;
  assert.ok(prepare);
  const rows = [{ c0: 1234.5 }];
  const props = { caption: 'Records', columns: [{ key: 'c0', label: 'Amount', format: { kind: 'number' } }], rows };
  const prepared = prepare(props, { locale: 'fr' });
  const columns = prepared['columns'] as readonly Record<string, unknown>[];
  const column = columns[0]!;
  assert.equal(Object.hasOwn(column, 'format'), false);
  const cell = column['cell'];
  assert.ok(typeof cell === 'function');
  assert.equal(cell(rows[0]), new Intl.NumberFormat('fr', { maximumFractionDigits: 3 }).format(1234.5));
  assert.equal(prepared['rows'], rows);
  assert.deepEqual(rows, [{ c0: 1234.5 }]);
});

test('styled number columns format currency, percent, unit and compact values in the view locale', () => {
  for (const locale of ['en', 'fr', 'ar']) {
    const intl = (value: number, options: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale, options).format(value);
    assert.equal(formatTableValue(1234.5, { kind: 'number', style: 'currency', currency: 'EUR' }, locale), intl(1234.5, { style: 'currency', currency: 'EUR' }));
    assert.equal(formatTableValue(1234.5, { kind: 'number', style: 'currency', currency: 'JPY', currencyDisplay: 'code' }, locale), intl(1234.5, { style: 'currency', currency: 'JPY', currencyDisplay: 'code' }));
    assert.equal(formatTableValue(0.2567, { kind: 'number', style: 'percent', maximumFractionDigits: 1 }, locale), intl(0.2567, { style: 'percent', maximumFractionDigits: 1 }));
    assert.equal(formatTableValue(0.5, { kind: 'number', style: 'percent', minimumFractionDigits: 2 }, locale), intl(0.5, { style: 'percent', minimumFractionDigits: 2 }));
    assert.equal(formatTableValue(12, { kind: 'number', style: 'unit', unit: 'kilometer', unitDisplay: 'long' }, locale), intl(12, { style: 'unit', unit: 'kilometer', unitDisplay: 'long' }));
    assert.equal(formatTableValue(1234567, { kind: 'number', style: 'decimal', notation: 'compact' }, locale), intl(1234567, { notation: 'compact' }));
    assert.equal(formatTableValue(2.5, { kind: 'number', minimumFractionDigits: 2, maximumFractionDigits: 1 }, locale), intl(2.5, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    // Styled formats never parse strings either.
    assert.equal(formatTableValue('1234.5', { kind: 'number', style: 'currency', currency: 'EUR' }, locale), '1234.5');
    assert.equal(formatTableValue(null, { kind: 'number', style: 'percent' }, locale), '');
  }
});

test('a per-row currency comes from its sibling cell, then the column currency, then a plain number', () => {
  const perRow = { kind: 'number', style: 'currency', currencyKey: 'c1' } as const;
  const withFallback = { ...perRow, currency: 'EUR' } as const;
  for (const locale of ['en', 'fr', 'ar']) {
    assert.equal(formatTableValue(10, perRow, locale, 'USD'), new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(10));
    assert.equal(formatTableValue(10, withFallback, locale, 'GBP'), new Intl.NumberFormat(locale, { style: 'currency', currency: 'GBP' }).format(10));
    for (const invalid of ['usd', 'EURO', 'E1R', 5, null, undefined, { code: 'USD' }]) {
      assert.equal(formatTableValue(10.25, withFallback, locale, invalid), new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(10.25));
      assert.equal(formatTableValue(10.25, perRow, locale, invalid), new Intl.NumberFormat(locale).format(10.25));
    }
  }
});

test('contradictory number formats are reported and never formatted', async () => {
  const { tableFormatProblem } = await import('./formatting.js');
  const invalid = [
    { kind: 'number', style: 'currency' },
    { kind: 'number', style: 'unit' },
    { kind: 'number', currency: 'EUR' },
    { kind: 'number', style: 'percent', currencyKey: 'c1' },
    { kind: 'number', style: 'decimal', currencyDisplay: 'code' },
    { kind: 'number', style: 'currency', currency: 'EUR', unit: 'meter' },
    { kind: 'number', unitDisplay: 'long' },
  ] as const;
  for (const format of invalid) {
    assert.equal(typeof tableFormatProblem(format), 'string', JSON.stringify(format));
    assert.equal(formatTableValue(1234.5, format, 'en'), '1234.5');
  }
  for (const format of [{ kind: 'number' }, { kind: 'number', style: 'currency', currencyKey: 'c2' }, { kind: 'number', style: 'unit', unit: 'byte' }, { kind: 'date', timeZone: 'UTC' }] as const) assert.equal(tableFormatProblem(format), undefined);
});

test('the table adapter sorts formatted columns by raw values and aligns styled numbers at the end', async () => {
  const { dataComponents } = await import('./data.js');
  const prepare = dataComponents['table']!.prepareProperties!;
  const rows = [{ c0: 1000, c1: 'EUR', c2: 0.5, c3: '2026-02-01' }, { c0: 200, c1: 'USD', c2: 0.25, c3: '2026-01-15' }];
  const prepared = prepare({ caption: 'Money', columns: [
    { key: 'c0', label: 'Amount', sortable: true, format: { kind: 'number', style: 'currency', currencyKey: 'c1' } },
    { key: 'c2', label: 'Share', format: { kind: 'number', style: 'percent' } },
    { key: 'c3', label: 'Date', format: { kind: 'date', timeZone: 'UTC' } },
    { key: 'c0', label: 'Plain', format: { kind: 'number' } },
    { key: 'c1', label: 'Code' },
  ], rows }, { locale: 'fr' });
  const columns = prepared['columns'] as readonly Record<string, unknown>[];
  const [amount, share, date, plain, code] = columns as readonly { cell: (row: unknown) => string; sortValue?: (row: unknown) => unknown; align?: string }[];
  assert.equal(amount!.cell(rows[0]), new Intl.NumberFormat('fr', { style: 'currency', currency: 'EUR' }).format(1000));
  assert.equal(amount!.cell(rows[1]), new Intl.NumberFormat('fr', { style: 'currency', currency: 'USD' }).format(200));
  assert.deepEqual(rows.map(row => amount!.sortValue!(row)), [1000, 200]);
  assert.equal(amount!.align, 'end');
  assert.equal(share!.cell(rows[1]), new Intl.NumberFormat('fr', { style: 'percent' }).format(0.25));
  assert.equal(share!.align, 'end');
  assert.deepEqual(rows.map(row => date!.sortValue!(row)), [Date.UTC(2026, 1, 1), Date.UTC(2026, 0, 15)]);
  assert.equal(plain!.sortValue!(rows[1]), 200);
  assert.equal(plain!.align, undefined);
  assert.equal(code!.sortValue!(rows[0]), 'EUR');
  assert.equal(code!.align, undefined);
  assert.equal(Object.hasOwn(amount!, 'format'), false);
  let calls = 0;
  assert.equal(amount!.cell({ get c0() { calls++; return 1; }, c1: 'EUR' }), '');
  assert.equal(amount!.sortValue!({ c0: Number.NaN }), null);
  assert.equal(amount!.sortValue!({ c0: 'n/a' }), 'n/a');
  assert.equal(calls, 0);
  assert.deepEqual(rows[0], { c0: 1000, c1: 'EUR', c2: 0.5, c3: '2026-02-01' });
  assert.throws(() => prepare({ caption: 'Bad', columns: [{ key: 'c0', label: 'Amount', format: { kind: 'number', style: 'currency' } }], rows }, { locale: 'en' }), TypeError);
});

test('the table schema admits only the closed number-format vocabulary', async () => {
  const { initialCatalog } = await import('../catalog.js');
  const { validateView } = await import('../runtime.js');
  const table = (format: unknown) => ({ version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 's', revision: 0,
    root: { id: 't', type: 'table', props: { caption: 'Money', columns: [{ key: 'c0', label: 'Amount', format }], rows: [{ c0: 1, c1: 'EUR' }] } } });
  for (const format of [
    { kind: 'number', style: 'currency', currency: 'EUR', currencyDisplay: 'name', notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: 2 },
    { kind: 'number', style: 'currency', currencyKey: 'c1' },
    { kind: 'number', style: 'percent' },
    { kind: 'number', style: 'unit', unit: 'gigabyte', unitDisplay: 'narrow' },
    { kind: 'number', locale: 'en' },
    { kind: 'number', style: 'currency', currency: 'CHF', locale: 'de-CH' },
  ]) assert.equal(validateView(table(format), initialCatalog).ok, true, JSON.stringify(format));
  for (const format of [
    { kind: 'number', style: 'scientific' },
    { kind: 'number', style: 'currency', currency: 'EURO' },
    { kind: 'number', style: 'currency', currencyKey: 'amount' },
    { kind: 'number', style: 'currency', currencyKey: 'c16' },
    { kind: 'number', style: 'unit', unit: 'parsec' },
    { kind: 'number', notation: 'engineering' },
    { kind: 'number', maximumFractionDigits: 21 },
    { kind: 'number', locale: 5 },
    { kind: 'number', locale: '' },
    { kind: 'number', locale: 'x'.repeat(36) },
    { kind: 'date', timeZone: 'UTC', locale: 'en' },
    { kind: 'number', currencyDisplay: 'symbol', signDisplay: 'always' },
  ]) assert.equal(validateView(table(format), initialCatalog).ok, false, JSON.stringify(format));
});

test('a number column locale overrides the view locale for display only', async () => {
  const swiss = (value: number, options: Intl.NumberFormatOptions = { maximumFractionDigits: 3 }) => new Intl.NumberFormat('de-CH', options).format(value);
  for (const locale of ['en', 'fr', 'ar']) {
    assert.equal(formatTableValue(1234567.5, { kind: 'number', locale: 'de-CH' }, locale), swiss(1234567.5));
    assert.equal(formatTableValue(1234.5, { kind: 'number', style: 'currency', currency: 'CHF', locale: 'de-CH' }, locale), swiss(1234.5, { style: 'currency', currency: 'CHF' }));
    // Locale tags are case-insensitive and canonicalized before use.
    assert.equal(formatTableValue(1234.5, { kind: 'number', locale: 'DE-ch' }, locale), swiss(1234.5));
  }
  const { tableFormatProblem } = await import('./formatting.js');
  for (const invalid of ['de_CH', 'not a locale', 'en-', '12', 'x']) {
    const format = { kind: 'number', locale: invalid } as const;
    assert.equal(typeof tableFormatProblem(format), 'string', invalid);
    assert.equal(formatTableValue(1234.5, format, 'en'), '1234.5');
  }
  for (const valid of ['en', 'de-CH', 'ar-EG-u-nu-latn', 'zh-Hant-TW']) assert.equal(tableFormatProblem({ kind: 'number', locale: valid }), undefined, valid);

  const { dataComponents } = await import('./data.js');
  const prepare = dataComponents['table']!.prepareProperties!;
  const rows = [{ c0: 1000.5 }, { c0: 200 }];
  const prepared = prepare({ caption: 'Money', columns: [
    { key: 'c0', label: 'Swiss', sortable: true, format: { kind: 'number', locale: 'de-CH' } },
    { key: 'c0', label: 'View', format: { kind: 'number' } },
  ], rows }, { locale: 'fr' });
  const [swissColumn, viewColumn] = prepared['columns'] as readonly { cell: (row: unknown) => string; sortValue: (row: unknown) => unknown }[];
  assert.equal(swissColumn!.cell(rows[0]), swiss(1000.5));
  assert.equal(viewColumn!.cell(rows[0]), new Intl.NumberFormat('fr', { maximumFractionDigits: 3 }).format(1000.5));
  assert.deepEqual(rows.map(row => swissColumn!.sortValue(row)), [1000.5, 200]);
  assert.equal(Object.hasOwn(swissColumn!, 'format'), false);
  assert.throws(() => prepare({ caption: 'Bad', columns: [{ key: 'c0', label: 'Bad', format: { kind: 'number', locale: 'de_CH' } }], rows }, { locale: 'en' }), TypeError);
});

test('unformatted table columns localize finite numbers and sort them by value', async () => {
  const { dataComponents } = await import('./data.js');
  const prepare = dataComponents['table']!.prepareProperties!;
  const props = { caption: 'Mixed', columns: [{ key: 'c0', label: 'Value' }], rows: [] };
  for (const locale of ['de', 'ar']) {
    const column = (prepare(props, { locale })['columns'] as readonly Record<string, unknown>[])[0]!;
    const cell = column['cell'] as (row: unknown) => string;
    const sortValue = column['sortValue'] as (row: unknown) => unknown;
    assert.equal(cell({ c0: 1234567.891 }), new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(1234567.891));
    assert.equal(cell({ c0: 0.1 + 0.2 }), new Intl.NumberFormat(locale).format(0.3));
    assert.equal(cell({ c0: 'n/a' }), 'n/a');
    assert.equal(sortValue({ c0: 10 }), 10);
    assert.equal(sortValue({ c0: 'n/a' }), 'n/a');
  }
  const plain = (prepare(props)['columns'] as readonly Record<string, unknown>[])[0]!;
  assert.equal((plain['cell'] as (row: unknown) => string)({ c0: 1234.5 }), '1234.5');
});

test('table columns take a bounded wrap, and formatted or all-numeric columns default to nowrap', async () => {
  const { dataComponents } = await import('./data.js');
  const { initialCatalog } = await import('../catalog.js');
  const { validateView } = await import('../runtime.js');
  const prepare = dataComponents['table']!.prepareProperties!;
  const view = (columns: unknown[]) => ({ version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'wrap', revision: 0, root: { id: 't', type: 'table', props: { caption: 'Countries', columns, rows: [{ c0: 'Luxembourg', c1: 1234, c2: 'x', c3: 5 }, { c0: 'Chad', c1: null, c2: 3, c3: 7 }] } } });
  const columns = [
    { key: 'c0', label: 'Country' },
    { key: 'c1', label: 'Population' },
    { key: 'c2', label: 'Mixed' },
    { key: 'c3', label: 'Share', format: { kind: 'number', style: 'percent' } },
    { key: 'c1', label: 'Pinned wrap', wrap: 'wrap' },
    { key: 'c3', label: 'Pinned wrap formatted', wrap: 'wrap', format: { kind: 'number' } },
    { key: 'c0', label: 'Pinned nowrap', wrap: 'nowrap' },
  ];
  assert.equal(validateView(view(columns), initialCatalog).ok, true);
  const prepared = prepare(view(columns).root.props as never, { locale: 'en' })['columns'] as readonly Record<string, unknown>[];
  // Text and mixed columns keep the table's wrapping; numbers and formats never break mid-value; an explicit wrap wins.
  assert.deepEqual(prepared.map(column => column['wrap']), [undefined, 'nowrap', undefined, 'nowrap', 'wrap', 'wrap', 'nowrap']);
  for (const wrap of ['wrap', 'nowrap']) assert.equal(validateView(view([{ key: 'c0', label: 'x', wrap }]), initialCatalog).ok, true);
  for (const wrap of ['ellipsis', '', true, 1]) assert.equal(validateView(view([{ key: 'c0', label: 'x', wrap }]), initialCatalog).ok, false, String(wrap));
});

test('table columns take align and priority, and the table takes an initial sort and bounded empty and error text', async () => {
  const { dataComponents } = await import('./data.js');
  const { initialCatalog } = await import('../catalog.js');
  const { validateView } = await import('../runtime.js');
  const prepare = dataComponents['table']!.prepareProperties!;
  const table = (props: Record<string, unknown>) => ({ version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'extras', revision: 0, root: { id: 't', type: 'table', props: { caption: 'Hosts', columns: [{ key: 'c0', label: 'Host' }], rows: [], ...props } } });
  const valid = [
    { sortKey: 'c0', sortDir: 'desc', emptyHeading: 'No hosts', emptyDescription: 'Add one to see it here.', errorHeading: 'Could not load', errorDescription: 'Try again later.' },
    { columns: [{ key: 'c0', label: 'Host', align: 'end', priority: 'low' }, { key: 'c1', label: 'CPU', align: 'start', priority: 'medium' }] },
    {},
  ];
  for (const props of valid) assert.equal(validateView(table(props), initialCatalog).ok, true, JSON.stringify(props));
  for (const props of [
    { sortKey: 'c16' }, { sortKey: 'name' }, { sortDir: 'up' }, { emptyHeading: '' }, { emptyHeading: 'x'.repeat(257) }, { emptyDescription: 'x'.repeat(513) },
    { errorHeading: '' }, { errorDescription: 'x'.repeat(513) },
    { columns: [{ key: 'c0', label: 'Host', align: 'center' }] }, { columns: [{ key: 'c0', label: 'Host', align: 'left' }] }, { columns: [{ key: 'c0', label: 'Host', priority: 'high' }] },
  ]) assert.equal(validateView(table(props), initialCatalog).ok, false, JSON.stringify(props));
  // An explicit align wins over the end alignment of a styled number column.
  const columns = [{ key: 'c0', label: 'Share', align: 'start', format: { kind: 'number', style: 'percent' } }, { key: 'c0', label: 'Share', format: { kind: 'number', style: 'percent' } }];
  const prepared = prepare({ caption: 'x', columns, rows: [] } as never, { locale: 'en' })['columns'] as readonly Record<string, unknown>[];
  assert.deepEqual(prepared.map(column => column['align']), ['start', 'end']);
  // The sort and text members are plain table properties, and only the sort is an initial value.
  assert.deepEqual(dataComponents['table']!.initialProperties, ['sortKey', 'sortDir']);
});

test('a column locale that names no language formats in English, not in the machine locale', () => {
  const english = new Intl.NumberFormat('en', { maximumFractionDigits: 3 }).format(1234.5);
  const seen: unknown[] = [];
  const NativeNumberFormat = Intl.NumberFormat;
  Intl.NumberFormat = class extends NativeNumberFormat {
    constructor(locale?: string | string[], options?: Intl.NumberFormatOptions) { super(locale, options); seen.push(locale); }
  } as typeof Intl.NumberFormat;
  try {
    for (const locale of ['und', 'UND', 'und-Latn', 'und-u-nu-latn']) {
      assert.equal(formatTableValue(1234.5, { kind: 'number', locale }, 'fr'), english, locale);
      assert.equal(seen.at(-1), 'en', locale);
    }
    formatTableValue(1234.5, { kind: 'number', locale: 'de-ch' }, 'fr');
    assert.equal(seen.at(-1), 'de-CH');
    formatTableValue(1234.5, { kind: 'number' }, 'fr');
    assert.equal(seen.at(-1), 'fr');
  } finally {
    Intl.NumberFormat = NativeNumberFormat;
  }
});
