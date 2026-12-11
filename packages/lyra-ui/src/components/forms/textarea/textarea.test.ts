import { assertCallsBaseWillUpdate } from '../../../../test/contracts/form-lifecycle.js';
import { assertNativeFocusBlurPair } from '../../../../test/contracts/native-focus-blur.js';
import { assertInvalidAlias } from '../../../../test/contracts/invalid-alias.js';
import { fixture, expect, html, oneEvent, waitUntil, nextFrame } from "@open-wc/testing";
import "../../lr-textarea.js";
import type { LyraTextarea } from "../../lr-textarea.js";
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from "../../../internal/announcer.js";
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import { resolvedColorToken } from "../../../../test/color-contrast.js";

it("emits one cancelable lr-invalid alias when a validity check fails", async () => {
  const el = await fixture<LyraTextarea>(
    html`<lr-textarea required aria-label="Notes"></lr-textarea>`
  );
  assertInvalidAlias(el, { native: 'ignore' });
});

it("forwards preventDefault() on lr-invalid to the native invalid event", async () => {
  const el = await fixture<LyraTextarea>(
    html`<lr-textarea required aria-label="Notes"></lr-textarea>`
  );
  assertInvalidAlias(el, { alias: 'cancel', native: 'cancelled', nativeCancelable: true });
});

it("leaves the native invalid event alone when the lr-invalid alias is not cancelled", async () => {
  const el = await fixture<LyraTextarea>(
    html`<lr-textarea required aria-label="Notes"></lr-textarea>`
  );
  assertInvalidAlias(el, { alias: 'ignore' });
});

it("bars constraint validation while disabled, fieldset-disabled or readonly", async () => {
  // Native <textarea required disabled>/<textarea required readonly> match neither :valid nor
  // :invalid; a barred lyra control must not raise valueMissing or publish
  // :state(invalid)/:state(user-invalid) either.
  const el = await fixture<LyraTextarea>(
    html`<lr-textarea required aria-label="Notes" disabled></lr-textarea>`
  );
  expect(el.validity.valueMissing, "disabled + required").to.be.false;
  expect(el.validity.valid).to.be.true;
  expect(el.matches(":state(invalid)"), "disabled must not be :state(invalid)")
    .to.be.false;
  el.reportValidity();
  expect(
    el.matches(":state(user-invalid)"),
    "disabled must not be :state(user-invalid)"
  ).to.be.false;

  el.disabled = false;
  await el.updateComplete;
  expect(el.validity.valueMissing, "enabled again").to.be.true;
  expect(el.matches(":state(invalid)")).to.be.true;

  el.readonly = true;
  await el.updateComplete;
  expect(el.validity.valueMissing, "readonly + required").to.be.false;
  expect(el.matches(":state(invalid)"), "readonly must not be :state(invalid)")
    .to.be.false;

  const form = await fixture<HTMLFormElement>(html`
    <form>
      <fieldset disabled>
        <lr-textarea required aria-label="Nested" name="nested"></lr-textarea>
      </fieldset>
    </form>
  `);
  const nested = form.querySelector("lr-textarea") as LyraTextarea;
  await nested.updateComplete;
  expect(nested.disabled, "a fieldset never mutates the control own disabled")
    .to.be.false;
  expect(nested.validity.valueMissing, "fieldset-disabled + required").to.be
    .false;
  expect(nested.matches(":state(invalid)")).to.be.false;
});

it("falls back from an invalid runtime resize value without injecting declarations", async () => {
  const el = await fixture<LyraTextarea>(html`<lr-textarea></lr-textarea>`);
  el.resize = "both;position:fixed" as unknown as LyraTextarea["resize"];
  await el.updateComplete;
  const textarea = el.shadowRoot!.querySelector("textarea")!;
  expect(textarea.style.resize).to.equal("vertical");
  expect(textarea.style.position).to.equal("");
  el.resize = "both";
  await el.updateComplete;
  expect(textarea.style.resize).to.equal("both");
});

it("reflects the pinned Web Awesome resize property", async () => {
  const el = await fixture<LyraTextarea>(html`<lr-textarea></lr-textarea>`);
  el.resize = "horizontal";
  await el.updateComplete;
  expect(el.getAttribute("resize")).to.equal("horizontal");
});

it("declares a non-zero transition on the textarea border so hover/focus ease like lr-button", async () => {
  const el = await fixture<LyraTextarea>(
    html`<lr-textarea aria-label="Notes"></lr-textarea>`
  );
  const textarea =
    el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  const computed = getComputedStyle(textarea);
  expect(computed.transitionDuration).to.not.equal("0s");
  expect(computed.transitionProperty).to.include("border-color");
});

it("leaves the resting textarea border colour unchanged (unset-regression)", async () => {
  const el = await fixture<LyraTextarea>(
    html`<lr-textarea
      aria-label="Notes"
      style="--lr-textarea-border-color: rgb(9, 10, 11)"
    ></lr-textarea>`
  );
  const textarea =
    el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  expect(getComputedStyle(textarea).borderTopColor).to.equal("rgb(9, 10, 11)");
});

it("themes the textarea hover border through a component hook", async () => {
  const el = await fixture<LyraTextarea>(html`
    <lr-textarea data-lr-theme-scope
      aria-label="Notes"
      style="--lr-transition-fast: 0s; --lr-textarea-hover-border-color: rgb(1, 2, 3)"
    ></lr-textarea>
  `);
  const textarea =
    el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  const rect = textarea.getBoundingClientRect();
  try {
    await sendMouse({
      type: "move",
      position: [
        Math.round(rect.left + rect.width / 2),
        Math.round(rect.top + rect.height / 2),
      ],
    });
    expect(getComputedStyle(textarea).borderTopColor).to.equal("rgb(1, 2, 3)");
  } finally {
    await resetMouse();
  }
});

it("turns the focused textarea border brand when the hook is unset, like every sibling field", async () => {
  const el = await fixture<LyraTextarea>(
    html`<lr-textarea data-lr-theme-scope
      aria-label="Notes"
      style="--lr-transition-fast: 0s"
    ></lr-textarea>`
  );
  const textarea =
    el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  textarea.focus();
  expect(getComputedStyle(textarea).borderTopColor).to.equal(resolvedColorToken(el.shadowRoot!, "--lr-color-brand"));
  // The outline is transparent until forced colours paint it, so no extra ring shows here.
  const { outlineStyle, outlineColor } = getComputedStyle(textarea);
  expect(outlineStyle === "none" || outlineColor === "rgba(0, 0, 0, 0)", "no visible outline ring").to.equal(true);
});

it("themes the textarea focus border through a component hook", async () => {
  const el = await fixture<LyraTextarea>(html`
    <lr-textarea data-lr-theme-scope
      aria-label="Notes"
      style="--lr-transition-fast: 0s; --lr-textarea-focus-border-color: rgb(1, 2, 3)"
    ></lr-textarea>
  `);
  const textarea =
    el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  textarea.focus();
  expect(getComputedStyle(textarea).borderTopColor).to.equal("rgb(1, 2, 3)");
});

it('keeps the configured focus border while the focused textarea is hovered', async () => {
  const el = await fixture<LyraTextarea>(html`
    <lr-textarea
      data-lr-theme-scope
      appearance="plain"
      aria-label="Notes"
      style="
        --lr-transition-fast: 0s;
        --lr-textarea-hover-border-color: transparent;
        --lr-textarea-focus-border-color: rgb(23, 23, 23);
      "
    ></lr-textarea>
  `);
  const textarea = el.shadowRoot!.querySelector('textarea')!;
  await focusByKeyboard(textarea);
  try {
    await hoverUntilMatched(textarea, 'the pointer reached the focused textarea');
    expect(textarea.matches(':focus:hover')).to.be.true;
    expect(getComputedStyle(textarea).borderTopColor).to.equal('rgb(23, 23, 23)');
  } finally {
    await resetMouse();
  }
});

