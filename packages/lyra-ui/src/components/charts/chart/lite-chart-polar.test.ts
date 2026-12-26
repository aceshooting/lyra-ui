import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { forcedColorsMatchMedia } from '../../../../test/chart-forced-colors-media.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import { liteChartParts } from './lite-chart-plot.js';
import type { LyraChartFormatterContext } from './chart-host.js';

// Grouped charts import this on first use; loading it here keeps a slow host out of the waits below.
before(async () => { await import('./chart-sync.js'); });

const slices = (chart: LyraLiteChart) => [...chart.shadowRoot!.querySelectorAll<SVGPathElement>('[part="slice"]')];
const series = [{ label: 'Share', data: [2, 0, null, -1, Infinity, 6], colors: ['tomato'] }];
const labels = ['North', 'Zero', 'Missing', 'Negative', 'Infinite', 'South'];

describe('lite-chart polar plots', () => {
  it('paints category shares clockwise with a real doughnut hole, color key, center slot and full table', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="doughnut" with-legend with-data-table
      .labels=${labels} .datasets=${series} .selectedIndices=${[5]}><span slot="center">8 items</span></lr-lite-chart>`);
    await waitUntil(() => slices(el).length === 2);
    const [north, south] = slices(el);
    const root = el.shadowRoot!;
    const box = root.querySelector('svg')!.viewBox.baseVal;
    const center = new DOMPoint(box.width / 2, box.height / 2);
    const radius = Math.min(box.width, box.height) / 2;
    const sample = new DOMPoint(center.x + radius / 2, center.y - radius / 2);
    expect(north!.isPointInFill(center)).to.equal(false);
    expect(north!.isPointInFill(sample)).to.equal(true);
    expect(south!.isPointInFill(sample)).to.equal(false);
    expect(getComputedStyle(north!).fill).to.equal('rgb(255, 99, 71)');
    expect(south!.getAttribute('fill')).to.include('--lr-chart-color-6');
    expect(south!.getAttribute('aria-pressed')).to.equal('true');
    expect(north!.querySelector('title')?.textContent).to.include('North');
    expect(root.querySelector<HTMLSlotElement>('slot[name="center"]')?.assignedElements()[0]?.textContent).to.equal('8 items');
    expect(root.querySelector('[part="legend"]')?.textContent).to.include('South');
    expect(root.querySelector('tbody')?.rows.length).to.equal(6);
    expect(root.querySelector('tbody')?.rows[1]?.cells[1]?.textContent?.trim()).to.equal('0');
    expect(root.querySelector('tbody')?.rows[3]?.cells[1]?.textContent?.trim()).to.equal('-1');
    expect(root.querySelectorAll('[part="axis-label"], [part="grid-line"]').length).to.equal(0);
    await expect(el).to.be.accessible();
    el.type = 'pie';
    await el.updateComplete;
    expect(slices(el)[0]!.isPointInFill(new DOMPoint(center.x + 1, center.y - 1))).to.equal(true);
  });

  it('handles extreme magnitudes, a full circle, and an empty or incompatible plot', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="pie" .labels=${['A', 'B']}
      .datasets=${[{ label: 'Share', data: [Number.MAX_VALUE, Number.MAX_VALUE] }]}></lr-lite-chart>`);
    await waitUntil(() => slices(el).length === 2);
    const [a, b] = slices(el);
    expect(a!.getBBox().width).to.be.closeTo(b!.getBBox().width, 0.001);
    el.datasets = [{ label: 'Share', data: [1, 1e-17] }];
    await el.updateComplete;
    expect(slices(el).map(slice => slice.getAttribute('data-index'))).to.deep.equal(['0', '1']);
    el.datasets = [{ label: 'Share', data: [Number.MIN_VALUE] }];
    await el.updateComplete;
    expect(slices(el)[0]!.getBBox().width).to.be.closeTo(slices(el)[0]!.getBBox().height, 0.001);
    el.strings = { noData: 'Nothing to plot' };
    el.datasets = [{ label: 'Share', data: [0, -5, NaN] }];
    await el.updateComplete;
    expect(slices(el).length).to.equal(0);
    expect(el.shadowRoot!.textContent).to.include('Nothing to plot');
    el.datasets = [...series, ...series];
    await el.updateComplete;
    expect(slices(el).length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('tbody tr:first-child td').length).to.equal(2);
    el.datasets = [];
    await el.updateComplete;
    expect(slices(el).length).to.equal(0);
  });

  it('retains a positive slice under a two-record budget and preserves sampled-out angular shares', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="pie" max-records="2" .labels=${['A', 'B', 'C']}
      .datasets=${[{ label: 'Part', data: [0, 10, 0] }]}></lr-lite-chart>`);
    await waitUntil(() => slices(el).length === 1);
    expect(slices(el)[0]!.getAttribute('data-index')).to.equal('1');
    expect(el.shadowRoot!.querySelector('tbody')!.rows.length).to.equal(2);
    el.datasets = [{ label: 'Part', data: [1, 98, 1] }];
    await el.updateComplete;
    const radius = el.shadowRoot!.querySelector('svg')!.viewBox.baseVal.height / 2;
    expect(slices(el).length).to.equal(2);
    expect(slices(el)[0]!.getBBox().width).to.be.lessThan(radius / 10);
    expect(slices(el)[1]!.getBBox().width).to.be.lessThan(radius / 10);
  });

  it('gives sampled legend entries their share of the whole series', async () => {
    for (const type of ['pie', 'doughnut'] as const) {
      const shares: (number | undefined)[] = [];
      const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type=${type} max-records="2" with-legend
        legend-display="percentage" .labels=${['A', 'B', 'C']}
        .datasets=${[{ label: 'Part', data: [1, 98, 1] }]}></lr-lite-chart>`);
      await waitUntil(() => slices(el).length === 2);
      const text = () => [...el.shadowRoot!.querySelectorAll('[part="legend-text"]')].map(node => node.textContent!.trim());
      expect(text()).to.deep.equal(['1%', '1%']);
      el.legendDisplay = 'value-percentage';
      el.formatter = ({ surface, percentage }) => { if (surface === 'legend') shares.push(percentage); return ''; };
      await el.updateComplete;
      expect(shares.map(share => Math.round(share! * 1000))).to.deep.equal([10, 10]);
      el.formatter = undefined;
      el.legendDisplay = 'percentage';
      el.maxRecords = 3;
      await el.updateComplete;
      expect(text()).to.deep.equal(['1%', '98%', '1%']);
    }
  });

  it('keeps explicit category colors on the retained rows of a rolling window', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="pie" .labels=${['A', 'B']}
      .datasets=${[{ label: 'Share', data: [2, 3], color: 'green', colors: ['red', 'blue'] }]}></lr-lite-chart>`);
    await waitUntil(() => slices(el).length === 2);
    el.appendData('C', [1], 2);
    await el.updateComplete;
    expect(el.labels).to.deep.equal(['B', 'C']);
    expect(slices(el).map(slice => getComputedStyle(slice).fill)).to.deep.equal(['rgb(0, 0, 255)', 'rgb(0, 128, 0)']);
  });

  it('roves by category in RTL and publishes the original source index on keyboard activation', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart dir="rtl" type="doughnut" .labels=${labels}
      .datasets=${series} .pointText=${(label: string) => `Share of ${label}`}></lr-lite-chart>`);
    await waitUntil(() => slices(el).length === 2);
    await focusByKeyboard(slices(el)[0]!);
    await sendKeys({ press: 'ArrowLeft' });
    await waitUntil(() => el.shadowRoot!.activeElement === slices(el)[1]);
    expect(slices(el)[1]!.getAttribute('aria-label')).to.equal('Share of South');
    const details: unknown[] = [];
    el.addEventListener('lr-datum-activate', event => details.push((event as CustomEvent).detail));
    await sendKeys({ press: 'Enter' });
    expect(details).to.deep.equal([{ kind: 'slice', datasetIndex: 0, index: 5, label: 'South', value: 6 }]);
    el.type = 'bar';
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-index')).to.equal('5');
    expect(el.shadowRoot!.querySelectorAll('[part="slice"], [part="center"]').length).to.equal(0);
  });

  it('uses prepared category identity, matches a Cartesian peer and textures slices in forced colors', async () => {
    const previous = window.matchMedia;
    window.matchMedia = forcedColorsMatchMedia(previous);
    try {
      const host = await fixture(html`<div>
        <lr-lite-chart type="pie" sync-group="parts" with-legend .preparedData=${{
          kind: 'categories', revision: 'r2', aggregation: 'sum',
          categories: [{ id: 'a', label: 'North' }, { id: 'b', label: 'South' }],
          counts: { sourceCount: 2, validCount: 2, invalidCount: 0 }, categoryCounts: [1, 1],
          series: [{ id: 'share', label: 'Share', values: [1, 2] }],
        }}></lr-lite-chart>
        <lr-lite-chart sync-group="parts" .labels=${['South']} .datasets=${[{ label: 'Peer', data: [9] }]}></lr-lite-chart>
      </div>`);
      const [pie, bar] = host.querySelectorAll<LyraLiteChart>('lr-lite-chart');
      await waitUntil(() => slices(pie!).length === 2 && !!bar!.shadowRoot!.querySelector('[part="bar"]') &&
        !slices(pie!)[0]!.querySelector('title'));
      expect(pie!.shadowRoot!.querySelectorAll('pattern').length).to.equal(2);
      expect(slices(pie!).every(slice => slice.getAttribute('fill')?.startsWith('url(#'))).to.equal(true);
      const target = slices(pie!)[1]!;
      target.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
      await waitUntil(() => bar!.shadowRoot!.querySelector('[part="sync-tooltip"]')?.textContent?.includes('Peer') === true);
      const details: unknown[] = [];
      pie!.addEventListener('lr-source-category-select', event => details.push((event as CustomEvent).detail));
      target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(details).to.deep.equal([{ revision: 'r2', categoryId: 'b', seriesId: 'share', value: 2, observationCount: 1 }]);
      pie!.preparedData = null;
      pie!.labels = ['South'];
      pie!.datasets = [{ label: 'Parts', data: [1], color: 'gold', colors: ['red'] }];
      await pie!.updateComplete;
      const pattern = pie!.shadowRoot!.querySelector('pattern rect')!;
      const swatch = pie!.shadowRoot!.querySelector('[part="legend-swatch"]')!;
      expect(getComputedStyle(pattern).fill).to.equal(getComputedStyle(swatch).backgroundColor);
      expect(getComputedStyle(swatch).backgroundColor).not.to.equal('rgb(255, 0, 0)');
      bar!.shadowRoot!.querySelector('[part="bar"]')!.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
      await waitUntil(() => pie!.shadowRoot!.querySelector('[part="sync-tooltip"]')?.textContent?.includes('Parts') === true);
    } finally {
      window.matchMedia = previous;
    }
  });
});

