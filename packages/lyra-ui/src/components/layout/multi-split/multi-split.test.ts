import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import {
  fixture,
  expect,
  html,
  elementUpdated,
  oneEvent,
  waitUntil,
} from "@open-wc/testing";
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import "../../lr-multi-split.js";
import type {
  LyraMultiSplit,
  LyraMultiSplitToggleDetail,
} from '../../lr-multi-split.js';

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

function mockWidth(el: HTMLElement, width: number): void {
  Object.defineProperty(el, "clientWidth", {
    value: width,
    configurable: true,
  });
}

function pointerDown(el: HTMLElement, pointerId: number, x: number) {
  el.dispatchEvent(
    new PointerEvent("pointerdown", { pointerId, clientX: x, bubbles: true })
  );
}
function pointerMove(pointerId: number, x: number) {
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId, clientX: x })
  );
}

/** Spies on native observation for fixtures whose synthetic width matches their actual allocation.
 *  This preserves real delivery and reconnect behavior. Use installStubResizeObserver() when a
 *  test deliberately supplies a width or geometry that differs from the rendered fixture. */
function installResizeObserverSpy(): {
  callbacks: ResizeObserverCallback[];
  restore: () => void;
} {
  const callbacks: ResizeObserverCallback[] = [];
  const OriginalRO = window.ResizeObserver;
  class SpyResizeObserver extends OriginalRO {
    constructor(callback: ResizeObserverCallback) {
      super(callback);
      callbacks.push(callback);
    }
  }
  (
    window as unknown as { ResizeObserver: typeof ResizeObserver }
  ).ResizeObserver = SpyResizeObserver;
  return {
    callbacks,
    restore: () => {
      (
        window as unknown as { ResizeObserver: typeof ResizeObserver }
      ).ResizeObserver = OriginalRO;
    },
  };
}

/** Supplies only the explicit measurements a test fires. A real observer would contradict a
 *  synthetic width or mocked geometry, racing state assertions and responsive layout changes.
 *  Native allocation and observer lifecycle contracts have separate rendered tests. Restore in
 *  a finally block so later native-observer fixtures retain the browser constructor. */
function installStubResizeObserver(): {
  callbacks: ResizeObserverCallback[];
  restore: () => void;
} {
  const callbacks: ResizeObserverCallback[] = [];
  const OriginalRO = window.ResizeObserver;
  class StubResizeObserver implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      callbacks.push(callback);
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  (
    window as unknown as { ResizeObserver: typeof ResizeObserver }
  ).ResizeObserver = StubResizeObserver;
  return {
    callbacks,
    restore: () => {
      (
        window as unknown as { ResizeObserver: typeof ResizeObserver }
      ).ResizeObserver = OriginalRO;
    },
  };
}

interface OwnerResizeObserverRecord {
  callback: ResizeObserverCallback;
  observed: Element[];
  disconnectCalls: number;
  observer: ResizeObserver;
}

function installOwnerResizeObserverStub(owner: Window): {
  records: OwnerResizeObserverRecord[];
  restore(): void;
} {
  const original = owner.ResizeObserver;
  const records: OwnerResizeObserverRecord[] = [];
  class OwnerResizeObserver implements ResizeObserver {
    private readonly record: OwnerResizeObserverRecord;

    constructor(callback: ResizeObserverCallback) {
      this.record = {
        callback,
        observed: [],
        disconnectCalls: 0,
        observer: this,
      };
      records.push(this.record);
    }

    observe(target: Element): void {
      this.record.observed.push(target);
    }

    unobserve(): void {}

    disconnect(): void {
      this.record.disconnectCalls += 1;
    }
  }
  (
    owner as unknown as { ResizeObserver: typeof ResizeObserver }
  ).ResizeObserver = OwnerResizeObserver;
  return {
    records,
    restore(): void {
      (
        owner as unknown as { ResizeObserver: typeof ResizeObserver }
      ).ResizeObserver = original;
    },
  };
}

/** A `window.matchMedia` stand-in whose `(max-width: <n>px)` queries are evaluated against a
 *  mutable pretend viewport width, so a test can cross a viewport-basis breakpoint on demand —
 *  the real viewport can't be resized from inside the test page. `px` is the only unit understood
 *  (the component serializes a bare number to `px` and hands any other unit to the browser
 *  verbatim), and the comparison is `<=`, matching real `max-width` semantics. Restore in a
 *  `finally`. */
