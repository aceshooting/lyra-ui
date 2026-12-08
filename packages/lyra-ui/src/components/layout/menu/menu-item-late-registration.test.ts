import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
// Only the item is registered up front: `<lr-menu>` arrives later, as it can under lazy loading.
import '../../lr-menu-item.js';
import type { LyraMenuItem } from './menu-item.class.js';

it('connects a submenu whose menu is defined after the item', async () => {
  const root = await fixture<HTMLElement>(html`<div role="menu" aria-label="Actions">
    <lr-menu-item id="authored" type="checkbox">Share<lr-menu slot="submenu"><lr-menu-item>Email</lr-menu-item></lr-menu></lr-menu-item>
    <lr-menu-item id="direct">Export<lr-menu-item slot="submenu">PDF</lr-menu-item></lr-menu-item>
  </div>`);
  const authored = root.querySelector<LyraMenuItem>('#authored')!;
  const direct = root.querySelector<LyraMenuItem>('#direct')!;
  await waitUntil(() => authored.hasSubmenu && direct.hasSubmenu, 'both rows see their submenu content');
  await nextFrame();
  expect(customElements.get('lr-menu') === undefined, 'the menu is still undefined').to.equal(true);

  // Assigned submenu content already makes the row a disclosure, not a checkbox action.
  let changeRequests = 0;
  authored.addEventListener('lr-menu-item-change-request', () => changeRequests++);
  authored.select();
  expect(changeRequests).to.equal(0);
  expect(authored.checked).to.equal(false);

  await import('../../lr-menu.js');
  for (const item of [authored, direct]) {
    await waitUntil(async () => {
      await item.openSubmenu('none');
      return item.submenuOpen;
    }, `${item.id} opens once the menu is defined`);
    await item.closeSubmenu();
  }
});
