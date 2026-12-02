import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../../translations/ar.js';
import '../../lr-date-input.js';
import type { LyraDateInput } from './date-input.class.js';
import type { LyraDatePicker } from './date-picker.class.js';

describe('lr-date-input selection granularity', () => {
  it('retains the single day default', async () => {
    const input = await fixture<LyraDateInput>(html`<lr-date-input value="2026-03-14"></lr-date-input>`);
    expect(input.granularity).to.equal('day');
    expect(input.value).to.equal('2026-03-14');
    expect(input.valueAsDate!.getDate()).to.equal(14);
  });

  it('accepts a month regardless of attribute order and validates available days within it', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-date-input name="period" value="2026-03"
      granularity="month" mode="range" min="2026-03-14"></lr-date-input></form>`);
    const host = form.querySelector<LyraDateInput>('lr-date-input')!;
    expect(host.input!.value).to.equal('2026-03');
    expect(host.validity.valid).to.equal(true);
    host.input!.value = '2026-02';
    host.input!.dispatchEvent(new Event('change'));
    expect(new FormData(form).get('period')).to.equal('2026-02');
    expect(host.validity.rangeUnderflow).to.equal(true);
    form.reset();
    expect(host.value).to.equal('2026-03');
    host.open = true;
    await host.updateComplete;
    const picker = host.shadowRoot!.querySelector<LyraDatePicker>('[part="date-picker"]')!;
    expect(picker.granularity).to.equal('month');
    const april = picker.shadowRoot!.querySelector<HTMLButtonElement>('[data-view-start="2026-04-01"]')!;
    picker.addEventListener('lr-change-request', (event) => event.preventDefault(), { once: true });
    april.click();
    expect(host.value).to.equal('2026-03');
    april.click();
    expect(new FormData(form).get('period')).to.equal('2026-04');
  });

  it('commits localized year digits and expands a single date to its configured week', async () => {
    const host = await fixture<LyraDateInput>(html`<lr-date-input locale="ar-EG" granularity="year"></lr-date-input>`);
    host.input!.value = '٢٠٢٧';
    host.input!.dispatchEvent(new Event('change'));
    expect(host.value).to.equal('2027');
    await host.updateComplete;
    expect(host.input!.value).to.equal('٢٠٢٧');
    expect(host.input!.placeholder).to.equal('YYYY');
    host.granularity = 'week';
    host.firstDayOfWeek = 'mon';
    host.valueAsDate = new Date(2026, 2, 1);
    expect(host.value).to.equal('2026-02-23/2026-03-01');
    expect(host.valueAsDate!.getDate()).to.equal(23);
    expect(host.validity.valid).to.equal(true);
  });
  it('submits the selected week span and leaves a pending range incomplete', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-date-input name="span" mode="range"
      granularity="week" value="2026-03-04" first-day-of-week="mon" required></lr-date-input></form>`);
    const host = form.querySelector<LyraDateInput>('lr-date-input')!;
    expect(host.value).to.equal('2026-03-02');
    expect(new FormData(form).get('span')).to.equal('');
    expect(host.validity.valueMissing).to.equal(true);
    host.input!.value = '2026-03-04/2026-03-13';
    host.input!.dispatchEvent(new Event('change'));
    expect(new FormData(form).get('span')).to.equal('2026-03-02/2026-03-15');
    expect(host.valueAsRange.to!.getDate()).to.equal(15);
    expect(host.validity.valid).to.equal(true);
  });

  it('updates the displayed and submitted week when inherited language changes its first weekday', async () => {
    const form = await fixture<HTMLFormElement>(html`<form lang="en-US"><lr-date-input name="span"
      granularity="week" value="2026-03-04"></lr-date-input></form>`);
    const host = form.querySelector<LyraDateInput>('lr-date-input')!;
    host.open = true;
    await host.updateComplete;
    const picker = host.shadowRoot!.querySelector<LyraDatePicker>('[part="date-picker"]')!;
    await picker.updateComplete;
    const firstWeekday = () => picker.shadowRoot!.querySelector('[part="weekday"]')!.textContent!.trim();
    expect(firstWeekday()).to.equal('Sun');
    expect(new FormData(form).get('span')).to.equal('2026-03-01/2026-03-07');

    form.lang = 'en-GB';
    await waitUntil(() => firstWeekday() === 'Mon');

    expect(host.value).to.equal('2026-03-02/2026-03-08');
    expect(new FormData(form).get('span')).to.equal(host.value);
    expect(picker.value).to.equal(host.value);
  });

});
