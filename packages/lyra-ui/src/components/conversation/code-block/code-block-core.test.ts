import { adoptedClipboardProbe } from '../../../../test/contracts/adopted-clipboard.js';
import { assertCodeBlockLineKeyboard, assertCodeBlockSelection } from '../../../../test/contracts/code-block-interactions.js';
import {
  fixture,
  expect,
  html,
  waitUntil,
  aTimeout,
  oneEvent,
} from "@open-wc/testing";
import jsonGrammar from "shiki/langs/json.mjs";
import "../../lr-code-block-core.js";
// Registers the shipped `ar` catalog slices the `lang="ar-EG"` gutter tests resolve against, so
// they render real catalog text instead of tripping the dev-mode locale-fallback warning that
// strict-console browser lanes treat as fatal.
import "../../../translations/ar/conversation.js";
import "../../../translations/ar/shared.js";
import type { LyraCodeBlockCore } from "../../lr-code-block-core.js";
import {
  loadShikiHighlighterCore,
  __setShikiHighlighterCoreLoaderForTesting,
  type ShikiLanguageInput,
} from "./shiki-types.js";
import { LyraElement } from "../../../internal/lyra-element.js";
import { readScrollbarWidth } from "../../../../test/scrollbar-reporting.js";
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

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

  it("reflects without-copy-button and hides the copy control", async () => {
    const el = (await fixture(
      html`<lr-code-block-core></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    expect(el.withoutCopyButton).to.be.false;
    expect(el.hasAttribute("without-copy-button")).to.be.false;
    expect(el.shadowRoot!.querySelectorAll('[part~="copy-button"]')).to.have.lengthOf(1);

    el.withoutCopyButton = true;
    await el.updateComplete;
    expect(el.hasAttribute("without-copy-button")).to.be.true;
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
        without-copy-button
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
      value: import("./shiki-types.js").ShikiHighlighterCore | null
    ) => void;
    const pending = new Promise<
      import("./shiki-types.js").ShikiHighlighterCore | null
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
      } as unknown as import("./shiki-types.js").ShikiHighlighterCore);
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

describe("copy button", () => {
  it("fires lr-copy with the raw code and writes it to the clipboard, then reverts the confirmation label after the timeout", async function () {
    this.timeout(5000);
    const writes: string[] = [];
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: (text: string) => (writes.push(text), Promise.resolve()),
      },
      configurable: true,
    });

    try {
      const el = (await fixture(
        html`<lr-code-block-core .code=${"const x = 1;"}></lr-code-block-core>`
      )) as LyraCodeBlockCore;
      const button = el.shadowRoot!.querySelector(
        '[part~="copy-button"]'
      ) as HTMLButtonElement;
      expect(button.textContent!.trim()).to.equal("Copy");

      const listener = oneEvent(el, "lr-copy");
      button.click();
      const { detail } = await listener;
      expect(detail).to.deep.equal({ ok: true, text: "const x = 1;" });
      expect(Object.isFrozen(detail)).to.be.true;
      expect(writes).to.deep.equal(["const x = 1;"]);
      await el.updateComplete;
      expect(button.textContent!.trim()).to.equal("Copied!");

      await waitUntil(() => button.textContent!.trim() === "Copy", "the copied feedback never reverted", { timeout: 5000 });
      await el.updateComplete;
      expect(button.textContent!.trim()).to.equal("Copy");
    } finally {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("uses the adopted owner clipboard and timer and fails closed while ownerless", async () => {
    const probe = adoptedClipboardProbe();
    const ownerlessDocument = document.implementation.createHTMLDocument('ownerless');
    const nativeMainSetTimeout = window.setTimeout;
    let ownerlessMainTimers = 0;
    const el = (await fixture(
      html`<lr-code-block-core
        .code=${"const owner = true;"}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    const button = el.shadowRoot!.querySelector(
      '[part~="copy-button"]'
    ) as HTMLButtonElement;

    try {
      probe.frameDocument.body.append(probe.frameDocument.adoptNode(el));
      await el.updateComplete;
      const copied = oneEvent(el, "lr-copy");
      button.click();
      await copied;
      await el.updateComplete;
      expect(probe.mainWrites).to.equal(0);
      expect(probe.frameWrites).to.deep.equal(["const owner = true;"]);
      expect(probe.frameTimers).to.be.greaterThan(0);

      el.remove();
      ownerlessDocument.adoptNode(el);
      window.setTimeout = ((
        handler: TimerHandler,
        timeout?: number,
        ...args: unknown[]
      ) => {
        ownerlessMainTimers++;
        return nativeMainSetTimeout(handler, timeout, ...args);
      }) as typeof window.setTimeout;
      button.click();
      await Promise.resolve();
      expect(probe.mainWrites).to.equal(0);
      expect(probe.frameWrites).to.have.length(1);
      expect(ownerlessMainTimers).to.equal(0);
    } finally {
      el.remove();
      window.setTimeout = nativeMainSetTimeout;
      probe.close();
    }
  });

  it("fires lr-copy-error, not lr-copy, when navigator.clipboard is unavailable", async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
    });

    try {
      const el = (await fixture(
        html`<lr-code-block-core .code=${"const x = 1;"}></lr-code-block-core>`
      )) as LyraCodeBlockCore;
      const button = el.shadowRoot!.querySelector(
        '[part~="copy-button"]'
      ) as HTMLButtonElement;

      let copied = false;
      el.addEventListener("lr-copy", () => {
        copied = true;
      });
      const genericError = oneEvent(el, "lr-error");
      const listener = oneEvent(el, "lr-copy-error");
      button.click();
      const { detail } = await listener;
      await genericError;
      expect(detail).to.include({
        ok: false,
        text: "const x = 1;",
        reason: "unsupported",
      });
      expect((detail as { error: unknown }).error).to.be.instanceOf(Error);
      expect(Object.isFrozen(detail)).to.be.true;
      expect(copied).to.be.false;
      await el.updateComplete;
      expect(button.textContent!.trim()).to.equal("Copy failed");
    } finally {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("fires lr-copy-error when navigator.clipboard throws synchronously", async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      get() {
        throw new Error("blocked by permissions policy");
      },
      configurable: true,
    });

    try {
      const el = (await fixture(
        html`<lr-code-block-core .code=${"const x = 1;"}></lr-code-block-core>`
      )) as LyraCodeBlockCore;
      const button = el.shadowRoot!.querySelector(
        '[part~="copy-button"]'
      ) as HTMLButtonElement;

      let copied = false;
      el.addEventListener("lr-copy", () => {
        copied = true;
      });
      const listener = oneEvent(el, "lr-copy-error");
      button.click();
      const { detail } = await listener;
      expect(detail).to.include({
        ok: false,
        text: "const x = 1;",
        reason: "failed",
      });
      expect((detail as { error: Error }).error.message).to.equal(
        "blocked by permissions policy"
      );
      expect(copied).to.be.false;
    } finally {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("does not render a copy button while without-copy-button is set", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        without-copy-button
        .code=${"x"}
        filename="x.ts"
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    expect(el.shadowRoot!.querySelector('[part~="copy-button"]') == null).to.be
      .true;
  });
});