it("suppresses host click/focus in the same task that fieldset disablement starts", async () => {
  const form = (await fixture(html`
    <form>
      <fieldset><lr-textarea></lr-textarea></fieldset>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-textarea") as LyraTextarea;
  const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  let clicks = 0;
  textarea.addEventListener("click", () => clicks++);

  el.click();
  expect(clicks).to.equal(1);
  fieldset.disabled = true;
  el.click();
  el.focus();
  expect(clicks).to.equal(1);
  expect(el.shadowRoot!.activeElement === null).to.be.true;
});

it("calls super.willUpdate so a future LyraElement/mixin lifecycle hook stays wired in", async () => {
  await assertCallsBaseWillUpdate('lr-textarea', async () =>
    (await fixture(html`<lr-textarea></lr-textarea>`)) as LyraTextarea
  );
});

it('defaults to the mapped rows=4, resize="vertical", editable, and an empty value', async () => {
  const el = (await fixture(html`<lr-textarea></lr-textarea>`)) as LyraTextarea;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  expect(el.rows).to.equal(4);
  expect(el.resize).to.equal("vertical");
  expect(el.value).to.equal("");
  expect(el.readonly).to.equal(false);
  expect(el.hasAttribute("readonly")).to.equal(false);
  expect(textarea.readOnly).to.equal(false);
});

it("reflects rows/placeholder onto the native textarea", async () => {
  const el = (await fixture(
    html`<lr-textarea rows="6" placeholder="Notes"></lr-textarea>`
  )) as LyraTextarea;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  expect(textarea.rows).to.equal(6);
  expect(textarea.placeholder).to.equal("Notes");
});

it("applies resize onto the native textarea", async () => {
  const el = (await fixture(
    html`<lr-textarea resize="none"></lr-textarea>`
  )) as LyraTextarea;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  expect(getComputedStyle(textarea).resize).to.equal("none");
});

it("updates value and fires lr-input on user typing", async () => {
  const el = (await fixture(html`<lr-textarea></lr-textarea>`)) as LyraTextarea;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  textarea.value = "hello";
  setTimeout(() =>
    textarea.dispatchEvent(new Event("input", { bubbles: true }))
  );
  const ev = await oneEvent(el, "lr-input");
  expect(ev.detail).to.deep.equal({ value: "hello" });
  expect(el.value).to.equal("hello");
});

it("relays exactly one native InputEvent payload and one Event change plus their typed aliases", async () => {
  const el = (await fixture(html`<lr-textarea></lr-textarea>`)) as LyraTextarea;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  const seen: Array<{ type: string; event: Event }> = [];
  for (const type of ["input", "lr-input", "change", "lr-change"]) {
    el.addEventListener(type, (event) => seen.push({ type, event }));
  }
  textarea.value = "hello";
  textarea.dispatchEvent(
    new InputEvent("input", {
      bubbles: true,
      composed: true,
      data: "o",
      inputType: "insertText",
      isComposing: true,
    })
  );
  textarea.dispatchEvent(
    new Event("change", { bubbles: true, composed: true })
  );

  expect(seen.map(({ type }) => type)).to.deep.equal([
    "input",
    "lr-input",
    "change",
    "lr-change",
  ]);
  const [inputEntry, inputAlias, changeEntry, changeAlias] = seen;
  if (!inputEntry || !inputAlias || !changeEntry || !changeAlias) {
    throw new Error('The textarea event sequence was incomplete.');
  }
  const inputEvent = inputEntry.event;
  if (!(inputEvent instanceof InputEvent)) throw new Error('The relayed input was not an InputEvent.');
  expect(inputEvent instanceof InputEvent).to.be.true;
  expect(inputEvent.target === el && inputEvent.bubbles && inputEvent.composed)
    .to.be.true;
  expect(inputEvent.data).to.equal("o");
  expect(inputEvent.inputType).to.equal("insertText");
  expect(inputEvent.isComposing).to.be.true;
  expect(changeEntry.event.constructor === Event).to.be.true;
  expect(
    changeEntry.event.target === el &&
      changeEntry.event.bubbles &&
      changeEntry.event.composed
  ).to.be.true;
  expect(inputAlias.event instanceof CustomEvent).to.be.true;
  expect(changeAlias.event instanceof CustomEvent).to.be.true;
});

it("contains stale native edit and focus events delivered during same-task disablement", async () => {
  const el = (await fixture(
    html`<lr-textarea value="original"></lr-textarea>`
  )) as LyraTextarea;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  const aliases: string[] = [];
  el.addEventListener("lr-input", () => aliases.push("lr-input"));
  el.addEventListener("lr-change", () => aliases.push("lr-change"));

  el.disabled = true;
  textarea.value = "stale edit";
  textarea.dispatchEvent(new InputEvent("input", { bubbles: true }));
  textarea.dispatchEvent(new Event("change", { bubbles: true }));
  textarea.dispatchEvent(new FocusEvent("focus"));

  expect(el.value).to.equal("original");
  expect(aliases).to.deep.equal([]);
});

it("fires lr-change on native change (blur-after-edit timing)", async () => {
  const el = (await fixture(html`<lr-textarea></lr-textarea>`)) as LyraTextarea;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  textarea.value = "committed";
  setTimeout(() =>
    textarea.dispatchEvent(new Event("change", { bubbles: true }))
  );
  const ev = await oneEvent(el, "lr-change");
  expect(ev.detail).to.deep.equal({ value: "committed" });
});

it("participates in native form validation via required", async () => {
  const el = (await fixture(
    html`<lr-textarea required name="notes"></lr-textarea>`
  )) as LyraTextarea;
  expect(el.checkValidity()).to.be.false;
  el.value = "filled in";
  expect(el.checkValidity()).to.be.true;
});

describe("readonly", () => {
  it("reactively reflects and forwards readonly while preserving focus and selection", async () => {
    const el = (await fixture(html`
      <lr-textarea readonly value="selectable text"></lr-textarea>
    `)) as LyraTextarea;
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;

    expect(el.readonly).to.equal(true);
    expect(el.hasAttribute("readonly")).to.equal(true);
    expect(textarea.readOnly).to.equal(true);
    expect(textarea.disabled).to.equal(false);

    el.focus();
    el.setSelectionRange(0, 10);
    expect(el.shadowRoot!.activeElement?.id).to.equal("textarea");
    expect(el.selectionStart).to.equal(0);
    expect(el.selectionEnd).to.equal(10);

    el.readonly = false;
    await el.updateComplete;
    expect(el.hasAttribute("readonly")).to.equal(false);
    expect(textarea.readOnly).to.equal(false);
  });

  it("submits readonly values while suspending and restoring required and length validity", async () => {
    const form = (await fixture(html`
      <form>
        <lr-textarea
          name="notes"
          value="abc"
          minlength="5"
          required
          readonly
        ></lr-textarea>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-textarea") as LyraTextarea;

    expect(new FormData(form).get("notes")).to.equal("abc");
    expect(el.effectiveDisabled).to.equal(false);
    expect(el.validity.valid).to.equal(true);

    el.readonly = false;
    await el.updateComplete;
    expect(el.validity.tooShort).to.equal(true);

    el.readonly = true;
    await el.updateComplete;
    expect(el.validity.valid).to.equal(true);

    el.value = "";
    expect(el.validity.valid).to.equal(true);
    el.readonly = false;
    await el.updateComplete;
    expect(el.validity.valueMissing).to.equal(true);
  });

  it("keeps programmatic range edits form-synchronized and silent while readonly", async () => {
    const form = (await fixture(html`
      <form>
        <lr-textarea name="notes" value="hello world" readonly></lr-textarea>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-textarea") as LyraTextarea;
    const seen: string[] = [];
    for (const name of ["input", "change", "lr-input", "lr-change"]) {
      el.addEventListener(name, () => seen.push(name));
    }

    el.setRangeText("there", 6, 11);
    expect(el.value).to.equal("hello there");
    expect(new FormData(form).get("notes")).to.equal("hello there");
    expect(seen).to.deep.equal([]);
  });
});

describe("length constraints", () => {
  it("forwards minlength/maxlength onto the native textarea", async () => {
    const el = (await fixture(
      html`<lr-textarea minlength="2" maxlength="8"></lr-textarea>`
    )) as LyraTextarea;
    const native = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(el.minlength).to.equal(2);
    expect(el.maxlength).to.equal(8);
    expect(native.minLength).to.equal(2);
    expect(native.maxLength).to.equal(8);
  });

  it("bridges tooLong to the host validity", async () => {
    const el = (await fixture(
      html`<lr-textarea maxlength="3"></lr-textarea>`
    )) as LyraTextarea;
    const native = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    native.focus();
    native.value = "abcdef";
    native.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;

    expect(el.validity.tooLong).to.equal(true);
    expect(el.checkValidity()).to.equal(false);
  });

  it("bridges tooShort to the host validity", async () => {
    const el = (await fixture(
      html`<lr-textarea minlength="5"></lr-textarea>`
    )) as LyraTextarea;
    const native = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    native.focus();
    native.value = "ab";
    native.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;

    expect(el.validity.tooShort).to.equal(true);
    expect(el.checkValidity()).to.equal(false);
    // Native `minlength` never fires on an empty value -- an empty optional field stays valid.
    native.value = "";
    native.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    expect(el.validity.tooShort).to.equal(false);
    expect(el.checkValidity()).to.equal(true);
  });

  it("reports a programmatically assigned over-length value as invalid, despite the native dirty-value flag", async () => {
    const el = (await fixture(
      html`<lr-textarea maxlength="3"></lr-textarea>`
    )) as LyraTextarea;
    el.value = "abcdef";
    expect(el.validity.tooLong).to.equal(true);
    expect(el.checkValidity()).to.equal(false);
    el.value = "ab";
    expect(el.validity.tooLong).to.equal(false);
    expect(el.checkValidity()).to.equal(true);
  });

  it("recomputes validity when maxlength narrows below the current value without a value write", async () => {
    const el = (await fixture(
      html`<lr-textarea value="abcdef"></lr-textarea>`
    )) as LyraTextarea;
    expect(el.checkValidity()).to.equal(true);
    el.maxlength = 3;
    await el.updateComplete;
    expect(el.validity.tooLong).to.equal(true);
    expect(el.checkValidity()).to.equal(false);
  });

  it("keeps the localized required message and reports required + empty ahead of any length check", async () => {
    const el = (await fixture(
      html`<lr-textarea required minlength="5"></lr-textarea>`
    )) as LyraTextarea;
    el.strings = { fieldRequired: "Ce champ est obligatoire." };
    expect(el.validity.valueMissing).to.equal(true);
    expect(el.validity.tooShort).to.equal(false);
    expect(el.validationMessage).to.equal("This field is required.");
    el.value = "";
    expect(el.validationMessage).to.equal("Ce champ est obligatoire.");
  });

  it("unset regression: renders and validates exactly as before when minlength/maxlength are unset", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    const native = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(el.minlength).to.equal(undefined);
    expect(el.maxlength).to.equal(undefined);
    expect(native.hasAttribute("minlength")).to.equal(false);
    expect(native.hasAttribute("maxlength")).to.equal(false);
    // -1 is the native "no limit" sentinel for an absent minlength/maxlength.
    expect(native.minLength).to.equal(-1);
    expect(native.maxLength).to.equal(-1);

    el.value =
      "a value far longer than any plausible default limit would ever allow";
    expect(el.checkValidity()).to.equal(true);
    expect(el.validity.tooLong).to.equal(false);
    expect(el.validity.tooShort).to.equal(false);
    expect(el.validationMessage).to.equal("");
  });

  it("uses one native-effective limit for negative and fractional maxlength values", async () => {
    const el = (await fixture(html`
      <lr-textarea with-count value="abc" aria-label="Notes"></lr-textarea>
    `)) as LyraTextarea;
    const native = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    el.strings = {
      textareaCharacterCount: "{count} chars",
      textareaCharactersRemaining: "{count} left",
    };

    el.maxlength = -1;
    await el.updateComplete;
    expect(native.maxLength).to.equal(-1);
    expect(el.validity.tooLong).to.be.false;
    expect(
      el.shadowRoot!.querySelector('[part="count"]')!.textContent!.trim()
    ).to.equal("3 chars");

    el.maxlength = 2.5;
    await el.updateComplete;
    expect(native.maxLength).to.equal(2);
    expect(el.validity.tooLong).to.be.true;
    expect(
      el.shadowRoot!.querySelector('[part="count"]')!.textContent!.trim()
    ).to.equal("0 left");
  });
});

it("is accessible", async () => {
  const el = (await fixture(
    html`<lr-textarea placeholder="Notes"></lr-textarea>`
  )) as LyraTextarea;
  await expect(el).to.be.accessible();
});

it("is accessible with a populated label/hint/errorText (the parts never rendered by the bare-placeholder case above)", async () => {
  const el = (await fixture(
    html`<lr-textarea
      label="Notes"
      hint="Keep it short"
      error-text="Required"
      required
    ></lr-textarea>`
  )) as LyraTextarea;
  await expect(el).to.be.accessible();
});

describe("label/hint/error chrome", () => {
  it("renders no chrome when label/hint/errorText are unset (today's exact bare output)", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    const label = el.shadowRoot!.querySelector(
      '[part="form-control-label"]'
    ) as HTMLElement;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(label.hidden).to.be.true;
    expect(hint.hidden).to.be.true;
    expect(error.hidden).to.be.true;
  });

  it("renders label/hint/errorText text and un-hides the matching parts", async () => {
    const el = (await fixture(
      html`<lr-textarea
        label="Notes"
        hint="Keep it short"
        error-text="Required"
      ></lr-textarea>`
    )) as LyraTextarea;
    const label = el.shadowRoot!.querySelector(
      '[part="form-control-label"]'
    ) as HTMLElement;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(label.hidden).to.be.false;
    expect(label.textContent).to.contain("Notes");
    expect(hint.hidden).to.be.false;
    expect(hint.textContent).to.contain("Keep it short");
    expect(error.hidden).to.be.false;
    expect(error.textContent).to.contain("Required");
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(textarea.getAttribute("aria-describedby")).to.equal(
      `${error.id} ${hint.id}`
    );
    expect(textarea.getAttribute("aria-invalid")).to.equal("true");
  });

  it("merges a host aria-describedby into the internal textarea's own aria-describedby", async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <span id="textarea-external-description">External description</span>
        <lr-textarea
          aria-describedby="textarea-external-description"
          hint="Keep it short"
          error-text="Required"
        ></lr-textarea>
      </div>
    `);
    const el = wrapper.querySelector("lr-textarea") as LyraTextarea;
    await el.updateComplete;
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement & {
      ariaDescribedByElements?: readonly Element[] | null;
    };
    const hint = el.shadowRoot!.querySelector(
      '[part~="hint"]'
    ) as HTMLElement;
    const error = el.shadowRoot!.querySelector(
      '[part="error"]'
    ) as HTMLElement;
    const describedByIds = Reflect.has(textarea, "ariaDescribedByElements")
      ? Array.from(textarea.ariaDescribedByElements ?? []).map((node) => node.id)
      : textarea.getAttribute("aria-describedby")?.match(/\S+/g) ?? [];
    expect(describedByIds).to.include("textarea-external-description");
    expect(describedByIds).to.include(error.id);
    expect(describedByIds).to.include(hint.id);
  });

  it("supports label, hint, and error slots with same-shadow description ids", async () => {
    const el = (await fixture(html`
      <lr-textarea>
        <span slot="label">Slotted notes</span>
        <span slot="hint">Slotted hint</span>
        <span slot="error">Slotted error</span>
      </lr-textarea>
    `)) as LyraTextarea;
    await el.updateComplete;
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(
      (
        el.shadowRoot!.querySelector(
          '[part="form-control-label"]'
        ) as HTMLElement
      ).hidden
    ).to.be.false;
    expect(hint.hidden).to.be.false;
    expect(error.hidden).to.be.false;
    expect(textarea.getAttribute("aria-describedby")).to.equal(
      `${error.id} ${hint.id}`
    );
  });

  it("shows a required asterisk on the label only when required", async () => {
    const el = (await fixture(
      html`<lr-textarea label="Notes" required></lr-textarea>`
    )) as LyraTextarea;
    const label = el.shadowRoot!.querySelector(
      '[part="form-control-label"]'
    ) as HTMLElement;
    expect(getComputedStyle(label, "::after").content).to.contain("*");
  });
});

describe("accessibleLabel", () => {
  it("falls back to placeholder, then the localized default, when unset", async () => {
    const noLabel = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    const withPlaceholder = (await fixture(
      html`<lr-textarea placeholder="Code"></lr-textarea>`
    )) as LyraTextarea;
    const ta1 = noLabel.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const ta2 = withPlaceholder.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(ta1.getAttribute("aria-label")).to.equal("Text");
    expect(ta2.getAttribute("aria-label")).to.equal("Code");
  });

  it("aria-label host attribute takes precedence over label and placeholder", async () => {
    const el = (await fixture(
      html`<lr-textarea
        label="Notes"
        placeholder="ph"
        aria-label="Custom name"
      ></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    expect(ta.getAttribute("aria-label")).to.equal("Custom name");
  });

  it("preserves an explicitly empty host aria-label instead of applying a fallback", async () => {
    const el = (await fixture(html`
      <lr-textarea label="Notes" placeholder="ph" aria-label=""></lr-textarea>
    `)) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    expect(ta.getAttribute("aria-label")).to.equal("");
  });

  it("routes the default textbox name through localization overrides", async () => {
    const el = (await fixture(html`
      <lr-textarea
        .strings=${{ textareaLabel: "Texte multiligne" }}
      ></lr-textarea>
    `)) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    expect(ta.getAttribute("aria-label")).to.equal("Texte multiligne");
  });
});

describe('resize="auto"', () => {
  it('accepts "auto" as a resize value and sets native CSS resize to none (no manual handle)', async () => {
    const el = (await fixture(
      html`<lr-textarea resize="auto"></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    expect(getComputedStyle(ta).resize).to.equal("none");
  });

  it('sizes an empty field from rows even when its placeholder wraps', async () => {
    const example = await fixture(html`
      <div style="inline-size: 8rem">
        <lr-textarea resize="auto" rows="1" aria-label="Control"></lr-textarea>
        <lr-textarea
          resize="auto"
          rows="1"
          aria-label="Notes"
          placeholder="Describe your experience and include any details that would help us follow up."
        ></lr-textarea>
      </div>
    `);
    const control = example.querySelector<LyraTextarea>('lr-textarea[aria-label="Control"]')!;
    const field = example.querySelector<LyraTextarea>('lr-textarea[aria-label="Notes"]')!;
    const controlTextarea = control.shadowRoot!.querySelector('textarea')!;
    const textarea = field.shadowRoot!.querySelector('textarea')!;
    const rowHeight = controlTextarea.getBoundingClientRect().height;
    expect(textarea.getBoundingClientRect().height, 'empty with placeholder').to.be.closeTo(rowHeight, 1);

    field.value = 'One\nTwo\nThree';
    await field.updateComplete;
    expect(textarea.getBoundingClientRect().height, 'value grows the field').to.be.greaterThan(rowHeight);

    field.value = '';
    await field.updateComplete;
    expect(textarea.getBoundingClientRect().height, 'clearing restores the empty height').to.be.closeTo(rowHeight, 1);
    expect(textarea.placeholder).to.equal(field.placeholder);
  });

  it("grows the textarea block-size to fit typed content that exceeds the initial rows", async () => {
    const el = (await fixture(
      html`<lr-textarea resize="auto" rows="1"></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    const initialHeight = ta.getBoundingClientRect().height;
    ta.value = "line one\nline two\nline three\nline four\nline five";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    expect(ta.getBoundingClientRect().height).to.be.greaterThan(initialHeight);
  });

  it("grows after a programmatic value assignment", async () => {
    const el = (await fixture(
      html`<lr-textarea resize="auto" rows="1"></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    const initialHeight = ta.getBoundingClientRect().height;
    el.value = "line one\nline two\nline three\nline four";
    await el.updateComplete;
    expect(ta.getBoundingClientRect().height).to.be.greaterThan(initialHeight);
  });

  it("respects --lr-textarea-max-block-size and scrolls overflow", async () => {
    const el = (await fixture(html`
      <lr-textarea
        resize="auto"
        rows="1"
        style="--lr-textarea-max-block-size: 3rem"
      ></lr-textarea>
    `)) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    ta.value = Array.from({ length: 20 }, (_, index) => `line ${index}`).join(
      "\n"
    );
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    const max = parseFloat(getComputedStyle(ta).maxBlockSize);
    expect(ta.getBoundingClientRect().height).to.be.at.most(max + 0.5);
    expect(getComputedStyle(ta).overflowY).to.equal("auto");
  });

  it('resolves a percentage cap against the available height and follows parent resizing', async () => {
    const el = await fixture<LyraTextarea>(html`
      <lr-textarea resize="auto" rows="1" style="block-size: 400px; --lr-textarea-max-block-size: 50%"
        .value=${'line\n'.repeat(40)}></lr-textarea>
    `);
    const field = el.input!;
    for (const height of [400, 260]) {
      el.style.blockSize = `${height}px`;
      const container = field.parentElement!.getBoundingClientRect();
      expect(container.height).to.be.closeTo(height, 1);
      expect(field.getBoundingClientRect().height).to.be.closeTo(container.height / 2, 1);
      expect(field.scrollHeight).to.be.greaterThan(field.clientHeight);
    }
  });

  it("re-fits wrapped content when the component allocation narrows", async () => {
    const el = (await fixture(html`
      <lr-textarea
        resize="auto"
        rows="1"
        style="inline-size: 24rem"
        .value=${"wrapped content ".repeat(30)}
      ></lr-textarea>
    `)) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    const wideHeight = ta.getBoundingClientRect().height;
    el.style.inlineSize = "8rem";
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    expect(ta.getBoundingClientRect().height).to.be.greaterThan(wideHeight);
  });

  it("keeps auto-grow working after a reparent (disconnect + reconnect) with no property change in between", async () => {
    const el = (await fixture(html`
      <lr-textarea
        resize="auto"
        rows="1"
        style="inline-size: 24rem"
        .value=${"wrapped content ".repeat(30)}
      ></lr-textarea>
    `)) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    const wideHeight = ta.getBoundingClientRect().height;

    // A drag-drop reparent (or a repeat() re-key, or a tab panel detach/reattach) fires
    // disconnectedCallback then connectedCallback on this same element instance, with no Lit
    // update in between -- exactly the sequence that used to leave the ResizeObserver disarmed.
    const parent = el.parentElement!;
    parent.removeChild(el);
    parent.appendChild(el);

    el.style.inlineSize = "8rem";
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    expect(ta.getBoundingClientRect().height).to.be.greaterThan(wideHeight);
  });
});

describe("native editing-attribute passthrough", () => {
  it("spellcheck defaults to true (matching the native element default)", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    expect(ta.spellcheck).to.be.true;
  });

  it("forwards spellcheck=false, autocapitalize, autocorrect, wrap, autocomplete, inputmode, and enterkeyhint", async () => {
    const el = (await fixture(html`
      <lr-textarea
        spellcheck="false"
        autocapitalize="off"
        autocorrect="off"
        wrap="hard"
        autocomplete="one-time-code"
        inputmode="numeric"
        enterkeyhint="done"
      ></lr-textarea>
    `)) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    expect(ta.spellcheck).to.be.false;
    expect(ta.getAttribute("autocapitalize")).to.equal("off");
    expect(ta.getAttribute("autocorrect")).to.equal("off");
    expect(ta.getAttribute("wrap")).to.equal("hard");
    expect(ta.getAttribute("autocomplete")).to.equal("one-time-code");
    expect(ta.getAttribute("inputmode")).to.equal("numeric");
    expect(ta.getAttribute("enterkeyhint")).to.equal("done");
  });
});

describe("input / setRangeText()", () => {
  it("exposes the native textarea via the public input getter", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    expect(el.input === el.shadowRoot!.querySelector("textarea")).to.equal(
      true
    );
  });

  it("setRangeText splices text at the given range and updates value", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    el.value = "hello world";
    await el.updateComplete;
    el.setRangeText("there", 6, 11);
    expect(el.value).to.equal("hello there");
  });

  it("forwards selection getters, setters, select(), and setSelectionRange()", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    el.value = "alpha beta";
    await el.updateComplete;
    el.setSelectionRange(1, 5, "forward");
    expect(el.selectionStart).to.equal(1);
    expect(el.selectionEnd).to.equal(5);
    expect(el.selectionDirection).to.equal("forward");
    el.selectionStart = 2;
    el.selectionEnd = 4;
    expect(el.input!.selectionStart).to.equal(2);
    expect(el.input!.selectionEnd).to.equal(4);
    el.select();
    expect(el.selectionStart).to.equal(0);
    expect(el.selectionEnd).to.equal(el.value.length);
  });

  it("forwards focus() and blur() to the native textarea", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    el.focus();
    expect(el.shadowRoot!.activeElement === el.input).to.be.true;
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it("keeps the form value synchronized after setRangeText()", async () => {
    const form = (await fixture(html`
      <form><lr-textarea name="notes" value="hello world"></lr-textarea></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-textarea") as LyraTextarea;
    el.setRangeText("there", 6, 11);
    expect(new FormData(form).get("notes")).to.equal("hello there");
  });
});

describe("forwarding getters/setters/methods before first render", () => {
  it("returns null / no-ops instead of throwing when called before the native textarea has rendered", () => {
    const el = document.createElement("lr-textarea") as LyraTextarea;
    expect(el.input === null).to.equal(true);
    expect(el.selectionStart).to.equal(null);
    expect(el.selectionEnd).to.equal(null);
    expect(el.scrollPosition()).to.equal(undefined);
    expect(el.scrollPosition({ top: 12, left: 4 })).to.equal(undefined);
    expect(() => {
      el.selectionStart = 2;
    }).to.not.throw();
    expect(() => {
      el.selectionEnd = 4;
    }).to.not.throw();
    expect(() => el.setRangeText("x")).to.not.throw();
    expect(el.value).to.equal("");
  });

  it("onInput/onChange no-op if somehow invoked before the native textarea has rendered", () => {
    const el = document.createElement("lr-textarea") as LyraTextarea;
    const handlers = el as unknown as {
      onInput: () => void;
      onChange: () => void;
    };
    expect(() => handlers.onInput()).to.not.throw();
    expect(() => handlers.onChange()).to.not.throw();
    expect(el.value).to.equal("");
  });
});

it("sets selectionDirection via the property setter", async () => {
  const el = (await fixture(html`<lr-textarea></lr-textarea>`)) as LyraTextarea;
  el.value = "alpha beta";
  await el.updateComplete;
  el.setSelectionRange(1, 5);
  el.selectionDirection = "backward";
  expect(el.input!.selectionDirection).to.equal("backward");
});

it('normalizes a nullish selectionDirection assignment to "none" before forwarding to the native textarea', async () => {
  const el = (await fixture(html`<lr-textarea></lr-textarea>`)) as LyraTextarea;
  el.value = "alpha beta";
  await el.updateComplete;
  const ta = el.input!;
  // Chromium normalizes an explicit 'none' straight back to 'forward' on readback (a native
  // quirk, reproducible by setting `ta.selectionDirection` directly too), so round-tripping
  // through the getter can't prove the fallback ran -- spy on the native setter itself instead to
  // confirm the literal value our code forwards.
  const nativeDescriptor = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    "selectionDirection"
  )!;
  let written: string | undefined;
  Object.defineProperty(ta, "selectionDirection", {
    configurable: true,
    get: nativeDescriptor.get,
    set(value: string) {
      written = value;
      nativeDescriptor.set!.call(this, value);
    },
  });
  try {
    el.selectionDirection = null;
    expect(written).to.equal("none");
  } finally {
    Reflect.deleteProperty(ta, 'selectionDirection');
  }
});

it("setRangeText() replaces the current selection when called with no start/end (native single-arg overload)", async () => {
  const el = (await fixture(html`<lr-textarea></lr-textarea>`)) as LyraTextarea;
  el.value = "hello world";
  await el.updateComplete;
  el.setSelectionRange(0, 5); // select "hello"
  el.setRangeText("goodbye");
  expect(el.value).to.equal("goodbye world");
});

it("resets touched state (re-hiding aria-invalid) via form.reset(), even when the restored value is still invalid", async () => {
  const form = (await fixture(html`
    <form><lr-textarea name="notes" required></lr-textarea></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-textarea") as LyraTextarea;
  const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
  ta.dispatchEvent(new Event("blur")); // touched -> true; required + empty -> invalid
  await el.updateComplete;
  expect(ta.getAttribute("aria-invalid")).to.equal("true");

  form.reset(); // restores the (still-empty) default value -- still invalid, but no longer touched
  await el.updateComplete;
  expect(el.value).to.equal("");
  expect(ta.getAttribute("aria-invalid")).to.equal("false");
});

describe("touched state", () => {
  // Regression test: disabling a focused native form control
  // (input/select/textarea/button) force-blurs it -- plain platform behavior, not a user
  // interaction -- and marking `touched` for that blur could reenter an in-flight Lit update.
  it("does not mark touched from a blur the platform forces when the control becomes disabled while focused", async () => {
    const el = (await fixture(
      html`<lr-textarea required></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    ta.focus();
    expect(el.shadowRoot!.activeElement === ta).to.be.true;

    el.disabled = true;
    await el.updateComplete;

    expect((el as unknown as { touched: boolean }).touched).to.be.false;
  });

  it("does not turn disabled focusout into user-invalid after re-enabling", async () => {
    const el = (await fixture(
      html`<lr-textarea required aria-label="Notes"></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;

    el.disabled = true;
    ta.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, composed: true })
    );
    el.disabled = false;
    await el.updateComplete;

    expect(
      el.matches(":state(user-invalid)"),
      "a disable-forced focusout leaves the control pristine"
    ).to.be.false;
  });

  it("still marks touched from a real (non-disabling) blur", async () => {
    const el = (await fixture(
      html`<lr-textarea required></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    ta.focus();
    ta.blur();
    await el.updateComplete;

    expect((el as unknown as { touched: boolean }).touched).to.be.true;
  });
});

describe('switching resize away from "auto"', () => {
  it('tears down the resize observer and clears inline auto-grow sizing when switching away from resize="auto"', async () => {
    const el = (await fixture(
      html`<lr-textarea resize="auto" rows="1"></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    ta.value = "line one\nline two\nline three";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    expect(ta.style.blockSize).to.not.equal("");

    el.resize = "vertical";
    await el.updateComplete;

    expect(ta.style.blockSize).to.equal("");
    expect(ta.style.overflowY).to.equal("");
    expect(getComputedStyle(ta).resize).to.equal("vertical");
  });

  it('re-fits when only rows changes while resize="auto" (no value/resize change in the same update)', async () => {
    const el = (await fixture(
      html`<lr-textarea resize="auto" rows="1"></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    await el.updateComplete;
    const heightAtRows1 = ta.getBoundingClientRect().height;

    el.rows = 6; // only `rows` changes this update
    await el.updateComplete;

    expect(ta.getBoundingClientRect().height).to.be.greaterThan(heightAtRows1);
  });

  it("cancels an already-pending resize-refit animation frame when a new width-change delivery arrives before it fires", async () => {
    const el = (await fixture(html`
      <lr-textarea
        resize="auto"
        rows="1"
        style="inline-size: 24rem"
      ></lr-textarea>
    `)) as LyraTextarea;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );

    // Seeds a pending controller request so the next real width-change delivery finds the width observer's frame
    // already armed -- the ResizeObserver's own per-frame coalescing (only the latest width is
    // ever reported per rendering opportunity) combined with the spec-guaranteed
    // requestAnimationFrame-before-ResizeObserver delivery ordering within a frame make it
    // impractical to force two genuinely overlapping deliveries through real timing alone.
    const resizeRaf = (el as unknown as {
      widthObserver: { frame: { pending: boolean; schedule(callback: () => void): void } };
    }).widthObserver.frame;
    const fakeRafId = requestAnimationFrame(() => {});
    const originalRequest = window.requestAnimationFrame;
    window.requestAnimationFrame = (() => fakeRafId) as typeof window.requestAnimationFrame;
    try {
      resizeRaf.schedule(() => {});
    } finally {
      window.requestAnimationFrame = originalRequest;
    }
    expect(resizeRaf.pending).to.equal(true);

    const originalCancel = window.cancelAnimationFrame;
    let canceledId: number | undefined;
    window.cancelAnimationFrame = function (id: number): void {
      canceledId = id;
      originalCancel.call(window, id);
    };
    try {
      el.style.inlineSize = "8rem";
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
      expect(canceledId).to.equal(fakeRafId);
    } finally {
      window.cancelAnimationFrame = originalCancel;
    }
  });
});

describe("blur/focus bubbling", () => {
  it("relays exactly one native focus/blur pair, and never lr-focus/lr-blur", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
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

    ta.focus();
    ta.blur();

    assertNativeFocusBlurPair(el, nativeEvents, aliases);
  });
});

// -- 8.0 surface: size / appearance / with-count / wrappers / scrollPosition -

describe("lr-textarea size", () => {
  const fieldOf = (el: LyraTextarea) =>
    el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;

  it('defaults to size "m" and reflects the attribute', async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea aria-label="Notes"></lr-textarea>`
    );
    expect(el.size).to.equal("m");
    expect(el.getAttribute("size")).to.equal("m");
    const sized = await fixture<LyraTextarea>(
      html`<lr-textarea size="s" aria-label="Notes"></lr-textarea>`
    );
    expect(sized.size).to.equal("s");
    expect(sized.getAttribute("size")).to.equal("s");
  });

  it('leaves the committed padding/font-size untouched at the default tier and tightens them at "xs"', async () => {
    const mEl = await fixture<LyraTextarea>(
      html`<lr-textarea aria-label="a"></lr-textarea>`
    );
    const xsEl = await fixture<LyraTextarea>(
      html`<lr-textarea size="xs" aria-label="b"></lr-textarea>`
    );
    const m = getComputedStyle(fieldOf(mEl));
    const xs = getComputedStyle(fieldOf(xsEl));
    // The default tier's values now come from the shared form-control ladder rather than this
    // component's own copy of the scale, so they match lr-input's `m` tier exactly.
    expect(m.paddingTop).to.equal("12px");
    expect(m.fontSize).to.equal("14px");
    expect(parseFloat(xs.paddingTop)).to.be.below(parseFloat(m.paddingTop));
    expect(parseFloat(xs.fontSize)).to.be.below(parseFloat(m.fontSize));
  });
});

describe("lr-textarea appearance", () => {
  const fieldOf = (el: LyraTextarea) =>
    el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
  const TRANSPARENT = "rgba(0, 0, 0, 0)";

  it('defaults to mapped "outlined", reflected, keeping the committed border only', async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea aria-label="Notes"></lr-textarea>`
    );
    expect(el.appearance).to.equal("outlined");
    expect(el.getAttribute("appearance")).to.equal("outlined");
    const cs = getComputedStyle(fieldOf(el));
    expect(cs.backgroundColor).to.equal(resolvedColorToken(el.shadowRoot!, "--lr-color-surface"));
    expect(cs.borderTopColor).to.not.equal(TRANSPARENT);
  });

  it("renders each other appearance distinctly", async () => {
    const outlined = await fixture<LyraTextarea>(
      html`<lr-textarea appearance="outlined" aria-label="a"></lr-textarea>`
    );
    const filled = await fixture<LyraTextarea>(
      html`<lr-textarea appearance="filled" aria-label="b"></lr-textarea>`
    );
    const plain = await fixture<LyraTextarea>(
      html`<lr-textarea appearance="plain" aria-label="c"></lr-textarea>`
    );
    const accent = await fixture<LyraTextarea>(
      html`<lr-textarea appearance="accent" aria-label="d"></lr-textarea>`
    );
    expect(getComputedStyle(fieldOf(outlined)).backgroundColor).to.equal(
      resolvedColorToken(outlined.shadowRoot!, "--lr-color-surface")
    );
    expect(getComputedStyle(fieldOf(filled)).borderTopColor).to.equal(
      TRANSPARENT
    );
    expect(getComputedStyle(fieldOf(plain)).backgroundColor).to.equal(
      TRANSPARENT
    );
    expect(getComputedStyle(fieldOf(plain)).borderTopColor).to.equal(
      TRANSPARENT
    );
    expect(getComputedStyle(fieldOf(accent)).borderTopColor).to.not.equal(
      getComputedStyle(fieldOf(outlined)).borderTopColor
    );
  });

  it("exposes --lr-textarea-fill/--lr-textarea-border-color without a ::part() rule", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea aria-label="Notes"></lr-textarea>`
    );
    el.style.setProperty("--lr-textarea-fill", "rgb(1, 2, 3)");
    el.style.setProperty("--lr-textarea-border-color", "rgb(4, 5, 6)");
    await el.updateComplete;
    const cs = getComputedStyle(fieldOf(el));
    expect(cs.backgroundColor).to.equal("rgb(1, 2, 3)");
    expect(cs.borderTopColor).to.equal("rgb(4, 5, 6)");
  });
});

describe("lr-textarea wrapper parts", () => {
  it("wraps the native textarea in a textarea-wrapper part", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea aria-label="Notes"></lr-textarea>`
    );
    const wrapper = el.shadowRoot!.querySelector(
      '[part~="textarea-wrapper"]'
    ) as HTMLElement;
    expect(
      el.shadowRoot!.querySelectorAll('[part~="textarea-wrapper"]').length
    ).to.equal(1);
    expect(wrapper.querySelectorAll("textarea").length).to.equal(1);
  });

  it("keeps the footer part out of the layout until with-count is set", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea aria-label="Notes"></lr-textarea>`
    );
    const footer = el.shadowRoot!.querySelector(
      '[part="footer"]'
    ) as HTMLElement;
    expect(el.shadowRoot!.querySelectorAll('[part="footer"]').length).to.equal(
      1
    );
    expect(getComputedStyle(footer).display).to.equal("none");
    el.withCount = true;
    await el.updateComplete;
    expect(getComputedStyle(footer).display).to.not.equal("none");
  });
});

describe("lr-textarea with-count", () => {
  const countOf = (el: LyraTextarea) =>
    el.shadowRoot!.querySelector('[part="count"]') as HTMLElement;

  it("renders no count element by default", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea value="abc" aria-label="Notes"></lr-textarea>`
    );
    expect(el.withCount).to.be.false;
    expect(el.shadowRoot!.querySelectorAll('[part="count"]').length).to.equal(
      0
    );
  });

  it("counts characters, and switches to a remaining-characters readout under maxlength", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea
        with-count
        value="abcd"
        aria-label="Notes"
      ></lr-textarea>`
    );
    expect(el.getAttribute("with-count")).to.equal("");
    el.strings = {
      textareaCharacterCount: {
        one: "{count} caractère",
        other: "{count} caractères",
      },
      textareaCharactersRemaining: {
        one: "{count} restant",
        other: "{count} restants",
      },
    };
    await el.updateComplete;
    expect(countOf(el).textContent!.trim()).to.equal("4 caractères");

    el.maxlength = 10;
    await el.updateComplete;
    expect(countOf(el).textContent!.trim()).to.equal("6 restants");

    el.value = "abcdefghi";
    await el.updateComplete;
    expect(countOf(el).textContent!.trim()).to.equal("1 restant");
  });

  it("never reports a negative remaining count for a script-assigned over-length value", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea
        with-count
        maxlength="3"
        aria-label="Notes"
      ></lr-textarea>`
    );
    el.strings = { textareaCharactersRemaining: "{count} left" };
    el.value = "abcdef";
    await el.updateComplete;
    expect(countOf(el).textContent!.trim()).to.equal("0 left");
  });

  it("ignores an unparseable maxlength attribute rather than rendering NaN", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea
        with-count
        value="ab"
        maxlength="oops"
        aria-label="Notes"
      ></lr-textarea>`
    );
    el.strings = { textareaCharacterCount: "{count} chars" };
    await el.updateComplete;
    expect(countOf(el).textContent!.trim()).to.equal("2 chars");
  });

  it("keeps both shadow count copies out of the accessibility tree and pre-mounts a polite sink", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea with-count value="ab" aria-label="Notes"></lr-textarea>`
    );
    expect(countOf(el).getAttribute("aria-hidden")).to.equal("true");
    const mirror = el.shadowRoot!.querySelector(
      ".count-announcement"
    ) as HTMLElement;
    expect(mirror.getAttribute("aria-hidden")).to.equal("true");
    expect(
      el.shadowRoot!.querySelector('[aria-live], [role="status"]') === null
    ).to.be.true;
    const sink = document.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
    )!;
    expect(Boolean(sink), "the sink is mounted before typing starts").to.be
      .true;
    expect(sink.childElementCount).to.equal(0);
  });

  it("is accessible with the count rendered", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea
        with-count
        maxlength="20"
        value="ab"
        label="Notes"
      ></lr-textarea>`
    );
    expect(el.shadowRoot!.querySelectorAll('[part="count"]').length).to.equal(
      1
    );
    await expect(el).to.be.accessible();
  });
});

