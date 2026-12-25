import { fixture, expect, html } from '@open-wc/testing';
import { LyraRating } from '../../lr-rating.js';

const baseOf = (el: LyraRating) => el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;

it("exposes fresh callable static validators that project live rating validity", async () => {
  const first = LyraRating.validators;
  const second = LyraRating.validators;
  expect(first === second).to.be.false;
  expect(first).to.have.lengthOf(1);
  expect(first[0]!.observedAttributes).to.deep.equal([
    "required",
    "disabled",
    "readonly",
    "value",
    "max",
  ]);

  const el = await fixture<LyraRating>(html`<lr-rating required></lr-rating>`);
  const missing = first[0]!.checkValidity(el);
  expect(missing.isValid).to.be.false;
  expect(missing.invalidKeys).to.deep.equal(["valueMissing"]);
  expect(missing.message).to.equal(el.validationMessage);

  el.value = 3;
  const valid = first[0]!.checkValidity(el);
  expect(valid).to.deep.equal({ isValid: true, message: "", invalidKeys: [] });
});

it("emits one cancelable lr-invalid alias whose cancellation cancels the native invalid event", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating required aria-label="Score"></lr-rating>`
  );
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
  const alias = aliases[0];
  if (!alias) throw new Error('expected one lr-invalid alias event');
  // Compared as a boolean, never as two DOM nodes: a failing chai assertion carrying an element
  // hangs the whole file.
  expect(alias.target === el, "lr-invalid is retargeted to the host").to.be
    .true;
  expect(alias.bubbles && alias.composed).to.be.true;
  expect(alias.cancelable, "lr-invalid is a real veto point").to.be.true;
  expect(
    nativePrevented,
    "native invalid left alone while nobody cancels"
  ).to.deep.equal([false]);

  // Cancelling the alias must reach the platform event behind it, so an app presenting its own
  // error banner can suppress the browser's validation bubble.
  el.addEventListener("lr-invalid", (event) => event.preventDefault(), {
    once: true,
  });

  expect(el.checkValidity()).to.be.false;
  expect(aliases).to.have.lengthOf(2);
  expect(
    nativePrevented,
    "preventDefault() on lr-invalid suppresses the native validation bubble"
  ).to.deep.equal([false, true]);
});

it("clears a nullable reset default and safely normalizes an unsupported size", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating default-value="3" size="m"></lr-rating>`
  );

  (el as unknown as { defaultValue: number | null }).defaultValue = null;
  (el as unknown as { size: string }).size = "huge";
  await el.updateComplete;

  expect(el.defaultValue).to.equal(0);
  expect(el.value).to.equal(0);
  expect(el.hasAttribute("default-value")).to.equal(false);
  expect(el.dataset["effectiveSize"]).to.equal("m");
});

it("keeps native and prefixed change events silent for programmatic/default/reset writes", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-rating name="score" value="2"></lr-rating></form>
  `);
  const el = form.querySelector("lr-rating") as LyraRating;
  const events: string[] = [];
  el.addEventListener("change", () => events.push("change"));
  el.addEventListener("lr-change", () => events.push("lr-change"));

  el.value = 4;
  el.defaultValue = 1;
  form.reset();
  el.formStateRestoreCallback("3", "restore");

  expect(events).to.deep.equal([]);
});

it("clamps a non-finite or oversized max to a safe, bounded star count", async () => {
  const nan = await fixture<LyraRating>(
    html`<lr-rating max="abc"></lr-rating>`
  );
  expect(nan.getAttribute("aria-valuemax")).to.equal("5");
  expect(nan.shadowRoot!.querySelectorAll('[part="star"]').length).to.equal(5);

  const huge = await fixture<LyraRating>(
    html`<lr-rating max="1000000"></lr-rating>`
  );
  expect(huge.shadowRoot!.querySelectorAll('[part="star"]').length).to.equal(
    100
  );
});

it("clamps an out-of-range or non-finite value to [0, max]", async () => {
  const negative = await fixture<LyraRating>(
    html`<lr-rating value="-10" max="5"></lr-rating>`
  );
  expect(negative.getAttribute("aria-valuenow")).to.equal("0");

  const over = await fixture<LyraRating>(
    html`<lr-rating value="999" max="5"></lr-rating>`
  );
  expect(over.getAttribute("aria-valuenow")).to.equal("5");

  const nan = await fixture<LyraRating>(
    html`<lr-rating max="5"></lr-rating>`
  );
  nan.value = NaN;
  await nan.updateComplete;
  expect(nan.getAttribute("aria-valuenow")).to.equal("0");
});

it("falls back to a safe positive precision instead of throwing when precision is non-finite", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating value="2" precision="abc"></lr-rating>`
  );
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(() =>
    base.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    )
  ).to.not.throw();
  expect(el.value).to.equal(3);
});

