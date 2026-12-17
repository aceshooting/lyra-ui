import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { fixture, expect, html, oneEvent, aTimeout, waitUntil } from '@open-wc/testing';
import '../../lr-virtual-list.js';
import { MAX_OVERSCAN_ROWS, type LyraVirtualList, type LyraVirtualListIndexedSource } from '../../lr-virtual-list.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { readScrollbarColor, readScrollbarWidth } from '../../../../test/scrollbar-reporting.js';

const numberKey = (item: unknown) => item as number;

const stringKey = (item: unknown) => item as string;

const renderText = (item: unknown, index: number) =>
  html`item ${item}#${index}`;

interface ResizeRecord {
  callback: ResizeObserverCallback;
  observer: ResizeObserver;
  observed: Element[];
}

function installResizeObserverStub(options: {
  onObserve?: (target: Element, record: ResizeRecord) => void;
} = {}): { records: ResizeRecord[]; restore(): void } {
  const originalResizeObserver = window.ResizeObserver;
  const records: ResizeRecord[] = [];
  class TestResizeObserver {
    readonly record: ResizeRecord;

    constructor(callback: ResizeObserverCallback) {
      this.record = {
        callback,
        observer: this as unknown as ResizeObserver,
        observed: [],
      };
      records.push(this.record);
    }

    observe(target: Element): void {
      this.record.observed.push(target);
      options.onObserve?.(target, this.record);
    }

    unobserve(): void {}
    disconnect(): void {}
  }

  (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
    TestResizeObserver as unknown as typeof ResizeObserver;
  return {
    records,
    restore(): void {
      (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = originalResizeObserver;
    },
  };
}

it('styles only callback content opted into the generic mark and link hooks', async () => {
  const el = await fixture<LyraVirtualList>(html`
    <lr-virtual-list row-height="40" style="--lr-virtual-list-height:120px;--lr-virtual-list-row-mark-bg:rgb(1, 2, 3);--lr-virtual-list-row-link-color:rgb(4, 5, 6)"
      .items=${[1]}
      .keyFunction=${numberKey}
      .renderItem=${() => html`
        <span data-lr-virtual-list-mark><mark class="selected">Selected</mark></span>
        <mark class="plain">Plain</mark>
        <span data-lr-virtual-list-link><a href="#selected">Link</a></span>
      `}
    ></lr-virtual-list>
  `);
  await el.updateComplete;
  const selected = el.shadowRoot!.querySelector<HTMLElement>('mark.selected')!;
  const plain = el.shadowRoot!.querySelector<HTMLElement>('mark.plain')!;
  const link = el.shadowRoot!.querySelector<HTMLAnchorElement>('a[href="#selected"]')!;
  expect(getComputedStyle(selected).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(plain).backgroundColor).to.not.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(link).color).to.equal('rgb(4, 5, 6)');
});

it("does not schedule a Lit update from the initial container measurement", async () => {
  const globalWarnings = (globalThis as { litIssuedWarnings?: Set<string> })
    .litIssuedWarnings;
  globalWarnings?.forEach((warning) => {
    if (warning.includes("scheduled an update")) globalWarnings.delete(warning);
  });
  const originalWarn = console.warn;
  const calls: unknown[][] = [];
  console.warn = (...args: unknown[]) => calls.push(args);
  try {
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
  } finally {
    console.warn = originalWarn;
  }
  expect(
    calls
      .flat()
      .map(String)
      .some((message) => message.includes("scheduled an update"))
  ).to.be.false;
});

it('normalizes only group metadata through own data descriptors without changing generic row identity', async () => {
  let groupReads = 0;
  const accessorBacked: Record<string, unknown> = { label: 'Accessor-backed group' };
  Object.defineProperty(accessorBacked, 'startIndex', {
    enumerable: true,
    get(): never {
      groupReads += 1;
      throw new Error('do not invoke group accessors');
    },
  });
  const group: Record<string, unknown> = { key: 'safe', startIndex: 0, label: 'Safe group' };
  const item = { opaque: true };
  const el = (await fixture(html`
    <lr-virtual-list
      style="--lr-virtual-list-height: 200px"
      row-height="40"
      .items=${[item]}
      .groups=${[accessorBacked, group]}
      .renderItem=${(value: unknown) => html`${value === item ? 'identity preserved' : 'changed'}`}
    ></lr-virtual-list>
  `)) as LyraVirtualList;
  await nextFrame();

  expect(groupReads).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="group"]')?.textContent?.trim()).to.equal('Safe group');
  expect(el.shadowRoot!.querySelector('[part="row"]')?.textContent).to.contain('identity preserved');
});

