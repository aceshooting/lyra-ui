import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-dropdown.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';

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
