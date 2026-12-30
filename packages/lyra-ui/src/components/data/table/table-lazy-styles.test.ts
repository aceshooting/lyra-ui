import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-table.js';
import type { LyraTable, TableColumn } from './table.class.js';
import { TABLE_FEATURE_SHEETS } from './table-lifecycle.js';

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
  it('omits optional editing and control stylesheets on a read-only table and adopts them on activation', async () => {
    const el = await fixture<LyraTable<Row>>(html`
      <lr-table aria-label="Items" .columns=${STATIC_COLUMNS} .rows=${ROWS}></lr-table>
    `);
    await el.updateComplete;
    const baseSheetCount = el.shadowRoot!.adoptedStyleSheets.length;

    // Enabling inline editing adopts the editing stylesheet and styles cell editors.
    el.columns = EDITABLE_COLUMNS;
    await el.updateComplete;
    expect(el.shadowRoot!.adoptedStyleSheets.length).to.equal(baseSheetCount + 1);
    const selectEditor = el.shadowRoot!.querySelector<HTMLSelectElement>('select[part="cell-editor"]')!;
    expect(getComputedStyle(selectEditor).appearance).to.equal('none');
    expect(getComputedStyle(selectEditor).cursor).to.equal('pointer');

    // Enabling hasMore adopts the optional controls stylesheet and styles [part="more-button"].
    el.hasMore = true;
    await el.updateComplete;
    expect(el.shadowRoot!.adoptedStyleSheets.length).to.equal(baseSheetCount + 2);
    const moreButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more-button"]')!;
    expect(getComputedStyle(moreButton).display).to.equal('block');
    expect(getComputedStyle(moreButton).cursor).to.equal('pointer');
  });

  it('shows the styled filter with the first render, without rendering the rows again', async () => {
    let cells = 0;
    const el = await fixture<LyraTable<Row>>(html`<lr-table aria-label="Items" filterable
      .columns=${[{ key: 'name', label: 'Name', cell: (row: Row) => { cells += 1; return row.name; } }]} .rows=${ROWS}></lr-table>`);
    await el.updateComplete;
    const filterLabel = el.shadowRoot!.querySelector<HTMLElement>('[part="filter-label"]')!;
    expect(getComputedStyle(filterLabel).display).to.equal('flex');
    expect(cells).to.equal(ROWS.length);
  });

  it('does not re-render priority rows on a wide viewport when table-controls.styles loads with no controls UI', async () => {
    const controlsSheet = TABLE_FEATURE_SHEETS.controls as { css?: string };
    const previousCss = controlsSheet.css;
    delete controlsSheet.css;
    try {
      let cells = 0;
      const wideCols: readonly TableColumn<Row>[] = [
        { key: 'name', label: 'Name', cell: (row: Row) => { cells += 1; return row.name; } },
        { key: 'status', label: 'Status', priority: 'low', cell: (row: Row) => row.status },
      ];
      const wide = await fixture<LyraTable<Row>>(html`<lr-table
        aria-label="Wide priority"
        style="display: block; width: 1000px;"
        .columns=${wideCols}
        .rows=${ROWS}
      ></lr-table>`);
      await wide.updateComplete;
      expect(controlsSheet.css !== undefined, 'controls sheet loaded').to.equal(true);
      expect(wide.shadowRoot!.querySelector('[part="reveal-columns-button"]') === null).to.equal(true);
      expect(cells, 'wide priority table renders each row once').to.equal(ROWS.length);

      // On a narrow viewport with cold controls styles, priority overflow still renders the styled toggle.
      delete controlsSheet.css;
      const narrowCols: readonly TableColumn<Row>[] = [
        { key: 'name', label: 'Name', width: '220px', cell: (row: Row) => row.name },
        { key: 'status', label: 'Status', priority: 'low', width: '220px', cell: (row: Row) => row.status },
      ];
      const narrow = await fixture<LyraTable<Row>>(html`<lr-table
        aria-label="Narrow priority"
        style="display: block; width: 300px;"
        .columns=${narrowCols}
        .rows=${ROWS}
      ></lr-table>`);
      await narrow.updateComplete;
      await waitUntil(() => narrow.shadowRoot!.querySelector('[part="reveal-columns-button"]') !== null);
      const toggle = narrow.shadowRoot!.querySelector<HTMLButtonElement>('[part="reveal-columns-button"]')!;
      expect(narrow.hasHiddenPriorityColumns).to.equal(true);
      expect(getComputedStyle(toggle).cursor).to.equal('pointer');
    } finally {
      if (previousCss !== undefined) controlsSheet.css = previousCss;
    }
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

it('shows hover on optional controls in forced colors', async () => {
  const el = await fixture<LyraTable<Row>>(html`<lr-table aria-label="Items" filterable has-more
    .columns=${EDITABLE_COLUMNS} .rows=${ROWS}></lr-table>`);
  await el.updateComplete;
  if (!(await enterForcedColors())) return;
  try {
    for (const selector of ['[part="filter"]', '[part="more-button"]', 'select[part="cell-editor"]']) {
      const target = el.shadowRoot!.querySelector<HTMLElement>(selector)!;
      expect(getComputedStyle(target).outlineStyle, selector).to.equal('none');
      await hoverUntilMatched(target, `${selector} never matched :hover`);
      expect(getComputedStyle(target).outlineStyle, selector).to.equal('solid');
    }
  } finally {
    await setForcedColors('none');
    await resetMouse();
  }
});
