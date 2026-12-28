import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-image-viewer.js';
import type { LyraImageViewer, LyraImageRotation } from '../../lr-image-viewer.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import type { LyraPanZoom } from '../pan-zoom/pan-zoom.class.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { PNG_SRC, LOADABLE_PNG, stubImageLoad } from '../../../../test/image-viewer-fixtures.js';

expectLocaleFallback('ar-EG', [
  'imageViewerLabel',
  'imageViewerFitLabel',
  'imageViewerFitContain',
  'imageViewerFitWidth',
  'imageViewerFitActual',
  'imageViewerRotate',
  'imageViewerAnnotate',
  'zoomableFrameLabel',
  'zoomControls',
  'zoomOut',
  'resetZoom',
  'pdfViewerCurrentZoom',
  'zoomIn',
  'imageViewerHighlightsLabel',
  'imageViewerUnlabeledHighlight',
  'imageViewerFailedToLoad',
]);

function assertiveAnnouncements(): string[] {
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`
  );
  return sink
    ? Array.from(sink.children, (child) => child.textContent ?? "")
    : [];
}

describe("defaults", () => {
  it("defaults to empty src/name/alt, fit contain, zoom 1, rotation 0, not annotatable", async () => {
    const el = (await fixture(
      html`<lr-image-viewer></lr-image-viewer>`
    )) as LyraImageViewer;
    expect(el.src).to.equal("");
    expect(el.name).to.equal("");
    expect(el.alt).to.be.undefined;
    expect(el.fit).to.equal("contain");
    expect(el.zoom).to.equal(1);
    expect(el.rotation).to.equal(0);
    expect(el.annotatable).to.be.false;
    expect(el.highlights).to.deep.equal([]);
    expect(el.activeHighlightId).to.be.null;
    expect(el.anchor).to.be.null;
  });

  it("renders an empty-state message when there is no src", async () => {
    const el = (await fixture(
      html`<lr-image-viewer></lr-image-viewer>`
    )) as LyraImageViewer;
    expect(el.shadowRoot!.querySelector(".empty-note")!.textContent).to.equal(
      "No image to display."
    );
  });
});

describe("image loading", () => {
  it("renders the img with a safe src and emits lr-load with natural dimensions", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC} name="Chart"></lr-image-viewer>`
    )) as LyraImageViewer;
    const img = el.shadowRoot!.querySelector("img") as HTMLImageElement;
    expect(img.src).to.equal(PNG_SRC);
    const eventPromise = oneEvent(el, "lr-load");
    await stubImageLoad(el, 800, 600);
    const event = await eventPromise;
    expect(event.detail).to.deep.equal({
      naturalWidth: 800,
      naturalHeight: 600,
    });
  });

  it("renders a neutral error and appends repeated image failures to the light-DOM sink", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
    )) as LyraImageViewer;
    const img = el.shadowRoot!.querySelector("img") as HTMLImageElement;
    const eventPromise = oneEvent(el, "lr-render-error");
    img.dispatchEvent(new Event("error"));
    await eventPromise;
    expect(el.shadowRoot!.querySelector('[part="error"]')).to.exist;
    expect(
      el.shadowRoot!.querySelector('[part="error"]')!.getAttribute("role")
    ).to.equal(null);
    expect(assertiveAnnouncements()).to.deep.equal([
      "The image failed to load.",
    ]);

    el.src = "https://example.test/photo-2.png";
    await el.updateComplete;
    const second = el.shadowRoot!.querySelector("img") as HTMLImageElement;
    const repeatedEvent = oneEvent(el, "lr-render-error");
    second.dispatchEvent(new Event("error"));
    await repeatedEvent;
    expect(assertiveAnnouncements()).to.deep.equal([
      "The image failed to load.",
      "The image failed to load.",
    ]);
  });

  it("announces once when a mounted viewer's src is replaced by an unsafe URL", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
    )) as LyraImageViewer;
    const before = assertiveAnnouncements().length;
    el.src = "javascript:alert(1)";
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("img") == null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="error"]')).to.exist;
    await waitUntil(() => assertiveAnnouncements().length === before + 1, "unsafe replacement is announced");
    expect(assertiveAnnouncements().at(-1)).to.equal("The image failed to load.");
  });

  it("renders the empty state and never sets an img src for an unsafe src", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src="javascript:alert(1)"></lr-image-viewer>`
    )) as LyraImageViewer;
    expect(el.shadowRoot!.querySelector("img") == null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="error"]')).to.exist;
    expect(
      assertiveAnnouncements(),
      "an already-invalid mount is not a live transition"
    ).to.deep.equal([]);
  });

  it("falls back alt to name, and lets an explicit empty alt mark the image decorative", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC} name="Chart"></lr-image-viewer>`
    )) as LyraImageViewer;
    expect(
      (el.shadowRoot!.querySelector("img") as HTMLImageElement).alt
    ).to.equal("Chart");
    el.alt = "";
    await el.updateComplete;
    expect(
      (el.shadowRoot!.querySelector("img") as HTMLImageElement).alt
    ).to.equal("");
  });

  it("uses an explicitly provided non-empty alt instead of the name fallback", async () => {
    const el = (await fixture(
      html`<lr-image-viewer
        src=${PNG_SRC}
        name="Chart"
        alt="Custom alt text"
      ></lr-image-viewer>`
    )) as LyraImageViewer;
    expect(
      (el.shadowRoot!.querySelector("img") as HTMLImageElement).alt
    ).to.equal("Custom alt text");
  });
});

