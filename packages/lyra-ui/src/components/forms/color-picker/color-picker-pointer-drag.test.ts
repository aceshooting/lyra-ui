import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-color-picker.js';
import type { LyraColorPicker } from '../../lr-color-picker.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { type WindowWithColorPickerConstructors, part, parts, count, opened, press } from '../../../../test/color-picker-fixtures.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-color-picker', 'default-value');

it("ignores a click on a swatch whose color cannot be parsed", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" swatches="not-a-color"></lr-color-picker>`
  );
  expect(count(el, "swatch")).to.equal(1);
  let changes = 0;
  el.addEventListener("lr-change", () => changes++);
  part(el, "swatch").click();
  await el.updateComplete;
  expect(changes).to.equal(0);
  expect(el.value).to.equal("");
});

it("keeps a palette swatch alpha channel when opacity is enabled, and drops it otherwise", async () => {
  const withAlpha = await opened(
    html`<lr-color-picker
      label="A"
      opacity
      swatches="rgba(0, 255, 0, 0.5)"
    ></lr-color-picker>`
  );
  part(withAlpha, "swatch").click();
  await withAlpha.updateComplete;
  expect(withAlpha.getFormattedValue("rgba")).to.equal("rgba(0, 255, 0, 0.50)");

  const withoutAlpha = await opened(
    html`<lr-color-picker
      label="A"
      swatches="rgba(0, 255, 0, 0.5)"
    ></lr-color-picker>`
  );
  part(withoutAlpha, "swatch").click();
  await withoutAlpha.updateComplete;
  expect(withoutAlpha.getFormattedValue("rgba")).to.equal(
    "rgba(0, 255, 0, 1.00)"
  );
});

it("paints and matches an opaque color without opacity, and brings the alpha back with it", async () => {
  const el = await opened(html`<lr-color-picker label="A" value="#ff000080" swatches="#ff0000; #00ff00"></lr-color-picker>`);
  const paint = (name: string) => part(el, name).style.getPropertyValue("--lr-color-picker-swatch-color");
  const state = () => [el.value, paint("trigger") === paint("preview"), /0\.50?\b/.test(paint("preview")),
    part(el, "swatch").getAttribute("aria-checked")];
  expect(state()).to.deep.equal(["#ff0000", true, false, "true"]);
  el.value = "#00ff0080";
  await el.updateComplete;
  expect(parts(el, "swatch")[1]!.getAttribute("aria-checked")).to.equal("true");
  el.opacity = true;
  await el.updateComplete;
  expect(/0\.50?\b/.test(paint("preview"))).to.equal(true);
  expect(parts(el, "swatch")[1]!.getAttribute("aria-checked")).to.equal("false");
});

it("tolerates a non-string swatches value rather than throwing", async () => {
  const el = await opened();
  el.swatches = null as unknown as string;
  await el.updateComplete;
  expect(count(el, "swatches")).to.equal(0);
});

// ---------------------------------------------------------------------------
// saturation/brightness grid + hue slider
// ---------------------------------------------------------------------------

it("gives the grid handle a keyboard-operable, ARIA-described control", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" value="#ff0000"></lr-color-picker>`
  );
  const handle = part(el, "grid-handle");
  expect(handle.getAttribute("role")).to.equal("slider");
  expect(handle.getAttribute("tabindex")).to.equal("0");
  expect(handle.getAttribute("aria-valuemin")).to.equal("0");
  expect(handle.getAttribute("aria-valuemax")).to.equal("100");
  expect(handle.getAttribute("aria-valuenow")).to.equal("100");
  expect((handle.getAttribute("aria-valuetext") ?? "").length > 0).to.be.true;
  expect((handle.getAttribute("aria-label") ?? "").length > 0).to.be.true;
});

it("moves the grid by one step with an arrow key and ten with shift+arrow", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" value="#ff0000"></lr-color-picker>`
  );
  press(part(el, "grid-handle"), "ArrowLeft");
  await el.updateComplete;
  expect(part(el, "grid-handle").getAttribute("aria-valuenow")).to.equal("99");

  press(part(el, "grid-handle"), "ArrowLeft", true);
  await el.updateComplete;
  expect(part(el, "grid-handle").getAttribute("aria-valuenow")).to.equal("89");

  press(part(el, "grid-handle"), "ArrowDown");
  await el.updateComplete;
  expect(el.getFormattedValue("hsv")).to.equal("hsv(0, 89%, 99%)");
});

