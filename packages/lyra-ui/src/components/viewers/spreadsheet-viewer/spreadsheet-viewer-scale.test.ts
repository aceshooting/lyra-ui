import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../../translations/de.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import type { LyraSpreadsheetViewer } from './spreadsheet-viewer.class.js';
import '../../lr-spreadsheet-viewer.js';

type ViewerSeam = {
  fetchState: unknown;
  renderCell(...args: unknown[]): unknown;
  table: { setActiveRow(key: number): void };
};

async function populated(): Promise<LyraSpreadsheetViewer> {
  const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer style="width:400px" max-height="240px"></lr-spreadsheet-viewer>`);
  const fields = Array.from({ length: 100 }, (_, col) => `Column ${col}`);
  const rows = Array.from({ length: 1000 }, (_, row) => fields.map((_, col) => `CELL ${row} ${col}`));
  (el as unknown as ViewerSeam).fetchState = { kind: 'loaded', sheets: [{ name: 'Data', rows, body: rows.slice(1), columns: fields.length }] };
  await el.updateComplete;
  await (el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { updateComplete: Promise<boolean> }).updateComplete;
  return el;
}

describe('lr-spreadsheet-viewer scale', () => {
  it('windows columns within the allocated inline size', async () => {
    const el = await populated();
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const row = list.shadowRoot!.querySelector('[part="data-row"]')!;
    const cells = row.querySelectorAll('[role="cell"]').length;
    recordScaleMeasurement('lr-spreadsheet-viewer', 'columns@1000x100', { cells });
    expect(cells).to.be.at.most(30);
  });

  it('keeps cell templates stable when only the active row moves', async () => {
    const el = await populated();
    const seam = el as unknown as ViewerSeam;
    const original = seam.renderCell;
    let cells = 0;
    seam.renderCell = function (...args) { cells++; return original.apply(this, args); };
    try {
      seam.table.setActiveRow(1);
      await el.updateComplete;
      await (el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { updateComplete: Promise<boolean> }).updateComplete;
      recordScaleMeasurement('lr-spreadsheet-viewer', 'active-row@1000x100', { cells });
      expect(cells).to.equal(0);
    } finally { seam.renderCell = original; }
  });

  it('reuses folded cell text for a second search query', async () => {
    const el = await populated();
    await el.search('absent-one');
    const original = String.prototype.toLocaleLowerCase;
    let folds = 0;
    String.prototype.toLocaleLowerCase = function (...args) {
      if (String(this).startsWith('CELL ')) folds++;
      return Reflect.apply(original, this, args);
    };
    try {
      await el.search('absent-two');
      recordScaleMeasurement('lr-spreadsheet-viewer', 'search@1000x100', { folds });
      expect(folds).to.equal(0);
    } finally { String.prototype.toLocaleLowerCase = original; }
  });
});

it('reveals a previously unmounted column through an anchor', async () => {
  const el = await populated();
  const found = await el.scrollToAnchor({ kind: 'cell-range', range: 'CV3' });
  expect(found).to.equal(true);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await waitUntil(() => !!list.shadowRoot!.querySelector('[aria-colindex="100"]'));
  expect(list.shadowRoot!.querySelectorAll('[part="data-row"] [role="cell"]').length).to.be.lessThan(1000);
});

it('resets the horizontal window when a sheet is mounted again', async () => {
  const el = await populated();
  const seam = el as unknown as { fetchState: { kind: string; sheets: { name: string; rows: unknown[][]; body: unknown[][]; columns: number }[] }; activeSheetIndex: number };
  const sheet = seam.fetchState.sheets[0]!;
  seam.fetchState = { kind: 'loaded', sheets: [sheet, { ...sheet, name: 'Second' }] };
  await el.updateComplete;
  expect(await el.scrollToAnchor({ kind: 'cell-range', sheet: 'Data', range: 'CV3' })).to.equal(true);
  const tabs = el.shadowRoot!.querySelector('lr-tab-group') as HTMLElement & { updateComplete: Promise<boolean> };
  await tabs.updateComplete;
  (tabs.shadowRoot!.querySelectorAll('[role="tab"]')[1] as HTMLElement).click();
  await waitUntil(() => seam.activeSheetIndex === 1);
  await el.updateComplete;
  await tabs.updateComplete;
  (tabs.shadowRoot!.querySelectorAll('[role="tab"]')[0] as HTMLElement).click();
  await waitUntil(() => seam.activeSheetIndex === 0);
  await el.updateComplete;
  const header = el.shadowRoot!.querySelector('[part="header-row"]')!;
  expect(header.querySelector('[aria-colindex="1"]')).to.exist;
  expect(await el.scrollToAnchor({ kind: 'cell-range', sheet: 'Data', range: 'A3' })).to.equal(true);
});

it('streams >10,000-row sheets via indexed source and switches hoisted locale formatters across render and search', async () => {
  const el = await fixture<LyraSpreadsheetViewer>(html`
    <lr-spreadsheet-viewer max-rows="15000" lang="en-US" style="width:400px" max-height="240px"></lr-spreadsheet-viewer>
  `);
  const rows: unknown[][] = [['Value', 'Sci', 'Note']];
  rows.push([1234.5, 1e-20, 'first']);
  for (let i = 1; i < 10_500; i += 1) rows.push([i, i + 0.25, '']);
  el.workbook = { sheets: [{ name: 'Big', rows }] };
  await waitUntil(() => !!el.shadowRoot!.querySelector('lr-virtual-list'));
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
    updateComplete: Promise<boolean>;
    source?: { count: number; itemAt(index: number): unknown; keyAt(index: number): number; indexOfKey(key: string | number): number };
  };
  await list.updateComplete;
  expect(list.source?.count).to.equal(10_500);
  expect(list.source?.keyAt(5)).to.equal(5);
  expect(list.source?.indexOfKey(5)).to.equal(5);
  expect(list.source?.indexOfKey('bad')).to.equal(-1);
  expect(list.shadowRoot!.textContent).to.include('1234.5');
  expect(await el.search('1234.5')).to.equal(1);

  // Switching locale invalidates the 1-slot cached formatter cleanly for both render and search.
  el.lang = 'de-DE';
  await el.updateComplete;
  await list.updateComplete;
  expect(list.shadowRoot!.textContent).to.include('1234,5');
  expect(await el.search('1234,5')).to.equal(1);
});
