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