it("moves the grid to its saturation extremes with Home/End and ignores unrelated keys", async () => {
  const el = await opened();
  const handle = part(el, "grid-handle");
  expect(handle.getAttribute("aria-valuenow")).to.equal("0");

  // ArrowUp/ArrowDown move brightness, not the saturation this part reflects, but they must
  // still take effect: dark black (v=0) can only get brighter from an ArrowUp.
  const beforeArrowUp = el.value;
  press(handle, "ArrowUp");
  await el.updateComplete;
  expect(el.value).to.not.equal(beforeArrowUp);
  expect(part(el, "grid-handle").getAttribute("aria-valuenow")).to.equal("0");

  press(part(el, "grid-handle"), "End");
  await el.updateComplete;
  expect(part(el, "grid-handle").getAttribute("aria-valuenow")).to.equal("100");

  press(part(el, "grid-handle"), "Home");
  await el.updateComplete;
  expect(part(el, "grid-handle").getAttribute("aria-valuenow")).to.equal("0");

  const before = el.value;
  press(part(el, "grid-handle"), "a");
  await el.updateComplete;
  expect(el.value).to.equal(before);
});

it("ignores keydown on every slider handle while effectively disabled", async () => {
  const el = await opened(
    html`<lr-color-picker inline label="A" opacity value="#ff0000"></lr-color-picker>`
  );
  el.disabled = true;
  await el.updateComplete;
  const before = el.value;
  for (const name of [
    "grid-handle",
    "hue-slider-handle",
    "opacity-slider-handle",
  ]) {
    part(el, name).dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        composed: true,
      })
    );
  }
  await el.updateComplete;
  expect(el.value).to.equal(before);
});

it("swaps the horizontal grid arrows under RTL", async () => {
  const wrapper = (await fixture(html`
    <div dir="rtl">
      <lr-color-picker label="A" value="#ff0000"></lr-color-picker>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-color-picker") as LyraColorPicker;
  el.open = true;
  await el.updateComplete;
  // Physical ArrowRight means "towards inline-start", i.e. less saturation, under RTL.
  press(part(el, "grid-handle"), "ArrowRight");
  await el.updateComplete;
  expect(part(el, "grid-handle").getAttribute("aria-valuenow")).to.equal("99");
});

it("gives the hue slider a real slider role over the full 0-360 range", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" value="#ff0000"></lr-color-picker>`
  );
  const handle = part(el, "hue-slider-handle");
  expect(handle.getAttribute("role")).to.equal("slider");
  expect(handle.getAttribute("aria-valuemin")).to.equal("0");
  expect(handle.getAttribute("aria-valuemax")).to.equal("360");
  expect(handle.getAttribute("aria-valuenow")).to.equal("0");

  press(handle, "End");
  await el.updateComplete;
  expect(part(el, "hue-slider-handle").getAttribute("aria-valuenow")).to.equal(
    "360"
  );
  press(part(el, "hue-slider-handle"), "Home");
  await el.updateComplete;
  expect(part(el, "hue-slider-handle").getAttribute("aria-valuenow")).to.equal(
    "0"
  );
});

it("moves the hue slider with vertical arrows too, honouring the shift multiplier, and ignores unrelated keys", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" value="#00ffff"></lr-color-picker>`
  );
  const handle = part(el, "hue-slider-handle");
  expect(handle.getAttribute("aria-valuenow")).to.equal("180");

  press(handle, "ArrowUp");
  await el.updateComplete;
  expect(part(el, "hue-slider-handle").getAttribute("aria-valuenow")).to.equal(
    "181"
  );

  press(part(el, "hue-slider-handle"), "ArrowDown", true);
  await el.updateComplete;
  expect(part(el, "hue-slider-handle").getAttribute("aria-valuenow")).to.equal(
    "171"
  );

  const before = el.value;
  press(part(el, "hue-slider-handle"), "a");
  await el.updateComplete;
  expect(el.value).to.equal(before);
});

