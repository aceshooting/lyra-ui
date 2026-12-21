import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { LyraResourceLimitError, LyraUserFacingError } from '../../../internal/resource-loader.js';
import '../../lr-archive-viewer.js';
import type { LyraArchiveViewer } from '../../lr-archive-viewer.js';
import { assembleZip, zipEntry } from './fixtures/zip-builder.js';
import { buildZip, stubFetch } from '../../../../test/archive-viewer-fixtures.js';
import { ignoreResizeObserverLoopErrors } from '../../../../test/resize-observer-noise.js';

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
ignoreResizeObserverLoopErrors('mounts the archive listing in a virtual list');


expectLocaleFallback('ar-EG', ['archiveViewerFile', 'documentPreviewEmpty', 'documentPreviewTypeDocument', 'loadingDocument']);

describe('lr-archive-viewer', () => {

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
  });});
