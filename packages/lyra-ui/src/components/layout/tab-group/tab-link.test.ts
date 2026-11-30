import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraTabGroup } from '../../lr-tab-group.js';
import '../../lr-tab-group.js';
import '../../lr-tab.js';

describe('link tabs', () => {
  it('localizes the close affordance and keeps closing a link separate from activation', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group>
      <lr-tab panel="a">Local</lr-tab><lr-tab panel="b" href="#b" closable>Linked</lr-tab>
    </lr-tab-group>`);
    const tab = group.querySelectorAll('lr-tab')[1]!;
    const close = tab.shadowRoot!.querySelector<HTMLElement>('[part~="close-button"]')!;
    expect(close.title).to.equal('Close');
    tab.strings = { close: 'Fermer' };
    await tab.updateComplete;
    expect(close.title).to.equal('Fermer');
    let closed = false;
    tab.addEventListener('lr-close', () => { closed = true; });
    const click = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true });
    close.dispatchEvent(click);
    expect(closed).to.equal(true);
    expect(click.defaultPrevented).to.equal(true);
    expect(group.active).to.equal('a');
  });

  it('projects safe destinations onto the roving control and updates them', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group>
      <lr-tab panel="a">Local</lr-tab><lr-tab panel="b" href="#b">Linked</lr-tab>
    </lr-tab-group>`);
    const control = () => group.shadowRoot!.querySelector<HTMLElement>('[data-slot="b"][role="tab"]')!;
    expect(group.shadowRoot!.querySelector('[data-slot="a"][role="tab"]')?.localName).to.equal('button');
    expect(control().getAttribute('href')).to.equal('#b');
    expect(control().localName).to.equal('a');
    const descriptor = group.querySelectorAll('lr-tab')[1]!;
    descriptor.disabled = true;
    await waitUntil(() => !control().hasAttribute('href'));
    descriptor.disabled = false;
    descriptor.setAttribute('href', 'javascript:void(0)');
    await waitUntil(() => control().getAttribute('aria-disabled') === 'false');
    expect(control().hasAttribute('href')).to.equal(false);
    descriptor.setAttribute('href', '/changed');
    await waitUntil(() => control().getAttribute('href') === '/changed');
  });

  it('leaves modified clicks to the browser and lets a selection veto cancel navigation', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group activation="manual">
      <lr-tab panel="a">Local</lr-tab><lr-tab panel="b" href="#b">Linked</lr-tab>
    </lr-tab-group>`);
    const control = group.shadowRoot!.querySelector<HTMLElement>('[data-slot="b"][role="tab"]')!;
    const canceled: boolean[] = [];
    group.addEventListener('click', event => {
      canceled.push(event.defaultPrevented);
      event.preventDefault();
    });
    control.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, ctrlKey: true }));
    expect(group.active).to.equal('a');
    group.addEventListener('lr-tab-group-select-request', event => event.preventDefault(), { once: true });
    control.click();
    expect(group.active).to.equal('a');
    await focusByKeyboard(control);
    await sendKeys({ press: 'Space' });
    expect(group.active).to.equal('b');
    expect(canceled).to.deep.equal([false, true, false]);
  });
});
