import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-table.js';
import type { LyraTable } from './table.class.js';
import { TABLE_FEATURE_SHEETS } from './table-lifecycle.js';

const sheet = TABLE_FEATURE_SHEETS.controls as { css?: string; load: () => Promise<string> };
const load = sheet.load;

describe('lr-table control styles that fail to load', () => {
  afterEach(() => {
    sheet.load = load;
    delete sheet.css;
  });

  it('shows the expand and load-more controls unstyled, then styles them on a later update', async () => {
    let attempts = 0;
    delete sheet.css;
    sheet.load = () => {
      attempts += 1;
      return Promise.reject(new Error('offline'));
    };
    const table = await fixture<LyraTable>(html`<lr-table aria-label="Rows" filterable has-more
      .columns=${[{ key: 'name', label: 'Name', cell: (row: { name: string }) => row.name }]} .rows=${[{ name: 'Alpha' }]}
      .expandedContent=${() => 'Details'}></lr-table>`);
    await table.updateComplete;
    const present = (selector: string): boolean => table.shadowRoot!.querySelector(selector) !== null;
    const toggle = '[part="expand-toggle-cell"] button';
    for (const selector of [toggle, '[part="more-button"]']) {
      expect(present(selector), selector).to.equal(true);
    }
    expect(attempts).to.be.at.most(3);

    sheet.load = load;
    table.query = 'Al';
    await waitUntil(() => sheet.css !== undefined, 'the styles never recovered');
    await table.updateComplete;
    expect(present(toggle)).to.equal(true);
  });
});
