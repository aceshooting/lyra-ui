import { expect, fixture, waitUntil } from '@open-wc/testing';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { RovingListController } from './roving-list-controller.js';
import { RovingTreeFocus } from './roving-tree-focus.js';
import '../components/lr-menu.js';
import '../components/lr-menu-item.js';
import '../components/lr-dropdown.js';
import '../components/lr-menubar.js';
import '../components/lr-menubar-item.js';
import '../components/lr-table.js';
import type { LyraTable } from '../components/data/table/table.class.js';

type Hiding = 'display: none' | 'visibility: hidden';
const HIDING: readonly Hiding[] = ['display: none', 'visibility: hidden'];

interface Fixture { root: HTMLElement; items: HTMLElement[]; sync(): void; connected?(): void; next: string }
const frames = async (): Promise<void> => {
  for (let frame = 0; frame < 3; frame += 1) await new Promise((resolve) => requestAnimationFrame(resolve));
};
const stop = (items: readonly HTMLElement[]): string => items.filter((item) => item.tabIndex === 0).map((item) => item.id).join();
const focused = (): string => document.activeElement?.id ?? '';
const ids = ['a', 'b', 'c', 'd'];

/** Four items in each kind of roving list, with the inline styles in `styles`; `extra` is an attribute of item `b`. */
const lists: Record<string, (styles: Record<string, string>, extra?: string) => Promise<Fixture>> = {
  async 'lr-menu'(styles, extra) {
    const root = await fixture<HTMLElement>(`<lr-menu style="${styles['root'] ?? ''}">${ids.map((id) => `<lr-menu-item id="${id}" style="${styles[id] ?? ''}" ${id === 'b' ? extra ?? '' : ''}>${id}</lr-menu-item>`).join('')}</lr-menu>`);
    return { root, items: [...root.querySelectorAll<HTMLElement>('lr-menu-item')], sync() {}, next: 'ArrowDown' };
  },
  async 'lr-menubar'(styles, extra) {
    const root = await fixture<HTMLElement>(`<lr-menubar label="Bar" style="${styles['root'] ?? ''}">${ids.map((id) => `<lr-menubar-item id="${id}" style="${styles[id] ?? ''}" ${id === 'b' ? extra ?? '' : ''}>${id}</lr-menubar-item>`).join('')}</lr-menubar>`);
    return { root, items: [...root.querySelectorAll<HTMLElement>('lr-menubar-item')], sync() {}, next: 'ArrowRight' };
  },
  async 'a list'(styles, extra) {
    const root = await fixture<HTMLElement>(`<div style="${styles['root'] ?? ''}">${ids.map((id) => `<button id="${id}" style="${styles[id] ?? ''}" ${id === 'b' ? extra ?? '' : ''}>${id}</button>`).join('')}</div>`);
    const items = [...root.querySelectorAll<HTMLElement>('button')];
    const roving = new RovingListController(Object.assign(root, { addController() {} }) as never, { items: () => items });
    roving.hostConnected();
    root.addEventListener('keydown', roving.onKeyDown);
    roving.sync();
    return { root, items, sync: () => roving.sync(), connected: () => roving.hostConnected(), next: 'ArrowDown' };
  },
  async 'a tree'(styles, extra) {
    const root = await fixture<HTMLElement>(`<div style="${styles['root'] ?? ''}">${ids.map((id) => `<div class="row"><button id="${id}" style="${styles[id] ?? ''}" ${id === 'b' ? extra ?? '' : ''}>${id}</button></div>`).join('')}</div>`);
    let connected = (): void => {};
    const focus = new RovingTreeFocus({ tree: () => root, row: '.row', control: 'button', direction: () => 'ltr' },
      { addController: (controller: ReactiveController) => { connected = () => controller.hostConnected!(); } } as ReactiveControllerHost);
    root.addEventListener('focusin', focus.onFocusIn);
    root.addEventListener('keydown', focus.onKeyDown);
    focus.sync();
    return { root, items: [...root.querySelectorAll<HTMLElement>('button')], sync: () => focus.sync(), connected: () => connected(), next: 'ArrowDown' };
  },
};

