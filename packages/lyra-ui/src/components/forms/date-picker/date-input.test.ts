import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-date-input.js';
import '../../lr-button.js';
import type { LyraDateInput } from '../../lr-date-input.js';
import type { LyraDatePicker } from '../../lr-date-picker.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../../translations/ar/forms.js';
import '../../../translations/ar/shared.js';
import '../../../translations/fr/forms.js';
import '../../../translations/fr/shared.js';
import '../../../translations/fa/forms.js';
import '../../../translations/fa/shared.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

it("parses typed input into an ISO value and emits change", async () => {
  const el = (await fixture(
    html`<lr-date-input></lr-date-input>`
  )) as LyraDateInput;
  const input = el.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLInputElement;
  input.value = "2026-07-15";
  setTimeout(() => input.dispatchEvent(new Event("change")));
  await oneEvent(el, "change");
  expect(el.value).to.equal("2026-07-15");
});

it("blocks stale text input/change handlers when capture disables the control in the same task", async () => {
  for (const authority of ["own", "fieldset"] as const) {
    for (const type of ["input", "change"] as const) {
      const form = await fixture<HTMLFormElement>(html`
        <form>
          <fieldset>
            <lr-date-input value="2026-07-15"></lr-date-input>
          </fieldset>
        </form>
      `);
      const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
      const el = form.querySelector("lr-date-input") as LyraDateInput;
      const input = el.shadowRoot!.querySelector(
        '[part="input"]'
      ) as HTMLInputElement;
      let captures = 0;
      let bubbles = 0;
      el.addEventListener(
        type,
        () => {
          captures++;
          if (authority === "own") el.disabled = true;
          else fieldset.disabled = true;
        },
        { capture: true }
      );
      form.addEventListener(type, () => bubbles++);

      input.value = "2026-07-20";
      const source =
        type === "input"
          ? new InputEvent("input", {
              bubbles: true,
              composed: true,
              data: "0",
              inputType: "insertText",
            })
          : new Event("change", { bubbles: true, composed: true });
      input.dispatchEvent(source);

      expect(
        captures,
        `${authority} ${type}: only the captured source is visible`
      ).to.equal(1);
      expect(
        bubbles,
        `${authority} ${type}: no raw or relayed event escapes`
      ).to.equal(0);
      expect(el.value, `${authority} ${type}: committed value`).to.equal(
        "2026-07-15"
      );
      expect(
        (el as unknown as { inputRelayedSinceCommit: boolean })
          .inputRelayedSinceCommit,
        `${authority} ${type}: relay bookkeeping`
      ).to.be.false;
    }
  }
});

it("blocks stale picker input/change handlers when capture disables the control in the same task", async () => {
  for (const authority of ["own", "fieldset"] as const) {
    for (const type of ["input", "change"] as const) {
      const form = await fixture<HTMLFormElement>(html`
        <form>
          <fieldset>
            <lr-date-input value="2026-07-15" open></lr-date-input>
          </fieldset>
        </form>
      `);
      const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
      const el = form.querySelector("lr-date-input") as LyraDateInput;
      const picker = el.shadowRoot!.querySelector(
        "lr-date-picker"
      ) as LyraDatePicker;
      await picker.updateComplete;
      let captures = 0;
      let bubbles = 0;
      const restoreFocusRequests: boolean[] = [];
      const originalHide = el.hide;
      el.hide = (restoreFocus = false): Promise<void> => {
        restoreFocusRequests.push(restoreFocus);
        return Promise.resolve();
      };
      el.addEventListener(
        type,
        () => {
          captures++;
          if (authority === "own") el.disabled = true;
          else fieldset.disabled = true;
        },
        { capture: true }
      );
      form.addEventListener(type, () => bubbles++);

      picker.value = "2026-07-20";
      const source =
        type === "input"
          ? new InputEvent("input", { bubbles: true, composed: true })
          : new Event("change", { bubbles: true, composed: true });
      picker.dispatchEvent(source);
      el.hide = originalHide;

      expect(
        captures,
        `${authority} picker ${type}: only the captured source is visible`
      ).to.equal(1);
      expect(
        bubbles,
        `${authority} picker ${type}: no raw or relayed event escapes`
      ).to.equal(0);
      expect(el.value, `${authority} picker ${type}: committed value`).to.equal(
        "2026-07-15"
      );
      expect(
        restoreFocusRequests.includes(true),
        `${authority} picker ${type}: the stale picker handler did not request a focus-restoring close`
      ).to.be.false;
      expect(
        el.open,
        `${authority} picker ${type}: disable-close calls were observed without closing`
      ).to.be.true;
    }
  }
});

it("reverts an unparseable typed date to the last committed display text and flags badInput", async () => {
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLInputElement;
  const committedDisplay = input.value;

  input.value = "not a date";
  input.dispatchEvent(new Event("change"));
  await el.updateComplete;

  expect(el.value).to.equal("2026-07-15"); // committed value untouched
  expect(input.value).to.equal(committedDisplay); // reverted, not left showing garbage
  expect(el.checkValidity()).to.be.false;
  expect(el.internals.validity.badInput).to.be.true;
});

it("opens the calendar and commits a picked date", async () => {
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  el.show();
  await el.updateComplete;
  expect(el.open).to.be.true;

  const picker = el.shadowRoot!.querySelector("lr-date-picker")!;
  await (picker as unknown as LyraDateInput).updateComplete;
  const day = picker.shadowRoot!.querySelector(
    '[data-date="2026-07-22"]'
  ) as HTMLButtonElement;
  setTimeout(() => day.click());
  await oneEvent(el, "change");
  expect(el.value).to.equal("2026-07-22");
  expect(el.open).to.be.false; // single mode closes on pick
});

it("fires exactly one input event per day pick, not two", async () => {
  // Regression test: the nested <lr-date-picker>'s own 'input' event
  // (LyraElement.emit always dispatches bubbles:true, composed:true) had no
  // listener wired on it in date-input's render(), so it bubbled straight
  // through the shadow boundary and fired a second, uncounted 'input' on
  // this host on top of onPickerChange's own explicit emit.
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  el.show();
  await el.updateComplete;
  const picker = el.shadowRoot!.querySelector("lr-date-picker")!;
  await (picker as unknown as LyraDateInput).updateComplete;

  let inputCount = 0;
  el.addEventListener("input", () => inputCount++);

  const day = picker.shadowRoot!.querySelector(
    '[data-date="2026-07-22"]'
  ) as HTMLButtonElement;
  setTimeout(() => day.click());
  await oneEvent(el, "change");
  expect(inputCount).to.equal(1);
});

