import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-chart.js';
import type { LyraChart } from './chart.class.js';
import type { LyraChartSeries } from './chart-types.js';

async function mount(datasets: readonly LyraChartSeries[], maxRecords = 1000): Promise<LyraChart> {
  const el = await fixture<LyraChart>(html`<lr-chart type="line" without-animation with-data-table max-records=${maxRecords}
    .labels=${['x', 'y', 'z']} .datasets=${datasets} .config=${{ data: { labels: ['a', 'b', 'c'] } }}></lr-chart>`);
  await waitUntil(() => el.chart !== undefined, 'chart is drawn', { timeout: 5000 });
  await el.updateComplete;
  return el;
}

describe('lr-chart with only labels in config.data', () => {
  it('keeps the values of a sampled plot', async () => {
    const el = await mount([{ label: 'A', data: [1, 2, 3] }], 2);
    expect(el.chart!.data.labels).to.deep.equal(['a', 'c']);
    expect(el.chart!.data.datasets.map(dataset => dataset.data)).to.deep.equal([[1, 3]]);
  });

  it('keeps the lower bounds of a band in the table and the CSV export', async () => {
    const el = await mount([{ label: 'Range', type: 'band', lower: [1, 2, 3], upper: [4, 5, 6] }]);
    expect([...el.shadowRoot!.querySelectorAll('tbody tr')].map(row => row.textContent!.replace(/\s+/g, ' ').trim()))
      .to.deep.equal(['a1 to 4', 'b2 to 5', 'c3 to 6']);
    expect(el.exportData('csv').split('\r\n').slice(0, 2)).to.deep.equal(['label,Range lower,Range upper', 'a,1,4']);
  });
});
