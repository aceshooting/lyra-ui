import { MINIMAL_EPUB_BASE64 } from '../src/components/viewers/ebook-viewer/fixtures/minimal-epub-fixture.js';

export function response(ok = true): Response {
  const binary = atob(MINIMAL_EPUB_BASE64);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return {
    ok,
    status: ok ? 200 : 404,
    statusText: ok ? "OK" : "Not Found",
    arrayBuffer: () => Promise.resolve(bytes.buffer),
  } as unknown as Response;
}

export function fakeBook() {
  const calls = { next: 0, prev: 0, destroy: 0 };
  const rendition = {
    display: () => Promise.resolve(),
    next: () => {
      calls.next++;
      return Promise.resolve();
    },
    prev: () => {
      calls.prev++;
      return Promise.resolve();
    },
    // Real epub.js renditions always expose these (EventEmitter + annotations manager) -- present
    // here as no-ops so this "everything new left unset" fixture stays a faithful stand-in rather
    // than a shape only the pre-anchor/search component could render against.
    on: () => {},
    annotations: { highlight: () => {}, remove: () => {} },
  };
  const book = {
    ready: Promise.resolve(),
    renderTo: () => rendition,
    destroy: () => {
      calls.destroy++;
    },
  };
  return { calls, book, factory: () => book };
}

export function stubFetch(view: Window = window): () => void {
  const original = view.fetch;
  view.fetch = (() => Promise.resolve(response())) as typeof view.fetch;
  return () => {
    view.fetch = original;
  };
}

export function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Extends `fakeBook()` with navigation/spine-find/annotations/relocated/selected support, for the
 *  TOC/location/search/anchor tests below. */
export function fakeBookWithFeatures(spineTexts: Record<string, string>) {
  const relocatedHandlers: ((loc: unknown) => void)[] = [];
  const selectedHandlers: ((cfiRange: string, contents: unknown) => void)[] =
    [];
  const highlightCalls: {
    cfi: string;
    className: string;
    styles: Record<string, string>;
  }[] = [];
  const highlightCallbacks = new Map<string, () => void>();
  const removeCalls: string[] = [];
  const displayedCfis: string[] = [];
  const spineItems = Object.entries(spineTexts).map(([href, text]) => ({
    href,
    load: () => Promise.resolve(),
    unload: () => {},
    find: (query: string) =>
      text.toLowerCase().includes(query.toLowerCase())
        ? [{ cfi: `epubcfi(/6/2!/4/${href})`, excerpt: text }]
        : [],
  }));
  const rendition = {
    display: (target?: string) => {
      if (target) displayedCfis.push(target);
      return Promise.resolve();
    },
    next: () => Promise.resolve(),
    prev: () => Promise.resolve(),
    on: (event: string, handler: (...args: unknown[]) => void) => {
      if (event === "relocated")
        relocatedHandlers.push(handler as (loc: unknown) => void);
      if (event === "selected")
        selectedHandlers.push(
          handler as (cfiRange: string, contents: unknown) => void
        );
    },
    annotations: {
      highlight: (
        cfi: string,
        _data: unknown,
        callback: unknown,
        className: string,
        styles: Record<string, string> = {}
      ) => {
        highlightCalls.push({ cfi, className, styles });
        if (typeof callback === "function")
          highlightCallbacks.set(cfi, callback as () => void);
      },
      remove: (cfi: string) => {
        removeCalls.push(cfi);
      },
    },
  };
  const book = {
    ready: Promise.resolve(),
    navigation: {
      toc: [
        {
          id: "ch1",
          label: "Chapter 1",
          href: "ch1.xhtml",
          subitems: [{ label: "Section 1.1", href: "ch1.xhtml#s1" }],
        },
        { label: "Chapter 2", href: "ch2.xhtml" },
      ],
    },
    spine: { spineItems },
    renderTo: () => rendition,
    destroy: () => {},
  };
  return {
    book,
    rendition,
    factory: () => book,
    relocate: (loc: { start: { cfi: string; href: string } }) =>
      relocatedHandlers.forEach((h) => h(loc)),
    select: (cfiRange: string, contents: unknown) =>
      selectedHandlers.forEach((h) => h(cfiRange, contents)),
    highlightCalls,
    highlightCallbacks,
    removeCalls,
    displayedCfis,
  };
}

/** A one-section book whose `book.load` exists (so `search()`/`findTextQuoteCfi()` bind and
 *  forward it into `item.load()`) and whose `item.find()` resolves `undefined` rather than an
 *  array -- some `epub.js` builds do this instead of resolving `[]` for a no-match section. */
export function fakeBookWithLoadBinding() {
  const loadArgs: unknown[] = [];
  const spineItem = {
    href: "ch1.xhtml",
    load: (loader?: unknown) => {
      loadArgs.push(loader);
      return Promise.resolve();
    },
    unload: () => {},
    find: () => undefined,
  };
  const rendition = {
    display: () => Promise.resolve(),
    next: () => Promise.resolve(),
    prev: () => Promise.resolve(),
    on: () => {},
    annotations: { highlight: () => {}, remove: () => {} },
  };
  const book = {
    ready: Promise.resolve(),
    load: (url: string) => Promise.resolve(url),
    spine: { spineItems: [spineItem] },
    renderTo: () => rendition,
    destroy: () => {},
  };
  return { book, factory: () => book, loadArgs };
}