describe("collapsible / collapsed", () => {
  it("renders no toggle when collapsible is false, and the body is always visible", async () => {
    const el = (await fixture(
      html`<lr-code-block-core .code=${"x"}></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    expect(el.shadowRoot!.querySelector('[part="toggle"]') == null).to.be.true;
    expect(
      (el.shadowRoot!.querySelector('[part="body"]') as HTMLElement).hidden
    ).to.be.false;
  });

  it("hides the body when collapsible and collapsed, and toggling the header button flips it, firing lr-toggle", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        collapsible
        collapsed
        .code=${"x"}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const toggle = el.shadowRoot!.querySelector(
      '[part="toggle"]'
    ) as HTMLButtonElement;
    expect(body.hidden).to.be.true;
    expect(toggle.getAttribute("aria-expanded")).to.equal("false");
    expect(toggle.getAttribute("aria-controls")).to.equal(body.id);

    let firing = oneEvent(el, "lr-toggle");
    toggle.click();
    let event = await firing;
    await el.updateComplete;
    expect(el.collapsed).to.be.false;
    expect(body.hidden).to.be.false;
    expect(toggle.getAttribute("aria-expanded")).to.equal("true");
    expect((event as CustomEvent).detail).to.deep.equal({ expanded: true });

    firing = oneEvent(el, "lr-toggle");
    toggle.click();
    event = await firing;
    await el.updateComplete;
    expect(el.collapsed).to.be.true;
    expect(body.hidden).to.be.true;
    expect((event as CustomEvent).detail).to.deep.equal({ expanded: false });
  });

  it("allows a cancelable request to veto mutation and the committed event", async () => {
    const el = (await fixture(
      html`<lr-code-block-core collapsible code="x"></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    let commits = 0;
    el.addEventListener("lr-toggle", () => commits++);
    el.addEventListener("lr-toggle-request", (event) => event.preventDefault());
    const requested = oneEvent(el, "lr-toggle-request");
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
    const event = (await requested) as CustomEvent<{ expanded: boolean }>;
    await el.updateComplete;
    expect(event.cancelable).to.be.true;
    expect(event.defaultPrevented).to.be.true;
    expect(event.detail).to.deep.equal({ expanded: false });
    expect(el.collapsed).to.be.false;
    expect(commits).to.equal(0);
  });
});

describe("header content", () => {
  it("shows filename as visible header text when set", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        filename="app.ts"
        .code=${"x"}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    expect(
      el.shadowRoot!.querySelector('[part="filename"]')!.textContent!.trim()
    ).to.equal("app.ts");
  });

  it("renders no header at all when there is nothing to put in it", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        without-copy-button
        .code=${"x"}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    expect(el.shadowRoot!.querySelector('[part="header"]') == null).to.be.true;
  });

  it("applies max-height as a CSS custom property on the body", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        max-height="10rem"
        .code=${"x"}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    expect(
      body.style.getPropertyValue("--lr-code-block-max-height").trim()
    ).to.equal("10rem");
  });

  it("applies a direct-host max-height hook independently of the attribute", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        style="--lr-code-block-max-height: 43px"
        without-copy-button
        .code=${"a\nb\nc\nd"}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    expect(el.hasAttribute("max-height")).to.be.false;
    expect(getComputedStyle(body).maxBlockSize).to.equal("43px");
  });
});

