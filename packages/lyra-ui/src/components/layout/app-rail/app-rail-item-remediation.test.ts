import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-app-rail-item.js';
import type { LyraAppRailItem } from '../../lr-app-rail-item.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const part = (el: LyraAppRailItem, name: string): HTMLElement | null =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`);

it('treats host click() as a safe no-op before the item is connected', () => {
  const el = document.createElement('lr-app-rail-item') as LyraAppRailItem;
  el.href = '/inbox';
  expect(() => el.click()).not.to.throw();
});

describe('icon-only flyout anchoring', () => {
  for (const change of ['disabled', 'href'] as const) {
    it(`dismisses an open hover flyout when ${change} replaces the link or button`, async () => {
      const el = await fixture<LyraAppRailItem>(html`<lr-app-rail-item tooltip icon-only>Dashboard</lr-app-rail-item>`);
      part(el, 'base')!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      await el.updateComplete;
      expect(part(el, 'tooltip') !== null).to.equal(true);
      if (change === 'disabled') el.disabled = true;
      else el.href = '/dashboard';
      await el.updateComplete;
      expect(part(el, 'base')!.localName).to.equal(change === 'disabled' ? 'button' : 'a');
      expect(part(el, 'tooltip') === null, 'no flyout tracks the detached control').to.equal(true);
    });
  }

  it('re-places an open flyout on the trailing side when an ancestor direction flips', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="padding: 0 10rem">
      <lr-app-rail-item tooltip icon-only>Dashboard</lr-app-rail-item>
    </div>`);
    const el = wrapper.querySelector<LyraAppRailItem>('lr-app-rail-item')!;
    const base = part(el, 'base')!;
    base.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    await el.updateComplete;
    const flyout = part(el, 'tooltip')!;
    await waitUntil(() => flyout.getBoundingClientRect().left >= base.getBoundingClientRect().right - 1,
      'the flyout never settled after the item in LTR');
    wrapper.dir = 'rtl';
    await waitUntil(() => flyout.getBoundingClientRect().right <= base.getBoundingClientRect().left + 1,
      'the flyout never moved before the item after the direction flipped');
  });
});

it('renames the disclosure when the label text changes in place', async () => {
  const el = await fixture<LyraAppRailItem>(html`<lr-app-rail-item>Projects<lr-app-rail-item slot="children">One</lr-app-rail-item></lr-app-rail-item>`);
  const label = el.firstChild as Text;
  expect(part(el, 'toggle')!.getAttribute('aria-label')).to.include('Projects');
  label.data = 'Archive';
  await waitUntil(() => (part(el, 'toggle')!.getAttribute('aria-label') ?? '').includes('Archive'),
    'the disclosure kept its stale name');
});

it('does not take focus back from an external target after icon-only hides the disclosure', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <button id="outside">Outside</button>
    <lr-app-rail-item expanded>Projects<lr-app-rail-item slot="children">One</lr-app-rail-item></lr-app-rail-item>
  </div>`);
  const el = wrapper.querySelector<LyraAppRailItem>('lr-app-rail-item')!;
  const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
  await focusByKeyboard(part(el, 'toggle')!);
  el.setAttribute('icon-only', '');
  outside.focus();
  await el.updateComplete;
  await nextFrame();
  expect(document.activeElement?.id).to.equal('outside');
});

it('paints the pressed foreground on a hovered highlight="row" item', async () => {
  const el = await fixture<LyraAppRailItem>(html`<lr-app-rail-item data-lr-theme-scope highlight="row" style="
    --lr-app-rail-item-hover-color: rgb(4, 5, 6);
    --lr-app-rail-item-active-color: rgb(10, 11, 12);
    --lr-transition-fast: 0s;
  ">Reports</lr-app-rail-item>`);
  const base = part(el, 'base')!;
  try {
    await hoverUntilMatched(base, 'the row item never reported :hover');
    await waitUntil(() => getComputedStyle(base).color === 'rgb(4, 5, 6)', 'hover foreground never applied');
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(base).color === 'rgb(10, 11, 12)', 'pressed foreground never applied');
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

it('ignores mutations inside non-default slots when tracking the label text', async () => {
  const el = await fixture<LyraAppRailItem>(html`<lr-app-rail-item>
    Inbox
    <span slot="meta">3</span>
    <lr-app-rail-item slot="children">Child</lr-app-rail-item>
  </lr-app-rail-item>`);
  const meta = el.querySelector<HTMLElement>('[slot="meta"]')!;
  let updates = 0;
  const original = el.requestUpdate.bind(el);
  el.requestUpdate = ((...args: Parameters<LyraAppRailItem['requestUpdate']>) => {
    updates += 1;
    return original(...args);
  }) as LyraAppRailItem['requestUpdate'];
  try {
    meta.textContent = '4';
    await nextFrame();
    expect(updates, 'meta slot text changes do not schedule label-text updates').to.equal(0);
    (el.firstChild as Text).data = 'Archive';
    await waitUntil(() => (part(el, 'toggle')!.getAttribute('aria-label') ?? '').includes('Archive'));
  } finally {
    el.requestUpdate = original;
  }
});
