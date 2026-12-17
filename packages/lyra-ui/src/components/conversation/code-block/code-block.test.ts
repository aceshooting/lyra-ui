import { expectOutlineInsideClip } from '../../../../test/focus-outline.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import jsonGrammar from 'shiki/langs/json.mjs';
import '../../lr-code-block.js';
import '../../../translations/ar/conversation.js';
import '../../../translations/ar/shared.js';
import type { LyraCodeBlock } from '../../lr-code-block.js';
import type { ShikiHighlighter, ShikiHighlighterCore } from './code-loader.js';
import { loadShikiHighlighter } from './code-loader.js';
import { __setShikiHighlighterCoreLoaderForTesting } from './shiki-types.js';
import { readScrollbarColor, readScrollbarWidth } from '../../../../test/scrollbar-reporting.js';
import { __setShikiModuleLoaderForTesting } from '../../../internal/shiki/full.js';
import { registerCodeGrammar, unregisterCodeGrammar } from './code-grammar-registry.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';

type Internals = {
  highlighter?: ShikiHighlighter | null;
  highlightedHtml: string | null;
  shikiReady: boolean;
  syncHighlight(): void;
};

function internalsOf(el: LyraCodeBlock): Internals {
  return el as unknown as Internals;
}

const jsSample = "const x = 1;";

it("defaults to no language/filename, collapsible=false, collapsed=false, withoutCopyButton=false, no max-height", async () => {
  const el = (await fixture(
    html`<lr-code-block></lr-code-block>`
  )) as LyraCodeBlock;
  expect(el.code).to.equal("");
  expect(el.language).to.equal("");
  expect(el.filename).to.equal("");
  expect(el.collapsible).to.be.false;
  expect(el.collapsed).to.be.false;
  expect(el.withoutCopyButton).to.be.false;
  expect(el.maxHeight).to.equal("");
  expect(el.lineNumbers).to.be.false;
});

