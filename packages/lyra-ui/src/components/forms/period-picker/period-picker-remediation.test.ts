import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { __setAnchoredOverlayRuntimeLoaderForTesting } from '../../../internal/anchored-overlay-runtime.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-period-picker.js';
import type { LyraPeriodPicker } from './period-picker.class.js';

const part = (el: LyraPeriodPicker, name: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
const mount = (): Promise<LyraPeriodPicker> =>
  fixture<LyraPeriodPicker>(html`<lr-period-picker value="month:2026-11" today="2026-12-01" locale="en-GB"></lr-period-picker>`);
async function openPopup(el: LyraPeriodPicker): Promise<HTMLElement> {
  part(el, 'trigger').click();
  await el.updateComplete;
  await waitUntil(() => {
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]');
    return popup !== null && getComputedStyle(popup).visibility === 'visible';
  }, 'the dialog was never placed');
  return part(el, 'popup');
}

describe('<lr-period-picker> dialog placement and paint', () => {
  it('closes the dialog when its placement fails instead of leaving it open and concealed', async () => {
    __setAnchoredOverlayRuntimeLoaderForTesting(async () => {
      throw new Error('Positioning runtime unavailable');
    });
    try {
      const el = await mount();
      part(el, 'trigger').click();
      await el.updateComplete;
      await waitUntil(
        () => part(el, 'trigger').getAttribute('aria-expanded') === 'false',
        'a failed placement closes the dialog',
      );
      await el.updateComplete;
      expect([
        part(el, 'trigger').getAttribute('aria-expanded'),
        el.shadowRoot!.querySelectorAll('[part~="popup"]').length,
      ]).to.deep.equal(['false', 0]);
    } finally {
      __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
    }
  });

  it('keeps the open dialog free of a transform, so nested fixed surfaces escape it', async () => {
    const el = await mount();
    const popup = await openPopup(el);
    expect(getComputedStyle(popup).transform).to.equal('none');
  });

  it('paints pressed granularities with Highlight under forced colors across hover and active', async () => {
    let active = false;
    try {
      await setForcedColors('active');
      active = matchMedia('(forced-colors: active)').matches;
    } catch {
      active = false;
    }
    try {
      if (!active) return;
      const wrapper = await fixture<HTMLDivElement>(html`<div>
        <span id="Highlight" style="forced-color-adjust: none; background-color: Highlight; color: HighlightText"></span>
        <lr-period-picker value="month:2026-11" today="2026-12-01" locale="en-GB" style="--lr-transition-interactive: none"></lr-period-picker>
      </div>`);
      const el = wrapper.querySelector<LyraPeriodPicker>('lr-period-picker')!;
      await openPopup(el);
      const probe = getComputedStyle(wrapper.querySelector('#Highlight')!);
      const pressed = part(el, 'granularity-pressed');
      expect(getComputedStyle(pressed).backgroundColor).to.equal(probe.backgroundColor);
      expect(getComputedStyle(pressed).color).to.equal(probe.color);
      await resetMouse();
      await hoverUntilMatched(pressed, 'pressed granularity never matched hover');
      await settlePointer();
      expect(getComputedStyle(pressed).backgroundColor).to.equal(probe.backgroundColor);
      await sendMouse({ type: 'down' });
      await settlePointer();
      expect(getComputedStyle(pressed).backgroundColor).to.equal(probe.backgroundColor);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('closes the open dialog and rebinds step announcements on cross-document adoption', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    await new Promise<void>((resolve) => {
      if (iframe.contentDocument?.readyState === 'complete') resolve();
      else iframe.addEventListener('load', () => resolve(), { once: true });
    });
    const el = await mount();
    await openPopup(el);
    expect(el.matches(':state(open)')).to.equal(true);
    el.setAttribute('open', '');
    const targetDoc = iframe.contentDocument!;
    try {
      targetDoc.body.append(targetDoc.adoptNode(el));
      await el.updateComplete;
      expect(el.matches(':state(open)')).to.equal(false);
      expect(el.hasAttribute('open')).to.equal(false);
      expect(el.shadowRoot!.querySelectorAll('[part~="popup"]').length).to.equal(0);
      expect(el.step(1)).to.equal(true);
      await waitUntil(
        () => Boolean(targetDoc.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.textContent?.trim()),
        'step announcement never reached the adopted document sink',
      );
    } finally {
      el.remove();
      iframe.remove();
    }
  });

  it('honors --lr-period-picker-trigger-inline-size and wraps unbroken labels with overflow-wrap: anywhere', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div style="inline-size: 360px">
      <lr-period-picker value="month:2026-11" today="2026-12-01" locale="en-GB"></lr-period-picker>
      <lr-period-picker
        without-steps
        value="month:2026-11"
        today="2026-12-01"
        locale="en-GB"
        style="display: block; inline-size: 100%; --lr-period-picker-trigger-inline-size: 100%"
      ></lr-period-picker>
      <lr-period-picker
        value="month:2026-11"
        today="2026-12-01"
        locale="en-GB"
        style="display: block; inline-size: 100%; --lr-period-picker-trigger-inline-size: 100%"
      ></lr-period-picker>
      <lr-period-picker
        without-steps
        value="month:2026-11"
        today="2026-12-01"
        locale="en-GB"
        style="display: block; inline-size: 140px; --lr-period-picker-trigger-inline-size: 100%; --lr-period-picker-label-white-space: normal"
      ></lr-period-picker>
    </div>`);
    const [defEl, fullNoSteps, fullWithSteps, wrappedEl] = Array.from(
      wrap.querySelectorAll<LyraPeriodPicker>('lr-period-picker'),
    );
    wrappedEl!.formatLabel = () => 'SupercalifragilisticexpialidociousReportingWindow';
    await Promise.all([
      defEl!.updateComplete,
      fullNoSteps!.updateComplete,
      fullWithSteps!.updateComplete,
      wrappedEl!.updateComplete,
    ]);

    // Unset regression: trigger does not stretch to full container width.
    expect(part(defEl!, 'trigger').getBoundingClientRect().width).to.be.lessThan(300);

    // Full-width trigger without steps fills the host width.
    expect(Math.round(part(fullNoSteps!, 'trigger').getBoundingClientRect().width)).to.equal(360);

    // Full-width trigger with steps fills remaining row width cleanly without overflowing the host.
    const withStepsRect = fullWithSteps!.getBoundingClientRect();
    const withStepsTrigger = part(fullWithSteps!, 'trigger').getBoundingClientRect();
    expect(withStepsTrigger.width).to.be.greaterThan(250);
    expect(fullWithSteps!.scrollWidth).to.be.at.most(Math.ceil(withStepsRect.width) + 1);

    // Wrapped [part='label'] uses overflow-wrap: anywhere so unbroken strings wrap inside narrow triggers.
    const wrappedLabel = part(wrappedEl!, 'label');
    expect(getComputedStyle(wrappedLabel).overflowWrap).to.equal('anywhere');
    expect(wrappedEl!.scrollWidth).to.be.at.most(141);
  });
});
