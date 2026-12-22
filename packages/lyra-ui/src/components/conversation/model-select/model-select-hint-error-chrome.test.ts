import { resolvedColorIn } from '../../../../test/shadow-style.js';
import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-model-select.js';
import type { LyraModelSelect } from '../../lr-model-select.js';
import { CATALOG, trigger, input, rows, DisabledProbe, rejectScheduledUpdateWarnings } from '../../../../test/model-select-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

rejectScheduledUpdateWarnings();

describe("disabled catalog entries", () => {
  const CATALOG_WITH_DISABLED = [
    { id: "a", label: "Alpha" },
    { id: "b", label: "Beta", disabled: true },
    { id: "c", label: "Gamma" },
  ];

  it("renders aria-disabled on a disabled row and leaves an ordinary row unset (unset-regression)", async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG_WITH_DISABLED}></lr-model-select>`
    )) as LyraModelSelect;
    el.open = true;
    await el.updateComplete;
    const all = rows(el);
    expect(all[0]!.getAttribute("aria-disabled")).to.equal(null);
    expect(all[1]!.getAttribute("aria-disabled")).to.equal("true");
    expect(all[2]!.getAttribute("aria-disabled")).to.equal(null);
  });

  it("refuses a click on a disabled row: no lr-change, no value change", async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG_WITH_DISABLED}></lr-model-select>`
    )) as LyraModelSelect;
    el.open = true;
    await el.updateComplete;
    let changeFired = false;
    el.addEventListener("lr-change", () => (changeFired = true));
    rows(el)[1]!.click();
    await el.updateComplete;
    expect(changeFired, "a disabled row cannot be activated by pointer").to.be.false;
    expect(el.value).to.equal("");
    expect(el.open, "the popup stays open -- nothing was committed").to.be.true;
  });

  it("steps ArrowDown past a disabled row instead of landing on it", async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG_WITH_DISABLED}></lr-model-select>`
    )) as LyraModelSelect;
    const btn = trigger(el);
    el.open = true;
    await el.updateComplete;
    btn.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect((el as unknown as { activeIndex: number }).activeIndex, "lands on Alpha (index 0)").to.equal(0);

    btn.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(
      (el as unknown as { activeIndex: number }).activeIndex,
      "skips disabled Beta straight to Gamma (index 2)"
    ).to.equal(2);
  });

  it("steps ArrowUp past a disabled row instead of landing on it", async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG_WITH_DISABLED}></lr-model-select>`
    )) as LyraModelSelect;
    const btn = trigger(el);
    el.open = true;
    await el.updateComplete;
    btn.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(2);

    btn.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(
      (el as unknown as { activeIndex: number }).activeIndex,
      "skips disabled Beta straight to Alpha (index 0)"
    ).to.equal(0);
  });

  it("commits the row actually stepped to with Enter, never the skipped-over disabled row", async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG_WITH_DISABLED}></lr-model-select>`
    )) as LyraModelSelect;
    const btn = trigger(el);
    el.open = true;
    await el.updateComplete;
    btn.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    await el.updateComplete;
    btn.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    await el.updateComplete;
    setTimeout(() =>
      btn.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))
    );
    await oneEvent(el, "lr-change");
    expect(el.value).to.equal("c");
  });

  it("never invokes an accessor-backed catalog entry disabled, and never treats it as disabled", async () => {
    const el = (await fixture(html`<lr-model-select></lr-model-select>`)) as LyraModelSelect;
    let reads = 0;
    const hostile: Record<string, unknown> = { id: "b", label: "Beta" };
    Object.defineProperty(hostile, "disabled", {
      get() {
        reads += 1;
        return true;
      },
      enumerable: true,
      configurable: true,
    });
    el.catalog = [{ id: "a", label: "Alpha" }, hostile] as unknown as LyraModelSelect["catalog"];
    el.open = true;
    await el.updateComplete;

    expect(reads, "the getter is never invoked").to.equal(0);
    const all = [...rows(el)];
    expect(
      all.map((row) => row.getAttribute("aria-disabled")),
      "the entry survives as an ordinary, non-disabled row"
    ).to.deep.equal([null, null]);
  });
});

describe("component-scoped geometry cssprops", () => {
  it("inherits gap and radius overrides across closed and free-text sizes", async () => {
    const themed = (await fixture(html`
      <div style="--lr-model-select-gap: 13px; --lr-model-select-radius: 17px">
        <lr-model-select size="2xs" .catalog=${CATALOG}></lr-model-select>
        <lr-model-select
          size="xl"
          allow-custom
          .catalog=${CATALOG}
        ></lr-model-select>
      </div>
    `)) as HTMLDivElement;
    const selects = Array.from(
      themed.querySelectorAll("lr-model-select")
    ) as LyraModelSelect[];
    const closed = selects[0]!;
    const freeText = selects[1]!;
    closed.open = true;
    freeText.open = true;
    await Promise.all([closed.updateComplete, freeText.updateComplete]);

    const closedTrigger = trigger(closed);
    const freeTextCombobox = freeText.shadowRoot!.querySelector(
      '[part="combobox"]'
    ) as HTMLElement;
    const closedListbox = closed.shadowRoot!.querySelector(
      '[part="listbox"]'
    ) as HTMLElement;
    const closedOption = rows(closed)[0]!;

    expect(getComputedStyle(closedTrigger).gap).to.equal("13px");
    expect(getComputedStyle(freeTextCombobox).gap).to.equal("13px");
    expect(getComputedStyle(closedOption).gap).to.equal("13px");
    expect(getComputedStyle(closedTrigger).borderTopLeftRadius).to.equal(
      '17px'
    );
    expect(getComputedStyle(freeTextCombobox).borderTopLeftRadius).to.equal(
      '17px'
    );
    // [part="listbox"] is decoupled from --lr-model-select-radius and uses --lr-overlay-radius.
    expect(getComputedStyle(closedListbox).borderTopLeftRadius).to.not.equal(
      '17px'
    );
    expect(getComputedStyle(closedOption).borderTopLeftRadius).to.equal('17px');
  });

  it('rounds only the trigger/combobox when pill is set and reads --lr-overlay-radius on the listbox', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="--lr-overlay-radius: 19px;">
        <lr-model-select pill .catalog=${CATALOG}></lr-model-select>
        <lr-model-select pill allow-custom .catalog=${CATALOG}></lr-model-select>
      </div>
    `);
    const [closed, freeText] = Array.from(
      wrapper.querySelectorAll<LyraModelSelect>('lr-model-select')
    );
    closed!.open = true;
    freeText!.open = true;
    await Promise.all([closed!.updateComplete, freeText!.updateComplete]);

    const closedTrigger = trigger(closed!);
    const freeTextCombobox = freeText!.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
    const closedListbox = closed!.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    const closedOption = rows(closed!)[0]!;

    expect(parseFloat(getComputedStyle(closedTrigger).borderTopLeftRadius)).to.be.greaterThan(100);
    expect(parseFloat(getComputedStyle(freeTextCombobox).borderTopLeftRadius)).to.be.greaterThan(100);
    expect(getComputedStyle(closedListbox).borderTopLeftRadius).to.equal('19px');
    expect(parseFloat(getComputedStyle(closedOption).borderTopLeftRadius)).to.be.lessThan(100);
  });
});

