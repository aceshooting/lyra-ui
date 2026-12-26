import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraCombobox } from '../../lr-combobox.js';
import type { LyraTable } from '../table/table.class.js';
import type {
  DocumentLibrarySource,
  LibraryDocument,
  LyraDocumentLibrary,
} from './document-library.class.js';
import '../../lr-document-library.js';

interface CursorResult {
  readonly rows: readonly { readonly key: string; readonly value: LibraryDocument }[];
  readonly nextCursor: string | null;
}

interface CursorSource {
  readonly revision: string | number;
  readonly scope: string;
  query(request: { cursor: string | null }): Promise<CursorResult>;
}

type CursorLibrary = LyraDocumentLibrary & {
  cursorSource: CursorSource | undefined;
  readonly cursorNavigation: {
    readonly status: 'idle' | 'loading' | 'ready' | 'error';
    readonly canGoBack: boolean;
    readonly canGoForward: boolean;
  };
  nextCursorPage(): Promise<boolean>;
  previousCursorPage(): Promise<boolean>;
  restartCursorSource(): Promise<boolean>;
};

describe('lr-document-library coverage backfill', () => {
  it('exercises cursorSource pagination, previous/restart, scope change selection reset, query-change, sort, retry, open, and invalid inputs', async () => {
    let failNext = true;
    const cursorSource1: CursorSource = {
      revision: 1,
      scope: 'scope-a',
      async query(request) {
        if (request.cursor === 'c2') {
          if (failNext) {
            failNext = false;
            throw new Error('transient error');
          }
          return {
            rows: [{ key: 'd2', value: { id: 'd2', name: 'Doc Two', tags: ['ops'], updatedAt: '2026-02-01' } }],
            nextCursor: null,
          };
        }
        return {
          rows: [{ key: 'd1', value: { id: 'd1', name: 'Doc One', tags: ['sec'], updatedAt: '2026-01-01' } }],
          nextCursor: 'c2',
        };
      },
    };

    const el = await fixture<CursorLibrary>(html`<lr-document-library
      .sourcePageSize=${2}
      .cursorSource=${cursorSource1}
      .selectedDocumentIds=${['d1']}
    ></lr-document-library>`);
    const grid = () => el.shadowRoot!.querySelector<LyraTable<LibraryDocument>>('lr-table')!;
    await waitUntil(() => el.cursorNavigation.status === 'ready' && el.cursorNavigation.canGoForward && grid().rows[0]?.id === 'd1', 'first batch loads');

    // Advance to failing page 2 -> retry vetoed once, then succeeds (L774-788, L1203-1206).
    expect(await el.nextCursorPage()).to.equal(false);
    await waitUntil(() => el.cursorNavigation.status === 'error' && grid().error, 'page 2 fails');
    await grid().updateComplete;

    const vetoRetry = (e: Event) => e.preventDefault();
    el.addEventListener('lr-retry-request', vetoRetry, { once: true });
    grid().shadowRoot!.querySelector<HTMLElement>('[part~="retry-button"]')!.click();
    await el.updateComplete;
    expect(el.cursorNavigation.status).to.equal('error');

    grid().shadowRoot!.querySelector<HTMLElement>('[part~="retry-button"]')!.click();
    await waitUntil(() => el.cursorNavigation.status === 'ready' && grid().rows[0]?.id === 'd2', 'retry succeeds');

    // Go back to page 1 and restart (L320, L330).
    expect(await el.previousCursorPage()).to.equal(true);
    await waitUntil(() => grid().rows[0]?.id === 'd1', 'back to page 1');
    expect(await el.restartCursorSource()).to.equal(true);
    await waitUntil(() => grid().rows[0]?.id === 'd1', 'restarted');

    // Sort via table header button click in cursor mode (L1131-1165).
    const sortPromise = oneEvent(el, 'lr-sort');
    const nameSortBtn = grid().shadowRoot!.querySelector<HTMLElement>('thead th[data-col-key="name"] button') ??
      grid().shadowRoot!.querySelector<HTMLElement>('thead th[data-col-key="name"]')!;
    nameSortBtn.click();
    const sortEv = await sortPromise;
    expect(sortEv.detail.phase).to.equal('commit');

    // Emit lr-query-change from search input in cursor mode (L1084).
    const queryPromise = oneEvent(el, 'lr-query-change');
    const searchInput = el.shadowRoot!.querySelector<HTMLElement>('[part="search"]')!;
    searchInput.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'One' }, bubbles: true }));
    const queryEv = await queryPromise;
    expect(queryEv.detail.searchTerm).to.equal('One');

    // Wait for search batch to settle, then activate row to emit lr-open (L1198).
    await waitUntil(() => el.cursorNavigation.status === 'ready' && Boolean(grid().shadowRoot?.querySelector('tbody tr[data-row-key]')));
    const openPromise = oneEvent(el, 'lr-open');
    const row = grid().shadowRoot!.querySelector<HTMLElement>('tbody tr[data-row-key]')!;
    row.click();
    expect((await openPromise).detail.documentId).to.equal('d1');

    // Switch to a different cursor scope -> resets selectedDocumentIds (L391-396).
    el.cursorSource = {
      revision: 2,
      scope: 'scope-b',
      async query() {
        return { rows: [{ key: 'd9', value: { id: 'd9', name: 'Other' } }], nextCursor: null };
      },
    };
    await waitUntil(() => grid().rows[0]?.id === 'd9', 'scope-b loaded');
    expect(el.selectedDocumentIds).to.deep.equal([]);

    // Invalid cursor selection & tagFilter in cursor mode (L398, L405-406, L413, L687, L722).
    el.selectedDocumentIds = 'invalid' as unknown as string[];
    el.tagFilter = 'invalid' as unknown as string[];
    await el.updateComplete;
    el.selectedDocumentIds = [];
    el.tagFilter = [];
    await el.updateComplete;

    // Invalid empty cursor scope (L390).
    el.cursorSource = {
      revision: 3,
      scope: '',
      async query() { return { rows: [], nextCursor: null }; },
    };
    await waitUntil(() => el.cursorNavigation.status === 'error', 'empty scope fails');
  });

  it('exercises counted dataSource page clamping, lr-filter-change via tag combobox, facet labels, and sparse documents', async () => {
    const source: DocumentLibrarySource = {
      revision: 1,
      query: async (request) => ({
        total: 1,
        rows: request.pageNumber === 1
          ? [{
              key: 'p1',
              order: 0,
              value: { id: 'p1', name: 'Policy', tags: ['sec'], updatedAt: '2026-03-10' },
            }]
          : [],
        tags: {
          total: 1,
          values: [{ key: 'sec', label: 'Security Policy' }],
          unavailableSelected: [],
        },
      }),
      lookup: async () => [],
      locate: async () => null,
    };

    // Start with out-of-range sourcePageNumber=5 so clamping back to 0 hits L602.
    const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library
      source-page-number="6"
      .dataSource=${source}
    ></lr-document-library>`);
    const table = el.shadowRoot!.querySelector<LyraTable<LibraryDocument>>('lr-table')!;
    await waitUntil(() => table.rows[0]?.id === 'p1', 'counted source loaded');
    expect(el.sourcePageNumber).to.equal(1);

    // Change tag filter combobox -> triggers onTagFilterChange (L1106) and lr-filter-change (L607) with facet labels (L1404).
    const combobox = el.shadowRoot!.querySelector<LyraCombobox>('lr-combobox')!;
    const filterPromise = oneEvent(el, 'lr-filter-change');
    combobox.value = ['sec'];
    combobox.dispatchEvent(new Event('change', { bubbles: true }));
    const filterEv = await filterPromise;
    expect(filterEv.detail.tags).to.deep.equal(['sec']);

    // Switch back to client-side documents with a sparse array (holes hit L898).
    const sparse: LibraryDocument[] = [{ id: 'c1', name: 'Client Doc', tags: ['alpha'] }];
    sparse[2] = { id: 'c2', name: 'After Hole', tags: ['beta'] };
    el.dataSource = undefined;
    el.documents = sparse;
    await el.updateComplete;
    expect(table.rows.length).to.equal(2);
  });
});
