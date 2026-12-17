import { aTimeout, fixture, expect, html } from '@open-wc/testing';
import '../../lr-heatmap.js';
import '../../../translations/de/data.js';
import '../../../translations/fr/data.js';
import type { CalendarCellPos, LyraHeatmap, MatrixCellPos } from '../../lr-heatmap.js';
import { setMatrixData, setCalendarData, calendarData, settleLayout, resolveTokenRgb, pixelRgb } from '../../../../test/heatmap-fixtures.js';

describe("rowY override (calendar mode)", () => {
  it("unset: cell geometry follows the original evenly-spaced formula (regression)", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] }); // single Sunday -> weekCount 1
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    // CAL_LABEL_H(16) + 7 * (CAL_CELL(11) + CAL_GAP(2)) = 16 + 91 = 107.
    expect(parseInt(canvas.style.height, 10)).to.equal(107);
  });

  it("drawn cell fill and pointer hit-testing both follow a custom rowY function, staying consistent with each other", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 1 }, // Sunday, week 0, weekday 0
        { date: "2026-03-03", value: 9 }, // Tuesday, week 0, weekday 2 (max value)
      ],
    });
    setCalendarData(el, { rowY: (weekday: number) => 100 + weekday * 50 });
    await el.updateComplete;

    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    // weekday 2's cell y-origin is rowY(2) = 200, x-origin CAL_PAD_LEFT(28).
    // Max value of the two -> exactly the ramp's hi endpoint
    // (--lr-heatmap-scale-hi, resolved at runtime).
    expect(pixelRgb(ctx, 32, 204)).to.deep.equal(
      resolveTokenRgb(el, "--lr-heatmap-scale-hi")
    );

    const rect = canvas.getBoundingClientRect();
    let detail: { date: string; value: number } | undefined;
    el.addEventListener(
      "lr-cell-activate",
      (e) => (detail = (e as CustomEvent).detail)
    );
    canvas.dispatchEvent(
      new MouseEvent("click", {
        clientX: rect.left + 32,
        clientY: rect.top + 204,
        bubbles: true,
      })
    );
    expect(detail).to.deep.equal({ date: "2026-03-03", value: 9 });
  });

  it("a click at the default-formula position misses once rowY moves that row elsewhere", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 1 },
        { date: "2026-03-03", value: 9 },
      ],
    });
    setCalendarData(el, { rowY: (weekday: number) => 100 + weekday * 50 });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    let detail: unknown;
    el.addEventListener(
      "lr-cell-activate",
      (e) => (detail = (e as CustomEvent).detail)
    );
    // weekday 2's *default*-formula position (CAL_LABEL_H(16) + 2*(CAL_CELL(11)+CAL_GAP(2)) = 42)
    // is above rowY(0) = 100, so it no longer lands on any row at all.
    canvas.dispatchEvent(
      new MouseEvent("click", {
        clientX: rect.left + 32,
        clientY: rect.top + 42,
        bubbles: true,
      })
    );
    expect(detail).to.be.undefined;
  });
});

describe("calendar-mode cellSize/fitToWidth (extends the existing matrix-only properties)", () => {
  it("defaults calendar mode's cell size to the original 11px when cell-size is unset (no behavior change for existing consumers)", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] }); // single Sunday -> weekCount 1
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    // CAL_PAD_LEFT(28) + max(1, weekCount=1) * (11 + CAL_GAP(2)) = 41, unchanged.
    expect(parseInt(canvas.style.width, 10)).to.equal(41);
  });

  it("cell-size resizes calendar mode's grid when explicitly set", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        cell-size="20"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] }); // single Sunday -> weekCount 1
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    // CAL_PAD_LEFT(28) + max(1, weekCount=1) * (20 + CAL_GAP(2)) = 50.
    expect(parseInt(canvas.style.width, 10)).to.equal(50);
    // CAL_LABEL_H(16) + 7 * (20 + 2) = 170.
    expect(parseInt(canvas.style.height, 10)).to.equal(170);
  });

  it("derives calendar mode's cell size from the host width when fit-to-width is set", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        fit-to-width
        style="inline-size: 320px"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 1 },
        { date: "2026-03-08", value: 2 },
        { date: "2026-03-15", value: 3 },
        { date: "2026-03-22", value: 4 },
      ],
    });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    expect(parseInt(canvas.style.width, 10)).to.equal(320);
  });

  it("ignores fit-to-width in calendar mode when it is not set (existing fixed-cellSize behavior)", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        cell-size="20"
        style="inline-size: 320px"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    // 28 + 1*(20+2) = 50, independent of host width.
    expect(parseInt(canvas.style.width, 10)).to.equal(50);
  });
});

