import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { setReducedMotion, type ReducedMotionPreference } from '../../../../test/wtr-media.js';
import '../../lr-date-input.js';
import '../../lr-date-picker.js';
import type { LyraDateInput } from '../../lr-date-input.js';
import type { LyraDatePicker } from '../../lr-date-picker.js';

const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

/** Longest computed transition duration of an element, in seconds. */
function longestTransition(element: Element): number {
  return Math.max(
    ...getComputedStyle(element)
      .transitionDuration.split(',')
      .map((value) => {
        const seconds = parseFloat(value);
        return value.trim().endsWith('ms') ? seconds / 1000 : seconds;
      }),
  );
}

/** Sets the preference, then waits a frame: WebKit applies it on the next rendering update. */
async function preferMotion(preference: ReducedMotionPreference): Promise<void> {
  await setReducedMotion(preference);
  await nextFrame();
}

async function withReducedMotion(run: () => Promise<void>): Promise<void> {
  await preferMotion('reduce');
  try {
    expect(matchMedia(REDUCE_QUERY).matches).to.equal(true);
    await run();
  } finally {
    await preferMotion('no-preference');
  }
}

describe('date picker and date input reduced motion', () => {
  afterEach(async () => {
    await preferMotion('no-preference');
  });

  it('eases the date-picker title paint by default and snaps it under reduced motion', async () => {
    await preferMotion('no-preference');
    expect(matchMedia(REDUCE_QUERY).matches).to.equal(false);
    const el = await fixture<LyraDatePicker>(
      html`<lr-date-picker data-lr-theme-scope value="2026-03-16"></lr-date-picker>`,
    );
    const title = el.shadowRoot!.querySelector<HTMLElement>('[part~="title"]')!;
    expect(longestTransition(title)).to.be.greaterThan(0.05);

    await withReducedMotion(async () => {
      expect(longestTransition(title)).to.be.below(0.01);
    });
    expect(longestTransition(title)).to.be.greaterThan(0.05);
  });

  it('animates the date-input popup reveal by default and opens it without motion under reduced motion', async () => {
    await preferMotion('no-preference');
    const el = await fixture<LyraDateInput>(html`
      <lr-date-input data-lr-theme-scope value="2026-03-16"
        style="--show-duration: 1s; --hide-duration: 1s"></lr-date-input>
    `);
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;

    // Default branch: the author duration drives a real opening transition.
    const shown = el.show();
    await waitUntil(() => panel.getAnimations().length > 0, 'opening transition starts');
    expect(longestTransition(panel)).to.be.greaterThan(0.5);
    panel.getAnimations().forEach((animation) => animation.finish());
    await shown;
    const hidden = el.hide();
    await waitUntil(() => panel.getAnimations().length > 0, 'closing transition starts');
    panel.getAnimations().forEach((animation) => animation.finish());
    await hidden;
    expect(panel.hasAttribute('hidden')).to.equal(true);

    // Reduced branch: the same author duration is suppressed and the popup settles at once.
    await withReducedMotion(async () => {
      await el.show();
      expect(longestTransition(panel)).to.equal(0);
      expect(panel.getAnimations().length).to.equal(0);
      expect(getComputedStyle(panel).visibility).to.equal('visible');
      expect(getComputedStyle(panel).opacity).to.equal('1');
      await el.hide();
      expect(panel.getAnimations().length).to.equal(0);
      expect(panel.hasAttribute('hidden')).to.equal(true);
    });
  });
});
