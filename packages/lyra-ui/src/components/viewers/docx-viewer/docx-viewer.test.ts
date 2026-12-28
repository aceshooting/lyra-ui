import { openedUrls } from '../../../../test/viewer-link-opens.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-docx-viewer.js';
import type { LyraDocxViewer } from '../../lr-docx-viewer.js';
import { stubFetch, useLibrary, BUFFER, highlightPainted } from '../../../../test/docx-viewer-fixtures.js';

// Kept in this file: the qualification record reads the accessibility evidence below from its mount.
/** Fixtures a `<lr-docx-viewer>`, stubs `mammoth.convertToHtml` to resolve `markup` verbatim and
 *  `DOMPurify.sanitize` to the identity function, then sets `src` and awaits the loaded
 *  `[part="content"]` region. Mirrors the `useLibrary`/`stubFetch` primitives every other test in
 *  this file already uses -- just packaged as one helper for the anchor/search tests below, which
 *  don't otherwise care about the conversion/sanitization pipeline itself. */
async function loadWithMarkup(markup: string): Promise<{ el: LyraDocxViewer; restore: () => void }> {
  const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
  useLibrary(el, {
    mammoth: { convertToHtml: () => Promise.resolve({ value: markup, messages: [] }) },
    DOMPurify: { sanitize: (value: string) => value },
  });
  const restore = stubFetch(BUFFER);
  el.src = 'https://example.test/report.docx';
  await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
  return { el, restore };
}

it('discards conversion diagnostics if sanitizing the document replaces its source', async () => {
  const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
  const replacement = 'https://example.test/replacement.docx';
  useLibrary(el, {
    mammoth: {
      convertToHtml: () => Promise.resolve(el.src === replacement
        ? { value: '<p>Retained document</p>', messages: [] }
        : { value: '<p>Retired document</p>', messages: [{ type: 'warning', message: 'Retired diagnostic' }] }),
    },
    DOMPurify: {
      sanitize(markup: string) {
        el.src = replacement;
        return markup;
      },
    },
  });
  let diagnostics = 0;
  el.addEventListener('lr-viewer-diagnostic', () => diagnostics++);
  const restore = stubFetch(BUFFER);
  try {
    el.src = 'https://example.test/retired.docx';
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="content"] p')?.textContent === 'Retained document',
      'the replacement document never rendered',
    );
    expect(diagnostics).to.equal(0);
  } finally {
    restore();
  }
});

/** Turkish has no shipped lyra-ui catalog at all, so the `lang = 'tr'` Turkish-dotless-i
 *  case-folding tests below deliberately fall back to the English default for docxViewerLabel --
 *  expected, not a bug -- while they isolate the locale-aware search/anchor behavior under test.
 *  Suppresses (rather than lets escape under WTR_STRICT_CONSOLE) the resulting fallback warning;
 *  not asserted here because `devWarnOnce` dedupes per (locale, key) for the whole page, so only
 *  the first of these several call sites would ever actually observe it. */
async function withSuppressedLocaleFallbackWarning<T>(operation: () => Promise<T>): Promise<T> {
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    return await operation();
  } finally {
    console.warn = originalWarn;
  }
}

it('validates maxHeight before assigning the base custom property', async () => {
  const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
  el.maxHeight = '10rem;position:fixed';
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.style.position).to.equal('');
  expect(base.style.getPropertyValue('--lr-docx-viewer-max-height')).to.equal('');
  el.maxHeight = 'calc(10rem + 2px)';
  await el.updateComplete;
  expect(base.style.getPropertyValue('--lr-docx-viewer-max-height')).to.equal('calc(10rem + 2px)');
});

