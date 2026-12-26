import { aTimeout, expect, fixture, fixtureSync, waitUntil } from '@open-wc/testing';
import type { MarkdownRuntimeBase } from '../../src/components/conversation/markdown/markdown-base.class.js';
import { loadMarkdownDeps } from '../../src/components/conversation/markdown/markdown-loader.js';

type MarkdownTag = 'lr-markdown' | 'lr-markdown-core';

interface MarkdownParserHostConstructor {
  getMarked(): {
    defaults: unknown;
    use(extension: { hooks: { preprocess(source: string): string } }): void;
  };
  updateAll(): void;
}

async function mountMarkdown(
  tag: MarkdownTag,
  options?: {
    attrs?: Record<string, string>;
    props?: Partial<Pick<MarkdownRuntimeBase, 'content' | 'htmlMode' | 'linkTarget' | 'tabSize' | 'streaming'>>;
  },
): Promise<MarkdownRuntimeBase> {
  const el = document.createElement(tag) as MarkdownRuntimeBase;
  for (const [name, value] of Object.entries(options?.attrs ?? {})) {
    el.setAttribute(name, value);
  }
  if (options?.props) Object.assign(el, options.props);
  return fixture<MarkdownRuntimeBase>(el);
}

export function describeMarkdownParserContracts(
  tag: MarkdownTag,
  ctor: MarkdownParserHostConstructor,
  tokenPrefix = 'SHARED',
): void {
  for (const htmlMode of ['sanitize', 'escape', 'trusted'] as const) {
    it(`gives each disabled GFM task checkbox its own primary inline-text label in ${htmlMode} mode`, async () => {
      const el = await mountMarkdown(tag, {
        props: {
          htmlMode,
          content: `- [x] **Own "primary"** [linked text](/docs/link) and \`code\`\n  - [ ] Nested task text`,
        },
      });
      await waitUntil(() => el.shadowRoot!.querySelectorAll('input[type="checkbox"]').length === 2);

      const checkboxes = el.shadowRoot!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
      const outer = checkboxes[0]!;
      const nested = checkboxes[1]!;
      expect(outer.disabled).to.be.true;
      expect(outer.checked).to.be.true;
      expect(outer.getAttribute('aria-label')).to.equal('Own "primary" linked text and code');
      expect(outer.hasAttribute('primary')).to.be.false;
      expect(outer.getAttribute('aria-label')).to.not.contain('Nested task text');
      expect(nested.disabled).to.be.true;
      expect(nested.checked).to.be.false;
      expect(nested.getAttribute('aria-label')).to.equal('Nested task text');
    });
  }

  it('defaults tabSize to four and reparses leading tabs when tab-size changes', async () => {
    const el = await mountMarkdown(tag, { props: { content: 'Intro\n\n\tIndented line' } });
    expect(el.tabSize).to.equal(4);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="code-block"]').length === 1);

    el.tabSize = 2;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="code-block"]').length === 0);
    expect(el.shadowRoot!.querySelectorAll('[part="paragraph"]').length).to.equal(2);
    expect(el.shadowRoot!.querySelector('[part="content"]')!.textContent).to.contain('Indented line');
  });

  it('guards a non-finite tab-size attribute and falls back to the documented width of four', async () => {
    const el = await mountMarkdown(tag, {
      attrs: { 'tab-size': 'Infinity' },
      props: { content: '\tIndented line' },
    });
    expect(el.tabSize).to.equal(Infinity);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="code-block"]').length === 1);
  });

  it('exposes an instance-owned marked parser and a public renderMarkdown() refresh method', async () => {
    const first = await mountMarkdown(tag, { props: { content: 'Initial' } });
    const second = await mountMarkdown(tag, { props: { content: 'Initial' } });
    await waitUntil(() => first.marked !== undefined && second.marked !== undefined);
    expect('marked' in first).to.be.true;
    expect(first.marked === second.marked).to.be.false;

    const parser = first.marked!;
    const originalDefaults = parser.defaults;
    const token = `${tokenPrefix}_CONFIGURED_TOKEN`;
    try {
      parser.use({
        hooks: {
          preprocess(source: string) {
            return source.replace(token, '**configured parser**');
          },
        },
      });
      second.content = token;
      await second.updateComplete;
      first.content = token;
      expect(first.renderMarkdown()).to.equal(undefined);
      await first.updateComplete;
      await waitUntil(() => first.shadowRoot!.querySelectorAll('strong').length === 1);
      expect(first.shadowRoot!.querySelector('strong')!.textContent).to.equal('configured parser');
      expect(second.shadowRoot!.querySelector('strong') === null).to.be.true;
    } finally {
      Reflect.set(parser, 'defaults', originalDefaults);
    }
  });

  it('implements getMarked() and updateAll() with the shared compatibility parser', async () => {
    await loadMarkdownDeps();
    const token = `${tokenPrefix}_GLOBAL_TOKEN`;
    const first = await mountMarkdown(tag, { attrs: { content: token } });
    const second = await mountMarkdown(tag, { attrs: { content: token } });
    await waitUntil(() => first.marked !== undefined && second.marked !== undefined);
    const parser = ctor.getMarked();
    expect(ctor.getMarked()).to.equal(parser);
    const originalDefaults = parser.defaults;
    try {
      parser.use({
        hooks: {
          preprocess: (source: string) => source.replace(token, '**global parser**'),
        },
      });
      expect(ctor.updateAll()).to.equal(undefined);
      await Promise.all([first.updateComplete, second.updateComplete]);
      expect(first.shadowRoot!.querySelector('strong')?.textContent).to.equal('global parser');
      expect(second.shadowRoot!.querySelector('strong')?.textContent).to.equal('global parser');
    } finally {
      Reflect.set(parser, 'defaults', originalDefaults);
      ctor.updateAll();
    }
  });

  it('strips authored inline styles from sanitized content', async () => {
    const el = await mountMarkdown(tag, {
      props: {
        content:
          '<span data-hostile style="position:fixed;inset:0;z-index:2147483647;background:url(https://example.test/track)">Overlay</span>',
      },
    });
    await waitUntil(() => el.shadowRoot!.querySelector('[data-hostile]') !== null);

    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    const hostile = content.querySelector<HTMLElement>('[data-hostile]')!;
    expect(hostile.hasAttribute('style')).to.equal(false);
    expect(getComputedStyle(hostile).position).to.not.equal('fixed');
  });
}

