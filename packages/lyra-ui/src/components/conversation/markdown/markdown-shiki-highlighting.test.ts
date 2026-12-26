import { fixture, fixtureSync, expect, html, waitUntil, oneEvent, aTimeout } from '@open-wc/testing';
import '../../lr-markdown.js';
import type { LyraMarkdown } from '../../lr-markdown.js';
import { assertMarkdownTemplateWhitespace } from '../../../../test/contracts/markdown-template-whitespace.js';
import { assertMarkdownSanitizerDiagnostics } from '../../../../test/contracts/markdown-diagnostics.js';
import { markdownHighlightKey, tokenizeMarkdownHighlight } from './markdown-shared.js';

describe("lr-content-settled", () => {
  it("fires a composed, bubbling, null-detail event once a fresh parse reaches [part='content']", async () => {
    const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
    const pending = oneEvent(el, "lr-content-settled");
    el.content = "Hello **world**";
    const event = (await pending) as CustomEvent<null>;
    expect(event.detail).to.equal(null);
    expect(event.bubbles).to.be.true;
    expect(event.composed).to.be.true;
    await waitUntil(() => !el.shadowRoot!.querySelector('[part="content"]')!.hasAttribute("data-fallback"));
  });

  it("fires on the very first update too, via fixtureSync()'s pre-first-update listener attach window", async () => {
    // fixtureSync() connects but does not await the first Lit update (see the
    // 'repaintHighlights no-ops...' test's own precondition comment above for the same idiom),
    // so the listener below is attached before that first update -- whether it paints the
    // transient plain-text fallback or (once the shared parser cache is warm, per the class doc)
    // an already-resolved parse -- has a chance to run.
    const el = fixtureSync(html`<lr-markdown content="hi"></lr-markdown>`) as LyraMarkdown;
    const pending = oneEvent(el, "lr-content-settled");
    const event = (await pending) as CustomEvent<null>;
    expect(event.detail).to.equal(null);
  });

  it("fires again once streaming ends and the deferred parse actually renders", async () => {
    const el = (await fixture(
      html`<lr-markdown streaming content="partial **markdown"></lr-markdown>`
    )) as LyraMarkdown;
    await el.updateComplete;
    const pending = oneEvent(el, "lr-content-settled");
    el.streaming = false;
    await pending;
    await waitUntil(() => !el.shadowRoot!.querySelector('[part="content"]')!.hasAttribute("data-fallback"));
  });

  it("does not fire when a re-render leaves rendered content unchanged", async () => {
    const el = (await fixture(html`<lr-markdown content="stable text"></lr-markdown>`)) as LyraMarkdown;
    await waitUntil(() => !el.shadowRoot!.querySelector('[part="content"]')!.hasAttribute("data-fallback"));
    let count = 0;
    el.addEventListener("lr-content-settled", () => {
      count += 1;
    });
    // Forces a re-render with an empty changed-properties map -- neither `content` nor
    // `renderedHtml` actually changes.
    el.requestUpdate();
    await el.updateComplete;
    expect(count).to.equal(0);
  });
});

