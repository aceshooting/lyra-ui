import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-heatmap.js';
import '../../../translations/de/data.js';
import '../../../translations/fr/data.js';
import type { CalendarCellPos, LyraHeatmap, MatrixCellPos } from '../../lr-heatmap.js';
import { resolveRgb } from '../../lr-heatmap.js';
import { setMatrixData, setCalendarData, resolveTokenRgb, pixelRgb, expectCloseRgb } from '../../../../test/heatmap-fixtures.js';

/** Adopts `el` into a same-page iframe's document, then stubs that document's `defaultView` to
 *  `null` for the duration of `run()` -- the only reliable way to exercise a
 *  `this.ownerDocument.defaultView`-guarded defensive branch in a real browser without racing the
 *  async browsing-context-discard timing of actually removing the iframe outright (which the
 *  spec does not guarantee synchronously). The iframe (and therefore `el`, never inserted into
 *  either document's actual tree) is discarded afterward. */
async function withNoOwnerWindow(el: Node, run: () => void): Promise<void> {
  const iframe = document.createElement("iframe");
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  try {
    frameDocument.adoptNode(el);
    Object.defineProperty(frameDocument, "defaultView", {
      configurable: true,
      get: () => null,
    });
    run();
  } finally {
    iframe.remove();
  }
}

