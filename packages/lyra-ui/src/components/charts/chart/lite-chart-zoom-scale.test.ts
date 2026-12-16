import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys, setViewport } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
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
const centre = (node: Element): [number, number] => {
  const rect = node.getBoundingClientRect();
  return [rect.left + rect.width / 2, rect.top + rect.height / 2];
};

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

  it('keeps labels and every series on the same newest categories under follow-latest', async () => {
    // Five series share the 45,000-value bound (9,000 each), below the 10,000-label bound.
    const labels = categories(10_003);
    const datasets = [series(10_003, 'A'), series(10_003, 'B'), series(10_003, 'C'), series(10_003, 'D'),
      { label: 'Ragged', data: Array.from({ length: 10_001 }, (_, index) => index) }];
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart follow-latest type="line" style="width:400px"
      .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
    expect(chart.labels.length).to.equal(9_000);
    expect(chart.labels[0]).to.equal('C1003');
    expect(chart.datasets.map(entry => entry.data[0])).to.deep.equal([1_003, 1_003, 1_003, 1_003, 1_003]);
    expect(chart.datasets.map(entry => entry.data.length)).to.deep.equal([9_000, 9_000, 9_000, 9_000, 8_998]);
    expect(text(part(chart, 'limit'))).to.equal(NEWEST_KEPT);
    // Fewer series raise the series bound; the labels follow the new shared offset.
    chart.datasets = [series(10_003, 'A')];
    await chart.updateComplete;
    expect(chart.labels[0]).to.equal('C3');
    expect(chart.datasets[0]!.data[0]).to.equal(3);
  });

  it('keeps the newest entries of an over-long input on a time axis', async () => {
    const labels = categories(10_003);
    const datasets = [series(10_003)];
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" style="width:400px"
      .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
    expect(chart.labels[0]).to.equal('C0');
    chart.timeAxis = 'day';
    await chart.updateComplete;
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

  it('still shows a host override of the shared chartInputLimit key for either end', async () => {
    const labels = categories(10_003);
    const datasets = [series(10_003)];
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" style="width:400px"
      .strings=${{ chartInputLimit: 'Shared limit text' }} .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
    expect(text(part(chart, 'limit'))).to.equal('Shared limit text');
    chart.followLatest = true;
    await chart.updateComplete;
    expect(text(part(chart, 'limit'))).to.equal('Shared limit text');
    // The end-specific key wins once the host overrides it too.
    chart.strings = { chartInputLimit: 'Shared limit text', liteChartInputLimitLast: 'Oldest dropped' };
    await chart.updateComplete;
    expect(text(part(chart, 'limit'))).to.equal('Oldest dropped');
    // A catalog the host registered with only the shared key keeps it as well.
    const { liteChartInputLimitFirst: _first, liteChartInputLimitLast: _last, ...catalog } = LYRA_DEFAULT_STRINGS;
    registerLyraLocale('fr-x-lite-limit', { ...catalog, chartInputLimit: 'Registered limit text' });
    chart.strings = {};
    chart.locale = 'fr-x-lite-limit';
    await chart.updateComplete;
    expect(text(part(chart, 'limit'))).to.equal('Registered limit text');
    // A regional locale reads the same choice from its parent catalog.
    registerLyraLocale('x-limit', { ...catalog, chartInputLimit: 'Parent limit text' });
    chart.locale = 'x-limit-region';
    await chart.updateComplete;
    expect(text(part(chart, 'limit'))).to.equal('Parent limit text');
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

describe('lr-lite-chart zoom chrome layout', () => {
  // The consumer layout is 1440px wide; hit tests and pointer input need it inside the viewport.
  before(async () => setViewport({ width: 1600, height: 1000 }));
  const overlaps = (a: DOMRect, b: DOMRect) =>
    a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`keeps the reset control out of the plot area (${dir})`, async () => {
      const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart dir=${dir} zoomable with-overview type="bar" style="width:1440px"
        .labels=${categories(2_000)} .datasets=${[series(2_000)]} .defaultWindow=${{ last: 720 }}></lr-lite-chart>`);
      const svg = root(chart).querySelector('svg')!;
      const before = svg.getBoundingClientRect();
      chart.xRange = { startIndex: 1_000, endIndex: 1_047 };
      await chart.updateComplete;
      await waitUntil(() => part(chart, 'reset-zoom-button') !== null);
      const button = part(chart, 'reset-zoom-button')!.getBoundingClientRect();
      const plot = svg.getBoundingClientRect();
      // Showing the control does not move or shrink the plot.
      expect(plot.top).to.be.closeTo(before.top, 0.5);
      expect(plot.height).to.be.closeTo(before.height, 0.5);
      expect(overlaps(button, plot)).to.equal(false);
      for (const bar of [...root(chart).querySelectorAll('[part~="bar"]')].slice(-3)) {
        expect(overlaps(button, bar.getBoundingClientRect())).to.equal(false);
      }
      expect(button.height).to.be.at.least(24);
      const host = chart.getBoundingClientRect();
      if (dir === 'ltr') expect(button.right).to.be.closeTo(Math.min(host.right, plot.right), 1);
      else expect(button.left).to.be.closeTo(Math.max(host.left, plot.left), 1);
    });
  }

  it('reserves no row on a chart that cannot zoom', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="bar" style="width:400px"
      .labels=${categories(10)} .datasets=${[series(10)]}></lr-lite-chart>`);
    const base = part(chart, 'base')!;
    const svg = root(chart).querySelector('svg')!;
    expect(svg.getBoundingClientRect().top).to.be.closeTo(base.getBoundingClientRect().top, 0.5);
  });

  it('keeps both overview handles and the window separately grabbable on a narrow window', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart with-overview type="line" style="width:1440px"
      .labels=${categories(6_000)} .datasets=${[series(6_000)]} .xRange=${{ startIndex: 3_000, endIndex: 3_059 }}></lr-lite-chart>`);
    // Wait for the measured plot width, not the pre-measurement geometry.
    await waitUntil(() => (part(chart, 'overview')?.getBoundingClientRect().width ?? 0) > 1_000);
    const start = part(chart, 'overview-handle-start')!;
    const end = part(chart, 'overview-handle-end')!;
    const band = root(chart).querySelector<HTMLElement>('[part="overview-window"]')!;
    for (const node of [start, end, band]) {
      const [x, y] = centre(node);
      expect(root(chart).elementFromPoint(x, y) === node, node.getAttribute('part')!).to.equal(true);
    }
    const [sx, sy] = centre(start);
    const strip = part(chart, 'overview')!.getBoundingClientRect();
    try {
      await sendMouse({ type: 'move', position: [Math.round(sx), Math.round(sy)] });
      await sendMouse({ type: 'down' });
      await sendMouse({ type: 'move', position: [Math.round(sx - strip.width * 0.05), Math.round(sy)] });
      await sendMouse({ type: 'move', position: [Math.round(sx - strip.width * 0.1), Math.round(sy)] });
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
    await waitUntil(() => (range(chart)?.[0] ?? 3_000) < 2_500);
    expect(range(chart)?.[1]).to.equal(3_059);
    expect(range(chart)?.[0]).to.be.closeTo(2_400, 10);
    await focusByKeyboard(end);
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => range(chart)?.[1] === 3_060);
  });

  it('keeps the handles apart at either end of the strip', async () => {
    for (const window of [{ startIndex: 0, endIndex: 59 }, { startIndex: 5_940, endIndex: 5_999 }]) {
      const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart with-overview type="line" style="width:1440px"
        .labels=${categories(6_000)} .datasets=${[series(6_000)]} .xRange=${window}></lr-lite-chart>`);
      // Wait for the measured plot width, not the pre-measurement geometry.
    await waitUntil(() => (part(chart, 'overview')?.getBoundingClientRect().width ?? 0) > 1_000);
      const strip = part(chart, 'overview')!.getBoundingClientRect();
      for (const name of ['overview-handle-start', 'overview-handle-end']) {
        const node = part(chart, name)!;
        const [x, y] = centre(node);
        expect(x).to.be.within(strip.left - 0.5, strip.right + 0.5);
        expect(root(chart).elementFromPoint(x, y) === node, name).to.equal(true);
      }
    }
  });
});
