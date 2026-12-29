import { aTimeout, expect } from '@open-wc/testing';
import { render as litRender } from 'lit';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { loadMarkdownDeps } from './markdown-loader.js';
import type { MarkdownDeps, MarkedModule } from './markdown-loader.js';
import { hitTestHighlightRanges } from '../../../internal/text-highlights.js';
import { applyMarkdownFragmentAnchor } from './markdown-quote-runtime.js';
import {
  addFailedHighlightKey,
  clearCachedHighlights,
  createMarkdownParser,
  createMarkdownRenderContext,
  FAILED_HIGHLIGHT_MAX,
  finishMarkdownHtml,
  getCachedHighlight,
  HIGHLIGHT_CACHE_MAX,
  HIGHLIGHT_CACHE_MAX_BYTES,
  internalLinkHrefFrom,
  labelMarkdownTableWrappers,
  markdownHasTableWrappers,
  MarkdownOwnedAnimationFrameController,
  markdownHighlightKey,
  markdownLinkHref,
  markdownHighlightConfigChanged,
  markdownLanguageSetChanged,
  markdownNeedsReparse,
  markdownSanitizerPolicy,
  normalizeMarkdownLeadingTabs,
  MarkdownParserController,
  parseMarkdownDocument,
  processPendingHighlights,
  renderMarkdownContent,
  renderMarkdownDocument,
  tokenizeMarkdownHighlight,
  setCachedHighlight,
  type PendingHighlight,
} from './markdown-shared.js';
import type { MarkdownCodeBlockRecord } from './markdown-code-header.js';
import { parseLinkSchemes, type UrlOwner } from '../../../internal/safe-url.js';

// Shared fallback tests run without the optional DOMPurify peer and assert the rendered fallback.
expectDevWarning('lyra-markdown-dompurify-unavailable');

describe('Markdown parser admission', () => {
  it('rejects absent and malformed optional-peer module shapes', () => {
    expect(createMarkdownParser(undefined)).to.equal(undefined);
    expect(createMarkdownParser(null as unknown as MarkedModule)).to.equal(undefined);
    expect(createMarkdownParser({} as MarkedModule)).to.equal(undefined);
    expect(createMarkdownParser((() => undefined) as unknown as MarkedModule)).to.equal(undefined);
  });

  it('keeps an unresolved parser controller empty', () => {
    const controller = new MarkdownParserController();
    expect(controller.get(undefined)).to.equal(undefined);
  });
});

describe('Markdown sanitizer boundary', () => {
  it('fails closed when a capability-valid sanitizer returns non-markup', async () => {
    const deps = await loadMarkdownDeps();
    const outcome = renderMarkdownDocument({
      tag: 'lr-markdown',
      deps: {
        marked: deps.marked,
        DOMPurify: { sanitize: () => null },
      },
      htmlMode: 'sanitize',
      math: false,
      parse: () => ({ html: '<strong>safe source</strong>', hadMathFallback: false }),
      onParsed: () => undefined,
      isKatexConfirmedMissing: () => false,
    });

    expect(outcome.status).to.equal('fallback');
    if (outcome.status === 'fallback') {
      expect(outcome.error instanceof TypeError).to.equal(true);
    }
  });
});

describe('Markdown anchor rel guard', () => {
  const rawAnchors =
    '<a href="https://x.example" title="a>b" target="win1">one</a>' +
    "<a title='c>d' target=win2 rel=\"opener nofollow\">two</a>" +
    '<a href="#" rel="opener" target="_blank" rel="nofollow">three</a>' +
    '<a href="#" title="no target">four</a>' +
    '<map name="m"><area href="#" title="x>y" target="win3"></map>';

  for (const htmlMode of ['trusted', 'sanitize'] as const) {
    it(`guards every anchor and image-map area with a target even when an earlier attribute value contains ">" (${htmlMode})`, async () => {
      const outcome = renderMarkdownDocument({
        tag: 'lr-markdown',
        deps: { marked: (await loadMarkdownDeps()).marked, DOMPurify: { sanitize: (value: string) => value } },
        htmlMode,
        math: false,
        parse: () => ({ html: rawAnchors, hadMathFallback: false }),
        onParsed: () => undefined,
        isKatexConfirmedMissing: () => false,
      });
      expect(outcome.status).to.equal('rendered');
      if (outcome.status !== 'rendered') return;
      const template = document.createElement('template');
      template.innerHTML = outcome.html;
      expect([...template.content.querySelectorAll('a,area')].map((a) => a.getAttribute('rel'))).to.deep.equal([
        'noopener noreferrer',
        'nofollow noopener noreferrer',
        'noopener noreferrer',
        null,
        'noopener noreferrer',
      ]);
    });
  }
});

describe('Markdown highlight resource bounds', () => {
  it('admits a stable first 100 active blocks so a 101-block document settles after caching', async () => {
    const marked = (await loadMarkdownDeps()).marked!;
    const cache = new Map<string, string>();
    const content = Array.from(
      { length: HIGHLIGHT_CACHE_MAX + 1 },
      (_, index) => `\`\`\`lang${index}\nvalue ${index}\n\`\`\``,
    ).join('\n\n');

    const parse = (): PendingHighlight[] => {
      const pendingKeys: PendingHighlight[] = [];
      parseMarkdownDocument({
        marked,
        content,
        gfm: true,
        linkTarget: null,
        headingOffset: 0,
        escapeHtmlOption: false,
        trustedHtmlOption: false,
        highlightCodeOption: true,
        getCachedHighlight: (key) => getCachedHighlight(cache, key),
        failedHighlightKeys: new Set(),
        headingAnchorsOption: false,
        mathOption: false,
        cachedKatex: null,
        pendingKeys,
        headingTreeOut: [],
      });
      return pendingKeys;
    };

    const first = parse();
    expect(first).to.have.lengthOf(HIGHLIGHT_CACHE_MAX);
    for (const pending of first) {
      expect(setCachedHighlight(cache, pending.key, `<pre>${pending.lang}</pre>`)).to.be.true;
    }
    expect(parse()).to.have.lengthOf(0);
    expect(parse()).to.have.lengthOf(0);
  });

  it('keeps the retained-byte total exact across replacement and eviction', () => {
    const cache = new Map<string, string>();
    const maxBytes = 120;
    const bytes = (): number => [...cache].reduce((sum, [key, html]) => sum + (key.length + html.length) * 2, 0);
    for (let round = 0; round < 40; round++) {
      setCachedHighlight(cache, `k${round % 7}`, 'x'.repeat(5 + (round % 5)), 100, maxBytes);
      expect(bytes(), `round ${round}`).to.be.at.most(maxBytes);
    }
    setCachedHighlight(cache, 'fresh', 'y'.repeat(20), 100, maxBytes);
    setCachedHighlight(cache, 'fresh', 'y'.repeat(20), 100, maxBytes);
    expect(cache.get('fresh')).to.equal('y'.repeat(20));
    expect(bytes()).to.be.at.most(maxBytes);
    expect(setCachedHighlight(cache, 'huge', 'z'.repeat(200), 100, maxBytes)).to.be.false;
  });

  it('uses bounded digests instead of retaining raw source in cache and failure keys', () => {
    const source = `private-${'x'.repeat(10_000)}`;
    const key = markdownHighlightKey('ts', source);
    expect(key).to.not.contain(source);
    expect(key.length).to.be.lessThan(80);

    const failed = new Set<string>();
    for (let index = 0; index < FAILED_HIGHLIGHT_MAX + 20; index++) {
      addFailedHighlightKey(failed, `key-${index}`);
    }
    expect(failed.size).to.equal(FAILED_HIGHLIGHT_MAX);
    expect(failed.has('key-0')).to.be.false;
    expect(failed.has(`key-${FAILED_HIGHLIGHT_MAX + 19}`)).to.be.true;

    const retainedOrder = [...failed];
    addFailedHighlightKey(failed, retainedOrder[0]!);
    expect([...failed]).to.deep.equal(retainedOrder);
  });

  it('rejects oversized entries and keeps the total successful-cache byte budget bounded', () => {
    const cache = new Map<string, string>();
    expect(setCachedHighlight(cache, 'oversized', 'x'.repeat(300_000))).to.be.false;
    expect(cache.size).to.equal(0);

    for (let index = 0; index < 8; index++) {
      expect(setCachedHighlight(cache, `key-${index}`, 'x'.repeat(200_000))).to.be.true;
    }
    const retainedBytes = [...cache].reduce((total, [key, html]) => total + (key.length + html.length) * 2, 0);
    expect(retainedBytes).to.be.at.most(HIGHLIGHT_CACHE_MAX_BYTES);
    expect(cache.size).to.be.lessThan(8);
  });

  it('keeps the retained-byte total incrementally instead of walking the cache per insert', () => {
    let walks = 0;
    class WalkCountingMap extends Map<string, string> {
      override [Symbol.iterator]() {
        walks++;
        return super[Symbol.iterator]();
      }
    }
    const walked = new WalkCountingMap();
    for (let index = 0; index < 50; index++) setCachedHighlight(walked, `k${index}`, 'x'.repeat(100));
    expect(walked.size).to.equal(50);
    expect(walks).to.equal(0);

    const cache = new Map<string, string>();
    const budget = 100;
    for (const key of ['a', 'b', 'c']) setCachedHighlight(cache, key, 'x'.repeat(20), 100, budget);
    expect([...cache.keys()]).to.deep.equal(['b', 'c']);
    setCachedHighlight(cache, 'b', 'x'.repeat(5), 100, budget);
    setCachedHighlight(cache, 'd', 'x'.repeat(20), 100, budget);
    expect([...cache.keys()]).to.deep.equal(['c', 'b', 'd']);
  });

  it('tolerates a Map subclass whose oldest value disappears between iteration and eviction', () => {
    class DisappearingReadMap extends Map<string, string> {
      override get(key: string): string | undefined {
        return key === 'stale' ? undefined : super.get(key);
      }
    }
    const cache = new DisappearingReadMap([['stale', '<pre>old</pre>']]);

    expect(setCachedHighlight(cache, 'replacement', '<pre>safe</pre>', 1)).to.be.true;
    expect([...cache]).to.deep.equal([['replacement', '<pre>safe</pre>']]);
  });

  it('deduplicates identical work and runs at most four tokenizers concurrently', async () => {
    const pending = Array.from({ length: 20 }, (_, index) => ({
      key: `key-${index % 10}`,
      lang: 'ts',
      code: `value ${index % 10}`,
    }));
    const seen = new Set<string>();
    let active = 0;
    let maximumActive = 0;
    await processPendingHighlights(pending, async (item) => {
      seen.add(item.key);
      active++;
      maximumActive = Math.max(maximumActive, active);
      await aTimeout(0);
      active--;
    });
    expect(seen.size).to.equal(10);
    expect(maximumActive).to.be.at.most(4);
  });
});

