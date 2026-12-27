import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { buildCsv, csvRow, escapeCsvField, escapeDelimitedField, formatCsvNumber } from './csv.js';

describe('csv properties', () => {
  it('a text field never starts with a formula sigil unquoted and quoting is balanced', async () => {
    await fc.assert(
      fc.property(fc.string(), (value) => {
        const out = escapeCsvField(value);
        const bare = out.startsWith('"') ? out.slice(1, -1).replace(/""/g, '"') : out;
        expect(/^[\s\u0000=+\-@＝＋－＠]/u.test(bare) && !bare.startsWith("'")).to.equal(false);
        if (!out.startsWith('"')) expect(/[",\r\n]/.test(out)).to.equal(false);
      }),
      propertyRuns(),
    );
  });
  it('csvRow joins escaped fields and buildCsv rows match it', async () => {
    await fc.assert(
      fc.property(fc.array(fc.string({ maxLength: 8 }), { minLength: 1, maxLength: 5 }), (values) => {
        expect(csvRow(values)).to.equal(values.map((v) => escapeCsvField(v)).join(','));
        const columns = values.map((_, i) => ({ key: String(i), label: 'h' + i }));
        const row = Object.fromEntries(values.map((v, i) => [String(i), v]));
        expect(buildCsv([row], columns).endsWith('\r\n' + csvRow(values))).to.equal(true);
      }),
      propertyRuns(),
    );
  });
  it('a decimal-comma number round-trips, never groups, and stays an unguarded numeric cell', async () => {
    await fc.assert(
      fc.property(fc.double({ noNaN: true, noDefaultInfinity: true }), (value) => {
        const point = formatCsvNumber(value, '.');
        expect(point).to.equal(String(value));
        const comma = formatCsvNumber(value, ',');
        expect(/^-?\d+(,\d+)?(e[+-]\d+)?$/.test(comma), comma).to.equal(true);
        expect(Number(comma.replace(',', '.')) === value, comma).to.equal(true);
        expect(escapeDelimitedField(value, { delimiter: ';', decimal: ',' })).to.equal(comma);
        expect(escapeDelimitedField(value, { delimiter: ',', decimal: ',' }))
          .to.equal(comma.includes(',') ? `"${comma}"` : comma);
      }),
      propertyRuns(),
    );
  });
});