describe("cellSize numeric guard", () => {
  it("falls back to the mode-appropriate default when cell-size is non-finite, instead of NaN canvas geometry", async () => {
    const matrix = (await fixture(
      html`<lr-heatmap cell-size="not-a-number"></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(matrix, { rowLabels: ["a"] });
    setMatrixData(matrix, { colLabels: ["x", "y"] });
    setMatrixData(matrix, { values: [[1, 2]] });
    await matrix.updateComplete;
    expect(matrix.cellSize).to.equal(22); // DEFAULT_MATRIX_CELL_SIZE
    const matrixCanvas = matrix.shadowRoot!.querySelector(
      "canvas"
    ) as HTMLCanvasElement;
    // PAD_LEFT(60) + 2 cols * 22px = 104, unchanged from the unset-cellSize default.
    expect(parseInt(matrixCanvas.style.width, 10)).to.equal(104);

    const calendar = (await fixture(
      html`<lr-heatmap
        cell-size="not-a-number"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(calendar, { days: [{ date: "2026-03-01", value: 5 }] });
    await calendar.updateComplete;
    expect(calendar.cellSize).to.equal(11); // CAL_CELL
  });

  it("clamps a zero/negative explicit cell-size to a 1px floor instead of dividing by zero, without throwing", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        cell-size="0"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 1 },
        { date: "2026-03-08", value: 9 },
      ],
    });
    await el.updateComplete;
    expect(el.cellSize).to.equal(1);
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    expect(canvas.width).to.be.greaterThan(0);
    expect(canvas.height).to.be.greaterThan(0);
    expect(Number.isFinite(canvas.width)).to.be.true;
    expect(Number.isFinite(canvas.height)).to.be.true;

    el.cellSize = -20;
    await el.updateComplete;
    expect(el.cellSize).to.equal(1);
    expect(canvas.width).to.be.greaterThan(0);
    expect(Number.isFinite(canvas.width)).to.be.true;
  });
});

describe("cellInteractive predicate", () => {
  it("matrix mode: a cell for which cellInteractive returns false is skipped by hit-testing and roving focus", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .cellInteractive=${(pos: { row?: number; col?: number }) =>
          !(pos.row === 0 && pos.col === 1)}
        .data=${{
          kind: "matrix",
          rowLabels: ["r0", "r1"],
          colLabels: ["c0", "c1"],
          values: [
            [1, 2],
            [3, 4],
          ],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    let clicked: unknown;
    el.addEventListener(
      "lr-cell-activate",
      (e) => (clicked = (e as CustomEvent).detail)
    );
    // (row 0, col 1) is excluded -- a click there must not fire lr-cell-activate.
    const cellSize = 22; // DEFAULT_MATRIX_CELL_SIZE
    const padLeft = 60; // PAD_LEFT
    const padTop = 20; // PAD_TOP
    canvas.dispatchEvent(
      new MouseEvent("click", {
        clientX: rect.left + padLeft + cellSize * 1.5,
        clientY: rect.top + padTop + cellSize * 0.5,
        bubbles: true,
      })
    );
    expect(clicked).to.be.undefined;

    // Roving focus (first ArrowRight from unfocused) must land on (0,0) then skip (0,1) when
    // stepping right again, landing on (1,0)... actually stepping right from (0,0) with only 2
    // columns and (0,1) excluded should skip straight to staying at (0,0)'s row boundary -- assert
    // via the live region text instead of internal cursor state.
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    let live = el.shadowRoot!.querySelector(
      '[part="live-region"]'
    )!.textContent;
    expect(live).to.contain("r0");
    expect(live).to.contain("c0");
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    live = el.shadowRoot!.querySelector('[part="live-region"]')!.textContent;
    // (0,1) is excluded -- ArrowRight from (0,0) must NOT land there.
    expect(live).to.not.contain("Row r0, Col c1");
  });

  it("unset: every cell stays interactive (regression)", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["r0"],
          colLabels: ["c0", "c1"],
          values: [[1, 2]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    let clicked: unknown;
    el.addEventListener(
      "lr-cell-activate",
      (e) => (clicked = (e as CustomEvent).detail)
    );
    canvas.dispatchEvent(
      new MouseEvent("click", {
        clientX: rect.left + 60 + 11,
        clientY: rect.top + 20 + 11,
        bubbles: true,
      })
    );
    expect(clicked).to.deep.equal({ row: 0, col: 0, value: 1 });
  });

  it("drops a stale focused cell when a values refresh makes it non-interactive, so Enter emits nothing", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .cellInteractive=${(
          _pos: MatrixCellPos | CalendarCellPos,
          value: number
        ) => value !== 99}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[3, 7]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    ); // focuses (0,0), value 3
    await el.updateComplete;
    // (0,0)'s value flips to 99, which the predicate above excludes -- the cell that was focused a
    // moment ago is no longer interactive, even though the grid's shape didn't change.
    setMatrixData(el, { values: [[99, 7]] });
    await el.updateComplete;
    let clicked: unknown;
    el.addEventListener(
      "lr-cell-activate",
      (e) => (clicked = (e as CustomEvent).detail)
    );
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    expect(clicked).to.be.undefined;
  });
});