it("participates in form submission under `name` while reset uses the independent default", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-rating name="score" value="2" max="5"></lr-rating></form>
  `);
  const el = form.querySelector("lr-rating") as LyraRating;
  expect(new FormData(form).get("score")).to.equal("2");

  el.value = 5;
  expect(
    new FormData(form).get("score"),
    "form value updates synchronously"
  ).to.equal("5");
  expect(el.form?.tagName).to.equal("FORM");
  expect(el.willValidate).to.be.true;

  form.reset();
  await el.updateComplete;
  expect(
    el.value,
    "form.reset() restores the default, not the live value attribute"
  ).to.equal(0);
});

it("keeps the reset default unclamped when default-value is parsed before max", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-rating name="score" default-value="8" max="10"></lr-rating></form>
  `);
  const el = form.querySelector("lr-rating") as LyraRating;
  expect(new FormData(form).get("score")).to.equal("8");
  el.value = 1;
  form.reset();
  expect(
    el.value,
    "the default must not have been frozen at the pre-max ceiling"
  ).to.equal(8);
});

it("blocks submission while `required` and unrated, and clears the flag once rated", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-rating name="score" required></lr-rating></form>
  `);
  const el = form.querySelector("lr-rating") as LyraRating;
  expect(el.checkValidity()).to.be.false;
  expect(el.validity.valueMissing).to.be.true;
  expect(el.validationMessage.length).to.be.greaterThan(0);
  expect(form.checkValidity()).to.be.false;
  expect(el.hasAttribute("aria-required"), "slider role omits aria-required").to.be.false;
  expect(el.getAttribute("aria-description")).to.equal(el.validationMessage);

  el.value = 3;
  expect(el.checkValidity()).to.be.true;
  expect(el.validity.valueMissing).to.be.false;
  expect(form.checkValidity()).to.be.true;

  const optional = await fixture<LyraRating>(html`<lr-rating></lr-rating>`);
  expect(
    optional.hasAttribute("aria-required"),
    "slider role never sets aria-required"
  ).to.equal(false);
  expect(optional.hasAttribute("aria-description")).to.equal(false);
});

// Custom states require both CustomStateSet and :state(). Query the host as a consumer would.
const supportsCustomStates = (() => {
  try {
    return typeof CustomStateSet === "function";
  } catch {
    return false;
  }
})();

const supportsStateSelector = (() => {
  try {
    document.createElement("div").matches(":state(probe)");
    return true;
  } catch {
    return false;
  }
})();

it("publishes required/optional and valid/invalid as :state() selectors", async function () {
  if (!supportsCustomStates || !supportsStateSelector) this.skip();
  const el = await fixture<LyraRating>(
    html`<lr-rating name="score"></lr-rating>`
  );
  const host = el as unknown as HTMLElement;
  expect(
    host.matches(":state(optional)"),
    "optional on a control with no constraint"
  ).to.be.true;
  expect(host.matches(":state(required)"), "required").to.be.false;
  expect(host.matches(":state(valid)"), "valid").to.be.true;
  expect(host.matches(":state(invalid)"), "invalid").to.be.false;

  el.required = true;
  expect(host.matches(":state(required)"), "required after the property is set")
    .to.be.true;
  expect(host.matches(":state(optional)"), "optional after the property is set")
    .to.be.false;
  expect(
    host.matches(":state(invalid)"),
    "a required unrated control is invalid"
  ).to.be.true;
  expect(host.matches(":state(valid)"), "valid while unrated").to.be.false;

  el.value = 4;
  expect(host.matches(":state(valid)"), "valid once rated").to.be.true;
  expect(host.matches(":state(invalid)"), "invalid once rated").to.be.false;
});

it("projects explicit valid and invalid states onto the host slider role", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating name="score" value="3"></lr-rating>`
  );
  await el.updateComplete;

  expect(el.getAttribute("role")).to.equal("slider");
  expect(el.getAttribute("aria-invalid")).to.equal("false");

  el.setCustomValidity("That score is disputed.");
  el.reportValidity();
  await el.updateComplete;
  expect(el.checkValidity()).to.be.false;
  expect(el.getAttribute("aria-invalid")).to.equal("true");

  el.setCustomValidity("");
  await el.updateComplete;
  expect(el.checkValidity()).to.be.true;
  expect(el.getAttribute("aria-invalid")).to.equal("false");
});