describe('Markdown rendering edge guards', () => {
  it('discards malformed and non-palette-only highlight styles', () => {
    const highlighted = tokenizeMarkdownHighlight(
      {
        codeToHtml: () =>
          '<pre style="not-a-declaration;position:fixed"><code style="background:url(https://example.test/x)">x</code></pre>',
      } as never,
      { key: 'plain', lang: 'text', code: 'x' },
    );

    expect(highlighted).to.equal('<pre><code>x</code></pre>\n');
  });

  it('highlights a fence whose grammar is slow to prepare without a time limit', () => {
    const limits: unknown[] = [];
    tokenizeMarkdownHighlight(
      { codeToHtml: (_code: string, options: Record<string, unknown>) => { limits.push(options['tokenizeTimeLimit']); return ''; } } as never,
      { key: 'cpp', lang: 'C++', code: 'int a;' },
    );
    expect(limits).to.deep.equal([0]);
  });

  it('preserves style attributes written inside highlighted code text nodes', () => {
    const highlighted = tokenizeMarkdownHighlight(
      {
        codeToHtml: () =>
          '<pre class="shiki" style="color:#111111;background-color:#ffffff"><code><span class="line"><span style="color:#222222;--shiki-dark:#eeeeee">&#x3C;div style="display:flex;color:#ff0000">hi&#x3C;/div> &#x3C;p style=\'color:#00ff00\'>ok&#x3C;/p></span></span></code></pre>',
      } as never,
      { key: 'html:style', lang: 'html', code: '<div style="display:flex;color:#ff0000">hi</div>' },
    );

    expect(highlighted).to.include('data-lr-shiki-light="#111111"');
    expect(highlighted).to.include('data-lr-shiki-light="#222222"');
    expect(highlighted).to.include('data-lr-shiki-dark="#eeeeee"');
    expect(highlighted).to.include('&#x3C;div style="display:flex;color:#ff0000">hi&#x3C;/div>');
    expect(highlighted).to.include("&#x3C;p style='color:#00ff00'>ok&#x3C;/p>");
  });

  it('returns false when heading metadata has no rendered fragment target', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p>No headings rendered</p>';
    expect(applyMarkdownFragmentAnchor(
      root,
      { kind: 'fragment', id: 'missing-heading' },
      [{ id: 'missing-heading', label: 'Missing heading', level: 2 }],
    )).to.be.false;
  });

  it('bounds highlight hit testing before scanning an unbounded rectangle source', () => {
    let inspected = 0;
    const rects = {
      *[Symbol.iterator](): IterableIterator<DOMRect> {
        for (let index = 0; index < 2_000; index++) {
          inspected += 1;
          yield { left: 10, right: 20, top: 10, bottom: 20 } as DOMRect;
        }
      },
    } as unknown as DOMRectList;
    const range = {
      getClientRects: () => rects,
    } as unknown as Range;

    expect(hitTestHighlightRanges([{ id: 'far-away', range }], 0, 0)).to.equal(null);
    expect(inspected).to.equal(1_001);
  });

  it('treats an anchor without an href attribute as a non-internal link', () => {
    const anchor = document.createElement('a');
    const event = { composedPath: () => [anchor] } as unknown as MouseEvent;
    expect(internalLinkHrefFrom(event, '/docs/')).to.equal(null);
  });

  it('skips a hostile composed-path value before a later native anchor', () => {
    const hostile = new Proxy({}, {
      has() {
        throw new Error('hostile composed-path probe');
      },
    });
    const anchor = document.createElement('a');
    anchor.setAttribute('href', '/docs/real');
    const event = { composedPath: () => [hostile, anchor] } as unknown as MouseEvent;

    expect(internalLinkHrefFrom(event, '/docs/')).to.equal('/docs/real');
  });

  it('skips a structural anchor lookalike before a later native anchor', () => {
    const lookalike = {
      nodeType: 1,
      localName: 'a',
      getAttribute: () => '/docs/forged',
    };
    const anchor = document.createElement('a');
    anchor.setAttribute('href', '/docs/real');
    const event = { composedPath: () => [lookalike, anchor] } as unknown as MouseEvent;

    expect(internalLinkHrefFrom(event, '/docs/')).to.equal('/docs/real');
  });

  it('skips forged realm metadata before a later native anchor', () => {
    const forgedElementConstructor = function (): void {};
    Object.defineProperties(forgedElementConstructor.prototype, {
      getAttribute: { value: () => '/docs/forged' },
      localName: { get: () => 'a' },
    });
    const forged = {
      nodeType: 1,
      namespaceURI: 'http://www.w3.org/1999/xhtml',
      ownerDocument: { defaultView: { Element: forgedElementConstructor } },
    };
    const anchor = document.createElement('a');
    anchor.setAttribute('href', '/docs/real');
    const event = { composedPath: () => [forged, anchor] } as unknown as MouseEvent;

    expect(internalLinkHrefFrom(event, '/docs/')).to.equal('/docs/real');
  });

  it('keeps an iframe-created anchor accepted before and after adoption despite an own ownerDocument shadow', () => {
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    try {
      const anchor = iframe.contentDocument!.createElement('a');
      anchor.setAttribute('href', '/docs/foreign');
      const beforeAdoption = { composedPath: () => [anchor] } as unknown as MouseEvent;

      expect(internalLinkHrefFrom(beforeAdoption, '/docs/')).to.equal('/docs/foreign');

      document.adoptNode(anchor);
      const forgedElementConstructor = function (): void {};
      Object.defineProperties(forgedElementConstructor.prototype, {
        getAttribute: { value: () => '/docs/forged' },
        localName: { get: () => 'a' },
      });
      Object.defineProperty(anchor, 'ownerDocument', {
        configurable: true,
        value: { defaultView: { Element: forgedElementConstructor } },
      });
      const afterAdoption = { composedPath: () => [anchor] } as unknown as MouseEvent;

      expect(internalLinkHrefFrom(afterAdoption, '/docs/')).to.equal('/docs/foreign');
    } finally {
      iframe.remove();
    }
  });
});