it("reads the theme-level scrollbar hook on the body scrollport, defaulting to auto", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-theme-scrollbar-width: thin; --lr-theme-scrollbar-gutter: stable; --lr-theme-scrollbar-color: rgb(255, 0, 0) rgb(0, 0, 255)">
      <lr-code-block></lr-code-block>
    </div>
  `);
  const el = wrapper.querySelector("lr-code-block") as LyraCodeBlock;
  await el.updateComplete;
  const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  const computed = getComputedStyle(body);
  expect(readScrollbarWidth(body, '[part="body"]')).to.equal("thin");
  expect(readScrollbarColor(body) ?? "unsupported").to.be.oneOf(["rgb(255, 0, 0) rgb(0, 0, 255)", "unsupported"]);
  expect(readScrollbarColor(body) === null).to.equal(!CSS.supports("scrollbar-color", "red blue"));
  expect(computed.scrollbarGutter).to.equal("stable");
});

it("reflects without-copy-button and hides the copy control", async () => {
  const el = (await fixture(
    html`<lr-code-block .code=${jsSample}></lr-code-block>`
  )) as LyraCodeBlock;
  expect(el.hasAttribute("without-copy-button")).to.be.false;
  expect(el.shadowRoot!.querySelectorAll('[part~="copy-button"]')).to.have.lengthOf(1);

  el.withoutCopyButton = true;
  await el.updateComplete;
  expect(el.hasAttribute("without-copy-button")).to.be.true;
  expect(el.shadowRoot!.querySelectorAll('[part~="copy-button"]')).to.have.lengthOf(0);

  el.removeAttribute("without-copy-button");
  await el.updateComplete;
  expect(el.withoutCopyButton).to.be.false;
  expect(el.shadowRoot!.querySelectorAll('[part~="copy-button"]')).to.have.lengthOf(1);
});

it("renders optional line numbers for plain code without changing the copied source", async () => {
  const el = (await fixture(
    html`<lr-code-block
      line-numbers
      .code=${"first\nsecond\nthird"}
    ></lr-code-block>`
  )) as LyraCodeBlock;
  expect(el.lineNumbers).to.be.true;
  expect(
    el.shadowRoot!.querySelectorAll('[part="pre"] .line')
  ).to.have.lengthOf(3);
  expect(
    [...el.shadowRoot!.querySelectorAll(".line-source")]
      .map((line) => line.textContent)
      .join("\n")
  ).to.equal("first\nsecond\nthird");
});

it("preserves every ordinary multiline source character when line numbers are off", async () => {
  const source = "first\n\nthird\n";
  const el = (await fixture(
    html`<lr-code-block without-copy-button .code=${source}></lr-code-block>`
  )) as LyraCodeBlock;
  const code = el.shadowRoot!.querySelector('[part="code"]')!;
  expect(code.textContent).to.equal(source);
  expect(code.querySelectorAll(".line-source")).to.have.lengthOf(4);
});

it("renders plain <pre><code> immediately, HTML-escaped, when language is unset — no skeleton, no shiki wait", async () => {
  const el = (await fixture(
    html`<lr-code-block .code=${"<script>alert(1)</script>"}></lr-code-block>`
  )) as LyraCodeBlock;
  expect(el.shadowRoot!.querySelector("lr-skeleton") == null).to.be.true;
  const pre = el.shadowRoot!.querySelector('[part="pre"]');
  const code = el.shadowRoot!.querySelector('[part="code"]');
  expect(pre != null).to.equal(true);
  expect(code != null).to.equal(true);
  // Lit's normal text binding escapes this -- no raw <script> tag should
  // ever land in the rendered DOM.
  expect(code!.querySelector("script") == null).to.equal(true);
  expect(code!.textContent).to.equal("<script>alert(1)</script>");
});

it("extends the plain-code background paint box across a long line's full horizontal scroll width", async () => {
  const longLine = `wget https://example.test/${"unbroken-path-segment-".repeat(
    30
  )}`;
  const el = (await fixture(
    html`<lr-code-block
      style="inline-size: 22rem"
      .code=${longLine}
    ></lr-code-block>`
  )) as LyraCodeBlock;
  const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  const pre = el.shadowRoot!.querySelector('[part="pre"]') as HTMLElement;

  expect(body.scrollWidth).to.be.greaterThan(body.clientWidth);
  expect(pre.scrollWidth).to.be.greaterThan(body.clientWidth);
  expect(
    pre.offsetWidth,
    "the painted pre box must cover all of its scrollable content"
  ).to.be.at.least(pre.scrollWidth);

  body.scrollLeft = body.scrollWidth;
  expect(body.scrollLeft).to.be.greaterThan(0);
  expect(getComputedStyle(pre).backgroundColor).to.not.equal(
    "rgba(0, 0, 0, 0)"
  );
});

it("extends the shiki-themed background paint box across a long line's full horizontal scroll width", async () => {
  const longValue = `{"url":"https://example.test/${"unbroken-path-segment-".repeat(
    30
  )}"}`;
  const el = (await fixture(html`
    <lr-code-block
      style="inline-size: 22rem"
      language="json"
      .languages=${{ json: jsonGrammar }}
      .code=${longValue}
    ></lr-code-block>
  `)) as LyraCodeBlock;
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
});

it("shows filename and language as visible header text when set", async () => {
  const el = (await fixture(
    html`<lr-code-block
      filename="app.ts"
      language="typescript"
      .code=${jsSample}
    ></lr-code-block>`
  )) as LyraCodeBlock;
  expect(
    el.shadowRoot!.querySelector('[part="filename"]')!.textContent!.trim()
  ).to.equal("app.ts");
  expect(
    el.shadowRoot!.querySelector('[part="language"]')!.textContent!.trim()
  ).to.equal("typescript");
});

it("retints the language badge from --lr-code-block-language-bg/-color", async () => {
  const el = (await fixture(
    html`<lr-code-block
      language="typescript"
      style="--lr-code-block-language-bg: rgb(1, 2, 3); --lr-code-block-language-color: rgb(4, 5, 6);"
      .code=${jsSample}
    ></lr-code-block>`
  )) as LyraCodeBlock;
  const badge = el.shadowRoot!.querySelector('[part="language"]') as HTMLElement;
  const computed = getComputedStyle(badge);
  expect(computed.backgroundColor).to.equal("rgb(1, 2, 3)");
  expect(computed.color).to.equal("rgb(4, 5, 6)");
});

it("renders no header at all when there is nothing to put in it", async () => {
  const el = (await fixture(
    html`<lr-code-block without-copy-button .code=${jsSample}></lr-code-block>`
  )) as LyraCodeBlock;
  expect(el.shadowRoot!.querySelector('[part="header"]') == null).to.be.true;
});