it("fires exactly one input event per range click, and one change once the range completes", async () => {
  const el = (await fixture(
    html`<lr-date-input mode="range"></lr-date-input>`
  )) as LyraDateInput;
  el.show();
  await el.updateComplete;
  const picker = el.shadowRoot!.querySelector(
    "lr-date-picker"
  ) as LyraDatePicker;
  await picker.updateComplete;
  picker.goToDate("2026-07-01");
  await picker.updateComplete;

  let inputCount = 0;
  let changeCount = 0;
  el.addEventListener("input", () => inputCount++);
  el.addEventListener("change", () => changeCount++);

  (
    picker.shadowRoot!.querySelector(
      '[data-date="2026-07-05"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;
  expect(
    inputCount,
    "the first click of a range should fire input once"
  ).to.equal(1);
  expect(changeCount).to.equal(0);

  setTimeout(() =>
    (
      picker.shadowRoot!.querySelector(
        '[data-date="2026-07-10"]'
      ) as HTMLButtonElement
    ).click()
  );
  await oneEvent(el, "change");
  expect(
    inputCount,
    "the second click of a range should fire input a second time, not a third"
  ).to.equal(2);
  expect(changeCount).to.equal(1);
});

it("does not flag badInput for the half-completed range value produced by the first click of a range pick", async () => {
  // Regression test: valueDates() required exactly 2 parts in range mode,
  // so the single-part value the picker commits after only the first click
  // of a range (a completely normal, transient state) tripped badInput
  // until the second click completed the pair.
  const el = (await fixture(
    html`<lr-date-input mode="range"></lr-date-input>`
  )) as LyraDateInput;
  el.show();
  await el.updateComplete;
  const picker = el.shadowRoot!.querySelector(
    "lr-date-picker"
  ) as LyraDatePicker;
  await picker.updateComplete;
  picker.goToDate("2026-07-01");
  await picker.updateComplete;

  (
    picker.shadowRoot!.querySelector(
      '[data-date="2026-07-05"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;

  expect(el.value).to.equal("2026-07-05");
  expect(el.internals.validity.badInput).to.be.false;
  expect(el.checkValidity()).to.be.true;
});

it("flags a required half-completed range value as valueMissing, not badInput", async () => {
  const el = (await fixture(
    html`<lr-date-input mode="range" required></lr-date-input>`
  )) as LyraDateInput;
  el.value = "2026-07-05";

  expect(el.internals.validity.badInput).to.be.false;
  expect(el.internals.validity.valueMissing).to.be.true;
  expect(el.checkValidity()).to.be.false;

  el.value = "2026-07-05/2026-07-10";
  expect(el.internals.validity.valueMissing).to.be.false;
  expect(el.checkValidity()).to.be.true;
});

it("auto-closes the popover once a range selection is completed, not just in single mode", async () => {
  const el = (await fixture(
    html`<lr-date-input mode="range"></lr-date-input>`
  )) as LyraDateInput;
  el.show();
  await el.updateComplete;
  const picker = el.shadowRoot!.querySelector(
    "lr-date-picker"
  ) as LyraDatePicker;
  await picker.updateComplete;
  picker.goToDate("2026-07-01");
  await picker.updateComplete;

  (
    picker.shadowRoot!.querySelector(
      '[data-date="2026-07-05"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;
  expect(el.open, "should stay open after the first click of a range").to.be
    .true;

  setTimeout(() =>
    (
      picker.shadowRoot!.querySelector(
        '[data-date="2026-07-10"]'
      ) as HTMLButtonElement
    ).click()
  );
  await oneEvent(el, "change");
  expect(el.open, "should close once the range selection is complete").to.be
    .false;
});

it("propagates disable-past/disable-future/with-outside-days to the nested lr-date-picker", async () => {
  const el = (await fixture(
    html`<lr-date-input
      disable-past
      disable-future
      with-outside-days
    ></lr-date-input>`
  )) as LyraDateInput;
  await el.show();
  const picker = el.shadowRoot!.querySelector(
    "lr-date-picker"
  ) as LyraDatePicker;
  await picker.updateComplete;
  expect(picker.disablePast).to.be.true;
  expect(picker.disableFuture).to.be.true;
  expect(picker.withOutsideDays).to.be.true;
});

it("links both popup-opening semantic owners to the dialog with explicit closed/open state", async () => {
  const el = (await fixture(
    html`<lr-date-input></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const expandBtn = el.shadowRoot!.querySelector(
    '[part="expand-button"]'
  ) as HTMLElement;
  const input = el.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLInputElement;
  const popup = el.shadowRoot!.querySelector('[part="popup"]') as HTMLElement;
  expect(popup.id, "expected the popup to have an id").to.not.equal("");
  expect(expandBtn.getAttribute("aria-controls")).to.equal(popup.id);
  expect(input.getAttribute("role")).to.equal("combobox");
  expect(input.getAttribute("aria-controls")).to.equal(popup.id);
  expect(input.getAttribute("aria-haspopup")).to.equal("dialog");
  expect(input.getAttribute("aria-expanded")).to.equal("false");

  await el.show();
  await el.updateComplete;
  expect(input.getAttribute("aria-expanded")).to.equal("true");
});

it("shows a formatted display value", async () => {
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLInputElement;
  expect(input.value).to.not.be.empty;
  expect(input.value).to.not.equal("2026-07-15"); // locale-formatted, not raw ISO
});

it("clears via the clear button", async () => {
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15" with-clear></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const clear = el.shadowRoot!.querySelector(
    '[part="clear-button"]'
  ) as HTMLButtonElement;
  setTimeout(() => clear.click());
  await oneEvent(el, "lr-clear");
  expect(el.value).to.equal("");
});

it("uses shared svg icons instead of literal glyphs for clear and calendar toggle", async () => {
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15" with-clear></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;

  const clearBtn = el.shadowRoot!.querySelector(
    '[part="clear-button"]'
  ) as HTMLElement;
  expect(clearBtn.querySelector("svg") != null).to.equal(true);
  expect(clearBtn.textContent?.trim()).to.equal("");

  const expandIcon = el.shadowRoot!.querySelector(
    '[part="expand-icon"]'
  ) as HTMLElement;
  expect(expandIcon.querySelector("svg") != null).to.equal(true);
  expect(expandIcon.textContent?.trim()).to.equal("");
});

it("hides the error and hint parts when empty, shows them once populated", async () => {
  const el = (await fixture(
    html`<lr-date-input></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;

  const errorPart = el.shadowRoot!.querySelector(
    '[part="error"]'
  ) as HTMLElement;
  const hintPart = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
  // Neither part can rely on `:empty` — each always contains a literal
  // `<slot>` child element, so `:empty` never matches regardless of
  // assigned/text content (same bug class fixed for lr-stat).
  expect(getComputedStyle(errorPart).display).to.equal("none");
  expect(getComputedStyle(hintPart).display).to.equal("none");

  el.errorText = "Invalid date";
  el.hint = "Use ISO format";
  await el.updateComplete;
  expect(getComputedStyle(errorPart).display).to.not.equal("none");
  expect(getComputedStyle(hintPart).display).to.not.equal("none");
});

it('uses the narrower of the viewport clamp and the design maximum for the popup', async () => {
  const el = await fixture<LyraDateInput>(html`<lr-date-input></lr-date-input>`);
  const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
  popup.style.setProperty('--lr-popover-viewport-clamp', '120px');
  popup.style.setProperty('--lr-size-28rem', '180px');
  expect(getComputedStyle(popup).maxInlineSize).to.equal('120px');
  popup.style.setProperty('--lr-popover-viewport-clamp', '220px');
  expect(getComputedStyle(popup).maxInlineSize).to.equal('180px');
});

it("renders no calendar while disabled or readonly, and drops an open one once its forced close settles", async () => {
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15" disabled></lr-date-input>`
  )) as LyraDateInput;
  await el.show();
  expect(el.shadowRoot!.querySelector("lr-date-picker") === null, "a disabled field never opens").to.equal(true);

  el.disabled = false;
  el.readonly = true;
  await el.show();
  expect(el.shadowRoot!.querySelector("lr-date-picker") === null, "a readonly field never opens").to.equal(true);

  el.readonly = false;
  await el.show();
  expect(el.shadowRoot!.querySelector("lr-date-picker") !== null, "an open field renders it").to.equal(true);
  const closed = new Promise((resolve) => el.addEventListener("lr-after-hide", resolve, { once: true }));
  el.disabled = true;
  await closed;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector("lr-date-picker") === null, "the settled close drops it").to.equal(true);
});

it("shows a not-allowed cursor on the disabled input wrapper", async () => {
  const el = (await fixture(
    html`<lr-date-input disabled></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const wrapper = el.shadowRoot!.querySelector(
    '[part="input-wrapper"]'
  ) as HTMLElement;
  expect(getComputedStyle(wrapper).cursor).to.equal("not-allowed");
});

it("round-trips its own localized Arabic digits and bidi marks as Gregorian ISO", async () => {
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15" locale="ar-EG"></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLInputElement;
  const rendered = input.value;
  expect(rendered).to.match(/[٠-٩]/);
  el.value = "";
  await el.updateComplete;
  input.value = rendered;
  input.dispatchEvent(new Event("change"));
  expect(el.value).to.equal("2026-07-15");
});

it("accepts Unicode decimal digits from a non-locale script when parsing", async () => {
  const el = (await fixture(
    html`<lr-date-input value="" locale="en-US"></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
  input.value = "२०२६-०७-१५\u200f";
  input.dispatchEvent(new Event("change"));
  expect(el.value).to.equal("2026-07-15");
});

it("applies the shared focus-ring tokens to the clear and expand buttons", async () => {
  const el = (await fixture(html`<lr-date-input data-lr-theme-scope with-clear value="2026-07-15"
    style="--lr-focus-ring-width: 3px; --lr-focus-ring-color: rgb(1, 2, 3)"></lr-date-input>`)) as LyraDateInput;
  await el.updateComplete;
  for (const part of ["clear-button", "expand-button"]) {
    const button = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
    await focusByKeyboard(button);
    expect(button.matches(":focus-visible"), `${part} keyboard focus`).to.equal(true);
    const style = getComputedStyle(button);
    expect(style.outlineWidth, `${part} ring width`).to.equal("3px");
    expect(style.outlineColor, `${part} ring colour`).to.equal("rgb(1, 2, 3)");
  }
});

it("round-trips a rendered range string typed back into the field", async () => {
  const el = (await fixture(
    html`<lr-date-input
      mode="range"
      value="2026-05-01/2026-05-15"
    ></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  const rendered = input.value; // the actual locale-formatted range this component rendered
  expect(
    rendered,
    "expected the en-dash range separator in the rendered text"
  ).to.include(" – ");

  // Clear the committed value first so the assertion below can only pass if
  // parseRangeText actually recovers '2026-05-01/2026-05-15' from the typed
  // text -- a stale, never-reset `el.value` would otherwise make this pass
  // trivially even with completely broken parsing.
  el.value = "";
  await el.updateComplete;

  input.value = rendered; // re-type the exact displayed text
  input.dispatchEvent(new Event("change"));
  expect(el.value).to.equal("2026-05-01/2026-05-15");
});

it("also accepts a raw ISO range typed directly, as a convenience", async () => {
  const el = (await fixture(
    html`<lr-date-input mode="range"></lr-date-input>`
  )) as LyraDateInput;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  input.value = "2026-05-01/2026-05-15";
  input.dispatchEvent(new Event("change"));
  expect(el.value).to.equal("2026-05-01/2026-05-15");
});

it("retains a typed date outside min/max and reports rangeOverflow rather than badInput", async () => {
  const el = (await fixture(
    html`<lr-date-input min="2026-01-01" max="2026-12-31"></lr-date-input>`
  )) as LyraDateInput;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  input.value = "2027-01-01";
  input.dispatchEvent(new Event("change"));
  expect(el.value).to.equal("2027-01-01");
  expect(el.internals.validity.rangeOverflow).to.be.true;
  expect(el.internals.validity.badInput).to.be.false;
  expect(el.checkValidity()).to.be.false;
});

it("retains a typed date before disable-past's today floor and reports rangeUnderflow", async () => {
  const el = (await fixture(
    html`<lr-date-input disable-past></lr-date-input>`
  )) as LyraDateInput;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  input.value = "2000-01-01";
  input.dispatchEvent(new Event("change"));
  expect(el.value).to.equal("2000-01-01");
  expect(el.internals.validity.rangeUnderflow).to.be.true;
  expect(el.internals.validity.badInput).to.be.false;
  expect(el.checkValidity()).to.be.false;
});

it("keeps the clear button disabled while the control is disabled", async () => {
  const el = (await fixture(
    html`<lr-date-input disabled with-clear value="2026-01-01"></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const clearBtn = el.shadowRoot!.querySelector(
    '[part="clear-button"]'
  ) as HTMLButtonElement | null;
  expect(clearBtn?.disabled).to.be.true;
});

it("keeps the clear button disabled while the control is readonly", async () => {
  const el = (await fixture(
    html`<lr-date-input readonly with-clear value="2026-01-01"></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const clearBtn = el.shadowRoot!.querySelector(
    '[part="clear-button"]'
  ) as HTMLButtonElement | null;
  expect(clearBtn?.disabled).to.be.true;
});

it("re-binds positioning when reopened after a disconnect+reconnect while open", async () => {
  const el = (await fixture(
    html`<lr-date-input open></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const parent = el.parentElement!;
  el.remove();
  parent.appendChild(el);
  await el.updateComplete;
  await el.show();
  const popup = el.shadowRoot!.querySelector(
    '[part="popup"] [part="date-picker"]'
  )!;
  expect(popup != null).to.equal(true); // the reopened calendar renders and is positioned again
  expect(el.shadowRoot!.querySelector('[part="popup"]')!.hasAttribute("data-positioned")).to.equal(true);
});

it("resets `open` on disconnect so a later reconnect starts from a clean, re-bindable state", async () => {
  // Regression test: disconnectedCallback used to tear down the position
  // listener (cleanupFn) and the document pointerdown listener but never
  // reset `open` itself -- so `open` stayed stuck `true` across a
  // disconnect, and because `updated()` only rebinds positioning when
  // `open` *changes*, a reconnect while still nominally "open" would never
  // re-run `place()`.
  const el = (await fixture(
    html`<lr-date-input open></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const parent = el.parentElement!;
  el.remove();
  expect(el.open, "disconnect should reset open").to.be.false;
  parent.appendChild(el);
});

it("normalizes a typed reversed range into from-before-to order", async () => {
  const el = (await fixture(
    html`<lr-date-input mode="range"></lr-date-input>`
  )) as LyraDateInput;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  input.value = "2026-05-15/2026-05-01";
  input.dispatchEvent(new Event("change"));
  expect(el.value).to.equal("2026-05-01/2026-05-15");
});

it("still parses a non-zero-padded, year-first ISO-ish date -- a 4-digit first group is unambiguously a year", async () => {
  // Regression test: parseOneDate used to route this through Date.parse()
  // directly and it parsed fine ("2026-7-15" -> July 15, 2026). Once the
  // ambiguous-date regex (\d{1,4} per group) was introduced to handle
  // genuinely ambiguous locale-ordered dates like "15/07/2026", this
  // non-padded-but-unambiguous year-first string started matching that same
  // regex too and got misrouted through localeDateOrder()'s day/month/year
  // guessing -- which, for a western field order, does not treat the first
  // group as the year, and rejects the date. A 4-digit first group is
  // unambiguously a year (this is exactly ISO 8601's own year-first
  // convention, just without zero-padding) regardless of locale/separator,
  // so it must be routed straight through parseISO() instead.
  const el = (await fixture(
    html`<lr-date-input></lr-date-input>`
  )) as LyraDateInput;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  input.value = "2026-7-15";
  input.dispatchEvent(new Event("change"));
  expect(el.value).to.equal("2026-07-15");
});

it("defaults the clear/expand/dialog labels to English but lets them be overridden for other locales", async () => {
  const el = (await fixture(
    html`<lr-date-input with-clear value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;

  const clearBtn = () => el.shadowRoot!.querySelector('[part="clear-button"]')!;
  const expandBtn = () =>
    el.shadowRoot!.querySelector('[part="expand-button"]')!;
  const popup = () => el.shadowRoot!.querySelector('[part="popup"]')!;

  expect(clearBtn().getAttribute("aria-label")).to.equal("Clear");
  expect(expandBtn().getAttribute("aria-label")).to.equal("Open calendar");
  expect(popup().getAttribute("aria-label")).to.equal("Choose date");

  el.clearLabel = "Effacer";
  el.openLabel = "Ouvrir le calendrier";
  el.dialogLabel = "Choisir une date";
  await el.updateComplete;

  expect(clearBtn().getAttribute("aria-label")).to.equal("Effacer");
  expect(expandBtn().getAttribute("aria-label")).to.equal(
    "Ouvrir le calendrier"
  );
  expect(popup().getAttribute("aria-label")).to.equal("Choisir une date");
});

it("routes clear, expand, and dialog labels through .strings", async () => {
  const el = (await fixture(
    html`<lr-date-input with-clear value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  el.strings = {
    clear: "Effacer via strings",
    openCalendar: "Ouvrir via strings",
    chooseDate: "Choisir via strings",
  };
  await el.updateComplete;

  expect(
    el
      .shadowRoot!.querySelector('[part="clear-button"]')!
      .getAttribute("aria-label")
  ).to.equal("Effacer via strings");
  expect(
    el
      .shadowRoot!.querySelector('[part="expand-button"]')!
      .getAttribute("aria-label")
  ).to.equal("Ouvrir via strings");
  expect(
    el.shadowRoot!.querySelector('[part="popup"]')!.getAttribute("aria-label")
  ).to.equal("Choisir via strings");
});

it("selectionStart/selectionEnd/selectionDirection setters operate on the internal input", async () => {
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  el.focus();

  el.selectionStart = 1;
  expect(el.input!.selectionStart).to.equal(1);

  el.selectionEnd = 3;
  expect(el.input!.selectionEnd).to.equal(3);

  el.selectionDirection = "backward";
  expect(el.selectionDirection).to.equal("backward");

  // Nullable range endpoints use the native zero default instead of leaving a
  // stale selection behind.
  el.selectionStart = null;
  el.selectionEnd = null;
  expect(el.input!.selectionStart).to.equal(0);
  expect(el.input!.selectionEnd).to.equal(0);

  // Native text inputs normalize their nullable "none" direction assignment to
  // their forward default. The important host contract is that the null write
  // reaches the input and clears the previous backward direction.
  el.selectionEnd = 2;
  el.selectionDirection = null;
  expect(el.selectionDirection).to.equal("forward");
});

it("setRangeText() with only a replacement string uses the single-argument native overload", async () => {
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  el.focus();
  el.select(); // select the whole displayed text so a bare replacement covers it entirely
  const displayed = el.input!.value;
  const replaced = displayed.replace("15", "20");
  el.setRangeText(replaced);
  expect(el.value).to.equal("2026-07-20");
});

it("min/max setters tolerate a null assignment, normalizing to an empty string", async () => {
  const el = (await fixture(
    html`<lr-date-input
      value="2026-07-15"
      min="2026-01-01"
      max="2026-12-31"
    ></lr-date-input>`
  )) as LyraDateInput;
  (el as unknown as { min: string | null }).min = null;
  expect(el.min).to.equal("");
  (el as unknown as { max: string | null }).max = null;
  expect(el.max).to.equal("");
});

it("value setter tolerates a null assignment, normalizing to an empty string", async () => {
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  (el as unknown as { value: string | null }).value = null;
  expect(el.value).to.equal("");
});

it("normalizes a malformed value with more than two slash-separated parts to empty", async () => {
  const el = (await fixture(
    html`<lr-date-input
      value="2026-07-15/2026-07-20/2026-07-25"
    ></lr-date-input>`
  )) as LyraDateInput;
  expect(el.value).to.equal("");
});

it("flags badInput defensively if a committed value fails a later strict-ISO re-check", async () => {
  // valueDates() guards every part with parseStrictISO() again at validity-check time, even
  // though normalizeCommittedValue() already rejects a bad value before it is ever committed --
  // this proves that second guard actually does something if that invariant is ever violated.
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  expect(el.checkValidity()).to.be.true;

  (el as unknown as { parseStrictISO(): null }).parseStrictISO = () => null;
  el.min = "2026-01-01"; // re-runs updateValidity() without re-normalizing `value`
  expect(el.internals.validity.badInput).to.be.true;
  expect(el.checkValidity()).to.be.false;
});

it("ignores a visibilitychange event while the document is hidden", async () => {
  const el = (await fixture(
    html`<lr-date-input value="2026-07-14" disable-past></lr-date-input>`
  )) as LyraDateInput;
  const clock = el as unknown as { now: () => Date };
  clock.now = () => new Date(2026, 6, 14, 23, 59);
  expect(el.checkValidity()).to.be.true;
  clock.now = () => new Date(2026, 6, 15, 0, 1);

  Object.defineProperty(el.ownerDocument, "visibilityState", {
    value: "hidden",
    configurable: true,
  });
  try {
    el.ownerDocument.dispatchEvent(new Event("visibilitychange"));
    await el.updateComplete;
    expect(el.internals.validity.rangeUnderflow).to.be.false;
  } finally {
    delete (el.ownerDocument as unknown as { visibilityState?: unknown })
      .visibilityState;
  }
});

it("show() no-ops while already open or readonly; hide() no-ops when already closed", async () => {
  const el = (await fixture(
    html`<lr-date-input></lr-date-input>`
  )) as LyraDateInput;
  expect(el.open).to.be.false;
  el.hide(); // already closed -- no-op
  expect(el.open).to.be.false;

  el.show();
  await el.updateComplete;
  expect(el.open).to.be.true;
  el.show(); // already open -- no-op
  expect(el.open).to.be.true;
  el.hide();
  await el.updateComplete;

  el.readonly = true;
  await el.updateComplete;
  el.show(); // readonly -- no-op
  expect(el.open).to.be.false;
});

it("commits an empty typed value once its trimmed text is blank", async () => {
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLInputElement;
  input.value = "   "; // whitespace-only -- trims to empty
  setTimeout(() => input.dispatchEvent(new Event("change")));
  await oneEvent(el, "change");
  expect(el.value).to.equal("");
  expect(el.internals.validity.badInput).to.be.false;
});

it("parses a non-ambiguous, human-readable date string via Date.parse() as a last resort", async () => {
  const el = (await fixture(
    html`<lr-date-input></lr-date-input>`
  )) as LyraDateInput;
  const input = el.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLInputElement;
  input.value = "July 15, 2026";
  setTimeout(() => input.dispatchEvent(new Event("change")));
  await oneEvent(el, "change");
  expect(el.value).to.equal("2026-07-15");
});

for (const [text, value] of [
  ["Feb 30, 2026", ""],
  ["31 April 2026", ""],
  ["15 January 2026", "2026-01-15"],
  ["2026-01-15T00:00:00Z", "2026-01-15"],
  ["2026-01-15T23:30:00-11:00", "2026-01-15"],
  ["Thu, 15 Jan 2026 23:59:00 GMT", "2026-01-15"],
  ["Thu, 15 Jan 2026 00:00:00 GMT", "2026-01-15"],
] as const) {
  it(`reads "${text}" as ${value || "no date"}, never as another day`, async () => {
    const el = (await fixture(html`<lr-date-input></lr-date-input>`)) as LyraDateInput;
    const input = el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
    input.value = text;
    input.dispatchEvent(new Event("change"));
    await el.updateComplete;
    expect(el.value).to.equal(value);
    expect(el.internals.validity.badInput).to.equal(value === "");
  });
}

// -- Outside dismissal and slotted supporting text --------------------------
it("closes an open calendar on an outside pointerdown but not one inside the host", async () => {
  const el = (await fixture(
    html`<lr-date-input></lr-date-input>`
  )) as LyraDateInput;
  el.open = true;
  await el.updateComplete;
  expect(el.open).to.be.true;

  el.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, composed: true })
  );
  await el.updateComplete;
  expect(el.open, "a pointerdown on the host keeps it open").to.be.true;

  document.body.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, composed: true })
  );
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it("restores the opener when the popup is closed by assigning open = false", async () => {
  // Escape and a finalized selection both close through `hide(true)`, which raises the private
  // restore flag. An application that closes the popup by assigning the property directly never
  // goes through `hide()` at all -- and the popup hides with `visibility: hidden`, which
  // force-blurs whatever was focused inside it. Without a live "focus is still inside the popup"
  // term, a keyboard user standing on a calendar day is dropped onto <body>.
  const el = (await fixture(
    html`<lr-date-input
      style="--show-duration: 0s; --hide-duration: 0s"
    ></lr-date-input>`
  )) as LyraDateInput;
  const expand = el.shadowRoot!.querySelector(
    '[part="expand-button"]'
  ) as HTMLButtonElement;
  expand.focus();
  await el.show();
  const picker = el.shadowRoot!.querySelector(
    "lr-date-picker"
  ) as LyraDatePicker;
  await picker.updateComplete;
  const day = picker.shadowRoot!.querySelector(
    '[part~="day"][tabindex="0"]'
  ) as HTMLButtonElement;
  day.focus();
  expect(
    picker.shadowRoot!.activeElement === day,
    "a calendar day must really hold focus before the popup closes"
  ).to.equal(true);

  el.open = false;
  await el.updateComplete;
  // The platform's force-blur for the now-hidden popup lands on a later rendering step, so give
  // it one before reading focus -- otherwise the unfixed component looks fine for one microtask.
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  await new Promise((r) => requestAnimationFrame(() => r(null)));

  // Report the stranded host's tag name rather than a bare `undefined` when this regresses.
  const restored =
    el.shadowRoot!.activeElement?.getAttribute("part") ??
    document.activeElement?.localName;
  expect(
    restored,
    "a direct `open = false` must hand focus back to the trigger, not strand it on <body>"
  ).to.equal("expand-button");
  expect(document.activeElement?.localName).to.equal("lr-date-input");
});

it("tracks slotted hint and error content through slotchange", async () => {
  const el = (await fixture(html`
    <lr-date-input>
      <span slot="hint">Any date after today</span>
      <span slot="error">Required</span>
    </lr-date-input>
  `)) as LyraDateInput;
  await el.updateComplete;
  const hint = el.shadowRoot!.querySelector<HTMLElement>('[part="hint"]')!;
  const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
  expect(hint.hidden).to.be.false;
  expect(error.hidden).to.be.false;

  el.querySelector('[slot="hint"]')!.remove();
  el.querySelector('[slot="error"]')!.remove();
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  await el.updateComplete;
  expect(hint.hidden).to.be.true;
  expect(error.hidden).to.be.true;
});

//    Enter commit. -----------------------------------------------------------------------------
it("falls back to the hardcoded month/day/year order when Intl.DateTimeFormat.formatToParts throws", async () => {
  const el = (await fixture(
    html`<lr-date-input></lr-date-input>`
  )) as LyraDateInput;
  const input = el.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLInputElement;
  const original = Intl.DateTimeFormat.prototype.formatToParts;
  Intl.DateTimeFormat.prototype.formatToParts = function () {
    throw new RangeError("forced failure for coverage");
  };
  try {
    input.value = "07/15/2026"; // month/day/year fallback -> July 15, 2026
    input.dispatchEvent(new Event("change"));
  } finally {
    Intl.DateTimeFormat.prototype.formatToParts = original;
  }
  expect(el.value).to.equal("2026-07-15");
});

it("setting validationTarget overrides the default input anchor", async () => {
  const el = (await fixture(
    html`<lr-date-input></lr-date-input>`
  )) as LyraDateInput;
  const anchor = document.createElement("span");
  expect(el.validationTarget === el.input).to.equal(true);
  el.validationTarget = anchor;
  expect(el.validationTarget === anchor).to.equal(true);
  el.validationTarget = undefined;
  expect(el.validationTarget === el.input).to.equal(true);
});

it("reads valueAsRange back in range mode and reports nulls outside it", async () => {
  const el = (await fixture(
    html`<lr-date-input
      mode="range"
      value="2026-07-10/2026-07-15"
    ></lr-date-input>`
  )) as LyraDateInput;
  expect(el.valueAsRange.from?.getDate()).to.equal(10);
  expect(el.valueAsRange.to?.getDate()).to.equal(15);
  el.mode = "single";
  expect(el.valueAsRange).to.deep.equal({ from: null, to: null });
});

it("normalizes reversed valueAsRange assignments and clears null endpoints", async () => {
  const el = (await fixture(
    html`<lr-date-input mode="range"></lr-date-input>`
  )) as LyraDateInput;

  el.valueAsRange = { from: new Date(2026, 6, 20), to: new Date(2026, 6, 10) };
  expect(el.value).to.equal("2026-07-10/2026-07-20");
  expect(el.valueAsRange.from?.getDate()).to.equal(10);
  expect(el.valueAsRange.to?.getDate()).to.equal(20);

  el.valueAsRange = { from: null, to: null };
  expect(el.value).to.equal("");
  expect(el.valueAsRange).to.deep.equal({ from: null, to: null });
});

it("treats a throwing isDateDisabled predicate as not-disabled rather than propagating", async () => {
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  el.isDateDisabled = () => {
    throw new Error("boom");
  };
  expect(() => el.checkValidity()).to.not.throw();
  expect(el.checkValidity()).to.be.true;
});

it("flags rangeUnderflow/rangeOverflow against minRange/maxRange", async () => {
  const short = (await fixture(html`
    <lr-date-input
      mode="range"
      value="2026-07-10/2026-07-11"
      min-range="5"
    ></lr-date-input>
  `)) as LyraDateInput;
  expect(short.checkValidity()).to.be.false;
  expect(short.internals.validity.rangeUnderflow).to.be.true;

  const long = (await fixture(html`
    <lr-date-input
      mode="range"
      value="2026-07-01/2026-07-31"
      max-range="5"
    ></lr-date-input>
  `)) as LyraDateInput;
  expect(long.checkValidity()).to.be.false;
  expect(long.internals.validity.rangeOverflow).to.be.true;
});

it("removes a previously-registered interaction listener when assumeInteractionOn drops it", async () => {
  const el = (await fixture(
    html`<lr-date-input></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const priv = el as unknown as {
    interactionListeners: Map<string, EventListener>;
  };
  expect(priv.interactionListeners.has("input")).to.be.true;
  el.assumeInteractionOn = [];
  await el.updateComplete;
  expect(priv.interactionListeners.has("input")).to.be.false;
});

it("Alt+ArrowDown opens the calendar from the keyboard and prevents the default action", async () => {
  const el = (await fixture(
    html`<lr-date-input></lr-date-input>`
  )) as LyraDateInput;
  const input = el.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLInputElement;
  const event = new KeyboardEvent("keydown", {
    key: "ArrowDown",
    altKey: true,
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  input.dispatchEvent(event);
  expect(event.defaultPrevented).to.be.true;
  expect(el.open).to.be.true;
});

it("contains an unbroken end adornment in a 320px LTR or RTL allocation", async () => {
  const adornment = "LocalizedDateMetadata".repeat(64);
  for (const direction of ["ltr", "rtl"] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div
        dir=${direction}
        style="inline-size: 320px; max-inline-size: 320px; overflow: auto"
      >
        <lr-date-input style="max-inline-size: 100%"
          ><span slot="end">${adornment}</span></lr-date-input
        >
      </div>
    `);
    const el = wrapper.querySelector("lr-date-input") as LyraDateInput;
    const inputWrapper = el.shadowRoot!.querySelector<HTMLElement>(
      '[part="input-wrapper"]'
    )!;
    expect(
      wrapper.scrollWidth,
      `${direction} wrapper scroll width`
    ).to.be.at.most(wrapper.clientWidth);
    expect(
      inputWrapper.scrollWidth,
      `${direction} input wrapper scroll width`
    ).to.be.at.most(inputWrapper.clientWidth);
  }
});

it('keeps date rows on the shared height ladder with calendar and clear targets of at least 24px', async () => {
  for (const [size, height] of [['2xs', 26], ['xs', 26], ['s', 32], ['m', 36], ['l', 40], ['xl', 56]] as const) {
    const el = await fixture<LyraDateInput>(html`<lr-date-input size=${size} value="2026-09-07" with-clear></lr-date-input>`);
    const row = el.shadowRoot!.querySelector<HTMLElement>('[part="input-wrapper"]')!;
    expect(row.getBoundingClientRect().height, size).to.be.closeTo(height, 0.1);
    for (const part of ['clear-button', 'expand-button']) {
      const rect = el.shadowRoot!.querySelector(`[part="${part}"]`)!.getBoundingClientRect();
      expect(rect.width, `${size} ${part}`).to.be.at.least(24);
      expect(rect.height, `${size} ${part}`).to.be.at.least(24);
      expect(rect.height, `${size} ${part}`).to.be.at.most(row.getBoundingClientRect().height);
    }
  }
});

it('accepts `clearable` as a synced non-reflected alias of canonical `with-clear`', async () => {
  const el = (await fixture(html`<lr-date-input clearable value="2026-07-15"></lr-date-input>`)) as LyraDateInput;
  await el.updateComplete;
  expect([el.withClear, el.clearable, el.hasAttribute('with-clear')]).to.deep.equal([true, true, true]);
  const clear = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]');
  expect(clear !== null, 'the clear action renders').to.equal(true);
  clear!.click();
  await el.updateComplete;
  expect(el.value).to.equal('');
  el.clearable = false;
  el.value = '2026-07-15';
  await el.updateComplete;
  expect([el.withClear, el.clearable, el.hasAttribute('with-clear')]).to.deep.equal([false, false, false]);
  expect(el.shadowRoot!.querySelector('[part="clear-button"]') === null, 'neither spelling set').to.equal(true);

  const fresh = (await fixture(html`<lr-date-input value="2026-07-15"></lr-date-input>`)) as LyraDateInput;
  fresh.clearable = true;
  await fresh.updateComplete;
  expect([fresh.withClear, fresh.clearable, fresh.hasAttribute('with-clear'), fresh.hasAttribute('clearable')]).to.deep.equal([
    true, true, true, false,
  ]);
  fresh.withClear = false;
  await fresh.updateComplete;
  expect([fresh.withClear, fresh.clearable, fresh.hasAttribute('with-clear'), fresh.hasAttribute('clearable')]).to.deep.equal([
    false, false, false, false,
  ]);
});

it("closes on an outside press even when the pressed element stops pointerdown propagation", async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-date-input value="2026-07-15"></lr-date-input>
    <button id="outside" style="margin-block-start: 400px">Outside</button>
  </div>`);
  const el = wrapper.querySelector("lr-date-input") as LyraDateInput;
  const outside = wrapper.querySelector<HTMLButtonElement>("#outside")!;
  outside.addEventListener("pointerdown", (event) => event.stopPropagation());
  await el.show();
  const rect = outside.getBoundingClientRect();
  try {
    await sendMouse({ type: "click", position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
    await el.updateComplete;
    expect(el.open).to.equal(false);
  } finally {
    await resetMouse();
  }
});

it("returns focus to the field when its clear button empties it, unlike clear()", async () => {
  const el = (await fixture(html`<lr-date-input with-clear value="2026-07-15"></lr-date-input>`)) as LyraDateInput;
  await el.updateComplete;
  const order: string[] = [];
  for (const type of ["input", "change", "lr-clear"]) el.addEventListener(type, () => order.push(type));
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!.click();
  await el.updateComplete;
  expect(order).to.deep.equal(["input", "change", "lr-clear"]);
  expect(el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="input"]'), "focus returns to the field").to.equal(true);
});

it("reads and writes valueAsLocalDate (local midnight, like valueAsDate) and valueAsUTCDate (UTC midnight)", async () => {
  const el = (await fixture(html`<lr-date-input value="2026-10-06"></lr-date-input>`)) as LyraDateInput;
  expect(el.valueAsLocalDate!.getTime()).to.equal(el.valueAsDate!.getTime());
  expect(el.valueAsUTCDate!.toISOString()).to.equal("2026-10-06T00:00:00.000Z");
  el.valueAsUTCDate = new Date("2026-12-31T00:00:00Z");
  const utc = el.value;
  el.valueAsLocalDate = new Date(2027, 0, 2, 23, 30);
  expect([utc, el.value]).to.deep.equal(["2026-12-31", "2027-01-02"]);
  el.mode = "range";
  el.value = "2026-10-06/2026-10-09";
  expect([el.valueAsLocalDate, el.valueAsUTCDate]).to.deep.equal([null, null]);
});

it("renders its calendar only while the popup is open or settling", async () => {
  const el = (await fixture(html`<lr-date-input value="2026-07-15"></lr-date-input>`)) as LyraDateInput;
  const picker = () => el.shadowRoot!.querySelector("lr-date-picker");
  expect(picker() === null, "a closed field carries no calendar").to.equal(true);
  await el.show();
  expect(picker() !== null).to.equal(true);
  await el.hide();
  await el.updateComplete;
  expect(picker() === null, "the settled close drops it").to.equal(true);
});

it("shares the text-field native passthrough shape: boolean autocorrect, inputMode aliases, name", async () => {
  const el = (await fixture(
    html`<lr-date-input name="due" autocorrect="off" inputmode="numeric"></lr-date-input>`
  )) as LyraDateInput;
  const native = () => el.shadowRoot!.querySelector("input[part=\"input\"]") as HTMLInputElement;
  expect(el.autocorrect).to.equal(false);
  expect(native().getAttribute("autocorrect")).to.equal("off");
  expect(el.inputMode).to.equal("numeric");
  expect(native().getAttribute("name")).to.equal("due");
  el.autocorrect = true;
  el.inputmode = "text";
  el.enterkeyhint = "go";
  await el.updateComplete;
  expect(el.autocorrect).to.equal(true);
  expect(el.inputmode).to.equal("text");
  expect(el.enterkeyhint).to.equal("go");
  expect(el.inputMode).to.equal("text");
  expect(native().getAttribute("inputmode")).to.equal("text");
  expect(native().getAttribute("enterkeyhint")).to.equal("go");
});

it('rejects unreadable validator results with a localized validation error', async () => {
  const el = await fixture<LyraDateInput>(html`<lr-date-input .strings=${{ dateInputInvalid: 'Date rejected' }}></lr-date-input>`);
  el.validators = [() => new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('unreadable'); },
    ownKeys() { throw new Error('unreadable'); } })];
  expect(el.checkValidity()).to.equal(false);
  expect(el.validity.customError).to.equal(true);
  expect(el.validationMessage).to.equal('Date rejected');
});

it('limits the calendar popup to both dimensions reported by placement', async () => {
  const el = await fixture<LyraDateInput>(html`<lr-date-input></lr-date-input>`);
  await el.show();
  const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
  popup.style.setProperty('--lr-positioner-available-block-size', '50px');
  popup.style.setProperty('--lr-positioner-available-inline-size', '90px');
  expect(getComputedStyle(popup).maxBlockSize).to.equal('50px');
  expect(getComputedStyle(popup).maxInlineSize).to.equal('90px');
});

it('shares selection endpoints and editing hints with the rendered input', async () => {
  const el = await fixture<LyraDateInput>(html`<lr-date-input value="2026-07-15"></lr-date-input>`);
  el.inputmode = 'numeric';
  el.enterkeyhint = 'go';
  el.autocorrect = false;
  await el.updateComplete;
  // The attributes are the contract; the IDL reflections are missing in some engines, where an
  // IDL comparison would pass as undefined === undefined.
  expect(el.input!.getAttribute('inputmode')).to.equal('numeric');
  expect(el.enterKeyHint).to.equal('go');
  expect(el.input!.getAttribute('enterkeyhint')).to.equal('go');
  expect(el.input!.getAttribute('autocorrect')).to.equal('off');
  el.selectionStart = 1;
  el.selectionEnd = 4;
  el.selectionDirection = 'backward';
  expect([el.input!.selectionStart, el.input!.selectionEnd, el.input!.selectionDirection]).to.deep.equal([1, 4, 'backward']);
});

it('commits controlled property and attribute writes without popup lifecycle events', async () => {
  const el = await fixture<LyraDateInput>(html`<lr-date-input style="--show-duration: 0s; --hide-duration: 0s"></lr-date-input>`);
  const names: string[] = [];
  for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) {
    el.addEventListener(name, event => {
      names.push(name);
      event.preventDefault();
    });
  }
  for (const write of [(open: boolean) => { el.open = open; }, (open: boolean) => { el.toggleAttribute('open', open); }]) {
    write(true);
    expect(el.open).to.equal(true);
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    await waitUntil(() => popup.hasAttribute('data-positioned'));
    expect(el.hasAttribute('open')).to.equal(true);
    await el.hide();
    expect(el.open).to.equal(true);
    write(false);
    expect(el.open).to.equal(false);
    await waitUntil(() => popup.hidden);
    expect(el.hasAttribute('open')).to.equal(false);
    await el.show();
    expect(el.open).to.equal(false);
  }
  expect(names).to.deep.equal(['lr-hide', 'lr-show', 'lr-hide', 'lr-show']);
});

it('keeps a controlled write made inside a vetoed popup request', async () => {
  const el = await fixture<LyraDateInput>(html`<lr-date-input></lr-date-input>`);
  el.addEventListener('lr-show', event => {
    el.open = true;
    event.preventDefault();
  }, { once: true });
  await el.show();
  expect(el.open).to.equal(true);
  await el.hide();
  expect(el.open).to.equal(false);
});

it('reports the previous ISO value on typed edits, calendar picks and clearing', async () => {
  const el = await fixture<LyraDateInput>(html`<lr-date-input value="2026-07-01"></lr-date-input>`);
  const edits: unknown[] = [];
  const commits: unknown[] = [];
  el.addEventListener('lr-input', event => edits.push(event.detail));
  el.addEventListener('lr-change', event => commits.push(event.detail));
  el.input!.value = '2026-07-02';
  el.input!.dispatchEvent(new Event('change'));
  await el.show();
  el.shadowRoot!.querySelector('lr-date-picker')!.shadowRoot!.querySelector<HTMLButtonElement>('[data-date="2026-07-03"]')!.click();
  el.clear();
  const expected = [
    { value: '2026-07-02', previousValue: '2026-07-01' },
    { value: '2026-07-03', previousValue: '2026-07-02' },
    { value: '', previousValue: '2026-07-03' },
  ];
  expect(edits).to.deep.equal(expected);
  expect(commits).to.deep.equal(expected);
});

it('rejects an opening if the listener disables or removes the date field', async () => {
  for (const action of ['disable', 'remove'] as const) {
    const el = await fixture<LyraDateInput>(html`<lr-date-input></lr-date-input>`);
    el.addEventListener('lr-show', () => {
      if (action === 'disable') el.disabled = true;
      else el.remove();
    }, { once: true });
    await el.show();
    expect(el.open).to.equal(false);
  }
});

it('keeps calendar view events inside the popup and accepts a standalone calendar commit', async () => {
  const el = await fixture<LyraDateInput>(html`<lr-date-input value="2026-07-02"></lr-date-input>`);
  await el.show();
  const calendar = el.shadowRoot!.querySelector('lr-date-picker')!;
  let outside = 0;
  el.addEventListener('lr-view-change', () => outside++);
  const changedView = oneEvent(calendar, 'lr-view-change');
  calendar.shadowRoot!.querySelector<HTMLButtonElement>('[part="title"]')!.click();
  const { detail } = await changedView;
  expect(detail.view).to.equal('months');
  expect(detail.date.getFullYear()).to.equal(2026);
  expect(outside).to.equal(0);
  const committed = oneEvent(el, 'lr-change');
  calendar.value = '2026-07-03';
  calendar.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  expect((await committed).detail).to.deep.equal({ previousValue: '2026-07-02', value: '2026-07-03' });
});

it('keeps observing valid validators when another entry cannot be inspected', async () => {
  const el = await fixture<LyraDateInput>(html`<lr-date-input value="2026-07-15"></lr-date-input>`);
  const broken = new Proxy({ checkValidity: () => ({ isValid: true, invalidKeys: [], message: '' }) }, {
    has() { throw new Error('Unreadable validator'); },
  });
  const validator = {
    observedAttributes: ['data-rule'],
    checkValidity: () => ({ isValid: !el.hasAttribute('data-rule'), invalidKeys: ['customError' as const], message: 'Rule' }),
  };
  el.validators = [validator, broken];
  await el.updateComplete;
  el.setAttribute('data-rule', '');
  await waitUntil(() => el.validationMessage === 'Rule');
});

for (const action of ['remove', 'disable', 'readonly'] as const) {
  it(`closes the date popup when a hide listener vetoes and then applies ${action}`, async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input></lr-date-input>`);
    await el.show();
    el.addEventListener('lr-hide', event => {
      event.preventDefault();
      if (action === 'remove') el.remove();
      else if (action === 'disable') el.disabled = true;
      else el.readonly = true;
    }, { once: true });
    await el.hide();
    if (action === 'remove') await fixture(el);
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
  });
}

it('accepts a disconnected open property when selector matching is unavailable', () => {
  const el = document.createElement('lr-date-input');
  Object.defineProperty(el, 'matches', { configurable: true, value: undefined });
  el.open = true;
  expect(el.open).to.equal(true);
});

it('shows a not-allowed cursor on disabled actions and a default cursor while readonly', async () => {
  const disabled = await fixture<LyraDateInput>(html`<lr-date-input disabled with-clear value="2026-01-01"></lr-date-input>`);
  for (const name of ['clear-button', 'expand-button']) {
    const button = disabled.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${name}"]`)!;
    expect(getComputedStyle(button).cursor).to.equal('not-allowed');
  }
  const readonly = await fixture<LyraDateInput>(html`<lr-date-input readonly with-clear value="2026-01-01"></lr-date-input>`);
  for (const name of ['clear-button', 'expand-button']) {
    const button = readonly.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${name}"]`)!;
    expect(getComputedStyle(button).cursor).to.equal('default');
  }
  const enabled = await fixture<LyraDateInput>(html`<lr-date-input with-clear value="2026-01-01"></lr-date-input>`);
  expect(getComputedStyle(enabled.shadowRoot!.querySelector('[part="expand-button"]')!).cursor).to.equal('pointer');
});

it('forwards .strings to the nested calendar navigation labels', async () => {
  const el = await fixture<LyraDateInput>(html`<lr-date-input value="2026-07-15"></lr-date-input>`);
  el.strings = { previousMonth: 'Mois precedent', nextMonth: 'Mois suivant' };
  el.open = true;
  await waitUntil(() => el.shadowRoot!.querySelector('lr-date-picker')?.shadowRoot?.querySelector('[part="previous"]'), 'calendar never rendered');
  const picker = el.shadowRoot!.querySelector<LyraDatePicker>('lr-date-picker')!;
  await picker.updateComplete;
  expect(picker.shadowRoot!.querySelector('[part="previous"]')!.getAttribute('aria-label')).to.equal('Mois precedent');
  expect(picker.shadowRoot!.querySelector('[part="next"]')!.getAttribute('aria-label')).to.equal('Mois suivant');
});

it("resolves a logical left/right placement against the writing direction, like lr-time-input", async () => {
  for (const direction of ['ltr', 'rtl'] as const) {
    const host = await fixture<HTMLDivElement>(html`
      <div dir=${direction} style="inline-size: 120px; margin-inline: auto;">
        <lr-date-input placement="right-start" style="inline-size: 120px"></lr-date-input>
      </div>
    `);
    const el = host.querySelector('lr-date-input') as LyraDateInput;
    el.show();
    await el.updateComplete;
    const anchor = el.shadowRoot!.querySelector('[part="input-wrapper"]') as HTMLElement;
    const popup = el.shadowRoot!.querySelector('[part="popup"]') as HTMLElement;
    const onEnd = () => {
      const a = anchor.getBoundingClientRect();
      const p = popup.getBoundingClientRect();
      const popupCenter = p.left + p.width / 2;
      const anchorCenter = a.left + a.width / 2;
      return p.width > 0 && (direction === 'rtl' ? popupCenter < anchorCenter : popupCenter > anchorCenter);
    };
    await waitUntil(onEnd, `${direction}: right-start opens on the inline-end side`);
    expect(onEnd(), direction).to.be.true;
  }
});

it('keeps the calendar lr-change-request inside and reports one lr-change from the host per pick', async () => {
  const el = await fixture<LyraDateInput>(html`<lr-date-input label="Date" value="2026-05-14"></lr-date-input>`);
  const seen: string[] = [];
  const onRequest = (event: Event): void => {
    seen.push(`request:${event.target === el ? 'host' : 'other'}`);
  };
  const onChange = (event: Event): void => {
    seen.push(`change:${event.target === el ? 'host' : 'other'}`);
  };
  document.addEventListener('lr-change-request', onRequest);
  document.addEventListener('lr-change', onChange);
  try {
    await el.show();
    const picker = el.shadowRoot!.querySelector<LyraDatePicker>('[part="date-picker"]')!;
    await picker.updateComplete;
    picker.shadowRoot!.querySelector<HTMLButtonElement>('[part~="day"][data-date="2026-05-15"]')!.click();
    await el.updateComplete;
    expect(el.value).to.equal('2026-05-15');
    expect(seen).to.deep.equal(['change:host']);
  } finally {
    document.removeEventListener('lr-change-request', onRequest);
    document.removeEventListener('lr-change', onChange);
  }
});

it('shares the date-input transition completion with lifecycle listeners', async () => {
  const el = await fixture<LyraDateInput>(html`<lr-date-input label="Details"></lr-date-input>`);
  for (const action of ['show', 'hide'] as const) {
    let nested: Promise<void> | undefined;
    el.addEventListener(`lr-${action}`, () => { nested = el[action](); }, { once: true });
    const outer = el[action]();
    expect(nested === outer).to.equal(true);
    expect(el[action]() === outer).to.equal(true);
    await outer;
    expect(el.open).to.equal(action === 'show');
  }
  let shown = false;
  el.addEventListener('lr-after-show', () => { shown = true; }, { once: true });
  const opening = el.show();
  el.addEventListener('lr-hide', event => event.preventDefault(), { once: true });
  const refused = el.hide();
  expect(el.show() === opening, 'a veto preserves the accepted transition').to.equal(true);
  await Promise.all([opening, refused]);
  expect(shown).to.equal(true);
  await el.hide();
  let vetoed: Promise<void> | undefined;
  el.addEventListener('lr-show', event => { vetoed = el.show(); event.preventDefault(); }, { once: true });
  const result = el.show();
  expect(result === vetoed).to.equal(true);
  await result;
  expect(el.open).to.equal(false);
});
