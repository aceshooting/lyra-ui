import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-calendar.js';
import type { LyraCalendar } from '../../lr-calendar.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

function day(el: LyraCalendar, iso: string): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>(`[data-date="${iso}"]`)!;
}

function press(target: HTMLElement, key: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
}

function activeDate(el: LyraCalendar): string | undefined {
  return (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['date'];
}

it('rolls the view back a month when ArrowUp leaves the top of the 6-week grid', async () => {
  // The July 2026 grid starts on Sunday 28 June; a week above 1 July lands on 24 June, off the grid.
  const el = await fixture<LyraCalendar>(html`<lr-calendar view-date="2026-07-01" locale="en-US"></lr-calendar>`);
  await focusByKeyboard(day(el, '2026-07-01'));
  const changes: string[] = [];
  el.addEventListener('lr-month-change', event => changes.push((event as CustomEvent<{ viewDate: string }>).detail.viewDate));
  press(day(el, '2026-07-01'), 'ArrowUp');
  await waitUntil(() => activeDate(el) === '2026-06-24', 'focus follows ArrowUp into the previous month');
  expect(changes).to.deep.equal(['2026-06-01']);
  expect(el.viewDate).to.equal('2026-06-01');
  // Inside the grid, ArrowUp moves a week without changing the month.
  press(day(el, '2026-06-24'), 'ArrowUp');
  await waitUntil(() => activeDate(el) === '2026-06-17');
  expect(changes).to.deep.equal(['2026-06-01']);
});

it('mirrors ArrowLeft and ArrowRight day steps under RTL', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar dir="rtl" view-date="2026-07-01"></lr-calendar>`);
  await focusByKeyboard(day(el, '2026-07-15'));
  press(day(el, '2026-07-15'), 'ArrowRight');
  await waitUntil(() => activeDate(el) === '2026-07-14', 'ArrowRight moves to the previous day in RTL');
  press(day(el, '2026-07-14'), 'ArrowLeft');
  await waitUntil(() => activeDate(el) === '2026-07-15', 'ArrowLeft moves to the next day in RTL');
});

it('discloses an events input limit in year view too', async () => {
  const { expectDevWarning } = await import('../../../../test/expected-dev-warnings.js');
  expectDevWarning('lyra-collection-truncated:lr-calendar:events');
  const el = await fixture<LyraCalendar>(html`<lr-calendar view="year" year="2026" .strings=${{ calendarInputLimit: 'Input limited' }}
    .events=${Array.from({ length: 10001 }, () => ({ date: '2026-01-01', title: 'Event' }))}></lr-calendar>`);
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('Input limited');
  el.events = [];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
});

it('applies bounds set in the same turn to a control that is still drawn enabled', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar view="year" view-date="2026-07-01" locale="en-US"></lr-calendar>`);
  const root = el.shadowRoot!;
  const click = (selector: string): void => root.querySelector<HTMLElement>(selector)!.click();
  el.min = '2026-01-01';
  click('[part~="previous-button"]');
  el.min = '';
  el.max = '2026-12-31';
  click('[part~="next-button"]');
  expect(el.viewDate).to.equal('2026-07-01');

  el.max = '2026-03-31';
  root.querySelectorAll<HTMLElement>('[part="month-select"]')[11]!.click();
  day(el, '2026-07-15').click();
  expect([el.view, el.value]).to.deep.equal(['year', '']);

  // No day of 2026 is enabled any more, so an arrow key has nowhere to go.
  el.max = '2025-01-01';
  const key = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
  day(el, '2026-07-15').dispatchEvent(key);
  await el.updateComplete;
  expect(key.defaultPrevented).to.equal(true);
  expect(el.viewDate).to.equal('2026-07-01');
});

