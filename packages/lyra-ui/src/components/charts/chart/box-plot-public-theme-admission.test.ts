import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { Chart } from 'chart.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraBoxPlot, LyraBoxPlotSeries } from './box-plot.class.js';
import '../../lr-box-plot.js';

const point = { min: 1, q1: 2, median: 3, q3: 4, max: 5 };

async function mounted(): Promise<LyraBoxPlot> {
  const element = await fixture<LyraBoxPlot>(html`<lr-box-plot with-data-table
    style="inline-size:500px;block-size:260px" .labels=${['Only']}
    .datasets=${[{ label: 'Retained', data: [point] }]}></lr-box-plot>`);
  await waitUntil(() => {
    const canvas = element.shadowRoot!.querySelector('canvas');
    return canvas !== null && Chart.getChart(canvas) !== undefined;
  }, 'box plot peer did not mount', { timeout: 5_000 });
  await element.updateComplete;
  return element;
}

function geometry(element: LyraBoxPlot): { borderWidth: number; itemRadius: number } {
  const canvas = element.shadowRoot!.querySelector('canvas');
  const chart = canvas ? Chart.getChart(canvas) : undefined;
  if (!chart?.options.elements) throw new Error('Box plot geometry missing');
  return Reflect.get(chart.options.elements, 'boxandwhiskers') as { borderWidth: number; itemRadius: number };
}

it('colors the box-plot tooltip footer from the same live theme as the body', async () => {
  const element = await mounted();
  element.style.setProperty('--lr-chart-tooltip-color', 'rgb(51, 72, 93)');
  const chart = Chart.getChart(element.shadowRoot!.querySelector('canvas')!)!;
  await waitUntil(() => chart.options.plugins?.tooltip?.bodyColor === 'rgb(51, 72, 93)');
  expect(chart.options.plugins?.tooltip?.footerColor).to.equal('rgb(51, 72, 93)');
});

for (const value of ['auto', '-2px']) {
  it(`uses finite default box geometry for the invalid ${value} token and recovers explicit lengths`, async () => {
    const element = await mounted();
    const initial = geometry(element);
    const before = { borderWidth: initial.borderWidth, itemRadius: initial.itemRadius };
    expect(Number.isFinite(before.borderWidth) && before.borderWidth >= 0).to.equal(true);
    expect(Number.isFinite(before.itemRadius) && before.itemRadius >= 0).to.equal(true);
    element.style.setProperty('--lr-box-plot-border-width', value);
    element.style.setProperty('--lr-box-plot-item-radius', value);
    element.refreshTheme();
    await element.updateComplete;
    await waitUntil(() => geometry(element).borderWidth === before.borderWidth && geometry(element).itemRadius === before.itemRadius);
    expect(element.exportData('csv')).to.include('Only,Retained,1,2,3,4,5');
    element.style.setProperty('--lr-box-plot-border-width', '3px');
    element.style.setProperty('--lr-box-plot-item-radius', '5px');
    element.refreshTheme();
    await element.updateComplete;
    await waitUntil(() => geometry(element).borderWidth === 3 && geometry(element).itemRadius === 5);
    expect(element.shadowRoot!.querySelector('table')?.textContent).to.include('Retained');
  });
}

it('drops malformed public dataset collections and recovers visible summaries after a valid reassignment', async () => {
  const element = await mounted();
  const revoked = Proxy.revocable([], {});
  revoked.revoke();
  for (const candidate of [null, { length: 1 }, revoked.proxy]) {
    Reflect.set(element, 'datasets', candidate);
    await element.updateComplete;
    expect(element.datasets).to.deep.equal([]);
    expect(element.exportData('csv')).to.equal('category,series,min,q1,median,q3,max');
    expect(element.shadowRoot!.querySelector('tbody')?.querySelectorAll('tr').length ?? 0).to.equal(0);
  }
  element.datasets = [{ label: 'Recovered', data: [point] }];
  await element.updateComplete;
  expect(element.exportData('csv')).to.include('Only,Recovered,1,2,3,4,5');
  expect(element.shadowRoot!.querySelector('table')?.textContent).to.include('Recovered');
});

it('keeps source and owned-snapshot dataset rebinds inert until a new collection is supplied', async () => {
  const element = await mounted();
  const source: LyraBoxPlotSeries[] = [{ label: 'Original', data: [point] }];
  element.datasets = source;
  await element.updateComplete;
  const held = element.datasets;
  const before = element.exportData('csv');
  source.push({ label: 'Later', data: [point] });
  element.datasets = source;
  element.datasets = held;
  expect(element.datasets === held).to.equal(true);
  expect(element.exportData('csv')).to.equal(before);
  element.datasets = [...source];
  await element.updateComplete;
  expect(element.datasets === held).to.equal(false);
  expect(element.datasets.length).to.equal(2);
  expect(element.exportData('csv')).to.include('Only,Later,1,2,3,4,5');
  expect(element.shadowRoot!.querySelector('table')?.textContent).to.include('Later');
});

it('activates an unlabelled box through its painted canvas and keeps its keyboard cue', async () => {
  const element = await mounted();
  element.labels = [''];
  const canvas = element.shadowRoot!.querySelector('canvas')!;
  const chart = Chart.getChart(canvas)!;
  await element.updateComplete;
  await waitUntil(() => chart.data.labels?.[0] === '');
  const metadata = chart.getDatasetMeta(0);
  const box = metadata.data[0];
  if (!box || !('getCenterPoint' in box) || typeof box.getCenterPoint !== 'function') {
    throw new Error('The rendered box must expose its center');
  }
  const position: unknown = box.getCenterPoint(true);
  if (!position || typeof position !== 'object' ||
      !('x' in position) || typeof position.x !== 'number' ||
      !('y' in position) || typeof position.y !== 'number') {
    throw new Error('The rendered box must have numeric center coordinates');
  }
  const bounds = canvas.getBoundingClientRect();
  const x = Math.round(bounds.left + position.x * bounds.width / chart.width);
  const y = Math.round(bounds.top + position.y * bounds.height / chart.height);
  const activations: unknown[] = [];
  element.addEventListener('lr-datum-activate', event => activations.push(event.detail));

  try {
    await sendMouse({ type: 'click', position: [x, y] });
    await waitUntil(() => activations.length === 1);
    expect(activations[0]).to.deep.equal({ datasetIndex: 0, index: 0, label: undefined, value: point, kind: 'box' });
    await resetMouse();
    await focusByKeyboard(canvas);
    await waitUntil(() => chart.getActiveElements().length === 1);
    const [active] = chart.getActiveElements();
    expect([active?.datasetIndex, active?.index]).to.deep.equal([0, 0]);
  } finally {
    await resetMouse();
  }
});
