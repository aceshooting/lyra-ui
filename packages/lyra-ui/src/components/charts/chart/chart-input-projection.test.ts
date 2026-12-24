import { expect, fixture, html } from '@open-wc/testing';
import { admitChartArray, canonicalSeriesData, canonicalSeriesPoints, canonicalSeriesLower, appendChartSeries, projectChartSeries, copyChartArrayEntries, projectChartDataConfiguration, projectChartPlugins, projectHistogramCounts } from './chart-input-projection.js';
import type { LyraChartSeries } from './chart.class.js';
import { boundChartSeriesValues } from './chart-series-bounds.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { deepMerge } from './chart-config-merge.js';
import { ChartTokenCache } from './chart-token-cache.js';

it('preserves the exposed histogram counts while retaining a detached numeric snapshot', () => {
  const values = [1, 2];
  const series = projectHistogramCounts('North', values, 'red')!;
  expect(Object.isFrozen(series)).to.equal(true);
  expect(series.data).to.equal(values);
  expect(series.color).to.equal('red');
  values[0] = 9;
  expect(canonicalSeriesData(series)).to.deep.equal([1, 2]);
  expect(Object.keys(projectHistogramCounts('South', [])!)).to.deep.equal(['label', 'data']);
});

it('rejects stale array admissions and uninspectable records before projection', () => {
  const values = [1, 2];
  const admission = admitChartArray(values)!;
  values.pop();
  expect(copyChartArrayEntries(admission)).to.deep.equal([]);
  const invalid = null as unknown as LyraChartSeries;
  expect(canonicalSeriesData(invalid)).to.deep.equal([]);
  expect(canonicalSeriesPoints(invalid) === undefined).to.equal(true);
  expect(projectChartPlugins([{ id: '  ' }, { id: 4 }])).to.deep.equal([]);
  const opaque = new Proxy({}, { ownKeys() { throw new TypeError('No keys'); } });
  expect(projectChartDataConfiguration(opaque) === undefined).to.equal(true);
  const record = Object.create(null) as Record<string, unknown>;
  Object.defineProperty(record, 'constructor', { value: 'unused', enumerable: true });
  Object.defineProperty(record, 'opaque', { get() { throw new Error('Accessor must not run'); }, enumerable: true });
  record['data'] = [2];
  const config = Object.defineProperties(Object.create(null) as Record<string, unknown>, Object.getOwnPropertyDescriptors(record));
  config['datasets'] = [opaque, record];
  const result = projectChartDataConfiguration(config);
  expect(result?.datasets?.length).to.equal(1);
  expect(Object.keys(result!)).to.deep.equal(['data', 'datasets']);
  expect(Object.keys(result!.datasets![0]!)).to.deep.equal(['data']);
});

it('resolves inline chart tokens without an owner window and measures lengths on a light DOM host', () => {
  const detached = document.implementation.createHTMLDocument().createElement('div');
  const tokens = new ChartTokenCache(detached);
  detached.style.setProperty('--width', '22px');
  expect(tokens.styleNumber('--width', undefined, 4)).to.equal(22);
  detached.style.setProperty('--width', '2em');
  expect(tokens.styleNumber('--width', undefined, 4)).to.equal(4);
  expect(tokens.styleColor('--missing', 'rgb(1, 2, 3)')).to.equal('rgb(1, 2, 3)');
  expect(tokens.themeColors(false).tickFontSize).to.be.greaterThan(0);
  const host = document.createElement('div');
  host.style.cssText = 'font-size:10px;--width:2em';
  document.body.append(host);
  try {
    expect(new ChartTokenCache(host).styleNumber('--width', undefined, 0)).to.equal(20);
    expect(host.childElementCount).to.equal(0);
  } finally { host.remove(); }
});