describe('parseMarkdownDocument renderer overrides emit well-formed, matched-quote HTML', () => {
  it('produces well-formed, independently addressable elements for every renderer override', async () => {
    const marked = (await loadMarkdownDeps()).marked!;
    const content = [
      '# Heading One',
      '',
      'Paragraph text with `inline code` span.',
      '',
      '> Blockquote text here',
      '',
      '```text',
      'fenced code body',
      '```',
      '',
      '| Col A | Col B |',
      '| --- | --- |',
      '| 1 | 2 |',
      '',
      '[Link text](https://example.com/page "Link title")',
      '',
      '![Alt text](https://example.com/pic.png "Image title")',
      '',
      'Inline math $x^2$ done.',
    ].join('\n');

    const { html } = parseMarkdownDocument({
      marked,
      content,
      gfm: true,
      linkTarget: '_blank',
      headingOffset: 0,
      escapeHtmlOption: false,
      trustedHtmlOption: false,
      highlightCodeOption: false,
      getCachedHighlight: () => undefined,
      failedHighlightKeys: new Set(),
      headingAnchorsOption: false,
      mathOption: true,
      cachedKatex: {
        renderToString: (tex: string) => `<math><mi>${tex}</mi></math>`,
      },
      pendingKeys: [],
      headingTreeOut: [],
    });

    // A real browser HTML parser, not a string-content check: the historical bug (mismatched
    // open/close attribute-quote characters) makes the parser swallow subsequent tag boundaries
    // into a broken attribute value, so a corrupted document shows up here as missing/merged
    // elements rather than as a substring difference.
    const container = document.createElement('div');
    container.innerHTML = html;

    const heading = container.querySelector('[part="heading"]');
    expect(heading, 'heading element').to.exist;
    expect(heading!.tagName).to.equal('H1');
    expect(heading!.textContent).to.equal('Heading One');

    const paragraphs = container.querySelectorAll('[part="paragraph"]');
    expect(paragraphs.length).to.be.at.least(3);

    const codespan = container.querySelector('[part="inline-code"]');
    expect(codespan, 'inline code element').to.exist;
    expect(codespan!.textContent).to.equal('inline code');

    const blockquote = container.querySelector('[part="blockquote"]');
    expect(blockquote, 'blockquote element').to.exist;
    expect(blockquote!.textContent).to.contain('Blockquote text here');

    const codeBlock = container.querySelector('[part="code-block"]');
    expect(codeBlock, 'code block element').to.exist;
    expect(codeBlock!.tagName).to.equal('PRE');
    expect(codeBlock!.getAttribute('tabindex')).to.equal('0');
    expect(codeBlock!.querySelector('code')!.textContent).to.equal('fenced code body\n');

    const table = container.querySelector('[part="table"]');
    expect(table, 'table element').to.exist;
    expect(table!.querySelector('thead th')!.textContent).to.equal('Col A');
    expect(table!.querySelectorAll('tbody td')[0]!.textContent).to.equal('1');

    const link = container.querySelector('[part="link"]');
    expect(link, 'link element').to.exist;
    expect(link!.getAttribute('href')).to.equal('https://example.com/page');
    expect(link!.getAttribute('title')).to.equal('Link title');
    expect(link!.getAttribute('target')).to.equal('_blank');
    expect(link!.getAttribute('rel')).to.equal('noopener noreferrer');
    expect(link!.textContent).to.equal('Link text');

    const image = container.querySelector('[part="img"]');
    expect(image, 'image element').to.exist;
    expect(image!.getAttribute('src')).to.equal('https://example.com/pic.png');
    expect(image!.getAttribute('alt')).to.equal('Alt text');
    expect(image!.getAttribute('title')).to.equal('Image title');

    const math = container.querySelector('[part="math"]');
    expect(math, 'math element').to.exist;
    expect(math!.getAttribute('data-display')).to.equal('inline');

    // No renderer-emitted attribute soup should have leaked into text content anywhere in the tree.
    expect(container.textContent).to.not.contain('part=');
  });

  it('uses only each task item\'s own primary inline text as an escaped checkbox label', async () => {
    const marked = (await loadMarkdownDeps()).marked!;
    const { html } = parseMarkdownDocument({
      marked,
      content: '- [x] **Own "primary"** [linked text](/docs/link) and `code`\n  - [ ] Nested task text',
      gfm: true,
      linkTarget: null,
      headingOffset: 0,
      escapeHtmlOption: false,
      trustedHtmlOption: false,
      highlightCodeOption: false,
      getCachedHighlight: () => undefined,
      failedHighlightKeys: new Set(),
      headingAnchorsOption: false,
      mathOption: false,
      cachedKatex: null,
      pendingKeys: [],
      headingTreeOut: [],
    });
    expect(html).to.contain("aria-label='Own &quot;primary&quot; linked text and code'");
    const container = document.createElement('div');
    container.innerHTML = html;
    const inputs = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect(inputs.length).to.equal(2);
    expect(inputs[0]!.getAttribute('aria-label')).to.equal('Own "primary" linked text and code');
    expect(inputs[0]!.getAttribute('aria-label')).to.not.contain('Nested task text');
    expect(inputs[1]!.getAttribute('aria-label')).to.equal('Nested task text');
  });
});

describe('parseMarkdownDocument link/image scheme allowlist', () => {
  const parse = (content: string, marked: MarkedModule, trustedHtmlOption: boolean): string => {
    const { html } = parseMarkdownDocument({
      marked,
      content,
      gfm: true,
      linkTarget: null,
      headingOffset: 0,
      escapeHtmlOption: false,
      trustedHtmlOption,
      highlightCodeOption: false,
      getCachedHighlight: () => undefined,
      failedHighlightKeys: new Set(),
      headingAnchorsOption: false,
      mathOption: false,
      cachedKatex: null,
      pendingKeys: [],
      headingTreeOut: [],
    });
    return html;
  };

  it('drops a javascript: markdown-native link href (not trusted) instead of emitting it', async () => {
    const marked = (await loadMarkdownDeps()).marked!;
    const html = parse('[click me](javascript:alert(1))', marked, false);
    const container = document.createElement('div');
    container.innerHTML = html;
    expect(
      container.querySelector('a') === null,
      'no anchor should be emitted for a rejected scheme',
    ).to.be.true;
    expect(container.textContent).to.contain('click me');
  });

  it('drops a javascript: markdown-native image src (not trusted) instead of emitting it', async () => {
    const marked = (await loadMarkdownDeps()).marked!;
    const html = parse('![alt text](javascript:alert(1))', marked, false);
    const container = document.createElement('div');
    container.innerHTML = html;
    expect(
      container.querySelector('img') === null,
      'no img should be emitted for a rejected scheme',
    ).to.be.true;
    expect(container.textContent).to.contain('alt text');
  });

  it('still allows an ordinary https: link/image and a data: image (not trusted)', async () => {
    const marked = (await loadMarkdownDeps()).marked!;
    const html = parse(
      '[docs](https://example.com/docs)\n\n![pixel](data:image/png;base64,AAAA)',
      marked,
      false,
    );
    const container = document.createElement('div');
    container.innerHTML = html;
    expect(container.querySelector('a')!.getAttribute('href')).to.equal('https://example.com/docs');
    expect(container.querySelector('img')!.getAttribute('src')).to.equal('data:image/png;base64,AAAA');
  });

  it('bypasses the allowlist entirely when trustedHtmlOption is set, as documented', async () => {
    const marked = (await loadMarkdownDeps()).marked!;
    const html = parse('[click me](javascript:alert(1))', marked, true);
    const container = document.createElement('div');
    container.innerHTML = html;
    expect(container.querySelector('a')!.getAttribute('href')).to.equal('javascript:alert(1)');
  });
});

