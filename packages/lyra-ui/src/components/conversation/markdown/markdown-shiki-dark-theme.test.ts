import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-markdown.js';
import type { LyraMarkdown } from '../../lr-markdown.js';
import { loadMarkdownDeps } from './markdown-loader.js';
import { assertMarkdownTemplateWhitespace } from '../../../../test/contracts/markdown-template-whitespace.js';
import { markdownHighlightKey } from './markdown-shared.js';

describe("shiki dark-theme signal", () => {
  type CacheInternals = { highlightCache: Map<string, string>; setCachedHighlight(key: string, html: string): void; getCachedHighlight(key: string): string | undefined };

  const LIGHT = "#24292f";
  const DARK = "#e6edf3";
  // Exactly the shape tokenizeMarkdownHighlight() caches: Shiki's palette encoded as inert data
  // attributes, which restoreMarkdownHighlightStyles() turns back into an inline
  // `color:<light>;--shiki-dark:<dark>` after DOMPurify has stripped every style attribute.
  const CACHED = `<pre part="code-block"><code class="language-ts"><span data-lr-shiki-light="${LIGHT}" data-lr-shiki-dark="${DARK}">x</span></code></pre>\n`;

  async function highlightedSpan(
    wrapperStyle: string,
    htmlMode: "sanitize" | "trusted" = "sanitize"
  ): Promise<{ span: HTMLElement; content: Element }> {
    const wrapper = (await fixture(html`
      <div data-lr-theme-scope style=${wrapperStyle}><lr-markdown></lr-markdown></div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-markdown") as LyraMarkdown;
    el.htmlMode = htmlMode;
    (el as unknown as CacheInternals).setCachedHighlight(
      markdownHighlightKey("ts", "x\n"),
      CACHED
    );
    el.content = "```ts\nx\n```";
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="code-block"] span') !== null,
      "the cached highlighted block never rendered",
      { timeout: 4000 }
    );
    return {
      span: el.shadowRoot!.querySelector(
        '[part="code-block"] span'
      ) as HTMLElement,
      content: el.shadowRoot!.querySelector('[part="content"]')!,
    };
  }

  it("paints highlighted code with Shiki's light palette under the default light tokens", async () => {
    const { span, content } = await highlightedSpan("");
    expect(content.hasAttribute("data-dark-theme")).to.equal(false);
    expect(getComputedStyle(span).color).to.equal(span.style.color);
  });

  it("paints highlighted code from --shiki-dark once the resolved tokens are a dark scheme", async () => {
    const { span, content } = await highlightedSpan(
      "--lr-theme-color-text-normal:#f2f2f2; --lr-theme-color-surface-default:#1a1a1a;"
    );
    expect(content.getAttribute("data-dark-theme")).to.equal("true");
    // Read the dark value back off the element rather than hardcoding a serialization: the point
    // is that the rendered color follows --shiki-dark, not the light inline `color`.
    const darkValue = span.style.getPropertyValue("--shiki-dark").trim();
    expect(darkValue).to.equal(DARK);
    expect(getComputedStyle(span).color).to.not.equal(span.style.color);
    const probe = document.createElement("span");
    probe.style.color = darkValue;
    content.appendChild(probe);
    const expected = getComputedStyle(probe).color;
    probe.remove();
    expect(getComputedStyle(span).color).to.equal(expected);
  });

  it("restores the strict Shiki palette in trusted HTML mode as well as sanitized mode", async () => {
    const { span } = await highlightedSpan("", "trusted");
    expect(span.style.color).to.not.equal("");
    expect(span.getAttribute("data-lr-shiki-light")).to.equal(null);
    expect(getComputedStyle(span).color).to.equal(span.style.color);
  });

  it("classifies contextual currentColor and modern surface colors in the host context", async () => {
    const { content } = await highlightedSpan(
      "color:#f2f2f2; --lr-theme-color-text-normal:currentColor; --lr-theme-color-surface-default:oklch(12% 0 0);"
    );
    expect(content.getAttribute("data-dark-theme")).to.equal("true");
  });

  it("refreshes highlighted palette selection after live CSSOM theme mutations", async () => {
    const wrapper = (await fixture(html`
      <div data-lr-theme-scope
        style="--lr-theme-color-text-normal:#202020; --lr-theme-color-surface-default:#f8f8f8;"
      >
        <lr-markdown></lr-markdown>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-markdown") as LyraMarkdown;
    (el as unknown as CacheInternals).setCachedHighlight(
      markdownHighlightKey("ts", "x\n"),
      CACHED
    );
    el.content = "```ts\nx\n```";
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="code-block"] span') !== null
    );
    const content = el.shadowRoot!.querySelector('[part="content"]')!;
    expect(content.hasAttribute("data-dark-theme")).to.equal(false);

    wrapper.setAttribute('data-lr-theme-scope', '');
    wrapper.style.setProperty("--lr-theme-color-text-normal", "#f2f2f2");
    wrapper.style.setProperty("--lr-theme-color-surface-default", "#1a1a1a");
    await waitUntil(() => content.getAttribute("data-dark-theme") === "true");
  });
});

