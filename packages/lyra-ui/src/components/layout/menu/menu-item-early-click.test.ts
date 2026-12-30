import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import type { LyraMenuItem } from '../../lr-menu-item.js';
import '../../lr-dropdown.js';
import '../../lr-dropdown-item.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';

/** Its rows wait for a first render that never comes. */
customElements.define('early-click-unrendered', class extends HTMLElement {
  readonly hasUpdated = false;
  readonly updateComplete = Promise.resolve(true);
});

const row = html`<lr-menu-item class="target" slot="submenu" type="radio" value="x">X</lr-menu-item>`;
const direct = html`<lr-menu><lr-menu-item>Parent${row}</lr-menu-item></lr-menu>`;
const shapes: Record<string, TemplateResult> = {
  'direct rows': direct,
  'rows that a dropdown forwards': html`<lr-dropdown open><button slot="trigger">Open</button>
    <lr-dropdown-item>Parent<lr-dropdown-item class="target" slot="submenu" type="checkbox" value="x">X</lr-dropdown-item></lr-dropdown-item></lr-dropdown>`,
  'a nested menu': html`<lr-menu><lr-menu-item>Parent<lr-menu slot="submenu">
    <lr-menu-item class="target" type="checkbox" value="x">X</lr-menu-item></lr-menu></lr-menu-item></lr-menu>`,
};

/** Renders without waiting for any update, and records what the page hears. */
function mount(template: TemplateResult) {
  const events: string[] = [];
  const record = (event: Event) => { events.push(event.type); };
  const page = fixture<HTMLElement>(html`<div @lr-menu-item-change-request=${record} @lr-select=${record}>${template}</div>`);
  const targets = document.querySelectorAll<LyraMenuItem>('.target');
  return { page, events, target: targets[targets.length - 1]! };
}
const settle = () => aTimeout(50);
const BOTH = ['lr-menu-item-change-request', 'lr-select'];

for (const [name, template] of Object.entries(shapes)) {
  it(`answers a click in ${name} once and in order, however early it comes`, async () => {
    for (let updates = 0; updates < 6; updates++) {
      const { page, events, target } = mount(template);
      for (let update = 0; update < updates; update++) await target.updateComplete;
      target.click();
      await settle();
      expect(events, `after ${updates} updates`).to.deep.equal(BOTH);
      expect(target.checked).to.equal(true);
      (await page).remove();
    }
  });
}

it('answers at once when the submenu has rendered but not collected its rows yet', async () => {
  const { page, events, target } = mount(direct);
  const parent = target.parentElement as LyraMenuItem;
  const generated = () => parent.shadowRoot?.querySelector<HTMLElementTagNameMap['lr-menu']>('lr-menu');
  for (let turn = 0; turn < 100 && !generated()?.hasUpdated; turn++) await Promise.resolve();
  expect(generated()!.hasUpdated).to.equal(true);
  target.click();
  expect(events).to.deep.equal(BOTH);
  await settle();
  expect(events).to.deep.equal(BOTH);
  await page;
});

it('sends nothing for a waiting row that is removed, moved or disabled', async () => {
  for (const change of [
    (target: LyraMenuItem) => target.remove(),
    (target: LyraMenuItem) => target.parentElement!.append(target),
    (target: LyraMenuItem) => { target.disabled = true; },
  ]) {
    const { page, events, target } = mount(direct);
    await target.updateComplete;
    target.click();
    change(target);
    await settle();
    expect(events, String(change)).to.deep.equal([]);
    (await page).remove();
  }
});

it('still proposes the change of a row that no menu ever owns', async () => {
  for (const [template, waits] of [
    [html`<lr-menu-item class="target" type="checkbox">X</lr-menu-item>`, false],
    [html`<lr-menu><div><lr-menu-item class="target" type="checkbox">X</lr-menu-item></div></lr-menu>`, false],
    [html`<early-click-unrendered><lr-menu-item class="target" type="checkbox">X</lr-menu-item></early-click-unrendered>`, true],
  ] as const) {
    const { page, events, target } = mount(template);
    await settle();
    target.click();
    if (!waits) expect(events).to.deep.equal(BOTH.slice(0, 1));
    await settle();
    expect(events).to.deep.equal(BOTH.slice(0, 1));
    target.click();
    expect(events, 'a later click no longer waits').to.deep.equal([BOTH[0], BOTH[0]]);
    (await page).remove();
  }
});

it('answers a click right after a move for the new menu only', async () => {
  for (const type of ['normal', 'checkbox', 'radio'] as const) for (const early of [false, true]) {
    const page = await fixture<HTMLElement>(html`<div><lr-menu id="from"><lr-menu-item class="target" type=${type}>X</lr-menu-item></lr-menu>
      <lr-menu id="to"><lr-menu-item type=${type} .checked=${type === 'radio'}>Y</lr-menu-item></lr-menu></div>`);
    await settle();
    const from = page.querySelector<HTMLElement>('#from')!, rendered = page.querySelector<HTMLElement>('#to')!;
    const target = page.querySelector<LyraMenuItem>('.target')!;
    const to = early ? page.appendChild(document.createElement('lr-menu')) : rendered;
    const heard: string[] = [];
    for (const [name, menu] of [['from', from], ['to', to]] as const) {
      for (const event of BOTH) menu.addEventListener(event, () => { heard.push(`${name} ${event}`); });
    }
    to.append(target);
    target.click();
    const expected = (type === 'normal' ? BOTH.slice(1) : BOTH).map(event => `to ${event}`);
    if (!early) expect(heard, `${type}, at once`).to.deep.equal(expected);
    await settle();
    expect(heard, `${type}, ${early ? 'new' : 'rendered'} menu`).to.deep.equal(expected);
    expect(target.checked).to.equal(type !== 'normal');
    if (type === 'radio' && !early) expect(to.querySelector<LyraMenuItem>('lr-menu-item')!.checked).to.equal(false);
    // Back again before either menu has heard of the first move.
    if (type !== 'normal') continue;
    heard.length = 0;
    from.append(target);
    target.click();
    to.append(target);
    target.click();
    expect(heard, 'there and back').to.deep.equal(['from lr-select', 'to lr-select']);
  }
});

it('sends nothing for a row that has just left its menu', async () => {
  const { page, events, target } = mount(html`<lr-menu><lr-menu-item class="target">X</lr-menu-item></lr-menu>`);
  await settle();
  target.parentElement!.parentElement!.append(target);
  target.click();
  await settle();
  expect(events).to.deep.equal([]);
  await page;
});

it('stops waiting for a menu once the row has moved on', async () => {
  let turns = 0;
  customElements.define('early-click-slow', class extends HTMLElement {
    readonly hasUpdated = false;
    get updateComplete() { turns++; return Promise.resolve(true); }
  });
  const { page, events, target } = mount(html`<early-click-slow><lr-menu-item class="target" type="checkbox">X</lr-menu-item></early-click-slow>
    <early-click-slow></early-click-slow>`);
  await page;
  await settle();
  turns = 0;
  target.click();
  while (!turns) await Promise.resolve();
  (target.parentElement!.nextElementSibling as HTMLElement).append(target);
  await settle();
  expect(turns, 'after the move').to.equal(1);
  expect(events).to.deep.equal([]);
  target.click();
  await settle();
  expect(turns, 'a new click waits anew').to.equal(11);
  expect(events).to.deep.equal(BOTH.slice(0, 1));
});
