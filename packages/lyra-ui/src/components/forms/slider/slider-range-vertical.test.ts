import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, elementUpdated } from '@open-wc/testing';
import '../../lr-slider.js';
import type { LyraSlider } from '../../lr-slider.js';
import '../../../translations/ar/forms.js';
import { mockTrackWidth, mockTrackHeight, handles, stubPointerCapture } from '../../../../test/slider-fixtures.js';

expectStaleAttribute('lr-slider', 'show-value');

it('emits handle "value" details in single-handle mode', async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="20"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  let detail: { value: number; handle: string } | undefined;
  el.addEventListener("lr-input", (e) => (detail = (e as CustomEvent).detail));
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(detail!.handle).to.equal("value");
  expect(detail!.value).to.equal(21);
});

it("drags the nearer handle when the track itself is clicked in range mode", async () => {
  const el = (await fixture(html`
    <lr-slider
      range
      min="0"
      max="100"
      step="1"
      min-value="20"
      max-value="80"
    ></lr-slider>
  `)) as LyraSlider;
  const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
  stubPointerCapture(el);
  mockTrackWidth(el, 200);

  // x=60 of 200 -> 30%, nearer the min handle (20) than the max handle (80).
  track.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 11,
      clientX: 60,
    })
  );
  expect(el.minValue).to.equal(30);
  expect(el.maxValue).to.equal(80);
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 11, clientX: 20 })
  );
  expect(el.minValue).to.equal(10);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 11 }));

  // x=180 of 200 -> 90%, nearer the max handle.
  track.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 12,
      clientX: 180,
    })
  );
  expect(el.maxValue).to.equal(90);
  expect(el.minValue).to.equal(10);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 12 }));
});

it("keeps a range drag on its own handle and tears down cleanly on pointercancel", async () => {
  const el = (await fixture(html`
    <lr-slider
      range
      min="0"
      max="100"
      step="1"
      min-value="20"
      max-value="80"
    ></lr-slider>
  `)) as LyraSlider;
  const minThumb = el.shadowRoot!.querySelector(
    '[part~="thumb-min"]'
  ) as HTMLElement;
  stubPointerCapture(el);
  mockTrackWidth(el, 200);
  let changes = 0;
  el.addEventListener("lr-change", () => changes++);

  minThumb.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 13,
      clientX: 40,
    })
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 13, clientX: 60 })
  );
  expect(el.minValue).to.equal(30);
  expect(el.maxValue).to.equal(80);

  window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 13 }));
  expect(changes).to.equal(0);
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 13, clientX: 120 })
  );
  expect(el.minValue).to.equal(30);
});

it('mirrors range arrow keys under dir="rtl"', async () => {
  const el = (await fixture(html`
    <lr-slider
      dir="rtl"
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
  minThumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(el.minValue).to.equal(19);
  minThumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })
  );
  expect(el.minValue).to.equal(20);
});

it("passes the handle identity to valueFormatter in range mode", async () => {
  const el = (await fixture(html`
    <lr-slider
      range
      min="0"
      max="100"
      min-value="20"
      max-value="80"
      .valueFormatter=${(value: number, handle: string) => `${handle}:${value}`}
    ></lr-slider>
  `)) as LyraSlider;
  expect(
    (
      el.shadowRoot!.querySelector('[part~="thumb-min"]') as HTMLElement
    ).getAttribute("aria-valuetext")
  ).to.equal("min:20");
  expect(
    (
      el.shadowRoot!.querySelector('[part~="thumb-max"]') as HTMLElement
    ).getAttribute("aria-valuetext")
  ).to.equal("max:80");
});

// ---------------------------------------------------------------------------
it("submits two same-name entries in range mode and rejoins as a scalar when range is off", async () => {
  const form = (await fixture(html`
    <form><lr-slider name="temperature" value="70"></lr-slider></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-slider") as LyraSlider;
  expect(new FormData(form).get("temperature")).to.equal("70");

  el.range = true;
  expect(new FormData(form).getAll("temperature")).to.deep.equal(["0", "50"]);

  el.range = false;
  expect(new FormData(form).get("temperature")).to.equal("70");
});

it("positions a vertical slider along the block axis with the domain floor at the bottom", async () => {
  const el = (await fixture(html`
    <lr-slider orientation="vertical" min="0" max="100" value="25"></lr-slider>
  `)) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  const indicator = el.shadowRoot!.querySelector(
    '[part="indicator"]'
  ) as HTMLElement;
  expect(thumb.style.insetBlockEnd).to.equal("25%");
  expect(thumb.style.insetInlineStart).to.equal("");
  expect(indicator.style.blockSize).to.equal("25%");
  expect(indicator.style.insetBlockEnd).to.equal("0%");
});

it("maps a vertical drag to the block axis, upward being an increasing value", async () => {
  const el = (await fixture(html`
    <lr-slider
      orientation="vertical"
      min="0"
      max="100"
      step="1"
      value="20"
    ></lr-slider>
  `)) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  stubPointerCapture(el);
  mockTrackHeight(el, 200);

  let inputDetail: { value: number } | undefined;
  el.addEventListener(
    "lr-input",
    (e) => (inputDetail = (e as CustomEvent).detail)
  );
  thumb.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 21,
      clientY: 160,
    })
  );
  // y=50 of a 200px-tall track -> 25% down from the top -> 75% of the domain.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 21, clientY: 50 })
  );
  expect(inputDetail!.value).to.equal(75);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 21 }));
});

