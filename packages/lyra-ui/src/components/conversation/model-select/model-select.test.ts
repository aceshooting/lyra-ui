import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { retainValidationAnchor } from '../../../../test/validation-anchor.js';
import '../../lr-model-select.js';
import type { LyraModelSelect } from '../../lr-model-select.js';
import { CATALOG, OBJECT_CATALOG, trigger, input, rows, supportsCustomStates, supportsStateSelector, DisabledProbe } from '../../../../test/model-select-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

const LONG_PROVIDER = `provider-${"unbroken-model-provider-name-".repeat(12)}`;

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

interface ModelSelectEditingFacade {
  readonly input: HTMLInputElement | null;
  selectionStart: number | null;
  selectionEnd: number | null;
  selectionDirection: "forward" | "backward" | "none" | null;
  select(): void;
  setSelectionRange(
    start: number | null,
    end: number | null,
    direction?: "forward" | "backward" | "none"
  ): void;
  setRangeText(replacement: string): void;
  setRangeText(
    replacement: string,
    start: number,
    end: number,
    selectMode?: SelectionMode
  ): void;
}

// -- Mode selection ---------------------------------------------------------

it("renders a closed dropdown (trigger button) when catalog is non-empty and allow-custom is unset", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  expect(trigger(el) != null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="combobox-input"]') === null).to.be
    .true;
});

it("renders a free-text input when catalog is empty/undefined", async () => {
  const el = (await fixture(
    html`<lr-model-select></lr-model-select>`
  )) as LyraModelSelect;
  expect(input(el) != null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="trigger"]') === null).to.be.true;
});

it("renders a free-text input when allow-custom is set, even with a non-empty catalog", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  expect(input(el) != null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="trigger"]') === null).to.be.true;
});

it("reflects readonly and exposes literal readonly semantics on both picker modes", async () => {
  const closed = (await fixture(
    html`<lr-model-select readonly .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const free = (await fixture(
    html`<lr-model-select readonly allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const unset = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;

  expect(closed.readonly).to.equal(true);
  expect(closed.getAttribute("readonly")).to.equal("");
  expect(trigger(closed).getAttribute("aria-readonly")).to.equal("true");
  expect(input(free).readOnly).to.equal(true);
  expect(input(free).getAttribute("aria-readonly")).to.equal("true");
  expect(unset.readonly).to.equal(false);
  expect(unset.hasAttribute("readonly")).to.equal(false);
  expect(trigger(unset).getAttribute("aria-readonly")).to.equal("false");

  await expect(closed).to.be.accessible();
  await expect(free).to.be.accessible();
});

it("keeps omitted readonly editable across both catalog modes", async () => {
  const form = (await fixture(html`
    <form>
      <lr-model-select name="closed" .catalog=${CATALOG}></lr-model-select>
      <lr-model-select name="free" allow-custom .catalog=${CATALOG}></lr-model-select>
    </form>
  `)) as HTMLFormElement;
  const [closed, free] = Array.from(form.querySelectorAll("lr-model-select")) as LyraModelSelect[];
  const closedChange = oneEvent(closed!, "lr-change");
  trigger(closed!).click();
  await closed!.updateComplete;
  rows(closed!)[1]!.click();
  expect((await closedChange).detail).to.deep.equal({ value: "mistral", inCatalog: true });

  const editable = input(free!);
  editable.focus();
  editable.value = "custom-model";
  editable.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  await free!.updateComplete;
  const freeChange = oneEvent(free!, "lr-change");
  editable.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
  );
  expect((await freeChange).detail).to.deep.equal({ value: "custom-model", inCatalog: false });
  expect(editable.readOnly).to.equal(false);
  expect(new FormData(form).get("closed")).to.equal("mistral");
  expect(new FormData(form).get("free")).to.equal("custom-model");
});

it("keeps readonly controls browseable while blocking user commits and preserving form/programmatic flows", async () => {
  const form = (await fixture(html`
    <form>
      <lr-model-select
        readonly
        required
        name="closed"
        value="mistral"
        .catalog=${CATALOG}
      ></lr-model-select>
      <lr-model-select
        readonly
        required
        name="free"
        value="mistral"
        allow-custom
        .catalog=${CATALOG}
      ></lr-model-select>
      <lr-model-select readonly required name="blank" .catalog=${CATALOG}></lr-model-select>
    </form>
  `)) as HTMLFormElement;
  const [closed, free, blank] = Array.from(form.querySelectorAll("lr-model-select")) as LyraModelSelect[];
  const closedChanges: Event[] = [];
  const freeChanges: Event[] = [];
  closed!.addEventListener("lr-change", (event) => closedChanges.push(event));
  free!.addEventListener("lr-change", (event) => freeChanges.push(event));

  expect(blank!.validity.valid).to.equal(true);
  expect(new FormData(form).get("blank")).to.equal("");
  expect(trigger(closed!).disabled).to.equal(false);
  trigger(closed!).focus();
  trigger(closed!).click();
  await closed!.updateComplete;
  const browse = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
  trigger(closed!).dispatchEvent(browse);
  await closed!.updateComplete;
  expect(browse.defaultPrevented).to.equal(true);
  expect(trigger(closed!).getAttribute("aria-activedescendant")).to.not.equal("");
  rows(closed!)[2]!.click();
  await closed!.updateComplete;
  expect(closed!.value).to.equal("mistral");
  expect(closed!.open).to.equal(true);
  expect(closedChanges).to.deep.equal([]);

  const native = input(free!);
  native.focus();
  native.select();
  expect(native.selectionStart).to.equal(0);
  expect(native.selectionEnd).to.equal("mistral".length);
  const copy = new Event("copy", { bubbles: true, cancelable: true });
  native.dispatchEvent(copy);
  expect(copy.defaultPrevented).to.equal(false);
  native.value = "";
  native.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  await free!.updateComplete;
  expect(native.value).to.equal("mistral");
  const navigate = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
  native.dispatchEvent(navigate);
  await free!.updateComplete;
  expect(navigate.defaultPrevented).to.equal(true);
  const commit = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  native.dispatchEvent(commit);
  await free!.updateComplete;
  expect(commit.defaultPrevented).to.equal(true);
  expect(free!.value).to.equal("mistral");
  expect(free!.open).to.equal(true);
  expect(freeChanges).to.deep.equal([]);

  closed!.value = "qwen2.5-coder";
  free!.setRangeText("programmatic", 0, native.value.length, "select");
  await Promise.all([closed!.updateComplete, free!.updateComplete]);
  expect(new FormData(form).get("closed")).to.equal("qwen2.5-coder");
  expect(free!.value).to.equal("programmatic");
  expect(new FormData(form).get("free")).to.equal("programmatic");

  form.reset();
  await Promise.all([closed!.updateComplete, free!.updateComplete]);
  expect(closed!.value).to.equal("mistral");
  expect(free!.value).to.equal("mistral");
  free!.remove();
  form.append(free!);
  await free!.updateComplete;
  expect(free!.readonly).to.equal(true);
  expect(input(free!).readOnly).to.equal(true);
  expect(new FormData(form).get("free")).to.equal("mistral");
});

it("preserves owned focus when a catalog change replaces the closed trigger with free text", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  trigger(el).focus();

  el.catalog = [];
  await el.updateComplete;

  expect(el.shadowRoot!.activeElement === input(el)).to.equal(true);
});

