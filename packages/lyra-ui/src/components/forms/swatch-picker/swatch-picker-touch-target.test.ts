import { expect, fixture, html } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import '../../lr-swatch-picker.js';
import type { LyraSwatchPicker } from '../../lr-swatch-picker.js';

const ITEMS = [
  { value: 'blue', color: '#0969da', label: 'Blue' },
  { value: 'green', color: '#1a7f37', label: 'Green' },
];

describe('lr-swatch-picker coarse-pointer touch target floor', () => {
  it('lifts default and compact swatch sizes to 44px under coarse pointers while respecting author overrides', async () => {
    for (const size of [undefined, '2xs', 'xs', 's', 'small'] as const) {
      const el = await fixture<LyraSwatchPicker>(html`
        <lr-swatch-picker aria-label="Accent" .items=${ITEMS}></lr-swatch-picker>
      `);
      if (size !== undefined) el.setAttribute('size', size);
      await el.updateComplete;

      const swatch = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="swatch"]')!;
      const fineRect = swatch.getBoundingClientRect();
      expect(fineRect.width, `fine ${size ?? 'default'}`).to.be.lessThan(44);

      const restore = forceCoarsePointer(el);
      try {
        const coarseRect = swatch.getBoundingClientRect();
        expect(coarseRect.width, `coarse width ${size ?? 'default'}`).to.be.at.least(44);
        expect(coarseRect.height, `coarse height ${size ?? 'default'}`).to.be.at.least(44);

        if (size === undefined) {
          el.style.setProperty('--lr-swatch-picker-hit-size', '56px');
          expect(swatch.getBoundingClientRect().width).to.be.closeTo(56, 0.5);
        }
      } finally {
        restore();
      }
    }
  });
});
