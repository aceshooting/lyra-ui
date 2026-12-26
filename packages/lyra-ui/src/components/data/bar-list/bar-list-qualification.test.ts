import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraBarList, LyraBarListItem } from './bar-list.class.js';
import '../../lr-bar-list.js';

const ITEMS: readonly LyraBarListItem[] = [
  { label: '/home', value: 4800 },
  { label: '/docs', value: 2400 },
];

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

describe('<lr-bar-list> reduced motion qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('transitions bar width by default and disables transitions under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraBarList>(html`<lr-bar-list label="Pages" .items=${ITEMS}></lr-bar-list>`);
    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part~="bar"]')!;
    expect(maxTransitionSeconds(bar)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(bar)).to.equal(0);
  });
});
