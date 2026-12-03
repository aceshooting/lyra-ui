import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../../translations/de/charts.js';
import '../../../translations/de/shared.js';
import '../../lr-chart.js';
import '../../lr-lite-chart.js';
import { prepareLyraSeriesData } from '../../../utilities/data-preparation.js';

async function series(dates = ['2024-01-01', '2024-01-03', '2024-03-01']) {
  const values = dates.map((date, index) => ({ x: Date.parse(date), y: 3 + index }));
  return prepareLyraSeriesData([{ id: 'samples', label: 'Samples', input: {
    count: values.length, revision: 'r', read: (start, count) => values.slice(start, start + count),
  } }]);
}

it('positions irregular samples by elapsed time and draws opt-in localized UTC month boundaries', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line" locale="de"
    style="width: 650px" .preparedData=${await series()}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const ticks = () => [...root.querySelectorAll('text[data-axis="x"]')];
  await waitUntil(() => root.querySelectorAll('[part="point"]').length === 3);
  expect(ticks().length).to.equal(0);
  chart.timeAxis = 'month';
  await waitUntil(() => ticks().length === 3);
  const x = (elements: Element[], key: string) => elements.map(element => Number(element.getAttribute(key)));
  const [a, b, c] = x([...root.querySelectorAll('[part="point"]')], 'cx') as [number, number, number];
  expect((b - a) / (c - a)).to.be.closeTo(2 / 60, 0.00001);
  const [jan, feb, mar] = x(ticks(), 'x') as [number, number, number];
  expect((feb - jan) / (mar - jan)).to.be.closeTo(31 / 60, 0.00001);
  expect(ticks()[1]!.textContent).to.equal(new Intl.DateTimeFormat('de', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(2024, 1)));
});

it('positions unordered samples on the same UTC domain as the boundary ticks', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line" time-axis="month"
    style="width: 650px" .preparedData=${await series(['2024-03-01', '2024-01-01', '2024-01-03'])}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  await waitUntil(() => root.querySelectorAll('text[data-axis="x"]').length === 3);
  const x = (selector: string, attribute: string) => [...root.querySelectorAll(selector)].map(el => Number(el.getAttribute(attribute)));
  const [march, january, third] = x('[part="point"]', 'cx') as [number, number, number];
  const boundaries = x('text[data-axis="x"]', 'x');
  expect(january).to.equal(boundaries[0]);
  expect(march).to.equal(boundaries[2]);
  expect((third - january) / (march - january)).to.be.closeTo(2 / 60, 0.00001);
});

it('styles resting and selected points independently of the hit circle', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line"
    .labels=${['A', 'B']} .datasets=${[{ label: 'Samples', data: [1, 2] }]}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  await waitUntil(() => root.querySelector('[part="point"]') !== null);
  const point = root.querySelector<SVGCircleElement>('[part="point"]')!;
  const hit = root.querySelector('[data-mark-hit-target="point"]')!;
  const radius = getComputedStyle(hit).r;
  expect(getComputedStyle(point).r).to.equal('4px');
  chart.style.setProperty('--lr-lite-chart-point-radius', '2px');
  chart.style.setProperty('--lr-lite-chart-point-active-radius', '7px');
  expect(getComputedStyle(point).r).to.equal('2px');
  try {
    await hoverUntilMatched(hit.parentElement!, 'hover the line mark and its hit target');
    await waitUntil(() => getComputedStyle(point).r === '7px');
    expect(getComputedStyle(hit).r).to.equal(radius);
  } finally {
    await resetMouse();
  }
  await waitUntil(() => getComputedStyle(point).r === '2px');
  await focusByKeyboard(point);
  await waitUntil(() => root.activeElement === point && getComputedStyle(point).r === '7px');
  expect(getComputedStyle(hit).r).to.equal(radius);
  await focusByKeyboard(root.querySelectorAll<SVGCircleElement>('[part="point"]')[1]!);
  expect(getComputedStyle(point).r).to.equal('2px');
  chart.selectedIndices = [0];
  await chart.updateComplete;
  expect(getComputedStyle(root.querySelector('[part="point"]')!).r).to.equal('7px');
  expect(getComputedStyle(hit).r).to.equal(radius);
});

