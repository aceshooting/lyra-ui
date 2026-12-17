import { beginChangedStartDrag, stubTimeRangePointerGeometry, stubZeroWidthTrack, timeRangeFixture } from '../../../../test/contracts/time-range.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-time-range.js';
import type { LyraTimeRange } from '../../lr-time-range.js';

/** Returns the start handle with pointer capture neutralized (synthetic PointerEvents have no real pointer). */
function captureStartHandle(el: LyraTimeRange): HTMLElement {
  const handle = el.shadowRoot!.querySelector<HTMLElement>('[part="handle-start"]')!;
  handle.setPointerCapture = () => {};
  return handle;
}

it("removes the window pointermove/pointerup listeners on disconnect so a detached drag cannot leak", async () => {
  const el = await timeRangeFixture(1);
  const startHandle = captureStartHandle(el);

  // Begin a drag (adds window-level pointermove/pointerup listeners), then
  // remove the element from the DOM without ever delivering a pointerup —
  // mirrors a pointercancel/alt-tab/parent-unmount mid-drag.
  startHandle.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 40,
    })
  );
  const startBeforeDetach = el.start;
  el.remove();

  let inputFired = false;
  el.addEventListener("lr-input", () => (inputFired = true));
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 100 })
  );
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));

  // If disconnectedCallback hadn't removed the window listeners, the stray
  // pointermove above would still mutate `start` and emit `lr-input` on
  // the now-detached instance.
  expect(inputFired).to.be.false;
  expect(el.start).to.equal(startBeforeDetach);
});

it("tears down the drag on pointercancel even though no pointerup ever arrives", async () => {
  const el = await timeRangeFixture(1);
  const startHandle = captureStartHandle(el);

  startHandle.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 40,
    })
  );
  // Per the Pointer Events spec, a cancelled pointer (e.g. an edge-swipe-back
  // gesture, palm rejection, or any system gesture interrupting the touch
  // sequence) never receives a subsequent pointerup. Before the fix, only
  // pointerup tore down the drag, so `this.drags` kept a permanently-stale
  // entry and the window-level pointermove listener stayed attached forever.
  window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1 }));

  let inputFired = false;
  el.addEventListener("lr-input", () => (inputFired = true));
  const startAfterCancel = el.start;
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 180 })
  );

  // A stray pointermove for the cancelled pointerId must be a no-op: the
  // drag (and its window listeners) should already be gone.
  expect(inputFired).to.be.false;
  expect(el.start).to.equal(startAfterCancel);
});

it("tears down the drag on lostpointercapture even though no pointerup ever arrives", async () => {
  const el = await timeRangeFixture(1);
  const startHandle = captureStartHandle(el);

  startHandle.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 40,
    })
  );
  window.dispatchEvent(
    new PointerEvent("lostpointercapture", { pointerId: 1 })
  );

  let inputFired = false;
  el.addEventListener("lr-input", () => (inputFired = true));
  const startAfterLostCapture = el.start;
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 180 })
  );

  expect(inputFired).to.be.false;
  expect(el.start).to.equal(startAfterLostCapture);
});

it("stops an in-progress drag without mutating start/end once disabled mid-drag", async () => {
  const el = await timeRangeFixture(1);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  stubTimeRangePointerGeometry(base, startHandle);

  startHandle.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 40,
    })
  );
  // A drag is now in progress and window-level listeners are attached.
  el.disabled = true;

  let inputFired = false;
  let changeFired = false;
  el.addEventListener("lr-input", () => (inputFired = true));
  el.addEventListener("lr-change", () => (changeFired = true));
  const startBeforeMove = el.start;
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 100 })
  );

  // The already-captured pointer would otherwise keep mutating start/end
  // (pointer capture bypasses `:host([disabled]) { pointer-events: none }`).
  expect(inputFired).to.be.false;
  expect(changeFired).to.be.false;
  expect(el.start).to.equal(startBeforeMove);

  // The drag should also be fully torn down: a further pointermove/up must
  // be no-ops too, and the window listeners must be gone.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 150 })
  );
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
  expect(inputFired).to.be.false;
  expect(changeFired).to.be.false;
});