describe("resting border and fill theme cssprops", () => {
  it("leaves the resting trigger border and fill at the shared tokens when the hooks are unset", async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    const sharedBorder = getComputedStyle(el)
      .getPropertyValue("--lr-color-border")
      .trim();
    const sharedFill = getComputedStyle(el)
      .getPropertyValue("--lr-color-surface")
      .trim();
    const probe = document.createElement("div");
    probe.style.color = sharedBorder;
    const fillProbe = document.createElement("div");
    fillProbe.style.color = sharedFill;
    el.shadowRoot!.appendChild(probe);
    el.shadowRoot!.appendChild(fillProbe);
    const resolvedBorder = getComputedStyle(probe).color;
    const resolvedFill = getComputedStyle(fillProbe).color;
    probe.remove();
    fillProbe.remove();

    expect(getComputedStyle(trigger(el)).borderTopColor).to.equal(
      resolvedBorder
    );
    expect(getComputedStyle(trigger(el)).backgroundColor).to.equal(
      resolvedFill
    );
  });

  it("themes the resting trigger border and fill through component hooks", async () => {
    const el = (await fixture(html`
      <lr-model-select
        .catalog=${CATALOG}
        style="--lr-model-select-trigger-border-color: rgb(1, 2, 3); --lr-model-select-trigger-fill: rgb(4, 5, 6);"
      ></lr-model-select>
    `)) as LyraModelSelect;
    expect(getComputedStyle(trigger(el)).borderTopColor).to.equal(
      "rgb(1, 2, 3)"
    );
    expect(getComputedStyle(trigger(el)).backgroundColor).to.equal(
      "rgb(4, 5, 6)"
    );
  });
});

