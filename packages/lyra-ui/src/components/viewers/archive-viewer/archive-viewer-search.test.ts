import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { assembleZip, zipEntry } from './fixtures/zip-builder.js';
import '../../lr-archive-viewer.js';
import type { LyraArchiveViewer } from '../../lr-archive-viewer.js';
import { highlightSheetCount, deferred, buildZip, stubFetch, listingWithEntries, settleVirtualList } from '../../../../test/archive-viewer-fixtures.js';
import { ignoreResizeObserverLoopErrors } from '../../../../test/resize-observer-noise.js';

// The ZIP format legally permits two central-directory entries to share one filename, but
// JSZip's own authoring API (`zip.file(name, ...)`) is keyed on that name, so `buildZip()`'s
// `Record<string, string>` shape cannot construct one directly. Instead, build a ZIP with two
// distinct, equal-length names, then rewrite every occurrence of the second name's UTF-8 bytes
// (its local file header AND its central-directory record) to the first name's bytes. An
// equal-length replacement changes no size/offset field anywhere else in the archive, so this is
// a pure byte substitution -- the same "manipulate raw central-directory bytes directly" approach
// `withDeclaredZipEntryCount()` above already uses for a different fixture shape.
function withDuplicateZipEntryName(source: ArrayBuffer, fromName: string, toName: string): ArrayBuffer {
  if (fromName.length !== toName.length) {
    throw new Error('duplicate-name fixture requires equal-length names to preserve ZIP offsets');
  }
  const bytes = new Uint8Array(source.slice(0));
  const from = new TextEncoder().encode(fromName);
  const to = new TextEncoder().encode(toName);
  let replaced = 0;
  for (let i = 0; i <= bytes.length - from.length; i++) {
    let matches = true;
    for (let j = 0; j < from.length; j++) {
      if (bytes[i + j] !== from[j]) { matches = false; break; }
    }
    if (!matches) continue;
    bytes.set(to, i);
    replaced++;
    i += from.length - 1;
  }
  if (replaced === 0) throw new Error(`entry name "${fromName}" not found in ZIP bytes`);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
ignoreResizeObserverLoopErrors('mounts the archive listing in a virtual list');


expectLocaleFallback('ar-EG', ['archiveViewerFile', 'documentPreviewEmpty', 'documentPreviewTypeDocument', 'loadingDocument']);
expectLocaleFallback('tr', ['archiveViewerFile', 'archiveViewerFolder', 'documentPreviewEmpty', 'documentPreviewTypeDocument', 'loadingDocument']);

describe('lr-archive-viewer', () => {
  it('searches virtualized archive entry names and navigates the matching entry', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const restore = stubFetch(await buildZip({
      'README.txt': 'hello world',
      'src/index.js': 'console.log(1);',
    }));
    try {
      el.src = 'https://example.test/archive.zip';
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
      const eventPromise = oneEvent(el, 'lr-search-change');
      expect(await el.search('INDEX.JS')).to.equal(1);
      expect((await eventPromise).detail).to.deep.equal({
        query: 'INDEX.JS',
        matchCount: 1,
        matchCountExact: true,
        activeIndex: 0,
      });
      const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
        activeItemId: string;
        items: readonly { name: string }[];
      };
      // The virtual-list row identity is occurrence-disambiguated (name + index), not the bare
      // name, so a duplicate-named entry elsewhere in the archive can never steal this row's
      // active/aria-current state -- see the duplicate-filename tests below.
      const expectedIndex = list.items.findIndex((item) => item.name === 'src/index.js');
      expect(list.activeItemId).to.equal(`src/index.js\u0000${expectedIndex}`);
      expect(await el.searchNext()).to.be.true;
    } finally {
      restore();
    }
  });
  it('retires the matches of a listing whose max-bytes reload fails and searches again once a reload succeeds', async () => {
    const restore = stubFetch(await buildZip({ 'cat-a.txt': 'a', 'cat-b.txt': 'b' }));
    try {
      const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/cats.zip';
      await loaded;
      expect(await el.search('cat')).to.equal(2);
      const details: { query: string; matchCount: number }[] = [];
      el.addEventListener('lr-search-change', ({ detail }) => details.push({ query: detail.query, matchCount: detail.matchCount }));

      const failed = oneEvent(el, 'lr-render-error');
      el.maxBytes = 16;
      await failed;
      await el.updateComplete;
      expect(details).to.deep.equal([{ query: 'cat', matchCount: 0 }]);
      expect(await el.searchNext()).to.equal(false);
      expect(await el.searchPrevious()).to.equal(false);
      expect(details.length).to.equal(1);

      const reloaded = oneEvent(el, 'lr-load');
      el.maxBytes = 100_000;
      await reloaded;
      expect(details.at(-1)).to.deep.equal({ query: 'cat', matchCount: 2 });
      expect(await el.searchNext()).to.equal(true);
    } finally {
      restore();
    }
  });
  it('follows the true occurrence of a duplicate-named entry through search navigation and aria-current, not the first same-named row', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const buffer = withDuplicateZipEntryName(
      await buildZip({ 'dup/entry-1.txt': 'first', 'dup/entry-2.txt': 'second' }, false),
      'dup/entry-2.txt',
      'dup/entry-1.txt',
    );
    const restore = stubFetch(buffer);
    try {
      el.src = 'https://example.test/duplicate.zip';
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
      const list = el.shadowRoot!.querySelector('lr-virtual-list') as unknown as HTMLElement & {
        items: { name: string }[];
        updateComplete: Promise<boolean>;
        shadowRoot: ShadowRoot;
      };
      await waitUntil(() => list.items?.length === 2);
      // Two distinct central-directory entries collapsed to one shared name -- the reachability
      // precondition for the whole test.
      expect(list.items.map((item) => item.name)).to.deep.equal(['dup/entry-1.txt', 'dup/entry-1.txt']);

      expect(await el.search('dup/entry-1.txt')).to.equal(2);
      expect(await el.searchNext()).to.be.true;
      await list.updateComplete;
      await settleVirtualList();

      const rows = Array.from(list.shadowRoot.querySelectorAll<HTMLElement>('[part="row"]'));
      const activeRows = rows.filter((row) => row.getAttribute('aria-current') === 'true');
      expect(activeRows.length).to.equal(1);
      // The active match after one `searchNext()` is the SECOND occurrence (array index 1) --
      // aria-current must land there, not on the first same-named row (index 0).
      expect(activeRows[0]?.getAttribute('data-row-index')).to.equal('1');
    } finally {
      restore();
    }
  });
  it('resolves a fragment anchor for a duplicate-named entry to its first central-directory occurrence', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const buffer = withDuplicateZipEntryName(
      await buildZip({ 'dup/entry-1.txt': 'first', 'dup/entry-2.txt': 'second' }, false),
      'dup/entry-2.txt',
      'dup/entry-1.txt',
    );
    const restore = stubFetch(buffer);
    try {
      el.src = 'https://example.test/duplicate.zip';
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
      const list = el.shadowRoot!.querySelector('lr-virtual-list') as unknown as HTMLElement & {
        items: { name: string }[];
        shadowRoot: ShadowRoot;
      };
      await waitUntil(() => list.items?.length === 2);
      expect(await el.scrollToAnchor({ kind: 'fragment', id: 'dup/entry-1.txt' })).to.be.true;
      const target = Array.from(list.shadowRoot.querySelectorAll<HTMLElement>('[part~="entry-name"]'))
        .find((node) => node.textContent === 'dup/entry-1.txt')!;
      expect(target.closest('[data-row-index]')?.getAttribute('data-row-index')).to.equal('0');
    } finally {
      restore();
    }
  });
  it('retires the previous archive as soon as src changes, before the next load starts', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const first = await buildZip({ 'first.txt': 'a' });
    const second = await buildZip({ 'second.txt': 'b', 'more.txt': 'c' });
    const firstBody = deferred<ArrayBuffer>();
    const original = window.fetch;
    window.fetch = ((url: string) => Promise.resolve({ ok: true, status: 200, statusText: 'OK',
      arrayBuffer: () => String(url).includes('first') ? firstBody.promise : Promise.resolve(second) } as Response)) as typeof window.fetch;
    try {
      el.src = 'https://example.test/first.zip';
      await el.updateComplete;
      await aTimeout(20);
      const loads: number[] = [];
      el.addEventListener('lr-load', () => loads.push(loads.length));
      el.src = 'https://example.test/second.zip';
      firstBody.resolve(first);
      await waitUntil(() => loads.length > 0, 'the second archive loaded');
      await aTimeout(20);
      expect(loads.length).to.equal(1);
      expect(await el.search('first')).to.equal(0);
      expect(await el.search('second')).to.equal(1);
    } finally {
      window.fetch = original;
    }
  });

  it('resolves superseded searches to zero while steps preserve the current count', async () => {
    const { el, restore } = await listingWithEntries(['report.txt', 'report.csv', 'other.txt']);
    try {
      expect(await Promise.all([el.search('report'), el.search('other')])).to.deep.equal([0, 1]);
      expect(await Promise.all([el.search('report'), el.search('report')])).to.deep.equal([0, 2]);
      expect(await Promise.all([el.search('report'), el.searchNext()])).to.deep.equal([2, true]);
    } finally { restore(); }
  });

  it('keeps a replacement count with the search started by a change listener', async () => {
    const { el, restore } = await listingWithEntries(['report.txt', 'report.csv']);
    try {
      let replacement: Promise<number> | undefined;
      el.addEventListener('lr-search-change', () => { replacement = el.search('report'); }, { once: true });
      expect(await el.search('missing')).to.equal(0);
      expect(await replacement).to.equal(2);
    } finally { restore(); }
  });

  it('searches the new listing when src and search change in the same turn', async () => {
    const { el, restore } = await listingWithEntries(['report.txt', 'report.csv']);
    try {
      expect(await el.search('report')).to.equal(2);
      const replace = stubFetch(await buildZip({ 'report.md': 'new' }));
      try {
        const changes: number[] = [];
        el.addEventListener('lr-search-change', ({ detail }) => changes.push(detail.matchCount));
        const loaded = oneEvent(el, 'lr-load');
        el.src = 'https://example.test/next.zip';
        const next = el.searchNext();
        const previous = el.searchPrevious();
        const count = el.search('report');
        await loaded;
        expect(await next).to.equal(false);
        expect(await previous).to.equal(false);
        expect(await count).to.equal(0);
        expect(changes).not.to.include(2);
        expect(changes.at(-1)).to.equal(1);
      } finally { replace(); }
    } finally { restore(); }
  });

  it('lets a clear or another source supersede a same-turn search', async () => {
    const { el, restore } = await listingWithEntries(['report.txt']);
    try {
      for (const action of ['clear', 'replace']) {
        const loaded = oneEvent(el, 'lr-load');
        el.src = 'https://example.test/' + action + '.zip';
        const pending = el.search('report');
        if (action === 'clear') el.clearSearch();
        else el.src = 'https://example.test/latest.zip';
        await loaded;
        expect(await pending).to.equal(0);
        expect(await el.searchNext()).to.equal(false);
      }
    } finally { restore(); }
  });

  for (const reconnect of [false, true]) {
    it(`retires a deferred source search on disconnect${reconnect ? ' even across an immediate reconnect' : ''}`, async () => {
      const { el, restore } = await listingWithEntries(['report.txt']);
      try {
        const parent = el.parentNode!;
        const changes: string[] = [];
        el.addEventListener('lr-search-change', ({ detail }) => changes.push(detail.query));
        const loaded = reconnect ? oneEvent(el, 'lr-load') : undefined;
        el.src = 'https://example.test/next.zip';
        const pending = el.search('report');
        el.remove();
        if (reconnect) parent.appendChild(el);
        expect(await pending).to.equal(0);
        expect(changes).to.deep.equal([]);
        if (loaded) {
          await loaded;
          expect(changes).to.deep.equal([]);
          expect(await el.search('report')).to.equal(1);
        }
      } finally { restore(); }
    });
  }

  it('applies a search issued while the archive is still loading once its listing arrives', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const buffer = await buildZip({ 'README.md': 'a', 'docs/readme.txt': 'b', 'other.txt': 'c' });
    const response = deferred<Response>();
    const original = window.fetch;
    window.fetch = (() => response.promise) as typeof window.fetch;
    const restore = () => { window.fetch = original; };
    try {
      const changes: Array<{ query: string; matchCount: number }> = [];
      el.addEventListener('lr-search-change', (event) => changes.push((event as CustomEvent).detail));
      el.src = 'https://example.test/archive.zip';
      await el.updateComplete;
      expect(await el.search('readme')).to.equal(0);
      response.resolve({ ok: true, status: 200, statusText: 'OK', arrayBuffer: () => Promise.resolve(buffer) } as Response);
      await waitUntil(() => changes.some((change) => change.matchCount === 2), 'the pending query ran on the loaded listing');
      expect(changes.at(-1)).to.deep.include({ query: 'readme', matchCount: 2 });
    } finally {
      restore();
    }
  });

  it('declines anchors while the archive loads and for entries it does not contain', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    Object.assign(el, { anchorTimeoutMs: 20, anchorRetryIntervalMs: 2 });
    const buffer = await buildZip({ 'README.md': 'a', 'docs/guide.txt': 'b' });
    const response = deferred<Response>();
    const original = window.fetch;
    window.fetch = (() => response.promise) as typeof window.fetch;
    try {
      el.src = 'https://example.test/archive.zip';
      await el.updateComplete;
      expect(await el.scrollToAnchor({ kind: 'fragment', id: 'README.md' })).to.equal(false);
      response.resolve({ ok: true, status: 200, statusText: 'OK', arrayBuffer: () => Promise.resolve(buffer) } as Response);
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
      expect(await el.scrollToAnchor({ kind: 'fragment', id: 'missing.md' })).to.equal(false);
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'nowhere-in-this-listing' })).to.equal(false);
      expect(await el.scrollToAnchor({ kind: 'fragment', id: 'README.md' })).to.equal(true);
    } finally {
      window.fetch = original;
    }
  });

  it('navigates to the previous search match, wrapping from the first to the last', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const restore = stubFetch(await buildZip({
      'a/file-1.txt': '1',
      'a/file-2.txt': '2',
      'a/file-3.txt': '3',
    }));
    try {
      el.src = 'https://example.test/archive.zip';
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
      expect(await el.search('file')).to.equal(3);
      const eventPromise = oneEvent(el, 'lr-search-change');
      expect(await el.searchPrevious()).to.be.true;
      expect((await eventPromise).detail.activeIndex).to.equal(2);
    } finally {
      restore();
    }
  });
  it('clears search matches when searching an empty query', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const restore = stubFetch(await buildZip({ 'README.txt': 'hello world' }));
    try {
      el.src = 'https://example.test/archive.zip';
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
      expect(await el.search('README')).to.equal(1);
      expect(await el.search('')).to.equal(0);
    } finally {
      restore();
    }
  });
  it('no-ops scrolling to the active match when searching before the archive has loaded', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    expect(await el.search('anything')).to.equal(0);
  });
  it('no-ops scrolling to the active match when the search query has no matches', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const restore = stubFetch(await buildZip({ 'README.txt': 'hello world' }));
    try {
      el.src = 'https://example.test/archive.zip';
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
      expect(await el.search('does-not-exist-xyz')).to.equal(0);
    } finally {
      restore();
    }
  });
  it('does not expose the internal virtual-list range event under the canonical lr-visible-range-change name, and stops re-rendering the host once the nested list is bound', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const restore = stubFetch(await buildZip({ 'README.txt': 'hello world' }));
    try {
      el.src = 'https://example.test/archive.zip';
      await waitUntil(() => highlightSheetCount(el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot) === 1);
      await el.updateComplete;
      let leaked = 0;
      el.addEventListener('lr-visible-range-change', () => leaked++);
      let requestUpdateCalls = 0;
      const originalRequestUpdate = el.requestUpdate.bind(el);
      el.requestUpdate = ((...args: Parameters<typeof el.requestUpdate>) => {
        requestUpdateCalls++;
        return originalRequestUpdate(...args);
      }) as typeof el.requestUpdate;
      const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
      const detail = { start: 0, end: 1 };
      // Scroll-frequency windowing events cost no host render once the nested root is bound.
      list.dispatchEvent(new CustomEvent('lr-visible-range-change', { detail, bubbles: true, composed: true }));
      list.dispatchEvent(new CustomEvent('lr-virtual-scroll', { detail, bubbles: true, composed: true }));
      await new Promise<void>((resolve) => queueMicrotask(() => queueMicrotask(() => resolve())));
      expect(leaked).to.equal(0);
      expect(requestUpdateCalls).to.equal(0);
    } finally {
      restore();
    }
  });});

