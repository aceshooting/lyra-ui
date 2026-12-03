import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraTabGroup } from '../../src/components/lr-tab-group.js';

it('enhances a narrow hydrated group while preserving its selected panel and rich tab label', async () => {
  const group = await ssrFixture<LyraTabGroup>(html`<lr-tab-group overflow="drawer" active="two" style="inline-size:20rem">
    <lr-tab panel="one">One</lr-tab><lr-tab panel="two"><b>Two</b></lr-tab>
    <lr-tab-panel name="one">First</lr-tab-panel><lr-tab-panel name="two">Second</lr-tab-panel>
  </lr-tab-group>`);
  const root = group.shadowRoot!;
  await waitUntil(() => !!root.querySelector('lr-drawer [data-slot="two"][aria-selected="true"]'));
  expect(root.querySelector('[data-slot="two"]')!.getAttribute('aria-label')).to.equal('Two');
  expect(group.active).to.equal('two');
});
