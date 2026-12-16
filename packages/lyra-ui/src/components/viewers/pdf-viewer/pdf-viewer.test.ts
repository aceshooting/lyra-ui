import { twoFrames } from '../../../../test/frames.js';
import {
  aTimeout,
  expect,
  fixture,
  html,
  oneEvent,
  waitUntil,
} from "@open-wc/testing";
import "../../lr-pdf-viewer.js";
import "../../lr-virtual-list.js";
import "../../lr-page-rail.js";
import {
  findDocumentRenderer,
  loadDocumentRenderer,
} from "../document-viewer/registry.js";
import type { LyraPageRail } from "../../lr-page-rail.js";
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import type { LyraPdfViewer } from "../../lr-pdf-viewer.js";
import { TEXT_QUOTE_LIMITS } from "../../../internal/text-quote.js";
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sendKeys } from '@web/test-runner-commands';
import { announcementTexts } from '../../../../test/graph-test-support.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';

// These fixtures test locale-sensitive search, not missing translations. Supply their UI
// messages explicitly so strict-console checks do not interrupt an asynchronous render.
for (const locale of ['el', 'lt', 'zz', 'fr']) {
  registerLyraLocale(locale, LYRA_DEFAULT_STRINGS);
}

function response(ok = true): Response {
  return {
    ok,
    status: ok ? 200 : 404,
    statusText: ok ? "OK" : "Not Found",
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
  } as Response;
}

function stubFetch(): () => void {
  const original = window.fetch;
  window.fetch = (() => Promise.resolve(response())) as typeof window.fetch;
  return () => {
    window.fetch = original;
  };
}

const PAGE_TEXTS: Record<number, string> = {
  1: "Overall revenue grew 12% year over year, driven by strong demand.",
  2: "This page has entirely unrelated content about operating costs.",
  3: "A closing summary page with nothing quotable in it.",
};

// `textContentSource` is opaque as far as pdf-viewer.class.ts is concerned -- it's only ever handed
// straight through to `new pdfjsLib.TextLayer({ textContentSource, ... })` -- so the fake tags it with
// the source page number instead of a real ReadableStream. That lets `FakeTextLayer.render()` read the
// page number directly off its own constructor options. A shared `static currentPage` set by a
// wrapping `getPage()` was tried first, but it races: `getPageText()` (used by the text-quote anchor
// scan) also calls `doc.getPage()` for pages it never renders, so a concurrent scan could overwrite the
// static between a real page's `getPage()` call and its `TextLayer.render()` actually running.
class FakeTextLayer {
  static lastContainer: HTMLElement | null = null;
  constructor(
    private options: {
      container: HTMLElement;
      textContentSource?: unknown;
    }
  ) {
    FakeTextLayer.lastContainer = options.container;
  }
  async render(): Promise<void> {
    const chunks: string[] = [];
    const source = this.options.textContentSource;
    if (source && typeof source === 'object' && 'getReader' in source && typeof source.getReader === 'function') {
      const reader = (source as ReadableStream<unknown>).getReader();
      for (;;) {
        const result = await reader.read();
        if (result.done) break;
        const value = result.value as { items?: Array<{ str?: unknown; hasEOL?: unknown }> };
        for (const item of value.items ?? []) {
          if (typeof item.str === 'string') chunks.push(item.str);
          chunks.push(item.hasEOL === true ? '\n' : ' ');
        }
      }
    }
    const text = chunks.join('').trim();
    const doc = this.options.container.ownerDocument;
    for (const word of text.split(" ")) {
      const span = doc.createElement("span");
      span.textContent = word;
      this.options.container.appendChild(span);
      this.options.container.appendChild(doc.createTextNode(" "));
    }
  }
  cancel(): void {}
}

function fakeTextContentStream(
  items: readonly { str?: string; hasEOL?: boolean; fontName?: string }[],
): ReadableStream<unknown> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue({ items, styles: {}, lang: 'en' });
      controller.close();
    },
  });
}

function fakePage(pageNumber: number) {
  const items = (PAGE_TEXTS[pageNumber] ?? '')
    .split(' ')
    .map((str) => ({ str, hasEOL: false }));
  return {
    pageNumber,
    getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({
      width: 200 * scale,
      height: 300 * scale,
      scale,
    }),
    render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
    streamTextContent: () => fakeTextContentStream(items),
    getTextContent: () =>
      Promise.resolve({
        items,
      }),
  };
}

function fakeDocument(numPages: number) {
  return {
    numPages,
    getPage: (pageNumber: number) => Promise.resolve(fakePage(pageNumber)),
  };
}

function installFakeLoader(
  el: LyraPdfViewer,
  doc: ReturnType<typeof fakeDocument> | null,
  reject = false
): void {
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
    Promise.resolve({
      getDocument: () => ({
        promise: reject
          ? Promise.reject(new Error("bad PDF"))
          : Promise.resolve(doc),
      }),
      GlobalWorkerOptions: { workerSrc: "" },
      TextLayer: FakeTextLayer,
    });
}

async function waitFor(el: LyraPdfViewer, selector: string): Promise<void> {
  await waitUntil(() => el.shadowRoot!.querySelector(selector) !== null);
  await el.updateComplete;
}

// `[part="page"]`/`[part="text-layer"]` render inside `<lr-virtual-list>`'s own nested shadow root
// (see the pre-existing "virtualizes pages" test above) -- painted search marks live there too, not
// directly in `el.shadowRoot`.
function listShadowRoot(el: LyraPdfViewer): ShadowRoot {
  return el.shadowRoot!.querySelector("lr-virtual-list")!.shadowRoot!;
}

function fakeDocumentWithText(
  pages: string[],
  outline: unknown[] | null = null
) {
  return {
    numPages: pages.length,
    getPage: (pageNumber: number) => {
      const items = (pages[pageNumber - 1] ?? '').split(' ').map(str => ({ str, hasEOL: false }));
      return Promise.resolve({
        ...fakePage(pageNumber),
        streamTextContent: () => fakeTextContentStream(items),
        getTextContent: () => Promise.resolve({ items }),
      });
    },
    getOutline: () => Promise.resolve(outline),
    getDestination: (name: string) =>
      Promise.resolve([{ num: Number(name.replace("dest", "")), gen: 0 }]),
    getPageIndex: (ref: { num: number }) => Promise.resolve(ref.num),
  };
}

/** A promise plus its externally-callable resolve/reject, for precisely timing a stale in-flight
 *  `load()` against a later superseding `src` change. */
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

/** Waits two animation frames -- enough for `<lr-virtual-list>`'s own rAF-coalesced scroll handler
 *  to have run (mirrors the identical helper in virtual-list.test.ts). */

describe("lr-pdf-viewer", () => {
  it('gives PDF.js private bytes and restores the latest URL when local data is cleared', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const original = window.fetch;
    const paths: string[] = [];
    const parsed: number[] = [];
    const bytes = Uint8Array.of(42);
    window.fetch = url => {
      paths.push(String(url));
      return Promise.resolve(new Response(Uint8Array.of(7)));
    };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
      getDocument: ({ data }: { data: ArrayBuffer }) => {
        parsed.push(new Uint8Array(structuredClone(data, { transfer: [data] }))[0]!);
        return { promise: Promise.resolve(fakeDocument(1)) };
      },
    });
    try {
      const first = oneEvent(el, 'lr-load');
      el.src = '/fallback.pdf';
      el.data = bytes.buffer;
      await first;
      expect(bytes[0]).to.equal(42);
      el.src = '/latest.pdf';
      await el.updateComplete;
      expect(paths).to.deep.equal([]);
      const second = oneEvent(el, 'lr-load');
      el.data = null;
      await second;
      expect(paths.map(url => new URL(url).pathname)).to.deep.equal(['/latest.pdf']);
      expect(parsed).to.deep.equal([42, 7]);
    } finally {
      window.fetch = original;
    }
  });

  it("positions each page's highlight layer without inline style attribute writes (style-src CSP)", async () => {
    let el!: LyraPdfViewer;
    let restore = (): void => {};
    try {
      const writes = await recordInlineStyleWrites(async () => {
        el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
        installFakeLoader(el, fakeDocument(1));
        restore = stubFetch();
        el.src = "https://example.test/report.pdf";
        await waitFor(el, '[part="toolbar"]');
        await waitUntil(() => listShadowRoot(el).querySelector("lr-highlight-layer") !== null);
      });
      expect(writes).to.deep.equal([]);
      const layer = listShadowRoot(el).querySelector<HTMLElement>("lr-highlight-layer")!;
      expect(layer.style.position).to.equal("absolute");
      expect(layer.style.getPropertyValue("inset-block-start")).to.equal("var(--lr-space-m)");
      expect(layer.style.getPropertyValue("inset-inline-start")).to.equal("50%");
      expect(layer.style.transform).to.equal("translateX(var(--_lr-pdf-viewer-highlight-shift, -50%))");
    } finally {
      restore();
    }
  });
  it('starts only the replacement transport after its loading notification changes src', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(2));
    const original = window.fetch;
    const paths: string[] = [];
    window.fetch = url => {
      paths.push(new URL(String(url)).pathname);
      return Promise.resolve(response());
    };
    try {
      el.addEventListener('lr-page-viewer-state-change', event => {
        if (event.detail.snapshot.status === 'loading' && el.src === '/first') el.src = '/second';
      });
      const loaded = oneEvent(el, 'lr-load');
      el.src = '/first';
      await loaded;
      expect(paths).to.deep.equal(['/second']);
    } finally { window.fetch = original; }
  });

  for (const action of ['remove', 'replace']) {
    it(`suppresses the retired load after a ready listener chooses to ${action} the viewer source`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      installFakeLoader(el, fakeDocument(2));
      const restore = stubFetch();
      let ready = false, loaded = 0;
      try {
        el.addEventListener('lr-page-viewer-state-change', event => {
          if (event.detail.snapshot.status !== 'ready') return;
          ready = true;
          if (action === 'remove') el.remove();
          else el.src = '';
        });
        el.addEventListener('lr-load', () => { loaded++; });
        el.src = '/presentation';
        await waitUntil(() => ready);
        expect(loaded).to.equal(0);
      } finally { restore(); }
    });
  }

  it("defaults to an empty document, page one, and 100% zoom", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    expect(el.src).to.equal("");
    expect(el.name).to.equal("");
    expect(el.page).to.equal(1);
    expect(el.zoom).to.equal(1);
    expect(el.shadowRoot!.querySelector(".empty-note")).to.exist;
  });

  it("shows the shared viewer loading treatment, outside the viewer live-region contract", async () => {
    const el = await fixture<LyraPdfViewer>(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    );
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-busy")
    ).to.equal("false");
    (el as unknown as { loadState: unknown }).loadState = { kind: "loading" };
    el.requestUpdate();
    await el.updateComplete;
    const spinner = el.shadowRoot!.querySelector('[part="spinner"]');
    expect(spinner?.classList.contains("viewer-loading")).to.equal(true);
    expect(spinner?.querySelector(".viewer-loading-label")?.textContent).to.equal("Loading document…");
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-busy")
    ).to.equal("true");
    expect(el.shadowRoot!.querySelectorAll("lr-skeleton").length).to.equal(0);
    expect(
      el.shadowRoot!.querySelectorAll(
        '[role="status"], [role="alert"], [aria-live]'
      ).length
    ).to.equal(0);
  });

  it("loads PDF bytes and renders toolbar and virtual list", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(el.shadowRoot!.querySelector("lr-virtual-list")).to.exist;
      expect(
        el.shadowRoot!.querySelector('[part="page-indicator"]')!.textContent
      ).to.equal("Page 1 of 3");
    } finally {
      restore();
    }
  });

  it("publishes a readonly correlated snapshot for loading, ready, page changes, and same-count reloads", async () => {
    const el = await fixture<LyraPdfViewer>(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    );
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    const snapshots: LyraPdfViewer["pageViewerSnapshot"][] = [];
    el.addEventListener("lr-page-viewer-state-change", (event) =>
      snapshots.push(event.detail.snapshot)
    );
    try {
      el.src = "https://example.test/first.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(snapshots.map((snapshot) => snapshot.status)).to.include.members([
        "loading",
        "ready",
      ]);
      const firstReady = snapshots.find(
        (snapshot) => snapshot.status === "ready"
      )!;
      expect(firstReady).to.deep.include({ page: 1, pageCount: 3 });
      expect(Object.isFrozen(firstReady)).to.be.true;
      expect(el.pageViewerSnapshot).to.equal(firstReady);

      el.page = 2;
      await el.updateComplete;
      expect(el.pageViewerSnapshot).to.deep.include({
        identity: firstReady.identity,
        status: "ready",
        page: 2,
        pageCount: 3,
      });

      el.src = "https://example.test/second.pdf";
      await waitUntil(
        () =>
          el.pageViewerSnapshot.status === "ready" &&
          el.pageViewerSnapshot.identity !== firstReady.identity
      );
      expect(el.pageViewerSnapshot.pageCount).to.equal(3);
      expect(el.pageViewerSnapshot.page).to.equal(1);
    } finally {
      restore();
    }
  });

  it('does not throw when pageViewerSnapshot is bound as a lit-html property, e.g. `.pageViewerSnapshot=${x}`', async () => {
    const baseline = (await fixture(html`<lr-pdf-viewer></lr-pdf-viewer>`)) as LyraPdfViewer;
    const el = (await fixture(
      html`<lr-pdf-viewer .pageViewerSnapshot=${{ identity: 99, status: 'ready', page: 5, pageCount: 5 }}></lr-pdf-viewer>`,
    )) as LyraPdfViewer;
    // The assignment is inert -- pageViewerSnapshot stays live-derived, matching an unbound instance.
    expect(el.pageViewerSnapshot).to.deep.equal(baseline.pageViewerSnapshot);
  });

  it("exposes the toolbar nav/zoom buttons as individually themeable parts (regression)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(el.shadowRoot!.querySelector('[part="previous-button"]')).to.exist;
      expect(el.shadowRoot!.querySelector('[part="next-button"]')).to.exist;
      expect(el.shadowRoot!.querySelector('[part="zoom-out-button"]')).to.exist;
      expect(el.shadowRoot!.querySelector('[part="zoom-in-button"]')).to.exist;
    } finally {
      restore();
    }
  });

  it('cancels the unread body of a non-ok response', async () => {
    const el = (await fixture(html`<lr-pdf-viewer></lr-pdf-viewer>`)) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({ cancel() { cancelled = true; } });
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(new Response(body, { status: 500 }))) as typeof window.fetch;
    try {
      const event = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/broken.pdf';
      await event;
      await waitUntil(() => cancelled, 'response body was not cancelled');
      expect(cancelled).to.equal(true);
    } finally {
      window.fetch = original;
    }
  });

  it("emits render errors for failed fetches", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const original = window.fetch;
    window.fetch = (() =>
      Promise.resolve(response(false))) as typeof window.fetch;
    try {
      const eventPromise = oneEvent(el, "lr-render-error");
      el.src = "https://example.test/missing.pdf";
      const event = await eventPromise;
      expect(event.detail.error).to.exist;
      await waitFor(el, '[part="error"]');
      expect(
        el.shadowRoot!.querySelector('[part="error"]')!.textContent
      ).to.contain("Failed to load document.");
    } finally {
      window.fetch = original;
    }
  });

  it("shows the localized missing-library error", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer
        .strings=${{ pdfViewerMissingLibrary: "Bibliothèque manquante." }}
      ></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () => Promise.resolve(null);
    const restore = stubFetch();
    try {
      const eventPromise = oneEvent(el, "lr-render-error");
      el.src = "https://example.test/report.pdf";
      expect((await eventPromise).detail.error).to.exist;
      await waitFor(el, '[part="error"]');
      expect(
        el.shadowRoot!.querySelector('[part="error"]')!.textContent
      ).to.equal("Bibliothèque manquante.");
    } finally {
      restore();
    }
  });

  it("handles corrupt documents", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, null, true);
    const restore = stubFetch();
    try {
      const eventPromise = oneEvent(el, "lr-render-error");
      el.src = "https://example.test/corrupt.pdf";
      await eventPromise;
      await waitFor(el, '[part="error"]');
    } finally {
      restore();
    }
  });

  it("rejects unsafe URLs without fetching", async () => {
    let called = false;
    const original = window.fetch;
    window.fetch = (() => {
      called = true;
      return Promise.resolve(response());
    }) as typeof window.fetch;
    try {
      const el = (await fixture(
        html`<lr-pdf-viewer></lr-pdf-viewer>`
      )) as LyraPdfViewer;
      const eventPromise = oneEvent(el, "lr-render-error");
      el.src = "java\tscript:alert(1)";
      expect((await eventPromise).detail.error).to.exist;
      await waitFor(el, '[part="error"]');
      expect(called).to.be.false;
      el.strings = { documentPreviewUrlNotAllowed: 'Blocked document address' };
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Blocked document address');
    } finally {
      window.fetch = original;
    }
  });

  it("rejects a malformed or excessive peer page count before materializing page items", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    let destroyCalls = 0;
    installFakeLoader(el, {
      ...fakeDocument(100_001),
      destroy: () => {
        destroyCalls++;
      },
    } as never);
    const restore = stubFetch();
    try {
      const eventPromise = oneEvent(el, "lr-render-error");
      el.src = "https://example.test/pathological.pdf";
      expect((await eventPromise).detail.error).to.exist;
      await waitFor(el, '[part="error"]');
      expect(destroyCalls).to.equal(1);
      expect(el.shadowRoot!.querySelector("lr-virtual-list") === null).to.be
        .true;
    } finally {
      restore();
    }
  });

  it('emits lr-page-change when a new load resets the page to 1', async () => {
    const el = (await fixture(html`<lr-pdf-viewer></lr-pdf-viewer>`)) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/a.pdf';
      await waitFor(el, '[part="page-indicator"]');
      el.page = 3;
      await el.updateComplete;
      const eventPromise = oneEvent(el, 'lr-page-change');
      el.src = 'https://example.test/b.pdf';
      expect((await eventPromise).detail).to.deep.equal({ page: 1, pageCount: 3 });
    } finally {
      restore();
    }
  });

  it("paginates and emits page changes", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="page-indicator"]');
      const eventPromise = oneEvent(el, "lr-page-change");
      el.nextPage();
      expect((await eventPromise).detail).to.deep.equal({
        page: 2,
        pageCount: 3,
      });
      expect(el.page).to.equal(2);
      el.page = 99;
      await el.updateComplete;
      expect(el.page).to.equal(3);
      el.previousPage();
      await el.updateComplete;
      expect(el.page).to.equal(2);
      el.page = NaN;
      await el.updateComplete;
      expect(el.page).to.equal(1); // non-finite falls back to page 1 instead of NaN
      el.page = -7;
      await el.updateComplete;
      expect(el.page).to.equal(1); // clamped to the first valid page
    } finally {
      restore();
    }
  });

  it("zooms in and out within the supported range", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="zoom-indicator"]');
      const eventPromise = oneEvent(el, "lr-zoom-change");
      el.zoomIn();
      expect((await eventPromise).detail).to.deep.equal({ zoom: 1.25 });
      expect(
        el.shadowRoot!.querySelector('[part="zoom-indicator"]')!.textContent
      ).to.equal("125%");
      expect(announcementTexts(document, 'polite').at(-1)).to.equal("125%");
      el.zoom = 0.1;
      await el.updateComplete;
      expect(el.zoom).to.equal(0.25);
      el.zoomOut();
      await el.updateComplete;
      expect(el.zoom).to.equal(0.25);
      el.zoom = NaN;
      await el.updateComplete;
      expect(el.zoom).to.equal(1); // non-finite falls back to 100% instead of NaN
      el.zoom = 999;
      await el.updateComplete;
      expect(el.zoom).to.equal(4); // clamped to the maximum supported zoom
    } finally {
      restore();
    }
  });

  // `lr-page-change`/`lr-zoom-change` are state broadcasts, so a programmatic `page`/`zoom` write is
  // announced exactly like a toolbar click -- but only when the value the viewer settled on actually
  // differs from the one it was already showing. `willUpdate()` clamps out of range writes, and a
  // write that clamps straight back onto the current page/zoom changed nothing to announce.
  it("stays silent when a page or zoom write clamps back onto the current value", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="page-indicator"]');
      expect(el.page).to.equal(1);
      expect(el.zoom).to.equal(1);
      let pageChanges = 0;
      let zoomChanges = 0;
      el.addEventListener("lr-page-change", () => pageChanges++);
      el.addEventListener("lr-zoom-change", () => zoomChanges++);

      el.page = -7; // clamps back to page 1, which is already showing
      await el.updateComplete;
      expect(el.page).to.equal(1);
      expect(pageChanges).to.equal(0);

      el.page = 1.4; // rounds back to page 1, which is already showing
      await el.updateComplete;
      expect(el.page).to.equal(1);
      expect(pageChanges).to.equal(0);

      el.page = 2; // a real programmatic move is still announced
      await el.updateComplete;
      expect(pageChanges).to.equal(1);

      el.zoom = 4; // a real programmatic zoom is still announced
      await el.updateComplete;
      expect(zoomChanges).to.equal(1);

      el.zoom = 999; // clamps back to 4x, which is already applied
      await el.updateComplete;
      expect(el.zoom).to.equal(4);
      expect(zoomChanges).to.equal(1);
    } finally {
      restore();
    }
  });

  // The rail's legacy `lr-load`/`lr-page-change` binding is reserved for structural sources with no
  // `pageViewerSnapshot`; this viewer has one, so the rail rides the atomic snapshot channel and
  // `lr-page-change` is not load-bearing for it. Pinned here because it is exactly what a future
  // "make programmatic writes silent" refactor would silently break.
  it("keeps a wired lr-page-rail in sync through the snapshot, not lr-page-change", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const rail = (await fixture(
      html`<lr-page-rail></lr-page-rail>`
    )) as LyraPageRail;
    installFakeLoader(el, fakeDocument(5));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="page-indicator"]');
      rail.viewer = el;
      await rail.updateComplete;
      expect(rail.page).to.equal(1);

      // A purely programmatic page write still reaches the rail.
      el.page = 3;
      await el.updateComplete;
      await rail.updateComplete;
      expect(rail.page).to.equal(3);
      expect(el.pageViewerSnapshot.page).to.equal(3);

      // ...and it arrives through the snapshot: the legacy event alone moves nothing.
      el.dispatchEvent(
        new CustomEvent("lr-page-change", {
          detail: { page: 5, pageCount: 5 },
          bubbles: true,
          composed: true,
        })
      );
      await rail.updateComplete;
      expect(rail.page).to.equal(3);
    } finally {
      restore();
    }
  });

  it("resolves the PDF.js worker against its own document for parsing and for the text layer", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer
        style="--lr-virtual-list-height: 100px;"
      ></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const host = el as unknown as { loadLibrary: (...args: unknown[]) => Promise<unknown> };
    const load = host.loadLibrary;
    // Plain facts, never the DOM objects themselves: a failing assertion would serialize them.
    const contexts: string[] = [];
    host.loadLibrary = (...args) => {
      const context = args[1] as { baseURI?: unknown; documentLocation?: unknown; URL?: unknown } | undefined;
      contexts.push(context?.baseURI === document.baseURI && context.documentLocation === window.location && context.URL === URL
        ? 'own document' : 'no context');
      return load();
    };
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      await waitUntil(() => contexts.length >= 2, "the text layer asks for PDF.js too");
      expect([...new Set(contexts)]).to.deep.equal(['own document']);
    } finally {
      restore();
    }
  });

  it("virtualizes pages and renders a canvas with a selectable text layer", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer
        style="--lr-virtual-list-height: 100px;"
      ></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(5));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      const list = el.shadowRoot!.querySelector(
        "lr-virtual-list"
      ) as unknown as HTMLElement & {
        items: unknown[];
        source: {
          count: number;
          itemAt(index: number): number;
          keyAt?(index: number): string | number;
          indexOfKey?(key: string | number): number;
        };
      };
      expect(list.items).to.deep.equal([]);
      expect(list.source.count).to.equal(5);
      expect(list.source.itemAt(2)).to.equal(3);
      expect(list.source.keyAt!(2)).to.equal(3);
      expect(list.source.indexOfKey!(3)).to.equal(2);
      await waitUntil(
        () => list.shadowRoot!.querySelector('[part="page"] canvas') !== null
      );
      const canvas = list.shadowRoot!.querySelector(
        '[part="page"] canvas'
      ) as HTMLCanvasElement;
      expect(canvas.style.width).to.equal("200px");
      expect(canvas.style.height).to.equal("300px");
      await waitUntil(
        () => list.shadowRoot!.querySelector('[part="text-layer"]') !== null
      );
      expect(FakeTextLayer.lastContainer != null).to.equal(true);
      expect(FakeTextLayer.lastContainer!.style.width).to.equal("200px");
    } finally {
      restore();
    }
  });

  it("updates the current page from the virtual list visible range, without leaking the internal event or double-firing lr-page-change", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(5));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      let leaked = 0;
      let pageChangeCount = 0;
      el.addEventListener("lr-visible-range-change", () => leaked++);
      el.addEventListener("lr-page-change", () => pageChangeCount++);
      el.shadowRoot!.querySelector("lr-virtual-list")!.dispatchEvent(
        new CustomEvent("lr-visible-range-change", {
          detail: { start: 2, end: 3 },
          bubbles: true,
          composed: true,
        })
      );
      await el.updateComplete;
      expect(leaked).to.equal(0);
      expect(pageChangeCount).to.equal(1);
      expect(el.page).to.equal(3);
    } finally {
      restore();
    }
  });

  it('keeps the selected page when measurements change only the end of the visible range', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(5));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/report.pdf';
      await waitFor(el, 'lr-virtual-list');
      const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
      const range = (start: number, end: number): void => {
        list.dispatchEvent(new CustomEvent('lr-visible-range-change', {
          detail: { start, end }, bubbles: true, composed: true,
        }));
      };
      range(0, 1);
      await el.updateComplete;
      el.page = 2;
      await el.updateComplete;
      range(0, 2);
      await el.updateComplete;
      expect(el.page, 'an end-only measurement change must not undo navigation').to.equal(2);
      range(2, 3);
      await el.updateComplete;
      expect(el.page, 'crossing a page boundary still follows the scroll position').to.equal(3);
      range(0, 1);
      await el.updateComplete;
      expect(el.page, 'scrolling back restores the first page').to.equal(1);
    } finally {
      restore();
    }
  });

  it('does not expose the internal virtual-list scroll event', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(2));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/report.pdf';
      await waitFor(el, 'lr-virtual-list');
      let leaked = 0;
      el.addEventListener('lr-virtual-scroll', () => leaked++);
      el.shadowRoot!.querySelector('lr-virtual-list')!.dispatchEvent(
        new CustomEvent('lr-virtual-scroll', {
          detail: { scrollTop: 20, viewportHeight: 200 },
          bubbles: true,
          composed: true,
        })
      );
      expect(leaked).to.equal(0);
    } finally {
      restore();
    }
  });

  it("uses name in shadow but leaves a non-empty host aria-label on the host", async () => {
    const named = (await fixture(
      html`<lr-pdf-viewer name="Report.pdf"></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    expect(
      named
        .shadowRoot!.querySelector('[part="base"]')!
        .getAttribute("aria-label")
    ).to.equal("Report.pdf");

    const overridden = (await fixture(
      html`<lr-pdf-viewer
        name="Report.pdf"
        aria-label="Quarterly report"
      ></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const overriddenBase =
      overridden.shadowRoot!.querySelector('[part="base"]')!;
    expect(overriddenBase.getAttribute("aria-label")).to.be.null;
    expect(overriddenBase.getAttribute("role")).to.be.null;
  });

  it("preserves an explicitly empty host aria-label on the region owner", async () => {
    const el = await fixture<LyraPdfViewer>(
      html`<lr-pdf-viewer name="Report.pdf" aria-label=""></lr-pdf-viewer>`
    );
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute("role")).to.equal("region");
    expect(base.hasAttribute("aria-label")).to.be.true;
    expect(base.getAttribute("aria-label")).to.equal("");
  });

  it("falls back to the localized label when neither name nor aria-label is set", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer
        .strings=${{ pdfViewerLabel: "Visionneuse PDF" }}
      ></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
    ).to.equal("Visionneuse PDF");
  });

  it("is accessible in empty and loaded states", async () => {
    const empty = await fixture(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    await expect(empty).to.be.accessible();
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await expect(el).to.be.accessible();
    } finally {
      restore();
    }
  });

  it("emits lr-render-error when a page canvas render task itself rejects", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const boom = new Error("canvas render boom");
    const doc = {
      numPages: 1,
      getPage: (pageNumber: number) =>
        Promise.resolve({
          ...fakePage(pageNumber),
          render: () => ({ promise: Promise.reject(boom), cancel: () => {} }),
        }),
    };
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      const eventPromise = oneEvent(el, "lr-render-error");
      el.src = "https://example.test/report.pdf";
      expect((await eventPromise).detail.error).to.equal(boom);
      await waitUntil(
        () =>
          listShadowRoot(el).querySelector<HTMLElement>(
            '[part~="page-error"]:not([hidden])'
          ) !== null
      );
      expect(
        listShadowRoot(el).querySelector('[part~="page-error"]')!.textContent
      ).to.equal("Page 1 failed to load.");
      expect(announcementTexts(document, 'polite').filter((text) => text === "Page 1 failed to load.").length).to.equal(1);
    } finally {
      restore();
    }
  });

  it("contains getPage failures to a visible page fallback while the document stays usable", async () => {
    const el = await fixture<LyraPdfViewer>(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    );
    const boom = new Error("page decode boom");
    installFakeLoader(el, {
      numPages: 2,
      getPage: (pageNumber: number) =>
        pageNumber === 1
          ? Promise.reject(boom)
          : Promise.resolve(fakePage(pageNumber)),
    } as never);
    const restore = stubFetch();
    try {
      const errorEvent = oneEvent(el, "lr-render-error");
      el.src = "https://example.test/partial.pdf";
      expect((await errorEvent).detail.error).to.equal(boom);
      await waitUntil(
        () =>
          listShadowRoot(el).querySelector<HTMLElement>(
            '[part~="page-error"]:not([hidden])'
          ) !== null
      );
      expect(el.shadowRoot!.querySelector('[part="toolbar"]')).to.exist;
      expect(el.pageViewerSnapshot).to.deep.include({
        status: "ready",
        pageCount: 2,
      });
      expect(await el.getPageText(2)).to.contain("unrelated content");
    } finally {
      restore();
    }
  });

  for (const boom of [new Error('Failed text-layer rendering'), new DOMException('Interrupted text-layer rendering', 'AbortError')]) {
    it(`reports an active ${boom.name} during text-layer rendering`, async () => {
      const el = (await fixture(
        html`<lr-pdf-viewer></lr-pdf-viewer>`
      )) as LyraPdfViewer;
      class FailingTextLayer {
        constructor(_options: { container: HTMLElement }) {}
        render(): Promise<void> {
          return Promise.reject(boom);
        }
        cancel(): void {}
      }
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
        () =>
          Promise.resolve({
            getDocument: () => ({ promise: Promise.resolve(fakeDocument(1)) }),
            GlobalWorkerOptions: { workerSrc: "" },
            TextLayer: FailingTextLayer,
          });
      const restore = stubFetch();
      try {
        const eventPromise = oneEvent(el, "lr-render-error");
        el.src = "https://example.test/report.pdf";
        expect((await eventPromise).detail.error).to.equal(boom);
      } finally {
        restore();
      }
    });
  }

  it('keeps a retired text-layer cancellation quiet when zoom replaces the render', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    let renders = 0;
    let cancellations = 0;
    class ReplaceableTextLayer {
      private reject?: (error: unknown) => void;

      render(): Promise<void> {
        if (++renders > 1) return Promise.resolve();
        return new Promise((_resolve, reject) => { this.reject = reject; });
      }

      cancel(): void {
        cancellations++;
        this.reject?.(new DOMException('Retired by zoom', 'AbortError'));
      }
    }
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
      getDocument: () => ({ promise: Promise.resolve(fakeDocument(1)) }),
      GlobalWorkerOptions: { workerSrc: '' },
      TextLayer: ReplaceableTextLayer,
    });
    let errors = 0;
    el.addEventListener('lr-render-error', () => errors++);
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/report.pdf';
      await waitUntil(() => renders === 1);
      el.zoom = 2;
      await waitUntil(() => renders === 2);
      expect(cancellations).to.equal(1);
      expect(errors).to.equal(0);
      expect(el.pageViewerSnapshot.status).to.equal('ready');
    } finally {
      restore();
    }
  });

  it('contains a synchronous TextLayer.render failure and emits lr-render-error', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const boom = new Error('synchronous text layer boom');
    class ThrowingTextLayer {
      render(): Promise<void> {
        throw boom;
      }
      cancel(): void {}
    }
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
      getDocument: () => ({ promise: Promise.resolve(fakeDocument(1)) }),
      GlobalWorkerOptions: { workerSrc: '' },
      TextLayer: ThrowingTextLayer,
    });
    const restore = stubFetch();
    const unhandled: unknown[] = [];
    const onUnhandled = (event: PromiseRejectionEvent): void => {
      unhandled.push(event.reason);
      event.preventDefault();
    };
    window.addEventListener('unhandledrejection', onUnhandled);
    try {
      const errors: unknown[] = [];
      el.addEventListener('lr-render-error', (event) => errors.push(event.detail.error));
      el.src = 'https://example.test/synchronous-text-layer.pdf';
      await waitUntil(() => errors.length > 0 || unhandled.length > 0);
      expect(errors).to.deep.equal([boom]);
      expect(unhandled).to.deep.equal([]);
    } finally {
      window.removeEventListener('unhandledrejection', onUnhandled);
      restore();
    }
  });

  it("setting highlights before any page has mounted is a no-op (empty pageCanvases)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    el.highlights = [{ id: "cite-1", anchor: { kind: "page", page: 1 } }];
    await el.updateComplete;
    expect(el.highlights).to.have.length(1);
    expect(el.shadowRoot!.querySelector(".empty-note")).to.exist;
  });

  it("changing highlights after pages are already mounted repaints every mounted page", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await twoFrames(); // page 1's canvas is already mounted (pageCanvases is non-empty)
      el.highlights = [{ id: "cite-1", anchor: { kind: "page", page: 1 } }];
      await el.updateComplete;
      await twoFrames();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const layer = list.shadowRoot!.querySelector(
        "lr-highlight-layer"
      ) as unknown as { items: { id: string }[] };
      expect(layer.items.some((item) => item.id === "cite-1")).to.be.true;
    } finally {
      restore();
    }
  });

  it("shows the resource-too-large error for a response whose Content-Length exceeds the limit", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const original = window.fetch;
    window.fetch = (() =>
      Promise.resolve({
        ok: true,
        status: 200,
        statusText: "OK",
        headers: {
          get: (name: string) =>
            name === "content-length" ? String(30 * 1024 * 1024) : null,
        },
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
      } as unknown as Response)) as typeof window.fetch;
    try {
      const eventPromise = oneEvent(el, "lr-render-error");
      el.src = "https://example.test/huge.pdf";
      await eventPromise;
      await waitFor(el, '[part="error"]');
      expect(
        el.shadowRoot!.querySelector('[part="error"]')!.textContent
      ).to.equal("This document is too large to preview.");
    } finally {
      window.fetch = original;
    }
  });

  it("loads without an abort signal when AbortController is unavailable", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(2));
    const restore = stubFetch();
    const originalAbortController = window.AbortController;
    (window as unknown as { AbortController?: unknown }).AbortController =
      undefined;
    try {
      const eventPromise = oneEvent(el, "lr-load");
      el.src = "https://example.test/report.pdf";
      expect((await eventPromise).detail).to.deep.equal({ pageCount: 2 });
    } finally {
      window.AbortController = originalAbortController;
      restore();
    }
  });

  it("disconnecting while a page-render and a thumbnail-render task are in-flight cancels both", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const cancels: string[] = [];
    const doc = {
      numPages: 1,
      getPage: (pageNumber: number) =>
        Promise.resolve({
          ...fakePage(pageNumber),
          render: () => ({
            promise: new Promise<void>(() => {}),
            cancel: () => cancels.push("cancel"),
          }),
        }),
    };
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await twoFrames(); // let the page-1 canvas mount and start its (never-resolving) render task
      const canvas = document.createElement("canvas");
      void el.renderPageThumbnail(1, canvas); // a second, separately-tracked in-flight render task
      await twoFrames();
      if (document.body.contains(el)) el.remove();
      await aTimeout(0); // teardown runs once the element has really left (not on a same-task move)
      expect(cancels.length).to.be.greaterThan(1); // both the page-render task and the thumbnail task were cancelled
    } finally {
      restore();
    }
  });

  it("keeps the loaded document, page and search across a same-task DOM move", async () => {
    const el = (await fixture(html`<lr-pdf-viewer></lr-pdf-viewer>`)) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const original = window.fetch;
    let fetches = 0;
    window.fetch = (() => {
      fetches++;
      return Promise.resolve(response());
    }) as typeof window.fetch;
    const host = document.createElement("div");
    document.body.append(host);
    try {
      el.src = "https://example.test/report.pdf";
      await waitUntil(() => el.pageViewerSnapshot.status === "ready");
      await twoFrames(); // let the load's own page normalisation finish before choosing page 2
      el.page = 2;
      await el.updateComplete;
      const snapshot = el.pageViewerSnapshot;
      host.append(el); // a move: disconnect and reconnect within one task
      await el.updateComplete;
      const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
      await waitUntil(() => list.offsetForIndex(3) >= 900,
        'all three 300px pages must be measured after the move');
      expect(fetches).to.equal(1);
      expect(el.page).to.equal(2);
      expect(el.pageViewerSnapshot.identity).to.equal(snapshot.identity);
      expect(el.pageViewerSnapshot.status).to.equal("ready");
      expect(
        (el as unknown as { textSelectionCleanup?: () => void }).textSelectionCleanup,
      ).to.exist;
    } finally {
      window.fetch = original;
      host.remove();
    }
  });

  it('retains search matches and their next-page navigation after a same-task DOM move', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    const host = document.createElement('div');
    document.body.append(host);
    try {
      el.src = 'https://example.test/report.pdf';
      await waitUntil(() => el.pageViewerSnapshot.status === 'ready');
      expect(await el.search('page')).to.equal(2);
      expect(el.page).to.equal(2);
      host.append(el);
      await el.updateComplete;
      const changed = oneEvent(el, 'lr-search-change');
      expect(await el.searchNext()).to.equal(true);
      expect((await changed).detail).to.include({ query: 'page', matchCount: 2, activeIndex: 1 });
      expect(el.page).to.equal(3);
    } finally {
      restore();
      host.remove();
    }
  });

  it("rebinds text selection and resumes loading its src when reconnected after the first update", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]'); // hasUpdated is now true, and src is already set
      el.remove(); // disconnectedCallback clears textSelectionCleanup; the document is released a microtask later
      expect(
        (el as unknown as { textSelectionCleanup?: () => void })
          .textSelectionCleanup
      ).to.be.undefined;
      await aTimeout(0); // a genuine disconnect, not a same-task move: loadState is reset to idle
      document.body.appendChild(el); // reconnect while hasUpdated -- must rebind selection and re-load
      // The disconnect's own idle re-render and the reconnect-triggered reload both land asynchronously
      // (and the shadow root isn't cleared by disconnection), so poll for the settled end state rather
      // than a single generic toolbar-presence check, which can catch a transient in-between render.
      await waitUntil(
        () =>
          el.shadowRoot!.querySelector('[part="page-indicator"]')
            ?.textContent === "Page 1 of 1"
      );
      expect(
        (el as unknown as { textSelectionCleanup?: () => void })
          .textSelectionCleanup
      ).to.exist;
    } finally {
      if (document.body.contains(el)) el.remove();
      restore();
    }
  });

  it("onPageClick activates a highlight whose painted rect contains the click point", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.highlights = [{ id: "cite-1", anchor: { kind: "page", page: 1 } }];
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const canvas = list.shadowRoot!.querySelector(
        '[part="page"] canvas'
      ) as HTMLCanvasElement;
      const pageDiv = list.shadowRoot!.querySelector(
        '[part="page"]'
      ) as HTMLElement;
      const rect = canvas.getBoundingClientRect();
      const eventPromise = oneEvent(el, "lr-highlight-activate");
      pageDiv.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
        })
      );
      expect((await eventPromise).detail).to.deep.equal({
        highlightId: "cite-1",
      });
    } finally {
      restore();
    }
  });

  it("onPageClick ignores a click while a text selection is active", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.highlights = [{ id: "cite-1", anchor: { kind: "page", page: 1 } }];
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const canvas = list.shadowRoot!.querySelector(
        '[part="page"] canvas'
      ) as HTMLCanvasElement;
      const pageDiv = list.shadowRoot!.querySelector(
        '[part="page"]'
      ) as HTMLElement;
      const ownerView = canvas.ownerDocument.defaultView!;
      const originalGetSelection = ownerView.getSelection;
      ownerView.getSelection = (() => ({
        isCollapsed: false,
      })) as typeof ownerView.getSelection;
      let activated = false;
      el.addEventListener("lr-highlight-activate", () => {
        activated = true;
      });
      try {
        const rect = canvas.getBoundingClientRect();
        pageDiv.dispatchEvent(
          new MouseEvent("click", {
            bubbles: true,
            clientX: rect.left + rect.width / 2,
            clientY: rect.top + rect.height / 2,
          })
        );
        await twoFrames();
        expect(activated).to.be.false;
      } finally {
        ownerView.getSelection = originalGetSelection;
      }
    } finally {
      restore();
    }
  });

  it("onPageClick is a no-op when the page has no painted highlights", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const canvas = list.shadowRoot!.querySelector(
        '[part="page"] canvas'
      ) as HTMLCanvasElement;
      const pageDiv = list.shadowRoot!.querySelector(
        '[part="page"]'
      ) as HTMLElement;
      let activated = false;
      el.addEventListener("lr-highlight-activate", () => {
        activated = true;
      });
      const rect = canvas.getBoundingClientRect();
      expect(() =>
        pageDiv.dispatchEvent(
          new MouseEvent("click", {
            bubbles: true,
            clientX: rect.left + rect.width / 2,
            clientY: rect.top + rect.height / 2,
          })
        )
      ).to.not.throw();
      await twoFrames();
      expect(activated).to.be.false;
    } finally {
      restore();
    }
  });

  it("onPageClick ignores a click outside every highlight rect", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.highlights = [
        {
          id: "cite-1",
          anchor: {
            kind: "region",
            page: 1,
            rect: { x: 0, y: 0, width: 10, height: 10 },
          },
        },
      ];
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const canvas = list.shadowRoot!.querySelector(
        '[part="page"] canvas'
      ) as HTMLCanvasElement;
      const pageDiv = list.shadowRoot!.querySelector(
        '[part="page"]'
      ) as HTMLElement;
      let activated = false;
      el.addEventListener("lr-highlight-activate", () => {
        activated = true;
      });
      const rect = canvas.getBoundingClientRect();
      // Bottom-right corner of the canvas, well outside the highlight's 10%x10% region near the origin.
      pageDiv.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          clientX: rect.right - 2,
          clientY: rect.bottom - 2,
        })
      );
      await twoFrames();
      expect(activated).to.be.false;
    } finally {
      restore();
    }
  });

  it("stops the highlight-layer-owned lr-highlight-activate event from leaking past the viewer as a raw duplicate (keyboard activation)", async () => {
    const wrapper = await fixture(
      html`<div><lr-pdf-viewer></lr-pdf-viewer></div>`
    );
    const el = wrapper.querySelector("lr-pdf-viewer") as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.highlights = [{ id: "cite-1", anchor: { kind: "page", page: 1 } }];
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const layerEl = list.shadowRoot!.querySelector(
        "lr-highlight-layer"
      ) as unknown as HTMLElement & { updateComplete: Promise<boolean> };
      await layerEl.updateComplete;
      // Keyboard activation reaches <lr-highlight-layer>'s own roving-tabindex rect-target directly
      // (see the class doc on onPageClick) -- unlike a pointer click, it never touches onPageClick's
      // own manual hit-test at all, isolating exactly the child's own bubbling emit.
      const target = layerEl.shadowRoot!.querySelector(
        '[part="rect-target"]'
      ) as HTMLElement;
      expect(target !== null, "the highlight rect-target must have rendered").to
        .be.true;

      let receivedCount = 0;
      let receivedDetail: unknown;
      let leakedFromLayer = false;
      el.addEventListener("lr-highlight-activate", (event: Event) => {
        receivedCount++;
        receivedDetail = (event as CustomEvent).detail;
        // <lr-highlight-layer>'s own emit() dispatches with itself as the event's target -- if the
        // raw, unstopped child event is what's still arriving here, the layer is still on its
        // composedPath; the viewer's own freshly re-emitted event never has the layer on its path.
        leakedFromLayer = (event as CustomEvent)
          .composedPath()
          .includes(layerEl);
      });

      target.focus();
      target.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          composed: true,
          cancelable: true,
        })
      );
      await twoFrames();

      expect(
        receivedCount,
        "exactly one lr-highlight-activate should reach the viewer"
      ).to.equal(1);
      expect(receivedDetail).to.deep.equal({ highlightId: "cite-1" });
      expect(
        leakedFromLayer,
        "the raw <lr-highlight-layer> event must not keep bubbling past the viewer unstopped"
      ).to.be.false;
    } finally {
      restore();
    }
  });
});