it('does not mirror the vertical drag axis under dir="rtl"', async () => {
  const el = (await fixture(html`
    <lr-slider
      dir="rtl"
      orientation="vertical"
      min="0"
      max="100"
      step="1"
      value="20"
    ></lr-slider>
  `)) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  stubPointerCapture(el);
  mockTrackHeight(el, 200);
  thumb.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 22,
      clientY: 160,
    })
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 22, clientY: 50 })
  );
  expect(el.valueAsNumber).to.equal(75);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 22 }));
});

it("keeps ArrowUp/ArrowDown as the primary vertical keys", async () => {
  const el = (await fixture(html`
    <lr-slider
      orientation="vertical"
      min="0"
      max="100"
      step="5"
      value="20"
    ></lr-slider>
  `)) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })
  );
  expect(el.valueAsNumber).to.equal(25);
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
  );
  expect(el.valueAsNumber).to.equal(20);
});

it("lays a vertical slider out along the block axis", async () => {
  const el = (await fixture(html`
    <lr-slider
      orientation="vertical"
      style="--lr-slider-track-length: 120px;"
    ></lr-slider>
  `)) as LyraSlider;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getBoundingClientRect().height).to.equal(120);
  expect(base.getBoundingClientRect().width).to.be.lessThan(120);
});

it("keeps a readonly slider focusable but refuses every value change", async () => {
  const el = (await fixture(html`
    <lr-slider readonly min="0" max="100" step="5" value="20"></lr-slider>
  `)) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
  stubPointerCapture(el);
  mockTrackWidth(el, 200);
  let events = 0;
  el.addEventListener("lr-input", () => events++);
  el.addEventListener("lr-change", () => events++);

  // Unlike `disabled`, a readonly slider is still reachable and announced.
  expect(thumb.getAttribute("tabindex")).to.equal("0");
  expect(thumb.getAttribute("aria-disabled")).to.equal("false");

  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  thumb.dispatchEvent(
    new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true })
  );
  track.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 31,
      clientX: 150,
    })
  );
  thumb.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 32,
      clientX: 40,
    })
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 32, clientX: 100 })
  );
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 32 }));

  expect(el.valueAsNumber).to.equal(20);
  expect(events).to.equal(0);
});