it('names unlabeled slices and drops a queued legend focus when their data disappears', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="doughnut" with-legend
    .strings=${{ chartSeriesLabel: 'Unspecified count' }} .labels=${['', 'Other']}
    .datasets=${[{ label: '', data: [4, 8] }]}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const items = () => [...root.querySelectorAll<HTMLButtonElement>('[part="legend-item"]')];
  await waitUntil(() => slices(chart).length === 2);
  expect(items().map(item => item.textContent?.trim())).to.deep.equal(['1', 'Other']);
  expect(slices(chart)[0]!.getAttribute('aria-label')).to.include('Unspecified count');

  await focusByKeyboard(items()[0]!);
  items()[0]!.click();
  chart.datasets = [];
  await chart.updateComplete;
  expect(slices(chart)).to.have.length(0);
  expect(items()).to.have.length(0);
  expect(root.activeElement?.matches('[part="slice"], [part="legend-item"]') ?? false).to.equal(false);

  chart.datasets = [{ label: 'Count', data: [4, 8] }];
  await waitUntil(() => items().length === 2);
  items()[1]!.click();
  await waitUntil(() => root.activeElement === slices(chart)[1]);
  expect(slices(chart)[1]!.getAttribute('tabindex')).to.equal('0');
});

it('supports formatter, legendText, part="legend-text", and legend-display in polar legends', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart
    type="doughnut"
    locale="en-US"
    with-legend
    .labels=${['Alpha', 'Beta']}
    .datasets=${[{ label: 'Share', data: [25, 75] }]}
  ></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  await waitUntil(() => slices(chart).length === 2);
  const details = () => [...root.querySelectorAll('[part="legend-text"]')].map((n) => n.textContent?.trim());

  expect(details()).to.deep.equal([]);

  chart.legendDisplay = 'percentage';
  await chart.updateComplete;
  expect(details()).to.deep.equal(['25%', '75%']);

  chart.legendDisplay = 'value-percentage';
  await chart.updateComplete;
  expect(details()).to.deep.equal(['25 (25%)', '75 (75%)']);

  chart.strings = { chartValuePercentageLabel: '{label}：{value}［{percentage}］' };
  await chart.updateComplete;
  expect(details()).to.deep.equal(['25［25%］', '75［75%］']);
  chart.strings = { chartValuePercentageLabel: '{percentage} of all: {value} for {label}' };
  await chart.updateComplete;
  expect([...root.querySelectorAll('[part="legend-item"]')].map(item => item.textContent!.trim()))
    .to.deep.equal(['25% of all: 25 for Alpha', '75% of all: 75 for Beta']);
  chart.strings = {};

  chart.legendDisplay = 'value';
  chart.legendText = (label, idx) => `${label}#${idx}`;
  await chart.updateComplete;
  expect(details()).to.deep.equal(['Alpha#0', 'Beta#1']);

  const seen: Array<{ surface: string; percentage?: number; index?: number }> = [];
  chart.formatter = (ctx) => {
    seen.push({ surface: ctx.surface, percentage: ctx.percentage, index: ctx.index });
    return `${ctx.value} pts`;
  };
  await chart.updateComplete;
  expect(details()).to.deep.equal(['25 pts', '75 pts']);
  const legendCalls = seen.filter((c) => c.surface === 'legend');
  expect(legendCalls.map((c) => c.percentage)).to.deep.equal([0.25, 0.75]);

  chart.legendDisplay = 'label';
  await chart.updateComplete;
  expect(details()).to.deep.equal([]);
});