it("gives compact header controls the shared minimum hit area", async () => {
  const el = (await fixture(
    html`<lr-code-block collapsible .code=${jsSample}></lr-code-block>`
  )) as LyraCodeBlock;
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement;
  const copy = el.shadowRoot!.querySelector(
    '[part~="copy-button"]'
  ) as HTMLElement;

  // The copy control is a composed <lr-icon-button>; the floor lives on its native control, one
  // shadow boundary deeper.
  const copyControl = copy.shadowRoot!.querySelector('[part~="button"]') as HTMLElement;

  expect(getComputedStyle(toggle).minInlineSize).to.equal("36px");
  expect(getComputedStyle(toggle).minBlockSize).to.equal("36px");
  expect(getComputedStyle(copyControl).minInlineSize).to.equal("36px");
  expect(getComputedStyle(copyControl).minBlockSize).to.equal("36px");
});

it('inherits live host font size into the collapse toggle and its 1em glyph', async () => {
  const el = (await fixture(
    html`<lr-code-block
      collapsible
      style="font: 20px/1 monospace"
      .code=${jsSample}
    ></lr-code-block>`
  )) as LyraCodeBlock;
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement;
  const glyph = toggle.querySelector<SVGElement>('svg')!;

  expect(getComputedStyle(toggle).fontSize).to.equal('20px');
  expect(getComputedStyle(glyph).width).to.equal('20px');
  expect(getComputedStyle(glyph).height).to.equal('20px');
});

it("applies max-height as a CSS custom property on the body", async () => {
  const el = (await fixture(
    html`<lr-code-block max-height="10rem" .code=${jsSample}></lr-code-block>`
  )) as LyraCodeBlock;
  const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  expect(
    body.style.getPropertyValue("--lr-code-block-max-height").trim()
  ).to.equal("10rem");
});

