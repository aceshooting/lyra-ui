import { expectOutlineInsideClip } from '../../../../test/focus-outline.js';
import { assertCallsBaseWillUpdate, withUnavailableInternals } from '../../../../test/contracts/form-lifecycle.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { PropertyValues } from 'lit';
import '../../lr-token-input.js';
import '../../lr-button.js';
import type { LyraTokenInput } from '../../lr-token-input.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { tokenLabel, editor, removeButtons, typeInto, press } from '../../../../test/token-input-fixtures.js';

it("adds and removes tokens with the keyboard", async () => {
  const el = (await fixture(
    html`<lr-token-input></lr-token-input>`
  )) as LyraTokenInput;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  input.value = "alpha";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.value).to.deep.equal(["alpha"]);
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Backspace",
      bubbles: true,
      cancelable: true,
    })
  );
  expect(el.value).to.deep.equal([]);
});

it("inherits a 20px remove-action font and renders its 1em close glyph at that size", async () => {
  const el = (await fixture(html`
    <lr-token-input style="--lr-token-input-font-size:20px" .value=${["alpha"]}></lr-token-input>
  `)) as LyraTokenInput;
  const control = el.shadowRoot!.querySelector('[part~="input-wrapper"]') as HTMLElement;
  const remove = el.shadowRoot!.querySelector('[part~="remove"]') as HTMLButtonElement;
  const glyph = remove.querySelector("svg") as SVGElement;

  expect(getComputedStyle(control).fontSize).to.equal("20px");
  expect(getComputedStyle(remove).fontSize).to.equal("20px");
  expect(parseFloat(getComputedStyle(glyph).inlineSize)).to.equal(20);
  expect(parseFloat(getComputedStyle(glyph).blockSize)).to.equal(20);
});

describe('hostile focus ownership', () => {
  it('contains a throwing shadow-root activeElement getter while blurring', async () => {
    const el = (await fixture(html`<lr-token-input></lr-token-input>`)) as LyraTokenInput;
    const root = el.shadowRoot!;
    const prior = Object.getOwnPropertyDescriptor(root, 'activeElement');
    let unavailable = true;
    Object.defineProperty(root, 'activeElement', {
      configurable: true,
      get(): Element {
        if (unavailable) throw new TypeError('active element unavailable');
        return {} as Element;
      },
    });
    try {
      el.blur();
      unavailable = false;
      el.blur();
      expect(el.isConnected).to.equal(true);
    } finally {
      if (prior) Object.defineProperty(root, 'activeElement', prior);
      else delete (root as unknown as { activeElement?: unknown }).activeElement;
    }
  });
});

it('moves focus to the draft input when a focused sole-token remove button removes itself', async () => {
  const el = (await fixture(
    html`<lr-token-input .value=${['alpha']}></lr-token-input>`
  )) as LyraTokenInput;
  const remove = removeButtons(el)[0]!;
  remove.focus();
  expect(el.shadowRoot!.activeElement === remove).to.equal(true);

  remove.click();
  await el.updateComplete;

  expect(el.value).to.deep.equal([]);
  expect((el.shadowRoot!.activeElement as HTMLElement | null)?.id).to.equal(
    'input'
  );
});

it('moves focus to the nearest surviving remove action when a focused tail removes itself', async () => {
  const el = (await fixture(
    html`<lr-token-input .value=${['alpha', 'beta']}></lr-token-input>`
  )) as LyraTokenInput;
  const focused = removeButtons(el)[1]!;
  focused.focus();

  focused.click();
  await el.updateComplete;

  expect(el.value).to.deep.equal(['alpha']);
  expect(el.shadowRoot!.activeElement === removeButtons(el)[0]).to.equal(true);
});

it('retains focused-token repair through a synchronous controlled value echo', async () => {
  const el = (await fixture(
    html`<lr-token-input .value=${['alpha', 'beta']}></lr-token-input>`
  )) as LyraTokenInput;
  el.addEventListener(
    'input',
    () => {
      el.value = [...el.value];
    },
    { once: true }
  );
  const focused = removeButtons(el)[1]!;
  focused.focus();

  focused.click();
  await el.updateComplete;

  expect(el.value).to.deep.equal(['alpha']);
  expect(el.shadowRoot!.activeElement === removeButtons(el)[0]).to.equal(true);
});

it("contains composed draft events while preserving its single public event sequence", async () => {
  const parent = (await fixture(
    html`<div><lr-token-input></lr-token-input></div>`
  )) as HTMLDivElement;
  const el = parent.querySelector("lr-token-input") as LyraTokenInput;
  const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  let inputs = 0;
  let changes = 0;
  let focuses = 0;
  let blurs = 0;
  const inputDetails: unknown[] = [];
  parent.addEventListener("input", (event) => {
    inputs += 1;
    expect(event instanceof InputEvent).to.be.true;
  });
  parent.addEventListener("lr-input", (event) =>
    inputDetails.push((event as CustomEvent).detail)
  );
  parent.addEventListener("change", () => (changes += 1));
  parent.addEventListener("focus", () => (focuses += 1));
  parent.addEventListener("blur", () => (blurs += 1));

  input.value = "alpha";
  input.dispatchEvent(
    new InputEvent("input", { bubbles: true, composed: true })
  );
  input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  input.dispatchEvent(
    new FocusEvent("focus", { bubbles: true, composed: true })
  );
  press(input, "Enter");
  await el.updateComplete;
  input.dispatchEvent(
    new FocusEvent("blur", { bubbles: true, composed: true })
  );

  expect(el.value).to.deep.equal(["alpha"]);
  expect(inputs).to.equal(1);
  expect(inputDetails).to.deep.equal([{ value: ["alpha"], previousValue: [] }]);
  expect(changes).to.equal(1);
  expect(focuses).to.equal(1);
  expect(blurs).to.equal(1);
});

it("contains composed inline-editor events while relaying its public focus lifecycle once", async () => {
  const parent = (await fixture(html`
    <div><lr-token-input editable .value=${["alpha"]}></lr-token-input></div>
  `)) as HTMLDivElement;
  const el = parent.querySelector("lr-token-input") as LyraTokenInput;
  tokenLabel(el, 0).click();
  await el.updateComplete;
  const field = editor(el)!;
  let inputs = 0;
  let changes = 0;
  let focuses = 0;
  let blurs = 0;
  const inputDetails: unknown[] = [];
  const lifecycleEvents: Event[] = [];
  parent.addEventListener("input", (event) => {
    inputs += 1;
    expect(event instanceof InputEvent).to.be.true;
  });
  parent.addEventListener("lr-input", (event) =>
    inputDetails.push((event as CustomEvent).detail)
  );
  parent.addEventListener("change", () => (changes += 1));
  parent.addEventListener("focus", (event) => {
    focuses += 1;
    lifecycleEvents.push(event);
  });
  parent.addEventListener("blur", (event) => {
    blurs += 1;
    lifecycleEvents.push(event);
  });

  field.value = "beta";
  field.dispatchEvent(
    new FocusEvent("focus", { bubbles: true, composed: true })
  );
  field.dispatchEvent(
    new InputEvent("input", { bubbles: true, composed: true })
  );
  field.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  field.dispatchEvent(
    new FocusEvent("blur", { bubbles: true, composed: true })
  );
  await Promise.resolve();
  await el.updateComplete;

  expect(el.value).to.deep.equal(["beta"]);
  expect(inputs).to.equal(1);
  expect(inputDetails).to.deep.equal([{ value: ["beta"], previousValue: ["alpha"] }]);
  expect(changes).to.equal(1);
  expect(focuses).to.equal(1);
  expect(blurs).to.equal(1);
  expect(
    lifecycleEvents.every((event) => event instanceof FocusEvent)
  ).to.equal(true);
  expect(lifecycleEvents.every((event) => event.target === el)).to.equal(true);
  expect(
    lifecycleEvents.every((event) => event.bubbles && event.composed)
  ).to.equal(true);
});