it("validates maxHeight before assigning the base custom property", async () => {
  const el = await fixture<LyraPdfViewer>(
    html`<lr-pdf-viewer></lr-pdf-viewer>`
  );
  el.maxHeight = "10rem;position:fixed";
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.style.position).to.equal("");
  expect(base.style.getPropertyValue("--lr-pdf-viewer-height")).to.equal("");
  el.maxHeight = "calc(10rem + 2px)";
  await el.updateComplete;
  expect(base.style.getPropertyValue("--lr-pdf-viewer-height")).to.equal(
    "calc(10rem + 2px)"
  );
});

it("filters invalid public region rectangles before forwarding them to a page layer", async () => {
  const el = await fixture<LyraPdfViewer>(
    html`<lr-pdf-viewer></lr-pdf-viewer>`
  );
  const resolve = (
    el as unknown as {
      resolveHighlightRectsForPage(
        anchor: unknown,
        page: number,
        pageRect: DOMRect,
        budget: { remainingRects: number },
      ): Array<{ x: number; y: number; width: number; height: number }>;
    }
  ).resolveHighlightRectsForPage.bind(el);
  expect(
    resolve(
      {
        kind: "region",
        page: 1,
        rect: { x: 0, y: Infinity, width: 10, height: 10 },
      },
      1,
      new DOMRect(0, 0, 100, 100),
      { remainingRects: 1 }
    )
  ).to.deep.equal([]);
  expect(
    resolve(
      {
        kind: "region",
        page: 1,
        rect: { x: 10, y: 20, width: 30, height: 40 },
      },
      1,
      new DOMRect(0, 0, 100, 100),
      { remainingRects: 1 }
    )
  ).to.deep.equal([{ x: 10, y: 20, width: 30, height: 40 }]);
});

