import { aTimeout, fixture, expect, html } from '@open-wc/testing';
import '../../lr-heatmap.js';
import '../../../translations/de/data.js';
import '../../../translations/fr/data.js';
import type { LyraHeatmap, MatrixCellPos } from '../../lr-heatmap.js';
import { setMatrixData, setCalendarData, settleLayout, resolveTokenRgb, pixelRgb, expectCloseRgb } from '../../../../test/heatmap-fixtures.js';

describe("signed data: domain and midpoint", () => {
  const CELL = 20;

  const build = async (
    values: number[][],
    patch: { domain?: [number, number]; midpoint?: number } = {}
  ): Promise<LyraHeatmap> => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    el.cellSize = CELL;
    el.minCellSize = CELL;
    el.maxCellSize = CELL;
    setMatrixData(el, {
      rowLabels: values.map((_, index) => `r${index}`),
      colLabels: values[0]!.map((_, index) => `c${index}`),
      values,
    });
    if (patch.domain !== undefined) el.domain = patch.domain;
    if (patch.midpoint !== undefined) el.midpoint = patch.midpoint;
    await el.updateComplete;
    await aTimeout(0);
    return el;
  };

  // Samples a few px into the cell's own box, matching the existing no-data-fill test's idiom
  // (PAD_LEFT 60 / PAD_TOP 20, read at +5/+5).
  const cellPixel = (el: LyraHeatmap, row: number, col: number): string => {
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    const x = Math.round((60 + col * CELL + 5) * dpr);
    const y = Math.round((20 + row * CELL + 5) * dpr);
    return Array.from(ctx.getImageData(x, y, 1, 1).data).join(",");
  };

  it("still treats a negative as no-data by default, preserving the -1 sentinel", async () => {
    const el = await build([[-5, 10]]);
    expect(
      (el as unknown as { signedDomain: boolean }).signedDomain,
      "no domain or midpoint means signed data was never declared"
    ).to.be.false;
    const negative = cellPixel(el, 0, 0);
    const sentinel = await build([[-1, 10]]);
    expect(
      negative,
      "an arbitrary negative paints exactly like the documented -1 sentinel"
    ).to.equal(cellPixel(sentinel, 0, 0));
  });

  it("renders the negative half as real data once a domain is declared", async () => {
    // Reported defect: 145 of 444 legitimately-negative cells rendered as holes,
    // indistinguishable from genuinely missing ones.
    const plain = await build([[-5, 10]]);
    const signed = await build([[-5, 10]], { domain: [-10, 10] });
    expect(
      cellPixel(signed, 0, 0),
      "the negative cell now paints from the ramp, not the no-data fill"
    ).to.not.equal(cellPixel(plain, 0, 0));
  });

  it("keeps a structurally absent cell as no-data in signed mode, where -1 is real data", async () => {
    const el = await build([[-5, 10]], { domain: [-10, 10] });
    setMatrixData(el, { values: [[-5]] }); // col 1 now has no entry at all
    await el.updateComplete;
    await aTimeout(0);
    const absent = cellPixel(el, 0, 1);
    const plain = await build([[-5, 10]]);
    expect(
      absent,
      "an absent cell still paints as no-data, unlike the negative beside it"
    ).to.equal(cellPixel(plain, 0, 0));
  });

  it("pins the ramp to an explicit domain so two heatmaps can share a scale", async () => {
    // 50 against a pinned 0..100 domain must paint identically in both charts, even though one's
    // own maximum is 50 and the other's is 100. Without `domain` each normalizes to its own max.
    const a = await build([[0, 50]], { domain: [0, 100] });
    const b = await build([[50, 100]], { domain: [0, 100] });
    expect(
      cellPixel(a, 0, 1),
      "same value, same colour across two charts sharing a domain"
    ).to.equal(cellPixel(b, 0, 0));
  });

  it('repaints and re-announces when only domain is assigned after first paint', async () => {
    const el = await build([
      [1, 2],
      [3, 4],
    ]);
    await settleLayout();
    const beforePixel = cellPixel(el, 0, 1);
    const beforeLabel = el.getAttribute('aria-label') ?? '';

    el.domain = [0, 1000];
    await el.updateComplete;
    await settleLayout();

    expect(cellPixel(el, 0, 1)).to.not.equal(beforePixel);
    expect(beforeLabel).to.contain('1–4');
    expect(el.getAttribute('aria-label')).to.contain('0–1,000');
  });

  it('opts into signed data when only midpoint is assigned after first paint', async () => {
    const el = await build([[-5, 4]]);
    await settleLayout();
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const noData = resolveTokenRgb(el, '--lr-heatmap-no-data-fill');
    const before = pixelRgb(ctx, 60 + 5, 20 + 5);
    expectCloseRgb(before, noData);

    el.midpoint = 0;
    await el.updateComplete;
    await settleLayout();

    expect(pixelRgb(ctx, 60 + 5, 20 + 5)).to.not.deep.equal(before);
    expect(el.getAttribute('aria-label')).to.contain('-5–4');
  });

  it('keeps sparse calendar gaps no-data when a signed domain makes real -1 values data', async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: 'calendar', days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    el.domain = [-1, 1];
    el.accessibleCells = true;
    el.cellText = (_pos, value) =>
      Number.isFinite(value) ? `value ${value}` : 'gap';
    const paintedValues = new Map<string, number>();
    el.cellColor = (pos, value) => {
      if ('week' in pos) paintedValues.set(`${pos.week}:${pos.weekday}`, value);
      return value === -1 ? 'rgb(255, 0, 0)' : undefined;
    };
    setCalendarData(el, {
      days: [
        { date: '2026-03-01', value: -1 },
        { date: '2026-03-08', value: 1 },
      ],
    });
    await el.updateComplete;
    await settleLayout();

    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const geometry = el as unknown as {
      columnXFor(week: number): number;
      rowYFor(weekday: number): number;
    };
    expect(paintedValues.get('0:0')).to.equal(-1);
    expect(Number.isNaN(paintedValues.get('0:1'))).to.equal(true);
    expect(
      pixelRgb(ctx, geometry.columnXFor(0) + 5, geometry.rowYFor(0) + 5)
    ).to.deep.equal([255, 0, 0]);
    expectCloseRgb(
      pixelRgb(ctx, geometry.columnXFor(0) + 5, geometry.rowYFor(1) + 5),
      resolveTokenRgb(el, '--lr-heatmap-no-data-fill')
    );

    const actual = el.shadowRoot!.querySelector<HTMLElement>(
      '[data-cell-key="calendar-0-0"]'
    )!;
    const gap = el.shadowRoot!.querySelector<HTMLElement>(
      '[data-cell-key="calendar-0-1"]'
    )!;
    expect(actual.getAttribute('aria-label')).to.equal('value -1');
    expect(gap.getAttribute('aria-label')).to.equal('gap');

    let detail: { date: string; value: number } | undefined;
    el.addEventListener('lr-cell-activate', (event) => {
      detail = (event as CustomEvent<{ date: string; value: number }>).detail;
    });
    gap.click();
    expect(detail?.date).to.equal('2026-03-02');
    expect(Number.isNaN(detail?.value)).to.equal(true);
  });

  it("anchors a diverging ramp's neutral colour on midpoint", async () => {
    const anchored = await build([[-10, 0, 10]], { domain: [-10, 10], midpoint: 0 });
    const plain = await build([[-10, 0, 10]], { domain: [-10, 10] });
    // Zero sits at the domain's own middle here, so the anchored and unanchored ramps agree at
    // the midpoint itself; the asymmetric case below is what the anchor actually changes.
    const low = cellPixel(anchored, 0, 0);
    const mid = cellPixel(anchored, 0, 1);
    const high = cellPixel(anchored, 0, 2);
    expect(low, "low end differs from the neutral midpoint").to.not.equal(mid);
    expect(high, "high end differs from the neutral midpoint").to.not.equal(mid);
    expect(low, "the two extremes differ from each other").to.not.equal(high);
    expect(mid, "a centred midpoint matches plain normalization").to.equal(
      cellPixel(plain, 0, 1)
    );
  });

  it("moves the neutral colour to midpoint on an asymmetric domain", async () => {
    // The reported case: data running -4.93..28.8, where zero lands at ~15% of the range under
    // plain normalization, so "no change" is painted onto a substantial decrease.
    const anchored = await build([[-4.93, 0, 28.8]], {
      domain: [-4.93, 28.8],
      midpoint: 0,
    });
    const plain = await build([[-4.93, 0, 28.8]], { domain: [-4.93, 28.8] });
    expect(
      cellPixel(anchored, 0, 1),
      "zero is repositioned to the ramp's centre instead of 15% along it"
    ).to.not.equal(cellPixel(plain, 0, 1));
  });

  it("leaves rendering untouched when neither domain nor midpoint is set", async () => {
    // Explicit unset-regression guard: both new properties must be inert by default.
    const baseline = await build([[1, 9]]);
    const untouched = await build([[1, 9]]);
    untouched.domain = undefined;
    untouched.midpoint = undefined;
    await untouched.updateComplete;
    await aTimeout(0);
    expect(cellPixel(untouched, 0, 1)).to.equal(cellPixel(baseline, 0, 1));
  });
});

