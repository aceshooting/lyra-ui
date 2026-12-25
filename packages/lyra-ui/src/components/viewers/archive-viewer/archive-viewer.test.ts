import { twoFrames } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { LYRA_DEFAULT_STRINGS } from '../../../internal/localization.js';
import '../../lr-archive-viewer.js';
import type { LyraArchiveViewer } from '../../lr-archive-viewer.js';
import { viewerHostRole } from '../viewer-semantic-owner.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { TextQuoteIndex } from '../../../internal/text-quote-index.js';
import type { TextQuoteScope } from '../../../internal/text-quote.js';
import { highlightSheetCount, deferred, buildZip, stubFetch, listingWithEntries, settleVirtualList } from '../../../../test/archive-viewer-fixtures.js';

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
  it('renders the empty archive message', async () => { const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`); const restore = stubFetch(await buildZip({})); try { el.src = 'https://example.test/empty.zip'; await waitUntil(() => el.shadowRoot!.querySelector('.empty-note')?.textContent === 'This archive is empty.'); } finally { restore(); } });
  it('applies localized empty strings and is accessible', async () => { const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer .strings=${{ documentPreviewEmpty: 'Aucun {type} à afficher.' }}></lr-archive-viewer>`); expect(el.shadowRoot!.querySelector('.empty-note')!.textContent).to.equal('Aucun document à afficher.'); await expect(el).to.be.accessible(); });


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
  });});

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

  it('enforces a configurable max-bytes ceiling clamped within the shared resource budget', async () => {
    const bytes = await buildZip({ 'notes.txt': 'hello world' });
    const original = window.fetch;
    window.fetch = async () => new Response(bytes);
    try {
      const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer max-bytes="16"></lr-archive-viewer>`);
      const failed = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/too-big.zip';
      await failed;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('This document is too large to preview.');

      el.maxBytes = 100_000;
      const loaded = oneEvent(el, 'lr-load');
      await loaded;
      expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);

      // Lowering maxBytes below the archive size reloads and fails with the size-limit error without changing src.
      const shrunkFail = oneEvent(el, 'lr-render-error');
      el.maxBytes = 16;
      await shrunkFail;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('This document is too large to preview.');
    } finally {
      window.fetch = original;
    }
  });
});
