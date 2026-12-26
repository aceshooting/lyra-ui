import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraEditable } from './editable.class.js';
import '../../lr-editable.js';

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

describe('<lr-editable> reduced motion qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('transitions the preview trigger by default and disables transitions under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraEditable>(html`<lr-editable label="Title" value="Quarterly report"></lr-editable>`);
    const preview = el.shadowRoot!.querySelector<HTMLElement>('[part="preview"]')!;
    expect(maxTransitionSeconds(preview)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(preview)).to.equal(0);
  });
});
