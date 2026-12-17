import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-heatmap.js';
import '../../../translations/de/data.js';
import '../../../translations/fr/data.js';
import type { LyraHeatmap } from '../../lr-heatmap.js';
import { setMatrixData, setCalendarData, findPixel, resolveTokenRgb, pixelRgb } from '../../../../test/heatmap-fixtures.js';

describe("coverage: focus-ring fast-path repaint color/overlay branches", () => {
  it('matrix mode: respects scale="sqrt" when computing the repainted cell color', async () => {
    const el = (await fixture(
      html`<lr-heatmap scale="sqrt"></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x", "y"] });
    setMatrixData(el, { values: [[1, 100]] });
    await el.updateComplete; // full draw already happened -> canvasHasContent = true
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    ); // focuses (0,0) via the fast path
    await el.updateComplete;
    const ctx = canvas.getContext("2d")!;
    // sqrtStep(1, 100, 7) === 0 -> exactly the ramp's lo endpoint
    // (--lr-heatmap-scale-lo, resolved at runtime).
    expect(pixelRgb(ctx, 65, 25)).to.deep.equal(
      resolveTokenRgb(el, "--lr-heatmap-scale-lo")
    );
  });

  it("matrix mode: respects colorSteps when computing the repainted cell color", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        .colorSteps=${["#ff0000", "#00ff00", "#0000ff"]}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x", "y"] });
    setMatrixData(el, { values: [[1, 100]] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    const ctx = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    const pixel = ctx.getImageData(
      Math.round(65 * dpr),
      Math.round(25 * dpr),
      1,
      1
    ).data;
    // value 1 is the range's low end -> bucket 0 -> colorSteps[0].
    expect(pixel[0]).to.equal(0xff);
    expect(pixel[1]).to.equal(0x00);
    expect(pixel[2]).to.equal(0x00);
  });

  it("matrix mode: repainting a de-focused cell still strokes its annotation ring", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x", "y"] });
    setMatrixData(el, { values: [[5, 6]] });
    el.annotations = [{ row: 0, col: 0, label: "Peak" }];
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    ); // focuses (0,0)
    await el.updateComplete;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    ); // moves to (0,1), repainting (0,0)
    await el.updateComplete;
    const ctx = canvas.getContext("2d")!;
    // (0,0) is no longer focused, so only its annotation ring should be visible -- painted with
    // --lr-heatmap-annotation-color, resolved at runtime rather than restated as a literal.
    const [ar, ag, ab] = resolveTokenRgb(el, "--lr-heatmap-annotation-color");
    expect(
      findPixel(
        ctx,
        59,
        19,
        24,
        24,
        (r, g, b) => r === ar && g === ag && b === ab
      )
    ).to.equal(true);
  });

  it('calendar mode: respects scale="sqrt" when computing the repainted cell color', async () => {
    const el = (await fixture(
      html`<lr-heatmap
        scale="sqrt"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 1 },
        { date: "2026-03-02", value: 100 },
      ],
    });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    await el.updateComplete;
    const ctx = canvas.getContext("2d")!;
    // sqrtStep(1, 100, 5) === 0 -> exactly the ramp's lo endpoint
    // (--lr-heatmap-scale-lo, resolved at runtime).
    expect(pixelRgb(ctx, 33, 21)).to.deep.equal(
      resolveTokenRgb(el, "--lr-heatmap-scale-lo")
    );
  });

  it("calendar mode: respects colorSteps when computing the repainted cell color", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .colorSteps=${["#ff0000", "#00ff00", "#0000ff"]}
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 1 },
        { date: "2026-03-08", value: 100 },
      ],
    });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    await el.updateComplete;
    const ctx = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    const pixel = ctx.getImageData(
      Math.round(33 * dpr),
      Math.round(21 * dpr),
      1,
      1
    ).data;
    expect(pixel[0]).to.equal(0xff);
    expect(pixel[1]).to.equal(0x00);
    expect(pixel[2]).to.equal(0x00);
  });

  it("calendar mode: repainting a de-focused cell still strokes its annotation and selected rings", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 5 }, // week 0, weekday 0
        { date: "2026-03-02", value: 9 }, // week 0, weekday 1
      ],
    });
    el.annotations = [{ date: "2026-03-01", label: "Launch" }];
    el.selectedCell = { date: "2026-03-01" };
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    ); // focuses weekday 0
    await el.updateComplete;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    ); // moves to weekday 1, repainting weekday 0
    await el.updateComplete;
    const ctx = canvas.getContext("2d")!;
    // weekday 0 is no longer focused; the selected ring (painted with --lr-heatmap-selected-color,
    // resolved at runtime, and stroked after the annotation ring) should be visible.
    const [sr, sg, sb] = resolveTokenRgb(el, "--lr-heatmap-selected-color");
    expect(
      findPixel(
        ctx,
        27,
        15,
        13,
        13,
        (r, g, b) => r === sr && g === sg && b === sb
      )
    ).to.equal(true);
  });
});