it('formats prepared extrema on the spoken surface and preserves counts', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-chart']>(html`<lr-chart type="line" .preparedData=${await series()}
    .valueFormatter=${(value: number) => `${value} kg`}></lr-chart>`);
  const summary = () => chart.shadowRoot!.querySelector('[part="description"]')?.textContent ?? '';
  await waitUntil(() => summary().includes('3 kg') && summary().includes('5 kg'));
  expect(summary()).not.to.include('0 kg');
});

it('retains the accessible table when the chart peer is unavailable', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-chart']>(html`<lr-chart .labels=${['Sample']}
    .datasets=${[{ label: 'Mass', data: [7] }]}></lr-chart>`);
  await waitUntil(() => chart.shadowRoot!.querySelector('table') !== null);
  Reflect.set(chart, 'loadFailed', true);
  await chart.updateComplete;
  const root = chart.shadowRoot!;
  expect(root.querySelector('[part="error"]')?.textContent).to.be.a('string');
  expect(root.querySelector('[part="data-table"]')?.hasAttribute('data-visually-hidden')).to.equal(false);
  expect(root.querySelector('table')!.textContent).to.include('7');
  const custom = document.createElement('table');
  custom.slot = 'data-table';
  chart.append(custom);
  await waitUntil(() => root.querySelector('table') === null);
  expect(root.querySelector<HTMLSlotElement>('slot[name="data-table"]')?.assignedElements().includes(custom)).to.equal(true);
});

it('formats prepared SVG extrema on the spoken surface', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line"
    .preparedData=${await series()}
    .formatter=${({ value, surface, statistic }: { value: number; surface: string; statistic?: string }) =>
      surface === 'spoken' && statistic ? `${statistic} ${value} kg` : undefined}></lr-lite-chart>`);
  const summary = () => chart.shadowRoot!.querySelector('[part="description"]')?.textContent ?? '';
  await waitUntil(() => summary().includes('min 3 kg') && summary().includes('max 5 kg'));
});

