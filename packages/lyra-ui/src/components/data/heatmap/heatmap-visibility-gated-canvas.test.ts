import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-heatmap.js';
import { invalidateLyraTheme } from '../../../internal/theme-watcher.js';
import '../../../translations/de/data.js';
import '../../../translations/fr/data.js';
import type { LyraHeatmap } from '../../lr-heatmap.js';
import { resolveRgb } from '../../lr-heatmap.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setMatrixData, setCalendarData, settleLayout, pixelRgb } from '../../../../test/heatmap-fixtures.js';

describe("coverage: color/theme helper edge cases", () => {
  it("resolveRgb: falls back to opaque black when the fallback color itself is not a valid hex string", () => {
    const originalWarn = console.warn;
    console.warn = () => {};
    try {
      expect(
        resolveRgb(
          "lyra-coverage-fallback-hex-invalid-color",
          "lyra-coverage-fallback-hex-invalid-fallback"
        )
      ).to.deep.equal([0, 0, 0, 1]);
    } finally {
      console.warn = originalWarn;
    }
  });

  it("warnInvalidColor: warns only once for repeated occurrences of the same invalid color within a draw pass (dedup)", async () => {
    const originalWarn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => warnings.push(args);
    try {
      const el = (await fixture(html`
        <lr-heatmap
          style="--lr-heatmap-scale-lo: lyra-coverage-dedupe-invalid-color; --lr-heatmap-scale-hi: lyra-coverage-dedupe-invalid-color;"
        ></lr-heatmap>
      `)) as LyraHeatmap;
      setMatrixData(el, { rowLabels: ["a"] });
      setMatrixData(el, { colLabels: ["x"] });
      setMatrixData(el, { values: [[5]] });
      await el.updateComplete;
    } finally {
      console.warn = originalWarn;
    }
    const matching = warnings.filter((args) =>
      args.join(" ").includes("lyra-coverage-dedupe-invalid-color")
    );
    expect(matching.length).to.equal(1);
  });

  it("formats a translucent theme ramp color as rgba(...) rather than dropping the alpha to fully opaque", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        style="--lr-heatmap-scale-lo: rgba(0, 128, 0, 0.5); --lr-heatmap-scale-hi: rgba(0, 128, 0, 0.5);"
      ></lr-heatmap>
    `)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[5]] });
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
    expect(pixel[1]).to.be.closeTo(128, 5);
    expect(pixel[2]).to.equal(0);
    // ~0.5 alpha over a cleared (fully transparent) canvas -- not the fully-opaque 255 a dropped-alpha bug would produce.
    expect(pixel[3]).to.be.closeTo(128, 15);
  });

  it("retheming --lr-color-text-quiet changes the canvas label text color", async () => {
    const el = (await fixture(html`
      <lr-heatmap style="--lr-color-text-quiet: rgb(0, 150, 0);"></lr-heatmap>
    `)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[5]] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    // The label fillStyle assignment is the last one drawMatrix() makes, so it's still current here.
    expect(ctx.fillStyle).to.equal("#009600");
    el.style.setProperty('--lr-color-text-quiet', 'initial');
    el.refreshTheme();
    await waitUntil(() => ctx.fillStyle === '#6b7280');
  });

  it("bucket-count: removing the attribute resets to the default via fromAttribute(null)", async () => {
    const el = (await fixture(
      html`<lr-heatmap bucket-count="7"></lr-heatmap>`
    )) as LyraHeatmap;
    expect(el.bucketCount).to.equal(7);
    el.removeAttribute("bucket-count");
    await el.updateComplete;
    expect(el.bucketCount).to.equal(5);
  });

  it("formatNumericValue(): passes undefined (not an empty string) to Intl.NumberFormat when effectiveLocale resolves empty", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    // effectiveLocale (this.locale || resolveLyraLocale(this)) never actually resolves to '' via
    // the public API -- resolveLyraLocale() always falls back to 'en' at worst -- so shadow the
    // protected getter directly on this instance to exercise the defensive `|| undefined` fallback.
    Object.defineProperty(el, "effectiveLocale", {
      configurable: true,
      get: () => "",
    });
    try {
      // Passing '' straight to Intl.NumberFormat throws a RangeError (invalid language tag);
      // formatNumericValue() must fall back to `undefined` (the runtime default locale) instead.
      expect(() =>
        (
          el as unknown as { formatNumericValue(v: number): string }
        ).formatNumericValue(1234)
      ).to.not.throw();
    } finally {
      delete (el as unknown as Record<string, unknown>)["effectiveLocale"];
    }
  });
});

describe("theme watching (via the shared ThemeWatcher controller)", () => {
  it('uses the initial paint for a theme change delivered before the first render', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-heatmap') as LyraHeatmap;
    el.cellSize = 20;
    el.data = { kind: 'matrix', rowLabels: ['Row'], colLabels: ['Column'], values: [[1]] };
    el.cellColor = () => 'rgb(1, 2, 3)';
    const state = el as unknown as {
      scheduleUpdate(): void | Promise<unknown>;
      painter: { paintedTheme?: string };
      drawFrameRequest?: unknown;
    };
    const update = state.scheduleUpdate.bind(el);
    let received = false;
    let scheduled = false;
    state.scheduleUpdate = async () => {
      state.scheduleUpdate = update;
      invalidateLyraTheme(el);
      await Promise.resolve();
      received = !el.hasUpdated && state.painter.paintedTheme !== undefined;
      scheduled = state.drawFrameRequest !== undefined;
      return update();
    };
    host.append(el);
    await el.updateComplete;
    expect(received).to.equal(true);
    expect(scheduled).to.equal(false);
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    expect(pixelRgb(canvas.getContext('2d')!, 70, 30)).to.deep.equal([1, 2, 3]);
  });

  it("redraws when an ancestor theme write changes a token the canvas reads, without a manual refreshTheme() call", async () => {
    const wrapper = (await fixture(html`<div><lr-heatmap></lr-heatmap></div>`)) as HTMLElement;
    const el = wrapper.querySelector("lr-heatmap") as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[5]] });
    await el.updateComplete;

    let draws = 0;
    const instrumented = el as unknown as { draw(): void };
    const realDraw = instrumented.draw.bind(el);
    instrumented.draw = () => {
      draws++;
      realDraw();
    };
    wrapper.style.setProperty("--lr-heatmap-scale-hi", "rgb(200, 0, 0)");
    await waitUntil(() => draws > 0, "the theme repaint", { timeout: 5000 });
  });
});

describe("visibility-gated canvas redraws", () => {
  it('repaints both calendar axes when the inherited locale changes', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div lang="en-US" style="inline-size: 180px; overflow: auto;">
        <lr-heatmap .data=${{ kind: 'calendar', weekdayLabelWidth: 64, days: [
          { date: '2026-01-01', value: 2 }, { date: '2026-02-01', value: 5 },
          { date: '2026-02-22', value: 3 },
        ] }}></lr-heatmap>
      </div>
    `);
    const el = wrapper.querySelector<LyraHeatmap>('lr-heatmap')!;
    await settleLayout();
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    const context = canvas.getContext('2d')!;
    const original = context.fillText;
    const labels: string[] = [];
    context.fillText = (text, ...args) => {
      labels.push(text);
      original.call(context, text, ...args);
    };
    const axes = (locale: string): string[] => {
      const months = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
      const weekdays = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
      return [
        months.format(Date.UTC(2026, 0, 1)),
        months.format(Date.UTC(2026, 1, 1)),
        weekdays.format(Date.UTC(2026, 1, 2)),
      ];
    };
    try {
      el.cellSize = 24;
      await el.updateComplete;
      expect(labels).to.include.members(axes('en-US'));
      wrapper.scrollLeft = 30;
      expect(wrapper.scrollLeft).to.equal(30);
      labels.length = 0;
      const expected = axes('fr-FR');
      wrapper.lang = 'fr-FR';
      await waitUntil(() => expected.every(label => labels.includes(label)), 'both inherited-locale axes repaint');
      expect(el.locale).to.equal('');
      expect(el.shadowRoot!.querySelector('canvas') === canvas).to.equal(true);
      expect(wrapper.scrollLeft).to.equal(30);
    } finally {
      context.fillText = original;
    }
  });

  it("redraws canvas-derived labels when the effective locale changes", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        locale="en-US"
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    await el.updateComplete;

    let draws = 0;
    const instrumented = el as unknown as { draw(): void };
    const realDraw = instrumented.draw.bind(el);
    instrumented.draw = () => {
      draws++;
      realDraw();
    };

    el.locale = "de-DE";
    await el.updateComplete;
    expect(draws, "locale-derived canvas text is repainted").to.equal(1);
  });

  it("coalesces hidden invalidations into one draw when the heatmap becomes visible", async () => {
    const originalIntersectionObserver = window.IntersectionObserver;
    let callback: IntersectionObserverCallback | undefined;
    let observed = false;
    let disconnected = false;
    class TestIntersectionObserver {
      constructor(next: IntersectionObserverCallback) {
        callback = next;
      }
      observe(target: Element): void {
        observed = target.localName === "lr-heatmap";
      }
      unobserve(): void {}
      disconnect(): void {
        disconnected = true;
      }
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
      readonly root = null;
      readonly rootMargin = "0px";
      readonly thresholds = [0];
    }
    window.IntersectionObserver =
      TestIntersectionObserver as unknown as typeof IntersectionObserver;

    let el: LyraHeatmap | undefined;
    try {
      const wrapper = await fixture<HTMLDivElement>(html`<div><lr-heatmap></lr-heatmap><button type="button">Other</button></div>`);
      el = wrapper.querySelector('lr-heatmap')!;
      setMatrixData(el, { rowLabels: ["row"] });
      setMatrixData(el, { colLabels: ["column"] });
      setMatrixData(el, { values: [[1]] });
      await el.updateComplete;
      const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('canvas')!;
      await focusByKeyboard(canvas);
      expect(
        callback !== undefined,
        "the owner-window visibility observer is installed"
      ).to.equal(true);
      expect(observed, "the observer watches the heatmap host").to.equal(true);

      callback!(
        [
          { target: el, isIntersecting: false } as unknown as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver
      );
      let draws = 0;
      const instrumented = el as unknown as { draw(): void };
      const realDraw = instrumented.draw.bind(el);
      instrumented.draw = () => {
        draws++;
        realDraw();
      };

      setMatrixData(el, { values: [[2]] });
      await el.updateComplete;
      el.annotations = [{ row: 0, col: 0, label: "changed while hidden" }];
      await el.updateComplete;
      el.refreshTheme();
      canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      await el.updateComplete;
      await focusByKeyboard(wrapper.querySelector('button')!);
      expect(draws, "hidden data and theme changes do no canvas work").to.equal(
        0
      );

      callback!(
        [
          { target: el, isIntersecting: false } as unknown as IntersectionObserverEntry,
          { target: el, isIntersecting: true } as unknown as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver
      );
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve())
      );
      expect(
        draws,
        "all hidden invalidations coalesce into the visibility-entry draw"
      ).to.equal(1);

      el.remove();
      expect(
        disconnected,
        "the visibility observer is disconnected with its host"
      ).to.equal(true);
    } finally {
      el?.remove();
      window.IntersectionObserver = originalIntersectionObserver;
    }
  });

  it("ignores a retired visibility observer after reconnecting before new data is painted", async () => {
    const originalIntersectionObserver = window.IntersectionObserver;
    const records: Array<{
      callback: IntersectionObserverCallback;
      disconnected: boolean;
      observer: IntersectionObserver;
    }> = [];
    class TestIntersectionObserver {
      readonly record: (typeof records)[number];
      constructor(callback: IntersectionObserverCallback) {
        this.record = {
          callback,
          disconnected: false,
          observer: this as unknown as IntersectionObserver,
        };
        records.push(this.record);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {
        this.record.disconnected = true;
      }
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
      readonly root = null;
      readonly rootMargin = "0px";
      readonly thresholds = [0];
    }
    window.IntersectionObserver =
      TestIntersectionObserver as unknown as typeof IntersectionObserver;

    let el: LyraHeatmap | undefined;
    try {
      el = (await fixture(
        html`<lr-heatmap cell-size="20"></lr-heatmap>`
      )) as LyraHeatmap;
      setMatrixData(el, { rowLabels: ["row"] });
      setMatrixData(el, { colLabels: ["column"] });
      setMatrixData(el, { values: [[1]] });
      el.cellColor = (_pos, value) =>
        value === 1 ? "rgb(1, 2, 3)" : "rgb(4, 5, 6)";
      await el.updateComplete;

      const originalCanvas = el.shadowRoot!.querySelector(
        "canvas"
      ) as HTMLCanvasElement;
      expect(pixelRgb(originalCanvas.getContext("2d")!, 70, 30)).to.deep.equal([
        1, 2, 3,
      ]);
      const parent = el.parentElement!;
      el.remove();
      expect(records[0]!.disconnected).to.equal(true);
      parent.append(el);
      await el.updateComplete;
      expect(records.length).to.equal(2);

      records[0]!.callback(
        [
          { target: el, isIntersecting: false } as unknown as IntersectionObserverEntry,
        ],
        records[0]!.observer
      );
      setMatrixData(el, { values: [[2]] });
      await el.updateComplete;

      const canvas = el.shadowRoot!.querySelector(
        "canvas"
      ) as HTMLCanvasElement;
      expect(pixelRgb(canvas.getContext("2d")!, 70, 30)).to.deep.equal([
        4, 5, 6,
      ]);
    } finally {
      el?.remove();
      window.IntersectionObserver = originalIntersectionObserver;
    }
  });
});

