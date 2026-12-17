import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-virtual-list.js';
import { type LyraVirtualList } from '../../lr-virtual-list.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';

const numberKey = (item: unknown) => item as number;

const renderText = (item: unknown, index: number) =>
  html`item ${item}#${index}`;

it("stops observing a group marker once its group is removed from groups", async () => {
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .items=${["a", "b", "c"]}
      .groups=${[{ key: "g", label: "Group", startIndex: 0 }]}
      .renderItem=${renderText}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  expect(el.shadowRoot!.querySelectorAll('[part="group"]').length).to.equal(
    1
  );
  const internals = el as unknown as {
    observedGroups: Map<number, HTMLElement>;
  };
  expect(internals.observedGroups.size).to.equal(1);

  el.groups = [];
  await el.updateComplete;
  await nextFrame();

  expect(el.shadowRoot!.querySelectorAll('[part="group"]').length).to.equal(
    0
  );
  expect(internals.observedGroups.size).to.equal(0);
});

it("keeps a pending scroll correction alive in fixed-row-height mode while an unmeasured group precedes the target", async () => {
  // A stub ResizeObserver that never delivers keeps the group marker permanently unmeasured --
  // the real ResizeObserver would otherwise race this assertion by measuring it before the
  // synchronous scrollToIndex() call below runs.
  const originalResizeObserver = window.ResizeObserver;
  class NonDeliveringResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  (
    window as unknown as { ResizeObserver: typeof ResizeObserver }
  ).ResizeObserver =
    NonDeliveringResizeObserver as unknown as typeof ResizeObserver;

  try {
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:200px"
        row-height="40"
        .items=${Array.from({ length: 20 }, (_, i) => i)}
        .groups=${[{ key: "g", label: "Group", startIndex: 0 }]}
        .renderItem=${renderText}
        .keyFunction=${numberKey}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();
    const internals = el as unknown as { pendingScrollCorrection?: unknown };
    el.scrollToIndex(15, { align: "start", behavior: "auto" });
    // Row heights are fixed, but the group marker ahead of index 15 has never been measured, so
    // the correction transaction must stay armed until a real group-marker measurement arrives.
    expect(internals.pendingScrollCorrection === undefined).to.equal(false);
  } finally {
    (
      window as unknown as { ResizeObserver: typeof ResizeObserver }
    ).ResizeObserver = originalResizeObserver;
  }
});

it("reflows variable-height group markers without covering their first rows", async () => {
  const el = await fixture<LyraVirtualList>(html`
    <lr-virtual-list
      style="--lr-virtual-list-height:240px"
      row-height="40"
      .items=${["a", "b", "c", "d"]}
      .groups=${[
        { key: "a", label: "Tall", startIndex: 0 },
        { key: "b", label: "Short", startIndex: 2 },
      ]}
      .renderItem=${renderText}
    ></lr-virtual-list>
  `);
  await nextFrame();
  const markers = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="group"]'),
  ];
  markers[0]!.style.blockSize = "72px";
  markers[0]!.style.boxSizing = "border-box";
  markers[1]!.style.blockSize = "24px";
  markers[1]!.style.boxSizing = "border-box";
  await nextFrame();
  await el.updateComplete;
  await nextFrame();

  for (const marker of markers) {
    const index = Number(marker.dataset["groupIndex"]);
    const row = el.shadowRoot!.querySelector<HTMLElement>(
      `[part="row"][data-row-index="${index}"]`
    )!;
    expect(row.getBoundingClientRect().top).to.be.gte(
      marker.getBoundingClientRect().bottom - 0.5
    );
  }
  expect(el.offsetForIndex(4)).to.be.closeTo(72 + 24 + 4 * 40, 1);
});

it("keeps an empty-label position anchor size-free", async () => {
  const el = await fixture<LyraVirtualList>(html`
    <lr-virtual-list
      row-height="40"
      .items=${["a", "b"]}
      .groups=${[{ key: "anchor", label: "", startIndex: 0 }]}
      .renderItem=${renderText}
    ></lr-virtual-list>
  `);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="group"]') === null).to.equal(
    true
  );
  expect(el.offsetForIndex(0)).to.equal(0);
  expect(el.offsetForIndex(2)).to.equal(80);
});

it("falls back to a group key when a group has no explicit label", async () => {
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .items=${["a", "b"]}
      .groups=${[{ key: "Ungrouped", startIndex: 0 }]}
      .renderItem=${renderText}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();

  expect(
    el.shadowRoot!.querySelector('[part="group"]')!.textContent?.trim()
  ).to.equal("Ungrouped");
});

