import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { fetchedModule, fetchedModulePaths } from '../../../../test/resource-entries.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import { loadLiteChartStreamBuffer, type LiteChartInputs } from './lite-chart-inputs.js';

const BUFFER = '/lite-chart-stream-buffer.ts';
const control = '/lite-chart.class.ts';
const buffered = (chart: LyraLiteChart) => (chart as unknown as { inputs: LiteChartInputs }).inputs.streamBuffer !== undefined;

async function mount(): Promise<LyraLiteChart> {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart
    type="line" .labels=${['a', 'b', 'c']} .datasets=${[{ label: 'CPU', data: [1, 2, 3] }]}
  ></lr-lite-chart>`);
  await chart.updateComplete;
  return chart;
}

// One page, in order: each step depends on what the page has loaded so far.
describe('lr-lite-chart ring buffer on demand', () => {
  it('requests neither the ring buffer nor the point lookup for a chart that uses neither', async () => {
    await mount();
    expect(fetchedModule(BUFFER, { control })).to.equal(false);
    expect(fetchedModule(/\/chart-prepared-reveal\.ts$/u, { control })).to.equal(false);
  });

  it('keeps appending without the ring buffer when its chunk fails, and asks once per chart', async () => {
    const chart = await mount();
    const failed = loadLiteChartStreamBuffer(() => Promise.reject(new Error('offline')));
    chart.appendData('d', [4], 3);
    // The caller reads its data back at once, loaded or not.
    expect(chart.labels).to.deep.equal(['b', 'c', 'd']);
    await failed;
    chart.appendData('e', [5], 3);
    await chart.updateComplete;
    expect(chart.labels).to.deep.equal(['c', 'd', 'e']);
    expect(chart.datasets[0]!.data).to.deep.equal([3, 4, 5]);
    expect(buffered(chart)).to.equal(false);
    expect(fetchedModule(BUFFER, { control })).to.equal(false);
  });

  it('requests it once at the first bounded append of the next charts and then streams through it', async () => {
    const charts = [await mount(), await mount()];
    for (const chart of charts) chart.appendData('d', [4], 3);
    expect(charts.some(buffered)).to.equal(false);
    await loadLiteChartStreamBuffer();
    await waitUntil(() => fetchedModule(BUFFER));
    for (const chart of charts) {
      chart.appendData('e', [5], 3);
      expect(buffered(chart)).to.equal(true);
      expect(chart.labels).to.deep.equal(['c', 'd', 'e']);
      expect(chart.datasets[0]!.data).to.deep.equal([3, 4, 5]);
    }
    expect(fetchedModulePaths().filter((path) => path.endsWith(BUFFER))).to.have.lengthOf(1);
  });
});