function installMatchMediaStub(initialWidth: number): {
  setWidth(width: number): void;
  restore(): void;
} {
  const original = window.matchMedia;
  let width = initialWidth;
  const lists: Array<{
    media: string;
    max: number;
    listeners: Set<(e: MediaQueryListEvent) => void>;
  }> = [];

  window.matchMedia = ((query: string) => {
    const match = /\(max-width:\s*([\d.]+)px\)/.exec(query);
    const max = match ? Number.parseFloat(match[1]!) : Number.NaN;
    const entry = {
      media: query,
      max,
      listeners: new Set<(e: MediaQueryListEvent) => void>(),
    };
    lists.push(entry);
    return {
      media: query,
      get matches() {
        return width <= max;
      },
      addEventListener: (_type: string, fn: (e: MediaQueryListEvent) => void) =>
        entry.listeners.add(fn),
      removeEventListener: (
        _type: string,
        fn: (e: MediaQueryListEvent) => void
      ) => entry.listeners.delete(fn),
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;

  return {
    setWidth(next: number): void {
      const before = lists.map((entry) => width <= entry.max);
      width = next;
      lists.forEach((entry, i) => {
        const matches = width <= entry.max;
        if (matches === before[i]) return;
        for (const fn of [...entry.listeners])
          fn({ matches, media: entry.media } as MediaQueryListEvent);
      });
    },
    restore(): void {
      window.matchMedia = original;
    },
  };
}

function fireCollapseResize(
  callback: ResizeObserverCallback,
  width: number
): void {
  callback(
    [
      {
        contentBoxSize: [{ inlineSize: width, blockSize: 0 }],
      } as unknown as ResizeObserverEntry,
    ],
    {} as ResizeObserver
  );
}

/** Older ResizeObserver implementations omit contentBoxSize. The component must still classify
 * the allocation from its observed base element's rendered geometry. */
function fireCollapseResizeWithoutContentBox(
  callback: ResizeObserverCallback
): void {
  callback([{} as ResizeObserverEntry], {} as ResizeObserver);
}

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

it("rejects invalid post-mount sizes and keeps the last valid public layout", async () => {
  const el = (await fixture(
    html`<lr-multi-split .sizes=${[30, 70]}
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);

  for (const invalid of [
    [Number.NaN, 100],
    [Number.POSITIVE_INFINITY, 0],
    [-10, 110],
    [5, 95],
    [60, 60],
  ]) {
    el.sizes = invalid;
    await elementUpdated(el);
    expect(el.sizes).to.deep.equal([30, 70]);
  }

  el.orientation = "vertical";
  el.sizes = [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY];
  await elementUpdated(el);
  expect(el.sizes).to.deep.equal([30, 70]);
  const panels = [...el.children] as HTMLElement[];
  expect(
    panels.every((panel) => !getComputedStyle(panel).flexBasis.includes("NaN"))
  ).to.be.true;
});

it("resets to an empty layout when an invalid sizes assignment has no valid previous state to fall back to (zero panels)", async () => {
  const el = (await fixture(
    html`<lr-multi-split></lr-multi-split>`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.sizes).to.deep.equal([]);

  // With zero panels, [] itself never satisfies validLiveSizes (its sum can never reach ~100), so
  // an invalid post-mount assignment has no valid previous layout to roll back to either -- unlike
  // the two-panel case above, where the last valid layout is always available to restore.
  el.sizes = [50, 50];
  await elementUpdated(el);
  expect(el.sizes).to.deep.equal([]);
});

it("re-checks an already-empty sizes array on any unrelated property update, not just a sizes assignment", async () => {
  const el = (await fixture(
    html`<lr-multi-split></lr-multi-split>`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.sizes).to.deep.equal([]);

  // Changing an unrelated property (not `sizes`) still runs willUpdate(); with zero panels the
  // `ensureSizes()` re-check on an already-empty array is a no-op, but it must run without
  // throwing and without changing `sizes`.
  el.min = 20;
  await elementUpdated(el);
  expect(el.sizes).to.deep.equal([]);
  expect(el.min).to.equal(20);
});

it("honors initialization-only properties assigned after connection but before the first update", async () => {
  const storageKey = "test-split-late-initialization-" + Math.random();
  localStorage.setItem(
    `lr-multi-split:${storageKey}:panels`,
    JSON.stringify({
      version: 1,
      panels: [
        { panelId: "first", size: 35 },
        { panelId: "second", size: 65 },
      ],
    })
  );
  const container = await fixture(html`<div></div>`);
  const el = document.createElement("lr-multi-split");
  const first = document.createElement("div");
  first.setAttribute("panel-id", "first");
  const second = document.createElement("div");
  second.setAttribute("panel-id", "second");
  el.append(first, second);

  // Connecting schedules the first Lit update. A parent renderer may commit property parts later
  // in this same turn, so initialization must not become final inside connectedCallback().
  container.append(el);
  el.defaultSizes = [20, 80];
  el.storageKey = storageKey;
  await el.updateComplete;

  // Persistence still has priority over defaultSizes, proving both late initialization inputs were
  // visible on the same first-update pass rather than the already-committed equal split winning.
  expect(el.sizes).to.deep.equal([35, 65]);
});

it("uses a late-bound defaultSizes value on the first update when no persisted layout exists", async () => {
  const container = await fixture(html`<div></div>`);
  const el = document.createElement("lr-multi-split");
  el.append(document.createElement("div"), document.createElement("div"));

  container.append(el);
  el.defaultSizes = [16.67, 83.33];
  await el.updateComplete;

  expect(el.sizes).to.deep.equal([16.67, 83.33]);
});

it("uses defaultSizes only for initialization, below valid persistence and above equal distribution", async () => {
  const firstVisitKey = "test-split-default-first-" + Math.random();
  const firstVisit = (await fixture(
    html`<lr-multi-split storage-key=${firstVisitKey} .defaultSizes=${[20, 80]}
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(firstVisit);
  expect(firstVisit.sizes).to.deep.equal([20, 80]);

  const restoredKey = "test-split-default-restored-" + Math.random();
  localStorage.setItem(
    `lr-multi-split:${restoredKey}:panels`,
    JSON.stringify({
      version: 1,
      panels: [
        { panelId: "first", size: 35 },
        { panelId: "second", size: 65 },
      ],
    })
  );
  const restored = (await fixture(
    html`<lr-multi-split storage-key=${restoredKey} .defaultSizes=${[20, 80]}
      ><div panel-id="first">A</div>
      <div panel-id="second">B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(restored);
  expect(restored.sizes).to.deep.equal([35, 65]);

  restored.defaultSizes = [10, 90];
  await elementUpdated(restored);
  expect(restored.sizes).to.deep.equal([35, 65]);
});

it("falls back from invalid persisted sizes to defaultSizes through the initialization path", async () => {
  const storageKey = "test-split-default-invalid-" + Math.random();
  localStorage.setItem(
    `lr-multi-split:${storageKey}:panels`,
    JSON.stringify({
      version: 1,
      panels: [
        { panelId: "first", size: 5 },
        { panelId: "second", size: 95 },
      ],
    })
  );
  const el = (await fixture(
    html`<lr-multi-split
      storage-key=${storageKey}
      min="10"
      .defaultSizes=${[25, 75]}
      ><div panel-id="first">A</div>
      <div panel-id="second">B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.sizes).to.deep.equal([25, 75]);
});

it("resolves CSS-length defaultSizes entries against the measured container width", async () => {
  const el = await fixture<LyraMultiSplit>(html`
    <lr-multi-split
      style="display: block; inline-size: 500px;"
      .defaultSizes=${["200px", "300px"]}
    >
      <div>A</div>
      <div>B</div>
    </lr-multi-split>
  `);
  await el.updateComplete;
  expect(el.sizes[0]!).to.be.closeTo(40, 1);
  expect(el.sizes[1]!).to.be.closeTo(60, 1);
});

it("resolves mixed numeric and percent-string defaultSizes against its measured allocation", async () => {
  const el = await fixture<LyraMultiSplit>(html`
    <lr-multi-split
      style="display: block; inline-size: 400px;"
      .defaultSizes=${[25, "75%"]}
    >
      <div>A</div>
      <div>B</div>
    </lr-multi-split>
  `);
  await el.updateComplete;

  // A bare number is a percentage of the measured container, while a `%` string is resolved as
  // the same percentage in pixel space before the mixed list is normalized back to public sizes.
  expect(el.sizes[0]!).to.be.closeTo(25, 1e-6);
  expect(el.sizes[1]!).to.be.closeTo(75, 1e-6);
});

it("still accepts a pure-number defaultSizes array unchanged (unset-regression)", async () => {
  const el = await fixture<LyraMultiSplit>(html`
    <lr-multi-split
      style="display: block; inline-size: 500px;"
      .defaultSizes=${[30, 70]}
    >
      <div>A</div>
      <div>B</div>
    </lr-multi-split>
  `);
  await el.updateComplete;
  expect(el.sizes).to.deep.equal([30, 70]);
});

it("rejects a pure-number defaultSizes array that does not sum to 100 without normalizing it", async () => {
  const el = await fixture<LyraMultiSplit>(html`
    <lr-multi-split
      style="display: block; inline-size: 500px;"
      .defaultSizes=${[30, 60]}
    >
      <div>A</div>
      <div>B</div>
    </lr-multi-split>
  `);
  await el.updateComplete;
  // sum 90 -> rejected -> falls through to the equal split, unchanged from today.
  expect(el.sizes).to.deep.equal([50, 50]);
});

it("falls back to an equal split when the persisted localStorage value is malformed JSON, without throwing", async () => {
  const storageKey = "test-split-malformed-json-" + Math.random();
  localStorage.setItem(`lr-multi-split:${storageKey}:panels`, "not-json{");
  const el = (await fixture(
    html`<lr-multi-split storage-key=${storageKey}
      ><div panel-id="first">A</div>
      <div panel-id="second">B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.sizes).to.deep.equal([50, 50]);
});

it("switches the resize axis from its own inline-size breakpoint and reports the effective orientation", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        orientation-breakpoint="500"
        narrow-orientation="vertical"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    expect(spy.callbacks.length).to.equal(1);

    fireCollapseResize(spy.callbacks[0]!, 320);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    expect(el.getAttribute("data-effective-orientation")).to.equal("vertical");
    const divider = el.shadowRoot!.querySelector(
      '[part="divider"]'
    ) as HTMLElement;
    expect(divider.getAttribute("aria-orientation")).to.equal("horizontal");
    const before = el.sizes[0]!;
    divider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    await elementUpdated(el);
    expect(el.sizes[0]!).to.be.greaterThan(before);

    const changed = oneEvent(el, "lr-multi-split-orientation-change");
    fireCollapseResize(spy.callbacks[0]!, 700);
    expect((await changed).detail).to.deep.equal({ orientation: "horizontal" });
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("horizontal");
    expect(divider.getAttribute("aria-orientation")).to.equal("vertical");
  } finally {
    spy.restore();
  }
});

it("falls back to observed base geometry when a ResizeObserver entry omits contentBoxSize", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="display: block; inline-size: 800px;"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    Object.defineProperty(base, "getBoundingClientRect", {
      configurable: true,
      value: () => new DOMRect(0, 0, 500, 100),
    });

    // 500px is inside the default rail band (400px <= width < 640px). This deliberately omits
    // contentBoxSize, as older ResizeObserver implementations do.
    fireCollapseResizeWithoutContentBox(spy.callbacks[0]!);
    await elementUpdated(el);
    expect(el.collapseState).to.equal("rail");
  } finally {
    spy.restore();
  }
});

it("keeps each divider cursor tied to its effective axis and lets a disabled divider beat it", async () => {
  const el = (await fixture(
    html`<lr-multi-split orientation="vertical" style="block-size: 200px"
      ><div>A</div><div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
  const cursor = (): string => getComputedStyle(divider).cursor;
  const cases: Array<[string, () => void, string]> = [
    ['authored vertical', () => el.removeAttribute('data-effective-orientation'), 'row-resize'],
    ['effective horizontal', () => el.setAttribute('data-effective-orientation', 'horizontal'), 'col-resize'],
    ['effective vertical', () => el.setAttribute('data-effective-orientation', 'vertical'), 'row-resize'],
  ];
  for (const [name, apply, expected] of cases) {
    apply();
    divider.removeAttribute('aria-disabled');
    expect(cursor(), name).to.equal(expected);
    divider.setAttribute('aria-disabled', 'true');
    expect(cursor(), `${name}, disabled`).to.equal('default');
  }
});

it("keeps the authored orientation and no effective marker when no breakpoint is configured", async () => {
  const el = (await fixture(
    html`<lr-multi-split orientation="vertical"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.effectiveOrientation).to.equal("vertical");
  expect(el.hasAttribute("data-effective-orientation")).to.be.false;
});

it("exposes the resolved container-basis orientation breakpoint in pixels via the private accessor", async () => {
  const el = (await fixture(
    html`<lr-multi-split orientation-breakpoint="500"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(
    (
      el as unknown as {
        orientationBreakpoints: { resolved: number | undefined };
      }
    ).orientationBreakpoints.resolved
  ).to.equal(500);

  el.orientationBreakpoint = "abc"; // unresolvable
  await elementUpdated(el);
  expect(
    (
      el as unknown as {
        orientationBreakpoints: { resolved: number | undefined };
      }
    ).orientationBreakpoints.resolved
  ).to.equal(undefined);
});

it("accepts a rem orientation breakpoint, crossing at the same width as the equivalent px number", async () => {
  const spy = installStubResizeObserver();
  const previousRootFontSize = document.documentElement.style.fontSize;
  try {
    // 31.25rem at a 16px root is exactly the 500px the sibling test above uses.
    document.documentElement.style.fontSize = "16px";
    const el = (await fixture(
      html`<lr-multi-split
        orientation-breakpoint="31.25rem"
        narrow-orientation="vertical"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    // The attribute is no longer coerced to a number, so the CSS length survives intact.
    expect(el.orientationBreakpoint).to.equal("31.25rem");
    expect(spy.callbacks.length).to.equal(1);

    fireCollapseResize(spy.callbacks[0]!, 501);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("horizontal");
    expect(el.getAttribute("data-effective-orientation")).to.equal(
      "horizontal"
    );

    fireCollapseResize(spy.callbacks[0]!, 499);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    expect(el.getAttribute("data-effective-orientation")).to.equal("vertical");
  } finally {
    document.documentElement.style.fontSize = previousRootFontSize;
    spy.restore();
  }
});

it("keeps the bare-number orientation breakpoint working from both the attribute and the property", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        orientation-breakpoint="900"
        narrow-orientation="vertical"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    expect(spy.callbacks.length).to.equal(1);

    fireCollapseResize(spy.callbacks[0]!, 899);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    fireCollapseResize(spy.callbacks[0]!, 901);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("horizontal");

    // The same threshold assigned as a real number behaves identically.
    el.orientationBreakpoint = 900;
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("horizontal");
    fireCollapseResize(spy.callbacks[0]!, 899);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    expect(el.getAttribute("data-effective-orientation")).to.equal("vertical");
    fireCollapseResize(spy.callbacks[0]!, 901);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("horizontal");
  } finally {
    spy.restore();
  }
});

it("re-resolves a rem orientation breakpoint per measurement, so a root font-size change moves the crossing width", async () => {
  const spy = installStubResizeObserver();
  const previousRootFontSize = document.documentElement.style.fontSize;
  try {
    document.documentElement.style.fontSize = "16px";
    const el = (await fixture(
      html`<lr-multi-split
        orientation-breakpoint="20rem"
        narrow-orientation="vertical"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);

    // 20rem === 320px here, so 400px is still above the breakpoint.
    fireCollapseResize(spy.callbacks[0]!, 400);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("horizontal");

    // 20rem === 640px now: the *same* measured width is suddenly below it.
    document.documentElement.style.fontSize = "32px";
    fireCollapseResize(spy.callbacks[0]!, 400);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    expect(el.getAttribute("data-effective-orientation")).to.equal("vertical");
  } finally {
    document.documentElement.style.fontSize = previousRootFontSize;
    spy.restore();
  }
});

it("treats an unparseable orientation breakpoint as unset (no observation, no effective marker)", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        orientation-breakpoint="abc"
        narrow-orientation="vertical"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    // Gated on the *resolved* length, not on the raw property being non-null: an
    // unresolvable value must not arm the observer it could never cross.
    expect(spy.callbacks.length).to.equal(0);
    expect(el.effectiveOrientation).to.equal("horizontal");
    expect(el.hasAttribute("data-effective-orientation")).to.be.false;

    // A viewport unit is deliberately unresolvable too (it would mix reference boxes).
    el.orientationBreakpoint = "80vw";
    await elementUpdated(el);
    expect(spy.callbacks.length).to.equal(0);
    expect(el.hasAttribute("data-effective-orientation")).to.be.false;

    // ...but a resolvable value assigned later still arms it normally.
    el.orientationBreakpoint = "500px";
    await elementUpdated(el);
    expect(spy.callbacks.length).to.equal(1);
    fireCollapseResize(spy.callbacks[0]!, 320);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    expect(el.getAttribute("data-effective-orientation")).to.equal("vertical");
  } finally {
    spy.restore();
  }
});

it("supports vertical orientation with vertical arrow keys", async () => {
  const el = (await fixture(
    html`<lr-multi-split orientation="vertical"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.orientation).to.equal("vertical");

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

it("applies flex styles and interleaving order to panels", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div>
      <div>C</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);

  const [panelA, panelB, panelC] = [...el.children] as [HTMLElement, HTMLElement, HTMLElement];
  expect(panelA.style.flex).to.include("%");
  // Panels sit at even order values (0, 2, 4…); dividers (rendered in the
  // shadow root) take the odd slots (1, 3…) in between, so flexbox
  // interleaves panel/divider/panel/divider/panel visually.
  expect(panelA.style.order).to.equal("0");
  expect(panelB.style.order).to.equal("2");
  expect(panelC.style.order).to.equal("4");
});

for (const direction of ["ltr", "rtl"] as const) {
  it(`reserves a contained horizontal divider gutter without stealing ${direction.toUpperCase()} panel input`, async () => {
    const el = (await fixture(html`
      <lr-multi-split
        dir=${direction}
        style="inline-size: 320px; block-size: 120px"
      >
        <button data-side="a" style="inline-size:100%; block-size:100%">
          A
        </button>
        <button data-side="b" style="inline-size:100%; block-size:100%">
          B
        </button>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const divider = el.shadowRoot!.querySelector(
      '[part="divider"]'
    ) as HTMLElement;
    const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
    const baseRect = base.getBoundingClientRect();
    const dividerRect = divider.getBoundingClientRect();
    const aRect = panelA.getBoundingClientRect();
    const bRect = panelB.getBoundingClientRect();

    expect(dividerRect.width).to.be.at.least(36);
    expect(dividerRect.left).to.be.at.least(baseRect.left - 0.5);
    expect(dividerRect.right).to.be.at.most(baseRect.right + 0.5);
    const overlapA =
      Math.min(dividerRect.right, aRect.right) -
      Math.max(dividerRect.left, aRect.left);
    const overlapB =
      Math.min(dividerRect.right, bRect.right) -
      Math.max(dividerRect.left, bRect.left);
    expect(overlapA).to.be.at.most(0.5);
    expect(overlapB).to.be.at.most(0.5);

    const paintedRule = getComputedStyle(divider, "::before");
    expect(parseFloat(paintedRule.width)).to.be.closeTo(3, 0.5);
    expect(parseFloat(paintedRule.left)).to.be.closeTo(
      (dividerRect.width - 3) / 2,
      0.75
    );

    for (const [panel, expected] of [
      [panelA, "a"],
      [panelB, "b"],
    ] as const) {
      const rect = panel.getBoundingClientRect();
      const edgeX =
        Math.abs(rect.right - dividerRect.left) < 1
          ? rect.right - 1
          : rect.left + 1;
      const hit = panel.ownerDocument.elementFromPoint(
        edgeX,
        rect.top + rect.height / 2
      );
      expect(
        (hit as HTMLElement | null)?.closest("button")?.dataset["side"]
      ).to.equal(expected);
    }
  });
}

it("reserves a contained vertical divider gutter and paints only its center", async () => {
  const el = (await fixture(html`
    <lr-multi-split
      orientation="vertical"
      style="inline-size: 320px; block-size: 240px"
    >
      <button data-side="a" style="inline-size:100%; block-size:100%">A</button>
      <button data-side="b" style="inline-size:100%; block-size:100%">B</button>
    </lr-multi-split>
  `)) as LyraMultiSplit;
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
  const baseRect = base.getBoundingClientRect();
  const dividerRect = divider.getBoundingClientRect();

  expect(dividerRect.height).to.be.at.least(36);
  expect(dividerRect.top).to.be.at.least(baseRect.top - 0.5);
  expect(dividerRect.bottom).to.be.at.most(baseRect.bottom + 0.5);
  for (const panel of [panelA, panelB]) {
    const rect = panel.getBoundingClientRect();
    const overlap =
      Math.min(dividerRect.bottom, rect.bottom) -
      Math.max(dividerRect.top, rect.top);
    expect(overlap).to.be.at.most(0.5);
  }

  const paintedRule = getComputedStyle(divider, "::before");
  expect(parseFloat(paintedRule.height)).to.be.closeTo(3, 0.5);
  expect(parseFloat(paintedRule.top)).to.be.closeTo(
    (dividerRect.height - 3) / 2,
    0.75
  );
  const panelRect = panelA.getBoundingClientRect();
  const hit = panelA.ownerDocument.elementFromPoint(
    panelRect.left + panelRect.width / 2,
    panelRect.bottom - 1
  );
  expect(
    (hit as HTMLElement | null)?.closest("button")?.dataset["side"]
  ).to.equal("a");
});

// -- Divider color/thickness cssprop hooks ---------------------------------

it("defaults the divider hairline to --lr-color-border/-brand/-brand+mix with none of the new color cssprops set (unset regression)", async () => {
  const el = (await fixture(html`
    <lr-multi-split style="inline-size: 320px; block-size: 120px"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`)) as LyraMultiSplit;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;

  const expectedResting = resolvedInShadow(
    el,
    "background-color: var(--lr-color-border)",
    "background-color"
  );
  const expectedHover = resolvedInShadow(
    el,
    "background-color: var(--lr-color-brand)",
    "background-color"
  );
  const expectedActive = resolvedInShadow(
    el,
    "background-color: color-mix(in oklab, var(--lr-color-brand), var(--lr-color-mix-partner) var(--lr-color-mix-active))",
    "background-color"
  );

  expect(getComputedStyle(divider, "::before").backgroundColor).to.equal(
    expectedResting
  );

  try {
    await hoverUntilMatched(divider, "the divider never reported :hover");
    await waitUntil(
      () =>
        getComputedStyle(divider, "::before").backgroundColor ===
        expectedHover,
      "the divider hairline never reached its default hover color"
    );
    await sendMouse({ type: "down" });
    await waitUntil(
      () =>
        getComputedStyle(divider, "::before").backgroundColor ===
        expectedActive,
      "the divider hairline never reached its default active color"
    );
  } finally {
    await resetMouse();
  }
});

it("lets a consumer retheme the divider hairline via --lr-multi-split-divider-color/-hover-color/-active-color", async () => {
  const el = (await fixture(html`
    <lr-multi-split
      style="inline-size: 320px; block-size: 120px;
        --lr-multi-split-divider-color: rgb(10, 20, 30);
        --lr-multi-split-divider-hover-color: rgb(40, 50, 60);
        --lr-multi-split-divider-active-color: rgb(70, 80, 90);"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`)) as LyraMultiSplit;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;

  expect(getComputedStyle(divider, "::before").backgroundColor).to.equal(
    "rgb(10, 20, 30)"
  );

  try {
    await hoverUntilMatched(divider, "the divider never reported :hover");
    await waitUntil(
      () =>
        getComputedStyle(divider, "::before").backgroundColor ===
        "rgb(40, 50, 60)",
      "the divider hairline never reached its overridden hover color"
    );
    await sendMouse({ type: "down" });
    await waitUntil(
      () =>
        getComputedStyle(divider, "::before").backgroundColor ===
        "rgb(70, 80, 90)",
      "the divider hairline never reached its overridden active color"
    );
  } finally {
    await resetMouse();
  }
});

it("separates the painted hairline's thickness (--lr-multi-split-divider-thickness) from the pointer target size, without shrinking the WCAG 2.5.8 target", async () => {
  const el = (await fixture(html`
    <lr-multi-split
      style="inline-size: 320px; block-size: 120px; --lr-multi-split-divider-thickness: 9px;"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`)) as LyraMultiSplit;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  const dividerRect = divider.getBoundingClientRect();
  const paintedRule = getComputedStyle(divider, "::before");

  // The painted line grew to the overridden thickness...
  expect(parseFloat(paintedRule.width)).to.be.closeTo(9, 0.5);
  // ...but the pointer target track is untouched -- it's still governed solely by
  // --lr-multi-split-divider-target-size (unset here, so its own default floor).
  expect(dividerRect.width).to.be.at.least(36);
});

it("never shrinks the divider's pointer target even when the painted thickness is set larger than the target track", async () => {
  const el = (await fixture(html`
    <lr-multi-split
      style="inline-size: 320px; block-size: 120px; --lr-multi-split-divider-thickness: 60px;"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`)) as LyraMultiSplit;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  const dividerRect = divider.getBoundingClientRect();

  // The default target-size floor (max(--lr-icon-button-size, --lr-size-3px), 36px today) is
  // unaffected by an oversized thickness hook -- the two are read by disjoint declarations.
  expect(dividerRect.width).to.be.at.least(36);
});

it("reconciles panelCount and sizes when a panel is added after connect (slotchange)", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.sizes.length).to.equal(2);
  expect(el.shadowRoot!.querySelectorAll('[part="divider"]').length).to.equal(
    1
  );

  const slot = el.shadowRoot!.querySelector("slot") as HTMLSlotElement;
  const slotChanged = oneEvent(slot, "slotchange");
  const panelC = document.createElement("div");
  panelC.textContent = "C";
  el.appendChild(panelC);
  await slotChanged;
  await elementUpdated(el);

  expect(el.sizes.length).to.equal(3);
  expect(el.shadowRoot!.querySelectorAll('[part="divider"]').length).to.equal(
    2
  );
});

it("reconciles panelCount and sizes when a panel is removed after connect (slotchange)", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div>
      <div>C</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.sizes.length).to.equal(3);
  expect(el.shadowRoot!.querySelectorAll('[part="divider"]').length).to.equal(
    2
  );

  const slot = el.shadowRoot!.querySelector("slot") as HTMLSlotElement;
  const slotChanged = oneEvent(slot, "slotchange");
  el.removeChild(el.lastElementChild!);
  await slotChanged;
  await elementUpdated(el);

  expect(el.sizes.length).to.equal(2);
  expect(el.shadowRoot!.querySelectorAll('[part="divider"]').length).to.equal(
    1
  );
});

it("clears sizes to an empty array when every panel is removed (panelCount drops to 0)", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.sizes.length).to.equal(2);

  const slot = el.shadowRoot!.querySelector("slot") as HTMLSlotElement;
  const slotChanged = oneEvent(slot, "slotchange");
  while (el.firstElementChild) el.removeChild(el.firstElementChild);
  await slotChanged;
  await elementUpdated(el);

  expect(el.sizes).to.deep.equal([]);
  expect(el.shadowRoot!.querySelectorAll('[part="divider"]').length).to.equal(
    0
  );
});

it("avoids a NaN redistribution divide-by-zero when every kept panel starts at 0% after a panel removal", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div>
      <div>C</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  el.sizes = [0, 0, 100];
  await elementUpdated(el);

  const slot = el.shadowRoot!.querySelector("slot") as HTMLSlotElement;
  const slotChanged = oneEvent(slot, "slotchange");
  el.removeChild(el.lastElementChild!); // removes the one panel holding all the size
  await slotChanged;
  await elementUpdated(el);

  expect(el.sizes.length).to.equal(2);
  el.sizes.forEach((size) => expect(Number.isFinite(size)).to.be.true);
});

it("computes aria-valuemax per divider from its two adjacent panels for 3+ panels", async () => {
  const el = (await fixture(
    html`<lr-multi-split min="10"
      ><div>A</div>
      <div>B</div>
      <div>C</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  el.sizes = [50, 30, 20];
  await elementUpdated(el);
  const dividers = [
    ...el.shadowRoot!.querySelectorAll('[part="divider"]'),
  ] as HTMLElement[];
  expect(dividers.length).to.equal(2);
  // divider 0 sits between panels 0 and 1: max = 50 + 30 - 10 = 70 (not 100 - 10 = 90)
  expect(dividers[0]!.getAttribute("aria-valuemax")).to.equal("70");
  // divider 1 sits between panels 1 and 2: max = 30 + 20 - 10 = 40 (not 90)
  expect(dividers[1]!.getAttribute("aria-valuemax")).to.equal("40");
});

it("reports each divider's achievable ARIA range from both adjacent panel constraints", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div>
      <div>C</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  el.sizes = [50, 30, 20];
  el.panelConstraints = [
    { minPercent: 20, maxPercent: 60 },
    { minPercent: 15, maxPercent: 35 },
    { minPercent: 10, maxPercent: 40 },
  ];
  await elementUpdated(el);
  const dividers = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="divider"]'),
  ];

  expect(
    dividers.map((divider) => [
      divider.getAttribute("aria-valuenow"),
      divider.getAttribute("aria-valuemin"),
      divider.getAttribute("aria-valuemax"),
    ])
  ).to.deep.equal([
    ["50", "45", "60"],
    ["30", "15", "35"],
  ]);
});

it("falls back to 0 for a divider's sizes-derived values when sizes is momentarily shorter than panelCount, without throwing", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  // Bypasses the normal willUpdate()->ensureSizes() reconciliation: render() is called directly
  // (below) before Lit's own update cycle has a chance to correct the mismatch.
  el.sizes = [];
  expect(() => el.render()).to.not.throw();
  await elementUpdated(el);
});

it("does not throw when localStorage.getItem/setItem are unavailable (e.g. blocked or quota-exceeded)", async () => {
  const originalGetItem = localStorage.getItem;
  const originalSetItem = localStorage.setItem;
  localStorage.getItem = () => {
    throw new DOMException("blocked", "SecurityError");
  };
  localStorage.setItem = () => {
    throw new DOMException("blocked", "SecurityError");
  };
  try {
    const el = (await fixture(
      html`<lr-multi-split storage-key="blocked-test"
        ><div panel-id="first">A</div>
        <div panel-id="second">B</div></lr-multi-split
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
  } finally {
    localStorage.getItem = originalGetItem;
    localStorage.setItem = originalSetItem;
  }
});

it("lets a keyboard resize climb out of a sub-min starting size instead of getting stuck", async () => {
  const el = (await fixture(
    html`<lr-multi-split min="0"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  // Simulates the equal-split-across-many-panels case (e.g. 20 panels at 5%
  // each with the default min=10): a panel starts below `min`.
  el.sizes = [5, 95];
  await elementUpdated(el);
  el.min = 10;
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;

  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await elementUpdated(el);
  // Clamps straight to `min` instead of leaving the panel stuck at 5+2=7.
  expect(el.sizes[0]!).to.equal(10);

  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await elementUpdated(el);
  expect(el.sizes[0]!).to.equal(12);
});

it("rejects a stale persisted layout that violates a since-raised min, falling back to an equal split", async () => {
  const storageKey = "test-split-min-raise-" + Math.random();
  localStorage.setItem(
    `lr-multi-split:${storageKey}:panels`,
    JSON.stringify({
      version: 1,
      panels: [
        { panelId: "first", size: 5 },
        { panelId: "second", size: 95 },
      ],
    })
  );

  const el = (await fixture(
    html`<lr-multi-split storage-key=${storageKey} min="10"
      ><div panel-id="first">A</div>
      <div panel-id="second">B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);

  expect(el.sizes[0]!).to.equal(50);
  expect(el.sizes[1]!).to.equal(50);
});

it("preserves and restores custom panel proportions across an appended-then-removed panel", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div>
      <div>C</div>
      <div>D</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  el.sizes = [10, 40, 30, 20];
  await elementUpdated(el);

  const slot = el.shadowRoot!.querySelector("slot") as HTMLSlotElement;
  let slotChanged = oneEvent(slot, "slotchange");
  const panelE = document.createElement("div");
  panelE.textContent = "E";
  el.appendChild(panelE);
  await slotChanged;
  await elementUpdated(el);

  expect(el.sizes.length).to.equal(5);
  const existingTotal = el.sizes.slice(0, 4).reduce((a, b) => a + b, 0);
  const ratios = el.sizes
    .slice(0, 4)
    .map((s) => Math.round((s / existingTotal) * 1000));
  // Relative proportions of the original 4 panels are preserved (10:40:30:20),
  // not reset to a flat 20% each.
  expect(ratios).to.deep.equal([100, 400, 300, 200]);

  slotChanged = oneEvent(slot, "slotchange");
  el.removeChild(panelE);
  await slotChanged;
  await elementUpdated(el);

  expect(el.sizes.length).to.equal(4);
  const original = [10, 40, 30, 20];
  el.sizes.forEach((s, i) => expect(s).to.be.closeTo(original[i]!, 0.001));
});

it("keeps two concurrent pointer drags on different dividers independent (scoped by pointerId)", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div>
      <div>C</div>
      <div>D</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  Object.defineProperty(base, "clientWidth", {
    value: 400,
    configurable: true,
  });
  const dividers = [
    ...el.shadowRoot!.querySelectorAll('[part="divider"]'),
  ] as HTMLElement[];
  dividers.forEach((d) => (d.setPointerCapture = () => {}));

  dividers[0]!.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 100,
    })
  );
  dividers[2]!.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 2,
      clientX: 300,
    })
  );

  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 140 })
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 2, clientX: 340 })
  );

  expect(el.sizes[0]!).to.be.greaterThan(25);
  expect(el.sizes[2]).to.be.greaterThan(25);

  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 2 }));
});

