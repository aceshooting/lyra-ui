import { expectOutlineInsideClip } from '../../../../test/focus-outline.js';
import { sendKeys } from '@web/test-runner-commands';
import { twoFrames as nextFrames } from '../../../../test/frames.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import { html as litHtml } from "lit";
import "../../lr-segmented.js";
import type { LyraSegmented, LyraSegmentedItem } from "../../lr-segmented.js";
import "../../lr-select.js";
import type { LyraSelect } from "../../lr-select.js";
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import { setForcedColors } from "../../../../test/wtr-media.js";
import { focusByKeyboard } from "../../../../test/wtr-focus.js";

const items = (): LyraSegmentedItem[] => [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

/** Two animation frames, long enough for the overflow controller's `ResizeObserver` callback to
 *  have landed on top of the synchronous measurement it already does in `hostUpdated()`. */

function segmentButtons(el: LyraSegmented): HTMLButtonElement[] {
  return [
    ...el.shadowRoot!.querySelectorAll('[part="segment"]'),
  ] as HTMLButtonElement[];
}

describe("lr-segmented", () => {
  it("renders role=radiogroup with one role=radio per item, aria-checked on the selected one", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute("role")).to.equal("radiogroup");
    const buttons = segmentButtons(el);
    expect(buttons.map((b) => b.getAttribute("role"))).to.deep.equal([
      "radio",
      "radio",
      "radio",
    ]);
    expect(buttons[1]!.getAttribute("aria-checked")).to.equal("true");
    expect(buttons[0]!.getAttribute("aria-checked")).to.equal("false");
  });

  it("uses roving tabindex -- only the selected item is tabbable", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    expect(buttons.map((b) => b.getAttribute("tabindex"))).to.deep.equal([
      "-1",
      "0",
      "-1",
    ]);
  });

  it('removes all group tab stops when disabled and restores the selected stop when enabled', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented disabled .items=${items()} value="week"></lr-segmented>`);
    expect(segmentButtons(el).map(button => button.tabIndex)).to.deep.equal([-1, -1, -1]);
    el.disabled = false;
    await el.updateComplete;
    expect(segmentButtons(el).map(button => button.tabIndex)).to.deep.equal([-1, 0, -1]);
  });

  it("makes the first item tabbable when no item is selected, so the radiogroup stays keyboard-reachable", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    expect(el.value).to.equal("");
    expect(buttons.map((b) => b.getAttribute("tabindex"))).to.deep.equal([
      "0",
      "-1",
      "-1",
    ]);
  });

  it("falls back to the first non-disabled item when nothing is selected", async () => {
    const withDisabled = [
      { ...items()[0]!, disabled: true },
      items()[1]!,
      items()[2]!,
    ];
    const el = (await fixture(
      html`<lr-segmented .items=${withDisabled}></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    expect(buttons.map((b) => b.getAttribute("tabindex"))).to.deep.equal([
      "-1",
      "0",
      "-1",
    ]);
  });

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

  it("selects on click and emits lr-change", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    setTimeout(() => buttons[2]!.click());
    const ev = await oneEvent(el, "lr-change");
    expect(ev.detail).to.deep.equal({ value: "month" });
    expect(el.value).to.equal("month");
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

  it("disables the whole control: aria-disabled on the group and every segment, no selection or arrow movement", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day" disabled></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const buttons = segmentButtons(el);
    expect(el.disabled).to.be.true;
    expect(base.getAttribute("aria-disabled")).to.equal("true");
    expect(buttons.every((b) => b.getAttribute("aria-disabled") === "true")).to.be.true;

    let changes = 0;
    el.addEventListener("lr-change", () => changes++);
    buttons[2]!.click();
    buttons[0]!.focus();
    buttons[0]!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true })
    );
    await el.updateComplete;
    expect(el.value).to.equal("day");
    expect(changes).to.equal(0);

    el.disabled = false;
    await el.updateComplete;
    expect(base.getAttribute("aria-disabled")).to.equal("false");
    buttons[2]!.click();
    expect(el.value).to.equal("month");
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

  it("does not re-emit lr-change when clicking the already-selected segment", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    let changeCount = 0;
    el.addEventListener("lr-change", () => changeCount++);
    buttons[1]!.click();
    await el.updateComplete;
    expect(el.value).to.equal("week");
    expect(changeCount).to.equal(0);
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
  });

  it("lets a forwarded host aria-label win on the radiogroup while retaining the label prop fallback", async () => {
    const labeled = (await fixture(
      html`<lr-segmented label="View" .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    const base1 = labeled.shadowRoot!.querySelector(
      '[part="base"]'
    ) as HTMLElement;
    expect(base1.getAttribute("aria-label")).to.equal("View");

    const forwarded = (await fixture(
      html`<lr-segmented
        aria-label="Forwarded label"
        .items=${items()}
      ></lr-segmented>`
    )) as LyraSegmented;
    const base2 = forwarded.shadowRoot!.querySelector(
      '[part="base"]'
    ) as HTMLElement;
    expect(base2.getAttribute("aria-label")).to.equal("Forwarded label");

    const hostOverride = (await fixture(
      html`<lr-segmented
        label="View"
        aria-label="Author label"
        .items=${items()}
      ></lr-segmented>`
    )) as LyraSegmented;
    const base3 = hostOverride.shadowRoot!.querySelector(
      '[part="base"]'
    ) as HTMLElement;
    expect(base3.getAttribute("aria-label")).to.equal("Author label");
  });

  it("preserves an explicitly empty host aria-label and restores the label fallback when removed", async () => {
    const el = (await fixture(
      html`<lr-segmented
        label="View choices"
        aria-label=""
        .items=${items()}
      ></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

    expect(base.hasAttribute("aria-label")).to.equal(true);
    expect(base.getAttribute("aria-label")).to.equal("");

    el.setAttribute("aria-label", "Author choices");
    await el.updateComplete;
    expect(base.getAttribute("aria-label")).to.equal("Author choices");

    el.removeAttribute("aria-label");
    await el.updateComplete;
    expect(base.getAttribute("aria-label")).to.equal("View choices");
  });

  it("is accessible", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    await expect(el).to.be.accessible();
  });

  it("is accessible when labeled via the label prop", async () => {
    const el = (await fixture(
      html`<lr-segmented
        label="View"
        .items=${items()}
        value="day"
      ></lr-segmented>`
    )) as LyraSegmented;
    await expect(el).to.be.accessible();
  });

  it("moves focus to the target item when its value contains a double-quote character", async () => {
    const withQuote = [
      { value: "a", label: "A" },
      { value: 'b"c', label: "B" },
      { value: "d", label: "D" },
    ];
    const el = (await fixture(
      html`<lr-segmented .items=${withQuote} value="a"></lr-segmented>`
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
    expect(el.value).to.equal('b"c');
    // Without escaping the value in the attribute-selector lookup, `focusItem()` throws before
    // reaching `.focus()`, so the target button never receives focus even though `value` updated.
    expect(el.shadowRoot!.activeElement === buttons[1]).to.equal(true);
  });

  it("uses first-valid-value-wins so duplicate choices cannot diverge from value events", async () => {
    const duplicateItems = [
      { value: "same", label: "First" },
      { value: "same", label: "Second" },
      { value: "other", label: "Third" },
    ];
    const el = (await fixture(
      html`<lr-segmented .items=${duplicateItems} value="same"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    expect(buttons).to.have.length(2);
    expect(buttons.map((button) => button.textContent?.trim())).to.deep.equal([
      "First",
      "Third",
    ]);
    expect(
      buttons.filter((button) => button.getAttribute("aria-checked") === "true")
    ).to.have.length(1);
    expect(buttons.filter((button) => button.tabIndex === 0)).to.have.length(1);
  });

  it("uses a bounded immutable realm-neutral schema snapshot and isolates hostile records", async () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const foreignArray = new frame.contentWindow!.Array();
    const hostile = {};
    Object.defineProperty(hostile, "value", {
      get(): never {
        throw new Error("hostile value");
      },
    });
    const source = { value: "safe", label: "Safe" };
    foreignArray.push(hostile, { value: "", label: "Empty identity" }, source, {
      value: "later",
      label: "Later",
      disabled: false,
    });
    const el = (await fixture(
      html`<lr-segmented .items=${foreignArray}></lr-segmented>`
    )) as LyraSegmented;
    frame.remove();

    source.label = "Caller mutation";
    expect(
      segmentButtons(el).map((button) => button.dataset["value"])
    ).to.deep.equal(["safe", "later"]);
    expect(el.items[0]!.label).to.equal("Safe");
    expect(Object.isFrozen(el.items)).to.be.true;
    expect(Object.isFrozen(el.items[0])).to.be.true;

    el.items = Array.from({ length: 260 }, (_, index) => ({
      value: `value-${index}`,
      label: `Value ${index}`,
    }));
    await el.updateComplete;
    expect(el.items).to.have.length(256);
    expect(segmentButtons(el)).to.have.length(256);
  });

  it("treats a revoked Proxy assigned to items as empty instead of throwing (Array.isArray itself throws)", async () => {
    const { proxy, revoke } = Proxy.revocable([{ value: "a", label: "A" }], {});
    revoke();
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    el.items = proxy as unknown as readonly { value: string; label: string }[];
    await el.updateComplete;
    expect(el.items).to.deep.equal([]);
    expect(segmentButtons(el)).to.have.length(0);
  });

  it("treats a source whose .length getter throws as empty instead of throwing", async () => {
    const hostileLength = new Proxy([{ value: "a", label: "A" }], {
      get(target, prop, receiver) {
        if (prop === "length") throw new Error("hostile length");
        return Reflect.get(target, prop, receiver);
      },
    });
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    el.items = hostileLength as unknown as readonly {
      value: string;
      label: string;
    }[];
    await el.updateComplete;
    expect(el.items).to.deep.equal([]);
    expect(segmentButtons(el)).to.have.length(0);
  });

  it("treats a wholly non-array items value as empty instead of throwing", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    el.items = { value: "day", label: "Day" } as unknown as readonly {
      value: string;
      label: string;
    }[];
    await el.updateComplete;
    expect(el.items).to.deep.equal([]);
    expect(segmentButtons(el)).to.have.length(0);
  });

  it("skips null/undefined/primitive entries within an otherwise valid items array", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    el.items = [
      null,
      undefined,
      "not-an-object",
      42,
      { value: "kept", label: "Kept" },
    ] as unknown as readonly { value: string; label: string }[];
    await el.updateComplete;
    expect(el.items).to.deep.equal([{ value: "kept", label: "Kept" }]);
    expect(segmentButtons(el)).to.have.length(1);
  });

  it("reconciles and rehomes focus when the selected item is disabled in place", async () => {
    const mutableItems = items();
    const el = (await fixture(
      html`<lr-segmented .items=${mutableItems} value="week"></lr-segmented>`
    )) as LyraSegmented;
    let buttons = segmentButtons(el);
    buttons[1]!.focus();

    mutableItems[1]!.disabled = true;
    el.items = [...mutableItems];
    await el.updateComplete;
    buttons = segmentButtons(el);

    expect(buttons[1]!.getAttribute("aria-checked")).to.equal("false");
    expect(buttons[1]!.tabIndex).to.equal(-1);
    expect(buttons.filter((button) => button.tabIndex === 0)).to.have.length(1);
    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset["index"]
    ).to.equal("0");
  });
});

describe("item icon", () => {
  it("renders no [part=segment-icon] when items have no icon", async () => {
    const items = [
      { value: "a", label: "A" },
      { value: "b", label: "B" },
    ];
    const el = (await fixture(
      html`<lr-segmented .items=${items} value="a"></lr-segmented>`
    )) as LyraSegmented;
    expect(
      el.shadowRoot!.querySelectorAll('[part="segment-icon"]').length
    ).to.equal(0);
  });

  it("renders item.icon before the label when set", async () => {
    const items = [
      { value: "a", label: "A", icon: litHtml`<span class="dot"></span>` },
      { value: "b", label: "B" },
    ];
    const el = (await fixture(
      html`<lr-segmented .items=${items} value="a"></lr-segmented>`
    )) as LyraSegmented;
    const button = el.shadowRoot!.querySelector('[part="segment"]')!;
    const icon = button.querySelector('[part="segment-icon"]');
    expect(icon != null).to.equal(true);
    expect(icon!.querySelector(".dot")).to.exist;
    const children = Array.from(button.children);
    const labelIndex = children.findIndex(
      (c) => c.getAttribute("part") === "segment-label"
    );
    expect(children.indexOf(icon as Element)).to.be.lessThan(labelIndex);
  });

  it("keeps interactive item icons decorative and unfocusable inside their radio", async () => {
    const root = await fixture(html`
      <div>
        <button id="outside" type="button">Outside</button>
        <lr-segmented></lr-segmented>
      </div>
    `);
    const outside = root.querySelector<HTMLButtonElement>("#outside")!;
    const el = root.querySelector<LyraSegmented>("lr-segmented")!;
    el.items = [
      {
        value: "day",
        label: "Day",
        icon: litHtml`<button id="nested-segment-icon" type="button">Nested action</button>`,
      },
      { value: "week", label: "Week" },
    ];
    el.value = "day";
    el.label = "View choices";
    await el.updateComplete;

    const icon = el.shadowRoot!.querySelector<HTMLElement>(
      '[part="segment-icon"]'
    );
    const nested = el.shadowRoot!.querySelector<HTMLElement>(
      "#nested-segment-icon"
    )!;
    outside.focus();
    nested.focus();

    expect(icon?.inert ?? false).to.equal(true);
    expect(root.ownerDocument.activeElement?.id).to.equal("outside");
    expect(el.shadowRoot!.activeElement?.id ?? null).to.not.equal(
      "nested-segment-icon"
    );
    await expect(el).to.be.accessible();
  });

  it("repaints a non-disabled, non-checked segment on :hover and lets a consumer ::part(segment):hover override win", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-segmented id="plain" .items=${items()} value="week"></lr-segmented>
        <lr-segmented id="themed" .items=${items()} value="week"></lr-segmented>
      </div>
    `);
    const plain = wrapper.querySelector<LyraSegmented>('#plain')!;
    const themed = wrapper.querySelector<LyraSegmented>('#themed')!;
    await Promise.all([plain.updateComplete, themed.updateComplete]);
    const unchecked = (el: LyraSegmented): HTMLElement =>
      el.shadowRoot!.querySelector<HTMLElement>('[part="segment"][aria-checked="false"]:not([aria-disabled="true"])')!;
    try {
      const segment = unchecked(plain);
      const rest = getComputedStyle(segment).color;
      await hoverUntilMatched(segment, 'segment never matched :hover');
      await waitUntil(
        () => getComputedStyle(segment).color !== rest,
        'segment did not repaint on :hover'
      );

      const sheet = new CSSStyleSheet();
      sheet.replaceSync('lr-segmented#themed::part(segment):hover { background-color: rgb(7, 8, 9); }');
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      try {
        const overridden = unchecked(themed);
        await hoverUntilMatched(overridden, 'themed segment never matched :hover');
        await waitUntil(
          () => getComputedStyle(overridden).backgroundColor === 'rgb(7, 8, 9)',
          'a consumer ::part(segment):hover override must win without !important'
        );
      } finally {
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter((adopted) => adopted !== sheet);
      }
    } finally {
      await resetMouse();
    }
  });

  it("adds a themeable edge fade to the scroll container once it actually overflows", async () => {
    // Reads the real computed mask off the rendered [part="base"] instead of substring-matching
    // the exported stylesheet source, which would still pass even if the selector never actually
    // matched.
    const el = (await fixture(
      html`<lr-segmented
        style="max-inline-size: 80px"
        .items=${items()}
        value="week"
      ></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    await nextFrames();
    expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
    expect(getComputedStyle(base).maskImage).to.contain("linear-gradient");
  });

  it("leaves a track that fits completely unmasked", async () => {
    // The regression this guards: the fade used to be painted unconditionally, so at the 2rem
    // per-edge default a short row was narrower than its own two fades and every label rendered
    // half-transparent -- the control read as permanently disabled.
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    await nextFrames();
    expect(base.scrollWidth - base.clientWidth).to.be.at.most(1);
    expect(getComputedStyle(base).maskImage).to.equal("none");
  });

  it("flips the edge fade on once a segment's own content grows, without any host update or [part=\"base\"] resize/scroll", async () => {
    // The gap this guards: ScrollOverflowController's plain ResizeObserver only watches
    // [part="base"]'s own border box. A segment's content (a long localized label swapped in, a
    // web font finishing its swap, an icon loading) can grow scrollWidth without base's own box
    // changing at all. Two platform confounds would otherwise mask the gap in a real browser
    // rather than exercise it, so this fixture neutralizes both: (1) `scrollbar-width: none`
    // removes the classic scrollbar's own reserved block-axis space, so the fits -> overflows
    // transition itself cannot change base's clientHeight and spuriously re-trigger the existing
    // plain ResizeObserver for an unrelated reason; (2) leaving `scrollLeft` untouched at its
    // default `0` avoids Chromium re-firing a genuine native `scroll` event whenever an
    // overflowing track's `scrollWidth` changes while scrolled away from position `0` -- itself
    // a real, useful side effect of this fix's new scroll listener, but not the one this test
    // targets. Growing the segment via an explicit flex-basis (rather than appending text, which
    // the default `flex-shrink: 1`/`min-inline-size: 0` on [part="segment"] can simply shrink
    // back down to fit) gives a deterministic box growth -- mirrors
    // `<lr-timeline-item style="flex: 0 0 200px">` in timeline.test.ts. Setting it directly on
    // the rendered segment (bypassing the `items` property, so no Lit re-render/hostUpdated() run
    // happens either) isolates the ResizeObserver path from the synchronous hostUpdated()
    // measurement.
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.style.scrollbarWidth = "none";
    await nextFrames();
    expect(
      base.scrollWidth - base.clientWidth,
      "sanity check: the row must fit before the content grows"
    ).to.be.at.most(1);
    expect(base.hasAttribute("data-scroll-overflow")).to.be.false;

    // Pin base's own border box to its current (naturally-fitting) size -- a real fixed-width
    // panel, so the row genuinely cannot grow its own box in response to the content change below.
    base.style.inlineSize = `${base.getBoundingClientRect().width}px`;
    const clientWidthBefore = base.clientWidth;
    const clientHeightBefore = base.clientHeight;

    const lastSegment = segmentButtons(el).at(-1)!;
    lastSegment.style.flex = "0 0 400px";
    await nextFrames();

    expect(
      base.clientWidth,
      "sanity check: base's own inline border box must not have changed"
    ).to.equal(clientWidthBefore);
    expect(
      base.clientHeight,
      "sanity check: base's own block border box must not have changed either"
    ).to.equal(clientHeightBefore);
    expect(base.scrollLeft, "sanity check: never programmatically scrolled").to.equal(0);
    expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
    expect(base.hasAttribute("data-scroll-overflow")).to.be.true;
    expect(getComputedStyle(base).maskImage).to.contain("linear-gradient");
  });

  it('updates the edge fade when only the segment padding changes', async () => {
    const el = await fixture<LyraSegmented>(html`
      <lr-segmented .items=${items()} value="week"
        style="--lr-segmented-segment-padding: 4px 8px"></lr-segmented>
    `);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    base.style.scrollbarWidth = 'none';
    for (const segment of segmentButtons(el)) segment.style.flex = 'none';
    base.style.inlineSize = `${base.getBoundingClientRect().width}px`;
    await nextFrames();
    const width = base.clientWidth;
    expect(base.scrollWidth - width).to.be.at.most(1);
    expect(getComputedStyle(base).maskImage).to.equal('none');

    el.style.setProperty('--lr-segmented-segment-padding', '4px 26px');
    expect(base.clientWidth).to.equal(width);
    expect(base.scrollWidth).to.be.greaterThan(width);
    await waitUntil(() => getComputedStyle(base).maskImage.includes('linear-gradient'));

    el.style.setProperty('--lr-segmented-segment-padding', '4px 8px');
    expect(base.clientWidth).to.equal(width);
    expect(base.scrollWidth - width).to.be.at.most(1);
    await waitUntil(() => getComputedStyle(base).maskImage === 'none');
  });

  it("fades only the reachable logical edge, RTL-aware, instead of dimming an edge already fully in view", async () => {
    for (const direction of ["ltr", "rtl"] as const) {
      const el = (await fixture(
        html`<lr-segmented
          dir=${direction}
          style="max-inline-size: 80px"
          .items=${items()}
          value="week"
        ></lr-segmented>`
      )) as LyraSegmented;
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      await nextFrames();
      expect(base.scrollWidth, `${direction} sanity: must overflow`).to.be.greaterThan(
        base.clientWidth
      );
      expect(
        base.hasAttribute("data-scroll-start"),
        `${direction} initial start`
      ).to.be.false;
      expect(
        base.hasAttribute("data-scroll-end"),
        `${direction} initial end`
      ).to.be.true;

      const maximum = base.scrollWidth - base.clientWidth;
      base.scrollLeft = direction === "rtl" ? -maximum : maximum;
      base.dispatchEvent(new Event("scroll"));
      expect(
        base.hasAttribute("data-scroll-start"),
        `${direction} final start`
      ).to.be.true;
      expect(
        base.hasAttribute("data-scroll-end"),
        `${direction} final end`
      ).to.be.false;
    }
  });

  it("actually renders no mask under forced colors, in both LTR and RTL, while only one logical edge is reachable", async () => {
    // Stylesheet-text substring checks (the test above) cannot catch a specificity regression: the
    // one-sided mask rules above use three/four attribute selectors (higher specificity than the
    // forced-colors override's two), so without the :where()-wrapping that keeps their specificity
    // pinned to the plain [data-scroll-overflow] selector, the gradient mask would keep winning the
    // cascade even under forced-colors. Assert the real computed style, not the source text.
    try {
      await setForcedColors("active");
      for (const direction of ["ltr", "rtl"] as const) {
        const el = (await fixture(
          html`<lr-segmented
            dir=${direction}
            style="max-inline-size: 80px"
            .items=${items()}
            value="week"
          ></lr-segmented>`
        )) as LyraSegmented;
        const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
        await nextFrames();
        expect(base.hasAttribute("data-scroll-overflow"), `${direction} sanity: overflowing`).to.be
          .true;
        // Only one logical edge is reachable at the initial (unscrolled) position -- exactly the
        // state whose one-sided selector has the higher specificity that must still lose to
        // forced-colors.
        expect(base.hasAttribute("data-scroll-end"), `${direction} sanity: one-sided state`).to.be
          .true;
        expect(getComputedStyle(base).maskImage, `${direction} forced-colors mask`).to.equal("none");
      }
    } finally {
      await setForcedColors("none");
    }
  });

  it("keeps the edge fade opaque when a consumer themes the shadow color translucent", async () => {
    // The regression this guards: the mask's opaque stops used to be var(--lr-color-shadow), a
    // documented consumer theming input whose job is coloring shadows. A mask reads alpha only,
    // so setting it to something translucent -- entirely reasonable for a shadow color -- dropped
    // the mask alpha across the WHOLE control rather than just its edges, rendering it uniformly
    // washed out with nothing pointing back at the shadow token as the cause.
    const el = (await fixture(
      html`<lr-segmented data-lr-theme-scope
        style="max-inline-size: 80px; --lr-theme-color-shadow: rgb(0 0 0 / 0.25)"
        .items=${items()}
        value="week"
      ></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    await nextFrames();
    const mask = getComputedStyle(base).maskImage;
    expect(mask).to.contain("linear-gradient");
    // The transparent stops resolve to rgba(0, 0, 0, 0); a leaked 0.25 would be the themed
    // shadow alpha reaching the opaque stops.
    expect(mask).to.not.contain("0.25");
  });
});

describe("narrow allocation", () => {
  it("keeps a long button row horizontally scrollable inside a 320px container", async () => {
    // `parentNode` is an open-wc fixture option -- the fixture wrapper appends it under
    // `document.body` itself and the global afterEach fixtureCleanup removes it, so this
    // test must not append/remove it manually (that would double-remove the node).
    const container = document.createElement("div");
    container.style.inlineSize = "320px";
    const el = (await fixture(
      html`<lr-segmented
        .items=${[
          { value: "all", label: "Alle Elemente" },
          { value: "active", label: "Aktive Elemente" },
          { value: "pending", label: "Ausstehende Elemente" },
          { value: "archived", label: "Archivierte Elemente" },
          { value: "deleted", label: "Gelöschte Elemente" },
        ]}
        value="active"
      ></lr-segmented>`,
      { parentNode: container }
    )) as LyraSegmented;
    await el.updateComplete;

    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).flexWrap).to.equal("nowrap");
    expect(getComputedStyle(base).overflowX).to.equal("auto");
    // The host's own box must not overflow the 320px allocation; the row itself
    // owns horizontal scrolling for long translated labels.
    expect((el as HTMLElement).getBoundingClientRect().width).to.be.at.most(
      320
    );
  });
});

it("exposes component-scoped track gap, radius, and padding hooks", async () => {
  const el = (await fixture(html`
    <lr-segmented
      style="
        --lr-segmented-track-gap: 7px;
        --lr-segmented-track-radius: 13px;
        --lr-segmented-track-padding: 5px;
      "
      .items=${items()}
    ></lr-segmented>
  `)) as LyraSegmented;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const computed = getComputedStyle(base);
  expect(computed.gap).to.equal("7px");
  expect(computed.borderRadius).to.equal("13px");
  expect(computed.padding).to.equal("5px");
});

it("exposes --lr-segmented-segment-radius, defaulting to the pre-existing calc()", async () => {
  const el = (await fixture(html`
    <lr-segmented .items=${items()}></lr-segmented>
  `)) as LyraSegmented;
  const segment = el.shadowRoot!.querySelector('[part="segment"]') as HTMLElement;
  expect(getComputedStyle(segment).borderRadius).to.equal("5.6px");
});

it("lets a consumer retune the segment corner radius with no ::part(segment) rule", async () => {
  const el = (await fixture(html`
    <lr-segmented
      style="--lr-segmented-segment-radius: 9px"
      .items=${items()}
    ></lr-segmented>
  `)) as LyraSegmented;
  const segment = el.shadowRoot!.querySelector('[part="segment"]') as HTMLElement;
  expect(getComputedStyle(segment).borderRadius).to.equal("9px");
});

describe("segment hover specificity", () => {
  it("keeps the internal hover rule :where()-wrapped so a ::part(segment):hover override wins without !important", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <style>
          lr-segmented::part(segment):hover { color: rgb(7, 8, 9); }
        </style>
        <lr-segmented data-lr-theme-scope
          style="--lr-transition-fast: 0ms"
          .items=${items()}
          value="week"
        ></lr-segmented>
      </div>
    `);
    const el = wrapper.querySelector("lr-segmented") as LyraSegmented;
    const target = segmentButtons(el)[0]!;
    try {
      // hoverUntilMatched() re-reads the rect and re-dispatches until :hover really matches. A
      // single move aimed at a rect measured earlier only proves the command was synthesized, not
      // that the browser processed the pointer event or that the segment is still under that point.
      await hoverUntilMatched(target, "segment never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(target).color === "rgb(7, 8, 9)",
        "consumer segment hover color did not win"
      );
      expect(getComputedStyle(target).color).to.equal("rgb(7, 8, 9)");
    } finally {
      await resetMouse();
    }
  });
});

describe("selected-state cssprops", () => {
  const overrides =
    "--lr-segmented-selected-bg: rgb(0, 51, 102);" +
    "--lr-segmented-selected-color: rgb(255, 255, 255);" +
    "--lr-segmented-selected-font-weight: 900;" +
    "--lr-segmented-selected-shadow: none;";

  async function themed(style: string): Promise<LyraSegmented> {
    const wrapper = (await fixture(
      html`<div style=${style}>
        <lr-segmented .items=${items()} value="week"></lr-segmented>
      </div>`
    )) as HTMLElement;
    const el = wrapper.querySelector("lr-segmented") as LyraSegmented;
    await el.updateComplete;
    return el;
  }

  it("recolors only the checked segment, from an ancestor (not a :host-declared prop)", async () => {
    const el = await themed(overrides);
    const [unchecked, checked] = segmentButtons(el);
    const checkedStyle = getComputedStyle(checked!);
    expect(checked!.getAttribute("aria-checked")).to.equal("true");
    expect(checkedStyle.backgroundColor).to.equal("rgb(0, 51, 102)");
    expect(checkedStyle.color).to.equal("rgb(255, 255, 255)");
    expect(checkedStyle.fontWeight).to.equal("900");
    expect(checkedStyle.boxShadow).to.equal("none");

    // Every unchecked segment keeps the quiet resting treatment: transparent, quiet text, no
    // bolding, no shadow -- the props are scoped to [aria-checked='true'] only.
    const uncheckedStyle = getComputedStyle(unchecked!);
    expect(uncheckedStyle.backgroundColor).to.equal("rgba(0, 0, 0, 0)");
    expect(uncheckedStyle.color).to.equal(
      resolvedInShadow(el, "color: var(--lr-color-text-quiet)", "color")
    );
    expect(uncheckedStyle.fontWeight).to.not.equal("900");
    expect(uncheckedStyle.boxShadow).to.equal("none");
  });

  it("leaves the hover treatment of an UNCHECKED segment untouched -- the coupling the props exist to break", async () => {
    const el = await themed(overrides);
    const unchecked = segmentButtons(el)[0]!;
    const expected = resolvedInShadow(el, "color: var(--lr-color-text)", "color");
    try {
      await hoverUntilMatched(unchecked, "segment never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(unchecked).color === expected,
        "selected-state tokens leaked into the unchecked hover treatment"
      );
      expect(getComputedStyle(unchecked).color).to.equal(expected);
    } finally {
      await resetMouse();
    }
  });

  it("recolors the hover treatment on its own, without touching the checked segment", async () => {
    const el = await themed("--lr-segmented-hover-color: rgb(7, 8, 9);");
    const unchecked = segmentButtons(el)[0]!;
    const checked = segmentButtons(el)[1]!;
    try {
      await hoverUntilMatched(unchecked, "segment never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(unchecked).color === "rgb(7, 8, 9)",
        "segmented hover token did not reach the rendered unchecked segment"
      );
      expect(getComputedStyle(unchecked).color).to.equal("rgb(7, 8, 9)");
      expect(getComputedStyle(checked).color).to.equal(
        resolvedInShadow(el, "color: var(--lr-color-surface)", "color")
      );
      expect(getComputedStyle(checked).backgroundColor).to.equal(
        resolvedInShadow(
          el,
          "background: var(--lr-color-text)",
          "background-color"
        )
      );
    } finally {
      await resetMouse();
    }
  });

  it("renders the inverted checked pill when every prop is unset", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const checked = getComputedStyle(segmentButtons(el)[1]!);
    expect(checked.backgroundColor).to.equal(
      resolvedInShadow(
        el,
        "background: var(--lr-color-text)",
        "background-color"
      )
    );
    expect(checked.color).to.equal(
      resolvedInShadow(el, "color: var(--lr-color-surface)", "color")
    );
    expect(checked.fontWeight).to.equal(
      resolvedInShadow(
        el,
        "font-weight: var(--lr-font-weight-semibold)",
        "font-weight"
      )
    );
    // The selected thumb is resting chrome riding inside its own track, not a floating panel, so
    // it sits at the lowest step of the elevation scale rather than the mid one every site used to
    // share.
    expect(checked.boxShadow).to.equal(
      resolvedInShadow(el, "box-shadow: var(--lr-shadow-xs)", "box-shadow")
    );
  });

  it("is accessible with the selected-state props themed", async () => {
    const el = await themed(overrides);
    await expect(el).to.be.accessible();
  });
});

describe("active-state cssprops", () => {
  async function themed(style = ""): Promise<LyraSegmented> {
    // --lr-transition-fast is zeroed: a segment eases background-color and color, and every test
    // below reads "the background stayed transparent" straight after the pointer lands. Mid
    // transition that read still returns the RESTING value, so a hook that HAD leaked into the
    // hover fill would pass unnoticed.
    const scoped = `--lr-transition-fast: 0ms;${style}`;
    const wrapper = (await fixture(
      html`<div data-lr-theme-scope style=${scoped}>
        <lr-segmented .items=${items()} value="week"></lr-segmented>
      </div>`
    )) as HTMLElement;
    const el = wrapper.querySelector("lr-segmented") as LyraSegmented;
    await el.updateComplete;
    return el;
  }

  it("keeps the pre-hook active treatment when its props are unset", async () => {
    const el = await themed();
    const target = segmentButtons(el)[0]!;
    const expectedBackground = resolvedInShadow(
      el,
      "background: color-mix(in oklab, transparent, var(--lr-color-mix-partner) var(--lr-color-mix-active))",
      "background-color"
    );
    const expectedColor = resolvedInShadow(
      el,
      "color: var(--lr-segmented-hover-color, var(--lr-color-text))",
      "color"
    );

    try {
      await hoverUntilMatched(target, "segment never received the pointer hover state");
      // The colour poll comes FIRST: it is the proof that the hover treatment has actually
      // rendered, which is what makes the transparent-background assertion below a real one rather
      // than a read taken before the browser applied anything.
      await waitUntil(
        () => getComputedStyle(target).color === expectedColor,
        "hover text colour never rendered"
      );
      expect(getComputedStyle(target).backgroundColor).to.equal(
        "rgba(0, 0, 0, 0)"
      );
      expect(getComputedStyle(target).color).to.equal(expectedColor);

      await sendMouse({ type: "down" });
      await waitUntil(() => getComputedStyle(target).backgroundColor === expectedBackground, 'target background color never reached expectedBackground');
      expect(getComputedStyle(target).color).to.equal(expectedColor);
    } finally {
      await resetMouse();
    }
  });

  it("inherits active paint from an ancestor without recoloring hover or the checked segment", async () => {
    const el = await themed(
      "--lr-segmented-active-bg: rgb(12, 34, 56);" +
        "--lr-segmented-active-color: rgb(78, 90, 123);"
    );
    const [target, checked] = segmentButtons(el);
    const expectedHoverColor = resolvedInShadow(
      el,
      "color: var(--lr-segmented-hover-color, var(--lr-color-text))",
      "color"
    );
    const expectedCheckedBackground = resolvedInShadow(
      el,
      "background: var(--lr-color-text)",
      "background-color"
    );
    const expectedCheckedColor = resolvedInShadow(
      el,
      "color: var(--lr-color-surface)",
      "color"
    );

    try {
      await hoverUntilMatched(target!, "segment never received the pointer hover state");
      // Poll the hover colour before reading the fill, for the same reason as above: the rendered
      // hover treatment is what proves the pointer's effect landed.
      await waitUntil(
        () => getComputedStyle(target!).color === expectedHoverColor,
        "hover text colour never rendered"
      );
      expect(getComputedStyle(target!).backgroundColor).to.equal(
        "rgba(0, 0, 0, 0)"
      );
      expect(getComputedStyle(target!).color).to.equal(expectedHoverColor);

      await sendMouse({ type: "down" });
      await waitUntil(() => getComputedStyle(target!).backgroundColor === "rgb(12, 34, 56)", 'target background color never reached "rgb(12, 34, 56)"');
      await waitUntil(
        () => getComputedStyle(target!).color === "rgb(78, 90, 123)",
        'target text colour never reached "rgb(78, 90, 123)"'
      );
      expect(getComputedStyle(target!).color).to.equal("rgb(78, 90, 123)");
      expect(getComputedStyle(checked!).backgroundColor).to.equal(
        expectedCheckedBackground
      );
      expect(getComputedStyle(checked!).color).to.equal(expectedCheckedColor);
    } finally {
      await resetMouse();
    }
  });
});

describe("--lr-segmented-hover-bg / --lr-segmented-hover-shadow", () => {
  it("keeps the resting transparent background and absent shadow on hover when unset (regression)", async () => {
    const el = (await fixture(
      html`<lr-segmented data-lr-theme-scope style="--lr-transition-fast: 0ms" .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    const unchecked = segmentButtons(el)[0]!;
    const expectedHoverColor = resolvedInShadow(el, "color: var(--lr-color-text)", "color");
    try {
      await hoverUntilMatched(unchecked, "segment never received the pointer hover state");
      // color IS already known to change on hover (--lr-segmented-hover-color's existing default);
      // waiting for it confirms the pointer hover actually registered before asserting that
      // background/box-shadow, which this change adds hooks for, stayed exactly as they rested.
      await waitUntil(
        () => getComputedStyle(unchecked).color === expectedHoverColor,
        "segment never reported :hover"
      );
      expect(getComputedStyle(unchecked).backgroundColor).to.equal("rgba(0, 0, 0, 0)");
      expect(getComputedStyle(unchecked).boxShadow).to.equal("none");
    } finally {
      await resetMouse();
    }
  });

  it("overrides the hover background and shadow through the new hooks", async () => {
    const el = (await fixture(
      html`<lr-segmented data-lr-theme-scope
        style="
          --lr-transition-fast: 0ms;
          --lr-segmented-hover-bg: rgb(1, 2, 3);
          --lr-segmented-hover-shadow: 0 2px 4px rgba(0, 0, 0, 0.5);
        "
        .items=${items()}
      ></lr-segmented>`
    )) as LyraSegmented;
    const unchecked = segmentButtons(el)[0]!;
    const probe = document.createElement("span");
    probe.style.boxShadow = "0 2px 4px rgba(0, 0, 0, 0.5)";
    document.body.appendChild(probe);
    const expectedShadow = getComputedStyle(probe).boxShadow;
    document.body.removeChild(probe);
    try {
      await hoverUntilMatched(unchecked, "segment never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(unchecked).backgroundColor === "rgb(1, 2, 3)",
        "segmented hover-bg override never rendered"
      );
      expect(getComputedStyle(unchecked).backgroundColor).to.equal("rgb(1, 2, 3)");
      expect(getComputedStyle(unchecked).boxShadow).to.equal(expectedShadow);
    } finally {
      await resetMouse();
    }
  });
});

describe("segment hover/active paint transition", () => {
  it("declares a non-zero transition on background-color and color so the paint eases like lr-button", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    const segment = segmentButtons(el)[0]!;
    const computed = getComputedStyle(segment);
    expect(computed.transitionDuration).to.not.equal("0s");
    expect(computed.transitionProperty).to.include("background-color");
    expect(computed.transitionProperty).to.include("color");
  });

  it("leaves the resting background and color unchanged (unset-regression)", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    const segment = segmentButtons(el)[0]!;
    const computed = getComputedStyle(segment);
    expect(computed.backgroundColor).to.equal("rgba(0, 0, 0, 0)");
    expect(computed.color).to.equal(
      resolvedInShadow(el, "color: var(--lr-color-text-quiet)", "color")
    );
  });
});

