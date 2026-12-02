import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { assertCallsBaseWillUpdate, withUnavailableInternals } from '../../../../test/contracts/form-lifecycle.js';
import { assertNativeFocusBlurPair } from '../../../../test/contracts/native-focus-blur.js';
import { assertInvalidAlias } from '../../../../test/contracts/invalid-alias.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import "../../lr-checkbox.js";
import type { LyraCheckbox } from "../../lr-checkbox.js";
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";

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

it('defaults to unchecked with role="checkbox" and aria-checked="false"', async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(el.checked).to.be.false;
  expect(base.getAttribute("role")).to.equal("checkbox");
  expect(base.getAttribute("aria-checked")).to.equal("false");
});

it("reflects the pinned Web Awesome value property", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  el.value = "newsletter";
  await el.updateComplete;
  expect(el.getAttribute("value")).to.equal("newsletter");
});

it("keeps live checked out of the default attribute while updating aria-checked", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  el.checked = true;
  await el.updateComplete;
  expect(el.hasAttribute("checked")).to.be.false;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute("aria-checked")).to.equal("true");
});

it("toggles and emits lr-change with detail.checked on click", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

  setTimeout(() => base.click());
  let ev = await oneEvent(el, "lr-change");
  expect(ev.detail.checked).to.be.true;
  expect(el.checked).to.be.true;

  setTimeout(() => base.click());
  ev = await oneEvent(el, "lr-change");
  expect(ev.detail.checked).to.be.false;
  expect(el.checked).to.be.false;
});

it("toggles on Space but not Enter, matching the native checkbox keyboard contract", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

  setTimeout(() =>
    base.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: " ",
        bubbles: true,
        cancelable: true,
      })
    )
  );
  let ev = await oneEvent(el, "lr-change");
  expect(ev.detail.checked).to.be.true;

  let changes = 0;
  el.addEventListener("lr-change", () => (changes += 1));
  const enterEvent = new KeyboardEvent("keydown", {
    key: "Enter",
    bubbles: true,
    cancelable: true,
  });
  base.dispatchEvent(enterEvent);
  expect(changes).to.equal(0);
  expect(enterEvent.defaultPrevented).to.be.false;
  expect(el.checked).to.be.true;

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

it("preventDefault()s the Space keydown so the page does not scroll", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const ev = new KeyboardEvent("keydown", {
    key: " ",
    bubbles: true,
    cancelable: true,
  });
  base.dispatchEvent(ev);
  expect(ev.defaultPrevented).to.be.true;
});

