import { expect, fixture, html } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import '../../lr-suggestion-chips.js';
import type { LyraSuggestionChips } from '../../lr-suggestion-chips.js';

describe('<lr-suggestion-chips> coarse-pointer touch floor', () => {
  it('enforces a 44px touch target floor on suggestion chips under coarse pointers', async () => {
    const el = await fixture<LyraSuggestionChips>(html`
      <lr-suggestion-chips .suggestions=${[{ suggestionId: 'a', label: 'Go' }]}></lr-suggestion-chips>
    `);
    await el.updateComplete;
    const chip = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="chip"]')!;
    expect(chip.getBoundingClientRect().height).to.be.at.least(24);

    const restore = forceCoarsePointer(el);
    try {
      const rect = chip.getBoundingClientRect();
      expect(rect.width).to.be.at.least(44);
      expect(rect.height).to.be.at.least(44);
    } finally {
      restore();
    }
  });
});
