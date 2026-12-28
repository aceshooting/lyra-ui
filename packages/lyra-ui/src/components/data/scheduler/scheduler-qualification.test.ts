import { expect, fixture, html } from '@open-wc/testing';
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
    const glyph = getComputedStyle(el.shadowRoot!.querySelector('[part="nav-glyph"]')!);
    expect([glyph.transform, glyph.direction], 'mirrored once').to.deep.equal(['matrix(-1, 0, 0, 1, 0, 0)', 'ltr']);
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