for (const [name, mount] of Object.entries(lists)) {
  describe(`hidden items in ${name}`, () => {
    for (const hiding of HIDING) {
      it(`are no tab stop and are passed over with ${hiding}`, async () => {
        const { items, next } = await mount({ a: hiding, c: hiding });
        await waitUntil(() => stop(items) === 'b', `the stop is on "${stop(items)}"`);
        await focusByKeyboard(items[1]!);
        await sendKeys({ press: next });
        expect(focused()).to.equal('d');
        await sendKeys({ press: 'Home' });
        expect(focused()).to.equal('b');
      });
    }

    it('are no tab stop in a list that was removed before its first frame', async () => {
      const { root, items, connected } = await mount({ a: 'display: none' });
      const parent = root.parentElement!;
      root.remove();
      await frames();
      parent.append(root);
      connected?.();
      await waitUntil(() => stop(items) === 'b', `the stop is on "${stop(items)}"`);
    });

    it('leave the tab stop to an item that is shown again in a hidden list', async () => {
      const { items } = await mount({ root: 'visibility: hidden', b: 'visibility: visible' });
      await waitUntil(() => stop(items) === 'b', `the stop is on "${stop(items)}"`);
    });

    it('leave the tab stop of a hidden list alone when the item that is shown again is disabled', async () => {
      const { items } = await mount({ root: 'visibility: hidden', b: 'visibility: visible' }, 'disabled');
      await frames();
      expect(stop(items)).to.equal('a');
    });

    it('keep one tab stop when the whole list is hidden, and read no style on an update without a move', async () => {
      const { root, items, sync } = await mount({});
      await waitUntil(() => stop(items) === 'a', `the stop is on "${stop(items)}"`);
      root.style.visibility = 'hidden';
      await frames();
      const original = window.getComputedStyle;
      let reads = 0;
      window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
        if (items.includes(element as HTMLElement)) reads += 1;
        return original.call(window, element, pseudo);
      }) as typeof window.getComputedStyle;
      try {
        sync();
        (root as Partial<{ requestUpdate(): void }>).requestUpdate?.();
        await (root as Partial<{ updateComplete: Promise<unknown> }>).updateComplete;
      } finally {
        window.getComputedStyle = original;
      }
      expect([stop(items), reads]).to.deep.equal(['a', 0]);
    });
  });
}

for (const name of ['a list', 'a tree'] as const) {
  it(`${name} that was empty checks its new first item`, async () => {
    const { root, items, sync } = await lists[name]!({});
    await frames();
    const children = [...root.children];
    root.replaceChildren();
    const all = items.splice(0);
    sync();
    items.push(...all);
    items[0]!.style.display = 'none';
    root.append(...children);
    sync();
    await waitUntil(() => stop(items) === 'b', `the stop is on "${stop(items)}"`);
  });
}

for (const name of ['lr-menu', 'lr-menubar'] as const) {
  for (const hiding of HIDING) {
    it(`${name} moves its tab stop when the item gets ${hiding}`, async () => {
      const { items } = await lists[name]!({});
      await waitUntil(() => stop(items) === 'a', 'the first item');
      items[0]!.style.cssText = hiding;
      await waitUntil(() => stop(items) === 'b', `the stop is on "${stop(items)}"`);
    });
  }
}

for (const [name, popup] of [['a menu in the page', false], ['an open dropdown', true]] as const) {
  it(`an item of ${name} that a removal hides passes on its tab stop`, async () => {
    const rows = ids.map((id) => `<lr-menu-item id="${id}">${id}</lr-menu-item>`).join('');
    const menu = `<lr-menu label="Menu">${rows}</lr-menu>`;
    const root = await fixture<HTMLElement>(`<div><style>lr-menu-item:first-child { display: none }</style>${popup
      ? `<lr-dropdown open><button slot="trigger">Open</button>${menu}</lr-dropdown>` : menu}</div>`);
    const items = [...root.querySelectorAll<HTMLElement>('lr-menu-item')];
    await waitUntil(() => stop(items) === 'b', `the stop is on "${stop(items)}"`);
    await focusByKeyboard(items[1]!);
    items[0]!.remove();
    await waitUntil(() => stop(items) === 'c' && focused() === 'c', `the stop is on "${stop(items)}", focus on "${focused()}"`);
  });
}