describe("coverage: draw guard branches", () => {
  it("scheduleDraw(): coalesces multiple calls into a single pending animation frame", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    await el.updateComplete;
    let rafCalls = 0;
    const originalRaf = window.requestAnimationFrame;
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      rafCalls++;
      return originalRaf(cb);
    }) as typeof window.requestAnimationFrame;
    try {
      const instrumented = el as unknown as { scheduleDraw(): void };
      instrumented.scheduleDraw();
      instrumented.scheduleDraw();
      instrumented.scheduleDraw();
    } finally {
      window.requestAnimationFrame = originalRaf;
    }
    expect(rafCalls).to.equal(1);
  });

  it("drawMatrix(): no-ops before the canvas has ever been rendered (defensive early return)", () => {
    const el = document.createElement("lr-heatmap") as unknown as {
      drawMatrix(): void;
    };
    expect(() => el.drawMatrix()).to.not.throw();
  });

  it("drawMatrix(): no-ops when the canvas 2D context is unavailable", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[1]] });
    await el.updateComplete;
    const original = HTMLCanvasElement.prototype.getContext;
    // Force a null 2D context to exercise the defensive early return.
    HTMLCanvasElement.prototype.getContext = () => null;
    try {
      expect(() =>
        (el as unknown as { drawMatrix(): void }).drawMatrix()
      ).to.not.throw();
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
    }
  });

  it("drawMatrix(): falls back to a 1x device pixel ratio when window.devicePixelRatio is falsy", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[5]] });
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
      (el as unknown as { drawMatrix(): void }).drawMatrix();
    } finally {
      if (originalDescriptor)
        Object.defineProperty(window, "devicePixelRatio", originalDescriptor);
      else
        delete (window as unknown as Record<string, unknown>)["devicePixelRatio"];
    }
    // With dpr forced to 1 (0 || 1), canvas.width equals the CSS width exactly.
    expect(canvas.width).to.equal(parseInt(canvas.style.width, 10));
  });

  it("matrix mode: falls back to the PAD_LEFT + cols*cellSize formula for fitToWidth when the host has no measured width (e.g. display: none)", async () => {
    const el = (await fixture(
      html`<lr-heatmap
        fit-to-width
        style="display: none"
        cell-size="10"
      ></lr-heatmap>`
    )) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x", "y"] });
    setMatrixData(el, { values: [[1, 2]] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    // clientWidth is 0 while hidden -> falls back to PAD_LEFT(60) + 2*cellSize(10) = 80.
    expect(parseInt(canvas.style.width, 10)).to.equal(80);
  });

  it("draw(): marks the pending-redraw flag without painting when invoked directly while canvasVisible is already false", async () => {
    // requestDraw() (the only real caller) already guards on the same
    // condition before ever calling draw() -- this exercises draw()'s own
    // redundant internal guard directly, the same casting pattern the other
    // tests in this describe block use for defensive/unreachable-via-the-
    // public-API branches.
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[1]] });
    await el.updateComplete;
    const internals = el as unknown as {
      draw(): void;
      canvasVisible: boolean;
      drawDirty: boolean;
    };
    internals.canvasVisible = false;
    internals.drawDirty = false;
    internals.draw();
    expect(internals.drawDirty).to.equal(true);
    internals.canvasVisible = true;
  });
});

