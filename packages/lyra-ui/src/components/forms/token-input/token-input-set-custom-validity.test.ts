import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { dispatchEnterKeyAndSettle } from '../../../../test/contracts/enter-submit.js';
import '../../lr-token-input.js';
import '../../lr-button.js';
import type { LyraTokenInput } from '../../lr-token-input.js';
import { tokenLabel, editor, removeButtons, typeInto, press } from '../../../../test/token-input-fixtures.js';

// `CustomStateSet` and the `:state()` selector ship separately from each other and from the rest
// of `ElementInternals` -- these two guards are why the same block passes on WebKit, where a
// missing `CustomStateSet` would otherwise throw on the very first assertion.
const supportsCustomStates = (() => {
  try {
    return typeof CustomStateSet === "function";
  } catch {
    return false;
  }
})();

const supportsStateSelector = (() => {
  try {
    document.createElement("div").matches(":state(x)");
    return true;
  } catch {
    return false;
  }
})();

describe("validity custom states", () => {
  it("publishes required/optional and valid/invalid from the first update", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-token-input required name="tags"></lr-token-input>`
    )) as LyraTokenInput;
    await el.updateComplete;
    expect(el.matches(":state(required)"), "required").to.be.true;
    expect(el.matches(":state(optional)"), "optional").to.be.false;
    expect(el.matches(":state(invalid)"), "invalid").to.be.true;
    expect(el.matches(":state(valid)"), "valid").to.be.false;

    el.value = ["alpha"];
    await el.updateComplete;
    expect(el.matches(":state(valid)"), "valid once a token exists").to.be.true;
    expect(el.matches(":state(invalid)"), "invalid once a token exists").to.be
      .false;

    el.required = false;
    await el.updateComplete;
    expect(el.matches(":state(optional)"), "optional after clearing required")
      .to.be.true;
    expect(el.matches(":state(required)"), "required after clearing required")
      .to.be.false;
  });

  it("keeps user-valid/user-invalid off a pristine control and turns them on at first interaction", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-token-input required name="tags"></lr-token-input>`
    )) as LyraTokenInput;
    await el.updateComplete;
    expect(el.matches(":state(invalid)"), "invalid while pristine").to.be.true;
    expect(el.matches(":state(user-invalid)"), "user-invalid while pristine").to
      .be.false;
    expect(el.matches(":state(user-valid)"), "user-valid while pristine").to.be
      .false;

    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    input.dispatchEvent(new FocusEvent("blur"));
    await el.updateComplete;
    expect(el.matches(":state(user-invalid)"), "user-invalid after blur").to.be
      .true;

    el.value = ["alpha"];
    await el.updateComplete;
    expect(el.matches(":state(user-valid)"), "user-valid once satisfied").to.be
      .true;
    expect(el.matches(":state(user-invalid)"), "user-invalid once satisfied").to
      .be.false;
  });

  it("counts a reportValidity() call as interaction, and a form reset as going pristine again", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const form = (await fixture(
      html`<form><lr-token-input required name="tags"></lr-token-input></form>`
    )) as HTMLFormElement;
    const el = form.querySelector("lr-token-input") as LyraTokenInput;
    await el.updateComplete;
    expect(el.matches(":state(user-invalid)"), "user-invalid before reporting")
      .to.be.false;
    el.reportValidity();
    await el.updateComplete;
    expect(el.matches(":state(user-invalid)"), "user-invalid after reporting")
      .to.be.true;

    form.reset();
    await el.updateComplete;
    expect(el.matches(":state(user-invalid)"), "user-invalid after reset").to.be
      .false;
    expect(el.matches(":state(invalid)"), "invalid after reset").to.be.true;
  });
});