describe("--lr-segmented-track-bg / --lr-segmented-track-border-color", () => {
  it("renders no background and the shared border token on the track when unset (regression)", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).backgroundColor).to.equal("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(base).borderColor).to.equal(
      resolvedInShadow(el, "border-color: var(--lr-color-border)", "border-color")
    );
  });

  it("themes the track background and border color through the new hooks", async () => {
    const el = (await fixture(
      html`<lr-segmented
        style="--lr-segmented-track-bg: rgb(4, 5, 6); --lr-segmented-track-border-color: rgb(7, 8, 9)"
        .items=${items()}
      ></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).backgroundColor).to.equal("rgb(4, 5, 6)");
    expect(getComputedStyle(base).borderColor).to.equal("rgb(7, 8, 9)");
  });

  it("inherits the track hooks from an ancestor", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="--lr-segmented-track-bg: rgb(10, 11, 12); --lr-segmented-track-border-color: rgb(13, 14, 15)">
        <lr-segmented .items=${items()}></lr-segmented>
      </div>
    `);
    const el = wrapper.querySelector("lr-segmented") as LyraSegmented;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).backgroundColor).to.equal("rgb(10, 11, 12)");
    expect(getComputedStyle(base).borderColor).to.equal("rgb(13, 14, 15)");
  });
});

