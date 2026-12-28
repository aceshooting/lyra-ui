import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-image-viewer.js';
import type { LyraImageViewer, LyraImageRotation } from '../../lr-image-viewer.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { twoFrames } from '../../../../test/frames.js';
import { sendKeys } from '@web/test-runner-commands';
import { PNG_SRC, LOADABLE_PNG, primaryPointerEvent, stubImageLoad, stubWrapperRect } from '../../../../test/image-viewer-fixtures.js';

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

/** A real image large enough that a percentage region is wider than two border widths, since the
 *  highlight border is clamped to half the region on each axis. */
const LARGE_PNG = (() => {
  const canvas = document.createElement("canvas");
  canvas.width = 400;
  canvas.height = 300;
  return canvas.toDataURL("image/png");
})();

describe("pointer-driven annotation", () => {
  it("cancels and releases an interrupted pointer draft on pointercancel", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC} annotatable></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const wrapper = stubWrapperRect(el);
    const released: number[] = [];
    wrapper.hasPointerCapture = (pointerId) => pointerId === 12 && released.length === 0;
    wrapper.releasePointerCapture = (pointerId) => released.push(pointerId);
    wrapper.dispatchEvent(
      primaryPointerEvent("pointerdown", {
        pointerId: 12,
        clientX: 20,
        clientY: 10,
        bubbles: true,
      })
    );
    wrapper.dispatchEvent(
      primaryPointerEvent("pointermove", {
        pointerId: 12,
        clientX: 100,
        clientY: 50,
        bubbles: true,
      })
    );
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelectorAll('[part="annotation-box"]').length
    ).to.equal(1);

    wrapper.dispatchEvent(
      primaryPointerEvent("pointercancel", { pointerId: 99, bubbles: true })
    );
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelectorAll('[part="annotation-box"]').length
    ).to.equal(1);
    expect(released).to.deep.equal([]);

    wrapper.dispatchEvent(
      primaryPointerEvent("pointercancel", { pointerId: 12, bubbles: true })
    );
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelectorAll('[part="annotation-box"]').length
    ).to.equal(0);
    expect(released).to.deep.equal([12]);
  });

  for (const key of ["Enter", "Escape"]) {
    it(`leaves a dragged region to the pointer when ${key} is pressed`, async () => {
      const el = (await fixture(
        html`<lr-image-viewer src=${PNG_SRC} annotatable></lr-image-viewer>`
      )) as LyraImageViewer;
      await stubImageLoad(el);
      const wrapper = stubWrapperRect(el);
      const created: number[] = [];
      el.addEventListener("lr-annotation-create", ({ detail: { anchor } }) => {
        created.push(anchor.kind === "region" ? anchor.rect.width : Number.NaN);
      });
      const at = (type: string, clientX: number, clientY: number) =>
        wrapper.dispatchEvent(
          primaryPointerEvent(type, { pointerId: 15, clientX, clientY, bubbles: true })
        );
      at("pointerdown", 20, 10);
      wrapper.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      at("pointermove", 100, 50);
      at("pointerup", 100, 50);
      await el.updateComplete;
      expect(created).to.deep.equal(key === "Enter" ? [40] : []);
      expect(
        el.shadowRoot!.querySelectorAll('[part="annotation-box"]').length
      ).to.equal(0);
    });
  }

  it("cancels an active pointer draft when annotation is disabled or the source changes", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC} annotatable></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const wrapper = stubWrapperRect(el);
    wrapper.releasePointerCapture = () => {};
    wrapper.dispatchEvent(
      primaryPointerEvent("pointerdown", {
        pointerId: 13,
        clientX: 20,
        clientY: 10,
        bubbles: true,
      })
    );
    await el.updateComplete;
    el.annotatable = false;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelectorAll('[part="annotation-box"]').length
    ).to.equal(0);

    el.annotatable = true;
    await el.updateComplete;
    wrapper.dispatchEvent(
      primaryPointerEvent("pointerdown", {
        pointerId: 14,
        clientX: 20,
        clientY: 10,
        bubbles: true,
      })
    );
    el.src = `${PNG_SRC}?replacement`;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelectorAll('[part="annotation-box"]').length
    ).to.equal(0);
  });

  it("draws a region by dragging the pointer and commits it once large enough", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC} annotatable></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const wrapper = stubWrapperRect(el);
    wrapper.dispatchEvent(
      primaryPointerEvent("pointerdown", {
        pointerId: 1,
        clientX: 20,
        clientY: 10,
        bubbles: true,
      })
    );
    await el.updateComplete;
    let box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    expect(box != null).to.equal(true);
    expect(box.style.left).to.equal("10%"); // 20 / 200 * 100
    expect(box.style.top).to.equal("10%"); // 10 / 100 * 100

    wrapper.dispatchEvent(
      primaryPointerEvent("pointermove", {
        pointerId: 1,
        clientX: 100,
        clientY: 50,
        bubbles: true,
      })
    );
    await el.updateComplete;
    box = el.shadowRoot!.querySelector(
      '[part="annotation-box"]'
    ) as HTMLElement;
    expect(box.style.left).to.equal("10%");
    expect(box.style.top).to.equal("10%");
    expect(box.style.width).to.equal("40%"); // |50 - 10|
    expect(box.style.height).to.equal("40%"); // |50 - 10|

    const eventPromise = oneEvent(el, "lr-annotation-create");
    wrapper.dispatchEvent(
      primaryPointerEvent("pointerup", { pointerId: 1, bubbles: true })
    );
    const event = await eventPromise;
    expect(event.detail.anchor.kind).to.equal("region");
    expect(event.detail.anchor.rect.width).to.be.closeTo(40, 0.01);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="annotation-box"]') == null).to
      .be.true;
  });

  it("cancels the pointer-drawn draft on release if the dragged region stays too small", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC} annotatable></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const wrapper = stubWrapperRect(el);
    wrapper.dispatchEvent(
      primaryPointerEvent("pointerdown", {
        pointerId: 2,
        clientX: 20,
        clientY: 10,
        bubbles: true,
      })
    );
    await el.updateComplete;
    wrapper.dispatchEvent(
      primaryPointerEvent("pointermove", {
        pointerId: 2,
        clientX: 21,
        clientY: 11,
        bubbles: true,
      })
    );
    await el.updateComplete;
    let fired = false;
    el.addEventListener("lr-annotation-create", () => (fired = true));
    wrapper.dispatchEvent(
      primaryPointerEvent("pointerup", { pointerId: 2, bubbles: true })
    );
    await el.updateComplete;
    expect(fired).to.be.false;
    expect(el.shadowRoot!.querySelector('[part="annotation-box"]') == null).to
      .be.true;
  });

  it("maps the pointer position through the rotated coordinate space for 90/180/270 rotations", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC} annotatable></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const wrapper = stubWrapperRect(el, 100, 100);
    const cases: Array<[LyraImageRotation, string, string]> = [
      [90, "20%", "90%"], // { x: py, y: 100 - px }
      [180, "90%", "80%"], // { x: 100 - px, y: 100 - py }
      [270, "80%", "10%"], // { x: 100 - py, y: px }
    ];
    for (const [rotation, expectedLeft, expectedTop] of cases) {
      el.rotation = rotation;
      await el.updateComplete;
      wrapper.dispatchEvent(
        primaryPointerEvent("pointerdown", {
          pointerId: 9,
          clientX: 10,
          clientY: 20,
          bubbles: true,
        })
      );
      await el.updateComplete;
      const box = el.shadowRoot!.querySelector(
        '[part="annotation-box"]'
      ) as HTMLElement;
      expect(box.style.left).to.equal(expectedLeft);
      expect(box.style.top).to.equal(expectedTop);
      // Release with no movement -- the zero-size draft is discarded, resetting state for the next case.
      wrapper.dispatchEvent(
        primaryPointerEvent("pointerup", { pointerId: 9, bubbles: true })
      );
      await el.updateComplete;
    }
  });

  it("ignores secondary buttons and nonprimary pen/touch pointers but admits one primary pointer", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC} annotatable></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const wrapper = stubWrapperRect(el);
    // button: 2 is the secondary (right) mouse button per the PointerEvent/MouseEvent spec.
    // A right-click while annotatable must not begin an annotation drag -- it should be free for
    // a context menu, and must never mutate internal draft state as a side effect.
    wrapper.dispatchEvent(
      primaryPointerEvent("pointerdown", {
        pointerId: 20,
        button: 2,
        clientX: 20,
        clientY: 10,
        bubbles: true,
      })
    );
    wrapper.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 19,
        pointerType: "pen",
        isPrimary: false,
        button: 0,
        clientX: 20,
        clientY: 10,
        bubbles: true,
      })
    );
    wrapper.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 18,
        pointerType: "touch",
        isPrimary: false,
        button: 0,
        clientX: 20,
        clientY: 10,
        bubbles: true,
      })
    );
    await el.updateComplete;
    // Compare a count/primitive, never the queried node itself: a failing `expect(domNode).to.not
    // .exist` hands chai a live DOM node as the failure's `actual` value, and chai's own
    // diff/inspection of a node's circular parentNode/ownerDocument graph is what actually hangs
    // the whole file at a red result, not merely a wrong outcome.
    expect(
      el.shadowRoot!.querySelectorAll('[part="annotation-box"]').length,
      "a right-click renders no draft box"
    ).to.equal(0);
    expect(
      (el as unknown as { draft: unknown }).draft,
      "a right-click never sets a draft"
    ).to.equal(null);
    expect(
      (el as unknown as { pointerDraftId: unknown }).pointerDraftId,
      "a right-click never claims a pointer draft id"
    ).to.equal(null);

    // The primary (left) button still starts a draft as before -- the fix must not touch that path.
    wrapper.dispatchEvent(
      primaryPointerEvent("pointerdown", {
        pointerId: 21,
        button: 0,
        clientX: 20,
        clientY: 10,
        bubbles: true,
      })
    );
    await el.updateComplete;
    const boxes = [
      ...el.shadowRoot!.querySelectorAll<HTMLElement>(
        '[part="annotation-box"]'
      ),
    ];
    expect(boxes.length, "a left-click still starts a draft").to.equal(1);
    expect(boxes[0]!.style.left).to.equal("10%");
    expect(boxes[0]!.style.top).to.equal("10%");
  });

  it("ignores pointerdown on the wrapper while annotation mode is off", async () => {
    // pointerdown/pointermove/pointerup are always bound in the template regardless of
    // `annotatable`; each handler has its own early-return guard for that case.
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
    )) as LyraImageViewer;
    const wrapper = stubWrapperRect(el);
    wrapper.dispatchEvent(
      primaryPointerEvent("pointerdown", {
        pointerId: 3,
        clientX: 20,
        clientY: 10,
        bubbles: true,
      })
    );
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="annotation-box"]') == null).to
      .be.true;
  });

  it("ignores a pointermove/pointerup that never had a matching pointerdown", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC} annotatable></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const wrapper = stubWrapperRect(el);
    // No prior pointerdown -- pointerDraftId stays null, so both handlers should bail out via
    // their `pointerDraftId !== event.pointerId` guard instead of touching `draft`.
    wrapper.dispatchEvent(
      primaryPointerEvent("pointermove", {
        pointerId: 4,
        clientX: 50,
        clientY: 50,
        bubbles: true,
      })
    );
    await el.updateComplete;
    let fired = false;
    el.addEventListener("lr-annotation-create", () => (fired = true));
    wrapper.dispatchEvent(
      primaryPointerEvent("pointerup", { pointerId: 4, bubbles: true })
    );
    await el.updateComplete;
    expect(fired).to.be.false;
    expect(el.shadowRoot!.querySelector('[part="annotation-box"]') == null).to
      .be.true;
  });
});