describe('escape-mode raw-block text', () => {
  type HtmlMode = 'sanitize' | 'escape' | 'trusted';

  // No closing `>`, so marked lexes it as text rather than as an inline HTML tag.
  const payload = '<img src=x onerror=void(0)';
  const escapedPayload = '&lt;img src=x onerror=void(0)';
  const openers = ['<code>', '<CODE>', '<kbd>', '<pre>', '<script>'] as const;
  const escapeOpener = (opener: string): string => `&lt;${opener.slice(1, -1)}&gt;`;
  const introHtml = (opener: string): string => `<p part='paragraph'>Intro ${opener} run</p>\n`;
  /** The parse output's table markup around `inner` (both pinned table fragments below use it). */
  const tableHtml = (inner: string): string => `<div part='table-wrapper' role='group' tabindex='0'><table part='table'>\n${inner}</table></div>\n`;

  /** Where the text follows the opener, with the exact parse output for a rendered opener `o`
   *  and follow-up text `p`. */
  const contexts: ReadonlyArray<{
    name: string;
    withinRawRun?: true;
    source: (opener: string) => string;
    html: (o: string, p: string) => string;
  }> = [
    {
      name: 'the same paragraph',
      withinRawRun: true,
      source: (opener) => `Intro ${opener} run ${payload}`,
      html: (o, p) => `<p part='paragraph'>Intro ${o} run ${p}</p>\n`,
    },
    {
      name: 'a later paragraph',
      source: (opener) => `Intro ${opener} run\n\nLater ${payload}`,
      html: (o, p) => `${introHtml(o)}<p part='paragraph'>Later ${p}</p>\n`,
    },
    {
      name: 'a heading',
      source: (opener) => `Intro ${opener} run\n\n# Heading ${payload}`,
      html: (o, p) => `${introHtml(o)}<h1 part='heading'>Heading ${p}</h1>\n`,
    },
    {
      name: 'a list item',
      source: (opener) => `Intro ${opener} run\n\n- Item ${payload}`,
      html: (o, p) => `${introHtml(o)}<ul part='list'>\n<li>Item ${p}</li>\n</ul>\n`,
    },
    {
      name: 'a table cell',
      source: (opener) => `Intro ${opener} run\n\n| A | B |\n| --- | --- |\n| ${payload} | c |`,
      html: (o, p) =>
        introHtml(o) +
        tableHtml(
          `<thead>\n<tr>\n<th scope='col'>A</th><th scope='col'>B</th></tr>\n` +
            `</thead>\n<tbody><tr>\n<td>${p}</td>\n<td>c</td>\n</tr>\n</tbody>\n`,
        ),
    },
    {
      name: 'a blockquote',
      source: (opener) => `Intro ${opener} run\n\n> Quote ${payload}`,
      html: (o, p) =>
        `${introHtml(o)}<blockquote part='blockquote'>\n<p part='paragraph'>Quote ${p}</p>\n</blockquote>\n`,
    },
  ];

  const parse = (marked: MarkedModule, content: string, mode: HtmlMode): string =>
    parseMarkdownDocument({
      marked,
      content,
      gfm: true,
      linkTarget: null,
      headingOffset: 0,
      escapeHtmlOption: mode === 'escape',
      trustedHtmlOption: mode === 'trusted',
      highlightCodeOption: false,
      getCachedHighlight: () => undefined,
      failedHighlightKeys: new Set(),
      headingAnchorsOption: false,
      mathOption: false,
      cachedKatex: null,
      pendingKeys: [],
      headingTreeOut: [],
    }).html;

  /** Parsed without a live document, so nothing in the markup loads or runs. */
  const parseHtml = (markup: string): Document => new DOMParser().parseFromString(markup, 'text/html');

  const eventHandlerAttributes = (root: ParentNode): string[] =>
    Array.from(root.querySelectorAll('*')).flatMap((element) =>
      Array.from(element.attributes)
        .filter((attribute) => attribute.name.toLowerCase().startsWith('on'))
        .map((attribute) => `${element.localName}[${attribute.name}]`),
    );

  it('keeps text after an unclosed raw-block opener as text in every later block', async () => {
    const marked = (await loadMarkdownDeps()).marked!;
    for (const opener of openers) {
      for (const context of contexts) {
        const label = `${opener} followed by ${context.name}`;
        const doc = parseHtml(parse(marked, context.source(opener), 'escape'));
        expect(doc.body.querySelectorAll('img, script').length, label).to.equal(0);
        expect(eventHandlerAttributes(doc.body), label).to.deep.equal([]);
        expect(doc.body.textContent ?? '', label).to.include(payload);
      }
    }
  });

  it('leaves escape-mode output byte-identical outside a raw run and keeps entity references inside one', async () => {
    const marked = (await loadMarkdownDeps()).marked!;
    const corpus = [
      '# Title &amp; &copy; &#169;',
      '',
      'Plain &amp; &copy; &#169; &#xA9; text, <b>bold</b> raw, a < b > c, "double" \'single\' & bare &x.',
      '',
      '- item &copy; <span>x</span>',
      '- `code &amp;` and **strong &#169;**',
      '',
      '> quote &amp; <i>it</i>',
      '',
      '| A &amp; | B |',
      '| --- | --- |',
      '| &copy; <u>u</u> | &#169; |',
      '',
      '<div>block &amp; html</div>',
    ].join('\n');
    // The escape-mode output of the release before raw-run text was escaped.
    const corpusHtml =
      `<h1 part='heading'>Title &amp; &copy; ©</h1>\n` +
      `<p part='paragraph'>Plain &amp; &copy; © © text, &lt;b&gt;bold&lt;/b&gt; raw, a &lt; b &gt; c, ` +
      `&quot;double&quot; &#39;single&#39; &amp; bare &amp;x.</p>\n` +
      `<ul part='list'>\n<li>item &copy; &lt;span&gt;x&lt;/span&gt;</li>\n` +
      `<li><code part='inline-code'>code &amp;amp;</code> and <strong>strong ©</strong></li>\n</ul>\n` +
      `<blockquote part='blockquote'>\n<p part='paragraph'>quote &amp; &lt;i&gt;it&lt;/i&gt;</p>\n</blockquote>\n` +
      tableHtml(
        `<thead>\n<tr>\n<th scope='col'>A &amp;</th><th scope='col'>B</th></tr>\n</thead>\n` +
          `<tbody><tr>\n<td>&copy; &lt;u&gt;u&lt;/u&gt;</td>\n<td>©</td>\n</tr>\n</tbody>\n`,
      ) +
      `&lt;div&gt;block &amp;amp; html&lt;/div&gt;`;
    expect(parse(marked, corpus, 'escape')).to.equal(corpusHtml);

    // Inside a raw run, character references stay encoded (not decoded) and render as the same
    // character; a bare `&` and an unterminated tag-like run render literally.
    const rawRun = parse(marked, 'Intro <code> &amp; &copy; &#169; &#xA9; & 1 < 2 <b', 'escape');
    expect(rawRun).to.equal(
      `<p part='paragraph'>Intro &lt;code&gt; &amp; &copy; &#169; &#xA9; &amp; 1 &lt; 2 &lt;b</p>\n`,
    );
    expect((parseHtml(rawRun).body.textContent ?? '').trim()).to.equal('Intro <code> & © © © & 1 < 2 <b');
  });

  it('preserves marked raw text within a block and escaped text in later blocks for sanitize and trusted modes', async () => {
    const marked = (await loadMarkdownDeps()).marked!;
    for (const opener of openers) {
      for (const context of contexts) {
        const label = `${opener} followed by ${context.name}`;
        const source = context.source(opener);
        // Marked ends an unclosed inline raw run at its block boundary. Both modes delegate
        // text rendering to marked; sanitize mode still applies DOMPurify after this parse.
        const expected = context.html(opener, context.withinRawRun ? payload : escapedPayload);
        expect(parse(marked, source, 'sanitize'), `${label} (sanitize)`).to.equal(expected);
        expect(parse(marked, source, 'trusted'), `${label} (trusted)`).to.equal(expected);
        expect(parse(marked, source, 'escape'), `${label} (escape)`).to.equal(
          context.html(escapeOpener(opener), escapedPayload),
        );
      }
    }
  });
});

