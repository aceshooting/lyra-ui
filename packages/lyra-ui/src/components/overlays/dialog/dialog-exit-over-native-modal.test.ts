import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import '../../lr-dialog.js';
import '../../lr-drawer.js';
import '../../lr-sheet.js';
import type { LyraDialog } from '../../lr-dialog.js';
import type { LyraSheet } from '../../lr-sheet.js';

afterEach(() => resetMouse());

for (const name of ['lr-dialog', 'lr-drawer'] as const) {
  it(`${name} gives the sheet below it focus, clicks and Escape back while it is still closing`, async () => {
    const page = await fixture<HTMLElement>(html`<div><lr-sheet label="Below"><button id="below">Below</button></lr-sheet></div>`);
    const sheet = page.querySelector<LyraSheet>('lr-sheet')!;
    const below = page.querySelector<HTMLButtonElement>('#below')!;
    const upper = document.createElement(name) as LyraDialog;
    upper.label = 'Above';
    upper.style.cssText = '--show-duration: 0ms; --hide-duration: 1500ms;';
    upper.innerHTML = '<button autofocus>Above</button>';
    page.append(upper);
    let clicks = 0;
    below.addEventListener('click', () => { clicks += 1; });
    try {
      await sheet.show();
      below.focus();
      await upper.show();
      const carrier = upper.shadowRoot!.querySelector<HTMLDialogElement>('dialog')!;
      expect(carrier.matches(':modal'), 'the dialog needs a native modal of its own here').to.equal(true);
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !upper.open);
      await upper.updateComplete;
      expect(upper.hasAttribute('data-closing'), 'the exit still runs').to.equal(true);
      expect(carrier.matches(':modal')).to.equal(false);
      expect(getComputedStyle(carrier).display, 'the closing surface stays painted').to.equal('flex');
      await waitUntil(() => deepActiveElementIn(document) === below, 'focus returns at once', { timeout: 500 });
      const box = below.getBoundingClientRect();
      await sendMouse({ type: 'click', position: [box.left + box.width / 2, box.top + box.height / 2] });
      expect(clicks).to.equal(1);
      expect(upper.hasAttribute('data-closing')).to.equal(true);

      await upper.show();
      expect(carrier.isConnected && carrier.matches(':modal'), 'reopened during the exit').to.equal(true);
      expect(carrier.inert).to.equal(false);
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !upper.open);
      await upper.updateComplete;
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !sheet.open, 'a second Escape closes the sheet', { timeout: 500 });
    } finally {
      upper.remove();
      sheet.remove();
    }
  });
}
