import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { describeBooleanToggleFormContracts } from '../../../../test/contracts/boolean-toggle-form.js';
import { assertInvalidAlias } from '../../../../test/contracts/invalid-alias.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-checkbox.js';
import type { LyraCheckbox } from '../../lr-checkbox.js';

describeBooleanToggleFormContracts({
  tagName: 'lr-checkbox',
  role: 'checkbox',
  ownerPart: 'checkbox',
  focusPartTokens: ['base', 'checkbox'],
});

it("emits one cancelable lr-invalid alias when a validity check fails", async () => {
  const el = (await fixture(
    html`<lr-checkbox required>Accept</lr-checkbox>`
  )) as LyraCheckbox;
  assertInvalidAlias(el);
});

it("cancels the native invalid event when the lr-invalid alias is cancelled", async () => {
  const el = (await fixture(
    html`<lr-checkbox required>Accept</lr-checkbox>`
  )) as LyraCheckbox;
  assertInvalidAlias(el, { alias: 'cancel', native: 'cancelled' });
});

it("reflects the pinned Web Awesome value property", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  el.value = "newsletter";
  await el.updateComplete;
  expect(el.getAttribute("value")).to.equal("newsletter");
});

it("ignores repeated Space keydown events", async () => {
  const el = (await fixture(
    html`<lr-checkbox checked>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  let changes = 0;
  el.addEventListener("lr-change", () => (changes += 1));

  const repeatedSpace = new KeyboardEvent("keydown", {
    key: " ",
    bubbles: true,
    cancelable: true,
    repeat: true,
  });
  base.dispatchEvent(repeatedSpace);
  expect(changes).to.equal(0);
  expect(repeatedSpace.defaultPrevented).to.be.false;
  expect(el.checked).to.be.true;
});

it("accepts WA hint and Shoelace help-text spellings on one accessible hint surface", async () => {
  const wa = (await fixture(
    html`<lr-checkbox hint="WA hint">Choice</lr-checkbox>`
  )) as LyraCheckbox;
  const sl = (await fixture(
    html` <lr-checkbox help-text="Shoelace hint">Choice</lr-checkbox> `
  )) as LyraCheckbox & {
    helpText: string;
  };
  const slotted = (await fixture(html`
    <lr-checkbox>
      Choice
      <span slot="help-text">Slotted help</span>
    </lr-checkbox>
  `)) as LyraCheckbox;

  for (const [el, text] of [
    [wa, "WA hint"],
    [sl, "Shoelace hint"],
    [slotted, "Slotted help"],
  ] as const) {
    await el.updateComplete;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    const control = el.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement & {
      ariaDescribedByElements?: Element[] | null;
    };
    expect(hint.hidden, text).to.be.false;
    const distributed = [...hint.querySelectorAll("slot")]
      .flatMap((slot) => slot.assignedNodes({ flatten: true }))
      .map((node) => node.textContent ?? "")
      .join("");
    expect(`${hint.textContent ?? ""}${distributed}`, text).to.contain(text);
    if (Reflect.has(control, "ariaDescribedByElements")) {
      expect(
        control.ariaDescribedByElements,
        `${text} relationship`
      ).to.include(hint);
    } else {
      expect(
        control.getAttribute("aria-describedby"),
        `${text} fallback`
      ).to.contain(hint.id);
    }
    await expect(el).to.be.accessible();
  }
});

it("renders static error text in the standard form-control frame and describes the checkbox", async () => {
  const el = (await fixture(html`
    <lr-checkbox
      error-text="Accept the terms before continuing"
      hint="Required for registration"
    >
      Accept terms
    </lr-checkbox>
  `)) as LyraCheckbox;
  const frame = el.shadowRoot!.querySelector<HTMLElement>(
    '[part="form-control"]'
  );
  const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
  const control = el.shadowRoot!.querySelector<HTMLElement>(
    '[part~="base"]'
  ) as HTMLElement & {
    ariaDescribedByElements?: Element[] | null;
  };

  expect(frame?.getAttribute("part")).to.equal("form-control");
  expect(error.hidden).to.be.false;
  expect(error.textContent?.trim()).to.equal(
    "Accept the terms before continuing"
  );
  expect(control.getAttribute("aria-invalid")).to.equal("true");
  expect(
    el.checkValidity(),
    "visible consumer error chrome does not rewrite FACE validity"
  ).to.be.true;
  if (Reflect.has(control, "ariaDescribedByElements")) {
    const ids = (control.ariaDescribedByElements ?? []).map(
      (element) => element.id
    );
    expect(ids).to.include.members(["checkbox-error", "checkbox-hint"]);
  } else {
    expect(control.getAttribute("aria-describedby")).to.equal(
      "checkbox-error checkbox-hint"
    );
  }
  await expect(el).to.be.accessible();
});

it("tracks slotted error content added and removed after mount", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Accept terms</lr-checkbox>`
  )) as LyraCheckbox;
  const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
  const errorSlot = error.querySelector<HTMLSlotElement>('slot[name="error"]')!;
  const control = el.shadowRoot!.querySelector<HTMLElement>(
    '[part~="base"]'
  ) as HTMLElement & {
    ariaDescribedByElements?: Element[] | null;
  };
  expect(error.hidden).to.be.true;

  const added = oneEvent(errorSlot, "slotchange");
  const message = document.createElement("span");
  message.slot = "error";
  message.textContent = "You must accept the terms";
  el.append(message);
  await added;
  await el.updateComplete;

  expect(error.hidden).to.be.false;
  expect(control.getAttribute("aria-invalid")).to.equal("true");
  if (Reflect.has(control, "ariaDescribedByElements")) {
    expect(
      (control.ariaDescribedByElements ?? []).map((element) => element.id)
    ).to.include("checkbox-error");
  } else {
    expect(control.getAttribute("aria-describedby")).to.contain(
      "checkbox-error"
    );
  }

  const removed = oneEvent(errorSlot, "slotchange");
  message.remove();
  await removed;
  await el.updateComplete;

  expect(error.hidden).to.be.true;
  expect(control.getAttribute("aria-invalid")).to.equal("false");
  if (Reflect.has(control, "ariaDescribedByElements")) {
    expect(
      (control.ariaDescribedByElements ?? []).map((element) => element.id)
    ).to.not.include("checkbox-error");
  } else {
    expect(control.getAttribute("aria-describedby") ?? "").to.not.contain(
      "checkbox-error"
    );
  }
});

