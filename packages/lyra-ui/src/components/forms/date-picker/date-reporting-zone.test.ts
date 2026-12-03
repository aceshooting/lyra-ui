import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-date-input.js';
import '../../lr-date-picker.js';
import '../../lr-period-picker.js';
import { instantToZonedDate, zonedDateToInstant } from '../../../time-zones.js';

it('finds reporting-day boundaries across a skipped midnight, a repeated hour and a skipped date', () => {
  expect(zonedDateToInstant('2018-11-04', 'America/Sao_Paulo')?.toISOString()).to.equal('2018-11-04T03:00:00.000Z');
  expect(zonedDateToInstant('2024-11-03', 'America/New_York', 'end')?.toISOString()).to.equal('2024-11-04T04:59:59.999Z');
  expect(zonedDateToInstant('2011-12-30', 'Pacific/Apia')).to.equal(null);
  expect(zonedDateToInstant('2011-12-29', 'Pacific/Apia', 'end')?.toISOString()).to.equal('2011-12-30T09:59:59.999Z');
  expect(instantToZonedDate(new Date('2024-03-10T02:00:00Z'), 'America/New_York')).to.equal('2024-03-09');
  expect(zonedDateToInstant('0001-01-01', 'UTC')?.getUTCFullYear()).to.equal(1);
  expect(zonedDateToInstant('2024-03-10', 'Unknown/Zone')).to.equal(null);
});

it('projects date input, inline calendar and period bounds onto the same reporting days', async () => {
  const host = await fixture<HTMLDivElement>(html`<div>
    <lr-date-input mode="range" time-zone="America/New_York"></lr-date-input>
    <lr-date-picker mode="range" time-zone="America/New_York"></lr-date-picker>
    <lr-period-picker time-zone="America/New_York"></lr-period-picker>
  </div>`);
  const period = host.querySelector('lr-period-picker')!;
  for (const control of [host.querySelector('lr-date-input')!, host.querySelector('lr-date-picker')!, period]) {
    control.valueAsRange = { from: new Date('2024-03-11T03:59:00Z'), to: new Date('2024-03-10T05:30:00Z') };
    expect(control.value).to.equal((control === period ? 'custom:' : '') + '2024-03-10/2024-03-10');
    expect(control.valueAsRange.from?.toISOString()).to.equal('2024-03-10T05:00:00.000Z');
    expect(control.valueAsRange.to?.toISOString()).to.equal('2024-03-11T03:59:59.999Z');
  }
  period.valueAsDate = new Date('2024-03-10T02:00:00Z');
  expect(period.value).to.equal('day:2024-03-09');
  const input = host.querySelector('lr-date-input')!;
  input.mode = 'single';
  input.valueAsDate = new Date('2024-03-10T02:00:00Z');
  expect(input.value).to.equal('2024-03-09');
  expect(input.valueAsUTCDate?.toISOString()).to.equal('2024-03-09T00:00:00.000Z');
});

it('projects single date and coarse period selections to the start of their named-zone interval', async () => {
  const host = await fixture<HTMLDivElement>(html`<div>
    <lr-date-input time-zone="America/New_York"></lr-date-input>
    <lr-date-picker time-zone="America/New_York"></lr-date-picker>
  </div>`);
  for (const control of [host.querySelector('lr-date-input')!, host.querySelector('lr-date-picker')!]) {
    const instant = new Date('2024-04-01T02:00:00Z');
    for (const [granularity, iso] of [
      ['day', '2024-03-31T04:00:00.000Z'],
      ['month', '2024-03-01T05:00:00.000Z'],
      ['year', '2024-01-01T05:00:00.000Z'],
    ] as const) {
      control.granularity = granularity;
      control.valueAsDate = instant;
      await control.updateComplete;
      expect(control.valueAsDate?.toISOString()).to.equal(iso);
      expect(control.valueAsRange).to.deep.equal({ from: null, to: null });
    }
    control.granularity = 'day';
    control.mode = 'range';
    control.value = '2024-03-10/2024-03-11';
    expect(control.valueAsDate).to.equal(null);
    control.mode = 'single';
    control.valueAsDate = null;
    expect(control.value).to.equal('');
    expect(control.valueAsDate).to.equal(null);
  }
});