it('aborts a still-tracked drag on the next pointermove when :disabled starts matching before formDisabledCallback updates the cached state', async () => {
  const el = await timeRangeFixture(1);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  stubTimeRangePointerGeometry(base, startHandle);

  startHandle.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, pointerId: 1, clientX: 40 })
  );
  // liveDisabled ORs in a raw `this.matches(':disabled')` specifically to cover the UA's
  // synchronous fieldset :disabled cascade landing before formDisabledCallback runs (see that
  // getter's own doc comment). Neither `el.disabled = true` nor `formDisabledCallback()` alone
  // reaches onPointerMove's liveDisabled branch, since both already call abortActiveGestures()
  // themselves before any further pointermove can arrive. Stub matches() to force exactly that
  // window instead, the same way other tests here stub getBoundingClientRect/setPointerCapture.
  const originalMatches = el.matches.bind(el);
  const ownMatchesDescriptor = Object.getOwnPropertyDescriptor(el, 'matches');
  Object.defineProperty(el, 'matches', {
    configurable: true,
    value: (selectors: string): boolean =>
      selectors === ":disabled" ? true : originalMatches(selectors),
  });

  let inputFired = false;
  el.addEventListener("lr-input", () => (inputFired = true));
  const startBeforeMove = el.start;
  try {
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 1, clientX: 100 })
    );
  } finally {
    if (ownMatchesDescriptor) Object.defineProperty(el, 'matches', ownMatchesDescriptor);
    else Reflect.deleteProperty(el, 'matches');
  }

  expect(inputFired, "the drag must abort instead of mutating start/end").to.be
    .false;
  expect(el.start).to.equal(startBeforeMove);

  // The drag must also be fully torn down: with matches() restored (liveDisabled false again), a
  // further pointermove must still be a no-op because the drag entry itself is already gone.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 150 })
  );
  expect(inputFired).to.be.false;
  expect(el.start).to.equal(startBeforeMove);
});

it("does not commit an already-changed drag when directly disabled before pointerup", async () => {
  const el = await timeRangeFixture();
  beginChangedStartDrag(el, 101);
  const changes: Array<{ start: number; end: number }> = [];
  el.addEventListener("lr-change", (event) => {
    changes.push((event as CustomEvent<{ start: number; end: number }>).detail);
  });

  el.disabled = true;
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 101 }));
  expect(changes).to.deep.equal([]);
});

it('refuses to start a brand-new drag from a direct handle pointerdown while already disabled', async () => {
  const el = (await fixture(
    html`<lr-time-range
      min="0"
      max="100"
      start="20"
      end="80"
      step="1"
      disabled
    ></lr-time-range>`
  )) as LyraTimeRange;
  const startHandle = captureStartHandle(el);
  // The handle's own pointerdown listener is unconditional -- only beginDrag() itself gates on
  // liveDisabled -- so this exercises that guard directly rather than onBasePointerDown's separate
  // top-of-function check (covered by the click-to-seek "ignores a track click while disabled" test).
  startHandle.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, pointerId: 5, clientX: 40 })
  );
  let inputFired = false;
  el.addEventListener("lr-input", () => (inputFired = true));
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 5, clientX: 100 })
  );
  expect(inputFired, "no drag was ever armed").to.be.false;
  expect(el.start).to.equal(20);
});

it("drags the start handle with pointer events and emits lr-input then lr-change on release", async () => {
  const el = await timeRangeFixture(1);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;

  // Synthetic PointerEvents aren't tied to a real hardware pointer sequence,
  // so setPointerCapture throws "InvalidPointerId" in a real browser; stub
  // it out to exercise the drag math (ratio/clamp/emit) headlessly. Likewise
  // stub the layout rect so the ratio math is deterministic regardless of
  // the test runner's viewport.
  stubTimeRangePointerGeometry(base, startHandle);

  let inputDetail: { start: number; end: number } | undefined;
  el.addEventListener(
    "lr-input",
    (e) => (inputDetail = (e as CustomEvent).detail)
  );
  startHandle.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 40,
    })
  );
  // Midpoint of the 200px-wide track -> ratio 0.5 -> value 50 on a [0,100] domain.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 100 })
  );
  expect(inputDetail!.start).to.equal(50);
  expect(inputDetail!.end).to.equal(80);

  let changeDetail: { start: number; end: number } | undefined;
  el.addEventListener(
    "lr-change",
    (e) => (changeDetail = (e as CustomEvent).detail)
  );
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
  expect(changeDetail!.start).to.equal(50);
});