it("refuses range handle changes while readonly", async () => {
  const el = (await fixture(html`
    <lr-slider
      readonly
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
  minThumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(el.minValue).to.equal(20);
});

it("positions markers at reachable values for a non-divisible domain", async () => {
  const el = (await fixture(html`
    <lr-slider with-markers min="0" max="10" step="3"></lr-slider>
  `)) as LyraSlider;
  const positions = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="marker"]'),
  ].map((marker) => marker.style.insetInlineStart);
  expect(positions).to.deep.equal(["0%", "30%", "60%", "90%"]);
});

it("positions markers along the block axis in a vertical slider", async () => {
  const el = (await fixture(html`
    <lr-slider
      with-markers
      orientation="vertical"
      min="0"
      max="100"
      step="50"
    ></lr-slider>
  `)) as LyraSlider;
  const markers = el.shadowRoot!.querySelectorAll('[part="marker"]');
  expect(markers.length).to.equal(3);
  expect((markers[1] as HTMLElement).style.insetBlockEnd).to.equal("50%");
});

it("omits markers entirely for an unstepped or impossibly dense step grid", async () => {
  const unstepped = (await fixture(html`
    <lr-slider with-markers min="0" max="100" step="0"></lr-slider>
  `)) as LyraSlider;
  expect(
    unstepped.shadowRoot!.querySelectorAll('[part="marker"]').length
  ).to.equal(0);
  expect(
    unstepped.shadowRoot!.querySelectorAll('[part="markers"]').length
  ).to.equal(0);

  // A 1e-7 step over [0, 1] is ten million ticks -- rendering them would hang
  // the page, so the grid is dropped rather than drawn.
  const dense = (await fixture(html`
    <lr-slider with-markers min="0" max="1" step="1e-7"></lr-slider>
  `)) as LyraSlider;
  expect(dense.shadowRoot!.querySelectorAll('[part="marker"]').length).to.equal(
    0
  );
});

it("hides error chrome and removes its description when errorText is cleared", async () => {
  const el = (await fixture(
    html`<lr-slider error-text="Resolve this value"></lr-slider>`
  )) as LyraSlider;
  const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
  expect(error.hasAttribute("hidden")).to.equal(false);
  expect(handles(el)[0]!.getAttribute("aria-describedby")).to.equal(
    "slider-error"
  );

  el.errorText = "";
  await elementUpdated(el);
  expect(error.hasAttribute("hidden")).to.equal(true);
  expect(handles(el)[0]!.hasAttribute("aria-describedby")).to.equal(false);
});

// ---------------------------------------------------------------------------
it("leaves the single-handle contract unchanged when none of the new properties are set", async () => {
  const el = (await fixture(
    html`<lr-slider value="42"></lr-slider>`
  )) as LyraSlider;
  expect(el.range).to.be.false;
  expect(el.readonly).to.be.false;
  expect(el.withMarkers).to.be.false;
  expect(el.withTooltip).to.be.false;
  expect(el.tooltip).to.equal("none");
  expect(el.withValue).to.be.false;
  expect(el.orientation).to.equal("horizontal");
  expect(el.hint).to.equal("");

  expect(handles(el).length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll('[part="thumb"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll('[part="markers"]').length).to.equal(
    0
  );
  expect(el.shadowRoot!.querySelectorAll('[part~="tooltip"]').length).to.equal(
    0
  );
  expect(
    (
      el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement
    ).hasAttribute("role")
  ).to.be.false;
  expect(el.shadowRoot!.querySelector('[part="value"]') === null).to.equal(
    true
  );
});

it("keeps a range slider finite when min > max, step is 0, and the handles start outside the domain", async () => {
  const el = (await fixture(html`
    <lr-slider
      range
      min="100"
      max="0"
      step="0"
      min-value="-500"
      max-value="500"
    ></lr-slider>
  `)) as LyraSlider;
  expect(el.minValue).to.equal(0);
  expect(el.maxValue).to.equal(100);
  for (const handle of handles(el)) {
    expect(handle.style.insetInlineStart).to.match(/^-?\d+(\.\d+)?%$/);
    expect(Number.isFinite(Number(handle.getAttribute("aria-valuenow")))).to.be
      .true;
  }
  const indicator = el.shadowRoot!.querySelector(
    '[part="indicator"]'
  ) as HTMLElement;
  expect(indicator.style.inlineSize).to.equal("100%");
});

it("re-clamps both range handles into a narrowed domain", async () => {
  const el = (await fixture(html`
    <lr-slider
      range
      min="0"
      max="100"
      min-value="20"
      max-value="80"
    ></lr-slider>
  `)) as LyraSlider;
  el.max = 50;
  await elementUpdated(el);
  expect(el.minValue).to.equal(20);
  expect(el.maxValue).to.equal(50);
});

it("mirrors range mode through the upstream isRange alias", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="30"></lr-slider>`
  )) as LyraSlider;
  expect(el.isRange).to.equal(false);
  el.range = true;
  await elementUpdated(el);
  expect(el.isRange).to.equal(true);
});

