import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type JSZipType from 'jszip';
import type { LyraAnchor } from '../../../internal/document-anchors.js';
import { LYRA_DEFAULT_STRINGS } from '../../../internal/localization.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import '../../lr-archive-viewer.js';
import type { LyraArchiveViewer } from '../../lr-archive-viewer.js';

async function zip(names: readonly string[]): Promise<ArrayBuffer> {
  const module = (await import('jszip')) as unknown as { default: new () => JSZipType };
  const archive = new module.default();
  for (const name of names) archive.file(name, 'x');
  const bytes = await archive.generateAsync({ type: 'uint8array' });
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
const listRoot = (el: LyraArchiveViewer) => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot;
const names = (el: LyraArchiveViewer): HTMLElement[] => [...listRoot(el)?.querySelectorAll<HTMLElement>('[part~="entry-name"]') ?? []];

describe('lr-archive-viewer entry names', () => {
  const nativeFetch = window.fetch;
  afterEach(() => { window.fetch = nativeFetch; });

  async function open(entries: readonly string[]): Promise<LyraArchiveViewer> {
    const buffer = await zip(entries);
    window.fetch = (() => Promise.resolve(new Response(buffer.slice(0)))) as typeof window.fetch;
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer src="https://example.test/a.zip"></lr-archive-viewer>`);
    await waitUntil(() => names(el).length === entries.length, 'entries shown', { timeout: 5000 });
    return el;
  }

  it('anchors a selection inside one entry name, and none across two names', async () => {
    const el = await open(['alpha.txt', 'beta.txt']);
    const read = (range: Range): LyraAnchor | null =>
      (el as unknown as { computeSelectionAnchor(range: Range): LyraAnchor | null }).computeSelectionAnchor(range);
    const [first, second] = names(el);
    const range = document.createRange();
    range.selectNodeContents(first!);
    expect((read(range) as { quote?: string } | null)?.quote).to.include('alpha');
    range.setEnd(second!, second!.childNodes.length);
    expect(read(range)).to.equal(null);
    range.selectNodeContents(el);
    expect(read(range)).to.equal(null);
  });

  it('finds an entry by a quote in another letter case, also in a language with its own case rules', async () => {
    const el = await open(['notes.txt', 'ÉTÉ.txt', 'Report.PDF']);
    expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'report.pdf' })).to.equal(true);
    expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'été' })).to.equal(true);
    expectLocaleFallback('tr', Object.keys(LYRA_DEFAULT_STRINGS));
    el.setAttribute('lang', 'tr');
    await el.updateComplete;
    expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'NOTES' })).to.equal(true);
    expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'absent' })).to.equal(false);
  });

  it('reports a fragment jump to an entry only when that entry exists', async () => {
    const el = await open(['alpha.txt', 'beta.txt']);
    expect(await el.scrollToAnchor({ kind: 'fragment', id: 'beta.txt' })).to.equal(true);
    expect(await el.scrollToAnchor({ kind: 'fragment', id: 'gamma.txt' })).to.equal(false);
  });

  it('shows a jumped-to row in a hidden page, where animation frames do not run', async () => {
    const entries = Array.from({ length: 300 }, (_, index) => `file-${index}.txt`);
    const buffer = await zip(entries);
    window.fetch = (() => Promise.resolve(new Response(buffer.slice(0)))) as typeof window.fetch;
    const el = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer style="--lr-archive-viewer-max-height: 200px"
      src="https://example.test/a.zip"></lr-archive-viewer>`);
    await waitUntil(() => names(el).length > 0, 'entries shown', { timeout: 5000 });
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    try {
      expect(await el.scrollToAnchor({ kind: 'fragment', id: 'file-290.txt' })).to.equal(true);
    } finally { Reflect.deleteProperty(document, 'hidden'); }
    expect(names(el).some(name => name.textContent === 'file-290.txt')).to.equal(true);
  });
});
