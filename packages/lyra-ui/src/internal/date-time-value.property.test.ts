import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { readDateTime } from './date-time-value.js';

it('retains the exact instant while projecting civil dates and clocks across zones', async () => {
  await fc.assert(fc.property(fc.integer({ min: 0, max: 2_000_000_000 }), fc.constantFrom('Europe/Paris', 'Pacific/Apia', 'Australia/Lord_Howe'),
    (seconds, zone) => {
      const instant = new Date(seconds * 1000).toISOString();
      const resolved = readDateTime(instant, zone)!;
      expect(resolved.value).to.equal(instant);
      const wall = readDateTime(resolved.date + 'T' + resolved.time, zone)!;
      expect(wall.milliseconds).to.be.at.most(seconds * 1000);
      expect([wall.date, wall.time]).to.deep.equal([resolved.date, resolved.time]);
    }), propertyRuns());
});

it('rejects gaps, skipped dates and malformed offsets, and preserves both explicit fold occurrences', () => {
  expect(readDateTime('2024-03-10T02:30', 'America/New_York')).to.equal(undefined);
  expect(readDateTime('2011-12-30T12:00', 'Pacific/Apia')).to.equal(undefined);
  expect(readDateTime('2024-11-03T01:30', 'America/New_York')?.value).to.equal('2024-11-03T05:30:00.000Z');
  expect(readDateTime('2024-11-03T01:30-05:00', 'America/New_York')?.value).to.equal('2024-11-03T06:30:00.000Z');
  for (const input of ['2025-02-29T12:00', '2024-02-29T24:00', '2024-02-29T12:00+35:00']) {
    expect(readDateTime(input, 'UTC')).to.equal(undefined);
  }
  expect(readDateTime('2024-02-29T12:00', 'Unknown/Zone')).to.equal(undefined);
});

it('reads an unzoned instant on the browser wall clock, whatever the machine zone', async () => {
  const pad = (n: number, width = 2) => String(n).padStart(width, '0');
  await fc.assert(fc.property(fc.integer({ min: 0, max: 2_000_000_000 }), seconds => {
    const at = new Date(seconds * 1000);
    const resolved = readDateTime(at.toISOString(), '')!;
    expect(resolved.date).to.equal(`${pad(at.getFullYear(), 4)}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`);
    expect(resolved.time.slice(0, 5)).to.equal(`${pad(at.getHours())}:${pad(at.getMinutes())}`);
    expect(readDateTime(resolved.value, '')!.milliseconds).to.equal(resolved.milliseconds);
  }), propertyRuns());
});

it('preserves local seconds and milliseconds when projecting historic and offset instants', () => {
  for (const input of ['1880-01-02T08:00:00.250Z', '2025-01-02T09:30+05:00', '0042-03-01T00:01Z']) {
    const at = new Date(input);
    const projected = new Date(readDateTime(input, '')!.milliseconds);
    expect([projected.getUTCFullYear(), projected.getUTCMonth(), projected.getUTCDate(),
      projected.getUTCHours(), projected.getUTCMinutes(), projected.getUTCSeconds(), projected.getUTCMilliseconds()])
      .to.deep.equal([at.getFullYear(), at.getMonth(), at.getDate(),
        at.getHours(), at.getMinutes(), at.getSeconds(), at.getMilliseconds()]);
  }
});

it('rejects year 0000 and 9999 UTC crossovers that would emit 6-digit-year ISO strings', () => {
  expect(readDateTime('0000-01-01T00:30', 'Asia/Tokyo')).to.equal(undefined);
  expect(readDateTime('0000-01-01T00:30+09:00', 'Asia/Tokyo')).to.equal(undefined);
  expect(readDateTime('9999-12-31T23:30', 'America/New_York')).to.equal(undefined);
  expect(readDateTime('9999-12-31T23:30-05:00', 'America/New_York')).to.equal(undefined);

  const start = readDateTime('0000-01-01T12:00', 'Asia/Tokyo');
  expect(start?.value.length).to.equal(24);
  expect(readDateTime(start!.value, 'Asia/Tokyo')?.milliseconds).to.equal(start!.milliseconds);

  const end = readDateTime('9999-12-31T12:00', 'America/New_York');
  expect(end?.value.length).to.equal(24);
  expect(readDateTime(end!.value, 'America/New_York')?.milliseconds).to.equal(end!.milliseconds);
});

it('reads nothing when the zone moves an instant past the last four-digit year', () => {
  expect(readDateTime('9999-12-31T23:30:00Z', 'Asia/Tokyo')).to.equal(undefined);
});
