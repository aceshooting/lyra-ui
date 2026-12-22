import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { assertCallsBaseWillUpdate } from '../../../../test/contracts/form-lifecycle.js';
import { assertNativeFocusBlurPair } from '../../../../test/contracts/native-focus-blur.js';
import { assertInvalidAlias } from '../../../../test/contracts/invalid-alias.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-checkbox.js';
import type { LyraCheckbox } from '../../lr-checkbox.js';

it("emits one cancelable lr-invalid alias when a validity check fails", async () => {
  const el = (await fixture(
    html`<lr-checkbox required>Accept</lr-checkbox>`
  )) as LyraCheckbox;
  assertInvalidAlias(el);
});

it("cancels the native invalid event when the lr-invalid alias is cancelled", async () => {
  const el = (await fixture(
    html`<lr-checkbox required>Accept</lr-checkbox>`
  )) as LyraCheckbox;
  assertInvalidAlias(el, { alias: 'cancel', native: 'cancelled' });
});

it('defaults to unchecked with role="checkbox" and aria-checked="false"', async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(el.checked).to.be.false;
  expect(base.getAttribute("role")).to.equal("checkbox");
  expect(base.getAttribute("aria-checked")).to.equal("false");
});

it("reflects the pinned Web Awesome value property", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  el.value = "newsletter";
  await el.updateComplete;
  expect(el.getAttribute("value")).to.equal("newsletter");
});

it("keeps live checked out of the default attribute while updating aria-checked", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  el.checked = true;
  await el.updateComplete;
  expect(el.hasAttribute("checked")).to.be.false;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute("aria-checked")).to.equal("true");
});

it("toggles and emits lr-change with detail.checked on click", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

  setTimeout(() => base.click());
  let ev = await oneEvent(el, "lr-change");
  expect(ev.detail.checked).to.be.true;
  expect(el.checked).to.be.true;

  setTimeout(() => base.click());
  ev = await oneEvent(el, "lr-change");
  expect(ev.detail.checked).to.be.false;
  expect(el.checked).to.be.false;
});

it("toggles on Space but not Enter, matching the native checkbox keyboard contract", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

  setTimeout(() =>
    base.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: " ",
        bubbles: true,
        cancelable: true,
      })
    )
  );
  let ev = await oneEvent(el, "lr-change");
  expect(ev.detail.checked).to.be.true;

  let changes = 0;
  el.addEventListener("lr-change", () => (changes += 1));
  const enterEvent = new KeyboardEvent("keydown", {
    key: "Enter",
    bubbles: true,
    cancelable: true,
  });
  base.dispatchEvent(enterEvent);
  expect(changes).to.equal(0);
  expect(enterEvent.defaultPrevented).to.be.false;
  expect(el.checked).to.be.true;

  const repeatedSpace = new KeyboardEvent("keydown", {
    key: " ",
    bubbles: true,
    cancelable: true,
    repeat: true,
  });
  base.dispatchEvent(repeatedSpace);
  expect(changes).to.equal(0);
  expect(repeatedSpace.defaultPrevented).to.be.false;
  expect(el.checked).to.be.true;
});

it("accepts WA hint and Shoelace help-text spellings on one accessible hint surface", async () => {
  const wa = (await fixture(
    html`<lr-checkbox hint="WA hint">Choice</lr-checkbox>`
  )) as LyraCheckbox;
  const sl = (await fixture(
    html` <lr-checkbox help-text="Shoelace hint">Choice</lr-checkbox> `
  )) as LyraCheckbox & {
    helpText: string;
  };
  const slotted = (await fixture(html`
    <lr-checkbox>
      Choice
      <span slot="help-text">Slotted help</span>
    </lr-checkbox>
  `)) as LyraCheckbox;

  for (const [el, text] of [
    [wa, "WA hint"],
    [sl, "Shoelace hint"],
    [slotted, "Slotted help"],
  ] as const) {
    await el.updateComplete;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    const control = el.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement & {
      ariaDescribedByElements?: Element[] | null;
    };
    expect(hint.hidden, text).to.be.false;
    const distributed = [...hint.querySelectorAll("slot")]
      .flatMap((slot) => slot.assignedNodes({ flatten: true }))
      .map((node) => node.textContent ?? "")
      .join("");
    expect(`${hint.textContent ?? ""}${distributed}`, text).to.contain(text);
    if (Reflect.has(control, "ariaDescribedByElements")) {
      expect(
        control.ariaDescribedByElements,
        `${text} relationship`
      ).to.include(hint);
    } else {
      expect(
        control.getAttribute("aria-describedby"),
        `${text} fallback`
      ).to.contain(hint.id);
    }
    await expect(el).to.be.accessible();
  }
});

it("renders static error text in the standard form-control frame and describes the checkbox", async () => {
  const el = (await fixture(html`
    <lr-checkbox
      error-text="Accept the terms before continuing"
      hint="Required for registration"
    >
      Accept terms
    </lr-checkbox>
  `)) as LyraCheckbox;
  const frame = el.shadowRoot!.querySelector<HTMLElement>(
    '[part="form-control"]'
  );
  const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
  const control = el.shadowRoot!.querySelector<HTMLElement>(
    '[part~="base"]'
  ) as HTMLElement & {
    ariaDescribedByElements?: Element[] | null;
  };

  expect(frame?.getAttribute("part")).to.equal("form-control");
  expect(error.hidden).to.be.false;
  expect(error.textContent?.trim()).to.equal(
    "Accept the terms before continuing"
  );
  expect(control.getAttribute("aria-invalid")).to.equal("true");
  expect(
    el.checkValidity(),
    "visible consumer error chrome does not rewrite FACE validity"
  ).to.be.true;
  if (Reflect.has(control, "ariaDescribedByElements")) {
    const ids = (control.ariaDescribedByElements ?? []).map(
      (element) => element.id
    );
    expect(ids).to.include.members(["checkbox-error", "checkbox-hint"]);
  } else {
    expect(control.getAttribute("aria-describedby")).to.equal(
      "checkbox-error checkbox-hint"
    );
  }
  await expect(el).to.be.accessible();
});

