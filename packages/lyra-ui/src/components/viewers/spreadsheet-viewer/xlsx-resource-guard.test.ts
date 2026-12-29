import { zipWithDeclaredSizes, forgedExpansionZip, expectResourceLimit } from '../../../../test/zip-fixtures.js';
import { expect } from '@open-wc/testing';
import JSZip from 'jszip';
import { assertXlsxArchiveWithinLimits, requiresSheetJsZipReader } from './xlsx-resource-guard.js';

async function expectUnsupported(operation: () => unknown): Promise<void> {
  let caught: unknown;
  try { await operation(); } catch (error) { caught = error; }
  expect((caught as Error | undefined)?.name).to.equal('Error');
  expect((caught as Error).message).to.match(/not (?:a )?supported/);
}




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
    await assertXlsxArchiveWithinLimits(new Uint8Array([0x09, 0x08, 0x10, 0x00]).buffer);
  });

  it('admits a legacy workbook whose theme record embeds a complete package', async () => {
    const theme = new Uint8Array(await new JSZip().file('theme/theme/theme1.xml', '<a/>').generateAsync({ type: 'arraybuffer' }));
    const legacy = new Uint8Array(512 + theme.length);
    legacy.set([0x09, 0x08, 0x10, 0x00]);
    legacy.set(theme, 512);
    await assertXlsxArchiveWithinLimits(legacy.buffer);
    expect(requiresSheetJsZipReader(legacy.buffer)).to.equal(false);
    legacy[0] = 0;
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
      await expectUnsupported(async () => assertXlsxArchiveWithinLimits(await zip(name, '<x/>')));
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
    await expectUnsupported(() => assertXlsxArchiveWithinLimits(odt));
    const oversizedMime = await buildOds('<office:document-content/>', 'x'.repeat(300));
    await expectUnsupported(() => assertXlsxArchiveWithinLimits(oversizedMime));
    const polyglot = await buildOds('<office:document-content/>', 'application/vnd.oasis.opendocument.spreadsheet', {
      'xl/workbook.xml': '<workbook/>',
    });
    await expectUnsupported(() => assertXlsxArchiveWithinLimits(polyglot));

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
      + '<table:table-row table:number-rows-repeated="4"><table:table-cell table:number-columns-repeated="2"><text:p>A</text:p></table:table-cell></table:table-row>'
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
    await expectUnsupported(() => assertXlsxArchiveWithinLimits(utf16Fods.buffer));
    await expectUnsupported(() => assertXlsxArchiveWithinLimits(enc.encode('ID;P\nC;Y1;X1;K1\nE').buffer));

    // Legacy BIFF2-5 .xls header remains admitted when bounded
    await assertXlsxArchiveWithinLimits(new Uint8Array([0x09, 0x08, 0x10, 0x00, 0x00, 0x06]).buffer);
  });

  it('bounds HTML colspan/rowspan, malformed/unquoted/case-insensitive attributes, BOM markup, repeat edge values, and non-ZIP aborts', async () => {
    const enc = new TextEncoder();
    const buildOds = (contentXml: string) => {
      const archive = new JSZip();
      archive.file('mimetype', 'application/vnd.oasis.opendocument.spreadsheet', { compression: 'STORE' });
      archive.file('META-INF/manifest.xml', '<manifest:manifest/>');
      archive.file('content.xml', contentXml);
      return archive.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
    };

    // ODS repeat parser edge values: empty/whitespace -> 1, numeric overflow 1e309 -> Infinity,
    // trailing non-numeric suffix "500px" -> parseInt fallback (500), and self-closing repeated row.
    const blankRepeat = await buildOds(
      '<office:document-content><office:body><office:spreadsheet><table:table>'
      + '<table:table-row table:number-rows-repeated="   " table:style-name="ro1">'
      + '<table:table-cell table:number-columns-repeated="" table:style-name="ce1"/>'
      + '</table:table-row>'
      + '<table:table-row table:number-rows-repeated="5"><table:table-cell office:value-type="float" office:value="1"></table:table-cell></table:table-row>'
      + '</table:table></office:spreadsheet></office:body></office:document-content>',
    );
    await assertXlsxArchiveWithinLimits(blankRepeat, 10, 10_000, { maxRows: 6, maxCells: 6 });
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(blankRepeat, 10, 10_000, { maxRows: 5, maxCells: 6 }));
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(blankRepeat, 10, 10_000, { maxRows: 6, maxCells: 5 }));

    const infRepeat = await buildOds(
      '<table:table><table:table-row table:number-rows-repeated="1e309"><table:table-cell/></table:table-row></table:table>',
    );
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(infRepeat, 10, 10_000, { maxRows: 100 }));

    const infColumns = await buildOds(
      '<table:table><table:table-row><table:table-cell table:number-columns-repeated="1e309"/></table:table-row></table:table>',
    );
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(infColumns, 10, 10_000, { maxCells: 100 }));

    const suffixRepeat = await buildOds(
      '<table:table><table:table-row table:number-rows-repeated="500px"><table:table-cell><text:p>A</text:p></table:table-cell></table:table-row></table:table>',
    );
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(suffixRepeat, 10, 10_000, { maxRows: 100 }));

    // Sub-4-byte non-ZIP buffers: empty rejects, 3-byte UTF-8 markup <a> passes both < 4 guards.
    await expectUnsupported(() => assertXlsxArchiveWithinLimits(new ArrayBuffer(0)));
    await assertXlsxArchiveWithinLimits(new Uint8Array([0x3c, 0x61, 0x3e]).buffer);

    // UTF-8 BOM-prefixed HTML markup is admitted, while partial/invalid BOM prefixes are rejected.
    const bomHtml = new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode('<table><tr><td>1</td></tr></table>')]);
    await assertXlsxArchiveWithinLimits(bomHtml.buffer, 10, 10_000, { maxRows: 1, maxCells: 1 });
    await expectUnsupported(() => assertXlsxArchiveWithinLimits(new Uint8Array([0xef, 0x00, 0x00, 0x00]).buffer));
    await expectUnsupported(() => assertXlsxArchiveWithinLimits(new Uint8Array([0xef, 0xbb, 0x00, 0x00]).buffer));

    // HTML colspan/rowspan multiplication, case-insensitive/colon/long/boolean/spaced/garbage attributes,
    // unquoted values, and unclosed tag followed immediately by `<`.
    const richHtml = enc.encode(
      '<table><tr>'
      + '<td colspan=" 0002" rowspan="3" class="a">A</td>'
      + '<th COLSPAN = "2" ROWSPAN= "2" nowrap :colonAttr="x" data-very-long-attribute-name-exceeding-limit="1" /!>B</th>'
      + '<td colspan=3 rowspan=2>C</td>'
      + '<td colspan=2/><td colspan="2"<td colspan=1>D</td>'
      + '</tr></table>',
    );
    // Cells: 2*3 (6) + 2*2 (4) + 3*2 (6) + 2 + 2 = 20; SheetJS takes the last span before a `>`.
    await assertXlsxArchiveWithinLimits(richHtml.buffer, 10, 100_000, { maxRows: 1, maxCells: 20 });
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(richHtml.buffer, 10, 100_000, { maxRows: 1, maxCells: 19 }));

    // HTML colspan*rowspan bomb, >64-char repeat value (both trailing whitespace and overflow), and EOF inside attr-val.
    const spanBomb = enc.encode('<table><tr><td colspan="50" rowspan="50">boom</td></tr></table>');
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(spanBomb.buffer, 10, 100_000, { maxCells: 1_000 }));

    const longSpaceRepeat = enc.encode(`<table><tr><td colspan="1${'0'.repeat(63)} ">x</td></tr></table>`);
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(longSpaceRepeat.buffer, 10, 100_000, { maxCells: 1_000 }));

    const overflowRepeat = enc.encode(`<table><tr><td colspan="${'9'.repeat(65)}">x</td></tr></table>`);
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(overflowRepeat.buffer, 10, 100_000, { maxCells: 1_000 }));

    const truncatedAttrBomb = enc.encode('<table><tr><td colspan="500');
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(truncatedAttrBomb.buffer, 10, 100_000, { maxCells: 100 }));

    // Non-ZIP byte ceiling, immediate abort, and mid-slice abort during 64 KiB chunked scanning.
    const smallHtml = enc.encode('<table><tr><td>1</td></tr></table>');
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(smallHtml.buffer, 10, 10));

    const abortedController = new AbortController();
    abortedController.abort();
    let immediateAbort: unknown;
    try {
      await assertXlsxArchiveWithinLimits(smallHtml.buffer, 10, 100_000, { signal: abortedController.signal });
    } catch (error) {
      immediateAbort = error;
    }
    expect(immediateAbort).to.be.instanceOf(DOMException);
    expect((immediateAbort as DOMException).name).to.equal('AbortError');

    let preScanChecks = 0;
    const preScanSignal = {
      get aborted(): boolean {
        preScanChecks += 1;
        return preScanChecks >= 2;
      },
    } as AbortSignal;
    let preScanAbort: unknown;
    try {
      await assertXlsxArchiveWithinLimits(smallHtml.buffer, 10, 100_000, { signal: preScanSignal });
    } catch (error) {
      preScanAbort = error;
    }
    expect(preScanAbort).to.be.instanceOf(DOMException);
    expect((preScanAbort as DOMException).name).to.equal('AbortError');

    const multiSliceHtml = enc.encode(`${' '.repeat(70_000)}<table><tr><td>1</td></tr></table>`);
    let abortChecks = 0;
    const midScanSignal = {
      get aborted(): boolean {
        abortChecks += 1;
        return abortChecks >= 3;
      },
    } as AbortSignal;
    let midAbort: unknown;
    try {
      await assertXlsxArchiveWithinLimits(multiSliceHtml.buffer, 10, 200_000, { signal: midScanSignal });
    } catch (error) {
      midAbort = error;
    }
    expect(midAbort).to.be.instanceOf(DOMException);
    expect((midAbort as DOMException).name).to.equal('AbortError');
  });

  describe('OpenDocument repeats', () => {
    const buildOds = (rows: string): Promise<ArrayBuffer> => {
      const archive = new JSZip();
      archive.file('mimetype', 'application/vnd.oasis.opendocument.spreadsheet', { compression: 'STORE' });
      archive.file('META-INF/manifest.xml', '<manifest:manifest/>');
      archive.file('content.xml', `<office:document-content><table:table table:name="S">${rows}</table:table></office:document-content>`);
      archive.file('styles.xml', '<office:document-styles/>');
      return archive.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
    };
    const row = (content: string, repeat = ''): string =>
      `<table:table-row table:style-name="ro1"${repeat && ` table:number-rows-repeated="${repeat}"`}>${content}</table:table-row>`;
    const data = row('<table:table-cell office:value-type="string"><text:p>A</text:p></table:table-cell><table:table-cell table:number-columns-repeated="16383"/>');
    const text = '<text:p>A</text:p>';

    it('admits the empty rows and cells that fill the rest of a sheet', async () => {
      for (const filler of [
        '<table:table-cell table:number-columns-repeated="16384"/>',
        '<table:table-cell table:style-name="ce1" table:number-columns-repeated="16384" />',
        '<table:covered-table-cell table:number-columns-repeated="16384"/>',
        '<table:table-cell table:style-name="ce1" table:number-columns-repeated="16384"></table:table-cell>',
      ]) {
        await assertXlsxArchiveWithinLimits(await buildOds(data + row(filler, '1048573') + data));
      }
      await assertXlsxArchiveWithinLimits(await buildOds(`<!-- </table:table-row> -->${data}${row('<table:table-cell/>', '1048573')}`));
    });

    it('counts a repeat or span as SheetJS reads it, or refuses it', async () => {
      const limits = { maxRows: 10, maxCells: 100 };
      const sheet = async (rows: string, columns: string): Promise<unknown> => assertXlsxArchiveWithinLimits(
        await buildOds(row(`<table:table-cell table:number-columns-repeated="${columns}">${text}</table:table-cell>`, rows)), undefined, undefined, limits);
      const page = async (columns: string, rows: string): Promise<unknown> => assertXlsxArchiveWithinLimits(
        new TextEncoder().encode(`<table><tr><td colspan="${columns}" rowspan="${rows}">A</td></tr></table>`).slice().buffer, undefined, undefined, limits);
      for (const value of ['\u00a050', '\ufeff50', '\u300050', '5\u00a0', '0x32', '0b110010', '+50', '50.5']) {
        await expectResourceLimit(() => sheet(value, '1'));
        await expectResourceLimit(() => sheet('3', value));
        await expectResourceLimit(() => page(value, '3'));
        await expectResourceLimit(() => page('3', value));
      }
      // SheetJS reads each of these as one, or as the number in front.
      for (const value of [' ', 'abc', '0', '1', '-5', '1.5', '+5', '5 rows', '0005', ' 5 ']) {
        await sheet(value, '2');
        await sheet('2', value);
        await page(value, value);
      }
    });

    it('expands SheetJS input exactly where it counts a repeat', async () => {
      const { read } = await import('xlsx');
      const stored = async (rows: string): Promise<number> =>
        Object.keys(read(await buildOds(rows), { type: 'array' }).Sheets['S']!).filter(key => !key.startsWith('!')).length;
      for (const [cell, expected] of [
        ['<table:table-cell table:number-columns-repeated="3"/>', 0],
        ['<table:table-cell table:style-name="ce1" table:number-columns-repeated="3"></table:table-cell>', 0],
        ['<table:covered-table-cell table:number-columns-repeated="3"/>', 0],
        [`<table:table-cell table:number-columns-repeated="3">${text}</table:table-cell>`, 12],
        ['<table:table-cell office:value-type="float" office:value="1" table:number-columns-repeated="3"></table:table-cell>', 12],
        ['<table:table-cell table:number-columns-repeated="3"/></table:table-cell>', 12],
      ] as const) {
        const rows = row(cell, '4');
        expect(await stored(rows), cell).to.equal(expected);
        const source = await buildOds(rows);
        if (expected) await expectResourceLimit(() => assertXlsxArchiveWithinLimits(source, 10, 10_000, { maxCells: expected - 1 }));
        else await assertXlsxArchiveWithinLimits(source, 10, 10_000, { maxRows: 1, maxCells: 1 });
      }
    });

    it('still refuses repeated content, however the repeat is written', async () => {
      const cell = `<table:table-cell>${text}</table:table-cell>`;
      const wide = `<table:table-cell table:number-columns-repeated="2000000">${text}</table:table-cell>`;
      for (const bomb of [
        row(cell, '1048573'),
        row(wide),
        row(`<table:table-cell table:number-columns-repeated="16384"/>${cell}`, '1048573'),
        row('<table:table-cell office:value-type="float" office:value="1" table:number-columns-repeated="2000000"></table:table-cell>'),
        row('<table:table-cell table:number-columns-repeated="2000000"/></table:table-cell>'),
        row(`<table:table-cell><table:covered-table-cell table:number-columns-repeated="2000000"/>${text}</table:table-cell>`),
        `<table:table-row table:number-rows-repeated="1048573"/>${cell}`,
        row(`<!--</table:table-row><table:table-row>-->${cell}`, '1048573'),
        row(`<x:y a="</table:table-row>"/>${cell}`, '1048573'),
        row(`<TABLE:TABLE-ROW>${cell}`, '1048573'),
        row(`<table:table-row a='1'>${cell}`, '1048573'),
        row(`<table:table-row a = "1">${cell}`, '1048573'),
        row(`<table:table-row a="1"b="2">${cell}`, '1048573'),
        row(`<table:table-row / a="1">${cell}`, '1048573'),
        row(`<a:b:table-row>${cell}`, '1048573'),
        row(`</table:table-row x>${cell}`, '1048573'),
        row(`<<!-- -->table:table-row>${cell}`),
        `<table:table-row_x table:number-rows-repeated="1048573">${cell}</table:table-row_x>`,
        `<1:table-row number-rows-repeated="1048573">${cell}</1:table-row>`,
        `<table-row number-rows-repeated_x="1048573">${cell}</table-row>`,
        `<\u884c number-rows-repeated="1048573">${cell}</\u884c>`,
      ]) {
        const source = await buildOds(bomb);
        await expectResourceLimit(() => assertXlsxArchiveWithinLimits(source));
      }
    });
  });

  it('counts UTF-16 markup in an exempt binary part, whichever byte order', async () => {
    const rows = '<worksheet><sheetData><row><c/></row><row><c/></row></sheetData></worksheet>';
    for (const littleEndian of [true, false]) {
      const view = new DataView(new ArrayBuffer(2 + rows.length * 2));
      view.setUint16(0, 0xfeff, littleEndian);
      [...rows].forEach((char, index) => view.setUint16(2 + index * 2, char.charCodeAt(0), littleEndian));
      for (const name of ['xl/printerSettings/sheet1.xml', 'xl/model/item.data']) {
        const source = await new JSZip().file(name, view.buffer).generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
        await assertXlsxArchiveWithinLimits(source, 10, 10_000, { maxRows: 2, maxCells: 2 });
        await expectResourceLimit(() => assertXlsxArchiveWithinLimits(source, 10, 10_000, { maxRows: 1 }));
        await expectResourceLimit(() => assertXlsxArchiveWithinLimits(source, 10, 10_000, { maxXmlNodes: 5 }));
      }
    }
  });

  it('counts the spans of an HTML table wherever SheetJS reads them', async () => {
    const page = (table: string): ArrayBuffer => new TextEncoder().encode(table).slice().buffer;
    const { read, utils } = await import('xlsx');
    /** Whether SheetJS moves a later cell far to the right, or merges rows. */
    const isRead = (table: string): boolean => {
      const sheet = Object.values(read(page(table), { type: 'array' }).Sheets).at(-1)!;
      return utils.decode_range(sheet['!ref']!).e.c >= 200 || (sheet['!merges'] ?? []).some(({ s, e }) => e.r > s.r || e.c - s.c > 100);
    };
    const row = (cell: string): string => `<table><tr>${cell}<td>B</td></tr></table>`;
    const spaces = ['', ' ', '\t', '\n', '\f', '\v', '\u00a0', '\u3000', '\ufeff', '\u2028'];
    const tables = ['colspan', 'rowspan'].flatMap(name => [
      ...spaces.flatMap(space => [`<td ${name}${space}="200">A</td>`, `<td ${name}=${space}200>A</td>`, `<td class="a"${space || ' '}${name}="200">A</td>`]),
      `<td ${name.toUpperCase()}="200">A</td>`, `<td x:${name}="200">A</td>`, `<td ${name}_2="200">A</td>`, `<td ${name}='200'>A</td>`,
      `<td ${name.slice(0, 3)}<!-- > -->${name.slice(3)}="200">A</td>`, `<td title="a<b" ${name}="200">A</td>`, `<td\u00a0${name}="200" >A</td>`, `<td a="1"\u3000${name}="200" b="1">A</td>`,
    ]).map(row).concat('<table><tr><td>0</td><b colspan="200"><td>A</td><td>B</td></tr></table>',
      '<table><tr><td>0</td> x colspan="200" <td>A</td><td>B</td></tr></table>', '<!-- <table> --><tr><td colspan="200">A</td><td>B</td></tr></table>',
      '<!-- <table></table> --><table><tr><td colspan="200">A</td><td>B</td></tr></table>',
      '<!-- <table><tr><td col<!-- -->span="200">A</td><td>B</td></tr></table>', '<table><tr><td title=">A</td><td colspan="200">A</td><td class="">B</td></tr></table>',
      ...['td', 'th'].flatMap(cell => ['colspan=200', "colspan='200'", 'rowspan=200'].map(span => `<table><tr><${cell} a=" ${span}>A</${cell}><td>B</td></tr></table>`)),
      ...['</table>', '</td><td>B</td></tr></table>', '<tr><td>B</td></tr></table>'].flatMap(rest => ['colspan', 'rowspan'].map(name => `<table><tr><td a=" ${name}=200"${rest}`)));
    for (const table of tables) {
      expect(isRead(table), `${JSON.stringify(table)} is read`).to.equal(true);
      await expectResourceLimit(() => assertXlsxArchiveWithinLimits(page(table), undefined, undefined, { maxCells: 100 }));
    }
    for (const table of [row('<td colspan="2" rowspan="3">A</td>'), row('<td title="colspan = 200 > 100">A</td>'), row('<!-- <td colspan="200"> --><td>A</td>'),
      row('<td>Set colspan=2000000 to span wide</td>'), row('<td><code>colspan="5000" rowspan="5000"</code></td>'), row('<td>a > b colspan=500000</td>'), row('<td>a < b colspan=500000</td>'), row('<td>He said "colspan=500" > 5</td>'), row(`<td title="it's">5 > 3 "</td>`),
      row('<td title="\u540d\u524d\u3000colspan" class=\u5e33\u7968>\u58f2\u4e0a\u3000\u5408\u8a08</td><td>\u0627\u0644\u0645\u062c\u0645\u0648\u0639\u00a0</td>'), `<p colspan="200">Text</p>${row('<td>A</td>')}`]) {
      await assertXlsxArchiveWithinLimits(page(table), undefined, undefined, { maxCells: 100 });
    }
  });

  it('counts every span that SheetJS reads in a sloppy table', async () => {
    const { read } = await import('xlsx');
    const pieces = ['<tr>', '<tr a="', '<td', '<td>', '<th ', '</td>', '</th>', '</table', ' colspan=200', ' colspan="200"', " rowspan='200'", ' a="', " b='", ' x:colspan=200',
      '"', "'", '>', '>', '<', ' ', '\u00a0', 'A', '<!--', '-->', ':', '=', '/'];
    let seed = 39;
    const next = (count: number): number => (seed = (seed * 48_271) % 2_147_483_647) % count;
    let found = 0;
    for (let run = 0; run < 6_000; run++) {
      const table = `<table><tr><td${Array.from({ length: 2 + next(8) }, () => pieces[next(pieces.length)]).join('')}${next(2) ? '>A</td><td>B</td></tr>' : ''}</table>`;
      const source = new TextEncoder().encode(table);
      let merged = false;
      try {
        merged = Object.values(read(source, { type: 'array' }).Sheets).some(sheet => (sheet['!merges'] ?? []).some(({ s, e }) => e.r - s.r > 100 || e.c - s.c > 100));
      } catch { /* SheetJS reads nothing of it. */ }
      if (!merged) continue;
      found++;
      await expectResourceLimit(() => assertXlsxArchiveWithinLimits(source.slice().buffer, undefined, undefined, { maxCells: 100 }));
    }
    expect(found).to.be.above(200);
  });

  it('leaves tables without a plain end to SheetJS, which reads none of them', async () => {
    const { read } = await import('xlsx');
    const rows = '<tr><td colspan="200">A</td><td>B</td></tr>';
    for (const table of [`<!-- <table></table> --><table>${rows}`, `<!-- <table></table> --><table>${rows}</table >`, `<table></table><table>${rows}`, `<table>${rows}</table >`]) {
      expect(() => read(new TextEncoder().encode(table), { type: 'array' }), table).to.throw('could not find <table>');
    }
  });

  it('finds markup in a binary part however its bytes arrive', async () => {
    const pack = (name: string, content: Uint8Array): Promise<ArrayBuffer> =>
      new JSZip().file(name, content).generateAsync({ type: 'arraybuffer' });
    const encode = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
    const rows = '<row><c/></row><row><c/></row>';
    // The markup comes long after the first piece that the archive reader hands over.
    const filler = 'x'.repeat(300_000);
    const wide = Uint8Array.from([0xff, 0xfe, ...encode(filler + rows).flatMap((code) => [code, 0])]);
    for (const content of [Uint8Array.from(encode(filler + rows)), wide]) {
      const source = await pack('xl/model/item.data', content);
      await assertXlsxArchiveWithinLimits(source, 10, 1_000_000, { maxRows: 2, maxCells: 1_000_000 });
      await expectResourceLimit(() => assertXlsxArchiveWithinLimits(source, 10, 1_000_000, { maxXmlNodes: 3 }));
    }
    // Shorter than a byte order mark.
    await assertXlsxArchiveWithinLimits(await pack('xl/model/item.data', Uint8Array.of(0x3c)), 10, 10_000);
  });

  it('reads an HTML table behind a document type, sloppy attributes and trailing text', async () => {
    const source = Uint8Array.from('<!DOCTYPE html><table><tr><td d\u00e9="1" colspan="2" / / title="a<b">1</td></tr></table> and text',
      (char) => char.charCodeAt(0)).buffer;
    await assertXlsxArchiveWithinLimits(source, 10, 10_000, { maxRows: 1, maxCells: 2 });
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(source, 10, 10_000, { maxCells: 1 }));
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(source, 10, 10_000, { maxRows: 0 }));
  });

  it('counts a non-ZIP workbook as SheetJS decodes invalid UTF-8', async () => {
    const latin = (text: string): ArrayBuffer => Uint8Array.from(text, char => char.charCodeAt(0)).buffer;
    const flat = (hidden: string): ArrayBuffer => latin('<?xml version="1.0"?><office:document><office:body><office:spreadsheet>'
      + `<table:table table:name="S">${hidden}</table:table></office:spreadsheet></office:body></office:document>`);
    const row = '<table:table-row table:number-rows-repeated="50"><table:table-cell office:value-type="float" office:value="1"/></table:table-row>';
    const limits = { maxRows: 5, maxCells: 5 };
    // The lead byte takes the "<" of the comment, so its content is live markup.
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(flat(`\u00c3<!-- >${row.replace('/></', '>1</table:table-cell></')}-->`), 10, 10_000, limits));
    // An overlong form of "<".
    const overlong = '<table:table-row/>'.repeat(6).replaceAll('<', '\u00c0\u00bc');
    await expectResourceLimit(() => assertXlsxArchiveWithinLimits(flat(overlong), 10, 10_000, limits));
    await assertXlsxArchiveWithinLimits(flat(`<!-- ${row} -->`), 10, 10_000, limits);
  });
});
