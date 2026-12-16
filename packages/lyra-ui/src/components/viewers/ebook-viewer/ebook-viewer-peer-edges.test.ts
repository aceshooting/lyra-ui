import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-ebook-viewer.js';
import type { LyraEbookViewer } from '../../lr-ebook-viewer.js';
import { __setEpubJsForTesting, type EpubBook } from './ebook-loader.js';
import { VIEWER_SEARCH_WORK_LIMIT } from '../viewer-search-limits.js';
import { MINIMAL_EPUB_BASE64 } from './fixtures/minimal-epub-fixture.js';

type Listener = (...values: unknown[]) => void;
type SerializeHook = (output: unknown, section: unknown) => void;

interface BookOptions {
  readonly ready?: Promise<void>;
  readonly on?: (type: string, listener: Listener) => void;
  readonly off?: (type: string) => void;
  readonly spine?: ReadonlyArray<{ readonly text: string; readonly unload?: () => void; readonly results?: readonly object[] }>;
}

const bytes = Uint8Array.from(atob(MINIMAL_EPUB_BASE64), character => character.charCodeAt(0));
const cfi = (index: number): string => `epubcfi(/6/2!/4/${index})`;

function fakeBook({ ready = Promise.resolve(), on, off, spine = [] }: BookOptions = {}) {
  const serialize: SerializeHook[] = [];
  const rendered = new Map<string, Listener>();
  const painted: string[] = [];
  let finds = 0;
  const book = {
    ready,
    spine: {
      spineItems: spine.map(({ text, unload = () => {}, results }, index) => ({
        href: `${index}.xhtml`, load: () => Promise.resolve(), unload,
        find: (query: string) => { finds++; return results ?? (text.includes(query) ? [{ cfi: cfi(index), excerpt: text }] : []); },
      })),
      hooks: { content: { register() {} }, serialize: { register: (hook: SerializeHook) => serialize.push(hook) } },
    },
    load: () => Promise.resolve(),
    renderTo: () => ({
      display: () => Promise.resolve(), prev: () => Promise.resolve(), next: () => Promise.resolve(),
      on: (type: string, listener: Listener) => { rendered.set(type, listener); },
      annotations: {
        highlight: (target: string) => { painted.push(target); },
        remove: (target: string) => { painted.splice(0, painted.length, ...painted.filter(entry => entry !== target)); },
      },
    }),
    destroy() {},
    ...(on ? { on } : {}),
    ...(off ? { off } : {}),
  };
  __setEpubJsForTesting(() => book as unknown as EpubBook);
  return { serialize, rendered, painted, finds: () => finds };
}

const idle = (el: LyraEbookViewer): boolean => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false';
const mount = (): Promise<LyraEbookViewer> => fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
async function opened(): Promise<LyraEbookViewer> {
  const el = await mount();
  await waitUntil(() => idle(el), 'book ready');
  return el;
}

