import { accessibleName } from '../../../../test/accessible-name.js';
import { expectValidAriaRules } from '../../../../test/aria-rules.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-color-picker.js';
import type { LyraColorPicker } from '../../lr-color-picker.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { type WindowWithColorPickerConstructors, part, parts, count, opened, press } from '../../../../test/color-picker-fixtures.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-color-picker', 'default-value');

it("tears down positioning and clears inline styling when switching from popup to inline while open", async () => {
  const el = await opened();
  await waitUntil(() => part(el, "panel").style.position === "absolute", "the panel is placed");
  el.inline = true;
  await el.updateComplete;
  expect(part(el, "panel").style.position).to.equal("");
});

it("does not activate panel positioning when open is set directly while disconnected", async () => {
  const el = await opened();
  el.remove();
  await el.updateComplete;
  expect(el.open).to.equal(false);
  el.open = true;
  await el.updateComplete;
  expect(el.open).to.equal(true);
  expect(el.isConnected).to.equal(false);
});

it("emits migrated input and after-show/after-hide aliases exactly once, never the removed focus/blur aliases", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="A" value="#ff0000"></lr-color-picker>`
  )) as LyraColorPicker;
  const seen = new Map<string, number>();
  for (const name of [
    "lr-focus",
    "lr-blur",
    "lr-input",
    "lr-after-show",
    "lr-after-hide",
  ]) {
    el.addEventListener(name, () => seen.set(name, (seen.get(name) ?? 0) + 1));
  }
  const nativeFocusEvents: FocusEvent[] = [];
  for (const name of ["focus", "blur"] as const) {
    el.addEventListener(name, (event) => {
      if (event instanceof FocusEvent) {
        nativeFocusEvents.push(event);
        seen.set(name, (seen.get(name) ?? 0) + 1);
      }
    });
  }

  const trigger = part(el, "trigger") as HTMLButtonElement;
  trigger.focus();
  trigger.blur();
  const afterShow = oneEvent(el, "lr-after-show");
  el.show();
  await afterShow;
  press(part(el, "hue-slider-handle"), "ArrowRight");
  await el.updateComplete;
  el.hide();
  await el.updateComplete;

  expect(seen.get("lr-focus")).to.equal(undefined);
  expect(seen.get("lr-blur")).to.equal(undefined);
  expect(nativeFocusEvents.length).to.equal(
    (seen.get("focus") ?? 0) + (seen.get("blur") ?? 0)
  );
  expect(nativeFocusEvents.every((event) => event.target === el)).to.equal(
    true
  );
  expect(
    nativeFocusEvents.every((event) => event.bubbles && event.composed)
  ).to.equal(true);
  for (const name of ["lr-input", "lr-after-show", "lr-after-hide"]) {
    expect(seen.get(name), name).to.equal(1);
  }
});

it("emits the composed focus/blur relays in inline mode without the removed lr-focus/lr-blur aliases", async () => {
  const el = (await fixture(
    html`<lr-color-picker inline label="Inline colour"></lr-color-picker>`
  )) as LyraColorPicker;
  const seen = new Map<string, number>();
  const nativeFocusEvents: FocusEvent[] = [];
  for (const name of ["focus", "blur", "lr-focus", "lr-blur"]) {
    el.addEventListener(name, (event) => {
      if (name.startsWith("lr-") || event instanceof FocusEvent) {
        if (event instanceof FocusEvent) nativeFocusEvents.push(event);
        seen.set(name, (seen.get(name) ?? 0) + 1);
      }
    });
  }

  el.focus();
  expect(el.shadowRoot!.activeElement === part(el, "grid-handle")).to.equal(
    true
  );
  el.blur();
  for (const name of ["focus", "blur"]) {
    expect(seen.get(name), name).to.equal(1);
  }
  for (const name of ["lr-focus", "lr-blur"]) {
    expect(seen.get(name), name).to.equal(undefined);
  }
  expect(nativeFocusEvents.every((event) => event.target === el)).to.equal(
    true
  );
  expect(
    nativeFocusEvents.every((event) => event.bubbles && event.composed)
  ).to.equal(true);
});

it("preserves native FocusEvent payload while relaying exactly once from the control boundary", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="A"></lr-color-picker>`
  )) as LyraColorPicker;
  const trigger = part(el, "trigger");
  const relatedTarget = document.createElement("button");
  const received: FocusEvent[] = [];
  el.addEventListener("focus", (event) => received.push(event));

  trigger.dispatchEvent(
    new FocusEvent("focus", {
      bubbles: true,
      composed: true,
      relatedTarget,
      view: window,
      detail: 7,
    })
  );

  expect(received.length).to.equal(1);
  expect(received[0] instanceof CustomEvent).to.equal(false);
  expect(received[0]!.target === el).to.equal(true);
  expect(received[0]!.relatedTarget === relatedTarget).to.equal(true);
  expect(received[0]!.view === window).to.equal(true);
  expect(received[0]!.detail).to.equal(7);
});

