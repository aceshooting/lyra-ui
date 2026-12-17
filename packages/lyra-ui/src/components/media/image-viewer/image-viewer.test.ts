import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-image-viewer.js';
import type { LyraImageViewer, LyraImageRotation } from '../../lr-image-viewer.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import type { LyraPanZoom } from '../pan-zoom/pan-zoom.class.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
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

it("omits invalid public highlight rectangles and renders finite ones", async () => {
  const el = await fixture<LyraImageViewer>(
    html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
  );
  await stubImageLoad(el);
  el.highlights = [
    {
      id: "unsafe",
      anchor: {
        kind: "region",
        rect: { x: "0;position:fixed", y: 0, width: 10, height: 10 },
      },
    } as unknown as LyraHighlight,
    {
      id: "safe",
      anchor: { kind: "region", rect: { x: 10, y: 20, width: 30, height: 40 } },
    },
  ];
  await el.updateComplete;
  const highlights = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="highlight"]'),
  ];
  expect(highlights.length).to.equal(1);
  expect(highlights[0]!.dataset["tone"]).to.equal("accent");
  expect(highlights[0]!.style.left).to.equal("10%");
  expect(highlights[0]!.style.position).to.equal("");
});

it('skips null, id-less, blank-id and duplicate-id highlights, keeping the first valid record', async () => {
  const el = await fixture<LyraImageViewer>(
    html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
  );
  await stubImageLoad(el);
  const rect = { x: 10, y: 20, width: 30, height: 40 };
  el.highlights = [
    null,
    { anchor: { kind: 'region', rect } },
    { id: '   ', anchor: { kind: 'region', rect } },
    { id: 'first', anchor: { kind: 'region', rect } },
    { id: 'first', anchor: { kind: 'region', rect: { x: 50, y: 50, width: 10, height: 10 } } },
    { id: 'second', anchor: { kind: 'region', rect: { x: 1, y: 2, width: 3, height: 4 } } },
  ] as unknown as LyraHighlight[];
  await el.updateComplete;
  const rendered = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="highlight"]')];
  expect(rendered.map((node) => node.dataset['highlightId'])).to.deep.equal(['first', 'second']);
  expect(rendered[0]!.style.left).to.equal('10%');
});

it('keeps the loaded image rendered when a highlight omits its anchor', async () => {
  const el = await fixture<LyraImageViewer>(
    html`<lr-image-viewer src=${LOADABLE_PNG}></lr-image-viewer>`,
  );
  await stubImageLoad(el);

  el.highlights = [{ id: 'missing-anchor' }] as unknown as LyraHighlight[];
  await el.updateComplete;

  expect(el.highlights.map((highlight) => highlight.id)).to.deep.equal([]);
  expect(el.shadowRoot!.querySelectorAll('img').length).to.equal(1);
});

it('skips a highlight with a null anchor or a throwing getter and keeps the rest', async () => {
  const el = await fixture<LyraImageViewer>(html`<lr-image-viewer src=${LOADABLE_PNG}></lr-image-viewer>`);
  await stubImageLoad(el);
  const hostile = { id: 'hostile', get anchor(): never { throw new Error('hostile getter'); } };
  el.highlights = [
    { id: 'null-anchor', anchor: null }, hostile,
    { id: 'ok', anchor: { kind: 'region', rect: { x: 1, y: 2, width: 3, height: 4 } } },
  ] as unknown as LyraHighlight[];
  await el.updateComplete;
  const rendered = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="highlight"]')];
  expect(rendered.map((node) => node.dataset['highlightId'])).to.deep.equal(['ok']);
});

it("names and describes the keyboard annotation focus surface on the initial annotatable render", async () => {
  const el = (await fixture(html`
    <lr-image-viewer
      src=${PNG_SRC}
      annotatable
      .strings=${{
        imageViewerAnnotate: "Dessiner une zone",
        imageViewerAnnotationHint:
          "Entrée place une zone; les flèches la déplacent.",
      }}
    ></lr-image-viewer>
  `)) as LyraImageViewer;
  await stubImageLoad(el);
  const wrapper = el.shadowRoot!.querySelector(
    '[part="image-wrapper"]'
  ) as HTMLElement;
  expect(wrapper.getAttribute("tabindex")).to.equal("0");
  expect(wrapper.getAttribute("aria-label")).to.equal("Dessiner une zone");
  expect(wrapper.getAttribute("aria-description")).to.equal(
    "Entrée place une zone; les flèches la déplacent."
  );
});