describe("anchor-target adoption", () => {
  it("exposes anchorKinds and defaults highlights/activeHighlightId/anchor", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    expect(el.anchorKinds).to.deep.equal(["page", "text-quote", "region"]);
    expect(el.highlights).to.deep.equal([]);
    expect(el.activeHighlightId).to.be.null;
    expect(el.anchor).to.be.null;
  });

  it("emits lr-load { pageCount } when the document becomes ready", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      const eventPromise = oneEvent(el, "lr-load");
      el.src = "https://example.test/report.pdf";
      expect((await eventPromise).detail).to.deep.equal({ pageCount: 3 });
    } finally {
      restore();
    }
  });

  it("scrollToAnchor with a page anchor sets page and resolves true once the row materializes", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(5));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const ok = await el.scrollToAnchor({ kind: "page", page: 3 });
      expect(ok).to.be.true;
      expect(el.page).to.equal(3);
    } finally {
      restore();
    }
  });

  it("prevents a delayed stale text-quote anchor from changing page after a newer anchor", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const delayedText = deferred<string>();
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = (page: number) =>
        page === 1 ? delayedText.promise : Promise.resolve("");
      const stale = el.scrollToAnchor({
        kind: "text-quote",
        quote: "stale quote",
        page: 1,
      });
      await aTimeout(0);
      expect(await el.scrollToAnchor({ kind: "page", page: 2 })).to.be.true;
      delayedText.resolve("stale quote");
      expect(await stale).to.be.false;
      await el.updateComplete;
      expect(el.page).to.equal(2);
    } finally {
      restore();
    }
  });

  it("scrollToAnchor with an unhinted text-quote anchor full-scans and lands on the matching page", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const ok = await el.scrollToAnchor({
        kind: "text-quote",
        quote: "operating costs",
      });
      expect(ok).to.be.true;
      expect(el.page).to.equal(2);
    } finally {
      restore();
    }
  });

  it('resolves a quote on a distant virtualized page after its text layer mounts', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="120px" data-lr-motion="reduce"></lr-pdf-viewer>`);
    const doc = fakeDocument(40);
    const getPage = doc.getPage;
    const quote = 'Distant exhibit reference';
    doc.getPage = async page => {
      const current = await getPage(page);
      return page === 30 ? { ...current, streamTextContent: () => fakeTextContentStream([{ str: quote }]) } : current;
    };
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/distant-exhibit.pdf';
      await waitFor(el, 'lr-virtual-list');
      const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
      list.overscan = 0;
      await waitUntil(() => list.shadowRoot!.querySelector('[part="text-span"]')?.textContent === 'Overall');
      const hasQuote = () => [...list.shadowRoot!.querySelectorAll('[part="text-layer"]')]
        .some(layer => layer.textContent?.includes(quote));
      expect(hasQuote()).to.equal(false);
      const result = await el.scrollToAnchor({ kind: 'text-quote', page: 30, quote });
      expect(result).to.equal(true);
      expect(el.page).to.equal(30);
      expect(hasQuote()).to.equal(true);
    } finally {
      restore();
    }
  });

  it("scrollToAnchor with a hinted text-quote anchor checks the hinted page first", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const ok = await el.scrollToAnchor({
        kind: "text-quote",
        quote: "revenue grew 12%",
        page: 1,
      });
      expect(ok).to.be.true;
      expect(el.page).to.equal(1);
    } finally {
      restore();
    }
  });

  for (const field of ['quote', 'prefix', 'suffix'] as const) {
    it(`accepts the text-quote ${field} limit and rejects one extra code unit without moving page`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      const context = 'x'.repeat(TEXT_QUOTE_LIMITS.maxQueryCodeUnits);
      const anchor = { kind: 'text-quote' as const, quote: 'needle', [field]: context };
      const text = field === 'quote' ? context : field === 'prefix' ? `${context}needle` : `needle${context}`;
      installFakeLoader(el, fakeDocumentWithText(['An unrelated first page.', text]));
      const restore = stubFetch();
      try {
        el.src = 'https://example.test/quote-limits.pdf';
        await waitFor(el, '[part="toolbar"]');
        expect(await el.scrollToAnchor(anchor)).to.equal(true);
        expect(el.page).to.equal(2);
        expect(await el.goToPage(1)).to.equal(true);
        // The first attempt rejects this input; avoid retrying the same oversized query.
        (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 0;
        const result = oneEvent(el, 'lr-anchor-result');
        expect(await el.scrollToAnchor({ ...anchor, [field]: `${context}x` })).to.equal(false);
        expect((await result).detail).to.deep.equal({ found: false });
        expect(el.page).to.equal(1);
        expect(await el.scrollToAnchor(anchor)).to.equal(true);
        expect(el.page).to.equal(2);
      } finally { restore(); }
    });
  }

  it('rejects an all-whitespace text quote and preserves navigation to a later valid quote', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/empty-quote.pdf';
      await waitFor(el, '[part="toolbar"]');
      expect(await el.goToPage(2)).to.equal(true);
      (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 0;
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: ' \n\t\u00a0 ' })).to.equal(false);
      expect(el.page).to.equal(2);
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'revenue grew 12%', page: 1 })).to.equal(true);
      expect(el.page).to.equal(1);
    } finally { restore(); }
  });

  it('prefers the preceding equidistant page when a hinted page lacks the quote', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocumentWithText(['Repeated citation.', 'Unrelated middle page.', 'Repeated citation.']));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/nearby-quotes.pdf';
      await waitFor(el, '[part="toolbar"]');
      expect(await el.goToPage(2)).to.equal(true);
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'Repeated citation.', page: 2 })).to.equal(true);
      expect(el.page).to.equal(1);
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'Repeated citation.', page: 3 })).to.equal(true);
      expect(el.page).to.equal(3);
    } finally { restore(); }
  });

  it('resolves a quote spanning search marks and keeps the marks and complete selectable text', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/marked-quote.pdf';
      await waitFor(el, '[part="toolbar"]');
      expect(await el.search('revenue')).to.equal(1);
      await waitUntil(() => listShadowRoot(el).querySelectorAll('mark[part~="search-match"]').length === 1);
      const layer = listShadowRoot(el).querySelector<HTMLElement>('[part="text-layer"]')!;
      const text = layer.textContent;
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'revenue grew 12%', page: 1 })).to.equal(true);
      expect(el.page).to.equal(1);
      expect(layer.querySelectorAll('mark[part~="search-match"]').length).to.equal(1);
      expect(layer.textContent).to.equal(text);
      expect(layer.textContent).to.include('revenue grew 12%');
      expect(await el.getPageText(1)).to.include('revenue grew 12%');
    } finally { restore(); }
  });

  it("scrollToAnchor with a text-quote anchor that matches nothing resolves false", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const ok = await el.scrollToAnchor({
        kind: "text-quote",
        quote: "nothing here matches anything",
      });
      expect(ok).to.be.false;
    } finally {
      restore();
    }
  });

  it("declarative anchor set before src finishes loading resolves after ready (retry path)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    installFakeLoader(el, fakeDocument(2));
    const restore = stubFetch();
    try {
      const eventPromise = oneEvent(el, "lr-anchor-result");
      el.anchor = { kind: "page", page: 2 };
      el.src = "https://example.test/report.pdf";
      expect((await eventPromise).detail).to.deep.equal({ found: true });
      expect(el.page).to.equal(2);
    } finally {
      restore();
    }
  });

  it("scrollToAnchor with a region anchor navigates to the page and scrolls the rect into view", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const ok = await el.scrollToAnchor({
        kind: "region",
        page: 2,
        rect: { x: 10, y: 20, width: 30, height: 15 },
      });
      expect(ok).to.be.true;
      expect(el.page).to.equal(2);
    } finally {
      restore();
    }
  });

  it("scrolls region and text-quote anchors instantly under an inherited reduced-motion preference", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer data-lr-motion="reduce"></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const scroller = listShadowRoot(el).querySelector<HTMLElement>('[part="base"]')!;
      const behaviors: Array<ScrollBehavior | undefined> = [];
      const originalScrollBy = scroller.scrollBy;
      scroller.scrollBy = ((options?: ScrollToOptions) => {
        behaviors.push(options?.behavior);
      }) as typeof scroller.scrollBy;
      try {
        expect(await el.scrollToAnchor({
          kind: "region",
          page: 2,
          rect: { x: 10, y: 20, width: 30, height: 15 },
        })).to.equal(true);
        expect(await el.scrollToAnchor({ kind: "text-quote", quote: "operating costs" })).to.equal(true);
      } finally {
        scroller.scrollBy = originalScrollBy;
      }
      expect(behaviors.length).to.be.at.least(2);
      expect(behaviors.every((behavior) => behavior === "instant")).to.equal(true);
    } finally {
      restore();
    }
  });

  it("resolves goToPage false while no document is loaded", async () => {
    const el = (await fixture(html`<lr-pdf-viewer></lr-pdf-viewer>`)) as LyraPdfViewer;
    expect(await el.goToPage(1)).to.equal(false);
    expect(el.page).to.equal(1);
  });

  for (const [label, anchor] of [
    ["region", { kind: "region", page: 2, rect: { x: 10, y: 20, width: 30, height: 15 } }],
    ["text-quote", { kind: "text-quote", quote: "operating costs" }],
  ] as const) {
    it(`abandons a ${label} anchor when a page-change listener redirects before its page settles`, async () => {
      const el = (await fixture(
        html`<lr-pdf-viewer></lr-pdf-viewer>`
      )) as LyraPdfViewer;
      installFakeLoader(el, fakeDocument(3));
      const restore = stubFetch();
      try {
        el.src = "https://example.test/report.pdf";
        await waitFor(el, '[part="toolbar"]');
        let redirect: Promise<boolean> | undefined;
        el.addEventListener("lr-page-change", (event) => {
          if ((event as CustomEvent<{ page: number }>).detail.page === 2 && !redirect) {
            redirect = el.scrollToAnchor({ kind: "page", page: 3 });
          }
        });
        expect(await el.scrollToAnchor(anchor)).to.equal(false);
        expect(redirect !== undefined).to.equal(true);
        expect(await redirect!).to.equal(true);
        expect(el.page).to.equal(3);
      } finally {
        restore();
      }
    });
  }

  it("abandons a text-quote scan whose unmounted page text settles after a newer anchor took over", async () => {
    const pages = Array.from({ length: 60 }, (_unused, index) => `Filler page ${index + 1}.`);
    pages[59] = "The closing appendix lists deferred liabilities.";
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocumentWithText(pages) as never);
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const viewer = el as unknown as { getPageText: (page: number) => Promise<string> };
      const original = viewer.getPageText.bind(el);
      const gate = deferred<string>();
      let gated = false;
      viewer.getPageText = (page: number) => {
        if (page !== 60) return original(page);
        gated = true;
        return gate.promise;
      };
      const stale = el.scrollToAnchor({ kind: "text-quote", quote: "deferred liabilities", page: 60 });
      await waitUntil(() => gated, "the scan never requested the unmounted page text");
      expect(await el.scrollToAnchor({ kind: "page", page: 2 })).to.equal(true);
      gate.resolve(pages[59]!);
      expect(await stale).to.equal(false);
      expect(el.page).to.equal(2);
    } finally {
      restore();
    }
  });

  it("rejects out-of-range page and region anchors instead of clamping them", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const rect = { x: 10, y: 20, width: 30, height: 15 };
      expect(await el.scrollToAnchor({ kind: "page", page: 0 })).to.be.false;
      expect(await el.scrollToAnchor({ kind: "page", page: 999 })).to.be.false;
      expect(await el.scrollToAnchor({ kind: "region", page: 0, rect })).to.be
        .false;
      expect(await el.scrollToAnchor({ kind: "region", page: 999, rect })).to.be
        .false;
      expect(el.page).to.equal(1);
    } finally {
      restore();
    }
  });

  it("scrollToAnchor resolves false for an anchor kind pdf-viewer does not handle (applyAnchor default case)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const ok = await el.scrollToAnchor({
        kind: "fragment",
        id: "introduction",
      });
      expect(ok).to.be.false;
    } finally {
      restore();
    }
  });

  it("a src change while awaiting the fetch itself supersedes the earlier load (stale generation)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const originalFetch = window.fetch;
    const firstFetch = deferred<Response>();
    let fetchCalls = 0;
    window.fetch = (() => {
      fetchCalls += 1;
      return fetchCalls === 1
        ? firstFetch.promise
        : Promise.resolve(response());
    }) as typeof window.fetch;
    installFakeLoader(el, fakeDocument(2));
    try {
      el.src = "https://example.test/first.pdf";
      await twoFrames(); // let load() reach `await fetchTarget.view.fetch(...)` and suspend there
      const loadPromise = oneEvent(el, "lr-load");
      el.src = "https://example.test/second.pdf"; // bumps generation, superseding the first load
      expect((await loadPromise).detail).to.deep.equal({ pageCount: 2 });
      let extraLoadFired = false;
      el.addEventListener("lr-load", () => {
        extraLoadFired = true;
      });
      // The stale first load's own fetch now resolves late; it must bail silently instead of
      // clobbering the second (current) document.
      firstFetch.resolve(response());
      await twoFrames();
      expect(extraLoadFired).to.be.false;
      expect(
        el.shadowRoot!.querySelector('[part="page-indicator"]')!.textContent
      ).to.equal("Page 1 of 2");
    } finally {
      window.fetch = originalFetch;
    }
  });

  it("a src change while awaiting the response body read supersedes the earlier load (stale generation)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const originalFetch = window.fetch;
    const firstBody = deferred<ArrayBuffer>();
    let fetchCalls = 0;
    window.fetch = (() => {
      fetchCalls += 1;
      if (fetchCalls === 1) {
        return Promise.resolve({
          ok: true,
          status: 200,
          statusText: "OK",
          arrayBuffer: () => firstBody.promise,
        } as Response);
      }
      return Promise.resolve(response());
    }) as typeof window.fetch;
    installFakeLoader(el, fakeDocument(2));
    try {
      el.src = "https://example.test/first.pdf";
      await twoFrames(); // let load() reach `await readResponseArrayBuffer(response)` and suspend there
      const loadPromise = oneEvent(el, "lr-load");
      el.src = "https://example.test/second.pdf"; // bumps generation, superseding the first load
      expect((await loadPromise).detail).to.deep.equal({ pageCount: 2 });
      let extraLoadFired = false;
      el.addEventListener("lr-load", () => {
        extraLoadFired = true;
      });
      // The stale first load's response body now finishes reading late; it must bail silently
      // instead of clobbering the second (current) document.
      firstBody.resolve(new ArrayBuffer(8));
      await twoFrames();
      expect(extraLoadFired).to.be.false;
      expect(
        el.shadowRoot!.querySelector('[part="page-indicator"]')!.textContent
      ).to.equal("Page 1 of 2");
    } finally {
      window.fetch = originalFetch;
    }
  });

  it("a src change while awaiting the pdf.js library import supersedes the earlier load (stale generation)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const restore = stubFetch();
    const lib = deferred<unknown>();
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () => lib.promise;
    try {
      el.src = "https://example.test/first.pdf";
      await twoFrames(); // let load() reach `await this.loadLibrary()` and suspend there
      installFakeLoader(el, fakeDocument(2));
      const loadPromise = oneEvent(el, "lr-load");
      el.src = "https://example.test/second.pdf"; // bumps generation, superseding the first load
      expect((await loadPromise).detail).to.deep.equal({ pageCount: 2 });
      let extraLoadFired = false;
      el.addEventListener("lr-load", () => {
        extraLoadFired = true;
      });
      // The stale first load's library import now resolves late; it must bail silently instead of
      // clobbering the second (current) document.
      lib.resolve({
        getDocument: () => ({ promise: Promise.resolve(fakeDocument(1)) }),
        GlobalWorkerOptions: { workerSrc: "" },
        TextLayer: FakeTextLayer,
      });
      await twoFrames();
      expect(extraLoadFired).to.be.false;
      expect(
        el.shadowRoot!.querySelector('[part="page-indicator"]')!.textContent
      ).to.equal("Page 1 of 2");
    } finally {
      restore();
    }
  });

  it("a src change while awaiting the pdf document promise supersedes the earlier load (stale generation)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const restore = stubFetch();
    const docPromise = deferred<unknown>();
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () =>
        Promise.resolve({
          getDocument: () => ({ promise: docPromise.promise }),
          GlobalWorkerOptions: { workerSrc: "" },
          TextLayer: FakeTextLayer,
        });
    try {
      el.src = "https://example.test/first.pdf";
      await twoFrames(); // let load() reach `await pdfjsLib.getDocument({ data }).promise` and suspend there
      installFakeLoader(el, fakeDocument(3));
      const loadPromise = oneEvent(el, "lr-load");
      el.src = "https://example.test/second.pdf"; // bumps generation, superseding the first load
      expect((await loadPromise).detail).to.deep.equal({ pageCount: 3 });
      let extraLoadFired = false;
      el.addEventListener("lr-load", () => {
        extraLoadFired = true;
      });
      // The stale first load's document promise now resolves late; it must bail silently instead of
      // clobbering the second (current) document.
      let staleDestroyCalls = 0;
      docPromise.resolve({
        ...fakeDocument(1),
        destroy: () => {
          staleDestroyCalls++;
        },
      });
      await twoFrames();
      expect(extraLoadFired).to.be.false;
      expect(
        staleDestroyCalls,
        "the superseded PDF worker must be released"
      ).to.equal(1);
      expect(
        el.shadowRoot!.querySelector('[part="page-indicator"]')!.textContent
      ).to.equal("Page 1 of 3");
    } finally {
      restore();
    }
  });

  it("a superseded in-flight load that later rejects does not surface a stale render-error", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const restore = stubFetch();
    const docPromise = deferred<unknown>();
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () =>
        Promise.resolve({
          getDocument: () => ({ promise: docPromise.promise }),
          GlobalWorkerOptions: { workerSrc: "" },
          TextLayer: FakeTextLayer,
        });
    try {
      el.src = "https://example.test/first.pdf";
      await twoFrames();
      installFakeLoader(el, fakeDocument(1));
      const loadPromise = oneEvent(el, "lr-load");
      el.src = "https://example.test/second.pdf";
      await loadPromise;
      let renderErrorFired = false;
      el.addEventListener("lr-render-error", () => {
        renderErrorFired = true;
      });
      docPromise.reject(new Error("stale boom"));
      await twoFrames();
      expect(renderErrorFired).to.be.false;
    } finally {
      restore();
    }
  });

  it("getPageText returns raw page text and rejects out-of-range pages", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(2));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const text = await el.getPageText(1);
      expect(text).to.contain("revenue grew 12%");
      let rejected = false;
      try {
        await el.getPageText(99);
      } catch {
        rejected = true;
      }
      expect(rejected).to.be.true;
    } finally {
      restore();
    }
  });

  it("getPageText does not return stale text from a previous document after src changes (regression)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/doc-a.pdf";
      await waitFor(el, '[part="toolbar"]');
      const textA = await el.getPageText(1);
      expect(textA).to.contain("revenue");

      const docB = {
        numPages: 1,
        getPage: (pageNumber: number) =>
          Promise.resolve({
            ...fakePage(pageNumber),
            streamTextContent: () => fakeTextContentStream([
              { str: 'Completely', hasEOL: false },
              { str: 'different', hasEOL: false },
              { str: 'content.', hasEOL: false },
            ]),
            getTextContent: () =>
              Promise.resolve({
                items: [
                  { str: "Completely", hasEOL: false },
                  { str: "different", hasEOL: false },
                  { str: "content.", hasEOL: false },
                ],
              }),
          }),
      };
      installFakeLoader(el, docB);
      const loadPromise = oneEvent(el, "lr-load");
      el.src = "https://example.test/doc-b.pdf";
      await loadPromise;

      const textB = await el.getPageText(1);
      expect(textB).to.contain("different");
      expect(textB).to.not.contain("revenue");
    } finally {
      restore();
    }
  });

  it("getPageText shares an in-flight promise for concurrent calls to the same page", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const [a, b] = await Promise.all([el.getPageText(1), el.getPageText(1)]);
      expect(a).to.equal(b);
    } finally {
      restore();
    }
  });

  it("getPageText evicts the oldest cached page once the cache exceeds 64 pages (LRU)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const getPageCalls: number[] = [];
    const doc = {
      numPages: 70,
      getPage: (pageNumber: number) => {
        getPageCalls.push(pageNumber);
        return Promise.resolve(fakePage(pageNumber));
      },
    };
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      getPageCalls.length = 0; // drop the initial page-1 canvas render's own (unrelated) getPage call
      for (let page = 1; page <= 65; page++) await el.getPageText(page);
      const callsForPage1BeforeRefetch = getPageCalls.filter(
        (n) => n === 1
      ).length;
      // Page 1 was the first of 65 distinct pages cached (limit 64) -- it must have been evicted, so
      // this re-fetch triggers a fresh doc.getPage(1) call instead of hitting the cache.
      await el.getPageText(1);
      expect(getPageCalls.filter((n) => n === 1).length).to.be.greaterThan(
        callsForPage1BeforeRefetch
      );
    } finally {
      restore();
    }
  });

  it("renderPageThumbnail renders into the caller-supplied canvas and resolves false out of range", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const canvas = document.createElement("canvas");
      const ok = await el.renderPageThumbnail(1, canvas, { width: 96 });
      expect(ok).to.be.true;
      expect(canvas.style.width).to.equal("96px");
      expect(await el.renderPageThumbnail(99, canvas)).to.be.false;
    } finally {
      restore();
    }
  });

  it("renderPageThumbnail rejects non-finite, non-positive, and excessive raster widths", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const canvas = document.createElement("canvas");
      for (const width of [NaN, Infinity, -1, 0, 4096]) {
        expect(
          await el.renderPageThumbnail(1, canvas, { width }),
          String(width)
        ).to.be.false;
      }
    } finally {
      restore();
    }
  });

  it("lets only the latest async page lookup start a render on a shared page canvas", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const doc = fakeDocument(1);
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const canvas = listShadowRoot(el).querySelector(
        '[part="page-canvas"]'
      ) as HTMLCanvasElement;
      const firstPage = deferred<ReturnType<typeof fakePage>>();
      const secondPage = deferred<ReturnType<typeof fakePage>>();
      let calls = 0;
      doc.getPage = () =>
        ++calls === 1 ? firstPage.promise : secondPage.promise;
      const renders = { first: 0, second: 0 };
      const invoke = (
        el as unknown as {
          renderPage(page: number, target: HTMLCanvasElement): Promise<void>;
        }
      ).renderPage.bind(el);
      const first = invoke(1, canvas);
      const second = invoke(1, canvas);
      secondPage.resolve({
        ...fakePage(1),
        render: () => {
          renders.second++;
          return { promise: Promise.resolve(), cancel: () => {} };
        },
      });
      await second;
      firstPage.resolve({
        ...fakePage(1),
        render: () => {
          renders.first++;
          return { promise: Promise.resolve(), cancel: () => {} };
        },
      });
      await first;
      expect(renders).to.deep.equal({ first: 0, second: 1 });
    } finally {
      restore();
    }
  });

  it('cancels an already-started thumbnail render and leaves the newest page bitmap', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const canvas = document.createElement('canvas');
    const pending = deferred<void>();
    let started = false, cancels = 0;
    const doc = {
      numPages: 2,
      getPage: async (pageNumber: number) => ({
        ...fakePage(pageNumber),
        render: (options?: { canvasContext: CanvasRenderingContext2D }) => {
          if (options?.canvasContext.canvas !== canvas) return fakePage(pageNumber).render();
          const context = options.canvasContext;
          context.fillStyle = pageNumber === 1 ? '#ff0000' : '#0000ff';
          context.fillRect(0, 0, 200, 300);
          if (pageNumber === 2) return { promise: Promise.resolve(), cancel() {} };
          started = true;
          return { promise: pending.promise, cancel() {
            cancels++;
            pending.reject(new DOMException('Replaced', 'AbortError'));
          } };
        },
      }),
    };
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/report.pdf';
      await waitFor(el, '[part="toolbar"]');
      const first = el.renderPageThumbnail(1, canvas);
      await waitUntil(() => started, 'the first thumbnail has an active render task');
      expect(cancels).to.equal(0);
      const second = el.renderPageThumbnail(2, canvas);
      expect(cancels).to.equal(1);
      expect(await Promise.all([first, second])).to.deep.equal([false, true]);
      expect([...canvas.getContext('2d')!.getImageData(0, 0, 1, 1).data]).to.deep.equal([0, 0, 255, 255]);
      expect(canvas.style.width).to.equal('96px');
    } finally { pending.resolve(); restore(); }
  });

  for (const width of [0, -1, Number.NaN, Infinity]) {
    it(`rejects an invalid peer thumbnail viewport width ${width} without rendering and recovers`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      const doc = fakeDocument(1);
      installFakeLoader(el, doc);
      const restore = stubFetch();
      try {
        el.src = 'https://example.test/report.pdf';
        await waitFor(el, '[part="toolbar"]');
        await waitUntil(() => listShadowRoot(el).querySelector('[part="text-layer"]')?.textContent?.includes('Overall') === true, 'the initial document page has rendered');
        const original = doc.getPage;
        const canvas = document.createElement('canvas');
        let renders = 0;
        doc.getPage = async pageNumber => {
          const page = await original(pageNumber);
          return { ...page, getViewport: options => ({ ...page.getViewport(options), width }),
            render: (options?: { canvasContext: CanvasRenderingContext2D }) => {
              if (options?.canvasContext.canvas === canvas) renders++;
              return page.render();
            } };
        };
        canvas.width = 17; canvas.height = 19;
        expect(await el.renderPageThumbnail(1, canvas)).to.equal(false);
        expect(renders).to.equal(0);
        expect([canvas.width, canvas.height]).to.deep.equal([17, 19]);
        doc.getPage = original;
        expect(await el.renderPageThumbnail(1, canvas)).to.equal(true);
        expect(canvas.style.width).to.equal('96px');
      } finally { restore(); }
    });
  }

  it('does not start thumbnail rendering without a 2D context and allows later retry', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const doc = fakeDocument(1);
    installFakeLoader(el, doc);
    const restore = stubFetch();
    const canvas = document.createElement('canvas');
    try {
      el.src = 'https://example.test/report.pdf';
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => listShadowRoot(el).querySelector('[part="text-layer"]')?.textContent?.includes('Overall') === true, 'the initial document page has rendered');
      let renders = 0;
      const original = doc.getPage;
      doc.getPage = async pageNumber => {
        const page = await original(pageNumber);
        return { ...page, render: (options?: { canvasContext: CanvasRenderingContext2D }) => {
              if (options?.canvasContext.canvas === canvas) renders++;
              return page.render();
            } };
      };
      Object.defineProperty(canvas, 'getContext', { configurable: true, value: () => null });
      expect(await el.renderPageThumbnail(1, canvas)).to.equal(false);
      expect(renders).to.equal(0);
      Reflect.deleteProperty(canvas, 'getContext');
      expect(await el.renderPageThumbnail(1, canvas)).to.equal(true);
      expect(renders).to.equal(1);
    } finally { Reflect.deleteProperty(canvas, 'getContext'); restore(); }
  });

  it("renderPageThumbnail resolves false when the render task aborts", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const doc = {
      numPages: 1,
      getPage: (pageNumber: number) =>
        Promise.resolve({
          ...fakePage(pageNumber),
          render: () => ({
            promise: Promise.reject(
              Object.assign(new Error("aborted"), { name: "AbortError" })
            ),
            cancel: () => {},
          }),
        }),
    };
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const canvas = document.createElement("canvas");
      expect(await el.renderPageThumbnail(1, canvas)).to.be.false;
    } finally {
      restore();
    }
  });

  it("renderPageThumbnail rethrows a non-abort render error", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const boom = new Error("thumbnail render boom");
    const doc = {
      numPages: 1,
      getPage: (pageNumber: number) =>
        Promise.resolve({
          ...fakePage(pageNumber),
          render: () => ({ promise: Promise.reject(boom), cancel: () => {} }),
        }),
    };
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const canvas = document.createElement("canvas");
      let caught: unknown;
      try {
        await el.renderPageThumbnail(1, canvas);
      } catch (error) {
        caught = error;
      }
      expect(caught === boom).to.equal(true);
    } finally {
      restore();
    }
  });

  it("paints per-page highlight rects and forwards activeHighlightId to each page layer", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.highlights = [
        { id: "cite-1", anchor: { kind: "page", page: 1 }, tone: "warning" },
      ];
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const layer = list.shadowRoot!.querySelector(
        "lr-highlight-layer"
      ) as unknown as {
        items: { id: string; tone?: string }[];
        activeHighlightId: string | null;
      };
      expect(
        layer.items.some(
          (item) => item.id === "cite-1" && item.tone === "warning"
        )
      ).to.be.true;
      el.activeHighlightId = "cite-1";
      await el.updateComplete;
      expect(layer.activeHighlightId).to.equal("cite-1");
    } finally {
      restore();
    }
  });

  it("bounds page highlight paint while reserving an active entry in the lookahead slot", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.highlights = Array.from({ length: 1_001 }, (_, index) => ({
        id: `h${index}`,
        anchor: { kind: "page" as const, page: 1 },
      }));
      el.activeHighlightId = "h1000";
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const layer = listShadowRoot(el).querySelector(
        "lr-highlight-layer"
      ) as unknown as {
        items: { id: string }[];
      };
      expect(layer.items.length).to.be.at.most(100);
      expect(layer.items.some((item) => item.id === "h1000")).to.be.true;
    } finally {
      restore();
    }
  });

  it("a highlight anchored to a different page resolves to no rects for the current page", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.highlights = [
        { id: "cite-1", anchor: { kind: "page", page: 1 } },
        { id: "cite-elsewhere", anchor: { kind: "page", page: 99 } }, // never matches page 1
      ];
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const layer = list.shadowRoot!.querySelector(
        "lr-highlight-layer"
      ) as unknown as { items: { id: string }[] };
      expect(layer.items.some((item) => item.id === "cite-1")).to.be.true;
      expect(layer.items.some((item) => item.id === "cite-elsewhere")).to.be
        .false;
    } finally {
      restore();
    }
  });

  it("resolves highlight rects for a text-quote anchor against the rendered text layer", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.highlights = [
        {
          id: "cite-1",
          anchor: { kind: "text-quote", quote: "revenue grew 12%" },
        },
      ];
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const layerOf = () => list.shadowRoot!.querySelector(
        "lr-highlight-layer"
      ) as unknown as { items: { id: string; rects: unknown[] }[] } | null;
      // The text layer must render before resolveHighlightRectsForPage() has a scope.
      await waitUntil(
        () => (layerOf()?.items.find((i) => i.id === "cite-1")?.rects.length ?? 0) > 0,
        "the quote highlight never resolved a rect"
      );
      const layer = layerOf()!;
      const item = layer.items.find((i) => i.id === "cite-1");
      expect(item).to.exist;
      expect(item!.rects.length).to.be.greaterThan(0);
    } finally {
      restore();
    }
  });

  it("reuses one mounted-page scope and one occurrence scan for repeated quote highlights", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.highlights = Array.from({ length: 100 }, (_, index) => ({
        id: `same-${index}`,
        anchor: { kind: "text-quote" as const, quote: "revenue grew 12%" },
      }));
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const internals = el as unknown as {
        pdfTextScopeBuildCount(): number;
        pdfTextQuoteScanCount(page: number): number;
      };
      await waitUntil(() => internals.pdfTextQuoteScanCount(1) >= 1, "the quote scan never ran");
      await twoFrames();
      const scopes = internals.pdfTextScopeBuildCount();
      const scans = internals.pdfTextQuoteScanCount(1);
      expect(scopes).to.be.at.most(1);
      expect(scans).to.equal(1);

      el.highlights = [...el.highlights];
      await el.updateComplete;
      await twoFrames();
      expect(internals.pdfTextScopeBuildCount()).to.equal(scopes);
      expect(internals.pdfTextQuoteScanCount(1)).to.equal(scans);
    } finally {
      restore();
    }
  });

  it("highlightLayerRef sizes a freshly-mounted layer from an already-sized canvas", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await twoFrames(); // let renderPage() actually set the real canvas's style.width/height
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const canvas = list.shadowRoot!.querySelector(
        '[part="page"] canvas'
      ) as HTMLCanvasElement;
      expect(canvas.style.width).to.not.equal("");
      // Simulates a fresh <lr-highlight-layer> mount for the same page number arriving after the
      // canvas is already sized (the ref callback is memoized per page number by
      // highlightLayerRef(), so invoking it directly here is the same function the real ref="..."
      // binding on the template would call).
      const refCallback = (
        el as unknown as {
          highlightLayerRef: (
            pageNumber: number
          ) => (element: Element | undefined) => void;
        }
      ).highlightLayerRef(1);
      const freshLayer = document.createElement(
        "lr-highlight-layer"
      ) as unknown as HTMLElement;
      refCallback(freshLayer);
      expect(freshLayer.style.width).to.equal(canvas.style.width);
      expect(freshLayer.style.height).to.equal(canvas.style.height);
    } finally {
      restore();
    }
  });

  it('reports the text but no single-page citation for a selection across pages', async function () {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="720px"></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(2));
    const restore = stubFetch();
    const selection = document.getSelection()!;
    try {
      el.src = 'https://example.test/two-page-selection.pdf';
      await waitFor(el, 'lr-virtual-list');
      const layers = () => [...listShadowRoot(el).querySelectorAll('[part="text-layer"]')];
      await waitUntil(() => layers().filter(layer => layer.querySelector('span')).length === 2);
      const first = layers()[0]!.querySelector('span:last-of-type')!.firstChild!;
      const last = layers()[1]!.querySelector('span')!.firstChild!;
      selection.setBaseAndExtent(first, 0, last, last.textContent!.length);
      // Some engines reject programmatic ranges across shadow-tree text nodes.
      if (selection.rangeCount === 0) this.skip();

      const selected = oneEvent(el, 'lr-text-select');
      last.parentElement!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      const { text, anchor } = (await selected).detail;
      expect(text).to.include('demand.');
      expect(text).to.include('This');
      expect(anchor).to.equal(null);
    } finally {
      selection.removeAllRanges();
      restore();
    }
  });

  it("lr-text-select fires a text-quote anchor with the page containing the selection", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    const originalGetSelection = window.getSelection;
    try {
      el.src = "https://example.test/report.pdf";
      // `[part="text-layer"]` renders inside `<lr-virtual-list>`'s own nested shadow root (it's part
      // of a virtualized page row), not directly in `el.shadowRoot` -- same pattern the pre-existing
      // "virtualizes pages" test above already uses.
      await waitFor(el, "lr-virtual-list");
      const list = el.shadowRoot!.querySelector(
        "lr-virtual-list"
      ) as HTMLElement;
      await waitUntil(
        () =>
          list.shadowRoot!.querySelector('[part="text-layer"] span') !== null
      );
      const span = list.shadowRoot!.querySelector(
        '[part="text-layer"] span'
      ) as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(span);
      window.getSelection = (() => ({
        getComposedRanges: () => [
          {
            startContainer: range.startContainer,
            startOffset: range.startOffset,
            endContainer: range.endContainer,
            endOffset: range.endOffset,
          },
        ],
        getRangeAt: () => range,
        isCollapsed: false,
        rangeCount: 1,
      })) as unknown as typeof window.getSelection;
      const eventPromise = oneEvent(el, "lr-text-select");
      el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true })
      );
      const detail = (await eventPromise).detail;
      expect(detail.anchor).to.exist;
      expect(detail.anchor!.kind).to.equal("text-quote");
      if (detail.anchor!.kind === "text-quote")
        expect(detail.anchor!.page).to.equal(1);
    } finally {
      window.getSelection = originalGetSelection;
      restore();
    }
  });

  it("lr-text-select fires with a null anchor when the selection falls outside every page (e.g. the toolbar)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    const originalGetSelection = window.getSelection;
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="page-indicator"]');
      const label = el.shadowRoot!.querySelector(
        '[part="page-indicator"]'
      ) as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(label);
      window.getSelection = (() => ({
        getComposedRanges: () => [
          {
            startContainer: range.startContainer,
            startOffset: range.startOffset,
            endContainer: range.endContainer,
            endOffset: range.endOffset,
          },
        ],
        getRangeAt: () => range,
        isCollapsed: false,
        rangeCount: 1,
      })) as unknown as typeof window.getSelection;
      const eventPromise = oneEvent(el, "lr-text-select");
      el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true })
      );
      const detail = (await eventPromise).detail;
      expect(detail.anchor).to.be.null;
      expect(detail.text).to.equal("Page 1 of 1");
    } finally {
      window.getSelection = originalGetSelection;
      restore();
    }
  });

  it("emits lr-text-select once when a page-text drag ends, never while the button is held", async () => {
    const el = (await fixture(html`<lr-pdf-viewer></lr-pdf-viewer>`)) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    let events = 0;
    el.addEventListener("lr-text-select", () => events++);
    const frames = async (count = 2): Promise<void> => {
      for (let index = 0; index < count; index += 1) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
    };
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      const list = el.shadowRoot!.querySelector("lr-virtual-list") as HTMLElement;
      await waitUntil(() => list.shadowRoot!.querySelectorAll('[part="text-layer"] span').length > 3);
      const spans = [...list.shadowRoot!.querySelectorAll<HTMLElement>('[part="text-layer"] span')];
      const first = spans[0]!.getBoundingClientRect();
      const last = spans[3]!.getBoundingClientRect();
      const y = Math.round(first.top + first.height / 2);
      const startX = Math.round(first.left + 1);
      const endX = Math.round(last.right - 1);
      await sendMouse({ type: "move", position: [startX, y] });
      await sendMouse({ type: "down" });
      for (let step = 1; step <= 6; step += 1) {
        await sendMouse({ type: "move", position: [Math.round(startX + ((endX - startX) * step) / 6), y] });
        await frames();
      }
      expect(events, "no event while the selecting button is still held").to.equal(0);
      await sendMouse({ type: "up" });
      await frames(3);
      expect(events, "one event for the finished selection").to.equal(1);
      spans[0]!.dispatchEvent(new KeyboardEvent("keyup", { key: "Control", bubbles: true, composed: true }));
      await frames();
      expect(events, "a keystroke that leaves the selection unchanged does not re-fire").to.equal(1);
    } finally {
      await resetMouse();
      window.getSelection()?.removeAllRanges();
      restore();
    }
  });

  it("emits lr-text-select from a real selectionchange event once the debounced animation frame fires", async () => {
    // Every other selection test above dispatches `pointerup`/`keyup` directly, which call
    // `onSelectionEnd()` synchronously -- none of them let a real `selectionchange` event ride
    // through the rAF-debounced path all the way to its callback body. The "adopted document" test
    // further down deliberately stubs `requestAnimationFrame` to never invoke its callback (it's
    // testing frame *cancellation* on adopt, not the debounced callback itself), so this is the only
    // test that lets the browser's own rAF actually fire.
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    const originalGetSelection = window.getSelection;
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      const list = el.shadowRoot!.querySelector(
        "lr-virtual-list"
      ) as HTMLElement;
      await waitUntil(
        () =>
          list.shadowRoot!.querySelector('[part="text-layer"] span') !== null
      );
      const span = list.shadowRoot!.querySelector(
        '[part="text-layer"] span'
      ) as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(span);
      window.getSelection = (() => ({
        getComposedRanges: () => [
          {
            startContainer: range.startContainer,
            startOffset: range.startOffset,
            endContainer: range.endContainer,
            endOffset: range.endOffset,
          },
        ],
        getRangeAt: () => range,
        isCollapsed: false,
        rangeCount: 1,
      })) as unknown as typeof window.getSelection;
      const eventPromise = oneEvent(el, "lr-text-select");
      document.dispatchEvent(new Event("selectionchange"));
      const detail = (await eventPromise).detail;
      expect(detail.text).to.equal(span.textContent);
    } finally {
      window.getSelection = originalGetSelection;
      restore();
    }
  });

  it("bindTextSelection rebinds to a content root whose owner document has no browsing context", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const internals = el as unknown as {
      bindTextSelection(root: Element): void;
      textSelectionCleanup?: () => void;
    };
    // firstUpdated() already bound a real selection listener against this element's own document.
    expect(internals.textSelectionCleanup).to.exist;
    const ownerlessDocument = document.implementation.createHTMLDocument("ownerless PDF selection");
    const detachedRoot = ownerlessDocument.createElement("div");
    expect(ownerlessDocument.defaultView).to.equal(null);
    internals.bindTextSelection(detachedRoot);
    expect(internals.textSelectionCleanup).to.exist;
    internals.textSelectionCleanup?.();
  });

  it("resolveSelectionRange falls back to shadow-root/global Selection when getComposedRanges is unavailable", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    const originalGetSelection = window.getSelection;
    let listShadowRoot: ShadowRoot | undefined;
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      const list = el.shadowRoot!.querySelector(
        "lr-virtual-list"
      ) as HTMLElement;
      await waitUntil(
        () =>
          list.shadowRoot!.querySelector('[part="text-layer"] span') !== null
      );
      listShadowRoot = list.shadowRoot!;
      const span = listShadowRoot.querySelector(
        '[part="text-layer"] span'
      ) as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(span);
      // Real Chromium normally supports Selection.getComposedRanges(), exercised by the primary
      // "lr-text-select fires..." test above. Stubbing window.getSelection to omit that method forces
      // resolveSelectionRange() down its shadow-root/global-Selection fallback path -- but Chromium's
      // non-standard ShadowRoot.getSelection() would otherwise still return a (real, but unrelated
      // and empty) Selection for the nested list shadow root, short-circuiting the `??` before it
      // ever reaches our fake global one, so that's stubbed out here too.
      window.getSelection = (() => ({
        rangeCount: 1,
        isCollapsed: false,
        getRangeAt: () => range,
      })) as unknown as typeof window.getSelection;
      (
        listShadowRoot as unknown as { getSelection: () => Selection | null }
      ).getSelection = () => null;
      const eventPromise = oneEvent(el, "lr-text-select");
      el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true })
      );
      const detail = (await eventPromise).detail;
      expect(detail.anchor).to.exist;
      expect(detail.anchor!.kind).to.equal("text-quote");
    } finally {
      window.getSelection = originalGetSelection;
      if (listShadowRoot)
        delete (listShadowRoot as unknown as { getSelection?: unknown })
          .getSelection;
      restore();
    }
  });

  it("bindTextSelection tears down a previous binding before installing a new one", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      const removedTypes: string[] = [];
      const originalRemove = base.removeEventListener.bind(base);
      base.removeEventListener = ((
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | EventListenerOptions
      ) => {
        removedTypes.push(type);
        originalRemove(type, listener, options);
      }) as typeof base.removeEventListener;
      try {
        // firstUpdated() already bound once; re-invoking directly (the same escape-hatch cast
        // docx-viewer.class.ts / markdown-core.class.ts use internally for this same override) must
        // tear down that earlier binding's listeners (the `this.textSelectionCleanup?.()` non-null
        // branch) instead of stacking a second, duplicate set alongside it.
        (
          el as unknown as { bindTextSelection: (root: Element) => void }
        ).bindTextSelection(base);
      } finally {
        base.removeEventListener = originalRemove;
      }
      expect(removedTypes).to.include("pointerup");
      expect(removedTypes).to.include("keyup");
    } finally {
      restore();
    }
  });

  it("uses its adopted document for selection, search DOM, animation frames, and raster scale", async () => {
    const el = await fixture<LyraPdfViewer>(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    );
    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const originalTopRequestFrame = window.requestAnimationFrame;
    const originalTopCancelFrame = window.cancelAnimationFrame;
    const originalDprDescriptor = Object.getOwnPropertyDescriptor(
      frameWindow,
      "devicePixelRatio"
    );
    let frameHandle = 700;
    const scheduledFrames: number[] = [];
    const cancelledFrames: number[] = [];
    const originalFrameGetSelection = frameWindow.getSelection;
    const contentRoot = frameDocument.createElement("div");
    try {
      window.requestAnimationFrame = (() => {
        const handle = ++frameHandle;
        scheduledFrames.push(handle);
        return handle;
      }) as typeof window.requestAnimationFrame;
      window.cancelAnimationFrame = ((handle: number) => {
        cancelledFrames.push(handle);
      }) as typeof window.cancelAnimationFrame;
      try {
        // Rebind after installing the spies so the pending selectionchange frame is known to belong
        // to this viewer, then adopt before that old-window callback can fire.
        const base = el.shadowRoot!.querySelector(
          '[part="base"]'
        ) as HTMLElement;
        (
          el as unknown as { bindTextSelection(root: Element): void }
        ).bindTextSelection(base);
        document.dispatchEvent(new Event("selectionchange"));
        const oldOwnerFrame = scheduledFrames.at(-1);
        expect(oldOwnerFrame).to.be.a("number");

        Object.defineProperty(frameWindow, "devicePixelRatio", {
          configurable: true,
          value: 2,
        });
        frameDocument.adoptNode(el);
        expect(cancelledFrames).to.include(oldOwnerFrame);
      } finally {
        window.requestAnimationFrame = originalTopRequestFrame;
        window.cancelAnimationFrame = originalTopCancelFrame;
      }

      await el.updateComplete;
      expect(el.ownerDocument === frameDocument).to.equal(true);
      const doc = fakeDocument(1);
      const internals = el as unknown as {
        loadState: unknown;
        pageCanvases: Map<number, HTMLCanvasElement>;
        textLayerContainers: Map<number, HTMLElement>;
        searchMatches: unknown;
        searchActiveIndex: number;
        bindTextSelection(root: Element): void;
        renderPage(page: number, canvas: HTMLCanvasElement): Promise<void>;
        paintSearchMatches(page: number): void;
      };
      // Bypass the reactive setters while detached: this regression exercises the realm-sensitive
      // imperative paths directly, without asking Lit to instantiate nested custom elements in a
      // second registry (constructed stylesheets are registry/document scoped).
      Object.defineProperty(internals, "loadState", {
        configurable: true,
        writable: true,
        value: { kind: "ready", doc, pageCount: 1 },
      });
      const internalCanvas = frameDocument.createElement("canvas");
      internals.pageCanvases.set(1, internalCanvas);
      await internals.renderPage(1, internalCanvas);
      expect(internalCanvas.width).to.equal(400);

      const textContainer = frameDocument.createElement("div");
      const span = frameDocument.createElement("span");
      span.textContent = "revenue";
      textContainer.append(span);
      contentRoot.append(textContainer);
      frameDocument.body.append(contentRoot);
      internals.textLayerContainers.set(1, textContainer);
      internals.bindTextSelection(contentRoot);
      const selectedRange = frameDocument.createRange();
      selectedRange.selectNodeContents(span);
      frameWindow.getSelection = (() => ({
        getComposedRanges: () => [
          {
            startContainer: selectedRange.startContainer,
            startOffset: selectedRange.startOffset,
            endContainer: selectedRange.endContainer,
            endOffset: selectedRange.endOffset,
          },
        ],
        getRangeAt: () => selectedRange,
        isCollapsed: false,
        rangeCount: 1,
      })) as unknown as typeof frameWindow.getSelection;
      const selectionEvent = oneEvent(el, "lr-text-select");
      contentRoot.dispatchEvent(
        new frameWindow.MouseEvent("pointerup", {
          bubbles: true,
          composed: true,
        })
      );
      expect((await selectionEvent).detail.text).to.equal(span.textContent);

      const thumbnail = frameDocument.createElement("canvas");
      expect(
        await el.renderPageThumbnail(1, thumbnail, { width: 50 })
      ).to.equal(true);
      expect(thumbnail.width).to.equal(100);

      const originalCreateTreeWalker = frameDocument.createTreeWalker;
      const originalCreateRange = frameDocument.createRange;
      const originalCreateElement = frameDocument.createElement;
      let walkerCalls = 0;
      let rangeCalls = 0;
      let elementCalls = 0;
      frameDocument.createTreeWalker = ((
        root: Node,
        whatToShow?: number,
        filter?: NodeFilter | null
      ) => {
        walkerCalls++;
        return originalCreateTreeWalker.call(
          frameDocument,
          root,
          whatToShow,
          filter
        );
      }) as typeof frameDocument.createTreeWalker;
      frameDocument.createRange = (() => {
        rangeCalls++;
        return originalCreateRange.call(frameDocument);
      }) as typeof frameDocument.createRange;
      frameDocument.createElement = ((
        name: string,
        options?: ElementCreationOptions
      ) => {
        elementCalls++;
        return originalCreateElement.call(frameDocument, name, options);
      }) as typeof frameDocument.createElement;
      try {
        Object.defineProperty(internals, "searchMatches", {
          configurable: true,
          writable: true,
          value: [{ page: 1, start: 0, length: 7 }],
        });
        Object.defineProperty(internals, "searchActiveIndex", {
          configurable: true,
          writable: true,
          value: 0,
        });
        internals.paintSearchMatches(1);
        expect(walkerCalls).to.be.greaterThan(0);
        expect(rangeCalls).to.be.greaterThan(0);
        expect(elementCalls).to.be.greaterThan(0);
        const mark = textContainer.querySelector<HTMLElement>(
          'mark[part~="search-match"]'
        );
        expect(mark !== null).to.equal(true);
        expect(mark!.ownerDocument === frameDocument).to.equal(true);
      } finally {
        frameDocument.createTreeWalker = originalCreateTreeWalker;
        frameDocument.createRange = originalCreateRange;
        frameDocument.createElement = originalCreateElement;
      }
    } finally {
      window.requestAnimationFrame = originalTopRequestFrame;
      window.cancelAnimationFrame = originalTopCancelFrame;
      frameWindow.getSelection = originalFrameGetSelection;
      contentRoot.remove();
      if (originalDprDescriptor) {
        Object.defineProperty(
          frameWindow,
          "devicePixelRatio",
          originalDprDescriptor
        );
      } else {
        delete (frameWindow as unknown as { devicePixelRatio?: number })
          .devicePixelRatio;
      }
      iframe.remove();
    }
  });

  it("a selection outside the viewer entirely (crossing no shadow boundary back into it) does not emit lr-text-select", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    const outside = document.createElement("div");
    outside.textContent = "text entirely outside the pdf viewer";
    document.body.appendChild(outside);
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const range = document.createRange();
      range.selectNodeContents(outside);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      let fired = false;
      el.addEventListener("lr-text-select", () => {
        fired = true;
      });
      el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true })
      );
      await twoFrames();
      expect(fired).to.be.false;
      selection.removeAllRanges();
    } finally {
      outside.remove();
      restore();
    }
  });

  it("is accessible with highlights present", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.highlights = [{ id: "cite-1", anchor: { kind: "page", page: 1 } }];
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await expect(el).to.be.accessible();
    } finally {
      restore();
    }
  });
});

describe("goToPage", () => {
  it("cancels a pending mount timeout through its scheduling window when adopted", async () => {
    const el = await fixture<LyraPdfViewer>(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    );
    installFakeLoader(el, fakeDocument(1));
    const restoreFetch = stubFetch();
    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    const originalSetTimeout = window.setTimeout;
    const originalClearTimeout = window.clearTimeout;
    const timeoutHandle = 8123;
    const cleared: number[] = [];
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      window.setTimeout = (() => timeoutHandle) as unknown as typeof window.setTimeout;
      window.clearTimeout = ((handle?: number) => {
        if (handle !== undefined) cleared.push(handle);
      }) as typeof window.clearTimeout;
      const pending = (
        el as unknown as { waitForPageMount(page: number): Promise<boolean> }
      ).waitForPageMount(999);
      iframe.contentDocument!.adoptNode(el);
      expect(await pending).to.equal(false);
      expect(cleared).to.include(timeoutHandle);
    } finally {
      window.setTimeout = originalSetTimeout;
      window.clearTimeout = originalClearTimeout;
      el.remove();
      iframe.remove();
      restoreFetch();
    }
  });

  it("waitForPageMount settles from the lr-visible-range-change event", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer
        style="--lr-pdf-viewer-height: 100px;"
      ></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(30));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      const list = el.shadowRoot!.querySelector(
        "lr-virtual-list"
      ) as HTMLElement & { overscan: number };
      // A small height + zero overscan keeps the render window narrow -- page 20 is well outside
      // it, so `waitForPageMount` cannot resolve synchronously and must wait on the event.
      list.overscan = 0;
      await twoFrames();
      const internals = el as unknown as {
        pageCanvases: Map<number, HTMLCanvasElement>;
        waitForPageMount(page: number): Promise<boolean>;
      };
      expect(internals.pageCanvases.has(20)).to.equal(false);
      const pending = internals.waitForPageMount(20);
      // Simulate page 20's canvas mounting, then notify through the event name.
      internals.pageCanvases.set(20, document.createElement("canvas"));
      list.dispatchEvent(
        new CustomEvent("lr-visible-range-change", {
          detail: { start: 19, end: 19 },
          bubbles: true,
          composed: true,
        })
      );
      expect(await pending).to.equal(true);
    } finally {
      restore();
    }
  });

  it("resolves false for an out-of-range page", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(await el.goToPage(0)).to.be.false;
      expect(await el.goToPage(99)).to.be.false;
    } finally {
      restore();
    }
  });

  it("resolves true and updates page for a valid page", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(5));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(await el.goToPage(3)).to.be.true;
      expect(el.page).to.equal(3);
    } finally {
      restore();
    }
  });

  it("waits for a page well outside the initial render window to actually mount (waitForPageMount)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer
        style="--lr-pdf-viewer-height: 100px;"
      ></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(30));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      const list = el.shadowRoot!.querySelector(
        "lr-virtual-list"
      ) as HTMLElement & {
        overscan: number;
        scrollToIndex: (
          index: number,
          options?: {
            align?: "start" | "end" | "auto";
            behavior?: "auto" | "smooth";
          }
        ) => void;
      };
      list.overscan = 0;
      await twoFrames();
      // A small height + zero overscan keeps the render window narrow -- page 20 is well outside it.
      expect(
        list.shadowRoot!.querySelectorAll('[part="page"]').length
      ).to.be.lessThan(15);
      const goToPromise = el.goToPage(20);
      await el.updateComplete; // let goToPage() reach `await this.waitForPageMount(20)` and register its listener
      list.scrollToIndex(19, { align: "start", behavior: "auto" });
      await twoFrames();
      const ok = await goToPromise;
      expect(ok).to.be.true;
      expect(el.page).to.equal(20);
    } finally {
      restore();
    }
  });

  it("resolves true when the scroll keeps progressing for longer than the idle window before the page mounts", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer
        style="--lr-pdf-viewer-height: 100px;"
      ></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(30));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      const list = el.shadowRoot!.querySelector(
        "lr-virtual-list"
      ) as HTMLElement & {
        overscan: number;
        scrollToIndex: (index: number, options?: { align?: "start" | "end" | "auto"; behavior?: "auto" | "smooth" }) => void;
      };
      list.overscan = 0;
      await twoFrames();
      const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      const originalScrollTo = base.scrollTo.bind(base);
      base.scrollTo = (() => {}) as typeof base.scrollTo;
      try {
        const started = Date.now();
        const pending = el.goToPage(20);
        // A progress event every 300ms (inside the 500ms PAGE_MOUNT_IDLE_MS window) keeps the wait alive.
        // wait-reason: real time must outlast the idle window several times over before the page mounts.
        for (let i = 0; i < 4; i++) {
          await new Promise((r) => setTimeout(r, 300));
          list.dispatchEvent(new CustomEvent("lr-visible-range-change", { detail: { start: 19, end: 19 } }));
        }
        base.scrollTo = originalScrollTo;
        list.scrollToIndex(19, { align: "start", behavior: "auto" });
        expect(await pending).to.be.true;
        expect(Date.now() - started).to.be.greaterThan(1000);
        expect(el.page).to.equal(20);
      } finally {
        base.scrollTo = originalScrollTo;
      }
    } finally {
      restore();
    }
  });

  it("resolves false via the fallback timeout when the target page never mounts at all", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer
        style="--lr-pdf-viewer-height: 100px;"
      ></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(30));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      const list = el.shadowRoot!.querySelector(
        "lr-virtual-list"
      ) as HTMLElement & { overscan: number };
      list.overscan = 0;
      await twoFrames();
      const base = list.shadowRoot!.querySelector(
        '[part="base"]'
      ) as HTMLElement;
      const originalScrollTo = base.scrollTo.bind(base);
      // Setting `page` also flips `activeItemId`, which the list would otherwise answer with its own
      // real (asynchronous, physics-driven) scrollActiveIntoView() -- neutralize that so nothing else
      // ever brings page 20 into view or re-fires lr-visible-range-change during this test, leaving
      // waitForPageMount()'s internal 500ms timeout as the only way this can resolve.
      base.scrollTo = (() => {}) as typeof base.scrollTo;
      try {
        const started = Date.now();
        const ok = await el.goToPage(20);
        expect(ok).to.be.false;
        expect(el.page).to.equal(20);
        expect(Date.now() - started).to.be.greaterThan(400);
      } finally {
        base.scrollTo = originalScrollTo;
      }
    } finally {
      restore();
    }
  });
});

describe("getOutline", () => {
  it("maps a nested outline to PdfOutlineItem[], resolving destinations to 1-based pages", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const outline = [
      {
        title: "Chapter 1",
        dest: "dest0",
        items: [{ title: "Section 1.1", dest: "dest1", items: [] }],
      },
    ];
    installFakeLoader(
      el,
      fakeDocumentWithText(["a", "b"], outline) as unknown as ReturnType<
        typeof fakeDocument
      >
    );
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const result = await el.getOutline();
      expect(result).to.deep.equal([
        {
          title: "Chapter 1",
          page: 1,
          children: [{ title: "Section 1.1", page: 2 }],
        },
      ]);
    } finally {
      restore();
    }
  });

  it("resolves [] for a document with no outline", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(
      el,
      fakeDocumentWithText(["a"], null) as unknown as ReturnType<
        typeof fakeDocument
      >
    );
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(await el.getOutline()).to.deep.equal([]);
    } finally {
      restore();
    }
  });

  it("omits page for an unresolvable destination but keeps title/children", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const doc = fakeDocumentWithText(
      ["a"],
      [{ title: "Broken", dest: "missing", items: [] }]
    ) as unknown as Record<string, unknown>;
    doc['getDestination'] = () => Promise.reject(new Error("not found"));
    installFakeLoader(el, doc as unknown as ReturnType<typeof fakeDocument>);
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(await el.getOutline()).to.deep.equal([{ title: "Broken" }]);
    } finally {
      restore();
    }
  });

  it("caps a peer-produced outline at 10,000 items", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const outline = Array.from({ length: 10_001 }, (_unused, index) => ({
      title: `Item ${index}`,
      items: [],
    }));
    installFakeLoader(
      el,
      fakeDocumentWithText(["a"], outline) as unknown as ReturnType<
        typeof fakeDocument
      >
    );
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect((await el.getOutline()).length).to.equal(10_000);
    } finally {
      restore();
    }
  });

  it("caps peer-produced outline nesting at 100 levels", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const root: { title: string; items: unknown[] } = {
      title: "Level 1",
      items: [],
    };
    let cursor = root;
    for (let level = 2; level <= 102; level++) {
      const child: { title: string; items: unknown[] } = {
        title: `Level ${level}`,
        items: [],
      };
      cursor.items = [child];
      cursor = child;
    }
    installFakeLoader(
      el,
      fakeDocumentWithText(["a"], [root]) as unknown as ReturnType<
        typeof fakeDocument
      >
    );
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const outline = await el.getOutline();
      let depth = 0;
      let item = outline[0];
      while (item) {
        depth++;
        item = item.children?.[0];
      }
      expect(depth).to.equal(100);
    } finally {
      restore();
    }
  });

  it("ignores a cyclic peer-produced outline child", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const cyclic: { title: string; items: unknown[] } = {
      title: "Cycle",
      items: [],
    };
    cyclic.items = [cyclic];
    installFakeLoader(
      el,
      fakeDocumentWithText(["a"], [cyclic]) as unknown as ReturnType<
        typeof fakeDocument
      >
    );
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(await el.getOutline()).to.deep.equal([{ title: "Cycle" }]);
    } finally {
      restore();
    }
  });
});

describe('outline peer boundaries', () => {
  it('returns an empty outline when the loaded peer omits optional outline support', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/no-outline-support.pdf';
      await waitFor(el, '[part="toolbar"]');
      expect(await el.getOutline()).to.deep.equal([]);
      expect(el.pageViewerSnapshot.status).to.equal('ready');
    } finally { restore(); }
  });

  it('keeps an untitled leaf when optional outline fields are absent', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocumentWithText(['page'], [{ dest: [0] }]));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/untitled-outline.pdf';
      await waitFor(el, '[part="toolbar"]');
      expect(await el.getOutline()).to.deep.equal([{ title: '', page: 1 }]);
    } finally { restore(); }
  });

  for (const stage of ['outline', 'destination', 'page-index'] as const) {
    for (const action of ['replace', 'clear'] as const) {
      it(`discards an obsolete outline after ${action} during ${stage} resolution`, async () => {
        const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
        const pending = deferred<void>();
        const started = deferred<void>();
        const pause = async (current: typeof stage): Promise<void> => {
          if (current === stage) { started.resolve(); await pending.promise; }
        };
        installFakeLoader(el, {
          ...fakeDocument(3),
          getOutline: async () => {
            await pause('outline');
            return [{ title: 'Old chapter', dest: 'old-destination' }];
          },
          getDestination: async () => { await pause('destination'); return [{ num: 1, gen: 0 }]; },
          getPageIndex: async () => { await pause('page-index'); return 0; },
        } as ReturnType<typeof fakeDocument>);
        const restore = stubFetch();
        try {
          el.src = 'https://example.test/old-outline.pdf';
          await waitFor(el, '[part="toolbar"]');
          const oldOutline = el.getOutline();
          await started.promise;
          if (action === 'replace') {
            installFakeLoader(el, fakeDocumentWithText(['first', 'second'], [{ title: 'New chapter', dest: [1] }]));
            const loaded = oneEvent(el, 'lr-load');
            el.src = 'https://example.test/new-outline.pdf';
            await loaded;
          } else {
            el.src = '';
            await waitUntil(() => el.pageViewerSnapshot.status === 'idle');
          }
          pending.resolve();
          expect(await oldOutline).to.deep.equal([]);
          expect(await el.getOutline()).to.deep.equal(action === 'replace' ? [{ title: 'New chapter', page: 2 }] : []);
          expect(el.pageViewerSnapshot.status).to.equal(action === 'replace' ? 'ready' : 'idle');
        } finally { pending.resolve(); restore(); }
      });
    }
  }
});

describe("search", () => {
  for (const operation of ['search', 'next', 'previous'] as const) {
    it(`stops ${operation} when a search-change listener clears the results`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      installFakeLoader(el, fakeDocument(1));
      const restore = stubFetch();
      try {
        el.src = 'https://example.test/report.pdf';
        await waitFor(el, '[part="toolbar"]');
        if (operation !== 'search') expect(await el.search('demand')).to.equal(1);
        el.addEventListener('lr-search-change', () => el.clearSearch(), { once: true });
        const result = operation === 'search' ? await el.search('demand')
          : operation === 'next' ? await el.searchNext() : await el.searchPrevious();
        expect(result).to.equal(operation === 'search' ? 0 : false);
        expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(0);
        expect(await el.searchNext()).to.equal(false);
      } finally { restore(); }
    });
  }

  it("finds matches across pages, counts them, and navigates with wraparound", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = (page: number) =>
        Promise.resolve(
          page === 1
            ? "the cat sat"
            : page === 2
            ? "no match here"
            : "the CAT ran"
        );
      const count = await el.search("cat");
      expect(count).to.equal(2);
      expect(el.page).to.equal(1); // search() focuses the first match
      let detail:
        | { query: string; matchCount: number; activeIndex: number }
        | undefined;
      el.addEventListener(
        "lr-search-change",
        (e) => (detail = (e as CustomEvent).detail)
      );
      expect(await el.searchNext()).to.be.true;
      expect(detail!.activeIndex).to.equal(1); // advances from match 0 (page 1) to match 1 (page 3)
      expect(el.page).to.equal(3);
      expect(await el.searchNext()).to.be.true;
      expect(el.page).to.equal(1); // wrapped back to the first match
    } finally {
      restore();
    }
  });

  it("finds a match against real (unoverridden) getPageText, whose raw text trails a normalized space", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      // Deliberately does NOT override getPageText -- loadPageText() appends a trailing ' ' after
      // every item (including the last), so normalizeForSearch()'s raw text here genuinely ends in
      // whitespace, exercising its trailing-space trim branch.
      const count = await el.search("demand");
      expect(count).to.equal(1);
      expect(el.page).to.equal(1);
    } finally {
      restore();
    }
  });

  it("normalizes query whitespace with the same rules as document text", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (el as unknown as { getPageText: () => Promise<string> }).getPageText =
        () => Promise.resolve("alpha \n\t beta");
      expect(await el.search("alpha    beta")).to.equal(1);
    } finally {
      restore();
    }
  });

  it("preserves contextual Greek case folding and raw paint offsets", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer locale="el"></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    class GreekTextLayer {
      constructor(private options: { container: HTMLElement }) {}
      render(): Promise<void> {
        const span = document.createElement("span");
        span.textContent = "ΟΣ";
        this.options.container.appendChild(span);
        return Promise.resolve();
      }
      cancel(): void {}
    }
    const page = {
      ...fakePage(1),
      streamTextContent: () => fakeTextContentStream([{ str: 'ΟΣ', hasEOL: false }]),
      getTextContent: () =>
        Promise.resolve({ items: [{ str: "ΟΣ", hasEOL: false }] }),
    };
    const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () =>
        Promise.resolve({
          getDocument: () => ({ promise: Promise.resolve(doc) }),
          GlobalWorkerOptions: { workerSrc: "" },
          TextLayer: GreekTextLayer,
        });
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(await el.search("ος")).to.equal(1);
      const mark = listShadowRoot(el).querySelector(
        'mark[part~="search-match"]'
      );
      expect(mark?.textContent).to.equal("ΟΣ");
    } finally {
      restore();
    }
  });

  it("maps locale-fold expansions back to the complete raw grapheme", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer locale="en"></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    class ExpandedTextLayer {
      constructor(private options: { container: HTMLElement }) {}
      render(): Promise<void> {
        const span = document.createElement("span");
        span.textContent = "İX";
        this.options.container.appendChild(span);
        return Promise.resolve();
      }
      cancel(): void {}
    }
    const page = {
      ...fakePage(1),
      streamTextContent: () => fakeTextContentStream([{ str: 'İX', hasEOL: false }]),
      getTextContent: () =>
        Promise.resolve({ items: [{ str: "İX", hasEOL: false }] }),
    };
    const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () =>
        Promise.resolve({
          getDocument: () => ({ promise: Promise.resolve(doc) }),
          GlobalWorkerOptions: { workerSrc: "" },
          TextLayer: ExpandedTextLayer,
        });
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(await el.search("i\u0307x")).to.equal(1);
      const mark = listShadowRoot(el).querySelector(
        'mark[part~="search-match"]'
      );
      expect(mark?.textContent).to.equal("İX");
    } finally {
      restore();
    }
  });

  it("falls back to the default-locale segmenter when Intl.Segmenter throws RangeError for the query locale (defensive)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer locale="zz"></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    const OriginalSegmenter = Intl.Segmenter;
    class ThrowingSegmenter extends OriginalSegmenter {
      constructor(
        locales?: string | string[],
        options?: Intl.SegmenterOptions
      ) {
        const list = Array.isArray(locales) ? locales : [locales];
        if (list.includes("zz"))
          throw new RangeError("unsupported locale (test double)");
        super(locales, options);
      }
    }
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      Object.defineProperty(Intl, "Segmenter", {
        configurable: true,
        value: ThrowingSegmenter,
      });
      // 'İ' (U+0130) unconditionally case-folds to two UTF-16 units regardless of locale, forcing
      // normalizeForSearch() into its grapheme-segment path -- getSegmenter('zz', ...) throws (the
      // stub above), and searchCaseSegments() must retry with the default-locale segmenter instead
      // of letting the RangeError escape search().
      const count = await el.search("İ");
      expect(count).to.equal(0); // no literal 'İ' in this document -- the point is search() resolves
    } finally {
      Object.defineProperty(Intl, "Segmenter", {
        configurable: true,
        value: OriginalSegmenter,
      });
      restore();
    }
  });

  it("falls back to code-point segmentation when Intl.Segmenter is unavailable (defensive/older engines)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    const OriginalSegmenter = Intl.Segmenter;
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      Object.defineProperty(Intl, "Segmenter", {
        configurable: true,
        value: undefined,
      });
      // Same locale-agnostic 'İ' expansion as above, but with no Segmenter constructor at all --
      // normalizeForSearch() must fall back to plain code-point iteration instead of throwing.
      const count = await el.search("İ");
      expect(count).to.equal(0);
    } finally {
      Object.defineProperty(Intl, "Segmenter", {
        configurable: true,
        value: OriginalSegmenter,
      });
      restore();
    }
  });

  it("falls back to a whole-string refold when a segmenter cannot reconstruct the folded length from its own segments (defensive)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer locale="lt"></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    class SplitTextLayer {
      constructor(private options: { container: HTMLElement }) {}
      render(): Promise<void> {
        const span = document.createElement("span");
        span.textContent = "Íz";
        this.options.container.appendChild(span);
        return Promise.resolve();
      }
      cancel(): void {}
    }
    const page = {
      ...fakePage(1),
      streamTextContent: () => fakeTextContentStream([{ str: 'Íz', hasEOL: false }]),
      getTextContent: () =>
        Promise.resolve({ items: [{ str: "Íz", hasEOL: false }] }),
    };
    const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () =>
        Promise.resolve({
          getDocument: () => ({ promise: Promise.resolve(doc) }),
          GlobalWorkerOptions: { workerSrc: "" },
          TextLayer: SplitTextLayer,
        });
    const restore = stubFetch();
    const OriginalSegmenter = Intl.Segmenter;
    // A real grapheme segmenter keeps "I" and its combining acute accent as one segment, so
    // per-segment folding already reconstructs the whole-string Lithuanian-locale fold length
    // exactly (see "maps locale-fold expansions..." above) -- taking normalizeForSearch()'s cheap
    // running-offset path. This stub deliberately breaks that invariant, splitting every code point
    // into its own segment, to reach the whole-prefix-refold fallback (isolatedLength !== folded
    // .length), simulating a segmenter/case-folding boundary mismatch rather than any real input.
    class CodePointSegmenter {
      constructor(
        _locales?: string | string[],
        _options?: Intl.SegmenterOptions
      ) {}
      segment(input: string): Intl.Segments {
        const results: { segment: string; index: number }[] = [];
        let index = 0;
        for (const codePoint of input) {
          results.push({ segment: codePoint, index });
          index += codePoint.length;
        }
        return results as unknown as Intl.Segments;
      }
    }
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      Object.defineProperty(Intl, "Segmenter", {
        configurable: true,
        value: CodePointSegmenter,
      });
      expect(await el.search("z")).to.equal(1);
      const mark = listShadowRoot(el).querySelector(
        'mark[part~="search-match"]'
      );
      expect(mark?.textContent).to.equal("z");
    } finally {
      Object.defineProperty(Intl, "Segmenter", {
        configurable: true,
        value: OriginalSegmenter,
      });
      restore();
    }
  });

  it("skips a page whose getPageText rejects and keeps scanning the rest", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = (page: number) =>
        page === 2
          ? Promise.reject(new Error("boom"))
          : Promise.resolve(page === 1 ? "the cat sat" : "the CAT ran");
      let detail: { matchCount: number; matchCountExact: boolean } | undefined;
      el.addEventListener("lr-search-change", (event) => {
        detail = event.detail;
      });
      const count = await el.search("cat");
      expect(count).to.equal(2); // page 2 silently skipped, matches on pages 1 and 3 still found
      expect(detail).to.deep.include({ matchCount: 2, matchCountExact: false });
    } finally {
      restore();
    }
  });

  it("reports a retained lower bound when more than 10,000 matches exist", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (el as unknown as { getPageText: () => Promise<string> }).getPageText =
        () => Promise.resolve("x ".repeat(10_001));
      (
        el as unknown as { focusSearchMatch: () => Promise<void> }
      ).focusSearchMatch = () => Promise.resolve();
      let detail: { matchCount: number; matchCountExact: boolean } | undefined;
      el.addEventListener("lr-search-change", (event) => {
        detail = event.detail;
      });

      expect(await el.search("x")).to.equal(10_000);
      expect(detail).to.deep.include({
        matchCount: 10_000,
        matchCountExact: false,
      });
    } finally {
      restore();
    }
  });

  it("rejects an oversized query before reading any page and reports a lower bound", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      let reads = 0;
      (el as unknown as { getPageText: () => Promise<string> }).getPageText =
        () => {
          reads++;
          return Promise.resolve("needle");
        };
      let detail: { matchCount: number; matchCountExact: boolean } | undefined;
      el.addEventListener("lr-search-change", (event) => {
        detail = event.detail;
      });

      expect(await el.search("x".repeat(4_097))).to.equal(0);
      expect(reads).to.equal(0);
      expect(detail).to.deep.include({ matchCount: 0, matchCountExact: false });
    } finally {
      restore();
    }
  });

  it("bounds an otherwise-empty whole-document scan by page count and reports truncation", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1_001));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      let reads = 0;
      (el as unknown as { getPageText: () => Promise<string> }).getPageText =
        () => {
          reads++;
          return Promise.resolve("");
        };
      let detail: { matchCount: number; matchCountExact: boolean } | undefined;
      el.addEventListener("lr-search-change", (event) => {
        detail = event.detail;
      });

      expect(await el.search("absent")).to.equal(0);
      expect(reads).to.equal(1_000);
      expect(detail).to.deep.include({ matchCount: 0, matchCountExact: false });
    } finally {
      restore();
    }
  });

  it("NFC-normalizes search while painting the complete decomposed raw grapheme", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    class DecomposedTextLayer {
      constructor(private options: { container: HTMLElement }) {}
      render(): Promise<void> {
        const span = document.createElement("span");
        span.textContent = "cafe\u0301";
        this.options.container.appendChild(span);
        return Promise.resolve();
      }
      cancel(): void {}
    }
    const page = {
      ...fakePage(1),
      streamTextContent: () => fakeTextContentStream([{ str: 'café', hasEOL: false }]),
      getTextContent: () =>
        Promise.resolve({ items: [{ str: "cafe\u0301", hasEOL: false }] }),
    };
    const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () =>
        Promise.resolve({
          getDocument: () => ({ promise: Promise.resolve(doc) }),
          GlobalWorkerOptions: { workerSrc: "" },
          TextLayer: DecomposedTextLayer,
        });
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(await el.search("café")).to.equal(1);
      expect(
        listShadowRoot(el).querySelector('mark[part~="search-match"]')
          ?.textContent
      ).to.equal("cafe\u0301");
    } finally {
      restore();
    }
  });

  it("retains at most 200 live painted search ranges around the active result", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const container = document.createElement("div");
    const span = document.createElement("span");
    span.textContent = "x ".repeat(300);
    container.appendChild(span);
    const internals = el as unknown as {
      textLayerContainers: Map<number, HTMLElement>;
      searchMatches: Array<{ page: number; start: number; length: number }>;
      searchActiveIndex: number;
      paintSearchMatches(page: number): void;
    };
    internals.textLayerContainers.set(1, container);
    internals.searchMatches = Array.from({ length: 300 }, (_, index) => ({
      page: 1,
      start: index * 2,
      length: 1,
    }));
    internals.searchActiveIndex = 299;

    internals.paintSearchMatches(1);

    expect(
      container.querySelectorAll('mark[part~="search-match"]').length
    ).to.be.at.most(200);
    expect(
      container.querySelector('mark[part~="search-match-active"]')?.textContent
    ).to.equal("x");
  });

  it("searchPrevious wraps backward across matches", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = (page: number) =>
        Promise.resolve(
          page === 1
            ? "the cat sat"
            : page === 2
            ? "no match here"
            : "the CAT ran"
        );
      expect(await el.search("cat")).to.equal(2);
      expect(el.page).to.equal(1);
      expect(await el.searchPrevious()).to.be.true;
      expect(el.page).to.equal(3); // wraps backward from the first match to the last
    } finally {
      restore();
    }
  });

  it("an empty query resolves 0 matches and behaves like clearSearch", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = () => Promise.resolve("the cat sat on the mat");
      expect(await el.search("  ")).to.equal(0);
      expect(await el.searchNext()).to.be.false;
      expect(await el.searchPrevious()).to.be.false;
    } finally {
      restore();
    }
  });

  it("never adds a search match to highlights, and clearSearch removes painted marks", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = () => Promise.resolve("the cat sat on the mat");
      await el.search("at");
      await el.updateComplete;
      expect(el.highlights).to.deep.equal([]);
      expect(
        listShadowRoot(el).querySelectorAll('[part~="search-match"]').length
      ).to.be.greaterThan(0);
      el.clearSearch();
      await el.updateComplete;
      expect(
        listShadowRoot(el).querySelectorAll('[part~="search-match"]').length
      ).to.equal(0);
    } finally {
      restore();
    }
  });

  it("announces one canonical empty search state when src replaces a searched document", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitUntil(() => el.pageViewerSnapshot.status === "ready");
      expect(await el.search("page")).to.equal(2);
      const details: unknown[] = [];
      el.addEventListener("lr-search-change", (event) => details.push(event.detail));
      el.src = "https://example.test/other.pdf";
      await el.updateComplete;
      expect(details).to.deep.equal([
        { query: "", matchCount: 0, matchCountExact: true, activeIndex: -1 },
      ]);
      // A second replacement with no search state left to clear stays silent.
      el.src = "https://example.test/third.pdf";
      await el.updateComplete;
      expect(details).to.have.lengthOf(1);
    } finally {
      restore();
    }
  });

  it("clearSearch resets lr-search-change to a 0/-1 state", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = () => Promise.resolve("the cat sat on the mat");
      await el.search("cat");
      const eventPromise = oneEvent(el, "lr-search-change");
      el.clearSearch();
      expect((await eventPromise).detail).to.deep.equal({
        query: "",
        matchCount: 0,
        matchCountExact: true,
        activeIndex: -1,
      });
    } finally {
      restore();
    }
  });

  it("is accessible with an active search match painted", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = () => Promise.resolve("the cat sat on the mat");
      await el.search("cat");
      await expect(el).to.be.accessible();
    } finally {
      restore();
    }
  });

  it("back-compat: toolbar/page/zoom rendering is unchanged when search is never called", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(
        el.shadowRoot!.querySelector('[part="page-indicator"]')!.textContent
      ).to.equal("Page 1 of 3");
      expect(
        listShadowRoot(el).querySelectorAll('[part~="search-match"]').length
      ).to.equal(0);
    } finally {
      restore();
    }
  });

  it("paints both matches when the term repeats within a single text-layer node (regression)", async () => {
    // A real PDF page renders one <span> per text item; when a search term occurs twice inside the
    // same item ("aab" at offsets 0 and 3 of "aabaab", non-overlapping since search() advances by the
    // query length), both matches land in one physical text-layer Text node. paintSearchMatches() used
    // to throw an uncaught IndexSizeError from setStart()/setEnd() painting the second match, because
    // wrapping the first one with surroundContents() splits/shrinks the node out from under the second
    // match's precomputed offset. This single-span, no-trailing-whitespace TextLayer stand-in (unlike
    // the shared FakeTextLayer, which inserts an extra whitespace Text node per word) keeps the DOM and
    // getPageText() coordinate spaces exactly aligned so the two matches are provably in one node.
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    class SingleSpanTextLayer {
      constructor(private options: { container: HTMLElement }) {}
      render(): Promise<void> {
        const span = document.createElement("span");
        span.textContent = "aabaab";
        this.options.container.appendChild(span);
        return Promise.resolve();
      }
      cancel(): void {}
    }
    const doc = {
      numPages: 1,
      getPage: (pageNumber: number) =>
        Promise.resolve({
          ...fakePage(pageNumber),
          streamTextContent: () => fakeTextContentStream([{ str: 'aabaab', hasEOL: false }]),
          getTextContent: () =>
            Promise.resolve({ items: [{ str: "aabaab", hasEOL: false }] }),
        }),
    };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () =>
        Promise.resolve({
          getDocument: () => ({ promise: Promise.resolve(doc) }),
          GlobalWorkerOptions: { workerSrc: "" },
          TextLayer: SingleSpanTextLayer,
        });
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const count = await el.search("aab"); // used to reject with an uncaught IndexSizeError
      expect(count).to.equal(2);
      const marks = listShadowRoot(el).querySelectorAll(
        'mark[part~="search-match"]'
      );
      expect(marks.length).to.equal(2);
      expect(Array.from(marks).map((mark) => mark.textContent)).to.deep.equal([
        "aab",
        "aab",
      ]);
    } finally {
      restore();
    }
  });

  it("skips an injected overlapping match instead of throwing out of the rest of a page's paint pass (defensive)", async () => {
    // search() itself only ever produces non-overlapping same-page matches (each scan resumes past
    // the previous match's end), so this state is unreachable through the public API -- it's reached
    // here the same way the "adopted document" test above reaches internal state directly, to prove
    // paintSearchMatches()'s own setStart()/setEnd() try/catch (not just the "repeats within a single
    // node" regression above, where every match's offset still lands in range) survives a match whose
    // offset is stale/out-of-range against the node a *previous* match's surroundContents() already
    // split, instead of throwing an uncaught IndexSizeError out of the whole page's paint pass.
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      await waitUntil(
        () =>
          listShadowRoot(el).querySelector('[part="text-layer"] span') !== null
      );
      const internals = el as unknown as {
        searchMatches: unknown;
        searchActiveIndex: number;
        paintSearchMatches(page: number): void;
      };
      // The first rendered word is "Overall" (7 raw chars). [0,5) and [2,7) overlap within it.
      Object.defineProperty(internals, "searchMatches", {
        configurable: true,
        writable: true,
        value: [
          { page: 1, start: 0, length: 5 },
          { page: 1, start: 2, length: 5 },
        ],
      });
      Object.defineProperty(internals, "searchActiveIndex", {
        configurable: true,
        writable: true,
        value: 0,
      });
      expect(() => internals.paintSearchMatches(1)).not.to.throw();
      const marks = listShadowRoot(el).querySelectorAll(
        'mark[part~="search-match"]'
      );
      expect(marks.length).to.equal(1); // only the first, valid match painted; the overlapping one was skipped
      expect(marks[0]?.textContent).to.equal("Overa");
    } finally {
      restore();
    }
  });

  it('bounds streamed peer text before both extraction and TextLayer rendering', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const oversizedItems = new Array(20_001).fill({
      str: 'x',
      hasEOL: false,
      fontName: 'f1',
    });
    let sourceCancels = 0;
    const stream = (): ReadableStream<unknown> => new ReadableStream({
      start(controller) {
        controller.enqueue({
          items: oversizedItems,
          styles: { f1: { fontFamily: 'sans-serif', ascent: 1 } },
          lang: 'en',
        });
        controller.enqueue({ items: [{ str: 'must-not-pass' }], styles: {} });
      },
      cancel() {
        sourceCancels++;
      },
    });
    class ConsumingTextLayer {
      static renderedItems = 0;
      constructor(private options: { textContentSource: ReadableStream<unknown> }) {}
      async render(): Promise<void> {
        const reader = this.options.textContentSource.getReader();
        for (;;) {
          const result = await reader.read();
          if (result.done) break;
          const value = result.value as { items?: unknown[] };
          ConsumingTextLayer.renderedItems += value.items?.length ?? 0;
        }
      }
      cancel(): void {}
    }
    const page = {
      ...fakePage(1),
      streamTextContent: stream,
      getTextContent: () => Promise.reject(new Error('stream path should be used')),
    };
    const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
      Promise.resolve({
        getDocument: () => ({ promise: Promise.resolve(doc) }),
        GlobalWorkerOptions: { workerSrc: '' },
        TextLayer: ConsumingTextLayer,
      });
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/bounded.pdf';
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => ConsumingTextLayer.renderedItems > 0);
      const text = await el.getPageText(1);
      expect(ConsumingTextLayer.renderedItems).to.equal(20_000);
      expect(text.length).to.equal(40_000);
      expect(sourceCancels).to.be.greaterThan(1);
      expect(
        (el as unknown as { pageTextTruncated: Set<number> }).pageTextTruncated.has(1)
      ).to.be.true;
    } finally {
      restore();
    }
  });

  // PDF.js merges every chunk's `styles` into one document-wide style cache with `Object.assign`, so
  // an own property whose value is `undefined` overwrites -- and destroys -- a good style an earlier
  // chunk already contributed. A font is introduced once and then referenced by later chunks that no
  // longer carry it, which is exactly this shape. `hasOwnProperty` rather than a `=== undefined`
  // comparison is the whole point: the latter cannot tell "absent" from "present but undefined".
  it('never copies a font absent from a later chunk as an own undefined style property', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const enqueued: Record<string, unknown>[] = [];
    class RecordingTextLayer {
      constructor(private options: { textContentSource: ReadableStream<unknown> }) {}
      async render(): Promise<void> {
        const reader = this.options.textContentSource.getReader();
        for (;;) {
          const result = await reader.read();
          if (result.done) break;
          const value = result.value as { styles?: Record<string, unknown> };
          enqueued.push(value.styles ?? {});
        }
      }
      cancel(): void {}
    }
    const page = {
      ...fakePage(1),
      streamTextContent: () => new ReadableStream({
        start(controller) {
          controller.enqueue({
            items: [{ str: 'alpha', hasEOL: false, fontName: 'f1' }],
            styles: { f1: { fontFamily: 'sans-serif', ascent: 1 }, f2: null },
            lang: 'en',
          });
          // `f1` was introduced by the chunk above and is absent here; `f2` is present but falsy, so
          // a truthiness guard would wrongly drop it.
          controller.enqueue({
            items: [
              { str: 'beta', hasEOL: false, fontName: 'f1' },
              { str: 'gamma', hasEOL: false, fontName: 'f2' },
            ],
            styles: { f2: null },
            lang: 'en',
          });
          controller.close();
        },
      }),
    };
    const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
      Promise.resolve({
        getDocument: () => ({ promise: Promise.resolve(doc) }),
        GlobalWorkerOptions: { workerSrc: '' },
        TextLayer: RecordingTextLayer,
      });
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/style-cache.pdf';
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => enqueued.length >= 2);
      const [firstStyles, secondStyles] = enqueued as [Record<string, unknown>, Record<string, unknown>];
      expect(
        Object.prototype.hasOwnProperty.call(firstStyles, 'f1'),
        'introducing chunk keeps its own font style',
      ).to.be.true;
      expect(
        Object.prototype.hasOwnProperty.call(secondStyles, 'f1'),
        'later chunk must not republish an absent font as undefined',
      ).to.be.false;
      expect(
        Object.prototype.hasOwnProperty.call(secondStyles, 'f2'),
        'a present-but-falsy font style must still be copied',
      ).to.be.true;
      expect(secondStyles['f2']).to.equal(null);
    } finally {
      restore();
    }
  });

  it('fails closed instead of materializing the unbounded getTextContent fallback', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const doc = fakeDocument(1);
    installFakeLoader(el, doc);
    const restore = stubFetch();
    let fallbackCalls = 0;
    try {
      el.src = 'https://example.test/no-stream.pdf';
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const malformedDocument = doc as unknown as { getPage: () => Promise<unknown> };
      malformedDocument.getPage = () => Promise.resolve({
        ...fakePage(1),
        streamTextContent: () => ({ not: 'a stream' }),
        getTextContent: () => {
          fallbackCalls++;
          return Promise.resolve({ items: [{ str: 'unbounded' }] });
        },
      });
      let rejected = false;
      try {
        await el.getPageText(1);
      } catch {
        rejected = true;
      }
      expect(rejected).to.be.true;
      expect(fallbackCalls).to.equal(0);
    } finally {
      restore();
    }
  });

  it('converts an opaque non-stream TextLayer source into a bounded empty stream', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    let receivedReadableStream = false;
    let amplifiedOpaqueSource = false;
    class InspectingTextLayer {
      constructor(private options: { textContentSource: unknown; container: HTMLElement }) {}
      async render(): Promise<void> {
        const source = this.options.textContentSource;
        if (!source || typeof source !== 'object' || !('getReader' in source)) {
          amplifiedOpaqueSource = true;
          for (let index = 0; index < 20_001; index++) {
            this.options.container.append(document.createElement('span'));
          }
          return;
        }
        receivedReadableStream = true;
        const reader = (source as ReadableStream<unknown>).getReader();
        expect((await reader.read()).done).to.be.true;
      }
      cancel(): void {}
    }
    const page = {
      ...fakePage(1),
      streamTextContent: () => ({ opaque: true }),
    };
    const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
      Promise.resolve({
        getDocument: () => ({ promise: Promise.resolve(doc) }),
        GlobalWorkerOptions: { workerSrc: '' },
        TextLayer: InspectingTextLayer,
      });
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/opaque-text-layer.pdf';
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => receivedReadableStream);
      expect(amplifiedOpaqueSource).to.be.false;
      expect(listShadowRoot(el).querySelectorAll('[part="text-layer"] span').length).to.equal(0);
    } finally {
      restore();
    }
  });

  it('admits at most 64 concurrent page-text streams and cancels them on disconnect', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const doc = fakeDocument(65);
    installFakeLoader(el, doc);
    const restore = stubFetch();
    let activeStreams = 0;
    let peakStreams = 0;
    let cancelledStreams = 0;
    try {
      el.src = 'https://example.test/concurrent-text.pdf';
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      doc.getPage = (pageNumber: number) => Promise.resolve({
        ...fakePage(pageNumber),
        streamTextContent: () => new ReadableStream({
          start() {
            activeStreams++;
            peakStreams = Math.max(peakStreams, activeStreams);
          },
          cancel() {
            activeStreams--;
            cancelledStreams++;
          },
        }),
      });
      const reads: Promise<unknown>[] = [];
      for (let page = 1; page <= 65; page++) reads.push(el.getPageText(page).catch((error) => error));
      await aTimeout(0);
      expect(peakStreams).to.be.at.most(64);
      expect(activeStreams).to.equal(64);
      expect((el as unknown as { pageTextCache: Map<number, unknown> }).pageTextCache.size).to.equal(64);
      el.remove();
      await Promise.all(reads);
      expect(activeStreams).to.equal(0);
      expect(cancelledStreams).to.equal(64);
    } finally {
      if (document.body.contains(el)) el.remove();
      restore();
    }
  });

  it('keeps a replacement page-text promise when an evicted predecessor rejects late', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="120px"></lr-pdf-viewer>`);
    const firstPage = deferred<ReturnType<typeof fakePage>>();
    const secondPage = deferred<ReturnType<typeof fakePage>>();
    let getPageCalls = 0;
    installFakeLoader(el, {
      numPages: 65,
      getPage(page) {
        if (page !== 65) return Promise.resolve(fakePage(page));
        return ++getPageCalls === 1 ? firstPage.promise : secondPage.promise;
      },
    });
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/cache-aba.pdf';
      await waitFor(el, '[part="toolbar"]');
      const stale = el.getPageText(65).catch((error: unknown) => error);
      for (let page = 1; page <= 64; page++) await el.getPageText(page);

      const current = el.getPageText(65);
      expect(getPageCalls).to.equal(2);
      secondPage.resolve({
        ...fakePage(65),
        streamTextContent: () => fakeTextContentStream([{ str: 'current' }]),
      });
      expect(await current).to.equal('current ');

      const failure = new Error('retired page');
      firstPage.reject(failure);
      expect(await stale === failure).to.equal(true);
      expect(await el.getPageText(65)).to.equal('current ');
      expect(getPageCalls).to.equal(2);
    } finally {
      restore();
    }
  });

  it('does not open a stale page-text stream when an evicted page lookup resolves late', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="120px"></lr-pdf-viewer>`);
    const pending = deferred<ReturnType<typeof fakePage>>();
    let opens = 0;
    installFakeLoader(el, {
      numPages: 65,
      getPage(page) {
        return page === 65 ? pending.promise : Promise.resolve(fakePage(page));
      },
    });
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/retired-text.pdf';
      await waitFor(el, '[part="toolbar"]');
      const retired = el.getPageText(65).catch((error: unknown) => error);
      for (let page = 1; page <= 64; page++) await el.getPageText(page);

      pending.resolve({
        ...fakePage(65),
        streamTextContent: () => {
          opens++;
          return fakeTextContentStream([{ str: 'Fresh text' }]);
        },
      });
      const failure = await retired;
      expect(failure).to.be.instanceOf(DOMException);
      expect((failure as DOMException).name).to.equal('AbortError');
      expect(opens).to.equal(0);
      expect(await el.getPageText(65)).to.equal('Fresh text ');
      expect(opens).to.equal(1);
    } finally {
      restore();
    }
  });

  it('evicts truncated-page metadata with the 64-page text cache', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const oversizedItems = new Array(20_001).fill({ str: 'x', hasEOL: false });
    const doc = {
      numPages: 65,
      getPage: (pageNumber: number) => Promise.resolve({
        ...fakePage(pageNumber),
        streamTextContent: () => fakeTextContentStream(oversizedItems),
        getTextContent: () => Promise.resolve({ items: oversizedItems }),
      }),
    };
    class NoopTextLayer {
      render(): Promise<void> { return Promise.resolve(); }
      cancel(): void {}
    }
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
      Promise.resolve({
        getDocument: () => ({ promise: Promise.resolve(doc) }),
        GlobalWorkerOptions: { workerSrc: '' },
        TextLayer: NoopTextLayer,
      });
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/truncated-pages.pdf';
      await waitFor(el, '[part="toolbar"]');
      for (let page = 1; page <= 65; page++) await el.getPageText(page);
      const internals = el as unknown as {
        pageTextCache: Map<number, unknown>;
        pageTextTruncated: Set<number>;
      };
      expect(internals.pageTextCache.size).to.equal(64);
      expect(internals.pageTextTruncated.size).to.equal(64);
      expect(internals.pageTextTruncated.has(1)).to.be.false;
      expect(internals.pageTextTruncated.has(65)).to.be.true;
    } finally {
      restore();
    }
  });

  it('evicts completed caller-owned thumbnail canvases from render-version tracking', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/thumbnails.pdf';
      await waitFor(el, '[part="toolbar"]');
      for (let index = 0; index < 25; index++) {
        expect(await el.renderPageThumbnail(1, document.createElement('canvas'))).to.be.true;
      }
      const internals = el as unknown as {
        thumbnailRenderTasks: Map<HTMLCanvasElement, unknown>;
        thumbnailRenderVersions: Map<HTMLCanvasElement, number>;
      };
      expect(internals.thumbnailRenderTasks.size).to.equal(0);
      expect(internals.thumbnailRenderVersions.size).to.equal(0);
    } finally {
      restore();
    }
  });

  it('deletes unmounted page generations without allowing an old render to win after remount', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const doc = fakeDocument(1);
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/remount.pdf';
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const firstPage = deferred<ReturnType<typeof fakePage>>();
      const secondPage = deferred<ReturnType<typeof fakePage>>();
      let calls = 0;
      doc.getPage = () => ++calls === 1 ? firstPage.promise : secondPage.promise;
      const internals = el as unknown as {
        pageCanvasRef(page: number): (element: Element | undefined) => void;
        pageRenderVersions: Map<number, number>;
      };
      const firstCanvas = document.createElement('canvas');
      const firstRef = internals.pageCanvasRef(42);
      firstRef(firstCanvas);
      firstRef(undefined);
      expect(internals.pageRenderVersions.has(42)).to.be.false;

      let oldRenders = 0;
      let currentRenders = 0;
      const secondCanvas = document.createElement('canvas');
      const secondRef = internals.pageCanvasRef(42);
      secondRef(secondCanvas);
      secondPage.resolve({
        ...fakePage(42),
        render: () => {
          currentRenders++;
          return { promise: Promise.resolve(), cancel: () => {} };
        },
      });
      await aTimeout(0);
      firstPage.resolve({
        ...fakePage(42),
        render: () => {
          oldRenders++;
          return { promise: Promise.resolve(), cancel: () => {} };
        },
      });
      await aTimeout(0);
      expect({ oldRenders, currentRenders }).to.deep.equal({ oldRenders: 0, currentRenders: 1 });
      secondRef(undefined);
      expect(internals.pageRenderVersions.has(42)).to.be.false;
    } finally {
      restore();
    }
  });

  it('does not let a stale successful page render hide the latest page error', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/render-race.pdf';
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const canvas = listShadowRoot(el).querySelector('[part="page-canvas"]') as HTMLCanvasElement;
      const fallback = canvas.parentElement!.querySelector('[part~="page-error"]') as HTMLElement;
      const firstDone = deferred<void>();
      const secondDone = deferred<void>();
      let pageCalls = 0;
      const doc = (el as unknown as {
        loadState: { kind: 'ready'; doc: ReturnType<typeof fakeDocument> };
      }).loadState.doc;
      doc.getPage = () => Promise.resolve({
        ...fakePage(1),
        render: () => ({
          promise: ++pageCalls === 1 ? firstDone.promise : secondDone.promise,
          cancel: () => {},
        }),
      });
      const renderPage = (el as unknown as {
        renderPage(page: number, target: HTMLCanvasElement): Promise<void>;
      }).renderPage.bind(el);
      const stale = renderPage(1, canvas);
      await aTimeout(0);
      const current = renderPage(1, canvas);
      await aTimeout(0);
      secondDone.reject(new Error('latest failed'));
      await current;
      expect(fallback.hidden).to.be.false;
      firstDone.resolve();
      await stale;
      expect(fallback.hidden).to.be.false;
      expect(fallback.getAttribute('part')).to.contain('page-error-visible');
    } finally {
      restore();
    }
  });

  it('resets search coordinates on disconnect before reloading the same src', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/reconnect-search.pdf';
      await waitFor(el, '[part="toolbar"]');
      (el as unknown as { getPageText(page: number): Promise<string> }).getPageText = () =>
        Promise.resolve('cat');
      expect(await el.search('cat')).to.equal(1);
      el.remove();
      await aTimeout(0); // the search reset happens once the element has really left
      expect(await el.searchNext()).to.be.false;
      const detached = (el as unknown as {
        searchState: { query: string; matches: unknown[]; activeIndex: number };
      }).searchState;
      expect(detached.query).to.equal('');
      expect(detached.matches).to.deep.equal([]);
      expect(detached.activeIndex).to.equal(-1);
      document.body.appendChild(el);
      await waitUntil(() => el.pageViewerSnapshot.status === 'ready');
      expect(await el.searchNext()).to.be.false;
    } finally {
      if (document.body.contains(el)) el.remove();
      restore();
    }
  });

  it('builds one exact mounted-page scope from nested text nodes without textContent duplication', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    const firstRun = document.createElement('span');
    firstRun.append('hel');
    const emphasis = document.createElement('em');
    emphasis.append('lo');
    firstRun.append(emphasis);
    const nestedRun = document.createElement('span');
    nestedRun.append('!');
    firstRun.append(nestedRun);
    const secondRun = document.createElement('span');
    secondRun.append('world');
    container.append(firstRun, secondRun);
    const scope = (el as unknown as {
      buildMountedPageScope(target: HTMLElement): { text: string; segments: unknown[]; truncated: boolean };
    }).buildMountedPageScope(container);
    expect(scope.text).to.equal('hello! world');
    expect(scope.segments.length).to.equal(4);
    expect(scope.truncated).to.be.false;
  });

  it('applies the candidate and 100-item budgets globally without page-one starvation', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const canvasOne = document.createElement('canvas');
    const canvasTwo = document.createElement('canvas');
    const internals = el as unknown as {
      loadState: unknown;
      pageCanvases: Map<number, HTMLCanvasElement>;
      textLayerContainers: Map<number, HTMLElement>;
      pageHighlightItems: Map<number, Array<{ id: string }>>;
      resolveMountedPageHighlights(): void;
    };
    internals.loadState = { kind: 'ready', doc: fakeDocument(2), pageCount: 2 };
    internals.pageCanvases.set(1, canvasOne);
    internals.pageCanvases.set(2, canvasTwo);
    internals.textLayerContainers.set(1, document.createElement('div'));
    internals.textLayerContainers.set(2, document.createElement('div'));
    el.highlights = Array.from({ length: 1_000 }, (_, index) => ({
      id: `page-two-${index}`,
      anchor: { kind: 'page' as const, page: 2 },
    }));
    el.activeHighlightId = 'page-two-999';
    internals.resolveMountedPageHighlights();
    expect(internals.pageHighlightItems.get(1)).to.deep.equal([]);
    expect(internals.pageHighlightItems.get(2)!.length).to.equal(100);
    expect(internals.pageHighlightItems.get(2)!.some(({ id }) => id === 'page-two-999')).to.be.true;
  });

  it('caps one cross-node search match at 200 marks and clears it without recursive normalize', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    const span = document.createElement('span');
    for (let index = 0; index < 200; index++) span.appendChild(document.createTextNode('x'));
    container.append(span);
    let normalizeCalls = 0;
    span.normalize = () => { normalizeCalls++; };
    const internals = el as unknown as {
      textLayerContainers: Map<number, HTMLElement>;
      searchMatches: Array<{ page: number; start: number; length: number }>;
      searchActiveIndex: number;
      paintSearchMatches(page: number): void;
      clearSearchPaint(container?: HTMLElement): void;
    };
    internals.textLayerContainers.set(1, container);
    internals.searchMatches = [{ page: 1, start: 0, length: 200 }];
    internals.searchActiveIndex = 0;
    internals.paintSearchMatches(1);
    expect(container.querySelectorAll('mark[part~="search-match"]').length).to.equal(200);
    internals.clearSearchPaint(container);
    expect(normalizeCalls).to.equal(0);
    expect(span.textContent).to.equal('x'.repeat(200));
    expect(span.childNodes.length).to.equal(1);

    span.replaceChildren(...new Array(201).fill(undefined).map(() => document.createTextNode('x')));
    internals.searchMatches = [{ page: 1, start: 0, length: 201 }];
    internals.paintSearchMatches(1);
    expect(container.querySelectorAll('mark[part~="search-match"]').length).to.equal(0);
  });

  it('refuses a tiny search match when splitting its full Text node exceeds the work budget', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    const span = document.createElement('span');
    const source = document.createTextNode(`x${'y'.repeat(1_000_000)}`);
    span.append(source);
    container.append(span);
    const internals = el as unknown as {
      textLayerContainers: Map<number, HTMLElement>;
      searchMatches: Array<{ page: number; start: number; length: number }>;
      searchActiveIndex: number;
      paintSearchMatches(page: number): void;
    };
    internals.textLayerContainers.set(1, container);
    internals.searchMatches = [{ page: 1, start: 0, length: 1 }];
    internals.searchActiveIndex = 0;
    internals.paintSearchMatches(1);
    expect(container.querySelectorAll('mark[part~="search-match"]').length).to.equal(0);
    expect(span.childNodes.length).to.equal(1);
    expect(source.data.length).to.equal(1_000_001);
  });

  it("re-runs the active search and invalidates cached text indexes after an effective locale change", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      let getPageTextCalls = 0;
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = (page: number) => {
        getPageTextCalls++;
        return Promise.resolve(page === 1 ? "the cat sat" : "");
      };
      expect(await el.search("cat")).to.equal(1);
      const callsBefore = getPageTextCalls;

      el.locale = "fr";
      await waitUntil(() => getPageTextCalls > callsBefore);
      expect(getPageTextCalls).to.equal(callsBefore + 1);
      const state = el as unknown as { searchMatches: unknown[] };
      expect(state.searchMatches).to.have.lengthOf(1); // the re-run search still finds the match
    } finally {
      restore();
    }
  });

  it("does not re-run an empty search after a locale change", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      let getPageTextCalls = 0;
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = (page: number) => {
        getPageTextCalls++;
        return Promise.resolve(page === 1 ? "the cat sat" : "");
      };
      el.locale = "fr";
      await el.updateComplete;
      await twoFrames();
      expect(getPageTextCalls, "no active query -> locale change must not trigger a scan").to.equal(0);
    } finally {
      restore();
    }
  });

  it("aborts a stale search scan when a newer search() call supersedes it", async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(2));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = (page: number) =>
        Promise.resolve(page === 1 ? "apple pie" : "banana bread");
      const stale = el.search("apple");
      const fresh = await el.search("banana");
      await stale;
      expect(fresh).to.equal(1);
    } finally {
      restore();
    }
  });
});

describe("registry registration", () => {
  it("registers exact and filename PDF matches as a lazy renderer", async () => {
    const exact = findDocumentRenderer({
      name: "a.pdf",
      mimeType: "application/pdf",
      src: "https://example.test/a.pdf",
    });
    expect(exact).to.exist;
    expect(exact!.render).to.be.undefined;
    expect(exact!.load).to.exist;
    expect(exact!.capabilities?.search).to.be.true;
    expect(exact!.capabilities?.anchors).to.deep.equal([
      "page",
      "text-quote",
      "region",
    ]);
    expect(exact!.capabilities?.textSelect).to.be.true;
    expect(
      findDocumentRenderer({
        name: "a.pdf",
        mimeType: "application/octet-stream",
        src: "https://example.test/a.pdf",
      })
    ).to.equal(exact);
    expect(
      findDocumentRenderer({
        name: "a.csv",
        mimeType: "text/csv",
        src: "https://example.test/a.csv",
      })
    ).to.not.exist;
    const resolved = await loadDocumentRenderer(exact!);
    const template = resolved.render!({
      name: "a.pdf",
      mimeType: "application/pdf",
      src: "https://example.test/a.pdf",
    }) as { strings: readonly string[] };
    expect(template.strings.join("")).to.contain("lr-pdf-viewer");
  });
});

describe("styling", () => {
  it("changes a rendered toolbar button under real pointer hover", async () => {
    const el = await fixture<LyraPdfViewer>(html`
      <lr-pdf-viewer
        style="--lr-pdf-viewer-toolbar-button-hover-bg: rgb(1, 2, 3)"
      ></lr-pdf-viewer>
    `);
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/report.pdf';
      await waitFor(el, '[part="toolbar"]');
      const button = el.shadowRoot!.querySelector(
        '[part="next-button"]',
      ) as HTMLButtonElement;
      await hoverUntilMatched(button, 'the PDF toolbar button never registered :hover');
      // background-color eases over --lr-transition-fast, so "differs from resting" alone would
      // match a mid-interpolation frame -- poll for the exact settled hover value instead.
      await waitUntil(
        () => getComputedStyle(button).backgroundColor === 'rgb(1, 2, 3)',
        'the PDF toolbar button never entered its rendered hover state',
      );
      el.style.setProperty('--lr-viewer-pager-button-hover-bg', 'rgb(4, 5, 6)');
      await waitUntil(
        () => getComputedStyle(button).backgroundColor === 'rgb(4, 5, 6)',
        'the PDF pager did not use the shared hover token',
      );
    } finally {
      await resetMouse();
      restore();
    }
  });

  it('lets --lr-pdf-viewer-toolbar-bg override the default brand-quiet toolbar background', async () => {
    const el = await fixture<LyraPdfViewer>(html`
      <lr-pdf-viewer style="--lr-pdf-viewer-toolbar-bg: rgb(7, 8, 9)"></lr-pdf-viewer>
    `);
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/report.pdf';
      await waitFor(el, '[part="toolbar"]');
      const toolbar = el.shadowRoot!.querySelector('[part="toolbar"]') as HTMLElement;
      expect(getComputedStyle(toolbar).backgroundColor).to.equal('rgb(7, 8, 9)');
    } finally {
      restore();
    }
  });

  it('honors the composite focus-ring shorthand on rendered toolbar buttons', async () => {
    const el = await fixture<LyraPdfViewer>(html`
      <lr-pdf-viewer style="--lr-focus-ring: 5px dashed rgb(1, 2, 3)"></lr-pdf-viewer>
    `);
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/report.pdf';
      await waitFor(el, '[part="toolbar"]');
      const button = el.shadowRoot!.querySelector('[part="next-button"]') as HTMLButtonElement;
      await focusByKeyboard(button);
      expect(button.matches(':focus-visible')).to.equal(true);
      const computed = getComputedStyle(button);
      expect(computed.outlineStyle).to.equal('dashed');
      expect(computed.outlineWidth).to.equal('5px');
      expect(computed.outlineColor).to.equal('rgb(1, 2, 3)');
    } finally {
      restore();
    }
  });

  it('bounds page and thumbnail canvas backing stores while keeping their CSS size', async () => {
    // A hostile or large-format MediaBox: 14,400 x 14,400 pt pages, and a 1 x 10,000 pt sliver.
    const hugePage = (pageNumber: number) => ({
      ...fakePage(pageNumber),
      getViewport: ({ scale = 1 }: { scale?: number } = {}) => pageNumber === 2
        ? { width: 1 * scale, height: 10_000 * scale, scale }
        : { width: 14_400 * scale, height: 14_400 * scale, scale },
    });
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, { numPages: 2, getPage: (pageNumber: number) => Promise.resolve(hugePage(pageNumber)) } as never);
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/huge.pdf';
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot
        ?.querySelector('[part="page"] canvas') != null);
      const canvas = listShadowRoot(el).querySelector('[part="page"] canvas') as HTMLCanvasElement;
      await waitUntil(() => canvas.width > 1);
      expect(canvas.width * canvas.height).to.be.at.most(16_777_216);
      expect(Math.max(canvas.width, canvas.height)).to.be.at.most(16_384);
      expect(canvas.style.width).to.equal('14400px');

      const thumbnail = document.createElement('canvas');
      expect(await el.renderPageThumbnail(2, thumbnail, { width: 96 })).to.equal(true);
      expect(Math.max(thumbnail.width, thumbnail.height)).to.be.at.most(16_384);
      expect(thumbnail.style.height).to.equal('960000px');
    } finally {
      restore();
    }
  });

  it('moves keyboard focus to the twin control when a focused pager or zoom button disables itself', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(2));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/report.pdf';
      await waitFor(el, '[part="toolbar"]');
      const control = (part: string) => el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLButtonElement;
      const focusedPart = () => el.shadowRoot!.activeElement?.getAttribute('part') ?? null;

      await focusByKeyboard(control('next-button'));
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => el.page === 2);
      await el.updateComplete;
      expect(control('next-button').disabled).to.equal(true);
      expect(focusedPart()).to.equal('previous-button');

      el.zoom = 3.75;
      await el.updateComplete;
      await focusByKeyboard(control('zoom-in-button'));
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => el.zoom === 4);
      await el.updateComplete;
      expect(control('zoom-in-button').disabled).to.equal(true);
      expect(focusedPart()).to.equal('zoom-out-button');
    } finally {
      restore();
    }
  });
});

// Parity with <lr-notebook-viewer>/<lr-svg-viewer>/<lr-xml-viewer>, which all expose a `max-height`
// attribute as a declarative alternative to setting their own sizing CSS custom property inline --
// `<lr-pdf-viewer>` only ever offered `--lr-pdf-viewer-height` as an inline style/ancestor rule,
// with no HTML-attribute equivalent.
describe("maxHeight", () => {
  it("defaults to unset, leaving --lr-pdf-viewer-height at its stylesheet default", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    expect(el.maxHeight).to.equal("");
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.style.getPropertyValue("--lr-pdf-viewer-height")).to.equal("");
  });

  it("reflects the max-height attribute onto --lr-pdf-viewer-height, and it reaches the virtualized page list", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer max-height="10rem"></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    expect(el.maxHeight).to.equal("10rem");
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(
      base.style.getPropertyValue("--lr-pdf-viewer-height").trim()
    ).to.equal("10rem");

    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="pages"]');
      const pages = el.shadowRoot!.querySelector(
        '[part="pages"]'
      ) as HTMLElement;
      expect(getComputedStyle(pages).blockSize).to.equal("160px");
    } finally {
      restore();
    }
  });

  it("updates --lr-pdf-viewer-height live when the maxHeight property changes after first render", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    el.maxHeight = "12rem";
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(
      base.style.getPropertyValue("--lr-pdf-viewer-height").trim()
    ).to.equal("12rem");
  });
});

// PDF.js refuses to open any document without `GlobalWorkerOptions.workerSrc`, and a bare
// `pdfjs-dist/build/...` specifier cannot be resolved from inside this library at runtime, so a
// bundled application had no supported way to supply the worker chunk its own bundler emitted.
describe("workerSrc", () => {
  /** Replaces the peer loader with one that records the worker URL the component hands it. */
  function recordingLoader(el: LyraPdfViewer): Array<string | null | undefined> {
    const seen: Array<string | null | undefined> = [];
    (
      el as unknown as {
        loadLibrary: (workerSrc?: string | null) => Promise<unknown>;
      }
    ).loadLibrary = (workerSrc) => {
      seen.push(workerSrc);
      return Promise.resolve({
        getDocument: () => ({ promise: Promise.resolve(fakeDocument(1)) }),
        GlobalWorkerOptions: { workerSrc: "" },
        TextLayer: FakeTextLayer,
      });
    };
    return seen;
  }

  it("defaults to unset and asks the loader for no particular worker", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    expect(el.workerSrc).to.equal("");
    const seen = recordingLoader(el);
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(seen.length).to.be.greaterThan(0);
      expect(seen[0] ?? null).to.equal(null);
    } finally {
      restore();
    }
  });

  it("hands the configured worker-src to the peer loader", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer
        worker-src="/assets/pdf.worker-abc123.mjs"
      ></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    expect(el.workerSrc).to.equal("/assets/pdf.worker-abc123.mjs");
    const seen = recordingLoader(el);
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(seen[0]).to.equal("/assets/pdf.worker-abc123.mjs");
    } finally {
      restore();
    }
  });

  it("hands a later workerSrc assignment to the loader on the next load", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const seen = recordingLoader(el);
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      // The text layer of the first document asks the loader for a library of its own, so drain
      // those calls before recording what the *next* load is told.
      await twoFrames();
      seen.length = 0;
      el.workerSrc = "https://cdn.example.test/pdf.worker.min.mjs";
      el.src = "https://example.test/second.pdf";
      await waitUntil(() => seen.length > 0);
      expect(seen[0]).to.equal("https://cdn.example.test/pdf.worker.min.mjs");
    } finally {
      restore();
    }
  });
});

// Page content is committed inside `<lr-virtual-list>`'s own shadow root, one boundary below this
// viewer's render root, so every rule for it has to travel through `::part()`. These assertions read
// the *rendered* result of each such rule rather than the stylesheet text -- a selector that stops at
// the boundary produces an element that still exists and still carries its `part` attribute, so only
// a computed-style check can tell a live rule apart from an inert one.
describe("virtualized page part styling", () => {
  /** Resolves a design token to the exact color string the browser computes for it, by measuring a
   *  throwaway element in the viewer's own shadow tree -- token values differ per color scheme and
   *  under forced colors, so a hardcoded literal here would be both wrong and unthemeable. */
  function tokenColor(el: LyraPdfViewer, token: string): string {
    const probe = document.createElement("div");
    probe.style.background = `var(${token})`;
    el.shadowRoot!.appendChild(probe);
    const value = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return value;
  }

  async function loadedPage(el: LyraPdfViewer): Promise<ShadowRoot> {
    el.src = "https://example.test/report.pdf";
    await waitFor(el, '[part="toolbar"]');
    await waitUntil(
      () =>
        listShadowRoot(el).querySelector('[part="text-layer"] span') !== null
    );
    await el.updateComplete;
    return listShadowRoot(el);
  }

  function expectPageLayersAligned(root: ShadowRoot): void {
    const canvasRect = root
      .querySelector('[part="page-canvas"]')!
      .getBoundingClientRect();
    for (const [name, selector] of [
      ["text-layer", '[part="text-layer"]'],
      ["highlight-layer", "lr-highlight-layer"],
    ] as const) {
      const layerRect = root.querySelector(selector)!.getBoundingClientRect();
      expect(layerRect.left, `${name} left`).to.be.closeTo(
        canvasRect.left,
        0.5
      );
      expect(layerRect.width, `${name} width`).to.be.closeTo(
        canvasRect.width,
        0.5
      );
    }
  }

  it("styles the page wrapper, its canvas, and its text layer", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer data-lr-theme-scope
        style="--lr-theme-color-surface-border-subtle: rgb(1, 2, 3)"
      ></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      const root = await loadedPage(el);
      const page = root.querySelector('[part="page"]') as HTMLElement;
      const canvas = root.querySelector('[part="page-canvas"]') as HTMLElement;
      const textLayer = root.querySelector(
        '[part="text-layer"]'
      ) as HTMLElement;
      const listBase = el
        .shadowRoot!.querySelector("lr-virtual-list")!
        .shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      expect(page.tagName).to.equal("DIV");
      expect(canvas.tagName).to.equal("CANVAS");
      expect(getComputedStyle(page).position).to.equal("relative");
      expect(getComputedStyle(page).display).to.equal("flex");
      expect(getComputedStyle(page).justifyContent).to.equal("safe center");
      // The page edge frames content rather than bounding a control, so it reads the subtle
      // border role and follows that role's theme input.
      expect(getComputedStyle(canvas).boxShadow).to.contain(
        tokenColor(el, '--lr-color-border-subtle')
      );
      expect(getComputedStyle(canvas).boxShadow).to.contain('rgb(1, 2, 3)');
      expect(getComputedStyle(textLayer).position).to.equal("absolute");
      expect(getComputedStyle(textLayer).overflow).to.equal("hidden");
      expect(getComputedStyle(listBase).overflowX).to.equal("auto");
    } finally {
      restore();
    }
  });

  for (const direction of ["ltr", "rtl"] as const) {
    it(`centers fitting page layers together in ${direction}`, async () => {
      const wrapper = (await fixture(html`
        <div dir=${direction} style="width: 320px">
          <lr-pdf-viewer></lr-pdf-viewer>
        </div>
      `)) as HTMLElement;
      const el = wrapper.querySelector("lr-pdf-viewer") as LyraPdfViewer;
      installFakeLoader(el, fakeDocument(1));
      const restore = stubFetch();
      try {
        const root = await loadedPage(el);
        await twoFrames();
        const pageRect = root
          .querySelector('[part="page"]')!
          .getBoundingClientRect();
        const canvasRect = root
          .querySelector('[part="page-canvas"]')!
          .getBoundingClientRect();
        expect(
          canvasRect.left + canvasRect.width / 2,
          "canvas center"
        ).to.be.closeTo(pageRect.left + pageRect.width / 2, 0.5);
        expectPageLayersAligned(root);
      } finally {
        restore();
      }
    });
  }

  it("keeps a max-zoom page horizontally reachable in a 320px allocation", async () => {
    const wrapper = (await fixture(html`
      <div style="width: 320px"><lr-pdf-viewer></lr-pdf-viewer></div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-pdf-viewer") as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      el.zoom = 4;
      await el.updateComplete;
      await twoFrames();
      const base = el
        .shadowRoot!.querySelector("lr-virtual-list")!
        .shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
      expect(getComputedStyle(base).overflowX).to.equal("auto");
      expectPageLayersAligned(listShadowRoot(el));
    } finally {
      restore();
    }
  });

  it("keeps max-zoom page layers aligned and reachable in RTL", async () => {
    const wrapper = (await fixture(html`
      <div dir="rtl" style="width: 320px"><lr-pdf-viewer></lr-pdf-viewer></div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-pdf-viewer") as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      el.zoom = 4;
      await el.updateComplete;
      await twoFrames();
      const base = el
        .shadowRoot!.querySelector("lr-virtual-list")!
        .shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
      expect(getComputedStyle(base).overflowX).to.equal("auto");
      expectPageLayersAligned(listShadowRoot(el));
    } finally {
      restore();
    }
  });

  it("makes each generated text run an invisible, selectable overlay run", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      const root = await loadedPage(el);
      const span = root.querySelector(
        '[part="text-layer"] span'
      ) as HTMLElement;
      expect(span.getAttribute("part")).to.equal("text-span");
      expect(getComputedStyle(span).position).to.equal("absolute");
      expect(getComputedStyle(span).color).to.equal("rgba(0, 0, 0, 0)");
      expect(getComputedStyle(span).whiteSpace).to.equal("pre");
      const computed = getComputedStyle(span);
      expect(
        computed.getPropertyValue("user-select") ||
          computed.getPropertyValue("-webkit-user-select")
      ).to.equal("text");
    } finally {
      restore();
    }
  });

  // `part="text-span"` is stamped onto PDF.js's generated runs only after `render()` resolves, so
  // every run is un-parted -- and therefore unreachable by the `::part(text-span)` transparency rule
  // -- for the whole time the text layer is being built, and permanently for any run left behind by a
  // render that aborts partway. Without a transparency declaration on the container those runs paint
  // opaque text over the canvas glyphs already underneath them. The container inherits down to
  // whatever PDF.js creates, parted or not.
  it("keeps an unparted text-layer run transparent while the layer is still rendering", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    class UnpartedRunTextLayer {
      static colorDuringRender = "";
      constructor(private options: { container: HTMLElement }) {}
      async render(): Promise<void> {
        const span = this.options.container.ownerDocument.createElement("span");
        span.textContent = "run left behind by an aborted render";
        this.options.container.append(span);
        expect(span.hasAttribute("part"), "run is unparted mid-render").to.be
          .false;
        UnpartedRunTextLayer.colorDuringRender = getComputedStyle(span).color;
      }
      cancel(): void {}
    }
    UnpartedRunTextLayer.colorDuringRender = "";
    (
      el as unknown as { loadLibrary: () => Promise<unknown> }
    ).loadLibrary = () =>
      Promise.resolve({
        getDocument: () => ({ promise: Promise.resolve(fakeDocument(1)) }),
        GlobalWorkerOptions: { workerSrc: "" },
        TextLayer: UnpartedRunTextLayer,
      });
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => UnpartedRunTextLayer.colorDuringRender !== "");
      expect(UnpartedRunTextLayer.colorDuringRender).to.equal(
        "rgba(0, 0, 0, 0)"
      );
    } finally {
      restore();
    }
  });

  // A highlight pseudo is matched against the element the selected text originates in, and `::part()`
  // cannot be followed by a descendant combinator -- so the selection tint has to hang off the text
  // run's own part rather than its text-layer container's.
  it("tints the selection over a text run with the brand-quiet token", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      const root = await loadedPage(el);
      const span = root.querySelector(
        '[part="text-layer"] span'
      ) as HTMLElement;
      expect(getComputedStyle(span, "::selection").backgroundColor).to.equal(
        tokenColor(el, "--lr-color-brand-quiet")
      );
    } finally {
      restore();
    }
  });

  it("lets --lr-pdf-viewer-text-selection-bg override the default brand-quiet selection tint", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer style="--lr-pdf-viewer-text-selection-bg: rgb(12, 34, 56)"></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      const root = await loadedPage(el);
      const span = root.querySelector(
        '[part="text-layer"] span'
      ) as HTMLElement;
      expect(getComputedStyle(span, "::selection").backgroundColor).to.equal(
        "rgb(12, 34, 56)"
      );
    } finally {
      restore();
    }
  });

  it("paints search matches and the active match with the warning tokens", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    // Single span, no trailing whitespace nodes: keeps the DOM and getPageText() coordinate spaces
    // aligned so both matches provably paint.
    class SingleSpanTextLayer {
      constructor(private options: { container: HTMLElement }) {}
      render(): Promise<void> {
        const span = document.createElement("span");
        span.textContent = "aabaab";
        this.options.container.appendChild(span);
        return Promise.resolve();
      }
      cancel(): void {}
    }
    const doc = {
      numPages: 1,
      getPage: (pageNumber: number) =>
        Promise.resolve({
          ...fakePage(pageNumber),
          streamTextContent: () => fakeTextContentStream([{ str: 'aabaab', hasEOL: false }]),
          getTextContent: () =>
            Promise.resolve({ items: [{ str: "aabaab", hasEOL: false }] }),
        }),
    };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () =>
        Promise.resolve({
          getDocument: () => ({ promise: Promise.resolve(doc) }),
          GlobalWorkerOptions: { workerSrc: "" },
          TextLayer: SingleSpanTextLayer,
        });
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(await el.search("aab")).to.equal(2);
      await el.updateComplete;
      const root = listShadowRoot(el);
      const marks = Array.from(
        root.querySelectorAll<HTMLElement>('mark[part~="search-match"]')
      );
      expect(marks.length).to.equal(2);
      const active = root.querySelector(
        'mark[part~="search-match-active"]'
      ) as HTMLElement;
      const inactive = marks.find(
        (mark) => !mark.getAttribute("part")!.includes("search-match-active")
      )!;
      expect(getComputedStyle(inactive).backgroundColor).to.equal(
        tokenColor(el, "--lr-color-warning-quiet")
      );
      expect(getComputedStyle(inactive).color).to.equal("rgba(0, 0, 0, 0)");
      expect(getComputedStyle(active).backgroundColor).to.equal(
        tokenColor(el, "--lr-color-warning")
      );
    } finally {
      restore();
    }
  });

  it("lets --lr-pdf-viewer-search-match-bg/-active-bg override the default warning-token fills", async () => {
    const el = (await fixture(html`<lr-pdf-viewer
      style="--lr-pdf-viewer-search-match-bg: rgb(11, 22, 33); --lr-pdf-viewer-search-match-active-bg: rgb(44, 55, 66);"
    ></lr-pdf-viewer>`)) as LyraPdfViewer;
    // Single span, no trailing whitespace nodes: keeps the DOM and getPageText() coordinate spaces
    // aligned so both matches provably paint (same fixture as the default-token test above).
    class SingleSpanTextLayer {
      constructor(private options: { container: HTMLElement }) {}
      render(): Promise<void> {
        const span = document.createElement("span");
        span.textContent = "aabaab";
        this.options.container.appendChild(span);
        return Promise.resolve();
      }
      cancel(): void {}
    }
    const doc = {
      numPages: 1,
      getPage: (pageNumber: number) =>
        Promise.resolve({
          ...fakePage(pageNumber),
          streamTextContent: () => fakeTextContentStream([{ str: 'aabaab', hasEOL: false }]),
          getTextContent: () =>
            Promise.resolve({ items: [{ str: "aabaab", hasEOL: false }] }),
        }),
    };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () =>
        Promise.resolve({
          getDocument: () => ({ promise: Promise.resolve(doc) }),
          GlobalWorkerOptions: { workerSrc: "" },
          TextLayer: SingleSpanTextLayer,
        });
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(await el.search("aab")).to.equal(2);
      await el.updateComplete;
      const root = listShadowRoot(el);
      const marks = Array.from(
        root.querySelectorAll<HTMLElement>('mark[part~="search-match"]')
      );
      expect(marks.length).to.equal(2);
      const active = root.querySelector(
        'mark[part~="search-match-active"]'
      ) as HTMLElement;
      const inactive = marks.find(
        (mark) => !mark.getAttribute("part")!.includes("search-match-active")
      )!;
      expect(getComputedStyle(inactive).backgroundColor).to.equal(
        "rgb(11, 22, 33)"
      );
      expect(getComputedStyle(active).backgroundColor).to.equal(
        "rgb(44, 55, 66)"
      );
    } finally {
      restore();
    }
  });

  it("mirrors the text layer offset under RTL", async () => {
    const ltr = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(ltr, fakeDocument(1));
    const rtl = (await fixture(
      html`<lr-pdf-viewer dir="rtl"></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(rtl, fakeDocument(1));
    const restore = stubFetch();
    try {
      const ltrLayer = (await loadedPage(ltr)).querySelector(
        '[part="text-layer"]'
      ) as HTMLElement;
      const rtlLayer = (await loadedPage(rtl)).querySelector(
        '[part="text-layer"]'
      ) as HTMLElement;
      await waitUntil(
        () => ltrLayer.style.width !== "" && rtlLayer.style.width !== ""
      );
      expect(
        new DOMMatrix(getComputedStyle(ltrLayer).transform).m41
      ).to.be.lessThan(0);
      expect(
        new DOMMatrix(getComputedStyle(rtlLayer).transform).m41
      ).to.be.greaterThan(0);
    } finally {
      restore();
    }
  });

  it("exposes the page parts to a consumer stylesheet", async () => {
    const host = (await fixture(html`<div>
      <style>
        lr-pdf-viewer::part(page) {
          outline-color: rgb(1, 2, 3);
        }
        lr-pdf-viewer::part(page-canvas) {
          outline-color: rgb(4, 5, 6);
        }
        lr-pdf-viewer::part(text-layer) {
          outline-color: rgb(7, 8, 9);
        }
        lr-pdf-viewer::part(text-span) {
          outline-color: rgb(10, 11, 12);
        }
      </style>
      <lr-pdf-viewer></lr-pdf-viewer>
    </div>`)) as HTMLElement;
    const el = host.querySelector("lr-pdf-viewer") as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      const root = await loadedPage(el);
      expect(
        getComputedStyle(root.querySelector('[part="page"]')!).outlineColor
      ).to.equal("rgb(1, 2, 3)");
      expect(
        getComputedStyle(root.querySelector('[part="page-canvas"]')!)
          .outlineColor
      ).to.equal("rgb(4, 5, 6)");
      expect(
        getComputedStyle(root.querySelector('[part="text-layer"]')!)
          .outlineColor
      ).to.equal("rgb(7, 8, 9)");
      expect(
        getComputedStyle(root.querySelector('[part="text-span"]')!).outlineColor
      ).to.equal("rgb(10, 11, 12)");
    } finally {
      restore();
    }
  });

  it("exposes the search-match parts to a consumer stylesheet", async () => {
    const host = (await fixture(html`<div>
      <style>
        lr-pdf-viewer::part(search-match) {
          outline-color: rgb(13, 14, 15);
        }
        lr-pdf-viewer::part(search-match-active) {
          outline-color: rgb(16, 17, 18);
        }
      </style>
      <lr-pdf-viewer></lr-pdf-viewer>
    </div>`)) as HTMLElement;
    const el = host.querySelector("lr-pdf-viewer") as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = () => Promise.resolve("the cat sat on the mat");
      await el.search("at");
      await el.updateComplete;
      const root = listShadowRoot(el);
      const marks = Array.from(
        root.querySelectorAll<HTMLElement>('mark[part~="search-match"]')
      );
      expect(marks.length).to.be.greaterThan(0);
      const active = root.querySelector(
        'mark[part~="search-match-active"]'
      ) as HTMLElement | null;
      expect(getComputedStyle(marks[0]!).outlineColor).to.equal(
        active === marks[0] ? "rgb(16, 17, 18)" : "rgb(13, 14, 15)"
      );
    } finally {
      restore();
    }
  });

  it("is accessible with pages, text runs, and search matches rendered", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(2));
    const restore = stubFetch();
    try {
      const root = await loadedPage(el);
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = () => Promise.resolve("the cat sat on the mat");
      await el.search("at");
      await el.updateComplete;
      expect(
        root.querySelectorAll('[part="text-span"]').length
      ).to.be.greaterThan(0);
      expect(
        root.querySelectorAll('[part~="search-match"]').length
      ).to.be.greaterThan(0);
      await expect(el).to.be.accessible();
    } finally {
      restore();
    }
  });
});

