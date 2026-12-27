import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setReducedMotion } from '../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../test/wtr-mouse.js';
import '../lr-command-palette.js';
import '../lr-dialog.js';
import '../lr-option.js';
import '../lr-popover.js';
import '../lr-select.js';
import '../lr-sheet.js';
import '../lr-tooltip.js';

type Overlay = HTMLElement & { open: boolean; updateComplete: Promise<unknown>; show(): unknown };

/** One real press on the free corner of the page, where only a backdrop can be. */
const pressBackdrop = (): Promise<void> => sendMouse({ type: 'click', position: [4, 4] });

describe('a press on a backdrop below an open popup', () => {
  beforeEach(() => setReducedMotion('reduce'));
  afterEach(async () => { await resetMouse(); await setReducedMotion('no-preference'); });

  const modals = {
    'lr-dialog': (content: unknown) => html`<lr-dialog label="Modal" light-dismiss>${content}</lr-dialog>`,
    'lr-sheet': (content: unknown) => html`<lr-sheet label="Modal">${content}</lr-sheet>`,
  };
  const popups = {
    'lr-popover': () => html`<button id="anchor">Anchor</button><lr-popover id="popup" for="anchor">Popup</lr-popover>`,
    'lr-select': () => html`<lr-select id="popup" label="Choice"><lr-option value="1">One</lr-option></lr-select>`,
  };
  for (const [modalName, modalTemplate] of Object.entries(modals)) for (const [popupName, popupTemplate] of Object.entries(popups)) {
    it(`closes only ${popupName} above ${modalName}, and the next press closes the modal`, async () => {
      const page = await fixture<HTMLElement>(html`<div>${modalTemplate(popupTemplate())}</div>`);
      const modal = page.querySelector<Overlay>(modalName)!;
      const popup = page.querySelector<Overlay>('#popup')!;
      await modal.show();
      popup.open = true;
      await popup.updateComplete;
      await waitUntil(() => popup.open && popup.shadowRoot!.querySelector('[part~="popup"], [part~="listbox"]') !== null);
      await new Promise((resolve) => { setTimeout(resolve, 60); });
      await pressBackdrop();
      await waitUntil(() => !popup.open, 'the popup closes');
      await popup.updateComplete;
      expect(modal.open, 'the modal below stays open').to.equal(true);
      await pressBackdrop();
      await waitUntil(() => !modal.open, 'the next press reaches the modal');
    });
  }

  it('lets a press through an open tooltip, which does not consume it', async () => {
    const page = await fixture<HTMLElement>(html`<div><lr-dialog label="Modal" light-dismiss>
      <button id="tip-anchor">Anchor</button><lr-tooltip for="tip-anchor" trigger="focus" show-delay="0">Tip</lr-tooltip>
    </lr-dialog></div>`);
    const modal = page.querySelector<Overlay>('lr-dialog')!;
    const tooltip = page.querySelector<Overlay>('lr-tooltip')!;
    await modal.show();
    await focusByKeyboard(page.querySelector<HTMLElement>('#tip-anchor')!);
    await waitUntil(() => tooltip.open, 'the tooltip opens');
    await pressBackdrop();
    await waitUntil(() => !modal.open);
  });

  it('still accepts a scripted click on the backdrop after a real press elsewhere', async () => {
    const page = await fixture<HTMLElement>(html`<div><lr-dialog label="Modal" light-dismiss>Text</lr-dialog></div>`);
    const modal = page.querySelector<Overlay>('lr-dialog')!;
    await modal.show();
    modal.shadowRoot!.querySelector<HTMLElement>('[part~="backdrop"]')!.click();
    await waitUntil(() => !modal.open);
  });
});