describe('lr-textarea resize="horizontal"', () => {
  it("forwards the horizontal resize mode to the native textarea", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea aria-label="Notes"></lr-textarea>`
    );
    el.resize = "horizontal";
    await el.updateComplete;
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(textarea.style.resize).to.equal("horizontal");
    expect(getComputedStyle(textarea).resize).to.equal("horizontal");
  });
});

describe("lr-textarea scrollPosition()", () => {
  it("reads back the native scroll offsets and writes each axis independently", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea
        rows="2"
        value="a
b
c
d
e
f
g
h
i
j"
        aria-label="Notes"
      ></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(el.scrollPosition()).to.deep.equal({ top: 0, left: 0 });
    el.scrollPosition({ top: 12 });
    expect(textarea.scrollTop).to.equal(12);
    expect(el.scrollPosition()!.top).to.equal(12);
    el.scrollPosition({ left: 0 });
    expect(el.scrollPosition()!.left).to.equal(0);
    expect(el.scrollPosition({ top: 4 })).to.equal(undefined);
    expect(textarea.scrollTop).to.equal(4);
  });
});

describe("lr-textarea with-count live announcement", () => {
  it("appends the count to the light-DOM polite sink once typing pauses", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea with-count aria-label="Notes"></lr-textarea>`
    );
    el.strings = { textareaCharacterCount: "{count} chars" };
    await el.updateComplete;
    const mirror = el.shadowRoot!.querySelector(
      ".count-announcement"
    ) as HTMLElement;
    const sink = document.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
    )!;
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    // Shortened through the test seam.
    (el as unknown as { countAnnounceDelay: number }).countAnnounceDelay = 40;
    textarea.value = "abc";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    // Still silent immediately after the keystroke -- announcing per character would talk over
    // the character just typed.
    expect(mirror.textContent!.trim()).to.equal("");
    expect(sink.childElementCount).to.equal(0);
    await waitUntil(() => sink.childElementCount === 1, "the count was never announced");
    await el.updateComplete;
    expect(mirror.textContent!.trim()).to.equal("3 chars");
    expect(
      Array.from(sink.children, (child) => child.textContent)
    ).to.deep.equal(["3 chars"]);
  });

  it("keeps a debounced count silent while the textarea host is hidden", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea hidden with-count aria-label="Notes"></lr-textarea>`
    );
    const sink = document.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
    )!;
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;

    (el as unknown as { countAnnounceDelay: number }).countAnnounceDelay = 40;
    textarea.value = "abc";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    // wait-reason: asserting no count announcement fires after a fast-path edit (negative assertion)
    await new Promise((resolve) => setTimeout(resolve, 160));

    expect(sink.childElementCount).to.equal(0);
  });

  it("releases on disconnect and reconnects without replaying the last count", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea with-count aria-label="Notes"></lr-textarea>`
    );
    const selector = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`;
    expect(document.querySelector(selector) !== null).to.be.true;

    el.remove();
    expect(document.querySelector(selector) === null).to.be.true;

    document.body.append(el);
    const sink = document.querySelector<HTMLElement>(selector)!;
    expect(Boolean(sink)).to.be.true;
    expect(sink.childElementCount).to.equal(0);
    el.remove();
  });

  it("rebinds resize observation, animation frames, and count timers to an adopted realm", async () => {
    const frame = document.createElement("iframe");
    const loaded = oneEvent(frame, "load");
    frame.srcdoc = "<!doctype html><html><body></body></html>";
    document.body.append(frame);
    await loaded;

    const frameWindow = frame.contentWindow!;
    const frameDocument = frame.contentDocument!;
    const frameResizeObserverDescriptor = Object.getOwnPropertyDescriptor(
      frameWindow,
      'ResizeObserver',
    );
    const originalFrameRequestAnimationFrame =
      frameWindow.requestAnimationFrame;
    const originalFrameCancelAnimationFrame = frameWindow.cancelAnimationFrame;
    const originalFrameSetTimeout = frameWindow.setTimeout;
    const originalFrameClearTimeout = frameWindow.clearTimeout;
    const originalParentRequestAnimationFrame = window.requestAnimationFrame;
    const originalParentSetTimeout = window.setTimeout;
    let resizeCallback: ResizeObserverCallback | undefined;
    let frameObserverConstructions = 0;
    let frameAnimationFrames = 0;
    let frameAnimationCancels = 0;
    let frameCountTimers = 0;
    let frameTimerClears = 0;
    let parentAnimationFrames = 0;
    let parentCountTimers = 0;

    class TrackingResizeObserver implements ResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        frameObserverConstructions += 1;
        resizeCallback = callback;
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }

    Object.defineProperty(frameWindow, 'ResizeObserver', {
      configurable: true,
      writable: true,
      value: TrackingResizeObserver,
    });
    frameWindow.requestAnimationFrame = (() => {
      frameAnimationFrames += 1;
      return 71;
    }) as typeof frameWindow.requestAnimationFrame;
    frameWindow.cancelAnimationFrame = ((handle: number) => {
      if (handle === 71) frameAnimationCancels += 1;
    }) as typeof frameWindow.cancelAnimationFrame;
    frameWindow.setTimeout = ((_handler: TimerHandler, timeout?: number) => {
      if (timeout === 1000) frameCountTimers += 1;
      return 72;
    }) as typeof frameWindow.setTimeout;
    frameWindow.clearTimeout = ((handle?: number) => {
      if (handle === 72) frameTimerClears += 1;
    }) as typeof frameWindow.clearTimeout;
    window.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      parentAnimationFrames += 1;
      return originalParentRequestAnimationFrame(callback);
    }) as typeof window.requestAnimationFrame;
    window.setTimeout = ((
      handler: TimerHandler,
      timeout?: number,
      ...args: unknown[]
    ) => {
      if (timeout === 1000) parentCountTimers += 1;
      return originalParentSetTimeout(handler, timeout, ...args);
    }) as typeof window.setTimeout;

    let el: LyraTextarea | undefined;
    try {
      // Render in the defining realm before adoption so Lit's constructed styles are installed.
      el = await fixture<LyraTextarea>(html`
        <lr-textarea resize="auto" with-count aria-label="Notes"></lr-textarea>
      `);
      el.remove();
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      expect(frameObserverConstructions).to.equal(1);

      const textarea = el.input!;
      textarea.value = "abc";
      textarea.dispatchEvent(
        new frameWindow.InputEvent("input", { bubbles: true })
      );
      expect(frameCountTimers).to.equal(1);
      expect(parentCountTimers).to.equal(0);

      resizeCallback?.(
        [{ contentRect: { width: 999 } } as ResizeObserverEntry],
        {} as ResizeObserver
      );
      expect(frameAnimationFrames).to.equal(1);
      expect(parentAnimationFrames).to.equal(0);

      el.remove();
      expect(frameTimerClears).to.equal(1);
      expect(frameAnimationCancels).to.equal(1);
    } finally {
      el?.remove();
      if (frameResizeObserverDescriptor) {
        Object.defineProperty(frameWindow, 'ResizeObserver', frameResizeObserverDescriptor);
      } else {
        Reflect.deleteProperty(frameWindow, 'ResizeObserver');
      }
      frameWindow.requestAnimationFrame = originalFrameRequestAnimationFrame;
      frameWindow.cancelAnimationFrame = originalFrameCancelAnimationFrame;
      frameWindow.setTimeout = originalFrameSetTimeout;
      frameWindow.clearTimeout = originalFrameClearTimeout;
      window.requestAnimationFrame = originalParentRequestAnimationFrame;
      window.setTimeout = originalParentSetTimeout;
      frame.remove();
    }
  });
});

describe("lr-textarea unset-regression for the 8.0 opt-ins", () => {
  it("renders the committed DOM and field styling when size/appearance/with-count are left alone", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea value="abc" aria-label="Notes"></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(el.shadowRoot!.querySelectorAll('[part="count"]').length).to.equal(
      0
    );
    expect(el.shadowRoot!.querySelectorAll("[aria-live]").length).to.equal(0);
    expect(
      getComputedStyle(
        el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement
      ).display
    ).to.equal("none");
    const cs = getComputedStyle(textarea);
    expect(cs.paddingTop).to.equal("12px");
    expect(cs.fontSize).to.equal("14px");
    expect(cs.borderTopWidth).to.equal("1px");
    expect(textarea.style.resize).to.equal("vertical");
  });
});

describe("lr-textarea debounce", () => {
  for (const replacement of ['normalized', 'initial']) {
    it(`reports the native edit alone when a controlled listener writes "${replacement}"`, async () => {
      const el = await fixture<LyraTextarea>(html`
        <lr-textarea debounce="40" value="initial" aria-label="Controlled"></lr-textarea>
      `);
      const native = el.shadowRoot!.querySelector('textarea')!;
      const edit: string[] = [];
      const settled: string[] = [];
      el.addEventListener('input', () => { el.value = replacement; }, { once: true });
      el.addEventListener('lr-input', (event) => edit.push(event.detail.value));
      el.addEventListener('lr-input-settled', (event) => settled.push(event.detail.value));

      native.value = 'edited';
      native.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
      expect(edit).to.deep.equal(['edited']);
      expect(el.value).to.equal(replacement);
      expect(native.value).to.equal(replacement);
      // wait-reason: a cancelled settle must stay silent past the debounce window
      await new Promise<void>((resolve) => setTimeout(resolve, 100));
      expect(settled).to.deep.equal([]);
    });
  }

  it("debounces exactly one lr-input-settled 150ms after the last keystroke, while input/lr-input still fire per keystroke", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea debounce="150" aria-label="Notes"></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const settled: CustomEvent[] = [];
    const rawInputs: string[] = [];
    el.addEventListener("lr-input-settled", (event) =>
      settled.push(event as CustomEvent)
    );
    el.addEventListener("lr-input", () => rawInputs.push(el.value));

    for (const next of ["a", "ab", "abc"]) {
      textarea.value = next;
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      await el.updateComplete;
    }
    expect(rawInputs).to.deep.equal(["a", "ab", "abc"]);
    expect(settled).to.have.length(0);

    await waitUntil(() => settled.length === 1, 'the debounced settle fires once');
    expect(settled).to.have.length(1);
    expect(settled[0]!.detail).to.deep.equal({ value: "abc" });
    expect(settled[0]!.cancelable).to.be.false;
  });

  it("flushes a pending debounce immediately on blur, with no dropped keystroke and no later stray settle", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea debounce="150" aria-label="Notes"></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const settled: CustomEvent[] = [];
    el.addEventListener("lr-input-settled", (event) =>
      settled.push(event as CustomEvent)
    );

    textarea.focus();
    textarea.value = "zz";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    expect(settled).to.have.length(0);

    el.blur();
    await el.updateComplete;
    expect(settled).to.have.length(1);
    expect(settled[0]!.detail).to.deep.equal({ value: "zz" });

    // wait-reason: asserting no stray settle follows the blur flush (negative assertion)
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(settled).to.have.length(1);
  });

  it("flushes a pending debounce immediately on Enter and on the native change event", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea debounce="150" aria-label="Notes"></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const settled: CustomEvent[] = [];
    el.addEventListener("lr-input-settled", (event) =>
      settled.push(event as CustomEvent)
    );

    textarea.value = "aa";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    textarea.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    await el.updateComplete;
    expect(settled).to.have.length(1);
    expect(settled[0]!.detail).to.deep.equal({ value: "aa" });

    textarea.value = "bb";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
    await el.updateComplete;
    expect(settled).to.have.length(2);
    expect(settled[1]!.detail).to.deep.equal({ value: "bb" });
  });

  it("does not cancel a pending debounce when a programmatic write re-binds the identical value (controlled-input pattern)", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea debounce="150" aria-label="Notes"></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const settled: CustomEvent[] = [];
    el.addEventListener("lr-input-settled", (event) =>
      settled.push(event as CustomEvent)
    );

    textarea.value = "typed";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;

    // The idiomatic controlled-input pattern: a framework template re-writes the value it was
    // just handed back on the very next microtask (e.g. a Lit `.value=${state}` binding fed from
    // this same textarea's own `lr-input` handler). That echo must not cancel the in-flight
    // debounce.
    await Promise.resolve();
    el.value = "typed";
    await el.updateComplete;

    expect(settled, "a same-value rebind must not cancel the pending settle").to.have.length(0);
    await waitUntil(() => settled.length === 1, 'the same-value rebind settle fires');
    expect(settled).to.have.length(1);
    expect(settled[0]!.detail).to.deep.equal({ value: "typed" });
  });

  it("treats a null/undefined programmatic write as equal to an already-empty pending value (normalization)", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea debounce="150" aria-label="Notes"></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const settled: CustomEvent[] = [];
    el.addEventListener("lr-input-settled", (event) =>
      settled.push(event as CustomEvent)
    );

    textarea.value = "";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;

    el.value = null;
    await el.updateComplete;

    expect(settled, "a null write matching an already-empty pending value must not cancel").to.have.length(0);
    await waitUntil(() => settled.length === 1, 'the empty-value settle fires');
    expect(settled).to.have.length(1);
    expect(settled[0]!.detail).to.deep.equal({ value: "" });
  });

  it("cancels a pending debounce on a programmatic value write that actually changes the value, with no stray settle", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea debounce="150" aria-label="Notes"></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const settled: CustomEvent[] = [];
    el.addEventListener("lr-input-settled", (event) =>
      settled.push(event as CustomEvent)
    );

    textarea.value = "typed";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;

    el.value = "x";
    await el.updateComplete;

    // wait-reason: asserting the cancelled debounce never settles (negative assertion)
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(settled).to.have.length(0);
    expect(el.value).to.equal("x");
  });

  it("cancels a pending debounce on disconnect", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea debounce="150" aria-label="Notes"></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const settled: CustomEvent[] = [];
    el.addEventListener("lr-input-settled", (event) =>
      settled.push(event as CustomEvent)
    );

    textarea.value = "typed";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    el.remove();

    // wait-reason: asserting a disconnected textarea never settles (negative assertion)
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(settled).to.have.length(0);
  });

  it("never fires lr-input-settled with debounce unset or 0 -- byte-identical to today (unset-regression)", async () => {
    for (const markup of [
      html`<lr-textarea aria-label="Notes"></lr-textarea>`,
      html`<lr-textarea debounce="0" aria-label="Notes"></lr-textarea>`,
    ]) {
      const el = await fixture<LyraTextarea>(markup);
      const textarea = el.shadowRoot!.querySelector(
        "textarea"
      ) as HTMLTextAreaElement;
      const settled: CustomEvent[] = [];
      const rawInputs: string[] = [];
      el.addEventListener("lr-input-settled", (event) =>
        settled.push(event as CustomEvent)
      );
      el.addEventListener("lr-input", () => rawInputs.push(el.value));

      textarea.value = "abc";
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      await el.updateComplete;
      expect(rawInputs).to.deep.equal(["abc"]);

      // wait-reason: asserting no settle fires with debounce unset or 0 (negative assertion)
      await new Promise((resolve) => setTimeout(resolve, 250));
      expect(settled).to.have.length(0);
    }
  });
});

describe("lr-textarea — the shared size ladder and pill", () => {
  const field = (el: LyraTextarea) =>
    el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;

  it("renders the Web Awesome size spellings at the same geometry as the canonical steps", async () => {
    for (const [alias, step] of [
      ["small", "s"],
      ["medium", "m"],
      ["large", "l"],
    ] as const) {
      const aliasEl = await fixture<LyraTextarea>(
        html`<lr-textarea size=${alias} aria-label="Notes"></lr-textarea>`
      );
      const stepEl = await fixture<LyraTextarea>(
        html`<lr-textarea size=${step} aria-label="Notes"></lr-textarea>`
      );
      expect(
        getComputedStyle(field(aliasEl)).fontSize,
        `size=${alias} font-size`
      ).to.equal(getComputedStyle(field(stepEl)).fontSize);
      expect(
        getComputedStyle(field(aliasEl)).paddingTop,
        `size=${alias} padding`
      ).to.equal(getComputedStyle(field(stepEl)).paddingTop);
    }
  });

  it("rounds the field to a pill, and leaves the corner radius alone when pill is unset", async () => {
    const plain = await fixture<LyraTextarea>(
      html`<lr-textarea aria-label="Notes"></lr-textarea>`
    );
    expect(plain.pill).to.equal(false);
    expect(getComputedStyle(field(plain)).borderTopLeftRadius).to.equal("8px");

    const pilled = await fixture<LyraTextarea>(
      html`<lr-textarea pill aria-label="Notes"></lr-textarea>`
    );
    expect(pilled.pill).to.equal(true);
    expect(pilled.getAttribute("pill")).to.equal("");
    expect(getComputedStyle(field(pilled)).borderTopLeftRadius).to.equal(
      "999px"
    );
  });
});

it("is accessible with the pill treatment applied", async () => {
  const el = await fixture<LyraTextarea>(
    html`<lr-textarea pill label="Notes" hint="Optional"></lr-textarea>`
  );
  await expect(el).to.be.accessible();
});

describe("lr-textarea mapped Textarea parity surface", () => {
  it("forwards autofocus/title and exposes defaultValue reset semantics", async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-textarea
          name="notes"
          value="seed"
          autofocus
          title="Notes editor"
        ></lr-textarea>
      </form>
    `);
    const el = form.querySelector("lr-textarea") as LyraTextarea;
    const native = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(native.autofocus).to.be.true;
    expect(native.title).to.equal("Notes editor");
    expect(el.defaultValue).to.equal("seed");
    el.value = "edited";
    form.reset();
    expect(el.value).to.equal("seed");
  });

  it("accepts default-value as an attribute alias for the supported defaultValue reset IDL", async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form><lr-textarea name="notes" default-value="seed"></lr-textarea></form>
    `);
    const el = form.querySelector("lr-textarea") as LyraTextarea;
    expect(el.defaultValue).to.equal("seed");
    expect(el.value).to.equal("seed");

    el.value = "edited";
    form.reset();
    expect(el.value).to.equal("seed");

    el.removeAttribute("default-value");
    await el.updateComplete;
    expect(el.defaultValue).to.equal("");
  });

  it("accepts filled/help-text and with-label/with-hint SSR aliases", async () => {
    const el = (await fixture(html`
      <lr-textarea
        filled
        help-text="Alias hint"
        with-label
        with-hint
      ></lr-textarea>
    `)) as LyraTextarea & {
      filled: boolean;
      helpText: string;
      withLabel: boolean;
      withHint: boolean;
    };
    expect(el.filled).to.be.true;
    expect(
      (el.shadowRoot!.querySelector('[part~="label"]') as HTMLElement).hidden
    ).to.be.false;
    expect(
      (el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement).hidden
    ).to.be.false;
    expect(
      el.shadowRoot!.querySelector('[part~="hint"]')?.textContent
    ).to.contain("Alias hint");
  });

  it("accepts help-text slot and exports form-control-input/adjuster part aliases", async () => {
    const el = await fixture<LyraTextarea>(html`
      <lr-textarea><span slot="help-text">Slotted help</span></lr-textarea>
    `);
    expect(el.shadowRoot!.querySelector('[part~="form-control-input"]')).to
      .exist;
    expect(el.shadowRoot!.querySelector('[part~="textarea-adjuster"]')).to
      .exist;
    expect(el.shadowRoot!.querySelector('[part~="form-control-help-text"]')).to
      .exist;
    const help = el.shadowRoot!.querySelector(
      'slot[name="help-text"]'
    ) as HTMLSlotElement;
    expect(help.assignedElements()[0]?.textContent).to.equal("Slotted help");
  });

  it("keeps a boolean autocorrect read while accepting both upstream write vocabularies", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea & {
      inputmode: string;
      enterkeyhint: string;
    };
    el.autocorrect = false;
    el.inputmode = "text";
    el.enterkeyhint = "done";
    await el.updateComplete;
    const native = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(el.autocorrect).to.equal(false);
    expect(native.getAttribute("autocorrect")).to.equal("off");
    expect(el.inputMode).to.equal("text");
    expect(el.enterKeyHint).to.equal("done");

    el.setAttribute("autocorrect", "on");
    await el.updateComplete;
    expect(el.autocorrect).to.equal(true);
    expect(native.getAttribute("autocorrect")).to.equal("on");

    const shoelaceWrite = el as unknown as { autocorrect: boolean | string };
    shoelaceWrite.autocorrect = "off";
    await el.updateComplete;
    expect(el.autocorrect).to.equal(false);
    expect(native.getAttribute("autocorrect")).to.equal("off");
    shoelaceWrite.autocorrect = "sentences";
    await el.updateComplete;
    expect(el.autocorrect).to.equal(true);
    expect(native.getAttribute("autocorrect")).to.equal("on");

    el.removeAttribute("autocorrect");
    await el.updateComplete;
    expect(
      el.autocorrect,
      "attribute removal restores the true default"
    ).to.equal(true);
    expect(
      native.hasAttribute("autocorrect"),
      "the native control resumes its browser default"
    ).to.equal(false);
  });

  it("reflects the blank custom state across live value changes", async () => {
    const el = await fixture<LyraTextarea>(html`<lr-textarea></lr-textarea>`);
    expect(el.matches(":state(blank)")).to.be.true;
    el.value = "note";
    await el.updateComplete;
    expect(el.matches(":state(blank)")).to.be.false;
  });
});

it("mirrors the lowercase IDL aliases of the native input hints", async () => {
  const el = (await fixture(
    html`<lr-textarea label="Notes"></lr-textarea>`
  )) as LyraTextarea;
  expect(el.inputmode).to.equal("");
  expect(el.enterkeyhint).to.equal("");

  el.inputmode = "numeric";
  el.enterkeyhint = "send";
  await el.updateComplete;
  expect(el.inputMode).to.equal("numeric");
  expect(el.enterKeyHint).to.equal("send");
  expect(el.inputmode).to.equal("numeric");
  expect(el.enterkeyhint).to.equal("send");

  el.inputmode = null as unknown as string;
  el.enterkeyhint = null as unknown as string;
  await el.updateComplete;
  expect(el.inputmode).to.equal("");
  expect(el.enterkeyhint).to.equal("");
});

it("fills a bounded parent through the form-control, textarea-wrapper, and textarea chain", async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="block-size: 320px; inline-size: 320px">
      <lr-textarea style="block-size: 100%" label="Notes" hint="Keep it brief"></lr-textarea>
    </div>
  `);
  const el = wrapper.querySelector("lr-textarea") as LyraTextarea;
  await el.updateComplete;
  const formControl = el.shadowRoot!.querySelector<HTMLElement>(
    '[part="form-control"]'
  )!;
  const wrapperPart = el.shadowRoot!.querySelector<HTMLElement>(
    '[part~="textarea-wrapper"]'
  )!;
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>(
    '[part="textarea"]'
  )!;
  const expected = wrapper.getBoundingClientRect().height;

  for (const [name, node] of [
    ["host", el],
    ["form control", formControl],
  ] as const) {
    expect(
      node.getBoundingClientRect().height,
      `${name} participates in the full-height chain`
    ).to.be.closeTo(expected, 1);
  }
  // The label above the field takes its own natural height first, so the wrapper only fills
  // whatever the form-control has left -- not the full host height.
  expect(
    wrapperPart.getBoundingClientRect().height,
    "textarea-wrapper fills the remaining space, not the whole host"
  ).to.be.lessThan(expected);
  expect(
    textarea.getBoundingClientRect().height,
    "the native textarea fills its wrapper"
  ).to.be.closeTo(wrapperPart.getBoundingClientRect().height, 1);
});

