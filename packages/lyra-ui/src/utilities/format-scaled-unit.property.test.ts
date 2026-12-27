import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { formatScaledUnit } from './format.js';

it('retains exact integer payloads when the source adds an SI prefix worth of trailing zeros', async () => {
  const prefixes = ['', 'k', 'M', 'G', 'T'] as const;
  await fc.assert(fc.property(fc.bigInt({ min: -(10n ** 28n), max: 10n ** 28n }), fc.integer({ min: 0, max: 4 }), (payload, rung) => {
    const prefix = prefixes[rung]!;
    const scaled = payload * 1000n ** BigInt(rung);
    expect(formatScaledUnit(scaled, { locale: 'de', unit: 'W', minPrefix: prefix, maxPrefix: prefix }))
      .to.equal(payload.toLocaleString('de') + '\u202f' + prefix + 'W');
  }), propertyRuns());
});
