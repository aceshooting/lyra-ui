import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-table.js';
import type { LyraTable } from './table.class.js';
import { TABLE_FEATURE_SHEETS } from './table-lifecycle.js';

const sheets = [TABLE_FEATURE_SHEETS.filter, TABLE_FEATURE_SHEETS.controls] as { css?: string; load: () => Promise<string> }[];
const loads = sheets.map((sheet) => sheet.load);

describe('lr-table control styles that fail to load', () => {
  afterEach(() => {
    sheets.forEach((sheet, index) => {
      sheet.load = loads[index]!;
      delete sheet.css;
    });
  });

  it('shows the filter, expand and load-more controls unstyled, then styles them on a later update', async () => {
    let attempts = 0;
    for (const sheet of sheets) {
      delete sheet.css;
      sheet.load = () => {
        attempts += 1;
        return Promise.reject(new Error('offline'));
      };
    }
    const table = await fixture<LyraTable>(html`<lr-table aria-label="Rows" filterable has-more
      .columns=${[{ key: 'name', label: 'Name', cell: (row: { name: string }) => row.name }]} .rows=${[{ name: 'Alpha' }]}
      .expandedContent=${() => 'Details'}></lr-table>`);
    await table.updateComplete;
    const present = (selector: string): boolean => table.shadowRoot!.querySelector(selector) !== null;
    const toggle = '[part="expand-toggle-cell"] button';
    for (const selector of ['[part="filter"]', toggle, '[part="more-button"]']) {
      expect(present(selector), selector).to.equal(true);
    }
    expect(attempts).to.be.at.most(6);

    sheets.forEach((sheet, index) => { sheet.load = loads[index]!; });
    table.query = 'Al';
    await waitUntil(() => sheets.every((sheet) => sheet.css !== undefined), 'the styles never recovered');
    await table.updateComplete;
    expect(present(toggle)).to.equal(true);
  });
});
