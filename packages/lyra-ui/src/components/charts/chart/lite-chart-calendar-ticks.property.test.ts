import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { calendarTicks } from './lite-chart-calendar-ticks.js';

it('keeps bounded, ordered ticks on UTC calendar boundaries within the domain', () => {
  fc.assert(fc.property(fc.integer({ min: -2e8, max: 2e8 }), fc.integer({ min: 0, max: 10_000 }),
    fc.integer({ min: 1, max: 20 }), fc.constantFrom('hour', 'day', 'month') as fc.Arbitrary<'hour' | 'day' | 'month'>,
    (startHour, hours, limit, unit) => {
      const min = startHour * 3_600_000;
      const max = min + hours * 3_600_000;
      const ticks = calendarTicks(min, max, unit, limit, 'en');
      expect(ticks.length).to.be.at.most(limit);
      let previous = -Infinity;
      for (const { value } of ticks) {
        expect(value).to.be.within(min, max).and.greaterThan(previous);
        const date = new Date(value);
        expect(date.getUTCMinutes()).to.equal(0);
        if (unit !== 'hour') expect(date.getUTCHours()).to.equal(0);
        if (unit === 'month') expect(date.getUTCDate()).to.equal(1);
        previous = value;
      }
    }), propertyRuns());
});

it('distinguishes hourly ticks that land at the same time on successive dates', () => {
  const ticks = calendarTicks(Date.UTC(2024, 0, 1), Date.UTC(2024, 0, 3) - 1, 'hour', 2, 'de');
  expect(ticks.map(tick => tick.value)).to.deep.equal([Date.UTC(2024, 0, 1), Date.UTC(2024, 0, 2)]);
  const format = new Intl.DateTimeFormat('de', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  expect(ticks.map(tick => tick.label)).to.deep.equal(ticks.map(tick => format.format(tick.value)));
});
