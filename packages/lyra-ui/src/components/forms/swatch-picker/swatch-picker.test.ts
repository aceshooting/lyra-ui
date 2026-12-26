import { sendKeys } from '@web/test-runner-commands';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import { resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import { setReducedMotion } from "../../../../test/wtr-media.js";
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import "../../lr-swatch-picker.js";
import type { LyraSwatchPicker } from "../../lr-swatch-picker.js";
import { styles } from "./swatch-picker.styles.js";

const normalizedStyles = () =>
  styles.cssText
    .replace(/"/g, "'")
    .replace(/\s+/g, " ")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")");

const options = () => [
  { value: "blue", color: "#0969da", label: "Blue" },
  { value: "green", color: "#1a7f37", label: "Green" },
  { value: "red", color: "#cf222e", label: "Red" },
];

function swatches(el: LyraSwatchPicker): HTMLButtonElement[] {
  return [
    ...el.shadowRoot!.querySelectorAll('[part~="swatch"]'),
  ] as HTMLButtonElement[];
}

describe("lr-swatch-picker", () => {
  it("uses the canonical readonly items/accessibility vocabulary while retaining aliases", async () => {
    const palette = options();
    const el = (await fixture(html`
      <lr-swatch-picker
        aria-label="Accent"
        .items=${palette}
      ></lr-swatch-picker>
    `)) as LyraSwatchPicker;
    expect(el.items).to.deep.equal(palette);
    expect(el.items === palette).to.be.false;
    expect(el.items).to.equal(el.items);
    expect(Object.isFrozen(el.items)).to.be.true;
    palette[0]!.label = "Forged";
    palette.push({ value: "purple", color: "#8250df", label: "Purple" });
    expect(el.items.map((item) => item.label)).to.deep.equal([
      "Blue",
      "Green",
      "Red",
    ]);
    palette[0]!.label = "Blue";
    palette.pop();
    expect(el.accessibleLabel).to.equal("Accent");
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
    ).to.equal("Accent");

    const replacement = palette.slice().reverse();
    el.items = replacement;
    await el.updateComplete;
    expect(el.items).to.deep.equal(replacement);
    expect(swatches(el).map((swatch) => swatch.dataset["value"])).to.deep.equal(
      ["red", "green", "blue"]
    );
  });

  it('drops swatches with empty or whitespace-only labels while retaining an accessible valid option', async () => {
    const el = (await fixture(html`
      <lr-swatch-picker
        .items=${[
          { value: 'blue', color: '#0969da', label: 'Blue' },
          { value: 'empty', color: '#1a7f37', label: '' },
          { value: 'blank', color: '#cf222e', label: '   ' },
        ]}
      ></lr-swatch-picker>
    `)) as LyraSwatchPicker;

    expect(el.items.length).to.equal(1);
    expect(swatches(el).length).to.equal(1);
    expect(swatches(el)[0]!.getAttribute('aria-label')).to.equal('Blue');
    await expect(el).to.be.accessible();
  });
  it("rejects unsafe option colors from both CSS and gemstone SVG paint sinks", async () => {
    const el = await fixture<LyraSwatchPicker>(
      html`<lr-swatch-picker></lr-swatch-picker>`
    );
    el.mode = "gemstone";
    el.items = [
      {
        value: "unsafe",
        label: "Unsafe",
        gemstone: "ruby",
        color: 'url("data:image/svg+xml,<svg/>")',
      },
    ];
    await el.updateComplete;
    const swatch = swatches(el)[0]!;
    expect(swatch.style.getPropertyValue("--lr-swatch-color")).to.equal("");
    expect(swatch.querySelector("path")!.getAttribute("fill")).to.equal(
      "currentColor"
    );

    el.items = [
      {
        value: "safe",
        label: "Safe",
        gemstone: "ruby",
        color: "var(--lr-color-brand)",
      },
    ];
    await el.updateComplete;
    expect(
      swatches(el)[0]!.style.getPropertyValue("--lr-swatch-color")
    ).to.equal("var(--lr-color-brand)");
    expect(
      swatches(el)[0]!.querySelector("path")!.getAttribute("fill")
    ).to.equal("var(--lr-color-brand)");
  });

  it("renders role=radiogroup with one role=radio per option, aria-checked on the selected one", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker
        .items=${options()}
        value="green"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute("role")).to.equal("radiogroup");
    const buttons = swatches(el);
    expect(buttons).to.have.lengthOf(3);
    expect(buttons.map((b) => b.getAttribute("role"))).to.deep.equal([
      "radio",
      "radio",
      "radio",
    ]);
    expect(buttons[1]!.getAttribute("aria-checked")).to.equal("true");
    expect(buttons[0]!.getAttribute("aria-checked")).to.equal("false");
    expect(buttons[2]!.getAttribute("aria-checked")).to.equal("false");
  });

  it("names each swatch and applies the option color as its fill", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker
        .items=${options()}
        value="blue"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    const first = swatches(el)[0]!;
    expect(first.getAttribute("aria-label")).to.equal("Blue");
    expect(first.getAttribute("title")).to.equal("Blue");
    expect(first.style.getPropertyValue("--lr-swatch-color")).to.equal(
      "#0969da"
    );
  });

  it("uses roving tabindex -- only the selected swatch is tabbable", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker
        .items=${options()}
        value="green"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    expect(swatches(el).map((b) => b.getAttribute("tabindex"))).to.deep.equal([
      "-1",
      "0",
      "-1",
    ]);
  });

  it("makes the first swatch tabbable when nothing is selected, so the radiogroup stays keyboard-reachable", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker .items=${options()}></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    expect(el.value).to.equal(null);
    expect(swatches(el).map((b) => b.getAttribute("tabindex"))).to.deep.equal([
      "0",
      "-1",
      "-1",
    ]);
  });

  it("moves focus and the roving tab stop to the nearest survivor when the focused option is removed", async () => {
    const palette = options();
    const el = (await fixture(
      html`<lr-swatch-picker
        .items=${palette}
        value="red"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    let changes = 0;
    el.addEventListener("lr-change", () => (changes += 1));
    swatches(el)[2]!.focus();

    el.items = palette.slice(0, 2);
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement?.getAttribute("data-value")).to.equal(
      "green"
    );
    expect(swatches(el).map((button) => button.tabIndex)).to.deep.equal([
      -1, 0,
    ]);
    expect(el.value).to.equal("red");
    expect(changes).to.equal(0);
  });

  it("keeps focus on the same option identity when a live palette is reordered", async () => {
    const palette = options();
    const el = (await fixture(
      html`<lr-swatch-picker
        .items=${palette}
        value="green"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    swatches(el)[1]!.focus();

    el.items = [palette[1]!, palette[2]!, palette[0]!];
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement?.getAttribute("data-value")).to.equal(
      "green"
    );
    expect(swatches(el).map((button) => button.tabIndex)).to.deep.equal([
      0, -1, -1,
    ]);
    expect(el.value).to.equal("green");
  });

  it('retains radios without blurring keyboard focus when equivalent fresh items are assigned', async () => {
    const el = await fixture<LyraSwatchPicker>(html`
      <lr-swatch-picker .items=${options()} value="green"></lr-swatch-picker>
    `);
    const buttons = swatches(el);
    await focusByKeyboard(buttons[1]!);
    let blurs = 0;
    let changes = 0;
    buttons[1]!.addEventListener('blur', () => blurs++);
    el.addEventListener('lr-change', () => changes++);

    el.items = options();
    await el.updateComplete;

    expect(swatches(el).every((button, index) => button === buttons[index])).to.equal(true);
    expect(el.shadowRoot!.activeElement === buttons[1]).to.equal(true);
    expect(blurs).to.equal(0);
    expect(changes).to.equal(0);
    el.disabled = true;
    el.items = options();
    await el.updateComplete;
    expect(swatches(el).every((button, index) => button === buttons[index])).to.equal(true);
    expect(swatches(el).every((button) => button.disabled)).to.equal(true);
  });

  it('retains the selected duplicate occurrence when equivalent fresh items reorder', async () => {
    const palette = [
      { value: 'same', color: '#0969da', label: 'First' },
      { value: 'same', color: '#1a7f37', label: 'Second' },
      { value: 'other', color: '#cf222e', label: 'Other' },
    ];
    const el = await fixture<LyraSwatchPicker>(html`
      <lr-swatch-picker .items=${palette}></lr-swatch-picker>
    `);
    swatches(el)[1]!.click();
    await el.updateComplete;
    const selected = swatches(el)[1]!;
    await focusByKeyboard(selected);

    el.items = [palette[1]!, palette[2]!, palette[0]!].map((item) => ({ ...item }));
    await el.updateComplete;

    expect(swatches(el)[0] === selected).to.equal(true);
    expect(el.shadowRoot!.activeElement === selected).to.equal(true);
    expect(swatches(el).map((button) => button.getAttribute('aria-checked'))).to.deep.equal(['true', 'false', 'false']);
    selected.click();
    await el.updateComplete;
    expect(el.value).to.equal('same');
  });

  it('preserves original duplicate identity when a fresh equivalent occurrence precedes it', async () => {
    const first = { value: 'same', color: '#0969da', label: 'Same' };
    const second = { ...first };
    const el = await fixture<LyraSwatchPicker>(html`
      <lr-swatch-picker .items=${[first, second]}></lr-swatch-picker>
    `);
    swatches(el)[0]!.click();
    await el.updateComplete;
    const original = swatches(el)[0]!;

    el.items = [{ ...first }, first];
    await el.updateComplete;

    expect(swatches(el).length).to.equal(2);
    expect(swatches(el)[1] === original).to.equal(true);
    expect(swatches(el).map((button) => button.getAttribute('aria-checked'))).to.deep.equal(['false', 'true']);
  });

  it('keeps repeated references to the same item as distinct radio occurrences', async () => {
    const item = { value: 'same', color: '#0969da', label: 'Same' };
    const el = await fixture<LyraSwatchPicker>(html`
      <lr-swatch-picker .items=${[item, item]}></lr-swatch-picker>
    `);
    swatches(el)[1]!.click();
    await el.updateComplete;
    const selected = swatches(el)[1]!;

    el.items = [{ ...item }, { ...item }];
    await el.updateComplete;

    expect(swatches(el).length).to.equal(2);
    expect(swatches(el)[1] === selected).to.equal(true);
    expect(swatches(el).map((button) => button.getAttribute('aria-checked'))).to.deep.equal(['false', 'true']);
  });

  it('updates paint, accessible names and custom icons when fresh item fields change', async () => {
    const initial = { value: 'one', color: 'red', label: 'First', icon: html`<span>First icon</span>` };
    const el = await fixture<LyraSwatchPicker>(html`
      <lr-swatch-picker .items=${[initial]} value="one"></lr-swatch-picker>
    `);
    const button = swatches(el)[0]!;
    el.items = [{ ...initial }];
    await el.updateComplete;
    expect(swatches(el)[0] === button).to.equal(true);

    el.items = [{ value: 'one', color: 'blue', label: 'Second', icon: html`<span>Second icon</span>` }];
    await el.updateComplete;
    const updated = swatches(el)[0]!;
    expect(updated.getAttribute('aria-label')).to.equal('Second');
    expect(updated.textContent).to.contain('Second icon');
    expect(updated.textContent).not.to.contain('First icon');
    expect(getComputedStyle(updated).color).to.equal('rgb(0, 0, 255)');
    const change = oneEvent(el, 'lr-change');
    el.value = null;
    await el.updateComplete;
    updated.click();
    expect((await change).detail.value).to.equal('one');
  });

  it("selects on click and emits lr-change with the option value", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker
        .items=${options()}
        value="blue"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    const buttons = swatches(el);
    setTimeout(() => buttons[2]!.click());
    const ev = await oneEvent(el, "lr-change");
    expect(ev.detail).to.deep.equal({ value: 'red', previousValue: 'blue' });
    expect(el.value).to.equal("red");
    await el.updateComplete;
    expect(buttons[2]!.getAttribute("aria-checked")).to.equal("true");
  });

  it("forwards host focus()/blur() to the tabbable swatch", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker
        .items=${options()}
        value="green"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    const tabbable = swatches(el)[1]!;
    el.focus();
    expect(el.shadowRoot!.activeElement === tabbable).to.be.true;
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it("forwards host click() to the tabbable swatch, selecting its option", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker .items=${options()}></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    expect(el.value).to.equal(null);
    const event = oneEvent(el, "lr-change");
    el.click();
    const result = await event;
    expect(result.detail.value).to.equal("blue");
    expect(el.value).to.equal("blue");
  });

  it("does not emit lr-change when re-selecting the already-selected swatch", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker
        .items=${options()}
        value="green"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    let fired = 0;
    el.addEventListener("lr-change", () => (fired += 1));
    swatches(el)[1]!.click();
    await el.updateComplete;
    expect(fired).to.equal(0);
    expect(el.value).to.equal("green");
  });

  it("keeps duplicate-valued swatches as distinct occurrences for selection and navigation", async () => {
    const duplicateOptions = [
      { value: "same", color: "#0969da", label: "First occurrence" },
      { value: "same", color: "#1a7f37", label: "Second occurrence" },
      { value: "other", color: "#cf222e", label: "Other" },
    ];
    const el = (await fixture(
      html`<lr-swatch-picker .items=${duplicateOptions}></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    const buttons = swatches(el);
    buttons[1]!.click();
    await el.updateComplete;

    expect(
      buttons.map((button) => button.getAttribute("aria-checked"))
    ).to.deep.equal(["false", "true", "false"]);
    expect(buttons.map((button) => button.tabIndex)).to.deep.equal([-1, 0, -1]);

    buttons[1]!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal("other");
    expect(swatches(el)[2]!.getAttribute("aria-checked")).to.equal("true");
  });

  it("starts arrow navigation from the focused duplicate occurrence when no value is selected", async () => {
    const duplicateOptions = [
      { value: "same", color: "#0969da", label: "First occurrence" },
      { value: "same", color: "#1a7f37", label: "Second occurrence" },
      { value: "other", color: "#cf222e", label: "Other" },
    ];
    const el = (await fixture(
      html`<lr-swatch-picker .items=${duplicateOptions}></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    const second = swatches(el)[1]!;
    second.focus();
    second.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;

    expect(el.value).to.equal("other");
    expect(el.shadowRoot!.activeElement === swatches(el)[2]).to.equal(true);
  });

  it("uses the focused swatch rather than a newer controlled value as the arrow origin", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker
        .items=${options()}
        value="blue"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    swatches(el)[2]!.focus();
    el.value = "green";
    await el.updateComplete;

    const focused = swatches(el)[2]!;
    focused.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;

    expect(el.value).to.equal("blue");
    expect(el.shadowRoot!.activeElement === swatches(el)[0]).to.equal(true);
  });

  it("uses the focused swatch as the controlled origin under RTL", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker
        dir="rtl"
        .items=${options()}
        value="blue"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    swatches(el)[2]!.focus();
    el.value = "green";
    await el.updateComplete;

    const focused = swatches(el)[2]!;
    focused.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowLeft",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;

    expect(el.value).to.equal("blue");
    expect(el.shadowRoot!.activeElement === swatches(el)[0]).to.equal(true);
  });

  it("selects on ArrowRight (automatic activation) and wraps cyclically at the end", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker
        .items=${options()}
        value="red"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    const buttons = swatches(el);
    buttons[2]!.focus();
    buttons[2]!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal("blue"); // wrapped from the last swatch back to the first
  });

  it("moves selection backward with ArrowLeft and to the ends with Home/End", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker
        .items=${options()}
        value="green"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowLeft",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal("blue");
    base.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "End",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal("red");
    base.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Home",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal("blue");
  });

  it('treats ArrowLeft as "next" under RTL', async () => {
    const el = (await fixture(
      html`<lr-swatch-picker
        dir="rtl"
        .items=${options()}
        value="blue"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowLeft",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal("green");
  });

  it("lets a forwarded host aria-label win on the radiogroup while retaining the label prop fallback", async () => {
    const labeled = (await fixture(
      html`<lr-swatch-picker
        aria-label="Accent"
        .items=${options()}
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    expect(
      (
        labeled.shadowRoot!.querySelector('[part="base"]') as HTMLElement
      ).getAttribute("aria-label")
    ).to.equal("Accent");

    const forwarded = (await fixture(
      html`<lr-swatch-picker
        aria-label="Forwarded"
        .items=${options()}
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    expect(
      (
        forwarded.shadowRoot!.querySelector('[part="base"]') as HTMLElement
      ).getAttribute("aria-label")
    ).to.equal("Forwarded");

    // The host attribute IS the accessible name now that the separate `label` property it used to
    // override was removed in 10.0.0.
    const hostOverride = (await fixture(
      html`<lr-swatch-picker
        aria-label="Author label"
        .items=${options()}
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    expect(
      (
        hostOverride.shadowRoot!.querySelector('[part="base"]') as HTMLElement
      ).getAttribute("aria-label")
    ).to.equal("Author label");
  });

  it("honors an explicit empty host aria-label rather than dropping the attribute", async () => {
    // The `label` property this once guarded against was removed in 10.0.0; what still matters is
    // that an author who deliberately empties aria-label gets an empty accessible name.
    const el = (await fixture(
      html`<lr-swatch-picker aria-label="" .items=${options()}></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    expect(
      (
        el.shadowRoot!.querySelector('[part="base"]') as HTMLElement
      ).getAttribute("aria-label")
    ).to.equal("");
  });

  it("renders a custom icon in place of the plain circle when the option provides one", async () => {
    const withIcon = [
      { value: "blue", color: "#0969da", label: "Blue" },
      {
        value: "green",
        color: "#1a7f37",
        label: "Green",
        icon: html`<svg data-testid="gem-icon"></svg>`,
      },
    ];
    const el = (await fixture(
      html`<lr-swatch-picker
        .items=${withIcon}
        value="blue"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    const buttons = swatches(el);
    expect(buttons[0]!.querySelector('[part="swatch-icon"]') === null).to.equal(
      true
    );
    const iconSpan = buttons[1]!.querySelector('[part="swatch-icon"]');
    expect(iconSpan !== null).to.equal(true);
    expect(iconSpan!.getAttribute("aria-hidden")).to.equal("true");
    expect(iconSpan!.querySelector('[data-testid="gem-icon"]')).to.not.equal(
      null
    );
    // Still wired for currentColor: the option's color stays on the custom property the icon inherits.
    expect(buttons[1]!.style.getPropertyValue("--lr-swatch-color")).to.equal(
      "#1a7f37"
    );
  });

  it("keeps arbitrary interactive option icons visible but inert beneath the radio owner", async () => {
    const el = await fixture<LyraSwatchPicker>(
      html`<lr-swatch-picker></lr-swatch-picker>`
    );
    el.items = [
      {
        value: "hostile",
        color: "#0969da",
        label: "Hostile icon probe",
        icon: html`<a id="nested-swatch-icon" href="#nested-swatch-icon"
          ><button type="button">Nested</button></a
        >`,
      },
    ];
    await el.updateComplete;
    const swatch = swatches(el)[0]!;
    const icon = swatch.querySelector<HTMLElement>('[part="swatch-icon"]')!;
    const nested = icon.querySelector<HTMLAnchorElement>(
      "#nested-swatch-icon"
    )!;

    expect(icon.getAttribute("aria-hidden")).to.equal("true");
    expect(icon.hasAttribute("inert")).to.be.true;
    expect(nested.getBoundingClientRect().width).to.be.greaterThan(0);

    swatch.focus();
    nested.focus();
    expect(el.shadowRoot!.activeElement === swatch).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it("renders the shared gemstone glyph automatically in gemstone mode", async () => {
    const el = (await fixture(html`
      <lr-swatch-picker
        mode="gemstone"
        .items=${[
          {
            value: "ruby",
            color: "#e63950",
            label: "Ruby",
            gemstone: "ruby" as const,
          },
          {
            value: "emerald",
            color: "#34d399",
            label: "Emerald",
            gemstone: "emerald" as const,
          },
        ]}
        value="emerald"
      ></lr-swatch-picker>
    `)) as LyraSwatchPicker;
    const selected = swatches(el)[1]!;
    expect(selected.querySelector('[part="swatch-fill"]') === null).to.equal(
      true
    );
    expect(selected.querySelector('[part="swatch-icon"] svg')).to.not.equal(
      null
    );
    expect(
      selected
        .querySelector('[part="swatch-icon"] svg')
        ?.getAttribute("viewBox")
    ).to.equal("0 0 24 24");
  });

  it("sets data-lr-gemstone-selected -- the shared theme/gemstones.js selector -- on the checked automatic gemstone glyph only", async () => {
    const el = (await fixture(html`
      <lr-swatch-picker
        mode="gemstone"
        .items=${[
          {
            value: "ruby",
            color: "#e63950",
            label: "Ruby",
            gemstone: "ruby" as const,
          },
          {
            value: "emerald",
            color: "#34d399",
            label: "Emerald",
            gemstone: "emerald" as const,
          },
        ]}
        value="emerald"
      ></lr-swatch-picker>
    `)) as LyraSwatchPicker;
    const [rubyIcon, emeraldIcon] = swatches(el).map(
      (swatch) => swatch.querySelector('[part="swatch-icon"]') as HTMLElement
    );
    expect(emeraldIcon!.hasAttribute("data-lr-gemstone-selected")).to.equal(
      true
    );
    expect(rubyIcon!.hasAttribute("data-lr-gemstone-selected")).to.equal(
      false
    );
  });

  it("does not set data-lr-gemstone-selected on a checked CUSTOM icon override in gemstone mode -- only the automatic glyph opts in", async () => {
    const el = (await fixture(html`
      <lr-swatch-picker
        mode="gemstone"
        .items=${[
          {
            value: "ruby",
            color: "#e63950",
            label: "Ruby",
            gemstone: "ruby" as const,
            icon: html`<svg></svg>`,
          },
        ]}
        value="ruby"
      ></lr-swatch-picker>
    `)) as LyraSwatchPicker;
    const icon = swatches(el)[0]!.querySelector(
      '[part="swatch-icon"]'
    ) as HTMLElement;
    expect(icon.hasAttribute("data-lr-gemstone-selected")).to.equal(false);
  });

  it("sizes the gemstone glyph to the visible fill box instead of the button UA font size", async () => {
    const el = (await fixture(html`
      <lr-swatch-picker
        mode="gemstone"
        .items=${[
          {
            value: "ruby",
            color: "#e63950",
            label: "Ruby",
            gemstone: "ruby" as const,
          },
        ]}
      ></lr-swatch-picker>
    `)) as LyraSwatchPicker;
    const icon = swatches(el)[0]!.querySelector(
      '[part="swatch-icon"]'
    ) as HTMLElement;
    const glyph = icon.querySelector("svg") as SVGElement;

    expect(getComputedStyle(icon).inlineSize).to.equal("24px");
    expect(glyph.getBoundingClientRect().width).to.equal(24);
    expect(glyph.getBoundingClientRect().height).to.equal(24);
  });

  it("resolves the option color through currentColor for a rendered custom glyph", async () => {
    const el = (await fixture(html`
      <lr-swatch-picker
        .items=${[
          {
            value: "blue",
            color: "#0969da",
            label: "Blue",
            icon: html`<svg viewBox="0 0 10 10">
              <path d="M0 0h10v10H0z" fill="currentColor"></path>
            </svg>`,
          },
        ]}
      ></lr-swatch-picker>
    `)) as LyraSwatchPicker;
    const swatch = swatches(el)[0]!;
    const icon = swatch.querySelector<HTMLElement>('[part="swatch-icon"]')!;
    const path = icon.querySelector<SVGPathElement>("path")!;

    expect(getComputedStyle(swatch).color).to.equal("rgb(9, 105, 218)");
    expect(getComputedStyle(icon).color).to.equal("rgb(9, 105, 218)");
    expect(getComputedStyle(path).fill).to.equal("rgb(9, 105, 218)");
  });

  it("actually paints the rendered fill circle background-color from the option color (not just declared in the stylesheet source)", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker
        .items=${options()}
        value="blue"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    const fill = swatches(el)[0]!.querySelector(
      '[part="swatch-fill"]'
    ) as HTMLElement;
    // options()[0].color === '#0969da' === rgb(9, 105, 218)
    expect(getComputedStyle(fill).backgroundColor).to.equal("rgb(9, 105, 218)");
  });

  it('limits the forced-colors opt-out to the rendered data-color surfaces', async () => {
    const el = (await fixture(html`
      <lr-swatch-picker
        .items=${[
          { value: 'plain', color: '#0969da', label: 'Plain' },
          {
            value: 'icon',
            color: '#1a7f37',
            label: 'Icon',
            icon: html`<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"></circle></svg>`,
          },
        ]}
      ></lr-swatch-picker>
    `)) as LyraSwatchPicker;
    const buttons = swatches(el);
    const fill = buttons[0]!.querySelector<HTMLElement>('[part="swatch-fill"]')!;
    const icon = buttons[1]!.querySelector<HTMLElement>('[part="swatch-icon"]')!;
    const fillAdjustment = getComputedStyle(fill).getPropertyValue('forced-color-adjust');
    const iconAdjustment = getComputedStyle(icon).getPropertyValue('forced-color-adjust');
    if (!CSS.supports('forced-color-adjust', 'none')) {
      expect(
        fillAdjustment,
        'unsupported engines expose no computed forced-color adjustment',
      ).to.equal('');
      expect(
        iconAdjustment,
        'unsupported engines expose no computed forced-color adjustment',
      ).to.equal('');
      return;
    }

    expect(fillAdjustment).to.equal('none');
    expect(iconAdjustment).to.equal('none');
    expect(
      getComputedStyle(buttons[0]!).getPropertyValue('forced-color-adjust'),
      'the interactive chrome remains controlled by the forced-colors theme',
    ).to.equal('auto');
  });

  it("gives the swatch hit target the shared minimum touch-target size without inflating the visible fill", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker
        .items=${options()}
        value="blue"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    const swatch = swatches(el)[0]!;
    const fill = swatch.querySelector('[part="swatch-fill"]') as HTMLElement;
    expect(getComputedStyle(swatch).minInlineSize).to.equal("40px");
    expect(getComputedStyle(swatch).minBlockSize).to.equal("40px");
    // The visible fill itself stays compact (--lr-size-1-5rem = 24px), not blown up to 40px --
    // the button's own box grows around it via flex centering instead.
    expect(getComputedStyle(fill).inlineSize).to.equal("24px");
    expect(getComputedStyle(fill).blockSize).to.equal("24px");
  });

  it("inherits a theme-wide fill size while retaining its compact size tier", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="--lr-theme-swatch-picker-fill-size: 19px">
        <lr-swatch-picker
          size="xs"
          .items=${options()}
          value="blue"
        ></lr-swatch-picker>
      </div>
    `);
    const el = wrapper.querySelector("lr-swatch-picker") as LyraSwatchPicker;
    await el.updateComplete;
    const fill = swatches(el)[0]!.querySelector(
      '[part="swatch-fill"]'
    ) as HTMLElement;
    expect(getComputedStyle(fill).inlineSize).to.equal("19px");
  });

  it("lets an explicit component fill size override the inherited theme default", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="--lr-theme-swatch-picker-fill-size: 19px">
        <lr-swatch-picker
          size="xs"
          style="--lr-swatch-picker-fill-size: 13px"
          .items=${options()}
          value="blue"
        ></lr-swatch-picker>
      </div>
    `);
    const el = wrapper.querySelector("lr-swatch-picker") as LyraSwatchPicker;
    await el.updateComplete;
    const fill = swatches(el)[0]!.querySelector(
      '[part="swatch-fill"]'
    ) as HTMLElement;
    expect(getComputedStyle(fill).inlineSize).to.equal("13px");
  });

  it("wraps swatches onto a new row by default", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker .items=${options()}></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).flexWrap).to.equal("wrap");
  });

  it("confines swatches to a single row via --lr-swatch-picker-wrap, e.g. inside a fixed-width popover", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker
        style="--lr-swatch-picker-wrap: nowrap"
        .items=${options()}
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).flexWrap).to.equal("nowrap");
  });

  for (const direction of ['ltr', 'rtl']) {
    for (const freshItems of [false, true]) {
      it(`reveals the complete keyboard-focused nowrap swatch in ${direction} with ${freshItems ? 'fresh' : 'stable'} items`, async () => {
        const palette = Array.from({ length: 9 }, (_, index) => ({
          value: String(index), color: '#34d399', label: `Color ${index}`,
        }));
        const wrapper = await fixture<HTMLDivElement>(html`
          <div dir=${direction} style="position:fixed;top:150px;left:30px;width:240px;padding:9.6px;box-sizing:border-box;overflow-x:auto">
            <lr-swatch-picker aria-label="Colors" value="0"
              style="padding:9.6px;--lr-swatch-picker-wrap:nowrap;--lr-swatch-picker-hit-size:24px;--lr-swatch-picker-gap:2px"
              .items=${palette}></lr-swatch-picker>
          </div>
        `);
        const el = wrapper.querySelector('lr-swatch-picker') as LyraSwatchPicker;
        await el.updateComplete;
        if (freshItems) el.addEventListener('lr-change', () => { el.items = palette.map(item => ({ ...item })); });
        await focusByKeyboard(swatches(el)[0]!);
        const documentScroll = [window.scrollX, window.scrollY];
        for (const [key, index] of [['End', 8], ['Home', 0]] as const) {
          await sendKeys({ press: key });
          await el.updateComplete;
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          const radio = swatches(el)[index]!;
          expect(el.shadowRoot!.activeElement === radio).to.equal(true);
          const bounds = radio.getBoundingClientRect();
          const viewport = wrapper.getBoundingClientRect();
          expect(bounds.left, 'full left border is visible').to.be.at.least(viewport.left - 0.5);
          expect(bounds.right, 'full right border is visible').to.be.at.most(viewport.right + 0.5);
          expect([window.scrollX, window.scrollY]).to.deep.equal(documentScroll);
        }
      });
    }
  }

  for (const action of ['preventScroll', 'focusEvent', 'leave'] as const) {
    it(`cancels a pending keyboard reveal when focus ${action === 'leave' ? 'leaves' : action === 'focusEvent' ? 'prevents scrolling during the synchronous focus event' : 'explicitly prevents scrolling'}`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div style="position:fixed;top:150px;left:30px;width:240px;padding:9.6px;box-sizing:border-box;overflow-x:auto">
          <lr-swatch-picker aria-label="Colors" value="0"
            style="padding:9.6px;--lr-swatch-picker-wrap:nowrap;--lr-swatch-picker-hit-size:24px;--lr-swatch-picker-gap:2px"
            .items=${Array.from({ length: 9 }, (_, index) => ({ value: String(index), color: '#34d399', label: `Color ${index}` }))}>
          </lr-swatch-picker>
        </div>
      `);
      const outside = document.createElement('button');
      outside.textContent = 'Outside';
      outside.style.cssText = 'position:fixed;top:0;left:0';
      document.body.append(outside);
      try {
        const el = wrapper.querySelector('lr-swatch-picker') as LyraSwatchPicker;
        await el.updateComplete;
        await focusByKeyboard(swatches(el)[0]!);
        if (action === 'focusEvent') {
          swatches(el)[8]!.addEventListener('focus', () => {
            el.focus({ preventScroll: true });
            wrapper.scrollLeft = 0;
          }, { once: true });
        }
        // The real key has reached the internal handler before bubbling to this host listener.
        el.addEventListener('keydown', () => {
          if (action === 'preventScroll') el.focus({ preventScroll: true });
          else if (action === 'leave') outside.focus({ preventScroll: true });
          wrapper.scrollLeft = 0;
        }, { once: true });
        await sendKeys({ press: 'End' });
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        expect(wrapper.scrollLeft).to.equal(0);
        expect(action === 'leave' ? document.activeElement === outside : el.shadowRoot!.activeElement === swatches(el)[8]).to.equal(true);
      } finally {
        outside.remove();
      }
    });
  }

  it('does not scroll a wide container or override public preventScroll focus', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="position:fixed;top:150px;left:30px;width:400px;overflow-x:auto">
        <lr-swatch-picker aria-label="Colors" value="blue" style="--lr-swatch-picker-wrap:nowrap"
          .items=${options()}></lr-swatch-picker>
      </div>
    `);
    const el = wrapper.querySelector('lr-swatch-picker') as LyraSwatchPicker;
    await el.updateComplete;
    await focusByKeyboard(swatches(el)[0]!);
    const documentScroll = [window.scrollX, window.scrollY];
    await sendKeys({ press: 'End' });
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(wrapper.scrollLeft).to.equal(0);
    expect([window.scrollX, window.scrollY]).to.deep.equal(documentScroll);
    el.blur();
    wrapper.style.width = '60px';
    wrapper.scrollLeft = 0;
    el.focus({ preventScroll: true });
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    expect(wrapper.scrollLeft).to.equal(0);
  });

  it("draws an inherited selected ring, keeps it off unchecked fills, and lets the host override win", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="--lr-swatch-picker-selected-color: rgb(10, 20, 30)">
        <lr-swatch-picker
          .items=${options()}
          value="green"
        ></lr-swatch-picker>
      </div>
    `);
    const el = wrapper.querySelector("lr-swatch-picker") as LyraSwatchPicker;
    const buttons = swatches(el);
    const checkedFill = buttons[1]!.querySelector(
      '[part="swatch-fill"]'
    ) as HTMLElement;
    const uncheckedFill = buttons[0]!.querySelector(
      '[part="swatch-fill"]'
    ) as HTMLElement;
    expect(getComputedStyle(checkedFill).boxShadow).to.contain(
      "rgb(10, 20, 30)"
    );
    expect(getComputedStyle(uncheckedFill).boxShadow).to.equal("none");

    el.style.setProperty(
      "--lr-swatch-picker-selected-color",
      "rgb(30, 40, 50)"
    );
    expect(getComputedStyle(checkedFill).boxShadow).to.contain(
      "rgb(30, 40, 50)"
    );
  });

  it("uses a no-op default shine and pulses brightness via a dedicated keyframe when enabled", async () => {
    const css = normalizedStyles();
    // Aliased onto the shared theme/gemstones.ts export's own custom property (falling back to
    // the identical literal default), not a second hand-copied literal -- see styles.ts.
    expect(css).to.include(
      "--_lr-swatch-picker-gemstone-shine-duration: var(--lr-gemstone-selected-shine-duration, var(--lr-transition-ambient));"
    );
    expect(css).to.match(
      /@keyframes lr-swatch-picker-shine\s*\{[\s\S]*?50%\s*\{[^}]*filter:\s*brightness\(1\.4\)/
    );
    // An icon swatch runs a distinct keyframe that composes the selected glow with the brightness
    // pulse -- sharing the fill's brightness-only one would blank the glow out (see styles.ts).
    // Excludes [data-lr-gemstone-selected]: that automatic-glyph case now paints through the
    // imported, shared gemstoneSelectedGlyphStyles rule instead (see the dedicated describe block
    // below and src/theme/gemstones.test.ts's cross-file parity test).
    expect(css).to.match(
      /@keyframes lr-swatch-picker-shine-icon\s*\{[\s\S]*?50%\s*\{[^}]*filter:\s*drop-shadow\([^}]*brightness\(1\.4\)/
    );

    // Check the actual default and override behavior through the browser cascade. The source
    // includes a reduced-motion override variable, so asserting one exact declaration string
    // would couple this behavior test to an implementation detail.
    const el = (await fixture(html`
      <lr-swatch-picker .items=${options()} value="green"></lr-swatch-picker>
    `)) as LyraSwatchPicker;
    const fill = swatches(el)[1]!.querySelector('[part="swatch-fill"]') as HTMLElement;
    expect(getComputedStyle(fill).animationName).to.equal('lr-swatch-picker-shine');
    expect(getComputedStyle(fill).animationDuration).to.equal('0s');
    el.style.setProperty('--lr-swatch-picker-shine-duration', '1.6s');
    await el.updateComplete;
    expect(getComputedStyle(fill).animationName).to.equal('lr-swatch-picker-shine');
    expect(getComputedStyle(fill).animationDuration).to.equal('1.6s');
  });

  it("actually applies the lr-swatch-picker-shine animation to the checked swatch's rendered fill", async () => {
    const el = (await fixture(html`
      <lr-swatch-picker
        .items=${options()}
        value="green"
        style="--lr-swatch-picker-shine-duration: 1.6s;"
      ></lr-swatch-picker>
    `)) as LyraSwatchPicker;
    const buttons = swatches(el);
    const checkedFill = buttons[1]!.querySelector(
      '[part="swatch-fill"]'
    ) as HTMLElement;
    const uncheckedFill = buttons[0]!.querySelector(
      '[part="swatch-fill"]'
    ) as HTMLElement;
    expect(getComputedStyle(checkedFill).animationName).to.equal(
      "lr-swatch-picker-shine"
    );
    expect(getComputedStyle(checkedFill).animationDuration).to.equal("1.6s");
    expect(getComputedStyle(uncheckedFill).animationName).to.equal("none");
  });

  it("applies the lr-swatch-picker-shine-icon animation to a checked custom icon", async () => {
    const el = (await fixture(html`
      <lr-swatch-picker
        .items=${[
          {
            value: "blue",
            color: "#0969da",
            label: "Blue",
            icon: html`<svg></svg>`,
          },
          {
            value: "green",
            color: "#1a7f37",
            label: "Green",
            icon: html`<svg></svg>`,
          },
        ]}
        value="green"
        style="--lr-swatch-picker-shine-duration: 1.6s;"
      ></lr-swatch-picker>
    `)) as LyraSwatchPicker;
    const buttons = swatches(el);
    const checkedIcon = buttons[1]!.querySelector(
      '[part="swatch-icon"]'
    ) as HTMLElement;
    const uncheckedIcon = buttons[0]!.querySelector(
      '[part="swatch-icon"]'
    ) as HTMLElement;
    expect(getComputedStyle(checkedIcon).animationName).to.equal(
      "lr-swatch-picker-shine-icon"
    );
    expect(getComputedStyle(checkedIcon).animationDuration).to.equal("1.6s");
    expect(getComputedStyle(uncheckedIcon).animationName).to.equal("none");
  });

  it("keeps the selected glow on a checked icon while the shine animation is running", async () => {
    // Regression: the shine keyframes and the selected-glow rule both target `filter` on
    // [part='swatch-icon']. A running animation wins the cascade over an author-normal
    // declaration, so a shared brightness-only keyframe silently blanked the glow out for every
    // icon swatch -- which is every swatch in mode="gemstone", where the shine is on by default.
    const el = (await fixture(html`
      <lr-swatch-picker
        .items=${[
          {
            value: "blue",
            color: "#0969da",
            label: "Blue",
            icon: html`<svg></svg>`,
          },
          {
            value: "green",
            color: "#1a7f37",
            label: "Green",
            icon: html`<svg></svg>`,
          },
        ]}
        value="green"
        style="--lr-swatch-picker-selected-color: rgb(10, 20, 30); --lr-swatch-picker-selected-blur: 0.5rem; --lr-swatch-picker-shine-duration: 1.6s;"
      ></lr-swatch-picker>
    `)) as LyraSwatchPicker;
    const checkedIcon = swatches(el)[1]!.querySelector(
      '[part="swatch-icon"]'
    ) as HTMLElement;
    const filter = getComputedStyle(checkedIcon).filter;
    expect(filter).to.contain("drop-shadow");
    expect(filter).to.contain("rgb(10, 20, 30)");
    expect(filter).to.contain("brightness");
  });

  it("disables the shine animation outright under prefers-reduced-motion, independent of the transform-easing rule", async () => {
    try {
      await setReducedMotion("no-preference");
      const el = (await fixture(html`
        <lr-swatch-picker
          .items=${options()}
          value="green"
          style="--lr-swatch-picker-shine-duration: 2s"
        ></lr-swatch-picker>
      `)) as LyraSwatchPicker;
      const fill = swatches(el)[1]!.querySelector<HTMLElement>(
        '[part="swatch-fill"]'
      )!;
      expect(getComputedStyle(fill).animationName).to.equal(
        "lr-swatch-picker-shine"
      );

      await setReducedMotion("reduce");
      await waitUntil(
        () => getComputedStyle(fill).animationName === "none",
        "swatch shine animation did not stop under reduced motion"
      );
    } finally {
      await setReducedMotion("no-preference");
    }
  });

  it("is accessible", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker
        aria-label="Accent"
        .items=${options()}
        value="blue"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    await expect(el).to.be.accessible();
  });

  it("is accessible when nothing is selected", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker
        aria-label="Accent"
        .items=${options()}
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    await expect(el).to.be.accessible();
  });

  it("moves focus to the target swatch when its value contains a double-quote character", async () => {
    const withQuote = [
      { value: "a", color: "#0969da", label: "A" },
      { value: 'b"c', color: "#1a7f37", label: "B" },
      { value: "d", color: "#cf222e", label: "D" },
    ];
    const el = (await fixture(
      html`<lr-swatch-picker
        .items=${withQuote}
        value="a"
      ></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    const buttons = swatches(el);
    buttons[0]!.focus();
    buttons[0]!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal('b"c');
    // Without CSS.escape in the attribute-selector lookup, focusSwatch() throws before reaching
    // .focus(), so the target swatch never receives focus even though `value` updated.
    expect(el.shadowRoot!.activeElement!.getAttribute("data-value")).to.equal(
      'b"c'
    );
  });

  it("scales the swatch hit-area and fill diameter across every tier, hit-area floored at 24px", async () => {
    const expectedHit: Record<string, string> = {
      "2xs": "24px",
      xs: "28px",
      s: "32px",
      m: "40px",
      l: "48px",
      xl: "56px",
    };
    const expectedFill: Record<string, string> = {
      "2xs": "12px",
      xs: "16px",
      s: "20px",
      m: "24px",
      l: "28px",
      xl: "32px",
    };
    for (const size of Object.keys(expectedHit)) {
      const el = await fixture(
        html`<lr-swatch-picker
          size=${size}
          .items=${options()}
        ></lr-swatch-picker>`
      );
      const swatch = el.shadowRoot!.querySelector(
        '[part~="swatch"]'
      ) as HTMLElement;
      const fill = el.shadowRoot!.querySelector(
        '[part="swatch-fill"]'
      ) as HTMLElement;
      expect(
        getComputedStyle(swatch).minBlockSize,
        `hit size=${size}`
      ).to.equal(expectedHit[size]);
      expect(getComputedStyle(fill).blockSize, `fill size=${size}`).to.equal(
        expectedFill[size]
      );
    }
  });

  it("accepts the Web Awesome size spellings, rendering small/medium/large as s/m/l", async () => {
    const pairs: ReadonlyArray<readonly [string, string]> = [
      ["small", "s"],
      ["medium", "m"],
      ["large", "l"],
    ];
    const swatchOf = (el: Element) =>
      el.shadowRoot!.querySelector('[part~="swatch"]') as HTMLElement;
    const fillOf = (el: Element) =>
      el.shadowRoot!.querySelector('[part="swatch-fill"]') as HTMLElement;
    for (const [alias, step] of pairs) {
      const aliasEl = await fixture(
        html`<lr-swatch-picker
          size=${alias}
          .items=${options()}
        ></lr-swatch-picker>`
      );
      const stepEl = await fixture(
        html`<lr-swatch-picker
          size=${step}
          .items=${options()}
        ></lr-swatch-picker>`
      );
      expect(
        getComputedStyle(swatchOf(aliasEl)).minBlockSize,
        `hit size for ${alias}`
      ).to.equal(getComputedStyle(swatchOf(stepEl)).minBlockSize);
      expect(
        getComputedStyle(fillOf(aliasEl)).blockSize,
        `fill size for ${alias}`
      ).to.equal(getComputedStyle(fillOf(stepEl)).blockSize);
    }
  });

  it('defaults to size "m" and reflects a size attribute', async () => {
    const defaultEl = (await fixture(
      html`<lr-swatch-picker .items=${options()}></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    expect(defaultEl.size).to.equal("m");
    const el = (await fixture(
      html`<lr-swatch-picker size="s" .items=${options()}></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    expect(el.getAttribute("size")).to.equal("s");
    expect(el.size).to.equal("s");
  });

  describe("disabled", () => {
    const disabledPicker = async () => {
      const el = (await fixture(
        html`<lr-swatch-picker
          disabled
          value="blue"
          .items=${options()}
        ></lr-swatch-picker>`
      )) as LyraSwatchPicker;
      await el.updateComplete;
      return el;
    };

    it("defaults to enabled and reflects the attribute both ways", async () => {
      const el = (await fixture(
        html`<lr-swatch-picker .items=${options()}></lr-swatch-picker>`
      )) as LyraSwatchPicker;
      expect(el.disabled).to.equal(false);
      expect(swatches(el).every((button) => !button.disabled)).to.equal(true);
      el.disabled = true;
      await el.updateComplete;
      expect(el.hasAttribute("disabled")).to.equal(true);
      expect(swatches(el).every((button) => button.disabled)).to.equal(true);
    });

    it("disables every rendered swatch button and removes them from the tab sequence", async () => {
      const el = await disabledPicker();
      const buttons = swatches(el);
      expect(buttons.length).to.equal(3);
      expect(buttons.every((button) => button.disabled)).to.equal(true);
      // A disabled <button> is not focusable, so the roving stop cannot be reached either.
      buttons[0]!.focus();
      expect(el.shadowRoot!.activeElement === buttons[0]).to.equal(false);
    });

    it("ignores arrow/Home/End navigation while disabled", async () => {
      const el = await disabledPicker();
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      let changes = 0;
      el.addEventListener("lr-change", () => changes++);
      for (const key of ["ArrowRight", "ArrowLeft", "Home", "End"]) {
        base.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true, composed: true })
        );
      }
      await el.updateComplete;
      expect(el.value).to.equal("blue");
      expect(changes).to.equal(0);
    });

    it("makes host click() inert while disabled", async () => {
      const el = await disabledPicker();
      let changes = 0;
      el.addEventListener("lr-change", () => changes++);
      el.click();
      await el.updateComplete;
      expect(changes).to.equal(0);
      expect(el.value).to.equal("blue");
    });

    it("dims the swatches and shows a not-allowed cursor", async () => {
      const el = await disabledPicker();
      const button = swatches(el)[0]!;
      const style = getComputedStyle(button);
      expect(Number(style.opacity) < 1, "swatch must be dimmed").to.equal(true);
      expect(style.cursor).to.equal("not-allowed");
    });

    it("drops the hover lift while disabled", async () => {
      // Rendered result, not stylesheet text: a hover rule that never fires is invisible to a
      // text match. The third (unselected) swatch is used so the aria-checked scale can't mask it.
      const enabled = (await fixture(
        html`<lr-swatch-picker
          value="blue"
          .items=${options()}
        ></lr-swatch-picker>`
      )) as LyraSwatchPicker;
      await enabled.updateComplete;
      const restingTransform = getComputedStyle(
        swatches(enabled)[2]!.querySelector(
          '[part="swatch-fill"]'
        ) as HTMLElement
      ).transform;

      const hoverFillTransform = async (el: LyraSwatchPicker) => {
        const button = swatches(el)[2]!;
        const box = button.getBoundingClientRect();
        await sendMouse({
          type: "move",
          position: [
            Math.round(box.x + box.width / 2),
            Math.round(box.y + box.height / 2),
          ],
        });
        // Real timers (fake ones don't work under wtr): let the scale transition actually start
        // before sampling, with plenty of margin over --lr-transition-fast.
        // wait-reason: real CSS transition must start before the transform is sampled; no event marks it
        await new Promise((resolve) => setTimeout(resolve, 300));
        return getComputedStyle(
          button.querySelector('[part="swatch-fill"]') as HTMLElement
        ).transform;
      };

      try {
        expect(
          await hoverFillTransform(enabled),
          "enabled hover must lift"
        ).to.not.equal(restingTransform);
        await resetMouse();
        const el = await disabledPicker();
        expect(
          await hoverFillTransform(el),
          "disabled hover must not lift"
        ).to.equal(restingTransform);
      } finally {
        await resetMouse();
      }
    });

    it("unset-regression: an enabled picker still selects by keyboard and click", async () => {
      const el = (await fixture(
        html`<lr-swatch-picker
          value="blue"
          .items=${options()}
        ></lr-swatch-picker>`
      )) as LyraSwatchPicker;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      base.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowRight",
          bubbles: true,
          composed: true,
        })
      );
      await el.updateComplete;
      expect(el.value).to.equal("green");
      swatches(el)[2]!.click();
      await el.updateComplete;
      expect(el.value).to.equal("red");
    });

    it("is accessible while disabled", async () => {
      const el = await disabledPicker();
      await expect(el).to.be.accessible();
    });
  });
});

describe('hostile focus ownership', () => {
  it('contains a throwing shadow-root activeElement getter while replacing swatches', async () => {
    const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker></lr-swatch-picker>`);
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
      el.items = [{ value: 'blue', color: 'blue', label: 'Blue' }];
      await el.updateComplete;
      unavailable = false;
      el.items = [{ value: 'green', color: 'green', label: 'Green' }];
      await el.updateComplete;
      expect(el.items.map((item) => item.value)).to.deep.equal(['green']);
    } finally {
      if (prior) Object.defineProperty(root, 'activeElement', prior);
      else delete (root as unknown as { activeElement?: unknown }).activeElement;
    }
  });
});

