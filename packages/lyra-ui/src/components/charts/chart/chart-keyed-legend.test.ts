import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-bar-chart.js';
import '../../lr-doughnut-chart.js';
import type { LyraChart, LyraChartLegendVisibilityChangeDetail, LyraChartDatumVisibilityChangeDetail } from './chart.class.js';

const buttons = (el: LyraChart) =>
  [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="legend-item"]')];
const pressed = (el: LyraChart) => buttons(el).map(button => button.getAttribute('aria-pressed'));

describe('keyed chart legends', () => {
  it('keeps hidden series by identity across ranking, localization, absence and controlled writes', async () => {
    const keys = [1, '1'];
    const el = await fixture<LyraChart>(html`<lr-bar-chart stacked without-animation
      .datasetKeys=${keys} .hiddenDatasetKeys=${['absent']}
      .labels=${['Week']} .datasets=${[{ label: 'Total', data: [5] }, { label: 'Total', data: [2] }]}>
    </lr-bar-chart>`);
    await waitUntil(() => !!el.chart);
    const peer = el.chart!;
    const requests: LyraChartLegendVisibilityChangeDetail[] = [];
    const commits: LyraChartLegendVisibilityChangeDetail[] = [];
    el.addEventListener('lr-legend-visibility-change-request', event => {
      requests.push((event as CustomEvent<LyraChartLegendVisibilityChangeDetail>).detail);
      if (requests.length === 1) event.preventDefault();
    });
    el.addEventListener('lr-legend-visibility-change', event =>
      commits.push((event as CustomEvent<LyraChartLegendVisibilityChangeDetail>).detail));
    keys.reverse();
    buttons(el)[0]!.click();
    expect(peer.isDatasetVisible(0)).to.equal(true);
    expect(commits.length).to.equal(0);
    buttons(el)[0]!.click();
    await el.updateComplete;
    expect(commits).to.deep.equal([{
      datasetIndex: 0, visible: false, hiddenDatasets: [0], datasetKey: 1, hiddenDatasetKeys: ['absent', 1],
    }]);
    expect(requests[0]).to.deep.equal(commits[0]);
    expect(Object.isFrozen(requests[0]?.hiddenDatasetKeys)).to.equal(true);
    expect(Object.isFrozen(commits[0])).to.equal(true);
    expect(el.hiddenDatasetKeys).to.deep.equal(['absent', 1]);

    el.datasetKeys = ['1', 'new'];
    el.datasets = [{ label: 'Summe', data: [7] }, { label: 'Summe', data: [2] }];
    await el.updateComplete;
    expect(pressed(el)).to.deep.equal(['true', 'true']);
    expect(peer.isDatasetVisible(0)).to.equal(true);
    el.datasetKeys = ['1', 1];
    await el.updateComplete;
    expect(pressed(el)).to.deep.equal(['true', 'false']);
    expect(peer.isDatasetVisible(1)).to.equal(false);
    el.hiddenDatasetKeys = ['1'];
    await el.updateComplete;
    expect(pressed(el)).to.deep.equal(['false', 'true']);
    expect(peer.isDatasetVisible(1)).to.equal(true);
    expect(commits.length).to.equal(1);

    el.hiddenDatasets = [1];
    el.datasetKeys = undefined;
    await el.updateComplete;
    expect(pressed(el)).to.deep.equal(['true', 'false']);
    expect(peer.isDatasetVisible(1)).to.equal(false);
  });

  it('projects keyed category proposals and silent changes across every doughnut ring', async () => {
    const el = await fixture<LyraChart>(html`<lr-doughnut-chart without-animation
      .labels=${['Spring', 'Spring', 'Winter']} .datumKeys=${['north', 'south', 'west']}
      .hiddenDatumKeys=${['absent', 'west']}
      .datasets=${[{ label: 'Current', data: [7, 5, 2] }, { label: 'Previous', data: [2, 4, 8] }]}>
    </lr-doughnut-chart>`);
    await waitUntil(() => !!el.chart);
    const peer = el.chart!;
    const detail: LyraChartDatumVisibilityChangeDetail[] = [];
    el.addEventListener('lr-datum-visibility-change-request', event => event.preventDefault(), { once: true });
    el.addEventListener('lr-datum-visibility-change', event =>
      detail.push((event as CustomEvent<LyraChartDatumVisibilityChangeDetail>).detail));
    buttons(el)[1]!.click();
    expect(peer.getDataVisibility!(1)).to.equal(true);
    buttons(el)[1]!.click();
    await el.updateComplete;
    expect(detail).to.deep.equal([{
      index: 1, visible: false, hiddenDatums: [1, 2], datumKey: 'south', hiddenDatumKeys: ['absent', 'west', 'south'],
    }]);
    expect(Object.isFrozen(detail[0]?.hiddenDatumKeys)).to.equal(true);
    el.datumKeys = ['west', 'absent', 'north'];
    el.labels = ['Hiver', 'Printemps', 'Printemps'];
    await el.updateComplete;
    expect(pressed(el)).to.deep.equal(['false', 'false', 'true']);
    expect([0, 1, 2].map(index => peer.getDataVisibility!(index))).to.deep.equal([false, false, true]);
    el.hiddenDatumKeys = [];
    await el.updateComplete;
    expect(pressed(el)).to.deep.equal(['true', 'true', 'true']);
    expect(detail.length).to.equal(1);
    el.addEventListener('lr-datum-visibility-change-request', () => { el.datumKeys = ['north', 'west', 'absent']; }, { once: true });
    buttons(el)[1]!.click();
    expect(detail.length).to.equal(1);
    expect(el.hiddenDatumKeys).to.deep.equal([]);
  });
});

it('resolves sampled radial keys in source order and resumes index visibility for an invalid mapping', async () => {
  const keys = ['a', 'b', 'c', 'd'];
  const el = await fixture<LyraChart>(html`<lr-doughnut-chart max-records="2" without-animation
    .config=${{ data: { labels: keys, datasets: [{ label: 'Total', data: [1, 2, 3, 4] }] } }}
    .datumKeys=${keys} .hiddenDatumKeys=${['d']} .hiddenDatums=${[0]}></lr-doughnut-chart>`);
  await waitUntil(() => !!el.chart);
  expect(pressed(el)).to.deep.equal(['true', 'false']);
  expect(el.chart!.getDataVisibility!(1)).to.equal(false);
  const details: unknown[] = [];
  el.addEventListener('lr-datum-visibility-change', event => details.push((event as CustomEvent).detail));
  buttons(el)[1]!.click();
  expect(details).to.deep.equal([{ index: 3, visible: true, hiddenDatums: [], datumKey: 'd', hiddenDatumKeys: [] }]);
  for (const invalid of [['a'], ['a', 'b', 'c', 'a'], ['a', 'b', 'c', Infinity]]) {
    el.datumKeys = invalid;
    await el.updateComplete;
    expect(pressed(el)).to.deep.equal(['false', 'true']);
    expect(el.chart!.getDataVisibility!(0)).to.equal(false);
  }
  expect(el.hiddenDatums).to.deep.equal([0]);
});
