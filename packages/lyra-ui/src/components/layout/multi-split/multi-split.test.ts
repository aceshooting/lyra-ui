import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, elementUpdated, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-multi-split.js';
import type { LyraMultiSplit } from '../../lr-multi-split.js';
import { mockWidth, pointerDown, pointerMove } from '../../../../test/multi-split-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

expectLocaleFallback('ar-EG', ['resizeDivider', 'resizeValuePercent']);

it('skips host allocation seeds without a container responsive feature', async () => {
  const OriginalObserver = window.ResizeObserver;
  class QuietObserver extends OriginalObserver {
    override observe(): void {}
  }
  window.ResizeObserver = QuietObserver;
  try {
    for (const breakpoint of [undefined, 'invalid', '500'] as const) {
      const el = document.createElement('lr-multi-split');
      el.innerHTML = '<div>A</div><div>B</div>';
      el.orientationBreakpoint = breakpoint;
      if (breakpoint === '500') el.orientationBreakpointBasis = 'viewport';
      const originalRect = el.getBoundingClientRect;
      let reads = 0;
      el.getBoundingClientRect = (): DOMRect => {
        reads += 1;
        return originalRect.call(el);
      };
      try {
        document.body.append(el);
        await el.updateComplete;
        expect(reads, `unused host seed for ${String(breakpoint)}`).to.equal(0);
        el.remove();
        document.body.append(el);
        await el.updateComplete;
        expect(reads, 'reconnect also skips the unused seed').to.equal(0);
      } finally {
        el.remove();
      }
    }
  } finally {
    window.ResizeObserver = OriginalObserver;
  }
});

it('seeds container responsive properties assigned after connection before its first render', async () => {
  const OriginalObserver = window.ResizeObserver;
  class QuietObserver extends OriginalObserver {
    override observe(): void {}
  }
  window.ResizeObserver = QuietObserver;
  const el = document.createElement('lr-multi-split');
  el.style.cssText = 'inline-size:300px;block-size:200px';
  el.innerHTML = '<div>A</div><div>B</div>';
  try {
    document.body.append(el);
    el.orientationBreakpoint = 500;
    el.collapse = 'start';
    await el.updateComplete;
    expect(el.effectiveOrientation).to.equal('vertical');
    expect(el.collapseState).to.equal('floating');
    expect(el.getAttribute('data-collapse-state')).to.equal('floating');
  } finally {
    el.remove();
    window.ResizeObserver = OriginalObserver;
  }
});

it('renders divider ranges from the update measurement without a layout read', async () => {
  const el = await fixture<LyraMultiSplit>(html`
    <lr-multi-split style="inline-size:400px;block-size:160px"><div>A</div><div>B</div></lr-multi-split>
  `);
  await elementUpdated(el);
  const measured = el as unknown as { getContainerSize: () => number };
  const original = measured.getContainerSize;
  measured.getContainerSize = () => { throw new Error('render read the container size'); };
  try {
    expect(() => el.render()).to.not.throw();
  } finally {
    measured.getContainerSize = original;
  }
});

