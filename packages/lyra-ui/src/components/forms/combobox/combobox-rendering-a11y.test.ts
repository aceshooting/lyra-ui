import { expectLabelInName } from '../../../../test/reviewed-labels.js';
import { fixture, expect, oneEvent, html, aTimeout, waitUntil } from '@open-wc/testing';
import '../../lr-combobox.js';
import '../../lr-option.js';
import '../../lr-input.js';
import '../../lr-select.js';
import '../../lr-button.js';
import '../../lr-token-input.js';
import '../../lr-color-picker.js';
import '../../lr-segmented.js';
import type { LyraCombobox } from '../../lr-combobox.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../../translations/ar/forms.js';
import '../../../translations/ar/shared.js';
import { settleComboboxSource } from '../../../../test/wtr-combobox.js';
import { requiredItem, basic, typeQuery } from '../../../../test/combobox-rendering-a11y-fixtures.js';

function assertiveAnnouncements(): string[] {
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`
  );
  return sink
    ? Array.from(sink.children, (child) => child.textContent ?? "")
    : [];
}

const finishListboxAnimation = (el: LyraCombobox): void => {
  el.shadowRoot!.querySelector('[part="listbox"]')
    ?.getAnimations()
    .forEach((animation) => animation.finish());
};

it("rejects unsafe option dot colors while preserving valid CSS colors", async () => {
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox open>
      <lr-option value="a" dot-color="url(data:image/svg+xml,&lt;svg/&gt;)"
        >A</lr-option
      >
    </lr-combobox>
  `);
  const dot = el.shadowRoot!.querySelector(
    '[part="option-dot"]'
  ) as HTMLElement;
  expect(dot.style.backgroundColor).to.equal("transparent");
  expect(dot.style.backgroundImage).to.not.contain("url(");

  const safe = await fixture<LyraCombobox>(html`
    <lr-combobox open>
      <lr-option value="a" dot-color="#123456">A</lr-option>
    </lr-combobox>
  `);
  expect(
    (safe.shadowRoot!.querySelector('[part="option-dot"]') as HTMLElement).style
      .backgroundColor
  ).to.not.equal("");
});

it("emits lr-input and lr-change with the new and previous value alongside native-style input/change", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.open = true;
  await el.updateComplete;
  const seen: Array<{ type: string; detail: unknown }> = [];
  for (const type of ["input", "lr-input", "change", "lr-change"]) {
    el.addEventListener(type, (e) =>
      seen.push({ type, detail: (e as CustomEvent).detail })
    );
  }
  const option = el.shadowRoot!.querySelectorAll(
    '[part="option"]'
  )[1] as HTMLElement;
  option.click();
  await el.updateComplete;

  expect(seen.map((s) => s.type)).to.deep.equal([
    "input",
    "lr-input",
    "change",
    "lr-change",
  ]);
  for (const event of seen) {
    if (event.type === 'input' || event.type === 'change') {
      expect(event.detail, 'native notifications carry no custom detail').to.equal(undefined);
    } else {
      expect(event.detail).to.deep.equal({ value: 'b', previousValue: '', data: [undefined] });
      expect(Object.isFrozen(event.detail)).to.equal(true);
    }
  }
});