it("gives toolbar buttons a hover fill that actually differs from the toolbar behind them", async () => {
  const el = (await fixture(
    html`<lr-pdf-viewer></lr-pdf-viewer>`
  )) as LyraPdfViewer;
  await el.updateComplete;
  const probe = document.createElement("div");
  el.shadowRoot!.appendChild(probe);
  const resolve = (value: string): string => {
    probe.style.background = value;
    return getComputedStyle(probe).backgroundColor;
  };
  // A :hover rule that resolves to the toolbar's own opaque fill is a rule with no visual effect --
  // present, so every grep-shaped check passes, but hovering changes nothing on screen.
  const toolbarFill = resolve("var(--lr-color-brand-quiet)");
  const hoverFill = resolve(
    "var(--lr-pdf-viewer-toolbar-button-hover-bg, var(--lr-color-surface))"
  );
  probe.remove();
  expect(
    hoverFill,
    "hover must not resolve to the toolbar background"
  ).to.not.equal(toolbarFill);
});

// Reopened after 10.0.0: the `hasOwnProperty` guard fixed one way the style map lost entries, but
// the SAME loop lost them at the other end. It rebuilt `styles` from `fontNames` -- the fonts of the
// items retained in THIS chunk -- so a style PDF.js legitimately emits in a chunk containing no item
// of that font was dropped and never reached TextLayer's #styleCache. PDF.js does not re-send it on
// the later chunk whose items do use it, so `#processItems` then read `undefined.vertical` and
// aborted the rest of the page. Measured by the reporter on a 9-page document: 4 affected pages,
// 4 throws, 101 of 271 spans orphaned.
it('keeps a style for a font that no item in the same chunk uses', async () => {
  const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
  const enqueued: Record<string, unknown>[] = [];
  class RecordingTextLayer {
    constructor(private options: { textContentSource: ReadableStream<unknown> }) {}
    async render(): Promise<void> {
      const reader = this.options.textContentSource.getReader();
      for (;;) {
        const result = await reader.read();
        if (result.done) break;
        const value = result.value as { styles?: Record<string, unknown> };
        enqueued.push(value.styles ?? {});
      }
    }
    cancel(): void {}
  }
  const page = {
    ...fakePage(1),
    streamTextContent: () => new ReadableStream({
      start(controller) {
        // `f-later` is announced here, but no item in this chunk uses it.
        controller.enqueue({
          items: [{ str: 'alpha', hasEOL: false, fontName: 'f1' }],
          styles: { f1: { fontFamily: 'sans-serif' }, 'f-later': { fontFamily: 'serif' } },
          lang: 'en',
        });
        // ...and PDF.js does not repeat it on the chunk whose items finally do use it.
        controller.enqueue({
          items: [{ str: 'beta', hasEOL: false, fontName: 'f-later' }],
          styles: {},
          lang: 'en',
        });
        controller.close();
      },
    }),
  };
  const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
    Promise.resolve({
      getDocument: () => ({ promise: Promise.resolve(doc) }),
      GlobalWorkerOptions: { workerSrc: '' },
      TextLayer: RecordingTextLayer,
    });
  const restore = stubFetch();
  try {
    el.src = 'https://example.test/style-carryover.pdf';
    await waitFor(el, '[part="toolbar"]');
    await waitUntil(() => enqueued.length >= 2);
    const [firstStyles] = enqueued as [Record<string, unknown>];

    expect(
      Object.prototype.hasOwnProperty.call(firstStyles, 'f-later'),
      'a style announced ahead of its items must survive, or the later chunk throws on lookup',
    ).to.be.true;
    expect((firstStyles['f-later'] as { fontFamily?: string })?.fontFamily).to.equal('serif');
  } finally {
    restore();
  }
});