it("leaves an ordinary auto-height host content-sized, so the fill chain is a no-op by default", async () => {
  // The internal percentage chain must leave an unsized host at its natural rows-sized height.
  const el = await fixture<LyraTextarea>(html`<lr-textarea></lr-textarea>`);
  await el.updateComplete;
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>(
    '[part="textarea"]'
  )!;
  expect(
    textarea.getBoundingClientRect().height,
    "still the intrinsic rows-sized field, not stretched to the viewport"
  ).to.be.lessThan(200);
});

it('keeps resize="auto" growing and capping correctly inside a definite-height host', async () => {
  // The cap has to clear the single-row initial height by a wide margin, or "grows past initial"
  // and "gets clamped to the cap" collapse into the same number and the first assertion can never
  // discriminate a real regression from a too-low cap (a single-row field with this token's default
  // padding/font/border renders at ~3rem on its own -- 3rem was tried first and always measured
  // identical before and after typing, passing or failing for the wrong reason either way).
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="block-size: 400px; inline-size: 320px">
      <lr-textarea
        resize="auto"
        rows="1"
        style="block-size: 100%; --lr-textarea-max-block-size: 8rem"
      ></lr-textarea>
    </div>
  `);
  const el = wrapper.querySelector("lr-textarea") as LyraTextarea;
  const ta = el.shadowRoot!.querySelector(
    '[part="textarea"]'
  ) as HTMLTextAreaElement;
  const initialHeight = ta.getBoundingClientRect().height;
  ta.value = "line one\nline two\nline three";
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  await el.updateComplete;
  expect(
    ta.getBoundingClientRect().height,
    "still grows past its initial single-row height"
  ).to.be.greaterThan(initialHeight);

  ta.value = Array.from({ length: 20 }, (_, index) => `line ${index}`).join(
    "\n"
  );
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  await el.updateComplete;
  const max = parseFloat(getComputedStyle(ta).maxBlockSize);
  expect(
    ta.getBoundingClientRect().height,
    "still respects --lr-textarea-max-block-size, not the host's own 400px"
  ).to.be.at.most(max + 0.5);
  expect(getComputedStyle(ta).overflowY).to.equal("auto");
});

describe('unsized host in a stretched grid row', () => {
  for (const width of [320, 400]) {
    it(`stays content-sized beside siblings at ${width}px while an explicit host size fills`, async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div style=${`inline-size: ${width}px`}>
          <div style="display: grid">
            <div class="row">
              <div style="block-size: 40px"></div>
              <lr-textarea class="subject" label="Notes"></lr-textarea>
              <div style="block-size: 40px"></div>
            </div>
          </div>
          <lr-textarea class="reference" label="Notes"></lr-textarea>
          <div class="bounded" style="block-size: 480px">
            <lr-textarea class="filled" style="block-size: 100%" label="Notes"></lr-textarea>
          </div>
        </div>
      `);
      const subject = wrapper.querySelector<LyraTextarea>('.subject')!;
      const reference = wrapper.querySelector<LyraTextarea>('.reference')!;
      const filled = wrapper.querySelector<LyraTextarea>('.filled')!;
      await Promise.all([subject, reference, filled].map((el) => el.updateComplete));
      expect(subject.getBoundingClientRect().width, 'same-width reference').to.be.closeTo(
        reference.getBoundingClientRect().width, 1,
      );
      expect(subject.getBoundingClientRect().height, 'unsized host ignores sibling height').to.be.closeTo(
        reference.getBoundingClientRect().height, 1,
      );
      expect(filled.getBoundingClientRect().height, 'explicitly sized host fills').to.be.closeTo(480, 1);
    });
  }
});

