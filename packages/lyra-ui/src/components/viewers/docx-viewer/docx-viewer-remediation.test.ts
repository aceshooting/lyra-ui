import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-docx-viewer.js';
import type { LyraDocxViewer } from '../../lr-docx-viewer.js';
import { DOCX_ZIP_LIMITS } from '../../../internal/docx-zip-admission.js';
import { clearDocxDepsCache, getDocxDepsIfLoaded, loadDocxDeps } from './docx-loader.js';
import { MINIMAL_DOCX_BASE64 } from './fixtures/minimal-docx-fixture.js';

const DOCX_BYTES = Uint8Array.from(atob(MINIMAL_DOCX_BASE64), (character) => character.charCodeAt(0));

const originalFetch = window.fetch;
afterEach(() => {
  window.fetch = originalFetch;
  clearDocxDepsCache();
});

function useLibrary(el: LyraDocxViewer, markup: string, messages: unknown[] = []): void {
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
    mammoth: { convertToHtml: () => Promise.resolve({ value: markup, messages }) },
    DOMPurify: { sanitize: (value: string) => value },
  });
}

async function loaded(markup: string, messages: unknown[] = []): Promise<LyraDocxViewer> {
  const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
  useLibrary(el, markup, messages);
  window.fetch = (() => Promise.resolve(new Response(DOCX_BYTES))) as typeof fetch;
  el.src = 'https://example.test/report.docx';
  await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
  return el;
}

function highlightTexts(el: LyraDocxViewer): string[] {
  return (el as unknown as { resolvedHighlightRanges: { range: Range }[] }).resolvedHighlightRanges
    .map(({ range }) => range.toString());
}

it('keeps resolved highlight ranges intact across search painting and clearing', async () => {
  const el = await loaded('<p>hello world again</p>');
  el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
  await el.updateComplete;
  expect(highlightTexts(el)).to.deep.equal(['world']);
  expect(await el.search('world')).to.equal(1);
  expect(highlightTexts(el)).to.deep.equal(['world']);
  el.clearSearch();
  expect(highlightTexts(el)).to.deep.equal(['world']);
});

it('stops emitting conversion diagnostics once a listener replaces the source', async () => {
  const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
  useLibrary(el, '<p>Body</p>', [{ type: 'warning', message: 'one' }, { type: 'warning', message: 'two' }]);
  window.fetch = (() => Promise.resolve(new Response(DOCX_BYTES))) as typeof fetch;
  let diagnostics = 0;
  el.addEventListener('lr-viewer-diagnostic', () => {
    diagnostics++;
    el.src = '';
  });
  el.src = 'https://example.test/report.docx';
  await waitUntil(() => diagnostics > 0);
  await el.updateComplete;
  expect(diagnostics).to.equal(1);
});

it('marks the active highlight action as current and paints it distinctly', async () => {
  const el = await loaded('<p>hello world again</p>');
  el.highlights = [
    { id: 'h1', anchor: { kind: 'text-quote', quote: 'hello' } },
    { id: 'h2', anchor: { kind: 'text-quote', quote: 'again' } },
  ];
  el.activeHighlightId = 'h2';
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length === 2);
  const actions = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="highlight-action"]')];
  expect(actions.map((action) => action.getAttribute('aria-current'))).to.deep.equal(['false', 'true']);
  expect(actions.map((action) => getComputedStyle(action).outlineStyle)).to.deep.equal(['none', 'solid']);
});

it('re-measures the capped body when highlight actions mount beside the content', async () => {
  const el = await loaded('<p>hello world again</p>');
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  el.maxHeight = `${Math.ceil(body.scrollHeight) + 1}px`;
  await el.updateComplete;
  await waitUntil(() => !body.hasAttribute('tabindex'), 'the short body kept a tab stop');
  el.highlights = ['hello', 'world', 'again'].map((quote) => ({ id: quote, anchor: { kind: 'text-quote' as const, quote } }));
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length === 3);
  await waitUntil(() => body.getAttribute('tabindex') === '0', 'the newly overflowing body never became focusable');
});

it('stops reading a remote body once it exceeds the strict DOCX input ceiling', async () => {
  const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
  useLibrary(el, '<p>never</p>');
  const chunk = 1024 * 1024;
  let pulled = 0;
  window.fetch = (() => Promise.resolve(new Response(new ReadableStream<Uint8Array>({
    pull(controller) {
      pulled += chunk;
      controller.enqueue(new Uint8Array(chunk));
      if (pulled >= 24 * chunk) controller.close();
    },
  }, { highWaterMark: 0 })))) as typeof fetch;
  el.src = 'https://example.test/large.docx';
  await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
  expect(pulled).to.be.at.most(DOCX_ZIP_LIMITS.input + chunk);
});

it('does not cache peers from a load that started before the cache was cleared', async () => {
  const pending = loadDocxDeps();
  clearDocxDepsCache();
  await pending;
  expect(getDocxDepsIfLoaded()).to.equal(undefined);
});

it('clears painted search marks when a detached viewer releases its document state', async () => {
  const el = await loaded('<p>alpha beta alpha</p>');
  expect(await el.search('alpha')).to.equal(2);
  const internals = el as unknown as { paintedSearchMarks: HTMLElement[] };
  expect(internals.paintedSearchMarks.length).to.equal(2);
  el.remove();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(internals.paintedSearchMarks.length).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('mark[part~="search-match"]').length).to.equal(0);
});