it("is accessible with an empty items array", async () => {
  const el = (await fixture(
    html`<lr-virtual-list
      .items=${[]}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it("reads the theme-level scrollbar hook on the base viewport, defaulting to auto", async () => {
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
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const computed = getComputedStyle(base);
  expect(readScrollbarWidth(base, '[part="base"]')).to.equal("auto");
  expect(computed.scrollbarGutter).to.equal("auto");
});

it("lets a --lr-theme-scrollbar-width/-gutter ancestor override retune the base viewport", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-theme-scrollbar-width: thin; --lr-theme-scrollbar-gutter: stable; --lr-theme-scrollbar-color: rgb(255, 0, 0) rgb(0, 0, 255)">
      <lr-virtual-list
        style="--lr-virtual-list-height:200px"
        row-height="40"
        .items=${[1, 2, 3]}
        .renderItem=${renderText}
        .keyFunction=${numberKey}
      ></lr-virtual-list>
    </div>
  `);
  const el = wrapper.querySelector("lr-virtual-list") as LyraVirtualList;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const computed = getComputedStyle(base);
  expect(readScrollbarWidth(base, '[part="base"]')).to.equal("thin");
  expect(readScrollbarColor(base) ?? "unsupported").to.be.oneOf(["rgb(255, 0, 0) rgb(0, 0, 255)", "unsupported"]);
  expect(readScrollbarColor(base) === null).to.equal(!CSS.supports("scrollbar-color", "red blue"));
  expect(computed.scrollbarGutter).to.equal("stable");
});

it("is accessible with a populated, windowed item list", async () => {
  const items = Array.from({ length: 200 }, (_, i) => i);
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
  await expect(el).to.be.accessible();
});

it("accepts a readonly array through source while preserving items as the unset fallback", async () => {
  const el = (await fixture(html`
    <lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .items=${["items fallback"]}
      .source=${["source row"] as const}
      .renderItem=${renderText}
    ></lr-virtual-list>
  `)) as LyraVirtualList;
  await nextFrame();
  expect(el.shadowRoot!.querySelector('[part="row"]')?.textContent).to.contain(
    "source row"
  );

  el.source = undefined;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="row"]')?.textContent).to.contain(
    "items fallback"
  );
});

it("keeps a 100,000-row indexed source sparse across ordinary state updates", async () => {
  let itemReads = 0;
  let keyReads = 0;
  const source: LyraVirtualListIndexedSource<number> = {
    count: 100_000,
    itemAt(index) {
      itemReads++;
      return index + 1;
    },
    keyAt(index) {
      keyReads++;
      return index + 1;
    },
  };
  const el = (await fixture(html`
    <lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .source=${source}
      .renderItem=${renderText}
    ></lr-virtual-list>
  `)) as LyraVirtualList;
  await nextFrame();
  await el.updateComplete;

  const firstReadCount = itemReads;
  const internals = el as unknown as {
    offsetIndex: { length: number };
    rowIdentities: string[];
  };
  expect(
    parseFloat(el.shadowRoot!.querySelector<HTMLElement>('[part="spacer"]')?.style.height ?? '')
  ).to.equal(4000000);
  expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.be.lessThan(
    40
  );
  expect(itemReads).to.be.lessThan(40);
  expect(keyReads).to.be.lessThan(80);
  expect(internals.offsetIndex.length).to.equal(0);
  expect(internals.rowIdentities).to.have.lengthOf(0);

  el.loading = true;
  await el.updateComplete;
  expect(itemReads - firstReadCount).to.be.lessThan(40);
  expect(internals.offsetIndex.length).to.equal(0);
  expect(internals.rowIdentities).to.have.lengthOf(0);
});

