import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-checkbox.js';
import type { LyraCheckbox } from '../../lr-checkbox.js';

describe('<lr-checkbox> forced-colors pointer, invalid, and disabled cues', () => {
  it('distinguishes hover Highlight, active double outline, invalid dashed LinkText, and disabled GrayText', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const host = await fixture<HTMLDivElement>(html`<div>
        <span id="hl" style="forced-color-adjust: none; border: 1px solid Highlight"></span>
        <span id="gray" style="forced-color-adjust: none; color: GrayText"></span>
        <lr-checkbox id="live" style="--lr-transition-interactive: none">Subscribe</lr-checkbox>
        <lr-checkbox id="invalid" required style="--lr-transition-interactive: none">Terms</lr-checkbox>
        <lr-checkbox id="locked" disabled style="--lr-transition-interactive: none">Locked</lr-checkbox>
      </div>`);
      const hl = getComputedStyle(host.querySelector('#hl')!);
      const gray = getComputedStyle(host.querySelector('#gray')!);

      const live = host.querySelector<LyraCheckbox>('#live')!;
      const invalid = host.querySelector<LyraCheckbox>('#invalid')!;
      const locked = host.querySelector<LyraCheckbox>('#locked')!;
      await live.updateComplete;
      await invalid.updateComplete;
      await locked.updateComplete;

      const liveBox = live.shadowRoot!.querySelector<HTMLElement>('[part~="box"]')!;
      await hoverUntilMatched(liveBox, 'checkbox box never hovered');
      await waitUntil(
        () => getComputedStyle(liveBox).borderTopColor === hl.borderTopColor,
        'checkbox hover border did not paint Highlight',
      );
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(liveBox).outlineStyle === 'double',
        'checkbox active outline did not paint double',
      );
      await sendMouse({ type: 'up' });

      invalid.reportValidity();
      await invalid.updateComplete;
      const invalidBox = invalid.shadowRoot!.querySelector<HTMLElement>('[part~="box"]')!;
      expect(getComputedStyle(invalidBox).borderTopStyle).to.equal('dashed');

      const lockedLayout = locked.shadowRoot!.querySelector<HTMLElement>('.checkbox-layout')!;
      const lockedLabel = locked.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
      expect(getComputedStyle(lockedLayout).opacity).to.equal('1');
      expect(getComputedStyle(lockedLabel).color).to.equal(gray.color);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
