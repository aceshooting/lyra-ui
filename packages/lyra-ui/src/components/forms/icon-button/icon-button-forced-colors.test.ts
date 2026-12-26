import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-icon-button.js';
import type { LyraIconButton } from '../../lr-icon-button.js';

describe('<lr-icon-button> forced-colors hover and press contrast', () => {
  it('draws a contrasting HighlightText double outline over Highlight fill during :hover:active', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const root = await fixture<HTMLDivElement>(html`<div style="padding: 24px">
        <span id="hl" style="forced-color-adjust: none; background-color: Highlight; color: HighlightText;"></span>
        <lr-icon-button name="x" label="Close" style="--lr-transition-interactive: none"></lr-icon-button>
      </div>`);
      const hl = getComputedStyle(root.querySelector('#hl')!);
      const el = root.querySelector<LyraIconButton>('lr-icon-button')!;
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="button"]')!;

      await hoverUntilMatched(button, 'icon-button never hovered');
      await waitUntil(() => getComputedStyle(button).backgroundColor === hl.backgroundColor, 'hover fill missing');
      expect(getComputedStyle(button).color).to.equal(hl.color);

      await sendMouse({ type: 'down', button: 'left' });
      try {
        await waitUntil(() => getComputedStyle(button).outlineStyle === 'double', 'active outline missing');
        const active = getComputedStyle(button);
        expect(active.backgroundColor).to.equal(hl.backgroundColor);
        expect(active.color).to.equal(hl.color);
        expect(active.outlineColor).to.equal(hl.color);
        expect(active.outlineColor).to.not.equal(active.backgroundColor);
        if (CSS.supports('forced-color-adjust', 'none')) {
          expect(active.forcedColorAdjust).to.equal('none');
        }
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
