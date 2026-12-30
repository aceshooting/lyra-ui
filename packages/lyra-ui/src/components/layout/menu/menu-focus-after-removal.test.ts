import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-dropdown.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-menubar.js';

type Host = HTMLElement & { updateComplete: Promise<unknown> } & Record<string, unknown>;
const settle = async (host: Host): Promise<void> => { await host.updateComplete; await nextFrame(); await host.updateComplete; };

it('lr-menu goes to the nearest item, and items that arrive late leave a header field alone', async () => {
  const menu = await fixture<Host>(html`<lr-menu>${['a', 'b', 'c', 'd'].map((id) => html`<lr-menu-item id=${id}>${id}</lr-menu-item>`)}</lr-menu>`);
  await settle(menu);
  const item = (id: string) => menu.querySelector<Host>(`#${id}`)!;
  await focusByKeyboard(item('c'));
  item('c').remove();
  await waitUntil(() => document.activeElement?.id === 'd', 'after a removal');
  item('d')['disabled'] = true;
  await waitUntil(() => document.activeElement?.id === 'b', 'after disabling the last item');

  const dropdown = await fixture<Host>(html`<lr-dropdown><button slot="trigger">Open</button>
    <lr-menu><input slot="header" aria-label="Filter"></lr-menu></lr-dropdown>`);
  dropdown['open'] = true;
  await settle(dropdown);
  const input = dropdown.querySelector('input')!;
  await waitUntil(() => { input.focus(); return document.activeElement === input; });
  const late = document.createElement('lr-menu-item') as unknown as Host;
  late.textContent = 'Late';
  dropdown.querySelector('lr-menu')!.append(late);
  await settle(dropdown);
  expect(document.activeElement === input).to.equal(true);
  expect(late.tabIndex).to.equal(0);
});

for (const [name, from, removed, to] of [
  ['the next item that is left', 'c', ['a', 'c'], 'd'],
  ['the item before when no later one is left', 'd', ['a', 'd', 'e'], 'c'],
] as const) {
  it(`lr-menu goes to ${name} when several items are removed at once`, async () => {
    const menu = await fixture<Host>(html`<lr-menu>${['a', 'b', 'c', 'd', 'e'].map((id) => html`<lr-menu-item id=${id}>${id}</lr-menu-item>`)}</lr-menu>`);
    await settle(menu);
    await focusByKeyboard(menu.querySelector<Host>(`#${from}`)!);
    for (const id of removed) menu.querySelector(`#${id}`)!.remove();
    await waitUntil(() => document.activeElement?.localName === 'lr-menu-item');
    expect(document.activeElement!.id).to.equal(to);
  });
}

for (const binding of ['for', 'forElement'] as const) {
  it(`lr-menu gives late items the focus asked for on a trigger bound by ${binding}`, async () => {
    const root = await fixture(html`<div><button id="late-trigger">Open</button><lr-dropdown><lr-menu></lr-menu></lr-dropdown></div>`);
    const button = root.querySelector('button')!;
    const dropdown = root.querySelector<Host>('lr-dropdown')!;
    dropdown[binding] = binding === 'for' ? button.id : button;
    await settle(dropdown);
    await focusByKeyboard(button);
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true, cancelable: true }));
    await waitUntil(() => dropdown['open']);
    await settle(dropdown);
    button.focus();
    for (const id of ['first', 'last']) dropdown.querySelector('lr-menu')!.append(Object.assign(document.createElement('lr-menu-item'), { id, textContent: id }));
    await waitUntil(() => document.activeElement?.localName === 'lr-menu-item');
    expect(document.activeElement!.id).to.equal('last');
  });
}