it("closes on Escape and returns focus to the trigger", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="A"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  (part(el, "trigger") as HTMLButtonElement).click();
  await el.updateComplete;
  expect(el.open).to.be.true;

  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
  );
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(el.shadowRoot!.activeElement === part(el, "trigger")).to.be.true;
});

it("never opens while effectively disabled, and closes when disabled mid-interaction", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="A" disabled></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  el.show();
  await el.updateComplete;
  expect(el.open).to.be.false;

  const form = (await fixture(html`
    <form>
      <fieldset><lr-color-picker label="A"></lr-color-picker></fieldset>
    </form>
  `)) as HTMLFormElement;
  const live = form.querySelector("lr-color-picker") as LyraColorPicker;
  live.show();
  await live.updateComplete;
  expect(live.open).to.be.true;
  (form.querySelector("fieldset") as HTMLFieldSetElement).disabled = true;
  await live.updateComplete;
  expect(live.open).to.be.false;
});

it("resets the open panel across a disconnect/reconnect cycle", async () => {
  const el = await opened();
  expect(el.open).to.be.true;
  el.remove();
  await el.updateComplete;
  expect(el.open).to.be.false;
  document.body.append(el);
  await el.updateComplete;
  expect(el.open).to.be.false;
  el.remove();
});

it("keeps a synchronous open-panel reparent silent while clearing the disconnected open state", async () => {
  const el = await opened();
  const lifecycle: string[] = [];
  el.addEventListener("lr-hide", () => lifecycle.push("hide"));
  el.addEventListener("lr-after-hide", () => lifecycle.push("after-hide"));

  el.remove();
  document.body.append(el);
  await el.updateComplete;

  expect(el.open).to.equal(false);
  expect(lifecycle).to.deep.equal([]);
  el.remove();
});

it("clears an interrupted keyboard commit when an input listener reparents the picker", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" value="#ff0000"></lr-color-picker>`
  );
  let changes = 0;
  el.addEventListener("change", () => changes++);
  el.addEventListener(
    "input",
    () => {
      el.remove();
      document.body.append(el);
    },
    { once: true }
  );

  const handle = part(el, "hue-slider-handle");
  handle.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  el.show();
  await el.updateComplete;
  part(el, "hue-slider-handle").dispatchEvent(
    new KeyboardEvent("keyup", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;

  expect(changes).to.equal(0);
  el.remove();
});

// ---------------------------------------------------------------------------
// EyeDropper
// ---------------------------------------------------------------------------

for (const action of ['value', 'reset', 'restore', 'disabled', 'readonly', 'fieldset'] as const) {
  it(`retires a pending eyedropper on ${action} before a late selection can commit`, async () => {
    const globals = window as unknown as { EyeDropper?: unknown };
    const saved = globals.EyeDropper;
    let resolveSelection!: (value: { sRGBHex: string }) => void;
    let signal: AbortSignal | undefined;
    try {
      globals.EyeDropper = class {
        open(options?: { signal?: AbortSignal }): Promise<{ sRGBHex: string }> {
          signal = options?.signal;
          return new Promise(resolve => { resolveSelection = resolve; });
        }
      };
      const form = await fixture<HTMLFormElement>(html`<form><fieldset><lr-color-picker inline .defaultValue=${'#ff0000'}></lr-color-picker></fieldset></form>`);
      const el = form.querySelector('lr-color-picker') as LyraColorPicker;
      const fieldset = form.querySelector('fieldset')!;
      await el.updateComplete;
      let inputs = 0;
      let changes = 0;
      el.addEventListener('lr-input', () => inputs++);
      el.addEventListener('lr-change', () => changes++);
      (part(el, 'eyedropper-button') as HTMLButtonElement).click();
      if (action === 'value') el.value = '#0000ff';
      else if (action === 'reset') form.reset();
      else if (action === 'restore') el.formStateRestoreCallback('#0000ff', 'restore');
      else if (action === 'disabled') { el.disabled = true; el.disabled = false; }
      else if (action === 'readonly') { el.readonly = true; el.readonly = false; }
      else { fieldset.disabled = true; fieldset.disabled = false; }
      await el.updateComplete;
      const expected = el.value;
      expect(signal?.aborted).to.equal(true);
      resolveSelection({ sRGBHex: '#00ff00' });
      await new Promise(resolve => setTimeout(resolve, 0));
      await el.updateComplete;
      expect(el.value).to.equal(expected);
      expect(inputs).to.equal(0);
      expect(changes).to.equal(0);
    } finally {
      if (saved === undefined) delete globals.EyeDropper;
      else globals.EyeDropper = saved;
    }
  });
}

