import { twoFrames } from '../../../../test/frames.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-ebook-viewer.js';
import { __setEpubJsForTesting } from './ebook-loader.js';
import type { LyraEbookViewer } from '../../lr-ebook-viewer.js';
import '../../../translations/ar.js';
import '../../../translations/fr.js';
import { fakeBook, stubFetch, deferred, fakeBookWithFeatures } from '../../../../test/ebook-viewer-fixtures.js';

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

afterEach(() => __setEpubJsForTesting(undefined));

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
    const csp = head?.firstElementChild?.getAttribute('content') ?? '';
    expect(csp).to.include("default-src 'none'");
    expect(csp).to.include("base-uri 'none'");
    expect(csp).to.include("form-action 'none'");
    expect(chapter.querySelector('link[rel="preconnect"]') === null).to.equal(true);
    expect(fake.calls.destroy).to.equal(0);
  } finally { restore(); __setEpubJsForTesting(undefined); }
});

it('contains chapter bases, forms, SVG/area links, and routes external chapter links through cancelable lr-link-activate', async () => {
  const fake = fakeBook();
  let contentHook: ((chapter: Document) => void) | undefined;
  let chapterDoc: Document | undefined;
  const book = {
    ...fake.book,
    load: async () => undefined,
    spine: {
      spineItems: [],
      hooks: {
        content: {
          register(hook: (chapter: Document) => void) { contentHook = hook; },
        },
      },
    },
    renderTo(mount: HTMLElement) {
      const iframe = document.createElement('iframe');
      mount.append(iframe);
      chapterDoc = iframe.contentDocument!;
      chapterDoc.open();
      chapterDoc.write(
        '<!doctype html><html><head><base href="https://attacker.example/"></head><body>'
        + '<form action="https://attacker.example/submit" target="_top"><button formaction="https://attacker.example/b" formtarget="_blank">Go</button></form>'
        + '<a id="ext" href="https://example.org/docs" target="_blank" ping="https://tracker.example/">External</a>'
        + '<a id="internal" href="chapter2.xhtml#sec1" target="_blank" ping="https://tracker.example/">Internal</a>'
        + '<a id="proto-rel" href="//attacker.example/leak">ProtoRel</a>'
        + '<a id="js-link" href="javascript:alert(1)">JS</a>'
        + '<a id="login" href="https://user:password@example.com/">Login</a><a id="mail" href="mailto:a@example.org">Mail</a>'
        + '<a id="gone" href="https://example.org/gone">Gone</a>'
        + '<map name="m"><area id="area-ext" href="https://example.org/map" alt="Map"></map>'
        + '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">'
        + '<a id="svg-rel" xlink:href="chapter2.xhtml"><rect width="5" height="5"/></a>'
        + '<a id="svg-ext" xlink:href="https://example.org/svg"><rect width="10" height="10"/></a></svg>'
        + '</body></html>',
      );
      chapterDoc.close();
      contentHook?.(chapterDoc);
      return fake.book.renderTo();
    },
  };
  __setEpubJsForTesting(() => book);
  const restore = stubFetch();
  const opened: Array<[unknown, unknown, unknown]> = [];
  const originalOpen = window.open;
  window.open = ((url?: string | URL, target?: string, features?: string) => {
    opened.push([url, target, features]);
    return null;
  }) as typeof window.open;
  try {
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
    el.src = 'https://example.test/links-book.epub';
    await waitUntil(() => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')?.disabled === false);
    await el.updateComplete;

    expect(chapterDoc!.querySelector('base') === null).to.equal(true);
    expect(chapterDoc!.querySelector('form')?.hasAttribute('action')).to.equal(false);
    expect(chapterDoc!.querySelector('button')?.hasAttribute('formaction')).to.equal(false);
    expect(chapterDoc!.querySelector('button')?.hasAttribute('formtarget')).to.equal(false);
    expect(chapterDoc!.querySelector('#internal')?.getAttribute('href')).to.equal('chapter2.xhtml#sec1');
    expect(chapterDoc!.querySelector('#internal')?.hasAttribute('target')).to.equal(false);
    expect(chapterDoc!.querySelector('#internal')?.hasAttribute('ping')).to.equal(false);
    expect(chapterDoc!.querySelector('#proto-rel')?.hasAttribute('href')).to.equal(false);
    expect(chapterDoc!.querySelector('#proto-rel')?.hasAttribute('data-viewer-href')).to.equal(false);
    expect(chapterDoc!.querySelector('#js-link')?.hasAttribute('href')).to.equal(false);
    expect(chapterDoc!.querySelector('#js-link')?.hasAttribute('data-viewer-href')).to.equal(false);

    const ext = chapterDoc!.querySelector<HTMLElement>('#ext')!;
    const areaExt = chapterDoc!.querySelector<HTMLElement>('#area-ext')!;
    const svgExt = chapterDoc!.querySelector<SVGElement>('#svg-ext')!;
    expect(ext.hasAttribute('href')).to.equal(false);
    expect(areaExt.hasAttribute('href')).to.equal(false);
    expect(svgExt.hasAttribute('xlink:href')).to.equal(false);

    const activated: string[] = [];
    el.addEventListener('lr-link-activate', (event) => {
      activated.push(event.detail.href);
    });
    ext.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    areaExt.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
    svgExt.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(activated).to.deep.equal([
      'https://example.org/docs',
      'https://example.org/map',
      'https://example.org/svg',
    ]);
    expect(opened.length).to.equal(0);

    el.links = 'native';
    await el.updateComplete;
    const cancelOnce = (event: CustomEvent<{ href: string }>) => { event.preventDefault(); };
    el.addEventListener('lr-link-activate', cancelOnce, { once: true });
    ext.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(opened.length).to.equal(0);
    ext.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(opened).to.deep.equal([['https://example.org/docs', '_blank', 'noopener,noreferrer']]);

    el.links = 'off';
    await el.updateComplete;
    const countBeforeOff = activated.length;
    ext.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(activated.length).to.equal(countBeforeOff);

    // Credentials, another scheme or a relative SVG target make no external destination.
    for (const id of ['#login', '#mail', '#svg-rel']) {
      const link = chapterDoc!.querySelector(id)!;
      expect([link.hasAttribute('href'), link.hasAttribute('data-viewer-href')], id).to.deep.equal([false, false]);
    }

    // Links the chapter dropped stay inert, and so does a chapter whose frame epub.js removed.
    chapterDoc!.querySelector('#gone')!.remove();
    el.links = 'event';
    await el.updateComplete;
    for (const [target, event] of [
      [ext, new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true })],
      [chapterDoc!.body, new MouseEvent('click', { bubbles: true, cancelable: true })],
    ] as const) {
      target.dispatchEvent(event);
      expect(event.defaultPrevented).to.equal(false);
    }
    expect(activated.length).to.equal(countBeforeOff);
    ext.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(activated.length).to.equal(countBeforeOff + 1);
    el.shadowRoot!.querySelector('[part="mount"] iframe')!.remove();
    el.name = 'Renamed';
    await el.updateComplete;
    ext.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(activated.length).to.equal(countBeforeOff + 1);
  } finally {
    window.open = originalOpen;
    restore();
    __setEpubJsForTesting(undefined);
  }
});
