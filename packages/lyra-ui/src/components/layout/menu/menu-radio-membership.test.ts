import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import type { LyraMenuItem } from './menu-item.class.js';

async function menus(): Promise<{ root: HTMLElement; item: (id: string) => LyraMenuItem }> {
  const root = await fixture<HTMLElement>(html`<div>
    <lr-menu id="a" label="A"><lr-menu-item id="x" type="radio" checked>X</lr-menu-item><lr-menu-item id="y" type="radio">Y</lr-menu-item></lr-menu>
    <lr-menu id="b" label="B"><lr-menu-item id="z" type="radio" checked>Z</lr-menu-item></lr-menu>
  </div>`);
  const item = (id: string) => root.querySelector<LyraMenuItem>(`#${id}`)!;
  await Promise.all(['x', 'y', 'z'].map((id) => item(id).updateComplete));
  return { root, item };
}

const checked = (root: HTMLElement): string[] =>
  [...root.querySelectorAll<LyraMenuItem>('lr-menu-item')].filter((item) => item.checked).map((item) => item.id).sort();

describe('radio rows that change menus while another one is chosen', () => {
  for (const [name, moved, target, expected] of [
    ['keeps a radio checked that moved away', 'x', '#b', ['x', 'y', 'z']],
    ['clears a radio that moved in', 'z', '#a', ['y']],
  ] as const) {
    it(name, async () => {
      const { root, item } = await menus();
      item('y').addEventListener('lr-menu-item-change-request', () => root.querySelector(target)!.append(item(moved)));
      item('y').select();
      expect(checked(root)).to.deep.equal(expected);
    });
  }

  it('keeps the choice of a radio that is a submenu parent now', async () => {
    const { root, item } = await menus();
    const child = document.createElement('lr-menu-item');
    child.slot = 'submenu';
    item('x').append(child);
    await waitUntil(() => item('x').hasSubmenu);
    item('y').select();
    expect(checked(root)).to.deep.equal(['x', 'y', 'z']);
  });
});