it("omits the eyedropper button when the browser has no EyeDropper API", async () => {
  const globals = window as unknown as { EyeDropper?: unknown };
  const saved = globals.EyeDropper;
  try {
    delete globals.EyeDropper;
    const el = await opened();
    expect(count(el, "eyedropper-button")).to.equal(0);
  } finally {
    if (saved === undefined) delete globals.EyeDropper;
    else globals.EyeDropper = saved;
  }
});

it("does not open the eyedropper when clicked after disconnection", async () => {
  const globals = window as unknown as { EyeDropper?: unknown };
  const saved = globals.EyeDropper;
  let opens = 0;
  try {
    globals.EyeDropper = class {
      open(): Promise<{ sRGBHex: string }> {
        opens++;
        return Promise.resolve({ sRGBHex: "#00ff00" });
      }
    };
    const el = await opened();
    const button = part(el, "eyedropper-button") as HTMLButtonElement;
    el.remove();
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(opens).to.equal(0);
  } finally {
    if (saved === undefined) delete globals.EyeDropper;
    else globals.EyeDropper = saved;
  }
});

it("ignores a dispatched click on the eyedropper button while disabled", async () => {
  const globals = window as unknown as { EyeDropper?: unknown };
  const saved = globals.EyeDropper;
  let opens = 0;
  try {
    globals.EyeDropper = class {
      open(): Promise<{ sRGBHex: string }> {
        opens++;
        return Promise.resolve({ sRGBHex: "#00ff00" });
      }
    };
    const el = (await fixture(
      html`<lr-color-picker inline label="A" disabled></lr-color-picker>`
    )) as LyraColorPicker;
    await el.updateComplete;
    part(el, "eyedropper-button").dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(opens).to.equal(0);
  } finally {
    if (saved === undefined) delete globals.EyeDropper;
    else globals.EyeDropper = saved;
  }
});

