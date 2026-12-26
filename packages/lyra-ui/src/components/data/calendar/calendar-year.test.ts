import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-calendar.js';
import '../../../translations/fr/data.js';
import '../../../translations/fr/shared.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { CalendarEvent, LyraCalendar, LyraCalendarMonthContext } from '../../lr-calendar.js';

const day = (calendar: LyraCalendar, date: string): HTMLElement =>
  calendar.shadowRoot!.querySelector<HTMLElement>(`[data-date="${date}"]`)!;
const tabStops = (calendar: LyraCalendar) =>
  [...calendar.shadowRoot!.querySelectorAll('[data-date][tabindex="0"]')].map(cell => cell.getAttribute('data-date'));

it('renders every leap-year day once, supplies day callbacks and provides the shared legend', async () => {
  const leapEvent: CalendarEvent = { date: '2024-02-29', title: 'Training' };
  const calendar = await fixture<LyraCalendar>(html`
    <lr-calendar view="year" year="2024" first-day-of-week="mon" with-week-numbers
      .events=${[leapEvent]} .dayParts=${(_date: Date, context: { date: string }) =>
        context.date === '2024-02-29' ? ['day-training'] : []}
      .dayContent=${(_date: Date, context: { events: readonly CalendarEvent[] }) =>
        context.events[0] === leapEvent ? 'Training' : undefined}>
      <span slot="legend">Training days</span>
    </lr-calendar>
  `);
  const root = calendar.shadowRoot!;
  const days = [...root.querySelectorAll('[data-date]')];
  expect(root.querySelectorAll('[part="year-month"]').length).to.equal(12);
  expect(days.length).to.equal(366);
  expect(new Set(days.map(cell => cell.getAttribute('data-date'))).size).to.equal(366);
  expect(root.querySelector('[part="week-number"]') === null).to.equal(true);
  expect(root.querySelector('[role="columnheader"]')?.getAttribute('aria-label')).to.equal('Monday');
  expect(day(calendar, '2024-02-29').getAttribute('part')).to.equal('day day-training');
  expect(day(calendar, '2024-02-29').textContent).to.include('1 event');
  expect(day(calendar, '2024-02-29').textContent).to.include('Training');
  expect(day(calendar, '2024-02-29').querySelector('[part="event"]') === null).to.equal(true);
  expect(root.querySelector<HTMLSlotElement>('slot[name="legend"]')?.assignedElements()[0]?.textContent).to.equal('Training days');
  expect(tabStops(calendar)).to.deep.equal(['2024-01-01']);
  await expect(calendar).to.be.accessible();
});

for (const dir of ['ltr', 'rtl'] as const) {
  it(`roves across months in ${dir} with one date stop and activates the focused day`, async () => {
    const calendar = await fixture<LyraCalendar>(html`
      <lr-calendar view="year" year="2024" value="2024-02-29" dir=${dir}></lr-calendar>
    `);
    await focusByKeyboard(day(calendar, '2024-02-29'));
    const press = async (key: string, date: string) => {
      await sendKeys({ press: key });
      await waitUntil(() => calendar.shadowRoot!.activeElement?.getAttribute('data-date') === date);
      expect(tabStops(calendar)).to.deep.equal([date]);
    };
    await press(dir === 'ltr' ? 'ArrowRight' : 'ArrowLeft', '2024-03-01');
    await press('ArrowDown', '2024-03-08');
    await press('Home', '2024-03-01');
    await press('End', '2024-03-31');
    await press('PageDown', '2024-04-30');
    let date: string | undefined;
    calendar.addEventListener('lr-date-select', event => { date = event.detail.date; });
    await sendKeys({ press: 'Enter' });
    expect(date).to.equal('2024-04-30');
    expect(calendar.value).to.equal('2024-04-30');
  });
}

