import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { LYRA_DEFAULT_STRINGS } from '../../../internal/localization.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-model-select.js';
import type { LyraModelSelect } from '../../lr-model-select.js';
import { CATALOG, OBJECT_CATALOG, trigger, input, rows, DisabledProbe, rejectScheduledUpdateWarnings } from '../../../../test/model-select-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());
rejectScheduledUpdateWarnings();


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

describe('provider change popup dismissal and catalog overflow metadata', () => {
  it('closes an open popup when provider changes and emits lr-hide', async () => {
    const el = await fixture<LyraModelSelect>(html`
      <lr-model-select provider="openai" .catalog=${CATALOG}></lr-model-select>
    `);
    el.open = true;
    await el.updateComplete;
    expect(el.open).to.equal(true);

    const hidePromise = oneEvent(el, 'lr-hide');
    el.provider = 'anthropic';
    const hideEvent = await hidePromise;
    await el.updateComplete;
    expect(hideEvent.cancelable).to.equal(true);
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="provider-badge"]')?.textContent).to.equal('anthropic');
  });

  it('keeps popup open when provider and open=true are set together from closed state', async () => {
    const el = await fixture<LyraModelSelect>(html`
      <lr-model-select provider="openai" .catalog=${CATALOG}></lr-model-select>
    `);
    expect(el.open).to.equal(false);

    el.provider = 'anthropic';
    el.open = true;
    await el.updateComplete;
    expect(el.open).to.equal(true);
  });

  it('exposes catalog overflow metadata when catalog exceeds 1,024 entries and stays untruncated otherwise', async () => {
    const el = await fixture<LyraModelSelect>(html`<lr-model-select></lr-model-select>`);
    expect(el.modelsTruncated).to.equal(false);
    expect(el.catalogTotalCount).to.equal(0);
    expect(el.catalogRetainedCount).to.equal(0);

    el.catalog = CATALOG;
    await el.updateComplete;
    expect(el.modelsTruncated).to.equal(false);
    expect(el.catalogTotalCount).to.equal(CATALOG.length);
    expect(el.catalogRetainedCount).to.equal(CATALOG.length);

    const oversized = Array.from({ length: 1200 }, (_, i) => `model-${i}`);
    const warnings = await captureDevWarnings(async () => {
      el.catalog = oversized;
      await el.updateComplete;
    });
    expect(warnings.some((message) => message.includes('1024 of 1200'))).to.equal(true);
    expect(el.modelsTruncated).to.equal(true);
    expect(el.catalogTotalCount).to.equal(1200);
    expect(el.catalogRetainedCount).to.equal(1024);
    expect(el.shadowRoot!.querySelector('[part="limit"]') != null).to.equal(true);

    el.catalog = CATALOG;
    await el.updateComplete;
    expect(el.modelsTruncated).to.equal(false);
    expect(el.catalogTotalCount).to.equal(CATALOG.length);
    expect(el.catalogRetainedCount).to.equal(CATALOG.length);
  });

  it('announces search match counts with effectiveLocale grouping and preserved pluralCount', async () => {
    const deFmt = new Intl.NumberFormat('de-DE');
    const catalog = Array.from({ length: 1_020 }, (_, index) => ({
      id: `model-${index}`,
      label: index === 0 ? 'model-unique' : `model-${index}`,
    }));
    const el = await fixture<LyraModelSelect>(html`
      <lr-model-select
        lang="de-DE"
        searchable
        open
        .catalog=${catalog}
        .strings=${{
          ...LYRA_DEFAULT_STRINGS,
          viewerSearchMatchCount: { one: 'one:{count}', other: 'other:{count}' },
        }}
      ></lr-model-select>
    `);
    await el.updateComplete;
    const search = input(el);
    search.value = 'model-';
    search.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(sinkTexts().at(-1)).to.equal(`other:${deFmt.format(1_020)}`);

    search.value = 'model-unique';
    search.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(sinkTexts().at(-1)).to.equal(`one:${deFmt.format(1)}`);
  });
});

it('submits its form on Enter in the closed free-text field', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-model-select allow-custom name="pick" value="alloy" .catalog=${CATALOG}></lr-model-select></form>`);
  const el = form.querySelector<LyraModelSelect>('lr-model-select')!;
  await el.updateComplete;
  let submits = 0;
  form.addEventListener('submit', (event) => { event.preventDefault(); submits += 1; });
  const press = () => input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
  press();
  // The field waits for the end of the event, which a listener may still cancel.
  await waitUntil(() => submits === 1, 'the form is submitted');
  el.open = true;
  await el.updateComplete;
  press();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(submits, 'an open list takes the key').to.equal(1);
});

it('has no aria-activedescendant while nothing is highlighted, closed or open', async () => {
  const list = await fixture<LyraModelSelect>(html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`);
  const free = await fixture<LyraModelSelect>(html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`);
  const active = () => [trigger(list), input(free)].map((control) => control.getAttribute('aria-activedescendant'));
  expect(active(), 'closed').to.deep.equal([null, null]);
  free.value = 'none of them';
  free.open = true;
  await free.updateComplete;
  expect(active(), 'open').to.deep.equal([null, null]);
});
