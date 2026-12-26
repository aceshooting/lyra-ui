import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-ebook-viewer.js';
import { __setEpubJsForTesting, type EpubBook } from './ebook-loader.js';
import type { LyraEbookViewer } from '../../lr-ebook-viewer.js';
import type { TextSelectDetail } from '../../../internal/document-anchors.js';
import { TEXT_QUOTE_LIMITS, TEXT_SELECTION_RECT_LIMIT } from '../../../internal/text-selection.js';
import { MINIMAL_EPUB_BASE64 } from './fixtures/minimal-epub-fixture.js';

const originalFetch = window.fetch;
afterEach(() => {
  window.fetch = originalFetch;
  __setEpubJsForTesting(undefined);
});

async function mountedBook() {
  const selected: Array<(cfi: string, contents: unknown) => void> = [];
  const chapters: HTMLIFrameElement[] = [];
  const rendition = {
    display: () => Promise.resolve(), prev: () => Promise.resolve(), next: () => Promise.resolve(),
    annotations: { highlight: () => {}, remove: () => {} },
    on(type: string, callback: (...args: never[]) => void) {
      if (type === 'selected') selected.push(callback as (cfi: string, contents: unknown) => void);
    },
  };
  const book: EpubBook = {
    ready: Promise.resolve(), load: () => Promise.resolve(), destroy: () => {},
    renderTo(mount) {
      const frame = mount.ownerDocument.createElement('iframe');
      frame.style.cssText = 'inline-size:300px;block-size:100px;border:0';
      mount.append(frame);
      frame.contentDocument!.body.textContent = 'Native chapter selection';
      chapters.push(frame);
      return rendition;
    },
  };
  __setEpubJsForTesting(() => book);
  const bytes = Uint8Array.from(atob(MINIMAL_EPUB_BASE64), (character) => character.charCodeAt(0));
  window.fetch = (() => Promise.resolve(new Response(bytes))) as typeof fetch;
  const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/native.epub"></lr-ebook-viewer>`);
  await waitUntil(() => selected.length === 1 && chapters.length === 1);
  const frame = chapters[0]!;
  const view = frame.contentWindow!;
  const document = frame.contentDocument!;
  const selection = view.getSelection()!;
  const range = document.createRange();
  range.selectNodeContents(document.body);
  selection.removeAllRanges();
  selection.addRange(range);
  expect(selection.rangeCount).to.equal(1);
  return { el, frame, view, document, selection, range, selected, chapters };
}

it('emits bounded text, CFI and translated rectangles from a genuine chapter iframe Selection', async () => {
  const { el, view, frame, selection, selected } = await mountedBook();
  const events: TextSelectDetail[] = [];
  el.addEventListener('lr-text-select', (event) => events.push(event.detail));
  const cfi = 'epubcfi(/6/2!/4/2:0,/4/2:24)';
  expect(selection.toString()).to.equal('Native chapter selection');
  selected[0]!(cfi, { window: view });
  expect(events.length).to.equal(1);
  expect(events[0]!.text).to.equal('Native chapter selection');
  expect(events[0]!.anchor).to.deep.equal({ kind: 'cfi', cfi });
  expect(events[0]!.rects.length).to.be.greaterThan(0);
  expect(events[0]!.rects.every((rect) => Number.isFinite(rect.x) && Number.isFinite(rect.y) && rect.width > 0)).to.equal(true);
  expect(events[0]!.rects[0]!.x).to.be.at.least(frame.getBoundingClientRect().left);
  selection.collapseToStart();
  selected[0]!(cfi, { window: view });
  expect(events.length).to.equal(1);
});