describe("lr-swatch-picker activation event", () => {
  it("fires lr-activate without lr-change when the already-selected swatch is clicked again", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker .items=${options()} value="green"></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    let changeCount = 0;
    el.addEventListener("lr-change", () => changeCount++);
    setTimeout(() => swatches(el)[1]!.click());
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail).to.deep.equal({ value: "green" });
    expect(el.value).to.equal("green");
    expect(changeCount, "re-activation is not a value change").to.equal(0);
  });

  it("fires lr-activate without lr-change when Home re-activates the already-first selection", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker .items=${options()} value="blue"></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    swatches(el)[0]!.focus();
    const focused = el.shadowRoot!.activeElement as HTMLElement;
    expect(
      focused.dataset["index"],
      "the keyboard case is driven from the genuinely focused swatch"
    ).to.equal("0");
    let changeCount = 0;
    el.addEventListener("lr-change", () => changeCount++);
    setTimeout(() =>
      focused.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Home",
          bubbles: true,
          cancelable: true,
        })
      )
    );
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail).to.deep.equal({ value: "blue" });
    expect(changeCount, "Home on the current selection changes nothing").to.equal(0);
  });

  it("emits lr-change before lr-activate when the pick does move the selection, and bubbles composed and uncancelable", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker .items=${options()} value="blue"></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    const order: string[] = [];
    const flags: Array<Record<string, boolean>> = [];
    el.addEventListener("lr-change", () => order.push("lr-change"));
    const documentListener = (e: Event): void => {
      order.push("lr-activate");
      flags.push({
        bubbles: e.bubbles,
        cancelable: e.cancelable,
        composed: e.composed,
      });
    };
    document.addEventListener("lr-activate", documentListener);
    try {
      swatches(el)[2]!.click();
      await el.updateComplete;
    } finally {
      document.removeEventListener("lr-activate", documentListener);
    }
    expect(el.value).to.equal("red");
    expect(order).to.deep.equal(["lr-change", "lr-activate"]);
    expect(flags).to.deep.equal([
      { bubbles: true, cancelable: false, composed: true },
    ]);
  });

  it("stays silent for a disabled picker and for a programmatic value assignment", async () => {
    const el = (await fixture(
      html`<lr-swatch-picker .items=${options()} value="blue" disabled></lr-swatch-picker>`
    )) as LyraSwatchPicker;
    let activateCount = 0;
    el.addEventListener("lr-activate", () => activateCount++);
    swatches(el)[0]!.click();
    swatches(el)[1]!.click();
    await el.updateComplete;
    expect(activateCount, "a disabled picker activates nothing").to.equal(0);

    el.disabled = false;
    el.value = "red";
    await el.updateComplete;
    expect(el.value, "the assignment still lands").to.equal("red");
    expect(
      activateCount,
      "a host writing `value` is not a user activation"
    ).to.equal(0);
  });
});