it("removes only the floating pane's adjacent divider track in either orientation and collapse direction", async () => {
  for (const orientation of ["horizontal", "vertical"] as const) {
    for (const collapse of ["start", "end"] as const) {
      const el = (await fixture<LyraMultiSplit>(html`
        <lr-multi-split
          .collapse=${collapse}
          .orientation=${orientation}
          style="inline-size: 600px; block-size: 320px;"
        >
          <div>One</div>
          <div>Two</div>
          <div>Three</div>
          <div>Four</div>
        </lr-multi-split>
      `)) as LyraMultiSplit;
      el.collapseState = "floating";
      await el.updateComplete;

      const dividers = [
        ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="divider"]'),
      ];
      const adjacentDividerIndex = collapse === "start" ? 0 : dividers.length - 1;
      expect(dividers).to.have.length(3);
      for (const [index, divider] of dividers.entries()) {
        const rect = divider.getBoundingClientRect();
        const track = orientation === 'horizontal' ? rect.width : rect.height;
        expect(getComputedStyle(divider).display, 'zero-track dividers remain focusable').not.to.equal('none');
        if (index === adjacentDividerIndex) {
          expect(track, `${orientation}, collapse=${collapse}, adjacent divider`).to.be.closeTo(0, 0.5);
        } else {
          expect(track, `${orientation}, collapse=${collapse}, divider ${index}`).to.be.greaterThan(0);
        }
      }

      // The remaining panels and dividers exactly fill the base after the adjacent track is
      // removed; the closed floating pane contributes no layout size.
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const axisSize = (rect: DOMRect): number =>
        orientation === "horizontal" ? rect.width : rect.height;
      const visiblePanelSize = [...el.children]
        .filter((panel) => !(panel as HTMLElement).hidden)
        .reduce((total, panel) => total + axisSize(panel.getBoundingClientRect()), 0);
      const dividerSize = dividers.reduce(
        (total, divider) => total + axisSize(divider.getBoundingClientRect()),
        0,
      );
      expect(
        Math.abs(
          axisSize(base.getBoundingClientRect()) - visiblePanelSize - dividerSize,
        ),
        `${orientation}, collapse=${collapse}: no unused gutter remains`,
      ).to.be.lessThan(1);

      // Opening an out-of-flow drawer never reserves an in-flow divider gutter.
      el.open = true;
      await el.updateComplete;
      expect(axisSize(dividers[adjacentDividerIndex]!.getBoundingClientRect())).to.be.closeTo(0, 0.5);

      el.open = false;
      el.collapseState = "rail";
      await el.updateComplete;
      expect(dividers.map((divider) => getComputedStyle(divider).display)).to.eql([
        "block",
        "block",
        "block",
      ]);
    }
  }
});

it("splits children evenly by default", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div>
      <div>C</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.sizes.length).to.equal(3);
  const sum = el.sizes.reduce((a, b) => a + b, 0);
  expect(Math.round(sum)).to.equal(100);
  expect(el.shadowRoot!.querySelectorAll('[part="divider"]').length).to.equal(
    2
  );
});

it("gives every slotted panel box-sizing: border-box so its own padding/border stays inside its flex-basis allocation, not just declared in the stylesheet", async () => {
  const el = (await fixture(html`
    <lr-multi-split style="inline-size: 300px; block-size: 120px"
      ><div style="padding: 20px; border: 5px solid black;">A</div>
      <div>B</div></lr-multi-split
    >`)) as LyraMultiSplit;
  await elementUpdated(el);
  const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
  expect(getComputedStyle(panelA).boxSizing).to.equal("border-box");
  expect(getComputedStyle(panelB).boxSizing).to.equal("border-box");

  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  const baseRect = base.getBoundingClientRect();
  const aRect = panelA.getBoundingClientRect();
  const bRect = panelB.getBoundingClientRect();
  const dividerRect = divider.getBoundingClientRect();

  // Padding + border on the rendered box (getBoundingClientRect always reports the border box)
  // still add up to no more than the container -- a content-box panel with the same padding/
  // border would push this total past baseRect.width instead.
  expect(aRect.width + dividerRect.width + bRect.width).to.be.at.most(
    baseRect.width + 0.5
  );
  expect(aRect.right).to.be.at.most(baseRect.right + 0.5);
});