it("keeps an adopted iframe drag on its owner window and releases that window on readoption", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const el = await timeRangeFixture(1);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  stubTimeRangePointerGeometry(base, startHandle);

  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    startHandle.dispatchEvent(
      new frameWindow.PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 83,
        clientX: 40,
      })
    );
    frameWindow.dispatchEvent(
      new frameWindow.PointerEvent("pointermove", {
        pointerId: 83,
        clientX: 100,
      })
    );
    expect(el.start).to.equal(50);

    document.body.append(document.adoptNode(el));
    await el.updateComplete;
    const adoptedStart = el.start;
    frameWindow.dispatchEvent(
      new frameWindow.PointerEvent("pointermove", {
        pointerId: 83,
        clientX: 140,
      })
    );
    expect(el.start, "the retired iframe listener must be gone").to.equal(
      adoptedStart
    );
  } finally {
    el.remove();
    frame.remove();
  }
});

it("does not arm a drag while disconnected in an ownerless document", async () => {
  const inertDocument = document.implementation.createHTMLDocument("ownerless");
  const el = await timeRangeFixture(1);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  stubTimeRangePointerGeometry(base, startHandle);

  try {
    el.remove();
    inertDocument.adoptNode(el);
    startHandle.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 90,
        clientX: 40,
      })
    );

    document.body.append(document.adoptNode(el));
    await el.updateComplete;
    startHandle.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 91,
        clientX: 40,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 91, clientX: 100 })
    );
    expect(el.start).to.equal(50);
    window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 91 }));
  } finally {
    el.remove();
  }
});

it("pointer-maps the midpoint of the full finite number range without overflowing", async () => {
  const el = (await fixture(html`
    <lr-time-range
      min=${-Number.MAX_VALUE}
      max=${Number.MAX_VALUE}
      start=${-Number.MAX_VALUE}
      end=${Number.MAX_VALUE}
      step="0"
    ></lr-time-range>
  `)) as LyraTimeRange;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  stubTimeRangePointerGeometry(base, startHandle);

  startHandle.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 71,
      clientX: 0,
    })
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 71, clientX: 100 })
  );
  expect(el.start).to.equal(0);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 71 }));
});

it('maps a pointer position to the domain minimum instead of NaN when the track snapshot has zero width', async () => {
  const el = await timeRangeFixture(1);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const startHandle = captureStartHandle(el);
  // A zero-width rect, snapshotted at drag start, makes valueAtPointer()'s
  // (clientX - rect.left) / rect.width divide by zero; it must fall back to a raw ratio of 0
  // (the domain minimum) rather than propagating NaN into start/end.
  stubZeroWidthTrack(base);

  startHandle.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, pointerId: 1, clientX: 40 })
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 100 })
  );
  expect(el.start).to.equal(0);
});

it("keeps live values but suppresses lr-change and tears down on pointercancel/lostpointercapture", async () => {
  for (const [index, endType] of (
    ["pointercancel", "lostpointercapture"] as const
  ).entries()) {
    const el = (await fixture(
      html`<lr-time-range
        min="0"
        max="100"
        start="20"
        end="80"
        step="1"
      ></lr-time-range>`
    )) as LyraTimeRange;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const startHandle = el.shadowRoot!.querySelector(
      '[part="handle-start"]'
    ) as HTMLElement;
    stubTimeRangePointerGeometry(base, startHandle);
    let inputs = 0;
    let changes = 0;
    el.addEventListener("lr-input", () => inputs++);
    el.addEventListener("lr-change", () => changes++);
    const pointerId = 60 + index;

    startHandle.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, pointerId, clientX: 40 })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId, clientX: 100 })
    );
    expect(el.start, endType).to.equal(50);
    expect(inputs, endType).to.equal(1);

    window.dispatchEvent(new PointerEvent(endType, { pointerId }));
    expect(changes, endType).to.equal(0);
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId, clientX: 180 })
    );
    expect(inputs, endType).to.equal(1);
    expect(el.start, endType).to.equal(50);
  }
});

it('mirrors the drag ratio under dir="rtl", since the track is positioned with inset-inline-start', async () => {
  const el = (await fixture(
    html`<lr-time-range
      dir="rtl"
      min="0"
      max="100"
      start="20"
      end="80"
      step="1"
    ></lr-time-range>`
  )) as LyraTimeRange;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;

  stubTimeRangePointerGeometry(base, startHandle);

  let inputDetail: { start: number; end: number } | undefined;
  el.addEventListener(
    "lr-input",
    (e) => (inputDetail = (e as CustomEvent).detail)
  );
  startHandle.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 40,
    })
  );
  // Pointer at physical x=160 on a 200px track under RTL: raw=0.8, mirrored
  // to ratio 0.2 -> value 20 on a [0,100] domain (0 renders at the right
  // edge in RTL, so the *left* 20% of physical space is still "near zero").
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 160 })
  );
  expect(el.start).to.equal(20);
  expect(inputDetail).to.equal(undefined);
});

