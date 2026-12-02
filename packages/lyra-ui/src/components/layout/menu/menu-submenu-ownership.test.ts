import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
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
