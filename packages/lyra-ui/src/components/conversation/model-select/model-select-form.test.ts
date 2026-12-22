import { fixture, expect, html } from '@open-wc/testing';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { retainValidationAnchor } from '../../../../test/validation-anchor.js';
import '../../lr-model-select.js';
import type { LyraModelSelect } from '../../lr-model-select.js';
import { CATALOG, trigger, input, rows, supportsCustomStates, supportsStateSelector, rejectScheduledUpdateWarnings } from '../../../../test/model-select-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());
rejectScheduledUpdateWarnings();


// -- Form participation -----------------------------------------------------

it('is present in FormData as "" when never touched, like a native <input>', async () => {
  const form = (await fixture(html`
    <form>
      <lr-model-select name="model" .catalog=${CATALOG}></lr-model-select>
    </form>
  `)) as HTMLFormElement;
  const fd = new FormData(form);
  expect(fd.has("model")).to.be.true;
  expect(fd.get("model")).to.equal("");
});

it("participates in a form: value reflects in FormData on submit", async () => {
  const form = (await fixture(html`
    <form>
      <lr-model-select name="model" .catalog=${CATALOG}></lr-model-select>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-model-select") as LyraModelSelect;
  el.value = "mistral";
  await el.updateComplete;
  expect(new FormData(form).get("model")).to.equal("mistral");
});

it("updates disabled form participation synchronously without awaiting a Lit update", async () => {
  const form = (await fixture(html`
    <form>
      <lr-model-select name="model" .catalog=${CATALOG}></lr-model-select>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-model-select") as LyraModelSelect;
  el.value = "mistral";
  expect(new FormData(form).get("model")).to.equal("mistral");

  el.disabled = true;
  expect(el.hasAttribute("disabled")).to.be.true;
  expect(new FormData(form).has("model")).to.be.false;

  el.disabled = false;
  expect(el.hasAttribute("disabled")).to.be.false;
  expect(new FormData(form).get("model")).to.equal("mistral");
});

it("submits under a programmatically assigned name in the same tick", async () => {
  const form = (await fixture(html`
    <form>
      <lr-model-select value="mistral" .catalog=${CATALOG}></lr-model-select>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-model-select") as LyraModelSelect;

  el.name = "first";
  expect(el.getAttribute("name")).to.equal("first");
  expect(new FormData(form).get("first")).to.equal("mistral");

  el.name = "second";
  const renamed = new FormData(form);
  expect(renamed.has("first")).to.be.false;
  expect(renamed.get("second")).to.equal("mistral");

  el.name = "";
  expect(el.hasAttribute("name")).to.be.false;
  expect(el.name).to.equal("");
  expect(new FormData(form).has("second")).to.be.false;

  el.setAttribute("name", "from-attribute");
  expect(el.name).to.equal("from-attribute");
  expect(new FormData(form).get("from-attribute")).to.equal("mistral");
  el.removeAttribute("name");
  expect(el.name).to.equal("");
  expect(new FormData(form).has("from-attribute")).to.be.false;
});

it("blocks a required, empty model-select from submitting the form", async () => {
  const form = (await fixture(html`
    <form>
      <lr-model-select
        name="model"
        required
        .catalog=${CATALOG}
      ></lr-model-select>
    </form>
  `)) as HTMLFormElement;
  expect(form.reportValidity()).to.be.false;
  // Firefox anchors its native validation bubble to the reported control and keeps that panel
  // painted after the fixture is gone until focus moves. It sits exactly where a later test's
  // open listbox renders and swallows the synthesized pointer, so close it with this test.
  form.querySelector<LyraModelSelect>("lr-model-select")!.blur();
});

it("allows a required model-select to submit once a value is set", async () => {
  const form = (await fixture(html`
    <form>
      <lr-model-select
        name="model"
        required
        .catalog=${CATALOG}
      ></lr-model-select>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-model-select") as LyraModelSelect;
  el.value = "mistral";
  await el.updateComplete;
  expect(form.reportValidity()).to.be.true;
});

it("rebinds the validity focus anchor when switching from trigger to free-text mode", async () => {
  const form = (await fixture(html`
    <form>
      <button type="button">Before model select</button>
      <lr-model-select
        name="model"
        required
        .catalog=${CATALOG}
      ></lr-model-select>
    </form>
  `)) as HTMLFormElement;
  const sentinel = form.querySelector("button") as HTMLButtonElement;
  const el = form.querySelector("lr-model-select") as LyraModelSelect;
  let submitCount = 0;
  form.addEventListener("submit", (event) => {
    submitCount += 1;
    event.preventDefault();
  });

  sentinel.focus();
  expect(el.reportValidity()).to.be.false;
  expect(document.activeElement?.localName).to.equal("lr-model-select");
  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "trigger"
  );

  retainValidationAnchor(trigger(el));
  el.allowCustom = true;
  await el.updateComplete;
  sentinel.focus();
  form.requestSubmit();
  expect(submitCount).to.equal(0);
  expect(document.activeElement?.localName).to.equal("lr-model-select");
  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "combobox-input"
  );
  // Closes Firefox's native validation bubble, which would otherwise cover a later test's listbox.
  el.blur();
});

it("updates dynamic required validity synchronously without awaiting a Lit update", async () => {
  const form = (await fixture(html`
    <form>
      <lr-model-select name="model" .catalog=${CATALOG}></lr-model-select>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-model-select") as LyraModelSelect;
  expect(el.checkValidity()).to.be.true;

  el.required = true;
  expect(el.hasAttribute("required")).to.be.true;
  expect(el.checkValidity()).to.be.false;
  expect(form.checkValidity()).to.be.false;

  el.required = false;
  expect(el.hasAttribute("required")).to.be.false;
  expect(el.checkValidity()).to.be.true;
  expect(form.checkValidity()).to.be.true;
});

it("normalizes a null value assignment to an empty string (defensive ?? fallback in the value setter)", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  el.value = "mistral";
  expect(el.value).to.equal("mistral");
  (el as unknown as { value: string | null }).value = null;
  expect(el.value).to.equal("");
});

it("normalizes an explicitly empty value attribute to the canonical absent default", async () => {
  const el = (await fixture(
    html`<lr-model-select value="" .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  await el.updateComplete;

  expect(el.defaultValue).to.equal("");
  expect(el.value).to.equal("");
  expect(el.hasAttribute("value")).to.be.false;
});

it("dispatches one native Event input/change pair even from a detached/adopted document", async () => {
  const el = (await fixture(
    html`<lr-model-select open .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const detachedDoc = document.implementation.createHTMLDocument("detached");
  detachedDoc.adoptNode(el);
  expect(el.ownerDocument === detachedDoc).to.equal(true);
  expect(
    detachedDoc.defaultView,
    "precondition: a document created via createHTMLDocument() has no window"
  ).to.equal(null);

  const events: Event[] = [];
  el.addEventListener("input", (event) => events.push(event));
  el.addEventListener("change", (event) => events.push(event));
  rows(el)[0]!.click();
  expect(events.map((event) => event.type)).to.deep.equal(["input", "change"]);
  expect(events.every((event) => event.constructor === Event)).to.be.true;
  expect(
    events.every(
      (event) => event.target === el && event.bubbles && event.composed
    )
  ).to.be.true;
});

it("restores the declared default value (initial value attribute) on form.reset()", async () => {
  const form = (await fixture(html`
    <form>
      <lr-model-select
        name="model"
        value="llama3.1"
        .catalog=${CATALOG}
      ></lr-model-select>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-model-select") as LyraModelSelect;
  await el.updateComplete;
  el.value = "mistral";
  await el.updateComplete;
  form.reset();
  expect(el.value).to.equal("llama3.1");
});

it("temporarily disables both modes through a fieldset without overwriting author state", async () => {
  const form = (await fixture(html`
    <form>
      <fieldset>
        <lr-model-select
          name="model"
          value="mistral"
          .catalog=${CATALOG}
        ></lr-model-select>
        <lr-model-select
          name="custom-model"
          value="custom"
          allow-custom
          .catalog=${CATALOG}
        ></lr-model-select>
        <lr-model-select
          name="always-disabled"
          value="llama3.1"
          disabled
          .catalog=${CATALOG}
        ></lr-model-select>
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-model-select") as LyraModelSelect;
  const freeText = form.querySelector(
    '[name="custom-model"]'
  ) as LyraModelSelect;
  const explicitlyDisabled = form.querySelector(
    '[name="always-disabled"]'
  ) as LyraModelSelect;
  const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
  await Promise.all([
    el.updateComplete,
    freeText.updateComplete,
    explicitlyDisabled.updateComplete,
  ]);
  expect(el.disabled).to.be.false;
  expect(el.effectiveDisabled).to.be.false;
  expect(new FormData(form).get("model")).to.equal("mistral");
  expect(new FormData(form).get("custom-model")).to.equal("custom");
  el.open = true;
  await el.updateComplete;
  expect(el.open).to.be.true;

  fieldset.disabled = true;
  await Promise.all([
    el.updateComplete,
    freeText.updateComplete,
    explicitlyDisabled.updateComplete,
  ]);
  expect(el.disabled, "fieldset state must not mutate the public property").to
    .be.false;
  expect(el.hasAttribute("disabled")).to.be.false;
  expect(el.effectiveDisabled).to.be.true;
  expect(freeText.effectiveDisabled).to.be.true;
  expect(trigger(el).disabled).to.be.true;
  expect(input(freeText).disabled).to.be.true;
  expect(el.open, "disabling an open control closes its interactive popup").to
    .be.false;
  expect(getComputedStyle(trigger(el)).cursor).to.equal("not-allowed");
  expect(new FormData(form).get("model")).to.equal(null);
  expect(new FormData(form).get("custom-model")).to.equal(null);

  let delegatedCalls = 0;
  trigger(el).click = () => {
    delegatedCalls += 1;
  };
  trigger(el).focus = () => {
    delegatedCalls += 1;
  };
  input(freeText).click = () => {
    delegatedCalls += 1;
  };
  input(freeText).focus = () => {
    delegatedCalls += 1;
  };
  el.click();
  el.focus();
  freeText.click();
  freeText.focus();
  expect(
    delegatedCalls,
    "fieldset disablement gates host click/focus in both modes"
  ).to.equal(0);

  fieldset.disabled = false;
  await Promise.all([
    el.updateComplete,
    freeText.updateComplete,
    explicitlyDisabled.updateComplete,
  ]);
  expect(el.disabled).to.be.false;
  expect(el.effectiveDisabled).to.be.false;
  expect(freeText.effectiveDisabled).to.be.false;
  expect(trigger(el).disabled).to.be.false;
  expect(input(freeText).disabled).to.be.false;
  expect(new FormData(form).get("model")).to.equal("mistral");
  expect(new FormData(form).get("custom-model")).to.equal("custom");

  expect(
    explicitlyDisabled.disabled,
    "an explicit disabled state survives the fieldset cycle"
  ).to.be.true;
  expect(explicitlyDisabled.effectiveDisabled).to.be.true;
  expect(new FormData(form).get("always-disabled")).to.equal(null);
});

it("paints the shared required marker on the label, and lets a consumer retune or suppress it", async () => {
  const el = (await fixture(html`
    <lr-model-select
      label="Model"
      required
      .catalog=${CATALOG}
    ></lr-model-select>
  `)) as LyraModelSelect;
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector(
    '[part="form-control-label"]'
  ) as HTMLElement;
  expect(getComputedStyle(label, "::after").content).to.contain("*");

  // The three knobs the shared sheet publishes are what make the glyph translatable, retunable and
  // suppressible -- a hardcoded `content: ' *'` left a consumer nowhere to say any of that.
  el.style.setProperty("--lr-form-control-required-content", '" (required)"');
  el.style.setProperty("--lr-form-control-required-color", "rgb(1, 2, 3)");
  await el.updateComplete;
  expect(getComputedStyle(label, "::after").content).to.contain("required");
  expect(getComputedStyle(label, "::after").color).to.equal("rgb(1, 2, 3)");

  el.style.setProperty("--lr-form-control-required-content", '""');
  await el.updateComplete;
  expect(
    getComputedStyle(label, '::after').content.split('/')[0]!.replace(/["']/g, '').trim(),
  ).to.equal('');
});

it("leaves the required marker off an optional picker", async () => {
  const el = (await fixture(html`
    <lr-model-select label="Model" .catalog=${CATALOG}></lr-model-select>
  `)) as LyraModelSelect;
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector(
    '[part="form-control-label"]'
  ) as HTMLElement;
  expect(getComputedStyle(label, "::after").content).to.not.contain("*");
});

it("bars constraint validation while disabled, natively and in the published states", async function () {
  if (!supportsCustomStates || !supportsStateSelector) this.skip();
  const el = (await fixture(html`
    <lr-model-select
      label="Model"
      required
      disabled
      .catalog=${CATALOG}
    ></lr-model-select>
  `)) as LyraModelSelect;
  await el.updateComplete;
  // A native `<input required disabled>` matches neither `:valid` nor `:invalid`; publishing
  // `invalid`/`user-invalid` from one is what painted every disabled required field red.
  expect(el.checkValidity(), "a barred control reports no violation").to.be
    .true;
  expect(el.matches(":state(invalid)")).to.be.false;
  expect(el.matches(":state(user-invalid)")).to.be.false;
  expect(el.matches(":state(valid)")).to.be.false;
  expect(
    el.matches(":state(required)"),
    "required/optional describe the attribute, not the outcome"
  ).to.be.true;

  el.disabled = false;
  await el.updateComplete;
  expect(el.checkValidity()).to.be.false;
  expect(el.matches(":state(invalid)")).to.be.true;
});

it("emits a cancelable lr-invalid alias whose cancellation cancels the native invalid event", async () => {
  const el = (await fixture(html`
    <lr-model-select
      label="Model"
      required
      .catalog=${CATALOG}
    ></lr-model-select>
  `)) as LyraModelSelect;
  await el.updateComplete;
  const aliases: CustomEvent[] = [];
  const nativePrevented: boolean[] = [];
  el.addEventListener("lr-invalid", (event) =>
    aliases.push(event as CustomEvent)
  );
  // Registered after the alias relay's own constructor-installed `invalid` listener, so it reads
  // the native event exactly as the relay left it.
  el.addEventListener("invalid", (event) =>
    nativePrevented.push(event.defaultPrevented)
  );

  expect(el.checkValidity()).to.be.false;
  expect(aliases).to.have.lengthOf(1);
    expect(aliases[0]!.cancelable, "lr-invalid is a real veto point").to.be.true;
  expect(nativePrevented).to.deep.equal([false]);

  el.addEventListener("lr-invalid", (event) => event.preventDefault(), {
    once: true,
  });
  expect(el.checkValidity()).to.be.false;
  expect(
    nativePrevented,
    "preventDefault() on lr-invalid suppresses the native validation bubble"
  ).to.deep.equal([false, true]);
});