it('gives a formatter the share of a slice on the plot, in the table and in the spoken text', async () => {
  const seen = new Map<string, Array<number | undefined>>();
  const formatter = ({ surface, value, percentage }: LyraChartFormatterContext): string => {
    seen.set(surface, [...(seen.get(surface) ?? []), percentage]);
    return `${value} (${percentage})`;
  };
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="pie" with-legend legend-display="percentage" .labels=${['A', 'B', 'C']} .formatter=${formatter}
    .datasets=${[{ label: 'Share', data: [1, 3, -4] }]}></lr-lite-chart>`);
  await waitUntil(() => slices(el).length === 2);
  expect([...el.shadowRoot!.querySelector('tbody')!.rows].map(row => row.cells[1]!.textContent!.replace(/[\u2066-\u2069]/gu, '').trim()))
    .to.deep.equal(['1 (0.25)', '3 (0.75)', '-4 (0)']);
  expect(slices(el)[0]!.querySelector('title')?.textContent).to.include('0.25');
  expect(slices(el)[1]!.querySelector('title')?.textContent).to.include('0.75');
  expect([...el.shadowRoot!.querySelectorAll('[part="legend-text"]')].map(n => n.textContent!.trim()))
    .to.deep.equal(['25%', '75%']);
  await focusByKeyboard(slices(el)[0]!);
  await waitUntil(() => seen.get('spoken')?.includes(0.25));
  seen.clear();
  el.type = 'bar';
  await el.updateComplete;
  expect([...seen.values()].flat().every(share => share === undefined), 'no share without slices').to.equal(true);
});

it('aligns sliceShare percentages with positive-only pie and doughnut plot and legend shares across edge inputs', async () => {
  const seen = new Map<string, Array<number | undefined>>();
  const formatter = ({ surface, percentage }: LyraChartFormatterContext): string => {
    seen.set(surface, [...(seen.get(surface) ?? []), percentage]);
    return `${Math.round((percentage ?? 0) * 100)}%`;
  };
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="doughnut" with-legend legend-display="value-percentage"
    .labels=${['Pos1', 'Pos2', 'Neg', 'Zero']}
    .formatter=${formatter}
    .datasets=${[{ label: 'Share', data: [50, 50, -100, 0] }]}></lr-lite-chart>`);
  await waitUntil(() => slices(el).length === 2);
  const tableCells = [...el.shadowRoot!.querySelector('tbody')!.rows].map(
    (row) => row.cells[1]!.textContent!.replace(/[\u2066-\u2069]/gu, '').trim(),
  );
  expect(tableCells).to.deep.equal(['50%', '50%', '0%', '0%']);
  expect([...el.shadowRoot!.querySelectorAll('[part="legend-text"]')].map((n) => n.textContent!.trim()))
    .to.deep.equal(['50% (50%)', '50% (50%)']);
  expect(slices(el)[0]!.querySelector('title')?.textContent).to.include('50%');
  expect(slices(el)[1]!.querySelector('title')?.textContent).to.include('50%');

  // Extreme finite positive values scale without overflowing, while negative entries still contribute 0.
  seen.clear();
  el.labels = ['Big1', 'Big2', 'NegBig'];
  el.datasets = [{ label: 'Huge', data: [1e308, 1e308, -1e308] }];
  await el.updateComplete;
  await waitUntil(() => slices(el).length === 2);
  const hugeCells = [...el.shadowRoot!.querySelector('tbody')!.rows].map(
    (row) => row.cells[1]!.textContent!.replace(/[\u2066-\u2069]/gu, '').trim(),
  );
  expect(hugeCells).to.deep.equal(['50%', '50%', '0%']);

  // All-non-positive data yields 0% rather than NaN.
  el.labels = ['Neg1', 'Zero'];
  el.datasets = [{ label: 'None', data: [-10, 0] }];
  await el.updateComplete;
  const noneCells = [...el.shadowRoot!.querySelector('tbody')!.rows].map(
    (row) => row.cells[1]!.textContent!.replace(/[\u2066-\u2069]/gu, '').trim(),
  );
  expect(noneCells).to.deep.equal(['0%', '0%']);
});

