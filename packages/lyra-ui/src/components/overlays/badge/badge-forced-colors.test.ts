import { expect, fixture, html } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-badge.js';
import type { LyraBadge } from '../../lr-badge.js';

describe('<lr-badge> forced-colors boundary', () => {
  it('retains a visible system-color border on filled badges under forced colors', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const host = await fixture<HTMLDivElement>(html`<div>
        <span id="canvasText" style="forced-color-adjust: none; border: 1px solid CanvasText"></span>
        <lr-badge variant="brand" appearance="filled" pill>New</lr-badge>
      </div>`);
      const badge = host.querySelector<LyraBadge>('lr-badge')!;
      await badge.updateComplete;
      const canvasText = getComputedStyle(host.querySelector('#canvasText')!);
      const base = badge.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      expect(getComputedStyle(base).borderTopColor).to.equal(canvasText.borderTopColor);
      expect(parseFloat(getComputedStyle(base).borderTopWidth)).to.be.greaterThan(0);
    } finally {
      await setForcedColors('none');
    }
  });
});