describe("re-entrant rendering", () => {
  it("keeps a newer render that ran inside the sanitizer instead of the older outcome", async () => {
    const el = (await fixture(html`<lr-markdown content=${"# Old"}></lr-markdown>`)) as LyraMarkdown;
    await waitUntil(() => el.shadowRoot!.querySelector("h1")?.textContent === "Old");
    const purify = (await loadMarkdownDeps()).DOMPurify!;
    const original = purify.sanitize;
    let reentered = false;
    // WebKit can drain microtasks inside synchronous DOM parsing, so a Lit update (and its render)
    // may run in the middle of an outer sanitize call; simulate that deterministically.
    purify.sanitize = function (this: unknown, ...args: Parameters<typeof original>) {
      const result = original.apply(this, args);
      if (!reentered) {
        reentered = true;
        el.content = "# Newer";
        el.renderMarkdown();
      }
      return result;
    } as typeof original;
    try {
      el.content = "# Stale";
      await el.updateComplete;
    } finally {
      purify.sanitize = original;
    }
    expect(reentered).to.equal(true);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("h1")?.textContent).to.equal("Newer");
  });
});

describe("script-child content authoring (wa-markdown migration parity)", () => {
  it("adopts a <script type=text/markdown> child's text as content when content was never authored", async () => {
    const el = (await fixture(
      html`<lr-markdown
        ><script type="text/markdown"># Title

Body.</script></lr-markdown
      >`
    )) as LyraMarkdown;
    expect(el.content).to.equal("# Title\n\nBody.");
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    expect(
      el.shadowRoot!.querySelector('[part="heading"]')!.textContent
    ).to.equal("Title");
  });

  it("trims leading/trailing whitespace off the adopted script text", async () => {
    const el = (await fixture(
      html`<lr-markdown
        ><script type="text/markdown">

  Body only.

</script></lr-markdown
      >`
    )) as LyraMarkdown;
    expect(el.content).to.equal("Body only.");
  });

  it("ignores a script child once the content attribute is explicitly authored", async () => {
    const el = (await fixture(
      html`<lr-markdown content="Explicit."
        ><script type="text/markdown">From script.</script></lr-markdown
      >`
    )) as LyraMarkdown;
    expect(el.content).to.equal("Explicit.");
  });

  it("ignores a script child once content is explicitly the empty string", async () => {
    const el = (await fixture(
      html`<lr-markdown content=""
        ><script type="text/markdown">From script.</script></lr-markdown
      >`
    )) as LyraMarkdown;
    expect(el.content).to.equal("");
  });

  it("ignores a script child that is not a direct child (not authored via the documented pattern)", async () => {
    const el = (await fixture(
      html`<lr-markdown
        ><div><script type="text/markdown">Nested.</script></div></lr-markdown
      >`
    )) as LyraMarkdown;
    expect(el.content).to.equal("");
  });

  it("ignores a script child whose type is not text/markdown", async () => {
    const el = (await fixture(
      html`<lr-markdown
        ><script type="application/json">{"a":1}</script></lr-markdown
      >`
    )) as LyraMarkdown;
    expect(el.content).to.equal("");
  });
});

