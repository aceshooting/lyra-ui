import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraStep } from '../../lr-step.js';
import '../../lr-step.js';

describe('<lr-step> reduced motion qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('runs the attention animation by default and stops it under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraStep>(html`<lr-step name="Review" attention="pulse">Review</lr-step>`);
    const marker = el.shadowRoot!.querySelector<HTMLElement>('[part="marker"]')!;
    expect(getComputedStyle(marker).animationName).to.not.equal('none');

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(getComputedStyle(marker).animationName).to.equal('none');
  });
});