it("formats divider indices with the effective locale", async () => {
  const el = (await fixture(
    html`<lr-multi-split lang="ar-EG"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  const label = el
    .shadowRoot!.querySelector('[part="divider"]')!
    .getAttribute("aria-label")!;
  const number = new Intl.NumberFormat("ar-EG");
  expect(label).to.include(number.format(1));
  expect(label).to.include(number.format(2));
});

it('localizes divider percent value text through a per-instance strings override', async () => {
  const el = (await fixture(html`
    <lr-multi-split .sizes=${[50, 50]}><div>A</div><div>B</div></lr-multi-split>
  `)) as LyraMultiSplit;
  el.strings = { resizeValuePercent: 'Split share {value}' };
  await elementUpdated(el);

  const divider = el.shadowRoot!.querySelector('[part="divider"]') as HTMLElement;
  expect(divider.getAttribute('aria-valuenow')).to.equal('50');
  expect(divider.getAttribute('aria-valuetext')).to.equal('Split share 50');
});

it('formats divider percent value text with the effective locale', async () => {
  const el = (await fixture(html`
    <lr-multi-split lang="ar-EG" .sizes=${[50, 50]}><div>A</div><div>B</div></lr-multi-split>
  `)) as LyraMultiSplit;
  await elementUpdated(el);

  const divider = el.shadowRoot!.querySelector('[part="divider"]') as HTMLElement;
  expect(divider.getAttribute('aria-valuetext')).to.include(
    new Intl.NumberFormat('ar-EG').format(50),
  );
});

it("resizes via keyboard on a divider and emits lr-resize", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  expect(divider.getAttribute("role")).to.equal("separator");
  const before = el.sizes[0]!;
  let detail: { sizes: number[] } | undefined;
  el.addEventListener("lr-resize", (e) => (detail = (e as CustomEvent).detail));
  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await elementUpdated(el);
  expect(el.sizes[0]!).to.be.greaterThan(before);
  expect(detail!.sizes[0]!).to.equal(el.sizes[0]!);
});

it("emits a cancelable resize request before the committed event and keeps direct sizes assignments silent", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  const before = [...el.sizes];
  let requests = 0;
  let committed = 0;
  let request:
    | { sizes: number[]; cancelable: boolean; sizesAtDispatch: number[] }
    | undefined;
  let resize:
    | { sizes: number[]; cancelable: boolean; sizesAtDispatch: number[] }
    | undefined;

  el.addEventListener("lr-resize-request", (event) => {
    const requestEvent = event as CustomEvent<{ sizes: number[] }>;
    requests += 1;
    request = {
      sizes: [...requestEvent.detail.sizes],
      cancelable: requestEvent.cancelable,
      sizesAtDispatch: [...el.sizes],
    };
  });
  el.addEventListener("lr-resize", (event) => {
    const resizeEvent = event as CustomEvent<{ sizes: number[] }>;
    committed += 1;
    resize = {
      sizes: [...resizeEvent.detail.sizes],
      cancelable: resizeEvent.cancelable,
      sizesAtDispatch: [...el.sizes],
    };
  });

  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await elementUpdated(el);

  expect(request).to.deep.equal({
    sizes: [...el.sizes],
    cancelable: true,
    sizesAtDispatch: before,
  });
  expect(resize).to.deep.equal({
    sizes: [...el.sizes],
    cancelable: false,
    sizesAtDispatch: [...el.sizes],
  });

  el.sizes = [40, 60];
  await elementUpdated(el);
  expect(requests).to.equal(1);
  expect(committed).to.equal(1);
});

it("lets listeners veto proposed pointer and keyboard resizes without committing or persisting", async () => {
  const storageKey = `split-vetoed-resize-${Math.random()}`;
  const fullKey = `lr-multi-split:${storageKey}:panels`;
  localStorage.removeItem(fullKey);
  const el = (await fixture(
    html`<lr-multi-split storage-key=${storageKey}
      ><div panel-id="first">A</div>
      <div panel-id="second">B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 200);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  divider.setPointerCapture = () => {};
  const before = [...el.sizes];
  const requests: Array<{
    sizes: number[];
    cancelable: boolean;
    sizesAtDispatch: number[];
  }> = [];
  let committed = 0;
  const veto = (event: Event): void => {
    const request = event as CustomEvent<{ sizes: number[] }>;
    requests.push({
      sizes: [...request.detail.sizes],
      cancelable: request.cancelable,
      sizesAtDispatch: [...el.sizes],
    });
    request.preventDefault();
  };
  const countCommitted = (): void => {
    committed += 1;
  };
  el.addEventListener("lr-resize-request", veto);
  el.addEventListener("lr-resize", countCommitted);

  try {
    pointerDown(divider, 201, 100);
    pointerMove(201, 140);
    const keydown = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    });
    divider.dispatchEvent(keydown);
    await elementUpdated(el);

    expect(keydown.defaultPrevented).to.equal(true);
    expect(el.sizes).to.deep.equal(before);
    expect(committed).to.equal(0);
    expect(localStorage.getItem(fullKey)).to.equal(null);
    expect(requests).to.deep.equal([
      { sizes: [70, 30], cancelable: true, sizesAtDispatch: [50, 50] },
      { sizes: [52, 48], cancelable: true, sizesAtDispatch: [50, 50] },
    ]);

    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 201 }));
    expect(localStorage.getItem(fullKey)).to.equal(null);
  } finally {
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 201 }));
    el.removeEventListener("lr-resize-request", veto);
    el.removeEventListener("lr-resize", countCommitted);
    localStorage.removeItem(fullKey);
  }
});

