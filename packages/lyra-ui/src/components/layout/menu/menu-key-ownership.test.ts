import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraMenu } from '../../lr-menu.js';
import type { LyraMenuItem } from '../../lr-menu-item.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';

function press(target: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

const selections = (menu: LyraMenu): string[] => {
  const values: string[] = [];
  menu.addEventListener('lr-select', event => {
    event.preventDefault();
    values.push((event as CustomEvent<{ item: LyraMenuItem }>).detail.item.id);
  });
  return values;
};

const nested = (): Promise<LyraMenu> => fixture<LyraMenu>(html`<lr-menu label="Actions">
  <input slot="header" id="root-filter" aria-label="Filter actions" />
  <lr-menu-item id="share" value="share">Share
    <lr-menu slot="submenu" id="share-menu">
      <input slot="header" id="share-filter" aria-label="Filter targets" />
      <lr-menu-item id="more" value="more">More
        <lr-menu slot="submenu" id="more-menu">
          <input slot="header" id="more-filter" aria-label="Filter more" />
          <button id="plain" type="button">Plain</button>
          <lr-menu-item id="copy" value="copy">Copy</lr-menu-item>
        </lr-menu>
      </lr-menu-item>
    </lr-menu>
  </lr-menu-item>
  <lr-menu-item id="rename" value="rename">Rename</lr-menu-item>
</lr-menu>`);

describe('lr-menu key ownership', () => {
  it('leaves Escape to the page from the rows and header of an inline menu', async () => {
    const menu = await nested();
    expect(press(menu.querySelector('#rename')!, 'Escape').defaultPrevented).to.equal(false);
    expect(press(menu.querySelector('#root-filter')!, 'Escape').defaultPrevented).to.equal(false);
  });

  it('closes only the submenu whose header received Escape', async () => {
    const menu = await nested();
    const share = menu.querySelector<LyraMenuItem>('#share')!;
    const more = menu.querySelector<LyraMenuItem>('#more')!;
    await share.openSubmenu('none');
    await more.openSubmenu('none');
    expect(press(menu.querySelector('#more-filter')!, 'Escape').defaultPrevented).to.equal(true);
    await waitUntil(() => !more.submenuOpen, 'Escape did not close the inner submenu');
    expect(share.submenuOpen).to.equal(true);
    press(menu.querySelector('#share-filter')!, 'Escape');
    await waitUntil(() => !share.submenuOpen, 'Escape did not close the outer submenu');
  });

  it('keeps the outer submenu when Escape comes from a plain control inside the inner one', async () => {
    const menu = await nested();
    const share = menu.querySelector<LyraMenuItem>('#share')!;
    const more = menu.querySelector<LyraMenuItem>('#more')!;
    await share.openSubmenu('none');
    await more.openSubmenu('none');
    press(menu.querySelector('#plain')!, 'Escape');
    await share.updateComplete;
    expect(share.submenuOpen).to.equal(true);
  });

  it('matches typed letters only against rows that are available', async () => {
    const menu = await fixture<LyraMenu>(html`<lr-menu label="Actions">
      <lr-menu-item id="save" value="save">Save</lr-menu-item>
      <lr-menu-item id="rename" value="rename">Rename</lr-menu-item>
      <lr-menu-item id="remove" value="remove">Remove</lr-menu-item>
    </lr-menu>`);
    const save = menu.querySelector<LyraMenuItem>('#save')!;
    await focusByKeyboard(save);
    press(save, 'r');
    expect(document.activeElement?.id).to.equal('rename');
    const items = [...menu.querySelectorAll<LyraMenuItem>('lr-menu-item')];
    for (const item of items) item.disabled = true;
    await menu.updateComplete;
    press(save, 's');
    expect(items.map(item => item.tabIndex)).to.deep.equal([-1, -1, -1]);
  });

  it('leaves Shift+Enter on a link row to the browser and ignores a repeated Enter', async () => {
    const menu = await fixture<LyraMenu>(html`<lr-menu label="Actions">
      <lr-menu-item id="docs" href="#docs">Docs</lr-menu-item>
      <lr-menu-item id="save" value="save">Save</lr-menu-item>
    </lr-menu>`);
    const chosen = selections(menu);
    const docs = menu.querySelector<LyraMenuItem>('#docs')!;
    await focusByKeyboard(docs);
    expect(press(docs, 'Enter', { shiftKey: true }).defaultPrevented).to.equal(false);
    const save = menu.querySelector<LyraMenuItem>('#save')!;
    await focusByKeyboard(save);
    expect(press(save, 'Enter', { repeat: true }).defaultPrevented).to.equal(true);
    expect(chosen).to.deep.equal([]);
    press(save, 'Enter');
    expect(chosen).to.deep.equal(['save']);
  });

  it('does not activate the remembered row when a key lands on an unavailable one', async () => {
    const menu = await fixture<LyraMenu>(html`<lr-menu label="Actions">
      <lr-menu-item id="save" value="save">Save</lr-menu-item>
      <lr-menu-item id="archive" value="archive" disabled>Archive</lr-menu-item>
    </lr-menu>`);
    const chosen = selections(menu);
    await focusByKeyboard(menu.querySelector<LyraMenuItem>('#save')!);
    expect(press(menu.querySelector('#archive')!, 'Enter').defaultPrevented).to.equal(false);
    expect(chosen).to.deep.equal([]);
  });

  it('does not open the submenu of a row disabled while the pointer rested on it', async () => {
    const menu = await nested();
    const share = menu.querySelector<LyraMenuItem>('#share')!;
    const hover = (): boolean => share.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true, pointerType: 'mouse' }));
    hover();
    share.disabled = true;
    // wait-reason: the hover delay is 150 ms and nothing may open once it elapsed.
    await aTimeout(250);
    expect(share.submenuOpen).to.equal(false);
    share.disabled = false;
    await share.updateComplete;
    hover();
    await waitUntil(() => share.submenuOpen, 'an available row did not open its submenu on hover');
  });
});