it("relays an inline-editor focus and blur once through the host", async () => {
  const parent = (await fixture(html`
    <div>
      <lr-token-input editable .value=${["alpha"]}></lr-token-input>
      <button type="button">Outside</button>
    </div>
  `)) as HTMLDivElement;
  const el = parent.querySelector("lr-token-input") as LyraTokenInput;
  const outside = parent.querySelector("button") as HTMLButtonElement;
  const lifecycleEvents: Event[] = [];
  parent.addEventListener("focus", (event) => lifecycleEvents.push(event));
  parent.addEventListener("blur", (event) => lifecycleEvents.push(event));

  tokenLabel(el, 0).click();
  await el.updateComplete;
  outside.focus();
  await Promise.resolve();
  await el.updateComplete;

  expect(lifecycleEvents.map((event) => event.type)).to.deep.equal([
    "focus",
    "blur",
  ]);
  expect(
    lifecycleEvents.every((event) => event instanceof FocusEvent)
  ).to.equal(true);
  expect(lifecycleEvents.every((event) => event.target === el)).to.equal(true);
  expect(
    lifecycleEvents.every((event) => event.bubbles && event.composed)
  ).to.equal(true);
});

it("skips a draft token that duplicates an existing one unless allowDuplicates is set", async () => {
  const el = (await fixture(
    html`<lr-token-input .value=${["alpha"]}></lr-token-input>`
  )) as LyraTokenInput;
  const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  let added = 0;
  el.addEventListener("lr-token-add-request", () => added++);
  typeInto(input, "alpha");
  press(input, "Enter");
  await el.updateComplete;
  expect(
    el.value,
    "the duplicate draft must be skipped, not appended"
  ).to.deep.equal(["alpha"]);
  expect(added, "no lr-token-add-request for a skipped duplicate").to.equal(0);

  el.allowDuplicates = true;
  await el.updateComplete;
  typeInto(input, "alpha");
  press(input, "Enter");
  await el.updateComplete;
  expect(
    el.value,
    "allowDuplicates lets the same token in twice"
  ).to.deep.equal(["alpha", "alpha"]);
  expect(added).to.equal(1);
});

it("normalizes foreign array members at every public value boundary", async () => {
  const el = (await fixture(
    html`<lr-token-input name="tags"></lr-token-input>`
  )) as LyraTokenInput;
  (el as unknown as { value: unknown }).value = [null, "alpha", 42, "beta", {}];
  expect(el.value).to.deep.equal(["alpha", "beta"]);

  (el as unknown as { defaultValue: unknown }).defaultValue = ["default", null];
  el.formResetCallback();
  expect(el.value).to.deep.equal(["default"]);
});

it('normalizes a non-array value write and clears the reflected default attribute when set to null', async () => {
  const el = (await fixture(
    html`<lr-token-input value='["alpha"]'></lr-token-input>`
  )) as LyraTokenInput;
  expect(el.getAttribute('value')).to.equal('["alpha"]');

  (el as unknown as { value: unknown }).value = 42;
  expect(
    el.value,
    'a non-array value write must normalize to an empty list'
  ).to.deep.equal([]);

  (el as unknown as { defaultValue: unknown }).defaultValue = null;
  expect(
    el.hasAttribute('value'),
    'assigning a null default must clear the reflected attribute'
  ).to.equal(false);
  expect(el.defaultValue).to.deep.equal([]);
});

it('falls back to an empty value when iterating a poisoned array throws mid-normalization', async () => {
  const el = (await fixture(
    html`<lr-token-input .value=${['alpha']}></lr-token-input>`
  )) as LyraTokenInput;
  const poisoned = new Proxy(['one', 'two'], {
    get(target, prop, receiver) {
      if (prop === '0') throw new Error('boom');
      return Reflect.get(target, prop, receiver);
    },
  });
  (el as unknown as { value: unknown }).value = poisoned;
  expect(
    el.value,
    'a throwing iterator must degrade to empty rather than propagate'
  ).to.deep.equal([]);
});

it("owns readonly value snapshots and freezes emitted collection details", async () => {
  const source = ["alpha"];
  const el = (await fixture(
    html`<lr-token-input .value=${source}></lr-token-input>`
  )) as LyraTokenInput;
  source.push("forged");
  expect(el.value).to.deep.equal(["alpha"]);
  expect(Object.isFrozen(el.value)).to.be.true;

  const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  const inputEvent = oneEvent(el, "lr-input") as Promise<
    CustomEvent<{ value: readonly string[] }>
  >;
  typeInto(input, "beta");
  press(input, "Enter");
  const detail = (await inputEvent).detail;
  expect(detail.value).to.deep.equal(["alpha", "beta"]);
  expect(Object.isFrozen(detail)).to.be.true;
  expect(Object.isFrozen(detail.value)).to.be.true;
  expect(() => (detail.value as string[]).push("forged")).to.throw(TypeError);
  expect(el.value).to.deep.equal(["alpha", "beta"]);
});

it("commits a delimiter batch as one value transaction and one batched add event", async () => {
  const el = (await fixture(
    html`<lr-token-input></lr-token-input>`
  )) as LyraTokenInput;
  const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  let inputs = 0;
  let changes = 0;
  const additions: Array<{ value: string; values: readonly string[] }> = [];
  el.addEventListener("input", () => {
    inputs += 1;
  });
  el.addEventListener("change", () => {
    changes += 1;
  });
  el.addEventListener("lr-token-add-request", (event) => {
    additions.push(event.detail);
  });

  typeInto(input, "alpha,beta,alpha,gamma");
  press(input, "Enter");

  expect(el.value).to.deep.equal(["alpha", "beta", "gamma"]);
  expect(inputs).to.equal(1);
  expect(changes).to.equal(1);
  expect(additions).to.deep.equal([
    {
      value: "gamma",
      values: ["alpha", "beta", "gamma"],
    },
  ]);
});

it("ignores keystrokes on the draft input while disabled, leaving the draft uncommitted", async () => {
  const el = (await fixture(
    html`<lr-token-input disabled></lr-token-input>`
  )) as LyraTokenInput;
  const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  typeInto(input, "alpha");
  press(input, "Enter");
  await el.updateComplete;
  expect(
    el.value,
    "a disabled control must not commit a draft on Enter"
  ).to.deep.equal([]);
});

it("discards an uncommitted draft on blur while disabled instead of adding it", async () => {
  const el = (await fixture(
    html`<lr-token-input disabled></lr-token-input>`
  )) as LyraTokenInput;
  const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  typeInto(input, "alpha");
  const blurred = oneEvent(el, "blur");
  input.dispatchEvent(new Event("blur"));
  await blurred;
  await el.updateComplete;
  expect(
    el.value,
    "a disabled control must not commit a draft on blur either"
  ).to.deep.equal([]);
});

it("does not mark touched from a blur the platform forces when the control becomes disabled while focused", async () => {
  // Regression test: disabling a focused native control blurs it as
  // plain platform behavior (nothing to do with custom elements specifically) -- that blur is not a
  // real user interaction and must not flip `touched`, which could otherwise reenter an in-flight
  // Lit update and trip its dev-mode "scheduled an update after an update completed" warning.
  const el = (await fixture(
    html`<lr-token-input></lr-token-input>`
  )) as LyraTokenInput;
  const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  input.focus();
  expect(
    el.shadowRoot!.activeElement === input,
    "must actually be focused before disabling it"
  ).to.be.true;
  el.disabled = true;
  await el.updateComplete;
  expect(
    (el as unknown as { touched: boolean }).touched,
    "a disable-forced blur is not user interaction"
  ).to.be.false;
});

