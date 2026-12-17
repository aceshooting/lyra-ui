import { timeRangeFixture } from '../../../../test/contracts/time-range.js';
import { assertCallsBaseWillUpdate } from '../../../../test/contracts/form-lifecycle.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { assertNativeFocusBlurPair } from '../../../../test/contracts/native-focus-blur.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-time-range.js';
import type { LyraTimeRange } from '../../lr-time-range.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

it("reflects start/end as the range fill width", async () => {
  const el = await timeRangeFixture();
  const range = el.shadowRoot!.querySelector('[part="range"]') as HTMLElement;
  expect(range.style.insetInlineStart).to.equal("20%");
  expect(range.style.inlineSize).to.equal("60%");
});

it("moves the start handle with ArrowRight and emits lr-input then lr-change", async () => {
  const el = await timeRangeFixture(5);
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  const sequence: Array<{ type: string; event: Event }> = [];
  for (const type of ["input", "lr-input", "change", "lr-change"]) {
    el.addEventListener(type, (event) => sequence.push({ type, event }));
  }
  expect(startHandle.getAttribute("role")).to.equal("slider");
  // lr-input/lr-change are emitted synchronously from the keydown/keyup
  // handlers, so the listener must be attached before dispatch (matches the
  // convention used by lr-multi-split's keyboard-step tests).
  let inputDetail: { start: number; end: number } | undefined;
  el.addEventListener(
    "lr-input",
    (e) => (inputDetail = (e as CustomEvent).detail)
  );
  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(inputDetail!.start).to.equal(25);
  let changeDetail: { start: number; end: number } | undefined;
  el.addEventListener(
    "lr-change",
    (e) => (changeDetail = (e as CustomEvent).detail)
  );
  startHandle.dispatchEvent(
    new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true })
  );
  expect(changeDetail!.start).to.equal(25);
  expect(sequence.map(({ type }) => type)).to.deep.equal([
    "input",
    "lr-input",
    "change",
    "lr-change",
  ]);
  const [nativeInput, aliasInput, nativeChange] = sequence;
  if (!nativeInput || !aliasInput || !nativeChange) {
    throw new Error('The time-range event sequence was incomplete.');
  }
  expect(nativeInput.event.constructor === Event).to.be.true;
  expect(nativeChange.event.constructor === Event).to.be.true;
  expect(nativeInput.event.target === el && nativeChange.event.target === el).to.be.true;
  expect(aliasInput.event instanceof CustomEvent).to.be.true;
  expect((aliasInput.event as CustomEvent).detail).to.deep.equal({
    value: { start: 25, end: 80 },
    start: 25,
    end: 80,
  });
});

it("never lets the start handle pass the end handle", async () => {
  const el = (await fixture(
    html`<lr-time-range
      min="0"
      max="100"
      start="78"
      end="80"
      step="5"
    ></lr-time-range>`
  )) as LyraTimeRange;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await el.updateComplete;
  expect(el.start).to.equal(80);
});

