import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-virtual-list.js';
import { type LyraVirtualList } from '../../lr-virtual-list.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';

const numberKey = (item: unknown) => item as number;

const renderText = (item: unknown, index: number) =>
  html`item ${item}#${index}`;

describe("aria-label forwarding", () => {
  it('forwards a host-level aria-label onto the internal role="list" element', async () => {
    const el = (await fixture(
      html`<lr-virtual-list
        aria-label="Recent activity"
        .items=${[1, 2, 3]}
        .renderItem=${renderText}
        .keyFunction=${numberKey}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
    ).to.equal("Recent activity");
  });

  it("preserves an explicitly empty host aria-label and removes it from the semantic owner when cleared", async () => {
    const el = (await fixture(
      html`<lr-virtual-list
        aria-label="Recent activity"
        .items=${[1, 2, 3]}
        .renderItem=${renderText}
        .keyFunction=${numberKey}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(base.getAttribute("aria-label")).to.equal("Recent activity");

    el.setAttribute("aria-label", "");
    await el.updateComplete;
    expect(base.getAttribute("aria-label")).to.equal("");

    el.removeAttribute("aria-label");
    await el.updateComplete;
    expect(base.hasAttribute("aria-label")).to.be.false;
  });

  it("has no aria-label on the internal element when the host has none", async () => {
    const el = (await fixture(
      html`<lr-virtual-list
        .items=${[1, 2, 3]}
        .renderItem=${renderText}
        .keyFunction=${numberKey}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.hasAttribute("aria-label")
    ).to.be.false;
  });
});

describe("hover-outline cssprops", () => {
  async function themed(style = ""): Promise<{
    el: LyraVirtualList;
    base: HTMLElement;
  }> {
    const wrapper = (await fixture(
      html`<div style=${style}>
        <lr-virtual-list
          style="--lr-virtual-list-height:200px"
          .items=${[1, 2, 3]}
          .renderItem=${renderText}
          .keyFunction=${numberKey}
        ></lr-virtual-list>
      </div>`
    )) as HTMLElement;
    const el = wrapper.querySelector("lr-virtual-list") as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();
    return {
      el,
      base: el.shadowRoot!.querySelector('[part="base"]') as HTMLElement,
    };
  }

  // Both tests below land the pointer with hoverUntilMatched() instead of computing a position and
  // dispatching one move: `sendMouse` resolves when the synthesized command completes, not when
  // the browser processed the resulting native pointer event, and a windowed list whose rows settle
  // late moves the viewport out from under an already-dispatched position. hoverUntilMatched()
  // re-reads the rect and re-dispatches until `:hover` really matches (docs/agents/testing.md).

  it("keeps the pre-hook hover outline when each scoped property is unset", async () => {
    const { el, base } = await themed();
    const expectedWidth = resolvedInShadow(
      el,
      "outline-width: var(--lr-border-width-thin)",
      "outline-width"
    );
    const expectedColor = resolvedInShadow(
      el,
      "outline-color: var(--lr-color-border-strong)",
      "outline-color"
    );
    const expectedOffset = resolvedInShadow(
      el,
      "outline-offset: calc(-1 * var(--lr-border-width-thin))",
      "outline-offset"
    );

    try {
      await hoverUntilMatched(
        base,
        "the list viewport never took the pointer"
      );
      await waitUntil(
        () => getComputedStyle(base).outlineStyle === "solid",
        "the hovered list viewport never painted its outline"
      );
      const hovered = getComputedStyle(base);
      expect(hovered.outlineWidth).to.equal(expectedWidth);
      expect(hovered.outlineStyle).to.equal("solid");
      expect(hovered.outlineColor).to.equal(expectedColor);
      expect(hovered.outlineOffset).to.equal(expectedOffset);
    } finally {
      await resetMouse();
    }
  });

  it("inherits independent hover outline longhands and keeps that preview unchanged while pressed", async () => {
    const { base } = await themed(
      "--lr-virtual-list-hover-outline-width: 3px;" +
        "--lr-virtual-list-hover-outline-style: dashed;" +
        "--lr-virtual-list-hover-outline-color: rgb(12, 34, 56);" +
        "--lr-virtual-list-hover-outline-offset: -2px;"
    );

    try {
      await hoverUntilMatched(
        base,
        "the list viewport never took the pointer"
      );
      await waitUntil(
        () => getComputedStyle(base).outlineWidth === "3px",
        "the hovered list viewport never took the scoped outline width"
      );
      const hovered = getComputedStyle(base);
      expect(hovered.outlineWidth).to.equal("3px");
      expect(hovered.outlineStyle).to.equal("dashed");
      expect(hovered.outlineColor).to.equal("rgb(12, 34, 56)");
      expect(hovered.outlineOffset).to.equal("-2px");

      await sendMouse({ type: "down" });
      // The press must leave that preview UNCHANGED, and an unchanged paint has nothing to poll
      // for -- settle two frames so the read cannot pass simply because the press has not been
      // processed yet (test/wtr-mouse.ts).
      await settlePointer();
      const pressed = getComputedStyle(base);
      expect(pressed.outlineWidth).to.equal("3px");
      expect(pressed.outlineStyle).to.equal("dashed");
      expect(pressed.outlineColor).to.equal("rgb(12, 34, 56)");
      expect(pressed.outlineOffset).to.equal("-2px");
    } finally {
      await resetMouse();
    }
  });
});

describe("itemRole / rowIndexOffset", () => {
  it("defaults to listitem/list roles (unchanged from today)", async () => {
    const el = (await fixture(
      html`<lr-virtual-list style="height:100px"></lr-virtual-list>`
    )) as LyraVirtualList;
    el.items = ["a", "b"];
    el.renderItem = (item: unknown) => html`<span>${item}</span>`;
    await el.updateComplete;
    await nextFrame();
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("role")
    ).to.equal("list");
    expect(
      el.shadowRoot!.querySelector('[part="row"]')!.getAttribute("role")
    ).to.equal("listitem");
  });

  it('maps to table roles when item-role="row"', async () => {
    const el = (await fixture(
      html`<lr-virtual-list
        style="height:100px"
        item-role="row"
        row-index-offset="1"
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    el.items = ["a", "b"];
    el.renderItem = (item: unknown) => html`<span>${item}</span>`;
    await el.updateComplete;
    await nextFrame();
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("role")
    ).to.equal("rowgroup");
    const firstRow = el.shadowRoot!.querySelector('[part="row"]')!;
    expect(firstRow.getAttribute("role")).to.equal("row");
    expect(firstRow.getAttribute("aria-rowindex")).to.equal("2"); // index 0 + 1 (1-based) + offset 1
    expect(firstRow.hasAttribute("aria-setsize")).to.be.false;
    expect(firstRow.hasAttribute("aria-posinset")).to.be.false;
    expect(
      el.shadowRoot!.querySelector('[part="spacer"]')!.getAttribute("role")
    ).to.equal("presentation");
  });

  it('keeps [part="base"] focusable (tabindex 0) in row mode', async () => {
    const el = (await fixture(
      html`<lr-virtual-list
        style="height:100px"
        item-role="row"
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    el.items = ["a"];
    el.renderItem = (item: unknown) => html`<span>${item}</span>`;
    await el.updateComplete;
    await nextFrame();
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("tabindex")
    ).to.equal("0");
  });

  it("resize-driven row observation still works in row mode (data-row-index, not aria-posinset)", async () => {
    const el = (await fixture(
      html`<lr-virtual-list
        style="height:60px"
        item-role="row"
        row-height="auto"
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    el.items = ["a", "b", "c"];
    el.renderItem = (item: unknown) => html`<span>${item}</span>`;
    await el.updateComplete;
    await nextFrame(); // allow ResizeObserver to report real row heights and trigger a re-render
    expect(
      el.shadowRoot!.querySelectorAll('[part="row"]').length
    ).to.be.greaterThan(0);
  });

  it('sanitizes an invalid row-index-offset instead of producing aria-rowindex="NaN"', async () => {
    const cases = [
      { value: "NaN", expected: 0 },
      { value: "Infinity", expected: 0 },
      { value: "-20", expected: 0 },
      { value: "2.9", expected: 2 },
    ];
    for (const { value, expected } of cases) {
      const el = (await fixture(
        html`<lr-virtual-list
          style="height:100px"
          item-role="row"
          row-index-offset=${value}
        ></lr-virtual-list>`
      )) as LyraVirtualList;
      el.items = ["a"];
      el.renderItem = (item: unknown) => html`<span>${item}</span>`;
      await el.updateComplete;
      await nextFrame();
      const firstRow = el.shadowRoot!.querySelector('[part="row"]')!;
      expect(firstRow.getAttribute("aria-rowindex"), value).to.equal(
        String(1 + expected)
      );
    }
  });

  it("uses the same sanitized fallback for a direct out-of-range rowIndexOffset property assignment", async () => {
    const el = (await fixture(
      html`<lr-virtual-list
        style="height:100px"
        item-role="row"
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    el.items = ["a"];
    el.renderItem = (item: unknown) => html`<span>${item}</span>`;
    el.rowIndexOffset = NaN;
    await el.updateComplete;
    await nextFrame();
    const firstRow = el.shadowRoot!.querySelector('[part="row"]')!;
    expect(firstRow.getAttribute("aria-rowindex")).to.equal("1");

    el.rowIndexOffset = Number.MAX_SAFE_INTEGER;
    await el.updateComplete;
    expect(firstRow.getAttribute("aria-rowindex")).to.equal(
      String(Number.MAX_SAFE_INTEGER)
    );
  });
});

describe("public offset/index queries", () => {
  /** The pixel top a row is actually rendered at, read back from its own box rather than from the
   *  component's internal state -- `[part="row"]` is absolutely positioned inside `[part="spacer"]`
   *  and shifted by `translateY(offset)`, so this difference *is* the rendered offset. */
  function renderedTop(el: LyraVirtualList, index: number): number {
    const spacer = el.shadowRoot!.querySelector(
      '[part="spacer"]'
    ) as HTMLElement;
    const row = el.shadowRoot!.querySelector<HTMLElement>(
      `[part="row"][data-row-index="${index}"]`
    )!;
    return row.getBoundingClientRect().top - spacer.getBoundingClientRect().top;
  }

  it("offsetForIndex matches the pixel top a row renders at in fixed row-height mode", async () => {
    const items = Array.from({ length: 50 }, (_, i) => i);
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:200px"
        row-height="40"
        overscan="2"
        .items=${items}
        .renderItem=${renderText}
        .keyFunction=${numberKey}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();

    for (const index of [0, 1, 3]) {
      expect(el.offsetForIndex(index), `row ${index}`).to.equal(index * 40);
      expect(renderedTop(el, index), `rendered row ${index}`).to.be.closeTo(
        el.offsetForIndex(index),
        0.5
      );
    }
    // offsetForIndex(items.length) is the total content height -- the spacer's own height.
    const spacer = el.shadowRoot!.querySelector(
      '[part="spacer"]'
    ) as HTMLElement;
    expect(el.offsetForIndex(items.length)).to.equal(
      parseFloat(spacer.style.height)
    );
  });

  it('offsetForIndex matches the pixel top a row renders at in row-height="auto" mode', async () => {
    const heights = [30, 90, 55, 120, 45, 70];
    const items = heights.map((h, i) => ({ id: i, h }));
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:600px"
        .items=${items}
        .renderItem=${(item: unknown) =>
          html`<div
            style="block-size:${(item as { h: number })
              .h}px;box-sizing:border-box"
          >
            row
          </div>`}
        .keyFunction=${(item: unknown) => (item as { id: number }).id}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    await el.updateComplete;

    for (let i = 0; i < heights.length; i++) {
      expect(renderedTop(el, i), `rendered row ${i}`).to.be.closeTo(
        el.offsetForIndex(i),
        0.5
      );
    }
    expect(el.offsetForIndex(heights.length)).to.be.closeTo(
      heights.reduce((a, b) => a + b, 0),
      1
    );
  });

  it("clamps offsetForIndex to 0…items.length and returns 0 for an empty list", async () => {
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:200px"
        row-height="40"
        .items=${[1, 2, 3]}
        .renderItem=${renderText}
        .keyFunction=${numberKey}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();
    expect(el.offsetForIndex(-10)).to.equal(0);
    expect(el.offsetForIndex(999)).to.equal(120); // clamped to items.length -> total height
    expect(el.offsetForIndex(NaN)).to.equal(0);

    el.items = [];
    await el.updateComplete;
    expect(el.offsetForIndex(0)).to.equal(0);
  });

  it("saturates cumulative fixed-row offsets instead of serializing Infinitypx", async () => {
    const warning = 'Virtual list scroll travel is scaled to fit browser layout limits; row sizes and public offsets remain in logical pixels.';
    const warningKey = 'virtual-list-scroll-scaling';
    const store = (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
    const wasIssued = store?.has(warningKey);
    store?.delete(warningKey);
    const previousWarn = console.warn;
    let warningCount = 0;
    console.warn = (...args: unknown[]) => {
      if (args.length === 1 && args[0] === warning) warningCount++;
      else previousWarn.apply(console, args);
    };
    let el: LyraVirtualList | undefined;
    try {
      el = (await fixture(
        html`<lr-virtual-list
          style="--lr-virtual-list-height:200px"
          row-height=${Number.MAX_VALUE}
          .items=${[1, 2, 3]}
          .renderItem=${renderText}
          .keyFunction=${numberKey}
        ></lr-virtual-list>`
      )) as LyraVirtualList;
      await el.updateComplete;

      const list = el;
      const offsets = [0, 1, 2, 3].map((index) => list.offsetForIndex(index));
      expect(offsets.every(Number.isFinite)).to.be.true;
      expect(offsets).to.deep.equal([
        0,
        Number.MAX_VALUE,
        Number.MAX_VALUE,
        Number.MAX_VALUE,
      ]);
      const spacer = el.shadowRoot!.querySelector(
        '[part="spacer"]'
      ) as HTMLElement;
      expect(spacer.getAttribute("style")).to.not.contain("Infinity");
      el.requestUpdate();
      await el.updateComplete;
      expect(warningCount).to.equal(store ? 1 : 0);
    } finally {
      try {
        // Disconnect can schedule another render; keep the diagnostic captured through teardown.
        el?.remove();
        await el?.updateComplete;
      } finally {
        console.warn = previousWarn;
        if (wasIssued) store?.add(warningKey);
        else store?.delete(warningKey);
      }
    }
  });

  it("indexAtOffset round-trips offsetForIndex for every index in a mixed-height list", async () => {
    const heights = [30, 90, 55, 120, 45, 70];
    const items = heights.map((h, i) => ({ id: i, h }));
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:600px"
        .items=${items}
        .renderItem=${(item: unknown) =>
          html`<div
            style="block-size:${(item as { h: number })
              .h}px;box-sizing:border-box"
          >
            row
          </div>`}
        .keyFunction=${(item: unknown) => (item as { id: number }).id}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    await el.updateComplete;

    for (let i = 0; i < heights.length; i++) {
      expect(
        el.indexAtOffset(el.offsetForIndex(i)),
        `round trip ${i}`
      ).to.equal(i);
      // A point strictly inside the row's box resolves to the same row.
      expect(
        el.indexAtOffset(el.offsetForIndex(i) + 1),
        `inside ${i}`
      ).to.equal(i);
    }
  });

  it("clears auto-height measurements when keyFunction changes row identities", async () => {
    const items = [
      { id: "first", height: 30 },
      { id: "second", height: 90 },
    ];
    const renderMeasured = (item: unknown) => {
      const value = item as (typeof items)[number];
      return html`<div style="block-size:${value.height}px;box-sizing:border-box">
        row
      </div>`;
    };
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:200px"
        .items=${items}
        .renderItem=${renderMeasured}
        .keyFunction=${(item: unknown) => (item as (typeof items)[number]).id}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    await el.updateComplete;

    const measuredHeights = (
      el as unknown as { measuredHeights: Map<string, number> }
    ).measuredHeights;
    expect(measuredHeights.size).to.be.greaterThan(0);

    // Reuse the old second-row key for the first row. Without invalidation, its 90px measurement
    // is applied to the first row even though the new key function identifies a different row.
    el.keyFunction = (item: unknown) =>
      (item as (typeof items)[number]).id === "first" ? "second" : "third";
    await el.updateComplete;

    expect(measuredHeights.size).to.equal(0);
    await waitUntil(
      () => Math.abs(el.offsetForIndex(1) - 30) < 0.5 &&
        Math.abs(el.offsetForIndex(2) - 120) < 0.5,
      'reused keys converge to the new owning rows\' measured heights'
    );
    await nextFrame();
    await el.updateComplete;
    const first = el.shadowRoot!.querySelector<HTMLElement>(
      '[part="row"][data-row-index="0"]'
    )!.getBoundingClientRect();
    const second = el.shadowRoot!.querySelector<HTMLElement>(
      '[part="row"][data-row-index="1"]'
    )!.getBoundingClientRect();
    expect(first.height).to.be.closeTo(30, 0.5);
    expect(second.height).to.be.closeTo(90, 0.5);
    expect(second.top - first.bottom).to.be.closeTo(0, 0.5);
  });

  it("clamps indexAtOffset and reports -1 for an empty list", async () => {
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:200px"
        row-height="40"
        .items=${[1, 2, 3]}
        .renderItem=${renderText}
        .keyFunction=${numberKey}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();
    expect(el.indexAtOffset(-500)).to.equal(0);
    expect(el.indexAtOffset(99999)).to.equal(2);
    expect(el.indexAtOffset(Infinity)).to.equal(2);
    expect(el.indexAtOffset(NaN)).to.equal(0);

    el.items = [];
    await el.updateComplete;
    expect(el.indexAtOffset(0)).to.equal(-1);
  });
});

describe("public scroll container and lr-virtual-scroll", () => {
  async function scrollFixture(): Promise<LyraVirtualList> {
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:200px"
        row-height="40"
        overscan="0"
        .items=${Array.from({ length: 100 }, (_, i) => i)}
        .renderItem=${renderText}
        .keyFunction=${numberKey}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();
    return el;
  }

  it('exposes [part="base"] as the public scrollContainer', async () => {
    const el = await scrollFixture();
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    // Compared as a boolean: a failing DOM-node assertion hangs the whole file under wtr.
    expect(
      el.scrollContainer === base,
      'scrollContainer should be the [part="base"] element'
    ).to.be.true;
    expect(el.scrollContainer!.getAttribute("part")).to.equal("base");
  });

  it("reports scrollContainer as undefined before the first render", () => {
    const el = document.createElement("lr-virtual-list") as LyraVirtualList;
    expect(
      el.scrollContainer === undefined,
      "no scroll container exists before first render"
    ).to.be.true;
  });

  it("coalesces a burst of scroll events within one frame into exactly one lr-virtual-scroll", async () => {
    const el = await scrollFixture();
    const base = el.scrollContainer!;
    const details: { scrollTop: number; viewportHeight: number }[] = [];
    let legacyEvents = 0;
    el.addEventListener("lr-virtual-scroll", (e) =>
      details.push((e as CustomEvent).detail)
    );
    el.addEventListener("lr-scroll", () => legacyEvents++);

    base.scrollTop = 100;
    base.dispatchEvent(new Event("scroll"));
    base.scrollTop = 260;
    base.dispatchEvent(new Event("scroll"));
    base.scrollTop = 375;
    base.dispatchEvent(new Event("scroll"));
    await nextFrame();
    await el.updateComplete;

    expect(
      details.length,
      "three scroll events in one frame produce one lr-virtual-scroll"
    ).to.equal(1);
    expect(details[0]!.scrollTop).to.equal(base.scrollTop);
    expect(details[0]!.scrollTop).to.equal(375);
    expect(details[0]!.viewportHeight).to.be.closeTo(base.clientHeight, 1);
    expect(legacyEvents, "the scroller event name is not aliased").to.equal(0);
  });

  it("reports sub-row scroll deltas that never change the visible index range", async () => {
    // 210px viewport over 40px rows: both the top and the bottom edge sit strictly inside a row's
    // box, so a few pixels of movement cannot pull a new row into the visible range.
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:210px"
        row-height="40"
        overscan="0"
        .items=${Array.from({ length: 100 }, (_, i) => i)}
        .renderItem=${renderText}
        .keyFunction=${numberKey}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();
    const base = el.scrollContainer!;
    let scrollEvents = 0;
    let rangeEvents = 0;
    el.addEventListener("lr-virtual-scroll", () => scrollEvents++);
    el.addEventListener("lr-visible-range-change", () => rangeEvents++);

    // 3px: far less than the 40px row height, so the rendered index range cannot change.
    base.scrollTop = 3;
    base.dispatchEvent(new Event("scroll"));
    await nextFrame();
    await el.updateComplete;

    expect(scrollEvents, "lr-virtual-scroll tracks sub-row movement").to.equal(
      1
    );
    expect(
      rangeEvents,
      "lr-visible-range-change is not a substitute"
    ).to.equal(0);
  });

  it("does not fire lr-virtual-scroll when nothing actually scrolled", async () => {
    const el = await scrollFixture();
    const base = el.scrollContainer!;
    let count = 0;
    el.addEventListener("lr-virtual-scroll", () => count++);

    base.dispatchEvent(new Event("scroll")); // scrollTop still 0
    await nextFrame();
    await el.updateComplete;
    expect(count).to.equal(0);

    base.scrollTop = 120;
    base.dispatchEvent(new Event("scroll"));
    await nextFrame();
    await el.updateComplete;
    expect(count).to.equal(1);

    base.dispatchEvent(new Event("scroll")); // same position again
    await nextFrame();
    await el.updateComplete;
    expect(
      count,
      "a repeat scroll event at an unchanged position is not a scroll"
    ).to.equal(1);
  });
});

describe("renderedRows", () => {
  it("returns the currently-rendered row wrappers in item order, and never the sticky overlay", async () => {
    const items = Array.from({ length: 100 }, (_, i) => i);
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:200px"
        row-height="40"
        overscan="0"
        .items=${items}
        .groups=${[{ key: "g", label: "", startIndex: 0 }]}
        .renderItem=${renderText}
        .keyFunction=${numberKey}
        .renderStickyGroup=${() => html`<div>pinned</div>`}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();

    const rows = el.renderedRows;
    expect(rows.length).to.equal(
      el.shadowRoot!.querySelectorAll('[part="row"]').length
    );
    expect(rows.length).to.be.greaterThan(1);
    expect(rows.every((row) => row.getAttribute("part") === "row")).to.be.true;
    expect(rows.map((row) => Number(row.dataset['rowIndex']))).to.deep.equal(
      rows.map((_, i) => i + Number(rows[0]!.dataset['rowIndex']))
    );

    // Windowed, not the whole collection -- and it tracks the window as it moves.
    expect(rows.length).to.be.lessThan(items.length);
    el.scrollContainer!.scrollTop = 1600;
    el.scrollContainer!.dispatchEvent(new Event("scroll"));
    await nextFrame();
    await el.updateComplete;
    expect(Number(el.renderedRows[0]!.dataset['rowIndex'])).to.equal(40);
  });

  it("is empty before the first render", () => {
    const el = document.createElement("lr-virtual-list") as LyraVirtualList;
    expect(el.renderedRows.length).to.equal(0);
  });
});