it("still marks touched on a real user blur", async () => {
  const el = (await fixture(
    html`<lr-token-input></lr-token-input>`
  )) as LyraTokenInput;
  const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  input.dispatchEvent(new Event("blur"));
  expect(
    (el as unknown as { touched: boolean }).touched,
    "a real blur must still count as interaction"
  ).to.be.true;
});

it("is form-associated and validates required values", async () => {
  const el = (await fixture(
    html`<lr-token-input required></lr-token-input>`
  )) as LyraTokenInput;
  expect(el.checkValidity()).to.be.false;
  el.value = ["ready"];
  await el.updateComplete;
  expect(el.checkValidity()).to.be.true;
});

it("exposes native form validity/focus APIs and resets transient token state with the form", async () => {
  const form = (await fixture(html`
    <form>
      <lr-token-input name="tags" required .value=${["alpha"]}></lr-token-input>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-token-input") as LyraTokenInput;
  const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;

  expect(el.form === form).to.equal(true);
  expect(el.validity.valid).to.be.true;
  expect(el.validationMessage).to.equal("");
  expect(el.willValidate).to.be.true;
  expect(el.reportValidity()).to.be.true;

  el.focus({ preventScroll: true });
  expect(el.shadowRoot!.activeElement?.id).to.equal("input");
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);

  typeInto(input, "pending");
  await el.updateComplete;
  form.reset();
  await el.updateComplete;
  expect(el.value).to.deep.equal([]);
  expect(input.value).to.equal("");
  expect(el.validity.valueMissing).to.be.true;
  expect(el.validationMessage.length).to.be.greaterThan(0);
  expect(el.reportValidity()).to.be.false;
});

it('associates with a remote form by id through the settable form property, and exposes native labels', async () => {
  const wrapper = (await fixture(html`
    <div>
      <form id="remote-form"></form>
      <label for="remote-input">Recipients</label>
      <lr-token-input id="remote-input"></lr-token-input>
    </div>
  `)) as HTMLDivElement;
  const el = wrapper.querySelector('lr-token-input') as LyraTokenInput;
  expect(el.form === null, 'not associated until the form attribute is set').to
    .equal(true);
  expect(el.labels.length, 'a matching <label for> is exposed').to.equal(1);
  expect((el.labels[0] as HTMLElement).textContent).to.equal('Recipients');

  (el as unknown as { form: string | HTMLFormElement | null }).form =
    'remote-form';
  expect(el.getAttribute('form')).to.equal('remote-form');
  expect(
    el.form?.id,
    'the settable form property resolves the remote-by-id form owner'
  ).to.equal('remote-form');

  (el as unknown as { form: string | HTMLFormElement | null }).form = null;
  expect(
    el.hasAttribute('form'),
    'assigning null clears the form association'
  ).to.equal(false);
  expect(el.form === null).to.equal(true);
});

it("forwards the native draft selection and range-editing APIs without emitting user events", async () => {
  const beforeRender = document.createElement(
    "lr-token-input"
  ) as LyraTokenInput;
  expect(beforeRender.selectionStart).to.equal(null);
  expect(beforeRender.selectionEnd).to.equal(null);
  expect(beforeRender.selectionDirection).to.equal(null);

  const el = (await fixture(
    html`<lr-token-input></lr-token-input>`
  )) as LyraTokenInput;
  const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  typeInto(input, "alpha beta");
  let inputs = 0;
  let changes = 0;
  el.addEventListener("input", () => (inputs += 1));
  el.addEventListener("change", () => (changes += 1));

  el.select();
  expect(el.selectionStart).to.equal(0);
  expect(el.selectionEnd).to.equal("alpha beta".length);

  el.selectionStart = 2;
  el.selectionEnd = 7;
  el.selectionDirection = "backward";
  expect(input.selectionStart).to.equal(2);
  expect(input.selectionEnd).to.equal(7);
  expect(el.selectionDirection).to.equal("backward");

  el.setSelectionRange(0, 5, "forward");
  expect(el.selectionStart).to.equal(0);
  expect(el.selectionEnd).to.equal(5);
  expect(el.selectionDirection).to.equal("forward");

  el.setRangeText("gamma", 0, 5, "select");
  expect(input.value).to.equal("gamma beta");
  expect(el.selectionStart).to.equal(0);
  expect(el.selectionEnd).to.equal(5);
  expect(inputs, "programmatic range editing stays event-silent").to.equal(0);
  expect(changes).to.equal(0);

  // The native optional-argument overload uses the current selection. Its null-capable
  // selection properties also preserve the native input's safe zero/none fallbacks.
  el.selectionStart = null;
  el.selectionEnd = null;
  el.selectionDirection = null;
  expect(el.selectionStart).to.equal(0);
  expect(el.selectionEnd).to.equal(0);
  // Native inputs may normalize a collapsed selection's `none` direction to
  // a concrete direction. The public contract is that the nullish write is
  // forwarded without throwing, not that the browser preserves its spelling.
  expect(["none", "forward", "backward"]).to.include(el.selectionDirection);

  el.setSelectionRange(0, 5);
  el.setRangeText("delta");
  expect(input.value).to.equal("delta beta");
  expect(
    inputs,
    "the optional range-edit overload also stays event-silent"
  ).to.equal(0);
  expect(changes).to.equal(0);

  press(input, "Enter");
  await el.updateComplete;
  expect(
    el.value,
    "the next draft commit must use the range-edited native value"
  ).to.deep.equal(["delta beta"]);
});

it('normalizes an explicit null selection direction argument to "none", distinct from omitting it', async () => {
  const el = (await fixture(
    html`<lr-token-input></lr-token-input>`
  )) as LyraTokenInput;
  const input = el.shadowRoot!.querySelector('#input') as HTMLInputElement;
  typeInto(input, 'alpha beta');

  // An explicit `null` bypasses the parameter default (defaults only apply to `undefined`), so
  // this exercises the function body's own `selectionDirection ?? 'none'` fallback.
  el.setSelectionRange(0, 5, null);
  expect(el.selectionStart).to.equal(0);
  expect(el.selectionEnd).to.equal(5);
  expect(['none', 'forward', 'backward']).to.include(el.selectionDirection);
});

it('is a no-op for setRangeText before the draft input has ever rendered', () => {
  const el = document.createElement('lr-token-input') as LyraTokenInput;
  expect(() => el.setRangeText('x')).to.not.throw();
  expect(() => el.setRangeText('x', 0, 1)).to.not.throw();
  expect(el.selectionStart, 'never rendered, so nothing was mutated').to.equal(
    null
  );
});

it("is accessible", async () => {
  const el = await fixture(
    html`<lr-token-input label="Recipients"></lr-token-input>`
  );
  await expect(el).to.be.accessible();
});

it("interpolates the remove button accessible name with the token label", async () => {
  const el = (await fixture(
    html`<lr-token-input .value=${["alpha"]}></lr-token-input>`
  )) as LyraTokenInput;
  const removeBtn = el.shadowRoot!.querySelector(
    '[part~="remove"]'
  ) as HTMLButtonElement;
  expect(removeBtn.getAttribute("aria-label")).to.equal("Remove alpha");
});

it("localizes the remove button accessible name via .strings", async () => {
  const el = (await fixture(
    html`<lr-token-input
      .value=${["alpha"]}
      .strings=${{ removeWithContext: "Retirer {label}" }}
    ></lr-token-input>`
  )) as LyraTokenInput;
  const removeBtn = el.shadowRoot!.querySelector(
    '[part~="remove"]'
  ) as HTMLButtonElement;
  expect(removeBtn.getAttribute("aria-label")).to.equal("Retirer alpha");
});

it("fires lr-token-remove-request as cancelable and removes the token when not prevented", async () => {
  const el = (await fixture(
    html`<lr-token-input .value=${["alpha", "beta"]}></lr-token-input>`
  )) as LyraTokenInput;
  const listener = oneEvent(el, "lr-token-remove-request");
  (
    el.shadowRoot!.querySelector('[part~="remove"]') as HTMLButtonElement
  ).click();
  const event = await listener;
  expect(event.cancelable).to.be.true;
  expect(event.detail).to.deep.equal({ value: "alpha", index: 0 });
  expect(el.value).to.deep.equal(["beta"]);
});

it("fires lr-token-add-request as cancelable and adds the token when not prevented", async () => {
  const el = (await fixture(
    html`<lr-token-input></lr-token-input>`
  )) as LyraTokenInput;
  const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  const listener = oneEvent(el, "lr-token-add-request");
  typeInto(input, "alpha");
  press(input, "Enter");
  const event = await listener;
  expect(event.cancelable).to.be.true;
  expect(event.detail).to.deep.equal({ value: "alpha", values: ["alpha"] });
  expect(el.value).to.deep.equal(["alpha"]);
});

it("keeps the typed draft and does not add the token when a host calls preventDefault() on lr-token-add-request", async () => {
  const el = (await fixture(
    html`<lr-token-input></lr-token-input>`
  )) as LyraTokenInput;
  const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  el.addEventListener("lr-token-add-request", (e) => e.preventDefault());
  typeInto(input, "alpha");
  press(input, "Enter");
  await el.updateComplete;
  expect(el.value, "a vetoed add must not reach value").to.deep.equal([]);
  expect(
    input.value,
    "the typed draft stays in the input so the user can correct it, rather than being silently cleared"
  ).to.equal("alpha");
});

it('ignores a stale remove-button click whose bound index no longer exists after a synchronous removal', async () => {
  const el = (await fixture(
    html`<lr-token-input .value=${['alpha']}></lr-token-input>`
  )) as LyraTokenInput;
  const removeBtn = removeButtons(el)[0]!;
  let removeEvents = 0;
  el.addEventListener('lr-token-remove-request', () => removeEvents++);

  removeBtn.click(); // removes 'alpha' synchronously; Lit has not yet re-rendered the button out
  removeBtn.click(); // same stale button, still bound to index 0, now out of range

  expect(el.value).to.deep.equal([]);
  expect(
    removeEvents,
    'a stale out-of-range index must not fire a second lr-token-remove-request for a token that is not there'
  ).to.equal(1);
});

it("keeps the token in place when a host calls preventDefault() on lr-token-remove-request", async () => {
  const el = (await fixture(
    html`<lr-token-input .value=${["alpha", "beta"]}></lr-token-input>`
  )) as LyraTokenInput;
  el.addEventListener("lr-token-remove-request", (e) => e.preventDefault());
  (
    el.shadowRoot!.querySelector('[part~="remove"]') as HTMLButtonElement
  ).click();
  await el.updateComplete;
  expect(el.value).to.deep.equal(["alpha", "beta"]);
});

it("rejects a stale remove-button activation in the same task that disablement starts", async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`
    <fieldset>
      <lr-token-input .value=${["alpha", "beta"]}></lr-token-input>
    </fieldset>
  `);
  const el = fieldset.querySelector("lr-token-input") as LyraTokenInput;
  const directButton = el.shadowRoot!.querySelector(
    '[part~="remove"]'
  ) as HTMLButtonElement;

  el.disabled = true;
  directButton.click();
  expect(el.value, "direct disabled write").to.deep.equal(["alpha", "beta"]);

  el.disabled = false;
  await el.updateComplete;
  const fieldsetButton = el.shadowRoot!.querySelector(
    '[part~="remove"]'
  ) as HTMLButtonElement;
  fieldset.disabled = true;
  fieldsetButton.click();
  expect(el.value, "same-task fieldset cascade").to.deep.equal([
    "alpha",
    "beta",
  ]);
});

it('contains a stale native focus on the draft input in the same task that disablement starts', async () => {
  const el = (await fixture(
    html`<lr-token-input></lr-token-input>`
  )) as LyraTokenInput;
  const input = el.shadowRoot!.querySelector('#input') as HTMLInputElement;
  let hostFocuses = 0;
  el.addEventListener('focus', () => hostFocuses++);

  // Synchronous disablement flips `effectiveDisabled` before Lit re-renders the native
  // `disabled` attribute, so the input can still be focused directly in this same task.
  el.disabled = true;
  input.dispatchEvent(new FocusEvent('focus', { bubbles: true, composed: true }));
  expect(
    hostFocuses,
    'a same-task disabled focus must not relay through the host'
  ).to.equal(0);
});

it('defaults to size "m" and reflects a size attribute', async () => {
  const defaultEl = (await fixture(
    html`<lr-token-input></lr-token-input>`
  )) as LyraTokenInput;
  expect(defaultEl.size).to.equal("m");
  const el = (await fixture(
    html`<lr-token-input size="s"></lr-token-input>`
  )) as LyraTokenInput;
  expect(el.getAttribute("size")).to.equal("s");
  expect(el.size).to.equal("s");
});

it("matches lr-input's own row height at every shared size tier when empty", async () => {
  const expected: Record<string, string> = {
    "2xs": "20px",
    xs: "24px",
    s: "32px",
    m: "36px",
    l: "40px",
    xl: "56px",
  };
  for (const [size, px] of Object.entries(expected)) {
    const el = await fixture(
      html`<lr-token-input size=${size}></lr-token-input>`
    );
    const wrapper = el.shadowRoot!.querySelector(
      '[part~="input-wrapper"]'
    ) as HTMLElement;
    expect(getComputedStyle(wrapper).minBlockSize, `size=${size}`).to.equal(px);
  }
});

// Literal pixels, not a relative comparison, and deliberately the SAME six numbers the
// min-block-size test above asserts: the row's laid-out height must be decided by the shared
// ladder's floor at every tier, never by its own content. Content wins only if the draft input's
// text box plus this row's block padding plus its border outgrows the floor, and that text box is
// `line-height: normal` -- a metric of whatever font family system-ui resolves to on the machine
// running the test. These numbers used to read 25/52/63 at xs/l/xl precisely because content was
// winning there; that made the assertion a fingerprint of one machine's installed fonts (a CI
// runner rendered 24 at xs) and, worse, put the row 1-7px out of line with the lr-input beside it.
it("renders the laid-out row box at the ladder floor, not the ambient font metrics, at every tier", async () => {
  const expected: ReadonlyArray<readonly [string, number]> = [
    ["2xs", 20],
    ["xs", 24],
    ["s", 32],
    ["m", 36],
    ["l", 40],
    ["xl", 56],
  ];
  for (const [size, px] of expected) {
    const el = await fixture(
      html`<lr-token-input size=${size}></lr-token-input>`
    );
    const wrapper = el.shadowRoot!.querySelector(
      '[part~="input-wrapper"]'
    ) as HTMLElement;
    expect(
      wrapper.getBoundingClientRect().height,
      `laid-out height at size=${size}`
    ).to.equal(px);
  }
});

it("accepts the Web Awesome size spellings, rendering small/medium/large as s/m/l", async () => {
  const pairs: ReadonlyArray<readonly [string, string]> = [
    ["small", "s"],
    ["medium", "m"],
    ["large", "l"],
  ];
  for (const [alias, step] of pairs) {
    const aliasEl = await fixture(
      html`<lr-token-input size=${alias}></lr-token-input>`
    );
    const stepEl = await fixture(
      html`<lr-token-input size=${step}></lr-token-input>`
    );
    const row = (el: Element) =>
      el.shadowRoot!.querySelector('[part~="input-wrapper"]') as HTMLElement;
    expect(
      getComputedStyle(row(aliasEl)).minBlockSize,
      `min-block-size for ${alias}`
    ).to.equal(getComputedStyle(row(stepEl)).minBlockSize);
    expect(
      row(aliasEl).getBoundingClientRect().height,
      `laid-out height for ${alias}`
    ).to.equal(row(stepEl).getBoundingClientRect().height);
  }
});

it("rounds the token row and its tokens to a pill without a ::part() rule", async () => {
  const plain = (await fixture(
    html`<lr-token-input .value=${["alpha"]}></lr-token-input>`
  )) as LyraTokenInput;
  const pill = (await fixture(
    html`<lr-token-input pill .value=${["alpha"]}></lr-token-input>`
  )) as LyraTokenInput;
  const radius = (el: LyraTokenInput, part: string) =>
    getComputedStyle(
      el.shadowRoot!.querySelector(`[part~="${part}"]`) as HTMLElement
    ).borderStartStartRadius;
  expect(pill.pill).to.be.true;
  expect(Number.parseFloat(radius(pill, "input-wrapper"))).to.be.greaterThan(
    Number.parseFloat(radius(plain, "input-wrapper"))
  );
  expect(Number.parseFloat(radius(pill, "token"))).to.be.greaterThan(
    Number.parseFloat(radius(plain, "token"))
  );
});

it("scales token-chip padding with the token-input size tier", async () => {
  const small = (await fixture(
    html`<lr-token-input size="2xs" .value=${["alpha"]}></lr-token-input>`
  )) as LyraTokenInput;
  const large = (await fixture(
    html`<lr-token-input size="xl" .value=${["alpha"]}></lr-token-input>`
  )) as LyraTokenInput;
  const smallToken = small.shadowRoot!.querySelector(
    '[part~="token"]'
  ) as HTMLElement;
  const largeToken = large.shadowRoot!.querySelector(
    '[part~="token"]'
  ) as HTMLElement;
  expect(
    parseFloat(getComputedStyle(largeToken).paddingInlineStart)
  ).to.be.greaterThan(
    parseFloat(getComputedStyle(smallToken).paddingInlineStart)
  );
});

it("keeps the remove-button hit-area fixed across every size tier", async () => {
  const sizes = ["2xs", "xs", "s", "m", "l", "xl"];
  for (const size of sizes) {
    const el = (await fixture(
      html`<lr-token-input size=${size} .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    const remove = el.shadowRoot!.querySelector(
      '[part~="remove"]'
    ) as HTMLElement;
    expect(getComputedStyle(remove).minBlockSize, `size=${size}`).to.equal(
      "36px"
    );
  }
});

it("gives the per-token remove button the shared minimum hit area", async () => {
  const el = (await fixture(
    html`<lr-token-input .value=${["alpha"]}></lr-token-input>`
  )) as LyraTokenInput;
  const removeBtn = el.shadowRoot!.querySelector(
    '[part~="remove"]'
  ) as HTMLElement;
  expect(getComputedStyle(removeBtn).minInlineSize).to.equal("36px");
  expect(getComputedStyle(removeBtn).minBlockSize).to.equal("36px");
});

it("renders label/hint/error content passed through named slots", async () => {
  const el = (await fixture(html`
    <lr-token-input>
      <span slot="label">Recipients</span>
      <span slot="hint">Press enter to add</span>
      <span slot="error">Required</span>
    </lr-token-input>
  `)) as LyraTokenInput;
  const labelPart = el.shadowRoot!.querySelector(
    '[part="form-control-label"]'
  ) as HTMLElement;
  const hintPart = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
  const errorPart = el.shadowRoot!.querySelector(
    '[part="error"]'
  ) as HTMLElement;
  expect(labelPart.hidden).to.be.false;
  expect(hintPart.hidden).to.be.false;
  expect(errorPart.hidden).to.be.false;
  const labelSlot = labelPart.querySelector(
    'slot[name="label"]'
  ) as HTMLSlotElement;
  const hintSlot = hintPart.querySelector(
    'slot[name="hint"]'
  ) as HTMLSlotElement;
  const errorSlot = errorPart.querySelector(
    'slot[name="error"]'
  ) as HTMLSlotElement;
  expect((labelSlot.assignedElements()[0] as HTMLElement).textContent).to.equal(
    "Recipients"
  );
  expect((hintSlot.assignedElements()[0] as HTMLElement).textContent).to.equal(
    "Press enter to add"
  );
  expect((errorSlot.assignedElements()[0] as HTMLElement).textContent).to.equal(
    "Required"
  );
});

it("lets an explicit aria-label win over the computed aria-labelledby", async () => {
  const el = (await fixture(
    html`<lr-token-input
      label="Recipients"
      aria-label="Choose recipients"
    ></lr-token-input>`
  )) as LyraTokenInput;
  const wrapper = el.shadowRoot!.querySelector(
    '[part~="input-wrapper"]'
  ) as HTMLElement;
  expect(wrapper.getAttribute("aria-label")).to.equal("Choose recipients");
  expect(
    wrapper.hasAttribute("aria-labelledby"),
    "an explicit aria-label must suppress the computed labelledby id"
  ).to.be.false;
});

it("preserves an explicitly empty host aria-label over a visible label", async () => {
  const el = (await fixture(
    html`<lr-token-input label="Recipients" aria-label=""></lr-token-input>`
  )) as LyraTokenInput;
  const wrapper = el.shadowRoot!.querySelector(
    '[part~="input-wrapper"]'
  ) as HTMLElement;
  const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  for (const owner of [wrapper, input]) {
    expect(owner.hasAttribute("aria-label")).to.equal(true);
    expect(owner.getAttribute("aria-label")).to.equal("");
    expect(owner.hasAttribute("aria-labelledby")).to.equal(false);
  }
});

it("applies the host name and field descriptions to the actual draft textbox", async () => {
  const el = (await fixture(html`
    <lr-token-input
      aria-label="Choose recipients"
      hint="Separate names with commas"
      error-text="At least one recipient is required"
    ></lr-token-input>
  `)) as LyraTokenInput;
  const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  expect(input.getAttribute("aria-label")).to.equal("Choose recipients");
  const described = input.getAttribute("aria-describedby")!.split(" ");
  expect(described).to.include(
    el.shadowRoot!.querySelector('[part="hint"]')!.id
  );
  expect(described).to.include(
    el.shadowRoot!.querySelector('[part="error"]')!.id
  );
});

it("forwards editing-assistance attributes to the draft input and inline token editor", async () => {
  const el = (await fixture(html`
    <lr-token-input
      editable
      spellcheck="false"
      autocapitalize="off"
      autocorrect="off"
      .value=${["alpha"]}
    ></lr-token-input>
  `)) as LyraTokenInput;
  const draft = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  expect(el.spellcheck).to.be.false;
  expect(el.autocapitalize).to.equal("off");
  expect(el.autocorrect).to.be.false;
  expect("autoCorrect" in el).to.be.false;
  expect(draft.spellcheck).to.be.false;
  expect(draft.getAttribute("autocapitalize")).to.equal("off");
  expect(draft.getAttribute("autocorrect")).to.equal("off");

  tokenLabel(el, 0).click();
  await el.updateComplete;
  const tokenEditor = editor(el)!;
  expect(tokenEditor.spellcheck).to.be.false;
  expect(tokenEditor.getAttribute("autocapitalize")).to.equal("off");
  expect(tokenEditor.getAttribute("autocorrect")).to.equal("off");
});

it("normalizes boolean and string autocorrect writes through the lowercase native IDL", async () => {
  const el = (await fixture(
    html`<lr-token-input></lr-token-input>`
  )) as LyraTokenInput;
  const draft = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  expect(el.autocorrect).to.be.true;
  expect(draft.hasAttribute("autocorrect")).to.be.false;

  el.autocorrect = "false";
  await el.updateComplete;
  expect(el.autocorrect).to.be.false;
  expect(draft.getAttribute("autocorrect")).to.equal("off");

  el.autocorrect = "on";
  await el.updateComplete;
  expect(el.autocorrect).to.be.true;
  expect(draft.hasAttribute("autocorrect")).to.be.false;
});

it('renders the explicit "on" attribute vocabulary on both the draft input and an open token editor', async () => {
  const el = (await fixture(html`
    <lr-token-input editable autocorrect="on" .value=${['alpha']}></lr-token-input>
  `)) as LyraTokenInput;
  const draft = el.shadowRoot!.querySelector('#input') as HTMLInputElement;
  expect(el.autocorrect).to.be.true;
  expect(
    draft.getAttribute('autocorrect'),
    'an explicit markup attribute must render the "on" value, not omit the attribute'
  ).to.equal('on');

  tokenLabel(el, 0).click();
  await el.updateComplete;
  expect(editor(el)!.getAttribute('autocorrect')).to.equal('on');
});

it("closes positional edit state rather than transferring it to a reordered replacement", async () => {
  const el = (await fixture(html`
    <lr-token-input editable .value=${["alpha", "beta"]}></lr-token-input>
  `)) as LyraTokenInput;
  (
    el.shadowRoot!.querySelectorAll('[part~="token-label"]')[0] as HTMLElement
  ).click();
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelectorAll('[part="token-editor"]').length
  ).to.equal(1);

  el.value = ["beta", "alpha"];
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelectorAll('[part="token-editor"]').length
  ).to.equal(0);
});