it("keeps sizes summing to 100 when two adjacent dividers are dragged concurrently", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>a</div>
      <div>b</div>
      <div>c</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await el.updateComplete;
  const dividers = el.shadowRoot!.querySelectorAll(
    '[part="divider"]'
  ) as NodeListOf<HTMLElement>;
  Object.defineProperty(
    el.shadowRoot!.querySelector('[part="base"]')!,
    "clientWidth",
    { value: 300, configurable: true }
  );
  (
    dividers[0]! as unknown as { setPointerCapture(id: number): void }
  ).setPointerCapture = () => {};
  (
    dividers[1]! as unknown as { setPointerCapture(id: number): void }
  ).setPointerCapture = () => {};
  pointerDown(dividers[0]!, 1, 100);
  pointerDown(dividers[1]!, 2, 200);
  pointerMove(1, 130); // drag divider 0 right, growing panel 1
  pointerMove(2, 170); // drag divider 1 left, also growing panel 1
  await el.updateComplete;
  const total = el.sizes.reduce((s, n) => s + n, 0);
  expect(total).to.be.closeTo(100, 0.5);
});

it("composes two adjacent concurrent drags correctly when each pointer fires multiple moves (not just one move per pointer)", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div>
      <div>C</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  el.sizes = [40, 30, 30];
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 200); // 1% == 2px, so requested deltas below are exact.
  const dividers = [
    ...el.shadowRoot!.querySelectorAll('[part="divider"]'),
  ] as HTMLElement[];
  dividers.forEach((d) => (d.setPointerCapture = () => {}));

  // Pointer 1 drags divider 0 (the panel0/panel1 pair); pointer 2 drags
  // divider 1 (the panel1/panel2 pair) -- panel1 is the shared panel. Both
  // pointers start, then EACH fires two moves, interleaved, so pointer 1's
  // own second move writes to the shared panel1 in between pointer 2's two
  // moves -- exactly the sequence that contaminates pointer 2's `appliedDelta`
  // under the buggy "absolute since drag-start" formula,
  // even though a single-move-per-pointer test never observes it.
  pointerDown(dividers[0]!, 1, 100);
  pointerDown(dividers[1]!, 2, 300);

  pointerMove(1, 108); // pointer 1 requests +4%
  pointerMove(2, 312); // pointer 2 requests +6%
  pointerMove(1, 114); // pointer 1 requests +7% total (a further +3% own increment)
  pointerMove(2, 322); // pointer 2 requests +11% total (a further +5% own increment)
  await el.updateComplete;

  // Nothing here saturates a bound, so the final sizes must equal simply
  // composing each pointer's own *total* requested delta independently onto
  // the starting sizes: panel0 only ever responds to pointer 1's requests
  // (40 + 7 = 47), panel2 only ever responds to pointer 2's requests
  // (30 - 11 = 19), and the shared panel1 absorbs both (30 - 7 + 11 = 34).
  // The buggy formula instead yields [47, 38, 15] here -- still summing to
  // 100 (so a "sums to 100" assertion alone would miss it), but wrong.
  expect(el.sizes[0]!).to.be.closeTo(47, 1e-9);
  expect(el.sizes[1]!).to.be.closeTo(34, 1e-9);
  expect(el.sizes[2]).to.be.closeTo(19, 1e-9);
  const total = el.sizes.reduce((s, n) => s + n, 0);
  expect(total).to.be.closeTo(100, 1e-9);

  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 2 }));
});

it("returns to the exact starting sizes after a drag saturates a bound and then reverses back to the start position (no drift from the clamped-away delta)", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 100);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  divider.setPointerCapture = () => {};

  divider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 100,
    })
  );
  // Push panel[0] well past the pair's max (90, since panel[1]'s default
  // min=10 caps it) -- this saturates the clamp, discarding part of the
  // requested delta (requested +50, only +40 actually realized).
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 150 })
  );
  expect(el.sizes[0]!).to.equal(90);

  // Reverse partway: still saturated, since the pointer hasn't crossed back
  // under the threshold that would un-clamp it.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 145 })
  );
  expect(el.sizes[0]!).to.equal(90);

  // Return the pointer to its exact starting position: the panel must land
  // back on its exact starting size. A buggy `appliedDelta` that tracks the
  // raw requested delta (instead of what was actually realized post-clamp)
  // loses track of the clamped-away portion and drifts here instead.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 100 })
  );
  expect(el.sizes[0]!).to.equal(50);
  expect(el.sizes[1]!).to.equal(50);

  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
});

it("clears inline flex/order styles from a panel removed from the slot", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div id="p1">a</div>
      <div id="p2">b</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await el.updateComplete;
  const p1 = el.querySelector("#p1") as HTMLElement;
  expect(p1.style.flex).to.not.equal("");
  // Removal only drives a re-render (and thus updated()'s cleanup pass) once
  // the light-DOM mutation's async `slotchange` fires and flips reactive
  // state (panelCount/sizes) -- awaiting `el.updateComplete` alone races
  // that, since it can resolve against an already-settled promise from the
  // *previous* render before slotchange has had a chance to queue the next
  // one. Same pattern the other slotchange-driven tests in this file use.
  const slot = el.shadowRoot!.querySelector("slot") as HTMLSlotElement;
  const slotChanged = oneEvent(slot, "slotchange");
  p1.remove();
  await slotChanged;
  await el.updateComplete;
  expect(p1.style.flex).to.equal("");
  expect(p1.style.order).to.equal("");
});

it("ignores a stray pointermove/pointerup/pointercancel after the element is disconnected mid-drag", async () => {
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
  divider.setPointerCapture = () => {};
  divider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 100,
    })
  );
  const sizesAtDisconnect = [...el.sizes];

  el.remove();

  expect(() => {
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 1, clientX: 200 })
    );
    window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1 }));
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
  }).to.not.throw();
  expect(el.sizes).to.deep.equal(sizesAtDisconnect);
});

it("routes an adopted divider drag through its owner window and removes that realm's listeners on adoption", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 200);
  el.remove();
  const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const frameDocument = frame.contentDocument;
  const frameWindow = frame.contentWindow;
  if (!frameDocument || !frameWindow)
    throw new Error("The iframe realm was unavailable.");
  const originalRemoveEventListener = frameWindow.removeEventListener;
  const removedPointerTypes: string[] = [];
  frameWindow.removeEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions
  ) => {
    if (type.startsWith("pointer") || type === "lostpointercapture")
      removedPointerTypes.push(type);
    if (listener) originalRemoveEventListener.call(frameWindow, type, listener, options);
  }) as typeof frameWindow.removeEventListener;

  try {
    frameDocument.adoptNode(el);
    frameDocument.body.append(el);
    await elementUpdated(el);
    const divider = el.shadowRoot!.querySelector(
      '[part="divider"]'
    ) as HTMLElement;
    divider.setPointerCapture = () => {};
    divider.dispatchEvent(
      new frameWindow.PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 73,
        clientX: 100,
      })
    );
    const initial = [...el.sizes];

    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 73, clientX: 140 })
    );
    expect(
      el.sizes,
      "the ambient window must not own the adopted drag"
    ).to.deep.equal(initial);

    frameWindow.dispatchEvent(
      new frameWindow.PointerEvent("pointermove", {
        pointerId: 73,
        clientX: 140,
      })
    );
    expect(el.sizes[0]!).to.be.greaterThan(initial[0]!);
    const resized = [...el.sizes];

    document.adoptNode(el);
    expect([...new Set(removedPointerTypes)].sort()).to.deep.equal([
      "lostpointercapture",
      "pointercancel",
      "pointermove",
      "pointerup",
    ]);
    frameWindow.dispatchEvent(
      new frameWindow.PointerEvent("pointermove", {
        pointerId: 73,
        clientX: 160,
      })
    );
    expect(
      el.sizes,
      "the old owner window listener must be removed"
    ).to.deep.equal(resized);
  } finally {
    if (el.ownerDocument !== document) document.adoptNode(el);
    frameWindow.removeEventListener = originalRemoveEventListener;
    el.remove();
    frame.remove();
  }
});

it("commits sizes to localStorage exactly once on pointerup, not just via keyboard commit", async () => {
  const storageKey = "test-split-pointer-persist-" + Math.random();
  localStorage.clear();
  const fullKey = `lr-multi-split:${storageKey}:panels`;
  const el = (await fixture(
    html`<lr-multi-split storage-key=${storageKey}
      ><div panel-id="first">A</div>
      <div panel-id="second">B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const persistenceOwner = el as unknown as { persist: () => void };
  const originalPersist = persistenceOwner.persist.bind(el);
  let persistenceCommits = 0;
  persistenceOwner.persist = (): void => {
    persistenceCommits += 1;
    originalPersist();
  };
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  Object.defineProperty(base, "clientWidth", {
    value: 200,
    configurable: true,
  });
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  divider.setPointerCapture = () => {};

  divider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 100,
    })
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 120 })
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 140 })
  );
  expect(localStorage.getItem(fullKey)).to.be.null;
  expect(persistenceCommits).to.equal(0);

  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));

  const stored = localStorage.getItem(fullKey);
  expect(stored).to.not.be.null;
  expect(JSON.parse(stored!)).to.deep.equal({
    version: 1,
    panels: [
      { panelId: "first", size: el.sizes[0]! },
      { panelId: "second", size: el.sizes[1]! },
    ],
  });
  expect(persistenceCommits).to.equal(1);
});

it("commits a resize without writing to localStorage when no storage-key is configured, even with valid panel-ids", async () => {
  localStorage.clear();
  const el = (await fixture(
    html`<lr-multi-split
      ><div panel-id="first">A</div>
      <div panel-id="second">B</div></lr-multi-split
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
  expect(el.sizes[0]!).to.be.greaterThan(50);

  const persistedKeys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith("lr-multi-split:")) persistedKeys.push(key);
  }
  expect(persistedKeys).to.deep.equal([]);
});

it("suppresses resize events and persistence for clamped keyboard and pointer no-ops", async () => {
  const storageKey = `multi-split-noop-${Math.random()}`;
  const fullKey = `lr-multi-split:${storageKey}:panels`;
  localStorage.removeItem(fullKey);
  const el = (await fixture(html`
    <lr-multi-split storage-key=${storageKey} .sizes=${[10, 90]} min="10">
      <div panel-id="first">A</div>
      <div panel-id="second">B</div>
    </lr-multi-split>
  `)) as LyraMultiSplit;
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 200);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  divider.setPointerCapture = () => {};
  let requests = 0;
  let resizes = 0;
  el.addEventListener("lr-resize-request", () => (requests += 1));
  el.addEventListener("lr-resize", () => (resizes += 1));

  const boundaryKey = new KeyboardEvent("keydown", {
    key: "ArrowLeft",
    bubbles: true,
    cancelable: true,
  });
  divider.dispatchEvent(boundaryKey);
  pointerDown(divider, 811, 100);
  pointerMove(811, 100);
  pointerMove(811, 0);
  pointerMove(811, -100);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 811 }));
  await elementUpdated(el);

  expect(boundaryKey.defaultPrevented).to.equal(true);
  expect(el.sizes).to.deep.equal([10, 90]);
  expect(requests).to.equal(0);
  expect(resizes).to.equal(0);
  expect(localStorage.getItem(fullKey)).to.equal(null);
});

it("keeps live sizes but does not persist a pointercancel/lostpointercapture gesture", async () => {
  for (const [index, endType] of (
    ["pointercancel", "lostpointercapture"] as const
  ).entries()) {
    const storageKey = `test-split-canceled-persist-${endType}-${Math.random()}`;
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
    let resizeEvents = 0;
    el.addEventListener("lr-resize", () => resizeEvents++);
    const pointerId = 100 + index;

    pointerDown(divider, pointerId, 100);
    pointerMove(pointerId, 140);
    expect(el.sizes, endType).to.not.deep.equal(before);
    expect(resizeEvents, endType).to.equal(1);
    expect(localStorage.getItem(fullKey), endType).to.be.null;

    window.dispatchEvent(new PointerEvent(endType, { pointerId }));

    expect(el.sizes, endType).to.not.deep.equal(before);
    expect(resizeEvents, endType).to.equal(1);
    expect(localStorage.getItem(fullKey), endType).to.be.null;
  }
});

it("gives each divider a distinguishing accessible name", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div>
      <div>C</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const dividers = [
    ...el.shadowRoot!.querySelectorAll('[part="divider"]'),
  ] as HTMLElement[];
  const labels = dividers.map((d) => d.getAttribute("aria-label"));
  expect(labels.every((l) => !!l)).to.be.true;
  expect(new Set(labels).size).to.equal(labels.length);
});

it("honors a .strings override of the resizeDivider key on the divider aria-label", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  el.strings = {
    resizeDivider: "Diviseur entre le panneau {a} et le panneau {b}",
  };
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  expect(divider.getAttribute("aria-label")).to.equal(
    "Diviseur entre le panneau 1 et le panneau 2"
  );
});

it("renders a clamp()-based flex-basis for a panel with panelConstraints, leaving unconstrained panels bare-percent", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  // Pinned so this test's own 30% share (of a 500px container) stays inside
  // the constraint's [40px, 200px] bounds -- i.e. this panel is not actually
  // clamped this render, so there's nothing for panel B to absorb, and its
  // flex-basis stays bare-percent. Without pinning this, the container falls
  // back to the test runner's real (browser-default, environment-dependent)
  // width, which happens to be wide enough to clamp panel A and would then
  // legitimately trigger redistribution -- see the two tests below, which
  // cover the clamped and containerSize<=0 cases explicitly.
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 500);
  el.sizes = [30, 70];
  el.panelConstraints = [{ minPx: 40, maxPx: 200 }, null];
  await elementUpdated(el);
  const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
  expect(panelA.style.flex).to.equal("0 1 clamp(40px, 30%, 200px)");
  expect(panelB.style.flex).to.equal("0 1 70%");
});

it("applies a maxPercent-only constraint and gives its freed share to an unconstrained sibling", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 500);
  el.sizes = [50, 50];
  el.panelConstraints = [{ maxPercent: 30 }, null];
  await elementUpdated(el);

  const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
  expect(panelA.style.flex).to.equal("0 1 clamp(0px, 50%, 30%)");
  expect(panelB.style.flex).to.equal("0 1 70%");
});

