import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-docx-viewer.js';
import type { LyraDocxViewer } from '../../lr-docx-viewer.js';
import { clearDocxDepsCache } from './docx-loader.js';
import { MINIMAL_DOCX_BASE64 } from './fixtures/minimal-docx-fixture.js';

const bytes = Uint8Array.from(atob(MINIMAL_DOCX_BASE64), character => character.charCodeAt(0));
const word = (index: number): string => `word${String(index).padStart(3, '0')}`;

describe('lr-docx-viewer with more highlights than it paints', () => {
  const nativeFetch = window.fetch;
  afterEach(() => { window.fetch = nativeFetch; clearDocxDepsCache(); });

  async function open(count: number): Promise<LyraDocxViewer> {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    const value = Array.from({ length: count }, (_, index) => `<p>${word(index)}</p>`).join('');
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
      mammoth: { convertToHtml: () => Promise.resolve({ value, messages: [] }) },
      DOMPurify: { sanitize: (markup: string) => markup },
    });
    window.fetch = (() => Promise.resolve(new Response(bytes))) as typeof window.fetch;
    el.src = 'https://example.test/report.docx';
    await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]'), 'document shown');
    el.highlights = Array.from({ length: count }, (_, index) => ({ id: `h${index}`, anchor: { kind: 'text-quote' as const, quote: word(index) } }));
    await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]'), 'highlight actions shown');
    return el;
  }
  const painted = (el: LyraDocxViewer): string[] =>
    (el as unknown as { resolvedHighlightRanges: { range: Range }[] }).resolvedHighlightRanges.map(({ range }) => range.toString());

  it('paints a highlight past the limit once it becomes the active one, and keeps it when none is active', async () => {
    const el = await open(130);
    expect(painted(el).length).to.equal(100);
    expect(painted(el)).to.not.include(word(125));
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('Showing 100 of 130 highlights.');
    el.activeHighlightId = 'h125';
    await waitUntil(() => painted(el).includes(word(125)), 'active highlight painted');
    expect(painted(el).length).to.equal(100);
    el.activeHighlightId = 'h3';
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="highlight-action"][aria-current="true"]').length === 1);
    expect(painted(el)).to.include(word(3));
    el.activeHighlightId = null;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="highlight-action"][aria-current="true"]').length).to.equal(0);
    expect(painted(el).length).to.equal(100);
  });
});
