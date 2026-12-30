import { expect } from '@open-wc/testing';
import { strToU8, zipSync } from 'fflate';
import * as XLSX from 'xlsx';
import { expectResourceLimit } from '../../../../test/zip-fixtures.js';
import { readableSpreadsheetText } from './spreadsheet-text-guard.js';
import { assertXlsxArchiveWithinLimits } from './xlsx-resource-guard.js';

const latin = (text: string): ArrayBuffer => Uint8Array.from(text, (char) => char.charCodeAt(0)).buffer;
const utf16 = (text: string): ArrayBuffer => {
  const codes = [0xfeff, ...Array.from({ length: text.length }, (_, index) => text.charCodeAt(index))];
  const view = new DataView(new ArrayBuffer(codes.length * 2));
  codes.forEach((code, index) => view.setUint16(index * 2, code, true));
  return view.buffer;
};

async function admit(source: ArrayBuffer, maxRows: number, maxCells: number): Promise<void> {
  await assertXlsxArchiveWithinLimits(readableSpreadsheetText(source), 10, 100_000, { maxRows, maxCells });
}

/** The dimensions SheetJS gives the sheet, which the count must never fall below. */
function parsedSize(source: ArrayBuffer): { rows: number; columns: number } {
  const book = XLSX.read(readableSpreadsheetText(source), { type: 'array' });
  const range = XLSX.utils.decode_range(book.Sheets[book.SheetNames[0]!]!['!ref']!);
  return { rows: range.e.r + 1, columns: range.e.c + 1 };
}

