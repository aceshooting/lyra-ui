import { fixture, expect, html, elementUpdated, oneEvent } from "@open-wc/testing";
import "../../lr-dock-panel.js";
import type { LyraDockPanel, LyraDockPanelResizeDetail } from "../../lr-dock-panel.js";
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-dock-panel', 'edge');
expectStaleAttribute('lr-dock-panel', 'resizable');

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-dock-panel', 'size');
expectStaleAttribute('lr-dock-panel', 'min-size');
expectStaleAttribute('lr-dock-panel', 'max-size');
// The Arabic value-text fixture overrides only `resizeValuePixels`; the handle name stays English.
expectLocaleFallback('ar-EG', ['dockPanelResize']);

async function dockedFixture(attrs = "", edge = "end"): Promise<LyraDockPanel> {
  const wrapper = (await fixture(
    `<div style="position: relative; height: 20rem; display: flex;">
      <div style="flex: 1;">main</div>
      <lr-dock-panel placement="${edge}" ${attrs}>panel body</lr-dock-panel>
    </div>`
  )) as HTMLDivElement;
  return wrapper.querySelector("lr-dock-panel") as LyraDockPanel;
}

function primaryPointer(
  pointerId: number,
  init: PointerEventInit = {}
): PointerEventInit {
  return {
    bubbles: true,
    pointerId,
    pointerType: "mouse",
    isPrimary: true,
    button: 0,
    ...init,
  };
}

it("requests and reports each accepted pointer-drag tick, then settles once", async () => {
  const el = await dockedFixture(
    'extent="300px" min-extent="100px" max-extent="500px"'
  );
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  handle.setPointerCapture = () => {};

  let requests = 0;
  el.addEventListener("lr-resize-request", () => (requests += 1));
  let resizes = 0;
  el.addEventListener("lr-resize", () => (resizes += 1));
  const input = oneEvent(el, "lr-resize-input");

  handle.dispatchEvent(
    new PointerEvent("pointerdown", primaryPointer(1, { clientX: 200 }))
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 150 })
  );
  await input;
  expect(el.extent).to.equal("350px");
  expect(requests).to.equal(1);
  expect(resizes).to.equal(1);

  const secondInput = oneEvent(el, "lr-resize-input");
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 140 })
  );
  await secondInput;
  expect(requests).to.equal(2);
  expect(resizes).to.equal(2);

  const change = oneEvent(el, "lr-resize-change");
  window.dispatchEvent(new PointerEvent("pointerup", primaryPointer(1)));
  const changeDetail = (
    (await change) as CustomEvent<LyraDockPanelResizeDetail>
  ).detail;
  expect(changeDetail).to.deep.equal({ extent: "360px" });
  expect(requests).to.equal(2);
});

it('reuses drag-start bounds while checking live container geometry on each pointer tick', async () => {
  const el = await dockedFixture('extent="300px" min-extent="100px" max-extent="500px"');
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  handle.setPointerCapture = () => {};
  handle.dispatchEvent(new PointerEvent('pointerdown', primaryPointer(7, { clientX: 200 })));
  const container = el.parentElement!;
  const originalPanelRect = el.getBoundingClientRect;
  const originalContainerRect = container.getBoundingClientRect;
  let panelReads = 0;
  let containerReads = 0;
  el.getBoundingClientRect = function () { panelReads += 1; return originalPanelRect.call(this); };
  container.getBoundingClientRect = function () { containerReads += 1; return originalContainerRect.call(this); };
  try {
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientX: 150 }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientX: 140 }));
    expect(panelReads).to.equal(0);
    expect(containerReads).to.equal(2);
    expect(el.extent).to.equal('360px');
  } finally {
    el.getBoundingClientRect = originalPanelRect;
    container.getBoundingClientRect = originalContainerRect;
    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 7 }));
  }
});

it('cancels a drag when an ancestor changes its direction', async () => {
  const el = await dockedFixture('extent="300px" min-extent="100px" max-extent="500px"');
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  handle.setPointerCapture = () => {};
  handle.dispatchEvent(new PointerEvent('pointerdown', primaryPointer(8, { clientX: 200 })));
  el.parentElement!.dir = 'rtl';
  window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 8, clientX: 150 }));
  window.dispatchEvent(new PointerEvent('pointerup', primaryPointer(8)));
  expect(el.extent).to.equal('300px');
});