describe('maxHeight', () => {
  it('applies no maximum block size by default, unchanged from before maxHeight existed', async () => {
    const el = (await fixture(html`<lr-markdown content="hi"></lr-markdown>`)) as LyraMarkdown;
    await waitUntil(() => !el.shadowRoot!.querySelector('[part="content"]')!.hasAttribute('data-fallback'));
    const content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;
    expect(getComputedStyle(content).maxBlockSize).to.equal('none');
  });

  it('respects max-height by setting the scoped custom property on the content part', async () => {
    const el = (await fixture(html`<lr-markdown content="hi"></lr-markdown>`)) as LyraMarkdown;
    el.maxHeight = '10rem';
    await el.updateComplete;
    const content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;
    expect(content.style.getPropertyValue('--lr-markdown-max-height')).to.equal('10rem');
  });

  it('rejects declaration-breaking maxHeight values but accepts a var() passthrough', async () => {
    const el = (await fixture(html`<lr-markdown content="hi"></lr-markdown>`)) as LyraMarkdown;
    el.maxHeight = '10rem;position:fixed';
    await el.updateComplete;
    const content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;
    expect(content.style.position).to.equal('');
    expect(content.style.getPropertyValue('--lr-markdown-max-height')).to.equal('');

    el.maxHeight = 'var(--viewer-height)';
    await el.updateComplete;
    expect(content.style.getPropertyValue('--lr-markdown-max-height')).to.equal('var(--viewer-height)');
  });

  it('caps the rendered block size once maxHeight is set, scrolling internally instead of growing the page', async () => {
    const manyParagraphs = Array.from({ length: 60 }, (_, index) => `Paragraph ${index}`).join('\n\n');
    const el = (await fixture(html`<lr-markdown .content=${manyParagraphs}></lr-markdown>`)) as LyraMarkdown;
    await waitUntil(() => !el.shadowRoot!.querySelector('[part="content"]')!.hasAttribute('data-fallback'));
    const content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;
    const unclamped = content.getBoundingClientRect().height;

    el.maxHeight = '120px';
    await el.updateComplete;
    expect(getComputedStyle(content).maxBlockSize).to.equal('120px');
    expect(content.getBoundingClientRect().height).to.be.at.most(120);
    expect(content.getBoundingClientRect().height).to.be.lessThan(unclamped);
  });

  it('scrolls internally when --lr-markdown-max-height is set in CSS without maxHeight', async () => {
    const manyParagraphs = Array.from({ length: 60 }, (_, index) => `Paragraph ${index}`).join('\n\n');
    const el = (await fixture(
      html`<lr-markdown style="--lr-markdown-max-height: 120px" .content=${manyParagraphs}></lr-markdown>`,
    )) as LyraMarkdown;
    await waitUntil(() => !el.shadowRoot!.querySelector('[part="content"]')!.hasAttribute('data-fallback'));
    const content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;

    expect(getComputedStyle(content).maxBlockSize).to.equal('120px');
    expect(getComputedStyle(content).overflowBlock).to.equal('auto');
    expect(content.getBoundingClientRect().height).to.be.at.most(120);
    expect(content.scrollHeight).to.be.greaterThan(content.clientHeight);
    content.scrollTop = 40;
    expect(content.scrollTop).to.be.greaterThan(0);
  });
});

