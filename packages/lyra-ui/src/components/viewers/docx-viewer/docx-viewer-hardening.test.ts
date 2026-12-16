import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-docx-viewer.js';
import type { LyraDocxViewer } from '../../lr-docx-viewer.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { MINIMAL_DOCX_BASE64 } from './fixtures/minimal-docx-fixture.js';

const DOCX_BYTES = Uint8Array.from(atob(MINIMAL_DOCX_BASE64), (character) => character.charCodeAt(0));

const originalFetch = window.fetch;
afterEach(() => {
  window.fetch = originalFetch;
});

function useConversion(el: LyraDocxViewer, convert: () => Promise<{ value: string; messages: unknown[] }>): void {
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
    mammoth: { convertToHtml: convert },
    DOMPurify: { sanitize: (value: string) => value },
  });
}

async function loaded(markup: string): Promise<LyraDocxViewer> {
  const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
  useConversion(el, () => Promise.resolve({ value: markup, messages: [] }));
  window.fetch = (() => Promise.resolve(new Response(DOCX_BYTES))) as typeof fetch;
  el.src = 'https://example.test/report.docx';
  await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
  return el;
}

function highlightHandle(el: LyraDocxViewer): unknown {
  return (el as unknown as { highlightHandle?: unknown }).highlightHandle;
}

describe('lr-docx-viewer lifecycle and search hardening', () => {
  it('acquires no highlight paint handle without highlights or while detached', async () => {
    const el = await loaded('<p>Hello world</p>');
    const parent = el.parentElement!;
    expect(highlightHandle(el) === undefined).to.equal(true);
    el.remove();
    await aTimeout(0);
    el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
    await el.updateComplete;
    expect(highlightHandle(el) === undefined).to.equal(true);
    parent.append(el);
    await waitUntil(() => highlightHandle(el) !== undefined, 'the highlight was not painted after reconnecting');
  });

  it('clears the heading outline while a replacement loads and after a failure', async () => {
    const el = await loaded('<h1>Old heading</h1>');
    expect(el.getHeadingTree().map(({ label }) => label)).to.deep.equal(['Old heading']);
    let finish!: (value: { value: string; messages: unknown[] }) => void;
    useConversion(el, () => new Promise((resolve) => { finish = resolve; }));
    el.src = 'https://example.test/next.docx';
    await waitUntil(() => finish !== undefined, 'the replacement conversion never started');
    expect(el.getHeadingTree()).to.deep.equal([]);
    finish({ value: '<h1>New heading</h1>', messages: [] });
    await waitUntil(() => el.getHeadingTree().length === 1);
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({ mammoth: undefined, DOMPurify: { sanitize: (value: string) => value } });
    el.src = 'https://example.test/broken.docx';
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'the failure did not render');
    expect(el.getHeadingTree()).to.deep.equal([]);
  });

  it('retires a pending anchor when the document source is replaced', async () => {
    const el = await loaded('<p>No headings here</p>');
    const pending = el.scrollToAnchor({ kind: 'fragment', id: 'target' });
    await aTimeout(20);
    useConversion(el, () => Promise.resolve({ value: '<h2>Target</h2>', messages: [] }));
    el.src = 'https://example.test/other.docx';
    expect(await pending).to.equal(false);
  });

  it('treats a non-string search query as empty instead of throwing', async () => {
    const el = await loaded('<p>The cat sat.</p>');
    const queries: unknown[] = [];
    el.addEventListener('lr-search-change', (event) => { queries.push((event as CustomEvent<{ query: unknown }>).detail.query); });
    expect(await el.search(42 as unknown as string)).to.equal(0);
    expect(queries.at(-1)).to.equal('');
    expect(await el.search('cat')).to.equal(1);
  });

  it('keeps search matches visible in forced-colors mode', async () => {
    await setForcedColors('active');
    try {
      const el = await loaded('<p>The cat sat on the mat with the cat.</p>');
      expect(await el.search('cat')).to.equal(2);
      const marks = [...el.shadowRoot!.querySelectorAll<HTMLElement>('mark[part~="search-match"]')];
      expect(marks.length).to.equal(2);
      for (const mark of marks) {
        const style = getComputedStyle(mark);
        expect(style.outlineStyle).to.equal('solid');
        expect(parseFloat(style.outlineWidth)).to.be.greaterThan(0);
      }
    } finally {
      await setForcedColors('none');
    }
  });

  it('empties the heading outline at once for a source swap and inside a failure listener', async () => {
    const el = await loaded('<h1>Old heading</h1>');
    expect(el.getHeadingTree().length).to.equal(1);
    useConversion(el, () => Promise.reject(new Error('conversion failed')));
    let duringFailure: number | undefined;
    el.addEventListener('lr-render-error', () => { duringFailure = el.getHeadingTree().length; }, { once: true });
    el.src = 'https://example.test/next.docx';
    expect(el.getHeadingTree()).to.deep.equal([]);
    await waitUntil(() => duringFailure !== undefined, 'the failure was never reported');
    expect(duringFailure).to.equal(0);
  });

  it('publishes no outline from removal until the document loads again', async () => {
    const el = await loaded('<h1>Only heading</h1>');
    const parent = el.parentElement!;
    parent.append(el); // a same-task move keeps the outline
    expect(el.getHeadingTree().length).to.equal(1);
    el.remove();
    expect(el.getHeadingTree()).to.deep.equal([]);
    await Promise.resolve();
    expect(el.getHeadingTree()).to.deep.equal([]);
    parent.append(el);
    await waitUntil(() => el.getHeadingTree().length === 1, 'the outline never came back');
  });
});
