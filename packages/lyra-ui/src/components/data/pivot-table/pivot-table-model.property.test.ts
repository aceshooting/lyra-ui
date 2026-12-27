import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { aggregateValues, buildPivotGrid, buildPivotModel, type PivotNode } from './pivot-table-model.js';

const cellValue = fc.oneof(
  fc.integer({ min: -1000, max: 1000 }),
  fc.constantFrom(null, undefined, Number.NaN, Number.POSITIVE_INFINITY, 'x', '5', ''),
);
const record = fc.record({
  a: fc.constantFrom('p', 'q', 'r', null),
  b: fc.constantFrom(1, 2, '2', undefined),
  c: fc.constantFrom('u', 'v'),
  d: fc.constantFrom('m', 'n', null),
  v: cellValue,
});
const finite = (values: readonly unknown[]): number[] =>
  values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
const missing = (value: unknown): boolean => value === null || value === undefined || value === '' || Number.isNaN(value);

describe('pivot-table model properties', () => {
  it('reducers agree with a naive oracle over integer data', async () => {
    await fc.assert(fc.property(fc.array(cellValue, { maxLength: 30 }), (values) => {
      const numbers = finite(values);
      const total = numbers.reduce((sum, value) => sum + value, 0);
      expect(aggregateValues('sum', values, values.length)).to.equal(numbers.length ? total : null);
      expect(aggregateValues('min', values, values.length)).to.equal(numbers.length ? Math.min(...numbers) : null);
      expect(aggregateValues('max', values, values.length)).to.equal(numbers.length ? Math.max(...numbers) : null);
      const mean = aggregateValues('avg', values, values.length);
      if (numbers.length === 0) expect(mean).to.equal(null);
      else expect(Math.abs(mean! - total / numbers.length)).to.be.at.most(1e-9 * Math.max(1, Math.abs(total)));
      const present = values.filter((value) => !missing(value));
      // A cell without records is empty; with records, counts are measured (possibly zero).
      expect(aggregateValues('count', values, values.length)).to.equal(values.length ? present.length : null);
      expect(aggregateValues('distinct', values, values.length)).to.equal(values.length ? new Set(present).size : null);
    }), propertyRuns());
  });

  it('every record counts once per level, and every rendered cell matches an independent filter oracle', async () => {
    const aggregations = ['sum', 'count', 'avg', 'min', 'max', 'distinct'] as const;
    await fc.assert(fc.property(fc.array(record, { maxLength: 40 }), fc.array(fc.boolean(), { maxLength: 8 }),
      fc.integer({ min: 1, max: 30 }), fc.integer({ min: 1, max: 40 }), (data, collapse, maxRows, maxColumns) => {
        const m = buildPivotModel({
          data,
          fields: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'v', type: 'number' }],
          rows: ['a', 'b'],
          columns: ['c', 'd'],
          measures: aggregations.map((aggregation) => ({ id: aggregation, field: 'v', aggregation })),
          sort: null,
          locale: 'en',
        });
        const groups = m.rowRoot.children;
        const collapsed = new Set(groups.filter((_, index) => collapse[index]).map((node) => node.key));
        const grid = buildPivotGrid(m, collapsed, { maxRows, maxColumns });
        const visit = (node: PivotNode): void => {
          if (node.children.length > 0) {
            expect(node.children.reduce((sum, child) => sum + child.records, 0)).to.equal(node.records);
            node.children.forEach(visit);
          }
        };
        visit(m.rowRoot);
        visit(m.colRoot);
        expect(m.rowRoot.records).to.equal(data.length);
        // Collapsed groups hide their children; everything else is in display order.
        for (const row of grid.rows) {
          if (row.parent && row.parent.depth > 0) expect(collapsed.has(row.parent.key)).to.equal(false);
        }
        expect(grid.rows.length).to.be.at.most(maxRows);
        for (const row of [m.rowRoot, ...grid.rows]) {
          for (const column of grid.columns) {
            const matching = data.filter((entry) =>
              (row.depth === 0 || m.memberPath(entry, 'row', row.depth) === row.key) &&
              (column.node.depth === 0 || m.memberPath(entry, 'column', column.node.depth) === column.node.key));
            const values = matching.map((entry) => entry.v);
            const numbers = finite(values);
            const present = values.filter((value) => !missing(value));
            const expected: Record<string, number | null> = {
              sum: numbers.length ? numbers.reduce((s, v) => s + v, 0) : null,
              count: matching.length ? present.length : null,
              avg: numbers.length ? numbers.reduce((s, v) => s + v, 0) / numbers.length : null,
              min: numbers.length ? Math.min(...numbers) : null,
              max: numbers.length ? Math.max(...numbers) : null,
              distinct: matching.length ? new Set(present).size : null,
            };
            aggregations.forEach((aggregation, index) => {
              const actual = grid.value(row, column, index);
              if (aggregation === 'avg' && actual !== null && expected['avg'] !== null) {
                expect(Math.abs(actual - expected['avg']!)).to.be.at.most(1e-9 * Math.max(1, Math.abs(expected['avg']!)));
              } else expect(actual, aggregation).to.equal(expected[aggregation]);
            });
          }
        }
      }), propertyRuns());
  });

  it('render caps never exceed their limits and always keep the grand total column', async () => {
    await fc.assert(fc.property(fc.array(record, { maxLength: 40 }), fc.integer({ min: 1, max: 6 }), fc.integer({ min: 1, max: 6 }),
      (data, maxRows, maxColumns) => {
        const m = buildPivotModel({ data, fields: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], rows: ['a', 'b'], columns: ['b', 'c'],
          measures: [{ id: 'n', aggregation: 'count' }], sort: null, locale: 'en' });
        const grid = buildPivotGrid(m, new Set(), { maxRows, maxColumns });
        expect(grid.rows.length).to.be.at.most(maxRows);
        expect(grid.shownValueColumns).to.be.at.most(Math.max(maxColumns, 1));
        expect(grid.columns.at(-1)?.kind).to.equal('total');
      }), propertyRuns());
  });
});
