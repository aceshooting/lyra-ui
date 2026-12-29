import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { twoFrames } from '../../../test/frames.js';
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

describe('horizontal scroll position', () => {
  type Viewer = LyraCsvViewer | LyraDatasetViewer | LyraSpreadsheetViewer;
  const scrollerOf = (el: Viewer): HTMLElement =>
    el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]') ?? el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  const header = (el: Viewer, column: number) => el.shadowRoot!.querySelector(`[part="header-row"] [aria-colindex="${column}"]`);
  const cell = (el: Viewer, column: number) =>
    el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector(`[role="cell"][aria-colindex="${column}"]`)?.textContent?.trim();
  async function scrolled(content: TemplateResult): Promise<Viewer> {
    const el = await fixture<Viewer>(content);
    el.style.inlineSize = '260px';
    await waitUntil(() => cell(el, 1) === 'Cell 1', 'the first cells');
    scrollerOf(el).scrollLeft = 60 * 128;
    await waitUntil(() => cell(el, 61) === 'Cell 61' && !header(el, 1), 'the scrolled cells');
    return el;
  }

  for (const change of ['a move', 'an empty source', 'a source error'] as const) {
    it(`renders the visible columns after ${change}`, async () => {
      const source = { ...dataSource };
      const el = await scrolled(html`<lr-csv-viewer .dataSource=${source}></lr-csv-viewer>`);
      if (change === 'a move') {
        const parent = el.parentNode!;
        el.remove();
        parent.appendChild(el);
      } else {
        Object.assign(source, { revision: 2, columnCount: change === 'an empty source' ? 0 : -1 });
        el.requestUpdate();
        await el.updateComplete;
        expect(el.shadowRoot!.querySelectorAll('[part="sheet"]').length).to.equal(0);
        Object.assign(source, { revision: 3, columnCount: fields.length });
        el.requestUpdate();
      }
      await el.updateComplete;
      const column = scrollerOf(el).scrollLeft === 0 ? 1 : 61;
      await waitUntil(() => cell(el, column) === `Cell ${column}`, 'visible cells after the scrollport returns');
      expect(header(el, column)?.textContent?.trim()).to.equal(`Field ${column}`);
    });
  }

  const renamed = [fields, values.map((value) => `New ${value}`)];
  for (const [name, content, change, prefix] of [
    ['an ignored address beside a workbook', html`<lr-spreadsheet-viewer .workbook=${workbook}></lr-spreadsheet-viewer>`, { src: 'https://example.test/ignored.xlsx' }, ''],
    ['an ignored address beside rows', html`<lr-csv-viewer .rows=${matrix}></lr-csv-viewer>`, { src: 'https://example.test/ignored.csv' }, ''],
    ['new rows', html`<lr-csv-viewer .rows=${matrix}></lr-csv-viewer>`, { rows: renamed }, 'New '],
    ['a new table', html`<lr-dataset-viewer .table=${dataset}></lr-dataset-viewer>`,
      { table: { fields, rows: [Object.fromEntries(fields.map((field, i) => [field, renamed[1]![i]]))] } }, 'New '],
    ['a new source', html`<lr-dataset-viewer .dataSource=${dataSource}></lr-dataset-viewer>`,
      { dataSource: { ...dataSource, cellAt: (_row: number, column: number) => renamed[1]![column]! } }, 'New '],
  ] as const) {
    it(`shows the cells at the kept scroll position after ${name}`, async () => {
      const el = await scrolled(content);
      const left = scrollerOf(el).scrollLeft;
      Object.assign(el, change);
      await el.updateComplete;
      await twoFrames();
      await waitUntil(() => cell(el, 61) === `${prefix}Cell 61`, 'the visible cells are missing');
      expect(Math.abs(scrollerOf(el).scrollLeft - left)).to.be.lessThan(1);
      expect(header(el, 61)?.textContent?.trim()).to.equal('Field 61');
    });
  }

  it('starts another source sheet at its first column and reads nothing further along', async () => {
    const reads: number[] = [];
    const second: LyraTabularSource = { ...dataSource, cellAt: (_row, column) => { reads.push(column); return `Second ${column + 1}`; } };
    const source = { revision: 1, sheets: [{ key: 'a', name: 'First', data: dataSource }, { key: 'b', name: 'Second', data: second }] };
    const el = await scrolled(html`<lr-spreadsheet-viewer .dataSource=${source}></lr-spreadsheet-viewer>`);
    el.shadowRoot!.querySelectorAll('lr-tab')[1]!.click();
    await waitUntil(() => cell(el, 1) === 'Second 1', 'the first cells of the second sheet');
    expect(scrollerOf(el).scrollLeft).to.equal(0);
    expect(Math.max(...reads)).to.be.lessThan(20);
  });

  for (const [name, before, after] of [['gains', 1, 2], ['loses', 2, 1]] as const) {
    it(`starts at the first column when a source ${name} its tabs in place`, async () => {
      const sheets = ['a', 'b'].map((key) => ({ key, name: key, data: dataSource }));
      const source = { revision: 1, sheets: sheets.slice(0, before) };
      const el = await scrolled(html`<lr-spreadsheet-viewer .dataSource=${source}></lr-spreadsheet-viewer>`);
      Object.assign(source, { revision: 2, sheets: sheets.slice(0, after) });
      el.requestUpdate();
      el.src = 'https://example.test/ignored.xlsx';
      await el.updateComplete;
      await waitUntil(() => cell(el, 1) === 'Cell 1', 'the first cells of the new panel');
      expect(scrollerOf(el).scrollLeft).to.equal(0);
    });
  }
});