describe("hover border theme cssprop", () => {
  it("leaves the hovered trigger border at its resting color when the hover hook is unset", async () => {
    const el = (await fixture(html`
      <lr-model-select data-lr-theme-scope .catalog=${CATALOG} style="--lr-transition-fast: 0s;"></lr-model-select>
    `)) as LyraModelSelect;
    const restingBorder = getComputedStyle(trigger(el)).borderTopColor;
    try {
      await hoverUntilMatched(trigger(el), "the trigger never took the pointer hover state");
      expect(getComputedStyle(trigger(el)).borderTopColor).to.equal(restingBorder);
    } finally {
      await resetMouse();
    }
  });

  it("themes the hovered trigger border independently of the resting border through --lr-model-select-trigger-hover-border-color", async () => {
    const el = (await fixture(html`
      <lr-model-select data-lr-theme-scope
        .catalog=${CATALOG}
        style="
          --lr-transition-fast: 0s;
          --lr-model-select-trigger-border-color: rgb(1, 2, 3);
          --lr-model-select-trigger-hover-border-color: rgb(7, 8, 9);
        "
      ></lr-model-select>
    `)) as LyraModelSelect;
    expect(getComputedStyle(trigger(el)).borderTopColor).to.equal("rgb(1, 2, 3)");
    try {
      await hoverUntilMatched(trigger(el), "the trigger never took the pointer hover state");
      await waitUntil(
        () => getComputedStyle(trigger(el)).borderTopColor === "rgb(7, 8, 9)",
        "the trigger border never reached its themed hover color"
      );
      expect(getComputedStyle(trigger(el)).borderTopColor).to.equal("rgb(7, 8, 9)");
    } finally {
      await resetMouse();
    }
  });
});