it("stays silent when the eyedropper resolves without a usable sRGBHex", async () => {
  const globals = window as unknown as { EyeDropper?: unknown };
  const saved = globals.EyeDropper;
  try {
    globals.EyeDropper = class {
      open(): Promise<{ sRGBHex: string }> {
        return Promise.resolve({}) as Promise<{ sRGBHex: string }>;
      }
    };
    const el = await opened(
      html`<lr-color-picker label="A" value="#ff0000"></lr-color-picker>`
    );
    let changes = 0;
    el.addEventListener("lr-change", () => changes++);
    (part(el, "eyedropper-button") as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    expect(changes).to.equal(0);
    expect(el.value).to.equal("#ff0000");
  } finally {
    if (saved === undefined) delete globals.EyeDropper;
    else globals.EyeDropper = saved;
  }
});

it("adopts the color returned by the EyeDropper API when it is available", async () => {
  const globals = window as unknown as { EyeDropper?: unknown };
  const saved = globals.EyeDropper;
  try {
    globals.EyeDropper = class {
      open(): Promise<{ sRGBHex: string }> {
        return Promise.resolve({ sRGBHex: "#00ff00" });
      }
    };
    const el = await opened();
    expect(count(el, "eyedropper-button")).to.equal(1);
    const changed = oneEvent(el, "lr-change");
    (part(el, "eyedropper-button") as HTMLButtonElement).click();
    await changed;
    await el.updateComplete;
    expect(el.value).to.equal("#00ff00");
  } finally {
    if (saved === undefined) delete globals.EyeDropper;
    else globals.EyeDropper = saved;
  }
});

it("uses the adopted owner realm for EyeDropper and its abort signal", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow as WindowWithColorPickerConstructors | null;
  if (!frameWindow) throw new Error('The iframe window was unavailable.');
  const mainGlobals = window as unknown as { EyeDropper?: unknown };
  const frameGlobals = frameWindow as unknown as { EyeDropper?: unknown };
  const savedMain = mainGlobals.EyeDropper;
  const savedFrame = frameGlobals.EyeDropper;
  let signal: AbortSignal | undefined;
  let mainCalls = 0;
  let frameCalls = 0;
  let el: LyraColorPicker | undefined;

  try {
    mainGlobals.EyeDropper = class {
      open(): Promise<{ sRGBHex: string }> {
        mainCalls++;
        return Promise.resolve({ sRGBHex: "#ff0000" });
      }
    };
    frameGlobals.EyeDropper = class {
      open(options?: { signal?: AbortSignal }): Promise<{ sRGBHex: string }> {
        frameCalls++;
        signal = options?.signal;
        return Promise.resolve({ sRGBHex: "#00ff00" });
      }
    };
    el = await opened();
    frameDocument.body.append(frameDocument.adoptNode(el));
    el.show();
    await el.updateComplete;
    expect(count(el, "eyedropper-button")).to.equal(1);

    (part(el, "eyedropper-button") as HTMLButtonElement).click();
    await Promise.resolve();
    await el.updateComplete;
    expect(mainCalls).to.equal(0);
    expect(frameCalls).to.equal(1);
    expect(signal instanceof frameWindow.AbortSignal).to.be.true;
    expect(el.value).to.equal("#00ff00");
  } finally {
    el?.remove();
    if (savedMain === undefined) delete mainGlobals.EyeDropper;
    else mainGlobals.EyeDropper = savedMain;
    if (savedFrame === undefined) delete frameGlobals.EyeDropper;
    else frameGlobals.EyeDropper = savedFrame;
    frame.remove();
  }
});

it("aborts an owner-realm EyeDropper and ignores its late result after adoption", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow as WindowWithColorPickerConstructors | null;
  if (!frameWindow) throw new Error('The iframe window was unavailable.');
  const frameGlobals = frameWindow as unknown as { EyeDropper?: unknown };
  const savedFrame = frameGlobals.EyeDropper;
  let signal: AbortSignal | undefined;
  let resolveResult!: (result: { sRGBHex: string }) => void;
  const result = new Promise<{ sRGBHex: string }>((resolve) => {
    resolveResult = resolve;
  });
  const el = await opened(
    html`<lr-color-picker label="A" value="#ff0000"></lr-color-picker>`
  );

  try {
    frameGlobals.EyeDropper = class {
      open(options?: { signal?: AbortSignal }): Promise<{ sRGBHex: string }> {
        signal = options?.signal;
        return result;
      }
    };
    frameDocument.body.append(frameDocument.adoptNode(el));
    el.show();
    await el.updateComplete;
    (part(el, "eyedropper-button") as HTMLButtonElement).click();
    expect(signal instanceof frameWindow.AbortSignal).to.be.true;

    document.body.append(document.adoptNode(el));
    expect(signal!.aborted).to.be.true;
    resolveResult({ sRGBHex: "#00ff00" });
    await result;
    await Promise.resolve();
    await el.updateComplete;
    expect(el.value).to.equal("#ff0000");
  } finally {
    el.remove();
    if (savedFrame === undefined) delete frameGlobals.EyeDropper;
    else frameGlobals.EyeDropper = savedFrame;
    frame.remove();
  }
});

