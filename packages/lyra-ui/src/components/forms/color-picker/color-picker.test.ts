import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-color-picker.js';
import type { LyraColorPicker } from '../../lr-color-picker.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { part, parts, count, opened, press } from '../../../../test/color-picker-fixtures.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-color-picker', 'default-value');

// ---------------------------------------------------------------------------
// Form-control chrome (pre-existing contract, kept working)
// ---------------------------------------------------------------------------

it("renders a trigger button wired to the label and keeps the form value", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="Accent" value="#ff0000"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  const trigger = part(el, "trigger") as HTMLButtonElement;
  expect(trigger.localName).to.equal("button");
  expect(trigger.type).to.equal("button");
  expect(el.value).to.equal("#ff0000");
  const label = part(el, "form-control-label");
  expect(label.getAttribute("for")).to.equal(trigger.id);
  expect(trigger.id.length > 0).to.be.true;
  await expect(el).to.be.accessible();
});

it('rejects accessor-backed swatches without invoking them while retaining later safe entries', async () => {
  let colorReads = 0;
  const accessorBacked: Record<string, unknown> = { label: 'Unsafe' };
  Object.defineProperty(accessorBacked, 'color', {
    enumerable: true,
    get(): never {
      colorReads += 1;
      throw new Error('do not invoke swatch accessors');
    },
  });
  const el = (await fixture(html`<lr-color-picker inline></lr-color-picker>`)) as LyraColorPicker;
  el.swatches = [accessorBacked, { color: '#123456', label: 'Safe' }] as unknown as typeof el.swatches;
  await el.updateComplete;

  expect(colorReads).to.equal(0);
  expect(parts(el, 'swatch').map((swatch) => swatch.getAttribute('aria-label')))
    .to.deep.equal(['Safe']);
});

it('contains a throwing shadow-root activeElement getter while blurring', async () => {
  const el = (await fixture(html`<lr-color-picker></lr-color-picker>`)) as LyraColorPicker;
  const root = el.shadowRoot!;
  const prior = Object.getOwnPropertyDescriptor(root, 'activeElement');
  let unavailable = true;
  Object.defineProperty(root, 'activeElement', {
    configurable: true,
    get(): Element {
      if (unavailable) throw new TypeError('active element unavailable');
      return {} as Element;
    },
  });
  try {
    el.blur();
    unavailable = false;
    el.blur();
    expect(el.isConnected).to.equal(true);
  } finally {
    if (prior) Object.defineProperty(root, 'activeElement', prior);
    else delete (root as unknown as { activeElement?: unknown }).activeElement;
  }
});

it("exposes the label under both the form-control-label and label part tokens", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="Accent"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  const label = part(el, "form-control-label");
  expect(label.getAttribute("part")).to.contain("label");
});

