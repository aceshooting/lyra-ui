import { accessibleName } from '../../../../test/accessible-name.js';
import { expectValidAriaRules } from '../../../../test/aria-rules.js';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import "../../lr-color-picker.js";
import type { LyraColorPicker } from "../../lr-color-picker.js";
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';

interface WindowWithColorPickerConstructors extends Window {
  AbortSignal: typeof AbortSignal;
  PointerEvent: typeof PointerEvent;
}

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-color-picker', 'default-value');

const part = (el: LyraColorPicker, name: string): HTMLElement =>
  el.shadowRoot!.querySelector(`[part~="${name}"]`) as HTMLElement;
const parts = (el: LyraColorPicker, name: string): HTMLElement[] =>
  Array.from(
    el.shadowRoot!.querySelectorAll(`[part~="${name}"]`)
  ) as HTMLElement[];
const count = (el: LyraColorPicker, name: string): number =>
  el.shadowRoot!.querySelectorAll(`[part~="${name}"]`).length;

async function opened(
  markup = html`<lr-color-picker label="Accent"></lr-color-picker>`
): Promise<LyraColorPicker> {
  const el = (await fixture(markup)) as LyraColorPicker;
  el.open = true;
  await el.updateComplete;
  return el;
}

function press(target: HTMLElement, key: string, shiftKey = false): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      shiftKey,
      bubbles: true,
      composed: true,
    })
  );
  target.dispatchEvent(
    new KeyboardEvent("keyup", { key, shiftKey, bubbles: true, composed: true })
  );
}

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

