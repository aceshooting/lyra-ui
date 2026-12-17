import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-heatmap.js';
import '../../../translations/de/data.js';
import '../../../translations/fr/data.js';
import type { LyraHeatmap } from '../../lr-heatmap.js';
import {
  MAX_BUCKET_COUNT,
  MAX_ACCESSIBLE_HEATMAP_CELLS,
  MAX_HEATMAP_DECORATIONS,
  hexToRgb,
  normalizeBucketCount,
  resolveRgb,
} from '../../lr-heatmap.js';
import { setMatrixData, setCalendarData, findPixel, resolveTokenRgb, pixelRgb } from '../../../../test/heatmap-fixtures.js';

describe("v9 canonical heatmap data and bounded projections", () => {
  it("exposes only the discriminated data model, with no legacy mode/collection members", async () => {
    type LegacyMember = Extract<
      | "mode"
      | "rowLabels"
      | "colLabels"
      | "values"
      | "days"
      | "columnX"
      | "rowY"
      | "firstDayOfWeek"
      | "weekdayLabelText"
      | "monthLabelText",
      keyof LyraHeatmap
    >;
    const noLegacyTypeMembers: LegacyMember extends never ? true : false = true;
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap></lr-heatmap>`);

    expect(noLegacyTypeMembers).to.equal(true);
    expect(el.data).to.deep.equal({
      kind: "matrix",
      rowLabels: [],
      colLabels: [],
      values: [],
    });
    for (const member of [
      "mode",
      "rowLabels",
      "colLabels",
      "values",
      "days",
      "columnX",
      "rowY",
      "firstDayOfWeek",
      "weekdayLabelText",
      "monthLabelText",
    ]) {
      expect(member in el, member).to.equal(false);
    }
  });

  it('treats a supplied "value" caption literally and restores localization only when unset', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap></lr-heatmap>`);
    el.strings = { heatmapValueLabel: "Localized value" };
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="legend-value-label"]')!.textContent
    ).to.equal("Localized value");

    el.valueLabel = "value";
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="legend-value-label"]')!.textContent
    ).to.equal("value");

    el.valueLabel = undefined;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="legend-value-label"]')!.textContent
    ).to.equal("Localized value");
  });

  it("restores the live contextual cell-size default after attribute removal and a data-kind switch", async () => {
    const el = await fixture<LyraHeatmap>(html`
      <lr-heatmap
        cell-size="20"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>
    `);
    expect(el.cellSize).to.equal(20);
    el.removeAttribute("cell-size");
    await el.updateComplete;
    expect(el.cellSize).to.equal(11);

    el.data = { kind: "matrix", rowLabels: [], colLabels: [], values: [] };
    await el.updateComplete;
    expect(el.cellSize).to.equal(22);
  });

  it("derives range, count and paint semantics only from the bounded visible matrix rectangle", async () => {
    const el = await fixture<LyraHeatmap>(html`
      <lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["visible"],
          colLabels: ["visible"],
          values: [[1, 10_000], [20_000]],
        }}
      ></lr-heatmap>
    `);
    expect(
      el.shadowRoot!.querySelector('[part="legend-lo"]')!.textContent
    ).to.equal("1");
    expect(
      el.shadowRoot!.querySelector('[part="legend-hi"]')!.textContent
    ).to.equal("1");
    expect(el.getAttribute("aria-label")).to.not.contain("10,000");
    expect(el.shadowRoot!.querySelector("canvas")!.style.width).to.equal(
      "82px"
    );
  });

  it("uses the first valid calendar identity for count, range, selection and events", async () => {
    const el = await fixture<LyraHeatmap>(html`
      <lr-heatmap
        .data=${{
          kind: "calendar",
          days: [
            { date: "2026-03-01", value: 1 },
            { date: "2026-03-01", value: 9 },
          ],
        }}
      ></lr-heatmap>
    `);
    expect(el.getAttribute("aria-label")).to.contain("1");
    expect(
      el.shadowRoot!.querySelector('[part="legend-lo"]')!.textContent
    ).to.equal("1");
    const event = new Promise<CustomEvent>((resolve) =>
      el.addEventListener(
        "lr-cell-activate",
        (value) => resolve(value as CustomEvent),
        { once: true }
      )
    );
    const canvas = el.shadowRoot!.querySelector("canvas")!;
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new MouseEvent("click", {
        bubbles: true,
        clientX: rect.left + 30,
        clientY: rect.top + 18,
      })
    );
    expect((await event).detail).to.deep.equal({
      date: "2026-03-01",
      value: 1,
    });
  });

  it("falls back from non-finite, throwing, overlapping and non-monotonic coordinate callbacks", async () => {
    const values = [Number.NaN, Number.POSITIVE_INFINITY, 2, 1];
    const el = await fixture<LyraHeatmap>(html`
      <lr-heatmap
        .data=${{
          kind: "calendar",
          days: [
            { date: "2026-03-01", value: 1 },
            { date: "2026-03-08", value: 2 },
          ],
          columnX: (index: number) => {
            if (index === 2) throw new Error("host callback");
            return values[index] ?? Number.NaN;
          },
          rowY: (index: number) =>
            index === 1 ? Number.NEGATIVE_INFINITY : 16 - index,
        }}
      ></lr-heatmap>
    `);
    const canvas = el.shadowRoot!.querySelector("canvas")!;
    expect(Number.parseFloat(canvas.style.width)).to.be.greaterThan(0);
    expect(Number.parseFloat(canvas.style.height)).to.be.greaterThan(0);
    expect(Number.isFinite(canvas.width)).to.equal(true);
    expect(Number.isFinite(canvas.height)).to.equal(true);
  });

  it("virtualizes dense accessible cells while preserving full grid dimensions and keyboard reachability", async () => {
    const labels = Array.from({ length: 80 }, (_, index) => String(index));
    const el = await fixture<LyraHeatmap>(html`
      <lr-heatmap
        accessible-cells
        .data=${{
          kind: "matrix",
          rowLabels: labels,
          colLabels: labels,
          values: Array.from({ length: 80 }, () =>
            Array.from({ length: 80 }, () => 1)
          ),
        }}
      ></lr-heatmap>
    `);
    const grid = el.shadowRoot!.querySelector('[part="cells"]')!;
    expect(grid.getAttribute("aria-rowcount")).to.equal("80");
    expect(grid.getAttribute("aria-colcount")).to.equal("80");
    expect(el.shadowRoot!.querySelectorAll('[part="cell"]')).to.have.lengthOf(
      MAX_ACCESSIBLE_HEATMAP_CELLS
    );

    let current = el.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part="cell"][tabindex="0"]'
    )!;
    current.focus();
    for (let index = 1; index < 80; index++) {
      current.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
      );
      await el.updateComplete;
      current = el.shadowRoot!.querySelector<HTMLButtonElement>(
        '[part="cell"][tabindex="0"]'
      )!;
    }
    expect(current.dataset["cellKey"]).to.equal("matrix-0-79");
    expect(el.shadowRoot!.querySelectorAll('[part="cell"]')).to.have.lengthOf(
      MAX_ACCESSIBLE_HEATMAP_CELLS
    );
  });

  it("caps the palette projection and discloses the bounded result", async () => {
    const entries = Array.from(
      { length: MAX_HEATMAP_DECORATIONS + 1 },
      (_, index) => index
    );
    const el = await fixture<LyraHeatmap>(html`
      <lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["r"],
          colLabels: ["c"],
          values: [[1]],
        }}
        .strings=${{
          heatmapDecorationLimit:
            "Only the first {count} heatmap decorations are shown.",
        }}
        .colorSteps=${entries.map((index) => (index % 2 ? "#000" : "#fff"))}
      ></lr-heatmap>
    `);
    expect(
      (el as unknown as { cachedColorSteps: readonly string[] })
        .cachedColorSteps
    ).to.have.lengthOf(MAX_HEATMAP_DECORATIONS);
    expect(
      el
        .shadowRoot!.querySelector('[part="base"]')!
        .getAttribute("data-projection-truncated")
    ).to.equal("true");
    expect(
      el.shadowRoot!.querySelector('[part="projection-limit"]')!.textContent
    ).to.contain(String(MAX_HEATMAP_DECORATIONS));
  });

  it("caps the legend projection and discloses the bounded result", async () => {
    const entries = Array.from(
      { length: MAX_HEATMAP_DECORATIONS + 1 },
      (_, index) => index
    );
    const el = await fixture<LyraHeatmap>(html`
      <lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["r"],
          colLabels: ["c"],
          values: [[1]],
        }}
        .strings=${{
          heatmapDecorationLimit:
            "Only the first {count} heatmap decorations are shown.",
        }}
        .legendStops=${entries.map((value) => ({
          value,
          label: String(value),
        }))}
      ></lr-heatmap>
    `);
    expect(
      el.shadowRoot!.querySelectorAll('[part="legend-stop"]')
    ).to.have.lengthOf(MAX_HEATMAP_DECORATIONS);
    expect(
      el
        .shadowRoot!.querySelector('[part="base"]')!
        .getAttribute("data-projection-truncated")
    ).to.equal("true");
    expect(
      el.shadowRoot!.querySelector('[part="projection-limit"]')!.textContent
    ).to.contain(String(MAX_HEATMAP_DECORATIONS));
  });

  it("caps the annotation projection and discloses the bounded result", async () => {
    const entries = Array.from(
      { length: MAX_HEATMAP_DECORATIONS + 1 },
      (_, index) => index
    );
    const el = await fixture<LyraHeatmap>(html`
      <lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["r"],
          colLabels: ["c"],
          values: [[1]],
        }}
        .strings=${{
          heatmapDecorationLimit:
            "Only the first {count} heatmap decorations are shown.",
        }}
        .annotations=${entries.map((value) => ({
          row: 0,
          col: 0,
          label: String(value),
        }))}
      ></lr-heatmap>
    `);
    expect(
      el.shadowRoot!.querySelectorAll('[part="legend-annotation"]')
    ).to.have.lengthOf(MAX_HEATMAP_DECORATIONS);
    expect(
      el
        .shadowRoot!.querySelector('[part="base"]')!
        .getAttribute("data-projection-truncated")
    ).to.equal("true");
    expect(
      el.shadowRoot!.querySelector('[part="projection-limit"]')!.textContent
    ).to.contain(String(MAX_HEATMAP_DECORATIONS));
  });

  it("bounds a century-wide sparse calendar before canvas and accessible-position amplification", async () => {
    const el = await fixture<LyraHeatmap>(html`
      <lr-heatmap
        accessible-cells
        .strings=${{
          heatmapProjectionLimit:
            "Only the first {count} heatmap cells are shown.",
        }}
        .data=${{
          kind: "calendar",
          days: [
            { date: "1970-01-01", value: 1 },
            { date: "2070-01-01", value: 2 },
          ],
        }}
      ></lr-heatmap>
    `);
    const canvas = el.shadowRoot!.querySelector("canvas")!;
    expect(Number.parseFloat(canvas.style.width)).to.be.lessThan(30_000);
    expect(el.shadowRoot!.querySelectorAll('[part="cell"]')).to.have.lengthOf(
      MAX_ACCESSIBLE_HEATMAP_CELLS
    );
    expect(el.shadowRoot!.querySelector('[part="projection-limit"]')).to.exist;
    expect(el.getAttribute("aria-label")).to.contain("Only the first");
  });

  it("keeps annotation, selection and focus perceptible through independent canvas channels", async () => {
    const el = await fixture<LyraHeatmap>(html`
      <lr-heatmap
        cell-size="22"
        style="--lr-heatmap-annotation-color: rgb(255, 0, 0); --lr-heatmap-selected-color: rgb(0, 255, 0); --lr-heatmap-focus-ring-color: rgb(0, 0, 255)"
        .data=${{
          kind: "matrix",
          rowLabels: ["r"],
          colLabels: ["c"],
          values: [[1]],
        }}
        .annotations=${[{ row: 0, col: 0 }]}
        .selectedCell=${{ row: 0, col: 0 }}
      ></lr-heatmap>
    `);
    const canvas = el.shadowRoot!.querySelector("canvas")!;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    const ctx = canvas.getContext("2d")!;
    expect(
      findPixel(ctx, 59, 19, 24, 24, (r, g, b) => r > 200 && g < 80 && b < 80)
    ).to.equal(true);
    expect(
      findPixel(ctx, 62, 22, 18, 18, (r, g, b) => g > 200 && r < 80 && b < 80)
    ).to.equal(true);
    expect(
      findPixel(ctx, 65, 25, 12, 12, (r, g, b) => b > 150 && r < 120 && g < 120)
    ).to.equal(true);
  });
});