describe("fallback matrix", () => {
  it("renderMarkdown() no-ops when deps has not been set yet", () => {
    const el = document.createElement("lr-markdown") as LyraMarkdown;
    el.content = "# hi";
    type Internals = {
      deps?: unknown;
      renderMarkdown(): void;
      renderedHtml: string | null;
    };
    const internals = el as unknown as Internals;
    expect(internals.deps).to.equal(undefined);
    internals.renderMarkdown();
    expect(internals.renderedHtml, "no render should have happened").to.equal(
      null
    );
  });

  it("falls back to plain text and fires lr-render-error when the marked peer is unavailable", async () => {
    const el = (await fixture(
      html`<lr-markdown content="# hi"></lr-markdown>`
    )) as LyraMarkdown;
    type Internals = {
      deps?: { marked: unknown; DOMPurify: unknown };
      renderMarkdown(): void;
    };
    await waitUntil(() => (el as unknown as Internals).deps !== undefined);
    const internals = el as unknown as Internals;

    const listener = oneEvent(el, "lr-render-error");
    internals.deps = {
      marked: undefined,
      DOMPurify: internals.deps!.DOMPurify,
    };
    internals.renderMarkdown();
    const { detail } = await listener;
    expect(detail.error).to.exist;

    await el.updateComplete;
    expect(
      el
        .shadowRoot!.querySelector('[part="content"]')!
        .hasAttribute("data-fallback")
    ).to.be.true;
    expect(el.shadowRoot!.textContent).to.contain("# hi");
  });

  assertMarkdownSanitizerDiagnostics('lr-markdown');

  it("renders trusted HTML without fallback when dompurify is unavailable", async () => {
    const el = (await fixture(
      html`<lr-markdown content="**bold**"></lr-markdown>`
    )) as LyraMarkdown;
    el.htmlMode = "trusted";
    type Internals = {
      deps?: { marked: unknown; DOMPurify: unknown };
      renderMarkdown(): void;
    };
    await waitUntil(() => (el as unknown as Internals).deps !== undefined);
    const internals = el as unknown as Internals;

    let fired = false;
    el.addEventListener("lr-render-error", () => (fired = true));
    internals.deps = { marked: internals.deps!.marked, DOMPurify: undefined };
    internals.renderMarkdown();
    await el.updateComplete;

    expect(fired).to.be.false;
    expect(
      el
        .shadowRoot!.querySelector('[part="content"]')!
        .hasAttribute("data-fallback")
    ).to.be.false;
    expect(el.shadowRoot!.querySelector("strong") != null).to.equal(true);
  });

  it("falls back and fires lr-render-error with the actual caught error when marked itself throws while parsing", async () => {
    const el = (await fixture(
      html`<lr-markdown content="whatever"></lr-markdown>`
    )) as LyraMarkdown;
    type Internals = {
      deps?: { marked: unknown; DOMPurify: unknown };
      renderMarkdown(): void;
    };
    await waitUntil(() => (el as unknown as Internals).deps !== undefined);
    const internals = el as unknown as Internals;

    const boom = new Error("parse boom");
    class ThrowingMarked {
      use(): this {
        return this;
      }
      parse(): never {
        throw boom;
      }
    }
    internals.deps = {
      marked: { Marked: ThrowingMarked },
      DOMPurify: internals.deps!.DOMPurify,
    };

    const listener = oneEvent(el, "lr-render-error");
    internals.renderMarkdown();
    const { detail } = await listener;
    expect(detail.error).to.equal(boom);
  });
});

describe("paragraph/list/inline-code parts", () => {
  it('adds part="paragraph" to rendered <p>', async () => {
    const el = (await fixture(
      html`<lr-markdown content="Hello world"></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]'),
      "never rendered",
      { timeout: 4000 }
    );
    expect(
      el.shadowRoot!.querySelector('[part="paragraph"]')!.textContent
    ).to.equal("Hello world");
  });

  it('adds part="list" to a rendered <ul> and <ol>', async () => {
    const el = (await fixture(
      html`<lr-markdown content=${"- a\n- b"}></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="list"]'),
      "never rendered",
      { timeout: 4000 }
    );
    expect(el.shadowRoot!.querySelector('[part="list"]')!.tagName).to.equal(
      "UL"
    );

    el.content = "1. a\n2. b";
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="list"]')?.tagName === "OL",
      "never rendered",
      {
        timeout: 4000,
      }
    );
    expect(el.shadowRoot!.querySelector('[part="list"]')!.hasAttribute("start"))
      .to.be.false;

    el.content = "5. a\n6. b";
    await el.updateComplete;
    await waitUntil(
      () =>
        el.shadowRoot!.querySelector('[part="list"]')?.getAttribute("start") ===
        "5",
      "never rendered",
      { timeout: 4000 }
    );
  });

  it('adds part="inline-code" to a bare inline codespan, but not to a fenced code block\'s <code>', async () => {
    const el = (await fixture(
      html`<lr-markdown
        content=${"some `inline` and:\n\n```\nfenced\n```"}
      ></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="inline-code"]'),
      "never rendered",
      { timeout: 4000 }
    );
    expect(
      el.shadowRoot!.querySelector('[part="inline-code"]')!.textContent
    ).to.equal("inline");
    const fencedCode = el.shadowRoot!.querySelector(
      '[part="code-block"] code'
    )!;
    expect(fencedCode.hasAttribute("part")).to.be.false;
  });

  it("escapes HTML in an inline codespan the same way the default renderer would", async () => {
    const el = (await fixture(
      html`<lr-markdown content=${"`<script>`"}></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="inline-code"]'),
      "never rendered",
      { timeout: 4000 }
    );
    expect(
      el.shadowRoot!.querySelector('[part="inline-code"]')!.textContent
    ).to.equal("<script>");
    expect(el.shadowRoot!.querySelector("script") == null).to.equal(true);
  });
});

