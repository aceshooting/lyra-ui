import { aTimeout, expect } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-markdown.js';
import '../../lr-markdown-core.js';
import { preloadMarkdown, type LyraMarkdown } from '../../lr-markdown.js';
import type { LyraMarkdownCore } from '../../lr-markdown-core.js';
import { parseLinkSchemes } from '../../../internal/safe-url.js';
import { loadMarkdownDeps, type MarkdownDeps } from './markdown-loader.js';
import {
  finishMarkdownHtml,
  markdownSanitizerPolicy,
  parseMarkdownDocument,
  renderMarkdownDocument,
} from './markdown-shared.js';

type MarkdownElement = LyraMarkdown | LyraMarkdownCore;

const mounted: MarkdownElement[] = [];

afterEach(() => {
  for (const element of mounted.splice(0)) element.remove();
});

async function mountMarkdown(tag: 'lr-markdown' | 'lr-markdown-core'): Promise<MarkdownElement> {
  await preloadMarkdown();
  const element = document.createElement(tag) as MarkdownElement;
  element.withoutSyntaxHighlighting = true;
  mounted.push(element);
  document.body.append(element);
  await element.updateComplete;
  return element;
}

describe('Markdown fragment sanitization and single-insertion safety', () => {
  for (const tag of ['lr-markdown', 'lr-markdown-core'] as const) {
    it(`${tag} commits a sanitized DocumentFragment directly without reparsing through a template`, async () => {
      const element = await mountMarkdown(tag);
      const deps = (element as unknown as { deps: MarkdownDeps }).deps;
      const originalSanitize = deps.DOMPurify!.sanitize.bind(deps.DOMPurify!);
      const seenOptions: Array<Record<string, unknown> | undefined> = [];
      deps.DOMPurify = {
        sanitize(dirty: string, config?: Record<string, unknown>) {
          seenOptions.push(config);
          return originalSanitize(dirty, config);
        },
      };

      const originalCreateElement = document.createElement.bind(document);
      let templateCreations = 0;
      document.createElement = ((name: string, options?: ElementCreationOptions) => {
        if (name.toLowerCase() === 'template') templateCreations += 1;
        return originalCreateElement(name, options);
      }) as typeof document.createElement;

      try {
        element.content = '# Heading\n\nSome **bold** text and [link](https://example.com) and `code`.\n\n- one\n- two';
        await element.updateComplete;
      } finally {
        document.createElement = originalCreateElement;
      }

      expect(seenOptions.length).to.equal(1);
      expect(seenOptions[0]).to.deep.equal({
        ...markdownSanitizerPolicy({ htmlMode: 'sanitize', math: false }),
        RETURN_DOM_FRAGMENT: true,
      });
      expect(templateCreations).to.equal(0);
      const content = element.shadowRoot!.querySelector('[part="content"]')!;
      expect(content.querySelector('h1')?.textContent).to.equal('Heading');
      expect(content.querySelector('strong')?.textContent).to.equal('bold');
      expect(content.querySelector('a')?.getAttribute('href')).to.equal('https://example.com');
      expect(content.querySelector('code')?.textContent).to.equal('code');
      expect(content.querySelectorAll('li').length).to.equal(2);
    });

    it(`${tag} preserves committed fragment nodes across unrelated re-renders and recovers after fallback`, async () => {
      const element = await mountMarkdown(tag);
      element.content = '# Keep\n\nStable paragraph.';
      await element.updateComplete;
      const content = element.shadowRoot!.querySelector('[part="content"]')!;
      const paragraph = content.querySelector('p')!;
      expect(paragraph.textContent).to.equal('Stable paragraph.');

      element.maxHeight = '12rem';
      element.strings = { markdownTableRegion: 'Grid' };
      element.requestUpdate();
      await element.updateComplete;

      expect(content.querySelector('p') === paragraph).to.equal(true);
      expect(content.querySelector('p')?.textContent).to.equal('Stable paragraph.');

      element.streamingRender = 'plain';
      element.streaming = true;
      await element.updateComplete;
      expect(content.hasAttribute('data-fallback')).to.equal(true);
      expect(content.querySelector('p') === null).to.equal(true);

      element.streaming = false;
      await element.updateComplete;
      expect(content.hasAttribute('data-fallback')).to.equal(false);
      expect(content.querySelector('p')?.textContent).to.equal('Stable paragraph.');
    });

    it(`${tag} skips redundant pre-first-update refreshTheme callbacks while still refreshing on post-mount theme changes`, async () => {
      await preloadMarkdown();
      const originalSheets = document.adoptedStyleSheets;
      const sheet = new CSSStyleSheet();
      document.adoptedStyleSheets = [...originalSheets, sheet];

      const element = document.createElement(tag) as MarkdownElement;
      element.withoutSyntaxHighlighting = true;
      element.content = '# Theme mount';
      const originalScheduleUpdate = Reflect.get(element, 'scheduleUpdate') as (
        this: MarkdownElement,
      ) => void | Promise<unknown>;
      Reflect.set(element, 'scheduleUpdate', function (this: MarkdownElement): void | Promise<unknown> {
        // Mirror LyraElement holding first update while async token/hydration setup resolves.
        if (this.hasUpdated) return originalScheduleUpdate.call(this);
        return Promise.resolve().then(() => originalScheduleUpdate.call(this));
      });
      let refreshCalls = 0;
      const originalRefresh = element.refreshTheme.bind(element);
      element.refreshTheme = () => {
        refreshCalls += 1;
        originalRefresh();
      };
      mounted.push(element);

      try {
        document.body.append(element);
        // Simulate an adopted stylesheet update in the same mount turn before first update runs.
        sheet.replaceSync(':root { --lr-theme-markdown-mount-probe: 1; }');
        await element.updateComplete;
        await aTimeout(0);
        expect(refreshCalls, 'first update should read theme once instead of once before and once during willUpdate').to.equal(1);

        // Once the first update has completed, theme changes must refresh normally.
        sheet.replaceSync(':root { --lr-theme-markdown-mount-probe: 2; }');
        await aTimeout(0);
        expect(refreshCalls).to.equal(2);
      } finally {
        document.adoptedStyleSheets = originalSheets;
      }
    });

    it(`${tag} preserves focused links and open details across reparses that yield identical sanitized output`, async () => {
      const element = await mountMarkdown(tag);
      element.content = '[Read](https://example.test/)\n\n<details><summary>Info</summary>Body</details>';
      await element.updateComplete;

      const content = element.shadowRoot!.querySelector('[part="content"]')!;
      const link = content.querySelector<HTMLAnchorElement>('a')!;
      const details = content.querySelector<HTMLDetailsElement>('details')!;
      details.open = true;
      await focusByKeyboard(link);
      expect(element.shadowRoot!.activeElement === link).to.equal(true);
      expect(details.open).to.equal(true);

      let settledEvents = 0;
      element.addEventListener('lr-content-settled', () => { settledEvents += 1; });

      // Option-triggered reparse with identical sanitized output must keep DOM, focus, and open state.
      element.withoutImages = true;
      await element.updateComplete;
      expect(content.querySelector('a') === link).to.equal(true);
      expect(element.shadowRoot!.activeElement === link).to.equal(true);
      expect(content.querySelector('details') === details).to.equal(true);
      expect(details.open).to.equal(true);
      expect(settledEvents).to.equal(0);

      // Link-scheme allowlist reparse that keeps the same link must also preserve DOM and focus.
      element.linkSchemes = 'https';
      await element.updateComplete;
      expect(content.querySelector('a') === link).to.equal(true);
      expect(element.shadowRoot!.activeElement === link).to.equal(true);
      expect(details.open).to.equal(true);
      expect(settledEvents).to.equal(0);

      // Sanitizer-stripped markup producing identical output preserves the committed DOM nodes too.
      element.content = '[Read](https://example.test/)<script>window.__ignored = 1;</script>\n\n<details><summary>Info</summary>Body</details>';
      await element.updateComplete;
      expect(content.querySelector('a') === link).to.equal(true);
      expect(element.shadowRoot!.activeElement === link).to.equal(true);
      expect(content.querySelector('details') === details).to.equal(true);
      expect(details.open).to.equal(true);

      // Removing a disallowed <input> between text leaves adjacent text nodes whose serialized HTML
      // matches a single text node; coalescing contiguous text keeps the disclosure open and focused.
      element.content = '[Read](https://example.test/)\n\n<details><summary>Info</summary>AB</details>';
      await element.updateComplete;
      const coalescedLink = content.querySelector<HTMLAnchorElement>('a')!;
      const coalescedDetails = content.querySelector<HTMLDetailsElement>('details')!;
      coalescedDetails.open = true;
      await focusByKeyboard(coalescedLink);
      element.content = '[Read](https://example.test/)\n\n<details><summary>Info</summary>A<input type="text">B</details>';
      await element.updateComplete;
      expect(content.querySelector('a') === coalescedLink).to.equal(true);
      expect(element.shadowRoot!.activeElement === coalescedLink).to.equal(true);
      expect(content.querySelector('details') === coalescedDetails).to.equal(true);
      expect(coalescedDetails.open).to.equal(true);

      // Changes inside an HTML <template>'s DocumentFragment content must still replace the DOM.
      element.content = '<div><template><p>A</p></template></div>';
      await element.updateComplete;
      expect(content.querySelector('template')?.content.textContent).to.equal('A');

      element.content = '<div><template><p>B</p></template></div>';
      await element.updateComplete;
      expect(content.querySelector('template')?.content.textContent).to.equal('B');
    });
  }

  it('matches string sanitization output identically when preferFragment is enabled', async () => {
    const deps = await loadMarkdownDeps();
    const corpus = [
      '# Title',
      '',
      'Prose with **bold**, *em*, `code`, and [https](https://example.com) plus [http](http://example.com).',
      '',
      '- [x] done',
      '- [ ] todo',
      '',
      '| A | B |',
      '| :--- | ---: |',
      '| 1 | 2 |',
      '',
      '<img src="https://example.com/a.png" alt="photo" onerror="window.__bad=1">',
      '<a href="https://example.com/raw" target="_blank" rel="opener">raw</a>',
    ].join('\n');

    const parse = (marked: NonNullable<MarkdownDeps['marked']>) =>
      parseMarkdownDocument({
        marked,
        content: corpus,
        gfm: true,
        linkTarget: '_blank',
        headingOffset: 1,
        escapeHtmlOption: false,
        trustedHtmlOption: false,
        withoutImagesOption: true,
        linkSchemesOption: parseLinkSchemes('https'),
        highlightCodeOption: false,
        getCachedHighlight: () => undefined,
        failedHighlightKeys: new Set(),
        headingAnchorsOption: true,
        mathOption: false,
        cachedKatex: null,
        pendingKeys: [],
        headingTreeOut: [],
      });

    const parsed = parse(deps.marked!);
    const asString = renderMarkdownDocument({
      tag: 'lr-markdown',
      deps,
      htmlMode: 'sanitize',
      math: false,
      withoutImages: true,
      linkSchemes: parseLinkSchemes('https'),
      preferFragment: false,
      parse: (marked) => parse(marked),
      onParsed: () => undefined,
      isKatexConfirmedMissing: () => false,
    });
    const asFragment = renderMarkdownDocument({
      tag: 'lr-markdown',
      deps,
      htmlMode: 'sanitize',
      math: false,
      withoutImages: true,
      linkSchemes: parseLinkSchemes('https'),
      preferFragment: true,
      parse: (marked) => parse(marked),
      onParsed: () => undefined,
      isKatexConfirmedMissing: () => false,
    });

    expect(asString.status).to.equal('rendered');
    expect(asFragment.status).to.equal('rendered');
    if (asString.status !== 'rendered' || asFragment.status !== 'rendered') return;
    expect(asFragment.fragment !== undefined).to.equal(true);
    const holder = document.createElement('div');
    holder.append(asFragment.fragment!);
    const stringHolder = document.createElement('div');
    stringHolder.innerHTML = asString.html;
    expect(holder.innerHTML).to.equal(stringHolder.innerHTML);
    expect(finishMarkdownHtml(deps, markdownSanitizerPolicy({ htmlMode: 'sanitize', math: false }), parsed.html, parsed.hasRawHtml, true, parseLinkSchemes('https'))).to.equal(asString.html);
  });

  it('falls back cleanly when a custom sanitizer ignores RETURN_DOM_FRAGMENT and returns a string', async () => {
    const deps = await loadMarkdownDeps();
    const outcome = renderMarkdownDocument({
      tag: 'lr-markdown',
      deps: { marked: deps.marked, DOMPurify: { sanitize: (value: string) => value } },
      htmlMode: 'sanitize',
      math: false,
      preferFragment: true,
      parse: () => ({ html: '<p part="paragraph">plain</p>', hadMathFallback: false, hasRawHtml: false }),
      onParsed: () => undefined,
      isKatexConfirmedMissing: () => false,
    });
    expect(outcome.status).to.equal('rendered');
    if (outcome.status !== 'rendered') return;
    expect(outcome.fragment === undefined).to.equal(true);
    expect(outcome.html).to.equal('<p part="paragraph">plain</p>');
  });
});
