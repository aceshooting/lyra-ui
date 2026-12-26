import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-menubar.js';
import '../../lr-menubar-item.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-dropdown.js';
import '../../lr-dialog.js';
import type { LyraMenubarItem } from '../../lr-menubar-item.js';
import type { LyraMenu } from '../../lr-menu.js';
import type { LyraMenuItem } from '../../lr-menu-item.js';
import type { LyraDropdown } from '../../lr-dropdown.js';
import type { LyraDialog } from '../../lr-dialog.js';

describe('menubar and submenu nested modal focus return', () => {
  beforeEach(() => setReducedMotion('reduce'));
  afterEach(() => setReducedMotion('no-preference'));

  it('returns focus to the menubar item when a modal dialog opened from a menubar menu closes', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-menubar data-lr-theme-scope label="Application" style="--lr-transition-fast: 0ms">
          <lr-menubar-item id="file-item">
            File
            <lr-menu slot="menu">
              <lr-menu-item id="open-dialog" value="open">Open dialog</lr-menu-item>
            </lr-menu>
          </lr-menubar-item>
        </lr-menubar>
        <lr-dialog label="From menubar"><button id="inside">Inside</button></lr-dialog>
      </div>
    `);
    const fileItem = wrapper.querySelector<LyraMenubarItem>('#file-item')!;
    const openItem = wrapper.querySelector<LyraMenuItem>('#open-dialog')!;
    const dialog = wrapper.querySelector<LyraDialog>('lr-dialog')!;
    await waitUntil(() => fileItem.hasMenu);

    fileItem.addEventListener('lr-select', () => {
      void dialog.show();
    });

    fileItem.click();
    await waitUntil(() => fileItem.getAttribute('aria-expanded') === 'true');
    openItem.focus();
    openItem.click();
    await waitUntil(() => dialog.open);
    await dialog.updateComplete;

    await dialog.close();
    await waitUntil(() => !dialog.open);
    expect(document.activeElement === fileItem, 'focus returns to the owning menubar item').to.equal(true);
  });

  it('returns focus to the dropdown trigger when a modal dialog opened from a nested submenu closes', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-dropdown id="dd">
          <button slot="trigger" id="trigger">Actions</button>
          <lr-menu id="root-menu">
            <lr-menu-item id="parent-item" value="more">
              More
              <lr-menu slot="submenu" id="sub-menu">
                <lr-menu-item id="sub-action" value="modal">Open modal</lr-menu-item>
              </lr-menu>
            </lr-menu-item>
          </lr-menu>
        </lr-dropdown>
        <lr-dialog label="From submenu"><button id="inside">Inside</button></lr-dialog>
      </div>
    `);
    const dropdown = wrapper.querySelector<LyraDropdown>('#dd')!;
    const trigger = wrapper.querySelector<HTMLButtonElement>('#trigger')!;
    const parentItem = wrapper.querySelector<LyraMenuItem>('#parent-item')!;
    const subMenu = wrapper.querySelector<LyraMenu>('#sub-menu')!;
    const subAction = wrapper.querySelector<LyraMenuItem>('#sub-action')!;
    const dialog = wrapper.querySelector<LyraDialog>('lr-dialog')!;

    subMenu.addEventListener('lr-select', () => {
      void dialog.show();
      dropdown.open = false;
    });

    trigger.focus();
    dropdown.open = true;
    await dropdown.updateComplete;
    await waitUntil(() => dropdown.open);
    await parentItem.openSubmenu('first');
    subAction.focus();
    subAction.click();
    await waitUntil(() => dialog.open);
    await dialog.updateComplete;

    await dialog.close();
    await waitUntil(() => !dialog.open);
    expect(document.activeElement === trigger, 'focus returns to the dropdown trigger rather than document.body').to.equal(true);
  });
});
