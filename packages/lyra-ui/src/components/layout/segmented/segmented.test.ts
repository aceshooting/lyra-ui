import { expectOutlineInsideClip } from '../../../../test/focus-outline.js';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import { html as litHtml } from "lit";
import "../../lr-segmented.js";
import type { LyraSegmented } from "../../lr-segmented.js";
import "../../lr-select.js";
import type { LyraSelect } from "../../lr-select.js";
import { hoverUntilMatched, resetMouse } from "../../../../test/wtr-mouse.js";
import { focusByKeyboard } from "../../../../test/wtr-focus.js";
import { enterForcedColors, setColorScheme, setForcedColors } from '../../../../test/wtr-media.js';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { items, segmentButtons } from '../../../../test/segmented-fixtures.js';

describe("lr-segmented", () => {
  it("renders role=radiogroup with one role=radio per item, aria-checked on the selected one", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute("role")).to.equal("radiogroup");
    const buttons = segmentButtons(el);
    expect(buttons.map((b) => b.getAttribute("role"))).to.deep.equal([
      "radio",
      "radio",
      "radio",
    ]);
    expect(buttons[1]!.getAttribute("aria-checked")).to.equal("true");
    expect(buttons[0]!.getAttribute("aria-checked")).to.equal("false");
  });

  it("uses roving tabindex -- only the selected item is tabbable", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    expect(buttons.map((b) => b.getAttribute("tabindex"))).to.deep.equal([
      "-1",
      "0",
      "-1",
    ]);
  });

  it('removes all group tab stops when disabled and restores the selected stop when enabled', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented disabled .items=${items()} value="week"></lr-segmented>`);
    expect(segmentButtons(el).map(button => button.tabIndex)).to.deep.equal([-1, -1, -1]);
    el.disabled = false;
    await el.updateComplete;
    expect(segmentButtons(el).map(button => button.tabIndex)).to.deep.equal([-1, 0, -1]);
  });

  it("makes the first item tabbable when no item is selected, so the radiogroup stays keyboard-reachable", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    expect(el.value).to.equal("");
    expect(buttons.map((b) => b.getAttribute("tabindex"))).to.deep.equal([
      "0",
      "-1",
      "-1",
    ]);
  });

  it("falls back to the first non-disabled item when nothing is selected", async () => {
    const withDisabled = [
      { ...items()[0]!, disabled: true },
      items()[1]!,
      items()[2]!,
    ];
    const el = (await fixture(
      html`<lr-segmented .items=${withDisabled}></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    expect(buttons.map((b) => b.getAttribute("tabindex"))).to.deep.equal([
      "-1",
      "0",
      "-1",
    ]);
  });

  it("selects on click and emits lr-change", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    setTimeout(() => buttons[2]!.click());
    const ev = await oneEvent(el, "lr-change");
    expect(ev.detail).to.deep.equal({ value: "month" });
    expect(el.value).to.equal("month");
  });

  it("disables the whole control: aria-disabled on the group and every segment, no selection or arrow movement", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day" disabled></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const buttons = segmentButtons(el);
    expect(el.disabled).to.be.true;
    expect(base.getAttribute("aria-disabled")).to.equal("true");
    expect(buttons.every((b) => b.getAttribute("aria-disabled") === "true")).to.be.true;

    let changes = 0;
    el.addEventListener("lr-change", () => changes++);
    buttons[2]!.click();
    buttons[0]!.focus();
    buttons[0]!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true })
    );
    await el.updateComplete;
    expect(el.value).to.equal("day");
    expect(changes).to.equal(0);

    el.disabled = false;
    await el.updateComplete;
    expect(base.getAttribute("aria-disabled")).to.equal("false");
    buttons[2]!.click();
    expect(el.value).to.equal("month");
  });

  it("does not re-emit lr-change when clicking the already-selected segment", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    let changeCount = 0;
    el.addEventListener("lr-change", () => changeCount++);
    buttons[1]!.click();
    await el.updateComplete;
    expect(el.value).to.equal("week");
    expect(changeCount).to.equal(0);
  });

  it("lets a forwarded host aria-label win on the radiogroup while retaining the label prop fallback", async () => {
    const labeled = (await fixture(
      html`<lr-segmented label="View" .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    const base1 = labeled.shadowRoot!.querySelector(
      '[part="base"]'
    ) as HTMLElement;
    expect(base1.getAttribute("aria-label")).to.equal("View");

    const forwarded = (await fixture(
      html`<lr-segmented
        aria-label="Forwarded label"
        .items=${items()}
      ></lr-segmented>`
    )) as LyraSegmented;
    const base2 = forwarded.shadowRoot!.querySelector(
      '[part="base"]'
    ) as HTMLElement;
    expect(base2.getAttribute("aria-label")).to.equal("Forwarded label");

    const hostOverride = (await fixture(
      html`<lr-segmented
        label="View"
        aria-label="Author label"
        .items=${items()}
      ></lr-segmented>`
    )) as LyraSegmented;
    const base3 = hostOverride.shadowRoot!.querySelector(
      '[part="base"]'
    ) as HTMLElement;
    expect(base3.getAttribute("aria-label")).to.equal("Author label");
  });

  it("preserves an explicitly empty host aria-label and restores the label fallback when removed", async () => {
    const el = (await fixture(
      html`<lr-segmented
        label="View choices"
        aria-label=""
        .items=${items()}
      ></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

    expect(base.hasAttribute("aria-label")).to.equal(true);
    expect(base.getAttribute("aria-label")).to.equal("");

    el.setAttribute("aria-label", "Author choices");
    await el.updateComplete;
    expect(base.getAttribute("aria-label")).to.equal("Author choices");

    el.removeAttribute("aria-label");
    await el.updateComplete;
    expect(base.getAttribute("aria-label")).to.equal("View choices");
  });

  it("is accessible", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    await expect(el).to.be.accessible();
  });

  it("is accessible when labeled via the label prop", async () => {
    const el = (await fixture(
      html`<lr-segmented
        label="View"
        .items=${items()}
        value="day"
      ></lr-segmented>`
    )) as LyraSegmented;
    await expect(el).to.be.accessible();
  });

  it("moves focus to the target item when its value contains a double-quote character", async () => {
    const withQuote = [
      { value: "a", label: "A" },
      { value: 'b"c', label: "B" },
      { value: "d", label: "D" },
    ];
    const el = (await fixture(
      html`<lr-segmented .items=${withQuote} value="a"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    buttons[0]!.focus();
    buttons[0]!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal('b"c');
    // Without escaping the value in the attribute-selector lookup, `focusItem()` throws before
    // reaching `.focus()`, so the target button never receives focus even though `value` updated.
    expect(el.shadowRoot!.activeElement === buttons[1]).to.equal(true);
  });

  it("uses first-valid-value-wins so duplicate choices cannot diverge from value events", async () => {
    const duplicateItems = [
      { value: "same", label: "First" },
      { value: "same", label: "Second" },
      { value: "other", label: "Third" },
    ];
    const el = (await fixture(
      html`<lr-segmented .items=${duplicateItems} value="same"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    expect(buttons).to.have.length(2);
    expect(buttons.map((button) => button.textContent?.trim())).to.deep.equal([
      "First",
      "Third",
    ]);
    expect(
      buttons.filter((button) => button.getAttribute("aria-checked") === "true")
    ).to.have.length(1);
    expect(buttons.filter((button) => button.tabIndex === 0)).to.have.length(1);
  });

  it("uses a bounded immutable realm-neutral schema snapshot and isolates hostile records", async () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const foreignArray = new frame.contentWindow!.Array();
    const hostile = {};
    Object.defineProperty(hostile, "value", {
      get(): never {
        throw new Error("hostile value");
      },
    });
    const source = { value: "safe", label: "Safe" };
    foreignArray.push(hostile, { value: "", label: "Empty identity" }, source, {
      value: "later",
      label: "Later",
      disabled: false,
    });
    const el = (await fixture(
      html`<lr-segmented .items=${foreignArray}></lr-segmented>`
    )) as LyraSegmented;
    frame.remove();

    source.label = "Caller mutation";
    expect(
      segmentButtons(el).map((button) => button.dataset["value"])
    ).to.deep.equal(["safe", "later"]);
    expect(el.items[0]!.label).to.equal("Safe");
    expect(Object.isFrozen(el.items)).to.be.true;
    expect(Object.isFrozen(el.items[0])).to.be.true;

    el.items = Array.from({ length: 260 }, (_, index) => ({
      value: `value-${index}`,
      label: `Value ${index}`,
    }));
    await el.updateComplete;
    expect(el.items).to.have.length(256);
    expect(segmentButtons(el)).to.have.length(256);
  });

  it("treats a revoked Proxy assigned to items as empty instead of throwing (Array.isArray itself throws)", async () => {
    const { proxy, revoke } = Proxy.revocable([{ value: "a", label: "A" }], {});
    revoke();
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    el.items = proxy as unknown as readonly { value: string; label: string }[];
    await el.updateComplete;
    expect(el.items).to.deep.equal([]);
    expect(segmentButtons(el)).to.have.length(0);
  });

  it("treats a source whose .length getter throws as empty instead of throwing", async () => {
    const hostileLength = new Proxy([{ value: "a", label: "A" }], {
      get(target, prop, receiver) {
        if (prop === "length") throw new Error("hostile length");
        return Reflect.get(target, prop, receiver);
      },
    });
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    el.items = hostileLength as unknown as readonly {
      value: string;
      label: string;
    }[];
    await el.updateComplete;
    expect(el.items).to.deep.equal([]);
    expect(segmentButtons(el)).to.have.length(0);
  });

  it("treats a wholly non-array items value as empty instead of throwing", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    el.items = { value: "day", label: "Day" } as unknown as readonly {
      value: string;
      label: string;
    }[];
    await el.updateComplete;
    expect(el.items).to.deep.equal([]);
    expect(segmentButtons(el)).to.have.length(0);
  });

  it("skips null/undefined/primitive entries within an otherwise valid items array", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    el.items = [
      null,
      undefined,
      "not-an-object",
      42,
      { value: "kept", label: "Kept" },
    ] as unknown as readonly { value: string; label: string }[];
    await el.updateComplete;
    expect(el.items).to.deep.equal([{ value: "kept", label: "Kept" }]);
    expect(segmentButtons(el)).to.have.length(1);
  });

  it("reconciles and rehomes focus when the selected item is disabled in place", async () => {
    const mutableItems = items();
    const el = (await fixture(
      html`<lr-segmented .items=${mutableItems} value="week"></lr-segmented>`
    )) as LyraSegmented;
    let buttons = segmentButtons(el);
    buttons[1]!.focus();

    mutableItems[1]!.disabled = true;
    el.items = [...mutableItems];
    await el.updateComplete;
    buttons = segmentButtons(el);

    expect(buttons[1]!.getAttribute("aria-checked")).to.equal("false");
    expect(buttons[1]!.tabIndex).to.equal(-1);
    expect(buttons.filter((button) => button.tabIndex === 0)).to.have.length(1);
    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset["index"]
    ).to.equal("0");
  });});