describe("accessibility", () => {
  it("puts the advertised accessible name on a region role owner", async () => {
    const el = (await fixture(
      html`<lr-image-viewer aria-label="Annotated chart"></lr-image-viewer>`
    )) as LyraImageViewer;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute("role")).to.equal("region");
    expect(base.getAttribute("aria-label")).to.equal("Annotated chart");
  });

  it("preserves a present empty host aria-label on the region and restores the name fallback on removal", async () => {
    const el = (await fixture(
      html`<lr-image-viewer
        aria-label=""
        name="Fallback image"
      ></lr-image-viewer>`
    )) as LyraImageViewer;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;

    expect(base.getAttribute("role")).to.equal("region");
    expect(base.getAttribute("aria-label")).to.equal("");

    el.setAttribute("aria-label", "Updated image");
    await el.updateComplete;
    expect(base.getAttribute("aria-label")).to.equal("Updated image");

    el.setAttribute("aria-label", "");
    await el.updateComplete;
    expect(base.getAttribute("aria-label")).to.equal("");

    el.removeAttribute("aria-label");
    await el.updateComplete;
    expect(base.getAttribute("aria-label")).to.equal("Fallback image");
  });

  it("gives tiny percentage highlights a hit-area floor that never resizes their painted box", async () => {
    const el = (await fixture(
      html`<lr-image-viewer
        src=${PNG_SRC}
        .highlights=${[
          {
            id: "tiny",
            anchor: {
              kind: "region",
              rect: { x: 10, y: 10, width: 0.1, height: 0.1 },
            },
          },
        ]}
      ></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const box = el.shadowRoot!.querySelector(
      '[part="highlight"]'
    ) as HTMLElement;
    const style = getComputedStyle(box);
    // The painted box stays exact; the floor is a transparent centred ::after.
    expect(parseFloat(style.minInlineSize) || 0).to.equal(0);
    const after = getComputedStyle(box, "::after");
    expect(after.position).to.equal("absolute");
    expect(parseFloat(after.width)).to.be.at.least(36);
    expect(parseFloat(after.height)).to.be.at.least(36);
  });

  it("gives the toolbar fit/rotate/annotate controls the shared minimum hit-area on both axes", async () => {
    const el = (await fixture(
      html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
    )) as LyraImageViewer;
    for (const part of ["fit-control", "rotate-button", "annotate-toggle"]) {
      const control = el.shadowRoot!.querySelector(
        `[part="${part}"]`
      ) as HTMLElement;
      const style = getComputedStyle(control);
      expect(
        parseFloat(style.minInlineSize),
        `${part} minInlineSize`
      ).to.be.at.least(36);
      expect(
        parseFloat(style.minBlockSize),
        `${part} minBlockSize`
      ).to.be.at.least(36);
    }
  });

  it("keeps toolbar hover and pressed-toggle states visible without color", async function () {
    // The wait below can run up to 15000ms under a loaded CI runner, and landing the pointer with
    // hoverUntilMatched() below can spend up to ~4.8s of retries before that wait even starts;
    // mocha's own suite-wide 6000ms default (see web-test-runner.config.js) would otherwise cut
    // the test off first.
    this.timeout(30000);
    await setForcedColors("active");
    try {
      // LOADABLE_PNG, not PNG_SRC: root-caused via WebKit instrumentation (rotate.disabled logged
      // alongside the failing outline check) after two prior widenings of the wait below
      // (5000ms -> 15000ms, then a since-reverted bounded-retry-with-resend of sendMouse) both
      // failed to fix this on real CI. Every failed attempt showed `disabled= true` from the very
      // first check -- never `false`, never a hover/paint race -- which pointed straight at
      // `hasOperableContent`/`?disabled=${!operable}` rather than :hover or timing. PNG_SRC is a
      // real `https://` URL (an unregistered RFC 2606 `.test` host, so it never resolves), and this
      // component sets a real `<img src=${safeSrc}>` (see image-viewer.class.ts's `@load`/`@error`
      // wiring) whose fetch keeps running in the browser after `stubImageLoad()` below fakes a
      // synchronous success. PNG_SRC's own module-level doc comment already documents that eventual
      // real failure "replaces the frame mid-test" at network-timing-dependent points, which is
      // exactly why `LOADABLE_PNG` exists and why every OTHER fixture in this file needing sustained
      // state across an `await` already uses it instead (see the `withAnnotateActive()` block
      // comment) -- this test was the one straggler still on PNG_SRC. Once the real fetch's error
      // event lands, `onImgError()` flips `loadState` to `'error'`, `hasOperableContent` goes
      // false, and the rotate button's `?disabled=${!operable}` binding disables it -- which also
      // fails the forced-colors rule below at `[part="rotate-button"]:hover:not(:disabled)`
      // (image-viewer.styles.ts) permanently for the rest of the test, no matter how long or how
      // many times hover is retried: a disabled control simply never matches that selector again.
      const el = (await fixture(
        html`<lr-image-viewer src=${LOADABLE_PNG}></lr-image-viewer>`
      )) as LyraImageViewer;
      await stubImageLoad(el);
      const rotate = el.shadowRoot!.querySelector(
        '[part="rotate-button"]'
      ) as HTMLButtonElement;
      const annotate = el.shadowRoot!.querySelector(
        '[part="annotate-toggle"]'
      ) as HTMLButtonElement;
      annotate.click();
      await el.updateComplete;

      expect(getComputedStyle(annotate).borderStyle).to.equal("double");
      // hoverUntilMatched() rather than a single `sendMouse` move: it rounds the coordinates (an
      // unrounded midpoint throws under some engines and silently misses the hit area under
      // others when the rect's width/height is odd -- the same fix av-player.test.ts's equivalent
      // hover-position call needed), and it re-reads the rect and re-dispatches until the button
      // actually matches `:hover`, so a pointer that never landed fails here by name instead of
      // silently burning the whole wait below.
      await hoverUntilMatched(
        rotate,
        "the rotate button never took the pointer"
      );
      // This rule has no CSS transition to wait out (see image-viewer.styles.ts's forced-colors
      // block) -- the whole wait is the browser recomputing style for the :hover it now matches.
      // 15000ms keeps real headroom for that on a loaded CI runner now that the fixture itself
      // (LOADABLE_PNG above) can no longer flip the button `disabled` out from under this wait.
      await waitUntil(
        () => getComputedStyle(rotate).outlineStyle === "dashed",
        "the rotate button's hover outline did not settle",
        { timeout: 15000 },
      );
      expect(getComputedStyle(rotate).outlineStyle).to.equal("dashed");
      expect(rotate.disabled, "the rotate button must stay enabled for the hover rule to apply").to.equal(false);
    } finally {
      await resetMouse();
      await setForcedColors("none");
    }
  });

  it("is accessible with highlights and annotation on", async () => {
    const el = await fixture(
      html`<lr-image-viewer
        src=${PNG_SRC}
        name="Chart"
        annotatable
        .highlights=${[
          {
            id: "h1",
            anchor: {
              kind: "region",
              rect: { x: 10, y: 10, width: 20, height: 15 },
            },
            label: "Zone A",
          },
        ]}
      ></lr-image-viewer>`
    );
    await expect(el).to.be.accessible();
  });

  it("is accessible in the empty state", async () => {
    const el = await fixture(html`<lr-image-viewer></lr-image-viewer>`);
    await expect(el).to.be.accessible();
  });
});