describe('spreadsheet text guard', () => {
  for (const [name, text, rows, cells] of [
    ['tab-separated text', 'Name\tCity\nAda\tParis\n', 2, 4],
    ['commas and CRLF', 'a,b,c\r\n1,2,3\r\n', 2, 6],
    ['lone carriage returns', 'a;b\r1;2', 2, 4],
    ['quoted separators and line breaks', '"a,\n\r\nb",c\n"say ""hi"", x",d', 2, 4],
    ['a quote inside a cell', 'a"b,c\nd"e,f', 2, 4],
    ['blank lines', 'a\n\n\nb\n', 4, 4],
    ['a separator line', 'sep=|\r\na|b,c\r\nd|e', 2, 4],
    ['a separator SheetJS never guesses', 'sep=x\naxb\ncxd', 2, 4],
    ['an unusable separator line', 'sep=;;\na;b', 2, 5],
    ['the preferred separator on a tie', 'a,b;c\n', 1, 2],
    ['no separator', 'only', 1, 1],
    ['a separator past the guessed part', `${'a;b\n'.repeat(300)}${'c,'.repeat(900)}`, 301, 601],
    ['a first column called ID', 'ID,Name\n1,Alice\n', 2, 4],
    ['a first column that starts with ID', 'ID_USER\tName\r\n1\tAlice\r\n', 2, 4],
    ['a first column called ID before semicolons', 'ID;Name\n\n1;Alice\n;Bob\n', 4, 7],
    ['text behind an angle bracket', '<b,c\nd,e', 2, 4],
  ] as const) {
    it(`counts ${name} as SheetJS reads it, in one-byte text and UTF-16`, async () => {
      for (const source of [latin(text), utf16(text)]) {
        await admit(source, rows, cells);
        await expectResourceLimit(() => admit(source, rows - 1, cells));
        await expectResourceLimit(() => admit(source, rows, cells - 1));
        const parsed = parsedSize(source);
        expect(parsed.rows).to.equal(rows);
        expect(parsed.columns).to.be.at.most(cells);
      }
    });
  }

  it('counts UTF-16 markup after decoding it, and refuses a bomb', async () => {
    const table = '\r\n<table><tr><td>\u0639</td><td>2</td></tr></table>';
    await admit(utf16(table), 1, 2);
    await expectResourceLimit(() => admit(utf16(table), 1, 1));
    await expectResourceLimit(() => admit(utf16('<table><tr><td colspan="5000" rowspan="5000">x</td></tr></table>'), 10, 1_000));
  });

  it('refuses other formats as unsupported rather than too large', async () => {
    for (const text of [
      'ID;P\nC;Y1;X1;K1\nE', 'ID\r\n \r\n C;Y1000;X1000;K1\r\nE', 'ID;P\n\u001b#;1', `ID;P\n${' '.repeat(2_000)}C;Y1;X1;K1`, 'ID', 'TABLE\n0,1\n', '{\\rtf1 a}', 'socialcalc:version:1.5\ncell:XFD1048576:v:1', '1\n\n\n',
      '\u0083abc', 'a,b\u0000c', '\u00ef\u00bb\u00bfsocialcalc:version:1.5\n', '\u00ef\u00bb\u00bfa,\u00ff\u00fe\n', '\u00efab<td>', '',
    ]) {
      let caught: unknown;
      try { await admit(latin(text), 100, 1_000); } catch (error) { caught = error; }
      expect((caught as Error | undefined)?.name, JSON.stringify(text)).to.equal('Error');
    }
  });

  it('counts text behind an angle bracket as SheetJS decodes invalid UTF-8', async () => {
    for (const [text, rows, cells] of [
      // The lead byte takes the ">", so the first separator comes before any tag end.
      ['<a\u00c3>,1,1\n2,3,4', 2, 6],
      // It takes the quote, which would otherwise hide the separators and line ends after it.
      ['<b,\u00c3"x,y\nz,"\n', 2, 5],
      // Longer leads take the quote together with the one or two bytes after it.
      ['<b,\u00e2"xx,y\nz,"\n', 2, 5],
      ['<b,\u00f1"xxx,y\nz,"\n', 2, 5],
    ] as const) {
      const source = latin(text);
      const parsed = parsedSize(source);
      expect(parsed.rows, JSON.stringify(text)).to.equal(rows);
      await admit(source, rows, cells);
      await expectResourceLimit(() => admit(source, rows - 1, cells));
      await expectResourceLimit(() => admit(source, rows, cells - 1));
    }
  });

  it('bounds long ODS repeat attribute values and applies truncated repeat values on EOF', async () => {
    const odsZip = (contentXml: string): ArrayBuffer => zipSync({
      mimetype: [strToU8('application/vnd.oasis.opendocument.spreadsheet'), { level: 0 }],
      'META-INF/manifest.xml': strToU8('<manifest/>'),
      'content.xml': strToU8(contentXml),
    }).slice().buffer;

    const paddedRepeat = `<office:document-content><table:table-row table:number-rows-repeated="${'0'.repeat(63)}2   "><table:table-cell/></table:table-row></office:document-content>`;
    const overflowRepeat = `<office:document-content><table:table-row table:number-rows-repeated="${'0'.repeat(64)}2"><table:table-cell/></table:table-row></office:document-content>`;
    expect(await assertXlsxArchiveWithinLimits(odsZip(paddedRepeat), 10, 100_000, { maxRows: 10, maxCells: 100 })).to.equal(false);
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(odsZip(overflowRepeat), 10, 100_000, { maxRows: 10, maxCells: 100 }));

    const truncatedSmall = '<office:document-content><table:table-row table:number-rows-repeated="2';
    const truncatedHuge = '<office:document-content><table:table-row table:number-rows-repeated="1e400';
    expect(await assertXlsxArchiveWithinLimits(odsZip(truncatedSmall), 10, 100_000, { maxRows: 10, maxCells: 100 })).to.equal(false);
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(odsZip(truncatedHuge), 10, 100_000, { maxRows: 10, maxCells: 100 }));
  });

  it('streams multi-chunk UTF-16 and plain binary package parts and tolerates incomplete Content_Types overrides', async () => {
    // > 128 KiB UTF-16LE binary package part ensures streaming decompression delivers multiple chunks
    // and narrows non-ASCII code points (`é` >= 0x80).
    const utf16Text = `<m>${'é'.repeat(400)}${'<a/>'.repeat(20_000)}</m>`;
    const utf16Bytes = new Uint8Array(utf16(utf16Text));
    const plainBytes = strToU8(`<p>${'x'.repeat(140_000)}</p>`);
    const makeXlsx = (contentTypes: string, extra: Record<string, Uint8Array> = {}): ArrayBuffer => zipSync({
      '[Content_Types].xml': strToU8(contentTypes),
      'xl/workbook.xml': strToU8('<workbook/>'),
      ...extra,
    }).slice().buffer;

    const multiChunk = makeXlsx(
      '<Types><Override PartName="/xl/worksheets/sheet1.xml"/><Override ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.externalLink+xml"/></Types>',
      { 'xl/model/item1.data': utf16Bytes, 'xl/printerSettings/printerSettings1.bin': plainBytes },
    );
    expect(await assertXlsxArchiveWithinLimits(multiChunk, 20, 2_000_000, { maxXmlNodes: 50_000 })).to.equal(true);
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(multiChunk, 20, 2_000_000, { maxXmlNodes: 5_000 }));

    const duplicateBlankLinks = zipSync({
      '[Content_Types].xml': [strToU8('<Types><Override ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.externalLink+xml"/><Override ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.externalLink+xml"/></Types>'), { level: 0 }],
      'xl/workbook.xml': strToU8('<workbook/>'),
    }).slice().buffer;
    let caught: unknown;
    try {
      await assertXlsxArchiveWithinLimits(duplicateBlankLinks, 20, 100_000);
    } catch (error) {
      caught = error;
    }
    expect((caught as Error | undefined)?.message).to.include('linked workbook');
  });
});