describe('scrollToAnchor (fragment)', () => {
  it('scrolls to a heading by id', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1><h2>Section One</h2>');
    try {
      let scrolled = false;
      const heading = el.shadowRoot!.querySelector('#section-one') as HTMLElement;
      heading.scrollIntoView = () => {
        scrolled = true;
      };
      expect(await el.scrollToAnchor({ kind: 'fragment', id: 'section-one' })).to.be.true;
      expect(scrolled).to.be.true;
    } finally {
      restore();
    }
  });

  it('resolves a selector-punctuation id after adoption without ambient or owner CSS.escape', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1><h2>Section One</h2>');
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const ownerDocument = iframe.contentDocument!;
    const ownerWindow = iframe.contentWindow!;
    const specialId = 'section" ] owner';
    const heading = el.shadowRoot!.querySelector('#section-one') as HTMLElement;
    heading.id = specialId;
    const tree = (el as unknown as { headingTree: Array<{ id: string }> }).headingTree;
    tree[1]!.id = specialId;
    const originalParentEscape = window.CSS.escape;
    const originalOwnerEscape = ownerWindow.CSS.escape;
    const originalParentMatchMedia = window.matchMedia;
    const originalOwnerMatchMedia = ownerWindow.matchMedia;
    window.CSS.escape = () => {
      throw new Error('ambient CSS.escape must not be used');
    };
    (ownerWindow.CSS as unknown as { escape?: typeof CSS.escape }).escape = undefined;
    window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
    ownerWindow.matchMedia = (() => ({ matches: true })) as unknown as typeof ownerWindow.matchMedia;
    let behavior: ScrollBehavior | undefined;
    heading.scrollIntoView = (options) => {
      behavior = typeof options === 'object' ? options.behavior : undefined;
    };
    try {
      ownerDocument.adoptNode(el);
      expect(await el.scrollToAnchor({ kind: 'fragment', id: specialId })).to.be.true;
      expect(behavior).to.equal('instant');
    } finally {
      el.remove();
      window.CSS.escape = originalParentEscape;
      ownerWindow.CSS.escape = originalOwnerEscape;
      window.matchMedia = originalParentMatchMedia;
      ownerWindow.matchMedia = originalOwnerMatchMedia;
      iframe.remove();
      restore();
    }
  });

  it('resolves false for an unknown fragment id', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1>');
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    try {
      expect(await el.scrollToAnchor({ kind: 'fragment', id: 'nope' })).to.be.false;
    } finally {
      restore();
    }
  });

  it('resolves false for an empty fragment id instead of matching the first heading', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1>');
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    try {
      expect(await el.scrollToAnchor({ kind: 'fragment', id: '' })).to.be.false;
    } finally {
      restore();
    }
  });

  it('resolves false for any anchor before a document has ever loaded (no content root)', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    expect(await el.scrollToAnchor({ kind: 'fragment', id: 'title' })).to.be.false;
  });

  it('reports its supported anchor kinds', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    expect(el.anchorKinds).to.deep.equal(['fragment', 'text-quote']);
  });

  it('declines an anchor kind neither fragment nor text-quote (e.g. page)', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1>');
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    try {
      expect(await el.scrollToAnchor({ kind: 'page', page: 1 })).to.be.false;
    } finally {
      restore();
    }
  });

  it('still resolves a heading fragment by computed position when its id attribute is missing from the DOM', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1><h2>Section One</h2>');
    try {
      // Simulates DOMPurify's DOM-clobbering protection stripping an id that collides with a
      // `document` property name (see findHeadingByComputedId's own doc comment) -- the heading is
      // still reachable by re-deriving the same slug order getHeadingTree() was built in.
      const heading = el.shadowRoot!.querySelector('#section-one') as HTMLElement;
      heading.removeAttribute('id');
      let scrolled = false;
      heading.scrollIntoView = () => {
        scrolled = true;
      };
      expect(await el.scrollToAnchor({ kind: 'fragment', id: 'section-one' })).to.be.true;
      expect(scrolled).to.be.true;
    } finally {
      restore();
    }
  });
});