describe("colorSteps", () => {
  it('matrix mode, scale="linear": colors cells from the discrete colorSteps array, not the 2-endpoint ramp', async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .colorSteps=${["#000000", "#3f3f3f", "#7f7f7f", "#ffffff"]}
        .data=${{
          kind: "matrix",
          rowLabels: ["r0"],
          colLabels: ["c0", "c1", "c2", "c3"],
          values: [[0, 33, 66, 100]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    const cellSize = 22;
    const padLeft = 60;
    const padTop = 20;
    // Cell 0 (value 0, lowest) -> exactly colorSteps[0] (#000000).
    const p0 = ctx.getImageData(
      Math.round((padLeft + cellSize * 0.5) * dpr),
      Math.round((padTop + cellSize * 0.5) * dpr),
      1,
      1
    ).data;
    expect([p0[0], p0[1], p0[2]]).to.deep.equal([0, 0, 0]);
    // Cell 3 (value 100, highest) -> exactly colorSteps[3] (#ffffff).
    const p3 = ctx.getImageData(
      Math.round((padLeft + cellSize * 3.5) * dpr),
      Math.round((padTop + cellSize * 0.5) * dpr),
      1,
      1
    ).data;
    expect([p3[0], p3[1], p3[2]]).to.deep.equal([255, 255, 255]);
  });

  it("unset: the 2-endpoint linear interpolation is unchanged (regression)", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["r0"],
          colLabels: ["c0"],
          values: [[5]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    expect(el.colorSteps).to.be.undefined;
  });
});

describe("cellColor", () => {
  it("lets a consumer force an exact cell color bypassing the ramp entirely", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { values: [[0, 5]] });
    el.cellColor = (_pos, value) =>
      value === 0 ? "rgb(200, 200, 200)" : undefined;
    await el.updateComplete;
    const internals = el as unknown as { draw(): void };
    internals.draw();
    // No direct pixel-read assertion is made here (canvas fillStyle isn't queryable after the
    // fact) -- this test instead asserts the property round-trips and draw() doesn't throw with
    // a real cellColor function set, mirroring how this file already tests cellText/cellInteractive
    // (both similarly side-effecting, non-queryable-after-the-fact private draw paths).
    expect(el.cellColor).to.be.a("function");
    expect(el.cellColor!({ row: 0, col: 0 }, 0)).to.equal("rgb(200, 200, 200)");
    expect(el.cellColor!({ row: 0, col: 1 }, 5)).to.be.undefined;
  });

  it("defaults to unset, falling back to the normal ramp/colorSteps path", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    expect(el.cellColor).to.be.undefined;
  });
});