describe('an open submenu', () => {
  for (const [name, markup, open] of [
    ['lr-menu', '<lr-menu><lr-menu-item id="a">a<lr-menu slot="submenu"><lr-menu-item>c</lr-menu-item></lr-menu></lr-menu-item><lr-menu-item id="b">b</lr-menu-item></lr-menu>', 'openSubmenu'],
    ['lr-menubar', '<lr-menubar label="Bar"><lr-menubar-item id="a">a<lr-menu slot="menu"><lr-menu-item>c</lr-menu-item></lr-menu></lr-menubar-item><lr-menubar-item id="b">b</lr-menubar-item></lr-menubar>', 'openMenu'],
  ] as const) {
    for (const hiding of HIDING) {
      it(`of ${name} closes when its item gets ${hiding}`, async () => {
        const root = await fixture<HTMLElement>(markup);
        const item = root.querySelector<HTMLElement & Record<typeof open, (focus: 'none') => Promise<void>>>('#a')!;
        await waitUntil(() => item.getAttribute('aria-haspopup') === 'menu', 'the submenu is known');
        await item[open]('none');
        await waitUntil(() => item.getAttribute('aria-expanded') === 'true', 'the submenu is open');
        item.style.cssText = hiding;
        await waitUntil(() => item.getAttribute('aria-expanded') === 'false', 'the submenu is closed');
      });
    }
  }
});