it("does not lock dragging to a fixed value when min > max", async () => {
  const el = (await fixture(
    html`<lr-time-range
      min="100"
      max="0"
      start="20"
      end="80"
      step="5"
    ></lr-time-range>`
  )) as LyraTimeRange;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  stubTimeRangePointerGeometry(base, startHandle);

  startHandle.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 40,
    })
  );
  // The pointer maps through the normalized [0, 100] domain even though the
  // public min/max attributes are reversed.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 100 })
  );
  expect(el.start).to.equal(50);
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 180 })
  );
  // The 90% pointer position is 90, but the start handle cannot cross end=80.
  expect(el.start).to.equal(80);
});

it("maps RTL pointer positions through the normalized domain when min > max", async () => {
  const el = (await fixture(
    html`<lr-time-range
      dir="rtl"
      min="100"
      max="0"
      start="20"
      end="80"
      step="1"
    ></lr-time-range>`
  )) as LyraTimeRange;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  stubTimeRangePointerGeometry(base, startHandle);

  startHandle.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 40,
    })
  );
  // RTL mirrors raw=.2 to .8, then uses normalized [0,100] math: 80.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 40 })
  );
  expect(el.start).to.equal(80);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
});

it("tracks concurrent drags by pointerId so a second pointer cannot hijack the first drag's handle", async () => {
  const el = await timeRangeFixture(1);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  const endHandle = el.shadowRoot!.querySelector(
    '[part="handle-end"]'
  ) as HTMLElement;
  stubTimeRangePointerGeometry(base, startHandle, endHandle);

  // Finger 1 starts dragging handle-start; finger 2 starts dragging
  // handle-end before finger 1 lifts (two-finger touch drag).
  startHandle.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 40,
    })
  );
  endHandle.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 2,
      clientX: 160,
    })
  );

  // Before the fix, the single `dragging` scalar was overwritten to 'end' by
  // the second pointerdown, so moving finger 1 (pointerId 1) would have
  // mutated `end` instead of `start`.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 60 })
  );
  expect(el.start).to.equal(30);
  expect(el.end).to.equal(80);

  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 2, clientX: 180 })
  );
  expect(el.end).to.equal(90);
  expect(el.start).to.equal(30);

  // Before the fix, any single pointerup unconditionally cleared `dragging`
  // and tore down both window listeners, silently ending finger 2's
  // still-in-progress drag too.
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 2, clientX: 190 })
  );
  expect(el.end).to.equal(95);
});

it('ignores a stray pointermove for an already-ended pointerId while a second concurrent drag is still live', async () => {
  const el = await timeRangeFixture(1);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  const endHandle = el.shadowRoot!.querySelector(
    '[part="handle-end"]'
  ) as HTMLElement;
  stubTimeRangePointerGeometry(base, startHandle, endHandle);

  // Two concurrent drags, then only the first (pointerId 1) is released -- the window-level
  // pointermove listener stays attached because pointerId 2's drag is still active, so a further
  // pointermove for the now-untracked pointerId 1 actually reaches onPointerMove() (unlike ending
  // the only drag, which tears the listener down entirely) and must find no tracked entry there.
  startHandle.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, pointerId: 1, clientX: 40 })
  );
  endHandle.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, pointerId: 2, clientX: 160 })
  );
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));

  const startAfterRelease = el.start;
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 180 })
  );
  expect(el.start, "pointerId 1 no longer owns a drag").to.equal(
    startAfterRelease
  );

  // pointerId 2's own drag is unaffected.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 2, clientX: 190 })
  );
  expect(el.end).to.equal(95);
});

it('ignores a pointerup for an untracked pointerId without disturbing an active drag', async () => {
  const el = await timeRangeFixture(1);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  stubTimeRangePointerGeometry(base, startHandle);

  startHandle.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, pointerId: 1, clientX: 40 })
  );
  // A pointerup for a pointerId that never started a drag on this element (e.g. a second, unrelated
  // pointer lifting elsewhere) must be a pure no-op -- endDrag() finds no tracked entry for it and
  // must not disturb the real in-progress drag.
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 999 }));

  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 100 })
  );
  expect(el.start, "the real drag is still live").to.equal(50);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
});
