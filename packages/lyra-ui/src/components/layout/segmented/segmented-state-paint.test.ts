import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { fixture, expect, html, waitUntil } from "@open-wc/testing";
import "../../lr-segmented.js";
import type { LyraSegmented } from "../../lr-segmented.js";
import "../../lr-select.js";
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import { items, segmentButtons } from '../../../../test/segmented-fixtures.js';

it("exposes component-scoped track gap, radius, and padding hooks", async () => {
  const el = (await fixture(html`
    <lr-segmented
      style="
        --lr-segmented-track-gap: 7px;
        --lr-segmented-track-radius: 13px;
        --lr-segmented-track-padding: 5px;
      "
      .items=${items()}
    ></lr-segmented>
  `)) as LyraSegmented;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const computed = getComputedStyle(base);
  expect(computed.gap).to.equal("7px");
  expect(computed.borderRadius).to.equal("13px");
  expect(computed.padding).to.equal("5px");
});

it("exposes --lr-segmented-segment-radius, defaulting to the pre-existing calc()", async () => {
  const el = (await fixture(html`
    <lr-segmented .items=${items()}></lr-segmented>
  `)) as LyraSegmented;
  const segment = el.shadowRoot!.querySelector('[part="segment"]') as HTMLElement;
  expect(getComputedStyle(segment).borderRadius).to.equal("5.6px");
});

it("lets a consumer retune the segment corner radius with no ::part(segment) rule", async () => {
  const el = (await fixture(html`
    <lr-segmented
      style="--lr-segmented-segment-radius: 9px"
      .items=${items()}
    ></lr-segmented>
  `)) as LyraSegmented;
  const segment = el.shadowRoot!.querySelector('[part="segment"]') as HTMLElement;
  expect(getComputedStyle(segment).borderRadius).to.equal("9px");
});

