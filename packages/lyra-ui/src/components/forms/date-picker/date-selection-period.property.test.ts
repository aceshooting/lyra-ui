import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { formatISO, localDate } from './calendar-core.js';
import { parseCoarsePeriod, selectionWeekStart, selectionWeekEnd } from './date-selection-period.js';

describe('calendar selection periods', () => {
  it('round-trips the year and month and encloses a date in its configured week', async () => {
    await fc.assert(fc.property(
      fc.integer({ min: 0, max: 9999 }), fc.integer({ min: 0, max: 11 }),
      fc.integer({ min: 1, max: 28 }), fc.integer({ min: 0, max: 6 }),
      (year, month, day, firstDay) => {
        const date = localDate(year, month, day);
        const iso = formatISO(date);
        expect(formatISO(parseCoarsePeriod(iso.slice(0, 4))!)).to.equal(iso.slice(0, 4) + '-01-01');
        expect(formatISO(parseCoarsePeriod(iso.slice(0, 7))!)).to.equal(iso.slice(0, 7) + '-01');
        const start = selectionWeekStart(date, firstDay);
        const end = selectionWeekEnd(date, firstDay);
        expect(start.getTime()).to.be.at.most(date.getTime());
        expect(end.getTime()).to.be.at.least(date.getTime());
        if (formatISO(start) !== '0000-01-01') expect(start.getDay()).to.equal(firstDay);
      },
    ), propertyRuns());
  });
});

it('reads no period from a month outside the calendar', () => {
  expect([parseCoarsePeriod('2024-00'), parseCoarsePeriod('2024-13')]).to.deep.equal([null, null]);
});
