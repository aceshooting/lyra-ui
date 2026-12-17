import { resolvedColorIn } from '../../../../test/shadow-style.js';
import { measureListboxRow } from '../../../../test/row-style.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { retainValidationAnchor } from '../../../../test/validation-anchor.js';
import '../../lr-model-select.js';
import type { LyraModelSelect } from '../../lr-model-select.js';
import { CATALOG, OBJECT_CATALOG, trigger, input, rows, supportsCustomStates, supportsStateSelector, DisabledProbe } from '../../../../test/model-select-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

let originalWarn: typeof console.warn;

let scheduledUpdateWarnings: unknown[][];

beforeEach(() => {
  const globalWarnings = (globalThis as { litIssuedWarnings?: Set<string> })
    .litIssuedWarnings;
  if (globalWarnings) {
    [...globalWarnings]
      .filter((warning) => warning.includes("scheduled an update"))
      .forEach((warning) => globalWarnings.delete(warning));
  }
  originalWarn = console.warn;
  scheduledUpdateWarnings = [];
  console.warn = (...args: unknown[]) => {
    if (
      args
        .map(String)
        .some((message) => message.includes("scheduled an update"))
    ) {
      scheduledUpdateWarnings.push(args);
      return;
    }
    originalWarn(...args);
  };
});

afterEach(function () {
  console.warn = originalWarn;
  expect(
    scheduledUpdateWarnings,
    `${
      this.currentTest?.title ?? "model-select"
    } should not schedule a redundant update`
  ).to.be.empty;
});

// -- size ------------------------------------------------------------------