describe("label and description", () => {
  const data = { kind: "matrix" as const, rowLabels: ["a", "b"], colLabels: ["x", "y"], values: [[1, 2], [3, 4]] };
  const describedText = (el: LyraHeatmap, control: Element): string =>
    (control.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean)
      .map((id) => el.shadowRoot!.getElementById(id)?.textContent?.trim() ?? "").join(" ");

  it("names the chart from label and moves the generated summary into the description", async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap .data=${data}></lr-heatmap>`);
    const summary = el.getAttribute("aria-label")!;
    el.label = "Traffic by hour";
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector('canvas[part="canvas"]')!;
    expect(el.getAttribute("aria-label")).to.equal("Traffic by hour");
    expect(canvas.getAttribute("aria-label")).to.equal("Traffic by hour");
    expect(describedText(el, canvas)).to.equal(summary);
    el.description = "Requests per hour, last week";
    await el.updateComplete;
    expect(describedText(el, canvas)).to.equal("Requests per hour, last week");
    el.accessibleCells = true;
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="cells"]')!;
    expect(grid.getAttribute("aria-label")).to.equal("Traffic by hour");
    expect(describedText(el, grid)).to.equal("Requests per hour, last week");
  });

  it("lets a host aria-label win and falls back to the summary for a blank label", async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap label="   " .data=${data}></lr-heatmap>`);
    const canvas = el.shadowRoot!.querySelector('canvas[part="canvas"]')!;
    expect(el.getAttribute("aria-label")).to.match(/2/);
    expect(canvas.getAttribute("aria-label")).to.equal(el.getAttribute("aria-label"));
    expect(describedText(el, canvas)).to.equal("");
    el.setAttribute("aria-label", "Host name");
    el.label = "Ignored";
    await el.updateComplete;
    expect(el.getAttribute("aria-label")).to.equal("Host name");
    expect(canvas.getAttribute("aria-label")).to.equal("Host name");
  });
});