it('renders its separator range from reconciled layout measurements', async () => {
  const el = await dockedFixture('extent="300px" min-extent="100px" max-extent="500px"');
  await elementUpdated(el);
  const originalPanelRect = el.getBoundingClientRect;
  const container = el.parentElement!;
  const originalContainerRect = container.getBoundingClientRect;
  el.getBoundingClientRect = () => { throw new Error('render read the panel box'); };
  container.getBoundingClientRect = () => { throw new Error('render read the container box'); };
  try {
    expect(() => el.render()).to.not.throw();
  } finally {
    el.getBoundingClientRect = originalPanelRect;
    container.getBoundingClientRect = originalContainerRect;
  }
});

it("vetoes pointer ticks before mutation and does not settle a rejected drag", async () => {
  const el = await dockedFixture(
    'extent="300px" min-extent="100px" max-extent="500px"'
  );
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  handle.setPointerCapture = () => {};

  el.addEventListener("lr-resize-request", (event) => event.preventDefault());
  let resizes = 0;
  el.addEventListener("lr-resize", () => (resizes += 1));
  let changes = 0;
  el.addEventListener("lr-resize-change", () => (changes += 1));

  handle.dispatchEvent(
    new PointerEvent("pointerdown", primaryPointer(1, { clientX: 200 }))
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 150 })
  );
  expect(el.extent).to.equal("300px");

  window.dispatchEvent(new PointerEvent("pointerup", primaryPointer(1)));
  await elementUpdated(el);
  expect(el.extent).to.equal("300px");
  expect(resizes).to.equal(0);
  expect(changes).to.equal(0);
});

it("keeps the last accepted dock extent when a later drag tick is vetoed", async () => {
  const el = await dockedFixture('extent="300px" min-extent="100px" max-extent="500px"');
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  handle.setPointerCapture = () => {};
  el.addEventListener('lr-resize-request', (event) => {
    if (parseFloat((event as CustomEvent<LyraDockPanelResizeDetail>).detail.extent) > 350) {
      event.preventDefault();
    }
  });
  const changed: string[] = [];
  el.addEventListener('lr-resize-change', (event) => {
    changed.push((event as CustomEvent<LyraDockPanelResizeDetail>).detail.extent);
  });
  handle.dispatchEvent(new PointerEvent('pointerdown', primaryPointer(3, { clientX: 200 })));
  window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 3, clientX: 150 }));
  window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 3, clientX: 140 }));
  expect(el.extent).to.equal('350px');
  window.dispatchEvent(new PointerEvent('pointerup', primaryPointer(3)));
  expect(changed).to.deep.equal(['350px']);
});

it('does not overwrite a resize-request listener that writes the current extent', async () => {
  const el = await dockedFixture('extent="300px" min-extent="100px" max-extent="500px"');
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  const events: string[] = [];
  el.addEventListener('lr-resize-request', () => { el.extent = '300px'; events.push('request'); });
  el.addEventListener('lr-resize', () => events.push('resize'));
  handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  expect(el.extent).to.equal('300px');
  expect(events).to.deep.equal(['request']);
});

it('drops a pointer proposal if its request listener collapses the panel', async () => {
  const el = await dockedFixture('extent="300px" min-extent="100px" max-extent="500px" collapsible');
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  handle.setPointerCapture = () => {};
  let accepted = 0;
  el.addEventListener('lr-resize-request', () => { el.collapsed = true; });
  el.addEventListener('lr-resize', () => { accepted += 1; });
  handle.dispatchEvent(new PointerEvent('pointerdown', primaryPointer(46, { clientX: 200 })));
  window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 46, clientX: 150 }));
  window.dispatchEvent(new PointerEvent('pointerup', primaryPointer(46)));
  expect(el.collapsed).to.equal(true);
  expect(el.extent).to.equal('300px');
  expect(accepted).to.equal(0);
});

