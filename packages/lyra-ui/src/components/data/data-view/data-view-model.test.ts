import { expect } from '@open-wc/testing';
import {
  dataViewBarSeries,
  dataViewPieSlices,
  dataViewValue,
  normalizeDataViewColumns,
  parseDataViewKinds,
  resolveDataViewModel,
  type LyraDataViewColumn,
  type LyraDataViewRow,
} from './data-view-model.js';

const COLUMNS: LyraDataViewColumn[] = [{ id: 'region' }, { id: 'sales' }, { id: 'visits' }];
const ROWS: LyraDataViewRow[] = [
  { region: 'North', sales: 10, visits: 3 },
  { region: 'South', sales: 30, visits: 1 },
];

describe('data-view model', () => {
  describe('columns', () => {
    it('drops malformed, blank and repeated ids and never reads a throwing entry twice', () => {
      const hostile = { get id(): string { throw new Error('no'); } };
      const columns = normalizeDataViewColumns([null, 3, { id: ' ' }, { id: 'a' }, hostile, { id: 'a', label: 'late' }, { id: 'b' }]);
      expect(columns.map((column) => column.id)).to.deep.equal(['a', 'b']);
    });

    it('treats a non-array as no columns', () => {
      expect(normalizeDataViewColumns(undefined).length).to.equal(0);
      expect(normalizeDataViewColumns('ab').length).to.equal(0);
    });
  });

  describe('cell values', () => {
    it('reads own data only, so an inherited member is never a value', () => {
      expect(dataViewValue({}, 'constructor')).to.equal(undefined);
      expect(dataViewValue({ constructor: 4 }, 'constructor')).to.equal(4);
    });

    it('reads a throwing accessor and a non-object row as missing', () => {
      const row = { get a(): number { throw new Error('no'); } };
      expect(dataViewValue(row, 'a')).to.equal(undefined);
      expect(dataViewValue(null as unknown as LyraDataViewRow, 'a')).to.equal(undefined);
    });
  });

  describe('view tokens', () => {
    it('keeps known views in their fixed order and drops repeats', () => {
      expect(parseDataViewKinds(' pie  table nope pie')).to.deep.equal(['table', 'pie']);
    });
  });

  describe('column detection', () => {
    it('detects the label column, the numeric candidates and the first value column', () => {
      const model = resolveDataViewModel(ROWS, COLUMNS, {});
      expect(model.labelColumn?.id).to.equal('region');
      expect(model.numericColumns.map((column) => column.id)).to.deep.equal(['sales', 'visits']);
      expect(model.valueColumn?.id).to.equal('sales');
    });

    it('does not parse numeric strings, and one text cell makes an untyped column text', () => {
      const model = resolveDataViewModel([{ a: 'x', b: '12' }, { a: 'y', b: 4 }], [{ id: 'a' }, { id: 'b' }], {});
      expect(model.numericColumns.length).to.equal(0);
    });

    it('skips missing cells while detecting, and an all-missing column is not numeric', () => {
      const rows = [{ a: 'x', b: null, c: null }, { a: 'y', b: 4, c: '' }];
      const model = resolveDataViewModel(rows, [{ id: 'a' }, { id: 'b' }, { id: 'c' }], {});
      expect(model.numericColumns.map((column) => column.id)).to.deep.equal(['b']);
      expect(model.labelColumn?.id).to.equal('a');
    });

    it('requires every present value to be finite before inferring an untyped numeric column', () => {
      const rows = [{ a: 'x', b: Number.NaN, c: Infinity }, { a: 'y', b: 4, c: -Infinity }];
      const model = resolveDataViewModel(rows, [{ id: 'a' }, { id: 'b' }, { id: 'c' }], {});
      expect(model.numericColumns.map((column) => column.id)).to.deep.equal([]);
      expect(model.labelColumn?.id).to.equal('a');
    });

    it('honours declared types and an explicit numeric label column', () => {
      const rows = [{ year: 2024, sales: 5 }, { year: 2025, sales: 7 }];
      const columns = [{ id: 'year' }, { id: 'sales' }];
      expect(resolveDataViewModel(rows, columns, {}).labelColumn).to.equal(undefined);
      expect(resolveDataViewModel(rows, columns, {}).numericColumns).to.deep.equal([]);
      expect(resolveDataViewModel(rows, columns, {}).allNumericColumns.map((column) => column.id)).to.deep.equal(['year', 'sales']);
      const named = resolveDataViewModel(rows, columns, { labelColumn: 'year' });
      expect(named.labelColumn?.id).to.equal('year');
      expect(named.numericColumns.map((column) => column.id)).to.deep.equal(['sales']);
      expect(named.allNumericColumns.map((column) => column.id)).to.deep.equal(['year', 'sales']);
      const typed = resolveDataViewModel(rows, [{ id: 'year', type: 'text' }, { id: 'sales' }], {});
      expect(typed.labelColumn?.id).to.equal('year');
    });

    it('falls back to the first candidate for an unknown or non-numeric value column', () => {
      for (const valueColumn of ['missing', 'region', '']) {
        expect(resolveDataViewModel(ROWS, COLUMNS, { valueColumn }).valueColumn?.id).to.equal('sales');
      }
      expect(resolveDataViewModel(ROWS, COLUMNS, { valueColumn: 'visits' }).valueColumn?.id).to.equal('visits');
    });
  });

  describe('applicability', () => {
    const views = (rows: unknown, columns: LyraDataViewColumn[] = COLUMNS, options = {}) =>
      resolveDataViewModel(rows, columns, options).applicableViews;

    it('offers every view for a label column and an additive value column', () => {
      expect(views(ROWS)).to.deep.equal(['table', 'bar', 'pie']);
      expect(views(ROWS.slice(0, 1))).to.deep.equal(['table', 'bar', 'pie']);
    });

    it('offers only the table for empty rows, no columns, no label or no numbers', () => {
      expect(views([])).to.deep.equal(['table']);
      expect(views(undefined)).to.deep.equal(['table']);
      expect(views(ROWS, [])).to.deep.equal(['table']);
      expect(views(ROWS, [{ id: 'sales' }])).to.deep.equal(['table']);
      expect(views(ROWS, [{ id: 'region' }])).to.deep.equal(['table']);
    });

    it('withholds the pie for a negative value, an all-zero column and a non-additive column', () => {
      expect(views([{ region: 'a', sales: -1 }, { region: 'b', sales: 4 }])).to.deep.equal(['table', 'bar']);
      expect(views([{ region: 'a', sales: 0 }])).to.deep.equal(['table', 'bar']);
      expect(views(ROWS, [{ id: 'region' }, { id: 'sales', additive: false }])).to.deep.equal(['table', 'bar']);
    });

    it('treats NaN and infinities of a declared number column as missing values', () => {
      const columns: LyraDataViewColumn[] = [{ id: 'region' }, { id: 'sales', type: 'number' }];
      expect(views([{ region: 'a', sales: NaN }, { region: 'b', sales: Infinity }], columns)).to.deep.equal(['table']);
      expect(views([{ region: 'a', sales: NaN }, { region: 'b', sales: 2 }], columns)).to.deep.equal(['table', 'bar', 'pie']);
    });

    it('charts each view with the selected column when it suits that view, else the first that does', () => {
      const rows = [{ region: 'a', sales: 1, delta: -2 }];
      const columns = [{ id: 'region' }, { id: 'sales' }, { id: 'delta' }];
      const model = resolveDataViewModel(rows, columns, { valueColumn: 'delta' });
      expect(model.applicableViews).to.deep.equal(['table', 'bar', 'pie']);
      expect(model.valueColumn?.id).to.equal('delta');
      expect(model.barColumns.map((column) => column.id)).to.deep.equal(['sales', 'delta']);
      expect(model.pieColumns.map((column) => column.id)).to.deep.equal(['sales']);
      expect(model.barColumn?.id).to.equal('delta');
      expect(model.pieColumn?.id).to.equal('sales');
    });
  });

  describe('bar series', () => {
    it('keeps negatives and source order and skips rows without a finite value', () => {
      const rows = [{ region: 'a', sales: -2 }, { region: 'b', sales: null }, { region: 'c', sales: 5 }, { region: null, sales: 1 }];
      const model = resolveDataViewModel(rows, [{ id: 'region' }, { id: 'sales' }], {});
      expect(dataViewBarSeries(rows, model, (value) => String(value ?? '?'))).to.deep.equal({
        labels: ['a', 'c', '?'], values: [-2, 5, 1],
      });
    });
  });

  describe('pie slices', () => {
    const rows = [5, 1, 9, NaN, 3, 7].map((value, index) => ({ region: `r${index}`, sales: value }));
    const model = () => resolveDataViewModel(rows, [{ id: 'region' }, { id: 'sales', type: 'number' }], {});
    const label = (value: unknown) => String(value);

    it('keeps source order and skips missing values within the cap', () => {
      expect(dataViewPieSlices(rows, model(), 5, 'Others', label)).to.deep.equal({
        labels: ['r0', 'r1', 'r2', 'r4', 'r5'], values: [5, 1, 9, 3, 7], grouped: 0,
      });
    });

    it('keeps the largest slices and groups the tail into one final slice', () => {
      expect(dataViewPieSlices(rows, model(), 3, 'Others', label)).to.deep.equal({
        labels: ['r2', 'r5', 'Others'], values: [9, 7, 9], grouped: 3,
      });
    });

    it('withholds pie when its total cannot be represented faithfully', () => {
      const rows = ['a', 'b', 'c'].map((region) => ({ region, sales: Number.MAX_VALUE }));
      const model = resolveDataViewModel(rows, [{ id: 'region' }, { id: 'sales' }], {});
      expect(model.applicableViews).to.deep.equal(['table', 'bar']);
    });

    it('formats labels only for kept slices and preserves source order on ties', () => {
      const tiedRows = [
        { region: 'r0', sales: 10 },
        { region: 'r1', sales: 20 },
        { region: 'r2', sales: 20 },
        { region: 'r3', sales: 20 },
        { region: 'r4', sales: 5 },
      ];
      const model = resolveDataViewModel(tiedRows, [{ id: 'region' }, { id: 'sales' }], {});
      let calls = 0;
      const result = dataViewPieSlices(tiedRows, model, 3, 'Others', (value) => {
        calls += 1;
        return String(value);
      });
      expect(result).to.deep.equal({
        labels: ['r1', 'r2', 'Others'],
        values: [20, 20, 35],
        grouped: 3,
      });
      expect(calls).to.equal(2);
    });
  });

  it('reads a non-string view list as none and skips null rows while resolving columns', () => {
    expect(parseDataViewKinds(null)).to.deep.equal([]);
    const rows = [null as unknown as LyraDataViewRow, { region: 'North', sales: 10 }];
    expect(resolveDataViewModel(rows, [{ id: 'region' }, { id: 'sales' }], {}).applicableViews).to.include('bar');
  });
});
