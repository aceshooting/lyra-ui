import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraScatterChart } from './scatter-chart.class.js';
import type { LyraChartPoint, LyraChartSeries } from './chart.class.js';
import '../../lr-scatter-chart.js';
import '../../../translations/de.js';

interface ScatterRuntime {
  ctx: CanvasRenderingContext2D;
  data: { datasets: { pointBackgroundColor?: unknown; pointBorderColor?: unknown }[] };
  options: { plugins: { tooltip: { callbacks?: { afterLabel?: (item: { raw: unknown }) => string | undefined } } } };
  getDatasetMeta(index: number): { data: { x: number; y: number; options: { radius: number } }[] };
}

function runtime(el: LyraScatterChart): ScatterRuntime | undefined {
  return (el as unknown as { chart?: ScatterRuntime }).chart;
}

const points: LyraChartPoint[] = [
  { id: 'a', x: 1, y: 1, colorValue: 0 },
  { id: 'b', x: 2, y: 2, colorValue: 5 },
  { id: 'c', x: 3, y: 3, colorValue: 10 },
];
const series: LyraChartSeries[] = [{ label: 'Runs', points }];

async function scatter(attributes = '', configure?: (el: LyraScatterChart) => void): Promise<LyraScatterChart> {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 32rem"></div>`);
  wrapper.innerHTML = `<lr-scatter-chart without-animation ${attributes}></lr-scatter-chart>`;
  const el = wrapper.firstElementChild as LyraScatterChart;
  el.style.setProperty('--lr-color-chart-sequential-1', 'rgb(0, 0, 0)');
  el.style.setProperty('--lr-color-chart-sequential-2', 'rgb(100, 100, 100)');
  el.style.setProperty('--lr-color-chart-sequential-3', 'rgb(200, 200, 200)');
  el.style.setProperty('--lr-color-chart-diverging-1', 'rgb(200, 0, 0)');
  el.style.setProperty('--lr-color-chart-diverging-2', 'rgb(240, 240, 240)');
  el.style.setProperty('--lr-color-chart-diverging-3', 'rgb(0, 0, 200)');
  configure?.(el);
  el.datasets = series;
  await el.updateComplete;
  await waitUntil(() => runtime(el)?.getDatasetMeta(0).data.length === 3, 'scatter did not render');
  return el;
}