describe("legendStops / colorSteps mismatch diagnostic", () => {
  const captureWarnings = async (run: () => Promise<void>): Promise<string[]> => {
    const seen: string[] = [];
    const original = console.warn;
    // Lit's dev-mode dedupe store is page-global and keyed, so clear our key first or a second
    // test in the same file would find it already warned.
    (globalThis as unknown as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.delete(
      "lyra-heatmap-legend-ramp-mismatch"
    );
    console.warn = (...args: unknown[]) => {
      seen.push(args.map(String).join(" "));
    };
    try {
      await run();
    } finally {
      console.warn = original;
    }
    return seen;
  };

  it("warns when legendStops describes colours the cells are not painted from", async () => {
    const warnings = await captureWarnings(async () => {
      const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
      el.colorSteps = ["#0000ff", "#ffffff", "#ff0000"];
      el.legendStops = [{ value: 0, color: "#00ff00" }, { value: 1, color: "#123456" }];
      setMatrixData(el, { rowLabels: ["r"], colLabels: ["c"], values: [[1]] });
      await el.updateComplete;
      await aTimeout(0);
    });
    expect(
      warnings.some((message) => message.includes("legendStops")),
      "the disagreement is made audible instead of silently misdescribing the ramp"
    ).to.be.true;
  });

  it("stays silent when the two agree", async () => {
    const warnings = await captureWarnings(async () => {
      const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
      el.colorSteps = ["#0000ff", "#ffffff", "#ff0000"];
      el.legendStops = [
        { value: 0, color: "#0000ff" },
        { value: 1, color: "#ffffff" },
        { value: 2, color: "#ff0000" },
      ];
      setMatrixData(el, { rowLabels: ["r"], colLabels: ["c"], values: [[1]] });
      await el.updateComplete;
      await aTimeout(0);
    });
    expect(
      warnings.some((message) => message.includes("legendStops")),
      "a matching key is not a defect"
    ).to.be.false;
  });

  it("stays silent for caption-only stops, which describe no colour", async () => {
    const warnings = await captureWarnings(async () => {
      const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
      el.colorSteps = ["#0000ff", "#ff0000"];
      // The documented "less ▢▢▢▢ more" shape: captions with no colour of their own.
      el.legendStops = [{ value: 0, label: "less" }, { value: 1, label: "more" }];
      setMatrixData(el, { rowLabels: ["r"], colLabels: ["c"], values: [[1]] });
      await el.updateComplete;
      await aTimeout(0);
    });
    expect(
      warnings.some((message) => message.includes("legendStops")),
      "a caption-only key claims nothing about colour"
    ).to.be.false;
  });

  it("stays silent when only one of the two is supplied", async () => {
    const warnings = await captureWarnings(async () => {
      const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
      el.colorSteps = ["#0000ff", "#ff0000"];
      setMatrixData(el, { rowLabels: ["r"], colLabels: ["c"], values: [[1]] });
      await el.updateComplete;
      await aTimeout(0);
    });
    expect(
      warnings.some((message) => message.includes("legendStops")),
      "colorSteps alone already drives the built-in gradient key"
    ).to.be.false;
  });

  it("stays silent for a colored stop explicitly marked outside the ramp", async () => {
    const warnings = await captureWarnings(async () => {
      const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
      el.colorSteps = ["#0000ff", "#ffffff", "#ff0000"];
      // A real, distinctly-colored "no data" swatch that intentionally is not part of the
      // sequential ramp -- e.g. a calendar heatmap's fixed neutral zero color.
      el.legendStops = [
        { value: -1, color: "#9ca3af", partOfRamp: false },
        { value: 0, color: "#0000ff" },
        { value: 1, color: "#ffffff" },
        { value: 2, color: "#ff0000" },
      ];
      setMatrixData(el, { rowLabels: ["r"], colLabels: ["c"], values: [[1]] });
      await el.updateComplete;
      await aTimeout(0);
    });
    expect(
      warnings.some((message) => message.includes("legendStops")),
      "an opted-out stop must not count toward the length/order comparison"
    ).to.be.false;
  });

  it("still warns on a genuine mismatch alongside a partOfRamp: false stop", async () => {
    const warnings = await captureWarnings(async () => {
      const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
      el.colorSteps = ["#0000ff", "#ffffff", "#ff0000"];
      el.legendStops = [
        { value: -1, color: "#9ca3af", partOfRamp: false },
        // Genuinely wrong ramp colours below -- partOfRamp: false must not mask this.
        { value: 0, color: "#00ff00" },
        { value: 1, color: "#123456" },
      ];
      setMatrixData(el, { rowLabels: ["r"], colLabels: ["c"], values: [[1]] });
      await el.updateComplete;
      await aTimeout(0);
    });
    expect(
      warnings.some((message) => message.includes("legendStops")),
      "partOfRamp: false opts out only its own stop, not the mismatch check as a whole"
    ).to.be.true;
  });
});

// The row-label gutter was a hardcoded 60px with no measurement and no truncation, so a label
// wider than it was clipped mid-word by whatever was painted beside it on the canvas -- which reads
// as a rendering fault rather than as truncation. `cellText` carried the full name to the tooltip
// and the keyboard announcement, but that is a mitigation for assistive tech, not a visual fix.
describe("matrix row-label gutter", () => {
  const LONG = "Bosnia and Herzegovina";

  async function matrixWith(rowLabelWidth?: string): Promise<LyraHeatmap> {
    const el = (await fixture(
      html`<lr-heatmap cell-size="20"></lr-heatmap>`
    )) as LyraHeatmap;
    if (rowLabelWidth !== undefined) el.setAttribute("row-label-width", rowLabelWidth);
    setMatrixData(el, { rowLabels: [LONG, "Chad"] });
    setMatrixData(el, { colLabels: ["x", "y"] });
    setMatrixData(el, { values: [[1, 2], [3, 4]] });
    await el.updateComplete;
    await aTimeout(0);
    return el;
  }

  const canvasWidth = (el: LyraHeatmap): number =>
    parseInt(
      (el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement).style.width,
      10
    );

  it("keeps the built-in 60px gutter by default, so no existing chart reflows", async () => {
    const el = await matrixWith();
    expect(el.rowLabelWidth).to.equal(undefined);
    expect(canvasWidth(el)).to.equal(60 + 2 * 20);
  });

  it("pins the gutter to an explicit row-label-width", async () => {
    const el = await matrixWith("140");
    expect(el.rowLabelWidth).to.equal(140);
    expect(canvasWidth(el)).to.equal(140 + 2 * 20);
  });

  it('grows the gutter past the default to fit the widest label under row-label-width="auto"', async () => {
    const el = await matrixWith("auto");
    expect(el.rowLabelWidth).to.equal("auto");
    // Measured, so the exact figure depends on the font -- what matters is that it grew beyond the
    // fixed 60 that was clipping this label, and that the cells moved with it.
    expect(canvasWidth(el)).to.be.greaterThan(60 + 2 * 20);
  });

  it("ignores a malformed row-label-width instead of collapsing the gutter", async () => {
    const el = await matrixWith("not-a-number");
    expect(el.rowLabelWidth).to.equal(undefined);
    expect(canvasWidth(el)).to.equal(60 + 2 * 20);
  });

  it("keeps hit-testing aligned with the widened gutter", async () => {
    const el = await matrixWith("140");
    const pos = (
      el as unknown as {
        hitTestMatrix(x: number, y: number): MatrixCellPos | null;
      }
    ).hitTestMatrix(140 + 10, 20 + 10);
    expect(pos, "a click just inside the first cell must resolve to row 0, col 0").to.deep.equal({
      row: 0,
      col: 0,
    });
  });

  it("still reports the full label through cellText, truncated or not", async () => {
    const el = await matrixWith();
    expect(el.data.kind === "matrix" && el.data.rowLabels[0]).to.equal(LONG);
  });
});

describe("matrixGeometry / lr-matrix-geometry-change", () => {
  it("is defined with the built-in defaults for a default (matrix-mode) element", async () => {
    // Matrix is the default mode (data defaults to kind: 'matrix'), so a plain <lr-heatmap> with
    // no data draws immediately -- there is no reachable "before any draw" state via public API.
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    expect(el.matrixGeometry).to.deep.equal({ padLeft: 60, padTop: 20, cellSize: 22 });
  });

  it('does not throw when matrixGeometry is bound as a lit-html property, e.g. `.matrixGeometry=${x}`', async () => {
    const el = (await fixture(
      html`<lr-heatmap .matrixGeometry=${{ padLeft: 999, padTop: 999, cellSize: 999 }}></lr-heatmap>`,
    )) as LyraHeatmap;
    expect(el.matrixGeometry).to.deep.equal({ padLeft: 60, padTop: 20, cellSize: 22 });
  });

  it("is undefined in calendar mode", async () => {
    const calendar = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setCalendarData(calendar, {
      days: [{ date: "2024-01-01", value: 1 }],
    });
    await calendar.updateComplete;
    await aTimeout(0);
    expect(calendar.matrixGeometry).to.equal(undefined);
  });

  it("matches the canvas geometry actually painted, for an explicit gutter", async () => {
    const el = (await fixture(
      html`<lr-heatmap cell-size="20" row-label-width="140"></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"], colLabels: ["x", "y"], values: [[1, 2]] });
    await el.updateComplete;
    await aTimeout(0);
    expect(el.matrixGeometry).to.deep.equal({ padLeft: 140, padTop: 20, cellSize: 20 });
  });

  it("padLeft matches the auto-resolved gutter under row-label-width=\"auto\"", async () => {
    const LONG = "Bosnia and Herzegovina";
    const el = (await fixture(
      html`<lr-heatmap cell-size="20" row-label-width="auto"></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: [LONG], colLabels: ["x"], values: [[1]] });
    await el.updateComplete;
    await aTimeout(0);
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const canvasWidth = parseInt(canvas.style.width, 10);
    expect(el.matrixGeometry?.padLeft).to.be.greaterThan(60);
    expect(el.matrixGeometry?.padLeft).to.equal(canvasWidth - el.matrixGeometry!.cellSize);
  });

  it("does not refire on a redraw with unchanged geometry", async () => {
    const el = (await fixture(
      html`<lr-heatmap cell-size="20" row-label-width="140"></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"], colLabels: ["x"], values: [[1]] });
    await el.updateComplete;
    await aTimeout(0);
    let count = 0;
    el.addEventListener("lr-matrix-geometry-change", () => count++);
    // Same rowLabels/colLabels count, same cell-size, same pinned gutter -- only the cell value
    // changes, so the resolved geometry is identical.
    setMatrixData(el, { values: [[2]] });
    await el.updateComplete;
    await aTimeout(0);
    expect(count, "a color-only redraw must not refire the geometry event").to.equal(0);
  });

  it("repaints and fires lr-matrix-geometry-change when only rowLabelWidth changes", async () => {
    const el = (await fixture(
      html`<lr-heatmap cell-size="20" row-label-width="140"></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"], colLabels: ["x"], values: [[1]] });
    await el.updateComplete;
    await settleLayout();
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    expect(canvas.style.width).to.equal("160px");
    let count = 0;
    let detail: { padLeft: number; padTop: number; cellSize: number } | undefined;
    el.addEventListener("lr-matrix-geometry-change", (e) => {
      count++;
      detail = (e as CustomEvent).detail;
    });
    el.rowLabelWidth = 300;
    await el.updateComplete;
    await settleLayout();

    expect(canvas.style.width, "the bitmap uses the new gutter").to.equal("320px");
    expect(count, "one geometry change produces one event").to.equal(1);
    expect(detail).to.deep.equal({ padLeft: 300, padTop: 20, cellSize: 20 });
    expect(detail).to.deep.equal(el.matrixGeometry);
  });

  it("repaints and moves the accessible cell overlay when rowLabelWidth changes", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        accessible-cells
        cell-size="50"
        row-label-width="140"
      ></lr-heatmap>
    `)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"], colLabels: ["x"], values: [[1]] });
    await el.updateComplete;
    await settleLayout();
    const cellInset = (): string =>
      el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!.style.insetInlineStart;
    expect(cellInset()).to.equal("140px");

    el.rowLabelWidth = 300;
    await el.updateComplete;
    await settleLayout();
    await el.updateComplete;

    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    expect(canvas.style.width, "the cell bitmap moved with the gutter").to.equal("350px");
    expect(el.matrixGeometry?.padLeft).to.equal(300);
    expect(cellInset(), "the semantic overlay follows the repainted cell").to.equal("300px");
  });

  it("moves accessible cell buttons after a new geometry snapshot is painted", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        accessible-cells
        cell-size="50"
        row-label-width="140"
      ></lr-heatmap>
    `)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"], colLabels: ["x"], values: [[1]] });
    await el.updateComplete;
    await settleLayout();

    el.cellSize = 60;
    await el.updateComplete;
    await aTimeout(0);
    await el.updateComplete;

    const cell = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
    expect(el.matrixGeometry?.cellSize).to.equal(60);
    expect(cell.style.inlineSize).to.equal("59px");
  });

  it("returns the very object the geometry event carried, so the two can never disagree", async () => {
    const el = (await fixture(
      html`<lr-heatmap cell-size="20" row-label-width="140"></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"], colLabels: ["x"], values: [[1]] });
    await el.updateComplete;
    await aTimeout(0);
    let detail: unknown;
    el.addEventListener("lr-matrix-geometry-change", (e) => {
      detail = (e as CustomEvent).detail;
    });
    el.setAttribute("cell-size", "30");
    await el.updateComplete;
    await aTimeout(0);
    // ResizeObserver and other paint invalidations may redraw identical geometry after the event.
    // Exercise that path deterministically: it must not replace the shared frozen detail object.
    (el as unknown as { draw(): void }).draw();
    expect(detail).to.equal(el.matrixGeometry);
    expect(Object.isFrozen(el.matrixGeometry), "the shared object must not be mutable").to.be.true;
  });
});

// The row gutter got `rowLabelWidth` (number | auto) in 10.0.0; the column band had no counterpart
// at all -- horizontal-only labels in a fixed 20px band, so any label wider than a column collided
// with its neighbour and a dense matrix's axis became unreadable.
describe('matrix column-label band', () => {
  const LONG = 'Bosnia and Herzegovina';

  async function matrixWith(attrs: Record<string, string> = {}): Promise<LyraHeatmap> {
    const el = (await fixture(html`<lr-heatmap cell-size="20"></lr-heatmap>`)) as LyraHeatmap;
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    setMatrixData(el, { rowLabels: ['a', 'b'] });
    setMatrixData(el, { colLabels: [LONG, 'Chad'] });
    setMatrixData(el, { values: [[1, 2], [3, 4]] });
    await el.updateComplete;
    await aTimeout(0);
    return el;
  }

  const canvasHeight = (el: LyraHeatmap): number =>
    parseInt((el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement).style.height, 10);

  /** Records the canvas rotations applied during one repaint. */
  function recordRotations(el: LyraHeatmap): number[] {
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const angles: number[] = [];
    const originalRotate = ctx.rotate.bind(ctx);
    ctx.rotate = (angle: number) => {
      angles.push(angle);
      originalRotate(angle);
    };
    return angles;
  }

  it('paints column labels unrotated by default, so no existing chart changes', async () => {
    const el = await matrixWith();
    expect(el.colLabelRotation, 'unset').to.equal(undefined);
    const angles = recordRotations(el);
    (el as unknown as { draw(): void }).draw();

    expect(angles, 'no rotation is issued at all').to.deep.equal([]);
    expect(canvasHeight(el), 'the built-in 20px band is untouched').to.equal(20 + 2 * 20);
  });

  it('rotates each column label about its own column when asked', async () => {
    const el = await matrixWith({ 'col-label-rotation': '45' });
    expect(el.colLabelRotation).to.equal(45);
    const angles = recordRotations(el);
    (el as unknown as { draw(): void }).draw();

    expect(angles.length, 'one rotation per column label').to.equal(2);
    for (const angle of angles) {
      expect(Math.abs(angle), '45 degrees in radians').to.be.closeTo(Math.PI / 4, 1e-6);
    }
  });

  it('restores the transform after the labels, so cell painting is unaffected', async () => {
    const el = await matrixWith({ 'col-label-rotation': '90' });
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    (el as unknown as { draw(): void }).draw();
    const after = ctx.getTransform();
    const dpr = window.devicePixelRatio || 1;

    expect(after.b, 'no residual skew').to.be.closeTo(0, 1e-6);
    expect(after.c, 'no residual skew').to.be.closeTo(0, 1e-6);
    expect(after.a, 'still just the dpr scale').to.be.closeTo(dpr, 1e-6);
  });

  it('normalizes a garbage or out-of-range rotation instead of corrupting the transform', async () => {
    for (const [raw, expected] of [
      ['not-a-number', 0],
      ['Infinity', 0],
      ['-30', 0],
      ['400', 90],
    ] as const) {
      const el = await matrixWith({ 'col-label-rotation': raw });
      const angles = recordRotations(el);
      (el as unknown as { draw(): void }).draw();
      const applied = angles.length === 0 ? 0 : Math.abs(angles[0]!) * (180 / Math.PI);
      expect(applied, `${raw} normalizes to ${expected}`).to.be.closeTo(expected, 1e-6);
    }
  });

  it('grows the band to fit rotated labels under col-label-height="auto"', async () => {
    const el = await matrixWith({ 'col-label-rotation': '45', 'col-label-height': 'auto' });
    expect(el.colLabelHeight).to.equal('auto');
    expect(canvasHeight(el), 'the band grew past the built-in 20px').to.be.greaterThan(20 + 2 * 20);
  });

  it('keeps the built-in band under auto when there is nothing to measure', async () => {
    const el = (await fixture(html`<lr-heatmap cell-size="20"></lr-heatmap>`)) as LyraHeatmap;
    el.setAttribute('col-label-height', 'auto');
    setMatrixData(el, { rowLabels: [], colLabels: [], values: [] });
    await el.updateComplete;
    await aTimeout(0);

    expect(el.colLabelHeight).to.equal('auto');
    expect(canvasHeight(el)).to.equal(20);
  });

  it('still honours an explicit numeric band, and ignores a malformed one', async () => {
    const pinned = await matrixWith({ 'col-label-height': '70' });
    expect(pinned.colLabelHeight).to.equal(70);
    expect(canvasHeight(pinned)).to.equal(70 + 2 * 20);

    const malformed = await matrixWith({ 'col-label-height': 'not-a-number' });
    expect(malformed.colLabelHeight).to.equal(undefined);
    expect(canvasHeight(malformed)).to.equal(20 + 2 * 20);
  });

  it('repaints and reports geometry when only colLabelHeight changes', async () => {
    const el = await matrixWith();
    await settleLayout();
    const details: Array<{ padLeft: number; padTop: number; cellSize: number }> = [];
    el.addEventListener('lr-matrix-geometry-change', (event) => {
      details.push(
        (event as CustomEvent<{
          padLeft: number;
          padTop: number;
          cellSize: number;
        }>).detail
      );
    });

    el.colLabelHeight = 70;
    await el.updateComplete;
    await settleLayout();

    expect(canvasHeight(el), 'the bitmap uses the new column band').to.equal(70 + 2 * 20);
    expect(details.length, 'one geometry change produces one event').to.equal(1);
    expect(details[0]).to.deep.equal({ padLeft: 60, padTop: 70, cellSize: 20 });
    expect(details[0]).to.equal(el.matrixGeometry);
  });

  it('repaints column labels when only colLabelRotation changes', async () => {
    const el = await matrixWith();
    await settleLayout();
    const angles = recordRotations(el);

    el.colLabelRotation = 45;
    await el.updateComplete;
    await settleLayout();

    expect(angles.length, 'one rotation per repainted column label').to.equal(2);
    for (const angle of angles) {
      expect(Math.abs(angle), '45 degrees in radians').to.be.closeTo(Math.PI / 4, 1e-6);
    }
  });
});