describe("coverage: matrix full-draw annotation validity guards", () => {
  it("an annotation missing row/col, or pointing out of range, is skipped without throwing", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[5]] });
    el.annotations = [
      { date: "2026-01-01", label: "Calendar-shaped, ignored in matrix mode" }, // row/col both null
      { row: 99, col: 99, label: "Out of range" }, // valid shape, out of bounds
    ];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("canvas") != null).to.equal(true);
    // Legend filtering only checks `.label`, independent of row/col validity -- both still appear.
    expect(
      el.shadowRoot!.querySelectorAll('[part="legend-annotation"]').length
    ).to.equal(2);
  });
});

describe("coverage: roving focus with no interactive cells at all", () => {
  it("matrix mode: ArrowRight is a no-op when every cell is excluded via cellInteractive", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x", "y"] });
    setMatrixData(el, { values: [[1, 2]] });
    el.cellInteractive = () => false;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const live = el.shadowRoot!.querySelector(
      '[part="live-region"]'
    ) as HTMLElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    expect(live.textContent).to.equal("");
  });

  it("calendar mode: ArrowDown is a no-op when every cell is excluded via cellInteractive", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    el.cellInteractive = () => false;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const live = el.shadowRoot!.querySelector(
      '[part="live-region"]'
    ) as HTMLElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    await el.updateComplete;
    expect(live.textContent).to.equal("");
  });
});