it("preserves owned focus when allow-custom replaces free text with the closed trigger", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  input(el).focus();

  el.allowCustom = false;
  await el.updateComplete;

  expect(el.shadowRoot!.activeElement === trigger(el)).to.equal(true);
});

it("does not move external focus when its semantic control mode changes", async () => {
  const wrapper = await fixture(html`
    <div>
      <button id="outside">Outside</button>
      <lr-model-select .catalog=${CATALOG}></lr-model-select>
    </div>
  `);
  const el = wrapper.querySelector("lr-model-select") as LyraModelSelect;
  wrapper.querySelector<HTMLElement>("#outside")!.focus();

  el.catalog = [];
  await el.updateComplete;

  expect(el.ownerDocument.activeElement?.id).to.equal("outside");
});

it("forwards selection and range editing in free-text mode while synchronizing form state", async () => {
  const form = (await fixture(html`
    <form>
      <lr-model-select name="model" required value="mistral"></lr-model-select>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-model-select") as LyraModelSelect;
  const facade = el as unknown as LyraModelSelect & ModelSelectEditingFacade;
  const native = input(el);
  const valueEvents: string[] = [];
  el.addEventListener("input", (event) => valueEvents.push(event.type));
  el.addEventListener("change", (event) => valueEvents.push(event.type));

  expect(facade.input === native).to.be.true;
  facade.select();
  expect(facade.selectionStart).to.equal(0);
  expect(facade.selectionEnd).to.equal("mistral".length);

  facade.setSelectionRange(1, 4, "forward");
  expect(facade.selectionStart).to.equal(1);
  expect(facade.selectionEnd).to.equal(4);
  expect(facade.selectionDirection).to.equal("forward");

  facade.selectionStart = 0;
  facade.selectionEnd = native.value.length;
  facade.selectionDirection = "backward";
  expect(native.selectionStart).to.equal(0);
  expect(native.selectionEnd).to.equal("mistral".length);
  expect(native.selectionDirection).to.equal("backward");

  facade.setRangeText("", 0, native.value.length, "end");
  expect(el.value).to.equal("");
  expect(el.validity.valueMissing).to.be.true;
  expect(new FormData(form).get("model")).to.equal("");

  facade.setRangeText("custom-model");
  expect(el.value).to.equal("custom-model");
  expect(el.validity.valid).to.be.true;
  expect(new FormData(form).get("model")).to.equal("custom-model");
  expect(valueEvents).to.deep.equal([]);
});

it("keeps the free-text editing facade inert outside free-text mode and before render", async () => {
  const closed = (await fixture(html`
    <lr-model-select value="mistral" .catalog=${CATALOG}></lr-model-select>
  `)) as LyraModelSelect;
  const closedFacade = closed as unknown as LyraModelSelect &
    ModelSelectEditingFacade;
  const detached = document.createElement(
    "lr-model-select"
  ) as LyraModelSelect & ModelSelectEditingFacade;

  for (const facade of [closedFacade, detached]) {
    expect(facade.input === null).to.be.true;
    expect(facade.selectionStart).to.equal(null);
    expect(facade.selectionEnd).to.equal(null);
    expect(facade.selectionDirection).to.equal(null);
    expect(() => {
      facade.selectionStart = 0;
      facade.selectionEnd = 0;
      facade.selectionDirection = "forward";
      facade.select();
      facade.setSelectionRange(0, 0);
      facade.setRangeText("ignored");
    }).to.not.throw();
  }
  expect(closed.value).to.equal("mistral");
});

it("treats each string in a plain string[] catalog as both id and label", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  el.open = true;
  await el.updateComplete;
    expect(rows(el)[0]!.textContent).to.contain("llama3.1");
});

it("renders id/label object catalog rows by their label", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${OBJECT_CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  el.open = true;
  await el.updateComplete;
    expect(rows(el)[0]!.textContent).to.contain("GPT-4.1");
    expect(rows(el)[0]!.dataset["value"]).to.equal("gpt-4.1");
});

it("drops catalog records whose required label is missing, null, empty, or blank", async () => {
  const el = (await fixture(html`
    <lr-model-select
      .catalog=${[
        { id: "missing" },
        { id: "null", label: null },
        { id: "empty", label: "" },
        { id: "blank", label: "   " },
        { id: "valid", label: "Valid model" },
      ] as unknown as Array<{ id: string; label: string }>}
    ></lr-model-select>
  `)) as LyraModelSelect;
  el.open = true;
  await el.updateComplete;

    expect([...rows(el)].map((row) => row.dataset["value"])).to.deep.equal([
    "valid",
  ]);
  await expect(el).to.be.accessible();
});

it("renders optional catalog icons decoratively in both listbox modes", async () => {
  const catalog = [
    { id: "gpt-4.1", label: "GPT-4.1", icon: "✦" },
    { id: "gpt-4.1-mini", label: "GPT-4.1 mini" },
  ];

  for (const allowCustom of [false, true]) {
    const el = (await fixture(html`
      <lr-model-select
        ?allow-custom=${allowCustom}
        .catalog=${catalog}
      ></lr-model-select>
    `)) as LyraModelSelect;
    el.open = true;
    await el.updateComplete;

    const optionRows = rows(el);
    const icon = optionRows[0]!.querySelector<HTMLElement>(
      '[part="option-icon"]'
    );
    expect(icon?.textContent).to.equal("✦");
    expect(icon?.getAttribute("aria-hidden")).to.equal("true");
    expect(
      optionRows[1]!.querySelectorAll('[part="option-icon"]').length
    ).to.equal(0);
    el.shadowRoot!.querySelector('[part="listbox"]')
      ?.getAnimations()
      .forEach((animation) => animation.finish());
    await expect(el).to.be.accessible();
  }
});

// -- Closed-dropdown mode -----------------------------------------------

it("opens the closed dropdown by clicking the trigger and selects an option, emitting lr-change", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  trigger(el).click();
  await el.updateComplete;
  expect(el.open).to.be.true;

  let detail: { value: string; inCatalog: boolean } | undefined;
  el.addEventListener("lr-change", (e) => (detail = (e as CustomEvent).detail));
    setTimeout(() => rows(el)[1]!.click());
  await oneEvent(el, "lr-change");
  expect(el.value).to.equal("mistral");
  expect(el.open).to.be.false;
  expect(detail).to.deep.equal({ value: "mistral", inCatalog: true });
});

it("navigates the closed dropdown with ArrowDown and commits with Enter", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const btn = trigger(el);
  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open).to.be.true;

  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  setTimeout(() =>
    btn.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      })
    )
  );
  await oneEvent(el, "lr-change");
  expect(el.value).to.equal("llama3.1");
});

it("jumps to the last row with End and commits it", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const btn = trigger(el);
  el.open = true;
  await el.updateComplete;

  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "End",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  setTimeout(() =>
    btn.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      })
    )
  );
  await oneEvent(el, "lr-change");
  expect(el.value).to.equal("qwen2.5-coder");
});

it("closes the closed dropdown on Escape without changing the value", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const btn = trigger(el);
  el.value = "mistral";
  el.open = true;
  await el.updateComplete;

  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
      composed: true,
    })
  );
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(el.value).to.equal("mistral");
});

it("navigates the closed dropdown with ArrowUp (opens when closed, moves the active index up while open, floored at 0)", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const btn = trigger(el);
  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowUp",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open, "ArrowUp must open the dropdown when it starts closed").to.be
    .true;

  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowUp",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(
    (el as unknown as { activeIndex: number }).activeIndex,
    "floored at 0, not negative"
  ).to.equal(0);
});

it("jumps to the first row with Home in the closed dropdown", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const btn = trigger(el);
  el.open = true;
  await el.updateComplete;

  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "End",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(
    CATALOG.length - 1
  );

  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Home",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(0);
});

it("Enter with no active row simply closes the closed dropdown without selecting anything", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const btn = trigger(el);
  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open).to.be.true;
  expect(
    (el as unknown as { activeIndex: number }).activeIndex,
    "opening via ArrowDown leaves no row active"
  ).to.equal(-1);

  let changeFired = false;
  el.addEventListener("lr-change", () => (changeFired = true));
  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(changeFired, "no row was active, so Enter must not commit a value").to
    .be.false;
});

it("closes the closed dropdown by clicking the trigger a second time while it is open", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const btn = trigger(el);
  btn.click();
  await el.updateComplete;
  expect(el.open).to.be.true;

  btn.click();
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it("onTriggerClick guards against a stale effectiveDisabled state (defensive branch, unreachable via a real disabled-button click)", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  el.disabled = true;
  (el as unknown as { onTriggerClick(): void }).onTriggerClick();
  expect(el.open).to.be.false;
});

it("shows a synthetic, distinctly-marked row for a stale value not present in the catalog", async () => {
  const el = (await fixture(
    html`<lr-model-select
      value="ancient-model"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  el.open = true;
  await el.updateComplete;

  const all = rows(el);
  expect(all.length).to.equal(4);
    const synthetic = all[all.length - 1]!;
    expect(synthetic.dataset["value"]).to.equal("ancient-model");
  expect(synthetic.hasAttribute("data-synthetic")).to.be.true;
  expect(synthetic.querySelector('[part="option-badge"]')).to.exist;
  // The trigger label still shows the stale value's text, unmarked.
  expect(trigger(el).textContent).to.contain("ancient-model");
});

it("keeps a long provider badge inside a 320px allocation in both modes and text directions", async () => {
  for (const direction of ["ltr", "rtl"] as const) {
    for (const allowCustom of [false, true]) {
      const allocation = (await fixture(html`
        <div
          dir=${direction}
          style="display: grid; inline-size: 320px; max-inline-size: 100%"
        >
          <lr-model-select
            provider=${LONG_PROVIDER}
            ?allow-custom=${allowCustom}
            .catalog=${CATALOG}
          ></lr-model-select>
        </div>
      `)) as HTMLDivElement;
      const el = allocation.querySelector("lr-model-select") as LyraModelSelect;
      const control = allowCustom
        ? (el.shadowRoot!.querySelector('[part="combobox"]') as HTMLElement)
        : trigger(el);
      const badge = el.shadowRoot!.querySelector(
        '[part="provider-badge"]'
      ) as HTMLElement;
      const allocationRect = allocation.getBoundingClientRect();
      const controlRect = control.getBoundingClientRect();
      const badgeRect = badge.getBoundingClientRect();
      const context = `${direction} ${
        allowCustom ? "free-text" : "closed"
      } mode`;

      expect(
        controlRect.left,
        `${context}: control stays inside its allocation`
      ).to.be.at.least(allocationRect.left - 0.5);
      expect(
        controlRect.right,
        `${context}: control stays inside its allocation`
      ).to.be.at.most(allocationRect.right + 0.5);
      expect(
        badgeRect.left,
        `${context}: badge stays inside its control`
      ).to.be.at.least(controlRect.left - 0.5);
      expect(
        badgeRect.right,
        `${context}: badge stays inside its control`
      ).to.be.at.most(controlRect.right + 0.5);
      expect(
        badge.scrollWidth,
        `${context}: badge actually truncates long text`
      ).to.be.greaterThan(badge.clientWidth);
      expect(
        getComputedStyle(badge).textOverflow,
        `${context}: truncation has an ellipsis`
      ).to.equal("ellipsis");
    }
  }
});

it('localizes the synthetic-row "not in catalog" badge via this.localize(), not hardcoded English', async () => {
  const el = (await fixture(
    html`<lr-model-select
      value="ancient-model"
      .catalog=${CATALOG}
      .strings=${{ notInCatalog: "absent du catalogue" }}
    ></lr-model-select>`
  )) as LyraModelSelect;
  el.open = true;
  await el.updateComplete;
    const synthetic = rows(el)[rows(el).length - 1]!;
  expect(
    synthetic.querySelector('[part="option-badge"]')!.textContent
  ).to.equal("absent du catalogue");
});

it('defaults to English "not in catalog" when no strings override is set', async () => {
  const el = (await fixture(
    html`<lr-model-select
      value="ancient-model"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  el.open = true;
  await el.updateComplete;
    const synthetic = rows(el)[rows(el).length - 1]!;
  expect(
    synthetic.querySelector('[part="option-badge"]')!.textContent
  ).to.equal("not in catalog");
});

it("does not append a synthetic row when catalog is empty, even for a set value", async () => {
  const el = (await fixture(
    html`<lr-model-select value="anything"></lr-model-select>`
  )) as LyraModelSelect;
  el.open = true;
  await el.updateComplete;
  expect(rows(el).length).to.equal(0);
});

// -- Free-text mode -------------------------------------------------------

it("filters suggestions by id/label substring, case-insensitively, as the user types", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  inp.value = "QWEN";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;

  const visible = rows(el);
  expect(visible.length).to.equal(1);
    expect(visible[0]!.textContent).to.contain("qwen2.5-coder");
});

it("shows the localized empty-listbox message when no suggestions match the typed query", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  inp.value = "no-such-model";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;

  const empty = el.shadowRoot!.querySelector('[part="empty"]') as HTMLElement;
  expect(empty != null).to.equal(true);
  expect(empty.textContent).to.equal("No matches");
});

it("localizes the empty-listbox message via this.localize() when .strings overrides noMatches", async () => {
  const el = (await fixture(
    html`<lr-model-select
      allow-custom
      .catalog=${CATALOG}
      .strings=${{ noMatches: "Aucun résultat" }}
    ></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  inp.value = "no-such-model";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;

  const empty = el.shadowRoot!.querySelector('[part="empty"]') as HTMLElement;
  expect(empty.textContent).to.equal("Aucun résultat");
});

it("commits a highlighted suggestion with Enter, emitting lr-change with inCatalog true", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  await el.updateComplete;
  inp.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;

  let detail: { value: string; inCatalog: boolean } | undefined;
  el.addEventListener("lr-change", (e) => (detail = (e as CustomEvent).detail));
  setTimeout(() =>
    inp.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      })
    )
  );
  await oneEvent(el, "lr-change");
  expect(el.value).to.equal("llama3.1");
  expect(detail).to.deep.equal({ value: "llama3.1", inCatalog: true });
});