describe("track height", () => {
  const sizes = ["2xs", "xs", "s", "m", "l", "xl"] as const;

  async function track(size: string, style = ""): Promise<HTMLElement> {
    const wrapper = (await fixture(
      html`<div style=${style}>
        <lr-segmented
          size=${size}
          .items=${items()}
          value="week"
        ></lr-segmented>
      </div>`
    )) as HTMLElement;
    const el = wrapper.querySelector("lr-segmented") as LyraSegmented;
    await el.updateComplete;
    return el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  }

  it("pins the track to an exact height at every size tier", async () => {
    for (const size of sizes) {
      const base = await track(size, "--lr-segmented-track-height: 40px;");
      expect(getComputedStyle(base).minBlockSize, size).to.equal("40px");
      expect(base.getBoundingClientRect().height, size).to.be.closeTo(40, 0.5);
    }
  });

  it("keeps each tier's own min-height floor when the exact-height hatch is unset", async () => {
    // The hatch must stay *genuinely undeclared* -- a `:host { --lr-segmented-track-height: auto }`
    // declaration would be a valid value that always wins, making the per-tier
    // --lr-segmented-track-min-height fallback dead code (the trap lr-select fell into).
    // The shared ladder's own heights (internal/sizes.styles.ts), not a scale of this component's
    // own -- the 2xs track floor is the ladder's 1.25rem. The segments themselves keep their
    // separate 24px WCAG 2.5.8 floor, so the rendered track is still a
    // conformant row of targets; see the target-size test below.
    const floors = new Map([
      ["2xs", "20px"],
      ["xs", "24px"],
      ["s", "32px"],
      ["m", "36px"],
      ["l", "40px"],
      ["xl", "56px"],
    ]);
    for (const size of sizes) {
      const base = await track(size);
      expect(getComputedStyle(base).minBlockSize, size).to.equal(
        floors.get(size)
      );
    }
  });

  it("inherits a min-height override while the exact height is unset and lets the host win", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="--lr-segmented-track-min-height: 44px">
        <lr-segmented size="s" .items=${items()}></lr-segmented>
      </div>
    `);
    const el = wrapper.querySelector("lr-segmented") as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).minBlockSize).to.equal("44px");

    el.style.setProperty("--lr-segmented-track-min-height", "46px");
    expect(getComputedStyle(base).minBlockSize).to.equal("46px");
  });
});

describe("size", () => {
  async function sizedTrack(size: string): Promise<HTMLElement> {
    const el = (await fixture(
      html`<lr-segmented
        size=${size}
        .items=${items()}
        value="week"
      ></lr-segmented>`
    )) as LyraSegmented;
    await el.updateComplete;
    return el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  }

  it('defaults to size="m", matching lr-input/lr-select/lr-combobox\'s shared 36px default-tier floor', async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    expect(el.size).to.equal("m");
    expect(el.getAttribute("size")).to.equal("m");
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).minBlockSize).to.equal("36px");
  });

  it('matches <lr-select size="s">\'s control height at size="s"', async () => {
    const segmented = (await fixture(
      html`<lr-segmented size="s" .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    const select = (await fixture(
      html`<lr-select size="s"></lr-select>`
    )) as LyraSelect;
    const segmentedBase = segmented.shadowRoot!.querySelector(
      '[part="base"]'
    ) as HTMLElement;
    const selectTrigger = select.shadowRoot!.querySelector(
      '[part="trigger"]'
    ) as HTMLElement;
    expect(getComputedStyle(segmentedBase).minBlockSize).to.equal(
      getComputedStyle(selectTrigger).minBlockSize
    );
  });

  it("reflects size as a host attribute for every tier", async () => {
    const el = (await fixture(
      html`<lr-segmented size="xl" .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    expect(el.getAttribute("size")).to.equal("xl");
  });

  it("accepts the Web Awesome size spellings at the same geometry", async () => {
    // `size` is the library's shared LyraSize now, so `small`/`medium`/`large` render exactly as
    // `s`/`m`/`l` -- a Web Awesome migration is a tag rename with no attribute rewrite.
    for (const [alias, step] of [
      ["small", "s"],
      ["medium", "m"],
      ["large", "l"],
    ] as const) {
      const aliasBase = await sizedTrack(alias);
      const stepBase = await sizedTrack(step);
      expect(getComputedStyle(aliasBase).minBlockSize, alias).to.equal(
        getComputedStyle(stepBase).minBlockSize
      );
      expect(
        aliasBase.getBoundingClientRect().height,
        `${alias} height`
      ).to.be.closeTo(stepBase.getBoundingClientRect().height, 0.5);
    }
  });

  it('grows the rendered track from size="s" to size="l"', async () => {
    const small = await sizedTrack("s");
    const large = await sizedTrack("l");
    expect(large.getBoundingClientRect().height).to.be.greaterThan(
      small.getBoundingClientRect().height
    );
  });

  it("keeps segment targets at least 24px in compact themes at every tier", async () => {
    const narrowItems = [
      { value: "i", label: "I" },
      { value: "j", label: "J" },
    ];
    for (const size of ["2xs", "xs", "s", "m", "l", "xl", "small", "medium", "large"] as const) {
      const el = (await fixture(
        html`<lr-segmented
          size=${size}
          style="--lr-segmented-segment-padding: 0; --lr-segmented-track-min-height: 20px"
          .items=${narrowItems}
          value="i"
        ></lr-segmented>`
      )) as LyraSegmented;
      const buttons = segmentButtons(el);
      const rects = buttons.map((button) => button.getBoundingClientRect());
      for (const rect of rects) {
        expect(rect.width, `${size} width`).to.be.at.least(24);
        expect(rect.height, `${size} height`).to.be.at.least(24);
      }
      const centers = rects.map((rect) => rect.left + rect.width / 2);
      expect(
        centers[1]! - centers[0]!,
        `${size} adjacent centers`
      ).to.be.at.least(24);
    }
  });
});

describe("lr-segmented auto-reveal", () => {
  const many = Array.from({ length: 30 }, (_, index) => ({ value: `v${index}`, label: `Option ${index}` }));

  /** An overflowing track below the fold of a scrollable ancestor; reduced motion makes reveals instant. */
  async function overflowing(dir = "ltr"): Promise<{ scroller: HTMLElement; el: LyraSegmented; base: HTMLElement }> {
    const scroller = (await fixture(html`
      <div dir=${dir} data-lr-motion="reduce" style="block-size:150px;overflow:auto">
        <div style="block-size:400px"></div>
        <lr-segmented style="inline-size:200px" value="v0" .items=${many}></lr-segmented>
      </div>
    `)) as HTMLElement;
    const el = scroller.querySelector("lr-segmented") as LyraSegmented;
    await el.updateComplete;
    await nextFrames();
    return { scroller, el, base: el.shadowRoot!.querySelector('[part="base"]') as HTMLElement };
  }

  for (const dir of ["ltr", "rtl"]) {
    it(`reveals a programmatic value by scrolling only the track, never an ancestor (${dir})`, async () => {
      const { scroller, el, base } = await overflowing(dir);
      expect(base.scrollLeft).to.equal(0);
      el.value = "v29";
      await el.updateComplete;
      await waitUntil(() => Math.abs(base.scrollLeft) > 0);
      expect(scroller.scrollTop).to.equal(0);
    });
  }

  it("does not scroll on the first render (initial mount)", async () => {
    const el = (await fixture(
      html`<lr-segmented value="week" .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    await el.updateComplete;
    expect(el.value).to.equal("week");
    const checked = segmentButtons(el).find(
      (b) => b.getAttribute("aria-checked") === "true"
    );
    expect(checked?.getAttribute("data-value")).to.equal("week");
  });

  it('reveals either edge within the scaled track content box', async () => {
    const { el, base } = await overflowing();
    el.style.transform = 'scale(1.5)';
    el.setAttribute('data-lr-motion', 'reduce');
    base.style.border = '8px solid';
    const button = base.querySelector<HTMLElement>('[data-value="v15"]')!;
    el.scrollToValue('v15');
    const contentLeft = () => base.getBoundingClientRect().left + base.clientLeft * 1.5;
    await waitUntil(() => Math.abs(button.getBoundingClientRect().right - contentLeft() - base.clientWidth * 1.5) < 2);
    base.scrollLeft = base.scrollWidth;
    el.scrollToValue('v15');
    await waitUntil(() => Math.abs(button.getBoundingClientRect().left - contentLeft()) < 2);
    expect(el.value).not.to.equal('v15');
  });

  it("scrollToValue() reveals a segment without selecting it", async () => {
    const { scroller, el, base } = await overflowing();
    el.scrollToValue("v29");
    await waitUntil(() => base.scrollLeft > 0);
    expect(el.value).to.equal("v0");
    expect(scroller.scrollTop).to.equal(0);
  });

  it("scrolls smoothly unless reduced motion is requested", async () => {
    const el = (await fixture(
      html`<lr-segmented value="v0" style="inline-size:200px" .items=${many}></lr-segmented>`
    )) as LyraSegmented;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const calls: Array<ScrollToOptions | undefined> = [];
    base.scrollBy = ((arg?: ScrollToOptions) => {
      calls.push(arg);
    }) as typeof base.scrollBy;
    el.scrollToValue("v29");
    expect(calls.map((call) => call?.behavior)).to.deep.equal(["smooth"]);
    el.setAttribute("data-lr-motion", "reduce");
    el.scrollToValue("v28");
    // `instant`, not `auto`: `auto` defers to a consumer `scroll-behavior: smooth`.
    expect(calls.map((call) => call?.behavior)).to.deep.equal(["smooth", "instant"]);
  });
});

describe("focus rehoming under a hostile DOM", () => {
  it("survives a re-render when ShadowRoot.activeElement itself throws", async () => {
    // The regression this guards: willUpdate() read (this.renderRoot as ShadowRoot).activeElement
    // to decide focus rehoming after an items change. Under happy-dom -- the DOM a large share of
    // consumers get from Vitest -- that getter THROWS when the document has no active element, and
    // optional chaining is no defence because the throw happens inside the getter. Since the read
    // sits in willUpdate(), it surfaced as an unhandled rejection on every affected re-render.
    // Assertions could still pass while the runner exited non-zero.
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const root = el.shadowRoot!;
    Object.defineProperty(root, "activeElement", {
      configurable: true,
      get(): never {
        throw new TypeError(
          "Cannot read properties of undefined (reading 'getRootNode')"
        );
      },
    });
    try {
      el.items = [...items(), { value: "year", label: "Year" }];
      await el.updateComplete;
      expect(segmentButtons(el).length).to.equal(4);
    } finally {
      delete (root as unknown as Record<string, unknown>)["activeElement"];
    }
  });

  it("still rehomes focus normally when the getter works", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    segmentButtons(el)[0]!.focus();
    el.items = [...items(), { value: "year", label: "Year" }];
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
      "segment"
    );
  });
});

