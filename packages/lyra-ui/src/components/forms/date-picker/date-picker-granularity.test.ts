import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-date-picker.js';
import type { LyraDatePicker } from '../../lr-date-picker.js';

const root = (el: LyraDatePicker): ShadowRoot => el.shadowRoot!;
const day = (el: LyraDatePicker, iso: string): HTMLButtonElement =>
  root(el).querySelector<HTMLButtonElement>(`[part~="day"][data-date="${iso}"]`)!;
const item = (el: LyraDatePicker, iso: string): HTMLButtonElement =>
  root(el).querySelector<HTMLButtonElement>(`[part~="view-item"][data-view-start="${iso}"]`)!;
const partsOf = (element: Element): string[] => (element.getAttribute('part') ?? '').split(' ');
const datesWithPart = (el: LyraDatePicker, part: string): string[] =>
  Array.from(root(el).querySelectorAll(`[part~="day"][part~="${part}"]`), (cell) => cell.getAttribute('data-date')!);
const selectedDates = (el: LyraDatePicker): string[] =>
  Array.from(root(el).querySelectorAll('[part~="day"][aria-selected="true"]'), (cell) => cell.getAttribute('data-date')!);
const focusedViewStart = (el: LyraDatePicker): string | null =>
  root(el).activeElement?.getAttribute('data-view-start') ?? null;

function recordEvents(el: LyraDatePicker, veto = false): string[] {
  const log: string[] = [];
  el.addEventListener('lr-change-request', (event) => {
    log.push(`request:${event.detail.value}:${event.detail.previousValue}:${String(event.cancelable)}`);
    if (veto) event.preventDefault();
  });
  for (const name of ['input', 'lr-input', 'change', 'lr-change', 'lr-view-change'] as const)
    el.addEventListener(name, () => log.push(name));
  return log;
}