it("honors an inherited max-height hook without the max-height attribute", async () => {
  const wrapper = (await fixture(html`
    <div style="--lr-code-block-max-height: 41px">
      <lr-code-block without-copy-button .code=${"a\nb\nc\nd"}></lr-code-block>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-code-block") as LyraCodeBlock;
  const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  expect(el.hasAttribute("max-height")).to.be.false;
  expect(getComputedStyle(body).maxBlockSize).to.equal("41px");
});

it("rejects a max-height that would inject extra declarations onto the body", async () => {
  const el = (await fixture(html`
    <lr-code-block
      code="const x = 1;"
      max-height="1px;background-image:url(https://example.test/b.png)"
    ></lr-code-block>
  `)) as LyraCodeBlock;
  await el.updateComplete;
  const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  expect(
    getComputedStyle(body).backgroundImage,
    "no injected paint server"
  ).to.equal("none");
  expect(
    body.style.getPropertyValue("--lr-code-block-max-height").trim()
  ).to.equal("");

  el.setAttribute("max-height", "20rem");
  await el.updateComplete;
  const after = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  expect(
    after.style.getPropertyValue("--lr-code-block-max-height").trim()
  ).to.equal("20rem");
});

it("does not write highlighted state from the fine-grained languages load once the element has disconnected", async () => {
  let resolveCore!: (value: ShikiHighlighterCore | null) => void;
  const pending = new Promise<ShikiHighlighterCore | null>((resolve) => {
    resolveCore = resolve;
  });
  __setShikiHighlighterCoreLoaderForTesting(() => pending);
  const el = document.createElement("lr-code-block") as LyraCodeBlock;
  el.language = "json";
  el.languages = { json: jsonGrammar };
  el.code = '{"a":1}';
  try {
    // Connect and tear down inside one synchronous tick: Lit's first update cycle still runs
    // afterwards (that is what calls syncHighlight() via willUpdate()), so the load it starts
    // has to guard on isConnected itself -- the highlightToken staleness counter never moves.
    document.body.append(el);
    el.remove();
    await el.updateComplete;

    resolveCore({
      codeToHtml: () => '<pre class="shiki"><code>FAKE</code></pre>',
    } as unknown as ShikiHighlighterCore);
    await aTimeout(0);
    await el.updateComplete;

    expect(
      internalsOf(el).highlightedHtml,
      "must not be written on a disconnected instance"
    ).to.equal(null);
  } finally {
    el.remove();
    __setShikiHighlighterCoreLoaderForTesting(undefined);
  }
});

it("re-arms fine-grained highlighting when a pending instance reconnects", async () => {
  let resolveCore!: (value: ShikiHighlighterCore | null) => void;
  const pending = new Promise<ShikiHighlighterCore | null>((resolve) => {
    resolveCore = resolve;
  });
  __setShikiHighlighterCoreLoaderForTesting(() => pending);
  const el = document.createElement("lr-code-block") as LyraCodeBlock;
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
    } as unknown as ShikiHighlighterCore);
    await waitUntil(() => el.shadowRoot!.querySelector(".shiki") !== null);
    expect(el.shadowRoot!.textContent).to.contain("reconnected");
  } finally {
    el.remove();
    __setShikiHighlighterCoreLoaderForTesting(undefined);
  }
});

it("does not write highlighted state from the default per-language load once the element has disconnected", async () => {
  const el = (await fixture(
    html`<lr-code-block language="json" .code=${'{"a":1}'}></lr-code-block>`
  )) as LyraCodeBlock;
  let finishGrammarLoad!: () => void;
  const fakeHighlighter = {
    getLoadedLanguages: () => [],
    loadLanguage: () =>
      new Promise<void>((resolve) => {
        finishGrammarLoad = resolve;
      }),
    codeToHtml: () => '<pre class="shiki"><code>FAKE</code></pre>',
  } as unknown as ShikiHighlighter;

  internalsOf(el).highlighter = fakeHighlighter;
  internalsOf(el).highlightedHtml = null;
  // Grammar not loaded yet, so this takes syncHighlight()'s loadShikiLanguage() branch.
  internalsOf(el).syncHighlight();
  el.remove();
  finishGrammarLoad();
  await aTimeout(0);
  await el.updateComplete;

  expect(
    internalsOf(el).highlightedHtml,
    "must not be written on a disconnected instance"
  ).to.equal(null);
});

describe("lr-code-block under a right-to-left document", () => {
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
      <lr-code-block language="c++" filename=${filename} ?line-numbers=${lineNumbers} .code=${code}></lr-code-block>
    </div>`);
    const el = host.querySelector("lr-code-block") as HTMLElement & { updateComplete: Promise<boolean> };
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

for (const [offset, expected] of [['0px', '-3px'], ['5px', '-8px'], ['-5px', '-3px']]) {
  it(`keeps the clipped focus ring inward with authored offset ${offset}`, async () => {
    const el = await fixture<LyraCodeBlock>(html`
      <lr-code-block data-lr-theme-scope .code=${'const synthetic = 1;'} style=${`--lr-focus-ring-width: 3px; --lr-focus-ring-offset: ${offset}`}></lr-code-block>
    `);
    for (const part of ['body']) {
      const target = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      await focusByKeyboard(target);
      expect(el.shadowRoot!.activeElement === target).to.equal(true);
      const computed = getComputedStyle(target);
      expect(computed.outlineStyle).to.equal('solid');
      expect(computed.outlineWidth).to.equal('3px');
      expect(computed.outlineOffset).to.equal(expected);
    }
  });
}

it('keeps the first line-gutter focus ring inside the scrolling body with no code padding', async () => {
  const el = await fixture<LyraCodeBlock>(html`
    <lr-code-block code=${'a\nb'} line-numbers activatable-lines data-lr-theme-scope style="--lr-code-block-padding: 0; --lr-theme-focus-ring-width: 5px"></lr-code-block>
  `);
  await el.updateComplete;
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  const gutter = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="line-button"]')!;
  await focusByKeyboard(gutter);
  expectOutlineInsideClip(gutter, body);
});

it("paints the disclosure glyph from --lr-code-block-toggle-color at rest", async () => {
  const el = (await fixture(
    html`<lr-code-block collapsible .code=${jsSample} style="--lr-code-block-toggle-color: rgb(1, 2, 3)"></lr-code-block>`
  )) as LyraCodeBlock;
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement;
  expect(getComputedStyle(toggle).color).to.equal("rgb(1, 2, 3)");
});

it("clears error state when languageLoaders supplies a loader for a previously unavailable language", async function () {
  // The missing-language verdict needs the default highlighter, and root-level tests run before the
  // describe blocks that wait out its cold load. Wait for that shared load first, on the same
  // generous budget as the other cold peer loads, so the waits below time only this element.
  this.timeout(120_000);
  await loadShikiHighlighter();
  const el = await fixture<LyraCodeBlock>(html`<lr-code-block language="custom-missing-lang" code='{"ok":1}'></lr-code-block>`);
  await waitUntil(() => el.matches(':state(error)'), 'initial missing language enters error state', {
    timeout: 15_000,
  });
  let resolveLoader!: (grammar: unknown) => void;
  const pendingLoader = new Promise((resolve) => {
    resolveLoader = resolve;
  });
  el.languageLoaders = { 'custom-missing-lang': () => pendingLoader as Promise<never> };
  await el.updateComplete;
  expect(el.matches(':state(error)')).to.equal(false);
  expect(el.matches(':state(loading)')).to.equal(true);
  resolveLoader(jsonGrammar);
  await waitUntil(() => el.matches(':state(highlighted)'), 'lazy loader resolves and highlights', {
    timeout: 15_000,
  });
});

it("does not resolve Object.prototype methods from an empty languages map as pre-supplied grammars", async () => {
  const el = await fixture<LyraCodeBlock>(html`<lr-code-block language="constructor" .languages=${{}} code="x"></lr-code-block>`);
  expect((el as unknown as { hasPreSuppliedGrammar(): boolean }).hasPreSuppliedGrammar()).to.equal(false);
});

describe('light-DOM mutation isolation', () => {
  it('skips re-renders and re-tokenization for named-slot and fallback light-DOM mutations while code is non-empty, then re-reads light DOM when code clears', async () => {
    const el = await fixture<LyraCodeBlock>(html`
      <lr-code-block
        language="json"
        .languages=${{ json: jsonGrammar }}
        .code=${'{"active":1}'}
      ><button slot="header-actions" id="run-btn">Run</button>{"fallback":1}</lr-code-block>
    `);
    await waitUntil(() => el.shadowRoot!.querySelector('.shiki') !== null, 'initial highlight', { timeout: 10_000 });
    await aTimeout(0);
    await el.updateComplete;

    type Spyable = {
      render(): ReturnType<LyraCodeBlock['render']>;
      tokenize(hl: ShikiHighlighter, lang: string): string | null;
    };
    const target = el as unknown as Spyable;
    const originalRender = target.render;
    const originalTokenize = target.tokenize;
    let renderCalls = 0;
    let tokenizeCalls = 0;
    target.render = () => {
      renderCalls += 1;
      return originalRender.call(target);
    };
    target.tokenize = (hl: ShikiHighlighter, lang: string) => {
      tokenizeCalls += 1;
      return originalTokenize.call(target, hl, lang);
    };
    try {
      const actionButton = el.querySelector<HTMLButtonElement>('#run-btn')!;
      actionButton.textContent = 'Running';
      (actionButton.firstChild as Text).data = 'Done';

      const fallbackText = Array.from(el.childNodes).find(
        (node): node is Text => node.nodeType === Node.TEXT_NODE,
      )!;
      fallbackText.data = '{"fallback":2}';
      el.append(document.createTextNode(' '));

      await aTimeout(0);
      await el.updateComplete;
      expect(renderCalls, 'no re-render while code prop owns source').to.equal(0);
      expect(tokenizeCalls, 'no re-tokenization while code prop owns source').to.equal(0);

      // Clearing code re-reads the updated light-DOM source and re-tokenizes it.
      el.code = '';
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="code"]')?.textContent?.includes('"fallback":2') === true,
        'updated light-DOM fallback rendered after clearing code',
      );
      expect(tokenizeCalls).to.be.greaterThan(0);

      // In light-DOM mode (code === ''), mutating a named-slot child still skips re-render and tokenization.
      await aTimeout(0);
      renderCalls = 0;
      tokenizeCalls = 0;
      actionButton.textContent = 'Again';
      await aTimeout(0);
      await el.updateComplete;
      expect(renderCalls, 'no re-render for named-slot text mutation in light-DOM mode').to.equal(0);
      expect(tokenizeCalls, 'no re-tokenization for named-slot text mutation in light-DOM mode').to.equal(0);
    } finally {
      delete (target as unknown as Record<string, unknown>)['render'];
      delete (target as unknown as Record<string, unknown>)['tokenize'];
    }
  });
});