it('uses an indexed source\'s reverse-key lookup for active-item-id without scanning the collection', async () => {
  let reads = 0;
  let reverseLookups = 0;
  const source: LyraVirtualListIndexedSource<number> = {
    count: 100_000,
    itemAt(index) {
      reads++;
      return index + 1;
    },
    keyAt(index) {
      return index + 1;
    },
    indexOfKey(key) {
      reverseLookups++;
      return typeof key === "number" ? key - 1 : -1;
    },
  };
  const el = await fixture<LyraVirtualList>(html`
    <lr-virtual-list
      row-height="40"
      .source=${source}
      .activeItemId=${99_999}
      .renderItem=${(item: unknown) => String(item)}
    ></lr-virtual-list>
  `);
  await el.updateComplete;

  expect(reverseLookups).to.equal(1);
  expect(reads).to.be.lessThan(30);
});

it('does not scan an indexed source\'s declared count when active-item-id has no reverse lookup', async () => {
  let reads = 0;
  let keyReads = 0;
  const source: LyraVirtualListIndexedSource<number> = {
    count: 1_000_000_000,
    itemAt(index) {
      reads++;
      return index;
    },
    keyAt(index) {
      keyReads++;
      return index;
    },
  };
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
    el = await fixture<LyraVirtualList>(html`
      <lr-virtual-list
        row-height="40"
        .source=${source}
        .activeItemId=${999_999_999}
        .renderItem=${(item: unknown) => String(item)}
      ></lr-virtual-list>
    `);
    await el.updateComplete;

    expect(reads).to.be.lessThan(100);
    expect(keyReads).to.be.lessThan(100);
    expect(
      el.shadowRoot!.querySelector('[aria-current="true"]') === null
    ).to.equal(true);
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

it("normalizes an invalid indexed count to an empty collection without reading it", async () => {
  let reads = 0;
  const el = (await fixture(html`
    <lr-virtual-list
      .source=${{
        count: Number.NaN,
        itemAt: () => {
          reads++;
          return "bad";
        },
      }}
      .renderItem=${renderText}
    ></lr-virtual-list>
  `)) as LyraVirtualList;
  await el.updateComplete;
  expect(reads).to.equal(0);
  expect(el.renderedRows).to.have.lengthOf(0);
  expect(el.indexAtOffset(0)).to.equal(-1);
});

it("renders only a small window of DOM rows for a large items array, not every item", async () => {
  const items = Array.from({ length: 2000 }, (_, i) => i);
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      .items=${items}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  const rows = el.shadowRoot!.querySelectorAll('[part="row"]');
  expect(rows.length).to.be.greaterThan(0);
  expect(rows.length).to.be.lessThan(50);
});

it("normalizes invalid and excessive overscan attributes to bounded whole-row values", async () => {
  const cases = [
    { value: "Infinity", expected: 6 },
    { value: "NaN", expected: 6 },
    { value: "-20", expected: 0 },
    { value: "12.9", expected: 12 },
    { value: "1000000000", expected: MAX_OVERSCAN_ROWS },
  ];
  const items = Array.from({ length: 1000 }, (_, i) => i);

  for (const testCase of cases) {
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:200px"
        row-height="40"
        overscan=${testCase.value}
        .items=${items}
        .renderItem=${renderText}
        .keyFunction=${numberKey}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();

    const rowCount = el.shadowRoot!.querySelectorAll('[part="row"]').length;
    expect(el.overscan, testCase.value).to.equal(testCase.expected);
    expect(rowCount, testCase.value).to.be.greaterThan(0);
    expect(rowCount, testCase.value).to.be.lessThan(250);
  }
});

it("uses the same bounded overscan fallback for direct property assignments", async () => {
  const items = Array.from({ length: 1000 }, (_, i) => i);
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

  for (const overscan of [Infinity, NaN, -20, 1_000_000_000]) {
    el.overscan = overscan;
    await el.updateComplete;
    const rowCount = el.shadowRoot!.querySelectorAll('[part="row"]').length;
    expect(rowCount, String(overscan)).to.be.greaterThan(0);
    expect(rowCount, String(overscan)).to.be.lessThan(250);
  }
});

it('restores overscan and row-height defaults when their attributes are removed', async () => {
  const el = await fixture<LyraVirtualList>(html`
    <lr-virtual-list
      overscan="2"
      row-height="40"
      .items=${[1, 2, 3]}
      .renderItem=${renderText}
    ></lr-virtual-list>
  `);
  el.removeAttribute('overscan');
  el.removeAttribute('row-height');
  await el.updateComplete;

  expect(el.overscan).to.equal(6);
  expect(el.rowHeight).to.equal('auto');
});

it('computes a bounded first window before a viewport can be measured', () => {
  const el = document.createElement('lr-virtual-list') as LyraVirtualList;
  el.items = Array.from({ length: 20 }, (_, index) => index);
  el.overscan = 3;
  const internals = el as unknown as {
    viewportHeight: number;
    renderUnmeasuredWindow: boolean;
    recomputeOffsets(): void;
    computeRange(): void;
    visibleStart: number;
    visibleEnd: number;
    renderStart: number;
    renderEnd: number;
  };
  internals.viewportHeight = 0;
  internals.renderUnmeasuredWindow = true;
  internals.recomputeOffsets();
  internals.computeRange();

  expect([
    internals.visibleStart,
    internals.visibleEnd,
    internals.renderStart,
    internals.renderEnd,
  ]).to.deep.equal([0, 0, 0, 3]);
});

it('uses role="list"/"listitem" (not listbox/option) and reflects the real item index via aria-setsize/aria-posinset', async () => {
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
  expect(base.getAttribute("role")).to.equal("list");

  const rowsBefore = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]'),
  ];
  expect(rowsBefore.length).to.be.greaterThan(0);
  rowsBefore.forEach((r) =>
    expect(r.getAttribute("role")).to.equal("listitem")
  );
  // Full-array size, not the rendered-window size.
  expect(rowsBefore[0]!.getAttribute("aria-setsize")).to.equal("100");
  expect(rowsBefore[0]!.getAttribute("aria-posinset")).to.equal("1");

  // Scroll 10 rows down (400px / 40px per row) -- the *first rendered* row's
  // posinset must reflect its real index (11), not "1st DOM node".
  base.scrollTop = 400;
  base.dispatchEvent(new Event("scroll"));
  await nextFrame();
  await el.updateComplete;

  const rowsAfter = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]'),
  ];
  expect(rowsAfter[0]!.getAttribute("aria-posinset")).to.equal("11");
  expect(rowsAfter[0]!.getAttribute("aria-setsize")).to.equal("100");
});

