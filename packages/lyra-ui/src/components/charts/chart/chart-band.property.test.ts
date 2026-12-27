import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { canonicalSeriesLower, canonicalSeriesPoints, projectChartSeries } from './chart-input-projection.js';
import { sampledBandBreaks } from './chart-band.js';

it('keeps bounded copies of numeric x and ordered ranges while gaps retain their original positions', async () => {
  const value = fc.double({ noNaN: true, noDefaultInfinity: true });
  const point = fc.record({ x: value, lower: fc.option(value), upper: fc.option(value) });
  await fc.assert(fc.property(fc.array(point, { maxLength: 80 }), bandPoints => {
    const source = projectChartSeries({ type: 'band', label: 'Interval', bandPoints })!;
    const expected = bandPoints.map(({ x, lower, upper }) => lower === null || upper === null ? null : { x, y: Math.max(lower, upper) });
    expect(canonicalSeriesPoints(source)).to.deep.equal(expected);
    const lows = canonicalSeriesLower(source)!;
    expect(lows).to.deep.equal(bandPoints.map(({ lower, upper }) => lower === null || upper === null ? null : Math.min(lower, upper)));
    const indexes = bandPoints.map((_point, i) => i).filter(i => i % 3 === 0);
    expect(sampledBandBreaks(lows, indexes)).to.deep.equal(indexes.map((row, i) =>
      i > 0 && lows.slice(indexes[i - 1]! + 1, row).some(low => low === null)));
  }), propertyRuns());
});

it('treats accessor bounds as gaps without calling author code', () => {
  let reads = 0;
  const source = projectChartSeries({ type: 'band', bandPoints: [
    false, { x: 2, get lower() { reads++; return 3; }, upper: 7 }, { x: 5, lower: -4, upper: 4 },
  ] })!;
  expect(reads).to.equal(0);
  expect(canonicalSeriesPoints(source)).to.deep.equal([null, null, { x: 5, y: 4 }]);
});

it('drops a numeric band snapshot that shrinks during admission', () => {
  let lengthReads = 0;
  const bandPoints = new Proxy([{ x: 1, lower: 2, upper: 5 }], {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length' && ++lengthReads === 2) target.length = 0;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const source = projectChartSeries({ type: 'band', bandPoints })!;
  expect(canonicalSeriesPoints(source)).to.deep.equal([]);
  expect(canonicalSeriesLower(source)).to.deep.equal([]);
});
