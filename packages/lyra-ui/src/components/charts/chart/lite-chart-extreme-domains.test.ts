import { expect } from '@open-wc/testing';
import { domainFraction, logarithmicTicks, niceDomain } from './lite-chart-scale.js';
import { LiteChartStreamBuffer } from './lite-chart-stream-buffer.js';

it('places values in a domain whose span overflows', () => {
  const edge = Number.MAX_VALUE;
  expect(domainFraction(0, -edge, edge)).to.equal(0.5);
  expect(domainFraction(edge, -edge, edge)).to.equal(1);
  expect(domainFraction(-edge, -edge, edge)).to.equal(0);
});

it('keeps both bounds as ticks when the domain is too narrow for a step', () => {
  const tiny = Number.MIN_VALUE;
  const domain = niceDomain(0, tiny, true, 5);
  expect([domain.lo, domain.hi]).to.deep.equal([0, tiny]);
  expect([domain.ticks[0], domain.ticks.at(-1)]).to.deep.equal([0, tiny]);
  const ticks = logarithmicTicks(tiny, tiny * 2, 5)!;
  expect([ticks[0], ticks.at(-1)]).to.deep.equal([tiny, tiny * 2]);
  expect(new Set(ticks).size).to.equal(ticks.length);
});

it('stores an empty label for a streamed label that is not text', () => {
  const buffer = new LiteChartStreamBuffer(4, ['a'], [{ label: 'S', data: [1] }]);
  buffer.push(42 as unknown as string, [2]);
  expect([buffer.labelAt(0), buffer.labelAt(1), buffer.labelAt(2)]).to.deep.equal(['a', '', '']);
  expect(buffer.valueAt(0, 1)).to.equal(2);
});

it('drops only the oldest window when it remembers too many', () => {
  const values = Array.from({ length: 5_000 }, (_, index) => index % 97);
  const buffer = new LiteChartStreamBuffer(5_000, values.map(String), [{ label: 'S', data: values }]);
  for (let end = 1; end <= 4_097; end += 1) buffer.extremaAt(0, 0, end);
  // Reads after this write show which windows were scanned again.
  (buffer.rawColumn(0) as unknown as number[])[0] = 1_000;
  expect(buffer.extremaAt(0, 0, 4_096).max, 'a recent window is remembered').to.equal(96);
  expect(buffer.extremaAt(0, 0, 1).max, 'the oldest window is not').to.equal(1_000);
});

it('keeps window extremes correct after more windows than it remembers', () => {
  const values = Array.from({ length: 5_000 }, (_, index) => index % 97);
  const buffer = new LiteChartStreamBuffer(5_000, values.map(String), [{ label: 'S', data: values }]);
  for (let end = 1; end <= 4_200; end += 1) buffer.extremaAt(0, 0, end);
  const extrema = buffer.extremaAt(0, 100, 150);
  const slice = values.slice(100, 150);
  expect([extrema.min, extrema.max]).to.deep.equal([Math.min(...slice), Math.max(...slice)]);
});
