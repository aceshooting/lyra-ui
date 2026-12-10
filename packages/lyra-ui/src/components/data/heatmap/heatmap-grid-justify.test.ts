import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-heatmap.js';
import type { LyraHeatmap } from '../../lr-heatmap.js';
import type { HeatmapMatrixData } from './heatmap-model.js';

const data: HeatmapMatrixData = {
  kind: 'matrix',
  rowLabels: ['A', 'B', 'C'],
  colLabels: ['X', 'Y', 'Z'],
  values: [[1, 2, 3], [4, 5, 6], [7, 8, 9]],
};

async function mount(justify: string | undefined, dir = 'ltr', extra = ''): Promise<LyraHeatmap> {
  const style = justify === undefined ? '' : `--lr-heatmap-grid-justify: ${justify};`;
  const wrap = await fixture<HTMLElement>(html`<div dir=${dir} style="inline-size: 500px">
    <lr-heatmap label="Load" fit-to-width max-cell-size="20" accessible-cells .data=${data}
      style=${style + extra}></lr-heatmap>
  </div>`);
  const el = wrap.querySelector('lr-heatmap') as LyraHeatmap;
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return el;
}

const part = (el: LyraHeatmap, name: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
/** Offsets of the canvas from the host's start and end edges, in the physical inline axis. */
function gaps(el: LyraHeatmap): { left: number; right: number; width: number } {
  const host = el.getBoundingClientRect();
  const canvas = part(el, 'canvas').getBoundingClientRect();
  return { left: Math.round(canvas.left - host.left), right: Math.round(host.right - canvas.right), width: Math.round(canvas.width) };
}

describe('lr-heatmap --lr-heatmap-grid-justify', () => {
  it('unset keeps the capped grid at the inline start', async () => {
    const el = await mount(undefined);
    const g = gaps(el);
    expect(g.width).to.be.lessThan(500);
    expect(g.left).to.equal(0);
    expect(getComputedStyle(el).display).to.equal('grid');
    expect(part(el, 'base').getBoundingClientRect().width).to.equal(el.getBoundingClientRect().width);
  });

  it('start behaves like unset', async () => {
    const g = gaps(await mount('start'));
    expect(g.left).to.equal(0);
  });

  it('center and end place the capped grid with its labels inside the host', async () => {
    const centered = gaps(await mount('center'));
    expect(centered.left).to.be.greaterThan(0);
    expect(Math.abs(centered.left - centered.right)).to.be.at.most(1);
    const ended = gaps(await mount('end'));
    expect(ended.right).to.equal(0);
    expect(ended.left).to.be.greaterThan(0);
    expect(ended.width).to.equal(centered.width);
  });

  it('is logical: start and end swap under rtl and the cell overlay stays on the canvas', async () => {
    const start = await mount('start', 'rtl');
    expect(gaps(start).right).to.equal(0);
    const end = await mount('end', 'rtl');
    expect(gaps(end).left).to.equal(0);
    const centered = await mount('center', 'rtl');
    const canvas = part(centered, 'canvas').getBoundingClientRect();
    const cells = part(centered, 'cells').getBoundingClientRect();
    expect([Math.round(cells.left), Math.round(cells.top)]).to.deep.equal([Math.round(canvas.left), Math.round(canvas.top)]);
  });

  it('keeps fit-to-width sizing and the legend justify', async () => {
    const plain = gaps(await mount(undefined));
    const el = await mount('center', 'ltr', '--lr-heatmap-legend-justify: space-between;');
    expect(gaps(el).width).to.equal(plain.width);
    expect(getComputedStyle(part(el, 'legend')).justifyContent).to.equal('space-between');
  });

  it('a grid narrower than the cap still fills the host', async () => {
    const wrap = await fixture<HTMLElement>(html`<div style="inline-size: 60px">
      <lr-heatmap label="Load" fit-to-width max-cell-size="20" .data=${data} style="--lr-heatmap-grid-justify: center"></lr-heatmap>
    </div>`);
    const el = wrap.querySelector('lr-heatmap') as LyraHeatmap;
    await el.updateComplete;
    expect(part(el, 'base').getBoundingClientRect().width).to.be.at.most(61);
  });
});