it("falls back to the raw value in a remove-tag's accessible name when the option's computed label is blank", async () => {
  const el = (await fixture(html`
    <lr-combobox multiple>
      <lr-option value="a">Apple</lr-option>
      <lr-option value="x"></lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  el.value = ["a", "x"];
  await el.updateComplete;
  const removeButtons = [
    ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
      '[part~="tag__remove-button"]'
    ),
  ];
  const blankOptionButton = removeButtons[1]!;
  expect(blankOptionButton.getAttribute("aria-label")).to.equal("Remove x");
});

it("describes a populated multiple combobox by every committed label, including collapsed ones", async () => {
  const el = (await fixture(html`
    <lr-combobox multiple max-options-visible="2" label="Fruit">
      <lr-option value="a">Alpha</lr-option>
      <lr-option value="b">Beta</lr-option>
      <lr-option value="c">Gamma</lr-option>
      <lr-option value="d">Delta</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  el.value = ["a", "b", "c", "d"];
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('[part="combobox-input"]')!;
  const described = input
    .getAttribute("aria-describedby")!
    .split(" ")
    .map((id) => el.shadowRoot!.getElementById(id)?.textContent?.trim())
    .join(" ");
  expect(described).to.contain("Alpha, Beta, Gamma, Delta");
  for (const painted of el.shadowRoot!.querySelectorAll('[part="tag__content"], [part~="tag-overflow"]')) {
    expect(painted.closest('[aria-hidden="true"]') !== null, "painted tag text stays out of the accessibility tree").to.be.true;
  }
});

it("gives a blank-label option's listbox row the raw value as its name", async () => {
  const el = (await fixture(html`
    <lr-combobox>
      <lr-option value="x"></lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  el.open = true;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="option"]')!.textContent!.trim()).to.equal("x");
});

it("renders the native autocomplete attribute only when configured", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const input = () =>
    el.shadowRoot!.querySelector('[part="combobox-input"]') as HTMLInputElement;

  expect(input().getAttribute("autocomplete")).to.equal("off");
  el.autocomplete = "";
  await el.updateComplete;
  expect(input().hasAttribute("autocomplete")).to.be.false;
  el.setAttribute("autocomplete", "one-time-code");
  await el.updateComplete;
  expect(input().getAttribute("autocomplete")).to.equal("one-time-code");
  el.removeAttribute("autocomplete");
  await el.updateComplete;
  expect(input().autocomplete).to.equal("off");
});

it("is accessible", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.label = "Fruit";
  el.open = true;
  await el.updateComplete;
  finishListboxAnimation(el);
  await expect(el).to.be.accessible();
});

it("is accessible with the listbox open, a keyboard-active option, and selected tags (multiple)", async () => {
  // Populated-state axe check: selected-value tags with their remove buttons, and the
  // aria-activedescendant wiring, only render in this state — the open-but-untouched axe
  // test above exercises neither. Assert the populated markers rendered before running axe.
  const el = (await fixture(basic())) as LyraCombobox;
  el.label = "Fruit";
  el.multiple = true;
  el.value = ["a", "b"];
  el.open = true;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelectorAll('[part="tag"]').length
  ).to.be.greaterThan(0);
  expect(el.shadowRoot!.querySelector('[part~="tag__remove-button"]') !== null)
    .to.be.true;
  expect(input.getAttribute("aria-activedescendant")).to.not.be.empty;
  finishListboxAnimation(el);
  await expect(el).to.be.accessible();
});

it("transitions the listbox with the shared fast-transition token and respects reduced motion", async () => {
  try {
    await setReducedMotion("no-preference");
    const el = (await fixture(html`
      <lr-combobox data-lr-theme-scope style="--lr-transition-fast: 2s">
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    expect(
      getComputedStyle(listbox)
        .transitionDuration.split(", ")
        .every((duration) => duration === "2s")
    ).to.equal(true);

    await setReducedMotion("reduce");
    await waitUntil(
      () => getComputedStyle(listbox).transitionDuration === "0s",
      "combobox listbox transition did not stop under reduced motion"
    );
  } finally {
    await setReducedMotion("no-preference");
  }
});

it("uses the shared disabled-opacity token for the disabled host and disabled options", async () => {
  const el = (await fixture(html`
    <lr-combobox open style="--lr-opacity-disabled: 0.3">
      <lr-option value="a">Apple</lr-option>
      <lr-option value="b" disabled>Banana</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  await el.updateComplete;
  const options = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]');
  expect(getComputedStyle(options[1]!).opacity).to.equal("0.3");

  const disabled = (await fixture(html`
    <lr-combobox disabled style="--lr-opacity-disabled: 0.3">
      <lr-option value="a">Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  const row = disabled.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
  expect(getComputedStyle(row).opacity).to.equal("0.3");
});

it("inherits the theme-wide form-control radius at a compact size tier", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-theme-form-control-radius: 17px">
      <lr-combobox size="xs"
        ><lr-option value="a">Apple</lr-option></lr-combobox
      >
    </div>
  `);
  const el = wrapper.querySelector("lr-combobox") as LyraCombobox;
  await el.updateComplete;
  const combobox = el.shadowRoot!.querySelector(
    '[part="combobox"]'
  ) as HTMLElement;
  expect(getComputedStyle(combobox).borderTopLeftRadius).to.equal("17px");
});

it("retunes the trigger gap and corner radius with no ::part(combobox) rule", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.style.setProperty("--lr-combobox-gap", "12px");
  el.style.setProperty("--lr-combobox-radius", "3px");
  await el.updateComplete;
  const combobox = el.shadowRoot!.querySelector(
    '[part="combobox"]'
  ) as HTMLElement;
  const cs = getComputedStyle(combobox);
  expect(cs.gap).to.equal("12px");
  expect(cs.borderRadius).to.equal("3px");
});

it("exposes --lr-combobox-tag-bg/-color/-radius, defaulting to the pre-existing shared tokens", async () => {
  const el = (await fixture(html`
    <lr-combobox multiple>
      <lr-option value="a" selected>Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  const tag = el.shadowRoot!.querySelector('[part="tag"]') as HTMLElement;
  const probe = document.createElement("span");
  probe.style.color = "var(--lr-color-brand-quiet)";
  el.shadowRoot!.append(probe);
  const sharedBrandQuiet = getComputedStyle(probe).color;
  probe.remove();
  expect(getComputedStyle(tag).backgroundColor).to.equal(sharedBrandQuiet);
  expect(getComputedStyle(tag).borderRadius).to.equal("8px");
});

it("lets a consumer retint the tag background/text/radius with no ::part(tag) rule", async () => {
  const el = (await fixture(html`
    <lr-combobox
      multiple
      style="--lr-combobox-tag-bg: rgb(1, 2, 3); --lr-combobox-tag-color: rgb(4, 5, 6); --lr-combobox-tag-radius: 3px;"
    >
      <lr-option value="a" selected>Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  const tag = el.shadowRoot!.querySelector('[part="tag"]') as HTMLElement;
  expect(getComputedStyle(tag).backgroundColor).to.equal("rgb(1, 2, 3)");
  expect(getComputedStyle(tag).color).to.equal("rgb(4, 5, 6)");
  expect(getComputedStyle(tag).borderRadius).to.equal("3px");
});

it("gives the clear button and expand icon a real touch target instead of collapsing to bare glyph height", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.withClear = true;
  el.value = "a";
  await el.updateComplete;
  const clearBtn = el.shadowRoot!.querySelector(
    '[part="clear-button"]'
  ) as HTMLElement;
  expect(clearBtn.getBoundingClientRect().height).to.be.greaterThan(24);
  // WCAG 2.2 SC 2.5.8 requires a 24x24 CSS-px minimum target *in both
  // dimensions* — a tall-but-narrow button still fails it.
  expect(clearBtn.getBoundingClientRect().width).to.be.greaterThan(24);

  const expandIcon = el.shadowRoot!.querySelector(
    '[part="expand-icon"]'
  ) as HTMLElement;
  expect(expandIcon.getBoundingClientRect().width).to.be.greaterThan(24);
});

it("meets the shared hit-area floor on the tag remove button and clear button", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.multiple = true;
  el.withClear = true;
  el.value = ["a"];
  await el.updateComplete;

  const removeBtn = el.shadowRoot!.querySelector(
    '[part~="tag__remove-button"]'
  ) as HTMLElement;
  expect(getComputedStyle(removeBtn).minInlineSize).to.equal("36px");
  expect(getComputedStyle(removeBtn).minBlockSize).to.equal("36px");

  const clearBtn = el.shadowRoot!.querySelector(
    '[part="clear-button"]'
  ) as HTMLElement;
  expect(getComputedStyle(clearBtn).minInlineSize).to.equal("36px");
  expect(getComputedStyle(clearBtn).minBlockSize).to.equal("36px");
});

it("renders errorText in var(--lr-color-danger), distinct from and alongside the hint", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.hint = "Pick a fruit";
  el.errorText = "Selection required";
  await el.updateComplete;

  const errorPart = el.shadowRoot!.querySelector(
    '[part="error"]'
  ) as HTMLElement;
  const hintPart = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
  expect(errorPart !== null).to.be.true;
  expect(errorPart.textContent).to.contain("Selection required");
  expect(hintPart.textContent).to.contain("Pick a fruit");
  expect(getComputedStyle(errorPart).color).to.not.equal(
    getComputedStyle(hintPart).color
  );
});

it("shows a required-field asterisk after the label", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.label = "Fruit";
  el.required = true;
  await el.updateComplete;

  const label = el.shadowRoot!.querySelector(
    '[part="form-control-label"]'
  ) as HTMLElement;
  const after = getComputedStyle(label, "::after");
  expect(after.content).to.contain("*");
});

it("does not render an orphaned asterisk when required but no label is provided", async () => {
  const el = (await fixture(html`
    <lr-combobox required>
      <lr-option value="a">Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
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

it("renders a data-value on each option row for delegated click/mousedown handling", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.open = true;
  await el.updateComplete;
  const first = el.shadowRoot!.querySelector('[part="option"]') as HTMLElement;
  expect(first.dataset['value']).to.equal("a");
});

it("resolves the correct row via a delegated listbox listener after a re-render reorders options", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.open = true;
  await el.updateComplete;
  // Force a re-render that changes row content (typing a filter) -- the
  // delegated listbox listener must resolve *current* row data via its
  // data-value lookup rather than any closure captured in an earlier render.
  await typeQuery(el, "a");
  await el.updateComplete;
  const row = el.shadowRoot!.querySelector('[part="option"]') as HTMLElement;
  setTimeout(() => row.click());
  await oneEvent(el, "change");
  expect(el.value).to.equal("a");
});

it("pairs the form-control label with the combobox input via for/id so clicking the label focuses it", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.label = "Fruit";
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector(
    '[part="form-control-label"]'
  ) as HTMLLabelElement;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  expect(label.htmlFor, "label should have a for attribute").to.not.equal("");
  expect(label.htmlFor).to.equal(input.id);
});

it("renders sub and dot-color from light-DOM options", async () => {
  const el = (await fixture(html`
    <lr-combobox>
      <lr-option value="a" sub="Running" dot-color="green">Meter A</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  el.open = true;
  await el.updateComplete;

  expect(
    el.shadowRoot!.querySelector('[part="option-sub"]')!.textContent
  ).to.equal("Running");
  expect(
    (el.shadowRoot!.querySelector('[part="option-dot"]') as HTMLElement).style
      .background
  ).to.equal("green");
});

it("formats the option-overflow count with the effective locale", async () => {
  const el = (await fixture(
    html`<lr-combobox lang="ar-EG" max-render="3"></lr-combobox>`
  )) as LyraCombobox;
  for (let i = 0; i < 10; i++) {
    const opt = document.createElement("lr-option");
    opt.value = `${i}`;
    opt.textContent = `Item ${i}`;
    el.appendChild(opt);
  }
  el.open = true;
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="option-overflow"]')!.textContent
  ).to.include(new Intl.NumberFormat("ar-EG").format(7));
});

it("calls source with the current query (debounced) and renders its rows", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  const calls: string[] = [];
  el.source = async (query: string) => {
    calls.push(query);
    return [{ value: "x", label: `Result for "${query}"` }];
  };
  el.open = true;
  await el.updateComplete;
  await settleComboboxSource(el);
  await el.updateComplete;

  expect(calls).to.deep.equal([""]);
  expect(
    el.shadowRoot!.querySelector('[part="option"] [part="option-label"]')!
      .textContent
  ).to.contain('Result for ""');

  await typeQuery(el, "ban");
  await settleComboboxSource(el);
  await el.updateComplete;

  expect(calls).to.deep.equal(["", "ban"]);
});

it("uses a custom filter function instead of the default label/searchText matcher when provided", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.filter = (option, query) => option.value === query;
  el.open = true;
  await el.updateComplete;

  await typeQuery(el, "a");
  // The default label/searchText matcher would also match "Banana" (its
  // label contains "a"); only the custom filter narrows this to one row.
  const rows = el.shadowRoot!.querySelectorAll('[part="option"]');
  expect(rows.length).to.equal(1);
  expect(requiredItem(rows, 0, 'filtered option').textContent).to.contain("Apple");
});

it("renders a group-label header when option rows are grouped", async () => {
  const el = (await fixture(html`
    <lr-combobox>
      <lr-option value="a" group="Fruits">Apple</lr-option>
      <lr-option value="b" group="Fruits">Banana</lr-option>
      <lr-option value="c" group="Vegetables">Carrot</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  el.open = true;
  await el.updateComplete;

  const groups = Array.from(
    el.shadowRoot!.querySelectorAll(".group-label")
  ).map((n) => n.textContent);
  expect(groups).to.deep.equal(["Fruits", "Vegetables"]);
});

it('exposes each option-group heading as part="group-label", the name lr-select uses', async () => {
  const el = (await fixture(html`
    <lr-combobox>
      <lr-option value="a" group="Fruits">Apple</lr-option>
      <lr-option value="b" group="Vegetables">Carrot</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  el.open = true;
  await el.updateComplete;

  const labels = [...el.shadowRoot!.querySelectorAll('[part~="group-label"]')];
  expect(labels.map((node) => node.textContent)).to.deep.equal([
    "Fruits",
    "Vegetables",
  ]);
  // The part is the styling handle: an outer ::part() rule must reach it.
  const style = document.createElement("style");
  style.textContent = "lr-combobox::part(group-label) { letter-spacing: 3px; }";
  document.head.append(style);
  try {
    expect(getComputedStyle(labels[0] as HTMLElement).letterSpacing).to.equal(
      "3px"
    );
  } finally {
    style.remove();
  }
});

it("is accessible while showing the loading state (async source pending)", async () => {
  const el = (await fixture(
    html`<lr-combobox source-delay="0"></lr-combobox>`
  )) as LyraCombobox;
  el.source = () => new Promise(() => {});
  el.open = true;
  await el.updateComplete;

  await waitUntil(
    () => el.shadowRoot!.querySelector(".loading") !== null,
    "loading state was not rendered before the accessibility check",
    { timeout: 2000 }
  );
  finishListboxAnimation(el);
  await expect(el).to.be.accessible();
});

it("renders structured async-row adornments and preserves selected opaque data", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  const payload = { kind: "city", longitude: 6.13 };
  el.source = async () => [
    {
      value: "lux",
      label: "Luxembourg",
      sub: "Lëtzebuerg",
      start: html`<span id="async-row-start">LU</span>`,
      icon: html`<button id="nested-async-row-icon" type="button">⌖</button>`,
      badge: "City",
      end: html`<span id="async-row-end">EU</span>`,
      accessibleLabel: "Luxembourg, city in Luxembourg",
      data: payload,
    },
  ];
  await el.show();
  await settleComboboxSource(el);
  await el.updateComplete;

  const row = el.shadowRoot!.querySelector('[part="option"]') as HTMLElement;
  expect(row.getAttribute("aria-label")).to.equal(
    "Luxembourg, city in Luxembourg"
  );
  const icon = row.querySelector<HTMLElement>('[part="option-icon"]')!;
  const nestedIconButton = icon.querySelector<HTMLButtonElement>(
    "#nested-async-row-icon"
  )!;
  expect(icon.getAttribute("aria-hidden")).to.equal("true");
  expect(icon.hasAttribute("inert")).to.equal(true);
  expect(nestedIconButton.getBoundingClientRect().width).to.be.greaterThan(0);
  const start = row.querySelector<HTMLElement>('[part="option-start"]')!;
  const end = row.querySelector<HTMLElement>('[part="option-end"]')!;
  expect(start.getAttribute("aria-hidden")).to.equal("true");
  expect(start.hasAttribute("inert")).to.equal(true);
  expect(start.querySelector("#async-row-start")?.textContent).to.equal("LU");
  expect(end.getAttribute("aria-hidden")).to.equal("true");
  expect(end.hasAttribute("inert")).to.equal(true);
  expect(end.querySelector("#async-row-end")?.textContent).to.equal("EU");
  const input = el.shadowRoot!.querySelector<HTMLInputElement>(
    '[part="combobox-input"]'
  )!;
  input.focus();
  nestedIconButton.focus();
  expect(el.shadowRoot!.activeElement === input).to.equal(true);
  expect(row.querySelector('[part="option-badge"]')?.textContent).to.equal(
    "City"
  );
  finishListboxAnimation(el);
  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(el, [{ target: row, label: [row.querySelector('[part="option-label"] > span:first-child')!],
    reason: 'The city name labels the option; its alternate name, badge and decorative adornments provide context.' }]);
  row.click();
  await el.updateComplete;
  expect(el.selectedRows).to.have.length(1);
  expect(el.selectedRows[0]!.data).to.equal(payload);
});

it("is accessible while showing the empty state (no matching rows)", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  el.open = true;
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector(".empty") !== null).to.be.true;
  finishListboxAnimation(el);
  await expect(el).to.be.accessible();
});

it("reflects required/invalid state onto the input as aria-required/aria-invalid", async () => {
  const el = (await fixture(html`
    <lr-combobox required>
      <lr-option value="a">Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  expect(input.getAttribute("aria-required")).to.equal("true");
  expect(input.getAttribute("aria-invalid")).to.equal("false");

  input.dispatchEvent(new FocusEvent("focus"));
  input.dispatchEvent(new FocusEvent("blur"));
  await el.updateComplete;
  expect(input.getAttribute("aria-invalid")).to.equal("true");
});

it("keeps the dropdown open on a mousedown inside the listbox but outside any option (scrollbar, group label, overflow row)", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.focus();
  await el.updateComplete;
  expect(el.open).to.be.true;

  const listbox = el.shadowRoot!.querySelector(
    '[part="listbox"]'
  ) as HTMLElement;
  const ev = new MouseEvent("mousedown", {
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  listbox.dispatchEvent(ev);
  // The browser's default action for an uncancelled mousedown moves focus to
  // the pressed element, blurring the input. Synthetic dispatchEvent never
  // runs default actions, so replicate that blur here for the un-prevented
  // path -- exactly what happens when a user grabs the listbox scrollbar.
  if (!ev.defaultPrevented) input.dispatchEvent(new FocusEvent("blur"));
  await el.updateComplete;

  expect(
    el.open,
    "dropdown must stay open while interacting with the listbox itself"
  ).to.be.true;
  expect(
    ev.defaultPrevented,
    "mousedown default must be prevented so the input keeps focus"
  ).to.be.true;
  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "combobox-input"
  );
});

it("prefers a host-level aria-label over label/placeholder for the input", async () => {
  const el = (await fixture(
    html`<lr-combobox
      aria-label="Filter items"
      placeholder="Search…"
    ></lr-combobox>`
  )) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLElement;
  expect(input.getAttribute("aria-label")).to.equal("Filter items");
});

it("falls back to placeholder when no host aria-label or label is set", async () => {
  const el = (await fixture(
    html`<lr-combobox placeholder="Search…"></lr-combobox>`
  )) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLElement;
  expect(input.getAttribute("aria-label")).to.equal("Search…");
});

it("re-renders when an already-slotted option mutates its own label", async () => {
  const el = (await fixture(
    html`<lr-combobox><lr-option value="x">Old label</lr-option></lr-combobox>`
  )) as LyraCombobox;
  // Open *before* mutating the option's label so the `lr-option-change`
  // notification path (MutationObserver -> emit -> `onOptionChange()`
  // reassigning `options`) is the only thing that can update the
  // already-rendered row afterward -- opening *after* the mutation (the
  // previous version of this test) forces an ordinary first-render read of
  // live option data regardless of whether that path ever fired.
  el.open = true;
  await el.updateComplete;
  const row = () => el.shadowRoot!.querySelector('[part="option"]')!;
  expect(row().textContent).to.include("Old label");

  const option = el.querySelector("lr-option")!;
  option.textContent = "New label";
  // The MutationObserver callback (and the `lr-option-change` ->
  // `onOptionChange()` -> `requestUpdate()` chain it triggers) runs on its
  // own microtask queue -- by the time this line reaches `updateComplete`,
  // the getter may still capture the *previous*, already-settled update
  // promise rather than the new one the mutation is about to schedule. Force
  // a macrotask boundary first (same fix as the slotchange/async-source
  // timing elsewhere in this file) so the new update is already pending (or
  // done) by the time `updateComplete` is evaluated below.
  await aTimeout(0);
  await el.updateComplete;
  expect(row().textContent).to.include("New label");
});

it("resolves a programmatically-set value to its label from asyncRows, warming the fetch before the listbox ever opens (single-select)", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  el.source = async () => [
    { value: "a", label: "Apple" },
    { value: "b", label: "Banana" },
  ];
  // Set the value first, then let the element render -- this must warm
  // `asyncRows` on its own, without the listbox ever having been opened.
  el.value = "b";
  await el.updateComplete;
  await settleComboboxSource(el);
  await el.updateComplete;

  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  expect(el.open).to.be.false;
  expect(input.value).to.equal("Banana");
});

it("associates grouped options through role=group and aria-labelledby", async () => {
  const el = (await fixture(html`
    <lr-combobox open>
      <lr-option value="a" group="Fruit">Apple</lr-option>
      <lr-option value="b" group="Fruit">Banana</lr-option>
      <lr-option value="c" group="Vegetables">Carrot</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  await aTimeout(0);
  await el.updateComplete;
  const groups = [
    ...el.shadowRoot!.querySelectorAll('[role="group"]'),
  ] as HTMLElement[];
  expect(groups.length).to.equal(2);
  for (const group of groups) {
    const labelId = group.getAttribute("aria-labelledby")!;
    expect(labelId).to.not.equal("");
    expect(
      el.shadowRoot!.getElementById(labelId)?.textContent?.trim()
    ).to.not.equal("");
    expect(group.querySelectorAll('[role="option"]').length).to.be.greaterThan(
      0
    );
  }
});

it("omits aria-activedescendant when no option is active", async () => {
  const el = (await fixture(
    html`<lr-combobox open></lr-combobox>`
  )) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  expect(input.hasAttribute("aria-activedescendant")).to.be.false;
});

it("localizes and locale-formats the selected-tag overflow count", async () => {
  const el = (await fixture(html`
    <lr-combobox
      multiple
      max-options-visible="1"
      locale="ar-EG"
      .strings=${{ comboboxSelectedOverflow: "{n} إضافية" }}
    >
      <lr-option value="a">A</lr-option>
      <lr-option value="b">B</lr-option>
      <lr-option value="c">C</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  el.value = ["a", "b", "c"];
  await el.updateComplete;
  // [part~=] because the overflow tag now carries both 'tag' and 'tag-overflow'.
  expect(
    el.shadowRoot!.querySelectorAll('[part~="tag"]')[1]!.textContent?.trim()
  ).to.equal("٢ إضافية");
});

it("renders a localized, non-live error row and announces each async source failure in light DOM", async () => {
  const el = (await fixture(html`
    <lr-combobox
      source-delay="0"
      open
      .strings=${{ comboboxLoadError: "Options unavailable" }}
    ></lr-combobox>
  `)) as LyraCombobox;
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    el.source = async () => {
      throw new Error("private server detail");
    };
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('.source-error') !== null, 'the source failure renders');
    await el.updateComplete;
    const error = el.shadowRoot!.querySelector(".source-error") as HTMLElement;
    // The copy now lives on the shared state renderer's composed <lr-empty>, whose heading is in
    // its own shadow root; the row itself is the presentational wrapper holding it and the retry.
    const state = error.querySelector('[part~="source-error"]') as HTMLElement;
    expect(state.getAttribute("heading")).to.equal("Options unavailable");
    expect(error.textContent).to.not.contain("private server detail");
    expect(error.getAttribute("role")).to.equal("presentation");
    expect(
      el.shadowRoot!.querySelectorAll(
        '[role="alert"], [role="status"], [aria-live]'
      ).length
    ).to.equal(0);
    expect(assertiveAnnouncements()).to.deep.equal(["Options unavailable"]);
    expect(el.shadowRoot!.querySelectorAll('[part="option"]').length).to.equal(
      0
    );

    el.source = async () => {
      throw new Error("different private detail");
    };
    await el.updateComplete;
    await waitUntil(() => assertiveAnnouncements().length === 2, 'the second failure is announced');
    await el.updateComplete;
    expect(assertiveAnnouncements()).to.deep.equal([
      "Options unavailable",
      "Options unavailable",
    ]);
  } finally {
    console.warn = originalWarn;
  }
});

it("resolves a programmatically-set value to its label from asyncRows in multi-select tag chips", async () => {
  const el = (await fixture(
    html`<lr-combobox multiple></lr-combobox>`
  )) as LyraCombobox;
  el.source = async () => [
    { value: "a", label: "Apple" },
    { value: "b", label: "Banana" },
  ];
  el.value = ["a", "b"];
  await el.updateComplete;
  await settleComboboxSource(el);
  await el.updateComplete;

  const tagLabels = Array.from(
    el.shadowRoot!.querySelectorAll('[part="tag"]')
  ).map((t) => t.textContent?.trim());
  expect(tagLabels).to.deep.equal(["Apple", "Banana"]);
});

it("uses a custom overflowText with a {n} token substitution instead of the hardcoded default", async () => {
  const el = (await fixture(
    html`<lr-combobox
      max-render="3"
      overflow-text="Only 3 shown, {n} hidden"
    ></lr-combobox>`
  )) as LyraCombobox;
  for (let i = 0; i < 10; i++) {
    const opt = document.createElement("lr-option");
    opt.value = `${i}`;
    opt.textContent = `Item ${i}`;
    el.appendChild(opt);
  }
  el.open = true;
  await el.updateComplete;

  expect(
    el.shadowRoot!.querySelector('[part="option-overflow"]')!.textContent
  ).to.equal("Only 3 shown, 7 hidden");
});

it('leaves an unrecognized {token} untouched in a custom overflowText override', async () => {
  const el = (await fixture(
    html`<lr-combobox
      max-render="3"
      overflow-text="Only 3 shown, {n} hidden ({label})"
    ></lr-combobox>`
  )) as LyraCombobox;
  for (let i = 0; i < 10; i++) {
    const opt = document.createElement("lr-option");
    opt.value = `${i}`;
    opt.textContent = `Item ${i}`;
    el.appendChild(opt);
  }
  el.open = true;
  await el.updateComplete;

  expect(
    el.shadowRoot!.querySelector('[part="option-overflow"]')!.textContent
  ).to.equal("Only 3 shown, 7 hidden ({label})");
});

it("folds the filter query and option labels through locale-aware toLocaleLowerCase, not the invariant toLowerCase", async () => {
  // Under a Turkish/Azeri locale, invariant `toLowerCase()` maps capital
  // dotted İ (U+0130) to 'i' + a combining dot above (U+0069 U+0307), not
  // plain 'i' -- so `'İstanbul'.toLowerCase()` never contains the substring
  // 'istanbul' a user actually types. `toLocaleLowerCase('tr')` folds it
  // correctly to plain 'istanbul'.
  //
  // No `tr` catalog ships (this library's purpose here is only the locale-aware casefold, not
  // Turkish strings), so this intentionally exercises the dev-mode locale-fallback warning path
  // rather than registering one -- swallow it rather than letting it reach strict-console lanes.
  const originalWarn = console.warn;
  console.warn = () => {};
  let el: LyraCombobox;
  try {
    el = (await fixture(html`
      <lr-combobox locale="tr">
        <lr-option value="ist">İstanbul</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    el.open = true;
    await el.updateComplete;
  } finally {
    console.warn = originalWarn;
  }

  await typeQuery(el, "istanbul");
  const rows = el.shadowRoot!.querySelectorAll('[part="option"]');
  expect(rows.length).to.equal(1);
});

it('clamps its focused floating surface width through the shared popover-viewport-clamp token', async () => {
  const el = (await fixture(html`
    <lr-combobox data-lr-theme-scope
      style="--lr-popover-viewport-clamp: 10px; --lr-transition-fast: 0s"
    >
      <lr-option value="a">Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>(
    '[part="combobox-input"]'
  )!;
  const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

  input.focus();
  await waitUntil(
    () =>
      el.open &&
      listbox.hasAttribute('data-positioned') &&
      getComputedStyle(listbox).visibility === 'visible',
    'the focused combobox did not show a positioned listbox'
  );
  await waitUntil(
    () => getComputedStyle(listbox).maxInlineSize === '10px',
    'the visible combobox listbox did not receive the viewport clamp'
  );

  expect(getComputedStyle(listbox).maxInlineSize).to.equal('10px');
});

it("renders the combobox-input's ::placeholder in the shared quiet-text token's color (getComputedStyle, not just source text)", async () => {
  // The test above only proves the token string appears in the stylesheet source -- it can't
  // catch a rule that stops matching the real DOM (wrong selector, broken specificity, a
  // shadow-DOM part boundary issue). This reads the actual rendered pseudo-element instead.
  const el = (await fixture(
    html`<lr-combobox
      style="--lr-color-text-quiet: rgb(12, 34, 56)"
    ></lr-combobox>`
  )) as LyraCombobox;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  expect(getComputedStyle(input, "::placeholder").color).to.equal(
    "rgb(12, 34, 56)"
  );
});

// -- Hover states (mouse-modality parity with the focus ring) --------------
it("repaints the clear button and a selected tag's remove button on :hover", async () => {
  const el = (await fixture(html`
    <lr-combobox multiple with-clear>
      <lr-option value="a" selected>Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  await el.updateComplete;
  try {
    const clear = el.shadowRoot!.querySelector<HTMLElement>('[part="clear-button"]')!;
    const restColor = getComputedStyle(clear).color;
    await hoverUntilMatched(clear, 'clear button never matched :hover');
    await waitUntil(
      () => getComputedStyle(clear).color !== restColor,
      'clear button did not repaint on :hover'
    );

    const remove = el.shadowRoot!.querySelector<HTMLElement>('[part~="tag__remove-button"]')!;
    const restBackground = getComputedStyle(remove).backgroundColor;
    await hoverUntilMatched(remove, 'tag remove button never matched :hover');
    await waitUntil(
      () => getComputedStyle(remove).backgroundColor !== restBackground,
      'tag remove button did not repaint on :hover'
    );
  } finally {
    await resetMouse();
  }
});

it("preserves rendered label, hint and error behavior through shared slot changes", async () => {
  const el = (await fixture(html`
    <lr-combobox>
      <span slot="label">Fruit</span>
      <span slot="hint">Start typing</span>
      <span slot="error">Required</span>
      <lr-option value="a">Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector(
    '[part="form-control-label"]'
  ) as HTMLElement;
  const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
  const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
  expect(label.hidden).to.be.false;
  expect(hint.hidden).to.be.false;
  expect(error.hidden).to.be.false;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  expect(input.getAttribute("aria-invalid")).to.equal("true");
  expect(
    el.checkValidity(),
    "visible consumer error chrome does not rewrite FACE validity"
  ).to.be.true;

  for (const slot of ["label", "hint", "error"])
    el.querySelector(`[slot="${slot}"]`)!.remove();
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  await el.updateComplete;
  expect(label.hidden).to.be.true;
  expect(hint.hidden).to.be.true;
  expect(error.hidden).to.be.true;
  expect(input.getAttribute("aria-invalid")).to.equal("false");
});

// Colour STRINGS are compared, never elements: a DOM node as chai's actual/expected hangs the file.
it("tints the tag remove button on hover and deepens that tint while it is pressed", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.multiple = true;
  el.value = ["a"];
  await el.updateComplete;
  const remove = el.shadowRoot!.querySelector(
    '[part~="tag__remove-button"]'
  ) as HTMLElement;
  const rect = remove.getBoundingClientRect();
  const centre: [number, number] = [
    Math.round(rect.left + rect.width / 2),
    Math.round(rect.top + rect.height / 2),
  ];
  const rest = getComputedStyle(remove).backgroundColor;
  try {
    await sendMouse({ type: "move", position: centre });
    await waitUntil(
      () =>
        remove.matches(":hover") &&
        getComputedStyle(remove).backgroundColor !== rest,
      "the tag remove button never painted its hovered tint"
    );
    const hovered = getComputedStyle(remove).backgroundColor;
    await sendMouse({ type: "down" });
    await waitUntil(
      () =>
        remove.matches(":active") &&
        getComputedStyle(remove).backgroundColor !== hovered,
      "the tag remove button never painted its pressed tint"
    );
    const pressed = getComputedStyle(remove).backgroundColor;
    await sendMouse({ type: "up" });
    expect(
      hovered,
      "hover must tint the resting (transparent) background"
    ).to.not.equal(rest);
    expect(
      pressed,
      "pressed must be visibly stronger than hover, not identical to it"
    ).to.not.equal(hovered);
  } finally {
    await resetMouse();
  }
});

it("is a no-op the second time the same tag remove button fires before a re-render drops it", async () => {
  const el = (await fixture(html`
    <lr-combobox multiple>
      <lr-option value="a" selected>Apple</lr-option>
      <lr-option value="b" selected>Banana</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  await el.updateComplete;
  const removeBtn = el.shadowRoot!.querySelector(
    '[part~="tag__remove-button"]'
  ) as HTMLButtonElement;
  let changeCount = 0;
  el.addEventListener("change", () => changeCount++);

  removeBtn.click();
  removeBtn.click(); // same closed-over value, fired again before Lit re-renders the tag away
  await el.updateComplete;

  expect(el.value).to.deep.equal(["b"]);
  expect(
    changeCount,
    "the redundant second removal must not re-emit change"
  ).to.equal(1);
});

it("truncates a selected tag's label with an ellipsis instead of wrapping it mid-word", async () => {
  const el = (await fixture(html`
    <lr-combobox multiple>
      <lr-option value="received">Received</lr-option>
      <lr-option value="short">Ok</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  el.value = ["received"];
  await el.updateComplete;

  const label = el.shadowRoot!.querySelector('[part="tag-label"]') as HTMLElement;
  expect(label, "the selected value renders a tag label").to.not.equal(null);

  // Asserting the rendered result, not the declaration: text-overflow only fires on inline
  // overflow, so a label left at white-space: normal wraps and scrollWidth never exceeds
  // clientWidth -- which is exactly how the ellipsis was unreachable while being declared.
  expect(
    getComputedStyle(label).whiteSpace,
    "the label keeps one line so text-overflow: ellipsis can fire"
  ).to.equal("nowrap");

  const singleLine = Math.round(label.getBoundingClientRect().height);
  el.value = ["short"];
  await el.updateComplete;
  const shortLabel = el.shadowRoot!.querySelector('[part="tag-label"]') as HTMLElement;
  expect(
    Math.round(shortLabel.getBoundingClientRect().height),
    "a label that fits and one that overflows are both a single line tall"
  ).to.equal(singleLine);
});

it('isolates caller option labels from an RTL host direction', async () => {
  const el = (await fixture(html`<lr-combobox dir="rtl"><lr-option value="a" sub="(beta)">C++</lr-option></lr-combobox>`)) as LyraCombobox;
  el.open = true;
  await el.updateComplete;
  const isolated = (selector: string): string | null => {
    const node = el.shadowRoot!.querySelector(`${selector} bdi`);
    return node ? `${node.getAttribute('dir')}:${node.textContent}` : null;
  };
  expect(isolated('[part="option-label"] > span:first-child')).to.equal('auto:C++');
  expect(isolated('[part="option-sub"]')).to.equal('auto:(beta)');
});

it('keeps the single-select trigger height when its clear action appears', async () => {
  const field = await fixture<LyraCombobox>(html`<lr-combobox label="Choice" clearable>
    <lr-option value="a">Apple</lr-option></lr-combobox>`);
  const row = field.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
  const height = row.getBoundingClientRect().height;
  field.value = 'a';
  await field.updateComplete;
  const button = field.shadowRoot!.querySelector<HTMLElement>('[part="clear-button"]')!;
  expect(button.getBoundingClientRect().height).to.be.at.least(24);
  expect(row.getBoundingClientRect().height).to.equal(height);
});

it('keeps the decorative expand glyph inside the editable row pointer target', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox label="Role"><lr-option value="a">Editor</lr-option></lr-combobox>`);
  const root = el.shadowRoot!;
  const indicator = root.querySelector<HTMLElement>('[part="expand-icon"]')!;
  const row = root.querySelector<HTMLElement>('[part="combobox"]')!;
  const rect = indicator.getBoundingClientRect();
  const x = Math.round(rect.left + rect.width / 2);
  const y = Math.round(rect.top + rect.height / 2);
  const target = root.elementFromPoint(x, y);
  expect(row.contains(target)).to.equal(true);
  expect(indicator.contains(target)).to.equal(false);
  expect(getComputedStyle(indicator).cursor).to.equal(getComputedStyle(row).cursor);
  try {
    await sendMouse({ type: 'click', position: [x, y] });
    await waitUntil(() => el.open);
  } finally {
    await resetMouse();
  }
});