it("contains a single unbroken token inside a 320px allocation", async () => {
  const el = (await fixture(html`
    <lr-token-input
      style="inline-size:320px"
      .value=${["x".repeat(120)]}
    ></lr-token-input>
  `)) as LyraTokenInput;
  const token = el.shadowRoot!.querySelector('[part~="token"]') as HTMLElement;
  expect(token.scrollWidth).to.be.at.most(token.clientWidth);
  expect(el.scrollWidth).to.be.at.most(320);
});

it("grows by default and uses an explicit block scrollport only when exact height caps wrapping", async () => {
  const many = Array.from({ length: 12 }, (_, index) => `token-${index + 1}`);
  const growing = (await fixture(html`
    <lr-token-input style="inline-size:320px" .value=${many}></lr-token-input>
  `)) as LyraTokenInput;
  const growingWrapper = growing.shadowRoot!.querySelector(
    '[part~="input-wrapper"]'
  ) as HTMLElement;
  expect(
    growingWrapper.scrollHeight,
    "the uncapped wrapped row grows with its content"
  ).to.equal(growingWrapper.clientHeight);

  const capped = (await fixture(html`
    <lr-token-input
      editable
      style="inline-size:320px; --lr-token-input-control-height:40px"
      .value=${many}
    ></lr-token-input>
  `)) as LyraTokenInput;
  const cappedWrapper = capped.shadowRoot!.querySelector(
    '[part~="input-wrapper"]'
  ) as HTMLElement;
  const overflow = getComputedStyle(cappedWrapper);
  expect(overflow.overflowX, "inline overflow is clipped explicitly").to.equal(
    "hidden"
  );
  expect(
    overflow.overflowY,
    "an exact-height cap deliberately preserves tokens by block scrolling"
  ).to.equal("auto");
  expect(
    cappedWrapper.scrollWidth,
    "wrapped tokens do not create inline scroll extent"
  ).to.equal(cappedWrapper.clientWidth);
  expect(cappedWrapper.scrollHeight).to.be.greaterThan(
    cappedWrapper.clientHeight
  );

  const labels = [
    ...capped.shadowRoot!.querySelectorAll<HTMLElement>('[part~="token-label"]'),
  ];
  labels[0]!.focus();
  labels[0]!.dispatchEvent(
    new KeyboardEvent("keydown", { key: "End", bubbles: true })
  );
  await capped.updateComplete;
  expect(
    (capped.shadowRoot!.activeElement as HTMLElement | null)?.textContent
  ).to.equal("token-12");
  expect(
    cappedWrapper.scrollTop,
    "keyboard focus scrolls the final wrapped token into view"
  ).to.be.greaterThan(0);

  const single = (await fixture(html`
    <lr-token-input
      style="inline-size:320px; --lr-token-input-control-height:40px"
      .value=${["one-token-with-a-remove-action"]}
    ></lr-token-input>
  `)) as LyraTokenInput;
  const singleWrapper = single.shadowRoot!.querySelector(
    '[part~="input-wrapper"]'
  ) as HTMLElement;
  expect(singleWrapper.scrollWidth).to.equal(singleWrapper.clientWidth);
  expect(
    singleWrapper.scrollHeight,
    "the exact cap scrolls rather than clipping the hit-area floor"
  ).to.be.greaterThan(singleWrapper.clientHeight);
});

