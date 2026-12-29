import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import * as XLSX from 'xlsx';
import type { LyraSpreadsheetViewer } from '../../lr-spreadsheet-viewer.js';
import '../../lr-spreadsheet-viewer.js';
import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import { arrayBufferOf, buildWorkbook, inlineRow } from './fixtures/native-xlsx-fixture.js';
import { loadNativeXlsxReaderCached } from './xlsx-native-support.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';

const NO_READER_WARNING = '<lr-spreadsheet-viewer> could not read a workbook: its optional xlsx peer did not load, and the built-in .xlsx reader needs both the fflate and saxes peers and reads only .xlsx.';

interface ReaderSeams {
  loadLibrary: () => Promise<unknown>;
  loadNativeReader: () => Promise<unknown>;
}

function serve(bytes: Uint8Array): () => void {
  const original = window.fetch;
  window.fetch = async () => new Response(arrayBufferOf(bytes));
  return () => { window.fetch = original; };
}

async function viewer(options: { sheetJs: boolean; native: boolean; maxRows?: number }): Promise<{ el: LyraSpreadsheetViewer; nativeLoads: () => number }> {
  const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer max-rows=${options.maxRows ?? 10000}></lr-spreadsheet-viewer>`);
  const seams = el as unknown as ReaderSeams;
  let nativeLoads = 0;
  if (!options.sheetJs) seams.loadLibrary = async () => null;
  seams.loadNativeReader = async () => { nativeLoads++; return options.native ? loadNativeXlsxReaderCached() : null; };
  return { el, nativeLoads: () => nativeLoads };
}

function dataRows(el: LyraSpreadsheetViewer): Element[] {
  return [...el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('[part="data-row"]') ?? []];
}

function grid(el: LyraSpreadsheetViewer): string[][] {
  return [el.shadowRoot!.querySelector('[part="header-row"]')!, ...dataRows(el)]
    .map((row) => [...row.querySelectorAll('[part~="cell"]')].map((cell) => cell.textContent!.trim()));
}

const PEOPLE = buildWorkbook({
  sharedStrings: ['Name', 'Joined'],
  styles: '<cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs>',
  sheets: [
    { name: 'People', data: '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t>Active</t></is></c></row>'
      + '<row r="2"><c r="A2" t="inlineStr"><is><t>Ada</t></is></c><c r="B2" s="1"><v>45292</v></c><c r="C2" t="b"><v>1</v></c></row>' },
    { name: 'Totals', data: inlineRow(1, ['Count']) + inlineRow(2, [1]) },
  ],
});

describe('lr-spreadsheet-viewer built-in .xlsx reader', () => {
  it('renders a workbook through the built-in reader when the SheetJS peer is unavailable', async () => {
    const { el, nativeLoads } = await viewer({ sheetJs: false, native: true });
    const restore = serve(PEOPLE);
    try {
      const warnings = await captureDevWarnings(async () => {
        const loaded = oneEvent(el, 'lr-load');
        el.src = 'https://example.test/people.xlsx';
        await loaded;
        await waitUntil(() => dataRows(el).length === 1, 'native rows');
      });
      expect(warnings, 'a workbook the built-in reader reads raises no missing-peer diagnostic').to.deep.equal([]);
      expect(nativeLoads()).to.equal(1);
      expect(grid(el)).to.deep.equal([['Name', 'Joined', 'Active'], ['Ada', 'Jan 1, 2024', 'true']]);
      expect([...el.shadowRoot!.querySelectorAll('lr-tab')].map((tab) => tab.textContent)).to.deep.equal(['People', 'Totals']);
      expect(await el.search('ada')).to.equal(1);
    } finally {
      restore();
    }
  });

  for (const sheetJs of [false, true]) {
    it(`shows midnight and the first day of a 1904 workbook apart ${sheetJs ? 'with' : 'without'} SheetJS`, async () => {
      const sheet = XLSX.utils.aoa_to_sheet([['Time', 'Date'], [0, 0]]);
      Object.assign(sheet['A2'], { z: 'h:mm' });
      Object.assign(sheet['B2'], { z: 'm/d/yy' });
      const book = { SheetNames: ['Epoch'], Sheets: { Epoch: sheet }, Workbook: { WBProps: { date1904: true } } };
      const { el } = await viewer({ sheetJs, native: true });
      const restore = serve(new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer));
      try {
        el.src = 'https://example.test/epoch.xlsx';
        await waitUntil(() => dataRows(el).length === 1, 'rows');
        const midnight = new Intl.DateTimeFormat('en', { timeZone: 'UTC', timeStyle: 'short' }).format(0);
        expect(grid(el)).to.deep.equal([['Time', 'Date'], [midnight, 'Jan 1, 1904']]);
        expect(await el.search('1904')).to.equal(1);
      } finally {
        restore();
      }
    });
  }

  for (const sheetJs of [false, true]) {
    it(`counts populated rows from the start of the sheet at the row limit ${sheetJs ? 'with' : 'without'} SheetJS`, async () => {
      const sheet = XLSX.utils.sheet_add_aoa({}, [['Name', 'Qty'], ['a', 1], ['b', 2]], { origin: 'C3' });
      sheet['!ref'] = 'C3:D5';
      const { el } = await viewer({ sheetJs, native: true, maxRows: 3 });
      const book = { SheetNames: ['Sales'], Sheets: { Sales: sheet } };
      const restore = serve(new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer));
      try {
        el.src = 'https://example.test/offset.xlsx';
        await waitUntil(() => dataRows(el).length > 0, 'rows');
        expect(grid(el)).to.deep.equal([['Name', 'Qty'], ['a', '1'], ['b', '2']]);
        expect(await el.scrollToAnchor({ kind: 'cell-range', range: 'Sales!D5' })).to.equal(true);
      } finally {
        restore();
      }
    });

    it(`counts references as the workbook does in a sheet that starts at C5 ${sheetJs ? 'with' : 'without'} SheetJS`, async () => {
      const sheet = XLSX.utils.sheet_add_aoa({}, [['Name', 'Qty'], ['a', 1], ['b', 2]], { origin: 'C5' });
      sheet['!ref'] = 'C5:D7';
      const { el } = await viewer({ sheetJs, native: true, maxRows: 3 });
      const jump = (range: string, found = true) => {
        Object.assign(el, { anchorTimeoutMs: found ? 2000 : 0 });
        return el.scrollToAnchor({ kind: 'cell-range', range });
      };
      el.highlights = [
        { id: 'cell', anchor: { kind: 'cell-range', range: 'D6' } },
        { id: 'head', anchor: { kind: 'cell-range', range: 'C5' } },
        { id: 'outside', anchor: { kind: 'cell-range', range: 'A1' } },
      ];
      const restore = serve(new Uint8Array(XLSX.write({ SheetNames: ['S'], Sheets: { S: sheet } }, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer));
      try {
        el.src = 'https://example.test/offset.xlsx';
        await waitUntil(() => dataRows(el).length === 2, 'rows');
        const marked = [el.shadowRoot!.querySelector('[part="header-row"]')!, ...dataRows(el)]
          .flatMap((row) => [...row.querySelectorAll('[part~="cell-highlight"]')].map((cell) => cell.textContent!.trim()));
        expect(marked).to.deep.equal(['Name', '1']);
        for (const [range, found] of [['C5', true], ['D7', true], ['A1:D6', true], ['A1', false], ['B6', false], ['C8', false], ['E5', false]] as const) {
          expect(await jump(range, found), range).to.equal(found);
        }
        expect(await el.search('b')).to.equal(1);

        el.workbook = { sheets: [{ name: 'S', rows: [['Name', 'Qty'], ['a', 1]] }] };
        await waitUntil(() => dataRows(el).length === 1, 'in-memory rows');
        expect(await jump('A1')).to.equal(true);
        expect(await jump('C5', false)).to.equal(false);
      } finally {
        restore();
      }
    });
  }

  it('checks both limits when the sheet starts below the rows read by SheetJS', async () => {
    for (const end of ['D8', 'G6']) {
      const sheet: XLSX.WorkSheet = { '!ref': `C5:${end}`, C5: { t: 's', v: 'Name' }, [end]: { t: 'n', v: 1 } };
      const book = { SheetNames: ['Sales'], Sheets: { Sales: sheet } };
      const { el } = await viewer({ sheetJs: true, native: true, maxRows: 3 });
      el.maxColumns = 3;
      const restore = serve(new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer));
      try {
        const failed = oneEvent(el, 'lr-render-error');
        el.src = 'https://example.test/offset.xlsx';
        const event = await failed as CustomEvent<{ error: unknown }>;
        expect(event.detail.error instanceof LyraResourceLimitError, end).to.equal(true);
      } finally {
        restore();
      }
    }
  });

  it('re-runs a search issued while the built-in reader is loading', async () => {
    const { el } = await viewer({ sheetJs: false, native: true });
    const seams = el as unknown as ReaderSeams;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    seams.loadNativeReader = async () => { await gate; return loadNativeXlsxReaderCached(); };
    const restore = serve(PEOPLE);
    try {
      const counts: number[] = [];
      el.addEventListener('lr-search-change', (event) => counts.push((event as CustomEvent<{ matchCount: number }>).detail.matchCount));
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/people.xlsx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="spinner"]') !== null, 'loading');
      expect(await el.search('ada')).to.equal(0);
      release();
      await loaded;
      await waitUntil(() => counts.includes(1), 'search re-run after load');
    } finally {
      restore();
    }
  });

  it('discards a built-in read that a newer source or a cancelled read supersedes', async () => {
    const restore = serve(PEOPLE);
    try {
      for (const outcome of ['superseded-load', 'superseded-read', 'cancelled'] as const) {
        const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`);
        const seams = el as unknown as ReaderSeams;
        let loads = 0;
        seams.loadLibrary = async () => null;
        seams.loadNativeReader = async () => {
          loads++;
          const reader = await loadNativeXlsxReaderCached();
          if (outcome === 'superseded-load' && loads === 1) {
            el.src = 'https://example.test/second.xlsx';
            await el.updateComplete;
          }
          return {
            read: async (...args: Parameters<NonNullable<typeof reader>['read']>) => {
              if (outcome === 'cancelled' && loads === 1) return null;
              const sheets = await reader!.read(...args);
              if (outcome === 'superseded-read' && loads === 1) el.src = 'https://example.test/second.xlsx';
              return sheets;
            },
          };
        };
        let loaded = 0;
        el.addEventListener('lr-load', () => { loaded++; });
        el.src = 'https://example.test/first.xlsx';
        if (outcome === 'cancelled') {
          await waitUntil(() => loads === 1, outcome);
          await new Promise((resolve) => setTimeout(resolve, 50));
          expect(loaded, outcome).to.equal(0);
          expect(dataRows(el).length, outcome).to.equal(0);
        } else {
          await waitUntil(() => loaded === 1 && dataRows(el).length === 1, outcome);
          expect(loads, outcome).to.equal(2);
        }
      }
    } finally {
      restore();
    }
  });

  it('keeps SheetJS as the reader whenever it loads and never loads the built-in reader', async () => {
    const { el, nativeLoads } = await viewer({ sheetJs: true, native: true });
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Share'], [0.25]]), 'Formatted');
    book.Sheets['Formatted']!['A2']!.z = '0%';
    const restore = serve(new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer));
    try {
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/formatted.xlsx';
      await loaded;
      await waitUntil(() => dataRows(el).length === 1, 'SheetJS rows');
      // Only SheetJS renders a workbook number format's text.
      expect(grid(el)).to.deep.equal([['Share'], ['25%']]);
      expect(nativeLoads()).to.equal(0);
    } finally {
      restore();
    }
  });

  it('shows the localized unavailable message when neither reader loads', async () => {
    const { el } = await viewer({ sheetJs: false, native: false });
    const restore = serve(PEOPLE);
    try {
      const warnings = await captureDevWarnings(async () => {
        const failed = oneEvent(el, 'lr-render-error');
        el.src = 'https://example.test/people.xlsx';
        await failed;
        await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'unavailable fallback');
      });
      expect(warnings).to.deep.equal([NO_READER_WARNING]);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Spreadsheet preview is unavailable.');
    } finally {
      restore();
    }
  });

  it('leaves a legacy binary workbook to SheetJS, reporting the preview unavailable', async () => {
    const { el } = await viewer({ sheetJs: false, native: true });
    const restore = serve(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
    try {
      const warnings = await captureDevWarnings(async () => {
        const failed = oneEvent(el, 'lr-render-error');
        el.src = 'https://example.test/legacy.xls';
        await failed;
        await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'legacy fallback');
      });
      expect(warnings).to.deep.equal([NO_READER_WARNING]);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Spreadsheet preview is unavailable.');
    } finally {
      restore();
    }
  });

  it('fails closed with the localized limit and load-failure messages', async () => {
    for (const [bytes, maxRows, message, limited] of [
      [PEOPLE, 1, 'This document is too large to preview.', true],
      [buildWorkbook({ sheets: [{ name: 'S', data: '<row r="1"><c r="A1"><v>1</v></row>' }] }), 10000, 'Failed to load document.', false],
      [buildWorkbook({ sheets: [{ name: 'S', data: '' }], omit: ['xl/workbook.xml'] }), 10000, 'Failed to load document.', false],
    ] as const) {
      const { el } = await viewer({ sheetJs: false, native: true, maxRows });
      const restore = serve(bytes);
      try {
        const failed = oneEvent(el, 'lr-render-error');
        el.src = 'https://example.test/broken.xlsx';
        const event = await failed as CustomEvent<{ error: unknown }>;
        await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, message);
        expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(message);
        expect(event.detail.error instanceof LyraResourceLimitError, message).to.equal(limited);
        expect(el.shadowRoot!.querySelectorAll('[part="sheet"]').length).to.equal(0);
      } finally {
        restore();
      }
    }
  });
});
