import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { render } from 'lit';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import type { LyraLiteChartSeries } from './lite-chart-host.js';
import { renderLiteChartLegend } from './lite-chart-legend.js';
import { LiteChartModel } from './lite-chart-model.js';

async function chart(type: 'line' | 'bar' = 'bar') {
  const host = await fixture<LyraLiteChart>(html`<lr-lite-chart type=${type} dir="rtl" with-legend stacked
    .labels=${['Jan', 'Feb']} .datasets=${[{ label: 'Flights', data: [1000, 2000] }, { label: 'Walks', data: [2, 4] }]}>
  </lr-lite-chart>`);
  await waitUntil(() => !!host.shadowRoot!.querySelector('[data-dataset-index]'));
  return host;
}

for (const type of ['bar', 'line'] as const) {
  it(`hides and restores ${type} series with stable indices, colors, and a rescaled value axis`, async () => {
    const el = await chart(type);
    const root = el.shadowRoot!;
    const buttons = root.querySelectorAll<HTMLButtonElement>('button[part~="legend-item"]');
    expect(buttons.length).to.equal(2);
    const mark = () => root.querySelector<SVGGraphicsElement>('[part][data-dataset-index="1"]')!;
    const color = mark().getAttribute('fill');
    const ticks = () => [...root.querySelectorAll('[part="axis-label"]:not([data-full-label])')].map(node => node.textContent!.trim());
    const original = ticks();
    await focusByKeyboard(buttons[0]!);
    const accepted = oneEvent(el, 'lr-legend-visibility-change');
    await sendKeys({ press: 'Enter' });
    const detail = (await accepted).detail;
    expect(detail).to.deep.equal({ datasetIndex: 0, visible: false, hiddenDatasets: [0] });
    expect(Object.isFrozen(detail)).to.equal(true);
    expect(Object.isFrozen(detail.hiddenDatasets)).to.equal(true);
    await el.updateComplete;
    expect(root.activeElement === buttons[0]).to.equal(true);
    expect(buttons[0]!.getAttribute('aria-pressed')).to.equal('false');
    expect(root.querySelectorAll('[part][data-dataset-index="0"]').length).to.equal(0);
    expect(ticks()).not.to.deep.equal(original);
    expect(mark().getAttribute('fill')).to.equal(color);
    await focusByKeyboard(mark() as unknown as HTMLElement);
    const datum = oneEvent(el, 'lr-datum-activate');
    await sendKeys({ press: 'Enter' });
    expect((await datum).detail.datasetIndex).to.equal(1);
    buttons[1]!.click();
    await el.updateComplete;
    expect(root.querySelectorAll('[data-mark-index]').length).to.equal(0);
    expect(root.querySelectorAll('button[part~="legend-item-hidden"]').length).to.equal(2);
    buttons[0]!.click();
    await el.updateComplete;
    expect(root.querySelectorAll('[part][data-dataset-index="0"]').length).to.equal(2);
  });
}

it('sends immutable composed proposals and honors cancellation and synchronous superseding state', async () => {
  const el = await chart();
  const root = el.shadowRoot!;
  const button = root.querySelector<HTMLButtonElement>('button[part~="legend-item"]')!;
  let requests = 0, commits = 0;
  el.addEventListener('lr-legend-visibility-change', () => commits++);
  el.addEventListener('lr-legend-visibility-change-request', ev => {
    requests++;
    expect(ev.composed && ev.bubbles && ev.cancelable).to.equal(true);
    expect(Object.isFrozen(ev.detail.hiddenDatasets)).to.equal(true);
    ev.preventDefault();
  }, { once: true });
  button.click();
  expect(el.hiddenDatasets).to.equal(undefined);
  el.addEventListener('lr-legend-visibility-change-request', () => { el.hiddenDatasets = [1]; }, { once: true });
  button.click();
  await el.updateComplete;
  expect(el.hiddenDatasets).to.deep.equal([1]);
  el.hiddenDatasets = [0, 0, -1, 45];
  await el.updateComplete;
  expect(requests).to.equal(1);
  expect(commits).to.equal(0);
  expect(root.querySelectorAll('[part][data-dataset-index="1"]').length).to.equal(2);
});

