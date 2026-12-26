import { assertStreamingTextWhitespace } from '../../../../test/contracts/streaming-text-whitespace.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-streaming-text-core.js';
import type { LyraStreamingTextCore } from '../../lr-streaming-text-core.js';
import { fetchedModule } from '../../../../test/resource-entries.js';

describe('lr-streaming-text-core registration', () => {
  it('registers lr-streaming-text-core lazily loading lr-markdown-core on first Markdown render, and never fetches the full lr-markdown class module', async () => {
    expect(customElements.get('lr-streaming-text-core')).to.exist;
    expect(customElements.get('lr-markdown-core') === undefined, 'lr-markdown-core must stay deferred until Markdown renders').to.equal(true);
    expect(
      fetchedModule('/markdown/markdown.class.ts', { control: '/lr-streaming-text-core.ts' }),
      'the core entry must never pull in the full lr-markdown class module',
    ).to.equal(false);
    expect(fetchedModule('/markdown/markdown-core.class.ts')).to.equal(false);

    const el = (await fixture(
      html`<lr-streaming-text-core content-mode="markdown" .content=${'**Bold**'}></lr-streaming-text-core>`,
    )) as LyraStreamingTextCore;
    expect(customElements.get('lr-markdown-core')).to.exist;
    expect(el.shadowRoot!.querySelector('lr-markdown-core')?.matches(':defined')).to.equal(true);
    expect(fetchedModule('/markdown/markdown-core.class.ts')).to.equal(true);
    expect(
      fetchedModule('/markdown/markdown.class.ts', { control: '/lr-streaming-text-core.ts' }),
      'the core entry must never pull in the full lr-markdown class module',
    ).to.equal(false);
  });
});

