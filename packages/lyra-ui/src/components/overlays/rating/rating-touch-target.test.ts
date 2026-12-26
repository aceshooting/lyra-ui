import { expect, fixture, html } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import '../../lr-rating.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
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

      // A tap beside or above a star reaches that star.
      const fourth = stars[3]!.getBoundingClientRect();
      const middle = fourth.top + fourth.height / 2;
      const hit = (x: number, y: number) =>
        el.shadowRoot!.elementFromPoint(x, y)?.closest('[data-value]')?.getAttribute('data-value') ?? null;
      expect(hit(fourth.right + 8, middle)).to.equal('4');
      expect(hit(fourth.left - 8, middle)).to.equal('4');
      expect(hit(fourth.left + fourth.width / 2, fourth.top - 8)).to.equal('4');
      const last = stars[4]!.getBoundingClientRect();
      expect(hit(last.right + 8, middle)).to.equal('5');
      expect(last.right + 8).to.be.lessThan(base.getBoundingClientRect().right);
      expect(el.scrollWidth).to.be.at.most(el.clientWidth);
      await sendMouse({ type: 'click', position: [Math.round(fourth.right + 8), Math.round(middle)] });
      expect(el.value).to.equal(4);
      await resetMouse();

      // Author gap override stays respected.
      el.style.setProperty('--lr-rating-gap', '4px');
      expect(parseFloat(getComputedStyle(base).columnGap || getComputedStyle(base).gap)).to.be.closeTo(4, 0.5);
    } finally {
      restore();
    }
  });
});