it("withholds user-valid/user-invalid until the user has rated or blurred the control", async function () {
  if (!supportsCustomStates || !supportsStateSelector) this.skip();
  const el = await fixture<LyraRating>(
    html`<lr-rating name="score" required></lr-rating>`
  );
  const host = el as unknown as HTMLElement;
  expect(
    host.matches(":state(invalid)"),
    "pristine required control is invalid"
  ).to.be.true;
  expect(
    host.matches(":state(user-invalid)"),
    "but not user-invalid before any interaction"
  ).to.be.false;
  expect(host.matches(":state(user-valid)"), "nor user-valid").to.be.false;

  // `focusout` is the blur signal that survives the shadow boundary.
  host.dispatchEvent(new Event("focusout", { bubbles: true, composed: true }));
  expect(
    host.matches(":state(user-invalid)"),
    "user-invalid once blurred while unrated"
  ).to.be.true;
  expect(host.matches(":state(user-valid)"), "user-valid while unrated").to.be
    .false;

  el.value = 3;
  expect(host.matches(":state(user-valid)"), "user-valid once rated").to.be
    .true;
  expect(host.matches(":state(user-invalid)"), "user-invalid once rated").to.be
    .false;
});

it("counts a click on the stars as interaction, without waiting for a blur", async function () {
  if (!supportsCustomStates || !supportsStateSelector) this.skip();
  const el = await fixture<LyraRating>(
    html`<lr-rating name="score" required max="5"></lr-rating>`
  );
  const host = el as unknown as HTMLElement;
  expect(host.matches(":state(user-invalid)"), "pristine").to.be.false;

  baseOf(el).dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    })
  );
  expect(el.value, "the key press rated the control").to.equal(1);
  expect(
    host.matches(":state(user-valid)"),
    "user-valid after a keyboard rating"
  ).to.be.true;
});

it("counts a reportValidity() call -- what a submit attempt runs -- as interaction", async function () {
  if (!supportsCustomStates || !supportsStateSelector) this.skip();
  const el = await fixture<LyraRating>(
    html`<lr-rating name="score" required></lr-rating>`
  );
  const host = el as unknown as HTMLElement;
  expect(host.matches(":state(user-invalid)"), "pristine").to.be.false;
  el.reportValidity();
  expect(
    host.matches(":state(user-invalid)"),
    "user-invalid after a reported validation"
  ).to.be.true;
});

it("goes pristine again after a form reset", async function () {
  if (!supportsCustomStates || !supportsStateSelector) this.skip();
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-rating name="score" required></lr-rating></form>
  `);
  const el = form.querySelector("lr-rating") as LyraRating;
  const host = el as unknown as HTMLElement;
  host.dispatchEvent(new Event("focusout", { bubbles: true, composed: true }));
  expect(host.matches(":state(user-invalid)"), "user-invalid after the blur").to
    .be.true;

  form.reset();
  expect(host.matches(":state(user-invalid)"), "a reset form is pristine again")
    .to.be.false;
  expect(
    host.matches(":state(invalid)"),
    "still intrinsically invalid, just not user-invalid"
  ).to.be.true;
});

it("blocks form submission with a consumer-supplied custom error, and reports it as validationMessage", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-rating name="score" value="3"></lr-rating></form>
  `);
  const el = form.querySelector("lr-rating") as LyraRating;
  let submits = 0;
  // Registered before any requestSubmit() below, so a successful submission can never navigate
  // the test page.
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submits += 1;
  });
  expect(el.checkValidity(), "valid before the custom error").to.be.true;

  el.setCustomValidity("That score is disputed.");
  expect(el.validity.customError).to.be.true;
  expect(el.checkValidity()).to.be.false;
  expect(el.validationMessage).to.equal("That score is disputed.");
  expect(form.checkValidity()).to.be.false;
  form.requestSubmit();
  expect(submits, "a custom error blocks submission").to.equal(0);

  el.resetValidity();
  expect(el.validity.customError).to.be.false;
  expect(el.validationMessage).to.equal("");
  form.requestSubmit();
  expect(
    submits,
    "submission is unblocked once the custom error is cleared"
  ).to.equal(1);
});