describe("size", () => {
  it('defaults to size "m"', async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    expect(el.size).to.equal("m");
  });

  it("reflects a size attribute set as a plain HTML attribute", async () => {
    const el = (await fixture(
      html`<lr-model-select size="s" .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    expect(el.getAttribute("size")).to.equal("s");
    expect(el.size).to.equal("s");
  });

  it("enforces --lr-model-select-trigger-min-height at each non-default size (closed-dropdown mode)", async () => {
    const expected: Record<string, string> = {
      "2xs": "20px",
      xs: "24px",
      s: "32px",
      l: "40px",
      xl: "56px",
    };
    for (const [size, px] of Object.entries(expected)) {
      const el = (await fixture(
        html`<lr-model-select
          size=${size}
          .catalog=${CATALOG}
        ></lr-model-select>`
      )) as LyraModelSelect;
      expect(
        getComputedStyle(trigger(el)).minBlockSize,
        `size=${size}`
      ).to.equal(px);
    }
  });

  it('enforces --lr-model-select-trigger-min-height at the default "m" size too (36px)', async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    expect(getComputedStyle(trigger(el)).minBlockSize).to.equal("36px");
  });

  it("accepts the small/medium/large spellings as aliases of s/m/l", async () => {
    // The shared size ladder emits both spellings in one selector list, so migrating markup from a
    // library that spells its tiers out needs no attribute rewrite. Assert the RENDERED height:
    // a spelling the type accepts and the stylesheet ignores would fall back to the default tier.
    const heightAt = async (size: string): Promise<string> => {
      const el = (await fixture(
        html`<lr-model-select
          size=${size}
          .catalog=${CATALOG}
        ></lr-model-select>`
      )) as LyraModelSelect;
      return getComputedStyle(trigger(el)).minBlockSize;
    };
    expect(await heightAt("small"), "small === s").to.equal(
      await heightAt("s")
    );
    expect(await heightAt("medium"), "medium === m").to.equal(
      await heightAt("m")
    );
    expect(await heightAt("large"), "large === l").to.equal(
      await heightAt("l")
    );
    expect(
      await heightAt("small"),
      "small is not silently the default tier"
    ).to.not.equal(await heightAt("m"));
  });

  it("sizes its private trigger defaults off the shared --lr-form-control-* ladder while preserving the public override", async () => {
    const el = (await fixture(
      html`<lr-model-select size="l" .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    const hostStyle = getComputedStyle(el);
    expect(
      hostStyle.getPropertyValue("--lr-model-select-trigger-min-height").trim()
    ).to.equal("");
    expect(
      hostStyle.getPropertyValue("--lr-model-select-font-size").trim()
    ).to.equal("");
    expect(
      hostStyle.getPropertyValue("--_lr-model-select-trigger-min-height").trim()
    ).to.equal(hostStyle.getPropertyValue("--lr-form-control-height").trim());
    expect(
      hostStyle.getPropertyValue("--_lr-model-select-font-size").trim()
    ).to.equal(
      hostStyle.getPropertyValue("--lr-form-control-font-size").trim()
    );
    // The public knob is still an override point -- adopting the shared ladder moved the values,
    // not the surface.
    el.style.setProperty("--lr-model-select-trigger-min-height", "77px");
    await el.updateComplete;
    expect(getComputedStyle(trigger(el)).minBlockSize).to.equal("77px");
  });
});

describe("selected-state theming tokens", () => {
  it("honours --lr-model-select-option-selected-color on the selected row", async () => {
    const el = (await fixture(html`
      <lr-model-select
        .catalog=${CATALOG}
        style="--lr-model-select-option-selected-color: rgb(1, 2, 3);"
      ></lr-model-select>
    `)) as LyraModelSelect;
    el.value = "mistral";
    el.open = true;
    await el.updateComplete;
    const selected = el.shadowRoot!.querySelector(
      '[part="option"][aria-selected="true"]'
    ) as HTMLElement;
    expect(getComputedStyle(selected).color).to.equal("rgb(1, 2, 3)");
  });

  it("honours --lr-model-select-option-selected-bg on the selected row", async () => {
    const el = (await fixture(html`
      <lr-model-select
        .catalog=${CATALOG}
        style="--lr-model-select-option-selected-bg: rgb(4, 5, 6);"
      ></lr-model-select>
    `)) as LyraModelSelect;
    el.value = "mistral";
    el.open = true;
    await el.updateComplete;
    const selected = el.shadowRoot!.querySelector(
      '[part="option"][aria-selected="true"]'
    ) as HTMLElement;
    expect(getComputedStyle(selected).backgroundColor).to.equal("rgb(4, 5, 6)");
  });

  it("leaves the selected row at the brand color when the token is unset (regression)", async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    el.value = "mistral";
    el.open = true;
    await el.updateComplete;
    const selected = el.shadowRoot!.querySelector(
      '[part="option"][aria-selected="true"]'
    ) as HTMLElement;
    const brand = getComputedStyle(el)
      .getPropertyValue("--lr-color-brand")
      .trim();
    const expected = resolvedColorIn(el.ownerDocument.body, brand);
    expect(getComputedStyle(selected).color).to.equal(expected);
  });
});

describe("row state feedback on the already-selected option", () => {


  const openWithSelectedMiddleRow = async (): Promise<LyraModelSelect> => {
    const el = (await fixture(html`
      <lr-model-select data-lr-theme-scope
        .catalog=${CATALOG}
        value="mistral"
        style="--lr-transition-fast: 0s; --lr-model-select-option-active-bg: rgb(1, 2, 3);"
      ></lr-model-select>
    `)) as LyraModelSelect;
    el.open = true;
    await el.updateComplete;
    // The listbox is placed by the Floating UI positioner a tick after the open render, so a
    // getBoundingClientRect() taken before that points the pointer at the pre-placement box.
    await waitUntil(() => {
      const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]');
      return listbox !== null && listbox.style.left !== '' && listbox.getBoundingClientRect().height > 0;
    }, 'the listbox was never placed');
    return el;
  };

  it("keeps the active-descendant highlight visible after arrowing onto the selected row", async () => {
    const el = await openWithSelectedMiddleRow();
    const btn = trigger(el);
    // Driven through the component's own ArrowDown handling rather than by hand-stamping
    // [data-active], so this covers the rendered aria-activedescendant highlight itself.
    for (const key of ["ArrowUp", "ArrowDown"]) {
      btn.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
      );
      await el.updateComplete;
    }
    const active = el.shadowRoot!.querySelector<HTMLElement>(
      '[part="option"][data-active]'
    );
    expect(
      active?.getAttribute("aria-selected"),
      "arrowing reached the selected row"
    ).to.equal("true");
    expect(
      getComputedStyle(active!).backgroundColor,
      "aria-activedescendant highlight on the selected row"
    ).to.equal("rgb(1, 2, 3)");
  });

  const measureRow = (pick: (rows: HTMLElement[]) => HTMLElement) =>
    measureListboxRow(openWithSelectedMiddleRow, pick);

  it("hovers and presses the selected row exactly like an unselected one", async () => {
    const control = await measureRow(
      (rows) => rows.find((row) => row.getAttribute("aria-selected") !== "true")!
    );
    const selected = await measureRow(
      (rows) => rows.find((row) => row.getAttribute("aria-selected") === "true")!
    );
    expect(control.hover, "an unselected row hovers to the row tint").to.equal(
      "rgb(1, 2, 3)"
    );
    expect(selected.hover, "hovered selected row").to.equal(control.hover);
    // Compared against the unselected row rather than asserted absolutely: an option cancels its
    // own mousedown, and Firefox suppresses :active for a cancelled activation while Chromium
    // keeps it. Equality is the contract either way -- the selected row must not be the only one
    // without pressed feedback.
    expect(selected.press, "pressed selected row").to.equal(control.press);
  });
});

