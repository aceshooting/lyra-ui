import { twoFrames } from '../../../../test/frames.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-ebook-viewer.js';
import { __setEpubJsForTesting } from './ebook-loader.js';
import type { LyraEbookViewer } from '../../lr-ebook-viewer.js';
import { assertEpubArchiveWithinLimits } from './epub-resource-guard.js';
import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import { VIEWER_SEARCH_WORK_LIMIT } from '../viewer-search-limits.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../../translations/ar.js';
import '../../../translations/fr.js';
import { fakeBook, stubFetch, deferred, fakeBookWithFeatures } from '../../../../test/ebook-viewer-fixtures.js';

afterEach(() => __setEpubJsForTesting(undefined));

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