it('computes LiteChartModel.sliceShare directly from finite positive values only', async () => {
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="pie"
    .labels=${['A', 'B', 'C', 'D', 'E', 'F']}
    .datasets=${[{ label: 'Mix', data: [1, 3, -4, 0, Number.NaN, Number.POSITIVE_INFINITY] }]}></lr-lite-chart>`);
  await el.updateComplete;
  const model = (el as unknown as {
    model: { sliceShare(datasetIndex: number, value: number): { percentage: number } | undefined };
  }).model;
  expect(model.sliceShare(0, 1)).to.deep.equal({ percentage: 0.25 });
  expect(model.sliceShare(0, 3)).to.deep.equal({ percentage: 0.75 });
  expect(model.sliceShare(0, -4)).to.deep.equal({ percentage: 0 });
  expect(model.sliceShare(0, 0)).to.deep.equal({ percentage: 0 });
  expect(model.sliceShare(0, Number.NaN)).to.deep.equal({ percentage: 0 });
  expect(model.sliceShare(0, Number.POSITIVE_INFINITY)).to.deep.equal({ percentage: 0 });

  el.labels = ['Big1', 'Big2', 'NegBig'];
  el.datasets = [{ label: 'Huge', data: [1e308, 1e308, -1e308] }];
  await el.updateComplete;
  expect(model.sliceShare(0, 1e308)).to.deep.equal({ percentage: 0.5 });
  expect(model.sliceShare(0, -1e308)).to.deep.equal({ percentage: 0 });

  el.labels = ['Neg', 'Zero'];
  el.datasets = [{ label: 'Empty', data: [-5, 0] }];
  await el.updateComplete;
  expect(model.sliceShare(0, -5)).to.deep.equal({ percentage: 0 });
  expect(model.sliceShare(0, 5)).to.deep.equal({ percentage: 0 });

  el.type = 'bar';
  await el.updateComplete;
  expect(model.sliceShare(0, 1)).to.equal(undefined);
});

const failures = [
  { part: 'polar', type: 'pie', drawn: 'slice', message: 'Chart rendering is unavailable.' },
  { part: 'scatter', type: 'scatter', drawn: 'point', message: 'Chart rendering is unavailable.' },
  { part: 'categoryBands', type: 'bar', drawn: 'category-gap', missing: ['A'],
    message: 'Chart annotations are unavailable, but the core chart remains available.' },
  { part: 'categoryBands', type: 'line', drawn: 'category-band', bands: [{ start: 0, end: 1, label: 'Survey' }],
    message: 'Chart annotations are unavailable, but the core chart remains available.' },
  { part: 'annotations', type: 'bar', drawn: 'annotation', annotations: [{ axis: 'y', value: 2, label: 'Limit' }],
    message: 'Chart annotations are unavailable, but the core chart remains available.' },
] as const;

for (const failure of failures) {
  it(`names what a ${failure.type} chart lacks while its ${failure.part} code cannot load, and draws it after a retry (${failure.drawn})`, async () => {
    const loader = liteChartParts[failure.part] as unknown as {
      importer: () => Promise<unknown>; pending: Promise<unknown> | undefined; loaded: unknown;
    };
    const { importer, pending, loaded } = loader;
    let attempts = 0;
    loader.pending = loader.loaded = undefined;
    loader.importer = () => { attempts++; return Promise.reject(new Error('offline')); };
    try {
      const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type=${failure.type} with-data-table
        .labels=${['A', 'B']} .datasets=${[{ label: 'Share', data: 'missing' in failure ? [null, 3] : [1, 3] }]}
        .missingCategories=${'missing' in failure ? failure.missing : []}
        .categoryBands=${'bands' in failure ? failure.bands : []}
        .annotations=${'annotations' in failure ? failure.annotations : []}></lr-lite-chart>`);
      const root = el.shadowRoot!;
      const errors = () => [...root.querySelectorAll('[part~="error"]')].map(error => error.textContent);
      const drawn = () => root.querySelectorAll(`[part="${failure.drawn}"]`).length;
      await waitUntil(() => errors().length > 0, 'message shown');
      expect(errors()).to.deep.equal([failure.message]);
      expect(drawn()).to.equal(0);
      await waitUntil(
        () => [...document.querySelectorAll('[aria-live="assertive"], [role="alert"]')].some(sink => sink.textContent?.includes(failure.message)),
        'failure announced',
      );
      // wait-reason: a retry loop would show as further attempts; its absence leaves no signal
      await new Promise(resolve => setTimeout(resolve, 50));
      // Each genuine update (a size report, for example) may retry once; showing the message does not.
      expect(attempts, 'a failure does not retry in a loop').to.be.lessThan(6);
      await expect(el).to.be.accessible();
      loader.importer = importer;
      el.requestUpdate();
      await waitUntil(() => drawn() > 0, 'drawn after a retry');
      expect(errors()).to.deep.equal([]);
    } finally {
      Object.assign(loader, { importer, pending, loaded });
    }
  });
}

