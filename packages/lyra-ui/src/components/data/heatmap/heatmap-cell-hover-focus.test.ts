import { sinkTexts } from '../../../../test/announcements.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-heatmap.js';
import '../../../translations/de/data.js';
import '../../../translations/fr/data.js';
import type { LyraHeatmap } from '../../lr-heatmap.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { setMatrixData, setCalendarData, calendarData, resolveTokenRgb, pixelRgb } from '../../../../test/heatmap-fixtures.js';

function effectiveFirstDayOfWeek(el: LyraHeatmap): number {
  return (el as unknown as { normalizedFirstDayOfWeek: number })
    .normalizedFirstDayOfWeek;
}

function sinkElement(doc: Document = document): HTMLElement | null {
  return doc.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  );
}

describe("per-cell hover/focus/click + accessible values", () => {
  it("makes the canvas keyboard-focusable", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    expect(canvas.tabIndex).to.equal(0);
    expect(canvas.getAttribute("role")).to.equal("application");
    expect(canvas.getAttribute("aria-label")).to.equal(
      el.getAttribute("aria-label")
    );
    expect(canvas.getAttribute("aria-describedby")).to.equal(null);
  });

  it("resolves a host-authored aria-describedby onto the canvas role owner (regression)", async () => {
    const wrapper = (await fixture(html`
      <div>
        <span id="external-heatmap-note">External note</span>
        <lr-heatmap aria-describedby="external-heatmap-note"></lr-heatmap>
      </div>
    `)) as HTMLDivElement;
    const el = wrapper.querySelector("lr-heatmap") as LyraHeatmap;
    await el.updateComplete;
    const external = wrapper.querySelector("#external-heatmap-note")!;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement & {
      ariaDescribedByElements?: Element[] | null;
    };
    if (Reflect.has(canvas, "ariaDescribedByElements")) {
      const ids = (canvas.ariaDescribedByElements ?? []).map((element) => element.id);
      expect(ids).to.include("external-heatmap-note");
      expect(canvas.ariaDescribedByElements?.includes(external)).to.equal(true);
    } else {
      expect(canvas.getAttribute("aria-describedby") ?? "").to.contain("external-heatmap-note");
    }
  });

  it("resolves a host-authored aria-describedby onto the accessible-cells grid role owner (regression)", async () => {
    const wrapper = (await fixture(html`
      <div>
        <span id="external-heatmap-note-2">External note</span>
        <lr-heatmap accessible-cells aria-describedby="external-heatmap-note-2"></lr-heatmap>
      </div>
    `)) as HTMLDivElement;
    const el = wrapper.querySelector("lr-heatmap") as LyraHeatmap;
    await el.updateComplete;
    const external = wrapper.querySelector("#external-heatmap-note-2")!;
    const grid = el.shadowRoot!.querySelector('[part="cells"]') as HTMLElement & {
      ariaDescribedByElements?: Element[] | null;
    };
    if (Reflect.has(grid, "ariaDescribedByElements")) {
      const ids = (grid.ariaDescribedByElements ?? []).map((element) => element.id);
      expect(ids).to.include("external-heatmap-note-2");
      expect(grid.ariaDescribedByElements?.includes(external)).to.equal(true);
    } else {
      expect(grid.getAttribute("aria-describedby") ?? "").to.contain("external-heatmap-note-2");
    }
  });

  it("routes keyboard feedback through a light-DOM sink and repeats identical edge announcements", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x"],
          values: [[9]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const mirror = el.shadowRoot!.querySelector(
      '[part="live-region"]'
    ) as HTMLElement;
    expect(
      sinkTexts(),
      "the initial heatmap state must stay silent"
    ).to.deep.equal([]);
    expect(mirror.getAttribute("aria-hidden")).to.equal("true");
    expect(mirror.getAttribute("role")).to.equal(null);
    expect(mirror.getAttribute("aria-live")).to.equal(null);

    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    expect(sinkTexts()).to.deep.equal(["Row a, Col x: 9", "Row a, Col x: 9"]);

    el.remove();
    expect(sinkElement() === null).to.be.true;
  });

  it("re-targets keyboard announcements after cross-document adoption", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x"],
          values: [[9]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    try {
      frameDocument.body.append(el);
      const canvas = el.shadowRoot!.querySelector(
        "canvas"
      ) as HTMLCanvasElement;
      canvas.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
      );
      await el.updateComplete;
      expect(
        sinkElement() === null,
        "the original document must release the adopted heatmap"
      ).to.be.true;
      expect(sinkTexts('polite', frameDocument)).to.deep.equal(["Row a, Col x: 9"]);
    } finally {
      el.remove();
      iframe.remove();
    }
  });

  it("matrix mode: shows a tooltip with the row/col label and value on hover, hidden on pointerleave", async () => {
    const el = (await fixture(
      html`<lr-heatmap cell-size="22"></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["Mon", "Tue"] });
    setMatrixData(el, { colLabels: ["0h", "1h"] });
    setMatrixData(el, {
      values: [
        [3, 7],
        [1, 2],
      ],
    });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    // PAD_LEFT=60, PAD_TOP=20, cellSize=22 — center of row 0, col 1 ('1h').
    canvas.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: rect.left + 60 + 22 + 11,
        clientY: rect.top + 20 + 11,
        bubbles: true,
      })
    );
    await el.updateComplete;
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    expect(tooltip.hidden).to.equal(false);
    expect(tooltip.textContent?.trim()).to.equal("Row Mon, Col 1h: 7");

    canvas.dispatchEvent(new PointerEvent("pointerleave", { bubbles: true }));
    await el.updateComplete;
    expect(tooltip.hidden).to.equal(true);
  });

  it("clears transient hover and keyboard feedback when disconnected and reconnected", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        cell-size="22"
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
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: rect.left + 71,
        clientY: rect.top + 31,
        bubbles: true,
      })
    );
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    expect(
      (el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement).hidden
    ).to.equal(false);
    expect(
      el.shadowRoot!.querySelector('[part="live-region"]')!.textContent
    ).to.not.equal("");

    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    expect(
      (el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement).hidden
    ).to.equal(true);
    expect(
      el.shadowRoot!.querySelector('[part="live-region"]')!.textContent
    ).to.equal("");
  });

  it("matrix mode: hovering outside the grid does not show a tooltip", async () => {
    const el = (await fixture(
      html`<lr-heatmap cell-size="22"></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[3]] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: rect.left + 1,
        clientY: rect.top + 1,
        bubbles: true,
      })
    );
    await el.updateComplete;
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    expect(tooltip.hidden).to.equal(true);
  });

  it("calendar mode: shows a tooltip with the date and value on hover", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] }); // Sunday -> week 0, weekday 0
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    // CAL_PAD_LEFT=28, CAL_LABEL_H=16, CAL_CELL=11 — center of week 0, weekday 0.
    canvas.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: rect.left + 28 + 5,
        clientY: rect.top + 16 + 5,
        bubbles: true,
      })
    );
    await el.updateComplete;
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    expect(tooltip.hidden).to.equal(false);
    expect(tooltip.textContent?.trim()).to.equal("Mar 1: 5");
  });

  it("matrix mode: ArrowRight moves the focused cell and announces it via the live region, starting from the first cell", async () => {
    const el = (await fixture(
      html`<lr-heatmap cell-size="22"></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["Mon", "Tue"] });
    setMatrixData(el, { colLabels: ["0h", "1h"] });
    setMatrixData(el, {
      values: [
        [3, 7],
        [1, 2],
      ],
    });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const live = el.shadowRoot!.querySelector(
      '[part="live-region"]'
    ) as HTMLElement;
    expect(live.textContent).to.equal("");

    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    // First arrow keypress focuses the first cell without also moving it.
    expect(live.textContent).to.equal("Row Mon, Col 0h: 3");

    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    expect(live.textContent).to.equal("Row Mon, Col 1h: 7");

    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    await el.updateComplete;
    expect(live.textContent).to.equal("Row Tue, Col 1h: 2");
  });

  it("matrix mode: arrow navigation clamps at the grid edges instead of moving out of bounds", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[9]] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const live = el.shadowRoot!.querySelector(
      '[part="live-region"]'
    ) as HTMLElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    await el.updateComplete;
    expect(live.textContent).to.equal("Row a, Col x: 9");
  });

  it("calendar mode: arrow keys move the (week, weekday) cursor and announce the date", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 5 }, // Sunday: week 0, weekday 0
        { date: "2026-03-02", value: 9 }, // Monday: week 0, weekday 1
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
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    await el.updateComplete;
    expect(live.textContent).to.equal("Mar 2: 9");
  });

  it("matrix mode: emits lr-cell-activate with {row, col, value} on click", async () => {
    const el = (await fixture(
      html`<lr-heatmap cell-size="22"></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["Mon", "Tue"] });
    setMatrixData(el, { colLabels: ["0h", "1h"] });
    setMatrixData(el, {
      values: [
        [3, 7],
        [1, 2],
      ],
    });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    let detail: { row: number; col: number; value: number } | undefined;
    el.addEventListener(
      "lr-cell-activate",
      (e) => (detail = (e as CustomEvent).detail)
    );
    canvas.dispatchEvent(
      new MouseEvent("click", {
        clientX: rect.left + 60 + 11,
        clientY: rect.top + 20 + 33,
        bubbles: true,
      })
    );
    expect(detail).to.deep.equal({ row: 1, col: 0, value: 1 });
  });

  it("matrix mode: emits lr-cell-activate via Enter on the focused cell", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x", "y"] });
    setMatrixData(el, { values: [[3, 7]] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    ); // focuses (0,0)
    let detail: { row: number; col: number; value: number } | undefined;
    el.addEventListener(
      "lr-cell-activate",
      (e) => (detail = (e as CustomEvent).detail)
    );
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    expect(detail).to.deep.equal({ row: 0, col: 0, value: 3 });
  });

  it("matrix mode: emits lr-cell-activate via Space on the focused cell", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x", "y"] });
    setMatrixData(el, { values: [[3, 7]] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    ); // focuses (0,0)
    let detail: { row: number; col: number; value: number } | undefined;
    el.addEventListener(
      "lr-cell-activate",
      (e) => (detail = (e as CustomEvent).detail)
    );
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: " ", bubbles: true })
    );
    expect(detail).to.deep.equal({ row: 0, col: 0, value: 3 });
  });

  it("calendar mode: emits lr-cell-activate with {date, value} on click", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    let detail: { date: string; value: number } | undefined;
    el.addEventListener(
      "lr-cell-activate",
      (e) => (detail = (e as CustomEvent).detail)
    );
    canvas.dispatchEvent(
      new MouseEvent("click", {
        clientX: rect.left + 28 + 5,
        clientY: rect.top + 16 + 5,
        bubbles: true,
      })
    );
    expect(detail).to.deep.equal({ date: "2026-03-01", value: 5 });
  });

  it("calendar mode: emits lr-cell-activate via Enter on the focused cell", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    ); // focuses (week 0, weekday 0)
    let detail: { date: string; value: number } | undefined;
    el.addEventListener(
      "lr-cell-activate",
      (e) => (detail = (e as CustomEvent).detail)
    );
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    expect(detail).to.deep.equal({ date: "2026-03-01", value: 5 });
  });

  it("does not re-activate a stale focused cell when clicking outside the grid", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["b"],
          values: [[1]],
        }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    const canvas = el.shadowRoot!.querySelector("canvas")!;
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    await el.updateComplete;
    let detail: unknown;
    el.addEventListener(
      "lr-cell-activate",
      (e) => (detail = (e as CustomEvent).detail)
    );
    canvas.dispatchEvent(
      new MouseEvent("click", { clientX: -1000, clientY: -1000 })
    );
    expect(detail).to.be.undefined;
  });

  it("is accessible with a hovered tooltip and a focused cell", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x", "y"] });
    setMatrixData(el, { values: [[1, 2]] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

describe("annotation/overlay affordance", () => {
  it("matrix mode: accepts an annotations property and redraws without throwing", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x", "y"] });
    setMatrixData(el, { values: [[1, 2]] });
    el.annotations = [{ row: 0, col: 1, label: "Peak" }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("canvas") != null).to.equal(true);
  });

  it("matrix mode: renders a legend-annotation entry (ring swatch + label text) when an annotation has a label", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[1]] });
    el.annotations = [{ row: 0, col: 0, label: "Peak" }];
    await el.updateComplete;
    const entry = el.shadowRoot!.querySelector('[part="legend-annotation"]');
    expect(entry != null).to.equal(true);
    expect(entry!.textContent).to.contain("Peak");
  });

  it("omits legend-annotation when annotations have no label", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[1]] });
    el.annotations = [{ row: 0, col: 0 }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="legend-annotation"]') == null)
      .to.be.true;
  });

  it("omits legend-annotation when there are no annotations at all", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[1]] });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="legend-annotation"]') == null)
      .to.be.true;
  });

  it("calendar mode: accepts date-based annotations, redraws without throwing, and renders their legend label", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    el.annotations = [{ date: "2026-03-01", label: "Launch" }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("canvas") != null).to.equal(true);
    const entry = el.shadowRoot!.querySelector('[part="legend-annotation"]');
    expect(entry != null).to.equal(true);
    expect(entry!.textContent).to.contain("Launch");
  });

  it("renders one legend-annotation entry per labeled annotation", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x", "y"] });
    setMatrixData(el, { values: [[1, 2]] });
    el.annotations = [
      { row: 0, col: 0, label: "Peak" },
      { row: 0, col: 1, label: "Dip" },
    ];
    await el.updateComplete;
    const entries = el.shadowRoot!.querySelectorAll(
      '[part="legend-annotation"]'
    );
    expect(entries.length).to.equal(2);
  });
});

