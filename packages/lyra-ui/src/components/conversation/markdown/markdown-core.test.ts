import {
  fixture,
  expect,
  html,
  waitUntil,
  oneEvent,
  fixtureSync,
  aTimeout,
} from "@open-wc/testing";
import "../../lr-markdown-core.js";
import "../../lr-markdown.js";
import { preloadMarkdown as preloadMarkdownCore } from "../../lr-markdown-core.js";
import type { LyraMarkdownCore, MarkdownHeadingItem } from "../../lr-markdown-core.js";
import { LyraMarkdownCore as LyraMarkdownCoreClass } from "./markdown-core.class.js";
import { loadMarkdownDeps } from "./markdown-loader.js";
import { loadShikiHighlighterCore, type ShikiLanguageInput } from '../code-block/shiki-types.js';
import { assertMarkdownTemplateWhitespace } from '../../../../test/contracts/markdown-template-whitespace.js';
import { assertMarkdownSanitizerDiagnostics } from '../../../../test/contracts/markdown-diagnostics.js';
import { assertMarkdownTextSelection } from '../../../../test/contracts/markdown-text-selection.js';
import { supportsCustomHighlights } from "../../../internal/text-highlights.js";
import type { LyraAnchor } from "../../../internal/document-anchors.js";
import type { KatexApi } from "./katex-loader.js";
import {
  markdownHighlightKey,
  normalizeMarkdownLeadingTabs,
} from "./markdown-shared.js";

const KATEX_OVERRIDE = Symbol.for(
  "@aceshooting/lyra-ui/markdown-katex-override"
);
function __setKatexForTesting(katex: KatexApi | null | undefined): void {
  if (katex === undefined) Reflect.deleteProperty(globalThis, KATEX_OVERRIDE);
  else Reflect.set(globalThis, KATEX_OVERRIDE, katex);
}

/** Whether a `text-quote` highlight painted with `tone` is currently visible, via whichever paint
 *  path this browser uses -- mirrors `markdown.test.ts`'s own identically-named helper. */
function highlightPainted(el: LyraMarkdownCore, tone = "accent"): boolean {
  if (supportsCustomHighlights()) {
    const registry = (
      globalThis as unknown as {
        CSS: { highlights: Map<string, { size: number }> };
      }
    ).CSS.highlights;
    return (registry.get(`lr-highlight-${tone}`)?.size ?? 0) > 0;
  }
  return (
    el.shadowRoot!.querySelector(
      `[part="content"] mark[data-lr-highlight-tone="${tone}"]`
    ) !== null
  );
}

// Blocks the test suite from ever navigating the actual test page/opening a real tab -- mirrors
// markdown.test.ts's own identically-named helper.
function withNavigationBlocked<T>(run: () => T): T {
  const blockNav = (e: Event) => e.preventDefault();
  document.addEventListener("click", blockNav);
  try {
    return run();
  } finally {
    document.removeEventListener("click", blockNav);
  }
}

async function observeLinkDefault(
  anchor: Element,
  activate: () => void | Promise<void>
): Promise<{ seen: boolean; defaultPrevented: boolean }> {
  let seen = false;
  let defaultPrevented = false;
  const observe = (event: Event): void => {
    if (!event.composedPath().includes(anchor)) return;
    seen = true;
    defaultPrevented = event.defaultPrevented;
    event.preventDefault();
  };
  document.addEventListener("click", observe);
  try {
    await activate();
  } finally {
    document.removeEventListener("click", observe);
  }
  return { seen, defaultPrevented };
}

it("explains how to preload the optional parser when core getMarked() is called cold", () => {
  expect(() => LyraMarkdownCoreClass.getMarked()).to.throw(
    "await preloadMarkdown() first"
  );
});

it("clears aria-busy when optional-peer loading settles without changing the fallback render", async () => {
  const el = (await fixture(
    html`<lr-markdown-core></lr-markdown-core>`
  )) as LyraMarkdownCore;
  await loadMarkdownDeps();
  await el.updateComplete;
  const originalRenderMarkdown = LyraMarkdownCoreClass.prototype.renderMarkdown;
  LyraMarkdownCoreClass.prototype.renderMarkdown = function (): void {};
  try {
    (el as unknown as { deps?: unknown }).deps = undefined;
    el.requestUpdate();
    await el.updateComplete;
    expect(el.getAttribute("aria-busy")).to.equal("true");

    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    expect(el.hasAttribute("aria-busy")).to.be.false;
  } finally {
    LyraMarkdownCoreClass.prototype.renderMarkdown = originalRenderMarkdown;
  }
});

/** Connects a fresh element whose first update is held, so its [part="content"] root is never
 *  rendered. Relying on fixtureSync() timing is not enough: WebKit can drain microtasks inside the
 *  connect-time sanitizer call, letting Lit's first update render before fixtureSync() returns. */
function connectWithFirstUpdateHeld<T extends HTMLElement>(tag: string): T {
  const el = document.createElement(tag) as T;
  (el as unknown as { shouldUpdate(): boolean }).shouldUpdate = () => false;
  return fixtureSync(html`${el}`) as unknown as T;
}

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