describe("coverage: miscellaneous cell-text/navigation/accessible-cells branches", () => {
  it("matrix mode: hover tooltip shows the localized no-data text for a -1 sentinel cell", async () => {
    const el = (await fixture(
      html`<lr-heatmap cell-size="22"></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[-1]] });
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
    expect(tooltip.textContent?.trim()).to.equal("Row a, Col x: no data");
  });

  it("calendar mode: ArrowLeft/ArrowRight move the focused cell by a whole week", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 5 }, // week 0, weekday 0
        { date: "2026-03-08", value: 9 }, // week 1, weekday 0
      ],
    });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const live = el.shadowRoot!.querySelector(
      '[part="live-region"]'
    ) as HTMLElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    await el.updateComplete;
    expect(live.textContent).to.equal("Mar 1: 5");

    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    expect(live.textContent).to.equal("Mar 8: 9");

    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
    );
    await el.updateComplete;
    expect(live.textContent).to.equal("Mar 1: 5");
  });

  it('calendar mode: accessible-cells marks the selected day (by date) as aria-selected="true"', async () => {
    const el = (await fixture(html`
      <lr-heatmap
        accessible-cells
        .selectedCell=${{ date: "2026-03-01" }}
        .data=${{ kind: "calendar", days: [{ date: "2026-03-01", value: 5 }] }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const cells = [
      ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="cell"]'),
    ];
    const match = cells.find((c) => c.dataset["cellKey"] === "calendar-0-0");
    expect(match != null).to.equal(true);
    expect(match!.getAttribute("aria-selected")).to.equal("true");
    expect(
      cells
        .filter((c) => c !== match)
        .every((c) => c.getAttribute("aria-selected") === "false")
    ).to.equal(true);
  });

  it("accessible-cells: renders zero cells (and no throw) for an empty grid with no focused cell", async () => {
    const el = (await fixture(
      html`<lr-heatmap accessible-cells></lr-heatmap>`
    )) as LyraHeatmap;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="cell"]').length).to.equal(0);
  });

  it("samePos(): treats a stale hoverCell from the previous mode as different from a same-tick new-mode hit test", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[1]] });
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
    expect((el as unknown as { hoverCell: unknown }).hoverCell).to.deep.equal({
      row: 0,
      col: 0,
    });

    // Switch data kind WITHOUT awaiting -- data.kind already reads 'calendar' synchronously, but
    // willUpdate() (which resets hoverCell to null on a kind change) hasn't
    // run yet, since Lit's update is scheduled, not synchronous. A pointermove dispatched right now
    // hit-tests against the NEW mode while hoverCell still holds the OLD mode's MatrixCellPos,
    // forcing samePos() to compare mismatched cell shapes.
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    canvas.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: rect.left + 33,
        clientY: rect.top + 21,
        bubbles: true,
      })
    );
    await el.updateComplete;
    expect((el as unknown as { hoverCell: unknown }).hoverCell).to.equal(null);
    await el.updateComplete;
  });
});

/** Strips Lit's internal marker comments so a legend markup snapshot compares only the nodes,
 *  attributes and text a consumer can actually see, select and style. Removes actual DOM Comment
 *  nodes rather than string-matching `<!--`/`-->`: a real comment node can never be spliced into
 *  a fake one the way naive string removal can (e.g. `<!<!---->!--`), so this is correct by
 *  construction instead of needing to repeat a text pass until it stabilizes. */
function stripLitMarkers(root: Element): string {
  const clone = root.cloneNode(true) as Element;
  const walker = document.createTreeWalker(clone, NodeFilter.SHOW_COMMENT);
  const comments: Comment[] = [];
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    comments.push(node as Comment);
  }
  for (const comment of comments) comment.remove();
  return clone.innerHTML;
}