describe("owner-window drawing runtime after adoption", () => {
  it("rebinds observers, DPR queries, frames, computed styles, and scratch canvases to the current owner", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["row"] });
    setMatrixData(el, { colLabels: ["column"] });
    setMatrixData(el, { values: [[1]] });
    el.colorSteps = ["red", "blue"];
    await el.updateComplete;

    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    const frameWindow = iframe.contentWindow!;
    const frameDocument = iframe.contentDocument!;

    interface ResizeRecord {
      callback: ResizeObserverCallback;
      disconnected: boolean;
    }
    interface QueryRecord {
      media: string;
      listeners: Set<EventListenerOrEventListenerObject>;
      removals: number;
    }
    const resizeRecords: ResizeRecord[] = [];
    const queryRecords: QueryRecord[] = [];
    const frameCallbacks = new Map<number, FrameRequestCallback>();
    const canceledFrames: number[] = [];
    let nextFrame = 1;
    let computedStyleCalls = 0;
    let scratchCanvasCreations = 0;

    class FrameResizeObserver {
      readonly record: ResizeRecord;
      constructor(callback: ResizeObserverCallback) {
        this.record = { callback, disconnected: false };
        resizeRecords.push(this.record);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {
        this.record.disconnected = true;
      }
    }

    const originals = {
      resizeObserver: frameWindow.ResizeObserver,
      matchMedia: frameWindow.matchMedia,
      requestAnimationFrame: frameWindow.requestAnimationFrame,
      cancelAnimationFrame: frameWindow.cancelAnimationFrame,
      getComputedStyle: frameWindow.getComputedStyle,
      createElement: frameDocument.createElement,
      devicePixelRatio: Object.getOwnPropertyDescriptor(
        frameWindow,
        "devicePixelRatio"
      ),
    };
    const realGetComputedStyle = frameWindow.getComputedStyle.bind(frameWindow);
    const realCreateElement = frameDocument.createElement.bind(frameDocument);

    try {
      (
        frameWindow as unknown as { ResizeObserver: typeof ResizeObserver }
      ).ResizeObserver =
        FrameResizeObserver as unknown as typeof ResizeObserver;
      frameWindow.matchMedia = ((media: string) => {
        const record: QueryRecord = {
          media,
          listeners: new Set(),
          removals: 0,
        };
        queryRecords.push(record);
        return {
          media,
          matches: false,
          onchange: null,
          addEventListener: (
            _type: string,
            listener: EventListenerOrEventListenerObject
          ) => {
            record.listeners.add(listener);
          },
          removeEventListener: (
            _type: string,
            listener: EventListenerOrEventListenerObject
          ) => {
            if (record.listeners.delete(listener)) record.removals++;
          },
          addListener: () => {},
          removeListener: () => {},
          dispatchEvent: () => true,
        } as MediaQueryList;
      }) as typeof frameWindow.matchMedia;
      frameWindow.requestAnimationFrame = ((callback: FrameRequestCallback) => {
        const handle = nextFrame++;
        frameCallbacks.set(handle, callback);
        return handle;
      }) as typeof frameWindow.requestAnimationFrame;
      frameWindow.cancelAnimationFrame = ((handle: number) => {
        canceledFrames.push(handle);
        frameCallbacks.delete(handle);
      }) as typeof frameWindow.cancelAnimationFrame;
      frameWindow.getComputedStyle = ((
        element: Element,
        pseudo?: string | null
      ) => {
        computedStyleCalls++;
        return realGetComputedStyle(element, pseudo);
      }) as typeof frameWindow.getComputedStyle;
      frameDocument.createElement = ((
        name: string,
        options?: ElementCreationOptions
      ) => {
        if (name.toLowerCase() === "canvas") scratchCanvasCreations++;
        return realCreateElement(name, options);
      }) as typeof frameDocument.createElement;
      Object.defineProperty(frameWindow, "devicePixelRatio", {
        configurable: true,
        value: 2,
      });

      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      await el.updateComplete;
      expect(resizeRecords.length).to.equal(1);
      const firstDprQuery = queryRecords.find((record) =>
        record.media.includes("resolution: 2dppx")
      );
      expect(firstDprQuery !== undefined).to.be.true;

      const staleResize = resizeRecords[0]!;
      const staleQuery = firstDprQuery!;
      const staleQueryListeners = [...staleQuery.listeners];
      staleResize.callback([], {} as ResizeObserver);
      const firstRequest = (
        el as unknown as {
          drawFrameRequest?: { owner: Window; handle: number };
        }
      ).drawFrameRequest!;
      expect(firstRequest.owner === frameWindow).to.equal(true);
      const staleFrame = frameCallbacks.get(firstRequest.handle)!;

      el.remove();
      expect(staleResize.disconnected).to.be.true;
      expect(staleQuery.removals).to.equal(1);
      expect(canceledFrames).to.include(firstRequest.handle);

      frameDocument.body.append(el);
      await el.updateComplete;
      expect(resizeRecords.length).to.equal(2);
      const queryCount = queryRecords.length;
      staleResize.callback([], {} as ResizeObserver);
      for (const listener of staleQueryListeners) {
        const event = new frameWindow.Event("change");
        if (typeof listener === "function") listener(event);
        else listener.handleEvent(event);
      }
      staleFrame(0);
      expect(queryRecords.length).to.equal(queryCount);
      expect(
        (
          el as unknown as {
            drawFrameRequest?: { owner: Window; handle: number };
          }
        ).drawFrameRequest === undefined
      ).to.be.true;

      const currentResize = resizeRecords[1]!;
      currentResize.callback([], {} as ResizeObserver);
      const currentRequest = (
        el as unknown as {
          drawFrameRequest?: { owner: Window; handle: number };
        }
      ).drawFrameRequest!;
      const currentFrame = frameCallbacks.get(currentRequest.handle)!;
      frameCallbacks.delete(currentRequest.handle);
      currentFrame(10);

      const canvas = el.shadowRoot!.querySelector(
        "canvas"
      ) as HTMLCanvasElement;
      expect(canvas.width).to.equal(parseInt(canvas.style.width, 10) * 2);
      expect(canvas.height).to.equal(parseInt(canvas.style.height, 10) * 2);
      expect(computedStyleCalls).to.be.greaterThan(0);
      expect(scratchCanvasCreations).to.be.greaterThan(0);

      currentResize.callback([], {} as ResizeObserver);
      const pending = (
        el as unknown as {
          drawFrameRequest?: { owner: Window; handle: number };
        }
      ).drawFrameRequest!;
      el.remove();
      expect(currentResize.disconnected).to.be.true;
      expect(canceledFrames).to.include(pending.handle);
      const currentDprQuery = [...queryRecords]
        .reverse()
        .find((record) => record.media.includes("resolution: 2dppx"));
      expect(currentDprQuery?.removals).to.equal(1);
    } finally {
      el.remove();
      (
        frameWindow as unknown as { ResizeObserver: typeof ResizeObserver }
      ).ResizeObserver = originals.resizeObserver;
      frameWindow.matchMedia = originals.matchMedia;
      frameWindow.requestAnimationFrame = originals.requestAnimationFrame;
      frameWindow.cancelAnimationFrame = originals.cancelAnimationFrame;
      frameWindow.getComputedStyle = originals.getComputedStyle;
      frameDocument.createElement = originals.createElement;
      if (originals.devicePixelRatio) {
        Object.defineProperty(
          frameWindow,
          "devicePixelRatio",
          originals.devicePixelRatio
        );
      } else {
        delete (frameWindow as unknown as { devicePixelRatio?: number })
          .devicePixelRatio;
      }
      iframe.remove();
    }
  });
});

