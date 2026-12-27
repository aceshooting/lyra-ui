import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraSheet } from '../../lr-sheet.js';
import '../../lr-sheet.js';
import { resolveDragSnap } from './sheet-model.js';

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

it('keeps two detents one smallest step apart', async () => {
  const el = await fixture<LyraSheet>(html`<lr-sheet open label="Sheet" .detents=${[0.5, 0.5001, 0.50012, 0.3333, 0.3334]}>Body</lr-sheet>`);
  expect(el.detents).to.deep.equal([0.3333, 0.3334, 0.5, 0.5001]);
  // A fast drag from one detent reaches its close neighbour, in both directions.
  const drag = { detents: el.detents, dismissible: false };
  expect(resolveDragSnap({ ...drag, startIndex: 0, currentRatio: 0.3333, growthVelocityPxPerMs: 1 })).to.include({ index: 1 });
  expect(resolveDragSnap({ ...drag, startIndex: 3, currentRatio: 0.5001, growthVelocityPxPerMs: -1 })).to.include({ index: 2 });
});

it('announces only the size a listener moved the sheet to', async () => {
  const el = await fixture<LyraSheet>(html`<lr-sheet open label="Sheet" .detents=${[0.3, 0.6, 0.9]}
    .strings=${{ sheetSnapped: 'Listener size {size}' }}>Body</lr-sheet>`);
  await el.updateComplete;
  el.addEventListener('lr-snap-change', () => el.snapTo(2), { once: true });
  el.snapTo(1);
  expect(el.activeDetent).to.equal(2);
  await waitUntil(() => sinkTexts('polite').some((text) => text.includes('Listener size 90%')));
  await nextFrame();
  expect(sinkTexts('polite').filter((text) => text.includes('Listener size 60%'))).to.deep.equal([]);
});

it('announces once the size that shows after every snap listener has finished', async () => {
  const cases: readonly [string, number, string, (el: LyraSheet) => void][] = [
    ['Replaced', 2, '80%', (el) => { el.snapTo(2); el.detents = [0.3, 0.6, 0.8]; }],
    ['Returned', 1, '60%', (el) => {
      el.addEventListener('lr-snap-change', () => el.snapTo(1), { once: true });
      el.snapTo(2);
    }],
  ];
  for (const [name, index, size, change] of cases) {
    const el = await fixture<LyraSheet>(html`<lr-sheet open label="Sheet" .detents=${[0.3, 0.6, 0.9]}
      .strings=${{ sheetSnapped: `${name} size {size}` }}>Body</lr-sheet>`);
    await el.updateComplete;
    el.addEventListener('lr-snap-change', () => change(el), { once: true });
    const handle = el.shadowRoot!.querySelector('[part="handle"]')!;
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.activeDetent, name).to.equal(index);
    expect(handle.getAttribute('aria-valuetext'), name).to.equal(size);
    const heard = (): string[] => sinkTexts('polite').filter((text) => text.includes(`${name} size`));
    await waitUntil(() => heard().length > 0);
    await nextFrame();
    await nextFrame();
    expect(heard(), name).to.deep.equal([`${name} size ${size}`]);
    el.remove();
  }
});