describe('lr-date-picker granularity', () => {
  it('leaves an unset granularity on day selection, and normalizes unknown values to day', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker focused-date="2026-05-14"></lr-date-picker>`);
    expect(el.granularity).to.equal('day');
    expect(el.hasAttribute('granularity')).to.equal(false);
    expect(el.view).to.equal('days');
    const log = recordEvents(el);
    day(el, '2026-05-14').click();
    await el.updateComplete;
    expect(el.value).to.equal('2026-05-14');
    expect(selectedDates(el)).to.deep.equal(['2026-05-14']);
    expect(datesWithPart(el, 'day-range-start')).to.deep.equal([]);
    expect(log).to.deep.equal(['request:2026-05-14::true', 'input', 'lr-input', 'change', 'lr-change']);

    const unknown = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="fortnight" value="2026-05"
      focused-date="2026-05-14"></lr-date-picker>`);
    expect(unknown.granularity).to.equal('day');
    expect(unknown.view).to.equal('days');
    expect(unknown.selection.from, 'day granularity keeps rejecting a partial date').to.equal(null);
    day(unknown, '2026-05-14').click();
    await unknown.updateComplete;
    expect(unknown.value).to.equal('2026-05-14');
  });

  it('selects the whole week of the effective first day of the week', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="week" first-day-of-week="mon"
      focused-date="2026-05-14"></lr-date-picker>`);
    const log = recordEvents(el);
    day(el, '2026-05-14').click();
    await el.updateComplete;
    expect(el.value).to.equal('2026-05-11/2026-05-17');
    expect(log).to.deep.equal([
      'request:2026-05-11/2026-05-17::true', 'input', 'lr-input', 'change', 'lr-change',
    ]);
    expect(selectedDates(el)).to.deep.equal([
      '2026-05-11', '2026-05-12', '2026-05-13', '2026-05-14', '2026-05-15', '2026-05-16', '2026-05-17',
    ]);
    expect(datesWithPart(el, 'day-range-start')).to.deep.equal(['2026-05-11']);
    expect(datesWithPart(el, 'day-range-end')).to.deep.equal(['2026-05-17']);
    expect(datesWithPart(el, 'day-range-inner')).to.have.length(5);
    expect(el.valueAsDate?.getDate()).to.equal(11);

    el.firstDayOfWeek = 'sun';
    await el.updateComplete;
    day(el, '2026-05-14').click();
    await el.updateComplete;
    expect(el.value).to.equal('2026-05-10/2026-05-16');
  });

  it('writes a week through the UTC date facade without emitting selection events', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="week" first-day-of-week="mon"
      focused-date="2026-01-01" with-outside-days></lr-date-picker>`);
    const log = recordEvents(el);
    el.valueAsUTCDate = new Date(Date.UTC(2026, 0, 1));
    await el.updateComplete;
    expect(el.value).to.equal('2025-12-29/2026-01-04');
    expect(el.valueAsUTCDate?.toISOString()).to.equal('2025-12-29T00:00:00.000Z');
    expect(selectedDates(el)).to.include('2026-01-01');
    expect(log).to.deep.equal([]);
  });

  it('previews the hovered week row and clears the preview on leave', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="week" first-day-of-week="mon"
      value="2026-05-11/2026-05-17"></lr-date-picker>`);
    day(el, '2026-05-20').dispatchEvent(new PointerEvent('pointerenter'));
    await el.updateComplete;
    expect(datesWithPart(el, 'day-range-preview')).to.deep.equal([
      '2026-05-18', '2026-05-19', '2026-05-20', '2026-05-21', '2026-05-22', '2026-05-23', '2026-05-24',
    ]);
    day(el, '2026-05-20').dispatchEvent(new PointerEvent('pointerleave'));
    await el.updateComplete;
    expect(datesWithPart(el, 'day-range-preview')).to.deep.equal([]);
  });

  it('picks a row from its week number, skipping rows with no selectable day', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="week" first-day-of-week="mon"
      with-week-numbers min="2026-05-13" focused-date="2026-05-14"></lr-date-picker>`);
    const numbers = Array.from(root(el).querySelectorAll<HTMLElement>('[part="weeknumber"]'));
    // May 2026 starts on a Friday, so with Monday weeks the rows begin Apr 27, May 4, 11, 18, 25.
    expect(numbers.map((number) => number.hasAttribute('data-selectable')).slice(0, 3),
      'only a row with a selectable day is a pick target').to.deep.equal([false, false, true]);
    const log = recordEvents(el);
    numbers[1]!.click();
    await el.updateComplete;
    expect(el.value, 'a row with every day before min is inert').to.equal('');
    expect(log).to.deep.equal([]);
    numbers[2]!.click();
    await el.updateComplete;
    expect(el.value, 'a partly selectable week still selects as a whole week').to.equal('2026-05-11/2026-05-17');
    numbers[3]!.dispatchEvent(new PointerEvent('pointerenter'));
    await el.updateComplete;
    expect(datesWithPart(el, 'day-range-preview')).to.include('2026-05-24');

    const dayPicker = await fixture<LyraDatePicker>(html`<lr-date-picker with-week-numbers
      focused-date="2026-05-14"></lr-date-picker>`);
    const dayNumber = dayPicker.shadowRoot!.querySelectorAll<HTMLElement>('[part="weeknumber"]')[2]!;
    expect(dayNumber.hasAttribute('data-selectable')).to.equal(false);
    dayNumber.click();
    await dayPicker.updateComplete;
    expect(dayPicker.value).to.equal('');
  });

  it('spans whole weeks in range mode', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="week" mode="range"
      first-day-of-week="mon" min-range="40" focused-date="2026-05-14"></lr-date-picker>`);
    day(el, '2026-05-14').click();
    await el.updateComplete;
    expect(el.value, 'the first pick proposes the start week').to.equal('2026-05-11');
    expect(selectedDates(el)).to.have.length(7);
    expect(day(el, '2026-05-20').disabled, 'day-length range limits do not apply to weeks').to.equal(false);
    day(el, '2026-05-27').dispatchEvent(new PointerEvent('pointerenter'));
    await el.updateComplete;
    expect(datesWithPart(el, 'day-range-preview')[0]).to.equal('2026-05-18');
    expect(datesWithPart(el, 'day-range-preview').at(-1)).to.equal('2026-05-31');
    day(el, '2026-05-27').click();
    await el.updateComplete;
    expect(el.value).to.equal('2026-05-11/2026-05-31');

    day(el, '2026-05-06').click();
    await el.updateComplete;
    day(el, '2026-05-01').dispatchEvent(new PointerEvent('pointerenter'));
    await el.updateComplete;
    expect(datesWithPart(el, 'day-range-preview')).to.include('2026-05-03');
    day(el, '2026-05-01').click();
    await el.updateComplete;
    expect(el.value, 'an earlier second week becomes the start').to.equal('2026-04-27/2026-05-10');
  });

  it('commits a month from the months view without drilling down', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="month"
      today="2026-05-14" focused-date="2026-05-14"></lr-date-picker>`);
    expect(el.view).to.equal('months');
    expect(root(el).querySelector('[part~="day"]') === null).to.equal(true);
    expect(partsOf(item(el, '2026-05-01'))).to.include('view-item-today');
    const log = recordEvents(el);
    item(el, '2026-05-01').click();
    await el.updateComplete;
    expect(el.value).to.equal('2026-05');
    expect(el.view).to.equal('months');
    expect(log).to.deep.equal(['request:2026-05::true', 'input', 'lr-input', 'change', 'lr-change']);
    expect(partsOf(item(el, '2026-05-01'))).to.include('view-item-selected');
    expect(item(el, '2026-05-01').parentElement!.getAttribute('aria-selected')).to.equal('true');
    expect(item(el, '2026-06-01').parentElement!.getAttribute('aria-selected')).to.equal('false');
    expect(el.valueAsDate?.getMonth()).to.equal(4);

    el.valueAsDate = new Date(2027, 1, 20);
    expect(el.value).to.equal('2027-02');
  });

  it('reads a full date as its month and pages and drills from years down to months', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="month"
      value="2026-03-15"></lr-date-picker>`);
    expect(partsOf(item(el, '2026-03-01'))).to.include('view-item-selected');
    expect(el.selection.from?.getDate()).to.equal(1);
    root(el).querySelector<HTMLButtonElement>('[part="next"]')!.click();
    await el.updateComplete;
    expect(item(el, '2027-03-01')).to.exist;

    root(el).querySelector<HTMLButtonElement>('[part="title"]')!.click();
    await el.updateComplete;
    expect(el.view).to.equal('years');
    item(el, '2025-01-01').click();
    await el.updateComplete;
    expect(el.view, 'a year drills down to its months').to.equal('months');
    expect(el.value).to.equal('2026-03-15');
    item(el, '2025-07-01').click();
    await el.updateComplete;
    expect(el.value).to.equal('2025-07');
  });

  it('disables months and years with no selectable day', async () => {
    const months = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="month"
      min="2026-03-10" max="2026-08-05" value="2026-05"></lr-date-picker>`);
    const disabled = Array.from(
      root(months).querySelectorAll<HTMLButtonElement>('[part~="view-item"]:disabled'),
      (button) => button.getAttribute('data-view-start')
    );
    expect(disabled).to.deep.equal([
      '2026-01-01', '2026-02-01', '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01',
    ]);
    expect(partsOf(item(months, '2026-01-01'))).to.include('view-item-disabled');
    item(months, '2026-03-01').click();
    await months.updateComplete;
    expect(months.value).to.equal('2026-03');

    const years = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="year"
      min="2025-06-01" max="2026-02-01" focused-date="2026-01-01"></lr-date-picker>`);
    expect(item(years, '2024-01-01').disabled).to.equal(true);
    expect(item(years, '2025-01-01').disabled).to.equal(false);
    expect(item(years, '2026-01-01').disabled).to.equal(false);
    expect(item(years, '2027-01-01').disabled).to.equal(true);
    expect(partsOf(item(years, '2027-01-01'))).to.include('view-item-disabled');
  });

  it('commits a year, even in range mode, without drilling down', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="year" mode="range"
      value="2026-05-14"></lr-date-picker>`);
    expect(el.view).to.equal('years');
    expect(partsOf(item(el, '2026-01-01'))).to.include('view-item-selected');
    expect(el.matches(':state(range)')).to.equal(false);
    const log = recordEvents(el);
    item(el, '2027-01-01').click();
    await el.updateComplete;
    expect(el.value).to.equal('2027');
    expect(el.view).to.equal('years');
    expect(log).to.deep.equal(['request:2027:2026-05-14:true', 'input', 'lr-input', 'change', 'lr-change']);
  });

  it('lets a listener veto a week, month or year pick', async () => {
    for (const [granularity, value, pick] of [
      ['week', '2026-05-11/2026-05-17', '2026-05-20'],
      ['month', '2026-05', '2026-06-01'],
      ['year', '2026', '2027-01-01'],
    ] as const) {
      const el = await fixture<LyraDatePicker>(html`<lr-date-picker granularity=${granularity}
        first-day-of-week="mon" value=${value}></lr-date-picker>`);
      const log = recordEvents(el, true);
      (granularity === 'week' ? day(el, pick) : item(el, pick)).click();
      await el.updateComplete;
      expect(el.value, granularity).to.equal(value);
      expect(log, granularity).to.have.length(1);
      expect(log[0], granularity).to.match(/:true$/);
    }
  });

  it('keeps readonly month and year pickers from committing', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="month" readonly
      value="2026-05"></lr-date-picker>`);
    const log = recordEvents(el);
    item(el, '2026-06-01').click();
    await el.updateComplete;
    expect(el.value).to.equal('2026-05');
    expect(log).to.deep.equal([]);
  });

  it('moves with arrow keys, mirrored under RTL, and commits with Enter or Space', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="month"
      value="2026-05"></lr-date-picker>`);
    await focusByKeyboard(item(el, '2026-05-01'));
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(focusedViewStart(el)).to.equal('2026-06-01');
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    expect(focusedViewStart(el)).to.equal('2026-10-01');
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(el.value).to.equal('2026-10');
    expect(el.view).to.equal('months');

    const rtl = await fixture<LyraDatePicker>(html`<lr-date-picker dir="rtl" granularity="year"
      value="2026"></lr-date-picker>`);
    await focusByKeyboard(item(rtl, '2026-01-01'));
    await sendKeys({ press: 'ArrowLeft' });
    await rtl.updateComplete;
    expect(focusedViewStart(rtl), 'ArrowLeft moves forward under RTL').to.equal('2027-01-01');
    await sendKeys({ press: ' ' });
    await rtl.updateComplete;
    expect(rtl.value).to.equal('2027');

    const week = await fixture<LyraDatePicker>(html`<lr-date-picker dir="rtl" granularity="week"
      first-day-of-week="mon" value="2026-05-11/2026-05-17"></lr-date-picker>`);
    await focusByKeyboard(day(week, '2026-05-11'));
    await sendKeys({ press: 'ArrowRight' });
    await week.updateComplete;
    expect(week.focusedDate, 'ArrowRight steps back a day under RTL').to.equal('2026-05-10');
    await sendKeys({ press: 'Enter' });
    await week.updateComplete;
    expect(week.value).to.equal('2026-05-04/2026-05-10');
  });

  it('returns to the days view when a month granularity is removed and hides presets outside day', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="month"
      value="2026-05"></lr-date-picker>`);
    expect(el.view).to.equal('months');
    el.granularity = 'day';
    await el.updateComplete;
    expect(el.view).to.equal('days');

    const range = await fixture<LyraDatePicker>(html`<lr-date-picker mode="range" granularity="week"
      .presets=${[{ label: 'Week', start: '2026-05-04', end: '2026-05-10' }]}></lr-date-picker>`);
    expect(root(range).querySelector('[part="presets"]') === null).to.equal(true);
    range.granularity = 'day';
    await range.updateComplete;
    expect(root(range).querySelector('[part="presets"]')).to.exist;
  });

  it('passes axe on each granularity with a selection shown', async () => {
    for (const [granularity, value, probe] of [
      ['week', '2026-05-11/2026-05-17', '[part~="day-range-inner"]'],
      ['month', '2026-05', '[part~="view-item-selected"]'],
      ['year', '2026', '[part~="view-item-selected"]'],
    ] as const) {
      const el = await fixture<LyraDatePicker>(html`<lr-date-picker granularity=${granularity}
        first-day-of-week="mon" with-week-numbers value=${value}></lr-date-picker>`);
      expect(root(el).querySelector(probe), granularity).to.exist;
      await expect(el).shadowDom.to.be.accessible();
      await expect(el).to.be.accessible();
    }
  });
});
