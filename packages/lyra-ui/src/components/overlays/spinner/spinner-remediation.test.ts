import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-spinner.js';
import type { LyraSpinner } from '../../lr-spinner.js';

const part = (el: LyraSpinner, name: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
const roleName = (el: LyraSpinner): string | null => part(el, 'base').getAttribute('aria-label');

it('hides the label wrapper for every placement other than "after"', async () => {
  for (const placement of ['', 'before']) {
    const el = await fixture<LyraSpinner>(html`<lr-spinner label-placement=${placement}>Loading data</lr-spinner>`);
    expect(part(el, 'label').hidden, `label-placement="${placement}"`).to.equal(true);
    expect(roleName(el)).to.equal('Loading…');
  }
});

it('falls back to the localized name when the accessible label is unset with undefined', async () => {
  const el = await fixture<LyraSpinner>(html`<lr-spinner aria-label="Saving"></lr-spinner>`);
  el.accessibleLabel = undefined as unknown as null;
  await el.updateComplete;
  expect(roleName(el)).to.equal('Loading…');
});

it('names a spinner switched to "after" exactly as one mounted with it', async () => {
  const mounted = await fixture<LyraSpinner>(html`
    <lr-spinner label-placement="after" style="visibility: hidden">Loading files</lr-spinner>
  `);
  await mounted.updateComplete;
  const toggled = await fixture<LyraSpinner>(html`
    <lr-spinner style="visibility: hidden">Loading files</lr-spinner>
  `);
  toggled.labelPlacement = 'after';
  await toggled.updateComplete;
  await waitUntil(() => roleName(toggled) === roleName(mounted), 'the post-render sample settles the name');
});

it('observes slotted label text only while it can name the spinner', async () => {
  const original = MutationObserver.prototype.observe;
  let labelObservations = 0;
  MutationObserver.prototype.observe = function observe(this: MutationObserver, target: Node, options?: MutationObserverInit) {
    if ((target as Element).localName === 'lr-spinner' && options?.characterData) labelObservations += 1;
    original.call(this, target, options);
  };
  let el!: LyraSpinner;
  try {
    el = await fixture<LyraSpinner>(html`<lr-spinner label-placement="after" aria-label="Busy">Loading files</lr-spinner>`);
    expect(labelObservations, 'an explicit name leaves the slotted text unobserved').to.equal(0);
  } finally {
    MutationObserver.prototype.observe = original;
  }
  el.textContent = 'Loading reports';
  el.removeAttribute('aria-label');
  await waitUntil(() => roleName(el) === 'Loading reports');
  el.textContent = 'Loading invoices';
  await waitUntil(() => roleName(el) === 'Loading invoices');
});

it('keeps the indicator circular beside a long label in a narrow container', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="inline-size: 6rem">
      <lr-spinner label-placement="after">Loading an extremely long localized description of the work</lr-spinner>
    </div>
  `);
  const indicator = part(wrapper.querySelector('lr-spinner')!, 'spinner-indicator').getBoundingClientRect();
  expect(indicator.width).to.be.closeTo(indicator.height, 0.5);
});

it('separates the moving segment from the track under forced colors', async () => {
  const el = await fixture<LyraSpinner>(html`<lr-spinner></lr-spinner>`);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const indicator = getComputedStyle(part(el, 'spinner-indicator'));
    if (CSS.supports('forced-color-adjust', 'none')) expect(indicator.forcedColorAdjust).to.equal('none');
    expect(indicator.borderTopColor).not.to.equal(indicator.borderRightColor);
  } finally {
    await setForcedColors('none');
  }
});