it('mirrors ArrowRight/ArrowLeft under dir="rtl", since panels reorder visually via flex order', async () => {
  const el = (await fixture(
    html`<lr-multi-split dir="rtl"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  const before = el.sizes[0]!;

  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await elementUpdated(el);
  expect(el.sizes[0]!).to.be.lessThan(before);

  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  await elementUpdated(el);
  expect(el.sizes[0]!).to.equal(before);
});

it('does not swap ArrowUp/ArrowDown for vertical orientation under dir="rtl" (direction only affects the horizontal inline axis)', async () => {
  const el = (await fixture(
    html`<lr-multi-split dir="rtl" orientation="vertical"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  const before = el.sizes[0]!;
  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
  );
  await elementUpdated(el);
  expect(el.sizes[0]!).to.be.greaterThan(before);
});

it('mirrors pointer-drag direction under dir="rtl" so it grows the panel under the pointer', async () => {
  const el = (await fixture(
    html`<lr-multi-split dir="rtl"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  Object.defineProperty(base, "clientWidth", {
    value: 200,
    configurable: true,
  });
  divider.setPointerCapture = () => {};

  const before = el.sizes[0]!;
  divider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 100,
    })
  );
  // Physically-rightward drag under RTL shrinks panel[0] (rendered on the
  // right via flex `order`), the mirror image of the LTR case.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 150 })
  );
  expect(el.sizes[0]!).to.be.lessThan(before);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
});

it('ends an in-flight divider drag when an ancestor flips direction', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div dir="ltr"><lr-multi-split><div>A</div><div>B</div></lr-multi-split></div>
  `);
  const el = wrapper.querySelector('lr-multi-split') as LyraMultiSplit;
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const divider = el.shadowRoot!.querySelector('[part="divider"]') as HTMLElement;
  mockWidth(base, 200);
  divider.setPointerCapture = () => {};
  const before = [...el.sizes];
  pointerDown(divider, 98, 100);
  wrapper.dir = 'rtl';
  pointerMove(98, 140);
  window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 98 }));
  expect(el.sizes).to.deep.equal(before);
});

it("ignores secondary mouse and pen button drags while keeping concurrent touch drags active", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div>
      <div>C</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 300);
  const dividers = [
    ...el.shadowRoot!.querySelectorAll('[part="divider"]'),
  ] as HTMLElement[];
  const captured: number[] = [];
  dividers.forEach(
    (divider) =>
      (divider.setPointerCapture = (pointerId: number) =>
        captured.push(pointerId))
  );
  const before = [...el.sizes];
  let resizeEvents = 0;
  el.addEventListener("lr-resize", () => resizeEvents++);

  for (const { pointerId, pointerType, button } of [
    { pointerId: 93, pointerType: "mouse", button: 1 },
    { pointerId: 94, pointerType: "mouse", button: 2 },
    { pointerId: 95, pointerType: "pen", button: 2 },
  ]) {
    dividers[0]!.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId,
        pointerType,
        button,
        clientX: 100,
      })
    );
    pointerMove(pointerId, 130);
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId }));
  }

  expect(captured).to.deep.equal([]);
  expect(el.sizes).to.deep.equal(before);
  expect(resizeEvents).to.equal(0);

  dividers[0]!.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 96,
      pointerType: "touch",
      button: 0,
      clientX: 100,
    })
  );
  dividers[1]!.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 97,
      pointerType: "touch",
      button: 0,
      clientX: 200,
    })
  );
  pointerMove(96, 130);
  pointerMove(97, 230);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 96 }));
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 97 }));

  expect(captured).to.deep.equal([96, 97]);
  expect(el.sizes[0]!).to.be.greaterThan(before[0]!);
  expect(el.sizes[2]).to.be.lessThan(before[2]!);
  expect(resizeEvents).to.equal(2);
});

