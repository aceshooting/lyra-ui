import { assertStreamingTextWhitespace } from '../../../../test/contracts/streaming-text-whitespace.js';
import { fixture, expect, html, aTimeout, oneEvent, waitUntil } from "@open-wc/testing";
import "../../lr-streaming-text.js";
import "../../lr-markdown.js";
import { looksLikeMarkdown } from "../../lr-streaming-text.js";
import type { LyraStreamingText } from "../../lr-streaming-text.js";
import { setForcedColors, setReducedMotion } from "../../../../test/wtr-media.js";

// The browser runner has no compatible fake-timer harness; use short real timers with generous
// margins, matching lr-stream-status's timer-driven tests.

type Internals = {
  displayedContent: string;
  coalescer: { throttleMs: number; announce(text: string, options?: { force?: boolean }): void; cancel(): void };
};

function plainText(el: LyraStreamingText): string {
  const span = el.shadowRoot!.querySelector(".plain");
  return span ? span.textContent ?? "" : "";
}

it('defaults to empty content, streaming=false, coalesce-ms=50, and contentMode="auto"', async () => {
  const el = (await fixture(
    html`<lr-streaming-text></lr-streaming-text>`
  )) as LyraStreamingText;
  expect(el.content).to.equal("");
  expect(el.streaming).to.be.false;
  expect(el.coalesceMs).to.equal(50);
  expect(el.contentMode).to.equal("auto");
});

it("reflects streaming as a boolean host attribute", async () => {
  const el = (await fixture(
    html`<lr-streaming-text></lr-streaming-text>`
  )) as LyraStreamingText;
  expect(el.hasAttribute("streaming")).to.be.false;

  el.streaming = true;
  await el.updateComplete;
  expect(el.hasAttribute("streaming")).to.be.true;

  el.streaming = false;
  await el.updateComplete;
  expect(el.hasAttribute("streaming")).to.be.false;
});

it("maps the coalesce-ms attribute onto the coalesceMs number property", async () => {
  const el = (await fixture(
    html`<lr-streaming-text coalesce-ms="120"></lr-streaming-text>`
  )) as LyraStreamingText;
  expect(el.coalesceMs).to.equal(120);
});

it("self-heals a NaN/negative coalesce-ms instead of feeding setTimeout a nonsensical delay", async () => {
  // Regression test: `coalesceMs` reaches `Announcer.throttleMs` and, from there, a raw
  // `setTimeout()` call -- a NaN/negative value must not reach it unsanitized.
  const nanEl = (await fixture(
    html`<lr-streaming-text coalesce-ms="NaN"></lr-streaming-text>`
  )) as LyraStreamingText;
  expect(
    (nanEl as unknown as Internals).coalescer.throttleMs,
    "NaN falls back to the constructed default"
  ).to.equal(50);

  const negativeEl = (await fixture(
    html`<lr-streaming-text coalesce-ms="-30"></lr-streaming-text>`
  )) as LyraStreamingText;
  expect(
    (negativeEl as unknown as Internals).coalescer.throttleMs,
    "a negative delay clamps to 0"
  ).to.equal(0);

  // Also re-clamped when reassigned after mount, not just at initial attribute mapping.
  const reassigned = (await fixture(
    html`<lr-streaming-text coalesce-ms="80"></lr-streaming-text>`
  )) as LyraStreamingText;
  reassigned.coalesceMs = Number.NaN;
  await reassigned.updateComplete;
  expect((reassigned as unknown as Internals).coalescer.throttleMs).to.equal(
    50
  );
});

it("honors coalesceMs reassigned after mount for a subsequent burst, not just the initial attribute mapping", async () => {
  const el = (await fixture(
    html`<lr-streaming-text coalesce-ms="5000"></lr-streaming-text>`
  )) as LyraStreamingText;
  expect(el.coalesceMs, "precondition: mounted with the large window").to.equal(
    5000
  );

  // Shrink the window well below the original mount-time value before
  // starting a fresh burst -- if the reassignment didn't actually reach the
  // underlying coalescer, this burst would still be governed by the stale
  // 5000ms window and wouldn't flush within this test's real-time budget.
  el.coalesceMs = 50;
  await el.updateComplete;

  el.content = "a";
  await el.updateComplete;
  el.content = "ab";
  await el.updateComplete;
  el.content = "abc";
  await el.updateComplete;

  await waitUntil(() => plainText(el) === "abc", "the burst never flushed", { timeout: 3000 });
  expect(
    plainText(el),
    "the burst should flush using the newly-assigned coalesceMs, not the original 5000ms window"
  ).to.equal("abc");
});

it("schedules and cancels coalescing with the adopted document window", async () => {
  const el = (await fixture(
    html`<lr-streaming-text coalesce-ms="5000"></lr-streaming-text>`
  )) as LyraStreamingText;
  const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const ownerWindow = iframe.contentWindow!;
  const originalSetTimeout = ownerWindow.setTimeout;
  const originalClearTimeout = ownerWindow.clearTimeout;
  const callbacks = new Map<number, () => void>();
  const clears: number[] = [];
  ownerWindow.setTimeout = ((handler: TimerHandler) => {
    if (typeof handler === "function") callbacks.set(81, () => handler());
    return 81;
  }) as typeof ownerWindow.setTimeout;
  ownerWindow.clearTimeout = ((handle?: number) => {
    if (handle !== undefined) {
      clears.push(handle);
      callbacks.delete(handle);
    }
  }) as typeof ownerWindow.clearTimeout;

  try {
    el.remove();
    iframe.contentDocument!.adoptNode(el);
    (el as unknown as Internals).coalescer.announce("coalesced in the frame");
    expect(callbacks.has(81), "the adopted window must schedule the coalescer")
      .to.be.true;

    iframe.contentDocument!.body.append(el);
    el.remove();
    expect(clears).to.include(81);
    expect(callbacks.size).to.equal(0);
  } finally {
    el.remove();
    ownerWindow.setTimeout = originalSetTimeout;
    ownerWindow.clearTimeout = originalClearTimeout;
    iframe.remove();
  }
});

