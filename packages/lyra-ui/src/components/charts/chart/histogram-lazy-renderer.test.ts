import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-histogram.js';
import type { LyraHistogram } from './histogram.class.js';

it('registers the builtin chart on demand and keeps it available on a renderer round trip', async () => {
  expect(customElements.get('lr-lite-chart') === undefined).to.equal(true);
  const el = await fixture<LyraHistogram>(html`<lr-histogram bins="2" .values=${[1, 2, 3]}></lr-histogram>`);
  await waitUntil(() => el.chart !== undefined);
  expect(customElements.get('lr-lite-chart') === undefined).to.equal(true);

  el.renderer = 'builtin';
  await el.updateComplete;
  const child = () => el.shadowRoot!.querySelector('lr-lite-chart');
  const plot = () => child()?.shadowRoot?.querySelector('[part="bar"]');
  expect(child()?.matches(':defined')).to.equal(true);
  await waitUntil(() => !!plot());
  expect(el.chart === undefined).to.equal(true);

  el.renderer = 'chartjs';
  await waitUntil(() => el.chart !== undefined);
  expect(plot() === undefined).to.equal(true);
  el.renderer = 'builtin';
  await el.updateComplete;
  await waitUntil(() => !!plot());
});
