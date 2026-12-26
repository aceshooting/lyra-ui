import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { roundedCenterOf } from '../../../../test/geometry.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import type { LyraElementPicker } from './element-picker.class.js';
import '../../lr-element-picker.js';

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

describe('<lr-element-picker> reduced motion and narrow allocation qualification', () => {
  afterEach(async () => {
    await resetMouse();
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('transitions the highlight outline by default and disables transitions under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const wrap = await fixture<HTMLElement>(html`
      <div style="padding: 16px">
        <button id="target" type="button" style="display: block; inline-size: 140px; block-size: 32px">Inspect me</button>
        <lr-element-picker active></lr-element-picker>
      </div>
    `);
    const target = wrap.querySelector<HTMLButtonElement>('#target')!;
    const picker = wrap.querySelector<LyraElementPicker>('lr-element-picker')!;
    await picker.updateComplete;

    const [x, y] = roundedCenterOf(target);
    await sendMouse({ type: 'move', position: [x, y] });
    await settlePointer();
    await waitUntil(() => picker.shadowRoot!.querySelector('[part="outline"]') !== null, 'outline rendered');

    const outline = picker.shadowRoot!.querySelector<HTMLElement>('[part="outline"]')!;
    expect(maxTransitionSeconds(outline)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(outline)).to.equal(0);

    picker.active = false;
    await picker.updateComplete;
  });

  it('keeps highlighted outline and tooltip bounded within a 320px narrow layout', async () => {
    const wrap = await fixture<HTMLElement>(html`
      <div style="inline-size: 320px">
        <button id="narrow-target" type="button" style="display: block; inline-size: 100%; block-size: 32px">
          Very long target label for narrow allocation verification
        </button>
        <lr-element-picker active></lr-element-picker>
      </div>
    `);
    const target = wrap.querySelector<HTMLButtonElement>('#narrow-target')!;
    const picker = wrap.querySelector<LyraElementPicker>('lr-element-picker')!;
    await picker.updateComplete;

    const [x, y] = roundedCenterOf(target);
    await sendMouse({ type: 'move', position: [x, y] });
    await settlePointer();
    await waitUntil(() => picker.shadowRoot!.querySelector('[part="outline"]') !== null, 'narrow outline rendered');

    const outline = picker.shadowRoot!.querySelector<HTMLElement>('[part="outline"]')!;
    const tooltip = picker.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
    expect(outline.getBoundingClientRect().width).to.be.at.most(320 + 2);
    expect(tooltip.getBoundingClientRect().right).to.be.at.most(window.innerWidth + 1);

    picker.active = false;
    await picker.updateComplete;
  });
});
