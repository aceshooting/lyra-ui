import { expect, fixture, html } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-chip.js';
import type { LyraChip } from '../../lr-chip.js';

describe('<lr-chip> forced-colors boundaries and disabled state', () => {
  it('retains visible pill borders on non-neutral chips and paints disabled selected chips with GrayText', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const host = await fixture<HTMLDivElement>(html`<div>
        <span id="canvasText" style="forced-color-adjust: none; border: 1px solid CanvasText"></span>
        <span id="gray" style="forced-color-adjust: none; border: 1px solid GrayText; color: GrayText"></span>
        <span id="hl" style="forced-color-adjust: none; background-color: Highlight; color: HighlightText"></span>
        <lr-chip id="brand" variant="brand" pill>Tag</lr-chip>
        <lr-chip id="disabled-selected" toggleable selected disabled>Locked</lr-chip>
      </div>`);
      const brand = host.querySelector<LyraChip>('#brand')!;
      const disabledSelected = host.querySelector<LyraChip>('#disabled-selected')!;
      await brand.updateComplete;
      await disabledSelected.updateComplete;

      const canvasText = getComputedStyle(host.querySelector('#canvasText')!);
      const gray = getComputedStyle(host.querySelector('#gray')!);
      const hl = getComputedStyle(host.querySelector('#hl')!);

      const brandBase = brand.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      expect(getComputedStyle(brandBase).borderTopColor).to.equal(canvasText.borderTopColor);

      const lockedBase = disabledSelected.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      expect(getComputedStyle(disabledSelected).opacity).to.equal('1');
      expect(getComputedStyle(lockedBase).borderTopColor).to.equal(gray.borderTopColor);
      expect(getComputedStyle(lockedBase).color).to.equal(gray.color);
      expect(getComputedStyle(lockedBase).backgroundColor).to.not.equal(hl.backgroundColor);
    } finally {
      await setForcedColors('none');
    }
  });
});
