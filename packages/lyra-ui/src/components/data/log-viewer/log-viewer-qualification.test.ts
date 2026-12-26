import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraLogEntry, LyraLogViewer } from './log-viewer.class.js';
import '../../lr-log-viewer.js';

const ENTRIES: readonly LyraLogEntry[] = [
  { id: 'e1', timestamp: '2026-01-15T10:00:00.000Z', level: 'info', source: 'api', message: 'Started' },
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

describe('<lr-log-viewer> reduced motion qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('transitions toolbar controls by default and disables transitions under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraLogViewer>(
      html`<lr-log-viewer .entries=${ENTRIES}></lr-log-viewer>`,
    );
    const wrapToggle = el.shadowRoot!.querySelector<HTMLElement>('[part~="wrap-toggle"]')!;
    expect(maxTransitionSeconds(wrapToggle)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(wrapToggle)).to.equal(0);
  });
});