it("positions rows via translateY using exact cumulative offsets in fixed row-height mode", async () => {
  const items = Array.from({ length: 50 }, (_, i) => i);
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:120px"
      row-height="40"
      overscan="0"
      .items=${items}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();

  const rows = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]'),
  ];
  expect(rows[0]!.style.transform).to.equal("translateY(0px)");
  expect(rows[1]!.style.transform).to.equal("translateY(40px)");
  expect(rows[2]!.style.transform).to.equal("translateY(80px)");

  const spacer = el.shadowRoot!.querySelector('[part="spacer"]') as HTMLElement;
  expect(spacer.style.height).to.equal("2000px"); // 50 * 40
});

it("falls back to the item's index as the row key when keyFunction is omitted", async () => {
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .items=${["a", "b", "c"]}
      .renderItem=${renderText}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  const rows = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]'),
  ];
  expect(rows.map((r) => r.dataset['rowKey'])).to.deep.equal([
    "number:0",
    "number:1",
    "number:2",
  ]);
});

it("keeps NaN and negative zero keys distinct in their DOM tokens", async () => {
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .items=${[NaN, -0]}
      .renderItem=${renderText}
      .keyFunction=${(item: unknown) => item as number}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();

  const rows = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]'),
  ];
  expect(rows.map((row) => row.dataset['rowKey'])).to.deep.equal([
    "number:NaN",
    "number:-0",
  ]);
});