describe("item icon", () => {
  it("renders no [part=segment-icon] when items have no icon", async () => {
    const items = [
      { value: "a", label: "A" },
      { value: "b", label: "B" },
    ];
    const el = (await fixture(
      html`<lr-segmented .items=${items} value="a"></lr-segmented>`
    )) as LyraSegmented;
    expect(
      el.shadowRoot!.querySelectorAll('[part="segment-icon"]').length
    ).to.equal(0);
  });

  it("renders item.icon before the label when set", async () => {
    const items = [
      { value: "a", label: "A", icon: litHtml`<span class="dot"></span>` },
      { value: "b", label: "B" },
    ];
    const el = (await fixture(
      html`<lr-segmented .items=${items} value="a"></lr-segmented>`
    )) as LyraSegmented;
    const button = el.shadowRoot!.querySelector('[part="segment"]')!;
    const icon = button.querySelector('[part="segment-icon"]');
    expect(icon != null).to.equal(true);
    expect(icon!.querySelector(".dot")).to.exist;
    const children = Array.from(button.children);
    const labelIndex = children.findIndex(
      (c) => c.getAttribute("part") === "segment-label"
    );
    expect(children.indexOf(icon as Element)).to.be.lessThan(labelIndex);
  });

  it("keeps interactive item icons decorative and unfocusable inside their radio", async () => {
    const root = await fixture(html`
      <div>
        <button id="outside" type="button">Outside</button>
        <lr-segmented></lr-segmented>
      </div>
    `);
    const outside = root.querySelector<HTMLButtonElement>("#outside")!;
    const el = root.querySelector<LyraSegmented>("lr-segmented")!;
    el.items = [
      {
        value: "day",
        label: "Day",
        icon: litHtml`<button id="nested-segment-icon" type="button">Nested action</button>`,
      },
      { value: "week", label: "Week" },
    ];
    el.value = "day";
    el.label = "View choices";
    await el.updateComplete;

    const icon = el.shadowRoot!.querySelector<HTMLElement>(
      '[part="segment-icon"]'
    );
    const nested = el.shadowRoot!.querySelector<HTMLElement>(
      "#nested-segment-icon"
    )!;
    outside.focus();
    nested.focus();

    expect(icon?.inert ?? false).to.equal(true);
    expect(root.ownerDocument.activeElement?.id).to.equal("outside");
    expect(el.shadowRoot!.activeElement?.id ?? null).to.not.equal(
      "nested-segment-icon"
    );
    await expect(el).to.be.accessible();
  });

  it("repaints a non-disabled, non-checked segment on :hover and lets a consumer ::part(segment):hover override win", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-segmented id="plain" .items=${items()} value="week"></lr-segmented>
        <lr-segmented id="themed" .items=${items()} value="week"></lr-segmented>
      </div>
    `);
    const plain = wrapper.querySelector<LyraSegmented>('#plain')!;
    const themed = wrapper.querySelector<LyraSegmented>('#themed')!;
    await Promise.all([plain.updateComplete, themed.updateComplete]);
    const unchecked = (el: LyraSegmented): HTMLElement =>
      el.shadowRoot!.querySelector<HTMLElement>('[part="segment"][aria-checked="false"]:not([aria-disabled="true"])')!;
    try {
      const segment = unchecked(plain);
      const rest = getComputedStyle(segment).color;
      await hoverUntilMatched(segment, 'segment never matched :hover');
      await waitUntil(
        () => getComputedStyle(segment).color !== rest,
        'segment did not repaint on :hover'
      );

      const sheet = new CSSStyleSheet();
      sheet.replaceSync('lr-segmented#themed::part(segment):hover { background-color: rgb(7, 8, 9); }');
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      try {
        const overridden = unchecked(themed);
        await hoverUntilMatched(overridden, 'themed segment never matched :hover');
        await waitUntil(
          () => getComputedStyle(overridden).backgroundColor === 'rgb(7, 8, 9)',
          'a consumer ::part(segment):hover override must win without !important'
        );
      } finally {
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter((adopted) => adopted !== sheet);
      }
    } finally {
      await resetMouse();
    }
  });});

describe("track height", () => {
  const sizes = ["2xs", "xs", "s", "m", "l", "xl"] as const;

  async function track(size: string, style = ""): Promise<HTMLElement> {
    const wrapper = (await fixture(
      html`<div style=${style}>
        <lr-segmented
          size=${size}
          .items=${items()}
          value="week"
        ></lr-segmented>
      </div>`
    )) as HTMLElement;
    const el = wrapper.querySelector("lr-segmented") as LyraSegmented;
    await el.updateComplete;
    return el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  }

  it("pins the track to an exact height at every size tier", async () => {
    for (const size of sizes) {
      const base = await track(size, "--lr-segmented-track-height: 40px;");
      expect(getComputedStyle(base).minBlockSize, size).to.equal("40px");
      expect(base.getBoundingClientRect().height, size).to.be.closeTo(40, 0.5);
    }
  });

  it("keeps each tier's own min-height floor when the exact-height hatch is unset", async () => {
    // The hatch must stay *genuinely undeclared* -- a `:host { --lr-segmented-track-height: auto }`
    // declaration would be a valid value that always wins, making the per-tier
    // --lr-segmented-track-min-height fallback dead code (the trap lr-select fell into).
    // The shared ladder's own heights (internal/sizes.styles.ts), not a scale of this component's
    // own -- the 2xs track floor is the ladder's 1.25rem. The segments themselves keep their
    // separate 24px WCAG 2.5.8 floor, so the rendered track is still a
    // conformant row of targets; see the target-size test below.
    const floors = new Map([
      ["2xs", "20px"],
      ["xs", "24px"],
      ["s", "32px"],
      ["m", "36px"],
      ["l", "40px"],
      ["xl", "56px"],
    ]);
    for (const size of sizes) {
      const base = await track(size);
      expect(getComputedStyle(base).minBlockSize, size).to.equal(
        floors.get(size)
      );
    }
  });

  it("inherits a min-height override while the exact height is unset and lets the host win", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="--lr-segmented-track-min-height: 44px">
        <lr-segmented size="s" .items=${items()}></lr-segmented>
      </div>
    `);
    const el = wrapper.querySelector("lr-segmented") as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).minBlockSize).to.equal("44px");

    el.style.setProperty("--lr-segmented-track-min-height", "46px");
    expect(getComputedStyle(base).minBlockSize).to.equal("46px");
  });
});

