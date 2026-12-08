import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { __setAnchoredOverlayRuntimeLoaderForTesting } from '../../../internal/anchored-overlay-runtime.js';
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
});