it("measures each row's real height via ResizeObserver in row-height='auto' mode instead of only using the fallback estimate", async () => {
  const tallRender = () =>
    html`<div style="block-size:100px;box-sizing:border-box;">row</div>`;
  const items = Array.from({ length: 5 }, (_, i) => i);
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:600px"
      .items=${items}
      .renderItem=${tallRender}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  await nextFrame();
  await el.updateComplete;

  const spacer = el.shadowRoot!.querySelector('[part="spacer"]') as HTMLElement;
  const measuredTotal = parseFloat(spacer.style.height);
  // 5 * 100px measured vs. 5 * 48px (DEFAULT_ROW_ESTIMATE_PX) if measurement
  // never kicked in -- assert well above the estimate-only figure.
  expect(measuredTotal).to.be.greaterThan(400);
});

for (const external of [false, true]) {
  for (const indexed of [false, true]) {
    it(`remeasures unchanged auto-height rows after ${indexed ? 'indexed source' : 'equivalent keyFunction'} replacement (${external ? 'light projection, external scroller' : 'default shadow projection, internal scroller'})`, async () => {
      const items = Array.from({ length: 10 }, (_, id) => ({ id }));
      const keyOf = (item: unknown) => (item as { id: number }).id;
      const makeSource = (): LyraVirtualListIndexedSource => ({
        count: items.length,
        itemAt: (index) => items[index],
        keyAt: (index) => index,
      });
      const wrapper = await fixture<HTMLElement>(html`
        <div style="block-size:240px;overflow:auto">
          <lr-virtual-list
            style="--lr-virtual-list-height:240px"
            .items=${items}
            .keyFunction=${indexed ? undefined : keyOf}
            .source=${indexed ? makeSource() : undefined}
            .renderItem=${() => html`<div style="block-size:120px">row</div>`}
          ></lr-virtual-list>
        </div>
      `);
      const el = wrapper.querySelector('lr-virtual-list') as LyraVirtualList;
      if (external) {
        el.rowProjection = 'light';
        el.scrollElement = wrapper;
      }
      const rowAt = (index: number): HTMLElement =>
        el.shadowRoot!.querySelector<HTMLElement>(
          `[part="row"][data-row-index="${index}"]`
        )!;
      const settleMeasurements = async (): Promise<void> => {
        await waitUntil(
          () => Math.abs(el.offsetForIndex(1) - 120) < 0.5,
          'the unchanged first row contributes its measured 120px height'
        );
        await nextFrame();
        await el.updateComplete;
      };
      await el.updateComplete;
      await settleMeasurements();
      const first = rowAt(0);
      const second = rowAt(1);
      expect(first.getBoundingClientRect().height).to.be.closeTo(120, 0.5);

      for (let update = 0; update < 2; update++) {
        if (indexed) el.source = makeSource();
        else el.keyFunction = (item: unknown) => keyOf(item);
        await el.updateComplete;
        await settleMeasurements();

        expect(rowAt(0) === first, 'the first row keeps its DOM identity').to.be.true;
        expect(rowAt(1) === second, 'the second row keeps its DOM identity').to.be.true;
        const firstBounds = first.getBoundingClientRect();
        const secondBounds = second.getBoundingClientRect();
        expect(firstBounds.height).to.be.closeTo(120, 0.5);
        expect(el.offsetForIndex(1)).to.be.closeTo(firstBounds.height, 0.5);
        expect(
          secondBounds.top - firstBounds.bottom,
          'adjacent rows do not overlap'
        ).to.be.closeTo(0, 0.5);
      }
    });
  }
}

it("uses a row's rendered height when a ResizeObserver entry omits borderBoxSize", async () => {
  const resizeObserverStub = installResizeObserverStub();
  const { records } = resizeObserverStub;

  try {
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:200px"
        .items=${[1]}
        .renderItem=${renderText}
        .keyFunction=${numberKey}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await nextFrame();
    await el.updateComplete;
    const row = el.renderedRows[0]!;
    Object.defineProperty(row, "getBoundingClientRect", {
      configurable: true,
      value: () => new DOMRect(0, 0, 0, 96),
    });
    const rowObserver = (
      el as unknown as {
        rowResizeObserver?: ResizeObserver;
      }
    ).rowResizeObserver;
    const record = records.find(
      (candidate) => candidate.observer === rowObserver
    );
    expect(
      record !== undefined,
      "row measurement observer is present"
    ).to.equal(true);

    record!.callback(
      [{ target: row } as unknown as ResizeObserverEntry],
      record!.observer
    );
    await waitUntil(() => el.offsetForIndex(1) === 96, 'observer measurements apply on the next frame');
    await el.updateComplete;

    expect(el.offsetForIndex(1)).to.equal(96);
  } finally {
    resizeObserverStub.restore();
  }
});