it("contains an unbroken highlight label inside a 320px allocation", async () => {
  const highlights: LyraHighlight[] = [
    {
      id: "long",
      label: "Region".repeat(250),
      anchor: { kind: "region", rect: { x: 0, y: 20, width: 20, height: 20 } },
    },
  ];
  const wrapper = (await fixture(html`
    <div style="inline-size: 320px">
      <lr-image-viewer
        src=${LOADABLE_PNG}
        .highlights=${highlights}
      ></lr-image-viewer>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-image-viewer") as LyraImageViewer;
  await stubImageLoad(el);
  await el.updateComplete;
  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
});

it("contains unbroken localized fit labels inside 320px LTR and RTL allocations", async () => {
  const longFitLabel = "Fit".repeat(120);
  for (const direction of ["ltr", "rtl"]) {
    const wrapper = (await fixture(html`
      <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%">
        <lr-image-viewer
          .strings=${{
            imageViewerFitContain: longFitLabel,
            imageViewerFitWidth: longFitLabel,
            imageViewerFitActual: longFitLabel,
          }}
        ></lr-image-viewer>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-image-viewer") as LyraImageViewer;
    await el.updateComplete;
    const toolbar = el.shadowRoot!.querySelector(
      '[part="toolbar"]'
    ) as HTMLElement;
    const fitControl = el.shadowRoot!.querySelector(
      '[part="fit-control"]'
    ) as HTMLSelectElement;
    const allocation = wrapper.getBoundingClientRect();
    const control = fitControl.getBoundingClientRect();
    const controlStyle = getComputedStyle(fitControl);

    expect(
      wrapper.scrollWidth,
      `${direction} wrapper scroll width`
    ).to.be.at.most(wrapper.clientWidth);
    expect(
      toolbar.scrollWidth,
      `${direction} toolbar scroll width`
    ).to.be.at.most(toolbar.clientWidth);
    expect(control.width, `${direction} fit control width`).to.be.at.most(
      allocation.width
    );
    expect(control.left, `${direction} fit control start`).to.be.at.least(
      allocation.left
    );
    expect(control.right, `${direction} fit control end`).to.be.at.most(
      allocation.right
    );
    expect(
      controlStyle.textOverflow,
      `${direction} fit label truncation`
    ).to.equal("ellipsis");
    expect(fitControl.value).to.equal("contain");
    wrapper.remove();
  }
});

it("normalizes and reflects the closed fit and rotation vocabularies once", async () => {
  const el = await fixture<LyraImageViewer>(html`
    <lr-image-viewer
      src=${PNG_SRC}
      fit="diagonal"
      rotation="44"
    ></lr-image-viewer>
  `);
  await el.updateComplete;
  expect(el.fit).to.equal("contain");
  expect(el.getAttribute("fit")).to.equal("contain");
  expect(el.rotation).to.equal(0);
  expect(el.getAttribute("rotation")).to.equal("0");

  el.fit = "actual";
  el.rotation = 226 as LyraImageRotation;
  await el.updateComplete;
  expect(el.fit).to.equal("actual");
  expect(el.rotation).to.equal(270);
  expect(el.getAttribute("rotation")).to.equal("270");
});

it("keeps every content-dependent control inert until the current image is loaded", async () => {
  const el = await fixture<LyraImageViewer>(
    html`<lr-image-viewer annotatable></lr-image-viewer>`
  );
  const controls = () => [
    el.shadowRoot!.querySelector<HTMLSelectElement>('[part="fit-control"]')!,
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="rotate-button"]')!,
    el.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part="annotate-toggle"]'
    )!,
  ];
  expect(controls().every((control) => control.disabled)).to.be.true;
  expect(controls()[2]!.getAttribute("aria-pressed")).to.equal("false");

  el.src = PNG_SRC;
  await el.updateComplete;
  expect(controls().every((control) => control.disabled)).to.be.true;
  await stubImageLoad(el);
  await el.updateComplete;
  expect(controls().every((control) => !control.disabled)).to.be.true;
  expect(controls()[2]!.getAttribute("aria-pressed")).to.equal("true");

  const img = el.shadowRoot!.querySelector(
    '[part="image"]'
  ) as HTMLImageElement;
  img.dispatchEvent(new Event("error"));
  await el.updateComplete;
  expect(controls().every((control) => control.disabled)).to.be.true;
  expect(controls()[2]!.getAttribute("aria-pressed")).to.equal("false");
  expect(
    el.shadowRoot!.querySelectorAll('[part="annotation-box"]').length
  ).to.equal(0);
});

