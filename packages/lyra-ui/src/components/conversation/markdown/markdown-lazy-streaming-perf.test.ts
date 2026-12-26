import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { withSelectedRange } from '../../../../test/shadow-selection.js';
import { Slugger } from '../../../internal/slugger.js';
import '../../lr-markdown.js';
import '../../lr-markdown-core.js';
import type { LyraMarkdown } from '../../lr-markdown.js';
import { loadMarkdownDeps } from './markdown-loader.js';
import { createMarkdownRenderContext, type MarkdownHeadingItem, type ParseMarkdownOptions } from './markdown-shared.js';
import { MarkdownProgressiveSession } from './markdown-progressive.js';
import type { MarkdownCodeBlockRecord } from './markdown-fence.js';

describe('markdown lazy feature modules and streaming performance', () => {
  for (const tag of ['lr-markdown', 'lr-markdown-core'] as const) {
    it(`${tag} renders plain content and lazily activates streaming, highlights, code headers, and custom fences`, async () => {
      const host = await fixture<HTMLDivElement>(html`<div></div>`);
      const el = document.createElement(tag) as LyraMarkdown;
      el.withoutSyntaxHighlighting = true;
      el.content = 'Hello **world**';
      host.append(el);
      await waitUntil(() => el.shadowRoot?.querySelector('strong')?.textContent === 'world', 'initial markdown did not render');
      expect(el.shadowRoot!.querySelector('strong')?.textContent).to.equal('world');

      // Lazy quote-runtime activation via highlights + anchor.
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;
      expect(el.highlights.length).to.equal(1);

      // Lazy code-header activation.
      el.codeBlockHeader = true;
      el.content = '```js\nconst n = 1;\n```';
      await waitUntil(() => Boolean(el.shadowRoot?.querySelector('[part="code-block-copy"]')), 'lazy code header did not mount');
      expect(el.shadowRoot!.querySelectorAll('[part="code-block-copy"]').length).to.equal(1);

      // Lazy custom fence controller activation on cold element with single-parse guarantee.
      let fenceRenders = 0;
      const custom = document.createElement(tag) as LyraMarkdown;
      custom.withoutSyntaxHighlighting = true;
      custom.fenceRenderers = {
        chart: ({ source }) => {
          fenceRenders += 1;
          return html`<div data-custom-fence=${source.trim()}>${source.trim()}</div>`;
        },
      };
      custom.content = '```chart\n42\n```';
      host.append(custom);
      await waitUntil(
        () => custom.shadowRoot?.querySelector('[data-lr-fence-output]')?.shadowRoot?.textContent?.trim() === '42',
        'lazy fence renderer did not mount',
      );
      expect(fenceRenders).to.equal(1);

      // Lazy progressive streaming activation.
      const streamed = document.createElement(tag) as LyraMarkdown;
      streamed.withoutSyntaxHighlighting = true;
      streamed.streaming = true;
      streamed.content = 'First paragraph.\n\nSecond ';
      host.append(streamed);
      await waitUntil(() => Boolean(streamed.shadowRoot?.textContent?.includes('Second')), 'lazy streaming did not render');
      streamed.content = 'First paragraph.\n\nSecond paragraph.';
      streamed.streaming = false;
      await streamed.updateComplete;
      expect(streamed.shadowRoot!.textContent).to.include('Second paragraph.');
    });

    it(`${tag} lazily attaches text-selection quote events on first selection`, async () => {
      const host = await fixture<HTMLDivElement>(html`<div></div>`);
      const el = document.createElement(tag) as LyraMarkdown;
      el.withoutSyntaxHighlighting = true;
      el.content = 'Selectable alpha phrase in document.';
      host.append(el);
      await waitUntil(() => Boolean(el.shadowRoot?.querySelector('p')), 'paragraph did not render');
      const paragraph = el.shadowRoot!.querySelector('p')!;
      const textNode = paragraph.firstChild!;
      const selection = window.getSelection();
      if (!selection) return;
      const range = document.createRange();
      range.setStart(textNode, 0);
      range.setEnd(textNode, 10);
      await withSelectedRange(selection, range, async () => {
        const pending = oneEvent(el, 'lr-text-select');
        paragraph.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, composed: true }));
        const event = await pending as CustomEvent<{ text: string; anchor: { kind: string; quote?: string } | null }>;
        expect(event.detail.text).to.equal('Selectable');
        expect(event.detail.anchor?.kind).to.equal('text-quote');
        expect(event.detail.anchor?.quote).to.equal('Selectable');
      });
    });
  }

  it('skips re-localizing settled code-block headers during steady-state streaming chunks', async () => {
    const el = await fixture<LyraMarkdown>(html`<lr-markdown .withoutSyntaxHighlighting=${true} .codeBlockHeader=${true} .streaming=${true}></lr-markdown>`);
    const prefix = Array.from({ length: 20 }, (_, i) => `\`\`\`ts\nconst v${i} = ${i};\n\`\`\``).join('\n\n') + '\n\n';
    el.content = prefix + 'Start ';
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="code-block-copy"]').length === 20, '20 code headers did not mount');
    await el.updateComplete;

    let codeHeaderLocalizeCalls = 0;
    const localized = el as unknown as {
      localize(key: string, fallback?: string, values?: Record<string, string>): string;
    };
    const originalLocalize = localized.localize.bind(el);
    localized.localize = (key: string, fallback?: string, values?: Record<string, string>) => {
      if (key === 'copyCode' || key === 'codeRegion' || key === 'codeRegionWithLanguage' || key === 'copyCodeIndexed') {
        codeHeaderLocalizeCalls += 1;
      }
      return originalLocalize(key, fallback, values);
    };

    let body = prefix + 'Start ';
    for (let i = 0; i < 40; i += 1) {
      body += `word${i} `;
      el.content = body;
      await el.updateComplete;
    }

    expect(codeHeaderLocalizeCalls).to.equal(0);

    // Explicit strings update still re-localizes every header cleanly.
    el.strings = { copyCodeIndexed: 'Copy snippet {index}' };
    await el.updateComplete;
    expect(codeHeaderLocalizeCalls).to.be.greaterThan(0);
    expect(el.shadowRoot!.querySelector('[part="code-block-copy"]')?.getAttribute('aria-label')).to.equal('Copy snippet 1');
  });

  it('bounds unsettled tail re-lexing and skips slugger clones on non-heading highlight recomputes', async () => {
    const { marked } = await loadMarkdownDeps();
    const makeOptions = (content = ''): ParseMarkdownOptions => ({
      marked: marked!,
      content,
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

    const createSession = (): MarkdownProgressiveSession => new MarkdownProgressiveSession({
      parser: createMarkdownRenderContext(makeOptions('')).instance,
      gfm: true,
      tabSize: 4,
      render: (source, rawContent, links, state, slugger) => {
        const headings: MarkdownHeadingItem[] = [];
        const codeBlocks: MarkdownCodeBlockRecord[] = [];
        const result = createMarkdownRenderContext({
          ...makeOptions(source),
          rawContent,
          slugger,
          headingTreeOut: headings,
          codeBlocksOut: codeBlocks,
        }).render(source, { links, state });
        return {
          ...result,
          rawHtml: result.html,
          headings,
          codeBlocks,
          pendingKeys: [{ key: `hl:${source.slice(0, 20)}`, lang: 'text', code: source.slice(0, 20) }],
        };
      },
    });

    // 1) Long single-paragraph stream (10 KiB in 50-byte chunks) must stay well below O(N²) re-lexing.
    const tailSession = createSession();
    let paragraph = '';
    const chunk = 'alpha beta gamma delta epsilon zeta eta theta!    ';
    for (let i = 0; i < 200; i += 1) {
      paragraph += chunk;
      tailSession.update(paragraph);
      tailSession.step(false);
    }
    expect(tailSession.stats.lexedUnits).to.be.lessThan(paragraph.length * 8);

    // 2) Highlight recompute on a non-heading block skips Slugger.clone() and stops cascading past unaffected blocks.
    const docSession = createSession();
    const filler = 'word '.repeat(450).trim();
    const doc = Array.from({ length: 15 }, (_, i) => `Section ${String(i).padStart(2, '0')} ${filler}.`).join('\n\n') + '\n\nTail.\n';
    docSession.update(doc);
    for (let frames = 0; frames < 100; frames += 1) {
      docSession.step(true);
      docSession.drainHighlights();
      if (!docSession.pending) break;
    }
    expect(docSession.pending).to.equal(false);
    expect(docSession.blocks.length).to.be.at.least(10);

    const beforeRecomputes = docSession.stats.recomputes;
    let clones = 0;
    const originalClone = Slugger.prototype.clone;
    Slugger.prototype.clone = function (this: Slugger) {
      clones += 1;
      return originalClone.call(this);
    };
    try {
      docSession.invalidateHighlights(['hl:Section 00 word word']);
      for (let frames = 0; frames < 20; frames += 1) {
        docSession.step(true);
        docSession.drainHighlights();
        if (!docSession.pending) break;
      }
    } finally {
      Slugger.prototype.clone = originalClone;
    }

    expect(clones).to.equal(0);
    // Only the invalidated block recomputes; unaffected subsequent blocks do not cascade.
    expect(docSession.stats.recomputes - beforeRecomputes).to.equal(1);

    // Invalidating two non-adjacent blocks jumps directly between them while advancing intervening headings.
    const headingDoc = Array.from({ length: 6 }, (_, i) => `# Heading ${i}\n\n${filler}.`).join('\n\n') + '\n\nTail.\n';
    const headingSession = createSession();
    headingSession.update(headingDoc);
    for (let frames = 0; frames < 100; frames += 1) {
      headingSession.step(true);
      headingSession.drainHighlights();
      if (!headingSession.pending) break;
    }
    const beforeHeadingRecomputes = headingSession.stats.recomputes;
    const firstKey = headingSession.blocks[0]!.pendingKeys[0]!.key;
    const lastKey = headingSession.blocks.at(-1)!.pendingKeys[0]!.key;
    headingSession.invalidateHighlights([firstKey, lastKey]);
    for (let frames = 0; frames < 20; frames += 1) {
      headingSession.step(true);
      headingSession.drainHighlights();
      if (!headingSession.pending) break;
    }
    expect(headingSession.stats.recomputes - beforeHeadingRecomputes).to.equal(2);
  });
});