describe('Shiki highlight style restoration hardening', () => {
  type CacheInternals = { setCachedHighlight(key: string, html: string): void };
  const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const CACHED =
    '<pre part="code-block"><code class="language-ts"><span data-lr-shiki-light="#24292f" data-lr-shiki-dark="#e6edf3">x</span></code></pre>\n';

  it('keeps link titles and image alt text containing data-lr-shiki-* inert under default sanitize mode', async () => {
    const payload = '<x data-lr-shiki-light=\'#000\'><details open ontoggle="window.__xss=1">';
    const escapedTitlePayload = payload.replaceAll('"', '\\"');
    const source =
      `[click](https://example.com "${escapedTitlePayload}")\n\n` +
      `![${payload}](${PIXEL})\n\n` +
      '```ts\nx\n```';
    const marker = window as unknown as { __xss?: unknown };
    delete marker.__xss;
    try {
      const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
      (el as unknown as CacheInternals).setCachedHighlight(markdownHighlightKey('ts', 'x\n'), CACHED);
      el.content = source;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="code-block"] span') !== null);
      const content = el.shadowRoot!.querySelector('[part="content"]')!;
      expect(content.querySelector('details') === null).to.equal(true);
      const handlers = Array.from(content.querySelectorAll('*')).flatMap((element) =>
        Array.from(element.attributes).map((attr) => attr.name).filter((name) => name.toLowerCase().startsWith('on')),
      );
      expect(handlers).to.deep.equal([]);
      expect(content.querySelector('a')?.getAttribute('title')).to.equal(payload);
      expect(content.querySelector('img')?.getAttribute('alt')).to.equal(payload);
      expect(marker.__xss).to.equal(undefined);
    } finally {
      delete marker.__xss;
    }
  });

  it('ignores authored data-lr-shiki-* attributes outside [part="code-block"] in sanitize mode', async () => {
    const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
    el.content = '<span id="authored-shiki" data-lr-shiki-light="#ffffff">x</span>';
    await waitUntil(() => el.shadowRoot!.querySelector('#authored-shiki') !== null);
    const span = el.shadowRoot!.querySelector('#authored-shiki') as HTMLElement;
    expect(span.hasAttribute('style')).to.equal(false);
    expect(span.style.color).to.equal('');
  });

  it('restores Shiki palette styles in sanitize, escape, and trusted modes without corrupting trusted SVG', async () => {
    for (const mode of ['sanitize', 'escape', 'trusted'] as const) {
      const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
      el.htmlMode = mode;
      (el as unknown as CacheInternals).setCachedHighlight(markdownHighlightKey('ts', 'x\n'), CACHED);
      el.content =
        mode === 'trusted'
          ? '```ts\nx\n```\n\n<svg><rect width="10" height="10" data-lr-shiki-light="#ffffff"/></svg>'
          : '```ts\nx\n```';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="code-block"] span') !== null);
      const span = el.shadowRoot!.querySelector('[part="code-block"] span') as HTMLElement;
      expect(span.style.color, `${mode} light color`).to.equal('rgb(36, 41, 47)');
      expect(span.style.getPropertyValue('--shiki-dark').trim(), `${mode} dark color`).to.equal('#e6edf3');
      expect(span.hasAttribute('data-lr-shiki-light'), `${mode} removes light attr`).to.equal(false);
      expect(span.hasAttribute('data-lr-shiki-dark'), `${mode} removes dark attr`).to.equal(false);
      if (mode === 'trusted') {
        const rect = el.shadowRoot!.querySelector('svg rect');
        expect(rect !== null).to.equal(true);
        expect(rect!.getAttribute('width')).to.equal('10');
        expect(rect!.hasAttribute('style')).to.equal(false);
      }
    }
  });
});

assertMarkdownTemplateWhitespace('lr-markdown');