it("keeps a custom error through an intrinsic revalidation", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating name="score" required></lr-rating>`
  );
  el.setCustomValidity("Rejected by the server.");
  expect(el.validity.customError).to.be.true;

  // Rating the control re-runs updateValidity(), which is the traffic that used to wipe a custom
  // error out on every keystroke/click.
  el.value = 4;
  expect(el.validity.valueMissing, "the intrinsic error cleared").to.be.false;
  expect(el.validity.customError, "the custom error survived the recomputation")
    .to.be.true;
  expect(el.validationMessage).to.equal("Rejected by the server.");
  expect(el.checkValidity()).to.be.false;
});

it("keeps a custom error across a form reset, matching native setCustomValidity semantics", async () => {
  // Native `form.reset()` restores a control's value and pristine-ness, but never clears a
  // consumer-set custom error -- only another `setCustomValidity('')` does. This control matches.
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-rating name="score" default-value="2"></lr-rating></form>
  `);
  const el = form.querySelector("lr-rating") as LyraRating;
  el.value = 5;
  el.setCustomValidity("Already scored by this reviewer.");

  form.reset();
  await el.updateComplete;
  expect(el.value, "the reset restored the declarative default").to.equal(2);
  expect(el.validity.customError, "the custom error outlives the reset").to.be
    .true;
  expect(el.validationMessage).to.equal("Already scored by this reviewer.");
  expect(el.checkValidity()).to.be.false;
});

it("restores the computed validity when a custom error is cleared, rather than forcing the control valid", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating name="score" required></lr-rating>`
  );
  expect(el.validity.valueMissing, "required and unrated to begin with").to.be
    .true;

  el.setCustomValidity("Rejected by the server.");
  expect(el.validity.customError).to.be.true;

  el.setCustomValidity("");
  expect(el.validity.customError).to.be.false;
  expect(
    el.validity.valueMissing,
    "an unrated required control is still missing a value"
  ).to.be.true;
  expect(
    el.checkValidity(),
    "clearing the custom error must not force the control valid"
  ).to.be.false;
  expect(
    el.validationMessage.length,
    "the intrinsic message is republished"
  ).to.be.greaterThan(0);
});

it("publishes a custom error through the validity custom states", async function () {
  if (!supportsCustomStates || !supportsStateSelector) this.skip();
  const el = await fixture<LyraRating>(
    html`<lr-rating name="score" value="3"></lr-rating>`
  );
  const host = el as unknown as HTMLElement;
  expect(host.matches(":state(valid)"), "valid before the custom error").to.be
    .true;

  el.setCustomValidity("Rejected by the server.");
  expect(
    host.matches(":state(invalid)"),
    "invalid synchronously, not on the next Lit update"
  ).to.be.true;
  expect(host.matches(":state(valid)")).to.be.false;
  expect(
    host.matches(":state(user-invalid)"),
    "still pristine until the user has a turn"
  ).to.be.false;

  el.reportValidity();
  expect(
    host.matches(":state(user-invalid)"),
    "a reported validation counts as interaction"
  ).to.be.true;

  el.setCustomValidity("");
  expect(host.matches(":state(valid)")).to.be.true;
  expect(host.matches(":state(user-valid)")).to.be.true;
  expect(host.matches(":state(user-invalid)")).to.be.false;
});

it("inherits an ancestor fieldset disablement without mutating its own `disabled` property", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <fieldset><lr-rating name="score" value="2"></lr-rating></fieldset>
    </form>
  `);
  const el = form.querySelector("lr-rating") as LyraRating;
  const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
  await el.updateComplete;

  fieldset.disabled = true;
  await el.updateComplete;
  expect(el.disabled, "fieldset state must not mutate the public property").to
    .be.false;
  expect(el.effectiveDisabled).to.be.true;
  expect(el.getAttribute("aria-disabled")).to.equal("true");
  expect(el.getAttribute("tabindex")).to.equal("-1");
  expect(
    getComputedStyle(baseOf(el)).cursor,
    ":host(:disabled) tracks the fieldset"
  ).to.equal("not-allowed");

  let delegatedCalls = 0;
  el.addEventListener("click", () => {
    delegatedCalls += 1;
  });
  el.click();
  el.focus();
  expect(
    delegatedCalls,
    "fieldset disablement gates host click activation"
  ).to.equal(0);
  expect(document.activeElement === el, "fieldset disablement gates host focus")
    .to.be.false;

  baseOf(el).dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    })
  );
  expect(el.value, "a fieldset-disabled rating is not settable").to.equal(2);

  fieldset.disabled = false;
  await el.updateComplete;
  expect(el.effectiveDisabled).to.be.false;
  expect(getComputedStyle(baseOf(el)).cursor).to.equal("pointer");
});