it("ignores stale native image terminals after a source replacement", async () => {
  const el = await fixture<LyraImageViewer>(
    html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
  );
  const first = el.shadowRoot!.querySelector(
    '[part="image"]'
  ) as HTMLImageElement;
  let loads = 0;
  let errors = 0;
  el.addEventListener("lr-load", () => loads++);
  el.addEventListener("lr-render-error", () => errors++);

  el.src = `${PNG_SRC}?current`;
  await el.updateComplete;
  const current = el.shadowRoot!.querySelector(
    '[part="image"]'
  ) as HTMLImageElement;
  expect(current === first).to.be.false;
  first.dispatchEvent(new Event("load"));
  first.dispatchEvent(new Event("error"));
  await el.updateComplete;
  expect([loads, errors]).to.deep.equal([0, 0]);
  expect(
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="rotate-button"]')!
      .disabled
  ).to.be.true;

  Object.defineProperty(current, "naturalWidth", {
    value: 80,
    configurable: true,
  });
  Object.defineProperty(current, "naturalHeight", {
    value: 60,
    configurable: true,
  });
  current.dispatchEvent(new Event("load"));
  await el.updateComplete;
  expect([loads, errors]).to.deep.equal([1, 0]);
});

it("uses first-wins unique highlight ids and a bounded roving projection", async () => {
  const many: LyraHighlight[] = Array.from({ length: 10_000 }, (_, index) => ({
    id: `region-${index}`,
    anchor: {
      kind: "region",
      rect: { x: index % 90, y: index % 90, width: 1, height: 1 },
    },
  }));
  many.splice(1, 0, {
    id: "region-0",
    label: "duplicate must be ignored",
    anchor: { kind: "region", rect: { x: 80, y: 80, width: 10, height: 10 } },
  });
  const el = await fixture<LyraImageViewer>(html`
    <lr-image-viewer
      src=${PNG_SRC}
      .highlights=${many}
      active-highlight-id="region-9999"
    ></lr-image-viewer>
  `);
  await stubImageLoad(el);
  await el.updateComplete;
  const layer = el.shadowRoot!.querySelector(
    '[part="highlight-layer"]'
  ) as HTMLElement;
  const buttons = [
    ...layer.querySelectorAll<HTMLButtonElement>('[part="highlight"]'),
  ];
  expect(layer.hasAttribute("data-truncated")).to.be.true;
  expect(layer.dataset["total"]).to.equal("10000");
  expect(buttons.length).to.equal(200);
  expect(buttons.filter((button) => button.tabIndex === 0).length).to.equal(1);
  expect(
    buttons.some((button) => button.dataset["highlightId"] === "region-9999")
  ).to.be.true;
  expect(
    buttons.filter((button) => button.dataset["highlightId"] === "region-0")
      .length
  ).to.equal(1);

  const active = buttons.find(
    (button) => button.dataset["highlightId"] === "region-9999"
  )!;
  active.focus();
  active.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Home",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(
    (el.shadowRoot!.activeElement as HTMLElement).dataset["highlightId"]
  ).to.equal("region-0");
  expect(
    [...layer.querySelectorAll('[part="highlight"]')].filter(
      (button) => (button as HTMLElement).tabIndex === 0
    ).length
  ).to.equal(1);
});