describe('adversarial PDF text extraction boundaries', () => {
  function viewerWithTextSource(source: unknown): LyraPdfViewer {
    const el = document.createElement('lr-pdf-viewer') as LyraPdfViewer;
    const doc = {
      numPages: 1,
      getPage: () => Promise.resolve({ streamTextContent: () => source }),
    };
    (el as unknown as { loadState: unknown }).loadState = {
      kind: 'ready', doc, pageCount: 1,
    };
    return el;
  }

  it('bounds malformed, EOL, oversized, and excessive peer text items', async () => {
    const mixed = viewerWithTextSource(fakeTextContentStream([
      {} as { str?: string },
      { str: 'line', hasEOL: true },
      { str: 'tail' },
    ]));
    expect(await mixed.getPageText(1)).to.equal(' line\ntail ');

    const oversized = viewerWithTextSource(fakeTextContentStream([
      { str: 'x'.repeat(TEXT_QUOTE_LIMITS.maxNodeCodeUnits + 1) },
    ]));
    expect((await oversized.getPageText(1)).length)
      .to.equal(TEXT_QUOTE_LIMITS.maxNodeCodeUnits);

    const exact = viewerWithTextSource(fakeTextContentStream([
      { str: 'x'.repeat(TEXT_QUOTE_LIMITS.maxNodeCodeUnits) },
    ]));
    expect((await exact.getPageText(1)).length)
      .to.equal(TEXT_QUOTE_LIMITS.maxNodeCodeUnits);

    const excessive = viewerWithTextSource(fakeTextContentStream(
      Array.from({ length: TEXT_QUOTE_LIMITS.maxNodes + 1 }, () => ({ str: '' })),
    ));
    expect((await excessive.getPageText(1)).length)
      .to.equal(TEXT_QUOTE_LIMITS.maxNodes);
  });

  it('cancels a stream that exceeds the chunk ceiling', async () => {
    let reads = 0;
    let cancels = 0;
    const source = {
      getReader: () => ({
        read: () => {
          reads++;
          return Promise.resolve({ done: false, value: { items: [] } });
        },
        cancel: () => { cancels++; return Promise.resolve(); },
        releaseLock: () => {},
      }),
    };
    const el = viewerWithTextSource(source);
    expect(await el.getPageText(1)).to.equal('');
    expect(reads).to.equal(TEXT_QUOTE_LIMITS.maxNodes);
    expect(cancels).to.equal(1);
  });

  it('accepts a callable stream peer and ignores a non-array item collection', async () => {
    const callable = Object.assign(() => {}, {
      getReader: () => ({
        read: () => Promise.resolve({ done: true, value: undefined }),
        cancel: () => Promise.resolve(),
        releaseLock: () => {},
      }),
    });
    expect(await viewerWithTextSource(callable).getPageText(1)).to.equal('');
    expect(await viewerWithTextSource(new ReadableStream({
      start(controller) {
        controller.enqueue({ items: { hostile: true } });
        controller.close();
      },
    })).getPageText(1)).to.equal('');
  });

  it('checks document identity again after releasing the page-text reader', async () => {
    const source = {
      getReader: () => ({
        read: () => Promise.resolve({ done: true, value: undefined }),
        cancel: () => Promise.resolve(),
        releaseLock: () => {
          (el as unknown as { loadState: unknown }).loadState = { kind: 'idle' };
        },
      }),
    };
    const el = viewerWithTextSource(source);
    let error: unknown;
    try {
      await el.getPageText(1);
    } catch (caught) {
      error = caught;
    }
    expect((error as DOMException).name).to.equal('AbortError');
  });

  it('continues a text-quote anchor scan after one page text stream rejects', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const doc = { numPages: 2 };
    const target = el as unknown as {
      loadState: unknown;
      anchorOperationGeneration: number;
      getPageText(page: number): Promise<string>;
      applyTextQuoteAnchor(anchor: unknown, operation: number, doc: unknown): Promise<boolean>;
    };
    target.loadState = { kind: 'ready', doc, pageCount: 2 };
    target.getPageText = (page) => page === 1
      ? Promise.reject(new Error('page text failed'))
      : Promise.resolve('unrelated page');

    expect(await target.applyTextQuoteAnchor(
      { kind: 'text-quote', quote: 'absent' },
      target.anchorOperationGeneration,
      doc,
    )).to.be.false;
  });

  it('clips a legacy text-layer chunk before handing it to the PDF peer', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    const received: unknown[] = [];
    class InspectingTextLayer {
      constructor(private readonly options: { textContentSource: ReadableStream<unknown> }) {}
      async render(): Promise<void> {
        const reader = this.options.textContentSource.getReader();
        for (;;) {
          const result = await reader.read();
          if (result.done) break;
          received.push(result.value);
        }
      }
      cancel(): void {}
    }
    const page = {
      streamTextContent: () => ({
        items: [null, { str: 'x'.repeat(TEXT_QUOTE_LIMITS.maxNodeCodeUnits + 1) }],
        styles: { retained: null, omitted: undefined },
        lang: 'en',
      }),
    };
    const target = el as unknown as {
      loadState: unknown;
      textLayerContainers: Map<number, HTMLElement>;
      pageRenderVersions: Map<number, number>;
      loadLibrary(): Promise<unknown>;
      renderTextLayer(page: number, api: unknown, viewport: unknown, version: number): Promise<void>;
    };
    target.loadState = { kind: 'ready', doc: {}, pageCount: 1 };
    target.textLayerContainers.set(1, container);
    target.pageRenderVersions.set(1, 1);
    target.loadLibrary = () => Promise.resolve({ TextLayer: InspectingTextLayer });

    await target.renderTextLayer(1, page, {}, 1);
    const chunk = received[0] as { items: unknown[]; styles: Record<string, unknown> };
    expect(chunk.items.length).to.equal(2);
    expect((chunk.items[1] as { str: string }).str.length)
      .to.equal(TEXT_QUOTE_LIMITS.maxNodeCodeUnits);
    expect(chunk.styles).to.deep.equal({ retained: null });
  });

  it('contains a rejecting text-layer stream and forwards consumer cancellation', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    const target = el as unknown as {
      loadState: unknown;
      textLayerContainers: Map<number, HTMLElement>;
      pageRenderVersions: Map<number, number>;
      loadLibrary(): Promise<unknown>;
      renderTextLayer(page: number, api: unknown, viewport: unknown, version: number): Promise<void>;
    };
    target.loadState = { kind: 'ready', doc: {}, pageCount: 1 };
    target.textLayerContainers.set(1, container);
    target.pageRenderVersions.set(1, 1);

    let errors = 0;
    el.addEventListener('lr-render-error', () => { errors++; });
    const rejectingSource = {
      getReader: () => ({
        read: () => Promise.reject(new Error('stream failed')),
        cancel: () => Promise.resolve(),
      }),
    };
    class ReadingTextLayer {
      constructor(private readonly options: { textContentSource: ReadableStream<unknown> }) {}
      async render(): Promise<void> {
        await this.options.textContentSource.getReader().read();
      }
      cancel(): void {}
    }
    target.loadLibrary = () => Promise.resolve({ TextLayer: ReadingTextLayer });
    await target.renderTextLayer(1, { streamTextContent: () => rejectingSource }, {}, 1);
    expect(errors).to.equal(1);

    let cancelReason: unknown;
    const cancellableSource = {
      getReader: () => ({
        read: () => Promise.resolve({ done: false, value: { items: [] } }),
        cancel: (reason: unknown) => { cancelReason = reason; return Promise.resolve(); },
      }),
    };
    class CancellingTextLayer {
      constructor(private readonly options: { textContentSource: ReadableStream<unknown> }) {}
      async render(): Promise<void> {
        await this.options.textContentSource.getReader().cancel('consumer stop');
      }
      cancel(): void {}
    }
    target.loadLibrary = () => Promise.resolve({ TextLayer: CancellingTextLayer });
    await target.renderTextLayer(1, { streamTextContent: () => cancellableSource }, {}, 1);
    expect(cancelReason).to.equal('consumer stop');
  });

  it('fails closed when the owner realm has no ReadableStream constructor', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    let received: unknown = 'unset';
    class NullTextLayer {
      constructor(options: { textContentSource: unknown }) {
        received = options.textContentSource;
      }
      render(): Promise<void> { return Promise.resolve(); }
      cancel(): void {}
    }
    const target = el as unknown as {
      loadState: unknown;
      textLayerContainers: Map<number, HTMLElement>;
      pageRenderVersions: Map<number, number>;
      loadLibrary(): Promise<unknown>;
      renderTextLayer(page: number, api: unknown, viewport: unknown, version: number): Promise<void>;
    };
    target.loadState = { kind: 'ready', doc: {}, pageCount: 1 };
    target.textLayerContainers.set(1, container);
    target.pageRenderVersions.set(1, 1);
    target.loadLibrary = () => Promise.resolve({ TextLayer: NullTextLayer });
    const descriptor = Object.getOwnPropertyDescriptor(window, 'ReadableStream');
    Object.defineProperty(window, 'ReadableStream', {
      configurable: true,
      value: undefined,
    });
    try {
      await target.renderTextLayer(1, { streamTextContent: () => ({ items: [] }) }, {}, 1);
      expect(received).to.be.undefined;
    } finally {
      if (descriptor) Object.defineProperty(window, 'ReadableStream', descriptor);
      else delete (window as unknown as { ReadableStream?: unknown }).ReadableStream;
    }
  });
});