it('bounds a genuine native selection without reading shadowing peer accessors', async () => {
  const { el, view, document, selection, range, selected } = await mountedBook();
  document.body.textContent = 'x'.repeat(TEXT_QUOTE_LIMITS.maxQueryCodeUnits + 10);
  range.selectNodeContents(document.body);
  selection.removeAllRanges();
  selection.addRange(range);
  let reads = 0;
  Object.defineProperty(selection, 'rangeCount', { configurable: true, get() { reads++; throw new Error('untrusted accessor'); } });
  Object.defineProperty(selection, 'getRangeAt', { configurable: true, get() { reads++; throw new Error('untrusted method accessor'); } });
  const events: TextSelectDetail[] = [];
  el.addEventListener('lr-text-select', (event) => events.push(event.detail));
  try {
    selected[0]!('epubcfi(/6/2!/4)', { window: view });
    expect(events.length).to.equal(1);
    expect(events[0]!.text.length).to.equal(TEXT_QUOTE_LIMITS.maxQueryCodeUnits);
    expect(events[0]!.rects.length).to.be.at.most(TEXT_SELECTION_RECT_LIMIT);
    expect(reads).to.equal(0);
  } finally {
    Reflect.deleteProperty(selection, 'rangeCount');
    Reflect.deleteProperty(selection, 'getRangeAt');
  }
});

it('contains arbitrary peer accessors and ignores selected callbacks after source replacement or disconnect', async () => {
  const { el, view, selected } = await mountedBook();
  const stale = selected[0]!;
  let reads = 0;
  let events = 0;
  el.addEventListener('lr-text-select', () => events++);
  const badContents = { get window() { reads++; throw new Error('untrusted contents'); } };
  stale('epubcfi(/6/2!/4)', badContents);
  stale('epubcfi(/6/2!/4)', { window: { getSelection: () => ({ get rangeCount() { reads++; throw new Error('untrusted selection'); } }) } });
  expect(reads).to.equal(0);
  expect(events).to.equal(0);
  el.src = 'https://example.test/replacement.epub';
  await waitUntil(() => selected.length === 2);
  stale('epubcfi(/6/2!/4)', { window: view });
  expect(events).to.equal(0);
  el.remove();
  selected[1]!('epubcfi(/6/2!/4)', { window: view });
  expect(events).to.equal(0);
});

/** Writes a chapter like epub.js's iframe view; reports beacons that got a response (`responseStart > 0`). */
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

it('makes every epub.js chapter document network-silent before it reaches the chapter iframe', async () => {
  const contentHooks: Array<(document: Document, section: unknown) => unknown> = [];
  const rendition = {
    display: () => Promise.resolve(), prev: () => Promise.resolve(), next: () => Promise.resolve(),
    annotations: { highlight: () => {}, remove: () => {} },
    on: () => {},
  };
  const book = {
    ready: Promise.resolve(), load: () => Promise.resolve(), destroy: () => {},
    spine: { hooks: { content: { register: (hook: (document: Document, section: unknown) => unknown) => contentHooks.push(hook) } } },
    renderTo: () => rendition,
  } as unknown as EpubBook;
  __setEpubJsForTesting(() => book);
  const bytes = Uint8Array.from(atob(MINIMAL_EPUB_BASE64), (character) => character.charCodeAt(0));
  window.fetch = (() => Promise.resolve(new Response(bytes))) as typeof fetch;
  await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
  await waitUntil(() => contentHooks.length === 1, 'the viewer never registered a chapter content hook');

  const beacon = `${location.origin}/__ebook-network-beacon-${Date.now()}`;
  const chapterMarkup = '<?xml version="1.0" encoding="UTF-8"?>'
    + '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter</title>'
    + `<link rel="dns-prefetch" href="//network-beacon.invalid"/><link rel="stylesheet" href="${beacon}.css"/>`
    + `<style>@import url("${beacon}-import.css"); p { background: url("${beacon}-bg.png"); }</style></head>`
    + `<body><p>Remote beacon</p><img src="${beacon}.png" alt=""/></body></html>`;
  const parse = () => new DOMParser().parseFromString(chapterMarkup, 'application/xhtml+xml');
  // The harness itself sees requests from an untouched chapter.
  expect((await requestedBeacons(new XMLSerializer().serializeToString(parse()), beacon)).length).to.be.greaterThan(0);

  const chapter = parse();
  contentHooks[0]!(chapter, {});
  expect(chapter.querySelector('link[rel~="dns-prefetch"]') === null).to.equal(true);
  expect(await requestedBeacons(new XMLSerializer().serializeToString(chapter), beacon)).to.deep.equal([]);
});

