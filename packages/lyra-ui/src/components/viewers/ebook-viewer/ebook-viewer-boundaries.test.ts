import { openedUrls } from '../../../../test/viewer-link-opens.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import JSZip from 'jszip';
import '../../lr-ebook-viewer.js';
import type { LyraEbookViewer } from '../../lr-ebook-viewer.js';
import { __setEpubJsForTesting, type EpubBook } from './ebook-loader.js';
import { MINIMAL_EPUB_BASE64 } from './fixtures/minimal-epub-fixture.js';

const minimalEpubBytes = Uint8Array.from(atob(MINIMAL_EPUB_BASE64), (ch) => ch.charCodeAt(0));

async function buildEpubBytes(files: Record<string, string>): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  for (const [name, text] of Object.entries(files)) zip.file(name, text);
  return zip.generateAsync({ type: 'arraybuffer' });
}

interface FakeEbookHarness {
  readonly spineContentHooks: Array<(doc: Document, section?: unknown) => void>;
  readonly renditionContentHooks: Array<() => void>;
  readonly displayCalls: string[];
  readonly navCalls: string[];
  readonly mount: () => HTMLElement;
}

function installFakeBook(options: {
  readonly spineItems?: unknown[];
  readonly findResults?: () => Promise<Array<{ cfi: string; excerpt: string }>>;
} = {}): FakeEbookHarness {
  const spineContentHooks: Array<(doc: Document, section?: unknown) => void> = [];
  const renditionContentHooks: Array<() => void> = [];
  const displayCalls: string[] = [];
  const navCalls: string[] = [];
  let mountEl!: HTMLElement;

  const book = {
    ready: Promise.resolve(),
    spine: {
      spineItems: options.spineItems ?? [],
      hooks: {
        content: {
          register: (hook: (doc: Document, section?: unknown) => void) => {
            spineContentHooks.push(hook);
          },
        },
        serialize: { register() {} },
      },
    },
    load: () => Promise.resolve(),
    renderTo: (element: HTMLElement) => {
      mountEl = element;
      return {
        display: (target?: string) => {
          displayCalls.push(target ?? '');
          return Promise.resolve();
        },
        prev: () => {
          navCalls.push('prev');
          return Promise.resolve();
        },
        next: () => {
          navCalls.push('next');
          return Promise.resolve();
        },
        on() {},
        hooks: {
          content: {
            register: (hook: () => void) => {
              renditionContentHooks.push(hook);
            },
          },
        },
        annotations: {
          highlight() {},
          remove() {},
        },
      };
    },
    destroy() {},
  };
  __setEpubJsForTesting(() => book as unknown as EpubBook);
  return { spineContentHooks, renditionContentHooks, displayCalls, navCalls, mount: () => mountEl };
}

