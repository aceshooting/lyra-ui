import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraSheet } from '../../lr-sheet.js';
import '../../lr-sheet.js';

function maxTransitionSeconds(element: Element): number {
  return Math.max(
    ...getComputedStyle(element)
      .transitionDuration.split(',')
      .map((entry) => {
        const value = parseFloat(entry);
        return entry.trim().endsWith('ms') ? value / 1000 : value;
      }),
  );
}

describe('<lr-sheet> reduced motion qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('transitions sheet chrome by default and suppresses transitions under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraSheet>(html`<lr-sheet label="Details"><p>Sheet body</p></lr-sheet>`);
    await el.show();
    const closeButton = el.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;
    expect(maxTransitionSeconds(closeButton)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(closeButton)).to.equal(0);

    await el.hide();
    expect(el.open).to.equal(false);
  });
});
