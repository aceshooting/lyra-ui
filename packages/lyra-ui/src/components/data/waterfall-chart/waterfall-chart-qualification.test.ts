import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraWaterfallChart } from './waterfall-chart.class.js';
import type { LyraWaterfallStep } from './waterfall-chart-model.js';
import '../../lr-waterfall-chart.js';

const STEPS: readonly LyraWaterfallStep[] = [
  { id: 'open', label: 'Opening', value: 1000, kind: 'total' },
  { id: 'gain', label: 'New revenue', value: 350 },
  { id: 'loss', label: 'Churn', value: -120 },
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

describe('<lr-waterfall-chart> reduced motion qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('transitions bar fills by default and disables transitions under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraWaterfallChart>(
      html`<lr-waterfall-chart label="Revenue bridge" .steps=${STEPS}></lr-waterfall-chart>`,
    );
    const bar = el.shadowRoot!.querySelector('.bar-fill')!;
    expect(maxTransitionSeconds(bar)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(bar)).to.equal(0);
  });
});
