import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-calendar.js';
import type { LyraCalendar, LyraCalendarDayContext } from '../../lr-calendar.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

function day(calendar: LyraCalendar, date: string): HTMLElement {
  return calendar.shadowRoot!.querySelector<HTMLElement>(`[data-date="${date}"]`)!;
}

describe('lr-calendar dayParts', () => {
  it('styles only matching cells through CSS parts and preserves the selected styling and hit area', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <style>
          lr-calendar::part(day-rest) { border-inline-end-style: dashed; }
          @media (forced-colors: active) {
            lr-calendar::part(day-rest) { border-inline-end-color: CanvasText; }
          }
        </style>
        <lr-calendar view-date="2026-07-01" value="2026-07-15"></lr-calendar>
      </div>
    `);
    const calendar = wrapper.querySelector('lr-calendar')!;
    expect(day(calendar, '2026-07-15').getAttribute('part')).to.equal('day');
    const selected = getComputedStyle(day(calendar, '2026-07-15'));
    const background = selected.backgroundColor;
    const minBlockSize = selected.minBlockSize;
    calendar.dayParts = (_date, context) => context.selected ? ['day-rest'] : undefined;
    await calendar.updateComplete;
    const marked = day(calendar, '2026-07-15');
    expect(marked.getAttribute('part')).to.equal('day day-rest');
    expect(marked.getAttribute('aria-selected')).to.equal('true');
    expect(getComputedStyle(marked).backgroundColor).to.equal(background);
    expect(getComputedStyle(marked).minBlockSize).to.equal(minBlockSize);
    expect(getComputedStyle(marked).borderInlineEndStyle).to.equal('dashed');
    expect(getComputedStyle(day(calendar, '2026-07-16')).borderInlineEndStyle).to.equal('solid');
    await expect(calendar).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    try {
      await setForcedColors('active');
      expect(getComputedStyle(marked).borderInlineEndStyle).to.equal('dashed');
    } finally {
      await setForcedColors('none');
    }

    calendar.dayParts = undefined;
    await calendar.updateComplete;
    expect(marked.getAttribute('part')).to.equal('day');
    expect(getComputedStyle(marked).borderInlineEndStyle).to.equal('solid');
  });

  it('provides the same local date and ISO context as dayContent without sharing Date objects', async () => {
    const event = { date: '0001-02-01', title: 'Shift' };
    const contexts = new Map<string, LyraCalendarDayContext>();
    const calendar = await fixture<LyraCalendar>(html`<lr-calendar
      view-date="0001-02-01"
      value="0001-02-01"
      first-day-of-week="sun"
      .events=${[event]}
      .dayContent=${(date: Date, context: LyraCalendarDayContext) => {
        date.setFullYear(2040);
        return context.selected ? 'Selected' : undefined;
      }}
    ></lr-calendar>`);
    calendar.dayParts = (date, context) => {
      if (date.getFullYear() === 1) contexts.set(context.date, context);
      return context.outside ? ['day-outside-period'] : undefined;
    };
    await calendar.updateComplete;
    expect(contexts.get('0001-02-01')?.selected).to.equal(true);
    expect(contexts.get('0001-02-01')?.events[0]?.title).to.equal(event.title);
    expect(contexts.get('0001-01-28')?.outside).to.equal(true);
    expect(day(calendar, '0001-01-28').getAttribute('part')).to.equal('day day-outside-period');
    expect(day(calendar, '0001-02-01').querySelector('[part="day-content"]')?.textContent).to.equal('Selected');

    contexts.clear();
    calendar.view = 'agenda';
    await calendar.updateComplete;
    expect(contexts.size).to.equal(0);
  });

  it('ignores invalid, duplicated, excess, and throwing results without affecting adjacent cells', async () => {
    const calendar = await fixture<LyraCalendar>(html`<lr-calendar view-date="2026-07-01"></lr-calendar>`);
    calendar.dayParts = (_date, context) => {
      if (context.date === '2026-07-14') throw new Error('test failure');
      if (context.date === '2026-07-15') return 'day-injected' as unknown as string[];
      if (context.date === '2026-07-16') {
        return ['day-rest', 'day', 'day-rest', 'day-x day-y', '3invalid', 'a'.repeat(65), 'day-data', 'day-off', 'day-ignored'];
      }
      return [];
    };
    await calendar.updateComplete;
    expect(day(calendar, '2026-07-14').getAttribute('part')).to.equal('day');
    expect(day(calendar, '2026-07-15').getAttribute('part')).to.equal('day');
    expect(day(calendar, '2026-07-16').getAttribute('part')).to.equal('day day-rest day-data day-off');
  });

  it('keeps event activation and the grid keyboard contract on marked days', async () => {
    const calendar = await fixture<LyraCalendar>(html`<lr-calendar
      view-date="2026-07-01"
      value="2026-07-15"
      .events=${[{ date: '2026-07-15', title: 'Shift' }]}
      .dayParts=${() => ['day-status']}
    ></lr-calendar>`);
    let dateSelections = 0;
    calendar.addEventListener('lr-date-select', () => dateSelections++);
    const eventSelection = oneEvent(calendar, 'lr-event-select');
    day(calendar, '2026-07-15').querySelector('button')!.click();
    expect((await eventSelection).detail.event.title).to.equal('Shift');
    expect(dateSelections).to.equal(0);

    await focusByKeyboard(day(calendar, '2026-07-15'));
    await sendKeys({ press: 'ArrowRight' });
    await calendar.updateComplete;
    const focused = calendar.shadowRoot!.activeElement as HTMLElement;
    expect(focused.dataset['date']).to.equal('2026-07-16');
    expect(focused.getAttribute('part')).to.equal('day day-status');
    const dateSelection = oneEvent(calendar, 'lr-date-select');
    await sendKeys({ press: 'Enter' });
    expect((await dateSelection).detail.date).to.equal('2026-07-16');
  });
});