it('publishes selected state only while the live value matches a current swatch', async () => {
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker .items=${options()}></lr-swatch-picker>`);
  expect(el.matches(':state(selected)')).to.equal(false);
  el.value = 'blue';
  await el.updateComplete;
  expect(el.matches(':state(selected)')).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[part~="swatch-selected"]').length).to.equal(1);
  el.items = options().filter(item => item.value !== 'blue');
  await el.updateComplete;
  expect(el.matches(':state(selected)')).to.equal(false);
  expect(el.shadowRoot!.querySelectorAll('[part~="swatch-selected"]').length).to.equal(0);
});

it('moves real focus to the roving stop when a focused swatch becomes disabled', async () => {
  const palette = options();
  const el = await fixture<LyraSwatchPicker>(html`
    <lr-swatch-picker .items=${palette}></lr-swatch-picker>
  `);
  await focusByKeyboard(swatches(el)[0]!);
  el.items = [{ ...palette[0]!, disabled: true }, ...palette.slice(1)];
  await el.updateComplete;

  const [before, after] = swatches(el);
  expect(before!.disabled).to.equal(true);
  expect(after!.tabIndex).to.equal(0);
  expect(el.shadowRoot!.activeElement === after).to.equal(true);
});

it('preserves browser-modified and composing arrows on the roving radio', async () => {
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker .items=${options()} value="blue"></lr-swatch-picker>`);
  for (const modifier of [{ altKey: true }, { isComposing: true }]) {
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', ...modifier, cancelable: true, bubbles: true });
    swatches(el)[0]!.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(false);
    expect(el.value).to.equal('blue');
  }
});