export function describeMarkdownRuntimeContracts(tag: MarkdownTag): void {
  describe(`${tag} shared rendered parts and link-target contracts`, () => {
    it('renders an <img> from source markdown with part="img"', async () => {
      const el = await mountMarkdown(tag, { props: { content: '![alt text](https://example.com/pic.png)' } });
      await waitUntil(() => el.shadowRoot!.querySelector('img') !== null);

      const img = el.shadowRoot!.querySelector('img')!;
      expect(img.getAttribute('part')).to.equal('img');
      expect(img.getAttribute('src')).to.equal('https://example.com/pic.png');
      expect(img.getAttribute('alt')).to.equal('alt text');
    });

    it('drops an <img> (rendering the escaped alt text) when its href is malformed (lone surrogate)', async () => {
      const el = await mountMarkdown(tag, { attrs: { content: '![alt](\uD800)' } });
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]')!.textContent!.trim().length > 0);
      expect(el.shadowRoot!.querySelector('img') === null).to.equal(true);
      expect(el.shadowRoot!.querySelector('[part="content"]')!.textContent).to.contain('alt');
    });

    it('renders a title attribute on a link and an image when the source supplies one', async () => {
      const el = await mountMarkdown(tag, {
        attrs: { content: '[docs](https://example.com "Docs title")\n\n![alt](https://example.com/pic.png "Pic title")' },
      });
      await waitUntil(() => el.shadowRoot!.querySelector('img') !== null);
      expect(el.shadowRoot!.querySelector('a')!.getAttribute('title')).to.equal('Docs title');
      expect(el.shadowRoot!.querySelector('img')!.getAttribute('title')).to.equal('Pic title');
    });

    it('adds an align attribute to an aligned table header cell, and omits <tbody> for a header-only table', async () => {
      const el = await mountMarkdown(tag, { attrs: { content: '| a | b |\n| :--- | ---: |\n' } });
      await waitUntil(() => el.shadowRoot!.querySelector('[part="table"]') !== null);
      const headerCells = el.shadowRoot!.querySelectorAll('[part="table"] th');
      expect(headerCells[0]!.getAttribute('align')).to.equal('left');
      expect(headerCells[1]!.getAttribute('align')).to.equal('right');
      expect(el.shadowRoot!.querySelector('[part="table"] tbody') === null).to.be.true;
    });

    it('renders a 4-space indented code block (marked pre-escapes it; token.escaped is true)', async () => {
      const el = await mountMarkdown(tag, { attrs: { content: '    <div>indented</div>' } });
      await waitUntil(() => el.shadowRoot!.querySelector('[part="code-block"]') !== null);
      const code = el.shadowRoot!.querySelector('[part="code-block"] code')!;
      expect(code.textContent).to.equal('<div>indented</div>\n');
      expect(el.shadowRoot!.querySelector('[part="code-block"] div') === null).to.be.true;
    });

    it('omits target/rel on rendered links when link-target is explicitly disabled', async () => {
      const el = await mountMarkdown(tag, { attrs: { 'link-target': '' } });
      el.content = '[docs](https://example.com/docs)';
      await el.updateComplete;
      await waitUntil(() => el.shadowRoot!.querySelector('a') !== null);

      const a = el.shadowRoot!.querySelector('a')!;
      expect(a.getAttribute('target')).to.equal(null);
      expect(a.getAttribute('rel')).to.equal(null);
      expect(a.getAttribute('part')).to.equal('link');
      expect(a.getAttribute('href')).to.equal('https://example.com/docs');
    });

    it('omits target/rel on rendered links when link-target is set to null via the property', async () => {
      const el = await mountMarkdown(tag);
      el.linkTarget = null;
      el.content = '[docs](https://example.com/docs)';
      await el.updateComplete;
      await waitUntil(() => el.shadowRoot!.querySelector('a') !== null);

      const a = el.shadowRoot!.querySelector('a')!;
      expect(a.getAttribute('target')).to.equal(null);
      expect(a.getAttribute('rel')).to.equal(null);
    });
  });

  describe(`${tag} shared warm-cache and streaming-raf contracts`, () => {
    it('synchronously adopts an already-warm marked/dompurify cache without a flag', async () => {
      await loadMarkdownDeps();
      const host = document.createElement(tag) as MarkdownRuntimeBase;
      host.setAttribute('content', '# hi');
      const el = fixtureSync<MarkdownRuntimeBase>(host);
      type Internals = { deps?: unknown; renderedHtml: string | null };
      const internals = el as unknown as Internals;
      expect(internals.deps, 'deps must already be set synchronously, before any microtask has run').to.exist;
      expect(internals.renderedHtml, 'renderMarkdown() must already have run synchronously').to.not.equal(null);
      expect('eagerLoad' in el).to.be.false;

      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="content"]')!.hasAttribute('data-fallback')).to.be.false;
      expect(el.shadowRoot!.querySelector('[part="heading"]')!.textContent).to.equal('hi');
    });

    it('synchronously adopts the warm dependency cache on each live connection', async () => {
      await loadMarkdownDeps();
      const el = document.createElement(tag) as MarkdownRuntimeBase;
      let applications = 0;
      let currentDeps: unknown;
      Object.defineProperty(el, 'deps', {
        configurable: true,
        get: () => currentDeps,
        set: (value: unknown) => {
          applications++;
          currentDeps = value;
        },
      });

      document.body.append(el);
      el.remove();
      document.body.append(el);
      await aTimeout(0);

      expect(applications).to.equal(2);
      el.remove();
    });

    it('keeps rapid streaming content in plain-text mode without parsing accumulated Markdown', async () => {
      const el = await mountMarkdown(tag, { attrs: { 'streaming-render': 'plain', content: 'Initial' } });
      await waitUntil(() => !el.hasAttribute('aria-busy'));
      type Internals = { renderMarkdown(): void; renderedHtml: string | null };
      const internals = el as unknown as Internals;
      let renders = 0;
      const original = internals.renderMarkdown.bind(el);
      internals.renderMarkdown = () => {
        renders++;
        original();
      };

      el.streaming = true;
      await el.updateComplete;
      renders = 0;
      el.content = 'Chunk 1';
      el.content = 'Chunk 2';
      await el.updateComplete;
      expect(renders).to.equal(1);
      expect(internals.renderedHtml).to.equal(null);
      expect(el.shadowRoot!.querySelector('[part="content"]')!.textContent).to.contain('Chunk 2');
    });

    it('cancels a pending streaming raf on disconnect before it fires', async () => {
      const el = await mountMarkdown(tag);
      type Internals = { streamingRenderRaf?: number };
      const rafId = requestAnimationFrame(() => {});
      (el as unknown as Internals).streamingRenderRaf = rafId;
      el.remove();
      expect((el as unknown as Internals).streamingRenderRaf).to.equal(undefined);
      cancelAnimationFrame(rafId);
    });

    it('cancels a stale pending streaming raf when a non-streaming property change triggers an immediate render', async () => {
      const el = await mountMarkdown(tag, { attrs: { content: 'hello' } });
      type Internals = { streamingRenderRaf?: number };
      const rafId = requestAnimationFrame(() => {});
      (el as unknown as Internals).streamingRenderRaf = rafId;
      el.htmlMode = 'trusted';
      await el.updateComplete;
      expect((el as unknown as Internals).streamingRenderRaf).to.equal(undefined);
    });

    it('does not schedule a second streaming raf while one is already pending', async () => {
      const el = await mountMarkdown(tag);
      type Internals = { streamingRenderRaf?: number; scheduleStreamingRender(): void };
      const internals = el as unknown as Internals;
      internals.scheduleStreamingRender();
      const rafId = internals.streamingRenderRaf;
      expect(rafId, 'a raf should now be scheduled').to.not.equal(undefined);
      internals.scheduleStreamingRender();
      expect(internals.streamingRenderRaf).to.equal(rafId);
      cancelAnimationFrame(rafId!);
      internals.streamingRenderRaf = undefined;
    });

    it('schedules streaming work through the owner window animation-frame queue', async () => {
      const iframe = document.createElement('iframe');
      document.body.appendChild(iframe);
      const foreignWindow = iframe.contentWindow!;
      const originalMainRaf = window.requestAnimationFrame;
      const originalForeignRaf = foreignWindow.requestAnimationFrame;
      let mainRequests = 0;
      let foreignRequests = 0;
      window.requestAnimationFrame = ((callback: FrameRequestCallback) => {
        mainRequests++;
        return originalMainRaf.call(window, callback);
      }) as typeof window.requestAnimationFrame;
      foreignWindow.requestAnimationFrame = ((callback: FrameRequestCallback) => {
        foreignRequests++;
        return originalForeignRaf.call(foreignWindow, callback);
      }) as typeof foreignWindow.requestAnimationFrame;

      const el = await mountMarkdown(tag);
      try {
        el.remove();
        iframe.contentDocument!.body.appendChild(iframe.contentDocument!.adoptNode(el));
        await el.updateComplete;
        (el as unknown as { scheduleStreamingRender(): void }).scheduleStreamingRender();
        expect(foreignRequests).to.equal(1);
        expect(mainRequests).to.equal(0);
      } finally {
        el.remove();
        window.requestAnimationFrame = originalMainRaf;
        foreignWindow.requestAnimationFrame = originalForeignRaf;
        iframe.remove();
      }
    });

    it('cancels a pending streaming frame through the realm that scheduled it after adoption', async () => {
      const iframe = document.createElement('iframe');
      document.body.appendChild(iframe);
      const foreignWindow = iframe.contentWindow!;
      const originalMainRequest = window.requestAnimationFrame;
      const originalForeignRequest = foreignWindow.requestAnimationFrame;
      const originalMainCancel = window.cancelAnimationFrame;
      const originalForeignCancel = foreignWindow.cancelAnimationFrame;
      const mainCancellations: number[] = [];
      const foreignCancellations: number[] = [];
      window.cancelAnimationFrame = ((handle: number) => {
        mainCancellations.push(handle);
      }) as typeof window.cancelAnimationFrame;
      foreignWindow.cancelAnimationFrame = ((handle: number) => {
        foreignCancellations.push(handle);
      }) as typeof foreignWindow.cancelAnimationFrame;
      window.requestAnimationFrame = (() => 419) as typeof window.requestAnimationFrame;
      foreignWindow.requestAnimationFrame = (() => 731) as typeof window.requestAnimationFrame;

      const el = await mountMarkdown(tag);
      type Internals = { scheduleStreamingRender(): void };
      try {
        el.remove();
        iframe.contentDocument!.body.appendChild(iframe.contentDocument!.adoptNode(el));
        await el.updateComplete;
        (el as unknown as Internals).scheduleStreamingRender();
        const pendingUpdate = el.updateComplete;
        await Promise.resolve();

        document.body.appendChild(document.adoptNode(el));
        const updateSettled = await Promise.race([
          pendingUpdate.then(() => true),
          // wait-reason: bounded guard so a hung updateComplete fails the test instead of hanging
          aTimeout(100).then(() => false),
        ]);
        expect(foreignCancellations).to.deep.equal([731]);
        expect(mainCancellations).to.deep.equal([]);
        expect(updateSettled, 'adoption cleanup must settle updateComplete').to.be.true;
      } finally {
        el.remove();
        window.requestAnimationFrame = originalMainRequest;
        foreignWindow.requestAnimationFrame = originalForeignRequest;
        window.cancelAnimationFrame = originalMainCancel;
        foreignWindow.cancelAnimationFrame = originalForeignCancel;
        iframe.remove();
      }
    });

    it('does not schedule an ambient animation frame when adopted into a document with no window', () => {
      const detachedDocument = document.implementation.createHTMLDocument('detached');
      const el = detachedDocument.adoptNode(document.createElement(tag)) as MarkdownRuntimeBase;
      type Internals = { streamingRenderRaf?: number; scheduleStreamingRender(): void };
      const internals = el as unknown as Internals;
      try {
        internals.scheduleStreamingRender();
        expect(internals.streamingRenderRaf === undefined).to.be.true;
      } finally {
        if (internals.streamingRenderRaf !== undefined) {
          cancelAnimationFrame(internals.streamingRenderRaf);
          internals.streamingRenderRaf = undefined;
        }
      }
    });
  });
}
