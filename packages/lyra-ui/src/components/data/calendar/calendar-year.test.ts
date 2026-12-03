import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-calendar.js';
import '../../../translations/fr/data.js';
import '../../../translations/fr/shared.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { CalendarEvent, LyraCalendar } from '../../lr-calendar.js';

const day = (calendar: LyraCalendar, date: string): HTMLElement =>
  calendar.shadowRoot!.querySelector<HTMLElement>(`[data-date="${date}"]`)!;
const tabStops = (calendar: LyraCalendar) =>
  [...calendar.shadowRoot!.querySelectorAll('[data-date][tabindex="0"]')].map(cell => cell.getAttribute('data-date'));

it('renders every leap-year day once, supplies day callbacks and provides the shared legend', async () => {
  const leapEvent: CalendarEvent = { date: '2024-02-29', title: 'Training' };
  const calendar = await fixture<LyraCalendar>(html`
    <lr-calendar view="year" year="2024" first-day-of-week="mon" show-week-numbers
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
