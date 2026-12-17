import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-virtual-list.js';
import { MAX_OVERSCAN_ROWS, type LyraVirtualList, type LyraVirtualListIndexedSource } from '../../lr-virtual-list.js';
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
