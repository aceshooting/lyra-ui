import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import '../../lr-tab.js';
import '../../lr-tab-group.js';

it('discards a pending route drawer opening after a desktop crossing and reuses the loaded drawer on return', async () => {
  let resume!: () => void;
  let loading = false;
  const gate = new Promise<void>(resolve => { resume = resolve; });
  defineLazyChildren('tab-group', { drawer: async () => {
    loading = true;
    await gate;
    return import('../../lr-drawer.js');
  } });
  const wrapper = await fixture<HTMLElement>(html`<div></div>`);
  const group = document.createElement('lr-tab-group');
  group.innerHTML = '<lr-tab panel="one" href="#one">One</lr-tab><lr-tab panel="two" href="#two">Two</lr-tab>';
  group.withoutPanels = true;
  group.overflow = 'drawer';
  group.mobileBreakpoint = '400px';
  group.style.inlineSize = '320px';
  wrapper.append(group);
  const root = group.shadowRoot!;
  const trigger = () => root.querySelector<HTMLButtonElement>('[data-drawer-trigger]');
  let openings = 0;
  // The internal drawer's lifecycle events stop at the group's shadow root.
  root.addEventListener('lr-show', () => { openings++; });
  try {
    await waitUntil(() => loading && !!trigger());
    trigger()!.click();
    group.style.inlineSize = '500px';
    await waitUntil(() => !trigger());
    const settled = await Promise.race([
      group.updateComplete.then(() => true),
      // wait-reason: a deadline that reports a hung update instead of timing the file out.
      new Promise<boolean>(resolve => setTimeout(() => resolve(false), 500)),
    ]);
    expect(settled, 'an abandoned drawer load does not hold updateComplete').to.equal(true);
    resume();
    await group.updateComplete;
    expect(openings).to.equal(0);
    expect(root.querySelectorAll('a[aria-current="page"]').length).to.equal(1);
    group.style.inlineSize = '300px';
    await waitUntil(() => !!trigger());
    trigger()!.click();
    await waitUntil(() => root.querySelector('lr-drawer')?.open === true);
    expect(openings).to.equal(1);
  } finally {
    resume();
    defineLazyChildren('tab-group', { drawer: () => import('../../lr-drawer.js') });
  }
});