async function withIframeCoalescerSpy(
  run: (ctx: {
    el: LyraStreamingText;
    iframe: HTMLIFrameElement;
    callbacks: Map<number, () => void>;
    scheduled: number[];
    clears: number[];
  }) => void | Promise<void>,
): Promise<void> {
  const el = await fixture<LyraStreamingText>(
    html`<lr-streaming-text coalesce-ms="5000"></lr-streaming-text>`,
  );
  const iframe = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const ownerWindow = iframe.contentWindow!;
  const originalSetTimeout = ownerWindow.setTimeout;
  const originalClearTimeout = ownerWindow.clearTimeout;
  const callbacks = new Map<number, () => void>();
  const scheduled: number[] = [];
  const clears: number[] = [];
  let nextHandle = 80;
  ownerWindow.setTimeout = ((handler: TimerHandler, delay?: number, ...args: unknown[]) => {
    if (typeof handler !== 'function') return originalSetTimeout.call(ownerWindow, handler, delay);
    if (delay !== 5000) return originalSetTimeout.call(ownerWindow, () => handler(...args), delay);
    const handle = ++nextHandle;
    scheduled.push(handle);
    callbacks.set(handle, () => handler(...args));
    return handle;
  }) as typeof ownerWindow.setTimeout;
  ownerWindow.clearTimeout = ((handle?: number) => {
    if (handle !== undefined && callbacks.has(handle)) {
      clears.push(handle);
      callbacks.delete(handle);
    } else {
      originalClearTimeout.call(ownerWindow, handle);
    }
  }) as typeof ownerWindow.clearTimeout;

  try {
    await run({ el, iframe, callbacks, scheduled, clears });
  } finally {
    (el as unknown as Internals).coalescer.cancel();
    el.remove();
    ownerWindow.setTimeout = originalSetTimeout;
    ownerWindow.clearTimeout = originalClearTimeout;
    iframe.remove();
  }
}

it('releases the former iframe window from the coalescer on disconnect', async () => {
  await withIframeCoalescerSpy(async ({ el, iframe, callbacks, scheduled, clears }) => {
    iframe.contentDocument!.body.append(el);
    el.content = 'queued in frame';
    await el.updateComplete;
    expect(scheduled.length, 'the iframe window owns the pending coalescer timer').to.equal(1);
    const pendingHandle = scheduled[0]!;

    el.remove();
    expect(clears).to.include(pendingHandle);
    expect(callbacks.size).to.equal(0);

    (el as unknown as Internals).coalescer.announce('after disconnect');
    expect(scheduled.length, 'disconnect releases the former iframe window').to.equal(1);
    expect(callbacks.size).to.equal(0);
  });
});

it('releases the former iframe window from the coalescer when adopted into a windowless document', async () => {
  await withIframeCoalescerSpy(({ el, iframe, callbacks, scheduled, clears }) => {
    el.remove();
    iframe.contentDocument!.adoptNode(el);
    (el as unknown as Internals).coalescer.announce('queued in iframe');
    expect(scheduled.length, 'the adopted iframe window schedules the coalescer').to.equal(1);
    const pendingHandle = scheduled[0]!;

    document.implementation.createHTMLDocument('windowless').adoptNode(el);
    expect(clears).to.include(pendingHandle);
    expect(callbacks.size).to.equal(0);

    (el as unknown as Internals).coalescer.announce('after windowless adoption');
    expect(scheduled.length, 'windowless adoption releases the former iframe window').to.equal(1);
    expect(callbacks.size).to.equal(0);
  });
});

describe("content mode", () => {
  it("is auto when the content-mode attribute is absent", async () => {
    const el = (await fixture(
      html`<lr-streaming-text></lr-streaming-text>`
    )) as LyraStreamingText;
    expect(el.contentMode).to.equal("auto");
  });

  it("reads and reflects the markdown mode", async () => {
    const el = (await fixture(
      html`<lr-streaming-text content-mode="markdown"></lr-streaming-text>`
    )) as LyraStreamingText;
    expect(el.contentMode).to.equal("markdown");
    expect(el.getAttribute("content-mode")).to.equal("markdown");
  });

  it("reads the plain mode", async () => {
    const el = (await fixture(
      html`<lr-streaming-text content-mode="plain"></lr-streaming-text>`
    )) as LyraStreamingText;
    expect(el.contentMode).to.equal("plain");
  });

  it("reflects a programmatic contentMode assignment", async () => {
    const el = (await fixture(
      html`<lr-streaming-text></lr-streaming-text>`
    )) as LyraStreamingText;

    el.contentMode = "markdown";
    await el.updateComplete;
    expect(el.getAttribute("content-mode")).to.equal("markdown");

    el.contentMode = "plain";
    await el.updateComplete;
    expect(el.getAttribute("content-mode")).to.equal("plain");

    el.contentMode = "auto";
    await el.updateComplete;
    expect(el.getAttribute("content-mode")).to.equal("auto");
  });
});

