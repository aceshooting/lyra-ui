import { fixture, expect, oneEvent, html, aTimeout, waitUntil } from '@open-wc/testing';
import '../../lr-combobox.js';
import '../../lr-option.js';
import '../../lr-input.js';
import '../../lr-select.js';
import '../../lr-button.js';
import '../../lr-token-input.js';
import '../../lr-color-picker.js';
import '../../lr-segmented.js';
import type { ComboboxSourceRow, LyraCombobox } from '../../lr-combobox.js';
import type { LyraOption } from '../../lr-option.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { RESET_OPTION_SELECTED_FROM_OWNER, SET_OPTION_SELECTED_FROM_OWNER } from '../../../internal/option-selection.js';
import { __setAnchoredOverlayRuntimeLoaderForTesting, type AnchoredOverlayRuntime } from '../../../internal/anchored-overlay-runtime.js';
import '../../../translations/ar/forms.js';
import '../../../translations/ar/shared.js';
import { rearmDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { requiredItem, basic, typeQuery } from '../../../../test/combobox-fixtures.js';

beforeEach(() => rearmDevWarnings('lr-combobox-source-rejected'));

it('resizes ordinary and grouped popup options with the live combobox size', async () => {
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox open>
      <lr-option value="apple">Apple</lr-option>
      <lr-option value="lemon" group="Citrus">Lemon</lr-option>
    </lr-combobox>
  `);
  const rows = () => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]')];
  await waitUntil(() => rows().length === 2);
  expect(rows()[1]!.parentElement?.getAttribute('role')).to.equal('group');
  const heights = () => rows().map(row => row.getBoundingClientRect().height);
  const medium = heights();
  for (const size of ['small', 'large', 'medium'] as const) {
    el.size = size;
    await el.updateComplete;
    const resized = heights();
    expect(resized[0]).to.equal(resized[1]);
    if (size === 'small') {
      expect(resized[0]).to.be.at.least(24);
      expect(resized[0]).to.be.lessThan(medium[0]!);
    } else if (size === 'large') expect(resized[0]).to.be.greaterThan(medium[0]!);
    else expect(resized).to.deep.equal(medium);
  }
});

function positionedRuntime(onPlace?: () => void): AnchoredOverlayRuntime {
  return {
    place: (_anchor, _popup, options = {}) => {
      onPlace?.();
      queueMicrotask(() => options.onPlaced?.({ placement: options.placement ?? 'bottom-start' }));
      return () => undefined;
    },
  } as AnchoredOverlayRuntime;
}

it('keeps the first-open listbox hidden and defers after-show until positioning is ready', async () => {
  let resolveRuntime!: (runtime: AnchoredOverlayRuntime) => void;
  const pendingRuntime = new Promise<AnchoredOverlayRuntime>((resolve) => {
    resolveRuntime = resolve;
  });
  __setAnchoredOverlayRuntimeLoaderForTesting(() => pendingRuntime);
  try {
    const el = await fixture<LyraCombobox>(basic());
    el.style.setProperty('--show-duration', '0ms');
    let afterShow = false;
    el.addEventListener('lr-after-show', () => {
      afterShow = true;
    });
    const shown = el.show();
    await el.updateComplete;
    const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

    expect(getComputedStyle(listbox).visibility).to.equal('hidden');
    expect(afterShow).to.equal(false);
    resolveRuntime(positionedRuntime());
    await shown;

    expect(getComputedStyle(listbox).visibility).to.equal('visible');
    expect(afterShow).to.equal(true);
  } finally {
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  }
});

for (const [failure, load] of [
  ['a positioning runtime failure', () => Promise.reject(new Error('positioning unavailable'))],
  ['a failed placement', () => Promise.resolve({
    place: (_anchor, _popup, options = {}) => {
      queueMicrotask(() => options.onFailed?.());
      return () => undefined;
    },
  } as AnchoredOverlayRuntime)],
] as [string, () => Promise<AnchoredOverlayRuntime>][]) it(`closes after ${failure} even when ordinary hide is vetoed`, async () => {
  __setAnchoredOverlayRuntimeLoaderForTesting(load);
  try {
    const el = await fixture<LyraCombobox>(basic());
    el.style.setProperty('--show-duration', '0ms');
    el.style.setProperty('--hide-duration', '0ms');
    const cancelable: boolean[] = [];
    const vetoHide = (event: Event) => {
      cancelable.push(event.cancelable);
      event.preventDefault();
    };
    el.addEventListener('lr-hide', vetoHide);
    const afterHide = oneEvent(el, 'lr-after-hide');
    const shown = el.show();
    await Promise.all([shown, afterHide]);
    expect(cancelable).to.deep.equal([false]);
    expect(el.open, 'a failed positioning runtime cannot leave the listbox open').to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!.hidden).to.equal(true);

    __setAnchoredOverlayRuntimeLoaderForTesting(() => Promise.resolve(positionedRuntime()));
    await el.show();
    await el.hide();
    expect(cancelable).to.deep.equal([false, true]);
    expect(el.open, 'ordinary dismissal remains vetoable after recovery').to.equal(true);
    el.removeEventListener('lr-hide', vetoHide);
    await el.hide();
  } finally {
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  }
});

it('invalidates a deferred listbox generation when disconnected before the runtime loads', async () => {
  let resolveRuntime!: (runtime: AnchoredOverlayRuntime) => void;
  const pendingRuntime = new Promise<AnchoredOverlayRuntime>((resolve) => {
    resolveRuntime = resolve;
  });
  let placeCalls = 0;
  __setAnchoredOverlayRuntimeLoaderForTesting(() => pendingRuntime);
  try {
    const el = await fixture<LyraCombobox>(basic());
    void el.show();
    await el.updateComplete;
    el.remove();
    resolveRuntime(positionedRuntime(() => placeCalls++));
    await Promise.resolve();
    await Promise.resolve();

    expect(placeCalls).to.equal(0);
  } finally {
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  }
});

it("collects an option constructed by a same-origin foreign custom-element realm", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameWindow = frame.contentWindow;
  const frameDocument = frame.contentDocument;
  if (!frameWindow || !frameDocument) {
    frame.remove();
    throw new Error("The iframe realm was unavailable.");
  }

  class ForeignOption extends frameWindow.HTMLElement {
    value = "foreign";
    label = "Foreign option";
    selected = true;
    defaultSelected = false;

    [SET_OPTION_SELECTED_FROM_OWNER](selected: boolean): void {
      this.selected = selected;
    }

    [RESET_OPTION_SELECTED_FROM_OWNER](selected: boolean): void {
      this.selected = selected;
    }
  }

  frameWindow.customElements.define("lr-option", ForeignOption);
  const foreign = frameDocument.createElement("lr-option");
  const el = await fixture<LyraCombobox>(html`<lr-combobox></lr-combobox>`);
  try {
    const LocalOption = customElements.get("lr-option")!;
    expect(
      foreign instanceof LocalOption,
      "the fixture must not satisfy the ambient class guard"
    ).to.equal(false);
    el.append(document.adoptNode(foreign));
    await aTimeout(0);
    await el.updateComplete;

    expect(el.value).to.equal("foreign");
  } finally {
    frame.remove();
  }
});

it("exposes exactly one composed InputEvent when the user types", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const inputEvents: Event[] = [];
  let changeCount = 0;
  el.addEventListener("input", (event) => inputEvents.push(event));
  el.addEventListener("change", () => changeCount++);

  await typeQuery(el, "ban");

  expect(inputEvents.length).to.equal(1);
  const inputEvent = requiredItem(inputEvents, 0, 'input event');
  if (!(inputEvent instanceof InputEvent)) throw new Error('The relayed input was not an InputEvent.');
  expect(inputEvent.constructor.name).to.equal("InputEvent");
  expect(inputEvent.bubbles).to.be.true;
  expect(inputEvent.composed).to.be.true;
  expect(inputEvent.cancelable).to.be.false;
  expect((inputEvent.target as Element).localName).to.equal("lr-combobox");
  expect(inputEvent.data).to.equal("ban");
  expect(inputEvent.inputType).to.equal("insertText");
  expect(inputEvent.isComposing).to.be.false;
  expect(changeCount).to.equal(0);
});

it("emits one native input/change pair, in order, when a row changes the selection", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.open = true;
  await el.updateComplete;
  const events: Event[] = [];
  el.addEventListener("input", (event) => events.push(event));
  el.addEventListener("change", (event) => events.push(event));

  (
    el.shadowRoot!.querySelectorAll('[part="option"]')[1] as HTMLElement
  ).click();

  expect(events.map((event) => event.type)).to.deep.equal(["input", "change"]);
  expect(events.map((event) => event.constructor.name)).to.deep.equal([
    "Event",
    "Event",
  ]);
  expect(events.every((event) => event.bubbles && event.composed)).to.be.true;
  expect(events.every((event) => !event.cancelable)).to.be.true;
});

it("emits one native input/change pair for keyboard selection", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.focus();
  el.open = true;
  await el.updateComplete;
  const events: Event[] = [];
  el.addEventListener("input", (event) => events.push(event));
  el.addEventListener("change", (event) => events.push(event));

  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
  );
  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
  );

  expect(events.map((event) => event.type)).to.deep.equal(["input", "change"]);
  expect(events.map((event) => event.constructor.name)).to.deep.equal([
    "Event",
    "Event",
  ]);
});

it("emits one native input/change pair for both adding and toggling off a multiple value", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.multiple = true;
  el.open = true;
  await el.updateComplete;
  const events: Event[] = [];
  el.addEventListener("input", (event) => events.push(event));
  el.addEventListener("change", (event) => events.push(event));

  (
    el.shadowRoot!.querySelectorAll('[part="option"]')[0] as HTMLElement
  ).click();
  expect(events.map((event) => event.type)).to.deep.equal(["input", "change"]);
  expect(events.map((event) => event.constructor.name)).to.deep.equal([
    "Event",
    "Event",
  ]);

  events.length = 0;
  await el.updateComplete;
  (
    el.shadowRoot!.querySelectorAll('[part="option"]')[0] as HTMLElement
  ).click();
  expect(events.map((event) => event.type)).to.deep.equal(["input", "change"]);
  expect(events.map((event) => event.constructor.name)).to.deep.equal([
    "Event",
    "Event",
  ]);
});

it("emits the same native input/change pair when a selected tag is removed", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.multiple = true;
  el.value = ["a", "b"];
  await el.updateComplete;
  const events: Event[] = [];
  el.addEventListener("input", (event) => events.push(event));
  el.addEventListener("change", (event) => events.push(event));

  (
    el.shadowRoot!.querySelector(
      '[part~="tag__remove-button"]'
    ) as HTMLButtonElement
  ).click();

  expect(events.map((event) => event.type)).to.deep.equal(["input", "change"]);
  expect(events.map((event) => event.constructor.name)).to.deep.equal([
    "Event",
    "Event",
  ]);
  expect(events.every((event) => !event.cancelable)).to.be.true;
});

it("removes only the clicked occurrence of a duplicate-valued tag, not every occurrence", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.multiple = true;
  el.value = ["a", "a", "b"];
  await el.updateComplete;

  const removeButtons = [
    ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
      '[part~="tag__remove-button"]'
    ),
  ];
  expect(removeButtons.length).to.equal(3);
  removeButtons[0]!.click();
  await el.updateComplete;

  expect(el.value).to.deep.equal(["a", "b"]);
});

it("Backspace on an empty query removes only the last occurrence of a duplicate-valued tag", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.multiple = true;
  el.value = ["a", "b", "a"];
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, composed: true })
  );
  await el.updateComplete;

  expect(el.value).to.deep.equal(["a", "b"]);
});

it("emits the native input/change pair when Backspace removes the last tag", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.multiple = true;
  el.value = ["a"];
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  const events: Event[] = [];
  el.addEventListener("input", (event) => events.push(event));
  el.addEventListener("change", (event) => events.push(event));

  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Backspace", bubbles: true })
  );

  expect(el.value).to.deep.equal([]);
  expect(events.map((event) => event.type)).to.deep.equal(["input", "change"]);
});

it("emits one input/change pair and one lr-clear event when cleared", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.withClear = true;
  el.value = "a";
  await el.updateComplete;
  const events: Event[] = [];
  el.addEventListener("input", (event) => events.push(event));
  el.addEventListener("change", (event) => events.push(event));
  el.addEventListener("lr-clear", (event) => events.push(event));

  (
    el.shadowRoot!.querySelector('[part="clear-button"]') as HTMLButtonElement
  ).click();

  expect(events.map((event) => event.type)).to.deep.equal([
    "input",
    "change",
    "lr-clear",
  ]);
  expect(
    events.slice(0, 2).map((event) => event.constructor.name)
  ).to.deep.equal(["Event", "Event"]);
  expect(events.slice(0, 2).every((event) => !event.cancelable)).to.be.true;
});

it("does not emit input/change for programmatic values or re-picking the current single value", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  let eventCount = 0;
  el.addEventListener("input", () => eventCount++);
  el.addEventListener("change", () => eventCount++);

  el.value = "a";
  await el.updateComplete;
  el.open = true;
  await el.updateComplete;
  (
    el.shadowRoot!.querySelectorAll('[part="option"]')[0] as HTMLElement
  ).click();

  expect(eventCount).to.equal(0);
});

it("keeps a programmatic value write silent on lr-change too, not just input/change", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  let count = 0;
  for (const type of ["input", "change", "lr-change"]) {
    el.addEventListener(type, () => count++);
  }
  el.value = "a";
  await el.updateComplete;
  el.multiple = true;
  el.value = ["a", "b"];
  await el.updateComplete;
  expect(count).to.equal(0);
});

it("keeps programmatic multiple-value writes silent", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.multiple = true;
  let eventCount = 0;
  el.addEventListener("input", () => eventCount++);
  el.addEventListener("change", () => eventCount++);

  el.value = ["a", "b"];
  await el.updateComplete;

  expect(eventCount).to.equal(0);
});

it("filters options and emits change on select (single)", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.open = true;
  await el.updateComplete;

  await typeQuery(el, "ban");
  const rows = el.shadowRoot!.querySelectorAll('[part="option"]');
  expect(rows.length).to.equal(1);

  setTimeout(() => (rows[0] as HTMLElement).click());
  await oneEvent(el, "change");
  expect(el.value).to.equal("b");
});

it("supports multiple selection with tags and array value", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.multiple = true;
  el.open = true;
  await el.updateComplete;

  const rows = () => el.shadowRoot!.querySelectorAll('[part="option"]');
  (rows()[0] as HTMLElement).click();
  await el.updateComplete;
  (rows()[2] as HTMLElement).click();
  await el.updateComplete;

  expect(el.value).to.deep.equal(["a", "c"]);
  expect(el.shadowRoot!.querySelectorAll('[part="tag"]').length).to.equal(2);
});

it("removes a value via its tag button", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.multiple = true;
  el.value = ["a", "b"];
  await el.updateComplete;

  const removeBtn = el.shadowRoot!.querySelector(
    '[part~="tag__remove-button"]'
  ) as HTMLButtonElement;
  removeBtn.click();
  await el.updateComplete;
  expect(el.value).to.deep.equal(["b"]);
});

it('moves from the last focused tag removal button to the editing field', async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.multiple = true;
  el.value = ['a'];
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="tag__remove-button"]')!;
  await focusByKeyboard(button);
  button.click();
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('combobox-input');
});

it("clears the value with the clear button", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.withClear = true;
  el.value = "a";
  await el.updateComplete;

  const clear = el.shadowRoot!.querySelector(
    '[part="clear-button"]'
  ) as HTMLButtonElement;
  setTimeout(() => clear.click());
  await oneEvent(el, "lr-clear");
  expect(el.value).to.equal("");
});

it("opens the listbox on ArrowUp when closed, same as ArrowDown", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  expect(el.open).to.be.false;

  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })
  );
  await el.updateComplete;
  expect(el.open).to.be.true;
});

it("selects with keyboard (ArrowDown + Enter)", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.focus();
  el.open = true;
  await el.updateComplete;

  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
  );
  await el.updateComplete;
  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
  );
  await el.updateComplete;
  setTimeout(() =>
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    )
  );
  await oneEvent(el, "change");
  expect(el.value).to.equal("b");
});

it("forwards selection editing methods to the native input and handles an empty name", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.value = "Apple";
  input.setSelectionRange(1, 3);

  el.selectionStart = 0;
  el.selectionEnd = 2;
  el.selectionDirection = "backward";
  expect(el.selectionStart).to.equal(0);
  expect(el.selectionEnd).to.equal(2);
  expect(el.selectionDirection).to.equal("backward");

  el.setRangeText("X");
  expect(input.value).to.equal("Xple");
  expect((el as unknown as { query: string }).query).to.equal("Xple");

  el.name = "fruit";
  expect(el.getAttribute("name")).to.equal("fruit");
  el.name = "";
  expect(el.hasAttribute("name")).to.be.false;

  el.name = "fruit";
  el.name = null as unknown as string;
  expect(el.name).to.equal("");
  expect(el.hasAttribute("name")).to.be.false;
});

it("keeps the native editing facade safe before the internal input exists", () => {
  const el = document.createElement("lr-combobox") as LyraCombobox;

  expect(el.input === null).to.be.true;
  expect(el.selectionStart).to.equal(null);
  expect(el.selectionEnd).to.equal(null);
  expect(el.selectionDirection).to.equal(null);
  expect(() => {
    el.selectionStart = 0;
    el.selectionEnd = 0;
    el.selectionDirection = "forward";
    el.setSelectionRange(0, 0);
    el.setRangeText("ignored");
  }).to.not.throw();
});

it("resolves selectedRows from local rows and uncached async rows", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.value = "a";
  const state = el as unknown as {
    catalog: { selectedRowsByValue: Map<string, unknown> };
    asyncRows: Array<{ value: string; label: string }>;
  };
  state.catalog.selectedRowsByValue.clear();
  expect(el.selectedRows[0]?.value).to.equal("a");

  el.value = "remote";
  state.catalog.selectedRowsByValue.clear();
  state.asyncRows = [{ value: "remote", label: "Remote" }];
  expect(el.selectedRows[0]?.label).to.equal("Remote");
});

it('carries a light-DOM option\'s opaque data payload by reference through selectedRows', async () => {
  const payload = { record: 'b' };
  const el = (await fixture(basic())) as LyraCombobox;
  const option = el.querySelectorAll('lr-option')[1] as LyraOption;
  option.data = payload;
  el.value = 'b';
  await el.updateComplete;

  expect(el.selectedRows[0]?.data).to.equal(payload);
});

it('leaves selectedRows[].data undefined for an option with no data set', async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.value = 'a';
  await el.updateComplete;

  expect(el.selectedRows[0]?.data).to.equal(undefined);
});

it('surfaces each newly committed row\'s data by reference in the change/input event details', async () => {
  const payload = { record: 'b' };
  const el = (await fixture(basic())) as LyraCombobox;
  const option = el.querySelectorAll('lr-option')[1] as LyraOption;
  option.data = payload;
  el.open = true;
  await el.updateComplete;

  const seen: unknown[] = [];
  for (const type of ['lr-input', 'lr-change']) {
    el.addEventListener(type, (e) => seen.push((e as CustomEvent<{ data: unknown[] }>).detail.data));
  }
  (el.shadowRoot!.querySelectorAll('[part="option"]')[1] as HTMLElement).click();
  await el.updateComplete;

  expect(seen.length).to.equal(2);
  for (const data of seen) {
    expect((data as unknown[])[0]).to.equal(payload);
  }
});

it('keeps selectedRows-derived event data index-aligned with value when a stale committed value has no live option/row', async () => {
  const payload = { record: 'b' };
  const el = (await fixture(basic())) as LyraCombobox;
  const option = el.querySelectorAll('lr-option')[1] as LyraOption;
  option.data = payload;
  el.multiple = true;
  // A stale committed value that currently matches no live option -- see `isUnknownValue()`.
  el.value = ['stale'];
  await el.updateComplete;
  el.open = true;
  await el.updateComplete;

  const seen: unknown[][] = [];
  for (const type of ['lr-input', 'lr-change']) {
    el.addEventListener(type, (e) => seen.push((e as CustomEvent<{ data: unknown[] }>).detail.data));
  }
  (el.shadowRoot!.querySelectorAll('[part="option"]')[1] as HTMLElement).click();
  await el.updateComplete;

  expect(el.value).to.deep.equal(['stale', 'b']);
  // `data` stays the same length as `value`: the stale value's own slot is `undefined`, never
  // dropped, so `b`'s payload lands at index 1 -- not shifted into index 0.
  expect(seen.length).to.equal(2);
  for (const data of seen) {
    expect(data.length).to.equal(2);
    expect(data[0]).to.equal(undefined);
    expect(data[1]).to.equal(payload);
  }
});

it('maps writable selectedRows onto current local values without user-change events', async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.multiple = true;
  el.value = ['a', 'b'];
  await el.updateComplete;
  const rows = el.selectedRows;
  el.value = [];
  const events: string[] = [];
  for (const type of ['input', 'change', 'lr-input', 'lr-change']) {
    el.addEventListener(type, () => events.push(type));
  }

  el.selectedRows = [
    rows[1]!,
    { value: 'detached', label: 'Detached' },
    rows[0]!,
    rows[1]!,
  ];
  await el.updateComplete;

  expect(el.value).to.deep.equal(['b', 'a']);
  expect(el.selectedRows.map((row) => row.value)).to.deep.equal(['b', 'a']);
  expect(events, 'controlled structured selection stays silent').to.deep.equal([]);

  el.multiple = false;
  el.selectedRows = [rows[0]!, rows[1]!];
  await el.updateComplete;
  expect(el.value, 'single mode keeps the first current row').to.equal('a');

  (el as unknown as { selectedRows: unknown }).selectedRows = null;
  await el.updateComplete;
  expect(el.value, 'a non-array write clears selection').to.equal('');
  expect(events).to.deep.equal([]);
});

it('defers an initial selectedRows property binding until local options are collected', async () => {
  const selected: ComboboxSourceRow[] = [{ value: 'b', label: 'Caller copy' }];
  const el = (await fixture(html`
    <lr-combobox multiple .selectedRows=${selected}>
      <lr-option value="a">Apple</lr-option>
      <lr-option value="b">Banana</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  await el.updateComplete;

  expect(el.value).to.deep.equal(['b']);
  expect(el.selectedRows.map((row) => row.label)).to.deep.equal(['Banana']);
});

it('canonicalizes writable selectedRows against the current async source', async () => {
  const payload = { kind: 'city' };
  const sourceRows: ComboboxSourceRow[] = [
    { value: 'lux', label: 'Luxembourg', data: payload },
    { value: 'par', label: 'Paris', data: { kind: 'city' } },
  ];
  const el = (await fixture(
    html`<lr-combobox source-delay="0" open></lr-combobox>`,
  )) as LyraCombobox;
  el.source = async () => sourceRows;
  await waitUntil(
    () => el.shadowRoot!.querySelectorAll('[part="option"]').length === 2,
    'the async source rows did not render',
  );

  el.selectedRows = [sourceRows[0]!, { value: 'unknown', label: 'Unknown' }];
  await el.updateComplete;

  expect(el.value).to.equal('lux');
  expect(el.selectedRows).to.have.length(1);
  expect(el.selectedRows[0]!.label).to.equal('Luxembourg');
  expect(el.selectedRows[0]!.data).to.equal(payload);
  expect(el.selectedRows[0]).to.not.equal(sourceRows[0]);
});

it('warms a closed async source to resolve an initial selectedRows binding', async () => {
  const payload = { kind: 'city' };
  const sourceRows: ComboboxSourceRow[] = [
    { value: 'lux', label: 'Luxembourg', data: payload },
  ];
  let sourceCalls = 0;
  const el = (await fixture(html`
    <lr-combobox
      source-delay="0"
      .selectedRows=${[sourceRows[0]!]}
      .source=${async () => {
        sourceCalls += 1;
        return sourceRows;
      }}
    ></lr-combobox>
  `)) as LyraCombobox;

  await waitUntil(() => el.value === 'lux', 'the deferred async selection did not resolve');

  expect(el.open).to.equal(false);
  expect(sourceCalls).to.equal(1);
  expect(el.selectedRows[0]!.data).to.equal(payload);
});

it("switches the submitted single/multiple representation synchronously", async () => {
  const form = (await fixture(
    html` <form><lr-combobox name="tags"></lr-combobox></form> `
  )) as HTMLFormElement;
  const el = form.querySelector("lr-combobox") as LyraCombobox;
  el.value = ["a", "b"];
  expect(new FormData(form).getAll("tags")).to.deep.equal(["a"]);

  el.multiple = true;
  expect(el.hasAttribute("multiple")).to.be.true;
  expect(new FormData(form).getAll("tags")).to.deep.equal(["a", "b"]);

  el.multiple = false;
  expect(el.hasAttribute("multiple")).to.be.false;
  expect(new FormData(form).getAll("tags")).to.deep.equal(["a"]);
});

it("seeds the initial selection from a declaratively-selected <lr-option>", async () => {
  const el = (await fixture(html`
    <lr-combobox>
      <lr-option value="a">Apple</lr-option>
      <lr-option value="b" selected>Banana</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  await el.updateComplete;
  expect(el.value).to.equal("b");
});

it("keeps only the first declared default selected when a single combobox resets", async () => {
  const form = (await fixture(html`
    <form>
      <lr-combobox name="fruit">
        <lr-option value="a" selected>Apple</lr-option>
        <lr-option value="b" selected>Banana</lr-option>
      </lr-combobox>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-combobox") as LyraCombobox;
  const options = [...el.querySelectorAll("lr-option")];
  await el.updateComplete;

  el.value = "b";
  form.reset();

  expect(el.value).to.equal("a");
  expect(options.map((option) => option.selected)).to.deep.equal([true, false]);
});

it("applies post-mount defaultSelected changes to a pristine live selection", async () => {
  const el = (await fixture(
    html` <lr-combobox><lr-option value="a">Apple</lr-option></lr-combobox> `
  )) as LyraCombobox;
  const option = el.querySelector("lr-option")!;
  await el.updateComplete;
  expect(el.value).to.equal("");

  option.defaultSelected = true;
  await option.updateComplete;
  await el.updateComplete;
  expect(el.value).to.equal("a");
  expect(option.selected).to.equal(true);

  option.defaultSelected = false;
  await option.updateComplete;
  await el.updateComplete;
  expect(el.value).to.equal("");
  expect(option.selected).to.equal(false);
});

it('uses a dirty property-only selected write to seed the initial single-select value', async () => {
  const el = (await fixture(html`
    <lr-combobox>
      <lr-option value="a" .selected=${true}>Apple</lr-option>
      <lr-option value="b">Banana</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  await el.updateComplete;
  expect(el.value).to.equal("a");
});

it('falls back to declarative selection when a dirty property write left nothing selected initially', async () => {
  const el = (await fixture(html`
    <lr-combobox>
      <lr-option value="a" .selected=${false}>Apple</lr-option>
      <lr-option value="b" selected>Banana</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  await el.updateComplete;
  expect(el.value).to.equal("b");
});

it('marks the value dirty from an initial property-only deselect that selects nothing, blocking a later default', async () => {
  // Unlike the "falls back to declarative selection" case above, no sibling option is
  // declaratively selected here -- so the dirty-but-unselected write leaves `initial` empty and
  // the `if (optionDirty) this._valueDirty = true;` fallback (rather than an early return from a
  // selection write) is what has to mark the value dirty.
  const el = (await fixture(html`
    <lr-combobox>
      <lr-option value="a" .selected=${false}>Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  await el.updateComplete;
  expect(el.value).to.equal("");

  const option = el.querySelector("lr-option")!;
  option.defaultSelected = true;
  await option.updateComplete;
  await el.updateComplete;
  expect(
    el.value,
    "the initial dirty write already marked the value dirty, so a later default must not override it"
  ).to.equal("");
});

it("keeps a late-slotted default selection pristine for subsequent default changes", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  await el.updateComplete;

  const option = document.createElement("lr-option");
  option.value = "d";
  option.textContent = "Date";
  option.defaultSelected = true;
  el.append(option);
  await aTimeout(0);
  await el.updateComplete;
  expect(el.value).to.equal("d");

  option.defaultSelected = false;
  await option.updateComplete;
  await el.updateComplete;
  expect(el.value).to.equal("");
  expect(option.selected).to.equal(false);
});

it("retains a defaultSelected refresh when the parent detaches during option notification", async () => {
  const form = (await fixture(html`
    <form>
      <lr-combobox name="fruit"
        ><lr-option value="a">Apple</lr-option></lr-combobox
      >
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-combobox") as LyraCombobox;
  const option = el.querySelector("lr-option")!;
  await el.updateComplete;

  option.addEventListener("lr-option-change", () => el.remove(), {
    once: true,
  });
  option.defaultSelected = true;
  await option.updateComplete;
  await Promise.resolve();
  form.append(el);
  await el.updateComplete;

  expect(el.value).to.equal("a");
  el.value = "";
  form.reset();
  expect(el.value).to.equal("a");
});

it("uses shared svg icons instead of literal glyphs for chevron, clear, and tag-remove", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.multiple = true;
  el.withClear = true;
  el.value = ["a"];
  await el.updateComplete;

  const expandIcon = el.shadowRoot!.querySelector(
    '[part="expand-icon"]'
  ) as HTMLElement;
  expect(expandIcon.querySelector("svg") !== null).to.be.true;
  expect(expandIcon.textContent?.trim()).to.equal("");

  const clearBtn = el.shadowRoot!.querySelector(
    '[part="clear-button"]'
  ) as HTMLElement;
  expect(clearBtn.querySelector("svg") !== null).to.be.true;
  expect(clearBtn.textContent?.trim()).to.equal("");

  const removeBtn = el.shadowRoot!.querySelector(
    '[part~="tag__remove-button"]'
  ) as HTMLElement;
  expect(removeBtn.querySelector("svg") !== null).to.be.true;
  expect(removeBtn.textContent?.trim()).to.equal("");

  const rotation = new DOMMatrixReadOnly(getComputedStyle(expandIcon.querySelector('svg')!).transform);
  expect([rotation.a, rotation.b, rotation.c, rotation.d]).to.deep.equal([0, 1, -1, 0]);
});