it("exports additive WA/Shoelace control and state part aliases", async () => {
  const checked = (await fixture(
    html`<lr-checkbox checked>Checked</lr-checkbox>`
  )) as LyraCheckbox;
  const control = checked.shadowRoot!.querySelector(
    '[part~="control"]'
  ) as HTMLElement;
  const checkedIcon = checked.shadowRoot!.querySelector(
    '[part~="checked-icon"]'
  ) as SVGElement;
  expect(control.getAttribute("part")!.split(/\s+/)).to.include.members([
    "box",
    "control",
    "control--checked",
  ]);
  expect(checkedIcon.getAttribute("part")!.split(/\s+/)).to.include.members([
    "checkmark",
    "checked-icon",
  ]);

  checked.indeterminate = true;
  await checked.updateComplete;
  const mixedControl = checked.shadowRoot!.querySelector(
    '[part~="control"]'
  ) as HTMLElement;
  const mixedIcon = checked.shadowRoot!.querySelector(
    '[part~="indeterminate-icon"]'
  ) as SVGElement;
  expect(mixedControl.getAttribute("part")!.split(/\s+/)).to.include(
    "control--indeterminate"
  );
  expect(mixedIcon.getAttribute("part")!.split(/\s+/)).to.include.members([
    "checkmark",
    "indeterminate-icon",
  ]);
});

it("does not treat fictional default-checked as a reset-default alias", async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  let form: HTMLFormElement;
  try {
    form = (await fixture(html`
      <form><lr-checkbox default-checked>Choice</lr-checkbox></form>
    `)) as HTMLFormElement;
  } finally {
    console.warn = originalWarn;
  }
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  await el.updateComplete;
  expect(el.checked).to.be.false;
  expect(el.defaultChecked).to.be.false;

  el.checked = true;
  form.reset();
  expect(el.checked, "only canonical checked/defaultChecked controls reset").to
    .be.false;
});

