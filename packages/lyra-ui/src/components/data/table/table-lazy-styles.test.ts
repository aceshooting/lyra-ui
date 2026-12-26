import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-table.js';
import type { LyraTable, TableColumn } from './table.class.js';

interface Row {
  readonly id: string;
  readonly name: string;
  readonly status: string;
}

const ROWS: readonly Row[] = [
  { id: '1', name: 'Alpha', status: 'open' },
  { id: '2', name: 'Beta', status: 'closed' },
];

const STATIC_COLUMNS: readonly TableColumn<Row>[] = [
  { key: 'name', label: 'Name', cell: (row) => row.name },
  { key: 'status', label: 'Status', cell: (row) => row.status },
];

const EDITABLE_COLUMNS: readonly TableColumn<Row>[] = [
  { key: 'name', label: 'Name', editTrigger: 'always' },
  {
    key: 'status',
    label: 'Status',
    editTrigger: 'always',
    editType: 'select',
    editOptions: [
      { value: 'open', label: 'Open' },
      { value: 'closed', label: 'Closed' },
    ],
  },
];

describe('lr-table lazy feature stylesheets', () => {
  it('omits optional editing, filter, and control stylesheets on a read-only table and adopts them on activation', async () => {
    const el = await fixture<LyraTable<Row>>(html`
      <lr-table aria-label="Items" .columns=${STATIC_COLUMNS} .rows=${ROWS}></lr-table>
    `);
    await el.updateComplete;
    const baseSheetCount = el.shadowRoot!.adoptedStyleSheets.length;

    // Enabling filterable adopts the filter stylesheet and styles the filter controls.
    el.filterable = true;
    await el.updateComplete;
    expect(el.shadowRoot!.adoptedStyleSheets.length).to.equal(baseSheetCount + 1);
    const filterLabel = el.shadowRoot!.querySelector<HTMLElement>('[part="filter-label"]')!;
    expect(getComputedStyle(filterLabel).display).to.equal('flex');

    // Enabling inline editing adopts the editing stylesheet and styles cell editors.
    el.columns = EDITABLE_COLUMNS;
    await el.updateComplete;
    expect(el.shadowRoot!.adoptedStyleSheets.length).to.equal(baseSheetCount + 2);
    const selectEditor = el.shadowRoot!.querySelector<HTMLSelectElement>('select[part="cell-editor"]')!;
    expect(getComputedStyle(selectEditor).appearance).to.equal('none');
    expect(getComputedStyle(selectEditor).cursor).to.equal('pointer');

    // Enabling hasMore adopts the optional controls stylesheet and styles [part="more-button"].
    el.hasMore = true;
    await el.updateComplete;
    expect(el.shadowRoot!.adoptedStyleSheets.length).to.equal(baseSheetCount + 3);
    const moreButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more-button"]')!;
    expect(getComputedStyle(moreButton).display).to.equal('block');
    expect(getComputedStyle(moreButton).cursor).to.equal('pointer');
  });

  it('retains adopted filter and editing styles across cross-document adoptedCallback()', async () => {
    const el = await fixture<LyraTable<Row>>(html`
      <lr-table aria-label="Adoptable" filterable .columns=${EDITABLE_COLUMNS} .rows=${ROWS}></lr-table>
    `);
    await el.updateComplete;

    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const iframeDoc = iframe.contentDocument!;
      iframeDoc.body.append(iframeDoc.adoptNode(el));
      await el.updateComplete;

      const iframeWin = iframe.contentWindow!;
      const filterLabel = el.shadowRoot!.querySelector<HTMLElement>('[part="filter-label"]')!;
      const selectEditor = el.shadowRoot!.querySelector<HTMLSelectElement>('select[part="cell-editor"]')!;
      expect(iframeWin.getComputedStyle(filterLabel).display).to.equal('flex');
      expect(iframeWin.getComputedStyle(selectEditor).appearance).to.equal('none');
    } finally {
      iframe.remove();
    }
  });
});
