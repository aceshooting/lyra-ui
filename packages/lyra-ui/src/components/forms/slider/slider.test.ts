import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { aTimeout, fixture, expect, html, elementUpdated } from '@open-wc/testing';
import '../../lr-slider.js';
import type { LyraSlider } from '../../lr-slider.js';
import '../../../translations/ar/forms.js';
import { mockTrackWidth, mockTrackHeight, stubPointerCapture } from '../../../../test/slider-fixtures.js';

expectStaleAttribute('lr-slider', 'show-value');

it("themes the row gap through a component-scoped hook", async () => {
  const el = (await fixture(html`
    <lr-slider aria-label="Volume" style="--lr-slider-gap: 13px"></lr-slider>
  `)) as LyraSlider;
  expect(getComputedStyle(el).columnGap).to.equal("13px");
  expect(getComputedStyle(el).rowGap).to.equal("13px");
});

it("defaults min=0, max=100, step=1, and starts at zero", async () => {
  const el = (await fixture(html`<lr-slider></lr-slider>`)) as LyraSlider;
  expect(el.min).to.equal(0);
  expect(el.max).to.equal(100);
  expect(el.step).to.equal(1);
  expect(el.value).to.equal(0);
  expect(el.valueAsNumber).to.equal(0);
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  expect(thumb.getAttribute("role")).to.equal("slider");
  expect(thumb.getAttribute("aria-valuemin")).to.equal("0");
  expect(thumb.getAttribute("aria-valuemax")).to.equal("100");
  expect(thumb.getAttribute("aria-valuenow")).to.equal("0");
});

it("keeps extreme finite domains and tiny steps finite instead of overflowing rounding math", async () => {
  const el = (await fixture(html`<lr-slider></lr-slider>`)) as LyraSlider;
  el.min = -Number.MAX_VALUE;
  el.max = Number.MAX_VALUE;
  el.step = Number.MIN_VALUE;
  el.valueAsNumber = 0;
  await el.updateComplete;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await el.updateComplete;

  expect(Number.isFinite(el.valueAsNumber)).to.be.true;
  expect(thumb.getAttribute("style")).to.not.contain("NaN");
  expect(thumb.getAttribute("style")).to.not.contain("Infinity");
});

it("keeps the zero default finite and pointer-maps the full finite number range", async () => {
  const defaulted = (await fixture(html`
    <lr-slider
      min=${-Number.MAX_VALUE}
      max=${Number.MAX_VALUE}
      step="0"
    ></lr-slider>
  `)) as LyraSlider;
  expect(defaulted.valueAsNumber).to.equal(0);

  const dragged = (await fixture(html`
    <lr-slider
      min=${-Number.MAX_VALUE}
      max=${Number.MAX_VALUE}
      step="0"
      value=${-Number.MAX_VALUE}
    ></lr-slider>
  `)) as LyraSlider;
  const thumb = dragged.shadowRoot!.querySelector(
    '[part="thumb"]'
  ) as HTMLElement;
  thumb.setPointerCapture = () => {};
  mockTrackWidth(dragged, 200);
  thumb.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 70,
      clientX: 0,
    })
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 70, clientX: 100 })
  );
  expect(dragged.valueAsNumber).to.equal(0);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 70 }));
});

it("honors a declared numeric value attribute instead of the zero default", async () => {
  const el = (await fixture(
    html`<lr-slider value="70"></lr-slider>`
  )) as LyraSlider;
  expect(el.value).to.equal(70);
  expect(el.valueAsNumber).to.equal(70);
});

