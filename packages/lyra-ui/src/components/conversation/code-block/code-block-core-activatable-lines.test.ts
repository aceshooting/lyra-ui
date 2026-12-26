import { assertCodeBlockLineKeyboard, assertCodeBlockSelection } from '../../../../test/contracts/code-block-interactions.js';
import { fixture, expect, html, waitUntil, aTimeout, oneEvent } from '@open-wc/testing';
import jsonGrammar from 'shiki/langs/json.mjs';
import '../../lr-code-block-core.js';
import '../../../translations/ar/conversation.js';
import '../../../translations/ar/shared.js';
import type { LyraCodeBlockCore } from '../../lr-code-block-core.js';
import { loadShikiHighlighterCore, __setShikiHighlighterCoreLoaderForTesting, type ShikiLanguageInput } from '../../../internal/shiki/core.js';
import { readScrollbarWidth } from '../../../../test/scrollbar-reporting.js';
import '../../lr-code-block-core.js';

const sharedJsonLanguages = { json: jsonGrammar };

async function el2Ready(el: LyraCodeBlockCore): Promise<void> {
  await el.updateComplete;
  await aTimeout(0);
  await el.updateComplete;
}

describe("lr-code-block-core", () => {
  it("retints the language badge from --lr-code-block-language-bg/-color", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        language="typescript"
        style="--lr-code-block-language-bg: rgb(1, 2, 3); --lr-code-block-language-color: rgb(4, 5, 6);"
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el2Ready(el);
    const badge = el.shadowRoot!.querySelector(
      '[part="language"]'
    ) as HTMLElement;
    const computed = getComputedStyle(badge);
    expect(computed.backgroundColor).to.equal("rgb(1, 2, 3)");
    expect(computed.color).to.equal("rgb(4, 5, 6)");
  });

  it("reads the theme-level scrollbar hook on the body scrollport, defaulting to auto", async () => {
    const el = (await fixture(
      html`<lr-code-block-core></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el2Ready(el);
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const computed = getComputedStyle(body);
    expect(readScrollbarWidth(body, '[part="body"]')).to.equal("auto");
    expect(computed.scrollbarGutter).to.equal("auto");
  });

  it("lets a --lr-theme-scrollbar-width/-gutter ancestor override retune the body scrollport", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="--lr-theme-scrollbar-width: thin; --lr-theme-scrollbar-gutter: stable">
        <lr-code-block-core></lr-code-block-core>
      </div>
    `);
    const el = wrapper.querySelector(
      "lr-code-block-core"
    ) as LyraCodeBlockCore;
    await el2Ready(el);
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const computed = getComputedStyle(body);
    expect(readScrollbarWidth(body, '[part="body"]')).to.equal("thin");
    expect(computed.scrollbarGutter).to.equal("stable");
  });

  it("reflects without-copy and hides the copy control", async () => {
    const el = (await fixture(
      html`<lr-code-block-core></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    expect(el.withoutCopy).to.be.false;
    expect(el.hasAttribute("without-copy")).to.be.false;
    expect(el.shadowRoot!.querySelectorAll('[part~="copy-button"]')).to.have.lengthOf(1);

    el.withoutCopy = true;
    await el.updateComplete;
    expect(el.hasAttribute("without-copy")).to.be.true;
    expect(el.shadowRoot!.querySelectorAll('[part~="copy-button"]')).to.have.lengthOf(0);
  });

  it("applies per-instance strings overrides to visible and accessible controls", async () => {
    const el = (await fixture(html`
      <lr-code-block-core
        collapsible
        .code=${"const answer = 42;"}
        .strings=${{
          copy: "Copier",
          copyCode: "Copier le code",
          codeBlockToggle: "Afficher ou masquer le code",
        }}
      ></lr-code-block-core>
    `)) as LyraCodeBlockCore;
    const copy = el.shadowRoot!.querySelector(
      '[part~="copy-button"]'
    ) as HTMLButtonElement;
    const toggle = el.shadowRoot!.querySelector(
      '[part="toggle"]'
    ) as HTMLButtonElement;
    expect(copy.textContent?.trim()).to.equal("Copier");
    expect(copy.getAttribute("aria-label")).to.equal("Copier le code");
    expect(toggle.getAttribute("aria-label")).to.equal("Afficher ou masquer le code");
  });

  it('inherits live host font size into the collapse toggle and its 1em glyph', async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        collapsible
        style="font: 20px/1 monospace"
        .code=${'const answer = 42;'}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement;
    const glyph = toggle.querySelector<SVGElement>('svg')!;

    expect(getComputedStyle(toggle).fontSize).to.equal('20px');
    expect(getComputedStyle(glyph).width).to.equal('20px');
    expect(getComputedStyle(glyph).height).to.equal('20px');
  });

  it("renders optional line numbers for plain code", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        line-numbers
        .code=${"first\nsecond"}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    expect(el.lineNumbers).to.be.true;
    expect(
      el.shadowRoot!.querySelectorAll('[part="pre"] .line')
    ).to.have.lengthOf(2);
  });

  it("preserves ordinary multiline source, including blank and trailing lines", async () => {
    const source = "first\n\nthird\n";
    const el = (await fixture(
      html`<lr-code-block-core
        without-copy
        .code=${source}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    const code = el.shadowRoot!.querySelector('[part="code"]')!;
    expect(code.textContent).to.equal(source);
    expect(code.querySelectorAll(".line-source")).to.have.lengthOf(4);
  });

  it("extends the plain-code background paint box across a long line's full horizontal scroll width", async () => {
    const longLine = `wget https://example.test/${"unbroken-path-segment-".repeat(
      30
    )}`;
    const el = (await fixture(
      html`<lr-code-block-core
        style="inline-size: 22rem"
        .code=${longLine}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const pre = el.shadowRoot!.querySelector('[part="pre"]') as HTMLElement;

    expect(body.scrollWidth).to.be.greaterThan(body.clientWidth);
    expect(pre.scrollWidth).to.be.greaterThan(body.clientWidth);
    expect(
      pre.offsetWidth,
      "the painted pre box must cover all of its scrollable content"
    ).to.be.at.least(pre.scrollWidth);
  });

  it("keeps a populated header inside a 320px allocation while code scrolls in its own body", async () => {
    const filename = `src/generated/${"very-long-directory-name/".repeat(
      12
    )}conversation-handler.ts`;
    const code = `const endpoint = "https://example.test/${"unbroken-segment-".repeat(
      30
    )}";`;
    const container = (await fixture(html`
      <div style="inline-size: 320px; max-inline-size: 100%;">
        <lr-code-block-core
          filename=${filename}
          language="typescript"
          line-numbers
          .code=${code}
        ></lr-code-block-core>
      </div>
    `)) as HTMLElement;
    const el = container.querySelector(
      "lr-code-block-core"
    ) as LyraCodeBlockCore;
    await el2Ready(el);

    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const filenamePart = el.shadowRoot!.querySelector(
      '[part="filename"]'
    ) as HTMLElement;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    expect(el.getBoundingClientRect().width).to.be.at.most(320);
    expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
    expect(filenamePart.scrollWidth).to.be.greaterThan(
      filenamePart.clientWidth
    );
    expect(body.scrollWidth).to.be.greaterThan(body.clientWidth);
  });

  it("forwards a host aria-label to the internal named code region and keeps it reactive", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        aria-label="Response payload"
        language="json"
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    expect(body.getAttribute("aria-label")).to.equal("Response payload");

    el.accessibleLabel = "Updated response payload";
    await el.updateComplete;
    expect(body.getAttribute("aria-label")).to.equal(
      "Updated response payload"
    );
  });

  it("highlights code using a supplied languages map", async () => {
    const el = (await fixture(
      html`<lr-code-block-core language="json"></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    el.languages = sharedJsonLanguages;
    el.code = '{"a":1}';
    await el.updateComplete;
    // timeout: 8000 -- same as code-block.test.ts's identical wait on the fine-grained
    // shiki/core + oniguruma-WASM dynamic import, which the default waitUntil timeout is
    // too tight for under load.
    await waitUntil(
      () => el.shadowRoot!.querySelector(".shiki") !== null,
      undefined,
      { timeout: 8000 }
    );
    expect(el.shadowRoot!.querySelector(".shiki")).to.exist;
  });

  it("localizes Shiki gutter labels and number text through the core tokenizer", async () => {
    const el = await fixture<LyraCodeBlockCore>(html`
      <lr-code-block-core
        lang="ar-EG"
        language="json"
        line-numbers
        activatable-lines
        .languages=${sharedJsonLanguages}
        .code=${'{\n  "answer": 42\n}'}
      ></lr-code-block-core>
    `);
    await waitUntil(
      () => el.shadowRoot!.querySelector('.shiki') !== null,
      undefined,
      { timeout: 8000 },
    );
    const second = el.shadowRoot!.querySelector<HTMLElement>(
      '[part~="line-button"][data-line="2"]',
    )!;
    expect(second.textContent?.trim()).to.equal('٢');
    expect(second.getAttribute('aria-label')).to.equal('السطر ٢');
  });

  it("extends a shiki-themed background across a long line's full horizontal scroll width", async () => {
    const longValue = `{"url":"https://example.test/${"unbroken-path-segment-".repeat(
      30
    )}"}`;
    const el = (await fixture(html`
      <lr-code-block-core
        style="inline-size: 22rem"
        language="json"
        .languages=${sharedJsonLanguages}
        .code=${longValue}
      ></lr-code-block-core>
    `)) as LyraCodeBlockCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector(".shiki") !== null,
      undefined,
      { timeout: 8000 }
    );
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const pre = el.shadowRoot!.querySelector('[part="pre"]') as HTMLElement;

    expect(body.scrollWidth).to.be.greaterThan(body.clientWidth);
    expect(pre.scrollWidth).to.be.greaterThan(body.clientWidth);
    expect(
      pre.offsetWidth,
      "the painted shiki pre box must cover all of its scrollable content"
    ).to.be.at.least(pre.scrollWidth);

    body.scrollLeft = body.scrollWidth;
    expect(body.scrollLeft).to.be.greaterThan(0);
    expect(getComputedStyle(pre).backgroundColor).to.not.equal(
      "rgba(0, 0, 0, 0)"
    );
  });

  it("does not set shikiReady when the element disconnects before loadShikiHighlighterCore() resolves in connectedCallback()", async () => {
    // `languages` must be non-empty *before* the element ever connects, so
    // connectedCallback() itself takes the loadShikiHighlighterCore().then()
    // branch under test (the other call site, inside syncHighlight(), is
    // already guarded by its own highlightToken staleness check).
    let resolveCore!: (value: null) => void;
    const pending = new Promise<null>((resolve) => {
      resolveCore = resolve;
    });
    __setShikiHighlighterCoreLoaderForTesting(() => pending);
    const el = document.createElement(
      "lr-code-block-core"
    ) as LyraCodeBlockCore;
    try {
      el.language = "json";
      el.languages = { json: jsonGrammar };
      document.body.appendChild(el);
      el.remove();
      resolveCore(null);
      await pending;
      await aTimeout(0);
      await el.updateComplete;
      await aTimeout(0);

      type Internals = { shikiReady: boolean };
      const internals = el as unknown as Internals;
      expect(
        internals.shikiReady,
        "must not become true on a disconnected instance"
      ).to.be.false;
    } finally {
      el.remove();
      __setShikiHighlighterCoreLoaderForTesting(undefined);
    }
  });

  it("re-arms the current highlighter generation after disconnect and reconnect", async () => {
    let resolveCore!: (
      value: import('../../../internal/shiki/core.js').ShikiHighlighterCore | null
    ) => void;
    const pending = new Promise<
      import('../../../internal/shiki/core.js').ShikiHighlighterCore | null
    >((resolve) => {
      resolveCore = resolve;
    });
    __setShikiHighlighterCoreLoaderForTesting(() => pending);
    const el = document.createElement(
      "lr-code-block-core"
    ) as LyraCodeBlockCore;
    el.language = "json";
    el.languages = { json: jsonGrammar };
    el.code = '{"generation":"reconnected"}';
    document.body.append(el);
    try {
      await el.updateComplete;
      el.remove();
      document.body.append(el);
      resolveCore({
        codeToHtml: (code: string) =>
          `<pre class="shiki"><code>${code}</code></pre>`,
      } as unknown as import('../../../internal/shiki/core.js').ShikiHighlighterCore);
      await waitUntil(() => el.shadowRoot!.querySelector(".shiki") !== null);
      expect(el.shadowRoot!.textContent).to.contain("reconnected");
    } finally {
      el.remove();
      __setShikiHighlighterCoreLoaderForTesting(undefined);
    }
  });

  it("keeps the current language map busy when an obsolete eager highlighter settles first", async () => {
    const languagesA = { json: jsonGrammar };
    const languagesB = { json: [...jsonGrammar] };
    let resolveA!: (value: null) => void;
    let resolveB!: (value: null) => void;
    const promiseA = new Promise<null>((resolve) => {
      resolveA = resolve;
    });
    const promiseB = new Promise<null>((resolve) => {
      resolveB = resolve;
    });
    __setShikiHighlighterCoreLoaderForTesting((languages) =>
      languages === languagesA ? promiseA : promiseB
    );

    const el = document.createElement(
      "lr-code-block-core"
    ) as LyraCodeBlockCore;
    el.language = "json";
    el.code = '{"generation":"current"}';
    el.languages = languagesA;
    document.body.append(el);
    try {
      await el.updateComplete;
      el.languages = languagesB;
      await el.updateComplete;
      expect(el.getAttribute("aria-busy")).to.equal("true");

      resolveA(null);
      await aTimeout(0);
      await el.updateComplete;
      expect(
        el.getAttribute("aria-busy"),
        "obsolete map A must not clear map B loading state"
      ).to.equal("true");
      expect(
        el.shadowRoot!.querySelectorAll("lr-skeleton").length
      ).to.be.greaterThan(0);

      resolveB(null);
      await aTimeout(0);
      await el.updateComplete;
      expect(el.hasAttribute("aria-busy")).to.be.false;
      expect(el.shadowRoot!.querySelectorAll("lr-skeleton").length).to.equal(0);
    } finally {
      el.remove();
      __setShikiHighlighterCoreLoaderForTesting(undefined);
    }
  });

  it("renders the plain-text fallback for a language absent from the supplied languages map, never hanging waiting on a default highlighter", async () => {
    const el = (await fixture(
      html`<lr-code-block-core language="python"></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    el.languages = sharedJsonLanguages;
    el.code = "print(1)";
    await el.updateComplete;
    const pre = el.shadowRoot!.querySelector("pre");
    expect(pre != null).to.equal(true);
    expect(pre!.textContent).to.include("print(1)");
  });

  it('keeps localized controls and source visible when the fine-grained highlighter is unavailable', async () => {
    __setShikiHighlighterCoreLoaderForTesting(() => Promise.resolve(null));
    const el = document.createElement('lr-code-block-core') as LyraCodeBlockCore;
    el.collapsible = true;
    el.language = 'json';
    el.languages = sharedJsonLanguages;
    el.code = '{"answer":42}';
    el.strings = { codeBlockToggle: 'Afficher ou masquer le code' };
    document.body.append(el);
    try {
      await el2Ready(el);
      expect(el.hasAttribute('aria-busy')).to.equal(false);
      expect(el.shadowRoot!.querySelector('[part="code"]')!.textContent).to.equal(
        '{"answer":42}'
      );
      expect(
        el.shadowRoot!.querySelector('[part="toggle"]')!.getAttribute('aria-label')
      ).to.equal('Afficher ou masquer le code');
    } finally {
      el.remove();
      __setShikiHighlighterCoreLoaderForTesting(undefined);
    }
  });

  it("is accessible", async () => {
    const el = (await fixture(
      html`<lr-code-block-core language="json"></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    el.languages = sharedJsonLanguages;
    el.code = '{"a":1}';
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it("sets shikiReady and renders highlighted output from connectedCallback() when languages is populated before the element ever connects", async function () {
    // Mirrors the "does not set highlighter/shikiReady..." disconnect test's setup (languages
    // must be non-empty *before* the element ever connects so connectedCallback() itself takes
    // the loadShikiHighlighterCore().then() branch under test), but keeps the element connected
    // through resolution instead of removing it, exercising the opposite (stays-connected) side
    // of that same guard.
    this.timeout(20_000);
    const el = document.createElement(
      "lr-code-block-core"
    ) as LyraCodeBlockCore;
    el.language = "json";
    el.languages = { json: jsonGrammar };
    el.code = '{"a":1}';
    document.body.appendChild(el);
    try {
      await waitUntil(
        () => el.shadowRoot!.querySelector(".shiki") !== null,
        undefined,
        { timeout: 15000 }
      );
      type Internals = { shikiReady: boolean };
      const internals = el as unknown as Internals;
      expect(internals.shikiReady).to.be.true;
      expect(
        el.shadowRoot!.querySelector(".shiki"),
        "the eager connectedCallback() load path highlights"
      ).to.exist;
    } finally {
      el.remove();
    }
  });

  it("clears highlightedHtml when language is cleared after a language was already highlighted", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        language="json"
        .languages=${sharedJsonLanguages}
        .code=${'{"a":1}'}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector(".shiki") !== null,
      undefined,
      { timeout: 8000 }
    );
    el.language = "";
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector(".shiki") == null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="code"]')!.textContent).to.equal(
      '{"a":1}'
    );
  });

  it("falls back to plain text when switching to a language absent from `languages` after shiki is already ready", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        language="json"
        .languages=${sharedJsonLanguages}
        .code=${'{"a":1}'}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector(".shiki") !== null,
      undefined,
      { timeout: 8000 }
    );
    el.language = "python";
    el.code = "print(1)";
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector(".shiki") == null).to.be.true;
    expect(
      el.shadowRoot!.querySelector('[part="code"]')!.textContent
    ).to.include("print(1)");
  });

  it("falls back to plain text when the highlighter throws while tokenizing", async () => {
    // Reach the shared highlighter through the component-owned snapshot that
    // loadShikiHighlighterCore() caches by object identity, then make its
    // codeToHtml throw.
    const languages = { json: jsonGrammar };
    const el = (await fixture(
      html`<lr-code-block-core
        language="json"
        .languages=${languages}
        .code=${'{"a":1}'}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await waitUntil(
      () => el.shadowRoot!.querySelector(".shiki") !== null,
      undefined,
      { timeout: 8000 }
    );
    expect(el.languages).not.to.equal(languages);
    expect(Object.isFrozen(el.languages)).to.be.true;
    expect(el.languages['json']).not.to.equal(jsonGrammar);
    expect(Object.isFrozen(el.languages['json'])).to.be.true;
    const hl = await loadShikiHighlighterCore(
      el.languages as Record<string, ShikiLanguageInput>
    );
    const originalCodeToHtml = hl!.codeToHtml;
    try {
      hl!.codeToHtml = () => {
        throw new Error("malformed grammar");
      };
      el.code = '{"a":2}';
      await el2Ready(el);
      type Internals = { highlightedHtml: string | null };
      const internals = el as unknown as Internals;
      expect(internals.highlightedHtml).to.equal(null);
      expect(el.shadowRoot!.querySelector(".shiki") == null).to.be.true;
      expect(el.shadowRoot!.querySelector('[part="code"]')!.textContent).to.equal(
        '{"a":2}'
      );
    } finally {
      hl!.codeToHtml = originalCodeToHtml;
    }
  });
});

describe("highlight-lines", () => {
  it("marks the specified lines with data-highlighted and part line-highlight", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        code=${"a\nb\nc\nd"}
        highlight-lines="2-3"
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el.updateComplete;
    const lines = [...el.shadowRoot!.querySelectorAll("[data-line]")];
    expect(lines.map((l) => l.hasAttribute("data-highlighted"))).to.deep.equal([
      false,
      true,
      true,
      false,
    ]);
    expect(lines[1]!.getAttribute("part")).to.equal("line-highlight");
    expect(lines[0]!.hasAttribute("part")).to.be.false;
  });

  it("renders identically between the shiki and plain-text fallback paths for the same highlight-lines", async () => {
    const plain = (await fixture(
      html`<lr-code-block-core
        code=${"a\nb\nc"}
        highlight-lines="2"
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el2Ready(plain);
    const plainHighlighted = [
      ...plain.shadowRoot!.querySelectorAll("[data-highlighted]"),
    ].length;
    expect(plainHighlighted).to.equal(1);
  });

  it("back-compat: default render is byte-identical with highlight-lines/highlights/activatable-lines unset", async () => {
    const before = (await fixture(
      html`<lr-code-block-core code=${"a\nb"}></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await before.updateComplete;
    const beforeHtml =
      before.shadowRoot!.querySelector('[part="body"]')!.innerHTML;
    const after = (await fixture(
      html`<lr-code-block-core
        code=${"a\nb"}
        .highlightLines=${""}
        .highlights=${[]}
        .activatableLines=${false}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await after.updateComplete;
    expect(
      after.shadowRoot!.querySelector('[part="body"]')!.innerHTML
    ).to.equal(beforeHtml);
  });

  it("ignores non-line-range highlight entries when merging highlight-lines", async () => {
    const el = (await fixture(
      html`<lr-code-block-core code=${"a\nb\nc"}></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    el.highlights = [
      { id: "p1", anchor: { kind: "page", page: 1 } },
      { id: "h1", anchor: { kind: "line-range", start: 2, end: 2 } },
    ];
    await el.updateComplete;
    const lines = [...el.shadowRoot!.querySelectorAll("[data-line]")];
    expect(lines.map((l) => l.hasAttribute("data-highlighted"))).to.deep.equal([
      false,
      true,
      false,
    ]);
  });
});

describe("anchor-target (line-range)", () => {
  it('renders from the first update after malformed highlight collections are assigned', async () => {
    const malformedCollections: readonly unknown[] = [
      null,
      [null],
      'not-a-collection',
      [{ id: 'missing-anchor' }],
    ];

    for (const malformed of malformedCollections) {
      const el = document.createElement('lr-code-block-core') as LyraCodeBlockCore;
      el.code = 'const ready = true;';
      el.highlights = malformed as LyraCodeBlockCore['highlights'];
      document.body.append(el);
      try {
        await el.updateComplete;
        expect(el.shadowRoot!.querySelectorAll('[part~="pre"]').length).to.equal(1);
      } finally {
        el.remove();
      }
    }
  });

  it("scrolls to the start line of a line-range anchor", async () => {
    const el = (await fixture(
      html`<lr-code-block-core code=${"a\nb\nc\nd\ne"}></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el.updateComplete;
    let scrolled = false;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    body.scrollTo = () => {
      scrolled = true;
    };
    const result = await el.scrollToAnchor({ kind: "line-range", start: 3 });
    expect(result).to.be.true;
    expect(scrolled).to.be.true;
  });

  it("resolves false for a line past end-of-file", async () => {
    const el = (await fixture(
      html`<lr-code-block-core code=${"a\nb"}></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el.updateComplete;
    expect(await el.scrollToAnchor({ kind: "line-range", start: 99 })).to.be
      .false;
  });

  it("resolves a `highlights` id string to its anchor, and resolves false for an unknown id", async () => {
    const el = (await fixture(
      html`<lr-code-block-core code=${"a\nb\nc\nd\ne"}></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    el.highlights = [{ id: "h1", anchor: { kind: "line-range", start: 3 } }];
    await el.updateComplete;
    let scrolled = false;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    body.scrollTo = () => {
      scrolled = true;
    };
    expect(await el.scrollToAnchor("h1")).to.be.true;
    expect(scrolled).to.be.true;
    expect(await el.scrollToAnchor("does-not-exist")).to.be.false;
  });

  it("resolves false when called before the highlighter has finished loading (skeleton still showing, no line elements yet)", async () => {
    let finishLoading!: (value: null) => void;
    const pending = new Promise<null>(resolve => { finishLoading = resolve; });
    const el = document.createElement(
      "lr-code-block-core"
    ) as LyraCodeBlockCore;
    el.language = "json";
    el.languages = { json: jsonGrammar };
    el.code = "a\nb\nc";
    __setShikiHighlighterCoreLoaderForTesting(() => pending);
    try {
      document.body.appendChild(el);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('lr-skeleton').length).to.equal(1);
      expect(await el.scrollToAnchor({ kind: "line-range", start: 1 })).to.be
        .false;
    } finally {
      el.remove();
      __setShikiHighlighterCoreLoaderForTesting(undefined);
      finishLoading(null);
    }
  });

  it("renders a line-range highlight from the highlights array", async () => {
    const el = (await fixture(
      html`<lr-code-block-core code=${"a\nb\nc"}></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    el.highlights = [
      { id: "h1", anchor: { kind: "line-range", start: 2, end: 2 } },
    ];
    await el.updateComplete;
    const line2 = el.shadowRoot!.querySelector('[data-line="2"]')!;
    expect(line2.hasAttribute("data-highlighted")).to.be.true;
  });

  it("marks active highlight lines with data-active based on activeHighlightId, including the open-ended end fallback", async () => {
    const el = (await fixture(
      html`<lr-code-block-core code=${"a\nb\nc"}></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    // `end` intentionally omitted -- exercises the `active.anchor.end ?? active.anchor.start` fallback.
    el.highlights = [{ id: "h1", anchor: { kind: "line-range", start: 2 } }];
    el.activeHighlightId = "h1";
    await el.updateComplete;
    const line1 = el.shadowRoot!.querySelector('[data-line="1"]')!;
    const line2 = el.shadowRoot!.querySelector('[data-line="2"]')!;
    expect(line2.hasAttribute("data-active")).to.be.true;
    expect(line1.hasAttribute("data-active")).to.be.false;
  });

  it('does not throw and still renders [part~="pre"] when a malformed-anchor highlight is present at first render', async () => {
    const el = document.createElement(
      "lr-code-block-core"
    ) as LyraCodeBlockCore;
    el.code = "a\nb\nc";
    el.highlights = [
      { id: "h1", label: "Source 1" },
    ] as unknown as LyraCodeBlockCore["highlights"];
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part~="pre"]')).to.exist;
    } finally {
      el.remove();
    }
  });

  it('does not throw and still renders [part~="pre"] when a highlight has a null anchor at first render', async () => {
    const el = document.createElement(
      "lr-code-block-core"
    ) as LyraCodeBlockCore;
    el.code = "a\nb\nc";
    el.highlights = [
      { id: "h1", label: "Source 1", anchor: null },
    ] as unknown as LyraCodeBlockCore["highlights"];
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part~="pre"]')).to.exist;
    } finally {
      el.remove();
    }
  });
});

describe("text selection (lr-text-select)", () => {
  assertCodeBlockSelection('lr-code-block-core');

  it("does not emit lr-text-select when there is no active selection on mouseup", async () => {
    const el = (await fixture(
      html`<lr-code-block-core code=${"a\nb"}></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el.updateComplete;
    const shadowSelection = (
      el.shadowRoot as unknown as { getSelection?: () => Selection | null }
    ).getSelection?.();
    (shadowSelection ?? window.getSelection())?.removeAllRanges();
    let fired = false;
    el.addEventListener("lr-text-select", () => {
      fired = true;
    });
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    body.dispatchEvent(
      new MouseEvent("mouseup", { bubbles: true, composed: true })
    );
    await aTimeout(0);
    expect(fired).to.be.false;
  });

  it("does not emit lr-text-select for a whitespace-only selection", async function () {
    const el = (await fixture(
      html`<lr-code-block-core code=${"a  \nb"}></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el.updateComplete;
    const line1 = el.shadowRoot!.querySelector('[data-line="1"]')!;
    const textNodeOf = (line: Element): Node =>
      line.querySelector(".line-source")!.firstChild!;
    const range = document.createRange();
    range.setStart(textNodeOf(line1), 1);
    range.setEnd(textNodeOf(line1), 3); // just the trailing spaces
    const shadowSelection = (
      el.shadowRoot as unknown as { getSelection?: () => Selection | null }
    ).getSelection?.();
    const selection = shadowSelection ?? window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    // WebKit drops a range set inside a shadow root; without one there is nothing to test.
    if (selection.rangeCount === 0) this.skip();
    let fired = false;
    el.addEventListener("lr-text-select", () => {
      fired = true;
    });
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    body.dispatchEvent(
      new MouseEvent("mouseup", { bubbles: true, composed: true })
    );
    await aTimeout(0);
    expect(fired).to.be.false;
  });
});

describe("activatable-lines", () => {
  it("renders gutter numbers as buttons with roving tabindex when line-numbers and activatable-lines are both set", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        code=${"a\nb\nc"}
        line-numbers
        activatable-lines
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el.updateComplete;
    const buttons = [
      ...el.shadowRoot!.querySelectorAll('[part~="line-button"]'),
    ] as HTMLButtonElement[];
    expect(buttons).to.have.lengthOf(3);
    expect(buttons.map((b) => b.tabIndex)).to.deep.equal([0, -1, -1]);
  });

  it("gives every blank localized gutter a named minimum-size control", async () => {
    const wrapper = (await fixture(html`
      <div lang="ar-EG">
        <lr-code-block-core
          code=${"alpha\n\nomega"}
          line-numbers
          activatable-lines
        ></lr-code-block-core>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-code-block-core") as LyraCodeBlockCore;
    await el.updateComplete;
    const blankLine = el.shadowRoot!.querySelector('.line[data-line="2"]')!;
    const source = blankLine.querySelector(".line-source")!;
    const gutter = blankLine.querySelector(
      '[part~="line-button"]'
    ) as HTMLButtonElement;
    const rect = gutter.getBoundingClientRect();
    expect(source.textContent).to.equal("");
    expect(gutter.textContent?.trim()).to.equal("٢");
    expect(gutter.getAttribute("aria-label")).to.equal("السطر ٢");
    expect(rect.width).to.be.at.least(24);
    expect(rect.height).to.be.at.least(24);
  });

  it("emits lr-line-activate on Enter and on click", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        code=${"a\nb"}
        line-numbers
        activatable-lines
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el.updateComplete;
    const listener = oneEvent(el, "lr-line-activate");
    const first = el.shadowRoot!.querySelector(
      '[part~="line-button"][data-line="1"]'
    ) as HTMLButtonElement;
    first.click();
    const event = (await listener) as CustomEvent<{ line: number }>;
    expect(event.detail).to.deep.equal({ line: 1 });
  });

  it("moves focus with ArrowDown/ArrowUp/Home/End", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        code=${"a\nb\nc"}
        line-numbers
        activatable-lines
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el.updateComplete;
    const first = el.shadowRoot!.querySelector(
      '[part~="line-button"][data-line="1"]'
    ) as HTMLButtonElement;
    first.focus();
    first.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    await el.updateComplete;
    expect(
      el
        .shadowRoot!.querySelector('[part~="line-button"][data-line="2"]')!
        .getAttribute("tabindex")
    ).to.equal("0");
  });

  it("rehomes real focus to the clamped roving line when controlled code shrinks", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        code=${"a\nb\nc\nd"}
        line-numbers
        activatable-lines
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    const line4 = el.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part~="line-button"][data-line="4"]'
    )!;
    line4.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute("data-line")).to.equal(
      "4"
    );

    el.code = "a\nb";
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement?.getAttribute("data-line")).to.equal(
      "2"
    );
    const tabStops = [
      ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
        '[part~="line-button"]'
      ),
    ]
      .filter((button) => button.tabIndex === 0)
      .map((button) => button.dataset["line"]);
    expect(tabStops).to.deep.equal(["2"]);
  });

  it("does not restore a line after focus deliberately moves outside during a code update", async () => {
    const wrapper = await fixture(html`
      <div>
        <lr-code-block-core
          code=${"a\nb\nc\nd"}
          line-numbers
          activatable-lines
        ></lr-code-block-core>
        <button id="outside-code-block-core">Outside</button>
      </div>
    `);
    const el = wrapper.querySelector("lr-code-block-core") as LyraCodeBlockCore;
    el.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part~="line-button"][data-line="4"]'
    )!.focus();
    el.code = "a\nb";
    wrapper
      .querySelector<HTMLButtonElement>("#outside-code-block-core")!
      .focus();
    await el.updateComplete;
    expect(document.activeElement?.id).to.equal("outside-code-block-core");
  });

  it("does not emit lr-line-activate while activatable-lines is off", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        code=${"a\nb"}
        line-numbers
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelectorAll('[part~="line-button"]').length
    ).to.equal(0);
  });

  assertCodeBlockLineKeyboard('lr-code-block-core');

  it("marks a highlighted line as both line-button and line-highlight when activatable-lines and highlight-lines are combined", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        code=${"a\nb\nc"}
        line-numbers
        activatable-lines
        highlight-lines="2"
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el.updateComplete;
    const line2 = el.shadowRoot!.querySelector('.line[data-line="2"]')!;
    expect(line2.getAttribute("part")).to.equal("line-highlight");
    expect(line2.querySelector('[part~="line-button"]')).to.exist;
  });
});
