import { expect, fixture, html } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import '../../lr-color-picker.js';
import type { LyraColorPicker } from '../../lr-color-picker.js';

describe('lr-color-picker coarse-pointer touch target floor', () => {
  it('enforces a 44px touch target floor on sliders, handles, input, and palette swatches under coarse pointers', async () => {
    const el = await fixture<LyraColorPicker>(html`
      <lr-color-picker
        inline
        opacity
        label="Brand"
        value="#0969da"
        .swatches=${['#0969da', '#1a7f37']}
      ></lr-color-picker>
    `);
    await el.updateComplete;

    const sliders = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="slider"]')];
    const gridHandle = el.shadowRoot!.querySelector<HTMLElement>('[part~="grid-handle"]')!;
    const sliderHandles = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="slider-handle"]')];
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part~="input"]')!;
    const swatch = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="swatch"]')!;

    expect(sliders.length).to.equal(2);
    expect(sliderHandles.length).to.equal(2);
    expect(sliders[0]!.getBoundingClientRect().height).to.be.lessThan(44);
    expect(swatch.getBoundingClientRect().height).to.be.lessThan(44);

    const restore = forceCoarsePointer(el);
    try {
      for (const slider of sliders) {
        expect(slider.getBoundingClientRect().height).to.be.at.least(44);
      }
      expect(input.getBoundingClientRect().height).to.be.at.least(44);
      const swatchRect = swatch.getBoundingClientRect();
      expect(swatchRect.width).to.be.at.least(44);
      expect(swatchRect.height).to.be.at.least(44);

      for (const handle of [gridHandle, ...sliderHandles]) {
        const afterStyle = getComputedStyle(handle, '::after');
        expect(parseFloat(afterStyle.width)).to.be.at.least(44);
        expect(parseFloat(afterStyle.height)).to.be.at.least(44);
      }

      // Consumer swatch-size token override stays respected (swatch uses content-box plus border).
      el.style.setProperty('--lr-color-picker-palette-swatch-size', '52px');
      expect(parseFloat(getComputedStyle(swatch).width)).to.be.closeTo(52, 0.5);
    } finally {
      restore();
    }
  });
});