it('ignores a legend click when a capture listener replaces the series before the toggle', async () => {
  const el = await chart();
  const buttons = () => el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button[part~="legend-item"]');
  const events: string[] = [];
  el.addEventListener('lr-legend-visibility-change-request', () => events.push('request'));
  el.addEventListener('lr-legend-visibility-change', () => events.push('change'));
  el.addEventListener('click', () => {
    el.datasets = [{ label: 'Trains', data: [1, 2] }];
  }, { capture: true, once: true });
  buttons()[0]!.click();
  await el.updateComplete;
  expect(events).to.deep.equal([]);
  expect(el.hiddenDatasets).to.equal(undefined);
  expect(buttons().length).to.equal(1);
  buttons()[0]!.click();
  await el.updateComplete;
  expect(events).to.deep.equal(['request', 'change']);
  expect(el.hiddenDatasets).to.deep.equal([0]);
});

it('renders timeComparison bands with data-encoding="band", dashed swatches, legend: false omission, and legendGroup collapsing', async () => {
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart
    type="line"
    with-legend
    style="width:360px"
    .labels=${['T1', 'T2']}
    .datasets=${[
      { label: 'Actual', data: [4, 6], dash: true },
      { label: 'Helper', data: [2, 3], legend: false },
      { label: 'Run 1', data: [1, 2], legendGroup: 'Runs' },
      { label: 'Run 2', data: [3, 5], legendGroup: 'Runs' },
    ]}
  ></lr-lite-chart>`);
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="line"]').length === 4);
  const root = el.shadowRoot!;
  const items = () => [...root.querySelectorAll<HTMLButtonElement>('button[part~="legend-item"]')];
  expect(items().map((btn) => btn.textContent?.trim())).to.deep.equal(['Actual', 'Runs']);
  const firstSwatch = items()[0]!.querySelector('[part="legend-swatch"]')!;
  expect(firstSwatch.getAttribute('data-dash')).to.equal('6 4');
  // Clicking the grouped entry hides both member series together.
  items()[1]!.click();
  await el.updateComplete;
  expect(el.hiddenDatasets).to.deep.equal([2, 3]);
  expect(root.querySelectorAll('[part="line"]').length).to.equal(2);

  // Prepared timeComparison bands appear in with-legend with data-encoding="band".
  const prepared = {
    kind: 'series' as const,
    revision: 'legend-bands',
    getPoint: () => null,
    series: [
      { id: 'lo', label: 'P10', counts: { sourceCount: 2, validCount: 2, invalidCount: 0 }, xDomain: { min: 0, max: 1000 }, yDomain: { min: 1, max: 2 },
        samples: [{ x: 0, y: 1, sourceIndex: 0, breakBefore: true }, { x: 1000, y: 2, sourceIndex: 1, breakBefore: false }] },
      { id: 'hi', label: 'P90', counts: { sourceCount: 2, validCount: 2, invalidCount: 0 }, xDomain: { min: 0, max: 1000 }, yDomain: { min: 8, max: 9 },
        samples: [{ x: 0, y: 8, sourceIndex: 0, breakBefore: true }, { x: 1000, y: 9, sourceIndex: 1, breakBefore: false }] },
      { id: 'med', label: 'Median', counts: { sourceCount: 2, validCount: 2, invalidCount: 0 }, xDomain: { min: 0, max: 1000 }, yDomain: { min: 4, max: 5 },
        samples: [{ x: 0, y: 4, sourceIndex: 0, breakBefore: true }, { x: 1000, y: 5, sourceIndex: 1, breakBefore: false }] },
    ],
  };
  const cmp = await fixture<LyraLiteChart>(html`<lr-lite-chart
    type="line"
    time-axis="hour"
    with-legend
    style="width:400px"
    .preparedData=${prepared}
    .timeComparison=${{
      series: { lo: { boundOnly: true }, hi: { boundOnly: true }, med: { dash: [8, 4] } },
      bands: [
        { lower: 'lo', upper: 'hi', label: 'P10–P90', opacity: 0.3, legend: true },
        { lower: 'lo', upper: 'hi', label: 'Background range', opacity: 0.1 },
        { lower: 'lo', upper: 'hi', label: ' ', legend: true },
        { lower: 'lo', upper: 'gone', label: 'Unknown bound', legend: true },
      ],
    }}
  ></lr-lite-chart>`);
  await waitUntil(() => cmp.shadowRoot!.querySelector('[part="time-band"]') !== null);
  const bandSwatches = [...cmp.shadowRoot!.querySelectorAll('[part="legend-swatch"][data-encoding="band"]')];
  expect(bandSwatches).to.have.length(1);
  expect(bandSwatches[0]!.closest('[part~="legend-item"]')?.textContent?.trim()).to.equal('P10–P90');
  const medSwatch = cmp.shadowRoot!.querySelector('button[part~="legend-item"] [part="legend-swatch"]');
  expect(medSwatch?.getAttribute('data-dash')).to.equal('8 4');
});

it('reuses whole-series legend totals across overview windows and refreshes changed columns', () => {
  const reads = { flights: 0, walks: 0 };
  const column = (name: keyof typeof reads, values: number[]) => new Proxy(Object.freeze(values), {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/.test(key)) reads[name]++;
      return Reflect.get(target, key, receiver);
    },
  });
  const live = new Float64Array([1, 2, 3, 4]);
  // Supply the already admitted columns directly so the counter sees only the legend's reads.
  class LegendModel extends LiteChartModel {
    columns: LyraLiteChartSeries[] = [
      { label: 'Flights', data: column('flights', [2, 4, 6, 8]) },
      { label: 'Walks', data: column('walks', [1, 1, 1, 1]) },
      { label: 'Runs', data: live },
    ];
    override get datasets() { return this.columns; }
  }
  const host = document.createElement('lr-lite-chart');
  host.type = 'line';
  host.withOverview = true;
  const model = new LegendModel(host, {
    locale: () => 'en', direction: () => 'ltr', localize: key => key, width: () => 400,
  });
  const root = document.createElement('div');
  const showWindow = (startIndex: number) => {
    host.xRange = { startIndex, endIndex: startIndex + 1 };
    const { legendIndexes, rowIndexes } = model.recordSample();
    expect(rowIndexes).to.deep.equal([startIndex, startIndex + 1]);
    reads.flights = reads.walks = 0;
    render(renderLiteChartLegend(host, model, {
      direction: 'ltr', locale: 'en', legendDisplay: 'value', marks: [], legendIndexes,
      focusMark: () => {}, toggleDatasets: () => {}, localize: key => key,
    }), root);
    return [...root.querySelectorAll('[part="legend-text"]')].map(node => node.textContent);
  };
  expect(showWindow(0)).to.deep.equal(['20', '4', '10']);
  expect(reads).to.deep.equal({ flights: 4, walks: 4 });
  live[0] = 9;
  expect(showWindow(1)).to.deep.equal(['20', '4', '18']);
  expect(reads).to.deep.equal({ flights: 0, walks: 0 });
  model.columns = [{ label: 'Flights', data: column('flights', [3, 4, 6, 8]) }, ...model.columns.slice(1)];
  expect(showWindow(2)).to.deep.equal(['21', '4', '18']);
  expect(reads).to.deep.equal({ flights: 4, walks: 0 });
});

it('totals the plotted points of a scatter series', async () => {
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="scatter" with-legend legend-display="value" style="width:400px"
    .datasets=${[{ label: 'Runs', data: [], points: [{ x: 1, y: 4 }, { x: 2, y: 6 }] }]}></lr-lite-chart>`);
  await waitUntil(() => !!el.shadowRoot!.querySelector('[part~="legend-item"]'));
  expect(el.shadowRoot!.querySelector('[part~="legend-item"]')!.textContent!.trim()).to.equal('Runs10');
});

