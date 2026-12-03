import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';

it('discovers and updates live sections after hydration', async () => {
  const template = html`<article id="hydrated-chapters"><lr-section-nav for="hydrated-chapters"></lr-section-nav>
    <section id="chapter-one"><h2>Chapter one</h2></section></article>`;
  const server = await ssrStaticDocument(template);
  expect(server.querySelector('lr-section-nav')!.shadowRoot!.querySelector('nav')?.hidden).to.equal(true);
  const page = await ssrFixture<HTMLElement>(template);
  const nav = page.querySelector('lr-section-nav')!;
  await waitUntil(() => nav.shadowRoot!.querySelector('a')?.getAttribute('href') === '#chapter-one');
  page.querySelector('h2')!.textContent = 'Opening';
  await waitUntil(() => nav.shadowRoot!.querySelector('a')?.textContent === 'Opening');
});