describe("size", () => {
  async function sizedTrack(size: string): Promise<HTMLElement> {
    const el = (await fixture(
      html`<lr-segmented
        size=${size}
        .items=${items()}
        value="week"
      ></lr-segmented>`
    )) as LyraSegmented;
    await el.updateComplete;
    return el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  }

  it('defaults to size="m", matching lr-input/lr-select/lr-combobox\'s shared 36px default-tier floor', async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    expect(el.size).to.equal("m");
    expect(el.getAttribute("size")).to.equal("m");
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).minBlockSize).to.equal("36px");
  });

  it('matches <lr-select size="s">\'s control height at size="s"', async () => {
    const segmented = (await fixture(
      html`<lr-segmented size="s" .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    const select = (await fixture(
      html`<lr-select size="s"></lr-select>`
    )) as LyraSelect;
    const segmentedBase = segmented.shadowRoot!.querySelector(
      '[part="base"]'
    ) as HTMLElement;
    const selectTrigger = select.shadowRoot!.querySelector(
      '[part="trigger"]'
    ) as HTMLElement;
    expect(getComputedStyle(segmentedBase).minBlockSize).to.equal(
      getComputedStyle(selectTrigger).minBlockSize
    );
  });

  it("reflects size as a host attribute for every tier", async () => {
    const el = (await fixture(
      html`<lr-segmented size="xl" .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    expect(el.getAttribute("size")).to.equal("xl");
  });

  it("accepts the Web Awesome size spellings at the same geometry", async () => {
    // `size` is the library's shared LyraSize now, so `small`/`medium`/`large` render exactly as
    // `s`/`m`/`l` -- a Web Awesome migration is a tag rename with no attribute rewrite.
    for (const [alias, step] of [
      ["small", "s"],
      ["medium", "m"],
      ["large", "l"],
    ] as const) {
      const aliasBase = await sizedTrack(alias);
      const stepBase = await sizedTrack(step);
      expect(getComputedStyle(aliasBase).minBlockSize, alias).to.equal(
        getComputedStyle(stepBase).minBlockSize
      );
      expect(
        aliasBase.getBoundingClientRect().height,
        `${alias} height`
      ).to.be.closeTo(stepBase.getBoundingClientRect().height, 0.5);
    }
  });

  it('grows the rendered track from size="s" to size="l"', async () => {
    const small = await sizedTrack("s");
    const large = await sizedTrack("l");
    expect(large.getBoundingClientRect().height).to.be.greaterThan(
      small.getBoundingClientRect().height
    );
  });

  it("keeps segment targets at least 24px in compact themes at every tier", async () => {
    const narrowItems = [
      { value: "i", label: "I" },
      { value: "j", label: "J" },
    ];
    for (const size of ["2xs", "xs", "s", "m", "l", "xl", "small", "medium", "large"] as const) {
      const el = (await fixture(
        html`<lr-segmented
          size=${size}
          style="--lr-segmented-segment-padding: 0; --lr-segmented-track-min-height: 20px"
          .items=${narrowItems}
          value="i"
        ></lr-segmented>`
      )) as LyraSegmented;
      const buttons = segmentButtons(el);
      const rects = buttons.map((button) => button.getBoundingClientRect());
      for (const rect of rects) {
        expect(rect.width, `${size} width`).to.be.at.least(24);
        expect(rect.height, `${size} height`).to.be.at.least(24);
      }
      const centers = rects.map((rect) => rect.left + rect.width / 2);
      expect(
        centers[1]! - centers[0]!,
        `${size} adjacent centers`
      ).to.be.at.least(24);
    }
  });
});

