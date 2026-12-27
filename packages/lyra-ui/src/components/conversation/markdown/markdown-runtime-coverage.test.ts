import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import javascriptGrammar from 'shiki/langs/javascript.mjs';
import jsonGrammar from 'shiki/langs/json.mjs';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import '../../lr-markdown.js';
import '../../lr-markdown-core.js';
import { preloadMarkdown, type LyraMarkdown } from '../../lr-markdown.js';
import type { LyraMarkdownCore } from '../../lr-markdown-core.js';
import { getKatex } from './katex-loader.js';
import type { MarkdownRuntimeBase } from './markdown-base.class.js';
import { setMarkdownRuntimeLoadersForTest } from './markdown-lazy-modules.js';
import type { MarkdownProgressiveStats } from './markdown-progressive.js';
import type { MarkdownDeps } from './markdown-loader.js';

type MarkdownElement = LyraMarkdown | LyraMarkdownCore;

const KATEX_CACHE_GENERATION = Symbol.for('@aceshooting/lyra-ui/markdown-katex-cache-generation');

const rootOf = (el: MarkdownElement): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;

async function mountCore(props: Partial<LyraMarkdownCore> = {}): Promise<LyraMarkdownCore> {
  await preloadMarkdown();
  const el = await fixture<LyraMarkdownCore>(html`<lr-markdown-core></lr-markdown-core>`);
  Object.assign(el, props);
  await el.updateComplete;
  return el;
}