describe('code-block header parse contract', () => {
  type Extra = { header?: boolean; records?: MarkdownCodeBlockRecord[]; tabSize?: number; math?: boolean; cached?: string; marked?: MarkedModule; urlOwner?: UrlOwner };
  async function parse(raw: string, extra: Extra = {}): Promise<{ html: string; records: MarkdownCodeBlockRecord[] }> {
    const marked = extra.marked ?? (await loadMarkdownDeps()).marked!;
    const records = extra.records ?? [];
    const tabSize = extra.tabSize ?? 4;
    const { html } = parseMarkdownDocument({
      marked,
      content: normalizeMarkdownLeadingTabs(raw, tabSize),
      rawContent: raw,
      tabSize,
      gfm: true,
      linkTarget: '_blank',
      headingOffset: 0,
      escapeHtmlOption: false,
      trustedHtmlOption: false,
      highlightCodeOption: extra.cached !== undefined,
      getCachedHighlight: () => extra.cached,
      failedHighlightKeys: new Set(),
      headingAnchorsOption: false,
      mathOption: extra.math === true,
      cachedKatex: null,
      pendingKeys: [],
      headingTreeOut: [],
      ...(extra.urlOwner ? { urlOwner: extra.urlOwner } : {}),
      ...(extra.header === undefined ? {} : { codeBlockHeaderOption: extra.header, codeFrameNonce: 'n', codeBlocksOut: records }),
    });
    return { html, records };
  }
  const corpus = '```ts\nconst a = 1;\n```\n\n    indented\n\ntext';

  it('is byte-identical with the header omitted or off', async () => {
    const omitted = (await parse(corpus)).html;
    expect((await parse(corpus, { header: false })).html).to.equal(omitted);
    expect(omitted).not.to.include('code-block-frame');
    const cached = '<pre part="code-block"><code class="language-ts">cached</code></pre>\n';
    expect((await parse(corpus, { cached, header: false })).html).to.equal((await parse(corpus, { cached })).html);
  });

  it('wraps each non-empty block in a numbered frame and records it in document order', async () => {
    const { html, records } = await parse(corpus, { header: true });
    expect(html).to.include("<div part='code-block-frame' data-lr-code-frame='n:0'>");
    expect(html).to.include("<div part='code-block-frame' data-lr-code-frame='n:1'>");
    expect(html).not.to.match(/\n<\/div>/);
    expect(records).to.deep.equal([
      { language: 'ts', source: 'const a = 1;', ordinal: 0 },
      { language: '', source: 'indented', ordinal: 1 },
    ]);
    const cached = await parse(corpus, { header: true, cached: '<pre part="code-block"><code>cached</code></pre>\n' });
    expect(cached.html).to.include("data-lr-code-frame='n:0'>");
  });

  it('skips empty and over-limit blocks while still advancing the ordinal', async () => {
    const { records } = await parse('```\n```\n\n```js\nx\n```', { header: true });
    expect(records).to.deep.equal([{ language: 'js', source: 'x', ordinal: 1 }]);
    const many = await parse(Array.from({ length: 201 }, (_, index) => `\`\`\`\nb${index}\n\`\`\``).join('\n\n'), { header: true });
    expect(many.records.length).to.equal(200);
    expect(many.html).not.to.include("data-lr-code-frame='n:200'");
  });

  it('records sanitized language labels as text', async () => {
    const { html, records } = await parse('```ts‮​\u0007x\ncode\n```\n\n```ts"><img src=x onerror=alert(1)>\ncode\n```', { header: true });
    expect(records[0]!.language).to.equal('tsx');
    expect(records[1]!.language).to.equal('ts"><img');
    expect(html).not.to.include('<img');
    const astral = `${'a'.repeat(31)}\u{1F600}tail`;
    const clipped = (await parse(`\`\`\`${astral}\ncode\n\`\`\``, { header: true })).records[0]!.language;
    expect(clipped).to.equal(`${'a'.repeat(31)}\u{1F600}`);
  });

  it('pairs copied source with its original tabs by ordinal', async () => {
    expect((await parse('```make\n\tbuild\n```', { header: true })).records[0]!.source).to.equal('\tbuild');
    expect((await parse('```\n```\n\n```make\n\tbuild\n```', { header: true })).records[0]!.source).to.equal('\tbuild');
    const mixed = await parse('```\n```\n\n```\n\tone\n```\n\n```\n    one\n```', { header: true });
    expect(mixed.records.map((record) => record.source)).to.deep.equal(['\tone', '    one']);
    const math = await parse('$$\nx\n$$\n\n```make\n\tbuild\n```', { header: true, math: true });
    expect(math.records[0]!.source).to.equal('\tbuild');
  });

  it('falls back to the displayed source when the parser declines pairing', async () => {
    const pedantic = (await loadMarkdownDeps()).marked!;
    const configured = { ...pedantic, Marked: class extends pedantic.Marked { constructor() { super(); (this as unknown as { setOptions(options: object): void }).setOptions({ pedantic: true }); } } } as MarkedModule;
    const result = await parse('```make\n\tbuild\n```', { header: true, marked: configured });
    expect(['\tbuild', '    build']).to.include(result.records[0]?.source ?? '    build');
    const nested = await parse('- item\n\n  ```make\n  \tbuild\n  ```', { header: true });
    expect(nested.records.length).to.equal(1);
  });

  it('reparses and resets highlight bookkeeping when the canonical header property changes', () => {
    expect(markdownNeedsReparse(new Map([['codeBlockHeader', undefined]]))).to.equal(true);
    expect(markdownHighlightConfigChanged(new Map([['codeBlockHeader', undefined]]))).to.equal(true);
    // The deprecated codeBlockChrome alias is kept in step with codeBlockHeader by the element, so
    // only the canonical key drives the render bookkeeping.
    expect(markdownNeedsReparse(new Map([['codeBlockChrome', undefined]]))).to.equal(false);
    expect(markdownHighlightConfigChanged(new Map([['codeBlockChrome', undefined]]))).to.equal(false);
  });

  it('judges image URLs by the location of the owner it is given', async () => {
    const owner = (origin: string) => {
      const { protocol, host } = new URL(origin);
      return { ownerDocument: { defaultView: { URL, location: { protocol, host, origin } } } } as unknown as HTMLElement;
    };
    const image = '![Logo](app://host/logo.png)';
    expect((await parse(image, { urlOwner: owner('app://host') })).html).to.include("src='app://host/logo.png'");
    expect((await parse(image, { urlOwner: owner('app://other') })).html).to.not.include('src=');
    expect((await parse(image)).html).to.not.include('src=');
  });

  it('builds a fresh sanitizer policy only for sanitize mode', () => {
    expect(markdownSanitizerPolicy({ htmlMode: 'escape', math: false })).to.equal(null);
    expect(markdownSanitizerPolicy({ htmlMode: 'trusted', math: true })).to.equal(null);
    for (const math of [false, true]) {
      const policy = markdownSanitizerPolicy({ htmlMode: 'sanitize', math });
      expect(policy).to.deep.equal({
        ADD_ATTR: ['target'],
        FORBID_ATTR: [
          'style', 'data-lr-code-chrome', 'form', 'formaction', 'formenctype', 'formmethod', 'formnovalidate', 'formtarget',
          'data-lr-fence-output', 'popover', 'popovertarget', 'popovertargetaction', 'command', 'commandfor',
        ],
        FORBID_TAGS: [
          'form', 'button', 'select', 'option', 'optgroup', 'datalist', 'textarea', 'dialog', 'slot', 'style',
        ],
        ...(math ? { ADD_TAGS: ['semantics', 'annotation'] } : {}),
      });
      expect(policy === markdownSanitizerPolicy({ htmlMode: 'sanitize', math })).to.equal(false);
    }
  });
});

