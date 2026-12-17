import { assertNativeFocusBlurPair } from '../../../../test/contracts/native-focus-blur.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, elementUpdated, oneEvent } from '@open-wc/testing';
import '../../lr-slider.js';
import type { LyraSlider } from '../../lr-slider.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../../translations/ar/forms.js';
import { mockTrackWidth, handles } from '../../../../test/slider-fixtures.js';

expectStaleAttribute('lr-slider', 'show-value');

it("does not double-jump when the pointerdown originates on the thumb itself", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="20" step="1"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.setPointerCapture = () => {};
  mockTrackWidth(el, 200);

  thumb.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 3,
      clientX: 40,
    })
  );
  // A pointerdown on the thumb itself (which bubbles up to [part~="base"])
  // must not be treated as a separate track click and jump the value out
  // from under the thumb-only pointerdown handler.
  expect(el.valueAsNumber).to.equal(20);
});

it("focuses the thumb after a track click so keyboard interaction can continue seamlessly", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="20" step="1"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
  thumb.setPointerCapture = () => {};
  mockTrackWidth(el, 200);
  track.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 4,
      clientX: 100,
    })
  );
  // Compared as a boolean rather than `expect(...).to.equal(thumb)` -- on
  // failure, chai's default assertion-message formatting walks live DOM
  // nodes (parentNode/ownerDocument/etc. all hold circular back-references),
  // which can make a *failing* comparison of two elements pathologically
  // slow in this browser test environment.
  expect(el.shadowRoot!.activeElement === thumb).to.be.true;
});

it("ignores a track click while disabled", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="20" disabled></lr-slider>`
  )) as LyraSlider;
  const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
  mockTrackWidth(el, 200);
  track.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 5,
      clientX: 150,
    })
  );
  expect(el.valueAsNumber).to.equal(20);
});

it('mirrors the drag ratio under dir="rtl", since the track is positioned with inset-inline-start', async () => {
  const el = (await fixture(
    html`<lr-slider
      dir="rtl"
      min="0"
      max="100"
      value="20"
      step="1"
    ></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.setPointerCapture = () => {};
  mockTrackWidth(el, 200);

  let inputDetail: { value: number } | undefined;
  el.addEventListener(
    "lr-input",
    (e) => (inputDetail = (e as CustomEvent).detail)
  );
  thumb.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 40,
    })
  );
  // Pointer at physical x=40 on a 200px track under RTL: raw=0.2, mirrored
  // to ratio 0.8 -> value 80 on a [0,100] domain.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 40 })
  );
  expect(inputDetail!.value).to.equal(80);
});

it("keeps live values but suppresses lr-change and tears down on pointercancel/lostpointercapture", async () => {
  for (const [index, endType] of (
    ["pointercancel", "lostpointercapture"] as const
  ).entries()) {
    const el = (await fixture(
      html`<lr-slider min="0" max="100" value="20" step="1"></lr-slider>`
    )) as LyraSlider;
    const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
    thumb.setPointerCapture = () => {};
    mockTrackWidth(el, 200);
    let inputs = 0;
    let changes = 0;
    el.addEventListener("lr-input", () => inputs++);
    el.addEventListener("lr-change", () => changes++);
    const pointerId = 50 + index;

    thumb.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, pointerId, clientX: 40 })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId, clientX: 100 })
    );
    expect(el.valueAsNumber, endType).to.equal(50);
    expect(inputs, endType).to.equal(1);

    window.dispatchEvent(new PointerEvent(endType, { pointerId }));
    expect(changes, endType).to.equal(0);
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId, clientX: 180 })
    );
    expect(inputs, endType).to.equal(1);
    expect(el.valueAsNumber, endType).to.equal(50);
  }
});

it("removes the window pointermove/pointerup listeners on disconnect so a detached drag cannot leak", async () => {
  const el = (await fixture(
    html`<lr-slider value="20" step="1"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.setPointerCapture = () => {};

  thumb.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 40,
    })
  );
  const before = el.valueAsNumber;
  el.remove();

  let inputFired = false;
  el.addEventListener("lr-input", () => (inputFired = true));
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 180 })
  );
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
  expect(inputFired).to.be.false;
  expect(el.valueAsNumber).to.equal(before);
});

it("tolerates releasePointerCapture throwing while aborting a drag on disconnect", async () => {
  // A real UA can already have released capture on its own (element removed,
  // gesture interrupted) by the time abortActiveDrags() gets to call
  // releasePointerCapture() itself -- that call is documented (see the
  // catch's own comment in the source) as allowed to throw, and must not
  // prevent the rest of teardown from completing.
  const el = (await fixture(
    html`<lr-slider value="20" step="1"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.setPointerCapture = () => {};
  thumb.hasPointerCapture = () => true;
  thumb.releasePointerCapture = () => {
    throw new DOMException("already released", "InvalidStateError");
  };

  thumb.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 40,
    })
  );
  expect(() => el.remove()).to.not.throw();

  // Teardown still completed: a stray pointermove for the aborted gesture's
  // id no longer moves the (now-detached) value.
  const before = el.valueAsNumber;
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 180 })
  );
  expect(el.valueAsNumber).to.equal(before);
});