describe("legendStops", () => {
  /** The exact built-in legend markup for a 3..9 matrix, followed only by the additive empty custom
   * legend slot. Pinned so the `legendStops` branch cannot alter the default scale output. */
  const BASELINE_LEGEND =
    '\n          <span part="legend-lo">3</span>\n' +
    '          <span class="bar"></span>\n' +
    '          <span part="legend-hi">9</span>\n' +
    // The trailing valueLabel caption gained `part="legend-value-label"` so the whole legend row
    // is addressable from outside; every other node here is pinned unchanged.
    '          <span part="legend-value-label">value</span>\n' +
    '          \n' +
    '          <slot name="legend"></slot>\n' +
    "        ";

  it("left unset, preserves the lo/hi gradient markup ahead of the empty custom slot", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[3, 9]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const legend = el.shadowRoot!.querySelector(
      '[part="legend"]'
    ) as HTMLElement;
    expect(el.legendStops).to.equal(undefined);
    expect(stripLitMarkers(legend)).to.equal(BASELINE_LEGEND);
    expect(legend.querySelector('[part="legend-stop"]') == null).to.be.true;
  });

  it("renders one legend-stop per stop, in order and in its own color, instead of the lo/hi gradient", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .legendStops=${[
          { value: 0, color: "rgb(255, 0, 0)" },
          { value: 50, color: "rgb(0, 128, 0)" },
          { value: 100, color: "rgb(0, 0, 255)" },
        ]}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[3, 9]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const legend = el.shadowRoot!.querySelector(
      '[part="legend"]'
    ) as HTMLElement;
    const stops = [...legend.querySelectorAll('[part="legend-stop"]')];
    expect(stops.length).to.equal(3);
    expect(
      stops.map(
        (s) => s.querySelector('[part="legend-stop-label"]')!.textContent
      )
    ).to.deep.equal(["0", "50", "100"]);
    expect(
      stops.map(
        (s) =>
          getComputedStyle(
            s.querySelector('[part="legend-swatch"]') as HTMLElement
          ).backgroundColor
      )
    ).to.deep.equal(["rgb(255, 0, 0)", "rgb(0, 128, 0)", "rgb(0, 0, 255)"]);
    // The stops replace the two-endpoint bar rather than adding to it.
    expect(legend.querySelector('[part="legend-lo"]') == null).to.be.true;
    expect(legend.querySelector('[part="legend-hi"]') == null).to.be.true;
    expect(legend.querySelector(".bar") == null).to.be.true;
  });

  it("labels a stop with the component's own locale-aware numeric formatting unless `label` overrides it", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        locale="de-DE"
        .legendStops=${[
          { value: 1234.5, color: "#ff0000" },
          { value: 2345.6, color: "#00ff00", label: "busiest" },
        ]}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[3, 9]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const labels = [
      ...el.shadowRoot!.querySelectorAll('[part="legend-stop-label"]'),
    ].map((n) => n.textContent);
    expect(labels).to.deep.equal(["1.234,5", "busiest"]);
  });

  it("is presentation only — adding legendStops next to a cellColor callback leaves cell rendering untouched", async () => {
    const cellColor = (_pos: unknown, value: number): string | undefined =>
      value < 0 ? undefined : value > 5 ? "rgb(255, 0, 0)" : "rgb(0, 128, 0)";
    const values = [
      [1, 4, 9],
      [0, 2, 6],
      [-1, 1, 4],
    ];
    const plain = (await fixture(html`
      <lr-heatmap
        cell-size="22"
        .cellColor=${cellColor}
        .data=${{
          kind: "matrix",
          rowLabels: ["a", "b", "c"],
          colLabels: ["x", "y", "z"],
          values: values,
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    const withStops = (await fixture(html`
      <lr-heatmap
        cell-size="22"
        .cellColor=${cellColor}
        .legendStops=${[
          { value: 0, color: "rgb(0, 128, 0)" },
          { value: 9, color: "rgb(255, 0, 0)" },
        ]}
        .data=${{
          kind: "matrix",
          rowLabels: ["a", "b", "c"],
          colLabels: ["x", "y", "z"],
          values: values,
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await plain.updateComplete;
    await withStops.updateComplete;
    const plainCanvas = plain.shadowRoot!.querySelector(
      "canvas"
    ) as HTMLCanvasElement;
    const stopsCanvas = withStops.shadowRoot!.querySelector(
      "canvas"
    ) as HTMLCanvasElement;
    expect(
      withStops.shadowRoot!.querySelectorAll('[part="legend-stop"]').length
    ).to.equal(2);
    expect(stopsCanvas.width).to.equal(plainCanvas.width);
    expect(stopsCanvas.height).to.equal(plainCanvas.height);
    expect(stopsCanvas.toDataURL()).to.equal(plainCanvas.toDataURL());
  });

  it("renders labeled annotations alongside the stops", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .annotations=${[{ row: 0, col: 1, label: "Peak load" }]}
        .legendStops=${[
          { value: 0, color: "rgb(255, 0, 0)" },
          { value: 9, color: "rgb(0, 0, 255)" },
        ]}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[3, 9]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const legend = el.shadowRoot!.querySelector(
      '[part="legend"]'
    ) as HTMLElement;
    expect(legend.querySelectorAll('[part="legend-stop"]').length).to.equal(2);
    const annotations = [
      ...legend.querySelectorAll('[part="legend-annotation"]'),
    ];
    expect(annotations.length).to.equal(1);
    expect(annotations[0]!.textContent).to.contain("Peak load");
  });

  it("stays accessible with legendStops set", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .legendStops=${[
          { value: 0, color: "rgb(255, 0, 0)" },
          { value: 9, color: "rgb(0, 0, 255)" },
        ]}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[3, 9]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it("repaints when legendStops changes on a live element", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[3, 9]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    el.legendStops = [{ value: 0, color: "rgb(255, 0, 0)" }];
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelectorAll('[part="legend-stop"]').length
    ).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="legend-lo"]') == null).to.be
      .true;
  });

  it('skips an unchanged clone-owned legend repaint but detects mutation before reassignment', async () => {
    const source = [
      { value: 0, color: 'rgb(255, 0, 0)', label: 'low' },
      { value: 9, color: 'rgb(0, 0, 255)', label: 'high' },
    ];
    const el = await fixture<LyraHeatmap>(html`
      <lr-heatmap
        .legendStops=${source}
        .data=${{
          kind: 'matrix',
          rowLabels: ['a'],
          colLabels: ['x', 'y'],
          values: [[3, 9]],
        }}
      ></lr-heatmap>
    `);
    await el.updateComplete;
    let requestedDraws = 0;
    (el as unknown as { requestDraw: () => void }).requestDraw = () => {
      requestedDraws += 1;
    };

    el.legendStops = source;
    await el.updateComplete;
    expect(requestedDraws).to.equal(0);

    source[0]!.label = 'changed';
    el.legendStops = source;
    await el.updateComplete;
    expect(requestedDraws).to.equal(1);
    expect(el.legendStops![0]!.label).to.equal('changed');

    source[0]!.label = 'changed again';
    expect(el.legendStops![0]!.label).to.equal('changed');
  });

  it("renders a caption-only stop (no `color`) with its label and no swatch element at all", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .legendStops=${[
          { value: 0, label: "none" },
          { value: 50, color: "rgb(0, 128, 0)" },
          { value: 100, label: "off scale" },
        ]}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[3, 9]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const legend = el.shadowRoot!.querySelector(
      '[part="legend"]'
    ) as HTMLElement;
    const stops = [...legend.querySelectorAll('[part="legend-stop"]')];
    expect(stops.length).to.equal(3);
    // A bare optional type is not enough: styleMap({ background: undefined }) is a legal no-op
    // that would still leave the 0.6rem swatch box in the row. The element must be absent.
    expect(
      stops.map((s) => !!s.querySelector('[part="legend-swatch"]'))
    ).to.deep.equal([false, true, false]);
    expect(legend.querySelectorAll('[part="legend-swatch"]').length).to.equal(
      1
    );
    expect(
      stops.map(
        (s) => s.querySelector('[part="legend-stop-label"]')!.textContent
      )
    ).to.deep.equal(["none", "50", "off scale"]);
    expect(
      getComputedStyle(
        stops[1]!.querySelector('[part="legend-swatch"]') as HTMLElement
      ).backgroundColor
    ).to.equal("rgb(0, 128, 0)");
  });

  it("treats an empty-string color as caption-only instead of painting a transparent swatch box", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .legendStops=${[{ value: 0, color: "", label: "none" }]}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[3, 9]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelectorAll('[part="legend-swatch"]').length
    ).to.equal(0);
    expect(
      el.shadowRoot!.querySelector('[part="legend-stop-label"]')!.textContent
    ).to.equal("none");
  });

  it("caption-only stops fall back to the same locale-aware numeric label as colored ones", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        locale="de-DE"
        .legendStops=${[{ value: 1234.5 }]}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[3, 9]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="legend-stop-label"]')!.textContent
    ).to.equal("1.234,5");
    expect(
      el.shadowRoot!.querySelectorAll('[part="legend-swatch"]').length
    ).to.equal(0);
  });

  it("stays accessible with a caption-only legend stop", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .legendStops=${[
          { value: 0, label: "none" },
          { value: 9, color: "rgb(0, 0, 255)" },
        ]}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[3, 9]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('exposes the trailing value label as [part="legend-value-label"] in both legend branches', async () => {
    const gradient = (await fixture(html`
      <lr-heatmap
        value-label="events"
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[3, 9]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await gradient.updateComplete;
    expect(
      gradient.shadowRoot!.querySelector('[part="legend-value-label"]')!
        .textContent
    ).to.equal("events");

    const withStops = (await fixture(html`
      <lr-heatmap
        value-label="events"
        .legendStops=${[{ value: 0, label: "none" }]}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[3, 9]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await withStops.updateComplete;
    expect(
      withStops.shadowRoot!.querySelector('[part="legend-value-label"]')!
        .textContent
    ).to.equal("events");
  });
});

describe("maxCellSize / minCellSize (fit-to-width clamps)", () => {
  /** Four Sundays -> weekCount 4, so the calendar grid is wide enough for the cap to bite. */
  const FOUR_WEEKS = [
    { date: "2026-03-01", value: 1 },
    { date: "2026-03-08", value: 2 },
    { date: "2026-03-15", value: 3 },
    { date: "2026-03-22", value: 4 },
  ];

  it("calendar mode: max-cell-size caps the fit-to-width cell size, leaving the host remainder unfilled", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        fit-to-width
        max-cell-size="26"
        style="inline-size: 320px"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: FOUR_WEEKS });
    await el.updateComplete;
    expect(el.maxCellSize).to.equal(26);
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    // Uncapped this would fill the host exactly (320). Capped: CAL_PAD_LEFT(28) + 4 * (26 + CAL_GAP(2)) = 140.
    expect(parseInt(canvas.style.width, 10)).to.equal(140);
  });

  it("matrix mode: max-cell-size caps the fit-to-width cell size", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        fit-to-width
        max-cell-size="26"
        style="inline-size: 320px"
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x", "y", "z", "w"] });
    setMatrixData(el, { values: [[1, 2, 3, 4]] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    // Uncapped this would fill the host exactly (320). Capped: PAD_LEFT(60) + 4 * 26 = 164.
    expect(parseInt(canvas.style.width, 10)).to.equal(164);
  });

  it("calendar mode: min-cell-size raises the floor above the built-in 4px", async () => {
    const narrow = (await fixture(
      html`<lr-heatmap
        fit-to-width
        style="inline-size: 60px"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(narrow, { days: FOUR_WEEKS });
    await narrow.updateComplete;
    // (60 - 28) / 4 - 2 = 6 -> above the built-in 4px floor, so nothing is clamped yet.
    expect(
      parseInt(
        (narrow.shadowRoot!.querySelector("canvas") as HTMLCanvasElement).style
          .width,
        10
      )
    ).to.equal(60);

    const floored = (await fixture(
      html`<lr-heatmap
        fit-to-width
        min-cell-size="16"
        style="inline-size: 60px"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(floored, { days: FOUR_WEEKS });
    await floored.updateComplete;
    expect(floored.minCellSize).to.equal(16);
    // 28 + 4 * (16 + 2) = 100.
    expect(
      parseInt(
        (floored.shadowRoot!.querySelector("canvas") as HTMLCanvasElement).style
          .width,
        10
      )
    ).to.equal(100);
  });

  it("matrix mode: min-cell-size raises the floor above the built-in 4px", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        fit-to-width
        min-cell-size="18"
        style="inline-size: 100px"
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["v", "w", "x", "y", "z"] });
    setMatrixData(el, { values: [[1, 2, 3, 4, 5]] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    // (100 - 60) / 5 = 8 raw, floored to 18: PAD_LEFT(60) + 5 * 18 = 150.
    expect(parseInt(canvas.style.width, 10)).to.equal(150);
  });

  it("leaves both modes byte-identical when neither clamp is set", async () => {
    const calendar = (await fixture(
      html`<lr-heatmap
        fit-to-width
        style="inline-size: 320px"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(calendar, { days: FOUR_WEEKS });
    await calendar.updateComplete;
    expect(calendar.maxCellSize).to.equal(undefined);
    expect(calendar.minCellSize).to.equal(undefined);
    expect(
      parseInt(
        (calendar.shadowRoot!.querySelector("canvas") as HTMLCanvasElement)
          .style.width,
        10
      )
    ).to.equal(320);

    const matrix = (await fixture(
      html`<lr-heatmap fit-to-width style="inline-size: 320px"></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(matrix, { rowLabels: ["a"] });
    setMatrixData(matrix, { colLabels: ["x", "y", "z", "w"] });
    setMatrixData(matrix, { values: [[1, 2, 3, 4]] });
    await matrix.updateComplete;
    expect(
      parseInt(
        (matrix.shadowRoot!.querySelector("canvas") as HTMLCanvasElement).style
          .width,
        10
      )
    ).to.equal(320);
  });

  it("ignores both clamps while fit-to-width is unset", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        cell-size="20"
        max-cell-size="8"
        min-cell-size="40"
        style="inline-size: 320px"
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x", "y", "z", "w"] });
    setMatrixData(el, { values: [[1, 2, 3, 4]] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    // The explicit cell-size still wins outright: 60 + 4 * 20 = 140.
    expect(parseInt(canvas.style.width, 10)).to.equal(140);
  });

  it("repaints the canvas when max-cell-size or min-cell-size changes on a live element", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        fit-to-width
        style="inline-size: 320px"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: FOUR_WEEKS });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    expect(parseInt(canvas.style.width, 10)).to.equal(320);

    el.maxCellSize = 26;
    await el.updateComplete;
    expect(parseInt(canvas.style.width, 10)).to.equal(140);

    el.maxCellSize = undefined;
    el.minCellSize = 100;
    await el.updateComplete;
    // 28 + 4 * (100 + 2) = 436.
    expect(parseInt(canvas.style.width, 10)).to.equal(436);
  });

  it("lets the ceiling win when it is set below the floor, matching finiteRange's own precedence", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        fit-to-width
        max-cell-size="10"
        min-cell-size="30"
        style="inline-size: 320px"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: FOUR_WEEKS });
    await el.updateComplete;
    // 28 + 4 * (10 + 2) = 76.
    expect(
      parseInt(
        (el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement).style
          .width,
        10
      )
    ).to.equal(76);
  });

  it("treats a non-finite clamp as unset instead of producing NaN canvas geometry", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        fit-to-width
        max-cell-size="not-a-number"
        min-cell-size=""
        style="inline-size: 320px"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: FOUR_WEEKS });
    await el.updateComplete;
    expect(el.maxCellSize).to.equal(undefined);
    expect(el.minCellSize).to.equal(undefined);
    expect(
      parseInt(
        (el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement).style
          .width,
        10
      )
    ).to.equal(320);
  });

  it("never lets min-cell-size drop the effective floor below the built-in 4px safety minimum", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        fit-to-width
        min-cell-size="0"
        style="inline-size: 40px"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: FOUR_WEEKS });
    await el.updateComplete;
    expect(el.minCellSize).to.equal(4);
    // (40 - 28) / 4 - 2 = 1 -> still clamped up to the built-in 4: 28 + 4 * (4 + 2) = 52.
    expect(
      parseInt(
        (el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement).style
          .width,
        10
      )
    ).to.equal(52);
  });

  it("stays accessible with both clamps applied", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        fit-to-width
        max-cell-size="26"
        min-cell-size="12"
        style="inline-size: 320px"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: FOUR_WEEKS });
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});