it("redistributes an unconstrained sibling into space freed by a maxPx-clamped panel", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 1920);
  el.sizes = [50, 50];
  el.panelConstraints = [{ minPx: 150, maxPx: 440 }, null];
  await elementUpdated(el);
  const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
  expect(panelA.style.flex).to.equal("0 1 clamp(150px, 50%, 440px)");
  // Panel A's 50% share clamps down to (440/1920)*100%; panel B (no
  // constraint) absorbs exactly the freed difference. The browser
  // re-serializes the long repeating-decimal percent (same normalization the
  // sentinel-px test below already works around), so parse the numeric value
  // out and compare with a tolerance instead of asserting an exact string.
  const clampedPercent = (440 / 1920) * 100;
  const freedPercent = 50 - clampedPercent;
  const match = /^0 1 ([\d.]+)%$/.exec(panelB.style.flex);
  expect(
    match,
    `unexpected flex-basis shape: ${panelB.style.flex}`
  ).to.not.equal(null);
  expect(Number(match![1])).to.be.closeTo(50 + freedPercent, 1e-3);
});

it("falls back to 0 for a not-yet-reconciled extra light-DOM panel's own clamp bounds instead of throwing (transient panelCount/sizes mismatch)", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  // Pre-supplies a clamp constraint keyed to an index beyond the currently-reconciled
  // panelCount(2) -- as if a consumer is about to append a third, already-constrained panel.
  el.panelConstraints = [null, null, { minPx: 40, maxPx: 100 }];
  await elementUpdated(el);
  const panelC = document.createElement("div");
  el.appendChild(panelC); // el.children.length is now 3; panelCount/sizes (still length 2) haven't
  // reconciled yet -- no slotchange has fired -- so updated()'s redistribution pass sees more
  // light-DOM panels than `sizes`/`resolveConstraintBounds()` currently know about.
  expect(() => {
    (el as unknown as { updated(changed: Map<string, unknown>): void }).updated(
      new Map()
    );
  }).to.not.throw();
});

it("redistributes 0% to a not-yet-reconciled extra unconstrained light-DOM panel instead of throwing (transient panelCount/sizes mismatch)", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 1920);
  el.sizes = [50, 50];
  el.panelConstraints = [{ minPx: 150, maxPx: 440 }, null]; // panel A clamps down -> freedPercent > 0
  await elementUpdated(el);
  const panelC = document.createElement("div"); // unconstrained; no panelConstraints[2] entry
  el.appendChild(panelC); // panelCount/sizes still length 2 -- panel C is not yet reconciled
  expect(() => {
    (el as unknown as { updated(changed: Map<string, unknown>): void }).updated(
      new Map()
    );
  }).to.not.throw();
});

it("does not redistribute when the container is too narrow to measure (containerSize <= 0)", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  // Explicitly pinned to 0 -- an un-mocked fixture in this real-browser test
  // runner still reports a genuine nonzero layout width (the test page's
  // default viewport), which is itself a real, measured containerSize and so
  // would legitimately clamp+redistribute here (30% of it exceeds this
  // constraint's 200px maxPx). This test's actual subject is the
  // containerSize<=0 short-circuit, which requires mocking it directly.
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 0);
  el.sizes = [30, 70];
  el.panelConstraints = [{ minPx: 40, maxPx: 200 }, null];
  await elementUpdated(el);
  const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
  expect(panelA.style.flex).to.equal("0 1 clamp(40px, 30%, 200px)");
  expect(panelB.style.flex).to.equal("0 1 70%");
});

it("falls back to sentinel px bounds when a constraint only specifies one side", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  el.sizes = [30, 70];
  el.panelConstraints = [{ minPx: 40 }];
  await elementUpdated(el);
  const [panelA] = [...el.children] as [HTMLElement];
  // The browser may re-serialize a large px literal (e.g. `1000000px` ->
  // `1e+06px`) when normalizing the `flex` shorthand, so parse the numeric
  // value out instead of asserting an exact fallback string.
  const match = /^0 1 clamp\(40px, 30%, ([\d.e+]+)px\)$/.exec(
    panelA.style.flex
  );
  expect(
    match,
    `unexpected flex-basis shape: ${panelA.style.flex}`
  ).to.not.equal(null);
  expect(Number(match![1])).to.equal(1_000_000);
});

it("stops a drag at a px-derived min bound instead of the plain percent min", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  // min=10 (default) would allow panel[0] down to 10%; the constraint's
  // 60px is 30% of a 200px container, well above that plain floor.
  el.panelConstraints = [{ minPx: 60 }];
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 200);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  divider.setPointerCapture = () => {};

  divider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 100,
    })
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: -1000 })
  );
  expect(el.sizes[0]!).to.equal(30);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
});

it("stops a drag at a px-derived max bound on the dragged panel", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  el.panelConstraints = [{ maxPx: 60 }]; // 60px of a 200px container = 30%
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 200);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  divider.setPointerCapture = () => {};

  divider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 100,
    })
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 1000 })
  );
  expect(el.sizes[0]!).to.equal(30);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
});

it("stops keyboard-driven resizing at a px-derived min bound instead of the plain percent min", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  el.panelConstraints = [{ minPx: 60 }];
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 200);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;

  for (let i = 0; i < 20; i++) {
    divider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
    );
  }
  await elementUpdated(el);
  expect(el.sizes[0]!).to.equal(30);
});

it("clamps pointer and keyboard resizing to percent-only panel bounds", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  el.panelConstraints = [{ minPercent: 30, maxPercent: 50 }, null];
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 400);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  divider.setPointerCapture = () => {};

  divider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 11,
      clientX: 200,
    })
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 11, clientX: -1000 })
  );
  expect(el.sizes[0]!).to.equal(30);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 11 }));

  for (let i = 0; i < 20; i++) {
    divider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
  }
  await elementUpdated(el);
  expect(el.sizes[0]!).to.equal(50);
  expect((el.children[0] as HTMLElement).style.flex).to.include(
    "clamp(30%, 50%, 50%)"
  );
});

it("combines px and percent bounds using the stricter lower and upper limits", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  el.panelConstraints = [{ minPx: 280, minPercent: 20, maxPercent: 50 }, null];
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 800); // max(280px = 35%, 20%) => 35%; max => 50%
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  for (let i = 0; i < 20; i++) {
    divider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
    );
  }
  await elementUpdated(el);
  expect(el.sizes[0]!).to.equal(35);
  // The rendered minimum is the same stricter-of-two bound the keyboard reached, with no extra
  // shared floor the drag bounds do not apply.
  expect((el.children[0] as HTMLElement).style.flex).to.include(
    "max(280px, 20%)"
  );
});

it("combines maxPx and maxPercent using the stricter (smaller) of the two effective bounds", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  // 60px of a 200px container is 30%, stricter than the directly-specified 50% maximum.
  el.panelConstraints = [{ maxPx: 60, maxPercent: 50 }, null];
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 200);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  divider.setPointerCapture = () => {};

  divider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 100,
    })
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 1000 })
  );
  expect(el.sizes[0]!).to.equal(30);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
  await elementUpdated(el);

  expect((el.children[0] as HTMLElement).style.flex).to.include(
    "min(60px, 50%)"
  );
});

it("reports an invalid percent range through lr-multi-split-constraints-invalid", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  const invalid = oneEvent(el, "lr-multi-split-constraints-invalid");
  el.panelConstraints = [{ minPercent: 60, maxPercent: 40 }, null];
  expect((await invalid).detail.reason).to.equal("minimum-exceeds-maximum");
});

it("reports minimum-exceeds-maximum for a genuinely invalid (negative) constraint value, independent of any min>max comparison", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  const invalid = oneEvent(el, "lr-multi-split-constraints-invalid");
  el.panelConstraints = [{ minPx: -10 }, null];
  expect((await invalid).detail.reason).to.equal("minimum-exceeds-maximum");
});

it("reports maximum-total when every panel has a finite max that together fall short of 100%", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  const invalid = oneEvent(el, "lr-multi-split-constraints-invalid");
  el.panelConstraints = [{ maxPercent: 40 }, { maxPercent: 40 }];
  const event = (await invalid) as CustomEvent<{
    reason: string;
    panelCount: number;
    minimumTotal: number;
    maximumTotal: number | null;
  }>;
  expect(event.detail.reason).to.equal("maximum-total");
  expect(event.detail.panelCount).to.equal(2);
  expect(event.detail.maximumTotal).to.equal(80);
});

it("keeps a constrained panel pinned between its px bounds when the container is resized", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  el.panelConstraints = [{ minPx: 60 }];
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;

  mockWidth(base, 200); // 60px -> 30% floor
  for (let i = 0; i < 20; i++) {
    divider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
    );
  }
  await elementUpdated(el);
  expect(el.sizes[0]!).to.equal(30);

  // Container grows: the same fixed 60px is now a smaller share, so the
  // percent floor drops with it — the panel stays pinned to 60px, not 30%.
  mockWidth(base, 600); // 60px -> 10% floor
  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  await elementUpdated(el);
  expect(el.sizes[0]!).to.equal(28);
});

it("does not overflow its container by the dividers' own width in the default (uncollapsed) state", async () => {
  const el = (await fixture(html`
    <lr-multi-split>
      <div>A</div>
      <div>B</div>
      <div>C</div>
    </lr-multi-split>
  `)) as LyraMultiSplit;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 900);
  await elementUpdated(el);
  const panels = [...el.children] as HTMLElement[];
  // flex-shrink (the second flex shorthand token) must be nonzero so the panels can absorb
  // the two dividers' combined width instead of the row overflowing by that fixed amount.
  for (const panel of panels) {
    const shrink = panel.style.flex.trim().split(/\s+/)[1];
    expect(shrink).to.not.equal("0");
  }
});

const unbrokenPanelToken =
  "unbrokenpanelcontentmustwrapinsideanarrowallocatedsplitwithoutcreatingahorizontalscrollbar";

for (const direction of ["ltr", "rtl"] as const) {
  it(`keeps long direct panels contained, horizontally unoverflowing, and independently scrollable in a fixed 320px block allocation (${direction})`, async () => {
    const wrapper = await fixture(html`
      <div style="inline-size: 320px; block-size: 200px">
        <lr-multi-split dir=${direction} style="block-size: 100%">
          <div data-panel="first">
            <div style="block-size: 40rem" data-token>
              ${unbrokenPanelToken}
            </div>
          </div>
          <div data-panel="second">
            <div style="block-size: 40rem" data-token>
              ${unbrokenPanelToken}
            </div>
          </div>
        </lr-multi-split>
      </div>
    `);
    const el = wrapper.querySelector("lr-multi-split") as LyraMultiSplit;
    await elementUpdated(el);
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const panels = [...el.children] as HTMLElement[];
    const baseRect = base.getBoundingClientRect();

    expect(Math.round(base.clientWidth)).to.equal(320);
    expect(Math.round(base.scrollHeight)).to.equal(
      Math.round(base.clientHeight)
    );
    expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
    for (const panel of panels) {
      const rect = panel.getBoundingClientRect();
      expect(rect.top).to.be.at.least(baseRect.top);
      expect(rect.bottom).to.be.at.most(baseRect.bottom);
      expect(panel.scrollWidth).to.be.at.most(panel.clientWidth + 1);
      expect(getComputedStyle(panel).overflowY).to.equal("auto");
      expect(panel.scrollHeight).to.be.greaterThan(panel.clientHeight);
      panel.scrollTop = 24;
      expect(panel.scrollTop).to.be.greaterThan(0);
    }
  });
}

it("paints a divider hover rule and a token-driven focus ring as separate states", async () => {
  const el = (await fixture(
    html`<lr-multi-split data-lr-theme-scope style="inline-size: 300px; --lr-focus-ring-width: 3px; --lr-focus-ring-color: rgb(1, 2, 3)"
      ><div>A</div><div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
  const rest = getComputedStyle(divider, '::before').backgroundColor;
  try {
    await hoverUntilMatched(divider, 'the divider never matched :hover');
    await waitUntil(
      () => getComputedStyle(divider, '::before').backgroundColor !== rest,
      'the divider did not repaint on :hover'
    );
    expect(getComputedStyle(divider).outlineStyle, 'hover alone paints no focus ring').to.equal('none');
  } finally {
    await resetMouse();
  }
  await focusByKeyboard(divider);
  const style = getComputedStyle(divider);
  expect(style.outlineStyle).to.not.equal('none');
  expect(style.outlineWidth).to.equal('3px');
  expect(style.outlineColor).to.equal('rgb(1, 2, 3)');
});

// -- Responsive collapse (collapse="start"/"end") -------------------------

it('defaults collapse to "none", leaving dividers enabled with explicit aria-disabled="false"', async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.collapse).to.equal("none");
  expect(el.hasAttribute("data-collapse-state")).to.be.false;
  const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
  expect(panelA.dataset["collapseState"]).to.equal(undefined);
  expect(panelB.dataset["collapseState"]).to.equal(undefined);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  expect(divider.getAttribute("aria-disabled")).to.equal("false");
  expect(divider.getAttribute("tabindex")).to.equal("0");
});

it("classifies collapseState correctly on the very first render under the default container basis, with no ResizeObserver round-trip needed", async () => {
  // Real (unmocked) width: [part="base"] spans the full host inline-size, and this narrow
  // inline style is applied before the element ever connects -- no fireCollapseResize needed to
  // prove the FIRST render already lands on 'floating', not the sentinel-derived 'wide'.
  const el = (await fixture(
    html`<lr-multi-split
      collapse="start"
      style="inline-size: 300px; block-size: 200px"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.collapseState).to.equal("floating");
  expect(el.getAttribute("data-collapse-state")).to.equal("floating");
});

it("classifies effectiveOrientation correctly on the very first render under the default container basis, with no ResizeObserver round-trip needed", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      orientation-breakpoint="500"
      narrow-orientation="vertical"
      style="inline-size: 300px; block-size: 200px"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.effectiveOrientation).to.equal("vertical");
  expect(el.getAttribute("data-effective-orientation")).to.equal("vertical");
});

it("does not schedule a Lit update from the initial collapse observer setup", async () => {
  const globalWarnings = (globalThis as { litIssuedWarnings?: Set<string> })
    .litIssuedWarnings;
  globalWarnings?.forEach((warning) => {
    if (warning.includes("scheduled an update")) globalWarnings.delete(warning);
  });
  const originalWarn = console.warn;
  const calls: unknown[][] = [];
  console.warn = (...args: unknown[]) => calls.push(args);
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await el.updateComplete;
    // wait-reason: negative assertion: no late scheduled-update warning may surface after the first update
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  } finally {
    console.warn = originalWarn;
  }
  expect(
    calls
      .flat()
      .map(String)
      .some((message) => message.includes("scheduled an update"))
  ).to.be.false;
});

it('clamps the collapse="start" panel (index 0) to rail-width and marks it via dataset + host attribute once the container narrows into the rail range', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    expect(spy.callbacks.length).to.equal(1);

    fireCollapseResize(spy.callbacks[0]!, 500); // between floatBreakpoint(400) and railBreakpoint(640)
    await elementUpdated(el);

    const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
    expect(el.collapseState).to.equal("rail");
    expect(panelA.style.flex).to.equal("0 0 3.5rem");
    expect(panelA.dataset["collapseState"]).to.equal("rail");
    expect(panelB.dataset["collapseState"]).to.equal(undefined);
    // The other pane fills whatever room the rail-clamped pane no longer takes.
    expect(panelB.style.flex).to.include("1 0%");
    expect(el.getAttribute("data-collapse-state")).to.equal("rail");
  } finally {
    spy.restore();
  }
});