it("emits exactly one native Event pair and one prefixed alias pair for user toggles", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const observed: Array<{ name: string; event: Event }> = [];
  for (const name of ["input", "lr-input", "change", "lr-change"]) {
    el.addEventListener(name, (event) => {
      observed.push({ name, event });
      expect(event.bubbles, `${name} bubbles`).to.be.true;
      expect(event.composed, `${name} is composed`).to.be.true;
    });
  }

  base.click();

  expect(observed.map(({ name }) => name)).to.deep.equal([
    "input",
    "lr-input",
    "change",
    "lr-change",
  ]);
  const [nativeInput, aliasInput, nativeChange] = observed;
  if (!nativeInput || !aliasInput || !nativeChange) {
    throw new Error('The checkbox event sequence was incomplete.');
  }
  expect(nativeInput.event.constructor === Event).to.be.true;
  expect(nativeChange.event.constructor === Event).to.be.true;
  expect(nativeInput.event.target === el && nativeChange.event.target === el).to.be.true;
  expect(aliasInput.event instanceof CustomEvent).to.be.true;
  expect((aliasInput.event as CustomEvent).detail).to.deep.equal({
    checked: true,
    value: "on",
  });
});

it("hides the label part when the default slot has no real content", async () => {
  const el = (await fixture(html`<lr-checkbox></lr-checkbox>`)) as LyraCheckbox;
  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  expect(label.hidden).to.be.true;
});

it("keeps the server-first label visible through hydration and collapses an empty one after it", async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const mount = (text: string) => {
    const el = container.ownerDocument.createElement("lr-checkbox") as LyraCheckbox;
    if (!text) el.setAttribute("aria-label", "Pin");
    // A pre-existing shadow root is what the declarative-shadow-DOM parser supplies before a
    // server-rendered element's first connectedCallback().
    el.attachShadow({ mode: "open" });
    if (text) el.append(container.ownerDocument.createTextNode(text));
    container.append(el);
    return el;
  };
  const labelled = mount("Accept terms");
  const empty = mount("");
  await Promise.all([labelled.updateComplete, empty.updateComplete]);
  const label = (el: LyraCheckbox) => el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  expect([label(labelled).hidden, label(empty).hidden]).to.deep.equal([false, false]);

  await waitUntil(() => label(empty).hidden);
  expect(label(labelled).hidden).to.be.false;
});

it("shows the label part for plain slotted text (a text node, not an element)", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Accept terms</lr-checkbox>`
  )) as LyraCheckbox;
  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  expect(label.hidden).to.be.false;
});

it("reflects a click toggle in FormData synchronously, with no await", async () => {
  const form = (await fixture(html`
    <form><lr-checkbox name="notify" value="yes">Notify me</lr-checkbox></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

  base.click();
  expect(new FormData(form).get("notify")).to.equal("yes");

  base.click();
  expect(new FormData(form).get("notify")).to.equal(null);
});

