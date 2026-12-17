import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-thread-list.js';
import '../../lr-chip.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-dropdown.js';
import type { LyraThreadList } from '../../lr-thread-list.js';
import type { LyraConversationItem } from '../conversation-item/conversation-item.class.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import { dataRows, dataRow, now, threads, manyThreads, viewportEl } from '../../../../test/thread-list-fixtures.js';

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('tr-u-nu-arab', [
  'threadListLabel',
  'searchThreads',
  'rename',
  'clear',
]);

/** `--lr-virtual-list-height`'s shipped default (`var(--lr-size-24rem)`) in px, resolved against
 *  the document's real root font size rather than hardcoding 384. */
function defaultViewportPx(): number {
  return 24 * parseFloat(getComputedStyle(document.documentElement).fontSize);
}

describe("internal virtual-list sizing", () => {
  // Regression guard, written before the sizing fix: an auto-height container gives the host no
  // resolvable height, so anything percentage-based (`--lr-virtual-list-height: 100%`) either
  // collapses the viewport to 0 or lets it grow to the full un-virtualized content height. The
  // shipped 24rem default has to survive there byte-for-byte.
  it("keeps the shipped 24rem viewport default in an auto-height container", async () => {
    const wrapper = await fixture(html`
      <div style="display:flex; flex-direction:column;">
        <lr-thread-list
          grouping="none"
          .threads=${manyThreads}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    expect(viewportEl(el).getBoundingClientRect().height).to.be.closeTo(
      defaultViewportPx(),
      1
    );
  });

  it("keeps a non-zero viewport in an auto-height container with zero rows", async () => {
    const wrapper = await fixture(html`
      <div style="display:flex; flex-direction:column;">
        <lr-thread-list
          grouping="none"
          .threads=${[{ id: "only", title: "Only", timestamp: now }]}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    expect(viewportEl(el).getBoundingClientRect().height).to.be.closeTo(
      defaultViewportPx(),
      1
    );
  });

  it("scrolls over the full height of a bounded flex pane with no consumer CSS", async () => {
    const wrapper = await fixture(html`
      <div style="block-size:700px; display:flex; flex-direction:column;">
        <lr-thread-list
          grouping="none"
          .threads=${manyThreads}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const viewport = viewportEl(el);
    expect(viewport.getBoundingClientRect().height).to.be.closeTo(700, 1);
    expect(viewport.scrollHeight).to.be.greaterThan(viewport.clientHeight);
  });

  it("shrinks below the 24rem default when the bounded pane is shorter than it", async () => {
    const wrapper = await fixture(html`
      <div style="block-size:200px; display:flex; flex-direction:column;">
        <lr-thread-list
          grouping="none"
          .threads=${manyThreads}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    expect(viewportEl(el).getBoundingClientRect().height).to.be.closeTo(200, 1);
  });

  it("leaves room for the search field when searchable", async () => {
    const wrapper = await fixture(html`
      <div style="block-size:700px; display:flex; flex-direction:column;">
        <lr-thread-list
          searchable
          grouping="none"
          .threads=${manyThreads}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const searchHeight = (
      el.shadowRoot!.querySelector('[part="search"]') as HTMLElement
    ).getBoundingClientRect().height;
    expect(searchHeight).to.be.greaterThan(0);
    expect(viewportEl(el).getBoundingClientRect().height).to.be.closeTo(
      700 - searchHeight,
      1
    );
  });
});

describe("wrapRow row-wrapper part", () => {
  /** Every rendered `[part="row"]` box height in document order -- the boxes `lr-virtual-list`
   *  itself measures with its `ResizeObserver` to build the windowing offsets. */
  function rowBoxHeights(el: LyraThreadList): number[] {
    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    return [...list.shadowRoot!.querySelectorAll('[part="row"]')].map((row) =>
      Number(row.getBoundingClientRect().height.toFixed(2))
    );
  }

  async function mount(
    wrapRow?: LyraThreadList["wrapRow"]
  ): Promise<LyraThreadList> {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        grouping="none"
        .threads=${manyThreads.slice(0, 12)}
      ></lr-thread-list>`
    )) as LyraThreadList;
    if (wrapRow) el.wrapRow = wrapRow;
    await el.updateComplete;
    await nextFrame();
    return el;
  }

  // Written first: the library-added wrapper was originally omitted precisely because a new
  // element inside `[part="row"]` risks becoming a competing layout box and changing what the
  // virtual list measures. A plain, unstyled block wrapper contributes exactly its child's height,
  // so every measured row box must stay identical to the no-`wrapRow` baseline.
  it("does not change measured row heights versus a no-wrapRow baseline", async () => {
    const baseline = rowBoxHeights(await mount());
    const wrapped = rowBoxHeights(await mount((_thread, row) => row));
    expect(baseline.length).to.be.greaterThan(0);
    expect(wrapped).to.deep.equal(baseline);
  });

  it('wraps wrapRow output in part="row-wrapper", reachable through the exportparts alias', async () => {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-thread-list::part(row-wrapper) {
            background-color: rgb(9, 8, 7);
          }
        </style>
        <lr-thread-list
          style="block-size:400px"
          grouping="none"
          .threads=${manyThreads.slice(0, 3)}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    el.wrapRow = (thread, row) =>
      html`<span data-thread-id=${thread.id}>${row}</span>`;
    await el.updateComplete;
    await nextFrame();
    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    const wrappers = [
      ...list.shadowRoot!.querySelectorAll<HTMLElement>(
        '[part~="row-wrapper"]'
      ),
    ];
    expect(wrappers.length).to.equal(3);
      expect(wrappers[0]!.querySelector("span[data-thread-id]") === null).to.be
        .false;
      expect(getComputedStyle(wrappers[0]!).backgroundColor).to.equal(
      "rgb(9, 8, 7)"
    );
    expect(list.getAttribute("exportparts")).to.contain(
      "row-wrapper:row-wrapper"
    );
  });

  it("adds no wrapper at all when wrapRow is unset", async () => {
    const el = await mount();
    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    expect(list.shadowRoot!.querySelector('[part~="row-wrapper"]') === null).to
      .be.true;
  });

  it("never wraps group headers -- the part is row-only", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    el.wrapRow = (_thread, row) => row;
    await el.updateComplete;
    await nextFrame();
    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    const headers = [
      ...list.shadowRoot!.querySelectorAll('[part~="group-header"]'),
    ];
    expect(headers.length).to.be.greaterThan(0);
    expect(
      headers.every(
        (header) => header.closest('[part~="row-wrapper"]') === null
      )
    ).to.be.true;
  });

  it('still resolves rows and their [part="select-button"] through the extra wrapper level', async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        searchable
        grouping="none"
        .threads=${manyThreads.slice(0, 6)}
      ></lr-thread-list>`
    )) as LyraThreadList;
    el.wrapRow = (_thread, row) => html`<span>${row}</span>`;
    await el.updateComplete;
    await nextFrame();
    const rows = dataRows(el);
    expect(rows.length).to.be.greaterThan(1);

    const input = el.shadowRoot!.querySelector(
      '[part="search-input"]'
    ) as HTMLInputElement;
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    await el.updateComplete;
    expect(
        rows[0]!.shadowRoot!.activeElement ===
          rows[0]!.shadowRoot!.querySelector('[part="select-button"]')
    ).to.equal(true);

    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    await nextFrame();
    expect(
        rows[1]!.shadowRoot!.activeElement ===
          rows[1]!.shadowRoot!.querySelector('[part="select-button"]')
    ).to.equal(true);
  });

  it("is accessible with wrapped rows", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        searchable
        grouping="none"
        .threads=${manyThreads.slice(0, 6)}
        .rowActions=${["pin", "archive", "delete"]}
      ></lr-thread-list>`
    )) as LyraThreadList;
    el.wrapRow = (thread, row) =>
      html`<span data-thread-id=${thread.id}>${row}</span>`;
    await el.updateComplete;
    await nextFrame();
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
      'The conversation title labels the action; preview text and timestamp describe the conversation.',
    ));
  });
});

