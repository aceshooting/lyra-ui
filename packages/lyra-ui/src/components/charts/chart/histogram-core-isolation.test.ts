import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-histogram-core.js';
import type { LyraHistogramCore } from './histogram-core.class.js';

it('registers its SVG plot without the Chart.js chart wrapper and renders immediately', async () => {
  expect(customElements.get('lr-lite-chart') !== undefined).to.equal(true);
  expect(customElements.get('lr-chart') === undefined).to.equal(true);
  expect(customElements.get('lr-histogram') === undefined).to.equal(true);
  const el = await fixture<LyraHistogramCore>(html`<lr-histogram-core bins="2" .values=${[1, 2, 3]}></lr-histogram-core>`);
  const plot = el.shadowRoot!.querySelector('lr-lite-chart')!;
  expect(plot.matches(':defined')).to.equal(true);
  await waitUntil(() => plot.shadowRoot!.querySelectorAll('[part="bar"]').length === 2);
  expect(customElements.get('lr-chart') === undefined).to.equal(true);
});
