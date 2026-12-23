import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from '../../lr-lite-chart.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';

expectDevWarning(collectionTruncationWarningKey('lr-lite-chart', 'labels'));
expectDevWarning('lr-chart-series-cap');

const chart = (followLatest = false): Promise<LyraLiteChart> =>
  fixture<LyraLiteChart>(html`<lr-lite-chart type="line" ?follow-latest=${followLatest} style="inline-size: 300px"></lr-lite-chart>`);

it('keeps the oldest values, matching colors and metadata of a typed series past the value bound', async () => {
  const el = await chart();
  const count = 200_001;
  const data = Float32Array.from({ length: count }, (_, i) => i);
  el.labels = Array.from({ length: count }, (_, i) => String(i));
  el.datasets = [
    { label: 'Typed', data, colors: Array.from({ length: count }, (_, i) => `c${i}`) },
    { label: 'Plain', data: Array.from({ length: count }, (_, i) => i) },
  ] as unknown as LyraLiteChart['datasets'];
  await el.updateComplete;
  const [typed, plain] = el.datasets as unknown as { label: string; data: ArrayLike<number>; colors?: string[] }[];
  expect([typed!.label, plain!.label]).to.deep.equal(['Typed', 'Plain']);
  expect(typed!.data).to.be.instanceOf(Float32Array);
  expect(typed!.data.length).to.be.lessThan(count);
  expect(typed!.data.length).to.equal(plain!.data.length);
  expect(typed!.data[0]).to.equal(plain!.data[0]);
  expect(typed!.colors?.length).to.equal(typed!.data.length);
  expect(typed!.colors?.[0]).to.equal('c0');
});

it('keeps the newest values, matching colors and metadata of a typed series past the value bound with follow-latest', async () => {
  const el = await chart(true);
  const count = 20_001;
  const data = Float32Array.from({ length: count }, (_, i) => i);
  el.labels = Array.from({ length: count }, (_, i) => String(i));
  el.datasets = [
    { label: 'Typed', data, colors: Array.from({ length: count }, (_, i) => `c${i}`) },
    { label: 'Plain', data: Array.from({ length: count }, (_, i) => i) },
  ] as unknown as LyraLiteChart['datasets'];
  await el.updateComplete;
  const [typed, plain] = el.datasets as unknown as { label: string; data: ArrayLike<number>; colors?: string[] }[];
  expect([typed!.label, plain!.label]).to.deep.equal(['Typed', 'Plain']);
  expect(typed!.data).to.be.instanceOf(Float32Array);
  expect(typed!.data.length).to.equal(plain!.data.length);
  expect(typed!.data[0]).to.equal(plain!.data[0]);
  expect(typed!.data[0]).to.be.greaterThan(0);
  expect(typed!.colors?.length).to.equal(typed!.data.length);
  expect(typed!.colors?.[0]).to.equal(`c${typed!.data[0]}`);
});

it('appends to typed series of different lengths without moving their categories', async () => {
  const el = await chart();
  el.labels = ['a', 'b', 'c'];
  el.datasets = [
    { label: 'Long', data: new Float64Array([1, 2, 3]) }, { label: 'Short', data: new Float32Array([5]) },
  ] as unknown as LyraLiteChart['datasets'];
  await el.updateComplete;
  el.appendData('d', [4, null], 3);
  await el.updateComplete;
  expect([...el.labels]).to.deep.equal(['b', 'c', 'd']);
  expect([...(el.datasets[0]!.data as unknown as number[])]).to.deep.equal([2, 3, 4]);
  expect([...(el.datasets[1]!.data as unknown as number[])].every(value => value === null || Number.isNaN(value))).to.equal(true);
});