describe("focus halo", () => {
  it("paints no box-shadow on the trigger by default", async () => {
    const el = (await fixture(html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`)) as LyraModelSelect;
    expect(getComputedStyle(trigger(el)).boxShadow).to.equal("none");
  });

  it("paints the shared focus-halo hook on the focused trigger", async () => {
    const el = (await fixture(html`
      <lr-model-select
        .catalog=${CATALOG}
        style="--lr-form-control-focus-shadow: 0 0 0 3px rgb(20, 22, 24);"
      ></lr-model-select>
    `)) as LyraModelSelect;
    trigger(el).focus();
    await waitUntil(
      () => getComputedStyle(trigger(el)).boxShadow.includes("rgb(20, 22, 24)"),
      "the focused trigger never painted the halo"
    );
  });
});

describe("open and synthetic-row theme cssprops", () => {
  it("inherits independent open-border and synthetic-border longhands in the combined state", async () => {
    const wrapper = (await fixture(html`
      <div
        style="
          --lr-model-select-open-border-color: rgb(1, 2, 3);
          --lr-model-select-option-synthetic-border-style: dotted;
          --lr-model-select-option-synthetic-border-color: rgb(4, 5, 6);
        "
      >
        <lr-model-select
          value="ancient-model"
          .catalog=${CATALOG}
        ></lr-model-select>
      </div>
    `)) as HTMLDivElement;
    const el = wrapper.querySelector("lr-model-select") as LyraModelSelect;
    el.open = true;
    await el.updateComplete;
    const synthetic = Array.from(rows(el)).find((row) =>
      row.hasAttribute("data-synthetic")
    ) as HTMLElement;

    await waitUntil(
      () => getComputedStyle(trigger(el)).borderTopColor === 'rgb(1, 2, 3)',
      'open trigger border never settled'
    );
    expect(getComputedStyle(trigger(el)).borderTopColor).to.equal(
      'rgb(1, 2, 3)'
    );
    expect(getComputedStyle(synthetic).borderTopStyle).to.equal('dotted');
    expect(getComputedStyle(synthetic).borderTopColor).to.equal('rgb(4, 5, 6)');
  });
});

describe("touched state (disabled-forced blur)", () => {
  // A focused native control (button/input) auto-blurs the instant it becomes `disabled` -- plain
  // platform behavior, not a user interaction. Marking `touched` for it too was capable of
  // reentering the very update that disabled the control.
  it("does not mark touched from a blur caused by the trigger itself becoming disabled (closed-dropdown mode)", async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    trigger(el).focus();
    await el.updateComplete;
    expect(
      el.shadowRoot!.activeElement != null,
      "the trigger is focused before disabling"
    ).to.equal(true);

    el.disabled = true; // forces the native blur once `disabled` reaches the trigger button
    await el.updateComplete;
    expect(
      (el as unknown as { touched: boolean }).touched,
      "a blur the platform forces by disabling the control must not mark it touched"
    ).to.be.false;
  });

  it("does not mark touched from a blur caused by the combobox input itself becoming disabled (free-text mode)", async () => {
    const el = (await fixture(
      html`<lr-model-select></lr-model-select>`
    )) as LyraModelSelect;
    input(el).focus();
    await el.updateComplete;
    expect(
      el.shadowRoot!.activeElement != null,
      "the combobox input is focused before disabling"
    ).to.equal(true);

    el.disabled = true; // forces the native blur once `disabled` reaches the combobox input
    await el.updateComplete;
    expect(
      (el as unknown as { touched: boolean }).touched,
      "a blur the platform forces by disabling the control must not mark it touched"
    ).to.be.false;
  });

  it("still marks touched from a real (non-disabled) blur of the trigger, unchanged", async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    const control = trigger(el);
    control.focus();
    await el.updateComplete;
    control.blur();
    await el.updateComplete;
    expect((el as unknown as { touched: boolean }).touched).to.be.true;
  });

  it("still marks touched from a real (non-disabled) blur of the combobox input, unchanged", async () => {
    const el = (await fixture(
      html`<lr-model-select></lr-model-select>`
    )) as LyraModelSelect;
    const control = input(el);
    control.focus();
    await el.updateComplete;
    control.blur();
    await el.updateComplete;
    expect((el as unknown as { touched: boolean }).touched).to.be.true;
  });
});

describe("shared listbox (onListboxClick)", () => {
  it("selects a suggestion by clicking it in free-text mode (filteredEntries lookup path)", async () => {
    const el = (await fixture(
      html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    const inp = input(el);
    inp.focus();
    inp.value = "mist";
    inp.dispatchEvent(new Event("input"));
    await el.updateComplete;

    let detail: { value: string; inCatalog: boolean } | undefined;
    el.addEventListener(
      "lr-change",
      (e) => (detail = (e as CustomEvent).detail)
    );
      setTimeout(() => rows(el)[0]!.click());
    await oneEvent(el, "lr-change");
    expect(el.value).to.equal("mistral");
    expect(detail).to.deep.equal({ value: "mistral", inCatalog: true });
  });

  it("clicking the listbox itself (not a row) is a no-op", async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    el.open = true;
    await el.updateComplete;
    const listbox = el.shadowRoot!.querySelector(
      '[part="listbox"]'
    ) as HTMLElement;
    listbox.click();
    await el.updateComplete;
    expect(el.value).to.equal("");
    expect(
      el.open,
      "a click that resolves to no option must not close the popup either"
    ).to.be.true;
  });

  it("onListboxClick guards against a stale effectiveDisabled state (defensive branch)", async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    el.open = true;
    await el.updateComplete;
    const row = rows(el)[0];
    el.disabled = true;
    (el as unknown as { onListboxClick(e: MouseEvent): void }).onListboxClick({
      target: row,
    } as unknown as MouseEvent);
    expect(
      el.value,
      "a disabled control must not commit a click that arrived while effectiveDisabled flipped true"
    ).to.equal("");
  });
});

describe("validationMessage localization", () => {
  it("defaults to the built-in English validationMessage for a required, unset model-select", async () => {
    const el = (await fixture(
      html`<lr-model-select required .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    expect(el.validationMessage).to.equal("Please choose a model.");
  });

  it("localizes the validationMessage via this.localize() when .strings overrides modelSelectRequired", async () => {
    const el = (await fixture(
      html`<lr-model-select
        required
        .catalog=${CATALOG}
        .strings=${{ modelSelectRequired: "Veuillez choisir un modèle." }}
      ></lr-model-select>`
    )) as LyraModelSelect;
    expect(el.validationMessage).to.equal("Veuillez choisir un modèle.");

    el.value = "mistral";
    await el.updateComplete;
    expect(el.validationMessage).to.equal("");
  });
});

describe("formStateRestoreCallback (browser bfcache/autofill restore -- only reachable via a direct call)", () => {
  it("restores a string autofill/bfcache state directly", async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    el.formStateRestoreCallback("mistral", "restore");
    expect(el.value).to.equal("mistral");
  });

  it("falls back to an empty value for a non-string restored state (e.g. FormData)", async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    el.value = "mistral";
    el.formStateRestoreCallback(new FormData(), "restore");
    expect(el.value).to.equal("");
  });
});

// -- Hint/error chrome -------------------------------------------------------