describe("lr-token-input setCustomValidity()", () => {
  it("blocks form submission with a consumer-supplied error, and reports it as validationMessage", async () => {
    const form = (await fixture(html`
      <form><lr-token-input name="tags" label="Tags"></lr-token-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-token-input") as LyraTokenInput;
    await el.updateComplete;
    let submits = 0;
    // Registered before any requestSubmit() below, so a successful submission can never navigate
    // the test page.
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submits += 1;
    });
    expect(el.checkValidity(), "valid before the custom error").to.be.true;

    el.setCustomValidity("That tag is reserved.");
    expect(el.validity.customError).to.be.true;
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.equal("That tag is reserved.");
    form.requestSubmit();
    expect(submits, "a custom error blocks submission").to.equal(0);

    el.setCustomValidity("");
    expect(el.validity.customError).to.be.false;
    expect(el.validationMessage).to.equal("");
    form.requestSubmit();
    expect(
      submits,
      "submission is unblocked once the custom error is cleared"
    ).to.equal(1);
  });

  it("keeps a custom error through an intrinsic revalidation", async () => {
    const el = (await fixture(
      html`<lr-token-input required label="Tags"></lr-token-input>`
    )) as LyraTokenInput;
    await el.updateComplete;
    el.setCustomValidity("Rejected by the server.");

    // Adding a token re-runs syncValidity(), the traffic that would otherwise wipe the custom
    // error out on every edit.
    el.value = ["alpha"];
    await el.updateComplete;
    expect(el.validity.valueMissing, "the intrinsic error cleared").to.be.false;
    expect(
      el.validity.customError,
      "the custom error survived the recomputation"
    ).to.be.true;
    expect(el.validationMessage).to.equal("Rejected by the server.");
    expect(el.checkValidity()).to.be.false;
  });

  it("keeps a custom error across a form reset, matching native setCustomValidity semantics", async () => {
    // Native `form.reset()` restores value and pristine-ness but never clears a consumer-set
    // custom error -- only another `setCustomValidity('')` does. This control matches.
    const form = (await fixture(html`
      <form><lr-token-input name="tags" label="Tags"></lr-token-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-token-input") as LyraTokenInput;
    await el.updateComplete;
    el.value = ["alpha"];
    el.setCustomValidity("That list was already submitted.");

    form.reset();
    await el.updateComplete;
    expect(el.value.length, "the reset emptied the token list").to.equal(0);
    expect(el.validity.customError, "the custom error outlives the reset").to.be
      .true;
    expect(el.validationMessage).to.equal("That list was already submitted.");
    expect(el.checkValidity()).to.be.false;
  });

  it("restores the computed validity when cleared, rather than forcing the control valid", async () => {
    const el = (await fixture(
      html`<lr-token-input required label="Tags"></lr-token-input>`
    )) as LyraTokenInput;
    await el.updateComplete;
    expect(el.validity.valueMissing, "required and empty to begin with").to.be
      .true;

    el.setCustomValidity("Rejected by the server.");
    expect(el.validity.customError).to.be.true;

    el.setCustomValidity("");
    expect(el.validity.customError).to.be.false;
    expect(
      el.validity.valueMissing,
      "an empty required control is still missing a value"
    ).to.be.true;
    expect(el.checkValidity(), "clearing must not force the control valid").to
      .be.false;
    expect(
      el.validationMessage.length,
      "the intrinsic message is republished"
    ).to.be.greaterThan(0);
  });

  it("publishes the custom error through the validity custom states", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-token-input label="Tags"></lr-token-input>`
    )) as LyraTokenInput;
    await el.updateComplete;
    expect(el.matches(":state(valid)"), "valid before the custom error").to.be
      .true;

    el.setCustomValidity("Rejected by the server.");
    expect(
      el.matches(":state(invalid)"),
      "invalid synchronously, not on the next Lit update"
    ).to.be.true;
    expect(el.matches(":state(valid)")).to.be.false;
    expect(
      el.matches(":state(user-invalid)"),
      "still pristine until the user has a turn"
    ).to.be.false;

    el.reportValidity();
    expect(
      el.matches(":state(user-invalid)"),
      "a reported validation counts as interaction"
    ).to.be.true;

    el.setCustomValidity("");
    expect(el.matches(":state(valid)")).to.be.true;
    expect(el.matches(":state(user-valid)")).to.be.true;
    expect(el.matches(":state(user-invalid)")).to.be.false;
  });

  it('treats a nullish message the same as clearing the custom error with an empty string', async () => {
    const el = (await fixture(
      html`<lr-token-input label="Tags"></lr-token-input>`
    )) as LyraTokenInput;
    await el.updateComplete;
    el.setCustomValidity("Rejected by the server.");
    expect(el.validity.customError).to.be.true;

    // A caller outside TypeScript's own guarantees may pass no message at all -- the public
    // `setCustomValidity` a consumer actually calls, exactly like the native platform allows.
    (
      el as unknown as { setCustomValidity: (message?: string) => void }
    ).setCustomValidity(undefined);
    expect(
      el.validity.customError,
      "a nullish message must clear the custom error, not throw or set it to the literal string 'undefined'"
    ).to.be.false;
    expect(el.validationMessage).to.equal("");
  });
});

describe("lr-token-input implicit form submission", () => {
  const draftInput = (el: LyraTokenInput): HTMLInputElement =>
    el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  const enterOn = (el: LyraTokenInput, init: KeyboardEventInit = {}) =>
    dispatchEnterKeyAndSettle(draftInput(el), init);
  async function typeDraft(el: LyraTokenInput, text: string): Promise<void> {
    const input = draftInput(el);
    input.value = text;
    input.dispatchEvent(
      new InputEvent("input", { bubbles: true, composed: true })
    );
    await el.updateComplete;
  }

  it("submits the ancestor form when Enter is pressed with an empty draft", async () => {
    const form = (await fixture(html`
      <form><lr-token-input name="tags" label="Tags"></lr-token-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-token-input") as LyraTokenInput;
    await el.updateComplete;
    let submits = 0;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      submits += 1;
    });
    await enterOn(el);
    expect(submits).to.equal(1);
  });

  it("commits the draft instead of submitting while there is one to commit", async () => {
    const form = (await fixture(html`
      <form><lr-token-input name="tags" label="Tags"></lr-token-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-token-input") as LyraTokenInput;
    await el.updateComplete;
    let submits = 0;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      submits += 1;
    });
    await typeDraft(el, "alpha");
    await enterOn(el);
    await el.updateComplete;
    expect(el.value.join(","), "the draft became a token").to.equal("alpha");
    expect(submits, "committing a token is not implicit submission").to.equal(
      0
    );

    // The draft is empty again, so the next Enter is a submission.
    await enterOn(el);
    expect(submits).to.equal(1);
  });

  it("submits through an lr-button submitter, which requestSubmit() itself would reject", async () => {
    const form = (await fixture(html`
      <form>
        <lr-token-input name="tags" label="Tags"></lr-token-input>
        <lr-button type="submit" name="action" value="save">Go</lr-button>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-token-input") as LyraTokenInput;
    await el.updateComplete;
    let submits = 0;
    let submitterName = "";
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      submits += 1;
      submitterName =
        ((e as SubmitEvent).submitter as HTMLButtonElement | null)?.name ?? "";
    });
    await enterOn(el);
    expect(submits).to.equal(1);
    expect(submitterName, "the lr-button was the submitter").to.equal("action");
  });

  it("never submits on a held modifier, during IME composition, or after a veto", async () => {
    const form = (await fixture(html`
      <form><lr-token-input name="tags" label="Tags"></lr-token-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-token-input") as LyraTokenInput;
    await el.updateComplete;
    let submits = 0;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      submits += 1;
    });
    await enterOn(el, { shiftKey: true });
    await enterOn(el, { ctrlKey: true });
    await enterOn(el, { altKey: true });
    await enterOn(el, { metaKey: true });
    await enterOn(el, { isComposing: true });
    expect(submits).to.equal(0);

    // Capture on the host runs before the internal input's own listener.
    const veto = (e: Event): void => e.preventDefault();
    el.addEventListener("keydown", veto, true);
    await enterOn(el);
    el.removeEventListener("keydown", veto, true);
    expect(submits).to.equal(0);

    await enterOn(el);
    expect(submits, "a bare Enter still submits").to.equal(1);
  });
});

describe("start/end adornment slots", () => {
  const part = (el: LyraTokenInput, name: string) =>
    el.shadowRoot!.querySelector(`[part="${name}"]`) as HTMLElement;

  it("renders a slotted glyph in the start wrapper, before the tokens", async () => {
    const el = (await fixture(html`
      <lr-token-input .value=${["alpha"]}>
        <svg slot="start" width="12" height="12" aria-hidden="true">
          <circle cx="6" cy="6" r="5"></circle>
        </svg>
      </lr-token-input>
    `)) as LyraTokenInput;
    await el.updateComplete;
    const start = part(el, "start");
    expect(start.hasAttribute("hidden")).to.be.false;
    const startRect = start.getBoundingClientRect();
    const tokenRect = (
      el.shadowRoot!.querySelector('[part~="token"]') as HTMLElement
    ).getBoundingClientRect();
    expect(startRect.width).to.be.greaterThan(0);
    expect(startRect.right).to.be.at.most(tokenRect.left + 1);
  });

  it("renders the end wrapper after the draft input", async () => {
    const el = (await fixture(html`
      <lr-token-input>
        <kbd slot="end">K</kbd>
      </lr-token-input>
    `)) as LyraTokenInput;
    await el.updateComplete;
    const end = part(el, "end");
    expect(end.hasAttribute("hidden")).to.be.false;
    const input = el.shadowRoot!.querySelector("#input") as HTMLElement;
    expect(
      end.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_PRECEDING
    ).to.be.greaterThan(0);
  });

  it("hides both wrappers when nothing is slotted", async () => {
    const el = (await fixture(
      html`<lr-token-input></lr-token-input>`
    )) as LyraTokenInput;
    await el.updateComplete;
    expect(part(el, "start").hasAttribute("hidden")).to.be.true;
    expect(part(el, "end").hasAttribute("hidden")).to.be.true;
    expect(getComputedStyle(part(el, "start")).display).to.equal("none");
    expect(getComputedStyle(part(el, "end")).display).to.equal("none");
  });

  it("reveals the start wrapper when adornment content is slotted in after first render", async () => {
    const el = (await fixture(
      html`<lr-token-input></lr-token-input>`
    )) as LyraTokenInput;
    expect(part(el, "start").hasAttribute("hidden")).to.be.true;
    const glyph = document.createElement("span");
    glyph.slot = "start";
    glyph.textContent = "*";
    el.append(glyph);
    await waitUntil(() => !part(el, "start").hasAttribute("hidden"));
  });
});

describe("readonly", () => {
  it("defaults to false and leaves the draft input editable (unset-regression)", async () => {
    const el = (await fixture(
      html`<lr-token-input></lr-token-input>`
    )) as LyraTokenInput;
    expect(el.readonly).to.be.false;
    const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
    expect(input.readOnly).to.be.false;
  });

  it("reflects to the draft input and blocks committing a typed draft on Enter", async () => {
    const el = (await fixture(
      html`<lr-token-input readonly></lr-token-input>`
    )) as LyraTokenInput;
    expect(el.hasAttribute("readonly")).to.be.true;
    const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
    expect(input.readOnly, "native draft input carries readonly").to.be.true;
    expect(input.disabled, "readonly must not also disable the draft input").to
      .be.false;
    typeInto(input, "alpha");
    press(input, "Enter");
    await el.updateComplete;
    expect(
      el.value,
      "a readonly control must not commit a draft on Enter"
    ).to.deep.equal([]);
  });

  it("blocks removing a token through the remove button", async () => {
    const el = (await fixture(
      html`<lr-token-input readonly .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    await el.updateComplete;
    removeButtons(el)[0]!.click();
    await el.updateComplete;
    expect(
      el.value,
      "clicking remove must not mutate value while readonly"
    ).to.deep.equal(["alpha"]);
  });

  it("blocks opening the inline token editor", async () => {
    const el = (await fixture(
      html`<lr-token-input readonly editable .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    await el.updateComplete;
    press(tokenLabel(el, 0), "Enter");
    await el.updateComplete;
    expect(editor(el) === null, "F2/Enter must not open the editor while readonly").to.be.true;
  });

  it("keeps the control focusable, unlike disabled", async () => {
    const el = (await fixture(
      html`<lr-token-input readonly></lr-token-input>`
    )) as LyraTokenInput;
    el.focus();
    expect(el.shadowRoot!.activeElement).to.not.equal(null);
  });

  it("still submits the current value with the form", async () => {
    const form = (await fixture(html`
      <form>
        <lr-token-input name="tags" readonly .value=${["alpha"]}></lr-token-input>
      </form>
    `)) as HTMLFormElement;
    expect(new FormData(form).getAll("tags")).to.deep.equal(["alpha"]);
  });

  it("bars constraint validation exactly like disabled, and republishes it once unset", async () => {
    const el = (await fixture(
      html`<lr-token-input required aria-label="Tags"></lr-token-input>`
    )) as LyraTokenInput;
    expect(el.validity.valueMissing, "required and empty").to.be.true;
    expect(el.matches(":state(invalid)")).to.be.true;

    el.readonly = true;
    expect(
      el.validity.valueMissing,
      "readonly + required must not report valueMissing"
    ).to.be.false;
    expect(el.matches(":state(invalid)"), "readonly must not be :state(invalid)").to.be
      .false;

    el.readonly = false;
    expect(el.validity.valueMissing, "re-enabled").to.be.true;
    expect(el.matches(":state(invalid)")).to.be.true;
  });
});

describe("retired lr-add / lr-remove / lr-token-edit aliases", () => {
  const cases = [
    {
      alias: "lr-add",
      canonical: "lr-token-add-request",
      mount: () => html`<lr-token-input .value=${["alpha"]}></lr-token-input>`,
      act: async (el: LyraTokenInput) => {
        const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
        typeInto(input, "beta");
        press(input, "Enter");
        await el.updateComplete;
      },
      detail: { value: "beta", values: ["beta"] },
      unchanged: ["alpha"],
      changed: ["alpha", "beta"],
    },
    {
      alias: "lr-remove",
      canonical: "lr-token-remove-request",
      mount: () => html`<lr-token-input .value=${["alpha", "beta"]}></lr-token-input>`,
      act: async (el: LyraTokenInput) => {
        removeButtons(el)[0]!.click();
        await el.updateComplete;
      },
      detail: { value: "alpha", index: 0 },
      unchanged: ["alpha", "beta"],
      changed: ["beta"],
    },
    {
      alias: "lr-token-edit",
      canonical: "lr-token-edit-request",
      mount: () => html`<lr-token-input editable .value=${["alpha", "beta"]}></lr-token-input>`,
      act: async (el: LyraTokenInput) => {
        tokenLabel(el, 0).click();
        await el.updateComplete;
        const field = editor(el)!;
        typeInto(field, "gamma");
        press(field, "Enter");
        await el.updateComplete;
      },
      detail: { value: "gamma", previousValue: "alpha", index: 0 },
      unchanged: ["alpha", "beta"],
      changed: ["gamma", "beta"],
    },
  ] as const;

  for (const { alias, canonical, mount, act, detail, unchanged, changed } of cases) {
    it(`fires only ${canonical}, with a cancelable detail`, async () => {
      const el = (await fixture(mount())) as LyraTokenInput;
      const seen: CustomEvent[] = [];
      const record = (event: Event) => seen.push(event as CustomEvent);
      el.addEventListener(canonical, record);
      el.addEventListener(alias, record);
      await act(el);
      expect(seen.map((event) => event.type)).to.deep.equal([canonical]);
      expect(seen.map((event) => JSON.stringify(event.detail))).to.deep.equal([
        JSON.stringify(detail),
      ]);
      expect(
        seen.map((event) => [event.cancelable, event.bubbles, event.composed])
      ).to.deep.equal([
        [true, true, true],
      ]);
      expect(el.value).to.deep.equal(changed);
    });

    it(`vetoes through ${canonical}`, async () => {
      const el = (await fixture(mount())) as LyraTokenInput;
      let aliasPrevented: boolean | undefined;
      el.addEventListener(canonical, (event) => event.preventDefault());
      el.addEventListener(alias, (event) => {
        aliasPrevented = event.defaultPrevented;
      });
      await act(el);
      expect(el.value).to.deep.equal(unchanged);
      expect(aliasPrevented, 'the retired event is absent').to.equal(undefined);
    });

    it(`ignores a listener bound only to ${alias}`, async () => {
      const values: string[][] = [];
      for (let round = 0; round < 2; round += 1) {
        const el = (await fixture(mount())) as LyraTokenInput;
        el.addEventListener(alias, (event) => event.preventDefault());
        await act(el);
        values.push([...el.value]);
      }
      expect(values).to.deep.equal([[...changed], [...changed]]);
    });

    it(`does not notify a ${alias} listener`, async () => {
      const el = (await fixture(mount())) as LyraTokenInput;
      let observed = 0;
      el.addEventListener(alias, () => (observed += 1));
      await act(el);
      expect(observed).to.equal(0);
      expect(el.value).to.deep.equal(changed);
    });
  }
});

describe("readonly and disabled guards on programmatic and in-flight input", () => {
  it("never commits a programmatically assigned draft while readonly, on Enter or on blur", async () => {
    const el = (await fixture(
      html`<lr-token-input readonly aria-label="Tags" .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    let requests = 0;
    el.addEventListener("lr-token-add-request", () => requests++);
    el.inputValue = "beta";
    const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
    expect(input.value).to.equal("beta");
    press(input, "Enter");
    input.dispatchEvent(new FocusEvent("blur"));
    await el.updateComplete;
    expect(el.value).to.deep.equal(["alpha"]);
    expect(requests).to.equal(0);
    expect(el.inputValue, "the draft stays for the user once editing is allowed again").to.equal("beta");
    el.inputValue = null as unknown as string;
    expect(el.inputValue).to.equal("");
    expect(input.value).to.equal("");
  });

  for (const state of ["readonly", "disabled"] as const) {
    it(`ignores a clear-button click that lands after the control became ${state} but before it re-rendered`, async () => {
      const el = (await fixture(
        html`<lr-token-input with-clear aria-label="Tags" .value=${["alpha", "beta"]}></lr-token-input>`
      )) as LyraTokenInput;
      const clear = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
      let cleared = 0;
      let removals = 0;
      el.addEventListener("lr-clear", () => cleared++);
      el.addEventListener("lr-token-remove-request", () => removals++);
      el[state] = true;
      clear.click();
      await el.updateComplete;
      expect(el.value).to.deep.equal(["alpha", "beta"]);
      expect([cleared, removals]).to.deep.equal([0, 0]);
      expect(el.shadowRoot!.querySelector('[part="clear-button"]') === null).to.equal(true);
    });
  }
});
