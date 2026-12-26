import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import {
  describeTabularSourceOwnershipSharedTests,
  type TabularControllerSeam,
} from '../../../../test/contracts/tabular-viewer-contracts.js';
import '../../lr-spreadsheet-viewer.js';
import type { LyraSpreadsheetViewer } from '../../lr-spreadsheet-viewer.js';
import type { LyraWorkbookSource } from '../../../data-sources.js';

interface Seam {
  fetchState: { kind: string };
  table: TabularControllerSeam;
}
const seam = (el: LyraSpreadsheetViewer): Seam => el as unknown as Seam;
const WORKBOOK = { sheets: [{ name: 'One', rows: [['name'], ['alpha'], ['beta'], ['alphabet']] }] };

describe('lr-spreadsheet-viewer source ownership', () => {
  it('aborts an in-flight src fetch as soon as a workbook is assigned', async () => {
    const original = window.fetch;
    let signal: AbortSignal | undefined;
    window.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    }) as typeof fetch;
    try {
      const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer src="https://example.test/a.xlsx"></lr-spreadsheet-viewer>`);
      await waitUntil(() => signal !== undefined, 'the fetch never started');
      expect(signal!.aborted).to.equal(false);
      el.workbook = WORKBOOK;
      expect(signal!.aborted).to.equal(true);
      await waitUntil(() => seam(el).fetchState.kind === 'loaded');
    } finally {
      window.fetch = original;
    }
  });

  describeTabularSourceOwnershipSharedTests<LyraSpreadsheetViewer, LyraWorkbookSource>({
    mountSmall: () => fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer .workbook=${WORKBOOK}></lr-spreadsheet-viewer>`),
    getController: (el) => seam(el).table,
    setDataSource: (el, source) => { el.dataSource = source; },
    createSearchSource: (queries) => ({
      revision: 1,
      sheets: [{
        key: 'a',
        name: 'A',
        data: { revision: 1, rowCount: 1, columnCount: 1, columnAt: () => ({ key: 'a', label: 'A' }), cellAt: () => 'cell' },
      }],
      search: async (request) => {
        queries.push(request.query);
        return { hits: [], total: 0, exhaustive: true };
      },
    }),
    sourceNoun: 'workbook source',
    badSheetValue: 0,
    validAnchor: { kind: 'cell-range', range: 'A2', sheet: 'One' },
  });

  it('measures sheet names without encoding them, counting a lone surrogate as three bytes', async () => {
    const original = TextEncoder.prototype.encode;
    let encodes = 0;
    TextEncoder.prototype.encode = function (this: TextEncoder, input?: string) { encodes++; return original.call(this, input); };
    try {
      // Name: a lone surrogate (3) + one astral emoji (4) + e-acute (2) = 9 bytes; no rows.
      const workbook = { sheets: [{ name: '\ud800\u{1f600}é', rows: [] }] };
      const fits = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer max-bytes="9" .workbook=${workbook}></lr-spreadsheet-viewer>`);
      const over = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer max-bytes="8" .workbook=${workbook}></lr-spreadsheet-viewer>`);
      await waitUntil(() => seam(fits).fetchState.kind === 'loaded' && seam(over).fetchState.kind === 'error', 'limits never applied');
      expect(encodes).to.equal(0);
    } finally {
      TextEncoder.prototype.encode = original;
    }
  });
});

it('names an unnamed sheet from the host aria-label in source and workbook mode', async () => {
  const data = { revision: 1, rowCount: 1, columnCount: 1, columnAt: () => ({ key: 'a', label: 'A' }), cellAt: () => '1' };
  for (const content of [
    html`<lr-spreadsheet-viewer aria-label="Quarterly report" .dataSource=${{ revision: 1, sheets: [{ key: 'one', name: ' ', data }] }}></lr-spreadsheet-viewer>`,
    html`<lr-spreadsheet-viewer aria-label="Quarterly report" .workbook=${{ sheets: [{ name: ' ', rows: [['A'], ['1']] }] }}></lr-spreadsheet-viewer>`,
  ]) {
    const el = await fixture<LyraSpreadsheetViewer>(content);
    const table = () => el.shadowRoot!.querySelector('[role="table"]');
    await waitUntil(() => table() !== null, 'the sheet renders');
    expect(table()!.getAttribute('aria-label')).to.equal('Quarterly report');
  }
});