it("emits live input on a pointer transition and one terminal change on genuine pointerup", async () => {
  const el = await dockedFixture(
    'extent="300px" min-extent="100px" max-extent="500px"'
  );
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  handle.setPointerCapture = () => {};

  const input = oneEvent(el, "lr-resize-input");
  let changes = 0;
  el.addEventListener("lr-resize-change", () => (changes += 1));
  handle.dispatchEvent(
    new PointerEvent("pointerdown", primaryPointer(1, { clientX: 200 }))
  );
  // placement="end" LTR: dragging left (toward more-negative clientX) grows it.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 150 })
  );
  const { detail } = (await input) as CustomEvent<LyraDockPanelResizeDetail>;
  expect(detail.extent).to.equal("350px");
  expect(Object.isFrozen(detail)).to.equal(true);
  expect(el.extent).to.equal("350px");
  expect(changes).to.equal(0);

  const secondInput = oneEvent(el, "lr-resize-input");
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 140 })
  );
  expect(
    ((await secondInput) as CustomEvent<LyraDockPanelResizeDetail>).detail
      .extent
  ).to.equal("360px");
  expect(changes).to.equal(0);

  const change = oneEvent(el, "lr-resize-change");
  window.dispatchEvent(new PointerEvent("pointerup", primaryPointer(1)));
  const changeDetail = (
    (await change) as CustomEvent<LyraDockPanelResizeDetail>
  ).detail;
  expect(changeDetail).to.deep.equal({ extent: "360px" });
  expect(Object.isFrozen(changeDetail)).to.equal(true);
  expect(changes).to.equal(1);
});

