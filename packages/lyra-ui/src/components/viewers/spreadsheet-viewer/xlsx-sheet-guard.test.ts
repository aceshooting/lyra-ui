import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import * as XLSX from 'xlsx';
import '../../lr-spreadsheet-viewer.js';
import type { LyraSpreadsheetViewer } from '../../lr-spreadsheet-viewer.js';
import { buildCfbf } from '../../../../test/cfbf-fixture.js';
import { assertXlsxArchiveWithinLimits, readableSpreadsheetSource } from './xlsx-resource-guard.js';
import { assertDistinctWorksheets, type SpreadsheetOverview } from './xlsx-sheet-guard.js';

const LOADED = 'Widget';
const FAILED = 'Failed to load document.';
const TOO_LARGE = 'This document is too large to preview.';

function workbook(bookType: XLSX.BookType, sheets = 2): ArrayBuffer {
  const book = XLSX.utils.book_new();
  for (let index = 1; index <= sheets; index++) {
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Item', 'Amount'], ['Widget', index]]), `Sheet ${index}`);
  }
  return XLSX.write(book, { type: 'array', bookType }) as ArrayBuffer;
}

/** The archive with its text parts changed by `edit`, which also gives each part its name. */
function rewrite(source: ArrayBuffer, edit: (name: string, text: string) => [name: string, text: string]): ArrayBuffer {
  return zipSync(Object.fromEntries(Object.entries(unzipSync(new Uint8Array(source))).map(([name, bytes]) => {
    const [renamed, text] = edit(name, strFromU8(bytes));
    return [renamed, strToU8(text)];
  }))).slice().buffer;
}
const relationships = (edit: (text: string) => string): ArrayBuffer => rewrite(workbook('xlsx'), (name, text) =>
  [name, name === 'xl/_rels/workbook.xml.rels' ? edit(text) : text]);

/** What the viewer shows for a file: a cell of the first table, or its message. */
async function shown(source: ArrayBuffer): Promise<string> {
  const original = window.fetch;
  window.fetch = () => Promise.resolve(new Response(source));
  try {
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`);
    const settled = Promise.race([oneEvent(el, 'lr-load'), oneEvent(el, 'lr-render-error')]);
    el.src = 'https://example.test/book';
    await settled;
    const text = (): string => [
      el.shadowRoot!.querySelector('[part="error"]')?.textContent ?? '',
      ...[...el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('[part~="cell"]') ?? []].map(cell => cell.textContent),
    ].join(' ').trim();
    await waitUntil(() => text() !== '', 'shown');
    return text().includes(LOADED) ? LOADED : text();
  } finally {
    window.fetch = original;
  }
}

describe('sheets and files that a spreadsheet lists', () => {
  for (const bookType of ['xls', 'biff5', 'xlsx', 'xlsm', 'xlsb', 'ods'] as const) {
    it(`opens an ordinary ${bookType} workbook`, async () => {
      expect(await shown(workbook(bookType))).to.equal(LOADED);
    });
  }

  it('checks a legacy workbook with the bounded reader before the peer sees it', async () => {
    const records = readableSpreadsheetSource(workbook('xls'), 1_000_000);
    expect(XLSX.read(records, { type: 'array' }).SheetNames).to.deep.equal(['Sheet 1', 'Sheet 2']);

    const version = new Uint8Array(workbook('xls'));
    version.set([0, 0, 0, 0], 24);
    const chain = new Uint8Array(workbook('xls'));
    const fat = (new DataView(chain.buffer).getUint32(76, true) + 1) * 512;
    const workbookStart = [...Array(128).keys()].find(sector => new DataView(chain.buffer).getUint32(fat + sector * 4, true) === sector + 1)!;
    // The refused archive stays small even for a reader that ignores the version.
    const archive = new Uint8Array(512 + workbook('xlsx').byteLength);
    archive.set(version.subarray(0, 512));
    archive.set(new Uint8Array(workbook('xlsx')), 512);
    for (const [name, source] of [
      ['another version', version.buffer], ['an archive behind the header', archive.buffer],
      ['no workbook', buildCfbf([{ name: 'Other', type: 2, data: strToU8('text') }])],
      ['another format inside', buildCfbf([{ name: 'Workbook', type: 2, data: new Uint8Array(workbook('xlsx')) }])],
    ] as const) expect(await shown(source), name).to.equal(FAILED);
    // Only the bounded reader gets this one: the peer has no end for it.
    new DataView(chain.buffer).setUint32(fat + (workbookStart + 1) * 4, workbookStart, true);
    expect(() => readableSpreadsheetSource(chain.buffer, 1_000_000)).to.throw('FAT sector chain');
    expect(() => readableSpreadsheetSource(workbook('xls'), 1_000)).to.throw('size limit');
  });

  it('refuses a part stored under the prefix that the peer removes', async () => {
    for (const prefix of ['Root Entry/', '/Root Entry/', 'root entry\\']) {
      const source = rewrite(workbook('ods'), (name, text) => [name === 'mimetype' ? name : `${prefix}${name}`, text]);
      const error = await assertXlsxArchiveWithinLimits(source).then(() => undefined, (reason: unknown) => reason);
      expect(error, prefix).to.be.instanceOf(Error);
    }
    const mixed = rewrite(workbook('ods'), (name, text) => [name === 'styles.xml' ? '[Content_Types].xml' : name, text]);
    expect(await shown(mixed)).to.equal(FAILED);
  });

  it('refuses a worksheet that is listed twice, whatever its address looks like', async () => {
    for (const address of ['worksheets/sheet1.xml', '/xl/worksheets/sheet1.xml', 'xl/worksheets/sheet1.xml', 'worksheets\\sheet1.xml', 'WORKSHEETS/sheet1.xml', 'worksheets/sheet&#49;.xml']) {
      expect(await shown(relationships(text => text.replace('worksheets/sheet2.xml', address))), address).to.equal(FAILED);
    }
    const sameId = rewrite(workbook('xlsx'), (name, text) => [name, name === 'xl/workbook.xml' ? text.replace('r:id="rId2"', 'r:id="rId1"') : text]);
    expect(await shown(sameId), 'same id').to.equal(FAILED);
  });

  it('applies the sheet limit before the worksheets are read', async () => {
    expect(await shown(workbook('xlsx', 257))).to.equal(TOO_LARGE);
    const read = (bookType: XLSX.BookType, max: number): void => assertDistinctWorksheets(
      XLSX.read(workbook(bookType, 3), { type: 'array', sheets: [], bookFiles: true }) as SpreadsheetOverview, max);
    for (const bookType of ['xlsx', 'xlsb'] as const) {
      expect(() => read(bookType, 3), bookType).not.to.throw();
      expect(() => read(bookType, 2), bookType).to.throw('too many sheets');
    }
  });
});
