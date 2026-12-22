import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { nothing } from 'lit';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { alignmentKeyword } from '../../../../test/computed-alignment.js';
import { ignoreResizeObserverLoopErrors } from '../../../../test/resize-observer-noise.js';
import type { LyraNavigationMenu } from './navigation-menu.class.js';
import '../../lr-navigation-menu.js';

ignoreResizeObserverLoopErrors('automatic header layout can change block size');

async function header(order?: string, dir = 'ltr') {
  const frame = await fixture<HTMLDivElement>(html`<div class="action-menu-fixture" dir=${dir} style="width:320px">
    <style>
      .action-menu-fixture lr-navigation-menu-item { inline-size: 150px; }
      .action-menu-fixture lr-navigation-menu:state(compact) lr-navigation-menu-item { inline-size: 80px; }
      .action-menu-fixture button { inline-size: 100px; }
      .action-menu-fixture lr-navigation-menu:state(actions-compact) button { inline-size: 45px; }
      .action-menu-fixture lr-navigation-menu:state(actions-compact) .action-label { display: none; }
    </style>
    <lr-navigation-menu aria-label="Main" mobile-breakpoint="auto" auto-compact="labels"
      auto-compact-actions=${order ?? nothing}
      style="--lr-navigation-menu-gap:0px; --lr-navigation-menu-auto-collapse-margin:12px">
      <lr-navigation-menu-item href="#home"><span slot="start">⌂</span>Home</lr-navigation-menu-item>
      <button slot="actions" aria-label="Settings" title="Settings"><span aria-hidden="true">⚙</span><span class="action-label">Settings</span></button>
    </lr-navigation-menu>
  </div>`);
  const menu = frame.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
  const action = frame.querySelector<HTMLButtonElement>('button')!;
  async function resize(width: number, expected: { items?: boolean; actions?: boolean; collapsed?: boolean } = {}) {
    frame.style.width = `${width}px`;
    const matches = () => menu.matches(':state(compact)') === !!expected.items
      && menu.matches(':state(actions-compact)') === !!expected.actions
      && menu.collapsed === !!expected.collapsed;
    await waitUntil(matches, `layout at ${width}px: expected ${JSON.stringify(expected)}`);
    await nextFrame();
    expect(matches()).to.equal(true);
  }
  await menu.updateComplete;
  await nextFrame();
  return { frame, menu, action, resize };
}

for (const dir of ['ltr', 'rtl']) {
  for (const order of ['before-items', 'after-items']) {
    it(`measures actions ${order} through shrink and growth in ${dir}`, async () => {
      const { menu, action, resize } = await header(order, dir);
      expect(action.assignedSlot?.name).to.equal('actions');
      expect(action.assignedSlot?.closest('[role="list"]') === null).to.equal(true);
      await focusByKeyboard(action);
      const intermediate = order === 'before-items' ? { actions: true } : { items: true };
      await resize(200, intermediate);
      await resize(140, { items: true, actions: true });
      await resize(100, { collapsed: true, actions: true });
      expect(document.activeElement === action).to.equal(true);
      expect(action.getAttribute('aria-label')).to.equal('Settings');
      expect(action.querySelector<HTMLElement>('.action-label')!.offsetWidth).to.equal(0);
      expect(action.getBoundingClientRect().width).to.equal(45);
      menu.show();
      await menu.updateComplete;
      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
      action.dispatchEvent(escape);
      expect(escape.defaultPrevented).to.equal(false);
      expect(menu.expanded).to.equal(true);
      await resize(130, { collapsed: true, actions: true });
      await resize(145, { items: true, actions: true });
      await resize(250, intermediate);
      await resize(264);
      expect(document.activeElement === action).to.equal(true);
    });
  }
}

it('keeps slotted actions expanded without an action order and respects native disabling', async () => {
  const { menu, action, resize } = await header();
  await resize(160, { collapsed: true });
  expect(action.getBoundingClientRect().width).to.equal(100);
  action.disabled = true;
  expect(action.matches(':disabled')).to.equal(true);
  await expect(menu).to.be.accessible();
});

it('restores full actions when their order, slot or automatic breakpoint changes', async () => {
  const { menu, action, resize } = await header('before-items');
  await resize(200, { actions: true });
  menu.autoCompactActions = 'after-items';
  await resize(200, { items: true });
  menu.removeAttribute('auto-compact');
  await resize(200, { actions: true });
  action.remove();
  await resize(200);
  expect(menu.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!.hidden).to.equal(true);
  menu.append(action);
  await resize(200, { actions: true });
  menu.removeAttribute('auto-compact-actions');
  await resize(200, { collapsed: true });
  menu.autoCompactActions = 'before-items';
  menu.mobileBreakpoint = '220px';
  await resize(200, { collapsed: true });
  expect(action.getBoundingClientRect().width).to.equal(100);
});

it('remeasures a changed action label at its natural width with a relative inter-group gap', async () => {
  const { menu, action, resize } = await header('before-items');
  menu.removeAttribute('auto-compact');
  menu.style.setProperty('--lr-navigation-menu-gap', 'calc(5% + 5px)');
  action.style.inlineSize = 'max-content';
  action.style.minInlineSize = '30px';
  action.style.whiteSpace = 'nowrap';
  const label = action.querySelector('.action-label')!;
  label.textContent = 'Open your notification settings';
  await resize(180, { collapsed: true, actions: true });
  await resize(240, { actions: true });
  label.textContent = 'On';
  await resize(240);
  label.textContent = 'Open your notification settings';
  await resize(240, { actions: true });
});

it('applies --lr-navigation-menu-collapsed-justify and --lr-navigation-menu-collapsed-actions-inline-size when collapsed', async () => {
  const frame = await fixture<HTMLDivElement>(html`<div style="width: 220px">
    <lr-navigation-menu
      aria-label="Main"
      mobile-breakpoint="400px"
      style="--lr-navigation-menu-collapsed-justify: flex-end; --lr-navigation-menu-collapsed-actions-inline-size: 100%"
    >
      <lr-navigation-menu-item href="#home">Home</lr-navigation-menu-item>
      <button slot="actions" type="button">Account</button>
    </lr-navigation-menu>
  </div>`);
  const menu = frame.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
  await waitUntil(() => menu.collapsed, 'menu collapses below 400px');
  await menu.updateComplete;
  const base = menu.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const actions = menu.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!;
  expect(alignmentKeyword(getComputedStyle(base).justifyContent)).to.equal('flex-end');
  expect(Math.round(actions.getBoundingClientRect().width)).to.equal(Math.round(base.getBoundingClientRect().width));

  menu.style.removeProperty('--lr-navigation-menu-collapsed-justify');
  menu.style.removeProperty('--lr-navigation-menu-collapsed-actions-inline-size');
  expect(alignmentKeyword(getComputedStyle(base).justifyContent)).to.equal('space-between');
  expect(actions.getBoundingClientRect().width).to.be.lessThan(base.getBoundingClientRect().width);
});