it("keeps numeric value and valueAsNumber in sync while accepting compatible string writes", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="1" step="0.1"></lr-slider>`
  )) as LyraSlider;
  el.valueAsNumber = 0.7;
  await elementUpdated(el);
  expect(el.value).to.equal(0.7);

  el.value = "0.3";
  await elementUpdated(el);
  expect(el.valueAsNumber).to.equal(0.3);
});

it('omits the value readout from a plain HTML with-value="false" content attribute too, not just the .withValue property binding', async () => {
  // Regression guard for trueDefaultBooleanConverter: Lit's default presence-based `type:
  // Boolean` converter can never be turned back off from a plain-HTML attribute once the
  // property's own default is `true` -- a bare with-value="false" string would otherwise still
  // parse as truthy (only presence matters to the default converter).
  const el = (await fixture(
    html`<lr-slider value="42" with-value="false"></lr-slider>`
  )) as LyraSlider;
  expect(el.withValue).to.be.false;
  expect(el.shadowRoot!.querySelector('[part="value"]') === null).to.equal(
    true
  );

  // Removing the attribute (never setting it at all) restores the false default, the other half of
  // the same converter's contract.
  const defaulted = (await fixture(
    html`<lr-slider value="42"></lr-slider>`
  )) as LyraSlider;
  expect(defaulted.withValue).to.be.false;
});

it("moves by one step on ArrowRight/ArrowUp and emits lr-input on keydown, lr-change on keyup", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="20" step="5"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;

  const sequence: Array<{ type: string; event: Event }> = [];
  for (const type of ["input", "lr-input", "change", "lr-change"]) {
    el.addEventListener(type, (event) => sequence.push({ type, event }));
  }

  let inputDetail: { value: number } | undefined;
  el.addEventListener(
    "lr-input",
    (e) => (inputDetail = (e as CustomEvent).detail)
  );
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(inputDetail!.value).to.equal(25);
  expect(el.valueAsNumber).to.equal(25);

  let changeDetail: { value: number } | undefined;
  el.addEventListener(
    "lr-change",
    (e) => (changeDetail = (e as CustomEvent).detail)
  );
  thumb.dispatchEvent(
    new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true })
  );
  expect(changeDetail!.value).to.equal(25);
  expect(sequence.map(({ type }) => type)).to.deep.equal([
    "input",
    "lr-input",
    "change",
    "lr-change",
  ]);
  const [nativeInput, aliasInput, nativeChange] = sequence;
  if (!nativeInput || !aliasInput || !nativeChange) {
    throw new Error("The slider event sequence was incomplete.");
  }
  expect(nativeInput.event instanceof InputEvent).to.be.true;
  expect(nativeChange.event.constructor === Event).to.be.true;
  expect(nativeInput.event.target === el && nativeChange.event.target === el).to
    .be.true;
  expect(aliasInput.event instanceof CustomEvent).to.be.true;
  expect((aliasInput.event as CustomEvent).detail.handle).to.equal("value");
});

it("moves by one step on ArrowLeft/ArrowDown", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="20" step="5"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  expect(el.valueAsNumber).to.equal(15);
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
  );
  expect(el.valueAsNumber).to.equal(10);
});