it("emits input/lr-input per step and change/lr-change once on release", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" value="#ff0000"></lr-color-picker>`
  );
  const handle = part(el, "hue-slider-handle");
  let inputs = 0;
  let changes = 0;
  let lrInputs = 0;
  let lrChanges = 0;
  let committedValue = "";
  const nativeEvents: Event[] = [];
  el.addEventListener("input", (event) => {
    inputs++;
    nativeEvents.push(event);
  });
  el.addEventListener("change", (event) => {
    changes++;
    nativeEvents.push(event);
  });
  el.addEventListener("lr-input", () => lrInputs++);
  el.addEventListener("lr-change", (event) => {
    lrChanges++;
    committedValue = event.detail.value;
  });
  handle.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  handle.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  expect(lrInputs).to.equal(2);
  expect(lrChanges).to.equal(0);
  handle.dispatchEvent(
    new KeyboardEvent("keyup", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  expect(inputs).to.equal(2);
  expect(changes).to.equal(1);
  expect(lrChanges).to.equal(1);
  expect(committedValue).to.equal(el.value);
  expect(
    nativeEvents
      .filter((event) => event.type === "input")
      .every((event) => event instanceof InputEvent)
  ).to.be.true;
  expect(
    nativeEvents.find((event) => event.type === "change")?.constructor === Event
  ).to.be.true;
  expect(
    nativeEvents.every(
      (event) => event.target === el && event.bubbles && event.composed
    )
  ).to.be.true;
});

for (const cancellation of ["pointercancel", "lostpointercapture"] as const) {
  it(`rolls a pointer preview and submitted value back silently on ${cancellation}`, async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-color-picker
          open
          label="A"
          name="accent"
          value="#ff0000"
        ></lr-color-picker>
      </form>
    `);
    const el = form.querySelector("lr-color-picker") as LyraColorPicker;
    await el.updateComplete;
    const slider = part(el, "hue-slider");
    const rect = slider.getBoundingClientRect();
    expect(rect.width > 0).to.be.true;
    const initialValue = el.value;
    let inputs = 0;
    let changes = 0;
    el.addEventListener("input", () => inputs++);
    el.addEventListener("change", () => changes++);

    slider.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        composed: true,
        pointerId: 11,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
      })
    );
    await el.updateComplete;
    expect(
      part(el, "hue-slider-handle").getAttribute("aria-valuenow")
    ).to.equal("180");
    expect(el.value).to.not.equal(initialValue);
    expect(new FormData(form).get("accent")).to.equal(el.value);
    const inputsBeforeCancel = inputs;

    window.dispatchEvent(new PointerEvent(cancellation, { pointerId: 11 }));
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 11, clientX: rect.left })
    );
    await el.updateComplete;
    expect(
      part(el, "hue-slider-handle").getAttribute("aria-valuenow")
    ).to.equal("0");
    expect(el.value).to.equal(initialValue);
    expect(new FormData(form).get("accent")).to.equal(initialValue);
    expect(inputs).to.equal(inputsBeforeCancel);
    expect(changes).to.equal(0);

    el.setAttribute("value", "#00ff00");
    await el.updateComplete;
    expect(
      el.value,
      "cancellation restores the pre-drag pristine/default relationship"
    ).to.equal("#00ff00");
    expect(new FormData(form).get("accent")).to.equal("#00ff00");
    expect(inputs).to.equal(inputsBeforeCancel);
    expect(changes).to.equal(0);
  });
}

it("keeps an adopted iframe drag on its owner window and releases that window on readoption", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow as WindowWithColorPickerConstructors | null;
  if (!frameWindow) throw new Error('The iframe window was unavailable.');
  const el = await opened(
    html`<lr-color-picker inline label="A" value="#ff0000"></lr-color-picker>`
  );
  const slider = part(el, "hue-slider");
  slider.setPointerCapture = () => {};
  slider.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: 200,
      bottom: 20,
      width: 200,
      height: 20,
      x: 0,
      y: 0,
      toJSON() {
        return {};
      },
    } as DOMRect);

  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    const valueBeforeDrag = el.value;
    slider.dispatchEvent(
      new frameWindow.PointerEvent("pointerdown", {
        bubbles: true,
        composed: true,
        pointerId: 81,
        pointerType: "touch",
        clientX: 40,
        clientY: 10,
      })
    );
    const downValue = el.value;
    frameWindow.dispatchEvent(
      new frameWindow.PointerEvent("pointermove", {
        pointerId: 81,
        pointerType: "touch",
        clientX: 100,
        clientY: 10,
      })
    );
    expect(el.value).to.not.equal(downValue);

    document.body.append(document.adoptNode(el));
    await el.updateComplete;
    const adoptedValue = el.value;
    expect(
      adoptedValue,
      "adoption rolls the uncommitted preview back"
    ).to.equal(valueBeforeDrag);
    frameWindow.dispatchEvent(
      new frameWindow.PointerEvent("pointermove", {
        pointerId: 81,
        pointerType: "touch",
        clientX: 180,
        clientY: 10,
      })
    );
    expect(el.value, "the retired iframe listener must be gone").to.equal(
      adoptedValue
    );
  } finally {
    el.remove();
    frame.remove();
  }
});

it("lets an authoritative value assignment supersede an active pointer preview", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-color-picker
        open
        label="A"
        name="accent"
        value="#ff0000"
      ></lr-color-picker>
    </form>
  `);
  const el = form.querySelector("lr-color-picker") as LyraColorPicker;
  await el.updateComplete;
  const slider = part(el, "hue-slider");
  const rect = slider.getBoundingClientRect();
  slider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      pointerId: 82,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top,
    })
  );
  await el.updateComplete;
  expect(el.value).to.not.equal("#ff0000");

  el.value = "#00ff00";
  await el.updateComplete;
  window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 82 }));
  await el.updateComplete;
  expect(el.value).to.equal("#00ff00");
  expect(new FormData(form).get("accent")).to.equal("#00ff00");
});

