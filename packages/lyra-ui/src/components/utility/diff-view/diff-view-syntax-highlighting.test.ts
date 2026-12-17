import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, aTimeout, oneEvent, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import '../../lr-diff-view.js';
import type { LyraDiffView } from '../../lr-diff-view.js';
import { resolveLyraLocale } from '../../../internal/localization-runtime.js';

expectLocaleFallback('ar', ['diffViewHiddenLines', 'diffViewLabel']);

describe("syntax highlighting", () => {
  it("does not load shiki when language/languages are unset", async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${"a"} .newText=${"b"}></lr-diff-view>`
    )) as LyraDiffView;
    await el.updateComplete;
    // No direct way to assert "no dynamic import happened" without a bundler-level check; this
    // test instead asserts the plain-text rendering path is used (no shiki-generated span classes).
    expect(el.shadowRoot!.querySelector(".shiki") == null).to.be.true;
  });

  it("keeps the plain diff when the optional highlighter cannot be created", async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${"old"} .newText=${"new"}></lr-diff-view>`
    )) as LyraDiffView;
    const seam = el as unknown as {
      languages: unknown;
      language: string;
      loadHighlighterCore: () => Promise<unknown>;
      highlightedOldLines: string[] | null;
      highlightedNewLines: string[] | null;
    };
    seam.loadHighlighterCore = () => Promise.resolve(null);
    seam.languages = { text: {} };
    seam.language = "text";
    await el.updateComplete;
    await Promise.resolve();

    expect(seam.highlightedOldLines).to.equal(null);
    expect(seam.highlightedNewLines).to.equal(null);
    expect(el.shadowRoot!.textContent).to.include("old");
    expect(el.shadowRoot!.textContent).to.include("new");
  });

  it("drops a superseded highlighter result after newer source text wins", async () => {
    let resolveFirst!: (highlighter: unknown) => void;
    const first = new Promise<unknown>((resolve) => {
      resolveFirst = resolve;
    });
    const freshHighlighter = {
      codeToHtml: (text: string) =>
        `<pre><code><span class="line">fresh:${text}</span></code></pre>`,
    };
    const staleHighlighter = {
      codeToHtml: (text: string) =>
        `<pre><code><span class="line">stale:${text}</span></code></pre>`,
    };
    const el = (await fixture(
      html`<lr-diff-view .oldText=${"old"} .newText=${"first"}></lr-diff-view>`
    )) as LyraDiffView;
    const seam = el as unknown as {
      languages: unknown;
      language: string;
      loadHighlighterCore: () => Promise<unknown>;
      highlightedNewLines: string[] | null;
    };
    let loads = 0;
    seam.loadHighlighterCore = () =>
      loads++ === 0 ? first : Promise.resolve(freshHighlighter);
    seam.languages = { text: {} };
    seam.language = "text";
    await el.updateComplete;

    el.newText = "second";
    await el.updateComplete;
    await waitUntil(() => seam.highlightedNewLines?.[0]?.includes("fresh:second") === true);
    resolveFirst(staleHighlighter);
    await Promise.resolve();
    await Promise.resolve();

    expect(seam.highlightedNewLines?.[0]).to.include("fresh:second");
    expect(seam.highlightedNewLines?.[0]).to.not.include("stale:");
  });

  it("falls back to plain text when a grammar throws during tokenization", async () => {
    const el = (await fixture(html`<lr-diff-view></lr-diff-view>`)) as LyraDiffView;
    const tokenize = (
      el as unknown as {
        tokenizeLines(
          highlighter: { codeToHtml(): string },
          text: string,
          language: string
        ): string[] | null;
      }
    ).tokenizeLines.bind(el);

    expect(
      tokenize(
        {
          codeToHtml: () => {
            throw new Error("invalid grammar input");
          },
        },
        "source",
        "text"
      )
    ).to.equal(null);
  });

  it("parses highlighted markup with the adopted owner DOMParser", async () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const frameDocument = frame.contentDocument!;
    const frameWindow = frame.contentWindow! as Window & typeof globalThis;
    const NativeMainParser = window.DOMParser;
    const NativeFrameParser = frameWindow.DOMParser;
    let mainParsers = 0;
    let frameParsers = 0;
    window.DOMParser = new Proxy(NativeMainParser, {
      construct(target, args, newTarget) {
        mainParsers++;
        return Reflect.construct(target, args, newTarget);
      },
    }) as typeof DOMParser;
    frameWindow.DOMParser = new Proxy(NativeFrameParser, {
      construct(target, args, newTarget) {
        frameParsers++;
        return Reflect.construct(target, args, newTarget);
      },
    }) as typeof DOMParser;
    const el = (await fixture(
      html`<lr-diff-view></lr-diff-view>`
    )) as LyraDiffView;
    const tokenize = (
      el as unknown as {
        tokenizeLines(
          highlighter: { codeToHtml(text: string): string },
          text: string,
          lang: string
        ): string[] | null;
      }
    ).tokenizeLines.bind(el);

    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      const lines = tokenize(
        {
          codeToHtml: (text: string) =>
            `<pre><code><span class="line">${text}</span></code></pre>`,
        },
        "owner",
        "text"
      );
      expect(lines).to.deep.equal(["owner"]);
      expect(mainParsers).to.equal(0);
      expect(frameParsers).to.equal(1);
    } finally {
      el.remove();
      window.DOMParser = NativeMainParser;
      frameWindow.DOMParser = NativeFrameParser;
      frame.remove();
    }
  });

  it('tokenized line count equals the plain split("\\n") line count, including a trailing newline', async () => {
    // Uses a fake ShikiHighlighterCore-shaped object (matching lr-code-block's own test pattern
    // for injecting a fake highlighter) rather than the real optional peer.
    const fakeHighlighter = {
      codeToHtml: (text: string) =>
        `<pre class="shiki"><code>${text
          .split("\n")
          .map((line) => `<span class="line">${line}</span>`)
          .join("\n")}</code></pre>`,
    };
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${"a\nb\n"}
        .newText=${"a\nb\n"}
        language="text"
      ></lr-diff-view>`
    )) as LyraDiffView;
    (el as unknown as { languages: unknown }).languages = { text: {} };
    (
      el as unknown as { loadHighlighterCore: () => Promise<unknown> }
    ).loadHighlighterCore = () => Promise.resolve(fakeHighlighter);
    await el.updateComplete;
    await waitUntil(
      () =>
        (el as unknown as { highlightedOldLines: string[] | null })
          .highlightedOldLines != null,
      'highlighter result applied'
    );
    const expectedLineCount = "a\nb\n".split("\n").length;
    expect(
      (el as unknown as { highlightedOldLines: string[] | null })
        .highlightedOldLines?.length
    ).to.equal(expectedLineCount);
  });

  it("indexes an add op that follows an equal op into the correct highlightedNewLines entry (regression)", async () => {
    // Regression for a counter bug: a per-op line counter that only advances `newCounter` on
    // `add` ops (treating `equal` as consuming only from the old side) misindexes every `add` that
    // follows an `equal` -- old=['a','b'] new=['a','x','b'] diffs to [equal 'a', add 'x', equal
    // 'b']; `x` is newLines[1], but a counter that never advanced past 0 for the preceding equal
    // would read newLines[0] ('a') instead. Both counters must advance on `equal` independently.
    const fakeHighlighter = {
      codeToHtml: (text: string) =>
        `<pre class="shiki"><code>${text
          .split("\n")
          .map((line) => `<span class="line">HL:${line}</span>`)
          .join("\n")}</code></pre>`,
    };
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${"a\nb"}
        .newText=${"a\nx\nb"}
        language="text"
      ></lr-diff-view>`
    )) as LyraDiffView;
    (el as unknown as { languages: unknown }).languages = { text: {} };
    (
      el as unknown as { loadHighlighterCore: () => Promise<unknown> }
    ).loadHighlighterCore = () => Promise.resolve(fakeHighlighter);
    await el.updateComplete;
    await waitUntil(
      () =>
        el.shadowRoot!.querySelector('[part="line"][data-type="add"]')
          ?.textContent?.includes('HL:') === true,
      'highlighted add line rendered'
    );
    const addLine = el.shadowRoot!.querySelector(
      '[part="line"][data-type="add"]'
    )!;
    expect(addLine.textContent!.trim()).to.equal("+ HL:x");
  });

  it("paints a highlighted changed line through its full horizontal overflow width", async () => {
    const longValue = `{"value":"${"highlighted".repeat(160)}"}`;
    const el = (await fixture(html`
      <lr-diff-view
        style="inline-size: 20rem;"
        .oldText=${'{"value":"before"}'}
        .newText=${longValue}
      ></lr-diff-view>
    `)) as LyraDiffView;
    const seam = el as unknown as {
      languages: unknown;
      language: string;
      loadHighlighterCore: () => Promise<unknown>;
    };
    seam.loadHighlighterCore = () =>
      Promise.resolve({
        codeToHtml: (text: string) =>
          `<pre class="shiki"><code>${text
            .split("\n")
            .map(
              (line) =>
                `<span class="line"><span style="color:rgb(1, 2, 3)">${line}</span></span>`
            )
            .join("\n")}</code></pre>`,
      });
    seam.languages = { json: {} };
    seam.language = "json";
    await el.updateComplete;
    await waitUntil(
      () =>
        el.shadowRoot!.querySelector(
          '[part="line"][data-type="add"] span[style]'
        ) != null,
      "Shiki-highlighted diff line never rendered",
      { timeout: 2000 }
    );
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const line = el.shadowRoot!.querySelector(
      '[part="line"][data-type="add"]'
    ) as HTMLElement;

    // Content visibility can leave this offscreen row at its intrinsic placeholder size.
    line.scrollIntoView({ block: 'center', inline: 'start' });
    const content = line.querySelector('ins')!;
    await waitUntil(
      () => content.checkVisibility({ contentVisibilityAuto: true }),
      'highlighted changed line content did not become rendered',
    );

    expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
    expect(line.scrollWidth).to.be.greaterThan(base.clientWidth);
    expect(line.offsetWidth).to.be.at.least(line.scrollWidth);
  });

  it("keeps highlighted line count in lockstep with the diff line count for CRLF input", async () => {
    // Shiki normalizes CRLF internally, so its rendered `.line` count matches the NORMALIZED line
    // count. tokenizeLines must pad/truncate to `splitLines(text).length` (also normalized) -- if
    // it used a raw `split('\n')` it would expect one extra entry per CRLF line and misindex every
    // highlighted line. This fake highlighter mimics shiki's CRLF normalization.
    const fakeHighlighter = {
      codeToHtml: (text: string) =>
        `<pre class="shiki"><code>${text
          .replace(/\r\n|\r/g, "\n")
          .split("\n")
          .map((line) => `<span class="line">HL:${line}</span>`)
          .join("\n")}</code></pre>`,
    };
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${"a\r\nb\r\nc"}
        .newText=${"a\r\nb\r\nc"}
        language="text"
      ></lr-diff-view>`
    )) as LyraDiffView;
    (el as unknown as { languages: unknown }).languages = { text: {} };
    (
      el as unknown as { loadHighlighterCore: () => Promise<unknown> }
    ).loadHighlighterCore = () => Promise.resolve(fakeHighlighter);
    await el.updateComplete;
    await waitUntil(
      () =>
        (el as unknown as { highlightedOldLines: string[] | null })
          .highlightedOldLines != null,
      'highlighter result applied'
    );
    await el.updateComplete;
    const diffLineCount =
      el.shadowRoot!.querySelectorAll('[part="line"]').length;
    const highlighted = (
      el as unknown as { highlightedOldLines: string[] | null }
    ).highlightedOldLines;
    expect(highlighted?.length).to.equal(diffLineCount);
  });
});

describe("contextLines", () => {
  const old8 = ["a", "ctx1", "ctx2", "ctx3", "ctx4", "ctx5", "ctx6", "z"].join(
    "\n"
  );
  const new8 = ["A", "ctx1", "ctx2", "ctx3", "ctx4", "ctx5", "ctx6", "Z"].join(
    "\n"
  );

  it("does not fold anything when contextLines is unset, regardless of run length", async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${old8} .newText=${new8}></lr-diff-view>`
    )) as LyraDiffView;
    expect(el.shadowRoot!.querySelector('[data-type="fold"]') == null).to.be
      .true;
    expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(
      10
    );
  });

  for (const contextLines of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
    it(`treats contextLines=${String(
      contextLines
    )} as unset instead of enabling zero-context folding`, async () => {
      const el = (await fixture(
        html`<lr-diff-view
          .oldText=${old8}
          .newText=${new8}
          .contextLines=${contextLines}
        ></lr-diff-view>`
      )) as LyraDiffView;
      expect(el.shadowRoot!.querySelector('[data-type="fold"]') == null).to.be
        .true;
      expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(
        10
      );
    });
  }

  it("locale-formats the hidden-line count before interpolating it into the localized message", async () => {
    const oldText = [
      "a",
      ...Array.from({ length: 1236 }, (_, index) => `same-${index}`),
      "z",
    ].join("\n");
    const newText = [
      "A",
      ...Array.from({ length: 1236 }, (_, index) => `same-${index}`),
      "Z",
    ].join("\n");
    const el = (await fixture(
      html`<lr-diff-view
        lang="ar"
        .oldText=${oldText}
        .newText=${newText}
        .contextLines=${1}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const expected = new Intl.NumberFormat(resolveLyraLocale(el)).format(1234);
    expect(
      el.shadowRoot!.querySelector('[data-type="fold"]')!.textContent
    ).to.contain(expected);
  });

  it("folds a middle run of unchanged lines beyond contextLines on each side, unified layout", async () => {
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${old8}
        .newText=${new8}
        .contextLines=${2}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const lines = [...el.shadowRoot!.querySelectorAll('[part="line"]')];
    const types = lines.map((l) => l.getAttribute("data-type"));
    // remove A, add A, ctx1, ctx2, [fold], ctx5, ctx6, remove z, add Z
    expect(types).to.deep.equal([
      "remove",
      "add",
      "equal",
      "equal",
      "fold",
      "equal",
      "equal",
      "remove",
      "add",
    ]);
    const fold = lines.find((l) => l.getAttribute("data-type") === "fold")!;
    expect(fold.textContent!.trim()).to.equal("2 unchanged lines");
  });

  it("folds a leading run down to the last contextLines lines before the first change", async () => {
    const oldText = ["x1", "x2", "x3", "x4", "x5", "a"].join("\n");
    const newText = ["x1", "x2", "x3", "x4", "x5", "A"].join("\n");
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${oldText}
        .newText=${newText}
        .contextLines=${2}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const lines = [...el.shadowRoot!.querySelectorAll('[part="line"]')];
    const types = lines.map((l) => l.getAttribute("data-type"));
    expect(types).to.deep.equal(["fold", "equal", "equal", "remove", "add"]);
    expect(lines[0]!.textContent!.trim()).to.equal("3 unchanged lines");
  });

  it("folds a trailing run down to the first contextLines lines after the last change", async () => {
    const oldText = ["a", "y1", "y2", "y3", "y4", "y5"].join("\n");
    const newText = ["A", "y1", "y2", "y3", "y4", "y5"].join("\n");
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${oldText}
        .newText=${newText}
        .contextLines=${2}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const lines = [...el.shadowRoot!.querySelectorAll('[part="line"]')];
    const types = lines.map((l) => l.getAttribute("data-type"));
    expect(types).to.deep.equal(["remove", "add", "equal", "equal", "fold"]);
    expect(lines[lines.length - 1]!.textContent!.trim()).to.equal(
      "3 unchanged lines"
    );
  });

  it("renders a trailing fold marker in both split columns", async () => {
    const oldText = ["a", "y1", "y2", "y3", "y4", "y5"].join("\n");
    const newText = ["A", "y1", "y2", "y3", "y4", "y5"].join("\n");
    const el = (await fixture(
      html`<lr-diff-view
        layout="split"
        .oldText=${oldText}
        .newText=${newText}
        .contextLines=${2}
      ></lr-diff-view>`
    )) as LyraDiffView;

    for (const side of ["old", "new"]) {
      const lines = [
        ...el.shadowRoot!.querySelectorAll(
          `[part="side"][data-side="${side}"] [part="line"]`
        ),
      ];
      expect(lines[lines.length - 1]!.getAttribute("data-type")).to.equal(
        "fold"
      );
      expect(lines[lines.length - 1]!.textContent!.trim()).to.equal(
        "3 unchanged lines"
      );
    }
  });

  it("does not fold a run no longer than 2x contextLines", async () => {
    const oldText = ["a", "ctx1", "ctx2", "ctx3", "ctx4", "z"].join("\n");
    const newText = ["A", "ctx1", "ctx2", "ctx3", "ctx4", "Z"].join("\n");
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${oldText}
        .newText=${newText}
        .contextLines=${2}
      ></lr-diff-view>`
    )) as LyraDiffView;
    expect(el.shadowRoot!.querySelector('[data-type="fold"]') == null).to.be
      .true;
  });

  it("uses singular localized text for exactly one hidden line", async () => {
    const oldText = ["a", "ctx1", "ctx2", "ctx3", "z"].join("\n");
    const newText = ["A", "ctx1", "ctx2", "ctx3", "Z"].join("\n");
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${oldText}
        .newText=${newText}
        .contextLines=${1}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const fold = el.shadowRoot!.querySelector('[data-type="fold"]')!;
    expect(fold.textContent!.trim()).to.equal("1 unchanged line");
  });

  it("folds equivalently in split layout, one fold marker per side at the same position", async () => {
    const el = (await fixture(
      html`<lr-diff-view
        layout="split"
        .oldText=${old8}
        .newText=${new8}
        .contextLines=${2}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const oldSide = el.shadowRoot!.querySelector(
      '[part="side"][data-side="old"]'
    )!;
    const newSide = el.shadowRoot!.querySelector(
      '[part="side"][data-side="new"]'
    )!;
    expect(oldSide.querySelectorAll('[data-type="fold"]')).to.have.lengthOf(1);
    expect(newSide.querySelectorAll('[data-type="fold"]')).to.have.lengthOf(1);
    expect(
      oldSide.querySelector('[data-type="fold"]')!.textContent!.trim()
    ).to.equal("2 unchanged lines");
  });

  it("does not fold when oldText and newText are identical (nothing to give context around)", async () => {
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${old8}
        .newText=${old8}
        .contextLines=${1}
      ></lr-diff-view>`
    )) as LyraDiffView;
    expect(el.shadowRoot!.querySelector('[data-type="fold"]') == null).to.be
      .true;
  });
});