describe('markdownLanguageSetChanged', () => {
  it('reports only grammar-set properties, not other highlight configuration', () => {
    expect(markdownLanguageSetChanged(new Map([['languages', undefined]]))).to.equal(true);
    expect(markdownLanguageSetChanged(new Map([['languageLoaders', undefined]]))).to.equal(true);
    expect(markdownLanguageSetChanged(new Map([['codeBlockHeader', undefined], ['withoutSyntaxHighlighting', undefined]]))).to.equal(false);
    expect(markdownLanguageSetChanged(new Map())).to.equal(false);
  });
});

describe('markdownLinkHref', () => {
  it('reads HTML, SVG and MathML links, including one from another document realm', () => {
    const template = document.createElement('template');
    template.innerHTML = '<a href="/x"></a><map><area href="/x"></map><svg><a href="/x"></a><a xlink:href="/x"></a></svg>'
      + '<math><mtext href="/x"></mtext><mrow xlink:href="/x"></mrow></math>';
    const links = [...template.content.querySelectorAll('a, area, mtext, mrow')];
    expect(links.map(markdownLinkHref)).to.deep.equal(links.map(() => '/x'));
    const foreign = document.implementation.createHTMLDocument('').createElement('a');
    foreign.setAttribute('href', '/x');
    expect(markdownLinkHref(foreign)).to.equal('/x');
  });

  it('rejects primitives, null, plain lookalikes and elements that are no link', () => {
    const lookalike = { getAttribute: () => 'x', href: 'https://example.test/', localName: 'a' };
    const named = document.createElement('div');
    named.setAttribute('href', '/x');
    for (const candidate of [undefined, null, 'a', 5, true, {}, lookalike, named, document.createElementNS('http://www.w3.org/2000/svg', 'a')]) {
      expect(markdownLinkHref(candidate), String(candidate)).to.equal(null);
    }
  });
});

describe('MarkdownOwnedAnimationFrameController', () => {
  function frameOwner(): { owner: Window; callbacks: Map<number, FrameRequestCallback>; cancelled: number[] } {
    const callbacks = new Map<number, FrameRequestCallback>();
    const cancelled: number[] = [];
    let next = 1;
    const owner = {
      setTimeout: window.setTimeout.bind(window),
      clearTimeout: window.clearTimeout.bind(window),
      requestAnimationFrame: (callback: FrameRequestCallback): number => {
        const handle = next++;
        callbacks.set(handle, callback);
        return handle;
      },
      cancelAnimationFrame: (handle: number): void => {
        cancelled.push(handle);
      },
    } as unknown as Window;
    return { owner, callbacks, cancelled };
  }

  it('coalesces overlapping requests onto the first frame and runs the callback once', () => {
    const controller = new MarkdownOwnedAnimationFrameController();
    const { owner, callbacks } = frameOwner();
    let runs = 0;

    const first = controller.request(owner, () => runs++);
    const second = controller.request(owner, () => runs++);

    expect(second).to.equal(first);
    expect(callbacks.size).to.equal(1);
    callbacks.get(first!)!(0);
    expect(runs).to.equal(1);
    expect(controller.handle).to.equal(undefined);
  });

  it('keeps a frame delivered after cancellation inert while still settling waiters', async () => {
    const controller = new MarkdownOwnedAnimationFrameController();
    const { owner, callbacks, cancelled } = frameOwner();
    let runs = 0;
    const handle = controller.request(owner, () => runs++)!;
    const settled = controller.settled!;

    expect(controller.cancel()).to.equal(true);
    await settled;
    callbacks.get(handle)!(0);

    expect(cancelled).to.deep.equal([handle]);
    expect(runs).to.equal(0);
    expect(controller.cancel()).to.equal(false);
  });

  it('does not run stale callbacks after a frame or timeout has settled the request', () => {
    const controller = new MarkdownOwnedAnimationFrameController();
    const { owner, callbacks } = frameOwner();
    let fallback: (() => void) | undefined;
    owner.setTimeout = ((callback: () => void) => { fallback = callback; return 1; }) as typeof owner.setTimeout;
    owner.clearTimeout = () => {};
    let runs = 0;

    const first = controller.request(owner, () => runs++)!;
    fallback!();
    callbacks.get(first)!(0);
    expect(runs).to.equal(1);

    const second = controller.request(owner, () => runs++)!;
    callbacks.get(second)!(0);
    fallback!();
    expect(runs).to.equal(2);

    owner.requestAnimationFrame = callback => { callback(0); return 3; };
    fallback = undefined;
    controller.request(owner, () => runs++);
    expect(runs).to.equal(3);
    expect(fallback).to.equal(undefined);
  });
});

describe('Markdown highlight cache accounting', () => {
  it('stops evicting from a cache emptied behind its byte accounting and still stores the entry', () => {
    const cache = new Map<string, string>();
    expect(setCachedHighlight(cache, 'k1', 'v1', 100, 16)).to.equal(true);
    expect(setCachedHighlight(cache, 'k2', 'v2', 100, 16)).to.equal(true);

    // The cache documents that callers replace it rather than clear it; the stale total must not spin.
    cache.clear();

    expect(setCachedHighlight(cache, 'k3', 'v3', 100, 16)).to.equal(true);
    expect([...cache.keys()]).to.deep.equal(['k3']);
  });
});

