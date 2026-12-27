import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { calendarAnchor, instantToZonedDate, offsetReader, zonedDateToInstant } from './zoned-calendar-day.js';

it('contains the original instant and changes calendar day immediately outside both bounds', async () => {
  await fc.assert(fc.property(
    fc.integer({ min: 0, max: 2_000_000_000 }),
    fc.constantFrom('Europe/Paris', 'Pacific/Apia', 'Australia/Lord_Howe', 'Europe/Dublin', 'America/New_York'),
    (seconds, zone) => {
      const instant = new Date(seconds * 1000);
      const iso = instantToZonedDate(instant, zone)!;
      const from = zonedDateToInstant(iso, zone)!.getTime();
      const to = zonedDateToInstant(iso, zone, 'end')!.getTime();
      expect(instant.getTime()).to.be.within(from, to);
      expect(instantToZonedDate(new Date(from), zone)).to.equal(iso);
      expect(instantToZonedDate(new Date(to), zone)).to.equal(iso);
      expect(instantToZonedDate(new Date(from - 1), zone)).not.to.equal(iso);
      expect(instantToZonedDate(new Date(to + 1), zone)).not.to.equal(iso);
    },
  ), propertyRuns());
});

/** The offset read straight from the platform, without any memory. */
function freshOffset(zone: string, instant: number): number {
  const parts = new Intl.DateTimeFormat('en-u-nu-latn', {
    timeZone: zone, hourCycle: 'h23', era: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(instant);
  const field = (type: string) => Number(parts.find(part => part.type === type)!.value);
  const wall = Date.UTC(field('year'), field('month') - 1, field('day'), field('hour'), field('minute'), field('second'));
  return wall - Math.floor(instant / 1000) * 1000;
}

const CLOCK_CHANGES: readonly (readonly [zone: string, instant: string])[] = [
  ['Europe/Paris', '2026-03-29T01:00:00Z'],
  ['America/New_York', '2026-11-01T06:00:00Z'],
  // Half an hour, a quarter hour, a skipped calendar day, and one that is not on a whole minute.
  ['Australia/Lord_Howe', '2026-04-04T15:00:00Z'],
  ['Asia/Kathmandu', '1985-12-31T18:30:00Z'],
  ['Pacific/Apia', '2011-12-30T10:00:00Z'],
  ['Africa/Monrovia', '1972-01-07T00:44:30Z'],
];

it('reads the same offset as the platform on both sides of every kind of clock change', async () => {
  await fc.assert(fc.property(fc.constantFrom(...CLOCK_CHANGES), fc.integer({ min: -172_800, max: 172_800 }), ([zone, change], seconds) => {
    const instant = Date.parse(change) + seconds * 1000;
    expect(offsetReader(zone)(instant)).to.equal(freshOffset(zone, instant));
  }), propertyRuns());
  for (const [zone, change] of CLOCK_CHANGES) {
    const at = Date.parse(change), read = offsetReader(zone);
    for (const instant of [at - 1, at, at + 1]) expect(read(instant), `${zone} ${instant - at}`).to.equal(freshOffset(zone, instant));
    expect(read(at - 1), zone).not.to.equal(read(at));
  }
});

it('formats only a few instants for thousands of reads within the same weeks', () => {
  const original = Intl.DateTimeFormat.prototype.formatToParts;
  let formatted = 0;
  Intl.DateTimeFormat.prototype.formatToParts = function (...args) { formatted += 1; return original.apply(this, args); };
  try {
    const start = Date.UTC(2031, 5, 1);
    for (let item = 0; item < 5000; item++) offsetReader('America/Halifax')(start + item * 480_000);
  } finally {
    Intl.DateTimeFormat.prototype.formatToParts = original;
  }
  // 5,000 instants over four weeks touch 56 half days and one boundary more.
  expect(formatted).to.be.at.most(58);
});

it('still refuses an instant outside the supported dates', () => {
  const read = offsetReader('Europe/Paris');
  expect(() => read(Number.NaN)).to.throw(RangeError);
  expect(() => read(8.64e15 + 1)).to.throw(RangeError);
  expect(Number.isFinite(read(8.64e15))).to.equal(true);
});

it('returns an instant it cannot place in the zone unchanged', () => {
  const invalid = new Date(Number.NaN);
  expect(calendarAnchor(invalid, 'Europe/Paris') === invalid).to.equal(true);
});

it('reads zones without an offset, and stays right after more half days than it remembers', function () {
  this.timeout(20_000);
  expect(instantToZonedDate(new Date(0), 'UTC')).to.equal('1970-01-01');
  const read = offsetReader('Africa/Tunis');
  const hour = 3_600_000;
  for (let day = 0; day < 17_000; day += 1) read(day * 24 * hour);
  expect([read(0), read(16_999 * 24 * hour), read(0)]).to.deep.equal([hour, hour, hour]);
});
