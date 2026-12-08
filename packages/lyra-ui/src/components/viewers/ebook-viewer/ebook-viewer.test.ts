import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import {
  aTimeout,
  expect,
  fixture,
  html,
  oneEvent,
  waitUntil,
} from "@open-wc/testing";
import "../../lr-ebook-viewer.js";
import { __setEpubJsForTesting } from "./ebook-loader.js";
import type { LyraEbookViewer } from "../../lr-ebook-viewer.js";
import { assertEpubArchiveWithinLimits } from './epub-resource-guard.js';
import { DEFAULT_MAX_RESOURCE_BYTES, LyraResourceLimitError } from "../../../internal/resource-loader.js";
import { MINIMAL_EPUB_BASE64 } from "./fixtures/minimal-epub-fixture.js";
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from "../../../internal/announcer.js";
import { VIEWER_SEARCH_QUERY_LIMIT, VIEWER_SEARCH_WORK_LIMIT } from "../viewer-search-limits.js";
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import {
  TEXT_QUOTE_LIMITS,
  TEXT_SELECTION_RECT_LIMIT,
} from "../../../internal/text-quote.js";
// Registers the real 'ar'/'fr' catalogs so the lang="ar" digit-formatting test and the
// locale="fr" re-search-reactivity test below -- neither of which exercises string-catalog
// completeness -- resolve the keys their renders incidentally touch (ebookViewerPreviousChapter,
// loadingDocument, ...) instead of tripping the partial-catalog fallback warning.
import "../../../translations/ar.js";
import "../../../translations/fr.js";

function response(ok = true): Response {
  const binary = atob(MINIMAL_EPUB_BASE64);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return {
    ok,
    status: ok ? 200 : 404,
    statusText: ok ? "OK" : "Not Found",
    arrayBuffer: () => Promise.resolve(bytes.buffer),
  } as unknown as Response;
}

/** A response whose `content-length` header exceeds `DEFAULT_MAX_RESOURCE_BYTES`, so
 *  `readResponseArrayBuffer()` rejects with a `LyraResourceLimitError` before epub.js ever sees it. */
function oversizedResponse(): Response {
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)),
    headers: {
      get: (name: string) =>
        name.toLowerCase() === "content-length"
          ? String(DEFAULT_MAX_RESOURCE_BYTES + 1)
          : null,
    },
  } as unknown as Response;
}