describe("RTL / bidi isolation", () => {
  const old8 = ["a", "ctx1", "ctx2", "ctx3", "ctx4", "ctx5", "ctx6", "z"].join(
    "\n"
  );
  const new8 = ["A", "ctx1", "ctx2", "ctx3", "ctx4", "ctx5", "ctx6", "Z"].join(
    "\n"
  );

  it("locks a code line to ltr under an RTL ancestor, but leaves the localized fold marker following ambient direction", async () => {
    const wrapper = await fixture(html`
      <div dir="rtl">
        <lr-diff-view
          .oldText=${old8}
          .newText=${new8}
          .contextLines=${2}
        ></lr-diff-view>
      </div>
    `);
    const el = wrapper.querySelector("lr-diff-view") as LyraDiffView;
    await el.updateComplete;

    const codeLine = el.shadowRoot!.querySelector(
      '[part="line"][data-type="equal"]'
    ) as HTMLElement;
    expect(getComputedStyle(codeLine).direction).to.equal("ltr");

    const foldLine = el.shadowRoot!.querySelector(
      '[part="line"][data-type="fold"]'
    ) as HTMLElement;
    expect(getComputedStyle(foldLine).direction).to.equal("rtl");
  });
});

describe("back-compat", () => {
  it("default (unified, no language) output is byte-identical to today", async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${"a\nb"} .newText=${"a\nc"}></lr-diff-view>`
    )) as LyraDiffView;
    const lines = [...el.shadowRoot!.querySelectorAll('[part="line"]')].map(
      (l) => l.textContent
    );
    // Today's actual (pre-existing, unchanged) template literally concatenates `${marker} ${text}`
    // -- for an `equal` op the marker itself is already a space, so the rendered prefix is two
    // spaces (`"  a"`), not one. Assert the actual output so this proves the default unified path
    // is untouched by the split/highlighting behavior below.
    expect(lines).to.deep.equal(["  a", "- b", "+ c"]);
  });
});

describe('maxHeight', () => {
  it('applies no maximum block size by default, unchanged from before maxHeight existed', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${'a'} .newText=${'b'}></lr-diff-view>`,
    )) as LyraDiffView;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).maxBlockSize).to.equal('none');
  });

  it('respects max-height by setting the scoped custom property on the base part', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${'a'} .newText=${'b'}></lr-diff-view>`,
    )) as LyraDiffView;
    el.maxHeight = '10rem';
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.style.getPropertyValue('--lr-diff-view-max-height')).to.equal('10rem');
  });

  it('rejects declaration-breaking maxHeight values but accepts a var() passthrough', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${'a'} .newText=${'b'}></lr-diff-view>`,
    )) as LyraDiffView;
    el.maxHeight = '10rem;position:fixed';
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.style.position).to.equal('');
    expect(base.style.getPropertyValue('--lr-diff-view-max-height')).to.equal('');

    el.maxHeight = 'var(--viewer-height)';
    await el.updateComplete;
    expect(base.style.getPropertyValue('--lr-diff-view-max-height')).to.equal('var(--viewer-height)');
  });

  it('caps the rendered block size once maxHeight is set, scrolling internally instead of growing the page', async () => {
    const manyLines = Array.from({ length: 200 }, (_, index) => `line-${index}`).join('\n');
    const el = (await fixture(
      html`<lr-diff-view .oldText=${manyLines} .newText=${`${manyLines}\nline-200`}></lr-diff-view>`,
    )) as LyraDiffView;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const unclamped = base.getBoundingClientRect().height;

    el.maxHeight = '120px';
    await el.updateComplete;
    expect(getComputedStyle(base).maxBlockSize).to.equal('120px');
    expect(base.getBoundingClientRect().height).to.be.at.most(120);
    expect(base.getBoundingClientRect().height).to.be.lessThan(unclamped);
  });
});