describe("zoom, rotation, and fit", () => {
  it('keeps zoom actions idle before a frame exists', () => {
    const el = document.createElement('lr-image-viewer');
    el.zoomIn();
    el.zoomOut();
    el.resetZoom();
    expect(el.zoom).to.equal(1);
  });

  it("delegates zoomIn/zoomOut/resetZoom to the embedded pan-zoom surface and stays in sync", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
    )) as LyraImageViewer;
    el.zoomIn();
    await el.updateComplete;
    expect(el.zoom).to.equal(1.25);
    el.zoomOut();
    await el.updateComplete;
    expect(el.zoom).to.equal(1);
    el.resetZoom();
    await el.updateComplete;
    expect(el.zoom).to.equal(1);
  });

  it("steps from a zoom, step and maximum assigned in the same task", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
    )) as LyraImageViewer;
    el.zoom = 2;
    el.zoomIn();
    expect(el.zoom).to.equal(2.25);
    el.zoomStep = 0.5;
    el.maxZoom = 2.5;
    el.zoomIn();
    el.zoomIn();
    expect(el.zoom).to.equal(2.5);
    el.zoom = 1.5;
    el.zoomOut();
    await el.updateComplete;
    expect(el.zoom).to.equal(1);
  });

  it("emits lr-zoom-change when zoom changes via the embedded frame", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
    )) as LyraImageViewer;
    const eventPromise = oneEvent(el, "lr-zoom-change");
    el.zoomIn();
    const event = await eventPromise;
    expect(event.detail).to.deep.equal({ zoom: 1.25 });
  });

  it("passes min-zoom/max-zoom/zoom-step through to the embedded lr-pan-zoom, mirroring lr-lightbox", async () => {
    const el = (await fixture(html`
      <lr-image-viewer
        src=${PNG_SRC}
        min-zoom="0.25"
        max-zoom="8"
        zoom-step="0.5"
      ></lr-image-viewer>
    `)) as LyraImageViewer;
    await el.updateComplete;
    expect(el.minZoom).to.equal(0.25);
    expect(el.maxZoom).to.equal(8);
    expect(el.zoomStep).to.equal(0.5);
    const frame = el.shadowRoot!.querySelector("lr-pan-zoom") as LyraPanZoom;
    expect(frame.minZoom).to.equal(0.25);
    expect(frame.maxZoom).to.equal(8);
    expect(frame.zoomStep).to.equal(0.5);
  });

  it("rotate() advances 90deg clockwise and wraps at 360, emitting lr-rotation-change", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
    )) as LyraImageViewer;
    const first = oneEvent(el, "lr-rotation-change");
    el.rotate();
    expect((await first).detail).to.deep.equal({ rotation: 90 });
    el.rotate();
    el.rotate();
    el.rotate();
    await el.updateComplete;
    expect(el.rotation).to.equal(0);
  });

  // Regression coverage for the shared finite-number normalization layer (`src/internal/numbers.ts`)
  // -- a non-finite/negative/non-multiple-of-90 `rotation` used to reach the CSS
  // `rotate(${rotation}deg)` transform and the pointer-to-image coordinate math unnormalized.
  it("normalizes a non-finite/non-right-angle rotation to the nearest supported 90-degree step", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
    )) as LyraImageViewer;

    el.rotation = Number.NaN as LyraImageRotation;
    await el.updateComplete;
    let wrapper = el.shadowRoot!.querySelector(
      '[part="image-wrapper"]'
    ) as HTMLElement;
    expect(wrapper.style.transform).to.equal("rotate(0deg)");

    el.rotation = 45 as LyraImageRotation;
    await el.updateComplete;
    wrapper = el.shadowRoot!.querySelector(
      '[part="image-wrapper"]'
    ) as HTMLElement;
    expect(wrapper.style.transform).to.equal("rotate(90deg)");

    el.rotation = -90 as LyraImageRotation;
    await el.updateComplete;
    wrapper = el.shadowRoot!.querySelector(
      '[part="image-wrapper"]'
    ) as HTMLElement;
    expect(wrapper.style.transform).to.equal("rotate(270deg)");

    // A runtime string is not numerically coerced: it resets to the unrotated default.
    el.rotation = "90" as unknown as LyraImageRotation;
    await el.updateComplete;
    expect(el.rotation).to.equal(0);
    wrapper = el.shadowRoot!.querySelector(
      '[part="image-wrapper"]'
    ) as HTMLElement;
    expect(wrapper.style.transform).to.equal("rotate(0deg)");
  });

  it("rotate() normalizes an already-invalid rotation before stepping instead of propagating NaN", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
    )) as LyraImageViewer;
    el.rotation = Number.NaN as LyraImageRotation;
    await el.updateComplete;
    const event = oneEvent(el, "lr-rotation-change");
    el.rotate();
    expect((await event).detail).to.deep.equal({ rotation: 90 });
  });

  it("emits lr-fit-change when fit is reassigned after first render", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
    )) as LyraImageViewer;
    const eventPromise = oneEvent(el, "lr-fit-change");
    el.fit = "actual";
    const event = await eventPromise;
    expect(event.detail).to.deep.equal({ fit: "actual" });
  });

  it("updates fit from the toolbar select and emits lr-fit-change", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
    )) as LyraImageViewer;
    const select = el.shadowRoot!.querySelector(
      '[part="fit-control"]'
    ) as HTMLSelectElement;
    select.value = "width";
    const eventPromise = oneEvent(el, "lr-fit-change");
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect((await eventPromise).detail).to.deep.equal({ fit: "width" });
    expect(el.fit).to.equal("width");
  });
});