describe("bucket-count", () => {
  it("defaults to 5", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    expect(el.bucketCount).to.equal(5);
  });

  it("normalizes every numeric shape to a bounded finite integer", () => {
    expect(normalizeBucketCount(Number.NaN)).to.equal(5);
    expect(normalizeBucketCount(Number.POSITIVE_INFINITY)).to.equal(5);
    expect(normalizeBucketCount(Number.NEGATIVE_INFINITY)).to.equal(5);
    expect(normalizeBucketCount(-100)).to.equal(2);
    expect(normalizeBucketCount(1)).to.equal(2);
    expect(normalizeBucketCount(4.9)).to.equal(4);
    expect(normalizeBucketCount(Number.MAX_VALUE)).to.equal(MAX_BUCKET_COUNT);
  });

  it("normalizes invalid and out-of-range bucket-count attributes before exposing the property", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        bucket-count="${MAX_BUCKET_COUNT + 1}"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    expect(el.bucketCount).to.equal(MAX_BUCKET_COUNT);

    el.setAttribute("bucket-count", "not-a-number");
    await el.updateComplete;
    expect(el.bucketCount).to.equal(5);

    el.setAttribute("bucket-count", "-10");
    await el.updateComplete;
    expect(el.bucketCount).to.equal(2);

    el.setAttribute("bucket-count", "4.9");
    await el.updateComplete;
    expect(el.bucketCount).to.equal(4);
  });

  it("normalizes direct bucketCount assignments before drawing", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;

    el.bucketCount = MAX_BUCKET_COUNT + 1;
    await el.updateComplete;
    expect(el.bucketCount).to.equal(MAX_BUCKET_COUNT);

    el.bucketCount = Number.NaN;
    await el.updateComplete;
    expect(el.bucketCount).to.equal(5);

    el.bucketCount = -10;
    await el.updateComplete;
    expect(el.bucketCount).to.equal(2);

    el.bucketCount = 4.9;
    await el.updateComplete;
    expect(el.bucketCount).to.equal(4);
  });

  it("calendar mode: a non-numeric bucket-count falls back to the default instead of leaving every cell whatever fillStyle the canvas last had", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        bucket-count="abc"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    expect(el.bucketCount).to.equal(5);
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 1 }, // Sunday, week 0, weekday 0
        { date: "2026-03-02", value: 9 }, // Monday, week 0, weekday 1 (max value)
      ],
    });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    // The max-value cell should land in the last of the fallback 5 buckets,
    // i.e. exactly the ramp's hi endpoint (--lr-heatmap-scale-hi, resolved at
    // runtime), not the canvas default black that an unresolved bucket count
    // would silently leave behind.
    const hi = resolveTokenRgb(el, "--lr-heatmap-scale-hi");
    expect(hi).to.not.deep.equal([0, 0, 0]); // the black this test exists to rule out
    expect(pixelRgb(ctx, 32, 33)).to.deep.equal(hi);
  });

  it("calendar mode: a fractional bucket-count is floored instead of producing an out-of-range ramp index", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        bucket-count="4.5"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 1 },
        { date: "2026-03-02", value: 9 }, // max value
      ],
    });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    // With bucketCount floored to 4, the max-value cell lands in the last
    // bucket (index 3), i.e. exactly the ramp's hi endpoint.
    expect(pixelRgb(ctx, 32, 33)).to.deep.equal(
      resolveTokenRgb(el, "--lr-heatmap-scale-hi")
    );
  });
});

