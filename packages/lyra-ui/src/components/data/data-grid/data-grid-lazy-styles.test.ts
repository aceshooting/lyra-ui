import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-data-grid.js';
import type { DataGridColumn, LyraDataGrid } from './data-grid.class.js';

interface Row {
  readonly id: string;
  readonly name: string;
  readonly role: string;
}

const ROWS: readonly Row[] = [
  { id: '1', name: 'Ada', role: 'Engineer' },
  { id: '2', name: 'Grace', role: 'Architect' },
];

const BASE_COLUMNS: readonly DataGridColumn<Row>[] = [
  { id: 'name', field: 'name', label: 'Name' },
  { id: 'role', field: 'role', label: 'Role' },
];

describe('lr-data-grid lazy feature stylesheets', () => {
  it('omits toolbar, header-panel, and pager sheets on a plain grid and adopts each on demand', async () => {
    const el = await fixture<LyraDataGrid<Row>>(html`
      <lr-data-grid label="People" .columns=${BASE_COLUMNS} .data=${ROWS}></lr-data-grid>
    `);
    await el.updateComplete;
    const baseSheetCount = el.shadowRoot!.adoptedStyleSheets.length;

    // Enabling search adopts the toolbar sheet and styles [part="toolbar"].
    el.withSearch = true;
    await el.updateComplete;
    expect(el.shadowRoot!.adoptedStyleSheets.length).to.equal(baseSheetCount + 1);
    const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
    expect(getComputedStyle(toolbar).display).to.equal('flex');

    // Enabling column menus adopts the header-panel sheet alongside the lazy panels chunk.
    el.withColumnMenu = true;
    await el.updateComplete;
    expect(el.shadowRoot!.adoptedStyleSheets.length).to.equal(baseSheetCount + 2);
    const columnMenu = el.shadowRoot!.querySelector<HTMLElement>('[part="column-menu"]')!;
    expect(getComputedStyle(columnMenu).display).to.equal('flex');

    // Enabling paginate adopts the pager sheet and styles [part="pager"] and [part="page-size"].
    el.paginate = true;
    await el.updateComplete;
    expect(el.shadowRoot!.adoptedStyleSheets.length).to.equal(baseSheetCount + 3);
    const pager = el.shadowRoot!.querySelector<HTMLElement>('[part="pager"]')!;
    const pageSize = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="page-size"]')!;
    expect(getComputedStyle(pager).display).to.equal('flex');
    expect(getComputedStyle(pageSize).appearance).to.equal('none');
  });

  it('retains adopted toolbar, header-panel, and pager styles across cross-document adoptedCallback()', async () => {
    const el = await fixture<LyraDataGrid<Row>>(html`
      <lr-data-grid label="Adoptable" with-search with-column-menu paginate .columns=${BASE_COLUMNS} .data=${ROWS}></lr-data-grid>
    `);
    await el.updateComplete;

    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const iframeDoc = iframe.contentDocument!;
      iframeDoc.body.append(iframeDoc.adoptNode(el));
      await el.updateComplete;

      const iframeWin = iframe.contentWindow!;
      const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
      const columnMenu = el.shadowRoot!.querySelector<HTMLElement>('[part="column-menu"]')!;
      const pager = el.shadowRoot!.querySelector<HTMLElement>('[part="pager"]')!;
      expect(iframeWin.getComputedStyle(toolbar).display).to.equal('flex');
      expect(iframeWin.getComputedStyle(columnMenu).display).to.equal('flex');
      expect(iframeWin.getComputedStyle(pager).display).to.equal('flex');
    } finally {
      iframe.remove();
    }
  });
});