// -- Degraded-DOM form-association fallback ---------------------------------

describe("ElementInternals fallback (lr-model-select)", () => {
  /** Mirrors a DOM implementation without form-association support (a consumer's happy-dom/Vitest
   *  suite). `attachInternals()` is browser-only, so the component swaps in inert no-op internals
   *  rather than throwing at construction -- every member has to answer, and value changes must
   *  still work with form participation simply unavailable. */
  const withoutAttachInternals = async (
    impl: undefined | (() => never),
    assertion: (el: LyraModelSelect) => void | Promise<void>
  ): Promise<void> => {
    const proto = HTMLElement.prototype as unknown as {
      attachInternals?: unknown;
    };
    const original = proto.attachInternals;
    if (impl === undefined) delete proto.attachInternals;
    else proto.attachInternals = impl;
    try {
      const el = (await fixture(
        html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
      )) as LyraModelSelect;
      await el.updateComplete;
      await assertion(el);
    } finally {
      proto.attachInternals = original;
    }
  };

  it("answers inertly when attachInternals is missing", async () => {
    await withoutAttachInternals(undefined, async (el) => {
      const internals = (el as unknown as { internals: ElementInternals })
        .internals;
      expect(internals.form === null).to.equal(true);
      expect(internals.willValidate).to.be.false;
      expect(internals.validationMessage).to.equal("");
      expect(internals.checkValidity()).to.be.true;
      expect(internals.reportValidity()).to.be.true;
      expect(() => internals.setFormValue("x")).to.not.throw();
      expect(() => internals.setValidity({}, "")).to.not.throw();
      el.value = "mistral";
      await el.updateComplete;
    });
  });

  it("answers inertly when attachInternals throws", async () => {
    await withoutAttachInternals(
      () => {
        throw new DOMException("unsupported");
      },
      (el) => {
        const internals = (el as unknown as { internals: ElementInternals })
          .internals;
        expect(internals.willValidate).to.be.false;
        expect(internals.reportValidity()).to.be.true;
        expect(internals.checkValidity()).to.be.true;
      }
    );
  });
});

