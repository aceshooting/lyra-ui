import { twoFrames } from '../../../../test/frames.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-pdf-viewer.js';
import '../../lr-virtual-list.js';
import '../../lr-page-rail.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import { stubFetch, fakePage, fakeDocument, installFakeLoader, waitFor, fakeDocumentWithText, deferred } from '../../../../test/pdf-viewer-fixtures.js';

// These fixtures test locale-sensitive search, not missing translations. Supply their UI
// messages explicitly so strict-console checks do not interrupt an asynchronous render.
for (const locale of ['el', 'lt', 'zz', 'fr']) {
  registerLyraLocale(locale, LYRA_DEFAULT_STRINGS);
}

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
  const finderBridge = (
    el as unknown as {
      finder: {
        prepareTextRuntime(): Promise<void>;
        searchController: {
          resolveHighlightRectsForPage(
            anchor: unknown,
            page: number,
            pageRect: DOMRect,
            budget: { remainingRects: number },
          ): Array<{ x: number; y: number; width: number; height: number }>;
        };
      };
    }
  ).finder;
  await finderBridge.prepareTextRuntime();
  const finder = finderBridge.searchController;
  const resolve = finder.resolveHighlightRectsForPage.bind(finder);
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
        el as unknown as { renderer: { waitForPageMount(page: number): Promise<boolean> } }
      ).renderer.waitForPageMount(999);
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
        renderer: { waitForPageMount(page: number): Promise<boolean> };
      };
      expect(internals.pageCanvases.has(20)).to.equal(false);
      const pending = internals.renderer.waitForPageMount(20);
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
  for (const failure of ['throw', 'reject']) {
    it(`returns an empty outline on peer ${failure} and allows another read`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      let calls = 0;
      const doc = { ...fakeDocument(1), getOutline() {
        if (calls++) return Promise.resolve([{ title: 'Recovered', dest: [0] }]);
        const error = new Error('Outline unavailable');
        if (failure === 'throw') throw error;
        return Promise.reject(error);
      } };
      installFakeLoader(el, doc);
      const restore = stubFetch();
      try {
        el.src = 'https://example.test/outline-error.pdf';
        await waitFor(el, '[part="toolbar"]');
        const outline = el.getOutline();
        expect(calls).to.equal(1);
        expect(await outline).to.deep.equal([]);
        expect(await el.getOutline()).to.deep.equal([{ title: 'Recovered', page: 1 }]);
      } finally { restore(); }
    });
  }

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
        let indexReads = 0;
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
          getPageIndex: async () => { indexReads++; await pause('page-index'); return 0; },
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
          expect(indexReads).to.equal(stage === 'page-index' ? 1 : 0);
          expect(await el.getOutline()).to.deep.equal(action === 'replace' ? [{ title: 'New chapter', page: 2 }] : []);
          expect(el.pageViewerSnapshot.status).to.equal(action === 'replace' ? 'ready' : 'idle');
        } finally { pending.resolve(); restore(); }
      });
    }
  }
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

