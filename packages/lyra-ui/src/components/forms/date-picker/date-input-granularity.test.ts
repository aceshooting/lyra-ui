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

  it('rebases dirty week ranges across first-day changes and resets to the authored date', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-date-input name="span" mode="range"
      granularity="week" date-format="DD/MM/YYYY" value="2026-03-04" first-day-of-week="mon" required></lr-date-input></form>`);
    const host = form.querySelector<LyraDateInput>('lr-date-input')!;
    host.value = '2026-03-18';
    await host.updateComplete;
    expect(host.value).to.equal('2026-03-16');
    expect(new FormData(form).get('span')).to.equal('');

    host.firstDayOfWeek = 'thu';
    await host.updateComplete;
    expect(host.value).to.equal('2026-03-19');
    expect(host.validity.valueMissing).to.equal(true);

    host.input!.value = '03/04/2026 – 25/03/2026';
    host.input!.dispatchEvent(new Event('change'));
    await host.updateComplete;
    expect(new FormData(form).get('span')).to.equal('2026-03-19/2026-04-08');
    expect(host.valueAsRange.from?.getDate()).to.equal(19);

    host.firstDayOfWeek = 'mon';
    await host.updateComplete;
    expect(host.value).to.equal('2026-03-16/2026-04-05');
    expect(new FormData(form).get('span')).to.equal(host.value);
    form.reset();
    expect(host.value).to.equal('2026-03-02');
    expect(new FormData(form).get('span')).to.equal('');
  });

  const WEEK_STARTS: readonly [string, string, Partial<LyraDateInput>[]][] = [
    ['firstDayOfWeek', '2026-01-04/2026-01-10', [{ firstDayOfWeek: 'sun' }]],
    ['locale', '2026-01-04/2026-01-10', [{ locale: 'en-US' }]],
    ['firstDayOfWeek twice', '2026-01-04/2026-01-10', [{ firstDayOfWeek: 'thu' }, { firstDayOfWeek: 'sun' }]],
    ['firstDayOfWeek and back', '2026-01-05/2026-01-11', [{ firstDayOfWeek: 'thu' }, { firstDayOfWeek: 'mon' }]],
    ['a value and then firstDayOfWeek twice', '2026-01-11/2026-01-17', [{ value: '2026-01-14' }, { firstDayOfWeek: 'thu' }, { firstDayOfWeek: 'sun' }]],
  ];
  for (const [label, week, writes] of WEEK_STARTS) {
    for (const mode of ['single', 'range'] as const) {
      it(`submits the week that ${label} gives in the same task, in ${mode} mode`, async () => {
        const form = await fixture<HTMLFormElement>(html`<form><lr-date-input name="span" mode=${mode} granularity="week"
          locale="en-GB" min="2026-01-05"></lr-date-input></form>`);
        const host = form.querySelector<LyraDateInput>('lr-date-input')!;
        host.value = '2026-01-05/2026-01-11';
        await host.updateComplete;
        let submits = 0;
        form.addEventListener('submit', (event) => { event.preventDefault(); submits += 1; });
        for (const write of writes) Object.assign(host, write);
        const read = (): unknown[] => [host.value, new FormData(form).get('span'), form.matches(':valid')];
        const early = read();
        form.requestSubmit();
        expect(submits).to.equal(early[2] ? 1 : 0);
        await host.updateComplete;
        expect(early).to.deep.equal(read());
        expect(host.value).to.equal(mode === 'range' && 'value' in writes[0]! ? week.slice(0, 10) : week);
      });
    }
  }

  it('expands one typed date to a single week and round-trips its displayed range', async () => {
    const host = await fixture<LyraDateInput>(html`<lr-date-input granularity="week" date-format="DD/MM/YYYY"
      first-day-of-week="mon"></lr-date-input>`);
    const input = host.input!;
    input.value = '01/01/2026';
    input.dispatchEvent(new Event('change'));
    await host.updateComplete;
    expect(host.value).to.equal('2025-12-29/2026-01-04');
    expect(input.value).to.equal('29/12/2025 – 04/01/2026');

    input.dispatchEvent(new Event('change'));
    expect(host.validity.valid).to.equal(true);
    input.value = '29/12/2025 – 35/01/2026';
    input.dispatchEvent(new Event('change'));
    expect(host.validity.badInput).to.equal(true);
    expect(host.value).to.equal('2025-12-29/2026-01-04');
    expect(input.value).to.equal('29/12/2025 – 04/01/2026');
  });

  it('validates a month by its available days inside the bounds and restores coarse values silently', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-date-input name="span" granularity="month"
      min="2026-03-16" max="2026-03-18" value="2026-03-23"
      disabled-days-of-week="mon tue wed"></lr-date-input></form>`);
    const host = form.querySelector<LyraDateInput>('lr-date-input')!;
    expect(host.value).to.equal('2026-03');
    expect(host.validity.customError).to.equal(true);
    expect(host.validity.rangeUnderflow).to.equal(false);
    expect(host.validity.rangeOverflow).to.equal(false);
    host.disabledDaysOfWeek = 'mon tue';
    await host.updateComplete;
    expect(host.validity.valid).to.equal(true);
    expect(new FormData(form).get('span')).to.equal('2026-03');

    host.value = '2026-04-04';
    expect(host.value).to.equal('2026-04');
    expect(host.validity.rangeOverflow).to.equal(true);
    host.value = '2026-02-01';
    expect(host.validity.rangeUnderflow).to.equal(true);
    form.reset();
    expect(host.value).to.equal('2026-03');
    expect(host.validity.valid).to.equal(true);
  });

});
