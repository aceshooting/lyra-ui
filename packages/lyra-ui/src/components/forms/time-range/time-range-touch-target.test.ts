import { expect, fixture, html } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import '../../lr-time-range.js';
import type { LyraTimeRange } from '../../lr-time-range.js';

describe('lr-time-range coarse-pointer touch target floor', () => {
  it('enforces a 44px touch target floor on track, handles, and preset buttons under coarse pointers', async () => {
    const el = await fixture<LyraTimeRange>(html`
      <lr-time-range
        .presets=${[
          { label: '1h', start: 0, end: 1 },
          { label: '24h', start: 0, end: 24 },
        ]}
      ></lr-time-range>
    `);
    await el.updateComplete;

    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const startHandle = el.shadowRoot!.querySelector<HTMLElement>('[part="handle-start"]')!;
    const endHandle = el.shadowRoot!.querySelector<HTMLElement>('[part="handle-end"]')!;
    const preset = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="preset-button"]')!;

    expect(base.getBoundingClientRect().height).to.be.lessThan(44);

    const restore = forceCoarsePointer(el);
    try {
      expect(base.getBoundingClientRect().height).to.be.at.least(44);
      for (const handle of [startHandle, endHandle]) {
        const beforeStyle = getComputedStyle(handle, '::before');
        expect(parseFloat(beforeStyle.width)).to.be.at.least(44);
        expect(parseFloat(beforeStyle.height)).to.be.at.least(44);
      }
      const presetRect = preset.getBoundingClientRect();
      expect(presetRect.height).to.be.at.least(44);
      expect(presetRect.width).to.be.at.least(44);

      el.style.setProperty('--lr-time-range-base-size', '54px');
      expect(base.getBoundingClientRect().height).to.be.closeTo(54, 0.5);
    } finally {
      restore();
    }
  });
});
