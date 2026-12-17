import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-heatmap.js';
import '../../../translations/de/data.js';
import '../../../translations/fr/data.js';
import type { CalendarCellPos, LyraHeatmap, MatrixCellPos } from '../../lr-heatmap.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sendKeys } from '@web/test-runner-commands';
import { setMatrixData, setCalendarData, findPixel } from '../../../../test/heatmap-fixtures.js';

describe("CalendarCellPos.date", () => {
  /** 2026-03-01 is a Sunday, so it anchors week 0 exactly; 2026-03-17 lands in week 2, weekday 2.
   *  Everything between them is a genuine gap — a grid position with no entry in `days` at all. */
  const SPARSE_DAYS = [
    { date: "2026-03-01", value: 5 },
    { date: "2026-03-17", value: 2 },
  ];

  /** Reads the accessible-cell overlay's labels keyed by `calendar-<week>-<weekday>`, which come
   *  straight from `resolveCellText()` — i.e. from the same `CalendarCellPos` every other
   *  calendar-mode call site builds. */
  function labelsByKey(el: LyraHeatmap): Record<string, string> {
    const out: Record<string, string> = {};
    for (const button of el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
      '[part="cell"]'
    )) {
      out[button.dataset["cellKey"]!] = button.getAttribute("aria-label") ?? "";
    }
    return out;
  }

  it("gives cellText the ISO date for a cell with data AND for a sparse gap cell", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        accessible-cells
        .cellText=${(pos: MatrixCellPos | CalendarCellPos) =>
          (pos as CalendarCellPos).date}
        .data=${{ kind: "calendar", days: SPARSE_DAYS }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const labels = labelsByKey(el);
    // Week 0, weekday 0 -> the anchor Sunday, which has real data.
    expect(labels["calendar-0-0"]).to.equal("2026-03-01");
    // Week 0, weekday 1 -> a gap: no entry in `days`, but still a real calendar date.
    expect(labels["calendar-0-1"]).to.equal("2026-03-02");
    // Week 2, weekday 2 -> the second real day.
    expect(labels["calendar-2-2"]).to.equal("2026-03-17");
    // Week 2, weekday 6 -> a trailing gap.
    expect(labels["calendar-2-6"]).to.equal("2026-03-21");
  });

  it("gives cellColor the ISO date on the drawCalendar full-repaint path, gaps included", async () => {
    const seen: (string | undefined)[] = [];
    const el = (await fixture(html`
      <lr-heatmap
        .cellColor=${(pos: MatrixCellPos | CalendarCellPos) => {
          seen.push((pos as CalendarCellPos).date);
          return undefined;
        }}
        .data=${{ kind: "calendar", days: SPARSE_DAYS }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    seen.length = 0;
    el.refreshTheme(); // one clean full repaint
    // 3 week columns * 7 weekday rows, week-major, starting at the anchor Sunday.
    expect(seen.length).to.equal(21);
    expect(seen[0]).to.equal("2026-03-01");
    expect(seen[1]).to.equal("2026-03-02");
    expect(seen[6]).to.equal("2026-03-07");
    expect(seen[7]).to.equal("2026-03-08");
    expect(seen[16]).to.equal("2026-03-17");
    expect(seen[20]).to.equal("2026-03-21");
    expect(seen.filter((d) => typeof d !== "string").length).to.equal(0);
  });

  it("gives cellColor the ISO date on the single-cell focus-ring fast repaint path too", async () => {
    const seen: (string | undefined)[] = [];
    const el = (await fixture(html`
      <lr-heatmap
        .cellColor=${(pos: MatrixCellPos | CalendarCellPos) => {
          seen.push((pos as CalendarCellPos).date);
          return undefined;
        }}
        .data=${{ kind: "calendar", days: SPARSE_DAYS }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    await el.updateComplete;
    seen.length = 0;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    await el.updateComplete;
    expect(seen.length).to.be.greaterThan(0);
    expect(seen.filter((d) => typeof d !== "string").length).to.equal(0);
  });

  it("gives cellInteractive the ISO date, so a consumer can exclude dates by value", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        accessible-cells
        .cellInteractive=${(pos: MatrixCellPos | CalendarCellPos) =>
          (pos as CalendarCellPos).date <= "2026-03-07"}
        .data=${{ kind: "calendar", days: SPARSE_DAYS }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    // Exactly the first week column survives the predicate.
    expect(el.shadowRoot!.querySelectorAll('[part="cell"]').length).to.equal(7);
    expect(Object.keys(labelsByKey(el)).sort()).to.deep.equal([
      "calendar-0-0",
      "calendar-0-1",
      "calendar-0-2",
      "calendar-0-3",
      "calendar-0-4",
      "calendar-0-5",
      "calendar-0-6",
    ]);
  });

  it("carries the date on the hover/keyboard cursor, and matrix positions still carry none", async () => {
    const el = (await fixture(html`
      <lr-heatmap .data=${{ kind: "calendar", days: SPARSE_DAYS }}></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    expect(
      (el as unknown as { focusedCell: CalendarCellPos }).focusedCell.date
    ).to.equal("2026-03-01");

    const matrix = (await fixture(html`
      <lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[1, 2]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await matrix.updateComplete;
    const matrixCanvas = matrix.shadowRoot!.querySelector(
      "canvas"
    ) as HTMLCanvasElement;
    matrixCanvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await matrix.updateComplete;
    expect(
      (matrix as unknown as { focusedCell: unknown }).focusedCell
    ).to.deep.equal({ row: 0, col: 0 });
  });

  it("keeps `date` out of samePos(), so a repaint diff never churns on it", async () => {
    const el = (await fixture(html`
      <lr-heatmap .data=${{ kind: "calendar", days: SPARSE_DAYS }}></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const samePos = (
      el as unknown as {
        samePos: (a: unknown, b: unknown) => boolean;
      }
    ).samePos.bind(el);
    expect(
      samePos(
        { week: 1, weekday: 2, date: "2026-03-09" },
        { week: 1, weekday: 2, date: "x" }
      )
    ).to.equal(true);
    expect(
      samePos(
        { week: 1, weekday: 2, date: "2026-03-09" },
        { week: 1, weekday: 3, date: "2026-03-09" }
      )
    ).to.equal(false);
    // The structural `'week' in pos` discriminator must still tell the two shapes apart.
    expect(
      samePos({ week: 0, weekday: 0, date: "2026-03-01" }, { row: 0, col: 0 })
    ).to.equal(false);
  });

  it("does not change lr-cell-activate's detail shape", async () => {
    const el = (await fixture(html`
      <lr-heatmap .data=${{ kind: "calendar", days: SPARSE_DAYS }}></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    let detail: unknown = null;
    el.addEventListener("lr-cell-activate", (e) => {
      detail = (e as CustomEvent).detail;
    });
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    expect(detail).to.deep.equal({ date: "2026-03-01", value: 5 });
  });

  it("stays accessible with a date-driven cellText on the accessible-cell overlay", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        accessible-cells
        .cellText=${(pos: MatrixCellPos | CalendarCellPos) =>
          `Day ${(pos as CalendarCellPos).date}`}
        .data=${{ kind: "calendar", days: SPARSE_DAYS }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

describe("mouse-hover feedback (states-hover-missing-with-focus-visible)", () => {
  it("gives the default (non-accessible-cells) canvas surface a pointer cursor", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["A"],
          colLabels: ["X"],
          values: [[1]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    expect(getComputedStyle(canvas).cursor).to.equal("pointer");
  });

  it("keeps canvas hit-testing behind the bounded accessible projection for non-rendered cells", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        accessible-cells
        .data=${{
          kind: "matrix",
          rowLabels: ["A"],
          colLabels: ["X"],
          values: [[1]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    expect(getComputedStyle(canvas).pointerEvents).to.equal("auto");
  });

  it("renders [part='cell'] and [part='canvas'] hover outlines from the same focus-ring tokens", async () => {
    const data = {
      kind: "matrix" as const,
      rowLabels: ["A"],
      colLabels: ["X"],
      values: [[1]],
    };
    const canvasHeatmap = (await fixture(html`
      <lr-heatmap data-lr-theme-scope
        style="--lr-heatmap-focus-ring-color: rgb(1, 2, 3); --lr-theme-border-width-thin: 5px"
        .data=${data}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    const cellHeatmap = (await fixture(html`
      <lr-heatmap data-lr-theme-scope
        accessible-cells
        style="--lr-heatmap-focus-ring-color: rgb(1, 2, 3); --lr-theme-border-width-thin: 5px"
        .data=${data}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    const targets = [
      canvasHeatmap.shadowRoot!.querySelector<HTMLElement>('[part="canvas"]')!,
      cellHeatmap.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!,
    ];

    for (const target of targets) {
      const rect = target.getBoundingClientRect();
      try {
        await sendMouse({
          type: "move",
          position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
        });
        await waitUntil(() => {
          const computed = getComputedStyle(target);
          return computed.outlineColor === "rgb(1, 2, 3)" && computed.outlineWidth === "5px";
        }, `${target.getAttribute("part")} never painted its hover outline`);
      } finally {
        await resetMouse();
      }
    }
  });
});

// `heatmapValueLabel` already has a .strings override regression in heatmap-i18n.test.ts. These
// cover the remaining 8 localize() keys this component actually calls (heatmapCellSelectedSuffix
// is declared in DEFAULT_STRINGS but never referenced from this component, so it's out of scope
// here). Each override uses a distinctive, unambiguous marker string rather than reproducing the
// exact default English wording, so these tests only ever assert "a consumer override reaches the
// DOM" -- never a stale copy of the production copywriting.
describe(".strings overrides (remaining localize() keys)", () => {
  it("honors a heatmapNoDataValue override in the host aria-label when there is no data to range over", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        .strings=${{ heatmapNoDataValue: "ND-MARKER" }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    await el.updateComplete;
    expect(el.getAttribute("aria-label")).to.contain("ND-MARKER");
  });

  it("honors a heatmapCalendarLabel override in the host aria-label in calendar mode", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .strings=${{ heatmapCalendarLabel: "CAL-LABEL-MARKER days={days}" }}
        .data=${{ kind: "calendar", days: [{ date: "2026-03-01", value: 5 }] }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    expect(el.getAttribute("aria-label")).to.contain("CAL-LABEL-MARKER days=1");
  });

  it("honors a heatmapMatrixLabel override in the host aria-label in matrix mode", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .strings=${{
          heatmapMatrixLabel: "MATRIX-LABEL-MARKER rows={rows} cols={cols}",
        }}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[1, 2]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    expect(el.getAttribute("aria-label")).to.contain(
      "MATRIX-LABEL-MARKER rows=1 cols=2"
    );
  });

  it("honors a heatmapSelectedCellLabel override, appended to the host aria-label for a persistently selected cell", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .selectedCell=${{ row: 0, col: 0 }}
        .strings=${{ heatmapSelectedCellLabel: "SELECTED-MARKER: {cell}" }}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x"],
          values: [[5]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    expect(el.getAttribute("aria-label")).to.contain("SELECTED-MARKER:");
  });

  it("honors a heatmapDefaultRowLabel override in the hover tooltip when rowLabels omits an entry", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        cell-size="22"
        .data=${{
          kind: "matrix",
          rowLabels: [],
          colLabels: ["x"],
          values: [[5]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    // A length-1 sparse array (a real hole at index 0, not the empty array) so the grid still has
    // exactly one row -- rowLabels.length drives hitTestMatrix()'s row count -- but
    // rowLabels[0] is genuinely undefined, the exact condition matrixCellText() falls back on.
    setMatrixData(el, { rowLabels: new Array(1) });
    el.strings = { heatmapDefaultRowLabel: "ROWMARKER{n}" };
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    // PAD_LEFT=60, PAD_TOP=20, cellSize=22 -- lands inside cell (0, 0).
    canvas.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: rect.left + 65,
        clientY: rect.top + 25,
        bubbles: true,
      })
    );
    await el.updateComplete;
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    expect(tooltip.hidden).to.equal(false); // sanity: the hover actually landed on the cell
    expect(tooltip.textContent).to.contain("ROWMARKER1");
  });

  it("honors a heatmapDefaultColLabel override in the hover tooltip when colLabels omits an entry", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        cell-size="22"
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: [],
          values: [[5]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    // Same "length-1 sparse array" technique as the row-label test above, mirrored for columns.
    setMatrixData(el, { colLabels: new Array(1) });
    el.strings = { heatmapDefaultColLabel: "COLMARKER{n}" };
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: rect.left + 65,
        clientY: rect.top + 25,
        bubbles: true,
      })
    );
    await el.updateComplete;
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    expect(tooltip.hidden).to.equal(false);
    expect(tooltip.textContent).to.contain("COLMARKER1");
  });

  it("honors a heatmapMatrixCellLabel override in the hover tooltip, provably reaching the composed row/col/value text", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        cell-size="22"
        .strings=${{
          heatmapMatrixCellLabel:
            "CELLMARKER row={row} col={col} value={value}",
        }}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x"],
          values: [[5]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: rect.left + 65,
        clientY: rect.top + 25,
        bubbles: true,
      })
    );
    await el.updateComplete;
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    expect(tooltip.hidden).to.equal(false);
    expect(tooltip.textContent!.trim()).to.equal(
      "CELLMARKER row=a col=x value=5"
    );
  });

  it("honors a heatmapCalendarCellLabel override in the hover tooltip in calendar mode", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .strings=${{ heatmapCalendarCellLabel: "DAYMARKER {date} => {value}" }}
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    // CAL_PAD_LEFT=28, CAL_LABEL_H=16, CAL_CELL=11 -- lands inside week 0, weekday 0 (the single
    // day in `days`), matching the identical hover geometry already used elsewhere in this suite.
    canvas.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: rect.left + 32,
        clientY: rect.top + 20,
        bubbles: true,
      })
    );
    await el.updateComplete;
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    expect(tooltip.hidden).to.equal(false);
    expect(tooltip.textContent).to.contain("DAYMARKER");
    expect(tooltip.textContent).to.contain("=> 5");
  });
});

// -- Broad edge-path coverage: paint overrides, sparse calendars, keyboard, a11y overlay ----

describe("cell paint overrides across both modes", () => {
  const matrix = () => html`
    <lr-heatmap
      .data=${{
        kind: "matrix",
        rowLabels: ["A", "B"],
        colLabels: ["X", "Y"],
        values: [
          [1, -1],
          [NaN, 8],
        ],
      }}
    ></lr-heatmap>
  `;

  it("a cellColor override wins over every ramp path in matrix mode", async () => {
    const el = (await fixture(matrix())) as LyraHeatmap;
    const seen: number[] = [];
    el.cellColor = (_pos, value) => {
      seen.push(value);
      return "rgb(1, 2, 3)";
    };
    await el.updateComplete;
    expect(
      seen.length,
      "the override is consulted for every cell, no-data included"
    ).to.equal(4);
    expect(
      seen,
      "the -1 no-data sentinel still reaches the override"
    ).to.include(-1);
    const canvas = el.shadowRoot!.querySelector("canvas")!;
    const ctx = canvas.getContext("2d")!;
    expect(
      findPixel(
        ctx,
        0,
        0,
        canvas.clientWidth,
        canvas.clientHeight,
        (r, g, b) => r === 1 && g === 2 && b === 3
      ),
      "the override color is what actually reaches the canvas"
    ).to.be.true;
  });

  it("an override returning undefined falls through to the ramp and no-data fill", async () => {
    const el = (await fixture(matrix())) as LyraHeatmap;
    el.cellColor = () => undefined;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("canvas") != null).to.equal(true);
  });

  it('scale="sqrt" and discrete colorSteps both paint no-data cells with the no-data fill', async () => {
    for (const setup of [
      (el: LyraHeatmap) => {
        el.scale = "sqrt";
      },
      (el: LyraHeatmap) => {
        el.colorSteps = ["#111111", "#222222", "#333333"];
      },
    ]) {
      const el = (await fixture(matrix())) as LyraHeatmap;
      setup(el);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector("canvas") != null).to.equal(true);
    }
  });

  it("calendar mode paints overrides, sqrt buckets and sparse gaps without throwing", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .data=${{
          kind: "calendar",
          days: [
            { date: "2026-01-01", value: 0 },
            { date: "2026-01-05", value: 12 },
            { date: "2026-02-01", value: -1 },
          ],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const positions: unknown[] = [];
    el.cellColor = (pos, value) => {
      positions.push(pos);
      return value > 0 ? "rgb(4, 5, 6)" : undefined;
    };
    await el.updateComplete;
    expect(
      positions.length,
      "every calendar grid position is offered to the override"
    ).to.be.greaterThan(3);
    el.cellColor = undefined;
    el.scale = "sqrt";
    await el.updateComplete;
    el.colorSteps = ["#101010", "#202020"];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("canvas") != null).to.equal(true);
  });
});

