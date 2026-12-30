import { sendKeys } from '@web/test-runner-commands';
import { holdFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import '../../lr-tab-group.js';
import type { LyraTabGroup } from './tab-group.class.js';

async function groupFixture() {
  const group = await fixture<LyraTabGroup>(html`<lr-tab-group overflow="drawer" mobile-breakpoint="400px"
    aria-label="Sections" dir="rtl" style="inline-size:400px">
    <lr-tab panel="one">One</lr-tab><lr-tab panel="two"><b>Two</b></lr-tab>
    <lr-tab panel="three" disabled>Three</lr-tab><lr-tab panel="four" hidden>Four</lr-tab>
    <lr-tab-panel name="one">First</lr-tab-panel><lr-tab-panel name="two">Second</lr-tab-panel>
    <lr-tab-panel name="three">Third</lr-tab-panel><lr-tab-panel name="four">Fourth</lr-tab-panel>
  </lr-tab-group>`);
  const root = group.shadowRoot!;
  const drawer = () => root.querySelector('lr-drawer');
  const trigger = () => root.querySelector<HTMLButtonElement>('[data-drawer-trigger]');
  const tab = (name: string) => root.querySelector<HTMLButtonElement>(`[role="tab"][data-slot="${name}"]`)!;
  await waitUntil(() => typeof drawer()?.show === 'function');
  return { group, root, drawer, trigger, tab };
}

it('opens one named drawer from the allocated horizontal strip and commits through the tab request', async () => {
  const { group, drawer, trigger, tab } = await groupFixture();
  const events: string[] = [];
  group.addEventListener('lr-tab-hide', e => events.push('hide:' + e.detail.name));
  group.addEventListener('lr-tab-show', e => events.push('show:' + e.detail.name));
  expect(trigger()!.getAttribute('aria-label')).to.equal('Sections');
  drawer()!.addEventListener('lr-show', e => e.preventDefault(), { once: true });
  trigger()!.click();
  expect(drawer()!.open).to.equal(false);
  expect(group.focusTab('one')).to.equal(true);
  trigger()!.click();
  await waitUntil(() => trigger()!.getAttribute('aria-expanded') === 'true');
  const close = drawer()!.shadowRoot!.querySelector('[part~="close-button"]')!;
  expect(close.querySelectorAll('svg').length).to.equal(1);
  expect(drawer()!.label).to.equal('Sections');
  expect(drawer()!.querySelectorAll('[role="tab"]').length).to.equal(3);
  expect(tab('two').getAttribute('aria-label')).to.equal('Two');
  expect(tab('three').getAttribute('aria-disabled')).to.equal('true');
  tab('three').click();
  group.addEventListener('lr-tab-group-select-request', e => e.preventDefault(), { once: true });
  tab('two').click();
  expect(group.active).to.equal('one');
  expect(drawer()!.open).to.equal(true);
  tab('two').click();
  await waitUntil(() => !drawer()!.open);
  expect(events).to.deep.equal(['hide:one', 'show:two']);
  await waitUntil(() => group.shadowRoot!.activeElement === trigger());
});

it('keeps projected choices and selection current and repairs keyboard focus at each allocation crossing', async () => {
  const { group, root, drawer, trigger, tab } = await groupFixture();
  group.activation = 'manual';
  group.querySelector('b')!.textContent = 'Updated';
  group.show('two');
  await focusByKeyboard(trigger()!);
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => tab('two').getAttribute('aria-label') === 'Updated' && drawer()!.open);
  await waitUntil(() => root.activeElement === tab('two'), 'the modal initially focuses the selected tab');
  tab('two').dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  expect(root.activeElement === tab('one')).to.equal(true);
  expect(group.active).to.equal('two');
  tab('one').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await waitUntil(() => !drawer()!.open && root.activeElement === trigger(), 'selection returns focus to trigger');
  expect(group.active).to.equal('one');
  group.style.inlineSize = '401px';
  await waitUntil(() => !drawer() && root.activeElement === tab('one'), 'expansion restores focus to desktop tab');
  group.style.inlineSize = '320px';
  await waitUntil(() => !!trigger() && root.activeElement === trigger(), 'collapse restores focus to trigger');
  const release = holdFrames();
  try {
    group.placement = 'start';
    await group.updateComplete;
    expect(!!drawer(), 'a vertical strip never needs the drawer').to.equal(false);
    expect(root.querySelector('[role="tablist"]')!.getAttribute('aria-orientation')).to.equal('vertical');
    expect(root.activeElement === tab('one')).to.equal(true);
  } finally { release(); }
  group.placement = 'top';
  group.mobileBreakpoint = 'invalid';
  await group.updateComplete;
  expect(!!drawer()).to.equal(false);
  group.removeAttribute('mobile-breakpoint');
  await waitUntil(() => !!drawer());
  group.overflow = 'scroll';
  await group.updateComplete;
  expect(!!drawer(), 'scroll mode leaves the drawer immediately').to.equal(false);
});

it('returns a focused outgoing panel to the closed drawer trigger after a programmatic selection', async () => {
  const { group, root, drawer, trigger } = await groupFixture();
  const next = document.createElement('button');
  next.textContent = 'Next section';
  group.querySelector('lr-tab-panel[name="one"]')!.append(next);
  await focusByKeyboard(next);
  next.addEventListener('click', () => group.show('two'));
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => group.active === 'two' && root.activeElement === trigger());
  expect(drawer()!.open).to.equal(false);
  expect(root.querySelector('[role="tabpanel"]:not([hidden])')?.getAttribute('aria-label')).to.equal('Two');
});

it('keeps focus and selection intact when an open drawer returns to the desktop strip', async () => {
  const { group, root, drawer, trigger, tab } = await groupFixture();
  group.removeAttribute('aria-label');
  group.strings = { navigation: 'Choose a section' };
  await waitUntil(() => trigger()!.getAttribute('aria-label') === 'Choose a section');
  await focusByKeyboard(trigger()!);
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => trigger()!.getAttribute('aria-expanded') === 'true');
  await waitUntil(() => root.activeElement === tab('one'), 'the modal initially focuses its selected tab');
  group.style.inlineSize = '500px';
  await waitUntil(() => !drawer() && root.activeElement === tab('one'), 'expansion restores focus to desktop tab');
  expect(group.active).to.equal('one');
  group.style.inlineSize = '300px';
  await waitUntil(() => !!drawer());
  expect(drawer()!.open).to.equal(false);
  expect(trigger()!.getAttribute('aria-expanded')).to.equal('false');
});
