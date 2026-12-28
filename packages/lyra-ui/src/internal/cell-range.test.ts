import { expect } from '@open-wc/testing';
import { parseCellRange } from './cell-range.js';

describe('parseCellRange', () => {
  it('parses a single cell reference', () => {
    expect(parseCellRange('B7')).to.deep.equal({ startRow: 6, startCol: 1, endRow: 6, endCol: 1 });
  });

  it('parses a range', () => {
    expect(parseCellRange('A1:C3')).to.deep.equal({ startRow: 0, startCol: 0, endRow: 2, endCol: 2 });
  });

  it('normalizes a reversed range so start <= end', () => {
    expect(parseCellRange('C3:A1')).to.deep.equal({ startRow: 0, startCol: 0, endRow: 2, endCol: 2 });
  });

  it('parses multi-letter (AA+) columns with bijective base-26', () => {
    expect(parseCellRange('AA1')).to.deep.equal({ startRow: 0, startCol: 26, endRow: 0, endCol: 26 });
    expect(parseCellRange('AB1')).to.deep.equal({ startRow: 0, startCol: 27, endRow: 0, endCol: 27 });
  });

  it('strips $ absolute markers', () => {
    expect(parseCellRange('$A$1:$C$3')).to.deep.equal({ startRow: 0, startCol: 0, endRow: 2, endCol: 2 });
  });

  it('tolerates lowercase column letters', () => {
    expect(parseCellRange('a1:c3')).to.deep.equal({ startRow: 0, startCol: 0, endRow: 2, endCol: 2 });
  });

  it('splits an unquoted sheet-name prefix', () => {
    expect(parseCellRange('Sheet2!A1:B2')).to.deep.equal({
      sheet: 'Sheet2',
      startRow: 0,
      startCol: 0,
      endRow: 1,
      endCol: 1,
    });
  });

  it('splits a quoted sheet-name prefix containing a space', () => {
    expect(parseCellRange("'My Sheet'!A1")).to.deep.equal({
      sheet: 'My Sheet',
      startRow: 0,
      startCol: 0,
      endRow: 0,
      endCol: 0,
    });
  });

  it('reads a doubled apostrophe inside a quoted sheet name as one, and only there', () => {
    expect(parseCellRange("'O''Brien'!A2")?.sheet).to.equal("O'Brien");
    expect(parseCellRange("O''Brien!A2")?.sheet).to.equal("O''Brien");
  });

  it('returns null for a whole-row reference', () => {
    expect(parseCellRange('3:7')).to.equal(null);
  });

  it('returns null for a whole-column reference', () => {
    expect(parseCellRange('A:A')).to.equal(null);
  });

  it('returns null for garbage input', () => {
    expect(parseCellRange('not a range')).to.equal(null);
    expect(parseCellRange('')).to.equal(null);
    expect(parseCellRange('A1:B2:C3')).to.equal(null);
  });

  it('rejects row zero and coordinates outside the safe-integer domain', () => {
    expect(parseCellRange('A0:A1')).to.equal(null);
    expect(parseCellRange('A9007199254740992')).to.equal(null);
    expect(parseCellRange(`${'Z'.repeat(32)}1`)).to.equal(null);
  });

  it('bounds the complete range and sheet-name input before parsing', () => {
    expect(parseCellRange(`A1${' '.repeat(1024)}`)).to.equal(null);
    expect(parseCellRange(`${'S'.repeat(256)}!A1`)).to.equal(null);
    expect(parseCellRange(`${'S'.repeat(255)}!A1`)).to.deep.equal({
      sheet: 'S'.repeat(255),
      startRow: 0,
      startCol: 0,
      endRow: 0,
      endCol: 0,
    });
  });
});

describe('parseCellRange second endpoint', () => {
  it('returns null when the second endpoint is empty, not a cell, or longer than a cell reference can be', () => {
    expect(parseCellRange('A1:B2')).to.deep.equal({ startRow: 0, startCol: 0, endRow: 1, endCol: 1 });
    expect(parseCellRange('A1:')).to.equal(null);
    expect(parseCellRange('A1:B')).to.equal(null);
    expect(parseCellRange('A1:3')).to.equal(null);
    expect(parseCellRange(`A1:${'B'.repeat(70)}1`)).to.equal(null);
  });
});
