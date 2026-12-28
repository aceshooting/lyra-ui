import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { defineElement } from '../../../internal/prefix.js';
import { LyraMenuItem } from './menu-item.class.js';
import { LyraMenubarItem } from '../menubar/menubar-item.class.js';

// Only the classes: the page has no <lr-menu> until the last step.
defineElement('menu-item', LyraMenuItem);
defineElement('menubar-item', LyraMenubarItem);

/** An <lr-menu> that belongs to a registry of its own, whose waits the test counts and settles. */
function pendingMenu(): { menu: HTMLElement; waits: () => number; defined: () => void } {
  const menu = document.createElement('lr-menu');
  let waits = 0;
  let defined!: () => void;
  let settled = false;
  const wait = new Promise<void>((resolve) => { defined = () => { settled = true; resolve(); }; });
  Object.defineProperty(menu, 'customElementRegistry', { configurable: true, value: {
    get: () => (settled ? HTMLElement : undefined),
    whenDefined: () => {
      waits += 1;
      // Another wait after the definition would be the endless loop: leave it unsettled.
      return settled ? new Promise(() => undefined) : wait;
    },
  } });
  return { menu, waits: () => waits, defined };
}

const kinds = [
  { name: 'menu item', slot: 'submenu', create: () => new LyraMenuItem(), open: (item: LyraMenuItem | LyraMenubarItem) => (item as LyraMenuItem).openSubmenu('none') },
  { name: 'menubar item', slot: 'menu', create: () => new LyraMenubarItem(), open: (item: LyraMenuItem | LyraMenubarItem) => (item as LyraMenubarItem).openMenu('none') },
];

async function mount(kind: (typeof kinds)[number]) {
  const pending = pendingMenu();
  pending.menu.slot = kind.slot;
  const item = kind.create();
  item.append('File', pending.menu);
  await fixture(html`<div>${item}</div>`);
  await item.updateComplete;
  await waitUntil(() => pending.waits() > 0, 'waits with the registry of the menu');
  // The first slotchange events ask as well.
  await twoFrames();
  return { item, ...pending };
}

describe('a menu that is defined after its owner', () => {
  for (const kind of kinds) {
    it(`is not asked for again by a ${kind.name} when its definition brings no controller`, async () => {
      const { waits, defined } = await mount(kind);
      const before = waits();
      defined();
      // wait-reason: negative assertion, no further wait may follow the settled one
      await aTimeout(20);
      expect(waits()).to.equal(before);
    });
  }

  it('is attached once its own registry has it', async () => {
    const mounted = [];
    for (const kind of kinds) mounted.push({ kind, ...await mount(kind) });
    await import('../../lr-menu.js');
    for (const { kind, item, menu, defined } of mounted) {
      defined();
      await waitUntil(async () => {
        await kind.open(item);
        return menu.matches(':defined') && item.getAttribute('aria-expanded') === 'true';
      }, `the ${kind.name} opens its menu`);
    }
  });
});