const nested = async (dir: string, layout = 'flyout'): Promise<(id: string) => Host> => {
  const root = await fixture<HTMLElement>(html`<div dir=${dir}><lr-menu id="root" submenu-layout=${layout}>
    <lr-menu-item id="first">First</lr-menu-item>
    <lr-menu-item id="opener">Share<lr-menu slot="submenu" id="level1">
      <lr-menu-item id="email">Email</lr-menu-item>
      <lr-menu-item id="more">More<lr-menu slot="submenu" id="level2"><lr-menu-item id="teams">Teams</lr-menu-item></lr-menu></lr-menu-item>
    </lr-menu></lr-menu-item>
    <lr-menu-item id="off" disabled>Off</lr-menu-item>
    <lr-menu-item id="last">Last</lr-menu-item>
  </lr-menu><button id="outside">Outside</button></div>`);
  const one = (id: string): Host => root.querySelector<Host>(`#${id}`)!;
  await waitUntil(() => one('opener')['hasSubmenu'] && one('more')['hasSubmenu'], 'the submenus are known');
  await focusByKeyboard(one('opener'));
  await sendKeys({ press: dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight' });
  await waitUntil(() => document.activeElement?.id === 'email', 'the submenu has the focus');
  return one;
};
const focusedPlace = (): string => {
  const active = document.activeElement!;
  return `${active.id || active.localName} ${active.shadowRoot?.activeElement?.getAttribute('part') ?? ''}`.trim();
};

for (const dir of ['ltr', 'rtl']) {
  for (const [name, change, expected] of [
    ['its row', (one: (id: string) => Host) => { one('opener').remove(); }, 'last'],
    ['the submenu', (one: (id: string) => Host) => { one('level1').remove(); }, 'opener'],
    ['the slot of the submenu', (one: (id: string) => Host) => { one('level1').removeAttribute('slot'); }, 'opener'],
    ['the submenu for another one', (one: (id: string) => Host) => {
      const menu = Object.assign(document.createElement('lr-menu'), { slot: 'submenu' });
      menu.append(document.createElement('lr-menu-item'));
      one('level1').replaceWith(menu);
    }, 'opener'],
    ['every item for new ones', (one: (id: string) => Host) => {
      one('root').replaceChildren(...['new-a', 'new-b'].map((id) => Object.assign(document.createElement('lr-menu-item'), { id, textContent: id })));
    }, 'new-b'],
    ['every item', (one: (id: string) => Host) => { one('root').replaceChildren(); }, 'root list'],
  ] as const) {
    it(`lr-menu takes the focus back from an open submenu when a change removes ${name} in ${dir}`, async () => {
      const one = await nested(dir);
      change(one);
      await waitUntil(() => focusedPlace() === expected, 'the focus stays in the menu').catch(() => undefined);
      expect(focusedPlace()).to.equal(expected);
    });
  }
}

it('lr-menu takes the focus back over two open submenus, but not from another control', async () => {
  const one = await nested('ltr');
  await focusByKeyboard(one('more'));
  await sendKeys({ press: 'ArrowRight' });
  await waitUntil(() => document.activeElement?.id === 'teams', 'the second submenu has the focus');
  one('level2').remove();
  await waitUntil(() => focusedPlace() === 'more', 'the row of the removed submenu').catch(() => undefined);
  expect(focusedPlace()).to.equal('more');
  one('opener').remove();
  one('outside').focus();
  await settle(one('root'));
  expect(focusedPlace()).to.equal('outside');
});

for (const [name, empty, fill] of [
  ['arrive', (menu: Host) => { menu.replaceChildren(); }, (menu: Host) => {
    menu.append(...['x', 'y'].map((id) => Object.assign(document.createElement('lr-menu-item'), { id, textContent: id })));
  }],
  ['are available again', (menu: Host) => { for (const item of menu.children) (item as Host)['disabled'] = true; },
    (menu: Host) => { for (const item of menu.children) (item as Host)['disabled'] = false; }],
] as const) {
  it(`lr-menu gives the focus of its empty list to the first item when items ${name}, unless it went elsewhere`, async () => {
    const root = await fixture<HTMLElement>(html`<div><lr-menu id="menu"><lr-menu-item id="x">x</lr-menu-item><lr-menu-item id="y">y</lr-menu-item></lr-menu>
      <button id="outside">Outside</button></div>`);
    const menu = root.querySelector<Host>('lr-menu')!;
    await settle(menu);
    for (const [to, expected] of [['menu', 'x'], ['outside', 'outside']] as const) {
      await focusByKeyboard(menu.querySelector<Host>('#x')!);
      empty(menu);
      await waitUntil(() => focusedPlace() === 'menu list', 'the empty list has the focus');
      if (to === 'outside') root.querySelector<HTMLElement>('#outside')!.focus();
      fill(menu);
      await settle(menu);
      expect(focusedPlace(), to).to.equal(expected);
      if (expected === 'x') {
        await sendKeys({ press: 'ArrowDown' });
        expect(focusedPlace(), 'the keys work').to.equal('y');
      }
    }
  });
}

for (const [removed, opener] of [['level1', 'share'], ['level2', 'more']] as const) {
  it(`lr-menu gives no focus back to #${opener} in a dropdown that closes as #${removed} is removed`, async () => {
    const root = await fixture<HTMLElement>(html`<div><lr-dropdown><button slot="trigger" id="trigger">Open</button><lr-menu>
      <lr-menu-item id="share">Share<lr-menu slot="submenu" id="level1">
        <lr-menu-item id="more">More<lr-menu slot="submenu" id="level2"><lr-menu-item id="teams">Teams</lr-menu-item></lr-menu></lr-menu-item>
      </lr-menu></lr-menu-item>
    </lr-menu></lr-dropdown></div>`);
    const one = (id: string): Host => root.querySelector<Host>(`#${id}`)!;
    const press = async (key: string, id: string): Promise<void> => {
      await sendKeys({ press: key });
      await waitUntil(() => document.activeElement?.id === id, `${key} leads to #${id}`);
    };
    await waitUntil(() => one('share')['hasSubmenu'] && one('more')['hasSubmenu'], 'the submenus are known');
    await focusByKeyboard(one('trigger'));
    await press('Enter', 'share');
    await press('ArrowRight', 'more');
    if (removed === 'level2') await press('ArrowRight', 'teams');
    const dropdown = root.querySelector('lr-dropdown')! as unknown as Host & { hide(options: object): Promise<void> };
    let returned = 0;
    one(opener).addEventListener('focusin', () => { returned += 1; });
    one(removed).remove();
    await dropdown.hide({ focusTrigger: false });
    await settle(dropdown);
    expect(returned, 'the row took the focus').to.equal(0);
  });
}

for (const layout of ['flyout', 'drilldown']) {
  it(`lr-menu takes the focus back when two open submenus go at once in a ${layout}`, async () => {
    const one = await nested('ltr', layout);
    await focusByKeyboard(one('more'));
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => document.activeElement?.id === 'teams', 'the second submenu has the focus');
    one('opener').remove();
    await waitUntil(() => focusedPlace() === 'last', 'the next item').catch(() => undefined);
    expect(focusedPlace()).to.equal('last');
  });
}

for (const layout of ['flyout', 'drilldown']) {
  for (const [name, close] of [
    ['its slot goes', (one: (id: string) => Host) => { one('level1').removeAttribute('slot'); }],
    ['it is closed too', (one: (id: string) => Host) => { void (one('share') as unknown as { closeSubmenu(): Promise<void> }).closeSubmenu(); }],
  ] as const) {
    it(`lr-menu gives no focus back from a ${layout} in a closing dropdown when ${name}`, async () => {
      const root = await fixture<HTMLElement>(html`<div><lr-dropdown><button slot="trigger" id="trigger">Open</button>
        <lr-menu submenu-layout=${layout}><lr-menu-item id="share">Share<lr-menu slot="submenu" id="level1">
          <lr-menu-item id="email">Email</lr-menu-item></lr-menu></lr-menu-item></lr-menu></lr-dropdown></div>`);
      const one = (id: string): Host => root.querySelector<Host>(`#${id}`)!;
      await waitUntil(() => one('share')['hasSubmenu'], 'the submenu is known');
      await focusByKeyboard(one('trigger'));
      for (const [key, id] of [['Enter', 'share'], ['ArrowRight', 'email']] as const) {
        await sendKeys({ press: key });
        await waitUntil(() => document.activeElement?.id === id, `${key} leads to #${id}`);
      }
      const dropdown = root.querySelector('lr-dropdown')! as unknown as Host & { hide(options: object): Promise<void> };
      let returned = 0;
      one('share').addEventListener('focusin', (event) => { if (event.target === one('share')) returned += 1; });
      const hidden = dropdown.hide({ focusTrigger: false });
      close(one);
      await hidden;
      await settle(dropdown);
      expect(returned, 'the row took the focus').to.equal(0);
    });
  }

  for (const [place, move, expected] of [
    ['another menu', (row: Host, to: Host) => { to.append(row); }, 'last'],
    ['a menu that is not shown', (row: Host, to: Host) => { to.hidden = true; to.append(row); }, 'last'],
    ['another place of its menu', (row: Host) => { row.parentElement!.append(row); }, 'opener'],
    ['another menu together with the focus', (row: Host, to: Host) => { (to as unknown as { moveBefore(node: Node, child: null): void }).moveBefore(row, null); }, 'opener'],
  ] as const) {
    if (place.endsWith('focus') && !('moveBefore' in Element.prototype)) continue;
    it(`lr-menu keeps the focus when the row of an open ${layout} moves to ${place}`, async () => {
      const one = await nested('ltr', layout);
      const other = document.createElement('lr-menu') as unknown as Host;
      one('root').after(other);
      await settle(other);
      move(one('opener'), other);
      await waitUntil(() => focusedPlace() === expected, 'the focus stays').catch(() => undefined);
      await settle(one('root'));
      await settle(other);
      expect(focusedPlace()).to.equal(expected);
    });
  }
}

for (const layout of ['flyout', 'drilldown']) {
  for (const place of ['a button takes the focus and loses it', 'the page is pressed'] as const) {
    it(`lr-menu leaves the focus alone in a ${layout} when its focused element was removed and ${place}`, async () => {
      const one = await nested('ltr', layout);
      const input = Object.assign(document.createElement('input'), { slot: 'header' });
      input.setAttribute('aria-label', 'Filter');
      one('level1').append(input);
      await settle(one('level1'));
      await focusByKeyboard(input);
      input.remove();
      await nextFrame();
      const outside = one('outside');
      if (place === 'the page is pressed') outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
      else {
        outside.focus();
        outside.blur();
      }
      one('level1').remove();
      await settle(one('root'));
      expect(focusedPlace()).to.equal('body');
    });
  }

  for (const [how, leave] of [
    ['is removed', (level: Host) => { level.remove(); }],
    ['loses its slot', (level: Host) => { level.removeAttribute('slot'); }],
  ] as const) {
    it(`lr-menu takes the focus back from the page itself when a ${layout} without its focused element ${how}`, async () => {
      const one = await nested('ltr', layout);
      const input = Object.assign(document.createElement('input'), { slot: 'header' });
      input.setAttribute('aria-label', 'Filter');
      one('level1').append(input);
      await settle(one('level1'));
      await focusByKeyboard(input);
      const page = document.documentElement;
      page.tabIndex = -1;
      try {
        input.remove();
        await nextFrame();
        page.focus();
        await nextFrame();
        expect(document.activeElement === page).to.equal(true);
        leave(one('level1'));
        await waitUntil(() => focusedPlace() === 'opener', 'the opener').catch(() => undefined);
        expect(focusedPlace()).to.equal('opener');
      } finally {
        page.removeAttribute('tabindex');
      }
    });
  }

  it(`lr-menu counts a focus on the page itself as lost in a ${layout}`, async () => {
    const one = await nested('ltr', layout);
    const page = document.documentElement;
    page.tabIndex = -1;
    try {
      for (const [id, expected] of [['level1', 'opener'], ['opener', 'last']] as const) {
        one(id).remove();
        page.focus();
        expect(document.activeElement === page).to.equal(true);
        await waitUntil(() => focusedPlace() === expected, 'the next place').catch(() => undefined);
        expect(focusedPlace()).to.equal(expected);
      }
    } finally {
      page.removeAttribute('tabindex');
    }
  });
}

describe('lr-menu that was a submenu before', () => {
  const mount = async (): Promise<(id: string) => Host> => {
    const root = await fixture<HTMLElement>(html`<div><lr-menu id="a"><lr-menu-item id="old">Old<lr-menu slot="submenu" id="b">
        <lr-menu-item id="b1">B1</lr-menu-item><lr-menu-item id="b2">B2</lr-menu-item></lr-menu></lr-menu-item></lr-menu>
      <lr-menubar label="Bar"><lr-menubar-item id="file">File</lr-menubar-item></lr-menubar></div>`);
    const one = (id: string): Host => root.querySelector<Host>(`#${id}`)!;
    await waitUntil(() => one('old')['hasSubmenu'], 'the submenu is known');
    await focusByKeyboard(one('old'));
    await press('ArrowRight', 'b1');
    await press('Escape', 'old');
    return one;
  };
  const press = async (key: string, id: string): Promise<void> => {
    await sendKeys({ press: key });
    await waitUntil(() => document.activeElement?.id === id, `${key} leads to #${id}`);
  };

  it('does not return the focus of a menubar panel to its old row', async () => {
    const one = await mount();
    one('b').slot = 'menu';
    one('file').append(one('b'));
    await waitUntil(() => one('file')['hasMenu'], 'the panel is known');
    await focusByKeyboard(one('file'));
    await press('ArrowDown', 'b1');
    let returned = 0;
    one('old').addEventListener('focusin', () => { returned += 1; });
    one('b').remove();
    await settle(one('a'));
    expect(returned).to.equal(0);
  });

  it('can be removed after its old parent became its submenu', async () => {
    const one = await mount();
    const [a, b] = [one('a'), one('b')];
    b.removeAttribute('slot');
    a.before(b);
    a.slot = 'submenu';
    one('b1').append(a);
    await waitUntil(() => one('b1')['hasSubmenu'], 'the new submenu is known');
    await settle(b);
    await focusByKeyboard(one('b1'));
    await press('ArrowRight', 'old');
    b.remove();
    await settle(a);
    expect(focusedPlace()).to.equal('body');
  });
});