describe("focus rehoming under a hostile DOM", () => {
  it("survives a re-render when ShadowRoot.activeElement itself throws", async () => {
    // The regression this guards: willUpdate() read (this.renderRoot as ShadowRoot).activeElement
    // to decide focus rehoming after an items change. Under happy-dom -- the DOM a large share of
    // consumers get from Vitest -- that getter THROWS when the document has no active element, and
    // optional chaining is no defence because the throw happens inside the getter. Since the read
    // sits in willUpdate(), it surfaced as an unhandled rejection on every affected re-render.
    // Assertions could still pass while the runner exited non-zero.
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const root = el.shadowRoot!;
    Object.defineProperty(root, "activeElement", {
      configurable: true,
      get(): never {
        throw new TypeError(
          "Cannot read properties of undefined (reading 'getRootNode')"
        );
      },
    });
    try {
      el.items = [...items(), { value: "year", label: "Year" }];
      await el.updateComplete;
      expect(segmentButtons(el).length).to.equal(4);
    } finally {
      delete (root as unknown as Record<string, unknown>)["activeElement"];
    }
  });

  it("still rehomes focus normally when the getter works", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    segmentButtons(el)[0]!.focus();
    el.items = [...items(), { value: "year", label: "Year" }];
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
      "segment"
    );
  });
});