describe('lr-streaming-text-core rendering', () => {
  it('defaults to empty content, streaming=false, coalesce-ms=50, and contentMode="auto"', async () => {
    const el = (await fixture(html`<lr-streaming-text-core></lr-streaming-text-core>`)) as LyraStreamingTextCore;
    expect(el.content).to.equal('');
    expect(el.streaming).to.be.false;
    expect(el.coalesceMs).to.equal(50);
    expect(el.contentMode).to.equal('auto');
  });

  it('auto-detects Markdown syntax and routes it through lr-markdown-core, never lr-markdown', async () => {
    const el = (await fixture(
      html`<lr-streaming-text-core .content=${'# Heading\n\nSome **bold** text.'}></lr-streaming-text-core>`,
    )) as LyraStreamingTextCore;
    expect(el.shadowRoot!.querySelector('lr-markdown-core')).to.exist;
    expect(el.shadowRoot!.querySelector('lr-markdown') === null).to.be.true;
    expect(el.shadowRoot!.querySelector('.plain') === null).to.be.true;
  });

  it('renders plain text for content-mode="plain" regardless of Markdown syntax', async () => {
    const el = (await fixture(
      html`<lr-streaming-text-core
        content-mode="plain"
        .content=${'# Heading'}
      ></lr-streaming-text-core>`,
    )) as LyraStreamingTextCore;
    expect(el.shadowRoot!.querySelector('lr-markdown-core') === null).to.be.true;
    expect(el.shadowRoot!.querySelector('.plain')).to.exist;
  });

  it('forwards languages verbatim to the composed lr-markdown-core, defaulting to an empty map', async () => {
    const languages = { bash: { name: 'bash', scopeName: 'source.bash' } };
    const withLanguages = (await fixture(
      html`<lr-streaming-text-core
        content-mode="markdown"
        .languages=${languages}
      ></lr-streaming-text-core>`,
    )) as LyraStreamingTextCore;
    const markdown = withLanguages.shadowRoot!.querySelector('lr-markdown-core') as unknown as {
      languages: typeof languages;
    };
    expect(markdown.languages).to.equal(languages);

    const withoutLanguages = (await fixture(
      html`<lr-streaming-text-core content-mode="markdown"></lr-streaming-text-core>`,
    )) as LyraStreamingTextCore;
    const bareMarkdown = withoutLanguages.shadowRoot!.querySelector('lr-markdown-core') as unknown as {
      languages: Record<string, unknown>;
    };
    expect(bareMarkdown.languages).to.deep.equal({});
  });

  it('forwards streaming through to the nested lr-markdown-core as its own streaming hint prop', async () => {
    const el = (await fixture(
      html`<lr-streaming-text-core
        content-mode="markdown"
        streaming
      ></lr-streaming-text-core>`,
    )) as LyraStreamingTextCore;
    const markdown = el.shadowRoot!.querySelector('lr-markdown-core') as unknown as { streaming: boolean };
    expect(markdown.streaming).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="cursor"]')).to.exist;
  });

  it("forwards the composed lr-markdown-core's own defaults unchanged when the markdown configuration properties are left unset", async () => {
    const el = (await fixture(
      html`<lr-streaming-text-core content-mode="markdown"></lr-streaming-text-core>`,
    )) as LyraStreamingTextCore;
    const markdown = el.shadowRoot!.querySelector('lr-markdown-core') as unknown as {
      tabSize: number;
      htmlMode: string;
      withoutGfm: boolean;
      withoutImages: boolean;
      linkTarget: string | null;
      internalLinkPrefix: string;
      headingOffset: number;
      withoutSyntaxHighlighting: boolean;
      headingAnchors: boolean;
      math: boolean;
      maxHeight: string;
    };
    expect(markdown.tabSize).to.equal(4);
    expect(markdown.htmlMode).to.equal('sanitize');
    expect(markdown.withoutGfm).to.equal(false);
    expect(markdown.withoutImages).to.equal(false);
    expect(markdown.linkTarget).to.equal('_blank');
    expect(markdown.internalLinkPrefix).to.equal('');
    expect(markdown.headingOffset).to.equal(0);
    expect(markdown.withoutSyntaxHighlighting).to.equal(false);
    expect(markdown.headingAnchors).to.equal(false);
    expect(markdown.math).to.equal(false);
    expect(markdown.maxHeight).to.equal('');
  });

  it('renders identically to before these markdown configuration properties existed, when left unset (unset-regression)', async () => {
    (window as unknown as { __lyraStreamingTextCoreXss?: boolean }).__lyraStreamingTextCoreXss = undefined;
    const el = (await fixture(
      html`<lr-streaming-text-core
        content-mode="markdown"
        .content=${'# Heading\n\nSome **bold** text and a [link](https://example.com).\n\nhi <img alt="test" onerror="window.__lyraStreamingTextCoreXss = true">'}
      ></lr-streaming-text-core>`,
    )) as LyraStreamingTextCore;
    const markdown = el.shadowRoot!.querySelector('lr-markdown-core')!;
    await waitUntil(() => markdown.shadowRoot!.querySelector('img') !== null);

    expect(markdown.shadowRoot!.querySelector('h1'), 'a source "#" still renders <h1>').to.exist;
    const img = markdown.shadowRoot!.querySelector('img')!;
    expect(img.getAttribute('onerror'), 'the inline event handler is still sanitized away').to.equal(null);
    expect(
      (window as unknown as { __lyraStreamingTextCoreXss?: boolean }).__lyraStreamingTextCoreXss,
    ).to.equal(undefined);
    const link = markdown.shadowRoot!.querySelector('a')!;
    expect(link.getAttribute('target')).to.equal('_blank');
    expect(link.getAttribute('rel')).to.equal('noopener noreferrer');
  });

  it('forwards non-default markdown configuration properties verbatim to the composed lr-markdown-core', async () => {
    const el = (await fixture(
      html`<lr-streaming-text-core
        content-mode="markdown"
        link-target=""
        html-mode="escape"
        without-gfm
        without-images
        internal-link-prefix="/docs/"
        heading-offset="2"
        tab-size="8"
        without-syntax-highlighting
        heading-anchors
        math
        max-height="10rem"
      ></lr-streaming-text-core>`,
    )) as LyraStreamingTextCore;
    const markdown = el.shadowRoot!.querySelector('lr-markdown-core') as unknown as {
      tabSize: number;
      htmlMode: string;
      withoutGfm: boolean;
      withoutImages: boolean;
      linkTarget: string | null;
      internalLinkPrefix: string;
      headingOffset: number;
      withoutSyntaxHighlighting: boolean;
      headingAnchors: boolean;
      math: boolean;
      maxHeight: string;
    };
    expect(markdown.tabSize).to.equal(8);
    expect(markdown.htmlMode).to.equal('escape');
    expect(markdown.withoutGfm).to.equal(true);
    expect(markdown.withoutImages).to.equal(true);
    expect(markdown.linkTarget).to.equal('');
    expect(markdown.internalLinkPrefix).to.equal('/docs/');
    expect(markdown.headingOffset).to.equal(2);
    expect(markdown.withoutSyntaxHighlighting).to.equal(true);
    expect(markdown.headingAnchors).to.equal(true);
    expect(markdown.math).to.equal(true);
    expect(markdown.maxHeight).to.equal('10rem');
  });

  it('a forwarded non-default linkTarget still gets the composed lr-markdown-core\'s rel="noopener noreferrer" guard, and never a bare "opener"', async () => {
    const el = (await fixture(
      html`<lr-streaming-text-core
        content-mode="markdown"
        link-target="_self"
        .content=${'[docs](https://example.com/docs)'}
      ></lr-streaming-text-core>`,
    )) as LyraStreamingTextCore;
    const markdown = el.shadowRoot!.querySelector('lr-markdown-core')!;
    await waitUntil(() => markdown.shadowRoot!.querySelector('a') !== null);
    const a = markdown.shadowRoot!.querySelector('a')!;
    expect(a.getAttribute('target')).to.equal('_self');
    expect(a.getAttribute('rel')).to.equal('noopener noreferrer');
    expect(a.getAttribute('rel')).to.not.match(/(?:^|\s)opener(?:\s|$)/);
  });

  it('omits target/rel entirely on a forwarded link-target="" (same-tab links), matching the composed lr-markdown-core\'s own contract', async () => {
    const el = (await fixture(
      html`<lr-streaming-text-core
        content-mode="markdown"
        link-target=""
        .content=${'[docs](https://example.com/docs)'}
      ></lr-streaming-text-core>`,
    )) as LyraStreamingTextCore;
    const markdown = el.shadowRoot!.querySelector('lr-markdown-core')!;
    await waitUntil(() => markdown.shadowRoot!.querySelector('a') !== null);
    const a = markdown.shadowRoot!.querySelector('a')!;
    expect(a.hasAttribute('target')).to.be.false;
    expect(a.hasAttribute('rel')).to.be.false;
  });
});

