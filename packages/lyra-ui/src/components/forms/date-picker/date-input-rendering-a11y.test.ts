import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-date-input.js';
import '../../lr-button.js';
import type { LyraDateInput } from '../../lr-date-input.js';
import type { LyraDatePicker } from '../../lr-date-picker.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import '../../../translations/ar/forms.js';
import '../../../translations/ar/shared.js';
import '../../../translations/fr/forms.js';
import '../../../translations/fr/shared.js';
import '../../../translations/fa/forms.js';
import '../../../translations/fa/shared.js';

function expectSingleLineDate(picker: LyraDatePicker, description: string): void {
  const day = picker.shadowRoot!.querySelector('[data-date="2026-07-15"]')!;
  const label = day.querySelector('[part="day-label"]')!;
  const range = day.ownerDocument.createRange();
  range.selectNodeContents(label);
  const glyphs = [...range.getClientRects()];
  expect(glyphs.length, description).to.equal(1);
  const cell = day.getBoundingClientRect();
  const text = glyphs[0]!;
  expect(text.left, description).to.be.at.least(cell.left);
  expect(text.right, description).to.be.at.most(cell.right);
  expect(text.top, description).to.be.at.least(cell.top);
  expect(text.bottom, description).to.be.at.most(cell.bottom);
}

it('fits two-digit dates inside compact popup cells in a narrow dark Shadcn layout', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div data-lr-look="shadcn" data-lr-mode="dark" lang="en-GB"
      style="inline-size: 320px; font: 18px monospace">
      <lr-date-input size="xs" value="2026-07-15"></lr-date-input>
    </div>
  `);
  const input = wrapper.querySelector('lr-date-input')!;
  await input.show();
  const picker = input.shadowRoot!.querySelector('lr-date-picker')!;
  const popup = input.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
  popup.style.minInlineSize = '280px';
  for (const size of ['xs', 's', 'm'] as const) {
    input.size = size;
    await input.updateComplete;
    await picker.updateComplete;
    expectSingleLineDate(picker, size);
  }
});

it('fits localized two-digit dates in a narrow standalone RTL picker with week numbers', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div dir="rtl" lang="ar" style="inline-size: 240px; font: 16px monospace">
      <lr-date-picker size="2xs" value="2026-07-15" with-week-numbers></lr-date-picker>
    </div>
  `);
  const picker = wrapper.querySelector('lr-date-picker')!;
  await picker.updateComplete;
  expectSingleLineDate(picker, 'Arabic RTL');
  const day = picker.shadowRoot!.querySelector('[data-date="2026-07-15"]')!;
  expect(day.querySelector('[part="day-label"]')?.textContent).to.equal(new Intl.NumberFormat('ar').format(15));
  expect(day.getBoundingClientRect().width).to.be.at.least(24);
});