it("restores a numeric value through formStateRestoreCallback", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating name="score" max="5"></lr-rating>`
  );
  el.formStateRestoreCallback("4", "restore");
  expect(el.value).to.equal(4);
  el.formStateRestoreCallback(null, "restore");
  expect(el.value).to.equal(0);
});

it("accepts max as an attribute input without reflecting property writes", async () => {
  const el = await fixture<LyraRating>(html`<lr-rating></lr-rating>`);

  el.max = 7;
  await el.updateComplete;
  expect(el.hasAttribute("max")).to.equal(false);
  expect(el.getAttribute("aria-valuemax")).to.equal("7");

  el.setAttribute("max", "3");
  await el.updateComplete;
  expect(el.max).to.equal(3);
  expect(el.getAttribute("aria-valuemax")).to.equal("3");
});

it("separates the live numeric value attribute from the reflected current default", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-rating name="score" value="2"></lr-rating></form>
  `);
  const el = form.querySelector("lr-rating") as LyraRating;
  expect(el.value).to.equal(2);
  expect(el.defaultValue).to.equal(0);

  el.value = 4;
  expect(el.getAttribute("value")).to.equal("2");
  el.setAttribute("value", "3");
  await el.updateComplete;
  expect(el.defaultValue).to.equal(0);
  expect(el.value, "attribute mutation updates live state").to.equal(3);

  form.reset();
  expect(el.value).to.equal(0);
  el.defaultValue = 1;
  expect(el.getAttribute("default-value")).to.equal("1");
  expect(el.value, "after reset the live value is pristine again").to.equal(1);
});

it("treats a removed value attribute as a live zero without changing the reset default", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-rating name="score" value="2"></lr-rating></form>
  `);
  const el = form.querySelector("lr-rating") as LyraRating;

  el.value = 4;
  el.removeAttribute("value");
  await el.updateComplete;
  expect(el.defaultValue).to.equal(0);
  expect(el.value, "attribute removal updates the live score").to.equal(0);

  form.reset();
  expect(el.value).to.equal(0);
});

it("accepts default-value as a reset-default alias without overwriting a dirty live score", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-rating name="score" default-value="2"></lr-rating></form>
  `);
  const el = form.querySelector("lr-rating") as LyraRating;
  expect(el.defaultValue).to.equal(2);
  expect(el.value).to.equal(2);
  expect(new FormData(form).get("score")).to.equal("2");

  el.value = 4;
  el.setAttribute("default-value", "3");
  await el.updateComplete;
  expect(el.defaultValue).to.equal(3);
  expect(
    el.value,
    "an alias mutation updates only the reset target after the value is dirty"
  ).to.equal(4);

  form.reset();
  expect(el.value).to.equal(3);
});

it("clears the name attribute when the name property is set back to empty or null", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating name="score"></lr-rating>`
  );
  expect(el.hasAttribute("name")).to.be.true;

  el.name = "";
  expect(el.hasAttribute("name")).to.be.false;

  el.name = "score";
  expect(el.getAttribute("name")).to.equal("score");
  el.name = null as unknown as string;
  expect(el.hasAttribute("name")).to.be.false;
});

it("the form property setter associates the element with an explicit form owner", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <form id="explicit-owner"></form>
      <lr-rating></lr-rating>
    </div>
  `);
  const el = wrapper.querySelector("lr-rating") as LyraRating;
  const explicitForm = wrapper.querySelector("form") as HTMLFormElement;
  el.form = explicitForm;
  expect(el.form === explicitForm).to.equal(true);
});

it("coerces JavaScript string and nullish writes through the public value, default and validity APIs", async () => {
  const form = await fixture<HTMLFormElement>(
    html`<form><lr-rating name="score" default-value="3"></lr-rating></form>`
  );
  const el = form.querySelector<LyraRating>("lr-rating")!;
  expect(el.defaultValue).to.equal(3);

  (el as unknown as { value: unknown }).value = "4";
  await el.updateComplete;
  expect(el.value).to.equal(4);
  expect(el.getAttribute("aria-valuenow")).to.equal("4");
  expect(new FormData(form).get("score")).to.equal("4");

  // Removing the compatibility attribute clears the reset default rather than keeping a stale one.
  el.removeAttribute("default-value");
  await el.updateComplete;
  expect(el.defaultValue).to.equal(0);
  form.reset();
  await el.updateComplete;
  expect(el.value).to.equal(0);

  el.setCustomValidity("Disputed");
  expect(el.validity.customError).to.equal(true);
  el.setCustomValidity(undefined as unknown as string);
  expect(el.validity.customError).to.equal(false);
  expect(el.validationMessage).to.equal("");
});
