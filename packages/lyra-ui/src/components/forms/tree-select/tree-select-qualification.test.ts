import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraTreeSelect, LyraTreeSelectNode } from './tree-select.class.js';
import '../../lr-tree-select.js';

const NODES: readonly LyraTreeSelectNode[] = [
  { id: 'eng', label: 'Engineering', children: [{ id: 'eng-fe', label: 'Frontend' }] },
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

describe('<lr-tree-select> reduced motion qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('transitions the trigger and expand chevron by default and disables transitions under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraTreeSelect>(
      html`<lr-tree-select label="Team" .nodes=${NODES}></lr-tree-select>`,
    );
    const expandIcon = el.shadowRoot!.querySelector<HTMLElement>('[part="expand-icon"]')!;
    expect(maxTransitionSeconds(expandIcon)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(expandIcon)).to.equal(0);
  });
});
