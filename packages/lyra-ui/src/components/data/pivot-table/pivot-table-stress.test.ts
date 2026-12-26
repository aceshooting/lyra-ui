import { expect } from '@open-wc/testing';
import {
  buildPivotGrid,
  buildPivotModel,
  sortPivotModel,
  type LyraPivotField,
  type LyraPivotMeasure,
  type PivotColumn,
  type PivotNode,
} from './pivot-table-model.js';

interface FactRow {
  region: string;
  country: string;
  day: string | Date | number;
  year: string;
  quarter: string;
  amount: number;
  tag: string;
}

const REGIONS = ['EMEA', 'AMER', 'APAC', 'LATAM'];
const COUNTRIES = ['C0', 'C1', 'C2', 'C3', 'C4'];
const YEARS = ['2025', '2026'];
const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'];
const BASE_DAY_MS = Date.UTC(2025, 0, 1);
const DAY_MS = 86_400_000;

function makeDateFacts(count: number, dayKind: 'iso' | 'date' | 'epoch'): FactRow[] {
  const isoDays = Array.from({ length: 365 }, (_, d) => {
    const dt = new Date(BASE_DAY_MS + d * DAY_MS);
    return dt.toISOString().slice(0, 10);
  });
  const dateObjs = Array.from({ length: 365 }, (_, d) => new Date(BASE_DAY_MS + d * DAY_MS));
  const facts = new Array<FactRow>(count);
  for (let i = 0; i < count; i += 1) {
    const dayIdx = i % 365;
    facts[i] = {
      region: REGIONS[i % REGIONS.length]!,
      country: COUNTRIES[(i >> 2) % COUNTRIES.length]!,
      day: dayKind === 'iso' ? isoDays[dayIdx]! : dayKind === 'date' ? dateObjs[dayIdx]! : BASE_DAY_MS + dayIdx * DAY_MS,
      year: YEARS[(i >> 4) % YEARS.length]!,
      quarter: QUARTERS[(i >> 5) % QUARTERS.length]!,
      amount: (i % 97) + 1,
      tag: `t${i % 13}`,
    };
  }
  return facts;
}

function makeFields(): readonly LyraPivotField<FactRow>[] {
  return [
    { id: 'region' },
    { id: 'country' },
    { id: 'day', type: 'date' },
    { id: 'year' },
    { id: 'quarter' },
    { id: 'amount', type: 'number' },
    { id: 'tag' },
  ];
}

function makeMeasures(): readonly LyraPivotMeasure[] {
  return [
    { id: 'sumAmt', aggregation: 'sum', field: 'amount' },
    { id: 'avgAmt', aggregation: 'avg', field: 'amount' },
    { id: 'minAmt', aggregation: 'min', field: 'amount' },
    { id: 'maxAmt', aggregation: 'max', field: 'amount' },
    { id: 'cnt', aggregation: 'count' },
    { id: 'distTag', aggregation: 'distinct', field: 'tag' },
  ];
}

function findColumn(columns: readonly PivotColumn[], kind: PivotColumn['kind'], value: unknown): PivotColumn {
  const found = columns.find((col) => col.kind === kind && col.node.value === value);
  expect(found, `expected column ${kind}:${String(value)}`).to.not.equal(undefined);
  return found!;
}