it('omits malformed and blank region highlight identities before focus and activation', async () => {
  const el = await fixture<LyraImageViewer>(html`
    <lr-image-viewer
      src=${PNG_SRC}
      .highlights=${[
        null,
        { id: 7, anchor: { kind: 'region', rect: { x: 1, y: 1, width: 10, height: 10 } } },
        { id: '   ', anchor: { kind: 'region', rect: { x: 1, y: 1, width: 10, height: 10 } } },
        { id: 'quote', anchor: { kind: 'quote', quote: 'not a region' } },
        { id: 'valid', anchor: { kind: 'region', rect: { x: 2, y: 2, width: 10, height: 10 } } },
      ] as unknown as LyraHighlight[]}
    ></lr-image-viewer>
  `);
  await stubImageLoad(el);
  await el.updateComplete;

  const buttons = el.shadowRoot!.querySelectorAll('[part="highlight"]');
  expect(buttons).to.have.lengthOf(1);
  expect((buttons[0] as HTMLElement).dataset['highlightId']).to.equal('valid');
});

it('keeps a single highlight focused when a roving-navigation key has nowhere to move', async () => {
  const el = await fixture<LyraImageViewer>(html`
    <lr-image-viewer
      src=${PNG_SRC}
      .highlights=${[
        { id: 'only', anchor: { kind: 'region', rect: { x: 2, y: 2, width: 10, height: 10 } } },
      ]}
    ></lr-image-viewer>
  `);
  await stubImageLoad(el);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="highlight"]')!;
  button.focus();
  const event = new KeyboardEvent('keydown', {
    key: 'ArrowDown',
    bubbles: true,
    cancelable: true,
  });
  button.dispatchEvent(event);
  await el.updateComplete;

  expect(event.defaultPrevented).to.equal(false);
  expect((el.shadowRoot!.activeElement as HTMLElement).dataset['highlightId']).to.equal('only');
  expect(button.tabIndex).to.equal(0);
});

it('moves highlight roving focus with ArrowDown/ArrowUp (wrapping both ways) and End, keeping exactly one tab stop', async () => {
  const three: LyraHighlight[] = [
    { id: 'r0', anchor: { kind: 'region', rect: { x: 5, y: 5, width: 10, height: 10 } } },
    { id: 'r1', anchor: { kind: 'region', rect: { x: 30, y: 30, width: 10, height: 10 } } },
    { id: 'r2', anchor: { kind: 'region', rect: { x: 60, y: 60, width: 10, height: 10 } } },
  ];
  const el = await fixture<LyraImageViewer>(html`
    <lr-image-viewer src=${PNG_SRC} .highlights=${three}></lr-image-viewer>
  `);
  await stubImageLoad(el);
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="highlight"]')];
  buttons[0]!.focus();

  buttons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect((el.shadowRoot!.activeElement as HTMLElement).dataset['highlightId']).to.equal('r1');

  (el.shadowRoot!.activeElement as HTMLElement).dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }),
  );
  await el.updateComplete;
  expect((el.shadowRoot!.activeElement as HTMLElement).dataset['highlightId']).to.equal('r0');

  // Wraps backward past the first button to the last one.
  (el.shadowRoot!.activeElement as HTMLElement).dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }),
  );
  await el.updateComplete;
  expect((el.shadowRoot!.activeElement as HTMLElement).dataset['highlightId']).to.equal('r2');

  (el.shadowRoot!.activeElement as HTMLElement).dispatchEvent(
    new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }),
  );
  await el.updateComplete;
  expect((el.shadowRoot!.activeElement as HTMLElement).dataset['highlightId']).to.equal('r2');
  expect(buttons.filter((button) => button.tabIndex === 0).length).to.equal(1);
});

