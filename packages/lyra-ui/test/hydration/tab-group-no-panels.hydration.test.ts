import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraTabGroup } from '../../src/components/lr-tab-group.js';

it('hides the panels of a served group that uses the deprecated no-panels attribute', async () => {
  const served = await ssrStaticDocument(html`<lr-tab-group no-panels aria-label="Settings">
    <lr-tab panel="one" href="#one">One</lr-tab><lr-tab-panel name="one">First</lr-tab-panel>
  </lr-tab-group>`);
  expect(served.querySelector('lr-tab-group')!.hasAttribute('without-panels')).to.equal(true);
});

it('serves a panel-free navigation landmark and hydrates its native route links', async () => {
  const template = html`<lr-tab-group without-panels active="two" aria-label="Settings">
    <lr-tab panel="one" href="#one">One</lr-tab><lr-tab panel="two" href="#two">Two</lr-tab>
  </lr-tab-group>`;
  const served = (await ssrStaticDocument(template)).querySelector('lr-tab-group')!.shadowRoot!;
  expect(served.querySelectorAll('[role="navigation"]').length).to.equal(1);
  expect(served.querySelectorAll('[part="body"], [role="tabpanel"]').length).to.equal(0);
  const group = await ssrFixture<LyraTabGroup>(template);
  await waitUntil(() => group.shadowRoot!.querySelector('a[aria-current="page"]')?.getAttribute('href') === '#two');
  expect(group.shadowRoot!.querySelectorAll('[part="tab"][aria-controls]').length).to.equal(0);
});