describe('search', () => {
  for (const operation of ['search', 'next', 'previous'] as const) {
    it(`stops ${operation} when a search-change listener clears the results`, async () => {
      const { el, restore } = await loadWithMarkup('<p>cat cat</p>');
      try {
        if (operation !== 'search') expect(await el.search('cat')).to.equal(2);
        el.addEventListener('lr-search-change', () => el.clearSearch(), { once: true });
        const result = operation === 'search' ? await el.search('cat')
          : operation === 'next' ? await el.searchNext() : await el.searchPrevious();
        expect(result).to.equal(operation === 'search' ? 0 : false);
        expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(0);
        expect(await el.searchNext()).to.equal(false);
      } finally { restore(); }
    });
  }

  it('creates search walkers, ranges, and marks in its owner document after adoption', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    useLibrary(el, {
      mammoth: {
        convertToHtml: () => Promise.resolve({
          value: '<p>The quick brown fox.</p>',
          messages: [],
        }),
      },
      DOMPurify: { sanitize: (value: string) => value },
    });
    const restoreFetch = stubFetch(BUFFER, true, frameWindow);
    frameDocument.body.append(el);
    const originalCreateTreeWalker = frameDocument.createTreeWalker;
    const originalCreateRange = frameDocument.createRange;
    let walkerCalls = 0;
    let rangeCalls = 0;
    try {
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"] p') !== null);
      frameDocument.createTreeWalker = ((
        root: Node,
        whatToShow?: number,
        filter?: NodeFilter | null,
      ) => {
        walkerCalls++;
        return originalCreateTreeWalker.call(frameDocument, root, whatToShow, filter);
      }) as typeof frameDocument.createTreeWalker;
      frameDocument.createRange = (() => {
        rangeCalls++;
        return originalCreateRange.call(frameDocument);
      }) as typeof frameDocument.createRange;

      expect(await el.search('brown')).to.equal(1);
      expect(walkerCalls, 'bounded indexing uses its own all-node traversal').to.equal(0);
      expect(rangeCalls).to.be.greaterThan(0);
      const mark = el.shadowRoot!.querySelector<HTMLElement>('mark[part~="search-match"]');
      expect(mark !== null).to.equal(true);
      expect(mark!.ownerDocument === frameDocument).to.equal(true);
    } finally {
      frameDocument.createTreeWalker = originalCreateTreeWalker;
      frameDocument.createRange = originalCreateRange;
      el.remove();
      iframe.remove();
      restoreFetch();
    }
  });

  it('finds and counts matches, clearing state fully on src change', async () => {
    const { el, restore } = await loadWithMarkup('<p>The cat sat on the mat, said the cat.</p>');
    try {
      const count = await el.search('cat');
      expect(count).to.equal(2);
      expect(await el.searchNext()).to.be.true;
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.be.greaterThan(0);
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match-active"]').length).to.equal(1);

      el.src = '';
      await waitUntil(() => el.shadowRoot!.querySelectorAll('[part~="search-match"]').length === 0);
    } finally {
      restore();
    }
  });

  it('uses instant scrolling for an active match when reduced motion is requested', async () => {
    const originalMatchMedia = window.matchMedia;
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    let behavior: ScrollBehavior | undefined;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => true,
    })) as typeof window.matchMedia;
    HTMLElement.prototype.scrollIntoView = ((options?: boolean | ScrollIntoViewOptions) => {
      if (typeof options === 'object') behavior = options.behavior;
    }) as typeof HTMLElement.prototype.scrollIntoView;
    const { el, restore } = await loadWithMarkup('<p>The cat sat.</p>');
    try {
      expect(await el.search('cat')).to.equal(1);
      expect(behavior).to.equal('instant');
    } finally {
      restore();
      window.matchMedia = originalMatchMedia;
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it('recomputes an active search and repaints highlights when the effective locale changes on a loaded document', async () => {
    const { el, restore } = await loadWithMarkup('<p>İSTANBUL bright spot</p>');
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'bright spot' } }];
      await el.updateComplete;
      expect(highlightPainted(el)).to.be.true;

      // Under the default (non-Turkish) locale, a plain-ASCII 'istanbul' should not fold-match
      // the dotted-capital-İ text -- establishing the "before" state the locale change must move.
      expect(await el.search('istanbul')).to.equal(0);

      const eventPromise = oneEvent(el, 'lr-search-change');
      const event = await withSuppressedLocaleFallbackWarning(async () => {
        el.lang = 'tr';
        const resolvedEvent = (await eventPromise) as CustomEvent<{ query: string; matchCount: number }>;
        await el.updateComplete;
        return resolvedEvent;
      });
      expect(event.detail.query).to.equal('istanbul');
      expect(event.detail.matchCount).to.equal(1);
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(1);
      // The locale change also re-triggers repaintHighlights(); the earlier highlight must
      // still be painted, not dropped by the recompute.
      expect(highlightPainted(el)).to.be.true;
    } finally { restore(); }
  });

  it('case-folds with the effective locale', async () => {
    const { el, restore } = await loadWithMarkup('<p>İSTANBUL</p>');
    try {
      await withSuppressedLocaleFallbackWarning(async () => {
        el.lang = 'tr';
        await el.updateComplete;
      });
      expect(await el.search('istanbul')).to.equal(1);
    } finally { restore(); }
  });

  it('maps length-changing locale folds back to the exact raw text offsets', async () => {
    const { el, restore } = await loadWithMarkup('<p>İSTANBUL</p>');
    try {
      el.lang = 'en';
      await el.updateComplete;
      expect(await el.search('tan')).to.equal(1);
      const active = el.shadowRoot!.querySelector('[part~="search-match-active"]')!;
      expect(active.textContent).to.equal('TAN');

      expect(await el.search('i')).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part~="search-match-active"]')!.textContent).to.equal('İ');
    } finally { restore(); }
  });

  it('keeps fold-expansion offsets correct across text-node boundaries and combining marks', async () => {
    const { el, restore } = await loadWithMarkup('<p>ÍS<strong>TAN</strong>BUL</p>');
    try {
      await withSuppressedLocaleFallbackWarning(async () => {
        el.lang = 'lt';
        await el.updateComplete;
      });
      expect(await el.search('stan')).to.equal(1);
      const marks = [...el.shadowRoot!.querySelectorAll('[part~="search-match"]')];
      expect(marks.map((mark) => mark.textContent).join('')).to.equal('STAN');
      expect(el.shadowRoot!.querySelector('[part~="search-match-active"]')!.textContent).to.equal('S');
    } finally { restore(); }
  });

  it('caps retained matches and paints only a bounded active window for repetitive content', async () => {
    const { el, restore } = await loadWithMarkup(`<p>${'x '.repeat(1500)}</p>`);
    try {
      let detail: { matchCount: number; matchCountExact: boolean } | undefined;
      el.addEventListener('lr-search-change', (event) => { detail = event.detail; });
      expect(await el.search('x')).to.equal(1000);
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(200);
      expect(detail).to.deep.include({ matchCount: 1000, matchCountExact: false });
    } finally { restore(); }
  });

  it('reserves enough marks for the active multi-node result even inside a cached window', async () => {
    const { el, restore } = await loadWithMarkup('<p>ca<strong>t</strong></p>'.repeat(101));
    try {
      expect(await el.search('cat')).to.equal(101);
      const paragraphs = el.shadowRoot!.querySelectorAll('[part="content"] p');
      const checkActive = (index: number) => {
        const active = paragraphs[index]!.querySelectorAll('[part~="search-match-active"]');
        expect([...active].map(mark => mark.textContent)).to.deep.equal(['ca', 't']);
        expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(200);
      };
      checkActive(0);
      await el.searchNext();
      checkActive(1);
      await el.searchPrevious();
      checkActive(0);
    } finally { restore(); }
  });

  it('fails closed before a cross-node search match would exceed the 200-mark mutation ceiling', async () => {
    const markup = `<p>${'<span>x</span>'.repeat(201)}</p>`;
    const { el, restore } = await loadWithMarkup(markup);
    try {
      expect(await el.search('x'.repeat(201))).to.equal(1);
      expect(el.shadowRoot!.querySelector('mark[part~=search-match]') === null).to.be.true;
    } finally { restore(); }
  });

  it('keeps search results while declining paint when range intersection checks fail', async () => {
    const { el, restore } = await loadWithMarkup('<p>quick <strong>brown</strong> fox</p>');
    const originalIntersectsNode = Range.prototype.intersectsNode;
    Range.prototype.intersectsNode = () => { throw new Error('intersection unavailable'); };
    try {
      expect(await el.search('quick brown')).to.equal(1);
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]')).to.have.length(0);
    } finally {
      Range.prototype.intersectsNode = originalIntersectsNode;
      restore();
    }
  });

  it('does not split an over-budget single Text node to paint a small retained match', async function () {
    // A million characters take several seconds on a busy machine.
    this.timeout(20_000);
    const { el, restore } = await loadWithMarkup('<p></p>');
    try {
      el.shadowRoot!.querySelector('[part=content] p')!
        .append(document.createTextNode('x'.repeat(1_000_001)));
      (el as unknown as { textIndexCache: null }).textIndexCache = null;
      expect(await el.search('x')).to.equal(1_000);
      expect(el.shadowRoot!.querySelector('mark[part~=search-match]') === null).to.be.true;
    } finally { restore(); }
  });

  it('clears search marks with local text merging instead of recursive parent normalization', async () => {
    const { el, restore } = await loadWithMarkup('<p>The cat sat.</p>');
    try {
      expect(await el.search('cat')).to.equal(1);
      const paragraph = el.shadowRoot!.querySelector('[part=content] p') as HTMLElement;
      let normalizeCalls = 0;
      Object.defineProperty(paragraph, 'normalize', {
        configurable: true,
        value: () => { normalizeCalls++; },
      });
      el.clearSearch();
      expect(normalizeCalls).to.equal(0);
      expect(paragraph.childNodes).to.have.length(1);
      expect(paragraph.textContent).to.equal('The cat sat.');
    } finally { restore(); }
  });

  it('removes an empty adjacent text node while unwrapping a search mark', async () => {
    const { el, restore } = await loadWithMarkup('<p>The cat sat.</p>');
    try {
      expect(await el.search('cat')).to.equal(1);
      const paragraph = el.shadowRoot!.querySelector('[part="content"] p') as HTMLElement;
      const mark = paragraph.querySelector('mark[part~="search-match"]')!;
      const before = mark.previousSibling as Text;
      before.data = '';

      el.clearSearch();

      expect(paragraph.textContent).to.equal('cat sat.');
      expect([...paragraph.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent === ''))
        .to.have.length(0);
    } finally {
      restore();
    }
  });

  it('rejects an oversized query without normalizing it and reports a lower bound', async () => {
    const { el, restore } = await loadWithMarkup('<p>needle</p>');
    try {
      let detail: { matchCount: number; matchCountExact: boolean } | undefined;
      el.addEventListener('lr-search-change', (event) => { detail = event.detail; });
      expect(await el.search('x'.repeat(4_097))).to.equal(0);
      expect(detail).to.deep.include({ matchCount: 0, matchCountExact: false });
    } finally { restore(); }
  });

  it('wraps around in both directions', async () => {
    const { el, restore } = await loadWithMarkup('<p>cat cat cat</p>');
    try {
      expect(await el.search('cat')).to.equal(3);
      let detail: { activeIndex: number } | undefined;
      el.addEventListener('lr-search-change', (e) => (detail = (e as CustomEvent).detail));
      expect(await el.searchPrevious()).to.be.true;
      expect(detail?.activeIndex).to.equal(2);
      expect(await el.searchNext()).to.be.true;
      expect(detail?.activeIndex).to.equal(0);
    } finally {
      restore();
    }
  });

  it('navigates the same matches correctly across many consecutive searchNext calls without the document changing (shared text-index cache stays valid)', async () => {
    const { el, restore } = await loadWithMarkup('<p>cat sat cat ran cat slept cat</p>');
    try {
      expect(await el.search('cat')).to.equal(4);
      for (let step = 0; step < 10; step++) {
        expect(await el.searchNext()).to.be.true;
        const marks = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="search-match"]')];
        expect(marks).to.have.lengthOf(4);
        const activeMarks = marks.filter((mark) => mark.getAttribute('part')?.includes('search-match-active'));
        expect(activeMarks).to.have.lengthOf(1);
        // querySelectorAll returns marks in document order, so its index of the active one is
        // directly comparable to searchActiveIndex's own left-to-right match ordering.
        expect(marks.indexOf(activeMarks[0]!)).to.equal((step + 1) % 4);
      }
    } finally {
      restore();
    }
  });

  it('rebuilds the cached text index when a new document loads, without leaking the previous document\'s matches', async () => {
    const { el, restore } = await loadWithMarkup('<p>The cat sat on the mat, said the cat.</p>');
    try {
      expect(await el.search('cat')).to.equal(2);
      // Prime the shared index cache further before the document changes underneath it.
      expect(await el.searchNext()).to.be.true;
      expect(await el.searchNext()).to.be.true;

      useLibrary(el, {
        mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>A brand new document about dogs.</p>', messages: [] }) },
        DOMPurify: { sanitize: (value: string) => value },
      });
      el.src = 'https://example.test/second.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]')?.textContent?.includes('dogs') === true);

      // A fresh search against the new document must reflect only its own content -- if
      // getTextIndex() had reused the first document's cached corpus/entries, "cat" would still
      // report matches (or "dogs" would report none, since it isn't in the old cached text at all).
      expect(await el.search('cat')).to.equal(0);
      expect(await el.search('dogs')).to.equal(1);
      const marks = el.shadowRoot!.querySelectorAll('[part~="search-match"]');
      expect(marks).to.have.lengthOf(1);
      expect(marks[0]!.textContent).to.equal('dogs');
    } finally {
      restore();
    }
  });

  it('paints two matches that share an exact text-node boundary (binary-search offset resolution)', async () => {
    const { el, restore } = await loadWithMarkup('<p><b>cat</b><i>cat</i></p>');
    try {
      expect(await el.search('cat')).to.equal(2);
      const marks = el.shadowRoot!.querySelectorAll('[part~="search-match"]');
      expect(marks).to.have.lengthOf(2);
      expect([...marks].map((mark) => mark.textContent)).to.deep.equal(['cat', 'cat']);
    } finally {
      restore();
    }
  });

  it('resolves 0 and no-ops searchNext/searchPrevious for a query with no matches', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      expect(await el.search('nope')).to.equal(0);
      expect(await el.searchNext()).to.be.false;
      expect(await el.searchPrevious()).to.be.false;
    } finally {
      restore();
    }
  });

  it('clearSearch() clears the query, matches, and painted marks, and fires lr-search-change', async () => {
    const { el, restore } = await loadWithMarkup('<p>The cat sat on the mat.</p>');
    try {
      await el.search('cat');
      const listener = oneEvent(el, 'lr-search-change');
      el.clearSearch();
      const event = (await listener) as CustomEvent<{ query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }>;
      expect(event.detail).to.deep.equal({ query: '', matchCount: 0, matchCountExact: true, activeIndex: -1 });
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(0);
    } finally {
      restore();
    }
  });

  it('is accessible with an active search match', async () => {
    const { el, restore } = await loadWithMarkup('<p>The cat sat on the mat.</p>');
    try {
      await el.search('cat');
      await expect(el).to.be.accessible();
    } finally {
      restore();
    }
  });

  it('finds a match spanning multiple text nodes created by inline markup', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello <b>world</b>, cat!</p>');
    try {
      expect(await el.search('cat')).to.equal(1);
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.be.greaterThan(0);
    } finally {
      restore();
    }
  });

  it('resolves 0 when the query is empty/whitespace-only, clearing any previous matches', async () => {
    const { el, restore } = await loadWithMarkup('<p>The cat sat on the mat.</p>');
    try {
      await el.search('cat');
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.be.greaterThan(0);
      const listener = oneEvent(el, 'lr-search-change');
      const count = await el.search('   ');
      const event = (await listener) as CustomEvent<{ query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }>;
      expect(count).to.equal(0);
      expect(event.detail).to.deep.equal({ query: '   ', matchCount: 0, matchCountExact: true, activeIndex: -1 });
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(0);
    } finally {
      restore();
    }
  });

  it('resolves 0 when no document has loaded (no content root)', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    expect(await el.search('cat')).to.equal(0);
  });

  it('re-derives fresh ranges from the current DOM on repaint, tolerating offsets that no longer resolve to any text node', async () => {
    // A long filler prefix puts stored matches beyond the text remaining after the paragraph shrinks.
    const filler = 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore. ';
    const { el, restore } = await loadWithMarkup(`<p>${filler}The cat sat on the mat, said the cat.</p>`);
    try {
      expect(await el.search('cat')).to.equal(2);
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.be.greaterThan(0);

      // Repaint must tolerate stored offsets that no longer resolve in the current paragraph.
      el.shadowRoot!.querySelector('[part="content"] p')!.textContent = 'x';

      expect(await el.searchNext()).to.be.true;
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(0);
      expect((el.shadowRoot!.querySelector('mark[part~="search-match-active"]')) == null).to.be.true;
    } finally {
      restore();
    }
  });
});