describe('lr-ebook-viewer peer edges', () => {
  const originalFetch = window.fetch;
  beforeEach(() => { window.fetch = () => Promise.resolve(new Response(bytes)); });
  afterEach(() => { window.fetch = originalFetch; __setEpubJsForTesting(undefined); });

  it('puts the chapter policy first in serialized chapters and leaves unusable sections alone', async () => {
    const fake = fakeBook();
    await opened();
    const hook = fake.serialize.at(-1)!;
    const chapter = { output: '<html></html>' };
    hook('', chapter);
    expect(chapter.output).to.match(/^<meta http-equiv="Content-Security-Policy"[^>]*\/><html><\/html>$/u);
    const unserialized = { output: 5 };
    hook('', unserialized);
    expect(unserialized.output).to.equal(5);
    for (const section of [null, undefined, 'section']) expect(() => hook('', section)).to.not.throw();
  });

  it('opens a book whose event registration throws', async () => {
    fakeBook({ on: () => { throw new Error('no events'); } });
    const el = await opened();
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  });

  for (const [name, off] of [['cannot be detached', undefined], ['throws when detached', () => { throw new Error('no events'); }]] as const) {
    it(`reports a failed open without an error value when its listener ${name}`, async () => {
      let failed: Listener | undefined;
      fakeBook({ ready: new Promise<void>(() => {}), on: (_type, listener) => { failed = listener; }, ...(off ? { off } : {}) });
      const el = await mount();
      await waitUntil(() => failed !== undefined);
      const reported = oneEvent(el, 'lr-render-error');
      failed!('missing container');
      expect(((await reported) as CustomEvent<{ error: unknown }>).detail.error).to.be.instanceOf(Error);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.not.contain('missing container');
    });
  }

  it('reports only relocations that name a position', async () => {
    const fake = fakeBook();
    const el = await opened();
    const reported: string[] = [];
    el.addEventListener('lr-location-change', event => reported.push(event.detail.cfi));
    for (const start of [undefined, {}, { cfi: 5 }, { cfi: ' ' }, { cfi: cfi(3) }, { cfi: cfi(3) }]) fake.rendered.get('relocated')!({ start });
    expect(reported).to.deep.equal([cfi(3)]);
    expect(el.location).to.equal(cfi(3));
  });

  it('reports no selected text for a collapsed-away native selection', async () => {
    const fake = fakeBook();
    const el = await opened();
    let selections = 0;
    el.addEventListener('lr-text-select', () => { selections++; });
    window.getSelection()!.removeAllRanges();
    fake.rendered.get('selected')!(cfi(1), { window });
    expect(selections).to.equal(0);
  });

  it('restores a host highlight after a search match on the same passage is cleared', async () => {
    const fake = fakeBook({ spine: [{ text: 'a needle' }] });
    const el = await opened();
    el.highlights = [
      { id: 'host', anchor: { kind: 'cfi', cfi: cfi(0) } },
      { id: 'blank', anchor: { kind: 'cfi', cfi: '  ' } },
    ];
    await el.updateComplete;
    expect(fake.painted).to.deep.equal([cfi(0)]);
    expect(await el.search('needle')).to.equal(1);
    el.clearSearch();
    await el.updateComplete;
    expect(fake.painted).to.deep.equal([cfi(0)]);
  });

  it('stops scanning chapters when a chapter cleanup cancels the search or the quote', async () => {
    let onUnload = (): void => {};
    const fake = fakeBook({ spine: [{ text: 'nothing', unload: () => onUnload() }, { text: 'needle' }] });
    const el = await opened();
    onUnload = () => el.clearSearch();
    expect(await el.search('needle')).to.equal(0);
    expect(fake.finds()).to.equal(1);
    onUnload = () => { el.src = ''; };
    expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'needle' })).to.equal(false);
    expect(fake.finds()).to.equal(2);
  });

  it('stops a quote scan whose results use up the shared text budget', async () => {
    const budget = VIEWER_SEARCH_WORK_LIMIT;
    for (const results of [
      [{ cfi: ' '.repeat(budget - 1), excerpt: '' }],
      [{ cfi: cfi(0), excerpt: 'needle'.padEnd(budget - 1 - cfi(0).length, '.') }],
    ]) {
      const fake = fakeBook({ spine: [{ text: '', results }, { text: 'needle' }] });
      const el = await opened();
      const displayed: boolean[] = [];
      el.addEventListener('lr-anchor-result', event => displayed.push(event.detail.found));
      const pending = el.scrollToAnchor({ kind: 'text-quote', quote: 'needle' });
      await waitUntil(() => fake.finds() > 0);
      await nextFrame();
      el.src = '';
      expect(await pending).to.equal(false);
      expect(displayed).to.deep.equal([]);
      el.remove();
    }
  });

  it('does not search the book for a blank quote', async () => {
    const fake = fakeBook({ spine: [{ text: 'needle' }] });
    const el = await opened();
    const pending = el.scrollToAnchor({ kind: 'text-quote', quote: '   ' });
    await nextFrame();
    el.src = '';
    expect(await pending).to.equal(false);
    expect(fake.finds()).to.equal(0);
  });
});