describe('adversarial PDF search and paint boundaries', () => {
  it('reuses and evicts raw page indexes at the bounded cache limit', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const target = el as unknown as {
      rawPageTextIndex(page: number, raw: string): unknown;
      pageTextTruncated: Set<number>;
    };
    const first = target.rawPageTextIndex(1, 'same text');
    expect(target.rawPageTextIndex(1, 'same text')).to.equal(first);
    target.pageTextTruncated.add(2);
    for (let page = 2; page <= 66; page++) target.rawPageTextIndex(page, `page ${page}`);
    expect(target.rawPageTextIndex(1, 'same text')).not.to.equal(first);
  });

  it('stops before a second page once the aggregate search budget is exhausted', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const doc = { numPages: 2 };
    let textReads = 0;
    const emptyMatches = Object.assign([], {
      matchCountExact: true,
      scanComplete: true,
    });
    const target = el as unknown as {
      loadState: unknown;
      getPageText(page: number): Promise<string>;
      rawPageTextIndex(page: number, raw: string): unknown;
    };
    target.loadState = { kind: 'ready', doc, pageCount: 2 };
    target.getPageText = () => { textReads++; return Promise.resolve('page'); };
    target.rawPageTextIndex = () => ({
      scope: { text: 'x'.repeat(TEXT_QUOTE_LIMITS.maxCorpusCodeUnits), truncated: false },
      sourceWorkCodeUnits: TEXT_QUOTE_LIMITS.maxNormalizationWorkCodeUnits,
      index: { search: () => emptyMatches },
    });

    expect(await el.search('absent')).to.equal(0);
    expect(textReads).to.equal(1);
  });

  it('detects the global match ceiling before retaining a later page result', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const doc = { numPages: 2 };
    const target = el as unknown as {
      loadState: unknown;
      getPageText(page: number): Promise<string>;
      rawPageTextIndex(page: number, raw: string): unknown;
      focusSearchMatch(index: number): Promise<void>;
    };
    target.loadState = { kind: 'ready', doc, pageCount: 2 };
    target.getPageText = (page) => Promise.resolve(`page ${page}`);
    target.focusSearchMatch = () => Promise.resolve();
    target.rawPageTextIndex = (page) => {
      const count = page === 1 ? 10_000 : 1;
      const matches = Object.assign(
        Array.from({ length: count }, (_, index) => ({ start: index * 2, end: index * 2 + 1 })),
        { matchCountExact: true, scanComplete: true },
      );
      return {
        scope: { text: 'page', truncated: false },
        sourceWorkCodeUnits: 4,
        index: { search: () => matches },
      };
    };

    expect(await el.search('page')).to.equal(10_000);
  });

  it('unwraps an empty search mark without recursively normalizing its parent', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    container.append('before');
    const mark = document.createElement('mark');
    mark.setAttribute('part', 'search-match');
    container.append(mark, 'after');
    const target = el as unknown as {
      textLayerContainers: Map<number, HTMLElement>;
      clearSearchPaint(container?: HTMLElement): void;
    };
    target.textLayerContainers.set(1, container);
    target.clearSearchPaint(container);
    expect(container.textContent).to.equal('beforeafter');
    expect(container.querySelector('mark') === null).to.be.true;
  });

  it('marks a mounted text traversal as truncated at its hard ceiling', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    const repeated = document.createComment('bounded');
    container.append(repeated);
    const originalDescriptor = Object.getOwnPropertyDescriptor(document, 'createTreeWalker');
    let visits = 0;
    Object.defineProperty(document, 'createTreeWalker', {
      configurable: true,
      value: () => ({
        nextNode: () => visits++ <= TEXT_QUOTE_LIMITS.maxTraversalNodes ? repeated : null,
      }),
    });
    try {
      const scope = (el as unknown as {
        buildMountedPageScope(container: HTMLElement): { truncated: boolean };
      }).buildMountedPageScope(container);
      expect(scope.truncated).to.be.true;
    } finally {
      if (originalDescriptor) Object.defineProperty(document, 'createTreeWalker', originalDescriptor);
      else delete (document as unknown as { createTreeWalker?: unknown }).createTreeWalker;
    }
  });

  it('returns no mounted pages or rectangles for an unsupported anchor kind', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const budget = {
      work: { remainingCodeUnits: 10 },
      remainingResolutionAttempts: 1,
      remainingItems: 1,
      remainingRects: 1,
    };
    const target = el as unknown as {
      mountedPagesForHighlight(anchor: unknown, pages: readonly number[]): Iterable<number>;
      resolveHighlightRectsForPage(
        anchor: unknown, page: number, rect: DOMRect, budget: unknown,
      ): unknown[];
    };
    const anchor = { kind: 'fragment', id: 'unsupported' };
    expect([...target.mountedPagesForHighlight(anchor, [1, 2])]).to.deep.equal([]);
    expect(target.resolveHighlightRectsForPage(
      anchor, 1, new DOMRect(0, 0, 100, 100), budget,
    )).to.deep.equal([]);
  });

  it('fails closed when a multi-node paint exceeds work or DOM intersection is unavailable', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    const first = document.createElement('span');
    const second = document.createElement('span');
    first.textContent = 'a'.repeat(600_000);
    second.textContent = 'b'.repeat(600_000);
    container.append(first, second);
    const target = el as unknown as {
      textLayerContainers: Map<number, HTMLElement>;
      searchMatches: Array<{ page: number; start: number; length: number }>;
      searchActiveIndex: number;
      paintSearchMatches(page: number): void;
      clearSearchPaint(container?: HTMLElement): void;
      mountedPageTextIndexes: Map<number, unknown>;
    };
    target.textLayerContainers.set(1, container);
    target.searchMatches = [{ page: 1, start: 0, length: TEXT_QUOTE_LIMITS.maxCorpusCodeUnits }];
    target.searchActiveIndex = 0;
    target.paintSearchMatches(1);
    expect(container.querySelector('mark') === null).to.be.true;

    container.replaceChildren();
    const left = document.createElement('span');
    const right = document.createElement('span');
    left.textContent = 'left';
    right.textContent = 'right';
    container.append(left, right);
    target.mountedPageTextIndexes.clear();
    target.searchMatches = [{ page: 1, start: 1, length: 7 }];
    target.paintSearchMatches(1);
    expect(container.querySelectorAll('mark').length).to.equal(2);
    target.clearSearchPaint(container);
    target.mountedPageTextIndexes.clear();
    target.searchMatches = [{ page: 1, start: 0, length: 10 }];
    const original = Range.prototype.intersectsNode;
    Range.prototype.intersectsNode = () => { throw new Error('intersection denied'); };
    try {
      target.paintSearchMatches(1);
      expect(container.querySelector('mark') === null).to.be.true;
    } finally {
      Range.prototype.intersectsNode = original;
    }
  });

  it('refuses a search paint once other pages consume every mark slot', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    container.textContent = 'needle';
    const saturated = document.createElement('div');
    for (let index = 0; index < 200; index++) {
      const mark = document.createElement('mark');
      mark.setAttribute('part', 'search-match');
      saturated.append(mark);
    }
    const target = el as unknown as {
      textLayerContainers: Map<number, HTMLElement>;
      searchMatches: Array<{ page: number; start: number; length: number }>;
      searchActiveIndex: number;
      paintSearchMatches(page: number): void;
    };
    target.textLayerContainers.set(1, container);
    target.textLayerContainers.set(2, saturated);
    target.searchMatches = [{ page: 1, start: 0, length: 6 }];
    target.searchActiveIndex = 0;
    target.paintSearchMatches(1);
    expect(container.querySelector('mark') === null).to.be.true;
  });

  it('unwraps search marks owned by a document without a browsing context', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const foreign = document.implementation.createHTMLDocument('bounded');
    const container = foreign.createElement('div');
    container.append('before');
    const mark = foreign.createElement('mark');
    mark.setAttribute('part', 'search-match');
    mark.textContent = 'middle';
    container.append(mark, 'after');
    (el as unknown as { clearSearchPaint(container?: HTMLElement): void })
      .clearSearchPaint(container);
    expect(container.textContent).to.equal('beforemiddleafter');
  });

  it('repaints search after resolving an active page-less region and a quote over an old mark', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const canvas = document.createElement('canvas');
    canvas.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
    const container = document.createElement('div');
    const target = el as unknown as {
      loadState: unknown;
      pageCanvases: Map<number, HTMLCanvasElement>;
      textLayerContainers: Map<number, HTMLElement>;
      resolveMountedPageHighlights(): void;
      mountedPageTextIndexes: Map<number, unknown>;
    };
    target.loadState = { kind: 'ready', doc: {}, pageCount: 1 };
    target.pageCanvases.set(1, canvas);
    target.textLayerContainers.set(1, container);

    el.highlights = [{ id: 'page', anchor: { kind: 'page', page: 1 } }];
    target.textLayerContainers.delete(1);
    target.resolveMountedPageHighlights();
    target.textLayerContainers.set(1, container);
    target.pageCanvases.delete(1);
    target.resolveMountedPageHighlights();
    target.pageCanvases.set(1, canvas);
    target.loadState = { kind: 'idle' };
    target.resolveMountedPageHighlights();
    target.loadState = { kind: 'ready', doc: {}, pageCount: 1 };

    el.highlights = [{
      id: 'active-region',
      anchor: { kind: 'region', rect: { x: 10, y: 10, width: 20, height: 20 } },
    }];
    el.activeHighlightId = 'active-region';
    target.resolveMountedPageHighlights();

    const mark = document.createElement('mark');
    mark.setAttribute('part', 'search-match');
    mark.textContent = 'needle';
    container.replaceChildren(mark);
    target.mountedPageTextIndexes.clear();
    el.highlights = [{
      id: 'quote',
      anchor: { kind: 'text-quote', quote: 'needle', page: 1 },
    }];
    el.activeHighlightId = 'quote';
    target.resolveMountedPageHighlights();
    expect(container.textContent).to.equal('needle');

    target.mountedPageTextIndexes.clear();
    el.highlights = [{
      id: 'absent-quote',
      anchor: { kind: 'text-quote', quote: 'absent', page: 1 },
    }];
    target.resolveMountedPageHighlights();
  });
});