describe('<lr-ebook-viewer> chapter sanitization, frame lifecycle, and boundary edges', () => {
  const nativeFetch = window.fetch;

  afterEach(() => {
    window.fetch = nativeFetch;
    __setEpubJsForTesting(undefined);
  });

  it('sanitizes chapter links, stylesheets, meta tags, and spine targets across relative and malformed paths', async () => {
    const epubWithRootAndSubdir = await buildEpubBytes({
      'META-INF/container.xml':
        '<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>',
      'OEBPS/content.opf':
        '<package><manifest>'
        + '<item id="root" href="../root-note.xhtml" media-type="application/xhtml+xml"/>'
        + '<item id="ch1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>'
        + '<item id="ch2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>'
        + '</manifest><spine><itemref idref="ch1"/></spine></package>',
      'root-note.xhtml': '<html><body><p>Root</p></body></html>',
      'OEBPS/text/ch1.xhtml': '<html><body><p>Ch1</p></body></html>',
      'OEBPS/text/ch2.xhtml': '<html><body><p>Ch2</p></body></html>',
    });
    window.fetch = () => Promise.resolve(new Response(epubWithRootAndSubdir));

    // Include sparse hole, non-object, non-string href, backslash href, escaping href, root href, and subdir href.
    const sparseSpine: unknown[] = [];
    sparseSpine[0] = null;
    sparseSpine[2] = { href: 42, canonical: 'bad\\path.xhtml' };
    sparseSpine[3] = { href: '../escape.xhtml', canonical: 'text/ch2.xhtml' };
    sparseSpine[4] = { href: 'top.xhtml', canonical: '/OEBPS/text/ch1.xhtml#start' };
    const harness = installFakeBook({ spineItems: sparseSpine });

    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer
      links="event"
      src="https://example.test/book.epub"
    ></lr-ebook-viewer>`);
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false',
      'book ready',
    );
    expect(harness.spineContentHooks.length).to.equal(1);

    const parser = new DOMParser();
    const doc = parser.parseFromString(
      '<!doctype html><html><head>'
      + '<meta charset="utf-8">'
      + '<meta http-equiv="refresh" content="0;url=https://evil.test/">'
      + '<link href="styles/no-rel.css">'
      + '<link rel="preload" href="styles/book.css">'
      + '<link rel="stylesheet">'
      + '<link rel="stylesheet" href="">'
      + '<link rel="stylesheet" href="#frag">'
      + '<link rel="stylesheet" href="blob:https://example.test/valid-css">'
      + '<link rel="stylesheet" href="blob:https://example.test/bad\u0007css">'
      + '<link rel="stylesheet" href="https://evil.test/remote.css">'
      + '<link rel="stylesheet" href="styles/book.css">'
      + '<link rel="stylesheet" href=".">'
      + '</head><body>'
      + '<a id="ok-rel" href="./ch2.xhtml#sec">Ch2</a>'
      + '<a id="ok-frag" href="#top">Top</a>'
      + '<a id="bad-pct" href="ch%ZZ.xhtml">BadPct</a>'
      + '<a id="bad-slash" href="%2Fetc/passwd">BadSlash</a>'
      + '<a id="bad-dot" href=".">Dot</a>'
      + '<a id="bad-query" href="ch2.xhtml?x=1">Query</a>'
      + '<a id="bad-missing" href="missing.xhtml">Missing</a>'
      + '</body></html>',
      'text/html',
    );
    harness.spineContentHooks[0]!(doc, { href: 'text/ch1.xhtml', canonical: 'OEBPS/text/ch1.xhtml' });

    expect(doc.querySelector('meta[http-equiv="refresh"]') === null).to.equal(true);
    expect(doc.querySelector('meta[charset]') !== null).to.equal(true);
    const keptLinks = Array.from(doc.querySelectorAll('link'), (l) => l.getAttribute('href'));
    expect(keptLinks).to.deep.equal(['blob:https://example.test/valid-css', 'styles/book.css']);
    expect(doc.querySelector('#ok-rel')?.getAttribute('href')).to.equal('./ch2.xhtml#sec');
    expect(doc.querySelector('#ok-frag')?.getAttribute('href')).to.equal('#top');
    for (const id of ['bad-pct', 'bad-slash', 'bad-dot', 'bad-query', 'bad-missing']) {
      expect(doc.querySelector(`#${id}`)?.hasAttribute('href'), id).to.equal(false);
    }

    // Also test a book whose manifest and spine have zero targets (targets.size === 0).
    const emptyManifestEpub = await buildEpubBytes({
      'META-INF/container.xml':
        '<container><rootfiles><rootfile full-path="content.opf"/></rootfiles></container>',
      'content.opf': '<package><manifest></manifest><spine></spine></package>',
    });
    window.fetch = () => Promise.resolve(new Response(emptyManifestEpub));
    const emptyHarness = installFakeBook({ spineItems: [] });
    const emptyEl = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer
      src="https://example.test/empty.epub"
    ></lr-ebook-viewer>`);
    await waitUntil(
      () => emptyEl.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false',
      'empty book ready',
    );
    const emptyDoc = parser.parseFromString('<html><body><a id="a" href="ch1.xhtml">Ch1</a></body></html>', 'text/html');
    emptyHarness.spineContentHooks[0]!(emptyDoc);
    expect(emptyDoc.querySelector('#a')?.hasAttribute('href')).to.equal(false);

    // Spine items backed by a Proxy whose length descriptor throws degrades cleanly to 0 spine targets.
    const throwingSpine = new Proxy([] as unknown[], {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'length') throw new TypeError('blocked spine length');
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    });
    window.fetch = () => Promise.resolve(new Response(emptyManifestEpub));
    const proxyHarness = installFakeBook({ spineItems: throwingSpine });
    const proxyEl = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer
      src="https://example.test/proxy.epub"
    ></lr-ebook-viewer>`);
    await waitUntil(
      () => proxyEl.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false',
      'proxy book ready',
    );
    const proxyDoc = parser.parseFromString('<html><body><a id="p" href="ch1.xhtml">P</a></body></html>', 'text/html');
    proxyHarness.spineContentHooks[0]!(proxyDoc);
    expect(proxyDoc.querySelector('#p')?.hasAttribute('href')).to.equal(false);
  });

  it('preserves authored frame titles, disposes removed frame bindings, and handles keyboard, auxclick, re-entrant, and native link activation', async () => {
    window.fetch = () => Promise.resolve(new Response(minimalEpubBytes));
    const harness = installFakeBook();
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer
      links="native"
      src="https://example.test/book.epub"
    ></lr-ebook-viewer>`);
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false',
      'book ready',
    );

    const frameA = document.createElement('iframe');
    frameA.title = 'Authored Chapter Title';
    const frameB = document.createElement('iframe');
    harness.mount().append(frameA, frameB);
    frameA.contentDocument!.body.innerHTML = '<a id="ext" href="https://example.test/out">External</a>';
    frameB.contentDocument!.body.innerHTML = '<a id="b" href="https://example.test/b">B</a>';
    harness.renditionContentHooks[0]!();
    const ext = frameA.contentDocument!.querySelector<HTMLElement>('#ext')!;
    await waitUntil(() => ext.getAttribute('role') === 'link', 'link bound');
    expect(frameA.title).to.equal('Authored Chapter Title');

    const opened: string[] = [];
    const nativeOpen = window.open;
    window.open = ((url?: string | URL) => {
      opened.push(String(url ?? ''));
      return null;
    }) as typeof window.open;
    try {
      const seen: string[] = [];
      let reenter = true;
      el.addEventListener('lr-link-activate', (event) => {
        seen.push((event as CustomEvent<{ href: string }>).detail.href);
        if (reenter) {
          reenter = false;
          // Re-entrant activation while activatingLink is true must be suppressed.
          ext.click();
        }
      });

      // Non-Enter keydown and right-button auxclick are ignored; Enter and middle auxclick activate.
      ext.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
      ext.dispatchEvent(new MouseEvent('auxclick', { button: 2, bubbles: true, cancelable: true }));
      expect(seen.length).to.equal(0);

      ext.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      ext.dispatchEvent(new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true }));
      expect(seen).to.deep.equal(['https://example.test/out', 'https://example.test/out']);
      expect(opened).to.deep.equal(['https://example.test/out', 'https://example.test/out']);
    } finally {
      window.open = nativeOpen;
    }

    // Removing frameB and re-syncing disposes its binding cleanly.
    frameB.remove();
    harness.renditionContentHooks[0]!();
    await el.updateComplete;
    expect(harness.mount().querySelectorAll('iframe').length).to.equal(1);

    // A source assigned by a listener retires the link at once, before the next update.
    expect(openedUrls(el, ext)).to.deep.equal(['https://example.test/out']);
    expect(openedUrls(el, ext, () => { el.src = 'https://example.test/next.epub'; })).to.deep.equal([]);
  });

  it('guards location display, navigation, link activation, and active highlight paint when hosted in a detached iframe without a defaultView', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const doc = iframe.contentDocument!;
      const win = iframe.contentWindow! as Window & { fetch: typeof fetch };
      win.fetch = () => Promise.resolve(new Response(minimalEpubBytes));
      const harness = installFakeBook();

      // Create in the main document so the element upgrades, then adopt into the iframe before detaching the iframe.
      const el = document.createElement('lr-ebook-viewer') as LyraEbookViewer;
      el.links = 'event';
      el.src = 'https://example.test/book.epub';
      doc.body.append(el);
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false',
        'iframe book ready',
      );

      const chapter = doc.createElement('iframe');
      harness.mount().append(chapter);
      chapter.contentDocument!.body.innerHTML = '<a id="ext" href="https://example.test/out">Out</a>';
      harness.renditionContentHooks[0]!();
      const ext = chapter.contentDocument!.querySelector<HTMLElement>('#ext')!;
      await waitUntil(() => ext.getAttribute('role') === 'link', 'iframe chapter link bound');

      // Removing the iframe nulls el.ownerDocument.defaultView while keeping rendition alive.
      iframe.remove();
      expect(el.ownerDocument.defaultView === null).to.equal(true);
      const displaysBefore = harness.displayCalls.length;
      const navsBefore = harness.navCalls.length;
      const activated: string[] = [];
      el.addEventListener('lr-link-activate', (event) => {
        activated.push((event as CustomEvent<{ href: string }>).detail.href);
      });

      el.location = 'epubcfi(/6/4!/4/2)';
      await el.updateComplete;
      // Dispatch click events directly because HTMLElement.click() is suppressed in a detached viewless document.
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true }),
      );
      ext.dispatchEvent(new MouseEvent('click', { button: 0, bubbles: true, cancelable: true }));
      el.highlights = [{ id: 'h1', anchor: { kind: 'cfi', cfi: 'epubcfi(/6/2!/4/2)' } }];
      el.activeHighlightId = 'h1';
      await el.updateComplete;

      expect(harness.displayCalls.length).to.equal(displaysBefore);
      expect(harness.navCalls.length).to.equal(navsBefore);
      expect(activated).to.deep.equal([]);
    } finally {
      iframe.remove();
    }
  });

  it('aborts cleanly when src changes during archive guard and when anchors run after disconnect or unload mutation', async () => {
    // 1. Use a compressed archive so assertEpubArchiveWithinLimits awaits async decompression, then disconnect mid-check.
    const zip = new JSZip();
    zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
    zip.file(
      'META-INF/container.xml',
      '<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>',
      { compression: 'DEFLATE' },
    );
    zip.file(
      'OEBPS/content.opf',
      '<package><manifest><item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/></manifest></package>',
      { compression: 'DEFLATE' },
    );
    zip.file('OEBPS/ch1.xhtml', `<html><body>${'<p>chapter text</p>'.repeat(80)}</body></html>`, {
      compression: 'DEFLATE',
    });
    const deflatedBytes = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
    window.fetch = () => Promise.resolve(new Response(deflatedBytes));
    installFakeBook();
    const nativeParse = window.DOMParser.prototype.parseFromString;
    let staleEl!: LyraEbookViewer;
    let xmlParses = 0;
    let disconnected = false;
    window.DOMParser.prototype.parseFromString = function patchedParse(
      this: DOMParser,
      markup: string,
      type: DOMParserSupportedType,
    ): Document {
      const result = nativeParse.call(this, markup, type);
      if (type === 'application/xml') {
        xmlParses += 1;
        // Disconnect synchronously on the final OPF metadata parse so assertEpubArchiveWithinLimits
        // returns normally and openBook exits at its post-guard staleness check.
        if (xmlParses === 2 && !disconnected && staleEl?.isConnected) {
          disconnected = true;
          staleEl.remove();
        }
      }
      return result;
    };
    try {
      staleEl = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/deflated.epub"></lr-ebook-viewer>`);
      await waitUntil(() => disconnected && !staleEl.isConnected, 'disconnected after archive guard');
      await new Promise((resolve) => setTimeout(resolve, 20));
    } finally {
      window.DOMParser.prototype.parseFromString = nativeParse;
    }
    expect(staleEl.isConnected).to.equal(false);

    // 2. If spine item.unload() disconnects the viewer after findTextQuoteCfi picks a CFI, applyAnchor aborts before display.
    let targetEl!: LyraEbookViewer;
    window.fetch = () => Promise.resolve(new Response(minimalEpubBytes));
    const displayCalls: string[] = [];
    const quoteBook = {
      ready: Promise.resolve(),
      spine: {
        spineItems: [
          {
            load: () => Promise.resolve(),
            find: () => Promise.resolve([{ cfi: 'epubcfi(/6/2!/4/2)', excerpt: 'a passage here' }]),
            unload: () => {
              targetEl.remove();
            },
          },
        ],
        hooks: { content: { register() {} }, serialize: { register() {} } },
      },
      load: () => Promise.resolve(),
      renderTo: () => ({
        display: (cfi?: string) => {
          if (cfi) displayCalls.push(cfi);
          return Promise.resolve();
        },
        prev: () => Promise.resolve(),
        next: () => Promise.resolve(),
        on() {},
        hooks: { content: { register() {} } },
        annotations: { highlight() {}, remove() {} },
      }),
      destroy() {},
    };
    __setEpubJsForTesting(() => quoteBook as unknown as EpubBook);

    targetEl = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/b.epub"></lr-ebook-viewer>`);
    await waitUntil(
      () => targetEl.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false',
      'quote book ready',
    );
    expect(await targetEl.scrollToAnchor({ kind: 'text-quote', quote: 'passage' })).to.equal(false);
    expect(displayCalls).to.deep.equal([]);
  });

  it('reads the book spine once for all chapter links', async () => {
    window.fetch = () => Promise.resolve(new Response(minimalEpubBytes));
    let spineReads = 0;
    const spineItems = new Proxy([{ href: 'text/one.xhtml' }], {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') spineReads += 1;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const harness = installFakeBook({ spineItems });
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/links.epub"></lr-ebook-viewer>`);
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false',
      'book ready',
    );
    spineReads = 0;
    for (let chapter = 0; chapter < 2; chapter += 1) {
      const doc = new DOMParser().parseFromString(
        `<body>${'<a class="in" href="one.xhtml">1</a><a class="out" href="none.xhtml">2</a>'.repeat(50)}</body>`,
        'text/html',
      );
      harness.spineContentHooks[0]!(doc, { href: 'text/two.xhtml' });
      expect(doc.querySelectorAll('a.in[href]').length).to.equal(50);
      expect(doc.querySelectorAll('a.out[href]').length).to.equal(0);
    }
    expect(spineReads).to.equal(1);
  });
});
