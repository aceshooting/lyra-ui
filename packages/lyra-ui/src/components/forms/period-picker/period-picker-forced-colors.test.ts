import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-period-picker.js';
import type { LyraPeriodPicker } from '../../lr-period-picker.js';

describe('<lr-period-picker> forced-colors pointer and disabled cues', () => {
  it('draws hover and active outlines on controls and renders disabled controls with GrayText', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const host = await fixture<HTMLDivElement>(html`<div>
        <span id="gray" style="forced-color-adjust: none; color: GrayText"></span>
        <lr-period-picker id="live" value="month:2026-11" today="2026-12-01" locale="en-GB" style="--lr-transition-interactive: none"></lr-period-picker>
        <lr-period-picker id="locked" disabled value="month:2026-11" today="2026-12-01" locale="en-GB" style="--lr-transition-interactive: none"></lr-period-picker>
      </div>`);
      const gray = getComputedStyle(host.querySelector('#gray')!);

      const live = host.querySelector<LyraPeriodPicker>('#live')!;
      const locked = host.querySelector<LyraPeriodPicker>('#locked')!;
      await live.updateComplete;
      await locked.updateComplete;

      const prevBtn = live.shadowRoot!.querySelector<HTMLButtonElement>('[part="previous"]')!;
      await hoverUntilMatched(prevBtn, 'period-picker previous button never hovered');
      await waitUntil(() => getComputedStyle(prevBtn).outlineStyle === 'solid', 'period-picker hover outline missing');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(prevBtn).outlineStyle === 'double', 'period-picker active outline missing');
      await sendMouse({ type: 'up' });

      const lockedTrigger = locked.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
      expect(getComputedStyle(lockedTrigger).opacity).to.equal('1');
      expect(getComputedStyle(lockedTrigger).color).to.equal(gray.color);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