it("stays silent when the eyedropper selection is cancelled", async () => {
  const globals = window as unknown as { EyeDropper?: unknown };
  const saved = globals.EyeDropper;
  try {
    globals.EyeDropper = class {
      open(): Promise<{ sRGBHex: string }> {
        return Promise.reject(new DOMException("aborted", "AbortError"));
      }
    };
    const el = await opened();
    let changes = 0;
    el.addEventListener("lr-change", () => changes++);
    (part(el, "eyedropper-button") as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    expect(changes).to.equal(0);
    expect(el.value).to.equal("");
  } finally {
    if (saved === undefined) delete globals.EyeDropper;
    else globals.EyeDropper = saved;
  }
});

it("aborts and ignores an eyedropper result that resolves after disconnection", async () => {
  const globals = window as unknown as { EyeDropper?: unknown };
  const saved = globals.EyeDropper;
  let resolveSelection!: (value: { sRGBHex: string }) => void;
  let signal: AbortSignal | undefined;
  try {
    globals.EyeDropper = class {
      open(options?: { signal?: AbortSignal }): Promise<{ sRGBHex: string }> {
        signal = options?.signal;
        return new Promise((resolve) => {
          resolveSelection = resolve;
        });
      }
    };
    const el = await opened();
    let changes = 0;
    el.addEventListener("lr-change", () => changes++);
    (part(el, "eyedropper-button") as HTMLButtonElement).click();
    el.remove();
    resolveSelection({ sRGBHex: "#00ff00" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;

    expect(signal?.aborted).to.equal(true);
    expect(el.value).to.equal("");
    expect(changes).to.equal(0);
  } finally {
    if (saved === undefined) delete globals.EyeDropper;
    else globals.EyeDropper = saved;
  }
});

// ---------------------------------------------------------------------------
// i18n
// ---------------------------------------------------------------------------

it("uses a .strings override for the trigger name and every slider value description", async () => {
  const el = await opened(
    html`<lr-color-picker value="#ff0000" opacity></lr-color-picker>`
  );
  el.strings = {
    colorPicker: "Sélecteur de couleur",
    colorPickerHueValue: "{hue} degrés",
    colorPickerOpacityValue: "{opacity} pour cent",
    colorPickerSaturationBrightnessValue: "S {saturation} L {brightness}",
  };
  await el.updateComplete;
  expect(part(el, "trigger").getAttribute("aria-label")).to.equal(
    "Sélecteur de couleur"
  );
  expect(part(el, "hue-slider-handle").getAttribute("aria-valuetext")).to.equal(
    "0 degrés"
  );
  expect(
    part(el, "opacity-slider-handle").getAttribute("aria-valuetext")
  ).to.equal("100 pour cent");
  expect(part(el, "grid-handle").getAttribute("aria-valuetext")).to.equal(
    "S 100 L 100"
  );
});

// ---------------------------------------------------------------------------
// accessibility
// ---------------------------------------------------------------------------

it("is accessible in its populated, open state", async () => {
  const el = await opened(html`
    <lr-color-picker
      label="Accent"
      hint="Used across every chart"
      opacity
      value="#3366ff"
      swatches="#ff0000;#00ff00;#0000ff"
    ></lr-color-picker>
  `);
  expect(count(el, "swatch")).to.equal(3);
  expect(count(el, "opacity-slider")).to.equal(1);
  expect(part(el, "panel").hidden).to.be.false;
  await expect(el).to.be.accessible();
});

it("leaves the closed, unconfigured render free of every opt-in surface", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="A"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  expect(el.opacity).to.be.false;
  expect(el.uppercase).to.be.false;
  expect(el.swatches).to.equal("");
  expect(el.open).to.be.false;
  expect(count(el, "opacity-slider")).to.equal(0);
  expect(count(el, "swatches")).to.equal(0);
  expect(part(el, "panel").hidden).to.be.true;
});

it("paints the live colour on both slider handles, not just the trigger and preview", async () => {
  // The stylesheet fills `[part~='slider-handle']` from `--lr-color-picker-swatch-color`, but that
  // property is only ever written inline on the trigger, the preview and each parsed palette
  // swatch. Nothing set it on the handles, so they fell through to the host's private transparent
  // default and the documented "live colour painted on ... slider handles" never rendered.
  const el = await opened(
    html`<lr-color-picker
      label="Accent"
      opacity
      value="#e11d48"
    ></lr-color-picker>`
  );
  // The preview paints the live colour on its ::after, so that pseudo-element -- not the preview
  // box itself, which stays on the checkerboard -- is the like-for-like baseline.
  const expected = getComputedStyle(
    part(el, "preview"),
    "::after"
  ).backgroundColor;
  expect(expected).to.equal("rgb(225, 29, 72)");
  for (const name of ["hue-slider-handle", "opacity-slider-handle"]) {
    const handle = part(el, name);
    const painted = getComputedStyle(handle).backgroundColor;
    expect(painted, name).to.not.equal("rgba(0, 0, 0, 0)");
    expect(painted, name).to.equal(expected);
  }
});

it("tracks a pointer drag across the grid and abandons it when the control becomes disabled", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" value="#ff0000"></lr-color-picker>`
  );
  const grid = part(el, "grid");
  const rect = grid.getBoundingClientRect();
  expect(rect.width > 0).to.be.true;
  const valueBeforeDrag = el.value;

  grid.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      pointerId: 31,
      clientX: rect.left,
      clientY: rect.top,
    })
  );
  await el.updateComplete;
  const atStart = el.value;

  window.dispatchEvent(
    new PointerEvent("pointermove", {
      pointerId: 31,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    })
  );
  await el.updateComplete;
  expect(el.value).to.not.equal(atStart);

  // A stray pointer id belongs to some other gesture and must not steer this drag.
  const duringDrag = el.value;
  window.dispatchEvent(
    new PointerEvent("pointermove", {
      pointerId: 99,
      clientX: rect.right,
      clientY: rect.bottom,
    })
  );
  await el.updateComplete;
  expect(el.value).to.equal(duringDrag);

  // Window listeners keep firing for a captured pointer, so disabling must end the drag itself.
  el.disabled = true;
  await el.updateComplete;
  window.dispatchEvent(
    new PointerEvent("pointermove", {
      pointerId: 31,
      clientX: rect.right,
      clientY: rect.bottom,
    })
  );
  await el.updateComplete;
  expect(el.value).to.equal(valueBeforeDrag);
});