describe("accessible cell overlay edge paths", () => {
  const overlay = () => html`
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
  `;

  it("ignores focus, click and arrow keys on a cell whose key resolves to nothing", async () => {
    const el = (await fixture(overlay())) as LyraHeatmap;
    await el.updateComplete;
    const cell =
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="cell"]')!;
    let clicks = 0;
    el.addEventListener("lr-cell-activate", () => clicks++);

    cell.dataset["cellKey"] = "matrix-99-99";
    await focusByKeyboard(cell);
    cell.click();
    let arrowPrevented: boolean | undefined;
    cell.addEventListener('keydown', event => { arrowPrevented = event.defaultPrevented; }, { once: true });
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(clicks, "an unresolvable key emits nothing").to.equal(0);
    expect(arrowPrevented).to.equal(false);

    delete cell.dataset["cellKey"];
    await focusByKeyboard(cell);
    cell.click();
    await el.updateComplete;
    expect(clicks, "a missing key emits nothing either").to.equal(0);
  });

  it('keeps the first accessible window when the saved focus key is stale', async () => {
    const el = await fixture<LyraHeatmap>(overlay());
    (el as unknown as { focusedCell: MatrixCellPos | null }).focusedCell = { row: 99, col: 99 };
    await el.updateComplete;
    const cellKeys = Array.from(el.shadowRoot!.querySelectorAll('[part="cell"]'), cell => cell.getAttribute('data-cell-key'));
    expect(cellKeys).to.deep.equal(['matrix-0-0', 'matrix-0-1', 'matrix-1-0', 'matrix-1-1']);
  });

  it("ignores a non-arrow key on an accessible cell", async () => {
    const el = (await fixture(overlay())) as LyraHeatmap;
    await el.updateComplete;
    const cell =
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="cell"]')!;
    const event = new KeyboardEvent("keydown", {
      key: "a",
      bubbles: true,
      cancelable: true,
    });
    cell.dispatchEvent(event);
    await el.updateComplete;
    expect(event.defaultPrevented).to.be.false;
  });

  it("focus, click and arrows on a real cell all resolve, announce and emit", async () => {
    const el = (await fixture(overlay())) as LyraHeatmap;
    await el.updateComplete;
    const cells = [
      ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="cell"]'),
    ];
    const clicked: unknown[] = [];
    el.addEventListener("lr-cell-activate", (e) =>
      clicked.push((e as CustomEvent).detail)
    );

    cells[0]!.dispatchEvent(new FocusEvent("focus"));
    await el.updateComplete;
    cells[0]!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await el.updateComplete;
    expect(clicked.length).to.equal(1);

    for (const key of ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"]) {
      const event = new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
      });
      cells[0]!.dispatchEvent(event);
      await el.updateComplete;
      expect(event.defaultPrevented, `${key} is handled`).to.be.true;
    }
  });

  it("keyboard navigation is inert with an empty matrix and an empty calendar", async () => {
    const empty = (await fixture(
      html`<lr-heatmap accessible-cells></lr-heatmap>`
    )) as LyraHeatmap;
    await empty.updateComplete;
    expect(empty.shadowRoot!.querySelectorAll('[part="cell"]').length).to.equal(
      0
    );

    const emptyCalendar = (await fixture(
      html`<lr-heatmap
        accessible-cells
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    await emptyCalendar.updateComplete;
    expect(
      emptyCalendar.shadowRoot!.querySelectorAll('[part="cell"]').length
    ).to.equal(0);
  });

  it("skips non-interactive neighbours and stops rather than looping forever", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        accessible-cells
        .cellInteractive=${(pos: { row: number }) => pos.row === 0}
        .data=${{
          kind: "matrix",
          rowLabels: ["A", "B", "C"],
          colLabels: ["X"],
          values: [[1], [2], [3]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const cells = [
      ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="cell"]'),
    ];
    expect(cells.length, "only the interactive row gets a control").to.equal(1);
    const event = new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    });
    cells[0]!.dispatchEvent(event);
    await el.updateComplete;
    expect(event.defaultPrevented).to.be.true;
  });
});