describe("region highlights", () => {
  const highlights: LyraHighlight[] = [
    {
      id: "h1",
      anchor: { kind: "region", rect: { x: 10, y: 10, width: 20, height: 15 } },
      label: "Zone A",
    },
    {
      id: "h2",
      anchor: { kind: "region", rect: { x: 50, y: 50, width: 10, height: 10 } },
    },
  ];

  it("renders one focusable button per region highlight, named by label or an indexed fallback", async () => {
    const el = (await fixture(
      html`<lr-image-viewer
        src=${PNG_SRC}
        .highlights=${highlights}
      ></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const boxes = [
      ...el.shadowRoot!.querySelectorAll('[part="highlight"]'),
    ] as HTMLButtonElement[];
    expect(boxes.length).to.equal(2);
    expect(boxes[0]!.getAttribute("aria-label")).to.equal("Zone A");
    expect(boxes[1]!.getAttribute("aria-label")).to.include("2");
  });

  it("marks the active highlight with data-active and emits lr-highlight-activate on click", async () => {
    const el = (await fixture(
      html`<lr-image-viewer
        src=${PNG_SRC}
        .highlights=${highlights}
        active-highlight-id="h1"
      ></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const boxes = [
      ...el.shadowRoot!.querySelectorAll('[part="highlight"]'),
    ] as HTMLButtonElement[];
    expect(boxes[0]!.hasAttribute("data-active")).to.be.true;
    expect(boxes[1]!.hasAttribute("data-active")).to.be.false;
    const eventPromise = oneEvent(el, "lr-highlight-activate");
    boxes[1]!.click();
    expect((await eventPromise).detail).to.deep.equal({ highlightId: "h2" });
    await el.updateComplete;
    expect(el.activeHighlightId).to.equal("h2");
  });

  it("mixes a highlight hover and pressed fill from its own tone, and makes pressed the stronger step", async () => {
    // The interaction state used to be a brightness filter, which needed no knowledge of the fill
    // and so could not be got wrong per tone -- but it also dragged [part="highlight-label"]'s text
    // with it, and did nothing at all to a white fill. A colour mix fixes both and introduces the
    // one risk worth a test: mixing from the untoned default would flatten every toned box to brand
    // the moment the pointer arrived.
    //
    // LOADABLE_PNG, not PNG_SRC: this is the one highlight test that samples computed style across
    // an `await`, so it is the one that PNG_SRC's eventual load failure could tear the frame out
    // from under (see the constant's own comment).
    const el = (await fixture(
      html`<lr-image-viewer
        src=${LOADABLE_PNG}
        .highlights=${[
          {
            id: "plain",
            anchor: {
              kind: "region",
              rect: { x: 10, y: 10, width: 20, height: 15 },
            },
          },
          {
            id: "danger",
            anchor: {
              kind: "region",
              rect: { x: 50, y: 50, width: 20, height: 15 },
            },
            tone: "danger",
          },
        ]}
      ></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const boxes = [
      ...el.shadowRoot!.querySelectorAll('[part="highlight"]'),
    ] as HTMLElement[];
    expect(boxes.length).to.equal(2);

    const plainFill = getComputedStyle(boxes[0]!).backgroundColor;
    const dangerFill = getComputedStyle(boxes[1]!).backgroundColor;
    expect(plainFill, "the untoned fill is not empty").to.not.equal("");
    expect(
      dangerFill,
      "the danger tone supplies its own fill for the mixes to read"
    ).to.not.equal(plainFill);

    // Re-query rather than close over `boxes[1]`, and assert the sample is a real resolved colour:
    // getComputedStyle() on a *detached* element resolves every property to '', so a stale
    // reference does not throw -- it silently turns "hover differs from resting" into
    // "'' differs from a colour" (a pass for the wrong reason) and the next comparison into
    // "'' equals ''" (a failure that names the wrong defect). Both guards below keep any future
    // mid-test teardown loud and correctly attributed instead.
    const readDangerFill = (label: string): string => {
      const live = [
        ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="highlight"]'),
      ];
      expect(
        live.length,
        `the highlight layer is still rendered (${label})`
      ).to.equal(2);
      const value = getComputedStyle(live[1]!).backgroundColor;
      expect(value, `the ${label} fill resolves to a real colour`).to.not.equal(
        ""
      );
      return value;
    };
    // The load event above is a stub, so the image itself may not have been laid out yet.
    await waitUntil(
      () => boxes[1]!.getBoundingClientRect().width > 0,
      "the highlight has real geometry to point at"
    );
    const resting = readDangerFill("resting");
    // A non-throwing companion to readDangerFill() for polling: a `waitUntil` predicate that
    // throws turns into an unhandled rejection instead of a named failure, so the guarded reader
    // above stays the one that produces the value the assertions compare.
    const peekDangerFill = (): string => {
      const live =
        el.shadowRoot!.querySelectorAll<HTMLElement>('[part="highlight"]');
      return live.length === 2 ? getComputedStyle(live[1]!).backgroundColor : "";
    };
    try {
      // `sendMouse` resolves when the synthesized command completes, NOT when the browser has
      // processed the resulting native pointer event and recomputed `:hover`/`:active` -- and a
      // late layout settle can move the box out from under an already-dispatched position. Land
      // the pointer with hoverUntilMatched() (it re-reads the rect and re-dispatches until
      // `:hover` really matches), then poll the rendered fill; a synchronous read straight after
      // `sendMouse` is the race documented in docs/agents/testing.md.
      await hoverUntilMatched(
        boxes[1]!,
        "the danger highlight never took the pointer"
      );
      await waitUntil(
        () => peekDangerFill() !== resting,
        "hovering the danger highlight never moved its fill off resting"
      );
      const hovered = readDangerFill("hover");
      expect(
        hovered,
        "hover moves the highlight off its resting fill"
      ).to.not.equal(resting);

      await sendMouse({ type: "down" });
      await waitUntil(
        () => peekDangerFill() !== hovered,
        "pressing the danger highlight never moved its fill past hover"
      );
      const pressed = readDangerFill("pressed");
      expect(
        pressed,
        "pressed is a further step, not a repeat of hover"
      ).to.not.equal(hovered);
      await sendMouse({ type: "up" });
    } finally {
      await resetMouse();
    }
    expect(
      el.shadowRoot!.querySelectorAll('[part="error"]').length,
      "the loadable src kept the frame out of the error state for the whole test"
    ).to.equal(0);
  });

  it('positions highlight boxes with physical left/top under dir="rtl" so they stay over the non-mirroring image', async () => {
    const el = (await fixture(
      html`<lr-image-viewer
        dir="rtl"
        src=${PNG_SRC}
        .highlights=${highlights}
      ></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const box = el.shadowRoot!.querySelector(
      '[part="highlight"]'
    ) as HTMLElement;
    expect(box.style.left).to.equal("10%");
    expect(box.style.top).to.equal("10%");
    expect(box.style.getPropertyValue("inset-inline-start")).to.equal("");
  });

  it("anchors a highlight label to its parent box's physical left edge in both ltr and rtl", async () => {
    // The parent [part="highlight"] box is deliberately physically positioned (left/top, never
    // inset-inline-start) because the underlying raster never mirrors under RTL. The label used
    // to use inset-inline-start:0, which under dir="rtl" resolves to the box's physical *right*
    // edge -- detaching the label from its non-mirroring parent's left edge while the parent
    // itself stayed put. Widen the box (via an outer ::part() override in the light DOM, which
    // always wins over the component's own internal rule) well past the label's own content
    // width, so a left-vs-right flush produces an unmistakable geometry difference instead of the
    // ~2px border/padding noise the default icon-button-size floor leaves between box and label.
    //
    // The override lives on document.head, not inside the fixture, and each `lr-image-viewer` is
    // fixtured directly (not through a wrapper <div>) -- fixturing a plain wrapper only awaits its
    // own nextFrame(), not the nested custom element's first Lit update (see stubImageLoad's own
    // comment above for the same trap), which left `[part="highlight-label"]` unrendered yet.
    const styleOverride = document.createElement("style");
    styleOverride.textContent =
      "lr-image-viewer::part(highlight) { inline-size: 200px !important; }";
    document.head.appendChild(styleOverride);
    try {
      for (const dir of ["ltr", "rtl"] as const) {
        const el = (await fixture(
          html`<lr-image-viewer
            dir=${dir}
            src=${PNG_SRC}
            .highlights=${highlights}
          ></lr-image-viewer>`
        )) as LyraImageViewer;
        await stubImageLoad(el);
        const box = el.shadowRoot!.querySelector(
          '[part="highlight"]'
        ) as HTMLElement;
        const label = el.shadowRoot!.querySelector(
          '[part="highlight-label"]'
        ) as HTMLElement;
        expect(
          el.shadowRoot!.querySelectorAll('[part="highlight-label"]').length,
          `dir="${dir}" still renders the labeled highlight's label span`
        ).to.equal(1);
        const boxRect = box.getBoundingClientRect();
        const labelRect = label.getBoundingClientRect();
        expect(
          boxRect.width,
          `dir="${dir}" widened the box well past the label's own width`
        ).to.be.greaterThan(100);
        expect(
          labelRect.left - boxRect.left,
          `dir="${dir}" keeps the label flush with the box's physical left edge, not its right`
        ).to.be.closeTo(2, 3);
      }
    } finally {
      styleOverride.remove();
    }
  });

  it("scrollToAnchor resolves true for a region anchor and false for an unsupported kind", async () => {
    // Uses LOADABLE_PNG, not PNG_SRC (see PNG_SRC's own doc comment above): this test awaits
    // scrollToAnchor("h1"), which retries applyAnchor() in a loop -- exactly the "must keep the
    // loaded frame's DOM alive across an await" case that comment warns about. With PNG_SRC, the
    // real background fetch's eventual (DNS-failure-timed) `error` event can land mid-retry-loop,
    // flip loadState back to 'error', and make hasOperableContent -- and therefore every
    // subsequent applyAnchor() attempt -- false for the rest of the test, no matter how long or
    // how many times the loop retries. That looked like a CI-load timing flake (intermittent,
    // WebKit-shard-only, resistant to widening the deadline) but was actually this race; widening
    // the deadline only gave the real error event more time to land mid-test and made it worse.
    const el = (await fixture(
      html`<lr-image-viewer
        src=${LOADABLE_PNG}
        .highlights=${highlights}
      ></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    await el.updateComplete;
    expect(await el.scrollToAnchor("h1")).to.be.true;
    // Shrink the retry loop's real-timer thresholds so the unsupported-kind case (which never
    // succeeds and only resolves once the retry loop times out) doesn't take the mixin's default
    // 5s before settling to false.
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    expect(await el.scrollToAnchor({ kind: "page", page: 1 })).to.be.false;
  });

  it("setting the anchor property declaratively resolves via scrollToAnchor", async () => {
    // LOADABLE_PNG, not PNG_SRC, for exactly the reason the sibling scrollToAnchor test above
    // documents: this test awaits an anchor resolution that retries applyAnchor(), so PNG_SRC's
    // real background fetch can land its DNS-failure `error` event mid-resolution, flip loadState
    // to 'error', and make hasOperableContent false -- which resolves lr-anchor-result as
    // { found: false }. That is the intermittent WebKit-shard-only failure this test showed.
    const el = (await fixture(
      html`<lr-image-viewer src=${LOADABLE_PNG}></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    await el.updateComplete;
    const eventPromise = oneEvent(el, "lr-anchor-result");
    el.anchor = { kind: "region", rect: { x: 0, y: 0, width: 10, height: 10 } };
    expect((await eventPromise).detail).to.deep.equal({ found: true });
  });
});

describe("annotation", () => {
  it("is off by default and toggles via the toolbar button", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
    )) as LyraImageViewer;
    const toggle = el.shadowRoot!.querySelector(
      '[part="annotate-toggle"]'
    ) as HTMLButtonElement;
    expect(toggle.getAttribute("aria-pressed")).to.equal("false");
    expect(toggle.disabled).to.be.true;
    await stubImageLoad(el);
    expect(toggle.disabled).to.be.false;
    toggle.click();
    await el.updateComplete;
    expect(el.annotatable).to.be.true;
    expect(toggle.getAttribute("aria-pressed")).to.equal("true");
  });

  it("places a centered starter box on Enter, moves it with arrow keys, and commits on Enter", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC} annotatable></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const viewport = el.shadowRoot!.querySelector(
      '[part="image-wrapper"]'
    ) as HTMLElement;
    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    await el.updateComplete;
    let box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    expect(box != null).to.equal(true);
    expect(box.style.left).to.equal("37.5%");
    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    expect(box.style.left).to.equal("39.5%");
    const eventPromise = oneEvent(el, "lr-annotation-create");
    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    const event = await eventPromise;
    expect(event.detail.anchor.kind).to.equal("region");
    expect(event.detail.anchor.rect.x).to.be.closeTo(39.5, 0.01);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="annotation-box"]') == null).to
      .be.true;
  });

  it("keeps annotation ArrowLeft/ArrowRight physical under RTL", async () => {
    const el = (await fixture(
      html`<lr-image-viewer
        dir="rtl"
        src=${PNG_SRC}
        annotatable
      ></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const viewport = el.shadowRoot!.querySelector(
      '[part="image-wrapper"]'
    ) as HTMLElement;
    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    await el.updateComplete;

    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
    );
    await el.updateComplete;
    let box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    expect(box.style.left).to.equal("35.5%");

    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    expect(box.style.left).to.equal("37.5%");

    viewport.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowLeft",
        shiftKey: true,
        bubbles: true,
      })
    );
    await el.updateComplete;
    box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    expect(box.style.width).to.equal("23%");

    viewport.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        shiftKey: true,
        bubbles: true,
      })
    );
    await el.updateComplete;
    box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    expect(box.style.width).to.equal("25%");
  });

  it("resizes with Shift+arrow keys and cancels on Escape without emitting", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC} annotatable></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const viewport = el.shadowRoot!.querySelector(
      '[part="image-wrapper"]'
    ) as HTMLElement;
    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    viewport.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        shiftKey: true,
        bubbles: true,
      })
    );
    await el.updateComplete;
    const box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    expect(box.style.width).to.equal("27%");
    let fired = false;
    el.addEventListener("lr-annotation-create", () => (fired = true));
    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    await el.updateComplete;
    expect(fired).to.be.false;
    expect(el.shadowRoot!.querySelector('[part="annotation-box"]') == null).to
      .be.true;
  });

  it("moves the draft box with ArrowLeft/ArrowUp/ArrowDown and ignores unrecognized keys", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC} annotatable></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const viewport = el.shadowRoot!.querySelector(
      '[part="image-wrapper"]'
    ) as HTMLElement;
    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    await el.updateComplete;
    // Starter box: { x: 37.5, y: 37.5, width: 25, height: 25 }.
    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
    );
    await el.updateComplete;
    let box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    expect(box.style.left).to.equal("35.5%");

    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })
    );
    await el.updateComplete;
    box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    expect(box.style.top).to.equal("35.5%");

    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    await el.updateComplete;
    box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    expect(box.style.top).to.equal("37.5%");

    // An unhandled key falls through the switch's default branch and is a no-op.
    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "PageDown", bubbles: true })
    );
    await el.updateComplete;
    box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    expect(box.style.left).to.equal("35.5%");
    expect(box.style.top).to.equal("37.5%");
  });

  it("resizes with Shift+ArrowLeft/ArrowUp/ArrowDown", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC} annotatable></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const viewport = el.shadowRoot!.querySelector(
      '[part="image-wrapper"]'
    ) as HTMLElement;
    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    await el.updateComplete;
    // Starter box: { x: 37.5, y: 37.5, width: 25, height: 25 }.
    viewport.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowLeft",
        shiftKey: true,
        bubbles: true,
      })
    );
    await el.updateComplete;
    let box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    expect(box.style.width).to.equal("23%");

    viewport.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowUp",
        shiftKey: true,
        bubbles: true,
      })
    );
    await el.updateComplete;
    box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    expect(box.style.height).to.equal("23%");

    viewport.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        shiftKey: true,
        bubbles: true,
      })
    );
    await el.updateComplete;
    box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    expect(box.style.height).to.equal("25%");
  });

  it("ignores keydown on the wrapper while annotation mode is off", async () => {
    // The keydown listener is always bound (unconditionally in the template), regardless of
    // `annotatable` -- this exercises its own early-return guard, distinct from the toolbar
    // toggle that normally keeps annotation-mode off.
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
    )) as LyraImageViewer;
    const viewport = el.shadowRoot!.querySelector(
      '[part="image-wrapper"]'
    ) as HTMLElement;
    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="annotation-box"]') == null).to
      .be.true;
  });

  it("clears a keyboard-created draft on source change, annotation disable, and reconnect", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC} annotatable></lr-image-viewer>`
    )) as LyraImageViewer;
    const startKeyboardDraft = async (): Promise<void> => {
      await stubImageLoad(el);
      const wrapper = el.shadowRoot!.querySelector(
        '[part="image-wrapper"]'
      ) as HTMLElement;
      wrapper.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
      );
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="annotation-box"]')).to.exist;
    };

    await startKeyboardDraft();
    el.src = `${PNG_SRC}?replacement`;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="annotation-box"]') == null).to
      .be.true;

    await startKeyboardDraft();
    el.annotatable = false;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="annotation-box"]') == null).to
      .be.true;

    el.annotatable = true;
    await el.updateComplete;
    await startKeyboardDraft();
    el.remove();
    document.body.append(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="annotation-box"]') == null).to
      .be.true;
  });

  it("retints the draft box border and fill from --lr-image-viewer-annotation-box-border/-bg", async () => {
    const el = (await fixture(
      html`<lr-image-viewer
        src=${PNG_SRC}
        annotatable
        style="--lr-image-viewer-annotation-box-border: rgb(1, 2, 3); --lr-image-viewer-annotation-box-bg: rgb(4, 5, 6);"
      ></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const wrapper = el.shadowRoot!.querySelector(
      '[part="image-wrapper"]'
    ) as HTMLElement;
    wrapper.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    await el.updateComplete;
    const box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    const computed = getComputedStyle(box);
    expect(computed.borderColor).to.equal("rgb(1, 2, 3)");
    expect(computed.backgroundColor).to.equal("rgb(4, 5, 6)");
  });
});

it('keeps the projection when an anchor assigned while detached is applied after the reconnect', async () => {
  const page = await fixture<HTMLElement>(html`<div><lr-image-viewer src=${LOADABLE_PNG} projection="equirectangular"></lr-image-viewer></div>`);
  const el = page.querySelector('lr-image-viewer')!;
  el.remove();
  el.anchor = { kind: 'region', rect: { x: 10, y: 10, width: 40, height: 40 } };
  await el.updateComplete;
  const result = oneEvent(el, 'lr-anchor-result');
  page.append(el);
  const { detail } = await result;
  expect([detail.found, el.projection]).to.deep.equal([true, 'equirectangular']);
});