it("commits a typed color on Enter and keeps the draft until then", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" value="#ff0000"></lr-color-picker>`
  );
  const field = part(el, "input") as HTMLInputElement;
  const publicInputs: InputEvent[] = [];
  el.addEventListener("input", (event) =>
    publicInputs.push(event as InputEvent)
  );

  field.value = "#00ff00";
  field.dispatchEvent(
    new InputEvent("input", { bubbles: true, composed: true, data: "0" })
  );
  await el.updateComplete;
  expect(el.value).to.equal("#ff0000");
  expect(publicInputs).to.have.lengthOf(0);

  const enter = new KeyboardEvent("keydown", {
    key: "Enter",
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  field.dispatchEvent(enter);
  await el.updateComplete;
  expect(enter.defaultPrevented).to.equal(true);
  expect(el.value.toLowerCase()).to.equal("#00ff00");
  expect(publicInputs).to.have.lengthOf(1);
  expect(publicInputs[0]!.target === el).to.equal(true);

  const ignored = new KeyboardEvent("keydown", {
    key: "a",
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  field.dispatchEvent(ignored);
  await el.updateComplete;
  expect(ignored.defaultPrevented).to.equal(false);
  expect(el.value.toLowerCase()).to.equal("#00ff00");
});

it("drops a consumer validity message through resetValidity()", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="A" value="#ff0000"></lr-color-picker>`
  )) as LyraColorPicker;
  el.setCustomValidity("Use a brand color");
  await el.updateComplete;
  expect(el.validity.customError).to.equal(true);
  expect(el.validationMessage).to.equal("Use a brand color");

  el.resetValidity();
  await el.updateComplete;
  expect(el.validity.customError).to.equal(false);
  expect(el.validationMessage).to.equal("");
});

it("honours preventDefault() on lr-show and lr-hide", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="Accent"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;

  el.addEventListener("lr-show", (event) => event.preventDefault(), {
    once: true,
  });
  (part(el, "trigger") as HTMLButtonElement).click();
  await el.updateComplete;
  expect(el.open, "a vetoed open never applies").to.be.false;
  expect(el.hasAttribute("open")).to.be.false;
  expect(part(el, "trigger").getAttribute("aria-expanded")).to.equal("false");

  el.open = true;
  await el.updateComplete;
  expect(el.open).to.be.true;

  el.addEventListener("lr-hide", (event) => event.preventDefault(), {
    once: true,
  });
  el.open = false;
  await el.updateComplete;
  expect(el.open, "a vetoed close stays open").to.be.true;
  expect(el.hasAttribute("open")).to.be.true;
});

it("keeps the reflected open attribute in step when a veto arrives through the attribute", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="Accent"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  el.addEventListener("lr-show", (event) => event.preventDefault());
  el.setAttribute("open", "");
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(
    el.hasAttribute("open"),
    "the attribute cannot outlive the vetoed property"
  ).to.be.false;
});

it("does not let a listener hold a disabled picker open", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="Accent" open></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  expect(el.open).to.be.true;
  el.addEventListener("lr-hide", (event) => event.preventDefault());
  el.disabled = true;
  await el.updateComplete;
  expect(el.open, "disablement closes the panel regardless of any veto").to.be
    .false;
});

it("makes lr-show/lr-hide cancelable and the after-events not", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="Accent"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  const seen: CustomEvent[] = [];
  for (const type of ["lr-show", "lr-after-show", "lr-hide", "lr-after-hide"]) {
    el.addEventListener(type, (event) => seen.push(event as CustomEvent));
  }
  const afterShow = oneEvent(el, "lr-after-show");
  el.open = true;
  await afterShow;
  el.open = false;
  await el.updateComplete;
  expect(seen.map((event) => event.type)).to.deep.equal([
    "lr-show",
    "lr-after-show",
    "lr-hide",
    "lr-after-hide",
  ]);
  expect(seen.map((event) => event.cancelable)).to.deep.equal([
    true,
    false,
    true,
    false,
  ]);
});

it("releases a top-layer promoted panel when switching to inline while open", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="transform: translateY(0); overflow: hidden; block-size: 60px">
      <lr-color-picker label="Accent" positioning-strategy="fixed"></lr-color-picker>
    </div>
  `);
  const el = wrapper.querySelector("lr-color-picker") as LyraColorPicker;
  el.open = true;
  await el.updateComplete;
  const panel = part(el, "panel");
  await waitUntil(() => panel.matches(":popover-open"), "the trapped panel is promoted");
  el.inline = true;
  await el.updateComplete;
  await waitUntil(() => !panel.matches(":popover-open"), "the inline switch releases the top layer");
  expect(panel.hasAttribute("popover")).to.equal(false);
  expect(panel.hasAttribute("data-lr-top-layer")).to.equal(false);
  expect(getComputedStyle(panel).position).to.not.equal("fixed");
  const host = el.getBoundingClientRect();
  const rect = panel.getBoundingClientRect();
  expect(rect.top).to.be.at.least(host.top - 0.5);
  expect(rect.left).to.be.at.least(host.left - 0.5);
  expect(rect.bottom).to.be.at.most(host.bottom + 0.5);
});

