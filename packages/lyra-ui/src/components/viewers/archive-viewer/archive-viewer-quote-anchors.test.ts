import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import JSZip from 'jszip';
import '../../lr-archive-viewer.js';
import type { LyraArchiveViewer } from '../../lr-archive-viewer.js';

async function listing(names: readonly string[]): Promise<LyraArchiveViewer> {
  const zip = new JSZip();
  for (const name of names) zip.file(name, 'x', { createFolders: false });
  const bytes = await zip.generateAsync({ type: 'arraybuffer' });
  const original = window.fetch;
  window.fetch = async () => new Response(bytes.slice(0));
  try {
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer></lr-archive-viewer>`);
    const loaded = oneEvent(el, 'lr-load');
    el.src = '/listing.zip';
    await loaded;
    await el.updateComplete;
    // An unmatched quote retries until this deadline.
    Object.assign(el, { anchorTimeoutMs: 30, anchorRetryIntervalMs: 5 });
    return el;
  } finally { window.fetch = original; }
}

describe('archive viewer quote anchors', () => {
  it('matches a quote with its context, and refuses oversized, unreadable or absent ones', async () => {
    const el = await listing(['docs/a.txt', 'docs/b.txt', 'src/b.txt']);
    const quote = (anchor: object): Promise<boolean> => el.scrollToAnchor({ kind: 'text-quote', ...anchor } as never);
    expect(await quote({ quote: 'b.txt', prefix: 'src/', suffix: '' })).to.equal(true);
    expect(await quote({ quote: 'docs', prefix: null, suffix: '/a.txt' })).to.equal(true);
    expect(await quote({ quote: 'missing.txt' })).to.equal(false);
    const long = 'x'.repeat(2_000_000);
    expect(await quote({ quote: long })).to.equal(false);
    expect(await quote({ quote: 'b.txt', prefix: long })).to.equal(false);
    expect(await quote({ quote: 'b.txt', suffix: long })).to.equal(false);
    expect(await quote({ quote: '   ' })).to.equal(false);
  });
});