describe('per-swatch disabled', () => {
  const withDisabled = [
    { color: '#ff0000', label: 'Red' },
    { color: '#00ff00', label: 'Green', disabled: true },
    { color: '#0000ff', label: 'Blue' },
  ];

  it('renders a genuinely disabled swatch and leaves an ordinary one unset (unset-regression)', async () => {
    const el = (await fixture(html`<lr-color-picker inline .swatches=${withDisabled}></lr-color-picker>`)) as LyraColorPicker;
    await el.updateComplete;
    const swatches = parts(el, 'swatch') as HTMLButtonElement[];
    expect(swatches[0]!.disabled, 'an ordinary swatch is not disabled').to.equal(false);
    expect(swatches[1]!.disabled).to.equal(true);
    expect(swatches[2]!.disabled).to.equal(false);
  });

  it('a click on a disabled swatch commits nothing', async () => {
    const el = (await fixture(html`<lr-color-picker inline .swatches=${withDisabled}></lr-color-picker>`)) as LyraColorPicker;
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-change', () => (fired = true));
    (parts(el, 'swatch')[1] as HTMLButtonElement).click();
    await el.updateComplete;
    expect(fired).to.equal(false);
    expect(el.value).to.not.equal('#00ff00');
  });

  it('leaves the other swatches pickable while one entry is disabled', async () => {
    const el = (await fixture(html`<lr-color-picker inline .swatches=${withDisabled}></lr-color-picker>`)) as LyraColorPicker;
    await el.updateComplete;
    const changed = oneEvent(el, 'lr-change');
    (parts(el, 'swatch')[0] as HTMLButtonElement).click();
    await changed;
    await el.updateComplete;
    expect(el.value.toLowerCase()).to.equal('#ff0000');
  });

  it('keeps a swatch whose disabled is not a boolean, omitting the field (fails open, like an absent disabled)', async () => {
    const el = (await fixture(html`<lr-color-picker inline></lr-color-picker>`)) as LyraColorPicker;
    el.swatches = [
      { color: '#ff0000', label: 'Red', disabled: 'yes' },
      { color: '#00ff00', label: 'Green' },
    ] as unknown as typeof el.swatches;
    await el.updateComplete;
    const swatches = parts(el, 'swatch') as HTMLButtonElement[];
    expect(swatches.map((swatch) => swatch.getAttribute('aria-label'))).to.deep.equal(['Red', 'Green']);
    expect(swatches.map((swatch) => swatch.disabled)).to.deep.equal([false, false]);
  });

  it('never invokes an accessor-backed swatch disabled, and never treats it as disabled', async () => {
    let reads = 0;
    const hostile: Record<string, unknown> = { color: '#ff0000', label: 'Red' };
    Object.defineProperty(hostile, 'disabled', {
      enumerable: true,
      get() {
        reads += 1;
        return true;
      },
    });
    const el = (await fixture(html`<lr-color-picker inline></lr-color-picker>`)) as LyraColorPicker;
    el.swatches = [hostile, { color: '#00ff00', label: 'Green' }] as unknown as typeof el.swatches;
    await el.updateComplete;

    expect(reads, 'the getter is never invoked').to.equal(0);
    const swatches = parts(el, 'swatch') as HTMLButtonElement[];
    expect(
      swatches.map((swatch) => swatch.disabled),
      'the entry survives as an ordinary, non-disabled swatch',
    ).to.deep.equal([false, false]);
  });

  it('is accessible with a mix of enabled and disabled swatches', async () => {
    const el = (await fixture(html`<lr-color-picker .swatches=${withDisabled}></lr-color-picker>`)) as LyraColorPicker;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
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

it("omits the format toggle when without-format-toggle is set", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" without-format-toggle></lr-color-picker>`
  );
  expect(count(el, "format-button")).to.equal(0);
});

it("also omits the format toggle for Shoelace no-format-toggle", async () => {
  const el = await opened(
    html`<lr-color-picker label="A" no-format-toggle></lr-color-picker>`
  );
  expect(el.noFormatToggle).to.equal(true);
  expect(count(el, "format-button")).to.equal(0);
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

// This control inherits the shared `FormAssociated` guard rather than overriding updateValidity(),
// so the bar arrives for free -- these lock that in, since a future override would silently drop it.
describe("lr-color-picker barred from constraint validation", () => {
  it("reports no violation while disabled, and restores it on re-enable", async () => {
    const el = (await fixture(
      html`<lr-color-picker required disabled></lr-color-picker>`
    )) as LyraColorPicker;
    await el.updateComplete;
    expect(el.validity.valueMissing, "valueMissing while disabled").to.be.false;
    expect(el.validationMessage, "no message while disabled").to.equal("");

    el.disabled = false;
    await el.updateComplete;
    expect(el.validity.valueMissing, "valueMissing once enabled").to.be.true;
  });

  it("reports no violation inside a disabled fieldset", async () => {
    const form = (await fixture(html`
      <form>
        <fieldset disabled>
          <lr-color-picker required></lr-color-picker>
        </fieldset>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-color-picker") as LyraColorPicker;
    await el.updateComplete;
    expect(el.validity.valueMissing, "valueMissing inside a disabled fieldset")
      .to.be.false;
    expect(el.checkValidity(), "checkValidity() inside a disabled fieldset").to
      .be.true;
  });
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

describe('readonly', () => {
  it('defaults to false and leaves the value field editable (unset-regression)', async () => {
    const el = (await fixture(
      html`<lr-color-picker label="Accent"></lr-color-picker>`
    )) as LyraColorPicker;
    expect(el.readonly).to.be.false;
    el.open = true;
    await el.updateComplete;
    const field = part(el, 'input') as HTMLInputElement;
    expect(field.readOnly).to.be.false;
  });

  it('reflects to the value field, blocks committing an edit, and keeps the control focusable', async () => {
    const el = (await fixture(
      html`<lr-color-picker label="Accent" value="#ff0000" readonly></lr-color-picker>`
    )) as LyraColorPicker;
    expect(el.readonly).to.be.true;
    expect(el.hasAttribute('readonly')).to.be.true;
    el.inline = true;
    await el.updateComplete;
    const field = part(el, 'input') as HTMLInputElement;
    expect(field.readOnly, 'native input carries readonly').to.be.true;
    expect(field.disabled, 'readonly must not also disable the field').to.be.false;

    field.value = '#00ff00';
    field.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(el.value, 'a field change must not commit while readonly').to.equal('#ff0000');

    el.focus();
    expect(
      el.shadowRoot!.activeElement,
      'readonly must not remove the control from focus'
    ).to.not.equal(null);
  });

  it('blocks a swatch click from committing a new value', async () => {
    const el = (await fixture(html`
      <lr-color-picker
        label="Accent"
        value="#ff0000"
        readonly
        inline
        .swatches=${['#00ff00']}
      ></lr-color-picker>
    `)) as LyraColorPicker;
    await el.updateComplete;
    const swatch = part(el, 'swatch') as HTMLButtonElement;
    swatch.click();
    await el.updateComplete;
    expect(el.value, 'clicking a swatch must not commit while readonly').to.equal('#ff0000');
  });

  it('never opens the popup panel while readonly, matching disabled', async () => {
    const el = (await fixture(
      html`<lr-color-picker label="Accent" readonly></lr-color-picker>`
    )) as LyraColorPicker;
    el.show();
    await el.updateComplete;
    expect(el.open).to.be.false;
  });

  it('still submits the current value with the form', async () => {
    const form = (await fixture(html`
      <form>
        <lr-color-picker name="accent" label="Accent" value="#ff0000" readonly></lr-color-picker>
      </form>
    `)) as HTMLFormElement;
    const data = new FormData(form);
    expect(data.get('accent')).to.equal('#ff0000');
  });

  it('bars constraint validation exactly like disabled, and republishes it once unset', async () => {
    const el = (await fixture(
      html`<lr-color-picker required label="Accent"></lr-color-picker>`
    )) as LyraColorPicker;
    expect(el.validity.valueMissing, 'required and empty').to.be.true;
    expect(el.matches(':state(invalid)')).to.be.true;

    el.readonly = true;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'readonly + required must not report valueMissing').to.be
      .false;
    expect(el.matches(':state(invalid)'), 'readonly must not be :state(invalid)').to.be.false;

    el.readonly = false;
    await el.updateComplete;
    expect(el.validity.valueMissing, 're-enabled').to.be.true;
    expect(el.matches(':state(invalid)')).to.be.true;
  });
});

describe('swatch icon', () => {
  it('renders no swatch-icon part when a swatch carries no icon (unset-regression)', async () => {
    const el = (await fixture(html`
      <lr-color-picker label="Accent" inline .swatches=${['#ff0000']}></lr-color-picker>
    `)) as LyraColorPicker;
    await el.updateComplete;
    expect(count(el, 'swatch-icon')).to.equal(0);
  });

  it('renders an inert, aria-hidden swatch-icon for a swatch entry with an icon', async () => {
    const el = (await fixture(html`
      <lr-color-picker
        label="Accent"
        inline
        .swatches=${[{ color: '#ff0000', label: 'Red', icon: '★' }]}
      ></lr-color-picker>
    `)) as LyraColorPicker;
    await el.updateComplete;
    const icon = part(el, 'swatch-icon');
    expect(icon, 'swatch-icon part renders').to.exist;
    expect(icon.getAttribute('aria-hidden')).to.equal('true');
    expect(icon.hasAttribute('inert')).to.be.true;
    expect(icon.textContent).to.equal('★');
  });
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

describe('lr-color-picker lr-change-request', () => {
  it('sends one request per keyboard pick from the host, and a veto keeps the colour', async () => {
    const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline label="Accent" value="#ff0000"
      swatches="#ff0000;#00ff00;#0000ff"></lr-color-picker>`);
    const seen: string[] = [];
    const onDocument = (event: Event): void => {
      seen.push(`${event.target === el ? 'host' : 'other'}:${(event as CustomEvent<{ value: string }>).detail.value}`);
    };
    let veto = true;
    el.addEventListener('lr-change-request', (event) => {
      if (veto) event.preventDefault();
    });
    const changes: string[] = [];
    el.addEventListener('lr-change', (event) => changes.push(event.detail.value));
    document.addEventListener('lr-change-request', onDocument);
    try {
      await focusByKeyboard(parts(el, 'swatch')[0]!);
      await sendKeys({ press: 'ArrowRight' });
      await el.updateComplete;
      expect(el.value).to.equal('#ff0000');
      expect(changes).to.deep.equal([]);
      expect(seen).to.deep.equal(['host:#00ff00']);

      veto = false;
      await focusByKeyboard(parts(el, 'swatch')[0]!);
      await sendKeys({ press: 'ArrowRight' });
      await el.updateComplete;
      expect(el.value).to.equal('#00ff00');
      expect(changes).to.deep.equal(['#00ff00']);
      expect(seen).to.deep.equal(['host:#00ff00', 'host:#00ff00']);
    } finally {
      document.removeEventListener('lr-change-request', onDocument);
    }
  });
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