describe('role="group" fix + cellText formatter + locale bug fix', () => {
  it('sets role="group" on the host instead of role="img"', async () => {
    const el = (await fixture(html`<lr-heatmap
      .data=${{
        kind: "matrix",
        rowLabels: ["R1"],
        colLabels: ["C1"],
        values: [[5]],
      }}
    ></lr-heatmap>`)) as LyraHeatmap;
    expect(el.getAttribute("role")).to.equal("group");
  });

  it("honors late host role/aria-label changes and restores generated defaults after removal", async () => {
    const el = (await fixture(html`<lr-heatmap
      .data=${{
        kind: "matrix",
        rowLabels: ["R1"],
        colLabels: ["C1"],
        values: [[5]],
      }}
    ></lr-heatmap>`)) as LyraHeatmap;
    await el.updateComplete;

    el.setAttribute("role", "application");
    el.setAttribute("aria-label", "Late custom");
    await el.updateComplete;
    setMatrixData(el, { values: [[9]] });
    await el.updateComplete;
    expect(el.getAttribute("role")).to.equal("application");
    expect(el.getAttribute("aria-label")).to.equal("Late custom");
    expect(
      el.shadowRoot!.querySelector("canvas")!.getAttribute("role")
    ).to.equal("application");
    expect(
      el.shadowRoot!.querySelector("canvas")!.getAttribute("aria-label")
    ).to.equal("Late custom");

    el.removeAttribute("role");
    el.removeAttribute("aria-label");
    await el.updateComplete;
    expect(el.getAttribute("role")).to.equal("group");
    expect(el.getAttribute("aria-label")).to.contain("Heatmap of 1 × 1 cells");
    expect(
      el.shadowRoot!.querySelector("canvas")!.getAttribute("role")
    ).to.equal("application");
    expect(
      el.shadowRoot!.querySelector("canvas")!.getAttribute("aria-label")
    ).to.equal(el.getAttribute("aria-label"));
  });

  it("uses a custom cellText formatter for the tooltip and live-region text when provided", async () => {
    const el = (await fixture(html`<lr-heatmap
      .cellText=${(pos: { row?: number; col?: number }, value: number) =>
        `custom ${pos.row},${pos.col}: ${value}`}
      .data=${{
        kind: "matrix",
        rowLabels: ["R1"],
        colLabels: ["C1"],
        values: [[5]],
      }}
    ></lr-heatmap>`)) as LyraHeatmap;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    const live = el.shadowRoot!.querySelector('[part="live-region"]');
    expect(live!.textContent).to.equal("custom 0,0: 5");
  });

  it("falls back to the localized template and default English catalog without cellText", async () => {
    const el = (await fixture(html`<lr-heatmap
      .data=${{
        kind: "matrix",
        rowLabels: ["R1"],
        colLabels: ["C1"],
        values: [[5]],
      }}
    ></lr-heatmap>`)) as LyraHeatmap;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    const live = el.shadowRoot!.querySelector('[part="live-region"]');
    expect(live!.textContent).to.equal("Row R1, Col C1: 5");
  });

  it('formats calendar date labels using the runtime locale, not a hardcoded "en"', async () => {
    // 2026-01-18 is a Sunday, so the grid's single week/weekday-0 cell (the
    // one the first arrow keypress focuses, per onCalendarKeyDown) matches
    // this day exactly — unlike a mid-week date, which would land the first
    // keypress on an earlier, data-less Sunday instead.
    const el = (await fixture(html`<lr-heatmap
      .data=${{ kind: "calendar", days: [{ date: "2026-01-18", value: 3 }] }}
    ></lr-heatmap>`)) as LyraHeatmap;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    const live = el.shadowRoot!.querySelector('[part="live-region"]');
    const expected = new Date(Date.UTC(2026, 0, 18)).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
    expect(live!.textContent).to.equal(`${expected}: 3`);
  });

  it("derives weekday-axis labels from the runtime locale via Intl, not a hardcoded English array", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    await el.updateComplete;
    // 2026-01-18 is a Sunday -- an arbitrary but independently-verifiable UTC anchor.
    const firstWeekStart = new Date(Date.UTC(2026, 0, 18));
    const labels = (
      el as unknown as { weekdayLabels: (d: Date) => string[] }
    ).weekdayLabels(firstWeekStart);
    const formatter = new Intl.DateTimeFormat(undefined, {
      weekday: "short",
      timeZone: "UTC",
    });
    expect(labels).to.have.length(7);
    // Only indices 1 (Mon), 3 (Wed), 5 (Fri) are filled -- same sparse density as before. Each
    // expected value is an independently fixed Date.UTC(...) call, not a re-derivation of the
    // implementation's own formula, so this can actually fail if the row-to-date mapping is wrong.
    expect(labels[0]).to.equal("");
    expect(labels[1]).to.equal(
      formatter.format(new Date(Date.UTC(2026, 0, 19)))
    ); // Monday
    expect(labels[2]).to.equal("");
    expect(labels[3]).to.equal(
      formatter.format(new Date(Date.UTC(2026, 0, 21)))
    ); // Wednesday
    expect(labels[4]).to.equal("");
    expect(labels[5]).to.equal(
      formatter.format(new Date(Date.UTC(2026, 0, 23)))
    ); // Friday
    expect(labels[6]).to.equal("");
    expect(labels[1]).to.not.equal("");
    expect(labels[1]).to.not.equal(labels[3]);
  });
});

