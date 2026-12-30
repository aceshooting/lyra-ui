import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraScheduler, SchedulerEvent } from './scheduler.class.js';
import '../../lr-scheduler.js';

const EVENTS: readonly SchedulerEvent[] = [
  { id: 'tue', date: '2026-03-10T09:00', end: '2026-03-10T10:00', title: 'Tuesday sync' },
  { id: 'thu', date: '2026-03-12T09:00', end: '2026-03-12T10:00', title: 'Thursday review' },
];

describe('<lr-scheduler> RTL qualification', () => {
  it('mirrors horizontal day order and ArrowLeft/ArrowRight event navigation under dir="rtl"', async () => {
    const wrap = await fixture<HTMLElement>(html`
      <div dir="rtl" style="inline-size: 60rem">
        <lr-scheduler
          time-zone="UTC"
          view-date="2026-03-11"
          first-day-of-week="mon"
          view="week"
          .events=${EVENTS}
        ></lr-scheduler>
      </div>
    `);
    const el = wrap.querySelector<LyraScheduler>('lr-scheduler')!;
    await el.updateComplete;

    expect(getComputedStyle(el).direction).to.equal('rtl');
    const glyphs = [...el.shadowRoot!.querySelectorAll('[part="nav-glyph"]')].map((glyph) => getComputedStyle(glyph).transform);
    expect(glyphs, 'previous points right, next points left').to.deep.equal(['none', 'matrix(-1, 0, 0, 1, 0, 0)']);
    const tue = el.shadowRoot!.querySelector<HTMLElement>('[data-event-key="id:tue"]')!;
    const thu = el.shadowRoot!.querySelector<HTMLElement>('[data-event-key="id:thu"]')!;
    expect(tue.getBoundingClientRect().left).to.be.greaterThan(thu.getBoundingClientRect().left);

    // Under RTL, ArrowLeft advances to the later day (Tuesday -> Thursday).
    await focusByKeyboard(tue);
    tue.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['eventKey']).to.equal('id:thu');
  });
});

it('shows all seven day buttons in a narrow week, with touch-sized controls', async () => {
  const wrap = await fixture<HTMLElement>(html`<div style="inline-size: 300px; --lr-theme-icon-button-size: 2.75rem">
    <lr-scheduler time-zone="UTC" view-date="2026-03-11" view="week" .events=${EVENTS}></lr-scheduler></div>`);
  const root = wrap.querySelector('lr-scheduler')!.shadowRoot!;
  await waitUntil(() => root.querySelector('[part~="day-header"]')?.hasAttribute('aria-pressed') === true);
  const row = root.querySelector('[part="day-headers"]')!.getBoundingClientRect();
  const days = [...root.querySelectorAll('[part~="day-header"]')].map((day) => day.getBoundingClientRect());
  expect(days.length).to.equal(7);
  days.forEach((day, index) => {
    expect(day.left).to.be.at.least((index ? days[index - 1]!.right : row.left) - 1);
    expect(day.right).to.be.at.most(row.right + 1);
    expect(day.width).to.be.greaterThan(36);
  });
});

it('ends the texts of the day buttons inside their column when the font is too large for it', async () => {
  const wrap = await fixture<HTMLElement>(html`<div data-lr-theme-scope style="inline-size: 210px; --lr-theme-font-size-xs: 24px; --lr-theme-font-size-m: 32px">
    <lr-scheduler time-zone="UTC" view-date="2026-03-11" view="week" .events=${EVENTS}></lr-scheduler></div>`);
  const root = wrap.querySelector('lr-scheduler')!.shadowRoot!;
  await waitUntil(() => root.querySelector('[part~="day-header"]')?.hasAttribute('aria-pressed') === true);
  const buttons = [...root.querySelectorAll<HTMLElement>('[part~="day-header"]')];
  expect(buttons.length).to.equal(7);
  for (const button of buttons) {
    const column = button.getBoundingClientRect();
    for (const text of button.querySelectorAll('[part="day-header-weekday"], [part="day-header-date"]')) {
      const box = text.getBoundingClientRect();
      expect(box.left).to.be.at.least(column.left - 0.5);
      expect(box.right).to.be.at.most(column.right + 0.5);
      expect(getComputedStyle(text).textOverflow).to.equal('ellipsis');
    }
    expect(getComputedStyle(button).overflow, 'the focus ring is not cut off').to.equal('visible');
  }
  expect(buttons.some((button) => button.textContent!.includes('Monday, March 9')), 'the full name').to.equal(true);
});
