import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-period-picker.js';
import type { LyraPeriodPicker } from './period-picker.class.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { oncePerPage } from '../../../../test/once-per-page.js';

// Its own file: lr-date-picker and lr-known-date register once per page, and must start undefined here.
describe('lr-period-picker deferred popup reveal', () => {
  it('waits to reveal the popup until lr-date-picker and lr-known-date are defined, and handles cancel', async function () {
    oncePerPage(this);
    let releaseDatePicker!: () => void;
    let releaseKnownDate!: () => void;
    let datePickerRequests = 0;
    let knownDateRequests = 0;
    const heldDatePicker = new Promise<void>((resolve) => { releaseDatePicker = resolve; });
    const heldKnownDate = new Promise<void>((resolve) => { releaseKnownDate = resolve; });
    defineLazyChildren('period-picker', {
      'date-picker': () => {
        datePickerRequests += 1;
        return heldDatePicker.then(() => import('../../lr-date-picker.js'));
      },
      'known-date': () => {
        knownDateRequests += 1;
        return heldKnownDate.then(() => import('../../lr-known-date.js'));
      },
    });
    expect(customElements.get('lr-date-picker') === undefined, 'lr-date-picker starts undefined').to.equal(true);
    expect(customElements.get('lr-known-date') === undefined, 'lr-known-date starts undefined').to.equal(true);

    const el = await fixture<LyraPeriodPicker>(
      html`<lr-period-picker value="month:2026-03" today="2026-03-15"></lr-period-picker>`,
    );
    const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
    const popup = (): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]');

    // Opening in month mode waits for lr-date-picker before mounting the popup.
    trigger.click();
    await waitUntil(() => datePickerRequests === 1, 'date-picker import requested');
    // wait-reason: confirm the popup does not render with an undefined calendar on a later frame.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(popup() === null, 'popup is not revealed while lr-date-picker is pending').to.equal(true);
    expect(trigger.getAttribute('aria-expanded')).to.equal('false');

    // Second click cancels the pending open; disconnect also cancels cleanly.
    trigger.click();
    const parent = el.parentElement!;
    trigger.click();
    el.remove();
    parent.append(el);
    await el.updateComplete;
    expect(popup() === null, 'disconnect cancelled pending open').to.equal(true);
    trigger.click();
    releaseDatePicker();
    await waitUntil(() => popup() !== null, 'popup opens once lr-date-picker resolves');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-date-picker')?.matches(':defined'), 'lr-date-picker is defined when popup reveals').to.equal(true);

    // Switching to Custom waits for lr-known-date before mounting the endpoints panel.
    const customBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-granularity="custom"]')!;
    customBtn.click();
    await waitUntil(() => knownDateRequests === 1, 'known-date import requested');
    // wait-reason: confirm the custom endpoints do not mount undefined while lr-known-date loads.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(el.shadowRoot!.querySelector('lr-known-date:not(:defined)') === null, 'no undefined lr-known-date in open popup').to.equal(true);

    releaseKnownDate();
    await waitUntil(() => el.shadowRoot!.querySelectorAll('lr-known-date:defined').length === 2, 'both custom endpoints defined');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-known-date:not(:defined)').length).to.equal(0);
  });
});