describe("columnX override (calendar mode)", () => {
  it("unset: canvas width and cell geometry follow the original evenly-spaced formula (regression)", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] }); // single Sunday -> weekCount 1
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    // CAL_PAD_LEFT(28) + max(1, weekCount=1) * (CAL_CELL(11) + CAL_GAP(2)) = 28 + 13 = 41.
    expect(parseInt(canvas.style.width, 10)).to.equal(41);
  });

  it("drawn cell fill and pointer hit-testing both follow a custom columnX function, staying consistent with each other", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 1 }, // Sunday, week 0, weekday 0
        { date: "2026-03-08", value: 9 }, // Sunday, week 1, weekday 0 (max value)
      ],
    });
    setCalendarData(el, { columnX: (week: number) => 100 + week * 50 });
    await el.updateComplete;

    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    // week 1's cell x-origin is columnX(1) = 150, y-origin CAL_LABEL_H(16).
    // Max value of the two -> exactly the ramp's hi endpoint
    // (--lr-heatmap-scale-hi, resolved at runtime).
    expect(pixelRgb(ctx, 154, 20)).to.deep.equal(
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
        clientX: rect.left + 154,
        clientY: rect.top + 20,
        bubbles: true,
      })
    );
    expect(detail).to.deep.equal({ date: "2026-03-08", value: 9 });
  });

  it("a click at the default-formula position misses once columnX moves that column elsewhere", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 1 },
        { date: "2026-03-08", value: 9 },
      ],
    });
    setCalendarData(el, { columnX: (week: number) => 100 + week * 50 });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    let detail: unknown;
    el.addEventListener(
      "lr-cell-activate",
      (e) => (detail = (e as CustomEvent).detail)
    );
    // Week 1's *default*-formula position (CAL_PAD_LEFT + 1*(CAL_CELL+CAL_GAP) = 41) is below
    // columnX(0) = 100, so it no longer lands on any column at all.
    canvas.dispatchEvent(
      new MouseEvent("click", {
        clientX: rect.left + 41,
        clientY: rect.top + 20,
        bubbles: true,
      })
    );
    expect(detail).to.be.undefined;
  });
});

