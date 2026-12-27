import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraBottomNav } from '../../src/components/lr-bottom-nav.js';

it('renders the landmark on the server, then stacks its items and publishes its height', async () => {
  const template = html`<lr-bottom-nav><lr-app-rail-item href="#home" current>Home</lr-app-rail-item></lr-bottom-nav>`;
  const served = await ssrStaticDocument(template);
  expect(served.querySelector('lr-bottom-nav')!.shadowRoot!.querySelector('nav')?.getAttribute('aria-label'))
    .to.equal('Navigation');

  const nav = await ssrFixture<LyraBottomNav>(template);
  const token = '--lr-bottom-nav-block-footprint';
  await waitUntil(() => nav.querySelector('lr-app-rail-item')!.hasAttribute('stacked'));
  await waitUntil(() => parseFloat(document.documentElement.style.getPropertyValue(token)) > 0);
});

it('hydrates the meta content of an item whose bar is upgraded first', async () => {
  const nav = await ssrFixture<LyraBottomNav>(html`<lr-bottom-nav><lr-app-rail-item href="#home">Home<span slot="meta">3</span></lr-app-rail-item></lr-bottom-nav>`);
  const item = nav.querySelector('lr-app-rail-item')!;
  await waitUntil(() => item.hasAttribute('stacked'));
  await item.updateComplete;
  expect(item.shadowRoot!.querySelectorAll('[part="meta"]').length).to.equal(1);
  expect(item.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-describedby')).to.equal('meta-description');
});