it("uses a group marker's rendered height when a ResizeObserver entry omits borderBoxSize", async () => {
  const resizeObserverStub = installResizeObserverStub();
  const { records } = resizeObserverStub;

  try {
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:200px"
        row-height="40"
        .items=${["a", "b"]}
        .groups=${[{ key: "first", label: "First", startIndex: 0 }]}
        .renderItem=${renderText}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();
    const marker = el.shadowRoot!.querySelector(
      '[part="group"]'
    ) as HTMLElement;
    expect(marker !== null, "group marker is present").to.equal(true);
    Object.defineProperty(marker, "getBoundingClientRect", {
      configurable: true,
      value: () => new DOMRect(0, 0, 0, 64),
    });
    const groupObserver = (
      el as unknown as { groupResizeObserver?: ResizeObserver }
    ).groupResizeObserver;
    const record = records.find(
      (candidate) => candidate.observer === groupObserver
    );
    expect(
      record !== undefined,
      "group measurement observer is present"
    ).to.equal(true);

    record!.callback(
      [{ target: marker } as unknown as ResizeObserverEntry],
      record!.observer
    );
    await waitUntil(() => el.offsetForIndex(1) === 104, 'observer measurements apply on the next frame');
    await el.updateComplete;

    // Fixed row-height=40 for row 0, plus the group marker's own measured height (64, replacing
    // the DEFAULT_GROUP_ESTIMATE_PX=32 estimate) contributed ahead of it.
    expect(el.offsetForIndex(1)).to.equal(64 + 40);
  } finally {
    resizeObserverStub.restore();
  }
});

it("keeps a measured group height when a fresh-but-content-identical groups array is reassigned", async () => {
  const resizeObserverStub = installResizeObserverStub();
  const { records } = resizeObserverStub;

  try {
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:200px"
        row-height="40"
        .items=${["a", "b"]}
        .groups=${[{ key: "first", label: "First", startIndex: 0 }]}
        .renderItem=${renderText}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();
    const marker = el.shadowRoot!.querySelector(
      '[part="group"]'
    ) as HTMLElement;
    Object.defineProperty(marker, "getBoundingClientRect", {
      configurable: true,
      value: () => new DOMRect(0, 0, 0, 64),
    });
    const groupObserver = (
      el as unknown as { groupResizeObserver?: ResizeObserver }
    ).groupResizeObserver;
    const record = records.find(
      (candidate) => candidate.observer === groupObserver
    );
    record!.callback(
      [{ target: marker } as unknown as ResizeObserverEntry],
      record!.observer
    );
    await waitUntil(() => el.offsetForIndex(1) === 104, 'observer measurements apply on the next frame');
    await el.updateComplete;
    expect(el.offsetForIndex(1)).to.equal(64 + 40);

    // A fresh array reference with identical group content (same key/label/startIndex) -- the
    // shape an unrelated parent re-render commonly rebinds. The measured height must survive
    // since nothing about the groups actually changed.
    el.groups = [{ key: "first", label: "First", startIndex: 0 }];
    await el.updateComplete;
    expect(el.offsetForIndex(1)).to.equal(64 + 40);
  } finally {
    resizeObserverStub.restore();
  }
});