it("returns focus to the field after a clear, unless a listener moved it", async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><lr-date-input label="Day" with-clear></lr-date-input><button type="button">Other</button></div>`);
  const el = wrapper.querySelector<LyraDateInput>("lr-date-input")!;
  const other = wrapper.querySelector("button")!;
  for (const moves of [false, true]) {
    el.value = "2026-07-15";
    await el.updateComplete;
    if (moves) el.addEventListener("lr-change", () => other.focus(), { once: true });
    const clear = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    clear.focus();
    clear.click();
    await el.updateComplete;
    expect(el.value).to.equal("");
    expect(document.activeElement === other).to.equal(moves);
    if (!moves) expect(el.shadowRoot!.activeElement?.localName).to.equal("input");
  }
});

it("renders inherited action hover/pressed hooks while direct host values still win", async () => {
  const wrapper = await fixture(html`
    <div
      style="--lr-date-input-action-hover-color: rgb(1, 2, 3); --lr-date-input-action-hover-bg: rgb(4, 5, 6); --lr-date-input-action-hover-radius: 11px; --lr-date-input-action-active-color: rgb(7, 8, 9); --lr-date-input-action-active-bg: rgb(10, 11, 12); --lr-date-input-action-active-radius: 13px"
    >
      <lr-date-input with-clear value="2026-07-15"></lr-date-input>
    </div>
  `);
  const el = wrapper.querySelector("lr-date-input") as LyraDateInput;
  const action = el.shadowRoot!.querySelector(
    '[part="clear-button"]'
  ) as HTMLButtonElement;
  const rect = action.getBoundingClientRect();
  const position: [number, number] = [
    Math.round(rect.left + rect.width / 2),
    Math.round(rect.top + rect.height / 2),
  ];

  try {
    await sendMouse({ type: "move", position });
    // The fill and the colour transition together; wait for both to settle.
    await waitUntil(
      () => getComputedStyle(action).backgroundColor === "rgb(4, 5, 6)" &&
        getComputedStyle(action).color === "rgb(1, 2, 3)"
    );
    expect(getComputedStyle(action).color).to.equal("rgb(1, 2, 3)");
    expect(getComputedStyle(action).borderRadius).to.equal("11px");

    el.style.setProperty("--lr-date-input-action-hover-bg", "rgb(13, 14, 15)");
    await waitUntil(
      () => getComputedStyle(action).backgroundColor === "rgb(13, 14, 15)"
    );

    await sendMouse({ type: "down" });
    await waitUntil(
      () => getComputedStyle(action).backgroundColor === "rgb(10, 11, 12)" &&
        getComputedStyle(action).color === "rgb(7, 8, 9)"
    );
    expect(getComputedStyle(action).color).to.equal("rgb(7, 8, 9)");
    expect(getComputedStyle(action).borderRadius).to.equal("13px");

    el.style.setProperty("--lr-date-input-action-active-radius", "17px");
    await waitUntil(() => getComputedStyle(action).borderRadius === "17px");
  } finally {
    await sendMouse({ type: "up" });
    await resetMouse();
  }
});

it('defaults to size "m" and reflects a non-default size attribute', async () => {
  const defaultEl = (await fixture(
    html`<lr-date-input></lr-date-input>`
  )) as LyraDateInput;
  expect(defaultEl.size).to.equal("m");
  expect(defaultEl.getAttribute("size")).to.equal("m");
  const el = (await fixture(
    html`<lr-date-input size="s"></lr-date-input>`
  )) as LyraDateInput;
  expect(el.size).to.equal("s");
  expect(el.getAttribute("size")).to.equal("s");
});

it('supports size="2xs": tighter rendered padding/font-size than the default m tier', async () => {
  const compact = (await fixture(
    html`<lr-date-input size="2xs"></lr-date-input>`
  )) as LyraDateInput;
  const regular = (await fixture(
    html`<lr-date-input></lr-date-input>`
  )) as LyraDateInput;
  const compactInput = compact.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLElement;
  const regularInput = regular.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLElement;

  expect(
    Number.parseFloat(getComputedStyle(compactInput).paddingTop)
  ).to.be.lessThan(
    Number.parseFloat(getComputedStyle(regularInput).paddingTop)
  );
  expect(
    Number.parseFloat(getComputedStyle(compactInput).fontSize)
  ).to.be.lessThan(Number.parseFloat(getComputedStyle(regularInput).fontSize));
});

it("inherits the theme-wide form-control radius at a compact size tier", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-theme-form-control-radius: 17px">
      <lr-date-input size="xs"></lr-date-input>
    </div>
  `);
  const el = wrapper.querySelector("lr-date-input") as LyraDateInput;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="input-wrapper"]'
  ) as HTMLElement;
  expect(getComputedStyle(input).borderTopLeftRadius).to.equal("17px");
});

it("opens the calendar popover and commits a picked date at a non-default size, keeping the toggle buttons' touch target", async () => {
  // Exercises the popup/toggle at a non-default size tier: the field's own
  // padding/font-size shrink under size="s", but positioning, keyboard
  // interaction, and the accessible minimum hit area on the calendar-toggle
  // and clear buttons must all keep working exactly as at the default size.
  const el = (await fixture(
    html`<lr-date-input size="s" value="2026-07-15" with-clear></lr-date-input>`
  )) as LyraDateInput;
  expect(el.getAttribute("size")).to.equal("s");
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
  expect(el.open).to.be.false;

  const expandBtn = el.shadowRoot!.querySelector(
    '[part="expand-button"]'
  ) as HTMLElement;
  expect(expandBtn.getBoundingClientRect().height).to.be.greaterThan(24);
  expect(expandBtn.getBoundingClientRect().width).to.be.greaterThan(24);
  const clearBtn = el.shadowRoot!.querySelector(
    '[part="clear-button"]'
  ) as HTMLElement;
  expect(clearBtn.getBoundingClientRect().height).to.be.greaterThan(24);
  expect(clearBtn.getBoundingClientRect().width).to.be.greaterThan(24);
});