it("does not arm or mutate a drag while disconnected in an ownerless document", async () => {
  const inertDocument = document.implementation.createHTMLDocument("ownerless");
  const el = await opened(
    html`<lr-color-picker inline label="A" value="#ff0000"></lr-color-picker>`
  );
  const slider = part(el, "hue-slider");
  slider.setPointerCapture = () => {};
  slider.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: 200,
      bottom: 20,
      width: 200,
      height: 20,
      x: 0,
      y: 0,
      toJSON() {
        return {};
      },
    } as DOMRect);

  try {
    el.remove();
    inertDocument.adoptNode(el);
    const before = el.value;
    slider.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 84,
        pointerType: "touch",
        clientX: 100,
        clientY: 10,
      })
    );
    expect(el.value).to.equal(before);

    document.body.append(document.adoptNode(el));
    await el.updateComplete;
    slider.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 85,
        pointerType: "touch",
        clientX: 40,
        clientY: 10,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 85,
        pointerType: "touch",
        clientX: 100,
        clientY: 10,
      })
    );
    expect(el.value).to.not.equal(before);
    window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 85 }));
  } finally {
    el.remove();
  }
});

it("reserves touch gestures for the two-dimensional grid while preserving vertical page pan on tracks", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" opacity></lr-color-picker>`
  );
  expect(getComputedStyle(part(el, "grid")).touchAction).to.equal("none");
  expect(getComputedStyle(part(el, "hue-slider")).touchAction).to.equal(
    "pan-y"
  );
  expect(getComputedStyle(part(el, "opacity-slider")).touchAction).to.equal(
    "pan-y"
  );
});

it("ignores right-button starts and a second pointer while a drag is active", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" value="#ff0000"></lr-color-picker>`
  );
  const slider = part(el, "hue-slider");
  const rect = slider.getBoundingClientRect();
  let inputs = 0;
  el.addEventListener("input", () => inputs++);

  slider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      pointerId: 41,
      pointerType: "mouse",
      button: 2,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    })
  );
  await el.updateComplete;
  expect(el.value).to.equal("#ff0000");
  expect(inputs).to.equal(0);

  slider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      pointerId: 42,
      pointerType: "touch",
      clientX: rect.left + rect.width / 4,
      clientY: rect.top + rect.height / 2,
    })
  );
  await el.updateComplete;
  const firstValue = el.value;
  slider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      pointerId: 43,
      pointerType: "touch",
      clientX: rect.left + (rect.width * 3) / 4,
      clientY: rect.top + rect.height / 2,
    })
  );
  await el.updateComplete;
  expect(el.value).to.equal(firstValue);
  window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 42 }));
});

