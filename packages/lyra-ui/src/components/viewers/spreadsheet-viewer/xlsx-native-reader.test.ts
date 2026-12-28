import { expect } from '@open-wc/testing';
import { strToU8 } from 'fflate';
import * as XLSX from 'xlsx';
import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import { columnIndexFromLetters, excelSerialToDate, readXlsxWorkbook, type XlsxNativeDeps, type XlsxNativeLimits, type XlsxNativeSheet, type XlsxZipEntryInfo } from './xlsx-native-reader.js';
import { MINIMAL_XLSX_BASE64 } from './fixtures/minimal-xlsx-fixture.js';
import { buildWorkbook, inlineRow, NATIVE_XLSX_DEPS, type WorkbookFixture } from './fixtures/native-xlsx-fixture.js';

const EMPTY = { rows: [], startRow: 0, startCol: 0 };
const LIMITS: XlsxNativeLimits = { maxRows: 10_000, maxColumns: 1_000, maxCells: 1_000_000, maxSheets: 256 };

async function read(fixture: WorkbookFixture | Uint8Array, limits: Partial<XlsxNativeLimits> = {}): Promise<XlsxNativeSheet[]> {
  const bytes = fixture instanceof Uint8Array ? fixture : buildWorkbook(fixture);
  return (await readXlsxWorkbook(bytes, NATIVE_XLSX_DEPS, { ...LIMITS, ...limits }))!;
}

async function rejection(fixture: WorkbookFixture | Uint8Array, limits: Partial<XlsxNativeLimits> = {}): Promise<unknown> {
  try {
    await read(fixture, limits);
  } catch (error) {
    return error;
  }
  throw new Error('expected the read to reject');
}

function utc(...parts: [number, number, number, number?, number?, number?]): number {
  return Date.UTC(parts[0], parts[1], parts[2], parts[3] ?? 0, parts[4] ?? 0, parts[5] ?? 0);
}

