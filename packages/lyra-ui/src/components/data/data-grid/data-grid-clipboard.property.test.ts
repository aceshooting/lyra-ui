import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { parseTsv, serializeTsv } from './data-grid-clipboard.js';

const field = fc.string({ maxLength: 8, unit: fc.constantFrom('a', 'b', ' ', '\t', '\n', '\r', '"', '=', 'é') });
const matrix = fc
  .array(fc.array(field, { minLength: 1, maxLength: 5 }), { maxLength: 6 })
  // One trailing line break terminates the clipboard's last row, so a final lone empty field is
  // indistinguishable from no row at all -- the same ambiguity spreadsheets have.
  .filter((rows) => rows.length === 0 || !(rows[rows.length - 1]!.length === 1 && rows[rows.length - 1]![0] === ''));

describe('data grid clipboard properties', () => {
  it('parses serialized TSV back to the same matrix', async () => {
    await fc.assert(fc.property(matrix, (rows) => {
      expect(parseTsv(serializeTsv(rows))).to.deep.equal(rows);
    }), propertyRuns());
  });

  it('accepts a trailing row terminator', async () => {
    await fc.assert(fc.property(matrix.filter((rows) => rows.length > 0), (rows) => {
      expect(parseTsv(`${serializeTsv(rows)}\r\n`)).to.deep.equal(rows);
    }), propertyRuns());
  });
});