describe('composed lr-markdown-core CSS parts forwarding', () => {
  const LINK_AND_IMAGE_CONTENT =
    '[docs](https://example.com/docs)\n\n![alt text](https://example.com/pic.png)';

  it("forwards the composed lr-markdown-core's documented parts so a host-level ::part(link)/::part(img) rule reaches the rendered <a>/<img>, matching the same rule applied directly to lr-markdown-core", async () => {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-streaming-text-core.parts-probe::part(link) {
            color: rgb(1, 2, 3);
          }
          lr-streaming-text-core.parts-probe::part(img) {
            border: 4px solid rgb(9, 8, 7);
          }
          lr-markdown-core.parts-probe::part(link) {
            color: rgb(1, 2, 3);
          }
          lr-markdown-core.parts-probe::part(img) {
            border: 4px solid rgb(9, 8, 7);
          }
        </style>
        <lr-streaming-text-core
          class="parts-probe"
          content-mode="markdown"
          .content=${LINK_AND_IMAGE_CONTENT}
        ></lr-streaming-text-core>
        <lr-markdown-core class="parts-probe" .content=${LINK_AND_IMAGE_CONTENT}></lr-markdown-core>
      </div>
    `);
    const streaming = wrapper.querySelector('lr-streaming-text-core') as LyraStreamingTextCore;
    const direct = wrapper.querySelector('lr-markdown-core')!;
    const nested = streaming.shadowRoot!.querySelector('lr-markdown-core')!;
    await waitUntil(() => nested.shadowRoot!.querySelector('img') !== null);
    await waitUntil(() => direct.shadowRoot!.querySelector('img') !== null);

    const nestedLink = nested.shadowRoot!.querySelector('a')!;
    const nestedImg = nested.shadowRoot!.querySelector('img')!;
    const directLink = direct.shadowRoot!.querySelector('a')!;
    const directImg = direct.shadowRoot!.querySelector('img')!;

    expect(
      getComputedStyle(nestedLink).color,
      'the forwarded link part must actually receive the outer host-level rule',
    ).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(nestedLink).color).to.equal(getComputedStyle(directLink).color);
    expect(getComputedStyle(nestedImg).borderTopWidth).to.equal('4px');
    expect(getComputedStyle(nestedImg).borderTopWidth).to.equal(
      getComputedStyle(directImg).borderTopWidth,
    );
    expect(getComputedStyle(nestedImg).borderTopColor).to.equal(
      getComputedStyle(directImg).borderTopColor,
    );
  });

  it("keeps its own base/cursor parts reachable via ::part() after the lr-markdown-core exportparts forwarding was added, proving no name collision", async () => {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-streaming-text-core.own-parts-probe::part(base) {
            background-color: rgb(4, 5, 6);
          }
          lr-streaming-text-core.own-parts-probe::part(cursor) {
            background-color: rgb(7, 8, 9);
          }
        </style>
        <lr-streaming-text-core
          class="own-parts-probe"
          streaming
          .content=${'hi'}
        ></lr-streaming-text-core>
      </div>
    `);
    const el = wrapper.querySelector('lr-streaming-text-core') as LyraStreamingTextCore;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const cursor = el.shadowRoot!.querySelector('[part="cursor"]') as HTMLElement;
    expect(getComputedStyle(base).backgroundColor).to.equal('rgb(4, 5, 6)');
    expect(getComputedStyle(cursor).backgroundColor).to.equal('rgb(7, 8, 9)');
  });
});

