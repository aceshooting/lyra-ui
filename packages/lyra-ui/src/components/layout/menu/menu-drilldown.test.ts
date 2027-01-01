import { aTimeout, expect, fixture, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-dropdown.js';
import '../../lr-context-menu.js';
import type { LyraMenu } from '../../lr-menu.js';
import type { LyraMenuItem } from '../../lr-menu-item.js';

const MENU = (attributes: string): string => `<lr-menu id="root" label="Actions" ${attributes}>
  <input slot="header" id="filter" aria-label="Filter">
  <lr-menu-item id="rename">Rename</lr-menu-item><hr>
  <lr-menu-item id="share">Share<lr-menu slot="submenu" id="level1" label="Share options">
    <lr-menu-item id="email">Email</lr-menu-item>
    <lr-menu-item id="more">More<lr-menu slot="submenu" id="level2">
      <lr-menu-item id="teams">Teams</lr-menu-item>
    </lr-menu></lr-menu-item>
  </lr-menu></lr-menu-item>
  <lr-menu-item id="move">Move<lr-menu slot="submenu" id="other"><lr-menu-item id="folder">Folder</lr-menu-item></lr-menu></lr-menu-item>
</lr-menu>`;
const DRILL = 'submenu-layout="drilldown"';

const one = <T extends HTMLElement = LyraMenuItem>(root: ParentNode, id: string): T => root.querySelector<T>(`#${id}`)!;
const back = (level: LyraMenu): LyraMenuItem | null => level.shadowRoot!.querySelector('[part="back"]');
/** The focused row, as the id of its element, or `back <level>`. */
const focused = (): string => {
  const active = document.activeElement;
  return active?.localName === 'lr-menu' ? `back ${active.id}` : active?.id || active?.localName || '';
};
/** The rows, header and footer that are shown, in document order. */
const shown = (root: ParentNode): string => ['rename', 'share', 'email', 'more', 'teams', 'move', 'folder', 'filter']
  .filter((id) => {
    const element = one(root, id);
    const row = element.shadowRoot?.querySelector('[part="base"]') ?? element;
    return row.checkVisibility() && getComputedStyle(row).clipPath === 'none';
  }).join();
const mount = async (markup = MENU(DRILL)): Promise<HTMLElement> => {
  const root = await fixture<HTMLElement>(`<div>${markup}</div>`);
  await waitUntil(() => one(root, 'share').hasSubmenu && one(root, 'more').hasSubmenu, 'the submenus are known');
  return root;
};
const press = async (key: string, expected: string): Promise<void> => {
  await sendKeys({ press: key });
  await waitUntil(() => focused() === expected, `${key} leads to "${focused()}", not "${expected}"`);
};

describe('lr-menu submenu-layout="drilldown"', () => {
  for (const [dir, into, out] of [['ltr', 'ArrowRight', 'ArrowLeft'], ['rtl', 'ArrowLeft', 'ArrowRight']] as const) {
    it(`goes down and up with the keys in ${dir}`, async () => {
      const root = await mount(`<div dir="${dir}">${MENU(DRILL)}</div>`);
      await focusByKeyboard(one(root, 'share'));
      await press('Enter', 'email');
      expect(shown(root)).to.equal('email,more');
      await press(into, 'email');
      await press('ArrowDown', 'more');
      await press(into, 'teams');
      expect(shown(root)).to.equal('teams');
      await press('Escape', 'more');
      expect(shown(root)).to.equal('email,more');
      await press(' ', 'teams');
      await press(out, 'more');
      await press('Home', 'back level1');
      await press('Enter', 'share');
      expect(shown(root)).to.equal('rename,share,move,filter');
      expect(back(one<LyraMenu>(root, 'level1'))!.checkVisibility()).to.equal(false);
    });
  }

  it('opens with a click, not on hover, and goes back with a click on the first row', async () => {
    const root = await mount();
    const share = one(root, 'share');
    share.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true, pointerType: 'mouse' }));
    // wait-reason: longer than the hover delay of a menu, after which nothing may have opened.
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(share.submenuOpen).to.equal(false);
    share.focus();
    share.click();
    await waitUntil(() => focused() === 'email', `focus is on "${focused()}"`);
    const level = one<LyraMenu>(root, 'level1');
    const first = back(level)!;
    await first.updateComplete;
    expect([first.getAttribute('role'), first.getAttribute('aria-label'), first.textContent!.trim()]).to.deep.equal(['menuitem', 'Back: Share', 'Share']);
    level.strings = { menuBack: '{label}, retour' };
    await level.updateComplete;
    expect(back(level)!.getAttribute('aria-label')).to.equal('Share, retour');
    let selected = 0;
    root.addEventListener('lr-select', () => { selected += 1; });
    first.click();
    await waitUntil(() => focused() === 'share', `focus is on "${focused()}"`);
    expect([selected, shown(root)]).to.deep.equal([0, 'rename,share,move,filter']);
  });

  it('keeps the focused back row in sync when the parent is renamed', async () => {
    const root = await mount();
    const share = one(root, 'share');
    const level = one<LyraMenu>(root, 'level1');
    await focusByKeyboard(share);
    await press('Enter', 'email');
    await press('Home', 'back level1');
    share.firstChild!.textContent = 'Send';
    await waitUntil(() => share.getTextLabel() === 'Send', 'the parent has the new label');
    await level.updateComplete;
    const row = back(level)!;
    expect([row.textContent!.trim(), row.getAttribute('aria-label')]).to.deep.equal(['Send', 'Back: Send']);
    expect(focused()).to.equal('back level1');
    await press('Enter', 'share');
  });

  it('is accessible and fits its panel on every level, also at 320 px with long labels', async () => {
    const root = await mount(`<div style="inline-size: 320px">${MENU(DRILL)}</div>`);
    one(root, 'email').append(' with a label that is much longer than the panel is wide');
    const menu = one<LyraMenu>(root, 'root');
    for (const id of ['share', 'more']) {
      await one(root, id).openSubmenu('first');
      const surfaceElement = one<LyraMenu>(root, id === 'share' ? 'level1' : 'level2').shadowRoot!.querySelector('.submenu-surface')!;
      await Promise.all(surfaceElement.getAnimations().map((animation) => animation.finished));
      await expect(menu).to.be.accessible();
      const covered = one(root, id);
      expect(['role', 'aria-label', 'aria-expanded', 'aria-haspopup', 'tabindex'].filter((name) => covered.hasAttribute(name)), 'only the open level is exposed').to.deep.equal([]);
      expect(menu.shadowRoot!.querySelector('[part="list"]')!.hasAttribute('role')).to.equal(false);
      const [panel, surface] = [menu, surfaceElement]
        .map((element) => element.getBoundingClientRect());
      expect(panel!.width).to.be.at.most(320);
      expect(surface!.right).to.be.at.most(panel!.right + 0.5);
      expect(surface!.bottom).to.be.at.most(panel!.bottom + 0.5);
    }
  });

  it('emits one selection from a level and returns to the first level', async () => {
    const root = await mount();
    const selected: string[] = [];
    root.addEventListener('lr-select', (event) => { selected.push((event as CustomEvent<{ item: HTMLElement }>).detail.item.id); });
    await focusByKeyboard(one(root, 'share'));
    await press('Enter', 'email');
    await press('Enter', 'share');
    expect([selected, shown(root)]).to.deep.equal([['email'], 'rename,share,move,filter']);
  });

  it('keeps focus in the menu when a level or its row goes', async () => {
    const root = await mount();
    const open = async (): Promise<void> => {
      await focusByKeyboard(one(root, 'share'));
      await press('Enter', 'email');
      await press('ArrowDown', 'more');
      await press('Enter', 'teams');
    };
    await open();
    await one(root, 'share').closeSubmenu();
    expect(focused()).to.equal('share');
    await open();
    await one(root, 'move').openSubmenu('none');
    await waitUntil(() => focused() === 'folder', `focus is on "${focused()}"`);
    expect(shown(root)).to.equal('folder');
    await press('Escape', 'move');
    await open();
    one(root, 'share').style.display = 'none';
    await waitUntil(() => focused() === 'move', `focus is on "${focused()}"`);
    one(root, 'share').style.display = '';
    await open();
    one(root, 'share').remove();
    await waitUntil(() => focused() === 'move', `focus is on "${focused()}"`);
  });

  it('goes to a new item when every item is replaced under an open level', async () => {
    const root = await mount();
    await focusByKeyboard(one(root, 'share'));
    await press('Enter', 'email');
    one(root, 'root').replaceChildren(...['new-a', 'new-b'].map((id) => Object.assign(document.createElement('lr-menu-item'), { id, textContent: id })));
    await waitUntil(() => focused() === 'new-b', `focus is on "${focused()}"`);
  });

  it('leaves focus outside alone, and Tab enters the open level', async () => {
    const root = await mount(`<button id="before">Before</button>${MENU(DRILL)}<button id="after">After</button>`);
    await focusByKeyboard(one(root, 'before'));
    await one(root, 'share').openSubmenu('none');
    expect([focused(), shown(root)]).to.deep.equal(['before', 'email,more']);
    await press('Tab', 'email');
    await press('Shift+Tab', 'filter');
    expect(shown(root)).to.equal('rename,share,move,filter');
    await one(root, 'share').openSubmenu('first');
    one<LyraMenu>(root, 'root').submenuLayout = 'flyout';
    await waitUntil(() => focused() === 'share' && !one(root, 'share').submenuOpen, `focus is on "${focused()}"`);
  });

  it('keeps the drilldown level open when the pointer leaves and focus is outside', async () => {
    const root = await mount(`<button id="before">Before</button>${MENU(DRILL)}`);
    const menu = one<LyraMenu>(root, 'root');
    const share = one(root, 'share');
    const list = menu.shadowRoot!.querySelector('[part="list"]')!;
    await focusByKeyboard(one(root, 'before'));
    share.click();
    await waitUntil(() => share.submenuOpen && shown(root) === 'email,more');
    expect(focused()).to.equal('before');

    list.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    // wait-reason: negative assertion; a flyout would close after its 300ms pointer-leave delay.
    await aTimeout(400);
    expect([share.submenuOpen, shown(root), focused()]).to.deep.equal([true, 'email,more', 'before']);
  });

  it('has a tab stop after a touch click without focus, and gives it back', async () => {
    const root = await mount(`<button id="before">Before</button>${MENU(DRILL)}<button id="after">After</button>`);
    await focusByKeyboard(one(root, 'before'));
    const row = one(root, 'share').shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    for (const type of ['pointerdown', 'pointerup']) row.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, pointerType: 'touch' }));
    row.click();
    await waitUntil(() => shown(root) === 'email,more', `shown: ${shown(root)}`);
    await one(root, 'share').openSubmenu('none');
    expect(focused()).to.equal('before');
    await press('Tab', 'email');
    await press('Escape', 'share');
    expect([one(root, 'share').getAttribute('role'), one(root, 'share').tabIndex]).to.deep.equal(['menuitem', 0]);
  });

  it('returns focus to the row whose submenu is removed, and to the next or the previous row when the row is removed', async () => {
    const root = await mount();
    const open = async (id: string, first: string): Promise<void> => {
      await focusByKeyboard(one(root, id));
      await press('Enter', first);
    };
    await open('share', 'email');
    await press('ArrowDown', 'more');
    await press('Enter', 'teams');
    one(root, 'level2').remove();
    await waitUntil(() => focused() === 'more', `focus is on "${focused()}"`);
    one(root, 'level1').remove();
    await waitUntil(() => focused() === 'share', `focus is on "${focused()}"`);
    await open('move', 'folder');
    one(root, 'move').remove();
    await waitUntil(() => focused() === 'share', `focus is on "${focused()}"`);
  });

  for (const place of ['the way back', 'the header', 'the footer', 'nowhere']) {
    it(`returns focus to the row when a level is removed with focus on ${place}`, async () => {
      const root = await mount(MENU(DRILL).replace('label="Share options">', '$&<input slot="header" id="find"><button slot="footer" id="all">All</button>'));
      const level = one<LyraMenu>(root, 'level1');
      await focusByKeyboard(one(root, 'share'));
      await press('Enter', 'email');
      if (place === 'the way back') await press('ArrowUp', 'back level1');
      else if (place === 'nowhere') one(root, 'email').blur();
      else await focusByKeyboard(one(root, place === 'the header' ? 'find' : 'all'));
      await level.updateComplete;
      level.remove();
      await waitUntil(() => one(root, 'share').getAttribute('role') === 'menuitem', 'the first level is shown');
      const expected = place === 'nowhere' ? 'body' : 'share';
      await waitUntil(() => focused() === expected, `focus is on "${focused()}"`);
    });
  }

  it('leaves focus alone when a level is removed by the element that has just taken it', async () => {
    const root = await mount(`${MENU(DRILL)}<button id="remove">Remove</button>`);
    const remove = one(root, 'remove');
    await focusByKeyboard(one(root, 'share'));
    await press('Enter', 'email');
    remove.addEventListener('focus', () => {
      remove.remove();
      one(root, 'level1').remove();
    });
    remove.focus();
    await waitUntil(() => one(root, 'share').getAttribute('role') === 'menuitem', 'the first level is shown');
    await one<LyraMenu>(root, 'root').updateComplete;
    expect(focused()).to.equal('body');
  });

  for (const how of ['is taken out of its slot', 'is replaced in it']) {
    it(`returns focus to the row when a level ${how}`, async () => {
      const root = await mount(MENU(DRILL).replace('label="Share options">', '$&<input slot="header" id="find">'));
      await focusByKeyboard(one(root, 'share'));
      await press('Enter', 'email');
      await focusByKeyboard(one(root, 'find'));
      const level = one<LyraMenu>(root, 'level1');
      if (how === 'is replaced in it') level.insertAdjacentHTML('beforebegin', '<lr-menu slot="submenu"><lr-menu-item>New</lr-menu-item></lr-menu>');
      level.removeAttribute('slot');
      await waitUntil(() => focused() === 'share', `focus is on "${focused()}"`);
    });
  }

  it('returns focus to the row when its last direct submenu item is removed', async () => {
    const root = await fixture<HTMLElement>(`<div><lr-menu ${DRILL}><lr-menu-item>Rename</lr-menu-item>
      <lr-menu-item id="share">Share<lr-menu-item id="email" slot="submenu">Email</lr-menu-item></lr-menu-item></lr-menu></div>`);
    await waitUntil(() => one(root, 'share').hasSubmenu, 'the submenu is known');
    await focusByKeyboard(one(root, 'share'));
    await press('Enter', 'email');
    one(root, 'email').remove();
    await waitUntil(() => focused() === 'share', `focus is on "${focused()}"`);
  });

  for (const id of ['email', 'find', 'all']) for (const first of ['element', 'slot', 'element, but not from another one']) {
    it(`returns focus to the row when a level loses its focused #${id} and its slot, first the ${first}`, async () => {
      const root = await mount(`${MENU(DRILL).replace('label="Share options">', '$&<input slot="header" id="find"><button slot="footer" id="all">All</button>')}<button id="outside">Outside</button>`);
      await focusByKeyboard(one(root, 'share'));
      await press('Enter', 'email');
      if (id !== 'email') await focusByKeyboard(one(root, id));
      const level = one<LyraMenu>(root, 'level1');
      await level.updateComplete;
      const steps = [() => one(root, id).remove(), () => level.removeAttribute('slot')];
      for (const step of first === 'slot' ? steps.reverse() : steps) step();
      const taken = first === 'element, but not from another one';
      if (taken) one(root, 'outside').focus();
      await waitUntil(() => one(root, 'share').getAttribute('role') === 'menuitem', 'the first level is shown');
      await waitUntil(() => focused() === (taken ? 'outside' : 'share'), `focus is on "${focused()}"`);
    });
  }

  it('closes its dropdown when the only row is removed', async () => {
    const root = await fixture<HTMLElement>(`<div><lr-dropdown><button slot="trigger" id="trigger">Open</button><lr-menu ${DRILL}>
      <lr-menu-item id="share">Share<lr-menu slot="submenu"><lr-menu-item id="email">Email</lr-menu-item></lr-menu></lr-menu-item>
    </lr-menu></lr-dropdown></div>`);
    await waitUntil(() => one(root, 'share').hasSubmenu, 'the submenu is known');
    await focusByKeyboard(one(root, 'trigger'));
    await press('Enter', 'share');
    await press('Enter', 'email');
    one(root, 'share').remove();
    await waitUntil(() => focused() === 'trigger', `focus is on "${focused()}"`);
  });

  for (const [what, attributes, expected] of [
    ['aria-label', 'aria-label="Share options"', 'Back: Share options'],
    ['aria-labelledby', 'aria-labelledby="name"', 'Back: Share this page'],
  ] as const) {
    it(`names the way back after the ${what} of its row`, async () => {
      const root = await mount(`<span id="name">Share this page</span>${MENU(DRILL).replace('id="share"', `id="share" ${attributes}`)}`);
      await one(root, 'share').openSubmenu('first');
      expect(back(one<LyraMenu>(root, 'level1'))!.getAttribute('aria-label')).to.equal(expected);
      await expect(one(root, 'root')).to.be.accessible();
    });
  }

  for (const tag of ['lr-dropdown', 'lr-context-menu'] as const) {
    it(`tries to move no focus when ${tag} closes with focusTrigger: false`, async () => {
      const root = await mount(`<${tag} id="shell"><button slot="trigger" id="trigger">Open</button>${MENU(DRILL)}</${tag}>`);
      const shell = one<HTMLElement & { open: boolean; show(): Promise<void>; showAt(point: { x: number; y: number }): void; hide(options: { focusTrigger: boolean }): Promise<void> }>(root, 'shell');
      if (tag === 'lr-dropdown') await shell.show();
      else shell.showAt({ x: 10, y: 10 });
      await waitUntil(() => shell.open && one(root, 'share').checkVisibility({ visibilityProperty: true }), 'it is open');
      await one(root, 'share').openSubmenu('first');
      await focusByKeyboard(one(root, 'email'));
      const moves: string[] = [];
      root.addEventListener('focusin', (event) => { moves.push((event.target as HTMLElement).id); });
      // The closing popup is inert already, so an attempt to focus the row fires no event.
      one(root, 'share').focus = () => { moves.push('share'); };
      await shell.hide({ focusTrigger: false });
      await waitUntil(() => !one(root, 'share').submenuOpen, 'the submenu is closed');
      expect(moves).to.deep.equal([]);
    });
  }

  for (const tag of ['lr-dropdown', 'lr-context-menu'] as const) {
    it(`works in ${tag}, whose Escape closes it from the first level only`, async () => {
      const root = await mount(tag === 'lr-dropdown'
        ? `<lr-dropdown id="shell"><button slot="trigger" id="trigger">Open</button>${MENU(DRILL)}</lr-dropdown>`
        : `<lr-context-menu id="shell"><button slot="trigger" id="trigger">Open</button>${MENU(DRILL)}</lr-context-menu>`);
      const shell = one<HTMLElement & { open: boolean; show?(): void; showAt?(point: { x: number; y: number }): void }>(root, 'shell');
      await focusByKeyboard(one(root, 'trigger'));
      const open = async (): Promise<void> => {
        if (tag === 'lr-dropdown') await sendKeys({ press: 'Enter' });
        else shell.showAt!({ x: 10, y: 10 });
        await waitUntil(() => shell.open && focused() === 'rename', `focus is on "${focused()}"`);
      };
      await open();
      await press('ArrowDown', 'share');
      await press('Enter', 'email');
      expect(shown(root)).to.equal('email,more');
      await press('Escape', 'share');
      expect(shell.open).to.equal(true);
      await press('Enter', 'email');
      await press('Enter', 'trigger');
      await waitUntil(() => !shell.open, 'the selection closes it');
      await open();
      expect(shown(root)).to.equal('rename,share,move,filter');
      await press('Escape', 'trigger');
    });
  }

  it('changes nothing without the attribute', async () => {
    const root = await mount(MENU(''));
    await focusByKeyboard(one(root, 'share'));
    await press('ArrowRight', 'email');
    const level = one<LyraMenu>(root, 'level1');
    expect([level.submenuLayout, shown(root), back(level), getComputedStyle(level.shadowRoot!.querySelector('.submenu-surface')!).position])
      .to.deep.equal(['flyout', 'rename,share,email,more,move,filter', null, 'fixed']);
  });

  it('slides only where motion is allowed', async () => {
    const root = await mount(`<div data-lr-motion="reduce">${MENU(DRILL)}</div>${MENU(DRILL).replace(/id="/g, 'id="free-')}`);
    const names: string[] = [];
    for (const id of ['share', 'free-share']) {
      const row = one(root, id);
      await waitUntil(() => row.hasSubmenu, 'the submenu is known');
      await row.openSubmenu('none');
      names.push(getComputedStyle(row.querySelector('lr-menu')!.shadowRoot!.querySelector('.submenu-surface')!).animationName);
    }
    expect(names).to.deep.equal(['none', matchMedia('(prefers-reduced-motion: reduce)').matches ? 'none' : 'lr-menu-drill']);
  });
});
