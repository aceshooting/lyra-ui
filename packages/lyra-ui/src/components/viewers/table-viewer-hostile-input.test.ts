import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraTabularSource, LyraWorkbookSource } from '../../data-sources.js';
import type { LyraAnchor } from '../../internal/document-anchors.js';
import type { LyraCsvViewer } from '../lr-csv-viewer.js';
import type { LyraSpreadsheetViewer } from '../lr-spreadsheet-viewer.js';
import '../lr-csv-viewer.js';
import '../lr-spreadsheet-viewer.js';

const source = (extra: Partial<Pick<LyraTabularSource, 'search' | 'rowCount' | 'columnCount'>> = {}): LyraTabularSource => ({ revision: 1, rowCount: 3, columnCount: 2,
  columnAt: index => ({ key: String(index), label: `Column ${index}` }), cellAt: (row, column) => `Cell ${row}:${column}`, ...extra });

async function csv(data: LyraTabularSource): Promise<LyraCsvViewer> {
  const viewer = await fixture<LyraCsvViewer>(html`<lr-csv-viewer .dataSource=${data}></lr-csv-viewer>`);
  await waitUntil(() => viewer.shadowRoot!.querySelector('[role="table"]') !== null);
  return viewer;
}

describe('table viewers given unusable values', () => {
  it('reveals nothing for an anchor that is not a record and still reveals a valid one', async () => {
    const viewer = await csv(source());
    for (const anchor of [null, 'A1', 7]) expect(await viewer.scrollToAnchor(anchor as unknown as LyraAnchor)).to.equal(false);
    expect(await viewer.scrollToAnchor({ kind: 'cell-range', range: 'A2' })).to.equal(true);
  });

  it('searches for nothing when the query is not text', async () => {
    const queries: string[] = [];
    const viewer = await csv(source({ search: async request => { queries.push(request.query); return { hits: [{ row: 0, column: 0 }], total: 1, exhaustive: true }; } }));
    expect(await viewer.search(12 as unknown as string)).to.equal(0);
    expect(queries).to.deep.equal([]);
    expect(await viewer.search('Cell')).to.equal(1);
    expect(queries).to.deep.equal(['Cell']);
  });

  it('rejects a workbook whose sheet entry is not a record and accepts its correction', async () => {
    const errors: unknown[] = [];
    const broken = { revision: 1, sheets: [null] } as unknown as LyraWorkbookSource;
    const viewer = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer .dataSource=${broken}
      @lr-render-error=${(event: CustomEvent<{ error: unknown }>) => errors.push(event.detail.error)}></lr-spreadsheet-viewer>`);
    await waitUntil(() => viewer.shadowRoot!.querySelector('[part="error"]') !== null);
    expect(errors).to.have.length(1);
    viewer.dataSource = { revision: 2, sheets: [{ key: 'main', name: 'Main', data: source() }] };
    await waitUntil(() => viewer.shadowRoot!.querySelector('[role="table"]') !== null);
    expect(viewer.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  });

  it('ignores the failure of a source that replaced itself while it was read', async () => {
    const errors: unknown[] = [];
    const viewer = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer
      @lr-render-error=${(event: CustomEvent<{ error: unknown }>) => errors.push(event.detail.error)}></lr-spreadsheet-viewer>`);
    const replacement: LyraWorkbookSource = { revision: 1, sheets: [{ key: 'main', name: 'Main', data: source() }] };
    viewer.dataSource = { revision: 1, get sheets(): never { viewer.dataSource = replacement; throw new Error('superseded'); } };
    await waitUntil(() => viewer.shadowRoot!.querySelector('[role="table"]') !== null);
    expect(errors).to.deep.equal([]);
    viewer.dataSource = { revision: 1, get sheets(): never { throw new Error('unreadable'); } };
    await waitUntil(() => errors.length === 1);
  });

  it('follows page scrolling while the document is hidden, when no animation frame runs', async () => {
    const wide = source({ rowCount: 2, columnCount: 400 });
    const viewer = await fixture<LyraCsvViewer>(html`<lr-csv-viewer scroll-mode="page" style="inline-size:40000px" .dataSource=${wide}></lr-csv-viewer>`);
    await waitUntil(() => viewer.shadowRoot!.querySelector('[role="table"]') !== null);
    const firstColumn = (): number => Number(viewer.shadowRoot!.querySelector('[part~="header-row"] [aria-colindex]')?.getAttribute('aria-colindex'));
    const before = firstColumn();
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    try {
      window.scrollTo(12_000, 0);
      window.dispatchEvent(new Event('scroll'));
      await viewer.updateComplete;
      await waitUntil(() => firstColumn() > before);
    } finally {
      Reflect.deleteProperty(document, 'hidden');
      window.scrollTo(0, 0);
    }
    window.dispatchEvent(new Event('scroll'));
    await waitUntil(() => firstColumn() === before);
  });
});
