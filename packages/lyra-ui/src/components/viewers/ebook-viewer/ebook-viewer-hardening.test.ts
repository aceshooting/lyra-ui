import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-ebook-viewer.js';
import { __setEpubJsForTesting, type EpubBook } from './ebook-loader.js';
import type { LyraEbookViewer } from '../../lr-ebook-viewer.js';
import { MINIMAL_EPUB_BASE64 } from './fixtures/minimal-epub-fixture.js';

const originalFetch = window.fetch;
const bytes = Uint8Array.from(atob(MINIMAL_EPUB_BASE64), (character) => character.charCodeAt(0));

beforeEach(() => {
  window.fetch = (() => Promise.resolve(new Response(bytes))) as typeof fetch;
});

afterEach(() => {
  window.fetch = originalFetch;
  __setEpubJsForTesting(undefined);
});

type Hook = (value: unknown, section: { output: string }) => unknown;

interface FakeOptions {
  readonly ready?: Promise<void>;
  readonly spine?: Record<string, string>;
  readonly display?: (target?: string) => Promise<void>;
  readonly onFactory?: (hooks: { content: Hook[]; serialize: Hook[] }) => void;
}

function fakeBook(options: FakeOptions = {}) {
  const hooks = { content: [] as Hook[], serialize: [] as Hook[] };
  const listeners = new Map<string, (error: unknown) => void>();
  const displayed: Array<string | undefined> = [];
  const calls = { destroy: 0 };
  const spineItems = Object.entries(options.spine ?? {}).map(([href, text]) => ({
    href,
    load: () => Promise.resolve(),
    unload: () => {},
    find: (query: string) => text.includes(query) ? [{ cfi: `epubcfi(/6/2!/4/${href})`, excerpt: text }] : [],
  }));
  const rendition = {
    display: (target?: string) => {
      displayed.push(target);
      return options.display?.(target) ?? Promise.resolve();
    },
    prev: () => Promise.resolve(),
    next: () => Promise.resolve(),
    on: () => {},
    annotations: { highlight: () => {}, remove: () => {} },
  };
  const book = {
    ready: options.ready ?? Promise.resolve(),
    spine: {
      spineItems,
      hooks: {
        content: { register: (hook: Hook) => hooks.content.push(hook) },
        serialize: { register: (hook: Hook) => hooks.serialize.push(hook) },
      },
    },
    load: () => Promise.resolve(),
    renderTo: () => rendition,
    destroy: () => { calls.destroy++; },
    on: (type: string, listener: (error: unknown) => void) => { listeners.set(type, listener); },
    off: (type: string) => { listeners.delete(type); },
  };
  const factory = () => {
    options.onFactory?.(hooks);
    return book as unknown as EpubBook;
  };
  return { book, hooks, listeners, displayed, calls, factory };
}

/** Runs a chapter through the viewer's hooks the way epub.js renders a section: parse, content
 *  hooks on the document, serialize the root element, then serialize hooks that each receive the
 *  original serialization and may replace `section.output`. */
function renderSection(markup: string, hooks: { content: Hook[]; serialize: Hook[] }): string {
  const chapter = new DOMParser().parseFromString(markup, 'application/xhtml+xml');
  for (const hook of hooks.content) hook(chapter, {} as { output: string });
  const section = { output: new XMLSerializer().serializeToString(chapter.documentElement) };
  const original = section.output;
  for (const hook of hooks.serialize) hook(original, section);
  return section.output;
}

/** Writes a chapter the way the chapter frame parses it; reports beacons that got a response. */
async function requestedBeacons(markup: string, beacon: string): Promise<string[]> {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  document.body.append(frame);
  try {
    const chapterDocument = frame.contentDocument!;
    chapterDocument.open();
    chapterDocument.write(markup);
    chapterDocument.close();
    // wait-reason: real timers with a margin: give an unblocked request time to be recorded.
    await new Promise((resolve) => setTimeout(resolve, 500));
    return (frame.contentWindow!.performance.getEntriesByType('resource') as PerformanceResourceTiming[])
      .filter((entry) => entry.name.startsWith(beacon) && entry.responseStart > 0)
      .map((entry) => entry.name);
  } finally {
    frame.remove();
  }
}

