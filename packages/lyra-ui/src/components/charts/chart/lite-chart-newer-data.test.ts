import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import { loadLiteChartStreamBuffer } from './lite-chart-inputs.js';

const chart = () => fixture<LyraLiteChart>(html`<lr-lite-chart style="inline-size:320px;block-size:200px"
  .labels=${['A']} .datasets=${[{ label: 'S', data: [1] }]}></lr-lite-chart>`);

// Runs first, while the zoom module is not loaded.
it('keeps a range that was set after a waiting resetZoom()', async () => {
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" style="inline-size:320px;block-size:200px"
    .labels=${Array.from({ length: 10 }, (_, i) => `c${i}`)} .datasets=${[{ label: 'S', data: Array.from({ length: 10 }, (_, i) => i) }]}></lr-lite-chart>`);
  let events = 0;
  el.addEventListener('lr-zoom', () => { events++; });
  el.xRange = { startIndex: 1, endIndex: 3 };
  el.resetZoom();
  el.xRange = { startIndex: 5, endIndex: 7 };
  await waitUntil(() => (el as unknown as { zoom?: unknown }).zoom !== undefined, 'the zoom module is there');
  await el.updateComplete;
  expect(el.xRange).to.deep.equal({ startIndex: 5, endIndex: 7 });
  expect(events).to.equal(0);
  el.resetZoom();
  expect(el.xRange).to.equal(null);
});

for (const renderer of ['svg', 'canvas'] as const) {
  it(`does not activate a replacement on a ${renderer} plot that still shows the old data`, async () => {
    const el = await chart();
    el.renderer = renderer;
    await waitUntil(() => el.shadowRoot!.querySelector(renderer === 'svg' ? '[part="bar"]' : 'canvas') !== null);
    await el.updateComplete;
    const svg = el.shadowRoot!.querySelector('svg')!;
    await waitUntil(() => renderer === 'svg' || (el.shadowRoot!.querySelector('canvas')?.width ?? 0) > 0);
    const activated: string[] = [];
    el.addEventListener('lr-datum-activate', event => activated.push(`${event.detail.label}${event.detail.value}`));
    const activate = () => {
      const box = svg.getBoundingClientRect();
      const target = el.shadowRoot!.querySelector('[part="bar"]') ?? svg;
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 }));
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    };
    activate();
    expect(activated).to.deep.equal(['A1', 'A1']);
    el.labels = ['B'];
    el.datasets = [{ label: 'S', data: [2] }];
    activate();
    expect(activated.length, 'nobody saw the new value yet').to.equal(2);
    await el.updateComplete;
    activate();
    expect(activated.slice(2)).to.deep.equal(['B2', 'B2']);

    await loadLiteChartStreamBuffer();
    activated.length = 0;
    el.appendData('C', [3], 1);
    activate();
    // A direct canvas stream paints on activation. SVG still shows the previous window.
    expect(activated, 'activation before the streamed chart updates').to.deep.equal(renderer === 'canvas' ? ['C3', 'C3'] : []);
    await el.updateComplete;
    activated.length = 0;
    activate();
    expect(activated).to.deep.equal(['C3', 'C3']);
  });
}
