import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraScatterChart, LyraScatterPointId } from './scatter-chart.class.js';
import type { LyraChartPoint, LyraChartSeries } from './chart.class.js';
import '../../lr-scatter-chart.js';

const POINTS: readonly LyraChartPoint[] = [
  { id: 'a', x: 1, y: 2, colorValue: 5 },
  { id: 'b', x: 3, y: 4, colorValue: 15 },
];
const SERIES: readonly LyraChartSeries[] = [{ label: 'Runs', points: POINTS }];

async function mountScatter(configure?: (el: LyraScatterChart) => void): Promise<LyraScatterChart> {
  const el = await fixture<LyraScatterChart>(html`<lr-scatter-chart without-animation></lr-scatter-chart>`);
  configure?.(el);
  el.datasets = SERIES;
  await el.updateComplete;
  await waitUntil(() => el.chart !== undefined, 'scatter chart initialized', { timeout: 5000 });
  await el.updateComplete;
  return el;
}

describe('lr-scatter-chart description invalidation, collection ownership and ring boundaries', () => {
  it('invalidates the accessible description when color-scale, selection or pinned inputs change', async () => {
    const el = await mountScatter();
    const description = () => el.shadowRoot!.querySelector('[part="description"]')!.textContent ?? '';
    expect(description()).not.to.contain('Score:');
    expect(description()).not.to.contain('Selected');
    expect(description()).not.to.contain('Pinned');

    el.colorScale = 'sequential';
    el.colorLabel = 'Score';
    await el.updateComplete;
    expect(description()).to.contain('Score: 5');
    expect(description()).to.contain('Score: 15');

    el.colorLabel = 'Heat';
    await el.updateComplete;
    expect(description()).to.contain('Heat: 5');
    expect(description()).not.to.contain('Score:');

    el.selectedPoints = ['a'];
    await el.updateComplete;
    expect(description()).to.contain('Selected');

    el.pinnedPoints = ['b'];
    await el.updateComplete;
    expect(description()).to.contain('Pinned');

    const internals = el as unknown as {
      surface: {
        descriptionMemo?: { keys: readonly unknown[]; value: string };
        chartDescription(): string;
      };
    };
    el.colorMin = Number.NaN;
    el.colorMax = Number.NaN;
    el.colorMidpoint = Number.NaN;
    await el.updateComplete;
    const memoAfterNaN = internals.surface.descriptionMemo;
    internals.surface.chartDescription();
    expect(internals.surface.descriptionMemo === memoAfterNaN).to.equal(true);

    el.colorMin = 0;
    el.colorMax = 20;
    el.colorMidpoint = 10;
    await el.updateComplete;
    expect(internals.surface.descriptionMemo === memoAfterNaN).to.equal(false);

    el.colorScale = 'none';
    el.selectedPoints = [];
    el.pinnedPoints = [];
    await el.updateComplete;
    expect(description()).not.to.contain('Heat:');
    expect(description()).not.to.contain('Selected');
    expect(description()).not.to.contain('Pinned');
  });

  it('clones and freezes selectedPoints and pinnedPoints across the owned collection boundary', async () => {
    const el = await mountScatter();
    const selected: LyraScatterPointId[] = ['a'];
    const pinned: LyraScatterPointId[] = [7];
    el.selectedPoints = selected;
    el.pinnedPoints = pinned;

    expect(el.selectedPoints === selected).to.equal(false);
    expect(Object.isFrozen(el.selectedPoints)).to.equal(true);
    expect(el.pinnedPoints === pinned).to.equal(false);
    expect(Object.isFrozen(el.pinnedPoints)).to.equal(true);

    selected.push('b');
    pinned.push(8);
    expect(el.selectedPoints).to.deep.equal(['a']);
    expect(el.pinnedPoints).to.deep.equal([7]);
    expect(() => (el.selectedPoints as LyraScatterPointId[]).push('c')).to.throw();
    expect(() => (el.pinnedPoints as LyraScatterPointId[]).push(9)).to.throw();
  });

  it('reads own primitive point ids safely in drawRings and tolerates missing dataset metadata', async () => {
    const el = await mountScatter((chart) => {
      chart.style.setProperty('--lr-scatter-chart-selected-ring-width', '2px');
      chart.style.setProperty('--lr-scatter-chart-pinned-ring-width', '2px');
      chart.style.setProperty('--lr-scatter-chart-ring-offset', '2px');
      chart.selectedPoints = ['own', 7, 'inherited'];
      chart.pinnedPoints = ['own'];
    });
    const canvas = document.createElement('canvas');
    canvas.width = 100;
    canvas.height = 100;
    const ctx = canvas.getContext('2d')!;
    let saves = 0;
    let restores = 0;
    const arcs: [number, number][] = [];
    const originalSave = ctx.save.bind(ctx);
    const originalRestore = ctx.restore.bind(ctx);
    const originalArc = ctx.arc.bind(ctx);
    ctx.save = () => { saves += 1; originalSave(); };
    ctx.restore = () => { restores += 1; originalRestore(); };
    ctx.arc = (x: number, y: number, radius: number, startAngle: number, endAngle: number, counterclockwise?: boolean) => {
      arcs.push([x, y]);
      originalArc(x, y, radius, startAngle, endAngle, counterclockwise);
    };

    let getterCalls = 0;
    const hostileDatum = {};
    Object.defineProperty(hostileDatum, 'id', {
      enumerable: true,
      get: () => {
        getterCalls += 1;
        throw new Error('opaque datum id getter must not be invoked');
      },
    });
    const inheritedDatum = Object.create({ id: 'inherited' }) as object;
    const elements = Array.from({ length: 6 }, (_, index) => ({
      x: 10 + index * 10,
      y: 20 + index * 5,
      options: { radius: 4 },
    }));
    const fakeChart = {
      ctx,
      data: {
        datasets: [
          { data: [{ id: 'own' }] },
          { data: [{ id: 'own' }] },
          { data: [hostileDatum, inheritedDatum, { id: Number.NaN }, null, { id: 'own' }, { id: 7 }] },
        ],
      },
      getDatasetMeta: (index: number) => (index === 0 ? undefined : index === 1 ? { data: null } : { data: elements }),
      isDatasetVisible: () => true,
    };

    expect(() => (el as unknown as { drawRings(target: unknown): void }).drawRings(fakeChart)).not.to.throw();
    expect(getterCalls).to.equal(0);
    expect(saves).to.equal(1);
    expect(restores).to.equal(1);
    expect(arcs).to.deep.equal([
      [50, 40],
      [50, 40],
      [60, 45],
    ]);
  });
});

it('renders points when selection inputs are still undefined on the first update', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div></div>`);
  const el = document.createElement('lr-scatter-chart');
  Object.assign(el, { selectedPoints: undefined, pinnedPoints: undefined, datasets: SERIES });
  wrapper.append(el);
  await el.updateComplete;
  await waitUntil(() => el.chart !== undefined, 'scatter chart initialized', { timeout: 5000 });
  await el.updateComplete;
  const description = () => el.shadowRoot!.querySelector('[part="description"]')!.textContent;
  expect(description()).to.include('Runs');
  el.selectedPoints = ['a'];
  el.pinnedPoints = ['b'];
  await el.updateComplete;
  expect(description()).to.include('Selected');
  expect(description()).to.include('Pinned');
});