describe('lr-ebook-viewer hardening', () => {
  it('re-asserts the chapter policy after resource substitution and ahead of decoy heads and foreign roots', async () => {
    const fake = fakeBook({
      // epub.js registers its archive-resource substitution while the book opens, before `ready`.
      onFactory: (hooks) => hooks.serialize.push((output, section) => {
        section.output = String(output)
          .replaceAll('Content-Security-Policy', 'blob:null/1')
          .replaceAll('default-src', 'blob:null/2');
      }),
    });
    __setEpubJsForTesting(fake.factory);
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'book ready');
    expect(fake.hooks.serialize.length).to.equal(2);
    const beacon = `${location.origin}/__ebook-hardening-beacon-${Date.now()}`;
    const chapters = [
      `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>T</title></head><body><img src="${beacon}-a.png" alt=""/></body></html>`,
      `<html xmlns="http://www.w3.org/1999/xhtml"><body><img src="${beacon}-b.png" alt=""/></body><head/></html>`,
      `<html xmlns="http://www.w3.org/1999/xhtml"><body><svg xmlns="http://www.w3.org/2000/svg"><head/></svg><img src="${beacon}-c.png" alt=""/></body></html>`,
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><image xlink:href="${beacon}-d.png" width="10" height="10"/></svg>`,
      `<x:html xmlns:x="http://www.w3.org/1999/xhtml"><x:body><x:img src="${beacon}-e.png" alt=""/></x:body></x:html>`,
    ];
    for (const chapter of chapters) {
      expect(await requestedBeacons(renderSection(chapter, fake.hooks), beacon)).to.deep.equal([]);
    }
  });

  it('fails the load when epub.js reports openFailed instead of settling ready', async () => {
    const fake = fakeBook({ ready: new Promise<void>(() => {}) });
    __setEpubJsForTesting(fake.factory);
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/broken.epub"></lr-ebook-viewer>`);
    await waitUntil(() => fake.listeners.has('openFailed'), 'openFailed observed');
    const failed = oneEvent(el, 'lr-render-error');
    fake.listeners.get('openFailed')!(new Error('Missing container'));
    await failed;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-busy')).to.equal('false');
    expect(fake.calls.destroy).to.equal(1);
    expect(fake.listeners.has('openFailed')).to.equal(false);
  });

  it('cancels a pending anchor retry when the source is replaced or cleared', async () => {
    const first = fakeBook({ spine: { 'a.xhtml': 'nothing here' } });
    const second = fakeBook({ spine: { 'b.xhtml': 'the needle is here' } });
    const books = [first, second];
    __setEpubJsForTesting(() => books.shift()!.factory());
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/a.epub"></lr-ebook-viewer>`);
    await waitUntil(() => first.displayed.length === 1, 'first book displayed');
    const results: boolean[] = [];
    el.addEventListener('lr-anchor-result', (event) => results.push((event as CustomEvent<{ found: boolean }>).detail.found));
    const pending = el.scrollToAnchor({ kind: 'text-quote', quote: 'needle' });
    el.src = 'https://example.test/b.epub';
    await waitUntil(() => second.displayed.length === 1, 'second book displayed');
    expect(await pending).to.equal(false);
    expect(second.displayed).to.deep.equal([undefined]);
    expect(results).to.deep.equal([]);

    const stale = el.scrollToAnchor({ kind: 'text-quote', quote: 'absent' });
    el.src = '';
    expect(await stale).to.equal(false);
    expect(results).to.deep.equal([]);
  });

  it('does not navigate the outgoing book for an anchor applied after a same-task source swap', async () => {
    const first = fakeBook({ spine: { 'a.xhtml': 'needle' } });
    const second = fakeBook();
    const books = [first, second];
    __setEpubJsForTesting(() => books.shift()!.factory());
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/a.epub"></lr-ebook-viewer>`);
    await waitUntil(() => first.displayed.length === 1, 'first book displayed');
    el.src = 'https://example.test/b.epub';
    const apply = (el as unknown as { applyAnchor(anchor: unknown): Promise<boolean> }).applyAnchor.bind(el);
    expect(await apply({ kind: 'cfi', cfi: 'epubcfi(/6/2!/4)' })).to.equal(false);
    expect(await apply({ kind: 'text-quote', quote: 'needle' })).to.equal(false);
    expect(first.displayed).to.deep.equal([undefined]);
  });

  it('displays a location assigned while the first display is still in flight', async () => {
    let finish!: () => void;
    const fake = fakeBook({ display: (target) => target === undefined ? new Promise<void>((resolve) => { finish = resolve; }) : Promise.resolve() });
    __setEpubJsForTesting(fake.factory);
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/a.epub"></lr-ebook-viewer>`);
    await waitUntil(() => fake.displayed.length === 1, 'first display started');
    el.location = 'epubcfi(/6/4!/4/2)';
    await el.updateComplete;
    finish();
    await waitUntil(() => fake.displayed.length === 2, 'late location displayed');
    expect(fake.displayed).to.deep.equal([undefined, 'epubcfi(/6/4!/4/2)']);
  });
});