it("tracks slotted error content added and removed after mount", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Accept terms</lr-checkbox>`
  )) as LyraCheckbox;
  const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
  const errorSlot = error.querySelector<HTMLSlotElement>('slot[name="error"]')!;
  const control = el.shadowRoot!.querySelector<HTMLElement>(
    '[part~="base"]'
  ) as HTMLElement & {
    ariaDescribedByElements?: Element[] | null;
  };
  expect(error.hidden).to.be.true;

  const added = oneEvent(errorSlot, "slotchange");
  const message = document.createElement("span");
  message.slot = "error";
  message.textContent = "You must accept the terms";
  el.append(message);
  await added;
  await el.updateComplete;

  expect(error.hidden).to.be.false;
  expect(control.getAttribute("aria-invalid")).to.equal("true");
  if (Reflect.has(control, "ariaDescribedByElements")) {
    expect(
      (control.ariaDescribedByElements ?? []).map((element) => element.id)
    ).to.include("checkbox-error");
  } else {
    expect(control.getAttribute("aria-describedby")).to.contain(
      "checkbox-error"
    );
  }

  const removed = oneEvent(errorSlot, "slotchange");
  message.remove();
  await removed;
  await el.updateComplete;

  expect(error.hidden).to.be.true;
  expect(control.getAttribute("aria-invalid")).to.equal("false");
  if (Reflect.has(control, "ariaDescribedByElements")) {
    expect(
      (control.ariaDescribedByElements ?? []).map((element) => element.id)
    ).to.not.include("checkbox-error");
  } else {
    expect(control.getAttribute("aria-describedby") ?? "").to.not.contain(
      "checkbox-error"
    );
  }
});

it("exports additive WA/Shoelace control and state part aliases", async () => {
  const checked = (await fixture(
    html`<lr-checkbox checked>Checked</lr-checkbox>`
  )) as LyraCheckbox;
  const control = checked.shadowRoot!.querySelector(
    '[part~="control"]'
  ) as HTMLElement;
  const checkedIcon = checked.shadowRoot!.querySelector(
    '[part~="checked-icon"]'
  ) as SVGElement;
  expect(control.getAttribute("part")!.split(/\s+/)).to.include.members([
    "box",
    "control",
    "control--checked",
  ]);
  expect(checkedIcon.getAttribute("part")!.split(/\s+/)).to.include.members([
    "checkmark",
    "checked-icon",
  ]);

  checked.indeterminate = true;
  await checked.updateComplete;
  const mixedControl = checked.shadowRoot!.querySelector(
    '[part~="control"]'
  ) as HTMLElement;
  const mixedIcon = checked.shadowRoot!.querySelector(
    '[part~="indeterminate-icon"]'
  ) as SVGElement;
  expect(mixedControl.getAttribute("part")!.split(/\s+/)).to.include(
    "control--indeterminate"
  );
  expect(mixedIcon.getAttribute("part")!.split(/\s+/)).to.include.members([
    "checkmark",
    "indeterminate-icon",
  ]);
});

it("does not treat fictional default-checked as a reset-default alias", async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  let form: HTMLFormElement;
  try {
    form = (await fixture(html`
      <form><lr-checkbox default-checked>Choice</lr-checkbox></form>
    `)) as HTMLFormElement;
  } finally {
    console.warn = originalWarn;
  }
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  await el.updateComplete;
  expect(el.checked).to.be.false;
  expect(el.defaultChecked).to.be.false;

  el.checked = true;
  form.reset();
  expect(el.checked, "only canonical checked/defaultChecked controls reset").to
    .be.false;
});

it("emits exactly one native Event pair and one prefixed alias pair for user toggles", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const observed: Array<{ name: string; event: Event }> = [];
  for (const name of ["input", "lr-input", "change", "lr-change"]) {
    el.addEventListener(name, (event) => {
      observed.push({ name, event });
      expect(event.bubbles, `${name} bubbles`).to.be.true;
      expect(event.composed, `${name} is composed`).to.be.true;
    });
  }

  base.click();

  expect(observed.map(({ name }) => name)).to.deep.equal([
    "input",
    "lr-input",
    "change",
    "lr-change",
  ]);
  const [nativeInput, aliasInput, nativeChange] = observed;
  if (!nativeInput || !aliasInput || !nativeChange) {
    throw new Error('The checkbox event sequence was incomplete.');
  }
  expect(nativeInput.event.constructor === Event).to.be.true;
  expect(nativeChange.event.constructor === Event).to.be.true;
  expect(nativeInput.event.target === el && nativeChange.event.target === el).to.be.true;
  expect(aliasInput.event instanceof CustomEvent).to.be.true;
  expect((aliasInput.event as CustomEvent).detail).to.deep.equal({
    checked: true,
    value: "on",
  });
});

it("preventDefault()s the Space keydown so the page does not scroll", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const ev = new KeyboardEvent("keydown", {
    key: " ",
    bubbles: true,
    cancelable: true,
  });
  base.dispatchEvent(ev);
  expect(ev.defaultPrevented).to.be.true;
});

it("ignores click and keydown activation while disabled, and is not focusable", async () => {
  const el = (await fixture(
    html`<lr-checkbox disabled>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute("tabindex")).to.equal("-1");
  expect(base.getAttribute("aria-disabled")).to.equal("true");

  let fired = false;
  el.addEventListener("lr-change", () => (fired = true));
  base.click();
  base.dispatchEvent(
    new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true })
  );
  expect(fired).to.be.false;
  expect(el.checked).to.be.false;
});

it("is focusable (tabindex 0) when enabled", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute("tabindex")).to.equal("0");
});

it("renders explicit false states for aria-required and aria-disabled", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute("aria-required")).to.equal("false");
  expect(base.getAttribute("aria-disabled")).to.equal("false");
});