it('ignores null and malformed group entries while retaining valid group markers', async () => {
  const el = await fixture<LyraVirtualList>(html`
    <lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .items=${['a', 'b']}
      .groups=${[
        null,
        { key: 'Valid', startIndex: 0 },
        undefined,
        'not-a-group',
      ] as unknown as readonly { key: string; startIndex: number }[]}
      .renderItem=${renderText}
    ></lr-virtual-list>
  `);
  await el.updateComplete;
  await nextFrame();

  const markers = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="group"]')];
  expect(markers.map((marker) => marker.textContent?.trim())).to.deep.equal(['Valid']);
  expect(el.offsetForIndex(0)).to.be.greaterThan(0);
});

it("locale-formats a numeric group key when no explicit label is supplied", async () => {
  const el = (await fixture(
    html`<lr-virtual-list
      lang="ar"
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .items=${["a"]}
      .groups=${[{ key: 1234, startIndex: 0 }]}
      .renderItem=${renderText}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  expect(
    el.shadowRoot!.querySelector('[part="group"]')!.textContent?.trim()
  ).to.equal(new Intl.NumberFormat(el.lang).format(1234));
});

it("windows one-group-per-row markers instead of materializing the full catalog", async () => {
  const items = Array.from({ length: 5000 }, (_, index) => index);
  const groups = items.map((index) => ({ key: index, startIndex: index }));
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .items=${items}
      .groups=${groups}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  await el.updateComplete;

  expect(
    el.shadowRoot!.querySelectorAll('[part="group"]').length
  ).to.be.at.most(20);
  expect(
    (el as unknown as { normalizedGroups: Array<{ startIndex: number }> })
      .normalizedGroups.length
  ).to.equal(5000);
});

it("clamps a non-finite scrollToIndex instead of silently discarding the scroll position", async () => {
  const items = Array.from({ length: 50 }, (_, i) => i);
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      overscan="0"
      .items=${items}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  el.scrollToIndex(20, { align: "start", behavior: "auto" });
  await nextFrame();
  expect(base.scrollTop).to.equal(800);

  // NaN passes a range-only clamp -- both comparisons are false -- so an unguarded implementation
  // resolves offsets[NaN] to 0 and scrolls the list back to the very top, discarding the user's
  // position, while parking a pendingScrollCorrection whose identity can never resolve.
  el.scrollToIndex(Number.NaN, { align: "start", behavior: "auto" });
  await nextFrame();
  expect(base.scrollTop, "NaN clamps to index 0, not to a NaN offset").to.equal(
    0
  );
  expect(Number.isFinite(base.scrollTop)).to.be.true;
});

it('does not rescan the whole items array for active-item-id on every scroll frame', async () => {
  // `activeItemId` resolves to an index by scanning `items` with `keyOf`. `render()` re-runs on every
  // scroll frame (`listScrollTop` is reactive state), so an unmemoized scan is O(items) per frame
  // -- on a 50k-row list that is 50k `keyFunction` calls per frame, in 10 consumer components.
  let keyCalls = 0;
  const countingKey = (item: unknown) => {
    keyCalls++;
    return item as number;
  };
  const items = Array.from({ length: 5000 }, (_, i) => i);
  // Fixed `row-height` + `overscan="0"`: no dynamic row measurement, so this stays off the
  // ResizeObserver-loop path a 5000-row auto-measured list would otherwise trip.
  const el = (await fixture(html`
    <lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      overscan="0"
      active-item-id="4900"
      .items=${items}
      .keyFunction=${countingKey}
      .renderItem=${renderText}
    ></lr-virtual-list>
  `)) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();

  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  keyCalls = 0;

  // Ten scroll frames. Neither `items` nor `activeItemId` changes, so the resolved index cannot have
  // changed either -- the scan must not repeat.
  for (let frame = 0; frame < 10; frame++) {
    base.scrollTop = 100 + frame * 40;
    base.dispatchEvent(new Event("scroll"));
    await nextFrame();
    await el.updateComplete;
  }

  // Rendering the visible window legitimately calls keyOf per *rendered* row (a few dozen), so
  // this is a generous ceiling that still fails hard on a full 5000-row rescan per frame.
  expect(
    keyCalls,
    `keyFunction ran ${keyCalls} times across 10 scroll frames of a 5000-item list`
  ).to.be.lessThan(2000);
});

it("never trips Chromium's resize-observation loop guard while measuring rows and re-windowing", async () => {
  // Measuring a row rebuilds `offsets` and re-renders synchronously (from the microtask the row
  // ResizeObserver callback's `requestUpdate()` queues), which moves the window and therefore
  // `observe()`s the rows that just entered it. A brand-new observation is always active, and the
  // resize-observation loop has already broadcast that DOM depth for this frame, so the browser
  // marks it skipped and dispatches an uncaught `ErrorEvent` reading "ResizeObserver loop completed
  // with undelivered notifications". The harness turns any uncaught page error into a failure of
  // whichever test happens to be running, which is why this surfaced as unattributable flake across
  // this component's consumers rather than as a failure here.
  const roErrors: string[] = [];
  const captureRoError = (e: ErrorEvent): void => {
    if (
      typeof e.message === "string" &&
      e.message.includes("ResizeObserver loop")
    ) {
      roErrors.push(e.message);
      // Kept from failing an unrelated concurrently-running test either way; the assertion below
      // is what actually reports it.
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  };
  window.addEventListener("error", captureRoError, true);
  try {
    const items = Array.from({ length: 400 }, (_, i) => i);
    // Real heights spread far from DEFAULT_ROW_ESTIMATE_PX, so every measurement genuinely moves
    // the offsets and the window with them.
    const renderTall = (item: unknown, index: number) =>
      html`<div style="padding:${(index % 7) * 9}px">
        ${"row ".repeat((index % 11) + 1)}${item}
      </div>`;
    const el = (await fixture(html`
      <lr-virtual-list
        style="--lr-virtual-list-height:200px;width:300px"
        .items=${items}
        .renderItem=${renderTall}
        .keyFunction=${numberKey}
      ></lr-virtual-list>
    `)) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();

    const base = el.scrollContainer!;
    // Scroll *and* mutate `items` in the same tick, then advance exactly *one* frame -- the
    // component's own two-frame settling budget (`nextFrame()`) is precisely what hides this, so
    // waiting it out here would test the quiescent case instead of the contended one this
    // reproduces.
    const oneFrame = () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    for (let step = 0; step < 15; step++) {
      base.scrollTop = 3000 + step * 500;
      base.dispatchEvent(new Event("scroll"));
      el.items = items.slice(0, 400 - step);
      await el.updateComplete;
      await oneFrame();
    }
    await nextFrame();

    expect(
      roErrors.length,
      `dispatched ${roErrors.length} "ResizeObserver loop" errors while measuring and re-windowing`
    ).to.equal(0);
  } finally {
    window.removeEventListener("error", captureRoError, true);
  }
});

it("renders nothing per row until a renderItem callback is supplied", async () => {
  const el = (await fixture(html`
    <lr-virtual-list
      style="block-size: 200px"
      .items=${[1, 2, 3]}
    ></lr-virtual-list>
  `)) as LyraVirtualList;
  await el.updateComplete;
  const rows = el.shadowRoot!.querySelectorAll('[part="row"]');
  expect(rows.length).to.be.greaterThan(0);
  for (const row of rows) expect(row.textContent!.trim()).to.equal("");

  el.renderItem = (item) => `Row ${String(item)}`;
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="row"]')!.textContent!.trim()
  ).to.equal("Row 1");
});

/* --- external scroll element (`scrollElement`) --------------------------------------------- */

const EXTERNAL_SCROLLER_HEIGHT = 200;

const EXTERNAL_LEAD_IN_HEIGHT = 40;

/** A lead-in taller than the scrollport, so at `scroller.scrollTop === 0` the scroller sits
 *  entirely ABOVE the list: the list's true position in its own offset space is -600, which
 *  windowing clamps to 0 and every coordinate conversion must not. */
const EXTERNAL_TALL_LEAD_IN_HEIGHT = 600;

const EXTERNAL_ROW_HEIGHT = 40;

/** The shape a consumer builds when an ancestor -- not the list -- owns the scrollbar: a bounded
 *  scrollport, some lead-in content above the list, then the list itself. */
async function externalScrollFixture(
  direction: "ltr" | "rtl" = "ltr",
  leadIn: number = EXTERNAL_LEAD_IN_HEIGHT
): Promise<{ scroller: HTMLElement; el: LyraVirtualList }> {
  const items = Array.from({ length: 500 }, (_, i) => i);
  const scroller = (await fixture(html`
    <div
      dir=${direction}
      style="block-size:${EXTERNAL_SCROLLER_HEIGHT}px;overflow:auto"
    >
      <div style="block-size:${leadIn}px"></div>
      <lr-virtual-list
        row-height=${EXTERNAL_ROW_HEIGHT}
        overscan="0"
        .items=${items}
        .renderItem=${renderText}
        .keyFunction=${numberKey}
      ></lr-virtual-list>
    </div>
  `)) as HTMLElement;
  const el = scroller.querySelector("lr-virtual-list") as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  return { scroller, el };
}

function renderedIndices(el: LyraVirtualList): number[] {
  return el.renderedRows.map((row) =>
    Number(row.getAttribute("data-row-index"))
  );
}

it("virtualizes against an external scrollElement instead of its own viewport", async () => {
  const { scroller, el } = await externalScrollFixture();
  el.scrollElement = scroller;
  await el.updateComplete;
  await nextFrame();
  const base = el.scrollContainer!;

  // The component's own viewport stops being a scrollport ...
  expect(
    getComputedStyle(base).overflowY,
    "own viewport overflow-y once an external scrollElement is set"
  ).to.equal("visible");
  // ... and so has no independent scroll extent left of its own.
  expect(
    base.scrollHeight - base.clientHeight,
    "own viewport scrollable extent once an external scrollElement is set"
  ).to.be.at.most(1);

  expect(
    Math.min(...renderedIndices(el)),
    "first windowed row before scrolling the ancestor"
  ).to.equal(0);

  scroller.scrollTop = 4000;
  scroller.dispatchEvent(new Event("scroll"));
  await nextFrame();
  await el.updateComplete;

  // 4000px of ancestor scroll less the 40px lead-in above the list = 3960px into the list's own
  // offset space, which is row 99 at the top of the band.
  expect(
    Math.min(...renderedIndices(el)),
    "first windowed row after scrolling the ancestor"
  ).to.be.within(98, 100);
  expect(
    Math.max(...renderedIndices(el)),
    "last windowed row after scrolling the ancestor"
  ).to.be.at.least(103);
  await expect(el).to.be.accessible();
});

it("detaches its external scroll listeners on disconnect and re-attaches them on reconnect", async () => {
  const { scroller, el } = await externalScrollFixture();
  const added: string[] = [];
  const removed: string[] = [];
  const realAdd = scroller.addEventListener;
  const realRemove = scroller.removeEventListener;
  const countScroll = (types: string[]): number =>
    types.filter((type) => type === "scroll").length;
  scroller.addEventListener = function (this: HTMLElement, ...args: unknown[]) {
    added.push(String(args[0]));
    return (realAdd as (...a: unknown[]) => void).apply(this, args);
  } as typeof scroller.addEventListener;
  scroller.removeEventListener = function (
    this: HTMLElement,
    ...args: unknown[]
  ) {
    removed.push(String(args[0]));
    return (realRemove as (...a: unknown[]) => void).apply(this, args);
  } as typeof scroller.removeEventListener;
  try {
    el.scrollElement = scroller;
    await el.updateComplete;
    await nextFrame();
    expect(
      countScroll(added),
      "scroll listeners attached to the external scroller"
    ).to.equal(1);

    const parent = el.parentNode as ParentNode;
    el.remove();
    await nextFrame();
    expect(
      countScroll(removed),
      "scroll listeners removed from the external scroller on disconnect"
    ).to.equal(1);

    parent.appendChild(el);
    await el.updateComplete;
    await nextFrame();
    expect(
      countScroll(added),
      "scroll listeners re-attached to the external scroller on reconnect"
    ).to.equal(2);

    scroller.scrollTop = 4000;
    scroller.dispatchEvent(new Event("scroll"));
    await nextFrame();
    await el.updateComplete;
    expect(
      Math.min(...renderedIndices(el)),
      "first windowed row after reconnecting and scrolling the ancestor"
    ).to.be.within(98, 100);
  } finally {
    scroller.addEventListener = realAdd;
    scroller.removeEventListener = realRemove;
  }
});

it("keeps its own viewport scrolling while scrollElement is unset, and round-trips back to it", async () => {
  const { scroller, el } = await externalScrollFixture();
  const base = el.scrollContainer!;
  expect(
    el.scrollElement === undefined,
    "scrollElement defaults to no external scroller"
  ).to.be.true;
  expect(
    getComputedStyle(base).overflowY,
    "own viewport overflow-y by default"
  ).to.equal("auto");
  expect(
    base.getAttribute("tabindex"),
    "own viewport tab stop by default"
  ).to.equal("0");

  el.scrollElement = scroller;
  await el.updateComplete;
  await nextFrame();
  expect(
    getComputedStyle(base).overflowY,
    "own viewport overflow-y while an external scrollElement is set"
  ).to.equal("visible");
  expect(
    base.getAttribute("tabindex"),
    "own viewport tab stop while an external scrollElement is set"
  ).to.equal(null);

  el.scrollElement = undefined;
  await el.updateComplete;
  await nextFrame();
  expect(
    getComputedStyle(base).overflowY,
    "own viewport overflow-y after clearing scrollElement"
  ).to.equal("auto");
  expect(
    base.getAttribute("tabindex"),
    "own viewport tab stop after clearing scrollElement"
  ).to.equal("0");

  base.scrollTop = 4000;
  base.dispatchEvent(new Event("scroll"));
  await nextFrame();
  await el.updateComplete;
  expect(
    Math.min(...renderedIndices(el)),
    "first windowed row after scrolling its own viewport again"
  ).to.equal(100);

  // Neither an Element nor a Window: ignored, rather than throwing or half-disabling the viewport.
  (el as unknown as { scrollElement: unknown }).scrollElement = "scroller";
  await el.updateComplete;
  await nextFrame();
  expect(
    getComputedStyle(base).overflowY,
    "own viewport overflow-y for a non-element scrollElement value"
  ).to.equal("auto");
});

it("hands the inline axis to the external scrollElement under dir=rtl", async () => {
  // Rows that opted out of wrapping are the only way the inline axis is observable at all, and RTL
  // is the direction where that axis overflows towards the *start* edge -- so this fixture asserts
  // the documented handover ("horizontal scrolling becomes the external scroller's job") on the
  // side a physical-property mistake would get wrong, instead of repeating the LTR block-axis
  // assertion under a dir attribute that nothing on the path reads.
  const items = Array.from({ length: 500 }, (_, i) => i);
  const wideRow = (item: unknown) =>
    html`<div style="inline-size:900px;white-space:nowrap">row ${item}</div>`;
  const scroller = (await fixture(html`
    <div
      dir="rtl"
      style="block-size:${EXTERNAL_SCROLLER_HEIGHT}px;inline-size:300px;overflow:auto"
    >
      <div style="block-size:${EXTERNAL_LEAD_IN_HEIGHT}px"></div>
      <lr-virtual-list
        row-height=${EXTERNAL_ROW_HEIGHT}
        overscan="0"
        .items=${items}
        .renderItem=${wideRow}
        .keyFunction=${numberKey}
      ></lr-virtual-list>
    </div>
  `)) as HTMLElement;
  const el = scroller.querySelector("lr-virtual-list") as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  const base = el.scrollContainer!;

  expect(
    getComputedStyle(base).direction,
    "the exercised path is genuinely RTL"
  ).to.equal("rtl");
  expect(
    getComputedStyle(base).overflowX,
    "inline overflow while the list still owns its scrollport"
  ).to.equal("auto");
  expect(
    base.scrollWidth - base.clientWidth,
    "the list's own inline scroll extent before the handover"
  ).to.be.greaterThan(100);
  expect(
    scroller.scrollWidth - scroller.clientWidth,
    "the ancestor's inline scroll extent before the handover"
  ).to.be.at.most(1);

  el.scrollElement = scroller;
  await el.updateComplete;
  await nextFrame();

  expect(
    getComputedStyle(base).overflowX,
    "inline overflow once the ancestor owns the scrollport"
  ).to.equal("visible");
  expect(
    scroller.scrollWidth - scroller.clientWidth,
    "the ancestor's inline scroll extent after the handover"
  ).to.be.greaterThan(100);
  // RTL puts the inline start at the right edge, so a row begins there -- not at the left.
  const rowRight = el.renderedRows[0]!.getBoundingClientRect().right;
  expect(
    rowRight,
    "a row's inline-start edge under RTL"
  ).to.be.closeTo(base.getBoundingClientRect().right, 2);

  scroller.scrollTop = 2000;
  scroller.dispatchEvent(new Event("scroll"));
  await nextFrame();
  await el.updateComplete;

  expect(
    Math.min(...renderedIndices(el)),
    "first windowed row after scrolling the RTL ancestor"
  ).to.be.within(48, 50);
});

it("virtualizes against the window when scrollElement is the window", async () => {
  // Deliberately NOT the nested-scroller fixture above: the page itself has to be the scrollport,
  // so the list must sit directly in it rather than inside a 200px-tall ancestor that clips it.
  const items = Array.from({ length: 500 }, (_, i) => i);
  const el = (await fixture(html`
    <lr-virtual-list
      row-height=${EXTERNAL_ROW_HEIGHT}
      overscan="0"
      .items=${items}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>
  `)) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();

  const previousScrollY = window.scrollY;
  try {
    el.scrollElement = window;
    await el.updateComplete;
    await nextFrame();

    window.scrollTo({ top: 4000 });
    window.dispatchEvent(new Event("scroll"));
    await nextFrame();
    await el.updateComplete;

    // Read back the geometry the page scroll actually produced rather than assuming where the
    // fixture sits: what matters is that the list windowed to it at all.
    const spacer = el.shadowRoot!.querySelector(
      '[part="spacer"]'
    ) as HTMLElement;
    const localTop = Math.max(0, -spacer.getBoundingClientRect().top);
    expect(localTop, "the page scrolled past the top of the list").to.be.greaterThan(1000);
    expect(
      Math.min(...renderedIndices(el)),
      "first windowed row after scrolling the page"
    ).to.equal(Math.floor(localTop / EXTERNAL_ROW_HEIGHT));
  } finally {
    window.scrollTo({ top: previousScrollY });
  }
});

it("drops its own viewport hover outline while an external scrollElement drives it", async () => {
  const { scroller, el } = await externalScrollFixture();
  const base = el.scrollContainer!;
  try {
    await hoverUntilMatched(
      scroller,
      "pointer never landed on the list's own scroll viewport"
    );
    await waitUntil(
      () => getComputedStyle(base).outlineStyle === "solid",
      "the list's own scroll viewport never took its hover outline"
    );

    el.scrollElement = scroller;
    await el.updateComplete;
    await nextFrame();
    await hoverUntilMatched(
      scroller,
      "pointer never landed on the externally-scrolled viewport"
    );
    await waitUntil(
      () => getComputedStyle(base).outlineStyle === "none",
      "the externally-scrolled viewport kept a hover outline it can no longer honour"
    );
  } finally {
    await resetMouse();
  }
});

/* The list-coordinate contract under an external scroller: every public position API keeps
   answering in the list's own offsets, and the component converts. The regression these guard is
   converting through the ZERO-CLAMPED position: while the scroller still sits above the list, the
   true list-space position is negative, and measuring a conversion from the clamp lands every
   absolute target short by exactly the distance the scroller has yet to travel. */

it("scrollToIndex lands the row at the band's top while the external scroller is above the list", async () => {
  const { scroller, el } = await externalScrollFixture(
    "ltr",
    EXTERNAL_TALL_LEAD_IN_HEIGHT
  );
  el.scrollElement = scroller;
  await el.updateComplete;
  await nextFrame();

  expect(
    scroller.scrollTop,
    "the external scroller starts parked above the list"
  ).to.equal(0);
  expect(
    el.indexAtOffset(0),
    "the window is pinned to the first row before any scrolling"
  ).to.equal(0);

  el.scrollToIndex(100, { align: "start", behavior: "auto" });
  scroller.dispatchEvent(new Event("scroll"));
  await nextFrame();
  await el.updateComplete;

  // 600px of lead-in + 100 rows x 40px. Deriving the move from the clamped 0 instead of the real
  // -600 stops 600px (15 rows) short, at row 85.
  expect(
    scroller.scrollTop,
    "external scroller position that puts row 100 at the top of the band"
  ).to.be.closeTo(EXTERNAL_TALL_LEAD_IN_HEIGHT + 100 * EXTERNAL_ROW_HEIGHT, 1);
  expect(
    Math.min(...renderedIndices(el)),
    "first windowed row after scrollToIndex(100)"
  ).to.equal(100);
});

it("keeps offsetForIndex/indexAtOffset in the list's own offsets under an external scrollElement", async () => {
  const { scroller, el } = await externalScrollFixture(
    "ltr",
    EXTERNAL_TALL_LEAD_IN_HEIGHT
  );
  el.scrollElement = scroller;
  await el.updateComplete;
  await nextFrame();

  const offset = el.offsetForIndex(100);
  expect(
    offset,
    "offsetForIndex measures from the top of the list, not the top of the scroller"
  ).to.equal(100 * EXTERNAL_ROW_HEIGHT);
  expect(
    el.indexAtOffset(offset),
    "indexAtOffset round-trips offsetForIndex while the scroller is above the list"
  ).to.equal(100);

  scroller.scrollTop = EXTERNAL_TALL_LEAD_IN_HEIGHT + 3000;
  scroller.dispatchEvent(new Event("scroll"));
  await nextFrame();
  await el.updateComplete;

  expect(
    el.offsetForIndex(100),
    "offsetForIndex is unchanged by the external scroller's position"
  ).to.equal(offset);
  expect(
    el.indexAtOffset(offset),
    "indexAtOffset is unchanged by the external scroller's position"
  ).to.equal(100);
  expect(
    Math.min(...renderedIndices(el)),
    "first windowed row for 3000px into the list's own offset space"
  ).to.equal(75);
});

it("reports lr-virtual-scroll in list offsets, not the external scroller's own position", async () => {
  const { scroller, el } = await externalScrollFixture(
    "ltr",
    EXTERNAL_TALL_LEAD_IN_HEIGHT
  );
  el.scrollElement = scroller;
  await el.updateComplete;
  await nextFrame();
  const details: { scrollTop: number; viewportHeight: number }[] = [];
  el.addEventListener("lr-virtual-scroll", (e) =>
    details.push((e as CustomEvent).detail)
  );

  scroller.scrollTop = EXTERNAL_TALL_LEAD_IN_HEIGHT + 1000;
  scroller.dispatchEvent(new Event("scroll"));
  await nextFrame();
  await el.updateComplete;

  expect(
    details.length,
    "one lr-virtual-scroll per frame of external scrolling"
  ).to.equal(1);
  expect(
    details[0]!.scrollTop,
    "detail.scrollTop is how far the list has scrolled, not the scroller's own position"
  ).to.be.closeTo(1000, 1);
  expect(
    details[0]!.viewportHeight,
    "detail.viewportHeight is the external scroller's band"
  ).to.be.closeTo(EXTERNAL_SCROLLER_HEIGHT, 1);
});

it("aligns an early row to the bottom of the band the external scroller has not reached yet", async () => {
  // The same clamp, one call site over: a list offset below zero is meaningless for this
  // component's own viewport but legal under an external scroller, and `align: "end"` on row 0
  // genuinely asks for one (row 0's bottom is 40px into a 200px band, so the band's top belongs
  // 160px ABOVE the list).
  const { scroller, el } = await externalScrollFixture(
    "ltr",
    EXTERNAL_TALL_LEAD_IN_HEIGHT
  );
  el.scrollElement = scroller;
  await el.updateComplete;
  await nextFrame();

  el.scrollToIndex(0, { align: "end", behavior: "auto" });
  scroller.dispatchEvent(new Event("scroll"));
  await nextFrame();
  await el.updateComplete;

  expect(
    scroller.scrollTop,
    "external scroller position that puts row 0's bottom at the band's bottom"
  ).to.be.closeTo(
    EXTERNAL_TALL_LEAD_IN_HEIGHT +
      EXTERNAL_ROW_HEIGHT -
      EXTERNAL_SCROLLER_HEIGHT,
    1.5
  );
  // Measured from [part="spacer"], the origin of the list's offset space -- a row's own box is
  // content-sized in fixed row-height mode, so its rect is not the bottom of its 40px slot.
  const spacerTop = (
    el.shadowRoot!.querySelector('[part="spacer"]') as HTMLElement
  ).getBoundingClientRect().top;
  expect(
    spacerTop + EXTERNAL_ROW_HEIGHT,
    "the bottom of row 0's slot against the external scrollport's bottom edge"
  ).to.be.closeTo(scroller.getBoundingClientRect().bottom, 2);
});

/* --- auto-height measurement inside the browser's resize-observation loop ------------------- */

/** Real row heights deliberately far from the 48px estimate an unmeasured row contributes, so the
 *  first measurement of a freshly revealed window really does move the list's own extent -- the
 *  write that must not land while the browser is delivering resize observations. */
const AUTO_ROW_HEIGHTS = [96, 72, 120, 84];

const autoRowHeight = (index: number): number =>
  AUTO_ROW_HEIGHTS[index % AUTO_ROW_HEIGHTS.length]!;

const renderAutoHeightRow = (item: unknown, index: number) =>
  html`<div style="block-size:${autoRowHeight(index)}px">item ${item}</div>`;

const AUTO_HEIGHT_ITEM_COUNT = 300;

/**
 * Runs `body` with every uncaught window error recorded, through both delivery paths -- an `error`
 * listener and the `onerror` handler property -- restoring both afterwards. A ResizeObserver loop
 * notice is never a thrown exception in any of this component's own frames: the browser fires it at
 * the window, so only a window-level handler can observe it at all.
 */
async function recordWindowErrors(
  body: () => Promise<void>
): Promise<string[]> {
  const messages: string[] = [];
  const listener = (event: ErrorEvent): void => {
    messages.push(event.message);
  };
  const previousOnError = window.onerror;
  window.addEventListener('error', listener);
  window.onerror = (event, source, lineno, colno, error) => {
    messages.push(
      typeof event === 'string' ? event : (event as ErrorEvent).message
    );
    return previousOnError
      ? previousOnError.call(window, event, source, lineno, colno, error)
      : false;
  };
  try {
    await body();
  } finally {
    window.removeEventListener('error', listener);
    window.onerror = previousOnError;
  }
  return [...new Set(messages)];
}

/** The reported shape: `row-height="auto"` rows inside a consumer-owned scrollport. */
async function externalAutoHeightFixture(
  projection: 'shadow' | 'light'
): Promise<{ scroller: HTMLElement; el: LyraVirtualList }> {
  const items = Array.from(
    { length: AUTO_HEIGHT_ITEM_COUNT },
    (_, index) => index
  );
  const scroller = (await fixture(html`
    <div style="block-size:${EXTERNAL_SCROLLER_HEIGHT}px;overflow:auto">
      <div style="block-size:${EXTERNAL_LEAD_IN_HEIGHT}px"></div>
      <lr-virtual-list
        row-height="auto"
        row-projection=${projection}
        .items=${items}
        .renderItem=${renderAutoHeightRow}
        .keyFunction=${numberKey}
      ></lr-virtual-list>
    </div>
  `)) as HTMLElement;
  const el = scroller.querySelector('lr-virtual-list') as LyraVirtualList;
  el.scrollElement = scroller;
  await el.updateComplete;
  await nextFrame();
  return { scroller, el };
}

for (const projection of ['shadow', 'light'] as const) {
  it(`measures a window revealed by an external jump to the end without a ResizeObserver loop error (row-projection="${projection}")`, async () => {
    const { scroller, el } = await externalAutoHeightFixture(projection);
    /** The window has caught up with the scroll position, and every row in it contributes its own
     *  measured height to the offsets rather than the unmeasured-row estimate. */
    const settled = (): boolean => {
      const indices = renderedIndices(el);
      if (indices.length === 0) return false;
      const anchor = el.indexAtOffset(
        scroller.scrollTop - EXTERNAL_LEAD_IN_HEIGHT
      );
      if (!indices.includes(anchor)) return false;
      return indices.every(
        (index) =>
          Math.abs(
            el.offsetForIndex(index + 1) -
              el.offsetForIndex(index) -
              autoRowHeight(index)
          ) <= 1
      );
    };

    const errors = await recordWindowErrors(async () => {
      scroller.scrollTop = scroller.scrollHeight;
      scroller.dispatchEvent(new Event('scroll'));
      await waitUntil(settled, 'the revealed window measured and settled', {
        timeout: 3000,
        interval: 30,
      });
      await el.updateComplete;
      await nextFrame();
      await nextFrame();
    });

    expect(
      errors.join(' | '),
      'uncaught window errors raised while the revealed window measured'
    ).to.equal('');

    // Error-free is only half of it: the extent has to be the one the measurements imply, and the
    // rendered rows have to sit where the offsets say they do.
    const indices = renderedIndices(el);
    expect(indices.length, 'rows windowed after the jump').to.be.greaterThan(0);
    for (const index of indices) {
      expect(
        el.offsetForIndex(index + 1) - el.offsetForIndex(index),
        `measured height folded into the offsets for row ${index}`
      ).to.be.closeTo(autoRowHeight(index), 1);
    }
    const spacer = el.shadowRoot!.querySelector(
      '[part="spacer"]'
    ) as HTMLElement;
    expect(
      spacer.getBoundingClientRect().height,
      "the rendered extent against the list's own offset space"
    ).to.be.closeTo(el.offsetForIndex(AUTO_HEIGHT_ITEM_COUNT), 1);
    expect(
      el.renderedRows[0]!.getBoundingClientRect().top -
        spacer.getBoundingClientRect().top,
      'the first windowed row against its own offset'
    ).to.be.closeTo(el.offsetForIndex(indices[0]!), 1.5);
  });
}

it('drops a measurement stashed for the frame flush when the list disconnects first', async () => {
  const { el } = await externalAutoHeightFixture('shadow');
  const internals = el as unknown as {
    onRowsResized(entries: ResizeObserverEntry[]): void;
    pendingRowMeasurements: Map<string, { index: number; height: number }>;
    measuredHeights: Map<string, number>;
  };
  const row = el.renderedRows[0]!;
  // One delivery by hand, reported at a height nowhere near the row's real one. The browser would
  // run this from its own resize-observation loop, which is what makes the fold wait for a frame.
  internals.onRowsResized([
    {
      target: row,
      borderBoxSize: [{ blockSize: 250, inlineSize: 100 }],
    } as unknown as ResizeObserverEntry,
  ]);
  expect(
    internals.pendingRowMeasurements.size,
    'observations stashed for the frame flush'
  ).to.equal(1);

  el.remove();
  expect(
    internals.pendingRowMeasurements.size,
    'observations left behind by the disconnect that cancelled their frame'
  ).to.equal(0);
  await nextFrame();
  await el.updateComplete;
  expect(
    [...internals.measuredHeights.values()].includes(250),
    'the dropped observation never reaches the height cache afterwards'
  ).to.equal(false);
});

it('adds no await hop of its own to Lit’s update cycle', async () => {
  // Twenty components in this package compose this one, set `renderItem` from their own render,
  // and then read rows back out of this element's shadow root after their OWN `updateComplete` --
  // a microtask coincidence, not a documented Lit guarantee, and one this element can break from
  // the inside. Lit's `__enqueueUpdate()` does `const result = this.scheduleUpdate(); if (result
  // != null) await result;`, so a `scheduleUpdate()` that returns a promise delays the resolution
  // of this element's own update promise, the next cycle chains onto that delay, and the parent's
  // read lands a render early. That shipped once (`lr-terminal`'s per-line match/highlight test
  // caught it) and nothing about the surrounding code says the return value is load-bearing, so
  // pin it here rather than rediscovering it through a consumer's suite.
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .items=${[1, 2, 3, 4, 5]}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  await el.updateComplete;

  el.overscan = 3;
  expect(el.isUpdatePending, 'an update is pending to be scheduled').to.equal(
    true
  );
  const internals = el as unknown as { scheduleUpdate(): unknown };
  const scheduled = internals.scheduleUpdate();
  expect(
    scheduled === undefined,
    'scheduleUpdate() returns nothing, so Lit awaits nothing extra before settling updateComplete'
  ).to.equal(true);
  expect(
    el.isUpdatePending,
    'and it performed that update synchronously, as the default does'
  ).to.equal(false);
});
