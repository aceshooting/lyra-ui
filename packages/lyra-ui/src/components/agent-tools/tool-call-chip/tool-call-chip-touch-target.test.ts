import { expect, fixture, html } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import '../../lr-tool-call-chip.js';
import type { LyraToolCallChip } from '../../lr-tool-call-chip.js';

describe('<lr-tool-call-chip> coarse-pointer touch floor', () => {
  it('enforces a 44px touch target floor on the chip button under coarse pointers', async () => {
    const el = await fixture<LyraToolCallChip>(html`<lr-tool-call-chip name="Run"></lr-tool-call-chip>`);
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!;
    expect(base.getBoundingClientRect().height).to.be.at.least(24);

    const restore = forceCoarsePointer(el);
    try {
      const rect = base.getBoundingClientRect();
      expect(rect.width).to.be.at.least(44);
      expect(rect.height).to.be.at.least(44);
    } finally {
      restore();
    }
  });
});