for (const external of [false, true]) {
  it(`remeasures unchanged group boxes after their labels change (${external ? 'light projection, external scroller' : 'default shadow projection, internal scroller'})`, async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="block-size:240px;overflow:auto">
        <style>
          lr-virtual-list.group-cache-regression::part(group) {
            block-size: 64px;
            box-sizing: border-box;
          }
        </style>
        <lr-virtual-list
          class="group-cache-regression"
          style="--lr-virtual-list-height:240px"
          row-height="40"
          .items=${[0, 1, 2, 3, 4]}
          .groups=${[{ key: 'first', label: 'First', startIndex: 0 }]}
          .renderItem=${renderText}
        ></lr-virtual-list>
      </div>
    `);
    const el = wrapper.querySelector('lr-virtual-list') as LyraVirtualList;
    if (external) {
      el.rowProjection = 'light';
      el.scrollElement = wrapper;
    }
    const settleMeasurements = async (): Promise<void> => {
      await waitUntil(
        () => Math.abs(el.offsetForIndex(0) - 64) < 0.5,
        'the unchanged group marker contributes its measured 64px height'
      );
      await nextFrame();
      await el.updateComplete;
    };
    await el.updateComplete;
    await settleMeasurements();
    const marker = el.shadowRoot!.querySelector<HTMLElement>('[part="group"]')!;
    expect(marker.getBoundingClientRect().height).to.be.closeTo(64, 0.5);

    for (const label of ['Other', 'Third']) {
      el.groups = [{ key: 'first', label, startIndex: 0 }];
      await el.updateComplete;
      await settleMeasurements();

      expect(
        el.shadowRoot!.querySelector('[part="group"]') === marker,
        'the group marker keeps its DOM identity'
      ).to.be.true;
      expect(marker.textContent?.trim()).to.equal(label);
      const markerBounds = marker.getBoundingClientRect();
      const firstRow = el.shadowRoot!.querySelector<HTMLElement>(
        '[part="row"][data-row-index="0"]'
      )!.getBoundingClientRect();
      expect(markerBounds.height).to.be.closeTo(64, 0.5);
      expect(el.offsetForIndex(0)).to.be.closeTo(markerBounds.height, 0.5);
      expect(el.offsetForIndex(1)).to.be.closeTo(104, 0.5);
      expect(
        firstRow.top - markerBounds.bottom,
        'the first row remains directly below its group marker'
      ).to.be.closeTo(0, 0.5);
    }
  });
}

it("adjusts an indexed source's offset by real measured deltas from earlier auto-height rows", async () => {
  const resizeObserverStub = installResizeObserverStub();
  const { records } = resizeObserverStub;

  try {
    const source: LyraVirtualListIndexedSource<number> = {
      count: 10,
      itemAt: (index) => index,
      keyAt: (index) => index,
    };
    const el = (await fixture(
      html`<lr-virtual-list
        style="--lr-virtual-list-height:200px"
        .source=${source}
        .renderItem=${renderText}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();
    const beforeOffset = el.offsetForIndex(5);

    const row = el.renderedRows[0]!;
    Object.defineProperty(row, "getBoundingClientRect", {
      configurable: true,
      value: () => new DOMRect(0, 0, 0, 96),
    });
    const rowObserver = (
      el as unknown as { rowResizeObserver?: ResizeObserver }
    ).rowResizeObserver;
    const record = records.find(
      (candidate) => candidate.observer === rowObserver
    );
    expect(
      record !== undefined,
      "row measurement observer is present"
    ).to.equal(true);

    record!.callback(
      [{ target: row } as unknown as ResizeObserverEntry],
      record!.observer
    );
    await waitUntil(() => el.offsetForIndex(5) === beforeOffset + 48, 'observer measurements apply on the next frame');
    await el.updateComplete;

    const afterOffset = el.offsetForIndex(5);
    // Row 0 grew from the DEFAULT_ROW_ESTIMATE_PX=48 estimate to a real measured 96px, and every
    // later index's offset must fold in exactly that delta.
    expect(afterOffset - beforeOffset).to.equal(96 - 48);
  } finally {
    resizeObserverStub.restore();
  }
});