/** Shrinks `DocumentAnchorTarget`'s retry loop so a permanently-unresolvable `scrollToAnchor()`
 *  call resolves in milliseconds instead of waiting out the real 5s default timeout. */
function shrinkAnchorRetry(el: LyraDiffView): void {
  (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
  (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
}

describe('search and scrollToAnchor', () => {
  const oldText = ['a', 'b', 'c', 'd', 'e'].join('\n');
  const newText = ['a', 'b', 'X', 'd', 'e'].join('\n');

  it('exposes the viewer-family search/scrollToAnchor surface as functions', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    expect(typeof el.search).to.equal('function');
    expect(typeof el.searchNext).to.equal('function');
    expect(typeof el.searchPrevious).to.equal('function');
    expect(typeof el.clearSearch).to.equal('function');
    expect(typeof el.scrollToAnchor).to.equal('function');
    expect(el.anchorKinds).to.deep.equal(['line-range']);
  });

  it('search() resolves a match count and reports query/matchCount/matchCountExact/activeIndex', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    const listener = oneEvent(el, 'lr-search-change');
    const count = await el.search('e');
    expect(count).to.equal(1);
    const event = await listener;
    expect(event.detail).to.deep.equal({
      query: 'e',
      matchCount: 1,
      matchCountExact: true,
      activeIndex: 0,
    });
  });

  it('an empty/whitespace query behaves like clearSearch and resolves 0', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    await el.search('e');
    expect(await el.search('   ')).to.equal(0);
  });

  it('searchNext()/searchPrevious() wrap around the match list and resolve false with no matches', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${'a\nb'} .newText=${'a\nb'}></lr-diff-view>`,
    )) as LyraDiffView;
    expect(await el.searchNext()).to.equal(false);
    expect(await el.searchPrevious()).to.equal(false);

    await el.search('a');
    // 'a' matches only the first line -- one match, so next/previous both stay put but still
    // report movement (matching the shared contract: `true` unless there are zero matches).
    expect(await el.searchNext()).to.equal(true);
    expect(el.shadowRoot!.querySelector('[data-active-match]')!.textContent!.trim()).to.equal('a');
    expect(await el.searchPrevious()).to.equal(true);
  });

  it('clearSearch() clears matches/query and emits a zero-count lr-search-change', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    await el.search('e');
    const listener = oneEvent(el, 'lr-search-change');
    el.clearSearch();
    const event = await listener;
    expect(event.detail).to.deep.equal({
      query: '',
      matchCount: 0,
      matchCountExact: true,
      activeIndex: -1,
    });
    expect(el.shadowRoot!.querySelectorAll('[data-match]').length).to.equal(0);
  });

  it('resets search state and emits one lr-search-change when the compared text changes', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    await el.search('e');
    let deliveries = 0;
    el.addEventListener('lr-search-change', () => deliveries++);
    el.newText = 'completely different';
    await el.updateComplete;
    expect(deliveries).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[data-match]').length).to.equal(0);
  });

  it('scrolls to a line-range anchor inside its own scroller without moving page ancestors', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText} max-height="40px"></lr-diff-view>`,
    )) as LyraDiffView;
    const target = el.shadowRoot!.querySelector('[data-op-index="4"]') as HTMLElement;
    let plainScroll = false;
    target.scrollIntoView = (() => {
      plainScroll = true;
    }) as HTMLElement['scrollIntoView'];
    const listener = oneEvent(el, 'lr-anchor-result');
    const found = await el.scrollToAnchor({ kind: 'line-range', start: 4 });
    expect(found).to.equal(true);
    expect(plainScroll).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="base"]')!.scrollTop).to.be.greaterThan(0);
    expect((await listener).detail).to.deep.equal({ found: true });
  });

  it('makes a capped, overflowing body a named keyboard tab stop', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText} max-height="40px"></lr-diff-view>`,
    )) as LyraDiffView;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    await waitUntil(() => base.getAttribute('tabindex') === '0', 'overflowing base is focusable');
    expect(base.getAttribute('role')).to.equal('region');
    expect(base.getAttribute('aria-label')).to.equal('Diff');
    el.strings = { diffViewLabel: 'Inspection' };
    await el.updateComplete;
    expect(base.getAttribute('aria-label')).to.equal('Inspection');
    el.setAttribute('aria-label', 'Details');
    await el.updateComplete;
    expect(base.getAttribute('aria-label')).to.equal('Details');
    const parent = el.parentElement!;
    el.remove();
    el.requestUpdate();
    await el.updateComplete;
    expect(base.hasAttribute('tabindex')).to.equal(false);
    parent.append(el);
    await waitUntil(() => base.getAttribute('tabindex') === '0', 'region not re-armed after reconnect');
    expect(base.getAttribute('aria-label')).to.equal('Details');
    const roomy = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    expect(roomy.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('tabindex')).to.equal(false);
  });

  it('does not jump again when a parent template re-commits the same anchor object', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    try {
      const anchor = { kind: 'line-range', start: 4 } as const;
      const template = () =>
        html`<lr-diff-view .oldText=${oldText} .newText=${newText} .anchor=${anchor}></lr-diff-view>`;
      render(template(), host);
      const el = host.querySelector('lr-diff-view') as LyraDiffView;
      let results = 0;
      el.addEventListener('lr-anchor-result', () => (results += 1));
      await waitUntil(() => results === 1);
      render(template(), host);
      await el.updateComplete;
      // wait-reason: negative assertion, an identical re-render must not emit a second lr-anchor-result
      await aTimeout(50);
      expect(results).to.equal(1);
    } finally {
      host.remove();
    }
  });

  it('reports a definite not-found result for an out-of-range line-range anchor', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    shrinkAnchorRetry(el);
    const listener = oneEvent(el, 'lr-anchor-result');
    expect(await el.scrollToAnchor({ kind: 'line-range', start: 999 })).to.equal(false);
    expect((await listener).detail).to.deep.equal({ found: false });
  });

  it('auto-expands a contextLines fold hiding the scrollToAnchor target instead of leaving it stranded', async () => {
    const bigOld = ['a', ...Array.from({ length: 40 }, (_, i) => `same-${i}`), 'z'].join('\n');
    const bigNew = ['A', ...Array.from({ length: 40 }, (_, i) => `same-${i}`), 'Z'].join('\n');
    const el = (await fixture(
      html`<lr-diff-view .oldText=${bigOld} .newText=${bigNew} .contextLines=${2}></lr-diff-view>`,
    )) as LyraDiffView;
    // A middle op index that is folded away behind the marker by default.
    const hiddenIndex = 20;
    expect(el.shadowRoot!.querySelector(`[data-op-index="${hiddenIndex}"]`) === null).to.be.true;

    const found = await el.scrollToAnchor({ kind: 'line-range', start: hiddenIndex });
    expect(found).to.equal(true);
    expect(el.shadowRoot!.querySelector(`[data-op-index="${hiddenIndex}"]`)).to.exist;
  });

  it('auto-expands a contextLines fold hiding an active search match while navigating', async () => {
    const bigOld = ['a', ...Array.from({ length: 40 }, (_, i) => `same-${i}`), 'z'].join('\n');
    const bigNew = ['A', ...Array.from({ length: 40 }, (_, i) => `same-${i}`), 'Z'].join('\n');
    const el = (await fixture(
      html`<lr-diff-view .oldText=${bigOld} .newText=${bigNew} .contextLines=${2}></lr-diff-view>`,
    )) as LyraDiffView;
    await el.search('same-20');
    expect(el.shadowRoot!.querySelector('[data-active-match]')).to.exist;
    expect(el.shadowRoot!.querySelector('[data-active-match]')!.textContent!.trim()).to.equal(
      'same-20',
    );
  });
});

describe('highlights', () => {
  const oldText = ['a', 'b', 'c'].join('\n');
  const newText = ['a', 'b', 'c'].join('\n');

  it('leaves rendering unaffected when highlights/activeHighlightId are left unset', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    expect(el.highlights).to.deep.equal([]);
    expect(el.activeHighlightId).to.equal(null);
    expect(el.shadowRoot!.querySelectorAll('[part="line-highlight-action"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[data-highlight]').length).to.equal(0);
  });

  it('is accessible with a highlighted, active, and search-matched line', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    el.highlights = [{ id: 'h1', anchor: { kind: 'line-range', start: 1 }, tone: 'warning' }];
    el.activeHighlightId = 'h1';
    await el.search('c');
    await expect(el).to.be.accessible();
  });

  it('paints a line-range highlight with data-highlight and emits lr-highlight-activate on click', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    el.highlights = [
      { id: 'h1', anchor: { kind: 'line-range', start: 1 }, tone: 'warning' },
    ];
    await el.updateComplete;
    const line = el.shadowRoot!.querySelector('[data-op-index="1"]') as HTMLElement;
    expect(line.getAttribute('data-highlight')).to.equal('warning');
    const action = line.querySelector('[part="line-highlight-action"]') as HTMLButtonElement;
    expect(action).to.exist;
    const listener = oneEvent(el, 'lr-highlight-activate');
    action.click();
    const event = (await listener) as CustomEvent<{ highlightId: string }>;
    expect(event.detail.highlightId).to.equal('h1');
  });

  it('paints every op a multi-line highlight range covers, with the action button on the first', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    el.highlights = [
      { id: 'h1', anchor: { kind: 'line-range', start: 0, end: 2 }, tone: 'danger' },
    ];
    await el.updateComplete;
    const highlighted = [
      ...el.shadowRoot!.querySelectorAll('[data-highlight="danger"]'),
    ];
    expect(highlighted.length).to.equal(3);
    const actions = el.shadowRoot!.querySelectorAll('[part="line-highlight-action"]');
    expect(actions.length).to.equal(1);
  });

  it('marks the highlight matching activeHighlightId with data-active-highlight', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    el.highlights = [{ id: 'h1', anchor: { kind: 'line-range', start: 1 } }];
    el.activeHighlightId = 'h1';
    await el.updateComplete;
    const line = el.shadowRoot!.querySelector('[data-op-index="1"]') as HTMLElement;
    expect(line.hasAttribute('data-active-highlight')).to.equal(true);
  });

  it('drops a highlight whose anchor is missing or the wrong kind without losing the diff', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    el.highlights = [{ id: 'missing-anchor' }] as unknown as LyraDiffView['highlights'];
    await el.updateComplete;
    expect(el.highlights.map((highlight) => highlight.id)).to.deep.equal([]);
    expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(3);
  });
});