it('settles when two plot parts fail one after the other, and draws both after a retry', async () => {
  type Loader = { importer: () => Promise<unknown>; pending: Promise<unknown> | undefined; loaded: unknown };
  const parts = [[liteChartParts.annotations, 10], [liteChartParts.categoryBands, 40]] as unknown as [Loader, number][];
  const originals = parts.map(([{ importer, pending, loaded }]) => ({ importer, pending, loaded }));
  let attempts = 0;
  for (const [loader, delay] of parts) {
    loader.pending = loader.loaded = undefined;
    loader.importer = () => {
      attempts++;
      return new Promise((_, reject) => { setTimeout(() => reject(new Error('offline')), delay); });
    };
  }
  try {
    const el = document.createElement('lr-lite-chart');
    Object.assign(el, {
      labels: ['A', 'B'], datasets: [{ label: 'Share', data: [1, 3] }],
      categoryBands: [{ start: 0, end: 1, label: 'Survey' }], annotations: [{ axis: 'y', value: 2, label: 'Limit' }],
    });
    (await fixture<HTMLDivElement>(html`<div></div>`)).append(el);
    const settled = () => Promise.race([
      el.updateComplete.then(() => true),
      // wait-reason: deadline for a promise that never resolves when the retries do not end
      new Promise<boolean>(resolve => { setTimeout(() => resolve(false), 3000); }),
    ]);
    expect(await settled(), 'updateComplete resolves').to.equal(true);
    // The first size report is a genuine update and may retry once.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    expect(await settled(), 'updateComplete resolves after the size report').to.equal(true);
    const settledAttempts = attempts;
    expect(settledAttempts).to.be.greaterThan(1);
    // wait-reason: proves that nothing is fetched again without an update
    await new Promise(resolve => setTimeout(resolve, 250));
    expect(attempts, 'no further attempt without an update').to.equal(settledAttempts);
    const drawn = (name: string) => el.shadowRoot!.querySelectorAll(`[part="${name}"]`).length;
    expect(el.shadowRoot!.querySelectorAll('[part~="error"]').length).to.equal(1);
    parts.forEach(([loader], index) => { loader.importer = originals[index]!.importer; });
    el.requestUpdate();
    await waitUntil(() => drawn('annotation') > 0 && drawn('category-band') > 0, 'both drawn after a retry');
    expect(el.shadowRoot!.querySelectorAll('[part~="error"]').length).to.equal(0);
  } finally {
    parts.forEach(([loader], index) => { Object.assign(loader, originals[index]); });
  }
});
