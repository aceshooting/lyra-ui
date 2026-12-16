import { expect } from '@open-wc/testing';
import { DAY_MS, dayToIso, eventLocalIsoDay, isoToDay, wallToInstant } from './calendar-event-time.js';

describe('calendar event time range', () => {
  it('reports no day for instants outside years 0000-9999', () => {
    const last = isoToDay('9999-12-31')!;
    expect(dayToIso(last)).to.equal('9999-12-31');
    expect(dayToIso(last + 1)).to.equal('');
    expect(dayToIso(Number.NaN)).to.equal('');
    expect(eventLocalIsoDay((last + 400) * DAY_MS)).to.equal(undefined);
    expect(eventLocalIsoDay(new Date(Date.UTC(-400, 0, 1)))).to.equal(undefined);
    expect(eventLocalIsoDay('9999-12-31')).to.equal('9999-12-31');
  });

  it('resolves a wall time skipped by a whole-day zone change to the change itself', () => {
    const change = 100 * DAY_MS;
    const offset = (instant: number): number => (instant < change ? -DAY_MS / 2 : DAY_MS / 2);
    const skipped = change + DAY_MS / 4;
    expect(wallToInstant(skipped, offset)).to.equal(change);
  });
});