it("commits raw typed text not in the catalog when allow-custom is set, with inCatalog false", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  inp.value = "my-custom-model";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;

  let detail: { value: string; inCatalog: boolean } | undefined;
  el.addEventListener("lr-change", (e) => (detail = (e as CustomEvent).detail));
  setTimeout(() =>
    inp.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      })
    )
  );
  await oneEvent(el, "lr-change");
  expect(el.value).to.equal("my-custom-model");
  expect(detail).to.deep.equal({ value: "my-custom-model", inCatalog: false });
});

it("commits arbitrary typed text when there is no catalog at all", async () => {
  const el = (await fixture(
    html`<lr-model-select></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  inp.value = "whatever-i-want";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;

  setTimeout(() =>
    inp.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      })
    )
  );
  await oneEvent(el, "lr-change");
  expect(el.value).to.equal("whatever-i-want");
});

it("reverts typed text back to the current value on Escape, without committing", async () => {
  const el = (await fixture(
    html`<lr-model-select
      allow-custom
      value="mistral"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  await el.updateComplete;
  inp.value = "something-else-entirely";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;
  expect(el.open).to.be.true;

  inp.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
      composed: true,
    })
  );
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(el.value).to.equal("mistral");
  expect(input(el).value).to.equal("mistral");
});

it("shows a synthetic suggestion for a stale value in free-text mode", async () => {
  const el = (await fixture(
    html`<lr-model-select
      allow-custom
      value="ancient-model"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  await el.updateComplete;

  const all = rows(el);
  const synthetic = Array.from(all).find(
      (r) => r.dataset["value"] === "ancient-model"
  );
  expect(synthetic != null).to.equal(true);
  expect(synthetic!.hasAttribute("data-synthetic")).to.be.true;
});

it("opens the free-text suggestion popup on ArrowDown when not yet open", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  expect(el.open).to.be.false;
  inp.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open).to.be.true;
});

it("navigates free-text suggestions with ArrowUp (opens when closed, moves the active index up while open, floored at 0)", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowUp",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open, "ArrowUp must open the popup when it starts closed").to.be
    .true;

  inp.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowUp",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(
    (el as unknown as { activeIndex: number }).activeIndex,
    "floored at 0, not negative"
  ).to.equal(0);
});

it("jumps to the first and last suggestion rows with Home/End in free-text mode", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  el.open = true;
  await el.updateComplete;

  inp.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "End",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(
    CATALOG.length - 1
  );

  inp.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Home",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(0);
});

it("suppresses the free-text input blur handler during a mode switch back to the closed dropdown", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  await el.updateComplete;
  expect(el.open, "focusing the free-text input opens the suggestion popup").to
    .be.true;

  el.allowCustom = false; // switches to closed-dropdown mode while the input is still focused,
  // which structurally blurs it synchronously mid-render (see suppressControlBlur's own doc).
  await el.updateComplete;
  expect(
    (el as unknown as { touched: boolean }).touched,
    "the structural blur during the mode switch must not mark the control touched"
  ).to.be.false;
});

it("returns focus externally when a replacement mode owner is disabled or inert", async () => {
  for (const unavailable of ["disabled", "inert"] as const) {
    const wrapper = await fixture(html`
      <div>
        <button id="model-select-return-${unavailable}">Before picker</button>
        <lr-model-select .catalog=${CATALOG}></lr-model-select>
      </div>
    `);
    const el = wrapper.querySelector("lr-model-select") as LyraModelSelect;
    const outside = wrapper.querySelector<HTMLElement>(
      `#model-select-return-${unavailable}`
    )!;
    outside.focus();
    trigger(el).focus();
    expect(
      (el as unknown as { focusReturnTarget?: HTMLElement })
        .focusReturnTarget === outside,
      `${unavailable} return target is captured before replacement`
    ).to.equal(true);

    el.allowCustom = true;
    if (unavailable === "disabled") el.disabled = true;
    else el.inert = true;
    await el.updateComplete;

    expect(el.ownerDocument.activeElement === outside, unavailable).to.equal(
      true
    );
  }
});