it("ignores click and keydown activation while disabled, and is not focusable", async () => {
  const el = (await fixture(
    html`<lr-checkbox disabled>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute("tabindex")).to.equal("-1");
  expect(base.getAttribute("aria-disabled")).to.equal("true");

  let fired = false;
  el.addEventListener("lr-change", () => (fired = true));
  base.click();
  base.dispatchEvent(
    new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true })
  );
  expect(fired).to.be.false;
  expect(el.checked).to.be.false;
});

it("is focusable (tabindex 0) when enabled", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute("tabindex")).to.equal("0");
});

it("renders explicit false states for aria-required and aria-disabled", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute("aria-required")).to.equal("false");
  expect(base.getAttribute("aria-disabled")).to.equal("false");
});

it("sets aria-required when required", async () => {
  const el = (await fixture(
    html`<lr-checkbox required>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute("aria-required")).to.equal("true");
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

it('forwards a host aria-label onto the inner role="checkbox" element', async () => {
  const el = (await fixture(
    html`<lr-checkbox aria-label="Subscribe to updates"></lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute("aria-label")).to.equal("Subscribe to updates");
});

it("does not set an empty aria-label on the inner element when the host has none", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.hasAttribute("aria-label")).to.be.false;
});

it("preserves an explicitly empty host aria-label on the internal checkbox role", async () => {
  const el = (await fixture(
    html`<lr-checkbox aria-label="">Visible label</lr-checkbox>`
  )) as LyraCheckbox;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.hasAttribute("aria-label")).to.be.true;
  expect(base.getAttribute("aria-label")).to.equal("");
});

describe("aria-describedby forwarding", () => {
  it('resolves host description ids onto the inner role="checkbox" element', async () => {
    const el = (await fixture(html`
      <div>
        <span id="description"
          >This option is unavailable during maintenance.</span
        >
        <lr-checkbox aria-describedby="description">Advanced mode</lr-checkbox>
      </div>
    `)) as HTMLElement;
    const checkbox = el.querySelector("lr-checkbox") as LyraCheckbox;
    const description = el.querySelector("#description")!;
    const base = checkbox.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement & {
      ariaDescribedByElements?: Element[];
    };
    if (Reflect.has(base, "ariaDescribedByElements")) {
      expect(base.ariaDescribedByElements?.length).to.equal(1);
      expect(base.ariaDescribedByElements?.[0] === description).to.equal(true);
      expect(base.getAttribute("aria-describedby")).to.equal("");
    } else {
      expect(base.getAttribute("aria-describedby")).to.equal("description");
    }
  });

  it("updates forwarding when the host description attribute is added, changed, or removed", async () => {
    const wrapper = await fixture(html`
      <div>
        <span id="first-description">First description</span>
        <span id="second-description">Second description</span>
        <lr-checkbox>Advanced mode</lr-checkbox>
      </div>
    `);
    const checkbox = wrapper.querySelector("lr-checkbox") as LyraCheckbox;
    const first = wrapper.querySelector("#first-description")!;
    const second = wrapper.querySelector("#second-description")!;
    const base = checkbox.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement & {
      ariaDescribedByElements?: Element[];
    };
    expect(base.hasAttribute("aria-describedby")).to.be.false;

    checkbox.setAttribute("aria-describedby", "first-description");
    await checkbox.updateComplete;
    if (Reflect.has(base, "ariaDescribedByElements")) {
      expect(base.ariaDescribedByElements?.length).to.equal(1);
      expect(base.ariaDescribedByElements?.[0] === first).to.equal(true);
    } else {
      expect(base.getAttribute("aria-describedby")).to.equal(
        "first-description"
      );
    }

    checkbox.setAttribute("aria-describedby", "second-description");
    await checkbox.updateComplete;
    if (Reflect.has(base, "ariaDescribedByElements")) {
      expect(base.ariaDescribedByElements?.length).to.equal(1);
      expect(base.ariaDescribedByElements?.[0] === second).to.equal(true);
    } else {
      expect(base.getAttribute("aria-describedby")).to.equal(
        "second-description"
      );
    }

    checkbox.removeAttribute("aria-describedby");
    await checkbox.updateComplete;
    if (Reflect.has(base, "ariaDescribedByElements")) {
      expect(base.ariaDescribedByElements?.length ?? 0).to.equal(0);
    } else {
      expect(base.hasAttribute("aria-describedby")).to.be.false;
    }
  });
});

describe("indeterminate", () => {
  it('reflects aria-checked="mixed" regardless of the underlying checked value', async () => {
    const el = (await fixture(
      html`<lr-checkbox indeterminate>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    expect(base.getAttribute("aria-checked")).to.equal("mixed");

    el.checked = true;
    await el.updateComplete;
    expect(
      base.getAttribute("aria-checked"),
      "indeterminate still wins over checked"
    ).to.equal("mixed");
  });

  it("does not itself affect the checked value", async () => {
    const el = (await fixture(
      html`<lr-checkbox indeterminate>Label</lr-checkbox>`
    )) as LyraCheckbox;
    expect(el.checked).to.be.false;
  });

  it("is cleared by a user toggle (click), matching native input semantics", async () => {
    const el = (await fixture(
      html`<lr-checkbox indeterminate>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

    setTimeout(() => base.click());
    await oneEvent(el, "lr-change");
    expect(el.indeterminate).to.be.false;
    expect(el.checked).to.be.true;
  });

  it("is cleared by a user toggle (keyboard)", async () => {
    const el = (await fixture(
      html`<lr-checkbox indeterminate>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

    setTimeout(() =>
      base.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: " ",
          bubbles: true,
          cancelable: true,
        })
      )
    );
    await oneEvent(el, "lr-change");
    expect(el.indeterminate).to.be.false;
  });

  it("is not cleared by a programmatic checked assignment", async () => {
    const el = (await fixture(
      html`<lr-checkbox indeterminate>Label</lr-checkbox>`
    )) as LyraCheckbox;
    el.checked = true;
    await el.updateComplete;
    expect(el.indeterminate).to.be.true;
  });
});

it("participates in a form: submits value under name only when checked", async () => {
  const form = (await fixture(html`
    <form><lr-checkbox name="notify" value="yes">Notify me</lr-checkbox></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;

  expect(new FormData(form).get("notify")).to.equal(null);

  el.checked = true;
  await el.updateComplete;
  expect(new FormData(form).get("notify")).to.equal("yes");

  el.checked = false;
  await el.updateComplete;
  expect(new FormData(form).get("notify")).to.equal(null);
});

it("updates form value and validity synchronously when checked changes", async () => {
  const form = (await fixture(html`
    <form>
      <lr-checkbox name="notify" value="yes" required>Notify me</lr-checkbox>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;

  expect(el.checkValidity()).to.be.false;

  el.checked = true;
  expect(new FormData(form).get("notify")).to.equal("yes");
  expect(el.checkValidity()).to.be.true;

  el.checked = false;
  expect(new FormData(form).get("notify")).to.equal(null);
  expect(el.checkValidity()).to.be.false;
});

it("updates the submitted value synchronously when value changes", async () => {
  const form = (await fixture(html`
    <form>
      <lr-checkbox name="notify" value="yes" checked>Notify me</lr-checkbox>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;

  el.value = "updated";
  expect(new FormData(form).get("notify")).to.equal("updated");
});

it("updates validity synchronously when required changes", async () => {
  const el = (await fixture(
    html` <lr-checkbox name="terms">Agree</lr-checkbox> `
  )) as LyraCheckbox;

  expect(el.checkValidity()).to.be.true;
  el.required = true;
  expect(el.checkValidity()).to.be.false;
  el.required = false;
  expect(el.checkValidity()).to.be.true;
});

it("submits under a programmatically assigned name in the same tick", async () => {
  const form = (await fixture(html`
    <form><lr-checkbox value="yes" checked>Notify me</lr-checkbox></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;

  el.name = "first";
  expect(el.getAttribute("name")).to.equal("first");
  expect(new FormData(form).get("first")).to.equal("yes");

  el.name = "second";
  const renamed = new FormData(form);
  expect(renamed.has("first")).to.be.false;
  expect(renamed.get("second")).to.equal("yes");

  el.name = "";
  expect(el.hasAttribute("name")).to.be.false;
  expect(el.name).to.equal("");
  expect(new FormData(form).has("second")).to.be.false;

  el.setAttribute("name", "from-attribute");
  expect(el.name).to.equal("from-attribute");
  expect(new FormData(form).get("from-attribute")).to.equal("yes");
  el.removeAttribute("name");
  expect(el.name).to.equal("");
  expect(new FormData(form).has("from-attribute")).to.be.false;
});

it("reflects a click toggle in FormData synchronously, with no await", async () => {
  // Every other form test in this file awaits `updateComplete` (or an
  // `oneEvent`-mediated microtask) before reading `FormData` -- that never
  // exercises whether a *synchronous* reader (e.g. this component's own
  // `lr-change` listener, or a submit handler that reads FormData
  // immediately) sees current data right after the click that changed it.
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

it('uses "on" as the default form value', async () => {
  const form = (await fixture(html`
    <form><lr-checkbox name="notify" checked>Notify me</lr-checkbox></form>
  `)) as HTMLFormElement;
  expect(new FormData(form).get("notify")).to.equal("on");
});

it("blocks a required, unchecked checkbox from submitting the form", async () => {
  const form = (await fixture(html`
    <form><lr-checkbox name="terms" required>Agree</lr-checkbox></form>
  `)) as HTMLFormElement;
  expect(form.reportValidity()).to.be.false;

  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  el.checked = true;
  await el.updateComplete;
  expect(form.reportValidity()).to.be.true;
});

it("focuses its inner control when direct or form submission validation fails", async () => {
  const form = (await fixture(html`
    <form>
      <button type="button" id="sentinel">Before</button>
      <lr-checkbox name="terms" required>Agree</lr-checkbox>
      <button type="submit">Submit</button>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  const sentinel = form.querySelector("#sentinel") as HTMLButtonElement;

  sentinel.focus();
  expect(el.reportValidity()).to.be.false;
  expect(document.activeElement?.localName).to.equal("lr-checkbox");
  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "base checkbox"
  );

  let submits = 0;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submits += 1;
  });
  sentinel.focus();
  form.requestSubmit();
  expect(submits).to.equal(0);
  expect(document.activeElement?.localName).to.equal("lr-checkbox");
  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "base checkbox"
  );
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

it("applies and removes explicit disabled form state synchronously", async () => {
  const form = (await fixture(html`
    <form>
      <lr-checkbox id="submitted" name="notify" value="yes" checked
        >Notify me</lr-checkbox
      >
      <lr-checkbox id="invalid" name="terms" required>Agree</lr-checkbox>
    </form>
  `)) as HTMLFormElement;
  const submitted = form.querySelector("#submitted") as LyraCheckbox;
  const invalid = form.querySelector("#invalid") as LyraCheckbox;

  expect(new FormData(form).get("notify")).to.equal("yes");
  expect(invalid.checkValidity()).to.be.false;

  submitted.disabled = true;
  invalid.disabled = true;
  expect(submitted.hasAttribute("disabled")).to.be.true;
  expect(invalid.hasAttribute("disabled")).to.be.true;
  expect(new FormData(form).has("notify")).to.be.false;
  expect(invalid.checkValidity()).to.be.true;

  submitted.disabled = false;
  invalid.disabled = false;
  expect(submitted.hasAttribute("disabled")).to.be.false;
  expect(invalid.hasAttribute("disabled")).to.be.false;
  expect(new FormData(form).get("notify")).to.equal("yes");
  expect(invalid.checkValidity()).to.be.false;
});

it("restores the declared default checked state on form.reset()", async () => {
  const form = (await fixture(html`
    <form>
      <lr-checkbox name="notify" value="yes" checked required
        >Notify me</lr-checkbox
      >
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  expect(el.checked).to.be.true;

  el.checked = false;
  await el.updateComplete;
  expect(el.checked).to.be.false;
  expect(new FormData(form).get("notify")).to.equal(null);
  expect(el.checkValidity()).to.be.false;

  form.reset();
  expect(el.checked, "reset must restore the declared default, not blank/false")
    .to.be.true;
  expect(new FormData(form).get("notify")).to.equal("yes");
  expect(el.checkValidity()).to.be.true;
});

it("resets to unchecked via form.reset() when no default was declared", async () => {
  const form = (await fixture(html`
    <form><lr-checkbox name="notify">Notify me</lr-checkbox></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  el.checked = true;
  await el.updateComplete;
  expect(new FormData(form).get("notify")).to.equal("on");

  form.reset();
  expect(el.checked).to.be.false;
  expect(new FormData(form).get("notify")).to.equal(null);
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

it("does not turn a pre-connect checked property assignment into the reset default", async () => {
  const form = document.createElement("form");
  const el = document.createElement("lr-checkbox") as LyraCheckbox;
  el.checked = true;
  form.append(el);
  document.body.append(form);
  await el.updateComplete;

  form.reset();
  expect(el.checked).to.be.false;
  form.remove();
});

it("temporarily disables through a fieldset without overwriting the author disabled state", async () => {
  const form = (await fixture(html`
    <form>
      <fieldset>
        <lr-checkbox name="notify" value="yes" checked>Notify me</lr-checkbox>
        <lr-checkbox name="always-disabled" value="yes" checked disabled
          >Always disabled</lr-checkbox
        >
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-checkbox") as LyraCheckbox;
  const explicitlyDisabled = form.querySelector(
    '[name="always-disabled"]'
  ) as LyraCheckbox;
  const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

  expect(el.disabled).to.be.false;
  expect(el.effectiveDisabled).to.be.false;
  expect(new FormData(form).get("notify")).to.equal("yes");

  fieldset.disabled = true;
  await Promise.all([el.updateComplete, explicitlyDisabled.updateComplete]);
  expect(el.disabled, "fieldset state must not mutate the public property").to
    .be.false;
  expect(el.hasAttribute("disabled")).to.be.false;
  expect(el.effectiveDisabled).to.be.true;
  expect(base.getAttribute("tabindex")).to.equal("-1");
  expect(base.getAttribute("aria-disabled")).to.equal("true");
  expect(getComputedStyle(base).cursor).to.equal("not-allowed");
  expect(new FormData(form).get("notify")).to.equal(null);

  base.click();
  expect(el.checked, "inherited disabled state blocks activation").to.be.true;

  fieldset.disabled = false;
  await Promise.all([el.updateComplete, explicitlyDisabled.updateComplete]);
  expect(el.disabled).to.be.false;
  expect(el.effectiveDisabled).to.be.false;
  expect(base.getAttribute("tabindex")).to.equal("0");
  expect(base.getAttribute("aria-disabled")).to.equal("false");
  expect(new FormData(form).get("notify")).to.equal("yes");

  expect(
    explicitlyDisabled.disabled,
    "an explicit disabled state survives the fieldset cycle"
  ).to.be.true;
  expect(explicitlyDisabled.effectiveDisabled).to.be.true;
  expect(new FormData(form).get("always-disabled")).to.equal(null);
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

describe("validity styling", () => {
  it("does not reflect aria-invalid/data-invalid before the control has been touched", async () => {
    const el = (await fixture(
      html`<lr-checkbox required>Agree</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    expect(base.getAttribute("aria-invalid")).to.equal("false");
    expect(el.hasAttribute("data-invalid")).to.be.false;
  });

  it("reflects aria-invalid and data-invalid once a required, unchecked control is blurred", async () => {
    const el = (await fixture(
      html`<lr-checkbox required>Agree</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

    base.dispatchEvent(new FocusEvent("blur"));
    expect(el.hasAttribute("data-invalid"), "data-invalid is synchronous").to.be
      .true;
    await el.updateComplete;
    expect(base.getAttribute("aria-invalid")).to.equal("true");

    el.checked = true;
    expect(el.hasAttribute("data-invalid")).to.be.false;
    await el.updateComplete;
    expect(base.getAttribute("aria-invalid")).to.equal("false");
  });

  it("never reflects aria-invalid/data-invalid on a non-required, touched control", async () => {
    const el = (await fixture(
      html`<lr-checkbox>Agree</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    base.dispatchEvent(new FocusEvent("blur"));
    await el.updateComplete;
    expect(base.getAttribute("aria-invalid")).to.equal("false");
    expect(el.hasAttribute("data-invalid")).to.be.false;
  });
});

describe("validationMessage localization", () => {
  it("defaults to the built-in English validationMessage for a required, unchecked control", async () => {
    const el = (await fixture(
      html`<lr-checkbox required>Agree</lr-checkbox>`
    )) as LyraCheckbox;
    expect(el.validationMessage).to.equal(
      "Please check this box if you want to continue."
    );
  });

  it("localizes the validationMessage via this.localize() when .strings overrides checkboxRequired", async () => {
    const el = (await fixture(html`
      <lr-checkbox
        required
        .strings=${{
          checkboxRequired: "Veuillez cocher cette case pour continuer.",
        }}
        >Agree</lr-checkbox
      >
    `)) as LyraCheckbox;
    expect(el.validationMessage).to.equal(
      "Veuillez cocher cette case pour continuer."
    );

    el.checked = true;
    expect(el.validationMessage).to.equal("");
  });
});

it("un-hides the label part when a slotted element mutates its own text content in place", async () => {
  // `slotchange` only fires when the *set* of distributed nodes changes --
  // never for an already-slotted node mutating its own text in place -- so
  // this exercises the `labelObserver` MutationObserver fallback rather than
  // `onSlotChange`.
  const el = (await fixture(html`<lr-checkbox></lr-checkbox>`)) as LyraCheckbox;
  const assigned = el.ownerDocument.createTextNode(" ");
  el.append(assigned);
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  expect(label.hidden).to.be.true;

  assigned.data = "Accept terms";
  // The MutationObserver callback runs in a separate microtask checkpoint;
  // give it (and the resulting re-render) a real turn of the event loop.
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;

  expect(label.hidden).to.be.false;
});

it("tracks visual label presence through a forwarding slot without exposing its fallback", async () => {
  const wrapper = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const assigned = wrapper.ownerDocument.createTextNode(" ");
  wrapper.append(assigned);
  const root = wrapper.attachShadow({ mode: "open" });
  root.innerHTML = `
    <lr-checkbox aria-label="Explicit checkbox name">
      <slot><span>Unrendered fallback</span></slot>
    </lr-checkbox>
  `;
  const el = root.querySelector("lr-checkbox") as LyraCheckbox;
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const settle = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
  };

  await settle();
  expect(
    label.hidden,
    "an empty assignment suppresses both itself and slot fallback"
  ).to.be.true;
  expect(base.getAttribute("aria-label")).to.equal("Explicit checkbox name");

  assigned.data = "Forwarded checkbox label";
  await settle();
  expect(label.hidden).to.be.false;

  assigned.data = " ";
  await settle();
  expect(label.hidden).to.be.true;

  const visual = wrapper.ownerDocument.createElement("span");
  visual.setAttribute("aria-label", "Screen-reader override");
  assigned.replaceWith(visual);
  await settle();
  expect(
    label.hidden,
    "an element-only visual such as an icon keeps the wrapper"
  ).to.be.false;

  visual.textContent = "Decorative visual glyph";
  visual.setAttribute("aria-hidden", " TRUE ");
  await settle();
  expect(label.hidden, "aria-hidden content can still be intentionally visual")
    .to.be.false;

  visual.removeAttribute("aria-hidden");
  visual.style.display = "none";
  await settle();
  expect(label.hidden, "real assigned elements retain visual slot presence").to
    .be.false;

  visual.style.removeProperty("display");
  visual.hidden = true;
  await settle();
  expect(label.hidden).to.be.false;

  visual.hidden = false;
  await settle();
  expect(label.hidden).to.be.false;
  expect(
    base.getAttribute("aria-label"),
    "consumer host naming remains authoritative"
  ).to.equal("Explicit checkbox name");
});

it("keeps the hint slot marked present when a forwarding slot's assigned text mutates", async () => {
  // `<span slot="hint">` is the direct light-DOM child that carries the hint assignment; the
  // inner unnamed `<slot>` forwards `wrapper`'s own default-slotted content through it, the same
  // two-shadow-boundary forwarding chain `lr-switch`'s equivalent test exercises. Mutating the
  // deeply forwarded Text node's `characterData` must never toggle `hasHintSlot`: the assigned
  // `<span slot="hint">` itself never changes, so a slotchange handler that re-derives presence
  // from the light-DOM `slot` attribute (rather than from a live `assignedElements()` snapshot of
  // the outer named slot) never has anything to get wrong here.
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

it("constructs its label observer in the adopted owner realm", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameWindow = frame.contentWindow!;
  const frameDocument = frame.contentDocument!;
  const observerDescriptor = Object.getOwnPropertyDescriptor(
    frameWindow,
    "MutationObserver"
  );
  const NativeMutationObserver = frameWindow.MutationObserver;
  let constructions = 0;
  let adoptedTarget: LyraCheckbox | undefined;
  let labelHostObservations = 0;
  class TrackingMutationObserver extends NativeMutationObserver {
    constructor(callback: MutationCallback) {
      super(callback);
      constructions += 1;
    }
    override observe(target: Node, options?: MutationObserverInit): void {
      if (
        target === adoptedTarget &&
        options?.childList &&
        options.characterData &&
        options.subtree
      )
        labelHostObservations += 1;
      super.observe(target, options);
    }
  }
  Object.defineProperty(frameWindow, "MutationObserver", {
    configurable: true,
    value: TrackingMutationObserver,
  });
  const el = (await fixture(
    html`<lr-checkbox><span>Parent label</span></lr-checkbox>`
  )) as LyraCheckbox;
  adoptedTarget = el;
  el.remove();
  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    expect(
      constructions,
      "the base observer and label observer both use the adopted realm"
    ).to.be.greaterThan(1);
    expect(
      labelHostObservations,
      "the adopted-realm label observer binds the checkbox host"
    ).to.be.greaterThan(0);
    expect(
      (el.shadowRoot!.querySelector('[part="label"]') as HTMLElement).hidden
    ).to.be.false;
  } finally {
    el.remove();
    if (observerDescriptor) {
      Object.defineProperty(
        frameWindow,
        "MutationObserver",
        observerDescriptor
      );
    } else {
      Reflect.deleteProperty(frameWindow, 'MutationObserver');
    }
    frame.remove();
  }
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

it("forwards focus/blur and relays exactly one native pair, never firing the removed lr-focus/lr-blur aliases", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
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

  el.focus();
  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "base checkbox"
  );
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  assertNativeFocusBlurPair(el, nativeEvents, aliases);
});

it("forwards host click() to the internal control, toggling checked", async () => {
  const el = (await fixture(
    html`<lr-checkbox>Label</lr-checkbox>`
  )) as LyraCheckbox;
  expect(el.checked).to.be.false;

  const event = oneEvent(el, "lr-change");
  el.click();
  const result = await event;
  expect(result.detail.checked).to.be.true;
  expect(el.checked).to.be.true;
});

it("does not toggle on host click() while disabled", async () => {
  const el = (await fixture(
    html`<lr-checkbox disabled>Label</lr-checkbox>`
  )) as LyraCheckbox;
  el.click();
  expect(el.checked).to.be.false;
});

describe("ElementInternals availability", () => {
  it("does not throw when constructed in an environment without a real ElementInternals implementation (e.g. a downstream Vitest + happy-dom suite)", () => {
    withUnavailableInternals(() => {
      let el: LyraCheckbox | undefined;
      expect(() => {
        el = document.createElement("lr-checkbox") as LyraCheckbox;
      }).to.not.throw();
      // Confirm the fallback keeps the rest of the public surface usable rather than merely
      // swallowing the constructor error.
      expect(el!.checkValidity()).to.be.true;
      expect(el!.form === null).to.equal(true);
    });
  });
});

it("calls super.willUpdate so a future LyraElement/mixin lifecycle hook stays wired in", async () => {
  await assertCallsBaseWillUpdate('lr-checkbox', async () =>
    (await fixture(html`<lr-checkbox>Label</lr-checkbox>`)) as LyraCheckbox
  );
});

describe("checked-state cssprop escape hatch", () => {
  // Same probe idiom as lr-source-picker's identical checked-state cssprop test: resolve a raw
  // declaration inside the same shadow root so the comparison format (rgb(...)) always matches
  // getComputedStyle's, rather than comparing a raw custom-property string against it.

  it("renders byte-identical to --lr-color-brand when --lr-checkbox-checked-bg/-border are unset", async () => {
    const el = (await fixture(
      html`<lr-checkbox checked>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
    expect(getComputedStyle(box).backgroundColor).to.equal(
      resolvedInShadow(
        el,
        "background: var(--lr-color-brand)",
        "background-color"
      )
    );
    expect(getComputedStyle(box).borderTopColor).to.equal(
      resolvedInShadow(
        el,
        "border-color: var(--lr-color-brand)",
        "border-top-color"
      )
    );
  });

  it("retints just the checked/indeterminate fill through --lr-checkbox-checked-bg/-border instead of the shared --lr-color-brand token", async () => {
    const el = (await fixture(
      html`<lr-checkbox
        checked
        style="--lr-checkbox-checked-bg: rgb(1, 2, 3); --lr-checkbox-checked-border-color: rgb(4, 5, 6);"
      ></lr-checkbox>`
    )) as LyraCheckbox;
    const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
    expect(getComputedStyle(box).backgroundColor).to.equal("rgb(1, 2, 3)");
    expect(getComputedStyle(box).borderTopColor).to.equal("rgb(4, 5, 6)");
  });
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

it("exposes checkValidity()/reportValidity() through ElementInternals", async () => {
  const el = (await fixture(
    html`<lr-checkbox required>Label</lr-checkbox>`
  )) as LyraCheckbox;
  await el.updateComplete;
  expect(el.checkValidity(), "required and unchecked is invalid").to.be.false;
  expect(el.reportValidity()).to.be.false;
  el.checked = true;
  await el.updateComplete;
  expect(el.checkValidity()).to.be.true;
  expect(el.reportValidity()).to.be.true;
});

// -- Degraded-DOM form-association fallback ---------------------------------

describe("ElementInternals fallback (lr-checkbox)", () => {
  /** Mirrors a DOM implementation without form-association support (a consumer's happy-dom/Vitest
   *  suite). `attachInternals()` is browser-only, so the component swaps in inert no-op internals
   *  rather than throwing at construction -- every member has to answer, and value changes must
   *  still work with form participation simply unavailable. */
  const withoutAttachInternals = async (
    impl: undefined | (() => never),
    assertion: (el: LyraCheckbox) => void | Promise<void>
  ): Promise<void> => {
    const proto = HTMLElement.prototype as unknown as {
      attachInternals?: unknown;
    };
    const original = proto.attachInternals;
    if (impl === undefined) delete proto.attachInternals;
    else proto.attachInternals = impl;
    try {
      const el = (await fixture(
        html`<lr-checkbox>Label</lr-checkbox>`
      )) as LyraCheckbox;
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
      el.checked = true;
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

describe("size", () => {
  async function boxOf(markup: unknown): Promise<DOMRect> {
    const el = (await fixture(markup as never)) as LyraCheckbox;
    await el.updateComplete;
    const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
    return box.getBoundingClientRect();
  }

  it('defaults to the "m" tier and reflects it', async () => {
    const el = (await fixture(
      html`<lr-checkbox>Label</lr-checkbox>`
    )) as LyraCheckbox;
    await el.updateComplete;
    expect(el.size).to.equal("m");
    expect(el.getAttribute("size")).to.equal("m");
  });

  it('grows the rendered box from size="s" to size="l"', async () => {
    const small = await boxOf(html`<lr-checkbox size="s">Label</lr-checkbox>`);
    const large = await boxOf(html`<lr-checkbox size="l">Label</lr-checkbox>`);
    expect(large.width).to.be.greaterThan(small.width);
    expect(large.height).to.be.greaterThan(small.height);
  });

  it("keeps a label-less compact checkbox on the shared minimum target floor", async () => {
    for (const size of ["2xs", "xs", "s", "m", "l", "xl"] as const) {
      const el = (await fixture(
        html`<lr-checkbox size=${size} aria-label="Accept terms"></lr-checkbox>`
      )) as LyraCheckbox;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
      const label = el.shadowRoot!.querySelector(
        '[part="label"]'
      ) as HTMLElement;
      const targetRect = base.getBoundingClientRect();
      const boxRect = box.getBoundingClientRect();

      expect(label.hidden, `${size} label remains absent`).to.be.true;
      expect(targetRect.width, `${size} compact target width`).to.be.at.least(
        36
      );
      expect(targetRect.height, `${size} compact target height`).to.be.at.least(
        36
      );
      expect(
        boxRect.width,
        `${size} visible box remains tier-sized`
      ).to.be.lessThan(40);
      expect(
        boxRect.height,
        `${size} visible box remains tier-sized`
      ).to.be.lessThan(40);
    }
  });

  it('renders "small"/"large" at the same geometry as "s"/"l"', async () => {
    const s = await boxOf(html`<lr-checkbox size="s">Label</lr-checkbox>`);
    const small = await boxOf(
      html`<lr-checkbox size="small">Label</lr-checkbox>`
    );
    const l = await boxOf(html`<lr-checkbox size="l">Label</lr-checkbox>`);
    const large = await boxOf(
      html`<lr-checkbox size="large">Label</lr-checkbox>`
    );
    expect(small.width).to.be.closeTo(s.width, 0.5);
    expect(large.width).to.be.closeTo(l.width, 0.5);
  });

  it("keeps the rendered label indent in step with the box at every tier", async () => {
    // The published --lr-checkbox-label-indent promises "box floor + gap"; measure that the label
    // really starts there rather than trusting the declaration, and that the promise survives every
    // tier now that the box is no longer a constant.
    let previous = 0;
    for (const size of ["2xs", "xs", "s", "m", "l", "xl"] as const) {
      const el = (await fixture(
        html`<lr-checkbox size=${size}>Label</lr-checkbox>`
      )) as LyraCheckbox;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
      const label = el.shadowRoot!.querySelector(
        '[part="label"]'
      ) as HTMLElement;
      const boxWidth = box.getBoundingClientRect().width;
      const measured =
        label.getBoundingClientRect().left - base.getBoundingClientRect().left;
      const ownerWidth = base.getBoundingClientRect().width;
      const labelMargin = Number.parseFloat(
        getComputedStyle(label).marginInlineStart
      );
      expect(measured, `${size} indent`).to.be.closeTo(
        ownerWidth + labelMargin,
        0.5
      );
      expect(boxWidth, `${size} box grows with the tier`).to.be.greaterThan(
        previous
      );
      previous = boxWidth;
    }
  });

  it("is accessible at a non-default tier", async () => {
    const el = (await fixture(
      html`<lr-checkbox size="l">Label</lr-checkbox>`
    )) as LyraCheckbox;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

// `internals.states` (CustomStateSet) reached Chromium 125 / Safari 17.4 / Firefox 126, and the
// `:state()` SELECTOR landed separately from the API. Both are guarded because the helper no-ops
// where either is missing -- an unguarded assertion fails on WebKit rather than skipping.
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

describe("lr-checkbox validity custom states", () => {
  it("publishes required/optional and valid/invalid from the first render", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-checkbox required>Terms</lr-checkbox>`
    )) as LyraCheckbox;
    await el.updateComplete;
    expect(el.matches(":state(required)"), "required").to.be.true;
    expect(el.matches(":state(optional)"), "optional").to.be.false;
    expect(el.matches(":state(invalid)"), "invalid").to.be.true;
    expect(el.matches(":state(valid)"), "valid").to.be.false;

    const optional = (await fixture(
      html`<lr-checkbox>Terms</lr-checkbox>`
    )) as LyraCheckbox;
    await optional.updateComplete;
    expect(optional.matches(":state(optional)")).to.be.true;
    expect(optional.matches(":state(required)")).to.be.false;
    expect(optional.matches(":state(valid)")).to.be.true;
  });

  it("withholds user-valid/user-invalid until the user has actually interacted", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-checkbox required>Terms</lr-checkbox>`
    )) as LyraCheckbox;
    await el.updateComplete;
    expect(el.matches(":state(invalid)")).to.be.true;
    expect(
      el.matches(":state(user-invalid)"),
      "pristine required must not read as an error"
    ).to.be.false;
    expect(el.matches(":state(user-valid)")).to.be.false;

    el.click();
    await el.updateComplete;
    expect(el.checked).to.be.true;
    expect(el.matches(":state(valid)")).to.be.true;
    expect(el.matches(":state(user-valid)"), "user-valid after a real toggle")
      .to.be.true;
    expect(el.matches(":state(user-invalid)")).to.be.false;
  });

  it("counts a reportValidity() call -- what a submit attempt runs -- as interaction", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-checkbox required>Terms</lr-checkbox>`
    )) as LyraCheckbox;
    await el.updateComplete;
    expect(el.matches(":state(user-invalid)")).to.be.false;
    el.reportValidity();
    expect(el.matches(":state(user-invalid)")).to.be.true;
  });

  it("goes pristine again after a form reset", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const form = await fixture<HTMLFormElement>(
      html`<form><lr-checkbox name="terms" required>Terms</lr-checkbox></form>`
    );
    const el = form.querySelector("lr-checkbox") as LyraCheckbox;
    await el.updateComplete;
    el.reportValidity();
    expect(el.matches(":state(user-invalid)")).to.be.true;
    form.reset();
    await el.updateComplete;
    expect(
      el.matches(":state(user-invalid)"),
      "reset returns the control to pristine"
    ).to.be.false;
    expect(
      el.matches(":state(invalid)"),
      "still intrinsically invalid, just not user-invalid"
    ).to.be.true;
  });
});

describe("lr-checkbox hover and press feedback", () => {
  const centerOf = (node: Element): [number, number] => {
    const rect = node.getBoundingClientRect();
    return [
      Math.round(rect.left + rect.width / 2),
      Math.round(rect.top + rect.height / 2),
    ];
  };

  it("rings the box while pressed, on top of the hover border it already carries", async () => {
    // The box's fill IS the state readout (surface unchecked, brand checked), so the pressed
    // treatment is a ring rather than a tint -- asserted on the rendered box, since a stylesheet
    // match cannot tell a ring that paints from one behind a selector that never matches.
    const el = (await fixture(
      html`<lr-checkbox data-lr-theme-scope style="--lr-transition-fast: 0s">Terms</lr-checkbox>`
    )) as LyraCheckbox;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
    const restingBorder = getComputedStyle(box).borderTopColor;
    expect(getComputedStyle(box).boxShadow, "no ring at rest").to.equal("none");
    try {
      await sendMouse({ type: "move", position: centerOf(base) });
      await waitUntil(
        () =>
          base.matches(":hover") &&
          getComputedStyle(box).borderTopColor !== restingBorder,
        "the checkbox never painted its hovered border"
      );
      expect(
        getComputedStyle(box).borderTopColor,
        "hover moves the border"
      ).to.not.equal(restingBorder);
      expect(
        getComputedStyle(box).boxShadow,
        "hover alone must not ring"
      ).to.equal("none");
      await sendMouse({ type: "down" });
      await waitUntil(
        () =>
          base.matches(":active") &&
          getComputedStyle(box).boxShadow !== "none",
        "the checkbox never painted its pressed ring"
      );
      expect(
        getComputedStyle(box).boxShadow,
        "pressed rings the box"
      ).to.not.equal("none");
    } finally {
      await sendMouse({ type: "up" });
      await resetMouse();
    }
  });

  it("lets a consumer retint hover, press, and invalid paint independently", async () => {
    const el = (await fixture(html`
      <lr-checkbox data-lr-theme-scope
        style="--lr-transition-fast: 0s; --lr-checkbox-hover-border-color: rgb(1, 2, 3); --lr-checkbox-active-border-color: rgb(4, 5, 6); --lr-checkbox-active-ring-color: rgb(7, 8, 9);"
        >Terms</lr-checkbox
      >
    `)) as LyraCheckbox;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
    try {
      await sendMouse({ type: "move", position: centerOf(base) });
      await waitUntil(
        () =>
          base.matches(":hover") &&
          getComputedStyle(box).borderTopColor === "rgb(1, 2, 3)",
        "the checkbox never painted its themed hover border"
      );
      expect(getComputedStyle(box).borderTopColor).to.equal("rgb(1, 2, 3)");
      await sendMouse({ type: "down" });
      await waitUntil(
        () =>
          base.matches(":active") &&
          getComputedStyle(box).borderTopColor === "rgb(4, 5, 6)" &&
          getComputedStyle(box).boxShadow.includes("rgb(7, 8, 9)"),
        "the checkbox never painted its themed pressed state"
      );
      expect(getComputedStyle(box).borderTopColor).to.equal("rgb(4, 5, 6)");
      expect(getComputedStyle(box).boxShadow).to.contain("rgb(7, 8, 9)");
    } finally {
      await sendMouse({ type: "up" });
      await resetMouse();
    }

    el.style.setProperty("--lr-checkbox-invalid-border-color", "rgb(10, 11, 12)");
    el.setAttribute("data-invalid", "");
    expect(getComputedStyle(box).borderTopColor).to.equal("rgb(10, 11, 12)");
  });
});

describe("lr-checkbox setCustomValidity()", () => {
  it("blocks form submission and becomes the validationMessage", async () => {
    const form = (await fixture(html`
      <form>
        <lr-checkbox name="terms" value="yes" checked>Agree</lr-checkbox>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-checkbox") as LyraCheckbox;
    let submits = 0;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submits += 1;
    });

    form.requestSubmit();
    expect(submits, "an otherwise-valid checkbox submits").to.equal(1);

    el.setCustomValidity("That box is spoken for");
    expect(el.validationMessage).to.equal("That box is spoken for");
    expect(el.validity.customError, "customError").to.be.true;
    expect(el.checkValidity()).to.be.false;

    form.requestSubmit();
    expect(submits, "a custom error blocks submission").to.equal(1);
  });

  it("survives an intrinsic revalidation", async () => {
    const el = (await fixture(
      html`<lr-checkbox required>Agree</lr-checkbox>`
    )) as LyraCheckbox;
    el.setCustomValidity("Server says no");
    el.checked = true; // clears valueMissing and re-runs the intrinsic recompute
    expect(el.validity.valueMissing, "valueMissing cleared").to.be.false;
    expect(el.validity.customError, "custom error survives the recompute").to.be
      .true;
    expect(el.validationMessage).to.equal("Server says no");
  });

  // Native `setCustomValidity()` is sticky: `form.reset()` restores values, never the custom
  // error, which only another `setCustomValidity('')` clears. Matching that here.
  it("keeps the custom error across a form reset", async () => {
    const form = (await fixture(
      html` <form><lr-checkbox name="terms">Agree</lr-checkbox></form> `
    )) as HTMLFormElement;
    const el = form.querySelector("lr-checkbox") as LyraCheckbox;
    el.setCustomValidity("Server says no");
    form.reset();
    await el.updateComplete;
    expect(el.validity.customError).to.be.true;
    expect(el.validationMessage).to.equal("Server says no");
  });

  it("resetValidity() restores computed validity rather than forcing the control valid", async () => {
    const el = (await fixture(
      html`<lr-checkbox required>Agree</lr-checkbox>`
    )) as LyraCheckbox;
    el.setCustomValidity("Server says no");
    el.resetValidity();
    expect(el.validity.customError, "custom error cleared").to.be.false;
    expect(
      el.validity.valueMissing,
      "an empty custom error must not force a still-empty required control valid"
    ).to.be.true;
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.not.equal("");
    el.checked = true;
    expect(el.checkValidity()).to.be.true;
  });

  it("drives the valid/invalid custom states", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-checkbox>Agree</lr-checkbox>`
    )) as LyraCheckbox;
    await el.updateComplete;
    expect(el.matches(":state(valid)"), "valid before").to.be.true;
    el.setCustomValidity("Server says no");
    expect(el.matches(":state(invalid)"), "invalid while a custom error is set")
      .to.be.true;
    expect(el.matches(":state(valid)")).to.be.false;
    el.setCustomValidity("");
    expect(el.matches(":state(valid)"), "valid again once cleared").to.be.true;
  });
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

it("bars constraint validation while disabled, like a native disabled required control", async () => {
  const el = (await fixture(
    html`<lr-checkbox required disabled>Accept</lr-checkbox>`
  )) as LyraCheckbox;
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

it('exposes the row wrapper that holds the checkbox owner and label as a part, matching lr-switch', async () => {
  const el = (await fixture(
    html`<lr-checkbox>Accept the terms</lr-checkbox>`
  )) as LyraCheckbox;
  await el.updateComplete;

  const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="row"]');
  expect(row, 'the row wrapper carries a part of its own').to.exist;

  // Same defect shape as lr-switch: `base` names the control box, which is a SIBLING of the
  // label, so it never named the node wrapping the row.
  const owner = el.shadowRoot!.querySelector<HTMLElement>('[part~="checkbox"]')!;
  const label = el.shadowRoot!.querySelector<HTMLElement>('[part~="label"]')!;
  // Compared as booleans, never as nodes: a failing chai assertion carrying a DOM node as
  // actual/expected hangs the whole file until the per-file watchdog.
  expect(owner.parentElement === row, 'the checkbox owner is a child of the row').to.be.true;
  expect(label.parentElement === row, 'the label is a child of the same row').to.be.true;
});

it('lets ::part(row) stretch the checkbox across its container', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="inline-size: 300px">
      <style>
        lr-checkbox::part(row) {
          display: flex;
          inline-size: 100%;
          justify-content: space-between;
        }
      </style>
      <lr-checkbox style="display: block">Accept the terms</lr-checkbox>
    </div>
  `);
  const el = wrapper.querySelector<LyraCheckbox>('lr-checkbox')!;
  await el.updateComplete;

  const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="row"]')!;
  expect(row.getBoundingClientRect().width, 'the row fills the 300px container').to.be.closeTo(300, 1);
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

/** Records every write that reaches `checked`'s own setter on one instance, then restores the
 *  prototype accessor. A veto that lets the control flip and then writes it back does so inside
 *  the same task, so Lit coalesces both writes into one render and neither the property nor the
 *  rendered `aria-checked` can tell "never flipped" from "flipped and snapped back" afterwards.
 *  The write log can. */
function recordCheckedWrites(box: LyraCheckbox): {
  writes: boolean[];
  release: () => void;
} {
  // The accessor lives on a mixin prototype, so walk the chain to the class that defines it.
  let owner = Object.getPrototypeOf(box) as object;
  while (!Object.prototype.hasOwnProperty.call(owner, 'checked')) owner = Object.getPrototypeOf(owner) as object;
  const descriptor = Object.getOwnPropertyDescriptor(owner, 'checked')!;
  const writes: boolean[] = [];
  Object.defineProperty(box, 'checked', {
    configurable: true,
    get: () => descriptor.get!.call(box) as boolean,
    set: (next: boolean) => {
      writes.push(Boolean(next));
      descriptor.set!.call(box, next);
    },
  });
  return {
    writes,
    release: () => {
      delete (box as unknown as Record<string, unknown>)['checked'];
    },
  };
}

describe('lr-checkbox-toggle-request', () => {
  it('proposes the next checked state before anything is written, then commits in the shipped event order', async () => {
    const el = (await fixture(
      html`<lr-checkbox>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const seen: Array<{
      proposed: boolean;
      liveChecked: boolean;
      liveAria: string | null;
      cancelable: boolean;
    }> = [];
    const order: string[] = [];
    el.addEventListener('lr-checkbox-toggle-request', (event) => {
      seen.push({
        proposed: (event as CustomEvent<{ checked: boolean }>).detail.checked,
        liveChecked: el.checked,
        liveAria: base.getAttribute('aria-checked'),
        cancelable: event.cancelable,
      });
      order.push(event.type);
    });
    for (const name of ['input', 'change', 'lr-input', 'lr-change'] as const) {
      el.addEventListener(name, (event) => order.push(event.type));
    }

    base.click();

    expect(seen).to.deep.equal([
      { proposed: true, liveChecked: false, liveAria: 'false', cancelable: true },
    ]);
    expect(order).to.deep.equal([
      'lr-checkbox-toggle-request',
      'input',
      'lr-input',
      'change',
      'lr-change',
    ]);
    expect(el.checked).to.be.true;
  });

  it('carries the current value in lr-checkbox-toggle-request, lr-input and lr-change detail, including a custom value', async () => {
    const el = (await fixture(
      html`<lr-checkbox value="custom-value">Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const seen: Record<string, string> = {};
    for (const name of ['lr-checkbox-toggle-request', 'lr-input', 'lr-change'] as const) {
      el.addEventListener(name, (event) => {
        seen[name] = (event as CustomEvent<{ checked: boolean; value: string }>).detail.value;
      });
    }

    base.click();
    await el.updateComplete;

    expect(seen['lr-checkbox-toggle-request']).to.equal('custom-value');
    expect(seen['lr-input']).to.equal('custom-value');
    expect(seen['lr-change']).to.equal('custom-value');
    expect(el.value).to.equal('custom-value');
  });

  it('never flips checked or aria-checked when a listener vetoes the request', async () => {
    const el = (await fixture(
      html`<lr-checkbox checked>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const spy = recordCheckedWrites(el);
    let requests = 0;
    const changes: string[] = [];
    el.addEventListener('lr-checkbox-toggle-request', (event) => {
      requests += 1;
      event.preventDefault();
    });
    for (const name of ['input', 'change', 'lr-input', 'lr-change'] as const) {
      el.addEventListener(name, (event) => changes.push(event.type));
    }

    try {
      base.click();
      await el.updateComplete;

      expect(requests, 'the veto point fired once').to.equal(1);
      expect(spy.writes, 'checked is never written at all').to.deep.equal([]);
      expect(el.checked).to.be.true;
      expect(base.getAttribute('aria-checked')).to.equal('true');
      expect(changes).to.deep.equal([]);
    } finally {
      spy.release();
    }
  });

  it('takes the same request and veto path for Space on the focused checkbox', async () => {
    const el = (await fixture(
      html`<lr-checkbox>Label</lr-checkbox>`
    )) as LyraCheckbox;
    el.focus();
    const focusedPart = (
      el.shadowRoot!.activeElement as HTMLElement | null
    )?.getAttribute('part');
    expect(focusedPart, 'the semantic checkbox owner holds focus').to.equal(
      'base checkbox'
    );

    const spy = recordCheckedWrites(el);
    let requests = 0;
    el.addEventListener('lr-checkbox-toggle-request', (event) => {
      requests += 1;
      event.preventDefault();
    });
    try {
      (el.shadowRoot!.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', {
          key: ' ',
          bubbles: true,
          cancelable: true,
        })
      );
      await el.updateComplete;

      expect(requests).to.equal(1);
      expect(spy.writes).to.deep.equal([]);
      expect(el.checked).to.be.false;
    } finally {
      spy.release();
    }
  });

  it('fires no toggle request at all while disabled', async () => {
    const el = (await fixture(
      html`<lr-checkbox disabled>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    let requests = 0;
    el.addEventListener('lr-checkbox-toggle-request', () => (requests += 1));

    base.click();
    base.dispatchEvent(
      new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
    );
    el.click();

    expect(requests).to.equal(0);
    expect(el.checked).to.be.false;
  });

  it('leaves the commit to a listener that resolves the request by writing checked itself', async () => {
    const el = (await fixture(
      html`<lr-checkbox indeterminate>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    el.addEventListener('lr-checkbox-toggle-request', () => {
      // No preventDefault(): the listener answers by writing the value it wants, which is the
      // value the control already holds. A before/after value compare cannot see this write.
      el.checked = false;
    });

    base.click();
    await el.updateComplete;

    expect(el.checked, "the listener's own write survives").to.be.false;
    expect(
      el.indeterminate,
      'the vetoed commit never clears the mixed state either'
    ).to.be.true;
  });

  it('behaves exactly as before when nothing listens for the request', async () => {
    const el = (await fixture(
      html`<lr-checkbox indeterminate>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const order: string[] = [];
    for (const name of ['input', 'change', 'lr-input', 'lr-change'] as const) {
      el.addEventListener(name, (event) => order.push(event.type));
    }

    base.click();
    await el.updateComplete;

    expect(el.checked).to.be.true;
    expect(el.indeterminate).to.be.false;
    expect(base.getAttribute('aria-checked')).to.equal('true');
    expect(order).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
  });

  it('does not mark a required checkbox interacted when the toggle is refused', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-checkbox required>Terms</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    el.addEventListener('lr-checkbox-toggle-request', (event) =>
      event.preventDefault()
    );
    await el.updateComplete;

    base.click();
    await el.updateComplete;
    // The silent query, not reportValidity(): it re-runs the reflect without itself counting as
    // interaction, which is exactly the "next reflect" that used to reveal the refused toggle.
    expect(el.checkValidity(), 'still intrinsically invalid').to.be.false;
    await el.updateComplete;

    expect(el.checked, 'the refused toggle never happened').to.be.false;
    expect(el.matches(':state(invalid)')).to.be.true;
    expect(
      el.matches(':state(user-invalid)'),
      'a refused toggle is not an interaction the user can be shown an error for'
    ).to.be.false;
    expect(el.matches(':state(user-valid)')).to.be.false;
  });

  it('marks the control interacted as soon as an allowed toggle commits', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-checkbox required>Terms</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    let requests = 0;
    el.addEventListener('lr-checkbox-toggle-request', () => (requests += 1));
    await el.updateComplete;

    base.click();
    await el.updateComplete;

    expect(requests, 'the request still fires on the allowed path').to.equal(1);
    expect(el.checked).to.be.true;
    expect(
      el.matches(':state(user-valid)'),
      'an allowed toggle still reveals validity, exactly as before'
    ).to.be.true;
  });
});

// The pointer rules outrank the checked rule, so a themed checked border used to snap back to the
// brand default under the pointer. Unset hover/active hooks now fall back to the checked border.
describe("lr-checkbox checked border under the pointer", () => {
  for (const state of ["checked", "indeterminate"] as const) {
    it(`keeps --lr-checkbox-checked-border-color while ${state} and hovered or pressed`, async () => {
      const el = (await fixture(html`
        <lr-checkbox data-lr-theme-scope
          ?checked=${state === "checked"}
          ?indeterminate=${state === "indeterminate"}
          style="--lr-transition-fast: 0s; --lr-checkbox-checked-border-color: rgb(10, 20, 30);"
          >Terms</lr-checkbox
        >
      `)) as LyraCheckbox;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
      const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
      expect(getComputedStyle(box).borderTopColor, "resting").to.equal("rgb(10, 20, 30)");
      try {
        await hoverUntilMatched(base, "the checkbox base never reported :hover");
        await waitUntil(
          () => getComputedStyle(box).borderTopColor === "rgb(10, 20, 30)",
          "hovering replaced the themed checked border"
        );
        await sendMouse({ type: "down" });
        await waitUntil(() => base.matches(":active"), "the checkbox never reported :active");
        await waitUntil(
          () => getComputedStyle(box).borderTopColor === "rgb(10, 20, 30)",
          "pressing replaced the themed checked border"
        );
      } finally {
        await sendMouse({ type: "up" });
        await resetMouse();
      }
    });
  }

  it("still lets an explicit hover hook win while checked", async () => {
    const el = (await fixture(html`
      <lr-checkbox data-lr-theme-scope
        checked
        style="--lr-transition-fast: 0s; --lr-checkbox-checked-border-color: rgb(10, 20, 30); --lr-checkbox-hover-border-color: rgb(1, 2, 3);"
        >Terms</lr-checkbox
      >
    `)) as LyraCheckbox;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
    try {
      await hoverUntilMatched(base, "the checkbox base never reported :hover");
      await waitUntil(
        () => getComputedStyle(box).borderTopColor === "rgb(1, 2, 3)",
        "the explicit hover hook did not apply while checked"
      );
    } finally {
      await resetMouse();
    }
  });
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