it("reflects a keyboard toggle in FormData synchronously, with no await", async () => {
  const form = (await fixture(html`
    <form><lr-checkbox name="notify" value="yes">Notify me</lr-checkbox></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

  base.dispatchEvent(
    new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true })
  );
  expect(new FormData(form).get("notify")).to.equal("yes");
});

it("does not force focus when the native invalid event is canceled", async () => {
  const form = (await fixture(html`
    <form>
      <button type="button" id="cancel-sentinel">Before</button>
      <lr-checkbox name="terms" required>Agree</lr-checkbox>
    </form>
  `)) as HTMLFormElement;
  const sentinel = form.querySelector("button") as HTMLButtonElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  el.addEventListener("invalid", (event) => event.preventDefault());

  sentinel.focus();
  expect(el.reportValidity()).to.be.false;
  expect(document.activeElement?.localName).to.equal("button");
  expect((document.activeElement as HTMLElement | null)?.id).to.equal(
    "cancel-sentinel"
  );
  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    undefined
  );
});

it("clears touched invalid styling on form.reset()", async () => {
  const form = (await fixture(html`
    <form><lr-checkbox name="terms" required>Agree</lr-checkbox></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

  base.dispatchEvent(new FocusEvent("blur"));
  await el.updateComplete;
  expect(el.hasAttribute("data-invalid")).to.be.true;
  expect(base.getAttribute("aria-invalid")).to.equal("true");

  form.reset();
  await el.updateComplete;
  expect(el.hasAttribute("data-invalid")).to.be.false;
  expect(base.getAttribute("aria-invalid")).to.equal("false");
});

it("does not mark touched/hasInteracted from a blur caused by the control itself becoming disabled", async () => {
  // Regression test for the same root cause already fixed in
  // <lr-input>'s onBlur, reached here by a different path: <lr-checkbox> has no NATIVE
  // disableable form control to force-blur -- its focus target is a plain `role="checkbox"` span
  // whose own `tabindex` alone would not cause a forced blur (confirmed: a bare `<span tabindex>`
  // does not fire `blur` when its tabindex merely drops from 0 to -1). What DOES force the blur
  // here, confirmed empirically against a minimal reproduction rather than assumed, is that the
  // HOST is a form-associated custom element (`static formAssociated = true` +
  // `attachInternals()`): the browser applies its own "actually disabled" concept to those
  // automatically, independent of whatever is focused inside the shadow tree, and force-blurs a
  // focused descendant the instant the host becomes actually disabled -- exactly like a native
  // disableable control force-blurs itself. That is not a user interaction: onBlur()
  // unconditionally marking `touched`/`hasInteracted` for it was, depending on exactly when in the
  // update cycle the blur landed, capable of reentering an in-flight update and tripping Lit's
  // dev-mode "scheduled an update after an update completed" warning, and would otherwise leave
  // the control primed to read as touched/user-invalid the instant it is re-enabled -- for a state
  // flip nothing observable needed in that instant (a disabled control is barred from validation
  // regardless).
  const el = (await fixture(
    html`<lr-checkbox required>Agree</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const isTouched = () => (el as unknown as { hasInteracted: boolean }).hasInteracted;
  const hasInteracted = () =>
    (el as unknown as { hasInteracted: boolean }).hasInteracted;

  base.focus();
  expect(
    el.shadowRoot!.activeElement === base,
    "precondition: the control is focused"
  ).to.be.true;

  el.disabled = true;
  // The platform's forced blur (confirmed above) fires synchronously inside this property write,
  // so both flags must already read false right here -- before any render/microtask runs.
  expect(isTouched(), "a disable-forced blur must not mark touched").to.be
    .false;
  expect(hasInteracted(), "a disable-forced blur must not mark hasInteracted")
    .to.be.false;
  await el.updateComplete;
  el.disabled = false;
  await el.updateComplete;
  expect(isTouched(), "still not touched after re-enabling").to.be.false;
  expect(hasInteracted(), "still not interacted after re-enabling").to.be.false;

  // A genuine user-driven blur (not caused by disablement) still marks both flags, unchanged.
  base.dispatchEvent(new FocusEvent("blur"));
  expect(isTouched(), "a real blur still marks touched").to.be.true;
  expect(hasInteracted(), "a real blur still marks hasInteracted").to.be.true;
});

it("does not mark touched if an ancestor fieldset disabling a focused control also force-blurs it", async () => {
  // Companion to the test above: the platform's "actually disabled" force-blur for a
  // form-associated custom element's OWN `disabled` attribute is consistent across engines
  // (confirmed above, and by the equivalent lr-input/lr-switch/etc. fixes). Whether an ancestor
  // `<fieldset disabled>` cascading to `formDisabledCallback()` (`_fieldsetDisabled`) ALSO
  // force-blurs a focused descendant is not: confirmed empirically that Chromium does, but
  // Firefox and WebKit do not force-blur for the fieldset-cascade path specifically -- so this
  // asserts the guard's actual regression contract (no forced blur ever marks touched) without
  // assuming which engines produce one. The host's own `disabled` content attribute is never set
  // either way (see the "temporarily disables through a fieldset" test above).
  const form = (await fixture(html`
    <form>
      <fieldset><lr-checkbox required>Agree</lr-checkbox></fieldset>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const isTouched = () => (el as unknown as { hasInteracted: boolean }).hasInteracted;

  base.focus();
  expect(
    el.shadowRoot!.activeElement === base,
    "precondition: the control is focused"
  ).to.be.true;

  fieldset.disabled = true;
  expect(
    el.hasAttribute("disabled"),
    "fieldset disabling never sets the host attribute"
  ).to.be.false;
  expect(isTouched(), "a fieldset-disable-forced blur must not mark touched").to
    .be.false;
  // Not asserted: whether the platform actually blurred `base` -- that itself is engine-dependent
  // (see comment above). The regression this guards against only exists when a blur DOES fire;
  // the assertion above already covers that case correctly whichever way this engine behaves.
});

it("keeps the hint slot marked present when a forwarding slot's assigned text mutates", async () => {
  const wrapper = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const assigned = wrapper.ownerDocument.createTextNode("Hint text");
  wrapper.append(assigned);
  const root = wrapper.attachShadow({ mode: "open" });
  root.innerHTML = `<lr-checkbox><span slot="hint"><slot></slot></span></lr-checkbox>`;
  const el = root.querySelector("lr-checkbox") as LyraCheckbox;
  await el.updateComplete;
  const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
  expect(hint.hasAttribute("hidden"), "the hint chrome renders for the forwarded assignment").to
    .be.false;

  assigned.data = "Updated hint text";
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;
  expect(
    hint.hasAttribute("hidden"),
    "a text mutation deep in the forwarding chain must not hide the hint chrome"
  ).to.be.false;
});

it("does not emit native or prefixed value events for a programmatic .checked assignment", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const fired: string[] = [];
  for (const name of ["input", "lr-input", "change", "lr-change"]) {
    el.addEventListener(name, () => fired.push(name));
  }
  el.checked = true;
  await el.updateComplete;
  expect(fired).to.deep.equal([]);
});

it("exposes --lr-checkbox-box-radius, defaulting to the shared radius calculation", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
  expect(getComputedStyle(box).borderRadius).to.equal("4.8px");
});

it("lets a consumer retune the box corner radius with no ::part(box) rule", async () => {
  const el = (await fixture(
    html`<lr-checkbox style="--lr-checkbox-box-radius: 2px">Label</lr-checkbox>`
  )) as LyraCheckbox;
  const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
  expect(getComputedStyle(box).borderRadius).to.equal("2px");
});

it("is accessible in the default (unchecked, unlabeled) state", async () => {
  const el = (await fixture(
    html`<lr-checkbox aria-label="Subscribe to updates"></lr-checkbox>`
  )) as LyraCheckbox;
  await expect(el).to.be.accessible();
});

it("is accessible in a checked, labeled, required state", async () => {
  const el = (await fixture(
    html`<lr-checkbox checked required>Subscribe to updates</lr-checkbox>`
  )) as LyraCheckbox;
  await expect(el).to.be.accessible();
});

it("is accessible in an indeterminate, labeled state", async () => {
  const el = (await fixture(
    html`<lr-checkbox indeterminate>Select all</lr-checkbox>`
  )) as LyraCheckbox;
  await expect(el).to.be.accessible();
});

it("keeps interactive label content outside the checkbox semantic owner", async () => {
  const el = (await fixture(
    html`<lr-checkbox
      >Accept the <button type="button">Terms of Service</button></lr-checkbox
    >`
  )) as LyraCheckbox;
  const button = el.querySelector("button")!;
  let buttonClicks = 0;
  button.addEventListener("click", () => {
    buttonClicks += 1;
  });

  await expect(el).to.be.accessible();
  button.click();
  expect(buttonClicks).to.equal(1);
  expect(el.checked, "the nested action does not activate the checkbox").to.be
    .false;

  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  label.click();
  expect(el.checked, "ordinary label activation still toggles the checkbox").to
    .be.true;
});

it("inherits --lr-checkbox-label-indent and lets a direct host value remain authoritative", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-checkbox-label-indent: 3rem">
      <lr-checkbox value="a">A</lr-checkbox>
    </div>
  `);
  const el = wrapper.querySelector("lr-checkbox") as LyraCheckbox;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;

  expect(
    label.getBoundingClientRect().left - base.getBoundingClientRect().left
  ).to.be.closeTo(48, 0.5);

  // A component-local value has normal cascade priority over the inherited theme hook.
  el.style.setProperty("--lr-checkbox-label-indent", "4rem");
  expect(
    label.getBoundingClientRect().left - base.getBoundingClientRect().left
  ).to.be.closeTo(64, 0.5);
});

it("shows the hint region when hint content arrives only through the slot", async () => {
  const el = (await fixture(html`
    <lr-checkbox
      >Subscribe<span slot="hint">We never share it</span></lr-checkbox
    >
  `)) as LyraCheckbox;
  await el.updateComplete;
  const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
  expect(hint.hasAttribute("hidden")).to.equal(false);

  el.querySelector('[slot="hint"]')!.remove();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await el.updateComplete;
  expect(hint.hasAttribute("hidden")).to.equal(true);
});

it("wraps an unbroken public label inside a 320px LTR or RTL allocation", async () => {
  const unbroken = "LocalizedCheckboxLabel".repeat(64);
  for (const direction of ["ltr", "rtl"] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div
        dir=${direction}
        style="inline-size: 320px; max-inline-size: 320px; overflow: auto"
      >
        <lr-checkbox style="display: block; max-inline-size: 100%"
          >${unbroken}</lr-checkbox
        >
      </div>
    `);
    const el = wrapper.querySelector("lr-checkbox") as LyraCheckbox;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(
      wrapper.scrollWidth,
      `${direction} wrapper scroll width`
    ).to.be.at.most(wrapper.clientWidth);
    expect(base.scrollWidth, `${direction} base scroll width`).to.be.at.most(
      base.clientWidth
    );
  }
});