it('retires a pending keyboard edit when the form resets and commits the next edit normally', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-slider name="volume" min="0" max="10" value="3"></lr-slider></form>
  `);
  const slider = form.querySelector<LyraSlider>('lr-slider')!;
  const thumb = slider.shadowRoot!.querySelector<HTMLElement>('[part="thumb"]')!;
  const inputs: number[] = [];
  const changes: number[] = [];
  let nativeChanges = 0;
  slider.addEventListener('lr-input', (event) => inputs.push(event.detail.value));
  slider.addEventListener('lr-change', (event) => changes.push(event.detail.value));
  slider.addEventListener('change', () => { nativeChanges++; });

  thumb.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(inputs).to.deep.equal([4]);
  form.reset();
  expect(slider.value).to.equal(3);
  expect(new FormData(form).get('volume')).to.equal('3');
  thumb.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
  expect(changes).to.deep.equal([]);
  expect(nativeChanges).to.equal(0);

  thumb.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(changes).to.deep.equal([]);
  thumb.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
  expect(inputs).to.deep.equal([4, 4]);
  expect(changes).to.deep.equal([4]);
  expect(nativeChanges).to.equal(1);
});

it("does not emit input or change when a keyboard step is clamped to the current value", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="100" step="5"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  let inputCount = 0;
  let changeCount = 0;
  el.addEventListener("lr-input", () => inputCount++);
  el.addEventListener("lr-change", () => changeCount++);

  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  thumb.dispatchEvent(
    new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true })
  );

  expect(inputCount).to.equal(0);
  expect(changeCount).to.equal(0);
  expect(el.value).to.equal(100);
});

it("jumps to min/max with Home/End", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="20"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "End", bubbles: true })
  );
  expect(el.valueAsNumber).to.equal(100);
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Home", bubbles: true })
  );
  expect(el.valueAsNumber).to.equal(0);
});

it("moves by a larger increment with PageUp/PageDown than a single ArrowUp/ArrowDown step", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="20" step="2"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "PageUp", bubbles: true })
  );
  expect(el.valueAsNumber).to.equal(40);
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "PageDown", bubbles: true })
  );
  expect(el.valueAsNumber).to.equal(20);
});

it("does not emit lr-change on keyup of a non-slider key", async () => {
  const el = (await fixture(
    html`<lr-slider value="20"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  let changeFired = false;
  el.addEventListener("lr-change", () => (changeFired = true));
  thumb.dispatchEvent(
    new KeyboardEvent("keyup", { key: "Tab", bubbles: true })
  );
  expect(changeFired).to.be.false;
});

it('mirrors ArrowRight/ArrowLeft under dir="rtl", matching lr-time-range/lr-multi-split', async () => {
  const el = (await fixture(
    html`<lr-slider dir="rtl" min="0" max="100" value="20"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  expect(el.valueAsNumber).to.equal(19);
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  expect(el.valueAsNumber).to.equal(20);
});

it('does not swap ArrowUp/ArrowDown under dir="rtl" (direction only affects the horizontal inline axis)', async () => {
  const el = (await fixture(
    html`<lr-slider dir="rtl" min="0" max="100" value="20"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })
  );
  expect(el.valueAsNumber).to.equal(21);
});

it("drags the thumb with pointer events and emits lr-input then lr-change on release", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="20" step="1"></lr-slider>`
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
  // Midpoint of a 200px-wide track -> ratio 0.5 -> value 50 on a [0,100] domain.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 100 })
  );
  expect(inputDetail!.value).to.equal(50);
  expect(el.valueAsNumber).to.equal(50);

  let changeDetail: { value: number } | undefined;
  el.addEventListener(
    "lr-change",
    (e) => (changeDetail = (e as CustomEvent).detail)
  );
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
  expect(changeDetail!.value).to.equal(50);
});

it("moves owned focus between the scalar thumb and range handles when range mode changes", async () => {
  const el = (await fixture(
    html`<lr-slider
      min="0"
      max="100"
      value="30"
      min-value="20"
      max-value="80"
    ></lr-slider>`
  )) as LyraSlider;
  const scalar = el.shadowRoot!.querySelector<HTMLElement>('[part~="thumb"]')!;
  scalar.focus();

  el.range = true;
  await el.updateComplete;
  await aTimeout(0);
  const minThumb = el.shadowRoot!.querySelector<HTMLElement>(
    '[part~="thumb-min"]'
  )!;
  const maxThumb = el.shadowRoot!.querySelector<HTMLElement>(
    '[part~="thumb-max"]'
  )!;
  expect(el.shadowRoot!.activeElement === minThumb).to.equal(true);

  maxThumb.focus();
  el.range = false;
  await el.updateComplete;
  await aTimeout(0);
  const restoredScalar =
    el.shadowRoot!.querySelector<HTMLElement>('[part~="thumb"]')!;
  expect(el.shadowRoot!.activeElement === restoredScalar).to.equal(true);
});

it("does not move external focus when range mode changes", async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <button id="outside-slider-mode">Outside</button>
      <lr-slider></lr-slider>
    </div>
  `);
  const el = wrapper.querySelector("lr-slider") as LyraSlider;
  const outside = wrapper.querySelector<HTMLButtonElement>(
    "#outside-slider-mode"
  )!;
  outside.focus();

  el.range = true;
  await el.updateComplete;
  await aTimeout(0);
  expect(el.ownerDocument.activeElement?.id).to.equal("outside-slider-mode");

  el.range = false;
  await el.updateComplete;
  await aTimeout(0);
  expect(el.ownerDocument.activeElement?.id).to.equal("outside-slider-mode");
});

