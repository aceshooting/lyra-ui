import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { holdFrames, twoFrames } from '../../../../test/frames.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraHeatmap } from '../../lr-heatmap.js';
import type { LyraHeatmapMatrixSource } from './heatmap-matrix-source.js';
import '../../lr-heatmap.js';

const matrix = (first: number) => ({ kind: 'matrix' as const, rowLabels: ['A'], colLabels: ['X', 'Y'], values: [[first, first + 1]] });
const source: LyraHeatmapMatrixSource = {
  revision: 1, rowCount: 1, columnCount: 2, domain: { min: 0, max: 2 },
  query: ({ rowStart, rowEnd, columnStart, columnEnd }) => [{ rowStart, rowEnd, columnStart, columnEnd, count: 2, validCount: 2, min: 1, max: 1, sum: 2 }],
  getCell: (row, column) => ({ value: column, rowLabel: `Row ${row}`, columnLabel: `Column ${column}` }),
};
const days = Array.from({ length: 56 }, (_, day) => ({ date: new Date(Date.UTC(2026, 2, 1 + day)).toISOString().slice(0, 10), value: day + 1 }));
const outdated = (el: LyraHeatmap): boolean => (el as unknown as { drawDirty: boolean }).drawDirty;

async function clickAt(el: LyraHeatmap, x: number, y: number): Promise<void> {
  const box = el.shadowRoot!.querySelector('[part="canvas"]')!.getBoundingClientRect();
  await sendMouse({ type: 'click', position: [box.left + x, box.top + y] });
}

describe('heatmap with a picture from before a change', () => {
  afterEach(resetMouse);

  for (const mode of ['plain', 'multiple']) {
    it(`ignores clicks on a ${mode} matrix that scrolls into view until its new values are painted`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div><lr-heatmap without-legend cell-size="40" .data=${matrix(1)}
        ?multiple=${mode === 'multiple'}></lr-heatmap><div style="block-size:4000px"></div></div>`);
      const el = wrapper.querySelector('lr-heatmap')!;
      await waitUntil(() => el.matrixGeometry !== undefined && !outdated(el), 'the first picture is painted');
      const values: unknown[] = [];
      let selections = 0;
      el.addEventListener('lr-cell-activate', (event) => values.push(event.detail.value));
      el.addEventListener('lr-selection-change', () => { selections++; });
      const { padLeft, padTop, cellSize } = el.matrixGeometry!;
      const click = (): Promise<void> => clickAt(el, padLeft + cellSize / 2, padTop + cellSize / 2);
      window.scrollTo(0, 3000);
      await waitUntil(async () => { el.data = matrix(101); await el.updateComplete; return outdated(el); }, 'the paint waits for the heatmap to be visible');
      const release = holdFrames();
      try {
        window.scrollTo(0, 0);
        await click();
        expect([values, selections]).to.deep.equal([[], 0]);
      } finally {
        release();
      }
      await waitUntil(() => !outdated(el), 'the new values are painted');
      await twoFrames();
      await click();
      expect([values, selections]).to.deep.equal([[101], mode === 'multiple' ? 1 : 0]);
    });
  }

  for (const change of ['maxCells', 'matrixSource'] as const) {
    it(`ignores clicks after a change of ${change} out of view until the present cells are painted`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div><lr-heatmap without-legend cell-size="40" .data=${matrix(1)}></lr-heatmap><div style="block-size:4000px"></div></div>`);
      const el = wrapper.querySelector('lr-heatmap')!;
      await waitUntil(() => el.matrixGeometry !== undefined && !outdated(el), 'the first picture is painted');
      const { padLeft, padTop, cellSize } = el.matrixGeometry!;
      const canvasWidth = (): number => el.shadowRoot!.querySelector('[part="canvas"]')!.getBoundingClientRect().width;
      const width = canvasWidth();
      if (change === 'matrixSource') {
        el.matrixSource = source;
        await waitUntil(() => canvasWidth() !== width && !outdated(el), 'the source is painted', { timeout: 5000 });
      }
      let clicks = 0;
      el.addEventListener('lr-cell-activate', () => { clicks++; });
      window.scrollTo(0, 3000);
      await waitUntil(() => !(el as unknown as { canvasVisible: boolean }).canvasVisible, 'the heatmap is out of view');
      if (change === 'matrixSource') el.matrixSource = null;
      else el.maxCells = 1;
      await el.updateComplete;
      expect(outdated(el)).to.equal(true);
      const click = (): Promise<void> => clickAt(el, padLeft + cellSize / 2, padTop + cellSize / 2);
      const release = holdFrames();
      try {
        window.scrollTo(0, 0);
        await click();
        expect(clicks).to.equal(0);
      } finally {
        release();
      }
      await waitUntil(() => !outdated(el), 'the present cells are painted');
      await twoFrames();
      await click();
      expect(clicks).to.equal(1);
    });
  }

  it('finds the date under the pointer in a calendar that has not been repainted at its new width', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap without-legend fit-to-width style="inline-size:300px"
      .data=${{ kind: 'calendar', days }}></lr-heatmap>`);
    await waitUntil(() => el.calendarGeometry !== undefined && !outdated(el), 'the calendar is painted');
    await twoFrames();
    const dates: unknown[] = [];
    el.addEventListener('lr-cell-activate', (event) => dates.push('date' in event.detail && event.detail.date));
    const { padLeft, padTop, cellWidth, cellGapX, cellHeight, cellGapY } = el.calendarGeometry!;
    const click = (): Promise<void> => clickAt(el, padLeft + 5 * (cellWidth + cellGapX) + cellWidth / 2, padTop + 3 * (cellHeight + cellGapY) + cellHeight / 2);
    await click();
    const release = holdFrames();
    try {
      el.style.inlineSize = '600px';
      await click();
    } finally {
      release();
    }
    expect(dates.length).to.equal(2);
    expect(dates[1]).to.equal(dates[0]);
  });
});
