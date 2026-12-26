import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-color-picker.js';
import type { LyraColorPicker } from '../../lr-color-picker.js';

describe('<lr-color-picker> forced-colors hover and press contrast', () => {
  it('draws a visible CanvasText outset double outline on trigger :hover:active instead of Highlight-on-Highlight', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const root = await fixture<HTMLDivElement>(html`<div style="padding: 24px">
        <span id="probe" style="forced-color-adjust: none; background-color: Highlight; color: CanvasText;"></span>
        <lr-color-picker data-lr-theme-scope value="#336699" label="Accent" style="--lr-transition-fast: 0s"></lr-color-picker>
      </div>`);
      const probe = getComputedStyle(root.querySelector('#probe')!);
      const picker = root.querySelector<LyraColorPicker>('lr-color-picker')!;
      await picker.updateComplete;
      const trigger = picker.shadowRoot!.querySelector<HTMLButtonElement>('[part~="trigger"]')!;

      await hoverUntilMatched(trigger, 'color-picker trigger never hovered');
      await waitUntil(() => getComputedStyle(trigger).backgroundColor === probe.backgroundColor, 'hover fill missing');

      await sendMouse({ type: 'down', button: 'left' });
      try {
        await waitUntil(() => getComputedStyle(trigger).outlineStyle === 'double', 'active outline missing');
        const active = getComputedStyle(trigger);
        expect(active.outlineColor).to.equal(probe.color);
        expect(active.outlineColor).to.not.equal(active.backgroundColor);
        expect(active.outlineOffset).to.equal('0px');
      } finally {
        await sendMouse({ type: 'up', button: 'left' });
      }
      await settlePointer();
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