function fakeBook() {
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

function stubFetch(view: Window = window): () => void {
  const original = view.fetch;
  view.fetch = (() => Promise.resolve(response())) as typeof view.fetch;
  return () => {
    view.fetch = original;
  };
}

it("resolves highlight tokens through the adopted document window", async () => {
  const el = (await fixture(
    html`<lr-ebook-viewer></lr-ebook-viewer>`
  )) as LyraEbookViewer;
  const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const ownerWindow = iframe.contentWindow!;
  const originalGetComputedStyle = ownerWindow.getComputedStyle;
  let calls = 0;
  ownerWindow.getComputedStyle = (() => {
    calls++;
    return { getPropertyValue: () => "rgb(1, 2, 3)" } as unknown as CSSStyleDeclaration;
  }) as typeof ownerWindow.getComputedStyle;
  try {
    // Adopting the document token layer reads the sentinel through the same stubbed window.
    expectDevWarning('lyra-theme-scope:foreign-layer');
    // ...and the development glass dark share check reads the same stub (not a percentage).
    expectDevWarning('lyra-style:glass-dark-share');
    iframe.contentDocument!.body.append(el);
    calls = 0;
    const fill = (
      el as unknown as {
        resolveHighlightFill(value: { token: string; fallback: string }): {
          fill: string;
        };
      }
    ).resolveHighlightFill({
      token: "--lr-test-highlight",
      fallback: "transparent",
    });
    expect(calls).to.equal(1);
    expect(fill).to.deep.equal({ fill: "rgb(1, 2, 3)" });
  } finally {
    el.remove();
    ownerWindow.getComputedStyle = originalGetComputedStyle;
    iframe.remove();
  }
});

function deferred<T>(): {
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
function fakeBookWithFeatures(spineTexts: Record<string, string>) {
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

/** A `fakeBook()` whose `book.ready` is controlled externally, for exercising `load()`'s own
 *  generation race: a load that finishes opening only after a newer `src` has already superseded
 *  it must destroy the book it just created instead of assigning it live. */
function fakeBookDeferredReady() {
  let resolveReady!: () => void;
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });
  const calls = { destroy: 0 };
  const rendition = {
    display: () => Promise.resolve(),
    next: () => Promise.resolve(),
    prev: () => Promise.resolve(),
    on: () => {},
    annotations: { highlight: () => {}, remove: () => {} },
  };
  const book = {
    ready,
    renderTo: () => rendition,
    destroy: () => {
      calls.destroy++;
    },
  };
  return { book, factory: () => book, resolveReady, calls };
}

/** A one-section book whose `book.load` exists (so `search()`/`findTextQuoteCfi()` bind and
 *  forward it into `item.load()`) and whose `item.find()` resolves `undefined` rather than an
 *  array -- some `epub.js` builds do this instead of resolving `[]` for a no-match section. */
function fakeBookWithLoadBinding() {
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

afterEach(() => __setEpubJsForTesting(undefined));

describe("lr-ebook-viewer", () => {
  it("shows the localized load error when the ebook response is not ok", async () => {
    const { factory } = fakeBook();
    let books = 0;
    __setEpubJsForTesting((() => { books++; return factory(); }) as never);
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response(false))) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-ebook-viewer></lr-ebook-viewer>`)) as LyraEbookViewer;
      const failed = oneEvent(el, "lr-render-error");
      el.src = "https://example.test/missing.epub";
      await failed;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.contain("Failed to load the ebook.");
      expect(books).to.equal(0);
    } finally {
      window.fetch = original;
    }
  });

  it("discards an ebook download that completes after src was replaced", async () => {
    const { factory } = fakeBook();
    let books = 0;
    __setEpubJsForTesting((() => { books++; return factory(); }) as never);
    const original = window.fetch;
    let releaseStale!: (value: Response) => void;
    window.fetch = ((url: RequestInfo | URL) => String(url).includes("stale")
      ? new Promise<Response>((resolve) => { releaseStale = resolve; })
      : Promise.resolve(response())) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-ebook-viewer src="https://example.test/stale.epub"></lr-ebook-viewer>`)) as LyraEbookViewer;
      await waitUntil(() => releaseStale !== undefined, "the first download never started");
      let errors = 0;
      el.addEventListener("lr-render-error", () => { errors++; });
      el.src = "https://example.test/current.epub";
      await waitUntil(() => books === 1, "the replacement book never opened");
      releaseStale(response());
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(books).to.equal(1);
      expect(errors).to.equal(0);
      expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    } finally {
      window.fetch = original;
    }
  });

  it("keeps a stable mount and renders an idle state by default", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    expect(el.shadowRoot!.querySelector('[part="mount"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="error"]') == null).to.be.true;
    expect(
      (
        el.shadowRoot!.querySelector(
          '[part="next-button"]'
        ) as HTMLButtonElement
      ).disabled
    ).to.be.true;
  });

  it("preserves an explicitly empty host aria-label ahead of name on the region owner", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer name="Named book" aria-label=""></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    const mount = el.shadowRoot!.querySelector('[part="mount"]')!;
    expect(mount.hasAttribute("aria-label")).to.be.true;
    expect(mount.getAttribute("aria-label")).to.equal("");
  });

  it("does not repeat a non-empty host aria-label on a second shadow region owner", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer name="Named book" aria-label="Moby-Dick"></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    const mount = el.shadowRoot!.querySelector('[part="mount"]')!;
    expect(mount.hasAttribute("aria-label")).to.equal(false);
    expect(mount.hasAttribute("role")).to.equal(false);

    el.removeAttribute("aria-label");
    await el.updateComplete;
    expect(mount.getAttribute("role")).to.equal("region");
    expect(mount.getAttribute("aria-label")).to.equal("Named book");
  });

  it("gives the page-turn buttons the shared minimum hit area", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    const previous = el.shadowRoot!.querySelector(
      '[part="previous-button"]'
    ) as HTMLElement;
    const next = el.shadowRoot!.querySelector(
      '[part="next-button"]'
    ) as HTMLElement;

    expect(getComputedStyle(previous).minInlineSize).to.equal("36px");
    expect(getComputedStyle(previous).minBlockSize).to.equal("36px");
    expect(getComputedStyle(next).minInlineSize).to.equal("36px");
    expect(getComputedStyle(next).minBlockSize).to.equal("36px");
  });

  it("loads a book, enables navigation, and destroys it when disconnected", async () => {
    const fake = fakeBook();
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const next = el.shadowRoot!.querySelector(
        '[part="next-button"]'
      ) as HTMLButtonElement;
      const previous = el.shadowRoot!.querySelector(
        '[part="previous-button"]'
      ) as HTMLButtonElement;
      expect(next.disabled).to.be.false;
      next.click();
      previous.click();
      expect(fake.calls.next).to.equal(1);
      expect(fake.calls.prev).to.equal(1);
      el.remove();
      expect(fake.calls.destroy).to.equal(1);
    } finally {
      restore();
    }
  });

  it('clears a removed source, reconnects idle, and loads a replacement book', async () => {
    const first = fakeBook();
    __setEpubJsForTesting(first.factory as never);
    const restore = stubFetch();
    try {
      const element = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/removed.epub"></lr-ebook-viewer>`);
      const next = () => element.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!;
      await waitUntil(() => !next().disabled);
      const parent = element.parentElement!;
      element.removeAttribute('src');
      await element.updateComplete;
      await twoFrames();
      expect(first.calls.destroy).to.equal(1);
      expect(next().disabled).to.equal(true);
      expect(element.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
      element.remove(); parent.append(element); await element.updateComplete;
      await twoFrames();
      expect(next().disabled).to.equal(true);
      const replacement = fakeBook();
      __setEpubJsForTesting(replacement.factory as never);
      element.setAttribute('src', 'https://example.test/replacement.epub');
      await waitUntil(() => !next().disabled);
      next().click();
      expect(replacement.calls.next).to.equal(1);
      expect(first.calls.next).to.equal(0);
    } finally { restore(); }
  });

  it('uses required book and rendition capabilities saved from data descriptors', async () => {
    const calls = { destroy: 0, next: 0, prev: 0, renderTo: 0 };
    const annotations = new Proxy({
      highlight: () => {},
      remove: () => {},
    }, {
      get() {
        throw new Error('annotation capabilities must be saved without value reads');
      },
    });
    const rendition = new Proxy({
      display: () => Promise.resolve(),
      next: () => {
        calls.next += 1;
        return Promise.resolve();
      },
      prev: () => {
        calls.prev += 1;
        return Promise.resolve();
      },
      on: () => {},
      annotations,
    }, {
      get() {
        throw new Error('rendition capabilities must be saved without value reads');
      },
    });
    const book = new Proxy({
      ready: Promise.resolve(),
      renderTo: () => {
        calls.renderTo += 1;
        return rendition;
      },
      destroy: () => { calls.destroy += 1; },
    }, {
      get() {
        throw new Error('book capabilities must be saved without value reads');
      },
    });
    __setEpubJsForTesting((() => book) as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`,
      )) as LyraEbookViewer;
      await waitUntil(() => !(el.shadowRoot!.querySelector('[part="next-button"]') as HTMLButtonElement).disabled);
      const next = el.shadowRoot!.querySelector('[part="next-button"]') as HTMLButtonElement;
      const previous = el.shadowRoot!.querySelector('[part="previous-button"]') as HTMLButtonElement;
      next.click();
      previous.click();
      expect(calls.renderTo).to.equal(1);
      expect(calls.next).to.equal(1);
      expect(calls.prev).to.equal(1);
      el.remove();
      expect(calls.destroy).to.equal(1);
    } finally {
      restore();
    }
  });

  it("reloads the book after a synchronous reparent while connected, instead of leaving stale-looking enabled controls", async () => {
    const fake = fakeBook();
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const next = el.shadowRoot!.querySelector(
        '[part="next-button"]'
      ) as HTMLButtonElement;
      expect(next.disabled).to.be.false;

      const otherContainer = document.createElement("div");
      document.body.appendChild(otherContainer);
      otherContainer.appendChild(el); // disconnect + reconnect synchronously, same instance
      await el.updateComplete;

      // Right after the reparent, the previous rendition was torn down -- the
      // controls must not still look live against a destroyed rendition.
      expect(fake.calls.destroy).to.equal(1);
      expect(
        next.disabled,
        "controls must not stay enabled against a destroyed rendition"
      ).to.be.true;

      // The reconnect re-arms the load, so the book comes back rather than the
      // viewer staying permanently blank.
      await twoFrames();
      expect(next.disabled, "a reconnect must reload the book").to.be.false;

      otherContainer.remove();
    } finally {
      restore();
    }
  });

  it("moves focus to the book mount when a focused chapter button disables on a source change", async () => {
    const fake = fakeBook();
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      const next = () => el.shadowRoot!.querySelector('[part="next-button"]') as HTMLButtonElement;
      await waitUntil(() => !next().disabled);
      await focusByKeyboard(next());
      expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal("next-button");
      (el as unknown as { ebookState: unknown }).ebookState = { kind: "loading" };
      await el.updateComplete;
      expect(next().disabled).to.equal(true);
      expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal("mount");
    } finally {
      restore();
    }
  });

  it("renders safe-url and missing-peer errors with exactly one event per failure", async () => {
    const restore = stubFetch();
    try {
      const unsafe = (await fixture(
        html`<lr-ebook-viewer></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      let unsafeCount = 0;
      unsafe.addEventListener("lr-render-error", () => {
        unsafeCount++;
      });
      const unsafeEvent = oneEvent(unsafe, "lr-render-error");
      unsafe.src = "javascript:alert(1)";
      await unsafeEvent;
      expect(
        unsafe.shadowRoot!.querySelector('[part="error"]')!.textContent
      ).to.contain("Document URL is not allowed");
      expect(unsafeCount).to.equal(1);

      __setEpubJsForTesting(null);
      const missingEvent = oneEvent(unsafe, "lr-render-error");
      unsafe.src = "https://example.test/book.epub";
      await missingEvent;
      expect(
        unsafe.shadowRoot!.querySelector('[part="error"]')!.textContent
      ).to.contain('epubjs is not installed');
      expect(unsafeCount).to.equal(2);
    } finally {
      restore();
    }
  });

  it("renders a load error and emits lr-render-error when the fetch itself rejects", async () => {
    const original = window.fetch;
    window.fetch = (() =>
      Promise.reject(new Error("network down"))) as typeof window.fetch;
    const fake = fakeBook();
    __setEpubJsForTesting(fake.factory as never);
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      const errorPromise = oneEvent(el, "lr-render-error");
      el.src = "https://example.test/unreachable.epub";
      const event = (await errorPromise) as CustomEvent<{ error: unknown }>;
      expect(event.detail.error).to.exist;
      expect(
        el.shadowRoot!.querySelector('[part="error"]')!.textContent
      ).to.equal("Failed to load the ebook.");
    } finally {
      window.fetch = original;
    }
  });

  it("reports a resource-too-large error for an oversized response instead of the generic load error", async () => {
    const original = window.fetch;
    window.fetch = (() =>
      Promise.resolve(oversizedResponse())) as typeof window.fetch;
    const fake = fakeBook();
    __setEpubJsForTesting(fake.factory as never);
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      const errorPromise = oneEvent(el, "lr-render-error");
      el.src = "https://example.test/huge.epub";
      await errorPromise;
      expect(
        el.shadowRoot!.querySelector('[part="error"]')!.textContent
      ).to.equal("This document is too large to preview.");
    } finally {
      window.fetch = original;
    }
  });

  it("rejects malformed archive bytes before constructing an epub.js book", async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04])))) as typeof window.fetch;
    const fake = fakeBook();
    let factoryCalls = 0;
    __setEpubJsForTesting(() => {
      factoryCalls++;
      return fake.book as never;
    });
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      const errorPromise = oneEvent(el, "lr-render-error");
      el.src = "https://example.test/malformed.epub";
      const event = (await errorPromise) as CustomEvent<{ error: unknown }>;
      expect(event.detail.error).to.exist;
      expect(factoryCalls).to.equal(0);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal("This document is too large to preview.");
    } finally {
      window.fetch = original;
    }
  });

  it("drops an aborted in-flight load without surfacing an error, once a newer src supersedes it", async () => {
    const original = window.fetch;
    const signals: (AbortSignal | undefined)[] = [];
    window.fetch = ((_url: string, init?: RequestInit) => {
      signals.push(init?.signal ?? undefined);
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const error = new Error("The operation was aborted.");
          error.name = "AbortError";
          reject(error);
        });
      });
    }) as typeof window.fetch;
    const fake = fakeBook();
    __setEpubJsForTesting(fake.factory as never);
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/first.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      let renderErrorFired = false;
      el.addEventListener("lr-render-error", () => {
        renderErrorFired = true;
      });
      el.src = "https://example.test/second.epub"; // aborts the first fetch via beginAbortableLoad()
      await twoFrames();
      expect(
        signals[0]?.aborted,
        "the first request should have been aborted"
      ).to.equal(true);
      expect(
        renderErrorFired,
        "an aborted load must not surface as a render error"
      ).to.equal(false);
    } finally {
      window.fetch = original;
    }
  });

  it("surfaces a load error instead of throwing when the mount element is unexpectedly not yet rendered", async () => {
    const fake = fakeBook();
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      // Lit's own `ref()` directive self-heals `.value` back to the live element on every render
      // (it compares the ref's *current* value against what it last committed), so a plain
      // `mountRef.value = undefined` gets silently overwritten by the very re-render `ebookState =
      // 'loading'` triggers before `load()` reaches its mount check. Intercepting the accessor
      // itself is what actually keeps it hidden for this one defensive-guard test.
      const mountRef = (
        el as unknown as { mountRef: { value?: HTMLDivElement } }
      ).mountRef;
      let real = mountRef.value;
      Object.defineProperty(mountRef, "value", {
        configurable: true,
        get: () => undefined,
        set: (v: HTMLDivElement | undefined) => {
          real = v;
        },
      });
      const event = oneEvent(el, "lr-render-error");
      el.src = "https://example.test/book.epub";
      await event;
      expect(
        el.shadowRoot!.querySelector('[part="error"]')!.textContent
      ).to.equal("Failed to load the ebook.");
      void real; // silence unused-write lint; kept only so the setter has somewhere to record Lit's own writes
    } finally {
      restore();
    }
  });

  it("renders a load error and emits lr-render-error when opening/rendering the book throws", async () => {
    const book = {
      ready: Promise.resolve(),
      renderTo: () => {
        throw new Error("render failed");
      },
      destroy: () => {},
    };
    __setEpubJsForTesting((() => book) as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      const errorPromise = oneEvent(el, "lr-render-error");
      const event = (await errorPromise) as CustomEvent<{ error: unknown }>;
      expect(event.detail.error).to.exist;
      expect(
        el.shadowRoot!.querySelector('[part="error"]')!.textContent
      ).to.equal("Failed to load the ebook.");
    } finally {
      restore();
    }
  });

  it("destroys a book that finishes opening after a newer load() has already superseded it", async () => {
    const stale = fakeBookDeferredReady();
    __setEpubJsForTesting(stale.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/first.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames(); // let the first load reach `await book.ready` and suspend there

      const fresh = fakeBook();
      __setEpubJsForTesting(fresh.factory as never);
      el.src = "https://example.test/second.epub"; // supersedes the first load's generation
      await twoFrames();
      const next = el.shadowRoot!.querySelector(
        '[part="next-button"]'
      ) as HTMLButtonElement;
      expect(
        next.disabled,
        "the second load should have completed and taken over"
      ).to.be.false;

      stale.resolveReady(); // now let the superseded first load finish opening
      await twoFrames();
      expect(
        stale.calls.destroy,
        "a superseded load must destroy the book it finished creating instead of assigning it live"
      ).to.equal(1);
      expect(next.disabled, "the live (second) book must remain in control").to
        .be.false;
    } finally {
      restore();
    }
  });

  it('ignores relocated callbacks from a rendition superseded by a newer book', async () => {
    const relocated: Array<(location: unknown) => void> = [];
    const createBook = () => {
      const rendition = {
        display: () => Promise.resolve(),
        prev: () => Promise.resolve(),
        next: () => Promise.resolve(),
        on: (type: string, callback: (location: unknown) => void) => {
          if (type === 'relocated') relocated.push(callback);
        },
        annotations: { highlight: () => {}, remove: () => {} },
      };
      return {
        ready: Promise.resolve(),
        renderTo: () => rendition,
        destroy: () => {},
      };
    };
    let booksCreated = 0;
    __setEpubJsForTesting((() => {
      booksCreated += 1;
      return createBook();
    }) as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer src="https://example.test/first.epub"></lr-ebook-viewer>`,
      )) as LyraEbookViewer;
      await waitUntil(() => relocated.length === 1);
      el.src = 'https://example.test/second.epub';
      await waitUntil(() => booksCreated === 2);
      await waitUntil(() => relocated.length === 2);
      let locationChanges = 0;
      el.addEventListener('lr-location-change', () => { locationChanges += 1; });

      relocated[0]!({ start: { cfi: 'epubcfi(/stale)', href: 'stale.xhtml' } });
      await el.updateComplete;

      expect(el.location).to.equal('');
      expect(locationChanges).to.equal(0);
    } finally {
      restore();
    }
  });

  it('ignores a relocated callback retained by a book from a prior owner realm', async () => {
    const relocated: Array<(location: unknown) => void> = [];
    const factory = () => ({
      ready: Promise.resolve(),
      renderTo: () => ({
        display: () => Promise.resolve(),
        prev: () => Promise.resolve(),
        next: () => Promise.resolve(),
        on: (type: string, callback: (location: unknown) => void) => {
          if (type === 'relocated') relocated.push(callback);
        },
        annotations: { highlight: () => {}, remove: () => {} },
      }),
      destroy: () => {},
    });
    __setEpubJsForTesting(factory as never);
    const restore = stubFetch();
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const ownerDocument = frame.contentDocument!;
    const restoreOwner = stubFetch(frame.contentWindow!);
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`,
      )) as LyraEbookViewer;
      await waitUntil(() => relocated.length === 1);
      const staleRelocated = relocated[0]!;
      ownerDocument.body.append(ownerDocument.adoptNode(el));
      await waitUntil(() => relocated.length === 2);
      let locationChanges = 0;
      el.addEventListener('lr-location-change', () => { locationChanges += 1; });

      staleRelocated({ start: { cfi: 'epubcfi(/stale-owner)', href: 'stale.xhtml' } });
      await el.updateComplete;

      expect(el.location).to.equal('');
      expect(locationChanges).to.equal(0);
      el.remove();
    } finally {
      restoreOwner();
      frame.remove();
      restore();
    }
  });

  it("emits lr-text-select on a non-empty epub.js selected event, and ignores a collapsed one", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();

      let events = 0;
      el.addEventListener("lr-text-select", () => {
        events++;
      });
      fake.select("epubcfi(/6/2!/4)", {
        window: {
          getSelection: () => ({ toString: () => "   ", rangeCount: 0 }),
        },
      });
      await twoFrames();
      expect(
        events,
        "a collapsed/whitespace-only selection must not emit"
      ).to.equal(0);

      const rect = { x: 0, y: 0, width: 10, height: 10 } as DOMRect;
      const selectedNode = document.createTextNode("world");
      const selectedRange = document.createRange();
      selectedRange.selectNodeContents(selectedNode);
      Object.defineProperty(selectedRange, "getClientRects", {
        value: () => [rect],
      });
      const listener = oneEvent(el, "lr-text-select");
      fake.select("epubcfi(/6/2!/4)", {
        window: {
          getSelection: () => ({
            rangeCount: 1,
            getRangeAt: () => selectedRange,
          }),
        },
      });
      const event = (await listener) as CustomEvent<{
        text: string;
        anchor: unknown;
        rects: DOMRect[];
      }>;
      expect(event.detail.text).to.equal("world");
      expect(event.detail.anchor).to.deep.equal({
        kind: "cfi",
        cfi: "epubcfi(/6/2!/4)",
      });
      expect(event.detail.rects).to.have.lengthOf(1);
      expect(event.detail.rects[0]).to.deep.include({
        x: 0,
        y: 0,
        width: 10,
        height: 10,
      });
    } finally {
      restore();
    }
  });

  it("bounds selected text and rectangles without materializing Selection.toString()", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const node = document.createTextNode(
        "x".repeat(TEXT_QUOTE_LIMITS.maxQueryCodeUnits + 1)
      );
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = new DOMRect(0, 0, 1, 1);
      Object.defineProperty(range, "getClientRects", {
        value: () =>
          Array.from({ length: TEXT_SELECTION_RECT_LIMIT + 1 }, () => rect),
      });
      const listener = oneEvent(el, "lr-text-select");
      fake.select("epubcfi(/6/2!/4)", {
        window: {
          getSelection: () => ({
            rangeCount: 1,
            getRangeAt: () => range,
            toString: () => {
              throw new Error("must not materialize the full selection");
            },
          }),
        },
      });

      const event = (await listener) as CustomEvent<{
        text: string;
        rects: DOMRect[];
      }>;
      expect(event.detail.text).to.have.length(
        TEXT_QUOTE_LIMITS.maxQueryCodeUnits
      );
      expect(event.detail.rects).to.have.length(TEXT_SELECTION_RECT_LIMIT);
    } finally {
      restore();
    }
  });

  it("translates selected rectangles through nested, scrolled and CSS-scaled iframe viewports", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    const outer = document.createElement("iframe");
    outer.style.cssText =
      "position:fixed;inset-inline-start:80px;inset-block-start:100px;width:240px;height:160px;border:4px solid transparent;transform:scale(.75);transform-origin:0 0";
    document.body.append(outer);
    const outerDocument = outer.contentDocument!;
    outerDocument.documentElement.style.overflow = "auto";
    outerDocument.body.style.cssText =
      "margin:0;min-height:500px;position:relative";
    const inner = outerDocument.createElement("iframe");
    inner.style.cssText =
      "position:absolute;inset-inline-start:30px;inset-block-start:90px;width:120px;height:80px;border:2px solid transparent;transform:scale(.5);transform-origin:0 0";
    outerDocument.body.append(inner);
    outer.contentWindow!.scrollTo(0, 20);
    const sourceWindow = inner.contentWindow!;
    const ownSelection = Object.getOwnPropertyDescriptor(
      sourceWindow,
      "getSelection"
    );
    const sourceRect = new sourceWindow.DOMRect(8, 10, 20, 12);
    const selectedNode =
      sourceWindow.document.createTextNode("nested selection");
    sourceWindow.document.body.append(selectedNode);
    const selectedRange = sourceWindow.document.createRange();
    selectedRange.selectNodeContents(selectedNode);
    Object.defineProperty(selectedRange, "getClientRects", {
      value: () => [sourceRect],
    });
    Object.defineProperty(sourceWindow, "getSelection", {
      configurable: true,
      value: () => ({
        rangeCount: 1,
        getRangeAt: () => selectedRange,
      }),
    });
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();

      const mapThroughFrame = (
        rect: { x: number; y: number; width: number; height: number },
        frame: HTMLIFrameElement,
        childWindow: Window
      ) => {
        const bounds = frame.getBoundingClientRect();
        const borderScaleX = bounds.width / frame.offsetWidth;
        const borderScaleY = bounds.height / frame.offsetHeight;
        const scaleX =
          (frame.clientWidth * borderScaleX) / childWindow.innerWidth;
        const scaleY =
          (frame.clientHeight * borderScaleY) / childWindow.innerHeight;
        return {
          x: bounds.left + frame.clientLeft * borderScaleX + rect.x * scaleX,
          y: bounds.top + frame.clientTop * borderScaleY + rect.y * scaleY,
          width: rect.width * scaleX,
          height: rect.height * scaleY,
        };
      };
      const inOuter = mapThroughFrame(sourceRect, inner, sourceWindow);
      const expected = mapThroughFrame(inOuter, outer, outer.contentWindow!);
      const selected = oneEvent(el, "lr-text-select");
      fake.select("epubcfi(/6/2!/4)", { window: sourceWindow });
      const event = (await selected) as CustomEvent<{ rects: DOMRect[] }>;
      const actual = event.detail.rects[0]!;
      expect(actual.x).to.be.closeTo(expected.x, 0.75);
      expect(actual.y).to.be.closeTo(expected.y, 0.75);
      expect(actual.width).to.be.closeTo(expected.width, 0.75);
      expect(actual.height).to.be.closeTo(expected.height, 0.75);
      expect(actual.x).to.be.greaterThan(sourceRect.x + 30);
    } finally {
      if (ownSelection)
        Object.defineProperty(sourceWindow, "getSelection", ownSelection);
      else
        delete (sourceWindow as unknown as { getSelection?: unknown })
          .getSelection;
      outer.remove();
      restore();
    }
  });

  it("skips a selection rectangle with non-finite geometry instead of emitting garbage coordinates", async () => {
    // boundedSelectionRects() itself already coerces a non-finite DOMRect field to 0 before
    // translateSelectionRects() ever sees it, so a non-finite value can't reach this guard through
    // the public selected-event pipeline; call the private method directly (same pattern the
    // showSearchMatch()/resolveHighlightFill() tests below use) to prove this defensive filter.
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    const translate = (
      el as unknown as {
        translateSelectionRects(
          rects: readonly { x: number; y: number; width: number; height: number }[],
          sourceWindow?: Window,
        ): unknown[];
      }
    ).translateSelectionRects.bind(el);
    expect(
      translate([{ x: Number.NaN, y: 0, width: 10, height: 10 }], window)
    ).to.have.lengthOf(0);
  });

  it("skips a selection rectangle when reading the source window's frameElement throws (cross-origin-like)", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const rect = { x: 0, y: 0, width: 10, height: 10 } as DOMRect;
      const node = document.createTextNode("world");
      const range = document.createRange();
      range.selectNodeContents(node);
      Object.defineProperty(range, "getClientRects", { value: () => [rect] });
      const throwingWindow = {
        getSelection: () => ({ rangeCount: 1, getRangeAt: () => range }),
      } as unknown as Window;
      Object.defineProperty(throwingWindow, "frameElement", {
        get(): never {
          throw new Error("cross-origin frame access denied");
        },
      });
      const listener = oneEvent(el, "lr-text-select");
      fake.select("epubcfi(/6/2!/4)", { window: throwingWindow });
      const event = (await listener) as CustomEvent<{ rects: DOMRect[] }>;
      expect(event.detail.rects).to.have.lengthOf(0);
    } finally {
      restore();
    }
  });

  it("skips a selection rectangle whose containing frame has not been laid out (zero border box)", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    const hidden = document.createElement("iframe");
    hidden.style.display = "none";
    document.body.append(hidden);
    const sourceWindow = hidden.contentWindow!;
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const rect = new sourceWindow.DOMRect(0, 0, 10, 10);
      const node = sourceWindow.document.createTextNode("world");
      sourceWindow.document.body.append(node);
      const range = sourceWindow.document.createRange();
      range.selectNodeContents(node);
      Object.defineProperty(range, "getClientRects", { value: () => [rect] });
      Object.defineProperty(sourceWindow, "getSelection", {
        configurable: true,
        value: () => ({ rangeCount: 1, getRangeAt: () => range }),
      });
      const listener = oneEvent(el, "lr-text-select");
      fake.select("epubcfi(/6/2!/4)", { window: sourceWindow });
      const event = (await listener) as CustomEvent<{ rects: DOMRect[] }>;
      expect(event.detail.rects).to.have.lengthOf(0);
    } finally {
      hidden.remove();
      restore();
    }
  });

  it("is accessible and supports component-specific localized navigation labels", async () => {
    const el = await fixture(html`
      <lr-ebook-viewer
        .strings=${{
          ebookViewerPreviousChapter: "Chapitre précédent",
          ebookViewerNextChapter: "Chapitre suivant",
        }}
      ></lr-ebook-viewer>
    `);
    expect(
      el
        .shadowRoot!.querySelector('[part="previous-button"]')!
        .getAttribute("aria-label")
    ).to.equal("Chapitre précédent");
    expect(
      el
        .shadowRoot!.querySelector('[part="next-button"]')!
        .getAttribute("aria-label")
    ).to.equal("Chapitre suivant");
    await expect(el).to.be.accessible();
  });

  it("is accessible once a book is loaded (enabled toolbar buttons, populated mount)", async () => {
    const fake = fakeBook();
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const next = el.shadowRoot!.querySelector(
        '[part="next-button"]'
      ) as HTMLButtonElement;
      expect(
        next.disabled,
        "the book must actually be loaded for this to exercise the enabled-toolbar state"
      ).to.be.false;
      await expect(el).to.be.accessible();
    } finally {
      restore();
    }
  });
});

