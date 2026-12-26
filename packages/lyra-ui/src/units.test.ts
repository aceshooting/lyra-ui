import { expect } from '@open-wc/testing';
import { UNIT_CODES, resolveUnitNames } from './units.js';

/** Runs with other locale data: browsers ship different versions of it. */
function withParts(parts: readonly Intl.NumberFormatPart[], run: () => void): void {
  const native = Intl.NumberFormat.prototype.formatToParts;
  Intl.NumberFormat.prototype.formatToParts = () => [...parts];
  try { run(); } finally { Intl.NumberFormat.prototype.formatToParts = native; }
}

describe('unit names', () => {
  it('names every unit of the catalog', () => {
    const rows = resolveUnitNames(UNIT_CODES, 'en');
    expect(rows.length).to.equal(UNIT_CODES.length);
    expect(rows.find(row => row.code === 'kilometer')).to.include({ label: 'kilometer', symbol: 'km' });
  });

  for (const [name, locale, parts, expected] of [
    ['joins a unit written in two parts before the number', 'en-AU',
      [{ type: 'unit', value: 'square' }, { type: 'literal', value: ' ' }, { type: 'unit', value: 'metre' }, { type: 'literal', value: ' ' }, { type: 'integer', value: '1' }], 'square metre'],
    ['falls back to the code when the data has no unit text', 'en-NZ', [{ type: 'integer', value: '1' }], 'meter'],
  ] as const) {
    it(name, () => {
      withParts(parts, () => { expect(resolveUnitNames(['meter'], locale)[0]).to.include({ label: expected, symbol: expected }); });
    });
  }

  it('evicts only the oldest unit-name entries instead of flushing the entire cache past capacity', () => {
    const native = Intl.NumberFormat.prototype.formatToParts;
    let calls = 0;
    Intl.NumberFormat.prototype.formatToParts = function (this: Intl.NumberFormat, value?: number | bigint) {
      calls += 1;
      return native.call(this, value);
    };
    try {
      const customUnits = Array.from({ length: 1_050 }, (_, index) => `custom-lru-unit-${index}`);
      resolveUnitNames(customUnits.slice(0, 500), 'en');
      resolveUnitNames(customUnits.slice(500, 1_024), 'en');
      // Touch a hot entry before crossing the 1,024-entry bound so LRU retains it.
      resolveUnitNames([customUnits[0]!], 'en');
      resolveUnitNames(customUnits.slice(1_024), 'en');

      calls = 0;
      resolveUnitNames([customUnits[0]!, customUnits[1_049]!], 'en');
      expect(calls, 'hot and recent unit entries stay cached without a flush-all cliff').to.equal(0);
    } finally {
      Intl.NumberFormat.prototype.formatToParts = native;
    }
  });
});
