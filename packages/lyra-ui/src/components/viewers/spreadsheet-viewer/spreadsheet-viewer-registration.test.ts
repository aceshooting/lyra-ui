import { expect } from '@open-wc/testing';
import '../../lr-spreadsheet-viewer.js';
import { findDocumentRenderer } from '../document-viewer/registry.js';

it('the eager entry shows every workbook format the lazy entry shows, by MIME type and by extension', () => {
  const src = 'https://example.test/file';
  for (const [extension, mimeType] of [
    ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    ['xls', 'application/vnd.ms-excel'],
    ['xlsm', 'application/vnd.ms-excel.sheet.macroEnabled.12'],
    ['xlsb', 'application/vnd.ms-excel.sheet.binary.macroEnabled.12'],
    ['ods', 'application/vnd.oasis.opendocument.spreadsheet'],
  ] as const) {
    expect(findDocumentRenderer({ name: 'file', mimeType, src }), mimeType).to.exist;
    expect(findDocumentRenderer({ name: `file.${extension.toUpperCase()}`, mimeType: 'application/octet-stream', src }), extension).to.exist;
  }
  expect(findDocumentRenderer({ name: 'file.csv', mimeType: 'text/csv', src })).to.not.exist;
});