describe('PDF loading-task ownership', () => {
  for (const action of ['failure', 'supersession', 'disconnect'] as const) {
    it(`destroys the loading task on ${action} before a document is available`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      const restore = stubFetch();
      const pending = deferred<ReturnType<typeof fakeDocument>>();
      let started = false;
      let destroys = 0;
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
        GlobalWorkerOptions: { workerSrc: '' },
        getDocument: () => {
          started = true;
          return { promise: pending.promise, destroy: async () => { destroys++; } };
        },
      });
      try {
        el.src = 'https://example.test/pending.pdf';
        await waitUntil(() => started);
        if (action === 'failure') pending.reject(new Error('Invalid PDF'));
        else if (action === 'supersession') el.src = '';
        else el.remove();
        await twoFrames();
        expect(destroys).to.equal(1);
        pending.reject(new Error('Canceled'));
        await twoFrames();
        expect(destroys).to.equal(1);
      } finally { restore(); }
    });
  }
});

describe('PDF document cleanup failures', () => {
  for (const failureMode of ['throw', 'reject'] as const) {
    for (const action of ['replace', 'disconnect'] as const) {
      it(`contains a loaded document destroy ${failureMode} during ${action}`, async () => {
        const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
        const restore = stubFetch();
        const failure = new Error('PDF document cleanup failed');
        let oldDestroys = 0, newDestroys = 0;
        const oldDocument = { ...fakeDocument(1), destroy: (): Promise<void> | void => {
          if (++oldDestroys !== 1) return;
          if (failureMode === 'throw') throw failure;
          return Promise.reject(failure);
        } };
        const nextDocument = { ...fakeDocument(2), destroy: (): void => { newDestroys++; } };
        installFakeLoader(el, oldDocument);
        const escaped: unknown[] = [];
        const onRejected = (event: PromiseRejectionEvent): void => {
          if (event.reason === failure) { escaped.push(event.reason); event.preventDefault(); }
        };
        const onError = (event: ErrorEvent): void => {
          if (event.error === failure) { escaped.push(event.error); event.preventDefault(); }
        };
        window.addEventListener('unhandledrejection', onRejected);
        window.addEventListener('error', onError);
        try {
          el.src = 'https://example.test/old-document.pdf';
          await waitFor(el, '[part="toolbar"]');
          expect(el.pageViewerSnapshot.pageCount).to.equal(1);
          if (action === 'replace') {
            installFakeLoader(el, nextDocument);
            el.src = 'https://example.test/new-document.pdf';
            await waitUntil(() => escaped.length > 0 || el.pageViewerSnapshot.pageCount === 2);
          } else el.remove();
          await twoFrames();
          expect(escaped.length, 'peer cleanup errors must not escape the viewer').to.equal(0);
          expect(oldDestroys).to.equal(1);
          expect(newDestroys).to.equal(0);
          expect(el.pageViewerSnapshot.status).to.equal(action === 'replace' ? 'ready' : 'idle');
          expect(el.pageViewerSnapshot.pageCount).to.equal(action === 'replace' ? 2 : 0);
        } finally {
          el.remove(); await twoFrames();
          window.removeEventListener('unhandledrejection', onRejected);
          window.removeEventListener('error', onError);
          restore();
        }
        expect(oldDestroys).to.equal(1);
        expect(newDestroys).to.equal(action === 'replace' ? 1 : 0);
      });
    }

    it(`contains a pending loading-task destroy ${failureMode} while replacing the document`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      const restore = stubFetch();
      const pending = deferred<ReturnType<typeof fakeDocument>>();
      let started = false, destroys = 0;
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
        GlobalWorkerOptions: { workerSrc: '' },
        getDocument: () => {
          started = true;
          return { promise: pending.promise, destroy: (): Promise<void> => {
            destroys++;
            if (failureMode === 'throw') throw new Error('Pending PDF cleanup failed');
            return Promise.reject(new Error('Pending PDF cleanup failed'));
          } };
        },
      });
      try {
        el.src = 'https://example.test/pending-cleanup.pdf';
        await waitUntil(() => started);
        installFakeLoader(el, fakeDocument(2));
        const loaded = oneEvent(el, 'lr-load');
        el.src = 'https://example.test/current-after-cleanup.pdf';
        await loaded;
        expect(el.pageViewerSnapshot.pageCount).to.equal(2);
        expect(destroys).to.equal(1);
        pending.reject(new Error('Canceled old PDF'));
        await twoFrames();
        expect(el.pageViewerSnapshot.status).to.equal('ready');
        expect(destroys).to.equal(1);
      } finally { pending.reject(new Error('Canceled old PDF')); restore(); }
    });
  }
});