it('cancels a late response body unread after source removal', async () => {
  let resolveFetch!: (response: Response) => void;
  let signal: AbortSignal | null | undefined;
  window.fetch = (_url, init) => {
    signal = init?.signal;
    return new Promise<Response>((resolve) => { resolveFetch = resolve; });
  };
  const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
  let failures = 0;
  el.addEventListener('lr-render-error', () => { failures++; });
  el.src = '/retired';
  await waitUntil(() => Boolean(signal));
  el.src = '';
  await waitUntil(() => signal?.aborted === true);
  const body = { pulls: 0, cancelled: false };
  resolveFetch(new Response(new ReadableStream<Uint8Array>({
    pull(controller) { body.pulls++; controller.enqueue(new TextEncoder().encode('retired')); controller.close(); },
    cancel() { body.cancelled = true; },
  }, { highWaterMark: 0 })));
  await waitUntil(() => body.cancelled, 'retired body stayed open');
  expect([body.pulls, failures]).to.deep.equal([0, 0]);
});

it('reports an independent transport abort on the current source', async () => {
  const failure = new DOMException('Transport canceled', 'AbortError');
  let requests = 0;
  window.fetch = () => {
    requests++;
    return Promise.reject(failure);
  };
  const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
  const failed = oneEvent(el, 'lr-render-error');
  el.src = '/current';
  expect((await failed).detail.error).to.equal(failure);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('Failed to load the ebook.');
  el.strings = { ebookViewerLoadError: 'Book unavailable' };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('Book unavailable');
  expect(requests).to.equal(1);
});

function epubFetch(): void {
  const bytes = Uint8Array.from(atob(MINIMAL_EPUB_BASE64), (character) => character.charCodeAt(0));
  window.fetch = (() => Promise.resolve(new Response(bytes))) as typeof fetch;
}

interface ControlledBook {
  book: EpubBook;
  relocated: Array<(location: unknown) => void>;
  destroyed: number;
  findCalls: number;
}

function controlledBook(options: {
  ready?: Promise<void>;
  display?: (target?: string) => Promise<void>;
  next?: () => Promise<void>;
  spine?: string[];
} = {}): ControlledBook {
  const state: ControlledBook = { book: undefined as unknown as EpubBook, relocated: [], destroyed: 0, findCalls: 0 };
  const rendition = {
    display: options.display ?? (() => Promise.resolve()),
    prev: () => Promise.resolve(),
    next: options.next ?? (() => Promise.resolve()),
    annotations: { highlight: () => {}, remove: () => {} },
    on(type: string, callback: (location: unknown) => void) {
      if (type === 'relocated') state.relocated.push(callback);
    },
  };
  state.book = {
    ready: options.ready ?? Promise.resolve(),
    load: () => Promise.resolve(),
    destroy: () => { state.destroyed++; },
    navigation: { toc: [{ id: 'c2', label: 'Chapter Two', href: 'ch2.xhtml' }] },
    spine: {
      spineItems: (options.spine ?? []).map((href) => ({
        href,
        load: () => Promise.resolve(),
        unload: () => {},
        find: () => {
          state.findCalls++;
          return new Promise<never>(() => {});
        },
      })),
    },
    renderTo(mount: Element) {
      mount.append(mount.ownerDocument.createElement('iframe'));
      return rendition;
    },
  } as unknown as EpubBook;
  return state;
}

it('strips resource hints whose rel tokens are separated by any ASCII whitespace', async () => {
  const contentHooks: Array<(document: Document, section: unknown) => unknown> = [];
  const book = {
    ...controlledBook().book,
    spine: { hooks: { content: { register: (hook: (document: Document, section: unknown) => unknown) => contentHooks.push(hook) } } },
  } as unknown as EpubBook;
  __setEpubJsForTesting(() => book);
  epubFetch();
  await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/hints.epub"></lr-ebook-viewer>`);
  await waitUntil(() => contentHooks.length === 1);
  const chapter = new DOMParser().parseFromString('<html xmlns="http://www.w3.org/1999/xhtml"><head>'
    + '<link rel="&#9;dns-prefetch" href="//a.invalid"/><link rel="icon&#10;preconnect" href="//b.invalid"/>'
    + '<link rel="stylesheet&#13;PreConnect" href="//c.invalid"/><link rel="icon" href="d.png"/>'
    + '<link rel="stylesheet" href="d.css"/>'
    + '</head><body/></html>', 'application/xhtml+xml');
  contentHooks[0]!(chapter, {});
  expect([...chapter.querySelectorAll('link')].map((link) => link.getAttribute('href'))).to.deep.equal(['d.css']);
});

