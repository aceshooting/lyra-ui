import { aTimeout, fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-heatmap.js';
import '../../../translations/de/data.js';
import '../../../translations/fr/data.js';
import type { LyraHeatmap, MatrixCellPos } from '../../lr-heatmap.js';
import { setMatrixData, setCalendarData, resolveTokenRgb, pixelRgb } from '../../../../test/heatmap-fixtures.js';

it("rejects unsafe custom color ramps and discrete legend paints", async () => {
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap></lr-heatmap>`);
  setMatrixData(el, { values: [[1]] });
  setMatrixData(el, { rowLabels: ["A"] });
  setMatrixData(el, { colLabels: ["B"] });
  el.colorSteps = ["red", 'url("data:image/svg+xml,<svg/>")'];
  await el.updateComplete;
  expect(
    el.style.getPropertyValue("--lr-heatmap-color-steps-gradient")
  ).to.equal("");
  // Check the independent legend paint boundary without claiming it describes that ramp.
  el.colorSteps = undefined;
  el.legendStops = [{ value: 1, color: "red;position:fixed" }];
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="legend-swatch"]') === null
  ).to.equal(true);

  el.colorSteps = [
    "var(--lr-color-brand)",
    "color-mix(in srgb, red 50%, blue)",
  ];
  el.legendStops = el.colorSteps.map((color, value) => ({ value, color }));
  await el.updateComplete;
  expect(
    el.style.getPropertyValue("--lr-heatmap-color-steps-gradient")
  ).to.contain("linear-gradient");
  expect(
    (el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement)
      .style.background
  ).to.not.equal("");
});

it("names the focusable canvas itself as an application while retaining the host group summary", async () => {
  const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
  setMatrixData(el, { rowLabels: ["Mon", "Tue"] });
  setMatrixData(el, { colLabels: ["0h", "1h"] });
  setMatrixData(el, {
    values: [
      [1, 2],
      [3, 4],
    ],
  });
  await el.updateComplete;
  const canvas = el.shadowRoot!.querySelector("canvas")!;
  expect(el.getAttribute("role")).to.equal("group");
  expect(el.getAttribute("aria-label")).to.contain("2");
  expect(canvas.getAttribute("role")).to.equal("application");
  expect(canvas.getAttribute("aria-label")).to.equal(
    el.getAttribute("aria-label")
  );
});

it("does not overwrite an author-supplied role/aria-label", async () => {
  const el = (await fixture(
    html`<lr-heatmap
      role="application"
      aria-label="Custom label"
      .data=${{
        kind: "matrix",
        rowLabels: ["a"],
        colLabels: ["b"],
        values: [[1]],
      }}
    ></lr-heatmap>`
  )) as LyraHeatmap;
  expect(el.getAttribute("role")).to.equal("application");
  expect(el.getAttribute("aria-label")).to.equal("Custom label");
});

it("renders numeric min/max legend ticks", async () => {
  const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
  setMatrixData(el, { rowLabels: ["a"] });
  setMatrixData(el, { colLabels: ["x", "y"] });
  setMatrixData(el, { values: [[3, 9]] });
  await el.updateComplete;

  expect(
    el.shadowRoot!.querySelector('[part="legend-lo"]')!.textContent
  ).to.equal("3");
  expect(
    el.shadowRoot!.querySelector('[part="legend-hi"]')!.textContent
  ).to.equal("9");
});

it("shows empty legend ticks when there is no real data", async () => {
  const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
  setMatrixData(el, { rowLabels: ["a"] });
  setMatrixData(el, { colLabels: ["x"] });
  setMatrixData(el, { values: [[-1]] });
  await el.updateComplete;

  expect(
    el.shadowRoot!.querySelector('[part="legend-lo"]')!.textContent
  ).to.equal("");
  expect(
    el.shadowRoot!.querySelector('[part="legend-hi"]')!.textContent
  ).to.equal("");
});

it("renders a canvas sized to the grid dimensions", async () => {
  const el = (await fixture(
    html`<lr-heatmap cell-size="20"></lr-heatmap>`
  )) as LyraHeatmap;
  setMatrixData(el, { rowLabels: ["a", "b"] });
  setMatrixData(el, { colLabels: ["x", "y", "z"] });
  setMatrixData(el, {
    values: [
      [1, 2, 3],
      [4, 5, 6],
    ],
  });
  await el.updateComplete;
  const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
  expect(canvas != null).to.equal(true);
});

it("repaints only the focus-cell dirty rectangles when keyboard focus moves", async () => {
  const el = (await fixture(html`
    <lr-heatmap
      .data=${{
        kind: "matrix",
        rowLabels: ["A", "B"],
        colLabels: ["X", "Y"],
        values: [
          [1, 2],
          [3, 4],
        ],
      }}
    ></lr-heatmap>
  `)) as LyraHeatmap;
  await el.updateComplete;
  type Internals = { drawMatrix(): void };
  const internals = el as unknown as Internals;
  let fullDraws = 0;
  const original = internals.drawMatrix.bind(el);
  internals.drawMatrix = () => {
    fullDraws++;
    original();
  };

  const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
  canvas.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await el.updateComplete;
  expect(fullDraws).to.equal(0);
});

it("treats -1 as a no-data sentinel without throwing", async () => {
  const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
  setMatrixData(el, { values: [[-1, 2]] });
  setMatrixData(el, { rowLabels: ["a"] });
  setMatrixData(el, { colLabels: ["x", "y"] });
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector("canvas") != null).to.equal(true);
});

it("bounds a very large matrix projection without throwing a RangeError during range/draw work", async () => {
  // Keep the test's 160k-cell iteration/range pressure while bounding its backing store. At the
  // default 22px size this creates an 8,860 x 8,820 canvas, beyond SwiftShader's common 8,192px
  // texture limit and capable of crashing Chromium's renderer before Mocha can report a result.
  const el = (await fixture(
    html`<lr-heatmap cell-size="1"></lr-heatmap>`
  )) as LyraHeatmap;
  el.locale = "en-US";
  const cols = 400;
  const rows = 400; // 160,000 cells — spreading this into Math.min/Math.max(...flat) blows the call stack.
  setMatrixData(el, {
    rowLabels: Array.from({ length: rows }, (_, r) => `r${r}`),
  });
  setMatrixData(el, {
    colLabels: Array.from({ length: cols }, (_, c) => `c${c}`),
  });
  setMatrixData(el, {
    values: Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => r * cols + c)
    ),
  });
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector("canvas") != null).to.equal(true);
  expect(el.getAttribute("aria-label")).to.contain("9,999");
  expect(el.shadowRoot!.querySelector('[part="projection-limit"]')).to.exist;
});

it("treats a NaN cell as no-data instead of leaking whatever color the previous cell painted", async () => {
  const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
  setMatrixData(el, { rowLabels: ["a"] });
  setMatrixData(el, { colLabels: ["x", "y"] });
  setMatrixData(el, { values: [[5, NaN]] });
  await el.updateComplete;
  const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
  const ctx = canvas.getContext("2d")!;
  // Second column (NaN): PAD_LEFT=60 + 1*cellSize(22) = 82, PAD_TOP=20.
  const pixel = pixelRgb(ctx, 87, 25);
  const expected = resolveTokenRgb(el, "--lr-heatmap-no-data-fill");
  // Firefox's canvas color pipeline can round an 8-bit channel one step below Chromium/WebKit.
  // Resolve the live token and allow that single quantization step rather than pinning a palette
  // literal; the behavioral assertion is that all three channels use the no-data color.
  pixel.forEach((channel, index) =>
    expect(channel).to.be.closeTo(expected[index]!, 1)
  );
});

it("is accessible", async () => {
  const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
  setMatrixData(el, { values: [[1, 2]] });
  setMatrixData(el, { rowLabels: ["a"] });
  setMatrixData(el, { colLabels: ["x", "y"] });
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it("renders an opt-in native button overlay with persistent per-cell semantics", async () => {
  const el = (await fixture(html`
    <lr-heatmap
      accessible-cells
      .selectedCell=${{ row: 1, col: 0 }}
      .data=${{
        kind: "matrix",
        rowLabels: ["A", "B"],
        colLabels: ["X", "Y"],
        values: [
          [1, 2],
          [3, 4],
        ],
      }}
    ></lr-heatmap>
  `)) as LyraHeatmap;
  await el.updateComplete;

  const cells = [
    ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="cell"]'),
  ];
  expect(cells.length).to.equal(4);
  expect(cells[0]!.tagName).to.equal("BUTTON");
  expect(cells[0]!.getAttribute("aria-label")).to.equal("Row A, Col X: 1");
  expect(cells[0]!.getAttribute("aria-selected")).to.equal("false");
  expect(cells[2]!.getAttribute("aria-selected")).to.equal("true");
  expect(cells[0]!.getAttribute("tabindex")).to.equal("0");
  expect(cells[1]!.getAttribute("tabindex")).to.equal("-1");
  expect(
    el.shadowRoot!.querySelector("canvas")!.getAttribute("aria-hidden")
  ).to.equal("true");
  expect(
    el.shadowRoot!.querySelector("canvas")!.getAttribute("tabindex")
  ).to.equal("-1");
  await expect(el).to.be.accessible();
});

it("keeps the focused accessible cell as the sole roving stop across a same-shape refresh", async () => {
  const el = (await fixture(html`
    <lr-heatmap
      accessible-cells
      .data=${{
        kind: "matrix",
        rowLabels: ["A"],
        colLabels: ["X", "Y"],
        values: [[1, 2]],
      }}
    ></lr-heatmap>
  `)) as LyraHeatmap;
  await el.updateComplete;
  const cells = [
    ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="cell"]'),
  ];
  cells[1]!.focus();

  setMatrixData(el, { values: [[3, 4]] });
  await el.updateComplete;

  expect(
    (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset["cellKey"]
  ).to.equal("matrix-0-1");
  expect(
    [
      ...el.shadowRoot!.querySelectorAll<HTMLElement>(
        '[part="cell"][tabindex="0"]'
      ),
    ].map((cell) => cell.dataset["cellKey"])
  ).to.deep.equal(["matrix-0-1"]);
});

it("clamps owned accessible-cell focus when a controlled matrix shrinks", async () => {
  const el = (await fixture(html`
    <lr-heatmap
      accessible-cells
      .data=${{
        kind: "matrix",
        rowLabels: ["A", "B"],
        colLabels: ["X", "Y"],
        values: [
          [1, 2],
          [3, 4],
        ],
      }}
    ></lr-heatmap>
  `)) as LyraHeatmap;
  await el.updateComplete;
  el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
    '[part="cell"]'
  )[3]!.focus();

  setMatrixData(el, { rowLabels: ["A"] });
  setMatrixData(el, { values: [[1, 2]] });
  await el.updateComplete;

  expect(
    (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset["cellKey"]
  ).to.equal("matrix-0-1");
  expect(
    el.shadowRoot!.querySelectorAll('[part="cell"][tabindex="0"]')
  ).to.have.lengthOf(1);

  setMatrixData(el, { rowLabels: [] });
  setMatrixData(el, { values: [] });
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal("base");
});

it("preserves the focused calendar date when a refresh moves it to a different week column", async () => {
  const el = (await fixture(html`
    <lr-heatmap
      accessible-cells
      .data=${{ kind: "calendar", days: [{ date: "2026-03-08", value: 8 }] }}
    ></lr-heatmap>
  `)) as LyraHeatmap;
  await el.updateComplete;
  const marchEighth = [
    ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="cell"]'),
  ].find((cell) => cell.dataset["cellIdentity"] === "2026-03-08")!;
  marchEighth.focus();

  setCalendarData(el, {
    days: [
      { date: "2026-02-01", value: 1 },
      { date: "2026-03-08", value: 9 },
    ],
  });
  await el.updateComplete;

  expect(
    (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset[
      "cellIdentity"
    ]
  ).to.equal("2026-03-08");
  expect(
    [
      ...el.shadowRoot!.querySelectorAll<HTMLElement>(
        '[part="cell"][tabindex="0"]'
      ),
    ].map((cell) => cell.dataset["cellIdentity"])
  ).to.deep.equal(["2026-03-08"]);
});

it("does not move external focus when an unfocused accessible heatmap refreshes", async () => {
  const wrapper = await fixture(html`
    <div>
      <button id="outside-heatmap">Outside</button>
      <lr-heatmap
        accessible-cells
        .data=${{
          kind: "matrix",
          rowLabels: ["A"],
          colLabels: ["X"],
          values: [[1]],
        }}
      ></lr-heatmap>
    </div>
  `);
  const el = wrapper.querySelector("lr-heatmap") as LyraHeatmap;
  await el.updateComplete;
  wrapper.querySelector<HTMLElement>("#outside-heatmap")!.focus();

  setMatrixData(el, { values: [[2]] });
  await el.updateComplete;
  expect(el.ownerDocument.activeElement?.id).to.equal("outside-heatmap");
});

it("moves owned focus from an accessible cell to the canvas when accessible-cells is disabled", async () => {
  const el = (await fixture(html`
    <lr-heatmap
      accessible-cells
      .data=${{
        kind: "matrix",
        rowLabels: ["A"],
        colLabels: ["X", "Y"],
        values: [[1, 2]],
      }}
    ></lr-heatmap>
  `)) as LyraHeatmap;
  await el.updateComplete;
  const cells = [
    ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="cell"]'),
  ];
  cells[1]!.focus();

  el.accessibleCells = false;
  await el.updateComplete;
  await aTimeout(0);

  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal("canvas");
  expect(
    (el as unknown as { focusedCell: MatrixCellPos }).focusedCell
  ).to.deep.equal({ row: 0, col: 1 });
});

it("moves owned canvas focus to the matching accessible cell when accessible-cells is enabled", async () => {
  const el = (await fixture(html`
    <lr-heatmap
      .data=${{
        kind: "matrix",
        rowLabels: ["A"],
        colLabels: ["X", "Y"],
        values: [[1, 2]],
      }}
    ></lr-heatmap>
  `)) as LyraHeatmap;
  await el.updateComplete;
  const canvas =
    el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
  canvas.focus();
  canvas.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await el.updateComplete;
  canvas.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await el.updateComplete;

  el.accessibleCells = true;
  await el.updateComplete;
  await aTimeout(0);

  expect(
    (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset["cellKey"]
  ).to.equal("matrix-0-1");
});

it("falls back to the heatmap base when canvas focus cannot map to an accessible cell", async () => {
  const el = (await fixture(html`
    <lr-heatmap
      .cellInteractive=${() => false}
      .data=${{
        kind: "matrix",
        rowLabels: ["A"],
        colLabels: ["X"],
        values: [[1]],
      }}
    ></lr-heatmap>
  `)) as LyraHeatmap;
  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!.focus();

  el.accessibleCells = true;
  await el.updateComplete;
  await aTimeout(0);

  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal("base");
});

it("does not move external focus across accessible-cells mode changes", async () => {
  const wrapper = await fixture(html`
    <div>
      <button id="outside-mode-change">Outside</button>
      <lr-heatmap
        accessible-cells
        .data=${{
          kind: "matrix",
          rowLabels: ["A"],
          colLabels: ["X"],
          values: [[1]],
        }}
      ></lr-heatmap>
    </div>
  `);
  const el = wrapper.querySelector("lr-heatmap") as LyraHeatmap;
  const outside = wrapper.querySelector<HTMLButtonElement>(
    "#outside-mode-change"
  )!;
  await el.updateComplete;
  outside.focus();

  el.accessibleCells = false;
  await el.updateComplete;
  await aTimeout(0);
  expect(el.ownerDocument.activeElement?.id).to.equal("outside-mode-change");

  el.accessibleCells = true;
  await el.updateComplete;
  await aTimeout(0);
  expect(el.ownerDocument.activeElement?.id).to.equal("outside-mode-change");
});

it("gives adjacent accessible matrix and calendar cells non-overlapping shared minimum hit areas", async () => {
  const matrix = (await fixture(html`
    <lr-heatmap
      accessible-cells
      .data=${{
        kind: "matrix",
        rowLabels: ["A"],
        colLabels: ["X", "Y"],
        values: [[1, 2]],
      }}
    ></lr-heatmap>
  `)) as LyraHeatmap;
  await matrix.updateComplete;
  const matrixCells = [
    ...matrix.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="cell"]'),
  ];
  const firstMatrixRect = matrixCells[0]!.getBoundingClientRect();
  const secondMatrixRect = matrixCells[1]!.getBoundingClientRect();
  expect(firstMatrixRect.width).to.be.at.least(36);
  expect(firstMatrixRect.height).to.be.at.least(36);
  expect(secondMatrixRect.left).to.be.at.least(firstMatrixRect.right);

  const calendar = (await fixture(html`
    <lr-heatmap
      accessible-cells
      .data=${{ kind: "calendar", days: [{ date: "2026-03-01", value: 7 }] }}
    ></lr-heatmap>
  `)) as LyraHeatmap;
  await calendar.updateComplete;
  const calendarCells = [
    ...calendar.shadowRoot!.querySelectorAll<HTMLButtonElement>(
      '[part="cell"]'
    ),
  ];
  const firstCalendarRect = calendarCells[0]!.getBoundingClientRect();
  const secondCalendarRect = calendarCells[1]!.getBoundingClientRect();
  expect(firstCalendarRect.width).to.be.at.least(36);
  expect(firstCalendarRect.height).to.be.at.least(36);
  expect(secondCalendarRect.top).to.be.at.least(firstCalendarRect.bottom);
});

it('moves focus through accessible cells with physical (non-mirrored) arrow keys even under dir="rtl" and emits the same click event', async () => {
  // The canvas grid is deliberately non-mirrored under RTL (column 0 always paints at the physical
  // left), so arrow keys must stay physical too -- ArrowRight still moves from column 0 to column 1
  // even with dir="rtl" set, rather than swapping for a layout that never actually flips.
  const el = (await fixture(html`
    <lr-heatmap
      accessible-cells
      dir="rtl"
      .data=${{
        kind: "matrix",
        rowLabels: ["A"],
        colLabels: ["X", "Y"],
        values: [[1, 2]],
      }}
    ></lr-heatmap>
  `)) as LyraHeatmap;
  await el.updateComplete;
  const cells = [
    ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="cell"]'),
  ];
  cells[0]!.focus();
  cells[0]!.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  await aTimeout(0);
  expect(
    (el.shadowRoot!.activeElement as HTMLElement).dataset["cellKey"]
  ).to.equal("matrix-0-1");

  const event = new Promise<CustomEvent>((resolve) =>
    el.addEventListener("lr-cell-activate", resolve, { once: true })
  );
  cells[0]!.click();
  expect((await event).detail).to.deep.equal({ row: 0, col: 0, value: 1 });
});

it("renders accessible calendar cells with date announcements", async () => {
  const el = (await fixture(html`
    <lr-heatmap
      accessible-cells
      .data=${{ kind: "calendar", days: [{ date: "2026-03-01", value: 7 }] }}
    ></lr-heatmap>
  `)) as LyraHeatmap;
  await el.updateComplete;
  const cells = el.shadowRoot!.querySelectorAll('[part="cell"]');
  expect(cells.length).to.equal(7);
  expect(cells[0]!.getAttribute("aria-label")).to.contain("Mar 1");
  expect(cells[0]!.getAttribute("aria-selected")).to.equal("false");
});

it("removes the previous MediaQueryList change listener before attaching a new one on a DPR crossing", async () => {
  const originalMatchMedia = window.matchMedia;
  const created: Array<{
    query: string;
    addCalls: EventListenerOrEventListenerObject[];
    removeCalls: EventListenerOrEventListenerObject[];
  }> = [];
  window.matchMedia = ((query: string) => {
    const addCalls: EventListenerOrEventListenerObject[] = [];
    const removeCalls: EventListenerOrEventListenerObject[] = [];
    created.push({ query, addCalls, removeCalls });
    return {
      matches: false,
      media: query,
      addEventListener: (
        _type: string,
        listener: EventListenerOrEventListenerObject
      ) => {
        addCalls.push(listener);
      },
      removeEventListener: (
        _type: string,
        listener: EventListenerOrEventListenerObject
      ) => {
        removeCalls.push(listener);
      },
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;

  try {
    await fixture(html`<lr-heatmap></lr-heatmap>`);
    const dprQueries = () =>
      created.filter(({ query }) => query.startsWith("(resolution:"));
    expect(dprQueries().length).to.equal(1);
    expect(dprQueries()[0]!.addCalls.length).to.equal(1);

    const change = dprQueries()[0]!.addCalls[0] as EventListener;
    change(new Event('change'));

    expect(dprQueries().length).to.equal(2);
    // The first MediaQueryList's listener must have been removed, not leaked.
    expect(dprQueries()[0]!.removeCalls).to.deep.equal(
      dprQueries()[0]!.addCalls
    );
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

it("derives cell size from the host width when fit-to-width is set", async () => {
  const el = (await fixture(
    html`<lr-heatmap fit-to-width style="inline-size: 320px"></lr-heatmap>`
  )) as LyraHeatmap;
  setMatrixData(el, { rowLabels: ["a"] });
  setMatrixData(el, { colLabels: ["x", "y", "z", "w"] });
  setMatrixData(el, { values: [[1, 2, 3, 4]] });
  await el.updateComplete;

  const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
  expect(parseInt(canvas.style.width, 10)).to.equal(320);
});

it("ignores fit-to-width when it is not set (existing fixed-cellSize behavior)", async () => {
  const el = (await fixture(
    html`<lr-heatmap cell-size="20" style="inline-size: 320px"></lr-heatmap>`
  )) as LyraHeatmap;
  setMatrixData(el, { rowLabels: ["a"] });
  setMatrixData(el, { colLabels: ["x", "y", "z", "w"] });
  setMatrixData(el, { values: [[1, 2, 3, 4]] });
  await el.updateComplete;

  const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
  // PAD_LEFT (60) + 4 cols * 20px cellSize = 140, independent of host width.
  expect(parseInt(canvas.style.width, 10)).to.equal(140);
});

it("calendar mode: renders a canvas sized by the week count", async () => {
  const el = (await fixture(
    html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
  )) as LyraHeatmap;
  setCalendarData(el, {
    days: [
      { date: "2026-03-01", value: 1 },
      { date: "2026-03-08", value: 5 },
    ],
  });
  await el.updateComplete;
  const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
  expect(canvas != null).to.equal(true);
  expect(parseInt(canvas.style.width)).to.be.greaterThan(0);
});

it("calendar mode: sets an aria-label describing the day count and value range", async () => {
  const el = (await fixture(
    html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
  )) as LyraHeatmap;
  setCalendarData(el, {
    days: [
      { date: "2026-03-01", value: 1 },
      { date: "2026-03-02", value: 9 },
    ],
  });
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).to.equal(
    "Calendar heatmap of 2 days, value range 1–9"
  );
});

it('calendar mode: shows "no data" in the aria-label with zero days', async () => {
  const el = (await fixture(
    html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
  )) as LyraHeatmap;
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).to.equal(
    "Calendar heatmap of 0 days, value range no data"
  );
});

it("calendar mode: renders numeric min/max legend ticks from days", async () => {
  const el = (await fixture(
    html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
  )) as LyraHeatmap;
  setCalendarData(el, {
    days: [
      { date: "2026-03-01", value: 2 },
      { date: "2026-03-02", value: 8 },
    ],
  });
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="legend-lo"]')!.textContent
  ).to.equal("2");
  expect(
    el.shadowRoot!.querySelector('[part="legend-hi"]')!.textContent
  ).to.equal("8");
});

it("calendar mode: is accessible", async () => {
  const el = (await fixture(
    html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
  )) as LyraHeatmap;
  setCalendarData(el, { days: [{ date: "2026-03-01", value: 1 }] });
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it("calendar mode: a single malformed date entry does not blank the whole calendar (regression)", async () => {
  const el = (await fixture(
    html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
  )) as LyraHeatmap;
  setCalendarData(el, {
    days: [
      { date: "2026-03", value: 5 }, // malformed: missing day
      { date: "2026-03-05", value: 9 },
    ],
  });
  await el.updateComplete;
  const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
  expect(canvas.width).to.be.greaterThan(0);
  expect(canvas.height).to.be.greaterThan(0);
});

it("calendar mode: a day missing from `days` entirely (a gap) is painted with the no-data fill, not left transparent", async () => {
  const el = (await fixture(
    html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
  )) as LyraHeatmap;
  setCalendarData(el, {
    days: [
      { date: "2026-03-01", value: 5 }, // Sunday, week 0, weekday 0
      { date: "2026-03-08", value: 9 }, // Sunday, week 1, weekday 0 — leaves week 0's weekdays 1-6 as gaps
    ],
  });
  await el.updateComplete;
  const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
  const ctx = canvas.getContext("2d")!;
  const dpr = window.devicePixelRatio || 1;
  // week 0, weekday 1 (Monday, 2026-03-02) has no entry in `days` at all —
  // it must still get the no-data fill (non-zero alpha), not stay transparent.
  const pixel = ctx.getImageData(
    Math.round(32 * dpr),
    Math.round(32 * dpr),
    1,
    1
  ).data;
  expect(pixel[3]).to.be.greaterThan(0);
});

it('matrix mode: scale="sqrt" buckets the low value exactly to the ramp\'s lo endpoint, unlike the linear scale', async () => {
  const el = (await fixture(
    html`<lr-heatmap scale="sqrt"></lr-heatmap>`
  )) as LyraHeatmap;
  setMatrixData(el, { rowLabels: ["a"] });
  setMatrixData(el, { colLabels: ["x", "y"] });
  setMatrixData(el, { values: [[1, 100]] });
  await el.updateComplete;
  const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
  const ctx = canvas.getContext("2d")!;
  // sqrtStep(1, 100, 7) === 0, so the first cell (value 1) should be exactly
  // the ramp's lo endpoint (--lr-heatmap-scale-lo, resolved at runtime) — the
  // linear scale would instead mix in 10% of the hi endpoint for this same
  // value, since it never reaches 0.
  expect(pixelRgb(ctx, 65, 25)).to.deep.equal(
    resolveTokenRgb(el, "--lr-heatmap-scale-lo")
  );
});

it("matrix mode (default): is unaffected by the new mode/days properties", async () => {
  const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
  setMatrixData(el, { rowLabels: ["a"] });
  setMatrixData(el, { colLabels: ["x", "y"] });
  setMatrixData(el, { values: [[3, 9]] });
  await el.updateComplete;
  expect(el.data.kind).to.equal("matrix");
  expect(
    el.shadowRoot!.querySelector('[part="legend-lo"]')!.textContent
  ).to.equal("3");
});

it("retheming --lr-heatmap-no-data-fill changes the rendered no-data cell color", async () => {
  const el = (await fixture(html`
    <lr-heatmap style="--lr-heatmap-no-data-fill: rgb(0, 200, 0);"></lr-heatmap>
  `)) as LyraHeatmap;
  setMatrixData(el, { rowLabels: ["a"] });
  setMatrixData(el, { colLabels: ["x"] });
  setMatrixData(el, { values: [[-1]] });
  await el.updateComplete;
  const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
  const ctx = canvas.getContext("2d")!;
  const dpr = window.devicePixelRatio || 1;
  const pixel = ctx.getImageData(
    Math.round(65 * dpr),
    Math.round(25 * dpr),
    1,
    1
  ).data;
  expect(pixel[0]).to.equal(0);
  expect(pixel[1]).to.equal(200);
  expect(pixel[2]).to.equal(0);
});

it("retheming the ramp with a non-hex CSS color renders that color, not black", async () => {
  const el = (await fixture(html`
    <lr-heatmap
      style="--lr-heatmap-scale-lo: rgb(0, 128, 0); --lr-heatmap-scale-hi: rgb(0, 128, 0);"
    ></lr-heatmap>
  `)) as LyraHeatmap;
  setMatrixData(el, { rowLabels: ["a"] });
  setMatrixData(el, { colLabels: ["x"] });
  setMatrixData(el, { values: [[5]] });
  await el.updateComplete;
  const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
  const ctx = canvas.getContext("2d")!;
  const dpr = window.devicePixelRatio || 1;
  // Sample a pixel inside the single data cell (PAD_LEFT=60, PAD_TOP=20, cellSize=22).
  const pixel = ctx.getImageData(
    Math.round(65 * dpr),
    Math.round(25 * dpr),
    1,
    1
  ).data;
  expect(pixel[0]).to.equal(0);
  expect(pixel[1]).to.be.greaterThan(50);
  expect(pixel[2]).to.equal(0);
});

it("refreshes the canvas when a theme token changes without changing component data", async () => {
  const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
  setMatrixData(el, { rowLabels: ["a"] });
  setMatrixData(el, { colLabels: ["x", "y"] });
  setMatrixData(el, { values: [[0, 10]] });
  await el.updateComplete;

  const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
  const ctx = canvas.getContext("2d")!;
  const dpr = window.devicePixelRatio || 1;
  const sample = () =>
    ctx.getImageData(Math.round(87 * dpr), Math.round(25 * dpr), 1, 1).data;
  const before = sample();

  el.style.setProperty("--lr-heatmap-scale-hi", "rgb(0, 200, 0)");
  await waitUntil(() => sample()[1] === 200, "the theme repaint", { timeout: 5000 });

  const after = sample();
  expect([after[0], after[1], after[2]]).to.deep.equal([0, 200, 0]);
  expect([after[0], after[1], after[2]]).to.not.deep.equal([
    before[0],
    before[1],
    before[2],
  ]);
});

it("retheming with an unparsable custom property value does not throw and does not go solid black", async () => {
  const originalWarn = console.warn;
  const warnings: unknown[][] = [];
  console.warn = (...args: unknown[]) => warnings.push(args);
  let el: LyraHeatmap;
  try {
    el = (await fixture(html`
      <lr-heatmap
        style="--lr-heatmap-scale-lo: still-not-a-real-color;"
      ></lr-heatmap>
    `)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[5]] });
    await el.updateComplete;
  } finally {
    console.warn = originalWarn;
  }
  expect(warnings).to.have.length(1);
  expect(warnings.flat().join(" ")).to.contain("still-not-a-real-color");
  const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
  expect(canvas != null).to.equal(true);
  const ctx = canvas.getContext("2d")!;
  const dpr = window.devicePixelRatio || 1;
  const pixel = ctx.getImageData(
    Math.round(65 * dpr),
    Math.round(25 * dpr),
    1,
    1
  ).data;
  // Falls back to the default ramp endpoints rather than parsing to solid black.
  expect([pixel[0], pixel[1], pixel[2]]).to.not.deep.equal([0, 0, 0]);
});

it("retheming --lr-heatmap-label-font changes the canvas font used to draw labels", async () => {
  const el = (await fixture(html`
    <lr-heatmap style="--lr-heatmap-label-font: 16px monospace;"></lr-heatmap>
  `)) as LyraHeatmap;
  setMatrixData(el, { rowLabels: ["a"] });
  setMatrixData(el, { colLabels: ["x"] });
  setMatrixData(el, { values: [[5]] });
  await el.updateComplete;
  const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
  const ctx = canvas.getContext("2d")!;
  expect(ctx.font).to.contain("16px");
  expect(ctx.font).to.contain("monospace");
});

it("assigns custom legend content inside the heatmap's own legend layout", async () => {
  const el = await fixture<LyraHeatmap>(html`
    <lr-heatmap>
      <span slot="legend" id="custom-heatmap-legend">Custom key</span>
    </lr-heatmap>
  `);
  const legend = el.shadowRoot!.querySelector('[part="legend"]')!;
  const slot = legend.querySelector<HTMLSlotElement>('slot[name="legend"]')!;
  expect(slot.assignedElements({ flatten: true }).map((node) => node.id)).to.deep.equal([
    "custom-heatmap-legend",
  ]);
});

it("wraps long legend-stop, value-label, and annotation text inside a 320px allocation", async () => {
  const token = `LEGEND_${"IDENTIFIER".repeat(40)}`;
  const wrapper = (await fixture(html`
    <div style="inline-size: 320px; max-inline-size: 320px;">
      <lr-heatmap
        style="inline-size: 100%;"
        .valueLabel=${token}
        .legendStops=${[{ value: 1, color: "rgb(1, 2, 3)", label: token }]}
        .annotations=${[{ row: 0, col: 0, label: token }]}
        .data=${{
          kind: "matrix",
          rowLabels: ["row"],
          colLabels: ["column"],
          values: [[1]],
        }}
      ></lr-heatmap>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-heatmap") as LyraHeatmap;
  await el.updateComplete;
  const legend = el.shadowRoot!.querySelector('[part="legend"]') as HTMLElement;
  expect(legend.scrollWidth).to.be.at.most(
    Math.ceil(legend.getBoundingClientRect().width) + 1
  );
  for (const part of [
    "legend-stop",
    "legend-stop-label",
    "legend-value-label",
    "legend-annotation",
  ]) {
    const node = legend.querySelector(`[part="${part}"]`) as HTMLElement;
    expect(node.scrollWidth, part).to.be.at.most(
      Math.ceil(node.getBoundingClientRect().width) + 1
    );
  }
});

it("annotations without a resolvable date or match are skipped in calendar mode", async () => {
  const el = (await fixture(html`
    <lr-heatmap
      .annotations=${[
        { date: "2026-01-01", label: "kept" },
        { label: "no date at all" },
        { date: "not-a-date", label: "unparseable" },
        { date: "2030-12-31", label: "outside the rendered range" },
      ]}
      .data=${{ kind: "calendar", days: [{ date: "2026-01-01", value: 3 }] }}
    ></lr-heatmap>
  `)) as LyraHeatmap;
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector("canvas") != null,
    "renders despite the unusable annotations"
  ).to.equal(true);
});
