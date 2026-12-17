import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { fixture, expect, html, oneEvent, aTimeout, waitUntil } from '@open-wc/testing';
import '../../lr-virtual-list.js';
import { type LyraVirtualList, type LyraVirtualListIndexedSource } from '../../lr-virtual-list.js';

const numberKey = (item: unknown) => item as number;

const stringKey = (item: unknown) => item as string;

const renderText = (item: unknown, index: number) =>
  html`item ${item}#${index}`;

it("scrollToIndex clamps an out-of-range index instead of throwing", async () => {
  const items = Array.from({ length: 10 }, (_, i) => i);
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .items=${items}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  expect(() => el.scrollToIndex(999, { behavior: "auto" })).to.not.throw();
  expect(() => el.scrollToIndex(-5, { behavior: "auto" })).to.not.throw();
});

it("scrollToIndex is a no-op against an empty items array", async () => {
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      .items=${[]}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  expect(() => el.scrollToIndex(0)).to.not.throw();
});

it('forces an instant scroll under prefers-reduced-motion even when "smooth" is requested', async () => {
  const originalMatchMedia = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)",
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;

  try {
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

    // A consumer stylesheet asking for smooth scrolling must not bring the animation back.
    base.style.scrollBehavior = "smooth";
    el.scrollToIndex(20, { align: "start", behavior: "smooth" });
    // Reduced motion forces an immediate jump -- scrollTop already landed
    // synchronously rather than animating over several frames.
    expect(base.scrollTop).to.equal(800);
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

it("in row-height='auto' mode, issues one corrective re-scroll once the target row's real height arrives", async () => {
  const tallRender = () =>
    html`<div style="block-size:100px;box-sizing:border-box;">row</div>`;
  const items = Array.from({ length: 30 }, (_, i) => i);
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      overscan="0"
      .items=${items}
      .renderItem=${tallRender}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  await nextFrame();
  await el.updateComplete;

  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  // Row 25 is far outside both the currently-rendered window and any
  // measured offsets -- its estimate-based offset (DEFAULT_ROW_ESTIMATE_PX
  // per row) undershoots its real 100px-tall offset substantially. `'end'`
  // alignment is used because it targets the row's *bottom* edge
  // (offsets[index + 1]), which is exactly the value that shifts once this
  // row's own real height is measured -- unlike `'start'`, whose target is
  // the row's top edge and depends only on the (here, never-rendered and so
  // never re-measured) rows before it.
  el.scrollToIndex(25, { align: "end", behavior: "auto" });
  const estimateBasedTop = base.scrollTop;
  await nextFrame();
  await nextFrame();
  await el.updateComplete;

  // Once row 25 actually renders and gets measured at 100px, the corrective
  // re-scroll lands well past the estimate-based guess.
  expect(base.scrollTop).to.be.greaterThan(estimateBasedTop);
});

it('keeps an active-item-id target visible while tall preceding rows replace their estimates', async () => {
  const originalMatchMedia = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)",
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  try {
    const items = Array.from({ length: 50 }, (_, index) => index);
    const el = await fixture<LyraVirtualList>(html`
      <lr-virtual-list
        style="--lr-virtual-list-height:200px"
        overscan="3"
        .items=${items}
        .renderItem=${(_item: unknown, index: number) => html`
          <div
            style="block-size:${index >= 20 && index < 25 ? 220 : 40}px"
          ></div>
        `}
        .keyFunction=${numberKey}
      ></lr-virtual-list>
    `);
    await nextFrame();
    el.activeItemId = 25;
    await el.updateComplete;

    await waitUntil(
      () => {
        const row = el.shadowRoot!.querySelector<HTMLElement>(
          '[part="row"][data-row-index="25"]'
        );
        if (!row) return false;
        const rowRect = row.getBoundingClientRect();
        const viewportRect = el.scrollContainer!.getBoundingClientRect();
        return (
          rowRect.top >= viewportRect.top - 0.5 &&
          rowRect.bottom <= viewportRect.bottom + 0.5
        );
      },
      "active row remains inside the viewport after measurement correction",
      {
        timeout: 4000,
        interval: 20,
      }
    );
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

it("cancels an estimate correction on manual scroll intent and source replacement", async () => {
  const el = await fixture<LyraVirtualList>(html`
    <lr-virtual-list
      style="--lr-virtual-list-height:200px"
      .items=${Array.from({ length: 50 }, (_, index) => index)}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>
  `);
  await nextFrame();
  const internals = el as unknown as { pendingScrollCorrection?: unknown };
  el.scrollToIndex(25, { align: "end", behavior: "auto" });
  expect(internals.pendingScrollCorrection === undefined).to.equal(false);
  el.scrollContainer!.dispatchEvent(new WheelEvent("wheel"));
  expect(internals.pendingScrollCorrection === undefined).to.equal(true);

  el.scrollToIndex(25, { align: "end", behavior: "auto" });
  expect(internals.pendingScrollCorrection === undefined).to.equal(false);
  el.scrollContainer!.dispatchEvent(
    new KeyboardEvent("keydown", { key: "PageDown" })
  );
  expect(internals.pendingScrollCorrection === undefined).to.equal(true);

  el.scrollToIndex(25, { align: "end", behavior: "auto" });
  expect(internals.pendingScrollCorrection === undefined).to.equal(false);
  el.items = Array.from({ length: 50 }, (_, index) => index + 100);
  await el.updateComplete;
  expect(internals.pendingScrollCorrection === undefined).to.equal(true);
});

it("emits lr-visible-range-change once the container is measured after mount", async () => {
  const el = document.createElement("lr-virtual-list") as LyraVirtualList;
  el.setAttribute("style", "--lr-virtual-list-height:200px");
  el.setAttribute("row-height", "40");
  el.items = Array.from({ length: 30 }, (_, i) => i);
  el.renderItem = renderText;
  el.keyFunction = numberKey;

  const eventPromise = oneEvent(el, "lr-visible-range-change");
  document.body.appendChild(el);
  const ev = await eventPromise;
  expect(ev.detail.start).to.equal(0);
  expect(ev.detail.end).to.be.greaterThan(0);
  el.remove();
});

it("re-emits a populated range after an empty transition restores the same window", async () => {
  const items = Array.from({ length: 30 }, (_, i) => i);
  const el = document.createElement("lr-virtual-list") as LyraVirtualList;
  el.setAttribute("style", "--lr-virtual-list-height:200px");
  el.setAttribute("row-height", "40");
  el.items = items;
  el.renderItem = renderText;
  el.keyFunction = numberKey;

  const initialRange = oneEvent(el, "lr-visible-range-change");
  document.body.appendChild(el);
  try {
    const initial = await initialRange;
    const ranges: Array<{ start: number; end: number }> = [];
    el.addEventListener("lr-visible-range-change", (event) => {
      const { start, end } = (
        event as CustomEvent<{ start: number; end: number }>
      ).detail;
      ranges.push({ start, end });
    });

    el.items = [];
    await el.updateComplete;
    expect(ranges.length).to.equal(0);

    el.items = items;
    await el.updateComplete;
    expect(ranges.length).to.equal(1);
    expect(ranges[0]?.start).to.equal(initial.detail.start);
    expect(ranges[0]?.end).to.equal(initial.detail.end);
  } finally {
    el.remove();
  }
});

it("coalesces rapid scroll events into a single visible-range recompute per animation frame", async () => {
  const items = Array.from({ length: 100 }, (_, i) => i);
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
  let count = 0;
  el.addEventListener("lr-visible-range-change", () => count++);

  base.scrollTop = 100;
  base.dispatchEvent(new Event("scroll"));
  base.scrollTop = 200;
  base.dispatchEvent(new Event("scroll"));
  base.scrollTop = 400;
  base.dispatchEvent(new Event("scroll"));
  await nextFrame();
  await el.updateComplete;

  expect(
    count,
    "three rapid scroll events should coalesce to one recompute"
  ).to.equal(1);
});

it("cancels a pending scroll frame when disconnected before it runs", async () => {
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .items=${Array.from({ length: 30 }, (_, i) => i)}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();

  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  base.scrollTop = 200;
  base.dispatchEvent(new Event("scroll"));
  el.remove();
  await nextFrame();
});

it("binds observers and frames to the adopted owner and rejects retired callbacks", async () => {
  interface ResizeRecord {
    callback: ResizeObserverCallback;
    disconnects: number;
  }
  interface MutationRecordState {
    callback: MutationCallback;
    disconnects: number;
    instance: MutationObserver;
  }
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      .items=${Array.from({ length: 30 }, (_, i) => i)}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  el.remove();

  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const originalResizeObserver = frameWindow.ResizeObserver;
  const originalMutationObserver = frameWindow.MutationObserver;
  const originalRequestAnimationFrame = frameWindow.requestAnimationFrame;
  const originalCancelAnimationFrame = frameWindow.cancelAnimationFrame;
  const resizeRecords: ResizeRecord[] = [];
  const mutationRecords: MutationRecordState[] = [];
  const frameCallbacks = new Map<number, FrameRequestCallback>();
  const retiredFrameCallbacks: FrameRequestCallback[] = [];
  const cancelledFrames: number[] = [];
  let nextHandle = 70;
  class OwnerResizeObserver implements ResizeObserver {
    private readonly record: ResizeRecord;
    constructor(callback: ResizeObserverCallback) {
      this.record = { callback, disconnects: 0 };
      resizeRecords.push(this.record);
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {
      this.record.disconnects += 1;
    }
  }
  class OwnerMutationObserver implements MutationObserver {
    private readonly record: MutationRecordState;
    constructor(callback: MutationCallback) {
      this.record = { callback, disconnects: 0, instance: this };
      mutationRecords.push(this.record);
    }
    observe(): void {}
    takeRecords(): MutationRecord[] {
      return [];
    }
    disconnect(): void {
      this.record.disconnects += 1;
    }
  }
  frameWindow.ResizeObserver = OwnerResizeObserver;
  frameWindow.MutationObserver = OwnerMutationObserver;
  frameWindow.requestAnimationFrame = ((
    callback: FrameRequestCallback
  ): number => {
    const handle = nextHandle++;
    frameCallbacks.set(handle, callback);
    retiredFrameCallbacks.push(callback);
    return handle;
  }) as typeof frameWindow.requestAnimationFrame;
  frameWindow.cancelAnimationFrame = ((handle: number): void => {
    cancelledFrames.push(handle);
    frameCallbacks.delete(handle);
  }) as typeof frameWindow.cancelAnimationFrame;

  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    expect(
      resizeRecords.length,
      "row, group, sticky, and container observers use the owner window"
    ).to.equal(4);
    expect(
      "stickyFocusObserver" in (el as unknown as Record<string, unknown>),
      "inert sticky copies install no caller-subtree traversal observer"
    ).to.equal(false);

    resizeRecords[0]!.callback([], {} as ResizeObserver);
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.scrollTop = 120;
    base.dispatchEvent(new frameWindow.Event("scroll"));
    expect(
      frameCallbacks.size,
      "resize and scroll work schedule through the owner window"
    ).to.equal(2);

    let scrollEvents = 0;
    el.addEventListener("lr-virtual-scroll", () => {
      scrollEvents += 1;
    });
    document.adoptNode(el);
    expect(
      cancelledFrames.length,
      "adoption cancels both owner-window frames"
    ).to.equal(2);
    expect(resizeRecords.every((record) => record.disconnects > 0)).to.equal(
      true
    );

    resizeRecords.forEach((record) =>
      record.callback([], {} as ResizeObserver)
    );
    retiredFrameCallbacks.forEach((callback) => callback(0));
    expect(
      scrollEvents,
      "retired observer/frame work cannot emit after adoption"
    ).to.equal(0);
    expect(
      frameCallbacks.size,
      "retired callbacks cannot schedule new owner work"
    ).to.equal(0);
  } finally {
    frameWindow.ResizeObserver = originalResizeObserver;
    frameWindow.MutationObserver = originalMutationObserver;
    frameWindow.requestAnimationFrame = originalRequestAnimationFrame;
    frameWindow.cancelAnimationFrame = originalCancelAnimationFrame;
    if (el.ownerDocument !== document) document.adoptNode(el);
    el.remove();
    frame.remove();
  }
});

it("fails closed when an adopted owner lacks observer capabilities", async () => {
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .items=${[1, 2, 3]}
      .renderItem=${renderText}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  el.remove();
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const originalResizeObserver = frameWindow.ResizeObserver;
  const originalMutationObserver = frameWindow.MutationObserver;
  Object.defineProperty(frameWindow, "ResizeObserver", {
    configurable: true,
    value: undefined,
  });
  Object.defineProperty(frameWindow, "MutationObserver", {
    configurable: true,
    value: undefined,
  });
  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    expect(
      (el as unknown as { rowResizeObserver?: ResizeObserver })
        .rowResizeObserver === undefined
    ).to.be.true;
  } finally {
    el.remove();
    Object.defineProperty(frameWindow, "ResizeObserver", {
      configurable: true,
      writable: true,
      value: originalResizeObserver,
    });
    Object.defineProperty(frameWindow, "MutationObserver", {
      configurable: true,
      writable: true,
      value: originalMutationObserver,
    });
    if (el.ownerDocument !== document) document.adoptNode(el);
    frame.remove();
  }
});

it("keeps the scroll position anchored when a measured row above the viewport grows", async () => {
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      overscan="100"
      .items=${Array.from({ length: 20 }, (_, i) => i)}
      .renderItem=${() =>
        html`<div style="block-size:48px;box-sizing:border-box">row</div>`}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  await nextFrame();

  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  base.scrollTop = 400;
  const before = base.scrollTop;
  const firstRow = el.shadowRoot!.querySelector('[part="row"]') as HTMLElement;
  (firstRow.firstElementChild as HTMLElement).style.blockSize = "100px";
  await nextFrame();
  await nextFrame();

  expect(base.scrollTop).to.be.greaterThan(before);
});

it("fires lr-load-more once when scrolling near the bottom while has-more is true and loading is false", async () => {
  const items = Array.from({ length: 20 }, (_, i) => i);
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      has-more
      .items=${items}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();

  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const eventPromise = oneEvent(el, "lr-load-more");
  base.scrollTop = base.scrollHeight; // jump to the bottom
  base.dispatchEvent(new Event("scroll"));
  await eventPromise; // resolves iff lr-load-more fires
});

it("does not refire lr-load-more while already loading, and re-arms after scrolling away and back", async () => {
  const items = Array.from({ length: 20 }, (_, i) => i);
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      has-more
      .items=${items}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();

  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  let count = 0;
  el.addEventListener("lr-load-more", () => count++);

  base.scrollTop = base.scrollHeight;
  base.dispatchEvent(new Event("scroll"));
  await nextFrame();
  await el.updateComplete;
  expect(count).to.equal(1);

  // Still at the bottom, and loading -- must not refire.
  el.loading = true;
  base.dispatchEvent(new Event("scroll"));
  await nextFrame();
  await el.updateComplete;
  expect(count, "should not refire while loading").to.equal(1);

  el.loading = false;
  base.dispatchEvent(new Event("scroll"));
  await nextFrame();
  await el.updateComplete;
  expect(
    count,
    "should not refire just because loading finished while still at the same bottom approach"
  ).to.equal(1);

  // Scroll away from the bottom, then back -- a fresh approach re-arms it.
  base.scrollTop = 0;
  base.dispatchEvent(new Event("scroll"));
  await nextFrame();
  await el.updateComplete;

  base.scrollTop = base.scrollHeight;
  base.dispatchEvent(new Event("scroll"));
  await nextFrame();
  await el.updateComplete;
  expect(
    count,
    "re-approaching the bottom after leaving it should fire again"
  ).to.equal(2);
});

it("never fires lr-load-more when has-more is false", async () => {
  const items = Array.from({ length: 20 }, (_, i) => i);
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .items=${items}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();

  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  let fired = false;
  el.addEventListener("lr-load-more", () => (fired = true));

  base.scrollTop = base.scrollHeight;
  base.dispatchEvent(new Event("scroll"));
  // wait-reason: negative assertion; no load-more event may fire within the window
  await aTimeout(100);
  expect(fired).to.be.false;
});

it("reflects loading via the loading attribute and aria-busy on the scroll container", async () => {
  const el = (await fixture(
    html`<lr-virtual-list
      loading
      .items=${[]}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  expect(el.hasAttribute("loading")).to.be.true;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.getAttribute("aria-busy")).to.equal("true");
  el.loading = false;
  await el.updateComplete;
  expect(base.getAttribute("aria-busy")).to.equal("false");
});

it('falls back to auto (measured) mode when row-height is neither "auto" nor a valid positive number', async () => {
  const items = Array.from({ length: 5 }, (_, i) => i);
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="not-a-number"
      .items=${items}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  const spacer = el.shadowRoot!.querySelector('[part="spacer"]') as HTMLElement;
  const height = parseFloat(spacer.style.height);
  expect(height).to.be.greaterThan(0);
  expect(Number.isNaN(height)).to.be.false;
  expect(el.rowHeight).to.equal("auto");
});

it("parses numeric row-height markup as a number and accepts numeric property writes", async () => {
  const el = await fixture<LyraVirtualList>(html`
    <lr-virtual-list
      row-height="40"
      .items=${["a", "b", "c"]}
      .renderItem=${renderText}
    ></lr-virtual-list>
  `);
  await el.updateComplete;
  expect(el.rowHeight).to.equal(40);
  expect(el.offsetForIndex(3)).to.equal(120);

  el.rowHeight = 28;
  await el.updateComplete;
  expect(el.offsetForIndex(3)).to.equal(84);
});

it("renders row positions from the public offset coordinate rather than a padding proxy", async () => {
  const el = (await fixture(html`
    <lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .items=${["first", "second", "third"]}
      .renderItem=${renderText}
    ></lr-virtual-list>
  `)) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  const spacer = el.shadowRoot!.querySelector('[part="spacer"]') as HTMLElement;
  const row = el.shadowRoot!.querySelector('[part="row"][data-row-index="1"]') as HTMLElement;

  expect(getComputedStyle(row).position).to.equal("absolute");
  expect(getComputedStyle(row).transform).to.not.equal("none");
  expect(getComputedStyle(spacer).paddingBlockStart).to.equal("0px");
  expect(row.getBoundingClientRect().top - spacer.getBoundingClientRect().top).to.be.closeTo(
    el.offsetForIndex(1),
    0.5
  );
});

it('does not rebuild the offsets array on a pure scroll-position update in row-height="auto" mode', async () => {
  const items = Array.from({ length: 300 }, (_, i) => i);
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      .items=${items}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  // Let the initial measurement pass (and any offsets rebuild it triggers)
  // fully settle before taking the "before" snapshot.
  await nextFrame();
  await nextFrame();
  await el.updateComplete;

  const internals = el as unknown as { recomputeOffsets(): void };
  const recomputeOffsets = internals.recomputeOffsets;
  let rebuilds = 0;
  internals.recomputeOffsets = function (this: unknown) {
    rebuilds += 1;
    recomputeOffsets.call(this);
  };

  // A tiny scroll delta that doesn't move the rendered window at all (rows
  // are ~48px tall by default) -- a pure scroll-position tick with no
  // items/rowHeight/keyFunction change and no new row entering view to be
  // measured for the first time.
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  base.scrollTop = 5;
  base.dispatchEvent(new Event("scroll"));
  await nextFrame();
  await el.updateComplete;

  expect(rebuilds, "a pure scroll tick must not rebuild the offsets").to.equal(0);

  // The same counter sees a real rebuild, so the zero above is not a dead spy.
  el.items = [...items, 300];
  await el.updateComplete;
  expect(rebuilds, "changing items rebuilds the offsets").to.be.greaterThan(0);
});

it("keeps watching already-rendered rows for height changes after a disconnect/reconnect that changes no other property", async () => {
  const resizableRender = () =>
    html`<div style="block-size:48px;box-sizing:border-box;">row</div>`;
  const items = Array.from({ length: 5 }, (_, i) => i);
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:600px"
      .items=${items}
      .renderItem=${resizableRender}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  await nextFrame();
  await el.updateComplete;

  const spacerBefore = el.shadowRoot!.querySelector(
    '[part="spacer"]'
  ) as HTMLElement;
  const heightBefore = parseFloat(spacerBefore.style.height);

  // Detach/reattach without touching any other property -- simulates the
  // reparenting-drag scenario the class doc calls out. No reactive property
  // changes here, so a Lit re-render must not be the only thing that keeps
  // row-height measurement alive.
  const parent = el.parentElement!;
  parent.removeChild(el);
  parent.appendChild(el);
  await el.updateComplete;

  const row = el.shadowRoot!.querySelector('[part="row"]') as HTMLElement;
  const content = row.firstElementChild as HTMLElement;
  content.style.blockSize = "300px";
  await nextFrame();
  await nextFrame();
  await el.updateComplete;

  const spacerAfter = el.shadowRoot!.querySelector(
    '[part="spacer"]'
  ) as HTMLElement;
  const heightAfter = parseFloat(spacerAfter.style.height);
  expect(
    heightAfter,
    "a mutated row height should still reach the spacer after reconnect"
  ).to.be.greaterThan(heightBefore);
});

it("prunes stale measuredHeights entries once items changes to a wholly different set of keys", async () => {
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      .items=${["a", "b", "c"]}
      .renderItem=${renderText}
      .keyFunction=${stringKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  await nextFrame();
  await el.updateComplete;

  const state = el as unknown as {
    measuredHeights: Map<string, number>;
    rowIdentities: string[];
  };
  const measuredHeights = state.measuredHeights;
  const staleIdentities = [...state.rowIdentities];
  staleIdentities.forEach(
    (identity) => expect(measuredHeights.has(identity)).to.be.true
  );

  el.items = ["x", "y"];
  await el.updateComplete;
  await nextFrame();
  await nextFrame();
  await el.updateComplete;

  staleIdentities.forEach((identity) => {
    expect(
      measuredHeights.has(identity),
      `stale identity "${identity}" should have been pruned`
    ).to.be.false;
  });
});

it("bounds indexed-source auto-height measurements to a multiple of the rendered window", async function () {
  this.timeout(15_000);
  const source: LyraVirtualListIndexedSource<number> = {
    count: 100_000,
    itemAt: (index) => index,
    keyAt: (index) => index,
  };
  const el = (await fixture(html`
    <lr-virtual-list
      style="--lr-virtual-list-height:200px"
      .source=${source}
      .renderItem=${renderText}
    ></lr-virtual-list>
  `)) as LyraVirtualList;
  await nextFrame();
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  for (let window = 1; window <= 100; window++) {
    base.scrollTop = window * 400;
    base.dispatchEvent(new Event("scroll"));
    await nextFrame();
    await el.updateComplete;
  }

  const state = el as unknown as {
    measuredHeights: Map<string, number>;
    measuredIndices: Map<string, number>;
  };
  const renderedCount = el.renderedRows.length;
  const retentionLimit = Math.max(64, renderedCount * 8);
  expect(state.measuredHeights.size).to.be.at.most(retentionLimit);
  expect(state.measuredIndices.size).to.be.at.most(retentionLimit);
});

it("prunes measuredIndices together with measuredHeights when array items are replaced", async () => {
  const el = (await fixture(html`
    <lr-virtual-list
      style="--lr-virtual-list-height:200px"
      .items=${Array.from({ length: 80 }, (_, index) => index)}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>
  `)) as LyraVirtualList;
  await nextFrame();
  await nextFrame();
  await el.updateComplete;
  const state = el as unknown as {
    measuredHeights: Map<string, number>;
    measuredIndices: Map<string, number>;
  };
  expect(state.measuredIndices.size).to.be.greaterThan(0);

  el.items = [1000, 1001];
  await el.updateComplete;
  await nextFrame();
  await nextFrame();
  await el.updateComplete;

  expect(state.measuredHeights.size).to.be.at.most(2);
  expect(state.measuredIndices.size).to.equal(state.measuredHeights.size);
});

it("keeps numeric and string keys distinct in internal measurements and DOM identity", async () => {
  const items = [1, "1"];
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="auto"
      .items=${items}
      .renderItem=${renderText}
      .keyFunction=${(item: unknown) => item as string | number}
      .activeItemId=${1}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  await nextFrame();
  const rows = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]'),
  ];
  expect(rows.map((row) => row.dataset['rowKey'])).to.deep.equal([
    "number:1",
    "string:1",
  ]);
  expect(rows[0]!.getAttribute("aria-current")).to.equal("true");
  expect(rows[1]!.getAttribute("aria-current")).to.equal("false");
});

it("keeps duplicate public keys as distinct occurrence-owned rows and activates only the first", async () => {
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="auto"
      .items=${["first", "duplicate", "other"]}
      .renderItem=${renderText}
      .keyFunction=${() => "same"}
      active-item-id="same"
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  const rows = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]'),
  ];
  expect(rows).to.have.length(3);
  expect(
    rows.filter((row) => row.getAttribute("aria-current") === "true")
  ).to.have.length(1);
  expect(
    (el as unknown as { observedRows: Map<string, HTMLElement> }).observedRows
      .size,
    "each duplicate occurrence has independent observation state"
  ).to.equal(3);
});

it('keeps the first match for typed keys when duplicates are appended and reordered', async () => {
  const items = [0, -0, '0', 'a:1', NaN];
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list
    style="--lr-virtual-list-height:400px" row-height="32"
    .items=${items} .keyFunction=${(item: string | number) => item} .renderItem=${renderText}
  ></lr-virtual-list>`);
  const checkActive = async (id: string | number, index: number) => {
    el.activeItemId = id;
    await el.updateComplete;
    const rows = [...el.shadowRoot!.querySelectorAll('[part="row"]')];
    expect(rows.filter(row => row.getAttribute('aria-current') === 'true').map(row => rows.indexOf(row)))
      .to.deep.equal([index]);
  };
  await checkActive(-0, 1);
  el.items = [...items, ...items];
  await checkActive('0', 2);
  await checkActive('a:1', 3);
  await checkActive(NaN, 4);
  el.items = [NaN, ...items];
  await checkActive(NaN, 0);
});

it("measures group markers as virtual entries before their indexed rows", async () => {
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .items=${["a", "b", "c"]}
      .groups=${[
        { key: "first", label: "First", startIndex: 0 },
        { key: "second", label: "Second", startIndex: 2 },
        { key: "invalid", startIndex: 99 },
      ]}
      .renderItem=${renderText}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  const groups = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="group"]'),
  ];
  expect(groups.map((group) => group.textContent?.trim())).to.deep.equal([
    "First",
    "Second",
  ]);
  const firstHeight = groups[0]!.getBoundingClientRect().height;
  const secondHeight = groups[1]!.getBoundingClientRect().height;
  await waitUntil(() => Math.abs(el.offsetForIndex(3) - (120 + firstHeight + secondHeight)) < 1,
    'both group measurements apply before querying their row positions');
  await el.updateComplete;
  const rows = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]'),
  ];
  expect(
    parseFloat(rows[0]!.style.transform.replace(/[^\d.-]/g, ""))
  ).to.be.closeTo(firstHeight, 1);
  expect(
    parseFloat(groups[1]!.style.transform.replace(/[^\d.-]/g, ""))
  ).to.be.closeTo(firstHeight + 80, 1);
  expect(
    parseFloat(rows[2]!.style.transform.replace(/[^\d.-]/g, ""))
  ).to.be.closeTo(firstHeight + 80 + secondHeight, 1);
  expect(el.offsetForIndex(3)).to.be.closeTo(
    120 + firstHeight + secondHeight,
    1
  );
  expect(rows[2]!.getBoundingClientRect().top).to.be.gte(
    groups[1]!.getBoundingClientRect().bottom - 0.5
  );
});