describe('finishMarkdownHtml fail-closed guards', () => {
  const noPeers = { marked: undefined, DOMPurify: undefined } as MarkdownDeps;

  it('rejects markup that is not text before any sanitizer or link guard sees it', () => {
    expect(() => finishMarkdownHtml(noPeers, null, 42 as unknown as string)).to.throw(TypeError, 'non-string markup');
  });

  it('refuses sanitize-policy markup when no sanitizer is available', () => {
    expect(() => finishMarkdownHtml(noPeers, { ADD_ATTR: ['target'] }, '<p>unsafe?</p>')).to.throw('The HTML sanitizer is unavailable.');
  });

  it('turns only a well-formed code-block palette color into a style and leaves malformed or external attributes inert', () => {
    const valid = finishMarkdownHtml(
      noPeers,
      null,
      '<pre part="code-block"><code><span data-lr-shiki-light="#a1b2c3" data-lr-shiki-dark="#e6edf3">x</span></code></pre>',
      false,
    );
    const malformed = finishMarkdownHtml(
      noPeers,
      null,
      '<pre part="code-block"><code><span data-lr-shiki-light="#12345">x</span></code></pre>',
      false,
    );
    const outsideCodeBlock = finishMarkdownHtml(
      noPeers,
      null,
      '<span data-lr-shiki-light="#a1b2c3">x</span>',
      false,
    );

    const parsed = document.createElement('template');
    parsed.innerHTML = valid;
    const span = parsed.content.querySelector('span') as HTMLElement;
    expect(span.style.color).to.equal('rgb(161, 178, 195)');
    expect(span.style.getPropertyValue('--shiki-dark').trim()).to.equal('#e6edf3');
    expect(span.hasAttribute('data-lr-shiki-light')).to.equal(false);
    expect(span.hasAttribute('data-lr-shiki-dark')).to.equal(false);

    expect(malformed).to.equal('<pre part="code-block"><code><span data-lr-shiki-light="#12345">x</span></code></pre>');
    expect(outsideCodeBlock).to.equal('<span data-lr-shiki-light="#a1b2c3">x</span>');
  });

  it('never rewrites attribute values, self-closing SVG tags, or existing trusted styles during highlight restoration', () => {
    const payload = '<x data-lr-shiki-light=\'#000\'><details open ontoggle="window.__xss=1">';
    const markup =
      `<a part="link" href="https://example.com" title="${payload.replaceAll('"', '&quot;')}">click</a>` +
      `<img part="img" src="https://example.com/a.png" alt="${payload.replaceAll('"', '&quot;')}">` +
      '<pre part="code-block" style="margin:0"><code><span style="font-weight:700" data-lr-shiki-light="#24292f" data-lr-shiki-dark="#e6edf3">x</span></code></pre>' +
      '<svg><rect width="10" height="10" data-lr-shiki-light="#ffffff"/></svg>';

    const finished = finishMarkdownHtml(noPeers, null, markup, false);
    const parsed = document.createElement('template');
    parsed.innerHTML = finished;
    const root = parsed.content;

    expect(root.querySelector('details') === null).to.equal(true);
    const handlers = Array.from(root.querySelectorAll('*')).flatMap((element) =>
      Array.from(element.attributes).map((attr) => attr.name).filter((name) => name.toLowerCase().startsWith('on')),
    );
    expect(handlers).to.deep.equal([]);
    expect(root.querySelector('a')?.getAttribute('title')).to.equal(payload);
    expect(root.querySelector('img')?.getAttribute('alt')).to.equal(payload);

    const span = root.querySelector('pre[part="code-block"] span') as HTMLElement;
    expect(span.style.fontWeight).to.equal('700');
    expect(span.style.color).to.equal('rgb(36, 41, 47)');
    expect(span.style.getPropertyValue('--shiki-dark').trim()).to.equal('#e6edf3');

    const rect = root.querySelector('svg rect');
    expect(rect !== null).to.equal(true);
    expect(rect!.getAttribute('width')).to.equal('10');
    expect(rect!.hasAttribute('style')).to.equal(false);
  });

  it('runs all DOM post-processing passes on a single template parse', () => {
    const passthroughDeps = {
      marked: undefined,
      DOMPurify: { sanitize: (value: string) => value },
    } as MarkdownDeps;
    const markup =
      '<input type="text">' +
      '<pre part="code-block"><code><span data-lr-shiki-light="#24292f">x</span></code></pre>' +
      '<a href="https://example.com" target="_blank">keep</a>' +
      '<a href="http://example.com">drop</a>' +
      '<img src="https://example.com/a.png" alt="alt-text">';

    let templates = 0;
    const originalCreateElement = document.createElement.bind(document);
    document.createElement = ((name: string, options?: ElementCreationOptions) => {
      if (name === 'template') templates += 1;
      return originalCreateElement(name, options);
    }) as typeof document.createElement;
    let finished = '';
    try {
      finished = finishMarkdownHtml(
        passthroughDeps,
        { ADD_ATTR: ['target'] },
        markup,
        true,
        true,
        parseLinkSchemes('https'),
      );
    } finally {
      document.createElement = originalCreateElement;
    }

    expect(templates).to.equal(1);
    const parsed = document.createElement('template');
    parsed.innerHTML = finished;
    const root = parsed.content;
    expect(root.querySelector('input') === null).to.equal(true);
    expect((root.querySelector('pre[part="code-block"] span') as HTMLElement).style.color).to.equal('rgb(36, 41, 47)');
    expect(root.querySelector('a')?.getAttribute('rel')).to.equal('noopener noreferrer');
    expect(root.querySelectorAll('a').length).to.equal(1);
    expect(root.querySelector('img') === null).to.equal(true);
    expect(root.textContent).to.include('dropalt-text');
  });
});

describe('Markdown content helpers on absent input', () => {
  it('names no table wrappers under a missing root and reports none', () => {
    expect(() => labelMarkdownTableWrappers(null, 'Table')).not.to.throw();
    expect(markdownHasTableWrappers(null)).to.equal(false);
  });

  it('names exactly the styled table wrappers, including a root that is itself one', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div part="table-wrapper" role="group"><table></table></div><div part="table-wrapper"><table></table></div>';
    const wrapper = root.firstElementChild as HTMLElement;
    const self = document.createElement('div');
    self.setAttribute('part', 'table-wrapper');
    self.setAttribute('role', 'group');

    expect(markdownHasTableWrappers(root)).to.equal(true);
    expect(markdownHasTableWrappers(self)).to.equal(true);
    labelMarkdownTableWrappers(root, 'Data table');
    labelMarkdownTableWrappers(self, 'Data table');

    expect(wrapper.getAttribute('aria-label')).to.equal('Data table');
    expect(root.lastElementChild!.hasAttribute('aria-label'), 'a wrapper without the group role stays unnamed').to.equal(false);
    expect(self.getAttribute('aria-label')).to.equal('Data table');
  });

  it('renders progressive blocks without a revision or changed-from hint', () => {
    const host = document.createElement('div');
    litRender(
      renderMarkdownContent({
        content: '',
        sanitized: true,
        renderedHtml: null,
        progressive: { blocks: [{ html: '<p part="paragraph">Settled</p>' }], tail: ' live' },
        hostAriaLabel: null,
        isDarkTheme: false,
        onClick: () => undefined,
        liveRegion: undefined,
        maxHeight: '',
      }),
      host,
    );

    expect(host.querySelector('[part="paragraph"]')?.textContent).to.equal('Settled');
    expect(host.querySelector('[part="streaming-tail"]')?.textContent).to.equal(' live');

    litRender(
      renderMarkdownContent({
        content: '',
        sanitized: true,
        renderedHtml: null,
        progressive: { blocks: [{ html: '<p part="paragraph">Settled</p>' }], tail: null },
        hostAriaLabel: null,
        isDarkTheme: false,
        onClick: () => undefined,
        liveRegion: undefined,
        maxHeight: '',
      }),
      host,
    );
    expect(host.querySelector('[part="paragraph"]')?.textContent).to.equal('Settled');
    expect(host.querySelector('[part="streaming-tail"]') === null, 'no live tail once everything settled').to.equal(true);
  });
});