describe("getToc", () => {
  it("flattens the navigation tree with 1-based nesting levels", async () => {
    const fake = fakeBookWithFeatures({});
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.getToc()).to.deep.equal([
        { id: "ch1", label: "Chapter 1", href: "ch1.xhtml", level: 1 },
        {
          id: "ch1.xhtml#s1",
          label: "Section 1.1",
          href: "ch1.xhtml#s1",
          level: 2,
        },
        { id: "ch2.xhtml", label: "Chapter 2", href: "ch2.xhtml", level: 1 },
      ]);
    } finally {
      restore();
    }
  });

  it("resolves [] before the book is ready", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    expect(await el.getToc()).to.deep.equal([]);
  });

  it("resolves [] once loaded when the book reports no navigation toc", async () => {
    const fake = fakeBook(); // no `navigation` field at all
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.getToc()).to.deep.equal([]);
    } finally {
      restore();
    }
  });

  it('captures navigation that epub.js publishes only after book.ready resolves', async () => {
    const ready = deferred<void>();
    let renderCalls = 0;
    const rendition = {
      display: () => Promise.resolve(),
      next: () => Promise.resolve(),
      prev: () => Promise.resolve(),
      on: () => {},
      annotations: { highlight: () => {}, remove: () => {} },
    };
    const book: {
      ready: Promise<void>;
      navigation?: unknown;
      renderTo: () => typeof rendition;
      destroy: () => void;
    } = {
      ready: ready.promise,
      renderTo: () => {
        renderCalls += 1;
        return rendition;
      },
      destroy: () => {},
    };
    __setEpubJsForTesting((() => book) as never);
    const restore = stubFetch();
    try {
      const el = await fixture<LyraEbookViewer>(html`
        <lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>
      `);
      await waitUntil(() => renderCalls === 1);
      book.navigation = { toc: [{ label: 'Published after ready', href: 'late.xhtml' }] };
      ready.resolve(undefined);
      await waitUntil(() => (
        el as unknown as { ebookState: { kind: string } }
      ).ebookState.kind === 'ready');

      expect(await el.getToc()).to.deep.equal([
        { id: 'late.xhtml', label: 'Published after ready', href: 'late.xhtml', level: 1 },
      ]);
    } finally {
      restore();
    }
  });

  it("falls back to an empty label for a navigation entry with none", async () => {
    const book = {
      ready: Promise.resolve(),
      navigation: { toc: [{ href: "ch3.xhtml" }] }, // no id, no label
      renderTo: () => ({
        display: () => Promise.resolve(),
        next: () => Promise.resolve(),
        prev: () => Promise.resolve(),
        on: () => {},
        annotations: { highlight: () => {}, remove: () => {} },
      }),
      destroy: () => {},
    };
    __setEpubJsForTesting((() => book) as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.getToc()).to.deep.equal([
        { id: "ch3.xhtml", label: "", href: "ch3.xhtml", level: 1 },
      ]);
    } finally {
      restore();
    }
  });

  it('projects only the bounded own-descriptor TOC prefix while retaining valid later siblings', async () => {
    const tocTarget: unknown[] = new Array(10_001);
    Object.defineProperty(tocTarget, '0', {
      configurable: true,
      enumerable: true,
      get() {
        throw new Error('accessor-backed TOC entries are malformed');
      },
    });
    Object.defineProperty(tocTarget, '1', {
      configurable: true,
      enumerable: true,
      value: { href: 'later.xhtml', label: 'Later valid sibling' },
      writable: true,
    });
    Object.defineProperty(tocTarget, '9999', {
      configurable: true,
      enumerable: true,
      value: { href: 'last.xhtml', label: 'Last admitted sibling' },
      writable: true,
    });
    let tailReads = 0;
    const toc = new Proxy(tocTarget, {
      get() {
        throw new Error('TOC projection must not iterate or value-read peer entries');
      },
      getOwnPropertyDescriptor(target, key) {
        if (key === '10000') {
          tailReads += 1;
          throw new Error('TOC projection must stop before position 10000');
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
    const target = el as unknown as { book?: unknown };
    target.book = { ready: Promise.resolve(), getNavigation: () => ({ toc }) };

    expect(await el.getToc()).to.deep.equal([
      { id: 'later.xhtml', label: 'Later valid sibling', href: 'later.xhtml', level: 1 },
      { id: 'last.xhtml', label: 'Last admitted sibling', href: 'last.xhtml', level: 1 },
    ]);
    expect(tailReads).to.equal(0);
  });

  it("bounds cyclic navigation trees instead of recursing forever", async () => {
    const entry: {
      id: string;
      label: string;
      href: string;
      subitems?: unknown[];
    } = {
      id: "cycle",
      label: "Cycle",
      href: "cycle.xhtml",
    };
    entry.subitems = [entry];
    const book = {
      ready: Promise.resolve(),
      navigation: { toc: [entry] },
      renderTo: () => ({
        display: () => Promise.resolve(),
        next: () => Promise.resolve(),
        prev: () => Promise.resolve(),
        on: () => {},
        annotations: { highlight: () => {}, remove: () => {} },
      }),
      destroy: () => {},
    };
    __setEpubJsForTesting((() => book) as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.getToc()).to.deep.equal([
        { id: "cycle", label: "Cycle", href: "cycle.xhtml", level: 1 },
      ]);
    } finally {
      restore();
    }
  });
});

describe("location", () => {
  it("applies a location set before load once the book is ready", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
          location="epubcfi(/6/4!)"
        ></lr-ebook-viewer>`
      );
      await twoFrames();
      expect(fake.displayedCfis).to.include("epubcfi(/6/4!)");
    } finally {
      restore();
    }
  });

  it("does not re-trigger rendition.display() from its own relocated event (loop guard)", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const before = fake.displayedCfis.length;
      fake.relocate({ start: { cfi: "epubcfi(/6/2!)", href: "ch1.xhtml" } });
      expect(el.location).to.equal("epubcfi(/6/2!)");
      expect(fake.displayedCfis.length).to.equal(before); // relocated updates the property without re-displaying
      await twoFrames(); // the guard must also hold once the deferred update actually runs
      expect(fake.displayedCfis.length).to.equal(before);
    } finally {
      restore();
    }
  });

  it("emits lr-location-change on relocated", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const listener = oneEvent(el, "lr-location-change");
      fake.relocate({ start: { cfi: "epubcfi(/6/2!)", href: "ch1.xhtml" } });
      const event = (await listener) as CustomEvent<{
        cfi: string;
        href: string;
      }>;
      expect(event.detail).to.deep.equal({
        cfi: "epubcfi(/6/2!)",
        href: "ch1.xhtml",
      });
    } finally {
      restore();
    }
  });

  it("applies a controlled location override assigned inside lr-location-change", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.addEventListener("lr-location-change", () => {
        el.location = "epubcfi(/6/10!)";
      });
      fake.relocate({ start: { cfi: "epubcfi(/6/2!)", href: "ch1.xhtml" } });
      await twoFrames();
      expect(el.location).to.equal("epubcfi(/6/10!)");
      expect(fake.displayedCfis).to.include("epubcfi(/6/10!)");
    } finally {
      restore();
    }
  });

  it("applies an externally-assigned location immediately once the book is ready", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.location = "epubcfi(/6/10!)";
      await twoFrames();
      expect(fake.displayedCfis).to.include("epubcfi(/6/10!)");
    } finally {
      restore();
    }
  });

  it("keeps a location and table-of-contents read assigned with a new src off the previous book", async () => {
    const first = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    __setEpubJsForTesting(first.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/first.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const second = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
      __setEpubJsForTesting(second.factory as never);
      el.src = "https://example.test/second.epub";
      el.location = "epubcfi(/6/10!)";
      const toc = el.getToc();
      expect(await toc).to.deep.equal([]);
      await waitUntil(() => second.displayedCfis.length > 0, "the second book displays");
      expect(first.displayedCfis).not.to.include("epubcfi(/6/10!)");
      expect(second.displayedCfis).to.deep.equal(["epubcfi(/6/10!)"]);
      expect(el.location).to.equal("epubcfi(/6/10!)");
      expect((await el.getToc()).length).to.equal(3);
    } finally {
      restore();
    }
  });

  it("handles a rejected controlled-location display as a localized render failure", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    fake.rendition.display = (target?: string) =>
      target === "epubcfi(/6/reject!)"
        ? Promise.reject(new Error("display rejected"))
        : Promise.resolve();
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(html`
        <lr-ebook-viewer
          src="https://example.test/book.epub"
          .strings=${{ ebookViewerLoadError: "Localized location failure." }}
        ></lr-ebook-viewer>
      `)) as LyraEbookViewer;
      await twoFrames();
      const errorPromise = oneEvent(el, "lr-render-error");
      el.location = "epubcfi(/6/reject!)";
      await errorPromise;
      await el.updateComplete;
      expect(
        el.shadowRoot!.querySelector('[part="error"]')?.textContent
      ).to.equal("Localized location failure.");
    } finally {
      restore();
    }
  });
});

describe("rendition actions", () => {
  it("contains rejected previous/next actions behind one localized terminal render failure", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    fake.rendition.prev = () => Promise.reject(new Error("previous rejected"));
    fake.rendition.next = () => Promise.reject(new Error("next rejected"));
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(html`
        <lr-ebook-viewer
          src="https://example.test/book.epub"
          .strings=${{ ebookViewerLoadError: "Localized navigation failure." }}
        ></lr-ebook-viewer>
      `)) as LyraEbookViewer;
      await twoFrames();
      let errorCount = 0;
      el.addEventListener("lr-render-error", () => {
        errorCount++;
      });
      (
        el.shadowRoot!.querySelector(
          '[part="previous-button"]'
        ) as HTMLButtonElement
      ).click();
      (
        el.shadowRoot!.querySelector(
          '[part="next-button"]'
        ) as HTMLButtonElement
      ).click();
      await waitUntil(() => errorCount === 1);
      await el.updateComplete;
      expect(
        el.shadowRoot!.querySelector('[part="error"]')?.textContent
      ).to.equal("Localized navigation failure.");
    } finally {
      restore();
    }
  });
});

describe("lr-ebook-viewer search", () => {
  it("lets a newer search win when the older one's section find settles late", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "the treasure map" });
    const item = fake.book.spine.spineItems[0]!;
    const originalFind = item.find;
    let releaseFind: ((value: unknown) => void) | undefined;
    item.find = ((query: string) => {
      if (query !== "map" || releaseFind) return originalFind(query);
      return new Promise((resolve) => { releaseFind = resolve; });
    }) as typeof item.find;
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const details: Array<{ query: string; matchCount: number }> = [];
      el.addEventListener("lr-search-change", (event) => details.push(event.detail));
      const stale = el.search("map");
      await waitUntil(() => releaseFind !== undefined, "the first search never reached find()");
      expect(await el.search("treasure")).to.equal(1);
      releaseFind!([{ cfi: "epubcfi(/6/2!/4/stale)", excerpt: "stale" }]);
      expect(await stale).to.equal(1);
      expect(details.map((detail) => detail.query)).to.deep.equal(["treasure"]);
    } finally {
      restore();
    }
  });

  it("lets a newer search win when the older one's last section load fails late", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "the treasure map" });
    const item = fake.book.spine.spineItems[0]!;
    const originalLoad = item.load;
    let failLoad: ((error: unknown) => void) | undefined;
    item.load = (() => {
      if (failLoad) return originalLoad();
      return new Promise<void>((_resolve, reject) => { failLoad = reject; });
    }) as typeof item.load;
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const details: Array<{ query: string; matchCountExact: boolean }> = [];
      el.addEventListener("lr-search-change", (event) => details.push(event.detail));
      const stale = el.search("map");
      await waitUntil(() => failLoad !== undefined, "the first search never loaded its section");
      expect(await el.search("treasure")).to.equal(1);
      failLoad!(new Error("section unavailable"));
      expect(await stale).to.equal(1);
      expect(details).to.have.lengthOf(1);
      expect(details[0]).to.include({ query: "treasure", matchCountExact: true });
    } finally {
      restore();
    }
  });

  it("finds matches across spine sections in order and navigates", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "no match",
      "ch2.xhtml": "the treasure map",
    });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const count = await el.search("treasure");
      expect(count).to.equal(1);
      expect(await el.searchNext()).to.be.true;
      expect(fake.highlightCalls.length).to.be.greaterThan(0);
    } finally {
      restore();
    }
  });

  it("caps peer-produced search results at 10,000 matches", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "needle" });
    fake.book.spine.spineItems[0]!.find = () =>
      Array.from({ length: 25_000 }, (_unused, index) => ({
        cfi: `epubcfi(/6/2!/4/${index})`,
        excerpt: `match ${index}`,
      }));
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      let detail: { matchCount: number; matchCountExact: boolean } | undefined;
      el.addEventListener("lr-search-change", (event) => {
        detail = event.detail;
      });
      expect(await el.search("needle")).to.equal(10_000);
      const state = el as unknown as { searchMatches: unknown[] };
      expect(state.searchMatches.length).to.equal(10_000);
      expect(detail).to.deep.include({
        matchCount: 10_000,
        matchCountExact: false,
      });
    } finally {
      restore();
    }
  });

  it('retains descriptor-safe find siblings and marks malformed or capped positions inexact', async () => {
    const resultTarget: unknown[] = new Array(10_001);
    Object.defineProperty(resultTarget, '0', {
      configurable: true,
      enumerable: true,
      get() {
        throw new Error('accessor-backed find results are malformed');
      },
    });
    Object.defineProperty(resultTarget, '1', {
      configurable: true,
      enumerable: true,
      value: { cfi: 'epubcfi(/6/valid-one)', excerpt: 'first valid sibling' },
      writable: true,
    });
    Object.defineProperty(resultTarget, '9999', {
      configurable: true,
      enumerable: true,
      value: { cfi: 'epubcfi(/6/valid-last)', excerpt: 'last admitted sibling' },
      writable: true,
    });
    let tailReads = 0;
    const results = new Proxy(resultTarget, {
      get() {
        throw new Error('find results must not be iterated or value-read');
      },
      getOwnPropertyDescriptor(target, key) {
        if (key === '10000') {
          tailReads += 1;
          throw new Error('find projection must stop before position 10000');
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const rendition = {
      display: () => Promise.resolve(),
      next: () => Promise.resolve(),
      prev: () => Promise.resolve(),
      on: () => {},
      annotations: { highlight: () => {}, remove: () => {} },
    };
    const book = {
      spine: {
        spineItems: [{
          load: () => Promise.resolve(),
          find: () => ({
            then(resolve: (value: unknown) => void): void {
              resolve(results);
            },
          }),
          unload: () => {},
        }],
      },
    };
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
    const target = el as unknown as { book: typeof book; rendition: typeof rendition };
    target.book = book;
    target.rendition = rendition;
    const changed = oneEvent(el, 'lr-search-change');

    expect(await el.search('needle')).to.equal(2);
    expect((await changed).detail).to.deep.include({ matchCount: 2, matchCountExact: false });
    expect(tailReads).to.equal(0);
  });

  it("rejects an oversized query before loading or searching a spine section", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "needle" });
    let findCalls = 0;
    fake.book.spine.spineItems[0]!.find = () => {
      findCalls++;
      return [];
    };
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const changed = oneEvent(el, "lr-search-change");
      const query = "x".repeat(VIEWER_SEARCH_QUERY_LIMIT + 1);

      expect(await el.search(query)).to.equal(0);
      expect(findCalls).to.equal(0);
      expect((await changed).detail).to.deep.equal({
        query,
        matchCount: 0,
        matchCountExact: false,
        activeIndex: -1,
      });
    } finally {
      restore();
    }
  });

  it("always unloads a spine section when find rejects", async () => {
    let unloads = 0;
    const rendition = {
      display: () => Promise.resolve(),
      next: () => Promise.resolve(),
      prev: () => Promise.resolve(),
      on: () => {},
      annotations: { highlight: () => {}, remove: () => {} },
    };
    const book = {
      ready: Promise.resolve(),
      spine: {
        spineItems: [
          {
            load: () => Promise.resolve(),
            find: () => Promise.reject(new Error("broken chapter")),
            unload: () => {
              unloads++;
            },
          },
        ],
      },
      renderTo: () => rendition,
      destroy: () => {},
    };
    __setEpubJsForTesting((() => book) as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.search("anything")).to.equal(0);
      expect(unloads).to.equal(1);
    } finally {
      restore();
    }
  });

  it("aborts a stale scan when a newer search() call supersedes it", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "apple",
      "ch2.xhtml": "banana",
    });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const stale = el.search("apple");
      const fresh = await el.search("banana");
      await stale;
      expect(fresh).to.equal(1);
    } finally {
      restore();
    }
  });

  it("emits lr-search-change with the query, match count, and active index", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "no match",
      "ch2.xhtml": "the treasure map",
    });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const listener = oneEvent(el, "lr-search-change");
      await el.search("treasure");
      const event = (await listener) as CustomEvent<{
        query: string;
        matchCount: number;
        matchCountExact: boolean;
        activeIndex: number;
      }>;
      expect(event.detail).to.deep.equal({
        query: "treasure",
        matchCount: 1,
        matchCountExact: true,
        activeIndex: 0,
      });
      expect(
        fake.highlightCalls.some((call) => call.className === "lr-ebook-search")
      ).to.be.true;
    } finally {
      restore();
    }
  });

  it("clearSearch() resets to a 0-match state and emits lr-search-change", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "no match",
      "ch2.xhtml": "the treasure map",
    });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      await el.search("treasure");
      const listener = oneEvent(el, "lr-search-change");
      el.clearSearch();
      const event = (await listener) as CustomEvent<{
        query: string;
        matchCount: number;
        matchCountExact: boolean;
        activeIndex: number;
      }>;
      expect(event.detail).to.deep.equal({
        query: "",
        matchCount: 0,
        matchCountExact: true,
        activeIndex: -1,
      });
    } finally {
      restore();
    }
  });

  it('contains one failing saved search-annotation removal and permits a replacement search', async () => {
    const fake = fakeBookWithFeatures({ 'ch1.xhtml': 'needle' });
    let throwOnRemove = false;
    let removeAttempts = 0;
    fake.rendition.annotations.remove = () => {
      removeAttempts += 1;
      if (throwOnRemove) throw new Error('saved annotation removal failed');
    };
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = await fixture<LyraEbookViewer>(html`
        <lr-ebook-viewer
          src="https://example.test/book.epub"
          .strings=${{ ebookViewerLoadError: 'Localized annotation removal failure.' }}
        ></lr-ebook-viewer>
      `);
      await twoFrames();
      expect(await el.search('needle')).to.equal(1);

      throwOnRemove = true;
      let errorCount = 0;
      el.addEventListener('lr-render-error', () => { errorCount += 1; });
      const failure = oneEvent(el, 'lr-render-error');

      expect(() => el.clearSearch()).not.to.throw();
      await failure;
      await el.updateComplete;
      expect(removeAttempts).to.equal(1);
      expect(errorCount).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent)
        .to.equal('Localized annotation removal failure.');

      expect(await el.search('needle')).to.equal(1);
      expect(removeAttempts).to.equal(1);
      expect(errorCount).to.equal(1);
    } finally {
      restore();
    }
  });

  it("resolves 0 and resets to a no-match state for an empty query, or before a book has loaded", async () => {
    const fresh = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    expect(await fresh.search("anything")).to.equal(0); // no book loaded yet

    const fake = fakeBookWithFeatures({ "ch1.xhtml": "the treasure map" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.search("   ")).to.equal(0); // whitespace-only query
    } finally {
      restore();
    }
  });

  it("resolves 0 matches when the query is not found anywhere in the spine", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "nothing relevant here" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.search("zzzznotfound")).to.equal(0);
    } finally {
      restore();
    }
  });

  it("resolves 0 matches (instead of throwing) against a loaded book with no spine", async () => {
    const fake = fakeBook(); // no `spine` field at all
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.search("anything")).to.equal(0);
    } finally {
      restore();
    }
  });

  it("binds book.load into item.load() and tolerates a nullish item.find() result", async () => {
    const fake = fakeBookWithLoadBinding();
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.search("anything")).to.equal(0);
      expect(fake.loadArgs).to.have.lengthOf(1);
      expect(typeof fake.loadArgs[0]).to.equal("function"); // book.load was bound and forwarded
    } finally {
      restore();
    }
  });

  it("skips a spine section that throws instead of aborting the whole scan", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "apple",
      "ch2.xhtml": "banana",
    });
    fake.book.spine.spineItems[0]!.find = () => {
      throw new Error("boom");
    };
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.search("banana")).to.equal(1);
    } finally {
      restore();
    }
  });

  it("applies the stale-scan guard after finishing its last spine item too, not just mid-loop", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "apple pie" }); // single spine item
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const stale = el.search("apple");
      el.clearSearch(); // bumps the search generation synchronously while `stale` is suspended mid-scan
      expect(await stale).to.equal(0); // the post-loop generation guard discards the stale scan's own result
    } finally {
      restore();
    }
  });

  it("does not annotate a stale match after a newer search supersedes its delayed display", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "apple pie",
      "ch2.xhtml": "banana bread",
    });
    const delayedDisplay = deferred<void>();
    const originalDisplay = fake.rendition.display;
    fake.rendition.display = (target?: string) => {
      const immediate = originalDisplay(target);
      return target?.includes("ch1.xhtml") ? delayedDisplay.promise : immediate;
    };
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const stale = el.search("apple");
      await waitUntil(() =>
        fake.displayedCfis.some((cfi) => cfi.includes("ch1.xhtml"))
      );
      expect(await el.search("banana")).to.equal(1);
      delayedDisplay.resolve();
      await stale;
      const painted = fake.highlightCalls.filter(
        (call) => call.className === "lr-ebook-search"
      );
      expect(painted[painted.length - 1]?.cfi).to.include("ch2.xhtml");
    } finally {
      restore();
    }
  });

  it("searchNext() and searchPrevious() resolve false and no-op when there are no matches", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.searchNext()).to.be.false;
      expect(await el.searchPrevious()).to.be.false;
    } finally {
      restore();
    }
  });

  it("searchPrevious() wraps to the last match and paints it", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "apple pie",
      "ch2.xhtml": "apple tart",
    });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const count = await el.search("apple");
      expect(count).to.equal(2);
      fake.highlightCalls.length = 0;
      expect(await el.searchPrevious()).to.be.true; // wraps from index 0 to the last match
      expect(fake.displayedCfis[fake.displayedCfis.length - 1]).to.equal(
        "epubcfi(/6/2!/4/ch2.xhtml)"
      );
      expect(
        fake.highlightCalls.some((call) => call.className === "lr-ebook-search")
      ).to.be.true;
    } finally {
      restore();
    }
  });

  it("showSearchMatch() is a defensive no-op for an out-of-range index", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "apple" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      await el.search("apple");
      await (
        el as unknown as { showSearchMatch: (i: number) => Promise<void> }
      ).showSearchMatch(99); // must not throw
    } finally {
      restore();
    }
  });

  it('announces the chapter reached by a toolbar navigation', async () => {
    const fake = fakeBookWithFeatures({ 'ch1.xhtml': 'one', 'ch2.xhtml': 'two' });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`)) as LyraEbookViewer;
      await waitUntil(() => !el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!.disabled);
      const spoken = (): string => document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.textContent ?? '';
      fake.relocate({ start: { cfi: 'epubcfi(/6/2!)', href: 'ch2.xhtml' } });
      await aTimeout(50);
      expect(spoken()).not.to.include('Showing Chapter 2');
      const next = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!;
      next.click();
      fake.relocate({ start: { cfi: 'epubcfi(/6/4!)', href: 'ch2.xhtml' } });
      await waitUntil(() => spoken().includes('Showing Chapter 2'), 'exact chapter not announced');
      next.click();
      fake.relocate({ start: { cfi: 'epubcfi(/6/6!)', href: 'ch1.xhtml#later' } });
      await waitUntil(() => spoken().includes('Showing Chapter 1'), 'chapter by path not announced');
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="previous-button"]')!.click();
      fake.relocate({ start: { cfi: 'epubcfi(/6/8!)', href: 'appendix.xhtml' } });
      await waitUntil(() => spoken().includes('Moved to a new location'), 'generic location not announced');
    } finally {
      restore();
    }
  });

  it('does not announce a later relocation after a toolbar navigation that did not move', async () => {
    const fake = fakeBookWithFeatures({ 'ch1.xhtml': 'one', 'ch2.xhtml': 'two' });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`)) as LyraEbookViewer;
      await waitUntil(() => !el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!.disabled);
      const spoken = (): string => document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.textContent ?? '';
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!.click();
      // The navigation settles without a relocation (already at the edge); a later relocation of
      // another origin must not be announced as if the toolbar caused it.
      await twoFrames();
      fake.relocate({ start: { cfi: 'epubcfi(/6/4!)', href: 'ch2.xhtml' } });
      // wait-reason: negative assertion, margined past the announcer throttle so an armed flag would flush and fail
      await aTimeout(700);
      expect(spoken()).not.to.include('Showing Chapter 2');
    } finally {
      restore();
    }
  });

  it("leaves search-result speech to an event-driven find bar", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "the treasure map" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const sink = document.querySelector(
        `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
      );
      const priorMessages = sink?.childElementCount ?? 0;
      const changed = oneEvent(el, 'lr-search-change');
      await el.search('treasure');
      expect((await changed as CustomEvent).detail).to.include({
        query: 'treasure',
        matchCount: 1,
        activeIndex: 0,
      });
      // wait-reason: Observe the full delayed announcement window for unwanted match speech.
      await aTimeout(600);
      const searchMessages = [...(sink?.children ?? [])].slice(priorMessages)
        .map((message) => message.textContent).join(' ');
      expect(searchMessages).not.to.include('Match 1 of 1');
    } finally {
      restore();
    }
  });

  it("re-runs the active search after an effective locale change", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "the treasure map" });
    let findCalls = 0;
    const originalFind = fake.book.spine.spineItems[0]!.find;
    fake.book.spine.spineItems[0]!.find = (query: string) => {
      findCalls++;
      return originalFind(query);
    };
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.search("treasure")).to.equal(1);
      const callsBefore = findCalls;

      el.locale = "fr";
      await waitUntil(() => findCalls > callsBefore);
      expect(findCalls).to.equal(callsBefore + 1);
    } finally {
      restore();
    }
  });

  it("handles a rejected search-match display as a localized render failure instead of throwing", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "the treasure map" });
    const boom = new Error("display rejected");
    fake.rendition.display = (target?: string) =>
      target === "epubcfi(/6/2!/4/ch1.xhtml)"
        ? Promise.reject(boom)
        : Promise.resolve();
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(html`
        <lr-ebook-viewer
          src="https://example.test/book.epub"
          .strings=${{ ebookViewerLoadError: "Localized search-display failure." }}
        ></lr-ebook-viewer>
      `)) as LyraEbookViewer;
      await twoFrames();
      const errorPromise = oneEvent(el, "lr-render-error");
      expect(await el.search("treasure")).to.equal(1);
      await errorPromise;
      await el.updateComplete;
      expect(
        el.shadowRoot!.querySelector('[part="error"]')?.textContent
      ).to.equal("Localized search-display failure.");
    } finally {
      restore();
    }
  });

  it("handles a throwing search-match annotation as a localized render failure instead of throwing", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "the treasure map" });
    const boom = new Error("highlight failed");
    fake.rendition.annotations.highlight = () => {
      throw boom;
    };
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(html`
        <lr-ebook-viewer
          src="https://example.test/book.epub"
          .strings=${{ ebookViewerLoadError: "Localized annotation failure." }}
        ></lr-ebook-viewer>
      `)) as LyraEbookViewer;
      await twoFrames();
      const errorPromise = oneEvent(el, "lr-render-error");
      expect(await el.search("treasure")).to.equal(1);
      await errorPromise;
      await el.updateComplete;
      expect(
        el.shadowRoot!.querySelector('[part="error"]')?.textContent
      ).to.equal("Localized annotation failure.");
    } finally {
      restore();
    }
  });
});