it("stops an in-progress drag without mutating value once disabled mid-drag", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="20" step="1"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.setPointerCapture = () => {};
  mockTrackWidth(el, 200);

  thumb.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 40,
    })
  );
  el.disabled = true;

  let inputFired = false;
  let changeFired = false;
  el.addEventListener("lr-input", () => (inputFired = true));
  el.addEventListener("lr-change", () => (changeFired = true));
  const before = el.valueAsNumber;
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 100 })
  );
  expect(inputFired).to.be.false;
  expect(el.valueAsNumber).to.equal(before);

  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
  expect(changeFired).to.be.false;
});

it("ignores click and keydown activation while disabled, and is not focusable", async () => {
  const el = (await fixture(
    html`<lr-slider value="20" disabled></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  expect(thumb.getAttribute("tabindex")).to.equal("-1");
  expect(thumb.getAttribute("aria-disabled")).to.equal("true");

  let fired = false;
  el.addEventListener("lr-input", () => (fired = true));
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(fired).to.be.false;
  expect(el.valueAsNumber).to.equal(20);
});

it("forwards host focus()/blur() to the internal thumb control", async () => {
  const el = (await fixture(html`<lr-slider></lr-slider>`)) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  el.focus();
  expect(el.shadowRoot!.activeElement === thumb).to.be.true;
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it("keeps public focus, blur, click, and step methods safe before first connection", async () => {
  const el = document.createElement("lr-slider") as LyraSlider;
  expect(() => {
    el.focus();
    el.blur();
    el.click();
    el.stepUp();
    el.stepDown();
  }).to.not.throw();
  expect(el.shadowRoot === null).to.equal(true);
});

it("blurs the active range thumb and relays exactly one native pair, never lr-focus/lr-blur", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div><lr-slider range min-value="20" max-value="80"></lr-slider></div>
  `);
  const el = wrapper.querySelector("lr-slider") as LyraSlider;
  const maxThumb = el.shadowRoot!.querySelector(
    '[part~="thumb-max"]'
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

  maxThumb.focus();
  expect(el.shadowRoot!.activeElement === maxThumb).to.be.true;
  el.blur();

  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  assertNativeFocusBlurPair(el, nativeEvents, aliases);
});

it("forwards host click() to the internal thumb control", async () => {
  const el = (await fixture(html`<lr-slider></lr-slider>`)) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  let clicked = false;
  thumb.addEventListener("click", () => (clicked = true));
  el.click();
  expect(clicked).to.be.true;
});

it("re-clamps value into a narrower domain when min/max change after mount", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="80"></lr-slider>`
  )) as LyraSlider;
  el.max = 50;
  await elementUpdated(el);
  expect(el.valueAsNumber).to.equal(50);
  expect(el.value).to.equal(50);
});

it("rounds a non-integer step to its own decimal precision instead of accumulating float drift", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="1" value="0.2" step="0.1"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(el.valueAsNumber).to.equal(0.3);
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(el.valueAsNumber).to.equal(0.4);
});

it("does not poison value with NaN when step is 0", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="20" step="0"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(Number.isNaN(el.valueAsNumber)).to.be.false;
  expect(el.valueAsNumber).to.equal(21);
});

it('restores one-unit stepping and form submission when the fractional step is removed', async () => {
  const form = await fixture<HTMLFormElement>(html`<form>
    <lr-slider name="allocation" value="20" step="0.25"></lr-slider>
  </form>`);
  const el = form.querySelector<LyraSlider>('lr-slider')!;
  expect(el.step).to.equal(0.25);
  el.stepUp();
  expect(new FormData(form).get('allocation')).to.equal('20.25');
  el.removeAttribute('step');
  await elementUpdated(el);
  expect(el.step).to.equal(1);
  expect(new FormData(form).get('allocation')).to.equal('20');
  el.stepUp();
  expect(new FormData(form).get('allocation')).to.equal('21');
});

it('does not poison the submitted value with the literal string "NaN" when valueAsNumber is written NaN', async () => {
  const form = (await fixture(html`
    <form>
      <lr-slider name="temperature" min="0" max="100" value="20"></lr-slider>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-slider") as LyraSlider;
  el.valueAsNumber = NaN;
  await elementUpdated(el);
  // Before the fix, clampValue(NaN) propagated NaN straight through
  // Math.max/Math.min, so `value` became the literal string "NaN" and stayed
  // that way, including in FormData.
  expect(el.value).to.not.equal("NaN");
  expect(Number.isFinite(el.valueAsNumber)).to.be.true;
  expect(new FormData(form).get("temperature")).to.not.equal("NaN");
});

it("resyncs a post-mount non-numeric value string instead of submitting it as-is", async () => {
  const form = (await fixture(html`
    <form><lr-slider name="temperature" min="0" max="100"></lr-slider></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-slider") as LyraSlider;
  el.value = "not-a-number";
  await elementUpdated(el);
  // Invalid compatibility string writes must not leak into the numeric IDL or submitted value.
  expect(el.value).to.not.equal("not-a-number");
  expect(Number.isFinite(Number(el.value))).to.be.true;
  expect(new FormData(form).get("temperature")).to.not.equal("not-a-number");
});

it('uses one snap-then-final-clamp path for assignments, keyboard events, and later bounds', async () => {
  const form = (await fixture(html`
    <form>
      <lr-slider name="temperature" min="0" max="1" step="0.7" value="0"></lr-slider>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-slider') as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;

  el.valueAsNumber = 1.1;
  await elementUpdated(el);
  expect(el.valueAsNumber).to.equal(1);
  expect(new FormData(form).get('temperature')).to.equal('1');

  el.valueAsNumber = 0.7;
  await elementUpdated(el);
  const input = oneEvent(el, 'lr-input');
  thumb.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect((await input as CustomEvent<{ value: number }>).detail.value).to.equal(1);
  expect(el.valueAsNumber).to.equal(1);

  const change = oneEvent(el, 'lr-change');
  thumb.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
  expect((await change as CustomEvent<{ value: number }>).detail.value).to.equal(1);

  el.max = 1.2;
  await elementUpdated(el);
  el.valueAsNumber = 1.1;
  await elementUpdated(el);
  expect(el.valueAsNumber).to.equal(1.2);
  el.max = 1;
  await elementUpdated(el);
  expect(el.valueAsNumber).to.equal(1);
});

it('preserves the fractional low-end anchor through direct and keyboard slider updates', async () => {
  const form = (await fixture(html`
    <form>
      <lr-slider name="temperature" .min=${0.5} .max=${10} .step=${1} .valueAsNumber=${1.5}></lr-slider>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-slider') as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;

  expect(el.valueAsNumber).to.equal(1.5);
  expect(new FormData(form).get('temperature')).to.equal('1.5');
  expect(thumb.getAttribute('aria-valuenow')).to.equal('1.5');

  const input = oneEvent(el, 'lr-input');
  thumb.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect((await input as CustomEvent<{ value: number }>).detail.value).to.equal(2.5);
  expect(el.valueAsNumber).to.equal(2.5);
  expect(new FormData(form).get('temperature')).to.equal('2.5');

  el.min = 0.07;
  el.max = 1;
  el.step = 0.1;
  el.valueAsNumber = 0.17;
  await elementUpdated(el);
  expect(el.valueAsNumber).to.equal(0.17);
  expect(thumb.getAttribute('aria-valuenow')).to.equal('0.17');
});

it("rounds exponential step values without collapsing them to zero", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="1" value="0" step="1e-7"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(el.valueAsNumber).to.equal(0.0000001);
  expect(el.value).to.equal(1e-7);
});

it("retains a huge finite value when a tiny step grid cannot be represented", async () => {
  // A 5e-15 grid cannot be represented reliably across this 1e300 domain.
  // The finite value must remain usable rather than becoming Infinity or NaN.
  const form = (await fixture(html`
    <form>
      <lr-slider name="huge" min="0" max="1e300" step="5e-15"></lr-slider>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-slider") as LyraSlider;
  el.valueAsNumber = 5e293;
  await elementUpdated(el);
  expect(Number.isFinite(el.valueAsNumber)).to.be.true;
  expect(el.valueAsNumber).to.be.closeTo(5e293, 1e280);
  const submitted = new FormData(form).get("huge") as string;
  expect(submitted).to.not.equal("Infinity");
  expect(submitted).to.not.equal("NaN");
  expect(Number.isFinite(Number(submitted))).to.be.true;
});

it("marks a blocked native submission attempt as interaction, but never a bare checkValidity() call", async function () {
  let supported = false;
  try {
    supported =
      typeof CustomStateSet === "function" &&
      document.createElement("div").matches(":state(x)") === false;
  } catch {
    supported = false;
  }
  if (!supported) this.skip();

  const form = (await fixture(html`
    <form><lr-slider name="gain"></lr-slider></form>
  `)) as HTMLFormElement;
  // Defensive only: a truly invalid slider never reaches the `submit` event at all -- the
  // platform's interactive validation aborts submission before it is dispatched.
  form.addEventListener("submit", (event) => event.preventDefault());
  const el = form.querySelector("lr-slider") as LyraSlider;
  await elementUpdated(el);
  // A slider always has a numeric value, so `required` alone never makes it invalid --
  // `setCustomValidity()` is the one channel that does, exactly like the reset test above.
  el.setCustomValidity("Rejected by server.");
  await elementUpdated(el);

  expect(el.checkValidity(), "checkValidity() itself").to.be.false;
  expect(
    el.matches(":state(user-invalid)"),
    "a silent checkValidity() must not mark interaction, however invalid the slider already is"
  ).to.be.false;

  form.requestSubmit();
  await elementUpdated(el);
  expect(
    el.matches(":state(user-invalid)"),
    "a blocked submission attempt counts as interaction, even though it never calls reportValidity()"
  ).to.be.true;
});

it("widens the thumb hit/drag area past the visible dot via a transparent ::before", async () => {
  const el = (await fixture(
    html`<lr-slider value="20"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  expect(parseFloat(getComputedStyle(thumb).width)).to.be.closeTo(14.4, 0.1);
  const before = getComputedStyle(thumb, "::before");
  expect(before.content).to.not.equal("none");
  expect(before.width).to.equal("28px");
  expect(before.height).to.equal("28px");
});

it("keeps every range handle above the 24px WCAG 2.5.8 target floor, in both orientations", async () => {
  for (const orientation of ["horizontal", "vertical"] as const) {
    const el = (await fixture(html`
      <lr-slider
        range
        orientation=${orientation}
        min-value="20"
        max-value="80"
      ></lr-slider>
    `)) as LyraSlider;
    expect(handles(el).length, orientation).to.equal(2);
    for (const handle of handles(el)) {
      const hitArea = getComputedStyle(handle, "::before");
      expect(Number.parseFloat(hitArea.width), orientation).to.be.at.least(24);
      expect(Number.parseFloat(hitArea.height), orientation).to.be.at.least(24);
    }
  }
});

it("paints the shared focus-ring tokens on the thumb focus-visible outline", async () => {
  const el = await fixture<HTMLElement>(html`
    <lr-slider data-lr-theme-scope min="0" max="10" value="5" style="--lr-focus-ring-width: 3px; --lr-focus-ring-color: rgb(1, 2, 3); --lr-focus-ring-offset: 5px"></lr-slider>
  `);
  const control = el.shadowRoot!.querySelector<HTMLElement>('[part~="thumb"]')!;
  await focusByKeyboard(control);
  const style = getComputedStyle(control);
  expect(style.outlineWidth).to.equal('3px');
  expect(style.outlineColor).to.equal('rgb(1, 2, 3)');
  expect(style.outlineOffset).to.equal('5px');
});

it("keeps the full domain reachable because a crossing handle pushes its sibling", async () => {
  const el = (await fixture(html`
    <lr-slider
      range
      min="0"
      max="100"
      min-value="20"
      max-value="80"
    ></lr-slider>
  `)) as LyraSlider;
  const minThumb = el.shadowRoot!.querySelector(
    '[part~="thumb-min"]'
  ) as HTMLElement;
  const maxThumb = el.shadowRoot!.querySelector(
    '[part~="thumb-max"]'
  ) as HTMLElement;

  expect(minThumb.getAttribute("aria-valuenow")).to.equal("20");
  expect(minThumb.getAttribute("aria-valuemin")).to.equal("0");
  expect(minThumb.getAttribute("aria-valuemax")).to.equal("100");
  expect(maxThumb.getAttribute("aria-valuenow")).to.equal("80");
  expect(maxThumb.getAttribute("aria-valuemin")).to.equal("0");
  expect(maxThumb.getAttribute("aria-valuemax")).to.equal("100");
  expect(minThumb.getAttribute("aria-valuetext")).to.equal("20");
  expect(maxThumb.getAttribute("aria-valuetext")).to.equal("80");
});

it("resolves both range handle names through the strings override", async () => {
  const el = (await fixture(html`
    <lr-slider
      range
      .strings=${{ rangeStart: "Début", rangeEnd: "Fin" }}
    ></lr-slider>
  `)) as LyraSlider;
  expect(
    (
      el.shadowRoot!.querySelector('[part~="thumb-min"]') as HTMLElement
    ).getAttribute("aria-label")
  ).to.equal("Début");
  expect(
    (
      el.shadowRoot!.querySelector('[part~="thumb-max"]') as HTMLElement
    ).getAttribute("aria-label")
  ).to.equal("Fin");
});

it("clamps the fixed 0/50 range defaults into a narrower domain", async () => {
  const el = (await fixture(
    html`<lr-slider range min="10" max="30"></lr-slider>`
  )) as LyraSlider;
  expect(el.minValue).to.equal(10);
  expect(el.maxValue).to.equal(30);
});

it("pushes the sibling when keyboard movement crosses it", async () => {
  const el = (await fixture(html`
    <lr-slider
      range
      min="0"
      max="100"
      step="10"
      min-value="40"
      max-value="60"
    ></lr-slider>
  `)) as LyraSlider;
  const minThumb = el.shadowRoot!.querySelector(
    '[part~="thumb-min"]'
  ) as HTMLElement;

  minThumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  minThumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(el.minValue).to.equal(60);
  // Crossing pushes the upper handle so the active thumb remains under the user's key gesture.
  minThumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(el.minValue).to.equal(70);
  expect(el.maxValue).to.equal(70);

  await elementUpdated(el);
  const indicator = el.shadowRoot!.querySelector(
    '[part="indicator"]'
  ) as HTMLElement;
  expect(indicator.style.inlineSize).to.equal("0%");

  // Both handles can still travel away from the meeting point.
  minThumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  expect(el.minValue).to.equal(60);
  expect(el.maxValue).to.equal(70);
});

it("pulls the sibling handle along instead of crossing when a value is assigned past it", async () => {
  const el = (await fixture(html`
    <lr-slider
      range
      min="0"
      max="100"
      min-value="20"
      max-value="80"
    ></lr-slider>
  `)) as LyraSlider;
  el.minValue = 95;
  expect(el.minValue).to.equal(95);
  expect(el.maxValue).to.equal(95);

  el.maxValue = 10;
  expect(el.minValue).to.equal(10);
  expect(el.maxValue).to.equal(10);
});

it("steps each range handle independently with Arrow/Page/Home/End keys", async () => {
  const el = (await fixture(html`
    <lr-slider
      range
      min="0"
      max="100"
      step="2"
      min-value="20"
      max-value="80"
    ></lr-slider>
  `)) as LyraSlider;
  const minThumb = el.shadowRoot!.querySelector(
    '[part~="thumb-min"]'
  ) as HTMLElement;
  const maxThumb = el.shadowRoot!.querySelector(
    '[part~="thumb-max"]'
  ) as HTMLElement;

  minThumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(el.minValue).to.equal(22);
  expect(el.maxValue).to.equal(80);

  maxThumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "PageDown", bubbles: true })
  );
  expect(el.maxValue).to.equal(60);
  expect(el.minValue).to.equal(22);

  // Home/End use the full domain and push the sibling when they cross it.
  maxThumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Home", bubbles: true })
  );
  expect(el.minValue).to.equal(0);
  expect(el.maxValue).to.equal(0);
  maxThumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "End", bubbles: true })
  );
  expect(el.maxValue).to.equal(100);
  minThumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Home", bubbles: true })
  );
  expect(el.minValue).to.equal(0);
});

it("emits lr-input/lr-change carrying both handle values and which handle moved", async () => {
  const el = (await fixture(html`
    <lr-slider
      range
      min="0"
      max="100"
      step="5"
      min-value="20"
      max-value="80"
    ></lr-slider>
  `)) as LyraSlider;
  const maxThumb = el.shadowRoot!.querySelector(
    '[part~="thumb-max"]'
  ) as HTMLElement;

  let inputDetail:
    | { value: number; minValue: number; maxValue: number; handle: string }
    | undefined;
  el.addEventListener(
    "lr-input",
    (e) => (inputDetail = (e as CustomEvent).detail)
  );
  let changeDetail: typeof inputDetail;
  el.addEventListener(
    "lr-change",
    (e) => (changeDetail = (e as CustomEvent).detail)
  );

  maxThumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  expect(inputDetail!.handle).to.equal("max");
  expect(inputDetail!.value).to.equal(75);
  expect(inputDetail!.minValue).to.equal(20);
  expect(inputDetail!.maxValue).to.equal(75);

  maxThumb.dispatchEvent(
    new KeyboardEvent("keyup", { key: "ArrowLeft", bubbles: true })
  );
  expect(changeDetail!.handle).to.equal("max");
  expect(changeDetail!.maxValue).to.equal(75);
});
