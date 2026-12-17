import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, elementUpdated, oneEvent } from '@open-wc/testing';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-multi-split.js';
import type { LyraMultiSplit } from '../../lr-multi-split.js';
import { mockWidth, pointerDown, pointerMove } from '../../../../test/multi-split-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

expectLocaleFallback('ar-EG', ['resizeDivider', 'resizeValuePercent']);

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
