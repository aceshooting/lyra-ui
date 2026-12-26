import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraTransferManager } from '../../lr-transfer-manager.js';
import '../../lr-transfer-manager.js';

const QUEUE = [
  { id: 'job-1', name: 'Archive.tar', status: 'active', bytesDone: 40, bytesTotal: 100 },
] as const;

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

describe('<lr-transfer-manager> reduced motion qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('transitions queue controls by default and disables transitions under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraTransferManager>(
      html`<lr-transfer-manager .transfers=${QUEUE}></lr-transfer-manager>`,
    );
    const disclosure = el.shadowRoot!.querySelector<HTMLElement>('[part="disclosure"]')!;
    expect(maxTransitionSeconds(disclosure)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(disclosure)).to.equal(0);
  });
});