describe('back-compat', () => {
  it('rendering is unchanged with no anchor/search method ever called (only the heading id is additive)', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1><p>Body.</p>');
    try {
      const content = el.shadowRoot!.querySelector('[part="content"]')!;
      expect(content.querySelector('h1')!.textContent).to.equal('Title');
      expect(content.querySelector('p')!.textContent).to.equal('Body.');
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(0);
    } finally {
      restore();
    }
  });
});

it('case-folds a text-quote ANCHOR with the effective locale, matching search()', async () => {
  const { el, restore } = await loadWithMarkup('<p>İSTANBUL</p>');
  try {
    await withSuppressedLocaleFallbackWarning(async () => {
      el.lang = 'tr';
      await el.updateComplete;
      (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
      (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
      // Turkish folds "İ" to "i", not "i̇", so a root-locale fold never matches. search() already
      // passed effectiveLocale; the anchor and highlight paths did not, so the identical quote
      // resolved in lr-email-viewer and silently failed here.
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'istanbul' })).to.be.true;
    });
  } finally { restore(); }
});

it('fails closed on revoked converter diagnostics and renders a subsequent valid source', async () => {
  const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
  const messages = Proxy.revocable([], {});
  messages.revoke();
  let first = true;
  useLibrary(el, {
    mammoth: { convertToHtml: () => {
      const result = first
        ? { value: '<p>Unadmitted conversion</p>', messages: messages.proxy }
        : { value: '<p>Recovered conversion</p>', messages: [] };
      first = false;
      return Promise.resolve(result);
    } },
    DOMPurify: { sanitize: (value: string) => value },
  });
  const restore = stubFetch(BUFFER);
  try {
    let errors = 0;
    el.addEventListener('lr-render-error', () => { errors++; });
    const failed = oneEvent(el, 'lr-render-error');
    el.src = 'https://example.test/revoked-diagnostics.docx';
    await failed;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
    expect(errors).to.equal(1);
    expect(el.shadowRoot!.textContent).not.to.contain('Unadmitted conversion');
    el.src = 'https://example.test/recovered-diagnostics.docx';
    await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]')?.textContent?.includes('Recovered conversion') === true);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    expect(errors).to.equal(1);
  } finally { restore(); }
});