describe("coalescing", () => {
  it("flushes the element's initial content immediately, even with a huge coalesce-ms window", async () => {
    // coalesce-ms is set absurdly high on purpose: if the very first update
    // weren't force-flushed, this assertion would only ever pass after a
    // 5s real-timer wait -- proving the "no artificial startup delay" claim
    // in the class doc without actually waiting 5s.
    const el = (await fixture(
      html`<lr-streaming-text
        coalesce-ms="5000"
        .content=${"hello"}
      ></lr-streaming-text>`
    )) as LyraStreamingText;
    expect(plainText(el)).to.equal("hello");
  });

  it("coalesces a rapid burst of subsequent content changes across several render passes, keeping only the latest", async () => {
    const el = (await fixture(
      html`<lr-streaming-text coalesce-ms="150"></lr-streaming-text>`
    )) as LyraStreamingText;
    expect(
      plainText(el),
      "the initial empty content is the forced first flush"
    ).to.equal("");

    // Each assignment below is its own Lit update pass (separated by an
    // awaited updateComplete), not a single batched pass -- proving the
    // *Announcer's* coalescing, not just Lit's own synchronous batching.
    el.content = "a";
    await el.updateComplete;
    el.content = "ab";
    await el.updateComplete;
    el.content = "abc";
    await el.updateComplete;

    expect(
      plainText(el),
      "nothing should have flushed yet -- still inside the coalesce window"
    ).to.equal("");

    await waitUntil(() => plainText(el) === "abc", "the burst never flushed", { timeout: 3000 });
    expect(
      plainText(el),
      "only the latest value in the burst should ever land"
    ).to.equal("abc");
  });

  it("flushes immediately, bypassing the coalesce window, when streaming transitions from true to false", async () => {
    const el = (await fixture(
      html`<lr-streaming-text streaming coalesce-ms="5000"></lr-streaming-text>`
    )) as LyraStreamingText;
    expect(plainText(el)).to.equal("");

    el.content = "final chunk";
    el.streaming = false;
    await el.updateComplete;

    expect(
      plainText(el),
      "the stream-end transition must force-flush the final content"
    ).to.equal("final chunk");
  });

  it("flushes immediately, bypassing the coalesce window, when streaming restarts (false -> true) on a reused element", async () => {
    const el = (await fixture(
      html`<lr-streaming-text coalesce-ms="5000"></lr-streaming-text>`
    )) as LyraStreamingText;

    // Finish a first stream so the element is left showing that stream's
    // final content, exactly like a reused chat-message element would be
    // between two separate assistant turns.
    el.content = "first stream final content";
    el.streaming = true;
    await el.updateComplete;
    el.streaming = false;
    await el.updateComplete;
    expect(
      plainText(el),
      "precondition: the first stream flushed its final content"
    ).to.equal("first stream final content");

    // Restarting the stream on the same element with new content must
    // force-flush immediately -- otherwise the previous stream's stale final
    // content would keep showing for up to the full 5000ms coalesce window
    // even though a new stream has already started.
    el.content = "second stream first chunk";
    el.streaming = true;
    await el.updateComplete;

    expect(
      plainText(el),
      "a stream restart must force-flush immediately"
    ).to.equal("second stream first chunk");
  });

  it("does not force-flush a no-op reassignment of streaming to the same value", async () => {
    const el = (await fixture(
      html`<lr-streaming-text streaming coalesce-ms="5000"></lr-streaming-text>`
    )) as LyraStreamingText;
    el.content = "partial";
    el.streaming = true; // no-op: already true, must not force-flush
    await el.updateComplete;
    expect(
      plainText(el),
      "reassigning streaming to its current value must not bypass the coalesce window"
    ).to.equal("");
  });

  it("cancels any pending coalesced flush on disconnect", async () => {
    const el = (await fixture(
      html`<lr-streaming-text coalesce-ms="60"></lr-streaming-text>`
    )) as LyraStreamingText;
    el.content = "partial";
    await el.updateComplete;
    expect(
      (el as unknown as Internals).displayedContent,
      "precondition: still queued, not yet flushed"
    ).to.equal("");

    el.remove();
    // wait-reason: asserts a disconnected element never flushes after the 60ms coalesce window
    await aTimeout(120);
    expect(
      (el as unknown as Internals).displayedContent,
      "a disconnected element must not still flush a pending burst"
    ).to.equal("");
  });

  it("flushes the latest public content when reconnected after a pending update was cancelled", async () => {
    const el = (await fixture(
      html`<lr-streaming-text
        coalesce-ms="5000"
        content="first"
      ></lr-streaming-text>`
    )) as LyraStreamingText;
    expect(plainText(el)).to.equal("first");
    el.content = "latest while reconnecting";
    await el.updateComplete;
    expect(plainText(el)).to.equal("first");

    el.remove();
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(plainText(el)).to.equal("latest while reconnecting");
    } finally {
      el.remove();
    }
  });
});

describe("Markdown heuristic memoization", () => {
  it("does not re-run auto-detection on a render triggered only by streaming, with no displayedContent change", async () => {
    const el = (await fixture(
      html`<lr-streaming-text
        .content=${"just plain prose, no Markdown syntax here"}
      ></lr-streaming-text>`
    )) as LyraStreamingText;
    await el.updateComplete;

    const originalTest = RegExp.prototype.test;
    let scans = 0;
    try {
      RegExp.prototype.test = function (this: RegExp, str: string): boolean {
        scans++;
        return originalTest.call(this, str);
      };

      // Neither of these transitions touches `content`/`displayedContent` --
      // each is still its own genuine `streaming` change (so each re-renders),
      // but the text the heuristic would scan is identical both times.
      el.streaming = true;
      await el.updateComplete;
      el.streaming = false;
      await el.updateComplete;

      expect(
        scans,
        "a render triggered only by `streaming` toggling must not re-scan unchanged displayedContent"
      ).to.equal(0);
    } finally {
      RegExp.prototype.test = originalTest;
    }
  });

  it("skips re-running the regex battery when already-matched content only appends", async () => {
    // content-mode="plain" keeps the rendered output on the plain-text path (so no
    // <lr-markdown>/marked regex activity pollutes the counter below) while the
    // auto-detect scan in willUpdate still runs on every displayedContent change.
    const el = (await fixture(
      html`<lr-streaming-text
        content-mode="plain"
        .content=${"# Heading"}
      ></lr-streaming-text>`
    )) as LyraStreamingText;
    await el.updateComplete;

    const originalTest = RegExp.prototype.test;
    let scans = 0;
    try {
      RegExp.prototype.test = function (this: RegExp, str: string): boolean {
        scans++;
        return originalTest.call(this, str);
      };

      el.content = "# Heading\n\nmore streamed prose arriving later";
      // The false -> true streaming transition forces the coalescer to flush the new
      // content within this same update, so the appended text reaches displayedContent
      // (and the memo check) without waiting out a coalesce window.
      el.streaming = true;
      await el.updateComplete;

      expect(
        scans,
        "appended content whose prefix already matched must not re-run the full pattern battery"
      ).to.equal(0);
    } finally {
      RegExp.prototype.test = originalTest;
    }
  });

  it("re-evaluates auto-detection when content is replaced rather than appended", async () => {
    const el = (await fixture(
      html`<lr-streaming-text .content=${"# Heading"}></lr-streaming-text>`
    )) as LyraStreamingText;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector("lr-markdown"),
      "precondition: auto-detected as Markdown"
    ).to.exist;

    // A brand-new stream on a reused element: the replacement is not an append of the
    // previous text, so the memoized "already matched" result must not stick.
    el.content = "plain prose for a brand-new stream";
    el.streaming = true;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector("lr-markdown") == null).to.be.true;
    expect(el.shadowRoot!.querySelector(".plain")).to.exist;
  });

  it("re-evaluates a boundary-sensitive match when appended text invalidates it", async () => {
    const el = (await fixture(
      html`<lr-streaming-text .content=${"_x_"}></lr-streaming-text>`
    )) as LyraStreamingText;
    expect(
      el.shadowRoot!.querySelector("lr-markdown"),
      "the closed emphasis is initially Markdown"
    ).to.exist;

    el.content = "_x_a";
    el.streaming = true;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector("lr-markdown") === null).to.be.true;
    expect(plainText(el)).to.equal("_x_a");
  });
});

