import { fixture, expect, html, waitUntil, oneEvent, fixtureSync, aTimeout } from '@open-wc/testing';
import '../../lr-markdown-core.js';
import '../../lr-markdown.js';
import type { LyraMarkdownCore, MarkdownHeadingItem } from '../../lr-markdown-core.js';
import { loadMarkdownDeps } from './markdown-loader.js';
import { assertMarkdownTemplateWhitespace } from '../../../../test/contracts/markdown-template-whitespace.js';
import { assertMarkdownSanitizerDiagnostics } from '../../../../test/contracts/markdown-diagnostics.js';
import type { LyraAnchor } from '../../../internal/document-anchors.js';
import type { KatexApi } from './katex-loader.js';

const KATEX_OVERRIDE = Symbol.for(
  "@aceshooting/lyra-ui/markdown-katex-override"
);

function __setKatexForTesting(katex: KatexApi | null | undefined): void {
  if (katex === undefined) Reflect.deleteProperty(globalThis, KATEX_OVERRIDE);
  else Reflect.set(globalThis, KATEX_OVERRIDE, katex);
}

/** Connects a fresh element whose first update is held, so its [part="content"] root is never
 *  rendered. Relying on fixtureSync() timing is not enough: WebKit can drain microtasks inside the
 *  connect-time sanitizer call, letting Lit's first update render before fixtureSync() returns. */
function connectWithFirstUpdateHeld<T extends HTMLElement>(tag: string): T {
  const el = document.createElement(tag) as T;
  (el as unknown as { shouldUpdate(): boolean }).shouldUpdate = () => false;
  return fixtureSync(html`${el}`) as unknown as T;
}

describe("streaming raf scheduling / renderMarkdown guards", () => {
  it("keeps rapid streaming content in plain-text mode without parsing accumulated Markdown", async () => {
    const el = (await fixture(
      html`<lr-markdown-core streaming-render="plain" content="Initial"></lr-markdown-core>`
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

assertMarkdownTemplateWhitespace('lr-markdown-core');
