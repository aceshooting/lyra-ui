import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-popover.js';
import type { LyraPopover } from '../../lr-popover.js';

const opened = async (template: ReturnType<typeof html>): Promise<LyraPopover> => {
  const el = await fixture<LyraPopover>(template);
  await el.show();
  await waitUntil(() => !el.shadowRoot!.querySelector('[part~="popup"]')!.hasAttribute('data-hidden'), 'the popup was not placed');
  return el;
};

describe('lr-popover surface controls', () => {
  it('stays open when the pointer crosses a popup opened by click', async () => {
    const el = await opened(html`<lr-popover><button slot="trigger">Owner</button><p>Details</p></lr-popover>`);
    const popup = el.shadowRoot!.querySelector('[part~="popup"]')!;
    popup.dispatchEvent(new MouseEvent('mouseenter', { composed: true }));
    popup.dispatchEvent(new MouseEvent('mouseleave', { composed: true, relatedTarget: document.body }));
    await settlePointer();
    expect(el.open).to.equal(true);
  });

  it('keeps a hover popup open while the pointer rests on it and closes it once the pointer leaves', async () => {
    const el = await opened(html`<lr-popover trigger="hover"><button slot="trigger">Owner</button><p>Details</p></lr-popover>`);
    const trigger = el.querySelector('button')!;
    const popup = el.shadowRoot!.querySelector('[part~="popup"]')!;
    for (let pass = 0; pass < 2; pass += 1) {
      trigger.dispatchEvent(new MouseEvent('mouseenter', { composed: true }));
      trigger.dispatchEvent(new MouseEvent('mouseleave', { composed: true, relatedTarget: popup }));
      popup.dispatchEvent(new MouseEvent('mouseenter', { composed: true, relatedTarget: trigger }));
      await settlePointer();
      expect(el.open).to.equal(true);
      if (pass === 0) popup.dispatchEvent(new MouseEvent('mouseleave', { composed: true, relatedTarget: trigger }));
    }
    popup.dispatchEvent(new MouseEvent('mouseleave', { composed: true, relatedTarget: document.body }));
    await waitUntil(() => !el.open, 'leaving the popup did not close it');
  });

  it('gives the close button of a menu popup a menu item role and closes from it', async () => {
    const el = await opened(html`<lr-popover popup-role="menu" closable aria-label="Actions">
      <button slot="trigger">Owner</button><button role="menuitem">Copy</button></lr-popover>`);
    const close = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!;
    expect(close.getAttribute('role')).to.equal('menuitem');
    el.popupRole = 'dialog';
    await el.updateComplete;
    expect(close.hasAttribute('role')).to.equal(false);
    close.click();
    await waitUntil(() => !el.open, 'the close button did not close the popup');
  });
});
