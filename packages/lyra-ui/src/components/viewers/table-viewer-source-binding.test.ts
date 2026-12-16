import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraTabularSource, LyraWorkbookSource } from '../../data-sources.js';
import type { LyraSpreadsheetViewer } from './spreadsheet-viewer/spreadsheet-viewer.class.js';
import type { LyraCsvViewer } from './csv-viewer/csv-viewer.class.js';
import '../lr-spreadsheet-viewer.js';
import '../lr-csv-viewer.js';

const strings = { documentPreviewFailedToLoad: 'Failed to load', documentPreviewResourceTooLarge: 'Too large' };

function sheet(label: string, columns = 2): LyraTabularSource {
  return {
    revision: 1, rowCount: 3, columnCount: columns,
    columnAt: column => ({ key: String(column), label: `${label} ${column}` }),
    cellAt: (row, column) => `${label} ${row}:${column}`,
  };
}

it('reports non-array workbook sheets as invalid input, not as a resource limit', async () => {
  let failure: unknown;
  const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer .strings=${strings}
    @lr-render-error=${(event: CustomEvent<{ error: unknown }>) => { failure = event.detail.error; }}
    .dataSource=${{ revision: 1, sheets: { length: 1, 0: { key: 'a', name: 'A', data: sheet('A') } } } as unknown as LyraWorkbookSource}></lr-spreadsheet-viewer>`);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]'));
  expect(failure).to.be.instanceOf(TypeError);
  expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent!.trim()).to.equal('Failed to load');
});

it('reads each workbook sheet descriptor field once and labels blank sheet names by position', async () => {
  const reads: Record<string, number> = {};
  const entry = (key: string, name: string, data: LyraTabularSource) => {
    const value = {};
    for (const [field, result] of [['key', key], ['name', name], ['data', data]] as const) {
      Object.defineProperty(value, field, { enumerable: true, get: () => { reads[`${key}.${field}`] = (reads[`${key}.${field}`] ?? 0) + 1; return result; } });
    }
    return value as LyraWorkbookSource['sheets'][number];
  };
  const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer lang="en" .dataSource=${{ revision: 1, sheets: [entry('one', 'First', sheet('A')), entry('two', '   ', sheet('B'))] }}></lr-spreadsheet-viewer>`);
  const tabs = () => [...el.shadowRoot!.querySelectorAll('lr-tab')].map(tab => tab.textContent!.trim());
  await waitUntil(() => tabs().length === 2);
  expect(tabs()).to.deep.equal(['First', '2']);
  expect(Object.values(reads).every(count => count === 1), JSON.stringify(reads)).to.equal(true);
});

it('searches a workbook source assigned in the same task as the search call', async () => {
  const first: LyraWorkbookSource = { revision: 1, sheets: [{ key: 'a', name: 'A', data: sheet('A') }], search: async () => ({ hits: [], total: 0, exhaustive: true }) };
  const second: LyraWorkbookSource = { revision: 1, sheets: [{ key: 'b', name: 'B', data: sheet('B') }],
    search: async () => ({ hits: [{ sheetKey: 'b', row: 1, column: 1 }], total: 1, exhaustive: true }) };
  const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer .dataSource=${first}></lr-spreadsheet-viewer>`);
  await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list'));
  el.dataSource = second;
  expect(await el.search('B 1:1')).to.equal(1);
});

it('reveals a header cell of a newly selected sheet in that sheet, not in the outgoing one', async () => {
  const workbook: LyraWorkbookSource = { revision: 1, sheets: [{ key: 'a', name: 'First', data: sheet('A') }, { key: 'b', name: 'Second', data: sheet('B') }] };
  const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer .dataSource=${workbook}></lr-spreadsheet-viewer>`);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="header-row"] [aria-colindex="1"]')?.textContent?.includes('A 0'));
  const revealed: Element[] = [];
  const rect = Element.prototype.getBoundingClientRect;
  const into = Element.prototype.scrollIntoView;
  Element.prototype.getBoundingClientRect = function (this: Element) { if (this.closest?.('[part="header-row"]') && this.hasAttribute('aria-colindex')) revealed.push(this); return rect.call(this); };
  Element.prototype.scrollIntoView = function (this: Element, ...args: Parameters<Element['scrollIntoView']>) { if (this.hasAttribute('aria-colindex')) revealed.push(this); return into.apply(this, args); };
  try {
    expect(await el.scrollToAnchor({ kind: 'cell-range', sheet: 'Second', range: 'A1' })).to.equal(true);
  } finally {
    Element.prototype.getBoundingClientRect = rect;
    Element.prototype.scrollIntoView = into;
  }
  expect(revealed.length).to.be.greaterThan(0);
  expect(revealed.every(cell => cell.isConnected && cell.textContent!.includes('B 0'))).to.equal(true);
});

it('does not read the provider search capability again while repainting', async () => {
  const data = sheet('A') as LyraTabularSource & { search?: unknown };
  let reads = 0;
  let host: HTMLElement | undefined;
  Object.defineProperty(data, 'search', { enumerable: true, get() {
    reads++;
    host?.remove(); // what a hostile accessor could do in the middle of a paint
    return async () => ({ hits: [], total: 0, exhaustive: true });
  } });
  const el = await fixture<LyraCsvViewer>(html`<lr-csv-viewer .dataSource=${data as LyraTabularSource}></lr-csv-viewer>`);
  const cells = () => el.shadowRoot!.querySelectorAll('[part="header-row"] [aria-colindex]').length;
  await waitUntil(() => cells() === 2);
  const bound = reads;
  host = el;
  el.name = 'Renamed';
  await el.updateComplete;
  expect(el.isConnected).to.equal(true);
  expect(cells()).to.equal(2);
  expect(reads).to.equal(bound);
});

it('settles on the workbook a search accessor swaps in, or the sheet it jumps to, while binding', async () => {
  const headers = (el: LyraSpreadsheetViewer) => [...el.shadowRoot!.querySelectorAll('[part="header-row"] [aria-colindex]')].map(cell => cell.textContent!.trim());
  const search = async () => ({ hits: [], total: 0, exhaustive: true as const });
  const replacement: LyraWorkbookSource = { revision: 1, sheets: [{ key: 'c', name: 'Third', data: sheet('C') }], search };
  for (const action of ['swap', 'jump'] as const) {
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`);
    let jump: Promise<boolean> | undefined;
    let armed = true;
    el.dataSource = { revision: 1, sheets: [{ key: 'a', name: 'First', data: sheet('A') }, { key: 'b', name: 'Second', data: sheet('B') }],
      get search() {
        if (armed) {
          armed = false;
          if (action === 'swap') el.dataSource = replacement;
          else jump = el.scrollToAnchor({ kind: 'cell-range', sheet: 'Second', range: 'A2' });
        }
        return search;
      } };
    const expected = action === 'swap' ? ['C 0', 'C 1'] : ['B 0', 'B 1'];
    await waitUntil(() => JSON.stringify(headers(el)) === JSON.stringify(expected), `${action}: ${headers(el).join()}`);
    if (action === 'jump') expect(await jump).to.equal(true);
  }
});