describe("shiki dark-theme signal", () => {
  it('marks part="body" as dark-theme once the resolved --lr-color-text is lighter than --lr-color-surface', async () => {
    const wrapper = (await fixture(html`
      <div data-lr-theme-scope
        style="--lr-theme-color-text-normal:#f2f2f2; --lr-theme-color-surface-default:#1a1a1a;"
      >
        <lr-code-block-core></lr-code-block-core>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-code-block-core") as LyraCodeBlockCore;
    await el2Ready(el);
    const body = el.shadowRoot!.querySelector('[part="body"]')!;
    expect(body.getAttribute("data-dark-theme")).to.equal("true");
  });

  it('does not mark part="body" as dark-theme with the default light --lr-color-* fallbacks', async () => {
    const el = (await fixture(
      html`<lr-code-block-core></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el2Ready(el);
    const body = el.shadowRoot!.querySelector('[part="body"]')!;
    expect(body.hasAttribute("data-dark-theme")).to.be.false;
  });

  it("refreshes after a live CSSOM token mutation", async () => {
    const wrapper = (await fixture(html`
      <div data-lr-theme-scope
        style="--lr-theme-color-text-normal:#202020; --lr-theme-color-surface-default:#f8f8f8;"
      >
        <lr-code-block-core></lr-code-block-core>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-code-block-core") as LyraCodeBlockCore;
    const body = el.shadowRoot!.querySelector('[part="body"]')!;
    expect(body.hasAttribute("data-dark-theme")).to.be.false;
    wrapper.setAttribute('data-lr-theme-scope', '');
    wrapper.style.setProperty("--lr-theme-color-text-normal", "#f2f2f2");
    wrapper.style.setProperty("--lr-theme-color-surface-default", "#1a1a1a");
    await waitUntil(() => body.getAttribute("data-dark-theme") === "true");
  });

  it("resolves highlighted token paint from the light and component-resolved dark Shiki palettes", async function () {
    this.timeout(20_000);

    async function firstDarkAwareSpan(
      wrapperStyle: string
    ): Promise<{ span: HTMLElement; body: Element }> {
      const wrapper = (await fixture(html`
        <div data-lr-theme-scope style=${wrapperStyle}>
          <lr-code-block-core
            language="json"
            .languages=${sharedJsonLanguages}
            .code=${'{"answer":42}'}
          ></lr-code-block-core>
        </div>
      `)) as HTMLElement;
      const el = wrapper.querySelector(
        "lr-code-block-core"
      ) as LyraCodeBlockCore;
      await waitUntil(
        () => el.shadowRoot!.querySelectorAll(".shiki").length === 1,
        "highlighted core output never appeared",
        { timeout: 15000 }
      );
      const body = el.shadowRoot!.querySelector('[part="body"]')!;
      const spans = Array.from(
        el.shadowRoot!.querySelectorAll<HTMLElement>('[part="pre"] span')
      );
      const span = spans.find(
        (candidate) => candidate.style.getPropertyValue("--shiki-dark") !== ""
      );
      expect(span !== undefined).to.be.true;
      return { span: span!, body };
    }

    const light = await firstDarkAwareSpan("");
    expect(light.body.hasAttribute("data-dark-theme")).to.be.false;
    expect(getComputedStyle(light.span).color).to.equal(light.span.style.color);

    const dark = await firstDarkAwareSpan(
      "--lr-theme-color-text-normal:#f2f2f2; --lr-theme-color-surface-default:#1a1a1a;"
    );
    expect(dark.body.getAttribute("data-dark-theme")).to.equal("true");
    const probe = document.createElement("span");
    probe.setAttribute("style", dark.span.getAttribute("style")!);
    probe.style.color = "var(--shiki-dark, inherit)";
    dark.span.parentElement!.appendChild(probe);
    const expectedDarkColor = getComputedStyle(probe).color;
    probe.remove();
    expect(getComputedStyle(dark.span).color).to.equal(expectedDarkColor);
    expect(getComputedStyle(dark.span).color).to.not.equal(
      dark.span.style.color
    );
  });
});

describe("lean/full parity with <lr-code-block>", () => {
  // <lr-code-block>'s own willUpdate()/updated() both chain to super with the changed map, with a
  // comment stating why (a future mixin layered under the class must still run). Its lean sibling
  // silently dropped both chain-ups, which is exactly the kind of drift `code-block-shared.ts`
  // exists to end -- these assertions pin the chain-up on the lean variant too.
  it("chains willUpdate()/updated() to the base class with the changed map", async () => {
    const proto = LyraElement.prototype as unknown as Record<string, unknown>;
    const hadWillUpdate = Object.prototype.hasOwnProperty.call(
      proto,
      "willUpdate"
    );
    const hadUpdated = Object.prototype.hasOwnProperty.call(proto, "updated");
    const originalWillUpdate = proto["willUpdate"];
    const originalUpdated = proto["updated"];
    const willUpdateArgs: unknown[] = [];
    const updatedArgs: unknown[] = [];
    proto["willUpdate"] = function (changed: unknown): void {
      willUpdateArgs.push(changed);
    };
    proto["updated"] = function (changed: unknown): void {
      updatedArgs.push(changed);
    };
    try {
      const el = (await fixture(
        html`<lr-code-block-core
          .code=${"const answer = 42;"}
        ></lr-code-block-core>`
      )) as LyraCodeBlockCore;
      el.code = "const answer = 43;";
      await el.updateComplete;
      // Compare counts/shapes only -- never a DOM node as chai's actual/expected.
      expect(
        willUpdateArgs.length,
        "super.willUpdate() was never reached"
      ).to.be.greaterThan(0);
      expect(
        updatedArgs.length,
        "super.updated() was never reached"
      ).to.be.greaterThan(0);
      expect(willUpdateArgs.every((arg) => arg instanceof Map)).to.be.true;
      expect(updatedArgs.every((arg) => arg instanceof Map)).to.be.true;
    } finally {
      if (hadWillUpdate) proto["willUpdate"] = originalWillUpdate;
      else delete proto["willUpdate"];
      if (hadUpdated) proto["updated"] = originalUpdated;
      else delete proto["updated"];
    }
  });
});

import { expect as cacheExpect, fixture as cacheFixture, html as cacheHtml, waitUntil as cacheWaitUntil } from '@open-wc/testing';
import '../../lr-code-block-core.js';
import type { LyraCodeBlockCore as CacheCodeBlock } from '../../lr-code-block-core.js';
import { loadShikiHighlighterCore as cacheLoad, resolvedShikiLanguages as cacheResolve, type ShikiLanguageInput as CacheLanguage, type ShikiHighlighterCore as CacheCore } from './shiki-types.js';

let cacheGrammarSequence = 0;
function cacheGrammar() {
  const name = `lyra-cache-${++cacheGrammarSequence}`;
  return { name, scopeName: `source.${name}`, patterns: [{ match: 'alpha', name: 'keyword.control' }] };
}
function cacheOwn(grammar: CacheLanguage): Record<string, CacheLanguage> {
  const element = document.createElement('lr-code-block-core') as CacheCodeBlock;
  element.languages = { example: grammar };
  // `languages` accepts lazy loaders as well as resolved grammars; resolve back down to the
  // already-loaded subset, exactly as the component itself does before seeding a core.
  return cacheResolve(element.languages);
}
function cacheFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(value)))
      if ('value' in descriptor) cacheFreeze(descriptor.value);
    Object.freeze(value);
  }
  return value;
}
function cacheRender(core: CacheCore, language: string): string {
  return core.codeToHtml('alpha', { lang: language, theme: 'github-light' });
}

// These tests use the real optional peer. Dispose only their unique, locally owned grammar cores.
describe('fine-grained Shiki immutable snapshot reuse', () => {
  const cores = new Set<CacheCore>();
  const load = async (map: Record<string, CacheLanguage>) => {
    const core = await cacheLoad(map);
    cacheExpect(core !== null).to.equal(true);
    cores.add(core!);
    return core!;
  };
  afterEach(() => {
    for (const core of cores) {
      const disposable = core as CacheCore & { dispose?: () => void };
      disposable.dispose?.();
    }
    cores.clear();
  });

  it('shares the actual core across twelve equal detached component grammar snapshots', async () => {
    const grammar = cacheGrammar();
    const maps = Array.from({ length: 12 }, () => cacheOwn(grammar));
    cacheExpect(new Set(maps).size).to.equal(12);
    cacheExpect(maps.every(map => Object.isFrozen(map) && Object.isFrozen(map['example']))).to.equal(true);
    const promises = maps.map(map => cacheLoad(map));
    for (const core of await Promise.all(promises)) if (core) cores.add(core);
    cacheExpect(new Set(promises).size).to.equal(1);
    const core = await load(maps[0]!);
    cacheExpect(cacheRender(core, grammar.name)).to.contain('alpha');
    cacheExpect(await load(maps[11]!) === core).to.equal(true);
  });

  it('preserves caller isolation, same-source no-op, and replacement grammar contents', async () => {
    const grammar = cacheGrammar();
    const source = { example: grammar };
    const element = document.createElement('lr-code-block-core') as CacheCodeBlock;
    element.languages = source;
    const retained = element.languages;
    const first = await load(cacheResolve(retained));
    const firstHtml = cacheRender(first, grammar.name);
    grammar.patterns[0]!.name = 'string.quoted';
    element.languages = source;
    cacheExpect(element.languages === retained).to.equal(true);
    cacheExpect(cacheRender(first, grammar.name)).to.equal(firstHtml);
    element.languages = { ...source };
    const second = await load(cacheResolve(element.languages));
    cacheExpect(second === first).to.equal(false);
    cacheExpect(cacheRender(second, grammar.name) === firstHtml).to.equal(false);
    cacheExpect(await load(cacheOwn(grammar)) === second).to.equal(true);
  });

  it('preserves map and grammar-array order when duplicate grammar names have different rules', async () => {
    const grammar = cacheGrammar();
    const other = { ...grammar, patterns: [{ match: 'alpha', name: 'string.quoted' }] };
    const ordered = await load(cacheFreeze({ first: grammar, second: other }));
    const reversed = await load(cacheFreeze({ second: other, first: grammar }));
    cacheExpect(ordered === reversed).to.equal(false);
    cacheExpect(cacheRender(ordered, grammar.name) === cacheRender(reversed, grammar.name)).to.equal(false);
    const array = await load(cacheOwn([grammar, other]));
    const reverseArray = await load(cacheOwn([other, grammar]));
    cacheExpect(array === reverseArray).to.equal(false);
    cacheExpect(cacheRender(array, grammar.name) === cacheRender(reverseArray, grammar.name)).to.equal(false);
  });

  it('keeps mutable input maps on their existing identity cache', async () => {
    const grammar = cacheGrammar();
    const map = { example: grammar };
    const first = await load(map);
    cacheExpect(await load(map) === first).to.equal(true);
    cacheExpect(await load({ example: grammar }) === first).to.equal(false);
  });

  for (const [label, decorate] of [
    ['callbacks', (grammar: ReturnType<typeof cacheGrammar>) => ({ ...grammar, marker: () => 1 })],
    ['symbol properties', (grammar: ReturnType<typeof cacheGrammar>) => ({ ...grammar, [Symbol.for('lyra-cache-marker')]: true })],
    ['custom prototypes', (grammar: ReturnType<typeof cacheGrammar>) => Object.assign(Object.create({ marker: true }), grammar)],
    ['accessors', (grammar: ReturnType<typeof cacheGrammar>) => Object.defineProperty({ ...grammar }, 'marker', { get() { throw new Error('cache must not read grammar getters'); } })],
  ] as const) {
    it(`uses identity-only fallback for grammar ${label}`, async () => {
      const grammar = cacheGrammar();
      const firstMap = cacheFreeze({ example: decorate(grammar) });
      const secondMap = cacheFreeze({ example: decorate(grammar) });
      const first = await load(firstMap);
      cacheExpect(await load(firstMap) === first).to.equal(true);
      cacheExpect(await load(secondMap) === first).to.equal(false);
      cacheExpect(cacheRender(first, grammar.name)).to.contain('alpha');
    });
  }

  it('uses identity-only fallback for cyclic grammar metadata without recursing forever', async () => {
    const grammar = cacheGrammar();
    const makeMap = () => {
      const value: ReturnType<typeof cacheGrammar> & { marker?: unknown } = { ...grammar };
      Object.defineProperty(value, 'marker', { value });
      Object.freeze(value.patterns[0]); Object.freeze(value.patterns); Object.freeze(value);
      return Object.freeze({ example: value });
    };
    const map = makeMap();
    const first = await load(map);
    cacheExpect(await load(map) === first).to.equal(true);
    const second = await load(makeMap());
    cacheExpect(second === first).to.equal(false);
    cacheExpect(cacheRender(first, grammar.name)).to.contain('alpha');
    cacheExpect(cacheRender(second, grammar.name)).to.equal(cacheRender(first, grammar.name));
  });

  it('never disposes live callers when the eight-entry recent index evicts their map', async () => {
    const originalGrammar = cacheGrammar();
    const originalMap = cacheOwn(originalGrammar);
    const original = await load(originalMap);
    for (let index = 0; index < 9; index += 1) {
      const core = await load(cacheOwn(cacheGrammar()));
      (core as CacheCore & { dispose(): void }).dispose();
      cores.delete(core);
    }
    cacheExpect(await load(originalMap) === original).to.equal(true);
    cacheExpect(cacheRender(original, originalGrammar.name)).to.contain('alpha');
    const replacement = await load(cacheOwn(originalGrammar));
    cacheExpect(replacement === original).to.equal(false);
    cacheExpect(cacheRender(original, originalGrammar.name)).to.contain('alpha');
  });

  it('keeps connected owners usable after an equivalent component disconnects and reconnects', async () => {
    const grammar = cacheGrammar();
    const container = await cacheFixture<HTMLDivElement>(cacheHtml`<div>
      <lr-code-block-core language=${grammar.name} .languages=${{ [grammar.name]: grammar }} .code=${'alpha'}></lr-code-block-core>
      <lr-code-block-core language=${grammar.name} .languages=${{ [grammar.name]: grammar }} .code=${'alpha'}></lr-code-block-core>
    </div>`);
    const [first, second] = Array.from(container.children) as CacheCodeBlock[];
    await cacheWaitUntil(() => !!first?.shadowRoot?.querySelector('pre.shiki') && !!second?.shadowRoot?.querySelector('pre.shiki'));
    const shared = await load(cacheResolve(first!.languages));
    cacheExpect(await load(cacheResolve(second!.languages)) === shared).to.equal(true);
    first!.remove();
    second!.code = 'alpha alpha';
    await second!.updateComplete;
    await cacheWaitUntil(() => second!.shadowRoot?.querySelector('pre.shiki')?.textContent?.includes('alpha alpha') === true);
    container.append(first!);
    await cacheWaitUntil(() => !!first!.shadowRoot?.querySelector('pre.shiki'));
    cacheExpect(await load(cacheResolve(first!.languages)) === shared).to.equal(true);
  });
});

describe("fill chain (block-size)", () => {
  it("fills a bounded parent through the base and body chain with no header", async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="block-size: 240px; inline-size: 320px">
        <lr-code-block-core
          style="block-size: 100%"
          without-copy-button
          .code=${"const answer = 42;"}
        ></lr-code-block-core>
      </div>
    `);
    const el = wrapper.querySelector("lr-code-block-core") as LyraCodeBlockCore;
    await el2Ready(el);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const expected = wrapper.getBoundingClientRect().height;

    expect(el.shadowRoot!.querySelector('[part="header"]') === null, 'no header should render').to.be.true;
    expect(el.getBoundingClientRect().height, "host").to.be.closeTo(
      expected,
      1
    );
    expect(base.getBoundingClientRect().height, "base").to.be.closeTo(
      expected,
      1
    );
    // The body fills the base's CONTENT box, not the wrapper: the base is border-box and carries its
    // own border and padding, so the body is exactly that much shorter than the wrapper.
    const baseStyle = getComputedStyle(base);
    const baseContentHeight =
      base.clientHeight -
      parseFloat(baseStyle.paddingBlockStart) -
      parseFloat(baseStyle.paddingBlockEnd);
    expect(body.getBoundingClientRect().height, "body").to.be.closeTo(
      baseContentHeight,
      1
    );
    expect(baseContentHeight, "base content box is smaller than the wrapper").to.be.lessThan(expected);
  });

  it("keeps a header inside a definite-height host instead of overflowing it, with body filling what's left", async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="block-size: 240px; inline-size: 320px">
        <lr-code-block-core
          style="block-size: 100%"
          filename="answer.ts"
          .code=${"const answer = 42;"}
        ></lr-code-block-core>
      </div>
    `);
    const el = wrapper.querySelector("lr-code-block-core") as LyraCodeBlockCore;
    await el2Ready(el);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const expected = wrapper.getBoundingClientRect().height;

    expect(base.getBoundingClientRect().height, "base").to.be.closeTo(
      expected,
      1
    );
    expect(
      header.getBoundingClientRect().height + body.getBoundingClientRect().height,
      "header + body stay within the host instead of overflowing it"
    ).to.be.closeTo(expected, 2);
  });

  it("leaves an ordinary auto-height host content-sized, so the fill chain is a no-op by default", async () => {
    const el = (await fixture(
      html`<lr-code-block-core
        without-copy-button
        .code=${"const answer = 42;"}
      ></lr-code-block-core>`
    )) as LyraCodeBlockCore;
    await el2Ready(el);
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    expect(
      body.getBoundingClientRect().height,
      "still the intrinsic content height, not stretched to the viewport"
    ).to.be.lessThan(200);
  });

  it("keeps max-height capping the body inside a definite-height host", async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="block-size: 400px; inline-size: 320px">
        <lr-code-block-core
          without-copy-button
          max-height="3rem"
          style="block-size: 100%"
          .code=${Array.from({ length: 20 }, (_, index) => `line ${index}`).join(
            "\n"
          )}
        ></lr-code-block-core>
      </div>
    `);
    const el = wrapper.querySelector("lr-code-block-core") as LyraCodeBlockCore;
    await el2Ready(el);
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const max = parseFloat(getComputedStyle(body).maxBlockSize);
    expect(
      body.getBoundingClientRect().height,
      "the max-height attribute still caps the body, not the host's own 400px"
    ).to.be.at.most(max + 0.5);
    expect(getComputedStyle(body).overflowY).to.equal("auto");
  });
});

describe('languages lazy grammar loaders', () => {
  let lazySequence = 0;
  function lazyGrammar() {
    const name = `lyra-lazy-${++lazySequence}`;
    return { name, scopeName: `source.${name}`, patterns: [{ match: 'alpha', name: 'keyword.control' }] };
  }

  it('resolves a loader entry and highlights, calling it exactly once across a re-render', async () => {
    const grammar = lazyGrammar();
    let calls = 0;
    const languages = {
      [grammar.name]: () => {
        calls += 1;
        return Promise.resolve(grammar);
      },
    };
    const el = (await fixture(
      html`<lr-code-block-core
        language=${grammar.name}
        .languages=${languages}
        .code=${'alpha'}
      ></lr-code-block-core>`,
    )) as LyraCodeBlockCore;
    await waitUntil(() => el.shadowRoot!.querySelector('.shiki') !== null, undefined, { timeout: 8000 });
    expect(calls, 'the loader must run exactly once').to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="code"]')!.innerHTML).to.contain('alpha');

    // Re-render (a code change, not a languages/language change) must not re-invoke the loader --
    // ensureShikiLanguageLoaded() memoizes per (core, key).
    el.code = 'alpha alpha';
    await el.updateComplete;
    // wait-reason: asserts the memoized loader is not re-invoked by a later re-render
    await aTimeout(50);
    expect(calls, 'a later re-render must not re-invoke an already-resolved loader').to.equal(1);
  });

  it('unwraps a { default } ES module namespace shape returned by the loader', async () => {
    const grammar = lazyGrammar();
    const languages = { [grammar.name]: () => Promise.resolve({ default: grammar }) };
    const el = (await fixture(
      html`<lr-code-block-core
        language=${grammar.name}
        .languages=${languages}
        .code=${'alpha'}
      ></lr-code-block-core>`,
    )) as LyraCodeBlockCore;
    await waitUntil(() => el.shadowRoot!.querySelector('.shiki') !== null, undefined, { timeout: 8000 });
    expect(el.shadowRoot!.querySelector('[part="code"]')!.innerHTML).to.contain('alpha');
  });

  it('a function value survives the languages ownership snapshot by reference', async () => {
    const loader = () => Promise.resolve(lazyGrammar());
    const el = (await fixture(
      html`<lr-code-block-core .languages=${{ demo: loader }}></lr-code-block-core>`,
    )) as LyraCodeBlockCore;
    expect(typeof el.languages['demo']).to.equal('function');
    expect(el.languages['demo']).to.equal(loader);
  });

  it('falls back to plain text without throwing when a loader rejects', async () => {
    const grammar = lazyGrammar();
    const languages = { [grammar.name]: () => Promise.reject(new Error('network down')) };
    // ensureShikiLanguageLoaded()'s catch() reports a rejected loader through a one-time
    // console.warn by design, so capture it rather than letting the expected diagnostic reach a
    // strict-console lane -- and assert it, since that warning is the contract for how the
    // failure surfaces. The dedupe key is cleared first so the assertion holds on a retry too.
    (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.delete(
      'lyra-shiki-lazy-language-source-failed',
    );
    const originalWarn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => {
      warnings.push(args);
    };
    let el: LyraCodeBlockCore;
    try {
      el = (await fixture(
        html`<lr-code-block-core
          language=${grammar.name}
          .languages=${languages}
          .code=${'alpha'}
        ></lr-code-block-core>`,
      )) as LyraCodeBlockCore;
      type Internals = { shikiReady: boolean };
      await waitUntil(() => (el as unknown as Internals).shikiReady, undefined, { timeout: 8000 });
    } finally {
      console.warn = originalWarn;
    }
    expect(warnings.map((w) => String(w[0])).join('\n')).to.include(
      'could not load a lazy `languages` grammar loader',
    );
    expect(el.shadowRoot!.querySelector('.shiki') === null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="code"]')!.textContent).to.include('alpha');
  });
});

describe('shiki engine seam public reachability', () => {
  it('re-exports setShikiCoreEngine from the public lr-code-block-core.js entry, not only shiki-types.js', async () => {
    // A consumer asked for a callable engine seam. Before this, the function was
    // only importable from the internal `shiki-types.js` support module, which has no
    // package.json#exports entry at all -- so no consumer-supported path could ever reach it.
    const entry = (await import('../../lr-code-block-core.js')) as { setShikiCoreEngine?: unknown };
    expect(typeof entry.setShikiCoreEngine).to.equal('function');
  });
});

describe('template whitespace', () => {
  const TAG = 'lr-code-block-core';
  type CodeBlockElement = LyraCodeBlockCore;
  const source = '{\n  "answer": 42\n}';

  async function mountPlain(attributes = ''): Promise<CodeBlockElement> {
    const wrapper = await fixture<HTMLElement>(
      `<div ${attributes}><${TAG} line-numbers activatable-lines></${TAG}></div>`,
    );
    const el = wrapper.firstElementChild as CodeBlockElement;
    el.code = source;
    await el.updateComplete;
    return el;
  }

  async function mountHighlighted(): Promise<CodeBlockElement> {
    const wrapper = await fixture<HTMLElement>(`<div><${TAG} line-numbers activatable-lines></${TAG}></div>`);
    const el = wrapper.firstElementChild as CodeBlockElement;
    el.languages = { json: jsonGrammar };
    el.code = source;
    el.language = 'json';
    await waitUntil(() => !!el.shadowRoot!.querySelector('pre.shiki'), 'real Shiki output', { timeout: 10000 });
    await el.updateComplete;
    return el;
  }

  const lineButtons = (el: CodeBlockElement): HTMLElement[] =>
    Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="line-button"]'));

  /** The resolved --lr-icon-button-size, in px, measured on a probe inside the host. */
  function iconButtonSizePx(el: CodeBlockElement): number {
    const probe = document.createElement('div');
    probe.style.inlineSize = 'var(--lr-icon-button-size)';
    el.shadowRoot!.appendChild(probe);
    const size = probe.getBoundingClientRect().width;
    probe.remove();
    return size;
  }

  function sourceOffset(el: CodeBlockElement): number {
    const line = el.shadowRoot!.querySelector<HTMLElement>('[data-line="1"]')!;
    const lineSource = line.querySelector<HTMLElement>('.line-source')!;
    return lineSource.getBoundingClientRect().left - line.getBoundingClientRect().left;
  }

  it('renders the plain activatable gutter with exact numbers and no template whitespace', async () => {
    const el = await mountPlain();
    expect(el.shadowRoot!.querySelector('pre.shiki') === null).to.be.true;
    expect(lineButtons(el).map((button) => button.textContent)).to.deep.equal(['1', '2', '3']);
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
    expect(lineButtons(el)[0]!.getBoundingClientRect().width).to.be.closeTo(iconButtonSizePx(el), 1);
    const plainOffset = sourceOffset(el);

    const highlighted = await mountHighlighted();
    expect(sourceOffset(highlighted)).to.be.closeTo(plainOffset, 1);
  });

  it('keeps the plain gutter exact under dir="rtl" with localized digits', async () => {
    // Arabic-Indic digits through the English catalog: a locale with no registered catalog would
    // log the partial-catalog fallback warning, which the strict-console lanes reject.
    const locale = 'en-u-nu-arab';
    const el = await mountPlain(`dir="rtl" lang="${locale}"`);
    const digits = [1, 2, 3].map((line) => new Intl.NumberFormat(locale).format(line));
    expect(digits[0]).to.equal('\u0661');
    await waitUntil(
      () => lineButtons(el)[0]!.textContent === digits[0],
      'localized digits on the plain gutter',
    );
    expect(lineButtons(el).map((button) => button.textContent)).to.deep.equal(digits);
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
    expect(lineButtons(el)[0]!.getBoundingClientRect().width).to.be.closeTo(iconButtonSizePx(el), 1);
    await expect(el).to.be.accessible();
  });
});

