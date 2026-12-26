import { expect, fixture, html } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import '../../lr-slider.js';
import type { LyraSlider } from '../../lr-slider.js';

describe('lr-slider coarse-pointer touch target floor', () => {
  it('enforces a 44px touch target floor on horizontal and vertical sliders under coarse pointers', async () => {
    const horizontal = await fixture<LyraSlider>(html`<lr-slider label="Volume" value="40"></lr-slider>`);
    await horizontal.updateComplete;
    const base = horizontal.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const thumb = horizontal.shadowRoot!.querySelector<HTMLElement>('[part~="thumb"]')!;

    const fineHeight = base.getBoundingClientRect().height;
    expect(fineHeight).to.be.lessThan(44);

    const restoreHorizontal = forceCoarsePointer(horizontal);
    try {
      expect(base.getBoundingClientRect().height).to.be.at.least(44);
      const beforeStyle = getComputedStyle(thumb, '::before');
      expect(parseFloat(beforeStyle.width)).to.be.at.least(44);
      expect(parseFloat(beforeStyle.height)).to.be.at.least(44);

      // Author token override remains respected.
      horizontal.style.setProperty('--lr-slider-row-size', '56px');
      expect(base.getBoundingClientRect().height).to.be.closeTo(56, 0.5);
    } finally {
      restoreHorizontal();
    }

    const vertical = await fixture<LyraSlider>(html`<lr-slider orientation="vertical" label="Gain" value="50"></lr-slider>`);
    await vertical.updateComplete;
    const verticalBase = vertical.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const restoreVertical = forceCoarsePointer(vertical);
    try {
      expect(verticalBase.getBoundingClientRect().width).to.be.at.least(44);
    } finally {
      restoreVertical();
    }
  });
});