describe('lr-streaming-text-core accessibility', () => {
  it('is accessible while streaming, populated with Markdown content and a visible cursor', async () => {
    const el = (await fixture(
      html`<lr-streaming-text-core
        streaming
        .content=${'# Heading\n\nSome **bold** text and a [link](https://example.com).'}
      ></lr-streaming-text-core>`,
    )) as LyraStreamingTextCore;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('is accessible once content has settled after streaming ends, still rendering Markdown', async () => {
    const el = (await fixture(
      html`<lr-streaming-text-core
        .content=${'# Heading\n\nSome **bold** text and a [link](https://example.com).'}
      ></lr-streaming-text-core>`,
    )) as LyraStreamingTextCore;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('lr-markdown-core') !== null);
    expect(el.streaming, 'this is the settled, non-streaming case').to.be.false;
    expect(el.shadowRoot!.querySelector('[part="cursor"]') === null, 'no cursor once settled').to.be.true;
    await expect(el).to.be.accessible();
  });
});

assertStreamingTextWhitespace('lr-streaming-text-core');

describe('lr-streaming-text-core forwarded Markdown parts and code direction', () => {
  const innerOf = (el: LyraStreamingTextCore): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('lr-markdown-core')!;
  const innerRoot = (el: LyraStreamingTextCore): ShadowRoot => innerOf(el).shadowRoot!;

  async function mount(content: string, dir: 'ltr' | 'rtl' = 'ltr', mode = 'markdown'): Promise<LyraStreamingTextCore> {
    const host = await fixture<HTMLElement>(html`<div dir=${dir} style="inline-size: 400px"></div>`);
    const el = document.createElement('lr-streaming-text-core') as LyraStreamingTextCore;
    el.setAttribute('content-mode', mode);
    el.content = content;
    host.append(el);
    await el.updateComplete;
    return el;
  }

  it('lets outer ::part() rules reach forwarded task-list and table-wrapper parts', async () => {
    const style = document.createElement('style');
    style.textContent = `
      lr-streaming-text-core::part(task-list) { outline-style: dashed }
      lr-streaming-text-core::part(task-item) { outline-style: dotted }
      lr-streaming-text-core::part(task-item-checked) { text-decoration-line: line-through }
      lr-streaming-text-core::part(task-checkbox) { outline-style: solid }
      lr-streaming-text-core::part(table-wrapper) { outline-style: double }
    `;
    document.head.append(style);
    try {
      const el = await mount('- [ ] Open\n- [x] Done\n\n| A | B |\n| - | - |\n| 1 | 2 |');
      await waitUntil(() => Boolean(innerOf(el)?.shadowRoot?.querySelector('[part="table-wrapper"]')));
      const root = innerRoot(el);
      expect(getComputedStyle(root.querySelector('[part~="task-list"]')!).outlineStyle).to.equal('dashed');
      const items = [...root.querySelectorAll('[part~="task-item"]')];
      expect(items.map((item) => getComputedStyle(item).outlineStyle)).to.deep.equal(['dotted', 'dotted']);
      expect(items.map((item) => getComputedStyle(item).textDecorationLine)).to.deep.equal(['none', 'line-through']);
      expect(getComputedStyle(root.querySelector('[part~="task-checkbox"]')!).outlineStyle).to.equal('solid');
      expect(getComputedStyle(root.querySelector('[part="table-wrapper"]')!).outlineStyle).to.equal('double');
    } finally {
      style.remove();
    }
  });

  it('segments the streamed fallback and keeps settled code left-to-right under RTL', async () => {
    const el = await mount('', 'rtl', 'auto');
    el.coalesceMs = 30;
    el.streamingRender = 'plain';
    el.streaming = true;
    const chunks = ['# عنوان\n', 'استخدم `--verbose` هنا\n', '```js\n', 'const a = 1;\n'];
    let content = '';
    for (const chunk of chunks) {
      content += chunk;
      el.content = content;
      // wait-reason: paces streamed chunks against the 30ms coalesce window
      await aTimeoutMs(10);
    }
    await waitUntil(() => Boolean(innerOf(el)?.shadowRoot?.querySelector('.fallback-code')), 'inner fallback never segmented', { timeout: 3000 });
    const fallback = innerRoot(el);
    expect(fallback.querySelectorAll('.fallback-inline-code').length).to.equal(1);
    expect(getComputedStyle(fallback.querySelector('.fallback-code')!).direction).to.equal('ltr');
    el.content = `${content}${'```'}\n`;
    el.streaming = false;
    await waitUntil(() => Boolean(innerOf(el)?.shadowRoot?.querySelector('pre[part~="code-block"]')), 'never settled', { timeout: 3000 });
    const style = document.createElement('style');
    style.textContent = 'lr-streaming-text-core::part(code-block), lr-streaming-text-core::part(inline-code) { outline-style: dotted }';
    document.head.append(style);
    try {
      const pre = innerRoot(el).querySelector<HTMLElement>('pre[part~="code-block"]')!;
      const inline = innerRoot(el).querySelector<HTMLElement>('[part="inline-code"]')!;
      expect([getComputedStyle(pre).outlineStyle, getComputedStyle(inline).outlineStyle]).to.deep.equal(['dotted', 'dotted']);
      expect([getComputedStyle(pre).direction, getComputedStyle(inline).direction]).to.deep.equal(['ltr', 'ltr']);
    } finally {
      style.remove();
    }
  });

  it('lets first-strong text set the direction in plain mode, including literal fences', async () => {
    for (const [text, hostDirection, textDirection] of [
      ['```js\nconst a = 1;\n```\n', 'rtl', 'ltr'],
      ['مرحبا (2026)', 'ltr', 'rtl'],
    ] as const) {
      const el = await mount(text, hostDirection, 'plain');
      const plain = el.shadowRoot!.querySelector('.plain')!;
      expect(getComputedStyle(plain).direction).to.equal(textDirection);
      expect(plain.textContent).to.equal(text);
    }
  });
});

function aTimeoutMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('canonical code-block-header spelling', () => {
  type InnerMarkdown = HTMLElement & {
    codeBlockHeader: boolean;
    updateComplete: Promise<unknown>;
  };
  const fenced = '```js\nconst answer = 42;\n```';
  const innerMarkdown = (el: LyraStreamingTextCore): InnerMarkdown =>
    el.shadowRoot!.querySelector('lr-markdown-core') as InnerMarkdown;
  const headerCount = (el: LyraStreamingTextCore): number =>
    innerMarkdown(el)?.shadowRoot?.querySelectorAll('[part="code-block-header"]').length ?? 0;

  it('renders the code-block header with code-block-header', async () => {
    const el = await fixture<LyraStreamingTextCore>(
      html`<lr-streaming-text-core content-mode="markdown" code-block-header .content=${fenced}></lr-streaming-text-core>`
    );
    await waitUntil(() => headerCount(el) === 1, 'the code-block header never rendered', { timeout: 5000 });
    expect(headerCount(el)).to.equal(1);
  });

  it('forwards .strings overrides for copyCode and markdownTableRegion to the composed lr-markdown-core', async () => {
    const content = `${fenced}\n\n| Col |\n| --- |\n| Val |`;
    const defaults = await fixture<LyraStreamingTextCore>(
      html`<lr-streaming-text-core content-mode="markdown" code-block-header .content=${content}></lr-streaming-text-core>`,
    );
    const localized = await fixture<LyraStreamingTextCore>(
      html`<lr-streaming-text-core
        content-mode="markdown"
        code-block-header
        .content=${content}
        .strings=${{ copyCode: 'Code kopieren', markdownTableRegion: 'Datentabelle' }}
      ></lr-streaming-text-core>`,
    );
    const labelsOf = (host: LyraStreamingTextCore): readonly [string | null, string | null, string | null] => {
      const root = innerMarkdown(host).shadowRoot;
      const copy = root?.querySelector<HTMLButtonElement>('[part="code-block-copy"]');
      const table = root?.querySelector<HTMLElement>('[part="table-wrapper"][role="group"]');
      return [
        copy?.getAttribute('aria-label') ?? null,
        copy?.getAttribute('title') ?? null,
        table?.getAttribute('aria-label') ?? null,
      ];
    };
    await waitUntil(
      () => labelsOf(defaults).every(Boolean) && labelsOf(localized).every(Boolean),
      'composed lr-markdown-core chrome did not render',
      { timeout: 5000 },
    );
    expect(labelsOf(defaults)).to.deep.equal(['Copy code', 'Copy code', 'Table']);
    expect(labelsOf(localized)).to.deep.equal(['Code kopieren', 'Code kopieren', 'Datentabelle']);

    localized.strings = { copyCode: 'Quelltext kopieren', markdownTableRegion: 'Ergebnistabelle' };
    await localized.updateComplete;
    await innerMarkdown(localized).updateComplete;
    await waitUntil(
      () => labelsOf(localized)[0] === 'Quelltext kopieren',
      'updated .strings overrides did not propagate to lr-markdown-core',
      { timeout: 3000 },
    );
    expect(labelsOf(localized)).to.deep.equal(['Quelltext kopieren', 'Quelltext kopieren', 'Ergebnistabelle']);
  });

});

describe('stable languages identity', () => {
  it('hands the composed markdown the same empty languages object across renders', async () => {
    const el = (await fixture(
      html`<lr-streaming-text-core content-mode="markdown" content="a"></lr-streaming-text-core>`,
    )) as LyraStreamingTextCore;
    const markdown = el.shadowRoot!.querySelector('lr-markdown-core') as unknown as { languages: unknown };
    const first = markdown.languages;
    el.content = 'ab';
    await el.updateComplete;
    expect(markdown.languages === first).to.equal(true);
  });
});

describe('composed Markdown render errors', () => {
  it('forwards the composed Markdown render failure once with its original detail', async () => {
    const host = await fixture(html`<lr-streaming-text-core content-mode="markdown" content="# Title"></lr-streaming-text-core>`);
    const markdown = host.shadowRoot!.querySelector('lr-markdown-core')!;
    const detail = { error: new Error('Markdown unavailable') };
    const received: unknown[] = [];
    host.addEventListener('lr-render-error', event => { received.push((event as CustomEvent).detail); });
    markdown.dispatchEvent(new CustomEvent('lr-render-error', { bubbles: true, composed: true, detail }));
    expect(received.length).to.equal(1);
    expect(received[0] === detail).to.equal(true);
  });
});
