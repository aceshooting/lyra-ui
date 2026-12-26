import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { fixture, fixtureSync, expect, html, waitUntil, oneEvent, aTimeout } from '@open-wc/testing';
import '../../lr-markdown.js';
import type { LyraMarkdown } from '../../lr-markdown.js';
import { LyraMarkdown as LyraMarkdownClass } from './markdown.class.js';
import { loadMarkdownDeps } from './markdown-loader.js';
import { assertMarkdownTemplateWhitespace } from '../../../../test/contracts/markdown-template-whitespace.js';
import { supportsCustomHighlights } from '../../../internal/text-highlights.js';
import { scopeFromElement } from '../../../internal/text-quote.js';
import { createTextQuoteIndex } from '../../../internal/text-quote-index.js';
import { applyMarkdownFragmentAnchor, applyMarkdownTextQuoteAnchor } from './markdown-quote-runtime.js';
import {
  internalLinkHrefFrom,
  MarkdownOwnedAnimationFrameController,
  type PendingHighlight,
} from './markdown-shared.js';
import { highlightPainted } from '../../../../test/markdown-fixtures.js';

const richSample = `# Heading

Some **bold** text with a [link](https://example.com/docs).

> A quote worth reading.

\`\`\`ts
const x = 1;
\`\`\`

| a | b |
| --- | --- |
| 1 | 2 |
`;

// Blocks in the test suite from ever navigating the actual test page/opening
// a real tab, regardless of whether the component's own preventDefault()
// logic behaves as expected — belt-and-suspenders around every real .click().
function withNavigationBlocked<T>(run: () => T): T {
  const blockNav = (e: Event) => e.preventDefault();
  document.addEventListener("click", blockNav);
  try {
    return run();
  } finally {
    document.removeEventListener("click", blockNav);
  }
}

it("explains how to preload the optional parser when getMarked() is called cold", () => {
  expect(() => LyraMarkdownClass.getMarked()).to.throw(
    "await preloadMarkdown() first"
  );
});

it("clears aria-busy when optional-peer loading settles without changing the fallback render", async () => {
  const el = (await fixture(
    html`<lr-markdown></lr-markdown>`
  )) as LyraMarkdown;
  await loadMarkdownDeps();
  await el.updateComplete;
  const originalRenderMarkdown = LyraMarkdownClass.prototype.renderMarkdown;
  LyraMarkdownClass.prototype.renderMarkdown = function (): void {};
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
    LyraMarkdownClass.prototype.renderMarkdown = originalRenderMarkdown;
  }
});

it("is accessible with no content set", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  await expect(el).to.be.accessible();
});

it("is accessible once populated, richly-formatted content has rendered", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  el.content = richSample;
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelector('[part="table"]') !== null
  );
  await expect(el).to.be.accessible();
});

it("only makes non-empty document content focusable and forwards a host aria-label", async () => {
  const el = (await fixture(
    html`<lr-markdown aria-label="Assistant response"></lr-markdown>`
  )) as LyraMarkdown;
  let content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;
  expect(content.getAttribute("role")).to.equal("document");
  expect(content.hasAttribute("tabindex")).to.be.false;
  expect(content.getAttribute("aria-label")).to.equal("Assistant response");

  el.content = "Response body";
  await el.updateComplete;
  content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;
  expect(content.getAttribute("tabindex")).to.equal("0");
});

