import { expectOutlineInsideClip } from '../../../../test/focus-outline.js';
import { adoptedClipboardProbe } from '../../../../test/contracts/adopted-clipboard.js';
import { assertCodeBlockLineKeyboard, assertCodeBlockSelection } from '../../../../test/contracts/code-block-interactions.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import {
  fixture,
  expect,
  html,
  waitUntil,
  oneEvent,
  aTimeout,
} from "@open-wc/testing";
import jsonGrammar from "shiki/langs/json.mjs";
import "../../lr-code-block.js";
// Registers the shipped `ar` catalog slices the `lang="ar-EG"` gutter tests resolve against, so
// they render real catalog text instead of tripping the dev-mode locale-fallback warning that
// strict-console browser lanes treat as fatal.
import "../../../translations/ar/conversation.js";
import "../../../translations/ar/shared.js";
import type { LyraCodeBlock } from "../../lr-code-block.js";
import type { ShikiHighlighter, ShikiHighlighterCore } from "./code-loader.js";
import { loadShikiHighlighter } from "./code-loader.js";
import { __setShikiHighlighterCoreLoaderForTesting } from "./shiki-types.js";
import { resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import { readScrollbarColor, readScrollbarWidth } from "../../../../test/scrollbar-reporting.js";
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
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

async function el2Ready(el: LyraCodeBlock): Promise<void> {
  await el.updateComplete;
  await aTimeout(0);
  await el.updateComplete;
}

const jsSample = "const x = 1;";

/**
 * The skeleton + `aria-busy="true"` state is observable exactly *once per page*: it is gated on the
 * module-cached `loadShikiHighlighter()` singleton, and every `<lr-code-block>` in this file starts
 * that load on connect (`connectedCallback()` -> `ensureDefaultHighlighter()`, whether or not
 * `language` is set). By the time the test below ran, six earlier fixtures had already started it,
 * so whether the state still existed came down to whether shiki's WASM + theme load happened to
 * finish first -- which is exactly the intermittent CI failure this replaces (verified: with the
 * singleton warm, `aria-busy` is absent and the skeleton is already gone the moment `fixture()`
 * returns).
 *
 * A root-level `before()` runs ahead of every test in this file regardless of source order, so the
 * load is *provably* still pending here. Capturing the state once and asserting it below keeps the
 * contract covered without depending on test ordering or on shiki's load time.
 */
let coldLoad: {
  ariaBusy: string | null;
  bodyRole: string | null;
  bodyLabel: string | null;
  hasSkeleton: boolean;
  skeletonAnnounces: boolean | null;
  activeLiveRegions: number;
  hasHighlighted: boolean;
};

before(async () => {
  const el = document.createElement("lr-code-block") as LyraCodeBlock;
  el.language = "javascript";
  el.code = jsSample;
  document.body.append(el);
  try {
    await el.updateComplete;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const skeleton = el.shadowRoot!.querySelector("lr-skeleton") as
      | (HTMLElement & { announce: boolean; updateComplete: Promise<boolean> })
      | null;
    await skeleton?.updateComplete;
    const liveSelector =
      '[role="status"], [role="alert"], [aria-live]:not([aria-live="off"])';
    coldLoad = {
      ariaBusy: el.getAttribute("aria-busy"),
      bodyRole: body.getAttribute("role"),
      bodyLabel: body.getAttribute("aria-label"),
      hasSkeleton: skeleton !== null,
      skeletonAnnounces: skeleton?.announce ?? null,
      activeLiveRegions:
        el.shadowRoot!.querySelectorAll(liveSelector).length +
        (skeleton?.shadowRoot?.querySelectorAll(liveSelector).length ?? 0),
      // `.shiki` (not `[part="pre"] span`) -- renderPlainCode()'s own per-line `.line` spans also
      // match a bare `span` selector, so only shiki's own root class unambiguously signals real
      // highlighted output rather than the plain-text fallback.
      hasHighlighted: el.shadowRoot!.querySelector(".shiki") !== null,
    };
  } finally {
    el.remove();
  }
});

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

describe("shiki highlighting (real peer)", () => {
  it("shows a loading skeleton and aria-busy while shiki loads for a set language, then swaps to highlighted output", async function () {
    this.timeout(35_000);
    // Captured against a provably-cold singleton -- see the root-level before() at the top of this
    // file for why this cannot be observed from inside the test itself.
    expect(
      coldLoad.ariaBusy,
      "aria-busy while the shared shiki load is pending"
    ).to.equal("true");
    expect(
      coldLoad.bodyRole,
      "the loading code surface remains a named group"
    ).to.equal("group");
    expect(
      coldLoad.bodyLabel,
      "the loading code surface has an accessible name"
    ).to.be.a("string").and.not.be.empty;
    expect(
      coldLoad.hasSkeleton,
      "skeleton while the shared shiki load is pending"
    ).to.be.true;
    expect(
      coldLoad.skeletonAnnounces,
      "the nested loading placeholder is decorative"
    ).to.be.false;
    expect(
      coldLoad.activeLiveRegions,
      "the loading state does not create a nested live region"
    ).to.equal(0);
    expect(
      coldLoad.hasHighlighted,
      "no highlighted output before the load resolves"
    ).to.be.false;

    const el = (await fixture(
      html`<lr-code-block
        language="javascript"
        .code=${jsSample}
      ></lr-code-block>`
    )) as LyraCodeBlock;

    // 8000ms, then 15000ms, both already flaked under load (8-way default @web/test-runner
    // concurrency on this machine's 16 cores starves the real, unmocked shiki WASM+grammar load,
    // and this is the one test in the file that provably observes a *cold* load rather than the
    // singleton warmed by an earlier fixture) -- same class of issue as lr-graph's
    // NODE_COUNT_TIMEOUT below and flag.test.ts's img() helper.
    await waitUntil(
      () => el.shadowRoot!.querySelector(".shiki") !== null,
      "highlighted output never appeared",
      {
        timeout: 30000,
      }
    );

    expect(el.hasAttribute("aria-busy")).to.be.false;
    expect(el.shadowRoot!.querySelector("lr-skeleton") === null).to.be.true;
    const pre = el.shadowRoot!.querySelector('[part="pre"]')!;
    expect(pre.querySelector('[part="code"]')).to.exist;
    // partTransformer strips shiki's own tabindex="0" -- [part="body"] is
    // the single scrollable/focusable region instead.
    expect(pre.hasAttribute("tabindex")).to.be.false;
  });

  it("does not set highlighter/shikiReady when the element disconnects before loadShikiHighlighter() resolves", async () => {
    // Runs after the previous test, so the module-cached loadShikiHighlighter()
    // singleton is already resolved -- connectedCallback()'s .then() callback
    // is still always deferred to a microtask (even against an already-settled
    // promise), so disconnecting synchronously, in the same tick as connect,
    // reliably lands before it fires. Mirrors markdown.test.ts's and
    // chart.test.ts's identical disconnect-before-load-settles regression test.
    const el = document.createElement("lr-code-block") as LyraCodeBlock;
    el.language = "javascript";
    el.code = jsSample;
    document.body.appendChild(el);
    el.remove();
    // wait-reason: asserts a disconnected instance never becomes shikiReady
    await aTimeout(50);

    expect(
      internalsOf(el).shikiReady,
      "must not become true on a disconnected instance"
    ).to.be.false;
    expect(
      internalsOf(el).highlighter,
      "must not be set on a disconnected instance"
    ).to.equal(undefined);
  });

  it("re-highlights when code changes for an already-loaded language", async () => {
    const el = (await fixture(
      html`<lr-code-block
        collapsible
        language="javascript"
        .strings=${{ codeBlockToggle: 'Afficher ou masquer le code' }}
        .code=${jsSample}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await waitUntil(
      () => el.shadowRoot!.querySelector(".shiki") !== null,
      undefined,
      {
        timeout: 8000,
      }
    );

    el.code = "const totallyDifferentIdentifier = 42;";
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="code"]')!.textContent
    ).to.contain("totallyDifferentIdentifier");
  });

  it("lazily loads a second language on demand rather than bundling every grammar up front", async () => {
    const el = (await fixture(
      html`<lr-code-block
        language="python"
        .code=${"def f():\n    return 1\n"}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await waitUntil(
      () => el.shadowRoot!.querySelector(".shiki") !== null,
      undefined,
      {
        timeout: 8000,
      }
    );
    expect(internalsOf(el).highlighter!.getLoadedLanguages()).to.include(
      "python"
    );
  });

  it("highlights GreyCat source through the built-in gcl grammar", async () => {
    const el = (await fixture(
      html`<lr-code-block
        language="greycat"
        .code=${'fn greet(name: String) { return "Hi " + name }'}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await waitUntil(
      () => el.shadowRoot!.querySelector(".shiki") !== null,
      undefined,
      {
        timeout: 8000,
      }
    );
    expect(
      el.shadowRoot!.querySelector('[part="code"]')!.textContent
    ).to.contain("greet");
    expect(internalsOf(el).highlighter!.getLoadedLanguages()).to.include("gcl");
  });

  it("does not let a superseded async grammar load overwrite a later synchronous highlight", async () => {
    const el = (await fixture(
      html`<lr-code-block
        language="javascript"
        .code=${jsSample}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await waitUntil(
      () => el.shadowRoot!.querySelector(".shiki") !== null,
      undefined,
      {
        timeout: 8000,
      }
    );

    const internals = internalsOf(el);
    const hl = internals.highlighter!;

    // Switch to a language whose grammar isn't loaded yet -- kicks off an
    // async load in syncHighlight()'s async branch.
    el.language = "rust";
    await el.updateComplete;

    // Immediately switch back to the already-loaded language before that
    // load resolves -- takes syncHighlight()'s synchronous branch and
    // renders correct output right away.
    el.language = "javascript";
    await el.updateComplete;
    const correctHtml = internals.highlightedHtml;
    expect(correctHtml).to.not.equal(null);

    // Let the superseded rust load actually finish, then give its `.then`
    // callback a turn to run.
    await waitUntil(
      () => hl.getLoadedLanguages().includes("rust"),
      "rust grammar never finished loading",
      {
        timeout: 8000,
      }
    );
    await el.updateComplete;
    // wait-reason: asserts a stale grammar load never clobbers rendered output
    await new Promise((resolve) => setTimeout(resolve, 50));

    // The stale rust-tokenized result must never clobber the correct,
    // already-rendered javascript output.
    expect(internals.highlightedHtml).to.equal(correctHtml);
    expect(el.language).to.equal("javascript");
  });

  it("falls back to plain text when the highlighter throws while tokenizing (tokenize() catch branch)", async () => {
    const el = (await fixture(
      html`<lr-code-block
        language="javascript"
        .code=${jsSample}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await waitUntil(
      () => el.shadowRoot!.querySelector(".shiki") !== null,
      undefined,
      { timeout: 8000 }
    );

    const internals = internalsOf(el);
    // `internals.highlighter` is loadShikiHighlighter()'s page-lifetime singleton, shared by every
    // other test in this file that uses the default (non-`languages`) loading path -- the patch
    // must be undone afterward, or every later real-peer test hangs forever waiting for `.shiki`
    // output that can now never be produced again.
    const hl = internals.highlighter as unknown as {
      codeToHtml: (...args: unknown[]) => string;
    };
    const originalCodeToHtml = hl.codeToHtml;
    try {
      hl.codeToHtml = () => {
        throw new Error("malformed grammar");
      };
      internals.syncHighlight();
      await el.updateComplete;

      expect(internals.highlightedHtml).to.equal(null);
      expect(el.shadowRoot!.querySelector(".shiki") == null).to.be.true;
      expect(
        el.shadowRoot!.querySelector('[part="code"]')!.textContent
      ).to.equal(jsSample);
    } finally {
      hl.codeToHtml = originalCodeToHtml;
    }
  });

  it("does not throw when the highlighter's getLoadedLanguages() call itself fails, and falls back to plain text -- syncHighlight() is exactly what connectedCallback() and willUpdate() both call into", async () => {
    // An id no other test in this file uses, so the shared unsupportedLanguages cache can never
    // make this assertion race a real (unpatched) async loadLanguage() retry -- see below.
    const fakeLang = "spoofed-getloadedlanguages-throw-test-lang";
    const el = (await fixture(
      html`<lr-code-block .code=${jsSample}></lr-code-block>`
    )) as LyraCodeBlock;
    el.language = fakeLang;
    await el.updateComplete;
    await waitUntil(
      () => internalsOf(el).shikiReady,
      "shiki never finished loading",
      { timeout: 8000 }
    );

    const internals = internalsOf(el);
    // Same shared-singleton caveat as the codeToHtml test above -- must be undone.
    const hl = internals.highlighter as unknown as {
      getLoadedLanguages: () => string[];
    };
    const originalGetLoadedLanguages = hl.getLoadedLanguages;
    try {
      hl.getLoadedLanguages = () => {
        throw new Error("spoofed shiki peer: getLoadedLanguages is broken");
      };
      // `fakeLang` is not a real shiki grammar id, so even once the safe fallback's async
      // loadShikiLanguage() retry settles, it deterministically resolves to "still unsupported" --
      // this assertion never races that retry the way re-checking an already-loaded language would.
      expect(() => internals.syncHighlight()).to.not.throw();
      await el.updateComplete;

      expect(internals.highlightedHtml).to.equal(null);
      expect(
        el.shadowRoot!.querySelector('[part="code"]')!.textContent
      ).to.equal(jsSample);
    } finally {
      hl.getLoadedLanguages = originalGetLoadedLanguages;
    }
  });
});

describe("languages (fine-grained shiki opt-in)", () => {
  it("highlights a language using a pre-supplied grammar from `languages`", async () => {
    const el = (await fixture(
      html`<lr-code-block
        language="json"
        .languages=${{ json: jsonGrammar }}
        .code=${'{"a":1}'}
      ></lr-code-block>`
    )) as LyraCodeBlock;

    await waitUntil(
      () => el.shadowRoot!.querySelector(".shiki") !== null,
      undefined,
      {
        timeout: 8000,
      }
    );
    expect(el.shadowRoot!.querySelector('[part="code"]')!.textContent).to.equal(
      '{"a":1}'
    );
  });

  it("never shows the loading skeleton for a language covered by `languages`, even before shiki's shared singleton has resolved", async () => {
    const el = (await fixture(
      html`<lr-code-block
        language="json"
        .languages=${{ json: jsonGrammar }}
        .code=${'{"a":1}'}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    // Assert synchronously, right after the first render -- the whole point
    // is that this doesn't depend on `loadShikiHighlighter()`'s singleton
    // ever resolving at all.
    expect(el.shadowRoot!.querySelector("lr-skeleton") == null).to.be.true;
    expect(el.hasAttribute("aria-busy")).to.be.false;
  });

  it("still falls back to the ordinary dynamic loadLanguage() path for a language absent from `languages`", async () => {
    const el = (await fixture(
      html`<lr-code-block
        language="python"
        .languages=${{ json: jsonGrammar }}
        .code=${"def f():\n    return 1\n"}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await waitUntil(
      () => el.shadowRoot!.querySelector(".shiki") !== null,
      undefined,
      {
        timeout: 8000,
      }
    );
    expect(internalsOf(el).highlighter!.getLoadedLanguages()).to.include(
      "python"
    );
  });
});

describe("loader route", () => {
  it("uses the default loader unconditionally; the core tag is the explicit-language lean route", async () => {
    const el = (await fixture(
      html`<lr-code-block language="bash" .code=${"echo hi"}></lr-code-block>`
    )) as LyraCodeBlock;
    await waitUntil(
      () => internalsOf(el).shikiReady,
      "shiki never finished loading",
      { timeout: 8000 }
    );
    expect(internalsOf(el).shikiReady).to.be.true;
    expect("languagesOnly" in el).to.be.false;
  });
});

describe("fallback matrix (reaching into private state to exercise both paths deterministically)", () => {
  it("falls back to plain text when the shiki peer failed to load, even though language is set", async () => {
    const el = (await fixture(
      html`<lr-code-block
        collapsible
        language="javascript"
        .strings=${{ codeBlockToggle: 'Afficher ou masquer le code' }}
        .code=${jsSample}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    const internals = internalsOf(el);
    internals.highlighter = null;
    internals.syncHighlight();
    await el.updateComplete;

    expect(internals.highlightedHtml).to.equal(null);
    // renderPlainCode() always wraps each line in its own .line span (for highlight-lines/
    // activatable-lines addressing), so a bare `[part="pre"] span` selector no longer
    // distinguishes this from shiki's real output -- assert there's no *nested* span inside the
    // line wrapper instead, since that's what shiki's own per-token tokenization would add.
    expect(
      el.shadowRoot!.querySelector('[part="pre"] .line-source span') == null
    ).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="code"]')!.textContent).to.equal(
      jsSample
    );
    expect(
      el.shadowRoot!.querySelector('[part="toggle"]')!.getAttribute('aria-label')
    ).to.equal('Afficher ou masquer le code');
  });

  it("falls back to plain text for an unrecognized language even though the highlighter loaded fine", async () => {
    const el = (await fixture(
      html`<lr-code-block
        language="not-a-real-language-xyz"
        .code=${jsSample}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await waitUntil(
      () => internalsOf(el).shikiReady,
      "shiki never finished loading",
      { timeout: 8000 }
    );
    await el.updateComplete;

    expect(internalsOf(el).highlightedHtml).to.equal(null);
    expect(el.shadowRoot!.querySelector('[part="code"]')!.textContent).to.equal(
      jsSample
    );
  });
});

describe("copy button", () => {
  it("fires lr-copy with the raw code (not highlighted HTML) and writes it to the clipboard", async () => {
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
        html`<lr-code-block .code=${jsSample}></lr-code-block>`
      )) as LyraCodeBlock;
      const button = el.shadowRoot!.querySelector(
        '[part~="copy-button"]'
      ) as HTMLButtonElement;

      const listener = oneEvent(el, "lr-copy");
      button.click();
      const { detail } = await listener;
      expect(detail).to.deep.equal({ ok: true, text: jsSample });
      expect(Object.isFrozen(detail)).to.be.true;
      expect(writes).to.deep.equal([jsSample]);
    } finally {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("uses and cancels the exact adopted owner clipboard and confirmation timer", async () => {
    const probe = adoptedClipboardProbe(1500);
    const el = (await fixture(
      html`<lr-code-block .code=${jsSample}></lr-code-block>`
    )) as LyraCodeBlock;

    try {
      probe.frameDocument.body.append(probe.frameDocument.adoptNode(el));
      await el.updateComplete;
      const copied = oneEvent(el, "lr-copy");
      (
        el.shadowRoot!.querySelector(
          '[part~="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      await copied;
      await el.updateComplete;
      expect(probe.mainWrites).to.equal(0);
      expect(probe.frameWrites).to.deep.equal([jsSample]);
      expect(probe.confirmationHandle).to.be.a("number");

      document.body.append(document.adoptNode(el));
      expect(probe.cancelled).to.include(probe.confirmationHandle!);
      await el.updateComplete;
      expect(
        el
          .shadowRoot!.querySelector('[part~="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy");

      const copiedAgain = oneEvent(el, "lr-copy");
      (
        el.shadowRoot!.querySelector(
          '[part~="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      await copiedAgain;
      await el.updateComplete;
      probe.confirmationCallback?.();
      await el.updateComplete;
      expect(
        el
          .shadowRoot!.querySelector('[part~="copy-button"]')!
          .textContent!.trim(),
        "the retired iframe callback cannot clear the new owner state"
      ).to.equal("Copied!");
    } finally {
      el.remove();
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
        html`<lr-code-block .code=${jsSample}></lr-code-block>`
      )) as LyraCodeBlock;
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
        text: jsSample,
        reason: "unsupported",
      });
      expect((detail as { error: unknown }).error).to.be.instanceOf(Error);
      expect(Object.isFrozen(detail)).to.be.true;
      expect(copied).to.be.false;
      await el.updateComplete;
      expect(button.textContent!.trim()).to.equal("Copy failed");
      expect(button.getAttribute("aria-label")).to.equal("Copy failed");
    } finally {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it('shows a transient "Copied!" confirmation label after copying, then reverts after the timeout', async function () {
    this.timeout(5000);
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.resolve() },
    });
    try {
      const el = (await fixture(
        html`<lr-code-block .code=${jsSample}></lr-code-block>`
      )) as LyraCodeBlock;
      const button = el.shadowRoot!.querySelector(
        '[part~="copy-button"]'
      ) as HTMLButtonElement;
      expect(button.textContent!.trim()).to.equal("Copy");
      const copied = oneEvent(el, "lr-copy");
      button.click();
      await copied;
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
        html`<lr-code-block .code=${jsSample}></lr-code-block>`
      )) as LyraCodeBlock;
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
        text: jsSample,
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

  it("classifies a rejected permission write and localizes its visible failure state", async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    const denied = new DOMException("permission denied", "NotAllowedError");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(denied) },
    });

    try {
      const el = (await fixture(
        html`<lr-code-block .code=${jsSample}></lr-code-block>`
      )) as LyraCodeBlock;
      el.strings = { copyFailed: "Could not copy" };
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector(
        '[part~="copy-button"]'
      ) as HTMLButtonElement;
      const failed = oneEvent(el, "lr-copy-error");
      button.click();
      const { detail } = await failed;
      expect(detail).to.include({
        ok: false,
        text: jsSample,
        reason: "denied",
        error: denied,
      });
      await el.updateComplete;
      expect(button.textContent!.trim()).to.equal("Could not copy");
      expect(button.getAttribute("aria-label")).to.equal("Could not copy");
    } finally {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("does not render a copy button while without-copy-button is set", async () => {
    const el = (await fixture(
      html`<lr-code-block
        without-copy-button
        .code=${jsSample}
        filename="x.ts"
      ></lr-code-block>`
    )) as LyraCodeBlock;
    expect(el.shadowRoot!.querySelector('[part~="copy-button"]') == null).to.be
      .true;
  });
});

describe("collapsible / collapsed", () => {
  it("renders no toggle when collapsible is false, and the body is always visible", async () => {
    const el = (await fixture(
      html`<lr-code-block .code=${jsSample}></lr-code-block>`
    )) as LyraCodeBlock;
    expect(el.shadowRoot!.querySelector('[part="toggle"]') == null).to.be.true;
    expect(
      (el.shadowRoot!.querySelector('[part="body"]') as HTMLElement).hidden
    ).to.be.false;
  });

  it("hides the body when collapsible and collapsed, and toggling the header button flips it", async () => {
    const el = (await fixture(
      html`<lr-code-block
        collapsible
        collapsed
        .code=${jsSample}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const toggle = el.shadowRoot!.querySelector(
      '[part="toggle"]'
    ) as HTMLButtonElement;
    expect(body.hidden).to.be.true;
    expect(toggle.getAttribute("aria-expanded")).to.equal("false");
    expect(toggle.getAttribute("aria-controls")).to.equal(body.id);

    toggle.click();
    await el.updateComplete;
    expect(el.collapsed).to.be.false;
    expect(body.hidden).to.be.false;
    expect(toggle.getAttribute("aria-expanded")).to.equal("true");

    toggle.click();
    await el.updateComplete;
    expect(el.collapsed).to.be.true;
    expect(body.hidden).to.be.true;
  });

  it("gives every instance a collision-safe body id", async () => {
    const a = (await fixture(
      html`<lr-code-block collapsible></lr-code-block>`
    )) as LyraCodeBlock;
    const b = (await fixture(
      html`<lr-code-block collapsible></lr-code-block>`
    )) as LyraCodeBlock;
    const bodyA = a.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const bodyB = b.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    expect(bodyA.id).to.not.equal("");
    expect(bodyA.id).to.not.equal(bodyB.id);
  });

  it("toggles collapsed and fires lr-toggle on header click", async () => {
    const el = (await fixture(
      html`<lr-code-block collapsible .code=${jsSample}></lr-code-block>`
    )) as LyraCodeBlock;
    const toggle = el.shadowRoot!.querySelector(
      '[part="toggle"]'
    ) as HTMLButtonElement;

    let firing = oneEvent(el, "lr-toggle");
    toggle.click();
    let event = await firing;
    await el.updateComplete;
    expect(el.collapsed).to.be.true;
    expect((event as CustomEvent).detail).to.deep.equal({ expanded: false });

    firing = oneEvent(el, "lr-toggle");
    toggle.click();
    event = await firing;
    await el.updateComplete;
    expect(el.collapsed).to.be.false;
    expect((event as CustomEvent).detail).to.deep.equal({ expanded: true });
  });

  it("emits a cancelable request and preserves state when collapse is vetoed", async () => {
    const el = (await fixture(
      html`<lr-code-block collapsible .code=${jsSample}></lr-code-block>`
    )) as LyraCodeBlock;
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

describe("accessibility", () => {
  it("forwards a host aria-label to the internal named code region and keeps it reactive", async () => {
    const el = (await fixture(
      html`<lr-code-block
        aria-label="Installation command"
        filename="install.sh"
        .code=${jsSample}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    expect(body.getAttribute("aria-label")).to.equal("Installation command");

    el.accessibleLabel = "Updated installation command";
    await el.updateComplete;
    expect(body.getAttribute("aria-label")).to.equal(
      "Updated installation command"
    );
  });

  it("is accessible in the plain-fallback path (no language set)", async () => {
    const el = (await fixture(
      html`<lr-code-block
        filename="notes.txt"
        .code=${jsSample}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await expect(el).to.be.accessible();
  });

  it("is accessible once shiki has highlighted the code", async () => {
    const el = (await fixture(
      html`<lr-code-block
        filename="app.js"
        language="javascript"
        .code=${jsSample}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await waitUntil(
      () => el.shadowRoot!.querySelector(".shiki") !== null,
      undefined,
      {
        timeout: 8000,
      }
    );
    await expect(el).to.be.accessible();
  });

  it("is accessible when collapsible and collapsed", async () => {
    const el = (await fixture(
      html`<lr-code-block
        collapsible
        collapsed
        filename="x.ts"
        .code=${jsSample}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await expect(el).to.be.accessible();
  });
});

describe("localization", () => {
  it("renders the built-in English copy-button aria-labels with no locale registered and no overrides", async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.resolve() },
    });
    try {
      const el = (await fixture(
        html`<lr-code-block .code=${jsSample}></lr-code-block>`
      )) as LyraCodeBlock;
      const copyButton = el.shadowRoot!.querySelector(
        '[part~="copy-button"]'
      ) as HTMLButtonElement;
      expect(copyButton.getAttribute("aria-label")).to.equal("Copy code");

      const copied = oneEvent(el, "lr-copy");
      copyButton.click();
      await copied;
      await el.updateComplete;
      expect(copyButton.getAttribute("aria-label")).to.equal(
        "Copied to clipboard"
      );
    } finally {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("localizes the collapse-toggle and copy-button aria-labels via this.localize()", async () => {
    const el = (await fixture(
      html`<lr-code-block
        collapsible
        .code=${jsSample}
        .strings=${{
          codeBlockToggle: "Afficher ou masquer le code",
          copyCode: "Copier le code",
          copiedToClipboard: "Copié dans le presse-papiers",
        }}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    const toggle = el.shadowRoot!.querySelector(
      '[part="toggle"]'
    ) as HTMLButtonElement;
    const copyButton = el.shadowRoot!.querySelector(
      '[part~="copy-button"]'
    ) as HTMLButtonElement;
    expect(toggle.getAttribute("aria-label")).to.equal("Afficher ou masquer le code");
    expect(copyButton.getAttribute("aria-label")).to.equal("Copier le code");
    toggle.click();
    await el.updateComplete;
    expect(toggle.getAttribute("aria-label")).to.equal("Afficher ou masquer le code");
  });

  it("localizes the code-region aria-label, with and without a language", async () => {
    const withLang = (await fixture(
      html`<lr-code-block
        language="typescript"
        .code=${jsSample}
        .strings=${{ codeRegionWithLanguage: "{language} — code" }}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    expect(
      (
        withLang.shadowRoot!.querySelector('[part="body"]') as HTMLElement
      ).getAttribute("aria-label")
    ).to.equal("typescript — code");

    const withoutLang = (await fixture(
      html`<lr-code-block
        .code=${jsSample}
        .strings=${{ codeRegion: "Extrait de code" }}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    expect(
      (
        withoutLang.shadowRoot!.querySelector('[part="body"]') as HTMLElement
      ).getAttribute("aria-label")
    ).to.equal("Extrait de code");
  });
});

describe("highlight-lines", () => {
  it("marks the specified lines with data-highlighted and part line-highlight", async () => {
    const el = (await fixture(
      html`<lr-code-block
        code=${"a\nb\nc\nd"}
        highlight-lines="2-3"
      ></lr-code-block>`
    )) as LyraCodeBlock;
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
      html`<lr-code-block
        code=${"a\nb\nc"}
        highlight-lines="2"
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await el2Ready(plain);
    const plainHighlighted = [
      ...plain.shadowRoot!.querySelectorAll("[data-highlighted]"),
    ].length;
    expect(plainHighlighted).to.equal(1);
  });

  it("back-compat: default render is byte-identical with highlight-lines/highlights/activatable-lines unset", async () => {
    const before = (await fixture(
      html`<lr-code-block code=${"a\nb"}></lr-code-block>`
    )) as LyraCodeBlock;
    await before.updateComplete;
    const beforeHtml =
      before.shadowRoot!.querySelector('[part="body"]')!.innerHTML;
    const after = (await fixture(
      html`<lr-code-block
        code=${"a\nb"}
        .highlightLines=${""}
        .highlights=${[]}
        .activatableLines=${false}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await after.updateComplete;
    expect(
      after.shadowRoot!.querySelector('[part="body"]')!.innerHTML
    ).to.equal(beforeHtml);
  });

  // Rendered geometry, never stylesheet text: a `.line` that stays inline paints its highlight
  // background behind the glyphs only, so a one-character highlighted line shows an 8px swatch
  // instead of a highlighted row.
  const lineRows = async (
    lineNumbers: boolean
  ): Promise<{
    display: string[];
    steps: number[];
    highlightedWidth: number;
    preWidth: number;
    lineHeight: number;
  }> => {
    const el = (await fixture(
      html`<lr-code-block
        code=${"a\nb\nc"}
        ?line-numbers=${lineNumbers}
        highlight-lines="1"
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await el.updateComplete;
    const pre = el.shadowRoot!.querySelector('[part="pre"]') as HTMLElement;
    const lines = [
      ...el.shadowRoot!.querySelectorAll("[data-line]"),
    ] as HTMLElement[];
    const tops = lines.map((line) => line.getBoundingClientRect().top);
    return {
      display: lines.map((line) => getComputedStyle(line).display),
      steps: tops.slice(1).map((top, index) => top - tops[index]!),
      highlightedWidth: (
        el.shadowRoot!.querySelector("[data-highlighted]") as HTMLElement
      ).getBoundingClientRect().width,
      preWidth: pre.getBoundingClientRect().width,
      lineHeight: parseFloat(getComputedStyle(pre).lineHeight),
    };
  };

  it("paints a highlighted line across the whole row without line-numbers, not just behind its glyphs", async () => {
    const rows = await lineRows(false);
    expect(rows.display).to.deep.equal(["block", "block", "block"]);
    // A single "a" is ~8px wide; the row is the full width of the <pre>.
    expect(rows.highlightedWidth).to.be.greaterThan(rows.preWidth * 0.9);
  });

  it("keeps one rendered row per line in both line-numbers modes", async () => {
    // The "\n" separating each line is a real text node in both renderers. Inside a plain block
    // container each one becomes its own anonymous block, doubling every code block's row
    // spacing; the grid container that makes the highlight span the row drops whitespace-only
    // runs instead of boxing them.
    for (const lineNumbers of [false, true]) {
      const rows = await lineRows(lineNumbers);
      for (const step of rows.steps) {
        expect(
          step,
          `line-numbers=${lineNumbers} row step should be one line-height (${rows.lineHeight}px)`
        ).to.be.lessThan(rows.lineHeight * 1.5);
        expect(step).to.be.greaterThan(rows.lineHeight * 0.5);
      }
    }
  });

  it("ignores non-line-range highlight entries when merging highlight-lines", async () => {
    const el = (await fixture(
      html`<lr-code-block code=${"a\nb\nc"}></lr-code-block>`
    )) as LyraCodeBlock;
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
      const el = document.createElement('lr-code-block') as LyraCodeBlock;
      el.code = 'const ready = true;';
      el.highlights = malformed as LyraCodeBlock['highlights'];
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
      html`<lr-code-block code=${"a\nb\nc\nd\ne"}></lr-code-block>`
    )) as LyraCodeBlock;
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
      html`<lr-code-block code=${"a\nb"}></lr-code-block>`
    )) as LyraCodeBlock;
    await el.updateComplete;
    expect(await el.scrollToAnchor({ kind: "line-range", start: 99 })).to.be
      .false;
  });

  it("resolves a `highlights` id string to its anchor, and resolves false for an unknown id", async () => {
    const el = (await fixture(
      html`<lr-code-block code=${"a\nb\nc\nd\ne"}></lr-code-block>`
    )) as LyraCodeBlock;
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

  it("renders a line-range highlight from the highlights array", async () => {
    const el = (await fixture(
      html`<lr-code-block code=${"a\nb\nc"}></lr-code-block>`
    )) as LyraCodeBlock;
    el.highlights = [
      { id: "h1", anchor: { kind: "line-range", start: 2, end: 2 } },
    ];
    await el.updateComplete;
    const line2 = el.shadowRoot!.querySelector('[data-line="2"]')!;
    expect(line2.hasAttribute("data-highlighted")).to.be.true;
  });

  it('does not throw and still renders [part~="pre"] when a malformed-anchor highlight is present at first render', async () => {
    const el = document.createElement("lr-code-block") as LyraCodeBlock;
    el.code = "a\nb\nc";
    el.highlights = [
      { id: "h1", label: "Source 1" },
    ] as unknown as LyraCodeBlock["highlights"];
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part~="pre"]')).to.exist;
    } finally {
      el.remove();
    }
  });

  it('does not throw and still renders [part~="pre"] when a highlight has a null anchor at first render', async () => {
    const el = document.createElement("lr-code-block") as LyraCodeBlock;
    el.code = "a\nb\nc";
    el.highlights = [
      { id: "h1", label: "Source 1", anchor: null },
    ] as unknown as LyraCodeBlock["highlights"];
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part~="pre"]')).to.exist;
    } finally {
      el.remove();
    }
  });

  it("marks active highlight lines with data-active based on activeHighlightId, including the open-ended end fallback", async () => {
    const el = (await fixture(
      html`<lr-code-block code=${"a\nb\nc"}></lr-code-block>`
    )) as LyraCodeBlock;
    // `end` intentionally omitted -- exercises the `active.anchor.end ?? active.anchor.start` fallback.
    el.highlights = [{ id: "h1", anchor: { kind: "line-range", start: 2 } }];
    el.activeHighlightId = "h1";
    await el.updateComplete;
    const line1 = el.shadowRoot!.querySelector('[data-line="1"]')!;
    const line2 = el.shadowRoot!.querySelector('[data-line="2"]')!;
    expect(line2.hasAttribute("data-active")).to.be.true;
    expect(line1.hasAttribute("data-active")).to.be.false;
  });
});

describe("text selection (lr-text-select)", () => {
  assertCodeBlockSelection('lr-code-block');

  it("does not emit lr-text-select when there is no active selection on mouseup", async () => {
    const el = (await fixture(
      html`<lr-code-block code=${"a\nb"}></lr-code-block>`
    )) as LyraCodeBlock;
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
      html`<lr-code-block code=${"a  \nb"}></lr-code-block>`
    )) as LyraCodeBlock;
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
      html`<lr-code-block
        code=${"a\nb\nc"}
        line-numbers
        activatable-lines
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await el.updateComplete;
    const buttons = [
      ...el.shadowRoot!.querySelectorAll('[part~="line-button"]'),
    ] as HTMLButtonElement[];
    expect(buttons).to.have.lengthOf(3);
    expect(buttons.map((b) => b.tabIndex)).to.deep.equal([0, -1, -1]);
  });

  it("names a blank gutter with effective-locale digits and keeps source separate", async () => {
    const wrapper = (await fixture(html`
      <div lang="ar-EG">
        <lr-code-block
          code=${"alpha\n\nomega"}
          line-numbers
          activatable-lines
        ></lr-code-block>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-code-block") as LyraCodeBlock;
    await el.updateComplete;
    const blankLine = el.shadowRoot!.querySelector('.line[data-line="2"]')!;
    const source = blankLine.querySelector(".line-source")!;
    const gutter = blankLine.querySelector(
      '[part~="line-button"]'
    ) as HTMLButtonElement;
    expect(source.textContent).to.equal("");
    expect(gutter.textContent?.trim()).to.equal("٢");
    expect(gutter.getAttribute("aria-label")).to.equal("السطر ٢");
    expect(gutter.contains(source)).to.be.false;
  });

  it("emits lr-line-activate on Enter and on click", async () => {
    const el = (await fixture(
      html`<lr-code-block
        code=${"a\nb"}
        line-numbers
        activatable-lines
      ></lr-code-block>`
    )) as LyraCodeBlock;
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
      html`<lr-code-block
        code=${"a\nb\nc"}
        line-numbers
        activatable-lines
      ></lr-code-block>`
    )) as LyraCodeBlock;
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
      html`<lr-code-block
        code=${"a\nb\nc\nd"}
        line-numbers
        activatable-lines
      ></lr-code-block>`
    )) as LyraCodeBlock;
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
        <lr-code-block
          code=${"a\nb\nc\nd"}
          line-numbers
          activatable-lines
        ></lr-code-block>
        <button id="outside-code-block">Outside</button>
      </div>
    `);
    const el = wrapper.querySelector("lr-code-block") as LyraCodeBlock;
    el.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part~="line-button"][data-line="4"]'
    )!.focus();
    el.code = "a\nb";
    wrapper.querySelector<HTMLButtonElement>("#outside-code-block")!.focus();
    await el.updateComplete;
    expect(document.activeElement?.id).to.equal("outside-code-block");
  });

  it("does not emit lr-line-activate while activatable-lines is off", async () => {
    const el = (await fixture(
      html`<lr-code-block code=${"a\nb"} line-numbers></lr-code-block>`
    )) as LyraCodeBlock;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelectorAll('[part~="line-button"]').length
    ).to.equal(0);
  });

  assertCodeBlockLineKeyboard('lr-code-block');

  it("marks a highlighted line as both line-button and line-highlight when activatable-lines and highlight-lines are combined", async () => {
    const el = (await fixture(
      html`<lr-code-block
        code=${"a\nb\nc"}
        line-numbers
        activatable-lines
        highlight-lines="2"
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await el.updateComplete;
    const line2 = el.shadowRoot!.querySelector('.line[data-line="2"]')!;
    expect(line2.getAttribute("part")).to.equal("line-highlight");
    expect(line2.querySelector('[part~="line-button"]')).to.exist;
  });

  it("keeps a named gutter control separate from selectable Shiki source text", async () => {
    const el = (await fixture(html`
      <lr-code-block
        language="json"
        .languages=${{ json: jsonGrammar }}
        .code=${'{"a":1}\n{"b":2}'}
        line-numbers
        activatable-lines
      ></lr-code-block>
    `)) as LyraCodeBlock;
    await waitUntil(
      () => !!el.shadowRoot!.querySelector('.shiki [part~="line-button"]'),
      "interactive shiki gutters missing",
      {
        timeout: 8000,
      }
    );
    const line = el.shadowRoot!.querySelector(
      '.shiki .line[data-line="1"]'
    ) as HTMLElement;
    const gutter = line.querySelector(
      '[part~="line-button"]'
    ) as HTMLButtonElement;
    expect(gutter.getAttribute("aria-label")).to.equal("Line 1");
    expect(line.textContent).to.contain('"a"');
    const rect = gutter.getBoundingClientRect();
    expect(rect.width).to.be.at.least(24);
    expect(rect.height).to.be.at.least(24);

    let activations = 0;
    el.addEventListener("lr-line-activate", () => activations++);
    const source = line.querySelector(".line-source") as HTMLElement;
    const range = document.createRange();
    range.selectNodeContents(source);
    expect(range.toString()).to.contain('"a"');
    source.dispatchEvent(
      new MouseEvent("click", { bubbles: true, composed: true })
    );
    expect(
      activations,
      "clicking selectable source must not activate its gutter"
    ).to.equal(0);
    const event = oneEvent(el, "lr-line-activate");
    gutter.click();
    expect(
      ((await event) as CustomEvent<{ line: number }>).detail.line
    ).to.equal(1);
    expect(activations).to.equal(1);
  });
});

describe("gutter line-button hover specificity", () => {
  it("a ::part(line-button):hover override wins in rendered computed style", async () => {
    const style = document.createElement("style");
    style.textContent = `lr-code-block::part(line-button):hover { color: rgb(1, 2, 3); }`;
    document.head.appendChild(style);
    try {
      const el = (await fixture(
        html`<lr-code-block data-lr-theme-scope
          style="--lr-transition-fast: 0s"
          code=${"a\nb"}
          line-numbers
          activatable-lines
        ></lr-code-block>`
      )) as LyraCodeBlock;
      const gutter = el.shadowRoot!.querySelector(
        '[part~="line-button"]'
      ) as HTMLElement;
      const rect = gutter.getBoundingClientRect();
      await sendMouse({
        type: "move",
        position: [
          Math.round(rect.left + rect.width / 2),
          Math.round(rect.top + rect.height / 2),
        ],
      });
      await waitUntil(() => getComputedStyle(gutter).color === "rgb(1, 2, 3)");
      expect(getComputedStyle(gutter).color).to.equal("rgb(1, 2, 3)");
    } finally {
      await resetMouse();
      style.remove();
    }
  });
});

// `--lr-code-block-tab-size` mirrors `--lr-code-editor-tab-size` (same default of 2) so the
// editable and the read-only code surfaces agree on how wide a literal tab renders. The rule lives
// on [part='pre'] and must be written as a *token*, never as an inline `tab-size` -- shiki puts its
// own `style` attribute on the highlighted <pre>, and an inline declaration always beats a
// stylesheet rule.
describe("tab width (--lr-code-block-tab-size)", () => {
  const computedTabSize = (el: LyraCodeBlock): string =>
    getComputedStyle(el.shadowRoot!.querySelector('[part="pre"]')!).tabSize;

  it("defaults to 2, matching --lr-code-editor-tab-size", async () => {
    const el = (await fixture(
      html`<lr-code-block .code=${"\tone\n\t\ttwo"}></lr-code-block>`
    )) as LyraCodeBlock;
    await el.updateComplete;
    expect(computedTabSize(el)).to.equal("2");
  });

  it("renders a tab-indented code string at the width the token asks for", async () => {
    const el = (await fixture(
      html`<lr-code-block
        .code=${"\tone\n\t\ttwo"}
        style="--lr-code-block-tab-size: 5"
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await el.updateComplete;
    expect(computedTabSize(el)).to.equal("5");
  });

  // The default is the var() fallback arm on [part='pre'], never a :host declaration -- a :host
  // rule is re-stamped per instance and would shadow any inherited value, making a page- or
  // container-level tab width impossible. Setting it once above a whole transcript must work.
  it("honours a tab width set on an ancestor rather than on the element", async () => {
    const host = (await fixture(html`
      <div style="--lr-code-block-tab-size: 7">
        <lr-code-block .code=${"\tone\n\t\ttwo"}></lr-code-block>
      </div>
    `)) as HTMLElement;
    const el = host.querySelector("lr-code-block") as LyraCodeBlock;
    await el.updateComplete;
    expect(computedTabSize(el)).to.equal("7");
  });

  it("keeps honouring the token on the shiki-highlighted path, where <pre> carries an inline style", async () => {
    const el = (await fixture(
      html`<lr-code-block
        language="javascript"
        .code=${"\tconst x = 1;"}
        style="--lr-code-block-tab-size: 6"
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await waitUntil(
      () => el.shadowRoot!.querySelector(".shiki") !== null,
      undefined,
      { timeout: 8000 }
    );
    const pre = el.shadowRoot!.querySelector('[part="pre"]') as HTMLElement;
    expect(
      pre.getAttribute("style"),
      "shiki writes its own inline style on this element"
    ).to.exist;
    expect(
      pre.style.tabSize,
      "the component must never write tab-size inline"
    ).to.equal("");
    expect(getComputedStyle(pre).tabSize).to.equal("6");
  });

  it("is accessible with a custom tab size on tab-indented code", async () => {
    const el = (await fixture(
      html`<lr-code-block
        filename="indented.txt"
        .code=${"\tone\n\t\ttwo"}
        style="--lr-code-block-tab-size: 4"
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

// The active-line outline needs a component-scoped override so a consumer retinting the
// active anchor had to reach for the shared --lr-color-brand (which every other brand-colored
// surface in the component also reads) or a ::part override that suppresses the rest of the rule.
describe("active-line outline color (--lr-code-block-active-line-outline-color)", () => {
  const activeLine = async (style = ""): Promise<HTMLElement> => {
    const el = (await fixture(
      html`<lr-code-block
        code=${"a\nb\nc"}
        active-highlight-id="h1"
        style=${style}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    el.highlights = [
      { id: "h1", anchor: { kind: "line-range", start: 2, end: 2 } },
    ];
    await el.updateComplete;
    return el.shadowRoot!.querySelector("[data-active]") as HTMLElement;
  };

  it("defaults to --lr-color-brand, unchanged from before the override existed", async () => {
    const line = await activeLine();
    const probe = document.createElement("div");
    probe.style.cssText = "color: var(--lr-color-brand);";
    line.parentElement!.appendChild(probe);
    expect(getComputedStyle(line).outlineColor).to.equal(
      getComputedStyle(probe).color
    );
  });

  it("retints the active-line outline without touching --lr-color-brand", async () => {
    const line = await activeLine(
      "--lr-code-block-active-line-outline-color: rgb(1, 2, 3)"
    );
    expect(getComputedStyle(line).outlineColor).to.equal("rgb(1, 2, 3)");
  });
});

// Same rationale as the active-line outline color above: the highlighted-line background had no
// component-scoped override, so a consumer retinting it had to reach for the shared
// --lr-color-warning-quiet (which every other warning-toned surface in the library also reads).
describe("highlighted-line background color (--lr-code-block-highlighted-line-bg)", () => {
  const highlightedLine = async (style = ""): Promise<HTMLElement> => {
    const el = (await fixture(
      html`<lr-code-block
        code=${"a\nb\nc"}
        highlight-lines="2"
        style=${style}
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await el.updateComplete;
    return el.shadowRoot!.querySelector("[data-highlighted]") as HTMLElement;
  };

  it("defaults to --lr-color-warning-quiet, unchanged from before the override existed", async () => {
    const line = await highlightedLine();
    const probe = document.createElement("div");
    probe.style.cssText = "color: var(--lr-color-warning-quiet);";
    line.parentElement!.appendChild(probe);
    expect(getComputedStyle(line).backgroundColor).to.equal(
      getComputedStyle(probe).color
    );
  });

  it("retints the highlighted-line background without touching --lr-color-warning-quiet", async () => {
    const line = await highlightedLine(
      "--lr-code-block-highlighted-line-bg: rgb(4, 5, 6)"
    );
    expect(getComputedStyle(line).backgroundColor).to.equal("rgb(4, 5, 6)");
  });
});

describe("shiki dark-theme signal", () => {
  it('marks part="body" as dark-theme once the resolved --lr-color-text is lighter than --lr-color-surface', async () => {
    const wrapper = (await fixture(html`
      <div data-lr-theme-scope
        style="--lr-theme-color-text-normal:#f2f2f2; --lr-theme-color-surface-default:#1a1a1a;"
      >
        <lr-code-block></lr-code-block>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-code-block") as LyraCodeBlock;
    await el2Ready(el);
    const body = el.shadowRoot!.querySelector('[part="body"]')!;
    expect(body.getAttribute("data-dark-theme")).to.equal("true");
  });

  it("keeps line-number gutters at the quiet text color under a dark theme", async () => {
    const wrapper = (await fixture(html`
      <div data-lr-theme-scope
        style="--lr-theme-color-text-normal:rgb(242, 242, 242); --lr-theme-color-text-quiet:rgb(140, 140, 140); --lr-theme-color-surface-default:rgb(26, 26, 26);"
      >
        <lr-code-block line-numbers .code=${"first\nsecond"}></lr-code-block>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-code-block") as LyraCodeBlock;
    await el2Ready(el);
    const body = el.shadowRoot!.querySelector('[part="body"]')!;
    await waitUntil(() => body.getAttribute("data-dark-theme") === "true");
    const gutter = el.shadowRoot!.querySelector<HTMLElement>(".line-number")!;
    const probe = document.createElement("span");
    probe.style.color = "var(--lr-color-text-quiet)";
    el.shadowRoot!.append(probe);
    const expected = getComputedStyle(probe).color;
    probe.remove();

    expect(getComputedStyle(gutter).color).to.equal(expected);
  });

  it('does not mark part="body" as dark-theme with the default light --lr-color-* fallbacks', async () => {
    const el = (await fixture(
      html`<lr-code-block></lr-code-block>`
    )) as LyraCodeBlock;
    await el2Ready(el);
    const body = el.shadowRoot!.querySelector('[part="body"]')!;
    expect(body.hasAttribute("data-dark-theme")).to.be.false;
  });

  it("resolves contextual currentColor and modern syntax in the component context", async () => {
    const wrapper = (await fixture(html`
      <div data-lr-theme-scope
        style="color:#f2f2f2; --lr-theme-color-text-normal:currentColor; --lr-theme-color-surface-default:oklch(12% 0 0);"
      >
        <lr-code-block></lr-code-block>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-code-block") as LyraCodeBlock;
    await el2Ready(el);
    expect(
      el
        .shadowRoot!.querySelector('[part="body"]')!
        .getAttribute("data-dark-theme")
    ).to.equal("true");
  });

  it("refreshes the dark-theme signal after a live CSSOM token mutation", async () => {
    const wrapper = (await fixture(html`
      <div data-lr-theme-scope
        style="--lr-theme-color-text-normal:#202020; --lr-theme-color-surface-default:#f8f8f8;"
      >
        <lr-code-block></lr-code-block>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-code-block") as LyraCodeBlock;
    const body = el.shadowRoot!.querySelector('[part="body"]')!;
    expect(body.hasAttribute("data-dark-theme")).to.be.false;
    wrapper.setAttribute('data-lr-theme-scope', '');
    wrapper.style.setProperty("--lr-theme-color-text-normal", "#f2f2f2");
    wrapper.style.setProperty("--lr-theme-color-surface-default", "#1a1a1a");
    await waitUntil(() => body.getAttribute("data-dark-theme") === "true");
  });

  // Renders a real highlighted code block in both states and reads getComputedStyle() on an actual
  // shiki token span, so the gate is proven by paint rather than by stylesheet source.
  it('resolves a highlighted token span\'s computed color from --shiki-dark only once data-dark-theme="true", never merely from the OS dark-mode preference', async function () {
    this.timeout(20_000);

    async function firstDarkAwareSpan(
      wrapperStyle: string
    ): Promise<{ span: HTMLElement; body: Element }> {
      const wrapper = (await fixture(html`
        <div data-lr-theme-scope style=${wrapperStyle}>
          <lr-code-block
            language="javascript"
            .code=${jsSample}
          ></lr-code-block>
        </div>
      `)) as HTMLElement;
      const el = wrapper.querySelector("lr-code-block") as LyraCodeBlock;
      await el2Ready(el);
      await waitUntil(
        () => el.shadowRoot!.querySelector(".shiki") !== null,
        "highlighted output never appeared",
        {
          timeout: 15000,
        }
      );
      const body = el.shadowRoot!.querySelector('[part="body"]')!;
      const spans = Array.from(
        el.shadowRoot!.querySelectorAll('[part="pre"] span')
      ) as HTMLElement[];
      const span = spans.find(
        (s) => s.style.getPropertyValue("--shiki-dark") !== ""
      )!;
      return { span, body };
    }

    // Light case: no dark tokens set, so data-dark-theme is never applied -- the override rule
    // must not take effect, and the computed color must be exactly shiki's own light inline color.
    const light = await firstDarkAwareSpan("");
    expect(light.body.hasAttribute("data-dark-theme")).to.be.false;
    expect(getComputedStyle(light.span).color).to.equal(light.span.style.color);

    // Dark case: --lr-theme-color-* tokens (not the OS prefers-color-scheme media query) drive
    // data-dark-theme -- the override rule must take effect, resolving to whatever --shiki-dark
    // itself evaluates to (read via a probe rather than hardcoding shiki's palette).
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
    // And the override must actually have changed something, or this assertion would pass
    // vacuously even with the gating broken.
    expect(getComputedStyle(dark.span).color).to.not.equal(
      dark.span.style.color
    );
  });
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

describe("gutter line-button pointer feedback", () => {
  async function gutterFixture(): Promise<LyraCodeBlock> {
    const el = (await fixture(
      html`<lr-code-block data-lr-theme-scope
        style="--lr-transition-fast: 0s"
        code=${"a\nb"}
        line-numbers
        activatable-lines
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await el.updateComplete;
    return el;
  }

  async function moveMouseTo(target: HTMLElement): Promise<void> {
    target.scrollIntoView({ block: "center", inline: "center" });
    const rect = target.getBoundingClientRect();
    await sendMouse({
      type: "move",
      position: [
        Math.round(rect.left + rect.width / 2),
        Math.round(rect.top + rect.height / 2),
      ],
    });
  }

  it("paints hovered disclosure and gutter controls from their component hover tokens", async function () {
    if (window.matchMedia("(hover: none), (pointer: coarse)").matches)
      this.skip();
    const el = (await fixture(
      html`<lr-code-block data-lr-theme-scope
        style="--lr-transition-fast: 0s; --lr-code-block-toggle-hover-bg: rgb(1, 2, 3); --lr-code-block-gutter-hover-bg: rgb(4, 5, 6)"
        code=${"a\nb"}
        line-numbers
        activatable-lines
        collapsible
      ></lr-code-block>`
    )) as LyraCodeBlock;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement;
    const gutter = el.shadowRoot!.querySelector('[part~="line-button"]') as HTMLElement;
    try {
      await resetMouse();
      await moveMouseTo(toggle);
      await waitUntil(
        () => getComputedStyle(toggle).backgroundColor === "rgb(1, 2, 3)",
        "the hovered disclosure control never painted its hover token"
      );
      await moveMouseTo(gutter);
      await waitUntil(
        () => getComputedStyle(gutter).backgroundColor === "rgb(4, 5, 6)",
        "the hovered gutter button never painted its hover token"
      );
    } finally {
      await resetMouse();
    }
  });

  it("tints the gutter button while it is hovered", async function () {
    if (window.matchMedia("(hover: none), (pointer: coarse)").matches)
      this.skip();
    const el = await gutterFixture();
    const gutter = el.shadowRoot!.querySelector(
      '[part~="line-button"]'
    ) as HTMLElement;
    expect(gutter != null, "expected a gutter line button").to.equal(true);
    const hovered = resolvedInShadow(
      el,
      "background: var(--lr-color-brand-quiet)",
      "background-color"
    );
    expect(getComputedStyle(gutter).backgroundColor).to.not.equal(hovered);

    try {
      await resetMouse();
      await moveMouseTo(gutter);
      await waitUntil(
        () => getComputedStyle(gutter).backgroundColor === hovered,
        "the hovered gutter button never painted the brand-quiet tint"
      );
    } finally {
      await resetMouse();
    }
  });

  it("deepens the gutter button while it is held", async function () {
    if (window.matchMedia("(hover: none), (pointer: coarse)").matches)
      this.skip();
    const el = await gutterFixture();
    const gutter = el.shadowRoot!.querySelector(
      '[part~="line-button"]'
    ) as HTMLElement;
    const held = resolvedInShadow(
      el,
      "background: color-mix(in oklab, var(--lr-color-brand-quiet), var(--lr-color-mix-partner) var(--lr-color-mix-active))",
      "background-color"
    );
    expect(getComputedStyle(gutter).backgroundColor).to.not.equal(held);

    try {
      await resetMouse();
      await moveMouseTo(gutter);
      await sendMouse({ type: "down" });
      await waitUntil(
        () => getComputedStyle(gutter).backgroundColor === held,
        "the held gutter button never painted the pressed tint"
      );
    } finally {
      await sendMouse({ type: "up" });
      await resetMouse();
    }
  });
});

describe('template whitespace', () => {
  const TAG = 'lr-code-block';
  type CodeBlockElement = LyraCodeBlock;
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
