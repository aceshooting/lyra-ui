import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-heatmap.js';
import type { LyraHeatmap } from '../../lr-heatmap.js';
import type { HeatmapMatrixData } from './heatmap-model.js';
import type { LyraHeatmapMatrixSource } from './heatmap-matrix-source.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const data: HeatmapMatrixData = {
  kind: 'matrix', rowLabels: ['Monday', 'Tuesday'], colLabels: ['Morning', 'Noon'], values: [[1, 2], [3, 4]],
};
const labels = (el: LyraHeatmap, part: string): HTMLButtonElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>(`[part~="${part}"]`)];
const focusedPart = (el: LyraHeatmap): string | null | undefined => el.shadowRoot!.activeElement?.getAttribute('part');

async function focusedLabel(accessibleCells: boolean): Promise<LyraHeatmap> {
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap label="Load" multiple axis-selection="both"
    .accessibleCells=${accessibleCells} .data=${data}></lr-heatmap>`);
  await waitUntil(() => labels(el, 'row-label').length === 2, 'label buttons render after the first draw');
  if (accessibleCells) await waitUntil(() => labels(el, 'cell').length === 4);
  await focusByKeyboard(labels(el, 'row-label')[0]!);
  return el;
}

describe('lr-heatmap focus after its axis buttons go away', () => {
  it('moves focus to the remaining axis when the focused one is withdrawn', async () => {
    const el = await focusedLabel(false);
    el.axisSelection = 'cols';
    await waitUntil(() => focusedPart(el) === 'col-label', 'focus did not reach the other axis');
    expect(el.shadowRoot!.activeElement!.getAttribute('aria-label')).to.equal('Morning');
  });

  for (const accessibleCells of [false, true]) {
    const target = accessibleCells ? 'cell' : 'canvas';
    it(`moves focus to the ${target} when no axis button remains`, async () => {
      const el = await focusedLabel(accessibleCells);
      el.axisSelection = 'none';
      await waitUntil(() => focusedPart(el) === target, `focus did not reach the ${target}`);
      expect(labels(el, 'row-label').length + labels(el, 'col-label').length).to.equal(0);
    });
  }

  it('moves focus to the grid container when neither a label nor a cell can take it', async () => {
    const el = await focusedLabel(true);
    el.cellInteractive = () => false;
    await waitUntil(() => focusedPart(el) === 'base', 'focus did not reach the container');
    expect(labels(el, 'row-label').map(button => [button.disabled, button.tabIndex])).to.deep.equal([[true, -1], [true, -1]]);
  });

  it('keeps focus inside the heatmap when a matrix source replaces its data', async () => {
    const matrixSource: LyraHeatmapMatrixSource = {
      revision: 1, rowCount: 2, columnCount: 2, domain: { min: 0, max: 4 },
      query: ({ rowStart, rowEnd, columnStart, columnEnd }) => {
        const count = (rowEnd - rowStart) * (columnEnd - columnStart);
        return [{ rowStart, rowEnd, columnStart, columnEnd, count, validCount: count, min: 0, max: 4, sum: count }];
      },
      getCell: (row, column) => ({ value: row + column, rowLabel: `Row ${row}`, columnLabel: `Column ${column}` }),
    };
    const ready = (el: LyraHeatmap): boolean => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false';
    const loaded = await fixture<LyraHeatmap>(html`<lr-heatmap label="Source" .matrixSource=${matrixSource}></lr-heatmap>`);
    await waitUntil(() => ready(loaded), 'the source support did not load');
    const el = await focusedLabel(false);
    el.matrixSource = matrixSource;
    await waitUntil(() => ready(el), 'the source did not replace the data');
    await waitUntil(() => document.activeElement === el && el.shadowRoot!.activeElement !== null, 'focus left the heatmap');
  });

  it('leaves focus alone when the heatmap is removed with its axis buttons', async () => {
    const el = await focusedLabel(false);
    el.axisSelection = 'none';
    el.remove();
    await el.updateComplete;
    expect(document.activeElement === document.body).to.equal(true);
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(document.activeElement === document.body).to.equal(true);
    } finally { el.remove(); }
  });
});

it('ignores a selected cell that is not a position', async () => {
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap label="Load" accessible-cells .data=${data} .selectedCell=${{ row: 1, col: 0 }}></lr-heatmap>`);
  const selected = (): number => el.shadowRoot!.querySelectorAll('[part="cell"][aria-pressed="true"], [part="cell"][aria-selected="true"]').length;
  await waitUntil(() => labels(el, 'cell').length === 4);
  const before = selected();
  Reflect.set(el, 'selectedCell', 5);
  await el.updateComplete;
  expect(before).to.equal(1);
  expect(selected()).to.equal(0);
  expect(labels(el, 'cell').length).to.equal(4);
});

it('paints frozen label backgrounds from a color resolved at the host', async () => {
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap label="Load" sticky-labels="both"
    style="color: rgb(10, 20, 30); --lr-heatmap-sticky-label-bg: currentColor" .data=${data}></lr-heatmap>`);
  await waitUntil(() => el.matrixGeometry !== undefined);
  const band = [...el.shadowRoot!.querySelectorAll('canvas')].find(canvas => canvas.getAttribute('part') !== 'canvas' && canvas.width > 0)!;
  const pixel = (): number[] => [...band.getContext('2d')!.getImageData(1, band.height - 2, 1, 1).data];
  await waitUntil(() => pixel().join() === '10,20,30,255', 'the frozen band kept another background');
});

it('leaves Home and End without a target when no cell is interactive', async () => {
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap label="Load" .cellInteractive=${() => false} .data=${data}></lr-heatmap>`);
  await waitUntil(() => el.matrixGeometry !== undefined);
  let clicks = 0;
  el.addEventListener('lr-cell-click', () => { clicks += 1; });
  const canvas = el.shadowRoot!.querySelector<HTMLElement>('[part="canvas"]')!;
  for (const key of ['Home', 'End', 'Enter']) {
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
  }
  await el.updateComplete;
  expect(clicks).to.equal(0);
});

it('separates rows by the vertical cell gap alone and tolerates a color step that is not text', async () => {
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap label="Load" cell-size="24" .data=${data}></lr-heatmap>`);
  await waitUntil(() => el.matrixGeometry !== undefined);
  const alphaBelowFirstCell = (): number => {
    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('canvas[part="canvas"]')!;
    const { padLeft, padTop, cellSize, rowHeight } = el.matrixGeometry!;
    const scale = canvas.width / canvas.getBoundingClientRect().width;
    const at = (x: number, y: number): number => canvas.getContext('2d')!.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data[3]!;
    expect(at(padLeft + cellSize / 2, padTop + 4)).to.equal(255);
    return at(padLeft + cellSize / 2, padTop + (rowHeight ?? cellSize) - 5);
  };
  expect(alphaBelowFirstCell()).to.equal(255);
  el.cellGapY = 8;
  Reflect.set(el, 'colorSteps', ['rgb(255, 255, 255)', 7]);
  await el.updateComplete;
  await waitUntil(() => alphaBelowFirstCell() === 0, 'the vertical gap was not painted');
});