describe('resize="auto" under a constraining parent', () => {
  const tenLines = Array.from({ length: 10 }, (_, index) => `line ${index}`).join('\n');
  const expectReachable = (el: LyraTextarea) => {
    const ta = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
    const hostRect = el.getBoundingClientRect();
    const fieldRect = ta.getBoundingClientRect();
    expect(hostRect.height, 'host obeys the parent').to.be.at.most(121);
    expect(fieldRect.top, 'field starts inside host').to.be.at.least(hostRect.top);
    expect(fieldRect.bottom, 'field ends inside host').to.be.at.most(hostRect.bottom + 1);
    expect(ta.clientHeight, 'field has a usable viewport').to.be.greaterThan(0);
    expect(ta.scrollHeight, 'content overflows the shrunk field').to.be.greaterThan(ta.clientHeight);
    expect(getComputedStyle(ta).overflowY, 'user can scroll').to.equal('auto');
    ta.scrollTop = ta.scrollHeight;
    expect(ta.scrollTop, 'scrolls').to.be.greaterThan(0);
    expect(ta.scrollTop + ta.clientHeight, 'last line is reachable').to.be.closeTo(ta.scrollHeight, 1);
  };

  for (const cap of ['none', '500px']) {
    it(`stays user-scrollable in an initially small parent with cap ${cap}`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div style="block-size: 120px; inline-size: 320px">
          <lr-textarea
            resize="auto"
            label="Notes"
            hint="More text below"
            style=${`block-size: 100%; --lr-textarea-max-block-size: ${cap}`}
            .value=${tenLines}
          ></lr-textarea>
        </div>
      `);
      const el = wrapper.querySelector('lr-textarea') as LyraTextarea;
      await el.updateComplete;
      expectReachable(el);
    });

    it(`stays user-scrollable after its parent shrinks with cap ${cap}`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div style="block-size: 600px; inline-size: 320px">
          <lr-textarea
            resize="auto"
            label="Notes"
            hint="More text below"
            style=${`block-size: 100%; --lr-textarea-max-block-size: ${cap}`}
            .value=${tenLines}
          ></lr-textarea>
        </div>
      `);
      const el = wrapper.querySelector('lr-textarea') as LyraTextarea;
      await el.updateComplete;
      const ta = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
      const grownHeight = ta.getBoundingClientRect().height;
      expect(grownHeight, 'starts grown beyond the later allocation').to.be.greaterThan(120);
      wrapper.style.blockSize = '120px';
      await waitUntil(() => el.getBoundingClientRect().height <= 121, 'host shrinks with parent');
      expectReachable(el);
      wrapper.style.blockSize = '600px';
      await waitUntil(
        () => Math.abs(ta.getBoundingClientRect().height - grownHeight) <= 1,
        'field recovers its content height when the parent grows again',
      );
    });
  }
});