it('mirrors the physical pointer growth direction for placement="end" under RTL', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div dir="rtl" style="display:flex;inline-size:600px;block-size:200px">
      <main style="flex:1 1 0;min-inline-size:0">main</main>
      <lr-dock-panel
        placement="end"
        extent="300px"
        min-extent="100px"
        max-extent="500px"
      ></lr-dock-panel>
    </div>
  `);
  const el = wrapper.querySelector("lr-dock-panel") as LyraDockPanel;
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  handle.setPointerCapture = () => {};
  const input = oneEvent(el, "lr-resize-input");

  handle.dispatchEvent(
    new PointerEvent("pointerdown", primaryPointer(9, { clientX: 200 }))
  );
  // RTL logical end is physically left, so moving its inner/right edge right grows it.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 9, clientX: 250 })
  );

  expect(
    ((await input) as CustomEvent<LyraDockPanelResizeDetail>).detail.extent
  ).to.equal("350px");
  expect(el.extent).to.equal("350px");
  window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 9 }));
});

it("admits only a primary pointer's primary button before capture or drag state", async () => {
  const el = await dockedFixture(
    'extent="300px" min-extent="100px" max-extent="500px"'
  );
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  const captured: number[] = [];
  handle.setPointerCapture = (pointerId) => captured.push(pointerId);
  let inputs = 0;
  let changes = 0;
  el.addEventListener("lr-resize-input", () => (inputs += 1));
  el.addEventListener("lr-resize-change", () => (changes += 1));

  for (const [pointerId, init] of [
    [11, { pointerType: "mouse", isPrimary: true, button: 2 }],
    [12, { pointerType: "mouse", isPrimary: true, button: 1 }],
    [13, { pointerType: "pen", isPrimary: true, button: 2 }],
    [14, { pointerType: "pen", isPrimary: true, button: 5 }],
    [15, { pointerType: "touch", isPrimary: false, button: 0 }],
  ] as const) {
    handle.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId,
        ...init,
        clientX: 200,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId, clientX: 150 })
    );
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId }));
  }

  expect(captured).to.deep.equal([]);
  expect(el.extent).to.equal("300px");
  expect(inputs).to.equal(0);
  expect(changes).to.equal(0);

  for (const [index, pointerType] of ["mouse", "pen", "touch"].entries()) {
    const pointerId = 20 + index;
    handle.dispatchEvent(
      new PointerEvent(
        "pointerdown",
        primaryPointer(pointerId, { pointerType, clientX: 200 })
      )
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId, clientX: 190 })
    );
    window.dispatchEvent(new PointerEvent("pointercancel", { pointerId }));
  }

  expect(captured).to.deep.equal([20, 21, 22]);
  expect(inputs).to.equal(3);
  expect(changes).to.equal(0);
});

it("emits nothing for no-movement and fully clamped pointer or keyboard attempts", async () => {
  const el = await dockedFixture(
    'extent="100px" min-extent="100px" max-extent="200px"'
  );
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  handle.setPointerCapture = () => {};
  const events: string[] = [];
  el.addEventListener("lr-resize-input", (event) => events.push(event.type));
  el.addEventListener("lr-resize-change", (event) => events.push(event.type));

  handle.dispatchEvent(
    new PointerEvent("pointerdown", primaryPointer(40, { clientX: 200 }))
  );
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 40 }));

  handle.dispatchEvent(
    new PointerEvent("pointerdown", primaryPointer(41, { clientX: 200 }))
  );
  // edge=end/LTR: moving right asks to shrink below the already-active minimum.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 41, clientX: 250 })
  );
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 41 }));

  handle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await elementUpdated(el);

  expect(el.extent).to.equal("100px");
  expect(events).to.deep.equal([]);
});

it("keeps live input but excludes cancel and lost capture from terminal change", async () => {
  for (const [index, endType] of [
    "pointercancel",
    "lostpointercapture",
  ].entries()) {
    const el = await dockedFixture(
      'extent="300px" min-extent="100px" max-extent="500px"'
    );
    await elementUpdated(el);
    const handle = el.shadowRoot!.querySelector(
      '[part="handle"]'
    ) as HTMLElement;
    handle.setPointerCapture = () => {};
    let inputs = 0;
    let changes = 0;
    el.addEventListener("lr-resize-input", () => (inputs += 1));
    el.addEventListener("lr-resize-change", () => (changes += 1));
    const pointerId = 50 + index;

    handle.dispatchEvent(
      new PointerEvent(
        "pointerdown",
        primaryPointer(pointerId, { clientX: 200 })
      )
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId, clientX: 150 })
    );
    window.dispatchEvent(new PointerEvent(endType, { pointerId }));

    expect(el.extent, endType).to.equal("350px");
    expect(inputs, endType).to.equal(1);
    expect(changes, endType).to.equal(0);
  }
});

it("cancels a terminal resize when live edge, extent, direction, or bounds invalidate its snapshot", async () => {
  const cases = [
    {
      label: "edge",
      mutate: (el: LyraDockPanel) => (el.placement = "start"),
    },
    {
      label: "extent",
      mutate: (el: LyraDockPanel) => (el.extent = "275px"),
    },
    {
      label: "direction",
      mutate: (el: LyraDockPanel) => {
        el.parentElement!.dir = "rtl";
        void getComputedStyle(el).direction;
      },
    },
    {
      label: "bounds",
      mutate: (el: LyraDockPanel) => (el.maxExtent = "450px"),
    },
  ];

  for (const [index, scenario] of cases.entries()) {
    const el = await dockedFixture(
      'extent="300px" min-extent="100px" max-extent="500px"'
    );
    await elementUpdated(el);
    const handle = el.shadowRoot!.querySelector(
      '[part="handle"]'
    ) as HTMLElement;
    handle.setPointerCapture = () => {};
    let inputs = 0;
    let changes = 0;
    el.addEventListener("lr-resize-input", () => (inputs += 1));
    el.addEventListener("lr-resize-change", () => (changes += 1));
    const pointerId = 60 + index;

    handle.dispatchEvent(
      new PointerEvent(
        "pointerdown",
        primaryPointer(pointerId, { clientX: 200 })
      )
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId, clientX: 150 })
    );
    expect(inputs, scenario.label).to.equal(1);
    scenario.mutate(el);
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId }));

    expect(changes, scenario.label).to.equal(0);
  }
});

it("routes an adopted drag through its owner window and removes that realm's listeners on adoption", async () => {
  const el = await dockedFixture(
    'extent="300px" min-extent="100px" max-extent="500px"'
  );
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
    if (listener !== null)
      originalRemoveEventListener.call(frameWindow, type, listener, options);
  }) as typeof frameWindow.removeEventListener;

  try {
    frameDocument.adoptNode(el);
    const wrapper = frameDocument.createElement("div");
    wrapper.style.inlineSize = "600px";
    frameDocument.body.append(wrapper);
    wrapper.append(el);
    await elementUpdated(el);
    const handle = el.shadowRoot!.querySelector(
      '[part="handle"]'
    ) as HTMLElement;
    handle.setPointerCapture = () => {};
    const expectedExtent = `${Math.round(
      Math.min(500, Math.max(100, el.getBoundingClientRect().width + 50))
    )}px`;
    handle.dispatchEvent(
      new frameWindow.PointerEvent("pointerdown", {
        ...primaryPointer(72),
        clientX: 200,
      })
    );

    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 72, clientX: 150 })
    );
    expect(
      el.extent,
      "the ambient window must not own the adopted drag"
    ).to.equal("300px");

    frameWindow.dispatchEvent(
      new frameWindow.PointerEvent("pointermove", {
        pointerId: 72,
        clientX: 150,
      })
    );
    expect(el.extent).to.equal(expectedExtent);

    document.adoptNode(el);
    expect([...new Set(removedPointerTypes)].sort()).to.deep.equal([
      "lostpointercapture",
      "pointercancel",
      "pointermove",
      "pointerup",
    ]);
    frameWindow.dispatchEvent(
      new frameWindow.PointerEvent("pointermove", {
        pointerId: 72,
        clientX: 100,
      })
    );
    expect(el.extent, "the old owner window listener must be removed").to.equal(
      expectedExtent
    );
  } finally {
    if (el.ownerDocument !== document) document.adoptNode(el);
    frameWindow.removeEventListener = originalRemoveEventListener;
    el.remove();
    frame.remove();
  }
});

it("constructs its container observer in the adopted owner realm and disconnects it on adoption", async () => {
  const el = await dockedFixture();
  el.remove();
  const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const frameDocument = frame.contentDocument;
  const frameWindow = frame.contentWindow;
  if (!frameDocument || !frameWindow)
    throw new Error("The iframe realm was unavailable.");
  const OriginalResizeObserver = frameWindow.ResizeObserver;
  // Attributed by what each observer watches: the content scroll region keeps its own observer, so
  // the container observer is the one that observes the host itself.
  const observers: { observesHost: boolean; disconnected: boolean }[] = [];
  class OwnerResizeObserver implements ResizeObserver {
    private readonly record = { observesHost: false, disconnected: false };
    constructor(_callback: ResizeObserverCallback) {
      observers.push(this.record);
    }
    observe(target: Element): void {
      if (target === el) this.record.observesHost = true;
    }
    unobserve(): void {}
    disconnect(): void {
      this.record.disconnected = true;
    }
  }
  frameWindow.ResizeObserver = OwnerResizeObserver;

  try {
    frameDocument.adoptNode(el);
    frameDocument.body.append(el);
    const containerObservers = observers.filter((observer) => observer.observesHost);
    expect(containerObservers.length).to.equal(1);
    document.adoptNode(el);
    expect(containerObservers[0]!.disconnected).to.equal(true);
  } finally {
    frameWindow.ResizeObserver = OriginalResizeObserver;
    if (el.ownerDocument !== document) document.adoptNode(el);
    el.remove();
    frame.remove();
  }
});

it("falls back to its owner viewport when it has no containing element", async () => {
  const el = await dockedFixture();
  el.remove();
  const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const frameDocument = frame.contentDocument;
  const frameWindow = frame.contentWindow;
  if (!frameDocument || !frameWindow)
    throw new Error("The iframe realm was unavailable.");
  const widthDescriptor = Object.getOwnPropertyDescriptor(
    frameWindow,
    "innerWidth"
  );
  const heightDescriptor = Object.getOwnPropertyDescriptor(
    frameWindow,
    "innerHeight"
  );

  try {
    Object.defineProperty(frameWindow, "innerWidth", {
      configurable: true,
      value: 321,
    });
    Object.defineProperty(frameWindow, "innerHeight", {
      configurable: true,
      value: 654,
    });
    frameDocument.adoptNode(el);
    const internals = el as unknown as { containerPx(): number };
    expect(internals.containerPx()).to.equal(321);
    el.placement = "top";
    expect(internals.containerPx()).to.equal(654);
  } finally {
    if (widthDescriptor)
      Object.defineProperty(frameWindow, "innerWidth", widthDescriptor);
    else delete (frameWindow as unknown as { innerWidth?: number }).innerWidth;
    if (heightDescriptor)
      Object.defineProperty(frameWindow, "innerHeight", heightDescriptor);
    else
      delete (frameWindow as unknown as { innerHeight?: number }).innerHeight;
    if (el.ownerDocument !== document) document.adoptNode(el);
    el.remove();
    frame.remove();
  }
});

it("ignores a pointermove/pointerup from an unrelated pointerId mid-drag", async () => {
  const el = await dockedFixture(
    'extent="300px" min-extent="100px" max-extent="500px"'
  );
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  handle.setPointerCapture = () => {};

  handle.dispatchEvent(
    new PointerEvent("pointerdown", primaryPointer(1, { clientX: 200 }))
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 2, clientX: 100 })
  );
  await elementUpdated(el);
  expect(el.extent).to.equal("300px");
  window.dispatchEvent(new PointerEvent("pointerup", primaryPointer(1)));
});

it("aborts an active pointer resize when collapsed is enabled mid-gesture", async () => {
  const el = await dockedFixture(
    'extent="300px" min-extent="100px" max-extent="500px" collapsible'
  );
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  handle.setPointerCapture = () => {};
  let events = 0;
  el.addEventListener("lr-resize-input", () => (events += 1));
  el.addEventListener("lr-resize-change", () => (events += 1));
  handle.dispatchEvent(
    new PointerEvent("pointerdown", primaryPointer(31, { clientX: 200 }))
  );

  el.collapsed = true;
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 31, clientX: 100 })
  );

  expect(el.extent).to.equal("300px");
  expect(events).to.equal(0);
});

it("aborts an active pointer resize when resizing is revoked mid-gesture", async () => {
  const el = await dockedFixture(
    'extent="300px" min-extent="100px" max-extent="500px"'
  );
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  handle.setPointerCapture = () => {};
  handle.dispatchEvent(
    new PointerEvent("pointerdown", primaryPointer(32, { clientX: 200 }))
  );

  el.withoutResize = true;
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 32, clientX: 100 })
  );

  expect(el.extent).to.equal("300px");
});

for (const binding of ['property', 'attribute']) {
  it(`releases a resize gesture when the ${binding} disables its handle without another pointer event`, async () => {
    const el = await dockedFixture('extent="300px" min-extent="100px" max-extent="500px"');
    await el.updateComplete;
    const captured: number[] = [];
    const released: number[] = [];
    const captureHandle = (): HTMLElement => {
      const handle = el.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!;
      handle.setPointerCapture = id => { captured.push(id); };
      handle.hasPointerCapture = id => captured.includes(id) && !released.includes(id);
      handle.releasePointerCapture = id => { released.push(id); };
      return handle;
    };
    let changes = 0;
    el.addEventListener('lr-resize-change', () => { changes++; });
    captureHandle().dispatchEvent(new PointerEvent('pointerdown', primaryPointer(32, { clientX: 200 })));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 32, clientX: 175 }));
    await el.updateComplete;
    expect(el.extent).to.equal('325px');
    expect(captured).to.deep.equal([32]);
    if (binding === 'property') el.withoutResize = true;
    else el.setAttribute('without-resize', '');
    await el.updateComplete;
    expect(released, 'rendering away the handle releases its active capture immediately').to.deep.equal([32]);
    expect(el.shadowRoot!.querySelector('[part="handle"]') === null).to.equal(true);
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 32, clientX: 100 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 32 }));
    expect(el.extent).to.equal('325px');
    expect(changes, 'revocation is cancellation, not a completed resize').to.equal(0);

    el.withoutResize = false;
    await el.updateComplete;
    captureHandle().dispatchEvent(new PointerEvent('pointerdown', primaryPointer(33, { clientX: 200 })));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 33, clientX: 175 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 33 }));
    expect(el.extent).to.equal('350px');
    expect(changes).to.equal(1);
    expect(released).to.deep.equal([32, 33]);
  });
}

it("does not throw on a stray pointermove/pointerup after disconnect mid-drag", async () => {
  const el = await dockedFixture('extent="300px"');
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  handle.setPointerCapture = () => {};
  handle.dispatchEvent(
    new PointerEvent("pointerdown", primaryPointer(1, { clientX: 200 }))
  );

  el.remove();

  expect(() => {
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 1, clientX: 50 })
    );
    window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1 }));
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
  }).to.not.throw();
});
