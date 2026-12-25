import { zipWithDeclaredSizes, forgedExpansionZip, expectResourceLimit } from '../../../../test/zip-fixtures.js';
import { expect } from '@open-wc/testing';
import JSZip from 'jszip';
import { assertXlsxArchiveWithinLimits, requiresSheetJsZipReader } from './xlsx-resource-guard.js';




describe('xlsx resource guard', () => {
  it('accepts an XLSX whose declared expanded size and entry count are within both ceilings', async () => {
    await assertXlsxArchiveWithinLimits(zipWithDeclaredSizes([10, 20]), 2, 30);
  });

  it('rejects cumulative declared expansion before SheetJS can inflate the archive', async () => {
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(zipWithDeclaredSizes([60, 50]), 10, 100));
  });

  it('rejects an excessive entry count and malformed ZIP input, but allows legacy XLS bytes', async () => {
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(zipWithDeclaredSizes([1, 1]), 1, 100));
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(new Uint8Array([0x50, 0x4b, 0x03, 0x04]).buffer));
    await assertXlsxArchiveWithinLimits(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]).buffer);
  });

  it('admits a legacy workbook whose theme record embeds a complete package', async () => {
    const theme = new Uint8Array(await new JSZip().file('theme/theme/theme1.xml', '<a/>').generateAsync({ type: 'arraybuffer' }));
    const legacy = new Uint8Array(512 + theme.length);
    legacy.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    legacy.set(theme, 512);
    await assertXlsxArchiveWithinLimits(legacy.buffer);
    expect(requiresSheetJsZipReader(legacy.buffer)).to.equal(false);
    legacy[7] = 0;
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(legacy.buffer));
  });

  it('admits data-model and printer parts but still counts markup hidden in them', async () => {
    const utf16 = (text: string): Uint8Array => new Uint8Array([0xff, 0xfe, ...[...text].flatMap(char => [char.charCodeAt(0), 0])]);
    const pack = (name: string, content: Uint8Array): Promise<ArrayBuffer> =>
      new JSZip().file(name, content).generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
    const markup = utf16('STREAM<a/><b/><c/>');
    await assertXlsxArchiveWithinLimits(await pack('xl/model/item.data', markup), 10, 10_000);
    await assertXlsxArchiveWithinLimits(await pack('xl/printerSettings/printerSettings1.bin', new Uint8Array([0, 0, 0, 0x3c, 0])), 10, 10_000);
    await expectResourceLimit(async () =>
      assertXlsxArchiveWithinLimits(await pack('xl/model/item.data', markup), 10, 10_000, { maxXmlNodes: 2 }));
    await expectResourceLimit(async () => assertXlsxArchiveWithinLimits(await pack('xl/worksheets/sheet1.xml', markup), 10, 10_000));
    await expectResourceLimit(async () => assertXlsxArchiveWithinLimits(await pack('xl/model/../worksheets/sheet1.xml', markup), 10, 10_000));
  });

  it('measures deflate output instead of trusting forged uncompressed-size fields', async () => {
    const source = await forgedExpansionZip('xl/worksheets/sheet1.xml');
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(source, 10, 1_000));
  });

  it('measures every part SheetJS can parse, whatever its name', async () => {
    const zip = (name: string, content: string | Uint8Array): Promise<ArrayBuffer> =>
      new JSZip().file(name, content).generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
    const rows = '<worksheet><sheetData><row><c/></row><row><c/></row></sheetData></worksheet>';
    await expectResourceLimit(async () =>
      assertXlsxArchiveWithinLimits(await zip('xl/worksheets/sheet1.dat', rows), 10, 10_000, { maxRows: 1 }));
    await expectResourceLimit(async () =>
      assertXlsxArchiveWithinLimits(await zip('xl/worksheets/sheet1.BIN', new Uint8Array(64)), 10, 10_000, { maxCells: 4 }));
    await assertXlsxArchiveWithinLimits(await zip('xl/vbaProject.bin', new Uint8Array(64)), 10, 10_000, { maxCells: 16 });
    for (const name of ['META-INF/manifest.xml', 'objectdata.xml', 'Index/Document.iwa', 'nested\\Index.zip']) {
      await expectResourceLimit(async () => assertXlsxArchiveWithinLimits(await zip(name, '<x/>')));
    }
  });

  it('rejects excessive worksheet row/cell and XML-node complexity and honors cancellation', async () => {
    const zip = new JSZip();
    zip.file(
      'xl/worksheets/sheet1.xml',
      '<worksheet><sheetData><row><c/></row><row><c/><c/></row></sheetData></worksheet>',
    );
    const source = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(source, 10, 10_000, { maxRows: 1 }));
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(source, 10, 10_000, { maxCells: 2 }));
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(source, 10, 10_000, { maxXmlNodes: 4 }));

    const controller = new AbortController();
    controller.abort();
    let aborted: unknown;
    try {
      await assertXlsxArchiveWithinLimits(source, 10, 10_000, { signal: controller.signal });
    } catch (error) {
      aborted = error;
    }
    expect(aborted).to.be.instanceOf(DOMException);
    expect((aborted as DOMException).name).to.equal('AbortError');
  });
  it('refuses a UTF-16 part the byte-oriented XML count cannot measure, whichever byte order', async () => {
    const utf16 = (text: string, bigEndian: boolean): Uint8Array => {
      const bytes = new Uint8Array(2 + text.length * 2);
      bytes.set(bigEndian ? [0xfe, 0xff] : [0xff, 0xfe]);
      for (let index = 0; index < text.length; index++) {
        const code = text.charCodeAt(index);
        bytes[2 + index * 2] = bigEndian ? code >> 8 : code & 255;
        bytes[3 + index * 2] = bigEndian ? code & 255 : code >> 8;
      }
      return bytes;
    };
    const rows = '<worksheet><sheetData><row><c/></row></sheetData></worksheet>';
    for (const partName of ['xl/worksheets/sheet1.xml', 'xl/worksheets/sheet1.BIN']) {
      for (const bigEndian of [false, true]) {
        const source = await new JSZip().file(partName, utf16(rows, bigEndian))
          .generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
        await expectResourceLimit(() => assertXlsxArchiveWithinLimits(source));
      }
    }
    const binaryWithBom = await new JSZip().file('xl/vbaProject.bin', new Uint8Array([0xff, 0xfe, 0x01, 0x02]))
      .generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
    await assertXlsxArchiveWithinLimits(binaryWithBom, 10, 10_000, { maxCells: 4 });
    const utf8 = await new JSZip().file('xl/worksheets/sheet1.xml', rows)
      .generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
    await assertXlsxArchiveWithinLimits(utf8);
  });

  it('admits valid OpenDocument Spreadsheets while bounding table-row and table-cell counts and rejecting non-ODS ODF archives', async () => {
    const buildOds = (contentXml: string, mimetype = 'application/vnd.oasis.opendocument.spreadsheet', extra?: Record<string, string>) => {
      const archive = new JSZip();
      archive.file('mimetype', mimetype, { compression: 'STORE' });
      archive.file('META-INF/manifest.xml', '<manifest:manifest/>');
      archive.file('content.xml', contentXml);
      if (extra) {
        for (const [entryName, data] of Object.entries(extra)) archive.file(entryName, data);
      }
      return archive.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
    };

    const validOds = await buildOds(
      '<office:document-content><office:body><office:spreadsheet><table:table>'
      + '<table:table-row><table:table-cell><text:p>A</text:p></table:table-cell><table:covered-table-cell/></table:table-row>'
      + '<TABLE:TABLE-ROW><TABLE:TABLE-CELL><text:p>B</text:p></TABLE:TABLE-CELL></TABLE:TABLE-ROW>'
      + '</table:table></office:spreadsheet></office:body></office:document-content>',
    );
    await assertXlsxArchiveWithinLimits(validOds, 10, 10_000, { maxRows: 2, maxCells: 3 });
    expect(requiresSheetJsZipReader(validOds)).to.equal(true);
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(validOds, 10, 10_000, { maxRows: 1 }));
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(validOds, 10, 10_000, { maxCells: 2 }));

    // Trailing unclosed tag name and colon-leading tag name exercise close() and colon reset cleanly.
    const trailingTagOds = await buildOds('<:x/><table:table-row');
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(trailingTagOds, 10, 10_000, { maxRows: 0 }));

    // Non-ODS OpenDocument (.odt), oversized mimetype, and OOXML+manifest polyglots remain refused.
    const odt = await buildOds('<office:document-content/>', 'application/vnd.oasis.opendocument.text');
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(odt));
    const oversizedMime = await buildOds('<office:document-content/>', 'x'.repeat(300));
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(oversizedMime));
    const polyglot = await buildOds('<office:document-content/>', 'application/vnd.oasis.opendocument.spreadsheet', {
      'xl/workbook.xml': '<workbook/>',
    });
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(polyglot));

    // SheetJS-only ZIP detection distinguishes XLSB/ODS from XML workbooks and legacy non-ZIP XLS.
    const xlsb = await new JSZip().file('xl/workbook.bin', new Uint8Array([1, 2, 3])).generateAsync({ type: 'arraybuffer' });
    const xlsx = await new JSZip().file('xl/workbook.xml', '<workbook/>').generateAsync({ type: 'arraybuffer' });
    expect(requiresSheetJsZipReader(xlsb)).to.equal(true);
    expect(requiresSheetJsZipReader(xlsx)).to.equal(false);
    expect(requiresSheetJsZipReader(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]).buffer)).to.equal(false);
  });

  it('multiplies ODS table-row and table-cell complexity by repeat attributes and gates non-ZIP formats', async () => {
    const buildOds = (contentXml: string) => {
      const archive = new JSZip();
      archive.file('mimetype', 'application/vnd.oasis.opendocument.spreadsheet', { compression: 'STORE' });
      archive.file('META-INF/manifest.xml', '<manifest:manifest/>');
      archive.file('content.xml', contentXml);
      return archive.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
    };

    // Row repeat bomb: 1 XML element expanding to 50,000 rows
    const rowRepeatBomb = await buildOds(
      '<office:document-content><office:body><office:spreadsheet><table:table>'
      + '<table:table-row table:number-rows-repeated="50000"><table:table-cell><text:p>A</text:p></table:table-cell></table:table-row>'
      + '</table:table></office:spreadsheet></office:body></office:document-content>',
    );
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(rowRepeatBomb, 10, 10_000, { maxRows: 100, maxCells: 1_000 }));

    // Column repeat bomb: 1 cell expanding to 5,000 cells
    const colRepeatBomb = await buildOds(
      '<office:document-content><office:body><office:spreadsheet><table:table>'
      + '<table:table-row><table:table-cell table:number-columns-repeated="5000"><text:p>A</text:p></table:table-cell></table:table-row>'
      + '</table:table></office:spreadsheet></office:body></office:document-content>',
    );
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(colRepeatBomb, 10, 10_000, { maxRows: 100, maxCells: 1_000 }));

    // Row x Column repeat multiplication bomb: 10 rows x 200 cols = 2,000 cells > 1,000
    const matrixRepeatBomb = await buildOds(
      '<office:document-content><office:body><office:spreadsheet><table:table>'
      + '<table:table-row table:number-rows-repeated=\'10\'><table:table-cell table:number-columns-repeated=\'200\'><text:p>A</text:p></table:table-cell></table:table-row>'
      + '</table:table></office:spreadsheet></office:body></office:document-content>',
    );
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(matrixRepeatBomb, 10, 10_000, { maxRows: 100, maxCells: 1_000 }));

    // Entity-encoded repeat count fails closed
    const entityRepeat = await buildOds(
      '<office:document-content><office:body><office:spreadsheet><table:table>'
      + '<table:table-row table:number-rows-repeated="&#49;000000"><table:table-cell/></table:table-row>'
      + '</table:table></office:spreadsheet></office:body></office:document-content>',
    );
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(entityRepeat, 10, 10_000, { maxRows: 100, maxCells: 1_000 }));

    // Bounded repeat counts within limits remain admitted and row repeat resets after </table:table-row>
    const boundedRepeat = await buildOds(
      '<office:document-content><office:body><office:spreadsheet><table:table>'
      + '<table:table-row table:number-rows-repeated="4"><table:table-cell table:number-columns-repeated="2"/></table:table-row>'
      + '<table:table-row><table:table-cell/></table:table-row>'
      + '</table:table></office:spreadsheet></office:body></office:document-content>',
    );
    await assertXlsxArchiveWithinLimits(boundedRepeat, 10, 10_000, { maxRows: 5, maxCells: 9 });
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(boundedRepeat, 10, 10_000, { maxRows: 4, maxCells: 9 }));
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(boundedRepeat, 10, 10_000, { maxRows: 5, maxCells: 8 }));

    // Non-ZIP FODS / SpreadsheetML / HTML must pass XML + row/cell admission instead of bypassing preflight
    const enc = new TextEncoder();
    const fodsBomb = enc.encode(
      '<?xml version="1.0"?><office:document><office:body><office:spreadsheet><table:table>'
      + '<table:table-row table:number-rows-repeated="100000"><table:table-cell table:number-columns-repeated="100000"><text:p>x</text:p></table:table-cell></table:table-row>'
      + '</table:table></office:spreadsheet></office:body></office:document>',
    );
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(fodsBomb.buffer, 10, 100_000, { maxRows: 100, maxCells: 1_000 }));

    const htmlBomb = enc.encode(`  <table>${'<tr><td>1</td><td>2</td></tr>'.repeat(10)}</table>`);
    await assertXlsxArchiveWithinLimits(htmlBomb.buffer, 10, 100_000, { maxRows: 10, maxCells: 20 });
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(htmlBomb.buffer, 10, 100_000, { maxRows: 5, maxCells: 20 }));
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(htmlBomb.buffer, 10, 100_000, { maxRows: 10, maxCells: 15 }));

    const xmlSpreadsheet = enc.encode('<Workbook><Worksheet><Table><Row><Cell/><Cell/></Row><Row><Cell/></Row></Table></Worksheet></Workbook>');
    await assertXlsxArchiveWithinLimits(xmlSpreadsheet.buffer, 10, 100_000, { maxRows: 2, maxCells: 3 });
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(xmlSpreadsheet.buffer, 10, 100_000, { maxRows: 1, maxCells: 3 }));
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(xmlSpreadsheet.buffer, 10, 100_000, { maxRows: 2, maxCells: 2 }));

    // UTF-16LE non-ZIP FODS and unsupported non-ZIP formats (e.g. SYLK) are rejected
    const utf16Fods = new Uint8Array([0xff, 0xfe, 0x3c, 0x00, 0x61, 0x00, 0x2f, 0x00, 0x3e, 0x00]);
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(utf16Fods.buffer));
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(enc.encode('ID;P\nC;Y1;X1;K1\nE').buffer));

    // Legacy BIFF2-5 .xls header remains admitted when bounded
    await assertXlsxArchiveWithinLimits(new Uint8Array([0x09, 0x08, 0x10, 0x00, 0x00, 0x06]).buffer);
  });
});
