import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-app-rail-item.js';
import type { LyraAppRailItem } from '../../lr-app-rail-item.js';

const toggleOf = (item: LyraAppRailItem) => item.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!;

describe('<lr-app-rail-item disabled> disclosure', () => {
  it('disables the disclosure: no focus stop, no click toggle, no request', async () => {
    const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item disabled>Parent
      <lr-app-rail-item slot="children" href="#a">Child</lr-app-rail-item></lr-app-rail-item>`);
    const toggle = toggleOf(item);
    expect(toggle.disabled).to.equal(true);
    const events: string[] = [];
    for (const name of ['lr-toggle-request', 'lr-toggle']) item.addEventListener(name, () => events.push(name));
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await item.updateComplete;
    expect(item.expanded).to.equal(false);
    item.addEventListener('lr-activate', () => events.push('lr-activate'));
    item.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }));
    expect(events).to.deep.equal([]);
    item.disabled = false;
    await item.updateComplete;
    toggle.click();
    await item.updateComplete;
    expect(item.expanded).to.equal(true);
    expect(events).to.deep.equal(['lr-toggle-request', 'lr-toggle']);
  });

  it('moves focus off the disclosure when its item becomes disabled', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="inline-size: 20rem"><button id="before">Before</button>
      <lr-app-rail-item id="p">Parent<lr-app-rail-item slot="children" href="#a">Child</lr-app-rail-item></lr-app-rail-item></div>`);
    const item = wrapper.querySelector<LyraAppRailItem>('#p')!;
    await item.updateComplete;
    // Tab in from the button before the item, so the disclosure knows where focus came from.
    await focusByKeyboard(wrapper.querySelector<HTMLElement>('#before')!);
    await sendKeys({ press: 'Tab' });
    await sendKeys({ press: 'Tab' });
    expect(item.shadowRoot!.activeElement === toggleOf(item), 'the disclosure has focus').to.equal(true);
    item.disabled = true;
    await item.updateComplete;
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(item.shadowRoot!.activeElement === toggleOf(item)).to.equal(false);
    const active = document.activeElement;
    expect(active === document.body || active === null, 'focus never falls to the body').to.equal(false);
  });
});

it('drops a toggle whose request disabled the item', async () => {
  const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item>Parent
    <lr-app-rail-item slot="children" href="#a">Child</lr-app-rail-item></lr-app-rail-item>`);
  let toggles = 0;
  item.addEventListener('lr-toggle', () => { toggles += 1; });
  item.addEventListener('lr-toggle-request', () => { item.disabled = true; });
  toggleOf(item).click();
  expect([item.expanded, toggles]).to.deep.equal([false, 0]);
});
