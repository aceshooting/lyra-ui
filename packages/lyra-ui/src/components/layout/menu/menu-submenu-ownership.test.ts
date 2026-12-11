import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraMenubarItem } from '../../lr-menubar-item.js';
import '../../lr-menubar.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import type { LyraMenu } from '../../lr-menu.js';
import type { LyraMenuItem } from '../../lr-menu-item.js';

it('moves a live submenu to another item and returns Escape focus to its new owner', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Document actions">
      <lr-menu-item id="share">
        Share
        <lr-menu slot="submenu" id="child" label="Sharing actions">
          <lr-menu-item id="email">Email</lr-menu-item>
        </lr-menu>
      </lr-menu-item>
      <lr-menu-item id="send">Send</lr-menu-item>
    </lr-menu>
  `);
  const share = menu.querySelector<LyraMenuItem>('#share')!;
  const send = menu.querySelector<LyraMenuItem>('#send')!;
  const child = menu.querySelector<LyraMenu>('#child')!;
  await share.openSubmenu('none');
  expect(share.submenuOpen).to.equal(true);

  send.append(child);
  await waitUntil(() => !share.submenuOpen && !share.hasSubmenu && send.hasSubmenu);
  await send.openSubmenu('first');
  const email = child.querySelector<LyraMenuItem>('#email')!;
  await waitUntil(() => document.activeElement === email);
  expect(send.submenuOpen).to.equal(true);
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => !send.submenuOpen && document.activeElement === send);
  expect(share.submenuOpen).to.equal(false);
});

it('moves a menu from an open menubar into a submenu and repairs focus after an action disappears', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-menubar label="Application"><lr-menubar-item id="title">File
      <lr-menu slot="menu" label="File actions">
        <lr-menu-item id="open">Open</lr-menu-item><lr-menu-item id="save">Save</lr-menu-item>
      </lr-menu>
    </lr-menubar-item></lr-menubar>
    <lr-menu label="Document"><lr-menu-item id="actions">Actions</lr-menu-item></lr-menu>
  </div>`);
  const title = wrapper.querySelector<LyraMenubarItem>('#title')!;
  const actions = wrapper.querySelector<LyraMenuItem>('#actions')!;
  const popup = title.querySelector<LyraMenu>('lr-menu')!;
  await waitUntil(() => title.hasMenu);
  await focusByKeyboard(title);
  await sendKeys({ press: 'ArrowDown' });
  await waitUntil(() => document.activeElement?.id === 'open');
  popup.slot = 'submenu';
  actions.append(popup);
  await waitUntil(() => !title.hasMenu && actions.hasSubmenu);
  await actions.openSubmenu('first');
  await waitUntil(() => document.activeElement?.id === 'open');
  popup.querySelector('#open')!.remove();
  await waitUntil(() => document.activeElement?.id === 'save');
  expect(popup.querySelector<LyraMenuItem>('#save')!.tabIndex).to.equal(0);
  expect(title.menuOpen).to.equal(false);
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => !actions.submenuOpen && document.activeElement === actions);
});