describe('escape-mode raw-block text', () => {
  // No closing `>`, so marked lexes it as text rather than as an inline HTML tag.
  const payload = '<img src=x onerror=void(0)';
  const openers = ['<code>', '<CODE>', '<kbd>', '<pre>', '<script>'] as const;
  const contexts: ReadonlyArray<{ name: string; source: (opener: string) => string }> = [
    { name: 'the same paragraph', source: (opener) => `Intro ${opener} run ${payload}` },
    { name: 'a later paragraph', source: (opener) => `Intro ${opener} run\n\nLater ${payload}` },
    { name: 'a heading', source: (opener) => `Intro ${opener} run\n\n# Heading ${payload}` },
    { name: 'a list item', source: (opener) => `Intro ${opener} run\n\n- Item ${payload}` },
    {
      name: 'a table cell',
      source: (opener) => `Intro ${opener} run\n\n| A | B |\n| --- | --- |\n| ${payload} | c |`,
    },
    { name: 'a blockquote', source: (opener) => `Intro ${opener} run\n\n> Quote ${payload}` },
  ];

  const eventHandlerAttributes = (root: ParentNode): string[] =>
    Array.from(root.querySelectorAll('*')).flatMap((element) =>
      Array.from(element.attributes)
        .filter((attribute) => attribute.name.toLowerCase().startsWith('on'))
        .map((attribute) => `${element.localName}[${attribute.name}]`),
    );

  before(async () => {
    await import('../../lr-markdown-core.js');
  });

  for (const tag of ['lr-markdown', 'lr-markdown-core'] as const) {
    it(`renders text after an unclosed raw-block opener as visible text in every later block (${tag})`, async () => {
      for (const opener of openers) {
        for (const context of contexts) {
          const label = `${tag}: ${opener} followed by ${context.name}`;
          const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
          const el = document.createElement(tag) as HTMLElement & { content: string; htmlMode: string };
          el.htmlMode = 'escape';
          el.content = context.source(opener);
          wrapper.appendChild(el);
          const part = (): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
          await waitUntil(
            () => el.shadowRoot?.querySelector('[part="content"]') != null && !part().hasAttribute('data-fallback'),
            `${label}: the parsed Markdown never rendered`,
          );
          expect(el.shadowRoot!.querySelectorAll('img, script').length, label).to.equal(0);
          expect(eventHandlerAttributes(el.shadowRoot!), label).to.deep.equal([]);
          expect(part().textContent ?? '', label).to.include(payload);
          expect(part().innerText, label).to.include(payload);
          wrapper.remove();
        }
      }
    });
  }
});

describe('top-layer escape in trusted content', () => {
  it('lets a Lyra overlay escape the unsanitized containment while plain positioned HTML stays clipped', async () => {
    await import('../../lr-popover.js');
    const el = (await fixture(
      html`<lr-markdown html-mode="trusted" style="display:block; inline-size:300px"></lr-markdown>`
    )) as LyraMarkdown;
    el.content =
      '<div style="position:relative; block-size:40px">' +
      '<lr-popover data-lr-theme-scope positioning-strategy="fixed" style="--lr-transition-fast:0ms">' +
      '<button slot="trigger">Open</button><p style="margin:0; block-size:160px">Popover body</p>' +
      '</lr-popover>' +
      '<div class="plain" style="position:absolute; inset-block-start:0; inset-inline-start:200px; ' +
      'inline-size:40px; block-size:400px; background:red"></div></div>';
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('lr-popover') !== null);
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    expect(content.hasAttribute('data-unsanitized')).to.equal(true);
    const popover = el.shadowRoot!.querySelector('lr-popover') as HTMLElement & {
      show(): Promise<void>;
      hide(o?: { focusTrigger?: boolean }): Promise<void>;
    };
    const popup = popover.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
    await popover.show();
    await waitUntil(() => popup.style.left !== '' && popup.matches(':popover-open'), 'the trapped popover is promoted');
    const contentRect = content.getBoundingClientRect();
    const popupRect = popup.getBoundingClientRect();
    expect(popupRect.bottom, 'the popover extends past the markdown box').to.be.greaterThan(contentRect.bottom);
    const y = contentRect.bottom + Math.min(8, (popupRect.bottom - contentRect.bottom) / 2);
    const x = popupRect.left + Math.min(10, popupRect.width / 2);
    const hit = el.shadowRoot!.elementFromPoint(x, y);
    expect(hit?.localName === 'p' || hit?.localName === 'lr-popover', 'the popover hit-tests outside the markdown box').to.equal(true);

    const plain = el.shadowRoot!.querySelector<HTMLElement>('.plain')!;
    const plainRect = plain.getBoundingClientRect();
    expect(plainRect.bottom).to.be.greaterThan(contentRect.bottom);
    const below = document.elementFromPoint(plainRect.left + plainRect.width / 2, contentRect.bottom + 20);
    expect(below === el, 'plain positioned HTML stays clipped to the markdown surface').to.equal(false);
    await popover.hide({ focusTrigger: false });
  });
});