it("focuses the stable form-control owner when a disabled replacement has no external return target", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  trigger(el).focus();
  (el as unknown as { focusReturnTarget?: HTMLElement }).focusReturnTarget =
    undefined;

  el.allowCustom = true;
  el.disabled = true;
  await el.updateComplete;

  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "form-control"
  );
});

it("keeps the active row by id when an open catalog is replaced", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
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
  expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(0);

  el.catalog = [CATALOG[0]!, "replacement"];
  await el.updateComplete;
  let changed = false;
  el.addEventListener("lr-change", () => (changed = true));
  trigger(el).dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    })
  );

  expect(changed).to.be.true;
  expect(el.value).to.equal(CATALOG[0]);
});

it("preserves an open free-text draft while a replacement catalog is refiltered", async () => {
  const el = (await fixture(
    html`<lr-model-select
      allow-custom
      value="mistral"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  inp.value = "fresh";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;

  el.catalog = ["fresh-model", "unrelated"];
  await el.updateComplete;

  expect(input(el).value).to.equal("fresh");
  expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(-1);
  expect([...rows(el)].map((row) => row.textContent?.trim())).to.deep.equal([
    "fresh-model",
  ]);
  expect(el.value, "a catalog refresh must not commit the draft").to.equal(
    "mistral"
  );
});

it("rebases an open free-text query when the controlled value changes", async () => {
  const el = (await fixture(
    html`<lr-model-select
      allow-custom
      value="mistral"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  inp.value = "obsolete draft";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;

  el.value = "qwen2.5-coder";
  await el.updateComplete;

  expect(input(el).value).to.equal("qwen2.5-coder");
  expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(-1);
});

it("does not revive a stale free-text query after an open mode round trip", async () => {
  const el = (await fixture(
    html`<lr-model-select
      allow-custom
      value="mistral"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  inp.value = "obsolete draft";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;

  el.allowCustom = false;
  await el.updateComplete;
  el.allowCustom = true;
  await el.updateComplete;

  expect(input(el).value).to.equal("mistral");
  expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(-1);
});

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

// -- Misc --------------------------------------------------------------

it("renders the provider badge when provider is set", async () => {
  const el = (await fixture(
    html`<lr-model-select
      provider="ollama"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  expect(
    el.shadowRoot!.querySelector('[part="provider-badge"]')!.textContent
  ).to.equal("ollama");
});

it("closes the popup on a pointerdown outside the element", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  el.open = true;
  await el.updateComplete;
  expect(el.open).to.be.true;

  document.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, composed: true })
  );
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it("re-binds positioning after a disconnect+reconnect while open, ending up closed rather than half-open with no listeners", async () => {
  const el = (await fixture(
    html`<lr-model-select open .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  await el.updateComplete;
  const parent = el.parentElement!;
  el.remove();
  parent.appendChild(el);
  await el.updateComplete;
  // `disconnectedCallback()` resets `open` to `false` -- asserting that
  // directly is what actually distinguishes the fix from the pre-fix bug
  // (a stranded, unclosable, unpositioned listbox with no outside-pointerdown
  // listener re-attached).
  expect(el.open).to.be.false;
});

it("does not open when disabled", async () => {
  const el = (await fixture(
    html`<lr-model-select disabled .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  trigger(el).click();
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it("rejects direct open writes while disabled or synchronously fieldset-disabled", async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`
    <fieldset><lr-model-select .catalog=${CATALOG}></lr-model-select></fieldset>
  `);
  const el = fieldset.querySelector("lr-model-select") as LyraModelSelect;
  el.disabled = true;
  el.open = true;
  expect(el.open).to.be.false;
  expect(el.hasAttribute("open")).to.be.false;

  el.disabled = false;
  fieldset.disabled = true;
  el.setAttribute("open", "");
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(el.hasAttribute("open")).to.be.false;
});

// -- Label -----------------------------------------------------------------

it("renders initial slotted label content in the standard form-control frame", async () => {
  const el = (await fixture(html`
    <lr-model-select required .catalog=${CATALOG}>
      <span slot="label">Deployment model</span>
    </lr-model-select>
  `)) as LyraModelSelect;
  const root = el.shadowRoot!;

  expect(root.querySelectorAll('[part="form-control"]').length).to.equal(1);
  expect(
    root.querySelectorAll('[part="form-control-label"] slot[name="label"]')
      .length
  ).to.equal(1);

  const label = root.querySelector<HTMLLabelElement>(
    '[part="form-control-label"]'
  )!;
  const labelSlot = label.querySelector<HTMLSlotElement>('slot[name="label"]')!;
  expect(label.hidden).to.be.false;
  expect(labelSlot.assignedElements().length).to.equal(1);
  expect(labelSlot.assignedElements()[0]?.textContent?.trim()).to.equal(
    "Deployment model"
  );
  expect(label.htmlFor).to.equal(trigger(el).id);
  expect(trigger(el).hasAttribute("aria-label")).to.be.false;
  expect(getComputedStyle(label, "::after").content).to.contain("*");
});

it("updates free-text naming when slotted label content is added and removed", async () => {
  const el = (await fixture(html`
    <lr-model-select
      allow-custom
      placeholder="Choose a model"
    ></lr-model-select>
  `)) as LyraModelSelect;
  const label = el.shadowRoot!.querySelector<HTMLLabelElement>(
    '[part="form-control-label"]'
  )!;
  expect(label.querySelectorAll('slot[name="label"]').length).to.equal(1);
  const labelSlot = label.querySelector<HTMLSlotElement>('slot[name="label"]')!;

  expect(label.hidden).to.be.true;
  expect(input(el).getAttribute("aria-label")).to.equal("Choose a model");

  const added = oneEvent(labelSlot, "slotchange");
  const slotted = document.createElement("span");
  slotted.slot = "label";
  slotted.textContent = "Generation model";
  el.append(slotted);
  await added;
  await el.updateComplete;

  expect(label.hidden).to.be.false;
  expect(label.htmlFor).to.equal(input(el).id);
  expect(input(el).hasAttribute("aria-label")).to.be.false;

  const removed = oneEvent(labelSlot, "slotchange");
  slotted.remove();
  await removed;
  await el.updateComplete;

  expect(label.hidden).to.be.true;
  expect(input(el).getAttribute("aria-label")).to.equal("Choose a model");
});

it("keeps an explicit host aria-label ahead of slotted label content", async () => {
  const el = (await fixture(html`
    <lr-model-select aria-label="Inference model" .catalog=${CATALOG}>
      <span slot="label">Model</span>
    </lr-model-select>
  `)) as LyraModelSelect;

  expect(trigger(el).getAttribute("aria-label")).to.equal("Inference model");
});

it("renders a visible form-control-label element once label is set", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const labelEl = el.shadowRoot!.querySelector(
    '[part="form-control-label"]'
  ) as HTMLLabelElement;
  expect(labelEl.hidden, "hidden by default when label is unset").to.be.true;

  el.label = "Model";
  await el.updateComplete;
  expect(labelEl.hidden).to.be.false;
  expect(labelEl.textContent).to.equal("Model");
  expect(
    labelEl.htmlFor,
    "label should be paired with the trigger via for/id"
  ).to.equal(trigger(el).id);
});

it("renders the visible label in free-text mode too, paired with the combobox input", async () => {
  const el = (await fixture(
    html`<lr-model-select label="Model"></lr-model-select>`
  )) as LyraModelSelect;
  const labelEl = el.shadowRoot!.querySelector(
    '[part="form-control-label"]'
  ) as HTMLLabelElement;
  expect(labelEl.hidden).to.be.false;
  expect(labelEl.textContent).to.equal("Model");
  expect(labelEl.htmlFor).to.equal(input(el).id);
});

it("derives the accessible name from label when set, omitting the redundant aria-label", async () => {
  const el = (await fixture(
    html`<lr-model-select label="Model" .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  expect(
    trigger(el).hasAttribute("aria-label"),
    "aria-label is unnecessary once a visible label exists"
  ).to.be.false;
});

it("prefers an explicit host aria-label over label, same precedence as lr-select", async () => {
  const el = (await fixture(
    html`<lr-model-select
      aria-label="Sort order"
      label="Model"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  expect(trigger(el).getAttribute("aria-label")).to.equal("Sort order");
});

it('preserves the exact aria-label/placeholder/"Model" fallback chain when label is unset', async () => {
  const withAriaLabel = (await fixture(
    html`<lr-model-select
      aria-label="Sort order"
      placeholder="Choose…"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  expect(trigger(withAriaLabel).getAttribute("aria-label")).to.equal(
    "Sort order"
  );

  const withPlaceholder = (await fixture(
    html`<lr-model-select
      placeholder="Choose…"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  expect(trigger(withPlaceholder).getAttribute("aria-label")).to.equal(
    "Choose…"
  );

  const bare = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  expect(trigger(bare).getAttribute("aria-label")).to.equal("Model");
});

it('localizes the "Model" aria-label fallback via this.localize() when .strings overrides model', async () => {
  const el = (await fixture(
    html`<lr-model-select
      .catalog=${CATALOG}
      .strings=${{ model: "Modèle" }}
    ></lr-model-select>`
  )) as LyraModelSelect;
  expect(trigger(el).getAttribute("aria-label")).to.equal("Modèle");
});

it("is accessible with a visible label set", async () => {
  const el = (await fixture(
    html`<lr-model-select label="Model" .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  await expect(el).to.be.accessible();
});

// -- Accessibility -------------------------------------------------------

it("keeps populated open listbox ownership, active descendants, focus, and axe semantics in both modes", async () => {
  for (const allowCustom of [false, true]) {
    const el = (await fixture(html`
      <lr-model-select data-lr-theme-scope
        label="Model"
        ?allow-custom=${allowCustom}
        .catalog=${CATALOG}
        style="--lr-transition-fast: 0s"
      ></lr-model-select>
    `)) as LyraModelSelect;
    const owner = allowCustom ? input(el) : trigger(el);
    owner.focus();
    el.open = true;
    await el.updateComplete;
    owner.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true })
    );
    await el.updateComplete;

    const box = el.shadowRoot!.querySelector('[part="listbox"]') as HTMLElement;
    const activeId = owner.getAttribute("aria-activedescendant");
    const active = activeId
      ? el.shadowRoot!.querySelector(`[id="${activeId}"]`) as HTMLElement | null
      : null;
    expect(owner.getAttribute("role")).to.equal("combobox");
    expect(owner.getAttribute("aria-expanded")).to.equal("true");
    expect(owner.getAttribute("aria-controls")).to.equal(box.id);
    expect(box.getAttribute("role")).to.equal("listbox");
    expect(rows(el).length).to.be.greaterThan(0);
    expect(active?.getAttribute("role")).to.equal("option");
    expect(active?.hasAttribute("data-active")).to.equal(true);
    expect(el.shadowRoot!.activeElement === owner).to.equal(true);
    await expect(el).to.be.accessible();

    owner.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
        composed: true,
      })
    );
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(el.shadowRoot!.activeElement === owner).to.equal(true);
  }
});

it("is accessible (closed dropdown, default and open)", async () => {
  const el = (await fixture(
    html`<lr-model-select
      placeholder="Pick a model"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  await expect(el).to.be.accessible();

  el.open = true;
  await el.updateComplete;
  // `[part='listbox']`'s opacity transition (gated by :host([open])) is still running right after
  // `open` is set and the update settles. Left running, axe's color-contrast check factors in the
  // listbox's current (transitional) opacity, so sampling mid-fade blends its text and background
  // toward each other and reports a false "serious" violation. Finishing it outright matches the
  // idiom overlay.test.ts already uses for this same kind of reveal animation.
  el.shadowRoot!.querySelector('[part="listbox"]')
    ?.getAnimations()
    .forEach((animation) => animation.finish());
  await expect(el).to.be.accessible();
});

it("is accessible (free-text mode, default and open)", async () => {
  const el = (await fixture(
    html`<lr-model-select
      placeholder="Type a model"
      allow-custom
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  await expect(el).to.be.accessible();

  el.open = true;
  await el.updateComplete;
  // See the identical comment in the test above -- `[part='listbox']`'s opacity transition is
  // still running at this point.
  el.shadowRoot!.querySelector('[part="listbox"]')
    ?.getAnimations()
    .forEach((animation) => animation.finish());
  await expect(el).to.be.accessible();
});

it("clamps the actual opened floating listbox through the shared popover viewport token in both modes", async () => {
  const longCatalog = [`model-${"unbroken-identifier-".repeat(20)}`];
  for (const allowCustom of [false, true]) {
    const el = (await fixture(html`
      <lr-model-select data-lr-theme-scope
        ?allow-custom=${allowCustom}
        .catalog=${longCatalog}
        style="--lr-popover-viewport-clamp: 200px; --lr-transition-fast: 0s"
      ></lr-model-select>
    `)) as LyraModelSelect;
    const owner = allowCustom ? input(el) : trigger(el);
    owner.focus();
    el.open = true;
    await el.updateComplete;
    const box = el.shadowRoot!.querySelector('[part="listbox"]') as HTMLElement;
    await waitUntil(
      () => box.style.getPropertyValue("--lr-positioner-available-inline-size") !== "",
      "opened listbox did not receive live positioner geometry"
    );
    expect(box.getBoundingClientRect().width).to.be.at.most(200.5);
  }
});

it("renders the combobox-input's placeholder in the live quiet-text token color", async () => {
  const el = (await fixture(html`
    <lr-model-select
      style="--lr-color-text-quiet: rgb(12, 34, 56)"
    ></lr-model-select>
  `)) as LyraModelSelect;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;

  expect(getComputedStyle(input, "::placeholder").color).to.equal(
    "rgb(12, 34, 56)"
  );
});

// -- Hover states (mouse-modality parity with the focus ring) --------------

it("renders the closed-dropdown trigger hover treatment", async () => {
  const el = await fixture<LyraModelSelect>(html`
    <lr-model-select
      style="--lr-color-brand-quiet: rgb(1, 2, 3)"
      .catalog=${CATALOG}
    ></lr-model-select>
  `);
  const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
  trigger.scrollIntoView({ block: "center" });
  const rect = trigger.getBoundingClientRect();
  try {
    await sendMouse({
      type: "move",
      position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
    });
    await waitUntil(
      () => getComputedStyle(trigger).backgroundColor === "rgb(1, 2, 3)",
      "the model-select trigger hover background never appeared",
    );
  } finally {
    await resetMouse();
  }
});

// -- Host click() forwarding -------------------------------------------

it("forwards a host-level .click() to the internal trigger button (closed-dropdown mode)", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  expect(el.open).to.be.false;
  el.click();
  await el.updateComplete;
  expect(
    el.open,
    "a host-level click() must actually open the picker, not be a no-op"
  ).to.be.true;
});

it("forwards a host-level .click() to the internal combobox input (free-text mode)", async () => {
  const el = (await fixture(
    html`<lr-model-select></lr-model-select>`
  )) as LyraModelSelect;
  let relayedClicks = 0;
  el.addEventListener("click", () => (relayedClicks += 1));
  expect(el.open).to.be.false;
  el.click();
  await el.updateComplete;
  expect(
    el.open,
    "clicking the free-text input focuses it, which opens the suggestion popup"
  ).to.be.true;
  expect(
    relayedClicks,
    "model-select retains its inner click relay before focusing"
  ).to.equal(1);
});

it("host .click() is a no-op while disabled, matching native disabled-control semantics", async () => {
  const el = (await fixture(
    html`<lr-model-select disabled .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  el.click();
  await el.updateComplete;
  expect(el.open).to.be.false;
});

// -- Pointer handling in both modes -----------------------------------------

it("mousedown on the combobox shell focuses the input instead of letting the shell take selection", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG} allow-custom></lr-model-select>`
  )) as LyraModelSelect;
  const shell = el.shadowRoot!.querySelector(
    '[part="combobox"]'
  ) as HTMLElement;
  const event = new MouseEvent("mousedown", {
    bubbles: true,
    cancelable: true,
  });
  shell.dispatchEvent(event);
  await el.updateComplete;
  expect(event.defaultPrevented).to.be.true;
  expect(
    el.shadowRoot!.activeElement ===
      el.shadowRoot!.querySelector('[part="combobox-input"]')
  ).to.equal(true);
});

it("preserves the native caret-placement default for a trusted mousedown on the editable input", async () => {
  const el = (await fixture(
    html`<lr-model-select
      .catalog=${CATALOG}
      allow-custom
      value="abcdefghij"
    ></lr-model-select>`
  )) as LyraModelSelect;
  const nativeInput = input(el);
  nativeInput.focus();
  nativeInput.setSelectionRange(0, nativeInput.value.length);
  let trustedMouseDown: MouseEvent | undefined;
  nativeInput.addEventListener("mousedown", (event) => {
    if (event.isTrusted) trustedMouseDown = event;
  });

  const rect = nativeInput.getBoundingClientRect();
  await sendMouse({
    type: "click",
    position: [
      Math.round(rect.right - 4),
      Math.round(rect.top + rect.height / 2),
    ],
  });

  expect(trustedMouseDown?.defaultPrevented).to.equal(false);
  expect(nativeInput.selectionStart).to.equal(nativeInput.selectionEnd);
});

it("mousedown on the combobox shell is inert while disabled", async () => {
  const el = (await fixture(
    html`<lr-model-select
      .catalog=${CATALOG}
      allow-custom
      disabled
    ></lr-model-select>`
  )) as LyraModelSelect;
  const shell = el.shadowRoot!.querySelector(
    '[part="combobox"]'
  ) as HTMLElement;
  const event = new MouseEvent("mousedown", {
    bubbles: true,
    cancelable: true,
  });
  shell.dispatchEvent(event);
  await el.updateComplete;
  expect(event.defaultPrevented).to.be.false;
});

it("prevents mousedown on a listbox option but not on listbox chrome", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  el.open = true;
  await el.updateComplete;
  const onOption = new MouseEvent("mousedown", {
    bubbles: true,
    cancelable: true,
  });
  el.shadowRoot!.querySelector('[part="option"]')!.dispatchEvent(onOption);
  expect(onOption.defaultPrevented).to.be.true;

  const onChrome = new MouseEvent("mousedown", {
    bubbles: true,
    cancelable: true,
  });
  el.shadowRoot!.querySelector('[part="listbox"]')!.dispatchEvent(onChrome);
  expect(onChrome.defaultPrevented).to.be.false;
});

it("forwards focus and blur to the semantic control in both rendering modes", async () => {
  const closed = (await fixture(html`
    <lr-model-select
      label="Model"
      .catalog=${CATALOG}
      value="mistral"
    ></lr-model-select>
  `)) as LyraModelSelect;
  const free = (await fixture(html`
    <lr-model-select
      allow-custom
      label="Model"
      .catalog=${CATALOG}
      value="mistral"
    ></lr-model-select>
  `)) as LyraModelSelect;
  await Promise.all([closed.updateComplete, free.updateComplete]);

  closed.focus();
  expect(trigger(closed).getAttribute("role")).to.equal("combobox");
  expect(closed.shadowRoot!.activeElement === trigger(closed)).to.equal(true);
  closed.blur();
  expect(closed.shadowRoot!.activeElement === null).to.equal(true);

  free.focus();
  expect(input(free).getAttribute("role")).to.equal("combobox");
  expect(free.shadowRoot!.activeElement === input(free)).to.equal(true);
  free.blur();
  expect(free.shadowRoot!.activeElement === null).to.equal(true);

  const disabled = (await fixture(html`
    <lr-model-select
      label="Model"
      disabled
      .catalog=${CATALOG}
    ></lr-model-select>
  `)) as LyraModelSelect;
  await disabled.updateComplete;
  disabled.focus();
  expect(disabled.shadowRoot!.activeElement === null).to.equal(true);
  disabled.blur();
  expect(disabled.shadowRoot!.activeElement === null).to.equal(true);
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
    getComputedStyle(label, "::after").content.replace(/["']/g, "")
  ).to.equal("");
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

it("paints the selected and keyboard-active options with the system highlight under forced colors", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG} value="llama3.1"></lr-model-select>`
  )) as LyraModelSelect;
  const btn = trigger(el);
  for (let step = 0; step < 3; step++) {
    btn.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    await el.updateComplete;
  }
  const options = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]')];
  const selected = options.find((option) => option.getAttribute("aria-selected") === "true");
  const active = options.find((option) => option.hasAttribute("data-active"));
  expect([Boolean(selected), Boolean(active), selected === active]).to.deep.equal([true, true, false]);
  await setForcedColors("active");
  const probe = document.createElement("span");
  probe.style.backgroundColor = "Highlight";
  el.parentElement!.append(probe);
  try {
    if (!matchMedia("(forced-colors: active)").matches) return;
    const highlight = getComputedStyle(probe).backgroundColor;
    await waitUntil(
      () =>
        getComputedStyle(selected!).backgroundColor === highlight &&
        getComputedStyle(active!).backgroundColor === highlight,
      'selected and active options never settled to Highlight'
    );
    expect([getComputedStyle(selected!).backgroundColor, getComputedStyle(active!).backgroundColor])
      .to.deep.equal([highlight, highlight]);
  } finally {
    probe.remove();
    await setForcedColors("none");
  }
});

customElements.define('test-model-select-disabled-probe', DisabledProbe);

for (const custom of [false, true]) {
  const mode = custom ? 'free-text' : 'closed';
  const controlOf = (el: LyraModelSelect): HTMLElement => (custom ? input(el) : trigger(el));

  it(`hides a custom error while the touched ${mode} picker is barred and shows it again after`, async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset><lr-model-select ?allow-custom=${custom} .catalog=${CATALOG}></lr-model-select></fieldset>
    `);
    const el = fieldset.querySelector<LyraModelSelect>('lr-model-select')!;
    await el.updateComplete;
    el.reportValidity();
    el.setCustomValidity('Rejected');
    await el.updateComplete;
    const shown = (): string[] => [String(el.hasAttribute('data-invalid')), controlOf(el).getAttribute('aria-invalid')!];
    expect(shown()).to.deep.equal(['true', 'true']);
    const bars: Record<string, (on: boolean) => void> = {
      disabled: (on) => { el.disabled = on; },
      fieldset: (on) => { fieldset.disabled = on; },
      readonly: (on) => { el.readonly = on; },
    };
    for (const [name, bar] of Object.entries(bars)) {
      bar(true);
      await el.updateComplete;
      expect(shown(), `${name} on`).to.deep.equal(['false', 'false']);
      bar(false);
      await el.updateComplete;
      expect(shown(), `${name} off`).to.deep.equal(['true', 'true']);
    }
  });

  it(`ignores interaction with the ${mode} picker before it hears that its fieldset is disabled`, async () => {
    // The probe's own callback runs first, while the picker already matches `:disabled`.
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset><test-model-select-disabled-probe></test-model-select-disabled-probe
        ><lr-model-select required ?allow-custom=${custom} .catalog=${CATALOG}></lr-model-select></fieldset>
    `);
    const el = fieldset.querySelector<LyraModelSelect>('lr-model-select')!;
    const probe = fieldset.querySelector<DisabledProbe>('test-model-select-disabled-probe')!;
    await el.updateComplete;
    const disableWhile = (action: () => void): void => {
      let early = false;
      probe.onDisabled = () => {
        early = el.matches(':disabled') && !el.effectiveDisabled;
        action();
      };
      fieldset.disabled = true;
      probe.onDisabled = undefined;
      expect(early, 'the probe ran inside the window under test').to.equal(true);
    };

    let state: boolean[] = [];
    disableWhile(() => {
      el.focus();
      state = [el.shadowRoot!.activeElement !== null];
      el.click();
      state.push(el.open, el.shadowRoot!.activeElement !== null);
      controlOf(el).click();
      state.push(el.open);
    });
    expect(state).to.deep.equal([false, false, false, false]);

    fieldset.disabled = false;
    await el.updateComplete;
    el.focus();
    expect(el.shadowRoot!.activeElement === controlOf(el)).to.equal(true);
    disableWhile(() => controlOf(el).blur());
    await el.updateComplete;
    fieldset.disabled = false;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);
    expect(controlOf(el).getAttribute('aria-invalid')).to.equal('false');

    // An ordinary blur still reveals the missing value.
    el.focus();
    el.blur();
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(true);
  });
}
