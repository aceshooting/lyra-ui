import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraPreparedSeriesData } from '../../../utilities/data-preparation.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';

function coordinate(node: Element, attribute: string): number {
  const value = node.getAttribute(attribute);
  expect(value, attribute).not.to.equal(null);
  const number = Number(value);
  expect(Number.isFinite(number), attribute).to.equal(true);
  return number;
}

const prepared: LyraPreparedSeriesData = {
  kind: 'series',
  revision: 'gapped',
  getPoint: () => null,
  series: [{
    id: 'samples',
    label: 'Measurements',
    counts: { sourceCount: 3, validCount: 2, invalidCount: 1 },
    xDomain: { min: 0, max: 100 },
    yDomain: { min: 10, max: 1000 },
    samples: [
      { x: 0, y: 10, sourceIndex: 0, breakBefore: true },
      { x: 100, y: 1000, sourceIndex: 2, breakBefore: true },
    ],
  }],
};

it('projects category guides at fractional positions and includes positive reference values on a logarithmic axis', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" scale-type="logarithmic"
    style="inline-size:560px;block-size:240px" .labels=${['Start', 'End']}
    .datasets=${[{ label: 'Readings', data: [10, 1000] }]}
    .annotations=${[
      { axis: 'x', value: 0.5, label: 'Midpoint' },
      { axis: 'x', from: -2, to: 0.5 },
      { axis: 'x', from: 2, to: 3, label: 'Outside' },
      { axis: 'y', from: -10, to: 2, label: 'Low range' },
      { axis: 'y', value: 1, label: 'Reference floor' },
      { axis: 'y', value: -1, label: 'Below logarithmic domain' },
    ]}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const guides = () => [...root.querySelectorAll('[part="annotation"]')];
  await waitUntil(() => guides().length === 4 && root.querySelectorAll('[part="point"]').length === 2);
  const [first, last] = [...root.querySelectorAll('[part="point"]')];
  const [midpoint, clipped, low, floor] = guides();
  expect(midpoint!.getAttribute('aria-label')).to.equal('Midpoint');
  expect(midpoint!.getAttribute('role')).to.equal('img');
  const line = midpoint!.querySelector('line')!;
  const x = coordinate(line, 'x1');
  expect(coordinate(line, 'x2')).to.equal(x);
  expect(x).to.be.closeTo((coordinate(first!, 'cx') + coordinate(last!, 'cx')) / 2, 0.01);
  expect(clipped!.getAttribute('aria-hidden')).to.equal('true');
  expect(clipped!.querySelectorAll('text')).to.have.length(0);
  const rect = clipped!.querySelector('rect')!;
  expect(coordinate(rect, 'x')).to.be.closeTo(coordinate(first!, 'cx'), 0.01);
  expect(coordinate(rect, 'x') + coordinate(rect, 'width')).to.be.closeTo(x, 0.01);
  const bottom = coordinate(line, 'y2');
  expect(low!.getAttribute('aria-label')).to.equal('Low range');
  const range = low!.querySelector('rect')!;
  expect(coordinate(range, 'height')).to.be.greaterThan(0);
  expect(coordinate(range, 'y') + coordinate(range, 'height')).to.be.closeTo(bottom, 0.01);
  // The axis floor is the decade below the smallest positive value (here the reference at 1), so
  // that reference sits a visible decade above the bottom and below the first reading at 10.
  const reference = coordinate(floor!.querySelector('line')!, 'y1');
  expect(reference).to.be.lessThan(bottom - 10);
  expect(coordinate(first!, 'cy')).to.be.lessThan(reference - 10);

  chart.preparedData = prepared;
  await chart.updateComplete;
  expect(guides().map(guide => guide.getAttribute('aria-label'))).to.deep.equal(['Low range', 'Reference floor']);
  chart.annotations = [];
  await chart.updateComplete;
  expect(guides()).to.have.length(0);
});

