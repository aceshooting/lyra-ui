import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraHeatmap } from '../../lr-heatmap.js';
import '../../lr-heatmap.js';

const rowLabels = Array.from({ length: 7 }, (_, index) => `Site ${index + 1}`);
const colLabels = Array.from({ length: 24 }, (_, index) => `Sample ${index + 1}`);
const matrix = { kind: 'matrix', rowLabels, colLabels, values: rowLabels.map(() => colLabels.map(() => 1)) };

async function matrixPicker(dir: string) {
  const chart = await fixture<LyraHeatmap>(html`<lr-heatmap dir=${dir} multiple without-legend
    fit-to-width axis-selection="both" row-label-width="42" col-label-height="24" col-label-interval="3"
    cell-gap-x="1" cell-gap-y="2" cell-radius="2" style="inline-size:624px" .data=${matrix}
    .cellText=${() => 'Inspect sample'}></lr-heatmap>`);
  await waitUntil(() => chart.shadowRoot!.querySelectorAll('[data-axis="col"]').length === 24);
  return chart;
}

for (const dir of ['ltr', 'rtl']) {
  it(`keeps label hit boxes and keyboard feedback in their painted bands in ${dir}`, async () => {
    const chart = await matrixPicker(dir);
    const root = chart.shadowRoot!;
    const cols = [...root.querySelectorAll<HTMLButtonElement>('[data-axis="col"]')];
    const rows = [...root.querySelectorAll<HTMLButtonElement>('[data-axis="row"]')];
    const canvas = root.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    const g = chart.matrixGeometry!;
    const bounds = canvas.getBoundingClientRect();
    const col = cols[0]!.getBoundingClientRect();
    const row = rows[0]!.getBoundingClientRect();
    const hit = (x: number, y: number) => root.elementFromPoint(x, y);
    const x = Math.round(bounds.left + g.padLeft + g.cellSize / 2);
    const y = Math.round(bounds.top + g.padTop + 3);
    expect(hit(x, y) === canvas, 'pointer reaches painted first row').to.equal(true);
    expect(col.right).to.be.closeTo(cols[1]!.getBoundingClientRect().left, 0.1);
    expect(row.bottom).to.be.closeTo(rows[1]!.getBoundingClientRect().top, 0.1);
    expect(col.bottom).to.be.closeTo(bounds.top + g.padTop, 0.1);
    expect(row.right).to.be.closeTo(bounds.left + g.padLeft, 0.1);
    expect(hit(x, col.bottom - 3) === cols[0]).to.equal(true);
    expect(hit(row.right - 3, y) === rows[0]).to.equal(true);
    try {
      await sendMouse({ type: 'move', position: [x, y] });
      await waitUntil(() => root.querySelector('[part="tooltip"]:not([hidden])')?.textContent === 'Inspect sample');
      await focusByKeyboard(cols[0]!);
      const focus = getComputedStyle(cols[0]!);
      expect(parseFloat(focus.outlineWidth)).to.be.greaterThan(0);
      expect(parseFloat(focus.outlineOffset)).to.be.at.most(-parseFloat(focus.outlineWidth));
    } finally {
      await resetMouse();
    }
  });
}

it('fits fractional columns at a compact density and scrolls the larger coarse-pointer targets', async () => {
  const chart = await matrixPicker('ltr');
  chart.style.setProperty('--lr-icon-button-size-scope', '24px');
  chart.refreshTheme();
  await waitUntil(() => chart.matrixGeometry?.cellSize === 24.25);
  const root = chart.shadowRoot!;
  const port = root.querySelector<HTMLElement>('[part="grid"]')!;
  expect(port.scrollWidth).to.equal(port.clientWidth);
  const canvas = root.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
  const bounds = canvas.getBoundingClientRect();
  expect(root.elementFromPoint(bounds.left + 54, bounds.top + 27) === canvas).to.equal(true);
  const restore = forceCoarsePointer(chart);
  try {
    chart.refreshTheme();
    const first = root.querySelector<HTMLButtonElement>('[data-axis="col"]')!;
    const target = parseFloat(getComputedStyle(first).minWidth);
    expect(target).to.be.at.least(44);
    await waitUntil(() => chart.matrixGeometry?.cellSize === target);
    expect(chart.matrixGeometry?.padTop).to.equal(target);
    expect(chart.matrixGeometry?.padLeft).to.equal(target);
    expect(port.scrollWidth).to.be.greaterThan(port.clientWidth);
    expect(port.clientWidth).to.equal(chart.clientWidth);
    port.scrollLeft = port.scrollWidth;
    const tail = root.querySelector<HTMLButtonElement>('[data-axis="col"][data-axis-index="23"]')!.getBoundingClientRect();
    expect(tail.right).to.be.closeTo(port.getBoundingClientRect().right, 1);
    expect(root.elementFromPoint(tail.right - 4, tail.bottom + 3)?.getAttribute('part')).to.equal('canvas');
  } finally {
    restore();
  }
});

it('applies the pitch floor only on the axis with buttons', async () => {
  const chart = await matrixPicker('rtl');
  chart.rowHeight = 12;
  chart.axisSelection = 'rows';
  await waitUntil(() => chart.matrixGeometry?.rowHeight === 36);
  expect(chart.matrixGeometry?.cellSize).to.equal(24.25);
  expect(chart.matrixGeometry?.padTop).to.equal(24);
  chart.axisSelection = 'cols';
  await waitUntil(() => chart.matrixGeometry?.rowHeight === 12);
  expect(chart.matrixGeometry?.cellSize).to.equal(36);
  expect(chart.matrixGeometry?.padTop).to.equal(36);
  chart.axisSelection = 'none';
  await waitUntil(() => chart.matrixGeometry?.cellSize === 24.25);
  expect(chart.matrixGeometry?.padTop).to.equal(24);
});

it('activates a frozen header above scrolled data without starting a cell-selection gesture', async () => {
  const chart = await matrixPicker('rtl');
  chart.stickyLabels = 'both';
  const actions: string[] = [];
  chart.addEventListener('lr-selection-change', event => { actions.push(event.detail.source); });
  await chart.updateComplete;
  const root = chart.shadowRoot!;
  const port = root.querySelector<HTMLElement>('[part="grid"]')!;
  port.scrollLeft = 120;
  const row = root.querySelector<HTMLButtonElement>('[data-axis="row"]')!;
  const bounds = row.getBoundingClientRect();
  const x = Math.round(bounds.left + bounds.width / 2);
  const y = Math.round(bounds.top + bounds.height / 2);
  expect(root.elementFromPoint(x, y) === row).to.equal(true);
  try {
    await sendMouse({ type: 'click', position: [x, y] });
    expect(actions).to.deep.equal(['row']);
  } finally {
    await resetMouse();
  }
});

it('matches a CSS-resolved target expressed in typographic units', async () => {
  const chart = await matrixPicker('ltr');
  chart.style.setProperty('--lr-icon-button-size-scope', '34.5pt');
  chart.refreshTheme();
  await waitUntil(() => chart.matrixGeometry?.cellSize === 46);
  expect(chart.matrixGeometry?.padTop).to.equal(46);
  expect(chart.matrixGeometry?.padLeft).to.equal(46);
});