describe("localization", () => {
  it("renders a localized rotate button label from strings overrides", async () => {
    const el = (await fixture(
      html`<lr-image-viewer
        src=${PNG_SRC}
        .strings=${{ imageViewerRotate: "Pivoter" }}
      ></lr-image-viewer>`
    )) as LyraImageViewer;
    expect(
      el
        .shadowRoot!.querySelector('[part="rotate-button"]')!
        .getAttribute("aria-label")
    ).to.equal("Pivoter");
  });

  it("formats generated highlight indices and annotation coordinates with the effective locale", async () => {
    const el = (await fixture(
      html`<lr-image-viewer
        lang="ar-EG"
        src=${PNG_SRC}
        .highlights=${[
          {
            id: "h1",
            anchor: {
              kind: "region",
              rect: { x: 10, y: 10, width: 20, height: 20 },
            },
          },
        ]}
      ></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const highlight = el.shadowRoot!.querySelector('[part="highlight"]')!;
    expect(highlight.getAttribute("aria-label")).to.contain("١");
  });
});

describe("active-state cssprop escape hatches", () => {
  // These fixtures use the module-level LOADABLE_PNG rather than the https PNG_SRC placeholder for
  // the reason documented there: PNG_SRC's eventual load failure replaces the frame mid-test.

  async function withAnnotateActive(
    style = ""
  ): Promise<{ el: LyraImageViewer; toggle: HTMLElement }> {
    const wrapper = (await fixture(
      html`<div style=${style}>
        <lr-image-viewer annotatable src=${LOADABLE_PNG}></lr-image-viewer>
      </div>`
    )) as HTMLElement;
    const el = wrapper.querySelector("lr-image-viewer") as LyraImageViewer;
    await stubImageLoad(el);
    const toggle = el.shadowRoot!.querySelector(
      '[part="annotate-toggle"][aria-pressed="true"]'
    ) as HTMLElement;
    expect(toggle != null, "the annotate toggle renders pressed").to.equal(
      true
    );
    getComputedStyle(toggle).backgroundColor;
    await Promise.all(toggle.getAnimations().map(animation => animation.finished));
    return { el, toggle };
  }

  async function withActiveHighlight(
    style = ""
  ): Promise<{ el: LyraImageViewer; box: HTMLElement }> {
    const regions: LyraHighlight[] = [
      {
        id: "h1",
        anchor: {
          kind: "region",
          rect: { x: 10, y: 10, width: 20, height: 15 },
        },
      },
    ];
    const wrapper = (await fixture(html`<div style=${style}>
      <lr-image-viewer
        src=${LARGE_PNG}
        .highlights=${regions}
        active-highlight-id="h1"
      ></lr-image-viewer>
    </div>`)) as HTMLElement;
    const el = wrapper.querySelector("lr-image-viewer") as LyraImageViewer;
    await stubImageLoad(el);
    const box = el.shadowRoot!.querySelector(
      '[part="highlight"][data-active]'
    ) as HTMLElement;
    expect(box != null, "the active highlight box renders").to.equal(true);
    return { el, box };
  }

  it("--lr-image-viewer-annotate-active-bg recolors the pressed annotate-toggle background", async () => {
    const { toggle } = await withAnnotateActive(
      "--lr-image-viewer-annotate-active-bg: rgb(0, 51, 102)"
    );
    expect(getComputedStyle(toggle).backgroundColor).to.equal(
      "rgb(0, 51, 102)"
    );
  });

  it("--lr-image-viewer-annotate-active-border-color recolors the pressed annotate-toggle border", async () => {
    const { toggle } = await withAnnotateActive(
      "--lr-image-viewer-annotate-active-border-color: rgb(0, 51, 102)"
    );
    expect(getComputedStyle(toggle).borderTopColor).to.equal("rgb(0, 51, 102)");
  });

  it("gives the pressed annotate-toggle its own press feedback", async () => {
    const { toggle } = await withAnnotateActive();
    await resetMouse();
    const resting = getComputedStyle(toggle).backgroundColor;
    try {
      // The press has to land ON the toggle for `:active` to apply at all, and `sendMouse` only
      // guarantees the command was sent -- a single-shot move at a rect read before the toolbar
      // settled puts the following `down` somewhere else, and the poll below then times out on a
      // press that never happened. hoverUntilMatched() re-reads the rect and re-dispatches until
      // the toggle really matches `:hover` (docs/agents/testing.md).
      await hoverUntilMatched(
        toggle,
        "the annotate toggle never took the pointer"
      );
      await sendMouse({ type: "down" });
      // Losing the hover tint on a toggle that is already on is a deliberate call (see the
      // stylesheet); losing the press is not -- hover says "this is a target", a press says "your
      // click landed", and annotation mode is exactly the control a user re-clicks to turn off.
      await waitUntil(
        () => getComputedStyle(toggle).backgroundColor !== resting,
        "pressing the already-on annotate toggle showed no feedback at all",
      );
      await sendMouse({ type: "up" });
    } finally {
      await resetMouse();
    }
  });

  it("--lr-image-viewer-highlight-active-color recolors the active highlight outline", async () => {
    const { box } = await withActiveHighlight(
      "--lr-image-viewer-highlight-active-color: rgb(0, 51, 102)"
    );
    expect(getComputedStyle(box).outlineColor).to.equal("rgb(0, 51, 102)");
  });

  it("inherits the active-highlight border and outline dimensions from an ancestor", async () => {
    const { box } = await withActiveHighlight(
      "--lr-image-viewer-highlight-active-border-width: 7px; --lr-image-viewer-highlight-active-outline-width: 5px; --lr-image-viewer-highlight-active-outline-offset: 9px"
    );
    const chrome = getComputedStyle(box);
    expect(chrome.borderTopWidth).to.equal("7px");
    expect(chrome.outlineWidth).to.equal("5px");
    expect(chrome.outlineOffset).to.equal("9px");
  });

  it("--lr-image-viewer-highlight-success-border-color retints one highlight tone without changing global tokens", async () => {
    const regions: LyraHighlight[] = [
      {
        id: "success",
        tone: "success",
        anchor: {
          kind: "region",
          rect: { x: 10, y: 10, width: 20, height: 15 },
        },
      },
    ];
    const wrapper = (await fixture(html`<div
      style="--lr-image-viewer-highlight-success-border-color: rgb(0, 51, 102)"
    >
      <lr-image-viewer
        src=${LOADABLE_PNG}
        .highlights=${regions}
      ></lr-image-viewer>
    </div>`)) as HTMLElement;
    const el = wrapper.querySelector("lr-image-viewer") as LyraImageViewer;
    // Highlights only paint once the viewer has committed and measured its <img>, so stub the load
    // rather than racing it -- Edge lost that race while every other engine won it, leaving a
    // getComputedStyle(null) TypeError instead of a readable assertion failure.
    await stubImageLoad(el);
    const box = el.shadowRoot!.querySelector(
      '[part="highlight"]'
    ) as HTMLElement;
    expect(box != null, "the success-tone highlight box renders").to.equal(
      true
    );
    expect(getComputedStyle(box).borderTopColor).to.equal("rgb(0, 51, 102)");
  });

  it("renders byte-identical to the pre-hatch tokens when unset", async () => {
    const { el: elA, toggle } = await withAnnotateActive();
    expect(getComputedStyle(toggle).backgroundColor).to.equal(
      resolvedInShadow(
        elA,
        "background: var(--lr-color-brand-quiet)",
        "background-color"
      )
    );
    expect(getComputedStyle(toggle).borderTopColor).to.equal(
      resolvedInShadow(
        elA,
        "border-top-color: var(--lr-color-brand)",
        "border-top-color"
      )
    );
    const { el: elH, box } = await withActiveHighlight();
    expect(getComputedStyle(box).outlineColor).to.equal(
      resolvedInShadow(
        elH,
        "outline: 1px solid var(--lr-color-brand)",
        "outline-color"
      )
    );
    expect(getComputedStyle(box).borderTopWidth).to.equal(
      resolvedInShadow(
        elH,
        "border-top: var(--lr-border-width-thick) solid transparent",
        "border-top-width"
      )
    );
    expect(getComputedStyle(box).outlineWidth).to.equal(
      resolvedInShadow(
        elH,
        "outline: var(--lr-focus-ring-width) solid transparent",
        "outline-width"
      )
    );
    expect(getComputedStyle(box).outlineOffset).to.equal(
      resolvedInShadow(
        elH,
        "outline-offset: var(--lr-focus-ring-offset)",
        "outline-offset"
      )
    );
  });

  it("is accessible with every active-state prop themed", async () => {
    const { el } = await withActiveHighlight(
      "--lr-image-viewer-annotate-active-bg: rgb(0, 51, 102); --lr-image-viewer-annotate-active-border-color: rgb(0, 34, 68); --lr-image-viewer-highlight-active-color: rgb(0, 51, 102)"
    );
    await expect(el).to.be.accessible();
  });
});

describe("native control theming", () => {
  it("renders native fit-control theming and all three toolbar controls' hover/focus treatment", async () => {
    const el = (await fixture(
      html`<lr-image-viewer data-lr-theme-scope
        src=${LOADABLE_PNG}
        style="--lr-color-surface: rgb(7, 8, 9); --lr-color-text: rgb(10, 11, 12); --lr-color-brand-quiet: rgb(1, 2, 3); --lr-focus-ring: 6px solid rgb(4, 5, 6)"
      ></lr-image-viewer>`
    )) as LyraImageViewer;
    await stubImageLoad(el);
    const select = el.shadowRoot!.querySelector(
      '[part="fit-control"]'
    ) as HTMLSelectElement;
    expect(getComputedStyle(select).appearance).to.equal("none");
    const wrapper = select.closest(".fit-control-wrapper");
    expect(wrapper != null).to.equal(true);
    expect(wrapper!.querySelector(".fit-control-chevron svg")).to.exist;
    const optionStyle = getComputedStyle(select.options[0]!);
    expect(optionStyle.backgroundColor).to.equal("rgb(7, 8, 9)");
    expect(optionStyle.color).to.equal("rgb(10, 11, 12)");

    for (const part of ["fit-control", "rotate-button", "annotate-toggle"]) {
      const control = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      try {
        // hoverUntilMatched() scrolls the control into view, re-reads its rect and re-dispatches
        // until it actually matches `:hover`; a single `sendMouse` move resolves as soon as the
        // command is sent, so a toolbar that settles after the rect was read leaves the pointer
        // beside the control and the poll below fails on a hover that never happened.
        await hoverUntilMatched(control, `${part} never took the pointer`);
        await waitUntil(
          () => getComputedStyle(control).backgroundColor === "rgb(1, 2, 3)",
          `${part} never painted its hover background`,
        );
      } finally {
        await resetMouse();
      }

      await sendKeys({ press: "Tab" });
      control.focus();
      await waitUntil(() => {
        const computed = getComputedStyle(control);
        return computed.outlineWidth === "6px" && computed.outlineColor === "rgb(4, 5, 6)";
      }, `${part} never painted its keyboard focus ring`);
    }
  });
});

describe("pressing a highlight while annotating", () => {
  it("activates the highlight instead of starting a region", async () => {
    const el = (await fixture(
      html`<lr-image-viewer
        src=${LARGE_PNG}
        annotatable
        .highlights=${[{ id: "a", anchor: { kind: "region", rect: { x: 10, y: 10, width: 60, height: 60 } } }] satisfies LyraHighlight[]}
      ></lr-image-viewer>`
    )) as LyraImageViewer;
    await waitUntil(() => (el.shadowRoot!.querySelector('[part="highlight"]')?.getBoundingClientRect().height ?? 0) > 60, "the image is laid out");
    const highlight = el.shadowRoot!.querySelector<HTMLElement>('[part="highlight"]')!;
    await waitUntil(() => el.shadowRoot!.querySelector("img")?.complete, "the image has loaded");
    // The box only holds still once the image has its size and the scroll is painted.
    await twoFrames();
    highlight.scrollIntoView({ block: "center" });
    await twoFrames();
    let clicks = 0;
    highlight.addEventListener("click", () => { clicks += 1; });
    const box = highlight.getBoundingClientRect();
    try {
      await sendMouse({ type: "click", position: [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)] });
      await waitUntil(() => clicks === 1, "the highlight receives its click");
      expect(el.shadowRoot!.querySelector('[part="annotation-box"]') === null).to.equal(true);
    } finally {
      await resetMouse();
    }
  });
});