describe('coverage: selectedCellDescription resolves to "" for an unresolvable selectedCell', () => {
  it("calendar mode: selectedCell without a date", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    el.selectedCell = { row: 0, col: 0 };
    await el.updateComplete;
    expect(el.getAttribute("aria-label")).to.not.include("Selected");
  });

  it("calendar mode: selectedCell date outside the built grid", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    el.selectedCell = { date: "2099-01-01" };
    await el.updateComplete;
    expect(el.getAttribute("aria-label")).to.not.include("Selected");
  });

  it("matrix mode: selectedCell missing both row and col", async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["a"] });
    setMatrixData(el, { colLabels: ["x"] });
    setMatrixData(el, { values: [[5]] });
    el.selectedCell = {};
    await el.updateComplete;
    expect(el.getAttribute("aria-label")).to.not.include("Selected");
  });
});

describe("coverage: calendar full-draw cellColor/colorSteps/focus-ring", () => {
  it("calendar mode: a cellColor override is used for the matching day during a full draw", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .cellColor=${(_pos: unknown, value: number) =>
          value === 5 ? "rgb(255, 0, 255)" : undefined}
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    const pixel = ctx.getImageData(
      Math.round(33 * dpr),
      Math.round(21 * dpr),
      1,
      1
    ).data;
    expect(pixel[0]).to.equal(255);
    expect(pixel[1]).to.equal(0);
    expect(pixel[2]).to.equal(255);
  });

  it("calendar mode: colorSteps buckets a day linearly across the discrete steps during a full draw", async () => {
    const el = (await fixture(html`
      <lr-heatmap
        .colorSteps=${["#ff0000", "#00ff00", "#0000ff"]}
        .data=${{ kind: "calendar", days: [] }}
      ></lr-heatmap>
    `)) as LyraHeatmap;
    setCalendarData(el, {
      days: [
        { date: "2026-03-01", value: 1 }, // week 0, weekday 0 -- range low end
        { date: "2026-03-08", value: 100 }, // week 1, weekday 0 -- range high end
      ],
    });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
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

  it("calendar mode: a full redraw (not just the focus-ring fast path) also strokes the keyboard focus ring while focusedCell is set", async () => {
    const el = (await fixture(
      html`<lr-heatmap .data=${{ kind: "calendar", days: [] }}></lr-heatmap>`
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: "2026-03-01", value: 5 }] });
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    ); // sets focusedCell (fast path)
    await el.updateComplete;

    type Internals = { drawCalendar(): void };
    const internals = el as unknown as Internals;
    let fullDraws = 0;
    const original = internals.drawCalendar.bind(el);
    internals.drawCalendar = () => {
      fullDraws++;
      original();
    };

    el.annotations = [{ date: "2026-03-01", label: "x" }]; // any non-focus change forces a full draw()
    await el.updateComplete;
    // Proves drawCalendar() ran its full pass (not just repaintCalendarFocusCell) while
    // focusedCell was still set, exercising its own focus-ring block.
    expect(fullDraws).to.equal(1);
  });
});