it("sets aria-required when required", async () => {
  const el = (await fixture(
    html`<lr-checkbox required>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute("aria-required")).to.equal("true");
});

it("hides the label part when the default slot has no real content", async () => {
  const el = (await fixture(html`<lr-checkbox></lr-checkbox>`)) as LyraCheckbox;
  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  expect(label.hidden).to.be.true;
});

it("keeps the server-first label visible through hydration and collapses an empty one after it", async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const mount = (text: string) => {
    const el = container.ownerDocument.createElement("lr-checkbox") as LyraCheckbox;
    if (!text) el.setAttribute("aria-label", "Pin");
    // A pre-existing shadow root is what the declarative-shadow-DOM parser supplies before a
    // server-rendered element's first connectedCallback().
    el.attachShadow({ mode: "open" });
    if (text) el.append(container.ownerDocument.createTextNode(text));
    container.append(el);
    return el;
  };
  const labelled = mount("Accept terms");
  const empty = mount("");
  await Promise.all([labelled.updateComplete, empty.updateComplete]);
  const label = (el: LyraCheckbox) => el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  expect([label(labelled).hidden, label(empty).hidden]).to.deep.equal([false, false]);

  await waitUntil(() => label(empty).hidden);
  expect(label(labelled).hidden).to.be.false;
});

it("shows the label part for plain slotted text (a text node, not an element)", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Accept terms</lr-checkbox>`
  )) as LyraCheckbox;
  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  expect(label.hidden).to.be.false;
});