it('swaps ArrowLeft/ArrowRight highlight-roving semantics under dir="rtl"', async () => {
  const two: LyraHighlight[] = [
    { id: 'r0', anchor: { kind: 'region', rect: { x: 5, y: 5, width: 10, height: 10 } } },
    { id: 'r1', anchor: { kind: 'region', rect: { x: 60, y: 60, width: 10, height: 10 } } },
  ];
  const el = await fixture<LyraImageViewer>(html`
    <lr-image-viewer dir="rtl" src=${PNG_SRC} .highlights=${two}></lr-image-viewer>
  `);
  await stubImageLoad(el);
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="highlight"]')];
  buttons[0]!.focus();

  // Under RTL, ArrowLeft carries the "forward" semantics ArrowDown/ArrowRight have in LTR, and
  // ArrowRight carries the "backward" semantics -- matching onWrapperKeyDown's own RTL-aware
  // Home/End-adjacent roving contract for this widget.
  buttons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect((el.shadowRoot!.activeElement as HTMLElement).dataset['highlightId']).to.equal('r1');

  (el.shadowRoot!.activeElement as HTMLElement).dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
  );
  await el.updateComplete;
  expect((el.shadowRoot!.activeElement as HTMLElement).dataset['highlightId']).to.equal('r0');
});

it("rejects malformed region anchors and visibly reveals a valid far-corner region", async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="inline-size: 240px">
      <lr-image-viewer fit="actual" src=${LOADABLE_PNG}></lr-image-viewer>
    </div>
  `);
  const el = wrapper.querySelector("lr-image-viewer") as LyraImageViewer;
  await el.updateComplete;
  const img = el.shadowRoot!.querySelector(
    '[part="image"]'
  ) as HTMLImageElement;
  img.width = 1200;
  img.height = 800;
  await stubImageLoad(el, 1200, 800);
  await waitUntil(
    () =>
      el
        .shadowRoot!.querySelector('[part="rotation-frame"]')!
        .hasAttribute("data-measured"),
    "rotation footprint was not measured"
  );
  (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 20;
  (
    el as unknown as { anchorRetryIntervalMs: number }
  ).anchorRetryIntervalMs = 2;
  expect(
    await el.scrollToAnchor({
      kind: "region",
      rect: { x: Number.NaN, y: 0, width: 10, height: 10 },
    })
  ).to.be.false;
  expect(
    await el.scrollToAnchor({
      kind: "region",
      rect: { x: -1, y: 0, width: 10, height: 10 },
    })
  ).to.be.false;
  expect(
    await el.scrollToAnchor({
      kind: "region",
      rect: { x: 95, y: 95, width: 10, height: 10 },
    })
  ).to.be.false;

  expect(
    await el.scrollToAnchor({
      kind: "region",
      rect: { x: 90, y: 90, width: 10, height: 10 },
    })
  ).to.be.true;
  const viewport = (
    el.shadowRoot!.querySelector("lr-pan-zoom") as LyraPanZoom
  ).shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
  expect(viewport.scrollLeft + viewport.scrollTop).to.be.greaterThan(0);
  const targetRect = el
    .shadowRoot!.querySelector<HTMLElement>("[data-reveal-target]")!
    .getBoundingClientRect();
  const viewportRect = viewport.getBoundingClientRect();
  expect(
    targetRect.right > viewportRect.left && targetRect.left < viewportRect.right
  ).to.be.true;
  expect(
    targetRect.bottom > viewportRect.top && targetRect.top < viewportRect.bottom
  ).to.be.true;
});

it("gives 90/270-degree media an axis-swapped scroll footprint in every fit and direction", async () => {
  for (const direction of ["ltr", "rtl"] as const) {
    for (const fit of ["contain", "width", "actual"] as const) {
      for (const rotation of [90, 270] as const) {
        const host = await fixture<LyraImageViewer>(html`
          <lr-image-viewer
            dir=${direction}
            .fit=${fit}
            .rotation=${rotation}
            src=${LOADABLE_PNG}
            style="inline-size: 240px"
          ></lr-image-viewer>
        `);
        const img = host.shadowRoot!.querySelector(
          '[part="image"]'
        ) as HTMLImageElement;
        img.width = 640;
        img.height = 120;
        await stubImageLoad(host, 640, 120);
        await waitUntil(
          () =>
            host
              .shadowRoot!.querySelector('[part="rotation-frame"]')!
              .hasAttribute("data-measured"),
          `${direction}/${fit}/${rotation} rotation footprint was not measured`
        );
        const frame = host.shadowRoot!.querySelector(
          '[part="rotation-frame"]'
        ) as HTMLElement;
        const imageWrapper = host.shadowRoot!.querySelector(
          '[part="image-wrapper"]'
        ) as HTMLElement;
        await waitUntil(
          () =>
            Math.abs(
              frame.getBoundingClientRect().width - imageWrapper.offsetHeight
            ) <= 1 &&
            Math.abs(
              frame.getBoundingClientRect().height - imageWrapper.offsetWidth
            ) <= 1,
          `${direction}/${fit}/${rotation} rotation footprint did not settle`
        );
        const frameRect = frame.getBoundingClientRect();
        const paintedRect = imageWrapper.getBoundingClientRect();
        expect(
          frameRect.width,
          `${direction}/${fit}/${rotation} swapped inline size`
        ).to.be.closeTo(imageWrapper.offsetHeight, 1);
        expect(
          frameRect.height,
          `${direction}/${fit}/${rotation} swapped block size`
        ).to.be.closeTo(imageWrapper.offsetWidth, 1);
        expect(
          paintedRect.width,
          `${direction}/${fit}/${rotation} painted width is reachable`
        ).to.be.closeTo(frameRect.width, 1);
        expect(
          paintedRect.height,
          `${direction}/${fit}/${rotation} painted height is reachable`
        ).to.be.closeTo(frameRect.height, 1);
        host.remove();
      }
    }
  }
});

it("contains pan-zoom focus events and forwards collision-resistant frame parts", async () => {
  const style = document.createElement("style");
  style.textContent =
    "lr-image-viewer::part(frame-viewport) { border-top-width: 7px; }";
  document.head.append(style);
  try {
    const el = await fixture<LyraImageViewer>(
      html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`
    );
    const frame = el.shadowRoot!.querySelector("lr-pan-zoom") as LyraPanZoom;
    expect(frame.getAttribute("exportparts")).to.equal(
      "viewport:frame-viewport,content:frame-content,controls:frame-controls"
    );
    let focusEvents = 0;
    let aliases = 0;
    el.addEventListener("focus", () => focusEvents++);
    // 9.0.0 removed the v8 lr-focus/lr-blur aliases, so nothing under the frame can emit one --
    // asserted here so a reintroduced alias shows up as an escaped event rather than silently.
    el.addEventListener("lr-focus", () => aliases++);
    frame.dispatchEvent(
      new FocusEvent("focus", { bubbles: true, composed: true })
    );
    expect([focusEvents, aliases]).to.deep.equal([0, 0]);
    const viewport = frame.shadowRoot!.querySelector(
      '[part="viewport"]'
    ) as HTMLElement;
    expect(getComputedStyle(viewport).borderTopWidth).to.equal("7px");
  } finally {
    style.remove();
  }
});