describe("inline code / code-block theming hooks", () => {
  // Renders both surfaces from one document, mirroring the "paragraph/list/inline-code parts"
  // describe block's own proven-working dual-surface fixture above.
  const dualContent = "some `inline` and:\n\n```\nfenced\n```";

  it("falls back to the ambient --lr-color-brand-quiet for both surfaces when --lr-markdown-code-bg is unset", async () => {
    const el = (await fixture(
      html`<lr-markdown data-lr-theme-scope
        style="--lr-theme-color-brand-fill-quiet: rgb(1, 2, 3);"
        content=${dualContent}
      ></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () =>
        el.shadowRoot!.querySelector('[part="inline-code"]') &&
        el.shadowRoot!.querySelector('[part="code-block"]'),
      "never rendered",
      { timeout: 4000 }
    );
    const inlineCode = el.shadowRoot!.querySelector(
      '[part="inline-code"]'
    ) as HTMLElement;
    const codeBlock = el.shadowRoot!.querySelector(
      '[part="code-block"]'
    ) as HTMLElement;
    expect(getComputedStyle(inlineCode).backgroundColor).to.equal(
      "rgb(1, 2, 3)"
    );
    expect(getComputedStyle(codeBlock).backgroundColor).to.equal(
      "rgb(1, 2, 3)"
    );
  });

  it("themes --lr-markdown-code-bg independently of the shared brand-quiet token, for both surfaces", async () => {
    const el = (await fixture(
      html`<lr-markdown
        style="--lr-color-brand-quiet: rgb(1, 2, 3); --lr-markdown-code-bg: rgb(4, 5, 6);"
        content=${dualContent}
      ></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () =>
        el.shadowRoot!.querySelector('[part="inline-code"]') &&
        el.shadowRoot!.querySelector('[part="code-block"]'),
      "never rendered",
      { timeout: 4000 }
    );
    const inlineCode = el.shadowRoot!.querySelector(
      '[part="inline-code"]'
    ) as HTMLElement;
    const codeBlock = el.shadowRoot!.querySelector(
      '[part="code-block"]'
    ) as HTMLElement;
    expect(getComputedStyle(inlineCode).backgroundColor).to.equal(
      "rgb(4, 5, 6)"
    );
    expect(getComputedStyle(codeBlock).backgroundColor).to.equal(
      "rgb(4, 5, 6)"
    );
  });

  it("themes inline code padding/radius via dedicated hooks, unset falling back to today's exact values", async () => {
    const el = (await fixture(
      html`<lr-markdown content=${dualContent}></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="inline-code"]'),
      "never rendered",
      { timeout: 4000 }
    );
    const inlineCode = el.shadowRoot!.querySelector(
      '[part="inline-code"]'
    ) as HTMLElement;
    const defaultPaddingBlock = getComputedStyle(inlineCode).paddingBlockStart;
    const defaultPaddingInline =
      getComputedStyle(inlineCode).paddingInlineStart;
    const defaultRadius = getComputedStyle(inlineCode).borderRadius;

    el.style.setProperty("--lr-markdown-code-padding", "3px 9px");
    el.style.setProperty("--lr-markdown-code-radius", "11px");
    await waitUntil(
      () => getComputedStyle(inlineCode).borderRadius === "11px",
      "the inline code radius hook never applied"
    );
    expect(getComputedStyle(inlineCode).paddingBlockStart).to.equal("3px");
    expect(getComputedStyle(inlineCode).paddingInlineStart).to.equal("9px");

    el.style.removeProperty("--lr-markdown-code-padding");
    el.style.removeProperty("--lr-markdown-code-radius");
    await waitUntil(
      () => getComputedStyle(inlineCode).borderRadius === defaultRadius,
      "the inline code radius hook never reverted to its documented default"
    );
    expect(getComputedStyle(inlineCode).paddingBlockStart).to.equal(
      defaultPaddingBlock
    );
    expect(getComputedStyle(inlineCode).paddingInlineStart).to.equal(
      defaultPaddingInline
    );
  });

  it("themes the fenced code-block padding/radius via dedicated hooks, unset falling back to today's exact values", async () => {
    const el = (await fixture(
      html`<lr-markdown content=${dualContent}></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="code-block"]'),
      "never rendered",
      { timeout: 4000 }
    );
    const codeBlock = el.shadowRoot!.querySelector(
      '[part="code-block"]'
    ) as HTMLElement;
    const defaultPaddingBlock = getComputedStyle(codeBlock).paddingBlockStart;
    const defaultPaddingInline =
      getComputedStyle(codeBlock).paddingInlineStart;
    const defaultRadius = getComputedStyle(codeBlock).borderRadius;

    el.style.setProperty("--lr-markdown-code-block-padding", "4px 12px");
    el.style.setProperty("--lr-markdown-code-block-radius", "13px");
    await waitUntil(
      () => getComputedStyle(codeBlock).borderRadius === "13px",
      "the code-block radius hook never applied"
    );
    expect(getComputedStyle(codeBlock).paddingBlockStart).to.equal("4px");
    expect(getComputedStyle(codeBlock).paddingInlineStart).to.equal("12px");

    el.style.removeProperty("--lr-markdown-code-block-padding");
    el.style.removeProperty("--lr-markdown-code-block-radius");
    await waitUntil(
      () => getComputedStyle(codeBlock).borderRadius === defaultRadius,
      "the code-block radius hook never reverted to its documented default"
    );
    expect(getComputedStyle(codeBlock).paddingBlockStart).to.equal(
      defaultPaddingBlock
    );
    expect(getComputedStyle(codeBlock).paddingInlineStart).to.equal(
      defaultPaddingInline
    );
  });
});

describe("table header theming hook", () => {
  const tableContent = "| a | b |\n| --- | --- |\n| 1 | 2 |\n";

  it("falls back to the ambient --lr-color-brand-quiet for the table header background when --lr-markdown-table-header-bg is unset", async () => {
    const el = (await fixture(
      html`<lr-markdown data-lr-theme-scope
        style="--lr-theme-color-brand-fill-quiet: rgb(1, 2, 3);"
        content=${tableContent}
      ></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="table"] th') !== null,
      "never rendered",
      { timeout: 4000 }
    );
    const th = el.shadowRoot!.querySelector('[part="table"] th') as HTMLElement;
    expect(getComputedStyle(th).backgroundColor).to.equal("rgb(1, 2, 3)");
  });

  it("themes --lr-markdown-table-header-bg independently of the shared brand-quiet token", async () => {
    const el = (await fixture(
      html`<lr-markdown
        style="--lr-color-brand-quiet: rgb(1, 2, 3); --lr-markdown-table-header-bg: rgb(4, 5, 6);"
        content=${tableContent}
      ></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="table"] th') !== null,
      "never rendered",
      { timeout: 4000 }
    );
    const th = el.shadowRoot!.querySelector('[part="table"] th') as HTMLElement;
    expect(getComputedStyle(th).backgroundColor).to.equal("rgb(4, 5, 6)");
  });
});

describe("syntax-highlighting cache plumbing (no async loading yet)", () => {
  type Internals = {
    highlightCache: Map<string, string>; setCachedHighlight(key: string, html: string): void; getCachedHighlight(key: string): string | undefined;
  };
  function internalsOf(el: LyraMarkdown): Internals {
    return el as unknown as Internals;
  }

  it("defaults withoutSyntaxHighlighting to false and languages to undefined", async () => {
    const el = (await fixture(
      html`<lr-markdown></lr-markdown>`
    )) as LyraMarkdown;
    expect(el.withoutSyntaxHighlighting).to.be.false;
    expect(el.languages).to.equal(undefined);
  });

  it("renders a fenced code block plain while its enabled highlight is pending", async () => {
    const el = (await fixture(
      html`<lr-markdown></lr-markdown>`
    )) as LyraMarkdown;
    const code = "const pendingCacheFixtureValue = 17;\n";
    const key = markdownHighlightKey("ts", code);
    expect(internalsOf(el).getCachedHighlight(key)).to.equal(undefined);
    const internal = el as unknown as {
      tokenizePendingHighlight(): Promise<string | null | undefined>;
    };
    const originalTokenize = internal.tokenizePendingHighlight;
    let release!: (value: undefined) => void;
    const pending = new Promise<undefined>((resolve) => { release = resolve; });
    let tokenizeCalls = 0;
    internal.tokenizePendingHighlight = () => {
      tokenizeCalls += 1;
      return pending;
    };
    try {
      el.content = "```ts\n" + code + "```";
      await el.updateComplete;
      const pre = el.shadowRoot!.querySelector('[part="code-block"]') as HTMLElement;
      expect(el.withoutSyntaxHighlighting).to.equal(false);
      expect(tokenizeCalls).to.equal(1);
      expect(internalsOf(el).getCachedHighlight(key)).to.equal(undefined);
      expect(pre != null).to.equal(true);
      expect(pre.querySelectorAll("span").length).to.equal(0);
      expect(pre.querySelector("code")!.className).to.equal("language-ts");
      expect(pre.querySelector("code")!.textContent).to.equal(code);
    } finally {
      el.remove();
      release(undefined);
      internal.tokenizePendingHighlight = originalTokenize;
    }
  });

  it("uses a pre-populated cache entry on render, keyed by lang+code", async () => {
    const el = (await fixture(
      html`<lr-markdown></lr-markdown>`
    )) as LyraMarkdown;
    internalsOf(el).setCachedHighlight(
      markdownHighlightKey("ts", "const x = 1;\n"),
      '<pre part="code-block"><code class="language-ts"><span>FAKE HIGHLIGHTED</span></code></pre>\n'
    );
    el.content = "```ts\nconst x = 1;\n```";
    await el.updateComplete;
    const pre = el.shadowRoot!.querySelector(
      '[part="code-block"]'
    ) as HTMLElement;
    expect(pre.querySelector("span")!.textContent).to.equal("FAKE HIGHLIGHTED");
  });

  it("retains only Shiki palette declarations in tokenized cache output", () => {
    const highlighted = tokenizeMarkdownHighlight(
      {
        codeToHtml: () =>
          '<pre style="background-color:#ffffff;position:fixed"><code><span style="color:#24292f;--shiki-dark:#e6edf3;background:url(https://example.test/track)">x</span></code></pre>',
      } as never,
      { key: "ts\nx\n", lang: "ts", code: "x\n" }
    );

    expect(highlighted).to.include('data-lr-shiki-light-bg="#ffffff"');
    expect(highlighted).to.include('data-lr-shiki-light="#24292f"');
    expect(highlighted).to.include('data-lr-shiki-dark="#e6edf3"');
    expect(highlighted).to.not.include("position:fixed");
    expect(highlighted).to.not.include("background:url");
    expect(highlighted).to.not.include(" style=");
  });

  it("never consults or benefits from the cache while without-syntax-highlighting is set, even if pre-populated", async () => {
    const el = (await fixture(
      html`<lr-markdown></lr-markdown>`
    )) as LyraMarkdown;
    el.withoutSyntaxHighlighting = true;
    internalsOf(el).setCachedHighlight(
      markdownHighlightKey("ts", "const x = 1;\n"),
      '<pre part="code-block"><code class="language-ts"><span>FAKE HIGHLIGHTED</span></code></pre>\n'
    );
    el.content = "```ts\nconst x = 1;\n```";
    await el.updateComplete;
    const pre = el.shadowRoot!.querySelector(
      '[part="code-block"]'
    ) as HTMLElement;
    expect(pre.querySelectorAll("span").length).to.equal(0);
  });

  it("never consults the cache while streaming as plain text, even if pre-populated", async () => {
    const el = (await fixture(
      html`<lr-markdown streaming streaming-render="plain"></lr-markdown>`
    )) as LyraMarkdown;
    internalsOf(el).setCachedHighlight(
      markdownHighlightKey("ts", "const x = 1;\n"),
      '<pre part="code-block"><code class="language-ts"><span>FAKE HIGHLIGHTED</span></code></pre>\n'
    );
    el.content = "```ts\nconst x = 1;\n```";
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="code-block"]') === null).to.be
      .true;
    expect(
      el.shadowRoot!.querySelector('[part="content"]')!.textContent
    ).to.contain("```ts");
  });

  it("skips the cache for a fenced block with no language tag, even with highlighting on", async () => {
    const el = (await fixture(
      html`<lr-markdown></lr-markdown>`
    )) as LyraMarkdown;
    el.content = "```\nplain text\n```";
    await el.updateComplete;
    const pre = el.shadowRoot!.querySelector(
      '[part="code-block"]'
    ) as HTMLElement;
    expect(pre.querySelector("code")!.className).to.equal("");
    expect(pre.querySelector("code")!.textContent).to.equal("plain text\n");
  });

  it("overwrites (refreshes) an existing cache entry instead of duplicating it", async () => {
    const el = (await fixture(
      html`<lr-markdown></lr-markdown>`
    )) as LyraMarkdown;
    type SetInternals = Internals & {
      setCachedHighlight(key: string, html: string): void;
    };
    const internals = el as unknown as SetInternals;
    internals.setCachedHighlight("k1", "first");
    internals.setCachedHighlight("k1", "second");
    expect(internals.getCachedHighlight("k1")).to.equal("second");
    expect(internals.highlightCache.size).to.be.at.most(100);
  });

  it("evicts the oldest entry once the cache exceeds its 100-entry bound", async () => {
    const el = (await fixture(
      html`<lr-markdown></lr-markdown>`
    )) as LyraMarkdown;
    type SetInternals = Internals & {
      setCachedHighlight(key: string, html: string): void;
    };
    const internals = el as unknown as SetInternals;
    for (let i = 0; i < 100; i++)
      internals.setCachedHighlight(`k${i}`, `v${i}`);
    expect(internals.highlightCache.size).to.equal(100);
    internals.setCachedHighlight("k100", "v100");
    expect(
      (internals.getCachedHighlight("k0") !== undefined),
      "oldest entry should have been evicted"
    ).to.be.false;
    expect(internals.highlightCache.size).to.equal(100);
  });
});

