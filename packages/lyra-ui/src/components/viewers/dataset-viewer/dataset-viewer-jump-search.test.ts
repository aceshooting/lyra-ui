import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-dataset-viewer.js';
import type { LyraDatasetViewer } from '../../lr-dataset-viewer.js';
import type { LyraTabularSource } from '../../../data-sources.js';

const FIELDS = Array.from({ length: 80 }, (_, index) => `H${index}`);
const WIDE = {
  fields: FIELDS,
  rows: Array.from({ length: 60 }, (_, row) => Object.fromEntries(FIELDS.map((field, col) => [field, row === 30 && col === 77 ? 'needle' : `r${row}c${col}`]))),
};
const SMALL = { fields: ['name'], rows: [{ name: 'alpha' }, { name: 'beta' }, { name: 'alphabet' }] };

interface JumpSeam {
  fetchState: { kind: string };
  applyAnchor(anchor: unknown): Promise<boolean>;
}
const seam = (el: LyraDatasetViewer): JumpSeam => el as unknown as JumpSeam;
const activeRow = (el: LyraDatasetViewer): unknown =>
  (el.shadowRoot!.querySelector('lr-virtual-list') as (HTMLElement & { activeItemId: unknown }) | null)?.activeItemId;
/** Jumps in the very turn the document is admitted, before the update that renders it. */
async function jumpBeforeRender(el: LyraDatasetViewer, range: string): Promise<boolean> {
  for (let turn = 0; turn < 100 && seam(el).fetchState.kind !== 'loaded'; turn++) await Promise.resolve();
  expect(seam(el).fetchState.kind).to.equal('loaded');
  expect(el.shadowRoot!.querySelector('[part="header-row"]') === null, 'nothing is rendered yet').to.equal(true);
  return seam(el).applyAnchor({ kind: 'cell-range', range });
}

describe('lr-dataset-viewer jump, search and source ownership', () => {
  it('reveals an off-window header cell for a jump made before the first render', async () => {
    const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer style="inline-size: 300px"></lr-dataset-viewer>`);
    el.table = WIDE;
    expect(await jumpBeforeRender(el, 'BZ1')).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="header-row"] [aria-colindex="78"]') === null, 'the header cell is rendered').to.equal(false);
    const shown = [...el.shadowRoot!.querySelectorAll('[part="header-row"] [aria-colindex]')].map((cell) => Number(cell.getAttribute('aria-colindex')));
    expect(shown[0], 'columns stay windowed').to.be.greaterThan(1);
  });

  it('lets neither a cleared search nor an older jump take the active row back', async () => {
    const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer style="inline-size: 300px" max-height="300px" .table=${WIDE}></lr-dataset-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
    const search = el.search('needle');
    el.clearSearch();
    await search;
    await el.updateComplete;
    expect(activeRow(el), 'after clearSearch()').to.equal('');
    const older = seam(el).applyAnchor({ kind: 'cell-range', range: 'BZ3' });
    const newer = seam(el).applyAnchor({ kind: 'cell-range', range: 'A21' });
    expect(await newer).to.equal(true);
    expect(await older).to.equal(false);
    await el.updateComplete;
    expect(activeRow(el), 'after a newer jump').to.equal(19);
  });

  it('drops matches and indexed text with the content of a failed limit reload, then searches again', async () => {
    const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer .table=${SMALL}></lr-dataset-viewer>`);
    await el.updateComplete;
    await waitUntil(() => seam(el).fetchState.kind === 'loaded');
    expect(await el.search('alpha')).to.equal(2);
    const details: { query: string; matchCount: number }[] = [];
    el.addEventListener('lr-search-change', (event) => details.push((event as CustomEvent<{ query: string; matchCount: number }>).detail));
    el.maxRows = 1;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'the lower limit never failed');
    await el.updateComplete;
    expect(details.at(-1)?.matchCount).to.equal(0);
    expect(await el.searchNext()).to.equal(false);
    expect((el as unknown as { tableController: { searchCorpus?: unknown } }).tableController.searchCorpus === undefined, 'the indexed text is released').to.equal(true);
    el.maxRows = 100;
    await waitUntil(() => details.at(-1)?.matchCount === 2, 'the query is searched again once content loads');
    expect(details.at(-1)?.query).to.equal('alpha');
  });

  it('releases the legacy document to a data source and on a genuine disconnect', async () => {
    const source: LyraTabularSource = {
      revision: 1, rowCount: 2, columnCount: 1, columnAt: () => ({ key: 'name', label: 'Provider' }), cellAt: (row) => `cell ${row}`,
    };
    const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer .table=${SMALL}></lr-dataset-viewer>`);
    await waitUntil(() => seam(el).fetchState.kind === 'loaded');
    el.dataSource = source;
    await el.updateComplete;
    await waitUntil(() => seam(el).fetchState.kind === 'idle', 'the superseded document is released');
    el.dataSource = undefined;
    await waitUntil(() => seam(el).fetchState.kind === 'loaded', 'the legacy input loads again');
    const parent = el.parentElement!;
    parent.append(el); // a move keeps the document
    await aTimeout(0);
    expect(seam(el).fetchState.kind).to.equal('loaded');
    el.remove();
    await aTimeout(0);
    expect(seam(el).fetchState.kind, 'released while detached').to.equal('idle');
    parent.append(el);
    await waitUntil(() => seam(el).fetchState.kind === 'loaded' && el.shadowRoot!.querySelector('lr-virtual-list') !== null, 'reloads on reconnect');
  });

  it('never hands a legacy query to a data source assigned before the locale re-search runs', async () => {
    const queries: string[] = [];
    const source: LyraTabularSource = {
      revision: 1, rowCount: 2, columnCount: 1, columnAt: () => ({ key: 'name', label: 'Provider' }), cellAt: (row) => `cell ${row}`,
      search: async (request) => { queries.push(request.query); return { hits: [], total: 0, exhaustive: true }; },
    };
    const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer lang="en" .table=${SMALL}></lr-dataset-viewer>`);
    await waitUntil(() => seam(el).fetchState.kind === 'loaded');
    await el.updateComplete;
    expect(await el.search('alpha')).to.equal(2);
    const hooks = (el as unknown as { tableController: { hooks: { research(query: string): Promise<number> } } }).tableController.hooks;
    el.dataSource = source;
    // What the scheduled locale re-search does when the source wins the race to it.
    await hooks.research('alpha');
    await el.updateComplete;
    await aTimeout(30);
    expect(queries).to.deep.equal([]);
  });

  it('resolves only own cell-range anchor data, reading no accessor', async () => {
    const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer .table=${SMALL}></lr-dataset-viewer>`);
    await waitUntil(() => seam(el).fetchState.kind === 'loaded');
    let reads = 0;
    const inherited = Object.create({ kind: 'cell-range', range: 'A2' }) as object;
    const accessor = { kind: 'cell-range', get range(): string { reads++; return 'A2'; } };
    const badSheet = { kind: 'cell-range', range: 'A2', sheet: 42 };
    for (const anchor of [inherited, accessor, badSheet]) expect(await seam(el).applyAnchor(anchor)).to.equal(false);
    expect(reads).to.equal(0);
    expect(await seam(el).applyAnchor({ kind: 'cell-range', range: 'A2' })).to.equal(true);
  });
});
