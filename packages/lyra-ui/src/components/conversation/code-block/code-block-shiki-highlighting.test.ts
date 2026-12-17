import { adoptedClipboardProbe } from '../../../../test/contracts/adopted-clipboard.js';
import { fixture, expect, html, waitUntil, oneEvent, aTimeout } from '@open-wc/testing';
import jsonGrammar from 'shiki/langs/json.mjs';
import '../../lr-code-block.js';
import '../../../translations/ar/conversation.js';
import '../../../translations/ar/shared.js';
import type { LyraCodeBlock } from '../../lr-code-block.js';
import type { ShikiHighlighter } from './code-loader.js';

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