describe("per-update-cycle caching (perf)", () => {
  it("does not recompute the value range on a hover-only update that never touches values/days/mode", async () => {
    const el = (await fixture(
      html`<lr-heatmap cell-size="22"></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[5]] });
    await el.updateComplete;

    let calls = 0;
    const instrumented = el as unknown as {
      computeValueRange: () => [number, number] | null;
    };
    const original = instrumented.computeValueRange.bind(el);
    instrumented.computeValueRange = () => {
      calls++;
      return original();
    };

    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    // PAD_LEFT=60, PAD_TOP=20, cellSize=22 — lands inside cell (0, 0).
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
    expect(tooltip.hidden).to.equal(false); // sanity: the hover actually landed on the cell and updated state

    expect(calls).to.equal(0);
  });

  it("does recompute the value range once values actually change", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[5]] });
    await el.updateComplete;

    let calls = 0;
    const instrumented = el as unknown as {
      computeValueRange: () => [number, number] | null;
    };
    const original = instrumented.computeValueRange.bind(el);
    instrumented.computeValueRange = () => {
      calls++;
      return original();
    };

    setMatrixData(el, { values: [[9]] });
    await el.updateComplete;
    expect(calls).to.equal(1);
  });

  it("caches the calendar grid layout and does not rebuild it on a hover-only update", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    await el.updateComplete;
    const cached = (el as unknown as { cachedCalendarGrid: unknown })
      .cachedCalendarGrid;
    expect(cached).to.exist;

    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    // CAL_PAD_LEFT=28, CAL_LABEL_H=16, CAL_CELL=11 — lands inside week 0, weekday 0
    // (the single day in `days`), so this genuinely triggers a hoverCell update.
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
    expect(tooltip.hidden).to.equal(false); // sanity: the hover actually landed on the cell and updated state

    const after = (el as unknown as { cachedCalendarGrid: unknown })
      .cachedCalendarGrid;
    // Same reference: a hover-only update (days unchanged) must not rebuild it.
    expect(after === cached).to.equal(true);
  });

  it("rebuilds the cached calendar grid once `days` actually changes", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    await el.updateComplete;
    const before = (el as unknown as { cachedCalendarGrid: unknown })
      .cachedCalendarGrid;

    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 5 },
        { date: "2026-03-08", value: 9 },
      ],
    });
    await el.updateComplete;
    const after = (el as unknown as { cachedCalendarGrid: unknown })
      .cachedCalendarGrid;
    expect(after).to.not.equal(before);
  });
});

describe("hexToRgb", () => {
  it("parses 3- and 6-digit hex strings as fully opaque", () => {
    expect(hexToRgb("#fff")).to.deep.equal([255, 255, 255, 1]);
    expect(hexToRgb("#0969da")).to.deep.equal([9, 105, 218, 1]);
    expect(hexToRgb("0969da")).to.deep.equal([9, 105, 218, 1]);
  });

  it("parses 4- and 8-digit hex-with-alpha strings", () => {
    expect(hexToRgb("#0f08")).to.deep.equal([0, 255, 0, 136 / 255]);
    expect(hexToRgb("#0969da80")).to.deep.equal([9, 105, 218, 0x80 / 255]);
    expect(hexToRgb("#0969daff")).to.deep.equal([9, 105, 218, 1]);
  });

  it("returns null (not a NaN-derived value) for a non-hex string", () => {
    expect(hexToRgb("not-a-color")).to.equal(null);
    expect(hexToRgb("rgb(9, 105, 218)")).to.equal(null);
  });
});

describe("resolveRgb", () => {
  it("resolves hex colors directly as fully opaque", () => {
    expect(resolveRgb("#0969da", "#000000")).to.deep.equal([9, 105, 218, 1]);
  });

  it("resolves non-hex CSS color syntax (rgb, hsl, named) via canvas normalization", () => {
    expect(resolveRgb("rgb(9, 105, 218)", "#000000")).to.deep.equal([
      9, 105, 218, 1,
    ]);
    expect(resolveRgb("hsl(0, 100%, 50%)", "#000000")).to.deep.equal([
      255, 0, 0, 1,
    ]);
    expect(resolveRgb("red", "#000000")).to.deep.equal([255, 0, 0, 1]);
  });

  it("resolves color-mix()/oklch()/lab()/color(display-p3) values instead of silently falling back to the default ramp", () => {
    const originalWarn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => warnings.push(args);
    try {
      // Chromium normalizes each of these through its 2D canvas fillStyle
      // read-back to the `color(srgb r g b [/ a])` form (values in [0, 1]),
      // which neither the hex nor rgb()/rgba() parser recognizes -- the
      // reported bug was that this silently degraded to the fallback with
      // no warning rather than resolving the actual mixed/converted color.
      const mixed = resolveRgb(
        "color-mix(in srgb, #34d399 20%, #141a25)",
        "#cde2fb"
      );
      expect(mixed).to.not.deep.equal(hexToRgb("#cde2fb"));

      const oklch = resolveRgb("oklch(70% 0.15 160)", "#cde2fb");
      expect(oklch).to.not.deep.equal(hexToRgb("#cde2fb"));

      const lab = resolveRgb("lab(50% 40 59.5)", "#cde2fb");
      expect(lab).to.not.deep.equal(hexToRgb("#cde2fb"));

      const displayP3 = resolveRgb("color(display-p3 0.2 0.6 0.4)", "#cde2fb");
      expect(displayP3).to.not.deep.equal(hexToRgb("#cde2fb"));
    } finally {
      console.warn = originalWarn;
    }
    // None of these are genuinely invalid, so the silent-fallback warning
    // must never fire for them.
    expect(warnings).to.have.length(0);
  });

  it("round-trips a translucent color-mix()/oklch() alpha channel instead of resolving to opaque", () => {
    const [, , , mixedAlpha] = resolveRgb(
      "color-mix(in srgb, rgb(52 211 153 / 0.4) 100%, transparent)",
      "#000000"
    );
    expect(mixedAlpha).to.be.closeTo(0.4, 0.05);

    const [, , , oklchAlpha] = resolveRgb(
      "oklch(70% 0.15 160 / 0.5)",
      "#000000"
    );
    expect(oklchAlpha).to.be.closeTo(0.5, 0.05);
  });

  it("preserves a translucent rgba()/hsla() alpha channel instead of silently resolving to opaque (gap #65)", () => {
    // The exact alpha may be quantized to 8 bits by the browser's canvas
    // fillStyle serializer (e.g. Chromium: .028 -> 7/255 ~= 0.027), so this
    // asserts it's nowhere near the fully-opaque `1` a dropped-alpha bug
    // would silently produce, rather than pinning an exact float.
    const [r, g, b, a] = resolveRgb("rgba(255, 255, 255, .028)", "#000000");
    expect([r, g, b]).to.deep.equal([255, 255, 255]);
    expect(a).to.be.closeTo(0.028, 0.01);

    const rgbaDirect = resolveRgb("rgba(9, 105, 218, 0.5)", "#000000");
    expect(rgbaDirect).to.deep.equal([9, 105, 218, 0.5]);
  });

  it("falls back to the given fallback (not black) for an unparsable color string", () => {
    const originalWarn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => warnings.push(args);
    try {
      expect(resolveRgb("not-a-real-color", "#123456")).to.deep.equal([
        0x12, 0x34, 0x56, 1,
      ]);
    } finally {
      console.warn = originalWarn;
    }
    expect(warnings).to.have.length(1);
    expect(warnings.flat().join(" ")).to.contain("not-a-real-color");
  });

  // Regression guard for the no-canvas-context diagnostic added alongside this (exercised, with the
  // context forced to null, in the dedicated heatmap-no-canvas.test.ts -- see the comment there for
  // why it cannot live in this file). In a normal environment the context resolves, so that branch
  // must stay completely silent and every color must still resolve to its real value rather than to
  // the fallback -- i.e. adding the diagnostic changed nothing for real consumers.
  it("stays silent and resolves real colors when a 2D canvas context IS available", () => {
    const originalWarn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => warnings.push(args);
    try {
      // Each of these round-trips through the canvas parser to a real value, not the fallback.
      expect(resolveRgb("rgb(9, 105, 218)", "#123456")).to.deep.equal([
        9, 105, 218, 1,
      ]);
      expect(resolveRgb("hsl(0, 100%, 50%)", "#123456")).to.deep.equal([
        255, 0, 0, 1,
      ]);
      expect(resolveRgb("red", "#123456")).to.deep.equal([255, 0, 0, 1]);
      expect(resolveRgb("#0969da", "#123456")).to.deep.equal([9, 105, 218, 1]);
    } finally {
      console.warn = originalWarn;
    }
    expect(warnings).to.have.length(0);
  });
});
