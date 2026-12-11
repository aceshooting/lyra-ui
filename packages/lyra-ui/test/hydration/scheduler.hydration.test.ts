import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraScheduler } from '../../src/components/lr-scheduler.js';

// A fixed past week without the current-time line keeps the server and client renders equal:
// neither depends on the clock.
it('adopts the server-rendered week, events and all-day row', async () => {
  const scheduler = await ssrFixture<LyraScheduler>(html`<lr-scheduler time-zone="UTC" view-date="2026-03-11"
    first-day-of-week="mon" without-now-indicator .events=${[
      { id: 'standup', date: '2026-03-10T09:00', end: '2026-03-10T09:30', title: 'Standup' },
      { id: 'offsite', date: '2026-03-11', end: '2026-03-13', title: 'Offsite' },
    ]}></lr-scheduler>`);
  const root = scheduler.shadowRoot!;
  expect(root.querySelectorAll('[part~="day-header"]')).to.have.length(7);
  const standup = root.querySelector<HTMLElement>('[data-event-key="id:standup"]')!;
  expect(standup.style.getPropertyValue('--_lr-scheduler-at')).to.equal('18');
  expect(root.querySelector('[data-event-key="id:offsite"]')!.getAttribute('part')).to.equal('all-day-event');
});
