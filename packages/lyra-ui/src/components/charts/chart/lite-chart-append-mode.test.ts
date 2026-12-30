import { expect, fixture, html } from '@open-wc/testing';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import { loadLiteChartStreamBuffer, type LiteChartInputs } from './lite-chart-inputs.js';

expectDevWarning(collectionTruncationWarningKey('lr-lite-chart', 'labels'));
expectDevWarning('lr-chart-series-cap');

async function appendPastShortBound(buffered: boolean): Promise<LyraLiteChart> {
  await loadLiteChartStreamBuffer();
  const values = Array.from({ length: 10_000 }, (_, i) => i);
  // Per-category colors force the snapshot path even with the buffer module loaded.
  const series = buffered
    ? { label: 'A', data: Float32Array.from(values) }
    : { label: 'A', data: values, colors: ['red'] };
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" renderer="svg" max-records="10"
    .strings=${{ liteChartInputLimitFirst: 'Kept the start', liteChartInputLimitLast: 'Kept the end' }}
    .labels=${values.map(i => `C${i}`)} .datasets=${[series]}></lr-lite-chart>`);
  chart.zoomable = true;
  await chart.updateComplete;
  chart.appendData('C10000', [10_000], 10_001);
  await chart.updateComplete;
  expect((chart as unknown as { inputs: LiteChartInputs }).inputs.streamBuffer !== undefined).to.equal(buffered);
  expect(chart.labels.length).to.equal(10_001);
  expect(chart.labels.at(-1)).to.equal('C10000');
  expect(chart.datasets[0]!.data.length).to.equal(10_001);
  expect(chart.datasets[0]!.data.at(-1)).to.equal(10_000);
  expect(chart.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(0);
  return chart;
}

describe('lr-lite-chart returns to the short history bound after append', () => {
  it('accepts a saved stream window again after zoom narrowed it', async () => {
    const chart = await appendPastShortBound(true);
    const labels = chart.labels;
    const datasets = chart.datasets;
    chart.zoomable = false;
    await chart.updateComplete;
    expect(chart.labels.length).to.equal(10_000);
    expect(chart.datasets[0]!.data.length).to.equal(10_000);
    chart.zoomable = true;
    chart.labels = labels;
    chart.datasets = datasets;
    await chart.updateComplete;
    expect([chart.labels.length, chart.datasets[0]!.data.length]).to.deep.equal([10_001, 10_001]);
    expect(chart.labels.at(-1)).to.equal('C10000');
    expect(chart.datasets[0]!.data.at(-1)).to.equal(10_000);
    expect(chart.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(0);
  });

  it('accepts an appended snapshot again after a longer label window shifted it', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" follow-latest max-records="10"
      .labels=${['a', 'b', 'c']} .datasets=${[{ label: 'S', data: [10, 20, 30], colors: ['red'] }]}></lr-lite-chart>`);
    chart.appendData('d', [40]);
    await chart.updateComplete;
    const saved = chart.datasets;
    chart.labels = Array.from({ length: 10_002 }, (_, i) => String(i));
    await chart.updateComplete;
    expect(chart.datasets[0]!.data).to.deep.equal([30, 40]);
    chart.labels = ['a', 'b', 'c', 'd'];
    chart.datasets = saved;
    await chart.updateComplete;
    expect(chart.datasets[0]!.data).to.deep.equal([10, 20, 30, 40]);
    expect(chart.datasets[0]!.colors).to.deep.equal(['red']);
    expect(chart.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(0);
  });

  it('also shortens scatter metadata if a point is appended in the same turn', async () => {
    const points = Array.from({ length: 10_001 }, (_, i) => ({ x: i, y: i }));
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="scatter" zoomable max-records="10"
      .datasets=${[{ label: 'S', points, data: [1] }]}></lr-lite-chart>`);
    expect(chart.datasets[0]?.points?.length).to.equal(10_001);
    chart.zoomable = false;
    chart.appendData('x', [2]);
    await chart.updateComplete;
    const fresh = await fixture<LyraLiteChart>(html`<lr-lite-chart type="scatter" max-records="10"
      .datasets=${[{ label: 'S', points, data: [1, 2] }]}></lr-lite-chart>`);
    expect(chart.datasets[0]?.points?.length).to.equal(fresh.datasets[0]?.points?.length);
    expect(chart.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(1);
  });

  for (const name of ['labels', 'datasets'] as const) {
    it(`accepts the earlier ${name} source again after replacing a stream input`, async () => {
      await loadLiteChartStreamBuffer();
      const labels = ['a'];
      const datasets = [{ label: 'A', data: [1] }];
      const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line"
        .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
      chart.appendData('b', [2], 100);
      await chart.updateComplete;
      expect(chart.labels.length).to.equal(2);
      if (name === 'labels') {
        chart.labels = ['new'];
        chart.labels = labels;
        expect(chart.labels).to.deep.equal(['a']);
      } else {
        chart.datasets = [{ label: 'B', data: [42] }];
        chart.datasets = datasets;
        expect(chart.datasets[0]!.data).to.deep.equal([1]);
      }
    });
  }

  for (const path of ['snapshot', 'stream'] as const) {
    it(`shortens labels and values after a ${path} append`, async () => {
      const chart = await appendPastShortBound(path === 'stream');
      chart.zoomable = false;
      await chart.updateComplete;
      expect(chart.labels.length).to.equal(10_000);
      expect(chart.labels.at(-1)).to.equal('C9999');
      expect(chart.datasets[0]!.data.length).to.equal(10_000);
      expect(chart.datasets[0]!.data.at(-1)).to.equal(9_999);
      expect(chart.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim()).to.equal('Kept the start');
    });
  }

  for (const replaced of ['labels', 'datasets'] as const) {
    it(`shortens the remaining stream input when replacing ${replaced} as zoom turns off`, async () => {
      const chart = await appendPastShortBound(true);
      chart.zoomable = false;
      if (replaced === 'labels') chart.labels = ['new'];
      else chart.datasets = [{ label: 'B', data: [42] }];
      await chart.updateComplete;
      if (replaced === 'labels') {
        expect(chart.labels).to.deep.equal(['new']);
        expect(chart.datasets[0]!.data).to.be.instanceOf(Float32Array);
        expect(chart.datasets[0]!.data.length).to.equal(10_000);
        expect(chart.datasets[0]!.data.at(-1)).to.equal(9_999);
      } else {
        expect(chart.datasets[0]!.data).to.deep.equal([42]);
        expect(chart.labels.length).to.equal(10_000);
        expect(chart.labels.at(-1)).to.equal('C9999');
      }
      expect(chart.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim()).to.equal('Kept the start');
    });
  }
});
