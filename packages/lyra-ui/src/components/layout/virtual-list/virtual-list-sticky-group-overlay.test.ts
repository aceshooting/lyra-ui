import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { styleMap } from '../../../internal/style-map.js';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-virtual-list.js';
import { type LyraVirtualList } from '../../lr-virtual-list.js';
import { resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';

const numberKey = (item: unknown) => item as number;

const stringKey = (item: unknown) => item as string;

describe("sticky group overlay", () => {
  const STICKY_HEIGHT = 32;
  const ROW = 40;
  const groups = [
    { key: "Group A", label: "", startIndex: 5 },
    { key: "Group B", label: "", startIndex: 20 },
    { key: "Group C", label: "", startIndex: 40 },
  ];
  const items = Array.from({ length: 60 }, (_, i) => i);

  // Mirrors what a real consumer does: the group header is an ordinary row that owns the heading
  // semantics, and the sticky copy repeats the same markup.
  const renderGroupAwareRow = (item: unknown, index: number) =>
    groups.some((group) => group.startIndex === index)
      ? html`<div
          role="heading"
          aria-level="2"
          style="block-size:${ROW}px;box-sizing:border-box"
        >
          ${groups.find((group) => group.startIndex === index)!.key}
        </div>`
      : html`item ${item}#${index}`;

  /** A row whose height is explicit, so `row-height="auto"` measurement settles in one pass. */
  const measuredRow = (item: unknown, index: number) =>
    html`<div style="block-size:${ROW}px;box-sizing:border-box">
      item ${item}#${index}
    </div>`;

  const renderSticky = (group: {
    key: string | number;
    label?: string;
  }) => html`
    <div
      class="sticky-copy"
      role="heading"
      aria-level="2"
      style="block-size:${STICKY_HEIGHT}px;box-sizing:border-box;background:var(--lr-color-surface)"
    >
      <button type="button" class="sticky-button">
        ${group.label || group.key}
      </button>
    </div>
  `;

  async function mount(
    sticky: boolean,
    extra: {
      rowHeight?: string;
      groups?: typeof groups;
      items?: unknown[];
      renderItem?: (item: unknown, index: number) => unknown;
      renderStickyGroup?: (group: (typeof groups)[number]) => unknown;
    } = {}
  ): Promise<LyraVirtualList> {
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:200px"
        row-height=${extra.rowHeight ?? String(ROW)}
        overscan="0"
        .items=${extra.items ?? items}
        .groups=${extra.groups ?? groups}
        .renderItem=${extra.renderItem ?? renderGroupAwareRow}
        .keyFunction=${numberKey}
        .renderStickyGroup=${extra.renderStickyGroup ??
        (sticky ? renderSticky : undefined)}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    await el.updateComplete;
    return el;
  }

  async function scrollTo(el: LyraVirtualList, top: number): Promise<void> {
    const base = el.scrollContainer!;
    base.scrollTop = top;
    base.dispatchEvent(new Event("scroll"));
    await nextFrame();
    await el.updateComplete;
    await nextFrame();
    await el.updateComplete;
  }

  function overlay(el: LyraVirtualList): HTMLElement | null {
    return el.shadowRoot!.querySelector<HTMLElement>('[part~="sticky-group"]');
  }

  /** Every element in the shadow tree, as `tag[sorted attributes]` -- a byte-level record of the
   *  rendered output that a shifted row transform or a stray attribute would change. */
  function elementOutline(el: LyraVirtualList): string[] {
    return [...el.shadowRoot!.querySelectorAll("*")].map(
      (node) =>
        `${node.localName}[${[...node.attributes]
          .map((attr) => `${attr.name}="${attr.value}"`)
          .sort()
          .join(" ")}]`
    );
  }

  /** The scroll inset on `[part="base"]` is the one documented, deliberate difference the sticky
   *  layer makes outside its own subtree; it is asserted on its own, so it is normalized away here. */
  function withoutScrollInset(outline: string[]): string[] {
    return outline.map((entry) =>
      entry.replace(/ ?style="scroll-padding-block-start:[^"]*"/, "")
    );
  }

  it("renders no sticky layer or scroll inset when only renderStickyGroup is configured", async () => {
    const el = await mount(true, { groups: [] });

    expect(overlay(el) === null).to.be.true;
    expect(el.scrollContainer!.style.scrollPaddingBlockStart).to.equal("");
  });

  it("renders no overlay at all, and output identical to the no-callback render, while renderStickyGroup is unset", async () => {
    const plain = await mount(false);
    const withSticky = await mount(true);
    // Same scroll position for both, deep inside Group A, so the overlay is definitely rendered in
    // the second one and the two are otherwise in exactly the same state.
    await scrollTo(plain, 10 * ROW);
    await scrollTo(withSticky, 10 * ROW);

    expect(
      overlay(plain) === null,
      "no overlay element without renderStickyGroup"
    ).to.be.true;
    expect(
      plain.shadowRoot!.querySelectorAll('[part~="sticky-group"]').length
    ).to.equal(0);

    const plainOutline = elementOutline(plain);
    const stickyOutline = elementOutline(withSticky);
    // The *only* difference the overlay makes is the overlay subtree itself: every other element,
    // attribute, and row transform is byte-identical.
    const stickyIds = new Set<number>();
    stickyOutline.forEach((entry, i) => {
      if (
        entry.includes("sticky-group") ||
        entry.includes("sticky-copy") ||
        entry.includes("sticky-button")
      ) {
        stickyIds.add(i);
      }
    });
    expect(stickyIds.size, "overlay renders exactly its own subtree").to.equal(
      3
    );
    expect(
      withoutScrollInset(stickyOutline.filter((_, i) => !stickyIds.has(i)))
    ).to.deep.equal(withoutScrollInset(plainOutline));
    expect(
      plain.scrollContainer!.hasAttribute("style"),
      "no inline style without the sticky layer"
    ).to.be.false;
    expect(withSticky.scrollContainer!.style.cssText).to.equal(
      `scroll-padding-block-start: ${STICKY_HEIGHT}px;`
    );
  });

  it('keeps total content height identical with and without the overlay in row-height="auto" mode', async () => {
    // Group A starts at row 0 so the overlay is pinned from the very first frame -- no scrolling,
    // and therefore no interleaving of measurement with window changes.
    const autoGroups = [{ key: "a", label: "Group A", startIndex: 0 }];
    const autoItems = Array.from({ length: 20 }, (_, i) => i);
    // Explicit-height row content so measurement converges in a single pass instead of cascading.
    const autoRow = {
      rowHeight: "auto",
      groups: autoGroups,
      items: autoItems,
      renderItem: measuredRow,
    };
    const plain = await mount(false, autoRow);
    const withSticky = await mount(true, autoRow);
    expect(
      overlay(withSticky) === null,
      "overlay is rendered for this assertion to mean anything"
    ).to.be.false;

    // The overlay is a *copy* of a header that also exists as a real row. If it were measured, or
    // counted in offsets, the content height would grow by its own height.
    expect(withSticky.offsetForIndex(autoItems.length)).to.equal(
      plain.offsetForIndex(autoItems.length)
    );
    const spacer = withSticky.shadowRoot!.querySelector(
      '[part="spacer"]'
    ) as HTMLElement;
    expect(parseFloat(spacer.style.height)).to.equal(
      plain.offsetForIndex(autoItems.length)
    );
  });

  it("never hands the overlay to the row ResizeObserver", async () => {
    const el = await mount(true, {
      rowHeight: "auto",
      groups: [{ key: "a", label: "Group A", startIndex: 0 }],
      items: Array.from({ length: 20 }, (_, i) => i),
      renderItem: measuredRow,
    });
    expect(overlay(el) === null, "overlay is present").to.be.false;
    const observed = (
      el as unknown as { observedRows: Map<unknown, HTMLElement> }
    ).observedRows;
    const rows = el.shadowRoot!.querySelectorAll('[part="row"]').length;
    expect(rows).to.be.greaterThan(0);
    expect(observed.size).to.equal(rows);
    expect(
      [...observed.values()].some((node) =>
        node.getAttribute("part")?.includes("sticky")
      )
    ).to.be.false;
  });

  it("pins the group whose header has scrolled past the top, and swaps it at the next group", async () => {
    const el = await mount(true);
    const base = el.scrollContainer!;

    // Above the first group's start index -- nothing is pinned yet, so nothing is shown. The band
    // element itself stays mounted (hidden) purely so its height remains measurable.
    await scrollTo(el, 0);
    expect(
      getComputedStyle(overlay(el)!).visibility,
      "no sticky header above the first group"
    ).to.equal("hidden");

    // Inside Group A (rows 5..19).
    await scrollTo(el, 10 * ROW);
    expect(getComputedStyle(overlay(el)!).visibility).to.equal("visible");
    expect(overlay(el)!.textContent).to.contain("Group A");
    expect(overlay(el)!.getBoundingClientRect().top).to.be.closeTo(
      base.getBoundingClientRect().top,
      1
    );

    // Still inside Group A, much further down: still pinned to the viewport top.
    await scrollTo(el, 18 * ROW);
    expect(overlay(el)!.textContent).to.contain("Group A");
    expect(overlay(el)!.getBoundingClientRect().top).to.be.closeTo(
      base.getBoundingClientRect().top,
      1
    );

    // Into Group B (rows 20..39).
    await scrollTo(el, 25 * ROW);
    expect(overlay(el)!.textContent).to.contain("Group B");

    await scrollTo(el, 45 * ROW);
    expect(overlay(el)!.textContent).to.contain("Group C");
  });

  it("pushes the pinned header off as the next group header arrives, instead of swapping abruptly", async () => {
    const el = await mount(true);
    const base = el.scrollContainer!;
    const viewportTop = () => base.getBoundingClientRect().top;

    // Group B starts at row 20 (offset 800). Scroll so its header row is 8px below the viewport
    // top -- less than the 32px sticky band, so Group A's pinned header must be riding up.
    await scrollTo(el, 20 * ROW - 8);
    const pushed = overlay(el)!;
    expect(pushed.textContent).to.contain("Group A");
    const pushedTop = pushed.getBoundingClientRect().top - viewportTop();
    expect(pushedTop, "pushed up by the overlap").to.be.closeTo(
      8 - STICKY_HEIGHT,
      1.5
    );

    // Halfway through the push-off it is less displaced.
    await scrollTo(el, 20 * ROW - 24);
    const partly = overlay(el)!.getBoundingClientRect().top - viewportTop();
    expect(partly).to.be.greaterThan(pushedTop);
    expect(partly).to.be.closeTo(24 - STICKY_HEIGHT, 1.5);

    // Far enough above the next group and there is no push at all.
    await scrollTo(el, 15 * ROW);
    expect(
      overlay(el)!.getBoundingClientRect().top - viewportTop()
    ).to.be.closeTo(0, 1);
  });

  it("is aria-hidden and inert without mutating caller focus metadata", async () => {
    const el = await mount(true);
    // Group A's real header row sits exactly at the viewport top here, so the real header and the
    // pinned copy are both in the DOM at once -- the only state in which a duplicate heading or a
    // duplicate tab stop can exist at all.
    await scrollTo(el, 5 * ROW);

    const copy = overlay(el)!;
    expect(copy.getAttribute("aria-hidden")).to.equal("true");
    expect(copy.hasAttribute("inert")).to.equal(true);

    // `inert` owns focus exclusion without rewriting the consumer callback's button contract.
    const stickyButton = copy.querySelector<HTMLElement>(".sticky-button")!;
    expect(stickyButton.tabIndex).to.equal(0);
    stickyButton.focus();
    expect(el.shadowRoot!.activeElement === stickyButton).to.equal(false);

    const headings = [...el.shadowRoot!.querySelectorAll('[role="heading"]')];
    expect(
      headings.length,
      "both the real header row and the copy carry heading markup"
    ).to.equal(2);
    // ...but only the real row's is exposed: the copy is out of the accessibility tree entirely.
    expect(
      headings.filter((node) => node.closest('[aria-hidden="true"]') === null)
        .length
    ).to.equal(1);
    expect(
      copy.closest('[aria-hidden="true"]') === copy,
      "the copy itself carries the aria-hidden"
    ).to.be.true;
  });

  it("makes an open-shadow control inert without traversing or rewriting its tabindex", async () => {
    const tagName = "test-sticky-shadow-control";
    if (!customElements.get(tagName)) {
      customElements.define(
        tagName,
        class extends HTMLElement {
          constructor() {
            super();
            const root = this.attachShadow({
              mode: "open",
              delegatesFocus: true,
            });
            root.innerHTML = '<button type="button">Shadow action</button>';
          }
        }
      );
    }

    const el = await mount(true, {
      renderStickyGroup: (group) =>
        html`<div
          role="heading"
          aria-level="2"
          style="block-size:${STICKY_HEIGHT}px"
        >
          ${group.label}<test-sticky-shadow-control
          ></test-sticky-shadow-control>
        </div>`,
    });
    await scrollTo(el, 10 * ROW);

    const customControl = overlay(el)!.querySelector<HTMLElement>(tagName)!;
    const shadowButton =
      customControl.shadowRoot!.querySelector<HTMLButtonElement>("button")!;
    expect(shadowButton.tabIndex).to.equal(0);
    shadowButton.focus();
    expect(customControl.shadowRoot!.activeElement === shadowButton).to.equal(
      false
    );
  });

  it("keeps later shadow content inert without observing or mutating it", async () => {
    const tagName = "test-async-sticky-shadow-control";
    if (!customElements.get(tagName)) {
      customElements.define(
        tagName,
        class extends HTMLElement {
          constructor() {
            super();
            this.attachShadow({ mode: "open", delegatesFocus: true });
          }

          connectedCallback(): void {
            queueMicrotask(() => this.renderAction("Initial action"));
          }

          renderAction(label: string): void {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = label;
            this.shadowRoot!.replaceChildren(button);
          }
        }
      );
    }

    const el = await mount(true, {
      renderStickyGroup: (group) =>
        html`<div
          role="heading"
          aria-level="2"
          style="block-size:${STICKY_HEIGHT}px"
        >
          ${group.label}<test-async-sticky-shadow-control
          ></test-async-sticky-shadow-control>
        </div>`,
    });
    await scrollTo(el, 10 * ROW);
    await nextFrame();

    const customControl = overlay(el)!.querySelector<HTMLElement>(
      tagName
    ) as HTMLElement & { renderAction(label: string): void };
    const firstButton =
      customControl.shadowRoot!.querySelector<HTMLButtonElement>("button")!;
    expect(firstButton.tabIndex).to.equal(0);

    customControl.renderAction("Replacement action");
    await nextFrame();
    const replacementButton =
      customControl.shadowRoot!.querySelector<HTMLButtonElement>("button")!;
    expect(replacementButton !== firstButton).to.equal(true);
    expect(replacementButton.tabIndex).to.equal(0);
    replacementButton.focus();
    expect(
      customControl.shadowRoot!.activeElement === replacementButton
    ).to.equal(false);
  });

  it("is pointer-transparent and inert even if a part rule changes its paint hit-testing", async () => {
    const el = await mount(true);
    await scrollTo(el, 10 * ROW);
    const copy = overlay(el)!;
    expect(getComputedStyle(copy).pointerEvents).to.equal("none");

    const rect = copy.getBoundingClientRect();
    const hitDefault = el.shadowRoot!.elementFromPoint(
      rect.left + rect.width / 2,
      rect.top + rect.height / 2
    );
    expect(
      hitDefault?.closest('[part~="sticky-group"]') === null,
      "clicks pass through by default"
    ).to.be.true;

    const style = document.createElement("style");
    style.textContent =
      "lr-virtual-list::part(sticky-group) { pointer-events: auto; }";
    document.head.append(style);
    try {
      expect(getComputedStyle(copy).pointerEvents).to.equal("auto");
      let activations = 0;
      const stickyButton = copy.querySelector<HTMLButtonElement>("button")!;
      stickyButton.addEventListener("click", () => activations++);
      await sendMouse({
        type: "click",
        position: [
          Math.round(rect.left + rect.width / 2),
          Math.round(rect.top + rect.height / 2),
        ],
      });
      // `sendMouse` resolves when the synthesized click command completes, not when the browser
      // delivered the native events it produces -- so a click that DID activate the inert copy
      // would read as zero here too. Settle two frames first (test/wtr-mouse.ts).
      await settlePointer();
      expect(
        activations,
        "inert suppresses activation without mutating the button"
      ).to.equal(0);
    } finally {
      style.remove();
      await resetMouse();
    }
  });

  it("treats an empty group label as a position anchor: no marker, but it still drives the overlay", async () => {
    const anchorGroups = [
      { key: "a", label: "", startIndex: 5 },
      { key: "b", label: "", startIndex: 20 },
    ];
    const el = await mount(true, { groups: anchorGroups });
    expect(
      el.shadowRoot!.querySelectorAll('[part="group"]').length,
      "no duplicate marker"
    ).to.equal(0);

    await scrollTo(el, 10 * ROW);
    const copy = overlay(el);
    expect(copy === null, "the anchor still pins a sticky header").to.be.false;
    expect(copy!.getBoundingClientRect().top).to.be.closeTo(
      el.scrollContainer!.getBoundingClientRect().top,
      1
    );

    // An omitted label still falls back to the key, exactly as before.
    el.groups = [{ key: "Ungrouped", startIndex: 5 }];
    await el.updateComplete;
    await scrollTo(el, 5 * ROW);
    expect(
      el.shadowRoot!.querySelector('[part="group"]')!.textContent?.trim()
    ).to.equal("Ungrouped");
  });

  describe("scroll inset for the sticky band", () => {
    let originalMatchMedia: typeof window.matchMedia;

    beforeEach(() => {
      originalMatchMedia = window.matchMedia;
      // Reduced motion forces every scroll to land synchronously instead of animating.
      window.matchMedia = ((query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })) as unknown as typeof window.matchMedia;
    });

    afterEach(() => {
      window.matchMedia = originalMatchMedia;
    });

    it('lands an active-item-id row below the sticky band instead of behind it', async () => {
      const el = await mount(true);
      const base = el.scrollContainer!;
      expect(getComputedStyle(base).scrollPaddingBlockStart).to.equal(
        `${STICKY_HEIGHT}px`
      );

      // Start below the target so the scroll-into-view runs *upward*: that is the direction that
      // aligns the row's top edge, and therefore the one the band can hide it behind.
      await scrollTo(el, 900);
      el.activeItemId = 20; // Group B's first row, offset 800
      await el.updateComplete;
      await nextFrame();
      await el.updateComplete;
      await nextFrame();

      const band = overlay(el)!;
      const row = el.shadowRoot!.querySelector<HTMLElement>(
        '[part="row"][data-row-index="20"]'
      )!;
      expect(
        base.scrollTop,
        "the inset is subtracted from the top-aligned target"
      ).to.equal(20 * ROW - STICKY_HEIGHT);
      expect(row.getBoundingClientRect().top).to.be.gte(
        band.getBoundingClientRect().bottom - 0.5
      );
    });

    it("applies the same inset to scrollToIndex", async () => {
      const el = await mount(true);
      const base = el.scrollContainer!;
      el.scrollToIndex(20, { align: "start", behavior: "auto" });
      await nextFrame();
      expect(base.scrollTop).to.equal(20 * ROW - STICKY_HEIGHT);

      // `align: 'end'` targets the bottom edge, which the top band does not obscure.
      el.scrollToIndex(0, { align: "start", behavior: "auto" });
      await nextFrame();
      el.scrollToIndex(20, { align: "end", behavior: "auto" });
      await nextFrame();
      expect(base.scrollTop).to.equal(21 * ROW - 200);
    });

    it("leaves both scroll paths exactly as they are when renderStickyGroup is unset", async () => {
      const el = await mount(false);
      const base = el.scrollContainer!;
      expect(
        getComputedStyle(base).scrollPaddingBlockStart,
        "the initial value, untouched"
      ).to.equal("auto");
      expect(
        base.hasAttribute("style"),
        "no inline style at all without the sticky layer"
      ).to.be.false;

      el.scrollToIndex(20, { align: "start", behavior: "auto" });
      await nextFrame();
      expect(base.scrollTop).to.equal(20 * ROW);

      await scrollTo(el, 900);
      el.activeItemId = 20;
      await el.updateComplete;
      await nextFrame();
      expect(
        base.scrollTop,
        "the row lands flush with the viewport top, exactly as before"
      ).to.equal(20 * ROW);
    });
  });

  it("is accessible with the overlay present", async () => {
    const el = await mount(true);
    await scrollTo(el, 10 * ROW);
    expect(overlay(el) === null, "overlay is present for the axe run").to.be
      .false;
    await expect(el).to.be.accessible();
  });

  it("renders the sticky inset and push-up shift without inline style attribute writes (style-src CSP)", async () => {
    const cspRow = (item: unknown, index: number) =>
      html`<div style=${styleMap({ "block-size": `${ROW}px`, "box-sizing": "border-box" })}>
        item ${item}#${index}
      </div>`;
    const cspSticky = (group: { key: string | number; label?: string }) =>
      html`<div
        class="sticky-copy"
        style=${styleMap({ "block-size": `${STICKY_HEIGHT}px`, "box-sizing": "border-box" })}
      >
        ${group.label || group.key}
      </div>`;
    let el!: LyraVirtualList;
    const writes = await recordInlineStyleWrites(async () => {
      el = (await fixture(
        html`<lr-virtual-list
          style=${styleMap({ "--lr-virtual-list-height": "200px" })}
          row-height=${String(ROW)}
          overscan="0"
          .items=${items}
          .groups=${groups}
          .renderItem=${cspRow}
          .keyFunction=${numberKey}
          .renderStickyGroup=${cspSticky}
        ></lr-virtual-list>`
      )) as LyraVirtualList;
      await el.updateComplete;
      await nextFrame();
      await el.updateComplete;
      await scrollTo(el, 10 * ROW);
      // Group B's header now sits inside the pinned overlay's height, pushing the overlay up.
      await scrollTo(el, 20 * ROW - STICKY_HEIGHT / 2);
    });
    expect(writes).to.deep.equal([]);
    expect(el.scrollContainer!.style.scrollPaddingBlockStart).to.equal(`${STICKY_HEIGHT}px`);
  });
});

