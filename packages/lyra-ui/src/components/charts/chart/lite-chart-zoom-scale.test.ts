import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart, LyraLiteChartSeries } from './lite-chart.class.js';

const root = (chart: LyraLiteChart): ShadowRoot => chart.shadowRoot!;
const part = (chart: LyraLiteChart, name: string): HTMLElement | null => root(chart).querySelector<HTMLElement>(`[part~="${name}"]`);
const pointIndexes = (chart: LyraLiteChart): number[] =>
  [...new Set([...root(chart).querySelectorAll('[part="point"]')].map(node => Number(node.getAttribute('data-index'))))];
const range = (chart: LyraLiteChart) => chart.xRange ? [chart.xRange.startIndex, chart.xRange.endIndex] : null;
const categories = (count: number) => Array.from({ length: count }, (_, index) => `C${index}`);
const series = (count: number, label = 'Load'): LyraLiteChartSeries => ({ label, data: Array.from({ length: count }, (_, index) => index) });
const text = (node: Element | null) => node?.textContent?.trim() ?? '';

const FIRST_KEPT = 'Some chart data was omitted because an input limit was reached: the last entries were dropped. Provide a smaller or pre-aggregated dataset to represent the omitted values.';
const NEWEST_KEPT = 'Some chart data was omitted because an input limit was reached: the earliest entries were dropped. Provide a smaller or pre-aggregated dataset to represent the omitted values.';
const ZOOM_HINT = 'The chart and its data table show a sample of this range. Zoom in to see every point.';

before(() => {
  expectDevWarning('lr-chart-series-cap');
  expectDevWarning(collectionTruncationWarningKey('lr-lite-chart', 'labels'));
});

describe('lr-lite-chart long histories', () => {
  it('holds 50,000 categories with an overview and reaches both ends', async () => {
    const count = 50_000;
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart with-overview zoomable type="line" style="width:800px" height="12rem"
      .labels=${categories(count)} .datasets=${[series(count)]} .defaultWindow=${{ last: 100 }}></lr-lite-chart>`);
    await waitUntil(() => pointIndexes(chart).length === 100);
    expect(chart.labels.length).to.equal(count);
    expect(chart.datasets[0]!.data.length).to.equal(count);
    expect(part(chart, 'limit') === null).to.equal(true);
    expect(pointIndexes(chart)).to.deep.equal(Array.from({ length: 100 }, (_, index) => count - 100 + index));
    const band = root(chart).querySelector<HTMLElement>('[part="overview-window"]')!;
    await focusByKeyboard(band);
    await sendKeys({ press: 'Home' });
    await waitUntil(() => range(chart)?.[0] === 0);
    expect(range(chart)).to.deep.equal([0, 99]);
    await waitUntil(() => pointIndexes(chart)[0] === 0);
    await sendKeys({ press: 'End' });
    await waitUntil(() => range(chart)?.[1] === count - 1);
    expect(band.getAttribute('aria-valuetext')).to.equal(`Showing C${count - 100} to C${count - 1}`);
  });

  it('keeps the newest entries of an over-long input under follow-latest and says so', async () => {
    const count = 200_005;
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart with-overview follow-latest type="line" style="width:600px"
      .labels=${categories(count)} .datasets=${[series(count)]} .defaultWindow=${{ last: 50 }}></lr-lite-chart>`);
    await waitUntil(() => pointIndexes(chart).length > 0);
    expect(chart.labels.length).to.equal(200_000);
    expect(chart.labels.at(-1)).to.equal(`C${count - 1}`);
    expect(chart.datasets[0]!.data.at(-1)).to.equal(count - 1);
    expect(chart.datasets[0]!.data[0]).to.equal(5);
    expect(text(part(chart, 'zoom-range'))).to.equal(`Showing C${count - 50} to C${count - 1}`);
    expect(text(part(chart, 'limit'))).to.equal(NEWEST_KEPT);
  });

  it('keeps the newest entries of a plain chart past the short bound under follow-latest', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart follow-latest type="line" style="width:400px"
      .labels=${categories(10_003)} .datasets=${[series(10_003)]}></lr-lite-chart>`);
    expect(chart.labels.length).to.equal(10_000);
    expect(chart.labels[0]).to.equal('C3');
    expect(chart.datasets[0]!.data.at(-1)).to.equal(10_002);
    expect(text(part(chart, 'limit'))).to.equal(NEWEST_KEPT);
  });

  it('keeps the first 10,000 entries of a chart that cannot zoom (unset regression)', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" style="width:400px"
      .labels=${categories(10_005)} .datasets=${[series(10_005)]}></lr-lite-chart>`);
    expect(chart.labels.length).to.equal(10_000);
    expect(chart.labels.at(-1)).to.equal('C9999');
    expect(chart.datasets[0]!.data.length).to.equal(10_000);
    expect(chart.datasets[0]!.data.at(-1)).to.equal(9_999);
    expect(text(part(chart, 'limit'))).to.equal(FIRST_KEPT);
    chart.strings = { liteChartInputLimitFirst: 'Limite atteinte' };
    await chart.updateComplete;
    expect(text(part(chart, 'limit'))).to.equal('Limite atteinte');
  });

  it('admits the held arrays again when zoom turns on or off', async () => {
    const labels = categories(20_000);
    const datasets = [series(20_000)];
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" style="width:400px"
      .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
    expect(chart.datasets[0]!.data.length).to.equal(10_000);
    chart.zoomable = true;
    await chart.updateComplete;
    expect(chart.labels.length).to.equal(20_000);
    expect(chart.datasets[0]!.data.length).to.equal(20_000);
    expect(part(chart, 'limit') === null).to.equal(true);
    chart.zoomable = false;
    await chart.updateComplete;
    expect(chart.datasets[0]!.data.length).to.equal(10_000);
    expect(text(part(chart, 'limit'))).to.equal(FIRST_KEPT);
  });
});

describe('lr-lite-chart sampling notice while zoomable', () => {
  const data = [series(2_000, 'A'), series(2_000, 'B')];

  it('phrases a sampled resting window as a zoom hint and drops it once every point shows', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable with-overview type="line" style="width:900px"
      .labels=${categories(2_000)} .datasets=${data} .defaultWindow=${{ last: 720 }}></lr-lite-chart>`);
    await waitUntil(() => part(chart, 'data-truncation') !== null);
    const notice = part(chart, 'data-truncation')!;
    expect(text(notice)).to.equal(ZOOM_HINT);
    expect(notice.hasAttribute('data-hint')).to.equal(true);
    chart.strings = { liteChartZoomSampled: 'Zoomez pour tout voir' };
    await chart.updateComplete;
    expect(text(part(chart, 'data-truncation'))).to.equal('Zoomez pour tout voir');
    chart.xRange = { startIndex: 100, endIndex: 199 };
    await chart.updateComplete;
    expect(part(chart, 'data-truncation') === null).to.equal(true);
  });

  it('keeps the sampling warning on a chart that cannot zoom', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" style="width:900px"
      .labels=${categories(2_000)} .datasets=${data}></lr-lite-chart>`);
    await waitUntil(() => part(chart, 'data-truncation') !== null);
    const notice = part(chart, 'data-truncation')!;
    expect(text(notice)).to.equal('The chart and its generated data table show a sample of up to 1,000 records. Provide a custom data table to access all chart data.');
    expect(notice.hasAttribute('data-hint')).to.equal(false);
  });
});
