import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-heatmap.js';
import type { LyraHeatmap } from './heatmap.class.js';

function sampleCanvasPixel(canvas: HTMLCanvasElement, cssX: number, cssY: number): [number, number, number, number] {
  const ctx = canvas.getContext('2d')!;
  const rect = canvas.getBoundingClientRect();
  const scaleX = rect.width > 0 ? canvas.width / rect.width : 1;
  const scaleY = rect.height > 0 ? canvas.height / rect.height : 1;
  const px = Math.min(canvas.width - 1, Math.max(0, Math.round(cssX * scaleX)));
  const py = Math.min(canvas.height - 1, Math.max(0, Math.round(cssY * scaleY)));
  const [r, g, b, a] = ctx.getImageData(px, py, 1, 1).data;
  return [r!, g!, b!, a!];
}

describe('lr-heatmap built-in forced-colors canvas ramp', () => {
  it('switches matrix canvas cells and legend bar to a legible system-color ramp under forced-colors: active', async () => {
    const el = await fixture<LyraHeatmap>(html`
      <lr-heatmap
        cell-size="32"
        .colorSteps=${['rgb(20, 40, 200)', 'rgb(200, 40, 20)']}
        .data=${{
          kind: 'matrix',
          rowLabels: ['R1'],
          colLabels: ['Low', 'Mid', 'High', 'Gap'],
          values: [[0, 5, 10, null]],
        }}
      ></lr-heatmap>
    `);
    await waitUntil(() => el.matrixGeometry !== undefined && el.exportData('png') !== '');
    const normalPng = el.exportData('png');

    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      el.refreshTheme();
      await waitUntil(() => el.exportData('png') !== '' && el.exportData('png') !== normalPng);

      const geom = el.matrixGeometry!;
      const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('canvas')!;
      const cy = geom.padTop + (geom.rowHeight ?? geom.cellSize) / 2;
      const cellCenter = (col: number) => geom.padLeft + (col + 0.5) * geom.cellSize;

      const lowPx = sampleCanvasPixel(canvas, cellCenter(0), cy);
      const midPx = sampleCanvasPixel(canvas, cellCenter(1), cy);
      const highPx = sampleCanvasPixel(canvas, cellCenter(2), cy);
      const gapPx = sampleCanvasPixel(canvas, cellCenter(3), cy);

      expect(lowPx.join(',')).to.not.equal(highPx.join(','));
      expect(gapPx.join(',')).to.not.equal(highPx.join(','));
      expect(midPx.join(',')).to.not.equal(gapPx.join(','));
      // Explicit blue/red author ramp stops must not leak into forced-colors cells.
      expect(lowPx.slice(0, 3)).to.not.deep.equal([20, 40, 200]);
      expect(highPx.slice(0, 3)).to.not.deep.equal([200, 40, 20]);

      const legendBar = el.shadowRoot!.querySelector<HTMLElement>('[part="legend"] .bar')!;
      expect(getComputedStyle(legendBar).backgroundImage).to.include('linear-gradient');
    } finally {
      await setForcedColors('none');
    }

    el.refreshTheme();
    await waitUntil(() => el.exportData('png') === normalPng);
  });

  it('repaints calendar cells with the system-color ramp under forced-colors: active', async () => {
    const el = await fixture<LyraHeatmap>(html`
      <lr-heatmap
        .data=${{
          kind: 'calendar',
          days: [
            { date: '2026-01-05', value: 0 },
            { date: '2026-01-06', value: 2 },
            { date: '2026-01-07', value: 12 },
          ],
        }}
      ></lr-heatmap>
    `);
    await waitUntil(() => el.exportData('png') !== '');
    const normalPng = el.exportData('png');

    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      el.refreshTheme();
      await waitUntil(() => el.exportData('png') !== '' && el.exportData('png') !== normalPng);
    } finally {
      await setForcedColors('none');
    }

    el.refreshTheme();
    await waitUntil(() => el.exportData('png') === normalPng);
  });
});

it('paints rounded forced-colors cells, calendar month labels and selected cells', async function () {
  const matrix = await fixture<LyraHeatmap>(html`<lr-heatmap cell-size="32" cell-radius="8" .colorSteps=${[]}
    .data=${{ kind: 'matrix', rowLabels: ['A long row label'], colLabels: ['Low', 'Gap'], values: [[0, null]] }}></lr-heatmap>`);
  const calendar = await fixture<LyraHeatmap>(html`<lr-heatmap style="inline-size:40px" .data=${{
    kind: 'calendar', values: [{ date: '2026-01-01', value: 1 }, { date: '2026-03-15', value: 3 }],
  }}></lr-heatmap>`);
  await waitUntil(() => matrix.exportData('png') !== '' && calendar.exportData('png') !== '');
  const before = matrix.exportData('png');
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) this.skip();
    matrix.refreshTheme();
    matrix.selectedCell = { row: 0, col: 0 };
    calendar.refreshTheme();
    await waitUntil(() => matrix.exportData('png') !== before);
  } finally {
    await setForcedColors('none');
  }
});
