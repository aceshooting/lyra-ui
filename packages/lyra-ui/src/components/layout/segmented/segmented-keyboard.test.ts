import { sendKeys } from '@web/test-runner-commands';
import { fixture, expect, html } from "@open-wc/testing";
import "../../lr-segmented.js";
import type { LyraSegmented } from "../../lr-segmented.js";
import "../../lr-select.js";
import { focusByKeyboard } from "../../../../test/wtr-focus.js";
import { items, segmentButtons } from '../../../../test/segmented-fixtures.js';

describe("lr-segmented", () => {

  it("ArrowRight from the unselected, first-tabbable state selects the first item", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    buttons[0]!.focus();
    buttons[0]!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal("day");
  });

  it("starts navigation from the actually focused occurrence when nothing is selected", async () => {
    const choices = [
      { value: "first", label: "First" },
      { value: "second", label: "Second" },
      { value: "third", label: "Third" },
    ];
    const el = (await fixture(
      html`<lr-segmented .items=${choices}></lr-segmented>`
    )) as LyraSegmented;
    const second = segmentButtons(el)[1]!;
    second.focus();
    second.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;

    expect(el.value).to.equal("third");
    expect(el.shadowRoot!.activeElement === segmentButtons(el)[2]).to.equal(
      true
    );
  });

  it("uses the keyboard event target ahead of controlled selection state", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const month = segmentButtons(el)[2]!;
    month.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;

    expect(el.value).to.equal("day");
    expect(el.shadowRoot!.activeElement === segmentButtons(el)[0]).to.equal(
      true
    );
  });

  it("selects on ArrowRight (automatic activation) and wraps cyclically at the end", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="month"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    buttons[2]!.focus();
    buttons[2]!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal("day"); // wrapped from the last item back to the first
  });

  it("selects the next/previous item on ArrowDown/ArrowUp, like a native radio group", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const press = (key: string): void => {
      el.shadowRoot!.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
      );
    };
    segmentButtons(el)[1]!.focus();
    press("ArrowDown");
    await el.updateComplete;
    expect(el.value).to.equal("month");
    press("ArrowUp");
    await el.updateComplete;
    expect(el.value).to.equal("week");
  });

  it("skips disabled items during keyboard navigation", async () => {
    const withDisabled = [
      items()[0]!,
      { ...items()[1]!, disabled: true },
      items()[2]!,
    ];
    const el = (await fixture(
      html`<lr-segmented .items=${withDisabled} value="day"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    buttons[0]!.focus();
    buttons[0]!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal("month"); // 'week' is disabled, skipped
  });

  it("selects on ArrowLeft (backward) and wraps cyclically at the start", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    buttons[0]!.focus();
    buttons[0]!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowLeft",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal("month"); // wrapped backward from the first item to the last
  });

  it("ArrowLeft from the unselected, first-tabbable state selects the last item", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    buttons[0]!.focus();
    buttons[0]!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowLeft",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal("month");
  });

  it("ignores a keydown entirely when every item is disabled", async () => {
    const allDisabled = items().map((item) => ({ ...item, disabled: true }));
    const el = (await fixture(
      html`<lr-segmented .items=${allDisabled}></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const event = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    });
    base.dispatchEvent(event);
    await el.updateComplete;
    expect(el.value).to.equal("");
    expect(event.defaultPrevented).to.equal(false);
    expect(buttons.every((button) => button.getAttribute("aria-checked") === "false")).to.equal(
      true
    );
  });

  it("selects the first navigable item on Home, regardless of current selection", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="month"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    buttons[2]!.focus();
    buttons[2]!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Home",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal("day");
    expect(el.shadowRoot!.activeElement === segmentButtons(el)[0]).to.equal(
      true
    );
  });

  it("selects the last navigable item on End, regardless of current selection", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    buttons[0]!.focus();
    buttons[0]!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "End",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal("month");
    expect(el.shadowRoot!.activeElement === segmentButtons(el)[2]).to.equal(
      true
    );
  });

  it("ignores an unrelated key: no selection change and no preventDefault", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    buttons[1]!.focus();
    const event = new KeyboardEvent("keydown", {
      key: "a",
      bubbles: true,
      cancelable: true,
    });
    buttons[1]!.dispatchEvent(event);
    await el.updateComplete;
    expect(el.value).to.equal("week");
    expect(event.defaultPrevented).to.equal(false);
  });

  it('moves to the visually right segment when CSS overrides the authored direction', async () => {
    const el = await fixture<LyraSegmented>(html`
      <lr-segmented dir="rtl" style="direction: ltr" .items=${items()} value="week"></lr-segmented>
    `);
    const [first, middle, last] = segmentButtons(el);
    expect(last!.getBoundingClientRect().left).to.be.greaterThan(middle!.getBoundingClientRect().left);
    await focusByKeyboard(middle!);
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.value).to.equal('month');
    expect(el.shadowRoot!.activeElement === last).to.equal(true);

    el.style.direction = 'rtl';
    el.value = 'week';
    await el.updateComplete;
    expect(first!.getBoundingClientRect().left).to.be.greaterThan(middle!.getBoundingClientRect().left);
    await focusByKeyboard(middle!);
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.value).to.equal('day');
    expect(el.shadowRoot!.activeElement === first).to.equal(true);
  });

  it("swaps Arrow key semantics under dir=\"rtl\": ArrowLeft moves forward, ArrowRight moves backward", async () => {
    const el = (await fixture(
      html`<lr-segmented dir="rtl" .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    buttons[0]!.focus();
    buttons[0]!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowLeft",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value, "ArrowLeft is forward under rtl").to.equal("week");

    const buttonsAfter = segmentButtons(el);
    buttonsAfter[1]!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value, "ArrowRight is backward under rtl").to.equal("day");
  });

  it("falls back to the currently focused segment as keyboard origin when the event target isn't a segment button", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    buttons[1]!.focus();
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    // Dispatched directly on the base wrapper, not the focused button, so composedPath() carries
    // no [part="segment"] element -- keyboardOriginIndex must fall back to the focused element.
    base.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal("month"); // advanced from the focused "week" segment, not from value="day"
  });

  it("selects the first navigable item when a keydown has neither a segment event target nor a focused segment", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    const outside = document.createElement("button");
    document.body.append(outside);
    outside.focus();
    expect(document.activeElement === outside).to.equal(true);
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.equal("day");
    outside.remove();
  });});