it("aborts pointer capture and window drag listeners when range mode replaces the active handle", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="20" step="1"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector<HTMLElement>('[part~="thumb"]')!;
  let releases = 0;
  thumb.setPointerCapture = () => {};
  thumb.hasPointerCapture = () => true;
  thumb.releasePointerCapture = () => {
    releases++;
  };
  mockTrackWidth(el, 200);
  let inputs = 0;
  let changes = 0;
  el.addEventListener("lr-input", () => inputs++);
  el.addEventListener("lr-change", () => changes++);

  thumb.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 144,
      clientX: 40,
    })
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 144, clientX: 100 })
  );
  expect(inputs).to.equal(1);
  el.range = true;
  await el.updateComplete;

  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 144, clientX: 180 })
  );
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 144 }));
  expect(releases).to.equal(1);
  expect(
    inputs,
    "the retired scalar drag cannot mutate either range handle"
  ).to.equal(1);
  expect(
    changes,
    "a structural mode change does not commit the aborted gesture"
  ).to.equal(0);
});

it("keeps an adopted iframe drag on its owner window and releases that window on readoption", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="20" step="1"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.setPointerCapture = () => {};
  mockTrackWidth(el, 200);

  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    thumb.dispatchEvent(
      new frameWindow.PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 82,
        clientX: 40,
      })
    );
    frameWindow.dispatchEvent(
      new frameWindow.PointerEvent("pointermove", {
        pointerId: 82,
        clientX: 100,
      })
    );
    expect(el.valueAsNumber).to.equal(50);

    document.body.append(document.adoptNode(el));
    await el.updateComplete;
    const adoptedValue = el.valueAsNumber;
    frameWindow.dispatchEvent(
      new frameWindow.PointerEvent("pointermove", {
        pointerId: 82,
        clientX: 180,
      })
    );
    expect(
      el.valueAsNumber,
      "the retired iframe listener must be gone"
    ).to.equal(adoptedValue);
  } finally {
    el.remove();
    frame.remove();
  }
});

it("does not arm a drag while disconnected in an ownerless document", async () => {
  const inertDocument = document.implementation.createHTMLDocument("ownerless");
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="20" step="1"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  thumb.setPointerCapture = () => {};
  mockTrackWidth(el, 200);

  try {
    el.remove();
    inertDocument.adoptNode(el);
    thumb.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 86,
        clientX: 40,
      })
    );

    document.body.append(document.adoptNode(el));
    await el.updateComplete;
    thumb.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 87,
        clientX: 40,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 87, clientX: 100 })
    );
    expect(el.valueAsNumber).to.equal(50);
    window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 87 }));
  } finally {
    el.remove();
  }
});

it("ignores a detached track gesture after its rendered base becomes stale", async () => {
  const el = await fixture<LyraSlider>(html`
    <lr-slider min="0" max="100" value="20"></lr-slider>
  `);
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const thumb = el.shadowRoot!.querySelector('[part~="thumb"]') as HTMLElement;
  let captures = 0;
  thumb.setPointerCapture = () => {
    captures += 1;
  };
  mockTrackWidth(el, 200);
  el.remove();

  base.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 860,
      clientX: 160,
    })
  );

  expect(captures).to.equal(0);
  expect(el.valueAsNumber).to.equal(20);
});