describe("row stacking context", () => {
  // Every [part="row"] is its own stacking context (`will-change: transform`), so a popup opened
  // from inside a row -- an lr-menu dropdown at z-index 900, say -- can never paint above a *later*
  // row: 900 only orders siblings inside the row's own context, and rows themselves paint in DOM
  // order at z-index auto. The failure is invisible in a small fixture because the last row has
  // nothing painting after it, so these fixtures deliberately probe an *earlier* row.
  const ROW_HEIGHT = 40;
  const POPUP_TOP = 30;
  const POPUP_HEIGHT = 30;
  // 10px below row N's own bottom edge, i.e. inside row N+1's box and inside row N's popup.
  const PROBE_OFFSET = ROW_HEIGHT + 10;

  /** A row that owns a focusable control plus an absolutely-positioned overlay (a stand-in for a
   *  menu/tooltip popup) that deliberately overflows down into the following row's box. */
  const renderPopupRow = (item: unknown) => html`
    <button
      id="btn-${item}"
      type="button"
      style="display:block;box-sizing:border-box;margin:0;padding:0;inline-size:100%;block-size:${ROW_HEIGHT}px"
    >
      row ${item}
    </button>
    <div
      id="popup-${item}"
      style="position:absolute;inset-inline-start:0;inset-block-start:${POPUP_TOP}px;inline-size:100%;block-size:${POPUP_HEIGHT}px;background:#123456"
    ></div>
  `;

  async function popupListFixture(): Promise<LyraVirtualList> {
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:200px"
        row-height=${ROW_HEIGHT}
        .items=${["1", "2", "3", "4"]}
        .renderItem=${renderPopupRow}
        .keyFunction=${stringKey}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();
    return el;
  }

  /** The id of the top-most element at a point, resolved inside the list's own shadow tree.
   *  Deliberately returns a string, never the node: a failed `expect(node).to.equal(node)` hangs
   *  the whole file under wtr. */
  function topmostIdAt(el: LyraVirtualList, offsetFromListTop: number): string {
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    const rect = base.getBoundingClientRect();
    const hit = el.shadowRoot!.elementFromPoint(
      rect.left + rect.width / 2,
      rect.top + offsetFromListTop
    );
    return (
      hit?.id || (hit as HTMLElement | null)?.getAttribute?.("part") || "none"
    );
  }

  it("paints a focused row's overflowing popup above the following rows", async () => {
    const el = await popupListFixture();
    // Baseline: nothing focused, so row 2 legitimately paints over row 1's overlay.
    expect(topmostIdAt(el, PROBE_OFFSET)).to.equal("btn-2");

    const firstButton =
      el.shadowRoot!.querySelector<HTMLButtonElement>("#btn-1")!;
    firstButton.focus();
    expect(el.shadowRoot!.activeElement?.id).to.equal("btn-1");
    await el.updateComplete;

    expect(topmostIdAt(el, PROBE_OFFSET)).to.equal("popup-1");
  });

  it("lifts only the focused row, leaving every other row at the default layer", async () => {
    const el = await popupListFixture();
    const rows = [
      ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]'),
    ];
    expect(rows.length).to.be.greaterThan(2);
    for (const row of rows)
      expect(getComputedStyle(row).zIndex).to.equal("auto");

    el.shadowRoot!.querySelector<HTMLButtonElement>("#btn-1")!.focus();
    await el.updateComplete;

    expect(getComputedStyle(rows[0]!).zIndex).to.equal("1");
    for (const row of rows.slice(1))
      expect(getComputedStyle(row).zIndex).to.equal("auto");
  });

  it("puts a focused row on the same layer as a group header, not above or below it", async () => {
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:200px"
        row-height=${ROW_HEIGHT}
        .items=${["1", "2", "3", "4"]}
        .renderItem=${renderPopupRow}
        .keyFunction=${stringKey}
        .groups=${[{ key: "g", label: "Group", startIndex: 0 }]}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();

    el.shadowRoot!.querySelector<HTMLButtonElement>("#btn-1")!.focus();
    await el.updateComplete;

    const group = el.shadowRoot!.querySelector<HTMLElement>('[part="group"]')!;
    const focusedRow =
      el.shadowRoot!.querySelector<HTMLElement>('[part="row"]')!;
    expect(getComputedStyle(focusedRow).zIndex).to.equal(
      getComputedStyle(group).zIndex
    );
  });
});

