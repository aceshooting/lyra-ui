import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraSearchQueryInput } from './search-query-input.class.js';
import '../../lr-search-query-input.js';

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

describe('<lr-search-query-input> reduced motion qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('honors opt-in field transitions by default and suppresses them under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input
        label="Filter"
        style="--lr-form-control-transition: border-color 200ms ease"
      ></lr-search-query-input>
    `);
    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part="input-wrapper"]')!;
    expect(maxTransitionSeconds(wrapper)).to.be.greaterThan(0.1);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(wrapper)).to.equal(0);
  });
});
