import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraScheduler } from '../../src/components/lr-scheduler.js';
import type { LyraCalendar } from '../../src/components/lr-calendar.js';

/** Runs `body` with this browser's clock 40 days ahead of the server's, so the default month,
 *  week and "today" differ between the server render and the hydrating client. */
async function withClockAhead<T>(body: () => Promise<T>): Promise<T> {
  const RealDate = Date;
  // Frozen, so the hydrated render and the fixture's client-only comparison render read the same
  // instant (the current-time line position depends on it).
  const frozen = RealDate.now() + 40 * 24 * 60 * 60 * 1000;
  class SkewedDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(frozen);
      else super(...(args as [number]));
    }
    static override now(): number { return frozen; }
  }
  globalThis.Date = SkewedDate as DateConstructor;
  try {
    return await body();
  } finally {
    globalThis.Date = RealDate;
  }
}

it('hydrates a scheduler showing the server week, then follows this browser clock', async () => {
  const scheduler = await withClockAhead(() => ssrFixture<LyraScheduler>(html`<lr-scheduler time-zone="UTC" first-day-of-week="mon"></lr-scheduler>`));
  await scheduler.updateComplete;
  const today = scheduler.shadowRoot!.querySelector<HTMLElement>('[part~="day-header-today"]');
  expect(today, 'the corrected render marks a visible today').to.not.equal(null);
  expect(scheduler.shadowRoot!.querySelector('[part="now-indicator"]'), 'the current-time line appears after hydration').to.not.equal(null);
});

it('hydrates a calendar showing the server month, then follows this browser clock', async () => {
  const calendar = await withClockAhead(() => ssrFixture<LyraCalendar>(html`<lr-calendar></lr-calendar>`));
  await calendar.updateComplete;
  expect(calendar.shadowRoot!.querySelectorAll('[data-today="true"]').length).to.equal(1);
});
