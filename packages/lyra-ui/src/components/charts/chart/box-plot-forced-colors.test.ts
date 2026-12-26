import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { forcedColorsMatchMedia } from '../../../../test/chart-forced-colors-media.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-box-plot.js';
import type { LyraBoxPlot } from '../../lr-box-plot.js';

function boxes(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    label: `Series ${index + 1}`,
    data: [
      { min: index, q1: index + 1, median: index + 2, q3: index + 3, max: index + 4 },
      { min: index + 1, q1: index + 2, median: index + 3, q3: index + 4, max: index + 5 },
    ],
  }));
}

describe('box-plot forced-colors encodings', () => {
  it('textures eight repeated-color series distinctly in the plot and the DOM legend', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = forcedColorsMatchMedia(originalMatchMedia);
    try {
      const el = await fixture<LyraBoxPlot>(html`<lr-box-plot with-legend></lr-box-plot>`);
      el.labels = ['Q1', 'Q2'];
      el.datasets = boxes(8);
      await el.updateComplete;
      // The DOM legend only renders once the async box-plot peer resolves and the loading skeleton
      // is replaced; `updateComplete` alone still leaves the skeleton up.
      await waitUntil(() => el.shadowRoot!.querySelector('[part="legend"]') != null, 'legend never rendered', {
        timeout: 5000,
      });

      const datasets = (el as never as { buildConfig(): { data: { datasets: Array<Record<string, unknown>> } } })
        .buildConfig()
        .data.datasets;
      expect(datasets).to.have.lengthOf(8);
      expect(datasets.every((dataset) => typeof dataset['backgroundColor'] === 'object')).to.equal(true);
      expect(new Set(datasets.map((dataset) => dataset['backgroundColor'])).size).to.equal(8);
      expect(
        datasets.every(
          (dataset) => typeof dataset['medianColor'] === 'string' && dataset['medianColor'] !== dataset['borderColor'],
        ),
        'medianColor contrasts with forced-colors box fills',
      ).to.equal(true);

      const swatches = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="legend-swatch"]')];
      expect(swatches).to.have.lengthOf(8);
      expect(new Set(swatches.map((swatch) => swatch.dataset['encoding'])).size).to.equal(8);
      expect(new Set(swatches.map((swatch) => getComputedStyle(swatch).backgroundImage)).size).to.equal(8);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('leaves plain solid series colors and no legend encoding when forced colors are inactive', async () => {
    const el = await fixture<LyraBoxPlot>(html`<lr-box-plot with-legend></lr-box-plot>`);
    el.labels = ['Q1', 'Q2'];
    el.datasets = boxes(3);
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="legend"]') != null, 'legend never rendered', {
      timeout: 5000,
    });

    const datasets = (el as never as { buildConfig(): { data: { datasets: Array<Record<string, unknown>> } } })
      .buildConfig()
      .data.datasets;
    expect(datasets.every((dataset) => typeof dataset['backgroundColor'] === 'string')).to.equal(true);
    const swatches = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="legend-swatch"]')];
    expect(swatches.every((swatch) => swatch.dataset['encoding'] === undefined)).to.equal(true);
  });

  it('paints a contrasting median line across the solid Series 1 fill in forced-colors mode', async () => {
    const originalMatchMedia = window.matchMedia;
    try {
      await setForcedColors('active');
      window.matchMedia = (query: string) => {
        const result = originalMatchMedia(query);
        if (query === '(prefers-reduced-motion: reduce)') {
          return { ...result, matches: true, addEventListener() {}, removeEventListener() {} } as MediaQueryList;
        }
        return result;
      };
      const el = await fixture<LyraBoxPlot>(html`
        <lr-box-plot style="inline-size:320px;block-size:240px"></lr-box-plot>
      `);
      el.labels = ['K=2'];
      el.datasets = [{ label: 'Latency', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }];
      await el.updateComplete;
      await waitUntil(() => (el as any).chart != null, 'box plot never initialized', { timeout: 5000 });
      const chart = (el as any).chart;
      const canvas = el.shadowRoot!.querySelector('canvas')!;
      const ctx = canvas.getContext('2d')!;
      const scaleX = canvas.width / chart.width;
      const scaleY = canvas.height / chart.height;
      const box = chart.getDatasetMeta(0).data[0];
      const centerX = Math.round(box.x * scaleX);
      const medianY = Math.round(box.median * scaleY);
      const fillY = Math.round(((box.q1 + box.median) / 2) * scaleY);
      const medianPixel = [...ctx.getImageData(centerX, medianY, 1, 1).data];
      const fillPixel = [...ctx.getImageData(centerX, fillY, 1, 1).data];
      expect(medianPixel[3], 'median pixel painted').to.be.greaterThan(0);
      expect(fillPixel[3], 'fill pixel painted').to.be.greaterThan(0);
      expect(medianPixel, 'median contrasts with solid forced-colors fill').to.not.deep.equal(fillPixel);
    } finally {
      window.matchMedia = originalMatchMedia;
      await setForcedColors('none');
    }
  });
});

describe('<lr-box-plot> forced-colors interactive cues', () => {
  it('paints forced-colors hover and active outlines on the data-table toggle', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const el = await fixture<LyraBoxPlot>(html`
        <lr-box-plot
          data-table-toggle
          style="--lr-transition-interactive: none"
          .labels=${['Q1', 'Q2']}
          .datasets=${[{ label: 'Latency', data: [[1, 2, 3, 4, 5], [2, 3, 4, 5, 6]] }]}
        ></lr-box-plot>
      `);
      await waitUntil(
        () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="data-table-toggle"]') !== null,
        'box-plot data-table-toggle never rendered',
      );
      const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="data-table-toggle"]')!;

      await hoverUntilMatched(toggle, 'box-plot data-table-toggle never hovered');
      await waitUntil(() => getComputedStyle(toggle).outlineStyle === 'solid', 'hover outline missing');
      expect(getComputedStyle(toggle).outlineStyle).to.equal('solid');
      await sendMouse({ type: 'down' });
      try {
        await waitUntil(() => getComputedStyle(toggle).outlineStyle === 'double', 'active outline missing');
        expect(getComputedStyle(toggle).outlineStyle).to.equal('double');
      } finally {
        await sendMouse({ type: 'up' });
      }
      await settlePointer();
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