it('preserves native manual resizing of an unsized textarea inside its flex wrapper', async function () {
  // Some browser ports expose resize: both but provide no draggable native grip. Probe a plain
  // native control before gating only the gesture; inline-resize geometry is covered separately.
  const native = await fixture<HTMLTextAreaElement>(html`
    <textarea style="width: 240px; height: 120px; resize: both; overflow: auto"></textarea>
  `);
  const nativeBefore = native.getBoundingClientRect();
  let supportsNativeGrip = false;
  try {
    await sendMouse({ type: 'move', position: [nativeBefore.right - 3, nativeBefore.bottom - 3] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [nativeBefore.right + 37, nativeBefore.bottom + 57] });
    await sendMouse({ type: 'up' });
    await nextFrame();
    await nextFrame();
    supportsNativeGrip = native.getBoundingClientRect().height > nativeBefore.height + 30;
  } finally {
    await resetMouse();
    native.remove();
  }
  if (!supportsNativeGrip) this.skip();

  const el = await fixture<LyraTextarea>(html`
    <lr-textarea label="Notes" hint="Resizable" resize="both" style="inline-size: 240px"></lr-textarea>
  `);
  const ta = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  el.scrollIntoView({ block: 'center' });
  const before = ta.getBoundingClientRect();
  const hint = el.shadowRoot!.querySelector<HTMLElement>('[part~="hint"]')!;
  const hintTop = hint.getBoundingClientRect().top;
  try {
    await sendMouse({ type: 'move', position: [before.right - 3, before.bottom - 3] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [before.right + 37, before.bottom + 57] });
    await sendMouse({ type: 'up' });
    await waitUntil(
      () => ta.getBoundingClientRect().height > before.height + 30,
      'native grip grows height',
    );
    expect(ta.getBoundingClientRect().width, 'native grip grows width').to.be.greaterThan(before.width + 20);
    expect(hint.getBoundingClientRect().top, 'chrome follows resized field').to.be.greaterThan(hintTop + 30);
    const grown = ta.getBoundingClientRect();
    await sendMouse({ type: 'move', position: [grown.right - 3, grown.bottom - 3] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [grown.right - 3, grown.bottom - 43] });
    await sendMouse({ type: 'up' });
    await waitUntil(
      () => ta.getBoundingClientRect().height < grown.height - 20,
      'native grip shrinks height',
    );
  } finally {
    await resetMouse();
  }
});

