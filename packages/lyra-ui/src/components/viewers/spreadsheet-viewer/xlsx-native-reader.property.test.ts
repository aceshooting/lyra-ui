import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import {
  columnIndexFromLetters,
  columnLettersFromIndex,
  excelSerialToDate,
  parseCellReference,
  readXlsxWorkbook,
  resolvePartTarget,
  unescapeOoxmlText,
} from './xlsx-native-reader.js';
import { isDateFormatCode } from './number-format-code.js';
import { buildWorkbook, inlineRow, NATIVE_XLSX_DEPS } from './fixtures/native-xlsx-fixture.js';

const column = fc.integer({ min: 0, max: 16_383 });
const DAY_MS = 86_400_000;

describe('xlsx native reader properties', () => {
  it('round-trips column letters and A1 references within sheet bounds', async () => {
    await fc.assert(fc.property(column, fc.integer({ min: 0, max: 1_048_575 }), fc.boolean(), (col, row, absolute) => {
      const letters = columnLettersFromIndex(col);
      expect(columnIndexFromLetters(letters)).to.equal(col);
      expect(columnIndexFromLetters(letters.toLowerCase())).to.equal(col);
      const reference = absolute ? `$${letters}$${row + 1}` : `${letters}${row + 1}`;
      expect(parseCellReference(reference)).to.deep.equal({ row, col });
    }), propertyRuns());
  });

  it('refuses references past the last row or column', async () => {
    await fc.assert(fc.property(fc.integer({ min: 16_384, max: 18_277 }), fc.integer({ min: 1_048_577, max: 9_999_999 }), (col, row) => {
      expect(parseCellReference(`${columnLettersFromIndex(col)}1`)).to.equal(null);
      expect(parseCellReference(`A${row}`)).to.equal(null);
    }), propertyRuns());
  });

  it('advances one calendar day per whole serial and offsets the 1904 system by 1,462 days', async () => {
    await fc.assert(fc.property(fc.integer({ min: 61, max: 2_958_000 }), fc.double({ min: 0, max: 0.999, noNaN: true }), (whole, fraction) => {
      const day = excelSerialToDate(whole)!.getTime();
      expect(excelSerialToDate(whole + 1)!.getTime() - day).to.equal(DAY_MS);
      expect(excelSerialToDate(whole + fraction)!.getTime() - day).to.equal(Math.round((whole + fraction) * DAY_MS) - whole * DAY_MS);
      expect(excelSerialToDate(whole - 1_462, true)?.getTime() ?? null).to.equal(whole >= 1_462 ? day : null);
    }), propertyRuns());
  });

  it('has no date outside the addressable serial range', async () => {
    await fc.assert(fc.property(fc.oneof(fc.double({ max: -Number.MIN_VALUE, noNaN: true }), fc.double({ min: 2_958_466, noNaN: true })), (serial) => {
      expect(excelSerialToDate(serial)).to.equal(null);
    }), propertyRuns());
  });

  it('treats quoted, escaped and bracketed text as literal and date tokens as dates', async () => {
    const letters = fc.array(fc.constantFrom('d', 'm', 'y', 'h', 's', 'D', 'Y', 'a', 'x', ' ', '.'), { minLength: 1, maxLength: 12 }).map((parts) => parts.join(''));
    const numeric = fc.constantFrom('0', '0.00', '#,##0', '0%', '0.00E+00', '@', 'General');
    await fc.assert(fc.property(letters, numeric, fc.constantFrom('Red', '$-409', '>=100', 'Color10'), (text, number, bracket) => {
      expect(isDateFormatCode(`"${text}" ${number}`), 'quoted literal').to.equal(false);
      expect(isDateFormatCode(`${[...text].map((character) => `\\${character}`).join('')}${number}`), 'escaped literal').to.equal(false);
      expect(isDateFormatCode(`[${bracket}]${number}`), 'bracketed modifier').to.equal(false);
      expect(isDateFormatCode(`[${bracket}]"${text}" yyyy-mm-dd`), 'date tokens').to.equal(true);
      expect(isDateFormatCode('[h]:mm:ss'), 'elapsed time').to.equal(true);
    }), propertyRuns());
  });

  it('resolves relationship targets to clean archive paths or none', async () => {
    const segment = fc.constantFrom('xl', 'worksheets', '..', '.', '', 'sheet1.xml', '_rels', 'a b');
    const path = fc.array(segment, { maxLength: 8 }).map((parts) => parts.join('/'));
    await fc.assert(fc.property(path, fc.boolean(), path, (source, absolute, target) => {
      const resolved = resolvePartTarget(source, absolute ? `/${target}` : target);
      if (resolved === null) return;
      expect(resolved.startsWith('/')).to.equal(false);
      expect(resolved.split('/').some((part) => part === '' || part === '.' || part === '..')).to.equal(false);
    }), propertyRuns());
  });

  it('decodes every escaped UTF-16 code unit back to the original text', async () => {
    await fc.assert(fc.property(fc.string({ maxLength: 40 }), (text) => {
      const escaped = [...text].flatMap((character) => [...Array(character.length).keys()].map((index) => character.charCodeAt(index)))
        .map((code) => `_x${code.toString(16).padStart(4, '0').toUpperCase()}_`).join('');
      expect(unescapeOoxmlText(escaped)).to.equal(text);
    }), propertyRuns());
  });

  it('round-trips generated string, number and boolean grids through a workbook archive', async () => {
    const text = fc.array(fc.constantFrom('a', 'Z', ' ', '<', '&', '"', '\'', 'é', '中', '✓', '9'), { maxLength: 12 }).map((parts) => parts.join(''));
    const value = fc.oneof(text, fc.double({ noNaN: true, noDefaultInfinity: true }).map((number) => number + 0), fc.boolean());
    const grid = fc.array(fc.array(value, { minLength: 1, maxLength: 8 }), { minLength: 1, maxLength: 12 });
    await fc.assert(fc.asyncProperty(grid, async (rows) => {
      const bytes = buildWorkbook({ sheets: [{ name: 'Generated', data: rows.map((row, index) => inlineRow(index + 1, row)).join('') }] });
      const sheets = await readXlsxWorkbook(bytes, NATIVE_XLSX_DEPS, { maxRows: 100, maxColumns: 100, maxCells: 10_000, maxSheets: 1 });
      expect(sheets).to.deep.equal([{ name: 'Generated', rows, startRow: 0, startCol: 0 }]);
    }), propertyRuns());
  });
});