it("cancels an active drag when disabled before pointerup", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" value="#ff0000"></lr-color-picker>`
  );
  const slider = part(el, "hue-slider");
  const rect = slider.getBoundingClientRect();
  const valueBeforeDrag = el.value;
  slider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      pointerId: 44,
      pointerType: "touch",
      clientX: rect.left + rect.width / 4,
      clientY: rect.top + rect.height / 2,
    })
  );
  await el.updateComplete;
  expect(el.value).to.not.equal(valueBeforeDrag);
  let inputs = 0;
  let changes = 0;
  el.addEventListener("input", () => inputs++);
  el.addEventListener("change", () => changes++);

  el.disabled = true;
  window.dispatchEvent(
    new PointerEvent("pointerup", {
      pointerId: 44,
      pointerType: "touch",
      clientX: rect.left + (rect.width * 3) / 4,
      clientY: rect.top + rect.height / 2,
    })
  );
  await el.updateComplete;

  expect(el.value).to.equal(valueBeforeDrag);
  expect(inputs).to.equal(0);
  expect(changes).to.equal(0);
});

it("safely handles a zero-size drag rect instead of dividing by zero", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" value="#808080"></lr-color-picker>`
  );
  const grid = part(el, "grid");
  grid.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      width: 0,
      height: 0,
      x: 0,
      y: 0,
      toJSON() {
        return {};
      },
    } as DOMRect);

  grid.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      pointerId: 71,
      clientX: 5,
      clientY: 5,
    })
  );
  await el.updateComplete;
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 71, clientX: 50, clientY: 50 })
  );
  await el.updateComplete;
  expect(el.value).to.match(/^#[0-9a-f]{6}$/i);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 71 }));
});

it("inverts a pointer drag on the grid under RTL, matching the keyboard behaviour", async () => {
  const wrapper = (await fixture(html`
    <div dir="rtl"><lr-color-picker label="A"></lr-color-picker></div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-color-picker") as LyraColorPicker;
  el.open = true;
  await el.updateComplete;
  const grid = part(el, "grid");
  const rect = grid.getBoundingClientRect();
  expect(part(el, "grid-handle").getAttribute("aria-valuenow")).to.equal("0");

  grid.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      pointerId: 72,
      clientX: rect.left,
      clientY: rect.top,
    })
  );
  await el.updateComplete;
  // Physical left edge means "towards inline-end" under RTL, i.e. full saturation.
  expect(part(el, "grid-handle").getAttribute("aria-valuenow")).to.equal("100");
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 72 }));
});

it("tracks a pointer drag across the opacity slider", async () => {
  const el = await opened(
    html`<lr-color-picker
      label="A"
      opacity
      value="rgba(255, 0, 0, 0)"
    ></lr-color-picker>`
  );
  const slider = part(el, "opacity-slider");
  const rect = slider.getBoundingClientRect();
  slider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      pointerId: 73,
      clientX: rect.left + rect.width,
      clientY: rect.top,
    })
  );
  await el.updateComplete;
  expect(
    part(el, "opacity-slider-handle").getAttribute("aria-valuenow")
  ).to.equal("100");
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 73 }));
});

it("ends a drag from a pointermove that arrives while disabled, before the next render can react", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" value="#ff0000"></lr-color-picker>`
  );
  const slider = part(el, "hue-slider");
  const rect = slider.getBoundingClientRect();
  slider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      pointerId: 74,
      clientX: rect.left,
      clientY: rect.top,
    })
  );
  await el.updateComplete;
  const before = el.value;
  let inputs = 0;
  el.addEventListener("input", () => inputs++);

  // Assigning `disabled` schedules a reactive update but does not run it synchronously; the
  // window pointermove below is dispatched in the same tick, so it must reach onPointerMove's
  // OWN disabled guard rather than finding the drag already cleared by willUpdate().
  el.disabled = true;
  window.dispatchEvent(
    new PointerEvent("pointermove", {
      pointerId: 74,
      clientX: rect.right,
      clientY: rect.top,
    })
  );
  expect(el.value, "no move applied once disabled mid-flight").to.equal(before);
  expect(inputs).to.equal(0);

  await el.updateComplete;
  let changes = 0;
  el.addEventListener("change", () => changes++);
  window.dispatchEvent(
    new PointerEvent("pointerup", {
      pointerId: 74,
      clientX: rect.right,
      clientY: rect.top,
    })
  );
  await el.updateComplete;
  expect(
    changes,
    "the drag already ended, so pointerup commits nothing"
  ).to.equal(0);
});