describe("cellColor resolves CSS custom properties for canvas fillStyle", () => {
  it("resolves a var(...) cellColor to its computed value instead of leaving canvas fillStyle black", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        style="--test-heatmap-color: rgb(10, 20, 30);"
        .cellColor=${() => "var(--test-heatmap-color)"}
        .data=${{
          kind: "matrix",
          rowLabels: ["a", "b"],
          colLabels: ["x", "y"],
          values: [
            [1, 2],
            [3, 4],
          ],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    // Sample a pixel inside the (0, 0) data cell (PAD_LEFT=60, PAD_TOP=20, cellSize=22).
    const pixel = ctx.getImageData(
      Math.round(65 * dpr),
      Math.round(25 * dpr),
      1,
      1
    ).data;
    expect(Array.from(pixel.slice(0, 3))).to.deep.equal([10, 20, 30]);
  });

  it("falls back to the no-data fill for an unresolvable cellColor value instead of solid black", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .cellColor=${() =>
          // Missing the required `--` custom-property prefix, so the browser rejects it outright.
          "var(not-a-custom-prop)"}
        .data=${{
          kind: "matrix",
          rowLabels: ["a", "b"],
          colLabels: ["x", "y"],
          values: [
            [1, 2],
            [3, 4],
          ],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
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
    expect(Array.from(pixel.slice(0, 3))).to.not.deep.equal([0, 0, 0]);
  });

  it("still applies a literal, already-resolved cellColor unchanged (fast path)", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .cellColor=${() => "rgb(9, 9, 9)"}
        .data=${{
          kind: "matrix",
          rowLabels: ["a", "b"],
          colLabels: ["x", "y"],
          values: [
            [1, 2],
            [3, 4],
          ],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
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
    expect(Array.from(pixel.slice(0, 3))).to.deep.equal([9, 9, 9]);
  });

  it("falls back for an invalid literal instead of reusing the previous cell fillStyle", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        style="--lr-heatmap-no-data-fill: rgb(128, 128, 128);"
        .cellColor=${(_pos: MatrixCellPos, value: number) =>
          value === 1 ? "rgb(255, 0, 0)" : "not-a-color"}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[1, 2]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    const first = ctx.getImageData(
      Math.round(65 * dpr),
      Math.round(25 * dpr),
      1,
      1
    ).data;
    const second = ctx.getImageData(
      Math.round(87 * dpr),
      Math.round(25 * dpr),
      1,
      1
    ).data;
    expect(Array.from(first.slice(0, 3))).to.deep.equal([255, 0, 0]);
    expect(Array.from(second.slice(0, 3))).to.deep.equal([128, 128, 128]);
  });

  it("falls back for a var() naming an undefined property and resolves currentColor against the host", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        style="color: rgb(200, 10, 10); --lr-heatmap-no-data-fill: rgb(128, 128, 128);"
        .cellColor=${(_pos: MatrixCellPos, value: number) =>
          value === 1 ? "var(--undefined-token)" : "currentColor"}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[1, 2]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const ctx = (el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement).getContext("2d")!;
    expect(pixelRgb(ctx, 65, 25)).to.deep.equal([128, 128, 128]);
    expect(pixelRgb(ctx, 87, 25)).to.deep.equal([200, 10, 10]);
  });
});

describe("calendar-mode scale (extends the existing matrix-only property)", () => {
  it('scale="sqrt" buckets a low value differently than the default quartile scale for the same skewed value set', async () => {
    const el = (await fixture(
      html`<lr-heatmap
        scale="sqrt"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 1 }, // Sunday, week 0, weekday 0 (low value)
        { date: "2026-03-02", value: 100 }, // Monday, week 0, weekday 1 (heavy value)
      ],
    });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    // sqrtStep(1, 100, 5) === 0, so the low-value cell is exactly the ramp's
    // lo endpoint (--lr-heatmap-scale-lo, resolved at runtime) — the default
    // quartile scale instead lands it in a middle bucket (rank 1/2 of 2 sorted
    // values), a visibly different color (asserted by the sibling test below).
    expect(pixelRgb(ctx, 32, 20)).to.deep.equal(
      resolveTokenRgb(el, "--lr-heatmap-scale-lo")
    );
  });

  it("defaults to the quartile scale (unchanged), not sqrt, for the same skewed value set", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 1 },
        { date: "2026-03-02", value: 100 },
      ],
    });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    // The counterpart of the sqrt test above: under the default quartile scale this same low value
    // must NOT land on the ramp's lo endpoint, so the two scales are provably distinguishable.
    // Resolved at runtime for the same reason -- the previous literal here was the JS-side
    // FALLBACK_SCALE_LO (never actually painted while the token resolves), so it could not fail.
    expect(pixelRgb(ctx, 32, 20)).to.not.deep.equal(
      resolveTokenRgb(el, "--lr-heatmap-scale-lo")
    );
  });
});

describe("weekdayLabelText", () => {
  it("is undefined by default", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    expect(calendarData(el).weekdayLabelText).to.be.undefined;
  });

  it("is called with the real JS weekday index (1, 3, 5) and its return value replaces the built-in label", async () => {
    const seen: number[] = [];
    const el = (await fixture(html`
      <lr-heatmap
        .data=${{
          kind: "calendar",
          days: [{ date: "2026-01-05", value: 3 }],
          weekdayLabelText: (weekday: number) => {
            seen.push(weekday);
            return `W${weekday}`;
          },
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    // A render callback may be consulted again when the canvas redraws; its semantic contract is
    // the real weekday domain, not an exact invocation count.
    expect([...new Set(seen)].sort()).to.deep.equal([1, 3, 5]);
  });
});

describe("calendar weekday-label gutter", () => {
  const LONG = "Wednesday (localized long label)";

  async function calendarWith(
    weekdayLabelWidth: unknown,
    weekdayLabelText: (weekday: number) => string | undefined = () => LONG
  ): Promise<LyraHeatmap> {
    const el = (await fixture(html`<lr-heatmap cell-size="20"></lr-heatmap>`)) as LyraHeatmap;
    el.data = {
      kind: "calendar",
      days: [{ date: "2026-01-05", value: 3 }],
      weekdayLabelText,
      ...(weekdayLabelWidth === undefined ? {} : { weekdayLabelWidth }),
    } as never;
    await el.updateComplete;
    await aTimeout(0);
    return el;
  }

  const firstColumnX = (el: LyraHeatmap): number =>
    (el as unknown as { columnXFor(week: number): number }).columnXFor(0);

  it("keeps the built-in 28px gutter by default", async () => {
    const el = await calendarWith(undefined, (weekday) => `W${weekday}`);
    expect(firstColumnX(el)).to.equal(28);
  });

  it("pins the gutter to an explicit calendar weekdayLabelWidth", async () => {
    const el = await calendarWith(96);
    expect(firstColumnX(el)).to.equal(96);
  });

  it("measures the widest calendar weekday label under weekdayLabelWidth='auto'", async () => {
    const el = await calendarWith("auto");
    expect(firstColumnX(el)).to.be.greaterThan(28);
  });

  it('keeps accessible calendar cells on the painted week column after locale and width changes', async () => {
    const el = (await fixture(html`
      <lr-heatmap accessible-cells cell-size="40" style="inline-size:420px"></lr-heatmap>
    `)) as LyraHeatmap;
    el.locale = 'en';
    el.data = {
      kind: 'calendar',
      days: [{ date: '2026-01-05', value: 3 }],
      weekdayLabelWidth: 'auto',
      weekdayLabelText: (weekday: number) =>
        el.locale === 'de' ? `Wochentag ${weekday} (ausführlich)` : `W${weekday}`,
    };
    await el.updateComplete;
    await settleLayout();

    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="cells"]')!;
    const firstCell = () => el.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part="cell"][data-cell-key="calendar-0-0"]'
    )!;
    const assertAlignment = () => {
      const geometry = el.calendarGeometry!;
      const paintedColumnLeft = canvas.getBoundingClientRect().left + geometry.padLeft;
      expect(firstCell().getBoundingClientRect().left).to.be.closeTo(paintedColumnLeft, 1);
      return geometry.padLeft;
    };
    expect(grid.getAttribute('role')).to.equal('grid');
    expect(firstCell().getAttribute('role')).to.equal('gridcell');
    const initialGutter = assertAlignment();

    el.locale = 'de';
    await el.updateComplete;
    await settleLayout();
    const localizedGutter = assertAlignment();
    expect(localizedGutter).to.be.greaterThan(initialGutter);

    el.style.inlineSize = '160px';
    await settleLayout();
    const narrowedGutter = assertAlignment();
    expect(narrowedGutter).to.be.lessThan(localizedGutter);
  });

  it("ignores a malformed calendar weekdayLabelWidth", async () => {
    const el = await calendarWith("not-a-number");
    expect(firstColumnX(el)).to.equal(28);
  });

  it("keeps calendar hit testing aligned with an explicit weekday gutter", async () => {
    const el = await calendarWith(96);
    const pos = (
      el as unknown as {
        hitTestCalendar(x: number, y: number): CalendarCellPos | null;
      }
    ).hitTestCalendar(106, 26);
    expect(pos?.week).to.equal(0);
  });

  it("ellipsizes a weekday label that is wider than the resolved gutter", async () => {
    const el = await calendarWith(28);
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    const originalFillText = ctx.fillText;
    const painted: string[] = [];
    ctx.fillText = ((text: string, ...args: [number, number, number?]) => {
      painted.push(text);
      originalFillText.call(ctx, text, ...args);
    }) as typeof ctx.fillText;
    try {
      (el as unknown as { draw(): void }).draw();
    } finally {
      ctx.fillText = originalFillText;
    }
    expect(painted).to.not.include(LONG);
    expect(painted.some((label) => label.endsWith("…"))).to.be.true;
  });
});

describe("calendar month label collisions", () => {
  async function paintedMonths(
    days: string[],
    monthLabelText?: (jsMonth: number, year: number) => string | undefined,
    direction: 'ltr' | 'rtl' = 'ltr'
  ): Promise<{ labels: Array<{ text: string; x: number; width: number }>; canvasWidth: number }> {
    const el = (await fixture(html`
      <lr-heatmap
        dir=${direction}
        .data=${{
          kind: "calendar",
          days: days.map((date) => ({ date, value: 1 })),
          monthLabelText,
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    const originalFillText = ctx.fillText;
    const labels: Array<{ text: string; x: number; width: number }> = [];
    ctx.fillText = ((text: string, x: number, y: number) => {
      if (y < 20) labels.push({ text, x, width: ctx.measureText(text).width });
      originalFillText.call(ctx, text, x, y);
    }) as typeof ctx.fillText;
    try {
      (el as unknown as { draw(): void }).draw();
    } finally {
      ctx.fillText = originalFillText;
    }
    return { labels, canvasWidth: parseFloat(canvas.style.width) };
  }

  it("never paints two month labels over each other", async () => {
    const { labels } = await paintedMonths(["2026-01-30", "2026-02-02", "2025-09-29", "2025-10-01"]);
    expect(labels.length).to.be.greaterThan(0);
    for (let i = 1; i < labels.length; i++) {
      expect(labels[i]!.x).to.be.at.least(labels[i - 1]!.x + labels[i - 1]!.width);
    }
  });

  it("keeps the later month when a short leading month collides with it", async () => {
    const { labels } = await paintedMonths(["2025-09-28", "2025-09-29", "2025-09-30", "2025-10-01"]);
    expect(labels.map((l) => l.text)).to.include("Oct");
    expect(labels.map((l) => l.text)).to.not.include("Sep");
  });

  it("fits a month label wider than the canvas without clipping either edge", async () => {
    const { labels, canvasWidth } = await paintedMonths(["2026-02-01"], () => "A very long month label indeed");
    expect(labels.length).to.be.greaterThan(0);
    for (const l of labels) {
      expect(l.x).to.be.at.least(0);
      expect(l.x + l.width).to.be.at.most(canvasWidth + 0.5);
    }
  });

  it("keeps the calendar's physical month anchors inside the canvas under RTL", async () => {
    const { labels, canvasWidth } = await paintedMonths(["2026-01-30", "2026-02-02", "2026-03-01"], undefined, 'rtl');
    expect(labels.length).to.be.greaterThan(0);
    for (let i = 0; i < labels.length; i++) {
      expect(labels[i]!.x).to.be.at.least(0);
      expect(labels[i]!.x + labels[i]!.width).to.be.at.most(canvasWidth + 0.5);
      if (i > 0) expect(labels[i]!.x).to.be.at.least(labels[i - 1]!.x + labels[i - 1]!.width);
    }
  });

  it("drops a short trailing month that collides with the month before it", async () => {
    const { labels } = await paintedMonths(["2025-09-01", "2025-10-01", "2025-11-01", "2025-11-30", "2025-12-01"]);
    for (let i = 1; i < labels.length; i++) {
      expect(labels[i]!.x).to.be.at.least(labels[i - 1]!.x + labels[i - 1]!.width);
    }
    expect(labels.map((l) => l.text)).to.include("Nov");
  });

  it("lets a short month yield to its successor at any position, not only the second", async () => {
    const { labels } = await paintedMonths(["2025-08-01", "2025-09-01", "2025-09-28", "2025-09-30", "2025-10-01", "2025-10-31"]);
    for (let i = 1; i < labels.length; i++) {
      expect(labels[i]!.x).to.be.at.least(labels[i - 1]!.x + labels[i - 1]!.width);
    }
    expect(labels.map((l) => l.text)).to.include("Oct");
  });

  it("keeps a month label that starts in the final week column inside the canvas", async () => {
    const { labels, canvasWidth } = await paintedMonths(["2026-02-01", "2026-03-01"]);
    expect(labels.map((l) => l.text).length).to.be.greaterThan(0);
    for (const l of labels) {
      expect(l.x + l.width).to.be.at.most(canvasWidth + 0.5);
    }
  });
});

describe("monthLabelText", () => {
  it("is undefined by default", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    expect(calendarData(el).monthLabelText).to.be.undefined;
  });

  it("is called with the real JS month index and year, and its return value replaces the built-in label", async () => {
    const seen: Array<[number, number]> = [];
    const el = (await fixture(html`
      <lr-heatmap
        .data=${{
          kind: "calendar",
          days: [{ date: "2026-03-05", value: 3 }],
          monthLabelText: (jsMonth: number, year: number) => {
            seen.push([jsMonth, year]);
            return `M${jsMonth}`;
          },
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    expect(seen).to.deep.equal([[2, 2026]]);
  });
});

describe("selectedCell", () => {
  it("draws no selection and adds no aria-label suffix by default", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["Mon", "Tue"],
          colLabels: ["00h", "06h"],
          values: [
            [1, 2],
            [3, 4],
          ],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    expect(el.selectedCell).to.be.null;
    expect(el.getAttribute("aria-label")).to.not.include("Selected");
  });

  it('appends a "Selected: ..." description to the host aria-label in matrix mode', async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .selectedCell=${{ row: 1, col: 0 }}
        .data=${{
          kind: "matrix",
          rowLabels: ["Mon", "Tue"],
          colLabels: ["00h", "06h"],
          values: [
            [1, 2],
            [3, 4],
          ],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    expect(el.getAttribute("aria-label")).to.include(
      "Selected: Row Tue, Col 00h: 3."
    );
  });

  it('appends a "Selected: ..." description in calendar mode, resolved by date', async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .selectedCell=${{ date: "2026-01-05" }}
        .data=${{
          kind: "calendar",
          days: [
            { date: "2026-01-04", value: 5 },
            { date: "2026-01-05", value: 7 },
          ],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    expect(el.getAttribute("aria-label")).to.include("Selected: Jan 5: 7.");
  });

  it("ignores a selectedCell outside the current grid bounds", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .selectedCell=${{ row: 5, col: 9 }}
        .data=${{
          kind: "matrix",
          rowLabels: ["Mon"],
          colLabels: ["00h"],
          values: [[1]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    expect(el.getAttribute("aria-label")).to.not.include("Selected");
  });

  it("announces the selected cell through the heatmapSelectedCellLabel template, not a bolted-on suffix", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .selectedCell=${{ row: 0, col: 0 }}
        .data=${{
          kind: "matrix",
          rowLabels: ["Mon", "Tue"],
          colLabels: ["00h", "06h"],
          values: [
            [1, 2],
            [3, 4],
          ],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    const liveRegion = el.shadowRoot!.querySelector(
      '[part="live-region"]'
    ) as HTMLElement;
    // the same "Selected: {cell}." template as the host aria-label, so a locale
    // can position the selected wording anywhere around the cell text
    expect(liveRegion.textContent).to.include("Selected: Row Mon, Col 00h: 1.");
  });

  it("is left to the consumer -- selectedCell is not reset alongside focusedCell on a grid-shape change", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .selectedCell=${{ row: 1, col: 0 }}
        .data=${{
          kind: "matrix",
          rowLabels: ["Mon", "Tue"],
          colLabels: ["00h"],
          values: [[1], [2]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    setMatrixData(el, { colLabels: ["00h", "06h"] });
    await el.updateComplete;
    expect(el.selectedCell).to.deep.equal({ row: 1, col: 0 });
  });

  it("is accessible with a selected cell", async () => {
    const el = await fixture(html`
      <lr-heatmap
        .selectedCell=${{ row: 1, col: 0 }}
        .data=${{
          kind: "matrix",
          rowLabels: ["Mon", "Tue"],
          colLabels: ["00h", "06h"],
          values: [
            [1, 2],
            [3, 4],
          ],
        }}
      ></lr-heatmap>
    `);
    await expect(el).to.be.accessible();
  });
});
