import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraAppRailItem } from '../../src/components/lr-app-rail-item.js';

it('keeps the slotted count description on the native compact rail item through hydration', async () => {
  const template = html`<lr-app-rail-item href="#inbox" icon-only overlay-meta>
    <span slot="start">I</span>Inbox<span slot="meta">12 unread messages</span>
  </lr-app-rail-item>`;
  const served = await ssrStaticDocument(template);
  const serverRoot = served.querySelector('lr-app-rail-item')!.shadowRoot!;
  const serverBase = serverRoot.querySelector('a[part="base"]')!;
  expect(serverBase.getAttribute('aria-describedby')).to.equal(serverRoot.querySelector('[part="meta"]')?.id);

  const item = await ssrFixture<LyraAppRailItem>(template);
  const root = item.shadowRoot!;
  const base = root.querySelector('a[part="base"]')!;
  const meta = root.querySelector('[part="meta"]')!;
  expect(base.getAttribute('aria-describedby')).to.equal(meta.id);
  expect(meta.querySelector('slot')!.assignedElements()[0]?.textContent).to.equal('12 unread messages');
  item.overlayMeta = false;
  await waitUntil(() => !base.hasAttribute('aria-describedby'));
});