it('renders the unset default size identically to an explicit size="m"', async () => {
  const unset = (await fixture(
    html`<lr-date-input value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  const explicit = (await fixture(
    html`<lr-date-input size="m" value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  const unsetWrapper = unset.shadowRoot!.querySelector(
    '[part="input-wrapper"]'
  ) as HTMLElement;
  const explicitWrapper = explicit.shadowRoot!.querySelector(
    '[part="input-wrapper"]'
  ) as HTMLElement;
  expect(getComputedStyle(unsetWrapper).padding).to.equal(
    getComputedStyle(explicitWrapper).padding
  );
  const unsetInput = unset.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLElement;
  const explicitInput = explicit.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLElement;
  expect(getComputedStyle(unsetInput).fontSize).to.equal(
    getComputedStyle(explicitInput).fontSize
  );
});

it("is accessible", async () => {
  const el = (await fixture(
    html`<lr-date-input label="Start date" value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it("transitions the popup with the shared fast-duration token and respects reduced motion", async () => {
  try {
    await setReducedMotion("no-preference");
    const el = (await fixture(
      html`<lr-date-input data-lr-theme-scope style="--lr-duration-fast: 2s"></lr-date-input>`
    )) as LyraDateInput;
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    expect(getComputedStyle(popup).transitionDuration).to.equal("2s");

    await setReducedMotion("reduce");
    await waitUntil(
      () => getComputedStyle(popup).transitionDuration === "0s",
      "date-input popup transition did not stop under reduced motion"
    );
  } finally {
    await setReducedMotion("no-preference");
  }
});

it("gives the clear/expand buttons a real touch target instead of collapsing to bare glyph height", async () => {
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15" with-clear></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const expandBtn = el.shadowRoot!.querySelector(
    '[part="expand-button"]'
  ) as HTMLElement;
  expect(expandBtn.getBoundingClientRect().height).to.be.greaterThan(24);
  // WCAG 2.2 SC 2.5.8 requires a 24x24 CSS-px minimum target *in both
  // dimensions* — a tall-but-narrow button still fails it.
  expect(expandBtn.getBoundingClientRect().width).to.be.greaterThan(24);

  const clearBtn = el.shadowRoot!.querySelector(
    '[part="clear-button"]'
  ) as HTMLElement;
  expect(clearBtn.getBoundingClientRect().width).to.be.greaterThan(24);
});

it("renders errorText in var(--lr-color-danger), distinct from and alongside the hint", async () => {
  const el = (await fixture(
    html`<lr-date-input></lr-date-input>`
  )) as LyraDateInput;
  el.hint = "Use ISO format";
  el.errorText = "Invalid date";
  await el.updateComplete;

  const errorPart = el.shadowRoot!.querySelector(
    '[part="error"]'
  ) as HTMLElement;
  const hintPart = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
  expect(errorPart != null).to.equal(true);
  expect(errorPart.textContent).to.contain("Invalid date");
  expect(hintPart.textContent).to.contain("Use ISO format");
  expect(getComputedStyle(errorPart).color).to.not.equal(
    getComputedStyle(hintPart).color
  );
});

it("shows a required-field asterisk after the label", async () => {
  const el = (await fixture(
    html`<lr-date-input label="Start date" required></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector(
    '[part="form-control-label"]'
  ) as HTMLElement;
  const after = getComputedStyle(label, "::after");
  expect(after.content).to.contain("*");
});

it("does not render an orphaned asterisk when required but no label is provided", async () => {
  const el = (await fixture(
    html`<lr-date-input required></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;

  // The label box always contains a literal `<slot name="label">` child,
  // so `:empty` can never match it (same bug class already fixed for
  // hint/error) -- real emptiness must be tracked in JS and reflected via
  // `hidden`, or the required-asterisk `::after` (which attaches to this
  // box) renders a stray ' *' with nothing before it.
  const label = el.shadowRoot!.querySelector(
    '[part="form-control-label"]'
  ) as HTMLElement;
  expect(getComputedStyle(label).display).to.equal("none");
});

it("pairs the form-control label with the date input via for/id so clicking the label focuses it", async () => {
  const el = (await fixture(
    html`<lr-date-input label="Start date" value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector(
    '[part="form-control-label"]'
  ) as HTMLLabelElement;
  const input = el.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLInputElement;
  expect(label.htmlFor, "label should have a for attribute").to.not.equal("");
  expect(label.htmlFor).to.equal(input.id);
});

it("propagates locale, first-day-of-week and weekday-format to the nested lr-date-picker", async () => {
  const el = (await fixture(
    html`<lr-date-input
      locale="fr-FR"
      first-day-of-week="mon"
      weekday-format="narrow"
    ></lr-date-input>`
  )) as LyraDateInput;
  await el.show();
  const picker = el.shadowRoot!.querySelector(
    "lr-date-picker"
  ) as LyraDatePicker;
  await picker.updateComplete;
  expect(picker.locale).to.equal("fr-FR");
  expect(picker.firstDayOfWeek).to.equal("mon");
  expect(picker.weekdayFormat).to.equal("narrow");
});

it("falls back to the default locale when a malformed locale is supplied", async () => {
  // A malformed locale can never have a registered catalog, so this intentionally exercises
  // the dev-mode locale-fallback warning path -- swallow it rather than letting it reach
  // strict-console lanes.
  const originalWarn = console.warn;
  console.warn = () => {};
  let input: HTMLInputElement;
  let picker: LyraDatePicker;
  try {
    const el = (await fixture(
      html`<lr-date-input
        value="2026-07-15"
        locale="not_a_locale"
      ></lr-date-input>`
    )) as LyraDateInput;
    input = el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
    await el.show();
    picker = el.shadowRoot!.querySelector("lr-date-picker") as LyraDatePicker;
    await picker.updateComplete;
  } finally {
    console.warn = originalWarn;
  }

  expect(input.value).to.equal(new Date(2026, 6, 15).toLocaleDateString());
  expect(
    picker.shadowRoot!.querySelectorAll('[part="weekday"]')
  ).to.have.length(7);
});

it("formats the displayed value using the locale property", async () => {
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15" locale="fr-FR"></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLInputElement;
  expect(input.value).to.equal(
    new Date(2026, 6, 15).toLocaleDateString("fr-FR")
  );
});

it("uses locale formatRange and round-trips its Persian Gregorian range presentation", async () => {
  const el = (await fixture(
    html`<lr-date-input
      mode="range"
      value="2026-05-01/2026-05-15"
      locale="fa-IR"
    ></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLInputElement;
  const rendered = input.value;
  const expected = new Intl.DateTimeFormat("fa-IR", {
    calendar: "gregory",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatRange(new Date(2026, 4, 1), new Date(2026, 4, 15));
  expect(rendered).to.equal(expected);
  el.value = "";
  await el.updateComplete;
  input.value = rendered;
  input.dispatchEvent(new Event("change"));
  expect(el.value).to.equal("2026-05-01/2026-05-15");
});

it("derives the displayed value, the day/month/year parse order, and the nested picker locale from an inherited lang ancestor with no locale attribute set", async () => {
  // Regression test: displayText's formatter, localeDateOrder() (which
  // decides how an ambiguous typed date like "03/04/2026" is parsed), and the
  // `.locale=` binding forwarded to the nested <lr-date-picker> all used to
  // read the raw `locale` prop (default '') directly instead of
  // `effectiveLocale`, which also walks lang/locale ancestors -- so an
  // inherited <div lang="en-GB"> was silently ignored, both for display and
  // for day-first vs month-first parsing.
  const wrapper = await fixture(html`
    <div lang="en-GB"><lr-date-input value="2026-07-15"></lr-date-input></div>
  `);
  const el = wrapper.querySelector("lr-date-input") as LyraDateInput;
  await el.updateComplete;

  const input = el.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLInputElement;
  expect(input.value).to.equal(
    new Date(2026, 6, 15).toLocaleDateString("en-GB")
  );

  await el.show();
  const picker = el.shadowRoot!.querySelector(
    "lr-date-picker"
  ) as LyraDatePicker;
  await picker.updateComplete;
  expect(picker.locale).to.equal("en-GB");

  // en-GB reads day/month/year, so "03/04/2026" is April 3rd, not March 4th.
  input.value = "03/04/2026";
  setTimeout(() => input.dispatchEvent(new Event("change")));
  await oneEvent(el, "change");
  expect(el.value).to.equal("2026-04-03");
});

it("does not override an explicit `label` slot with the fallback aria-label", async () => {
  const el = (await fixture(
    html`<lr-date-input><span slot="label">Start date</span></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  expect(input.getAttribute("aria-label")).to.not.equal("Date");
});

it("reports aria-invalid=true for an author-supplied error-text even before the field is touched", async () => {
  const el = (await fixture(
    html`<lr-date-input error-text="Required"></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  expect(input.getAttribute("aria-invalid")).to.equal("true");

  el.errorText = "";
  await el.updateComplete;
  expect(input.getAttribute("aria-invalid")).to.equal("false");
});

it("wires aria-describedby to the visible hint/error text", async () => {
  const el = (await fixture(
    html`<lr-date-input
      hint="Pick a date"
      error-text="Required"
    ></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  const describedBy = input.getAttribute("aria-describedby") ?? "";
  expect(describedBy).to.include("date-input-hint");
  expect(describedBy).to.include("date-input-error");
});

it("forwards its accessible name and required validity state to the inner input", async () => {
  const el = (await fixture(
    html`<lr-date-input
      aria-label="Departure date"
      label="Ignored label"
      required
    ></lr-date-input>`
  )) as LyraDateInput;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;

  expect(input.getAttribute("aria-label")).to.equal("Departure date");
  expect(input.required).to.be.true;
  expect(input.getAttribute("aria-required")).to.equal("true");
  expect(input.getAttribute("aria-invalid")).to.equal("false");

  el.setAttribute("aria-label", "Return date");
  await el.updateComplete;
  expect(input.getAttribute("aria-label")).to.equal("Return date");

  el.removeAttribute("aria-label");
  await el.updateComplete;
  expect(input.hasAttribute("aria-label")).to.be.false;

  input.dispatchEvent(new FocusEvent("blur"));
  await el.updateComplete;
  expect(input.getAttribute("aria-invalid")).to.equal("true");

  el.value = "2026-07-15";
  await el.updateComplete;
  expect(input.getAttribute("aria-invalid")).to.equal("false");

  el.required = false;
  await el.updateComplete;
  expect(input.required).to.be.false;
  expect(input.getAttribute("aria-required")).to.equal("false");
});

it("parses an ambiguous dd/mm/yyyy-style date according to the locale, not Date.parse()'s bias", async () => {
  const el = (await fixture(
    html`<lr-date-input locale="en-GB"></lr-date-input>`
  )) as LyraDateInput;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  input.value = "15/07/2026"; // en-GB: 15 July 2026 -- Date.parse() would read this as invalid or mm/dd (month 15 -> invalid, or misparsed)
  input.dispatchEvent(new Event("change"));
  expect(el.value).to.equal("2026-07-15");
});

it("parses an ambiguous mm/dd/yyyy-style date according to an en-US locale", async () => {
  const el = (await fixture(
    html`<lr-date-input locale="en-US"></lr-date-input>`
  )) as LyraDateInput;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  input.value = "07/15/2026"; // en-US: July 15, 2026
  input.dispatchEvent(new Event("change"));
  expect(el.value).to.equal("2026-07-15");
});

it("themes the native placeholder through the component placeholder-color hook", async () => {
  const el = (await fixture(html`
    <lr-date-input
      placeholder="Choose a date"
      style="--lr-date-input-placeholder-color: rgb(12, 34, 56)"
    ></lr-date-input>
  `)) as LyraDateInput;
  const input = el.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLInputElement;
  expect(getComputedStyle(input, "::placeholder").color).to.equal(
    "rgb(12, 34, 56)"
  );
});

it("exposes accessibleLabel as a public property, not just the aria-label attribute", async () => {
  const el = (await fixture(
    html`<lr-date-input></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  expect(el.accessibleLabel).to.equal(null);

  // A JS property assignment (no cast needed since the property is public)
  // must reach the internal input's aria-label, the same as setting the
  // aria-label attribute already did.
  el.accessibleLabel = "Departure date";
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLInputElement;
  expect(input.getAttribute("aria-label")).to.equal("Departure date");
});

it("clamps its open floating surface width through the shared popover-viewport-clamp token", async () => {
  const el = (await fixture(
    html`<lr-date-input style="--lr-popover-viewport-clamp: 10px"></lr-date-input>`
  )) as LyraDateInput;
  await el.show();
  await el.updateComplete;
  const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
  await waitUntil(
    () => popup.getAttribute('aria-hidden') === 'false',
    'the opened date input did not expose its popup'
  );

  expect(getComputedStyle(popup).maxInlineSize).to.equal('10px');
});

it("leaves focus on the newly pressed target when an outside pointer closes the popup", async () => {
  // The companion of the `open = false` restore below: an outside press closes through
  // `hide(false)` and must still settle on whatever the user pressed, never on the trigger. Real
  // mouse input, because the press's own focus default action is what settles it, and that runs
  // after the close renders.
  const wrapper = await fixture(html`
    <div>
      <lr-date-input
        style="--show-duration: 0s; --hide-duration: 0s"
      ></lr-date-input>
      <button id="outside" style="margin-block-start: 30rem">Outside</button>
    </div>
  `);
  const el = wrapper.querySelector("lr-date-input") as LyraDateInput;
  const outside = wrapper.querySelector("#outside") as HTMLButtonElement;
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
  expect(picker.shadowRoot!.activeElement === day).to.equal(true);

  try {
    const rect = outside.getBoundingClientRect();
    await sendMouse({
      type: "click",
      position: [
        Math.round(rect.left + rect.width / 2),
        Math.round(rect.top + rect.height / 2),
      ],
    });
    await el.updateComplete;
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    await new Promise((r) => requestAnimationFrame(() => r(null)));

    expect(el.open, "the outside press closed the popup").to.equal(false);
    expect(
      document.activeElement?.id ?? document.activeElement?.localName ?? "none",
      "an outside press keeps focus on its own target rather than restoring the trigger"
    ).to.equal("outside");
  } finally {
    await resetMouse();
  }
});

it("does not commit or dispatch a native change when Enter is pressed over unparseable text", async () => {
  const el = (await fixture(
    html`<lr-date-input value="2026-07-15"></lr-date-input>`
  )) as LyraDateInput;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="input"]'
  ) as HTMLInputElement;
  const committedDisplay = input.value;
  input.value = "not a date";
  let changes = 0;
  el.addEventListener("change", () => {
    changes += 1;
  });
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      composed: true,
      cancelable: true,
    })
  );
  expect(el.value).to.equal("2026-07-15");
  expect(input.value).to.equal(committedDisplay);
  expect(changes).to.equal(0);
  expect(el.internals.validity.badInput).to.be.true;
});

it('exposes --lr-date-input-fill/--lr-date-input-border-color as retheme knobs without a ::part() rule', async () => {
  const el = await fixture<LyraDateInput>(html`<lr-date-input value="2026-09-07"></lr-date-input>`);
  el.style.setProperty('--lr-date-input-fill', 'rgb(1, 2, 3)');
  el.style.setProperty('--lr-date-input-border-color', 'rgb(4, 5, 6)');
  await el.updateComplete;
  const row = el.shadowRoot!.querySelector<HTMLElement>('[part="input-wrapper"]')!;
  const cs = getComputedStyle(row);
  expect(cs.backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(cs.borderTopColor).to.equal('rgb(4, 5, 6)');
});

it('tracks inherited theme heights at small and large sizes without extra action padding', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="--lr-theme-form-control-height-s:36px;--lr-theme-form-control-height-l:60px">
    <lr-date-input size="small" value="2026-09-07" with-clear></lr-date-input>
  </div>`);
  const el = wrapper.querySelector<LyraDateInput>('lr-date-input')!;
  const row = () => el.shadowRoot!.querySelector<HTMLElement>('[part="input-wrapper"]')!;
  expect(row().getBoundingClientRect().height).to.equal(36);
  el.size = 'large';
  await el.updateComplete;
  expect(row().getBoundingClientRect().height).to.equal(60);
  wrapper.style.setProperty('--lr-theme-form-control-height-l', '52px');
  expect(row().getBoundingClientRect().height).to.equal(52);
  await expect(el).to.be.accessible();
});

it('transitions the inline actions and paints their hover with system colours under forced colors', async () => {
  const el = await fixture<LyraDateInput>(html`<lr-date-input value="2026-07-15" with-clear></lr-date-input>`);
  const actions = ['clear-button', 'expand-button'].map((part) => el.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${part}"]`)!);
  expect(actions.map((action) => getComputedStyle(action).transitionDuration === '0s')).to.deep.equal([false, false]);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    for (const action of actions) {
      const resting = getComputedStyle(action).backgroundColor;
      await hoverUntilMatched(action, `the ${action.getAttribute('part')} must receive hover`);
      expect(getComputedStyle(action).outlineStyle).to.equal('solid');
      // The fill eases in through the interaction transition.
      await waitUntil(() => getComputedStyle(action).backgroundColor !== resting, 'hover paints a system fill');
    }
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});