it('keeps the band of two visible series when a third is hidden, in the plot and in the legend', async () => {
  const preparedData = {
    kind: 'series' as const, revision: 'three', getPoint: () => null,
    series: ['a', 'b', 'c'].map((id, y) => ({
      id, label: id, counts: { sourceCount: 2, validCount: 2, invalidCount: 0 }, xDomain: { min: 0, max: 1000 }, yDomain: { min: y, max: y + 1 },
      samples: [0, 1].map(i => ({ x: i * 1000, y: y + i, sourceIndex: i, breakBefore: i === 0 })),
    })),
  };
  const bands = [['a', 'b'], ['a', 'c'], ['b', 'c']].map(([lower, upper]) => ({ lower: lower!, upper: upper!, label: `${lower}–${upper}`, legend: true }));
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" time-axis="hour" with-legend style="width:400px"
    .preparedData=${preparedData} .timeComparison=${{ bands }}></lr-lite-chart>`);
  const shown = () => ['path[part="time-band"]', '[data-legend-band]'].map(selector =>
    [...el.shadowRoot!.querySelectorAll(selector)].map(node => node.getAttribute('aria-label') ?? node.textContent!.trim()));
  await waitUntil(() => shown()[0]!.length === 3);
  el.hiddenDatasets = [0];
  await el.updateComplete;
  expect(shown()).to.deep.equal([['b–c'], ['b–c']]);
});