it('keeps compact custom-box labels clear of the centered visual box in every size and direction', async () => {
  for (const size of ['2xs', 'xs', 's', 'm', 'l', 'xl']) {
    for (const direction of ['ltr', 'rtl']) {
      const el = await fixture<LyraCheckbox>(html`<lr-checkbox size=${size} dir=${direction}
        hint="Hint" error-text="Error" style="inline-size:320px;--lr-checkbox-box-size:1rem;--lr-checkbox-label-indent:1.5rem"
      >${'A long checkbox label '.repeat(10)}</lr-checkbox>`);
      const box = el.shadowRoot!.querySelector<HTMLElement>('[part~="box"]')!;
      const label = el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
      const owner = el.shadowRoot!.querySelector<HTMLElement>('[role="checkbox"]')!;
      const visual = box.getBoundingClientRect();
      const text = label.getBoundingClientRect();
      expect(direction === 'ltr' ? text.left - visual.right : visual.left - text.right, `${size} ${direction}`).to.be.at.least(7);
      expect(owner.getBoundingClientRect().width).to.be.at.least(24);
      expect(owner.getBoundingClientRect().height).to.be.at.least(24);
      expect(el.scrollWidth).to.be.at.most(el.clientWidth + 1);
    }
  }
});

it('outlines the visible box clear of the label while retaining the compact hit area', async () => {
  for (const direction of ['ltr', 'rtl']) {
    const el = await fixture<LyraCheckbox>(html`<lr-checkbox size="2xs" dir=${direction}>Option</lr-checkbox>`);
    const owner = el.shadowRoot!.querySelector<HTMLElement>('[role="checkbox"]')!;
    const box = el.shadowRoot!.querySelector<HTMLElement>('[part~="box"]')!;
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;

    await focusByKeyboard(owner);

    expect(owner.matches(':focus-visible'), direction).to.be.true;
    expect(owner.getBoundingClientRect().width, direction).to.be.at.least(24);
    expect(owner.getBoundingClientRect().height, direction).to.be.at.least(24);
    expect(getComputedStyle(owner).outlineStyle, direction).to.equal('none');
    const ring = getComputedStyle(box);
    expect(ring.outlineStyle, direction).to.equal('solid');
    const extent = Number.parseFloat(ring.outlineWidth) + Number.parseFloat(ring.outlineOffset);
    const visual = box.getBoundingClientRect();
    const text = label.getBoundingClientRect();
    const gap = direction === 'ltr' ? text.left - visual.right : visual.left - text.right;
    expect(gap, direction).to.be.at.least(extent);
  }
});

it('does not relay focus from a stale checkbox target after same-turn disablement', async () => {
  const el = await fixture<LyraCheckbox>(html`<lr-checkbox>Accept</lr-checkbox>`);
  const control = el.shadowRoot!.querySelector<HTMLElement>('[role="checkbox"]')!;
  let focuses = 0;
  el.addEventListener('focus', () => { focuses++; });
  el.disabled = true;
  control.dispatchEvent(new FocusEvent('focus', { bubbles: true, composed: true }));
  expect(focuses).to.equal(0);

  el.disabled = false;
  await el.updateComplete;
  await focusByKeyboard(control);
  expect(focuses).to.equal(1);
});

it('applies --lr-checkbox-row-min-block-size to the row wrapper', async () => {
  const el = await fixture<LyraCheckbox>(html`<lr-checkbox style="--lr-checkbox-row-min-block-size: 48px">Accept</lr-checkbox>`);
  const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="row"]')!;
  expect(getComputedStyle(row).minBlockSize).to.equal('48px');
  expect(row.getBoundingClientRect().height).to.be.at.least(48);
});
