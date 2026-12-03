import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { readDateTime } from './date-time-value.js';

it('retains the exact instant while projecting civil dates and clocks across zones', () => {
  fc.assert(fc.property(fc.integer({ min: 0, max: 2_000_000_000 }), fc.constantFrom('Europe/Paris', 'Pacific/Apia', 'Australia/Lord_Howe'),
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

it('reads an unzoned instant on the browser wall clock, whatever the machine zone', () => {
  const pad = (n: number, width = 2) => String(n).padStart(width, '0');
  fc.assert(fc.property(fc.integer({ min: 0, max: 2_000_000_000 }), seconds => {
    const at = new Date(seconds * 1000);
    const resolved = readDateTime(at.toISOString(), '')!;
    expect(resolved.date).to.equal(`${pad(at.getFullYear(), 4)}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`);
    expect(resolved.time.slice(0, 5)).to.equal(`${pad(at.getHours())}:${pad(at.getMinutes())}`);
    expect(readDateTime(resolved.value, '')!.milliseconds).to.equal(resolved.milliseconds);
  }), propertyRuns());
});

it('projects unzoned Z and offset instants by the browser offset, not as UTC wall times', () => {
  const original = Date.prototype.getTimezoneOffset;
  Date.prototype.getTimezoneOffset = function () { return -120; };
  try {
    expect(readDateTime('2025-01-02T09:30:00Z', '')?.value).to.equal('2025-01-02T11:30');
    expect(readDateTime('2025-01-02T09:30+05:00', '')?.value).to.equal('2025-01-02T06:30');
    expect(readDateTime('2025-01-02T23:30:00.250Z', '')?.value).to.equal('2025-01-03T01:30:00.250');
    expect(readDateTime('2025-01-02T11:30', '')?.milliseconds)
      .to.equal(readDateTime('2025-01-02T09:30:00Z', '')?.milliseconds);
  } finally {
    Date.prototype.getTimezoneOffset = original;
  }
});