it('names the format action from its visible format and describes its localized purpose', async () => {
  const el = await opened(html`<lr-color-picker label="Accent"></lr-color-picker>`);
  const button = part(el, 'format-button');
  for (const description of ['Toggle color format', 'Changer le format de couleur']) {
    if (description !== 'Toggle color format') {
      el.strings = { colorPickerToggleFormat: description };
      await el.updateComplete;
    }
    expect(button.getAttribute('aria-description')).to.equal(description);
    await expectValidAriaRules(button, ['label-content-name-mismatch']);
    expect(accessibleName(button)).to.equal(button.textContent!.trim());
  }
  button.click();
  await el.updateComplete;
  expect(button.textContent!.trim()).to.equal('RGB');
  await expectValidAriaRules(button, ['label-content-name-mismatch']);
  expect(accessibleName(button)).to.equal('RGB');
});

it('leaves browser shortcuts and composition on every color editing surface', async () => {
  const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline opacity value="#112233ff"
    swatches="#112233;#aabbcc"></lr-color-picker>`);
  const before = el.value;
  for (const name of ['grid-handle', 'hue-slider-handle', 'opacity-slider-handle', 'swatch', 'input']) {
    const target = part(el, name);
    for (const modifier of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { isComposing: true }, { keyCode: 229 }]) {
      const key = name === 'input' ? 'Enter' : 'ArrowRight';
      const event = new KeyboardEvent('keydown', { key, ...modifier, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      expect(event.defaultPrevented, name).to.equal(false);
      expect(el.value).to.equal(before);
    }
  }
});

it('keeps a constrained color panel scrollable within both placement limits', async () => {
  const el = await opened();
  const panel = part(el, 'panel');
  panel.style.setProperty('--lr-positioner-available-block-size', '50px');
  panel.style.setProperty('--lr-positioner-available-inline-size', '90px');
  expect(getComputedStyle(panel).maxBlockSize).to.equal('50px');
  expect(getComputedStyle(panel).maxInlineSize).to.equal('90px');
});

it('discards a palette with an unreadable length', async () => {
  const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline></lr-color-picker>`);
  el.swatches = new Proxy(['#123456'], {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') throw new Error('unreadable');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  await el.updateComplete;
  expect(count(el, 'swatch')).to.equal(0);
});

it('reports each edit baseline and the initial value of a held-key commit', async () => {
  const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#336699"></lr-color-picker>`);
  const edits: { value: string; previousValue?: string }[] = [];
  const commits: unknown[] = [];
  el.addEventListener('lr-input', event => edits.push(event.detail));
  el.addEventListener('lr-change', event => commits.push(event.detail));
  const hue = part(el, 'hue-slider-handle');
  for (const repeat of [false, true]) hue.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat }));
  hue.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }));
  expect(edits.length).to.equal(2);
  expect(edits[0]!.previousValue).to.equal('#336699');
  expect(edits[1]!.previousValue).to.equal(edits[0]!.value);
  expect(commits).to.deep.equal([{ previousValue: '#336699', value: el.value }]);
});