it("ignores unrelated pointer traffic while another pointer owns the drag", async () => {
  const el = await fixture<LyraSlider>(html`
    <lr-slider min="0" max="100" value="20"></lr-slider>
  `);
  const thumb = el.shadowRoot!.querySelector('[part~="thumb"]') as HTMLElement;
  thumb.setPointerCapture = () => {};
  thumb.releasePointerCapture = () => {};
  mockTrackWidth(el, 200);
  thumb.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 861,
      clientX: 40,
    })
  );
  const before = el.valueAsNumber;

  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 999, clientX: 180 })
  );
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 999 }));

  expect(el.valueAsNumber).to.equal(before);
  window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 861 }));
});

it("retains one iframe owner listener until both concurrent range drags end", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const el = (await fixture(html`
    <lr-slider
      range
      min="0"
      max="100"
      min-value="20"
      max-value="80"
      step="1"
    ></lr-slider>
  `)) as LyraSlider;
  const minThumb = el.shadowRoot!.querySelector(
    '[part~="thumb-min"]'
  ) as HTMLElement;
  const maxThumb = el.shadowRoot!.querySelector(
    '[part~="thumb-max"]'
  ) as HTMLElement;
  minThumb.setPointerCapture = () => {};
  maxThumb.setPointerCapture = () => {};
  mockTrackWidth(el, 200);

  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    minThumb.dispatchEvent(
      new frameWindow.PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 88,
        clientX: 40,
      })
    );
    maxThumb.dispatchEvent(
      new frameWindow.PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 89,
        clientX: 160,
      })
    );
    frameWindow.dispatchEvent(
      new frameWindow.PointerEvent("pointermove", {
        pointerId: 88,
        clientX: 60,
      })
    );
    expect(el.minValue).to.equal(30);
    frameWindow.dispatchEvent(
      new frameWindow.PointerEvent("pointerup", { pointerId: 88 })
    );
    frameWindow.dispatchEvent(
      new frameWindow.PointerEvent("pointermove", {
        pointerId: 89,
        clientX: 140,
      })
    );
    expect(el.maxValue).to.equal(70);
    frameWindow.dispatchEvent(
      new frameWindow.PointerEvent("pointerup", { pointerId: 89 })
    );
    frameWindow.dispatchEvent(
      new frameWindow.PointerEvent("pointermove", {
        pointerId: 89,
        clientX: 120,
      })
    );
    expect(el.maxValue).to.equal(70);
  } finally {
    el.remove();
    frame.remove();
  }
});

it("clicking the track (not the thumb) jumps the thumb to that point and continues the drag", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="20" step="1"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
  thumb.setPointerCapture = () => {};
  mockTrackWidth(el, 200);

  let inputDetail: { value: number } | undefined;
  el.addEventListener(
    "lr-input",
    (e) => (inputDetail = (e as CustomEvent).detail)
  );
  // Clicking directly on the track at x=150 (75% across a 200px track) should
  // immediately jump the thumb there, matching native <input type=range>'s
  // click-to-seek, which this component previously lacked entirely (only the
  // 16px thumb itself had a pointerdown handler).
  track.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 2,
      clientX: 150,
    })
  );
  expect(inputDetail!.value).to.equal(75);
  expect(el.valueAsNumber).to.equal(75);

  // The same gesture continues as a drag from the jumped-to point.
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 2, clientX: 100 })
  );
  expect(el.valueAsNumber).to.equal(50);

  let changeDetail: { value: number } | undefined;
  el.addEventListener(
    "lr-change",
    (e) => (changeDetail = (e as CustomEvent).detail)
  );
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 2 }));
  expect(changeDetail!.value).to.equal(50);
});

