import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import {
  DAY_MS,
  MINUTE_MS,
  dayOfWeek,
  dayToIso,
  isoToDay,
  parseEventTime,
  wallOf,
  wallToInstant,
  zoneOffsetReader,
  type ZoneOffset,
} from './calendar-event-time.js';

const ZONES = ['UTC', 'America/New_York', 'Europe/Berlin', 'Australia/Lord_Howe', 'Asia/Kolkata', 'Pacific/Apia'];
// 1990-01-01 .. 2040-01-01: inside every engine's tz database coverage.
const instants = fc.integer({ min: 631_152_000_000, max: 2_208_988_800_000 });

describe('calendar-event-time properties', () => {
  it('maps an instant to its wall time and back for every zone', async () => {
    await fc.assert(fc.property(fc.constantFrom(...ZONES), instants, (zone, instant) => {
      const offset = zoneOffsetReader(zone);
      const wall = wallOf(instant, offset);
      const back = wallToInstant(wall, offset);
      // A repeated wall time resolves to its earlier instant, which shows the same wall time.
      expect(wallOf(back, offset)).to.equal(wall);
      expect(back <= instant).to.equal(true);
    }), propertyRuns());
  });

  it('resolves every wall time to an instant at or after it on the zone clock', async () => {
    await fc.assert(fc.property(fc.constantFrom(...ZONES), instants, (zone, wall) => {
      const offset: ZoneOffset = zoneOffsetReader(zone);
      const instant = wallToInstant(wall, offset);
      const shown = wallOf(instant, offset);
      // Either the exact wall time, or (inside a skipped gap) the first later one, at most a day on.
      expect(shown >= wall && shown - wall <= DAY_MS).to.equal(true);
    }), propertyRuns());
  });

  it('never maps a later wall time to an earlier instant', async () => {
    await fc.assert(fc.property(fc.constantFrom(...ZONES), instants, instants, (zone, a, b) => {
      const offset = zoneOffsetReader(zone);
      const [low, high] = a <= b ? [a, b] : [b, a];
      expect(wallToInstant(low, offset) <= wallToInstant(high, offset)).to.equal(true);
    }), propertyRuns());
    // Dense sampling around the gaps, where the property is easiest to break.
    for (const [zone, wall] of [['America/New_York', Date.UTC(2026, 2, 8, 1)], ['Pacific/Apia', Date.UTC(2011, 11, 29, 20)]] as const) {
      const offset = zoneOffsetReader(zone);
      let previous = -Infinity;
      for (let step = 0; step <= 48 * 6; step += 1) {
        const instant = wallToInstant(wall + step * 10 * MINUTE_MS, offset);
        expect(instant >= previous, `${zone} +${step * 10}min`).to.equal(true);
        previous = instant;
      }
    }
  });

  it('round-trips civil days through ISO strings with the right weekday', async () => {
    await fc.assert(fc.property(fc.integer({ min: -719_528, max: 2_932_896 }), (day) => {
      const iso = dayToIso(day);
      expect(isoToDay(iso)).to.equal(day);
      const date = new Date(day * DAY_MS);
      expect(dayOfWeek(day)).to.equal(date.getUTCDay());
    }), propertyRuns());
  });

  it('reads a Z date-time string as the same instant as its epoch number', async () => {
    await fc.assert(fc.property(instants, fc.constantFrom(...ZONES), (instant, zone) => {
      const offset = zoneOffsetReader(zone);
      const rounded = Math.floor(instant / MINUTE_MS) * MINUTE_MS;
      const text = new Date(rounded).toISOString();
      expect(parseEventTime(text, offset)).to.deep.equal({ kind: 'instant', instant: rounded });
      expect(parseEventTime(rounded, offset)).to.deep.equal({ kind: 'instant', instant: rounded });
    }), propertyRuns());
  });
});

describe('calendar-event-time examples', () => {
  it('resolves the New York spring-forward gap forward and the fall-back overlap earlier', () => {
    const offset = zoneOffsetReader('America/New_York');
    // 2026-03-08 02:30 does not exist; it resolves to the first later instant, 03:00 EDT (07:00Z).
    const gap = parseEventTime('2026-03-08T02:30', offset);
    expect(gap).to.deep.equal({ kind: 'instant', instant: Date.UTC(2026, 2, 8, 7) });
    // 2026-11-01 01:30 happens twice; the earlier is 01:30 EDT (05:30Z).
    const overlap = parseEventTime('2026-11-01T01:30', offset);
    expect(overlap).to.deep.equal({ kind: 'instant', instant: Date.UTC(2026, 10, 1, 5, 30) });
  });

  it('resolves a wall time on Samoa’s skipped 2011-12-30 to the start of 2011-12-31', () => {
    const offset = zoneOffsetReader('Pacific/Apia');
    expect(wallToInstant(Date.UTC(2011, 11, 30, 12), offset)).to.equal(Date.UTC(2011, 11, 30, 10));
    expect(wallOf(Date.UTC(2011, 11, 30, 10), offset)).to.equal(Date.UTC(2011, 11, 31));
  });

  it('honours explicit offsets and rejects malformed values', () => {
    const offset = zoneOffsetReader('UTC');
    expect(parseEventTime('2026-01-01T10:00+02:00', offset)).to.deep.equal({ kind: 'instant', instant: Date.UTC(2026, 0, 1, 8) });
    expect(parseEventTime('2026-01-01', offset)).to.deep.equal({ kind: 'day', day: isoToDay('2026-01-01') });
    for (const bad of ['2026-01-01T25:00', '2026-13-01T10:00', '2026-01-01T10:60', 'tomorrow', Number.NaN, null, true, new Date(Number.NaN)]) {
      expect(parseEventTime(bad, offset), String(bad)).to.equal(undefined);
    }
  });

  it('falls back to the local zone for an unknown zone name', () => {
    const local = zoneOffsetReader('');
    const unknown = zoneOffsetReader('Not/AZone');
    const instant = Date.UTC(2026, 5, 1, 12);
    expect(unknown(instant)).to.equal(local(instant));
  });
});