it('opens a month from its localized heading without carrying focus to another month', async () => {
  const calendar = await fixture<LyraCalendar>(html`
    <lr-calendar view="year" view-date="2024-02-01" value="2024-02-29" locale="fr"
      .strings=${{ calendarOpenMonth: 'Consulter {month}' }}></lr-calendar>
  `);
  const button = calendar.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="month-select"]')[1]!;
  expect(button.textContent?.trim()).to.equal('février');
  expect(button.getAttribute('aria-label')).to.equal('Consulter février 2024');
  let selected: string | undefined;
  calendar.addEventListener('lr-month-select', event => { selected = event.detail.viewDate; });
  await focusByKeyboard(button);
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => calendar.shadowRoot!.activeElement?.getAttribute('data-date') === '2024-02-29');
  expect(calendar.view).to.equal('month');
  expect(calendar.viewDate).to.equal('2024-02-01');
  expect(calendar.value).to.equal('2024-02-29');
  expect(selected).to.equal('2024-02-01');
});

it('navigates whole years and respects the supported ISO year boundaries', async () => {
  const calendar = await fixture<LyraCalendar>(html`<lr-calendar view="year" year="9999"></lr-calendar>`);
  const root = calendar.shadowRoot!;
  const prev = root.querySelector<HTMLButtonElement>('[part~="previous-button"]')!;
  const next = root.querySelector<HTMLButtonElement>('[part~="next-button"]')!;
  expect(next.disabled).to.equal(true);
  expect(prev.getAttribute('aria-label')).to.equal('Previous year');
  let selected: number | undefined;
  calendar.addEventListener('lr-year-change', event => { selected = event.detail.year; });
  prev.click();
  await calendar.updateComplete;
  expect(calendar.year).to.equal(9998);
  expect(selected).to.equal(9998);
  await focusByKeyboard(day(calendar, '9998-01-01'));
  calendar.year = 0;
  await calendar.updateComplete;
  expect(prev.disabled).to.equal(true);
  expect(day(calendar, '0000-01-01').getAttribute('tabindex')).to.equal('0');
  await waitUntil(() => root.activeElement?.getAttribute('data-date') === '0000-01-01');
  calendar.setAttribute('year', '');
  await calendar.updateComplete;
  expect(calendar.year).to.equal(0);
});

it('derives the default year and ignores invalid programmatic year writes', async () => {
  const calendar = await fixture<LyraCalendar>(html`<lr-calendar></lr-calendar>`);
  expect(calendar.year).to.equal(new Date().getFullYear());
  calendar.viewDate = '2024-07-01';
  for (const invalid of [-1, 2024.5, 10000, Number.NaN, Number.POSITIVE_INFINITY, undefined]) {
    calendar.year = invalid;
    expect(calendar.viewDate).to.equal('2024-07-01');
    expect(calendar.year).to.equal(2024);
  }
  calendar.year = 2025;
  expect(calendar.viewDate).to.equal('2025-01-01');
});

it('reflows the compact months from two columns to one without horizontal overflow', async () => {
  const calendar = await fixture<LyraCalendar>(html`<lr-calendar view="year" year="2024" style="inline-size:760px"></lr-calendar>`);
  const [first, second] = [...calendar.shadowRoot!.querySelectorAll<HTMLElement>('[part="year-month"]')];
  expect(first!.getBoundingClientRect().top).to.be.closeTo(second!.getBoundingClientRect().top, 1);
  calendar.style.inlineSize = '320px';
  expect(first!.getBoundingClientRect().bottom).to.be.at.most(second!.getBoundingClientRect().top + 1);
  expect(first!.scrollWidth).to.be.at.most(first!.clientWidth + 1);
});

