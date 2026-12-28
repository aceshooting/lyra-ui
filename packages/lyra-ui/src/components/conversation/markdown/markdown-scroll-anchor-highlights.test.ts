import { fixture, fixtureSync, expect, html, waitUntil, oneEvent } from '@open-wc/testing';
import '../../lr-markdown.js';
import type { LyraMarkdown, MarkdownHeadingItem } from '../../lr-markdown.js';
import { assertMarkdownTemplateWhitespace } from '../../../../test/contracts/markdown-template-whitespace.js';
import { assertMarkdownTextSelection } from '../../../../test/contracts/markdown-text-selection.js';
import { supportsCustomHighlights } from '../../../internal/text-highlights.js';
import type { KatexApi } from './katex-loader.js';
import { highlightPainted } from '../../../../test/markdown-fixtures.js';

const KATEX_OVERRIDE = Symbol.for(
  "@aceshooting/lyra-ui/markdown-katex-override"
);

function __setKatexForTesting(katex: KatexApi | null | undefined): void {
  if (katex === undefined) Reflect.deleteProperty(globalThis, KATEX_OVERRIDE);
  else Reflect.set(globalThis, KATEX_OVERRIDE, katex);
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

/** Connects a fresh element whose first update is held, so its [part="content"] root is never
 *  rendered. Relying on fixtureSync() timing is not enough: WebKit can drain microtasks inside the
 *  connect-time sanitizer call, letting Lit's first update render before fixtureSync() returns. */
function connectWithFirstUpdateHeld<T extends HTMLElement>(tag: string): T {
  const el = document.createElement(tag) as T;
  (el as unknown as { shouldUpdate(): boolean }).shouldUpdate = () => false;
  return fixtureSync(html`${el}`) as unknown as T;
}

describe("getHeadingTree / heading-anchors", () => {
  it("computes the heading tree even when heading-anchors is off", async () => {
    const el = (await fixture(
      html`<lr-markdown
        content=${"# Title\n\n## Section One\n\n## Section One"}
      ></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    const expected: MarkdownHeadingItem[] = [
      { id: "title", label: "Title", level: 1 },
      { id: "section-one", label: "Section One", level: 2 },
      { id: "section-one-1", label: "Section One", level: 2 },
    ];
    expect(el.getHeadingTree()).to.deep.equal(expected);
    expect(el.shadowRoot!.querySelector("h1")!.hasAttribute("id")).to.be.false;
  });

  it("stamps id attributes only when heading-anchors is on", async () => {
    // "Getting Started" (not "Title") deliberately -- DOMPurify's default DOM-clobbering guard
    // (SANITIZE_DOM) strips an id/name attribute whose *value* collides with a real `document`
    // property name (e.g. slug "title" collides with `document.title`), so a heading literally
    // titled "Title" would have its id silently stripped by sanitize=true (the default) -- see the
    // headingAnchors property doc for this same interaction spelled out for consumers.
    const el = (await fixture(
      html`<lr-markdown
        heading-anchors
        content=${"# Getting Started"}
      ></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    expect(el.shadowRoot!.querySelector("h1")!.getAttribute("id")).to.equal(
      "getting-started"
    );
  });

  it('a slug colliding with a real `document` property name (e.g. "title") loses its id under sanitize=true, the default -- DOMPurify DOM-clobbering protection', async () => {
    const el = (await fixture(
      html`<lr-markdown heading-anchors content=${"# Title"}></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    expect(el.getHeadingTree()).to.deep.equal([
      { id: "title", label: "Title", level: 1 },
    ]);
    expect(el.shadowRoot!.querySelector("h1")!.hasAttribute("id")).to.be.false;
  });

  it("reflects heading-offset in the tree level, matching the rendered tag", async () => {
    const el = (await fixture(
      html`<lr-markdown heading-offset="2" content=${"# Title"}></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    expect(el.getHeadingTree()).to.deep.equal([
      { id: "title", label: "Title", level: 3 },
    ]);
    expect(el.shadowRoot!.querySelector("h3") != null).to.equal(true);
  });

  it("strips inline markup from the slug/label via the plain-text renderer", async () => {
    const el = (await fixture(
      html`<lr-markdown content=${"# Hello **World**"}></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    expect(el.getHeadingTree()).to.deep.equal([
      { id: "hello-world", label: "Hello World", level: 1 },
    ]);
  });

  it("getHeadingTree() returns a fresh array each call -- mutating the result cannot corrupt internal state", async () => {
    const el = (await fixture(
      html`<lr-markdown content=${"# Title"}></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    const tree = el.getHeadingTree();
    tree.push({ id: "injected", label: "Injected", level: 1 });
    expect(el.getHeadingTree()).to.have.length(1);
    tree[0]!.id = "elsewhere";
    expect(el.getHeadingTree()[0]!.id).to.equal("title");
  });
});

describe("scrollToAnchor (fragment)", () => {
  it("writes per-tag anchor string overrides to the document light-DOM announcement sink", async () => {
    const el = (await fixture(
      html`<lr-markdown content="# Title"></lr-markdown>`
    )) as LyraMarkdown;
    el.strings = {
      anchorNotFound: "MARKDOWN MISSING",
      anchorJumped: "MARKDOWN NAVIGATED",
    };
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    await el.scrollToAnchor("missing-highlight");
    const sink = document.querySelector(
      '[data-lr-live-region="polite"]'
    ) as HTMLElement;
    expect(sink.lastElementChild?.textContent).to.equal("MARKDOWN MISSING");

    (
      el.shadowRoot!.querySelector('[part="heading"]') as HTMLElement
    ).scrollIntoView = () => {};
    await el.scrollToAnchor({ kind: "fragment", id: "title" });
    expect(sink.lastElementChild?.textContent).to.equal("MARKDOWN NAVIGATED");
  });

  it("scrolls to a heading by id even with heading-anchors off", async () => {
    const el = (await fixture(
      html`<lr-markdown
        content=${"# Title\n\nBody text.\n\n## Section One"}
      ></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    let scrolled = false;
    const heading = el.shadowRoot!.querySelector("h2") as HTMLElement;
    heading.scrollIntoView = () => {
      scrolled = true;
    };
    const result = await el.scrollToAnchor({
      kind: "fragment",
      id: "section-one",
    });
    expect(result).to.be.true;
    expect(scrolled).to.be.true;
  });

  it("resolves false for an unknown fragment id", async () => {
    const el = (await fixture(
      html`<lr-markdown content=${"# Title"}></lr-markdown>`
    )) as LyraMarkdown;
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

  it("resolves false for an empty fragment id", async () => {
    const el = (await fixture(
      html`<lr-markdown content=${"# Title"}></lr-markdown>`
    )) as LyraMarkdown;
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    expect(await el.scrollToAnchor({ kind: "fragment", id: "" })).to.be.false;
  });

  it("applyAnchor/computeSelectionAnchor no-op when the content root is not yet in the DOM", async () => {
    const el = connectWithFirstUpdateHeld<LyraMarkdown>("lr-markdown");
    el.content = "# Title";
    expect(el.shadowRoot!.querySelector('[part="content"]') === null).to.equal(
      true
    );
    type Internals = {
      applyAnchor(anchor: { kind: "fragment"; id: string }): Promise<boolean>;
      computeSelectionAnchor(range: Range): unknown;
    };
    const internals = el as unknown as Internals;
    const range = document.createRange();
    expect(internals.computeSelectionAnchor(range)).to.equal(null);
    expect(await internals.applyAnchor({ kind: "fragment", id: "x" })).to.be
      .false;
  });

  it("reports its supported anchor kinds", async () => {
    const el = (await fixture(
      html`<lr-markdown></lr-markdown>`
    )) as LyraMarkdown;
    expect(el.anchorKinds).to.deep.equal(["fragment", "text-quote"]);
  });

  it("resolves false via the default switch case for an anchor kind this component does not support", async () => {
    const el = (await fixture(
      html`<lr-markdown content=${"# Title"}></lr-markdown>`
    )) as LyraMarkdown;
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    expect(await el.scrollToAnchor({ kind: "page", page: 1 })).to.be.false;
  });

  it("resolves a fragment anchor via position even when DOMPurify stripped its id (a document-property-colliding slug)", async () => {
    const el = (await fixture(
      html`<lr-markdown heading-anchors content=${"# Title"}></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    expect(
      el.shadowRoot!.querySelector("h1")!.hasAttribute("id"),
      "precondition: DOMPurify stripped it"
    ).to.be.false;
    let scrolled = false;
    (el.shadowRoot!.querySelector("h1") as HTMLElement).scrollIntoView = () => {
      scrolled = true;
    };
    expect(await el.scrollToAnchor({ kind: "fragment", id: "title" })).to.be
      .true;
    expect(scrolled).to.be.true;
  });
});

describe("scrollToAnchor / highlights (text-quote)", () => {
  it("scrolls to a text-quote anchor", async () => {
    const el = (await fixture(
      html`<lr-markdown
        content=${"The quick brown fox jumps over the lazy dog."}
      ></lr-markdown>`
    )) as LyraMarkdown;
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
      html`<lr-markdown content=${"Hello world"}></lr-markdown>`
    )) as LyraMarkdown;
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
      html`<lr-markdown
        content=${"The quick brown fox jumps over the lazy dog."}
      ></lr-markdown>`
    )) as LyraMarkdown;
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

  it("paints with a non-default tone", async () => {
    const el = (await fixture(
      html`<lr-markdown
        content=${"The quick brown fox jumps over the lazy dog."}
      ></lr-markdown>`
    )) as LyraMarkdown;
    el.highlights = [
      {
        id: "h1",
        anchor: { kind: "text-quote", quote: "brown fox" },
        tone: "warning",
      },
    ];
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
    );
    await el.updateComplete;
    expect(highlightPainted(el, "warning")).to.be.true;
    expect(highlightPainted(el, "accent")).to.be.false;
  });

  it("ignores a non-text-quote highlight kind (nothing to paint) while still painting a text-quote one alongside it", async () => {
    const el = (await fixture(
      html`<lr-markdown
        content=${"The quick brown fox jumps over the lazy dog."}
      ></lr-markdown>`
    )) as LyraMarkdown;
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

  it("marks the active highlight via activeHighlightId", async () => {
    const el = (await fixture(
      html`<lr-markdown
        content=${"The quick brown fox jumps over the lazy dog."}
      ></lr-markdown>`
    )) as LyraMarkdown;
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

  it("bounds quote painting while reserving an active highlight in the lookahead slot", async () => {
    const words = Array.from({ length: 1_001 }, (_, index) => `word${index}`);
    const el = (await fixture(
      html`<lr-markdown content=${words.join(" ")}></lr-markdown>`
    )) as LyraMarkdown;
    el.highlights = words.map((word, index) => ({
      id: `h${index}`,
      anchor: { kind: "text-quote" as const, quote: word },
    }));
    el.activeHighlightId = "h1000";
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
      expect(registry.get("lr-highlight-accent")?.size ?? 0).to.be.at.most(100);
      expect(registry.get("lr-highlight-active")?.size ?? 0).to.equal(1);
    } else {
      expect(
        el.shadowRoot!.querySelectorAll(
          '[part="content"] mark[data-lr-highlight-tone]'
        ).length
      ).to.be.at.most(100);
      expect(
        el.shadowRoot!.querySelector(
          '[part="content"] mark[data-lr-highlight-name="lr-highlight-active"]'
        )
      ).to.exist;
    }
  });

  it("reuses one content scope and occurrence scan across repeated quote highlights", async () => {
    const el = (await fixture(
      html`<lr-markdown content=${"The quick brown fox jumps."}></lr-markdown>`
    )) as LyraMarkdown;
    el.highlights = Array.from({ length: 100 }, (_, index) => ({
      id: `same-${index}`,
      anchor: { kind: "text-quote" as const, quote: "brown fox" },
    }));
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
    );
    await el.updateComplete;
    const internals = el as unknown as {
      markdownTextScopeBuildCount(): number;
      markdownTextQuoteScanCount(): number;
    };
    const scopes = internals.markdownTextScopeBuildCount();
    const scans = internals.markdownTextQuoteScanCount();
    expect(scopes).to.be.at.most(1);
    expect(scans).to.equal(1);

    el.activeHighlightId = "same-99";
    await el.updateComplete;
    if (supportsCustomHighlights()) {
      expect(internals.markdownTextScopeBuildCount()).to.equal(scopes);
    } else {
      expect(internals.markdownTextScopeBuildCount()).to.be.at.most(scopes + 1);
    }
    expect(internals.markdownTextQuoteScanCount()).to.equal(scans);
  });

  it("repaintHighlights no-ops when the content root is not yet in the DOM", () => {
    const el = connectWithFirstUpdateHeld<LyraMarkdown>("lr-markdown");
    // Precondition: the held first update has not rendered the [part="content"] wrapper.
    expect(el.shadowRoot!.querySelector('[part="content"]') === null).to.equal(
      true
    );
    (el as unknown as { repaintHighlights(): void }).repaintHighlights();
    // No throw -- repaintHighlights() must bail out cleanly with nothing to paint into yet.
  });

  it("survives a streaming content re-render (resolution by quote, not node identity)", async () => {
    const el = (await fixture(
      html`<lr-markdown content=${"The quick "}></lr-markdown>`
    )) as LyraMarkdown;
    el.highlights = [
      { id: "h1", anchor: { kind: "text-quote", quote: "brown fox" } },
    ];
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
    );
    await el.updateComplete;
    expect(highlightPainted(el)).to.be.false;

    el.content = "The quick brown fox jumps.";
    await el.updateComplete;
    expect(highlightPainted(el)).to.be.true;
  });

  it("clears a previously-painted highlight once highlights is set back to empty", async () => {
    const el = (await fixture(
      html`<lr-markdown
        content=${"The quick brown fox jumps over the lazy dog."}
      ></lr-markdown>`
    )) as LyraMarkdown;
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


  it("activates an overlapping external link highlight without suppressing native navigation", async () => {
    const el = (await fixture(
      html`<lr-markdown
        internal-link-prefix="/docs/"
        content=${"[linked text](https://example.com)"}
      ></lr-markdown>`
    )) as LyraMarkdown;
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

  assertMarkdownTextSelection('lr-markdown');
});

// The tests above never actually exercise repaintHighlights()'s <mark>-wrap fallback stamping
// (only meaningful when the CSS Custom Highlight API is unavailable), since this project's
// Chromium test target supports it -- mirrors text-highlights.test.ts's own
// "forced via a hidden Highlight global" convention, applied here at the <lr-markdown> level.
describe("repaintHighlights <mark>-wrap fallback (forced via a hidden Highlight global)", () => {
  let originalHighlight: unknown;

  beforeEach(() => {
    originalHighlight = (globalThis as unknown as { Highlight?: unknown })
      .Highlight;
    (globalThis as unknown as { Highlight?: unknown }).Highlight = undefined;
  });

  afterEach(() => {
    (globalThis as unknown as { Highlight?: unknown }).Highlight =
      originalHighlight;
  });

  it('stamps part="highlight" on every <mark>-wrapped highlight when the CSS Custom Highlight API is unavailable', async () => {
    expect(supportsCustomHighlights()).to.be.false;
    const el = (await fixture(
      html`<lr-markdown
        content=${"The quick brown fox jumps over the lazy dog."}
      ></lr-markdown>`
    )) as LyraMarkdown;
    el.highlights = [
      { id: "h1", anchor: { kind: "text-quote", quote: "brown fox" } },
    ];
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
    );
    await el.updateComplete;
    const mark = el.shadowRoot!.querySelector(
      '[part="content"] mark[data-lr-highlight-tone="accent"]'
    );
    expect(mark != null).to.equal(true);
    expect(mark!.getAttribute("part")).to.equal("highlight");
  });

  it('repaints fallback highlights after text-quote navigation and selection anchoring', async () => {
    const el = (await fixture(html`
      <lr-markdown content=${"The quick brown fox jumps over the lazy dog."}></lr-markdown>
    `)) as LyraMarkdown;
    el.highlights = [
      { id: "h1", anchor: { kind: "text-quote", quote: "brown fox" } },
    ];
    await waitUntil(() => el.shadowRoot!.querySelector('[part="content"] mark') !== null);
    const paragraph = el.shadowRoot!.querySelector('[part="content"] p')!;
    (paragraph as HTMLElement).scrollIntoView = () => {};

    expect(await el.scrollToAnchor({ kind: "text-quote", quote: "brown fox" })).to.equal(true);
    const firstText = paragraph.firstChild!;
    const range = document.createRange();
    range.setStart(firstText, 4);
    range.setEnd(firstText, 9);
    const anchor = (
      el as unknown as { computeSelectionAnchor(range: Range): { kind: string } | null }
    ).computeSelectionAnchor(range);
    expect(anchor?.kind).to.equal("text-quote");
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="content"] mark') !== null).to.equal(true);
  });

  it('keeps fallback highlights intact across activeHighlightId and locale-driven repaints', async () => {
    const el = (await fixture(html`
      <lr-markdown content=${'The quick brown fox jumps over the lazy dog.'}></lr-markdown>
    `)) as LyraMarkdown;
    el.highlights = [
      { id: 'h1', tone: 'accent', anchor: { kind: 'text-quote', quote: 'quick brown' } },
      { id: 'h2', tone: 'warning', anchor: { kind: 'text-quote', quote: 'lazy dog' } },
    ];
    el.activeHighlightId = 'h1';
    await waitUntil(() => el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-active"]') !== null);
    expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-active"]')?.textContent).to.equal('quick brown');

    el.activeHighlightId = 'h2';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-accent"]')?.textContent).to.equal('quick brown');
    expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-warning"]')?.textContent).to.equal('lazy dog');
    expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-active"]')?.textContent).to.equal('lazy dog');

    // A locale change clears textQuoteIndexCache; repaint must still unwrap prior marks first.
    el.locale = 'fr';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-accent"]')?.textContent).to.equal('quick brown');
    expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-warning"]')?.textContent).to.equal('lazy dog');
    expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-active"]')?.textContent).to.equal('lazy dog');
  });

  it("stamps the fallback part when the adopted owner registry rejects CSS highlight registration", async () => {
    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    const ownerDocument = iframe.contentDocument!;
    const ownerWindow = iframe.contentWindow!;
    const ambientHighlight = Object.getOwnPropertyDescriptor(
      window,
      "Highlight"
    );
    const ambientCss = Object.getOwnPropertyDescriptor(window, "CSS");
    const ownerHighlight = Object.getOwnPropertyDescriptor(
      ownerWindow,
      "Highlight"
    );
    const ownerCss = Object.getOwnPropertyDescriptor(ownerWindow, "CSS");
    const ambientCssValue = window.CSS;
    class AmbientHighlight extends Set<Range> {
      priority = 0;
    }
    const cssWithHighlights = Object.create(ambientCssValue ?? null) as Window['CSS'] & {
      highlights: Map<string, AmbientHighlight>;
    };
    Object.defineProperty(cssWithHighlights, "highlights", {
      value: new Map(),
    });
    const el = await fixture<LyraMarkdown>(html`<lr-markdown></lr-markdown>`);
    el.remove();

    try {
      Object.defineProperty(window, "Highlight", {
        configurable: true,
        value: AmbientHighlight,
      });
      Object.defineProperty(window, "CSS", {
        configurable: true,
        value: cssWithHighlights,
      });
      Object.defineProperty(ownerWindow, "Highlight", {
        configurable: true,
        value: AmbientHighlight,
      });
      Object.defineProperty(ownerWindow, "CSS", {
        configurable: true,
        value: {
          highlights: {
            set() {
              throw new Error("owner registry rejected highlight registration");
            },
          },
        },
      });
      expect(supportsCustomHighlights(document)).to.be.true;
      expect(supportsCustomHighlights(ownerDocument)).to.be.true;

      el.content = "The quick brown fox jumps over the lazy dog.";
      el.highlights = [
        { id: "h1", anchor: { kind: "text-quote", quote: "brown fox" } },
      ];
      ownerDocument.body.append(ownerDocument.adoptNode(el));
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
      );
      await el.updateComplete;

      const mark = el.shadowRoot!.querySelector(
        '[part="content"] mark[data-lr-highlight-tone="accent"]'
      );
      expect(supportsCustomHighlights(ownerDocument)).to.be.false;
      expect(mark !== null).to.equal(true);
      expect(mark!.getAttribute("part")).to.equal("highlight");
    } finally {
      el.remove();
      if (ambientHighlight)
        Object.defineProperty(window, "Highlight", ambientHighlight);
      else Reflect.deleteProperty(window, "Highlight");
      if (ambientCss) Object.defineProperty(window, "CSS", ambientCss);
      else Reflect.deleteProperty(window, "CSS");
      if (ownerHighlight)
        Object.defineProperty(ownerWindow, "Highlight", ownerHighlight);
      else Reflect.deleteProperty(ownerWindow, "Highlight");
      if (ownerCss) Object.defineProperty(ownerWindow, "CSS", ownerCss);
      else Reflect.deleteProperty(ownerWindow, "CSS");
      iframe.remove();
    }
  });
});

describe("math (KaTeX)", () => {
  afterEach(() => __setKatexForTesting(undefined));

  it("renders raw delimited source and fires lr-render-error when katex is confirmed missing", async () => {
    __setKatexForTesting(null);
    const container = await fixture(html`<div></div>`);
    const el = document.createElement("lr-markdown") as LyraMarkdown;
    el.math = true;
    el.content = "Energy: $E=mc^2$";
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
    const el = document.createElement("lr-markdown") as LyraMarkdown;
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

  it("renders inline math as MathML via katex.renderToString when the peer is installed", async () => {
    const fakeKatex = {
      renderToString: (tex: string) =>
        `<math><semantics><mrow><mi>${tex}</mi></mrow><annotation encoding="application/x-tex">${tex}</annotation></semantics></math>`,
    };
    __setKatexForTesting(fakeKatex as never);
    const el = (await fixture(
      html`<lr-markdown math content=${"$x$"}></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="math"]') !== null
    );
    expect(
      el
        .shadowRoot!.querySelector('[part="math"]')!
        .getAttribute("data-display")
    ).to.equal("inline");
    expect(el.shadowRoot!.querySelector("annotation") != null).to.equal(true);
  });

  it('renders block math with data-display="block"', async () => {
    const fakeKatex = {
      renderToString: (tex: string) => `<math><mi>${tex}</mi></math>`,
    };
    __setKatexForTesting(fakeKatex as never);
    const el = (await fixture(
      html`<lr-markdown math content=${"$$x^2$$"}></lr-markdown>`
    )) as LyraMarkdown;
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
    const fakeKatex = {
      renderToString: (tex: string) => {
        received = tex;
        return "<math><mi>x</mi></math>";
      },
    };
    __setKatexForTesting(fakeKatex);
    const source =
      "$$\n\\begin{aligned}\nx &= 1 \\\\ y &= 2\n\\end{aligned}\n$$";
    const el = (await fixture(
      html`<lr-markdown math .content=${source}></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="math"]') !== null
    );
    expect(received).to.equal(
      "\\begin{aligned}\nx &= 1 \\\\ y &= 2\n\\end{aligned}"
    );
    expect(
      el
        .shadowRoot!.querySelector('[part="math"]')!
        .getAttribute("data-display")
    ).to.equal("block");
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
      html`<lr-markdown math .content=${source}></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(() =>
      el
        .shadowRoot!.querySelector('[part="content"]')!
        .textContent!.includes("x &= 1")
    );
    expect(calls).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="math"]') === null).to.be.true;
  });

  it("leaves $ literal when math is off (default)", async () => {
    const el = (await fixture(
      html`<lr-markdown content=${"Cost: $5 not math"}></lr-markdown>`
    )) as LyraMarkdown;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="content"]')!.textContent
    ).to.contain("$5");
  });

  it("defaults math to false", async () => {
    const el = (await fixture(
      html`<lr-markdown></lr-markdown>`
    )) as LyraMarkdown;
    expect(el.math).to.be.false;
  });

  it("invokes the math extension's start() hook and finds no `$` at all in ordinary content", async () => {
    __setKatexForTesting(null);
    const el = (await fixture(
      html`<lr-markdown
        math
        content=${"No math in this sentence"}
      ></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
    );
    expect(
      el.shadowRoot!.querySelector('[part="paragraph"]')!.textContent
    ).to.equal("No math in this sentence");
  });

  it("renders literal block-math source and fires lr-render-error when katex is confirmed missing", async () => {
    __setKatexForTesting(null);
    const container = await fixture(html`<div></div>`);
    const el = document.createElement("lr-markdown") as LyraMarkdown;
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
      html`<lr-markdown math content=${"$x$ and $$y$$"}></lr-markdown>`
    )) as LyraMarkdown;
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

  it("still reports a permanently-missing katex peer in trusted mode", async () => {
    __setKatexForTesting(null);
    const container = await fixture(html`<div></div>`);
    const el = document.createElement("lr-markdown") as LyraMarkdown;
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
});

describe("math (real katex peer, unmocked)", () => {
  it("loads the real katex peer and renders MathML when math is on without any test override", async function () {
    // A real, unmocked dynamic import('katex') -- mirrors the "shiki highlighting (real peer)"
    // describe block's own budget/rationale above for a first cold peer load.
    this.timeout(20_000);
    const el = (await fixture(
      html`<lr-markdown math content=${"$x^2$"}></lr-markdown>`
    )) as LyraMarkdown;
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

describe("back-compat", () => {
  it("renders byte-identical output with heading-anchors, math, and highlights all unset", async () => {
    const el = (await fixture(
      html`<lr-markdown content=${"# Title\n\nBody."}></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    const withoutNewProps =
      el.shadowRoot!.querySelector('[part="content"]')!.innerHTML;

    const el2 = (await fixture(
      html`<lr-markdown
        content=${"# Title\n\nBody."}
        .headingAnchors=${false}
        .math=${false}
        .highlights=${[]}
      ></lr-markdown>`
    )) as LyraMarkdown;
    await waitUntil(
      () => el2.shadowRoot!.querySelector('[part="heading"]') !== null
    );
    expect(
      el2.shadowRoot!.querySelector('[part="content"]')!.innerHTML
    ).to.equal(withoutNewProps);
  });
});

assertMarkdownTemplateWhitespace('lr-markdown');