describe('MarkdownRuntimeBase lazy loaders and edge states', () => {
  const highlightDescriptor = Object.getOwnPropertyDescriptor(window, 'Highlight');

  afterEach(() => {
    setMarkdownRuntimeLoadersForTest();
    __setDompurifyImporterForTesting(undefined);
    if (highlightDescriptor) Object.defineProperty(window, 'Highlight', highlightDescriptor);
    else delete (window as { Highlight?: unknown }).Highlight;
  });

  it('recovers when progressive, quote, code-header, and fence-controller dynamic loaders fail or resolve late', async () => {
    await preloadMarkdown();

    // 1. Failing progressive, quote, codeHeader, and fenceController loaders clear pending state cleanly.
    setMarkdownRuntimeLoadersForTest({
      progressive: () => Promise.reject(new Error('progressive unavailable')),
      quote: () => Promise.reject(new Error('quote unavailable')),
      codeHeader: () => Promise.reject(new Error('code-header unavailable')),
      fenceController: () => Promise.reject(new Error('fence-controller unavailable')),
    });
    const el = await fixture<LyraMarkdownCore>(html`
      <lr-markdown-core
        streaming
        streaming-render="progressive"
        code-block-header
        without-syntax-highlighting
        .content=${'# Heading\n\n```demo\nhello\n```\n\nBody text'}
        .fenceRenderers=${{ demo: () => html`<div class="demo">rendered</div>` }}
        .highlights=${[{ id: 'h1', anchor: { kind: 'text-quote', quote: 'Body' } }]}
      ></lr-markdown-core>
    `);
    await el.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 0));

    // computeSelectionAnchor before quoteRuntime loads requests it and returns null.
    const seam = el as unknown as {
      computeSelectionAnchor(range: Range, text?: string): unknown;
      markdownTextQuoteScanCount(): number;
      progressiveStats(): MarkdownProgressiveStats | undefined;
    };
    const range = document.createRange();
    range.selectNodeContents(rootOf(el));
    expect(seam.computeSelectionAnchor(range, 'Body')).to.equal(null);
    expect(seam.markdownTextQuoteScanCount()).to.equal(0);

    // Text selection while quoteRuntime fails emits lr-text-select with anchor: null.
    const selectEvents: Array<{ text: string; anchor: unknown }> = [];
    el.addEventListener('lr-text-select', (event) => {
      selectEvents.push({ text: event.detail.text, anchor: event.detail.anchor });
    });
    const textNode = document.createTextNode('Body text');
    rootOf(el).append(textNode);
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      if (typeof sel.setBaseAndExtent === 'function') {
        sel.setBaseAndExtent(textNode, 0, textNode, textNode.length);
      } else {
        const selRange = document.createRange();
        selRange.selectNodeContents(textNode);
        sel.addRange(selRange);
      }
      document.dispatchEvent(new Event('selectionchange'));
      rootOf(el).dispatchEvent(new Event('pointerup', { bubbles: true, composed: true }));
      await waitUntil(() => selectEvents.length > 0);
      sel.removeAllRanges();
    }
    textNode.remove();
    expect(selectEvents.every((entry) => entry.anchor === null)).to.equal(true);

    // 2. Deferred codeHeader: turning off codeBlockHeader before resolve aborts controller creation,
    // and resolving while an open fence has provisionalCode attaches provisional blocks.
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const mountDeferred = (props: Partial<LyraMarkdownCore>): LyraMarkdownCore => {
      const node = document.createElement('lr-markdown-core') as LyraMarkdownCore;
      Object.assign(node, props);
      wrapper.append(node);
      return node;
    };

    const realCodeHeader = await import('./markdown-code-header.js');
    let resolveHeader1!: (mod: typeof realCodeHeader) => void;
    setMarkdownRuntimeLoadersForTest({
      codeHeader: () => new Promise((resolve) => { resolveHeader1 = resolve; }),
    });
    const headerOff = mountDeferred({
      codeBlockHeader: true,
      withoutSyntaxHighlighting: true,
      content: '```js\n1\n```',
    });
    headerOff.codeBlockHeader = false;
    resolveHeader1(realCodeHeader);
    await headerOff.updateComplete;
    expect(rootOf(headerOff).querySelector('[part="code-block-header"]') === null).to.equal(true);

    let resolveHeader2!: (mod: typeof realCodeHeader) => void;
    setMarkdownRuntimeLoadersForTest({
      codeHeader: () => new Promise((resolve) => { resolveHeader2 = resolve; }),
    });
    const headerProvisional = mountDeferred({
      streaming: true,
      streamingRender: 'progressive',
      codeBlockHeader: true,
      withoutSyntaxHighlighting: true,
      content: '# Title\n\n```js\nconst x = 1;\n',
    });
    await waitUntil(() => headerProvisional.shadowRoot?.querySelector('[part="content"] pre[part="code-block"]') !== null);
    resolveHeader2(realCodeHeader);
    await headerProvisional.updateComplete;
    await waitUntil(() => rootOf(headerProvisional).querySelector('[part="code-block-header"]') !== null);
    expect(rootOf(headerProvisional).querySelectorAll('[part="code-block-header"]').length).to.equal(1);

    // 3. Deferred fenceController: clearing fenceRenderers or disconnecting before resolve aborts,
    // and resolving during progressive streaming rebuilds and renders the fence.
    const realFences = await import('./markdown-fence-controller.js');
    let resolveFence1!: (mod: typeof realFences) => void;
    setMarkdownRuntimeLoadersForTest({
      fenceController: () => new Promise((resolve) => { resolveFence1 = resolve; }),
    });
    const fenceCleared = mountDeferred({
      withoutSyntaxHighlighting: true,
      fenceRenderers: { custom: () => html`<span>ok</span>` },
      content: '```custom\nbody\n```',
    });
    fenceCleared.fenceRenderers = undefined;
    resolveFence1(realFences);
    await fenceCleared.updateComplete;
    expect(rootOf(fenceCleared).querySelector('pre code')?.textContent?.trim()).to.equal('body');

    let resolveFence2!: (mod: typeof realFences) => void;
    setMarkdownRuntimeLoadersForTest({
      fenceController: () => new Promise((resolve) => { resolveFence2 = resolve; }),
    });
    const fenceDetached = mountDeferred({
      withoutSyntaxHighlighting: true,
      fenceRenderers: { custom: () => html`<span>ok</span>` },
      content: '```custom\nbody\n```',
    });
    fenceDetached.remove();
    resolveFence2(realFences);
    await new Promise((resolve) => setTimeout(resolve, 0));

    let resolveFence3!: (mod: typeof realFences) => void;
    setMarkdownRuntimeLoadersForTest({
      fenceController: () => new Promise((resolve) => { resolveFence3 = resolve; }),
    });
    const fenceProgressive = mountDeferred({
      streaming: true,
      streamingRender: 'progressive',
      withoutSyntaxHighlighting: true,
      fenceRenderers: { custom: () => html`<div class="late-fence">mounted</div>` },
      content: '# Head\n\n```custom\nbody\n```\n\nNext',
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    resolveFence3(realFences);
    await fenceProgressive.updateComplete;
    await waitUntil(() => rootOf(fenceProgressive).querySelector('[data-lr-fence-output]') !== null);
    expect(rootOf(fenceProgressive).querySelector('[data-lr-fence-output]') !== null).to.equal(true);
  });

  it('reports a fence module that did not load and tries it again for new renderers, a new answer and a reconnect', async () => {
    await preloadMarkdown();
    const real = await import('./markdown-fence-controller.js');
    const mount = async (): Promise<{ el: LyraMarkdownCore; errors: unknown[] }> => {
      setMarkdownRuntimeLoadersForTest({ fenceController: () => Promise.reject(new Error('fence module unavailable')) });
      const errors: unknown[] = [];
      const el = document.createElement('lr-markdown-core') as LyraMarkdownCore;
      el.addEventListener('lr-render-error', (event) => errors.push(event.detail.error));
      Object.assign(el, { withoutSyntaxHighlighting: true, content: '```demo\none\n```', fenceRenderers: { demo: () => html`<b>drawn</b>` } });
      (await fixture<HTMLElement>(html`<div></div>`)).append(el);
      await waitUntil(() => errors.length > 0 && rootOf(el)?.querySelector('pre') !== null);
      setMarkdownRuntimeLoadersForTest({ fenceController: () => Promise.resolve(real) });
      return { el, errors };
    };
    const assign = (el: LyraMarkdownCore): void => { el.fenceRenderers = { demo: () => html`<b>drawn</b>` }; };
    const move = (el: LyraMarkdownCore): void => { const parent = el.parentElement!; el.remove(); parent.append(el); };
    // `warm`: another view has loaded the module since.
    for (const [warm, recover] of [
      [false, assign],
      [false, (el: LyraMarkdownCore) => { el.content = '```demo\ntwo\n```'; }],
      [false, move],
      [true, assign],
      [true, move],
    ] as const) {
      const { el, errors } = await mount();
      if (warm) {
        const other = await mountCore({ content: el.content, fenceRenderers: el.fenceRenderers });
        await waitUntil(() => rootOf(other).querySelector('[data-lr-fence-output]') !== null, 'the other view renders its fence');
      }
      expect(errors.length).to.equal(1);
      recover(el);
      await waitUntil(() => rootOf(el).querySelector('[data-lr-fence-output]') !== null, 'the fence renders after the recovery');
      expect(errors.length).to.equal(1);
    }
  });

  it('drops settled blocks when new options leave no settled block during streaming', async () => {
    const el = await mountCore({ streaming: true, streamingRender: 'progressive', htmlMode: 'escape', withoutSyntaxHighlighting: true });
    el.content = '<details><summary>Step 1</summary>\n\nWorking on it\n\n# Later heading\n\nTail';
    const text = (): string => rootOf(el).textContent ?? '';
    await waitUntil(() => rootOf(el).querySelectorAll('h1').length === 1 && text().includes('Working on it'));
    el.htmlMode = 'sanitize';
    await waitUntil(() => rootOf(el).querySelector('details') !== null, 'the new options are applied');
    await nextFrame();
    expect(text().split('Working on it').length - 1).to.equal(1);
    expect(rootOf(el).querySelectorAll('h1').length).to.equal(1);
  });

  it('guards deferred quote-runtime anchors when the content root changes or the host disconnects', async () => {
    await preloadMarkdown();
    const realQuote = await import('./markdown-quote-runtime.js');
    let resolveQuote!: (mod: typeof realQuote) => void;
    setMarkdownRuntimeLoadersForTest({
      quote: () => new Promise((resolve) => { resolveQuote = resolve; }),
    });
    const el = await fixture<LyraMarkdownCore>(html`
      <lr-markdown-core without-syntax-highlighting .content=${'# Section\n\nFind this sentence.'}></lr-markdown-core>
    `);
    await el.updateComplete;
    const seam = el as unknown as {
      applyAnchor(anchor: { kind: 'fragment'; id: string } | { kind: 'text-quote'; quote: string }): Promise<boolean>;
      contentRoot(): Element | null;
    };
    const origContentRoot = seam.contentRoot.bind(el);
    let swapped = false;
    const fakeRoot = document.createElement('div');
    seam.contentRoot = () => (swapped ? fakeRoot : origContentRoot());

    const fragPromise = seam.applyAnchor({ kind: 'fragment', id: 'section' });
    const quotePromise = seam.applyAnchor({ kind: 'text-quote', quote: 'sentence' });
    swapped = true;

    // Also start a text selection while quoteRuntime is still deferred, then disconnect before resolve.
    const textNode = rootOf(el).querySelector('p')?.firstChild;
    const sel = window.getSelection();
    if (textNode && sel) {
      sel.removeAllRanges();
      if (typeof sel.setBaseAndExtent === 'function') {
        sel.setBaseAndExtent(textNode, 0, textNode, (textNode.textContent ?? '').length);
      } else {
        const r = document.createRange();
        r.selectNodeContents(textNode);
        sel.addRange(r);
      }
      document.dispatchEvent(new Event('selectionchange'));
      rootOf(el).dispatchEvent(new Event('pointerup', { bubbles: true, composed: true }));
      await new Promise((resolve) => setTimeout(resolve, 60));
      el.remove();
      sel.removeAllRanges();
    }

    resolveQuote(realQuote);
    expect(await fragPromise).to.equal(false);
    expect(await quotePromise).to.equal(false);
  });

  it('handles keyboard click off anchors, fence deferred quote invalidation, previewing fences, and streaming frame mode switch', async () => {
    const el = await mountCore({
      withoutSyntaxHighlighting: true,
      content: 'Plain paragraph with [a link](https://example.com) and needle.',
      highlights: [{ id: 'h-needle', anchor: { kind: 'text-quote', quote: 'needle' } }],
    });
    await waitUntil(() => (el as unknown as { resolvedHighlightRanges: unknown[] }).resolvedHighlightRanges.length === 1);

    // Coordinate-less click on a non-anchor <p> hits keyboardHighlightIdFrom's !anchor branch.
    let activated = 0;
    el.addEventListener('lr-highlight-activate', () => { activated += 1; });
    const p = rootOf(el).querySelector('p')!;
    p.dispatchEvent(new MouseEvent('click', {
      bubbles: true,
      composed: true,
      detail: 0,
      clientX: 0,
      clientY: 0,
      screenX: 0,
      screenY: 0,
    }));
    expect(activated).to.equal(0);

    // Deferred fence renderer with active textQuoteIndexCache dirties mapping on settlement,
    // and a closed fence inside a still-open list preview stays plain until settled.
    let finishFence!: (value: ReturnType<typeof html>) => void;
    const fenceEl = await mountCore({
      withoutSyntaxHighlighting: true,
      streaming: true,
      streamingRender: 'progressive',
      fenceRenderers: {
        box: () => new Promise((resolve) => { finishFence = resolve; }),
      },
      highlights: [{ id: 'h-top', anchor: { kind: 'text-quote', quote: 'Top' } }],
      content: '# Top\n\n- item\n\n  ```box\n  inside list\n  ```\n',
    });
    await waitUntil(() => rootOf(fenceEl).querySelector('h1') !== null);
    // Settling the list commits the fence and invokes the deferred renderer.
    fenceEl.content += '\nAfter list\n\nTail';
    await waitUntil(() => typeof finishFence === 'function');
    finishFence(html`<div class="box-done">Ready</div>`);
    await waitUntil(() => rootOf(fenceEl).querySelector('[data-lr-fence-output]') !== null);
    const stats = (fenceEl as unknown as { progressiveStats(): MarkdownProgressiveStats | undefined }).progressiveStats();
    expect(stats?.frames).to.be.greaterThan(0);

    // Switch streamingRender to plain right before the queued rAF callback executes runStreamingFrame().
    const raceEl = await mountCore({
      withoutSyntaxHighlighting: true,
      streaming: true,
      streamingRender: 'progressive',
      content: '# First\n\nParagraph\n\nTail',
    });
    await waitUntil(() => rootOf(raceEl).querySelector('h1') !== null);
    // Enqueue a rAF before the component's own streaming frame so it runs first in the same frame.
    let switched = false;
    requestAnimationFrame(() => {
      raceEl.streamingRender = 'plain';
      switched = true;
    });
    raceEl.content += ' more';
    await waitUntil(() => switched);
    await raceEl.updateComplete;
    expect(raceEl.streamingRender).to.equal('plain');
  });

  it('handles rememberedFocus restoration when focus moved elsewhere, target is hidden, or fence closes during stream', async () => {
    const outside = await fixture<HTMLButtonElement>(html`<button type="button">Outside</button>`);

    // 1. Focus moves to an external button while willUpdate renders -> remembered focus is not stolen.
    const el1 = await mountCore({
      withoutSyntaxHighlighting: true,
      content: '```js\nconst a = 1;\n```',
    });
    el1.marked!.use({
      renderer: {
        paragraph(token) {
          outside.focus();
          return `<p>${this.parser.parseInline(token.tokens)}</p>`;
        },
      },
    });
    const pre1 = rootOf(el1).querySelector<HTMLElement>('[part~="code-block"]')!;
    pre1.focus();
    el1.content = 'Replaced paragraph\n\n```js\nconst b = 2;\n```';
    await el1.updateComplete;
    expect(document.activeElement === outside).to.equal(true);

    // 2. Replacement code-block is hidden (claimed by a custom fence renderer) -> focuses contentRoot().
    const el2 = await mountCore({
      withoutSyntaxHighlighting: true,
      content: '```card\nhello\n```',
    });
    const pre2 = rootOf(el2).querySelector<HTMLElement>('[part~="code-block"]')!;
    pre2.focus();
    el2.fenceRenderers = { card: () => html`<div class="card">Card</div>` };
    await el2.updateComplete;
    await waitUntil(() => rootOf(el2).querySelector('[data-lr-fence-output]') !== null);
    expect(el2.shadowRoot!.activeElement === rootOf(el2)).to.equal(true);

    // 3. Open-fence preview is focused, then removed while streaming -> keeps rememberedFocus pending (L1000 true),
    //    and non-streaming removal drops it (L1000 false).
    const el3 = await mountCore({
      withoutSyntaxHighlighting: true,
      streaming: true,
      streamingRender: 'progressive',
      content: '# Code\n\n```js\nconst x = 1;\n',
    });
    await waitUntil(() => rootOf(el3).querySelector('[part~="code-block"]') !== null);
    const openPre = rootOf(el3).querySelector<HTMLElement>('[part~="code-block"]')!;
    openPre.focus();
    el3.content = '# Code\n\nPlain text without code yet';
    await el3.updateComplete;
    await waitUntil(() => rootOf(el3).querySelector('[part~="code-block"]') === null);
    // Stream a new code block, focus it, then remove while not streaming.
    el3.content = '# Code\n\n```js\nconst y = 2;\n```\n\nDone.';
    el3.streaming = false;
    await el3.updateComplete;
    const settledPre = rootOf(el3).querySelector<HTMLElement>('[part~="code-block"]');
    if (settledPre) settledPre.focus();
    el3.content = 'No code left.';
    await el3.updateComplete;
    expect(rootOf(el3).querySelector('[part~="code-block"]') === null).to.equal(true);
  });

  it('exercises progressive adoption fallbacks, escape-mode adoption, plain streaming with headers/null content, and render error fallback', async () => {
    // 1. Escape mode + custom empty renderer object -> canAdoptProgressiveSession returns false
    //    (hits configuration.renderer != null), then renderMarkdown adopts via HTML parity check
    //    and runs session.blocks.slice(0, -1).every((block) => block.balanced).
    const esc = await mountCore({
      withoutSyntaxHighlighting: true,
      htmlMode: 'escape',
      streaming: true,
      streamingRender: 'progressive',
      content: `${'alpha '.repeat(400)}\n\n${'beta '.repeat(400)}\n\nEnd.`,
    });
    await waitUntil(() => rootOf(esc).querySelectorAll('p').length >= 2);
    esc.marked!.use({ renderer: {} });
    esc.streaming = false;
    await esc.updateComplete;
    expect(rootOf(esc).querySelectorAll('p').length).to.equal(3);

    // 2. Plain streaming with codeBlockHeader, null content, and a no-newline tentative fence.
    const plain = await mountCore({
      codeBlockHeader: true,
      withoutSyntaxHighlighting: false,
      content: '```js\nconst a = 1;\n```',
    });
    await waitUntil(() => rootOf(plain).querySelector('[part="code-block-header"]') !== null);
    plain.streamingRender = 'plain';
    plain.streaming = true;
    plain.content = null as unknown as string;
    await plain.updateComplete;
    plain.content = '```js';
    await plain.updateComplete;
    expect(rootOf(plain).textContent).to.include('```js');

    // 3. Render error with codeBlockHeader clears header blocks and fires lr-render-error.
    const errors: unknown[] = [];
    const errEl = await mountCore({
      codeBlockHeader: true,
      withoutSyntaxHighlighting: true,
      content: '```js\nconst a = 1;\n```',
    });
    await waitUntil(() => rootOf(errEl).querySelector('[part="code-block-header"]') !== null);
    errEl.addEventListener('lr-render-error', (event) => errors.push(event.detail.error));
    errEl.marked!.use({
      renderer: {
        paragraph() {
          throw new Error('boom');
        },
      },
    });
    errEl.content = 'Trigger error';
    await errEl.updateComplete;
    expect(errors).to.have.lengthOf(1);

    // 4. Ineligible progressive parser with codeBlockHeader clears codeHeader blocks.
    expectDevWarning('lyra-markdown-progressive-unavailable');
    const inelig = await mountCore({
      codeBlockHeader: true,
      withoutSyntaxHighlighting: true,
      content: '```js\nconst a = 1;\n```',
    });
    await waitUntil(() => rootOf(inelig).querySelector('[part="code-block-header"]') !== null);
    inelig.marked!.use({ async: true });
    inelig.streamingRender = 'progressive';
    inelig.streaming = true;
    inelig.content = '# Heading\n\nBody';
    await inelig.updateComplete;
    expect(rootOf(inelig).querySelector('[part="code-block-header"]') === null).to.equal(true);

    // 5. createProgressiveSession with missing DOMPurify in sanitize mode & null content.
    const noPurify = await mountCore({
      withoutSyntaxHighlighting: true,
      streaming: true,
      streamingRender: 'progressive',
      content: null as unknown as string,
    });
    await noPurify.updateComplete;
    const noPurifySeam = noPurify as unknown as {
      deps?: MarkdownDeps;
      progressiveRebuild: boolean;
      renderProgressiveMarkdown(): void;
      canAdoptProgressiveSession(session: unknown, deps: MarkdownDeps, mode: string): boolean;
      progressiveSession?: unknown;
    };
    const savedDeps = noPurifySeam.deps!;
    noPurifySeam.deps = { marked: savedDeps.marked, DOMPurify: undefined };
    noPurifySeam.progressiveRebuild = true;
    noPurifySeam.renderProgressiveMarkdown();
    expect(noPurifySeam.progressiveSession).to.equal(undefined);
    expect(noPurifySeam.canAdoptProgressiveSession({}, { marked: undefined, DOMPurify: undefined }, 'sanitize')).to.equal(false);
    noPurifySeam.deps = savedDeps;
  });

  it('covers math progressive adoption (missing KaTeX and late-loaded KaTeX), frozen tail fallback, grammar alias cache, and duplicate in-flight highlight', async () => {
    // 1. Progressive session adopted when KaTeX is confirmed missing reports math failure.
    expectDevWarning('lyra-markdown-katex-unavailable');
    const origGen = Object.getOwnPropertyDescriptor(globalThis, KATEX_CACHE_GENERATION);
    Reflect.set(globalThis, KATEX_CACHE_GENERATION, {});
    try {
      await getKatex(async () => { throw new Error('no katex'); });
      const mathEl = await mountCore({
        withoutSyntaxHighlighting: true,
        math: true,
        streaming: true,
        streamingRender: 'progressive',
        content: '# Formula\n\nInline $x+1$.\n\nTail',
      });
      await waitUntil(() => rootOf(mathEl).querySelector('h1') !== null);
      const mathErrors: unknown[] = [];
      mathEl.addEventListener('lr-render-error', (event) => mathErrors.push(event.detail.error));
      mathEl.streaming = false;
      await mathEl.updateComplete;
      expect(mathErrors.length).to.be.greaterThan(0);

      // 2. Progressive session with hadMathFallback when KaTeX loads while element is briefly moved
      //    declines adoption in canAdoptProgressiveSession so KaTeX renders cleanly (L1041).
      Reflect.set(globalThis, KATEX_CACHE_GENERATION, {});
      const fakeKatex = { renderToString: (tex: string) => `<math><mi>${tex}</mi></math>` };
      let releaseKatex!: (api: typeof fakeKatex) => void;
      const pendingKatex = new Promise<typeof fakeKatex>((resolve) => { releaseKatex = resolve; });
      void getKatex(() => pendingKatex);
      const wrap2 = await fixture<HTMLDivElement>(html`<div></div>`);
      const el2 = document.createElement('lr-markdown-core') as LyraMarkdownCore;
      Object.assign(el2, {
        withoutSyntaxHighlighting: true,
        math: true,
        streaming: true,
        streamingRender: 'progressive',
        content: '# Math\n\nValue $y$.\n\nTail',
      });
      wrap2.append(el2);
      await el2.updateComplete;
      await waitUntil(() => rootOf(el2).querySelector('h1') !== null);
      // Detach briefly while KaTeX settles so el2's handleKatexResolved sees !isConnected and keeps hadMathFallback=true,
      // then reconnect before DeferredTeardown fires and complete the stream.
      el2.remove();
      releaseKatex(fakeKatex);
      await pendingKatex;
      await Promise.resolve();
      wrap2.append(el2);
      el2.streaming = false;
      await el2.updateComplete;
      expect(rootOf(el2).querySelector('math') !== null).to.equal(true);
    } finally {
      if (origGen) Object.defineProperty(globalThis, KATEX_CACHE_GENERATION, origGen);
      else Reflect.deleteProperty(globalThis, KATEX_CACHE_GENERATION);
      await getKatex();
    }

    // 3. Failed/frozen progressive session falls back to streamingTail text in syncTail()
    //    and with an active highlight also covers markdownTextScope's streamingTail !== null arm (L1577).
    const failStream = await mountCore({
      withoutSyntaxHighlighting: true,
      content: 'Ready',
      highlights: [{ id: 'f1', anchor: { kind: 'text-quote', quote: 'First' } }],
    });
    failStream.marked!.use({
      renderer: {
        paragraph(token) {
          const text = this.parser.parseInline(token.tokens);
          if (text.includes('FAIL_NOW')) throw new Error('stream parse failure');
          return `<p>${text}</p>`;
        },
      },
    });
    failStream.streamingRender = 'progressive';
    failStream.streaming = true;
    failStream.content = '# First\n\nSafe paragraph\n\nFAIL_NOW\n\nfinal tail';
    await waitUntil(() => rootOf(failStream).querySelector('[part="streaming-tail"]')?.textContent?.includes('final tail') === true);
    await waitUntil(() => (failStream as unknown as { highlightRepaintTimer?: unknown }).highlightRepaintTimer === undefined);
    expect(rootOf(failStream).querySelector('[part="streaming-tail"]')?.textContent).to.include('final tail');

    // 4. Grammar normalization lookup (languages keyed by 'js', fence tagged '.js' so exact lookup misses
    //    and normalized lookup hits L1363) + concurrent duplicate highlight key hits work.length === 0.
    let resolveJson!: (grammar: typeof jsonGrammar) => void;
    let jsonRequested = false;
    const delayedJson = new Promise<typeof jsonGrammar>((resolve) => { resolveJson = resolve; });
    const hl = await mountCore({
      languages: {
        js: javascriptGrammar,
        'slow-json': () => { jsonRequested = true; return delayedJson; },
      },
      content: '```.js\nconst n = 1;\n```\n\n```slow-json\n{"a":1}\n```',
    });
    await waitUntil(() => jsonRequested, 'slow-json grammar requested', { timeout: 5000 });
    // Trigger a duplicate highlightPending call with the exact same in-flight key.
    const hlSeam = hl as unknown as {
      highlightPending(keys: Array<{ key: string; lang: string; code: string }>): Promise<void>;
      inFlightHighlightKeys: Map<string, number>;
    };
    const inFlightKey = [...hlSeam.inFlightHighlightKeys.keys()].find((key) => key.startsWith('slow-json:'));
    expect(typeof inFlightKey).to.equal('string');
    await hlSeam.highlightPending([{ key: inFlightKey!, lang: 'slow-json', code: '{"a":1}\n' }]);
    resolveJson(jsonGrammar);
    await waitUntil(() => {
      const pres = [...rootOf(hl).querySelectorAll('pre')];
      return pres.length === 2 && pres.every((pre) => pre.querySelector('code span') !== null);
    }, 'both .js normalized grammar and slow-json highlighted', { timeout: 5000 });
  });

  it('covers highlight scope transitions, windowless repaint, and fallback-mark cleanup on re-entering progressive stream', async () => {
    // 1. Progressive streaming with highlights:
    //    - provisional tail (liveView.provisional)
    //    - empty tail (trailing newline only -> null provisional/tail)
    //    - transition to non-progressive disconnects incremental quoteScope
    const hl = await mountCore({
      withoutSyntaxHighlighting: true,
      streaming: true,
      streamingRender: 'progressive',
      highlights: [{ id: 'q1', anchor: { kind: 'text-quote', quote: 'Alpha' } }],
      content: '# Alpha\n\nBody text\n\nProvisional',
    });
    await waitUntil(() => rootOf(hl).querySelector('h1') !== null);
    await waitUntil(() => (hl as unknown as { highlightRepaintTimer?: unknown }).highlightRepaintTimer === undefined);

    // Settle with no tail at all so markdownTextScope hits the `null` provisional/tail arm,
    // and re-binding to a replacement content root disconnects the prior quoteScope (L1572).
    hl.content = '# Alpha\n\nBody text\n\n';
    await hl.updateComplete;
    await waitUntil(() => (hl as unknown as { highlightRepaintTimer?: unknown }).highlightRepaintTimer === undefined);
    const quoteMod = await import('./markdown-quote-runtime.js');
    const altRoot = document.createElement('div');
    altRoot.textContent = 'Alpha';
    (hl as unknown as { markdownTextScope(r: Element, runtime: typeof quoteMod): unknown }).markdownTextScope(altRoot, quoteMod);

    // Switch to plain rendering while highlights are active -> disconnects quoteScope.
    hl.streamingRender = 'plain';
    hl.streaming = false;
    await hl.updateComplete;
    expect(rootOf(hl).textContent).to.include('Alpha');

    // 2. Windowless document scheduleHighlightRepaint (!view) runs repaintHighlights synchronously.
    const doc = document.implementation.createHTMLDocument('windowless');
    const detached = document.createElement('lr-markdown-core') as LyraMarkdownCore;
    detached.withoutSyntaxHighlighting = true;
    detached.highlights = [{ id: 'w1', anchor: { kind: 'text-quote', quote: 'Hello' } }];
    doc.adoptNode(detached);
    doc.body.append(detached);
    const detachedSeam = detached as unknown as { scheduleHighlightRepaint(): void };
    detachedSeam.scheduleHighlightRepaint();
    expect(detached.ownerDocument.defaultView === null).to.equal(true);
    detached.remove();

    // 3. Without Custom Highlight API: adopt a progressive session, paint <mark> highlights so both
    //    highlightHandle and textQuoteIndexCache exist, then re-enter streaming = true so repaintHighlights
    //    runs highlightHandle.prepareRepaint() && textQuoteIndexCache -> sets mappingDirty = true.
    Object.defineProperty(window, 'Highlight', { configurable: true, value: undefined });
    const markEl = await mountCore({
      withoutSyntaxHighlighting: true,
      streaming: true,
      streamingRender: 'progressive',
      content: '# Title\n\nThe quick brown fox.\n\n',
    });
    await waitUntil(() => rootOf(markEl).querySelector('p') !== null);
    markEl.streaming = false;
    await markEl.updateComplete;
    markEl.highlights = [{ id: 'm1', anchor: { kind: 'text-quote', quote: 'brown fox' } }];
    await waitUntil(() => rootOf(markEl).querySelectorAll('mark').length === 1);

    // Re-enter streaming while progressiveSession is still present so textQuoteIndexCache is preserved.
    markEl.streaming = true;
    markEl.content += 'Still growing';
    await waitUntil(() => rootOf(markEl).querySelectorAll('mark').length === 0);
    expect(rootOf(markEl).querySelector('p')?.textContent).to.equal('The quick brown fox.');

    // Verify MarkdownRuntimeBase prototype reference stays live.
    const baseCheck: MarkdownRuntimeBase = markEl;
    expect(baseCheck.streaming).to.equal(true);
  });
});