it("ignores a pointerup or pointercancel for an unrelated pointer id, leaving the active drag armed", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" value="#ff0000"></lr-color-picker>`
  );
  const slider = part(el, "hue-slider");
  const rect = slider.getBoundingClientRect();
  slider.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      pointerId: 75,
      clientX: rect.left,
      clientY: rect.top,
    })
  );
  await el.updateComplete;

  window.dispatchEvent(
    new PointerEvent("pointermove", {
      pointerId: 75,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top,
    })
  );
  await el.updateComplete;

  let changes = 0;
  el.addEventListener("change", () => changes++);

  window.dispatchEvent(
    new PointerEvent("pointerup", {
      pointerId: 999,
      clientX: rect.right,
      clientY: rect.top,
    })
  );
  await el.updateComplete;
  expect(changes, "an unrelated pointerup must not commit this drag").to.equal(
    0
  );

  window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 998 }));
  await el.updateComplete;
  expect(changes, "an unrelated pointercancel must not end this drag").to.equal(
    0
  );

  window.dispatchEvent(
    new PointerEvent("pointerup", {
      pointerId: 75,
      clientX: rect.right,
      clientY: rect.top,
    })
  );
  await el.updateComplete;
  expect(
    changes,
    "the drag was still active and now commits normally"
  ).to.equal(1);
});

it("commits a text entry typed into the panel input", async () => {
  const el = await opened(html`<lr-color-picker label="A"></lr-color-picker>`);
  const input = part(el, "input") as HTMLInputElement;
  expect(input.value).to.equal("#000000");
  input.value = "rebeccapurple";
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await el.updateComplete;
  expect(el.value).to.equal("#663399");
  expect((part(el, "input") as HTMLInputElement).value).to.equal("#663399");
});

it("keeps an unparseable text entry visible and flagged until a valid commit or Escape", async () => {
  const el = await opened(html`<lr-color-picker label="A" value="#ff0000"></lr-color-picker>`);
  const input = part(el, "input") as HTMLInputElement;
  input.value = "#12x";
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await el.updateComplete;
  expect(el.value).to.equal("#ff0000");
  expect(input.value).to.equal("#12x");
  expect(input.getAttribute("aria-invalid")).to.equal("true");
  expect(input.hasAttribute("data-rejected")).to.equal(true);

  const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  input.dispatchEvent(escape);
  await el.updateComplete;
  expect(escape.defaultPrevented).to.equal(true);
  expect(el.open).to.equal(true);
  expect(input.value).to.equal("#ff0000");
  expect(input.getAttribute("aria-invalid")).to.equal("false");

  input.value = "nonsense";
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await el.updateComplete;
  input.value = "#00ff00";
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await el.updateComplete;
  expect(el.value).to.equal("#00ff00");
  expect(input.getAttribute("aria-invalid")).to.equal("false");
});