describe("shiki highlighting (real peer)", () => {
  it("renders plain on first paint, then upgrades to highlighted output once shiki resolves", async function () {
    // This is the first real (unmocked) shiki cold load in this file -- the full `shiki` package
    // import plus its typescript grammar. Mirrors code-block.test.ts's own first real-peer test,
    // which documents the same 8-way default @web/test-runner concurrency + WASM+grammar load
    // occasionally taking tens of seconds under the complete 300+ file run; bumping this one test's
    // own budget (rather than the shared config) keeps every later test in this describe fast, since
    // `loadShikiHighlighter()`'s module-level singleton is warm for the rest of the suite afterward.
    this.timeout(60_000);
    const el = (await fixture(
      html`<lr-markdown></lr-markdown>`
    )) as LyraMarkdown;
    el.content = "```ts\nconst x = 1;\n```";
    await el.updateComplete;
    const preBefore = el.shadowRoot!.querySelector(
      '[part="code-block"]'
    ) as HTMLElement;
    expect(preBefore.querySelector("span") == null).to.equal(true);

    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="code-block"] span') !== null,
      "never highlighted",
      {
        timeout: 45_000,
      }
    );
    const pre = el.shadowRoot!.querySelector(
      '[part="code-block"]'
    ) as HTMLElement;
    expect(pre.getAttribute("part")).to.equal("code-block");
    expect(pre.querySelector("code")!.className).to.include("language-ts");
    expect(
      [...pre.querySelectorAll<HTMLElement>("span")].some(
        (span) =>
          span.style.color !== "" ||
          span.style.getPropertyValue("--shiki-dark") !== ""
      )
    ).to.equal(true);
    // The highlighted code text (ignoring markup) still matches the source exactly.
    expect(pre.textContent).to.include("const x = 1;");
  });

  it("does not highlight while streaming is true, and highlights once streaming flips to false", async () => {
    const el = (await fixture(
      html`<lr-markdown streaming></lr-markdown>`
    )) as LyraMarkdown;
    el.content = "```ts\nconst x = 1;\n```";
    await el.updateComplete;
    // wait-reason: asserts no highlighting starts while streaming
    await aTimeout(300); // long enough that a wrongly-kicked-off highlight would have resolved
    expect(el.shadowRoot!.querySelector('[part="code-block"] span') == null).to
      .be.true;

    el.streaming = false;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="code-block"] span') !== null,
      "never highlighted after streaming ended",
      { timeout: 8000 }
    );
  });

  it("highlights two distinct fenced blocks in the same document, each with its own language", async () => {
    const el = (await fixture(
      html`<lr-markdown></lr-markdown>`
    )) as LyraMarkdown;
    el.content = "```ts\nconst x = 1;\n```\n\n```python\nx = 1\n```";
    await el.updateComplete;
    await waitUntil(
      () =>
        el.shadowRoot!.querySelectorAll('[part="code-block"] span').length > 0,
      "never highlighted",
      {
        timeout: 8000,
      }
    );
    const blocks = [
      ...el.shadowRoot!.querySelectorAll('[part="code-block"]'),
    ] as HTMLElement[];
    expect(blocks.length).to.equal(2);
    expect(blocks[0]!.querySelector("code")!.className).to.include(
      "language-ts"
    );
    expect(blocks[1]!.querySelector("code")!.className).to.include(
      "language-python"
    );
  });

  it("does not block or delay a valid language when another fenced block has an unrecognized one", async () => {
    const el = (await fixture(
      html`<lr-markdown></lr-markdown>`
    )) as LyraMarkdown;
    el.content =
      "```ts\nconst x = 1;\n```\n\n```not-a-real-language-xyz\nhello\n```";
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="code-block"] span') !== null,
      "the valid-language block never highlighted",
      { timeout: 8000 }
    );
    const blocks = [
      ...el.shadowRoot!.querySelectorAll('[part="code-block"]'),
    ] as HTMLElement[];
    expect(blocks[0]!.querySelector("span") != null).to.equal(true); // ts: highlighted
    expect(blocks[1]!.querySelector("span") == null).to.equal(true); // unrecognized: stays plain
    expect(blocks[1]!.querySelector("code")!.textContent).to.equal("hello\n");
  });

  it("discards a stale in-flight highlight superseded by a newer content change (highlightToken guard)", async () => {
    type Internals = { highlightToken: number };
    const el = (await fixture(
      html`<lr-markdown></lr-markdown>`
    )) as LyraMarkdown;
    el.content = "```ts\nconst x = 1;\n```";
    await el.updateComplete;
    const tokenAfterFirst = (el as unknown as Internals).highlightToken;
    el.content = "```ts\nconst x = 2;\n```";
    await el.updateComplete;
    expect((el as unknown as Internals).highlightToken).to.be.greaterThan(
      tokenAfterFirst
    );

    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="code-block"] span') !== null,
      "never highlighted",
      {
        timeout: 8000,
      }
    );
    // The final, current content is what ends up highlighted -- not the superseded first value.
    expect(
      el.shadowRoot!.querySelector('[part="code-block"]')!.textContent
    ).to.include("const x = 2;");
  });

  it("does not highlight while without-syntax-highlighting is set, even after waiting", async () => {
    const el = (await fixture(
      html`<lr-markdown></lr-markdown>`
    )) as LyraMarkdown;
    el.withoutSyntaxHighlighting = true;
    el.content = "```ts\nconst x = 1;\n```";
    await el.updateComplete;
    // wait-reason: asserts no highlighting appears when syntax highlighting is disabled
    await aTimeout(500);
    expect(el.shadowRoot!.querySelector('[part="code-block"] span') == null).to
      .be.true;
  });

  it("is accessible once a fenced code block has been highlighted", async () => {
    const el = (await fixture(
      html`<lr-markdown></lr-markdown>`
    )) as LyraMarkdown;
    el.content = "```ts\nconst x = 1;\n```";
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="code-block"] span') !== null,
      "never highlighted",
      {
        timeout: 8000,
      }
    );
    await expect(el).to.be.accessible();
  });

  it("markdownCodeTransformer.code() wraps an existing array class list, and a lone non-array class value, in the language class -- captured from a real shiki codeToHtml call", async () => {
    // markdownCodeTransformer() (the shiki `transformers` hook that stamps `language-${lang}` onto
    // the rendered <code>) is module-private, so it can't be imported directly -- instead this
    // temporarily wraps the shared, already-warm loadShikiHighlighter() singleton's own codeToHtml()
    // to capture the exact transformer object markdown.class.ts passes it, then exercises both branches of
    // its class-normalization ternary directly with synthetic hast nodes. Mirrors code-block.test.ts's
    // own "the patch must be undone afterward" convention for monkey-patching this shared singleton.
    const { loadShikiHighlighter } = await import(
      "../../../internal/shiki/full.js"
    );
    const hl = await loadShikiHighlighter();
    if (!hl) return; // shiki peer not installed in this environment -- covered elsewhere
    const originalCodeToHtml = hl.codeToHtml;
    let captured:
      | { code(node: { properties: { class?: unknown } }): void }
      | undefined;
    try {
      hl.codeToHtml = (
        code: string,
        opts: { transformers: Array<{ code(node: unknown): void }> }
      ) => {
        captured = opts.transformers[0];
        return originalCodeToHtml(code, opts);
      };
      const el = (await fixture(
        html`<lr-markdown></lr-markdown>`
      )) as LyraMarkdown;
      el.content = "```ts\nconst transformerProbe = 1;\n```";
      await el.updateComplete;
      await waitUntil(() => captured !== undefined);
    } finally {
      hl.codeToHtml = originalCodeToHtml;
    }

    const arrayNode = { properties: { class: ["existing"] as unknown[] } };
    captured!.code(arrayNode);
    expect(arrayNode.properties.class).to.deep.equal([
      "existing",
      "language-ts",
    ]);

    const stringNode = { properties: { class: "existing" as unknown } };
    captured!.code(stringNode);
    expect(stringNode.properties.class).to.deep.equal([
      "existing",
      "language-ts",
    ]);
  });

  it("re-highlights a successfully highlighted block after the shared cache evicts it", async function () {
    this.timeout(60_000);
    const code = "const evictedHighlightProbe = 1;\n";
    const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
    el.content = "```ts\n" + code + "```";
    const highlighted = () => el.shadowRoot!.querySelector('[part="code-block"] span') !== null;
    await waitUntil(highlighted, "never highlighted", { timeout: 45_000 });
    type Internals = { failedHighlightKeys: Set<string>; highlightCache: Map<string, string> };
    const internals = el as unknown as Internals;
    const key = markdownHighlightKey("ts", code);
    expect(internals.failedHighlightKeys.has(key)).to.equal(false);
    for (const entry of [...internals.highlightCache.keys()]) if (entry.includes(key)) internals.highlightCache.delete(entry);
    el.content = "Intro\n\n```ts\n" + code + "```";
    await el.updateComplete;
    await waitUntil(highlighted, "an evicted success stayed plain", { timeout: 10_000 });
  });

  it("marks a fenced block as permanently failed (no cache entry, plain fallback) when codeToHtml throws mid-tokenization", async () => {
    const { loadShikiHighlighter } = await import(
      "../../../internal/shiki/full.js"
    );
    const hl = await loadShikiHighlighter();
    if (!hl) return; // shiki peer not installed in this environment -- covered elsewhere
    const originalCodeToHtml = hl.codeToHtml;
    try {
      hl.codeToHtml = () => {
        throw new Error("malformed grammar");
      };
      const el = (await fixture(
        html`<lr-markdown></lr-markdown>`
      )) as LyraMarkdown;
      el.content = "```ts\nconst throwingTokenizerProbe = 1;\n```";
      await el.updateComplete;
      // wait-reason: asserts a failed highlight is never cached into view
      await aTimeout(300); // long enough that a wrongly-cached highlight would have appeared
      expect(el.shadowRoot!.querySelector('[part="code-block"] span') == null)
        .to.be.true;
      expect(
        el.shadowRoot!.querySelector('[part="code-block"] code')!.textContent
      ).to.equal("const throwingTokenizerProbe = 1;\n");
      type Internals = { failedHighlightKeys: Set<string> };
      expect(
        (el as unknown as Internals).failedHighlightKeys.has(
          markdownHighlightKey("ts", "const throwingTokenizerProbe = 1;\n")
        )
      ).to.be.true;
    } finally {
      hl.codeToHtml = originalCodeToHtml;
    }
  });

  it("does not leave an unhandled rejection when a highlighter's getLoadedLanguages() call throws, and still shows a sibling block's highlighted output (highlightPending()'s missing catch)", async () => {
    const { loadShikiHighlighter } = await import(
      "../../../internal/shiki/full.js"
    );
    const hl = await loadShikiHighlighter();
    if (!hl) return; // shiki peer not installed in this environment -- covered elsewhere
    const originalGetLoadedLanguages = hl.getLoadedLanguages;
    let caught: unknown;
    const onUnhandled = (e: PromiseRejectionEvent) => (caught = e.reason);
    window.addEventListener("unhandledrejection", onUnhandled);
    try {
      hl.getLoadedLanguages = () => {
        throw new Error("spoofed shiki peer: getLoadedLanguages is broken");
      };
      const el = (await fixture(
        html`<lr-markdown></lr-markdown>`
      )) as LyraMarkdown;
      // Two fenced blocks sharing the one patched singleton: a real, already-warm "ts" grammar
      // (which should still end up highlighted) alongside a language no shiki grammar table ever
      // recognizes (which should permanently fall back to plain text, same as any other
      // unsupported language) -- both go through the same broken getLoadedLanguages() call.
      el.content =
        "```ts\nconst x = 1;\n```\n\n```not-a-real-language-markdown-getloadedlanguages-test\nhello\n```";
      await el.updateComplete;
      // Long enough for the fire-and-forget highlightPending() to have rejected, if it were going
      // to -- matches flag.test.ts's own unhandledrejection-detection margin.
      // wait-reason: absence window for a fire-and-forget rejection to surface as unhandledrejection
      await aTimeout(100);
      expect(
        caught,
        "no unhandledrejection event should have fired"
      ).to.be.undefined;

      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="code-block"] span') !== null,
        "the ts sibling block must still get highlighted even though the other block's tokenization failed",
        { timeout: 8000 }
      );
      const blocks = [
        ...el.shadowRoot!.querySelectorAll('[part="code-block"]'),
      ] as HTMLElement[];
      expect(blocks.length).to.equal(2);
      expect(
        blocks[0]!.querySelector("span") != null,
        "a sibling block's successful highlight must still reach the DOM -- proves the trailing renderMarkdown() after highlightPending() still ran"
      ).to.be.true;
      expect(
        blocks[1]!.querySelector("span") == null,
        "the unrecognized language keeps its plain-text fallback, same as any other unsupported language"
      ).to.be.true;
    } finally {
      window.removeEventListener("unhandledrejection", onUnhandled);
      hl.getLoadedLanguages = originalGetLoadedLanguages;
    }
  });
});

describe("languages (fine-grained shiki opt-in) — markdown", () => {
  it("highlights a language covered by `languages` via the fine-grained core highlighter", async function () {
    // A distinct cold load from the describe above -- shiki/core + the oniguruma WASM engine,
    // never warmed by loadShikiHighlighter()'s own singleton. Same rationale as that describe's
    // this.timeout(20_000) override.
    this.timeout(20_000);
    const bashLang = await import("shiki/langs/bash.mjs").catch(() => null);
    if (!bashLang) return; // shiki not installed in this environment -- covered elsewhere
    const el = (await fixture(
      html`<lr-markdown></lr-markdown>`
    )) as LyraMarkdown;
    el.languages = { bash: bashLang.default };
    el.content = "```bash\necho hi\n```";
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="code-block"] span') !== null,
      "never highlighted via languages",
      { timeout: 8000 }
    );
    expect(
      el.shadowRoot!.querySelector('[part="code-block"] code')!.className
    ).to.include("language-bash");
  });
});

assertMarkdownTemplateWhitespace('lr-markdown');