describe('lr-calendar year-view month content and header removal', () => {
  const monthContent = (calendar: LyraCalendar, index: number) =>
    calendar.shadowRoot!.querySelectorAll('[part="year-month"]')[index]!.querySelector<HTMLElement>('[part="month-content"]');
  const monthButton = (calendar: LyraCalendar, index: number) =>
    calendar.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="month-select"]')[index]!;

  it('renders month content under each heading with month context and describes the heading button', async () => {
    const march: CalendarEvent = { date: '2024-03-16', title: 'Training' };
    const other: CalendarEvent = { date: '2025-03-16', title: 'Next year' };
    const contexts: LyraCalendarMonthContext[] = [];
    const calendar = await fixture<LyraCalendar>(html`
      <lr-calendar view="year" year="2024" value="2024-03-02" .events=${[march, other]}
        .monthContent=${(month: Date, context: LyraCalendarMonthContext) => {
          contexts.push(context);
          if (month.getMonth() === 5) throw new Error('renderer failure');
          return month.getMonth() === 3 ? null : `${context.events.length} sessions`;
        }}></lr-calendar>
    `);
    const marchContext = contexts.find(context => context.date === '2024-03-01')!;
    expect(marchContext.events.length).to.equal(1);
    expect(marchContext.events[0] === march).to.equal(true);
    expect(marchContext.selected).to.equal(true);
    expect(contexts.find(context => context.date === '2024-01-01')!.selected).to.equal(false);
    expect(Object.isFrozen(marchContext)).to.equal(true);
    expect(monthContent(calendar, 2)?.textContent).to.equal('1 sessions');
    const describedBy = monthButton(calendar, 2).getAttribute('aria-describedby');
    expect(calendar.shadowRoot!.getElementById(describedBy ?? '')?.textContent).to.equal('1 sessions');
    expect(monthContent(calendar, 3) === null).to.equal(true);
    expect(monthButton(calendar, 3).hasAttribute('aria-describedby')).to.equal(false);
    expect(monthContent(calendar, 5) === null).to.equal(true);
    await expect(calendar).to.be.accessible();
  });

  it('renders no month content while monthContent is unset or outside year view', async () => {
    const calendar = await fixture<LyraCalendar>(html`<lr-calendar view="year" year="2024"></lr-calendar>`);
    expect(calendar.shadowRoot!.querySelector('[part="month-content"]') === null).to.equal(true);
    expect(monthButton(calendar, 0).hasAttribute('aria-describedby')).to.equal(false);
    let calls = 0;
    calendar.monthContent = () => { calls += 1; return 'Summary'; };
    calendar.view = 'month';
    await calendar.updateComplete;
    expect(calls).to.equal(0);
    expect(calendar.shadowRoot!.querySelector('[part="month-content"]') === null).to.equal(true);
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`places month content between the heading and its grid in ${dir}`, async () => {
      const calendar = await fixture<LyraCalendar>(html`
        <lr-calendar view="year" year="2024" dir=${dir} style="inline-size:760px"
          .monthContent=${() => 'Summary line'}></lr-calendar>
      `);
      const month = calendar.shadowRoot!.querySelector<HTMLElement>('[part="year-month"]')!;
      const heading = month.querySelector('[part="month-select"]')!.getBoundingClientRect();
      const content = month.querySelector('[part="month-content"]')!.getBoundingClientRect();
      const grid = month.querySelector('[part="grid"]')!.getBoundingClientRect();
      const box = month.getBoundingClientRect();
      expect(content.top).to.be.at.least(heading.bottom - 1);
      expect(grid.top).to.be.at.least(content.bottom - 1);
      expect(content.left).to.be.at.least(box.left - 1);
      expect(content.right).to.be.at.most(box.right + 1);
      await expect(calendar).to.be.accessible();
    });
  }

  it('removes the whole header with without-header and keeps the period named once', async () => {
    const calendar = await fixture<LyraCalendar>(html`<lr-calendar view="year" year="2024"></lr-calendar>`);
    const root = calendar.shadowRoot!;
    expect(root.querySelector('[part~="header"]') === null).to.equal(false);
    const previous = root.querySelector<HTMLButtonElement>('[part~="previous-button"]')!;
    await focusByKeyboard(previous);
    calendar.withoutHeader = true;
    await calendar.updateComplete;
    expect(calendar.hasAttribute('without-header')).to.equal(true);
    expect(root.querySelector('[part~="header"]') === null).to.equal(true);
    expect(root.querySelector('[part="title"]') === null).to.equal(true);
    await waitUntil(() => root.activeElement?.getAttribute('data-date') === '2024-01-01');
    await expect(calendar).to.be.accessible();
    calendar.view = 'month';
    calendar.viewDate = '2024-03-01';
    await calendar.updateComplete;
    expect(root.querySelector('[part~="header"]') === null).to.equal(true);
    expect(root.querySelector('[part="grid"]')?.getAttribute('aria-label')).to.equal('March 2024');
    calendar.withoutHeader = false;
    await calendar.updateComplete;
    expect(root.querySelector('[part="title"]')?.textContent).to.equal('March 2024');
  });

  it('preserves keyboard focus when leaving year view from a focused day cell', async () => {
    const calendar = await fixture<LyraCalendar>(html`
      <lr-calendar view="year" view-date="2024-03-01" value="2024-03-15"
        .events=${[{ date: '2024-03-15', title: 'Summit' }]}></lr-calendar>
    `);
    const root = calendar.shadowRoot!;
    await focusByKeyboard(day(calendar, '2024-03-15'));

    calendar.view = 'month';
    await calendar.updateComplete;
    await waitUntil(() => root.activeElement?.getAttribute('data-date') === '2024-03-15',
      'focus did not land on the month view day tab stop');
    expect(root.activeElement?.getAttribute('tabindex')).to.equal('0');

    calendar.view = 'year';
    await calendar.updateComplete;
    await waitUntil(() => root.activeElement?.getAttribute('data-date') === '2024-03-15',
      'focus did not land on the year view day tab stop');

    calendar.view = 'agenda';
    await calendar.updateComplete;
    await waitUntil(() => root.activeElement?.getAttribute('part') === 'agenda-event',
      'focus did not land on the agenda event when leaving year view');
    expect(root.activeElement?.textContent).to.include('Summit');
  });

  it('supports cell and year-month padding tokens while preserving defaults when unset', async () => {
    const baseline = await fixture<LyraCalendar>(html`<lr-calendar view-date="2024-03-01"></lr-calendar>`);
    const baseDayPad = getComputedStyle(baseline.shadowRoot!.querySelector('[part~="day"]')!).paddingTop;
    const baseWeekdayPad = getComputedStyle(baseline.shadowRoot!.querySelector('[part="weekday"]')!).paddingTop;

    const customMonth = await fixture<LyraCalendar>(html`
      <lr-calendar
        view-date="2024-03-01"
        style="--lr-calendar-day-padding: 12px; --lr-calendar-weekday-padding: 10px"
      ></lr-calendar>
    `);
    expect(getComputedStyle(customMonth.shadowRoot!.querySelector('[part~="day"]')!).paddingTop).to.equal('12px');
    expect(getComputedStyle(customMonth.shadowRoot!.querySelector('[part="weekday"]')!).paddingTop).to.equal('10px');
    expect(baseDayPad).to.not.equal('12px');
    expect(baseWeekdayPad).to.not.equal('10px');

    const yearBaseline = await fixture<LyraCalendar>(html`<lr-calendar view="year" year="2024"></lr-calendar>`);
    expect(getComputedStyle(yearBaseline.shadowRoot!.querySelector('[part="year-month"]')!).paddingTop).to.equal('0px');

    const yearCustom = await fixture<LyraCalendar>(html`
      <lr-calendar
        view="year"
        year="2024"
        style="
          --lr-calendar-year-month-padding: 8px;
          --lr-calendar-year-day-padding: 6px;
          --lr-calendar-year-weekday-padding: 7px;
        "
      ></lr-calendar>
    `);
    expect(getComputedStyle(yearCustom.shadowRoot!.querySelector('[part="year-month"]')!).paddingTop).to.equal('8px');
    expect(getComputedStyle(yearCustom.shadowRoot!.querySelector('[part="year-month"] [part~="day"]')!).paddingTop).to.equal('6px');
    expect(getComputedStyle(yearCustom.shadowRoot!.querySelector('[part="year-month"] [part="weekday"]')!).paddingTop).to.equal('7px');
  });

  it('supports declarative year-day-mode="custom" full-cell rendering while keeping assistive labels and fallback', async () => {
    const calendar = await fixture<LyraCalendar>(html`
      <lr-calendar
        view="year"
        year="2024"
        year-day-mode="custom"
        .events=${[{ date: '2024-03-15', title: 'Launch' }]}
        .dayContent=${(_date: Date, ctx: { date: string }) =>
          ctx.date === '2024-03-15' ? html`<span class="tile">15★</span>` : undefined}
      ></lr-calendar>
    `);
    expect(calendar.yearDayMode).to.equal('custom');
    expect(calendar.getAttribute('year-day-mode')).to.equal('custom');

    const customCell = day(calendar, '2024-03-15');
    expect(customCell.hasAttribute('data-year-day-custom')).to.equal(true);
    expect(customCell.querySelector('[part="date"]') === null).to.equal(true);
    expect(customCell.querySelector('[part="year-event-count"]') === null).to.equal(true);
    const content = customCell.querySelector<HTMLElement>('[part="day-content"]')!;
    expect(content.textContent).to.equal('15★');
    expect(getComputedStyle(customCell).paddingTop).to.equal('0px');
    expect(content.getBoundingClientRect().width).to.be.closeTo(customCell.clientWidth, 1);
    expect(content.getBoundingClientRect().height).to.be.closeTo(customCell.clientHeight, 1);
    const srSpans = [...customCell.querySelectorAll('.sr-only')].map(s => s.textContent ?? '');
    expect(srSpans.some(text => text.includes('2024'))).to.equal(true);
    expect(srSpans.some(text => text.includes('1'))).to.equal(true);

    // Days where dayContent returns undefined keep default day-number rendering.
    const fallbackCell = day(calendar, '2024-03-16');
    expect(fallbackCell.hasAttribute('data-year-day-custom')).to.equal(false);
    expect(fallbackCell.querySelector('[part="date"]')?.textContent).to.equal('16');

    calendar.setAttribute('year-day-mode', 'unknown');
    await calendar.updateComplete;
    expect(calendar.yearDayMode).to.equal('default');
    expect(calendar.getAttribute('year-day-mode')).to.equal('default');
    expect(day(calendar, '2024-03-15').querySelector('[part="date"]')?.textContent).to.equal('15');
    await expect(calendar).to.be.accessible();
  });

  it('keeps empty month-view shadow DOM compact with delegated grid interaction', async () => {
    const empty = await fixture<LyraCalendar>(html`<lr-calendar view-date="2026-07-01"></lr-calendar>`);
    await empty.updateComplete;
    const walker = document.createTreeWalker(empty.shadowRoot!, NodeFilter.SHOW_ALL);
    let nodes = 0;
    while (walker.nextNode()) nodes++;
    expect(nodes, 'empty month shadow DOM node budget').to.be.lessThan(560);

    const calendar = await fixture<LyraCalendar>(html`<lr-calendar view-date="2026-07-01" with-week-numbers></lr-calendar>`);
    await calendar.updateComplete;
    const selectedDates: string[] = [];
    const selectedWeeks: Array<{ start: string; end: string }> = [];
    calendar.addEventListener('lr-date-select', (e) => selectedDates.push((e as CustomEvent<{ date: string }>).detail.date));
    calendar.addEventListener('lr-week-select', (e) => selectedWeeks.push((e as CustomEvent<{ start: string; end: string }>).detail));

    day(calendar, '2026-07-15').click();
    expect(selectedDates).to.deep.equal(['2026-07-15']);

    calendar.shadowRoot!.querySelector<HTMLButtonElement>('[part="week-number"]')!.click();
    expect(selectedWeeks.length).to.equal(1);
    expect(selectedWeeks[0]!.start).to.match(/^\d{4}-\d{2}-\d{2}$/);
  });
});

it('keeps the focused day when its custom content appears and goes away', async () => {
  const calendar = await fixture<LyraCalendar>(html`<lr-calendar view="year" year="2024" year-day-mode="custom" value="2024-03-05"></lr-calendar>`);
  const cell = day(calendar, '2024-03-05');
  await focusByKeyboard(cell);
  for (const content of [() => 'X', undefined]) {
    calendar.dayContent = content;
    await calendar.updateComplete;
    expect(day(calendar, '2024-03-05') === cell).to.equal(true);
    expect(calendar.shadowRoot!.activeElement === cell).to.equal(true);
    expect(cell.textContent!.includes('X')).to.equal(content !== undefined);
  }
});
