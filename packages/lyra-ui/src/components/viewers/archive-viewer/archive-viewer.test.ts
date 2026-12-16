import { setForcedColors } from '../../../../test/wtr-media.js';
import { twoFrames } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { LYRA_DEFAULT_STRINGS } from '../../../internal/localization.js';
import { LyraResourceLimitError, LyraUserFacingError } from '../../../internal/resource-loader.js';
import '../../lr-archive-viewer.js';
import type { LyraArchiveViewer } from '../../lr-archive-viewer.js';
import type JSZipType from 'jszip';
import { assembleZip, zipEntry } from './fixtures/zip-builder.js';
import { viewerHostRole } from '../viewer-semantic-owner.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { TextQuoteIndex } from '../../../internal/text-quote-index.js';
import type { TextQuoteScope } from '../../../internal/text-quote.js';

/** Adopted constructed sheets in a root that carry the archive's nested highlight rules. */
const highlightSheetCount = (root: ShadowRoot | null | undefined): number =>
  (root?.adoptedStyleSheets ?? []).filter((sheet) =>
    Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n').includes('--lr-archive-viewer-highlight-active-outline')).length;

function deferred<T>(): {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
} {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

async function buildZip(files: Record<string, string>, createFolders = true): Promise<ArrayBuffer> {
  const module = (await import('jszip')) as unknown as { default: new () => JSZipType };
  const zip = new module.default();
  for (const [name, content] of Object.entries(files)) zip.file(name, content, { createFolders });
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function withDeclaredZipEntryCount(source: ArrayBuffer, count: number): ArrayBuffer {
  const copy = source.slice(0);
  const view = new DataView(copy);
  for (let offset = copy.byteLength - 22; offset >= 0; offset--) {
    if (view.getUint32(offset, true) !== 0x06054b50) continue;
    view.setUint16(offset + 8, count, true);
    view.setUint16(offset + 10, count, true);
    return copy;
  }
  throw new Error('ZIP end-of-central-directory record not found');
}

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

function stubFetch(buffer: ArrayBuffer, ok = true): () => void { const original = window.fetch; window.fetch = (() => Promise.resolve({ ok, status: ok ? 200 : 404, statusText: ok ? 'OK' : 'Not Found', arrayBuffer: () => Promise.resolve(buffer) } as Response)) as typeof window.fetch; return () => { window.fetch = original; }; }

async function listingWithEntries(names: string[]): Promise<{
  el: LyraArchiveViewer;
  list: HTMLElement & {
    items: { name: string }[];
    rowHeight: number | 'auto';
    scrollToIndex(index: number, options?: { behavior?: ScrollBehavior }): void;
    updateComplete: Promise<boolean>;
  };
  restore: () => void;
}> {
  const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
  const restore = stubFetch(await buildZip(
    Object.fromEntries(names.map((name) => [name, name.endsWith('/') ? '' : 'x'])),
    false,
  ));
  el.src = 'https://example.test/archive.zip';
  await waitUntil(() => {
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as
      | { items?: unknown[]; shadowRoot?: ShadowRoot }
      | null;
    return list?.items?.length === names.length
      && list.shadowRoot?.querySelector('[part~="entry-name"]') !== null;
  });
  return {
    el,
    list: el.shadowRoot!.querySelector('lr-virtual-list') as unknown as HTMLElement & {
      items: { name: string }[];
      rowHeight: number | 'auto';
      scrollToIndex(index: number, options?: { behavior?: ScrollBehavior }): void;
      updateComplete: Promise<boolean>;
    },
    restore,
  };
}

async function settleVirtualList(): Promise<void> {
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

/**
 * The anchor tests below mount an 81-entry `<lr-virtual-list>`, switch it from `row-height="auto"`
 * to a fixed height once its rows exist, and then drive repeated programmatic scrolls through
 * `scrollToAnchor()`'s retry loop. Chromium can dispatch a real `ErrorEvent` reading "ResizeObserver
 * loop completed with undelivered notifications" -- a documented, universally-benign browser
 * message, not a defect in anything this file asserts on. The harness turns any uncaught page error
 * into a failure of whichever test happens to be running, so unfiltered it failed these two tests on
 * CI's contended runner while never firing on a developer machine (verified: two consecutive CI runs
 * failed both tests through wtr's `retries: 1`, and the same file passes eight consecutive local
 * runs).
 *
 * This comment used to call that loop "inherent to virtualization" (measure row -> rebuild offsets
 * -> re-render the window -> apply the scroll-anchor correction). It is not. The avoidable half was
 * `<lr-virtual-list>` calling `observe()` on newly windowed rows from inside its own resize
 * callback, which is now fixed at the source (see `beginResizeDelivery()` there) -- measured to
 * take the same error from 2 to 0 occurrences per full-suite run in `src/performance.test.ts`,
 * whose listener was instrumented to count them.
 *
 * The filter is kept because this file's own count could never be reproduced locally in either
 * state (0 both before and after, matching the "never fires on a developer machine" note above), so
 * there is no local evidence that CI's contended runner is now clean. Removing it would be a guess.
 * Suppression stays scoped to that one message, exactly as `src/performance.test.ts` does; every
 * other uncaught error still fails its test as before.
 */
window.addEventListener(
  'error',
  (e) => {
    if (typeof e.message === 'string' && e.message.includes('ResizeObserver loop')) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },
  true,
);

expectLocaleFallback('ar-EG', ['archiveViewerFile', 'documentPreviewEmpty', 'documentPreviewTypeDocument', 'loadingDocument']);

describe('archive localization', () => { it('defines archive messages', () => { expect(LYRA_DEFAULT_STRINGS.archiveViewerEmpty).to.be.a('string'); expect(LYRA_DEFAULT_STRINGS.archiveViewerFolder).to.be.a('string'); expect(LYRA_DEFAULT_STRINGS.archiveViewerFile).to.be.a('string'); }); });

describe('lr-archive-viewer', () => {
  it('renders the last-entry divider without inline style attribute writes (style-src CSP)', async () => {
    let listing!: Awaited<ReturnType<typeof listingWithEntries>>;
    const writes = await recordInlineStyleWrites(async () => {
      listing = await listingWithEntries(['a.txt', 'b.txt', 'c.txt']);
      await listing.el.updateComplete;
    });
    try {
      expect(writes).to.deep.equal([]);
      expect(highlightSheetCount(listing.list.shadowRoot)).to.equal(1);
      const entries = [...listing.list.shadowRoot!.querySelectorAll<HTMLElement>('[part="entry"]')];
      expect(entries.map((entry) => entry.style.getPropertyValue('--_lr-archive-viewer-entry-divider'))).to.deep.equal(['', '', '0']);
    } finally {
      listing.restore();
    }
  });
  it('renders the empty state by default', async () => { const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`); expect(el.shadowRoot!.querySelector('.empty-note')!.textContent).to.equal('No document to display.'); });

  it('exposes max-height as a live scroll cap on the archive body', async () => {
    const el = await fixture<LyraArchiveViewer>(
      html`<lr-archive-viewer max-height="123px"></lr-archive-viewer>`,
    );
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    expect(el.maxHeight).to.equal('123px');
    expect(base.style.getPropertyValue('--lr-archive-viewer-max-height')).to.equal('123px');
    expect(getComputedStyle(body).maxBlockSize).to.equal('123px');
    expect(getComputedStyle(body).overflowY).to.equal('auto');

    el.maxHeight = '10rem';
    await el.updateComplete;
    expect(base.style.getPropertyValue('--lr-archive-viewer-max-height')).to.equal('10rem');
  });

  it('ignores unsafe maxHeight values before assigning the archive custom property', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    el.maxHeight = '10rem;position:fixed';
    await el.updateComplete;
    expect(base.style.position).to.equal('');
    expect(base.style.getPropertyValue('--lr-archive-viewer-max-height')).to.equal('');
    el.maxHeight = 'calc(10rem + 2px)';
    await el.updateComplete;
    expect(base.style.getPropertyValue('--lr-archive-viewer-max-height'))
      .to.equal('calc(10rem + 2px)');
  });

  it('lists ZIP entries and computes file sizes', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`); const buffer = await buildZip({ 'README.txt': 'hello world', 'src/index.js': 'console.log(1);' }); const restore = stubFetch(buffer);
    try { el.src = 'https://example.test/archive.zip'; await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null || el.shadowRoot!.querySelector('[part="error"]') !== null, undefined, { timeout: 5000 }); expect((el.shadowRoot!.querySelector('[part="error"]')) == null).to.be.true; const list = el.shadowRoot!.querySelector('lr-virtual-list') as unknown as HTMLElement & { items: { name: string; dir: boolean; size: number }[] }; await waitUntil(() => list.items?.length === 3, undefined, { timeout: 5000 }); expect(list.items.map((item) => item.name).sort()).to.deep.equal(['README.txt', 'src/', 'src/index.js']); expect(list.items.find((item) => item.name === 'README.txt')!.size).to.equal(11); expect(list.items.find((item) => item.name === 'src/')!.dir).to.be.true; } finally { restore(); }
  });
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
  });
  it('renders the empty archive message', async () => { const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`); const restore = stubFetch(await buildZip({})); try { el.src = 'https://example.test/empty.zip'; await waitUntil(() => el.shadowRoot!.querySelector('.empty-note')?.textContent === 'This archive is empty.'); } finally { restore(); } });

  it('rejects an excessive central-directory entry count before listing entries', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const buffer = withDeclaredZipEntryCount(await buildZip({ 'one.txt': 'one' }), 10_001);
    const restore = stubFetch(buffer);
    try {
      const errorPromise = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/too-many-entries.zip';
      const event = await errorPromise as CustomEvent<{ error: unknown }>;
      await el.updateComplete;
      expect(event.detail.error).to.be.instanceOf(LyraResourceLimitError);
      expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal(
        'This document is too large to preview.',
      );
    } finally {
      restore();
    }
  });
  it('lists an archive whose declared expanded size is large, since entry bodies are never expanded', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const logs = await Promise.all(['a.log', 'b.log'].map((name) => zipEntry(name, 'x'.repeat(64), { deflate: true })));
    // Each entry declares 80 MiB, both headers agreeing: 160 MiB declared in total.
    const declared = logs.map((entry) => ({ ...entry, uncompressedSize: 80 * 1024 * 1024 }));
    const restore = stubFetch(assembleZip(declared));
    try {
      el.src = 'https://example.test/logs.zip';
      const listed = (): string[] => (
        (el.shadowRoot!.querySelector('lr-virtual-list') as { items?: { name: string }[] } | null)?.items ?? []
      ).map((item) => item.name);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null || listed().length === 2);
      expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent ?? null).to.equal(null);
      expect(listed()).to.deep.equal(['a.log', 'b.log']);
    } finally {
      restore();
    }
  });
  it('rejects an arbitrary prefix before a valid ZIP', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const zip = new Uint8Array(await buildZip({ 'one.txt': 'one' }));
    const prefixed = new Uint8Array(zip.length + 4);
    prefixed.set([0x4d, 0x5a, 0x00, 0x00]);
    prefixed.set(zip, 4);
    const restore = stubFetch(prefixed.buffer);
    try {
      const errorPromise = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/prefixed.zip';
      await errorPromise;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal(
        'This document is too large to preview.',
      );
    } finally {
      restore();
    }
  });
  it('rejects malformed archives and unsafe URLs without an optional parser dependency', async () => {
    const malformed = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const restore = stubFetch(new ArrayBuffer(0));
    try {
      malformed.src = 'https://example.test/archive.zip';
      await waitUntil(() => malformed.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(malformed.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(
        'This document is too large to preview.',
      );
    } finally {
      restore();
    }
    let called = false;
    const original = window.fetch;
    window.fetch = (() => { called = true; return Promise.reject(new Error('unexpected')); }) as typeof window.fetch;
    try {
      const unsafe = await fixture<LyraArchiveViewer>(
        html`<lr-archive-viewer .src=${'java\tscript:alert(1)'}></lr-archive-viewer>`,
      );
      await unsafe.updateComplete;
      expect(called).to.be.false;
      expect(unsafe.shadowRoot!.querySelector('[part="error"]')).to.exist;
    } finally {
      window.fetch = original;
    }
  });
  it('emits one lr-render-error for an unsafe source without fetching it', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const original = window.fetch;
    let fetchCalls = 0;
    let errorCount = 0;
    window.fetch = (() => {
      fetchCalls++;
      return Promise.reject(new Error('unexpected'));
    }) as typeof window.fetch;
    el.addEventListener('lr-render-error', () => errorCount++);
    try {
      const eventPromise = oneEvent(el, 'lr-render-error');
      el.src = 'java\tscript:alert(1)';
      const event = (await Promise.race([
        eventPromise,
        // wait-reason: bounds a hang when the error event never arrives.
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 100)),
      ])) as CustomEvent<{ error: unknown }> | null;
      expect(event).to.not.be.null;
      if (!event) return;
      // Matches every sibling viewer's identical unsafe-source-URL case (calendar-viewer,
      // contact-viewer, csv-viewer, dataset-viewer, document-preview): a LyraUserFacingError, not
      // a plain Error, so a consumer's error handler can distinguish an intentionally-refused,
      // already-localized message from an unexpected failure.
      expect(event.detail.error).to.be.instanceOf(LyraUserFacingError);
      await el.updateComplete;
      expect(fetchCalls).to.equal(0);
      expect(errorCount).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Document URL is not allowed.');
    } finally {
      window.fetch = original;
    }
  });
  it('applies localized empty strings and is accessible', async () => { const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer .strings=${{ documentPreviewEmpty: 'Aucun {type} à afficher.' }}></lr-archive-viewer>`); expect(el.shadowRoot!.querySelector('.empty-note')!.textContent).to.equal('Aucun document à afficher.'); await expect(el).to.be.accessible(); });

  it('lists from owned central-directory metadata without consulting a parser hook', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    let parserCalls = 0;
    (el as unknown as { loadLibrary?: () => never }).loadLibrary = () => {
      parserCalls++;
      throw new Error('a runtime ZIP parser must not be consulted');
    };
    const restore = stubFetch(await buildZip({ 'README.txt': 'hello world' }));
    try {
      el.src = 'https://example.test/archive.zip';
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
      const list = el.shadowRoot!.querySelector('lr-virtual-list') as unknown as HTMLElement & {
        items: { name: string; size: number }[];
      };
      await waitUntil(() => list.items?.length === 1);
      expect(list.items[0]).to.deep.include({ name: 'README.txt', size: 11 });
      expect(parserCalls).to.equal(0);
    } finally {
      restore();
    }
  });


  it('keeps its listing across a same-task move, and reloads after a genuine reconnect', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const buffer = await buildZip({});
    const original = window.fetch;
    let fetchCount = 0;
    window.fetch = (() => {
      fetchCount++;
      return Promise.resolve({
        ok: true,
        headers: { get: () => null },
        arrayBuffer: async () => buffer.slice(0),
      } as unknown as Response);
    }) as typeof window.fetch;
    try {
      el.src = 'https://example.test/archive.zip';
      await waitUntil(() => fetchCount === 1);
      const container = document.createElement('div');
      document.body.append(container);
      container.append(el); // a move: disconnect and reconnect within one task
      await twoFrames();
      expect(fetchCount).to.equal(1);
      el.remove();
      await aTimeout(0); // a genuine disconnect
      container.append(el);
      await waitUntil(() => fetchCount === 2);
      container.remove();
    } finally {
      window.fetch = original;
    }
  });

  it('invalidates a stale fetch rejection across a disconnect and reconnect', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const firstFetch = deferred<Response>();
    const emptyZip = await buildZip({});
    const original = window.fetch;
    let fetchCalls = 0;
    window.fetch = (() => {
      fetchCalls++;
      if (fetchCalls === 1) return firstFetch.promise;
      return Promise.resolve({
        ok: true,
        headers: { get: () => null },
        arrayBuffer: async () => emptyZip.slice(0),
      } as unknown as Response);
    }) as typeof window.fetch;
    const reconnectHost = document.createElement('div');
    document.body.append(reconnectHost);
    let errors = 0;
    el.addEventListener('lr-render-error', () => errors++);
    try {
      el.src = 'https://example.test/archive.zip';
      await waitUntil(() => fetchCalls === 1);
      el.remove();
      await aTimeout(0); // a genuine disconnect (a same-task move keeps the in-flight load)
      firstFetch.reject(new Error('stale archive failure'));
      reconnectHost.append(el);
      await waitUntil(() => fetchCalls === 2);
      await waitUntil(() => el.shadowRoot!.querySelector('.empty-note')?.textContent === 'This archive is empty.');
      expect(errors).to.equal(0);
    } finally {
      reconnectHost.remove();
      window.fetch = original;
    }
  });

  it('never accepts stale archive bytes resolved across a disconnect and reconnect', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const firstBytes = deferred<ArrayBuffer>();
    const staleZip = await buildZip({ 'stale/old.txt': 'old' });
    const freshZip = await buildZip({ 'fresh/new.txt': 'new' });
    const original = window.fetch;
    let fetchCalls = 0;
    window.fetch = (() => {
      fetchCalls++;
      return Promise.resolve({
        ok: true,
        headers: { get: () => null },
        arrayBuffer: () => fetchCalls === 1 ? firstBytes.promise : Promise.resolve(freshZip.slice(0)),
      } as unknown as Response);
    }) as typeof window.fetch;
    const reconnectHost = document.createElement('div');
    document.body.append(reconnectHost);
    try {
      el.src = 'https://example.test/archive.zip';
      await waitUntil(() => fetchCalls === 1);
      el.remove();
      await aTimeout(0); // a genuine disconnect (a same-task move keeps the in-flight load)
      firstBytes.resolve(staleZip);
      reconnectHost.append(el);
      await waitUntil(() => fetchCalls === 2);
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
      const list = el.shadowRoot!.querySelector('lr-virtual-list') as unknown as HTMLElement & {
        items: { name: string }[];
      };
      await waitUntil(() => list.items?.some((entry) => entry.name === 'fresh/new.txt'));
      expect(list.items.some((entry) => entry.name === 'stale/old.txt')).to.equal(false);
    } finally {
      reconnectHost.remove();
      window.fetch = original;
    }
  });

  it('formats entry sizes with the effective locale', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer locale="ar-EG"></lr-archive-viewer>`);
    const restore = stubFetch(await buildZip({ 'README.txt': 'hello world' }));
    try {
      el.src = 'https://example.test/archive.zip';
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part~="entry-size"]') != null);
      const size = el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!.querySelector('[part~="entry-size"]')!;
      expect(size.textContent).to.include(new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 0 }).format(11));
    } finally {
      restore();
    }
  });

  it('names one listing owner from `name` or explicit empty while leaving a non-empty host name on the host', async () => {
    const unnamed = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const base = unnamed.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute('role')).to.be.null;
    expect(base.getAttribute('aria-label')).to.be.null;

    const named = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer name="backup.zip"></lr-archive-viewer>`);
    const namedBase = named.shadowRoot!.querySelector('[part="base"]')!;
    expect(namedBase.getAttribute('role')).to.equal('region');
    expect(namedBase.getAttribute('aria-label')).to.equal('backup.zip');

    const hostLabeled = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer aria-label="Backup contents"></lr-archive-viewer>`);
    const hostLabeledBase = hostLabeled.shadowRoot!.querySelector('[part="base"]')!;
    expect(hostLabeledBase.getAttribute('role')).to.be.null;
    expect(hostLabeledBase.getAttribute('aria-label')).to.be.null;
    expect(hostLabeled.getAttribute('aria-label')).to.equal('Backup contents');
    // The host name reaches a real role owner: the host itself becomes the region.
    expect(viewerHostRole(hostLabeled)).to.equal('region');
    expect(viewerHostRole(named)).to.equal(null);

    const emptyHostLabel = await fixture<LyraArchiveViewer>(
      html`<lr-archive-viewer name="backup.zip" aria-label=""></lr-archive-viewer>`,
    );
    const emptyHostLabelBase = emptyHostLabel.shadowRoot!.querySelector('[part="base"]')!;
    expect(emptyHostLabelBase.getAttribute('role')).to.equal('region');
    expect(emptyHostLabelBase.hasAttribute('aria-label')).to.be.true;
    expect(emptyHostLabelBase.getAttribute('aria-label')).to.equal('');
  });
});

describe('lr-archive-viewer anchor contract across virtualization', () => {
  afterEach(async () => {
    await settleVirtualList();
  });

  const names = [
    ...Array.from({ length: 40 }, (_, index) => `ordinary/file-${index}.txt`),
    'reports/2026/deep-target.csv',
    ...Array.from({ length: 40 }, (_, index) => `trailing/file-${index}.txt`),
  ];
  const targetIndex = 40;

  it('resolves a fragment id as the exact archive-entry path before scrolling its virtual row', async () => {
    const { el, list, restore } = await listingWithEntries(names);
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    try {
      list.rowHeight = 40;
      await list.updateComplete;
      expect(list.shadowRoot!.textContent).to.not.include(names[targetIndex]);
      expect(await el.scrollToAnchor({ kind: 'fragment', id: names[targetIndex]! })).to.be.true;
      await waitUntil(
        () => Array.from(list.shadowRoot!.querySelectorAll<HTMLElement>('[part~="entry-name"]'))
          .some((node) => node.textContent === names[targetIndex]),
      );
      const target = Array.from(list.shadowRoot!.querySelectorAll<HTMLElement>('[part~="entry-name"]'))
        .find((node) => node.textContent === names[targetIndex])!;
      expect(target.closest('[data-row-index]')?.getAttribute('data-row-index')).to.equal(String(targetIndex));
    } finally {
      restore();
    }
  });

  it('resolves a text quote against every entry path, including an unmounted row', async () => {
    const { el, list, restore } = await listingWithEntries(names);
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    try {
      list.rowHeight = 40;
      await list.updateComplete;
      expect(list.shadowRoot!.textContent).to.not.include(names[targetIndex]);
      expect(await el.scrollToAnchor({
        kind: 'text-quote',
        quote: 'deep-target.csv',
        prefix: 'reports/2026/',
      })).to.be.true;
      const target = Array.from(list.shadowRoot!.querySelectorAll<HTMLElement>('[part~="entry-name"]'))
        .find((node) => node.textContent === names[targetIndex])!;
      expect(target.closest('[data-row-index]')?.getAttribute('data-row-index')).to.equal(String(targetIndex));
    } finally {
      restore();
    }
  });

  it('never binds an untrusted archive entry name as a DOM id (DOM-clobbering hazard)', async () => {
    // Regression test: entry.name comes straight out of a fetched ZIP's central directory --
    // fully attacker-controlled. Binding it as a literal `id` is the canonical DOM-clobbering
    // primitive (an `id`/`name` colliding with a `document`/global property). Nothing in this
    // component or lr-virtual-list ever looked an entry up by DOM id (anchor resolution matches
    // entry.name against the DATA, see resolveArchiveAnchor above), so the attribute served no
    // purpose and is now never rendered at all.
    const dangerousNames = ['baseURI', 'body', 'title', 'documentElement'];
    const { list, restore } = await listingWithEntries(dangerousNames);
    try {
      list.rowHeight = 40;
      await list.updateComplete;
      const nameEls = Array.from(list.shadowRoot!.querySelectorAll<HTMLElement>('[part~="entry-name"]'));
      expect(nameEls).to.have.length.greaterThan(0);
      for (const el of nameEls) {
        expect(el.hasAttribute('id'), `unexpected id on entry "${el.textContent}"`).to.be.false;
      }
    } finally {
      restore();
    }
  });

  it('reports a failed fragment jump when a concurrent src reassignment lands during the row wait', async () => {
    const { el, list, restore } = await listingWithEntries(names);
    // One attempt only: the mixin's retry loop would otherwise re-resolve against the newly loaded
    // archive, which is correct behavior but hides this call's own result.
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 0;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 0;
    try {
      list.rowHeight = 40;
      await list.updateComplete;

      // applyAnchor() suspends on `this.updateComplete` after the row is confirmed mounted and
      // before its final entry-name lookup. Reassign `src` through the real public setter from
      // inside exactly that await -- a user clicking a different citation/file tab mid-jump.
      let updateCompleteGetter: (() => Promise<boolean>) | undefined;
      for (let proto = Object.getPrototypeOf(el); proto && !updateCompleteGetter; proto = Object.getPrototypeOf(proto)) {
        updateCompleteGetter = Object.getOwnPropertyDescriptor(proto, 'updateComplete')?.get as (() => Promise<boolean>) | undefined;
      }
      expect(typeof updateCompleteGetter, 'located the real updateComplete getter').to.equal('function');
      let accesses = 0;
      let swapped = false;
      Object.defineProperty(el, 'updateComplete', {
        configurable: true,
        get() {
          accesses += 1;
          const real = updateCompleteGetter!.call(this);
          // 1st access is the mixin's own pre-flight await; the 2nd is applyAnchor's.
          if (accesses !== 2) return real;
          return (async () => {
            await real;
            swapped = true;
            el.src = 'https://example.test/other-archive.zip';
            await updateCompleteGetter!.call(el);
            await aTimeout(0);
            return true;
          })();
        },
      });

      try {
        const found = await el.scrollToAnchor({ kind: 'fragment', id: names[targetIndex]! });
        expect(swapped, 'the reassignment really landed inside the jump').to.equal(true);
        expect(found, 'a jump whose archive was replaced mid-flight is not a success').to.equal(false);
      } finally {
        delete (el as unknown as { updateComplete?: unknown }).updateComplete;
      }
    } finally {
      restore();
    }
  });

  it('gives up scrolling to an anchored row once it is not immediately found and there is no browsing context to retry against', async () => {
    const { el, list, restore } = await listingWithEntries(names);
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    try {
      list.rowHeight = 40;
      await list.updateComplete;
      expect(list.shadowRoot!.textContent).to.not.include(names[targetIndex]);
      // Reports a real document with no browsing context as the owner: `waitForArchiveRow()` cannot
      // fall back to `requestAnimationFrame` and must give up instead of retrying forever, while the
      // rest of the element (its announcer included) still meets a complete Document.
      const detached = document.implementation.createHTMLDocument('');
      expect(detached.defaultView).to.equal(null);
      Object.defineProperty(el, 'ownerDocument', {
        configurable: true,
        get: () => detached,
      });
      try {
        expect(await el.scrollToAnchor({ kind: 'fragment', id: names[targetIndex]! })).to.be.false;
      } finally {
        delete (el as unknown as { ownerDocument?: unknown }).ownerDocument;
      }
    } finally {
      restore();
    }
  });
});

describe('lr-archive-viewer part reachability through the embedded virtual list', () => {
  // Entry rows are produced by this component's `renderItem` but committed into
  // `<lr-virtual-list>`'s OWN shadow root, one boundary deeper than this component's stylesheet.
  // Every assertion reads back the *rendered* result on the real row element -- a declaration that
  // never matches is indistinguishable from a working one when read off the stylesheet source.
  function resolveDeclaration(root: ShadowRoot, declaration: string, property: string): string {
    const probe = document.createElement('span');
    probe.setAttribute('style', declaration);
    root.appendChild(probe);
    const value = getComputedStyle(probe).getPropertyValue(property);
    probe.remove();
    return value;
  }

  async function listing(className = ''): Promise<{ el: LyraArchiveViewer; vlistRoot: ShadowRoot; restore: () => void }> {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer class=${className} name="backup.zip"></lr-archive-viewer>`);
    const restore = stubFetch(await buildZip({ 'src/': '', 'README.txt': 'hello world' }, false));
    el.src = 'https://example.test/archive.zip';
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part~="entry"]') != null,
      undefined,
      { timeout: 5000 },
    );
    return { el, vlistRoot: el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!, restore };
  }

  it('applies the entry-row layout to rows rendered inside the virtual list', async () => {
    const { vlistRoot, restore } = await listing();
    try {
      const row = vlistRoot.querySelector('[part~="entry"]') as HTMLElement;
      const style = getComputedStyle(row);
      expect(style.display).to.equal('flex');
      expect(style.alignItems).to.equal('center');
      expect(style.fontSize).to.equal(resolveDeclaration(vlistRoot, 'font-size: var(--lr-font-size-sm)', 'font-size'));
      const quiet = resolveDeclaration(vlistRoot, 'color: var(--lr-color-text-quiet)', 'color');
      const size = vlistRoot.querySelector('[part~="entry-size"]') as HTMLElement;
      expect(getComputedStyle(size).color).to.equal(quiet);
      expect(getComputedStyle(size).fontSize).to.equal(
        resolveDeclaration(vlistRoot, 'font-size: var(--lr-font-size-md-sm)', 'font-size'),
      );
      const icon = vlistRoot.querySelector('[part~="entry-icon"]') as HTMLElement;
      // `inline-flex` blockifies to `flex` here because the icon is a flex item of the row; a
      // <span> with no rule applied would compute to `block` instead.
      expect(getComputedStyle(icon).display).to.equal('flex');
      expect(getComputedStyle(icon).color).to.equal(quiet);
      const name = vlistRoot.querySelector('[part~="entry-name"]') as HTMLElement;
      expect(getComputedStyle(name).textOverflow).to.equal('ellipsis');
      expect(getComputedStyle(name).whiteSpace).to.equal('nowrap');
    } finally {
      restore();
    }
  });

  it('gives a directory entry name the directory treatment and a file entry name the plain one', async () => {
    const { vlistRoot, restore } = await listing();
    try {
      const dirName = vlistRoot.querySelector('[part~="entry-name-dir"]') as HTMLElement;
      expect(dirName.textContent).to.equal('src/');
      const semibold = resolveDeclaration(vlistRoot, 'font-weight: var(--lr-font-weight-semibold)', 'font-weight');
      expect(getComputedStyle(dirName).fontWeight).to.equal(semibold);

      const names = vlistRoot.querySelectorAll('[part~="entry-name"]');
      expect(names).to.have.lengthOf(2);
      const fileName = Array.from(names).find((node) => node.textContent === 'README.txt') as HTMLElement;
      expect(fileName.getAttribute('part')).to.equal('entry-name');
      expect(getComputedStyle(fileName).fontWeight).to.not.equal(semibold);
    } finally {
      restore();
    }
  });

  it('isolates entry names and formatted sizes from an inherited RTL direction', async () => {
    const { el, vlistRoot, restore } = await listing();
    try {
      const names = Array.from(vlistRoot.querySelectorAll<HTMLElement>('[part~="entry-name"]'));
      expect(names.every((name) => name.getAttribute('dir') === 'auto')).to.be.true;
      expect(vlistRoot.querySelector('[part~="entry-size"]')!.getAttribute('dir')).to.equal('auto');

      el.dir = 'rtl';
      el.style.inlineSize = '360px';
      await el.updateComplete;
      const firstName = names[0]!;
      expect(getComputedStyle(firstName).textAlign).to.equal('right');
      const range = document.createRange();
      range.selectNodeContents(firstName);
      expect(firstName.getBoundingClientRect().right - range.getBoundingClientRect().right).to.be.at.most(4);
    } finally {
      restore();
    }
  });

  it('lets a consumer stylesheet reach the virtualized rows through exportparts', async () => {
    const sheet = document.createElement('style');
    sheet.textContent = `
      lr-archive-viewer.consumer-probe::part(entry) { background: rgb(1, 2, 3); }
      lr-archive-viewer.consumer-probe::part(entry-name-dir) { color: rgb(4, 5, 6); }
    `;
    document.head.append(sheet);
    const { vlistRoot, restore } = await listing('consumer-probe');
    try {
      const row = vlistRoot.querySelector('[part~="entry"]') as HTMLElement;
      expect(getComputedStyle(row).backgroundColor).to.equal('rgb(1, 2, 3)');
      const dirName = vlistRoot.querySelector('[part~="entry-name-dir"]') as HTMLElement;
      expect(getComputedStyle(dirName).color).to.equal('rgb(4, 5, 6)');
    } finally {
      restore();
      sheet.remove();
    }
  });

  it('emits one entry-scoped text-quote anchor for a selection inside the nested shadow root', async function () {
    const { el, vlistRoot, restore } = await listing();
    const name = Array.from(vlistRoot.querySelectorAll<HTMLElement>('[part~="entry-name"]'))
      .find((node) => node.textContent === 'README.txt')!;
    const textNode = Array.from(name.childNodes)
      .find((node): node is Text => node.nodeType === Node.TEXT_NODE && node.textContent === 'README.txt')!;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 'README'.length);
    const selection = (
      vlistRoot as unknown as { getSelection?: () => Selection | null }
    ).getSelection?.() ?? window.getSelection()!;
    const events: CustomEvent[] = [];
    el.addEventListener('lr-text-select', (event) => events.push(event as CustomEvent));
    try {
      selection.removeAllRanges();
      selection.addRange(range);
      // WebKit silently drops a programmatic `addRange()` whose boundary nodes live in a shadow
      // tree (verified: `rangeCount` stays 0 and `getComposedRanges()` returns nothing, while
      // Chromium and Firefox both accept it). There is then no selection for the component to read,
      // so this asserts nothing about `lr-archive-viewer` -- a real drag-selection still works
      // there, it is only the *programmatic* setup that has no WebKit equivalent. Skip rather than
      // fail, so the gap stays visible in the report instead of reading as a product defect.
      if (selection.rangeCount === 0) this.skip();
      name.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      await twoFrames();
      expect(events).to.have.lengthOf(1);
      expect(events[0]!.detail.text).to.equal('README');
      expect(events[0]!.detail.anchor).to.deep.include({
        kind: 'text-quote',
        quote: 'README',
      });
    } finally {
      selection.removeAllRanges();
      restore();
    }
  });

  it('does not emit an archive anchor for a selection spanning two entry rows', async function () {
    const { el, vlistRoot, restore } = await listing();
    const names = Array.from(vlistRoot.querySelectorAll<HTMLElement>('[part~="entry-name"]'));
    const textOf = (element: HTMLElement): Text => Array.from(element.childNodes)
      .find((node): node is Text => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim().length > 0)!;
    const range = document.createRange();
    range.setStart(textOf(names[0]!), 0);
    range.setEnd(textOf(names.at(-1)!), 2);
    const selection = (
      vlistRoot as unknown as { getSelection?: () => Selection | null }
    ).getSelection?.() ?? window.getSelection()!;
    const events: CustomEvent[] = [];
    el.addEventListener('lr-text-select', (event) => events.push(event as CustomEvent));
    try {
      selection.removeAllRanges();
      selection.addRange(range);
      // See the single-entry selection test: WebKit drops programmatic shadow-tree ranges.
      if (selection.rangeCount === 0) this.skip();
      names[0]!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      await twoFrames();
      expect(events.filter((event) => event.detail?.anchor != null)).to.have.lengthOf(0);
    } finally {
      selection.removeAllRanges();
      restore();
    }
  });

  it('reports a selection that only fires selectionchange (touch handles) once, and not again for an unchanged keyup', async () => {
    const { el, vlistRoot, restore } = await listing();
    const name = Array.from(vlistRoot.querySelectorAll<HTMLElement>('[part~="entry-name"]'))
      .find((node) => node.textContent === 'README.txt')!;
    const textNode = Array.from(name.childNodes)
      .find((node): node is Text => node.nodeType === Node.TEXT_NODE && node.textContent === 'README.txt')!;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 'README'.length);
    const originalGetSelection = window.getSelection;
    const events: CustomEvent[] = [];
    el.addEventListener('lr-text-select', (event) => events.push(event as CustomEvent));
    const frames = async (count = 2): Promise<void> => {
      for (let index = 0; index < count; index += 1) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
    };
    try {
      // WebKit drops programmatic shadow selections, so the reported selection is stubbed.
      window.getSelection = (() => ({
        getComposedRanges: () => [{
          startContainer: range.startContainer,
          startOffset: range.startOffset,
          endContainer: range.endContainer,
          endOffset: range.endOffset,
        }],
        getRangeAt: () => range,
        isCollapsed: false,
        rangeCount: 1,
      })) as unknown as typeof window.getSelection;
      document.dispatchEvent(new Event('selectionchange'));
      await frames();
      expect(events.length, 'a settled selectionchange reports the selection').to.equal(1);
      expect(events[0]!.detail.text).to.equal('README');
      name.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control', bubbles: true, composed: true }));
      name.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      document.dispatchEvent(new Event('selectionchange'));
      await frames();
      expect(events.length, 'an unchanged selection is not reported again').to.equal(1);
    } finally {
      window.getSelection = originalGetSelection;
      restore();
    }
  });

  it('does not emit lr-text-select when there is no active selection', async () => {
    const { el, vlistRoot, restore } = await listing();
    const selection = (
      vlistRoot as unknown as { getSelection?: () => Selection | null }
    ).getSelection?.() ?? window.getSelection()!;
    const events: CustomEvent[] = [];
    el.addEventListener('lr-text-select', (event) => events.push(event as CustomEvent));
    try {
      selection.removeAllRanges();
      const row = vlistRoot.querySelector('[part~="entry"]') as HTMLElement;
      row.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      await twoFrames();
      expect(events).to.have.lengthOf(0);
    } finally {
      restore();
    }
  });

  it('does not emit lr-text-select for a selection with no renderable text (the decorative icon)', async () => {
    // A real drag-selection over pure SVG glyph content (no text) gets auto-collapsed by the
    // engine before it can ever reach `addRange()` -- verified empirically in this environment, not
    // something this component controls. Stubbing `getComposedRanges()` to report a *valid*,
    // non-collapsed composed range over just the icon span (one sibling index to the next, no text
    // node in between) reaches the same `emitSelection()` code path deterministically instead.
    const { el, vlistRoot, restore } = await listing();
    const row = vlistRoot.querySelector('[part~="entry"]') as HTMLElement;
    const globalSelectionObj = window.getSelection() as (Selection & { getComposedRanges?: unknown }) | null;
    const hadOwn = globalSelectionObj
      ? Object.prototype.hasOwnProperty.call(globalSelectionObj, 'getComposedRanges')
      : false;
    const ownDescriptor = globalSelectionObj && hadOwn
      ? Object.getOwnPropertyDescriptor(globalSelectionObj, 'getComposedRanges')
      : undefined;
    if (globalSelectionObj) {
      Object.defineProperty(globalSelectionObj, 'getComposedRanges', {
        configurable: true,
        // Spans row's first child (the icon span) as a whole sibling range -- non-collapsed
        // (offset 0 to 1) but containing no text node at all.
        value: () => [{ startContainer: row, startOffset: 0, endContainer: row, endOffset: 1 }],
      });
    }
    const events: CustomEvent[] = [];
    el.addEventListener('lr-text-select', (event) => events.push(event as CustomEvent));
    try {
      row.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      await twoFrames();
      expect(events).to.have.lengthOf(0);
    } finally {
      if (globalSelectionObj) {
        if (hadOwn && ownDescriptor) {
          Object.defineProperty(globalSelectionObj, 'getComposedRanges', ownDescriptor);
        } else {
          delete (globalSelectionObj as unknown as { getComposedRanges?: unknown }).getComposedRanges;
        }
      }
      restore();
    }
  });

  it('resolves a selection through the document-level selection fallback when composed-range lookup and the nested shadow selection are both unavailable', async function () {
    const { el, vlistRoot, restore } = await listing();
    const name = Array.from(vlistRoot.querySelectorAll<HTMLElement>('[part~="entry-name"]'))
      .find((node) => node.textContent === 'README.txt')!;
    const textNode = Array.from(name.childNodes)
      .find((node): node is Text => node.nodeType === Node.TEXT_NODE && node.textContent === 'README.txt')!;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 'README'.length);
    const events: CustomEvent[] = [];
    el.addEventListener('lr-text-select', (event) => events.push(event as CustomEvent));
    // Forces the full fallback chain this test targets: without a supported `getComposedRanges`
    // *and* without the nested shadow root's own `getSelection()`, the component must fall all the
    // way back to the document-level `getSelection()` -- both stubs are restored afterward, since
    // these are shared built-ins (a prototype method and the shadow root instance itself).
    const globalSelectionObj = window.getSelection() as (Selection & { getComposedRanges?: unknown }) | null;
    const hadOwnComposed = globalSelectionObj
      ? Object.prototype.hasOwnProperty.call(globalSelectionObj, 'getComposedRanges')
      : false;
    const composedDescriptor = globalSelectionObj && hadOwnComposed
      ? Object.getOwnPropertyDescriptor(globalSelectionObj, 'getComposedRanges')
      : undefined;
    if (globalSelectionObj) {
      Object.defineProperty(globalSelectionObj, 'getComposedRanges', { configurable: true, value: undefined });
    }
    const hadOwnNestedSelection = Object.prototype.hasOwnProperty.call(vlistRoot, 'getSelection');
    const nestedSelectionDescriptor = hadOwnNestedSelection
      ? Object.getOwnPropertyDescriptor(vlistRoot, 'getSelection')
      : undefined;
    Object.defineProperty(vlistRoot, 'getSelection', { configurable: true, value: undefined });
    try {
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      // Same WebKit programmatic-selection gap noted above -- skip rather than fail.
      if (selection.rangeCount === 0) this.skip();
      name.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      await twoFrames();
      expect(events).to.have.lengthOf(1);
      expect(events[0]!.detail.text).to.equal('README');
      selection.removeAllRanges();
    } finally {
      if (globalSelectionObj) {
        if (hadOwnComposed && composedDescriptor) {
          Object.defineProperty(globalSelectionObj, 'getComposedRanges', composedDescriptor);
        } else {
          delete (globalSelectionObj as unknown as { getComposedRanges?: unknown }).getComposedRanges;
        }
      }
      if (hadOwnNestedSelection && nestedSelectionDescriptor) {
        Object.defineProperty(vlistRoot, 'getSelection', nestedSelectionDescriptor);
      } else {
        delete (vlistRoot as unknown as { getSelection?: unknown }).getSelection;
      }
      restore();
    }
  });

  it('does not emit lr-text-select when there is no browsing context to read any selection from at all', async () => {
    // The absolute-last resort of `nestedSelection ?? globalSelection ?? null`: reachable only when
    // the element's own `ownerDocument.defaultView` is null (e.g. adopted into a windowless
    // document -- see the analogous `scrollToAnchor` test above) *and* the nested shadow root
    // exposes no `getSelection()`, so neither fallback ever produces a Selection to read.
    const { el, vlistRoot, restore } = await listing();
    const hadOwnNestedSelection = Object.prototype.hasOwnProperty.call(vlistRoot, 'getSelection');
    const nestedSelectionDescriptor = hadOwnNestedSelection
      ? Object.getOwnPropertyDescriptor(vlistRoot, 'getSelection')
      : undefined;
    Object.defineProperty(vlistRoot, 'getSelection', { configurable: true, value: undefined });
    Object.defineProperty(el, 'ownerDocument', {
      configurable: true,
      get: () => ({ defaultView: null }),
    });
    const events: CustomEvent[] = [];
    el.addEventListener('lr-text-select', (event) => events.push(event as CustomEvent));
    try {
      const row = vlistRoot.querySelector('[part~="entry"]') as HTMLElement;
      row.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      await twoFrames();
      expect(events).to.have.lengthOf(0);
    } finally {
      delete (el as unknown as { ownerDocument?: unknown }).ownerDocument;
      if (hadOwnNestedSelection && nestedSelectionDescriptor) {
        Object.defineProperty(vlistRoot, 'getSelection', nestedSelectionDescriptor);
      } else {
        delete (vlistRoot as unknown as { getSelection?: unknown }).getSelection;
      }
      restore();
    }
  });

  it('runs the previous entry-selection cleanup when the archive reloads to an empty listing', async () => {
    const { el, restore } = await listing();
    const originalCleanup = (
      el as unknown as { selectionCleanup?: () => void }
    ).selectionCleanup;
    expect(originalCleanup).to.be.a('function');
    let cleanupCalls = 0;
    (el as unknown as { selectionCleanup?: () => void }).selectionCleanup = () => {
      cleanupCalls++;
      originalCleanup!();
    };
    restore();
    const restoreEmpty = stubFetch(await buildZip({}));
    try {
      el.src = 'https://example.test/empty.zip';
      await waitUntil(() => el.shadowRoot!.querySelector('.empty-note') !== null);
      expect(cleanupCalls).to.equal(1);
    } finally {
      restoreEmpty();
    }
  });

  it('does not adopt a second highlight stylesheet when one is already adopted in the virtual-list shadow root', async () => {
    const { el, vlistRoot, restore } = await listing();
    try {
      expect(highlightSheetCount(vlistRoot)).to.equal(1);
      expect(vlistRoot.querySelectorAll('style').length).to.equal(0);
      (el as unknown as { styledVirtualListRoot: ShadowRoot | null }).styledVirtualListRoot = null;
      (el as unknown as { syncArchiveNestedRoot(): void }).syncArchiveNestedRoot();
      expect(highlightSheetCount(vlistRoot)).to.equal(1);
    } finally {
      restore();
    }
  });

  it('paints a visible entry-path text quote in the fallback highlight path', async () => {
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    try {
      const { el, vlistRoot, restore } = await listing();
      try {
        el.highlights = [{
          id: 'readme',
          tone: 'warning',
          anchor: { kind: 'text-quote', quote: 'README' },
        }];
        await el.updateComplete;
        await waitUntil(
          () => vlistRoot.querySelector('mark[data-lr-highlight-tone="warning"]') !== null,
        );
        const mark = vlistRoot.querySelector<HTMLElement>(
          'mark[data-lr-highlight-tone="warning"]',
        )!;
        expect(mark.getAttribute('part')).to.include('highlight');
        expect(getComputedStyle(mark).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
      } finally {
        restore();
      }
    } finally {
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  });

  it('renders a neutral-tone highlight with real contrast against the ambient entry-row background', async () => {
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    try {
      const { el, vlistRoot, restore } = await listing();
      try {
        el.highlights = [{ id: 'readme', tone: 'neutral', anchor: { kind: 'text-quote', quote: 'README' } }];
        await el.updateComplete;
        await waitUntil(() => vlistRoot.querySelector('mark[data-lr-highlight-tone="neutral"]') !== null);
        const mark = vlistRoot.querySelector<HTMLElement>('mark[data-lr-highlight-tone="neutral"]')!;
        const row = mark.closest('[part~="entry"]') as HTMLElement;

        // `neutral` is a first-class documented LyraHighlightTone. Falling its background back to
        // the very token the viewer paints its own surface with makes the highlight invisible --
        // the row shows exactly that ambient colour, so the marked text reads as unhighlighted.
        const ambient = resolveDeclaration(vlistRoot, 'background: var(--lr-color-surface)', 'background-color');
        expect(getComputedStyle(mark).backgroundColor).to.not.equal(ambient);
        expect(getComputedStyle(mark).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
        expect(getComputedStyle(mark).backgroundColor).to.not.equal(getComputedStyle(row).backgroundColor);

        // Still fully retunable through the documented cssprop.
        el.style.setProperty('--lr-archive-viewer-highlight-neutral-bg', 'rgb(9, 8, 7)');
        expect(getComputedStyle(mark).backgroundColor).to.equal('rgb(9, 8, 7)');
      } finally {
        restore();
      }
    } finally {
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  });

  it('is accessible with entries listed', async () => {
    const { el, vlistRoot, restore } = await listing();
    try {
      expect(vlistRoot.querySelectorAll('[part~="entry"]')).to.have.lengthOf(2);
      await expect(el).to.be.accessible();
    } finally {
      restore();
    }
  });
});

describe('lr-archive-viewer canonical -bg custom properties after alias retirement', () => {
  const tones = ['accent', 'success', 'warning', 'danger', 'neutral'] as const;
  const names = ['alpha.txt', 'beta.txt', 'gamma.txt', 'delta.txt', 'omega.txt'];
  const colorFor = (index: number): string => `rgb(${index + 1}, ${index + 2}, ${index + 3})`;
  const declarations = (suffix: 'bg' | 'background', offset: number): string => [
    ...tones.map((tone, index) => `--lr-archive-viewer-highlight-${tone}-${suffix}: ${colorFor(index + offset)};`),
    `--lr-archive-viewer-highlight-active-${suffix}: ${colorFor(offset + 5)};`,
  ].join(' ');

  const paints = async (style: string): Promise<string[]> => {
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    try {
      const { el, list, restore } = await listingWithEntries(names);
      try {
        el.setAttribute('style', style);
        el.highlights = tones.map((tone, index) => ({
          id: tone,
          tone,
          anchor: { kind: 'text-quote', quote: names[index]!.slice(0, -'.txt'.length) },
        }));
        await el.updateComplete;
        const root = list.shadowRoot!;
        const markFor = (tone: string) => root.querySelector<HTMLElement>(`mark[data-lr-highlight-tone="${tone}"]`);
        await waitUntil(() => tones.every((tone) => markFor(tone) !== null), 'every tone painted a fallback mark');
        return tones.map((tone) => getComputedStyle(markFor(tone)!).backgroundColor);
      } finally {
        restore();
      }
    } finally {
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  };

  const expected = (offset: number): string[] => tones.map((_, index) => colorFor(index + offset));

  // Active backgrounds use the native Highlight API; fallback active marks use an outline.
  const activePaint = async (style: string): Promise<string> => {
    const { el, list, restore } = await listingWithEntries(['active.txt']);
    try {
      el.setAttribute('style', style);
      el.highlights = [{ id: 'active', anchor: { kind: 'text-quote', quote: 'active' } }];
      el.activeHighlightId = 'active';
      await el.updateComplete;
      const registry = (CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights;
      const activeRange = (): Range | undefined => [...(registry.get('lr-highlight-active') ?? [])]
        .find((range) => list.shadowRoot!.contains(range.startContainer) && range.toString() === 'active');
      await waitUntil(() => activeRange() !== undefined, 'the archive entry owns a painted native active range');
      const target = activeRange()!.startContainer.parentElement!;
      return getComputedStyle(target, '::highlight(lr-highlight-active)').backgroundColor;
    } finally {
      restore();
    }
  };

  it('paints the native active range from its canonical background token', async () => {
    expect(await activePaint(declarations('bg', 0))).to.equal(colorFor(5));
  });

  it('ignores the retired active background token', async () => {
    expect(await activePaint(declarations('background', 50))).to.equal(await activePaint(''));
  });

  it('prefers the canonical active background when both spellings are set', async () => {
    expect(await activePaint(`${declarations('background', 50)} ${declarations('bg', 0)}`)).to.equal(colorFor(5));
  });

  it('paints every tone from the canonical -bg properties', async () => {
    expect(await paints(declarations('bg', 0))).to.deep.equal(expected(0));
  });

  it('ignores the retired -background spellings while retaining the canonical paint baseline', async () => {
    expect(await paints(declarations('background', 50))).to.deep.equal(await paints(''));
    expect(await paints(declarations('bg', 0))).to.deep.equal(expected(0));
  });

  it('lets the canonical -bg property win when both spellings are set', async () => {
    expect(await paints(`${declarations('background', 50)} ${declarations('bg', 0)}`)).to.deep.equal(expected(0));
  });
});

describe('element entry registration', () => {
  it('registers the ZIP document kind for <lr-document-viewer>, like the other viewer element entries', async () => {
    const { findDocumentRenderer, loadDocumentRenderer } = await import('../document-viewer/registry.js');
    const file = { name: 'a.zip', mimeType: 'application/zip', src: 'https://example.test/a.zip' };
    const definition = findDocumentRenderer(file);
    expect(definition?.capabilities?.anchors).to.deep.equal(['text-quote', 'fragment']);
    expect(findDocumentRenderer({ ...file, mimeType: 'application/x-zip-compressed' })).to.exist;
    const resolved = await loadDocumentRenderer(definition!);
    expect(typeof resolved.render).to.equal('function');
  });
});

it('caps the archive list itself and shrinks a short listing to its entries', async () => {
  const { el, list, restore } = await listingWithEntries(['one','two']);
  try {
    const port = list.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const spacer = list.shadowRoot!.querySelector<HTMLElement>('[part="spacer"]')!;
    expect(port.clientHeight).to.be.closeTo(spacer.offsetHeight, 1);
    el.maxHeight = '40px';
    await el.updateComplete;
    expect(port.clientHeight).to.be.at.most(40);
    expect(getComputedStyle(list.shadowRoot!.querySelector('[part~="entry-name"]')!).unicodeBidi).to.equal('isolate');
  } finally { restore(); }
});

it('outlines an archive highlight in forced colors', async () => {
  const original = globalThis.Highlight;
  await setForcedColors('active');
  try {
    Reflect.set(globalThis, 'Highlight', undefined);
    const { el, list, restore } = await listingWithEntries(['sample.txt']);
    try {
      el.highlights = [{ id: 'path', tone: 'warning', anchor: { kind: 'text-quote', quote: 'sample' } }];
      const mark = () => list.shadowRoot!.querySelector('mark[data-lr-highlight-tone]');
      await waitUntil(() => !!mark());
      expect(getComputedStyle(mark()!).outlineStyle).to.equal('solid');
    } finally { restore(); }
  } finally {
    Reflect.set(globalThis, 'Highlight', original);
    await setForcedColors('none');
  }
});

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
});

describe('lr-archive-viewer source, scope and locale hardening', () => {
  it('retires a pending entry anchor when the archive is replaced', async () => {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const first = await buildZip({ 'a.txt': 'x' });
    const second = await buildZip({ 'target.txt': 'x' });
    let restore = stubFetch(first);
    try {
      el.src = 'https://example.test/first.zip';
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
      const pending = el.scrollToAnchor({ kind: 'fragment', id: 'target.txt' });
      await aTimeout(20);
      restore();
      restore = stubFetch(second);
      el.src = 'https://example.test/second.zip';
      expect(await pending).to.equal(false);
    } finally {
      restore();
    }
  });

  it('keeps hidden entry kind and size text out of the text-quote scope', async () => {
    const { el, list, restore } = await listingWithEntries(['folder/', 'report.txt']);
    try {
      await settleVirtualList();
      const root = list.shadowRoot!.querySelector('[part="spacer"]')!;
      const scope = (el as unknown as { buildTextScope(root: Element): TextQuoteScope }).buildTextScope(root);
      expect(scope.text).to.include('report.txt');
      expect(scope.text).not.to.include('File');
      expect(scope.text).not.to.include('Folder');
      expect(scope.text).not.to.match(/\d\s*B/);
    } finally {
      restore();
    }
  });

  it('normalizes the quote once instead of once per entry probe', async () => {
    const names = Array.from({ length: 1_500 }, (_, index) => `e${String(index).padStart(5, '0')}.txt`);
    const { el, restore } = await listingWithEntries(names);
    const original = TextQuoteIndex.prototype.resolve;
    let probes = 0;
    TextQuoteIndex.prototype.resolve = function (this: TextQuoteIndex, ...args: Parameters<TextQuoteIndex['resolve']>) {
      probes++;
      return original.apply(this, args);
    };
    // One resolution pass, without the retry loop repeating it.
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 0;
    try {
      const quote = 'q'.repeat(4_000);
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote })).to.equal(false);
      // The quote is normalized once; an entry name that cannot contain it costs no anchor work.
      expect(probes).to.equal(0);
    } finally {
      TextQuoteIndex.prototype.resolve = original;
      restore();
    }
  });

  it('relabels mounted rows on a strings change after the virtual list has settled', async () => {
    const { el, list, restore } = await listingWithEntries(['folder/', 'sample.txt']);
    try {
      const kinds = (): string[] => Array.from(list.shadowRoot!.querySelectorAll('[part~="entry-kind"]'), node => node.textContent ?? '');
      await settleVirtualList();
      await settleVirtualList();
      await list.updateComplete;
      expect(kinds()).to.include('File');
      el.strings = { archiveViewerFile: 'Fichier', archiveViewerFolder: 'Dossier' };
      await el.updateComplete;
      await list.updateComplete;
      await settleVirtualList();
      expect(kinds()).to.include('Fichier');
      expect(kinds()).to.include('Dossier');
    } finally {
      restore();
    }
  });

  it('reaches a late entry with a long quote and skips entries that cannot hold it', async () => {
    const long = 'LÉ '.repeat(900).trim();
    const names = [...Array.from({ length: 1_400 }, (_, index) => `e${String(index).padStart(5, '0')}.txt`), `${long}.txt`];
    const { el, restore } = await listingWithEntries(names);
    const original = TextQuoteIndex.prototype.resolve;
    let probes = 0;
    TextQuoteIndex.prototype.resolve = function (this: TextQuoteIndex, ...args: Parameters<TextQuoteIndex['resolve']>) {
      probes++;
      return original.apply(this, args);
    };
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 0;
    try {
      // Another case and a decomposed accent still match, as they do in the rendered row.
      const quote = long.toLowerCase().normalize('NFD').slice(0, 3_000);
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote })).to.equal(true);
      expect(probes).to.be.below(10);
    } finally {
      TextQuoteIndex.prototype.resolve = original;
      restore();
    }
  });

  it('reads an accessor-backed quote once per pass, so its cost cannot change mid-scan', async () => {
    const names = Array.from({ length: 50 }, (_, index) => `e${index}.txt`);
    const { el, restore } = await listingWithEntries(names);
    try {
      let reads = 0;
      const anchor = { kind: 'text-quote' as const, get quote(): string { reads++; return reads === 1 ? '' : 'q'.repeat(4_000); } };
      expect(await (el as unknown as { applyAnchor(anchor: unknown): Promise<boolean> }).applyAnchor(anchor)).to.equal(false);
      expect(reads).to.equal(1);
      const throwing = { kind: 'text-quote' as const, get quote(): string { throw new Error('hostile'); } };
      expect(await (el as unknown as { applyAnchor(anchor: unknown): Promise<boolean> }).applyAnchor(throwing)).to.equal(false);
    } finally {
      restore();
    }
  });
});