it("forwards host focus()/blur() to the start handle", async () => {
  const el = await timeRangeFixture();
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  el.focus();
  expect(el.shadowRoot!.activeElement === startHandle).to.be.true;
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it('no-ops blur() safely when no handle currently has focus (falls back to the start handle)', async () => {
  const el = await timeRangeFixture();
  expect(el.shadowRoot!.activeElement === null).to.be.true;
  // Nothing owns focus here, so blur() takes its fallback branch (querying `[part="handle-start"]`
  // directly) instead of the `activeElementIn(this.shadowRoot)` match used above.
  expect(() => el.blur()).to.not.throw();
  expect(el.shadowRoot!.activeElement === null).to.be.true;
});

it("relays each handle focus/blur as one native pair, and never lr-focus/lr-blur", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-time-range min="0" max="100" start="20" end="80"></lr-time-range>
    </div>
  `);
  const el = wrapper.querySelector("lr-time-range") as LyraTimeRange;
  const endHandle = el.shadowRoot!.querySelector(
    '[part="handle-end"]'
  ) as HTMLElement;
  const nativeEvents: FocusEvent[] = [];
  const aliases: string[] = [];
  wrapper.addEventListener("focus", (event) =>
    nativeEvents.push(event as FocusEvent)
  );
  wrapper.addEventListener("blur", (event) =>
    nativeEvents.push(event as FocusEvent)
  );
  wrapper.addEventListener("lr-focus", () => aliases.push("lr-focus"));
  wrapper.addEventListener("lr-blur", () => aliases.push("lr-blur"));

  endHandle.focus();
  endHandle.blur();

  assertNativeFocusBlurPair(el, nativeEvents, aliases);
});

it("forwards host click() to the start handle", async () => {
  const el = await timeRangeFixture();
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  let clicked = false;
  startHandle.addEventListener("click", () => (clicked = true));
  el.click();
  expect(clicked).to.be.true;
});

it("re-clamps when only `end` is set below the current `start` (controlled/two-way binding)", async () => {
  const el = (await fixture(
    html`<lr-time-range min="0" max="100" start="50" end="90"></lr-time-range>`
  )) as LyraTimeRange;
  el.end = 10;
  await el.updateComplete;
  // end must never end up left of start: it is pulled up to meet start
  // rather than being left inverted.
  expect(el.end).to.be.at.least(el.start);
  expect(el.end).to.equal(50);
  const range = el.shadowRoot!.querySelector('[part="range"]') as HTMLElement;
  expect(range.style.inlineSize).to.not.include("-");
});

it("re-clamps when only `start` is set above the current `end` (controlled/two-way binding)", async () => {
  const el = (await fixture(
    html`<lr-time-range min="0" max="100" start="20" end="60"></lr-time-range>`
  )) as LyraTimeRange;
  el.start = 90;
  await el.updateComplete;
  expect(el.start).to.be.at.most(el.end);
  expect(el.start).to.equal(60);
});

it("normalizes a batched controlled endpoint pair atomically without losing either value", async () => {
  const el = await timeRangeFixture();

  // Both writes join one Lit update. Sequential normalization used to store the new start (90),
  // collapse it against the old end (80), then collapse the new end (10) against that mutation,
  // producing 10/10 and permanently losing 90.
  el.start = 90;
  el.end = 10;
  await el.updateComplete;

  expect(el.start).to.equal(10);
  expect(el.end).to.equal(90);
});

it("does not emit lr-change on keyup of a non-arrow key", async () => {
  const el = await timeRangeFixture(5);
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  let changeFired = false;
  el.addEventListener("lr-change", () => (changeFired = true));
  startHandle.dispatchEvent(
    new KeyboardEvent("keyup", { key: "Tab", bubbles: true })
  );
  expect(changeFired).to.be.false;
});

it("commits a pending keyboard change exactly once when its handle blurs before keyup", async () => {
  const el = await timeRangeFixture(5);
  const startHandle = el.shadowRoot!.querySelector<HTMLElement>(
    '[part="handle-start"]'
  )!;
  const endHandle = el.shadowRoot!.querySelector<HTMLElement>(
    '[part="handle-end"]'
  )!;
  const changes: Array<{ value: { start: number; end: number }; start: number; end: number }> = [];
  el.addEventListener("lr-change", (event) => {
    changes.push((event as CustomEvent<{ value: { start: number; end: number }; start: number; end: number }>).detail);
  });

  startHandle.focus();
  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(el.start).to.equal(25);

  endHandle.focus();
  expect(changes).to.deep.equal([{ value: { start: 25, end: 80 }, start: 25, end: 80 }]);

  startHandle.dispatchEvent(
    new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true })
  );
  endHandle.dispatchEvent(
    new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true })
  );
  expect(changes).to.deep.equal([{ value: { start: 25, end: 80 }, start: 25, end: 80 }]);
});

it("re-clamps start/end into a narrower domain when min/max change after mount", async () => {
  const el = await timeRangeFixture();
  // Narrowing `max` (e.g. zooming the time axis) must pull both handles
  // back inside [min, max] instead of leaving `end` (and the range fill)
  // rendered past 100%.
  el.max = 50;
  await el.updateComplete;
  expect(el.start).to.be.within(el.min, el.max);
  expect(el.end).to.be.within(el.min, el.max);
  expect(el.end).to.equal(50);
  expect(el.start).to.equal(20);

  el.min = 30;
  await el.updateComplete;
  expect(el.start).to.be.within(el.min, el.max);
  expect(el.end).to.be.within(el.min, el.max);
  expect(el.start).to.equal(30);
});

it('mirrors ArrowRight/ArrowLeft under dir="rtl" to keep the physical direction consistent with dragging', async () => {
  const el = (await fixture(
    html`<lr-time-range
      dir="rtl"
      min="0"
      max="100"
      start="20"
      end="80"
    ></lr-time-range>`
  )) as LyraTimeRange;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;

  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(el.start).to.equal(19);

  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  expect(el.start).to.equal(20);
});

it("widens the handle hit/drag area past the visible 14px dot via a transparent ::before", async () => {
  const el = await timeRangeFixture();
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  // The visible dot itself must stay 14px (unchanged design).
  expect(getComputedStyle(startHandle).width).to.equal("14px");
  // The actual hit/drag area (the ::before hit-slop) must be widened well
  // past the visible dot, closer to the ~24-28px minimum touch target size.
  const before = getComputedStyle(startHandle, "::before");
  expect(before.content).to.not.equal("none");
  expect(before.width).to.equal("28px");
  expect(before.height).to.equal("28px");
});

it("uses cursor:not-allowed (not pointer-events:none) when disabled, matching every other lr-* control", async () => {
  const el = (await fixture(
    html`<lr-time-range
      min="0"
      max="100"
      start="20"
      end="80"
      disabled
    ></lr-time-range>`
  )) as LyraTimeRange;
  const hostStyle = getComputedStyle(el);
  expect(hostStyle.pointerEvents).to.not.equal("none");
  expect(hostStyle.cursor).to.equal("not-allowed");
  expect(hostStyle.opacity).to.equal("0.5");
  // [part^='handle'] sets `cursor: grab` unconditionally, so the
  // disabled-cursor rule must be restated on the handle specifically for it
  // to actually change there too, not just on the track.
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  expect(getComputedStyle(startHandle).cursor).to.equal("not-allowed");
  let delegatedCalls = 0;
  startHandle.click = () => {
    delegatedCalls += 1;
  };
  startHandle.focus = () => {
    delegatedCalls += 1;
  };
  el.click();
  el.focus();
  expect(
    delegatedCalls,
    "fieldset disablement gates host click/focus delegation"
  ).to.equal(0);
});

it("calls super.willUpdate so a future LyraElement/mixin lifecycle hook stays wired in", async () => {
  await assertCallsBaseWillUpdate('lr-time-range', async () =>
    (await fixture(html`<lr-time-range></lr-time-range>`)) as LyraTimeRange
  );
});

it("paints the shared focus-ring tokens on the handle focus-visible outline", async () => {
  const el = await fixture<HTMLElement>(html`
    <lr-time-range data-lr-theme-scope min="0" max="100" start="20" end="80" style="--lr-focus-ring-width: 3px; --lr-focus-ring-color: rgb(1, 2, 3); --lr-focus-ring-offset: 5px"></lr-time-range>
  `);
  const control = el.shadowRoot!.querySelector<HTMLElement>('[part="handle-start"]')!;
  await focusByKeyboard(control);
  const style = getComputedStyle(control);
  expect(style.outlineWidth).to.equal('3px');
  expect(style.outlineColor).to.equal('rgb(1, 2, 3)');
  expect(style.outlineOffset).to.equal('5px');
});

it("does not poison start/end with NaN when step is 0", async () => {
  const el = (await fixture(
    html`<lr-time-range
      min="0"
      max="100"
      start="20"
      end="80"
      step="0"
    ></lr-time-range>`
  )) as LyraTimeRange;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await el.updateComplete;
  // Before the fix: Math.round(20 / 0) * 0 === NaN, and NaN then propagates
  // into `start` permanently (and cross-contaminates `end` on the next
  // drag via the sibling-clamp comparison).
  expect(Number.isNaN(el.start)).to.be.false;
  expect(el.start).to.equal(20);
});

it("ignores nonpositive and nonfinite keyboard steps without moving or emitting events", async () => {
  for (const step of [
    0,
    -5,
    Number.NaN,
    Number.NEGATIVE_INFINITY,
    Number.POSITIVE_INFINITY,
  ]) {
    const el = (await fixture(
      html`<lr-time-range
        min="0"
        max="100"
        start="20"
        end="80"
      ></lr-time-range>`
    )) as LyraTimeRange;
    el.step = step;
    await el.updateComplete;
    const startHandle = el.shadowRoot!.querySelector(
      '[part="handle-start"]'
    ) as HTMLElement;
    const events: string[] = [];
    for (const type of ["input", "lr-input", "change", "lr-change"]) {
      el.addEventListener(type, () => events.push(type));
    }

    startHandle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    startHandle.dispatchEvent(
      new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;

    expect(el.start, `step=${String(step)}`).to.equal(20);
    expect(events, `step=${String(step)}`).to.deep.equal([]);
  }
});

it("saturates finite Arrow and Page keyboard increments at either domain bound", async () => {
  for (const { key, min, start, expected } of [
    {
      key: "ArrowRight",
      min: 0,
      start: Number.MAX_VALUE / 2,
      expected: Number.MAX_VALUE,
    },
    {
      key: "PageUp",
      min: 0,
      start: Number.MAX_VALUE / 2,
      expected: Number.MAX_VALUE,
    },
    {
      key: "ArrowLeft",
      min: -Number.MAX_VALUE,
      start: -Number.MAX_VALUE / 2,
      expected: -Number.MAX_VALUE,
    },
    {
      key: "PageDown",
      min: -Number.MAX_VALUE,
      start: -Number.MAX_VALUE / 2,
      expected: -Number.MAX_VALUE,
    },
  ] as const) {
    const el = (await fixture(
      html`<lr-time-range></lr-time-range>`
    )) as LyraTimeRange;
    el.min = min;
    el.max = Number.MAX_VALUE;
    el.start = start;
    el.end = Number.MAX_VALUE;
    el.step = Number.MAX_VALUE;
    await el.updateComplete;
    const startHandle = el.shadowRoot!.querySelector(
      '[part="handle-start"]'
    ) as HTMLElement;
    const events: string[] = [];
    for (const type of ["input", "lr-input", "change", "lr-change"]) {
      el.addEventListener(type, () => events.push(type));
    }

    startHandle.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true })
    );
    await el.updateComplete;
    expect(el.start, key).to.equal(expected);
    startHandle.dispatchEvent(
      new KeyboardEvent("keyup", { key, bubbles: true })
    );

    expect(events, key).to.deep.equal([
      "input",
      "lr-input",
      "change",
      "lr-change",
    ]);
  }
});

it("rounds a non-integer step to its own decimal precision instead of accumulating float drift", async () => {
  const el = (await fixture(
    html`<lr-time-range
      min="0"
      max="100"
      start="20"
      end="80"
      step="0.1"
    ></lr-time-range>`
  )) as LyraTimeRange;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await el.updateComplete;
  expect(el.start).to.equal(20.1);
  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await el.updateComplete;
  // Before the fix, re-deriving `current + step` from the already-stepped
  // 20.1 produced 20.200000000000003 (Math.round(value / step) * step
  // accumulating IEEE-754 binary drift), not the clean 20.2.
  expect(el.start).to.equal(20.2);
});

it("anchors the step grid at `min` rather than absolute 0, matching native <input type=range>", async () => {
  const el = (await fixture(
    html`<lr-time-range min="3" max="100" start="3" step="10"></lr-time-range>`
  )) as LyraTimeRange;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await el.updateComplete;
  // Before the fix, clamp() snapped 13 (3 + step) to the nearest multiple of
  // 10 from zero (Math.round(13/10)*10 === 10), a +7 jump instead of the
  // expected one-step +10 move off an unaligned `min`.
  expect(el.start).to.equal(13);
});

it("preserves an intentionally empty formatter result instead of treating it as nullish", async () => {
  const el = (await fixture(
    html`<lr-time-range min="0" max="38" start="0" end="38"></lr-time-range>`
  )) as LyraTimeRange;
  el.valueFormatter = (_value, handle) => (handle === "start" ? "" : null);
  await el.updateComplete;

  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  const endHandle = el.shadowRoot!.querySelector(
    '[part="handle-end"]'
  ) as HTMLElement;
  expect(startHandle.hasAttribute("aria-valuetext")).to.be.true;
  expect(startHandle.getAttribute("aria-valuetext")).to.equal("");
  expect(endHandle.hasAttribute("aria-valuetext")).to.be.false;
});

it("ignores arrow-key input on a handle that keeps keyboard focus after disabled is set mid-interaction", async () => {
  const el = await timeRangeFixture(5);
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await el.updateComplete;
  expect(el.start).to.equal(25);

  el.disabled = true;
  let inputFired = false;
  let changeFired = false;
  el.addEventListener("lr-input", () => (inputFired = true));
  el.addEventListener("lr-change", () => (changeFired = true));
  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(el.start).to.equal(25);
  expect(inputFired).to.be.false;
  startHandle.dispatchEvent(
    new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true })
  );
  expect(changeFired).to.be.false;
});

it('toggles tabindex between "0" and "-1" as disabled changes, removing disabled handles from the tab order', async () => {
  const el = await timeRangeFixture();
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  const endHandle = el.shadowRoot!.querySelector(
    '[part="handle-end"]'
  ) as HTMLElement;
  expect(startHandle.getAttribute("tabindex")).to.equal("0");
  expect(endHandle.getAttribute("tabindex")).to.equal("0");

  el.disabled = true;
  await el.updateComplete;
  // aria-disabled alone does not remove an element from the tab order —
  // tabindex="-1" is the actual mechanism making a disabled handle
  // unfocusable.
  expect(startHandle.getAttribute("tabindex")).to.equal("-1");
  expect(endHandle.getAttribute("tabindex")).to.equal("-1");

  el.disabled = false;
  await el.updateComplete;
  expect(startHandle.getAttribute("tabindex")).to.equal("0");
  expect(endHandle.getAttribute("tabindex")).to.equal("0");
});

it("jumps to the reachable min/max with Home/End, capped by the sibling handle", async () => {
  const el = await timeRangeFixture();
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  const endHandle = el.shadowRoot!.querySelector(
    '[part="handle-end"]'
  ) as HTMLElement;

  // The start handle's End target is capped at the current end (80): clamp()
  // already enforces start <= end regardless of what value End aims for.
  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "End", bubbles: true })
  );
  await el.updateComplete;
  expect(el.start).to.equal(80);

  endHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Home", bubbles: true })
  );
  await el.updateComplete;
  expect(el.end).to.equal(80);
});

it("jumps to the full domain bound with Home/End when unconstrained by the sibling", async () => {
  const el = await timeRangeFixture();
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  const endHandle = el.shadowRoot!.querySelector(
    '[part="handle-end"]'
  ) as HTMLElement;

  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Home", bubbles: true })
  );
  await el.updateComplete;
  expect(el.start).to.equal(0);

  endHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "End", bubbles: true })
  );
  await el.updateComplete;
  expect(el.end).to.equal(100);
});

it("moves by a larger increment with PageUp/PageDown than a single ArrowUp/ArrowDown step", async () => {
  const el = (await fixture(
    html`<lr-time-range
      min="0"
      max="100"
      start="20"
      end="80"
      step="2"
    ></lr-time-range>`
  )) as LyraTimeRange;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;

  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "PageUp", bubbles: true })
  );
  await el.updateComplete;
  expect(el.start).to.equal(40);

  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "PageDown", bubbles: true })
  );
  await el.updateComplete;
  expect(el.start).to.equal(20);
});

it("commits lr-change on keyup of Home/End/PageUp/PageDown, mirroring arrow-key commit", async () => {
  const el = await timeRangeFixture();
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  let changeDetail: { start: number; end: number } | undefined;
  el.addEventListener(
    "lr-change",
    (e) => (changeDetail = (e as CustomEvent).detail)
  );
  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Home", bubbles: true })
  );
  startHandle.dispatchEvent(
    new KeyboardEvent("keyup", { key: "Home", bubbles: true })
  );
  expect(changeDetail!.start).to.equal(0);
});

it("keeps near-overflow domains and tiny steps finite during keyboard interaction", async () => {
  const el = (await fixture(
    html`<lr-time-range></lr-time-range>`
  )) as LyraTimeRange;
  el.min = -Number.MAX_VALUE;
  el.max = Number.MAX_VALUE;
  el.start = 0;
  el.end = Number.MAX_VALUE;
  el.step = Number.MIN_VALUE;
  await el.updateComplete;
  const start = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  start.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await el.updateComplete;

  expect(Number.isFinite(el.start)).to.be.true;
  expect(Number.isFinite(el.end)).to.be.true;
  expect(start.getAttribute("style")).to.not.contain("NaN");
  expect(start.getAttribute("style")).to.not.contain("Infinity");
});

it('keeps a step-rounded value finite by falling back to the raw candidate when candidate*factor itself overflows', async () => {
  const el = (await fixture(
    html`<lr-time-range></lr-time-range>`
  )) as LyraTimeRange;
  el.min = 0;
  el.max = Number.MAX_VALUE;
  el.start = 0;
  el.end = 9e307;
  el.step = 0.7;
  await el.updateComplete;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  // End jumps start straight to the sibling's value (9e307). Rounding that to step's own decimal
  // precision needs `candidate * factor` (factor=10 for a one-decimal-place step), which itself
  // overflows to Infinity at this magnitude -- clamp() must fall back to the raw, unrounded
  // candidate instead of letting that intermediate overflow poison the result.
  startHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "End", bubbles: true })
  );
  await el.updateComplete;
  expect(Number.isFinite(el.start)).to.be.true;
  expect(el.start).to.equal(9e307);
});

it("keeps endpoint hit geometry inside a 320px allocation", async () => {
  const el = (await fixture(html`
    <lr-time-range
      style="inline-size:320px"
      start="0"
      end="100"
    ></lr-time-range>
  `)) as LyraTimeRange;
  expect(el.scrollWidth).to.be.at.most(320);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.scrollWidth).to.be.at.most(base.clientWidth);
});

it("relays host focus and blur once per entry and exit, not when focus moves between the handles", async () => {
  const el = await timeRangeFixture();
  const handle = (part: string) => el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement;
  const seen: string[] = [];
  el.addEventListener("focus", () => seen.push("focus"));
  el.addEventListener("blur", () => seen.push("blur"));
  handle("handle-start").focus();
  handle("handle-end").focus();
  handle("handle-start").focus();
  expect(seen.join(",")).to.equal("focus");
  handle("handle-start").blur();
  expect(seen.join(",")).to.equal("focus,blur");
});

it('keeps the declared default for a blank numeric attribute instead of coercing it to 0', async () => {
  const el = await fixture(html`<lr-time-range min="" max="" start="" end="" step=""></lr-time-range>`);
  const props = el as unknown as Record<string, unknown>;
  expect(['min', 'max', 'start', 'end', 'step'].map((key) => props[key])).to.deep.equal([0, 100, 0, 100, 1]);
});

it('paints the track and selected range from public tokens', async () => {
  const el = await fixture<LyraTimeRange>(html`<lr-time-range
    min="0" max="100" start="20" end="80"
    style="--lr-time-range-track-bg: rgb(1, 2, 3); --lr-time-range-range-bg: rgb(4, 5, 6)"
  ></lr-time-range>`);
  await el.updateComplete;
  const paint = (part: string) => getComputedStyle(el.shadowRoot!.querySelector(`[part="${part}"]`)!).backgroundColor;
  expect(paint('track')).to.equal('rgb(1, 2, 3)');
  expect(paint('range')).to.equal('rgb(4, 5, 6)');
});

it("omits aria-valuetext instead of failing the render when valueFormatter throws", async () => {
  const el = (await fixture(
    html`<lr-time-range min="0" max="38" start="2" end="30"></lr-time-range>`
  )) as LyraTimeRange;
  el.valueFormatter = (value, handle) => {
    if (handle === "start") throw new Error("formatter failed");
    return `end ${value}`;
  };
  await el.updateComplete;
  const startHandle = el.shadowRoot!.querySelector('[part="handle-start"]') as HTMLElement;
  const endHandle = el.shadowRoot!.querySelector('[part="handle-end"]') as HTMLElement;
  expect(startHandle.hasAttribute("aria-valuetext")).to.be.false;
  expect(startHandle.getAttribute("aria-valuenow")).to.equal("2");
  expect(endHandle.getAttribute("aria-valuetext")).to.equal("end 30");
});

it('renders the range fill and handles without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraTimeRange;
  const writes = await recordInlineStyleWrites(async () => {
    el = (await fixture(html`<lr-time-range min="0" max="100" start="20" end="80"></lr-time-range>`)) as LyraTimeRange;
    await el.updateComplete;
    el.end = 90;
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const style = (part: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!.style;
  expect([style('range').insetInlineStart, style('range').inlineSize]).to.deep.equal(['20%', '70%']);
  expect([style('handle-start').insetInlineStart, style('handle-end').insetInlineStart]).to.deep.equal(['20%', '90%']);
});