it("restores range state supplied by its adopted iframe realm", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const el = (await fixture(html`
    <lr-slider
      name="window"
      range
      min="0"
      max="100"
      min-value="10"
      max-value="90"
    ></lr-slider>
  `)) as LyraSlider;

  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    const state = new frameWindow.FormData();
    state.append("window", "25");
    state.append("window", "75");
    el.formStateRestoreCallback(state, "restore");
    await elementUpdated(el);

    expect(el.minValue).to.equal(25);
    expect(el.maxValue).to.equal(75);
  } finally {
    el.remove();
    frame.remove();
  }
});

it("treats a null defaultValue or name as unset", async () => {
  const el = (await fixture(
    html`<lr-slider name="level" value="30"></lr-slider>`
  )) as LyraSlider;
  expect(el.defaultValue).to.equal(30);

  el.defaultValue = null;
  expect(
    el.hasAttribute("value"),
    "a null default drops the declarative value attribute"
  ).to.equal(false);
  await elementUpdated(el);
  expect(el.defaultValue).to.equal(0);

  el.defaultValue = "15";
  await elementUpdated(el);
  expect(el.defaultValue).to.equal(15);
  expect(el.getAttribute("value")).to.equal("15");

  el.name = null;
  await elementUpdated(el);
  expect(el.name).to.equal(null);
  expect(el.hasAttribute("name")).to.equal(false);

  el.name = "";
  await elementUpdated(el);
  expect(el.name).to.equal(null);
});

it("steps silently through the native stepUp/stepDown IDL", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" step="5" value="50"></lr-slider>`
  )) as LyraSlider;
  let events = 0;
  el.addEventListener("lr-input", () => {
    events += 1;
  });
  el.addEventListener("lr-change", () => {
    events += 1;
  });

  el.stepUp();
  await elementUpdated(el);
  expect(el.value).to.equal(55);

  el.stepDown(3);
  await elementUpdated(el);
  expect(el.value).to.equal(40);

  el.stepUp(0);
  await elementUpdated(el);
  expect(el.value).to.equal(40);

  el.stepUp(Number.NaN);
  await elementUpdated(el);
  expect(el.value).to.equal(45);

  expect(events, "the native IDL steps are event-silent").to.equal(0);

  const disabled = (await fixture(
    html`<lr-slider disabled min="0" max="100" step="5" value="50"></lr-slider>`
  )) as LyraSlider;
  disabled.stepUp();
  await elementUpdated(disabled);
  expect(disabled.value).to.equal(50);

  const unstepped = (await fixture(
    html`<lr-slider min="0" max="100" step="0" value="50"></lr-slider>`
  )) as LyraSlider;
  unstepped.stepUp();
  await elementUpdated(unstepped);
  expect(unstepped.value).to.equal(50);
});

