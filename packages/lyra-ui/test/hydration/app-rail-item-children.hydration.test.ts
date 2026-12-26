import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraAppRailItem } from '../../src/components/lr-app-rail-item.js';

it('hydrates an expanded item with nested children, then follows their removal', async () => {
  const template = html`<lr-app-rail-item expanded>
    Workspace<lr-app-rail-item slot="children" href="#child">Child A</lr-app-rail-item>
  </lr-app-rail-item>`;
  const served = (await ssrStaticDocument(template)).querySelector('lr-app-rail-item')!.shadowRoot!;
  expect(served.querySelectorAll('[part="base"]').length).to.equal(1);

  // The fixture fails on a hydration mismatch, so the first render must equal the served markup.
  const item = await ssrFixture<LyraAppRailItem>(template);
  const root = item.shadowRoot!;
  await waitUntil(() => root.querySelector('[part="toggle"]') !== null, 'the disclosure never appeared');
  expect(root.querySelector('[part="toggle"]')!.getAttribute('aria-expanded')).to.equal('true');
  const children = root.querySelector<HTMLElement>('[part="children"]')!;
  expect(children.hidden).to.equal(false);
  expect(root.querySelector('[part="toggle"]')!.getAttribute('aria-controls')).to.equal(children.id);
  expect(item.querySelector('lr-app-rail-item')!.getClientRects().length).to.be.greaterThan(0);
  item.querySelector('[slot="children"]')!.remove();
  await waitUntil(() => root.querySelector('[part="toggle"], [part="children"]') === null, 'the empty disclosure stayed');
});