it('keeps a visible selection ring on custom icons with zero glow', async () => {
  const choices = options().map(option => ({ ...option, icon: html`<span>★</span>` }));
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker .items=${choices} value="green"
    style="--lr-swatch-picker-selected-blur: 0px; --lr-swatch-picker-selected-color: rgb(132, 41, 70)"></lr-swatch-picker>`);
  const paint = () => swatches(el).map(button => getComputedStyle(button.querySelector('[part="swatch-icon"]')!));
  expect(paint().map(style => style.outlineStyle)).to.deep.equal(['none', 'solid', 'none']);
  expect(paint()[1]!.outlineColor).to.equal('rgb(132, 41, 70)');
  swatches(el)[2]!.click();
  await el.updateComplete;
  expect(paint().map(style => style.outlineStyle)).to.deep.equal(['none', 'none', 'solid']);
});

it('delegates swatch clicks through the container for nested targets while ignoring gaps and disabled swatches', async () => {
  const el = await fixture<LyraSwatchPicker>(html`
    <lr-swatch-picker
      .items=${[
        { value: 'blue', color: '#0969da', label: 'Blue' },
        { value: 'green', color: '#1a7f37', label: 'Green', disabled: true },
        {
          value: 'red',
          color: '#cf222e',
          label: 'Red',
          icon: html`<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"></circle></svg>`,
        },
      ]}
      value="blue"
    ></lr-swatch-picker>
  `);
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const buttons = swatches(el);
  const events: string[] = [];
  el.addEventListener('lr-change', (event) => {
    events.push((event as CustomEvent<{ value: string }>).detail.value);
  });

  // Clicking container gap outside any swatch is a clean no-op.
  base.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect([el.value, events]).to.deep.equal(['blue', []]);

  // Clicking nested fill inside a disabled swatch is ignored.
  buttons[1]!.querySelector<HTMLElement>('[part="swatch-fill"]')!.dispatchEvent(
    new MouseEvent('click', { bubbles: true, composed: true }),
  );
  await el.updateComplete;
  expect([el.value, events]).to.deep.equal(['blue', []]);

  // Clicking nested SVG shape inside an enabled icon swatch selects via container delegation.
  buttons[2]!.querySelector<SVGElement>('circle')!.dispatchEvent(
    new MouseEvent('click', { bubbles: true, composed: true }),
  );
  await el.updateComplete;
  expect([el.value, events]).to.deep.equal(['red', ['red']]);

  // Clicking nested fill span inside an enabled fill swatch selects via container delegation.
  buttons[0]!.querySelector<HTMLElement>('[part="swatch-fill"]')!.click();
  await el.updateComplete;
  expect([el.value, events]).to.deep.equal(['blue', ['red', 'blue']]);

  // Disabled host ignores nested clicks.
  el.disabled = true;
  await el.updateComplete;
  buttons[2]!.querySelector<SVGElement>('circle')!.dispatchEvent(
    new MouseEvent('click', { bubbles: true, composed: true }),
  );
  await el.updateComplete;
  expect([el.value, events]).to.deep.equal(['blue', ['red', 'blue']]);
});
