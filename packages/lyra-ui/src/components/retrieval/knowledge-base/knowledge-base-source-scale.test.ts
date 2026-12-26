import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import '../../lr-knowledge-base.js';
import type { KnowledgeBaseSource, KnowledgeSource, LyraKnowledgeBase } from './knowledge-base.class.js';
import type { LyraTable } from '../../data/table/table.class.js';
import type { LyraDropdown } from '../../overlays/overlay/dropdown.class.js';

it('keeps million-source middle and final pages, global summaries and actions bounded', async function () {
  this.timeout(30000); // Budget for a heavily loaded multi-browser host; the asserted bounds are unchanged.
  const total = 1_000_003;
  const values: KnowledgeSource[] = Array.from({ length: total }, (_, index) => ({ id: `s${index}`, name: `Source ${index}`, syncStatus: 'synced' }));
  let fieldReads = 0; let queries = 0; let lookups = 0; let active = 0; let peak = 0;
  const pages: number[] = [];
  const source: KnowledgeBaseSource = {
    revision: 1,
    query: async ({ pageNumber, pageSize }) => {
      queries++; pages.push(pageNumber); active++; peak = Math.max(peak, active);
      await Promise.resolve(); active--;
      return { total, summary: { total, synced: total, syncing: 0, attention: 0 }, rows: values.slice((pageNumber - 1) * pageSize, pageNumber * pageSize).map((value, offset) => ({
        key: value.id, order: (pageNumber - 1) * pageSize + offset,
        value: new Proxy(value, { ownKeys() { throw new Error('Source dictionary walked'); }, getOwnPropertyDescriptor(target, key) { fieldReads++; return Reflect.getOwnPropertyDescriptor(target, key); } }),
      })) };
    },
    lookup: async () => { lookups++; return []; },
    locate: async () => { lookups++; return null; },
  };
  const started = performance.now();
  const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base .strings=${{ loading: 'Loading', tableLoadFailed: 'Load failed' }} .dataSource=${source} .sourcePageSize=${100}></lr-knowledge-base>`);
  const loaded = async (id: string) => {
    await waitUntil(() => el.sourceTotal === total && el.shadowRoot?.querySelector<LyraTable<KnowledgeSource>>('lr-table')?.rows[0]?.id === id, 'source page loaded', { timeout: 20000 });
    const table = el.shadowRoot!.querySelector<LyraTable<KnowledgeSource>>('lr-table')!; await table.updateComplete; return table;
  };
  let grid = await loaded('s0'); el.sourcePageNumber = 5_001; grid = await loaded('s500000');
  expect(grid.rows.length).to.equal(100); expect(grid.shadowRoot!.querySelectorAll('[part="row"]').length).to.be.at.most(100);
  grid.dispatchEvent(new CustomEvent('lr-page-change', { detail: { page: 10_001 }, bubbles: true, composed: true }));
  grid = await loaded('s1000000'); expect(grid.rows.length).to.equal(3);
  const dropdown = grid.shadowRoot!.querySelector<LyraDropdown>('lr-dropdown')!; await dropdown.show();
  let selected = ''; el.addEventListener('lr-source-delete', event => { selected = event.detail.sourceId; });
  dropdown.querySelector('lr-menu')!.dispatchEvent(new CustomEvent('lr-select', { detail: { item: { value: 'delete' } }, bubbles: true, composed: true }));
  expect(selected).to.equal('s1000000'); expect(pages).to.deep.equal([1, 5_001, 10_001]); expect(queries).to.equal(3); expect(lookups).to.equal(0); expect(peak).to.equal(1); expect(fieldReads).to.equal(203 * 9);
  expect([...el.shadowRoot!.querySelectorAll('lr-stat')].map(stat => stat.getAttribute('value'))).to.deep.equal(['1,000,003', '1,000,003', '0', '0']);
  recordScaleMeasurement('lr-knowledge-base', 'n=1000003 allocated sources first middle final pages', { sources: total, queries, lookups, peak, fieldReads, pageRows: grid.rows.length }, { elapsedMs: Math.round(performance.now() - started) });
});

it('keeps legacy table page and sort events inside without touching the source page', async () => {
  const sources: KnowledgeSource[] = [{ id: 'a', name: 'Alpha', syncStatus: 'synced' }, { id: 'b', name: 'Beta', syncStatus: 'synced' }];
  const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`);
  await waitUntil(() => el.shadowRoot?.querySelector<LyraTable<KnowledgeSource>>('lr-table')?.rows.length === 2);
  const grid = el.shadowRoot!.querySelector<LyraTable<KnowledgeSource>>('lr-table')!;
  const escaped: string[] = [];
  for (const type of ['lr-before-page-change', 'lr-page-change', 'lr-sort-request', 'lr-sort']) el.addEventListener(type, () => escaped.push(type));
  grid.dispatchEvent(new CustomEvent('lr-before-page-change', { detail: { page: 2, pageSize: 100, offset: 100 }, bubbles: true, composed: true, cancelable: true }));
  grid.dispatchEvent(new CustomEvent('lr-page-change', { detail: { page: 2 }, bubbles: true, composed: true }));
  grid.dispatchEvent(new CustomEvent('lr-sort-request', { detail: { sortKey: 'name', sortDir: 'desc' }, bubbles: true, composed: true, cancelable: true }));
  grid.dispatchEvent(new CustomEvent('lr-sort', { detail: { sortKey: 'name', sortDir: 'desc' }, bubbles: true, composed: true }));
  await el.updateComplete;
  expect(escaped).to.deep.equal([]);
  expect(el.sourcePageNumber).to.equal(1);
});
