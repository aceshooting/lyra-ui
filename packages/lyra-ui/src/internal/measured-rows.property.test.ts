import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { MeasuredRows } from './measured-rows.js';

/** Mounted rows as the layout reports them: siblings with a position and a height. */
function mountedRows(heights: readonly number[], start: number, end: number): HTMLElement[] {
  const rows = heights.slice(start, end).map((height, index) => ({
    dataset: { id: String(start + index) }, offsetHeight: height, offsetTop: 0, nextElementSibling: null as unknown,
  }));
  rows.forEach((row, index) => {
    const next = rows[index + 1];
    if (next) next.offsetTop = row.offsetTop + row.offsetHeight;
    row.nextElementSibling = next ?? (end < heights.length ? { offsetTop: 0 } : null);
  });
  return rows as unknown as HTMLElement[];
}

it('covers the viewport with rows of any height once the mounted ones are measured', async () => {
  await fc.assert(fc.property(
    fc.array(fc.integer({ min: 4, max: 400 }), { minLength: 1, maxLength: 150 }),
    fc.integer({ min: 0, max: 30_000 }),
    fc.integer({ min: 1, max: 900 }),
    (heights, top, viewport) => {
      const rows = new MeasuredRows<number>(String, 36).sync(heights.map((_, index) => index));
      let { start, endExclusive } = rows.window(top, viewport, 2);
      for (let pass = 0; pass <= heights.length && rows.measure(mountedRows(heights, start, endExclusive), 'id'); pass += 1) {
        ({ start, endExclusive } = rows.window(top, viewport, 2));
      }
      const total = rows.offsetOf(heights.length);
      const from = Math.min(top, Math.max(0, total - viewport));
      const mounted = heights.slice(start, endExclusive).reduce((sum, height) => sum + height, 0);
      expect(rows.offsetOf(start) <= from).to.equal(true);
      expect(rows.offsetOf(start) + mounted >= Math.min(total, from + viewport) - endExclusive + start).to.equal(true);
    },
  ), propertyRuns());
});

it('keeps the heights of rows that stay, and forgets all of them when most changed', () => {
  const rows = new MeasuredRows<number>(String, 36).sync([0, 1, 2, 3, 4, 5]);
  expect(rows.measure(mountedRows([90, 40, 40, 40, 40, 40], 0, 4), 'id')).to.equal(true);
  expect(rows.offsetOf(6), 'one high row does not count for the others').to.equal(90 + 5 * 40);
  expect(rows.measure(mountedRows([90, 40, 40, 40, 40, 40], 0, 4), 'id'), 'nothing new').to.equal(false);
  rows.sync([9, 0, 1, 2]);
  expect([rows.offsetOf(1), rows.offsetOf(2)]).to.deep.equal([40, 130]);
  rows.sync([0, 1, 2, 3, 4, 5]);
  expect(rows.measure(mountedRows([20, 20, 20, 20, 20, 20], 2, 6), 'id')).to.equal(true);
  expect(rows.offsetOf(6)).to.equal(6 * 20);
});

it('measures a row before a spacer with the gap that the other rows have', () => {
  const rows = new MeasuredRows<number>(String, 48).sync([0, 1, 2, 3, 4, 5]);
  const spacer = { offsetTop: 0 };
  const row = (id: number, offsetTop: number, offsetHeight: number, nextElementSibling: unknown): HTMLElement =>
    ({ dataset: { id: String(id) }, offsetTop, offsetHeight, nextElementSibling }) as unknown as HTMLElement;
  const last = row(4, 248, 40, spacer);
  const measure = (pinned: number): boolean => rows.measure([row(0, 0, pinned, spacer), row(3, 200, 40, last), last], 'id');
  expect(measure(40)).to.equal(false);
  expect(measure(400), 'the pinned row grew').to.equal(true);
  expect(rows.offsetOf(6)).to.equal(408 + 5 * 48);
});

it('stops correcting rows whose height changes with every measurement, until the view moves', () => {
  const rows = new MeasuredRows<number>(String, 36).sync([0, 1, 2, 3, 4, 5]);
  const corrections = (heights: readonly [number, number]): number => {
    let count = 0;
    while (count < 100 && rows.measure(mountedRows([heights[count % 2]!, 40, 40, 40], 0, 4), 'id')) count += 1;
    return count;
  };
  rows.window(0, 200, 2);
  expect(corrections([40, 90])).to.be.within(3, 20);
  expect(corrections([90, 40]), 'the same view').to.equal(0);
  rows.window(50, 200, 2);
  expect(corrections([90, 40]), 'another view').to.be.within(3, 20);
});

it('gives each row with a repeated key its own height', () => {
  const heights = [100, 40, 60, 200, 40];
  const ids = [7, 1, 7, 7, 2];
  const rows = new MeasuredRows<number>(String, 40).sync(ids);
  const mounted = (start: number, end: number): HTMLElement[] =>
    mountedRows(heights, start, end).map((row, index) => Object.assign(row, { dataset: { id: String(ids[start + index]) } }));
  rows.window(0, 1000, 0);
  rows.measure(mounted(0, 5), 'id');
  expect(heights.map((_, index) => rows.offsetOf(index + 1) - rows.offsetOf(index))).to.deep.equal(heights);
  // Only the later ones are mounted.
  heights[3] = 220;
  rows.window(250, 100, 0);
  rows.measure(mounted(3, 5), 'id');
  expect(rows.offsetOf(4) - rows.offsetOf(3)).to.equal(220);
  expect(rows.offsetOf(1)).to.equal(100);
});