describe("lr-segmented rebinding", () => {
  it("keeps the snapshot and a focused non-tabbable segment when the same items array is rebound", async () => {
    const source = items();
    const el = (await fixture(
      html`<lr-segmented .items=${source} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const snapshot = el.items;
    await focusByKeyboard(segmentButtons(el)[0]!);
    el.items = source;
    await el.updateComplete;
    expect(el.items === snapshot).to.equal(true);
    expect(el.shadowRoot!.activeElement?.getAttribute("data-value")).to.equal("day");
    el.items = [...source];
    expect(el.items === snapshot).to.equal(false);
  });
});

describe("lr-segmented activation event", () => {
  it("fires lr-activate without lr-change when the already-selected segment is clicked again", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    let changeCount = 0;
    el.addEventListener("lr-change", () => changeCount++);
    setTimeout(() => buttons[1]!.click());
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail).to.deep.equal({ value: "week" });
    expect(el.value).to.equal("week");
    expect(changeCount, "re-activation is not a value change").to.equal(0);
  });

  it("fires lr-activate without lr-change when the focused, already-selected segment is re-activated from the keyboard", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    segmentButtons(el)[0]!.focus();
    const focused = el.shadowRoot!.activeElement as HTMLElement;
    expect(
      focused.dataset["value"],
      "the keyboard case is driven from the genuinely focused segment"
    ).to.equal("day");
    let changeCount = 0;
    el.addEventListener("lr-change", () => changeCount++);
    setTimeout(() =>
      focused.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Home",
          bubbles: true,
          cancelable: true,
        })
      )
    );
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail).to.deep.equal({ value: "day" });
    expect(
      changeCount,
      "Home on an already-first selection is not a value change"
    ).to.equal(0);
  });

  it("fires lr-change before lr-activate when the activation does change the value", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    const order: string[] = [];
    el.addEventListener("lr-change", () => order.push("lr-change"));
    el.addEventListener("lr-activate", () =>
      order.push("lr-activate")
    );
    setTimeout(() => segmentButtons(el)[2]!.click());
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail).to.deep.equal({ value: "month" });
    expect(el.value).to.equal("month");
    expect(order).to.deep.equal(["lr-change", "lr-activate"]);
  });

  it("bubbles and is composed so a host outside the shadow tree sees it, and is not cancelable", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    const seen: {
      bubbles: boolean;
      composed: boolean;
      cancelable: boolean;
    }[] = [];
    const listener = (event: Event): void => {
      seen.push({
        bubbles: event.bubbles,
        composed: event.composed,
        cancelable: event.cancelable,
      });
    };
    document.addEventListener("lr-activate", listener);
    try {
      segmentButtons(el)[1]!.click();
      await el.updateComplete;
    } finally {
      document.removeEventListener("lr-activate", listener);
    }
    expect(seen).to.deep.equal([
      { bubbles: true, composed: true, cancelable: false },
    ]);
  });

  it("stays silent when a disabled segment is clicked", async () => {
    const withDisabled = [
      items()[0]!,
      { ...items()[1]!, disabled: true },
      items()[2]!,
    ];
    const el = (await fixture(
      html`<lr-segmented .items=${withDisabled} value="day"></lr-segmented>`
    )) as LyraSegmented;
    const seen: string[] = [];
    el.addEventListener("lr-activate", () =>
      seen.push("lr-activate")
    );
    el.addEventListener("lr-change", () => seen.push("lr-change"));
    segmentButtons(el)[1]!.click();
    await el.updateComplete;
    expect(seen).to.deep.equal([]);
    expect(el.value).to.equal("day");
  });

  it("reports the direction-resolved target under dir=\"rtl\"", async () => {
    const el = (await fixture(
      html`<lr-segmented dir="rtl" .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    segmentButtons(el)[0]!.focus();
    const focused = el.shadowRoot!.activeElement as HTMLElement;
    setTimeout(() =>
      focused.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowLeft",
          bubbles: true,
          cancelable: true,
        })
      )
    );
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail, "ArrowLeft is forward under rtl").to.deep.equal({
      value: "week",
    });
  });

  it("keeps firing after the element is removed and re-appended", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const parent = el.parentNode!;
    parent.removeChild(el);
    parent.appendChild(el);
    await el.updateComplete;
    setTimeout(() => segmentButtons(el)[1]!.click());
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail).to.deep.equal({ value: "week" });
  });

  it("reports the surviving segment after the items array shrinks under the selection", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="month"></lr-segmented>`
    )) as LyraSegmented;
    el.items = [items()[0]!];
    await el.updateComplete;
    const only = segmentButtons(el)[0]!;
    only.focus();
    setTimeout(() =>
      only.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowRight",
          bubbles: true,
          cancelable: true,
        })
      )
    );
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail).to.deep.equal({ value: "day" });
  });

  it("stays silent for a programmatic value assignment and for an items swap that re-derives the selection", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    let activateCount = 0;
    el.addEventListener("lr-activate", () => activateCount++);

    el.value = "month";
    await el.updateComplete;
    expect(el.value, "the assignment still lands").to.equal("month");
    expect(
      activateCount,
      "a host writing `value` is not a user activation"
    ).to.equal(0);

    el.items = [...items(), { value: "year", label: "Year" }];
    await el.updateComplete;
    expect(el.value, "the items swap keeps the selection").to.equal("month");
    expect(
      activateCount,
      "re-deriving selectedItem in willUpdate() is not a user activation"
    ).to.equal(0);
  });
});

it('keeps a focused segment ring inside the scrolling track', async () => {
  const el = await fixture<LyraSegmented>(html`
    <lr-segmented data-lr-theme-scope style="--lr-theme-focus-ring-width: 5px" .items=${items()} value="week"></lr-segmented>
  `);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const segments = segmentButtons(el);
  for (const segment of [segments[0]!, segments[segments.length - 1]!]) {
    await focusByKeyboard(segment);
    expectOutlineInsideClip(segment, base);
  }
});

it('delegates host focus and activation to the enabled roving segment', async () => {
  const el = await fixture<LyraSegmented>(html`<lr-segmented value="b"
    .items=${[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]}></lr-segmented>`);
  el.focus({ preventScroll: true });
  const button = el.shadowRoot!.querySelector('[tabindex="0"]')!;
  expect(el.shadowRoot!.activeElement === button).to.equal(true);
  let activated = '';
  el.addEventListener('lr-activate', event => { activated = (event as CustomEvent<{value: string}>).detail.value; }, { once: true });
  el.click();
  expect(activated).to.equal('b');
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  el.disabled = true;
  await el.updateComplete;
  el.focus();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it('supports axis-specific segment min sizes with min-size fallback, icon-only mode, and segment border token', async () => {
  const el = await fixture<LyraSegmented>(html`
    <lr-segmented
      data-lr-theme-scope
      style="--lr-transition-fast: 0ms"
      .items=${[
        { value: 'a', label: 'Alpha', icon: '★' },
        { value: 'b', label: 'Beta', icon: '●' },
      ]}
      value="a"
    ></lr-segmented>
  `);
  await el.updateComplete;
  const first = segmentButtons(el)[0]!;
  const label = first.querySelector<HTMLElement>('[part="segment-label"]')!;
  const icon = first.querySelector<HTMLElement>('[part="segment-icon"]')!;
  // Unset regression: label stays visible, border stays none, min sizes floor at 24px.
  expect(label.getBoundingClientRect().width).to.be.greaterThan(4);
  expect(getComputedStyle(first).borderTopStyle).to.equal('none');
  expect(getComputedStyle(first).minInlineSize).to.equal('24px');
  expect(getComputedStyle(first).minBlockSize).to.equal('24px');

  // Legacy shorthand fallback applies to both axes.
  el.style.setProperty('--lr-segmented-segment-min-size', '36px');
  expect(getComputedStyle(first).minInlineSize).to.equal('36px');
  expect(getComputedStyle(first).minBlockSize).to.equal('36px');

  // Axis-specific overrides win independently over the shorthand fallback.
  el.style.setProperty('--lr-segmented-segment-min-block-size', '40px');
  el.style.setProperty('--lr-segmented-segment-min-inline-size', '52px');
  el.style.setProperty('--lr-segmented-segment-border', '1px solid rgb(10, 20, 30)');
  expect(getComputedStyle(first).minBlockSize).to.equal('40px');
  expect(getComputedStyle(first).minInlineSize).to.equal('52px');
  expect(getComputedStyle(first).borderTopStyle).to.equal('solid');
  expect(getComputedStyle(first).borderTopColor).to.equal('rgb(10, 20, 30)');

  // icon-only hides label visually while preserving its accessible name and dropping icon margin.
  el.iconOnly = true;
  await el.updateComplete;
  expect(el.hasAttribute('icon-only')).to.equal(true);
  expect(label.getBoundingClientRect().width).to.be.at.most(1);
  expect(getComputedStyle(icon).marginInlineEnd).to.equal('0px');
  expect(first.textContent?.trim()).to.include('Alpha');
  await expect(el).to.be.accessible();
});

it('maintains forced-colors focus contrast, unselected hover outline, and disabled GrayText', async () => {
  const { setForcedColors } = await import('../../../../test/wtr-media.js');
  const { hoverUntilMatched, resetMouse } = await import('../../../../test/wtr-mouse.js');
  const el = await fixture<LyraSegmented>(html`
    <lr-segmented
      data-lr-theme-scope
      style="--lr-transition-fast: 0ms"
      .items=${[
        { value: 'a', label: 'Alpha' },
        { value: 'b', label: 'Beta' },
        { value: 'c', label: 'Gamma', disabled: true },
      ]}
      value="a"
    ></lr-segmented>
  `);
  await el.updateComplete;
  const [checked, unselected, disabled] = segmentButtons(el);
  await setForcedColors('active');
  try {
    await focusByKeyboard(checked!);
    const probe = document.createElement('span');
    probe.style.outline = '1px solid HighlightText';
    probe.style.color = 'GrayText';
    el.parentElement!.append(probe);
    const expected = getComputedStyle(probe);
    expect(getComputedStyle(checked!).outlineColor).to.equal(expected.outlineColor);
    await hoverUntilMatched(unselected!, 'unselected segment hover');
    expect(getComputedStyle(unselected!).outlineStyle).to.equal('solid');
    expect(getComputedStyle(disabled!).color).to.equal(expected.color);
    expect(getComputedStyle(disabled!).opacity).to.equal('1');
    probe.remove();
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('opts the checked segment and its label out of forced-colors backplate adjustment in dark forced colors', async () => {
  const el = await fixture<LyraSegmented>(html`
    <lr-segmented
      data-lr-theme-scope
      style="--lr-transition-fast: 0ms"
      .items=${[
        { value: 'a', label: 'Alpha' },
        { value: 'b', label: 'Beta' },
      ]}
      value="a"
    ></lr-segmented>
  `);
  await el.updateComplete;
  const [checked, unselected] = segmentButtons(el);
  const checkedLabel = checked!.querySelector<HTMLElement>('[part="segment-label"]')!;
  const unselectedLabel = unselected!.querySelector<HTMLElement>('[part="segment-label"]')!;
  if (!(await enterForcedColors())) return;
  try {
    await setColorScheme('dark');
    const probe = document.createElement('span');
    probe.style.setProperty('forced-color-adjust', 'none');
    probe.style.backgroundColor = 'Highlight';
    probe.style.color = 'HighlightText';
    el.parentElement!.append(probe);
    const expected = getComputedStyle(probe);
    expect(getComputedStyle(checked!).backgroundColor).to.equal(expected.backgroundColor);
    expect(getComputedStyle(checkedLabel).color).to.equal(expected.color);
    if (CSS.supports('forced-color-adjust', 'none')) {
      expect(getComputedStyle(checked!).forcedColorAdjust).to.equal('none');
      expect(getComputedStyle(checkedLabel).forcedColorAdjust).to.equal('none');
      expect(getComputedStyle(unselected!).forcedColorAdjust).to.equal('auto');
      expect(getComputedStyle(unselectedLabel).forcedColorAdjust).to.equal('auto');
    }
    probe.remove();
  } finally {
    await setColorScheme('no-preference');
    await setForcedColors('none');
  }
});

it('vertically centers a 1em inline SVG item icon with its segment label', async () => {
  const svgIcon = litHtml`<svg width="1em" height="1em" viewBox="0 0 16 16"><rect width="16" height="16"></rect></svg>`;
  for (const [placement, dir] of [
    ['start', 'ltr'],
    ['end', 'ltr'],
    ['start', 'rtl'],
  ] as const) {
    const el = await fixture<LyraSegmented>(html`
      <lr-segmented
        size="s"
        icon-placement=${placement}
        dir=${dir}
        .items=${[
          { value: 'a', label: 'Alpha', icon: svgIcon },
          { value: 'b', label: 'Beta', icon: svgIcon },
        ]}
        value="a"
      ></lr-segmented>
    `);
    await el.updateComplete;
    const segment = segmentButtons(el)[0]!;
    const svg = segment.querySelector<SVGSVGElement>('[part="segment-icon"] svg')!;
    const label = segment.querySelector<HTMLElement>('[part="segment-label"]')!;
    const svgRect = svg.getBoundingClientRect();
    const labelRect = label.getBoundingClientRect();
    const svgMid = svgRect.top + svgRect.height / 2;
    const labelMid = labelRect.top + labelRect.height / 2;
    expect(Math.abs(svgMid - labelMid), `${placement}/${dir} svg vs label vertical midpoint`).to.be.at.most(1);
    expect(getComputedStyle(segment).alignItems).to.equal('center');
  }
});

it('floors segment min-block-size at 44px on coarse pointers while keeping segment size overrides authoritative', async () => {
  const el = await fixture<LyraSegmented>(html`
    <lr-segmented size="s" .items=${items()} value="day"></lr-segmented>
  `);
  await el.updateComplete;
  const first = segmentButtons(el)[0]!;
  const restore = forceCoarsePointer(el);
  try {
    expect(getComputedStyle(first).minBlockSize).to.equal('44px');
    expect(first.getBoundingClientRect().height).to.be.at.least(44);

    el.style.setProperty('--lr-segmented-segment-min-block-size', '36px');
    expect(getComputedStyle(first).minBlockSize).to.equal('36px');

    el.style.setProperty('--lr-segmented-segment-min-block-size', '52px');
    expect(getComputedStyle(first).minBlockSize).to.equal('52px');

    el.style.removeProperty('--lr-segmented-segment-min-block-size');
    el.style.setProperty('--lr-segmented-segment-min-size', '38px');
    expect(getComputedStyle(first).minBlockSize).to.equal('38px');

    el.style.setProperty('--lr-segmented-segment-min-size', '12px');
    expect(getComputedStyle(first).minBlockSize).to.equal('24px');
  } finally {
    restore();
  }
});

it('keeps segment widths, sibling positions and track height stable by 0px across selection toggles', async () => {
  for (const layout of ['scroll', 'wrap', 'grid'] as const) {
    const el = await fixture<LyraSegmented>(html`
      <div style="inline-size: 280px">
        <lr-segmented
          layout=${layout}
          .items=${[
            { value: 'overview', label: 'Overview' },
            { value: 'analytics', label: 'Analytics' },
            { value: 'deployments', label: 'Deployments' },
          ]}
          value="overview"
        ></lr-segmented>
      </div>
    `);
    const seg = el.querySelector<LyraSegmented>('lr-segmented')!;
    await seg.updateComplete;
    const track = seg.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const buttons = segmentButtons(seg);
    expect(buttons[0]!.querySelector('[part="segment-label"]')!.textContent).to.equal('Overview');
    const beforeTrack = track.getBoundingClientRect();
    const beforeButtons = buttons.map((button) => button.getBoundingClientRect());

    seg.value = 'deployments';
    await seg.updateComplete;
    const afterTrack = track.getBoundingClientRect();
    const afterButtons = buttons.map((button) => button.getBoundingClientRect());

    expect(Math.abs(afterTrack.width - beforeTrack.width), `${layout} track width`).to.be.at.most(0.1);
    expect(Math.abs(afterTrack.height - beforeTrack.height), `${layout} track height`).to.be.at.most(0.1);
    for (let i = 0; i < buttons.length; i += 1) {
      expect(Math.abs(afterButtons[i]!.left - beforeButtons[i]!.left), `${layout} left[${i}]`).to.be.at.most(0.1);
      expect(Math.abs(afterButtons[i]!.width - beforeButtons[i]!.width), `${layout} width[${i}]`).to.be.at.most(0.1);
      expect(Math.abs(afterButtons[i]!.height - beforeButtons[i]!.height), `${layout} height[${i}]`).to.be.at.most(0.1);
    }
  }
});

it('delegates segment clicks through the container for nested targets while ignoring gaps and disabled items', async () => {
  const el = await fixture<LyraSegmented>(html`
    <lr-segmented
      .items=${[
        { value: 'day', label: 'Day', icon: '☀' },
        { value: 'week', label: 'Week', disabled: true, icon: '📅' },
        { value: 'month', label: 'Month', icon: '🌙' },
      ]}
      value="day"
    ></lr-segmented>
  `);
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const buttons = segmentButtons(el);
  const events: string[] = [];
  el.addEventListener('lr-change', (event) => {
    events.push((event as CustomEvent<{ value: string }>).detail.value);
  });

  // Clicking the container gap outside any segment is a clean no-op.
  base.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect([el.value, events]).to.deep.equal(['day', []]);

  // Clicking a nested span inside a disabled segment is ignored.
  buttons[1]!.querySelector<HTMLElement>('.segment-label-text')!.click();
  await el.updateComplete;
  expect([el.value, events]).to.deep.equal(['day', []]);

  // Clicking nested label text inside an enabled segment selects it via container delegation.
  buttons[2]!.querySelector<HTMLElement>('.segment-label-text')!.click();
  await el.updateComplete;
  expect([el.value, events]).to.deep.equal(['month', ['month']]);

  // Clicking a nested icon inside an enabled segment selects it even when composed.
  buttons[0]!.querySelector<HTMLElement>('[part="segment-icon"]')!.dispatchEvent(
    new MouseEvent('click', { bubbles: true, composed: true }),
  );
  await el.updateComplete;
  expect([el.value, events]).to.deep.equal(['day', ['month', 'day']]);

  // Disabled host ignores nested clicks.
  el.disabled = true;
  await el.updateComplete;
  buttons[2]!.querySelector<HTMLElement>('.segment-label-text')!.click();
  await el.updateComplete;
  expect([el.value, events]).to.deep.equal(['day', ['month', 'day']]);
});