describe("Markdown auto-detection and rendering mode", () => {
  it("renders plain prose through the .plain text container by default", async () => {
    const el = (await fixture(
      html`<lr-streaming-text
        .content=${"just some ordinary sentence, nothing special."}
      ></lr-streaming-text>`
    )) as LyraStreamingText;
    expect(el.shadowRoot!.querySelector(".plain")).to.exist;
    expect(el.shadowRoot!.querySelector("lr-markdown") == null).to.be.true;
  });

  it("auto-detects Markdown syntax and routes it through lr-markdown", async () => {
    const el = (await fixture(
      html`<lr-streaming-text
        .content=${"# Heading\n\nSome **bold** text."}
      ></lr-streaming-text>`
    )) as LyraStreamingText;
    expect(el.shadowRoot!.querySelector("lr-markdown")).to.exist;
    expect(el.shadowRoot!.querySelector(".plain") == null).to.be.true;
  });

  it("forwards languages verbatim to the composed lr-markdown", async () => {
    const languages = { bash: { name: "bash", scopeName: "source.bash" } };
    const el = (await fixture(
      html`<lr-streaming-text
        content-mode="markdown"
        .languages=${languages}
      ></lr-streaming-text>`
    )) as LyraStreamingText;
    const markdown = el.shadowRoot!.querySelector("lr-markdown") as unknown as {
      languages?: typeof languages;
    };
    expect(markdown.languages).to.equal(languages);
  });

  it("forwards the composed lr-markdown's own defaults unchanged when the markdown configuration properties are left unset", async () => {
    const el = (await fixture(
      html`<lr-streaming-text content-mode="markdown"></lr-streaming-text>`
    )) as LyraStreamingText;
    const markdown = el.shadowRoot!.querySelector("lr-markdown") as unknown as {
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
    expect(markdown.htmlMode).to.equal("sanitize");
    expect(markdown.withoutGfm).to.equal(false);
    expect(markdown.withoutImages).to.equal(false);
    expect(markdown.linkTarget).to.equal("_blank");
    expect(markdown.internalLinkPrefix).to.equal("");
    expect(markdown.headingOffset).to.equal(0);
    expect(markdown.withoutSyntaxHighlighting).to.equal(false);
    expect(markdown.headingAnchors).to.equal(false);
    expect(markdown.math).to.equal(false);
    expect(markdown.maxHeight).to.equal("");
  });

  it("renders identically to before these markdown configuration properties existed, when left unset (unset-regression)", async () => {
    // Regression test: proves that adding tabSize/htmlMode/withoutGfm/linkTarget/internalLinkPrefix/
    // headingOffset/withoutSyntaxHighlighting/headingAnchors/math/maxHeight did not change any rendered output
    // for a consumer who sets none of them -- a raw inline event-handler attribute is still
    // sanitized away (default htmlMode="sanitize"), a source "#" heading still renders <h1>
    // (heading-offset default 0), and a link still gets the unchanged target="_blank"
    // rel="noopener noreferrer" default.
    (window as unknown as { __lyraStreamingTextXss?: boolean }).__lyraStreamingTextXss = undefined;
    const el = (await fixture(
      html`<lr-streaming-text
        content-mode="markdown"
        .content=${'# Heading\n\nSome **bold** text and a [link](https://example.com).\n\nhi <img alt="test" onerror="window.__lyraStreamingTextXss = true">'}
      ></lr-streaming-text>`
    )) as LyraStreamingText;
    const markdown = el.shadowRoot!.querySelector("lr-markdown")!;
    await waitUntil(() => markdown.shadowRoot!.querySelector("img") !== null);

    expect(markdown.shadowRoot!.querySelector("h1"), 'a source "#" still renders <h1>').to.exist;
    const img = markdown.shadowRoot!.querySelector("img")!;
    expect(img.getAttribute("onerror"), "the inline event handler is still sanitized away").to.equal(null);
    expect(
      (window as unknown as { __lyraStreamingTextXss?: boolean }).__lyraStreamingTextXss
    ).to.equal(undefined);
    const link = markdown.shadowRoot!.querySelector("a")!;
    expect(link.getAttribute("target")).to.equal("_blank");
    expect(link.getAttribute("rel")).to.equal("noopener noreferrer");
  });

  it("forwards non-default markdown configuration properties verbatim to the composed lr-markdown", async () => {
    const el = (await fixture(
      html`<lr-streaming-text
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
      ></lr-streaming-text>`
    )) as LyraStreamingText;
    const markdown = el.shadowRoot!.querySelector("lr-markdown") as unknown as {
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
    expect(markdown.htmlMode).to.equal("escape");
    expect(markdown.withoutGfm).to.equal(true);
    expect(markdown.withoutImages).to.equal(true);
    expect(markdown.linkTarget).to.equal("");
    expect(markdown.internalLinkPrefix).to.equal("/docs/");
    expect(markdown.headingOffset).to.equal(2);
    expect(markdown.withoutSyntaxHighlighting).to.equal(true);
    expect(markdown.headingAnchors).to.equal(true);
    expect(markdown.math).to.equal(true);
    expect(markdown.maxHeight).to.equal("10rem");
  });

  it("a forwarded without-images renders streamed image Markdown as alt text in the composed lr-markdown", async () => {
    const el = (await fixture(
      html`<lr-streaming-text
        content-mode="markdown"
        without-images
        .content=${'![beacon alt](https://example.invalid/streaming-text-beacon.png) and <img src="https://example.invalid/raw.png" alt="raw alt"> end'}
      ></lr-streaming-text>`
    )) as LyraStreamingText;
    const markdown = el.shadowRoot!.querySelector("lr-markdown")!;
    await waitUntil(() => markdown.shadowRoot!.querySelector('[part="content"] p') !== null);
    const content = markdown.shadowRoot!.querySelector('[part="content"]')!;
    expect(content.querySelectorAll("img").length).to.equal(0);
    expect(content.textContent).to.include("beacon alt and raw alt end");
  });

  it("forwards link-schemes to the composed lr-markdown, which renders refused links as text", async () => {
    const el = (await fixture(
      html`<lr-streaming-text
        content-mode="markdown"
        link-schemes="https"
        .content=${"[safe](https://example.com) [plain](http://example.com) end"}
      ></lr-streaming-text>`
    )) as LyraStreamingText;
    const markdown = el.shadowRoot!.querySelector("lr-markdown") as unknown as HTMLElement & { linkSchemes?: string };
    expect(markdown.linkSchemes).to.equal("https");
    await waitUntil(() => markdown.shadowRoot!.querySelector('[part="content"] p') !== null);
    const content = markdown.shadowRoot!.querySelector('[part="content"]')!;
    expect([...content.querySelectorAll("a")].map((a) => a.getAttribute("href"))).to.deep.equal(["https://example.com"]);
    expect(content.textContent).to.include("safe plain end");
  });

  it("leaves the composed lr-markdown linkSchemes unset by default (unset-regression)", async () => {
    const el = (await fixture(html`<lr-streaming-text content-mode="markdown"></lr-streaming-text>`)) as LyraStreamingText;
    const markdown = el.shadowRoot!.querySelector("lr-markdown") as unknown as { linkSchemes?: string };
    expect(el.linkSchemes).to.equal(undefined);
    expect(markdown.linkSchemes).to.equal(undefined);
  });

  it('a forwarded non-default linkTarget still gets the composed lr-markdown\'s rel="noopener noreferrer" guard, and never a bare "opener"', async () => {
    const el = (await fixture(
      html`<lr-streaming-text
        content-mode="markdown"
        link-target="_self"
        .content=${"[docs](https://example.com/docs)"}
      ></lr-streaming-text>`
    )) as LyraStreamingText;
    const markdown = el.shadowRoot!.querySelector("lr-markdown")!;
    await waitUntil(() => markdown.shadowRoot!.querySelector("a") !== null);
    const a = markdown.shadowRoot!.querySelector("a")!;
    expect(a.getAttribute("target")).to.equal("_self");
    expect(a.getAttribute("rel")).to.equal("noopener noreferrer");
    expect(a.getAttribute("rel")).to.not.match(/(?:^|\s)opener(?:\s|$)/);
  });

  it('omits target/rel entirely on a forwarded link-target="" (same-tab links), matching the composed lr-markdown\'s own contract', async () => {
    const el = (await fixture(
      html`<lr-streaming-text
        content-mode="markdown"
        link-target=""
        .content=${"[docs](https://example.com/docs)"}
      ></lr-streaming-text>`
    )) as LyraStreamingText;
    const markdown = el.shadowRoot!.querySelector("lr-markdown")!;
    await waitUntil(() => markdown.shadowRoot!.querySelector("a") !== null);
    const a = markdown.shadowRoot!.querySelector("a")!;
    expect(a.hasAttribute("target")).to.be.false;
    expect(a.hasAttribute("rel")).to.be.false;
  });

  it('contentMode="markdown" forces Markdown rendering even for plain-looking content', async () => {
    const el = (await fixture(
      html`<lr-streaming-text
        content-mode="markdown"
        .content=${"no Markdown syntax here at all"}
      ></lr-streaming-text>`
    )) as LyraStreamingText;
    expect(el.shadowRoot!.querySelector("lr-markdown")).to.exist;
  });

  it('contentMode="plain" forces plain-text rendering even for Markdown-looking content', async () => {
    const el = (await fixture(
      html`<lr-streaming-text
        content-mode="plain"
        .content=${"# Heading with **bold**"}
      ></lr-streaming-text>`
    )) as LyraStreamingText;
    expect(el.shadowRoot!.querySelector("lr-markdown") == null).to.be.true;
    expect(plainText(el)).to.equal("# Heading with **bold**");
  });

  it("forwards streaming through to the nested lr-markdown as its own streaming hint prop", async () => {
    const el = (await fixture(
      html`<lr-streaming-text
        streaming
        content-mode="markdown"
        .content=${"# Heading"}
      ></lr-streaming-text>`
    )) as LyraStreamingText;
    const md = el.shadowRoot!.querySelector("lr-markdown") as unknown as {
      streaming: boolean;
    };
    expect(md.streaming).to.be.true;
  });

  it('contains private composed events from its owned Markdown renderer', async () => {
    const el = await fixture<LyraStreamingText>(html`
      <lr-streaming-text
        content-mode="markdown"
        content="# Heading"
      ></lr-streaming-text>
    `);
    const markdown = el.shadowRoot!.querySelector('lr-markdown')!;
    const leaked: string[] = [];
    for (const name of [
      'lr-highlight-activate',
      'lr-text-select',
      'lr-anchor-result',
    ]) {
      const listener = () => { leaked.push(name); };
      el.addEventListener(name, listener);
      markdown.dispatchEvent(new CustomEvent(name, {
        bubbles: true,
        composed: true,
        detail: {},
      }));
      el.removeEventListener(name, listener);
    }
    expect(leaked).to.deep.equal([]);
  });

  it('exposes real internal link activation without the retired link-click event', async () => {
    const el = await fixture<LyraStreamingText>(html`
      <lr-streaming-text
        content-mode="markdown"
        internal-link-prefix="/docs/"
        .content=${'[setup](/docs/setup)'}
      ></lr-streaming-text>
    `);
    const markdown = el.shadowRoot!.querySelector('lr-markdown')!;
    await waitUntil(() => markdown.shadowRoot!.querySelector('a') !== null);
    const link = markdown.shadowRoot!.querySelector('a')!;
    let retiredEvents = 0;
    el.addEventListener('lr-link-click', () => retiredEvents++);
    const activation = oneEvent(el, 'lr-link-activate');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
    link.dispatchEvent(click);
    const event = await activation as CustomEvent<{ href: string }>;
    expect(event.detail).to.deep.equal({ href: '/docs/setup' });
    expect(click.defaultPrevented).to.equal(true);
    expect(retiredEvents).to.equal(0);
  });
});

describe("composed lr-markdown CSS parts forwarding", () => {
  const LINK_AND_IMAGE_CONTENT =
    "[docs](https://example.com/docs)\n\n![alt text](https://example.com/pic.png)";

  it("forwards the composed lr-markdown's documented parts so a host-level ::part(link)/::part(img) rule reaches the rendered <a>/<img>, matching the same rule applied directly to lr-markdown", async () => {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-streaming-text.parts-probe::part(link) {
            color: rgb(1, 2, 3);
          }
          lr-streaming-text.parts-probe::part(img) {
            border: 4px solid rgb(9, 8, 7);
          }
          lr-markdown.parts-probe::part(link) {
            color: rgb(1, 2, 3);
          }
          lr-markdown.parts-probe::part(img) {
            border: 4px solid rgb(9, 8, 7);
          }
        </style>
        <lr-streaming-text
          class="parts-probe"
          content-mode="markdown"
          .content=${LINK_AND_IMAGE_CONTENT}
        ></lr-streaming-text>
        <lr-markdown class="parts-probe" .content=${LINK_AND_IMAGE_CONTENT}></lr-markdown>
      </div>
    `);
    const streaming = wrapper.querySelector("lr-streaming-text") as LyraStreamingText;
    const direct = wrapper.querySelector("lr-markdown")!;
    const nested = streaming.shadowRoot!.querySelector("lr-markdown")!;
    await waitUntil(() => nested.shadowRoot!.querySelector("img") !== null);
    await waitUntil(() => direct.shadowRoot!.querySelector("img") !== null);

    const nestedLink = nested.shadowRoot!.querySelector("a")!;
    const nestedImg = nested.shadowRoot!.querySelector("img")!;
    const directLink = direct.shadowRoot!.querySelector("a")!;
    const directImg = direct.shadowRoot!.querySelector("img")!;

    expect(
      getComputedStyle(nestedLink).color,
      "the forwarded link part must actually receive the outer host-level rule",
    ).to.equal("rgb(1, 2, 3)");
    expect(getComputedStyle(nestedLink).color).to.equal(getComputedStyle(directLink).color);
    expect(getComputedStyle(nestedImg).borderTopWidth).to.equal("4px");
    expect(getComputedStyle(nestedImg).borderTopWidth).to.equal(
      getComputedStyle(directImg).borderTopWidth,
    );
    expect(getComputedStyle(nestedImg).borderTopColor).to.equal(
      getComputedStyle(directImg).borderTopColor,
    );
  });

  it("keeps its own base/cursor parts reachable via ::part() after the lr-markdown exportparts forwarding was added, proving no name collision", async () => {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-streaming-text.own-parts-probe::part(base) {
            background-color: rgb(4, 5, 6);
          }
          lr-streaming-text.own-parts-probe::part(cursor) {
            background-color: rgb(7, 8, 9);
          }
        </style>
        <lr-streaming-text
          class="own-parts-probe"
          streaming
          .content=${"hi"}
        ></lr-streaming-text>
      </div>
    `);
    const el = wrapper.querySelector("lr-streaming-text") as LyraStreamingText;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const cursor = el.shadowRoot!.querySelector('[part="cursor"]') as HTMLElement;
    expect(getComputedStyle(base).backgroundColor).to.equal("rgb(4, 5, 6)");
    expect(getComputedStyle(cursor).backgroundColor).to.equal("rgb(7, 8, 9)");
  });
});

describe("looksLikeMarkdown()", () => {
  it("returns false for empty or plain prose", () => {
    expect(looksLikeMarkdown("")).to.be.false;
    expect(looksLikeMarkdown("just a normal sentence with no special syntax"))
      .to.be.false;
  });

  it("recognizes headings, emphasis, code, lists, links, and blockquotes", () => {
    expect(looksLikeMarkdown("# Heading")).to.be.true;
    expect(looksLikeMarkdown("some **bold** text")).to.be.true;
    expect(looksLikeMarkdown("some _italic_ text")).to.be.true;
    expect(looksLikeMarkdown("inline `code` span")).to.be.true;
    expect(looksLikeMarkdown("```\nfenced\n```")).to.be.true;
    expect(looksLikeMarkdown("- a bullet item")).to.be.true;
    expect(looksLikeMarkdown("1. a numbered item")).to.be.true;
    expect(looksLikeMarkdown("see [the docs](https://example.com)")).to.be.true;
    expect(looksLikeMarkdown("> a quoted line")).to.be.true;
  });
});

describe("cursor", () => {
  it("renders no cursor part while not streaming", async () => {
    const el = (await fixture(
      html`<lr-streaming-text .content=${"hi"}></lr-streaming-text>`
    )) as LyraStreamingText;
    expect(el.shadowRoot!.querySelector('[part="cursor"]') == null).to.be.true;
  });

  it("renders a decorative (aria-hidden) cursor part while streaming", async () => {
    const el = (await fixture(
      html`<lr-streaming-text streaming .content=${"hi"}></lr-streaming-text>`
    )) as LyraStreamingText;
    const cursor = el.shadowRoot!.querySelector('[part="cursor"]');
    expect(cursor != null).to.equal(true);
    expect(cursor!.getAttribute("aria-hidden")).to.equal("true");
  });

  it("gives the cursor an ambient looping blink and renders it statically under reduced motion", async () => {
    // Regression test: this used to assert --lr-transition-base (a 180ms
    // discrete-state-flip token), which made the cursor strobe roughly every
    // 90ms instead of the calm, ambient blink lr-typing-indicator's own
    // cursor variant produces via --lr-transition-ambient.
    await setReducedMotion("no-preference");
    try {
      const el = (await fixture(
        html`<lr-streaming-text streaming .content=${"hi"}></lr-streaming-text>`
      )) as LyraStreamingText;
      const cursor = el.shadowRoot!.querySelector(
        '[part="cursor"]'
      ) as HTMLElement;
      const fullMotion = getComputedStyle(cursor);
      expect(fullMotion.animationName).to.equal(
        "lr-streaming-text-cursor-blink"
      );
      expect(fullMotion.animationDuration).to.equal("1.8s");
      expect(fullMotion.animationIterationCount).to.equal("infinite");

      await setReducedMotion("reduce");
      expect(matchMedia("(prefers-reduced-motion: reduce)").matches).to.equal(
        true
      );
      const reducedMotion = getComputedStyle(cursor);
      expect(reducedMotion.animationName).to.equal("none");
      expect(reducedMotion.opacity).to.equal("1");
    } finally {
      await setReducedMotion("no-preference");
    }
  });

  it("sizes the rendered cursor from its themeable width and height properties", async () => {
    const el = (await fixture(html`
      <lr-streaming-text
        streaming
        .content=${"hi"}
        style="--lr-inline-cursor-width: 7px; --lr-inline-cursor-height: 19px;"
      ></lr-streaming-text>
    `)) as LyraStreamingText;
    const cursor = el.shadowRoot!.querySelector(
      '[part="cursor"]'
    ) as HTMLElement;
    const computed = getComputedStyle(cursor);
    expect(computed.inlineSize).to.equal("7px");
    expect(computed.blockSize).to.equal("19px");
    expect(computed.borderRadius).to.equal("7px");
  });

  it("inherits the shared inline-cursor hooks from an ancestor", async () => {
    const wrapper = await fixture(html`
      <div
        style="--lr-inline-cursor-width: 6px; --lr-inline-cursor-height: 18px;"
      >
        <lr-streaming-text streaming content="hi"></lr-streaming-text>
      </div>
    `);
    const el = wrapper.querySelector("lr-streaming-text") as LyraStreamingText;
    const cursor = el.shadowRoot!.querySelector(
      '[part="cursor"]'
    ) as HTMLElement;
    const computed = getComputedStyle(cursor);
    expect(computed.inlineSize).to.equal("6px");
    expect(computed.blockSize).to.equal("18px");
  });
});

it("does not dispatch an invented event name -- purely property-driven otherwise", async () => {
  const el = (await fixture(
    html`<lr-streaming-text></lr-streaming-text>`
  )) as LyraStreamingText;
  let sawEvent = false;
  const onAny = () => (sawEvent = true);
  el.addEventListener("lr-streaming-text-change", onAny);
  el.content = "hello";
  el.streaming = true;
  await el.updateComplete;
  el.streaming = false;
  await el.updateComplete;
  expect(sawEvent).to.be.false;
});

describe("lr-content-settled", () => {
  it("fires a composed, bubbling, null-detail event once coalesced content reaches the DOM in plain mode", async () => {
    const el = (await fixture(
      html`<lr-streaming-text content-mode="plain"></lr-streaming-text>`
    )) as LyraStreamingText;
    const pending = oneEvent(el, "lr-content-settled");
    el.content = "hello";
    const event = (await pending) as CustomEvent<null>;
    expect(event.detail).to.equal(null);
    expect(event.bubbles).to.be.true;
    expect(event.composed).to.be.true;
    expect(plainText(el)).to.equal("hello");
  });

  it("bubbles lr-markdown's own settle event through unmodified in markdown mode, never a duplicate emitted by this element itself", async () => {
    const el = (await fixture(
      html`<lr-streaming-text content-mode="markdown"></lr-streaming-text>`
    )) as LyraStreamingText;
    const origins: EventTarget[] = [];
    el.addEventListener("lr-content-settled", (event) => {
      origins.push((event as CustomEvent).composedPath()[0] as EventTarget);
    });
    const pending = oneEvent(el, "lr-content-settled");
    el.content = "# Heading";
    await pending;
    // The inner <lr-markdown> can settle more than once as its optional parser peers resolve --
    // give any further settle a chance to arrive before checking every observed origin.
    // wait-reason: asserts no further settle origin differs; absence window for a possible extra settle
    await aTimeout(80);
    expect(origins.length, "at least one settle should have bubbled through").to.be.greaterThan(0);
    for (const origin of origins) {
      expect(
        origin,
        "every observed lr-content-settled must originate from the inner lr-markdown, never this element itself",
      ).to.not.equal(el);
    }
    const inner = el.shadowRoot!.querySelector("lr-markdown");
    expect(inner, "markdown mode should compose an inner <lr-markdown>").to.exist;
  });

  it("does not fire when only streaming toggles with no content assigned yet", async () => {
    const el = (await fixture(
      html`<lr-streaming-text content-mode="plain"></lr-streaming-text>`
    )) as LyraStreamingText;
    await el.updateComplete;
    let count = 0;
    el.addEventListener("lr-content-settled", () => {
      count += 1;
    });
    el.streaming = true;
    await el.updateComplete;
    el.streaming = false;
    await el.updateComplete;
    expect(count).to.equal(0);
  });

  it('does not fire lr-content-settled when disconnected before an update completes in plain mode', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement('lr-streaming-text') as LyraStreamingText;
    el.contentMode = 'plain';
    let settled = 0;
    el.addEventListener('lr-content-settled', () => {
      settled += 1;
    });
    host.append(el);
    el.content = 'detached before update';
    el.remove();
    await el.updateComplete;
    expect((el as unknown as Internals).displayedContent).to.equal('detached before update');
    expect(settled, 'first update finishing while disconnected must not emit lr-content-settled').to.equal(0);

    const mounted = await fixture<LyraStreamingText>(
      html`<lr-streaming-text content-mode="plain" content="initial"></lr-streaming-text>`,
    );
    let mountedSettled = 0;
    mounted.addEventListener('lr-content-settled', () => {
      mountedSettled += 1;
    });
    (mounted as unknown as Internals).coalescer.announce('flushed before disconnect', { force: true });
    mounted.remove();
    await mounted.updateComplete;
    expect((mounted as unknown as Internals).displayedContent).to.equal('flushed before disconnect');
    expect(mountedSettled, 'subsequent flush finishing while disconnected must not emit lr-content-settled').to.equal(0);
  });
});