describe("segment hover specificity", () => {
  it("keeps the internal hover rule :where()-wrapped so a ::part(segment):hover override wins without !important", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <style>
          lr-segmented::part(segment):hover { color: rgb(7, 8, 9); }
        </style>
        <lr-segmented data-lr-theme-scope
          style="--lr-transition-fast: 0ms"
          .items=${items()}
          value="week"
        ></lr-segmented>
      </div>
    `);
    const el = wrapper.querySelector("lr-segmented") as LyraSegmented;
    const target = segmentButtons(el)[0]!;
    try {
      // hoverUntilMatched() re-reads the rect and re-dispatches until :hover really matches. A
      // single move aimed at a rect measured earlier only proves the command was synthesized, not
      // that the browser processed the pointer event or that the segment is still under that point.
      await hoverUntilMatched(target, "segment never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(target).color === "rgb(7, 8, 9)",
        "consumer segment hover color did not win"
      );
      expect(getComputedStyle(target).color).to.equal("rgb(7, 8, 9)");
    } finally {
      await resetMouse();
    }
  });
});

describe("selected-state cssprops", () => {
  const overrides =
    "--lr-segmented-selected-bg: rgb(0, 51, 102);" +
    "--lr-segmented-selected-color: rgb(255, 255, 255);" +
    "--lr-segmented-selected-font-weight: 900;" +
    "--lr-segmented-selected-shadow: none;";

  async function themed(style: string): Promise<LyraSegmented> {
    const wrapper = (await fixture(
      html`<div style=${style}>
        <lr-segmented .items=${items()} value="week"></lr-segmented>
      </div>`
    )) as HTMLElement;
    const el = wrapper.querySelector("lr-segmented") as LyraSegmented;
    await el.updateComplete;
    return el;
  }

  it("recolors only the checked segment, from an ancestor (not a :host-declared prop)", async () => {
    const el = await themed(overrides);
    const [unchecked, checked] = segmentButtons(el);
    const checkedStyle = getComputedStyle(checked!);
    expect(checked!.getAttribute("aria-checked")).to.equal("true");
    expect(checkedStyle.backgroundColor).to.equal("rgb(0, 51, 102)");
    expect(checkedStyle.color).to.equal("rgb(255, 255, 255)");
    expect(checkedStyle.fontWeight).to.equal("900");
    expect(checkedStyle.boxShadow).to.equal("none");

    // Every unchecked segment keeps the quiet resting treatment: transparent, quiet text, no
    // bolding, no shadow -- the props are scoped to [aria-checked='true'] only.
    const uncheckedStyle = getComputedStyle(unchecked!);
    expect(uncheckedStyle.backgroundColor).to.equal("rgba(0, 0, 0, 0)");
    expect(uncheckedStyle.color).to.equal(
      resolvedInShadow(el, "color: var(--lr-color-text-quiet)", "color")
    );
    expect(uncheckedStyle.fontWeight).to.not.equal("900");
    expect(uncheckedStyle.boxShadow).to.equal("none");
  });

  it("leaves the hover treatment of an UNCHECKED segment untouched -- the coupling the props exist to break", async () => {
    const el = await themed(overrides);
    const unchecked = segmentButtons(el)[0]!;
    const expected = resolvedInShadow(el, "color: var(--lr-color-text)", "color");
    try {
      await hoverUntilMatched(unchecked, "segment never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(unchecked).color === expected,
        "selected-state tokens leaked into the unchecked hover treatment"
      );
      expect(getComputedStyle(unchecked).color).to.equal(expected);
    } finally {
      await resetMouse();
    }
  });

  it("recolors the hover treatment on its own, without touching the checked segment", async () => {
    const el = await themed("--lr-segmented-hover-color: rgb(7, 8, 9);");
    const unchecked = segmentButtons(el)[0]!;
    const checked = segmentButtons(el)[1]!;
    try {
      await hoverUntilMatched(unchecked, "segment never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(unchecked).color === "rgb(7, 8, 9)",
        "segmented hover token did not reach the rendered unchecked segment"
      );
      expect(getComputedStyle(unchecked).color).to.equal("rgb(7, 8, 9)");
      expect(getComputedStyle(checked).color).to.equal(
        resolvedInShadow(el, "color: var(--lr-color-surface)", "color")
      );
      expect(getComputedStyle(checked).backgroundColor).to.equal(
        resolvedInShadow(
          el,
          "background: var(--lr-color-text)",
          "background-color"
        )
      );
    } finally {
      await resetMouse();
    }
  });

  it("renders the inverted checked pill when every prop is unset", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const checked = getComputedStyle(segmentButtons(el)[1]!);
    expect(checked.backgroundColor).to.equal(
      resolvedInShadow(
        el,
        "background: var(--lr-color-text)",
        "background-color"
      )
    );
    expect(checked.color).to.equal(
      resolvedInShadow(el, "color: var(--lr-color-surface)", "color")
    );
    expect(checked.fontWeight).to.equal(
      resolvedInShadow(
        el,
        "font-weight: var(--lr-font-weight-semibold)",
        "font-weight"
      )
    );
    // The selected thumb is resting chrome riding inside its own track, not a floating panel, so
    // it sits at the lowest step of the elevation scale rather than the mid one every site used to
    // share.
    expect(checked.boxShadow).to.equal(
      resolvedInShadow(el, "box-shadow: var(--lr-shadow-xs)", "box-shadow")
    );
  });

  it("is accessible with the selected-state props themed", async () => {
    const el = await themed(overrides);
    await expect(el).to.be.accessible();
  });
});

describe("active-state cssprops", () => {
  async function themed(style = ""): Promise<LyraSegmented> {
    // --lr-transition-fast is zeroed: a segment eases background-color and color, and every test
    // below reads "the background stayed transparent" straight after the pointer lands. Mid
    // transition that read still returns the RESTING value, so a hook that HAD leaked into the
    // hover fill would pass unnoticed.
    const scoped = `--lr-transition-fast: 0ms;${style}`;
    const wrapper = (await fixture(
      html`<div data-lr-theme-scope style=${scoped}>
        <lr-segmented .items=${items()} value="week"></lr-segmented>
      </div>`
    )) as HTMLElement;
    const el = wrapper.querySelector("lr-segmented") as LyraSegmented;
    await el.updateComplete;
    return el;
  }

  it("keeps the pre-hook active treatment when its props are unset", async () => {
    const el = await themed();
    const target = segmentButtons(el)[0]!;
    const expectedBackground = resolvedInShadow(
      el,
      "background: color-mix(in oklab, transparent, var(--lr-color-mix-partner) var(--lr-color-mix-active))",
      "background-color"
    );
    const expectedColor = resolvedInShadow(
      el,
      "color: var(--lr-segmented-hover-color, var(--lr-color-text))",
      "color"
    );

    try {
      await hoverUntilMatched(target, "segment never received the pointer hover state");
      // The colour poll comes FIRST: it is the proof that the hover treatment has actually
      // rendered, which is what makes the transparent-background assertion below a real one rather
      // than a read taken before the browser applied anything.
      await waitUntil(
        () => getComputedStyle(target).color === expectedColor,
        "hover text colour never rendered"
      );
      expect(getComputedStyle(target).backgroundColor).to.equal(
        "rgba(0, 0, 0, 0)"
      );
      expect(getComputedStyle(target).color).to.equal(expectedColor);

      await sendMouse({ type: "down" });
      await waitUntil(() => getComputedStyle(target).backgroundColor === expectedBackground, 'target background color never reached expectedBackground');
      expect(getComputedStyle(target).color).to.equal(expectedColor);
    } finally {
      await resetMouse();
    }
  });

  it("inherits active paint from an ancestor without recoloring hover or the checked segment", async () => {
    const el = await themed(
      "--lr-segmented-active-bg: rgb(12, 34, 56);" +
        "--lr-segmented-active-color: rgb(78, 90, 123);"
    );
    const [target, checked] = segmentButtons(el);
    const expectedHoverColor = resolvedInShadow(
      el,
      "color: var(--lr-segmented-hover-color, var(--lr-color-text))",
      "color"
    );
    const expectedCheckedBackground = resolvedInShadow(
      el,
      "background: var(--lr-color-text)",
      "background-color"
    );
    const expectedCheckedColor = resolvedInShadow(
      el,
      "color: var(--lr-color-surface)",
      "color"
    );

    try {
      await hoverUntilMatched(target!, "segment never received the pointer hover state");
      // Poll the hover colour before reading the fill, for the same reason as above: the rendered
      // hover treatment is what proves the pointer's effect landed.
      await waitUntil(
        () => getComputedStyle(target!).color === expectedHoverColor,
        "hover text colour never rendered"
      );
      expect(getComputedStyle(target!).backgroundColor).to.equal(
        "rgba(0, 0, 0, 0)"
      );
      expect(getComputedStyle(target!).color).to.equal(expectedHoverColor);

      await sendMouse({ type: "down" });
      await waitUntil(() => getComputedStyle(target!).backgroundColor === "rgb(12, 34, 56)", 'target background color never reached "rgb(12, 34, 56)"');
      await waitUntil(
        () => getComputedStyle(target!).color === "rgb(78, 90, 123)",
        'target text colour never reached "rgb(78, 90, 123)"'
      );
      expect(getComputedStyle(target!).color).to.equal("rgb(78, 90, 123)");
      expect(getComputedStyle(checked!).backgroundColor).to.equal(
        expectedCheckedBackground
      );
      expect(getComputedStyle(checked!).color).to.equal(expectedCheckedColor);
    } finally {
      await resetMouse();
    }
  });
});

describe("--lr-segmented-hover-bg / --lr-segmented-hover-shadow", () => {
  it("keeps the resting transparent background and absent shadow on hover when unset (regression)", async () => {
    const el = (await fixture(
      html`<lr-segmented data-lr-theme-scope style="--lr-transition-fast: 0ms" .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    const unchecked = segmentButtons(el)[0]!;
    const expectedHoverColor = resolvedInShadow(el, "color: var(--lr-color-text)", "color");
    try {
      await hoverUntilMatched(unchecked, "segment never received the pointer hover state");
      // color IS already known to change on hover (--lr-segmented-hover-color's existing default);
      // waiting for it confirms the pointer hover actually registered before asserting that
      // background/box-shadow, which this change adds hooks for, stayed exactly as they rested.
      await waitUntil(
        () => getComputedStyle(unchecked).color === expectedHoverColor,
        "segment never reported :hover"
      );
      expect(getComputedStyle(unchecked).backgroundColor).to.equal("rgba(0, 0, 0, 0)");
      expect(getComputedStyle(unchecked).boxShadow).to.equal("none");
    } finally {
      await resetMouse();
    }
  });

  it("overrides the hover background and shadow through the new hooks", async () => {
    const el = (await fixture(
      html`<lr-segmented data-lr-theme-scope
        style="
          --lr-transition-fast: 0ms;
          --lr-segmented-hover-bg: rgb(1, 2, 3);
          --lr-segmented-hover-shadow: 0 2px 4px rgba(0, 0, 0, 0.5);
        "
        .items=${items()}
      ></lr-segmented>`
    )) as LyraSegmented;
    const unchecked = segmentButtons(el)[0]!;
    const probe = document.createElement("span");
    probe.style.boxShadow = "0 2px 4px rgba(0, 0, 0, 0.5)";
    document.body.appendChild(probe);
    const expectedShadow = getComputedStyle(probe).boxShadow;
    document.body.removeChild(probe);
    try {
      await hoverUntilMatched(unchecked, "segment never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(unchecked).backgroundColor === "rgb(1, 2, 3)",
        "segmented hover-bg override never rendered"
      );
      expect(getComputedStyle(unchecked).backgroundColor).to.equal("rgb(1, 2, 3)");
      expect(getComputedStyle(unchecked).boxShadow).to.equal(expectedShadow);
    } finally {
      await resetMouse();
    }
  });
});

