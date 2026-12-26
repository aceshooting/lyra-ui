import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraRadialBar, LyraRadialBarSegment } from './radial-bar.class.js';
import '../../lr-radial-bar.js';

const SEGMENTS: readonly LyraRadialBarSegment[] = [
  { label: 'Chrome', value: 275, max: 300 },
  { label: 'Firefox', value: 180, max: 300 },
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

describe('<lr-radial-bar> reduced motion qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('transitions radial arcs by default and disables transitions under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraRadialBar>(
      html`<lr-radial-bar label="Usage" .segments=${SEGMENTS}></lr-radial-bar>`,
    );
    const arc = el.shadowRoot!.querySelector('[part~="arc"]')!;
    expect(maxTransitionSeconds(arc)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(arc)).to.equal(0);
  });
});
