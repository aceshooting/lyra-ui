import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import { prepareLyraCategoryData, prepareLyraSeriesData } from '../../../utilities/data-preparation.js';

async function manySeries(count: number) {
  return prepareLyraSeriesData(Array.from({ length: count }, (_, index) => {
    const values = [{ x: 0, y: index }, { x: 1, y: index + 1 }];
    return { id: `s${index}`, label: `Series ${index + 1}`, input: {
      count: values.length, revision: 'r', read: (start: number, length: number) => values.slice(start, start + length),
    } };
  }));
}

const strokes = (chart: HTMLElement) => [...chart.shadowRoot!.querySelectorAll('[part="line"]')].map(line => getComputedStyle(line).stroke);
const swatches = (chart: HTMLElement) => [...chart.shadowRoot!.querySelectorAll('[part~="legend-swatch"]')].map(swatch => getComputedStyle(swatch).backgroundColor);

it('cycles the eight palette colors from the ninth prepared series onward by default', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line" with-legend
    style="width: 640px" .preparedData=${await manySeries(10)}></lr-lite-chart>`);
  expect(chart.seriesColors).to.deep.equal([]);
  await waitUntil(() => strokes(chart).length === 10);
  const painted = strokes(chart);
  expect(new Set(painted.slice(0, 8)).size).to.equal(8);
  expect(painted[8]).to.equal(painted[0]);
  expect(painted[9]).to.equal(painted[1]);
});

it('paints prepared series from seriesColors keyed by ID, resolving var() and color-mix()', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line" with-legend
    style="width: 640px; --fleet: rgb(0, 128, 0)" .preparedData=${await manySeries(10)}></lr-lite-chart>`);
  await waitUntil(() => strokes(chart).length === 10);
  const defaults = strokes(chart);
  chart.seriesColors = [
    ['s8', 'var(--fleet)'],
    ['s9', 'color-mix(in srgb, rgb(255, 0, 0) 50%, rgb(0, 0, 255))'],
    ['s9', 'rgb(1, 2, 3)'],
    ['s0', 'url(#paint)'],
    ['missing', 'rgb(9, 9, 9)'],
  ];
  await waitUntil(() => strokes(chart)[8] === 'rgb(0, 128, 0)');
  const painted = strokes(chart);
  const mixed = document.createElement('span');
  mixed.style.color = 'color-mix(in srgb, rgb(255, 0, 0) 50%, rgb(0, 0, 255))';
  document.body.append(mixed);
  try {
    expect(painted[9]).to.equal(getComputedStyle(mixed).color);
  } finally {
    mixed.remove();
  }
  // An invalid paint server keeps the palette; unlisted series are untouched.
  expect(painted.slice(0, 8)).to.deep.equal(defaults.slice(0, 8));
  expect(swatches(chart)[8]).to.equal('rgb(0, 128, 0)');
  chart.seriesColors = [];
  await waitUntil(() => strokes(chart)[8] === defaults[8]);
});

it('colors a prepared category series by its series ID', async () => {
  const values = ['a', 'b', 'a'];
  const prepared = await prepareLyraCategoryData({ count: values.length, revision: 'r', read: (start, count) => values.slice(start, start + count) }, {
    categories: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], seriesId: 'visits', seriesLabel: 'Visits',
    aggregation: 'count', categoryOf: value => value,
  });
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="bar"
    .preparedData=${prepared} .seriesColors=${[['visits', 'rgb(200, 0, 0)']]}></lr-lite-chart>`);
  const fills = () => [...chart.shadowRoot!.querySelectorAll('[part~="bar"]')].map(bar => getComputedStyle(bar).fill);
  await waitUntil(() => fills().length === 2);
  expect(fills()).to.deep.equal(['rgb(200, 0, 0)', 'rgb(200, 0, 0)']);
});

it('leaves raw datasets on their own color', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="bar"
    .labels=${['A', 'B']} .datasets=${[{ label: 'Raw', data: [1, 2], color: 'rgb(10, 20, 30)' }]}
    .seriesColors=${[['Raw', 'rgb(200, 0, 0)']]}></lr-lite-chart>`);
  const fills = () => [...chart.shadowRoot!.querySelectorAll('[part~="bar"]')].map(bar => getComputedStyle(bar).fill);
  await waitUntil(() => fills().length === 2);
  expect(fills()).to.deep.equal(['rgb(10, 20, 30)', 'rgb(10, 20, 30)']);
});

it('renders twelve dense prepared series sized to the documented per-series budget', async () => {
  const series = Array.from({ length: 12 }, (_, index) => {
    const values = Array.from({ length: 400 }, (_, x) => ({ x, y: Math.sin(x / 20) + index }));
    return { id: `s${index}`, label: `Series ${index + 1}`, input: {
      count: values.length, revision: 'r', read: (start: number, length: number) => values.slice(start, start + length),
    } };
  });
  const prepared = await prepareLyraSeriesData(series, { maxPointsPerSeries: Math.floor(1000 / 12) - 2 });
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line"
    style="width: 640px" .preparedData=${prepared}></lr-lite-chart>`);
  await waitUntil(() => strokes(chart).length === 12);
});
