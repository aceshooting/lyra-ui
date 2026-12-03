import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraMapAnchor } from '../../src/components/lr-map-anchor.js';

it('hydrates a map anchor arrow before a map can position it', async () => {
  const anchor = await ssrFixture<LyraMapAnchor>(html`
    <lr-map-anchor arrow label="Place details">A detail panel</lr-map-anchor>
  `);
  const panel = anchor.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const arrow = panel.querySelector<HTMLElement>('[part="arrow"]')!;
  expect(anchor.arrow).to.equal(true);
  expect(panel.hidden).to.equal(true);
  expect(arrow.getAttribute('aria-hidden')).to.equal('true');
  expect(arrow.style.left).to.equal('');
});
