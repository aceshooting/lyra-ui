import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraComment } from './comment-thread-model.js';
import type { LyraCommentThread } from './comment-thread.class.js';
import '../../lr-comment-thread.js';

const COMMENTS: readonly LyraComment[] = [
  {
    id: 'c1',
    author: 'Ada Lovelace',
    timestamp: '2026-04-12T10:15:00Z',
    body: 'Check the transition behavior.',
    reactions: [{ emoji: '👍', label: 'Thumbs up', count: 2, reacted: false }],
  },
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

describe('<lr-comment-thread> reduced motion qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('disables reaction button transitions under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraCommentThread>(
      html`<lr-comment-thread .comments=${COMMENTS}></lr-comment-thread>`,
    );
    const reaction = el.shadowRoot!.querySelector<HTMLElement>('[part="reaction"]')!;
    expect(maxTransitionSeconds(reaction)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(reaction)).to.equal(0);
  });
});