it("ends a horizontal drag when its live allocation collapses to zero without emitting NaN sizes", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  let width = 200;
  Object.defineProperty(base, "clientWidth", {
    get: () => width,
    configurable: true,
  });
  divider.setPointerCapture = () => {};
  let resizeEvents = 0;
  el.addEventListener("lr-resize", () => resizeEvents++);

  pointerDown(divider, 91, 100);
  width = 0;
  pointerMove(91, 100);
  await el.updateComplete;

  expect(el.sizes.every(Number.isFinite)).to.be.true;
  expect(el.sizes).to.deep.equal([50, 50]);
  expect(resizeEvents).to.equal(0);

  width = 200;
  pointerMove(91, 140);
  expect(el.sizes).to.deep.equal([50, 50]);
  expect(resizeEvents).to.equal(0);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 91 }));
});

it("ends a vertical drag when its live allocation collapses to zero without emitting NaN sizes", async () => {
  const el = (await fixture(
    html`<lr-multi-split orientation="vertical"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  let height = 200;
  Object.defineProperty(base, "clientHeight", {
    get: () => height,
    configurable: true,
  });
  divider.setPointerCapture = () => {};
  let resizeEvents = 0;
  el.addEventListener("lr-resize", () => resizeEvents++);

  divider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 92,
      clientY: 100,
    })
  );
  height = 0;
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 92, clientY: 100 })
  );
  await el.updateComplete;

  expect(el.sizes.every(Number.isFinite)).to.be.true;
  expect(el.sizes).to.deep.equal([50, 50]);
  expect(resizeEvents).to.equal(0);

  height = 200;
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 92, clientY: 140 })
  );
  expect(el.sizes).to.deep.equal([50, 50]);
  expect(resizeEvents).to.equal(0);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 92 }));
});

it("ends an in-flight drag when the effective orientation changes instead of reinterpreting its coordinates", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  mockWidth(base, 200);
  Object.defineProperty(base, "clientHeight", {
    value: 200,
    configurable: true,
  });
  divider.setPointerCapture = () => {};
  const before = [...el.sizes];
  let resizeEvents = 0;
  el.addEventListener("lr-resize", () => resizeEvents++);

  pointerDown(divider, 93, 100);
  el.orientation = "vertical";
  await elementUpdated(el);
  expect(el.effectiveOrientation).to.equal("vertical");

  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 93, clientY: 180 })
  );
  expect(el.sizes).to.deep.equal(before);
  expect(resizeEvents).to.equal(0);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 93 }));
});

it("ends an in-flight drag when collapse revokes that divider's capability", async () => {
  const storageKey = `test-split-capability-revocation-${Math.random()}`;
  const fullKey = `lr-multi-split:${storageKey}:panels`;
  localStorage.removeItem(fullKey);
  const el = (await fixture(
    html`<lr-multi-split collapse="start" storage-key=${storageKey}
      ><div panel-id="first">A</div>
      <div panel-id="second">B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  el.collapseState = "wide";
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  mockWidth(base, 200);
  divider.setPointerCapture = () => {};
  const before = [...el.sizes];
  let resizeEvents = 0;
  el.addEventListener("lr-resize", () => resizeEvents++);

  pointerDown(divider, 94, 100);
  el.collapseState = "rail";
  await elementUpdated(el);
  expect(divider.getAttribute("aria-disabled")).to.equal("true");

  pointerMove(94, 160);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 94 }));
  expect(el.sizes).to.deep.equal(before);
  expect(resizeEvents).to.equal(0);
  expect(localStorage.getItem(fullKey)).to.equal(null);
});

