import { fixture, expect, html, waitUntil, fixtureSync } from '@open-wc/testing';
import '../../lr-markdown-core.js';
import '../../lr-markdown.js';
import type { LyraMarkdownCore } from '../../lr-markdown-core.js';
import { LyraMarkdownCore as LyraMarkdownCoreClass } from './markdown-core.class.js';
import { loadMarkdownDeps } from './markdown-loader.js';
import { assertMarkdownTemplateWhitespace } from '../../../../test/contracts/markdown-template-whitespace.js';
import { assertMarkdownTextSelection } from '../../../../test/contracts/markdown-text-selection.js';
import { supportsCustomHighlights } from '../../../internal/text-highlights.js';
import { markdownHighlightKey } from './markdown-shared.js';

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
