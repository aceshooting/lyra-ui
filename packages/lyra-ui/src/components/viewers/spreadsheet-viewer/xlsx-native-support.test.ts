import { expect } from '@open-wc/testing';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { clearNativeXlsxReaderCache, isZipWorkbook, loadNativeXlsxReaderCached, overrideNativeXlsxPeers, warnNoSpreadsheetReader } from './xlsx-native-support.js';
import { arrayBufferOf, buildWorkbook, inlineRow } from './fixtures/native-xlsx-fixture.js';

afterEach(() => {
  overrideNativeXlsxPeers();
  clearNativeXlsxReaderCache();
});

it('loads the built-in reader from the real fflate and saxes peers', async () => {
  const reader = await loadNativeXlsxReaderCached();
  expect(reader).to.not.equal(null);
  const sheets = await reader!.read(arrayBufferOf(buildWorkbook({ sheets: [{ name: 'One', data: inlineRow(1, ['a', 1]) }] })),
    { maxRows: 10, maxColumns: 10, maxCells: 100, maxSheets: 1 });
  expect(sheets).to.deep.equal([{ name: 'One', rows: [['a', 1]], startRow: 0, startCol: 0 }]);
});

it('accepts default-export interop shapes and resolves null when either peer is missing or unusable', async () => {
  const [{ unzipSync }, { SaxesParser }] = await Promise.all([import('fflate'), import('saxes')]);
  overrideNativeXlsxPeers({ fflate: async () => ({ default: { unzipSync } }), saxes: async () => ({ default: { SaxesParser } }) });
  expect(await loadNativeXlsxReaderCached()).to.not.equal(null);

  // Each peer stays silent: the viewer reports once, only when no reader can read the workbook.
  const quiet = await captureDevWarnings(async () => {
    overrideNativeXlsxPeers({ fflate: () => Promise.reject(new Error('fflate secret')) });
    expect(await loadNativeXlsxReaderCached()).to.equal(null);
    overrideNativeXlsxPeers({ saxes: async () => ({ default: { parse: () => null } }) });
    expect(await loadNativeXlsxReaderCached()).to.equal(null);
  });
  expect(quiet).to.deep.equal([]);
});

it('reports one fixed diagnostic when no reader can read a workbook', async () => {
  const messages = await captureDevWarnings(() => {
    warnNoSpreadsheetReader();
    warnNoSpreadsheetReader();
  });
  expect(messages).to.deep.equal(['<lr-spreadsheet-viewer> could not read a workbook: its optional xlsx peer did not load, and the built-in .xlsx reader needs both the fflate and saxes peers and reads only .xlsx.']);
});

it('recognizes ZIP signatures only', () => {
  expect(isZipWorkbook(new Uint8Array([0x50, 0x4b, 3, 4]))).to.equal(true);
  expect(isZipWorkbook(new Uint8Array([0x50, 0x4b, 5, 6]))).to.equal(true);
  expect(isZipWorkbook(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).to.equal(false);
  expect(isZipWorkbook(new Uint8Array([0x50, 0x4b]))).to.equal(false);
});
