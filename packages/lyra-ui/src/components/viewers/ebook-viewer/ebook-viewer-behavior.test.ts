import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-ebook-viewer.js';
import { __setEpubJsForTesting } from './ebook-loader.js';
import type { LyraEbookViewer } from '../../lr-ebook-viewer.js';
import { DEFAULT_MAX_RESOURCE_BYTES } from '../../../internal/resource-loader.js';
import { TEXT_QUOTE_LIMITS, TEXT_SELECTION_RECT_LIMIT } from '../../../internal/text-selection.js';
import '../../../translations/ar.js';
import '../../../translations/fr.js';
import { response, fakeBook, stubFetch, fakeBookWithFeatures } from '../../../../test/ebook-viewer-fixtures.js';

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