describe("streaming raf scheduling / renderMarkdown guards", () => {
  it("keeps rapid streaming content in plain-text mode without parsing accumulated Markdown", async () => {
    const el = (await fixture(
      html`<lr-markdown-core content="Initial"></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(() => !el.hasAttribute("aria-busy"));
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
    el.content = "Chunk 1";
    el.content = "Chunk 2";
    await el.updateComplete;
    expect(renders).to.equal(1);
    expect(internals.renderedHtml).to.equal(null);
    expect(
      el.shadowRoot!.querySelector('[part="content"]')!.textContent
    ).to.contain("Chunk 2");
  });

  it("renderMarkdown() no-ops when deps has not been set yet", () => {
    const el = document.createElement("lr-markdown-core") as LyraMarkdownCore;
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

  it("does not schedule a second streaming raf while one is already pending (scheduleStreamingRender guard)", async () => {
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await el.updateComplete;
    type Internals = {
      streamingRenderRaf?: number;
      scheduleStreamingRender(): void;
    };
    const internals = el as unknown as Internals;
    internals.scheduleStreamingRender();
    const rafId = internals.streamingRenderRaf;
    expect(rafId, "a raf should now be scheduled").to.not.equal(undefined);
    internals.scheduleStreamingRender(); // guarded no-op: must not replace the pending raf
    expect(internals.streamingRenderRaf).to.equal(rafId);
    cancelAnimationFrame(rafId!);
    internals.streamingRenderRaf = undefined; // cleanup so no stray renderMarkdown() fires later
  });

  it("schedules streaming work through the owner window animation-frame queue", async () => {
    const iframe = document.createElement("iframe");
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

    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    try {
      el.remove();
      iframe.contentDocument!.body.appendChild(
        iframe.contentDocument!.adoptNode(el)
      );
      await el.updateComplete;
      (
        el as unknown as { scheduleStreamingRender(): void }
      ).scheduleStreamingRender();
      expect(foreignRequests).to.equal(1);
      expect(mainRequests).to.equal(0);
    } finally {
      el.remove();
      window.requestAnimationFrame = originalMainRaf;
      foreignWindow.requestAnimationFrame = originalForeignRaf;
      iframe.remove();
    }
  });

  it("cancels a pending streaming frame through the realm that scheduled it after adoption", async () => {
    const iframe = document.createElement("iframe");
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
    window.requestAnimationFrame = (() =>
      613) as typeof window.requestAnimationFrame;
    foreignWindow.requestAnimationFrame = (() =>
      947) as typeof foreignWindow.requestAnimationFrame;

    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    type Internals = { scheduleStreamingRender(): void };
    try {
      el.remove();
      iframe.contentDocument!.body.appendChild(
        iframe.contentDocument!.adoptNode(el)
      );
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
      expect(foreignCancellations).to.deep.equal([947]);
      expect(mainCancellations).to.deep.equal([]);
      expect(updateSettled, "adoption cleanup must settle updateComplete").to.be
        .true;
    } finally {
      el.remove();
      window.requestAnimationFrame = originalMainRequest;
      foreignWindow.requestAnimationFrame = originalForeignRequest;
      window.cancelAnimationFrame = originalMainCancel;
      foreignWindow.cancelAnimationFrame = originalForeignCancel;
      iframe.remove();
    }
  });

  it("does not schedule an ambient animation frame when adopted into a document with no window", () => {
    const detachedDocument =
      document.implementation.createHTMLDocument("detached");
    const el = detachedDocument.adoptNode(
      document.createElement("lr-markdown-core")
    ) as LyraMarkdownCore;
    type Internals = {
      streamingRenderRaf?: number;
      scheduleStreamingRender(): void;
    };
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

describe("heading anchors / scrollToAnchor (unaffected by the shiki split)", () => {
  it("writes per-tag anchor string overrides to the document light-DOM announcement sink", async () => {
    const el = (await fixture(
      html`<lr-markdown-core content="# Title"></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.strings = {
      anchorNotFound: "CORE MISSING",
      anchorJumped: "CORE NAVIGATED",
    };
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    await el.scrollToAnchor("missing-highlight");
    const sink = document.querySelector(
      '[data-lr-live-region="polite"]'
    ) as HTMLElement;
    expect(sink.lastElementChild?.textContent).to.equal("CORE MISSING");

    (
      el.shadowRoot!.querySelector('[part="heading"]') as HTMLElement
    ).scrollIntoView = () => {};
    await el.scrollToAnchor({ kind: "fragment", id: "title" });
    expect(sink.lastElementChild?.textContent).to.equal("CORE NAVIGATED");
  });

  it("computes the heading tree and stamps id when heading-anchors is set", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        heading-anchors
        content=${"# Getting Started"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    const expected: MarkdownHeadingItem[] = [
      { id: "getting-started", label: "Getting Started", level: 1 },
    ];
    expect(el.getHeadingTree()).to.deep.equal(expected);
    expect(el.shadowRoot!.querySelector("h1")!.getAttribute("id")).to.equal(
      "getting-started"
    );
  });

  it("scrolls to a heading by fragment id", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        content=${"# Title\n\n## Section One"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    let scrolled = false;
    (el.shadowRoot!.querySelector("h2") as HTMLElement).scrollIntoView = () =>
      (scrolled = true);
    expect(await el.scrollToAnchor({ kind: "fragment", id: "section-one" })).to
      .be.true;
    expect(scrolled).to.be.true;
  });

  it("resolves false for an empty fragment id", async () => {
    const el = (await fixture(
      html`<lr-markdown-core content=${"# Title"}></lr-markdown-core>`
    )) as LyraMarkdownCore;
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    expect(await el.scrollToAnchor({ kind: "fragment", id: "" })).to.be.false;
  });

  it("resolves false for an unknown fragment id", async () => {
    const el = (await fixture(
      html`<lr-markdown-core content=${"# Title"}></lr-markdown-core>`
    )) as LyraMarkdownCore;
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    expect(await el.scrollToAnchor({ kind: "fragment", id: "does-not-exist" }))
      .to.be.false;
  });

  it("applyAnchor/computeSelectionAnchor no-op when the content root is not yet in the DOM", async () => {
    const el = connectWithFirstUpdateHeld<LyraMarkdownCore>("lr-markdown-core");
    el.content = "# Title";
    expect(el.shadowRoot!.querySelector('[part="content"]') === null).to.equal(
      true
    );
    type Internals = {
      applyAnchor(anchor: LyraAnchor): Promise<boolean>;
      computeSelectionAnchor(range: Range): unknown;
    };
    const internals = el as unknown as Internals;
    const range = document.createRange();
    expect(internals.computeSelectionAnchor(range)).to.equal(null);
    expect(await internals.applyAnchor({ kind: "fragment", id: "x" })).to.be
      .false;
  });
});

describe("math (KaTeX, unaffected by the shiki split)", () => {
  afterEach(() => __setKatexForTesting(undefined));

  it("renders inline math as MathML when the katex peer is installed", async () => {
    const fakeKatex = {
      renderToString: (tex: string) =>
        `<math><semantics><mrow><mi>${tex}</mi></mrow><annotation encoding="application/x-tex">${tex}</annotation></semantics></math>`,
    };
    __setKatexForTesting(fakeKatex as never);
    const el = (await fixture(
      html`<lr-markdown-core math content=${"$x$"}></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="math"]') !== null
    );
    expect(
      el
        .shadowRoot!.querySelector('[part="math"]')!
        .getAttribute("data-display")
    ).to.equal("inline");
  });

  it("fires lr-render-error and renders literal source when katex is confirmed missing", async () => {
    __setKatexForTesting(null);
    const container = await fixture(html`<div></div>`);
    const el = document.createElement("lr-markdown-core") as LyraMarkdownCore;
    el.math = true;
    el.content = "$E=mc^2$";
    const listener = oneEvent(el, "lr-render-error");
    container.append(el);
    const event = (await listener) as CustomEvent<{ error: unknown }>;
    expect(event.detail.error).to.exist;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="content"]')!.textContent
    ).to.contain("$E=mc^2$");
  });

  it("fires lr-render-error only once even after further re-renders", async () => {
    __setKatexForTesting(null);
    const container = await fixture(html`<div></div>`);
    const el = document.createElement("lr-markdown-core") as LyraMarkdownCore;
    el.math = true;
    el.content = "$a$";
    const listener = oneEvent(el, "lr-render-error");
    container.append(el);
    await listener;
    let firedAgain = false;
    el.addEventListener("lr-render-error", () => (firedAgain = true));
    el.content = "$b$";
    await el.updateComplete;
    expect(firedAgain).to.be.false;
  });

  it("still reports a permanently-missing katex peer in trusted mode", async () => {
    __setKatexForTesting(null);
    const container = await fixture(html`<div></div>`);
    const el = document.createElement("lr-markdown-core") as LyraMarkdownCore;
    el.math = true;
    el.htmlMode = "trusted";
    el.content = "$a$";
    const listener = oneEvent(el, "lr-render-error");
    container.append(el);
    const event = (await listener) as CustomEvent<{ error: unknown }>;
    expect(event.detail.error).to.exist;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="content"]')!.textContent
    ).to.contain("$a$");
  });

  it("invokes the math extension's start() hook to locate a `$` after leading plain text", async () => {
    __setKatexForTesting(null);
    const el = (await fixture(
      html`<lr-markdown-core
        math
        content=${"Value: $x$ done"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
    );
    // katex confirmed missing -- the literal, unparsed $x$ survives inside the real (non-fallback) parse.
    expect(
      el.shadowRoot!.querySelector('[part="paragraph"]')!.textContent
    ).to.equal("Value: $x$ done");
  });

  it("treats a `$` with no matching closing delimiter as literal text (tokenizer declines to match)", async () => {
    __setKatexForTesting(null);
    const el = (await fixture(
      html`<lr-markdown-core
        math
        content=${"Cost is $5 not math"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
    );
    expect(
      el.shadowRoot!.querySelector('[part="paragraph"]')!.textContent
    ).to.equal("Cost is $5 not math");
  });

  it('renders block ($$...$$) math as MathML with data-display="block"', async () => {
    const fakeKatex = {
      renderToString: (tex: string) => `<math><mi>${tex}</mi></math>`,
    };
    __setKatexForTesting(fakeKatex as never);
    const el = (await fixture(
      html`<lr-markdown-core math content=${"$$x^2$$"}></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="math"]') !== null
    );
    expect(
      el
        .shadowRoot!.querySelector('[part="math"]')!
        .getAttribute("data-display")
    ).to.equal("block");
  });

  it("renders newline-delimited display math without flattening the TeX source", async () => {
    let received = "";
    __setKatexForTesting({
      renderToString: (tex: string) => {
        received = tex;
        return "<math><mi>x</mi></math>";
      },
    });
    const source =
      "$$\n\\begin{aligned}\nx &= 1 \\\\ y &= 2\n\\end{aligned}\n$$";
    const el = (await fixture(
      html`<lr-markdown-core math .content=${source}></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="math"]') !== null
    );
    expect(received).to.equal(
      "\\begin{aligned}\nx &= 1 \\\\ y &= 2\n\\end{aligned}"
    );
  });

  it("leaves an unterminated multiline display-math delimiter literal", async () => {
    let calls = 0;
    __setKatexForTesting({
      renderToString: () => {
        calls++;
        return "<math></math>";
      },
    });
    const source = "$$\n\\begin{aligned}\nx &= 1";
    const el = (await fixture(
      html`<lr-markdown-core math .content=${source}></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(() =>
      el
        .shadowRoot!.querySelector('[part="content"]')!
        .textContent!.includes("x &= 1")
    );
    expect(calls).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="math"]') === null).to.be.true;
  });

  it("renders literal block-math source and fires lr-render-error when katex is confirmed missing", async () => {
    __setKatexForTesting(null);
    const container = await fixture(html`<div></div>`);
    const el = document.createElement("lr-markdown-core") as LyraMarkdownCore;
    el.math = true;
    el.content = "$$x^2$$";
    const listener = oneEvent(el, "lr-render-error");
    container.append(el);
    const event = (await listener) as CustomEvent<{ error: unknown }>;
    expect(event.detail.error).to.exist;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="content"]')!.textContent
    ).to.contain("$$x^2$$");
  });

  it("falls back to the literal source (inline and block) when the katex peer throws while rendering, without firing an error", async () => {
    const throwingKatex = {
      renderToString: () => {
        throw new Error("boom");
      },
    };
    __setKatexForTesting(throwingKatex as never);
    const el = (await fixture(
      html`<lr-markdown-core
        math
        content=${"$x$ and $$y$$"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    let fired = false;
    el.addEventListener("lr-render-error", () => (fired = true));
    await waitUntil(
      () =>
        !el
          .shadowRoot!.querySelector('[part="content"]')!
          .hasAttribute("data-fallback")
    );
    const text = el.shadowRoot!.querySelector('[part="content"]')!.textContent!;
    expect(text).to.contain("$x$");
    expect(text).to.contain("$$y$$");
    expect(el.shadowRoot!.querySelector('[part="math"]') == null).to.be.true;
    expect(
      fired,
      'a throwing (but installed) peer is not "confirmed missing" -- no error event'
    ).to.be.false;
  });
});

describe("math (real katex peer, unmocked)", () => {
  it("loads the real katex peer and renders MathML when math is on without any test override", async function () {
    // A real, unmocked dynamic import('katex') -- mirrors the "shiki highlighting (real peer)"
    // describe block's own budget/rationale in markdown.test.ts for a first cold peer load.
    this.timeout(20_000);
    const el = (await fixture(
      html`<lr-markdown-core math content=${"$x^2$"}></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="math"] math') !== null,
      "never rendered via the real katex peer",
      { timeout: 15_000 }
    );
    expect(
      el
        .shadowRoot!.querySelector('[part="math"]')!
        .getAttribute("data-display")
    ).to.equal("inline");
  });
});

describe("cleanHref (malformed href)", () => {
  it("drops the anchor and renders only the link text when the href is malformed (lone surrogate)", async () => {
    const el = (await fixture(
      html`<lr-markdown-core content=${"[a](\uD800)"}></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () =>
        el.shadowRoot!.querySelector('[part="content"]')!.textContent!.trim()
          .length > 0
    );
    expect(el.shadowRoot!.querySelector("a") == null).to.equal(true);
    expect(
      el.shadowRoot!.querySelector('[part="content"]')!.textContent
    ).to.contain("a");
  });
});

describe("warm-cache / connect timing", () => {
  it("synchronously adopts the already-warm marked/dompurify cache without a flag", async () => {
    // Prime the module-level cache markdown-loader.ts shares across every <lr-markdown-core>
    // instance -- by the time this resolves, getMarkdownDepsIfLoaded() returns synchronously.
    await loadMarkdownDeps();

    const el = fixtureSync(
      html`<lr-markdown-core content="# hi"></lr-markdown-core>`
    ) as LyraMarkdownCore;
    type Internals = { deps?: unknown; renderedHtml: string | null };
    const internals = el as unknown as Internals;
    expect(
      internals.deps,
      "deps must already be set synchronously, before any microtask has run"
    ).to.exist;
    expect(
      internals.renderedHtml,
      "renderMarkdown() must already have run synchronously"
    ).to.not.equal(null);
    expect("eagerLoad" in el).to.be.false;

    await el.updateComplete;
    expect(
      el
        .shadowRoot!.querySelector('[part="content"]')!
        .hasAttribute("data-fallback")
    ).to.be.false;
    expect(
      el.shadowRoot!.querySelector('[part="heading"]')!.textContent
    ).to.equal("hi");
  });

  it("synchronously adopts the warm dependency cache on each live connection", async () => {
    await loadMarkdownDeps();
    const el = document.createElement("lr-markdown-core") as LyraMarkdownCore;
    let applications = 0;
    let currentDeps: unknown;
    Object.defineProperty(el, "deps", {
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

  it("cancels a pending streaming raf on disconnect before it fires", async () => {
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await el.updateComplete;
    type Internals = { streamingRenderRaf?: number };
    // A real, still-pending raf id we can safely cancel twice -- avoids racing the real
    // scheduleStreamingRender() timing while still exercising disconnectedCallback()'s own cleanup.
    const rafId = requestAnimationFrame(() => {});
    (el as unknown as Internals).streamingRenderRaf = rafId;
    el.remove();
    expect((el as unknown as Internals).streamingRenderRaf).to.equal(undefined);
    cancelAnimationFrame(rafId);
  });

  it("cancels a stale pending streaming raf when a non-streaming property change triggers an immediate render", async () => {
    const el = (await fixture(
      html`<lr-markdown-core content="hello"></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await el.updateComplete;
    type Internals = { streamingRenderRaf?: number };
    const rafId = requestAnimationFrame(() => {});
    (el as unknown as Internals).streamingRenderRaf = rafId;
    el.htmlMode = "trusted";
    await el.updateComplete;
    expect((el as unknown as Internals).streamingRenderRaf).to.equal(undefined);
  });
});

describe("fallback matrix", () => {
  it("falls back to plain text and fires lr-render-error when the marked peer is unavailable", async () => {
    const el = (await fixture(
      html`<lr-markdown-core content="# hi"></lr-markdown-core>`
    )) as LyraMarkdownCore;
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

  assertMarkdownSanitizerDiagnostics('lr-markdown-core');

  it("renders trusted HTML without fallback when dompurify is unavailable", async () => {
    const el = (await fixture(
      html`<lr-markdown-core content="**bold**"></lr-markdown-core>`
    )) as LyraMarkdownCore;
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
      html`<lr-markdown-core content="whatever"></lr-markdown-core>`
    )) as LyraMarkdownCore;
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

describe("paragraph/list/inline-code/image parts", () => {
  it('adds part="paragraph" to rendered <p>', async () => {
    const el = (await fixture(
      html`<lr-markdown-core content="Hello world"></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]'),
      "never rendered",
      { timeout: 4000 }
    );
    expect(
      el.shadowRoot!.querySelector('[part="paragraph"]')!.textContent
    ).to.equal("Hello world");
  });

  it('adds part="list" to a rendered <ul> and <ol>, with a start attribute when an ordered list does not start at 1', async () => {
    const el = (await fixture(
      html`<lr-markdown-core content=${"- a\n- b"}></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="list"]'),
      "never rendered",
      { timeout: 4000 }
    );
    expect(el.shadowRoot!.querySelector('[part="list"]')!.tagName).to.equal(
      "UL"
    );

    el.content = "5. a\n6. b";
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="list"]')?.tagName === "OL",
      "never rendered",
      {
        timeout: 4000,
      }
    );
    expect(
      el.shadowRoot!.querySelector('[part="list"]')!.getAttribute("start")
    ).to.equal("5");
  });

  it('adds part="inline-code" to a bare inline codespan, but not to a fenced code block\'s <code>', async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        content=${"some `inline` and:\n\n```\nfenced\n```"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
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
      html`<lr-markdown-core content=${"`<script>`"}></lr-markdown-core>`
    )) as LyraMarkdownCore;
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

  it("renders a 4-space indented code block (marked pre-escapes it; token.escaped is true)", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        content=${"    <div>indented</div>"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="code-block"]') !== null
    );
    const code = el.shadowRoot!.querySelector('[part="code-block"] code')!;
    expect(code.textContent).to.equal("<div>indented</div>\n");
    expect(el.shadowRoot!.querySelector('[part="code-block"] div') == null).to
      .be.true;
  });

  it('renders an <img> from source markdown with part="img"', async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        content=${"![alt text](https://example.com/pic.png)"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(() => el.shadowRoot!.querySelector("img") !== null);

    const img = el.shadowRoot!.querySelector("img")!;
    expect(img.getAttribute("part")).to.equal("img");
    expect(img.getAttribute("src")).to.equal("https://example.com/pic.png");
    expect(img.getAttribute("alt")).to.equal("alt text");
  });

  it("renders a title attribute on a link and an image when the source supplies one", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        content=${'[docs](https://example.com "Docs title")\n\n![alt](https://example.com/pic.png "Pic title")'}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(() => el.shadowRoot!.querySelector("img") !== null);
    expect(el.shadowRoot!.querySelector("a")!.getAttribute("title")).to.equal(
      "Docs title"
    );
    expect(el.shadowRoot!.querySelector("img")!.getAttribute("title")).to.equal(
      "Pic title"
    );
  });

  it("drops an <img> (rendering the escaped alt text) when its href is malformed (lone surrogate)", async () => {
    const el = (await fixture(
      html`<lr-markdown-core content=${"![alt](\uD800)"}></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () =>
        el.shadowRoot!.querySelector('[part="content"]')!.textContent!.trim()
          .length > 0
    );
    expect(el.shadowRoot!.querySelector("img") == null).to.equal(true);
    expect(
      el.shadowRoot!.querySelector('[part="content"]')!.textContent
    ).to.contain("alt");
  });

  it("adds an align attribute to an aligned table header cell, and omits <tbody> for a header-only table", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        content=${"| a | b |\n| :--- | ---: |\n"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="table"]') !== null
    );
    const ths = el.shadowRoot!.querySelectorAll('[part="table"] th');
    expect(ths[0]!.getAttribute("align")).to.equal("left");
    expect(ths[1]!.getAttribute("align")).to.equal("right");
    expect(el.shadowRoot!.querySelector('[part="table"] tbody') == null).to.be
      .true;
  });
});

describe("link-target edge cases", () => {
  it("omits target/rel on rendered links when link-target is explicitly disabled", async () => {
    const el = (await fixture(
      html`<lr-markdown-core link-target=""></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.content = "[docs](https://example.com/docs)";
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);

    const a = el.shadowRoot!.querySelector("a")!;
    expect(a.getAttribute("target")).to.equal(null);
    expect(a.getAttribute("rel")).to.equal(null);
    expect(a.getAttribute("part")).to.equal("link");
    expect(a.getAttribute("href")).to.equal("https://example.com/docs");
  });

  it("omits target/rel on rendered links when link-target is set to null via the property", async () => {
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.linkTarget = null;
    el.content = "[docs](https://example.com/docs)";
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);

    const a = el.shadowRoot!.querySelector("a")!;
    expect(a.getAttribute("target")).to.equal(null);
    expect(a.getAttribute("rel")).to.equal(null);
  });
});

describe("highlight cache LRU (setCachedHighlight)", () => {
  type Internals = {
    highlightCache: Map<string, string>; setCachedHighlight(key: string, html: string): void; getCachedHighlight(key: string): string | undefined;
    setCachedHighlight(key: string, html: string): void;
  };
  function internalsOf(el: LyraMarkdownCore): Internals {
    return el as unknown as Internals;
  }

  it("overwrites (refreshes) an existing cache entry instead of duplicating it", async () => {
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    const internals = internalsOf(el);
    internals.setCachedHighlight("k1", "first");
    internals.setCachedHighlight("k1", "second");
    expect(internals.getCachedHighlight("k1")).to.equal("second");
    expect(internals.highlightCache.size).to.be.at.most(100);
  });

  it("evicts the oldest entry once the cache exceeds its 100-entry bound", async () => {
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    const internals = internalsOf(el);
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

describe("fine-grained highlighter build failure (languages, no default fallback)", () => {
  it("records a language as permanently failed when its supplied grammar cannot build a highlighter", async () => {
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    // loadShikiHighlighterCore()'s catch() reports the failure through console.warn by design, so
    // capture it here rather than letting the expected diagnostic print as noise on every run --
    // and assert it, since that warning is the contract for how this failure surfaces.
    const originalWarn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => {
      warnings.push(args);
    };
    try {
      // A garbage "grammar" object under a key matching the fenced block's language -- passes the
      // languages[lang] presence check, but createHighlighterCore() has nothing valid to register,
      // so loadShikiHighlighterCore() resolves null via its own real (unmocked) catch().
      el.languages = { bogus: { not: "a real shiki grammar" } as never };
      el.content = "```bogus\nhello\n```";
      await el.updateComplete;
      await waitUntil(
        () => warnings.some((w) => String(w[0]).includes("failed to build a fine-grained shiki highlighter")),
        "the highlighter build failure was never warned",
        { timeout: 5000 }
      );
    } finally {
      console.warn = originalWarn;
    }
    expect(warnings.map((w) => String(w[0])).join("\n")).to.include(
      "failed to build a fine-grained shiki highlighter"
    );
    expect(el.shadowRoot!.querySelector('[part="code-block"] span') == null).to
      .be.true;
    expect(
      el.shadowRoot!.querySelector('[part="code-block"] code')!.textContent
    ).to.equal("hello\n");
  });
});

describe("applyAnchor default case", () => {
  it("resolves false via the default switch case for an anchor kind this component does not support", async () => {
    const el = (await fixture(
      html`<lr-markdown-core content=${"# Title"}></lr-markdown-core>`
    )) as LyraMarkdownCore;
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    const unsupported: LyraAnchor = { kind: "page", page: 1 };
    expect(await el.scrollToAnchor(unsupported)).to.be.false;
  });
});

describe("scrollToAnchor / highlights (text-quote)", () => {
  it("scrolls to a text-quote anchor", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        content=${"The quick brown fox jumps over the lazy dog."}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
    );
    let scrolled = false;
    const paragraph = el.shadowRoot!.querySelector(
      '[part="paragraph"]'
    ) as HTMLElement;
    paragraph.scrollIntoView = () => {
      scrolled = true;
    };
    const result = await el.scrollToAnchor({
      kind: "text-quote",
      quote: "brown fox",
    });
    expect(result).to.be.true;
    expect(scrolled).to.be.true;
  });

  it("resolves false for a text-quote anchor that matches nothing", async () => {
    const el = (await fixture(
      html`<lr-markdown-core content=${"Hello world"}></lr-markdown-core>`
    )) as LyraMarkdownCore;
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
    );
    expect(
      await el.scrollToAnchor({
        kind: "text-quote",
        quote: "nothing to see here",
      })
    ).to.be.false;
  });

  it("paints a text-quote highlight (CSS Custom Highlight API, or a <mark> fallback)", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        content=${"The quick brown fox jumps over the lazy dog."}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.highlights = [
      { id: "h1", anchor: { kind: "text-quote", quote: "brown fox" } },
    ];
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
    );
    await el.updateComplete;
    expect(highlightPainted(el)).to.be.true;
    if (!supportsCustomHighlights()) {
      const mark = el.shadowRoot!.querySelector(
        '[part="content"] mark[data-lr-highlight-tone="accent"]'
      )!;
      expect(mark.textContent).to.equal("brown fox");
      expect(mark.getAttribute("part")).to.equal("highlight");
    }
  });

  it("ignores a non-text-quote highlight kind (nothing to paint) while still painting a text-quote one alongside it", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        content=${"The quick brown fox jumps over the lazy dog."}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.highlights = [
      { id: "h0", anchor: { kind: "fragment", id: "nope" } },
      { id: "h1", anchor: { kind: "text-quote", quote: "brown fox" } },
    ];
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
    );
    await el.updateComplete;
    expect(highlightPainted(el)).to.be.true;
  });

  it("skips a text-quote highlight whose quote does not resolve against the rendered content", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        content=${"The quick brown fox jumps over the lazy dog."}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.highlights = [
      {
        id: "h0",
        anchor: { kind: "text-quote", quote: "nothing to see here" },
      },
      { id: "h1", anchor: { kind: "text-quote", quote: "brown fox" } },
    ];
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
    );
    await el.updateComplete;
    expect(highlightPainted(el)).to.be.true;
  });

  it("marks the active highlight via activeHighlightId", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        content=${"The quick brown fox jumps over the lazy dog."}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.highlights = [
      { id: "h1", anchor: { kind: "text-quote", quote: "brown fox" } },
    ];
    el.activeHighlightId = "h1";
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
    );
    await el.updateComplete;
    if (supportsCustomHighlights()) {
      const registry = (
        globalThis as unknown as {
          CSS: { highlights: Map<string, { size: number }> };
        }
      ).CSS.highlights;
      expect((registry.get("lr-highlight-active")?.size ?? 0) > 0).to.be.true;
    } else {
      expect(
        el.shadowRoot!.querySelector(
          '[part="content"] mark[data-lr-highlight-name="lr-highlight-active"]'
        )
      ).to.exist;
    }
  });

  it("clears a previously-painted highlight once highlights is set back to empty", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        content=${"The quick brown fox jumps over the lazy dog."}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.highlights = [
      { id: "h1", anchor: { kind: "text-quote", quote: "brown fox" } },
    ];
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
    );
    await el.updateComplete;
    expect(highlightPainted(el)).to.be.true;

    el.highlights = [];
    await el.updateComplete;
    expect(highlightPainted(el)).to.be.false;
  });


  it('keeps keyboard highlight activation on a later native anchor after hostile and forged composed-path entries', async () => {
    const el = (await fixture(
      html`<lr-markdown-core content=${'[linked text](/docs/link)'}></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.highlights = [
      { id: 'linked-highlight', anchor: { kind: 'text-quote', quote: 'linked text' } },
    ];
    await waitUntil(() => el.shadowRoot!.querySelector('a') !== null);
    await waitUntil(() => highlightPainted(el));
    const anchor = el.shadowRoot!.querySelector('a')!;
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
    const hostile = new Proxy({}, {
      has() {
        throw new Error('hostile composed-path probe');
      },
    });
    const event = new MouseEvent('click', { detail: 0 });
    Object.defineProperty(event, 'composedPath', {
      value: () => [hostile, forged, anchor],
    });
    const activations: unknown[] = [];
    el.addEventListener('lr-highlight-activate', (activation) =>
      activations.push((activation as CustomEvent).detail)
    );

    (el as unknown as { onContentClick(event: MouseEvent): void }).onContentClick(event);

    expect(activations).to.deep.equal([{ highlightId: 'linked-highlight' }]);
  });

  it("does not activate a highlight from a pointer click on a link outside every highlighted range", async () => {
    const el = (await fixture(
      html`<lr-markdown-core content=${"[linked text](https://example.com) and plain words"}></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.highlights = [
      { id: "plain-highlight", anchor: { kind: "text-quote", quote: "plain words" } },
    ];
    await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);
    await waitUntil(() => highlightPainted(el));
    const anchor = el.shadowRoot!.querySelector("a")!;
    const rect = anchor.getBoundingClientRect();
    const activations: unknown[] = [];
    el.addEventListener("lr-highlight-activate", (event) =>
      activations.push((event as CustomEvent).detail)
    );

    const observed = await observeLinkDefault(anchor, () => {
      anchor.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          composed: true,
          detail: 1,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
        })
      );
    });

    expect(observed.seen).to.be.true;
    expect(activations).to.deep.equal([]);
  });

  it("activates an overlapping external link highlight without suppressing native navigation", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        internal-link-prefix="/docs/"
        content=${"[linked text](https://example.com)"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.highlights = [
      { id: "external-highlight", anchor: { kind: "text-quote", quote: "linked text" } },
    ];
    await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);
    await waitUntil(() => highlightPainted(el));
    const anchor = el.shadowRoot!.querySelector("a")!;
    const range = document.createRange();
    range.selectNodeContents(anchor);
    const rect = range.getClientRects()[0]!;
    const events: unknown[] = [];
    el.addEventListener("lr-highlight-activate", (event) =>
      events.push((event as CustomEvent).detail)
    );
    el.addEventListener("lr-link-activate", (event) =>
      events.push((event as CustomEvent).detail)
    );

    const observed = await observeLinkDefault(anchor, () => {
      anchor.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          composed: true,
          detail: 1,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
        })
      );
    });
    expect(observed.seen).to.be.true;
    expect(observed.defaultPrevented).to.be.false;
    expect(events).to.deep.equal([{ highlightId: "external-highlight" }]);
  });

  it("does not intercept any link when internal-link-prefix is unset", async () => {
    const el = (await fixture(
      html`<lr-markdown-core></lr-markdown-core>`
    )) as LyraMarkdownCore;
    el.content = "[setup](/docs/setup)";
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);
    const a = el.shadowRoot!.querySelector("a")!;

    let fired = false;
    el.addEventListener("lr-link-activate", () => (fired = true));
    withNavigationBlocked(() => a.click());
    await el.updateComplete;
    expect(fired).to.be.false;
  });

  it("does not fire lr-link-activate for an ordinary external link even when internal-link-prefix is set", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        internal-link-prefix="/docs/"
        content=${"[site](https://example.com)"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);
    const a = el.shadowRoot!.querySelector("a")!;

    let fired = false;
    el.addEventListener("lr-link-activate", () => (fired = true));
    withNavigationBlocked(() => a.click());
    await el.updateComplete;
    expect(fired).to.be.false;
  });

  it("no-ops when the click target has no anchor in its composed path, even with internal-link-prefix set", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        internal-link-prefix="/docs/"
        content=${"Plain paragraph text"}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
    );

    let fired = false;
    el.addEventListener("lr-link-activate", () => (fired = true));
    const paragraph = el.shadowRoot!.querySelector(
      '[part="paragraph"]'
    ) as HTMLElement;
    withNavigationBlocked(() =>
      paragraph.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          composed: true,
          clientX: 1,
          clientY: 1,
        })
      )
    );
    await el.updateComplete;
    expect(fired).to.be.false;
  });

  assertMarkdownTextSelection('lr-markdown-core');

  it("repaintHighlights no-ops when the content root is not yet in the DOM", () => {
    const el = connectWithFirstUpdateHeld<LyraMarkdownCore>("lr-markdown-core");
    // Precondition: the held first update has not rendered the [part="content"] wrapper.
    expect(el.shadowRoot!.querySelector('[part="content"]') === null).to.equal(
      true
    );
    (el as unknown as { repaintHighlights(): void }).repaintHighlights();
    // No throw -- repaintHighlights() must bail out cleanly with nothing to paint into yet.
  });
});

