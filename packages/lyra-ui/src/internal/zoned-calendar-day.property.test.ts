import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { instantToZonedDate, zonedDateToInstant } from './zoned-calendar-day.js';

it('contains the original instant and changes calendar day immediately outside both bounds', () => {
  fc.assert(fc.property(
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
