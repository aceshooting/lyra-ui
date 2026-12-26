import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraMenubar } from './menubar.class.js';
import type { LyraMenubarItem } from './menubar-item.class.js';
import '../../lr-menubar.js';

const item = (bar: Element, id: string): LyraMenubarItem => bar.querySelector<LyraMenubarItem>(`#${id}`)!;
const expanded = (bar: Element): string[] =>
  [...bar.querySelectorAll('lr-menubar-item[aria-expanded="true"]')].map((entry) => entry.id);
function press(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

async function mount(): Promise<LyraMenubar> {
  const bar = await fixture<LyraMenubar>(html`<lr-menubar data-lr-theme-scope label="Application" style="--lr-transition-fast:0ms">
    <lr-menubar-item id="file">File<lr-menu slot="menu"><lr-menu-item id="find">Find <input aria-label="Text"></lr-menu-item></lr-menu></lr-menubar-item>
    <lr-menubar-item id="edit">Edit <input id="inline" aria-label="Scale"><lr-menu slot="menu"><lr-menu-item>Undo</lr-menu-item></lr-menu></lr-menubar-item>
    <lr-menubar-item id="view">View<lr-menu slot="menu"><lr-menu-item>Zoom</lr-menu-item></lr-menu></lr-menubar-item>
  </lr-menubar>`);
  await waitUntil(() => item(bar, 'file').hasMenu && item(bar, 'file').tabIndex === 0);
  return bar;
}

async function open(bar: LyraMenubar, id: string): Promise<void> {
  item(bar, id).focus();
  press(item(bar, id), 'ArrowDown');
  await waitUntil(() => expanded(bar).join() === id, `${id} is the only open menu`);
}

describe('lr-menubar item whose menu is open', () => {
  it('closes when another title opens its menu, is disabled, or leaves the menubar', async () => {
    const bar = await mount();
    await open(bar, 'file');
    await open(bar, 'edit');

    item(bar, 'edit').disabled = true;
    await waitUntil(() => expanded(bar).length === 0, 'a disabled title closes its menu');

    await open(bar, 'view');
    const view = item(bar, 'view');
    view.remove();
    await waitUntil(() => view.getAttribute('aria-expanded') !== 'true', 'a removed title closes its menu');
    await open(bar, 'file');
  });

  it('leaves arrow keys to a text field inside a title or a menu item', async () => {
    const bar = await mount();
    expect(press(bar.querySelector('#inline')!, 'ArrowRight').defaultPrevented).to.equal(false);
    await open(bar, 'file');
    expect(press(bar.querySelector('#find input')!, 'ArrowRight').defaultPrevented).to.equal(false);
    expect(expanded(bar)).to.deep.equal(['file']);
  });

  it('keeps a title that moved to another menubar working there', async () => {
    const [first, second] = [await mount(), await mount()];
    const moved = item(first, 'view');
    second.append(moved);
    await waitUntil(() => item(first, 'file').tabIndex === 0);
    await open(second, 'edit');
    press(item(second, 'edit'), 'ArrowRight');
    await waitUntil(() => moved.getAttribute('aria-expanded') === 'true' || second.querySelectorAll('#view')[0]!.getAttribute('aria-expanded') === 'true');
    expect(expanded(first)).to.deep.equal([]);
  });
});