describe("coverage: additional edge-path gaps", () => {
  it("announcement controller releases its sink instead of throwing when checked while disconnected", () => {
    const el = document.createElement("lr-heatmap") as unknown as {
      announcements: { current(politeness: "polite"): unknown; adopted(): void };
    };
    expect(() => el.announcements.adopted()).to.not.throw();
    expect(el.announcements.current("polite")).to.equal(undefined);
  });

  it("announcement controller retains its same-document sink across another sync", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    const instrumented = el as unknown as {
      announcements: { current(politeness: "polite"): unknown; adopted(): void };
    };
    const before = instrumented.announcements.current("polite");
    expect(
      before,
      "the initial connectedCallback acquires a sink"
    ).to.not.equal(undefined);
    instrumented.announcements.adopted();
    expect(
      instrumented.announcements.current("polite"),
      "a same-document re-sync must not reacquire"
    ).to.equal(before);
  });

  it("watchDpr(): no-ops when there is no owner window (defensive)", async () => {
    const el = document.createElement("lr-heatmap") as unknown as {
      watchDpr(): void;
      stopWatchingDpr?: () => void;
    };
    await withNoOwnerWindow(el as unknown as Node, () => {
      expect(() => el.watchDpr()).to.not.throw();
      expect(typeof el.stopWatchingDpr).to.equal('function');
      expect(() => el.stopWatchingDpr!()).to.not.throw();
    });
  });

  it("repaints the canvas when the resolution query changes", async () => {
    const originalMatchMedia = window.matchMedia;
    let listener: ((ev: MediaQueryListEvent) => void) | undefined;
    window.matchMedia = ((query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener: (
          _type: string,
          l: EventListenerOrEventListenerObject
        ) => {
          if (query.startsWith('(resolution:')) listener = l as (ev: MediaQueryListEvent) => void;
        },
        removeEventListener: () => {},
      } as unknown as MediaQueryList)) as typeof window.matchMedia;
    try {
      const el = (await fixture(
        html`<lr-heatmap></lr-heatmap>`
      )) as LyraHeatmap;
      setMatrixData(el, { rowLabels: ["a"] });
      setMatrixData(el, { colLabels: ["b"] });
      setMatrixData(el, { values: [[1]] });
      await el.updateComplete;
      expect(
        listener,
        "the DPR MediaQueryList registers a change listener"
      ).to.not.equal(undefined);
      let draws = 0;
      el.cellColor = () => { draws += 1; return '#123'; };
      await el.updateComplete;
      const before = draws;
      listener!(new Event('change') as MediaQueryListEvent);
      expect(draws).to.be.greaterThan(before);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("refreshAccessibleTargetSize(): adopts a custom --lr-icon-button-size on connect", async () => {
    const el = (await fixture(
      html`<lr-heatmap style="--lr-icon-button-size: 3rem"></lr-heatmap>`
    )) as LyraHeatmap;
    await el.updateComplete;
    // 3rem at the default 16px root font size.
    expect(
      (el as unknown as { accessibleTargetSizePx: number })
        .accessibleTargetSizePx
    ).to.equal(48);
  });

  it("refreshAccessibleTargetSize(): falls back to the default when there is no owner window (defensive)", async () => {
    const el = document.createElement("lr-heatmap") as unknown as {
      refreshAccessibleTargetSize(): boolean;
      accessibleTargetSizePx: number;
    };
    await withNoOwnerWindow(el as unknown as Node, () => {
      expect(() => el.refreshAccessibleTargetSize()).to.not.throw();
      expect(el.accessibleTargetSizePx).to.equal(40);
    });
  });

  it("scheduleDraw(): no-ops when there is no owner window (defensive)", async () => {
    const el = document.createElement("lr-heatmap") as unknown as {
      scheduleDraw(): void;
      drawFrameRequest?: unknown;
    };
    await withNoOwnerWindow(el as unknown as Node, () => {
      expect(() => el.scheduleDraw()).to.not.throw();
      expect(el.drawFrameRequest).to.equal(undefined);
    });
  });

  it("calendar mode: a selectedCell without a date never matches the focused cell (isSelectedPos)", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    el.selectedCell = { row: 0, col: 0 };
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    const live = el.shadowRoot!.querySelector(
      '[part="live-region"]'
    ) as HTMLElement;
    expect(live.textContent).to.equal("Mar 1: 5");
  });

  it("repaintFocusRing(): defensively returns false for a matrix-shaped previous cell while in calendar mode", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    await el.updateComplete;
    // A matrix-shaped `previous` while in calendar mode never happens via the public API --
    // willUpdate() resets focusedCell to null on every mode change -- but the guard exists for
    // defensive safety against a future caller; exercise it directly.
    const instrumented = el as unknown as {
      repaintFocusRing(
        previous: MatrixCellPos | CalendarCellPos | null
      ): boolean;
    };
    expect(instrumented.repaintFocusRing({ row: 0, col: 0 })).to.equal(false);
  });

  it("repaintFocusRing(): defensively returns false for a calendar-shaped previous cell while in matrix mode", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x"],
          values: [[1]],
        }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    await el.updateComplete;
    const instrumented = el as unknown as {
      repaintFocusRing(
        previous: MatrixCellPos | CalendarCellPos | null
      ): boolean;
    };
    expect(
      instrumented.repaintFocusRing({ week: 0, weekday: 0, date: "2026-01-01" })
    ).to.equal(false);
  });

  it("repaintMatrixFocusCell(): no-ops for a position outside the current grid bounds (defensive)", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x"],
          values: [[1]],
        }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    await el.updateComplete;
    const instrumented = el as unknown as {
      repaintMatrixFocusCell(pos: MatrixCellPos | null): void;
    };
    expect(() =>
      instrumented.repaintMatrixFocusCell({ row: 5, col: 5 })
    ).to.not.throw();
  });

  it("repaintMatrixFocusCell(): no-ops when the canvas 2D context is unavailable", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x"],
          values: [[1]],
        }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    await el.updateComplete;
    const original = HTMLCanvasElement.prototype.getContext;
    // Force a null 2D context to exercise the defensive early return.
    HTMLCanvasElement.prototype.getContext = () => null;
    try {
      expect(() =>
        (
          el as unknown as {
            repaintMatrixFocusCell(pos: MatrixCellPos | null): void;
          }
        ).repaintMatrixFocusCell({
          row: 0,
          col: 0,
        })
      ).to.not.throw();
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
    }
  });

  it("repaintMatrixFocusCell(): no-ops when computed style is unavailable", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x"],
          values: [[1]],
        }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    await el.updateComplete;
    const original = window.getComputedStyle;
    window.getComputedStyle = ((target: Element, pseudo?: string | null) =>
      target === el
        ? (undefined as unknown as CSSStyleDeclaration)
        : original(target, pseudo)) as typeof window.getComputedStyle;
    try {
      expect(() =>
        (
          el as unknown as {
            repaintMatrixFocusCell(pos: MatrixCellPos | null): void;
          }
        ).repaintMatrixFocusCell({
          row: 0,
          col: 0,
        })
      ).to.not.throw();
    } finally {
      window.getComputedStyle = original;
    }
  });

  it("repaintCalendarFocusCell(): no-ops for a position outside the current grid bounds (defensive)", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    await el.updateComplete;
    const instrumented = el as unknown as {
      repaintCalendarFocusCell(pos: CalendarCellPos | null): void;
    };
    expect(() =>
      instrumented.repaintCalendarFocusCell({
        week: 99,
        weekday: 0,
        date: "2026-03-01",
      })
    ).to.not.throw();
  });

  it("repaintCalendarFocusCell(): no-ops when the canvas 2D context is unavailable", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    await el.updateComplete;
    const original = HTMLCanvasElement.prototype.getContext;
    // Force a null 2D context to exercise the defensive early return.
    HTMLCanvasElement.prototype.getContext = () => null;
    try {
      expect(() =>
        (
          el as unknown as {
            repaintCalendarFocusCell(pos: CalendarCellPos | null): void;
          }
        ).repaintCalendarFocusCell({ week: 0, weekday: 0, date: "2026-03-01" })
      ).to.not.throw();
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
    }
  });

  it("repaintCalendarFocusCell(): no-ops when computed style is unavailable", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    await el.updateComplete;
    const original = window.getComputedStyle;
    window.getComputedStyle = ((target: Element, pseudo?: string | null) =>
      target === el
        ? (undefined as unknown as CSSStyleDeclaration)
        : original(target, pseudo)) as typeof window.getComputedStyle;
    try {
      expect(() =>
        (
          el as unknown as {
            repaintCalendarFocusCell(pos: CalendarCellPos | null): void;
          }
        ).repaintCalendarFocusCell({ week: 0, weekday: 0, date: "2026-03-01" })
      ).to.not.throw();
    } finally {
      window.getComputedStyle = original;
    }
  });

  it("matrix mode: the keyboard focus-ring fast-repaint path re-applies a cellColor() override", async () => {
    const el = (await fixture(
      html`<lr-heatmap cell-size="22"></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[5]] });
    el.cellColor = () => "rgb(1, 2, 3)";
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    const [r, g, b] = pixelRgb(ctx, 60 + 11, 20 + 11);
    expect([r, g, b]).to.deep.equal([1, 2, 3]);
  });

  it("matrix mode: the keyboard focus-ring fast-repaint path handles a sparse/no-data cell and a null value range", async () => {
    const el = (await fixture(
      html`<lr-heatmap cell-size="22"></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a", "b"] }); // row 'b' has no entry in `values` at all (sparse).
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[-1]] }); // the one real value is itself no-data, so cachedValueRange is null.
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    ); // focuses (0,0)
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    ); // moves to (1,0), sparse
    await el.updateComplete;
    const noDataToken = resolveTokenRgb(el, "--lr-heatmap-no-data-fill");
    const [r, g, b] = pixelRgb(ctx, 60 + 11, 20 + 22 + 11);
    expectCloseRgb([r, g, b], noDataToken);
  });

  it("calendar mode: the keyboard focus-ring fast-repaint path re-applies a cellColor() override", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] }); // Sunday -> week 0, weekday 0
    el.cellColor = () => "rgb(1, 2, 3)";
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    const [r, g, b] = pixelRgb(ctx, 28 + 5, 16 + 5);
    expect([r, g, b]).to.deep.equal([1, 2, 3]);
  });

  it("calendar mode: the keyboard focus-ring fast-repaint path handles a null value range (every day is no-data)", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: -1 }] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    const noDataToken = resolveTokenRgb(el, "--lr-heatmap-no-data-fill");
    const [r, g, b] = pixelRgb(ctx, 28 + 5, 16 + 5);
    expectCloseRgb([r, g, b], noDataToken);
  });

  it("calendar mode: falls back to the CAL_PAD_LEFT + weekCount*(cellSize+gap) formula for fitToWidth when the host has no measured width (e.g. display: none)", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        fit-to-width
        style="display: none"
        cell-size="10"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 1 }] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    // clientWidth is 0 while hidden -> falls back to CAL_PAD_LEFT(28) + 1*(10+2) = 40.
    expect(parseInt(canvas.style.width, 10)).to.equal(40);
  });

  it("calendar mode: hovering outside the grid span on either axis shows no tooltip", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: rect.left + 5000,
        clientY: rect.top + 20,
        bubbles: true,
      })
    );
    await el.updateComplete;
    let tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    expect(tooltip.hidden, "x beyond every week column").to.equal(true);

    canvas.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: rect.left + 30,
        clientY: rect.top + 5000,
        bubbles: true,
      })
    );
    await el.updateComplete;
    tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;
    expect(tooltip.hidden, "y beyond every weekday row").to.equal(true);
  });

  it("weekdayLabels(): passes undefined (not an empty string) to Intl.DateTimeFormat when effectiveLocale resolves empty", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-01-01", value: 1 }] });
    await el.updateComplete;
    Object.defineProperty(el, "effectiveLocale", {
      configurable: true,
      get: () => "",
    });
    try {
      expect(() =>
        (el as unknown as { drawCalendar(): void }).drawCalendar()
      ).to.not.throw();
    } finally {
      delete (el as unknown as Record<string, unknown>)["effectiveLocale"];
    }
  });

  it("calendarCellText(): passes undefined (not an empty string) to toLocaleString when effectiveLocale resolves empty", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    await el.updateComplete;
    Object.defineProperty(el, "effectiveLocale", {
      configurable: true,
      get: () => "",
    });
    try {
      const canvas = el.shadowRoot!.querySelector(
        "canvas"
      ) as HTMLCanvasElement;
      const rect = canvas.getBoundingClientRect();
      expect(() =>
        canvas.dispatchEvent(
          new PointerEvent("pointermove", {
            clientX: rect.left + 28 + 5,
            clientY: rect.top + 16 + 5,
            bubbles: true,
          })
        )
      ).to.not.throw();
      await el.updateComplete;
      const tooltip = el.shadowRoot!.querySelector(
        '[part="tooltip"]'
      ) as HTMLElement;
      expect(tooltip.hidden).to.equal(false);
    } finally {
      delete (el as unknown as Record<string, unknown>)["effectiveLocale"];
    }
  });

  it("drawCalendar(): no-ops before the canvas has ever been rendered (defensive early return)", () => {
    const el = document.createElement("lr-heatmap") as unknown as {
      drawCalendar(): void;
    };
    expect(() => el.drawCalendar()).to.not.throw();
  });

  it("drawCalendar(): no-ops when the canvas 2D context is unavailable", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-01-01", value: 1 }] });
    await el.updateComplete;
    const original = HTMLCanvasElement.prototype.getContext;
    // Force a null 2D context to exercise the defensive early return.
    HTMLCanvasElement.prototype.getContext = () => null;
    try {
      expect(() =>
        (el as unknown as { drawCalendar(): void }).drawCalendar()
      ).to.not.throw();
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
    }
  });

  it("drawCalendar(): no-ops when computed style is unavailable", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-01-01", value: 1 }] });
    await el.updateComplete;
    const original = window.getComputedStyle;
    window.getComputedStyle = ((target: Element, pseudo?: string | null) =>
      target === el
        ? (undefined as unknown as CSSStyleDeclaration)
        : original(target, pseudo)) as typeof window.getComputedStyle;
    try {
      expect(() =>
        (el as unknown as { drawCalendar(): void }).drawCalendar()
      ).to.not.throw();
    } finally {
      window.getComputedStyle = original;
    }
  });

  it("drawCalendar(): falls back to a 1x device pixel ratio when window.devicePixelRatio is falsy", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-01-01", value: 5 }] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const originalDescriptor = Object.getOwnPropertyDescriptor(
      window,
      "devicePixelRatio"
    );
    Object.defineProperty(window, "devicePixelRatio", {
      configurable: true,
      value: 0,
    });
    try {
      (el as unknown as { drawCalendar(): void }).drawCalendar();
    } finally {
      if (originalDescriptor)
        Object.defineProperty(window, "devicePixelRatio", originalDescriptor);
      else
        delete (window as unknown as Record<string, unknown>)["devicePixelRatio"];
    }
    // With dpr forced to 1 (0 || 1), canvas.width equals the CSS width exactly.
    expect(canvas.width).to.equal(parseInt(canvas.style.width, 10));
  });

  it("calendar mode: arrow navigation clamps at the grid edges (week direction) instead of moving out of bounds", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] }); // single day -> weekCount 1
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const live = el.shadowRoot!.querySelector(
      '[part="live-region"]'
    ) as HTMLElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    ); // focuses week0/weekday0
    await el.updateComplete;
    expect(live.textContent).to.equal("Mar 1: 5");
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    ); // week+1, clamped
    await el.updateComplete;
    expect(live.textContent, "the only week cannot be moved past").to.equal(
      "Mar 1: 5"
    );
  });

  it("calendar mode: hovering over an empty (zero-day) grid does not show a tooltip", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 30,
        clientY: 20,
        bubbles: true,
      })
    );
    await el.updateComplete;
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    expect(tooltip.hidden).to.equal(true);
  });

  it("calendar mode: a cell for which cellInteractive returns false is skipped by hit-testing", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .cellInteractive=${() => false}
        .data=${{ kind: "calendar", days: [{ date: "2026-03-01", value: 5 }] }}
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
        clientX: rect.left + 28 + 5,
        clientY: rect.top + 16 + 5,
        bubbles: true,
      })
    );
    expect(clicked).to.be.undefined;
  });

  it("calendarDateAt(): falls back to grid-geometry arithmetic for a position outside the cached grid (stale cursor after `days` shrinks)", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, {
      days: Array.from({ length: 30 }, (_, i) => ({
        date: `2026-01-${String(i + 1).padStart(2, "0")}`,
        value: i,
      })),
    });
    await el.updateComplete;
    const before = (el as unknown as { cachedCalendarDateByPos: string[] })
      .cachedCalendarDateByPos;
    const outOfRangeIndex = before.length + 10;
    const week = Math.floor(outOfRangeIndex / 7);
    const weekday = outOfRangeIndex % 7;
    const instrumented = el as unknown as {
      calendarDateAt(week: number, weekday: number): string;
    };
    expect(() => instrumented.calendarDateAt(week, weekday)).to.not.throw();
  });

  it("valueAt(): resolves a missing values row to -1 for a custom cellText callback (sparse matrix data)", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .cellText=${(_pos: MatrixCellPos | CalendarCellPos, value: number) =>
          `v:${value}`}
        .data=${{
          kind: "matrix",
          rowLabels: ["R1", "R2"],
          colLabels: ["C1"],
          values: [[5]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    ); // focuses (0,0)
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    ); // moves to (1,0), sparse
    await el.updateComplete;
    const live = el.shadowRoot!.querySelector('[part="live-region"]');
    expect(live!.textContent).to.equal("v:-1");
  });

  it("matrix mode: emits lr-cell-activate with value -1 for a sparse row missing from `values`", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        cell-size="22"
        .data=${{
          kind: "matrix",
          rowLabels: ["R1", "R2"],
          colLabels: ["C1"],
          values: [[5]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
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
    expect(detail).to.deep.equal({ row: 1, col: 0, value: -1 });
  });

  it("emitCellClick(): no-ops when called directly for a non-interactive position (defensive re-check)", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .cellInteractive=${() => false}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x"],
          values: [[1]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    let clicked: unknown;
    el.addEventListener(
      "lr-cell-activate",
      (e) => (clicked = (e as CustomEvent).detail)
    );
    (
      el as unknown as { emitCellClick(pos: MatrixCellPos): void }
    ).emitCellClick({ row: 0, col: 0 });
    expect(clicked).to.equal(undefined);
  });

  it("matrix mode: hit-testing on an empty grid (no rows/cols) returns no hit", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 65,
        clientY: 25,
        bubbles: true,
      })
    );
    await el.updateComplete;
    const tooltip = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    expect(tooltip.hidden).to.equal(true);
  });

  it("matrix mode: keydown is a no-op on an empty grid (no rows/cols)", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    expect(() =>
      canvas.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
      )
    ).to.not.throw();
    await el.updateComplete;
    const live = el.shadowRoot!.querySelector('[part="live-region"]');
    expect(live!.textContent).to.equal("");
  });

  it("matrix mode: a non-arrow, non-activation key is ignored", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x"],
          values: [[1]],
        }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", bubbles: true })
    );
    await el.updateComplete;
    const live = el.shadowRoot!.querySelector('[part="live-region"]');
    expect(live!.textContent).to.equal("");
  });

  it("calendar mode: keydown is a no-op on an empty (zero-day) grid", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    expect(() =>
      canvas.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
      )
    ).to.not.throw();
    await el.updateComplete;
    const live = el.shadowRoot!.querySelector('[part="live-region"]');
    expect(live!.textContent).to.equal("");
  });

  it("calendar mode: a non-arrow, non-activation key is ignored", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        .data=${{ kind: "calendar", days: [{ date: "2026-03-01", value: 5 }] }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", bubbles: true })
    );
    await el.updateComplete;
    const live = el.shadowRoot!.querySelector('[part="live-region"]');
    expect(live!.textContent).to.equal("");
  });

  it("calendar mode: ArrowUp moves the weekday cursor backward", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .data=${{
          kind: "calendar",
          days: [
            { date: "2026-03-01", value: 5 }, // Sunday: week0 weekday0
            { date: "2026-03-02", value: 9 }, // Monday: week0 weekday1
          ],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const live = el.shadowRoot!.querySelector(
      '[part="live-region"]'
    ) as HTMLElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    ); // focus week0/weekday0
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    ); // move to weekday1
    await el.updateComplete;
    expect(live.textContent).to.equal("Mar 2: 9");
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })
    ); // back to weekday0
    await el.updateComplete;
    expect(live.textContent).to.equal("Mar 1: 5");
  });

  it("resolveColorStep(): falls back to the given fallback when the probe's computed color cannot be read", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .colorSteps=${["red", "blue"]}
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x", "y"],
          values: [[1, 2]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const original = window.getComputedStyle;
    window.getComputedStyle = ((target: Element, pseudo?: string | null) => {
      if (
        target instanceof HTMLSpanElement &&
        (target.parentElement as HTMLElement | null)?.hidden
      ) {
        return { color: "" } as CSSStyleDeclaration;
      }
      return original(target, pseudo);
    }) as typeof window.getComputedStyle;
    try {
      // Force the ramp to be recomputed (rather than served from cache) with the stub active.
      (el as unknown as { cachedRamp: unknown }).cachedRamp = null;
      expect(() => (el as unknown as { draw(): void }).draw()).to.not.throw();
    } finally {
      window.getComputedStyle = original;
    }
  });

  it("resolveCellColor(): falls back when the var()-probe computed color cannot be read", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x"],
          values: [[1]],
        }}
      ></lr-heatmap>`
    )) as LyraHeatmap;
    el.cellColor = () => "var(--lr-color-brand)";
    await el.updateComplete;
    const original = window.getComputedStyle;
    window.getComputedStyle = ((target: Element, pseudo?: string | null) =>
      target instanceof HTMLSpanElement &&
      (target.parentElement as HTMLElement | null)?.hidden
        ? ({ color: "" } as CSSStyleDeclaration)
        : original(target, pseudo)) as typeof window.getComputedStyle;
    try {
      (
        el as unknown as { canvasColorCache: Map<string, string> }
      ).canvasColorCache.clear();
      expect(() => (el as unknown as { draw(): void }).draw()).to.not.throw();
    } finally {
      window.getComputedStyle = original;
    }
  });

  it("focusAccessibleCell(): no-ops for a null position (defensive)", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        accessible-cells
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x"],
          values: [[1]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    expect(() =>
      (
        el as unknown as {
          focusAccessibleCell(pos: MatrixCellPos | null): void;
        }
      ).focusAccessibleCell(null)
    ).to.not.throw();
  });

  it("focusAccessibleCell(): no-ops when the shadow root is unavailable (defensive optional chain)", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        accessible-cells
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x"],
          values: [[1]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    Object.defineProperty(el, "shadowRoot", {
      configurable: true,
      get: () => null,
    });
    try {
      (
        el as unknown as { focusAccessibleCell(pos: MatrixCellPos): void }
      ).focusAccessibleCell({ row: 0, col: 0 });
      await el.updateComplete;
    } finally {
      delete (el as unknown as Record<string, unknown>)["shadowRoot"];
    }
  });

  it("onAccessibleCellKeyDown(): no-ops when the event target has no cell-key dataset (defensive)", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        accessible-cells
        .data=${{
          kind: "matrix",
          rowLabels: ["a"],
          colLabels: ["x"],
          values: [[1]],
        }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    await el.updateComplete;
    const fakeButton = document.createElement("button");
    const event = new KeyboardEvent("keydown", { key: "ArrowRight" });
    Object.defineProperty(event, "currentTarget", { value: fakeButton });
    expect(() =>
      (
        el as unknown as { onAccessibleCellKeyDown(e: KeyboardEvent): void }
      ).onAccessibleCellKeyDown(event)
    ).to.not.throw();
  });

  it("resolveRgb(): falls back to the given default color when normalization is unparseable and pixel-readback also throws", () => {
    // Deterministically forces resolveRgb() through its full fallback chain
    // (not hex, not rgb(), then resolveViaPixelReadback() itself throwing)
    // by stubbing CanvasRenderingContext2D.prototype rather than relying on
    // how any particular engine happens to normalize an exotic CSS color
    // syntax (e.g. oklch()) through fillStyle.
    const proto = CanvasRenderingContext2D.prototype;
    const fillStyleDescriptor = Object.getOwnPropertyDescriptor(
      proto,
      "fillStyle"
    )!;
    const originalGetImageData = proto.getImageData;
    let stored = "";
    Object.defineProperty(proto, "fillStyle", {
      configurable: true,
      get(): string {
        return stored;
      },
      set(value: string) {
        stored = value;
      },
    });
    proto.getImageData = (() => {
      throw new Error("readback unavailable");
    }) as typeof proto.getImageData;
    try {
      expect(resolveRgb("totally-nonstandard-color", "#ff0000")).to.deep.equal(
        [255, 0, 0, 1]
      );
    } finally {
      Object.defineProperty(proto, "fillStyle", fillStyleDescriptor);
      proto.getImageData = originalGetImageData;
    }
  });

  it("calendar mode: falls back to the default row position when the rowY callback throws for a specific weekday", async () => {
    const el = await fixture<LyraHeatmap>(html`
      <lr-heatmap
        .data=${{
          kind: "calendar",
          days: [{ date: "2026-03-08", value: 5 }],
          rowY: (weekday: number) => {
            if (weekday === 3) throw new Error("host rowY callback");
            return 16 - weekday;
          },
        }}
      ></lr-heatmap>
    `);
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    expect(Number.isFinite(canvas.width)).to.equal(true);
    expect(Number.isFinite(canvas.height)).to.equal(true);
    expect(canvas.height).to.be.greaterThan(0);
  });
});
