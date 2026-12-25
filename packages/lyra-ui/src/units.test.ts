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
});