it('fits author-supplied center text inside the innermost doughnut ring', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-chart']>(html`<lr-chart type="doughnut" without-animation
    style="width: 320px" .labels=${['A', 'B']} .datasets=${[{ label: 'Outer', data: [1, 2] }, { label: 'Inner', data: [2, 1] }]}
    .config=${{ options: { cutout: '25%' } }}><span slot="center">${'Long center caption '.repeat(30)}</span></lr-chart>`);
  const center = () => chart.shadowRoot!.querySelector<HTMLElement>('[part="center"][data-fitted]');
  await waitUntil(() => center() !== null);
  const meta = chart.chart!.getDatasetMeta!(1) as unknown as { data: { innerRadius: number }[] };
  const radius = meta.data[0]!.innerRadius;
  const box = center()!.getBoundingClientRect();
  expect(box.width).to.be.greaterThan(0);
  expect(Math.hypot(box.width, box.height)).to.be.at.most(2 * radius + 1);
});

it('centers a single calendar boundary and mirrors the time axis in RTL', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart dir="rtl" type="line"
    time-axis="day" style="width: 650px" .preparedData=${await series(['2024-01-01'])}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const ticks = () => [...root.querySelectorAll('text[data-axis="x"]')];
  await waitUntil(() => ticks().length === 1);
  expect(ticks()[0]!.getAttribute('text-anchor')).to.equal('middle');
  expect(Number(ticks()[0]!.getAttribute('x'))).to.be.closeTo(Number(root.querySelector('[part="point"]')!.getAttribute('cx')), 0.001);
  chart.preparedData = await series(['2024-01-01', '2024-01-03']);
  await waitUntil(() => ticks().length === 3);
  const x = ticks().map(tick => Number(tick.getAttribute('x')));
  expect(x[0]!).to.be.greaterThan(x[1]!);
  expect(x[1]!).to.be.greaterThan(x[2]!);
});

it('retains finite observations outside the calendar range without rendering invalid date labels', async () => {
  const prepared = await prepareLyraSeriesData([{ id: 'outside', label: 'Outside calendar', input: {
    count: 2, revision: 'r', read: () => [{ x: 9e15, y: 1 }, { x: 9e15 + 10, y: 2 }],
  } }]);
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line"
    time-axis="hour" .preparedData=${prepared}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  await waitUntil(() => root.querySelectorAll('[part="point"]').length === 2);
  expect(root.querySelectorAll('text[data-axis="x"]').length).to.equal(0);
});

it('keeps the annotation accessible when the plotting area cannot fit one glyph', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line"
    layout="scroll" .barWidth=${1} .labels=${['A', 'B']} .datasets=${[{ label: 'Count', data: [1, 2] }]}
    .annotations=${[{ axis: 'y', value: 1, label: 'Target count' }]}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const annotation = () => root.querySelector('[part="annotation"]');
  await waitUntil(() => annotation()?.querySelector('text')?.getAttribute('visibility') === 'hidden');
  expect(annotation()!.getAttribute('aria-label')).to.equal('Target count');
  expect(annotation()!.querySelector('line') !== null).to.equal(true);
});

it('fills only overlapping continuous time ranges and reads independent nearest samples by pointer and keyboard', async () => {
  const sources = [
    { id: 'observed', points: [[0, 0], [4, 4], [10, 10]] },
    { id: 'lower', points: [[1, 1], [3, 1], [4, null], [5, 1], [9, 1]] },
    { id: 'upper', points: [[2, 8], [8, 8]] },
  ];
  const prepared = await prepareLyraSeriesData(sources.map(({ id, points }) => ({ id, label: id, input: {
    count: points.length, revision: 1, read: (start: number, count: number) => points.slice(start, start + count)
      .map(pair => ({ x: pair[0]! * 3_600_000, y: pair[1] ?? null })),
  } })));
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line" time-axis="hour" lang="en"
    style="width: 650px" .preparedData=${prepared}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const point = (index: number) => root.querySelector<SVGCircleElement>(`[part="point"][data-dataset-index="0"][data-index="${index}"]`)!;
  await waitUntil(() => !!point(2));
  expect(root.querySelectorAll('[part="time-band"], [part="time-readout"]').length).to.equal(0);
  chart.timeComparison = {
    series: { observed: { dash: [5, 2] }, upper: { tolerance: 3_600_000 } },
    bands: [{ lower: 'lower', upper: 'upper', label: 'Expected range', opacity: 0.3 }],
    format: (_time, rows) => rows.map(row => `${row.id}=${row.value ?? 'missing'}`).join(' '),
  };
  await chart.updateComplete;
  const band = root.querySelector<SVGPathElement>('[part="time-band"]')!;
  expect(band.getAttribute('aria-label')).to.equal('Expected range');
  expect(band.getAttribute('fill-opacity')).to.equal('0.3');
  const path = band.getAttribute('d')!;
  const starts = [...path.matchAll(/M([^,]+),/g)].map(match => Number(match[1]));
  const x = (index: number) => Number(point(index).getAttribute('cx'));
  expect(starts).to.have.length(2);
  expect((starts[0]! - x(0)) / (x(2) - x(0))).to.be.closeTo(0.2, 0.00001);
  expect((starts[1]! - x(0)) / (x(2) - x(0))).to.be.closeTo(0.5, 0.00001);
  expect(root.querySelector('[part="line"]')?.getAttribute('stroke-dasharray')).to.equal('5 2');
  const readout = root.querySelector<HTMLOutputElement>('[part="time-readout"]')!;
  try {
    await hoverUntilMatched(point(1).parentElement!, 'hover the middle observation');
    await waitUntil(() => readout.textContent?.includes('observed=4 lower=missing upper=missing') === true);
  } finally {
    await resetMouse();
  }
  await waitUntil(() => !readout.textContent);
  await focusByKeyboard(point(0));
  await waitUntil(() => readout.textContent?.includes('observed=0 lower=1 upper=missing') === true);
  expect(point(0).getAttribute('aria-describedby')).to.equal(readout.id);
  chart.timeComparison = { format: () => { throw new Error('Formatter unavailable'); } };
  await chart.updateComplete;
  await focusByKeyboard(point(2));
  const formattedTime = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(36_000_000);
  await waitUntil(() => readout.textContent?.includes(formattedTime) === true);
  chart.withoutTooltip = true;
  await chart.updateComplete;
  expect(root.querySelectorAll('[part="time-readout"]').length).to.equal(0);
});

it('draws boundOnly band edges as fill only, outside the legend, readout, name and keyboard order', async () => {
  const sources = [
    { id: 'median', points: [[0, 5], [5, 5], [10, 5]] },
    { id: 'p10', points: [[0, 2], [10, 2]] },
    { id: 'p90', points: [[0, 8], [10, 8]] },
  ];
  const prepared = await prepareLyraSeriesData(sources.map(({ id, points }) => ({ id, label: id, input: {
    count: points.length, revision: 1, read: (start: number, count: number) => points.slice(start, start + count)
      .map(pair => ({ x: pair[0]! * 3_600_000, y: pair[1]! })),
  } })));
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line" time-axis="hour" lang="en"
    with-legend style="width: 650px" .preparedData=${prepared}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const legend = () => [...root.querySelectorAll('[part~="legend-item"]')].map(item => item.textContent!.trim());
  await waitUntil(() => root.querySelectorAll('[part="line"]').length === 3);
  expect(legend()).to.deep.equal(['median', 'p10', 'p90']);
  await focusByKeyboard(root.querySelector<SVGCircleElement>('[part="point"][data-dataset-index="2"]')!);
  chart.timeComparison = {
    series: { p10: { boundOnly: true }, p90: { boundOnly: true, tolerance: 0 } },
    bands: [{ lower: 'p10', upper: 'p90', label: 'Population range' }],
    format: (_time, rows) => rows.map(row => `${row.id}=${row.value ?? 'missing'}`).join(' '),
  };
  await chart.updateComplete;
  expect(root.querySelectorAll('[part="line"]').length).to.equal(1);
  const points = [...root.querySelectorAll<SVGCircleElement>('[part="point"]')];
  expect(root.activeElement?.getAttribute('data-dataset-index')).to.equal('0');
  expect(points.map(point => point.dataset['datasetIndex'])).to.deep.equal(['0', '0', '0']);
  expect(root.querySelectorAll('[data-mark-index]').length).to.equal(3);
  expect(root.querySelector('[part="time-band"]')?.getAttribute('aria-label')).to.equal('Population range');
  expect(legend()).to.deep.equal(['median']);
  expect(root.querySelector('svg')!.getAttribute('aria-label')).to.equal('median');
  // The bounds remain readable in the accessible data list.
  const items = [...root.querySelectorAll('[part="data-list"] li')].map(item => item.textContent ?? '');
  expect(items).to.have.length(7);
  expect(items.filter(item => item.includes('p10'))).to.have.length(2);
  const readout = root.querySelector<HTMLOutputElement>('[part="time-readout"]')!;
  await focusByKeyboard(points[1]!);
  await waitUntil(() => readout.textContent === 'median=5');
  // The same prepared values are ordinary series on a bar chart.
  chart.type = 'bar';
  await chart.updateComplete;
  expect(legend()).to.deep.equal(['median', 'p10', 'p90']);
  expect(root.querySelector('[part="time-band"]') === null).to.equal(true);
  chart.type = 'line';
  // Without a time axis the comparison is inactive and every series draws again.
  chart.timeAxis = undefined;
  await chart.updateComplete;
  expect(root.querySelectorAll('[part="line"]').length).to.equal(3);
  expect(legend()).to.deep.equal(['median', 'p10', 'p90']);
});

it('compares singleton observations in RTL, clears hidden ranges, and keeps missing series in the readout', async () => {
  const values = [[3], [8], []];
  const prepared = await prepareLyraSeriesData(values.map((data, index) => ({ id: String(index), label: `Series ${index}`, input: {
    count: data.length, revision: 1, read: (start: number, count: number) => data.slice(start, start + count)
      .map(y => ({ x: Date.UTC(2025, 0, 1), y })),
  } })));
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line" time-axis="day"
    dir="rtl" style="width: 650px" .preparedData=${prepared}></lr-lite-chart>`);
  chart.timeComparison = { series: { '0': { dash: true }, '1': { dash: [0, 0] } },
    bands: [{ lower: '0', upper: '1', label: 'Zero-width range' }, { lower: 'absent', upper: '1', label: 'Missing bound' }],
    format: (_time, rows) => rows.map(row => `${row.id}=${row.value ?? 'missing'}`).join(' ') };
  const root = chart.shadowRoot!;
  const points = () => [...root.querySelectorAll<SVGCircleElement>('[part="point"]')];
  const readout = () => root.querySelector('[part="time-readout"]')?.textContent ?? '';
  await waitUntil(() => points().length === 2);
  expect(points()[0]!.getAttribute('cx')).to.equal(points()[1]!.getAttribute('cx'));
  expect(root.querySelectorAll('[part="time-band"]').length).to.equal(0);
  expect(root.querySelectorAll('[part="line"]')[0]!.getAttribute('stroke-dasharray')).to.equal('6 4');
  expect(root.querySelectorAll('[part="line"]')[1]!.hasAttribute('stroke-dasharray')).to.equal(false);
  await focusByKeyboard(points()[0]!);
  await waitUntil(() => readout() === '0=3 1=8 2=missing');
  chart.hiddenDatasets = [0];
  await waitUntil(() => points().length === 1);
  await focusByKeyboard(points()[0]!);
  await waitUntil(() => readout() === '1=8 2=missing');
  chart.timeAxis = undefined;
  await chart.updateComplete;
  expect(root.querySelectorAll('[part="time-readout"], [part="time-band"]').length).to.equal(0);
});

it('fits doughnut center content when a visible series has no arcs and releases the fit after all data is cleared', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-chart']>(html`<lr-chart type="doughnut" without-animation
    style="width: 320px" .labels=${['A', 'B']} .datasets=${[{ label: 'Empty', data: [] }, { label: 'Measured', data: [1, 2] }]}>
    <span slot="center">Measured</span></lr-chart>`);
  const center = () => chart.shadowRoot!.querySelector<HTMLElement>('[part="center"][data-fitted]');
  await waitUntil(() => center() !== null);
  const arc = chart.chart!.getDatasetMeta!(1) as unknown as { data: { innerRadius: number }[] };
  expect(center()!.getBoundingClientRect().width).to.be.within(1, arc.data[0]!.innerRadius * Math.SQRT2 + 1);
  chart.datasets = [{ label: 'Empty', data: [] }];
  chart.labels = [];
  await waitUntil(() => !center());
});