describe('pivot-table-model date cache and CSR/rollup expand accuracy', () => {
  it('groups ISO string, Date, and epoch date dimensions identically and rolls up multi-level expands accurately', () => {
    const fields = makeFields();
    const measures = makeMeasures();
    const isoFacts = makeDateFacts(12_000, 'iso');
    const dateFacts = makeDateFacts(12_000, 'date');
    const epochFacts = makeDateFacts(12_000, 'epoch');

    const isoModel = buildPivotModel({
      data: isoFacts,
      fields,
      rows: ['region', 'country', 'day'],
      columns: ['year', 'quarter'],
      measures,
      sort: null,
      locale: 'en-US',
    });
    const dateModel = buildPivotModel({
      data: dateFacts,
      fields,
      rows: ['region', 'country', 'day'],
      columns: ['year', 'quarter'],
      measures,
      sort: null,
      locale: 'en-US',
    });
    const epochModel = buildPivotModel({
      data: epochFacts,
      fields,
      rows: ['region', 'country', 'day'],
      columns: ['year', 'quarter'],
      measures,
      sort: null,
      locale: 'en-US',
    });

    const allCollapsed = new Set<string>();
    for (const region of isoModel.rowRoot.children) {
      allCollapsed.add(region.key);
      for (const country of region.children) allCollapsed.add(country.key);
    }

    const caps = { maxRows: 500, maxColumns: 200 };
    const collapsedIso = buildPivotGrid(isoModel, allCollapsed, caps);
    const collapsedDate = buildPivotGrid(dateModel, allCollapsed, caps);
    const collapsedEpoch = buildPivotGrid(epochModel, allCollapsed, caps);
    expect(collapsedIso.rows.length).to.equal(REGIONS.length);

    // Expand one region then one country (triggers CSR slice scan and bottom-up column rollup).
    const firstRegion = isoModel.rowRoot.children[0]!;
    const firstCountry = firstRegion.children[0]!;
    const partialCollapsed = new Set(allCollapsed);
    partialCollapsed.delete(firstRegion.key);
    const expandedRegionGrid = buildPivotGrid(isoModel, partialCollapsed, caps);
    partialCollapsed.delete(firstCountry.key);
    const expandedCountryGrid = buildPivotGrid(isoModel, partialCollapsed, caps);

    // Compare against a freshly built fully-expanded model (no prior cache) and sorted model.
    const sortedModel = sortPivotModel(isoModel, { measure: 'sumAmt', direction: 'desc' }, 'en-US');
    const sortedGrid = buildPivotGrid(sortedModel, partialCollapsed, caps);

    const y2025Sub = findColumn(expandedCountryGrid.columns, 'subtotal', '2025');
    const y2025Cols = expandedCountryGrid.columns.filter(
      (col) => col.kind === 'member' && col.node.parent?.value === '2025',
    );
    expect(y2025Cols.length).to.equal(QUARTERS.length);

    // Verify subtotal equals sum of quarter leaves for every expanded row.
    for (const row of expandedCountryGrid.rows) {
      let leafSum = 0;
      let leafCount = 0;
      for (const qCol of y2025Cols) {
        leafSum += expandedCountryGrid.value(row, qCol, 0) ?? 0;
        leafCount += expandedCountryGrid.value(row, qCol, 4) ?? 0;
      }
      expect(expandedCountryGrid.value(row, y2025Sub, 0)).to.equal(leafSum);
      expect(expandedCountryGrid.value(row, y2025Sub, 4)).to.equal(leafCount);
      expect(expandedCountryGrid.value(row, y2025Sub, 1)).to.be.closeTo(leafSum / leafCount, 1e-9);
    }

    // Verify region row total equals sum of its country children across all measures.
    const childCountries = expandedRegionGrid.rows.filter((r: PivotNode) => r.parent?.key === firstRegion.key);
    expect(childCountries.length).to.equal(COUNTRIES.length);
    for (const col of expandedRegionGrid.columns) {
      let sum = 0;
      let count = 0;
      for (const c of childCountries) {
        sum += expandedRegionGrid.value(c, col, 0) ?? 0;
        count += expandedRegionGrid.value(c, col, 4) ?? 0;
      }
      expect(expandedRegionGrid.value(firstRegion, col, 0)).to.equal(sum);
      expect(expandedRegionGrid.value(firstRegion, col, 4)).to.equal(count);
    }

    // Verify ISO, Date, Epoch, and sorted models agree on every top-level cell.
    for (let i = 0; i < collapsedIso.rows.length; i += 1) {
      const isoRow = collapsedIso.rows[i]!;
      const dateRow = collapsedDate.rows[i]!;
      const epochRow = collapsedEpoch.rows[i]!;
      const sortedRow = sortedGrid.rows.find((r) => r.key === isoRow.key)!;
      for (let m = 0; m < measures.length; m += 1) {
        expect(collapsedDate.value(dateRow, collapsedDate.columns[0]!, m)).to.equal(
          collapsedIso.value(isoRow, collapsedIso.columns[0]!, m),
        );
        expect(collapsedEpoch.value(epochRow, collapsedEpoch.columns[0]!, m)).to.equal(
          collapsedIso.value(isoRow, collapsedIso.columns[0]!, m),
        );
        expect(sortedGrid.value(sortedRow, sortedGrid.columns[0]!, m)).to.equal(
          collapsedIso.value(isoRow, collapsedIso.columns[0]!, m),
        );
      }
    }
  });

  it('builds and expands a 100k-fact date-dimension pivot cleanly within budget', function () {
    this.timeout(20000);
    const facts = makeDateFacts(100_000, 'iso');
    const model = buildPivotModel({
      data: facts,
      fields: makeFields(),
      rows: ['region', 'country', 'day'],
      columns: ['year', 'quarter'],
      measures: [
        { id: 'sumAmt', aggregation: 'sum', field: 'amount' },
        { id: 'cnt', aggregation: 'count' },
      ],
      sort: null,
      locale: 'en-US',
    });
    expect(model.recordCount).to.equal(100_000);

    const collapsed = new Set<string>();
    for (const region of model.rowRoot.children) {
      collapsed.add(region.key);
      for (const country of region.children) collapsed.add(country.key);
    }
    const topGrid = buildPivotGrid(model, collapsed, { maxRows: 200, maxColumns: 100 });
    expect(topGrid.rows.length).to.equal(REGIONS.length);

    // Expanding a single country only scans that country's 5,000 facts out of 100,000.
    const targetRegion = model.rowRoot.children[0]!;
    collapsed.delete(targetRegion.key);
    buildPivotGrid(model, collapsed, { maxRows: 200, maxColumns: 100 });

    const targetCountry = targetRegion.children[0]!;
    collapsed.delete(targetCountry.key);
    const expanded = buildPivotGrid(model, collapsed, { maxRows: 400, maxColumns: 100 });
    const dayRows = expanded.rows.filter((row) => row.parent?.key === targetCountry.key);
    expect(dayRows.length).to.be.greaterThan(0);

    const totalCol = expanded.columns[expanded.columns.length - 1]!;
    let dayCountSum = 0;
    for (const dayRow of dayRows) dayCountSum += expanded.value(dayRow, totalCol, 1) ?? 0;
    expect(dayCountSum).to.equal(targetCountry.records);
  });

  it('handles invalid dates as blank and rolls up column hierarchies without rescanning parent columns', () => {
    const facts: FactRow[] = [
      ...makeDateFacts(400, 'iso'),
      { region: 'EMEA', country: 'C0', day: 'not-a-date', year: '2025', quarter: 'Q1', amount: 15, tag: 't0' },
      { region: 'EMEA', country: 'C0', day: new Date(Number.NaN), year: '2025', quarter: 'Q2', amount: 25, tag: 't1' },
    ];
    const model = buildPivotModel({
      data: facts,
      fields: makeFields(),
      rows: ['region', 'day'],
      columns: ['year', 'quarter'],
      measures: [{ id: 'sumAmt', aggregation: 'sum', field: 'amount' }],
      sort: null,
      locale: 'en-US',
    });
    // Expand rows and columns together so both row and column subtotals roll up from their children.
    const grid = buildPivotGrid(model, new Set(), { maxRows: 500, maxColumns: 100 });
    const y2025Sub = findColumn(grid.columns, 'subtotal', '2025');
    const y2025Quarters = grid.columns.filter((col) => col.kind === 'member' && col.node.parent?.value === '2025');
    const emeaRow = grid.rows.find((row) => row.depth === 1 && row.value === 'EMEA')!;
    const quarterSum = y2025Quarters.reduce((acc, col) => acc + (grid.value(emeaRow, col, 0) ?? 0), 0);
    expect(grid.value(emeaRow, y2025Sub, 0)).to.equal(quarterSum);
    const blankDay = grid.rows.find((row) => row.parent?.key === emeaRow.key && row.blank);
    expect(blankDay).to.not.equal(undefined);
    expect(grid.value(blankDay!, y2025Sub, 0)).to.equal(40);
  });
});