it("keeps highlight categories distinct without relying on color", async () => {
  const highlights: LyraHighlight[] = [
    "accent",
    "success",
    "warning",
    "danger",
    "neutral",
  ].map((tone, index) => ({
    id: tone,
    tone: tone as LyraHighlight["tone"],
    anchor: {
      kind: "region",
      rect: { x: index * 15, y: 10, width: 10, height: 10 },
    },
  }));
  const el = await fixture<LyraImageViewer>(
    html`<lr-image-viewer
      src=${PNG_SRC}
      .highlights=${highlights}
    ></lr-image-viewer>`
  );
  await stubImageLoad(el);
  const styles = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="highlight"]'),
  ].map((highlight) => getComputedStyle(highlight).borderTopStyle);
  expect(new Set(styles).size).to.equal(5);
});

it("calls super.adoptedCallback before reconnecting owner-realm resources", async () => {
  const proto = LyraElement.prototype;
  const original = proto.adoptedCallback;
  let calledOnSelf = false;
  proto.adoptedCallback = function (this: LyraElement): void {
    if (this.tagName === "LR-IMAGE-VIEWER") calledOnSelf = true;
    original.call(this);
  };
  try {
    const el = await fixture<LyraImageViewer>(
      html`<lr-image-viewer></lr-image-viewer>`
    );
    el.adoptedCallback();
    expect(calledOnSelf).to.be.true;
  } finally {
    proto.adoptedCallback = original;
  }
});

// -- Document-renderer registry entry ---------------------------------------

