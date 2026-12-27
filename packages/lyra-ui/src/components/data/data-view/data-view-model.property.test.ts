import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { DATA_VIEW_KINDS, dataViewPieSlices, parseDataViewKinds, resolveDataViewModel } from './data-view-model.js';

const columns = [{ id: 'label' }, { id: 'value', type: 'number' as const }];
const cell = fc.oneof(
  fc.integer({ min: -50, max: 1_000 }),
  fc.constantFrom<unknown>(null, undefined, '', NaN, Infinity, -Infinity, 'text', -0),
);
const rowsOf = (values: readonly unknown[]) => values.map((value, index) => ({ label: `r${index}`, value }));
const finite = (values: readonly unknown[]) =>
  values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));

describe('data-view model properties', () => {
  it('offers a chart exactly when the finite values allow it', async () => {
    await fc.assert(fc.property(fc.array(cell, { maxLength: 30 }), (values) => {
      const numbers = finite(values);
      const expected = ['table'];
      if (numbers.length > 0) expected.push('bar');
      if (numbers.some((value) => value > 0) && numbers.every((value) => value >= 0)) expected.push('pie');
      expect(resolveDataViewModel(rowsOf(values), columns, {}).applicableViews).to.deep.equal(expected);
    }), propertyRuns());
  });

  it('never exceeds the slice cap, preserves the total and never hides a larger value in the tail', async () => {
    await fc.assert(fc.property(
      fc.array(fc.integer({ min: 0, max: 1_000 }), { minLength: 1, maxLength: 60 }),
      fc.integer({ min: 2, max: 50 }),
      (values, cap) => {
        const rows = rowsOf(values);
        const { labels, values: slices, grouped } =
          dataViewPieSlices(rows, resolveDataViewModel(rows, columns, {}), cap, 'Others', String);
        expect(slices.length).to.equal(Math.min(values.length, cap));
        expect(labels.length).to.equal(slices.length);
        expect(slices.reduce((sum, value) => sum + value, 0)).to.equal(values.reduce((sum, value) => sum + value, 0));
        expect(grouped).to.equal(values.length > cap ? values.length - cap + 1 : 0);
        if (grouped > 0) {
          const kept = slices.slice(0, -1);
          const descending = [...values].sort((a, b) => b - a);
          expect(kept).to.deep.equal(descending.slice(0, cap - 1));
        }
      },
    ), propertyRuns());
  });

  it('never mutates the rows it reads', async () => {
    await fc.assert(fc.property(fc.array(cell, { maxLength: 20 }), (values) => {
      const rows = Object.freeze(rowsOf(values).map((row) => Object.freeze(row)));
      dataViewPieSlices(rows, resolveDataViewModel(rows, columns, {}), 3, 'Others', String);
      expect(rows.map((row) => row.value)).to.deep.equal(values);
    }), propertyRuns());
  });

  it('parses any token list to a unique, ordered subset', async () => {
    await fc.assert(fc.property(fc.array(fc.constantFrom('pie', 'bar', 'table', 'x', '')), (tokens) => {
      expect(parseDataViewKinds(tokens.join(' '))).to.deep.equal(DATA_VIEW_KINDS.filter((kind) => tokens.includes(kind)));
    }), propertyRuns());
  });
});
