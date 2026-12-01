import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraSlider } from '../../src/components/lr-slider.js';

const marks = ['September 2025', 'October 2025', 'November 2025'].map((label, value) => ({ value, label }));
const template = html`
  <lr-slider dir="rtl" aria-label="Date range" range min="0" max="2" min-value="0" max-value="2" .marks=${marks}
    style="inline-size: 240px; overflow: hidden; font-family: monospace; --lr-slider-mark-label-font-size: 12px; --lr-slider-mark-label-gap: 8px;"></lr-slider>
`;

it('fits RTL endpoint labels in server-rendered markup with the theme linked', async () => {
  const server = await ssrStaticDocument(template);
  const served = server.querySelector('lr-slider')!;
  const theme = server.createElement('link');
  theme.rel = 'stylesheet';
  theme.href = new URL('/dist/theme.css', document.baseURI).href;
  server.head.append(theme);
  await waitUntil(() => server.defaultView!.getComputedStyle(served).getPropertyValue('--lr-size-28px') !== '',
    'the linked theme supplies the slider sizing tokens');
  const bounds = served.getBoundingClientRect();
  const [start, middle, end] = served.shadowRoot!.querySelectorAll('[part~="mark-label"]');
  expect(start!.getBoundingClientRect().right).to.be.closeTo(bounds.right, 1);
  expect(middle!.textContent).to.equal('October 2025');
  expect(end!.getBoundingClientRect().left).to.be.closeTo(bounds.left, 1);
});

it('thins the crowded middle label when the slider hydrates', async () => {
  const slider = await ssrFixture<LyraSlider>(template);
  await waitUntil(() => slider.shadowRoot!.querySelector('[part~="mark-label-thinned"]')?.textContent === 'October 2025');
  expect(slider.shadowRoot!.querySelectorAll('[part~="mark-label-thinned"]').length).to.equal(1);
  expect(slider.shadowRoot!.querySelectorAll('[part="mark"]').length).to.equal(3);
});
