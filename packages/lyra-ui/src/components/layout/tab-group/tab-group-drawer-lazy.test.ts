import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { oncePerPage } from '../../../../test/once-per-page.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import '../../lr-tab-group.js';
import type { LyraTabGroup } from './tab-group.class.js';

it('loads the drawer registration only when the allocated strip enters drawer mode', async function () {
  oncePerPage(this);
  const group = await fixture<LyraTabGroup>(html`<lr-tab-group style="inline-size:30rem">
    <lr-tab panel="one">One</lr-tab><lr-tab-panel name="one">Panel</lr-tab-panel>
  </lr-tab-group>`);
  expect(Boolean(customElements.get('lr-drawer'))).to.equal(false);
  group.mobileBreakpoint = '20rem';
  group.overflow = 'drawer';
  await group.updateComplete;
  expect(Boolean(customElements.get('lr-drawer'))).to.equal(false);
  group.style.inlineSize = '19rem';
  await waitUntil(() => !!group.shadowRoot!.querySelector('[data-drawer-trigger]'));
  group.shadowRoot!.querySelector<HTMLButtonElement>('[data-drawer-trigger]')!.click();
  await waitUntil(() => group.shadowRoot!.querySelector('lr-drawer')?.open === true, undefined, { timeout: 5000 });
});
