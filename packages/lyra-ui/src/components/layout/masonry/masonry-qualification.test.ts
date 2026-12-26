import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraMasonry } from './masonry.class.js';
import '../../lr-masonry.js';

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

describe('<lr-masonry> reduced motion qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('animates card reflow transitions by default and suppresses them under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraMasonry>(html`
      <lr-masonry columns="2" gap="8px" style="inline-size: 400px">
        <div id="card-a" style="height: 80px">A</div>
        <div id="card-b" style="height: 120px">B</div>
      </lr-masonry>
    `);
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="base"][data-ready][data-animated]') !== null,
      'masonry layout ready and animated',
    );
    const card = el.querySelector<HTMLElement>('#card-a')!;
    expect(maxTransitionSeconds(card)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(card)).to.equal(0);
  });
});
