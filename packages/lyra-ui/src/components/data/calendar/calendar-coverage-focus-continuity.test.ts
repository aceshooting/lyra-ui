import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-calendar.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { CalendarEvent, LyraCalendar, LyraCalendarMonthContext } from '../../lr-calendar.js';

describe('lr-calendar focus continuity and month content', () => {
  it('moves focus from a removed header title to the first agenda event', async () => {
    const events: CalendarEvent[] = [
      { date: '2024-03-12', title: 'Review' },
      { date: '2024-03-05', title: 'Kickoff' },
    ];
    const calendar = await fixture<LyraCalendar>(html`
      <lr-calendar view="agenda" view-date="2024-03-01" .events=${events}></lr-calendar>
    `);
    const root = calendar.shadowRoot!;
    await focusByKeyboard(root.querySelector<HTMLElement>('[part~="next-button"]')!);
    // Hiding the navigation parks focus on the title; hiding the whole header then moves it on.
    calendar.withoutNavigation = true;
    await calendar.updateComplete;
    expect(root.activeElement?.getAttribute('part')).to.equal('title');
    calendar.withoutHeader = true;
    await calendar.updateComplete;
    await waitUntil(() => root.activeElement?.getAttribute('part') === 'agenda-event', 'focus never reached an agenda event');
    expect(root.activeElement!.textContent).to.include('Kickoff');
    expect(root.querySelectorAll('[part~="header"]').length).to.equal(0);
  });

  it('hands month content the same frozen event list while focus roves the year', async () => {
    const march: CalendarEvent = { date: '2024-03-05', title: 'Kickoff' };
    const seen: Array<readonly CalendarEvent[]> = [];
    const calendar = await fixture<LyraCalendar>(html`
      <lr-calendar view="year" year="2024" value="2024-03-05" .events=${[march, { date: '2025-03-05', title: 'Next year' }]}
        .monthContent=${(_month: Date, context: LyraCalendarMonthContext) => {
          if (context.date === '2024-03-01') seen.push(context.events);
          return context.events.length ? `${context.events.length}` : undefined;
        }}></lr-calendar>
    `);
    const root = calendar.shadowRoot!;
    await focusByKeyboard(root.querySelector<HTMLElement>('[data-date="2024-03-05"]')!);
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => root.activeElement?.getAttribute('data-date') === '2024-03-06');
    await calendar.updateComplete;
    expect(seen.length).to.be.greaterThan(1);
    expect(seen.every((events) => events === seen[0])).to.equal(true);
    expect([Object.isFrozen(seen[0]), seen[0]!.length, seen[0]![0] === march]).to.deep.equal([true, 1, true]);
  });
});