it("replaces the responsive observer with the destination owner constructor after adoption and ignores stale callbacks", async () => {
  const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const frameDocument = frame.contentDocument;
  const frameWindow = frame.contentWindow;
  if (!frameDocument || !frameWindow)
    throw new Error("The iframe realm was unavailable.");
  const ambient = installOwnerResizeObserverStub(window);
  const destination = installOwnerResizeObserverStub(frameWindow);
  let el: LyraMultiSplit | undefined;

  try {
    el = (await fixture(html`
      <lr-multi-split
        collapse="start"
        rail-breakpoint="600"
        float-breakpoint="300"
      >
        <div>A</div>
        <div>B</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    expect(ambient.records.length).to.equal(1);
    expect(ambient.records[0]!.observed.length).to.equal(1);

    const stale = ambient.records[0]!;
    frameDocument.adoptNode(el);
    frameDocument.body.append(el);
    await elementUpdated(el);
    expect(stale.disconnectCalls).to.be.greaterThan(0);
    expect(destination.records.length).to.equal(1);
    expect(
      destination.records[0]!.observed[0]!.ownerDocument === frameDocument
    ).to.equal(true);

    fireCollapseResize(destination.records[0]!.callback, 500);
    await elementUpdated(el);
    expect(el.collapseState).to.equal("rail");

    fireCollapseResize(stale.callback, 1000);
    await elementUpdated(el);
    expect(
      el.collapseState,
      "a callback retained by the old realm must be inert"
    ).to.equal("rail");

    document.adoptNode(el);
    document.body.append(el);
    await elementUpdated(el);
    expect(destination.records[0]!.disconnectCalls).to.be.greaterThan(0);
    expect(ambient.records.length).to.equal(2);
  } finally {
    el?.remove();
    destination.restore();
    ambient.restore();
    frame.remove();
  }
});

it("honors a sibling panel's own panelConstraints while its neighbor is rail-collapsed instead of growing it unclamped", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    mockWidth(base, 500);
    expect(spy.callbacks.length).to.equal(1);
    const collapseResize = spy.callbacks[0]!;
    el.panelConstraints = [null, { minPx: 40, maxPx: 120 }];
    await elementUpdated(el);

    fireCollapseResize(collapseResize, 500); // between floatBreakpoint(400) and railBreakpoint(640) -> rail
    await elementUpdated(el);

    const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
    expect(el.collapseState).to.equal("rail");
    expect(panelA.style.flex).to.equal("0 0 3.5rem");
    // Panel B still honors its own [40px, 120px] constraint instead of
    // growing unclamped to fill the space panel A's rail-collapse freed up.
    expect(panelB.style.flex).to.equal("0 1 clamp(40px, 50%, 120px)");
  } finally {
    spy.restore();
  }
});

it('resolves collapse="end" to the LAST panel, including for 3+ panels', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="end"
        ><div>A</div>
        <div>B</div>
        <div>C</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 500);
    await elementUpdated(el);

    const [panelA, panelB, panelC] = [...el.children] as [HTMLElement, HTMLElement, HTMLElement];
    expect(panelA.dataset["collapseState"]).to.equal(undefined);
    expect(panelB.dataset["collapseState"]).to.equal(undefined);
    expect(panelC.dataset["collapseState"]).to.equal("rail");
    expect(panelC.style.flex).to.equal("0 0 3.5rem");
  } finally {
    spy.restore();
  }
});

it('resolves collapse="start"/"end" to the same physical panel indices (0 / last) under a simulated RTL host, since panel 0 already renders at the logical inline-start edge regardless of direction (same as the existing pointer-drag RTL behavior above)', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split dir="rtl" collapse="start"
        ><div>A</div>
        <div>B</div>
        <div>C</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 500);
    await elementUpdated(el);
    const [panelA, , panelC] = [...el.children] as [HTMLElement, HTMLElement, HTMLElement];
    expect(panelA.dataset["collapseState"]).to.equal("rail");
    expect(panelC.dataset["collapseState"]).to.equal(undefined);
  } finally {
    spy.restore();
  }

  const spyEnd = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split dir="rtl" collapse="end"
        ><div>A</div>
        <div>B</div>
        <div>C</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spyEnd.callbacks[0]!, 500);
    await elementUpdated(el);
    const [panelA, , panelC] = [...el.children] as [HTMLElement, HTMLElement, HTMLElement];
    expect(panelA.dataset["collapseState"]).to.equal(undefined);
    expect(panelC.dataset["collapseState"]).to.equal("rail");
  } finally {
    spyEnd.restore();
  }
});

it("transitions collapseState across both breakpoints (wide -> rail -> floating) as the container width crosses them", async () => {
  const spy = installStubResizeObserver();
  try {
    // Fixed size: opening the floating drawer below must not perturb the
    // host's own measured box, which would otherwise let a REAL (unmocked)
    // ResizeObserver notification race the synthetic ones driving this test.
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);

    fireCollapseResize(spy.callbacks[0]!, 800); // >= railBreakpoint(640) -> wide
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide");
    expect(el.hasAttribute("data-collapse-state")).to.be.false;

    fireCollapseResize(spy.callbacks[0]!, 500); // floatBreakpoint(400) <= 500 < railBreakpoint(640) -> rail
    await elementUpdated(el);
    expect(el.collapseState).to.equal("rail");
    expect(el.getAttribute("data-collapse-state")).to.equal("rail");

    fireCollapseResize(spy.callbacks[0]!, 300); // < floatBreakpoint(400) -> floating
    await elementUpdated(el);
    expect(el.collapseState).to.equal("floating");
    expect(el.getAttribute("data-collapse-state")).to.equal("floating");

    // The 'floating' state is a hidden-by-default drawer (see multi-split.class.ts's
    // class doc) -- `open` must be set to reveal the geometry asserted below,
    // mirroring how a consumer would actually see this overlay card.
    el.open = true;
    await elementUpdated(el);

    const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
    // position/inset-* are stylesheet-owned now (see multi-split.styles.ts's
    // `::slotted([data-collapse-state='floating'])` rule), not inline -- assert
    // the rendered result, not implementation.
    const computedA = getComputedStyle(panelA);
    expect(computedA.position).to.equal("absolute");
    // The browser normalizes a bare `0` length to `0px` in CSSOM.
    expect(computedA.insetInlineStart).to.equal("0px");
    expect(computedA.insetBlockStart).to.equal("0px");
    expect(computedA.insetBlockEnd).to.equal("0px");
    // The other pane takes the full split width once the collapsing pane is
    // lifted out of the flex flow entirely.
    expect(panelB.style.flex).to.include("1 0%");

    fireCollapseResize(spy.callbacks[0]!, 800); // back to wide
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide");
    expect(computedA.position).to.equal("static");
    expect(panelA.style.flex).to.include("%");
  } finally {
    spy.restore();
  }
});

it('marks the open floating drawer as a modal dialog and restores its prior role/aria-modal on close (regression)', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(html`
      <lr-multi-split collapse="start" style="inline-size: 300px; block-size: 200px"
        ><div role="region" aria-modal="false">A</div>
        <div>B</div></lr-multi-split
      >
    `)) as LyraMultiSplit;
    await elementUpdated(el);

    fireCollapseResize(spy.callbacks[0]!, 300); // < floatBreakpoint(400) -> floating
    await elementUpdated(el);
    expect(el.collapseState).to.equal('floating');

    const [panelA] = [...el.children] as [HTMLElement];
    expect(panelA.getAttribute('role'), 'closed: no dialog role yet').to.equal('region');

    el.open = true;
    await elementUpdated(el);
    expect(panelA.getAttribute('role'), 'open: announced as a dialog').to.equal('dialog');
    expect(panelA.getAttribute('aria-modal'), 'open: announced as modal').to.equal('true');

    el.open = false;
    await elementUpdated(el);
    expect(panelA.getAttribute('role'), 'closed again: original role restored').to.equal('region');
    expect(panelA.getAttribute('aria-modal'), 'closed again: original aria-modal restored').to.equal('false');
  } finally {
    spy.restore();
  }
});

it('orders a forced responsive drawer exit after collapse-change and ignores a toggle veto', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(html`
      <lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
      ><div>A</div><div>B</div></lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300);
    el.open = true;
    await elementUpdated(el);

    const sequence: Array<{
      type: 'collapse' | 'toggle';
      state?: string;
      detail?: LyraMultiSplitToggleDetail;
      cancelable?: boolean;
      open: boolean;
      defaultPrevented?: boolean;
    }> = [];
    el.addEventListener('lr-multi-split-collapse-change', (event) => {
      sequence.push({
        type: 'collapse',
        state: (event as CustomEvent<{ state: string }>).detail.state,
        open: el.open,
      });
    });
    el.addEventListener('lr-toggle', (event) => {
      event.preventDefault();
      sequence.push({
        type: 'toggle',
        detail: (event as CustomEvent<LyraMultiSplitToggleDetail>).detail,
        cancelable: event.cancelable,
        open: el.open,
        defaultPrevented: event.defaultPrevented,
      });
    });

    fireCollapseResize(spy.callbacks[0]!, 800);
    await elementUpdated(el);

    expect(el.collapseState).to.equal('wide');
    expect(el.open).to.be.false;
    expect(sequence).to.deep.equal([
      { type: 'collapse', state: 'wide', open: true },
      {
        type: 'toggle',
        detail: { expanded: false },
        cancelable: false,
        open: false,
        defaultPrevented: false,
      },
    ]);
  } finally {
    spy.restore();
  }
});

it('still emits one forced close when a collapse-change listener has already closed the drawer', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(html`
      <lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
      ><div>A</div><div>B</div></lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300);
    el.open = true;
    await elementUpdated(el);

    const sequence: Array<{
      type: 'collapse' | 'toggle';
      cancelable?: boolean;
      detail?: LyraMultiSplitToggleDetail;
      open: boolean;
    }> = [];
    el.addEventListener('lr-multi-split-collapse-change', () => {
      sequence.push({ type: 'collapse', open: el.open });
      el.open = false;
    });
    el.addEventListener('lr-toggle', (event) => {
      sequence.push({
        type: 'toggle',
        detail: (event as CustomEvent<LyraMultiSplitToggleDetail>).detail,
        cancelable: event.cancelable,
        open: el.open,
      });
    });

    fireCollapseResize(spy.callbacks[0]!, 800);
    await elementUpdated(el);

    expect(el.collapseState).to.equal('wide');
    expect(el.open).to.be.false;
    expect(sequence).to.deep.equal([
      { type: 'collapse', open: true },
      { type: 'toggle', detail: { expanded: false }, cancelable: false, open: false },
    ]);
  } finally {
    spy.restore();
  }
});

it('keeps the drawer open when a collapse-change listener restores floating', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(html`
      <lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
      ><div>A</div><div>B</div></lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300);
    el.open = true;
    await elementUpdated(el);

    const toggles: Array<{
      detail: LyraMultiSplitToggleDetail;
      cancelable: boolean;
      open: boolean;
    }> = [];
    el.addEventListener('lr-multi-split-collapse-change', (event) => {
      if ((event as CustomEvent<{ state: string }>).detail.state === 'rail') {
        el.collapseState = 'floating';
      }
    });
    el.addEventListener('lr-toggle', (event) => {
      toggles.push({
        detail: (event as CustomEvent<LyraMultiSplitToggleDetail>).detail,
        cancelable: event.cancelable,
        open: el.open,
      });
    });

    fireCollapseResize(spy.callbacks[0]!, 500);
    await elementUpdated(el);

    expect(el.collapseState).to.equal('floating');
    expect(el.open).to.be.true;
    expect(toggles).to.deep.equal([]);
  } finally {
    spy.restore();
  }
});

it("fires lr-multi-split-collapse-change only on an actual collapseState transition, not on every resize callback", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    // Establish a known baseline before attaching the listener, so this
    // assertion doesn't depend on whatever real width the fixture happened
    // to render at.
    fireCollapseResize(spy.callbacks[0]!, 800);
    await elementUpdated(el);

    const events: string[] = [];
    el.addEventListener("lr-multi-split-collapse-change", (e) =>
      events.push((e as CustomEvent<{ state: string }>).detail.state)
    );

    fireCollapseResize(spy.callbacks[0]!, 500); // wide -> rail: transition
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 550); // still rail: no transition
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // rail -> floating: transition
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 350); // still floating: no transition
    await elementUpdated(el);

    expect(events).to.deep.equal(["rail", "floating"]);
  } finally {
    spy.restore();
  }
});

it("disables dragging (pointer and keyboard) on the divider adjacent to the collapsed pane", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    await elementUpdated(el);

    const divider = el.shadowRoot!.querySelector(
      '[part="divider"]'
    ) as HTMLElement;
    expect(divider.getAttribute("aria-disabled")).to.equal("true");
    expect(divider.getAttribute("tabindex")).to.equal("-1");

    const before = [...el.sizes];
    divider.setPointerCapture = () => {};
    divider.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 1,
        clientX: 100,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 1, clientX: 150 })
    );
    expect(el.sizes).to.deep.equal(before);
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));

    divider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await elementUpdated(el);
    expect(el.sizes).to.deep.equal(before);
  } finally {
    spy.restore();
  }
});

it("leaves a non-adjacent divider fully draggable while a different pane is collapsed (3-panel case)", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div>
        <div>C</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating; panel 0 ("start") collapses
    await elementUpdated(el);

    const dividers = [
      ...el.shadowRoot!.querySelectorAll('[part="divider"]'),
    ] as HTMLElement[];
    // divider[0] sits between panel0/panel1 -- adjacent to the collapsed panel0.
    expect(dividers[0]!.getAttribute("aria-disabled")).to.equal("true");
    // divider[1] sits between panel1/panel2 -- not adjacent, stays enabled.
    expect(dividers[1]!.getAttribute("aria-disabled")).to.equal("false");

    const before = el.sizes[1]!;
    dividers[1]!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await elementUpdated(el);
    expect(el.sizes[1]!).to.be.greaterThan(before);
  } finally {
    spy.restore();
  }
});

it('reverts to plain wide/percent styling and clears data-collapse-state when collapse is switched back to "none" at runtime', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    await elementUpdated(el);
    expect(el.getAttribute("data-collapse-state")).to.equal("floating");

    el.collapse = "none";
    await elementUpdated(el);

    expect(el.hasAttribute("data-collapse-state")).to.be.false;
    const [panelA] = [...el.children] as [HTMLElement];
    expect(panelA.dataset["collapseState"]).to.equal(undefined);
    expect(panelA.style.position).to.equal("");
    expect(panelA.style.flex).to.include("%");

    const divider = el.shadowRoot!.querySelector(
      '[part="divider"]'
    ) as HTMLElement;
    expect(divider.getAttribute("aria-disabled")).to.equal("false");
  } finally {
    spy.restore();
  }
});

it('resets collapseState to "wide" from willUpdate(), not updated(), so switching collapse back to "none" does not schedule a redundant extra render', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    await elementUpdated(el);
    expect(el.collapseState).to.equal("floating");

    el.collapse = "none";
    // A property set from updated()/firstUpdated() (as opposed to
    // willUpdate()) leaves `isUpdatePending` true again the moment this
    // update's own updateComplete resolves, since Lit schedules the
    // follow-up update synchronously inside updated() but the follow-up
    // pass itself hasn't run yet -- exactly the condition Lit's own
    // dev-mode "scheduled an update ... after an update completed" warning
    // checks for. Resetting `collapseState` in willUpdate() instead means
    // it's folded into *this* render pass, so no second update is pending
    // once this one finishes.
    await el.updateComplete;
    expect(el.collapseState).to.equal("wide");
    expect((el as unknown as { isUpdatePending: boolean }).isUpdatePending).to
      .be.false;
  } finally {
    spy.restore();
  }
});

it("reconciles a directly-assigned sizes array of the wrong length from willUpdate(), not updated(), avoiding the same redundant-render pattern", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);

  // A consumer setting `sizes` directly to an array whose length doesn't
  // match panelCount (stale data, a race with a panel-count change, etc.)
  // makes `ensureSizes()` actually rewrite `sizes` from within the update
  // that observed the mismatch -- if that correction ran from updated()
  // instead of willUpdate() it would schedule a second update on top of the
  // one that just finished (same class of bug as the collapseState reset
  // above).
  el.sizes = [10, 20, 30, 40];
  await el.updateComplete;

  expect(el.sizes.length).to.equal(2);
  const sum = el.sizes.reduce((a, b) => a + b, 0);
  expect(sum).to.be.closeTo(100, 1e-9);
  expect((el as unknown as { isUpdatePending: boolean }).isUpdatePending).to.be
    .false;
});

it('anchors the floating overlay to inset-inline-end for collapse="end" (vs. inset-inline-start for collapse="start")', async () => {
  const spy = installResizeObserverSpy();
  try {
    // See the fixed-size comment on the "wide -> rail -> floating" test above.
    const el = (await fixture(
      html`<lr-multi-split
        collapse="end"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    // Reveal the hidden-by-default drawer (see multi-split.class.ts's class doc) so its
    // geometry below is actually applied.
    el.open = true;
    await elementUpdated(el);

    const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
    // position/inset-* are stylesheet-owned now (see multi-split.styles.ts), not
    // inline -- assert the rendered result, not implementation.
    expect(getComputedStyle(panelA).position).to.equal("static");
    const computedB = getComputedStyle(panelB);
    expect(computedB.position).to.equal("absolute");
    expect(computedB.insetInlineEnd).to.equal("0px");
    // inset-inline-start is never set (only the "end" edge is pinned for
    // collapse="end") -- getComputedStyle reports the browser's resolved used
    // value for the un-set (auto) inset on an absolutely positioned box, not
    // the literal keyword, so assert it's NOT also pinned to the start edge
    // rather than a specific resolved pixel value.
    expect(computedB.insetInlineStart).to.not.equal("0px");
  } finally {
    spy.restore();
  }
});

it('lets a consumer override the floating drawer\'s position/inset geometry with an ordinary (no !important) light-DOM rule', async () => {
  // Regression test for the reported defect: position/inset-block/inset-inline-*
  // used to be applied as owned inline styles, so a consumer's own plain
  // stylesheet rule -- lower cascade priority than any inline style, regardless
  // of specificity -- could never win without !important. They're stylesheet-
  // owned now (see multi-split.styles.ts), so an ordinary rule targeting the
  // panel wins at normal specificity.
  const spy = installResizeObserverSpy();
  const style = document.createElement("style");
  style.textContent = `
    [data-floating-override] { inset-block: 12px 34px; inset-inline-start: 56px; }
  `;
  document.head.append(style);
  try {
    const el = (await fixture(html`
      <lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div data-floating-override>A</div>
        <div>B</div></lr-multi-split
      >
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    el.open = true;
    await elementUpdated(el);

    const [panelA] = [...el.children] as [HTMLElement];
    expect(panelA.style.insetBlock, "no owned inline style to fight").to.equal(
      ""
    );
    expect(panelA.style.insetInlineStart, "no owned inline style to fight").to.equal(
      ""
    );
    const computed = getComputedStyle(panelA);
    expect(computed.position).to.equal("absolute");
    expect(computed.insetBlockStart).to.equal("12px");
    expect(computed.insetBlockEnd).to.equal("34px");
    expect(computed.insetInlineStart).to.equal("56px");
  } finally {
    style.remove();
    spy.restore();
  }
});

it("keeps the floating panel's default inline-size at its own live percent, unset regression", async () => {
  const spy = installResizeObserverSpy();
  try {
    // Fixed size: see the fixed-size comment on the "wide -> rail -> floating" test above.
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    el.open = true;
    await elementUpdated(el);

    const [panelA] = [...el.children] as [HTMLElement];
    const percent = el.sizes[0]!;
    // The seam's fallback reproduces the pre-existing literal percent exactly when unset.
    expect(panelA.style.getPropertyValue("inline-size")).to.equal(
      `var(--lr-multi-split-floating-panel-inline-size, ${percent}%)`
    );
    expect(parseFloat(getComputedStyle(panelA).width)).to.be.closeTo(
      (percent / 100) * 300,
      0.5
    );
  } finally {
    spy.restore();
  }
});

it("lets a consumer override the floating panel's inline-size via --lr-multi-split-floating-panel-inline-size without !important", async () => {
  const spy = installResizeObserverSpy();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px; --lr-multi-split-floating-panel-inline-size: 220px;"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    el.open = true;
    await elementUpdated(el);

    const [panelA] = [...el.children] as [HTMLElement];
    // No !important anywhere -- the override reaches the rendered box through the seam alone.
    expect(getComputedStyle(panelA).width).to.equal("220px");

    // The owned inline style is rewritten on every render (it mirrors the live sizes[i] percent
    // as its fallback) -- prove the override survives a subsequent re-render, not just first paint.
    el.open = false;
    await elementUpdated(el);
    el.open = true;
    await elementUpdated(el);
    expect(getComputedStyle(panelA).width).to.equal("220px");
  } finally {
    spy.restore();
  }
});

it("honors a custom rail-width for the rail state", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start" rail-width="4rem"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 500);
    await elementUpdated(el);
    const [panelA] = [...el.children] as [HTMLElement];
    expect(panelA.style.flex).to.equal("0 0 4rem");
  } finally {
    spy.restore();
  }
});