it("renders errorText and an error slot, wiring aria-describedby to the rendered hint/error ids", async () => {
  const el = (await fixture(
    html`<lr-color-picker
      label="Accent"
      hint="Pick a brand color"
      error-text="Not a valid color"
    ></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  const trigger = part(el, "trigger");
  const errorPart = part(el, "error");
  const hintPart = part(el, "hint");

  expect(errorPart.hidden).to.be.false;
  expect(errorPart.textContent).to.contain("Not a valid color");
  const describedBy = (trigger.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter(Boolean);
  expect(describedBy).to.include(errorPart.id);
  expect(describedBy).to.include(hintPart.id);
});

it("hides the error part when errorText is unset and no error slot content is assigned", async () => {
  const el = (await fixture(
    html`<lr-color-picker></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  expect(part(el, "error").hidden).to.be.true;
});

it("shows a required-field asterisk after the label", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="Accent" required></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  expect(
    getComputedStyle(part(el, "form-control-label"), "::after").content
  ).to.contain("*");
});

it("keeps a live slotted label idref as the trigger and panel name while host aria-label still wins", async () => {
  const el = (await fixture(html`
    <lr-color-picker><span slot="label">Brand colour</span></lr-color-picker>
  `)) as LyraColorPicker;
  await el.updateComplete;
  const label = part(el, "form-control-label");
  const trigger = part(el, "trigger");
  const panel = part(el, "panel");
  expect(label.id.length > 0).to.equal(true);
  expect(trigger.getAttribute("aria-labelledby")).to.equal(label.id);
  expect(panel.getAttribute("aria-labelledby")).to.equal(label.id);
  expect(trigger.hasAttribute("aria-label")).to.equal(false);
  expect(panel.hasAttribute("aria-label")).to.equal(false);

  const slotted = el.querySelector('[slot="label"]') as HTMLElement;
  slotted.textContent = "Updated brand colour";
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  expect(slotted.textContent).to.equal("Updated brand colour");
  expect(trigger.getAttribute("aria-labelledby")).to.equal(label.id);
  expect(panel.getAttribute("aria-labelledby")).to.equal(label.id);

  el.setAttribute("aria-label", "Explicit picker name");
  await el.updateComplete;
  expect(trigger.getAttribute("aria-label")).to.equal("Explicit picker name");
  expect(panel.getAttribute("aria-label")).to.equal("Explicit picker name");
  expect(trigger.hasAttribute("aria-labelledby")).to.equal(false);
  expect(panel.hasAttribute("aria-labelledby")).to.equal(false);
});

it("treats an explicitly empty host aria-label as a suppressed name, not an absent one", async () => {
  const el = (await fixture(
    html`<lr-color-picker aria-label=""></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  const trigger = part(el, "trigger");
  const panel = part(el, "panel");
  // `aria-label=""` is the author saying "this control has no accessible name"; the localized
  // fallback must not quietly reinstate one, matching lr-otp-input.
  expect(trigger.getAttribute("aria-label")).to.equal(null);
  expect(trigger.hasAttribute("aria-labelledby")).to.equal(false);
  expect(panel.getAttribute("aria-label")).to.equal(null);
  expect(panel.hasAttribute("aria-labelledby")).to.equal(false);
});

it("keeps a rendered visible label naming the trigger through an empty host aria-label", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="Accent" aria-label=""></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  const label = part(el, "form-control-label");
  const trigger = part(el, "trigger");
  // Suppressing the host name must not orphan the visible label from the control it names.
  expect(trigger.getAttribute("aria-labelledby")).to.equal(label.id);
  expect(trigger.hasAttribute("aria-label")).to.equal(false);
});

it("shows slotted hint/label/error content on the very first render, not only after a later slotchange", async () => {
  const el = document.createElement("lr-color-picker") as LyraColorPicker;
  el.innerHTML =
    '<span slot="label">Accent</span><span slot="hint">Pick a color</span><span slot="error">Required</span>';
  document.body.append(el);
  await el.updateComplete;
  expect(part(el, "form-control-label").hidden, "label").to.be.false;
  expect(part(el, "hint").hidden, "hint").to.be.false;
  expect(part(el, "error").hidden, "error").to.be.false;
  el.remove();
});

it("keeps the black preview separate from the empty public default, validity, reset value, and FormData", async () => {
  const form = (await fixture(html`
    <form><lr-color-picker name="accent" required></lr-color-picker></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-color-picker") as LyraColorPicker;
  await el.updateComplete;

  el.show();
  await el.updateComplete;
  expect((part(el, "input") as HTMLInputElement).value).to.equal("#000000");
  expect(el.value).to.equal("");
  expect(new FormData(form).get("accent")).to.equal("");
  expect(el.checkValidity()).to.be.false;

  el.value = "#ff0000";
  await el.updateComplete;
  form.reset();
  await el.updateComplete;
  expect(el.value).to.equal("");
  expect(new FormData(form).get("accent")).to.equal("");
  expect(el.checkValidity()).to.be.false;
});

it("publishes pristine and user-invalid state on both accessibility owners and clears it again", async () => {
  const form = (await fixture(html`
    <form>
      <lr-color-picker label="Accent" name="accent" required></lr-color-picker>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-color-picker") as LyraColorPicker;
  await el.updateComplete;
  const shown = oneEvent(el, "lr-after-show");
  el.show();
  await shown;
  const trigger = part(el, "trigger");
  const input = part(el, "input");

  expect(trigger.getAttribute("aria-invalid")).to.equal("false");
  expect(input.getAttribute("aria-invalid")).to.equal("false");

  el.blur();
  await waitUntil(() => trigger.getAttribute("aria-invalid") === "true");
  expect(trigger.getAttribute("aria-invalid")).to.equal("true");
  expect(input.getAttribute("aria-invalid")).to.equal("true");

  el.value = "#ff0000";
  await el.updateComplete;
  expect(trigger.getAttribute("aria-invalid")).to.equal("false");
  expect(input.getAttribute("aria-invalid")).to.equal("false");

  el.setCustomValidity("Rejected colour");
  await el.updateComplete;
  expect(trigger.getAttribute("aria-invalid")).to.equal("true");
  expect(input.getAttribute("aria-invalid")).to.equal("true");
  el.setCustomValidity("");
  await el.updateComplete;
  expect(trigger.getAttribute("aria-invalid")).to.equal("false");

  form.reset();
  await el.updateComplete;
  expect(el.value).to.equal("");
  expect(trigger.getAttribute("aria-invalid")).to.equal("false");
  expect(input.getAttribute("aria-invalid")).to.equal("false");

  el.errorText = "Visible error";
  await el.updateComplete;
  expect(trigger.getAttribute("aria-invalid")).to.equal("true");
  expect(input.getAttribute("aria-invalid")).to.equal("true");
});

it("reportValidity marks an invalid picker for assistive technology", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="Accent" required></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  expect(part(el, "trigger").getAttribute("aria-invalid")).to.equal("false");
  expect(el.reportValidity()).to.equal(false);
  await el.updateComplete;
  expect(part(el, "trigger").getAttribute("aria-invalid")).to.equal("true");
  el.show();
  await el.updateComplete;
  expect(part(el, "input").getAttribute("aria-invalid")).to.equal("true");
});

it("uses only the canonical value attribute as its reset default", async () => {
  const form = (await fixture(html`
    <form>
      <lr-color-picker name="accent" value="#ff0000"></lr-color-picker>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-color-picker") as LyraColorPicker;
  await el.updateComplete;

  expect(el.defaultValue).to.equal("#ff0000");
  expect(el.value).to.equal("#ff0000");
  el.value = "#0000ff";
  await el.updateComplete;
  form.reset();
  await el.updateComplete;
  expect(el.value).to.equal("#ff0000");
  expect(new FormData(form).get("accent")).to.equal("#ff0000");
});

it("does not treat fictional default-value as a reset-default alias", async () => {
  const el = (await fixture(
    html`<lr-color-picker default-value="#00ff00"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  expect(el.defaultValue).to.equal("");
  expect(el.value).to.equal("");
});

it("treats a null value assignment as clearing the field rather than throwing", async () => {
  const el = (await fixture(
    html`<lr-color-picker value="#ff0000"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  expect(el.value).to.equal("#ff0000");
  el.value = null;
  await el.updateComplete;
  expect(el.value).to.equal("");
});

it("reflects with-label and with-hint as SSR slot-presence hints", async () => {
  const el = (await fixture(html`
    <lr-color-picker with-label with-hint>
      <span slot="label">Accent</span>
      <span slot="hint">Choose a colour</span>
    </lr-color-picker>
  `)) as LyraColorPicker;
  await el.updateComplete;

  expect(el.withLabel).to.equal(true);
  expect(el.withHint).to.equal(true);
  expect(el.getAttribute("with-label")).to.equal("");
  expect(el.getAttribute("with-hint")).to.equal("");
  expect(part(el, "form-control-label").hidden).to.equal(false);
  expect(part(el, "hint").hidden).to.equal(false);
});

it("forwards host click/focus/blur and suppresses click when effectively disabled", async () => {
  const form = (await fixture(html`
    <form>
      <fieldset><lr-color-picker></lr-color-picker></fieldset>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-color-picker") as LyraColorPicker;
  const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
  await el.updateComplete;
  const trigger = part(el, "trigger");
  let clicks = 0;
  trigger.addEventListener("click", () => clicks++);

  el.click();
  expect(clicks).to.equal(1);
  el.focus();
  expect(el.shadowRoot!.activeElement === trigger).to.be.true;
  el.blur();
  expect(el.shadowRoot!.activeElement === trigger).to.be.false;

  fieldset.disabled = true;
  await el.updateComplete;
  el.click();
  expect(clicks).to.equal(1);
});

it("keeps direct and fieldset-disabled inline pickers out of programmatic focus", async () => {
  const direct = (await fixture(
    html`<lr-color-picker inline disabled label="Direct"></lr-color-picker>`
  )) as LyraColorPicker;
  direct.focus();
  expect(direct.shadowRoot!.activeElement === null).to.equal(true);

  const form = (await fixture(html`
    <form>
      <fieldset disabled>
        <lr-color-picker inline label="Inherited"></lr-color-picker>
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const inherited = form.querySelector("lr-color-picker") as LyraColorPicker;
  await inherited.updateComplete;
  inherited.focus();
  expect(inherited.shadowRoot!.activeElement === null).to.equal(true);
});

it("visually marks direct and fieldset-cascaded disabled state across every pointer surface", async () => {
  const form = (await fixture(html`
    <form>
      <fieldset disabled>
        <lr-color-picker></lr-color-picker>
        <lr-color-picker inline opacity swatches="#ff0000"></lr-color-picker>
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const [trigger, el] = [...form.querySelectorAll("lr-color-picker")] as [LyraColorPicker, LyraColorPicker];
  await trigger.updateComplete;
  await el.updateComplete;
  expect(getComputedStyle(el).opacity).to.equal(
    getComputedStyle(el).getPropertyValue("--lr-opacity-disabled").trim()
  );
  const pointerParts = [
    "grid",
    "grid-handle",
    "hue-slider",
    "hue-slider-handle",
    "opacity-slider",
    "opacity-slider-handle",
    "input",
    "format-button",
    "swatch",
  ];
  expect(getComputedStyle(part(trigger, "trigger")).cursor).to.equal("not-allowed");
  for (const name of pointerParts) {
    expect(
      getComputedStyle(part(el, name)).cursor,
      `fieldset ${name}`
    ).to.equal("not-allowed");
  }

  (form.querySelector("fieldset") as HTMLFieldSetElement).disabled = false;
  el.disabled = true;
  trigger.disabled = true;
  await trigger.updateComplete;
  await el.updateComplete;
  expect(getComputedStyle(part(trigger, "trigger")).cursor).to.equal("not-allowed");
  for (const name of pointerParts) {
    expect(getComputedStyle(part(el, name)).cursor, `direct ${name}`).to.equal(
      "not-allowed"
    );
  }
});

it('defaults to size "m", scales the visible swatch, and keeps every trigger at the shared hit-area floor', async () => {
  const expected: Record<string, string> = {
    "2xs": "20px",
    xs: "24px",
    s: "32px",
    m: "36px",
    l: "40px",
    xl: "56px",
  };
  const defaultEl = (await fixture(
    html`<lr-color-picker></lr-color-picker>`
  )) as LyraColorPicker;
  expect(defaultEl.size).to.equal("m");
  for (const [size, px] of Object.entries(expected)) {
    const el = (await fixture(
      html`<lr-color-picker size=${size} aria-label="Color"></lr-color-picker>`
    )) as LyraColorPicker;
    await el.updateComplete;
    const trigger = part(el, "trigger");
    expect(
      trigger.getBoundingClientRect().width,
      `target width size=${size}`
    ).to.be.at.least(36);
    expect(
      trigger.getBoundingClientRect().height,
      `target height size=${size}`
    ).to.be.at.least(36);
    expect(
      getComputedStyle(trigger, "::before").blockSize,
      `visible block-size size=${size}`
    ).to.equal(px);
    expect(
      getComputedStyle(trigger, "::before").inlineSize,
      `visible inline-size size=${size}`
    ).to.equal(px);
  }
});

it("accepts the Web Awesome size spellings, rendering small/medium/large as s/m/l", async () => {
  const pairs: ReadonlyArray<readonly [string, string]> = [
    ["small", "s"],
    ["medium", "m"],
    ["large", "l"],
  ];
  for (const [alias, step] of pairs) {
    const aliasEl = (await fixture(
      html`<lr-color-picker size=${alias} aria-label="Color"></lr-color-picker>`
    )) as LyraColorPicker;
    const stepEl = (await fixture(
      html`<lr-color-picker size=${step} aria-label="Color"></lr-color-picker>`
    )) as LyraColorPicker;
    await aliasEl.updateComplete;
    await stepEl.updateComplete;
    expect(
      getComputedStyle(part(aliasEl, "trigger"), "::before").blockSize,
      `block-size for ${alias}`
    ).to.equal(getComputedStyle(part(stepEl, "trigger"), "::before").blockSize);
    expect(
      getComputedStyle(part(aliasEl, "trigger"), "::before").inlineSize,
      `inline-size for ${alias}`
    ).to.equal(
      getComputedStyle(part(stepEl, "trigger"), "::before").inlineSize
    );
  }
});

it("lets a consumer hover rule override the trigger part without important", async () => {
  const frame = (await fixture(html`
    <div>
      <style>
        lr-color-picker::part(trigger):hover {
          border-color: rgb(1, 2, 3);
        }
      </style>
      <lr-color-picker label="A"></lr-color-picker>
    </div>
  `)) as HTMLElement;
  const el = frame.querySelector("lr-color-picker") as LyraColorPicker;
  const trigger = part(el, "trigger");
  try {
    await hoverUntilMatched(trigger, "trigger never received the pointer hover state");
    await waitUntil(
      () => getComputedStyle(trigger).borderColor === "rgb(1, 2, 3)",
      "consumer hover rule never rendered",
    );
  } finally {
    await resetMouse();
  }
});

it("declares a non-zero transition on the trigger border so hover paint eases like lr-button", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="A"></lr-color-picker>`
  )) as LyraColorPicker;
  const computed = getComputedStyle(part(el, "trigger"));
  expect(computed.transitionDuration).to.not.equal("0s");
  expect(computed.transitionProperty).to.include("border-color");
});

it("leaves the resting trigger border colour unchanged (unset-regression)", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="A"></lr-color-picker>`
  )) as LyraColorPicker;
  expect(getComputedStyle(part(el, "trigger")).borderTopColor).to.equal("rgba(0, 0, 0, 0)");
});

it("renders the resting trigger border unchanged when --lr-color-picker-border-color is unset", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="A"></lr-color-picker>`
  )) as LyraColorPicker;
  const sharedBorder = getComputedStyle(el)
    .getPropertyValue("--lr-color-border")
    .trim();
  const probe = document.createElement("div");
  probe.style.color = sharedBorder;
  el.shadowRoot!.appendChild(probe);
  const resolvedBorder = getComputedStyle(probe).color;
  probe.remove();

  expect(
    getComputedStyle(part(el, "trigger"), "::before").borderTopColor
  ).to.equal(resolvedBorder);
});

it("themes the resting trigger border through --lr-color-picker-border-color", async () => {
  const el = (await fixture(html`
    <lr-color-picker
      label="A"
      style="--lr-color-picker-border-color: rgb(1, 2, 3);"
    ></lr-color-picker>
  `)) as LyraColorPicker;
  expect(
    getComputedStyle(part(el, "trigger"), "::before").borderTopColor
  ).to.equal("rgb(1, 2, 3)");
});

it("paints no box-shadow on the trigger by default", async () => {
  const el = (await fixture(
    html`<lr-color-picker label="A"></lr-color-picker>`
  )) as LyraColorPicker;
  expect(getComputedStyle(part(el, "trigger")).boxShadow).to.equal("none");
});

it("paints the shared focus-halo hook on the focused trigger", async () => {
  const el = (await fixture(html`
    <lr-color-picker
      label="A"
      style="--lr-form-control-focus-shadow: 0 0 0 3px rgb(20, 22, 24);"
    ></lr-color-picker>
  `)) as LyraColorPicker;
  (part(el, "trigger") as HTMLButtonElement).focus();
  await waitUntil(
    () => getComputedStyle(part(el, "trigger")).boxShadow.includes("rgb(20, 22, 24)"),
    "the focused trigger never painted the halo",
  );
});

// ---------------------------------------------------------------------------
// format / uppercase / value round-tripping
// ---------------------------------------------------------------------------

it("defaults to lowercase hex and normalizes any parseable input to it", async () => {
  const el = (await fixture(
    html`<lr-color-picker value="#FF0000"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  expect(el.format).to.equal("hex");
  expect(el.value).to.equal("#ff0000");

  el.value = "red";
  await el.updateComplete;
  expect(el.value).to.equal("#ff0000");

  el.value = "rgb(0, 128, 255)";
  await el.updateComplete;
  expect(el.value).to.equal("#0080ff");
});

it("serializes the value in the requested format", async () => {
  const el = (await fixture(
    html`<lr-color-picker value="#ff0000"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;

  el.format = "rgb";
  await el.updateComplete;
  expect(el.value).to.equal("rgb(255, 0, 0)");

  el.format = "hsl";
  await el.updateComplete;
  expect(el.value).to.equal("hsl(0, 100%, 50%)");

  el.format = "hsv";
  await el.updateComplete;
  expect(el.value).to.equal("hsv(0, 100%, 100%)");

  el.format = "hex";
  await el.updateComplete;
  expect(el.value).to.equal("#ff0000");
});

it("parses every format it can emit, so a value survives a round trip", async () => {
  const el = (await fixture(
    html`<lr-color-picker></lr-color-picker>`
  )) as LyraColorPicker;
  for (const input of [
    "hsl(0, 100%, 50%)",
    "hsv(0, 100%, 100%)",
    "rgb(255, 0, 0)",
    "#f00",
    "rgb(255 0 0)",
  ]) {
    el.value = input;
    await el.updateComplete;
    expect(el.value, input).to.equal("#ff0000");
  }
});

it("resolves an hsl() value to the channels the browser computes, in every output format", async () => {
  // In exact arithmetic the green and blue channels of hsl(0, 100%, 95%) are 229.5. The browser
  // rounds that up to 230 (#ffe6e6); the picker follows it instead of landing on 229.
  const el = (await fixture(
    html`<lr-color-picker value="hsl(0, 100%, 95%)"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  expect(el.value).to.equal("#ffe6e6");

  el.format = "rgb";
  await el.updateComplete;
  expect(el.value).to.equal("rgb(255, 230, 230)");

  // Exact .5 channels the browser rounds down are followed the same way.
  el.value = "hsl(170, 80%, 50%)";
  await el.updateComplete;
  expect(el.value).to.equal("rgb(26, 230, 195)");
});

it("uppercases the serialized value when uppercase is set", async () => {
  const el = (await fixture(
    html`<lr-color-picker value="#ff00aa" uppercase></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  expect(el.value).to.equal("#FF00AA");
  el.format = "rgb";
  await el.updateComplete;
  expect(el.value).to.equal("RGB(255, 0, 170)");
});

it("exposes getFormattedValue() for a format other than the active one", async () => {
  const el = (await fixture(
    html`<lr-color-picker value="#ff0000"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  expect(el.getFormattedValue("rgb")).to.equal("rgb(255, 0, 0)");
  expect(el.getFormattedValue("hsla")).to.equal("hsla(0, 100%, 50%, 1.00)");
  expect(el.getFormattedValue("hexa")).to.equal("#ff0000ff");
  expect(el.value).to.equal("#ff0000");
});

it("exposes getHexString() for percent-scaled HSV and optional alpha", async () => {
  const el = (await fixture(
    html`<lr-color-picker uppercase></lr-color-picker>`
  )) as LyraColorPicker;
  expect(el.getHexString(0, 100, 100)).to.equal("#FF0000");
  expect(el.getHexString(120, 100, 100, 50)).to.equal("#00FF0080");
  expect(el.getHexString(Number.NaN, Number.POSITIVE_INFINITY, -1)).to.equal(
    "#000000"
  );
});

it("keeps an unparseable value verbatim instead of silently replacing it", async () => {
  const el = (await fixture(
    html`<lr-color-picker value="#ff0000"></lr-color-picker>`
  )) as LyraColorPicker;
  await el.updateComplete;
  el.value = "not-a-color";
  await el.updateComplete;
  expect(el.value).to.equal("not-a-color");
  expect(el.getFormattedValue("hex")).to.equal("#ff0000");
});

it("cycles the format with the format toggle and reports the active format on the button", async () => {
  const el = await opened();
  const button = part(el, "format-button") as HTMLButtonElement;
  expect(button.textContent!.trim()).to.equal("HEX");
  button.click();
  await el.updateComplete;
  expect(el.format).to.equal("rgb");
  expect(part(el, "format-button").textContent!.trim()).to.equal("RGB");
});

it('omits the format toggle when without-format-toggle is set and reflects only without-format-toggle', async () => {
  const el = await opened(
    html`<lr-color-picker label="A" without-format-toggle></lr-color-picker>`
  );
  expect(count(el, 'format-button')).to.equal(0);
  expect([
    el.withoutFormatToggle,
    el.noFormatToggle,
    el.hasAttribute('without-format-toggle'),
    el.hasAttribute('no-format-toggle'),
  ]).to.deep.equal([true, true, true, false]);
});

it('also omits the format toggle for Shoelace no-format-toggle and syncs without reflecting a second attribute', async () => {
  const el = await opened(
    html`<lr-color-picker label="A" no-format-toggle></lr-color-picker>`
  );
  expect([el.withoutFormatToggle, el.noFormatToggle, el.hasAttribute('without-format-toggle')]).to.deep.equal([
    true, true, true,
  ]);
  expect(count(el, 'format-button')).to.equal(0);

  const fresh = await opened(html`<lr-color-picker label="B"></lr-color-picker>`);
  expect(count(fresh, 'format-button')).to.equal(1);
  fresh.noFormatToggle = true;
  await fresh.updateComplete;
  expect([
    fresh.withoutFormatToggle,
    fresh.noFormatToggle,
    fresh.hasAttribute('without-format-toggle'),
    fresh.hasAttribute('no-format-toggle'),
  ]).to.deep.equal([true, true, true, false]);
  expect(count(fresh, 'format-button')).to.equal(0);

  fresh.withoutFormatToggle = false;
  await fresh.updateComplete;
  expect([
    fresh.withoutFormatToggle,
    fresh.noFormatToggle,
    fresh.hasAttribute('without-format-toggle'),
    fresh.hasAttribute('no-format-toggle'),
  ]).to.deep.equal([false, false, false, false]);
  expect(count(fresh, 'format-button')).to.equal(1);
});

it("exposes the upstream button subparts and unprefixed sizing hooks", async () => {
  const globals = window as unknown as { EyeDropper?: unknown };
  const saved = globals.EyeDropper;
  try {
    globals.EyeDropper = class {
      open(): Promise<{ sRGBHex: string }> {
        return Promise.resolve({ sRGBHex: "#000000" });
      }
    };
    const el = await opened(html`
      <lr-color-picker
        label="A"
        swatches="#ff0000"
        style="
          --grid-width: 222px;
          --grid-height: 111px;
          --grid-handle-size: 18px;
          --slider-height: 14px;
          --slider-handle-size: 22px;
          --swatch-size: 26px;
        "
      ></lr-color-picker>
    `);

    for (const name of [
      "format-button__base",
      "format-button__start",
      "format-button__prefix",
      "format-button__label",
      "format-button__end",
      "format-button__suffix",
      "format-button__caret",
      "eyedropper-button__base",
      "eyedropper-button__start",
      "eye-dropper-button__prefix",
      "eyedropper-button__label",
      "eyedropper-button__end",
      "eye-dropper-button__suffix",
      "eyedropper-button__caret",
      "eye-dropper-button",
    ])
      expect(count(el, name), name).to.be.greaterThan(0);

    expect(getComputedStyle(part(el, "grid")).inlineSize).to.equal("222px");
    expect(getComputedStyle(part(el, "grid")).blockSize).to.equal("111px");
    expect(getComputedStyle(part(el, "grid-handle")).inlineSize).to.equal(
      "18px"
    );
    expect(
      getComputedStyle(part(el, "hue-slider"), "::before").blockSize
    ).to.equal("14px");
    expect(getComputedStyle(part(el, "hue-slider-handle")).inlineSize).to.equal(
      "22px"
    );
    expect(getComputedStyle(part(el, "swatch")).inlineSize).to.equal("26px");
  } finally {
    if (saved === undefined) delete globals.EyeDropper;
    else globals.EyeDropper = saved;
  }
});

// ---------------------------------------------------------------------------
// opacity
// ---------------------------------------------------------------------------

it("renders no opacity slider and drops alpha unless opacity is enabled", async () => {
  const el = await opened(
    html`<lr-color-picker
      label="A"
      value="rgba(255, 0, 0, 0.5)"
    ></lr-color-picker>`
  );
  expect(count(el, "opacity-slider")).to.equal(0);
  expect(el.value).to.equal("#ff0000");
});

it("keeps the alpha channel and renders an opacity slider when opacity is enabled", async () => {
  const el = await opened(
    html`<lr-color-picker
      label="A"
      opacity
      value="rgba(255, 0, 0, 0.5)"
    ></lr-color-picker>`
  );
  expect(count(el, "opacity-slider")).to.equal(1);
  expect(el.value).to.equal("#ff000080");

  el.format = "rgb";
  await el.updateComplete;
  expect(el.value).to.equal("rgba(255, 0, 0, 0.50)");
});

it("gives the opacity slider a real slider role with a full value contract", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" opacity value="#ff0000"></lr-color-picker>`
  );
  const handle = part(el, "opacity-slider-handle");
  expect(handle.getAttribute("role")).to.equal("slider");
  expect(handle.getAttribute("aria-valuemin")).to.equal("0");
  expect(handle.getAttribute("aria-valuemax")).to.equal("100");
  expect(handle.getAttribute("aria-valuenow")).to.equal("100");
  expect((handle.getAttribute("aria-valuetext") ?? "").length > 0).to.be.true;
  expect((handle.getAttribute("aria-label") ?? "").length > 0).to.be.true;

  press(handle, "ArrowLeft");
  await el.updateComplete;
  expect(
    part(el, "opacity-slider-handle").getAttribute("aria-valuenow")
  ).to.equal("99");
});

it("moves the opacity slider with vertical arrows, Home/End, and the shift multiplier, ignoring unrelated keys", async () => {
  const el = await opened(
    html`<lr-color-picker
      label="A"
      opacity
      value="rgba(255, 0, 0, 0.5)"
    ></lr-color-picker>`
  );
  expect(
    part(el, "opacity-slider-handle").getAttribute("aria-valuenow")
  ).to.equal("50");

  press(part(el, "opacity-slider-handle"), "ArrowUp");
  await el.updateComplete;
  expect(
    part(el, "opacity-slider-handle").getAttribute("aria-valuenow")
  ).to.equal("51");

  press(part(el, "opacity-slider-handle"), "ArrowDown", true);
  await el.updateComplete;
  expect(
    part(el, "opacity-slider-handle").getAttribute("aria-valuenow")
  ).to.equal("41");

  press(part(el, "opacity-slider-handle"), "End");
  await el.updateComplete;
  expect(
    part(el, "opacity-slider-handle").getAttribute("aria-valuenow")
  ).to.equal("100");

  press(part(el, "opacity-slider-handle"), "Home");
  await el.updateComplete;
  expect(
    part(el, "opacity-slider-handle").getAttribute("aria-valuenow")
  ).to.equal("0");

  const before = el.value;
  press(part(el, "opacity-slider-handle"), "a");
  await el.updateComplete;
  expect(el.value).to.equal(before);
});

it("flips the opacity gradient direction under RTL", async () => {
  const wrapper = (await fixture(html`
    <div dir="rtl">
      <lr-color-picker label="A" opacity value="#ff0000"></lr-color-picker>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-color-picker") as LyraColorPicker;
  el.open = true;
  await el.updateComplete;
  const gradient = getComputedStyle(
    part(el, "opacity-slider")
  ).getPropertyValue("--lr-color-picker-opacity-gradient");
  expect(gradient).to.contain("to left");
});

// ---------------------------------------------------------------------------
// swatches
// ---------------------------------------------------------------------------

it("accepts a semicolon-separated swatch string, an array, and labelled objects", async () => {
  const el = await opened(
    html`<lr-color-picker
      label="A"
      swatches="#ff0000; #00ff00 ;#0000ff"
    ></lr-color-picker>`
  );
  expect(count(el, "swatch")).to.equal(3);

  el.swatches = ["#ff0000", "#00ff00"];
  await el.updateComplete;
  expect(count(el, "swatch")).to.equal(2);

  el.swatches = [{ color: "#ff0000", label: "Brand red" }];
  await el.updateComplete;
  expect(parts(el, "swatch")[0]!.getAttribute("aria-label")).to.equal(
    "Brand red"
  );
});

it('falls back to the localized color name for an explicitly empty swatch label', async () => {
  const el = await opened();
  el.swatches = [{ color: '#ff0000', label: '' }];
  await el.updateComplete;

  const swatch = parts(el, 'swatch')[0]!;
  expect(swatch.getAttribute('aria-label')?.trim().length).to.be.greaterThan(0);
  await expect(el).to.be.accessible();
});

it("renders no swatch container at all when swatches is unset", async () => {
  const el = await opened();
  expect(count(el, "swatches")).to.equal(0);
  expect(count(el, "swatch")).to.equal(0);
});

it("selects a swatch on click and marks the active one with more than colour alone", async () => {
  const el = await opened(
    html`<lr-color-picker
      label="A"
      swatches="#ff0000;#00ff00"
    ></lr-color-picker>`
  );
  const [red, green] = parts(el, "swatch") as [HTMLElement, HTMLElement];
  expect(red.getAttribute("aria-checked")).to.equal("false");

  const changed = oneEvent(el, "lr-change");
  green.click();
  const event = await changed;
  expect((event as CustomEvent<{ value: string }>).detail.value).to.equal(
    "#00ff00"
  );
  await el.updateComplete;
  expect(el.value).to.equal("#00ff00");
  expect(parts(el, "swatch")[1]!.getAttribute("aria-checked")).to.equal("true");
  expect(parts(el, "swatch")[0]!.getAttribute("aria-checked")).to.equal(
    "false"
  );
});