describe('readXlsxWorkbook', () => {
  it('reads shared, inline and formula strings, numbers, booleans and error codes across sheets', async () => {
    const sheets = await read({
      sharedStrings: ['Name', 'Ada & Grace <3'],
      sheets: [
        {
          name: 'People',
          data: '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Score</t></is></c></row>'
            + '<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>42.5</v></c><c r="C2" t="b"><v>1</v></c>'
            + '<c r="D2" t="e"><v>#DIV/0!</v></c><c r="E2" t="str"><f>A2</f><v>Formula text</v></c><c r="F2" t="b"><v>0</v></c></row>',
        },
        { name: 'Second & last', data: inlineRow(1, ['Only']) },
      ],
    });
    expect(sheets.map((sheet) => sheet.name)).to.deep.equal(['People', 'Second & last']);
    expect(sheets[0]!.rows).to.deep.equal([
      ['Name', 'Score'],
      ['Ada & Grace <3', 42.5, true, '#DIV/0!', 'Formula text', false],
    ]);
    expect(sheets[1]!.rows).to.deep.equal([['Only']]);
  });

  it('reads rich-text runs, skips phonetic guides and decodes Office character escapes', async () => {
    const [sheet] = await read({
      sharedStrings: '<sst><si><r><t>Bold</t></r><r><t xml:space="preserve"> run</t></r><rPh><t>ignored</t></rPh></si>'
        + '<si><t>line_x000D_break</t></si><si><t><![CDATA[a < b]]></t></si></sst>',
      sheets: [{ name: 'Rich', data: '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>' }],
    });
    expect(sheet!.rows).to.deep.equal([['Bold run', 'line\rbreak', 'a < b']]);
  });

  it('reads dates by built-in and custom number formats, in both date systems', async () => {
    const styles = '<numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm"/><numFmt numFmtId="165" formatCode="&quot;day&quot; 0.00"/></numFmts>'
      + '<cellXfs count="5"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="10"/><xf numFmtId="165"/></cellXfs>';
    const data = '<row r="1"><c r="A1" s="1"><v>45292</v></c><c r="B1" s="2"><v>45292.5</v></c>'
      + '<c r="C1" s="3"><v>0.25</v></c><c r="D1" s="4"><v>3</v></c><c r="E1" s="0"><v>45292</v></c><c r="F1" t="d"><v>2024-01-01T06:30:00</v></c></row>';
    const [sheet] = await read({ styles, sheets: [{ name: 'Dates', data }] });
    const [a1, b1, c1, d1, e1, f1] = sheet!.rows[0]!;
    expect((a1 as Date).getTime()).to.equal(utc(2024, 0, 1));
    expect((b1 as Date).getTime()).to.equal(utc(2024, 0, 1, 12));
    expect(c1).to.equal(0.25);
    expect(d1, 'a quoted "day" literal is not a date token').to.equal(3);
    expect(e1).to.equal(45292);
    expect((f1 as Date).getTime()).to.equal(utc(2024, 0, 1, 6, 30));

    const [system1904] = await read({ styles, workbookPr: '<workbookPr date1904="1"/>', sheets: [{ name: 'Dates', data: '<row r="1"><c r="A1" s="1"><v>0</v></c></row>' }] });
    expect((system1904!.rows[0]![0] as Date).getTime()).to.equal(utc(1904, 0, 1));
  });

  it('tells a clock time from a date on the first day of either date system', async () => {
    const custom = ['h:mm', '[h]:mm:ss', '[$-409]h:mm\\ AM/PM;@', 'mm:ss', 'yyyy-mm-dd hh:mm', 'd/m', 'mmm h', 'mm', '[mm]'];
    const styles = `<numFmts>${custom.map((code, index) => `<numFmt numFmtId="${164 + index}" formatCode="${code}"/>`).join('')}</numFmts>`
      + `<cellXfs>${[20, 47, 14, 22, ...custom.map((_, index) => 164 + index)].map((id) => `<xf numFmtId="${id}"/>`).join('')}</cellXfs>`;
    const times = [true, true, false, false, true, true, true, true, false, false, false, false, true];
    const row = times.map((_, index) => `<c r="${String.fromCharCode(65 + index)}1" s="${index}"><v>0.5</v></c>`).join('');
    for (const date1904 of [false, true]) {
      const [sheet] = await read({ styles, workbookPr: `<workbookPr date1904="${Number(date1904)}"/>`, sheets: [{ name: 'Times', data: `<row r="1">${row}</row>` }] });
      expect(sheet!.rows[0]!.map((value) => (value as Date).getTime())).to.deep.equal(times.map((time) =>
        date1904 && !time ? utc(1904, 0, 1, 12) : utc(1899, 11, 31, 12)));
    }
  });

  it('matches SheetJS on a SheetJS-written shared-string workbook', async () => {
    const book = XLSX.utils.book_new();
    const rows = [['Region', 'Units', 'Active'], ['North', 12, true], ['South', 7.5, false], ['Ünïcode ✓', -3, true]];
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Sales');
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['x'], [], ['y']]), 'Gaps');
    const bytes = new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx', bookSST: true }) as ArrayBuffer);
    const sheets = await read(bytes);
    const reference = XLSX.read(bytes, { type: 'array' });
    expect(sheets.map((sheet) => sheet.name)).to.deep.equal(reference.SheetNames);
    for (const sheet of sheets) {
      const expected = XLSX.utils.sheet_to_json(reference.Sheets[sheet.name]!, { header: 1 }) as unknown[][];
      expect(JSON.stringify(sheet.rows)).to.equal(JSON.stringify(expected));
    }
  });

  it('reads the repository SheetJS fixture', async () => {
    const binary = atob(MINIMAL_XLSX_BASE64);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    const [sheet] = await read(bytes);
    expect(sheet!.name).to.equal('People');
    expect(sheet!.rows).to.deep.equal([['Name', 'Role'], ['Ada Lovelace', 'Mathematician'], ['Grace Hopper', 'Computer scientist']]);
  });

  it('starts at the declared origin when it precedes every value, else at the first value', async () => {
    const data = '<row r="3"><c r="C3" t="inlineStr"><is><t>first</t></is></c></row><row r="5"><c r="D5"><v>2</v></c></row>';
    const [declared] = await read({ sheets: [{ name: 'S', head: '<dimension ref="B2:D5"/>', data }] });
    expect(JSON.stringify(declared!.rows)).to.equal(JSON.stringify([[], [null, 'first'], [], [null, null, 2]]));
    expect([declared!.startRow, declared!.startCol]).to.deep.equal([1, 1]);
    const [computed] = await read({ sheets: [{ name: 'S', data }] });
    expect(JSON.stringify(computed!.rows)).to.equal(JSON.stringify([['first'], [], [null, 2]]));
    expect([computed!.startRow, computed!.startCol]).to.deep.equal([2, 2]);
  });

  it('places cells without references after their predecessors and keeps a merged value at its anchor', async () => {
    const [sheet] = await read({
      sheets: [{
        name: 'Implicit',
        data: '<row><c t="inlineStr"><is><t>a</t></is></c><c><v>1</v></c></row><row><c><v>2</v></c></row>',
      }],
    });
    expect(sheet!.rows).to.deep.equal([['a', 1], [2]]);
    const [merged] = await read({
      sheets: [{ name: 'Merged', raw: '<worksheet><sheetData>' + inlineRow(1, ['Title', '']) + inlineRow(2, ['a', 'b'])
        + '</sheetData><mergeCells count="1"><mergeCell ref="A1:B1"/></mergeCells></worksheet>', data: '' }],
    });
    expect(merged!.rows).to.deep.equal([['Title', ''], ['a', 'b']]);
  });

  it('returns an empty grid for an empty worksheet and ignores sheets without a worksheet part', async () => {
    const sheets = await read({
      sheets: [{ name: 'Empty', data: '' }, { name: 'Chart', data: inlineRow(1, ['x']) }],
      parts: {
        'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
          + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chartsheet" Target="chartsheets/sheet1.xml"/></Relationships>',
      },
    });
    expect(sheets).to.deep.equal([{ name: 'Empty', ...EMPTY }, { name: 'Chart', ...EMPTY }]);
  });

  it('never resolves a relationship target outside the package or to an external resource', async () => {
    const worksheet = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet';
    const sheets = await read({
      sheets: [{ name: 'Up', data: inlineRow(1, ['x']) }, { name: 'Out', data: inlineRow(1, ['y']) }],
      parts: {
        'xl/_rels/workbook.xml.rels': `<Relationships><Relationship Id="rId1" Type="${worksheet}" Target="../../../worksheets/sheet1.xml"/>`
          + `<Relationship Id="rId2" Type="${worksheet}" Target="https://example.test/sheet.xml" TargetMode="External"/></Relationships>`,
      },
    });
    expect(sheets.map((sheet) => sheet.rows)).to.deep.equal([[], []]);
  });

  it('enforces the row, column, aggregate-cell and sheet ceilings before materializing a grid', async () => {
    const tall = { sheets: [{ name: 'Tall', data: inlineRow(1, ['a']) + inlineRow(4, ['b']) }] };
    expect(await rejection(tall, { maxRows: 3 })).to.be.instanceOf(LyraResourceLimitError);
    expect(await read(tall, { maxRows: 4 })).to.have.length(1);
    const far = { sheets: [{ name: 'Far', data: '<row r="1"><c r="A1"><v>1</v></c><c r="XFD1"><v>2</v></c></row>' }] };
    expect(await rejection(far)).to.be.instanceOf(LyraResourceLimitError);
    const wide = { sheets: [{ name: 'One', data: inlineRow(1, ['a', 'b', 'c']) }, { name: 'Two', data: inlineRow(1, ['a', 'b', 'c']) }] };
    expect(await rejection(wide, { maxCells: 5 })).to.be.instanceOf(LyraResourceLimitError);
    expect(await read(wide, { maxCells: 6 })).to.have.length(2);
    expect(await rejection(wide, { maxSheets: 1 })).to.be.instanceOf(LyraResourceLimitError);
  });

  it('refuses an archive past the inflate budget or the inflate ratio', async () => {
    const padding = `<!--${' '.repeat(2 * 1024 * 1024)}-->`;
    const bomb = { sheets: [{ name: 'Bomb', raw: `<worksheet>${padding}<sheetData>${inlineRow(1, ['x'])}</sheetData></worksheet>`, data: '' }] };
    const ratio = await rejection(bomb);
    expect(ratio).to.be.instanceOf(LyraResourceLimitError);
    expect((ratio as Error).message).to.contain('ratio');
    const stored = { ...bomb, level: 0 as const };
    expect(await read(stored)).to.have.length(1);
    expect(await rejection(stored, { maxExpandedBytes: 1024 * 1024 })).to.be.instanceOf(LyraResourceLimitError);
  });

  it('rejects malformed packages and parts', async () => {
    const cell = (value: string) => ({ sheets: [{ name: 'S', data: value }] });
    const cases: [string, WorkbookFixture | Uint8Array][] = [
      ['not a ZIP', strToU8('Name,Role\nAda,Mathematician')],
      ['no workbook part', { sheets: [{ name: 'S', data: '' }], omit: ['xl/workbook.xml'] }],
      ['a document type declaration', { sheets: [{ name: 'S', data: '', raw: '<!DOCTYPE worksheet [<!ENTITY a "aaaa">]><worksheet><sheetData/></worksheet>' }] }],
      ['an undefined entity', cell('<row r="1"><c r="A1" t="inlineStr"><is><t>&bogus;</t></is></c></row>')],
      ['unbalanced markup', cell('<row r="1"><c r="A1"><v>1</v></row>')],
      ['a shared string index past the table', { sharedStrings: ['only'], sheets: [{ name: 'S', data: '<row r="1"><c r="A1" t="s"><v>1</v></c></row>' }] }],
      ['an invalid cell reference', cell('<row r="1"><c r="1A"><v>1</v></c></row>')],
      ['a row past the sheet', cell('<row r="1048577"><c><v>1</v></c></row>')],
      ['invalid UTF-8', { sheets: [{ name: 'S', data: '' }], parts: { 'xl/worksheets/sheet1.xml': new Uint8Array([0x3c, 0x61, 0xff, 0x3e]) } }],
    ];
    for (const [label, fixture] of cases) {
      const error = await rejection(fixture);
      expect(error, label).to.be.instanceOf(Error);
      expect(error, label).to.not.be.instanceOf(LyraResourceLimitError);
    }
  });

  it('reads absent, empty and unusual cell values the way a spreadsheet shows them', async () => {
    const styles = '<cellXfs><xf/><xf numFmtId="14"/></cellXfs>';
    const data = '<row r="1"><c r="A1" t="s"/><c r="B1" t="inlineStr"/><c r="C1" t="str"/><c r="D1" t="b"/><c r="E1" t="d"/>'
      + '<c r="F1"><v> </v></c><c r="G1" t="inlineStr"><is><t>x</t></is></c></row>'
      + '<row r="2"><c r="A2" t="b"><v>true</v></c><c r="B2" t="d"><v>2024-01-02</v></c><c r="C2" t="d"><v>2024-01-02T03:04:05+01:00</v></c>'
      + '<c r="D2" t="d"><v>not a date</v></c><c r="E2"><v>abc</v></c><c r="F2" s="1"><v>-1</v></c><c r="G2" s="oops"><v>7</v></c>'
      + '<c r="H2" t="inlineStr"><is><t>kanji</t><rPh><t>ignored</t></rPh></is></c></row>'
      + '<row r="3"><extension/><c r="A3"><v>1</v></c></row>';
    const [sheet] = await read({ styles, sheets: [{ name: 'Edge', head: '<dimension/>', data }] });
    const [first, second, third] = sheet!.rows;
    expect(JSON.stringify(first)).to.equal(JSON.stringify([null, null, null, null, null, null, 'x']));
    expect(second![0]).to.equal(true);
    expect((second![1] as Date).getTime()).to.equal(utc(2024, 0, 2));
    expect((second![2] as Date).getTime()).to.equal(utc(2024, 0, 2, 2, 4, 5));
    expect(second!.slice(3)).to.deep.equal(['not a date', 'abc', -1, 7, 'kanji']);
    expect(third).to.deep.equal([1]);
  });

  it('reads shared-string indices and number format ids as decimal digits only, and scopes phonetic runs to their cell', async () => {
    const [blank] = await read({ sharedStrings: ['first', 'second'], sheets: [{ name: 'S', data: '<row r="1"><c r="A1" t="s"><v>1</v></c><c r="B1" t="s"><v/></c><c r="C1" t="s"><v>1</v></c></row>' }] });
    expect(JSON.stringify(blank!.rows), 'an empty shared-string value is a blank cell, not the first string').to.equal(JSON.stringify([['second', null, 'second']]));
    for (const index of ['0x1', '1e0', '+1', '1.0']) {
      const error = await rejection({ sharedStrings: ['first', 'second'], sheets: [{ name: 'S', data: `<row r="1"><c r="A1" t="s"><v>${index}</v></c></row>` }] });
      expect(error, index).to.be.instanceOf(Error);
      expect(error, index).to.not.be.instanceOf(LyraResourceLimitError);
    }
    const styles = '<numFmts><numFmt numFmtId="" formatCode="yyyy-mm-dd"/><numFmt numFmtId="0x0" formatCode="yyyy-mm-dd"/></numFmts>'
      + '<cellXfs><xf numFmtId="0"/><xf numFmtId=""/><xf numFmtId="0xE"/></cellXfs>';
    const [general] = await read({ styles, sheets: [{ name: 'S', data: '<row r="1"><c r="A1" s="0"><v>45292</v></c><c r="B1" s="1"><v>45292</v></c><c r="C1" s="2"><v>45292</v></c></row>' }] });
    expect(general!.rows).to.deep.equal([[45292, 45292, 45292]]);
    const [phonetic] = await read({ sheets: [{ name: 'S', data: '<row r="1"><rPh><t>stray</t></rPh><c r="A1" t="inlineStr"><is><t>kept</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>also</t></is></c></row>' }] });
    expect(phonetic!.rows).to.deep.equal([['kept'], ['also']]);
  });

  it('places the 1900 system\'s early serials and rejects non-letter columns', () => {
    expect(excelSerialToDate(1)!.getTime()).to.equal(utc(1900, 0, 1));
    expect(excelSerialToDate(59)!.getTime()).to.equal(utc(1900, 1, 28));
    expect(excelSerialToDate(61)!.getTime()).to.equal(utc(1900, 2, 1));
    expect(columnIndexFromLetters('A1')).to.equal(-1);
    expect(columnIndexFromLetters('ABCD')).to.equal(-1);
  });

  it('falls back to the conventional workbook path and tolerates incomplete package metadata', async () => {
    const worksheet = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet';
    const sheets = await read({
      sheets: [{ name: 'One', data: inlineRow(1, ['a']) }, { name: 'Two', data: inlineRow(1, ['b']) }, { name: 'Three', data: inlineRow(1, ['c']) }],
      styles: '<cellXfs><xf/><xf/></cellXfs>',
      omit: ['_rels/.rels'],
      parts: {
        'xl/workbook.xml': '<workbook><sheets><sheet name="One" r:id="rId1"/><sheet name="Two"/><sheet name="Three" r:id="rId9"/></sheets></workbook>',
        'xl/_rels/workbook.xml.rels': `<Relationships><Relationship Id="rId1" Type="${worksheet}" Target="worksheets/sheet1.xml"/>`
          + '<Relationship Id="rId8"/><Relationship Id="rId9" Type="unknown"/></Relationships>',
      },
    });
    expect(sheets).to.deep.equal([{ name: 'One', ...EMPTY, rows: [['a']] }, { name: 'Two', ...EMPTY }, { name: 'Three', ...EMPTY }]);
    const [withoutRelationships] = await read({ sheets: [{ name: 'Alone', data: inlineRow(1, ['a']) }], omit: ['xl/_rels/workbook.xml.rels'] });
    expect(withoutRelationships).to.deep.equal({ name: 'Alone', ...EMPTY });
  });

  it('enforces the shared-string ceiling', async () => {
    const fixture = { sharedStrings: ['a', 'b', 'c'], sheets: [{ name: 'S', data: '<row r="1"><c r="A1" t="s"><v>2</v></c></row>' }] };
    expect(await rejection(fixture, { maxSharedStrings: 2 })).to.be.instanceOf(LyraResourceLimitError);
    expect((await read(fixture, { maxSharedStrings: 3 }))[0]!.rows).to.deep.equal([['c']]);
  });

  it('refuses a sheet entry without a name and a cell past the last column', async () => {
    const unnamed = { sheets: [{ name: 'S', data: '' }], parts: { 'xl/workbook.xml': '<workbook><sheets><sheet r:id="rId1"/></sheets></workbook>' } };
    expect(await rejection(unnamed)).to.not.be.instanceOf(LyraResourceLimitError);
    const pastLast = { sheets: [{ name: 'S', data: '<row r="1"><c r="XFD1"><v>1</v></c><c><v>2</v></c></row>' }] };
    expect(await rejection(pastLast)).to.not.be.instanceOf(LyraResourceLimitError);
  });

  it('fails closed when the unzip peer misbehaves', async () => {
    const bytes = buildWorkbook({ sheets: [{ name: 'S', data: inlineRow(1, ['a']) }] });
    const real = NATIVE_XLSX_DEPS.unzipSync.bind(NATIVE_XLSX_DEPS);
    const withUnzip = (unzipSync: XlsxNativeDeps['unzipSync']): XlsxNativeDeps => ({ ...NATIVE_XLSX_DEPS, unzipSync });
    const failures: [string, XlsxNativeDeps][] = [
      ['an unsupported compression method', withUnzip((data, options) => real(data, {
        filter: (file: XlsxZipEntryInfo) => options!.filter!({ ...file, compression: 14 }),
      }))],
      ['a peer exception', withUnzip(() => { throw new TypeError('peer failure'); })],
      ['a part whose size differs from its directory entry', withUnzip((data, options) =>
        Object.fromEntries(Object.entries(real(data, options)).map(([name, part]) => [name, part.subarray(1)])))],
      ['a part that is not bytes', withUnzip((data, options) =>
        Object.fromEntries(Object.entries(real(data, options)).map(([name]) => [name, 'text' as unknown as Uint8Array])))],
    ];
    for (const [label, deps] of failures) {
      let error: unknown;
      try {
        await readXlsxWorkbook(bytes, deps, LIMITS);
      } catch (caught) {
        error = caught;
      }
      expect(error, label).to.be.instanceOf(Error);
      expect(error, label).to.not.be.instanceOf(LyraResourceLimitError);
    }
  });

  it('stops between sheets when the checkpoint declines', async () => {
    const bytes = buildWorkbook({ sheets: [{ name: 'One', data: inlineRow(1, ['a']) }, { name: 'Two', data: inlineRow(1, ['b']) }] });
    let calls = 0;
    expect(await readXlsxWorkbook(bytes, NATIVE_XLSX_DEPS, LIMITS, async () => ++calls < 2)).to.equal(null);
    expect(calls).to.equal(2);
  });
});

describe('readXlsxWorkbook byte arrays from another window', () => {
  it('reads parts an unzip implementation returns as iframe Uint8Arrays', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const Foreign = (frame.contentWindow as unknown as { Uint8Array: Uint8ArrayConstructor }).Uint8Array;
      const deps: XlsxNativeDeps = {
        ...NATIVE_XLSX_DEPS,
        unzipSync: (data, options) => {
          const files = NATIVE_XLSX_DEPS.unzipSync(data, options);
          return Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, Foreign.from(bytes)]));
        },
      };
      const bytes = buildWorkbook({ sheets: [{ name: 'Only', data: inlineRow(1, ['Cell']) }] });
      const sheets = (await readXlsxWorkbook(bytes, deps, LIMITS))!;
      expect(sheets.map(sheet => sheet.name)).to.deep.equal(['Only']);
    } finally {
      frame.remove();
    }
  });
});
