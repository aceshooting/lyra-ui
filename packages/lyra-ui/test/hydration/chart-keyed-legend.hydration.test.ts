import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraChart } from '../../src/components/lr-chart.js';

it('hydrates a keyed radial legend and reconciles reordered keys on the same host', async function () {
  this.timeout(20_000); // The first case also loads the component graph.
  const view = html`<lr-chart type="doughnut" without-animation style="display:none;position:fixed;inset-block-start:0;inline-size:280px" .labels=${['Total', 'Total']}
    .datumKeys=${['a', 'b']} .hiddenDatumKeys=${['b']}
    .datasets=${[{ label: 'Count', data: [3, 5] }]}></lr-chart>`;
  const server = await ssrStaticDocument(view);
  const el = await ssrFixture<LyraChart>(view);
  const pressed = (root: ShadowRoot) => [...root.querySelectorAll('[part~="legend-item"]')]
    .map(button => button.getAttribute('aria-pressed'));
  expect(server.querySelector('lr-chart')!.shadowRoot!.querySelector('lr-skeleton') !== null).to.equal(true);
  // The fixture compares two sequential mounts. Reveal the hydrated chart only after that
  // comparison, so an earlier IntersectionObserver callback cannot resize just one canvas.
  el.style.removeProperty('display');
  await waitUntil(() => !!el.chart);
  expect(pressed(el.shadowRoot!)).to.deep.equal(['true', 'false']);
  const visible = () => [0, 1].map(index => el.chart!.getDataVisibility!(index));
  expect(visible()).to.deep.equal([true, false]);
  el.datumKeys = ['b', 'a'];
  await el.updateComplete;
  expect(pressed(el.shadowRoot!)).to.deep.equal(['false', 'true']);
  expect(visible()).to.deep.equal([false, true]);
});