describe("hint/error chrome", () => {
  it("renders no hint/error chrome when hint/errorText are unset (today's exact bare output, closed dropdown mode)", async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    const hint = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(hint.hidden).to.be.true;
    expect(error.hidden).to.be.true;
  });

  it("renders no hint/error chrome when hint/errorText are unset (free-text mode)", async () => {
    const el = (await fixture(
      html`<lr-model-select></lr-model-select>`
    )) as LyraModelSelect;
    const hint = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(hint.hidden).to.be.true;
    expect(error.hidden).to.be.true;
  });

  it("renders hint/errorText text and un-hides the matching parts (closed dropdown mode)", async () => {
    const el = (await fixture(
      html`<lr-model-select
        hint="Pick a model"
        error-text="Required"
        .catalog=${CATALOG}
      ></lr-model-select>`
    )) as LyraModelSelect;
    const hint = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(hint.hidden).to.be.false;
    expect(hint.textContent).to.contain("Pick a model");
    expect(error.hidden).to.be.false;
    expect(error.textContent).to.contain("Required");
  });

  it("renders hint/errorText text and un-hides the matching parts (free-text mode)", async () => {
    const el = (await fixture(
      html`<lr-model-select
        allow-custom
        hint="Pick a model"
        error-text="Required"
        .catalog=${CATALOG}
      ></lr-model-select>`
    )) as LyraModelSelect;
    const hint = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(hint.hidden).to.be.false;
    expect(hint.textContent).to.contain("Pick a model");
    expect(error.hidden).to.be.false;
    expect(error.textContent).to.contain("Required");
  });

  it("renders slotted hint/error content and un-hides the matching parts", async () => {
    const el = (await fixture(html`
      <lr-model-select .catalog=${CATALOG}>
        <span slot="hint">Custom hint</span>
        <span slot="error">Custom error</span>
      </lr-model-select>
    `)) as LyraModelSelect;
    const hint = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(hint.hidden).to.be.false;
    expect(error.hidden).to.be.false;
  });

  it("wires aria-describedby on the trigger to the rendered hint/error ids", async () => {
    const el = (await fixture(
      html`<lr-model-select
        hint="Pick a model"
        error-text="Required"
        .catalog=${CATALOG}
      ></lr-model-select>`
    )) as LyraModelSelect;
    const describedBy = trigger(el).getAttribute("aria-describedby") ?? "";
    expect(describedBy).to.contain("error");
    expect(describedBy).to.contain("hint");
  });

  it("wires aria-describedby on the combobox input to the rendered hint/error ids", async () => {
    const el = (await fixture(
      html`<lr-model-select
        allow-custom
        hint="Pick a model"
        error-text="Required"
      ></lr-model-select>`
    )) as LyraModelSelect;
    const describedBy = input(el).getAttribute("aria-describedby") ?? "";
    expect(describedBy).to.contain("error");
    expect(describedBy).to.contain("hint");
  });

  it("omits aria-describedby entirely when neither hint nor errorText is set", async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    expect(trigger(el).hasAttribute("aria-describedby")).to.be.false;
  });

  it('resolves a host-authored aria-describedby onto the trigger (regression)', async () => {
    const wrapper = (await fixture(html`
      <div>
        <span id="external-help-text">External guidance</span>
        <lr-model-select aria-describedby="external-help-text" hint="Pick a model" .catalog=${CATALOG}></lr-model-select>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-model-select') as LyraModelSelect;
    const external = wrapper.querySelector('#external-help-text')!;
    const control = trigger(el) as HTMLButtonElement & { ariaDescribedByElements?: Element[] };
    if (Reflect.has(control, 'ariaDescribedByElements')) {
      const ids = (control.ariaDescribedByElements ?? []).map((element) => element.id);
      expect(ids).to.include('external-help-text');
      expect(ids).to.include('model-select-hint');
      expect(control.ariaDescribedByElements?.includes(external)).to.equal(true);
    } else {
      expect(control.getAttribute('aria-describedby') ?? '').to.contain('model-select-hint');
    }
    expect(control.getAttribute('aria-describedby') ?? '').to.not.contain('external-help-text');
    expect(el.shadowRoot!.querySelector('[part="hint"]') !== null).to.equal(true);
  });

  it('resolves a host-authored aria-describedby onto the free-text combobox input (regression)', async () => {
    const wrapper = (await fixture(html`
      <div>
        <span id="external-help-text-2">External guidance</span>
        <lr-model-select allow-custom aria-describedby="external-help-text-2" error-text="Required"></lr-model-select>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-model-select') as LyraModelSelect;
    const external = wrapper.querySelector('#external-help-text-2')!;
    const control = input(el) as HTMLInputElement & { ariaDescribedByElements?: Element[] };
    if (Reflect.has(control, 'ariaDescribedByElements')) {
      const ids = (control.ariaDescribedByElements ?? []).map((element) => element.id);
      expect(ids).to.include('external-help-text-2');
      expect(ids).to.include('model-select-error');
      expect(control.ariaDescribedByElements?.includes(external)).to.equal(true);
    } else {
      expect(control.getAttribute('aria-describedby') ?? '').to.contain('model-select-error');
    }
    expect(control.getAttribute('aria-describedby') ?? '').to.not.contain('external-help-text-2');
    expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
  });

  it('combines host aria-describedby and ariaDescribedByElements with hint and error without leaking light-DOM idrefs', async () => {
    type DescribedElement = HTMLElement & { ariaDescribedByElements?: readonly Element[] | null };
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <span id="ext-model-desc">External description</span>
        <lr-model-select
          hint="H"
          error-text="E"
          aria-describedby="ext-model-desc"
          .catalog=${CATALOG}
        ></lr-model-select>
      </div>
    `);
    const el = wrapper.querySelector<LyraModelSelect>('lr-model-select')! as LyraModelSelect & DescribedElement;
    const ext = wrapper.querySelector<HTMLElement>('#ext-model-desc')!;
    const control = trigger(el) as HTMLButtonElement & DescribedElement;
    const reflects = Reflect.has(control, 'ariaDescribedByElements');
    const describedIds = () =>
      reflects
        ? Array.from(control.ariaDescribedByElements ?? []).map((node) => node.id)
        : (control.getAttribute('aria-describedby')?.match(/\S+/g) ?? []);

    expect(control.getAttribute('aria-describedby') ?? '').to.not.contain('ext-model-desc');
    if (reflects) {
      expect(describedIds()).to.deep.equal(['ext-model-desc', 'model-select-error', 'model-select-hint']);
    } else {
      expect(describedIds()).to.deep.equal(['model-select-error', 'model-select-hint']);
    }

    el.removeAttribute('aria-describedby');
    await el.updateComplete;
    await waitUntil(() => describedIds().length === 2, 'clearing host aria-describedby retains hint and error');
    expect(describedIds()).to.deep.equal(['model-select-error', 'model-select-hint']);

    if (reflects && Reflect.has(el, 'ariaDescribedByElements')) {
      el.ariaDescribedByElements = [ext];
      await el.updateComplete;
      await waitUntil(
        () => describedIds()[0] === 'ext-model-desc',
        'host ariaDescribedByElements resolves onto the shadow control',
      );
      expect(describedIds()).to.deep.equal(['ext-model-desc', 'model-select-error', 'model-select-hint']);
      expect(control.getAttribute('aria-describedby') ?? '').to.not.contain('ext-model-desc');
    }
  });
});

// -- Editing-assistance and event-bridging passthrough (free-text mode) -----

describe("spellcheck/autocapitalize/autocorrect passthrough", () => {
  it("spellcheck defaults to true (matching the native input default)", async () => {
    const el = (await fixture(
      html`<lr-model-select></lr-model-select>`
    )) as LyraModelSelect;
    expect(input(el).spellcheck).to.be.true;
  });

  it("forwards spellcheck=false, autocapitalize, and autocorrect onto the native input", async () => {
    const el = (await fixture(html`
      <lr-model-select
        spellcheck="false"
        autocapitalize="off"
        autocorrect="off"
      ></lr-model-select>
    `)) as LyraModelSelect;
    const inp = input(el);
    expect(inp.spellcheck).to.be.false;
    expect(inp.getAttribute("autocapitalize")).to.equal("off");
    expect(inp.getAttribute("autocorrect")).to.equal("off");
  });

  it("exposes autocorrect as a boolean, omitting the native attribute until set", async () => {
    const el = (await fixture(html`<lr-model-select></lr-model-select>`)) as LyraModelSelect;
    expect(el.autocorrect).to.equal(true);
    expect(input(el).hasAttribute("autocorrect")).to.equal(false);
    el.autocorrect = false;
    await el.updateComplete;
    expect(input(el).getAttribute("autocorrect")).to.equal("off");
    expect("autoCorrect" in el).to.equal(false);
  });

  it("forwards autocomplete, inputmode, and enterkeyhint onto the free-text input", async () => {
    const el = (await fixture(
      html`<lr-model-select
        autocomplete="off"
        inputmode="text"
        enterkeyhint="done"
      ></lr-model-select>`
    )) as LyraModelSelect;
    const inp = input(el);
    expect(inp.getAttribute("autocomplete")).to.equal("off");
    expect(inp.getAttribute("inputmode")).to.equal("text");
    expect(inp.getAttribute("enterkeyhint")).to.equal("done");
  });

  it("omits the autocomplete attribute when set to an empty string", async () => {
    const el = (await fixture(
      html`<lr-model-select autocomplete=""></lr-model-select>`
    )) as LyraModelSelect;
    expect(input(el).hasAttribute("autocomplete")).to.be.false;
  });
});

describe("native event relays", () => {
  async function expectFocusContract(
    wrapper: HTMLElement,
    el: LyraModelSelect,
    control: HTMLElement
  ): Promise<void> {
    const before = document.createElement("button");
    const after = document.createElement("button");
    wrapper.prepend(before);
    wrapper.append(after);
    const nativeEvents: FocusEvent[] = [];
    const aliases: string[] = [];
    wrapper.addEventListener("focus", (event) =>
      nativeEvents.push(event as FocusEvent)
    );
    wrapper.addEventListener("blur", (event) =>
      nativeEvents.push(event as FocusEvent)
    );
    wrapper.addEventListener("lr-focus", () => aliases.push("lr-focus"));
    wrapper.addEventListener("lr-blur", () => aliases.push("lr-blur"));

    before.focus();
    control.focus();
    after.focus();

    expect(nativeEvents.map((event) => event.type)).to.deep.equal([
      "focus",
      "blur",
    ]);
    expect(nativeEvents.every((event) => event instanceof FocusEvent)).to.be
      .true;
    expect(
      nativeEvents.every(
        (event) => event.target === el && event.bubbles && event.composed
      )
    ).to.be.true;
    expect(nativeEvents[0]!.relatedTarget === before).to.be.true;
    expect(nativeEvents[1]!.relatedTarget === after).to.be.true;
    // v9 dropped the v8 lr-focus/lr-blur compatibility aliases -- only the native pair remains.
    expect(aliases).to.deep.equal([]);
  }

  it('relays exactly one native focus/blur pair, and never lr-focus/lr-blur, in both rendering modes', async () => {
    const closedWrapper = await fixture<HTMLElement>(html`
      <div><lr-model-select .catalog=${CATALOG}></lr-model-select></div>
    `);
    const closed = closedWrapper.querySelector(
      "lr-model-select"
    ) as LyraModelSelect;
    await expectFocusContract(closedWrapper, closed, trigger(closed));

    const freeWrapper = await fixture<HTMLElement>(
      html`<div><lr-model-select></lr-model-select></div>`
    );
    const free = freeWrapper.querySelector(
      "lr-model-select"
    ) as LyraModelSelect;
    await expectFocusContract(freeWrapper, free, input(free));
  });

  it("preserves the free-text InputEvent payload without a shadow duplicate", async () => {
    const wrapper = await fixture<HTMLElement>(
      html`<div><lr-model-select></lr-model-select></div>`
    );
    const el = wrapper.querySelector("lr-model-select") as LyraModelSelect;
    const control = input(el);
    const events: InputEvent[] = [];
    wrapper.addEventListener("input", (event) =>
      events.push(event as InputEvent)
    );

    control.value = "m";
    control.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        composed: true,
        data: "m",
        inputType: "insertText",
        isComposing: true,
      })
    );

    expect(events).to.have.lengthOf(1);
      const relayed = events[0]!;
      expect(relayed instanceof InputEvent).to.be.true;
      expect(relayed.target === el && relayed.bubbles && relayed.composed)
        .to.be.true;
      expect(relayed.data).to.equal("m");
      expect(relayed.inputType).to.equal("insertText");
      expect(relayed.isComposing).to.be.true;
  });
});

describe("--lr-model-select-option-active-bg", () => {
  it("retints the keyboard-active option row via the cssprop, not just the bare shared token", async () => {
    const el = (await fixture(
      html`<lr-model-select
        style="--lr-model-select-option-active-bg: rgb(10, 20, 30)"
        .catalog=${CATALOG}
      ></lr-model-select>`
    )) as LyraModelSelect;
    el.open = true;
    await el.updateComplete;
    trigger(el).dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    const active = el.shadowRoot!.querySelector<HTMLElement>(
      '[part="option"][data-active]'
    )!;
    expect(active !== null).to.equal(true);
    await waitUntil(
      () => getComputedStyle(active).backgroundColor === 'rgb(10, 20, 30)',
      'active option background never settled'
    );
    expect(getComputedStyle(active).backgroundColor).to.equal('rgb(10, 20, 30)');
  });

  it("renders byte-identically to the shared token default when unset", async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
    )) as LyraModelSelect;
    el.open = true;
    await el.updateComplete;
    const row = rows(el)[0]!;
    const expected = resolvedColorIn(el.shadowRoot!, 'var(--lr-color-brand-quiet)');
    row.setAttribute('data-active', '');
    await waitUntil(
      () => getComputedStyle(row).backgroundColor === expected,
      'active option background never settled to shared token default'
    );
    const before = getComputedStyle(row).backgroundColor;
    el.style.setProperty(
      '--lr-model-select-option-active-bg',
      'var(--lr-color-brand-quiet)'
    );
    expect(getComputedStyle(row).backgroundColor).to.equal(before);
  });
});

// -- ElementInternals availability ---------------------------------------

describe("ElementInternals availability", () => {
  it("does not throw when constructed in an environment without a real ElementInternals implementation (e.g. a downstream Vitest + happy-dom suite)", async () => {
    const original = HTMLElement.prototype.attachInternals;
    // @ts-expect-error -- simulating an environment that lacks ElementInternals entirely
    delete HTMLElement.prototype.attachInternals;
    try {
      let el: LyraModelSelect | undefined;
      expect(() => {
        el = document.createElement("lr-model-select") as LyraModelSelect;
      }).to.not.throw();
      // Confirm the fallback keeps the rest of the public surface usable rather than merely
      // swallowing the constructor error.
      expect(el!.checkValidity()).to.be.true;
      expect(el!.form === null).to.equal(true);
    } finally {
      HTMLElement.prototype.attachInternals = original;
    }
  });

  it("falls back to noop internals when attachInternals() throws (e.g. called a second time)", async () => {
    const original = HTMLElement.prototype.attachInternals;
    HTMLElement.prototype.attachInternals = function () {
      throw new DOMException(
        "attachInternals already called",
        "InvalidStateError"
      );
    };
    try {
      let el: LyraModelSelect | undefined;
      expect(() => {
        el = document.createElement("lr-model-select") as LyraModelSelect;
      }).to.not.throw();
      expect(el!.checkValidity()).to.be.true;
      expect(el!.reportValidity()).to.be.true;
      expect(el!.form === null).to.equal(true);
    } finally {
      HTMLElement.prototype.attachInternals = original;
    }
  });
});

customElements.define('test-model-select-disabled-probe', DisabledProbe);

describe('lr-filter search event and same-task disabled guards', () => {
  it('emits lr-filter with the search query while typing in allow-custom mode', async () => {
    const freeText = await fixture<LyraModelSelect>(html`
      <lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>
    `);
    const freeQueries: string[] = [];
    freeText.addEventListener('lr-filter', (event) => {
      freeQueries.push(event.detail.query);
    });
    const input = freeText.shadowRoot!.querySelector<HTMLInputElement>('input')!;
    input.value = 'claude';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await freeText.updateComplete;
    expect(freeQueries).to.deep.equal(['claude']);
  });

  it('ignores keyboard, input, and focus actions in the same task a fieldset disables the picker', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset
        ><test-model-select-disabled-probe></test-model-select-disabled-probe
        ><lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select
      ></fieldset>
    `);
    const el = fieldset.querySelector<LyraModelSelect>('lr-model-select')!;
    const probe = fieldset.querySelector<DisabledProbe>('test-model-select-disabled-probe')!;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('input')!;
    const inputs: string[] = [];
    el.addEventListener('lr-filter', (event) => inputs.push(event.detail.query));

    let observedEarly = false;
    probe.onDisabled = () => {
      observedEarly = el.matches(':disabled') && !el.effectiveDisabled;
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      input.value = 'blocked';
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      input.dispatchEvent(new FocusEvent('focus'));
    };
    fieldset.disabled = true;
    probe.onDisabled = undefined;
    await el.updateComplete;

    expect(observedEarly).to.equal(true);
    expect(el.open).to.equal(false);
    expect(inputs).to.deep.equal([]);
  });

  it('normalizes invalid or removed reflected size, label-display, and label-placement attributes', async () => {
    const el = await fixture<LyraModelSelect>(html`
      <lr-model-select
        size="bogus"
        label-display="bogus"
        label-placement="bogus"
        .catalog=${CATALOG}
      ></lr-model-select>
    `);
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.getAttribute('label-display')).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
    expect(el.getAttribute('label-placement')).to.equal('top');

    el.size = 's';
    el.labelDisplay = 'hidden';
    el.labelPlacement = 'start';
    await el.updateComplete;
    el.removeAttribute('size');
    el.removeAttribute('label-display');
    el.removeAttribute('label-placement');
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
  });
});
