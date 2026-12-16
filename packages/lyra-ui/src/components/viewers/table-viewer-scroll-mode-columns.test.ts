import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraTabularSource } from '../../data-sources.js';
import '../lr-csv-viewer.js';
import '../lr-dataset-viewer.js';
import '../lr-spreadsheet-viewer.js';
import type { LyraCsvViewer } from '../lr-csv-viewer.js';
import type { LyraDatasetViewer } from '../lr-dataset-viewer.js';
import type { LyraSpreadsheetViewer } from '../lr-spreadsheet-viewer.js';

const fields = Array.from({ length: 80 }, (_, i) => `Field ${i + 1}`);
const values = fields.map((_, i) => `Cell ${i + 1}`);
const matrix = [fields, values];
const dataset = { fields, rows: [Object.fromEntries(fields.map((field, i) => [field, values[i]]))] };
const dataSource: LyraTabularSource = {
  revision: 1, rowCount: 1, columnCount: fields.length,
  columnAt: column => ({ key: String(column), label: fields[column]! }),
  cellAt: (_row, column) => values[column]!,
};
const workbook = { sheets: [{ name: 'Values', rows: matrix }] };

for (const [name, content, scrollPart] of [
  ['CSV', html`<lr-csv-viewer scroll-mode="page" .rows=${matrix}></lr-csv-viewer>`, 'sheet'],
  ['dataset', html`<lr-dataset-viewer scroll-mode="page" .table=${dataset}></lr-dataset-viewer>`, 'body'],
  ['provider-backed dataset', html`<lr-dataset-viewer scroll-mode="page" .dataSource=${dataSource}></lr-dataset-viewer>`, 'body'],
  ['workbook', html`<lr-spreadsheet-viewer scroll-mode="page" .workbook=${workbook}></lr-spreadsheet-viewer>`, 'sheet'],
] as const) {
  it(`renders the visible cells when scrolling passes from the page to the ${name} viewer`, async () => {
    const origin = { left: window.scrollX, top: window.scrollY, behavior: 'instant' } as const;
    const el = await fixture<LyraCsvViewer | LyraDatasetViewer | LyraSpreadsheetViewer>(content);
    el.style.inlineSize = '260px';
    const header = (column: number) => el.shadowRoot!.querySelector(`[part="header-row"] [aria-colindex="${column}"]`);
    try {
      await waitUntil(() => header(1)?.textContent?.trim() === 'Field 1');
      window.scrollTo({ left: 1400, top: 0, behavior: 'instant' });
      await waitUntil(() => window.scrollX > 1000 && !header(1));
      el.scrollMode = 'self';
      await el.updateComplete;
      const scrollport = el.shadowRoot!.querySelector<HTMLElement>(`[part="${scrollPart}"]`)!;
      expect(scrollport.scrollLeft).to.equal(0);
      await waitUntil(() => header(1)?.textContent?.trim() === 'Field 1', 'first visible header missing from the viewer scrollport');
      const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
      await waitUntil(() => list.shadowRoot?.querySelector('[role="cell"][aria-colindex="1"]')?.textContent?.trim() === 'Cell 1');
      scrollport.scrollLeft = 1400;
      await waitUntil(() => scrollport.scrollLeft > 1000 && !header(1));
      window.scrollTo({ left: 0, top: 0, behavior: 'instant' });
      el.scrollMode = 'page';
      await el.updateComplete;
      await waitUntil(() => header(1)?.textContent?.trim() === 'Field 1', 'first visible header missing from the page scrollport');
    } finally {
      window.scrollTo(origin);
    }
  });
}

it('keeps column windowing bounded when the column width token does not resolve to a length', async () => {
  const el = await fixture<LyraCsvViewer>(html`<lr-csv-viewer style="--lr-size-8rem: 10%; inline-size: 400px" .rows=${matrix}></lr-csv-viewer>`);
  const headers = () => el.shadowRoot!.querySelectorAll('[part="header-row"] [aria-colindex]').length;
  await waitUntil(() => headers() > 0);
  expect(headers()).to.be.within(1, 12);
});