it('forwards a host aria-label onto the inner role="checkbox" element', async () => {
  const el = (await fixture(
    html`<lr-checkbox aria-label="Subscribe to updates"></lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute("aria-label")).to.equal("Subscribe to updates");
});

it("does not set an empty aria-label on the inner element when the host has none", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.hasAttribute("aria-label")).to.be.false;
});

it("preserves an explicitly empty host aria-label on the internal checkbox role", async () => {
  const el = (await fixture(
    html`<lr-checkbox aria-label="">Visible label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.hasAttribute("aria-label")).to.be.true;
  expect(base.getAttribute("aria-label")).to.equal("");
});

it("participates in a form: submits value under name only when checked", async () => {
  const form = (await fixture(html`
    <form><lr-checkbox name="notify" value="yes">Notify me</lr-checkbox></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;

  expect(new FormData(form).get("notify")).to.equal(null);

  el.checked = true;
  await el.updateComplete;
  expect(new FormData(form).get("notify")).to.equal("yes");

  el.checked = false;
  await el.updateComplete;
  expect(new FormData(form).get("notify")).to.equal(null);
});

it("updates form value and validity synchronously when checked changes", async () => {
  const form = (await fixture(html`
    <form>
      <lr-checkbox name="notify" value="yes" required>Notify me</lr-checkbox>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;

  expect(el.checkValidity()).to.be.false;

  el.checked = true;
  expect(new FormData(form).get("notify")).to.equal("yes");
  expect(el.checkValidity()).to.be.true;

  el.checked = false;
  expect(new FormData(form).get("notify")).to.equal(null);
  expect(el.checkValidity()).to.be.false;
});

it("updates the submitted value synchronously when value changes", async () => {
  const form = (await fixture(html`
    <form>
      <lr-checkbox name="notify" value="yes" checked>Notify me</lr-checkbox>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;

  el.value = "updated";
  expect(new FormData(form).get("notify")).to.equal("updated");
});

it("updates validity synchronously when required changes", async () => {
  const el = (await fixture(
    html` <lr-checkbox name="terms">Agree</lr-checkbox> `
  )) as LyraCheckbox;

  expect(el.checkValidity()).to.be.true;
  el.required = true;
  expect(el.checkValidity()).to.be.false;
  el.required = false;
  expect(el.checkValidity()).to.be.true;
});

it("submits under a programmatically assigned name in the same tick", async () => {
  const form = (await fixture(html`
    <form><lr-checkbox value="yes" checked>Notify me</lr-checkbox></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;

  el.name = "first";
  expect(el.getAttribute("name")).to.equal("first");
  expect(new FormData(form).get("first")).to.equal("yes");

  el.name = "second";
  const renamed = new FormData(form);
  expect(renamed.has("first")).to.be.false;
  expect(renamed.get("second")).to.equal("yes");

  el.name = "";
  expect(el.hasAttribute("name")).to.be.false;
  expect(el.name).to.equal("");
  expect(new FormData(form).has("second")).to.be.false;

  el.setAttribute("name", "from-attribute");
  expect(el.name).to.equal("from-attribute");
  expect(new FormData(form).get("from-attribute")).to.equal("yes");
  el.removeAttribute("name");
  expect(el.name).to.equal("");
  expect(new FormData(form).has("from-attribute")).to.be.false;
});

it("reflects a click toggle in FormData synchronously, with no await", async () => {
  // Every other form test in this file awaits `updateComplete` (or an
  // `oneEvent`-mediated microtask) before reading `FormData` -- that never
  // exercises whether a *synchronous* reader (e.g. this component's own
  // `lr-change` listener, or a submit handler that reads FormData
  // immediately) sees current data right after the click that changed it.
  const form = (await fixture(html`
    <form><lr-checkbox name="notify" value="yes">Notify me</lr-checkbox></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

  base.click();
  expect(new FormData(form).get("notify")).to.equal("yes");

  base.click();
  expect(new FormData(form).get("notify")).to.equal(null);
});

it("reflects a keyboard toggle in FormData synchronously, with no await", async () => {
  const form = (await fixture(html`
    <form><lr-checkbox name="notify" value="yes">Notify me</lr-checkbox></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

  base.dispatchEvent(
    new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true })
  );
  expect(new FormData(form).get("notify")).to.equal("yes");
});

it('uses "on" as the default form value', async () => {
  const form = (await fixture(html`
    <form><lr-checkbox name="notify" checked>Notify me</lr-checkbox></form>
  `)) as HTMLFormElement;
  expect(new FormData(form).get("notify")).to.equal("on");
});

it("blocks a required, unchecked checkbox from submitting the form", async () => {
  const form = (await fixture(html`
    <form><lr-checkbox name="terms" required>Agree</lr-checkbox></form>
  `)) as HTMLFormElement;
  expect(form.reportValidity()).to.be.false;

  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  el.checked = true;
  await el.updateComplete;
  expect(form.reportValidity()).to.be.true;
});

it("focuses its inner control when direct or form submission validation fails", async () => {
  const form = (await fixture(html`
    <form>
      <button type="button" id="sentinel">Before</button>
      <lr-checkbox name="terms" required>Agree</lr-checkbox>
      <button type="submit">Submit</button>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  const sentinel = form.querySelector("#sentinel") as HTMLButtonElement;

  sentinel.focus();
  expect(el.reportValidity()).to.be.false;
  expect(document.activeElement?.localName).to.equal("lr-checkbox");
  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "base checkbox"
  );

  let submits = 0;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submits += 1;
  });
  sentinel.focus();
  form.requestSubmit();
  expect(submits).to.equal(0);
  expect(document.activeElement?.localName).to.equal("lr-checkbox");
  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "base checkbox"
  );
});

it("does not force focus when the native invalid event is canceled", async () => {
  const form = (await fixture(html`
    <form>
      <button type="button" id="cancel-sentinel">Before</button>
      <lr-checkbox name="terms" required>Agree</lr-checkbox>
    </form>
  `)) as HTMLFormElement;
  const sentinel = form.querySelector("button") as HTMLButtonElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  el.addEventListener("invalid", (event) => event.preventDefault());

  sentinel.focus();
  expect(el.reportValidity()).to.be.false;
  expect(document.activeElement?.localName).to.equal("button");
  expect((document.activeElement as HTMLElement | null)?.id).to.equal(
    "cancel-sentinel"
  );
  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    undefined
  );
});

it("applies and removes explicit disabled form state synchronously", async () => {
  const form = (await fixture(html`
    <form>
      <lr-checkbox id="submitted" name="notify" value="yes" checked
        >Notify me</lr-checkbox
      >
      <lr-checkbox id="invalid" name="terms" required>Agree</lr-checkbox>
    </form>
  `)) as HTMLFormElement;
  const submitted = form.querySelector("#submitted") as LyraCheckbox;
  const invalid = form.querySelector("#invalid") as LyraCheckbox;

  expect(new FormData(form).get("notify")).to.equal("yes");
  expect(invalid.checkValidity()).to.be.false;

  submitted.disabled = true;
  invalid.disabled = true;
  expect(submitted.hasAttribute("disabled")).to.be.true;
  expect(invalid.hasAttribute("disabled")).to.be.true;
  expect(new FormData(form).has("notify")).to.be.false;
  expect(invalid.checkValidity()).to.be.true;

  submitted.disabled = false;
  invalid.disabled = false;
  expect(submitted.hasAttribute("disabled")).to.be.false;
  expect(invalid.hasAttribute("disabled")).to.be.false;
  expect(new FormData(form).get("notify")).to.equal("yes");
  expect(invalid.checkValidity()).to.be.false;
});

it("restores the declared default checked state on form.reset()", async () => {
  const form = (await fixture(html`
    <form>
      <lr-checkbox name="notify" value="yes" checked required
        >Notify me</lr-checkbox
      >
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  expect(el.checked).to.be.true;

  el.checked = false;
  await el.updateComplete;
  expect(el.checked).to.be.false;
  expect(new FormData(form).get("notify")).to.equal(null);
  expect(el.checkValidity()).to.be.false;

  form.reset();
  expect(el.checked, "reset must restore the declared default, not blank/false")
    .to.be.true;
  expect(new FormData(form).get("notify")).to.equal("yes");
  expect(el.checkValidity()).to.be.true;
});

it("resets to unchecked via form.reset() when no default was declared", async () => {
  const form = (await fixture(html`
    <form><lr-checkbox name="notify">Notify me</lr-checkbox></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  el.checked = true;
  await el.updateComplete;
  expect(new FormData(form).get("notify")).to.equal("on");

  form.reset();
  expect(el.checked).to.be.false;
  expect(new FormData(form).get("notify")).to.equal(null);
});

it("clears touched invalid styling on form.reset()", async () => {
  const form = (await fixture(html`
    <form><lr-checkbox name="terms" required>Agree</lr-checkbox></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

  base.dispatchEvent(new FocusEvent("blur"));
  await el.updateComplete;
  expect(el.hasAttribute("data-invalid")).to.be.true;
  expect(base.getAttribute("aria-invalid")).to.equal("true");

  form.reset();
  await el.updateComplete;
  expect(el.hasAttribute("data-invalid")).to.be.false;
  expect(base.getAttribute("aria-invalid")).to.equal("false");
});

it("does not turn a pre-connect checked property assignment into the reset default", async () => {
  const form = document.createElement("form");
  const el = document.createElement("lr-checkbox") as LyraCheckbox;
  el.checked = true;
  form.append(el);
  document.body.append(form);
  await el.updateComplete;

  form.reset();
  expect(el.checked).to.be.false;
  form.remove();
});

it("temporarily disables through a fieldset without overwriting the author disabled state", async () => {
  const form = (await fixture(html`
    <form>
      <fieldset>
        <lr-checkbox name="notify" value="yes" checked>Notify me</lr-checkbox>
        <lr-checkbox name="always-disabled" value="yes" checked disabled
          >Always disabled</lr-checkbox
        >
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  const explicitlyDisabled = form.querySelector(
    '[name="always-disabled"]'
  ) as LyraCheckbox;
  const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

  expect(el.disabled).to.be.false;
  expect(el.effectiveDisabled).to.be.false;
  expect(new FormData(form).get("notify")).to.equal("yes");

  fieldset.disabled = true;
  await Promise.all([el.updateComplete, explicitlyDisabled.updateComplete]);
  expect(el.disabled, "fieldset state must not mutate the public property").to
    .be.false;
  expect(el.hasAttribute("disabled")).to.be.false;
  expect(el.effectiveDisabled).to.be.true;
  expect(base.getAttribute("tabindex")).to.equal("-1");
  expect(base.getAttribute("aria-disabled")).to.equal("true");
  expect(getComputedStyle(base).cursor).to.equal("not-allowed");
  expect(new FormData(form).get("notify")).to.equal(null);

  base.click();
  expect(el.checked, "inherited disabled state blocks activation").to.be.true;

  fieldset.disabled = false;
  await Promise.all([el.updateComplete, explicitlyDisabled.updateComplete]);
  expect(el.disabled).to.be.false;
  expect(el.effectiveDisabled).to.be.false;
  expect(base.getAttribute("tabindex")).to.equal("0");
  expect(base.getAttribute("aria-disabled")).to.equal("false");
  expect(new FormData(form).get("notify")).to.equal("yes");

  expect(
    explicitlyDisabled.disabled,
    "an explicit disabled state survives the fieldset cycle"
  ).to.be.true;
  expect(explicitlyDisabled.effectiveDisabled).to.be.true;
  expect(new FormData(form).get("always-disabled")).to.equal(null);
});

it("does not mark touched/hasInteracted from a blur caused by the control itself becoming disabled", async () => {
  // Regression test for the same root cause already fixed in
  // <lr-input>'s onBlur, reached here by a different path: <lr-checkbox> has no NATIVE
  // disableable form control to force-blur -- its focus target is a plain `role="checkbox"` span
  // whose own `tabindex` alone would not cause a forced blur (confirmed: a bare `<span tabindex>`
  // does not fire `blur` when its tabindex merely drops from 0 to -1). What DOES force the blur
  // here, confirmed empirically against a minimal reproduction rather than assumed, is that the
  // HOST is a form-associated custom element (`static formAssociated = true` +
  // `attachInternals()`): the browser applies its own "actually disabled" concept to those
  // automatically, independent of whatever is focused inside the shadow tree, and force-blurs a
  // focused descendant the instant the host becomes actually disabled -- exactly like a native
  // disableable control force-blurs itself. That is not a user interaction: onBlur()
  // unconditionally marking `touched`/`hasInteracted` for it was, depending on exactly when in the
  // update cycle the blur landed, capable of reentering an in-flight update and tripping Lit's
  // dev-mode "scheduled an update after an update completed" warning, and would otherwise leave
  // the control primed to read as touched/user-invalid the instant it is re-enabled -- for a state
  // flip nothing observable needed in that instant (a disabled control is barred from validation
  // regardless).
  const el = (await fixture(
    html`<lr-checkbox required>Agree</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const isTouched = () => (el as unknown as { hasInteracted: boolean }).hasInteracted;
  const hasInteracted = () =>
    (el as unknown as { hasInteracted: boolean }).hasInteracted;

  base.focus();
  expect(
    el.shadowRoot!.activeElement === base,
    "precondition: the control is focused"
  ).to.be.true;

  el.disabled = true;
  // The platform's forced blur (confirmed above) fires synchronously inside this property write,
  // so both flags must already read false right here -- before any render/microtask runs.
  expect(isTouched(), "a disable-forced blur must not mark touched").to.be
    .false;
  expect(hasInteracted(), "a disable-forced blur must not mark hasInteracted")
    .to.be.false;
  await el.updateComplete;
  el.disabled = false;
  await el.updateComplete;
  expect(isTouched(), "still not touched after re-enabling").to.be.false;
  expect(hasInteracted(), "still not interacted after re-enabling").to.be.false;

  // A genuine user-driven blur (not caused by disablement) still marks both flags, unchanged.
  base.dispatchEvent(new FocusEvent("blur"));
  expect(isTouched(), "a real blur still marks touched").to.be.true;
  expect(hasInteracted(), "a real blur still marks hasInteracted").to.be.true;
});

it("does not mark touched if an ancestor fieldset disabling a focused control also force-blurs it", async () => {
  // Companion to the test above: the platform's "actually disabled" force-blur for a
  // form-associated custom element's OWN `disabled` attribute is consistent across engines
  // (confirmed above, and by the equivalent lr-input/lr-switch/etc. fixes). Whether an ancestor
  // `<fieldset disabled>` cascading to `formDisabledCallback()` (`_fieldsetDisabled`) ALSO
  // force-blurs a focused descendant is not: confirmed empirically that Chromium does, but
  // Firefox and WebKit do not force-blur for the fieldset-cascade path specifically -- so this
  // asserts the guard's actual regression contract (no forced blur ever marks touched) without
  // assuming which engines produce one. The host's own `disabled` content attribute is never set
  // either way (see the "temporarily disables through a fieldset" test above).
  const form = (await fixture(html`
    <form>
      <fieldset><lr-checkbox required>Agree</lr-checkbox></fieldset>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const isTouched = () => (el as unknown as { hasInteracted: boolean }).hasInteracted;

  base.focus();
  expect(
    el.shadowRoot!.activeElement === base,
    "precondition: the control is focused"
  ).to.be.true;

  fieldset.disabled = true;
  expect(
    el.hasAttribute("disabled"),
    "fieldset disabling never sets the host attribute"
  ).to.be.false;
  expect(isTouched(), "a fieldset-disable-forced blur must not mark touched").to
    .be.false;
  // Not asserted: whether the platform actually blurred `base` -- that itself is engine-dependent
  // (see comment above). The regression this guards against only exists when a blur DOES fire;
  // the assertion above already covers that case correctly whichever way this engine behaves.
});

it("un-hides the label part when a slotted element mutates its own text content in place", async () => {
  // `slotchange` only fires when the *set* of distributed nodes changes --
  // never for an already-slotted node mutating its own text in place -- so
  // this exercises the `labelObserver` MutationObserver fallback rather than
  // `onSlotChange`.
  const el = (await fixture(html`<lr-checkbox></lr-checkbox>`)) as LyraCheckbox;
  const assigned = el.ownerDocument.createTextNode(" ");
  el.append(assigned);
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  expect(label.hidden).to.be.true;

  assigned.data = "Accept terms";
  // The MutationObserver callback runs in a separate microtask checkpoint;
  // give it (and the resulting re-render) a real turn of the event loop.
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;

  expect(label.hidden).to.be.false;
});

it("tracks visual label presence through a forwarding slot without exposing its fallback", async () => {
  const wrapper = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const assigned = wrapper.ownerDocument.createTextNode(" ");
  wrapper.append(assigned);
  const root = wrapper.attachShadow({ mode: "open" });
  root.innerHTML = `
    <lr-checkbox aria-label="Explicit checkbox name">
      <slot><span>Unrendered fallback</span></slot>
    </lr-checkbox>
  `;
  const el = root.querySelector("lr-checkbox") as LyraCheckbox;
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const settle = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
  };

  await settle();
  expect(
    label.hidden,
    "an empty assignment suppresses both itself and slot fallback"
  ).to.be.true;
  expect(base.getAttribute("aria-label")).to.equal("Explicit checkbox name");

  assigned.data = "Forwarded checkbox label";
  await settle();
  expect(label.hidden).to.be.false;

  assigned.data = " ";
  await settle();
  expect(label.hidden).to.be.true;

  const visual = wrapper.ownerDocument.createElement("span");
  visual.setAttribute("aria-label", "Screen-reader override");
  assigned.replaceWith(visual);
  await settle();
  expect(
    label.hidden,
    "an element-only visual such as an icon keeps the wrapper"
  ).to.be.false;

  visual.textContent = "Decorative visual glyph";
  visual.setAttribute("aria-hidden", " TRUE ");
  await settle();
  expect(label.hidden, "aria-hidden content can still be intentionally visual")
    .to.be.false;

  visual.removeAttribute("aria-hidden");
  visual.style.display = "none";
  await settle();
  expect(label.hidden, "real assigned elements retain visual slot presence").to
    .be.false;

  visual.style.removeProperty("display");
  visual.hidden = true;
  await settle();
  expect(label.hidden).to.be.false;

  visual.hidden = false;
  await settle();
  expect(label.hidden).to.be.false;
  expect(
    base.getAttribute("aria-label"),
    "consumer host naming remains authoritative"
  ).to.equal("Explicit checkbox name");
});

it("keeps the hint slot marked present when a forwarding slot's assigned text mutates", async () => {
  // `<span slot="hint">` is the direct light-DOM child that carries the hint assignment; the
  // inner unnamed `<slot>` forwards `wrapper`'s own default-slotted content through it, the same
  // two-shadow-boundary forwarding chain `lr-switch`'s equivalent test exercises. Mutating the
  // deeply forwarded Text node's `characterData` must never toggle `hasHintSlot`: the assigned
  // `<span slot="hint">` itself never changes, so a slotchange handler that re-derives presence
  // from the light-DOM `slot` attribute (rather than from a live `assignedElements()` snapshot of
  // the outer named slot) never has anything to get wrong here.
  const wrapper = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const assigned = wrapper.ownerDocument.createTextNode("Hint text");
  wrapper.append(assigned);
  const root = wrapper.attachShadow({ mode: "open" });
  root.innerHTML = `<lr-checkbox><span slot="hint"><slot></slot></span></lr-checkbox>`;
  const el = root.querySelector("lr-checkbox") as LyraCheckbox;
  await el.updateComplete;
  const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
  expect(hint.hasAttribute("hidden"), "the hint chrome renders for the forwarded assignment").to
    .be.false;

  assigned.data = "Updated hint text";
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;
  expect(
    hint.hasAttribute("hidden"),
    "a text mutation deep in the forwarding chain must not hide the hint chrome"
  ).to.be.false;
});

it("constructs its label observer in the adopted owner realm", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameWindow = frame.contentWindow!;
  const frameDocument = frame.contentDocument!;
  const observerDescriptor = Object.getOwnPropertyDescriptor(
    frameWindow,
    "MutationObserver"
  );
  const NativeMutationObserver = frameWindow.MutationObserver;
  let constructions = 0;
  let adoptedTarget: LyraCheckbox | undefined;
  let labelHostObservations = 0;
  class TrackingMutationObserver extends NativeMutationObserver {
    constructor(callback: MutationCallback) {
      super(callback);
      constructions += 1;
    }
    override observe(target: Node, options?: MutationObserverInit): void {
      if (
        target === adoptedTarget &&
        options?.childList &&
        options.characterData &&
        options.subtree
      )
        labelHostObservations += 1;
      super.observe(target, options);
    }
  }
  Object.defineProperty(frameWindow, "MutationObserver", {
    configurable: true,
    value: TrackingMutationObserver,
  });
  const el = (await fixture(
    html`<lr-checkbox><span>Parent label</span></lr-checkbox>`
  )) as LyraCheckbox;
  adoptedTarget = el;
  el.remove();
  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    expect(
      constructions,
      "the base observer and label observer both use the adopted realm"
    ).to.be.greaterThan(1);
    expect(
      labelHostObservations,
      "the adopted-realm label observer binds the checkbox host"
    ).to.be.greaterThan(0);
    expect(
      (el.shadowRoot!.querySelector('[part="label"]') as HTMLElement).hidden
    ).to.be.false;
  } finally {
    el.remove();
    if (observerDescriptor) {
      Object.defineProperty(
        frameWindow,
        "MutationObserver",
        observerDescriptor
      );
    } else {
      Reflect.deleteProperty(frameWindow, 'MutationObserver');
    }
    frame.remove();
  }
});

it("does not emit native or prefixed value events for a programmatic .checked assignment", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const fired: string[] = [];
  for (const name of ["input", "lr-input", "change", "lr-change"]) {
    el.addEventListener(name, () => fired.push(name));
  }
  el.checked = true;
  await el.updateComplete;
  expect(fired).to.deep.equal([]);
});

it("forwards focus/blur and relays exactly one native pair, never firing the removed lr-focus/lr-blur aliases", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const nativeEvents: FocusEvent[] = [];
  const aliases: string[] = [];
  el.addEventListener("focus", (event) =>
    nativeEvents.push(event as FocusEvent)
  );
  el.addEventListener("blur", (event) =>
    nativeEvents.push(event as FocusEvent)
  );
  el.addEventListener("lr-focus", () => aliases.push("lr-focus"));
  el.addEventListener("lr-blur", () => aliases.push("lr-blur"));

  el.focus();
  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "base checkbox"
  );
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  assertNativeFocusBlurPair(el, nativeEvents, aliases);
});

it("forwards host click() to the internal control, toggling checked", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  expect(el.checked).to.be.false;

  const event = oneEvent(el, "lr-change");
  el.click();
  const result = await event;
  expect(result.detail.checked).to.be.true;
  expect(el.checked).to.be.true;
});

it("does not toggle on host click() while disabled", async () => {
  const el = (await fixture(
    html`<lr-checkbox disabled>Label</lr-checkbox>`
  )) as LyraCheckbox;
  el.click();
  expect(el.checked).to.be.false;
});

it("calls super.willUpdate so a future LyraElement/mixin lifecycle hook stays wired in", async () => {
  await assertCallsBaseWillUpdate('lr-checkbox', async () =>
    (await fixture(html`<lr-checkbox>Label</lr-checkbox>`)) as LyraCheckbox
  );
});

it("exposes --lr-checkbox-box-radius, defaulting to the shared radius calculation", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
  expect(getComputedStyle(box).borderRadius).to.equal("4.8px");
});

it("lets a consumer retune the box corner radius with no ::part(box) rule", async () => {
  const el = (await fixture(
    html`<lr-checkbox style="--lr-checkbox-box-radius: 2px">Label</lr-checkbox>`
  )) as LyraCheckbox;
  const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
  expect(getComputedStyle(box).borderRadius).to.equal("2px");
});

it("is accessible in the default (unchecked, unlabeled) state", async () => {
  const el = (await fixture(
    html`<lr-checkbox aria-label="Subscribe to updates"></lr-checkbox>`
  )) as LyraCheckbox;
  await expect(el).to.be.accessible();
});

it("is accessible in a checked, labeled, required state", async () => {
  const el = (await fixture(
    html`<lr-checkbox checked required>Subscribe to updates</lr-checkbox>`
  )) as LyraCheckbox;
  await expect(el).to.be.accessible();
});

it("is accessible in an indeterminate, labeled state", async () => {
  const el = (await fixture(
    html`<lr-checkbox indeterminate>Select all</lr-checkbox>`
  )) as LyraCheckbox;
  await expect(el).to.be.accessible();
});

it("keeps interactive label content outside the checkbox semantic owner", async () => {
  const el = (await fixture(
    html`<lr-checkbox
      >Accept the <button type="button">Terms of Service</button></lr-checkbox
    >`
  )) as LyraCheckbox;
  const button = el.querySelector("button")!;
  let buttonClicks = 0;
  button.addEventListener("click", () => {
    buttonClicks += 1;
  });

  await expect(el).to.be.accessible();
  button.click();
  expect(buttonClicks).to.equal(1);
  expect(el.checked, "the nested action does not activate the checkbox").to.be
    .false;

  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  label.click();
  expect(el.checked, "ordinary label activation still toggles the checkbox").to
    .be.true;
});

it("inherits --lr-checkbox-label-indent and lets a direct host value remain authoritative", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-checkbox-label-indent: 3rem">
      <lr-checkbox value="a">A</lr-checkbox>
    </div>
  `);
  const el = wrapper.querySelector("lr-checkbox") as LyraCheckbox;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;

  expect(
    label.getBoundingClientRect().left - base.getBoundingClientRect().left
  ).to.be.closeTo(48, 0.5);

  // A component-local value has normal cascade priority over the inherited theme hook.
  el.style.setProperty("--lr-checkbox-label-indent", "4rem");
  expect(
    label.getBoundingClientRect().left - base.getBoundingClientRect().left
  ).to.be.closeTo(64, 0.5);
});

it("exposes checkValidity()/reportValidity() through ElementInternals", async () => {
  const el = (await fixture(
    html`<lr-checkbox required>Label</lr-checkbox>`
  )) as LyraCheckbox;
  await el.updateComplete;
  expect(el.checkValidity(), "required and unchecked is invalid").to.be.false;
  expect(el.reportValidity()).to.be.false;
  el.checked = true;
  await el.updateComplete;
  expect(el.checkValidity()).to.be.true;
  expect(el.reportValidity()).to.be.true;
});

it("shows the hint region when hint content arrives only through the slot", async () => {
  const el = (await fixture(html`
    <lr-checkbox
      >Subscribe<span slot="hint">We never share it</span></lr-checkbox
    >
  `)) as LyraCheckbox;
  await el.updateComplete;
  const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
  expect(hint.hasAttribute("hidden")).to.equal(false);

  el.querySelector('[slot="hint"]')!.remove();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await el.updateComplete;
  expect(hint.hasAttribute("hidden")).to.equal(true);
});

it("bars constraint validation while disabled, like a native disabled required control", async () => {
  const el = (await fixture(
    html`<lr-checkbox required disabled>Accept</lr-checkbox>`
  )) as LyraCheckbox;
  await el.updateComplete;
  expect(el.validity.valueMissing, "a barred control raises no violation").to.be
    .false;
  expect(el.checkValidity()).to.be.true;

  el.disabled = false;
  await el.updateComplete;
  expect(
    el.validity.valueMissing,
    "the violation returns once it is enforceable again"
  ).to.be.true;
});

it("wraps an unbroken public label inside a 320px LTR or RTL allocation", async () => {
  const unbroken = "LocalizedCheckboxLabel".repeat(64);
  for (const direction of ["ltr", "rtl"] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div
        dir=${direction}
        style="inline-size: 320px; max-inline-size: 320px; overflow: auto"
      >
        <lr-checkbox style="display: block; max-inline-size: 100%"
          >${unbroken}</lr-checkbox
        >
      </div>
    `);
    const el = wrapper.querySelector("lr-checkbox") as LyraCheckbox;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(
      wrapper.scrollWidth,
      `${direction} wrapper scroll width`
    ).to.be.at.most(wrapper.clientWidth);
    expect(base.scrollWidth, `${direction} base scroll width`).to.be.at.most(
      base.clientWidth
    );
  }
});

it('exposes the row wrapper that holds the checkbox owner and label as a part, matching lr-switch', async () => {
  const el = (await fixture(
    html`<lr-checkbox>Accept the terms</lr-checkbox>`
  )) as LyraCheckbox;
  await el.updateComplete;

  const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="row"]');
  expect(row, 'the row wrapper carries a part of its own').to.exist;

  // Same defect shape as lr-switch: `base` names the control box, which is a SIBLING of the
  // label, so it never named the node wrapping the row.
  const owner = el.shadowRoot!.querySelector<HTMLElement>('[part~="checkbox"]')!;
  const label = el.shadowRoot!.querySelector<HTMLElement>('[part~="label"]')!;
  // Compared as booleans, never as nodes: a failing chai assertion carrying a DOM node as
  // actual/expected hangs the whole file until the per-file watchdog.
  expect(owner.parentElement === row, 'the checkbox owner is a child of the row').to.be.true;
  expect(label.parentElement === row, 'the label is a child of the same row').to.be.true;
});

it('lets ::part(row) stretch the checkbox across its container', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="inline-size: 300px">
      <style>
        lr-checkbox::part(row) {
          display: flex;
          inline-size: 100%;
          justify-content: space-between;
        }
      </style>
      <lr-checkbox style="display: block">Accept the terms</lr-checkbox>
    </div>
  `);
  const el = wrapper.querySelector<LyraCheckbox>('lr-checkbox')!;
  await el.updateComplete;

  const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="row"]')!;
  expect(row.getBoundingClientRect().width, 'the row fills the 300px container').to.be.closeTo(300, 1);
});

it('keeps compact custom-box labels clear of the centered visual box in every size and direction', async () => {
  for (const size of ['2xs', 'xs', 's', 'm', 'l', 'xl']) {
    for (const direction of ['ltr', 'rtl']) {
      const el = await fixture<LyraCheckbox>(html`<lr-checkbox size=${size} dir=${direction}
        hint="Hint" error-text="Error" style="inline-size:320px;--lr-checkbox-box-size:1rem;--lr-checkbox-label-indent:1.5rem"
      >${'A long checkbox label '.repeat(10)}</lr-checkbox>`);
      const box = el.shadowRoot!.querySelector<HTMLElement>('[part~="box"]')!;
      const label = el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
      const owner = el.shadowRoot!.querySelector<HTMLElement>('[role="checkbox"]')!;
      const visual = box.getBoundingClientRect();
      const text = label.getBoundingClientRect();
      expect(direction === 'ltr' ? text.left - visual.right : visual.left - text.right, `${size} ${direction}`).to.be.at.least(7);
      expect(owner.getBoundingClientRect().width).to.be.at.least(24);
      expect(owner.getBoundingClientRect().height).to.be.at.least(24);
      expect(el.scrollWidth).to.be.at.most(el.clientWidth + 1);
    }
  }
});

it('outlines the visible box clear of the label while retaining the compact hit area', async () => {
  for (const direction of ['ltr', 'rtl']) {
    const el = await fixture<LyraCheckbox>(html`<lr-checkbox size="2xs" dir=${direction}>Option</lr-checkbox>`);
    const owner = el.shadowRoot!.querySelector<HTMLElement>('[role="checkbox"]')!;
    const box = el.shadowRoot!.querySelector<HTMLElement>('[part~="box"]')!;
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;

    await focusByKeyboard(owner);

    expect(owner.matches(':focus-visible'), direction).to.be.true;
    expect(owner.getBoundingClientRect().width, direction).to.be.at.least(24);
    expect(owner.getBoundingClientRect().height, direction).to.be.at.least(24);
    expect(getComputedStyle(owner).outlineStyle, direction).to.equal('none');
    const ring = getComputedStyle(box);
    expect(ring.outlineStyle, direction).to.equal('solid');
    const extent = Number.parseFloat(ring.outlineWidth) + Number.parseFloat(ring.outlineOffset);
    const visual = box.getBoundingClientRect();
    const text = label.getBoundingClientRect();
    const gap = direction === 'ltr' ? text.left - visual.right : visual.left - text.right;
    expect(gap, direction).to.be.at.least(extent);
  }
});

it('does not relay focus from a stale checkbox target after same-turn disablement', async () => {
  const el = await fixture<LyraCheckbox>(html`<lr-checkbox>Accept</lr-checkbox>`);
  const control = el.shadowRoot!.querySelector<HTMLElement>('[role="checkbox"]')!;
  let focuses = 0;
  el.addEventListener('focus', () => { focuses++; });
  el.disabled = true;
  control.dispatchEvent(new FocusEvent('focus', { bubbles: true, composed: true }));
  expect(focuses).to.equal(0);

  el.disabled = false;
  await el.updateComplete;
  await focusByKeyboard(control);
  expect(focuses).to.equal(1);
});

it('applies --lr-checkbox-row-min-block-size to the row wrapper', async () => {
  const el = await fixture<LyraCheckbox>(html`<lr-checkbox style="--lr-checkbox-row-min-block-size: 48px">Accept</lr-checkbox>`);
  const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="row"]')!;
  expect(getComputedStyle(row).minBlockSize).to.equal('48px');
  expect(row.getBoundingClientRect().height).to.be.at.least(48);
});