for (const blocked of ['disabled', 'readonly'] as const) {
  it(`removes a rejected open attribute from a ${blocked} picker`, async () => {
    const el = await fixture<LyraColorPicker>(html`<lr-color-picker></lr-color-picker>`);
    el[blocked] = true;
    el.setAttribute('open', '');
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
    el[blocked] = false;
    await el.updateComplete;
    expect(el.open).to.equal(false);
  });
}

it('exposes readonly on each inline color slider', async () => {
  const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline opacity></lr-color-picker>`);
  for (const readonly of [false, true, false]) {
    el.readonly = readonly;
    await el.updateComplete;
    const sliders = Array.from(el.shadowRoot!.querySelectorAll('[role="slider"]'));
    expect(sliders.map(slider => slider.getAttribute('aria-readonly'))).to.deep.equal(Array(3).fill(String(readonly)));
  }
});

it('leaves swatch navigation inert when editing is disabled or readonly', async () => {
  const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#112233"
    swatches="#112233;#aabbcc"></lr-color-picker>`);
  for (const blocked of ['disabled', 'readonly'] as const) {
    el[blocked] = true;
    await el.updateComplete;
    for (const target of ['swatch', 'swatches']) {
      const arrow = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
      part(el, target).dispatchEvent(arrow);
      expect(el.value).to.equal('#112233');
      expect(arrow.defaultPrevented).to.equal(false);
    }
    el[blocked] = false;
  }
  await el.updateComplete;
  const next = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
  part(el, 'swatch').dispatchEvent(next);
  await el.updateComplete;
  expect(next.defaultPrevented).to.equal(true);
  expect(el.value).to.equal('#aabbcc');
  expect(parts(el, 'swatch')[1]!.getAttribute('aria-checked')).to.equal('true');
});

it("carries the Web Awesome component-named part aliases on the existing nodes", async () => {
  const el = await opened();
  expect(part(el, "format-button") === part(el, "format-button__button")).to.equal(true);
  expect(part(el, "trigger-container") === part(el, "form-control-input")).to.equal(true);
  const dropper = el.shadowRoot!.querySelector('[part~="eyedropper-button"]');
  if (dropper) expect(dropper.part.contains("eyedropper-button__button")).to.equal(true);
});

it('coalesces a repeated opening and honors readonly set during the request', async () => {
  const el = await fixture<LyraColorPicker>(html`<lr-color-picker></lr-color-picker>`);
  let requests = 0;
  el.addEventListener('lr-show', () => {
    if (++requests === 1) el.open = true;
    el.readonly = true;
  });
  el.open = true;
  await el.updateComplete;
  expect([requests, el.open, el.hasAttribute('open')]).to.deep.equal([1, false, false]);
});

it('offers the usable swatches of a sparse list with malformed and accessor-backed entries', async () => {
  const swatches: unknown[] = new Array(6);
  swatches[0] = '#ff0000';
  Object.defineProperty(swatches, '2', { enumerable: true, get: () => '#00ff00' });
  swatches[3] = ['#00ff00'];
  swatches[4] = null;
  swatches[5] = Object.defineProperty({ color: '#0000ff' }, 'label', { enumerable: true, get: () => 'Hidden' });
  const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline
    .swatches=${swatches as unknown as LyraColorPicker['swatches']}></lr-color-picker>`);
  await el.updateComplete;
  const shown = [...el.shadowRoot!.querySelectorAll('[part~="swatch"]')];
  expect(shown.length).to.equal(2);
  expect(shown.some((swatch) => swatch.getAttribute('aria-label')?.includes('Hidden'))).to.equal(false);
});