describe('requests that wait for Markdown code', () => {
  afterEach(() => setMarkdownRuntimeLoadersForTest());

  it('shows the text of a new answer, not the former one, until the streaming code has loaded', async () => {
    const el = await mountCore({ content: '# Former answer' });
    expect(rootOf(el).textContent).to.contain('Former answer');
    setMarkdownRuntimeLoadersForTest({ progressive: () => Promise.reject(new Error('unavailable')) });
    el.streaming = true;
    el.content = 'New answer';
    await el.updateComplete;
    expect(rootOf(el).textContent).to.contain('New answer').and.not.contain('Former');
  });

  it('shows the text of a new answer while the streaming code is still loading', async () => {
    const el = await mountCore({ content: '# Former answer' });
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    let requested = false;
    setMarkdownRuntimeLoadersForTest({ progressive: () => { requested = true; return held.then(() => import('./markdown-progressive-runtime.js')); } });
    el.streamingRender = 'progressive';
    el.streaming = true;
    el.content = 'New answer';
    await waitUntil(() => requested, 'the streaming code is requested');
    try {
      await waitUntil(() => !rootOf(el).textContent!.includes('Former'), 'the former answer goes');
      expect(rootOf(el).textContent).to.contain('New answer');
    } finally { release(); }
  });

  for (const kind of ['text-quote', 'fragment'] as const) it(`does not scroll for a ${kind} jump that a newer one replaced while its code loaded`, async () => {
    const el = await mountCore({ content: '# One\n\nfirst words\n\n# Two\n\nsecond words' });
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    let requested!: () => void;
    const started = new Promise<void>((resolve) => { requested = resolve; });
    setMarkdownRuntimeLoadersForTest({ quote: () => { requested(); return held.then(() => import('./markdown-quote-runtime.js')); } });
    const scrolled: string[] = [];
    for (const block of rootOf(el).querySelectorAll<HTMLElement>('p, h1')) block.scrollIntoView = () => { scrolled.push(block.textContent!); };
    const jump = (quote: string, id: string) => el.scrollToAnchor(kind === 'fragment' ? { kind, id } : { kind, quote });
    const former = jump('first words', el.getHeadingTree()[0]!.id);
    // The former jump has to wait for its code already, or it ends before it reaches it.
    await started;
    const newer = jump('second words', el.getHeadingTree()[1]!.id);
    release();
    expect(await Promise.all([former, newer])).to.deep.equal([false, true]);
    expect(scrolled).to.deep.equal([kind === 'fragment' ? 'Two' : 'second words']);
  });
});