it('exposes null, open and closed reporting bounds and derives the current reporting day', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><lr-period-picker time-zone="Pacific/Kiritimati"></lr-period-picker></div>`);
  const picker = wrapper.querySelector('lr-period-picker')!;
  expect(picker.valueAsDate).to.equal(null);
  expect(picker.valueAsRange).to.deep.equal({ from: null, to: null });
  picker.valueAsRange = { from: new Date('2024-02-29T11:00:00Z'), to: null };
  expect(picker.value).to.equal('day:2024-03-01');
  expect(picker.valueAsDate?.toISOString()).to.equal('2024-02-29T10:00:00.000Z');
  expect(picker.valueAsRange.to?.toISOString()).to.equal('2024-03-01T09:59:59.999Z');
  picker.valueAsDate = null;
  expect(picker.value).to.equal('');
  picker.valueAsRange = { from: null, to: null };
  expect(picker.valueAsRange.from).to.equal(null);
  picker.value = 'custom:2000-01-01/9999-12-31';
  picker.toDate = true;
  const before = instantToZonedDate(new Date(), picker.timeZone);
  const end = picker.period?.end;
  const after = instantToZonedDate(new Date(), picker.timeZone);
  expect([before, after]).to.include(end);
});

it('retains the browser-local date contract when no reporting zone is set', async () => {
  const host = await fixture<HTMLDivElement>(html`<div><lr-date-input></lr-date-input><lr-date-picker></lr-date-picker></div>`);
  for (const control of [host.querySelector('lr-date-input')!, host.querySelector('lr-date-picker')!]) {
    control.valueAsDate = new Date(2025, 0, 2, 19, 30);
    expect(control.value).to.equal('2025-01-02');
    expect(control.valueAsDate?.getTime()).to.equal(new Date(2025, 0, 2).getTime());
  }
});

it('falls back to the local reporting day when the to-date zone is unavailable', async () => {
  const host = await fixture<HTMLDivElement>(html`<div><lr-period-picker to-date time-zone="Unknown/Zone"
    value="custom:2000-01-01/9999-12-31"></lr-period-picker></div>`);
  const picker = host.querySelector('lr-period-picker')!;
  const localDay = () => {
    const now = new Date();
    return [String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  };
  const before = localDay();
  const end = picker.period?.end;
  expect([before, localDay()]).to.include(end);
});

it('restores a skipped civil date, reinterprets it on zone changes and resets to the authored date', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-date-input name="day" value="2011-12-29"
    time-zone="Pacific/Apia"></lr-date-input></form>`);
  const control = form.querySelector('lr-date-input')!;
  const commits: string[] = [];
  control.addEventListener('lr-change', () => commits.push(control.value));
  control.formStateRestoreCallback('2011-12-30', 'restore');
  await control.updateComplete;
  expect(new FormData(form).get('day')).to.equal('2011-12-30');
  expect(control.valueAsDate).to.equal(null);
  control.timeZone = 'Pacific/Honolulu';
  await control.updateComplete;
  expect(control.valueAsDate?.toISOString()).to.equal('2011-12-30T10:00:00.000Z');
  form.reset();
  await control.updateComplete;
  expect(new FormData(form).get('day')).to.equal('2011-12-29');
  expect(control.valueAsDate?.toISOString()).to.equal('2011-12-29T10:00:00.000Z');
  expect(commits).to.deep.equal([]);
});

it('revalidates a restored month when its only available day changes', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><lr-date-input granularity="month" today="2024-02-29"
    disable-past disable-future min="2024-02-01" max="2024-03-01"></lr-date-input></div>`);
  const control = wrapper.querySelector('lr-date-input')!;
  control.formStateRestoreCallback('2024-02', 'autocomplete');
  await control.updateComplete;
  expect(control.validity.valid).to.equal(true);
  control.disabledDates = ['2024-02-29'];
  await control.updateComplete;
  expect(control.validity.valid).to.equal(false);
  control.disablePast = false;
  await control.updateComplete;
  expect(control.validity.valid).to.equal(true);
  control.min = '2024-03-01';
  await control.updateComplete;
  expect(control.validity.rangeUnderflow).to.equal(true);
  control.min = '';
  control.max = '2024-01-31';
  await control.updateComplete;
  expect(control.validity.rangeOverflow).to.equal(true);
  expect(control.value).to.equal('2024-02');
});

it('rejects unusable instants and zoned rollovers outside four-digit calendar years', () => {
  expect(instantToZonedDate(new Date(NaN), 'UTC')).to.equal(null);
  expect(instantToZonedDate(new Date(0), '')).to.equal(null);
  expect(instantToZonedDate(new Date(0), 'Unknown/Zone')).to.equal(null);
  expect(instantToZonedDate(new Date('9999-12-31T23:59:59Z'), 'Pacific/Kiritimati')).to.equal(null);
  expect(zonedDateToInstant('2023-02-29', 'UTC')).to.equal(null);
  expect(zonedDateToInstant('2024-02-29', '')).to.equal(null);
  expect(zonedDateToInstant('2011-12-30', 'Pacific/Apia', 'end')).to.equal(null);
});
