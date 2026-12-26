import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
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

it('repaints with the current theme when it is reattached at the same width', async () => {
  const el = await fixture<LyraFlameGraph>(html`<lr-flame-graph
    style="inline-size: 640px; --lr-flame-graph-padding: 0px; --lr-border-width-thin: 0px" .data=${PROFILE}></lr-flame-graph>`);
  await waitUntil(() => el.paintStats !== null, 'first paint');
  // Without padding and border the plot is as wide as the host, so no size report triggers a repaint.
  const parent = el.parentElement!;
  const canvas = el.shadowRoot!.querySelector('canvas')!;
  await nextFrame();
  await nextFrame();
  const context = canvas.getContext('2d')!;
  const inked = () => context.getImageData(0, 0, canvas.width, canvas.height).data.some(value => value !== 0);
  // The first reconnect may render again to follow the locale; the later ones change nothing else.
  for (const round of [1, 2, 3]) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    expect(inked()).to.equal(false);
    el.remove();
    await nextFrame();
    parent.append(el);
    await waitUntil(inked, `repainted after reattaching, round ${round}`);
    await nextFrame();
    await nextFrame();
  }
});
