import { twoFrames } from '../../../../test/frames.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-pdf-viewer.js';
import '../../lr-virtual-list.js';
import '../../lr-page-rail.js';
import type { LyraPageRail } from '../../lr-page-rail.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';
import { announcementTexts } from '../../../../test/graph-test-support.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { response, stubFetch, FakeTextLayer, fakePage, fakeDocument, installFakeLoader, waitFor, listShadowRoot } from '../../../../test/pdf-viewer-fixtures.js';

// These fixtures test locale-sensitive search, not missing translations. Supply their UI
// messages explicitly so strict-console checks do not interrupt an asynchronous render.
for (const locale of ['el', 'lt', 'zz', 'fr']) {
  registerLyraLocale(locale, LYRA_DEFAULT_STRINGS);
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
      const list = el.shadowRoot!.querySelector('lr-virtual-list') as LyraVirtualList;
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
      list.scrollContainer!.dispatchEvent(new WheelEvent('wheel'));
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