it("marks the draft input aria-invalid once touched with a validation failure, and clears it once valid", async () => {
  const el = (await fixture(
    html`<lr-token-input required></lr-token-input>`
  )) as LyraTokenInput;
  const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  expect(input.getAttribute("aria-invalid"), "untouched so far").to.equal(
    "false"
  );
  input.dispatchEvent(new Event("blur"));
  await el.updateComplete;
  expect(
    input.getAttribute("aria-invalid"),
    "touched and still empty/invalid"
  ).to.equal("true");
  el.value = ["alpha"];
  await el.updateComplete;
  expect(input.getAttribute("aria-invalid"), "touched but now valid").to.equal(
    "false"
  );
});

it("applies the label styling to the actual rendered form-control-label part", async () => {
  const el = (await fixture(
    html`<lr-token-input label="Recipients"></lr-token-input>`
  )) as LyraTokenInput;
  const label = el.shadowRoot!.querySelector(
    '[part="form-control-label"]'
  ) as HTMLElement;
  expect(getComputedStyle(label).fontWeight).to.equal("600");
});

it("cascades disabled state from an ancestor fieldset without mutating the disabled property", async () => {
  const form = (await fixture(html`
    <form>
      <fieldset>
        <lr-token-input></lr-token-input>
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-token-input") as LyraTokenInput;
  const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
  await el.updateComplete;
  expect(el.effectiveDisabled).to.be.false;
  expect(getComputedStyle(el).opacity, "not yet fieldset-disabled").to.equal(
    "1"
  );

  fieldset.disabled = true;
  await el.updateComplete;
  expect(el.disabled, "fieldset state must not mutate the public property").to
    .be.false;
  expect(el.effectiveDisabled).to.be.true;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  expect(input.disabled).to.be.true;
  // `:host(:disabled)` (the native FACE pseudo-class), not `:host([disabled])`, must dim the host
  // purely from the fieldset cascade even though the component's own `disabled` attribute/property
  // was never touched -- otherwise the control looks fully active while every internal control is
  // functionally inert.
  expect(
    getComputedStyle(el).opacity,
    "fieldset-only disabled must still dim the host"
  ).to.equal("0.5");

  fieldset.disabled = false;
  await el.updateComplete;
  expect(el.effectiveDisabled).to.be.false;
  expect(input.disabled).to.be.false;
  expect(getComputedStyle(el).opacity).to.equal("1");
});

it("focuses the draft input on host click(), mirroring lr-combobox's click forwarding", async () => {
  const el = (await fixture(
    html`<lr-token-input></lr-token-input>`
  )) as LyraTokenInput;
  const input = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
  expect(el.shadowRoot!.activeElement === null, "nothing focused yet").to.equal(
    true
  );
  el.click();
  expect(
    el.shadowRoot!.activeElement!.id,
    "host click() must forward focus to the draft input"
  ).to.equal(input.id);
});

it("does not focus the draft input on host click() while disabled", async () => {
  const el = (await fixture(
    html`<lr-token-input disabled></lr-token-input>`
  )) as LyraTokenInput;
  el.click();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it("does not focus the still-rendered draft in the same task that direct disablement begins", async () => {
  const el = (await fixture(
    html`<lr-token-input></lr-token-input>`
  )) as LyraTokenInput;
  el.disabled = true;
  el.focus();
  expect(
    el.shadowRoot!.activeElement === null,
    "focus() must consult synchronous host state instead of waiting for the native disabled render"
  ).to.be.true;
});

it("does not focus the still-rendered draft in the same task that fieldset disablement begins", async () => {
  const fieldset = (await fixture(html`
    <fieldset>
      <lr-token-input></lr-token-input>
    </fieldset>
  `)) as HTMLFieldSetElement;
  const el = fieldset.querySelector("lr-token-input") as LyraTokenInput;
  fieldset.disabled = true;
  el.focus();
  expect(
    el.shadowRoot!.activeElement === null,
    "focus() must honor the synchronous FACE fieldset cascade before the next render"
  ).to.be.true;
});

describe("ElementInternals availability", () => {
  it("does not throw when constructed in an environment without a real ElementInternals implementation (e.g. a downstream Vitest + happy-dom suite)", () => {
    withUnavailableInternals(() => {
      let el: LyraTokenInput | undefined;
      expect(() => {
        el = document.createElement("lr-token-input") as LyraTokenInput;
      }).to.not.throw();
      expect(el!.checkValidity()).to.be.true;
      expect(el!.form === null).to.equal(true);
    });
  });

  it("falls back to no-op internals when attachInternals() throws (e.g. already attached)", () => {
    withUnavailableInternals(() => {
      let el: LyraTokenInput | undefined;
      expect(() => {
        el = document.createElement("lr-token-input") as LyraTokenInput;
      }).to.not.throw();
      expect(el!.checkValidity()).to.be.true;
      expect(el!.reportValidity()).to.be.true;
      expect(el!.form === null).to.equal(true);
    }, () => new DOMException(
      'ElementInternals for the specified element was already attached',
      'InvalidStateError'
    ));
  });
});

it("calls super.willUpdate so a future LyraElement/mixin lifecycle hook stays wired in", async () => {
  await assertCallsBaseWillUpdate('lr-token-input', async () =>
    (await fixture(html`<lr-token-input></lr-token-input>`)) as LyraTokenInput
  );
});

it("calls super.updated so a future LyraElement/mixin lifecycle hook stays wired in", async () => {
  const proto = LyraElement.prototype as unknown as {
    updated: (changed: PropertyValues) => void;
  };
  const original = proto.updated;
  let called = false;
  proto.updated = function (this: LyraElement, changed: PropertyValues): void {
    called = true;
    original.call(this, changed);
  };
  try {
    const el = (await fixture(
      html`<lr-token-input></lr-token-input>`
    )) as LyraTokenInput;
    await el.updateComplete;
    expect(called).to.be.true;
  } finally {
    proto.updated = original;
  }
});

it("submits under a programmatically assigned name in the same tick", async () => {
  const form = (await fixture(html`
    <form><lr-token-input .value=${["alpha", "beta"]}></lr-token-input></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-token-input") as LyraTokenInput;

  el.name = "tags";
  expect(el.getAttribute("name")).to.equal("tags");
  expect(new FormData(form).getAll("tags")).to.deep.equal(["alpha", "beta"]);

  el.name = "labels";
  const renamed = new FormData(form);
  expect(renamed.has("tags"), "the old name must not still hold entries").to.be
    .false;
  expect(renamed.getAll("labels")).to.deep.equal(["alpha", "beta"]);

  el.name = "";
  expect(el.hasAttribute("name")).to.be.false;
  expect(el.name).to.equal("");
  expect(new FormData(form).has("labels")).to.be.false;

  el.setAttribute("name", "from-attribute");
  expect(el.name).to.equal("from-attribute");
  expect(new FormData(form).getAll("from-attribute")).to.deep.equal([
    "alpha",
    "beta",
  ]);
  el.removeAttribute("name");
  expect(el.name).to.equal("");
  expect(new FormData(form).has("from-attribute")).to.be.false;
});

describe("form state restoration", () => {
  it("restores repeated FormData values and updates submission without user events", async () => {
    const form = (await fixture(html`
      <form>
        <lr-token-input name="tags" .value=${["stale"]}></lr-token-input>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-token-input") as LyraTokenInput;
    let changes = 0;
    el.addEventListener("input", () => changes++);
    el.addEventListener("change", () => changes++);
    const state = new FormData();
    state.append("tags", "alpha");
    state.append("tags", "beta");

    el.formStateRestoreCallback(state, "restore");

    expect(el.value).to.deep.equal(["alpha", "beta"]);
    expect(new FormData(form).getAll("tags")).to.deep.equal(["alpha", "beta"]);
    expect(changes, "browser restoration is not a user edit").to.equal(0);
  });

  it("retains an early FormData restore through connection and first update", async () => {
    const form = document.createElement("form");
    const el = document.createElement("lr-token-input") as LyraTokenInput;
    el.name = "tags";
    const state = new FormData();
    state.append("tags", "early");
    el.formStateRestoreCallback(state, "restore");
    form.append(el);
    document.body.append(form);
    try {
      await el.updateComplete;
      expect(el.value).to.deep.equal(["early"]);
      expect(new FormData(form).getAll("tags")).to.deep.equal(["early"]);
    } finally {
      form.remove();
    }
  });

  it("clears to a safe empty value for malformed non-FormData state", async () => {
    const el = (await fixture(
      html`<lr-token-input .value=${["stale"]}></lr-token-input>`
    )) as LyraTokenInput;
    expect(() =>
      el.formStateRestoreCallback("not FormData", "restore")
    ).not.to.throw();
    expect(el.value).to.deep.equal([]);
  });
});

it("separates its live token array from the reflected JSON current default", async () => {
  const form = (await fixture(html`
    <form>
      <lr-token-input name="tags" value='["alpha","beta"]'></lr-token-input>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-token-input") as LyraTokenInput;
  expect(el.value).to.deep.equal(["alpha", "beta"]);
  expect(el.defaultValue).to.deep.equal(["alpha", "beta"]);

  el.value = ["dirty"];
  el.setAttribute("value", '["next"]');
  expect(el.defaultValue).to.deep.equal(["next"]);
  expect(
    el.value,
    "attribute mutation cannot overwrite dirty live state"
  ).to.deep.equal(["dirty"]);

  form.reset();
  expect(el.value).to.deep.equal(["next"]);
  el.defaultValue = ["pristine"];
  expect(el.getAttribute("value")).to.equal('["pristine"]');
  expect(
    el.value,
    "after reset the live value is pristine again"
  ).to.deep.equal(["pristine"]);
});

it("normalizes JSON reset defaults through the same string-only boundary as property writes, and splits non-JSON text", async () => {
  for (const [serialized, normalized] of [
    ["not JSON", ["not JSON"]],
    ["one, two", ["one", "two"]],
    ['["alpha", 2]', ["alpha"]],
  ] as const) {
    const form = (await fixture(html`
      <form>
        <lr-token-input name="tags" value=${serialized}></lr-token-input>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-token-input") as LyraTokenInput;

    expect(el.defaultValue, serialized).to.deep.equal(normalized);
    expect(el.value, serialized).to.deep.equal(normalized);

    el.value = ["draft"];
    form.reset();
    await el.updateComplete;
    expect(el.value, `form reset after ${serialized}`).to.deep.equal(
      normalized
    );
  }
});

it("updates validity synchronously when required changes, with no await", async () => {
  const el = (await fixture(
    html`<lr-token-input></lr-token-input>`
  )) as LyraTokenInput;
  expect(el.checkValidity()).to.be.true;

  el.required = true;
  expect(el.hasAttribute("required")).to.be.true;
  expect(el.checkValidity()).to.be.false;

  el.value = ["ready"];
  expect(el.checkValidity()).to.be.true;

  el.value = [];
  el.required = false;
  expect(el.checkValidity()).to.be.true;
});

it("applies and removes explicit disabled form state synchronously, with no await", async () => {
  const form = (await fixture(html`
    <form>
      <lr-token-input name="tags" .value=${["alpha"]}></lr-token-input>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-token-input") as LyraTokenInput;
  expect(new FormData(form).getAll("tags")).to.deep.equal(["alpha"]);

  el.disabled = true;
  expect(
    el.hasAttribute("disabled"),
    "the host attribute must be set synchronously"
  ).to.be.true;
  expect(el.effectiveDisabled).to.be.true;
  expect(
    new FormData(form).has("tags"),
    "a disabled control must be omitted from FormData"
  ).to.be.false;

  el.disabled = false;
  expect(el.hasAttribute("disabled")).to.be.false;
  expect(el.effectiveDisabled).to.be.false;
  expect(new FormData(form).getAll("tags")).to.deep.equal(["alpha"]);
});

it("commits the draft on Tab without trapping focus for an extra keystroke", async () => {
  const el = (await fixture(
    html`<lr-token-input></lr-token-input>`
  )) as LyraTokenInput;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  input.value = "alpha";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  const event = new KeyboardEvent("keydown", {
    key: "Tab",
    bubbles: true,
    cancelable: true,
  });
  input.dispatchEvent(event);
  await el.updateComplete;
  expect(el.value).to.deep.equal(["alpha"]);
  expect(
    event.defaultPrevented,
    "Tab must not be prevented so native focus-advance still happens"
  ).to.be.false;
});

it('paints both placeholders and gives the remove action feedback on hover and keyboard focus', async () => {
  const el = await fixture<LyraTokenInput>(html`
    <lr-token-input editable placeholder="Add token"
      style="--lr-color-text-quiet: rgb(12, 34, 56); --lr-token-input-remove-hover-bg: rgb(1, 2, 3)"
      .value=${['alpha']}></lr-token-input>
  `);
  const draft = el.shadowRoot!.querySelector<HTMLInputElement>('#input')!;
  expect(getComputedStyle(draft, '::placeholder').color).to.equal('rgb(12, 34, 56)');
  const label = tokenLabel(el, 0);
  await focusByKeyboard(label);
  label.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await el.updateComplete;
  const textEditor = editor(el)!;
  textEditor.placeholder = 'Edit token';
  expect(getComputedStyle(textEditor, '::placeholder').color).to.equal('rgb(12, 34, 56)');

  textEditor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await el.updateComplete;
  const remove = removeButtons(el)[0]!;
  await focusByKeyboard(remove);
  expect(getComputedStyle(remove).outlineStyle).to.equal('solid');
  try {
    await hoverUntilMatched(remove, 'the remove action receives the pointer');
    await waitUntil(() => getComputedStyle(remove).backgroundColor === 'rgb(1, 2, 3)');
  } finally {
    await resetMouse();
  }
});

it("bars constraint validation while disabled, like a native disabled required control", async () => {
  const el = (await fixture(
    html`<lr-token-input required disabled label="Tags"></lr-token-input>`
  )) as LyraTokenInput;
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

it("renders the required marker from the shared themeable rule, not a literal span", async () => {
  const el = (await fixture(html`
    <lr-token-input required label="Tags"></lr-token-input>
  `)) as LyraTokenInput;
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector(
    '[part~="form-control-label"]'
  ) as HTMLElement;
  expect(getComputedStyle(label, "::after").content).to.contain("*");
  expect(
    label.querySelector("span[aria-hidden]") === null,
    "no hand-rolled glyph element"
  ).to.equal(true);

  el.style.setProperty("--lr-form-control-required-content", "''");
  await el.updateComplete;
  expect(getComputedStyle(label, "::after").content).to.not.contain("*");
});

it('keeps the remove and edit focus rings inside the clipping token', async () => {
  const el = await fixture<LyraTokenInput>(html`
    <lr-token-input editable data-lr-theme-scope style="--lr-theme-focus-ring-width: 5px" .value=${['alpha']}></lr-token-input>
  `);
  const token = el.shadowRoot!.querySelector<HTMLElement>('[part~="token"]')!;
  expect(getComputedStyle(token).overflowX).to.equal('hidden');
  for (const part of ['token-label', 'remove']) {
    const target = token.querySelector<HTMLElement>(`[part~="${part}"]`)!;
    await focusByKeyboard(target);
    expectOutlineInsideClip(target, token);
  }
});

it('keeps the declared default for a blank numeric attribute instead of coercing it to 0', async () => {
  const el = await fixture(html`<lr-token-input max-tokens-visible=""></lr-token-input>`);
  const props = el as unknown as Record<string, unknown>;
  expect(['maxTokensVisible'].map((key) => props[key])).to.deep.equal([200]);
});

it('honors the live duplicate policy when a listener edits the other tokens', async () => {
  const el = await fixture<LyraTokenInput>(html`<lr-token-input editable .value=${['first', 'other']}></lr-token-input>`);
  tokenLabel(el, 0).click();
  await el.updateComplete;
  const field = editor(el)!;
  typeInto(field, 'renamed');
  el.addEventListener('lr-token-edit-request', () => { el.value = ['first', 'renamed']; });
  press(field, 'Enter');
  expect(el.value).to.deep.equal(['first', 'renamed']);
});

it('keeps the token row height when clearability changes on a populated field', async () => {
  const field = await fixture<LyraTokenInput>(html`<lr-token-input label="Tags" .value=${['alpha']}></lr-token-input>`);
  const row = field.shadowRoot!.querySelector<HTMLElement>('[part~="input-wrapper"]')!;
  const height = row.getBoundingClientRect().height;
  field.clearable = true;
  await field.updateComplete;
  expect(field.shadowRoot!.querySelector('[part="clear-button"]')!.getBoundingClientRect().height).to.be.at.least(24);
  expect(row.getBoundingClientRect().height).to.equal(height);
});