describe("first-day-of-week (calendar mode)", () => {
  it("defaults to 0 (Sunday-anchored), unchanged from before the property existed", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    expect(calendarData(el).firstDayOfWeek).to.equal(undefined);
    expect(effectiveFirstDayOfWeek(el)).to.equal(0);
  });

  it("falls back to 0 for a non-finite first-day-of-week attribute, instead of NaN propagating into the grid math", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        .data=${{ kind: "calendar", days: [], firstDayOfWeek: Number.NaN }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    expect(effectiveFirstDayOfWeek(el)).to.equal(0);
  });

  it("wraps an out-of-range firstDayOfWeek into [0, 6] via modulo instead of an invalid weekday index", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;

    setCalendarData(el, { firstDayOfWeek: 7 }); // one past Saturday -> wraps to 0 (Sunday)
    await el.updateComplete;
    expect(effectiveFirstDayOfWeek(el)).to.equal(0);

    setCalendarData(el, { firstDayOfWeek: 10 }); // wraps to 3 (Wednesday)
    await el.updateComplete;
    expect(effectiveFirstDayOfWeek(el)).to.equal(3);

    setCalendarData(el, { firstDayOfWeek: -1 }); // wraps to 6 (Saturday)
    await el.updateComplete;
    expect(effectiveFirstDayOfWeek(el)).to.equal(6);

    setCalendarData(el, { firstDayOfWeek: Number.NaN });
    await el.updateComplete;
    expect(effectiveFirstDayOfWeek(el)).to.equal(0);
  });

  it("renders without throwing for an out-of-range firstDayOfWeek", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        .data=${{ kind: "calendar", days: [], firstDayOfWeek: 10 }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 1 },
        { date: "2026-03-08", value: 9 },
      ],
    });
    await el.updateComplete;
    expect(effectiveFirstDayOfWeek(el)).to.equal(3);
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    expect(canvas.width).to.be.greaterThan(0);
    expect(canvas.height).to.be.greaterThan(0);
  });

  it("shifts which week/row a known date lands in, calendar mode", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        .data=${{ kind: "calendar", days: [], firstDayOfWeek: 1 }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 1 }, // Sunday: with a Monday anchor, week 0, weekday 6 (last row of the prior week)
        { date: "2026-03-02", value: 9 }, // Monday: the anchor weekday itself, week 1, weekday 0
      ],
    });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    let detail: { date: string; value: number } | undefined;
    el.addEventListener(
      "lr-cell-activate",
      (e) => (detail = (e as CustomEvent).detail)
    );

    // Monday lands at week 1 (x = CAL_PAD_LEFT(28) + 1*(CAL_CELL(11)+CAL_GAP(2)) = 41), weekday 0 (y = CAL_LABEL_H(16)).
    canvas.dispatchEvent(
      new MouseEvent("click", {
        clientX: rect.left + 45,
        clientY: rect.top + 20,
        bubbles: true,
      })
    );
    expect(detail).to.deep.equal({ date: "2026-03-02", value: 9 });

    // Sunday lands at week 0 (x = 28), weekday 6 (y = 16 + 6*13 = 94).
    detail = undefined;
    canvas.dispatchEvent(
      new MouseEvent("click", {
        clientX: rect.left + 32,
        clientY: rect.top + 98,
        bubbles: true,
      })
    );
    expect(detail).to.deep.equal({ date: "2026-03-01", value: 1 });
  });

  it("is a no-op in matrix mode", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        cell-size="22"
        .data=${{ kind: "calendar", days: [], firstDayOfWeek: 1 }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x", "y"] });
    setMatrixData(el, { values: [[3, 9]] });
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="legend-lo"]')!.textContent
    ).to.equal("3");
  });

  it("weekday-axis labels stay Mon/Wed/Fri (re-anchored to the correct rows) for a non-Sunday firstDayOfWeek", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        .data=${{ kind: "calendar", days: [], firstDayOfWeek: 1 }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    await el.updateComplete;
    // 2026-01-19 is a Monday -- with firstDayOfWeek=1, buildCalendarGrid() anchors firstWeekStart
    // at that exact Monday (daysBackToAnchor is 0 for a Monday date), so grid row 0 is Monday,
    // row 1 Tuesday, ... row 6 Sunday.
    const firstWeekStart = new Date(Date.UTC(2026, 0, 19));
    const labels = (
      el as unknown as { weekdayLabels: (d: Date) => string[] }
    ).weekdayLabels(firstWeekStart);
    const formatter = new Intl.DateTimeFormat(undefined, {
      weekday: "short",
      timeZone: "UTC",
    });
    // The labeled weekdays are always Monday/Wednesday/Friday, independent of the anchor -- with a
    // Monday-first grid those land on rows 0/2/4 (not the Sunday-first grid's 1/3/5). Each expected
    // date is an independently fixed Date.UTC(...) call, not a re-derivation of the implementation's
    // own row formula, so this can actually fail if the row-to-date mapping is wrong.
    expect(labels[0]).to.equal(
      formatter.format(new Date(Date.UTC(2026, 0, 19)))
    ); // Monday
    expect(labels[2]).to.equal(
      formatter.format(new Date(Date.UTC(2026, 0, 21)))
    ); // Wednesday
    expect(labels[4]).to.equal(
      formatter.format(new Date(Date.UTC(2026, 0, 23)))
    ); // Friday
    expect(labels[1]).to.equal("");
    expect(labels[3]).to.equal("");
    expect(labels[5]).to.equal("");
    expect(labels[6]).to.equal("");
  });
});