// `--lr-code-block-tab-size` is shared with `<lr-code-block>`/`<lr-code-editor>` so all three code
// surfaces agree on tab width. `<lr-markdown-core>` is a *sibling* of `<lr-code-block>`, not a
// descendant, so the default has to be declared in this component's own stylesheet too -- one
// `:host` declaration cannot reach across to another custom element.
describe("tab width (--lr-code-block-tab-size)", () => {
  const fencedPre = async (style = ""): Promise<HTMLElement> => {
    const el = (await fixture(
      html`<lr-markdown-core
        content=${"```\n\tone\n\t\ttwo\n```"}
        style=${style}
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="code-block"]') !== null,
      "never rendered",
      {
        timeout: 4000,
      }
    );
    return el.shadowRoot!.querySelector('[part="code-block"]') as HTMLElement;
  };

  it('defaults to 2 on [part="code-block"], matching lr-code-block and lr-code-editor', async () => {
    expect(getComputedStyle(await fencedPre()).tabSize).to.equal("2");
  });

  it("renders a tab-indented fenced block at the width the token asks for", async () => {
    expect(
      getComputedStyle(await fencedPre("--lr-code-block-tab-size: 5")).tabSize
    ).to.equal("5");
  });

  it("is accessible with a custom tab size on a tab-indented fenced block", async () => {
    const el = (await fixture(
      html`<lr-markdown-core
        content=${"```\n\tone\n\t\ttwo\n```"}
        style="--lr-code-block-tab-size: 4"
      ></lr-markdown-core>`
    )) as LyraMarkdownCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="code-block"]') !== null,
      "never rendered",
      {
        timeout: 4000,
      }
    );
    await expect(el).to.be.accessible();
  });
});

describe("lean/full parity with <lr-markdown>", () => {
  /** A document exercising every renderer override the two variants share -- headings (with the
   *  slug/`heading-anchors` path), paragraphs, emphasis, ordered/unordered lists, inline code, a
   *  GFM table, a blockquote, an internal and an external link, an image, and raw HTML. Fenced
   *  code is deliberately absent: *which* shiki loader highlights it is the one axis the two
   *  variants are supposed to differ on. */
  const parityContent = `# Title

Intro **bold**, _em_ and \`inline\` text.

## Section "Two"

1. first
2. second

- alpha
- beta

> quoted

| a | b |
| :--- | ---: |
| 1 | 2 |

[docs](/docs/start "Docs title") and [ext](https://example.com/x?a=1&b=2).

![alt *text*](https://example.com/pic.png "Pic title")

<span data-raw>raw</span>
`;

  async function renderedHtmlFor(
    tag: "lr-markdown" | "lr-markdown-core"
  ): Promise<{
    html: string;
    headings: string;
    ariaBusy: string | null;
    contentAttributes: string;
  }> {
    const el = (await fixture(
      html`<div>
        ${tag === "lr-markdown"
          ? html`<lr-markdown
              heading-anchors
              internal-link-prefix="/docs/"
              .content=${parityContent}
            ></lr-markdown>`
          : html`<lr-markdown-core
              heading-anchors
              internal-link-prefix="/docs/"
              .content=${parityContent}
            ></lr-markdown-core>`}
      </div>`
    )) as HTMLElement;
    const host = el.querySelector(tag) as LyraMarkdownCore;
    await host.updateComplete;
    await waitUntil(
      () => host.shadowRoot!.querySelector('[part="table"]') !== null,
      `${tag} never rendered`,
      {
        timeout: 4000,
      }
    );
    const content = host.shadowRoot!.querySelector(
      '[part="content"]'
    ) as HTMLElement;
    return {
      html: content.innerHTML,
      headings: JSON.stringify(host.getHeadingTree()),
      ariaBusy: host.getAttribute("aria-busy"),
      contentAttributes: [...content.attributes]
        .map((attr) => `${attr.name}=${attr.value}`)
        .sort()
        .join("|"),
    };
  }

  // The two class files previously duplicated roughly twenty behavior-heavy method bodies. This
  // pins the *observable* result of routing both through `markdown-base.class.ts` rather than assuming
  // the extraction preserved parity -- every renderer override, the heading outline, the
  // `aria-busy` contract and the `[part="content"]` attribute set have to keep matching exactly.
  it("renders an identical document, heading outline and content wrapper", async () => {
    const full = await renderedHtmlFor("lr-markdown");
    const lean = await renderedHtmlFor("lr-markdown-core");
    expect(lean.html).to.equal(full.html);
    expect(lean.headings).to.equal(full.headings);
    expect(lean.ariaBusy).to.equal(full.ariaBusy);
    expect(lean.contentAttributes).to.equal(full.contentAttributes);
  });

  it("falls back to plain text identically for an empty document", async () => {
    const both = await Promise.all(
      (["lr-markdown", "lr-markdown-core"] as const).map(async (tag) => {
        const wrapper = (await fixture(
          html`<div>
            ${tag === "lr-markdown"
              ? html`<lr-markdown></lr-markdown>`
              : html`<lr-markdown-core></lr-markdown-core>`}
          </div>`
        )) as HTMLElement;
        const host = wrapper.querySelector(tag) as LyraMarkdownCore;
        await host.updateComplete;
        const content = host.shadowRoot!.querySelector(
          '[part="content"]'
        ) as HTMLElement;
        return `${content.hasAttribute("data-fallback")}|${content.hasAttribute(
          "tabindex"
        )}|${host.getAttribute("aria-busy")}`;
      })
    );
    expect(both[1]).to.equal(both[0]);
  });
});

it("paints highlighted fenced code from --shiki-dark once the resolved tokens are a dark scheme", async () => {
  const LIGHT = "#24292f";
  const DARK = "#e6edf3";
  // Exactly the shape tokenizeMarkdownHighlight() caches -- Shiki's palette as inert data
  // attributes, restored to an inline `color:<light>;--shiki-dark:<dark>` after sanitization.
  const cached = `<pre part="code-block"><code class="language-ts"><span data-lr-shiki-light="${LIGHT}" data-lr-shiki-dark="${DARK}">x</span></code></pre>\n`;

  const wrapper = (await fixture(html`
    <div data-lr-theme-scope
      style="--lr-theme-color-text-normal:#f2f2f2; --lr-theme-color-surface-default:#1a1a1a;"
    >
      <lr-markdown-core></lr-markdown-core>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-markdown-core") as LyraMarkdownCore;
  (el as unknown as { highlightCache: Map<string, string>; setCachedHighlight(key: string, html: string): void; getCachedHighlight(key: string): string | undefined }).setCachedHighlight(
    markdownHighlightKey("ts", "x\n"),
    cached
  );
  el.content = "```ts\nx\n```";
  await waitUntil(
    () => el.shadowRoot!.querySelector('[part="code-block"] span') !== null,
    "the cached highlighted block never rendered",
    { timeout: 4000 }
  );

  const content = el.shadowRoot!.querySelector('[part="content"]')!;
  const span = el.shadowRoot!.querySelector(
    '[part="code-block"] span'
  ) as HTMLElement;
  expect(content.getAttribute("data-dark-theme")).to.equal("true");
  expect(getComputedStyle(span).color).to.not.equal(span.style.color);

  const probe = document.createElement("span");
  probe.style.color = span.style.getPropertyValue("--shiki-dark").trim();
  content.appendChild(probe);
  const expected = getComputedStyle(probe).color;
  probe.remove();
  expect(getComputedStyle(span).color).to.equal(expected);
});

it("restores trusted-mode Shiki styles and resolves contextual modern colors", async () => {
  const cached =
    '<pre part="code-block"><code class="language-ts"><span data-lr-shiki-light="#24292f" data-lr-shiki-dark="#e6edf3">x</span></code></pre>\n';
  const wrapper = (await fixture(html`
    <div data-lr-theme-scope
      style="color:#f2f2f2; --lr-theme-color-text-normal:currentColor; --lr-theme-color-surface-default:oklch(12% 0 0);"
    >
      <lr-markdown-core html-mode="trusted"></lr-markdown-core>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-markdown-core") as LyraMarkdownCore;
  (el as unknown as { highlightCache: Map<string, string>; setCachedHighlight(key: string, html: string): void; getCachedHighlight(key: string): string | undefined }).setCachedHighlight(
    markdownHighlightKey("ts", "x\n"),
    cached
  );
  el.content = "```ts\nx\n```";
  await waitUntil(
    () => el.shadowRoot!.querySelector('[part="code-block"] span') !== null
  );
  const content = el.shadowRoot!.querySelector('[part="content"]')!;
  const span = el.shadowRoot!.querySelector(
    '[part="code-block"] span'
  ) as HTMLElement;
  expect(content.getAttribute("data-dark-theme")).to.equal("true");
  expect(span.style.color).to.not.equal("");
  expect(span.getAttribute("data-lr-shiki-light")).to.equal(null);
});

it("refreshes the core highlighted palette after a live CSSOM theme mutation", async () => {
  const cached =
    '<pre part="code-block"><code class="language-ts"><span data-lr-shiki-light="#24292f" data-lr-shiki-dark="#e6edf3">x</span></code></pre>\n';
  const wrapper = (await fixture(html`
    <div data-lr-theme-scope
      style="--lr-theme-color-text-normal:#202020; --lr-theme-color-surface-default:#f8f8f8;"
    >
      <lr-markdown-core></lr-markdown-core>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-markdown-core") as LyraMarkdownCore;
  (el as unknown as { highlightCache: Map<string, string>; setCachedHighlight(key: string, html: string): void; getCachedHighlight(key: string): string | undefined }).setCachedHighlight(
    markdownHighlightKey("ts", "x\n"),
    cached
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

it("inherits the documented --lr-markdown-font-mono hook in the core variant", async () => {
  const wrapper = (await fixture(html`
    <div style="--lr-markdown-font-mono:'Courier New';">
      <lr-markdown-core content=${"`code`"}></lr-markdown-core>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-markdown-core") as LyraMarkdownCore;
  await waitUntil(
    () => el.shadowRoot!.querySelector('[part="inline-code"]') !== null
  );
  const code = el.shadowRoot!.querySelector(
    '[part="inline-code"]'
  ) as HTMLElement;
  expect(getComputedStyle(code).fontFamily).to.contain("Courier New");
});

it('does not recognize a GFM table while without-gfm is set (regression)', async () => {
  const el = (await fixture(html`<lr-markdown-core></lr-markdown-core>`)) as LyraMarkdownCore;
  el.withoutGfm = true;
  el.content = '| a | b |\n| --- | --- |\n| 1 | 2 |\n';
  await el.updateComplete;
  await waitUntil(
    () => (el as unknown as { renderedHtml: string | null }).renderedHtml !== null,
  );
  expect(el.shadowRoot!.querySelector('[part="table"]') == null).to.be.true;
});

it('recognizes a GFM table with without-gfm unset (regression)', async () => {
  const el = (await fixture(html`<lr-markdown-core></lr-markdown-core>`)) as LyraMarkdownCore;
  expect(el.withoutGfm).to.equal(false);
  el.content = '| a | b |\n| --- | --- |\n| 1 | 2 |\n';
  await el.updateComplete;
  await waitUntil(
    () => (el as unknown as { renderedHtml: string | null }).renderedHtml !== null,
  );
  expect(el.shadowRoot!.querySelector('[part="table"]')).to.exist;
});

describe('shiki engine seam public reachability', () => {
  it('re-exports setShikiCoreEngine from the public lr-markdown-core.js entry, not only shiki-types.js', async () => {
    // A consumer asked for a callable engine seam. Before this, the function was
    // only importable from the internal `shiki-types.js` support module, which has no
    // package.json#exports entry at all -- so no consumer-supported path could ever reach it.
    const entry = (await import('../../lr-markdown-core.js')) as { setShikiCoreEngine?: unknown };
    expect(typeof entry.setShikiCoreEngine).to.equal('function');
  });
});

describe('maxHeight', () => {
  it('applies no maximum block size by default, unchanged from before maxHeight existed', async () => {
    const el = (await fixture(html`<lr-markdown-core content="hi"></lr-markdown-core>`)) as LyraMarkdownCore;
    await waitUntil(() => !el.shadowRoot!.querySelector('[part="content"]')!.hasAttribute('data-fallback'));
    const content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;
    expect(getComputedStyle(content).maxBlockSize).to.equal('none');
  });

  it('respects max-height by setting the scoped custom property on the content part', async () => {
    const el = (await fixture(html`<lr-markdown-core content="hi"></lr-markdown-core>`)) as LyraMarkdownCore;
    el.maxHeight = '10rem';
    await el.updateComplete;
    const content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;
    expect(content.style.getPropertyValue('--lr-markdown-max-height')).to.equal('10rem');
  });

  it('rejects declaration-breaking maxHeight values but accepts a var() passthrough', async () => {
    const el = (await fixture(html`<lr-markdown-core content="hi"></lr-markdown-core>`)) as LyraMarkdownCore;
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
    const el = (await fixture(html`<lr-markdown-core .content=${manyParagraphs}></lr-markdown-core>`)) as LyraMarkdownCore;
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
      html`<lr-markdown-core style="--lr-markdown-max-height: 120px" .content=${manyParagraphs}></lr-markdown-core>`,
    )) as LyraMarkdownCore;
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

describe('Shiki highlight style restoration hardening (core)', () => {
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
      const el = (await fixture(html`<lr-markdown-core></lr-markdown-core>`)) as LyraMarkdownCore;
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
    const el = (await fixture(html`<lr-markdown-core></lr-markdown-core>`)) as LyraMarkdownCore;
    el.content = '<span id="authored-shiki-core" data-lr-shiki-light="#ffffff">x</span>';
    await waitUntil(() => el.shadowRoot!.querySelector('#authored-shiki-core') !== null);
    const span = el.shadowRoot!.querySelector('#authored-shiki-core') as HTMLElement;
    expect(span.hasAttribute('style')).to.equal(false);
    expect(span.style.color).to.equal('');
  });

  it('restores Shiki palette styles in sanitize, escape, and trusted modes without corrupting trusted SVG', async () => {
    for (const mode of ['sanitize', 'escape', 'trusted'] as const) {
      const el = (await fixture(html`<lr-markdown-core></lr-markdown-core>`)) as LyraMarkdownCore;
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

assertMarkdownTemplateWhitespace('lr-markdown-core');

it('keeps the declared default for a blank numeric attribute instead of coercing it to 0', async () => {
  const el = await fixture(html`<lr-markdown-core tab-size=""></lr-markdown-core>`);
  const props = el as unknown as Record<string, unknown>;
  expect(['tabSize'].map((key) => props[key])).to.deep.equal([4]);
});

it('ignores Object.prototype keys as fence languages when languages is a plain object', async () => {
  const el = await fixture<LyraMarkdownCore>(html`<lr-markdown-core></lr-markdown-core>`);
  el.content = '```constructor\nconst a = 1;\n```\n\n```toString\nconst b = 2;\n```\n\n```hasOwnProperty\nconst c = 3;\n```';
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="code-block"]').length === 3);
  await el.updateComplete;
  const blocks = [...el.shadowRoot!.querySelectorAll('[part="code-block"]')];
  expect(blocks.map((block) => block.textContent?.trim())).to.deep.equal([
    'const a = 1;',
    'const b = 2;',
    'const c = 3;',
  ]);
  expect(el.shadowRoot!.querySelectorAll('[part="code-block"] span').length).to.equal(0);
});
