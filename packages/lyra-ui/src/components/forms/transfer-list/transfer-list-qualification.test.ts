import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraTransferItem, LyraTransferList } from './transfer-list.class.js';
import '../../lr-transfer-list.js';

const ITEMS: readonly LyraTransferItem[] = [
  { value: 'viewer', label: 'Viewer' },
  { value: 'editor', label: 'Editor' },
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

describe('<lr-transfer-list> reduced motion qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('transitions transfer action icons by default and disables transitions under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraTransferList>(
      html`<lr-transfer-list label="Roles" .items=${ITEMS}></lr-transfer-list>`,
    );
    const icon = el.shadowRoot!.querySelector<HTMLElement>('[part="action-icon"]')!;
    expect(maxTransitionSeconds(icon)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(icon)).to.equal(0);
  });
});