it('breaks a prepared line at an omitted source observation without inventing a visible gap position', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" null-style="gap-mark" with-data-table dir="rtl"
    style="inline-size:560px;block-size:240px" .preparedData=${prepared}
    .strings=${{ noData: 'Missing measurement' }}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const points = () => [...root.querySelectorAll('[part="point"]')];
  await waitUntil(() => points().length === 2);
  const [first, last] = points();
  expect(coordinate(first!, 'cx')).to.be.greaterThan(coordinate(last!, 'cx'));
  expect(root.querySelector('[part="line"]')?.getAttribute('d')).to.match(/^M[^ML]+M[^ML]+$/);
  expect(root.querySelectorAll('[part="gap-mark"]')).to.have.length(0);
  const items = [...root.querySelectorAll('[part="data-list"] li')].map(item => item.textContent?.trim());
  expect(items).to.have.length(2);
  expect(items.some(item => item?.includes('Missing measurement'))).to.equal(false);
});

it('keeps a missing category named in the table when every series is hidden', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart layout="scroll" with-legend with-data-table
    .labels=${['Observed', 'February']} .datasets=${[{ label: 'Visits', data: [4, null] }]}
    .missingCategories=${['February']} .strings=${{ noData: 'Unmeasured' }}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const missingRow = () => root.querySelectorAll<HTMLTableRowElement>('tbody tr')[1]!;
  const legend = root.querySelector<HTMLButtonElement>('[part~="legend-item"]')!;
  expect(missingRow().querySelector('th')?.textContent?.trim()).to.equal('February');
  expect(missingRow().querySelector('td')?.textContent?.trim()).to.equal('Unmeasured');

  legend.click();
  await chart.updateComplete;
  expect(legend.getAttribute('aria-pressed')).to.equal('false');
  expect(missingRow().cells).to.have.length(1);
  expect(missingRow().querySelector('th')?.textContent).to.include('February');
  expect(missingRow().querySelector('th')?.textContent).to.include('Unmeasured');

  legend.click();
  await chart.updateComplete;
  expect(legend.getAttribute('aria-pressed')).to.equal('true');
  expect(missingRow().cells).to.have.length(2);
  expect(missingRow().querySelector('td')?.textContent?.trim()).to.equal('Unmeasured');
});

it('draws x-grid lines at visible category centers when a custom bar origin extends beyond the plot', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart layout="scroll" grid="both" bar-width="48"
    .labels=${['Visible', 'Outside']} .datasets=${[{ label: 'Visits', data: [4, 8] }]}
    .barGapRatio=${0} .barX=${(index: number) => index === 0 ? 60 : 500}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const grid = () => [...root.querySelectorAll('[part="grid-line"][data-axis="x"]')];
  const bars = () => [...root.querySelectorAll('[part="bar"]')];
  const center = (bar: Element) => coordinate(bar, 'x') + coordinate(bar, 'width') / 2;

  expect(bars()).to.have.length(2);
  expect(grid()).to.have.length(1);
  expect(coordinate(grid()[0]!, 'x1')).to.be.closeTo(center(bars()[0]!), 0.01);
  expect(coordinate(grid()[0]!, 'x2')).to.be.closeTo(center(bars()[0]!), 0.01);

  chart.barX = undefined;
  await chart.updateComplete;
  expect(grid()).to.have.length(2);
  grid().forEach((line, index) => expect(coordinate(line, 'x1')).to.be.closeTo(center(bars()[index]!), 0.01));

  chart.axes = 'y';
  await chart.updateComplete;
  expect(grid()).to.have.length(0);
  expect(root.querySelectorAll('[part="grid-line"]').length).to.be.greaterThan(0);
});