describe('<lr-archive-viewer> search input and live labels', () => {
  it('reports a non-string search query as an empty one', async () => {
    const { el, restore } = await listingWithEntries(['sample.txt']);
    try {
      const change = oneEvent(el, 'lr-search-change');
      await el.search(null as unknown as string);
      const { detail } = (await change) as CustomEvent<{ query: unknown }>;
      expect(detail.query).to.equal('');
    } finally {
      restore();
    }
  });

  it('relabels mounted rows when the strings change after loading', async () => {
    const { el, list, restore } = await listingWithEntries(['folder/', 'sample.txt']);
    try {
      const kinds = (): string[] => Array.from(list.shadowRoot!.querySelectorAll('[part~="entry-kind"]'), node => node.textContent ?? '');
      expect(kinds()).to.include('File');
      el.strings = { archiveViewerFile: 'Fichier', archiveViewerFolder: 'Dossier' };
      await el.updateComplete;
      await waitUntil(() => kinds().includes('Fichier') && kinds().includes('Dossier'), 'the rows take the new labels');
    } finally {
      restore();
    }
  });

  it('keeps fast ASCII search, locale folding, O(1) fragment jumps, stable renderItem, and detached cleanup at scale', async () => {
    const zipEntries = [];
    for (let index = 0; index < 1_200; index++) {
      zipEntries.push(await zipEntry(`packages/mod-${index}/file-${index}.txt`, 'x'));
    }
    zipEntries.push(await zipEntry('src/INDEX-REPORT.md', 'x'));
    zipEntries.push(await zipEntry('docs/café/résumé.txt', 'x'));
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const restore = stubFetch(assembleZip(zipEntries));
    try {
      el.src = 'https://example.test/large.zip';
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
      const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
        items: readonly { name: string }[];
        renderItem: unknown;
        rowHeight: number | 'auto';
        updateComplete: Promise<boolean>;
      };
      await waitUntil(() => list.items?.length === 1_202);
      list.rowHeight = 36;
      await list.updateComplete;

      // Fast ASCII search (lowercase + mixed-case + non-ASCII + non-ASCII query against ASCII).
      const renderItemBeforeSearch = list.renderItem;
      expect(await el.search('index-report')).to.equal(1);
      expect(await el.search('file-999')).to.equal(1);
      expect(await el.search('café')).to.equal(1);
      expect(await el.search('über-missing')).to.equal(0);
      expect(await el.search('mod-10')).to.equal(111);
      expect(await el.searchNext()).to.equal(true);
      expect(await el.searchPrevious()).to.equal(true);
      // Search navigation must not rotate renderItem and force all virtual rows to re-render.
      expect(list.renderItem).to.equal(renderItemBeforeSearch);

      // Turkish locale keeps locale-specific folding for ASCII 'I' -> 'ı'.
      el.lang = 'tr';
      await el.updateComplete;
      expect(await el.search('ı')).to.equal(1);
      el.lang = 'en';
      await el.updateComplete;

      // Repeated deep fragment jumps reuse the lazy O(1) index; text-quote resolves ASCII and non-ASCII.
      expect(await el.scrollToAnchor({ kind: 'fragment', id: 'packages/mod-1100/file-1100.txt' })).to.equal(true);
      expect(await el.scrollToAnchor({ kind: 'fragment', id: 'src/INDEX-REPORT.md' })).to.equal(true);
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'index-report.md' })).to.equal(true);
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'résumé.txt' })).to.equal(true);

      // Genuine disconnect releases the 1,202-entry listing and cached indices.
      el.remove();
      await aTimeout(0);
      const internals = el as unknown as {
        fetchState: { kind: string };
        fragmentIndex: Map<string, number> | null;
        styledVirtualListRoot: ShadowRoot | null;
      };
      expect(internals.fetchState.kind).to.equal('idle');
      expect(internals.fragmentIndex === null).to.equal(true);
      expect(internals.styledVirtualListRoot === null).to.equal(true);
    } finally {
      restore();
    }
  });
});