it("wraps ordinary long row content and measures its auto height at 320px in LTR and RTL", async () => {
  const longToken = "x".repeat(128);

  for (const direction of ["ltr", "rtl"] as const) {
    const el = (await fixture(
      html`<lr-virtual-list
        dir=${direction}
        style="inline-size:320px; --lr-virtual-list-height:200px"
        .items=${[longToken]}
        .renderItem=${(item: unknown) =>
          html`<div style="display:flex"><span>${String(item)}</span></div>`}
        .keyFunction=${stringKey}
      ></lr-virtual-list>`
    )) as LyraVirtualList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    await el.updateComplete;

    const base = el.scrollContainer!;
    const row = el.renderedRows[0]!;
    const spacer =
      el.shadowRoot!.querySelector<HTMLElement>("[part='spacer']")!;

    expect(
      row.scrollWidth,
      `${direction} row content stays contained`
    ).to.be.at.most(row.clientWidth);
    expect(
      row.getBoundingClientRect().height,
      `${direction} row wraps onto more than one line`
    ).to.be.greaterThan(48);
    expect(
      parseFloat(spacer.style.height),
      `${direction} auto-height measurement catches the wrapped row`
    ).to.be.greaterThan(48);
    expect(
      base.clientWidth,
      `${direction} list has a real narrow allocation`
    ).to.be.at.most(320);
  }
});

it("keeps an explicit consumer nowrap row horizontally scrollable", async () => {
  const longToken = "x".repeat(128);
  const el = (await fixture(
    html`<lr-virtual-list
      style="inline-size:320px; --lr-virtual-list-height:200px"
      .items=${[longToken]}
      .renderItem=${(item: unknown) =>
        html`<span style="white-space:nowrap">${String(item)}</span>`}
      .keyFunction=${stringKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();

  const base = el.scrollContainer!;
  const row = el.renderedRows[0]!;
  expect(getComputedStyle(base).overflowX).to.equal("auto");
  expect(row.scrollWidth).to.be.greaterThan(row.clientWidth);
  expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);

  base.scrollLeft = 24;
  expect(base.scrollLeft).to.equal(24);
});

it('marks the row matching active-item-id with aria-current="true", not aria-selected', async () => {
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      active-item-id="b"
      .items=${["a", "b", "c"]}
      .renderItem=${renderText}
      .keyFunction=${stringKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  const rows = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]'),
  ];
  const active = rows.find((r) => r.dataset['rowKey'] === "string:b")!;
  expect(active.getAttribute("aria-current")).to.equal("true");
  expect(active.hasAttribute("aria-selected")).to.be.false;
  const others = rows.filter((r) => r.dataset['rowKey'] !== "string:b");
  others.forEach((r) =>
    expect(r.getAttribute("aria-current")).to.equal("false")
  );
});

it('does not scroll on initial mount even when active-item-id targets a row far outside the viewport', async () => {
  const items = Array.from({ length: 50 }, (_, i) => i);
  const el = (await fixture(
    html`<lr-virtual-list
      style="--lr-virtual-list-height:200px"
      row-height="40"
      .activeItemId=${40}
      .items=${items}
      .renderItem=${renderText}
      .keyFunction=${numberKey}
    ></lr-virtual-list>`
  )) as LyraVirtualList;
  await el.updateComplete;
  await nextFrame();
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.scrollTop).to.equal(0);
});

it('scrolls the matching row into view once active-item-id changes after mount', async () => {
  const originalMatchMedia = window.matchMedia;
  // Forces the reduced-motion branch so the scroll lands synchronously
  // instead of needing to wait out a real smooth-scroll animation.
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
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.scrollTop).to.equal(0);

    el.activeItemId = 40; // row 40's top edge is 40*40=1600px, well past the 200px viewport
    await el.updateComplete;
    await nextFrame();

    expect(base.scrollTop).to.be.greaterThan(1000);
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

it("scrollToIndex scrolls a fixed-row-height list to the requested row, honoring align", async () => {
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
  expect(base.scrollTop).to.equal(800); // row 20's top edge: 20 * 40

  el.scrollToIndex(0, { align: "start", behavior: "auto" });
  await nextFrame();
  el.scrollToIndex(20, { align: "end", behavior: "auto" });
  await nextFrame();
  // row 20's bottom edge (840) flush with the 200px viewport bottom.
  expect(base.scrollTop).to.equal(640);
});

it('scrollToIndex with align "auto" only scrolls the minimal distance (no-op when already visible)', async () => {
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

  el.scrollToIndex(2, { behavior: "auto" }); // row 2's top (80px) is already within the 200px viewport
  await nextFrame();
  expect(base.scrollTop).to.equal(0);
});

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