it("registers one shared image renderer across every raster MIME type", async () => {
  const { getDefaultDocumentRendererRegistry } = await import(
    "../../viewers/document-viewer/registry.js"
  );
  const registry = getDefaultDocumentRendererRegistry();
  const mimes = [
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/gif",
    "image/avif",
    "image/bmp",
  ];
  const def = registry.get("image/png");
  expect(def, "importing lr-image-viewer.js registers the renderer").to.exist;
  for (const mime of mimes) {
    expect(registry.get(mime), `${mime} shares one definition`).to.equal(def);
  }

  expect(
    def!.matches!({ name: "photo.PNG", mimeType: "image/png", src: PNG_SRC })
  ).to.be.true;
  expect(
    def!.matches!({
      name: "no-extension",
      mimeType: "image/tiff",
      src: PNG_SRC,
    })
  ).to.be.true;
  expect(
    def!.matches!({
      name: "diagram.svg",
      mimeType: "image/svg+xml",
      src: PNG_SRC,
    }),
    "SVG belongs to lr-svg-viewer, not the raster viewer"
  ).to.be.false;
  expect(
    def!.matches!({ name: "notes.txt", mimeType: "text/plain", src: PNG_SRC })
  ).to.be.false;
  expect(def!.capabilities).to.deep.equal({ anchors: ["region"] });

  const host = (await fixture(
    html`<div>
      ${def!.render!({
        name: "photo.png",
        mimeType: "image/png",
        src: PNG_SRC,
        alt: "A photo",
      })}
    </div>`
  )) as HTMLElement;
  const viewer = host.querySelector("lr-image-viewer") as LyraImageViewer;
  expect(viewer).to.exist;
  expect(viewer.name).to.equal("photo.png");

  const unnamed = (await fixture(
    html`<div>
      ${def!.render!({ name: "scan.png", mimeType: "image/png", src: PNG_SRC })}
    </div>`
  )) as HTMLElement;
  expect(unnamed.querySelector<LyraImageViewer>("lr-image-viewer")!.alt, "alt falls back to the file name").to.equal("scan.png");
});