it('retains the prepared series key when hidden and activates bars by source point', async () => {
  const alternate = {
    ...prepared,
    series: [...prepared.series, {
      ...prepared.series[0]!, id: 'alternate', label: 'Alternative',
    }],
  };
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart layout="scroll" type="bar" with-legend
    bar-interaction="category" grid="both" .preparedData=${alternate} .hiddenDatasets=${[0]}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const items = () => [...root.querySelectorAll<HTMLButtonElement>('[part~="legend-item"]')];
  expect(items().map(item => item.getAttribute('aria-pressed'))).to.deep.equal(['false', 'true']);
  expect(root.querySelectorAll('[part="grid-line"][data-axis="x"]')).to.have.length(0);

  const points: unknown[] = [];
  let categories = 0;
  chart.addEventListener('lr-source-point-select', event => points.push(event.detail));
  chart.addEventListener('lr-category-activate', () => { categories++; });
  const clickFirst = () => root.querySelector('[part="bar"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  clickFirst();
  expect(points[0]).to.deep.equal({ revision: 'gapped', seriesId: 'alternate', sourceIndex: 0, point: { x: 0, y: 10 } });
  items()[0]!.click();
  await chart.updateComplete;
  expect(items().map(item => item.getAttribute('aria-pressed'))).to.deep.equal(['true', 'true']);
  clickFirst();
  expect(points[1]).to.deep.equal({ revision: 'gapped', seriesId: 'samples', sourceIndex: 0, point: { x: 0, y: 10 } });
  expect(categories).to.equal(0);
});

it('preserves the ratio of square-root stack segments on both sides of zero', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart layout="scroll" stacked scale-type="sqrt"
    .labels=${['Gain', 'Loss']}
    .datasets=${[{ label: 'Smaller', data: [3, -3] }, { label: 'Larger', data: [9, -9] }]}></lr-lite-chart>`);
  const box = (row: number, series: number) => chart.shadowRoot!
    .querySelector<SVGRectElement>(`[part="bar"][data-index="${row}"][data-dataset-index="${series}"]`)!.getBBox();
  const gain = box(0, 0);
  const largerGain = box(0, 1);
  const loss = box(1, 0);
  const largerLoss = box(1, 1);
  expect(gain.height).to.be.greaterThan(0);
  expect(loss.height).to.be.greaterThan(0);
  expect(largerGain.height / gain.height).to.be.closeTo(3, 0.01);
  expect(largerLoss.height / loss.height).to.be.closeTo(3, 0.01);
  expect(largerGain.y + largerGain.height).to.be.closeTo(gain.y, 0.01);
  expect(loss.y + loss.height).to.be.closeTo(largerLoss.y, 0.01);
  expect(gain.y + gain.height).to.be.closeTo(loss.y, 0.01);
});

it('extends minBarHeight downward for negative non-stacked bars instead of crossing zero', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart layout="scroll" min-bar-height="12"
    .labels=${['Positive', 'Tiny Negative']}
    .datasets=${[{ label: 'Delta', data: [1000, -0.001] }]}></lr-lite-chart>`);
  const pos = chart.shadowRoot!.querySelector<SVGRectElement>('[part="bar"][data-index="0"]')!.getBBox();
  const neg = chart.shadowRoot!.querySelector<SVGRectElement>('[part="bar"][data-index="1"]')!.getBBox();
  const zeroY = pos.y + pos.height;
  expect(neg.y).to.be.closeTo(zeroY, 0.5);
  expect(neg.height).to.be.closeTo(12, 0.5);
  expect(neg.y + neg.height).to.be.greaterThan(zeroY + 11);
});

it('scopes logDomainFloor to the zoomed window so out-of-window values do not break logarithmic ticks', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable type="line" scale-type="logarithmic"
    style="inline-size:480px;block-size:240px"
    .labels=${['Out1', 'In1', 'In2', 'Out2']}
    .datasets=${[{ label: 'Signal', data: [1_000_000, 10, 100, 0.0001] }]}
    .xRange=${{ startIndex: 1, endIndex: 2 }}></lr-lite-chart>`);
  await waitUntil(() => chart.shadowRoot!.querySelectorAll('[part="point"]').length === 2);
  const yTicks = [...chart.shadowRoot!.querySelectorAll('[part="axis-label"][data-axis="y"]')].map(node => Number(node.textContent?.replace(/,/g, '')));
  expect(yTicks.some(tick => tick === 10)).to.equal(true);
  expect(yTicks.some(tick => tick === 100)).to.equal(true);
  expect(yTicks.every(tick => tick >= 1 && tick <= 100)).to.equal(true);
});

it('chooses a semantic table from tableSample missing categories even when width-thinned marks drop them', async () => {
  const labels = Array.from({ length: 60 }, (_, index) => `C${index}`);
  const data = labels.map((_, index) => (index === 1 ? null : index + 1));
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart style="inline-size:120px" with-data-table
    .labels=${labels} .datasets=${[{ label: 'S', data }]} .missingCategories=${['C1']}></lr-lite-chart>`);
  await waitUntil(() => chart.shadowRoot!.querySelectorAll('[part="bar"]').length > 0);
  expect(chart.shadowRoot!.querySelector('[part="table"]') !== null).to.equal(true);
  expect(chart.shadowRoot!.querySelector('[part="data-list"]') === null).to.equal(true);
});