describe('lr-pdf-viewer remediation', () => {
  function docWithRender(pages: number, render: (page: number) => unknown, counters?: { streams: number[] }) {
    return {
      numPages: pages,
      getPage: (pageNumber: number) => {
        const base = fakePage(pageNumber);
        return Promise.resolve({
          ...base,
          render: () => render(pageNumber),
          streamTextContent: () => {
            counters?.streams.push(pageNumber);
            return base.streamTextContent();
          },
        });
      },
    };
  }

  it('reuses extracted page text across repeated searches of a long document', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const counters = { streams: [] as number[] };
    installFakeLoader(el, docWithRender(80, () => ({ promise: Promise.resolve(), cancel: () => {} }), counters) as ReturnType<typeof fakeDocument>);
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/long.pdf';
      await waitFor(el, '[part="toolbar"]');
      await el.search('revenue');
      const searchedOnce = counters.streams.filter((page) => page > 1).length;
      expect(searchedOnce).to.be.greaterThan(64);
      await el.search('costs');
      expect(counters.streams.filter((page) => page > 1).length).to.equal(searchedOnce);
      expect(el.pageViewerSnapshot.pageCount).to.equal(80);
    } finally {
      restore();
    }
  });

  for (const name of ['RenderingCancelledException', 'AbortException', 'AbortError']) {
    it(`resolves false for a superseded thumbnail render that rejects with ${name}`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      const canvas = document.createElement('canvas');
      let renders = 0;
      let cancellations = 0;
      const doc = {
        numPages: 2,
        getPage: (pageNumber: number) => Promise.resolve({
          ...fakePage(pageNumber),
          render: (options?: { canvasContext: CanvasRenderingContext2D }) => {
            if (options?.canvasContext.canvas !== canvas || ++renders > 1) {
              return { promise: Promise.resolve(), cancel: () => {} };
            }
            let reject!: (reason: unknown) => void;
            const promise = new Promise<void>((_resolve, rej) => { reject = rej; });
            return { promise, cancel: () => { cancellations++; reject({ name, message: 'cancelled' }); } };
          },
        }),
      };
      installFakeLoader(el, doc);
      const restore = stubFetch();
      try {
        el.src = 'https://example.test/thumb.pdf';
        await waitFor(el, '[part="toolbar"]');
        const first = el.renderPageThumbnail(2, canvas, { width: 96 });
        await waitUntil(() => renders === 1, 'the first thumbnail task never started');
        const second = el.renderPageThumbnail(2, canvas, { width: 96 });
        expect(await first).to.equal(false);
        expect(await second).to.equal(true);
        expect(cancellations).to.equal(1);
      } finally {
        restore();
      }
    });
  }

  it('does not draw a superseded thumbnail whose page arrives after its replacement', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="120px"></lr-pdf-viewer>`);
    const canvas = document.createElement('canvas');
    const pending = deferred<ReturnType<typeof fakePage>>();
    let holdPage = false;
    let lookupStarted = false;
    let retiredDraws = 0;
    const restore = stubFetch();
    try {
      installFakeLoader(el, {
        numPages: 2,
        getPage(page) {
          if (holdPage && page === 2) {
            lookupStarted = true;
            return pending.promise;
          }
          return Promise.resolve(fakePage(page));
        },
      });
      el.src = 'https://example.test/thumbnails.pdf';
      await waitFor(el, '[part="toolbar"]');
      holdPage = true;
      const retired = el.renderPageThumbnail(2, canvas, { width: 64 });
      expect(lookupStarted).to.equal(true);
      holdPage = false;
      expect(await el.renderPageThumbnail(1, canvas, { width: 120 })).to.equal(true);

      pending.resolve({
        ...fakePage(2),
        render: () => {
          retiredDraws++;
          return { promise: Promise.resolve(), cancel() {} };
        },
      });
      expect(await retired).to.equal(false);
      expect(retiredDraws).to.equal(0);
      expect(canvas.style.width).to.equal('120px');
    } finally {
      restore();
    }
  });

  it('renders thumbnails at CSS scale in a document without a browsing context', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/detached-thumbnail.pdf';
      await waitFor(el, '[part="toolbar"]');
      const canvas = document.implementation.createHTMLDocument().createElement('canvas');
      expect(canvas.ownerDocument.defaultView).to.equal(null);
      expect(await el.renderPageThumbnail(1, canvas, { width: 120 })).to.equal(true);
      expect([canvas.width, canvas.height]).to.deep.equal([120, 180]);
      expect([canvas.style.width, canvas.style.height]).to.deep.equal(['120px', '180px']);
    } finally {
      restore();
    }
  });

  it('returns false for a thumbnail whose caller-owned canvas cannot supply a 2D context', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const unavailable = document.createElement('canvas');
    unavailable.getContext = () => null;
    const working = document.createElement('canvas');
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/thumbnail.pdf';
      await waitFor(el, '[part="toolbar"]');
      expect(await el.renderPageThumbnail(1, unavailable)).to.equal(false);
      expect(await el.renderPageThumbnail(1, working)).to.equal(true);
      expect(el.pageViewerSnapshot.status).to.equal('ready');
    } finally {
      restore();
    }
  });

  it('shows a page fallback when a 2D context is unavailable and clears it after recovery', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const pending = deferred<ReturnType<typeof fakePage>>();
    const doc = { numPages: 1, getPage: () => pending.promise };
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      const failure = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/page-context.pdf';
      await waitFor(el, '[part="toolbar"]');
      const canvas = () => listShadowRoot(el).querySelector('canvas');
      await waitUntil(() => canvas() !== null, 'the page canvas is mounted');
      const pageCanvas = canvas()!;
      const getContext = pageCanvas.getContext;
      pageCanvas.getContext = () => null;
      pending.resolve(fakePage(1));
      expect((await failure).detail.error.message).to.equal('Canvas 2D context is unavailable.');
      const fallback = () => listShadowRoot(el).querySelector<HTMLElement>('[part~="page-error"]');
      expect(fallback()?.hidden).to.equal(false);
      expect(fallback()?.textContent).to.equal('Page 1 failed to load.');

      pageCanvas.getContext = getContext;
      el.zoomIn();
      await waitUntil(() => fallback()?.hidden === true, 'zoom rerenders the page successfully');
      expect(el.pageViewerSnapshot.status).to.equal('ready');
    } finally {
      restore();
    }
  });

  it('reports a current page render that fails with an AbortError instead of staying blank', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, docWithRender(1, () => ({
      promise: Promise.reject(new DOMException('peer aborted', 'AbortError')),
      cancel: () => {},
    })) as ReturnType<typeof fakeDocument>);
    const restore = stubFetch();
    try {
      const failed = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/abort.pdf';
      await failed;
      await waitUntil(() => listShadowRoot(el).querySelector('[part~="page-error-visible"]') !== null);
    } finally {
      restore();
    }
  });

  it('re-localizes a visible page error when the strings change', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, docWithRender(1, () => ({ promise: Promise.reject(new Error('bad page')), cancel: () => {} })) as ReturnType<typeof fakeDocument>);
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/failing.pdf';
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => listShadowRoot(el).querySelector('[part~="page-error-visible"]') !== null);
      el.strings = { pdfViewerPageFailed: 'Seite {page} fehlgeschlagen' };
      await el.updateComplete;
      await waitUntil(() => listShadowRoot(el).querySelector('[part~="page-error-visible"]')?.textContent === 'Seite 1 fehlgeschlagen');
    } finally {
      restore();
    }
  });

  it('releases failed page fallbacks when their pages leave the virtual list', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="120px"></lr-pdf-viewer>`);
    const restore = stubFetch();
    const registry = (el as unknown as { failedPageFallbacks: { readonly size: number } }).failedPageFallbacks;
    const doc = fakeDocument(40);
    const getPage = doc.getPage;
    doc.getPage = async page => {
      const current = await getPage(page);
      if (page !== 1) return current;
      return {
        ...current,
        render: () => ({ promise: Promise.reject<void>(new Error('bad page')), cancel() {} }),
      };
    };
    installFakeLoader(el, doc);
    try {
      el.src = 'https://example.test/virtualized-error.pdf';
      await waitFor(el, '[part="toolbar"]');
      const visibleFallback = () => listShadowRoot(el).querySelector('[part~="page-error-visible"]');
      await waitUntil(() => visibleFallback()?.textContent === 'Page 1 failed to load.');
      expect(registry.size).to.equal(1);

      const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
      list.overscan = 0;
      await twoFrames();
      const scroller = list.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      expect(scroller.scrollHeight).to.be.greaterThan(scroller.clientHeight);
      scroller.scrollTop = scroller.scrollHeight;
      await waitUntil(() => visibleFallback() === null, 'the failed page leaves the virtual list');
      expect(registry.size).to.equal(0);

      scroller.scrollTop = 0;
      await waitUntil(() => visibleFallback()?.textContent === 'Page 1 failed to load.');
      el.strings = { pdfViewerPageFailed: 'Seite {page} fehlgeschlagen' };
      await el.updateComplete;
      expect(visibleFallback()?.textContent).to.equal('Seite 1 fehlgeschlagen');
    } finally {
      restore();
    }
  });

  it('centres the page error over the page under RTL', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer dir="rtl"></lr-pdf-viewer>`);
    installFakeLoader(el, docWithRender(1, () => ({ promise: Promise.reject(new Error('bad page')), cancel: () => {} })) as ReturnType<typeof fakeDocument>);
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/failing-rtl.pdf';
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => listShadowRoot(el).querySelector('[part~="page-error-visible"]') !== null);
      const error = listShadowRoot(el).querySelector('[part~="page-error-visible"]')!.getBoundingClientRect();
      const canvas = listShadowRoot(el).querySelector('[part="page-canvas"]')!.getBoundingClientRect();
      expect(Math.abs(error.left + error.width / 2 - (canvas.left + canvas.width / 2))).to.be.at.most(1.5);
    } finally {
      restore();
    }
  });

  it('gives each page highlight layer its own accessible name', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/names.pdf';
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => listShadowRoot(el).querySelectorAll('lr-highlight-layer').length > 1);
      const names = [...listShadowRoot(el).querySelectorAll('lr-highlight-layer')].map((layer) => layer.getAttribute('aria-label'));
      expect(new Set(names).size).to.equal(names.length);
      expect(names[0]).to.equal('Page 1 highlights');
    } finally {
      restore();
    }
  });

  it('names the region with the default for a whitespace-only name', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer name="   "></lr-pdf-viewer>`);
    const label = el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label');
    expect(label?.trim().length).to.be.greaterThan(0);
  });

  it('draws toolbar buttons in the host font and keeps a disabled one flat on hover', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer style="--lr-font: Georgia, serif"></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(2));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/toolbar.pdf';
      await waitFor(el, '[part="toolbar"]');
      const previous = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="previous-button"]')!;
      expect(previous.disabled).to.equal(true);
      expect(getComputedStyle(previous).fontFamily).to.equal(getComputedStyle(el).fontFamily);
      const resting = getComputedStyle(previous).backgroundColor;
      await hoverUntilMatched(previous, 'the disabled button never matched :hover');
      expect(getComputedStyle(previous).backgroundColor).to.equal(resting);
      await resetMouse();
    } finally {
      restore();
    }
  });

  it('announces a navigation page change through the polite sink', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/announce.pdf';
      await waitFor(el, '[part="toolbar"]');
      const sink = () => announcementTexts(document, 'polite');
      el.nextPage();
      await el.updateComplete;
      await waitUntil(() => sink().some((text) => text.includes('Page 2 of 3')), 'page change never announced');
    } finally {
      restore();
    }
  });
});

describe("fill", () => {
  it("defaults to false and reflects", async () => {
    const el = (await fixture(html`<lr-pdf-viewer></lr-pdf-viewer>`)) as LyraPdfViewer;
    expect(el.fill).to.equal(false);
    el.fill = true;
    await el.updateComplete;
    expect(el.hasAttribute("fill")).to.equal(true);
  });

  it("takes a definite parent's block size and makes the page list the single scroller", async () => {
    const wrapper = await fixture<HTMLElement>(
      html`<div style="block-size: 500px; display: flex; flex-direction: column"><div style="flex: 1 1 auto; min-block-size: 0; overflow: auto"><lr-pdf-viewer fill></lr-pdf-viewer></div></div>`
    );
    const body = wrapper.firstElementChild as HTMLElement;
    const el = wrapper.querySelector("lr-pdf-viewer") as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(12));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="pages"]');
      await twoFrames();
      const toolbar = el.shadowRoot!.querySelector('[part="toolbar"]') as HTMLElement;
      const list = el.shadowRoot!.querySelector("lr-virtual-list") as LyraVirtualList;
      const scroller = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      expect(Math.round(el.getBoundingClientRect().height)).to.equal(500);
      // The toolbar keeps its row and the page list takes the rest, down to the host's block end.
      expect(Math.round(list.getBoundingClientRect().top)).to.equal(Math.round(toolbar.getBoundingClientRect().bottom));
      // Within the base's own border.
      expect(list.getBoundingClientRect().bottom).to.be.closeTo(el.getBoundingClientRect().bottom, 2);
      expect(scroller.getBoundingClientRect().height).to.be.greaterThan(400);
      expect(body.scrollHeight).to.be.at.most(body.clientHeight);
      expect(scroller.scrollHeight).to.be.greaterThan(scroller.clientHeight);
    } finally {
      restore();
    }
  });

  it("keeps the fixed --lr-pdf-viewer-height page list while fill is unset", async () => {
    const wrapper = await fixture<HTMLElement>(
      html`<div style="block-size: 900px"><lr-pdf-viewer style="--lr-pdf-viewer-height: 120px"></lr-pdf-viewer></div>`
    );
    const el = wrapper.querySelector("lr-pdf-viewer") as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="pages"]');
      const list = el.shadowRoot!.querySelector("lr-virtual-list") as LyraVirtualList;
      const scroller = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      expect(scroller.getBoundingClientRect().height).to.equal(120);
      expect(el.getBoundingClientRect().height).to.be.below(900);
    } finally {
      restore();
    }
  });
});

describe('fit and compact toolbar', () => {
  it('tracks the scroll viewport, respects the zoom bounds, and releases fit for manual zoom', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const restore = stubFetch();
    try {
      const events: number[] = [];
      el.addEventListener('lr-zoom-change', event => events.push(event.detail.zoom));
      installFakeLoader(el, fakeDocument(1));
      el.style.width = '400px';
      el.src = '/sample.pdf';
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => !!listShadowRoot(el).querySelector<HTMLCanvasElement>('canvas')?.style.width);
      expect(el.fit).to.equal('none');
      expect(el.zoom).to.equal(1);
      el.fit = 'width';
      const viewport = listShadowRoot(el).querySelector<HTMLElement>('[part="base"]')!;
      const canvas = listShadowRoot(el).querySelector<HTMLCanvasElement>('canvas')!;
      await waitUntil(() => canvas.style.width === viewport.clientWidth + 'px');
      expect(events.at(-1)).to.equal(el.zoom);
      el.style.width = '300px';
      await waitUntil(() => canvas.style.width === viewport.clientWidth + 'px' && el.zoom < 2);
      el.maxHeight = '180px';
      el.fit = 'page';
      await waitUntil(() => el.zoom < 0.7);
      const padding = getComputedStyle(canvas.parentElement!);
      expect(parseFloat(canvas.style.height)).to.be.closeTo(viewport.clientHeight - parseFloat(padding.paddingBlockStart) - parseFloat(padding.paddingBlockEnd), 1);
      el.fit = 'width';
      el.style.width = '15px';
      await waitUntil(() => el.zoom === 0.25);
      el.style.display = 'none';
      await twoFrames();
      expect(el.zoom).to.equal(0.25);
      el.style.display = '';
      el.style.width = '1200px';
      const parent = el.parentElement!;
      el.remove();
      parent.append(el);
      await waitUntil(() => el.zoom === 4);
      el.zoomOut();
      await el.updateComplete;
      expect(el.fit).to.equal('none');
      el.style.width = '300px';
      await twoFrames();
      expect(el.zoom).to.equal(3.75);
      el.fit = 'width';
      await waitUntil(() => el.zoom < 2);
      el.zoom = 2.25;
      await el.updateComplete;
      expect(el.fit).to.equal('none');
    } finally {
      restore();
    }
  });

  it('keeps localized compact controls in one row at 320px', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer toolbar="compact" dir="rtl"></lr-pdf-viewer>`);
    const restore = stubFetch();
    try {
      el.style.width = '320px';
      el.strings = { pdfViewerNextPage: 'Page suivante' };
      installFakeLoader(el, fakeDocument(2));
      el.src = '/sample.pdf';
      await waitFor(el, '[part="toolbar"]');
      const buttons = [...el.shadowRoot!.querySelectorAll('button')];
      expect(buttons.map(button => button.getAttribute('aria-label'))).to.include('Page suivante');
      for (const button of buttons) {
        expect(button.hasAttribute('title')).to.equal(false);
        expect(button.getAttribute('aria-label')).to.be.a('string').and.not.equal('');
        expect(button.querySelector('[aria-hidden="true"] svg') !== null).to.equal(true);
        expect(button.offsetTop).to.equal(buttons[0]!.offsetTop);
      }
      expect(buttons.find(button => button.dataset['action'] === 'zoom-in')?.getAttribute('aria-label')).to.equal('Zoom in');
    } finally {
      restore();
    }
  });
});