describe("lr-segmented rebinding", () => {
  it("keeps the snapshot and a focused non-tabbable segment when the same items array is rebound", async () => {
    const source = items();
    const el = (await fixture(
      html`<lr-segmented .items=${source} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const snapshot = el.items;
    await focusByKeyboard(segmentButtons(el)[0]!);
    el.items = source;
    await el.updateComplete;
    expect(el.items === snapshot).to.equal(true);
    expect(el.shadowRoot!.activeElement?.getAttribute("data-value")).to.equal("day");
    el.items = [...source];
    expect(el.items === snapshot).to.equal(false);
  });
});

describe("lr-segmented activation event", () => {
  it("fires lr-activate without lr-change when the already-selected segment is clicked again", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const buttons = segmentButtons(el);
    let changeCount = 0;
    el.addEventListener("lr-change", () => changeCount++);
    setTimeout(() => buttons[1]!.click());
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail).to.deep.equal({ value: "week" });
    expect(el.value).to.equal("week");
    expect(changeCount, "re-activation is not a value change").to.equal(0);
  });

  it("fires lr-activate without lr-change when the focused, already-selected segment is re-activated from the keyboard", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    segmentButtons(el)[0]!.focus();
    const focused = el.shadowRoot!.activeElement as HTMLElement;
    expect(
      focused.dataset["value"],
      "the keyboard case is driven from the genuinely focused segment"
    ).to.equal("day");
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
    expect(ev.detail).to.deep.equal({ value: "day" });
    expect(
      changeCount,
      "Home on an already-first selection is not a value change"
    ).to.equal(0);
  });

  it("fires lr-change before lr-activate when the activation does change the value", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    const order: string[] = [];
    el.addEventListener("lr-change", () => order.push("lr-change"));
    el.addEventListener("lr-activate", () =>
      order.push("lr-activate")
    );
    setTimeout(() => segmentButtons(el)[2]!.click());
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail).to.deep.equal({ value: "month" });
    expect(el.value).to.equal("month");
    expect(order).to.deep.equal(["lr-change", "lr-activate"]);
  });

  it("bubbles and is composed so a host outside the shadow tree sees it, and is not cancelable", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    const seen: {
      bubbles: boolean;
      composed: boolean;
      cancelable: boolean;
    }[] = [];
    const listener = (event: Event): void => {
      seen.push({
        bubbles: event.bubbles,
        composed: event.composed,
        cancelable: event.cancelable,
      });
    };
    document.addEventListener("lr-activate", listener);
    try {
      segmentButtons(el)[1]!.click();
      await el.updateComplete;
    } finally {
      document.removeEventListener("lr-activate", listener);
    }
    expect(seen).to.deep.equal([
      { bubbles: true, composed: true, cancelable: false },
    ]);
  });

  it("stays silent when a disabled segment is clicked", async () => {
    const withDisabled = [
      items()[0]!,
      { ...items()[1]!, disabled: true },
      items()[2]!,
    ];
    const el = (await fixture(
      html`<lr-segmented .items=${withDisabled} value="day"></lr-segmented>`
    )) as LyraSegmented;
    const seen: string[] = [];
    el.addEventListener("lr-activate", () =>
      seen.push("lr-activate")
    );
    el.addEventListener("lr-change", () => seen.push("lr-change"));
    segmentButtons(el)[1]!.click();
    await el.updateComplete;
    expect(seen).to.deep.equal([]);
    expect(el.value).to.equal("day");
  });

  it("reports the direction-resolved target under dir=\"rtl\"", async () => {
    const el = (await fixture(
      html`<lr-segmented dir="rtl" .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    segmentButtons(el)[0]!.focus();
    const focused = el.shadowRoot!.activeElement as HTMLElement;
    setTimeout(() =>
      focused.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowLeft",
          bubbles: true,
          cancelable: true,
        })
      )
    );
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail, "ArrowLeft is forward under rtl").to.deep.equal({
      value: "week",
    });
  });

  it("keeps firing after the element is removed and re-appended", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const parent = el.parentNode!;
    parent.removeChild(el);
    parent.appendChild(el);
    await el.updateComplete;
    setTimeout(() => segmentButtons(el)[1]!.click());
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail).to.deep.equal({ value: "week" });
  });

  it("reports the surviving segment after the items array shrinks under the selection", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="month"></lr-segmented>`
    )) as LyraSegmented;
    el.items = [items()[0]!];
    await el.updateComplete;
    const only = segmentButtons(el)[0]!;
    only.focus();
    setTimeout(() =>
      only.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowRight",
          bubbles: true,
          cancelable: true,
        })
      )
    );
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail).to.deep.equal({ value: "day" });
  });

  it("stays silent for a programmatic value assignment and for an items swap that re-derives the selection", async () => {
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="day"></lr-segmented>`
    )) as LyraSegmented;
    let activateCount = 0;
    el.addEventListener("lr-activate", () => activateCount++);

    el.value = "month";
    await el.updateComplete;
    expect(el.value, "the assignment still lands").to.equal("month");
    expect(
      activateCount,
      "a host writing `value` is not a user activation"
    ).to.equal(0);

    el.items = [...items(), { value: "year", label: "Year" }];
    await el.updateComplete;
    expect(el.value, "the items swap keeps the selection").to.equal("month");
    expect(
      activateCount,
      "re-deriving selectedItem in willUpdate() is not a user activation"
    ).to.equal(0);
  });
});

it('keeps a focused segment ring inside the scrolling track', async () => {
  const el = await fixture<LyraSegmented>(html`
    <lr-segmented data-lr-theme-scope style="--lr-theme-focus-ring-width: 5px" .items=${items()} value="week"></lr-segmented>
  `);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const segments = segmentButtons(el);
  for (const segment of [segments[0]!, segments[segments.length - 1]!]) {
    await focusByKeyboard(segment);
    expectOutlineInsideClip(segment, base);
  }
});

it('delegates host focus and activation to the enabled roving segment', async () => {
  const el = await fixture<LyraSegmented>(html`<lr-segmented value="b"
    .items=${[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]}></lr-segmented>`);
  el.focus({ preventScroll: true });
  const button = el.shadowRoot!.querySelector('[tabindex="0"]')!;
  expect(el.shadowRoot!.activeElement === button).to.equal(true);
  let activated = '';
  el.addEventListener('lr-activate', event => { activated = (event as CustomEvent<{value: string}>).detail.value; }, { once: true });
  el.click();
  expect(activated).to.equal('b');
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  el.disabled = true;
  await el.updateComplete;
  el.focus();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});
