import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraFlameGraph, LyraFlameNode } from './flame-graph.class.js';
import '../../lr-flame-graph.js';

const PROFILE: LyraFlameNode = {
  id: 'root',
  name: 'handleRequest',
  value: 100,
  children: [
    { id: 'auth', name: 'verifyToken', value: 35 },
    { id: 'query', name: 'queryDatabase', value: 65 },
  ],
};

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

describe('<lr-flame-graph> reduced motion qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('transitions toolbar controls by default and disables transitions under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraFlameGraph>(
      html`<lr-flame-graph label="CPU profile" .data=${PROFILE}></lr-flame-graph>`,
    );
    const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="table-toggle"]')!;
    expect(maxTransitionSeconds(toggle)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(toggle)).to.equal(0);
  });
});