describe('lr-docx-viewer remediation', () => {
  it('does not activate a highlight when a drag selection ends over it', async function () {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;
      await waitUntil(() => highlightPainted(el));
      const paragraph = el.shadowRoot!.querySelector('[part="content"] p')!;
      const range = document.createRange();
      range.setStart(paragraph.firstChild!, 0);
      range.setEnd(paragraph.firstChild!, 5);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      // An engine that drops a range set inside a shadow root leaves nothing to test: skip, visibly.
      if (selection.isCollapsed) {
        selection.removeAllRanges();
        this.skip();
      }
      const originalGetClientRects = Range.prototype.getClientRects;
      Range.prototype.getClientRects = (() => [new DOMRect(0, 0, 1000, 1000)] as unknown as DOMRectList) as typeof Range.prototype.getClientRects;
      let activations = 0;
      el.addEventListener('lr-highlight-activate', () => { activations++; });
      try {
        paragraph.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: 5, clientY: 5 }));
        await aTimeout(0);
        expect(activations).to.equal(0);
      } finally {
        Range.prototype.getClientRects = originalGetClientRects;
        selection.removeAllRanges();
      }
    } finally {
      restore();
    }
  });

  it('marks the activated highlight active for a pointer click as the action list does', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    const originalGetClientRects = Range.prototype.getClientRects;
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;
      await waitUntil(() => highlightPainted(el));
      Range.prototype.getClientRects = (() => [new DOMRect(0, 0, 1000, 1000)] as unknown as DOMRectList) as typeof Range.prototype.getClientRects;
      window.getSelection()?.removeAllRanges();
      el.shadowRoot!.querySelector('[part="content"] p')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true, composed: true, clientX: 5, clientY: 5 }),
      );
      await aTimeout(0);
      expect(el.activeHighlightId).to.equal('h1');
    } finally {
      Range.prototype.getClientRects = originalGetClientRects;
      restore();
    }
  });

  it('names the region with the default for a whitespace-only name', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hi</p>');
    try {
      el.name = '   ';
      await el.updateComplete;
      const labelled = el.shadowRoot!.querySelector('[aria-label]');
      expect(labelled?.getAttribute('aria-label')?.trim().length ?? 0).to.be.greaterThan(0);
    } finally {
      restore();
    }
  });

  it('makes an overflowing document body keyboard scrollable', async () => {
    const { el, restore } = await loadWithMarkup(Array.from({ length: 80 }, (_unused, i) => `<p>Paragraph ${i}</p>`).join(''));
    try {
      el.maxHeight = '6rem';
      await el.updateComplete;
      const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
      await waitUntil(() => body.getAttribute('tabindex') === '0', 'overflowing body never became focusable');
      expect(body.getAttribute('role')).to.equal('region');
    } finally {
      restore();
    }
  });

  it('routes captured external links through cancelable lr-link-activate by default and keeps them passive when links="off"', async () => {
    const { el, restore } = await loadWithMarkup('<p><a href="https://example.org/doc">Doc link</a></p>');
    try {
      expect(el.links).to.equal('event');
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"] a') !== null);
      const link = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="content"] a')!;
      expect(link.hasAttribute('href')).to.equal(false);
      const activated: string[] = [];
      el.addEventListener('lr-link-activate', (event) => { activated.push(event.detail.href); });
      link.click();
      expect(activated).to.deep.equal(['https://example.org/doc']);

      el.links = 'off';
      await el.updateComplete;
      link.click();
      expect(activated).to.deep.equal(['https://example.org/doc']);
      // A source assigned by a listener retires the link at once, before the next update.
      expect(openedUrls(el, link)).to.deep.equal(['https://example.org/doc']);
      expect(openedUrls(el, link, () => { el.src = 'https://example.test/next.docx'; })).to.deep.equal([]);
    } finally {
      restore();
    }
  });
});
