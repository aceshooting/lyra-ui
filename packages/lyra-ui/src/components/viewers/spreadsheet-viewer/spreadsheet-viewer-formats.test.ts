import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import type { LyraSpreadsheetViewer } from '../../lr-spreadsheet-viewer.js';
import '../../lr-spreadsheet-viewer.js';
import { loadNativeXlsxReaderCached } from './xlsx-native-support.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';

interface ReaderSeams {
  loadLibrary: () => Promise<unknown>;
  loadNativeReader: () => Promise<unknown>;
}

function dataRows(el: LyraSpreadsheetViewer): Element[] {
  return [...el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('[part="data-row"]') ?? []];
}

function grid(el: LyraSpreadsheetViewer): string[][] {
  return [el.shadowRoot!.querySelector('[part="header-row"]')!, ...dataRows(el)]
    .map((row) => [...row.querySelectorAll('[part~="cell"]')].map((cell) => cell.textContent!.trim()));
}

function makeWorkbook(bookType: 'xlsm' | 'xlsb' | 'ods'): ArrayBuffer {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Item', 'Amount'], ['Widget', 42]]), 'Summary');
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Region', 'Count'], ['North', 7]]), 'Regions');
  return XLSX.write(book, { type: 'array', bookType }) as ArrayBuffer;
}

describe('lr-spreadsheet-viewer xlsm, xlsb, and ods formats', () => {
  for (const format of ['xlsm', 'xlsb', 'ods'] as const) {
    it(`renders a .${format} workbook through SheetJS`, async () => {
      const bytes = makeWorkbook(format);
      const original = window.fetch;
      window.fetch = async () => new Response(bytes);
      try {
        const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`);
        const loaded = oneEvent(el, 'lr-load');
        el.src = `https://example.test/report.${format}`;
        await loaded;
        await waitUntil(() => dataRows(el).length === 1, `${format} rows`);
        expect(grid(el)).to.deep.equal([['Item', 'Amount'], ['Widget', '42']]);
        expect([...el.shadowRoot!.querySelectorAll('lr-tab')].map((tab) => tab.textContent)).to.deep.equal(['Summary', 'Regions']);
      } finally {
        window.fetch = original;
      }
    });
  }

  it('reads .xlsm through the built-in XML reader when SheetJS is unavailable, and reports .xlsb and .ods unavailable', async () => {
    const xlsmZip = await JSZip.loadAsync(makeWorkbook('xlsm'));
    xlsmZip.file('xl/vbaProject.bin', new Uint8Array([0x01, 0x02, 0x03, 0x04]));
    const xlsmBytes = await xlsmZip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
    const xlsbBytes = makeWorkbook('xlsb');
    const odsBytes = makeWorkbook('ods');

    const original = window.fetch;
    try {
      window.fetch = async () => new Response(xlsmBytes);
      const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer max-rows="12000"></lr-spreadsheet-viewer>`);
      const seams = el as unknown as ReaderSeams;
      seams.loadLibrary = async () => null;
      seams.loadNativeReader = () => loadNativeXlsxReaderCached();
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/macros.xlsm';
      await loaded;
      await waitUntil(() => dataRows(el).length === 1, 'xlsm native rows');
      expect(grid(el)).to.deep.equal([['Item', 'Amount'], ['Widget', '42']]);

      for (const [name, payload] of [['binary.xlsb', xlsbBytes], ['open.ods', odsBytes]] as const) {
        window.fetch = async () => new Response(payload);
        const target = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`);
        const targetSeams = target as unknown as ReaderSeams;
        targetSeams.loadLibrary = async () => null;
        targetSeams.loadNativeReader = () => loadNativeXlsxReaderCached();
        await captureDevWarnings(async () => {
          const failed = oneEvent(target, 'lr-render-error');
          target.src = `https://example.test/${name}`;
          await failed;
        });
        await waitUntil(() => target.shadowRoot!.querySelector('[part="error"]') !== null, name);
        expect(target.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Spreadsheet preview is unavailable.');
      }
    } finally {
      window.fetch = original;
    }
  });

  it('renders text and UTF-16 .xls exports, limits their rows, and does not call another format too large', async () => {
    const utf16 = (text: string): ArrayBuffer => new Uint16Array([0xfeff, ...[...text].map((char) => char.charCodeAt(0))]).buffer;
    const original = window.fetch;
    try {
      for (const [bytes, rows, message] of [
        [new TextEncoder().encode('Item\tAmount\nWidget\t42\n').buffer, [['Item', 'Amount'], ['Widget', '42']], ''],
        [utf16('Item\tAmount\n\u0639\u0645\u0644\t42\n'), [['Item', 'Amount'], ['\u0639\u0645\u0644', '42']], ''],
        [utf16('<table><tr><td>Item</td></tr><tr><td>\u0639</td></tr></table>'), [['Item'], ['\u0639']], ''],
        [new TextEncoder().encode('a\n'.repeat(6)).buffer, null, 'This document is too large to preview.'],
        [new TextEncoder().encode('ID;P\nC;Y1;X1;K1\nE').buffer, null, 'Failed to load document.'],
      ] as const) {
        window.fetch = async () => new Response(bytes);
        const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer max-rows="5"></lr-spreadsheet-viewer>`);
        const settled = oneEvent(el, rows ? 'lr-load' : 'lr-render-error');
        el.src = 'https://example.test/export.xls';
        await settled;
        if (rows) {
          await waitUntil(() => dataRows(el).length === 1, 'text rows');
          expect(grid(el)).to.deep.equal(rows);
        } else {
          await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, message);
          expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(message);
        }
      }
    } finally {
      window.fetch = original;
    }
  });
});