describe("segment hover/active paint transition", () => {
  it("declares a non-zero transition on background-color and color so the paint eases like lr-button", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    const segment = segmentButtons(el)[0]!;
    const computed = getComputedStyle(segment);
    expect(computed.transitionDuration).to.not.equal("0s");
    expect(computed.transitionProperty).to.include("background-color");
    expect(computed.transitionProperty).to.include("color");
  });

  it("leaves the resting background and color unchanged (unset-regression)", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    const segment = segmentButtons(el)[0]!;
    const computed = getComputedStyle(segment);
    expect(computed.backgroundColor).to.equal("rgba(0, 0, 0, 0)");
    expect(computed.color).to.equal(
      resolvedInShadow(el, "color: var(--lr-color-text-quiet)", "color")
    );
  });
});

describe("--lr-segmented-track-bg / --lr-segmented-track-border-color", () => {
  it("renders no background and the shared border token on the track when unset (regression)", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).backgroundColor).to.equal("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(base).borderColor).to.equal(
      resolvedInShadow(el, "border-color: var(--lr-color-border)", "border-color")
    );
  });

  it("themes the track background and border color through the new hooks", async () => {
    const el = (await fixture(
      html`<lr-segmented
        style="--lr-segmented-track-bg: rgb(4, 5, 6); --lr-segmented-track-border-color: rgb(7, 8, 9)"
        .items=${items()}
      ></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).backgroundColor).to.equal("rgb(4, 5, 6)");
    expect(getComputedStyle(base).borderColor).to.equal("rgb(7, 8, 9)");
  });

  it("inherits the track hooks from an ancestor", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="--lr-segmented-track-bg: rgb(10, 11, 12); --lr-segmented-track-border-color: rgb(13, 14, 15)">
        <lr-segmented .items=${items()}></lr-segmented>
      </div>
    `);
    const el = wrapper.querySelector("lr-segmented") as LyraSegmented;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).backgroundColor).to.equal("rgb(10, 11, 12)");
    expect(getComputedStyle(base).borderColor).to.equal("rgb(13, 14, 15)");
  });
});
