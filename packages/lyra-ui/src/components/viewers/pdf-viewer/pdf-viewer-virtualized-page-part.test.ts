import { twoFrames } from '../../../../test/frames.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-pdf-viewer.js';
import '../../lr-virtual-list.js';
import '../../lr-page-rail.js';
import { findDocumentRenderer, loadDocumentRenderer } from '../document-viewer/registry.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sendKeys } from '@web/test-runner-commands';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import {
  stubFetch,
  FakeTextLayer,
  fakeTextContentStream,
  fakePage,
  fakeDocument,
  installFakeLoader,
  waitFor,
  listShadowRoot,
} from '../../../../test/pdf-viewer-fixtures.js';

// These fixtures test locale-sensitive search, not missing translations. Supply their UI
// messages explicitly so strict-console checks do not interrupt an asynchronous render.
for (const locale of ['el', 'lt', 'zz', 'fr']) {
  registerLyraLocale(locale, LYRA_DEFAULT_STRINGS);
}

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

  it('takes --lr-pdf-viewer-toolbar-bg from ::part(toolbar)', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <style>.themed::part(toolbar) { --lr-pdf-viewer-toolbar-bg: rgb(7, 8, 9); }</style>
      <lr-pdf-viewer class="themed"></lr-pdf-viewer>
    </div>`);
    const el = root.querySelector('lr-pdf-viewer') as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/report.pdf';
      await waitFor(el, '[part="toolbar"]');
      expect(getComputedStyle(el.shadowRoot!.querySelector('[part="toolbar"]')!).backgroundColor).to.equal('rgb(7, 8, 9)');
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
      // The layer lies over the page, so an opaque fill would hide the found word.
      const opacity = (mark: HTMLElement): number =>
        Number(/[,/]\s*([\d.]+)\)$/.exec(getComputedStyle(mark).backgroundColor)?.[1]);
      expect(opacity(inactive)).to.be.closeTo(0.3, 0.01);
      expect(getComputedStyle(inactive).color).to.equal("rgba(0, 0, 0, 0)");
      expect(opacity(active)).to.be.closeTo(0.45, 0.01);
      expect(getComputedStyle(active).outlineStyle).to.equal("solid");
      expect(getComputedStyle(active).outlineColor).to.equal(
        tokenColor(el, "--lr-color-warning")
      );
      expect(getComputedStyle(inactive).outlineStyle).to.equal("none");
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

  it("centers the text layer in its page in both directions", async () => {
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
      for (const layer of [ltrLayer, rtlLayer]) {
        const box = layer.getBoundingClientRect();
        const page = layer.parentElement!.getBoundingClientRect();
        expect(box.width).to.be.greaterThan(0);
        expect(box.left + box.width / 2).to.be.closeTo(page.left + page.width / 2, 1);
      }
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