it("is accessible in the default (empty, not streaming) state", async () => {
  const el = (await fixture(
    html`<lr-streaming-text></lr-streaming-text>`
  )) as LyraStreamingText;
  await expect(el).to.be.accessible();
});

it("is accessible while streaming, populated with Markdown content and a visible cursor", async () => {
  const el = (await fixture(
    html`<lr-streaming-text
      streaming
      .content=${"# Heading\n\nSome **bold** text and a [link](https://example.com)."}
    ></lr-streaming-text>`
  )) as LyraStreamingText;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

assertStreamingTextWhitespace('lr-streaming-text');

describe('lr-streaming-text forwarded Markdown parts and code direction', () => {
  const innerOf = (el: LyraStreamingText): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('lr-markdown')!;
  const innerRoot = (el: LyraStreamingText): ShadowRoot => innerOf(el).shadowRoot!;

  async function mount(content: string, dir: 'ltr' | 'rtl' = 'ltr', mode = 'markdown'): Promise<LyraStreamingText> {
    const host = await fixture<HTMLElement>(html`<div dir=${dir} style="inline-size: 400px"></div>`);
    const el = document.createElement('lr-streaming-text') as LyraStreamingText;
    el.setAttribute('content-mode', mode);
    el.content = content;
    host.append(el);
    await el.updateComplete;
    return el;
  }

  it('lets outer ::part() rules reach forwarded task-list and table-wrapper parts', async () => {
    const style = document.createElement('style');
    style.textContent = `
      lr-streaming-text::part(task-list) { outline-style: dashed }
      lr-streaming-text::part(task-item) { outline-style: dotted }
      lr-streaming-text::part(task-item-checked) { text-decoration-line: line-through }
      lr-streaming-text::part(task-checkbox) { outline-style: solid }
      lr-streaming-text::part(table-wrapper) { outline-style: double }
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
    style.textContent = 'lr-streaming-text::part(code-block), lr-streaming-text::part(inline-code) { outline-style: dotted }';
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
  const innerMarkdown = (el: LyraStreamingText): InnerMarkdown =>
    el.shadowRoot!.querySelector('lr-markdown') as InnerMarkdown;
  const headerCount = (el: LyraStreamingText): number =>
    innerMarkdown(el)?.shadowRoot?.querySelectorAll('[part="code-block-header"]').length ?? 0;

  it('renders the code-block header with code-block-header', async () => {
    const el = await fixture<LyraStreamingText>(
      html`<lr-streaming-text content-mode="markdown" code-block-header .content=${fenced}></lr-streaming-text>`
    );
    await waitUntil(() => headerCount(el) === 1, 'the code-block header never rendered', { timeout: 5000 });
    expect(headerCount(el)).to.equal(1);
  });

  it('forwards .strings overrides for copyCode and markdownTableRegion to the composed lr-markdown', async () => {
    const markdownContent = `${fenced}\n\n| A | B |\n| - | - |\n| 1 | 2 |`;
    const el = await fixture<LyraStreamingText>(
      html`<lr-streaming-text content-mode="markdown" code-block-header .content=${markdownContent}></lr-streaming-text>`,
    );
    const markdown = innerMarkdown(el);
    const copyButton = (): HTMLButtonElement | null =>
      markdown.shadowRoot?.querySelector<HTMLButtonElement>('[part="code-block-copy"]') ?? null;
    const tableWrapper = (): HTMLElement | null =>
      markdown.shadowRoot?.querySelector<HTMLElement>('[part="table-wrapper"][role="group"]') ?? null;

    await waitUntil(
      () => copyButton()?.getAttribute('aria-label') != null && tableWrapper()?.getAttribute('aria-label') != null,
      'composed lr-markdown never rendered the code-block copy button and table wrapper',
      { timeout: 5000 },
    );
    expect(copyButton()!.getAttribute('aria-label')).to.equal('Copy code');
    expect(copyButton()!.getAttribute('title')).to.equal('Copy code');
    expect(tableWrapper()!.getAttribute('aria-label')).to.equal('Table');

    el.strings = {
      copyCode: 'Copier le code',
      markdownTableRegion: 'Tableau de données',
    };
    await el.updateComplete;
    await markdown.updateComplete;
    await waitUntil(
      () =>
        copyButton()?.getAttribute('aria-label') === 'Copier le code' &&
        tableWrapper()?.getAttribute('aria-label') === 'Tableau de données',
      'forwarded .strings overrides never reached the composed lr-markdown DOM',
      { timeout: 3000 },
    );
    expect(copyButton()!.getAttribute('aria-label')).to.equal('Copier le code');
    expect(copyButton()!.getAttribute('title')).to.equal('Copier le code');
    expect(tableWrapper()!.getAttribute('aria-label')).to.equal('Tableau de données');
  });

});

it('forwards the composed Markdown render failure once with its original detail', async () => {
  const host = await fixture(html`<lr-streaming-text content-mode="markdown" content="# Title"></lr-streaming-text>`);
  const markdown = host.shadowRoot!.querySelector('lr-markdown')!;
  const detail = { error: new Error('Markdown unavailable') };
  const received: unknown[] = [];
  host.addEventListener('lr-render-error', event => { received.push((event as CustomEvent).detail); });
  markdown.dispatchEvent(new CustomEvent('lr-render-error', { bubbles: true, composed: true, detail }));
  expect(received.length).to.equal(1);
  expect(received[0] === detail).to.equal(true);
});

it('keeps the declared default for a blank numeric attribute instead of coercing it to 0', async () => {
  const el = await fixture(html`<lr-streaming-text tab-size=""></lr-streaming-text>`);
  const props = el as unknown as Record<string, unknown>;
  expect(['tabSize'].map((key) => props[key])).to.deep.equal([4]);
});

describe('content robustness', () => {
  it('renders removed or nullish content as empty text in both detection paths', async () => {
    for (const mode of ['auto', 'plain'] as const) {
      const el = await fixture<LyraStreamingText>(
        html`<lr-streaming-text content-mode=${mode} coalesce-ms="0" content="hello"></lr-streaming-text>`
      );
      const internals = el as unknown as Internals;
      el.removeAttribute('content');
      await waitUntil(() => internals.displayedContent !== 'hello', `${mode}: the removal flushed`);
      await el.updateComplete;
      expect([internals.displayedContent, plainText(el)], mode).to.deep.equal(['', '']);
      el.content = 'again';
      await waitUntil(() => plainText(el) === 'again', `${mode}: later content still renders`);
      el.content = undefined as unknown as string;
      await waitUntil(() => internals.displayedContent === '', `${mode}: undefined content clears the text`);
      await el.updateComplete;
      expect(plainText(el), mode).to.equal('');
    }
  });

  it('keeps content assigned while detached out of the DOM and settle events until reconnect', async () => {
    const el = await fixture<LyraStreamingText>(
      html`<lr-streaming-text coalesce-ms="20" content="first"></lr-streaming-text>`
    );
    const parent = el.parentNode!;
    let settled = 0;
    el.addEventListener('lr-content-settled', () => settled++);
    el.remove();
    el.content = 'while detached';
    await el.updateComplete;
    // wait-reason: proves the 20ms coalesce window does not flush while the element is detached
    await aTimeout(80);
    expect([(el as unknown as Internals).displayedContent, settled]).to.deep.equal(['first', 0]);
    parent.appendChild(el);
    await el.updateComplete;
    expect(plainText(el)).to.equal('while detached');
  });

  it('keeps the streaming cursor visible under forced colors', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-streaming-text streaming content="hi"></lr-streaming-text>
      <div style="background-color: Canvas"></div>
    </div>`);
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const canvas = getComputedStyle(wrapper.lastElementChild!).backgroundColor;
      const cursor = wrapper.querySelector('lr-streaming-text')!.shadowRoot!.querySelector('[part="cursor"]')!;
      expect(getComputedStyle(cursor).backgroundColor).not.to.equal(canvas);
    } finally {
      await setForcedColors('none');
    }
  });
});

it("keeps the composed markdown's generic lr-error inside while copy results still pass through", async () => {
  const el = (await fixture(html`<lr-streaming-text content-mode="markdown" content="# hi"></lr-streaming-text>`)) as LyraStreamingText;
  await el.updateComplete;
  const md = el.shadowRoot!.querySelector("lr-markdown")!;
  let errors = 0, copyErrors = 0;
  el.addEventListener("lr-error", () => errors++);
  el.addEventListener("lr-copy-error", () => copyErrors++);
  md.dispatchEvent(new CustomEvent("lr-error", { bubbles: true, composed: true, detail: null }));
  md.dispatchEvent(new CustomEvent("lr-copy-error", { bubbles: true, composed: true, detail: {} }));
  expect(errors).to.equal(0);
  expect(copyErrors).to.equal(1);
});
