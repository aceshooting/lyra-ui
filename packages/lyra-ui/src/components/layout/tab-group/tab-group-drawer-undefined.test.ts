import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';
import type { LyraTabGroup } from './tab-group.class.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import '../../lr-tab-group.js';

it('keeps keyboard focus on the visible strip while the drawer module has not loaded', async () => {
  let resume!: () => void;
  const gate = new Promise<void>(resolve => { resume = resolve; });
  defineLazyChildren('tab-group', { drawer: async () => {
    await gate;
    return import('../../lr-drawer.js');
  } });
  try {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group overflow="drawer" mobile-breakpoint="400px"
      style="display: block; inline-size: 500px">
      <lr-tab panel="one">One</lr-tab><lr-tab panel="two">Two</lr-tab>
      <lr-tab-panel name="one">First</lr-tab-panel><lr-tab-panel name="two">Second</lr-tab-panel>
    </lr-tab-group>`);
    await el.updateComplete;
    await twoFrames();
    const tab = (name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="tab"][data-slot="${name}"]`)!;
    await focusByKeyboard(tab('one'));
    el.style.inlineSize = '320px';
    await waitUntil(() => !!el.shadowRoot!.querySelector('[data-drawer-trigger]'), 'drawer mode renders');
    await twoFrames();
    expect(el.shadowRoot!.querySelector('[part="overflow-drawer"]')!.matches(':defined')).to.equal(false);
    expect(el.shadowRoot!.activeElement?.getAttribute('data-slot')).to.equal('one');
  } finally {
    resume();
    defineLazyChildren('tab-group', { drawer: () => import('../../lr-drawer.js') });
  }
});