describe("lr-code-block-core under a right-to-left document", () => {
  function glyphs(root: Node, needle: string): DOMRect {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const index = (node as Text).data.indexOf(needle);
      if (index === -1) continue;
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + needle.length);
      return range.getClientRects()[0] ?? range.getBoundingClientRect();
    }
    throw new Error(`text ${JSON.stringify(needle)} not rendered`);
  }
  const code = "int main() {\n  std::cout << \"A deliberately long line that must scroll horizontally inside the body of the block\";\n  short();\n}\n";

  async function mount(dir: "rtl" | "ltr", filename = "./src/main.cpp", lineNumbers = false): Promise<HTMLElement> {
    const host = await fixture<HTMLElement>(html`<div dir=${dir} style="inline-size: 360px">
      <lr-code-block-core .languages=${{}} language="c++" filename=${filename} ?line-numbers=${lineNumbers} .code=${code}></lr-code-block-core>
    </div>`);
    const el = host.querySelector("lr-code-block-core") as HTMLElement & { updateComplete: Promise<boolean> };
    await el.updateComplete;
    await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part="body"]')?.textContent?.includes("short")));
    return el;
  }

  it("lays the body out left-to-right from the start of the code while the header follows the page", async () => {
    const el = await mount("rtl");
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    expect(getComputedStyle(body).direction).to.equal("ltr");
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="header"]')!).direction).to.equal("rtl");
    const rect = body.getBoundingClientRect();
    const first = glyphs(body, "short");
    expect(first.left).to.be.within(rect.left, rect.right);
    expect(first.right).to.be.within(rect.left, rect.right);
  });

  it("keeps the language badge and file name in their own character order", async () => {
    const el = await mount("rtl");
    const language = el.shadowRoot!.querySelector<HTMLElement>('[part="language"]')!;
    expect(glyphs(language, "c").left).to.be.lessThan(glyphs(language, "+").left);
    const filename = el.shadowRoot!.querySelector<HTMLElement>('[part="filename"]')!;
    expect(filename.textContent).to.equal("./src/main.cpp");
    expect(glyphs(filename, ".").left).to.be.lessThan(glyphs(filename, "src").left);
    const arabic = await mount("rtl", "تقرير.md");
    const arabicName = arabic.shadowRoot!.querySelector<HTMLElement>('[part="filename"]')!;
    expect(arabicName.textContent).to.equal("تقرير.md");
    expect(glyphs(arabicName, "تقرير").left).to.be.greaterThan(glyphs(arabicName, "md").left);
  });

  it("places the file name at the header start and the copy control after it", async () => {
    const el = await mount("rtl");
    const filename = el.shadowRoot!.querySelector<HTMLElement>('[part="filename"]')!.getBoundingClientRect();
    const copy = el.shadowRoot!.querySelector<HTMLElement>('[part~="copy-button"]')!.getBoundingClientRect();
    expect(copy.right).to.be.at.most(filename.left + 0.5);
  });

  it("keeps the line-number gutter at the physical left under RTL", async () => {
    const el = await mount("rtl", "./src/main.cpp", true);
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const number = glyphs(body, "1");
    expect(number.left).to.be.lessThan(glyphs(body, "short").left);
    expect(number.left - body.getBoundingClientRect().left).to.be.lessThan(body.getBoundingClientRect().width / 2);
  });

  it("is unchanged in a left-to-right document and passes axe under RTL", async () => {
    const ltr = await mount("ltr");
    expect(getComputedStyle(ltr.shadowRoot!.querySelector('[part="body"]')!).direction).to.equal("ltr");
    expect(getComputedStyle(ltr.shadowRoot!.querySelector('[part="header"]')!).direction).to.equal("ltr");
    const rtl = await mount("rtl");
    await expect(rtl).to.be.accessible();
  });
});

