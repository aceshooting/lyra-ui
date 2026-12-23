import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-heatmap.js';
import type { LyraHeatmap } from './heatmap.class.js';
import type { LyraHeatmapMatrixSource } from './heatmap-matrix-source.js';

const ROWS = 40;
const COLUMNS = 30;

function matrixSource(): LyraHeatmapMatrixSource {
  return {
    revision: 1, rowCount: ROWS, columnCount: COLUMNS, domain: { min: 0, max: ROWS * COLUMNS },
    query({ rowStart, rowEnd, columnStart, columnEnd }) {
      const count = (rowEnd - rowStart) * (columnEnd - columnStart);
      return [{ rowStart, rowEnd, columnStart, columnEnd, count, validCount: count, min: 0, max: ROWS * COLUMNS, sum: count }];
    },
    getCell: (row, column) => ({ value: row * COLUMNS + column, rowLabel: `Row ${row}`, columnLabel: `Column ${column}` }),
  };
}

const root = (el: LyraHeatmap) => el.shadowRoot!;
const canvas = (el: LyraHeatmap) => root(el).querySelector('canvas')!;
const exact = (el: LyraHeatmap, row: number, col: number) =>
  root(el).querySelector<HTMLButtonElement>(`[data-source-row="${row}"][data-source-col="${col}"]`);
const focused = (el: LyraHeatmap) => (root(el).activeElement as HTMLElement | null)?.dataset ?? {};
const tooltip = (el: LyraHeatmap) => root(el).querySelector<HTMLElement>('[part="tooltip"]');

async function ready(el: LyraHeatmap): Promise<void> {
  await waitUntil(() => el.exportData('csv') !== '' && root(el).querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false');
  await el.updateComplete;
}

async function mount(overrides: Partial<LyraHeatmap> = {}): Promise<LyraHeatmap> {
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" .matrixSource=${matrixSource()}
    .matrixViewport=${{ rowStart: 0, rowEnd: 4, columnStart: 0, columnEnd: 5 }}></lr-heatmap>`);
  Object.assign(el, overrides);
  await el.updateComplete;
  await ready(el);
  return el;
}

const move = (el: LyraHeatmap, x: number, y: number) => {
  const bounds = canvas(el).getBoundingClientRect();
  canvas(el).dispatchEvent(new MouseEvent('mousemove', { clientX: bounds.left + x, clientY: bounds.top + y }));
};

it('jumps to the last and first cells of the whole matrix with Control+End and Control+Home', async () => {
  const el = await mount({ accessibleCells: true });
  expect(await el.revealSourceCell(1, 1)).to.equal(true);
  await focusByKeyboard(exact(el, 1, 1)!);
  await sendKeys({ press: 'Control+End' });
  await waitUntil(() => focused(el)['sourceRow'] === String(ROWS - 1) && focused(el)['sourceCol'] === String(COLUMNS - 1));
  expect(el.matrixViewport?.rowEnd).to.equal(ROWS);
  await sendKeys({ press: 'Control+Home' });
  await waitUntil(() => focused(el)['sourceRow'] === '0' && focused(el)['sourceCol'] === '0');
});

it('paints no outline for a selected cell outside the visible window', async () => {
  const el = await mount();
  const plain = el.exportData('png');
  el.selectedCell = { row: 30, col: 20 };
  await el.updateComplete;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  expect(el.exportData('png') === plain).to.equal(true);
  el.selectedCell = { row: 1, col: 1 };
  await waitUntil(() => el.exportData('png') !== plain, 'a visible selection is outlined');
});

it('keeps the tooltip where it is for a move within the same pixel', async () => {
  const el = await mount();
  move(el, 40, 20);
  await waitUntil(() => tooltip(el) !== null);
  // The bubble is measured and clamped into the frame right after it appears.
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const anchored = tooltip(el)!.style.cssText;
  move(el, 40, 20);
  await el.updateComplete;
  expect(tooltip(el)!.style.cssText).to.equal(anchored);
});

it('hands focus to the overview when the exact cells are switched off', async () => {
  const el = await mount({ accessibleCells: true });
  expect(await el.revealSourceCell(2, 2)).to.equal(true);
  await focusByKeyboard(exact(el, 2, 2)!);
  el.accessibleCells = false;
  await el.updateComplete;
  await waitUntil(() => root(el).activeElement !== null, 'focus stays inside the heatmap');
  expect(exact(el, 2, 2) === null).to.equal(true);
});

it('ignores a click beyond the painted cells and reports data that cannot describe a matrix', async () => {
  const el = await mount();
  const ranges: unknown[] = [];
  el.addEventListener('lr-matrix-range-select', event => ranges.push(event.detail));
  const bounds = canvas(el).getBoundingClientRect();
  canvas(el).dispatchEvent(new MouseEvent('click', { clientX: bounds.right + 5, clientY: bounds.bottom + 5 }));
  expect(ranges).to.deep.equal([]);
  el.data = null as unknown as LyraHeatmap['data'];
  await waitUntil(() => root(el).querySelector('[part="source-error"]') !== null);
});

it('ignores pointers over a canvas without a size', async () => {
  const el = await mount();
  const ranges: unknown[] = [];
  el.addEventListener('lr-matrix-range-select', event => ranges.push(event.detail));
  el.style.display = 'none';
  canvas(el).dispatchEvent(new MouseEvent('mousemove', { clientX: 0, clientY: 0 }));
  canvas(el).dispatchEvent(new MouseEvent('click', { clientX: 0, clientY: 0 }));
  await el.updateComplete;
  expect(tooltip(el) === null).to.equal(true);
  expect(ranges).to.deep.equal([]);
});

it('abandons a reveal when the element leaves or the source changes mid-way', async () => {
  const fresh = document.createElement('lr-heatmap');
  fresh.matrixSource = matrixSource();
  expect(await fresh.revealSourceCell(0, 0), 'detached').to.equal(false);
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px"></lr-heatmap>`);
  el.matrixSource = matrixSource();
  const early = el.revealSourceCell(1, 1);
  el.matrixSource = matrixSource();
  expect(await early).to.equal(false);
  await ready(el);
  const pending = el.revealSourceCell(30, 20);
  const parent = el.parentElement!;
  el.remove();
  expect(await pending).to.equal(false);
  parent.append(el);
});

it('paints and activates exact cells with caller colors, and stops when a callback replaces the source', async () => {
  const el = await mount({ accessibleCells: true, cellColor: () => 'rgb(1, 2, 3)', multiple: true } as Partial<LyraHeatmap>);
  expect(await el.revealSourceCell(1, 1)).to.equal(true);
  expect(getComputedStyle(exact(el, 1, 1)!).backgroundColor).to.equal('rgb(1, 2, 3)');
  const changes: unknown[] = [];
  el.addEventListener('lr-selection-change', (event) => changes.push(event.detail));
  exact(el, 1, 1)!.click();
  await waitUntil(() => changes.length === 1);
  // Each callback swaps the source once, in the middle of the render that called it.
  for (const name of ['cellInteractive', 'cellColor'] as const) {
    const source = el.matrixSource;
    let swapped = false;
    const swap = (): void => {
      if (swapped) return;
      swapped = true;
      el.matrixSource = matrixSource();
    };
    if (name === 'cellInteractive') el.cellInteractive = () => (swap(), true);
    else el.cellColor = () => (swap(), 'red');
    await waitUntil(() => swapped, `${name} never ran`);
    expect(el.matrixSource === source).to.equal(false);
    await el.updateComplete;
    await ready(el);
  }
  expect(changes).to.have.length(1);
});