describe("scrollToAnchor (ebook)", () => {
  for (const stage of ["load", "find"] as const) {
    it(`abandons a text-quote lookup when the book is unloaded during its section ${stage}`, async () => {
      const fake = fakeBookWithFeatures({ "ch1.xhtml": "the treasure map" });
      const item = fake.book.spine.spineItems[0]!;
      const originalLoad = item.load;
      const originalFind = item.find;
      let release: (() => void) | undefined;
      if (stage === "load") {
        item.load = (() => new Promise<void>((resolve) => { release = resolve; })) as typeof item.load;
      } else {
        item.find = ((query: string) => new Promise((resolve) => {
          release = () => resolve(originalFind(query));
        })) as unknown as typeof item.find;
      }
      __setEpubJsForTesting(fake.factory as never);
      const restore = stubFetch();
      try {
        const el = (await fixture(
          html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`
        )) as LyraEbookViewer;
        await twoFrames();
        const seam = el as unknown as { anchorTimeoutMs: number; anchorRetryIntervalMs: number };
        seam.anchorTimeoutMs = 30;
        seam.anchorRetryIntervalMs = 5;
        const displayedBefore = fake.displayedCfis.length;
        const pending = el.scrollToAnchor({ kind: "text-quote", quote: "treasure" });
        await waitUntil(() => release !== undefined, `the lookup never reached ${stage}`);
        el.src = "";
        await el.updateComplete;
        release!();
        expect(await pending).to.equal(false);
        expect(fake.displayedCfis.length).to.equal(displayedBefore);
      } finally {
        item.load = originalLoad;
        item.find = originalFind;
        restore();
      }
    });
  }

  it("reports its supported anchor kinds", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    expect(el.anchorKinds).to.deep.equal(["cfi", "text-quote"]);
  });

  it("declines any anchor before a book has loaded (no rendition yet)", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    expect(await el.scrollToAnchor({ kind: "cfi", cfi: "epubcfi(/6/2!)" })).to
      .be.false;
  });

  it("declines an anchor kind it does not support", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
      (
        el as unknown as { anchorRetryIntervalMs: number }
      ).anchorRetryIntervalMs = 5;
      expect(await el.scrollToAnchor({ kind: "page", page: 1 })).to.be.false;
    } finally {
      restore();
    }
  });

  it("displays an exact cfi anchor", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.scrollToAnchor({ kind: "cfi", cfi: "epubcfi(/6/8!)" })).to
        .be.true;
      expect(fake.displayedCfis).to.include("epubcfi(/6/8!)");
    } finally {
      restore();
    }
  });

  it("prevents a delayed stale text-quote anchor from displaying after a newer anchor", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "old quote" });
    const delayedFind = deferred<Array<{ cfi: string; excerpt: string }>>();
    fake.book.spine.spineItems[0]!.find = () => delayedFind.promise as never;
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const stale = el.scrollToAnchor({
        kind: "text-quote",
        quote: "old quote",
      });
      await aTimeout(0);
      expect(await el.scrollToAnchor({ kind: "cfi", cfi: "epubcfi(/6/8!)" })).to
        .be.true;
      delayedFind.resolve([
        { cfi: "epubcfi(/6/2!/4/stale)", excerpt: "old quote" },
      ]);
      expect(await stale).to.be.false;
      expect(fake.displayedCfis[fake.displayedCfis.length - 1]).to.equal(
        "epubcfi(/6/8!)"
      );
    } finally {
      restore();
    }
  });

  it('does not report a rejected anchor display from a book superseded by src replacement', async () => {
    const rejectedDisplay = deferred<void>();
    const books: object[] = [];
    let staleAnchorDisplays = 0;
    const createBook = () => {
      const ordinal = books.length + 1;
      const rendition = {
        display: (target?: string) => {
          if (ordinal === 1 && target === 'epubcfi(/6/stale-anchor!)') {
            staleAnchorDisplays += 1;
            return rejectedDisplay.promise;
          }
          return Promise.resolve();
        },
        next: () => Promise.resolve(),
        prev: () => Promise.resolve(),
        on: () => {},
        annotations: { highlight: () => {}, remove: () => {} },
      };
      const book = {
        ready: Promise.resolve(),
        renderTo: () => rendition,
        destroy: () => {},
      };
      books.push(book);
      return book;
    };
    __setEpubJsForTesting((() => createBook()) as never);
    const restore = stubFetch();
    try {
      const el = await fixture<LyraEbookViewer>(html`
        <lr-ebook-viewer src="https://example.test/first.epub"></lr-ebook-viewer>
      `);
      await waitUntil(() => books.length === 1 && (
        el as unknown as { ebookState: { kind: string } }
      ).ebookState.kind === 'ready');
      const stale = el.scrollToAnchor({ kind: 'cfi', cfi: 'epubcfi(/6/stale-anchor!)' });
      await waitUntil(() => staleAnchorDisplays === 1);
      let renderErrors = 0;
      let anchorResults = 0;
      el.addEventListener('lr-render-error', () => { renderErrors += 1; });
      el.addEventListener('lr-anchor-result', () => { anchorResults += 1; });

      el.src = 'https://example.test/second.epub';
      await waitUntil(() => books.length === 2 && (
        el as unknown as { ebookState: { kind: string } }
      ).ebookState.kind === 'ready');
      rejectedDisplay.reject(new Error('superseded anchor display failed'));

      expect(await stale).to.be.false;
      await el.updateComplete;
      expect(renderErrors).to.equal(0);
      expect(anchorResults).to.equal(0);
      expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.be.true;
    } finally {
      restore();
    }
  });

  it("turns a rejected anchor display into one localized false result", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    fake.rendition.display = (target?: string) =>
      target
        ? Promise.reject(new Error("display rejected"))
        : Promise.resolve();
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(html`
        <lr-ebook-viewer
          src="https://example.test/book.epub"
          .strings=${{ ebookViewerLoadError: "Localized ebook failure." }}
        ></lr-ebook-viewer>
      `)) as LyraEbookViewer;
      await twoFrames();
      let resultCount = 0;
      let found: boolean | undefined;
      el.addEventListener("lr-anchor-result", (event) => {
        resultCount++;
        found = (event as CustomEvent<{ found: boolean }>).detail.found;
      });
      expect(await el.scrollToAnchor({ kind: "cfi", cfi: "epubcfi(/6/8!)" })).to
        .be.false;
      await el.updateComplete;
      expect(resultCount).to.equal(1);
      expect(found).to.be.false;
      expect(
        el.shadowRoot!.querySelector('[part="error"]')?.textContent
      ).to.equal("Localized ebook failure.");
    } finally {
      restore();
    }
  });

  it("keeps its own catch/localized-alert path in control (not the mixin generic safety net) when applyAnchor throws directly", async () => {
    // The anchor-target default scrollToAnchor() degrades a throwing applyAnchor() to a
    // resolved `false` for the ~13 adopters that don't override scrollToAnchor() themselves (see
    // anchor-target-throw-safety.contract.test.ts). lr-ebook-viewer's own scrollToAnchor()
    // override calls `super.performScrollToAnchor()` (not `super.scrollToAnchor()`) precisely so
    // it never reaches that generic safety net -- this proves its own catch (reportRenditionFailure
    // + the localized [part="error"] alert) still runs, exactly once, when THIS component's own
    // applyAnchor throws directly rather than by an awaited rejected rendition.display() call.
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(html`
        <lr-ebook-viewer
          src="https://example.test/book.epub"
          .strings=${{ ebookViewerLoadError: "Localized ebook failure." }}
        ></lr-ebook-viewer>
      `)) as LyraEbookViewer;
      await twoFrames();
      const proto = Object.getPrototypeOf(el) as {
        applyAnchor: (anchor: { kind: string }) => Promise<boolean>;
      };
      const originalApplyAnchor = proto.applyAnchor;
      proto.applyAnchor = async () => {
        throw new Error("applyAnchor boom");
      };
      let resultCount = 0;
      let found: boolean | undefined;
      el.addEventListener("lr-anchor-result", (event) => {
        resultCount++;
        found = (event as CustomEvent<{ found: boolean }>).detail.found;
      });
      try {
        expect(await el.scrollToAnchor({ kind: "cfi", cfi: "epubcfi(/6/8!)" }))
          .to.be.false;
        await el.updateComplete;
        expect(
          resultCount,
          "lr-anchor-result should fire exactly once, from the override's own catch"
        ).to.equal(1);
        expect(found).to.be.false;
        expect(
          el.shadowRoot!.querySelector('[part="error"]')?.textContent
        ).to.equal("Localized ebook failure.");
      } finally {
        proto.applyAnchor = originalApplyAnchor;
      }
    } finally {
      restore();
    }
  });

  it("resolves false for a text-quote absent from every section", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
      (
        el as unknown as { anchorRetryIntervalMs: number }
      ).anchorRetryIntervalMs = 5;
      expect(
        await el.scrollToAnchor({
          kind: "text-quote",
          quote: "not present anywhere",
        })
      ).to.be.false;
    } finally {
      restore();
    }
  });

  it("displays a text-quote anchor found in a spine section", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.scrollToAnchor({ kind: "text-quote", quote: "world" })).to
        .be.true;
      expect(fake.displayedCfis).to.include("epubcfi(/6/2!/4/ch1.xhtml)");
    } finally {
      restore();
    }
  });

  it("uses a text-quote anchor's prefix/suffix to pick the cited occurrence, with the quote trimmed", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "The total was 42 last year.",
      "ch2.xhtml": "This year the total was 42 again.",
    });
    const queries: string[] = [];
    for (const item of fake.book.spine.spineItems) {
      const find = item.find;
      item.find = (query: string) => {
        queries.push(query);
        return find(query);
      };
    }
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.scrollToAnchor({
        kind: "text-quote",
        quote: " the total was 42 ",
        prefix: "This year",
        suffix: "again",
      })).to.be.true;
      expect(fake.displayedCfis.at(-1)).to.equal("epubcfi(/6/2!/4/ch2.xhtml)");
      expect(queries.every((query) => query === "the total was 42")).to.equal(true);
      // Without context the first occurrence still wins.
      expect(await el.scrollToAnchor({ kind: "text-quote", quote: "total was 42" })).to.be.true;
      expect(fake.displayedCfis.at(-1)).to.equal("epubcfi(/6/2!/4/ch1.xhtml)");
    } finally {
      restore();
    }
  });

  it("resolves a text-quote anchor past a spine section that throws, instead of aborting the scan", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "apple",
      "ch2.xhtml": "banana",
    });
    fake.book.spine.spineItems[0]!.find = () => {
      throw new Error("boom");
    };
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.scrollToAnchor({ kind: "text-quote", quote: "banana" }))
        .to.be.true;
    } finally {
      restore();
    }
  });

  it("binds book.load into item.load() and tolerates a nullish item.find() result while scanning for a text-quote", async () => {
    const fake = fakeBookWithLoadBinding();
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
      (
        el as unknown as { anchorRetryIntervalMs: number }
      ).anchorRetryIntervalMs = 5;
      expect(await el.scrollToAnchor({ kind: "text-quote", quote: "anything" }))
        .to.be.false;
      expect(fake.loadArgs.length).to.be.greaterThan(0);
    } finally {
      restore();
    }
  });

  it("resolves a text-quote anchor as not found (instead of throwing) against a loaded book with no spine", async () => {
    const fake = fakeBook(); // no `spine` field at all
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
      (
        el as unknown as { anchorRetryIntervalMs: number }
      ).anchorRetryIntervalMs = 5;
      expect(await el.scrollToAnchor({ kind: "text-quote", quote: "anything" }))
        .to.be.false;
    } finally {
      restore();
    }
  });

  it("declines a text-quote anchor if internal state has no book, defensively (book/rendition normally move in lockstep)", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
      (
        el as unknown as { anchorRetryIntervalMs: number }
      ).anchorRetryIntervalMs = 5;
      (el as unknown as { book: unknown }).book = undefined; // rendition stays set
      expect(await el.scrollToAnchor({ kind: "text-quote", quote: "hello" })).to
        .be.false;
    } finally {
      restore();
    }
  });

  it("repaintHighlights() is a no-op before a book has loaded (defensive guard)", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    expect(() =>
      (el as unknown as { repaintHighlights: () => void }).repaintHighlights()
    ).to.not.throw();
  });

  it("skips a highlight whose anchor is not a cfi when painting", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        { id: "quote-hl", anchor: { kind: "text-quote", quote: "world" } },
        { id: "cfi-hl", anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" } },
      ];
      await el.updateComplete;
      expect(fake.highlightCalls).to.have.lengthOf(1);
      expect(fake.highlightCalls[0]!.cfi).to.equal("epubcfi(/6/6!)");
    } finally {
      restore();
    }
  });

  it("removes a previously-painted highlight before repainting, when highlights change without a reload", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        { id: "h1", anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" } },
      ];
      await el.updateComplete;
      expect(fake.highlightCalls.some((call) => call.cfi === "epubcfi(/6/6!)"))
        .to.be.true;

      // Same live rendition (no reload/reconnect) -- repaintHighlights() must first remove the
      // highlight it painted last time before painting the new set.
      el.highlights = [
        { id: "h2", anchor: { kind: "cfi", cfi: "epubcfi(/6/8!)" } },
      ];
      await el.updateComplete;
      expect(fake.removeCalls).to.include("epubcfi(/6/6!)");
      expect(fake.highlightCalls.some((call) => call.cfi === "epubcfi(/6/8!)"))
        .to.be.true;
    } finally {
      restore();
    }
  });

  it("paints a cfi highlight via rendition.annotations.highlight() and re-applies it after a reconnect remount", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        { id: "h1", anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" } },
      ];
      await el.updateComplete;
      expect(fake.highlightCalls.some((call) => call.cfi === "epubcfi(/6/6!)"))
        .to.be.true;

      fake.highlightCalls.length = 0;
      const otherContainer = document.createElement("div");
      document.body.appendChild(otherContainer);
      otherContainer.appendChild(el); // disconnect + reconnect synchronously, same instance
      await twoFrames();
      expect(fake.highlightCalls.some((call) => call.cfi === "epubcfi(/6/6!)"))
        .to.be.true;
      otherContainer.remove();
    } finally {
      restore();
    }
  });

  it("emits the activated cfi business identity as { highlightId }", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        { id: " citation-1 ", anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" } },
      ];
      await el.updateComplete;

      const activation = oneEvent(el, "lr-highlight-activate");
      fake.highlightCallbacks.get("epubcfi(/6/6!)")?.();

      expect((await activation).detail).to.deep.equal({
        highlightId: "citation-1",
      });
    } finally {
      restore();
    }
  });

  it('ignores a retained highlight callback from a book superseded by src replacement', async () => {
    const callbacks: Array<() => void> = [];
    const books: object[] = [];
    const createBook = () => {
      const rendition = {
        display: () => Promise.resolve(),
        next: () => Promise.resolve(),
        prev: () => Promise.resolve(),
        on: () => {},
        annotations: {
          highlight: (_cfi: string, _data: unknown, callback?: () => void) => {
            if (callback) callbacks.push(callback);
          },
          remove: () => {},
        },
      };
      const book = {
        ready: Promise.resolve(),
        renderTo: () => rendition,
        destroy: () => {},
      };
      books.push(book);
      return book;
    };
    __setEpubJsForTesting((() => createBook()) as never);
    const restore = stubFetch();
    try {
      const el = await fixture<LyraEbookViewer>(html`
        <lr-ebook-viewer src="https://example.test/first.epub"></lr-ebook-viewer>
      `);
      await waitUntil(() => books.length === 1 && (
        el as unknown as { ebookState: { kind: string } }
      ).ebookState.kind === 'ready');
      el.highlights = [{ id: 'saved-highlight', anchor: { kind: 'cfi', cfi: 'epubcfi(/6/6!)' } }];
      await waitUntil(() => callbacks.length === 1);
      const staleCallback = callbacks[0]!;

      el.src = 'https://example.test/second.epub';
      await waitUntil(() => books.length === 2 && (
        el as unknown as { ebookState: { kind: string } }
      ).ebookState.kind === 'ready');
      await waitUntil(() => callbacks.length === 2);
      let activations = 0;
      el.addEventListener('lr-highlight-activate', () => { activations += 1; });

      staleCallback();
      await el.updateComplete;
      expect(activations).to.equal(0);

      const activation = oneEvent(el, 'lr-highlight-activate');
      callbacks[1]!();
      expect((await activation).detail).to.deep.equal({ highlightId: 'saved-highlight' });
      expect(activations).to.equal(1);
    } finally {
      restore();
    }
  });

  it("passes a resolved fill color as the 5th styles arg so tone actually differentiates highlight color", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        {
          id: "h1",
          anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" },
          tone: "success",
        },
        {
          id: "h2",
          anchor: { kind: "cfi", cfi: "epubcfi(/6/8!)" },
          tone: "danger",
        },
      ];
      await el.updateComplete;
      const successCall = fake.highlightCalls.find(
        (call) => call.cfi === "epubcfi(/6/6!)"
      );
      const dangerCall = fake.highlightCalls.find(
        (call) => call.cfi === "epubcfi(/6/8!)"
      );
      expect(successCall?.styles?.['fill']).to.be.a("string").and.not.equal("");
      expect(dangerCall?.styles?.['fill']).to.be.a("string").and.not.equal("");
      expect(successCall?.styles?.['fill']).to.not.equal(dangerCall?.styles?.['fill']);
    } finally {
      restore();
    }
  });

  it("falls back to the light-theme tone fill when the tone token resolves to nothing", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
          style="--lr-color-success-quiet: initial"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        { id: "h1", anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" }, tone: "success" },
      ];
      await el.updateComplete;
      const call = fake.highlightCalls.find((entry) => entry.cfi === "epubcfi(/6/6!)");
      expect(call?.styles?.['fill']).to.equal("#dafbe1");
    } finally {
      restore();
    }
  });

  it("paints the active highlight with a non-color outline and clears it for an unknown id", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        {
          id: "h1",
          anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" },
          tone: "success",
        },
        {
          id: "h2",
          anchor: { kind: "cfi", cfi: "epubcfi(/6/8!)" },
          tone: "danger",
        },
      ];
      el.activeHighlightId = "h2";
      await el.updateComplete;
      const active = fake.highlightCalls
        .filter((call) => call.cfi === "epubcfi(/6/8!)")
        .at(-1)!;
      const inactive = fake.highlightCalls
        .filter((call) => call.cfi === "epubcfi(/6/6!)")
        .at(-1)!;
      expect(active.className).to.contain("lr-ebook-highlight-active");
      expect(active.styles["stroke-width"]).to.equal("3");
      expect(active.styles["stroke-dasharray"]).to.equal("2 1");
      expect(active.styles["stroke"]).to.be.a("string").and.not.equal("");
      expect(inactive.className).not.to.contain("lr-ebook-highlight-active");
      expect(inactive.styles).not.to.have.property("stroke-width");

      el.activeHighlightId = "unknown";
      await el.updateComplete;
      const repainted = fake.highlightCalls
        .filter((call) => call.cfi === "epubcfi(/6/8!)")
        .at(-1)!;
      expect(repainted.className).not.to.contain("lr-ebook-highlight-active");
      expect(repainted.styles).not.to.have.property("stroke-width");
    } finally {
      restore();
    }
  });

  it("bounds cfi painting while retaining the active highlight in the candidate lookahead", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      fake.highlightCalls.length = 0;
      el.highlights = Array.from({ length: 1_001 }, (_unused, index) => ({
        id: `h${index}`,
        anchor: { kind: "cfi" as const, cfi: `epubcfi(/6/${index}!)` },
      }));
      el.activeHighlightId = "h1000";
      await el.updateComplete;

      expect(fake.highlightCalls).to.have.lengthOf(100);
      expect(fake.highlightCalls[0]?.cfi).to.equal("epubcfi(/6/1000!)");
      expect(fake.highlightCalls[0]?.className).to.contain(
        "lr-ebook-highlight-active"
      );
    } finally {
      restore();
    }
  });

  it("uses a forced-colors system stroke for the active highlight", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === "(forced-colors: active)",
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        { id: "h1", anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" } },
      ];
      el.activeHighlightId = "h1";
      await el.updateComplete;
      const active = fake.highlightCalls
        .filter((call) => call.cfi === "epubcfi(/6/6!)")
        .at(-1)!;
      expect(active.styles["stroke"]).to.equal("CanvasText");
      expect(active.styles["stroke-width"]).to.equal("3");
    } finally {
      window.matchMedia = originalMatchMedia;
      restore();
    }
  });

  it("resolves each distinct highlight fill token once per repaint, not once per painted highlight", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    const originalGetComputedStyle = window.getComputedStyle;
    let calls = 0;
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();

      window.getComputedStyle = ((target: Element, pseudo?: string | null) => {
        if (target === el) calls++;
        return originalGetComputedStyle.call(window, target, pseudo ?? undefined);
      }) as typeof window.getComputedStyle;

      // Four paintable highlights sharing only two tones (three 'accent', default when omitted,
      // one 'success'), one of them active -- so the fill space this repaint actually needs is
      // just 3 distinct {token, fallback} pairs: the 'accent' tone, the 'success' tone, and the
      // active highlight's stroke token.
      el.highlights = [
        { id: "h1", anchor: { kind: "cfi", cfi: "epubcfi(/6/2!)" } },
        { id: "h2", anchor: { kind: "cfi", cfi: "epubcfi(/6/4!)" } },
        { id: "h3", anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" }, tone: "success" },
        { id: "h4", anchor: { kind: "cfi", cfi: "epubcfi(/6/8!)" } },
      ];
      el.activeHighlightId = "h4";
      await el.updateComplete;

      expect(
        calls,
        "one getComputedStyle call per distinct {token, fallback} pair this repaint needed, not per painted highlight"
      ).to.equal(3);
    } finally {
      window.getComputedStyle = originalGetComputedStyle;
      restore();
    }
  });

  it("re-resolves highlight and search colors after a scoped theme-token change", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        {
          id: "h1",
          anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" },
          tone: "success",
        },
      ];
      await el.search("world");
      await el.updateComplete;

      const removeCount = fake.removeCalls.length;
      el.style.setProperty("--lr-color-success-quiet", "rgb(1, 2, 3)");
      el.style.setProperty("--lr-color-warning", "rgb(4, 5, 6)");
      await twoFrames();
      const highlight = fake.highlightCalls
        .filter((call) => call.cfi === "epubcfi(/6/6!)")
        .at(-1)!;
      const search = fake.highlightCalls
        .filter((call) => call.className === "lr-ebook-search")
        .at(-1)!;
      expect(highlight.styles['fill']).to.equal("rgb(1, 2, 3)");
      expect(search.styles['fill']).to.equal("rgb(4, 5, 6)");
      expect(fake.removeCalls.length).to.be.greaterThan(removeCount);
    } finally {
      restore();
    }
  });

  it("paints the active search match with a resolved fill color via the 5th styles arg", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      await el.search("world");
      const searchCall = fake.highlightCalls.find(
        (call) => call.className === "lr-ebook-search"
      );
      expect(searchCall?.styles?.['fill']).to.be.a("string").and.not.equal("");
    } finally {
      restore();
    }
  });
});

describe("back-compat", () => {
  it("prev/next/teardown behavior is unchanged with every new prop left unset", async () => {
    const fake = fakeBook();
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const next = el.shadowRoot!.querySelector(
        '[part="next-button"]'
      ) as HTMLButtonElement;
      next.click();
      expect(fake.calls.next).to.equal(1);
      el.remove();
      expect(fake.calls.destroy).to.equal(1);
    } finally {
      restore();
    }
  });
});

it("exposes loading through a busy state owner without a shadow-root live region", async () => {
  const el = await fixture<LyraEbookViewer>(
    html`<lr-ebook-viewer></lr-ebook-viewer>`
  );
  (el as unknown as { ebookState: unknown }).ebookState = { kind: "loading" };
  el.requestUpdate();
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute("aria-busy")).to.equal("true");
  expect(
    base.querySelectorAll('[role="status"], [role="alert"], [aria-live]').length
  ).to.equal(0);
});

// Parity with <lr-docx-viewer>/<lr-notebook-viewer>/<lr-svg-viewer>/<lr-xml-viewer>/<lr-pdf-viewer>,
// which all expose a `max-height` attribute as a declarative alternative to setting their own sizing
// CSS custom property inline.
describe("maxHeight", () => {
  it("defaults to unset, leaving --lr-ebook-viewer-max-height at its stylesheet default", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    expect(el.maxHeight).to.equal("");
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(
      base.style.getPropertyValue("--lr-ebook-viewer-max-height")
    ).to.equal("");
    const mount = el.shadowRoot!.querySelector('[part="mount"]') as HTMLElement;
    expect(getComputedStyle(mount).maxBlockSize).to.equal("none");
  });

  it("reflects the max-height attribute onto --lr-ebook-viewer-max-height, and it reaches the mount area", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer max-height="200px"></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    expect(el.maxHeight).to.equal("200px");
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(
      base.style.getPropertyValue("--lr-ebook-viewer-max-height").trim()
    ).to.equal("200px");
    const mount = el.shadowRoot!.querySelector('[part="mount"]') as HTMLElement;
    expect(getComputedStyle(mount).maxBlockSize).to.equal("200px");
  });

  it("updates --lr-ebook-viewer-max-height live when the maxHeight property changes after first render", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    el.maxHeight = "12rem";
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(
      base.style.getPropertyValue("--lr-ebook-viewer-max-height").trim()
    ).to.equal("12rem");
  });

  it("ignores an invalid maxHeight value, leaving the mount area uncapped", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    el.maxHeight = "not-a-length";
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(
      base.style.getPropertyValue("--lr-ebook-viewer-max-height")
    ).to.equal("");
    const mount = el.shadowRoot!.querySelector('[part="mount"]') as HTMLElement;
    expect(getComputedStyle(mount).maxBlockSize).to.equal("none");
  });

  it("validates maxHeight before assigning the base custom property", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    el.maxHeight = "10rem;position:fixed";
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.style.position).to.equal("");
    expect(
      base.style.getPropertyValue("--lr-ebook-viewer-max-height")
    ).to.equal("");
    el.maxHeight = "calc(10rem + 2px)";
    await el.updateComplete;
    expect(
      base.style.getPropertyValue("--lr-ebook-viewer-max-height").trim()
    ).to.equal("calc(10rem + 2px)");
  });
});

describe("styling", () => {
  it("changes both rendered chapter buttons under real pointer hover", async () => {
    const fake = fakeBook();
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    const el = await fixture<LyraEbookViewer>(html`
      <lr-ebook-viewer
        style="--lr-color-brand-quiet: rgb(1, 2, 3)"
      ></lr-ebook-viewer>
    `);
    try {
      for (const selector of [
        '[part="previous-button"]',
        '[part="next-button"]',
      ]) {
        const button = el.shadowRoot!.querySelector(selector) as HTMLButtonElement;
        expect(button.disabled).to.equal(true);
        button.style.transition = 'none';
        const resting = getComputedStyle(button).backgroundColor;
        await hoverUntilMatched(button, `${selector} never registered :hover`);
        expect(getComputedStyle(button).backgroundColor).to.equal(resting);
      }

      el.src = 'https://example.test/styled.epub';
      for (const selector of ['[part="previous-button"]', '[part="next-button"]']) {
        const button = el.shadowRoot!.querySelector(selector) as HTMLButtonElement;
        await waitUntil(() => !button.disabled);
        el.style.removeProperty('--lr-viewer-pager-button-hover-bg');
        await hoverUntilMatched(button, `${selector} never registered :hover`);
        expect(getComputedStyle(button).backgroundColor).to.equal('rgb(1, 2, 3)');
        el.style.setProperty('--lr-viewer-pager-button-hover-bg', 'rgb(4, 5, 6)');
        expect(getComputedStyle(button).backgroundColor).to.equal('rgb(4, 5, 6)');
      }
    } finally {
      await resetMouse();
      restore();
    }
  });
});

describe("adversarial rendition boundaries", () => {
  it("keeps absent and stale rendition operations as defensive no-ops", async () => {
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
    const current = {
      display: () => Promise.resolve(),
      prev: () => Promise.resolve(),
      next: () => Promise.resolve(),
      on: () => {},
      annotations: { highlight: () => {}, remove: () => {} },
    };
    const stale = { ...current };
    const target = el as unknown as {
      generation: number;
      rendition?: typeof current;
      displayLocation(location: string): void;
      runRenditionNavigation(action: "previous" | "next"): void;
      reportRenditionFailure(error: unknown, rendition: typeof current, generation: number): void;
    };
    target.displayLocation("epubcfi(/6/2!)");
    target.runRenditionNavigation("previous");
    target.rendition = current;
    target.reportRenditionFailure(new Error("stale peer"), stale, target.generation);
    target.reportRenditionFailure(new Error("stale generation"), current, target.generation - 1);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.be.true;
  });

  it("emits a search reset from teardown only when connected state actually changed", async () => {
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
    const target = el as unknown as { searchQuery: string; teardown(): void };
    let changes = 0;
    el.addEventListener("lr-search-change", () => { changes++; });
    target.teardown();
    expect(changes).to.equal(0);
    target.searchQuery = "active";
    target.teardown();
    expect(changes).to.equal(1);
  });

  it("drops a TOC whose book identity changes while readiness is pending", async () => {
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
    const ready = deferred<void>();
    const first = {
      ready: ready.promise,
      getNavigation: () => ({ toc: [{ label: "stale", href: "stale.xhtml" }] }),
      destroy: () => {},
    };
    const target = el as unknown as { book?: typeof first };
    target.book = first;
    const toc = el.getToc();
    target.book = undefined;
    ready.resolve();
    expect(await toc).to.deep.equal([]);
  });

  it("uses the rect's left/top aliases with a minimal Window-shaped peer seam", async () => {
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
    const translated = (el as unknown as {
      translateSelectionRects(rects: readonly unknown[], sourceWindow?: Window): Array<{ x: number; y: number }>;
    }).translateSelectionRects([{
      left: 7, top: 9, width: 3, height: 4, right: 10, bottom: 13,
    }], {} as Window);
    expect(translated[0]).to.deep.include({ x: 7, y: 9 });
    expect((el as unknown as {
      translateSelectionRects(rects: readonly unknown[], sourceWindow?: Window): unknown[];
    }).translateSelectionRects([], undefined)).to.deep.equal([]);
  });

  it("destroys a book superseded while its initial display is still pending", async () => {
    const display = deferred<void>();
    let displayCalls = 0;
    let destroyCalls = 0;
    const rendition = {
      display: () => {
        displayCalls++;
        return display.promise;
      },
      next: () => Promise.resolve(),
      prev: () => Promise.resolve(),
      on: () => {},
      annotations: { highlight: () => {}, remove: () => {} },
    };
    const book = {
      ready: Promise.resolve(),
      renderTo: () => rendition,
      destroy: () => { destroyCalls++; },
    };
    __setEpubJsForTesting((() => book) as never);
    const restore = stubFetch();
    try {
      const el = await fixture<LyraEbookViewer>(html`
        <lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>
      `);
      await waitUntil(() => displayCalls === 1);
      el.src = "";
      await (el as unknown as { load(): Promise<void> }).load();
      display.resolve();
      await waitUntil(() => destroyCalls === 1);
    } finally {
      restore();
    }
  });

  it("contains synchronous display, previous, next, and annotation failures", async () => {
    const el = await fixture<LyraEbookViewer>(html`
      <lr-ebook-viewer
        .strings=${{ ebookViewerLoadError: "Localized synchronous failure." }}
      ></lr-ebook-viewer>
    `);
    let errors = 0;
    el.addEventListener("lr-render-error", () => { errors++; });
    const rendition = {
      display: () => { throw new Error("display threw"); },
      prev: () => { throw new Error("previous threw"); },
      next: () => { throw new Error("next threw"); },
      on: () => {},
      annotations: {
        remove: () => { throw new Error("annotation threw"); },
        highlight: () => {},
      },
    };
    const target = el as unknown as {
      rendition: typeof rendition;
      paintedHighlightCfis: string[];
      displayLocation(location: string): void;
      runRenditionNavigation(action: "previous" | "next"): void;
      repaintAnnotations(): void;
    };
    target.rendition = rendition;
    target.displayLocation("epubcfi(/6/2!)");
    target.runRenditionNavigation("previous");
    target.runRenditionNavigation("next");
    target.paintedHighlightCfis = ["epubcfi(/6/4!)"];
    target.repaintAnnotations();

    expect(errors).to.equal(1);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent)
      .to.equal("Localized synchronous failure.");
  });

  it("rejects a selection frame that is not an HTML element", async () => {
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
    const sourceWindow = {
      frameElement: document.createElementNS("http://www.w3.org/2000/svg", "svg"),
    } as unknown as Window;
    const translated = (el as unknown as {
      translateSelectionRects(rects: readonly unknown[], sourceWindow?: Window): unknown[];
    }).translateSelectionRects([{
      x: 1, y: 2, width: 3, height: 4,
      top: 2, right: 4, bottom: 6, left: 1,
    }], sourceWindow);
    expect(translated).to.deep.equal([]);
  });

  it("bounds peer search work before retaining attacker-sized CFI fields", async () => {
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
    const annotations = { highlight: () => {}, remove: () => {} };
    const rendition = {
      display: () => Promise.resolve(),
      prev: () => Promise.resolve(),
      next: () => Promise.resolve(),
      on: () => {},
      annotations,
    };
    let results: unknown[] = [];
    const item = {
      load: () => Promise.resolve(),
      unload: () => {},
      find: () => results,
    };
    const book = { spine: { spineItems: [item] }, destroy: () => {} };
    const target = el as unknown as { book: typeof book; rendition: typeof rendition };
    target.book = book;
    target.rendition = rendition;

    results = [
      { cfi: "c".repeat(3_999_997), excerpt: "" },
      { cfi: "unreachable", excerpt: "" },
    ];
    expect(await el.search("needle")).to.equal(1);

    results = [{ cfi: "c".repeat(4_000_000), excerpt: "" }];
    expect(await el.search("needle")).to.equal(0);

    results = [{ cfi: "c".repeat(3_999_997), excerpt: "" }];
    book.spine.spineItems.push({
      load: () => Promise.resolve(),
      unload: () => {},
      find: () => [],
    });
    expect(await el.search("needle")).to.equal(1);
  });

  it('skips an over-budget CFI before trimming it and retains its valid sibling inexactly', async () => {
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
    const annotations = { highlight: () => {}, remove: () => {} };
    const rendition = {
      display: () => Promise.resolve(),
      prev: () => Promise.resolve(),
      next: () => Promise.resolve(),
      on: () => {},
      annotations,
    };
    const validCfi = 'epubcfi(/6/valid-sibling)';
    const item = {
      load: () => Promise.resolve(),
      unload: () => {},
      find: () => [
        { cfi: 'c'.repeat(VIEWER_SEARCH_WORK_LIMIT + 1), excerpt: '' },
        { cfi: validCfi, excerpt: 'valid sibling' },
      ],
    };
    const book = { spine: { spineItems: [item] }, destroy: () => {} };
    const target = el as unknown as {
      book: typeof book;
      rendition: typeof rendition;
      findTextQuoteCfi(anchor: { quote: string }): Promise<string | null>;
    };
    target.book = book;
    target.rendition = rendition;
    const originalTrim = String.prototype.trim;
    let oversizedTrimCalls = 0;
    String.prototype.trim = function(this: string): string {
      if (this.length > VIEWER_SEARCH_WORK_LIMIT) {
        oversizedTrimCalls += 1;
        throw new Error('an over-budget CFI must not be trimmed');
      }
      return originalTrim.call(this);
    };
    try {
      const changed = oneEvent(el, 'lr-search-change');
      expect(await el.search('needle')).to.equal(1);
      expect((await changed).detail).to.deep.include({ matchCount: 1, matchCountExact: false });
      expect(await target.findTextQuoteCfi({ quote: 'needle' })).to.equal(validCfi);
      expect(oversizedTrimCalls).to.equal(0);
    } finally {
      String.prototype.trim = originalTrim;
    }
  });
});


describe('ebook search aggregation ceilings', () => {
  it('caps the aggregate across separately valid sections and unloads inspected sections', async () => {
    const fake = fakeBookWithFeatures({ first: 'needle', second: 'needle' });
    let unloads = 0;
    for (const [section, item] of fake.book.spine.spineItems.entries()) {
      item.find = () => Array.from({ length: 6_000 }, (_, index) => ({
        cfi: `epubcfi(/6/${section + 2}!/4/${index})`, excerpt: 'needle',
      }));
      item.unload = () => { unloads++; };
    }
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
      await waitUntil(() => (el as unknown as { book?: unknown }).book !== undefined);
      let detail: { matchCountExact: boolean } | undefined;
      el.addEventListener('lr-search-change', (event) => { detail = event.detail; });
      expect(await el.search('needle')).to.equal(10_000);
      expect(detail?.matchCountExact).to.equal(false);
      expect(unloads).to.equal(2);
    } finally { restore(); }
  });

  it('returns an empty TOC when a formerly ready book rejects readiness during reload', async () => {
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
    (el as unknown as { book?: unknown }).book = {
      ready: Promise.reject(new Error('book reload failed')),
      getNavigation: () => { throw new Error('navigation must not be read before ready'); },
    };
    expect(await el.getToc()).to.deep.equal([]);
  });
});


it('marks search counts inexact when inspecting results leaves no budget to retain a match', async () => {
  const fake = fakeBookWithFeatures({ first: 'needle' });
  const cfi = 'epubcfi(/6/2!/4/2)';
  fake.book.spine.spineItems[0]!.find = () => [{
    cfi, excerpt: 'x'.repeat(4_000_000 - 1 - cfi.length),
  }];
  __setEpubJsForTesting(fake.factory as never);
  const restore = stubFetch();
  try {
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
    await waitUntil(() => (el as unknown as { book?: unknown }).book !== undefined);
    let exact: boolean | undefined;
    el.addEventListener('lr-search-change', (event) => { exact = event.detail.matchCountExact; });
    expect(await el.search('needle')).to.equal(0);
    expect(exact).to.equal(false);
  } finally { restore(); }
});

describe("DOM moves", () => {
  it("keeps the open book across a state-preserving moveBefore(), which keeps chapter iframes alive", async function () {
    if (!("moveBefore" in Element.prototype)) this.skip();
    const fake = fakeBook();
    let opened = 0;
    __setEpubJsForTesting((() => {
      opened++;
      return fake.book;
    }) as never);
    const restore = stubFetch();
    const host = document.createElement("div");
    document.body.append(host);
    try {
      const el = (await fixture(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`)) as LyraEbookViewer;
      await waitUntil(() => opened === 1);
      await twoFrames();
      (host as unknown as { moveBefore(node: Node, child: Node | null): void }).moveBefore(el, null);
      await twoFrames();
      expect(fake.calls.destroy).to.equal(0);
      expect(opened).to.equal(1);
    } finally {
      host.remove();
      restore();
    }
  });
});

describe("element entry registration", () => {
  it("registers the EPUB document kind for <lr-document-viewer>, like the other viewer element entries", async () => {
    const { findDocumentRenderer, loadDocumentRenderer } = await import("../document-viewer/registry.js");
    const file = { name: "a.epub", mimeType: "application/epub+zip", src: "https://example.test/a.epub" };
    const definition = findDocumentRenderer(file);
    expect(definition?.capabilities?.anchors).to.deep.equal(["cfi", "text-quote"]);
    const resolved = await loadDocumentRenderer(definition!);
    expect(typeof resolved.render).to.equal("function");
  });
});

describe("loading treatment", () => {
  it("shows the shared viewer loading treatment while a book loads", async () => {
    const el = (await fixture(html`<lr-ebook-viewer></lr-ebook-viewer>`)) as LyraEbookViewer;
    (el as unknown as { ebookState: unknown }).ebookState = { kind: "loading" };
    await el.updateComplete;
    const spinner = el.shadowRoot!.querySelector('[part="spinner"]');
    expect(spinner?.classList.contains("viewer-loading")).to.equal(true);
    expect(spinner?.querySelector(".viewer-loading-label")?.textContent).to.equal("Loading document…");
  });
});


it('recovers from a synchronous optional-peer display exception using a fresh book', async () => {
  const failed = fakeBook();
  failed.book.renderTo().display = () => { throw new Error('untrusted synchronous display detail'); };
  __setEpubJsForTesting(() => ({ ...failed.book, load: async () => undefined }));
  const restore = stubFetch();
  try {
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer .strings=${{ ebookViewerLoadError: 'Book could not render' }}></lr-ebook-viewer>`);
    const error = oneEvent(el, 'lr-render-error');
    el.src = 'https://example.test/failed-book.epub';
    await error;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('Book could not render');
    expect(el.shadowRoot!.textContent?.includes('untrusted synchronous display detail')).to.equal(false);
    const fresh = fakeBook();
    __setEpubJsForTesting(() => ({ ...fresh.book, load: async () => undefined }));
    el.src = 'https://example.test/fresh-book.epub';
    await waitUntil(() => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')?.disabled === false);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!.click();
    await waitUntil(() => fresh.calls.next === 1);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  } finally { restore(); __setEpubJsForTesting(undefined); }
});

it('contains a revoked peer navigation array while keeping the actual rendition usable', async () => {
  const fake = fakeBook();
  const toc = Proxy.revocable([{ href: 'chapter.xhtml', label: 'Chapter' }], {});
  toc.revoke();
  __setEpubJsForTesting(() => ({ ...fake.book, load: async () => undefined, navigation: { toc: toc.proxy } }));
  const restore = stubFetch();
  try {
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
    el.src = 'https://example.test/revoked-navigation.epub';
    await waitUntil(() => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')?.disabled === false);
    expect(await el.getToc()).to.deep.equal([]);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!.click();
    await waitUntil(() => fake.calls.next === 1);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  } finally { restore(); __setEpubJsForTesting(undefined); }
});

it('installs chapter network policy in a genuine headless XHTML chapter through the peer content hook', async () => {
  const fake = fakeBook();
  let contentHook: ((chapter: Document) => void) | undefined;
  const chapter = document.implementation.createDocument('http://www.w3.org/1999/xhtml', 'html');
  const body = chapter.createElementNS('http://www.w3.org/1999/xhtml', 'body');
  chapter.documentElement.append(body);
  const hint = chapter.createElementNS('http://www.w3.org/1999/xhtml', 'link');
  hint.setAttribute('rel', 'preconnect');
  hint.setAttribute('href', 'https://example.test/');
  body.append(hint);
  const book = { ...fake.book, load: async () => undefined, spine: { spineItems: [], hooks: { content: {
    register(hook: (chapter: Document) => void) { contentHook = hook; },
  } } } };
  book.renderTo = () => {
    if (!contentHook) throw new Error('Expected the peer content hook before rendition creation');
    contentHook(chapter);
    return fake.book.renderTo();
  };
  __setEpubJsForTesting(() => book);
  const restore = stubFetch();
  try {
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
    el.src = 'https://example.test/headless-chapter.epub';
    await waitUntil(() => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')?.disabled === false);
    const head = chapter.querySelector('head');
    expect(head?.namespaceURI).to.equal('http://www.w3.org/1999/xhtml');
    expect(chapter.documentElement.firstElementChild === head).to.equal(true);
    expect(head?.firstElementChild?.getAttribute('http-equiv')).to.equal('Content-Security-Policy');
    expect(head?.firstElementChild?.getAttribute('content')).to.include("default-src 'none'");
    expect(chapter.querySelector('link[rel="preconnect"]') === null).to.equal(true);
    expect(fake.calls.destroy).to.equal(0);
  } finally { restore(); __setEpubJsForTesting(undefined); }
});

describe('lr-ebook-viewer remediation', () => {
  it('clears the previous book location when src changes, but keeps one assigned with the new src', async () => {
    const fake = fakeBookWithFeatures({ 'ch1.xhtml': 'hello world' });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer src="https://example.test/a.epub"></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      fake.relocate({ start: { cfi: 'epubcfi(/6/2!/4/2)', href: 'ch1.xhtml' } });
      expect(el.location).to.equal('epubcfi(/6/2!/4/2)');
      await el.updateComplete;
      el.src = 'https://example.test/b.epub';
      await el.updateComplete;
      expect(el.location).to.equal('');
      el.location = 'epubcfi(/6/4)';
      el.src = 'https://example.test/c.epub';
      await el.updateComplete;
      expect(el.location).to.equal('epubcfi(/6/4)');
    } finally {
      restore();
    }
  });

  it('titles the chapter iframes epub.js creates', async () => {
    const fake = fakeBookWithFeatures({ 'ch1.xhtml': 'hello world' });
    const renderTo = fake.book.renderTo;
    (fake.book as { renderTo: (mount: HTMLElement) => unknown }).renderTo = (mount: HTMLElement) => {
      mount.append(document.createElement('iframe'));
      return renderTo();
    };
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer name="My book" src="https://example.test/book.epub"></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const frame = el.shadowRoot!.querySelector('[part="mount"] iframe')!;
      expect(frame.getAttribute('title')).to.equal('My book');
    } finally {
      restore();
    }
  });

  it('gives the reading area the height of a definite-height host', async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer style="display: block; block-size: 600px"></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    const mount = el.shadowRoot!.querySelector<HTMLElement>('[part="mount"]')!;
    expect(mount.getBoundingClientRect().height).to.be.greaterThan(400);
  });

  it('names the reading region with the default for a whitespace-only name', async () => {
    const el = (await fixture(html`<lr-ebook-viewer name="   "></lr-ebook-viewer>`)) as LyraEbookViewer;
    const label = el.shadowRoot!.querySelector('[part="mount"]')!.getAttribute('aria-label');
    expect(label?.trim().length ?? 0).to.be.greaterThan(0);
  });

  it('paints cfi highlights with the public component fill token', async () => {
    const fake = fakeBookWithFeatures({ 'ch1.xhtml': 'hello world' });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          style="--lr-ebook-viewer-highlight-accent-bg: rgb(1, 2, 3)"
          src="https://example.test/book.epub"
          .highlights=${[{ id: 'h', anchor: { kind: 'cfi', cfi: 'epubcfi(/6/2)' } }]}
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      await el.updateComplete;
      expect(fake.highlightCalls.at(-1)?.styles['fill']).to.equal('rgb(1, 2, 3)');
    } finally {
      restore();
    }
  });

  it('rejects EPUB package metadata declaring a DOCTYPE before invoking DOMParser', async () => {
    const nameBytes = new TextEncoder().encode('META-INF/container.xml');
    const dataBytes = new TextEncoder().encode('<?xml version="1.0"?><!DOCTYPE container [<!ENTITY x "a">]><container/>');
    const localLen = 30 + nameBytes.length + dataBytes.length;
    const centralLen = 46 + nameBytes.length;
    const zip = new Uint8Array(localLen + centralLen + 22);
    const view = new DataView(zip.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint32(18, dataBytes.length, true);
    view.setUint32(22, dataBytes.length, true);
    view.setUint16(26, nameBytes.length, true);
    zip.set(nameBytes, 30);
    zip.set(dataBytes, 30 + nameBytes.length);
    view.setUint32(localLen, 0x02014b50, true);
    view.setUint16(localLen + 4, 20, true);
    view.setUint16(localLen + 6, 20, true);
    view.setUint32(localLen + 20, dataBytes.length, true);
    view.setUint32(localLen + 24, dataBytes.length, true);
    view.setUint16(localLen + 28, nameBytes.length, true);
    zip.set(nameBytes, localLen + 46);
    const eocd = localLen + centralLen;
    view.setUint32(eocd, 0x06054b50, true);
    view.setUint16(eocd + 8, 1, true);
    view.setUint16(eocd + 10, 1, true);
    view.setUint32(eocd + 12, centralLen, true);
    view.setUint32(eocd + 16, localLen, true);

    let parsed = false;
    const original = globalThis.DOMParser;
    globalThis.DOMParser = class extends original {
      override parseFromString(source: string, type: DOMParserSupportedType): Document {
        parsed = true;
        return super.parseFromString(source, type);
      }
    };
    let rejected: unknown;
    try {
      await assertEpubArchiveWithinLimits(zip.buffer);
    } catch (error) {
      rejected = error;
    } finally {
      globalThis.DOMParser = original;
    }
    expect(rejected).to.be.instanceOf(LyraResourceLimitError);
    expect(parsed).to.equal(false);
  });
});
