import { fixture, expect, html, waitUntil, oneEvent, fixtureSync, aTimeout } from '@open-wc/testing';
import '../../lr-markdown-core.js';
import '../../lr-markdown.js';
import { preloadMarkdown as preloadMarkdownCore } from '../../lr-markdown-core.js';
import type { LyraMarkdownCore } from '../../lr-markdown-core.js';
import { LyraMarkdownCore as LyraMarkdownCoreClass } from './markdown-core.class.js';
import { loadMarkdownDeps } from './markdown-loader.js';
import { loadShikiHighlighterCore, type ShikiLanguageInput } from '../../../internal/shiki/core.js';
import { assertMarkdownTemplateWhitespace } from '../../../../test/contracts/markdown-template-whitespace.js';
import { normalizeMarkdownLeadingTabs } from './markdown-shared.js';

describe("lr-markdown-core", () => {
  it("renders sanitized GFM content (heading/bold/link/blockquote/table) identically to lr-markdown", async () => {
    const content = `# Heading

Some **bold** text with a [link](https://example.com/docs).

> A quote worth reading.

| a | b |
| --- | --- |
| 1 | 2 |
`;
    const el = (await fixture(
      html`<lr-markdown-core .content=${content}></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await el.updateComplete;
    const root = el.shadowRoot!;
    // The very first paint is always the plain-text fallback until the async marked/dompurify
    // load resolves (see the class doc) -- wait for the real rendered output before asserting.
    await waitUntil(() => root.querySelector('[part="table"]') !== null);
    expect(root.querySelector('[part="heading"]')!.textContent).to.equal(
      "Heading"
    );
    expect(root.querySelector("strong") != null).to.equal(true);
    expect(root.querySelector('[part="link"]')!.getAttribute("href")).to.equal(
      "https://example.com/docs"
    );
    expect(root.querySelector('[part="blockquote"]')).to.exist;
    expect(root.querySelector('[part="table"]')).to.exist;
  });

  describe("lr-content-settled", () => {
    it("fires a composed, bubbling, null-detail event once a fresh parse reaches [part='content']", async () => {
      const el = (await fixture(html`<lr-markdown-core></lr-markdown-core>`)) as LyraMarkdownCore;
      const pending = oneEvent(el, "lr-content-settled");
      el.content = "Hello **world**";
      const event = (await pending) as CustomEvent<null>;
      expect(event.detail).to.equal(null);
      expect(event.bubbles).to.be.true;
      expect(event.composed).to.be.true;
      await waitUntil(
        () => !el.shadowRoot!.querySelector('[part="content"]')!.hasAttribute("data-fallback")
      );
    });

    it("fires on the very first update too, via fixtureSync()'s pre-first-update listener attach window", async () => {
      const el = fixtureSync(
        html`<lr-markdown-core content="hi"></lr-markdown-core>`
      ) as LyraMarkdownCore;
      const pending = oneEvent(el, "lr-content-settled");
      const event = (await pending) as CustomEvent<null>;
      expect(event.detail).to.equal(null);
    });

    it("fires again once streaming ends and the deferred parse actually renders", async () => {
      const el = (await fixture(
        html`<lr-markdown-core streaming content="partial **markdown"></lr-markdown-core>`
      )) as LyraMarkdownCore;
      await el.updateComplete;
      const pending = oneEvent(el, "lr-content-settled");
      el.streaming = false;
      await pending;
      await waitUntil(
        () => !el.shadowRoot!.querySelector('[part="content"]')!.hasAttribute("data-fallback")
      );
    });

    it("does not fire when a re-render leaves rendered content unchanged", async () => {
      const el = (await fixture(
        html`<lr-markdown-core content="stable text"></lr-markdown-core>`
      )) as LyraMarkdownCore;
      await waitUntil(
        () => !el.shadowRoot!.querySelector('[part="content"]')!.hasAttribute("data-fallback")
      );
      let count = 0;
      el.addEventListener("lr-content-settled", () => {
        count += 1;
      });
      el.requestUpdate();
      await el.updateComplete;
      expect(count).to.equal(0);
    });
  });

  for (const htmlMode of ["sanitize", "escape", "trusted"] as const) {
    it(`gives each disabled GFM task checkbox its own primary inline-text label in ${htmlMode} mode`, async () => {
      const el = (await fixture(
        html`<lr-markdown-core
          .htmlMode=${htmlMode}
          .content=${`- [x] **Own "primary"** [linked text](/docs/link) and \`code\`
  - [ ] Nested task text`}
        ></lr-markdown-core>`
      )) as LyraMarkdownCore;
      await waitUntil(
        () =>
          el.shadowRoot!.querySelectorAll('input[type="checkbox"]').length === 2
      );

      const checkboxes = el.shadowRoot!.querySelectorAll<HTMLInputElement>(
        'input[type="checkbox"]'
      );
      const outer = checkboxes[0]!;
      const nested = checkboxes[1]!;
      expect(outer.disabled).to.be.true;
      expect(outer.checked).to.be.true;
      expect(outer.getAttribute("aria-label")).to.equal(
        'Own "primary" linked text and code'
      );
      expect(outer.hasAttribute("primary")).to.be.false;
      expect(outer.getAttribute("aria-label")).to.not.contain("Nested task text");
      expect(nested.disabled).to.be.true;
      expect(nested.checked).to.be.false;
      expect(nested.getAttribute("aria-label")).to.equal("Nested task text");
    });
  }

  it("matches lr-markdown leading-tab parsing and reparses when tab-size changes", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        .content=${"Intro\n\n\tIndented line"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    expect(el.tabSize).to.equal(4);
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="code-block"]').length === 1
    );

    el.tabSize = 2;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="code-block"]').length === 0
    );
    expect(
      el.shadowRoot!.querySelectorAll('[part="paragraph"]').length
    ).to.equal(2);
    expect(
      el.shadowRoot!.querySelector('[part="content"]')!.textContent
    ).to.contain("Indented line");
  });

  it("guards a non-finite tab-size with the shared documented width of four", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        tab-size="Infinity"
        .content=${"\tIndented line"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    expect(el.tabSize).to.equal(Infinity);
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="code-block"]').length === 1
    );
  });

  it("exposes an instance-owned configurable marked parser and public refresh contract", async () => {
    const first = (await fixture(
      html`<lr-markdown-core content="Initial"></lr-markdown-core>`
    )) as LyraMarkdownCore;
    const second = (await fixture(
      html`<lr-markdown-core content="Initial"></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () =>
        first.shadowRoot!.querySelectorAll('[part="paragraph"]').length === 1 &&
        second.shadowRoot!.querySelectorAll('[part="paragraph"]').length === 1
    );

    expect("marked" in first).to.be.true;
    await waitUntil(
      () => first.marked !== undefined && second.marked !== undefined
    );
    expect(first.marked === second.marked).to.be.false;

    const parser = first.marked!;
    const originalDefaults = parser.defaults;
    try {
      parser.use({
        hooks: {
          preprocess(source: string) {
            return source.replace(
              "CORE_CONFIGURED_TOKEN",
              "**configured core parser**"
            );
          },
        },
      });
      second.content = "CORE_CONFIGURED_TOKEN";
      await second.updateComplete;
      first.content = "CORE_CONFIGURED_TOKEN";
      expect(first.renderMarkdown()).to.equal(undefined);
      await first.updateComplete;
      await waitUntil(
        () => first.shadowRoot!.querySelectorAll("strong").length === 1
      );
      expect(first.shadowRoot!.querySelector("strong")!.textContent).to.equal(
        "configured core parser"
      );
      expect(second.shadowRoot!.querySelector("strong") === null).to.be.true;
    } finally {
      Reflect.set(parser, 'defaults', originalDefaults);
    }
  });

  it("exports the shared preloader and implements static getMarked()/updateAll()", async () => {
    expect(preloadMarkdownCore).to.equal(loadMarkdownDeps);
    await preloadMarkdownCore();
    const first = (await fixture(
      html`<lr-markdown-core content="GLOBAL_CORE"></lr-markdown-core>`
    )) as LyraMarkdownCore;
    const second = (await fixture(
      html`<lr-markdown-core content="GLOBAL_CORE"></lr-markdown-core>`
    )) as LyraMarkdownCore;
    const parser = LyraMarkdownCoreClass.getMarked();
    const originalDefaults = parser.defaults;
    try {
      parser.use({
        hooks: {
          preprocess: (source: string) =>
            source.replace("GLOBAL_CORE", "**global core**"),
        },
      });
      LyraMarkdownCoreClass.updateAll();
      await Promise.all([first.updateComplete, second.updateComplete]);
      expect(first.shadowRoot!.querySelector("strong")?.textContent).to.equal(
        "global core"
      );
      expect(second.shadowRoot!.querySelector("strong")?.textContent).to.equal(
        "global core"
      );
    } finally {
      Reflect.set(parser, 'defaults', originalDefaults);
      LyraMarkdownCoreClass.updateAll();
    }
  });

  it("clamps finite tab-size bounds while reserving four for non-finite fallback", () => {
    expect(normalizeMarkdownLeadingTabs("\tvalue", 0)).to.equal(" value");
    expect(normalizeMarkdownLeadingTabs("\tvalue", 33)).to.equal(
      `${" ".repeat(32)}value`
    );
    expect(
      normalizeMarkdownLeadingTabs("\tvalue", Number.POSITIVE_INFINITY)
    ).to.equal("    value");
  });

  it("renders raw marked output in trusted mode", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        html-mode="trusted"
        content=${'<div id="raw">hi</div>'}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await el.updateComplete;
    // Same async-load window as above -- wait for the real (unsanitized) output.
    await waitUntil(() => el.shadowRoot!.querySelector("#raw") !== null);
    expect(el.shadowRoot!.querySelector("#raw")).to.exist;
    const content = el.shadowRoot!.querySelector(
      '[part="content"]'
    ) as HTMLElement;
    expect(getComputedStyle(content).contain).to.equal("paint");
  });

  it('forces rel="noopener noreferrer" onto a raw HTML anchor carrying target, merging a hostile authored rel, in the default sanitize html mode', async () => {
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.content =
      'click <a href="https://evil.example" target="_blank" rel="opener">here</a>';
    await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);

    const a = el.shadowRoot!.querySelector("a")!;
    expect(a.getAttribute("target")).to.equal("_blank");
    const relTokens = (a.getAttribute("rel") ?? "").split(/\s+/).filter(Boolean);
    expect(relTokens).to.include("noopener");
    expect(relTokens).to.include("noreferrer");
    expect(relTokens).to.not.include("opener");
  });

  it("strips authored inline styles from sanitized content", async () => {
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.content =
      '<span data-hostile style="position:fixed;inset:0;z-index:2147483647;background:url(https://example.test/track)">Overlay</span>';
    await waitUntil(
      () => el.shadowRoot!.querySelector("[data-hostile]") !== null
    );

    const content = el.shadowRoot!.querySelector(
      '[part="content"]'
    ) as HTMLElement;
    const hostile = content.querySelector("[data-hostile]") as HTMLElement;
    expect(hostile.hasAttribute("style")).to.equal(false);
    expect(getComputedStyle(hostile).position).to.not.equal("fixed");
  });

  it("escapes raw HTML in escape mode", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        html-mode="escape"
        content=${"<b>raw</b>"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="content"]')!.innerHTML
    ).to.include("&lt;b&gt;raw&lt;/b&gt;");
  });

  it("neutralizes a javascript: markdown link in escape mode instead of rendering it clickable", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        html-mode="escape"
        content=${"[click me](javascript:alert(1))"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="content"]')!.textContent!.trim().length > 0
    );
    const anchor = el.shadowRoot!.querySelector("a");
    if (anchor) expect(anchor.getAttribute("href") ?? "").to.not.match(/^javascript:/i);
    else expect(el.shadowRoot!.querySelector('[part="content"]')!.textContent).to.contain("click me");
  });

  it("still renders an ordinary https link unaffected in escape mode", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        html-mode="escape"
        content=${"[docs](https://example.com/docs)"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="link"]') !== null);
    expect(
      el.shadowRoot!.querySelector('[part="link"]')!.getAttribute("href")
    ).to.equal("https://example.com/docs");
  });

  it("bypasses the scheme allowlist in trusted mode, as documented", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        html-mode="trusted"
        content=${"[click me](javascript:alert(1))"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);
    expect(el.shadowRoot!.querySelector("a")!.getAttribute("href")).to.equal(
      "javascript:alert(1)"
    );
  });

  it("is accessible with plain content", async () => {
    // Includes a link (focusable content) alongside the heading -- axe's scrollable-region-focusable
    // rule flags [part="content"]'s overflow-inline: auto whenever the rendered content has no
    // focusable descendant at all, a pre-existing characteristic this component inherits unchanged
    // from <lr-markdown> (its own populated-accessibility test's richSample content always
    // includes a link for the same reason).
    const el = (await fixture(
      html`<lr-markdown-core
        content=${"# Title\n\nSee the [docs](https://example.com/docs)."}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    await expect(el).to.be.accessible();
  });

  it("only makes non-empty document content focusable and forwards a host aria-label", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        aria-label="Assistant response"
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    let content = el.shadowRoot!.querySelector(
      '[part="content"]'
    ) as HTMLElement;
    expect(content.getAttribute("role")).to.equal("document");
    expect(content.hasAttribute("tabindex")).to.be.false;
    expect(content.getAttribute("aria-label")).to.equal("Assistant response");

    el.content = "Response body";
    await el.updateComplete;
    content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;
    expect(content.getAttribute("tabindex")).to.equal("0");
  });
});

describe("inline code / code-block theming hooks (shared stylesheet, lr-markdown-core)", () => {
  // Mirrors markdown.test.ts's identically-named describe block. markdown-core.class.ts imports
  // the exact same styles module as <lr-markdown> (see the `styles` import shared by both
  // classes), but it is a separate registered element with its own shadow root -- these four
  // code-surface custom properties (--lr-markdown-code-bg, -code-padding, -code-radius, and the
  // -code-block-padding/-code-block-radius equivalents) were previously only exercised through
  // <lr-markdown>'s composition of <lr-markdown-core>, never directly on the core element itself.
  const dualContent = "some `inline` and:\n\n```\nfenced\n```";

  it("falls back to the ambient --lr-color-brand-quiet for both surfaces when --lr-markdown-code-bg is unset", async () => {
    const el = (await fixture(
      html`<lr-markdown-core data-lr-theme-scope
        style="--lr-theme-color-brand-fill-quiet: rgb(1, 2, 3);"
        content=${dualContent}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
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
      html`<lr-markdown-core
        style="--lr-color-brand-quiet: rgb(1, 2, 3); --lr-markdown-code-bg: rgb(4, 5, 6);"
        content=${dualContent}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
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
      html`<lr-markdown-core content=${dualContent}></lr-markdown-core>`
    )) as LyraMarkdownCore;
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
      html`<lr-markdown-core content=${dualContent}></lr-markdown-core>`
    )) as LyraMarkdownCore;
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

describe("table header theming hook (shared stylesheet, lr-markdown-core)", () => {
  const tableContent = "| a | b |\n| --- | --- |\n| 1 | 2 |\n";

  it("falls back to the ambient --lr-color-brand-quiet for the table header background when --lr-markdown-table-header-bg is unset", async () => {
    const el = (await fixture(
      html`<lr-markdown-core data-lr-theme-scope
        style="--lr-theme-color-brand-fill-quiet: rgb(1, 2, 3);"
        content=${tableContent}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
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
      html`<lr-markdown-core
        style="--lr-color-brand-quiet: rgb(1, 2, 3); --lr-markdown-table-header-bg: rgb(4, 5, 6);"
        content=${tableContent}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="table"] th') !== null,
      "never rendered",
      { timeout: 4000 }
    );
    const th = el.shadowRoot!.querySelector('[part="table"] th') as HTMLElement;
    expect(getComputedStyle(th).backgroundColor).to.equal("rgb(4, 5, 6)");
  });
});

describe("languages (build-lean shiki, no full-bundle fallback)", () => {
  let typeScriptLanguages: Record<string, ShikiLanguageInput>;
  before(async function () {
    // Building the regex engine and seed themes is cold peer setup, independent of DOM upgrade.
    this.timeout(120_000);
    const grammar = await import('shiki/langs/typescript.mjs');
    typeScriptLanguages = { typescript: grammar.default };
    expect(await loadShikiHighlighterCore(typeScriptLanguages)).not.to.equal(null);
  });

  it("defaults languages to an empty object, withoutSyntaxHighlighting to false", async () => {
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    expect(el.languages).to.deep.equal({});
    expect(el.withoutSyntaxHighlighting).to.be.false;
  });

  it("highlights a fenced block whose language is a key in languages", async function () {
    this.timeout(20_000);
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.languages = typeScriptLanguages;
    el.content = "```typescript\nconst x = 1;\n```";
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="code-block"] span') !== null,
      "never highlighted via languages",
      { timeout: 8000 }
    );
    expect(
      el.shadowRoot!.querySelector('[part="code-block"] code')!.className
    ).to.include("language-typescript");
  });

  it("leaves a fenced block plain when its language is absent from languages -- no full-bundle fallback", async () => {
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.languages = {};
    el.content = "```ts\nconst x = 1;\n```";
    await el.updateComplete;
    // wait-reason: asserts no highlighting ever appears for an absent language
    await aTimeout(500);
    expect(el.shadowRoot!.querySelector('[part="code-block"] span') == null).to
      .be.true;
    expect(
      el.shadowRoot!.querySelector('[part="code-block"] code')!.textContent
    ).to.equal("const x = 1;\n");
  });

  it("does not highlight while streaming is true", async function () {
    this.timeout(20_000);
    const tsLang = await import("shiki/langs/typescript.mjs").catch(() => null);
    if (!tsLang) return;
    const el = (await fixture(
      html`<lr-markdown-core streaming></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.languages = { typescript: tsLang.default };
    el.content = "```typescript\nconst x = 1;\n```";
    await el.updateComplete;
    // wait-reason: asserts no highlighting appears while streaming
    await aTimeout(300);
    expect(el.shadowRoot!.querySelector('[part="code-block"] span') == null).to
      .be.true;
  });

  it("does not highlight while without-syntax-highlighting is set", async () => {
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.withoutSyntaxHighlighting = true;
    el.languages = {};
    el.content = "```ts\nconst x = 1;\n```";
    await el.updateComplete;
    // wait-reason: asserts no highlighting appears when syntax highlighting is disabled
    await aTimeout(500);
    expect(el.shadowRoot!.querySelector('[part="code-block"] span') == null).to
      .be.true;
  });

  it("is accessible once highlighted via languages", async function () {
    this.timeout(20_000);
    const tsLang = await import("shiki/langs/typescript.mjs").catch(() => null);
    if (!tsLang) return;
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.languages = { typescript: tsLang.default };
    el.content = "```typescript\nconst x = 1;\n```";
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

  it("discards a stale in-flight highlight superseded by a newer content change (highlightToken guard)", async function () {
    this.timeout(20_000);
    const tsLang = await import("shiki/langs/typescript.mjs").catch(() => null);
    if (!tsLang) return;
    type Internals = { highlightToken: number };
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.languages = { typescript: tsLang.default };
    el.content = "```typescript\nconst x = 1;\n```";
    await el.updateComplete;
    const tokenAfterFirst = (el as unknown as Internals).highlightToken;
    el.content = "```typescript\nconst x = 2;\n```";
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
    expect(
      el.shadowRoot!.querySelector('[part="code-block"]')!.textContent
    ).to.include("const x = 2;");
  });
});

describe("languages lazy grammar loaders", () => {
  it("resolves a loader entry and highlights, calling it exactly once across a content re-render", async function () {
    this.timeout(20_000);
    let calls = 0;
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.languages = {
      typescript: () => {
        calls += 1;
        return import("shiki/langs/typescript.mjs");
      },
    };
    el.content = "```typescript\nconst x = 1;\n```";
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="code-block"] span') !== null,
      "never highlighted via a lazy languages loader",
      { timeout: 8000 }
    );
    expect(calls, "the loader must run exactly once").to.equal(1);

    el.content = "```typescript\nconst x = 2;\n```";
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="code-block"]')!.textContent!.includes("const x = 2;"),
      "never re-highlighted the changed content",
      { timeout: 8000 }
    );
    expect(calls, "a later content change must not re-invoke an already-resolved loader").to.equal(1);
  });

  it("highlights a fence whose languages key differs from the lazily loaded grammar's own name", async function () {
    this.timeout(20_000);
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.languages = { mine: () => import("shiki/langs/typescript.mjs") };
    el.content = "```mine\nconst x = 1;\n```";
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="code-block"] span') !== null,
      "a lazy loader under a custom key never highlighted",
      { timeout: 8000 }
    );
  });

  it("falls back to plain text without throwing when a loader rejects", async () => {
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    // ensureShikiLanguageLoaded()'s catch() reports a rejected loader through a one-time
    // console.warn by design, so capture it rather than letting the expected diagnostic reach a
    // strict-console lane -- and assert it, since that warning is the contract for how the
    // failure surfaces. The dedupe key is cleared first so the assertion holds on a retry too.
    (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.delete(
      "lyra-shiki-lazy-language-source-failed"
    );
    const originalWarn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => {
      warnings.push(args);
    };
    try {
      el.languages = { typescript: () => Promise.reject(new Error("network down")) };
      el.content = "```typescript\nconst x = 1;\n```";
      await el.updateComplete;
      await waitUntil(
        () => warnings.some((w) => String(w[0]).includes("could not load a lazy `languages` grammar loader")),
        "the lazy grammar loader failure was never warned",
        { timeout: 5000 }
      );
    } finally {
      console.warn = originalWarn;
    }
    expect(warnings.map((w) => String(w[0])).join("\n")).to.include(
      "could not load a lazy `languages` grammar loader"
    );
    expect(el.shadowRoot!.querySelector('[part="code-block"] span') === null).to.be.true;
    expect(
      el.shadowRoot!.querySelector('[part="code-block"] code')!.textContent
    ).to.equal("const x = 1;\n");
  });
});

assertMarkdownTemplateWhitespace('lr-markdown-core');