describe("validity custom states", () => {
  it("publishes required/optional and valid/invalid, matchable with :state()", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-model-select
        label="Model"
        .catalog=${CATALOG}
      ></lr-model-select>`
    )) as LyraModelSelect;
    await el.updateComplete;
    expect(el.matches(":state(optional)"), "pristine and not required").to.be
      .true;
    expect(el.matches(":state(required)")).to.be.false;
    expect(el.matches(":state(valid)")).to.be.true;
    expect(el.matches(":state(invalid)")).to.be.false;

    el.required = true;
    await el.updateComplete;
    expect(el.matches(":state(required)")).to.be.true;
    expect(el.matches(":state(optional)")).to.be.false;
    expect(el.matches(":state(invalid)")).to.be.true;
    expect(el.matches(":state(valid)")).to.be.false;

    el.value = "mistral";
    await el.updateComplete;
    expect(el.matches(":state(valid)")).to.be.true;
    expect(el.matches(":state(invalid)")).to.be.false;
  });

  it("withholds user-valid/user-invalid until the user has actually interacted", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-model-select
        label="Model"
        required
        .catalog=${CATALOG}
      ></lr-model-select>`
    )) as LyraModelSelect;
    await el.updateComplete;
    // A pristine required picker really is invalid -- but painting it red before the user has done
    // anything is hostile, which is exactly what the user-* pair exists to prevent.
    expect(el.matches(":state(invalid)")).to.be.true;
    expect(el.matches(":state(user-invalid)")).to.be.false;
    expect(el.matches(":state(user-valid)")).to.be.false;

    const control = el.shadowRoot!.querySelector(
      '[part="trigger"]'
    ) as HTMLButtonElement;
    control.focus();
    control.blur();
    await el.updateComplete;
    expect(el.matches(":state(user-invalid)")).to.be.true;
    expect(el.matches(":state(user-valid)")).to.be.false;

    el.value = "mistral";
    await el.updateComplete;
    expect(el.matches(":state(user-valid)")).to.be.true;
    expect(el.matches(":state(user-invalid)")).to.be.false;
  });

  it("counts a reportValidity() call — what a submit attempt runs — as interaction", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-model-select
        label="Model"
        required
        .catalog=${CATALOG}
      ></lr-model-select>`
    )) as LyraModelSelect;
    await el.updateComplete;
    expect(el.matches(":state(user-invalid)")).to.be.false;
    el.reportValidity();
    expect(
      el.matches(":state(user-invalid)"),
      "synchronously, not on the next Lit update"
    ).to.be.true;
  });

  it("goes pristine again after a form reset", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const form = await fixture<HTMLFormElement>(
      html`<form>
        <lr-model-select
          name="model"
          label="Model"
          required
          .catalog=${CATALOG}
        ></lr-model-select>
      </form>`
    );
    const el = form.querySelector("lr-model-select") as LyraModelSelect;
    await el.updateComplete;
    el.reportValidity();
    expect(el.matches(":state(user-invalid)")).to.be.true;
    form.reset();
    await el.updateComplete;
    expect(el.matches(":state(user-invalid)")).to.be.false;
    expect(
      el.matches(":state(invalid)"),
      'still invalid, just no longer "the user saw it"'
    ).to.be.true;
  });
});

describe("setCustomValidity()", () => {
  it("treats an untyped undefined message as clearing the custom error", async () => {
    const el = (await fixture(
      html`<lr-model-select label="Model" .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    el.setCustomValidity("Rejected");
    (el as unknown as { setCustomValidity(message: undefined): void }).setCustomValidity(undefined);

    expect(el.validity.customError).to.equal(false);
    expect(el.validationMessage).to.equal("");
  });

  it("blocks form submission with a consumer-supplied error, and reports it as validationMessage", async () => {
    const form = await fixture<HTMLFormElement>(
      html`<form>
        <lr-model-select
          name="model"
          label="Model"
          .catalog=${CATALOG}
        ></lr-model-select>
      </form>`
    );
    const el = form.querySelector("lr-model-select") as LyraModelSelect;
    await el.updateComplete;
    let submits = 0;
    // Registered before any requestSubmit() below, so a successful submission can never navigate
    // the test page.
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submits += 1;
    });
    expect(el.checkValidity(), "valid before the custom error").to.be.true;

    el.setCustomValidity("That model was retired by the provider.");
    expect(el.validity.customError).to.be.true;
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.equal(
      "That model was retired by the provider."
    );
    expect(form.checkValidity()).to.be.false;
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
      html`<lr-model-select
        label="Model"
        required
        .catalog=${CATALOG}
      ></lr-model-select>`
    )) as LyraModelSelect;
    await el.updateComplete;
    el.setCustomValidity("Rejected by the server.");
    expect(el.validity.customError).to.be.true;

    // Committing a value re-runs updateValidity() -- the traffic that would otherwise wipe the
    // consumer's error out on every change.
    el.value = "mistral";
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
    // Native `form.reset()` restores a control's value and pristine-ness, but never clears a
    // consumer-set custom error -- only another `setCustomValidity('')` does. This control matches.
    const form = await fixture<HTMLFormElement>(
      html`<form>
        <lr-model-select
          name="model"
          label="Model"
          value="mistral"
          .catalog=${CATALOG}
        ></lr-model-select>
      </form>`
    );
    const el = form.querySelector("lr-model-select") as LyraModelSelect;
    await el.updateComplete;
    el.value = "llama3.1";
    el.setCustomValidity("That model is not enabled for your account.");

    form.reset();
    await el.updateComplete;
    expect(el.value, "the reset restored the declarative default").to.equal(
      "mistral"
    );
    expect(el.validity.customError, "the custom error outlives the reset").to.be
      .true;
    expect(el.validationMessage).to.equal(
      "That model is not enabled for your account."
    );
    expect(el.checkValidity()).to.be.false;
  });

  it("restores the computed validity when a custom error is cleared, rather than forcing the control valid", async () => {
    const el = (await fixture(
      html`<lr-model-select
        label="Model"
        required
        .catalog=${CATALOG}
      ></lr-model-select>`
    )) as LyraModelSelect;
    await el.updateComplete;
    expect(el.validity.valueMissing, "required and empty to begin with").to.be
      .true;

    el.setCustomValidity("Rejected by the server.");
    expect(el.validity.customError).to.be.true;

    el.setCustomValidity("");
    expect(el.validity.customError).to.be.false;
    expect(
      el.validity.valueMissing,
      "an empty required picker still has no value"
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
    const el = (await fixture(
      html`<lr-model-select
        label="Model"
        .catalog=${CATALOG}
        value="mistral"
      ></lr-model-select>`
    )) as LyraModelSelect;
    await el.updateComplete;
    expect(el.matches(":state(valid)"), "valid before the custom error").to.be
      .true;

    el.setCustomValidity("Rejected by the server.");
    expect(
      el.matches(":state(invalid)"),
      "synchronously, not on the next Lit update"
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
});

describe("explicitly empty host aria-label", () => {
  it("keeps the closed-mode trigger explicitly unnamed instead of substituting the generic fallback", async () => {
    const explicit = (await fixture(
      html`<lr-model-select aria-label="" .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    await explicit.updateComplete;
    const trigger = explicit.shadowRoot!.querySelector('[part="trigger"]')!;
    expect(trigger.hasAttribute("aria-label")).to.equal(true);
    expect(trigger.getAttribute("aria-label")).to.equal("");

    const omitted = (await fixture(
      html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    await omitted.updateComplete;
    expect(
      omitted.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute("aria-label")
    ).to.equal("Model");
  });

  it("keeps the free-text combobox input explicitly unnamed instead of substituting the generic fallback", async () => {
    const explicit = (await fixture(
      html`<lr-model-select allow-custom aria-label="" .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    await explicit.updateComplete;
    const input = explicit.shadowRoot!.querySelector('[part="combobox-input"]')!;
    expect(input.hasAttribute("aria-label")).to.equal(true);
    expect(input.getAttribute("aria-label")).to.equal("");

    const omitted = (await fixture(
      html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    await omitted.updateComplete;
    expect(
      omitted.shadowRoot!.querySelector('[part="combobox-input"]')!.getAttribute("aria-label")
    ).to.equal("Model");
  });
});

describe("lr-model-select closed-catalog type-ahead key ownership", () => {
  it("claims a typed printable key (default prevented) and selects the matching entry", async () => {
    const el = await fixture<LyraModelSelect>(
      html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`,
    );
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
    const event = new KeyboardEvent("keydown", { key: "m", bubbles: true, cancelable: true });
    trigger.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(true);
    expect(el.value).to.equal("mistral");
    // A leading Space keeps its activation meaning and is not claimed by type-ahead.
    const space = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
    el.shadowRoot!.querySelector('[part="trigger"]')!.dispatchEvent(space);
    expect(el.value).to.equal("mistral");
  });

  it("keeps exactly one active option row when the catalog reorders while open after keyboard navigation", async () => {
    const el = await fixture<LyraModelSelect>(
      html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`,
    );
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
    trigger.click();
    await el.updateComplete;
    trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    await el.updateComplete;
    trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    await el.updateComplete;
    const beforeActive = [...el.shadowRoot!.querySelectorAll('[part="option"][data-active]')];
    expect(beforeActive.length).to.equal(1);
    const activeId = beforeActive[0]!.getAttribute("data-value")!;
    const activeIndex = CATALOG.indexOf(activeId);
    expect(activeIndex > 0, "keyboard navigation moved past the first row").to.equal(true);

    // Reverse the live catalog so the previously active entry changes its index.
    el.catalog = [...CATALOG].reverse();
    await el.updateComplete;
    const afterActive = [...el.shadowRoot!.querySelectorAll('[part="option"][data-active]')];
    expect(afterActive.length).to.equal(1);
    expect(afterActive[0]!.getAttribute("data-value")).to.equal(activeId);
  });
});

describe('catalog picker reflection, mode focus, and RTL alignment', () => {
  it('omits empty name reflection, guards disabled reentrancy, and bars validation synchronously on readonly', async () => {
    const el = await fixture<LyraModelSelect>(
      html`<lr-model-select name="model" .catalog=${CATALOG}></lr-model-select>`,
    );
    el.name = '';
    expect(el.hasAttribute('name')).to.equal(false);
    await el.updateComplete;
    expect(el.hasAttribute('name')).to.equal(false);

    el.setAttribute('name', 'model');
    expect(el.name).to.equal('model');
    el.removeAttribute('name');
    expect(el.name).to.equal('');
    await el.updateComplete;
    expect(el.hasAttribute('name')).to.equal(false);

    const internal = el as unknown as { releaseOnDisable: () => void };
    const originalRelease = internal.releaseOnDisable.bind(el);
    let releaseCalls = 0;
    internal.releaseOnDisable = () => {
      releaseCalls += 1;
      originalRelease();
    };
    el.disabled = true;
    expect(releaseCalls).to.equal(1);
    el.disabled = false;
    await el.updateComplete;

    el.required = true;
    expect(el.checkValidity()).to.equal(false);
    el.readonly = true;
    expect(el.hasAttribute('readonly')).to.equal(true);
    expect(el.checkValidity()).to.equal(true);
    el.readonly = false;
    expect(el.hasAttribute('readonly')).to.equal(false);
    expect(el.checkValidity()).to.equal(false);
    await el.updateComplete;
  });

  it('cancels a pending mode-focus repair when disconnected before reconnect', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-model-select .catalog=${CATALOG}></lr-model-select>
        <button type="button" id="outside-focus">Outside</button>
      </div>
    `);
    const el = wrapper.querySelector<LyraModelSelect>('lr-model-select')!;
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside-focus')!;
    await el.updateComplete;

    await focusByKeyboard(trigger(el));
    expect(el.shadowRoot!.activeElement === trigger(el)).to.equal(true);

    // Trigger a mode switch and immediately detach before the queued microtask drains.
    el.allowCustom = true;
    (el as unknown as { performUpdate(): void }).performUpdate();
    el.remove();
    await Promise.resolve();
    wrapper.prepend(el);
    await el.updateComplete;
    await Promise.resolve();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);

    // Repeat when focus explicitly moved elsewhere before reconnect.
    await focusByKeyboard(input(el));
    el.allowCustom = false;
    (el as unknown as { performUpdate(): void }).performUpdate();
    el.remove();
    await focusByKeyboard(outside);
    wrapper.prepend(el);
    await el.updateComplete;
    await Promise.resolve();
    expect(document.activeElement === outside).to.equal(true);
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('aligns free-text input text to host and ancestor RTL direction', async () => {
    const direct = await fixture<LyraModelSelect>(
      html`<lr-model-select dir="rtl" allow-custom value="gpt-4.1"></lr-model-select>`,
    );
    await direct.updateComplete;
    const directStyle = getComputedStyle(input(direct));
    expect(directStyle.direction).to.equal('rtl');
    expect(directStyle.textAlign).to.equal('right');

    const ancestor = await fixture<HTMLElement>(html`
      <div dir="rtl">
        <lr-model-select allow-custom value="gpt-4.1"></lr-model-select>
      </div>
    `);
    const nested = ancestor.querySelector<LyraModelSelect>('lr-model-select')!;
    await nested.updateComplete;
    expect(getComputedStyle(input(nested)).textAlign).to.equal('right');
  });

  it('clears the value attribute without re-reflecting when defaultValue is set to empty or nullish', async () => {
    const el = await fixture<LyraModelSelect>(
      html`<lr-model-select value="llama3.1" .catalog=${CATALOG}></lr-model-select>`,
    );
    await el.updateComplete;

    el.defaultValue = '';
    expect(el.hasAttribute('value')).to.equal(false);
    await el.updateComplete;
    expect(el.defaultValue).to.equal('');
    expect(el.value).to.equal('');
    expect(el.hasAttribute('value')).to.equal(false);

    el.defaultValue = 'mistral';
    await el.updateComplete;
    expect(el.getAttribute('value')).to.equal('mistral');

    (el as unknown as { defaultValue: string | null }).defaultValue = null;
    await el.updateComplete;
    expect(el.defaultValue).to.equal('');
    expect(el.value).to.equal('');
    expect(el.hasAttribute('value')).to.equal(false);
  });

  it('rebases typed filter queries on close, form reset, and non-typing reopen in free-text and searchable modes', async () => {
    const freeForm = await fixture<HTMLFormElement>(html`
      <form>
        <lr-model-select name="model" allow-custom value="gpt-4.1" .catalog=${OBJECT_CATALOG}></lr-model-select>
      </form>
    `);
    const free = freeForm.querySelector<LyraModelSelect>('lr-model-select')!;
    await free.updateComplete;
    input(free).value = 'stale-filter';
    input(free).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await free.updateComplete;
    expect(rows(free).length).to.equal(0);

    free.open = false;
    await free.updateComplete;
    free.open = true;
    await free.updateComplete;
    expect(input(free).value).to.equal('GPT-4.1');
    expect(Array.from(rows(free), (row) => row.dataset['value'])).to.include('gpt-4.1');

    input(free).value = 'unsaved-draft';
    input(free).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await free.updateComplete;
    freeForm.reset();
    await free.updateComplete;
    expect(input(free).value).to.equal('GPT-4.1');
    free.open = false;
    await free.updateComplete;

    const searchableForm = await fixture<HTMLFormElement>(html`
      <form>
        <lr-model-select name="model" searchable value="gpt-4.1" .catalog=${OBJECT_CATALOG}></lr-model-select>
      </form>
    `);
    const searchable = searchableForm.querySelector<LyraModelSelect>('lr-model-select')!;
    await searchable.updateComplete;
    input(searchable).value = 'zzz';
    input(searchable).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await searchable.updateComplete;
    expect(Array.from(rows(searchable), (row) => row.dataset['value'])).to.deep.equal(['gpt-4.1']);

    searchable.open = false;
    await searchable.updateComplete;
    searchable.open = true;
    await searchable.updateComplete;
    expect(input(searchable).value).to.equal('');
    expect(Array.from(rows(searchable), (row) => row.dataset['value'])).to.deep.equal(['gpt-4.1', 'gpt-4.1-mini']);

    input(searchable).value = 'zzz';
    input(searchable).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await searchable.updateComplete;
    searchableForm.reset();
    await searchable.updateComplete;
    expect(input(searchable).value).to.equal('');
    expect(Array.from(rows(searchable), (row) => row.dataset['value'])).to.deep.equal(['gpt-4.1', 'gpt-4.1-mini']);

    input(searchable).value = 'zzz';
    input(searchable).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await searchable.updateComplete;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true }));
    await searchable.updateComplete;
    expect(searchable.open).to.equal(false);
    input(searchable).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    await searchable.updateComplete;
    expect(searchable.open).to.equal(true);
    expect(input(searchable).value).to.equal('');
    expect(Array.from(rows(searchable), (row) => row.dataset['value'])).to.deep.equal(['gpt-4.1', 'gpt-4.1-mini']);
  });

  it('syncs data-invalid when disabled, fieldset disabled, or custom validity flips', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset>
        <lr-model-select required .catalog=${CATALOG}></lr-model-select>
      </fieldset>
    `);
    const el = fieldset.querySelector<LyraModelSelect>('lr-model-select')!;
    await el.updateComplete;

    el.reportValidity();
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(true);

    el.disabled = true;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);

    el.disabled = false;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(true);

    fieldset.disabled = true;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);

    fieldset.disabled = false;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(true);

    el.value = 'llama3.1';
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);

    el.setCustomValidity('Rejected');
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(true);

    el.setCustomValidity('');
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);
  });

  it('applies interactive transitions and paints the user-invalid resting border on trigger and combobox', async () => {
    const el = await fixture<LyraModelSelect>(html`
      <lr-model-select
        data-lr-theme-scope
        required
        .catalog=${CATALOG}
        style="--lr-transition-fast: 0s; --lr-form-control-invalid-border-color: rgb(201, 21, 31);"
      ></lr-model-select>
    `);
    el.open = true;
    await el.updateComplete;
    const option = rows(el)[0]!;
    for (const part of [trigger(el), option]) {
      const properties = getComputedStyle(part).transitionProperty;
      expect(properties).to.include('background-color');
      expect(properties).to.include('border-color');
      expect(properties).to.include('color');
    }

    el.open = false;
    await el.updateComplete;
    if (!supportsCustomStates || !supportsStateSelector) return;

    expect(getComputedStyle(trigger(el)).borderTopColor).to.not.equal('rgb(201, 21, 31)');
    el.reportValidity();
    el.blur();
    await el.updateComplete;
    await waitUntil(
      () => getComputedStyle(trigger(el)).borderTopColor === 'rgb(201, 21, 31)',
      'user-invalid trigger border never painted',
    );
    el.open = true;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === null, 'the trigger is open without focus').to.equal(true);
    expect(getComputedStyle(trigger(el)).borderTopColor, 'an open trigger yields').to.not.equal('rgb(201, 21, 31)');
    el.open = false;
    await el.updateComplete;

    retainValidationAnchor(trigger(el));
    el.allowCustom = true;
    await el.updateComplete;
    const combobox = el.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
    await waitUntil(
      () => getComputedStyle(combobox).borderTopColor === 'rgb(201, 21, 31)',
      'user-invalid combobox border never painted',
    );
    await focusByKeyboard(input(el));
    expect(getComputedStyle(combobox).borderTopColor).to.not.equal('rgb(201, 21, 31)');
  });

  it('inherits HighlightText onto the synthetic option badge under forced colors', async () => {
    const el = await fixture<LyraModelSelect>(
      html`<lr-model-select value="retired-model" .catalog=${CATALOG}></lr-model-select>`,
    );
    el.open = true;
    await el.updateComplete;
    const synthetic = Array.from(rows(el)).find((row) => row.hasAttribute('data-synthetic'))!;
    const badge = synthetic.querySelector<HTMLElement>('[part="option-badge"]')!;
    expect(synthetic.getAttribute('aria-selected')).to.equal('true');
    expect(badge !== null).to.equal(true);

    await setForcedColors('active');
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'Highlight';
    probe.style.color = 'HighlightText';
    el.parentElement!.append(probe);
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const highlight = getComputedStyle(probe).backgroundColor;
      const highlightText = getComputedStyle(probe).color;
      await waitUntil(
        () =>
          getComputedStyle(synthetic).backgroundColor === highlight &&
          getComputedStyle(badge).color === highlightText,
        'synthetic option badge never inherited HighlightText under forced colors',
      );
      expect(getComputedStyle(badge).color).to.equal(highlightText);
    } finally {
      probe.remove();
      await setForcedColors('none');
    }
  });
});

customElements.define('test-model-select-disabled-probe', DisabledProbe);