it("ends an in-flight drag when collapse moves rail capability to its divider", async () => {
  const storageKey = `test-split-capability-move-${Math.random()}`;
  const fullKey = `lr-multi-split:${storageKey}:panels`;
  localStorage.removeItem(fullKey);
  const el = (await fixture(
    html`<lr-multi-split collapse="start" storage-key=${storageKey}
      ><div panel-id="first">A</div>
      <div panel-id="second">B</div>
      <div panel-id="third">C</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  el.collapseState = "rail";
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 300);
  const dividers = [
    ...el.shadowRoot!.querySelectorAll('[part="divider"]'),
  ] as HTMLElement[];
  expect(dividers[0]!.getAttribute("aria-disabled")).to.equal("true");
  expect(dividers[1]!.getAttribute("aria-disabled")).to.equal("false");
  dividers[1]!.setPointerCapture = () => {};

  pointerDown(dividers[1]!, 95, 200);
  el.collapse = "end";
  await elementUpdated(el);
  const currentDividers = [
    ...el.shadowRoot!.querySelectorAll('[part="divider"]'),
  ] as HTMLElement[];
  expect(currentDividers[1]!.getAttribute("aria-disabled")).to.equal("true");

  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 95 }));
  expect(localStorage.getItem(fullKey)).to.equal(null);
});

it("clamps panel sizes to the configured minimum", async () => {
  const el = (await fixture(
    html`<lr-multi-split min="20"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  el.sizes = [20, 80];
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  await elementUpdated(el);
  expect(el.sizes[0]!).to.equal(20);
});

it("rejects infeasible aggregate minimums, reports the issue, and keeps resizing usable", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div>
      <div>C</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  const invalid = oneEvent(el, "lr-multi-split-constraints-invalid");
  el.min = 40;
  const event = (await invalid) as CustomEvent<{
    reason: string;
    panelCount: number;
    minimumTotal: number;
    maximumTotal: number | null;
  }>;
  await elementUpdated(el);

  expect(event.detail.reason).to.equal("minimum-total");
  expect(event.detail.panelCount).to.equal(3);
  expect(event.detail.minimumTotal).to.equal(120);
  expect(event.detail.maximumTotal).to.equal(null);

  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  expect(divider.getAttribute("aria-valuemin")).to.equal("33");
  const before = el.sizes[0]!;
  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await elementUpdated(el);
  expect(el.sizes[0]!).to.be.greaterThan(before);
});

it("is accessible", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await expect(el).to.be.accessible();
});

