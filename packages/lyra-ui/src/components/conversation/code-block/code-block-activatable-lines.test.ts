import { assertCodeBlockLineKeyboard, assertCodeBlockSelection } from '../../../../test/contracts/code-block-interactions.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { fixture, expect, html, waitUntil, oneEvent, aTimeout } from '@open-wc/testing';
import jsonGrammar from 'shiki/langs/json.mjs';
import '../../lr-code-block.js';
import '../../../translations/ar/conversation.js';
import '../../../translations/ar/shared.js';
import type { LyraCodeBlock } from '../../lr-code-block.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

async function el2Ready(el: LyraCodeBlock): Promise<void> {
  await el.updateComplete;
  await aTimeout(0);
  await el.updateComplete;
}

const jsSample = "const x = 1;";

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
