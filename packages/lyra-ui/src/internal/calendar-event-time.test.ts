import { expect } from '@open-wc/testing';
import { eventLocalIsoDay, parseEventTime, wallOf, zoneOffsetReader } from './calendar-event-time.js';
import { snapshotPublicCollection } from './collection-snapshot.js';

const MAX_VALID_DATE_MS = 8_640_000_000_000_000;

describe('calendar-event-time boundaries and Date snapshots', () => {
  it('parses native Dates and readonly Date proxy snapshots without invoking caller methods', () => {
    const utc = zoneOffsetReader('UTC');
    const source = new Date(Date.UTC(2026, 5, 15, 12, 30));
    const snapshot = snapshotPublicCollection(source) as Date;

    expect(parseEventTime(source, utc)).to.deep.equal({ kind: 'instant', instant: source.getTime() });
    expect(parseEventTime(snapshot, utc)).to.deep.equal({ kind: 'instant', instant: source.getTime() });

    const localNoon = new Date(2026, 5, 15, 12, 0, 0);
    const localSnapshot = snapshotPublicCollection(localNoon) as Date;
    expect(eventLocalIsoDay(localSnapshot)).to.equal('2026-06-15');

    let called = 0;
    const spoof = { getTime() { called += 1; return 0; } };
    expect(parseEventTime(spoof, utc)).to.equal(undefined);
    expect(called).to.equal(0);
  });

  it('bounds numeric instants to the valid ECMAScript Date range', () => {
    const utc = zoneOffsetReader('UTC');
    expect(parseEventTime(MAX_VALID_DATE_MS, utc)).to.deep.equal({ kind: 'instant', instant: MAX_VALID_DATE_MS });
    expect(parseEventTime(-MAX_VALID_DATE_MS, utc)).to.deep.equal({ kind: 'instant', instant: -MAX_VALID_DATE_MS });
    for (const outOfRange of [
      MAX_VALID_DATE_MS + 1,
      -(MAX_VALID_DATE_MS + 1),
      1e20,
      -1e20,
      Number.MAX_VALUE,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.NaN,
    ]) {
      expect(parseEventTime(outOfRange, utc), String(outOfRange)).to.equal(undefined);
    }
  });

  it('never propagates NaN from localOffset, zoneOffsetReader, or wallOf', () => {
    const local = zoneOffsetReader('');
    const ny = zoneOffsetReader('America/New_York');
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, MAX_VALID_DATE_MS + 1, 1e20]) {
      expect(Number.isFinite(local(bad)), `local(${bad})`).to.equal(true);
      expect(Number.isFinite(ny(bad)), `ny(${bad})`).to.equal(true);
      expect(Number.isFinite(wallOf(bad, local)), `wallOf(${bad}, local)`).to.equal(true);
      expect(Number.isFinite(wallOf(bad, ny)), `wallOf(${bad}, ny)`).to.equal(true);
    }
    const instant = Date.UTC(2026, 5, 15, 12);
    expect(wallOf(instant, () => Number.NaN)).to.equal(instant);
    expect(wallOf(instant, () => Number.POSITIVE_INFINITY)).to.equal(instant);
    expect(wallOf(instant, () => { throw new Error('bad offset'); })).to.equal(instant);
    expect(wallOf(Number.MAX_VALUE, () => Number.MAX_VALUE)).to.equal(Number.MAX_VALUE);
  });
});

it('falls back to local time when a named zone stops formatting an instant', () => {
  const read = zoneOffsetReader('Europe/Paris');
  const instant = Date.UTC(1891, 0, 2, 3);
  const local = zoneOffsetReader('')(instant);
  const original = Intl.DateTimeFormat.prototype.formatToParts;
  for (const broken of [() => [], () => { throw new RangeError('unavailable'); }]) {
    Intl.DateTimeFormat.prototype.formatToParts = broken as typeof original;
    try {
      expect(read(instant)).to.equal(local);
    } finally {
      Intl.DateTimeFormat.prototype.formatToParts = original;
    }
  }
});