it("canonicalizes modern browser-parseable CSS colors through the browser color pipeline", async () => {
  const el = await opened(html`<lr-color-picker label="A"></lr-color-picker>`);
  const input = part(el, "input") as HTMLInputElement;
  const samples = [
    "lab(50% 40 30)",
    "oklch(60% 0.2 20)",
    "color(display-p3 1 0 0)",
    "color-mix(in srgb, red 25%, blue)",
  ].filter((value) => CSS.supports("color", value));
  expect(samples.length).to.be.greaterThan(0);

  for (const value of samples) {
    input.value = value;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await el.updateComplete;
    expect(el.value, value).to.match(/^#[0-9a-f]{6}$/i);
  }
});

// ---------------------------------------------------------------------------
// popover surface
// ---------------------------------------------------------------------------

it("opens and closes from the trigger, reflecting open and aria-expanded", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="A"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  expect(part(el, "trigger").getAttribute("aria-expanded")).to.equal("false");
  expect(part(el, "panel").hidden).to.be.true;

  const shown = oneEvent(el, "lr-show");
  (part(el, "trigger") as HTMLButtonElement).click();
  await shown;
  await el.updateComplete;
  expect(el.open).to.be.true;
  expect(el.hasAttribute("open")).to.be.true;
  expect(part(el, "trigger").getAttribute("aria-expanded")).to.equal("true");
  expect(part(el, "panel").hidden).to.be.false;
  expect(part(el, "trigger").getAttribute("aria-controls")).to.equal(
    part(el, "panel").id
  );

  const hidden = oneEvent(el, "lr-hide");
  (part(el, "trigger") as HTMLButtonElement).click();
  await hidden;
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it("closes on an outside pointerdown but not on one inside the panel", async () => {
  const el = await opened();
  part(el, "grid").dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      pointerId: 21,
    })
  );
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 21 }));
  await el.updateComplete;
  expect(el.open, "inside").to.be.true;

  const outside = document.createElement("button");
  document.body.append(outside);
  outside.focus();
  outside.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      pointerId: 22,
    })
  );
  await el.updateComplete;
  expect(el.open, "outside").to.be.false;
  expect(document.activeElement === outside, "outside focus").to.equal(true);
  outside.remove();
});

it("retains overlay positioning and Escape ownership when an outside close is vetoed", async () => {
  const el = await opened();
  const panel = part(el, "panel");
  // Placement waits on the lazily imported positioner, so under load it lands after `open` settles.
  await waitUntil(() => panel.style.position !== "", "the panel is placed");
  el.addEventListener("lr-hide", (event) => event.preventDefault(), {
    once: true,
  });
  const outside = document.createElement("button");
  document.body.append(outside);
  try {
    outside.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        composed: true,
        pointerId: 23,
      })
    );
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expect(panel.style.position).to.not.equal("");

    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    await el.updateComplete;
    expect(el.open).to.equal(false);
  } finally {
    outside.remove();
  }
});

it("closes on an outside pointerdown whose composed path starts at a non-element node", async () => {
  const el = await opened();
  const text = document.createTextNode("outside");
  document.body.append(text);
  text.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, composed: true })
  );
  await el.updateComplete;
  expect(el.open).to.equal(false);
  text.remove();
});

it("ignores a dispatched click on the trigger while disabled, even bypassing native click() gating", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="A" disabled></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  part(el, "trigger").dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true })
  );
  await el.updateComplete;
  expect(el.open).to.equal(false);
});

it("clicks the field input when click() is called in inline mode", async () => {
  const el = (await fixture(
    html`<lr-color-picker inline label="A"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  const input = part(el, "input") as HTMLInputElement;
  let clicks = 0;
  input.addEventListener("click", () => clicks++);
  el.click();
  expect(clicks).to.equal(1);
});

it("keeps every slider pointer target at the WCAG 2.5.8 floor while the ramp stays slim", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" opacity></lr-color-picker>`
  );
  for (const name of ["hue-slider", "opacity-slider"]) {
    expect(getComputedStyle(part(el, name)).blockSize, name).to.equal("24px");
  }
});

it("gives the full slider target distinct rendered hover and pressed feedback without tinting its ramp", async () => {
  const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#2266aa"></lr-color-picker>`);
  const slider = part(el, "hue-slider");
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );
  const resting = getComputedStyle(slider).outlineWidth;
  const ramp = getComputedStyle(slider, '::before').backgroundImage;
  try {
    await hoverUntilMatched(slider, "hue-slider never received the pointer hover state");
    await waitUntil(
      () => getComputedStyle(slider).outlineWidth !== resting,
      "hue-slider hover outline never rendered",
    );
    const hovered = getComputedStyle(slider).outlineWidth;
    await sendMouse({ type: "down" });
    await waitUntil(
      () => getComputedStyle(slider).outlineWidth !== hovered,
      "hue-slider pressed outline never rendered",
    );
    const pressed = getComputedStyle(slider).outlineWidth;
    expect(hovered).to.not.equal(resting);
    expect(pressed).to.not.equal(hovered);
    expect(getComputedStyle(slider, '::before').backgroundImage).to.equal(ramp);
  } finally {
    await sendMouse({ type: "up" });
    await resetMouse();
  }
});

