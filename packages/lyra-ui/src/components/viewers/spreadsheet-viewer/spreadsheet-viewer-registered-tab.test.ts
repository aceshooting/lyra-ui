import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import * as XLSX from 'xlsx';
import '../../lr-tab.js';
import '../../lr-spreadsheet-viewer.js';
import type { LyraSpreadsheetViewer } from './spreadsheet-viewer.class.js';
import { oncePerPage } from '../../../../test/once-per-page.js';

// Its own file: only one of the three tab elements may be registered when the workbook loads.
it('loads a workbook with two sheets when the page registered lr-tab before', async function () {
  oncePerPage(this);
  expect(['lr-tab', 'lr-tab-group', 'lr-tab-panel'].map((name) => customElements.get(name) !== undefined)).to.deep.equal([true, false, false]);
  const workbook = XLSX.utils.book_new();
  for (const name of ['First', 'Second']) XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([[name], ['value']]), name);
  const url = URL.createObjectURL(new Blob([XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer]));
  try {
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer .src=${url}></lr-spreadsheet-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('lr-tab-group:defined') !== null, 'the sheets', { timeout: 5000 });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-tab:defined').length).to.equal(2);
    await waitUntil(() => el.shadowRoot!.querySelector('[role="columnheader"]') !== null
      || el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[role="columnheader"]') != null, 'the first sheet');
  } finally {
    URL.revokeObjectURL(url);
  }
});
