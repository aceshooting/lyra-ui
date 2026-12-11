import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-date-input.js';
import '../../lr-time-input.js';
import type { LyraDateInput } from '../../lr-date-input.js';
import type { LyraTimeInput } from '../../lr-time-input.js';

describe('submitting a date range and an overnight time', () => {
  it('blocks malformed ranges and out-of-hours times, then submits corrected values', async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <lr-date-input name="dates" label="Booking dates" mode="range" required
        date-format="DD/MM/YYYY"></lr-date-input>
      <lr-time-input name="arrival" label="Arrival" required hour-format="24"
        min="22:00" max="05:00" value="12:00" step="1800"></lr-time-input>
      <button type="submit">Book</button>
    </form>`);
    const dates = form.querySelector<LyraDateInput>('lr-date-input')!;
    const arrival = form.querySelector<LyraTimeInput>('lr-time-input')!;
    const submit = form.querySelector('button')!;
    const bookings: FormData[] = [];
    form.addEventListener('submit', event => {
      event.preventDefault();
      bookings.push(new FormData(form));
    });
    const input = dates.input!;
    await focusByKeyboard(input);
    await sendKeys({ type: '01/05/2026 - 02/05/2026 - 03/05/2026' });
    await sendKeys({ press: 'Tab' });
    await dates.updateComplete;
    form.requestSubmit(submit);
    expect(dates.validity.badInput).to.equal(true);
    expect(bookings.length).to.equal(0);

    await focusByKeyboard(input);
    input.select();
    await sendKeys({ type: '03/05/2026 - 01/05/2026' });
    await sendKeys({ press: 'Tab' });
    await dates.updateComplete;
    expect(dates.validity.valid).to.equal(true);
    expect(arrival.validity.rangeUnderflow).to.equal(true);
    form.requestSubmit(submit);
    expect(bookings.length).to.equal(0);

    await arrival.show();
    const hour = arrival.shadowRoot!.querySelector<HTMLButtonElement>('[data-column="hour"][data-value="0"]')!;
    await focusByKeyboard(hour);
    await sendKeys({ press: 'Enter' });
    await arrival.updateComplete;
    expect(arrival.value).to.equal('00:00');
    await arrival.hide();
    form.requestSubmit(submit);
    expect(bookings.length).to.equal(1);
    expect(bookings[0]!.get('dates')).to.equal('2026-05-01/2026-05-03');
    expect(bookings[0]!.get('arrival')).to.equal('00:00');
  });
});