it("marks the selected swatch with a check mark, not colour alone", async () => {
  const el = await opened(
    html`<lr-color-picker
      label="A"
      value="#00ff00"
      swatches="#ff0000;#00ff00"
    ></lr-color-picker>`
  );
  const selected = parts(el, "swatch")[1]!;
  expect(selected.getAttribute("part")).to.contain("swatch-selected");
  expect(selected.querySelectorAll('[part~="swatch-check"] svg').length).to.equal(1);
  expect(parts(el, "swatch")[0]!.querySelectorAll('[part~="swatch-check"]').length).to.equal(0);
});

it("lets a consumer retint selected-swatch border and check paint independently", async () => {
  const el = await opened(html`
    <lr-color-picker
      label="A"
      value="#00ff00"
      swatches="#ff0000;#00ff00"
      style="--lr-color-picker-selected-border-color: rgb(1, 2, 3); --lr-color-picker-selected-check-color: rgb(4, 5, 6)"
    ></lr-color-picker>
  `);
  const selected = parts(el, "swatch")[1]!;
  expect(getComputedStyle(selected).borderTopColor).to.equal("rgb(1, 2, 3)");
  expect(getComputedStyle(selected.querySelector('[part~="swatch-check"]')!).color).to.equal("rgb(4, 5, 6)");
});

it("reflects placement and defaults to bottom-start", async () => {
  const el = (await fixture(
    html`<lr-color-picker></lr-color-picker>`
  )) as LyraColorPicker;
  expect(el.placement).to.equal("bottom-start");
  el.placement = "top-end";
  await el.updateComplete;
  expect(el.getAttribute("placement")).to.equal("top-end");
});

it("repositions the open panel when placement, size, or hoist changes", async () => {
  const el = await opened();
  const panel = part(el, "panel");
  await waitUntil(() => panel.style.position === "absolute", "the panel is placed");

  // `hoist` flows through the very same "already open, reposition" branch as `placement`/`size`;
  // its effect on strategy is written synchronously, unlike the async left/top recomputation, so
  // it is a reliable observable proof that positionPanel() ran again rather than a pixel guess.
  el.hoist = true;
  await el.updateComplete;
  expect(panel.style.position).to.equal("fixed");
});

it("supports inline rendering and chooses absolute versus hoisted fixed popup positioning", async () => {
  const inline = (await fixture(html`
    <lr-color-picker inline label="Inline colour"></lr-color-picker>
  `)) as LyraColorPicker;
  await inline.updateComplete;
  expect(inline.inline).to.equal(true);
  expect(count(inline, "trigger")).to.equal(0);
  expect(part(inline, "panel").hidden).to.equal(false);
  expect(getComputedStyle(part(inline, "panel")).position).to.equal("static");
  await expect(inline).to.be.accessible();

  const anchored = await opened();
  expect(anchored.hoist).to.equal(false);
  await waitUntil(() => part(anchored, "panel").style.position === "absolute", "the panel is placed");

  const hoisted = await opened(
    html`<lr-color-picker label="A" hoist></lr-color-picker>`
  );
  expect(hoisted.hoist).to.equal(true);
  expect(part(hoisted, "panel").style.position).to.equal("fixed");
});

it("activates positioning and light-dismiss when an open inline panel changes to popup mode", async () => {
  const outside = document.createElement("button");
  document.body.append(outside);
  const el = (await fixture(
    html`<lr-color-picker inline open label="Inline colour"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  expect(part(el, "panel").style.position).to.equal("");

  el.inline = false;
  await el.updateComplete;
  await waitUntil(() => part(el, "panel").style.position === "absolute", "the panel is placed");

  outside.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, composed: true })
  );
  await el.updateComplete;
  expect(el.open).to.equal(false);
  outside.remove();
});