it("honors custom rail-breakpoint/float-breakpoint attributes", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        rail-breakpoint="900"
        float-breakpoint="600"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    // Both properties accept a CSS length, so (like `orientationBreakpoint`) they use Lit's
    // default string converter -- an attribute-authored bare number arrives as the string the
    // author wrote and is resolved to px at comparison time.
    expect(el.railBreakpoint).to.equal("900");
    expect(el.floatBreakpoint).to.equal("600");

    fireCollapseResize(spy.callbacks[0]!, 700); // between 600 and 900 -> rail
    await elementUpdated(el);
    expect(el.getAttribute("data-collapse-state")).to.equal("rail");
  } finally {
    spy.restore();
  }
});

// -- numeric guard regressions (min / railBreakpoint / floatBreakpoint) ----

it("sanitizes a NaN min to its own declared default instead of letting NaN reach the percent-bounds clamp", async () => {
  const el = (await fixture(
    html`<lr-multi-split min="NaN"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  el.sizes = [50, 50];
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  // A NaN min must fall back to the property's own declared default (10), not propagate NaN through
  // aria-valuemin/percentBounds.
  expect(divider.getAttribute("aria-valuemin")).to.equal("10");
});

it("clamps a negative min to 0 rather than a nonsensical negative floor", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  el.sizes = [1, 99];
  await elementUpdated(el);
  (el as unknown as { min: number }).min = -20;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  expect(divider.getAttribute("aria-valuemin")).to.equal("0");

  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  await elementUpdated(el);
  expect(el.sizes[0]!).to.be.at.least(0);
});

it('moves a divider directly to both achievable extremes with Home and End', async () => {
  const el = (await fixture(html`
    <lr-multi-split min="10"><div>A</div><div>B</div></lr-multi-split>
  `)) as LyraMultiSplit;
  await elementUpdated(el);
  el.sizes = [50, 50];
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector('[part="divider"]') as HTMLElement;

  divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  await elementUpdated(el);
  expect(el.sizes.map(Math.round)).to.deep.equal([10, 90]);

  divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  await elementUpdated(el);
  expect(el.sizes.map(Math.round)).to.deep.equal([90, 10]);
});

it("honors custom rail-breakpoint/float-breakpoint attributes with an invalid/inverted pair sanitized", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        rail-breakpoint="NaN"
        float-breakpoint="600"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);

    // railBreakpoint falls back to its own 640 default, still above the valid floatBreakpoint(600).
    fireCollapseResize(spy.callbacks[0]!, 620); // between 600 (float) and the sanitized 640 (rail) default
    await elementUpdated(el);
    expect(el.getAttribute("data-collapse-state")).to.equal("rail");

    fireCollapseResize(spy.callbacks[0]!, 300); // below floatBreakpoint(600)
    await elementUpdated(el);
    expect(el.getAttribute("data-collapse-state")).to.equal("floating");
  } finally {
    spy.restore();
  }
});

it("never gets permanently stuck in floating for an inverted rail/float pair -- reaches wide at a large width", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        rail-breakpoint="100"
        float-breakpoint="600"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);

    // railBreakpoint(100) is below floatBreakpoint(600) -- the sanitized rail breakpoint is raised to
    // match floatBreakpoint(600) rather than staying inverted, so a comfortably wide container still
    // resolves to 'wide' (never stuck reporting 'floating'/'rail' regardless of width). 'wide' has no
    // `data-collapse-state` attribute at all (only a genuinely collapsed state sets one).
    fireCollapseResize(spy.callbacks[0]!, 2000);
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide");
    expect(el.hasAttribute("data-collapse-state")).to.be.false;
  } finally {
    spy.restore();
  }
});

// -- collapseState: forceable accessor (mirrors lr-app-rail's `mode`) ----

it("pins a forced collapseState across a subsequent resize, ignoring measurement until released", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 500); // rail baseline
    await elementUpdated(el);
    expect(el.collapseState).to.equal("rail");

    el.collapseState = "wide"; // force, even though the container is still narrow
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide");

    fireCollapseResize(spy.callbacks[0]!, 300); // would normally -> floating
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide"); // still pinned
  } finally {
    spy.restore();
  }
});

it('releases a forced collapseState back to measurement-derived state via the "auto" sentinel', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 800); // wide baseline
    await elementUpdated(el);

    el.collapseState = "floating"; // force
    await elementUpdated(el);
    expect(el.collapseState).to.equal("floating");

    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    mockWidth(base, 800); // measures back to 'wide'
    el.collapseState = "auto";
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide");

    // Automatic tracking resumed: a subsequent resize takes effect again.
    fireCollapseResize(spy.callbacks[0]!, 300);
    await elementUpdated(el);
    expect(el.collapseState).to.equal("floating");
  } finally {
    spy.restore();
  }
});

it("fires lr-multi-split-collapse-change on a forced assignment and on release-to-auto, only when the effective state actually changes", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 800); // wide baseline
    await elementUpdated(el);

    const events: string[] = [];
    el.addEventListener("lr-multi-split-collapse-change", (e) =>
      events.push((e as CustomEvent<{ state: string }>).detail.state)
    );

    el.collapseState = "floating"; // forced assignment: transition, fires
    await elementUpdated(el);
    el.collapseState = "floating"; // redundant reassignment: no transition, no event
    await elementUpdated(el);

    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    mockWidth(base, 800); // measures to 'wide'
    el.collapseState = "auto"; // release: transitions back to 'wide', fires
    await elementUpdated(el);
    el.collapseState = "auto"; // already unforced and still measures to 'wide': no event
    await elementUpdated(el);

    expect(events).to.deep.equal(["floating", "wide"]);
  } finally {
    spy.restore();
  }
});

it("reflects collapseState to a collapse-state attribute", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 500); // rail
    await elementUpdated(el);
    expect(el.getAttribute("collapse-state")).to.equal("rail");

    el.collapseState = "floating";
    await elementUpdated(el);
    expect(el.getAttribute("collapse-state")).to.equal("floating");
  } finally {
    spy.restore();
  }
});

// -- 'floating' hidden-by-default drawer (open) ----------------------------

it("defaults open to false: the floating pane renders nothing (hidden, out of the accessibility tree) until opened", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.open).to.be.false;

    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    await elementUpdated(el);

    const [panelA] = [...el.children] as [HTMLElement];
    expect(panelA.hidden).to.be.true;
    expect(getComputedStyle(panelA).display).to.equal("none");
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      true
    );
  } finally {
    spy.restore();
  }
});

it("keeps the closed floating panel display:none even against an author 'display' rule targeting it directly (regression)", async () => {
  const spy = installStubResizeObserver();
  const style = document.createElement("style");
  style.textContent = `[data-hostile-display] { display: flex; }`;
  document.head.append(style);
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div data-hostile-display>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);

    fireCollapseResize(spy.callbacks[0]!, 300); // floating, closed by default (open defaults false)
    await elementUpdated(el);

    const [panelA] = [...el.children] as [HTMLElement];
    expect(panelA.hidden).to.be.true;
    // Before the fix, this stylesheet's own author-origin 'display: flex' -- ordinary weight, no
    // !important -- silently defeated the UA's '[hidden] { display: none }' default.
    expect(getComputedStyle(panelA).display).to.equal("none");
  } finally {
    style.remove();
    spy.restore();
  }
});

it("reveals the floating pane and renders a backdrop once open is set to true", async () => {
  const spy = installResizeObserverSpy();
  try {
    // Fixed size: unhiding the floating pane/inserting the backdrop must not
    // perturb the host's own measured box, which would otherwise let a REAL
    // (unmocked) ResizeObserver notification race the synthetic one below.
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    await elementUpdated(el);

    el.open = true;
    await elementUpdated(el);

    const [panelA] = [...el.children] as [HTMLElement];
    expect(panelA.hidden).to.be.false;
    // position is stylesheet-owned now (see multi-split.styles.ts) -- assert the
    // rendered result, not implementation.
    expect(getComputedStyle(panelA).position).to.equal("absolute");
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      false
    );
  } finally {
    spy.restore();
  }
});

it('inerts sibling panes behind an open floating drawer while leaving the drawer interactive', async () => {
  const spy = installResizeObserverSpy();
  try {
    const el = (await fixture(html`
      <lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
      ><div><button>Drawer action</button></div><div><button>Behind action</button></div></lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300);
    await elementUpdated(el);
    el.open = true;
    await elementUpdated(el);

    const [drawer, behind] = [...el.children] as [HTMLElement, HTMLElement];
    expect(drawer.inert).to.equal(false);
    expect(behind.inert).to.equal(true);

    el.open = false;
    await elementUpdated(el);
    expect(behind.inert).to.equal(false);
  } finally {
    spy.restore();
  }
});

it("moves focus into the floating pane when opened", async () => {
  const spy = installResizeObserverSpy();
  try {
    // See the fixed-size comment on the previous test.
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div><button>first</button><button>second</button></div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    await elementUpdated(el);
    const first = el.querySelector("button") as HTMLButtonElement;

    el.open = true;
    await elementUpdated(el);

    expect(document.activeElement === first).to.equal(true);
  } finally {
    spy.restore();
  }
});

it("traps Tab focus within the floating pane while open, wrapping last->first and first->last", async () => {
  const spy = installResizeObserverSpy();
  try {
    // See the fixed-size comment above.
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div><button>first</button><button>last</button></div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    el.open = true;
    await elementUpdated(el);

    const [first, last] = [
      ...el.querySelectorAll("button"),
    ] as [HTMLButtonElement, HTMLButtonElement];
    last.focus();
    const tabForward = new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(tabForward);
    expect(tabForward.defaultPrevented).to.be.true;
    expect(document.activeElement === first).to.equal(true);

    const tabBackward = new KeyboardEvent("keydown", {
      key: "Tab",
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(tabBackward);
    expect(tabBackward.defaultPrevented).to.be.true;
    expect(document.activeElement === last).to.equal(true);
  } finally {
    spy.restore();
  }
});

it('proposes Escape dismissal before committing it and honors a veto', async () => {
  const spy = installResizeObserverSpy();
  try {
    // See the fixed-size comment above.
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    el.open = true;
    await elementUpdated(el);

    const proposals: Array<{
      detail: LyraMultiSplitToggleDetail;
      cancelable: boolean;
      open: boolean;
      defaultPrevented: boolean;
    }> = [];
    const veto = (event: Event): void => {
      event.preventDefault();
      proposals.push({
        detail: (event as CustomEvent<LyraMultiSplitToggleDetail>).detail,
        cancelable: event.cancelable,
        open: el.open,
        defaultPrevented: event.defaultPrevented,
      });
    };
    el.addEventListener('lr-toggle-request', veto);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await elementUpdated(el);
    expect(el.open).to.be.true;
    expect(proposals).to.deep.equal([{
      detail: { expanded: false },
      cancelable: true,
      open: true,
      defaultPrevented: true,
    }]);

    el.removeEventListener('lr-toggle-request', veto);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await elementUpdated(el);
    expect(el.open).to.be.false;
  } finally {
    spy.restore();
  }
});

it('routes backdrop dismissal through the same cancelable proposal and keeps direct writes silent', async () => {
  const spy = installResizeObserverSpy();
  try {
    // See the fixed-size comment above.
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    el.open = true;
    await elementUpdated(el);

    const proposals: Array<{
      detail: LyraMultiSplitToggleDetail;
      cancelable: boolean;
      open: boolean;
    }> = [];
    el.addEventListener('lr-toggle-request', (event) => {
      proposals.push({
        detail: (event as CustomEvent<LyraMultiSplitToggleDetail>).detail,
        cancelable: event.cancelable,
        open: el.open,
      });
    });
    (el.shadowRoot!.querySelector('[part="backdrop"]') as HTMLElement).click();
    await elementUpdated(el);
    expect(el.open).to.be.false;
    expect(proposals).to.deep.equal([{
      detail: { expanded: false },
      cancelable: true,
      open: true,
    }]);

    el.open = true;
    await elementUpdated(el);
    el.open = false;
    await elementUpdated(el);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await elementUpdated(el);
    expect(proposals).to.have.lengthOf(1);
  } finally {
    spy.restore();
  }
});

it('does not overwrite a synchronous effective-collapse change during dismissal proposal', async () => {
  const spy = installResizeObserverSpy();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300);
    el.open = true;
    await elementUpdated(el);

    const sequence: Array<{
      type: 'collapse' | 'toggle';
      state?: string;
      detail?: LyraMultiSplitToggleDetail;
      cancelable?: boolean;
      open: boolean;
    }> = [];
    el.addEventListener('lr-multi-split-collapse-change', (event) => {
      sequence.push({
        type: 'collapse',
        state: (event as CustomEvent<{ state: string }>).detail.state,
        open: el.open,
      });
    });
    const observeToggle = (event: Event): void => {
      sequence.push({
        type: 'toggle',
        detail: (event as CustomEvent<LyraMultiSplitToggleDetail>).detail,
        cancelable: event.cancelable,
        open: el.open,
      });
      if (event.cancelable) el.collapseState = 'rail';
    };
    el.addEventListener('lr-toggle-request', observeToggle);
    el.addEventListener('lr-toggle', observeToggle);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await elementUpdated(el);

    expect(el.collapseState).to.equal('rail');
    expect(el.open).to.be.false;
    expect(sequence).to.deep.equal([
      { type: 'toggle', detail: { expanded: false }, cancelable: true, open: true },
      { type: 'collapse', state: 'rail', open: true },
      { type: 'toggle', detail: { expanded: false }, cancelable: false, open: false },
    ]);
  } finally {
    spy.restore();
  }
});