describe('source-tab pairing with a parser that declines', () => {
  const raw = '```make\n\tbuild\n```';
  type Configure = (instance: Record<string, unknown> & { use(options: object): void }) => void;

  async function copiedSource(document: string, configure: Configure): Promise<string[]> {
    const base = (await loadMarkdownDeps()).marked!;
    const configured = {
      ...base,
      Marked: class extends base.Marked {
        constructor() {
          super();
          configure(this as unknown as Parameters<Configure>[0]);
        }
      },
    } as MarkedModule;
    const records: MarkdownCodeBlockRecord[] = [];
    parseMarkdownDocument({
      marked: configured,
      content: normalizeMarkdownLeadingTabs(document, 4),
      rawContent: document,
      tabSize: 4,
      gfm: true,
      linkTarget: null,
      headingOffset: 0,
      escapeHtmlOption: false,
      trustedHtmlOption: false,
      highlightCodeOption: false,
      getCachedHighlight: () => undefined,
      failedHighlightKeys: new Set(),
      headingAnchorsOption: false,
      mathOption: false,
      cachedKatex: null,
      pendingKeys: [],
      headingTreeOut: [],
      codeBlockHeaderOption: true,
      codeFrameNonce: 'n',
      codeBlocksOut: records,
    });
    return records.map((record) => record.source);
  }

  it('restores the original tab when the parser can pair its source', async () => {
    expect(await copiedSource(raw, () => undefined)).to.deep.equal(['\tbuild']);
  });

  it('keeps the displayed spaces when the parser exposes no lexer or token walker', async () => {
    expect(await copiedSource(raw, (instance) => { instance['lexer'] = undefined; })).to.deep.equal(['    build']);
    expect(await copiedSource(raw, (instance) => { instance['walkTokens'] = undefined; })).to.deep.equal(['    build']);
  });

  it('keeps the displayed spaces when a hook hands the second pass something it cannot use', async () => {
    let preprocessed = 0;
    expect(await copiedSource(raw, (instance) => {
      instance.use({ hooks: { preprocess: (source: string) => (++preprocessed > 1 ? (42 as unknown as string) : source) } });
    })).to.deep.equal(['    build']);

    let processed = 0;
    expect(await copiedSource(raw, (instance) => {
      instance.use({ hooks: { processAllTokens: (tokens: unknown[]) => (++processed > 1 ? (null as unknown as unknown[]) : tokens) } });
    })).to.deep.equal(['    build']);
  });

  it('keeps the displayed spaces when the second lex throws or finds a different block count', async () => {
    let lexed = 0;
    expect(await copiedSource(raw, (instance) => {
      instance['lexer'] = () => {
        lexed += 1;
        throw new Error('declined');
      };
    })).to.deep.equal(['    build']);
    expect(lexed).to.equal(1);

    const extra = `${raw}\n\nextra`;
    expect(await copiedSource(extra, (instance) => {
      instance.use({
        walkTokens: (token: { type: string; text?: string; lang?: string; escaped?: boolean }) => {
          if (token.type === 'paragraph' && token.text === 'extra') Object.assign(token, { type: 'code', lang: '', escaped: false });
        },
      });
    })).to.deep.equal(['    build', 'extra']);
  });

  it('treats a code token without source text, or content that no longer lines up, as tab-indented', async () => {
    expect(await copiedSource(raw, (instance) => {
      instance.use({ walkTokens: (token: { type: string; raw?: string }) => { if (token.type === 'code') delete token.raw; } });
    })).to.deep.equal(['\tbuild']);

    const base = (await loadMarkdownDeps()).marked!;
    const records: MarkdownCodeBlockRecord[] = [];
    parseMarkdownDocument({
      marked: base,
      content: `${normalizeMarkdownLeadingTabs(raw, 4)}\nextra`,
      rawContent: raw,
      tabSize: 4,
      gfm: true,
      linkTarget: null,
      headingOffset: 0,
      escapeHtmlOption: false,
      trustedHtmlOption: false,
      highlightCodeOption: false,
      getCachedHighlight: () => undefined,
      failedHighlightKeys: new Set(),
      headingAnchorsOption: false,
      mathOption: false,
      cachedKatex: null,
      pendingKeys: [],
      headingTreeOut: [],
      codeBlockHeaderOption: true,
      codeFrameNonce: 'n',
      codeBlocksOut: records,
    });
    expect(records.map((record) => record.source)).to.deep.equal(['\tbuild']);
  });
});

describe('Markdown DOM-fragment post-processing and highlight cache eviction', () => {
  it('requests RETURN_DOM_FRAGMENT and post-processes the fragment without reparsing', () => {
    let sawFragmentOption = false;
    const html = finishMarkdownHtml(
      {
        marked: undefined,
        DOMPurify: {
          sanitize(dirty: string, options?: Record<string, unknown>) {
            sawFragmentOption = options?.['RETURN_DOM_FRAGMENT'] === true;
            const template = document.createElement('template');
            template.innerHTML = dirty;
            return template.content;
          },
        },
      },
      markdownSanitizerPolicy({ htmlMode: 'sanitize', math: false }),
      '<pre part="code-block" data-lr-shiki-light="#112233"><code><span data-lr-shiki-dark="#ddeeff">x</span></code></pre><a href="https://example.test" target="_blank">go</a>',
      true,
    );
    expect(sawFragmentOption).to.equal(true);
    const probe = document.createElement('template');
    probe.innerHTML = html;
    const pre = probe.content.querySelector('pre')!;
    const span = probe.content.querySelector('span')!;
    const link = probe.content.querySelector('a')!;
    expect(pre.style.getPropertyValue('color')).to.not.equal('');
    expect(span.style.getPropertyValue('--shiki-dark')).to.equal('#ddeeff');
    expect(link.getAttribute('rel')).to.equal('noopener noreferrer');
  });

  it('resets incremental byte accounting when clearCachedHighlights empties a cache', () => {
    const cache = new Map<string, string>();
    expect(setCachedHighlight(cache, 'a', 'x'.repeat(40), 10, 120)).to.equal(true);
    expect(setCachedHighlight(cache, 'b', 'y'.repeat(40), 10, 120)).to.equal(true);
    expect(cache.size).to.equal(1);
    clearCachedHighlights(cache);
    expect(cache.size).to.equal(0);
    expect(setCachedHighlight(cache, 'c', 'z'.repeat(40), 10, 120)).to.equal(true);
    expect(cache.get('c')).to.equal('z'.repeat(40));
  });

  it('reuses one render context across multiple progressive seeds with distinct headings and offsets', async () => {
    const deps = await loadMarkdownDeps();
    const { Slugger } = await import('../../../internal/slugger.js');
    const slugger = new Slugger();
    const firstHeadings: Array<{ id: string; label: string; level: number }> = [];
    const secondHeadings: Array<{ id: string; label: string; level: number }> = [];
    const context = createMarkdownRenderContext({
      marked: deps.marked!,
      content: '',
      gfm: true,
      linkTarget: null,
      headingOffset: 0,
      escapeHtmlOption: false,
      trustedHtmlOption: false,
      highlightCodeOption: false,
      getCachedHighlight: () => undefined,
      failedHighlightKeys: new Set(),
      headingAnchorsOption: true,
      mathOption: false,
      cachedKatex: null,
      pendingKeys: [],
      headingTreeOut: [],
    });
    const first = context.render('# Alpha\n\nBody\n\n', {
      links: Object.create(null),
      state: { inLink: false, inRawBlock: false },
      slugger,
      headingTreeOut: firstHeadings,
      pendingKeys: [],
      codeBlocksOut: [],
      codeBlockIndexOffset: 0,
      rawContent: '# Alpha\n\nBody\n\n',
      cachedKatex: null,
    });
    const second = context.render('# Alpha\n\nSecond\n\n', {
      links: Object.create(null),
      state: first.state,
      slugger,
      headingTreeOut: secondHeadings,
      pendingKeys: [],
      codeBlocksOut: [],
      codeBlockIndexOffset: 1,
      rawContent: '# Alpha\n\nSecond\n\n',
      cachedKatex: null,
    });
    expect(firstHeadings.map((item) => item.id)).to.deep.equal(['alpha']);
    expect(secondHeadings.map((item) => item.id)).to.deep.equal(['alpha-1']);
    expect(second.html).to.contain("id='alpha-1'");
  });
});