it('lets native inline resize dimensions drive an unsized field and its chrome', async () => {
  const el = await fixture<LyraTextarea>(html`
    <lr-textarea label="Notes" hint="Resizable" resize="both" style="inline-size: 240px"></lr-textarea>
  `);
  const ta = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  const hint = el.shadowRoot!.querySelector<HTMLElement>('[part~="hint"]')!;
  const before = ta.getBoundingClientRect();
  const hintTop = hint.getBoundingClientRect().top;
  expect(getComputedStyle(ta).resize, 'native resize remains enabled').to.equal('both');
  // Native grips write physical inline dimensions; the internal percentage/flex rules must
  // continue to honor those dimensions in ports where the grip itself cannot be automated.
  ta.style.height = `${before.height + 60}px`;
  ta.style.width = `${before.width + 40}px`;
  expect(ta.getBoundingClientRect().height, 'resized height').to.be.closeTo(before.height + 60, 1);
  expect(ta.getBoundingClientRect().width, 'resized width').to.be.closeTo(before.width + 40, 1);
  expect(hint.getBoundingClientRect().top, 'chrome follows growth').to.be.closeTo(hintTop + 60, 1);
  ta.style.height = `${before.height + 20}px`;
  expect(ta.getBoundingClientRect().height, 'resized height shrinks').to.be.closeTo(before.height + 20, 1);
  expect(hint.getBoundingClientRect().top, 'chrome follows shrink').to.be.closeTo(hintTop + 20, 1);
});