it('aborts dismissal when a toggle listener restores open in the same call stack', async () => {
  const spy = installResizeObserverSpy();
  try {
    const el = (await fixture(html`
      <lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
      ><div>A</div><div>B</div></lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300);
    el.open = true;
    await elementUpdated(el);

    let proposals = 0;
    el.addEventListener('lr-toggle-request', (event) => {
      if (!event.cancelable) return;
      proposals += 1;
      el.open = false;
      el.open = true;
    });

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await elementUpdated(el);

    expect(proposals).to.equal(1);
    expect(el.open).to.be.true;
  } finally {
    spy.restore();
  }
});

it('aborts dismissal when a toggle listener restores the effective collapse state in the same call stack', async () => {
  const spy = installResizeObserverSpy();
  try {
    const el = (await fixture(html`
      <lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
      ><div>A</div><div>B</div></lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300);
    el.open = true;
    await elementUpdated(el);

    let proposals = 0;
    el.addEventListener('lr-toggle-request', (event) => {
      if (!event.cancelable) return;
      proposals += 1;
      el.collapse = 'none';
      el.collapse = 'start';
    });

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await elementUpdated(el);

    expect(proposals).to.equal(1);
    expect(el.collapseState).to.equal('floating');
    expect(el.open).to.be.true;
  } finally {
    spy.restore();
  }
});

it('closes the floating drawer when a real pointer targets its inert backdrop', async () => {
  const spy = installResizeObserverSpy();
  try {
    const el = (await fixture(html`
      <lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
      ><div>A</div><div>B</div></lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300);
    el.open = true;
    await elementUpdated(el);

    const rect = el.getBoundingClientRect();
    await sendMouse({
      type: 'click',
      position: [Math.floor(rect.right - 4), Math.floor(rect.top + rect.height / 2)],
    });
    await elementUpdated(el);
    expect(el.open).to.be.false;
  } finally {
    spy.restore();
  }
});

it("restores the still-active floating overlay and its scroll lock across a disconnect/reconnect (e.g. a drag-and-drop reparent)", async () => {
  const spy = installResizeObserverSpy();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    el.open = true;
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      false
    );

    const parent = el.parentElement!;
    el.remove();
    parent.append(el); // synchronous disconnect + reconnect, no update in between
    await elementUpdated(el);

    // The drawer is still open and still rendered after the reconnect -- nothing was torn down.
    expect(el.open).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      false
    );
    const [panelA] = [...el.children] as [HTMLElement];
    // position is stylesheet-owned now (see multi-split.styles.ts) -- assert the
    // rendered result, not implementation.
    expect(getComputedStyle(panelA).position).to.equal("absolute");

    // Escape still dismisses it post-reconnect, proving the overlay's document-level listener was
    // actually restored (not just the DOM/style state).
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await elementUpdated(el);
    expect(el.open).to.be.false;
  } finally {
    spy.restore();
  }
});

it("re-registers a fresh floating overlay on reconnect instead of resuming when no handle is active (e.g. already deactivated)", async () => {
  const spy = installResizeObserverSpy();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    el.open = true;
    await elementUpdated(el);

    const parent = el.parentElement!;
    el.remove();
    // Simulates the handle having already fully deactivated (e.g. its own suspend->deactivate
    // microtask already ran) by the time connectedCallback checks it -- `isActive()` on `undefined`
    // is falsy via optional chaining, taking the `activateFloatingOverlay()` branch, not `resume()`.
    (el as unknown as { overlayHandle?: unknown }).overlayHandle = undefined;
    parent.append(el);
    await elementUpdated(el);

    expect(el.open).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      false
    );
    // A fresh handle was registered: Escape still dismisses the drawer post-reconnect.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await elementUpdated(el);
    expect(el.open).to.be.false;
  } finally {
    spy.restore();
  }
});

describe("dividerLabel", () => {
  it("overrides the divider aria-label template when set", async () => {
    const el = (await fixture(html`
      <lr-multi-split>
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    el.dividerLabel = (index: number, panelCount: number) =>
      `Diviseur ${index + 1} sur ${panelCount - 1}`;
    await el.updateComplete;
    const divider = el.shadowRoot!.querySelector('[part="divider"]')!;
    expect(divider.getAttribute("aria-label")).to.equal("Diviseur 1 sur 1");
  });

  it("falls back to the built-in English template when unset (regression)", async () => {
    const el = (await fixture(html`
      <lr-multi-split>
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await el.updateComplete;
    const divider = el.shadowRoot!.querySelector('[part="divider"]')!;
    expect(divider.getAttribute("aria-label")).to.equal(
      "Resize divider between panel 1 and panel 2"
    );
  });
});

describe("orientationBreakpointBasis", () => {
  it('defaults to "container", leaving committed behavior unchanged', async () => {
    const el = (await fixture(
      html`<lr-multi-split
        ><div>a</div>
        <div>b</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    expect(el.orientationBreakpointBasis).to.equal("container");
    expect(el.effectiveOrientation).to.equal("horizontal");
    expect(el.hasAttribute("data-effective-orientation")).to.be.false;
  });

  it("reflects the basis to an attribute", async () => {
    const el = (await fixture(html`
      <lr-multi-split
        orientation-breakpoint="1px"
        orientation-breakpoint-basis="viewport"
      >
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.getAttribute("orientation-breakpoint-basis")).to.equal(
      "viewport"
    );
  });

  it('goes narrow under basis="viewport" when an absurdly large breakpoint always matches', async () => {
    const el = (await fixture(html`
      <lr-multi-split
        orientation-breakpoint="99999px"
        orientation-breakpoint-basis="viewport"
      >
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    expect(el.getAttribute("data-effective-orientation")).to.equal("vertical");
  });

  it('ignores the container width entirely under basis="viewport"', async () => {
    // The container is 120px wide, so a container-basis reading of a 1px breakpoint
    // would be "not below" anyway -- but a 99999px container-basis breakpoint WOULD be
    // below. Pairing a narrow container with a never-matching viewport query proves the
    // viewport path is the live one.
    const wrapper = (await fixture(html`
      <div style="inline-size: 120px">
        <lr-multi-split
          orientation-breakpoint="1px"
          orientation-breakpoint-basis="viewport"
        >
          <div>a</div>
          <div>b</div>
        </lr-multi-split>
      </div>
    `)) as HTMLElement;
    const split = wrapper.querySelector("lr-multi-split") as LyraMultiSplit;
    await elementUpdated(split);
    expect(split.effectiveOrientation).to.equal("horizontal");
  });

  it("re-queries matchMedia when the breakpoint changes at runtime", async () => {
    const el = (await fixture(html`
      <lr-multi-split
        orientation-breakpoint="1px"
        orientation-breakpoint-basis="viewport"
      >
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("horizontal");
    el.orientationBreakpoint = "99999px";
    await elementUpdated(el);
    expect(
      el.effectiveOrientation,
      "a stale MediaQueryList would leave this horizontal"
    ).to.equal("vertical");
  });

  it("switches observation strategy when the basis changes at runtime", async () => {
    const el = (await fixture(html`
      <lr-multi-split
        orientation-breakpoint="99999px"
        orientation-breakpoint-basis="viewport"
      >
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    el.orientationBreakpointBasis = "container";
    el.orientationBreakpoint = "1px";
    await elementUpdated(el);
    expect(
      el.effectiveOrientation,
      "container basis must consult the measured width"
    ).to.equal("horizontal");
  });

  it("emits lr-multi-split-orientation-change when a viewport-basis change flips the axis", async () => {
    const el = (await fixture(html`
      <lr-multi-split
        orientation-breakpoint="1px"
        orientation-breakpoint-basis="viewport"
      >
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    setTimeout(() => {
      el.orientationBreakpoint = "99999px";
    });
    const event = await oneEvent(el, "lr-multi-split-orientation-change");
    expect(event.detail.orientation).to.equal("vertical");
  });

  it('treats an unresolvable breakpoint as unset under basis="viewport"', async () => {
    const el = (await fixture(html`
      <lr-multi-split
        orientation-breakpoint="80vw"
        orientation-breakpoint-basis="viewport"
      >
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("horizontal");
    expect(el.hasAttribute("data-effective-orientation")).to.be.false;
  });

  it("re-arms the media query after a disconnect/reconnect cycle", async () => {
    const el = (await fixture(html`
      <lr-multi-split
        orientation-breakpoint="1px"
        orientation-breakpoint-basis="viewport"
      >
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    el.remove();
    document.body.append(el);
    await elementUpdated(el);
    el.orientationBreakpoint = "99999px";
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    el.remove();
  });

  it("reports a breakpoint crossing that happened while it was detached", async () => {
    const media = installMatchMediaStub(1000);
    try {
      const el = (await fixture(html`
        <lr-multi-split
          orientation-breakpoint="600px"
          orientation-breakpoint-basis="viewport"
        >
          <div>a</div>
          <div>b</div>
        </lr-multi-split>
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      expect(el.effectiveOrientation).to.equal("horizontal");

      // No `change` listener exists across this crossing (the controller tears it down on
      // disconnect) and a plain reconnect schedules no Lit update, so the reconnect itself is the
      // only chance to notice.
      el.remove();
      media.setWidth(500);
      document.body.append(el);
      await elementUpdated(el);

      expect(
        el.effectiveOrientation,
        "a stale axis would still read horizontal"
      ).to.equal("vertical");
      expect(el.getAttribute("data-effective-orientation")).to.equal(
        "vertical"
      );
      el.remove();
    } finally {
      media.restore();
    }
  });

  it("emits lr-multi-split-orientation-change for a crossing observed on reconnect", async () => {
    const media = installMatchMediaStub(1000);
    try {
      const el = (await fixture(html`
        <lr-multi-split
          orientation-breakpoint="600px"
          orientation-breakpoint-basis="viewport"
        >
          <div>a</div>
          <div>b</div>
        </lr-multi-split>
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      el.remove();
      media.setWidth(500);

      let emitted: string | undefined;
      el.addEventListener("lr-multi-split-orientation-change", (e) => {
        emitted = (e as CustomEvent<{ orientation: string }>).detail
          .orientation;
      });
      document.body.append(el);
      await elementUpdated(el);
      expect(emitted).to.equal("vertical");
      el.remove();
    } finally {
      media.restore();
    }
  });

  it("stays silent on a reconnect that crossed nothing", async () => {
    const media = installMatchMediaStub(500);
    try {
      const el = (await fixture(html`
        <lr-multi-split
          orientation-breakpoint="600px"
          orientation-breakpoint-basis="viewport"
        >
          <div>a</div>
          <div>b</div>
        </lr-multi-split>
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      expect(el.effectiveOrientation).to.equal("vertical");

      let emitted = 0;
      el.addEventListener("lr-multi-split-orientation-change", () => {
        emitted += 1;
      });
      el.remove();
      document.body.append(el);
      await elementUpdated(el);
      expect(el.effectiveOrientation).to.equal("vertical");
      expect(emitted, "nothing transitioned across the reconnect").to.equal(0);
      el.remove();
    } finally {
      media.restore();
    }
  });

  it("is accessible with a viewport-basis breakpoint set", async () => {
    const el = (await fixture(html`
      <lr-multi-split
        orientation-breakpoint="99999px"
        orientation-breakpoint-basis="viewport"
      >
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    await expect(el).to.be.accessible();
  });

  it("does not emit lr-multi-split-orientation-change on the initial render", async () => {
    // Lit's first `changed` map lists every set property, so a viewport breakpoint that
    // already matches at mount must not be announced as a transition -- the initial axis
    // is the starting state, not a change from anything.
    const el = document.createElement("lr-multi-split") as LyraMultiSplit;
    el.setAttribute("orientation-breakpoint", "99999px");
    el.setAttribute("orientation-breakpoint-basis", "viewport");
    el.append(document.createElement("div"), document.createElement("div"));
    let emitted = 0;
    el.addEventListener("lr-multi-split-orientation-change", () => {
      emitted += 1;
    });
    document.body.append(el);
    await elementUpdated(el);
    expect(el.effectiveOrientation, "still starts narrow").to.equal("vertical");
    expect(emitted, "initial render is not a transition").to.equal(0);
    el.remove();
  });
});

describe("collapse breakpoints as CSS lengths", () => {
  it("crosses at the same width for a rem rail breakpoint as for its px equivalent", async () => {
    // 68.75rem at the default 16px root font size is 1100px. Container basis compares strictly
    // `<`, so 1099 is rail and 1100 is not.
    const root = Number.parseFloat(
      getComputedStyle(document.documentElement).fontSize
    );
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split
          collapse="start"
          rail-breakpoint="68.75rem"
          float-breakpoint="200"
        >
          <div>A</div>
          <div>B</div>
        </lr-multi-split>
      `)) as LyraMultiSplit;
      await elementUpdated(el);

      fireCollapseResize(spy.callbacks[0]!, 68.75 * root + 1);
      await elementUpdated(el);
      expect(el.collapseState, "above the rem breakpoint").to.equal("wide");

      fireCollapseResize(spy.callbacks[0]!, 68.75 * root - 1);
      await elementUpdated(el);
      expect(el.collapseState, "below the rem breakpoint").to.equal("rail");
      expect(el.getAttribute("data-collapse-state")).to.equal("rail");
    } finally {
      spy.restore();
    }
  });

  it("crosses at the same width for a rem float breakpoint as for its px equivalent", async () => {
    const root = Number.parseFloat(
      getComputedStyle(document.documentElement).fontSize
    );
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split
          collapse="start"
          rail-breakpoint="1200px"
          float-breakpoint="20rem"
        >
          <div>A</div>
          <div>B</div>
        </lr-multi-split>
      `)) as LyraMultiSplit;
      await elementUpdated(el);

      // Deliberately not the 640/400 defaults, so a value that silently fell back would fail here.
      fireCollapseResize(spy.callbacks[0]!, 1000);
      await elementUpdated(el);
      expect(el.collapseState, "below the 1200px rail breakpoint").to.equal(
        "rail"
      );

      fireCollapseResize(spy.callbacks[0]!, 20 * root + 1);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("rail");

      fireCollapseResize(spy.callbacks[0]!, 20 * root - 1);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("floating");
    } finally {
      spy.restore();
    }
  });

  it("keeps bare numbers behaving exactly as before", async () => {
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split collapse="start"
          ><div>A</div>
          <div>B</div></lr-multi-split
        >
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      // The documented 640/400 defaults, unchanged by the widening.
      fireCollapseResize(spy.callbacks[0]!, 641);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("wide");
      fireCollapseResize(spy.callbacks[0]!, 639);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("rail");
      fireCollapseResize(spy.callbacks[0]!, 399);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("floating");

      // A numeric property assignment stays a plain number.
      el.railBreakpoint = 800;
      await elementUpdated(el);
      fireCollapseResize(spy.callbacks[0]!, 700);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("rail");
    } finally {
      spy.restore();
    }
  });

  it("falls back to the documented 640/400 defaults for unparseable lengths", async () => {
    const spy = installStubResizeObserver();
    try {
      // `resolveCssLength` returns undefined (not the default) for both of these, so the
      // fallbacks have to be reapplied explicitly.
      const el = (await fixture(html`
        <lr-multi-split
          collapse="start"
          rail-breakpoint="80vw"
          float-breakpoint="calc(100% - 2rem)"
        >
          <div>A</div>
          <div>B</div>
        </lr-multi-split>
      `)) as LyraMultiSplit;
      await elementUpdated(el);

      fireCollapseResize(spy.callbacks[0]!, 700);
      await elementUpdated(el);
      expect(
        el.collapseState,
        "above the default 640 rail breakpoint"
      ).to.equal("wide");
      fireCollapseResize(spy.callbacks[0]!, 500);
      await elementUpdated(el);
      expect(
        el.collapseState,
        "below the default 640 rail breakpoint"
      ).to.equal("rail");
      fireCollapseResize(spy.callbacks[0]!, 300);
      await elementUpdated(el);
      expect(
        el.collapseState,
        "below the default 400 float breakpoint"
      ).to.equal("floating");
    } finally {
      spy.restore();
    }
  });
});

describe("collapseBreakpointBasis", () => {
  it('defaults to "container", leaving committed behavior unchanged', async () => {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.collapseBreakpointBasis).to.equal("container");
    expect(el.collapseState).to.equal("wide");
  });

  it("reflects the basis to an attribute", async () => {
    const el = (await fixture(html`
      <lr-multi-split collapse="start" collapse-breakpoint-basis="viewport"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.getAttribute("collapse-breakpoint-basis")).to.equal("viewport");
  });

  it('reports data-collapse-state="rail" on the first paint, with no ResizeObserver round-trip and no event', async () => {
    const media = installMatchMediaStub(500); // between the 400 float and 640 rail defaults
    const spy = installStubResizeObserver(); // never delivers a measurement at all
    try {
      const el = document.createElement("lr-multi-split") as LyraMultiSplit;
      el.setAttribute("collapse", "start");
      el.setAttribute("collapse-breakpoint-basis", "viewport");
      el.append(document.createElement("div"), document.createElement("div"));
      let emitted = 0;
      el.addEventListener("lr-multi-split-collapse-change", () => {
        emitted += 1;
      });
      document.body.append(el);
      await elementUpdated(el);

      expect(el.collapseState).to.equal("rail");
      expect(
        el.getAttribute("data-collapse-state"),
        "first paint, not a second frame"
      ).to.equal("rail");
      expect(emitted, "the initial state is not a transition").to.equal(0);
      el.remove();
    } finally {
      spy.restore();
      media.restore();
    }
  });

  it('ignores the container width entirely under basis="viewport"', async () => {
    const media = installMatchMediaStub(1000); // above both defaults
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split collapse="start" collapse-breakpoint-basis="viewport"
          ><div>A</div>
          <div>B</div></lr-multi-split
        >
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      fireCollapseResize(spy.callbacks[0]!, 100); // would be 'floating' under container basis
      await elementUpdated(el);
      expect(el.collapseState).to.equal("wide");
    } finally {
      spy.restore();
      media.restore();
    }
  });

  it("applies both thresholds together when a fast resize crosses them at once", async () => {
    const media = installMatchMediaStub(1000);
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split collapse="start" collapse-breakpoint-basis="viewport"
          ><div>A</div>
          <div>B</div></lr-multi-split
        >
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      expect(el.collapseState).to.equal("wide");

      const states: string[] = [];
      el.addEventListener("lr-multi-split-collapse-change", (e) => {
        states.push((e as CustomEvent<{ state: string }>).detail.state);
      });
      // Both `MediaQueryList`s flip in one go; whichever `change` lands first must not be able to
      // apply a band the other one already contradicts.
      media.setWidth(300);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("floating");
      expect(states, "exactly one transition, straight to floating").to.eql([
        "floating",
      ]);
    } finally {
      spy.restore();
      media.restore();
    }
  });

  it("transitions to rail and back as the viewport crosses the rail breakpoint", async () => {
    const media = installMatchMediaStub(1000);
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split collapse="start" collapse-breakpoint-basis="viewport"
          ><div>A</div>
          <div>B</div></lr-multi-split
        >
      `)) as LyraMultiSplit;
      await elementUpdated(el);

      media.setWidth(500);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("rail");
      expect(el.getAttribute("data-collapse-state")).to.equal("rail");

      media.setWidth(900);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("wide");
      expect(el.hasAttribute("data-collapse-state")).to.be.false;
    } finally {
      spy.restore();
      media.restore();
    }
  });

  it("matches inclusively at the breakpoint itself, unlike container basis", async () => {
    // `matchMedia('(max-width: 640px)')` is `<=`; the container-basis comparison is strictly `<`.
    const media = installMatchMediaStub(640);
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split collapse="start" collapse-breakpoint-basis="viewport"
          ><div>A</div>
          <div>B</div></lr-multi-split
        >
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      expect(
        el.collapseState,
        "viewport basis includes the breakpoint itself"
      ).to.equal("rail");
    } finally {
      spy.restore();
      media.restore();
    }
  });

  it("raises an inverted rail breakpoint to the float breakpoint under viewport basis too", async () => {
    const media = installMatchMediaStub(2000);
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split
          collapse="start"
          collapse-breakpoint-basis="viewport"
          rail-breakpoint="100"
          float-breakpoint="600"
          ><div>A</div>
          <div>B</div></lr-multi-split
        >
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      expect(
        el.collapseState,
        "a wide viewport is never stuck collapsed"
      ).to.equal("wide");

      media.setWidth(500);
      await elementUpdated(el);
      expect(
        el.collapseState,
        "the rail band collapses away, exactly as under container basis"
      ).to.equal("floating");
    } finally {
      spy.restore();
      media.restore();
    }
  });

  it("re-derives from the measured width when the basis switches back to container", async () => {
    const media = installMatchMediaStub(500);
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split collapse="start" collapse-breakpoint-basis="viewport"
          ><div>A</div>
          <div>B</div></lr-multi-split
        >
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      expect(el.collapseState).to.equal("rail");

      fireCollapseResize(spy.callbacks[0]!, 1000);
      await elementUpdated(el);
      expect(el.collapseState, "still viewport-driven").to.equal("rail");

      el.collapseBreakpointBasis = "container";
      await elementUpdated(el);
      expect(
        el.collapseState,
        "container basis must consult the measured width"
      ).to.equal("wide");
    } finally {
      spy.restore();
      media.restore();
    }
  });

  it("is accessible in the rail state under viewport basis", async () => {
    const media = installMatchMediaStub(500);
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split collapse="start" collapse-breakpoint-basis="viewport">
          <div>Sidebar</div>
          <div>Main</div>
        </lr-multi-split>
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      expect(el.collapseState).to.equal("rail");
      await expect(el).to.be.accessible();
    } finally {
      spy.restore();
      media.restore();
    }
  });
});

describe("ordered panel ownership", () => {
  it("reconciles same-count replacement/reorder and restores the latest authored panel state", async () => {
    const storageKey = `multi-split-membership-${Math.random()}`;
    const fullKey = `lr-multi-split:${storageKey}:panels`;
    localStorage.removeItem(fullKey);
    const el = (await fixture(html`
      <lr-multi-split
        storage-key=${storageKey}
        .sizes=${[30, 70]}
        .panelConstraints=${[{ minPx: 40 }, null]}
        style="inline-size:400px; block-size:120px"
      >
        <div data-panel="a" panel-id="a">A</div>
        <div data-panel="b" panel-id="b">B</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    const slot = el.shadowRoot!.querySelector("slot")!;
    const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];

    // A framework can write while the panel is owned. The component adopts
    // that as the eventual release baseline, then reasserts its live layout.
    panelA.style.setProperty("flex", "9 9 9px", "important");
    panelA.style.setProperty("order", "17", "important");
    panelA.style.setProperty("position", "sticky");
    panelA.style.setProperty("inset-block", "4px");
    panelA.style.setProperty("inset-inline-start", "5px");
    panelA.style.setProperty("inset-inline-end", "6px");
    panelA.style.setProperty("inline-size", "77px");
    panelA.hidden = "until-found";
    panelA.setAttribute("data-collapse-state", "author-late");
    await waitUntil(
      () => panelA.style.order === "0",
      "the component reasserts its live layout over the late author write"
    );
    await elementUpdated(el);
    expect(panelA.style.order).to.equal("0");
    expect(panelA.style.getPropertyPriority("order")).to.equal("");
    expect(panelA.getAttribute("data-collapse-state")).to.equal(null);

    const replacement = el.ownerDocument.createElement("div");
    replacement.dataset["panel"] = "replacement";
    replacement.setAttribute("panel-id", "a");
    replacement.textContent = "Replacement";
    const replacementSlotChange = oneEvent(slot, "slotchange");
    panelA.replaceWith(replacement);
    await replacementSlotChange;
    await elementUpdated(el);

    expect(el.sizes).to.deep.equal([30, 70]);
    expect(replacement.style.order).to.equal("0");
    expect(replacement.style.flex).to.match(
      /^0 1 clamp\(40px, 30%, (?:1e\+06|1000000)px\)$/
    );
    expect(panelA.style.flex).to.equal("9 9 9px");
    expect(panelA.style.getPropertyPriority("flex")).to.equal("important");
    expect(panelA.style.order).to.equal("17");
    expect(panelA.style.getPropertyPriority("order")).to.equal("important");
    expect(panelA.style.position).to.equal("sticky");
    expect(panelA.style.getPropertyValue("inset-block")).to.equal("4px");
    expect(panelA.style.getPropertyValue("inset-inline-start")).to.equal("5px");
    expect(panelA.style.getPropertyValue("inset-inline-end")).to.equal("6px");
    expect(panelA.style.getPropertyValue("inline-size")).to.equal("77px");
    expect(panelA.hidden).to.equal("until-found");
    expect(panelA.getAttribute("data-collapse-state")).to.equal("author-late");

    const reorderSlotChange = oneEvent(slot, "slotchange");
    el.append(replacement);
    await reorderSlotChange;
    await elementUpdated(el);
    expect(
      [...el.children].map((panel) => (panel as HTMLElement).dataset["panel"])
    ).to.deep.equal(["b", "replacement"]);
    expect(panelB.style.order).to.equal("0");
    expect(replacement.style.order).to.equal("2");
    expect(panelB.style.flex).to.match(
      /^0 1 clamp\(40px, 70%, (?:1e\+06|1000000)px\)$/
    );
    expect(replacement.style.flex).to.equal("0 1 30%");
    expect(el.sizes).to.deep.equal([70, 30]);
    expect(localStorage.getItem(fullKey)).to.equal(null);

    const reuseHost = el.ownerDocument.createElement("div");
    reuseHost.append(panelA);
    expect(panelA.style.flex).to.equal("9 9 9px");
    expect(panelA.style.getPropertyPriority("flex")).to.equal("important");
    expect(panelA.getAttribute("data-collapse-state")).to.equal("author-late");
  });

  it("distributes an equal share when every panel identity is replaced at once, with no prior size to inherit", async () => {
    const el = (await fixture(html`
      <lr-multi-split
        .sizes=${[30, 70]}
        style="inline-size:400px; block-size:120px"
      >
        <div panel-id="a">A</div>
        <div panel-id="b">B</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.sizes).to.deep.equal([30, 70]);

    const replacementC = el.ownerDocument.createElement("div");
    replacementC.setAttribute("panel-id", "c");
    replacementC.textContent = "C";
    const replacementD = el.ownerDocument.createElement("div");
    replacementD.setAttribute("panel-id", "d");
    replacementD.textContent = "D";
    const slot = el.shadowRoot!.querySelector("slot")!;
    const slotChange = oneEvent(slot, "slotchange");
    el.replaceChildren(replacementC, replacementD);
    await slotChange;
    await elementUpdated(el);

    expect(
      [...el.children].map((panel) => panel.getAttribute("panel-id"))
    ).to.deep.equal(["c", "d"]);
    // Neither "c" nor "d" existed in the previous identity set, so there is no retained size to
    // scale from -- the reconciliation falls back to an equal split instead of a 0/0 or NaN result.
    expect(el.sizes[0]!).to.be.closeTo(50, 1e-6);
    expect(el.sizes[1]!).to.be.closeTo(50, 1e-6);
  });

  it("releases and reacquires exact panel state across disconnect/reconnect", async () => {
    const el = (await fixture(html`
      <lr-multi-split .sizes=${[40, 60]}>
        <div
          style="flex: 7 7 7px !important; order: 9 !important"
          data-collapse-state="author"
        >
          A
        </div>
        <div>B</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    const panel = el.firstElementChild as HTMLElement;
    const parent = el.parentElement!;
    expect(panel.style.order).to.equal("0");

    el.remove();
    expect(panel.style.flex).to.equal("7 7 7px");
    expect(panel.style.getPropertyPriority("flex")).to.equal("important");
    expect(panel.style.order).to.equal("9");
    expect(panel.style.getPropertyPriority("order")).to.equal("important");
    expect(panel.getAttribute("data-collapse-state")).to.equal("author");

    parent.append(el);
    await elementUpdated(el);
    expect(panel.style.order).to.equal("0");
    expect(panel.style.flex).to.equal("0 1 40%");

    el.remove();
    expect(panel.style.flex).to.equal("7 7 7px");
    expect(panel.style.order).to.equal("9");
    parent.append(el);
  });
});

describe("effective collapse availability", () => {
  it("keeps forced collapse/open inert while disabled, then emits only real enable/disable transitions", async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button id="multi-split-opener">Open</button>
        <lr-multi-split style="inline-size:300px; block-size:160px">
          <div><button id="multi-split-inside">Inside</button></div>
          <div>Main</div>
        </lr-multi-split>
      </div>
    `);
    const opener = wrapper.querySelector(
      "#multi-split-opener"
    ) as HTMLButtonElement;
    const el = wrapper.querySelector("lr-multi-split") as LyraMultiSplit;
    const root = el.ownerDocument.documentElement;
    const overflowBefore = root.style.getPropertyValue("overflow");
    const events: string[] = [];
    el.addEventListener("lr-multi-split-collapse-change", (event) => {
      events.push((event as CustomEvent<{ state: string }>).detail.state);
    });
    await elementUpdated(el);
    opener.focus();

    el.collapseState = "floating";
    el.open = true;
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide");
    expect(el.getAttribute("collapse-state")).to.equal("wide");
    expect(el.open).to.equal(true);
    expect(events).to.deep.equal([]);
    expect(el.hasAttribute("data-collapse-state")).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      true
    );
    expect(root.style.getPropertyValue("overflow")).to.equal(overflowBefore);
    expect((el.ownerDocument.activeElement as HTMLElement | null)?.id).to.equal(
      "multi-split-opener"
    );

    el.collapse = "start";
    await elementUpdated(el);
    expect(el.collapseState).to.equal("floating");
    expect(events).to.deep.equal(["floating"]);
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      false
    );
    expect(root.style.getPropertyValue("overflow")).to.equal("hidden");
    expect((el.ownerDocument.activeElement as HTMLElement | null)?.id).to.equal(
      "multi-split-inside"
    );

    el.collapse = "none";
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide");
    expect(el.open).to.equal(false);
    expect(events).to.deep.equal(["floating", "wide"]);
    expect(el.hasAttribute("data-collapse-state")).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      true
    );
    expect(root.style.getPropertyValue("overflow")).to.equal(overflowBefore);
    expect((el.ownerDocument.activeElement as HTMLElement | null)?.id).to.equal(
      "multi-split-opener"
    );

    el.collapseState = "rail";
    el.collapseState = "rail";
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide");
    expect(events).to.deep.equal(["floating", "wide"]);
  });

  it("normalizes and cleans up when the active collapsing pane is removed", async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button id="multi-split-remove-opener">Open</button>
        <lr-multi-split
          collapse="start"
          style="inline-size:300px; block-size:160px"
        >
          <div><button id="multi-split-remove-inside">Inside</button></div>
          <div>Main</div>
        </lr-multi-split>
      </div>
    `);
    const opener = wrapper.querySelector(
      "#multi-split-remove-opener"
    ) as HTMLButtonElement;
    const el = wrapper.querySelector("lr-multi-split") as LyraMultiSplit;
    const root = el.ownerDocument.documentElement;
    const overflowBefore = root.style.getPropertyValue("overflow");
    const states: string[] = [];
    el.addEventListener("lr-multi-split-collapse-change", (event) =>
      states.push((event as CustomEvent<{ state: string }>).detail.state)
    );
    await elementUpdated(el);
    opener.focus();
    el.collapseState = "floating";
    el.open = true;
    await elementUpdated(el);
    states.length = 0;

    const slot = el.shadowRoot!.querySelector("slot")!;
    const slotChange = oneEvent(slot, "slotchange");
    el.lastElementChild!.remove();
    await slotChange;
    await elementUpdated(el);

    expect(el.children.length).to.equal(1);
    expect(el.collapseState).to.equal("wide");
    expect(el.getAttribute("collapse-state")).to.equal("wide");
    expect(el.open).to.equal(false);
    expect(states).to.deep.equal(["wide"]);
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      true
    );
    expect(root.style.getPropertyValue("overflow")).to.equal(overflowBefore);
    expect((el.ownerDocument.activeElement as HTMLElement | null)?.id).to.equal(
      "multi-split-remove-opener"
    );
  });

  it("ends an in-progress drag mid-gesture when a panel-count change makes its divider adjacent-disabled, without any collapse-state transition", async () => {
    const el = (await fixture(
      html`<lr-multi-split collapse="end" style="inline-size: 400px">
        <div>A</div>
        <div>B</div>
        <div>C</div>
        <div>D</div>
      </lr-multi-split>`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    el.collapseState = "rail";
    await elementUpdated(el);
    expect(el.collapseState).to.equal("rail");

    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    mockWidth(base, 400);
    const dividers = [
      ...el.shadowRoot!.querySelectorAll('[part="divider"]'),
    ] as HTMLElement[];
    // 4 panels, collapse="end" -> collapsingIndex 3, adjacent (disabled) divider index 2.
    expect(dividers[2]!.getAttribute("aria-disabled")).to.equal("true");
    expect(dividers[1]!.getAttribute("aria-disabled")).to.equal("false");
    dividers[1]!.setPointerCapture = () => {};

    const pointerId = 5301;
    pointerDown(dividers[1]!, pointerId, 100);
    pointerMove(pointerId, 130);
    expect(el.sizes.length).to.equal(4);

    // Removing a panel keeps collapseState pinned at "rail" throughout (it was force-pinned
    // above), so no wide<->rail transition fires and the transition-driven endDragGestures() call
    // never runs -- yet the divider this drag is on (index 1) becomes the new adjacent-disabled
    // divider once panelCount drops to 3 (adjacent = panelCount - 2).
    const slot = el.shadowRoot!.querySelector("slot")!;
    const slotChange = oneEvent(slot, "slotchange");
    el.lastElementChild!.remove();
    await slotChange;
    await elementUpdated(el);
    expect(el.collapseState).to.equal("rail");
    expect(el.children.length).to.equal(3);
    const sizesAfterRemoval = [...el.sizes];

    pointerMove(pointerId, 160);
    await elementUpdated(el);
    expect(
      el.sizes,
      "the divider became adjacent-disabled from the panel-count change alone, so this move must be a no-op"
    ).to.deep.equal(sizesAfterRemoval);

    // A further move on the same pointerId is also inert -- the gesture was fully torn down, not
    // merely ignored once.
    pointerMove(pointerId, 200);
    await elementUpdated(el);
    expect(el.sizes).to.deep.equal(sizesAfterRemoval);

    window.dispatchEvent(new PointerEvent("pointerup", { pointerId }));
  });
});

it('rejects non-object, wrong-version, and non-record persisted panel layouts', async () => {
  const invalidLayouts: readonly unknown[] = [
    null,
    { version: 2, panels: [] },
    { version: 1, panels: [null] },
  ];

  for (const [index, layout] of invalidLayouts.entries()) {
    const storageKey = `test-split-invalid-layout-shape-${index}`;
    const fullKey = `lr-multi-split:${storageKey}:panels`;
    localStorage.setItem(fullKey, JSON.stringify(layout));
    try {
      const el = await fixture<LyraMultiSplit>(html`
        <lr-multi-split storage-key=${storageKey}>
          <div panel-id="first">A</div>
          <div panel-id="second">B</div>
        </lr-multi-split>
      `);
      await elementUpdated(el);
      expect(el.sizes).to.deep.equal([50, 50]);
    } finally {
      localStorage.removeItem(fullKey);
    }
  }
});

it('tints the focused divider hairline with the hover token, like the sibling splitters', async () => {
  const el = await fixture<LyraMultiSplit>(html`
    <lr-multi-split style="inline-size:400px;block-size:160px;--lr-multi-split-divider-hover-color:rgb(1, 2, 3)"
      ><div>A</div><div>B</div></lr-multi-split
    >
  `);
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
  await focusByKeyboard(divider);
  await waitUntil(() => getComputedStyle(divider, '::before').backgroundColor === 'rgb(1, 2, 3)',
    'the focused hairline takes the hover colour');
});

it('keeps the divider hairline visible under forced colors', async () => {
  const el = await fixture<LyraMultiSplit>(html`
    <lr-multi-split style="inline-size:400px;block-size:160px"><div>A</div><div>B</div></lr-multi-split>
  `);
  await elementUpdated(el);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const divider = el.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
    const canvas = document.createElement('div');
    canvas.style.backgroundColor = 'Canvas';
    el.after(canvas);
    await waitUntil(() => getComputedStyle(divider, '::before').backgroundColor !== getComputedStyle(canvas).backgroundColor,
      'the hairline eases into a system colour');
    canvas.remove();
  } finally {
    await setForcedColors('none');
  }
});

it('orders dividers without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraMultiSplit;
  const writes = await recordInlineStyleWrites(async () => {
    el = await fixture<LyraMultiSplit>(html`<lr-multi-split><div>A</div><div>B</div><div>C</div></lr-multi-split>`);
    await elementUpdated(el);
  });
  expect(writes).to.deep.equal([]);
  const dividers = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="divider"]')];
  expect(dividers.map((divider) => divider.style.order)).to.deep.equal(['1', '3']);
});
