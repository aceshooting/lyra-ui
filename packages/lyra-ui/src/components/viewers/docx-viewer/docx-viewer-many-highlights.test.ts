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

  async function open(count: number, extra = ''): Promise<LyraDocxViewer> {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    const value = Array.from({ length: count }, (_, index) => `<p>${word(index)}</p>`).join('') + extra;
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

  it('counts only matching quotes, including matches beyond the last action', async () => {
    const el = await open(101);
    const matches = el.highlights;
    const miss = { id: 'miss', anchor: { kind: 'text-quote' as const, quote: 'absent' } };
    const actions = () => el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length;
    const notice = () => el.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim();
    el.highlights = [...matches.slice(0, 100), miss];
    await el.updateComplete;
    await el.updateComplete;
    const exact = [actions(), notice()];
    el.highlights = [...matches.slice(0, 100), miss, matches[100]!];
    await el.updateComplete;
    await el.updateComplete;
    expect([exact, [actions(), notice()]]).to.deep.equal([
      [100, undefined], [100, 'Showing 100 of 101 highlights.'],
    ]);
  });

  for (const limit of ['candidate', 'scan']) {
    it(`reports a quote left out by the ${limit} limit below the paint ceiling`, async () => {
      const el = await open(2, `<p>${'x'.repeat(5_100)} final</p>`);
      const matches = el.highlights;
      const last = { id: 'last', anchor: { kind: 'text-quote' as const, quote: 'final' } };
      // Each distinct miss scans the 5,100-character paragraph both exactly and case-insensitively.
      const other = limit === 'candidate'
        ? Array.from({ length: 998 }, (_, index) => ({ id: `page-${index}`, anchor: { kind: 'page' as const, page: 1 } }))
        : Array.from({ length: 400 }, (_, index) => ({ id: `miss-${index}`, anchor: { kind: 'text-quote' as const, quote: `miss${index}` } }));
      el.highlights = [...matches, ...other, last];
      await el.updateComplete;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length).to.equal(2);
      expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('Only the first 2 items are shown.');
      el.highlights = [...matches, last];
      await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length === 3);
      expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(0);
    });
  }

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