it("steps the low handle of a range and blurs whichever thumb has focus", async () => {
  const el = (await fixture(html`
    <lr-slider
      range
      min="0"
      max="100"
      step="10"
      min-value="20"
      max-value="80"
    ></lr-slider>
  `)) as LyraSlider;
  el.stepUp();
  await elementUpdated(el);
  expect(el.minValue).to.equal(30);
  expect(el.maxValue).to.equal(80);

  el.focus();
  await elementUpdated(el);
  expect(el.shadowRoot!.activeElement != null).to.equal(true);
  el.blur();
  await elementUpdated(el);
  expect(el.shadowRoot!.activeElement === null).to.equal(true);

  // Blurring again with nothing focused falls back to the first thumb and stays a no-op.
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it("does not turn disabled focusout into user interaction after re-enabling", async function () {
  let supported = false;
  try {
    supported =
      typeof CustomStateSet === "function" &&
      document.createElement("div").matches(":state(x)") === false;
  } catch {
    supported = false;
  }
  if (!supported) this.skip();

  const el = (await fixture(
    html`<lr-slider required aria-label="Volume"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;

  el.disabled = true;
  thumb.dispatchEvent(
    new FocusEvent("focusout", { bubbles: true, composed: true })
  );
  el.disabled = false;
  await elementUpdated(el);

  expect(
    el.matches(":state(user-valid)"),
    "a disable-forced focusout leaves the control pristine"
  ).to.be.false;
});

it("saturates when a finite step overflows only after it is added to the current value", async () => {
  const el = await fixture<LyraSlider>(html` <lr-slider></lr-slider> `);
  el.min = -Number.MAX_VALUE;
  el.max = Number.MAX_VALUE;
  el.step = Number.MAX_VALUE;

  el.valueAsNumber = Number.MAX_VALUE;
  el.stepUp();
  expect(el.valueAsNumber).to.equal(Number.MAX_VALUE);

  el.valueAsNumber = -Number.MAX_VALUE;
  el.stepDown();
  expect(el.valueAsNumber).to.equal(-Number.MAX_VALUE);
});

it('formats both live range values while committing only on key release', async () => {
  const el = await fixture<LyraSlider>(html`<lr-slider range label="Hours" min-value="2" max-value="8"
    with-value value-display="formatted" value-placement="label"
    .valueFormatter=${(value: number, handle: string) => `${handle}:${value} h`}></lr-slider>`);
  const events: string[] = [];
  el.addEventListener('lr-input', () => events.push('input'));
  el.addEventListener('lr-change', () => events.push('change'));
  const thumb = el.shadowRoot!.querySelector<HTMLElement>('[part~="thumb-min"]')!;
  thumb.focus();
  thumb.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  await el.updateComplete;
  expect(events).to.deep.equal(['input']);
  expect(el.shadowRoot!.querySelector('[part="value"]')!.textContent).to.equal('min:3 h–max:8 h');
  expect(thumb.getAttribute('aria-valuetext')).to.equal('min:3 h');
  thumb.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
  expect(events).to.deep.equal(['input', 'change']);
  el.valueDisplay = 'numeric';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="value"]')!.textContent).to.equal('3–8');
});

it('preserves an authored fraction when value is bound before its domain and step', async () => {
  const el = await fixture<LyraSlider>(html`<lr-slider .value=${0.55} .min=${0} .max=${1} .step=${0.05}
    with-value value-display="formatted" .valueFormatter=${(value: number) => `${Math.round(value * 100)}%`}></lr-slider>`);
  expect(el.value).to.equal(0.55);
  expect(el.shadowRoot!.querySelector('[part~="thumb"]')!.getAttribute('aria-valuenow')).to.equal('0.55');
  expect(el.shadowRoot!.querySelector('[part="value"]')!.textContent).to.equal('55%');
  el.value = 0.5;
  el.min = 0.1;
  el.max = 3;
  el.step = 0.1;
  await el.updateComplete;
  expect(el.value).to.equal(0.5);
});

it('preserves a domain batch snapshot and controlled range endpoints without emitting changes', async () => {
  const el = await fixture<LyraSlider>(html`<lr-slider range .minValue=${0.25} .maxValue=${0.75}
    .min=${0} .max=${1} .step=${0.05}></lr-slider>`);
  expect(el.minValue).to.equal(0.25);
  expect(el.maxValue).to.equal(0.75);
  let changes = 0;
  el.addEventListener('lr-change', () => changes++);
  el.minValue = 12.5;
  el.maxValue = 17.5;
  el.min = 10;
  el.max = 20;
  el.step = 0.5;
  await el.updateComplete;
  expect(el.minValue).to.equal(12.5);
  expect(el.maxValue).to.equal(17.5);
  el.value = 18;
  await el.updateComplete;
  el.max = 5;
  el.min = 0;
  el.max = 20;
  await el.updateComplete;
  expect(el.value).to.equal(18);
  expect(changes).to.equal(0);
});

describe("retired show-value alias", () => {
  const readout = (el: LyraSlider) =>
    el.shadowRoot!.querySelector<HTMLElement>('[part="value"]');

  it("shows the readout for the canonical with-value and hides it by default", async () => {
    const shown = await fixture<LyraSlider>(html`<lr-slider value="42" with-value></lr-slider>`);
    const plain = await fixture<LyraSlider>(html`<lr-slider value="42"></lr-slider>`);
    expect(readout(shown) !== null).to.equal(true);
    expect(readout(plain) === null).to.equal(true);
  });

  it("uses only with-value in either attribute order", async () => {
    let shown: LyraSlider | undefined;
    let hidden: LyraSlider | undefined;
    let aliasLast: LyraSlider | undefined;
    shown = await fixture<LyraSlider>(
      html`<lr-slider value="42" show-value="false" with-value></lr-slider>`
    );
    hidden = await fixture<LyraSlider>(
      html`<lr-slider value="42" show-value with-value="false"></lr-slider>`
    );
    aliasLast = await fixture<LyraSlider>(
      html`<lr-slider value="42" with-value show-value="false"></lr-slider>`
    );
    expect(readout(shown!) !== null).to.equal(true);
    expect(readout(hidden!) === null).to.equal(true);
    expect(aliasLast!.withValue).to.equal(true);
    expect(readout(aliasLast!) !== null).to.equal(true);
  });
});

it('paints the track, indicator and markers from lr-prefixed tokens over the upstream aliases', async () => {
  const el = await fixture<LyraSlider>(html`<lr-slider
    with-markers
    value="50"
    style="--track-color-inactive: red; --track-color-active: red; --lr-slider-track-bg: rgb(1, 2, 3); --lr-slider-indicator-bg: rgb(4, 5, 6); --lr-slider-marker-bg: rgb(7, 8, 9)"
  ></lr-slider>`);
  await el.updateComplete;
  const paint = (part: string) => getComputedStyle(el.shadowRoot!.querySelector(`[part~="${part}"]`)!).backgroundColor;
  expect(paint('track')).to.equal('rgb(1, 2, 3)');
  expect(paint('indicator')).to.equal('rgb(4, 5, 6)');
  expect(paint('marker')).to.equal('rgb(7, 8, 9)');
});

it("keeps the numeric aria-valuetext and readout when a caller formatter throws", async () => {
  const el = (await fixture(html`
    <lr-slider min="0" max="100" value="40" with-value value-display="formatted"
      .valueFormatter=${() => { throw new Error("formatter failed"); }}></lr-slider>
  `)) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part~="thumb"]') as HTMLElement;
  expect(thumb.getAttribute("aria-valuetext")).to.equal("40");
  expect(el.shadowRoot!.querySelector('[part~="value"]')?.textContent?.trim()).to.equal("40");
  el.valueFormatter = undefined;
  el.tooltipFormatter = () => { throw new Error("formatter failed"); };
  await el.updateComplete;
  expect(thumb.getAttribute("aria-valuetext")).to.equal("40");
});

it('renders the indicator, thumb, tooltip, markers and marks without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraSlider;
  const writes = await recordInlineStyleWrites(async () => {
    el = (await fixture(html`<lr-slider with-tooltip with-markers tooltip-distance="12" min="0" max="10" step="5" value="5" .marks=${[{ value: 0, label: 'Zero' }, { value: 10 }]}></lr-slider>`)) as LyraSlider;
    await el.updateComplete;
    el.orientation = 'vertical';
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const style = (part: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]`)!.style;
  expect([style('thumb').insetBlockEnd, style('thumb').insetInlineStart]).to.deep.equal(['50%', '']);
  expect([style('indicator').insetBlockEnd, style('indicator').blockSize]).to.deep.equal(['0%', '50%']);
  expect(style('tooltip').getPropertyValue('--lr-slider-tooltip-distance')).to.equal('12');
  expect(style('marker').insetBlockEnd).to.equal('0%');
  expect(style('mark-label').insetBlockEnd).to.equal('0%');
});

it('wraps an unbroken inline readout inside a 320px control', async () => {
  const el = await fixture<LyraSlider>(html`<lr-slider style="inline-size: 320px; font: 16px monospace" value="4" with-value
    value-display="formatted" .valueFormatter=${() => 'W'.repeat(100)}></lr-slider>`);
  const readout = el.shadowRoot!.querySelector<HTMLElement>('[part="value"]')!;
  expect(readout.getBoundingClientRect().width).to.be.at.most(320);
  expect(readout.scrollWidth).to.be.at.most(readout.clientWidth);
});