// In data mode this component builds the `<lr-conversation-item>` rows itself, two shadow roots
// deep (thread-list -> lr-virtual-list -> lr-conversation-item), so none of the item's own eleven
// parts were reachable from outside -- unlike slotted mode, where the consumer owns the element and
// can style all of them. Row density in particular lives entirely in unreachable declarations
// (`:host { font-size }` and `[part="base"] { padding }`), which forced consumers onto
// `::part(row) { --lr-theme-*: … }`: a whole-subtree retheme that also shrinks everything nested in
// the row, `renderActions` popups included.
describe("data-mode row part forwarding", () => {
  const injected: HTMLStyleElement[] = [];

  function injectStyle(cssText: string): void {
    const style = document.createElement("style");
    style.textContent = cssText;
    document.head.append(style);
    injected.push(style);
  }

  afterEach(() => {
    for (const style of injected.splice(0)) style.remove();
  });

  const probeThreads = [
    { id: "t1", title: "Today thread", excerpt: "hello there", timestamp: now },
  ];

  async function mountRow(): Promise<{
    el: LyraThreadList;
    row: LyraConversationItem;
  }> {
    const el = (await fixture(
      html`<lr-thread-list
        grouping="none"
        .threads=${probeThreads}
        .renderStart=${() => html`<span>L</span>`}
        .renderMeta=${() => html`<span>M</span>`}
        .renderActions=${() =>
          html`<span
            class="probe"
            style="padding-block: var(--lr-space-s); font-size: var(--lr-font-size-md-sm)"
            >⋯</span
          >`}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const row = dataRow(el, "t1");
    await row.updateComplete;
    return { el, row };
  }

  function partEl(row: LyraConversationItem, name: string): HTMLElement {
    return row.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
  }

  it("forwards every lr-conversation-item part out under the row-item-* namespace", async () => {
    // `row-item-*`, not `row-*`: the existing `row-start`/`row-content`/`row-meta`/`row-actions`/
    // `row-wrapper` parts wrap *callback output* this component renders, which is a different thing
    // from the item's own internals -- four of the eleven names would otherwise collide outright.
    const names = [
      "base",
      "select-button",
      "start",
      "content",
      "label",
      "excerpt",
      "meta",
      "timestamp",
      "rename-button",
      "actions",
    ];
    injectStyle(
      names
        .map(
          (name, i) =>
            `lr-thread-list::part(row-item-${name}) { padding-block-start: ${
              i + 1
            }px; }`
        )
        .join("\n")
    );
    const { row } = await mountRow();
    for (const [i, name] of names.entries()) {
      expect(
        getComputedStyle(partEl(row, name)).paddingBlockStart,
        `row-item-${name}`
      ).to.equal(`${i + 1}px`);
    }
  });

  it("forwards the rename input part, which only exists while a row is being renamed", async () => {
    injectStyle(
      "lr-thread-list::part(row-item-label-input) { padding-block-start: 7px; }"
    );
    const { row } = await mountRow();
    partEl(row, "rename-button").click();
    await row.updateComplete;
    expect(
      getComputedStyle(partEl(row, "label-input")).paddingBlockStart
    ).to.equal("7px");
  });

  it("lets a consumer set row density through ::part() without touching --lr-theme-*", async () => {
    const before = await mountRow();
    const baselineProbe = getComputedStyle(
      before.row.querySelector<HTMLElement>(".probe")!
    );
    const baselineProbePadding = baselineProbe.paddingBlockStart;
    const baselineProbeFontSize = baselineProbe.fontSize;
    expect(baselineProbePadding).to.not.equal("2px");

    injectStyle(`
      lr-thread-list::part(row-item-base) { padding-block: 2px; }
      lr-thread-list::part(row-item-label) { font-size: 12px; }
    `);
    const { row } = await mountRow();

    expect(getComputedStyle(partEl(row, "base")).paddingBlockStart).to.equal(
      "2px"
    );
    expect(getComputedStyle(partEl(row, "label")).fontSize).to.equal("12px");
    // The exact collateral damage the --lr-theme-* workaround caused: a control rendered by
    // `renderActions` must keep its own spacing and type scale.
    const probe = getComputedStyle(row.querySelector<HTMLElement>(".probe")!);
    expect(probe.paddingBlockStart).to.equal(baselineProbePadding);
    expect(probe.fontSize).to.equal(baselineProbeFontSize);
  });

  it("does not leak a --lr-theme-* input set through ::part(row) into renderActions content", async () => {
    // A layer input only takes effect on a theme scope; a part rule is not one, so the old
    // part-scoped way of setting density no longer reaches the content a consumer renders.
    injectStyle("lr-thread-list::part(row) { --lr-theme-space-s: 2px; }");
    const { row } = await mountRow();

    expect(
      getComputedStyle(row.querySelector<HTMLElement>(".probe")!)
        .paddingBlockStart
    ).to.not.equal("2px");
  });

  it("is accessible with a part-styled dense row and a renderActions control", async () => {
    injectStyle(`
      lr-thread-list::part(row-item-base) { padding-block: 2px; }
      lr-thread-list::part(row-item-label) { font-size: 12px; }
    `);
    const { el } = await mountRow();
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
      'The conversation title labels the action; preview text and timestamp describe the conversation.',
    ));
  });
});

describe("keyboard navigation past the rendered window", () => {
  async function mountKeyboardWindow(): Promise<LyraThreadList> {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-thread-list::part(row) {
            block-size: 48px;
            overflow: hidden;
          }
        </style>
        <lr-thread-list
          style="block-size:200px"
          grouping="none"
          searchable
          .threads=${manyThreads.slice(0, 20)}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    await el.updateComplete;
    return el;
  }

  function startPastRenderedEdge(el: LyraThreadList): string {
    const rendered = dataRows(el);
    const last = rendered[rendered.length - 1]!;
    (
      last.shadowRoot!.querySelector('[part="select-button"]') as HTMLElement
    ).focus();
    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    return rendered[0]!.conversationId;
  }

  it("moves Home and End to the complete model boundaries from a middle virtual window", async () => {
    const el = await mountKeyboardWindow();
    const list = el.shadowRoot!.querySelector(
      "lr-virtual-list"
    ) as LyraVirtualList;
    const listRegion = el.shadowRoot!.querySelector('[part="list"]')!;

    const focusMiddleWindow = async (): Promise<void> => {
      list.scrollToIndex(10, { align: "start", behavior: "auto" });
      await nextFrame();
      await list.updateComplete;
      const middle = dataRows(el).find(
        (row) => row.conversationId !== "m0" && row.conversationId !== "m19"
      )!;
      middle
        .shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!
        .focus();
    };

    await focusMiddleWindow();
    listRegion.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Home",
        bubbles: true,
        composed: true,
      })
    );
    await waitUntil(
      () =>
        dataRows(el).some(
          (row) =>
            row.conversationId === "m0" &&
            row.shadowRoot!.activeElement?.getAttribute("part") ===
              "select-button"
        ),
      "Home did not focus the first full-model thread",
      { timeout: 3000 }
    );

    await focusMiddleWindow();
    listRegion.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "End",
        bubbles: true,
        composed: true,
      })
    );
    await waitUntil(
      () =>
        dataRows(el).some(
          (row) =>
            row.conversationId === "m19" &&
            row.shadowRoot!.activeElement?.getAttribute("part") ===
              "select-button"
        ),
      "End did not focus the last full-model thread",
      { timeout: 3000 }
    );
  });

  it("skips collapsed groups and unavailable endpoint rows for full-model Home and End", async () => {
    const groupedThreads = [
      {
        id: "hidden-first",
        title: "Collapsed first",
        group: "collapsed-first",
      },
      ...Array.from({ length: 20 }, (_, index) => ({
        id: `visible-${index}`,
        title: `Visible ${index}`,
        group: "visible",
      })),
      { id: "hidden-last", title: "Collapsed last", group: "collapsed-last" },
    ];
    const el = (await fixture(html`
      <lr-thread-list
        style="block-size:200px"
        grouping="custom"
        .threads=${groupedThreads}
        .groupBy=${(thread: { group: string }) => thread.group}
        .groupOrder=${["collapsed-first", "visible", "collapsed-last"]}
        .collapsedGroupIds=${["collapsed-first", "collapsed-last"]}
        .wrapRow=${(thread: { id: string }, row: unknown) =>
          thread.id === "visible-0" || thread.id === "visible-19"
            ? html`<div inert>${row}</div>`
            : row}
      ></lr-thread-list>
    `)) as LyraThreadList;
    const list = el.shadowRoot!.querySelector(
      "lr-virtual-list"
    ) as LyraVirtualList;
    const listRegion = el.shadowRoot!.querySelector('[part="list"]')!;
    list.scrollToIndex(12, { align: "start", behavior: "auto" });
    await nextFrame();
    await list.updateComplete;
    dataRows(el)[0]!
      .shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!
      .focus();

    listRegion.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Home",
        bubbles: true,
        composed: true,
      })
    );
    await waitUntil(
      () =>
        dataRows(el).some(
          (row) =>
            row.conversationId === "visible-1" &&
            row.shadowRoot!.activeElement?.getAttribute("part") ===
              "select-button"
        ),
      "Home did not skip the collapsed group and inert first visible row",
      { timeout: 3000 }
    );

    list.scrollToIndex(12, { align: "start", behavior: "auto" });
    await nextFrame();
    await list.updateComplete;
    dataRows(el)[0]!
      .shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!
      .focus();
    listRegion.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "End",
        bubbles: true,
        composed: true,
      })
    );
    await waitUntil(
      () =>
        dataRows(el).some(
          (row) =>
            row.conversationId === "visible-18" &&
            row.shadowRoot!.activeElement?.getAttribute("part") ===
              "select-button"
        ),
      "End did not skip the collapsed group and inert last visible row",
      { timeout: 3000 }
    );
  });

  it("mounts and focuses the next row without dispatching a synthetic scroll event", async () => {
    // Pinning each row box to exactly the internal list's own unmeasured-row estimate keeps this
    // fixture's offsets stable as new rows mount: measurement then never moves an earlier row, so
    // the list's scroll-anchoring correction never runs and Chromium's ResizeObserver loop guard
    // stays out of it. What this test is about -- which rows exist, where focus lands, and what
    // events reach the scroll container -- is unaffected.
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-thread-list::part(row) {
            block-size: 48px;
            overflow: hidden;
          }
        </style>
        <lr-thread-list
          style="block-size:200px"
          grouping="none"
          .threads=${manyThreads.slice(0, 20)}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    await el.updateComplete;

    const viewport = viewportEl(el);
    const list = el.shadowRoot!.querySelector(
      "lr-virtual-list"
    ) as LyraVirtualList;
    const scrollEvents: boolean[] = [];
    viewport.addEventListener("scroll", (e) => scrollEvents.push(e.isTrusted));

    const rowsBefore = dataRows(el);
    expect(rowsBefore.length).to.be.greaterThan(1);
    expect(
      rowsBefore.length,
      "the window is smaller than the full list"
    ).to.be.lessThan(20);
      const lastId = rowsBefore[rowsBefore.length - 1]!.conversationId;
    const expectedNextId =
      manyThreads[manyThreads.findIndex((thread) => thread.id === lastId) + 1]!
        .id;
    (
        rowsBefore[rowsBefore.length - 1]!.shadowRoot!.querySelector(
        '[part="select-button"]'
      ) as HTMLElement
    ).focus();

    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    await waitUntil(
      () =>
        dataRows(el).some(
          (row) =>
            row.conversationId === expectedNextId &&
            row.shadowRoot?.activeElement?.getAttribute("part") ===
              "select-button"
        ),
      "focus did not reach the adjacent row beyond the rendered window",
      { timeout: 3000 }
    );
    await list.updateComplete;
    await nextFrame();
    await el.updateComplete;

    const rowsAfter = dataRows(el);
      const newLast = rowsAfter[rowsAfter.length - 1]!;
    const focusedRowId =
      rowsAfter.find(
        (row) =>
          row.shadowRoot?.activeElement?.getAttribute("part") ===
          "select-button"
      )?.conversationId ?? "no focused row";
    expect(
      newLast.conversationId,
      "a further row mounted past the previous window edge"
    ).to.not.equal(lastId);
    expect(viewport.scrollTop, "the list actually scrolled").to.be.greaterThan(
      0
    );
    expect(
      focusedRowId,
      "focus reaches the next row beyond the old window edge"
    ).to.equal(expectedNextId);

    expect(scrollEvents.length, "the scroll really happened").to.be.greaterThan(
      0
    );
    expect(
      scrollEvents.every((trusted) => trusted),
      "no synthetic scroll event is dispatched at the child"
    ).to.be.true;
  });

  it("continues past an inert row mounted beyond the prior virtual window edge", async () => {
    const el = await mountKeyboardWindow();
    const rendered = dataRows(el);
    const last = rendered[rendered.length - 1]!;
    const lastIndex = manyThreads.findIndex(
      (thread) => thread.id === last.conversationId
    );
    const inertId = manyThreads[lastIndex + 1]!.id;
    const expectedId = manyThreads[lastIndex + 2]!.id;
    el.wrapRow = (thread, row) =>
      thread.id === inertId ? html`<div inert>${row}</div>` : row;
    await el.updateComplete;
    const currentLast = dataRows(el).find(
      (row) => row.conversationId === last.conversationId
    )!;
    await currentLast.updateComplete;
    currentLast
      .shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!
      .focus();

    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    await waitUntil(
      () =>
        dataRows(el).some(
          (row) =>
            row.conversationId === expectedId &&
            row.shadowRoot!.activeElement?.getAttribute("part") ===
              "select-button"
        ),
      "focus did not continue past the inert virtual row",
      { timeout: 3000 }
    );

    const focusedId =
      dataRows(el).find(
        (row) =>
          row.shadowRoot!.activeElement?.getAttribute("part") ===
          "select-button"
      )?.conversationId ?? "none";
    expect(focusedId).to.equal(expectedId);
  });

  it("does nothing at the very end of the list", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        grouping="none"
        .threads=${manyThreads.slice(0, 3)}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const rows = dataRows(el);
    (
        rows[rows.length - 1]!.shadowRoot!.querySelector(
        '[part="select-button"]'
      ) as HTMLElement
    ).focus();

    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    await nextFrame();
    await nextFrame();
    expect(viewportEl(el).scrollTop).to.equal(0);
      const last = rows[rows.length - 1]!;
    expect(
      last.shadowRoot!.activeElement ===
        last.shadowRoot!.querySelector('[part="select-button"]')
    ).to.be.true;
  });

  it("does not let an older two-frame task override newer keyboard navigation", async () => {
    const el = await mountKeyboardWindow();
    const firstId = startPastRenderedEdge(el);
    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Home",
        bubbles: true,
        composed: true,
      })
    );

    await nextFrame();
    await nextFrame();
    const focusedId =
      dataRows(el).find(
        (row) =>
          row.shadowRoot!.activeElement?.getAttribute("part") ===
          "select-button"
      )?.conversationId ?? "none";
    expect(focusedId).to.equal(firstId);
  });

  it("does not steal focus back from a search that supersedes edge navigation", async () => {
    const el = await mountKeyboardWindow();
    startPastRenderedEdge(el);
    const search = el.shadowRoot!.querySelector(
      '[part="search-input"]'
    ) as HTMLInputElement;
    search.focus();
    search.value = "thread";
    search.dispatchEvent(new Event("input", { bubbles: true }));

    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
      "search-input"
    );
  });

  it("cancels an edge-focus task across a disconnect and reconnect", async () => {
    const el = await mountKeyboardWindow();
    startPastRenderedEdge(el);
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);

    await nextFrame();
    await nextFrame();
    const focusedId =
      dataRows(el).find(
        (row) =>
          row.shadowRoot!.activeElement?.getAttribute("part") ===
          "select-button"
      )?.conversationId ?? "none";
    expect(focusedId).to.equal("none");
  });
});

describe("itemElement", () => {
  it("resolves the rendered row for a visible thread id after updateComplete, and null for an unknown id", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        grouping="none"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();

    const row = el.itemElement("t1");
    expect(row !== null, "a rendered row resolves").to.equal(true);
    expect(row?.conversationId).to.equal("t1");
    expect(
      el.itemElement("does-not-exist") === null,
      "an unknown conversation id resolves to null"
    ).to.equal(true);
  });

  it("returns null for a thread filtered out by withArchived, and resolves it once shown", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        grouping="none"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    expect(
      el.itemElement("a1") === null,
      "archived and withArchived defaults to false"
    ).to.equal(true);

    el.withArchived = true;
    await el.updateComplete;
    await nextFrame();
    expect(el.itemElement("a1") !== null, "now shown").to.equal(true);
  });

  it("returns null once a thread is removed from `threads`", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        grouping="none"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    expect(el.itemElement("t1") !== null).to.equal(true);

    el.threads = threads.filter((thread) => thread.id !== "t1");
    await el.updateComplete;
    await nextFrame();
    expect(
      el.itemElement("t1") === null,
      "the removed thread no longer resolves"
    ).to.equal(true);
  });

  it("returns null for a thread windowed out of the virtualized viewport, resolving once scrolled into view", async () => {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-thread-list::part(row) {
            block-size: 48px;
            overflow: hidden;
          }
        </style>
        <lr-thread-list
          style="block-size:200px"
          grouping="none"
          .threads=${manyThreads.slice(0, 20)}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    await el.updateComplete;

    expect(
      el.itemElement("m0") !== null,
      "the first thread is within the initial small viewport"
    ).to.equal(true);
    expect(
      el.itemElement("m19") === null,
      "the last thread starts outside the small viewport"
    ).to.equal(true);

    const list = el.shadowRoot!.querySelector(
      "lr-virtual-list"
    ) as LyraVirtualList;
    list.scrollToIndex(19, { align: "start", behavior: "auto" });
    await nextFrame();
    await list.updateComplete;

    await waitUntil(
      () => el.itemElement("m19") !== null,
      "the scrolled-to thread did not resolve once rendered",
      { timeout: 3000 }
    );
  });

  it("resolves a light-DOM row by conversation-id in slotted mode, and null for content not slotted or already removed", async () => {
    const el = (await fixture(html`
      <lr-thread-list>
        <lr-conversation-item conversation-id="s1" label="One"></lr-conversation-item>
        <lr-conversation-item conversation-id="s2" label="Two"></lr-conversation-item>
      </lr-thread-list>
    `)) as LyraThreadList;
    await el.updateComplete;

    expect(el.itemElement("s1")?.label).to.equal("One");
    expect(el.itemElement("missing") === null, "a missing slotted id resolves to null").to.equal(
      true
    );

    el.querySelector('[conversation-id="s2"]')!.remove();
    await el.updateComplete;
    expect(
      el.itemElement("s2") === null,
      "a removed slotted row no longer resolves"
    ).to.equal(true);
  });
});