it("persists sizes to localStorage when storageKey is set", async () => {
  const storageKey = "test-split-" + Math.random();
  localStorage.clear();

  const el = (await fixture(
    html`<lr-multi-split storage-key=${storageKey}
      ><div panel-id="navigation">A</div>
      <div panel-id="content">B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);

  el.sizes = [25, 75];
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await elementUpdated(el);

  const stored = localStorage.getItem(`lr-multi-split:${storageKey}:panels`);
  expect(stored).to.not.be.null;
  const parsed = JSON.parse(stored!);
  expect(parsed).to.deep.equal({
    version: 1,
    panels: [
      { panelId: "navigation", size: 27 },
      { panelId: "content", size: 73 },
    ],
  });
});

it('honors an explicit, valid sizes binding over stale persisted localStorage data (regression)', async () => {
  const storageKey = 'test-split-explicit-sizes-wins-' + Math.random();
  localStorage.setItem(
    `lr-multi-split:${storageKey}:panels`,
    JSON.stringify({
      version: 1,
      panels: [
        { panelId: 'content', size: 25 },
        { panelId: 'navigation', size: 75 },
      ],
    }),
  );

  const el = (await fixture(html`
    <lr-multi-split storage-key=${storageKey} .sizes=${[30, 70]}
      ><div panel-id="content">Content</div>
      <div panel-id="navigation">Navigation</div></lr-multi-split
    >
  `)) as LyraMultiSplit;
  await elementUpdated(el);

  expect(el.sizes).to.deep.equal([30, 70]);
});

it("restores and reconciles persisted sizes by panelId across a reordered panel sequence", async () => {
  const storageKey = "test-split-identity-" + Math.random();
  localStorage.setItem(
    `lr-multi-split:${storageKey}:panels`,
    JSON.stringify({
      version: 1,
      panels: [
        { panelId: "navigation", size: 25 },
        { panelId: "content", size: 75 },
      ],
    })
  );

  const el = (await fixture(
    html`<lr-multi-split storage-key=${storageKey}
      ><div panel-id="content">Content</div>
      <div panel-id="navigation">Navigation</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);

  expect(el.sizes).to.deep.equal([75, 25]);

  const slot = el.shadowRoot!.querySelector("slot") as HTMLSlotElement;
  const slotChanged = oneEvent(slot, "slotchange");
  el.prepend(el.lastElementChild!);
  await slotChanged;
  await elementUpdated(el);
  expect(el.sizes).to.deep.equal([25, 75]);
});

it("restores surviving panel sizes by panelId when the persisted panel count changes", async () => {
  const storageKey = "test-split-identity-count-" + Math.random();
  localStorage.setItem(
    `lr-multi-split:${storageKey}:panels`,
    JSON.stringify({
      version: 1,
      panels: [
        { panelId: "navigation", size: 25 },
        { panelId: "content", size: 75 },
      ],
    })
  );

  const el = (await fixture(
    html`<lr-multi-split storage-key=${storageKey}
      ><div panel-id="content">Content</div>
      <div panel-id="navigation">Navigation</div>
      <div panel-id="inspector">Inspector</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);

  expect(el.sizes[0]!).to.be.closeTo(50, 0.001);
  expect(el.sizes[1]!).to.be.closeTo(100 / 6, 0.001);
  expect(el.sizes[2]).to.be.closeTo(100 / 3, 0.001);
});

it("fails persistence closed when panelId values are missing or duplicated", async () => {
  const storageKey = "test-split-invalid-identity-" + Math.random();
  const el = (await fixture(
    html`<lr-multi-split storage-key=${storageKey}
      ><div panel-id="same">First</div>
      <div panel-id="same">Duplicate</div>
      <div>Missing</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);

  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await elementUpdated(el);

  expect(localStorage.getItem(`lr-multi-split:${storageKey}:panels`)).to.equal(
    null
  );
});

it("fails persistence closed for a whitespace-unstable panelId instead of rewriting it", async () => {
  const storageKey = "test-split-whitespace-identity-" + Math.random();
  const el = (await fixture(
    html`<lr-multi-split storage-key=${storageKey}
      ><div panel-id=" navigation ">Navigation</div>
      <div panel-id="content">Content</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);

  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await elementUpdated(el);

  expect(localStorage.getItem(`lr-multi-split:${storageKey}:panels`)).to.equal(
    null
  );
});

it("honors a valid pre-set sizes property at connect, without regenerating an equal split", async () => {
  const el = (await fixture(
    html`<lr-multi-split .sizes=${[30, 70]}
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.sizes).to.deep.equal([30, 70]);
});

describe('multi-split reflection, drag cancellation, pixel constraints, and collapsePane focus options', () => {
  it('repairs collapse-state attribute back to effective state for auto and repeated disallowed writes', async () => {
    const el = await fixture<LyraMultiSplit>(html`
      <lr-multi-split collapse="start" style="inline-size: 1000px; block-size: 200px">
        <div>A</div>
        <div>B</div>
      </lr-multi-split>
    `);
    await elementUpdated(el);
    expect(el.collapseState).to.equal('wide');

    el.setAttribute('collapse-state', 'auto');
    await elementUpdated(el);
    expect(el.collapseState).to.equal('wide');
    expect(el.getAttribute('collapse-state')).to.equal('wide');

    const disabledCollapse = await fixture<LyraMultiSplit>(html`
      <lr-multi-split collapse="none" style="inline-size: 1000px; block-size: 200px">
        <div>A</div>
        <div>B</div>
      </lr-multi-split>
    `);
    await elementUpdated(disabledCollapse);
    disabledCollapse.setAttribute('collapse-state', 'rail');
    await elementUpdated(disabledCollapse);
    expect(disabledCollapse.getAttribute('collapse-state')).to.equal('wide');

    disabledCollapse.setAttribute('collapse-state', 'rail');
    await elementUpdated(disabledCollapse);
    expect(disabledCollapse.collapseState).to.equal('wide');
    expect(disabledCollapse.getAttribute('collapse-state')).to.equal('wide');
  });

  it('cancels an active pointer drag when disabled becomes true and does not settle on pointerup', async () => {
    const storageKey = `test-split-disable-drag-${Math.random()}`;
    const fullKey = `lr-multi-split:${storageKey}:panels`;
    localStorage.removeItem(fullKey);
    const el = await fixture<LyraMultiSplit>(html`
      <lr-multi-split storage-key=${storageKey} style="inline-size: 500px; block-size: 200px">
        <div panel-id="a">A</div>
        <div panel-id="b">B</div>
      </lr-multi-split>
    `);
    await elementUpdated(el);
    let settled = 0;
    el.addEventListener('lr-resize-change', () => { settled += 1; });

    const divider = el.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
    pointerDown(divider, 42, 250);
    pointerMove(42, 300);
    await elementUpdated(el);

    el.disabled = true;
    await elementUpdated(el);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 42 }));
    await elementUpdated(el);

    expect(settled).to.equal(0);
    expect(localStorage.getItem(fullKey)).to.equal(null);
  });

  it('computes initial divider ARIA from pixel constraints and re-evaluates maxPx-only constraints on resize', async () => {
    const el = await fixture<LyraMultiSplit>(html`
      <lr-multi-split
        style="inline-size: 500px; block-size: 200px"
        .panelConstraints=${[{ minPx: 100, maxPx: 200 }, {}]}
      >
        <div>A</div>
        <div>B</div>
      </lr-multi-split>
    `);
    await elementUpdated(el);
    const divider = el.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
    expect(divider.getAttribute('aria-valuemin')).to.equal('20');
    expect(divider.getAttribute('aria-valuemax')).to.equal('40');

    const maxOnly = await fixture<LyraMultiSplit>(html`
      <lr-multi-split
        style="inline-size: 300px; block-size: 200px"
        .panelConstraints=${[{ maxPx: 200 }, { maxPx: 200 }]}
      >
        <div>A</div>
        <div>B</div>
      </lr-multi-split>
    `);
    await elementUpdated(maxOnly);
    const invalidPromise = oneEvent(maxOnly, 'lr-multi-split-constraints-invalid');
    maxOnly.style.inlineSize = '600px';
    const invalidEvent = await invalidPromise;
    expect(invalidEvent.detail.reason).to.equal('maximum-total');
  });

  it('supports restoreFocus: false and explicit returnFocusTo in collapsePane()', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <button id="launcher" type="button">Menu</button>
        <input id="destination" aria-label="Destination">
        <button id="alternate" type="button">Alternate</button>
        <lr-multi-split
          collapse="start"
          for="launcher"
          float-breakpoint="500"
          style="inline-size: 320px; block-size: 240px"
        >
          <div><button id="inside" type="button">Inside</button></div>
          <div>Main</div>
        </lr-multi-split>
      </div>
    `);
    const split = wrapper.querySelector<LyraMultiSplit>('lr-multi-split')!;
    const destination = wrapper.querySelector<HTMLInputElement>('#destination')!;
    const alternate = wrapper.querySelector<HTMLButtonElement>('#alternate')!;
    await elementUpdated(split);
    await waitUntil(() => split.collapseState === 'floating');

    split.expandPane();
    await elementUpdated(split);
    expect(split.open).to.equal(true);

    split.collapsePane({ restoreFocus: false });
    await elementUpdated(split);
    destination.focus();
    await nextFrame();
    await nextFrame();
    expect(split.open).to.equal(false);
    expect(document.activeElement?.id).to.equal('destination');

    split.expandPane();
    await elementUpdated(split);
    expect(split.open).to.equal(true);

    const options = { returnFocusTo: alternate as HTMLElement };
    split.collapsePane(options);
    options.returnFocusTo = destination;
    await elementUpdated(split);
    await nextFrame();
    expect(split.open).to.equal(false);
    expect(document.activeElement?.id).to.equal('alternate');
  });
});

for (const phase of ['lr-resize-request', 'lr-resize', 'before release', 'before move'] as const) {
  it(`keeps another view's saved multi-split sizes when storage-key changes ${phase}`, async () => {
    const name = 'multi-split-storage-switch';
    const key = `lr-multi-split:${name}:panels`;
    const previous = localStorage.getItem(key);
    try {
      localStorage.removeItem(key);
      const el = await fixture<LyraMultiSplit>(html`
        <lr-multi-split style="inline-size:500px;block-size:200px">
          <div panel-id="a">A</div><div panel-id="b">B</div>
        </lr-multi-split>`);
      await elementUpdated(el);
      const divider = el.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
      let settled = 0;
      el.addEventListener('lr-resize-change', () => { settled++; });
      if (phase === 'before release' || phase === 'before move') {
        pointerDown(divider, 95, 250);
        if (phase === 'before move') el.storageKey = name;
        pointerMove(95, 300);
        if (phase === 'before release') el.storageKey = name;
        window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 95 }));
        expect(el.sizes[0]! > 50).to.equal(phase === 'before release');
      } else {
        el.addEventListener(phase, () => { el.storageKey = name; }, { once: true });
        divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      }
      expect(el.storageKey).to.equal(name);
      expect(localStorage.getItem(key)).to.equal(null);
      expect(settled).to.equal(0);
    } finally {
      if (previous === null) localStorage.removeItem(key);
      else localStorage.setItem(key, previous);
    }
  });
}