const pointColors = (el: LyraScatterChart): unknown => runtime(el)!.data.datasets[0]!.pointBackgroundColor;
const part = (el: LyraScatterChart, name: string): HTMLElement | null =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part~='${name}']`);
const tableCells = (el: LyraScatterChart): string[] =>
  [...el.shadowRoot!.querySelectorAll('tbody td')].map(cell => cell.textContent!.replace(/\s+/g, ' ').trim());

describe('lr-scatter-chart color scale', () => {
  it('leaves point colors, legend and table untouched while color-scale is unset', async () => {
    const el = await scatter();
    expect(el.colorScale).to.equal('none');
    expect(pointColors(el)).to.equal(undefined);
    expect(part(el, 'color-legend') === null).to.equal(true);
    expect(tableCells(el).join('|')).not.to.match(/Color scale/);
    // Chart.js resolves its own empty default; only Lyra's callback would describe the point.
    const afterLabel = runtime(el)!.options.plugins.tooltip.callbacks?.afterLabel;
    expect(String(afterLabel?.({ raw: points[1] }) ?? '')).to.equal('');
  });

  it('names the scale by its default again after color-label is removed', async () => {
    const el = await scatter('color-scale="sequential" color-label="Load"');
    const name = (): string => part(el, 'color-legend')!.getAttribute('aria-label')!;
    expect(name()).to.contain('Load');
    el.removeAttribute('color-label');
    await el.updateComplete;
    expect(name()).to.contain('Color scale');
  });

  it('colors each point from the live sequential tokens over the automatic domain', async () => {
    const el = await scatter('color-scale="sequential"');
    expect(pointColors(el)).to.deep.equal(['rgb(0, 0, 0)', 'rgb(100, 100, 100)', 'rgb(200, 200, 200)']);
    expect(runtime(el)!.data.datasets[0]!.pointBorderColor).to.deep.equal(pointColors(el));
  });

  it('clamps to an explicit domain and re-reads the tokens on a theme refresh', async () => {
    const el = await scatter('color-scale="sequential" color-min="0" color-max="20"');
    expect(pointColors(el)).to.deep.equal(['rgb(0, 0, 0)', 'rgb(50, 50, 50)', 'rgb(100, 100, 100)']);
    el.colorMax = 5;
    await el.updateComplete;
    await waitUntil(() => (pointColors(el) as string[])[2] === 'rgb(200, 200, 200)', 'explicit max did not clamp');
    el.style.setProperty('--lr-color-chart-sequential-3', 'rgb(0, 200, 0)');
    el.refreshTheme();
    await waitUntil(() => (pointColors(el) as string[])[2] === 'rgb(0, 200, 0)', 'theme refresh kept stale colors');
  });

  it('centres a diverging ramp on color-midpoint and quantises with color-steps', async () => {
    const el = await scatter('color-scale="diverging" color-midpoint="2.5"');
    expect(pointColors(el)).to.deep.equal(['rgb(200, 0, 0)', 'rgb(160, 160, 227)', 'rgb(0, 0, 200)']);
    el.colorScale = 'sequential';
    el.colorSteps = 2;
    await el.updateComplete;
    await waitUntil(() => (pointColors(el) as string[])[1] === 'rgb(200, 200, 200)', 'steps did not quantise');
    expect(pointColors(el)).to.deep.equal(['rgb(0, 0, 0)', 'rgb(200, 200, 200)', 'rgb(200, 200, 200)']);
    expect(el.shadowRoot!.querySelectorAll("[part~='color-legend-step']").length).to.equal(2);
  });

  it('keeps the series color for a point without a colorValue', async () => {
    const el = await scatter('color-scale="sequential"', (chart) => { chart.datasets = []; });
    el.datasets = [{ label: 'Runs', color: 'rgb(1, 2, 3)', points: [...points, { x: 4, y: 4 }] }];
    await el.updateComplete;
    await waitUntil(() => runtime(el)?.getDatasetMeta(0).data.length === 4);
    expect((pointColors(el) as string[])[3]).to.equal('rgb(1, 2, 3)');
  });

  it('renders a labelled, locale-formatted color bar that mirrors under RTL', async () => {
    const el = await scatter('color-scale="sequential" color-label="Score" lang="de" color-max="1500.5"');
    const legend = part(el, 'color-legend')!;
    expect(legend.getAttribute('role')).to.equal('img');
    expect(legend.getAttribute('aria-label')).to.equal('Score: 0 bis 1.500,5');
    const ticks = [...el.shadowRoot!.querySelectorAll("[part~='color-legend-tick']")].map(tick => tick.textContent!.trim());
    expect(ticks).to.deep.equal(['0', '1.500,5']);
    expect(part(el, 'color-legend-label')!.textContent!.trim()).to.equal('Score');
    expect(getComputedStyle(part(el, 'color-legend-bar')!).backgroundImage).to.match(/^linear-gradient\(to right/);
    el.setAttribute('dir', 'rtl');
    el.requestUpdate();
    await el.updateComplete;
    expect(getComputedStyle(part(el, 'color-legend-bar')!).backgroundImage).to.match(/^linear-gradient\(to left/);
  });

  it('routes the color value through formatter with the color statistic', async () => {
    const el = await scatter('color-scale="sequential"', (chart) => {
      chart.formatter = ({ value, statistic, surface }) => statistic === 'color' ? `${value} pts (${surface})` : String(value);
    });
    expect(part(el, 'color-legend')!.getAttribute('aria-label')).to.equal('Color scale: 0 pts (legend) to 10 pts (legend)');
    expect(tableCells(el).join('|')).to.contain('Color scale: 5 pts (table)');
    expect(el.exportData('csv').split(/\r?\n/)[0]).to.equal('label,Runs x,Runs y,Runs color');
  });

  it('adds the color value to the tooltip and the CSV export', async () => {
    const el = await scatter('color-scale="sequential" color-label="Score"');
    const afterLabel = runtime(el)!.options.plugins.tooltip.callbacks!.afterLabel!;
    expect(afterLabel({ raw: points[1] })).to.equal('Score: 5');
    // A raw value that is not a coordinate point carries no per-point detail line.
    expect(afterLabel({ raw: 7 })).to.equal(undefined);
    const csv = el.exportData('csv').split(/\r?\n/);
    expect(csv[0]).to.equal('label,Runs x,Runs y,Runs color');
    expect(csv[2]).to.equal(',2,2,5');
  });

  it('exposes selected and pinned states in the table and an overridable string', async () => {
    const el = await scatter('', (chart) => {
      chart.selectedPoints = ['b'];
      chart.pinnedPoints = ['c'];
    });
    const cells = tableCells(el).join('|');
    expect(cells).to.contain('Selected');
    expect(cells).to.contain('Pinned');
    expect(cells.match(/Selected/g)).to.have.length(1);
    el.strings = { scatterPointPinned: 'Kept' };
    await el.updateComplete;
    expect(tableCells(el).join('|')).to.contain('Kept');
    el.pinnedPoints = [];
    await el.updateComplete;
    expect(tableCells(el).join('|')).not.to.contain('Kept');
  });

  it('paints a token-colored ring around a selected point only', async () => {
    const el = await scatter('', (chart) => {
      chart.style.setProperty('--lr-scatter-chart-selected-ring-color', 'rgb(255, 0, 0)');
      chart.style.setProperty('--lr-scatter-chart-selected-ring-width', '4px');
      chart.style.setProperty('--lr-scatter-chart-ring-offset', '2px');
    });
    const ringPixel = (index: number): number[] => {
      const chart = runtime(el)!;
      const element = chart.getDatasetMeta(0).data[index]!;
      const ratio = chart.ctx.canvas.width / chart.ctx.canvas.getBoundingClientRect().width;
      const radius = element.options.radius + 2 + 2;
      const pixel = chart.ctx.getImageData(Math.round((element.x + radius) * ratio), Math.round(element.y * ratio), 1, 1).data;
      return [pixel[0]!, pixel[1]!, pixel[2]!];
    };
    expect(ringPixel(1)).not.to.deep.equal([255, 0, 0]);
    el.selectedPoints = ['b'];
    await el.updateComplete;
    await waitUntil(() => ringPixel(1).join() === '255,0,0', 'selected ring was not painted');
    expect(ringPixel(0)).not.to.deep.equal([255, 0, 0]);
    el.selectedPoints = [];
    await el.updateComplete;
    await waitUntil(() => ringPixel(1).join() !== '255,0,0', 'cleared selection kept its ring');
  });

  it('rings only identified points of visible series and skips a zero-width ring', async () => {
    const el = await scatter('', (chart) => {
      chart.style.setProperty('--lr-scatter-chart-selected-ring-width', '3px');
      chart.style.setProperty('--lr-scatter-chart-pinned-ring-width', '0px');
      chart.style.setProperty('--lr-scatter-chart-ring-offset', '2px');
    });
    el.datasets = [
      { label: 'Runs', points: [{ id: 'a', x: 1, y: 1 }, { x: 2, y: 2 }] },
      { label: 'Hidden', points: [{ id: 'h', x: 3, y: 3 }] },
    ];
    el.hiddenDatasets = [1];
    el.selectedPoints = ['a', 'h'];
    el.pinnedPoints = ['a'];
    await el.updateComplete;
    const chart = runtime(el) as ScatterRuntime & { draw(): void };
    await waitUntil(() => chart.getDatasetMeta(0).data.length === 2, 'the replacement series did not render');
    const rings: number[] = [];
    const arc = chart.ctx.arc;
    chart.ctx.arc = function (this: CanvasRenderingContext2D, x: number, y: number, radius: number, ...rest: [number, number, boolean?]) {
      const point = chart.getDatasetMeta(0).data[0]!;
      if (radius > point.options.radius) rings.push(Math.round(radius * 2) / 2);
      return arc.call(this, x, y, radius, ...rest);
    };
    try {
      chart.draw();
    } finally {
      chart.ctx.arc = arc;
    }
    // One selected ring around `a` only: the unidentified point, the hidden series and the
    // zero-width pinned ring paint nothing.
    const radius = chart.getDatasetMeta(0).data[0]!.options.radius;
    expect(rings).to.deep.equal([radius + 2 + 1.5]);
  });

  it('omits the color legend when preparedData, raw config.data.datasets, or a non-scatter type is active', async () => {
    const el = await scatter('color-scale="sequential" color-label="Score"');
    expect(el.shadowRoot!.querySelector('[part="color-legend"]') !== null).to.equal(true);

    el.type = 'bar';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="color-legend"]') === null).to.equal(true);

    el.type = 'scatter';
    el.config = { type: 'line' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="color-legend"]') === null).to.equal(true);

    el.config = { data: { datasets: [{ label: 'Raw', data: [{ x: 1, y: 2 }] }] } };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="color-legend"]') === null).to.equal(true);

    el.config = undefined;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="color-legend"]') !== null).to.equal(true);

    el.preparedData = {
      kind: 'categories',
      revision: 1,
      counts: { sourceCount: 1, validCount: 1, invalidCount: 0 },
      categories: [{ id: 'a', label: 'A' }],
      categoryCounts: [1],
      series: [{ id: 's', label: 'S', values: [1] }],
      aggregation: 'sum',
    };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="color-legend"]') === null).to.equal(true);
  });

  it('computes a finite diverging midpoint stop for extreme finite bounds without NaN', async () => {
    const el = await scatter('color-scale="diverging" color-label="Delta"', (chart) => {
      chart.colorMin = -1e308;
      chart.colorMax = 1e308;
      chart.colorMidpoint = 0;
    });
    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="color-legend-bar"]')!;
    expect(bar.style.backgroundImage).to.include('50%');
    expect(bar.style.backgroundImage).not.to.include('NaN');
  });

  it('isolates color-legend label and ticks for bidi and allows long ticks to wrap', async () => {
    const el = await scatter('color-scale="sequential" color-label="Temp (°C)" dir="rtl"');
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part="color-legend-label"]')!;
    const ticksRow = el.shadowRoot!.querySelector<HTMLElement>('[part="color-legend-ticks"]')!;
    const ticks = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="color-legend-tick"]')];
    expect(label.classList.contains('bidi')).to.equal(true);
    expect(getComputedStyle(label).unicodeBidi).to.equal('plaintext');
    expect(ticks.length).to.equal(2);
    for (const tick of ticks) {
      expect(tick.classList.contains('bidi')).to.equal(true);
      expect(getComputedStyle(tick).unicodeBidi).to.equal('plaintext');
      expect(getComputedStyle(tick).overflowWrap).to.equal('anywhere');
      expect(getComputedStyle(tick).minInlineSize).to.equal('0px');
    }
    expect(getComputedStyle(ticksRow).flexWrap).to.equal('wrap');
  });

  it('memoizes colorDomain across NaN explicit bounds using Object.is', async () => {
    const el = await scatter('color-scale="sequential"', (chart) => {
      chart.colorMin = Number.NaN;
      chart.colorMax = Number.NaN;
      chart.colorMidpoint = Number.NaN;
    });
    const internals = el as unknown as { colorDomain(): unknown };
    const first = internals.colorDomain();
    const second = internals.colorDomain();
    expect(first !== undefined).to.equal(true);
    expect(first === second).to.equal(true);
  });

  it('ignores non-array dataset.data objects while drawing selection rings', async () => {
    const el = await scatter('');
    el.selectedPoints = ['a'];
    await el.updateComplete;
    const chart = runtime(el) as ScatterRuntime & { ctx: CanvasRenderingContext2D };
    const fakeChart = {
      ctx: chart.ctx,
      data: { datasets: [{ data: { a: 1 } as unknown as readonly unknown[] }] },
      getDatasetMeta: () => ({ data: [] }),
      isDatasetVisible: () => true,
    };
    expect(() => (el as unknown as { drawRings(target: unknown): void }).drawRings(fakeChart)).not.to.throw();
  });
});

it('shows point colour values without a name for an explicitly empty color label', async () => {
  const el = await scatter('color-scale="sequential" color-label="" with-data-table');
  expect(part(el, 'color-legend-label') === null).to.equal(true);
  expect(part(el, 'color-legend')!.getAttribute('aria-label')).to.equal('Color scale: 0 to 10');
  expect(tableCells(el).join('|')).to.not.contain('Color scale');
  el.colorLabel = undefined;
  await el.updateComplete;
  expect(tableCells(el).join('|')).to.contain('Color scale');
  el.setAttribute('color-label', 'Cost');
  await el.updateComplete;
  expect(tableCells(el).join('|')).to.contain('Cost');
  el.removeAttribute('color-label');
  await el.updateComplete;
  expect(tableCells(el).join('|')).to.contain('Color scale');
});

it('colors only the data points of a scale and ignores ids that cannot name a point', async () => {
  const el = await scatter('color-scale="sequential"', (chart) => {
    chart.selectedPoints = ['a', Number.NaN, null, 3] as never;
    chart.pinnedPoints = 'a' as never;
  });
  const colors = (index: number): unknown => runtime(el)!.data.datasets[index]!.pointBackgroundColor;
  expect((colors(0) as string[])).to.have.length(3);
  el.datasets = [...series, { label: 'Plain', points: [{ id: 'p', x: 1, y: 2 }] }];
  await el.updateComplete;
  await waitUntil(() => runtime(el)?.data.datasets.length === 2);
  expect(Array.isArray(colors(0))).to.equal(true);
  expect(Array.isArray(colors(1))).to.equal(false);
});