describe('light-DOM projection -- platform characterization', () => {
  /** Injects a document-scope stylesheet and hands back its teardown. The design's whole premise is
   *  that the DOCUMENT cascade reaches projected rows, so these rules deliberately live outside any
   *  shadow root. */
  function withDocumentStyles(cssText: string): () => void {
    const style = document.createElement('style');
    style.textContent = cssText;
    document.head.append(style);
    return () => style.remove();
  }

  /** The mechanism under test, stripped to its bones: an absolutely positioned, transform-offset
   *  shadow wrapper whose only child is a named <slot>, fed from the host's own light DOM. No
   *  custom element is registered -- a plain <div> accepts a shadow root, so this characterizes the
   *  platform rather than any component. */
  async function spikeFixture(options: {
    shadowCss?: string;
    lightMarkup: string;
  }): Promise<{
    host: HTMLDivElement;
    root: ShadowRoot;
    viewport: HTMLElement;
    wrapper: HTMLElement;
    slot: HTMLSlotElement;
  }> {
    const host = (await fixture(html`<div></div>`)) as HTMLDivElement;
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host { display: block; }
        .viewport { position: relative; }
        .wrapper {
          position: absolute;
          inset-inline-start: 0;
          inset-block-start: 0;
          inline-size: 100%;
          transform: translateY(120px);
        }
        ${options.shadowCss ?? ''}
      </style>
      <div class="viewport"><div class="wrapper"><slot name="probe"></slot></div></div>
    `;
    host.innerHTML = options.lightMarkup;
    await nextFrame();
    return {
      host,
      root,
      viewport: root.querySelector('.viewport') as HTMLElement,
      wrapper: root.querySelector('.wrapper') as HTMLElement,
      slot: root.querySelector('slot') as HTMLSlotElement,
    };
  }

  it('lays a slotted light node out at the shadow wrapper it is assigned into', async () => {
    const { host, viewport, wrapper, slot } = await spikeFixture({
      lightMarkup: '<div class="probe" slot="probe" style="block-size:40px">row body</div>',
    });
    const probe = host.querySelector('.probe') as HTMLElement;

    expect(slot.assignedNodes({ flatten: false }).length, 'assigned node count').to.equal(1);
    expect(
      Math.round(wrapper.getBoundingClientRect().top - viewport.getBoundingClientRect().top),
      'the shadow wrapper sits at its own translateY offset'
    ).to.equal(120);
    expect(
      Math.round(probe.getBoundingClientRect().top - wrapper.getBoundingClientRect().top),
      'the slotted light node is laid out inside that transformed wrapper, not at its own DOM position'
    ).to.equal(0);
    expect(
      Math.round(probe.getBoundingClientRect().width - wrapper.getBoundingClientRect().width),
      'the slotted node inherits the wrapper box width'
    ).to.equal(0);
  });

  it('lets the document cascade beat ::slotted() on the slotted node and reach its descendants', async () => {
    const removeStyles = withDocumentStyles(`
      /* Same specificity as ::slotted(.probe) (0,1,1) -- the outer tree must still win. */
      div.doc-probe { color: rgb(255, 0, 0); }
      /* One-word element selector, far LOWER specificity -- the outer tree must still win. */
      div { background-color: rgb(0, 128, 0); }
      .doc-probe-child { color: rgb(255, 255, 0); }
    `);
    try {
      const { host } = await spikeFixture({
        shadowCss: `
          ::slotted(.doc-probe) {
            color: rgb(0, 0, 255);
            background-color: rgb(0, 0, 255);
          }
        `,
        lightMarkup:
          '<div class="doc-probe" slot="probe"><span class="doc-probe-child">inner</span></div>',
      });
      const probe = host.querySelector('.doc-probe') as HTMLElement;
      const child = host.querySelector('.doc-probe-child') as HTMLElement;

      expect(
        getComputedStyle(probe).color,
        'a same-specificity document rule beats ::slotted()'
      ).to.equal('rgb(255, 0, 0)');
      expect(
        getComputedStyle(probe).backgroundColor,
        'even a lower-specificity document rule beats ::slotted() (outer tree wins, regardless of specificity)'
      ).to.equal('rgb(0, 128, 0)');
      expect(
        getComputedStyle(child).color,
        'the document cascade reaches descendants of the slotted node, which ::slotted() cannot'
      ).to.equal('rgb(255, 255, 0)');
    } finally {
      removeStyles();
    }
  });

  it('inherits from the shadow wrapper through the flat tree into slotted content', async () => {
    const { host } = await spikeFixture({
      shadowCss: '.wrapper { overflow-wrap: anywhere; }',
      lightMarkup: '<div class="inherit-probe" slot="probe">body</div>',
    });
    const probe = host.querySelector('.inherit-probe') as HTMLElement;
    expect(
      getComputedStyle(probe).overflowWrap,
      'inherited properties flow across the slot boundary from the shadow wrapper'
    ).to.equal('anywhere');
  });

  it('measures slotted content through a ResizeObserver on the absolutely positioned shadow wrapper', async () => {
    const { host, wrapper } = await spikeFixture({
      lightMarkup: '<div class="size-probe" slot="probe" style="block-size:40px">body</div>',
    });
    const probe = host.querySelector('.size-probe') as HTMLElement;
    const sizes: number[] = [];
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        sizes.push(entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height);
      }
    });
    try {
      observer.observe(wrapper);
      await waitUntil(() => sizes.length > 0, 'the wrapper reports an initial size');
      expect(sizes.at(-1), 'the wrapper box takes its height from the slotted content').to.be.closeTo(
        40,
        1
      );
      expect(
        Math.round(wrapper.getBoundingClientRect().height),
        'the wrapper rect agrees with the observed box'
      ).to.equal(40);

      const before = sizes.length;
      probe.style.blockSize = '90px';
      await waitUntil(() => sizes.length > before, 'a slotted content growth is reported');
      expect(sizes.at(-1), 'a slotted growth resizes the shadow wrapper').to.be.closeTo(90, 1);
    } finally {
      observer.disconnect();
    }
  });

  it('renders nothing for a light child whose slot name matches no slot', async () => {
    const { host, slot } = await spikeFixture({
      lightMarkup:
        '<div class="orphan" slot="no-such-slot" style="block-size:40px">orphan</div>',
    });
    const orphan = host.querySelector('.orphan') as HTMLElement;

    expect(orphan.assignedSlot === null, 'an unmatched name is assigned to no slot').to.be.true;
    expect(slot.assignedNodes({ flatten: false }).length, 'the named slot stays empty').to.equal(0);
    const rect = orphan.getBoundingClientRect();
    expect(Math.round(rect.width), 'unassigned light children generate no box (width)').to.equal(0);
    expect(Math.round(rect.height), 'unassigned light children generate no box (height)').to.equal(0);
    expect(orphan.offsetParent === null, 'unassigned light children are not laid out').to.be.true;
  });

  it('blocks focus of a button inside an inert, aria-hidden LIGHT wrapper that is slotted', async () => {
    const { host } = await spikeFixture({
      lightMarkup:
        '<div class="band" slot="probe" inert aria-hidden="true" style="pointer-events:none"><button type="button" class="band-button">Press</button></div>',
    });
    const button = host.querySelector('.band-button') as HTMLButtonElement;
    const outside = (await fixture(html`<button type="button">outside</button>`)) as HTMLButtonElement;
    outside.focus();
    expect(document.activeElement === outside, 'the control outside the band focuses normally').to.be
      .true;

    button.focus();
    expect(document.activeElement === button, 'an inert light wrapper refuses focus for its subtree')
      .to.be.false;
    expect(button.matches(':focus'), 'and the button never matches :focus').to.be.false;
    expect(
      getComputedStyle(button).pointerEvents,
      'pointer-events: none on the light wrapper inherits to its subtree'
    ).to.equal('none');
  });
});
