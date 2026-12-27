import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { offsetReader } from '../../../internal/zoned-calendar-day.js';
import { calendarTicks, resolveChartTimeZone } from './lite-chart-calendar-ticks.js';

it('keeps bounded, ordered ticks on UTC calendar boundaries within the domain', async () => {
  await fc.assert(fc.property(fc.integer({ min: -2e8, max: 2e8 }), fc.integer({ min: 0, max: 10_000 }),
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

const zones = ['America/New_York', 'Europe/Berlin', 'Asia/Beirut', 'Asia/Kolkata', 'Asia/Kathmandu', 'Australia/Lord_Howe', 'Pacific/Apia'];

it('starts every zoned tick exactly where its wall-clock hour, day or month begins, across transitions', async () => {
  await fc.assert(fc.property(fc.integer({ min: 0, max: 5e5 }), fc.integer({ min: 0, max: 10_000 }),
    fc.integer({ min: 1, max: 20 }), fc.constantFrom('hour', 'day', 'month') as fc.Arbitrary<'hour' | 'day' | 'month'>,
    fc.constantFrom(...zones), (startHour, hours, limit, unit, zone) => {
      const min = startHour * 3_600_000 + 17 * 60_000;
      const max = min + hours * 3_600_000;
      const offset = offsetReader(zone);
      const wall = (time: number) => new Date(time + offset(time));
      const index = (date: Date) => unit === 'hour' ? Math.floor(date.getTime() / 3_600_000)
        : unit === 'day' ? Math.floor(date.getTime() / 86_400_000) : date.getUTCFullYear() * 12 + date.getUTCMonth();
      const ticks = calendarTicks(min, max, unit, limit, 'en', zone);
      expect(ticks.length, 'tick count').to.be.at.most(limit);
      let previous = -Infinity;
      for (const { value } of ticks) {
        expect(value, 'tick within domain').to.be.within(min, max).and.greaterThan(previous);
        expect(index(wall(value - 1)), 'unit starts at the tick').to.be.lessThan(index(wall(value)));
        previous = value;
      }
    }), propertyRuns());
});

it('places zoned day ticks on local midnights through a daylight-saving change and labels them in that zone', () => {
  const ticks = calendarTicks(Date.UTC(2024, 2, 9, 5), Date.UTC(2024, 2, 11, 4), 'day', 10, 'en', 'America/New_York');
  expect(ticks.map(tick => tick.value)).to.deep.equal([Date.UTC(2024, 2, 9, 5), Date.UTC(2024, 2, 10, 5), Date.UTC(2024, 2, 11, 4)]);
  const format = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
  expect(ticks.map(tick => tick.label)).to.deep.equal(ticks.map(tick => format.format(tick.value)));
});

it('starts a day whose midnight is skipped at the transition instant', () => {
  // Beirut moved from UTC+2 to UTC+3 at local midnight on 31 March 2024; that day began at 01:00.
  const ticks = calendarTicks(Date.UTC(2024, 2, 29, 22), Date.UTC(2024, 2, 31, 21), 'day', 10, 'en', 'Asia/Beirut');
  expect(ticks.map(tick => tick.value)).to.deep.equal([Date.UTC(2024, 2, 29, 22), Date.UTC(2024, 2, 30, 22), Date.UTC(2024, 2, 31, 21)]);
});

it('labels a repeated wall-clock hour once at its first occurrence and keeps elapsed hours ordered', () => {
  const ticks = calendarTicks(Date.UTC(2024, 9, 27, 0), Date.UTC(2024, 9, 27, 2), 'hour', 10, 'en', 'Europe/Berlin');
  // 02:00 CEST (00:00Z), 02:00 CET would repeat at 01:00Z, then 03:00 CET (02:00Z).
  expect(ticks.map(tick => tick.value)).to.deep.equal([Date.UTC(2024, 9, 27, 0), Date.UTC(2024, 9, 27, 2)]);
});

it('keeps half-hour offsets on their own hour boundaries', () => {
  const ticks = calendarTicks(Date.UTC(2024, 0, 1, 0), Date.UTC(2024, 0, 1, 3), 'hour', 10, 'en', 'Asia/Kolkata');
  expect(ticks.map(tick => tick.value)).to.deep.equal([Date.UTC(2024, 0, 1, 0, 30), Date.UTC(2024, 0, 1, 1, 30), Date.UTC(2024, 0, 1, 2, 30)]);
});

it('resolves blank, local, canonical and unsupported zone names', () => {
  expect(resolveChartTimeZone(undefined)).to.equal('UTC');
  expect(resolveChartTimeZone('  ')).to.equal('UTC');
  expect(resolveChartTimeZone('Not/A_Zone')).to.equal('UTC');
  expect(resolveChartTimeZone('local')).to.equal(new Intl.DateTimeFormat().resolvedOptions().timeZone);
  expect(resolveChartTimeZone('asia/beirut')).to.equal('Asia/Beirut');
});

it('collapses wall-clock hours inside a skipped day onto the transition instant', () => {
  // Apia skipped 30 December 2011 entirely: 23:59:59 on the 29th (UTC-10) was followed by 00:00 on
  // the 31st (UTC+14), at 10:00Z. Every hour of the skipped day resolves to that one instant.
  const transition = Date.UTC(2011, 11, 30, 10);
  const ticks = calendarTicks(transition - 2 * 3_600_000, transition + 2 * 3_600_000, 'hour', 100, 'en', 'Pacific/Apia');
  expect(ticks.map(tick => tick.value)).to.deep.equal([transition - 2 * 3_600_000, transition - 3_600_000, transition,
    transition + 3_600_000, transition + 2 * 3_600_000]);
});

it('falls back to UTC boundaries for an unsupported zone and returns none past the representable range', () => {
  const ticks = calendarTicks(Date.UTC(2024, 0, 1), Date.UTC(2024, 0, 3), 'day', 10, 'en', 'Not/A_Zone');
  expect(ticks.map(tick => tick.value)).to.deep.equal([Date.UTC(2024, 0, 1), Date.UTC(2024, 0, 2), Date.UTC(2024, 0, 3)]);
  // The last representable instant read on Tokyo's wall clock lies beyond the Date range.
  expect(calendarTicks(8.64e15 - 3_600_000, 8.64e15, 'hour', 10, 'en', 'Asia/Tokyo')).to.deep.equal([]);
});