it("still begins a continuable drag from a track click that lands exactly on the current value", async () => {
  const el = (await fixture(
    html`<lr-slider min="0" max="100" value="50" step="1"></lr-slider>`
  )) as LyraSlider;
  const thumb = el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement;
  const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
  thumb.setPointerCapture = () => {};
  mockTrackWidth(el, 200);

  let inputs = 0;
  el.addEventListener("lr-input", () => inputs++);
  // x=100 on a 200px track is exactly the current value's own 50% position,
  // so the jump-to-click assignment is a no-op (setValueFor returns false,
  // emitting no lr-input) -- but the drag itself must still arm so the
  // gesture can continue seamlessly as soon as the pointer actually moves.
  track.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 3,
      clientX: 100,
    })
  );
  expect(inputs).to.equal(0);
  expect(el.valueAsNumber).to.equal(50);

  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 3, clientX: 150 })
  );
  expect(inputs).to.equal(1);
  expect(el.valueAsNumber).to.equal(75);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 3 }));
});

it("maps zero-area track geometry to stable domain endpoints", async () => {
  const horizontal = (await fixture(
    html`<lr-slider min="0" max="100" value="55" step="1"></lr-slider>`
  )) as LyraSlider;
  const horizontalTrack = horizontal.shadowRoot!.querySelector(
    '[part="track"]'
  ) as HTMLElement;
  stubPointerCapture(horizontal);
  mockTrackWidth(horizontal, 0);
  horizontalTrack.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 31,
      clientX: 999,
    })
  );
  expect(
    horizontal.valueAsNumber,
    "a zero-width LTR track resolves to its minimum"
  ).to.equal(0);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 31 }));

  const vertical = (await fixture(
    html`<lr-slider
      orientation="vertical"
      min="0"
      max="100"
      value="45"
      step="1"
    ></lr-slider>`
  )) as LyraSlider;
  const verticalTrack = vertical.shadowRoot!.querySelector(
    '[part="track"]'
  ) as HTMLElement;
  stubPointerCapture(vertical);
  mockTrackHeight(vertical, 0);
  verticalTrack.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 32,
      clientY: 999,
    })
  );
  expect(
    vertical.valueAsNumber,
    "a zero-height vertical track resolves to its maximum"
  ).to.equal(100);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 32 }));
});

it("chooses the range handle that can travel toward an equidistant track click", async () => {
  const towardMinimum = (await fixture(html`
    <lr-slider
      range
      min="0"
      max="100"
      min-value="50"
      max-value="50"
    ></lr-slider>
  `)) as LyraSlider;
  const minimumTrack = towardMinimum.shadowRoot!.querySelector(
    '[part="track"]'
  ) as HTMLElement;
  stubPointerCapture(towardMinimum);
  mockTrackWidth(towardMinimum, 200);
  minimumTrack.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 33,
      clientX: 0,
    })
  );
  expect([towardMinimum.minValue, towardMinimum.maxValue]).to.deep.equal([
    0, 50,
  ]);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 33 }));

  const towardMaximum = (await fixture(html`
    <lr-slider
      range
      min="0"
      max="100"
      min-value="50"
      max-value="50"
    ></lr-slider>
  `)) as LyraSlider;
  const maximumTrack = towardMaximum.shadowRoot!.querySelector(
    '[part="track"]'
  ) as HTMLElement;
  stubPointerCapture(towardMaximum);
  mockTrackWidth(towardMaximum, 200);
  maximumTrack.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 34,
      clientX: 200,
    })
  );
  expect([towardMaximum.minValue, towardMaximum.maxValue]).to.deep.equal([
    50, 100,
  ]);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 34 }));
});

it('treats a null custom message as cleared and drops a queued autofocus after disconnect', async () => {
  const el = await fixture<LyraSlider>(html`<lr-slider aria-label="Volume"></lr-slider>`);
  el.setCustomValidity('bad');
  el.setCustomValidity(null as unknown as string);
  expect(el.validity.valid).to.equal(true);
  const moved = document.createElement('lr-slider') as LyraSlider;
  moved.autofocus = true;
  document.body.append(moved);
  await moved.updateComplete;
  moved.remove();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(document.activeElement === moved).to.equal(false);
});