it('projects a host description onto the region', async function () {
  if (!('ariaDescribedByElements' in HTMLElement.prototype)) this.skip();
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <p id="iv-help">Viewer help</p>
    <lr-image-viewer src=${PNG_SRC} aria-describedby="iv-help"></lr-image-viewer>
  </div>`);
  const base = wrapper.querySelector<LyraImageViewer>('lr-image-viewer')!.shadowRoot!.querySelector<HTMLElement>('[part="base"][role="region"]')!;
  const help = wrapper.querySelector<HTMLElement>('#iv-help')!;
  await waitUntil(() =>
    base.ariaDescribedByElements?.includes(help) === true ||
    (base.getAttribute('aria-describedby')?.split(/\s+/).includes('iv-help') ?? false),
  );
});

it('normalizes region highlights once across renders until the array is replaced', async () => {
  const el = await fixture<LyraImageViewer>(html`<lr-image-viewer src=${PNG_SRC}></lr-image-viewer>`);
  await stubImageLoad(el);
  const highlights: LyraHighlight[] = [{ id: 'a', anchor: { kind: 'region', rect: { x: 10, y: 20, width: 30, height: 40 } } }];
  el.highlights = highlights;
  await el.updateComplete;
  const first = Reflect.get(el, 'canonicalRegionHighlights').call(el);
  el.activeHighlightId = 'a';
  await el.updateComplete;
  expect(Reflect.get(el, 'canonicalRegionHighlights').call(el)).to.equal(first);
  el.highlights = [...highlights];
  await el.updateComplete;
  expect(Reflect.get(el, 'canonicalRegionHighlights').call(el)).to.not.equal(first);
});

it('completes a new annotation after pointer capture fails and an earlier draft is cancelled', async () => {
  const el = await fixture<LyraImageViewer>(html`<lr-image-viewer src=${PNG_SRC} annotatable></lr-image-viewer>`);
  await stubImageLoad(el);
  const wrapper = stubWrapperRect(el);
  let attempts = 0;
  wrapper.setPointerCapture = () => { attempts++; throw new DOMException('Pointer capture unavailable', 'NotFoundError'); };
  wrapper.dispatchEvent(primaryPointerEvent('pointerdown', { pointerId: 31, clientX: 20, clientY: 10, bubbles: true }));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="annotation-box"]').length).to.equal(1);
  wrapper.dispatchEvent(primaryPointerEvent('pointercancel', { pointerId: 31, bubbles: true }));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="annotation-box"]').length).to.equal(0);
  wrapper.dispatchEvent(primaryPointerEvent('pointerdown', { pointerId: 32, clientX: 20, clientY: 10, bubbles: true }));
  wrapper.dispatchEvent(primaryPointerEvent('pointermove', { pointerId: 32, clientX: 100, clientY: 50, bubbles: true }));
  const created = oneEvent(el, 'lr-annotation-create');
  wrapper.dispatchEvent(primaryPointerEvent('pointerup', { pointerId: 32, bubbles: true }));
  expect((await created).detail.anchor).to.deep.equal({ kind: 'region', rect: { x: 10, y: 10, width: 40, height: 40 } });
  await el.updateComplete;
  expect(attempts).to.equal(2);
  expect(el.shadowRoot!.querySelectorAll('[part="annotation-box"]').length).to.equal(0);
});

it('keeps the first highlight keyboard target when an oversized collection has no active id', async () => {
  const highlights: LyraHighlight[] = Array.from({ length: 201 }, (_, index) => ({
    id: `bounded-${index}`, anchor: { kind: 'region', rect: { x: index % 90, y: 0, width: 1, height: 1 } },
  }));
  const el = await fixture<LyraImageViewer>(html`<lr-image-viewer src=${PNG_SRC} .highlights=${highlights}></lr-image-viewer>`);
  await stubImageLoad(el);
  await el.updateComplete;
  const layer = el.shadowRoot!.querySelector<HTMLElement>('[part="highlight-layer"]')!;
  const buttons = [...layer.querySelectorAll<HTMLButtonElement>('[part="highlight"]')];
  expect(layer.hasAttribute('data-truncated')).to.equal(true);
  expect(buttons.length).to.equal(200);
  expect(buttons[0]!.dataset['highlightId']).to.equal('bounded-0');
  expect(buttons.filter(button => button.tabIndex === 0).map(button => button.dataset['highlightId'])).to.deep.equal(['bounded-0']);
  expect(buttons.some(button => button.dataset['highlightId'] === 'bounded-200')).to.equal(false);
});

it("renders the measured rotation frame and a draft box without inline style attribute writes (style-src CSP)", async () => {
  let el!: LyraImageViewer;
  const writes = await recordInlineStyleWrites(async () => {
    el = (await fixture(
      html`<lr-image-viewer fit="actual" src=${LOADABLE_PNG} annotatable></lr-image-viewer>`
    )) as LyraImageViewer;
    await el.updateComplete;
    const img = el.shadowRoot!.querySelector('[part="image"]') as HTMLImageElement;
    img.width = 1200;
    img.height = 800;
    await stubImageLoad(el, 1200, 800);
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="rotation-frame"]')?.hasAttribute("data-measured") === true,
      "rotation footprint was not measured"
    );
    el.shadowRoot!.querySelector('[part="image-wrapper"]')!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const frame = el.shadowRoot!.querySelector<HTMLElement>('[part="rotation-frame"]')!;
  expect(frame.style.width.endsWith("px")).to.equal(true);
  const box = el.shadowRoot!.querySelector<HTMLElement>('[part="annotation-box"]')!;
  expect(box.style.left).to.equal("37.5%");
});

it('keeps the usable regions when other highlight records are missing or throw', async () => {
  const region = (id: string) => ({ id, anchor: { kind: 'region', rect: { x: 10, y: 10, width: 20, height: 20 } } });
  const el = await fixture<LyraImageViewer>(html`<lr-image-viewer src=${PNG_SRC} alt="Photo" .highlights=${[
    null, { get id(): string { throw new Error('Unreadable'); } }, { id: ' ', anchor: region('x').anchor }, region('kept'), region('kept'),
  ] as unknown as LyraHighlight[]}></lr-image-viewer>`);
  await stubImageLoad(el);
  expect(el.shadowRoot!.querySelectorAll('[part="highlight"]').length).to.equal(1);
});