describe('hidden rows, headers and cells in lr-table', () => {
  const mountTable = async (hidden: string): Promise<{ table: LyraTable; all: (selector: string) => HTMLElement[] }> => {
    const table = await fixture<LyraTable>('<lr-table caption="Rows"></lr-table>');
    table.columns = ids.map((key) => ({ key, label: key, editTrigger: 'double-click' as const, cell: () => key }));
    table.rows = ids.map((id) => ({ id }));
    table.rowKey = (row) => (row as { id: string }).id;
    const style = document.createElement('style');
    style.textContent = hidden;
    table.shadowRoot!.append(style);
    await table.updateComplete;
    return { table, all: (selector) => [...table.shadowRoot!.querySelectorAll<HTMLElement>(selector)] };
  };
  const stops = (all: (selector: string) => HTMLElement[]): string =>
    all('thead th[tabindex="0"], tbody tr[tabindex="0"]').map((element) => element.dataset['colKey'] ?? ids[all('tbody tr').indexOf(element)]).join();

  for (const attribute of ['inert', 'hidden']) {
    it(`are not looked for by Tab in a table within ${attribute} content`, async () => {
      const { table } = await mountTable('');
      await frames();
      table.parentElement!.toggleAttribute(attribute, true);
      // A table that loses its size measures itself again.
      await frames();
      const root = table.shadowRoot!;
      let lookups = 0;
      root.querySelector = ((selector: string) => { if (selector.includes('tabindex')) lookups += 1; return ShadowRoot.prototype.querySelector.call(root, selector); }) as typeof root.querySelector;
      await sendKeys({ press: 'Tab' });
      expect(lookups).to.equal(0);
    });
  }

  for (const hiding of HIDING) {
    it(`are no tab stop with ${hiding}`, async () => {
      const { table, all } = await mountTable(`thead th:first-of-type, tbody tr:first-of-type { ${hiding} }`);
      await waitUntil(() => stops(all) === 'b,b', `the stops are on "${stops(all)}"`);
      table.requestUpdate();
      await table.updateComplete;
      expect(stops(all)).to.equal('b,b');
    });

    it(`are reached by Tab after a later ${hiding} of the tab stops`, async () => {
      const { all } = await mountTable('');
      await waitUntil(() => stops(all) === 'a,a', 'the first stops');
      await frames();
      const before = document.createElement('button');
      (all('table')[0]!.getRootNode() as ShadowRoot).host.before(before);
      await focusByKeyboard(before);
      all('thead th')[0]!.style.cssText = hiding;
      all('tbody tr')[0]!.style.cssText = hiding;
      await sendKeys({ press: 'Tab' });
      expect(all('thead th')[1]!.matches(':focus')).to.equal(true);
      expect(stops(all)).to.equal('b,b');
      before.remove();
    });

    it(`let ArrowDown in the header reach a row before the hidden last one with ${hiding}`, async () => {
      const { all } = await mountTable('');
      await focusByKeyboard(all('tbody tr')[0]!);
      await sendKeys({ press: 'End' });
      await focusByKeyboard(all('thead th')[0]!);
      all('tbody tr')[3]!.style.cssText = hiding;
      await sendKeys({ press: 'ArrowDown' });
      expect(all('tbody tr').findIndex((row) => row.matches(':focus'))).to.equal(2);
    });
  }

  it('give up the tab stop when a new order moves them to a hidden position', async () => {
    const { table, all } = await mountTable('tbody tr:nth-of-type(2) { display: none }');
    await focusByKeyboard(all('tbody tr')[0]!);
    // The keys make the first row the preferred one.
    await sendKeys({ press: 'End' });
    await sendKeys({ press: 'Home' });
    await focusByKeyboard(all('thead th')[0]!);
    table.requestUpdate();
    await frames();
    table.rows = ['b', 'a', 'c', 'd'].map((id) => ({ id }));
    await table.updateComplete;
    await waitUntil(() => all('tbody tr[tabindex="0"]').map((row) => row.dataset['rowKey']).join() !== all('tbody tr')[1]!.dataset['rowKey'], 'the hidden row has no stop');
    expect(all('tbody tr[tabindex="0"]').length).to.equal(1);
  });

  for (const hiding of HIDING) {
    it(`are passed over with ${hiding}`, async () => {
      const { table, all } = await mountTable('');
      const hide = (elements: HTMLElement[], hidden: string): void => {
        elements.forEach((element, index) => { if (hidden.includes(ids[index]!)) element.style.cssText += `;${hiding}`; });
      };
      const rows = all('tbody tr[data-row-key]');
      hide(rows, 'bd');
      hide(all('thead th[data-col-key]'), 'ac');
      hide([...rows[0]!.querySelectorAll<HTMLElement>('[data-editable]')], 'bd');

      await focusByKeyboard(rows[0]!);
      const visited: string[] = [];
      for (const press of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowDown', 'ArrowDown', 'Home', 'End', 'ArrowUp',
        'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'ArrowDown']) {
        await sendKeys({ press });
        const active = table.shadowRoot!.activeElement as HTMLElement;
        const row = ids[rows.indexOf(active)];
        visited.push(row ? `${press} row ${row}` : `${press} column ${active.dataset['colKey']}`);
      }
      expect(visited).to.deep.equal([
        'ArrowRight column a', 'ArrowRight column c', 'ArrowRight column c', 'ArrowLeft column a', 'ArrowLeft row a',
        'ArrowDown row c', 'ArrowDown row c', 'Home row a', 'End row c', 'ArrowUp row a',
        'ArrowUp column b', 'ArrowLeft column b', 'ArrowRight column d', 'Home column b', 'End column d', 'ArrowDown row a',
      ]);
    });
  }

  it('shares availability reads during the initial stop check without redundant getComputedStyle calls', async () => {
    const { table, all } = await mountTable('');
    const counts = new Map<Element, number>();
    const original = window.getComputedStyle;
    window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
      if (element === table || table.shadowRoot!.contains(element)) {
        counts.set(element, (counts.get(element) ?? 0) + 1);
      }
      return original.call(window, element, pseudo);
    }) as typeof window.getComputedStyle;
    try {
      await frames();
    } finally {
      window.getComputedStyle = original;
    }
    const duplicates = [...counts.entries()].filter(([, count]) => count > 1).map(([el, count]) => `${el.localName}:${count}`);
    expect(duplicates, 'table ancestors are read at most once across header and row checks').to.deep.equal([]);
    const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
    expect(total, 'at least header and row stops were checked').to.be.at.least(2);
    if (!CSS.supports('-webkit-backdrop-filter', 'none')) {
      expect(total, 'visible header and row skip ancestor getComputedStyle walks').to.equal(2);
    }
    expect(stops(all)).to.equal('a,a');
  });

  it('keeps stops intact when an ancestor outside the table hides or makes it inert, while skipping hidden stops inside', async () => {
    const { table, all } = await mountTable('thead th:first-of-type, tbody tr:first-of-type { display: none }');
    table.parentElement!.style.display = 'none';
    await frames();
    expect(stops(all)).to.equal('b,b');
    table.parentElement!.style.display = '';
    table.parentElement!.inert = true;
    table.rows = ['c', 'd'].map((id) => ({ id }));
    await table.updateComplete;
    await frames();
    expect(all('tbody tr[tabindex="0"]').length).to.equal(1);
    table.parentElement!.inert = false;
  });
});