it('ignores contradictory bounds when opening a month', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar view="year" view-date="2026-07-01" min="2026-07-20" max="2026-07-10"></lr-calendar>`);
  el.shadowRoot!.querySelectorAll<HTMLElement>('[part="month-select"]')[6]!.click();
  await el.updateComplete;
  expect([el.view, el.viewDate]).to.deep.equal(['month', '2026-07-01']);
  expect(day(el, '2026-07-01').tabIndex).to.equal(0);
});

it('replaces the month and day a server rendered with this browser’s own', async () => {
  const { captureDevWarnings } = await import('../../../../test/expected-dev-warnings.js');
  const container = await fixture<HTMLDivElement>(html`<div></div>`);
  await captureDevWarnings(async () => {
    container.setHTMLUnsafe(`<lr-calendar><template shadowrootmode="open"><section data-clock-month="2020-03-01"
      data-clock-day="2020-03-11"></section></template></lr-calendar>`);
    await container.querySelector('lr-calendar')!.updateComplete;
  }, ['lyra-hydration:']);
  const el = container.querySelector('lr-calendar')!;
  const month = (): string | undefined => el.shadowRoot!.querySelector<HTMLElement>('section[data-clock-month]')?.dataset['clockMonth'];
  await waitUntil(() => month() !== undefined && month() !== '2020-03-01', 'the server month is replaced');
  expect(Math.abs(Date.parse(month()!) - Date.now())).to.be.lessThan(33 * 86_400_000);
});

it('opens the nearest allowed month from a view outside the range', async () => {
  for (const view of ['month', 'agenda'] as const) {
    const el = await fixture<LyraCalendar>(html`<lr-calendar view=${view} view-date="2026-01-01" min="2026-04-10" max="2026-06-20"></lr-calendar>`);
    const button = (name: string) => el.shadowRoot!.querySelector<HTMLButtonElement>(`[part~="${name}-button"]`)!;
    expect([button('previous').disabled, button('next').disabled]).to.deep.equal([true, false]);
    button('next').click();
    await el.updateComplete;
    expect(el.viewDate).to.equal('2026-04-01');
    if (view === 'month') expect(day(el, '2026-04-10').tabIndex).to.equal(0);
    expect([button('previous').disabled, button('next').disabled]).to.deep.equal([true, false]);
    el.viewDate = '2026-12-01';
    await el.updateComplete;
    expect([button('previous').disabled, button('next').disabled]).to.deep.equal([false, true]);
    button('previous').click();
    expect(el.viewDate).to.equal('2026-06-01');
  }
});

it('keeps focus on the same event when events with one title change places', async () => {
  const date = '2026-07-15';
  const events = (id: boolean) => [0, 1].map(index => ({ date, title: 'Standup', data: index, ...(id ? { id: `e${index}` } : {}) }));
  for (const view of ['month', 'agenda'] as const) for (const id of [true, false]) {
    const [a, b] = events(id);
    const el = await fixture<LyraCalendar>(html`<lr-calendar view=${view} view-date="2026-07-01" .events=${[a!, b!]}></lr-calendar>`);
    const part = view === 'month' ? 'event' : 'agenda-event';
    const focused = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
    await focusByKeyboard(focused);
    // Records with an id may also be new copies.
    el.events = id ? [...events(id)].reverse() : [b!, a!];
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === focused, `${view}, id: ${id}`).to.equal(true);
    const selected: unknown[] = [];
    el.addEventListener('lr-event-select', event => selected.push(event.detail.event.data));
    focused.click();
    expect(selected, `${view}, id: ${id}`).to.deep.equal([0]);
  }
});

it('opens the nearest allowed year from a year view outside the range', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar view="year" view-date="2026-05-01" min="2029-03-10" max="2031-06-20"></lr-calendar>`);
  const button = (name: string) => el.shadowRoot!.querySelector<HTMLButtonElement>(`[part~="${name}-button"]`)!;
  const years: number[] = [];
  el.addEventListener('lr-year-change', event => years.push(event.detail.year));
  for (const [viewDate, name, disabled, year] of [
    ['2026-05-01', 'next', [true, false], 2029],
    ['2034-05-01', 'previous', [false, true], 2031],
    ['2028-05-01', 'next', [true, false], 2029],
  ] as const) {
    el.viewDate = viewDate;
    await el.updateComplete;
    expect([button('previous').disabled, button('next').disabled], viewDate).to.deep.equal(disabled);
    button(name).click();
    await el.updateComplete;
    expect([el.viewDate, years.pop()]).to.deep.equal([`${year}-05-01`, year]);
  }
});
