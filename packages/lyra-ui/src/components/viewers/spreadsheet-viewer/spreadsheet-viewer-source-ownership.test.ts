import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-spreadsheet-viewer.js';
import type { LyraSpreadsheetViewer } from '../../lr-spreadsheet-viewer.js';
import type { LyraWorkbookSource } from '../../../data-sources.js';

interface Seam {
  fetchState: { kind: string };
  applyAnchor(anchor: unknown): Promise<boolean>;
  table: { searchCorpus?: unknown; hooks: { research(query: string): Promise<number> } };
}
const seam = (el: LyraSpreadsheetViewer): Seam => el as unknown as Seam;
const WORKBOOK = { sheets: [{ name: 'One', rows: [['name'], ['alpha'], ['beta'], ['alphabet']] }] };

describe('lr-spreadsheet-viewer source ownership', () => {
  it('aborts an in-flight src fetch as soon as a workbook is assigned', async () => {
    const original = window.fetch;
    let signal: AbortSignal | undefined;
    window.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    }) as typeof fetch;
    try {
      const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer src="https://example.test/a.xlsx"></lr-spreadsheet-viewer>`);
      await waitUntil(() => signal !== undefined, 'the fetch never started');
      expect(signal!.aborted).to.equal(false);
      el.workbook = WORKBOOK;
      expect(signal!.aborted).to.equal(true);
      await waitUntil(() => seam(el).fetchState.kind === 'loaded');
    } finally {
      window.fetch = original;
    }
  });

  it('drops matches and indexed text with the content of a failed limit reload, then searches again', async () => {
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer .workbook=${WORKBOOK}></lr-spreadsheet-viewer>`);
    await waitUntil(() => seam(el).fetchState.kind === 'loaded');
    expect(await el.search('alpha')).to.equal(2);
    const counts: number[] = [];
    el.addEventListener('lr-search-change', (event) => counts.push((event as CustomEvent<{ matchCount: number }>).detail.matchCount));
    el.maxRows = 1;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'the lower limit never failed');
    await el.updateComplete;
    expect(counts.at(-1)).to.equal(0);
    expect(await el.searchNext()).to.equal(false);
    expect(seam(el).table.searchCorpus === undefined).to.equal(true);
    el.maxRows = 100;
    await waitUntil(() => counts.at(-1) === 2, 'the query is searched again once content loads');
  });

  it('never hands a legacy query to a workbook source assigned before the locale re-search runs', async () => {
    const queries: string[] = [];
    const source: LyraWorkbookSource = {
      revision: 1,
      sheets: [{ key: 'a', name: 'A', data: { revision: 1, rowCount: 1, columnCount: 1, columnAt: () => ({ key: 'a', label: 'A' }), cellAt: () => 'cell' } }],
      search: async (request) => { queries.push(request.query); return { hits: [], total: 0, exhaustive: true }; },
    };
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer .workbook=${WORKBOOK}></lr-spreadsheet-viewer>`);
    await waitUntil(() => seam(el).fetchState.kind === 'loaded');
    expect(await el.search('alpha')).to.equal(2);
    el.dataSource = source;
    await seam(el).table.hooks.research('alpha');
    await el.updateComplete;
    await aTimeout(30);
    expect(queries).to.deep.equal([]);
  });

  it('resolves only own cell-range anchor data, reading no accessor', async () => {
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer .workbook=${WORKBOOK}></lr-spreadsheet-viewer>`);
    await waitUntil(() => seam(el).fetchState.kind === 'loaded');
    let reads = 0;
    const inherited = Object.create({ kind: 'cell-range', range: 'A2' }) as object;
    const accessor = { kind: 'cell-range', get range(): string { reads++; return 'A2'; } };
    const badSheet = { kind: 'cell-range', range: 'A2', sheet: 0 };
    for (const anchor of [inherited, accessor, badSheet]) expect(await seam(el).applyAnchor(anchor)).to.equal(false);
    expect(reads).to.equal(0);
    expect(await seam(el).applyAnchor({ kind: 'cell-range', range: 'A2', sheet: 'One' })).to.equal(true);
  });

  it('measures sheet names without encoding them, counting a lone surrogate as three bytes', async () => {
    const original = TextEncoder.prototype.encode;
    let encodes = 0;
    TextEncoder.prototype.encode = function (this: TextEncoder, input?: string) { encodes++; return original.call(this, input); };
    try {
      // Name: a lone surrogate (3) + one astral emoji (4) + e-acute (2) = 9 bytes; no rows.
      const workbook = { sheets: [{ name: '\ud800\u{1f600}é', rows: [] }] };
      const fits = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer max-bytes="9" .workbook=${workbook}></lr-spreadsheet-viewer>`);
      const over = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer max-bytes="8" .workbook=${workbook}></lr-spreadsheet-viewer>`);
      await waitUntil(() => seam(fits).fetchState.kind === 'loaded' && seam(over).fetchState.kind === 'error', 'limits never applied');
      expect(encodes).to.equal(0);
    } finally {
      TextEncoder.prototype.encode = original;
    }
  });
});

it('names an unnamed sheet from the host aria-label in source and workbook mode', async () => {
  const data = { revision: 1, rowCount: 1, columnCount: 1, columnAt: () => ({ key: 'a', label: 'A' }), cellAt: () => '1' };
  for (const content of [
    html`<lr-spreadsheet-viewer aria-label="Quarterly report" .dataSource=${{ revision: 1, sheets: [{ key: 'one', name: ' ', data }] }}></lr-spreadsheet-viewer>`,
    html`<lr-spreadsheet-viewer aria-label="Quarterly report" .workbook=${{ sheets: [{ name: ' ', rows: [['A'], ['1']] }] }}></lr-spreadsheet-viewer>`,
  ]) {
    const el = await fixture<LyraSpreadsheetViewer>(content);
    const table = () => el.shadowRoot!.querySelector('[role="table"]');
    await waitUntil(() => table() !== null, 'the sheet renders');
    expect(table()!.getAttribute('aria-label')).to.equal('Quarterly report');
  }
});