it('rejects uninspectable series and data lengths without reading their entries', () => {
  const unreadable = new Proxy([1], { getOwnPropertyDescriptor() { throw new TypeError('Unavailable descriptor'); } });
  expect(boundChartSeriesValues(unreadable) === undefined).to.equal(true);
  expect(boundChartSeriesValues([{ data: unreadable }]) === undefined).to.equal(true);
});

it('admits only finite non-negative bar corner radii and keeps cyclic styles aligned across a window', () => {
  const series = (borderRadius: unknown) => projectChartSeries({ label: 'A', data: [1], borderRadius })!.borderRadius;
  expect(series(3)).to.equal(3);
  expect(series(-1)).to.equal(undefined);
  expect(series({ topLeft: 2, topRight: -1 })).to.deep.equal({ topLeft: 2 });
  expect(series({ topLeft: -1 })).to.equal(undefined);
  expect(series(Object.defineProperty({}, 'topLeft', { get: () => 1 }))).to.equal(undefined);
  expect(canonicalSeriesLower(null as unknown as LyraChartSeries)).to.equal(undefined);
  expect(projectHistogramCounts(7 as unknown as string, [1])).to.equal(undefined);
  expect(projectHistogramCounts('bad', 'no' as unknown as number[])).to.equal(undefined);
  const styled = projectChartSeries({ label: 'B', data: [1, 2], color: ['red', 'blue'] })!;
  expect(appendChartSeries(styled, [1, 2, 3, 4], 2).color).to.deep.equal(['red', 'blue']);
  expect(appendChartSeries(styled, [1, 2, 3], 2).color).to.deep.equal(['blue', 'red']);
});

it('keeps the newest typed values of any realm and drops colors whose length cannot be read', async () => {
  expectDevWarning('lr-chart-series-cap');
  const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Other realm"></iframe>`);
  const OtherRealm = (frame.contentWindow as Window & typeof globalThis).Float32Array;
  const unreadable = new Proxy(['red'], { getOwnPropertyDescriptor() { throw new TypeError('Unavailable descriptor'); } });
  const bounded = boundChartSeriesValues([
    { data: Float64Array.of(1, 2, 3), colors: ['a', 'b', 'c'] },
    { data: OtherRealm.of(4, 5, 6), colors: unreadable },
    { data: Uint8Array.of(7, 8, 9) },
  ], 1, { retain: 'newest', offset: 1 }) as { data: ArrayLike<number>; colors?: unknown[] }[];
  expect(bounded.map(series => Array.from(series.data))).to.deep.equal([[2, 3], [5, 6], [7, 8, 9]]);
  expect(bounded[0]!.colors).to.deep.equal(['b', 'c']);
  expect(bounded[1]!.colors).to.deep.equal([]);
});

it('merges plain configuration records and treats unreadable or cyclic overrides as leaves', () => {
  const base = JSON.parse('{"__proto__": {"polluted": true}, "kept": 1, "nested": {"a": 1}}') as Record<string, unknown>;
  Object.defineProperty(base, 'hidden', { value: 1, enumerable: false });
  const merged = deepMerge(base, { nested: { b: 2 } });
  expect(Object.keys(merged)).to.deep.equal(['kept', 'nested']);
  expect(merged['nested']).to.deep.equal({ a: 1, b: 2 });
  const accessor = Object.defineProperty({ a: 1 }, 'computed', { enumerable: true, get: () => 2 });
  expect(deepMerge(accessor as Record<string, unknown>, { b: 3 })).to.deep.equal({ a: 1, b: 3 });
  const opaque = new Proxy({}, { ownKeys() { throw new TypeError('No keys'); } });
  expect(deepMerge({ a: 1 }, opaque) === opaque).to.equal(true);
  const cyclic: Record<string, unknown> = { a: 2 };
  cyclic['self'] = cyclic;
  const result = deepMerge<Record<string, unknown>>({ a: 1, self: {} }, cyclic);
  expect(result['a']).to.equal(2);
  expect(result['self'] === result).to.equal(true);
});