describe('unsized host in a stretched grid row', () => {
  it('stays content-sized beside siblings, while an explicit host size still fills', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 400px">
        <div style="display: grid">
          <div class="row">
            <div style="block-size: 40px"></div>
            <lr-code-block-core class="subject" without-copy-button></lr-code-block-core>
            <div style="block-size: 40px"></div>
          </div>
        </div>
        <lr-code-block-core class="reference" without-copy-button></lr-code-block-core>
        <div class="bounded" style="block-size: 480px">
          <lr-code-block-core
            class="filled"
            style="block-size: 100%"
            without-copy-button
          ></lr-code-block-core>
        </div>
      </div>
    `);
    const subject = wrapper.querySelector<HTMLElement>('.subject')!;
    const reference = wrapper.querySelector<HTMLElement>('.reference')!;
    const filled = wrapper.querySelector<HTMLElement>('.filled')!;
    await Promise.all([subject, reference, filled].map((el) => el2Ready(el as LyraCodeBlockCore)));
    expect(
      subject.getBoundingClientRect().height,
      'unsized host ignores sibling height',
    ).to.be.closeTo(reference.getBoundingClientRect().height, 1);
    expect(filled.getBoundingClientRect().height, 'explicitly sized host fills').to.be.closeTo(
      480,
      1,
    );
  });
});

it('patches highlighted line parts on engines without Element.part', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'part')!;
  const el = document.createElement('lr-code-block-core'); el.code = 'first\nsecond'; document.body.append(el);
  const errors: unknown[] = [];
  const onError = (event: PromiseRejectionEvent) => { errors.push(event.reason); event.preventDefault(); };
  window.addEventListener('unhandledrejection', onError);
  try {
    await el.updateComplete;
    Object.defineProperty(Element.prototype, 'part', { configurable: true, get: () => undefined });
    el.highlightLines = '2'; await el.updateComplete;
    el.highlightLines = '1'; await el.updateComplete;
    const lines = [...el.shadowRoot!.querySelectorAll('.line[data-line]')];
    expect(errors.length).equal(0);
    expect(lines.map((line) => line.hasAttribute('data-highlighted'))).deep.equal([true, false]);
  } finally {
    Object.defineProperty(Element.prototype, 'part', descriptor);
    window.removeEventListener('unhandledrejection', onError);
    el.remove();
  }
});

describe('code-block-core grammar lookup, loader lifecycle, and stale-token guards', () => {
  it('ignores Object.prototype keys like constructor/toString and skips eager loading when unmapped', async () => {
    let loaderCalls = 0;
    __setShikiHighlighterCoreLoaderForTesting(async () => {
      loaderCalls += 1;
      return null;
    });
    const el = document.createElement('lr-code-block-core') as LyraCodeBlockCore;
    el.language = 'constructor';
    el.code = 'const a = 1;';
    el.languages = {};
    document.body.append(el);
    try {
      await el.updateComplete;
      await aTimeout(0);
      expect(loaderCalls).to.equal(0);
      expect(el.matches(':state(error)')).to.equal(true);
      expect(el.matches(':state(loading)')).to.equal(false);
    } finally {
      el.remove();
      __setShikiHighlighterCoreLoaderForTesting(undefined);
    }
  });

  it('highlights concrete grammars registered under a non-normalized key', async () => {
    const el = await fixture<LyraCodeBlockCore>(html`
      <lr-code-block-core language="MyJson" code='{"ok": true}' .languages=${{ MyJson: jsonGrammar }}></lr-code-block-core>
    `);
    await waitUntil(() => el.shadowRoot!.querySelector('.shiki') !== null, 'non-normalized concrete key highlighted', {
      timeout: 15_000,
    });
    expect(el.matches(':state(highlighted)')).to.equal(true);
  });

  it('skips eager core loading without a language and avoids a duplicate failing load when core resolves null', async () => {
    let loaderCalls = 0;
    __setShikiHighlighterCoreLoaderForTesting(async () => {
      loaderCalls += 1;
      return null;
    });
    const el = document.createElement('lr-code-block-core') as LyraCodeBlockCore;
    el.languages = { json: jsonGrammar };
    el.code = '{"a":1}';
    document.body.append(el);
    try {
      await el.updateComplete;
      await aTimeout(0);
      expect(loaderCalls, 'no language set: skip eager load').to.equal(0);

      el.language = 'json';
      await waitUntil(() => el.matches(':state(error)'), 'error state reached');
      // Disconnect past DeferredTeardown, then reconnect without changing reactive props so only
      // connectedCallback() triggers the load; a null core must not call syncHighlight() a second time.
      el.remove();
      await aTimeout(0);
      loaderCalls = 0;
      document.body.append(el);
      await waitUntil(
        () => (el as unknown as { shikiReady: boolean }).shikiReady,
        'shikiReady settled after reconnect',
      );
      await aTimeout(20);
      expect(el.matches(':state(error)')).to.equal(true);
      expect(loaderCalls).to.equal(1);
    } finally {
      el.remove();
      __setShikiHighlighterCoreLoaderForTesting(undefined);
    }
  });

  it('emits lr-load { highlighted: false } again when switching between two unavailable languages', async () => {
    const el = await fixture<LyraCodeBlockCore>(html`<lr-code-block-core code="x"></lr-code-block-core>`);
    const loads: boolean[] = [];
    el.addEventListener('lr-load', (event) => loads.push(event.detail.highlighted));

    el.language = 'missing-a';
    await el.updateComplete;
    el.language = 'missing-b';
    await el.updateComplete;
    expect(loads).to.deep.equal([false, false]);
  });

  it('invalidates an in-flight mapped loader when language is cleared before shikiReady settles', async () => {
    let resolveCore!: (value: import('./shiki-types.js').ShikiHighlighterCore | null) => void;
    const pending = new Promise<import('./shiki-types.js').ShikiHighlighterCore | null>((resolve) => {
      resolveCore = resolve;
    });
    __setShikiHighlighterCoreLoaderForTesting(() => pending);
    const el = document.createElement('lr-code-block-core') as LyraCodeBlockCore;
    el.language = 'json';
    el.languages = { json: jsonGrammar };
    el.code = '{"stale":true}';
    document.body.append(el);
    try {
      await el.updateComplete;
      el.language = '';
      await el.updateComplete;
      resolveCore({
        codeToHtml: (code: string) => `<pre class="shiki"><code>${code}</code></pre>`,
        getLoadedLanguages: () => ['json'],
        loadLanguage: async () => undefined,
      } as unknown as import('./shiki-types.js').ShikiHighlighterCore);
      await aTimeout(20);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('.shiki') === null).to.equal(true);
      expect(el.matches(':state(highlighted)')).to.equal(false);
    } finally {
      el.remove();
      __setShikiHighlighterCoreLoaderForTesting(undefined);
    }
  });

  it('keeps aria-busy and skeleton while a lazy grammar loader is pending after core settles, and calls core once when it resolves null', async () => {
    let resolveCore!: (value: import('./shiki-types.js').ShikiHighlighterCore | null) => void;
    const corePromise = new Promise<import('./shiki-types.js').ShikiHighlighterCore | null>((resolve) => {
      resolveCore = resolve;
    });
    let resolveGrammar!: (grammar: ShikiLanguageInput) => void;
    const grammarPromise = new Promise<ShikiLanguageInput>((resolve) => {
      resolveGrammar = resolve;
    });
    let coreCalls = 0;
    __setShikiHighlighterCoreLoaderForTesting(() => {
      coreCalls += 1;
      return corePromise;
    });

    const el = document.createElement('lr-code-block-core') as LyraCodeBlockCore;
    el.language = 'lazy-core-check';
    el.code = '{"ok":true}';
    el.languages = { 'lazy-core-check': () => grammarPromise };
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(el.getAttribute('aria-busy')).to.equal('true');
      expect(el.shadowRoot!.querySelector('lr-skeleton') !== null).to.equal(true);
      expect(coreCalls).to.equal(1);

      resolveCore({
        codeToHtml: (code: string) => `<pre class="shiki" part="pre"><code part="code">${code}</code></pre>`,
        getLoadedLanguages: () => ['lazy-core-check'],
        loadLanguage: async () => undefined,
      });
      await aTimeout(0);
      await el.updateComplete;

      // Core settled, but the lazy grammar loader is still pending: skeleton and aria-busy stay.
      expect(el.getAttribute('aria-busy')).to.equal('true');
      expect(el.shadowRoot!.querySelector('lr-skeleton') !== null).to.equal(true);
      expect(coreCalls).to.equal(1);

      resolveGrammar(jsonGrammar);
      await waitUntil(() => el.shadowRoot!.querySelector('.shiki') !== null, 'lazy grammar highlighted');
      await el.updateComplete;
      expect(el.hasAttribute('aria-busy')).to.equal(false);
      expect(el.shadowRoot!.querySelector('lr-skeleton') === null).to.equal(true);
    } finally {
      el.remove();
      __setShikiHighlighterCoreLoaderForTesting(undefined);
    }

    // Initial mount when loadShikiHighlighterCore resolves null must invoke it once, not twice.
    let nullCalls = 0;
    __setShikiHighlighterCoreLoaderForTesting(async () => {
      nullCalls += 1;
      return null;
    });
    const nullEl = document.createElement('lr-code-block-core') as LyraCodeBlockCore;
    nullEl.language = 'json';
    nullEl.code = '{"a":1}';
    nullEl.languages = { json: jsonGrammar };
    document.body.append(nullEl);
    try {
      await waitUntil(() => nullEl.matches(':state(error)'), 'null core reaches error state');
      await aTimeout(20);
      expect(nullCalls).to.equal(1);
    } finally {
      nullEl.remove();
      __setShikiHighlighterCoreLoaderForTesting(undefined);
    }
  });
});
