import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-data-grid.js';
import type { LyraDataGrid } from './data-grid.class.js';
import { GRID_CONTROL_SHEETS } from './data-grid-lazy-sheet.js';

const sheets = Object.values(GRID_CONTROL_SHEETS) as { css?: string; load: () => Promise<string> }[];
const loads = sheets.map((sheet) => sheet.load);

describe('lr-data-grid control styles that fail to load', () => {
  afterEach(() => {
    sheets.forEach((sheet, index) => {
      sheet.load = loads[index]!;
      delete sheet.css;
    });
  });

  it('shows the pager and the search field unstyled, then styles them on a later update', async () => {
    let attempts = 0;
    for (const sheet of sheets) {
      delete sheet.css;
      sheet.load = () => {
        attempts += 1;
        return Promise.reject(new Error('offline'));
      };
    }
    const grid = await fixture<LyraDataGrid>(html`<lr-data-grid label="Rows" with-search paginate page-size="1"
      .columns=${[{ field: 'name', label: 'Name' }]} .data=${[{ name: 'Alpha' }, { name: 'Beta' }]}></lr-data-grid>`);
    await grid.updateComplete;
    const part = (name: string): HTMLElement | null => grid.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`);
    expect(part('pager') !== null).to.equal(true);
    expect(part('search') !== null).to.equal(true);
    expect(getComputedStyle(part('pager')!).display).to.equal('block');
    // One load per sheet, and one retry each from the render that shows the unstyled controls.
    expect(attempts).to.be.at.most(6);

    sheets.forEach((sheet, index) => { sheet.load = loads[index]!; });
    grid.striped = !grid.striped;
    grid.page = 2;
    await waitUntil(() => getComputedStyle(part('pager')!).display === 'flex', 'the pager styles never recovered');
  });
});
