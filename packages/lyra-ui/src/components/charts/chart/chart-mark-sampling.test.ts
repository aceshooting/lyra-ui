import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-chart.js';

for (const raw of [false, true]) {
  it(`plots every admitted category independently of accessible sampling with ${raw ? 'raw' : 'simplified'} data`, async () => {
    const labels = Array.from({ length: 1_501 }, (_, index) => String(index));
    const datasets = [{ label: 'Count', data: labels.map(Number) }];
    const chart = await fixture<HTMLElementTagNameMap['lr-chart']>(html`<lr-chart type="bar" max-records="12"
      with-data-table without-animation style="width: 320px" .labels=${raw ? [] : labels}
      .datasets=${raw ? [] : datasets} .config=${raw ? { data: { labels, datasets } } : undefined}
      .valueFormatter=${(value: number) => `Count ${value}`}></lr-chart>`);
    await waitUntil(() => chart.chart !== undefined);
    expect(chart.chart!.data.labels!.length).to.be.at.most(12);
    chart.sampling = 'none';
    await chart.updateComplete;
    expect(chart.chart!.data.labels!.length).to.equal(1501);
    expect(chart.chart!.data.datasets[0]!.data?.[1111]).to.equal(1111);
    const tooltip = chart.chart!.options['plugins'] as { tooltip: { callbacks: { label(context: unknown): string } } };
    expect(tooltip.tooltip.callbacks.label({ datasetIndex: 0, dataIndex: 1111, parsed: { y: 1111 }, raw: 1111,
      dataset: chart.chart!.data.datasets[0], label: '1111' })).to.include('Count 1111');
    expect(chart.shadowRoot!.querySelectorAll('tbody tr').length).to.be.at.most(12);
    expect(chart.shadowRoot!.querySelector('[part="data-truncation"]')?.textContent).to.include('1,501');
    chart.sampling = 'auto';
    await chart.updateComplete;
    expect(chart.chart!.data.labels!.length).to.be.at.most(12);
  });
}

it('keeps the normal plot budget above the full-resolution record ceiling', async () => {
  const values = Array.from({ length: 5_001 }, (_, index) => index);
  const chart = await fixture<HTMLElementTagNameMap['lr-chart']>(html`<lr-chart type="line" sampling="none"
    .labels=${values.map(String)} .datasets=${[{ label: 'A', data: values }, { label: 'B', data: values }]}></lr-chart>`);
  await waitUntil(() => chart.chart !== undefined);
  expect(chart.chart!.data.labels!.length * 2).to.be.at.most(1000);
  expect(chart.shadowRoot!.querySelector('[part="data-truncation"]')?.textContent).to.include('sample');
});

it('retains the mark budget for a numeric x scale and suppresses generated summaries for a custom data table', async () => {
  const values = Array.from({ length: 60 }, (_, index) => index);
  const datasets = [{ label: 'Count', data: values }];
  const chart = await fixture<HTMLElementTagNameMap['lr-chart']>(html`<lr-chart type="bar" max-records="8" sampling="none"
    .config=${{ data: { labels: values.map(String), datasets }, options: { scales: { x: { type: 'linear' } } } }}>
    <table slot="data-table"><caption>All records</caption></table></lr-chart>`);
  await waitUntil(() => chart.chart !== undefined);
  expect(chart.chart!.data.datasets[0]!.data!.length).to.be.at.most(8);
  chart.config = { data: { labels: values.map(String), datasets }, options: { indexAxis: 'y', scales: { y: { type: 'category' } } } };
  await waitUntil(() => chart.chart?.data.datasets[0]?.data?.length === 60);
  expect(chart.shadowRoot!.querySelector('[part="data-truncation"]') === null).to.equal(true);
});

it('reapplies the mark budget when a full-resolution chart switches controllers', async () => {
  const values = Array.from({ length: 60 }, (_, index) => index + 1);
  const labels = values.map(String);
  const datasets = [{ label: 'Count', data: values }];
  const chart = await fixture<HTMLElementTagNameMap['lr-chart']>(html`<lr-chart type="bar" max-records="8"
    sampling="none" without-animation .labels=${labels} .datasets=${datasets}></lr-chart>`);
  await waitUntil(() => chart.chart?.data.labels?.length === 60);
  chart.type = 'doughnut';
  await waitUntil(() => (chart.chart?.data.datasets[0]?.data?.length ?? 60) <= 8);
  chart.type = 'bar';
  chart.config = { data: { labels, datasets: [...datasets, { type: 'scatter', label: 'Other', data: values }] } };
  await waitUntil(() => chart.chart?.data.datasets.length === 2);
  expect(chart.chart!.data.datasets.every(dataset => dataset.data!.length <= 8)).to.equal(true);
  chart.config = { data: { labels, datasets: [...datasets, { type: 'line', label: 'Other', data: values }] } };
  await waitUntil(() => chart.chart?.data.datasets[1]?.data?.length === 60);
  expect(chart.chart!.data.datasets[0]!.data!.length).to.equal(60);
});