it("uses logical size containment and an internal overflow surface at a narrow allocation", async () => {
  const el = (await fixture(html`
    <lr-markdown
      style="inline-size: 320px; max-inline-size: 100%;"
      .content=${"| Very long heading | Another very long heading |\n| --- | --- |\n| alpha | beta |\n\n```\n" +
      'const unbroken = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";\n```'}
    ></lr-markdown>
  `)) as LyraMarkdown;
  await waitUntil(
    () => el.shadowRoot!.querySelector('[part="table"]') !== null
  );
  const content = el.shadowRoot!.querySelector(
    '[part="content"]'
  ) as HTMLElement;

  expect(getComputedStyle(el).minInlineSize).to.equal("0px");
  expect(getComputedStyle(el).maxInlineSize).to.equal("100%");
  expect(getComputedStyle(content).minInlineSize).to.equal("0px");
  expect(getComputedStyle(content).minBlockSize).to.equal("0px");
  expect(getComputedStyle(content).maxInlineSize).to.equal("100%");
  expect(getComputedStyle(content).overflowInline).to.equal("auto");
  // Allows internal vertical scrolling whenever a consumer caps block size via
  // --lr-markdown-max-height in CSS or via the max-height attribute.
  expect(getComputedStyle(content).overflowBlock).to.equal('auto');
});

it("parses GFM tables, code blocks, links, headings, and blockquotes with part attributes injected, sanitized by default", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  let fired = false;
  el.addEventListener("lr-render-error", () => (fired = true));
  el.content = richSample;
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelector('[part="table"]') !== null
  );

  expect(fired, "no lr-render-error should fire on a clean render").to.be.false;
  expect(el.shadowRoot!.querySelector('[part="heading"]')).to.exist;
  expect(el.shadowRoot!.querySelector('[part="code-block"]')).to.exist;
  expect(el.shadowRoot!.querySelector('[part="link"]')).to.exist;
  expect(el.shadowRoot!.querySelector('[part="blockquote"]')).to.exist;
  expect(el.shadowRoot!.querySelector('[part="table"]')).to.exist;
  expect(
    el
      .shadowRoot!.querySelector('[part="content"]')!
      .hasAttribute("data-fallback")
  ).to.be.false;
});

for (const htmlMode of ["sanitize", "escape", "trusted"] as const) {
  it(`gives each disabled GFM task checkbox its own primary inline-text label in ${htmlMode} mode`, async () => {
    const el = (await fixture(
      html`<lr-markdown
        .htmlMode=${htmlMode}
        .content=${`- [x] **Own "primary"** [linked text](/docs/link) and \`code\`
  - [ ] Nested task text`}
      ></lr-markdown>`
    )) as LyraMarkdown;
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

it("defaults tabSize to four and reparses leading tabs when tab-size changes", async () => {
  const el = (await fixture(
    html`<lr-markdown .content=${"Intro\n\n\tIndented line"}></lr-markdown>`
  )) as LyraMarkdown;
  expect(el.tabSize).to.equal(4);
  await waitUntil(
    () => el.shadowRoot!.querySelectorAll('[part="code-block"]').length === 1
  );

  el.tabSize = 2;
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelectorAll('[part="code-block"]').length === 0
  );
  expect(el.shadowRoot!.querySelectorAll('[part="paragraph"]').length).to.equal(
    2
  );
  expect(
    el.shadowRoot!.querySelector('[part="content"]')!.textContent
  ).to.contain("Indented line");
});

it("guards a non-finite tab-size attribute and falls back to the documented width of four", async () => {
  const el = (await fixture(
    html`<lr-markdown
      tab-size="Infinity"
      .content=${"\tIndented line"}
    ></lr-markdown>`
  )) as LyraMarkdown;
  expect(el.tabSize).to.equal(Infinity);
  await waitUntil(
    () => el.shadowRoot!.querySelectorAll('[part="code-block"]').length === 1
  );
});

it("exposes an instance-owned marked parser and a public renderMarkdown() refresh method", async () => {
  const first = (await fixture(
    html`<lr-markdown></lr-markdown>`
  )) as LyraMarkdown;
  const second = (await fixture(
    html`<lr-markdown></lr-markdown>`
  )) as LyraMarkdown;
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
          return source.replace("CONFIGURED_TOKEN", "**configured parser**");
        },
      },
    });
    second.content = "CONFIGURED_TOKEN";
    await second.updateComplete;
    first.content = "CONFIGURED_TOKEN";
    expect(first.renderMarkdown()).to.equal(undefined);
    await first.updateComplete;
    await waitUntil(
      () => first.shadowRoot!.querySelectorAll("strong").length === 1
    );
    expect(first.shadowRoot!.querySelector("strong")!.textContent).to.equal(
      "configured parser"
    );
    expect(second.shadowRoot!.querySelector("strong") === null).to.be.true;
  } finally {
    Reflect.set(parser, 'defaults', originalDefaults);
  }
});

it("implements getMarked() and updateAll() with the shared compatibility parser", async () => {
  await loadMarkdownDeps();
  const first = (await fixture(
    html`<lr-markdown content="GLOBAL_TOKEN"></lr-markdown>`
  )) as LyraMarkdown;
  const second = (await fixture(
    html`<lr-markdown content="GLOBAL_TOKEN"></lr-markdown>`
  )) as LyraMarkdown;
  await waitUntil(
    () => first.marked !== undefined && second.marked !== undefined
  );
  const parser = LyraMarkdownClass.getMarked();
  expect(LyraMarkdownClass.getMarked()).to.equal(parser);
  const originalDefaults = parser.defaults;
  try {
    parser.use({
      hooks: {
        preprocess: (source: string) =>
          source.replace("GLOBAL_TOKEN", "**global parser**"),
      },
    });
    expect(LyraMarkdownClass.updateAll()).to.equal(undefined);
    await Promise.all([first.updateComplete, second.updateComplete]);
    expect(first.shadowRoot!.querySelector("strong")?.textContent).to.equal(
      "global parser"
    );
    expect(second.shadowRoot!.querySelector("strong")?.textContent).to.equal(
      "global parser"
    );
  } finally {
    Reflect.set(parser, 'defaults', originalDefaults);
    LyraMarkdownClass.updateAll();
  }
});

it("does not recognize a GFM table while without-gfm is set", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  el.withoutGfm = true;
  el.content = "| a | b |\n| --- | --- |\n| 1 | 2 |\n";
  await el.updateComplete;
  await waitUntil(
    () =>
      (el as unknown as { renderedHtml: string | null }).renderedHtml !== null
  );
  expect(el.shadowRoot!.querySelector('[part="table"]') == null).to.be.true;
});

it("strips inline event-handler attributes in the default sanitize HTML mode", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  el.content = 'hi <img alt="test" onerror="window.__lyraMarkdownXss = true">';
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector("img") !== null);

  const img = el.shadowRoot!.querySelector("img")!;
  expect(img.getAttribute("onerror")).to.equal(null);
  expect(
    (window as unknown as { __lyraMarkdownXss?: boolean }).__lyraMarkdownXss
  ).to.equal(undefined);
});

it("strips authored inline styles from sanitized content", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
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

it("renders trusted raw HTML when htmlMode is explicitly trusted", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  el.htmlMode = "trusted";
  el.content =
    'hi <img alt="test" onerror="window.__lyraMarkdownXssOptOut = true">';
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector("img") !== null);

  const img = el.shadowRoot!.querySelector("img")!;
  expect(img.getAttribute("onerror")).to.equal(
    "window.__lyraMarkdownXssOptOut = true"
  );
  const content = el.shadowRoot!.querySelector(
    '[part="content"]'
  ) as HTMLElement;
  expect(getComputedStyle(content).contain).to.equal("paint");
});

it('renders trusted raw HTML when html-mode="trusted" is written in plain HTML', async () => {
  const el = (await fixture(
    html`<lr-markdown html-mode="trusted"></lr-markdown>`
  )) as LyraMarkdown;
  expect(el.htmlMode).to.equal("trusted");
  el.content =
    'hi <img alt="test" onerror="window.__lyraMarkdownXssAttrOptOut = true">';
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector("img") !== null);

  const img = el.shadowRoot!.querySelector("img")!;
  expect(img.getAttribute("onerror")).to.equal(
    "window.__lyraMarkdownXssAttrOptOut = true"
  );
});

it("renders embedded raw HTML as visible escaped text in escape mode", async () => {
  const el = (await fixture(
    html`<lr-markdown html-mode="escape"></lr-markdown>`
  )) as LyraMarkdown;
  el.content =
    'hi <img alt="test" onerror="window.__lyraMarkdownEscapeTest = true">';
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelector('[part="content"]') !== null
  );
  expect(el.shadowRoot!.querySelector("img") == null).to.equal(true);
  expect(
    el.shadowRoot!.querySelector('[part="content"]')!.textContent
  ).to.include(
    '<img alt="test" onerror="window.__lyraMarkdownEscapeTest = true">'
  );
  expect(
    (window as unknown as { __lyraMarkdownEscapeTest?: boolean })
      .__lyraMarkdownEscapeTest
  ).to.be.undefined;
});

it("defaults htmlMode to sanitize", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  expect(el.htmlMode).to.equal("sanitize");
  el.content = "hi <em>there</em>";
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector("em") !== null);
  expect(el.shadowRoot!.querySelector("em")!.textContent).to.equal("there");
});

it('applies link-target and forces rel="noopener noreferrer" on every rendered link, surviving sanitization', async () => {
  const el = (await fixture(
    html`<lr-markdown link-target="_self"></lr-markdown>`
  )) as LyraMarkdown;
  el.content = "[docs](https://example.com/docs)";
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);

  const a = el.shadowRoot!.querySelector("a")!;
  expect(a.getAttribute("target")).to.equal("_self");
  expect(a.getAttribute("rel")).to.equal("noopener noreferrer");
  expect(a.getAttribute("part")).to.equal("link");
});

it('forces rel="noopener noreferrer" onto a raw HTML anchor carrying target, merging a hostile authored rel, in the default sanitize html mode', async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  el.content =
    'click <a href="https://evil.example" target="_blank" rel="opener">here</a>';
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);

  const a = el.shadowRoot!.querySelector("a")!;
  expect(a.getAttribute("target")).to.equal("_blank");
  const relTokens = (a.getAttribute("rel") ?? "").split(/\s+/).filter(Boolean);
  expect(relTokens).to.include("noopener");
  expect(relTokens).to.include("noreferrer");
  expect(relTokens).to.not.include("opener");
});

it('forces rel="noopener noreferrer" onto a raw HTML anchor carrying target, with no authored rel, in html-mode="trusted"', async () => {
  const el = (await fixture(
    html`<lr-markdown html-mode="trusted"></lr-markdown>`
  )) as LyraMarkdown;
  el.content = 'click <a href="https://evil.example" target="_blank">here</a>';
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);

  const a = el.shadowRoot!.querySelector("a")!;
  expect(a.getAttribute("target")).to.equal("_blank");
  const relTokens = (a.getAttribute("rel") ?? "").split(/\s+/).filter(Boolean);
  expect(relTokens).to.include("noopener");
  expect(relTokens).to.include("noreferrer");
});

for (const mode of ["sanitize", "trusted"]) {
  it(`guards a named-target raw anchor whose title contains ">" in html-mode="${mode}"`, async () => {
    const el = (await fixture(
      html`<lr-markdown html-mode=${mode}></lr-markdown>`
    )) as LyraMarkdown;
    el.content = 'go <a href="https://evil.example" title="x>y" target="win1">here</a>';
    await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);

    const a = el.shadowRoot!.querySelector("a")!;
    expect(a.getAttribute("target")).to.equal("win1");
    expect(a.getAttribute("rel")).to.equal("noopener noreferrer");
  });
}

it('defaults link-target to "_blank"', async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  expect(el.linkTarget).to.equal("_blank");
  el.content = "[docs](https://example.com/docs)";
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);
  expect(el.shadowRoot!.querySelector("a")!.getAttribute("target")).to.equal(
    "_blank"
  );
});

it("intercepts a click on a link whose href matches internal-link-prefix and fires lr-link-activate with the click prevented", async () => {
  const el = (await fixture(
    html`<lr-markdown internal-link-prefix="/docs/"></lr-markdown>`
  )) as LyraMarkdown;
  el.content = "[setup](/docs/setup)";
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);
  const a = el.shadowRoot!.querySelector("a")!;

  const listener = oneEvent(el, "lr-link-activate");
  withNavigationBlocked(() => a.click());
  const { detail } = await listener;
  expect(detail).to.deep.equal({ href: "/docs/setup" });
});

it("does not fire lr-link-activate for an ordinary external link", async () => {
  const el = (await fixture(
    html`<lr-markdown internal-link-prefix="/docs/"></lr-markdown>`
  )) as LyraMarkdown;
  el.content = "[site](https://example.com)";
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);
  const a = el.shadowRoot!.querySelector("a")!;

  let fired = false;
  el.addEventListener("lr-link-activate", () => (fired = true));
  withNavigationBlocked(() => a.click());
  // No event to await — give the (synchronous) click handler a turn, then assert it never fired.
  await el.updateComplete;
  expect(fired).to.be.false;
});

it("does not intercept any link when internal-link-prefix is unset", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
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

it("recognizes an internal anchor from a foreign window composed path", () => {
  const iframe = document.createElement("iframe");
  document.body.appendChild(iframe);
  try {
    const anchor = iframe.contentDocument!.createElement("a");
    anchor.setAttribute("href", "/docs/foreign");
    const event = { composedPath: () => [anchor] } as unknown as MouseEvent;

    expect(internalLinkHrefFrom(event, "/docs/")).to.equal("/docs/foreign");
  } finally {
    iframe.remove();
  }
});

it("uses the rendered root window for reduced-motion fragment and text-quote scrolling", () => {
  const iframe = document.createElement("iframe");
  document.body.appendChild(iframe);
  const foreignWindow = iframe.contentWindow!;
  const originalMainMatchMedia = window.matchMedia;
  const originalForeignMatchMedia = foreignWindow.matchMedia;
  let mainQueries = 0;
  let foreignQueries = 0;
  window.matchMedia = ((query: string) => {
    mainQueries++;
    return { matches: false, media: query } as MediaQueryList;
  }) as typeof window.matchMedia;
  foreignWindow.matchMedia = ((query: string) => {
    foreignQueries++;
    return { matches: true, media: query } as MediaQueryList;
  }) as typeof foreignWindow.matchMedia;

  try {
    const root = iframe.contentDocument!.createElement("div");
    root.innerHTML =
      '<h2 id="foreign-section">Foreign section</h2><p>The quick brown fox</p>';
    iframe.contentDocument!.body.appendChild(root);
    const heading = root.querySelector("h2") as HTMLElement;
    const paragraph = root.querySelector("p") as HTMLElement;
    let headingBehavior: ScrollBehavior | undefined;
    let paragraphBehavior: ScrollBehavior | undefined;
    heading.scrollIntoView = (options?: boolean | ScrollIntoViewOptions) => {
      if (typeof options === "object") headingBehavior = options.behavior;
    };
    paragraph.scrollIntoView = (options?: boolean | ScrollIntoViewOptions) => {
      if (typeof options === "object") paragraphBehavior = options.behavior;
    };

    expect(
      applyMarkdownFragmentAnchor(
        root,
        { kind: "fragment", id: "foreign-section" },
        [{ id: "foreign-section", label: "Foreign section", level: 2 }]
      )
    ).to.be.true;
    expect(
      applyMarkdownTextQuoteAnchor(root, {
        kind: "text-quote",
        quote: "brown fox",
      }, createTextQuoteIndex(scopeFromElement(root)))
    ).to.be.true;
    expect(headingBehavior).to.equal("instant");
    expect(paragraphBehavior).to.equal("instant");
    expect(foreignQueries).to.equal(2);
    expect(mainQueries).to.equal(0);
  } finally {
    window.matchMedia = originalMainMatchMedia;
    foreignWindow.matchMedia = originalForeignMatchMedia;
    iframe.remove();
  }
});

it("uses non-animated anchor scrolling when the rendered root document has no window", () => {
  const detachedDocument =
    document.implementation.createHTMLDocument("detached");
  const root = detachedDocument.createElement("div");
  root.innerHTML = '<h2 id="detached-section">Detached section</h2>';
  detachedDocument.body.appendChild(root);
  const heading = root.querySelector("h2") as HTMLElement;
  let behavior: ScrollBehavior | undefined;
  heading.scrollIntoView = (options?: boolean | ScrollIntoViewOptions) => {
    if (typeof options === "object") behavior = options.behavior;
  };

  expect(
    applyMarkdownFragmentAnchor(
      root,
      { kind: "fragment", id: "detached-section" },
      [{ id: "detached-section", label: "Detached section", level: 2 }]
    )
  ).to.be.true;
  expect(behavior).to.equal("instant");
});

it("percent-encodes a link href that needs it, matching marked's own default renderer", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  el.content = "[t](café.md)";
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);
  expect(el.shadowRoot!.querySelector("a")!.getAttribute("href")).to.equal(
    "caf%C3%A9.md"
  );
});

it("does not double-encode a link href that is already percent-encoded", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  el.content = "[t](a%20b.md)";
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);
  expect(el.shadowRoot!.querySelector("a")!.getAttribute("href")).to.equal(
    "a%20b.md"
  );
});

it("drops the anchor and renders only the link text when the href is malformed (lone surrogate)", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  el.content = "[a](\uD800)";
  await el.updateComplete;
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

it('adds scope="col" to every rendered table header cell', async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  el.content = richSample;
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelector('[part="table"]') !== null
  );
  const ths = el.shadowRoot!.querySelectorAll('[part="table"] th');
  expect(ths.length).to.be.greaterThan(0);
  ths.forEach((th) => expect(th.getAttribute("scope")).to.equal("col"));
});

it('renders an <img> from source markdown with part="img"', async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  el.content = "![alt text](https://example.com/pic.png)";
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector("img") !== null);

  const img = el.shadowRoot!.querySelector("img")!;
  expect(img.getAttribute("part")).to.equal("img");
  expect(img.getAttribute("src")).to.equal("https://example.com/pic.png");
  expect(img.getAttribute("alt")).to.equal("alt text");
});

it("drops an <img> (rendering the escaped alt text) when its href is malformed (lone surrogate)", async () => {
  const el = (await fixture(
    html`<lr-markdown content=${"![alt](\uD800)"}></lr-markdown>`
  )) as LyraMarkdown;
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

it("renders a title attribute on a link and an image when the source supplies one", async () => {
  const el = (await fixture(
    html`<lr-markdown
      content=${'[docs](https://example.com "Docs title")\n\n![alt](https://example.com/pic.png "Pic title")'}
    ></lr-markdown>`
  )) as LyraMarkdown;
  await waitUntil(() => el.shadowRoot!.querySelector("img") !== null);
  expect(el.shadowRoot!.querySelector("a")!.getAttribute("title")).to.equal(
    "Docs title"
  );
  expect(el.shadowRoot!.querySelector("img")!.getAttribute("title")).to.equal(
    "Pic title"
  );
});

it("adds an align attribute to an aligned table header cell, and omits <tbody> for a header-only table", async () => {
  const el = (await fixture(
    html`<lr-markdown content=${"| a | b |\n| :--- | ---: |\n"}></lr-markdown>`
  )) as LyraMarkdown;
  await waitUntil(
    () => el.shadowRoot!.querySelector('[part="table"]') !== null
  );
  const ths = el.shadowRoot!.querySelectorAll('[part="table"] th');
  expect(ths[0]!.getAttribute("align")).to.equal("left");
  expect(ths[1]!.getAttribute("align")).to.equal("right");
  expect(el.shadowRoot!.querySelector('[part="table"] tbody') == null).to.be
    .true;
});

it("renders a 4-space indented code block (marked pre-escapes it; token.escaped is true)", async () => {
  const el = (await fixture(
    html`<lr-markdown content=${"    <div>indented</div>"}></lr-markdown>`
  )) as LyraMarkdown;
  await waitUntil(
    () => el.shadowRoot!.querySelector('[part="code-block"]') !== null
  );
  const code = el.shadowRoot!.querySelector('[part="code-block"] code')!;
  expect(code.textContent).to.equal("<div>indented</div>\n");
  expect(el.shadowRoot!.querySelector('[part="code-block"] div') == null).to.be
    .true;
});

it("defaults heading-offset to 0, preserving today's exact <h${depth}> output", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  expect(el.headingOffset).to.equal(0);
  el.content = "# one\n\n## two\n";
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelector('[part="heading"]') !== null
  );
  const headings = el.shadowRoot!.querySelectorAll('[part="heading"]');
  expect(headings[0]!.tagName).to.equal("H1");
  expect(headings[1]!.tagName).to.equal("H2");
});

it("shifts every rendered heading by heading-offset, clamped at h6", async () => {
  const el = (await fixture(
    html`<lr-markdown heading-offset="2"></lr-markdown>`
  )) as LyraMarkdown;
  el.content = "# one\n\n## two\n\n###### deep\n";
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelector('[part="heading"]') !== null
  );
  const headings = el.shadowRoot!.querySelectorAll('[part="heading"]');
  expect(headings[0]!.tagName).to.equal("H3");
  expect(headings[1]!.tagName).to.equal("H4");
  expect(
    headings[2]!.tagName,
    "a source h6 clamps at h6 rather than overflowing"
  ).to.equal("H6");
});

it("normalizes a NaN heading-offset to 0 instead of producing an invalid <hNaN> tag", async () => {
  const el = (await fixture(
    html`<lr-markdown heading-offset="not-a-number"></lr-markdown>`
  )) as LyraMarkdown;
  expect(Number.isNaN(el.headingOffset)).to.be.true;
  el.content = "# one\n\n## two\n";
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelector('[part="heading"]') !== null
  );
  const headings = el.shadowRoot!.querySelectorAll('[part="heading"]');
  expect(headings[0]!.tagName).to.equal("H1");
  expect(headings[1]!.tagName).to.equal("H2");
});

it("omits target/rel on rendered links when link-target is explicitly disabled", async () => {
  const el = (await fixture(
    html`<lr-markdown link-target=""></lr-markdown>`
  )) as LyraMarkdown;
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
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  el.linkTarget = null;
  el.content = "[docs](https://example.com/docs)";
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);

  const a = el.shadowRoot!.querySelector("a")!;
  expect(a.getAttribute("target")).to.equal(null);
  expect(a.getAttribute("rel")).to.equal(null);
});

it('renders target="_blank" rel="noopener noreferrer" by default, unchanged from today', async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  el.content = "[docs](https://example.com/docs)";
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector("a") !== null);

  const a = el.shadowRoot!.querySelector("a")!;
  expect(a.getAttribute("target")).to.equal("_blank");
  expect(a.getAttribute("rel")).to.equal("noopener noreferrer");
});

it("synchronously adopts an already-warm marked/dompurify cache without a flag", async () => {
  // Prime the module-level cache `markdown-loader.ts` shares across every
  // <lr-markdown> instance -- by the time this resolves,
  // getMarkdownDepsIfLoaded() returns synchronously.
  await loadMarkdownDeps();

  // fixtureSync() (unlike fixture()) does not await updateComplete -- it only
  // connects the element and returns, so this checks state immediately after
  // connectedCallback() with zero microtasks having had a chance to run yet,
  // proving the warm-cache path skipped the async hop rather than merely "winning a race"
  // against it.
  const el = fixtureSync(
    html`<lr-markdown content="# hi"></lr-markdown>`
  ) as LyraMarkdown;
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

it("does not expose the removed eagerLoad compatibility flag", async () => {
  await loadMarkdownDeps();
  const el = fixtureSync(
    html`<lr-markdown content="# hi"></lr-markdown>`
  ) as LyraMarkdown;
  type Internals = { deps?: unknown };
  expect((el as unknown as Internals).deps).to.exist;
  expect("eagerLoad" in el).to.be.false;
});

it("synchronously adopts the warm dependency cache on each live connection", async () => {
  await loadMarkdownDeps();
  const el = document.createElement("lr-markdown") as LyraMarkdown;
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

it("reflects streaming and keeps the host busy through incremental renders until the stream completes", async () => {
  const el = (await fixture(
    html`<lr-markdown content="First chunk"></lr-markdown>`
  )) as LyraMarkdown;
  await waitUntil(() => !el.hasAttribute("aria-busy"));
  expect(el.hasAttribute("streaming")).to.be.false;

  el.streaming = true;
  await el.updateComplete;
  expect(el.hasAttribute("streaming")).to.be.true;
  expect(el.getAttribute("aria-busy")).to.equal("true");

  el.content = "First chunk\n\nSecond chunk";
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelectorAll('[part="paragraph"]')
  ).to.have.lengthOf(2);
  expect(
    el.shadowRoot!.querySelector('[part="content"]')!.textContent
  ).to.contain("Second chunk");
  expect(el.getAttribute("aria-busy")).to.equal("true");

  el.streaming = false;
  await el.updateComplete;
  expect(el.hasAttribute("streaming")).to.be.false;
  expect(el.hasAttribute("aria-busy")).to.be.false;
});

it("keeps rapid streaming content in plain-text mode without parsing accumulated Markdown", async () => {
  const el = (await fixture(
    html`<lr-markdown streaming-render="plain" content="Initial"></lr-markdown>`
  )) as LyraMarkdown;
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

it("cancels a pending streaming raf on disconnect before it fires", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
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
    html`<lr-markdown content="hello"></lr-markdown>`
  )) as LyraMarkdown;
  await el.updateComplete;
  type Internals = { streamingRenderRaf?: number };
  const rafId = requestAnimationFrame(() => {});
  (el as unknown as Internals).streamingRenderRaf = rafId;
  el.htmlMode = "trusted";
  await el.updateComplete;
  expect((el as unknown as Internals).streamingRenderRaf).to.equal(undefined);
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

  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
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
    419) as typeof window.requestAnimationFrame;
  foreignWindow.requestAnimationFrame = (() =>
    731) as typeof foreignWindow.requestAnimationFrame;

  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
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
    expect(foreignCancellations).to.deep.equal([731]);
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
    document.createElement("lr-markdown")
  ) as LyraMarkdown;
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

it("clears and settles owner-frame state when requestAnimationFrame throws synchronously", () => {
  const originalRaf = window.requestAnimationFrame;
  window.requestAnimationFrame = (() => {
    throw new Error("raf unavailable");
  }) as typeof window.requestAnimationFrame;
  const controller = new MarkdownOwnedAnimationFrameController();
  let callbackCalled = false;
  try {
    const handle = controller.request(window, () => {
      callbackCalled = true;
    });
    expect(handle === undefined).to.be.true;
    expect(controller.handle === undefined).to.be.true;
    expect(controller.settled === undefined).to.be.true;
    expect(controller.cancel()).to.be.false;
    expect(callbackCalled).to.be.false;
  } finally {
    window.requestAnimationFrame = originalRaf;
  }
});

it("falls back to an immediate streaming render when the owner animation-frame API throws", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  await el.updateComplete;
  const originalRaf = window.requestAnimationFrame;
  const internals = el as unknown as { runStreamingFrame(): void };
  const originalRender = internals.runStreamingFrame.bind(el);
  let renders = 0;
  window.requestAnimationFrame = (() => {
    throw new Error("raf unavailable");
  }) as typeof window.requestAnimationFrame;
  internals.runStreamingFrame = () => {
    renders += 1;
    originalRender();
  };
  try {
    el.streaming = true;
    await el.updateComplete;
    expect(renders).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="content"]')!.textContent?.trim()).to.equal("");
  } finally {
    window.requestAnimationFrame = originalRaf;
  }
});

it("contains an unexpected pending-highlight worker failure and releases its in-flight key", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
  const pending: PendingHighlight = { key: "unexpected", lang: "ts", code: "value" };
  const internals = el as unknown as {
    highlightPending(pending: PendingHighlight[]): Promise<void>;
    tokenizePendingHighlight(): Promise<never>;
    inFlightHighlightKeys: Set<string>;
  };
  const originalTokenize = internals.tokenizePendingHighlight;
  const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
  const originalIssuedWarnings = runtime.litIssuedWarnings;
  const originalWarn = console.warn;
  const messages: string[] = [];
  const failure = new Error("private unexpected tokenizer failure");
  internals.tokenizePendingHighlight = async () => {
    throw failure;
  };
  runtime.litIssuedWarnings = new Set();
  console.warn = (...args: unknown[]) => messages.push(args.map(String).join(" "));
  try {
    await internals.highlightPending([pending]);
    await internals.highlightPending([pending]);
    expect(internals.inFlightHighlightKeys.has(pending.key)).to.be.false;
    expect(messages).to.deep.equal([
      "<lr-markdown>/<lr-markdown-core>: Syntax highlighting could not complete. Code is rendered as plain text.",
    ]);
    expect(messages.join(" ")).to.not.contain(failure.message);

    messages.length = 0;
    delete runtime.litIssuedWarnings;
    await internals.highlightPending([pending]);
    expect(messages).to.deep.equal([]);
  } finally {
    internals.tokenizePendingHighlight = originalTokenize;
    if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
    else runtime.litIssuedWarnings = originalIssuedWarnings;
    console.warn = originalWarn;
  }
});

it("settles owner-frame waiters when a removed owner window rejects cancellation", async () => {
  const originalRaf = window.requestAnimationFrame;
  const originalCancel = window.cancelAnimationFrame;
  window.requestAnimationFrame = (() =>
    811) as typeof window.requestAnimationFrame;
  window.cancelAnimationFrame = (() => {
    throw new Error("owner window removed");
  }) as typeof window.cancelAnimationFrame;
  const controller = new MarkdownOwnedAnimationFrameController();
  try {
    expect(controller.request(window, () => undefined)).to.equal(811);
    const settled = controller.settled;
    expect(settled === undefined).to.be.false;
    expect(controller.cancel()).to.be.true;
    await settled;
    expect(controller.settled === undefined).to.be.true;
  } finally {
    window.requestAnimationFrame = originalRaf;
    window.cancelAnimationFrame = originalCancel;
  }
});

it("does not schedule a second streaming raf while one is already pending (scheduleStreamingRender guard)", async () => {
  const el = (await fixture(html`<lr-markdown></lr-markdown>`)) as LyraMarkdown;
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

it('firstUpdated() no-ops (never calls bindTextSelection) when the render output has no [part="content"] wrapper', async () => {
  // render() always emits [part="content"] today, so this defensive guard needs an instance-level
  // override to actually exercise -- same "unreachable via default rendering, reachable via a
  // deliberate override" shape as the other fixtureSync()-based lifecycle-guard tests in this file.
  const el = document.createElement("lr-markdown") as LyraMarkdown;
  let bindCalled = false;
  (
    el as unknown as { bindTextSelection(root: Element): void }
  ).bindTextSelection = () => {
    bindCalled = true;
  };
  (el as unknown as { render(): unknown }).render = () =>
    html`<div>no content part here</div>`;
  document.body.appendChild(el);
  await el.updateComplete;
  try {
    expect(el.shadowRoot!.querySelector('[part="content"]') == null).to.be.true;
    expect(
      bindCalled,
      "bindTextSelection must not be called when there is no content root to bind"
    ).to.be.false;
  } finally {
    el.remove();
  }
});

assertMarkdownTemplateWhitespace('lr-markdown');

for (const part of ['code-block', 'table-wrapper', 'code-block-copy']) {
  for (const [offset, expected] of [['0px', '-3px'], ['5px', '-8px'], ['-5px', '-3px']]) {
    it(`keeps the clipped ${part} focus ring inward with authored offset ${offset}`, async () => {
      await loadMarkdownDeps();
      const content = part === 'table-wrapper'
        ? '| A |\n| --- |\n| Synthetic |'
        : '```\nconst synthetic = 1;\n```';
      const el = await fixture<LyraMarkdown>(html`
        <lr-markdown data-lr-theme-scope
          .content=${content}
          .codeBlockHeader=${part === 'code-block-copy'}
          style=${`--lr-focus-ring-width: 3px; --lr-focus-ring-offset: ${offset}`}
        ></lr-markdown>
      `);
      const selector = `[part~="${part}"]`;
      await waitUntil(() => el.shadowRoot!.querySelector(selector) !== null);
      const target = el.shadowRoot!.querySelector<HTMLElement>(selector)!;
      await focusByKeyboard(target);
      expect(el.shadowRoot!.activeElement === target).to.equal(true);
      const computed = getComputedStyle(target);
      expect(computed.outlineStyle).to.equal('solid');
      expect(computed.outlineWidth).to.equal('3px');
      expect(computed.outlineOffset).to.equal(expected);
    });
  }
}

it('keeps the declared default for a blank numeric attribute instead of coercing it to 0', async () => {
  const el = await fixture(html`<lr-markdown tab-size=""></lr-markdown>`);
  const props = el as unknown as Record<string, unknown>;
  expect(['tabSize'].map((key) => props[key])).to.deep.equal([4]);
});

it('applies the tokenized focus ring to rendered markdown links on keyboard focus', async () => {
  await loadMarkdownDeps();
  const el = await fixture<LyraMarkdown>(html`
    <lr-markdown data-lr-theme-scope
      content="Read the [guide](https://example.com)."
      style="--lr-focus-ring-width: 3px; --lr-focus-ring-offset: 2px"
    ></lr-markdown>
  `);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="link"]') !== null);
  const link = el.shadowRoot!.querySelector<HTMLElement>('[part="link"]')!;
  await focusByKeyboard(link);
  expect(el.shadowRoot!.activeElement === link).to.equal(true);
  const computed = getComputedStyle(link);
  expect(computed.outlineStyle).to.equal('solid');
  expect(computed.outlineWidth).to.equal('3px');
  expect(computed.outlineOffset).to.equal('2px');
});

it('does not treat Object.prototype keys as authored grammars in languages', async () => {
  const el = await fixture<LyraMarkdown>(html`<lr-markdown></lr-markdown>`);
  el.languages = {};
  const seam = el as unknown as { grammarCacheKey(key: string): string };
  expect(seam.grammarCacheKey('constructor:abc')).to.not.include('authored:');
  expect(seam.grammarCacheKey('toString:abc')).to.not.include('authored:');
  el.content = '```constructor\nplain\n```';
  await waitUntil(() => el.shadowRoot!.querySelector('[part="code-block"]') !== null);
  expect(el.shadowRoot!.querySelector('[part="code-block"]')?.textContent?.trim()).to.equal('plain');
});

it('preserves CSS Custom Highlights across non-visual streaming appends and text-quote jumps', async function () {
  if (!supportsCustomHighlights(document)) this.skip();
  await loadMarkdownDeps();
  const el = await fixture<LyraMarkdown>(html`
    <lr-markdown streaming streaming-render="progressive" content="Alpha paragraph.\n\nBeta tail"></lr-markdown>
  `);
  await waitUntil(() => el.shadowRoot!.textContent?.includes('Alpha paragraph.') === true);
  el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'Alpha' } }];
  await waitUntil(() => highlightPainted(el, 'accent'));
  // Non-visual trailing update marks mappingDirty without changing rendered blocks.
  el.content = 'Alpha paragraph.\n\nBeta tail ';
  await el.updateComplete;
  const jumped = await el.scrollToAnchor({ kind: 'text-quote', quote: 'Alpha' });
  expect(jumped).to.equal(true);
  expect(highlightPainted(el, 'accent')).to.equal(true);
});

it('releases detached highlight state and avoids detached streaming renders on adoption', async () => {
  await loadMarkdownDeps();
  const el = await fixture<LyraMarkdown>(html`
    <lr-markdown streaming streaming-render="progressive" content="Alpha paragraph.\n\nTail"></lr-markdown>
  `);
  await waitUntil(() => el.shadowRoot!.textContent?.includes('Alpha paragraph.') === true);
  el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'Alpha' } }];
  await waitUntil(() => highlightPainted(el, 'accent'));
  el.remove();
  await aTimeout(0);
  const other = document.implementation.createHTMLDocument('adopted');
  other.adoptNode(el);
  const seam = el as unknown as { highlightHandle?: unknown; streamingRenderRaf?: number };
  expect(seam.highlightHandle === undefined).to.equal(true);
  expect(seam.streamingRenderRaf === undefined).to.equal(true);
});
