import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../../translations/de.js';
import { describeTabularViewerScaleContract } from '../../../../test/contracts/tabular-viewer-contracts.js';
import type { LyraSpreadsheetViewer } from './spreadsheet-viewer.class.js';
import '../../lr-spreadsheet-viewer.js';

type ViewerSeam = {
  fetchState: unknown;
  table: { setActiveRow(key: number): void };
};

async function populated(): Promise<LyraSpreadsheetViewer> {
  const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer style="width:400px" max-height="240px"></lr-spreadsheet-viewer>`);
  const fields = Array.from({ length: 100 }, (_, col) => `Column ${col}`);
  const rows = Array.from({ length: 1000 }, (_, row) => fields.map((_, col) => `CELL ${row} ${col}`));
  (el as unknown as ViewerSeam).fetchState = { kind: 'loaded', sheets: [{ name: 'Data', rows, body: rows.slice(1), columns: fields.length, startRow: 0, startCol: 0 }] };
  await el.updateComplete;
  await (el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { updateComplete: Promise<boolean> }).updateComplete;
  return el;
}

describeTabularViewerScaleContract<LyraSpreadsheetViewer>({
  tag: 'lr-spreadsheet-viewer',
  populated,
  setActiveRow: (el, key) => { (el as unknown as ViewerSeam).table.setActiveRow(key); },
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