describe('default highlighter failure caching and teardown recovery', () => {
  it('avoids re-invoking a failed loader on code edits or registry removal, and retries after full disconnect', async () => {
    expectDevWarning('lyra-code-block-shiki-unavailable');
    let loaderCalls = 0;
    let shouldFail = true;
    const mockHighlighter: ShikiHighlighter = {
      codeToHtml: () =>
        '<pre class="shiki" part="pre"><code part="code"><span class="line" data-line="1"><span class="line-source">ok</span></span></code></pre>',
      getLoadedLanguages: () => ['zz-retry-lang'],
      loadLanguage: async () => undefined,
    };
    __setShikiModuleLoaderForTesting(async () => {
      loaderCalls += 1;
      if (shouldFail) throw new Error('shiki unavailable');
      return { createHighlighter: async () => mockHighlighter };
    });
    const container = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement('lr-code-block') as LyraCodeBlock;
    el.language = 'zz-retry-lang';
    el.code = '{"step":1}';
    try {
      container.append(el);
      await waitUntil(() => el.matches(':state(error)'), 'initial failure reaches error state');
      expect(loaderCalls).to.equal(1);

      // Subsequent code edits and map updates must not re-invoke the failed loader.
      el.code = '{"step":2}';
      await el.updateComplete;
      el.code = '{"step":3}';
      await el.updateComplete;
      el.languages = {};
      el.languageLoaders = {};
      await el.updateComplete;
      await aTimeout(0);
      expect(loaderCalls).to.equal(1);
      expect(el.matches(':state(error)')).to.equal(true);

      // Registering then unregistering a grammar must return directly to :state(error) without
      // :state(loading) flicker or re-invoking the failed default loader.
      registerCodeGrammar('zz-retry-lang', jsonGrammar);
      await waitUntil(() => el.matches(':state(highlighted)'), 'registered grammar highlights', { timeout: 10_000 });
      expect(loaderCalls).to.equal(1);

      unregisterCodeGrammar('zz-retry-lang');
      await el.updateComplete;
      expect(el.matches(':state(loading)')).to.equal(false);
      expect(el.matches(':state(error)')).to.equal(true);
      expect(loaderCalls).to.equal(1);

      // A full disconnect past deferred teardown clears the cached null so reconnect retries once.
      shouldFail = false;
      el.remove();
      await aTimeout(0);
      container.append(el);
      await waitUntil(() => el.matches(':state(highlighted)'), 'reconnect retries and highlights');
      expect(loaderCalls).to.equal(2);
    } finally {
      unregisterCodeGrammar('zz-retry-lang');
      el.remove();
      __setShikiModuleLoaderForTesting(undefined);
    }
  });

  it('keeps a failed default load cached across language switches until reconnect', async () => {
    expectDevWarning('lyra-code-block-shiki-unavailable');
    let loaderCalls = 0;
    __setShikiModuleLoaderForTesting(async () => {
      loaderCalls += 1;
      throw new Error('shiki unavailable');
    });
    const container = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement('lr-code-block') as LyraCodeBlock;
    el.language = 'zz-switch-lang';
    el.code = 'x = 1';
    try {
      container.append(el);
      await waitUntil(() => el.matches(':state(error)'), 'initial failure reaches error state');
      expect(loaderCalls).to.equal(1);

      let sawLoading = false;
      el.language = 'zz-other-lang';
      if (el.matches(':state(loading)')) sawLoading = true;
      await el.updateComplete;
      if (el.matches(':state(loading)')) sawLoading = true;
      await aTimeout(0);
      if (el.matches(':state(loading)')) sawLoading = true;
      await el.updateComplete;
      expect(sawLoading).to.equal(false);
      expect(loaderCalls).to.equal(1);
      expect(el.matches(':state(error)')).to.equal(true);
    } finally {
      el.remove();
      __setShikiModuleLoaderForTesting(undefined);
    }
  });

  it('re-highlights a successfully loaded default highlighter on language change', async () => {
    let loaderCalls = 0;
    const requested: string[] = [];
    const mockHighlighter: ShikiHighlighter = {
      codeToHtml: (_code: string, options: { lang: string }) => {
        requested.push(options.lang);
        return `<pre class="shiki" part="pre"><code part="code"><span class="line" data-line="1"><span class="line-source">${options.lang}</span></span></code></pre>`;
      },
      getLoadedLanguages: () => ['zz-ok-a', 'zz-ok-b'],
      loadLanguage: async () => undefined,
    } as unknown as ShikiHighlighter;
    __setShikiModuleLoaderForTesting(async () => {
      loaderCalls += 1;
      return { createHighlighter: async () => mockHighlighter };
    });
    const container = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement('lr-code-block') as LyraCodeBlock;
    el.language = 'zz-ok-a';
    el.code = 'x = 1';
    try {
      container.append(el);
      await waitUntil(() => el.matches(':state(highlighted)') && requested.includes('zz-ok-a'), 'first language highlights');
      el.language = 'zz-ok-b';
      await waitUntil(() => el.matches(':state(highlighted)') && requested.includes('zz-ok-b'), 'second language highlights');
      expect(loaderCalls).to.equal(1);
    } finally {
      el.remove();
      __setShikiModuleLoaderForTesting(undefined);
    }
  });
});
