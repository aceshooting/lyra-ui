import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraSheet } from '../../lr-sheet.js';
import '../../lr-sheet.js';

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

describe('<lr-sheet> reduced motion qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('transitions sheet chrome by default and suppresses transitions under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraSheet>(html`<lr-sheet label="Details"><p>Sheet body</p></lr-sheet>`);
    await el.show();
    const closeButton = el.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;
    expect(maxTransitionSeconds(closeButton)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(closeButton)).to.equal(0);

    await el.hide();
    expect(el.open).to.equal(false);
  });
});

it('names the dialog from the localized fallback when label holds only spaces', async () => {
  const el = await fixture<LyraSheet>(html`<lr-sheet open label="   " .strings=${{ sheetLabel: 'Panel' }}>Body</lr-sheet>`);
  await el.updateComplete;
  const dialog = el.shadowRoot!.querySelector('dialog')!;
  expect(dialog.getAttribute('aria-label')).to.equal('Panel');
  expect(dialog.hasAttribute('aria-labelledby')).to.equal(false);
  expect(el.shadowRoot!.querySelectorAll('[role="heading"]').length).to.equal(0);
});

it('gives two close detents their own slider value and announcement', async () => {
  for (const [locale, low, high] of [['en-US', '50.1%', '50.4%'], ['de-DE', '50,1\u00a0%', '50,4\u00a0%']] as const) {
    const el = await fixture<LyraSheet>(html`<lr-sheet open label="Sheet" locale=${locale} .detents=${[0.501, 0.504]}
      .strings=${{ sheetSnapped: 'Size {size}', sheetResizeHandle: 'Size', close: 'Close' }}>Body</lr-sheet>`);
    await el.updateComplete;
    const handle = el.shadowRoot!.querySelector('[part="handle"]')!;
    const values = (): (string | null)[] => ['min', 'max', 'now', 'text'].map((name) => handle.getAttribute(`aria-value${name}`));
    expect(values()).to.deep.equal(['50.1', '50.4', '50.1', low]);
    el.snapTo(1);
    await el.updateComplete;
    expect(values()).to.deep.equal(['50.1', '50.4', '50.4', high]);
    await waitUntil(() => sinkTexts('polite').some((text) => text.includes(`Size ${high}`)));
    el.remove();
  }
});