it('defers auto sizing after removal while native editing and value updates remain live', async () => {
  const el = await fixture<LyraTextarea>(html`<lr-textarea resize="auto" rows="1" style="inline-size:300px" value="short"></lr-textarea>`);
  const ta = el.shadowRoot!.querySelector('textarea')!;
  const state = (el as unknown as { widthObserver: { observer?: unknown; frame: { pending: boolean } } }).widthObserver;
  await waitUntil(() => state.observer !== undefined && ta.getBoundingClientRect().height > 0);
  const parent = el.parentNode!;
  const initialHeight = ta.getBoundingClientRect().height;
  const initialBlockSize = ta.style.blockSize;
  el.value = 'queued value';
  el.rows = 2;
  el.remove();
  await el.updateComplete;
  expect(state.observer === undefined, 'detached update must not recreate auto-size observation').to.equal(true);
  expect(state.frame.pending).to.equal(false);
  expect(ta.style.blockSize).to.equal(initialBlockSize);
  expect(ta.value).to.equal('queued value');
  expect(ta.rows).to.equal(2);
  const latest = Array.from({ length: 8 }, (_, index) => `latest line ${index}`).join('\n');
  el.setRangeText(latest, 0, ta.value.length);
  await el.updateComplete;
  expect(el.value).to.equal(latest);
  expect(ta.value).to.equal(latest);
  expect(ta.style.blockSize, 'detached native editing must not measure and fit geometry').to.equal(initialBlockSize);
  parent.appendChild(el);
  await waitUntil(() => state.observer !== undefined && ta.getBoundingClientRect().height > initialHeight);
  expect(ta.scrollHeight).to.be.at.most(ta.clientHeight + 1);
  expect(ta.value).to.equal(latest);
});

it('ignores a retired auto-size observer after same-document reconnect', async () => {
  const original = window.ResizeObserver;
  const records: Array<{ callback: ResizeObserverCallback; observer: ResizeObserver; target: Element }> = [];
  window.ResizeObserver = class extends original {
    constructor(private readonly callback: ResizeObserverCallback) {
      super(callback);
    }
    override observe(target: Element, options?: ResizeObserverOptions): void {
      records.push({ callback: this.callback, observer: this, target });
      super.observe(target, options);
    }
  };
  let el: LyraTextarea | undefined;
  try {
    el = await fixture<LyraTextarea>(html`<lr-textarea resize="auto" value="content"></lr-textarea>`);
    const state = (el as unknown as {
      widthObserver: {
        observer?: { active: boolean };
        lastWidth?: number;
        frame: { pending: boolean; cancel(): void };
      };
    }).widthObserver;
    await waitUntil(() => state.observer?.active === true);
    const field = el.shadowRoot!.querySelector('textarea')!;
    const retired = records.find(record => record.target === field)!;
    const parent = el.parentNode!;
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;
    const current = records.find(record => record.target === field && record.observer !== retired.observer)!;
    expect(current.observer === retired.observer).to.equal(false);
    state.frame.cancel();
    const width = state.lastWidth!;
    const entry = { target: el.shadowRoot!.querySelector('textarea')!, contentRect: { width: width + 17 } } as unknown as ResizeObserverEntry;
    retired.callback([entry], retired.observer);
    expect(state.lastWidth, 'retired observer must not overwrite the current width baseline').to.equal(width);
    expect(state.frame.pending).to.equal(false);
    current.callback([entry], current.observer);
    expect(state.lastWidth).to.equal(width + 17);
    expect(state.frame.pending).to.equal(true);
  } finally {
    el?.remove();
    window.ResizeObserver = original;
  }
});
