import { expect, fixture, html } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import '../../lr-rating.js';
import type { LyraRating } from '../../lr-rating.js';

describe('lr-rating coarse-pointer touch target floor', () => {
  it('enforces a 44px touch height and 44px star center-to-center pitch under coarse pointers', async () => {
    const el = await fixture<LyraRating>(html`<lr-rating label="Score" value="3"></lr-rating>`);
    await el.updateComplete;

    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const stars = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="star"]')];
    expect(stars.length).to.equal(5);
    expect(base.getBoundingClientRect().height).to.be.lessThan(44);

    const restore = forceCoarsePointer(el);
    try {
      const baseRect = base.getBoundingClientRect();
      expect(baseRect.height).to.be.at.least(44);
      expect(baseRect.width).to.be.at.least(44);
      const firstRect = stars[0]!.getBoundingClientRect();
      const secondRect = stars[1]!.getBoundingClientRect();
      const centerPitch = (secondRect.left + secondRect.width / 2) - (firstRect.left + firstRect.width / 2);
      expect(centerPitch).to.be.at.least(43.5);

      // Author gap override stays respected.
      el.style.setProperty('--lr-rating-gap', '4px');
      expect(parseFloat(getComputedStyle(base).columnGap || getComputedStyle(base).gap)).to.be.closeTo(4, 0.5);
    } finally {
      restore();
    }
  });
});