it('reports a failed anchor jump requested while the book was still loading', async () => {
  const state = controlledBook({ display: (target) => (target ? Promise.reject(new Error('bad cfi')) : Promise.resolve()) });
  __setEpubJsForTesting(() => state.book);
  epubFetch();
  const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
  const failures: unknown[] = [];
  const results: boolean[] = [];
  el.addEventListener('lr-render-error', (event) => failures.push(event.detail.error));
  el.addEventListener('lr-anchor-result', (event) => results.push(event.detail.found));
  el.src = 'https://example.test/anchored.epub';
  const found = await el.scrollToAnchor({ kind: 'cfi', cfi: 'epubcfi(/6/4!/2)' });
  expect([found, results, failures.length]).to.deep.equal([false, [false], 1]);
});

it('destroys a book that is still opening when its source is replaced', async () => {
  const state = controlledBook({ ready: new Promise<void>(() => {}) });
  __setEpubJsForTesting(() => state.book);
  epubFetch();
  const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/pending.epub"></lr-ebook-viewer>`);
  const mount = el.shadowRoot!.querySelector('[part="mount"]')!;
  await waitUntil(() => mount.querySelector('iframe') !== null);
  el.src = '';
  await waitUntil(() => state.destroyed === 1, 'the pending book was never destroyed');
});

it('announces the relocation of the latest chapter navigation when an earlier one settles first', async () => {
  const settles: Array<() => void> = [];
  const state = controlledBook({ next: () => new Promise<void>((resolve) => { settles.push(resolve); }) });
  __setEpubJsForTesting(() => state.book);
  epubFetch();
  const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/nav.epub"></lr-ebook-viewer>`);
  const next = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!;
  await waitUntil(() => next().disabled === false);
  const announced: string[] = [];
  (el as unknown as { announcements: { announce(message: string): void } }).announcements.announce =
    (message: string) => { announced.push(message); };
  next().click();
  next().click();
  settles[0]!();
  await new Promise((resolve) => setTimeout(resolve));
  state.relocated[0]!({ start: { cfi: 'epubcfi(/6/4!/2)', href: 'ch2.xhtml' } });
  expect(announced.length).to.equal(1);
});

it('stops a superseded text-quote scan before it reaches the next spine item', async () => {
  const state = controlledBook({ spine: ['ch1.xhtml', 'ch2.xhtml'] });
  __setEpubJsForTesting(() => state.book);
  epubFetch();
  const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/scan.epub"></lr-ebook-viewer>`);
  await waitUntil(() => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')?.disabled === false);
  const book = state.book as unknown as { spine: { spineItems: Array<{ find: () => unknown }> } };
  let releaseFirst!: () => void;
  book.spine.spineItems[0]!.find = () => {
    state.findCalls++;
    return new Promise<unknown[]>((resolve) => { releaseFirst = () => resolve([]); });
  };
  void el.scrollToAnchor({ kind: 'text-quote', quote: 'needle' });
  await waitUntil(() => state.findCalls === 1);
  void el.scrollToAnchor({ kind: 'cfi', cfi: 'epubcfi(/6/2!/4)' });
  releaseFirst();
  await new Promise((resolve) => setTimeout(resolve));
  expect(state.findCalls).to.equal(1);
});

it('retitles open chapter frames when the viewer name changes', async () => {
  const { el, frame } = await mountedBook();
  el.name = 'Renamed book';
  await el.updateComplete;
  expect(frame.getAttribute('title')).to.equal('Renamed book');
});