describe('reflected attribute normalization, safe CMap/font URLs, RTL layers, forced colors, and PDF links', () => {
  it('normalizes invalid and removed fit, toolbar, and annotation-tool attributes back to defaults', async () => {
    const el = await fixture<LyraPdfViewer>(
      html`<lr-pdf-viewer fit="width" toolbar="compact" annotation-tool="ink"></lr-pdf-viewer>`,
    );
    el.removeAttribute('fit');
    el.removeAttribute('toolbar');
    el.removeAttribute('annotation-tool');
    await el.updateComplete;
    expect([el.fit, el.toolbar, el.annotationTool]).to.deep.equal(['none', 'standard', 'select']);

    el.setAttribute('fit', 'bogus');
    el.setAttribute('toolbar', 'bogus');
    el.setAttribute('annotation-tool', 'bogus');
    await el.updateComplete;
    expect([el.fit, el.getAttribute('fit')]).to.deep.equal(['none', 'none']);
    expect([el.toolbar, el.getAttribute('toolbar')]).to.deep.equal(['standard', 'standard']);
    expect([el.annotationTool, el.getAttribute('annotation-tool')]).to.deep.equal(['select', 'select']);
  });

  it('forwards validated cMapUrl and standardFontDataUrl to getDocument and omits them when unset or unsafe', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const installRecordingLoader = (el: LyraPdfViewer) => {
      const doc = fakeDocument(1);
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
        Promise.resolve({
          getDocument: (options: Record<string, unknown>) => {
            calls.push(options);
            return { promise: Promise.resolve(doc) };
          },
          GlobalWorkerOptions: { workerSrc: '' },
          TextLayer: class { async render(): Promise<void> {} cancel(): void {} },
        });
    };
    const restore = stubFetch();
    try {
      const bare = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      installRecordingLoader(bare);
      bare.src = 'https://example.test/unset.pdf';
      await waitFor(bare, '[part="toolbar"]');
      expect(Object.keys(calls[0]!).sort()).to.deep.equal(['canvasMaxAreaInBytes', 'data', 'maxImageSize']);
      expect(calls[0]!['maxImageSize'], 'above an A0 scan at 300 dpi').to.be.within(9_933 * 14_043, 2 ** 28);
      expect(calls[0]!['canvasMaxAreaInBytes'], 'above the largest page canvas, below the largest image').to.be.within(4 * 16_777_216, 4 * 160_000_000 - 1);

      const configured = await fixture<LyraPdfViewer>(html`
        <lr-pdf-viewer
          c-map-url="https://cdn.example.test/cmaps/"
          standard-font-data-url="https://cdn.example.test/standard_fonts/"
        ></lr-pdf-viewer>
      `);
      installRecordingLoader(configured);
      configured.src = 'https://example.test/cjk.pdf';
      await waitFor(configured, '[part="toolbar"]');
      expect(calls[1]!['cMapUrl']).to.equal('https://cdn.example.test/cmaps/');
      expect(calls[1]!['cMapPacked']).to.equal(true);
      expect(calls[1]!['standardFontDataUrl']).to.equal('https://cdn.example.test/standard_fonts/');

      const unsafe = await fixture<LyraPdfViewer>(html`
        <lr-pdf-viewer
          c-map-url="javascript:alert(1)"
          standard-font-data-url="file:///etc/passwd"
        ></lr-pdf-viewer>
      `);
      installRecordingLoader(unsafe);
      unsafe.src = 'https://example.test/unsafe.pdf';
      await waitFor(unsafe, '[part="toolbar"]');
      expect(Object.keys(calls[2]!).sort()).to.deep.equal(['canvasMaxAreaInBytes', 'data', 'maxImageSize']);
    } finally {
      restore();
    }
  });

  it('routes external PDF Link annotations through cancelable lr-link-activate and ignores unsafe URLs', async () => {
    const page = {
      ...fakePage(1),
      getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({
        width: 200 * scale,
        height: 300 * scale,
        scale,
        transform: [scale, 0, 0, -scale, 0, 300 * scale],
      }),
      getAnnotations: async () => [
        { subtype: 'Link', url: 'https://example.org/spec', rect: [20, 200, 120, 240], title: 'Specification' },
        { subtype: 'Link', url: 'javascript:alert(1)', rect: [20, 140, 120, 180] },
      ],
    };
    const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
    const opened: Array<[unknown, unknown, unknown]> = [];
    const originalOpen = window.open;
    window.open = ((url?: string | URL, target?: string, features?: string) => {
      opened.push([url, target, features]);
      return null;
    }) as typeof window.open;
    const restore = stubFetch();
    try {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
        Promise.resolve({
          getDocument: () => ({ promise: Promise.resolve(doc) }),
          GlobalWorkerOptions: { workerSrc: '' },
          TextLayer: class { async render(): Promise<void> {} cancel(): void {} },
        });
      el.src = 'https://example.test/links.pdf';
      await waitFor(el, '[part="toolbar"]');
      const rowsRoot = () => el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!;
      await waitUntil(() => rowsRoot().querySelectorAll('[part="pdf-link"]').length === 1);
      const linkBtn = rowsRoot().querySelector<HTMLButtonElement>('[part="pdf-link"]')!;
      expect(linkBtn.getAttribute('aria-label')).to.equal('Specification');

      const seen: string[] = [];
      el.addEventListener('lr-link-activate', (event) => { seen.push(event.detail.href); });
      linkBtn.click();
      linkBtn.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
      linkBtn.focus();
      await sendKeys({ press: 'Enter' });
      expect(seen).to.deep.equal([
        'https://example.org/spec',
        'https://example.org/spec',
        'https://example.org/spec',
      ]);
      expect(opened.length).to.equal(0);

      el.links = 'native';
      await el.updateComplete;
      el.addEventListener('lr-link-activate', (event) => { event.preventDefault(); }, { once: true });
      linkBtn.click();
      expect(opened.length).to.equal(0);
      linkBtn.click();
      expect(opened).to.deep.equal([['https://example.org/spec', '_blank', 'noopener,noreferrer']]);

      el.links = 'off';
      await el.updateComplete;
      await waitUntil(() => rowsRoot().querySelectorAll('[part="pdf-link"]').length === 0);
      expect(rowsRoot().querySelectorAll('[part="pdf-link"]').length).to.equal(0);
    } finally {
      window.open = originalOpen;
      restore();
    }
  });

  it('aligns annotation, form, and link layers with the canvas under dir="rtl"', async () => {
    const page = {
      ...fakePage(1),
      getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({
        width: 200 * scale,
        height: 300 * scale,
        scale,
        transform: [scale, 0, 0, -scale, 0, 300 * scale],
      }),
      getAnnotations: async () => [
        { subtype: 'Link', url: 'https://example.org/rtl', rect: [10, 10, 80, 40] },
        { id: 'w1', annotationType: 20, subtype: 'Widget', fieldType: 'Tx', fieldName: 'note', rect: [10, 60, 120, 90] },
      ],
    };
    const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
    const restore = stubFetch();
    try {
      const el = await fixture<LyraPdfViewer>(html`
        <lr-pdf-viewer
          dir="rtl"
          annotate
          forms
          annotation-tool="ink"
          style="width: 480px"
          .annotations=${[{ id: 'a1', kind: 'rect', page: 1, rect: [10, 10, 80, 80] }]}
        ></lr-pdf-viewer>
      `);
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
        Promise.resolve({
          getDocument: () => ({ promise: Promise.resolve(doc) }),
          GlobalWorkerOptions: { workerSrc: '' },
          TextLayer: class { async render(): Promise<void> {} cancel(): void {} },
        });
      el.src = 'https://example.test/rtl-layers.pdf';
      await waitFor(el, '[part="toolbar"]');
      const rowsRoot = el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!;
      await waitUntil(() =>
        rowsRoot.querySelector('[part="annotation-layer"]') !== null
        && rowsRoot.querySelector('[part="annotation-targets"]') !== null
        && rowsRoot.querySelector('[part="annotation-surface"]') !== null
        && rowsRoot.querySelector('[part="form-layer"]') !== null
        && rowsRoot.querySelector('[part="link-layer"]') !== null, undefined, { timeout: 5000 });
      const canvasRect = rowsRoot.querySelector<HTMLCanvasElement>('[part="page-canvas"]')!.getBoundingClientRect();
      for (const part of ['annotation-layer', 'annotation-targets', 'annotation-surface', 'form-layer', 'link-layer']) {
        const layerRect = rowsRoot.querySelector<HTMLElement>(`[part="${part}"]`)!.getBoundingClientRect();
        expect(Math.abs(layerRect.left - canvasRect.left), part).to.be.below(1);
        expect(Math.abs(layerRect.right - canvasRect.right), part).to.be.below(1);
      }
    } finally {
      restore();
    }
  });

  it('keeps search matches outlined and pressed annotation tools highlighted under forced-colors: active', async () => {
    const restore = stubFetch();
    await setForcedColors('active');
    try {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate></lr-pdf-viewer>`);
      installFakeLoader(el, fakeDocumentWithText(['alpha beta alpha']));
      el.src = 'https://example.test/forced.pdf';
      await waitFor(el, '[part="toolbar"]');
      expect(await el.search('alpha')).to.be.greaterThan(0);
      await el.updateComplete;
      const rowsRoot = el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!;
      await waitUntil(() => rowsRoot.querySelector('[part~="search-match-active"]') !== null);
      const activeMatch = rowsRoot.querySelector<HTMLElement>('[part~="search-match-active"]')!;
      const matchStyle = getComputedStyle(activeMatch);
      expect(matchStyle.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
      expect(matchStyle.outlineStyle).to.equal('solid');

      const pressed = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="annotation-tool-pressed"]')!;
      const restBg = getComputedStyle(pressed).backgroundColor;
      const restFg = getComputedStyle(pressed).color;
      expect(restBg).to.not.equal(restFg);
      const rect = pressed.getBoundingClientRect();
      await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
      expect(getComputedStyle(pressed).backgroundColor).to.equal(restBg);
      expect(getComputedStyle(pressed).color).to.equal(restFg);
    } finally {
      await resetMouse();
      await setForcedColors('none');
      restore();
    }
  });
});
